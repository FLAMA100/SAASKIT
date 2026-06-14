# Architecture Decision Records

This directory holds the major architectural decisions made during the SaaSKit
build, recorded in the lightweight ADR format proposed by Michael Nygard.

Each ADR captures **the context, the decision, and its consequences** at the
moment it was made, so future maintainers (including future-me) can reconstruct
_why_ something is the way it is — not just _what_ the code does.

## Index

- [ADR-0001: Better Auth over NextAuth v5](./0001-better-auth.md)
- [ADR-0002: Drizzle ORM over Prisma](./0002-drizzle-orm.md)
- [ADR-0003: The `BillingProvider` interface](./0003-billing-provider-interface.md)
- [ADR-0004: Server-rendered API documentation](./0004-server-rendered-api-docs.md)
- [ADR-0005: snake_case database schema with camelCase TypeScript](./0005-snake-case-database-schema.md)
- [ADR-0006: Per-tenant billing preference without per-tenant credentials](./0006-per-tenant-billing-preference.md)

## When to write a new ADR

Write one when you make a decision that:

- Affects multiple parts of the codebase (cross-cutting)
- Is hard to reverse later (high switching cost)
- A future maintainer would otherwise have to guess at
- You're tempted to leave as a comment in the code (the comment will rot; the
  ADR won't)

Trivial decisions (which test framework, which lockfile manager) do not need
ADRs.

## Status conventions

- **Proposed** — under discussion
- **Accepted** — decided and implemented
- **Deprecated** — no longer recommended but still in code
- **Superseded by ADR-XXXX** — replaced; see successor

ADRs are immutable once accepted. Don't edit them — write a successor that
supersedes them.
