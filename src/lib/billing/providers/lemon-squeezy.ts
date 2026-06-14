import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/env";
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
 * Lemon Squeezy — Stripe alternative that operates as Merchant of Record.
 * Handles VAT/sales tax compliance globally — invaluable when your customers
 * are in 50 different jurisdictions and you don't want to file 50 tax returns.
 *
 * Docs: https://docs.lemonsqueezy.com/api
 *
 * Auth: API key (Bearer token).
 * Webhooks: HMAC-SHA256 of the raw body, hex-encoded, in `X-Signature`.
 *
 * Note on plan IDs: like PayPal, Lemon Squeezy requires variant IDs configured
 * in their dashboard. We map plan-slug + interval → variant ID via env.
 */
export class LemonSqueezyProvider implements BillingProvider {
  readonly gateway = "lemon_squeezy" as const;

  private readonly apiKey: string | undefined = env.LEMON_SQUEEZY_API_KEY;
  private readonly webhookSecret: string | undefined = env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  private readonly storeId: string | undefined = env.LEMON_SQUEEZY_STORE_ID;

  get isConfigured(): boolean {
    return Boolean(this.apiKey && this.webhookSecret && this.storeId);
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (!this.isConfigured) {
      throw new BillingProviderError(this.gateway, "Lemon Squeezy credentials not configured");
    }

    const variantId = this.resolveVariantId(input.planSlug, input.interval);

    let response: Response;
    try {
      response = await fetch("https://api.lemonsqueezy.com/v1/checkouts", {
        method: "POST",
        headers: {
          Accept: "application/vnd.api+json",
          "Content-Type": "application/vnd.api+json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          data: {
            type: "checkouts",
            attributes: {
              checkout_data: {
                email: input.email,
                custom: {
                  tenant_id: input.tenantId,
                  user_id: input.userId,
                  plan_slug: input.planSlug,
                  interval: input.interval,
                },
              },
              product_options: { redirect_url: `${input.returnUrl}?status=success` },
            },
            relationships: {
              store: { data: { type: "stores", id: this.storeId } },
              variant: { data: { type: "variants", id: variantId } },
            },
          },
        }),
      });
    } catch (cause) {
      throw new BillingProviderError(this.gateway, "Network error contacting Lemon Squeezy", cause);
    }

    const json = (await response.json().catch(() => ({}))) as {
      data?: { id?: string; attributes?: { url?: string } };
      errors?: Array<{ detail?: string }>;
    };

    if (!response.ok || !json.data?.attributes?.url) {
      throw new BillingProviderError(
        this.gateway,
        `Lemon Squeezy rejected checkout: ${json.errors?.[0]?.detail ?? response.statusText}`,
      );
    }

    return {
      checkoutUrl: json.data.attributes.url,
      // The checkout ID is temporary; the subscription ID arrives via webhook.
      // We use the checkout ID as the initial reference and update later.
      gatewayReference: json.data.id ?? "",
    };
  }

  async cancelSubscription(gatewaySubscriptionId: string): Promise<void> {
    if (!this.apiKey) {
      throw new BillingProviderError(this.gateway, "API key not configured");
    }
    const response = await fetch(
      `https://api.lemonsqueezy.com/v1/subscriptions/${gatewaySubscriptionId}`,
      {
        method: "DELETE",
        headers: {
          Accept: "application/vnd.api+json",
          Authorization: `Bearer ${this.apiKey}`,
        },
      },
    );
    if (!response.ok && response.status !== 404) {
      throw new BillingProviderError(
        this.gateway,
        `Lemon Squeezy cancel failed: ${response.status}`,
      );
    }
  }

  async verifyWebhookSignature(rawBody: string, headers: Headers): Promise<void> {
    if (!this.webhookSecret) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
    const signature = headers.get("x-signature");
    if (!signature) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
    const expected = createHmac("sha256", this.webhookSecret).update(rawBody).digest("hex");

    const a = Buffer.from(signature, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new InvalidWebhookSignatureError(this.gateway);
    }
  }

  parseWebhook(rawBody: string, _headers: Headers): NormalizedWebhookEvent | null {
    let payload: {
      meta?: {
        event_name?: string;
        custom_data?: Record<string, string>;
        webhook_id?: string;
      };
      data?: {
        id?: string;
        type?: string;
        attributes?: {
          subscription_id?: number;
          total?: number;
          currency?: string;
          status?: string;
        };
      };
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return null;
    }

    const eventName = payload.meta?.event_name;
    const dataId = payload.data?.id;
    if (!eventName || !dataId) return null;

    const type = mapLemonSqueezyEvent(eventName);
    const subId =
      payload.data?.type === "subscriptions"
        ? dataId
        : payload.data?.attributes?.subscription_id?.toString();

    return {
      eventId: `lemon_squeezy:${payload.meta?.webhook_id ?? `${eventName}:${dataId}`}`,
      type,
      gatewaySubscriptionId: subId,
      gatewayInvoiceId: payload.data?.type === "subscription-invoices" ? dataId : undefined,
      amount: payload.data?.attributes?.total
        ? {
            // Lemon Squeezy returns amounts in cents — divide for our decimal column.
            value: (payload.data.attributes.total / 100).toFixed(2),
            currency: payload.data.attributes.currency ?? "USD",
          }
        : undefined,
      metadata: payload.meta?.custom_data,
      raw: payload,
    };
  }

  private resolveVariantId(slug: string, interval: "monthly" | "yearly"): string {
    const envKey = `LEMON_SQUEEZY_VARIANT_${slug.toUpperCase()}_${interval.toUpperCase()}`;
    const variantId = process.env[envKey];
    if (!variantId) {
      throw new BillingProviderError(
        this.gateway,
        `Lemon Squeezy variant ID not configured. Set ${envKey} in your environment.`,
      );
    }
    return variantId;
  }
}

export function mapLemonSqueezyEvent(eventName: string): WebhookEventType {
  switch (eventName) {
    case "subscription_created":
      return "subscription.created";
    case "subscription_updated":
      return "subscription.updated";
    case "subscription_cancelled":
    case "subscription_expired":
      return "subscription.canceled";
    case "subscription_payment_success":
      return "invoice.paid";
    case "subscription_payment_failed":
      return "invoice.failed";
    default:
      return "unknown";
  }
}
