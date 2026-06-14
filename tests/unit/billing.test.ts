import { createHmac } from "node:crypto";
import { InvalidWebhookSignatureError } from "@/lib/billing/provider";
import { CampayProvider, mapCampayStatus, verifyHs256Jwt } from "@/lib/billing/providers/campay";
import { CinetPayProvider } from "@/lib/billing/providers/cinetpay";
import { LemonSqueezyProvider, mapLemonSqueezyEvent } from "@/lib/billing/providers/lemon-squeezy";
import { MonetbilProvider, computeMonetbilSignature } from "@/lib/billing/providers/monetbil";
import { mapPayPalEvent } from "@/lib/billing/providers/paypal";
import { billingService } from "@/lib/billing/service";
import { describe, expect, it } from "vitest";

// Build a valid HS256 JWT for Campay tests — no external dep.
function makeHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

// =============================================================================
// Monetbil
// =============================================================================

describe("MonetbilProvider — webhook signature", () => {
  const SECRET = "test-secret-12345";

  it("computeMonetbilSignature is deterministic", () => {
    const body = "amount=600&payment_ref=ref123&status=success";
    expect(computeMonetbilSignature(body, SECRET)).toBe(computeMonetbilSignature(body, SECRET));
  });

  it("computeMonetbilSignature ignores the sign field itself", () => {
    const without = computeMonetbilSignature("amount=1&status=ok", SECRET);
    const withSign = computeMonetbilSignature(`amount=1&status=ok&sign=${without}`, SECRET);
    expect(without).toBe(withSign);
  });

  it("rejects requests with no sign field", async () => {
    process.env.MONETBIL_SERVICE_SECRET = SECRET;
    const p = new MonetbilProvider();
    await expect(
      p.verifyWebhookSignature("amount=600&status=success", new Headers()),
    ).rejects.toBeInstanceOf(InvalidWebhookSignatureError);
  });

  it("rejects requests with a tampered sign field", async () => {
    process.env.MONETBIL_SERVICE_SECRET = SECRET;
    const p = new MonetbilProvider();
    await expect(
      p.verifyWebhookSignature("amount=600&status=success&sign=deadbeef", new Headers()),
    ).rejects.toBeInstanceOf(InvalidWebhookSignatureError);
  });
});

// =============================================================================
// Lemon Squeezy
// =============================================================================

describe("LemonSqueezyProvider — webhook signature", () => {
  const SECRET = "ls-secret-abc";

  // Note: the positive ("correctly signed body verifies") path requires
  // LEMON_SQUEEZY_WEBHOOK_SECRET to be set at module-load time. We test it
  // in integration tests instead. Here we test the negative paths — those
  // are the ones that actually matter for security.

  it("rejects a body signed with the wrong secret", async () => {
    process.env.LEMON_SQUEEZY_WEBHOOK_SECRET = SECRET;
    const p = new LemonSqueezyProvider();
    const body = "{}";
    const wrong = createHmac("sha256", "different").update(body).digest("hex");
    await expect(
      p.verifyWebhookSignature(body, new Headers({ "x-signature": wrong })),
    ).rejects.toBeInstanceOf(InvalidWebhookSignatureError);
  });

  it("rejects a missing signature", async () => {
    process.env.LEMON_SQUEEZY_WEBHOOK_SECRET = SECRET;
    const p = new LemonSqueezyProvider();
    await expect(p.verifyWebhookSignature("{}", new Headers())).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
  });
});

// =============================================================================
// Campay — JWT-signed webhook payload
// =============================================================================

describe("verifyHs256Jwt — Campay's signature primitive", () => {
  const SECRET = "campay-webhook-key-abc";

  it("verifies a correctly signed JWT and returns its payload", () => {
    const token = makeHs256Jwt({ status: "SUCCESSFUL", reference: "tx_001" }, SECRET);
    const payload = verifyHs256Jwt(token, SECRET);
    expect(payload).toEqual({ status: "SUCCESSFUL", reference: "tx_001" });
  });

  it("rejects a JWT signed with the wrong secret", () => {
    const token = makeHs256Jwt({ status: "SUCCESSFUL" }, "different-secret");
    expect(verifyHs256Jwt(token, SECRET)).toBeNull();
  });

  it("rejects a malformed JWT (wrong number of segments)", () => {
    expect(verifyHs256Jwt("not-a-jwt", SECRET)).toBeNull();
    expect(verifyHs256Jwt("only.two", SECRET)).toBeNull();
  });

  it("rejects a JWT with alg=none (algorithm-confusion defense)", () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({ status: "SUCCESSFUL" })).toString("base64url");
    expect(verifyHs256Jwt(`${header}.${body}.`, SECRET)).toBeNull();
  });

  it("rejects a JWT where the payload was modified after signing", () => {
    const token = makeHs256Jwt({ status: "SUCCESSFUL", amount: "100" }, SECRET);
    // Swap the payload section but keep the original signature.
    const parts = token.split(".");
    const tampered = Buffer.from(JSON.stringify({ status: "SUCCESSFUL", amount: "9999" })).toString(
      "base64url",
    );
    expect(verifyHs256Jwt(`${parts[0]}.${tampered}.${parts[2]}`, SECRET)).toBeNull();
  });
});

