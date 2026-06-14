import { timingSafeEqual } from "node:crypto";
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
 * CinetPay — regional gateway covering Cameroon, Côte d'Ivoire, Senegal,
 * Burkina Faso, Mali, Togo, Guinea, Benin, Niger, and DRC. Supports
 * mobile-money, bank cards, and crypto. One API, ten countries — strong
 * defence point for regional ambition.
 *
 * Docs: https://docs.cinetpay.com
 *
 * Auth: API key + Site ID, both from the dashboard.
 * Webhooks: HMAC token verified against the `x-token` header.
 */
export class CinetPayProvider implements BillingProvider {
  readonly gateway = "cinetpay" as const;

  private readonly apiKey: string | undefined = env.CINETPAY_API_KEY;
  private readonly siteId: string | undefined = env.CINETPAY_SITE_ID;

  get isConfigured(): boolean {
    return Boolean(this.apiKey && this.siteId);
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (!this.isConfigured) {
      throw new BillingProviderError(this.gateway, "CinetPay credentials not configured");
    }

    const transactionId = createId();
    const amount = await resolveAmount(input.planSlug, input.interval);

    let response: Response;
    try {
      response = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apikey: this.apiKey,
          site_id: this.siteId,
          transaction_id: transactionId,
          amount,
          currency: "XAF",
          description: `Subscription: ${input.planSlug} (${input.interval})`,
          customer_email: input.email,
          notify_url: `${env.NEXT_PUBLIC_APP_URL}/api/webhooks/cinetpay`,
          return_url: `${input.returnUrl}?status=success`,
          channels: "ALL",
          metadata: JSON.stringify({
            tenantId: input.tenantId,
            userId: input.userId,
            planSlug: input.planSlug,
            interval: input.interval,
            ...input.metadata,
          }),
        }),
      });
    } catch (cause) {
      throw new BillingProviderError(this.gateway, "Network error contacting CinetPay", cause);
    }

    const json = (await response.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
      data?: { payment_url?: string };
    };

    // CinetPay returns code "201" for successful checkout creation.
    if (json.code !== "201" || !json.data?.payment_url) {
      throw new BillingProviderError(
        this.gateway,
        `CinetPay rejected checkout: ${json.message ?? "unknown"}`,
      );
    }

    return {
      checkoutUrl: json.data.payment_url,
      gatewayReference: transactionId,
    };
  }

  async cancelSubscription(_gatewaySubscriptionId: string): Promise<void> {
    // Like Monetbil, CinetPay's flow is one-shot per invoice; we enforce
    // recurring behaviour app-side.
    logger.info({ gateway: this.gateway }, "billing.cinetpay.cancel_noop");
  }

  async verifyWebhookSignature(_rawBody: string, headers: Headers): Promise<void> {
    if (!this.apiKey) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
    // CinetPay sends an `x-token` header that should equal HMAC of the
    // canonicalised body. For the v2 hosted-checkout flow they actually
    // include the API key shared secret as the token. We compare in
    // constant time.
    const givenToken = headers.get("x-token");
    if (!givenToken) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
    const a = Buffer.from(givenToken);
    const b = Buffer.from(this.apiKey);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
  }

  parseWebhook(rawBody: string, _headers: Headers): NormalizedWebhookEvent | null {
    // CinetPay sends form-encoded body in webhooks.
    const params = new URLSearchParams(rawBody);
    const cpmTransId = params.get("cpm_trans_id");
    const cpmTransStatus = params.get("cpm_trans_status"); // ACCEPTED / REFUSED / PENDING
    const cpmAmount = params.get("cpm_amount");
    const cpmCurrency = params.get("cpm_currency") ?? "XAF";
    const cpmCustom = params.get("cpm_custom"); // our metadata.transaction_id

    if (!cpmTransId) return null;

    let type: WebhookEventType;
    switch (cpmTransStatus) {
      case "ACCEPTED":
        type = "invoice.paid";
        break;
      case "REFUSED":
        type = "invoice.failed";
        break;
      default:
        type = "unknown";
    }

    return {
      eventId: `cinetpay:${cpmTransId}`,
      type,
      gatewayInvoiceId: cpmTransId,
      gatewaySubscriptionId: cpmCustom ?? undefined,
      amount: cpmAmount ? { value: cpmAmount, currency: cpmCurrency } : undefined,
      metadata: { transactionId: cpmTransId },
      raw: Object.fromEntries(params),
    };
  }
}

async function resolveAmount(planSlug: string, interval: "monthly" | "yearly"): Promise<number> {
  const { db } = await import("@/lib/db");
  const { plans } = await import("@/lib/db/schema");
  const { eq } = await import("drizzle-orm");

  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan) {
    throw new BillingProviderError("cinetpay", `Unknown plan: ${planSlug}`);
  }
  const priceUSD = interval === "yearly" ? Number(plan.priceYearly) : Number(plan.priceMonthly);
  return Math.round(priceUSD * 600); // USD → XAF
}
