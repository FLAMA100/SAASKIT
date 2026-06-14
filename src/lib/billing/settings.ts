import { db } from "@/lib/db";
import {
  type BillingGateway,
  type BillingMode,
  billingModeEnum,
  tenantBillingSettings,
} from "@/lib/db/schema";
import { eq } from "drizzle-orm";

/**
 * Per-tenant billing settings.
 *
 * Stage 1 (current): credentials live in env vars, set by the SaaSKit
 * deployer. Each tenant picks (a) a *mode* that constrains which buckets
 * of gateways they want to expose to their end-users, and (b) optionally
 * a `preferredGateways` array that orders the fallback chain within the
 * allowed set.
 *
 * Stage 2 (future hosted deployment): a `credentials_encrypted` jsonb
 * column would be added here, and BillingProvider implementations would
 * accept credentials at construction time. See ADR-0006.
 */

export interface TenantBillingSettingsValue {
  mode: BillingMode;
  preferredGateways: BillingGateway[];
}

const DEFAULT_SETTINGS: TenantBillingSettingsValue = {
  mode: "hybrid",
  preferredGateways: [],
};

/**
 * Read a tenant's billing settings. Missing row → default (hybrid, no
 * preferred gateways). Never throws for missing rows; only for DB errors.
 */
export async function getTenantBillingSettings(
  tenantId: string,
): Promise<TenantBillingSettingsValue> {
  const row = await db.query.tenantBillingSettings.findFirst({
    where: eq(tenantBillingSettings.tenantId, tenantId),
  });
  if (!row) return DEFAULT_SETTINGS;
  return {
    mode: row.mode,
    preferredGateways: row.preferredGateways as BillingGateway[],
  };
}

/**
 * Upsert a tenant's billing settings. Partial input — any field omitted
 * is left at its existing value (or default for first write).
 */
export async function setTenantBillingSettings(
  tenantId: string,
  input: Partial<TenantBillingSettingsValue>,
): Promise<TenantBillingSettingsValue> {
  const existing = await getTenantBillingSettings(tenantId);
  const next: TenantBillingSettingsValue = {
    mode: input.mode ?? existing.mode,
    preferredGateways: input.preferredGateways ?? existing.preferredGateways,
  };

  await db
    .insert(tenantBillingSettings)
    .values({
      tenantId,
      mode: next.mode,
      preferredGateways: next.preferredGateways,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: tenantBillingSettings.tenantId,
      set: {
        mode: next.mode,
        preferredGateways: next.preferredGateways,
        updatedAt: new Date(),
      },
    });

  return next;
}

/** Re-export the enum values so route handlers can validate input. */
export const BILLING_MODES = billingModeEnum.enumValues;
