import { MembersClient } from "@/components/dashboard/members-client";
import { requireUserWithTenant } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { invitations, tenantMembers } from "@/lib/db/schema";
import { hasPermission } from "@/lib/rbac";
import { desc, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Members" };
export const dynamic = "force-dynamic";

export default async function MembersPage() {
  const user = await requireUserWithTenant();
  const tenantId = user.activeTenant.id;

  const [members, pendingInvitations] = await Promise.all([
    db.query.tenantMembers.findMany({
      where: eq(tenantMembers.tenantId, tenantId),
      with: { user: true },
      orderBy: [desc(tenantMembers.createdAt)],
    }),
    db.query.invitations.findMany({
      where: (i, { and: a, eq: e }) => a(e(i.tenantId, tenantId), isNull(i.acceptedAt)),
      with: { invitedBy: true },
      orderBy: [desc(invitations.createdAt)],
    }),
  ]);

  return (
    <div className="space-y-6 max-w-5xl animate-fade-up">
      <header className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-bold tracking-tight">Members</h1>
          <p className="text-muted-foreground text-sm">
            Manage who has access to {user.activeTenant.name}.
          </p>
        </div>
      </header>

      <MembersClient
        currentUserId={user.id}
        canInvite={hasPermission(user.activeRole, "members:invite")}
        canRemove={hasPermission(user.activeRole, "members:remove")}
        canChangeRole={hasPermission(user.activeRole, "members:change_role")}
        members={members.map((m) => ({
          id: m.id,
          userId: m.userId,
          name: m.user.name,
          email: m.user.email,
          role: m.role,
          createdAt: m.createdAt.toISOString(),
        }))}
        invitations={pendingInvitations.map((i) => ({
          id: i.id,
          email: i.email,
          role: i.role,
          invitedByName: i.invitedBy?.name ?? "Someone",
          createdAt: i.createdAt.toISOString(),
          expiresAt: i.expiresAt.toISOString(),
        }))}
      />
    </div>
  );
}
