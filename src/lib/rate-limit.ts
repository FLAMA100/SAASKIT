import { env, features } from "@/env";
import { logger } from "@/lib/logger";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Rate limiter with graceful degradation.
 *
 * Production: Upstash Redis with sliding-window limits per identifier.
 * Development: no Upstash credentials → all requests allowed (fail-open).
 *
 * Why fail-open in dev?
 *   Local devs shouldn't have to sign up for Upstash to use the app.
 *   Production deployment without Upstash configured is a misconfig that the
 *   ops team must catch — we log a warning at boot.
 *
 * Why fail-OPEN and not fail-CLOSED if Redis is unreachable?
 *   Brief Redis outages would otherwise lock every user out of login.
 *   Auth providers like Auth0 do the same. We log every fail-open as
 *   `ratelimit.error` so it's monitorable.
 */

interface LimiterConfig {
  /** Tokens per window. */
  limit: number;
  /** Window duration in the @upstash/ratelimit format, e.g. "1 m", "1 h". */
  window: `${number} ${"s" | "m" | "h" | "d"}`;
}

const LIMITER_CONFIGS = {
  /** Login + sign-in attempts. Strict. */
  auth: { limit: 5, window: "15 m" },
  /** Account registration. Very strict — credential-stuffing vector. */
  register: { limit: 3, window: "1 h" },
  /** Password reset request. Strict — enumeration vector. */
  passwordReset: { limit: 3, window: "1 h" },
  /** Email verification resend. */
  emailVerify: { limit: 3, window: "1 h" },
  /** Public API (per API key). */
  api: { limit: 100, window: "1 m" },
  /** Generic mutation endpoints. */
  mutation: { limit: 30, window: "1 m" },
  /**
   * Payment checkout. Strict — each call hits an external gateway and
   * creates a pending subscription row. A malicious caller spamming this
   * would (a) exhaust our gateway API budget, (b) flood the
   * subscriptions table with orphan rows, (c) generate noisy webhooks
   * if any of them get sub-second-completed by the gateway.
   *
   * 10/hour per user is comfortable for any legitimate checkout flow
   * (where a user typically retries 1-2x at most after a failed attempt)
   * but kills the abuse vector cold.
   */
  paymentCheckout: { limit: 10, window: "1 h" },
} as const satisfies Record<string, LimiterConfig>;

export type LimiterName = keyof typeof LIMITER_CONFIGS;

// ---------------------------------------------------------------------------
// Setup — initialise once, reuse forever
// ---------------------------------------------------------------------------

let redis: Redis | null = null;
const limiters: Partial<Record<LimiterName, Ratelimit>> = {};

if (features.rateLimit) {
  redis = new Redis({
    // biome-ignore lint/style/noNonNullAssertion: features.rateLimit gates this
    url: env.UPSTASH_REDIS_REST_URL!,
    // biome-ignore lint/style/noNonNullAssertion: features.rateLimit gates this
    token: env.UPSTASH_REDIS_REST_TOKEN!,
  });

  for (const [name, config] of Object.entries(LIMITER_CONFIGS) as [LimiterName, LimiterConfig][]) {
    limiters[name] = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(config.limit, config.window),
      analytics: true,
      prefix: `saaskit:ratelimit:${name}`,
    });
  }
} else if (env.NODE_ENV === "production") {
  logger.warn(
    "Rate limiting is DISABLED — Upstash Redis credentials are not configured. " +
      "Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to enable.",
  );
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export interface RateLimitResult {
  /** Whether the request is allowed. */
  success: boolean;
  /** How many tokens remain in the current window. */
  remaining: number;
  /** Total tokens for the window. */
  limit: number;
  /** Unix ms timestamp when the bucket resets. */
  reset: number;
}

const ALLOWED: RateLimitResult = { success: true, remaining: -1, limit: -1, reset: 0 };

/**
 * Check whether `identifier` may proceed under rate limit `name`.
 *
 * `identifier` should uniquely identify the requester:
 *   - For auth flows: the IP address (`req.headers.get("x-forwarded-for")`)
 *   - For authenticated mutations: the user ID
 *   - For API keys: the key prefix or key hash
 *
 * IP-based limits aren't perfect (NAT, mobile carriers) but they're the
 * standard industry trade-off — pair them with CAPTCHAs for credential stuffing.
 */
export async function rateLimit(name: LimiterName, identifier: string): Promise<RateLimitResult> {
  const limiter = limiters[name];
  if (!limiter) return ALLOWED;

  try {
    const result = await limiter.limit(identifier);
    return {
      success: result.success,
      remaining: result.remaining,
      limit: result.limit,
      reset: result.reset,
    };
  } catch (err) {
    // Fail-OPEN on Redis errors. Log every occurrence so it's monitorable.
    logger.error({ err, limiter: name, identifier }, "ratelimit.error");
    return ALLOWED;
  }
}

/** Build standard `Retry-After` and `X-RateLimit-*` headers for a 429 response. */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  if (result.limit < 0) return {};
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(Math.max(0, result.remaining)),
    "X-RateLimit-Reset": String(Math.ceil(result.reset / 1000)),
  };
  if (!result.success) {
    const retryAfterSec = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
    headers["Retry-After"] = String(retryAfterSec);
  }
  return headers;
}
