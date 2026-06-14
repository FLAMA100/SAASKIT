import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

const PatchBody = z.object({
  name: z.string().trim().min(2).max(60),
});

export async function PATCH(req: Request) {
  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("workspace:update");
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }

  const json = await req.json().catch(() => null);
  const parsed = PatchBody.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  await db
    .update(tenants)
    .set({ name: parsed.data.name, updatedAt: new Date() })
    .where(eq(tenants.id, user.activeTenant.id));

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "workspace.update",
    targetType: "tenant",
    targetId: user.activeTenant.id,
    metadata: { name: parsed.data.name },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("workspace:delete");
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }

  // Cascade deletes via foreign keys take care of members, invites, keys, etc.
  await db.delete(tenants).where(eq(tenants.id, user.activeTenant.id));

  void audited(req, {
    userId: user.id,
    action: "workspace.delete",
    targetType: "tenant",
    targetId: user.activeTenant.id,
    metadata: { name: user.activeTenant.name },
  });

  return NextResponse.json({ ok: true });
}
