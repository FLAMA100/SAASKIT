import { ApiKeysClient } from "@/components/dashboard/api-keys-client";
import { requireUserWithTenant } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { apiKeys } from "@/lib/db/schema";
import { hasPermission } from "@/lib/rbac";
import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "API Keys" };
export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  const user = await requireUserWithTenant();
  const tenantId = user.activeTenant.id;

  const keys = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.tenantId, tenantId))
    .orderBy(desc(apiKeys.createdAt));

  return (
    <div className="space-y-6 max-w-5xl animate-fade-up">
      <header className="space-y-1">
        <h1 className="text-2xl font-display font-bold tracking-tight">API Keys</h1>
        <p className="text-muted-foreground text-sm">
          Programmatic access to your workspace. Each key is shown once at creation — store it
          somewhere safe.
        </p>
      </header>

      <ApiKeysClient
        canCreate={hasPermission(user.activeRole, "api_keys:create")}
        canRevoke={hasPermission(user.activeRole, "api_keys:revoke")}
        keys={keys.map((k) => ({
          id: k.id,
          name: k.name,
          keyPrefix: k.keyPrefix,
          scopes: k.scopes,
          createdAt: k.createdAt.toISOString(),
          lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
          usageCount: k.usageCount,
          revokedAt: k.revokedAt?.toISOString() ?? null,
        }))}
      />
    </div>
  );
}
