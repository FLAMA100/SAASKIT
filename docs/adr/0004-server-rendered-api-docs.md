# ADR 0004 — Server-Rendered API Documentation

**Status:** Accepted
**Date:** 2026-05
**Decider:** Ndi Che Atia

## Context

The `/docs` page must render the OpenAPI 3.1 spec at `/api/v1/openapi.json`
into readable, navigable documentation for API consumers. The default option
in the ecosystem is to embed a JavaScript widget — Stoplight Elements, Swagger
UI, or Redoc — which fetches the spec at runtime and renders it client-side.

## Decision

Render the docs **server-side** in a React Server Component
(`src/components/marketing/api-docs.tsx`). The component fetches the spec at
request time, parses it on the server, and emits semantic HTML.

## Consequences

### Positive

- **Works without JavaScript.** A reader with JS disabled (or a bot, or a
  link-checker) sees the full documentation. Stoplight Elements would render an
  empty `<elements-api>` web component placeholder.
- **No CDN dependency.** Stoplight ships from unpkg.com (~600KB JS + ~150KB
  CSS). Our deployment environment blocks unpkg by default for supply-chain
  hygiene; we'd have to either self-host the bundle (defeats the "ease" of
  CDN) or relax the egress policy (defeats the security posture).
- **Search engines can index the endpoint list.** A tab-completion-style page
  with `<elements-api>` doesn't expose endpoint URLs to crawlers because the
  rendering happens after JS runs. Server rendering puts the endpoint paths
  into the HTML directly.
- **Page weight is ~8KB instead of ~800KB.** Faster first paint, fewer HTTP
  requests, and no third-party tracking.
- **The component owns its layout.** Tailwind classes integrate with the rest
  of the site's design system. Stoplight has its own theming layer that
  conflicts with our CSS variables.

### Negative

- **No try-it-out console.** Stoplight's interactive request console is
  genuinely useful for first-time API exploration. Users who want to test
  endpoints can pipe the spec into Postman or use `curl` from the quick-start
  block on the docs page.
- **Manual rendering of OpenAPI features.** Schemas, request bodies, parameter
  details, examples — each feature we add to the spec needs corresponding
  rendering code. Today the spec only uses `summary`, `description`, `tags`,
  and `responses`, which is what the component renders. When we add request
  bodies, we'll add a section for them.
- **Spec fetched at request time.** With ISR (`revalidate: 300`), the docs
  refresh every 5 minutes; in practice the spec changes only at deploy time,
  so this is fine. A future optimisation could embed the spec at build time.

## Rejected alternatives

### Stoplight Elements via CDN

The first attempt. Rejected when the egress proxy returned 403 for
`unpkg.com/@stoplight/elements@8.4.3/...`. We could relax the proxy, but the
broader principle — minimise CDN dependencies for security — is worth holding.

### Self-hosted Stoplight bundle

Copy the Stoplight assets into `public/`. Rejected because:

1. The bundle is 600KB+, ballooning the deployment size.
2. We'd be hosting third-party JavaScript without supply-chain monitoring.
3. The CSS conflicts with our Tailwind base styles.

### Swagger UI

Same problems as Stoplight, with worse defaults (less polished UI, more
configuration needed). The interactive console feature isn't worth the cost.

### Redocly CLI to generate static HTML at build time

A reasonable middle ground: run `redocly build-docs` in CI, output static
HTML, serve it. Rejected because it adds a build step, and the output isn't
themed to match our design system.

## References

- Implementation: `src/components/marketing/api-docs.tsx`
- Spec source: `src/app/api/v1/openapi.json/route.ts`
- Page: `src/app/(marketing)/docs/page.tsx`
