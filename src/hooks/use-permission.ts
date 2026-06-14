"use client";

import { authClient } from "@/lib/auth/client";
import type { MemberRole } from "@/lib/db/schema";
import { type Permission, hasPermission, isAtLeastRole } from "@/lib/rbac";
import { useMemo } from "react";

/**
 * Client hook for conditionally rendering UI based on the current user's role.
 *
 * NOTE: this is for UX only. Server-side guards (requirePermission /
 * assertPermission) are the actual security boundary — never trust the client.
 *
 * The current role comes from `useTenant()` which reads the active membership.
 */

/**
 * Returns whether the current user has the given permission in their active tenant.
 * Returns false during loading or when no session.
 */
export function usePermission(perm: Permission): boolean {
  const role = useActiveRole();
  return useMemo(() => hasPermission(role, perm), [role, perm]);
}

/** Returns whether the current user's role is at least `minimum`. */
export function useIsAtLeastRole(minimum: MemberRole): boolean {
  const role = useActiveRole();
  return useMemo(() => isAtLeastRole(role, minimum), [role, minimum]);
}

/**
 * The role for the user's currently active tenant.
 * This reads from the session, which Better Auth keeps in a 5-minute cookie cache.
 *
 * Phase 5 will add a fuller `useTenant()` hook that exposes the full active
 * tenant; for now the role is what permission checks need.
 */
export function useActiveRole(): MemberRole | null {
  const { data: session } = authClient.useSession();
  if (!session) return null;
  // The role isn't in the Better Auth session by default; we surface it via
  // a /api/me route that the dashboard layout will populate. For Phase 3,
  // defer to null when the role isn't in the session — server guards remain
  // the source of truth.
  return null;
}
