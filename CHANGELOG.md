# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Production deployment guide** ([`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)) —
  managed Postgres + migrations, the full env-var reference, per-gateway go-live
  (webhook URLs, sandbox→production, the per-plan PayPal/Lemon Squeezy IDs),
  Vercel and Docker deploy paths, a post-deploy checklist, and a troubleshooting
  table. Linked from the README.
- **Production `Dockerfile`** — multi-stage build of the Next.js standalone
  output, runs as a non-root user. `NEXT_PUBLIC_APP_URL` is a build arg
  (Next inlines it at build time).
- **Documented the previously-undocumented required gateway env vars** in
  `.env.example`: `PAYPAL_PLAN_<SLUG>_<INTERVAL>` and
  `LEMON_SQUEEZY_VARIANT_<SLUG>_<INTERVAL>`. These are read at checkout time and
  the provider errors without them, but they were absent from every doc — a
  guaranteed stumble for anyone enabling PayPal or Lemon Squeezy.

### Fixed

- **Invoice deduplication is now enforced by a real constraint.** Added a
  unique index on `invoices(gateway, gateway_invoice_id)` (migration
  `0002_invoice_gateway_unique`). The webhook handler's `onConflictDoNothing`
  previously named no target and relied on a uniqueness that the schema never
  declared, so duplicate invoices could be inserted if an event slipped past
  the `processed_webhook_events` short-circuit. The insert now targets the new
  index — genuine defense in depth, not a hopeful comment.
- **Plan-limit enforcement is no longer racy.** `checkApiKeyLimit` /
  `checkSeatLimit` followed by an insert was a TOCTOU race — two concurrent
  requests could both pass the count check and exceed the cap. Introduced
  `withTenantResourceLock`, which runs check + insert inside a transaction
  holding a per-tenant `pg_advisory_xact_lock`. The API-key create and member
  invite routes now use it. Different tenants never contend; the same tenant
  serialises.
- **Webhook side effects are now durable on serverless.** In the webhook
  handler, `recordPaymentTransaction` and `emitEvent` were fire-and-forget
  (`void`). On a freeze-after-response serverless runtime the floating promise
  can be dropped before the DB write runs, silently losing the payment-attempt
  row and the notification event while the webhook is already marked processed.
  Both are now awaited before the 200 response. They still never throw, so the
  await can't break the response path.

### Changed

- **CI now runs the E2E suite.** The `ci.yml` workflow seeds demo data, installs
  the Playwright Chromium browser, assembles the Next.js standalone server's
  static assets, and runs `pnpm e2e` against the production build — so the
  README's "CI runs all of the above" claim now includes the 6 Playwright
  journeys it always listed.

## [0.2.0] — 2026-05-18

### Added

- **Per-tenant billing preference.** New `tenant_billing_settings` table
  stores each workspace's chosen mode (`local_only` / `global_card_only` /
  `hybrid`) and ordered list of preferred gateways. Default mode is
  `hybrid`. Credentials remain at the deployment layer (env vars) —
  preferences are tenant-scoped. ADR-0006 documents the rationale and the
  migration path to per-tenant credentials.
- **Campay** as a sixth payment gateway. Cameroon-based aggregator for
  MTN MoMo + Orange Money. Token-cached username/password auth; webhook
  signature is an HS256 JWT in the body's `signature` field. The
  `verifyHs256Jwt` helper is exported separately and exercised by 5
  pure-function unit tests including alg-confusion and payload-tampering
  defenses.
- **`BillingService.providersFor(tenantId)`** — returns per-gateway
  availability (`configured`, `allowed`, `preferred`, `offerable`) for a
  tenant.
- **`BillingService.resolveGatewayFor(tenantId, requestedGateway?)`** —
  picks the right gateway for a checkout, respecting tenant mode and
  preferred order. Throws `GatewayNotAvailableError` (→ 503) when no
  offerable gateway exists.
- **Gateway classification module** (`src/lib/billing/classification.ts`)
  with `LOCAL_GATEWAYS`, `GLOBAL_CARD_GATEWAYS`, `isGatewayAllowedForMode`,
  and friendly labels/descriptions for UI consumption.
- **Five new public API endpoints** under `/api/v1`:
  - `GET /billing/providers/available` — per-gateway availability picture
  - `GET /billing/settings` — read tenant mode + preferred gateways
  - `PUT /billing/settings` — update them (requires `billing:manage` scope)
  - `GET /invoices` — paginated invoice history with optional status filter
    and `?include=transactions` side-load
  - `GET /permissions` — full RBAC matrix as JSON for SDK consumers
- **Session-authed dashboard endpoints** at `/api/billing/settings` (GET +
  PUT) so the dashboard can manage tenant preferences without minting an
  API key.
- **Event stream (write-side).** New `notification_events` table; new
  `emitEvent()` helper called alongside `audited()` from the billing
  checkout route and the webhook handler. Captures
  `billing.checkout_initiated`, `billing.payment_received`,
  `billing.payment_failed`, `billing.subscription_canceled`,
  `billing.settings_updated`. No consumer in v1 — the consumer (rules
  engine + dispatcher) is a planned separate module.
- **Payment transactions table** — `payment_transactions` is now populated
  by the webhook handler on `invoice.paid` and `invoice.failed`, separate
  from the existing `invoices` accounting row. Unique
  `(gateway, gateway_transaction_id)` provides defence-in-depth idempotency.
  Transactions are exposed via `GET /api/v1/invoices?include=transactions`.
