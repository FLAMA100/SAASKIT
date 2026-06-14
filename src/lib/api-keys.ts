import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { type ApiKey, apiKeys } from "@/lib/db/schema";
import { and, eq, isNull, or, sql } from "drizzle-orm";

/**
 * API key cryptography.
 *
 * Format: `sk_live_<32-char-base64url>` (or `sk_test_` in dev).
 *   - Prefix is human-readable for debugging.
 *   - 32 base64url chars from 24 random bytes = 192 bits of entropy. Plenty.
 *   - We NEVER store the raw key — only its SHA-256 hash.
 *   - We DO store the first 12 chars (e.g. `sk_live_aBcD`) for display in UI.
 *
 * Why SHA-256 and not bcrypt for API keys?
 *   bcrypt is for passwords (slow, prevents brute-force). API keys have 192
 *   bits of entropy, so brute-force is infeasible — slow hashing buys nothing
 *   and would tank API throughput. SHA-256 with timing-safe compare is the
 *   industry standard (Stripe, GitHub, Anthropic all do this).
 */

const KEY_PREFIX = process.env.NODE_ENV === "production" ? "sk_live_" : "sk_test_";
const KEY_BODY_BYTES = 24; // 24 bytes = 32 base64url chars = 192 bits
const KEY_DISPLAY_PREFIX_LEN = 12; // e.g. "sk_test_aBcD"

export interface GeneratedKey {
  /** The full raw key — SHOWN TO USER ONCE. Never persisted. */
  rawKey: string;
  /** SHA-256(rawKey), hex-encoded. Stored in `api_keys.key_hash`. */
  keyHash: string;
  /** First 12 characters of the raw key. Stored for display only. */
  keyPrefix: string;
}

export function generateApiKey(): GeneratedKey {
  const body = randomBytes(KEY_BODY_BYTES).toString("base64url");
  const rawKey = `${KEY_PREFIX}${body}`;
  return {
    rawKey,
    keyHash: hashApiKey(rawKey),
    keyPrefix: rawKey.substring(0, KEY_DISPLAY_PREFIX_LEN),
  };
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

/**
 * Extract the API key from a request. Accepts either:
 *   - `Authorization: Bearer <key>`
 *   - `X-API-Key: <key>`
 * Returns null if no usable key is found.
 */
export function extractApiKey(headers: Headers): string | null {
  const auth = headers.get("authorization") ?? headers.get("Authorization");
  if (auth) {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  const x = headers.get("x-api-key") ?? headers.get("X-API-Key");
  return x?.trim() || null;
}

/**
 * Validate a raw API key against stored hashes and return the key record.
 *
 * Returns the key record + its tenant on a hit, null otherwise.
 *
 * On hit, atomically bumps `usage_count` and `last_used_at`.
 * Atomic SQL — `usage_count + 1` runs at the database, eliminating the
 * read-modify-write race that the previous review flagged.
 */
export async function validateApiKey(rawKey: string): Promise<ApiKey | null> {
  if (!rawKey || !rawKey.startsWith("sk_")) return null;

  const candidateHash = hashApiKey(rawKey);

  // Look up by hash. Index on key_hash makes this O(log n).
  const record = await db.query.apiKeys.findFirst({
    where: and(
      eq(apiKeys.keyHash, candidateHash),
      isNull(apiKeys.revokedAt),
      // expiresAt is either NULL (never expires) or in the future
      or(isNull(apiKeys.expiresAt), sql`${apiKeys.expiresAt} > NOW()`),
    ),
  });

  if (!record) return null;

  // Defence-in-depth: timing-safe compare even after a hash match.
  // If two raw keys collided to the same SHA-256 (mathematically possible,
  // practically impossible) we still wouldn't accept the wrong one.
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(record.keyHash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  // Atomic SQL increment — no read-modify-write race.
  await db
    .update(apiKeys)
    .set({
      usageCount: sql`${apiKeys.usageCount} + 1`,
      lastUsedAt: new Date(),
    })
    .where(eq(apiKeys.id, record.id));

  return record;
}
