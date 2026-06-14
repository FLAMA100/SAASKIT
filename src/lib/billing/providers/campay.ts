import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/env";
import { logger } from "@/lib/logger";
import { createId } from "@paralleldrive/cuid2";
import {
  type BillingProvider,
  BillingProviderError,
  type CreateCheckoutInput,
  type CreateCheckoutResult,
  InvalidWebhookSignatureError,
  type NormalizedWebhookEvent,
  type WebhookEventType,
} from "../provider";

/**
 * Campay — Cameroonian payment gateway aggregating MTN MoMo + Orange Money.
 *
 * Headquartered in Douala. Most-used local gateway after Monetbil among
 * Cameroonian developers. Adding it brings SaaSKit's local-gateway coverage
 * to three Cameroon-native gateways (Monetbil, MTN MoMo direct, Campay) plus
 * one francophone-regional (CinetPay).
 *
 * Docs: https://documenter.getpostman.com/view/2391374/T1LV8PVA
 *
 * Auth model:
 *   Username + Password → POST /api/token/ → access token (Bearer, cached).
 *   We don't keep credentials in memory beyond the singleton instance.
 *
 * Webhook signature model (the interesting bit):
 *   Campay does NOT HMAC-sign the body. Instead, the webhook body's
 *   `signature` field IS a JWT (HS256) whose payload contains the canonical
 *   event data (status, reference, amount, external_reference, etc.).
 *
 *   This means verification + parse are the same operation: if the JWT
 *   verifies, you trust the JWT payload, ignoring the surrounding body.
 *   We follow that model — verifyWebhookSignature stashes the verified
 *   payload on a per-request cache so parseWebhook can read it without
 *   re-verifying.
 *
 * The flow:
 *   1. We POST /api/get_payment_link/ with our external_reference
 *   2. Campay returns a hosted-checkout link
 *   3. User pays via MoMo/Orange on Campay's hosted page
 *   4. Campay posts a webhook with a signed JWT we verify
 *   5. We use external_reference (we control it) to map back to our
 *      subscription record
 */
export class CampayProvider implements BillingProvider {
  readonly gateway = "campay" as const;

  private readonly username: string | undefined = env.CAMPAY_USERNAME;
  private readonly password: string | undefined = env.CAMPAY_PASSWORD;
  private readonly webhookKey: string | undefined = env.CAMPAY_WEBHOOK_KEY;
  private readonly environment: "demo" | "production" = env.CAMPAY_ENV;

  private accessToken: { value: string; expiresAt: number } | null = null;

  /**
   * Per-request cache for verified JWT payloads, keyed by the raw body.
   * verifyWebhookSignature populates this; parseWebhook reads it.
   *
   * A WeakMap would be ideal but we key on a string (the raw body), so a
   * regular Map is correct. Entries are cleared at the end of each
   * webhook handler invocation by parseWebhook itself.
   */
  private readonly verifiedPayloads = new Map<string, Record<string, unknown>>();

  get isConfigured(): boolean {
    return Boolean(this.username && this.password && this.webhookKey);
  }

