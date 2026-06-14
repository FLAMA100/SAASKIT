import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { invoices, subscriptions, tenants, users } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/utils";
import { count, desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Admin · Overview" };
export const dynamic = "force-dynamic";

const THIRTY_DAYS_AGO = () => new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

export default async function AdminOverview() {
  const since = THIRTY_DAYS_AGO();

  const [tenantCount, userCount, activeSubCount, recentTenants, mrr30, paidThisMonth] =
    await Promise.all([
      db
        .select({ value: count() })
        .from(tenants)
        .then((r) => r[0]?.value ?? 0),

      db
        .select({ value: count() })
        .from(users)
        .then((r) => r[0]?.value ?? 0),

      db
        .select({ value: count() })
        .from(subscriptions)
        .where(eq(subscriptions.status, "active"))
        .then((r) => r[0]?.value ?? 0),

      db.query.tenants.findMany({
        orderBy: [desc(tenants.createdAt)],
        limit: 5,
      }),

      // Sum of paid invoices in last 30 days, in their respective currencies.
      // For MRR we'd normalize, but this is realistic given per-region currencies.
      db
        .select({
          currency: invoices.currency,
          total: sql<string>`SUM(CAST(${invoices.amount} AS NUMERIC))`,
        })
        .from(invoices)
        .where(eq(invoices.status, "paid"))
        .groupBy(invoices.currency),

      db
        .select({ value: count() })
        .from(invoices)
        .where(eq(invoices.status, "paid"))
        .then((r) => r[0]?.value ?? 0),
    ]);

  const newTenantCount = recentTenants.filter((t) => t.createdAt >= since).length;

  return (
    <div className="space-y-8 max-w-6xl animate-fade-up">
      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">Platform overview</h1>
        <p className="text-muted-foreground text-sm">
          The whole platform at a glance. Use this responsibly.
        </p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total tenants"
          value={tenantCount.toString()}
          hint={`${newTenantCount} new in 30d`}
          href="/admin/tenants"
        />
        <StatCard label="Total users" value={userCount.toString()} href="/admin/users" />
        <StatCard label="Active subscriptions" value={activeSubCount.toString()} />
        <StatCard label="Paid invoices" value={paidThisMonth.toString()} hint="All time" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardContent className="space-y-3">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
              Revenue (lifetime, by currency)
            </h2>
            {mrr30.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No paid invoices yet. Revenue will appear here once subscriptions start paying.
              </p>
            ) : (
              <ul className="space-y-2">
                {mrr30.map((row) => (
                  <li
                    key={row.currency}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2"
                  >
                    <span className="text-xs font-mono text-muted-foreground uppercase">
                      {row.currency}
                    </span>
                    <span className="text-sm font-semibold">
                      {formatCurrency(row.total ?? "0", row.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                Latest tenants
              </h2>
              <Link href="/admin/tenants" className="text-xs text-primary hover:underline">
                View all →
              </Link>
            </div>
            {recentTenants.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">No tenants yet.</p>
            ) : (
              <ul className="divide-y divide-border/50">
                {recentTenants.map((t) => (
                  <li key={t.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/admin/tenants/${t.id}`}
                        className="text-sm font-medium hover:underline truncate block"
                      >
                        {t.name}
                      </Link>
                      <p className="text-xs text-muted-foreground font-mono truncate">{t.slug}</p>
                    </div>
                    <time
                      className="text-xs text-muted-foreground"
                      dateTime={t.createdAt.toISOString()}
                    >
                      {t.createdAt.toLocaleDateString()}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  href?: string;
}) {
  const inner = (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
      <p className="text-2xl font-display font-bold tracking-tight">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );

  return href ? (
    <Link
      href={href}
      className="glass-card p-5 block hover:border-warning/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {inner}
    </Link>
  ) : (
    <div className="glass-card p-5">{inner}</div>
  );
}
