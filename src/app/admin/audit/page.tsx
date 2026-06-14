import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { auditLogs, tenants, users } from "@/lib/db/schema";
import { count, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Admin · Audit Log" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const [logs, totalRows] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        tenantId: auditLogs.tenantId,
        tenantName: tenants.name,
        userId: auditLogs.userId,
        userEmail: users.email,
        userName: users.name,
        action: auditLogs.action,
        targetType: auditLogs.targetType,
        targetId: auditLogs.targetId,
        ipAddress: auditLogs.ipAddress,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(tenants, eq(auditLogs.tenantId, tenants.id))
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),

    db.select({ value: count() }).from(auditLogs),
  ]);

  const total = totalRows[0]?.value ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6 max-w-6xl animate-fade-up">
      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">Global audit log</h1>
        <p className="text-muted-foreground text-sm">
          {total} event{total === 1 ? "" : "s"} across all tenants.
        </p>
      </header>

      <Card>
        <CardContent className="p-0">
          {logs.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No audit events yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {logs.map((log) => (
                <li key={log.id} className="px-4 py-3 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="muted" className="font-mono text-[10px]">
                      {log.action}
                    </Badge>
                    {log.tenantName ? (
                      <Link
                        href={`/admin/tenants/${log.tenantId}`}
                        className="text-xs text-primary hover:underline"
                      >
                        {log.tenantName}
                      </Link>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">platform-level</span>
                    )}
                    <span className="text-xs text-muted-foreground">·</span>
                    {log.userId ? (
                      <Link
                        href={`/admin/users/${log.userId}`}
                        className="text-xs text-primary hover:underline truncate"
                      >
                        {log.userName ?? log.userEmail ?? log.userId}
                      </Link>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">system</span>
                    )}
                    <time
                      className="text-xs text-muted-foreground ml-auto"
                      dateTime={log.createdAt.toISOString()}
                    >
                      {log.createdAt.toLocaleString()}
                    </time>
                  </div>
                  {log.targetType && log.targetId && (
                    <p className="text-xs text-muted-foreground font-mono">
                      → {log.targetType}:{log.targetId.substring(0, 16)}…
                    </p>
                  )}
                  {log.ipAddress && (
                    <p className="text-xs text-muted-foreground">{log.ipAddress}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <p className="text-muted-foreground">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-3">
            {page > 1 && (
              <Link href={`/admin/audit?page=${page - 1}`} className="text-primary hover:underline">
                ← Previous
              </Link>
            )}
            {page < totalPages && (
              <Link href={`/admin/audit?page=${page + 1}`} className="text-primary hover:underline">
                Next →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