describe("CampayProvider — webhook signature (negative paths)", () => {
  const SECRET = "campay-webhook-key-xyz";

  // Note: positive ("correctly signed body verifies and parses") paths
  // require CAMPAY_WEBHOOK_KEY to be set at module-load time. Same
  // constraint as the existing Lemon Squeezy tests — we cover those in
  // integration tests, and let the pure-function tests above (verifyHs256Jwt
  // and mapCampayStatus) carry the unit-level coverage of the crypto and
  // status mapping. Negative paths are the ones that matter for security.

  it("rejects a webhook body with no signature field", async () => {
    process.env.CAMPAY_WEBHOOK_KEY = SECRET;
    const p = new CampayProvider();
    await expect(
      p.verifyWebhookSignature(JSON.stringify({ status: "SUCCESSFUL" }), new Headers()),
    ).rejects.toBeInstanceOf(InvalidWebhookSignatureError);
  });

  it("rejects a webhook body with a tampered signature", async () => {
    process.env.CAMPAY_WEBHOOK_KEY = SECRET;
    const p = new CampayProvider();
    const goodJwt = makeHs256Jwt({ status: "SUCCESSFUL", reference: "tx_42" }, "wrong-secret");
    const body = JSON.stringify({ signature: goodJwt });
    await expect(p.verifyWebhookSignature(body, new Headers())).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
  });

  it("rejects an invalid JSON body", async () => {
    process.env.CAMPAY_WEBHOOK_KEY = SECRET;
    const p = new CampayProvider();
    await expect(p.verifyWebhookSignature("not-json", new Headers())).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
  });
});

describe("mapCampayStatus", () => {
  it.each([
    ["SUCCESSFUL", "invoice.paid"],
    ["FAILED", "invoice.failed"],
    ["PENDING", "unknown"],
    [undefined, "unknown"],
    ["WHATEVER", "unknown"],
  ])("%s → %s", (input, expected) => {
    expect(mapCampayStatus(input)).toBe(expected);
  });
});

// =============================================================================
// Event mapping — covered exhaustively because regressions silently break billing
// =============================================================================

describe("mapPayPalEvent", () => {
  it.each([
    ["BILLING.SUBSCRIPTION.CREATED", "subscription.created"],
    ["BILLING.SUBSCRIPTION.ACTIVATED", "subscription.activated"],
    ["BILLING.SUBSCRIPTION.UPDATED", "subscription.updated"],
    ["BILLING.SUBSCRIPTION.CANCELLED", "subscription.canceled"],
    ["BILLING.SUBSCRIPTION.EXPIRED", "subscription.canceled"],
    ["PAYMENT.SALE.COMPLETED", "invoice.paid"],
    ["PAYMENT.CAPTURE.COMPLETED", "invoice.paid"],
    ["PAYMENT.SALE.DENIED", "invoice.failed"],
    ["BILLING.SUBSCRIPTION.PAYMENT.FAILED", "invoice.failed"],
    ["TOTAL.GIBBERISH", "unknown"],
  ])("%s → %s", (input, expected) => {
    expect(mapPayPalEvent(input)).toBe(expected);
  });
});

describe("mapLemonSqueezyEvent", () => {
  it.each([
    ["subscription_created", "subscription.created"],
    ["subscription_updated", "subscription.updated"],
    ["subscription_cancelled", "subscription.canceled"],
    ["subscription_expired", "subscription.canceled"],
    ["subscription_payment_success", "invoice.paid"],
    ["subscription_payment_failed", "invoice.failed"],
    ["nonsense_event", "unknown"],
  ])("%s → %s", (input, expected) => {
    expect(mapLemonSqueezyEvent(input)).toBe(expected);
  });
});

// =============================================================================
// Idempotency event IDs — must be stable so duplicate webhooks dedupe correctly
// =============================================================================

describe("event IDs are stable and gateway-namespaced", () => {
  it("Monetbil event IDs include gateway prefix", () => {
    const p = new MonetbilProvider();
    const body =
      "amount=600&currency=XAF&payment_ref=pr_001&transaction_id=tx_abc&status=success&item_ref=pro";
    const event = p.parseWebhook(body, new Headers());
    expect(event?.eventId).toBe("monetbil:tx_abc");
  });

  it("CinetPay event IDs include gateway prefix", () => {
    const p = new CinetPayProvider();
    const body = "cpm_trans_id=cp_42&cpm_trans_status=ACCEPTED&cpm_amount=18000&cpm_currency=XAF";
    const event = p.parseWebhook(body, new Headers());
    expect(event?.eventId).toBe("cinetpay:cp_42");
  });

  it("two parses of the same body yield the same eventId", () => {
    const p = new MonetbilProvider();
    const body = "transaction_id=tx_99&payment_ref=pr_99&amount=10&status=success";
    expect(p.parseWebhook(body, new Headers())?.eventId).toBe(
      p.parseWebhook(body, new Headers())?.eventId,
    );
  });
});

// =============================================================================
// BillingService routing
// =============================================================================

describe("BillingService", () => {
  it("routes by gateway literal", () => {
    expect(billingService.providerFor("monetbil").gateway).toBe("monetbil");
    expect(billingService.providerFor("cinetpay").gateway).toBe("cinetpay");
    expect(billingService.providerFor("campay").gateway).toBe("campay");
    expect(billingService.providerFor("paypal").gateway).toBe("paypal");
    expect(billingService.providerFor("lemon_squeezy").gateway).toBe("lemon_squeezy");
    expect(billingService.providerFor("mtn_momo").gateway).toBe("mtn_momo");
  });

  it("returns the same instance on repeated lookups (singleton)", () => {
    const a = billingService.providerFor("monetbil");
    const b = billingService.providerFor("monetbil");
    expect(a).toBe(b);
  });
});