  private get baseUrl(): string {
    return this.environment === "production" ? "https://www.campay.net" : "https://demo.campay.net";
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (!this.isConfigured) {
      throw new BillingProviderError(this.gateway, "Campay credentials not configured");
    }

    const externalReference = createId();
    const amount = await resolveAmountXaf(input.planSlug, input.interval);
    const token = await this.getAccessToken();

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/get_payment_link/`, {
        method: "POST",
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: String(amount),
          currency: "XAF",
          description: `Subscription: ${input.planSlug} (${input.interval})`,
          external_reference: externalReference,
          redirect_url: `${input.returnUrl}?status=success`,
          failure_redirect_url: `${input.returnUrl}?status=cancel`,
        }),
      });
    } catch (cause) {
      throw new BillingProviderError(this.gateway, "Network error contacting Campay", cause);
    }

    const json = (await response.json().catch(() => ({}))) as {
      link?: string;
      reference?: string;
      message?: string;
    };

    if (!response.ok || !json.link) {
      throw new BillingProviderError(
        this.gateway,
        `Campay rejected checkout: ${json.message ?? response.statusText}`,
      );
    }

    return {
      checkoutUrl: json.link,
      // We use OUR external_reference, not Campay's internal one — that's
      // what the webhook will echo back and is how we re-identify the row.
      gatewayReference: externalReference,
    };
  }

  async cancelSubscription(_gatewaySubscriptionId: string): Promise<void> {
    // Campay's collection flow is one-shot per invoice; recurring is
    // enforced app-side. Same approach as Monetbil/CinetPay.
    logger.info({ gateway: this.gateway }, "billing.campay.cancel_noop");
  }

  async verifyWebhookSignature(rawBody: string, _headers: Headers): Promise<void> {
    if (!this.webhookKey) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }

    let body: { signature?: string };
    try {
      body = JSON.parse(rawBody);
    } catch {
      throw new InvalidWebhookSignatureError(this.gateway);
    }

    if (!body.signature || typeof body.signature !== "string") {
      throw new InvalidWebhookSignatureError(this.gateway);
    }

    const payload = verifyHs256Jwt(body.signature, this.webhookKey);
    if (!payload) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }

    // Stash for parseWebhook. We key on the raw body so concurrent webhooks
    // in the same process don't collide.
    this.verifiedPayloads.set(rawBody, payload);
  }

  parseWebhook(rawBody: string, _headers: Headers): NormalizedWebhookEvent | null {
    const payload = this.verifiedPayloads.get(rawBody);
    // Clear the cache entry immediately — one webhook, one read.
    this.verifiedPayloads.delete(rawBody);

    if (!payload) {
      // parseWebhook was called without a prior successful verify. The
      // handler contract forbids this, but we fail closed.
      return null;
    }

    const status = typeof payload.status === "string" ? payload.status : undefined;
    const reference = typeof payload.reference === "string" ? payload.reference : undefined;
    const externalReference =
      typeof payload.external_reference === "string" ? payload.external_reference : undefined;
    const amount = typeof payload.amount === "string" ? payload.amount : undefined;
    const currency = typeof payload.currency === "string" ? payload.currency : "XAF";

    if (!reference) return null;

    return {
      // Campay's `reference` is unique per transaction — use it as our
      // idempotency key. Prefix with gateway so collisions across gateways
      // are impossible.
      eventId: `campay:${reference}`,
      type: mapCampayStatus(status),
      gatewayInvoiceId: reference,
      // external_reference (which we generated at checkout) is the link
      // back to OUR subscription/payment row.
      gatewaySubscriptionId: externalReference,
      amount: amount ? { value: amount, currency } : undefined,
      metadata: externalReference ? { externalReference } : undefined,
      raw: payload,
    };
  }

  // -------------------------------------------------------------------------
  // Internals — access token cache
  // -------------------------------------------------------------------------

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    // Refresh 60s before expiry to avoid mid-request expiration.
    if (this.accessToken && this.accessToken.expiresAt > now + 60_000) {
      return this.accessToken.value;
    }

    const response = await fetch(`${this.baseUrl}/api/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: this.username,
        password: this.password,
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new BillingProviderError(
        this.gateway,
        `Campay token request failed (${response.status}): ${text}`,
      );
    }

    const json = (await response.json()) as { token: string; expires_in?: number };
    // Default to 1 hour if expires_in absent; Campay tokens are typically
    // valid for ~1 hour.
    const expiresIn = json.expires_in ?? 3600;
    this.accessToken = {
      value: json.token,
      expiresAt: now + expiresIn * 1000,
    };
    return json.token;
  }
}

// ---------------------------------------------------------------------------
// Helpers — exported for unit testing
// ---------------------------------------------------------------------------

/**
 * Map Campay's transaction status to our normalised webhook event type.
 * Exported as a pure function so unit tests can exercise it without
 * needing Campay credentials to be set at module-load.
 */
export function mapCampayStatus(status: string | undefined): WebhookEventType {
  switch (status) {
    case "SUCCESSFUL":
      return "invoice.paid";
    case "FAILED":
      return "invoice.failed";
    default:
      return "unknown";
  }
}

/**
 * Verify an HS256 JWT and return its payload if valid, or null.
 *
 * Implements the standard JWT verification:
 *   1. Split header.payload.signature
 *   2. HMAC-SHA256("header.payload", secret) → expected signature
 *   3. timing-safe compare against the actual signature
 *   4. Decode and return the payload
 *
 * No external `jsonwebtoken` dep — keeping the dependency surface small.
 */
export function verifyHs256Jwt(token: string, secret: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  // Confirm header declares HS256 — defends against the alg-none / RS256
  // confusion attacks where an attacker swaps the algorithm.
  let header: { alg?: string; typ?: string };
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString());
  } catch {
    return null;
  }
  if (header.alg !== "HS256") return null;

  const expected = createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");

  const a = Buffer.from(signatureB64);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    return JSON.parse(Buffer.from(payloadB64, "base64url").toString());
  } catch {
    return null;
  }
}

async function resolveAmountXaf(planSlug: string, interval: "monthly" | "yearly"): Promise<number> {
  // Lesson L3: NEVER hardcode prices in code. Read from the DB.
  const { db } = await import("@/lib/db");
  const { plans } = await import("@/lib/db/schema");
  const { eq } = await import("drizzle-orm");

  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan) {
    throw new BillingProviderError("campay", `Unknown plan: ${planSlug}`);
  }
  const priceUSD = interval === "yearly" ? Number(plan.priceYearly) : Number(plan.priceMonthly);
  // USD → XAF: ~600 XAF/USD. Production should hit an FX rate API
  // (Open Exchange Rates, ECB) and cache for ~1 hour.
  return Math.round(priceUSD * 600);
}
