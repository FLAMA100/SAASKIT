import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { apiKeys } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export async function DELETE(req: Request, context: { params: Promise<{ keyId: string }> }) {
  const { keyId } = await context.params;

  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("api_keys:revoke");
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }

  const result = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.tenantId, user.activeTenant.id)))
    .returning({ id: apiKeys.id });

  if (result.length === 0) {
    return NextResponse.json({ error: "API key not found" }, { status: 404 });
  }

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "api_key.revoke",
    targetType: "api_key",
    targetId: keyId,
  });

  return NextResponse.json({ ok: true });
}
