import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { idempotencyRecords } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { and, eq, lt } from "drizzle-orm";

/**
 * Generic Idempotency-Key middleware for mutating API endpoints.
 *
 * The contract (Stripe-compatible):
 *
 *   - Client supplies `Idempotency-Key: <opaque string>` on a mutating
 *     request. Recommended value is a UUIDv4 they generate per logical
 *     operation.
 *   - If the key is absent, the request runs normally — idempotency is
 *     opt-in.
 *   - If the key has been seen before AND the request body is byte-for-byte
 *     identical (same SHA-256), return the cached response with
 *     `X-Idempotent-Replay: true` and the original status code.
 *   - If the key has been seen before BUT the body differs, return 409
 *     `idempotency_key_reuse` — protects callers from accidentally serving
 *     a cached response that doesn't match the (different) request that
 *     came in. This is the case where a client reused a UUID by mistake.
 *   - Records expire after `ttlSeconds` (default 24 hours). Expired
 *     records are lazily cleaned on read.
 *
 * Tenant scoping: every record is bound to a tenant. A key reused across
 * tenants is treated as two independent records — there's no
 * cross-tenant collision.
 *
 * What this is NOT:
 *
 *   - This is NOT the webhook idempotency layer. Webhooks use
 *     `processed_webhook_events` with `(gateway, event_id)` as the
 *     composite PK. Different table, different concern. See ADR-0003.
 *   - This does NOT serialise concurrent requests with the same key.
 *     Two requests racing with the same key + same body could both run
 *     the handler. The unique-key constraint on insert means one will
 *     win, but the loser sees its own response, not the winner's. For
 *     true serialisation we'd need a SELECT FOR UPDATE pattern — out of
 *     scope for v1.
 */

export interface IdempotencyContext {
  key: string;
  tenantId: string;
  ttlSeconds?: number;
}

export interface CachedResponse {
  status: number;
  body: unknown;
}

/**
 * Look up a cached response for a given key. Returns:
 *   - `{ hit: true, response }` — cache hit, body matches → return cached
 *   - `{ hit: false, conflict: true }` — key exists but body differs → 409
 *   - `{ hit: false, conflict: false }` — proceed and `storeIdempotent`
 *     after the handler runs
 */
export async function checkIdempotent(
  ctx: IdempotencyContext,
  requestBody: string,
): Promise<
  | { hit: true; response: CachedResponse }
  | { hit: false; conflict: true; requestHash: string }
  | { hit: false; conflict: false; requestHash: string }
> {
  const requestHash = hashBody(requestBody);

  // Lazy cleanup of expired rows on read. Cheap because of the
  // expires_at index.
  void cleanupExpired();

  const existing = await db.query.idempotencyRecords.findFirst({
    where: and(eq(idempotencyRecords.key, ctx.key), eq(idempotencyRecords.tenantId, ctx.tenantId)),
  });

  if (!existing) {
    return { hit: false, conflict: false, requestHash };
  }

  // Expired? Treat as miss. The cleanup loop will eventually delete it;
  // we don't block the user-facing path on that.
  if (existing.expiresAt < new Date()) {
    return { hit: false, conflict: false, requestHash };
  }

  if (existing.requestHash !== requestHash) {
    return { hit: false, conflict: true, requestHash };
  }

  return {
    hit: true,
    response: {
      status: existing.responseStatus,
      body: existing.responseBody,
    },
  };
}

export async function storeIdempotent(
  ctx: IdempotencyContext,
  requestHash: string,
  response: CachedResponse,
): Promise<void> {
  const ttl = ctx.ttlSeconds ?? 24 * 3600;
  const expiresAt = new Date(Date.now() + ttl * 1000);

  try {
    await db
      .insert(idempotencyRecords)
      .values({
        key: ctx.key,
        tenantId: ctx.tenantId,
        requestHash,
        responseStatus: response.status,
        responseBody: response.body,
        expiresAt,
      })
      .onConflictDoNothing();
  } catch (err) {
    // Storing the record is best-effort. If it fails, the client just
    // doesn't get replay protection on retry — they'll get a fresh
    // response. Log and move on.
    logger.error({ err, key: ctx.key }, "idempotency.store_failed");
  }
}

function hashBody(body: string): string {
  return createHash("sha256").update(body).digest("hex");
}

/**
 * Higher-level wrapper — handles the check/run/store dance in one call.
 *
 * Usage in a route handler:
 *
 *   export async function POST(req: NextRequest) {
 *     const { user } = await assertPermission(...);
 *     const rawBody = await req.text();
 *     return withIdempotency(
 *       req,
 *       { key: req.headers.get("Idempotency-Key"), tenantId: user.activeTenant.id },
 *       rawBody,
 *       async () => {
 *         // The actual handler body. Return a NextResponse.
 *         return NextResponse.json({ ... });
 *       },
 *     );
 *   }
 *
 * If `key` is null/empty, the handler runs normally with no caching.
 *
 * Returns the same NextResponse the handler returns — for cache hits,
 * the response is reconstructed from the stored body+status.
 */
export async function withIdempotency(
  _req: Request,
  ctx: { key: string | null | undefined; tenantId: string; ttlSeconds?: number },
  rawBody: string,
  handler: () => Promise<Response>,
): Promise<Response> {
  // No key → opt-out. Just run the handler.
  if (!ctx.key) return handler();

  const fullCtx: IdempotencyContext = {
    key: ctx.key,
    tenantId: ctx.tenantId,
    ttlSeconds: ctx.ttlSeconds,
  };

  const result = await checkIdempotent(fullCtx, rawBody);

  if (result.hit) {
    return new Response(JSON.stringify(result.response.body), {
      status: result.response.status,
      headers: {
        "content-type": "application/json",
        "x-idempotent-replay": "true",
      },
    });
  }

  if (result.conflict) {
    return new Response(
      JSON.stringify({
        error: {
          code: "idempotency_key_reuse",
          message:
            "This Idempotency-Key was already used with a different request body. Use a new key.",
        },
      }),
      {
        status: 409,
        headers: { "content-type": "application/json" },
      },
    );
  }

  // Cache miss → run the handler.
  const response = await handler();

  // We can only cache responses we can read the body of. Clone first so
  // the original response is still streamable to the client.
  let cached: CachedResponse | null = null;
  try {
    const cloned = response.clone();
    const text = await cloned.text();
    const body = text ? safeJsonParse(text) : null;
    cached = { status: response.status, body };
  } catch (err) {
    logger.warn({ err, key: ctx.key }, "idempotency.response_read_failed");
  }

  if (cached) {
    // Don't await — storing the cache row shouldn't block the response.
    void storeIdempotent(fullCtx, result.requestHash, cached);
  }

  return response;
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// Track last cleanup so we don't hit the DB on every request.
let lastCleanup = 0;
const CLEANUP_INTERVAL_MS = 60_000;

async function cleanupExpired(): Promise<void> {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;

  try {
    await db.delete(idempotencyRecords).where(lt(idempotencyRecords.expiresAt, new Date()));
  } catch (err) {
    logger.warn({ err }, "idempotency.cleanup_failed");
  }
}
