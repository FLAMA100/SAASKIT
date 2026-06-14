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
 * MTN Mobile Money — the Collections API.
 *
 * Most credible payment method in Cameroon. Most paperwork to ship to
 * production: KYC business registration submitted to MTN Cameroon's OVA
 * management portal. Sandbox is free and instant.
 *
 * Docs: https://momodeveloper.mtn.com
 *
 * Auth model: 3-step
 *   1. Subscribe to "Collections" product → Primary Subscription Key
 *   2. POST /v1_0/apiuser → API User UUID + reference ID
 *   3. POST /v1_0/apiuser/.../apikey → API Key
 *
 * Then for each request: Basic auth (userId:apiKey) → bearer token.
 *
 * The flow:
 *   1. We POST /collection/v1_0/requesttopay with a `referenceId` we generate
 *   2. MTN charges the user's mobile money wallet asynchronously
 *   3. We poll GET /collection/v1_0/requesttopay/{referenceId} OR receive
 *      a callback at the URL we set when creating the API User.
 */
export class MtnMomoProvider implements BillingProvider {
  readonly gateway = "mtn_momo" as const;

  private readonly primaryKey: string | undefined = env.MTN_MOMO_PRIMARY_KEY;
  private readonly userId: string | undefined = env.MTN_MOMO_USER_ID;
  private readonly apiKey: string | undefined = env.MTN_MOMO_API_KEY;
  private readonly environment: "sandbox" | "production" = env.MTN_MOMO_ENV;

  // Cached access token (MoMo tokens are short-lived; refresh near expiry).
  private accessToken: { value: string; expiresAt: number } | null = null;

  get isConfigured(): boolean {
    return Boolean(this.primaryKey && this.userId && this.apiKey);
  }

  private get baseUrl(): string {
    // The sandbox endpoint is the same domain; the X-Target-Environment header
    // distinguishes sandbox vs production.
    return "https://sandbox.momodeveloper.mtn.com";
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (!this.isConfigured) {
      throw new BillingProviderError(this.gateway, "MTN MoMo credentials not configured");
    }

    const referenceId = createId();
    const amount = await resolveAmountXaf(input.planSlug, input.interval);
    const token = await this.getAccessToken();

    // Note: MoMo's mobile-money flow requires the payer's MoMo phone number,
    // which we collect during checkout. For this demo we use input.metadata.phone
    // — the real UI will surface a phone field next to the plan selection.
    const phone = input.metadata?.phone;
    if (!phone) {
      throw new BillingProviderError(
        this.gateway,
        "MTN MoMo requires a payer phone number in metadata.phone",
      );
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/collection/v1_0/requesttopay`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Reference-Id": referenceId,
          "X-Target-Environment": this.environment,
          // biome-ignore lint/style/noNonNullAssertion: isConfigured guards this
          "Ocp-Apim-Subscription-Key": this.primaryKey!,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: String(amount),
          currency: "EUR", // sandbox uses EUR; production uses XAF
          externalId: referenceId,
          payer: { partyIdType: "MSISDN", partyId: phone },
          payerMessage: `${input.planSlug} subscription`,
          payeeNote: input.email,
        }),
      });
    } catch (cause) {
      throw new BillingProviderError(this.gateway, "Network error contacting MTN MoMo", cause);
    }

    if (response.status !== 202) {
      const text = await response.text().catch(() => "");
      throw new BillingProviderError(
        this.gateway,
        `MTN MoMo rejected payment request (${response.status}): ${text}`,
      );
    }

    // MoMo doesn't return a redirect URL — payment is initiated server-side
    // and the user confirms on their phone. We redirect them to a "waiting"
    // page that polls for status.
    return {
      checkoutUrl: `${input.returnUrl}?provider=mtn_momo&reference=${referenceId}`,
      gatewayReference: referenceId,
    };
  }

  async cancelSubscription(_gatewaySubscriptionId: string): Promise<void> {
    // MoMo Collections is one-shot per request. App-side cancellation only.
    logger.info({ gateway: this.gateway }, "billing.mtn_momo.cancel_noop");
  }

  async verifyWebhookSignature(_rawBody: string, headers: Headers): Promise<void> {
    // MoMo callbacks don't include a signature in sandbox. In production, the
    // standard pattern is to verify the X-Callback-Url-Override against an
    // allowlist or use mTLS. For this implementation we require the
    // primary key to be echoed in a header — providers can swap to
    // mTLS in their own deployment.
    if (!this.primaryKey) throw new InvalidWebhookSignatureError(this.gateway);
    const provided = headers.get("ocp-apim-subscription-key");
    if (provided !== this.primaryKey) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
  }

  parseWebhook(rawBody: string, _headers: Headers): NormalizedWebhookEvent | null {
    let payload: {
      financialTransactionId?: string;
      externalId?: string;
      amount?: string;
      currency?: string;
      payer?: { partyId?: string };
      status?: "SUCCESSFUL" | "FAILED" | "PENDING";
      reason?: string;
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return null;
    }

    const externalId = payload.externalId;
    if (!externalId) return null;

    let type: WebhookEventType;
    switch (payload.status) {
      case "SUCCESSFUL":
        type = "invoice.paid";
        break;
      case "FAILED":
        type = "invoice.failed";
        break;
      default:
        type = "unknown";
    }

    return {
      // Use externalId (our reference) — financialTransactionId is also unique
      // but is missing for failed transactions.
      eventId: `mtn_momo:${externalId}`,
      type,
      gatewaySubscriptionId: externalId,
      gatewayInvoiceId: payload.financialTransactionId,
      amount: payload.amount
        ? { value: payload.amount, currency: payload.currency ?? "XAF" }
        : undefined,
      raw: payload,
    };
  }

  // -------------------------------------------------------------------------
  // Internal — token cache
  // -------------------------------------------------------------------------

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.accessToken && this.accessToken.expiresAt > now + 30_000) {
      return this.accessToken.value;
    }

    const credentials = Buffer.from(`${this.userId}:${this.apiKey}`).toString("base64");
    const response = await fetch(`${this.baseUrl}/collection/token/`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        // biome-ignore lint/style/noNonNullAssertion: isConfigured guards this
        "Ocp-Apim-Subscription-Key": this.primaryKey!,
      },
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new BillingProviderError(
        this.gateway,
        `MTN MoMo token request failed (${response.status}): ${text}`,
      );
    }

    const json = (await response.json()) as { access_token: string; expires_in: number };
    this.accessToken = {
      value: json.access_token,
      expiresAt: now + json.expires_in * 1000,
    };
    return json.access_token;
  }
}

async function resolveAmountXaf(planSlug: string, interval: "monthly" | "yearly"): Promise<number> {
  const { db } = await import("@/lib/db");
  const { plans } = await import("@/lib/db/schema");
  const { eq } = await import("drizzle-orm");

  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan) throw new BillingProviderError("mtn_momo", `Unknown plan: ${planSlug}`);
  const priceUSD = interval === "yearly" ? Number(plan.priceYearly) : Number(plan.priceMonthly);
  return Math.round(priceUSD * 600);
}
