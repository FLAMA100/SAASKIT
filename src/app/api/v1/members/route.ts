import { corsHeaders, jsonResponse, requireApiAuth } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { tenantMembers } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;

  const { tenant } = auth.context;

  const members = await db.query.tenantMembers.findMany({
    where: eq(tenantMembers.tenantId, tenant.id),
    with: { user: true },
    orderBy: [desc(tenantMembers.createdAt)],
  });

  return jsonResponse({
    data: members.map((m) => ({
      id: m.id,
      role: m.role,
      created_at: m.createdAt.toISOString(),
      user: {
        id: m.user.id,
        name: m.user.name,
        email: m.user.email,
        email_verified: m.user.emailVerified,
      },
    })),
    meta: { count: members.length },
  });
}
