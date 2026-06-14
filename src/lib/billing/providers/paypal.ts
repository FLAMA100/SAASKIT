import { env } from "@/env";
import { logger } from "@/lib/logger";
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
 * PayPal — Subscriptions API (true recurring billing, server-side managed).
 *
 * Docs: https://developer.paypal.com/docs/subscriptions
 *
 * The model is heavier than mobile-money:
 *   1. Once: create a Product and Plan in your PayPal account (we do this on
 *      first checkout per plan-slug, then cache the IDs in subscription metadata).
 *   2. Per checkout: POST /v1/billing/subscriptions → returns approval link.
 *   3. User approves on PayPal → redirected back to our return_url.
 *   4. PayPal sends webhooks for subscription events.
 *
 * Auth: OAuth2 client_credentials flow → bearer token, cached.
 */
export class PayPalProvider implements BillingProvider {
  readonly gateway = "paypal" as const;

  private readonly clientId: string | undefined = env.PAYPAL_CLIENT_ID;
  private readonly clientSecret: string | undefined = env.PAYPAL_CLIENT_SECRET;
  private readonly webhookId: string | undefined = env.PAYPAL_WEBHOOK_ID;
  private readonly environment: "sandbox" | "production" = env.PAYPAL_ENV;

  private accessToken: { value: string; expiresAt: number } | null = null;