- **Generic Idempotency-Key middleware** at `src/lib/idempotency.ts`. The
  `withIdempotency(req, ctx, rawBody, handler)` wrapper handles the
  Stripe-style contract: same key + same body → cached response with
  `X-Idempotent-Replay: true`; same key + different body → 409 conflict;
  no key → handler runs normally. Wired into `/api/billing/checkout`.
- **Rate limit on payment checkout** — new `paymentCheckout` limiter
  (10 attempts per user per hour), wired into `/api/billing/checkout` with
  proper `X-RateLimit-*` and `Retry-After` headers on 429.
- **Billing preferences dashboard UI** — new "Payment methods" card on
  `/dashboard/billing` with three-mode radio selector and gateway checklist.
  Unconfigured gateways are visible but disabled with a "no credentials"
  badge so deployers can see the picture at a glance.
- **OpenAPI spec v1.1.0** — extended from 3 to 8 documented endpoints
  with new schemas (`Invoice`, `BillingMode`, `BillingSettings`,
  `ProviderAvailability`, `Role`, `Permission`).
- **25 new unit tests** (21 classification + 4 idempotency surface)
  added in this release. Combined test count: **146 passing**.

### Changed

- `/api/billing/checkout` now accepts an optional `gateway` body field. When
  omitted, the tenant's preferred gateways are walked in order. When
  supplied, it's validated against the tenant's allowed set; a 503 is
  returned with `error.code: "gateway_not_available"` if not.
- Webhook handler now emits internal events after applying state changes
  (idempotent retries don't double-emit thanks to the existing
  `processed_webhook_events` short-circuit).
- 13 new unit tests for Campay (JWT primitive, status mapping, negative
  signature paths) — included in the 146 total reported above.

### Migration

```
DATABASE_URL=postgresql://... pnpm db:push
```

Migration `drizzle/0001_panoramic_harrier.sql` is additive — no destructive
DDL. New enum value `campay` is added to the existing `billing_gateway` type
via `ALTER TYPE ... ADD VALUE` (Postgres ≥ 12).

## [0.1.0] — 2026-05

### Added

- Multi-tenant foundation: 13-table Postgres schema (Drizzle ORM, snake_case),
  tenant scoping on every business table, tenant switcher in the dashboard.
- Authentication via Better Auth 1.6: email/password, email verification,
  password reset, optional OAuth (Google, GitHub), 5-minute cookie cache for
  edge-routed session checks.
- Four-role RBAC matrix (owner, admin, member, viewer) with 14 explicit
  permissions, exhaustively tested (51 unit tests).
- Six payment gateway integrations behind a single `BillingProvider`
  interface: Monetbil, MTN MoMo Collections, CinetPay, Campay, PayPal
  Subscriptions, Lemon Squeezy. Universal webhook handler with
  idempotency keyed on `(gateway, event_id)`.
- Plan-limit enforcement (seats, API keys) read from the `plans` table — no
  hardcoded values.
- Dashboard UI: overview, members, API keys (with one-time reveal), billing
  (monthly/yearly toggle, invoice history), settings (with danger zone),
  audit log (server-paginated). Responsive sidebar with focus-trapped mobile
  drawer.
- Platform admin panel for super-admins: tenants list/detail with cascade
  delete, users list/detail with super-admin toggle, global cross-tenant
  audit log. Uses `notFound()` for invisibility to non-admins.
- Public REST API at `/api/v1` (api-key authenticated, rate-limited at
  60/min per key, CORS-enabled): `GET /me`, `GET /members`,
  `GET /subscription`. OpenAPI 3.1 spec at `/api/v1/openapi.json`.
- Marketing pages: landing, pricing (live from DB), about, server-rendered
  API docs. `robots.txt` and `sitemap.xml` via Next.js convention files.
- Audit logging on every mutation (member invite, role change, API key
  create/revoke, billing change, settings update, admin actions).
- Rate limiting via Upstash Redis with graceful degradation when Redis is
  unavailable.
- SHA-256 API key cryptography with timing-safe comparison and atomic SQL
  `usage_count + 1` increment (no read-modify-write race).
- Email delivery via three-tier fallback: Resend → SMTP/Mailpit → console.
- Pino structured logging with automatic PII redaction (`password`, `token`,
  `keyHash`, `apiKey`, `secret`, `authorization`, `cookie`).
- 146 unit tests (Vitest) covering RBAC, billing providers, rate limiter,
  API auth helpers, idempotency middleware, gateway classification, and
  utilities.
- 6 end-to-end tests (Playwright) covering authentication, API key
  lifecycle, and admin gate.
- GitHub Actions CI workflow: typecheck + lint + unit tests + build, with
  Postgres in a service container.
- Six Architecture Decision Records covering the major design choices.

### Documentation

- README with quickstart, gateway matrix, architecture overview, ADR index.
- Master plan at `tasks/todo.md` tracking all 9 build phases.
- Lessons learned at `tasks/lessons.md` with nine principles distilled
  from the rebuild.

### Security

- Strict CSP, HSTS, and Permissions-Policy headers on every route via
  `next.config.mjs`.
- Self-modification guard on super-admin role changes (server-side, not
  just UI).
- Webhook signature verification before any state mutation, for every
  gateway.
- Generic 401 response for missing/invalid/revoked API keys to avoid
  oracle attacks.

[Unreleased]: https://github.com/FLAMA100/saaskit/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/FLAMA100/saaskit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/FLAMA100/saaskit/releases/tag/v0.1.0
