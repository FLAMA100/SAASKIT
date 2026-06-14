# ADR-0005: snake_case database schema with camelCase TypeScript

**Status:** Accepted
**Date:** 2026-05-09
**Decider:** Ndi Che Atia

## Context

JavaScript/TypeScript convention is camelCase (`createdAt`, `tenantId`). PostgreSQL
convention is snake_case (`created_at`, `tenant_id`). When you hand-write SQL in psql,
camelCase identifiers must be double-quoted (`"createdAt"`) every time, which is a
papercut that compounds across hundreds of queries and ad-hoc DBA work.

Drizzle ORM lets you express each column twice — once for the TS field name, once for
the SQL column name — but that's verbose and easy to drift. Drizzle also offers a
`casing: "snake_case"` config that auto-converts camelCase TS fields to snake_case SQL
columns at runtime.

## Decision

Use Drizzle's automatic casing conversion: write camelCase in TypeScript, get
snake_case in PostgreSQL. Set `casing: "snake_case"` in the Drizzle config.

Schema example:

```typescript
export const apiKeys = pgTable("api_keys", {
  id: text().primaryKey(),
  tenantId: text(),  // → maps to `tenant_id` column
  keyHash: text(),   // → maps to `key_hash` column
  createdAt: timestamp(),  // → maps to `created_at` column
});
```

The TypeScript code reads `apiKeys.tenantId` everywhere. The database, when you `psql`
into it, has `tenant_id`. Both worlds get their conventions.

## Consequences

### Positive

- **No quoted identifiers in psql** — `SELECT tenant_id FROM api_keys WHERE created_at > NOW() - INTERVAL '1 day'`
  works directly. No `"createdAt"` quoting. DBAs and ad-hoc query writers (including
  future-me debugging at 2am) get the conventional Postgres experience.
- **No drift** — there's exactly one place to write the column name (the TS field).
  Drizzle handles the conversion. You can't accidentally rename one and not the other.
- **Idiomatic both sides** — the React/server code reads `user.createdAt`. The audit
  log SQL reads `WHERE created_at > NOW() - INTERVAL '7 days'`. Both feel native.

### Negative

- **One indirection layer** — when reading the schema file, you have to know that
  `tenantId` becomes `tenant_id` at the database. The mapping is mechanical and obvious,
  but it is one rule someone has to learn.
- **Drizzle-specific** — if we ever migrate off Drizzle, this convention has to be
  re-encoded somewhere. The migration tooling that emits CREATE TABLE statements knows
  the mapping, but a hypothetical raw-SQL future would have to encode it manually.

### Neutral

- The 13 tables in the schema all benefit from this convention; no exceptions, no
  per-column overrides. When a column name needs to differ from the TS field for any
  reason (rare), Drizzle accepts an explicit `text("custom_name")` and we'd document why.

## Alternatives considered

**snake_case in TypeScript too** (matching the database) was considered for maximum
consistency. Rejected because the React/Server Components code becomes awkward —
`<p>{user.created_at}</p>` violates JS/TS convention and clashes with every library
we use (Better Auth's user object is camelCase, the API responses we serialise are
camelCase, the third-party billing SDKs are camelCase).

**camelCase in PostgreSQL too** (using quoted identifiers) was rejected because every
DBA tool (pgAdmin, DataGrip, raw psql) defaults to unquoted identifiers and forgetting
the quotes returns "column does not exist" errors that are uniquely confusing.

**Per-table mappings** were rejected as the worst of all worlds: human-readable on
neither side, easy to forget on either side.

## References

- [`drizzle.config.ts`](../../drizzle.config.ts) — `casing: "snake_case"` setting
- [`src/lib/db/schema.ts`](../../src/lib/db/schema.ts) — every table uses the convention
- [Drizzle documentation on casing](https://orm.drizzle.team/docs/sql-schema-declaration#column-casing)
