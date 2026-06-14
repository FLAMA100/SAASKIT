# ADR 0001 — Better Auth over NextAuth v5

**Status:** Accepted
**Date:** 2026-05
**Decider:** Ndi Che Atia

## Context

The project needs an authentication library that supports:

- Email + password with verification flows
- Optional OAuth providers (Google, GitHub) toggleable per environment
- Server- and client-side session access in App Router
- A schema we control (Drizzle ORM, snake_case columns)
- Hash compatibility we can reproduce in seed scripts and migrations

The two leading candidates in the Next.js 15 ecosystem are NextAuth v5 (now Auth.js)
and Better Auth.

## Decision

Use **Better Auth 1.6.x**.

## Consequences

### Positive

- **Stable 1.x release.** Better Auth shipped 1.0 in 2024 and has been on stable
  semver since. Every minor version is a public stability commitment.
- **Drizzle adapter that respects our schema.** The adapter generates the four
  required tables (`users`, `sessions`, `accounts`, `verifications`) using our
  snake_case casing and our cuid2 ID generator. No "magic" tables added at
  runtime, no schema drift between code and database.
- **Cookie cache.** Better Auth supports a 5-minute server-side cookie cache for
  session lookups, eliminating the database round-trip on every authenticated
  request. The session middleware in `middleware.ts` reads the cookie directly
  for edge-routing decisions.
- **`hashPassword` from `better-auth/crypto` is reusable.** The seed script
  produces hashes identical to those Better Auth generates at sign-up time
  (scrypt N=16384, r=16, dkLen=64, NFKC). Demo accounts work the same way real
  users do — no special-cased seed flow.
- **API exploration is straightforward.** `auth.api.signInEmail()`,
  `auth.api.getSession()` etc. are typed methods on the `auth` object. No
  callback hell, no middleware factory pattern.

### Negative

- **Smaller community.** NextAuth has more StackOverflow answers and tutorials.
  When something breaks, the recovery path is "read the source," not "Google it."
- **Documentation gaps.** Some advanced flows (multi-factor, magic links) require
  reading the GitHub source. The basics are well-documented; the long tail isn't.
- **Plugin ecosystem is younger.** Better Auth has plugins for the major needs
  (organizations, 2FA, magic links) but fewer than NextAuth's adapter ecosystem.

### Neutral

- Migrating later is feasible. Both libraries store sessions in cookies and users
  in tables; a migration script would copy rows between schemas.

## Rejected alternatives

### NextAuth v5 (Auth.js)

The original choice. Rejected because:

1. **Beta software in critical path.** As of project start, Auth.js was on
   `5.0.0-beta.x`. Lesson L2 in `tasks/lessons.md`: no beta software in
   security-critical components. Production deployments need a library with a
   semver commitment.
2. **Adapter complexity.** The Drizzle adapter for NextAuth requires schema
   shapes that don't match our naming conventions. Bridge code grew into a
   maintenance burden in the previous build.
3. **Edge runtime caveats.** NextAuth v5 requires a separate `auth.config.ts`
   for edge-compatible session checks, splitting the configuration across two
   files. Better Auth handles edge with the same config.

### Lucia Auth

Rejected because Lucia announced its sunset in early 2025. Its author
recommended Better Auth as the migration path, which strongly informed this
decision.

### DIY authentication

Rejected on principle. Authentication is a security-critical primitive; rolling
your own scrypt + session machinery is exactly the wrong place to demonstrate
engineering ability for a final-year project. The defensible choice is "I
selected a stable, audited library and integrated it correctly."

## References

- Better Auth release notes: https://github.com/better-auth/better-auth/releases
- Lesson L2: see `tasks/lessons.md`
- Auth implementation: `src/lib/auth/`
