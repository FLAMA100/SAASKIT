# Contributing

Pull requests are welcome. Issues even more so — they're cheap to file and force a moment of thought before a 200-line PR.

## Workflow

```bash
# 1. Fork + clone
git clone https://github.com/YOUR-USERNAME/saaskit.git
cd saaskit

# 2. Install + start local services
pnpm install
docker compose up -d
pnpm db:push && pnpm db:seed

# 3. Make the change on a feature branch
git checkout -b feat/your-thing

# 4. Verify locally before pushing
pnpm typecheck && pnpm lint && pnpm test && pnpm build

# 5. Push and open a PR
```

## Quality gates

Every PR must pass these before review:

- **`pnpm typecheck`** — strict, with `noUncheckedIndexedAccess`
- **`pnpm lint`** — Biome, zero warnings
- **`pnpm test`** — all unit tests green
- **`pnpm build`** — production build succeeds

CI runs all four on every push.

## Adding a payment gateway

This is the most common contribution path. The pattern is:

1. Create `src/lib/billing/providers/your-gateway.ts` implementing the [`BillingProvider`](./src/lib/billing/provider.ts) interface
2. Register the provider in [`src/lib/billing/service.ts`](./src/lib/billing/service.ts)'s factory map
3. Add env vars to [`src/env.ts`](./src/env.ts) and [`.env.example`](./.env.example)
4. Write unit tests in [`tests/unit/billing.test.ts`](./tests/unit/billing.test.ts) covering the signature math and event mapping (the two areas that are gateway-specific)
5. Update [`README.md`](./README.md)'s gateway table

You should not need to modify the webhook handler at `src/app/api/webhooks/[gateway]/route.ts` or any dashboard code. If you do, that's a sign the gateway needs an interface change — file an issue first.

## Adding a permission

1. Add the permission string to [`src/lib/rbac.ts`](./src/lib/rbac.ts)'s `PERMISSIONS` set
2. Update each role's permission set
3. Add a test case in [`tests/unit/rbac.test.ts`](./tests/unit/rbac.test.ts) — every role × permission combination gets exercised
4. Use it via `assertPermission("your:permission")` or `requirePermission("your:permission")`

## Code conventions

- **camelCase TypeScript, snake_case database** — see [ADR-0004](./docs/adr/0004-snake-case-database-schema.md)
- **Server components fetch from DB directly** — no API layer for reads
- **Mutations go through API routes** with the `assertPermission → zod validate → mutate → audited()` pipeline
- **No hardcoded values that live in the DB** — always SELECT. See lesson L3 in [`tasks/lessons.md`](./tasks/lessons.md)
- **Tests next to the code they test, not deferred** — see lesson L5

## Architectural decisions

If your change reverses an [ADR](./docs/adr/), don't edit the ADR — write a successor that supersedes it. ADRs are immutable; the chain of decisions tells the story.

If your change establishes a new architectural decision (cross-cutting, hard to reverse, future-maintainer-would-otherwise-guess), write an ADR for it.

## Reporting security issues

Please do not file public issues for security vulnerabilities. Email Ndi directly via the address on the GitHub profile.
