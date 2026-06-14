import { createHash, timingSafeEqual } from "node:crypto";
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
 * Monetbil — a Yaoundé-based aggregator that wraps MTN Mobile Money and
 * Orange Money behind one API. The easiest African gateway to integrate.
 *
 * Docs: https://monetbil.com/docs/api/v2.1
 *
 * Auth model: each "service" you create in your dashboard has a key + secret.
 * Webhooks: Monetbil POSTs to your `notify_url` with form-encoded data plus a
 *           `sign` field — an MD5 hash of (service_secret + key=value pairs).
 */
export class MonetbilProvider implements BillingProvider {
  readonly gateway = "monetbil" as const;

  private readonly serviceKey: string | undefined = env.MONETBIL_SERVICE_KEY;
  private readonly serviceSecret: string | undefined = env.MONETBIL_SERVICE_SECRET;

  get isConfigured(): boolean {
    return Boolean(this.serviceKey && this.serviceSecret);
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (!this.isConfigured) {
      throw new BillingProviderError(this.gateway, "Monetbil credentials not configured");
    }

    // Generate a payment_ref we control — Monetbil echoes it back in the webhook
    // as `payment_ref`, which is how we match the webhook to our subscription.
    const paymentRef = createId();
    const amount = await resolveAmount(input.planSlug, input.interval);

    // Monetbil's "Place Hosted Payment" — we POST and they return a payment URL.
    // https://monetbil.com/docs/api/v2.1/place-hosted-payment.html
    const params = new URLSearchParams({
      service: this.serviceKey ?? "",
      amount: String(amount),
      currency: "XAF", // Central African CFA franc
      payment_ref: paymentRef,
      user: input.email,
      first_name: input.metadata?.firstName ?? "",
      last_name: input.metadata?.lastName ?? "",
      email: input.email,
      item_ref: input.planSlug,
      return_url: `${input.returnUrl}?status=success`,
      notify_url: this.webhookUrl(),
    });

    let response: Response;
    try {
      response = await fetch("https://api.monetbil.com/payment/v2.1/place_payment", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });
    } catch (cause) {
      throw new BillingProviderError(this.gateway, "Network error contacting Monetbil", cause);
    }

    const json = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      payment_url?: string;
      message?: string;
    };

    if (!response.ok || !json.success || !json.payment_url) {
      throw new BillingProviderError(
        this.gateway,
        `Monetbil rejected checkout: ${json.message ?? response.statusText}`,
      );
    }

    return {
      checkoutUrl: json.payment_url,
      gatewayReference: paymentRef,
    };
  }

  async cancelSubscription(_gatewaySubscriptionId: string): Promise<void> {
    // Monetbil's hosted-payment flow doesn't model recurring subscriptions
    // server-side — they're enforced application-side by us declining to
    // create the next invoice. So cancellation is a no-op at the gateway
    // and the dashboard updates `subscriptions.cancel_at_period_end = true`.
    logger.info({ gateway: this.gateway }, "billing.monetbil.cancel_noop");
  }

  async verifyWebhookSignature(rawBody: string, _headers: Headers): Promise<void> {
    if (!this.serviceSecret) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
    // Monetbil signs by appending an MD5(secret + concatenated key=value)
    // as the `sign` field. We rebuild the signature from the body and
    // compare in constant time.
    const params = new URLSearchParams(rawBody);
    const givenSign = params.get("sign");
    if (!givenSign) throw new InvalidWebhookSignatureError(this.gateway);

    const expected = computeMonetbilSignature(rawBody, this.serviceSecret);

    const a = Buffer.from(givenSign, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
  }

  parseWebhook(rawBody: string, _headers: Headers): NormalizedWebhookEvent | null {
    const params = new URLSearchParams(rawBody);
    const status = params.get("status"); // success | failed | cancelled
    const transactionId = params.get("transaction_id");
    const paymentRef = params.get("payment_ref");
    const amount = params.get("amount");
    const currency = params.get("currency") ?? "XAF";

    if (!transactionId || !paymentRef) return null;

    // Monetbil doesn't send distinct event IDs — the transaction_id is
    // unique per attempt, so we use it as our idempotency key.
    let type: WebhookEventType;
    switch (status) {
      case "success":
        type = "invoice.paid";
        break;
      case "failed":
      case "cancelled":
        type = "invoice.failed";
        break;
      default:
        type = "unknown";
    }

    return {
      eventId: `monetbil:${transactionId}`,
      type,
      gatewayInvoiceId: transactionId,
      gatewaySubscriptionId: paymentRef, // we use payment_ref as the sub ID
      amount: amount ? { value: amount, currency } : undefined,
      metadata: { paymentRef, planSlug: params.get("item_ref") ?? "" },
      raw: Object.fromEntries(params),
    };
  }

  private webhookUrl(): string {
    return `${env.NEXT_PUBLIC_APP_URL}/api/webhooks/monetbil`;
  }
}

// ---------------------------------------------------------------------------
// Helpers — exported only for unit testing
// ---------------------------------------------------------------------------

/**
 * Monetbil's signature algorithm: MD5(secret + concatenated alphabetised
 * `key=value` pairs, EXCLUDING the `sign` field itself).
 */
export function computeMonetbilSignature(rawBody: string, serviceSecret: string): string {
  const params = new URLSearchParams(rawBody);
  params.delete("sign");
  // Alphabetical order — Monetbil's docs are explicit about this.
  const ordered = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b));
  const concatenated = ordered.map(([k, v]) => `${k}=${v}`).join("");
  return createHash("md5")
    .update(serviceSecret + concatenated)
    .digest("hex");
}

async function resolveAmount(planSlug: string, interval: "monthly" | "yearly"): Promise<number> {
  // Lesson L3: NEVER hardcode prices in code. Read from the DB — the seed
  // is the single source of truth.
  const { db } = await import("@/lib/db");
  const { plans } = await import("@/lib/db/schema");
  const { eq } = await import("drizzle-orm");

  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan) {
    throw new BillingProviderError("monetbil", `Unknown plan: ${planSlug}`);
  }
  // Convert USD price to XAF (~600 XAF/USD; in production: fx rate API).
  const priceUSD = interval === "yearly" ? Number(plan.priceYearly) : Number(plan.priceMonthly);
  return Math.round(priceUSD * 600);
}
