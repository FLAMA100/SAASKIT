import { extractApiKey, validateApiKey } from "@/lib/api-keys";
import { db } from "@/lib/db";
import { type ApiKey, type Tenant, tenants } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { rateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

/**
 * Successful API auth returns the key and its tenant.
 *
 * The full ApiKey is returned (not just an id) so callers can:
 *   - inspect `scopes` for fine-grained authorization
 *   - log `keyPrefix` for debugging
 *   - rely on `tenantId` for row scoping without a second query
 */
export interface ApiAuthContext {
  apiKey: ApiKey;
  tenant: Tenant;
}

/**
 * Authenticate an incoming public-API request.
 *
 * Returns either:
 *   - `{ context: ApiAuthContext }` on success — caller proceeds
 *   - `{ response: NextResponse }` on failure — caller returns it directly
 *
 * The two-shape return mirrors how Express middleware would short-circuit;
 * App Router doesn't have middleware composition, so we do it explicitly.
 *
 * Failures are NEVER `redirect()` — public API consumers are HTTP clients,
 * not browsers. They get JSON errors and proper status codes.
 *
 * Rate limit: 60 req/min per API key (the `api` limiter from Phase 3).
 * Limiter result headers (`X-RateLimit-*`) are attached to BOTH success and
 * failure responses, so clients can self-throttle.
 */
export async function requireApiAuth(
  req: Request,
): Promise<{ context: ApiAuthContext } | { response: NextResponse }> {
  const rawKey = extractApiKey(req.headers);
  if (!rawKey) {
    return {
      response: errorResponse(
        401,
        "missing_credentials",
        "Provide an API key via 'Authorization: Bearer <key>' or 'X-API-Key: <key>'.",
      ),
    };
  }

  const apiKey = await validateApiKey(rawKey);
  if (!apiKey) {
    return {
      response: errorResponse(
        401,
        "invalid_credentials",
        "The API key is invalid, revoked, or expired.",
      ),
    };
  }

  // Rate-limit per API key. Using the keyHash as the bucket means
  // revoking-then-issuing-anew gets a fresh quota, which is correct.
  const rl = await rateLimit("api", `apikey:${apiKey.id}`);
  const headers = rateLimitHeaders(rl);

  if (!rl.success) {
    logger.warn({ apiKeyId: apiKey.id, tenantId: apiKey.tenantId }, "api.rate_limit_exceeded");
    return {
      response: errorResponse(
        429,
        "rate_limited",
        "Rate limit exceeded. Try again in a moment.",
        headers,
      ),
    };
  }

  // Look up the tenant. We do this here rather than relying on a relational
  // query in validateApiKey because validateApiKey is on the hot path of
  // every API call and we want it to do exactly one indexed lookup.
  const tenant = await db.query.tenants.findFirst({
    where: eq(tenants.id, apiKey.tenantId),
  });

  if (!tenant) {
    // Shouldn't happen — FK guarantees the tenant exists. But if it does
    // (perhaps a race with deletion), the safe answer is 401, not 500.
    logger.error({ apiKeyId: apiKey.id }, "api.dangling_key_no_tenant");
    return {
      response: errorResponse(401, "invalid_credentials", "API key not associated with a tenant."),
    };
  }

  return { context: { apiKey, tenant } };
}

/**
 * Build a JSON error response with consistent shape:
 *   { "error": { "code": string, "message": string } }
 *
 * Stripe-style; predictable for client SDKs. Includes CORS headers because
 * public API endpoints can be called from browsers.
 */
export function errorResponse(
  status: number,
  code: string,
  message: string,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(
    { error: { code, message } },
    {
      status,
      headers: {
        ...corsHeaders(),
        ...extraHeaders,
      },
    },
  );
}

/**
 * Build a JSON success response with rate-limit and CORS headers.
 */
export function jsonResponse(
  body: unknown,
  rateLimitHeadersIn: Record<string, string> = {},
  status = 200,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      ...corsHeaders(),
      ...rateLimitHeadersIn,
    },
  });
}

/**
 * Wide-open CORS for the public API. The auth check is on the API key, not
 * the origin — and consumers may legitimately call from any origin (CLI
 * tools, server-to-server, browser apps using their own keys).
 *
 * The existing global CSP/HSTS in next.config.mjs still applies; this only
 * adds the cross-origin permissions that turn the response into a usable
 * API response from a browser client.
 */
export function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, X-API-Key, Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}
