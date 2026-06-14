import { getCurrentUser, setActiveTenant } from "@/lib/auth/server";
import { logger } from "@/lib/logger";
import { NextResponse } from "next/server";
import { z } from "zod";

const Body = z.object({ tenantId: z.string().min(1) });

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const json = await req.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  try {
    await setActiveTenant(user.id, parsed.data.tenantId);
    logger.info({ userId: user.id, tenantId: parsed.data.tenantId }, "tenant.switched");
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === "Not a member of this tenant") {
      return NextResponse.json(
        { error: "You are not a member of that workspace." },
        { status: 403 },
      );
    }
    logger.error({ err, userId: user.id }, "tenant.switch_failed");
    return NextResponse.json({ error: "Could not switch workspace." }, { status: 500 });
  }
}
