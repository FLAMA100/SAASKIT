import { audited } from "@/lib/audit";
import { requireSuperAdmin } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

const Body = z.object({ isSuperAdmin: z.boolean() });

export async function PATCH(req: Request, context: { params: Promise<{ userId: string }> }) {
  const { userId } = await context.params;
  const me = await requireSuperAdmin();

  // Server-side defence — never trust client-side guards.
  if (userId === me.id) {
    return NextResponse.json(
      { error: "You cannot change your own super-admin status." },
      { status: 400 },
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (target.isSuperAdmin === parsed.data.isSuperAdmin) {
    return NextResponse.json({ ok: true, unchanged: true });
  }

  await db
    .update(users)
    .set({ isSuperAdmin: parsed.data.isSuperAdmin, updatedAt: new Date() })
    .where(eq(users.id, userId));

  void audited(req, {
    userId: me.id,
    action: parsed.data.isSuperAdmin
      ? "admin.user.grant_super_admin"
      : "admin.user.revoke_super_admin",
    targetType: "user",
    targetId: userId,
    metadata: { email: target.email },
  });

  return NextResponse.json({ ok: true });
}
