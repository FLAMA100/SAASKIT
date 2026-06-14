# Deployment

How to take SaaSKit from a local checkout to a running production deployment.
The [README](../README.md) covers local dev; this covers going live.

> **TL;DR**
> 1. Provision Postgres (+ optionally Upstash Redis and Resend).
> 2. Set the required env vars (see [Environment variables](#environment-variables)).
> 3. Apply migrations and seed the plan catalogue.
> 4. Deploy on [Vercel](#option-a-vercel) or as a [Docker container](#option-b-docker--self-host).
> 5. Wire up each payment gateway you want to accept ([Payment gateways](#payment-gateways)).

---

## Prerequisites

| Thing | Why | Notes |
| ----- | --- | ----- |
| **PostgreSQL 14+** | Primary datastore | Supabase, Neon, RDS, or self-hosted. Use the **connection-pooled** URL for serverless. |
| **Node 20+ / pnpm 9+** | Build & migrate | Only needed on the build/admin machine; the runtime image ships its own Node. |
| **Upstash Redis** *(optional)* | Rate limiting | Without it, rate limiting **fails open** (all requests allowed). Strongly recommended in production. |
| **Resend account** *(optional)* | Transactional email | Needed for email verification, password reset, and member invites. Without it, those emails are skipped. |
| **A public HTTPS domain** | Auth cookies + gateway webhooks | Gateways must be able to reach `https://your-domain/api/webhooks/<gateway>`. |

---

## Environment variables

Copy `.env.example` and fill it in. The validator in [`src/env.ts`](../src/env.ts)
**fails fast at startup** if a required var is missing or malformed, so a
misconfigured deploy never silently half-works.

### Required (core)

| Var | Example | Notes |
| --- | ------- | ----- |
| `DATABASE_URL` | `postgresql://user:pass@host:5432/db?sslmode=require` | Use the pooled URL for serverless. `sslmode=require` for most managed providers. |
| `BETTER_AUTH_SECRET` | 32+ random chars | Generate with `openssl rand -base64 32`. **Rotating it logs everyone out.** |
| `BETTER_AUTH_URL` | `https://your-domain` | Must be your real HTTPS origin in production — it drives secure-cookie behaviour and OAuth redirects. |
| `NEXT_PUBLIC_APP_URL` | `https://your-domain` | Inlined into the client bundle **at build time** (see the Docker note below). |

### Optional (feature-gated — the app boots without them)

| Var(s) | Enables |
| ------ | ------- |
| `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` | Google OAuth sign-in |
| `GITHUB_CLIENT_ID` + `GITHUB_CLIENT_SECRET` | GitHub OAuth sign-in |
| `RESEND_API_KEY`, `EMAIL_FROM` | Outbound email (verification, reset, invites) |
| `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` | Rate limiting (fails open if absent) |
| `BILLING_PROVIDER` | Deployment-default gateway (`monetbil` by default) |
| `LOG_LEVEL` | `info` by default |
| Gateway credentials | See [Payment gateways](#payment-gateways) |

> **`NEXT_PUBLIC_APP_URL` is build-time.** Next.js inlines every `NEXT_PUBLIC_*`
> value into the bundle when you run `next build`. Setting it only at runtime
> has no effect. On Vercel it's set before the build automatically; with Docker
> you must pass it as `--build-arg` (see below).

---

## Database: migrate & seed

Run these from any machine that can reach your production database. **Do this
before the first deploy** (and on every deploy that ships a new migration).

```bash
# 1. Point at the production database.
export DATABASE_URL="postgresql://user:pass@host:5432/db?sslmode=require"

# 2. Apply schema migrations (drizzle-kit reads DATABASE_URL from the env).
pnpm db:migrate

# 3. Seed the plan catalogue. The app reads plan prices/limits from the DB
#    (never hardcoded), so the three plans MUST exist or checkout and limit
#    checks will fail. `db:seed` reads `.env`, and in production it seeds the
#    plans only — it never creates demo users.
printf 'DATABASE_URL=%s\nNODE_ENV=production\n' "$DATABASE_URL" > .env
pnpm db:seed
```

- Use `pnpm db:migrate` (versioned migrations) in production — **not** `pnpm db:push`,
  which is a dev convenience that diffs the schema directly.
- Migrations live in [`drizzle/`](../drizzle); each is a plain SQL file applied in order.

---

## Option A: Vercel

1. Import the repo in Vercel. Framework preset: **Next.js** (auto-detected).
2. **Environment Variables** → add every required var above, plus any optional
   ones and the gateway credentials you need. Set `NEXT_PUBLIC_APP_URL` and
   `BETTER_AUTH_URL` to your Vercel domain (or custom domain).
3. **Build & deploy.** No build command override is needed (`pnpm build`).
4. Before (or right after) the first deploy, run the [migrate & seed](#database-migrate--seed)
   steps against your production `DATABASE_URL`.
5. Register each gateway's webhook against `https://your-domain/api/webhooks/<gateway>`
   (see below).

Vercel runs serverless functions, so use your provider's **pooled** connection
string. `src/lib/db/index.ts` already caps the pool at 1 connection when
`NODE_ENV=production` to stay within serverless connection limits.

## Option B: Docker / self-host

A production [`Dockerfile`](../Dockerfile) is included. It builds the Next.js
standalone output and runs as a non-root user.

```bash
# Build. NEXT_PUBLIC_APP_URL must be supplied at BUILD time (it's inlined).
docker build -t saaskit --build-arg NEXT_PUBLIC_APP_URL=https://your-domain .

# Run. All other env is supplied at RUN time.
docker run -p 3000:3000 --env-file .env saaskit
```

Put it behind a TLS-terminating reverse proxy (nginx, Caddy, a cloud LB).
Ensure the proxy forwards `X-Forwarded-Proto: https` — `next.config.mjs`
redirects HTTP→HTTPS in production based on that header. The container does
**not** run migrations on boot; run [migrate & seed](#database-migrate--seed)
separately as part of your release.

---

## Payment gateways

You only need to configure the gateways you intend to accept. Each is
enabled simply by setting its credentials; the deployment-default is
`BILLING_PROVIDER`, and tenants pick among the configured gateways via their
billing mode (see [ADR-0006](./adr/0006-per-tenant-billing-preference.md)).

**Webhook URLs** — register these in each gateway's dashboard. The path segment
is the gateway's exact enum value (note the underscores):

| Gateway | Webhook URL | Webhook registration |
| ------- | ----------- | -------------------- |
| Monetbil | `https://your-domain/api/webhooks/monetbil` | Auto — sent as `notify_url` on each payment. No dashboard step. |
| CinetPay | `https://your-domain/api/webhooks/cinetpay` | Auto — sent as `notify_url` on each payment. |
| MTN MoMo | `https://your-domain/api/webhooks/mtn_momo` | Set the callback when provisioning your API user, or rely on status polling. |
| Campay | `https://your-domain/api/webhooks/campay` | Register in the Campay dashboard. |
| PayPal | `https://your-domain/api/webhooks/paypal` | Create a webhook subscription in the dashboard, then copy its **Webhook ID** into `PAYPAL_WEBHOOK_ID`. |
| Lemon Squeezy | `https://your-domain/api/webhooks/lemon_squeezy` | Create a webhook in the dashboard; copy the signing secret into `LEMON_SQUEEZY_WEBHOOK_SECRET`. |

### Sandbox → production

Several gateways have an environment switch. Flip these for live payments:

- `MTN_MOMO_ENV`: `sandbox` → `production`
- `CAMPAY_ENV`: `demo` → `production`
- `PAYPAL_ENV`: `sandbox` → `production`

### Per-plan IDs (PayPal & Lemon Squeezy) — easy to miss

PayPal and Lemon Squeezy require you to pre-create a plan/variant **in their
dashboard** for each paid plan + interval, then map them via env vars. If these
are missing, checkout for that gateway throws a clear error at request time.
Only `pro` and `enterprise` are purchasable (`free` never hits a gateway):

```bash
# PayPal: a Billing Plan ID per paid plan/interval
PAYPAL_PLAN_PRO_MONTHLY=P-xxxxxxxx
PAYPAL_PLAN_PRO_YEARLY=P-xxxxxxxx
PAYPAL_PLAN_ENTERPRISE_MONTHLY=P-xxxxxxxx
PAYPAL_PLAN_ENTERPRISE_YEARLY=P-xxxxxxxx

# Lemon Squeezy: a variant ID per paid plan/interval
LEMON_SQUEEZY_VARIANT_PRO_MONTHLY=123456
LEMON_SQUEEZY_VARIANT_PRO_YEARLY=123456
LEMON_SQUEEZY_VARIANT_ENTERPRISE_MONTHLY=123456
LEMON_SQUEEZY_VARIANT_ENTERPRISE_YEARLY=123456
```

> **Webhook signature note:** PayPal and Lemon Squeezy verify webhook signatures
> robustly. CinetPay and MTN MoMo use weaker shared-secret schemes in this
> starter — review [`src/lib/billing/providers`](../src/lib/billing/providers)
> and harden them (HMAC / mTLS) before processing real money through those two.

---

## Post-deploy checklist

- [ ] App loads over HTTPS; HTTP redirects to HTTPS.
- [ ] `GET /api/health` returns `{"status":"ok"}`.
- [ ] Migrations applied (`pnpm db:migrate`) and plans seeded (pricing page lists Free/Pro/Enterprise).
- [ ] Sign-up → email verification works (Resend configured).
- [ ] Rate limiting active (Upstash configured — no "Rate limiting is DISABLED" warning in logs).
- [ ] For each enabled gateway: credentials set, webhook registered, a sandbox payment fires a webhook that lands at `/api/webhooks/<gateway>` and updates the subscription.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
| ------- | ------------ | --- |
| App crashes on boot with a Zod/env error | A required env var is missing or malformed | The error names the var. Set it. See [Environment variables](#environment-variables). |
| `Free plan not seeded — run pnpm db:seed` | Plans never seeded into the production DB | Run the [seed step](#database-migrate--seed) against production. |
| Login succeeds but you're bounced back to `/login` | Session cookie rejected | `BETTER_AUTH_URL`/`NEXT_PUBLIC_APP_URL` must be your real HTTPS origin; the proxy must forward `X-Forwarded-Proto: https`. |
| `connection terminated` / SSL errors to Postgres | Managed DB requires TLS | Add `?sslmode=require` to `DATABASE_URL`. |
| "Rate limiting is DISABLED" warning in production | Upstash not configured | Set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`. |
| Checkout 502 "plan ID not configured" (PayPal / Lemon Squeezy) | Per-plan IDs missing | Set `PAYPAL_PLAN_*` / `LEMON_SQUEEZY_VARIANT_*` (see above). |
| Checkout 503 "no gateway available" | No configured gateway is allowed by the tenant's billing mode | Configure a gateway's credentials, or adjust the tenant's billing mode/preferences. |
| All PayPal webhooks 401 | `PAYPAL_WEBHOOK_ID` unset or wrong | Set it to the **Webhook ID** from the PayPal dashboard (not the client ID). |
| `NEXT_PUBLIC_APP_URL` is wrong in the browser | It was changed only at runtime | It's build-time; rebuild with the correct `--build-arg` (Docker) or env (Vercel). |
| Many connection errors on serverless | Connection-limit exhaustion | Use the provider's **pooled** connection string. |
