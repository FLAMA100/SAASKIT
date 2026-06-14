/**
 * Role-Based Access Control.
 *
 * Pure permission matrix — no DB access, no side effects.
 * The single source of truth for "what can each role do?"
 *
 * Roles, from most → least privileged:
 *   owner   — created the workspace; full control + billing + delete
 *   admin   — manages people and resources, but can't delete or transfer
 *   member  — can use the platform; create their own keys; no team management
 *   viewer  — read-only seat
 *
 * Adding a permission:
 *   1. Add the literal to `Permission` below
 *   2. Add it to each role's allowed list in the matrix
 *   3. Use `requirePermission(perm)` in server code or `usePermission(perm)` in client
 *
 * Why a matrix and not inheritance?
 *   Roles read more clearly when each is fully spelled out. Inheritance
 *   chains hide which role actually has which permission — and silent
 *   privilege creep is the #1 RBAC vulnerability.
 */

import type { MemberRole } from "@/lib/db/schema";

// ---------------------------------------------------------------------------
// Permissions — flat string literals so they grep cleanly across the codebase
// ---------------------------------------------------------------------------

export const PERMISSIONS = [
  // Workspace
  "workspace:read",
  "workspace:update",
  "workspace:delete",

  // Members
  "members:read",
  "members:invite",
  "members:remove",
  "members:change_role",

  // API Keys
  "api_keys:read",
  "api_keys:create",
  "api_keys:revoke",

  // Billing
  "billing:read",
  "billing:manage",

  // Audit Log
  "audit_log:read",

  // Platform integration
  "integration:use",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

// ---------------------------------------------------------------------------
// The matrix — explicit per role
// ---------------------------------------------------------------------------

const PERMISSIONS_BY_ROLE: Record<MemberRole, ReadonlySet<Permission>> = {
  owner: new Set([
    "workspace:read",
    "workspace:update",
    "workspace:delete",
    "members:read",
    "members:invite",
    "members:remove",
    "members:change_role",
    "api_keys:read",
    "api_keys:create",
    "api_keys:revoke",
    "billing:read",
    "billing:manage",
    "audit_log:read",
    "integration:use",
  ]),
  admin: new Set([
    "workspace:read",
    "workspace:update",
    "members:read",
    "members:invite",
    "members:remove",
    "members:change_role",
    "api_keys:read",
    "api_keys:create",
    "api_keys:revoke",
    "billing:read",
    "audit_log:read",
    "integration:use",
  ]),
  member: new Set([
    "workspace:read",
    "members:read",
    "api_keys:read",
    "api_keys:create",
    "api_keys:revoke",
    "billing:read",
    "integration:use",
  ]),
  viewer: new Set(["workspace:read", "members:read", "api_keys:read", "billing:read"]),
};

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

/**
 * Pure check — does this role grant this permission?
 * Returns false for any unknown role to fail safe.
 */
export function hasPermission(role: MemberRole | null | undefined, perm: Permission): boolean {
  if (!role) return false;
  return PERMISSIONS_BY_ROLE[role]?.has(perm) ?? false;
}

/** All permissions a role grants. */
export function permissionsForRole(role: MemberRole): readonly Permission[] {
  return Array.from(PERMISSIONS_BY_ROLE[role] ?? []);
}

/**
 * Role hierarchy for "is this role at least X" comparisons.
 * Higher number = more privileges.
 */
const ROLE_LEVEL: Record<MemberRole, number> = {
  owner: 4,
  admin: 3,
  member: 2,
  viewer: 1,
};

export function isAtLeastRole(role: MemberRole | null | undefined, minimum: MemberRole): boolean {
  if (!role) return false;
  return (ROLE_LEVEL[role] ?? 0) >= ROLE_LEVEL[minimum];
}

/** Friendly role labels for UI. */
export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

export const ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
  owner: "Full control, including billing and workspace deletion",
  admin: "Manage members, API keys, and settings",
  member: "Use the platform and manage their own API keys",
  viewer: "Read-only access",
};
