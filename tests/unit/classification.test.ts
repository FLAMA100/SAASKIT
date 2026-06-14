import {
  GLOBAL_CARD_GATEWAYS,
  LOCAL_GATEWAYS,
  isGatewayAllowedForMode,
} from "@/lib/billing/classification";
import type { BillingGateway } from "@/lib/db/schema";
import { describe, expect, it } from "vitest";

describe("classification — gateway buckets", () => {
  it("LOCAL_GATEWAYS contains the four African mobile-money gateways", () => {
    expect(LOCAL_GATEWAYS).toEqual(["monetbil", "mtn_momo", "cinetpay", "campay"]);
  });

  it("GLOBAL_CARD_GATEWAYS contains the two international gateways", () => {
    expect(GLOBAL_CARD_GATEWAYS).toEqual(["paypal", "lemon_squeezy"]);
  });

  it("every gateway is in exactly one bucket — no overlap, no gaps", () => {
    const all: BillingGateway[] = [
      "monetbil",
      "mtn_momo",
      "cinetpay",
      "campay",
      "paypal",
      "lemon_squeezy",
    ];

    for (const gw of all) {
      const inLocal = LOCAL_GATEWAYS.includes(gw);
      const inGlobal = GLOBAL_CARD_GATEWAYS.includes(gw);
      // XOR — exactly one bucket
      expect(inLocal !== inGlobal).toBe(true);
    }
  });
});

describe("isGatewayAllowedForMode", () => {
  describe("local_only", () => {
    it.each(["monetbil", "mtn_momo", "cinetpay", "campay"] as const)("allows %s", (gw) => {
      expect(isGatewayAllowedForMode(gw, "local_only")).toBe(true);
    });

    it.each(["paypal", "lemon_squeezy"] as const)("blocks %s", (gw) => {
      expect(isGatewayAllowedForMode(gw, "local_only")).toBe(false);
    });
  });

  describe("global_card_only", () => {
    it.each(["paypal", "lemon_squeezy"] as const)("allows %s", (gw) => {
      expect(isGatewayAllowedForMode(gw, "global_card_only")).toBe(true);
    });

    it.each(["monetbil", "mtn_momo", "cinetpay", "campay"] as const)("blocks %s", (gw) => {
      expect(isGatewayAllowedForMode(gw, "global_card_only")).toBe(false);
    });
  });

  describe("hybrid (default)", () => {
    it.each(["monetbil", "mtn_momo", "cinetpay", "campay", "paypal", "lemon_squeezy"] as const)(
      "allows %s",
      (gw) => {
        expect(isGatewayAllowedForMode(gw, "hybrid")).toBe(true);
      },
    );
  });
});