  get isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret);
  }

  private get baseUrl(): string {
    return this.environment === "production"
      ? "https://api-m.paypal.com"
      : "https://api-m.sandbox.paypal.com";
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (!this.isConfigured) {
      throw new BillingProviderError(this.gateway, "PayPal credentials not configured");
    }

    const planId = await this.ensurePayPalPlan(input.planSlug, input.interval);
    const token = await this.getAccessToken();

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/v1/billing/subscriptions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          plan_id: planId,
          subscriber: { email_address: input.email },
          application_context: {
            brand_name: "SaaSKit",
            user_action: "SUBSCRIBE_NOW",
            return_url: `${input.returnUrl}?status=success`,
            cancel_url: `${input.returnUrl}?status=cancel`,
          },
          custom_id: JSON.stringify({
            tenantId: input.tenantId,
            userId: input.userId,
          }),
        }),
      });
    } catch (cause) {
      throw new BillingProviderError(this.gateway, "Network error contacting PayPal", cause);
    }

    const json = (await response.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      links?: Array<{ href: string; rel: string }>;
    };

    if (!response.ok || !json.id) {
      throw new BillingProviderError(
        this.gateway,
        `PayPal rejected subscription creation: ${response.status}`,
      );
    }

    const approveLink = json.links?.find((l) => l.rel === "approve")?.href;
    if (!approveLink) {
      throw new BillingProviderError(this.gateway, "PayPal did not return an approval link");
    }

    return {
      checkoutUrl: approveLink,
      gatewayReference: json.id,
    };
  }

  async cancelSubscription(gatewaySubscriptionId: string): Promise<void> {
    const token = await this.getAccessToken();
    const response = await fetch(
      `${this.baseUrl}/v1/billing/subscriptions/${gatewaySubscriptionId}/cancel`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ reason: "User-initiated cancellation" }),
      },
    );

    // 204 No Content = success. 422 = already canceled (idempotent).
    if (response.status !== 204 && response.status !== 422) {
      const text = await response.text().catch(() => "");
      throw new BillingProviderError(
        this.gateway,
        `PayPal cancel failed (${response.status}): ${text}`,
      );
    }
  }

  async verifyWebhookSignature(rawBody: string, headers: Headers): Promise<void> {
    if (!this.isConfigured) throw new InvalidWebhookSignatureError(this.gateway);

    // The webhook ID is the PayPal dashboard's Webhook ID — NOT the client ID.
    // Passing the wrong value makes verify-webhook-signature always fail, so
    // fail closed with a clear log if it isn't configured.
    if (!this.webhookId) {
      logger.error(
        { gateway: this.gateway },
        "billing.paypal.webhook_id_missing — set PAYPAL_WEBHOOK_ID to verify PayPal webhooks",
      );
      throw new InvalidWebhookSignatureError(this.gateway);
    }

    // PayPal exposes a verification endpoint. We forward the headers + body.
    const token = await this.getAccessToken();
    const response = await fetch(`${this.baseUrl}/v1/notifications/verify-webhook-signature`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        auth_algo: headers.get("paypal-auth-algo"),
        cert_url: headers.get("paypal-cert-url"),
        transmission_id: headers.get("paypal-transmission-id"),
        transmission_sig: headers.get("paypal-transmission-sig"),
        transmission_time: headers.get("paypal-transmission-time"),
        webhook_id: this.webhookId, // The Webhook ID from the PayPal dashboard
        webhook_event: JSON.parse(rawBody),
      }),
    });

    const json = (await response.json().catch(() => ({}))) as {
      verification_status?: string;
    };
    if (json.verification_status !== "SUCCESS") {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
  }

  parseWebhook(rawBody: string, _headers: Headers): NormalizedWebhookEvent | null {
    let payload: {
      id?: string;
      event_type?: string;
      resource?: {
        id?: string;
        billing_agreement_id?: string;
        amount?: { total: string; currency: string };
        custom_id?: string;
      };
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return null;
    }

    if (!payload.id || !payload.event_type) return null;

    const type = mapPayPalEvent(payload.event_type);
    const subId = payload.resource?.billing_agreement_id ?? payload.resource?.id;

    return {
      eventId: `paypal:${payload.id}`,
      type,
      gatewaySubscriptionId: subId,
      gatewayInvoiceId: type.startsWith("invoice.") ? payload.resource?.id : undefined,
      amount: payload.resource?.amount
        ? {
            value: payload.resource.amount.total,
            currency: payload.resource.amount.currency,
          }
        : undefined,
      raw: payload,
    };
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.accessToken && this.accessToken.expiresAt > now + 60_000) {
      return this.accessToken.value;
    }

    const credentials = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64");
    const response = await fetch(`${this.baseUrl}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });

    if (!response.ok) {
      throw new BillingProviderError(
        this.gateway,
        `PayPal token request failed: ${response.status}`,
      );
    }

    const json = (await response.json()) as { access_token: string; expires_in: number };
    this.accessToken = {
      value: json.access_token,
      expiresAt: now + json.expires_in * 1000,
    };
    return json.access_token;
  }

  /**
   * PayPal Subscriptions requires a `plan_id` referring to a Plan that
   * already exists in your PayPal account. In a real implementation we'd
   * cache the mapping (planSlug+interval) → paypalPlanId in a small
   * `gateway_plans` table. For Phase 4 we error if the env doesn't have
   * a pre-configured plan ID; production deployments populate
   * PAYPAL_PLAN_<SLUG>_<INTERVAL> env vars.
   *
   * This is the right level of abstraction: keep the provider self-contained,
   * push deployment-time configuration to env.
   */
  private async ensurePayPalPlan(slug: string, interval: "monthly" | "yearly"): Promise<string> {
    const envKey = `PAYPAL_PLAN_${slug.toUpperCase()}_${interval.toUpperCase()}`;
    const planId = process.env[envKey];
    if (!planId) {
      // In dev we surface a clear error — in production this is a config gap.
      logger.warn(
        { envKey },
        "billing.paypal.plan_id_missing — set this in env to enable PayPal subscriptions",
      );
      throw new BillingProviderError(
        this.gateway,
        `PayPal plan ID not configured. Set ${envKey} in your environment.`,
      );
    }
    return planId;
  }
}

// ---------------------------------------------------------------------------
// PayPal event-type → normalised type mapping. Exported for tests.
// ---------------------------------------------------------------------------

export function mapPayPalEvent(eventType: string): WebhookEventType {
  switch (eventType) {
    case "BILLING.SUBSCRIPTION.CREATED":
      return "subscription.created";
    case "BILLING.SUBSCRIPTION.ACTIVATED":
      return "subscription.activated";
    case "BILLING.SUBSCRIPTION.UPDATED":
      return "subscription.updated";
    case "BILLING.SUBSCRIPTION.CANCELLED":
    case "BILLING.SUBSCRIPTION.EXPIRED":
      return "subscription.canceled";
    case "PAYMENT.SALE.COMPLETED":
    case "PAYMENT.CAPTURE.COMPLETED":
      return "invoice.paid";
    case "PAYMENT.SALE.DENIED":
    case "PAYMENT.CAPTURE.DENIED":
    case "BILLING.SUBSCRIPTION.PAYMENT.FAILED":
      return "invoice.failed";
    default:
      return "unknown";
  }
}
