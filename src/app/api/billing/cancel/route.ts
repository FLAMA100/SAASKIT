import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import { BillingProviderError } from "@/lib/billing/provider";
import { billingService } from "@/lib/billing/service";
import { db } from "@/lib/db";
import { subscriptions } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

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

  const sub = await db.query.subscriptions.findFirst({
    where: and(
      eq(subscriptions.tenantId, user.activeTenant.id),
      eq(subscriptions.status, "active"),
    ),
    orderBy: [desc(subscriptions.createdAt)],
  });

  if (!sub) {
    return NextResponse.json({ error: "No active subscription" }, { status: 404 });
  }

  // Best-effort cancel at the gateway. We always set cancel_at_period_end
  // even if the gateway call fails — so the user's intent is recorded and
  // we can retry the gateway call later.
  if (sub.gatewaySubscriptionId) {
    try {
      const provider = billingService.providerFor(sub.gateway);
      await provider.cancelSubscription(sub.gatewaySubscriptionId);
    } catch (err) {
      if (err instanceof BillingProviderError) {
        logger.error({ err, subId: sub.id }, "billing.gateway_cancel_failed");
      } else {
        throw err;
      }
    }
  }

  await db
    .update(subscriptions)
    .set({ cancelAtPeriodEnd: true, updatedAt: new Date() })
    .where(eq(subscriptions.id, sub.id));

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "billing.cancel",
    targetType: "subscription",
    targetId: sub.id,
    metadata: { gateway: sub.gateway },
  });

  return NextResponse.json({ ok: true });
}
