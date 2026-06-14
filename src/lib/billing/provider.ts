import type { BillingGateway } from "@/lib/db/schema";

/**
 * The Payment Abstraction Layer.
 *
 * Every gateway (Monetbil, MTN MoMo, CinetPay, Campay, PayPal, Lemon Squeezy)
 * implements this same interface. The application code calls `BillingService`,
 * which delegates to whichever provider is configured via `BILLING_PROVIDER`.
 *
 * This is the architectural insight worth defending academically:
 *
 *   - **Open/Closed**: adding a seventh gateway costs ZERO changes to existing
 *     code. Just create a new provider file, add it to the router map.
 *
 *   - **Dependency Inversion**: the dashboard, the API routes, and the
 *     webhook handler all depend on the *interface*, not on Stripe or PayPal
 *     specifically. Swapping providers is one env var change.
 *
 *   - **Strategy pattern**: each gateway's quirks (1-step vs 3-step OAuth,
 *     polling vs webhooks, mobile-money vs card) live INSIDE the provider
 *     and never leak out.
 *
 * Why this matters for Cameroon:
 *   Stripe doesn't operate here. Without an abstraction layer you're locked
 *   to whatever single gateway you build against — and if it breaks, your
 *   business stops. This abstraction means Monetbil → CinetPay is a one-line
 *   environment change, not a rewrite.
 */

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export interface CreateCheckoutInput {
  /** The tenant initiating the purchase. */
  tenantId: string;
  /** The user clicking "subscribe". For audit and email association. */
  userId: string;
  /** Email of the buyer (passed to gateway for receipts). */
  email: string;
  /** The plan slug (free | pro | enterprise) — provider looks up price from DB. */
  planSlug: string;
  /** monthly | yearly */
  interval: "monthly" | "yearly";
  /** Where the gateway should redirect after payment (success or cancel). */
  returnUrl: string;
  /** Optional metadata stored with the subscription record. */
  metadata?: Record<string, string>;
}

export interface CreateCheckoutResult {
  /** URL to redirect the buyer to. */
  checkoutUrl: string;
  /** Gateway-specific reference for matching webhook events back to this checkout. */
  gatewayReference: string;
}

// ---------------------------------------------------------------------------
// Webhook events — normalised across all gateways
// ---------------------------------------------------------------------------

export type WebhookEventType =
  | "subscription.created"
  | "subscription.activated"
  | "subscription.updated"
  | "subscription.canceled"
  | "subscription.payment_succeeded"
  | "subscription.payment_failed"
  | "invoice.paid"
  | "invoice.failed"
  | "unknown";

export interface NormalizedWebhookEvent {
  /**
   * A stable, gateway-unique ID for this event. Used to detect duplicates
   * (lesson L4 — webhook idempotency is not optional).
   */
  eventId: string;
  type: WebhookEventType;
  /** Gateway's subscription identifier, if applicable. */
  gatewaySubscriptionId?: string;
  /** Gateway's invoice/payment identifier, if applicable. */
  gatewayInvoiceId?: string;
  /** Amount and currency paid, for invoice events. */
  amount?: { value: string; currency: string };
  /** Custom data we attached when creating the checkout — this is how we
   * map a webhook back to OUR tenant_id. */
  metadata?: Record<string, string>;
  /** The raw webhook body, kept for audit and debugging. */
  raw: unknown;
}

// ---------------------------------------------------------------------------
// The contract
// ---------------------------------------------------------------------------

export interface BillingProvider {
  /** Constant identifier — used by BillingService for routing. */
  readonly gateway: BillingGateway;

  /**
   * Whether this provider has all required environment configured.
   * BillingService asks each provider this before routing — useful in dev
   * to fall through to a "no provider" error rather than crashing in the
   * provider's constructor.
   */
  readonly isConfigured: boolean;

  /**
   * Create a checkout session and return the URL to redirect the user to.
   * The gateway will eventually fire a webhook back; the metadata returned
   * here is what BillingService will store in the subscription row so the
   * webhook can be matched.
   */
  createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult>;

  /**
   * Cancel an active subscription. Should be idempotent — calling twice
   * with the same gateway subscription ID must not error.
   */
  cancelSubscription(gatewaySubscriptionId: string): Promise<void>;

  /**
   * Verify the webhook signature. EVERY provider MUST implement this; trust
   * NO incoming webhook without it. Throws on signature mismatch.
   */
  verifyWebhookSignature(rawBody: string, headers: Headers): Promise<void>;

  /**
   * Parse the raw webhook into a normalised event. Returns `null` if the
   * payload is for an event type we don't care about.
   *
   * IMPORTANT: this method must be called AFTER verifyWebhookSignature.
   */
  parseWebhook(rawBody: string, headers: Headers): NormalizedWebhookEvent | null;
}

/**
 * Error thrown by providers for any unrecoverable failure during a checkout
 * or webhook operation. The webhook handler catches this and returns a
 * 4xx/5xx so the gateway will retry.
 */
export class BillingProviderError extends Error {
  constructor(
    public readonly gateway: BillingGateway,
    message: string,
    public override readonly cause?: unknown,
  ) {
    super(`[${gateway}] ${message}`);
    this.name = "BillingProviderError";
  }
}

/**
 * Throw when a webhook signature is invalid. The handler MUST return 401 so
 * the gateway knows to investigate.
 */
export class InvalidWebhookSignatureError extends BillingProviderError {
  constructor(gateway: BillingGateway, cause?: unknown) {
    super(gateway, "Webhook signature verification failed", cause);
    this.name = "InvalidWebhookSignatureError";
  }
}
