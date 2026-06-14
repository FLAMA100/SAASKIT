import { corsHeaders, jsonResponse, requireApiAuth } from "@/lib/api-auth";
import { type NextRequest, NextResponse } from "next/server";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;

  const { apiKey, tenant } = auth.context;

  return jsonResponse({
    api_key: {
      id: apiKey.id,
      name: apiKey.name,
      prefix: apiKey.keyPrefix,
      scopes: apiKey.scopes,
      created_at: apiKey.createdAt.toISOString(),
      last_used_at: apiKey.lastUsedAt?.toISOString() ?? null,
    },
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      created_at: tenant.createdAt.toISOString(),
    },
  });
}
