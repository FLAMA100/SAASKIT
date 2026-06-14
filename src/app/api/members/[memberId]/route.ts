import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { tenantMembers } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

const RoleBody = z.object({ role: z.enum(["admin", "member", "viewer"]) });

export async function PATCH(req: Request, context: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await context.params;

  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("members:change_role");
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }

  const json = await req.json().catch(() => null);
  const parsed = RoleBody.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  const member = await db.query.tenantMembers.findFirst({
    where: and(eq(tenantMembers.id, memberId), eq(tenantMembers.tenantId, user.activeTenant.id)),
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  if (member.role === "owner") {
    return NextResponse.json({ error: "Cannot change the owner's role." }, { status: 400 });
  }
  if (member.userId === user.id) {
    return NextResponse.json({ error: "You cannot change your own role." }, { status: 400 });
  }

  await db
    .update(tenantMembers)
    .set({ role: parsed.data.role })
    .where(eq(tenantMembers.id, memberId));

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "member.role_changed",
    targetType: "member",
    targetId: memberId,
    metadata: { from: member.role, to: parsed.data.role },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, context: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await context.params;

  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("members:remove");
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }

  const member = await db.query.tenantMembers.findFirst({
    where: and(eq(tenantMembers.id, memberId), eq(tenantMembers.tenantId, user.activeTenant.id)),
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  if (member.role === "owner") {
    return NextResponse.json({ error: "Cannot remove the workspace owner." }, { status: 400 });
  }
  if (member.userId === user.id) {
    return NextResponse.json({ error: "You cannot remove yourself." }, { status: 400 });
  }

  await db.delete(tenantMembers).where(eq(tenantMembers.id, memberId));

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "member.removed",
    targetType: "member",
    targetId: memberId,
    metadata: { removedUserId: member.userId, removedRole: member.role },
  });

  return NextResponse.json({ ok: true });
}
