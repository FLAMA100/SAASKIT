import { SettingsClient } from "@/components/dashboard/settings-client";
import { requireUserWithTenant } from "@/lib/auth/server";
import { hasPermission } from "@/lib/rbac";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUserWithTenant();

  return (
    <div className="space-y-6 max-w-3xl animate-fade-up">
      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm">Workspace and profile configuration.</p>
      </header>

      <SettingsClient
        canEditWorkspace={hasPermission(user.activeRole, "workspace:update")}
        canDeleteWorkspace={hasPermission(user.activeRole, "workspace:delete")}
        workspace={{
          name: user.activeTenant.name,
          slug: user.activeTenant.slug,
        }}
        profile={{
          name: user.name ?? "",
          email: user.email,
        }}
      />
    </div>
  );
}
