import { withIdempotency } from "@/lib/idempotency";
import { describe, expect, it, vi } from "vitest";

/**
 * Honest scope of these unit tests:
 *
 *   We can test what the wrapper does when Idempotency-Key is absent or
 *   empty — that path doesn't touch the DB.
 *
 *   We CANNOT meaningfully unit-test cache hit / cache miss / 409 conflict
 *   here, because those require a real DB to round-trip through. Those
 *   are integration test territory.
 */

describe("withIdempotency — opt-out paths (no DB)", () => {
  it("passes through unchanged when no Idempotency-Key is supplied", async () => {
    const handler = vi.fn(async () => new Response("ok", { status: 200 }));
    const req = new Request("https://example.com/checkout", { method: "POST" });

    const res = await withIdempotency(
      req,
      { key: null, tenantId: "tenant_1" },
      JSON.stringify({ a: 1 }),
      handler,
    );

    expect(handler).toHaveBeenCalledOnce();
    expect(res.status).toBe(200);
    expect(res.headers.get("x-idempotent-replay")).toBeNull();
    expect(await res.text()).toBe("ok");
  });

  it("treats empty-string key as absent (no DB lookup, handler runs)", async () => {
    const handler = vi.fn(async () => new Response("ok", { status: 200 }));
    const req = new Request("https://example.com/checkout", { method: "POST" });

    await withIdempotency(
      req,
      { key: "", tenantId: "tenant_1" },
      JSON.stringify({ a: 1 }),
      handler,
    );

    expect(handler).toHaveBeenCalledOnce();
  });

  it("treats undefined key as absent", async () => {
    const handler = vi.fn(async () => new Response("ok", { status: 200 }));
    const req = new Request("https://example.com/checkout", { method: "POST" });

    await withIdempotency(
      req,
      { key: undefined, tenantId: "tenant_1" },
      JSON.stringify({ a: 1 }),
      handler,
    );

    expect(handler).toHaveBeenCalledOnce();
  });

  it("returns the handler's response status verbatim", async () => {
    const handler = vi.fn(async () => new Response("created", { status: 201 }));
    const req = new Request("https://example.com/checkout", { method: "POST" });

    const res = await withIdempotency(req, { key: null, tenantId: "tenant_1" }, "{}", handler);

    expect(res.status).toBe(201);
  });
});
