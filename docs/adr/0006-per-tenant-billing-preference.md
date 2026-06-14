# ADR-0006: Per-tenant billing preference without per-tenant credentials

**Status:** Accepted
**Date:** 2026-05-18
**Decider:** Ndi Che Atia

## Context

ADR-0003 established the `BillingProvider` interface with one active provider chosen
process-wide via the `BILLING_PROVIDER` env var. This is correct for a single-tenant
deployment but inconsistent with the project's defended title — *Multi-Tenant SaaS
Platform with Integrated African Payment Gateways*. If every workspace inside one
deployment is forced to use the same gateway, the system is technically multi-tenant
in the data dimension (rows scoped by `tenant_id`) but **not** multi-tenant in the
billing dimension.

This matters concretely: a Cameroonian SaaS deployment of SaaSKit might want to serve
two kinds of customers — local customers paying via Monetbil/MTN MoMo, and international
customers paying via PayPal/Lemon Squeezy. With a process-wide gateway choice, the
deployer would have to either pick one bucket (losing the other audience) or run two
deployments (operational pain). Neither is the answer the abstraction promised.

A second question the title raises: *should each tenant supply their own gateway
credentials, like Clerk users supply their own OAuth client IDs?* That's the
**hosted-BaaS** product shape we explored at length (see project discussion notes).
For the v1 deliverable, the answer is no — SaaSKit is shipped as an **open-source
template** that a developer clones, deploys, and owns. Credentials are theirs and live
in env vars. The hosted version is a planned evolution (see "Migration path" below)
but explicitly out of scope for v1.

## Decision

Split the responsibility:

- **Credentials remain at the deployment layer (env vars).** The SaaSKit deployer
  configures which gateways are *available* across the whole installation.
- **Preference moves to the tenant layer (`tenant_billing_settings` table).** Each
  workspace independently chooses:
  - a `mode` — `local_only`, `global_card_only`, or `hybrid` — constraining which
    *bucket* of gateways they want to expose to their end-users
  - a `preferred_gateways` array — ordering the fallback chain within the allowed
    bucket

A gateway is **offerable** to a tenant iff: (a) the deployer has configured its env
credentials, AND (b) it fits the tenant's mode.

The classification of gateways into buckets (`local: monetbil, mtn_momo, cinetpay,
campay` and `global_card: paypal, lemon_squeezy`) lives in `src/lib/billing/classification.ts`
as a single constant. Adding a seventh gateway means editing one bucket plus the
provider class — same one-touch property as before.

### API shape

`BillingService` gains two methods alongside the existing `providerFor(gateway)`:

```typescript
providersFor(tenantId): Promise<ProviderAvailability[]>
resolveGatewayFor(tenantId, requestedGateway?): Promise<BillingGateway>
```

`providerFor(gateway)` remains for the webhook handler (where the URL path determines
the gateway, not any tenant context). `resolveGatewayFor` is the new outgoing entry
point: pass it the tenant ID, optionally a customer-chosen gateway, and it returns the
correct provider (or throws `GatewayNotAvailableError` if nothing fits).

The `/api/billing/checkout` route now calls `resolveGatewayFor`. The webhook handler
at `/api/webhooks/[gateway]` is unchanged — gateway identification is from the URL.

## Consequences

**Positive:**

- The thesis title is now operationally true: each tenant has independent billing-gateway
  semantics within one deployment.
- No credentials in the database — the security profile of v1 is unchanged. No KMS
  setup, no rotation story to defend, no encryption-at-rest review.
- The `BillingProvider` interface didn't move. Six existing implementations and the
  webhook handler are untouched. The change is purely additive at the service layer.
- Three new public endpoints (`/v1/billing/providers/available`, `/v1/billing/settings`,
  `PUT /v1/billing/settings`) round out the API surface that the title implies.

**Negative / trade-offs:**

- A tenant cannot configure their own gateway credentials. If two tenants both want
  Monetbil but with different merchant accounts, this v1 cannot serve them — they'd
  need separate deployments. That's intentional for the open-source-template model
  (each developer owns their deployment) and is documented as the boundary.
- The `mode` enum is closed (three values). A future "I want only Lemon Squeezy" use
  case is expressible via `global_card_only` + `preferred_gateways: ["lemon_squeezy"]`,
  but if someone wanted, say, a `local_with_paypal_fallback` mode, that's a new enum
  value and a migration. Three modes is the right starting point — wider taxonomies
  emerge with usage data, not before.

## Migration path to per-tenant credentials (Stage 2 / hosted BaaS)

If/when SaaSKit grows into a hosted BaaS product, the data model is already prepared.
The changes required are mechanical:

1. Add a `credentials_encrypted` `jsonb` column to `tenant_billing_settings` (encrypted
   with a deployment-level KMS key).
2. Add a `credentials_kms_key_id` column for rotation tracking.
3. Refactor each `BillingProvider` constructor to accept a credentials object instead
   of reading from `env`.
4. Refactor `BillingService.providerFor` / `providersFor` to instantiate per-request
   instead of reusing process-singleton instances (since each tenant now has different
   credentials).

No application-code, dashboard, or webhook-handler changes are required outside that
list. The two-layer split (credentials at one layer, preferences at another) is
already in place; Stage 2 just moves the credentials layer down one level.

## Alternatives considered

**Per-tenant credentials in v1.** Rejected on scope grounds — encryption-at-rest setup,
rotation, breach-disclosure procedures, and per-request decryption are significant
work that doesn't strengthen the defended title meaningfully versus the simpler
deployment-level approach. The hosted version that *would* benefit from it is a
separate product.

**Plan-driven gateway list.** Considered: store allowed gateways on the plan row instead
of the tenant row. Rejected because gateway preference is a tenant operational choice,
not a billing-tier feature — it shouldn't be coupled to subscription plans (and would
create awkward forced upgrades to switch payment methods).

**Drop the `mode` enum and use only `preferred_gateways`.** Considered: let tenants just
list which gateways they want, no buckets. Rejected because the three-mode framing is
the clearest mental model for the typical user ("I serve African customers" /
"I serve international customers" / "both"), and the mode acts as a safety rail —
preventing accidental misconfigurations like "I'm a Cameroonian SaaS but somehow my
preferred list only contains PayPal." Modes plus preferences within modes is
strictly more expressive than just preferences.

## References

- ADR-0003 — Billing provider interface
- `src/lib/billing/classification.ts` — gateway → bucket mapping
- `src/lib/billing/settings.ts` — `tenant_billing_settings` read/write
- `src/lib/billing/service.ts` — `providersFor` and `resolveGatewayFor`
- Migration `drizzle/0001_panoramic_harrier.sql`
