# ADR-0003: BillingProvider interface for multi-gateway support

**Status:** Accepted
**Date:** 2026-05-09
**Decider:** Ndi Che Atia

## Context

The thesis of this project is that African SaaS startups can't use Stripe — they need
local payment gateways (Monetbil, MTN MoMo, CinetPay, Campay) for mobile money, and
global options (PayPal, Lemon Squeezy) for international cards. A SaaS starter that
hardcodes Stripe is useless for that audience.

The requirements:
- Six gateways must work, today, with one swap-by-env-var
- Adding a seventh gateway must not require touching existing gateway code
- The dashboard, checkout, and webhook handler must not know which gateway is active
- Each gateway has its own quirks (1-step vs 3-step OAuth, polling vs callbacks,
  signature scheme, currency); these must stay isolated
- Webhook handlers must be idempotent across all gateways (lesson L4)

This is a textbook case for the **Strategy pattern** — the family of algorithms with
varying behaviour but common interface — combined with the **Open/Closed Principle**
(open for extension, closed for modification).

## Decision

Define a single `BillingProvider` TypeScript interface with five methods:

```typescript
interface BillingProvider {
  readonly gateway: GatewayName;
  isConfigured(): boolean;
  createCheckout(args: CheckoutArgs): Promise<CheckoutResult>;
  cancelSubscription(gatewaySubId: string): Promise<void>;
  verifyWebhookSignature(rawBody: string, headers: Headers): Promise<void>;
  parseWebhook(rawBody: string, headers: Headers): Promise<NormalizedWebhookEvent>;
}
```

Implement the interface six times (`MonetbilProvider`, `MtnMomoProvider`,
`CinetPayProvider`, `CampayProvider`, `PaypalProvider`, `LemonSqueezyProvider`).
Route to the active one via a singleton `BillingService` indexed by the
configured environment variables.

The webhook handler at `/api/webhooks/[gateway]/route.ts` is gateway-agnostic — it
reads the URL parameter, picks the provider, and runs the same five steps:

1. Read raw body (so signature verification has the bytes the gateway signed)
2. `provider.verifyWebhookSignature(rawBody, headers)` — throw on bad signature
3. `provider.parseWebhook(rawBody, headers)` — return a `NormalizedWebhookEvent`
4. INSERT into `processed_webhook_events (gateway, event_id)` — unique constraint
   short-circuits duplicates with HTTP 200
5. Apply the normalised event to subscriptions/invoices

## Consequences

### Positive

- **Strategy + Open/Closed + Dependency Inversion in one diagram** — a defence
  committee can be shown the interface, the six implementations, and the singleton
  router, and all three SOLID principles are demonstrated in real working code.
- **Adding a seventh gateway is bounded** — write one new file in
  `src/lib/billing/providers/`, register it in the factory map, add env vars. Touch
  zero existing gateway files. Webhook handler, subscription logic, dashboard, plan
  resolution: all unchanged.
- **Webhook idempotency is enforced once, not six times** — the universal handler
  inserts into `processed_webhook_events` BEFORE applying the event. Any gateway that
  retries a webhook hits the unique constraint and gets a 200 without double-processing.
  This is L4 in `lessons.md` made structural.
- **Prices live in the database, not in providers** — every provider's `createCheckout`
  reads the price from the `plans` table. Lesson L3 enforced architecturally: there is
  nowhere in any provider that you could hardcode a price even by accident, because the
  amount comes in via `args` after a DB lookup at the call site.

### Negative

- **Six providers means six integration test surfaces** — we have unit tests covering
  the signature math (Monetbil's MD5, Lemon Squeezy's HMAC-SHA256, Campay's HS256 JWT)
  and the event mapping, but real end-to-end tests against the live gateways are out of
  scope (each requires a sandbox account that takes hours to provision). This is
  documented; the unit tests cover what we can and the structure makes the
  gateway-specific code small enough to read and review by hand.
- **The interface is at v1** — if a seventh gateway needs something the current methods
  don't support (e.g., partial refunds, plan migration), we may need to extend the
  interface. We accept that v2 is plausible. The six existing providers will need
  patching to satisfy any added method, but that's a straightforward refactor.

### Neutral

- The `NormalizedWebhookEvent` shape is the harder design choice than the interface
  itself. We landed on 8 event types covering the full subscription lifecycle (created,
  activated, past-due, cancelled, payment-succeeded, payment-failed, refunded, expired).
  Mapping any gateway's events to these eight is a documented exercise per provider.
- Each provider exports a typed error class extending `BillingProviderError` with
  `cause` set to the underlying gateway error. Centralised logging treats them uniformly.

## References

- [`src/lib/billing/provider.ts`](../../src/lib/billing/provider.ts) — interface and
  shared error types
- [`src/lib/billing/providers/`](../../src/lib/billing/providers/) — six
  implementations
- [`src/lib/billing/service.ts`](../../src/lib/billing/service.ts) — singleton router
- [`src/app/api/webhooks/[gateway]/route.ts`](../../src/app/api/webhooks/[gateway]/route.ts) —
  universal webhook handler
- [`tests/unit/billing.test.ts`](../../tests/unit/billing.test.ts) — 41 tests covering
  signature math and event mapping across all six providers
- Lesson L3 (DB-driven prices) and L4 (idempotency table FIRST) in
  [`tasks/lessons.md`](../../tasks/lessons.md)
