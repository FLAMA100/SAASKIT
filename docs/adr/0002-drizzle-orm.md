# ADR 0002 — Drizzle ORM over Prisma

**Status:** Accepted
**Date:** 2026-05
**Decider:** Ndi Che Atia

## Context

The project needs a TypeScript-first database layer that:

- Generates types from a schema definition (no manual `interface User`)
- Supports complex relational queries (joins, nested includes)
- Lets us drop down to raw SQL when needed (e.g. atomic increment for API keys)
- Works with our deployment targets: Postgres on Supabase, local Postgres in Docker
- Doesn't require a binary engine running alongside Node

## Decision

Use **Drizzle ORM 0.45.x** with the `node-postgres` driver.

## Consequences

### Positive

- **Schema-first, types follow.** `tenants`, `users`, etc. are defined in
  `src/lib/db/schema.ts` using Drizzle's column builders. The TypeScript types
  are derived (`type User = typeof users.$inferSelect`). No code generation
  step.
- **Real SQL when needed.** For race-free `usage_count` increments on API keys,
  the schema-aware approach (`SET usage_count = ${apiKeys.usageCount} + 1`) lets
  Drizzle generate parametrised SQL while still being type-safe. Prisma's
  equivalent requires `$queryRaw` or atomic operators that don't compose with
  joins.
- **No binary engine.** Prisma needs `prisma generate` and ships a Rust binary
  per platform (~30MB). Drizzle is pure TypeScript. Build times are faster and
  Docker images are smaller.
- **Drizzle Kit for migrations.** `drizzle-kit push` writes the schema directly
  to the database — useful for the rapid-iteration academic context. For
  production, `drizzle-kit generate` produces SQL files we can review.
- **Relational queries when we need them.** The `db.query.tenants.findFirst({
  with: { members: { with: { user: true } } } })` syntax handles nested loads
  cleanly. The join layer is in TypeScript; we can read the source if anything
  surprises us.

### Negative

- **Smaller ecosystem.** Prisma has more integrations (Vercel Storage, Planetscale
  drivers, observability tools). Drizzle is catching up but not at parity.
- **Two query APIs.** Drizzle has both a SQL-builder API (`db.select()`) and a
  relational query API (`db.query.x.findFirst()`). They cover overlapping use
  cases, which means there's a "which should I use here?" decision on every
  query. We default to the relational API for reads with joins, the SQL builder
  for writes and aggregations.
- **Migration system is less prescriptive.** Prisma forces you into its
  migration workflow. Drizzle is more permissive — you can use `push`, `generate`,
  or write SQL by hand. Flexibility is a double-edged sword.

## Rejected alternatives

### Prisma

The default choice for many Next.js projects. Rejected because:

1. **Binary engine.** Adds complexity to Docker builds, breaks on minor Node
   version changes, requires a separate `prisma generate` step in CI.
2. **Migration coupling.** Prisma migrations expect `prisma migrate dev` /
   `prisma migrate deploy`. Mixing manual SQL and Prisma migrations is fragile.
3. **The atomic increment problem.** API key usage tracking needs `usage_count
   + 1` at the database level (lesson learned the hard way — see Phase 5
   commit). Prisma's `update.data: { usageCount: { increment: 1 } }` works for
   simple cases, but composing it with conditional updates is awkward.

### Kysely

A pure SQL-builder library — well-typed, no relational layer. Rejected because
the dashboard pages need joins (`tenant_members` with `user`) often enough that
a relational API earns its keep.

### Raw SQL with `pg`

The most flexible option, but no compile-time safety. Schema changes wouldn't
break the build until runtime. For a final-year project, type-safe data access
is part of the engineering quality bar.

## References

- Drizzle docs: https://orm.drizzle.team
- Schema: `src/lib/db/schema.ts`
- Atomic increment example: `src/lib/api-keys.ts` (`validateApiKey`)
