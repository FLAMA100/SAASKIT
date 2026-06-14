import { corsHeaders, errorResponse, jsonResponse } from "@/lib/api-auth";
import { describe, expect, it } from "vitest";

describe("api-auth: errorResponse", () => {
  it("produces the documented error envelope", async () => {
    const res = errorResponse(401, "invalid_credentials", "API key is invalid");
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({
      error: { code: "invalid_credentials", message: "API key is invalid" },
    });
  });

  it("includes CORS headers on errors so browser clients see the response body", () => {
    const res = errorResponse(429, "rate_limited", "Slow down");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("GET");
  });

  it("merges extra headers (e.g. rate-limit info) into the error response", () => {
    const res = errorResponse(429, "rate_limited", "Slow down", {
      "X-RateLimit-Remaining": "0",
      "Retry-After": "30",
    });
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(res.headers.get("Retry-After")).toBe("30");
    // CORS still present
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});

describe("api-auth: jsonResponse", () => {
  it("returns 200 by default with CORS headers", async () => {
    const res = jsonResponse({ ok: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("supports custom status codes", () => {
    const res = jsonResponse({ created: true }, {}, 201);
    expect(res.status).toBe(201);
  });

  it("attaches rate-limit headers when provided", () => {
    const res = jsonResponse(
      { ok: true },
      { "X-RateLimit-Remaining": "59", "X-RateLimit-Limit": "60" },
    );
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("59");
    expect(res.headers.get("X-RateLimit-Limit")).toBe("60");
  });
});

describe("api-auth: corsHeaders", () => {
  it("allows the canonical methods and auth headers", () => {
    const h = corsHeaders();
    expect(h["Access-Control-Allow-Origin"]).toBe("*");
    expect(h["Access-Control-Allow-Methods"]).toMatch(/GET/);
    expect(h["Access-Control-Allow-Headers"]).toMatch(/Authorization/);
    expect(h["Access-Control-Allow-Headers"]).toMatch(/X-API-Key/);
  });
});
