import type { MemberRole } from "@/lib/db/schema";
import {
  PERMISSIONS,
  ROLE_LABELS,
  hasPermission,
  isAtLeastRole,
  permissionsForRole,
} from "@/lib/rbac";
import { describe, expect, it } from "vitest";

const ALL_ROLES: MemberRole[] = ["owner", "admin", "member", "viewer"];

describe("hasPermission — exhaustive matrix", () => {
  // Each entry: [role, permission, expected]
  const cases: Array<[MemberRole, (typeof PERMISSIONS)[number], boolean]> = [
    // OWNER — has everything
    ["owner", "workspace:read", true],
    ["owner", "workspace:update", true],
    ["owner", "workspace:delete", true],
    ["owner", "members:invite", true],
    ["owner", "members:remove", true],
    ["owner", "members:change_role", true],
    ["owner", "api_keys:create", true],
    ["owner", "api_keys:revoke", true],
    ["owner", "billing:manage", true],
    ["owner", "audit_log:read", true],

    // ADMIN — everything except workspace delete + billing manage
    ["admin", "workspace:read", true],
    ["admin", "workspace:update", true],
    ["admin", "workspace:delete", false],
    ["admin", "members:invite", true],
    ["admin", "members:remove", true],
    ["admin", "members:change_role", true],
    ["admin", "billing:read", true],
    ["admin", "billing:manage", false],
    ["admin", "audit_log:read", true],

    // MEMBER — can use the product, can't manage team
    ["member", "workspace:read", true],
    ["member", "workspace:update", false],
    ["member", "members:read", true],
    ["member", "members:invite", false],
    ["member", "members:remove", false],
    ["member", "api_keys:create", true],
    ["member", "api_keys:revoke", true],
    ["member", "audit_log:read", false],

    // VIEWER — read-only across the board
    ["viewer", "workspace:read", true],
    ["viewer", "workspace:update", false],
    ["viewer", "members:read", true],
    ["viewer", "members:invite", false],
    ["viewer", "api_keys:read", true],
    ["viewer", "api_keys:create", false],
    ["viewer", "api_keys:revoke", false],
    ["viewer", "billing:read", true],
    ["viewer", "billing:manage", false],
    ["viewer", "audit_log:read", false],
    ["viewer", "integration:use", false],
  ];

  for (const [role, perm, expected] of cases) {
    it(`${role} ${expected ? "can" : "cannot"} ${perm}`, () => {
      expect(hasPermission(role, perm)).toBe(expected);
    });
  }
});

describe("hasPermission — null/undefined safety", () => {
  it("returns false for null role", () => {
    expect(hasPermission(null, "workspace:read")).toBe(false);
  });

  it("returns false for undefined role", () => {
    expect(hasPermission(undefined, "workspace:read")).toBe(false);
  });

  it("returns false for unknown role", () => {
    // biome-ignore lint/suspicious/noExplicitAny: testing defensive behavior
    expect(hasPermission("god" as any, "workspace:read")).toBe(false);
  });
});

describe("RBAC invariants — invariants that must hold for the matrix to be correct", () => {
  it("owner has every permission", () => {
    for (const perm of PERMISSIONS) {
      expect(hasPermission("owner", perm)).toBe(true);
    }
  });

  it("viewer cannot mutate anything (no :update, :create, :delete, :invite, :remove, :revoke, :manage, :change_role)", () => {
    const mutatingSuffixes = [
      ":update",
      ":create",
      ":delete",
      ":invite",
      ":remove",
      ":revoke",
      ":manage",
      ":change_role",
    ];
    for (const perm of PERMISSIONS) {
      if (mutatingSuffixes.some((suffix) => perm.endsWith(suffix))) {
        expect(hasPermission("viewer", perm)).toBe(false);
      }
    }
  });

  it("only owner can delete the workspace", () => {
    expect(hasPermission("owner", "workspace:delete")).toBe(true);
    expect(hasPermission("admin", "workspace:delete")).toBe(false);
    expect(hasPermission("member", "workspace:delete")).toBe(false);
    expect(hasPermission("viewer", "workspace:delete")).toBe(false);
  });

  it("only owner can manage billing", () => {
    expect(hasPermission("owner", "billing:manage")).toBe(true);
    expect(hasPermission("admin", "billing:manage")).toBe(false);
    expect(hasPermission("member", "billing:manage")).toBe(false);
  });

  it("higher-privileged roles have a non-strict superset of lower-privileged roles' permissions", () => {
    // admin ⊇ member ⊇ viewer (subset of permissions)
    const ownerPerms = new Set(permissionsForRole("owner"));
    const adminPerms = new Set(permissionsForRole("admin"));
    const memberPerms = new Set(permissionsForRole("member"));
    const viewerPerms = new Set(permissionsForRole("viewer"));

    for (const p of adminPerms) expect(ownerPerms.has(p)).toBe(true);
    for (const p of memberPerms) expect(adminPerms.has(p)).toBe(true);
    for (const p of viewerPerms) expect(memberPerms.has(p)).toBe(true);
  });
});

describe("isAtLeastRole", () => {
  it("owner ≥ everything", () => {
    expect(isAtLeastRole("owner", "owner")).toBe(true);
    expect(isAtLeastRole("owner", "admin")).toBe(true);
    expect(isAtLeastRole("owner", "member")).toBe(true);
    expect(isAtLeastRole("owner", "viewer")).toBe(true);
  });

  it("viewer < everything except itself", () => {
    expect(isAtLeastRole("viewer", "owner")).toBe(false);
    expect(isAtLeastRole("viewer", "admin")).toBe(false);
    expect(isAtLeastRole("viewer", "member")).toBe(false);
    expect(isAtLeastRole("viewer", "viewer")).toBe(true);
  });

  it("admin sits between owner and member", () => {
    expect(isAtLeastRole("admin", "owner")).toBe(false);
    expect(isAtLeastRole("admin", "admin")).toBe(true);
    expect(isAtLeastRole("admin", "member")).toBe(true);
  });

  it("returns false for null/undefined", () => {
    expect(isAtLeastRole(null, "viewer")).toBe(false);
    expect(isAtLeastRole(undefined, "viewer")).toBe(false);
  });
});

describe("UI helpers", () => {
  it("provides a label for every role", () => {
    for (const role of ALL_ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy();
      expect(ROLE_LABELS[role].length).toBeGreaterThan(0);
    }
  });
});
