import { corsHeaders, jsonResponse, requireApiAuth } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { subscriptions } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;

  const { tenant } = auth.context;

  const sub = await db.query.subscriptions.findFirst({
    where: and(eq(subscriptions.tenantId, tenant.id), eq(subscriptions.status, "active")),
    with: { plan: true },
    orderBy: [desc(subscriptions.createdAt)],
  });

  if (!sub) {
    return jsonResponse({
      data: null,
      meta: { plan: "free" },
    });
  }

  return jsonResponse({
    data: {
      id: sub.id,
      status: sub.status,
      interval: sub.interval,
      gateway: sub.gateway,
      cancel_at_period_end: sub.cancelAtPeriodEnd,
      current_period_start: sub.currentPeriodStart?.toISOString() ?? null,
      current_period_end: sub.currentPeriodEnd?.toISOString() ?? null,
      plan: sub.plan
        ? {
            slug: sub.plan.slug,
            name: sub.plan.name,
            max_seats: sub.plan.maxSeats,
            max_api_keys: sub.plan.maxApiKeys,
          }
        : null,
    },
  });
}
