import { UserAdminToggle } from "@/components/admin/user-admin-toggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireSuperAdmin } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { sessions, tenantMembers, users } from "@/lib/db/schema";
import { ROLE_LABELS } from "@/lib/rbac";
import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Admin · User" };
export const dynamic = "force-dynamic";

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const me = await requireSuperAdmin();

  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) notFound();

  const [memberships, recentSessions] = await Promise.all([
    db.query.tenantMembers.findMany({
      where: eq(tenantMembers.userId, userId),
      with: { tenant: true },
      orderBy: [desc(tenantMembers.createdAt)],
    }),
    db
      .select({
        id: sessions.id,
        createdAt: sessions.createdAt,
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
      })
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(desc(sessions.createdAt))
      .limit(5),
  ]);

  return (
    <div className="space-y-6 max-w-4xl animate-fade-up">
      <Link href="/admin/users" className="text-xs text-primary hover:underline">
        ← All users
      </Link>

      <header className="space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-2xl font-display font-bold tracking-tight">
            {user.name ?? "(no name)"}
          </h1>
          {user.isSuperAdmin && <Badge variant="warning">Super-admin</Badge>}
          {!user.emailVerified && <Badge variant="muted">Unverified</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">{user.email}</p>
        <p className="text-xs text-muted-foreground font-mono">{user.id}</p>
      </header>

      <Card>
        <CardContent className="space-y-4">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Memberships ({memberships.length})
          </h2>
          {memberships.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tenant memberships.</p>
          ) : (
            <ul className="divide-y divide-border/50">
              {memberships.map((m) => (
                <li key={m.id} className="py-2 flex items-center justify-between gap-3">
                  <Link
                    href={`/admin/tenants/${m.tenantId}`}
                    className="text-sm font-medium hover:underline"
                  >
                    {m.tenant.name}
                  </Link>
                  <Badge variant="muted">{ROLE_LABELS[m.role]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Recent sessions
          </h2>
          {recentSessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active sessions.</p>
          ) : (
            <ul className="divide-y divide-border/50">
              {recentSessions.map((s) => (
                <li key={s.id} className="py-2 text-xs">
                  <p className="font-mono">{s.ipAddress ?? "—"}</p>
                  <p className="text-muted-foreground truncate">{s.userAgent ?? "—"}</p>
                  <p className="text-muted-foreground">Started {s.createdAt.toLocaleString()}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Admin toggle — guarded against self-modification */}
      <UserAdminToggle
        userId={user.id}
        userEmail={user.email}
        isSuperAdmin={user.isSuperAdmin}
        isSelf={user.id === me.id}
      />
    </div>
  );
}
