import { corsHeaders, errorResponse, jsonResponse, requireApiAuth } from "@/lib/api-auth";
import { audited } from "@/lib/audit";
import {
  BILLING_MODE_DESCRIPTIONS,
  BILLING_MODE_LABELS,
  GLOBAL_CARD_GATEWAYS,
  LOCAL_GATEWAYS,
  isGatewayAllowedForMode,
} from "@/lib/billing/classification";
import {
  BILLING_MODES,
  getTenantBillingSettings,
  setTenantBillingSettings,
} from "@/lib/billing/settings";
import { billingGatewayEnum } from "@/lib/db/schema";
import { emitEvent } from "@/lib/events";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

/**
 * GET /api/v1/billing/settings
 *
 * Returns the API-key's tenant's current billing-mode settings and the
 * available choices, so a client building a settings UI doesn't have to
 * hardcode the enum values or descriptions.
 */
export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;

  const settings = await getTenantBillingSettings(auth.context.tenant.id);

  return jsonResponse({
    data: {
      mode: settings.mode,
      preferred_gateways: settings.preferredGateways,
    },
    meta: {
      available_modes: BILLING_MODES.map((m) => ({
        value: m,
        label: BILLING_MODE_LABELS[m],
        description: BILLING_MODE_DESCRIPTIONS[m],
      })),
      gateway_classification: {
        local: LOCAL_GATEWAYS,
        global_card: GLOBAL_CARD_GATEWAYS,
      },
    },
  });
}

const UpdateBody = z.object({
  mode: z.enum(BILLING_MODES).optional(),
  preferred_gateways: z.array(z.enum(billingGatewayEnum.enumValues)).optional(),
});

/**
 * PUT /api/v1/billing/settings
 *
 * Updates the tenant's billing mode and/or preferred-gateway list.
 *
 * Auth model: API-key authentication. Requires the key to carry either
 * the `billing:manage` scope or the wildcard `*` scope. Keys are
 * scope-bounded at creation time by their creator's role — a viewer
 * cannot create a key with `billing:manage`. See `src/lib/api-keys.ts`.
 *
 * Validation: every entry in `preferred_gateways` must be a valid gateway
 * literal AND fit the proposed (or existing) mode. Validation is strict
 * on purpose — silently dropping a misconfigured gateway is the kind of
 * bug that surfaces months later as "why isn't Lemon Squeezy showing up?".
 */
export async function PUT(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;
  const { apiKey, tenant } = auth.context;

  if (!apiKey.scopes.includes("*") && !apiKey.scopes.includes("billing:manage")) {
    return errorResponse(
      403,
      "insufficient_scope",
      "This API key lacks the `billing:manage` scope.",
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = UpdateBody.safeParse(json);
  if (!parsed.success) {
    return errorResponse(400, "invalid_input", parsed.error.issues[0]?.message ?? "Invalid input");
  }

  const existing = await getTenantBillingSettings(tenant.id);
  const nextMode = parsed.data.mode ?? existing.mode;
  const nextPreferred = parsed.data.preferred_gateways ?? existing.preferredGateways;

  // Reject preferred gateways that don't fit the (proposed) mode.
  const offenders = nextPreferred.filter((g) => !isGatewayAllowedForMode(g, nextMode));
  if (offenders.length > 0) {
    return errorResponse(
      422,
      "mode_gateway_conflict",
      `Gateway(s) [${offenders.join(", ")}] are not allowed under mode "${nextMode}".`,
    );
  }

  const updated = await setTenantBillingSettings(tenant.id, {
    mode: nextMode,
    preferredGateways: nextPreferred,
  });

  void audited(req, {
    tenantId: tenant.id,
    userId: apiKey.createdById,
    action: "billing.settings_updated",
    targetType: "tenant_billing_settings",
    targetId: tenant.id,
    metadata: {
      mode: updated.mode,
      preferred_gateways: updated.preferredGateways,
      via: "api_key",
    },
  });
  void emitEvent({
    tenantId: tenant.id,
    type: "billing.settings_updated",
    actorUserId: apiKey.createdById,
    payload: {
      mode: updated.mode,
      preferred_gateways: updated.preferredGateways,
    },
  });

  return jsonResponse({
    data: {
      mode: updated.mode,
      preferred_gateways: updated.preferredGateways,
    },
  });
}
