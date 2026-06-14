import { rateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { describe, expect, it } from "vitest";

describe("rateLimit — graceful degradation", () => {
  it("returns success: true when Redis is not configured", async () => {
    // Without UPSTASH_REDIS_REST_URL the limiter falls back to ALLOWED.
    const result = await rateLimit("auth", "test-id");
    expect(result.success).toBe(true);
    expect(result.limit).toBe(-1);
    expect(result.remaining).toBe(-1);
  });
});

describe("rateLimitHeaders", () => {
  it("returns empty object when limiter is fail-open", () => {
    const headers = rateLimitHeaders({ success: true, remaining: -1, limit: -1, reset: 0 });
    expect(headers).toEqual({});
  });

  it("includes standard headers when limit is real", () => {
    const reset = Date.now() + 60_000;
    const headers = rateLimitHeaders({ success: true, remaining: 4, limit: 5, reset });
    expect(headers["X-RateLimit-Limit"]).toBe("5");
    expect(headers["X-RateLimit-Remaining"]).toBe("4");
    expect(headers["X-RateLimit-Reset"]).toBe(String(Math.ceil(reset / 1000)));
    expect(headers["Retry-After"]).toBeUndefined();
  });

  it("includes Retry-After when blocked", () => {
    const reset = Date.now() + 30_000;
    const headers = rateLimitHeaders({ success: false, remaining: 0, limit: 5, reset });
    expect(headers["Retry-After"]).toBeDefined();
    const retry = Number(headers["Retry-After"]);
    expect(retry).toBeGreaterThan(0);
    expect(retry).toBeLessThanOrEqual(31);
  });

  it("clamps negative remaining to 0", () => {
    const headers = rateLimitHeaders({
      success: false,
      remaining: -1,
      limit: 5,
      reset: Date.now(),
    });
    // -1 means "uninitialized" globally but for this case (limit > 0) we clamp display.
    // The `limit < 0` branch returns {}, so this case has limit=5 and uses Math.max(0, remaining).
    expect(headers["X-RateLimit-Remaining"]).toBe("0");
  });
});
