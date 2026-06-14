import { audited } from "@/lib/audit";
import { requireSuperAdmin } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export async function DELETE(req: Request, context: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await context.params;
  const me = await requireSuperAdmin();

  const target = await db.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
  if (!target) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  // Cascade deletes via FK constraints take care of all child rows.
  await db.delete(tenants).where(eq(tenants.id, tenantId));

  // Platform-level audit (tenantId is null since the tenant is gone).
  void audited(req, {
    userId: me.id,
    action: "admin.tenant.delete",
    targetType: "tenant",
    targetId: tenantId,
    metadata: { name: target.name, slug: target.slug },
  });

  return NextResponse.json({ ok: true });
}
