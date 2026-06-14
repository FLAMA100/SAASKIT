import { corsHeaders, jsonResponse, requireApiAuth } from "@/lib/api-auth";
import { BILLING_MODE_LABELS } from "@/lib/billing/classification";
import { billingService } from "@/lib/billing/service";
import { getTenantBillingSettings } from "@/lib/billing/settings";
import { type NextRequest, NextResponse } from "next/server";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

/**
 * GET /api/v1/billing/providers/available
 *
 * Returns the per-gateway availability picture for the API-key's tenant.
 * Each entry includes:
 *   - `configured`: the gateway has credentials at the deployment level
 *   - `allowed`:    the gateway fits the tenant's current billing mode
 *   - `preferred`:  the gateway is in the tenant's preferredGateways list
 *
 * A gateway is *offerable* iff both `configured` AND `allowed`. Use this
 * to power a checkout UI that only shows the user the gateways they can
 * actually pay through.
 */
export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;

  const { tenant } = auth.context;

  const [availability, settings] = await Promise.all([
    billingService.providersFor(tenant.id),
    getTenantBillingSettings(tenant.id),
  ]);

  return jsonResponse({
    data: availability.map((p) => ({
      gateway: p.gateway,
      configured: p.configured,
      allowed: p.allowed,
      preferred: p.preferred,
      offerable: p.configured && p.allowed,
    })),
    meta: {
      mode: settings.mode,
      mode_label: BILLING_MODE_LABELS[settings.mode],
      preferred_gateways: settings.preferredGateways,
    },
  });
}
