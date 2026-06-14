import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { auditLogs, users } from "@/lib/db/schema";
import { getInitials } from "@/lib/utils";
import { count, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Audit Log" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const user = await requirePermission("audit_log:read");
  const tenantId = user.activeTenant.id;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const [logs, totalRows] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        targetType: auditLogs.targetType,
        targetId: auditLogs.targetId,
        ipAddress: auditLogs.ipAddress,
        metadata: auditLogs.metadata,
        createdAt: auditLogs.createdAt,
        userName: users.name,
        userEmail: users.email,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(eq(auditLogs.tenantId, tenantId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),

    db.select({ value: count() }).from(auditLogs).where(eq(auditLogs.tenantId, tenantId)),
  ]);

  const total = totalRows[0]?.value ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6 max-w-5xl animate-fade-up">
      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">Audit Log</h1>
        <p className="text-muted-foreground text-sm">
          Every action taken in this workspace, recorded immutably.
        </p>
      </header>

      <Card>
        <CardContent className="p-0">
          {logs.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No audit events yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {logs.map((log) => (
                <li key={log.id} className="px-4 py-3 flex items-start gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-white text-[10px] font-bold flex-shrink-0">
                    {getInitials(log.userName ?? log.userEmail ?? "?")}
                  </span>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium">
                        {log.userName ?? log.userEmail ?? "system"}
                      </span>
                      <Badge variant="muted" className="font-mono text-[10px]">
                        {log.action}
                      </Badge>
                      <time
                        className="text-xs text-muted-foreground ml-auto"
                        dateTime={log.createdAt.toISOString()}
                      >
                        {log.createdAt.toLocaleString()}
                      </time>
                    </div>
                    {log.targetType && log.targetId && (
                      <p className="text-xs text-muted-foreground font-mono">
                        {log.targetType}:{log.targetId.substring(0, 16)}…
                      </p>
                    )}
                    {log.ipAddress && (
                      <p className="text-xs text-muted-foreground">{log.ipAddress}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <p className="text-muted-foreground">
            Page {page} of {totalPages} · {total} events
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={`/dashboard/audit-logs?page=${page - 1}`}
                className="text-primary hover:underline"
              >
                ← Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={`/dashboard/audit-logs?page=${page + 1}`}
                className="text-primary hover:underline"
              >
                Next →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
