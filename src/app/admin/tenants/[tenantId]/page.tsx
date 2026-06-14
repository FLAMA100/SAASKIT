import { TenantDangerZone } from "@/components/admin/tenant-danger-zone";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { auditLogs, subscriptions, tenantMembers, tenants } from "@/lib/db/schema";
import { ROLE_LABELS } from "@/lib/rbac";
import { and, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Admin · Tenant" };
export const dynamic = "force-dynamic";

export default async function AdminTenantDetailPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;

  const tenant = await db.query.tenants.findFirst({
    where: eq(tenants.id, tenantId),
  });
  if (!tenant) notFound();

  const [members, currentSub, recentLogs] = await Promise.all([
    db.query.tenantMembers.findMany({
      where: eq(tenantMembers.tenantId, tenantId),
      with: { user: true },
      orderBy: [desc(tenantMembers.createdAt)],
    }),
    db.query.subscriptions.findFirst({
      where: and(eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, "active")),
      with: { plan: true },
      orderBy: [desc(subscriptions.createdAt)],
    }),
    db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.tenantId, tenantId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(10),
  ]);

  return (
    <div className="space-y-6 max-w-5xl animate-fade-up">
      <Link href="/admin/tenants" className="text-xs text-primary hover:underline">
        ← All tenants
      </Link>

      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">{tenant.name}</h1>
        <p className="text-xs font-mono text-muted-foreground">
          {tenant.slug} · {tenant.id}
        </p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Plan" value={currentSub?.plan?.name ?? "Free"} />
        <StatCard label="Members" value={members.length.toString()} />
        <StatCard label="Created" value={tenant.createdAt.toLocaleDateString()} />
      </div>

      {/* Members */}
      <Card>
        <CardContent>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">
            Members ({members.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-2 font-medium text-muted-foreground">User</th>
                  <th className="text-left py-2 font-medium text-muted-foreground">Role</th>
                  <th className="text-left py-2 font-medium text-muted-foreground">Joined</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b border-border/50 last:border-0">
                    <td className="py-3">
                      <Link
                        href={`/admin/users/${m.userId}`}
                        className="text-sm font-medium hover:underline"
                      >
                        {m.user.name ?? m.user.email}
                      </Link>
                      <p className="text-xs text-muted-foreground">{m.user.email}</p>
                    </td>
                    <td className="py-3">
                      <Badge variant="muted">{ROLE_LABELS[m.role]}</Badge>
                    </td>
                    <td className="py-3 text-xs text-muted-foreground">
                      {m.createdAt.toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Subscription */}
      <Card>
        <CardContent>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">
            Subscription
          </h2>
          {currentSub ? (
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <Row label="Plan" value={currentSub.plan?.name ?? "—"} />
              <Row label="Interval" value={currentSub.interval} />
              <Row label="Gateway" value={currentSub.gateway} />
              <Row label="Status" value={currentSub.status} />
              <Row
                label="Period end"
                value={currentSub.currentPeriodEnd?.toLocaleDateString() ?? "—"}
              />
              <Row label="Cancel at end" value={currentSub.cancelAtPeriodEnd ? "Yes" : "No"} />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No active subscription (free tier).</p>
          )}
        </CardContent>
      </Card>

      {/* Recent activity */}
      <Card>
        <CardContent>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">
            Recent activity
          </h2>
          {recentLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No audit events.</p>
          ) : (
            <ul className="divide-y divide-border/50">
              {recentLogs.map((log) => (
                <li key={log.id} className="py-2 flex items-start justify-between gap-3">
                  <span className="text-xs font-mono">{log.action}</span>
                  <time
                    className="text-xs text-muted-foreground"
                    dateTime={log.createdAt.toISOString()}
                  >
                    {log.createdAt.toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Danger zone */}
      <TenantDangerZone tenantId={tenant.id} tenantSlug={tenant.slug} tenantName={tenant.name} />
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass-card p-5 space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
      <p className="text-2xl font-display font-bold tracking-tight">{value}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium font-mono">{value}</dd>
    </div>
  );
}
