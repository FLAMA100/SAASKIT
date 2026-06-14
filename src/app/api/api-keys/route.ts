import { generateApiKey } from "@/lib/api-keys";
import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import { checkApiKeyLimit, withTenantResourceLock } from "@/lib/billing/limits";
import { apiKeys } from "@/lib/db/schema";
import { NextResponse } from "next/server";
import { z } from "zod";

const Body = z.object({
  name: z.string().trim().min(2).max(60),
  scopes: z.array(z.string()).optional(),
});

export async function POST(req: Request) {
  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("api_keys:create");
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

  // Key material is generated outside the DB transaction (pure crypto, no IO).
  const { rawKey, keyHash, keyPrefix } = generateApiKey();

  // Limit check + insert run together under a per-tenant advisory lock so two
  // concurrent creates can't both slip past the cap (TOCTOU).
  const outcome = await withTenantResourceLock(user.activeTenant.id, async (tx) => {
    const limit = await checkApiKeyLimit(user.activeTenant.id, tx);
    if (!limit.allowed) {
      return { kind: "limited" as const, limit };
    }
    const [created] = await tx
      .insert(apiKeys)
      .values({
        tenantId: user.activeTenant.id,
        name: parsed.data.name,
        keyHash,
        keyPrefix,
        scopes: parsed.data.scopes ?? [],
        createdById: user.id,
      })
      .returning();
    return { kind: "created" as const, created };
  });

  if (outcome.kind === "limited") {
    const { limit } = outcome;
    return NextResponse.json(
      {
        error: `You've reached the API key limit for the ${limit.planName} plan (${limit.current}/${limit.limit}). Upgrade to create more.`,
      },
      { status: 402 },
    );
  }

  const { created } = outcome;
  if (!created) {
    return NextResponse.json({ error: "Could not create API key" }, { status: 500 });
  }

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "api_key.create",
    targetType: "api_key",
    targetId: created.id,
    metadata: { name: created.name, prefix: keyPrefix },
  });

  // Return the rawKey ONCE — the only time it leaves the server.
  return NextResponse.json({
    id: created.id,
    name: created.name,
    keyPrefix,
    rawKey,
  });
}
