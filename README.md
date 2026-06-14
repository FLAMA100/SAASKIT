# SaaSKit

> Multi-tenant SaaS starter with six integrated payment gateways for African
> and global markets. Final-year project at ICT University Yaoundé.

[![tests](https://img.shields.io/badge/tests-146%20unit%20%2B%206%20E2E-success)](./tests)
[![typescript](https://img.shields.io/badge/typescript-strict-blue)](./tsconfig.json)
[![license](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

A production-grade Next.js 15 SaaS starter built to demonstrate **multi-tenancy,
role-based access control, audit logging, idempotent webhooks, and pluggable
payment gateways** — designed for the African market where Stripe is
unavailable, defensible as an academic Object-Oriented Design exercise.

## The thesis

African startups can't use Stripe. They need Monetbil, MTN MoMo, CinetPay, and
Campay for mobile money, plus PayPal or Lemon Squeezy for global cards. Every
existing SaaS starter assumes a Stripe-shaped world. This one assumes a
multi-gateway world from day one — six gateways, one interface, swap with one
environment variable.

The technical centrepiece is the
[`BillingProvider` interface](./src/lib/billing/provider.ts) — six concrete
implementations, a [universal webhook handler](./src/app/api/webhooks/[gateway]/route.ts)
keyed on `(gateway, event_id)` for idempotency, and a singleton
[`BillingService`](./src/lib/billing/service.ts) for routing. Strategy +
Open/Closed + Dependency Inversion in working code, not a UML diagram.

## Defended title

> Design and Implementation of a Multi-Tenant SaaS Platform with Integrated
> African Payment Gateways using Modern Web Technologies

## Quickstart

Requires Node 20+, pnpm 9+, and Docker.

```bash
# Clone and install
git clone https://github.com/FLAMA100/saaskit.git
cd saaskit
pnpm install

# One command for the whole local stack: Postgres + Redis + Mailpit
docker compose up -d

# Configure environment
cp .env.example .env
# (the defaults work for local dev — no edits needed)

# Push schema and seed plans + demo accounts
pnpm db:push
pnpm db:seed

# Run
pnpm dev
```

Open <http://localhost:3000>. Sign in with one of the seeded accounts:

| Email                  | Password    | Role                          |
| ---------------------- | ----------- | ----------------------------- |
| `demo@saaskit.local`   | `demo1234`  | Tenant owner of "Acme Demo"   |
| `admin@saaskit.local`  | `admin1234` | Platform super-admin          |

## Deploying to production

The steps above are for **local development**. To deploy SaaSKit for real —
managed Postgres, running migrations, configuring each payment gateway's
credentials and webhook URLs, going sandbox→production, and shipping on Vercel
or as a Docker container — follow the **[Deployment guide](./docs/DEPLOYMENT.md)**.
It also includes a troubleshooting table for the common boot/auth/gateway
issues. A production [`Dockerfile`](./Dockerfile) is included.

## What's inside

```
src/
├── app/
│   ├── (auth)/             Sign-in, register, password reset, email verify
│   ├── (marketing)/        Landing, pricing, docs, about — public pages
│   ├── admin/              Platform admin panel (super-admin only)
│   ├── dashboard/          Tenant dashboard (members, billing, API keys, audit)
│   └── api/
│       ├── auth/           Better Auth handlers
│       ├── webhooks/       Universal gateway webhook handler
│       ├── admin/          Admin-only mutation endpoints
│       └── v1/             Public API (api-key authenticated, OpenAPI documented)
├── components/             Server + client components
├── lib/
│   ├── auth/               Better Auth + permission helpers
│   ├── billing/            BillingProvider interface + 5 implementations
│   ├── db/                 Drizzle schema + connection
│   ├── api-keys.ts         SHA-256 API key crypto
│   ├── api-auth.ts         Public API auth + CORS + rate limiting
│   ├── audit.ts            Audit log helper
│   ├── rbac.ts             Permission matrix
│   ├── rate-limit.ts       Upstash sliding window with graceful degradation
│   └── logger.ts           Pino with PII redaction
└── styles/                 Tailwind + design system tokens

tests/
├── unit/                   146 unit tests (Vitest, 7 files)
└── e2e/                    6 end-to-end tests (Playwright, 3 files)

docs/adr/                   Architecture Decision Records
tasks/                      todo.md (master plan) + lessons.md (what we learned)
```

## Architecture in one paragraph

Next.js 15 App Router with React Server Components. PostgreSQL via Drizzle ORM
(snake_case schema, TypeScript-first types). Better Auth 1.6 for authentication
with cookie cache for edge-routing. Tailwind 3 with a custom token system.
**Multi-tenancy** is row-scoped: every business table has a `tenant_id` foreign
key, enforced by the `requireUserWithTenant()` helper that resolves the active
tenant per request. **RBAC** is a 4-role × 14-permission matrix in
`src/lib/rbac.ts`, exhaustively unit-tested. **Audit logs** capture every
mutation through the `audited()` helper. **Webhooks** are made idempotent by
the `processed_webhook_events` table with a unique constraint on
`(gateway, event_id)`. **API keys** use SHA-256 hashing with timing-safe
comparison and atomic SQL increment for usage tracking.

## Payment gateway matrix

| Gateway       | Region              | Auth model         | Subscription model    | Signature     |
| ------------- | ------------------- | ------------------ | --------------------- | ------------- |
| Monetbil      | Cameroon            | Service key        | Polling-based         | MD5 of fields |
| MTN MoMo      | Pan-African         | 3-step OAuth       | Manual cycle billing  | Bearer token  |
| CinetPay      | Francophone Africa  | API key + site ID  | Recurring tokens      | x-token       |
| Campay        | Cameroon            | Username/password  | One-shot collections  | HS256 JWT     |
| PayPal        | Global              | OAuth2 client_creds| Subscriptions API     | verify-webhook|
| Lemon Squeezy | Global (MoR)        | API key            | Native subscriptions  | HMAC-SHA256   |

Adding a seventh gateway means writing one ~200-line file implementing
`BillingProvider`, registering it in the factory map, and adding an env-var
check. Zero changes to existing providers, the webhook handler, the
dashboard, or the limit-enforcement helpers.

### Per-tenant gateway selection

The deployer configures **which** gateways are available system-wide via
env-var credentials. Each tenant inside that deployment then picks
**which of those gateways** to expose to their own end-users:

| Mode               | Gateways offered                                  |
| ------------------ | ------------------------------------------------- |
| `local_only`       | Monetbil, MTN MoMo, CinetPay, Campay              |
| `global_card_only` | PayPal, Lemon Squeezy                             |
| `hybrid` (default) | Both buckets                                      |

Within the chosen mode, the tenant can further order a `preferred_gateways`
list. When `/api/billing/checkout` is called without an explicit gateway,
the first preferred-and-offerable gateway is used. This is the architectural
property that makes the system **operationally** multi-tenant in the billing
dimension, not just in the data dimension. See
[ADR-0006](./docs/adr/0006-per-tenant-billing-preference.md) for the full
rationale and the migration path to per-tenant credentials.

## Public API

API-key-authenticated `/api/v1/*` namespace with OpenAPI 3.1 spec at
[`/api/v1/openapi.json`](./src/app/api/v1/openapi.json/route.ts).

```bash
# Identity context
curl https://your-domain.com/api/v1/me \
  -H "Authorization: Bearer sk_live_xxxxx"

# RBAC matrix (roles, permissions, mapping)
curl https://your-domain.com/api/v1/permissions \
  -H "Authorization: Bearer sk_live_xxxxx"

# Members
curl https://your-domain.com/api/v1/members \
  -H "X-API-Key: sk_live_xxxxx"

# Active subscription
curl https://your-domain.com/api/v1/subscription \
  -H "Authorization: Bearer sk_live_xxxxx"

# Invoice history (paginated, filterable)
curl 'https://your-domain.com/api/v1/invoices?limit=10&status=paid' \
  -H "Authorization: Bearer sk_live_xxxxx"

# Per-gateway availability for this tenant
curl https://your-domain.com/api/v1/billing/providers/available \
  -H "Authorization: Bearer sk_live_xxxxx"

# Read & update tenant billing settings
curl https://your-domain.com/api/v1/billing/settings \
  -H "Authorization: Bearer sk_live_xxxxx"
curl -X PUT https://your-domain.com/api/v1/billing/settings \
  -H "Authorization: Bearer sk_live_xxxxx" \
  -H "Content-Type: application/json" \
  -d '{"mode":"hybrid","preferred_gateways":["campay","paypal"]}'
```

Generate clients in any language with `openapi-generator-cli`.

## Quality gates

| Gate          | Command            | Result   |
| ------------- | ------------------ | -------- |
| Typecheck     | `pnpm typecheck`   | strict, `noUncheckedIndexedAccess`, clean |
| Lint          | `pnpm lint`        | Biome, 139 files, zero issues |
| Unit tests    | `pnpm test`        | 146 passing (Vitest) |
| E2E tests     | `pnpm e2e`         | 6 critical journeys (Playwright) |
| Build         | `pnpm build`       | production succeeds |
| CI            | `.github/workflows/ci.yml` | typecheck + lint + unit + build + E2E on every PR |

## Architecture Decision Records

The six major design decisions are documented in `docs/adr/`:

- [ADR-0001: Better Auth over NextAuth v5](./docs/adr/0001-better-auth.md)
- [ADR-0002: Drizzle ORM over Prisma](./docs/adr/0002-drizzle-orm.md)
- [ADR-0003: The `BillingProvider` interface](./docs/adr/0003-billing-provider-interface.md)
- [ADR-0004: Server-rendered API documentation](./docs/adr/0004-server-rendered-api-docs.md)
- [ADR-0005: snake_case database schema with camelCase TypeScript](./docs/adr/0005-snake-case-database-schema.md)
- [ADR-0006: Per-tenant billing preference](./docs/adr/0006-per-tenant-billing-preference.md)

## Lessons learned

`tasks/lessons.md` captures the nine hard-won lessons from this rebuild —
including L4 (webhook idempotency keyed on `(gateway, event_id)` is
non-negotiable), L3 (never hardcode values that live in the database),
L2 (no beta software in security-critical paths), L8 (t3-env module-load
freeze means provider unit tests must be pure functions), and L9 (pass-aware
planning beats single-shot heroism for large refactors). Read these before
starting your own SaaS build; they will save you weeks.

## Author

**Ndi Che Atia** — Software Engineering, ICT University Yaoundé. GitHub:
[@FLAMA100](https://github.com/FLAMA100).

## License

MIT.
