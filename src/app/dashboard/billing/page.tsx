import { BillingClient } from "@/components/dashboard/billing-client";
import { BillingPreferencesClient } from "@/components/dashboard/billing-preferences-client";
import { requireUserWithTenant } from "@/lib/auth/server";
import { billingService } from "@/lib/billing/service";
import { getTenantBillingSettings } from "@/lib/billing/settings";
import { db } from "@/lib/db";
import { type BillingGateway, invoices, plans, subscriptions } from "@/lib/db/schema";
import { hasPermission } from "@/lib/rbac";
import { and, asc, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUserWithTenant();
  const tenantId = user.activeTenant.id;

  const [allPlans, currentSub, recentInvoices, billingSettings, availability] = await Promise.all([
    db.select().from(plans).where(eq(plans.isActive, true)).orderBy(asc(plans.sortOrder)),

    db.query.subscriptions.findFirst({
      where: and(eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, "active")),
      orderBy: [desc(subscriptions.createdAt)],
      with: { plan: true },
    }),

    db
      .select()
      .from(invoices)
      .where(eq(invoices.tenantId, tenantId))
      .orderBy(desc(invoices.createdAt))
      .limit(10),

    getTenantBillingSettings(tenantId),
    billingService.providersFor(tenantId),
  ]);

  const canManage = hasPermission(user.activeRole, "billing:manage");

  return (
    <div className="space-y-6 max-w-5xl animate-fade-up">
      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">Billing</h1>
        <p className="text-muted-foreground text-sm">
          Manage your subscription, payment methods, and view invoices.
        </p>
      </header>

      <BillingPreferencesClient
        canManage={canManage}
        initialMode={billingSettings.mode}
        initialPreferred={billingSettings.preferredGateways as BillingGateway[]}
        availability={availability.map((p) => ({
          gateway: p.gateway,
          configured: p.configured,
          allowed: p.allowed,
          preferred: p.preferred,
          offerable: p.configured && p.allowed,
        }))}
      />

      <BillingClient
        canManage={canManage}
        plans={allPlans.map((p) => ({
          id: p.id,
          slug: p.slug,
          name: p.name,
          description: p.description,
          priceMonthly: p.priceMonthly,
          priceYearly: p.priceYearly,
          currency: p.currency,
          maxSeats: p.maxSeats,
          maxApiKeys: p.maxApiKeys,
          features: p.features,
        }))}
        currentPlanSlug={currentSub?.plan?.slug ?? "free"}
        currentSubscription={
          currentSub
            ? {
                interval: currentSub.interval,
                gateway: currentSub.gateway,
                cancelAtPeriodEnd: currentSub.cancelAtPeriodEnd,
                currentPeriodEnd: currentSub.currentPeriodEnd?.toISOString() ?? null,
              }
            : null
        }
        invoices={recentInvoices.map((i) => ({
          id: i.id,
          amount: i.amount,
          currency: i.currency,
          status: i.status,
          paidAt: i.paidAt?.toISOString() ?? null,
          createdAt: i.createdAt.toISOString(),
          gateway: i.gateway,
        }))}
        returnStatus={params.status ?? null}
      />
    </div>
  );
}
