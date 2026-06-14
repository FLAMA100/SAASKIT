import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import {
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
import { NextResponse } from "next/server";
import { z } from "zod";

/**
 * Session-authed sibling of `/api/v1/billing/settings`.
 *
 * The dashboard talks to /api/billing/settings (session cookie). External
 * API consumers talk to /api/v1/billing/settings (API key). Same underlying
 * service calls; different auth layers and CORS expectations.
 *
 * This duplication is intentional — it avoids forcing the dashboard to
 * mint and embed an API key just to call its own backend. It also lets
 * the /v1 API keep stricter scope semantics (`billing:manage` scope on the
 * key) while the dashboard uses the user's role directly.
 */

const Body = z.object({
  mode: z.enum(BILLING_MODES).optional(),
  preferred_gateways: z.array(z.enum(billingGatewayEnum.enumValues)).optional(),
});

export async function GET() {
  try {
    const user = await assertPermission("billing:read");
    const settings = await getTenantBillingSettings(user.activeTenant.id);
    return NextResponse.json({
      mode: settings.mode,
      preferred_gateways: settings.preferredGateways,
      classification: {
        local: LOCAL_GATEWAYS,
        global_card: GLOBAL_CARD_GATEWAYS,
      },
    });
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }
}

export async function PUT(req: Request) {
  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("billing:manage");
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    throw err;
  }

  const json = await req.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const existing = await getTenantBillingSettings(user.activeTenant.id);
  const nextMode = parsed.data.mode ?? existing.mode;
  const nextPreferred = parsed.data.preferred_gateways ?? existing.preferredGateways;

  const offenders = nextPreferred.filter((g) => !isGatewayAllowedForMode(g, nextMode));
  if (offenders.length > 0) {
    return NextResponse.json(
      {
        error: {
          code: "mode_gateway_conflict",
          message: `Gateway(s) [${offenders.join(", ")}] are not allowed under mode "${nextMode}".`,
        },
      },
      { status: 422 },
    );
  }

  const updated = await setTenantBillingSettings(user.activeTenant.id, {
    mode: nextMode,
    preferredGateways: nextPreferred,
  });

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "billing.settings_updated",
    targetType: "tenant_billing_settings",
    targetId: user.activeTenant.id,
    metadata: {
      mode: updated.mode,
      preferred_gateways: updated.preferredGateways,
      via: "dashboard",
    },
  });
  void emitEvent({
    tenantId: user.activeTenant.id,
    type: "billing.settings_updated",
    actorUserId: user.id,
    payload: { mode: updated.mode, preferred_gateways: updated.preferredGateways },
  });

  return NextResponse.json({
    mode: updated.mode,
    preferred_gateways: updated.preferredGateways,
  });
}
