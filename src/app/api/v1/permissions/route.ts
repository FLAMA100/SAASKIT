import { corsHeaders, jsonResponse, requireApiAuth } from "@/lib/api-auth";
import { memberRoleEnum } from "@/lib/db/schema";
import { PERMISSIONS, ROLE_DESCRIPTIONS, ROLE_LABELS, permissionsForRole } from "@/lib/rbac";
import { type NextRequest, NextResponse } from "next/server";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

/**
 * GET /api/v1/permissions
 *
 * Exposes the RBAC matrix — roles, permissions, and the role→permissions
 * map — as a structured JSON document. Lets client SDKs and dashboard
 * implementations discover permissions without hardcoding the enum.
 *
 * This is a read-only, tenant-agnostic endpoint. Different deployments
 * of SaaSKit could in principle have different matrices (a future
 * customization point), but for v1 the matrix is process-wide and
 * identical for every tenant — so returning it under the tenant-scoped
 * API surface is correct.
 */
export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;

  const roles = memberRoleEnum.enumValues;

  return jsonResponse({
    data: {
      roles: roles.map((role) => ({
        value: role,
        label: ROLE_LABELS[role],
        description: ROLE_DESCRIPTIONS[role],
        permissions: permissionsForRole(role),
      })),
      permissions: PERMISSIONS.map((p) => ({
        value: p,
        // Group prefix (workspace, members, api_keys, billing, audit_log,
        // integration) is useful to clients building grouped UIs.
        group: p.split(":")[0],
        action: p.split(":")[1] ?? "",
      })),
    },
  });
}
