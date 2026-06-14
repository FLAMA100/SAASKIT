import { env } from "@/env";
import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import { BillingProviderError } from "@/lib/billing/provider";
import { GatewayNotAvailableError, billingService } from "@/lib/billing/service";
import { db } from "@/lib/db";
import { billingGatewayEnum, plans, subscriptions } from "@/lib/db/schema";
import { emitEvent } from "@/lib/events";
import { withIdempotency } from "@/lib/idempotency";
import { logger } from "@/lib/logger";
import { rateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

const Body = z.object({
  planSlug: z.enum(["pro", "enterprise"]),
  interval: z.enum(["monthly", "yearly"]),
  // Optional explicit gateway choice. If omitted, the tenant's billing
  // settings + preferred-gateway order decide.
  gateway: z.enum(billingGatewayEnum.enumValues).optional(),
  // Optional fields needed by some gateways (MTN MoMo phone number, etc.)
  metadata: z.record(z.string(), z.string()).optional(),
});

/**
 * POST /api/billing/checkout
 *
 * Layered protections:
 *   1. Session auth + `billing:manage` permission
 *   2. Rate limit: 10 checkouts per user per hour
 *   3. Idempotency (optional via Idempotency-Key header): same key + same
 *      body returns the cached response; same key + different body returns
 *      409. Recommended for clients with retry logic.
 *   4. Input validation (Zod)
 *   5. Tenant-aware gateway resolution
 */
export async function POST(req: Request) {
  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("billing:manage");
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }

  // Read raw body up front — idempotency needs the bytes to hash.
  const rawBody = await req.text();

  // Layer 2: rate limit per user.
  const rl = await rateLimit("paymentCheckout", `user:${user.id}`);
  if (!rl.success) {
    return NextResponse.json(
      {
        error: {
          code: "rate_limited",
          message: "Too many checkout attempts. Wait a bit and try again.",
        },
      },
      { status: 429, headers: rateLimitHeaders(rl) },
    );
  }

  // Layer 3: idempotency. If the header is present, dedupe via the
  // (key, tenant, body-hash) cache. If absent, just run the handler.
  return withIdempotency(
    req,
    {
      key: req.headers.get("idempotency-key"),
      tenantId: user.activeTenant.id,
    },
    rawBody,
    async () => handleCheckout(req, user, rawBody, rl),
  );
}

async function handleCheckout(
  req: Request,
  user: Awaited<ReturnType<typeof assertPermission>>,
  rawBody: string,
  rl: Awaited<ReturnType<typeof rateLimit>>,
): Promise<Response> {
  // Layer 4: input validation.
  const json = safeJson(rawBody);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400, headers: rateLimitHeaders(rl) },
    );
  }
  const { planSlug, interval, gateway: requestedGateway, metadata } = parsed.data;

  // Lesson L3: confirm the plan exists in the DB before charging.
  const [plan] = await db.select().from(plans).where(eq(plans.slug, planSlug));
  if (!plan || !plan.isActive) {
    return NextResponse.json(
      { error: "Plan not available" },
      { status: 404, headers: rateLimitHeaders(rl) },
    );
  }

  // Layer 5: tenant-aware gateway resolution. Honors mode (local_only /
  // global_card_only / hybrid) and preferred-gateway order. Throws if no
  // offerable gateway is available for this tenant.
  let gateway: ReturnType<typeof billingService.providerFor>["gateway"];
  try {
    gateway = await billingService.resolveGatewayFor(user.activeTenant.id, requestedGateway);
  } catch (err) {
    if (err instanceof GatewayNotAvailableError) {
      return NextResponse.json(
        {
          error: {
            code: "gateway_not_available",
            message: err.message,
          },
        },
        { status: 503, headers: rateLimitHeaders(rl) },
      );
    }
    throw err;
  }

  const provider = billingService.providerFor(gateway);

  let result: Awaited<ReturnType<typeof provider.createCheckout>>;
  try {
    result = await provider.createCheckout({
      tenantId: user.activeTenant.id,
      userId: user.id,
      email: user.email,
      planSlug,
      interval,
      returnUrl: `${env.NEXT_PUBLIC_APP_URL}/dashboard/billing`,
      metadata,
    });
  } catch (err) {
    if (err instanceof BillingProviderError) {
      logger.error({ err, gateway }, "billing.checkout_failed");
      return NextResponse.json(
        { error: err.message },
        { status: 502, headers: rateLimitHeaders(rl) },
      );
    }
    throw err;
  }

  // Pre-create an "incomplete" subscription row so the webhook has something
  // to update when payment completes.
  await db
    .insert(subscriptions)
    .values({
      tenantId: user.activeTenant.id,
      planId: plan.id,
      gateway,
      gatewaySubscriptionId: result.gatewayReference,
      status: "incomplete",
      interval,
    })
    .onConflictDoNothing();

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "billing.checkout_initiated",
    targetType: "subscription",
    targetId: result.gatewayReference,
    metadata: { planSlug, interval, gateway },
  });

  void emitEvent({
    tenantId: user.activeTenant.id,
    type: "billing.checkout_initiated",
    actorUserId: user.id,
    payload: {
      planSlug,
      interval,
      gateway,
      gatewayReference: result.gatewayReference,
    },
  });

  return NextResponse.json(
    {
      checkoutUrl: result.checkoutUrl,
      gateway,
    },
    { headers: rateLimitHeaders(rl) },
  );
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
