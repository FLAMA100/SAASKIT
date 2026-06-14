import { env } from "@/env";
import type { BillingGateway } from "@/lib/db/schema";
import { isGatewayAllowedForMode } from "./classification";
import type { BillingProvider } from "./provider";
import { CampayProvider } from "./providers/campay";
import { CinetPayProvider } from "./providers/cinetpay";
import { LemonSqueezyProvider } from "./providers/lemon-squeezy";
import { MonetbilProvider } from "./providers/monetbil";
import { MtnMomoProvider } from "./providers/mtn-momo";
import { PayPalProvider } from "./providers/paypal";
import { getTenantBillingSettings } from "./settings";

/**
 * BillingService — the only entry point the application uses.
 *
 * Two-layer API:
 *
 *   GATEWAY-FIRST (for the webhook handler, where the URL path determines
 *   the gateway, not any tenant context):
 *     - providerFor(gateway) → BillingProvider
 *
 *   TENANT-FIRST (for outgoing checkouts and dashboards, where the answer
 *   depends on what the workspace owner has configured):
 *     - providersFor(tenantId) → ProviderAvailability[]
 *     - resolveGatewayFor(tenantId, requestedGateway?) → BillingGateway
 *
 * Adding a seventh provider:
 *   1. Implement `BillingProvider` in `providers/your-provider.ts`
 *   2. Add it to `PROVIDERS` map below
 *   3. Add the literal to `billingGatewayEnum` in schema.ts
 *   4. Add it to either LOCAL_GATEWAYS or GLOBAL_CARD_GATEWAYS in classification.ts
 *
 * That's it. Zero application code changes. This is the architectural
 * insight that justifies the abstraction.
 */

/**
 * Per-gateway availability for a specific tenant.
 *   - `configured`: the gateway has env credentials (the deployer set them)
 *   - `allowed`:    the gateway fits the tenant's billing mode
 *   - `preferred`:  the gateway is in the tenant's preferredGateways list
 *
 * A gateway is *offerable* to the tenant iff both `configured` and `allowed`.
 */
export interface ProviderAvailability {
  gateway: BillingGateway;
  configured: boolean;
  allowed: boolean;
  preferred: boolean;
}

// Lazy singletons — initialise once per process, reuse forever.
const providerInstances = new Map<BillingGateway, BillingProvider>();

const PROVIDER_FACTORIES: Record<BillingGateway, () => BillingProvider> = {
  monetbil: () => new MonetbilProvider(),
  cinetpay: () => new CinetPayProvider(),
  mtn_momo: () => new MtnMomoProvider(),
  campay: () => new CampayProvider(),
  paypal: () => new PayPalProvider(),
  lemon_squeezy: () => new LemonSqueezyProvider(),
};

const ALL_GATEWAYS = Object.keys(PROVIDER_FACTORIES) as BillingGateway[];

class BillingService {
  /**
   * Deployer-chosen default. Used as a last-resort fallback if a tenant has
   * not configured any preferred gateways and there's only one viable
   * option (or for the webhook handler's `activeProvider` accessor, which
   * is only used by code paths that exist before tenant context is known).
   */
  get defaultGateway(): BillingGateway {
    return env.BILLING_PROVIDER;
  }

  /** Backward-compat: the deployer-default provider for non-tenant contexts. */
  get activeGateway(): BillingGateway {
    return this.defaultGateway;
  }
  get activeProvider(): BillingProvider {
    return this.providerFor(this.activeGateway);
  }

  /**
   * Look up a provider by gateway literal. Used by webhook handlers, where
   * the URL determines which provider to use (`/api/webhooks/cinetpay`).
   * Pure routing — no tenant context, no settings lookup.
   */
  providerFor(gateway: BillingGateway): BillingProvider {
    const cached = providerInstances.get(gateway);
    if (cached) return cached;
    const factory = PROVIDER_FACTORIES[gateway];
    if (!factory) {
      throw new Error(`No provider registered for gateway: ${gateway}`);
    }
    const instance = factory();
    providerInstances.set(gateway, instance);
    return instance;
  }

  /**
   * Return per-gateway availability for a tenant. Used by:
   *   - GET /api/v1/billing/providers/available (the public API endpoint)
   *   - the dashboard's checkout selector
   *   - the billing-settings page when listing which gateways the tenant
   *     can choose to prefer
   *
   * The result is stable-sorted — preferred first, then by insertion order.
   */
  async providersFor(tenantId: string): Promise<ProviderAvailability[]> {
    const settings = await getTenantBillingSettings(tenantId);
    const preferredSet = new Set(settings.preferredGateways);

    const availability = ALL_GATEWAYS.map((gateway) => ({
      gateway,
      configured: this.providerFor(gateway).isConfigured,
      allowed: isGatewayAllowedForMode(gateway, settings.mode),
      preferred: preferredSet.has(gateway),
    }));

    // Preferred gateways first, in the order the tenant configured them.
    return availability.sort((a, b) => {
      if (a.preferred && !b.preferred) return -1;
      if (!a.preferred && b.preferred) return 1;
      if (a.preferred && b.preferred) {
        return (
          settings.preferredGateways.indexOf(a.gateway) -
          settings.preferredGateways.indexOf(b.gateway)
        );
      }
      return 0;
    });
  }

  /**
   * Pick which gateway to use for a tenant's checkout. Resolution order:
   *
   *   1. If `requestedGateway` is given, validate it's configured AND
   *      allowed AND return it. (Customer-facing UX: "I want to pay with
   *      PayPal specifically.")
   *   2. Otherwise, walk the tenant's `preferredGateways` in order; return
   *      the first one that is configured AND allowed.
   *   3. Otherwise, return the first configured+allowed gateway.
   *   4. If nothing is available, throw — the tenant has no usable gateway
   *      under their current settings. The route handler should return 503.
   */
  async resolveGatewayFor(
    tenantId: string,
    requestedGateway?: BillingGateway,
  ): Promise<BillingGateway> {
    const availability = await this.providersFor(tenantId);
    const offerable = availability.filter((p) => p.configured && p.allowed);

    if (requestedGateway) {
      const found = offerable.find((p) => p.gateway === requestedGateway);
      if (!found) {
        throw new GatewayNotAvailableError(requestedGateway, tenantId);
      }
      return requestedGateway;
    }

    // providersFor already sorted preferred-first, so the first offerable
    // is automatically the right answer.
    if (offerable.length === 0) {
      throw new GatewayNotAvailableError(null, tenantId);
    }
    // biome-ignore lint/style/noNonNullAssertion: length check above guarantees this
    return offerable[0]!.gateway;
  }
}

/**
 * Thrown when no gateway is available for the tenant — either the
 * specifically-requested one is missing/blocked, or none are configured.
 * Route handlers should catch and return 503 with a descriptive error.
 */
export class GatewayNotAvailableError extends Error {
  constructor(
    public readonly requestedGateway: BillingGateway | null,
    public readonly tenantId: string,
  ) {
    super(
      requestedGateway
        ? `Gateway "${requestedGateway}" is not available for tenant ${tenantId} (either not configured at the deployment level, or not allowed under the tenant's billing mode).`
        : `No billing gateway is available for tenant ${tenantId} under their current billing mode.`,
    );
    this.name = "GatewayNotAvailableError";
  }
}

export const billingService = new BillingService();
