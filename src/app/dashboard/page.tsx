import { Card, CardContent } from "@/components/ui/card";
import { requireUserWithTenant } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { apiKeys, auditLogs, subscriptions, tenantMembers } from "@/lib/db/schema";
import { ROLE_LABELS } from "@/lib/rbac";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const user = await requireUserWithTenant();
  const tenantId = user.activeTenant.id;

  const [memberCount, apiKeyCount, currentSub, recentLogs] = await Promise.all([
    db
      .select({ value: count() })
      .from(tenantMembers)
      .where(eq(tenantMembers.tenantId, tenantId))
      .then((rows) => rows[0]?.value ?? 0),

    db
      .select({ value: count() })
      .from(apiKeys)
      .where(and(eq(apiKeys.tenantId, tenantId), isNull(apiKeys.revokedAt)))
      .then((rows) => rows[0]?.value ?? 0),

    db.query.subscriptions.findFirst({
      where: and(eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, "active")),
      orderBy: [desc(subscriptions.createdAt)],
      with: { plan: true },
    }),

    db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.tenantId, tenantId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(5),
  ]);

  const planName = currentSub?.plan?.name ?? "Free";

  return (
    <div className="space-y-8 max-w-6xl animate-fade-up">
      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">
          Welcome back, {user.name?.split(" ")[0] ?? "there"}
        </h1>
        <p className="text-muted-foreground">
          Here&apos;s what&apos;s happening in {user.activeTenant.name}.
        </p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Plan"
          value={planName}
          hint={
            currentSub?.currentPeriodEnd
              ? `Renews ${new Date(currentSub.currentPeriodEnd).toLocaleDateString()}`
              : "Free tier"
          }
          href="/dashboard/billing"
        />
        <StatCard
          label="Team members"
          value={memberCount.toString()}
          hint={`Including you (${ROLE_LABELS[user.activeRole]})`}
          href="/dashboard/members"
        />
        <StatCard
          label="API keys"
          value={apiKeyCount.toString()}
          hint={apiKeyCount === 0 ? "None yet — create your first" : "Active keys"}
          href="/dashboard/api-keys"
        />
        <StatCard
          label="Your role"
          value={ROLE_LABELS[user.activeRole]}
          hint="Determines what you can do"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardContent className="space-y-1">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">
              Recent activity
            </h2>
            {recentLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No activity yet. Actions you take will be recorded here.
              </p>
            ) : (
              <ul className="divide-y divide-border/50">
                {recentLogs.map((log) => (
                  <li key={log.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium font-mono">{log.action}</p>
                      {log.targetType && log.targetId && (
                        <p className="text-xs text-muted-foreground truncate">
                          {log.targetType}:{log.targetId.substring(0, 12)}…
                        </p>
                      )}
                    </div>
                    <time
                      className="text-xs text-muted-foreground whitespace-nowrap"
                      dateTime={log.createdAt.toISOString()}
                    >
                      {timeAgo(log.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-3">
              <Link
                href="/dashboard/audit-logs"
                className="text-xs font-medium text-primary hover:underline"
              >
                View full audit log →
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              Quick actions
            </h2>
            <Link
              href="/dashboard/members"
              className="block p-3 rounded-md border border-border hover:bg-accent transition-colors"
            >
              <p className="text-sm font-medium">Invite a teammate</p>
              <p className="text-xs text-muted-foreground">Add members to your workspace</p>
            </Link>
            <Link
              href="/dashboard/api-keys"
              className="block p-3 rounded-md border border-border hover:bg-accent transition-colors"
            >
              <p className="text-sm font-medium">Create API key</p>
              <p className="text-xs text-muted-foreground">Programmatic access to the platform</p>
            </Link>
            <Link
              href="/dashboard/billing"
              className="block p-3 rounded-md border border-border hover:bg-accent transition-colors"
            >
              <p className="text-sm font-medium">Upgrade plan</p>
              <p className="text-xs text-muted-foreground">Unlock higher limits</p>
            </Link>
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
      className="glass-card p-5 block hover:border-primary/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {inner}
    </Link>
  ) : (
    <div className="glass-card p-5">{inner}</div>
  );
}

function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
}
