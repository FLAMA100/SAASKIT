import { type CurrentUser, requireUserWithTenant } from "@/lib/auth/server";
import type { MemberRole, Tenant } from "@/lib/db/schema";
import { type Permission, hasPermission } from "@/lib/rbac";
import { redirect } from "next/navigation";

/**
 * Custom error for API routes that catch and convert to 403 responses.
 */
export class PermissionDeniedError extends Error {
  constructor(public readonly permission: Permission) {
    super(`Permission denied: ${permission}`);
    this.name = "PermissionDeniedError";
  }
}

type AuthorizedUser = CurrentUser & {
  activeTenant: Tenant;
  activeRole: MemberRole;
};

/**
 * For server components. Loads the user, ensures they have a tenant + role,
 * checks the permission. Redirects to /dashboard with a denial flag if not.
 *
 * Use this at the TOP of any dashboard page that needs a permission.
 */
export async function requirePermission(perm: Permission): Promise<AuthorizedUser> {
  const user = await requireUserWithTenant();
  if (!hasPermission(user.activeRole, perm)) {
    redirect("/dashboard?denied=true");
  }
  return user;
}

/**
 * For API route handlers and server actions. Throws PermissionDeniedError
 * which the route should catch and return 403.
 */
export async function assertPermission(perm: Permission): Promise<AuthorizedUser> {
  const user = await requireUserWithTenant();
  if (!hasPermission(user.activeRole, perm)) {
    throw new PermissionDeniedError(perm);
  }
  return user;
}

/**
 * Check WITHOUT throwing — useful for conditionally rendering UI.
 * Returns { user, allowed } so consumers don't have to load the user twice.
 */
export async function checkPermission(
  perm: Permission,
): Promise<{ user: CurrentUser; allowed: boolean }> {
  const user = await requireUserWithTenant();
  return {
    user,
    allowed: hasPermission(user.activeRole, perm),
  };
}
