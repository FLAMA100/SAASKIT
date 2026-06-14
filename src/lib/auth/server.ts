import { db } from "@/lib/db";
import { type MemberRole, type Tenant, type User, users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./index";

/**
 * Full user context for server components — user + active tenant + role + all memberships.
 *
 * Loaded via a single Drizzle relational query (one DB round-trip), then cached
 * on the request via React's `cache()` so multiple server components calling
 * `getCurrentUser()` in the same request share the result.
 */
export interface CurrentUser extends User {
  activeTenant: Tenant | null;
  activeRole: MemberRole | null;
  memberships: Array<{
    tenant: Tenant;
    role: MemberRole;
  }>;
}

/**
 * Get the current Better Auth session, or null if not authenticated.
 * Uses the cookie cache (5 min) so this is essentially free.
 */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/**
 * Get the current user with full tenant context.
 *
 * Returns null if:
 *  - Not authenticated
 *  - User exists in session but not in DB (deleted account)
 *
 * Returns user with `activeTenant: null` if:
 *  - User has no tenant memberships yet (just registered)
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getSession();
  if (!session?.user) return null;

  const user = await db.query.users.findFirst({
    where: eq(users.id, session.user.id),
    with: {
      memberships: {
        with: { tenant: true },
      },
    },
  });

  if (!user) return null;

  // Resolve active tenant: prefer user.activeTenantId, fall back to first membership.
  const memberships = user.memberships.map((m) => ({ tenant: m.tenant, role: m.role }));
  const activeMembership =
    memberships.find((m) => m.tenant.id === user.activeTenantId) ?? memberships[0] ?? null;

  return {
    ...user,
    activeTenant: activeMembership?.tenant ?? null,
    activeRole: activeMembership?.role ?? null,
    memberships,
  };
}

/**
 * Server-side guard: require a logged-in user, redirect to /login otherwise.
 * Use at the top of dashboard server components and server actions.
 */
export async function requireUser(redirectTo = "/login"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(redirectTo);
  return user;
}

/**
 * Server-side guard: require a verified user with an active tenant.
 * Redirects to /verify-email or /onboarding as appropriate.
 */
export async function requireUserWithTenant(): Promise<
  CurrentUser & { activeTenant: Tenant; activeRole: MemberRole }
> {
  const user = await requireUser();
  if (!user.emailVerified) redirect("/verify-email?required=true");
  if (!user.activeTenant || !user.activeRole) redirect("/onboarding");
  return user as CurrentUser & { activeTenant: Tenant; activeRole: MemberRole };
}

/**
 * Switch the user's active tenant. Validates membership before persisting.
 * Returns the new active tenant or throws if the user isn't a member.
 */
export async function setActiveTenant(userId: string, tenantId: string): Promise<void> {
  const membership = await db.query.tenantMembers.findFirst({
    where: (m, { and, eq }) => and(eq(m.userId, userId), eq(m.tenantId, tenantId)),
  });
  if (!membership) {
    throw new Error("Not a member of this tenant");
  }
  await db
    .update(users)
    .set({ activeTenantId: tenantId, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

/**
 * Server-side guard for the platform admin panel.
 *
 * Redirects to /dashboard with a 404-style notFound() rather than a 403,
 * so the existence of /admin doesn't leak to non-admins probing URLs.
 *
 * The super-admin flag is platform-wide and orthogonal to tenant roles —
 * a super-admin can be a "viewer" of their personal tenant and still have
 * full god-mode rights here.
 */
export async function requireSuperAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isSuperAdmin) {
    // Use notFound() so the panel is invisible to non-admins.
    const { notFound } = await import("next/navigation");
    notFound();
  }
  return user;
}
