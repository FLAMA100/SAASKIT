import type { BillingGateway, BillingMode } from "@/lib/db/schema";

/**
 * Gateway classification — which gateways are "local" (mobile money,
 * XAF-denominated, African focus) vs "global card / merchant-of-record".
 *
 * The mapping lives here, not in service.ts, so that adding a seventh
 * gateway only requires editing one constant — not branching logic that
 * other parts of the code can drift from.
 *
 * When adding a new gateway:
 *   1. Add it to the enum in schema.ts
 *   2. Add it here in the right bucket
 *   3. Create the provider class
 *   4. Register in PROVIDER_FACTORIES
 * Steps 2 + 3 + 4 are the entirety of the change. The webhook handler,
 * dashboard, checkout route, and limit helpers don't move.
 */

export const LOCAL_GATEWAYS: readonly BillingGateway[] = [
  "monetbil",
  "mtn_momo",
  "cinetpay",
  "campay",
] as const;

export const GLOBAL_CARD_GATEWAYS: readonly BillingGateway[] = ["paypal", "lemon_squeezy"] as const;

/**
 * Check whether a gateway is allowed under a tenant's billing mode.
 *
 *   local_only       → only local gateways are allowed
 *   global_card_only → only global card gateways are allowed
 *   hybrid           → both buckets are allowed (default)
 *
 * Used by BillingService.providersFor and resolveGatewayFor.
 */
export function isGatewayAllowedForMode(gateway: BillingGateway, mode: BillingMode): boolean {
  switch (mode) {
    case "local_only":
      return LOCAL_GATEWAYS.includes(gateway);
    case "global_card_only":
      return GLOBAL_CARD_GATEWAYS.includes(gateway);
    case "hybrid":
      return true;
  }
}

/** Friendly labels for the UI. */
export const BILLING_MODE_LABELS: Record<BillingMode, string> = {
  local_only: "Local payments only",
  global_card_only: "Global cards only",
  hybrid: "Both (recommended)",
};

export const BILLING_MODE_DESCRIPTIONS: Record<BillingMode, string> = {
  local_only:
    "Only African mobile-money gateways will be offered to your customers (Monetbil, MTN MoMo, CinetPay, Campay).",
  global_card_only:
    "Only global card / merchant-of-record gateways will be offered to your customers (PayPal, Lemon Squeezy).",
  hybrid: "Both local and global gateways are offered; customers pick at checkout.",
};
