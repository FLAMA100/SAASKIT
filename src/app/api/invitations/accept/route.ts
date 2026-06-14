import { getCurrentUser } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { auditLogs, invitations, tenantMembers, users } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

const Body = z.object({ token: z.string().min(1) });

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "You must be signed in to accept an invitation." },
      { status: 401 },
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const invitation = await db.query.invitations.findFirst({
    where: eq(invitations.token, parsed.data.token),
  });

  if (!invitation) {
    return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
  }
  if (invitation.acceptedAt) {
    return NextResponse.json({ error: "This invitation was already used." }, { status: 410 });
  }
  if (invitation.expiresAt < new Date()) {
    return NextResponse.json({ error: "This invitation has expired." }, { status: 410 });
  }
  if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    return NextResponse.json(
      { error: "This invitation was sent to a different email address." },
      { status: 403 },
    );
  }

  try {
    await db.transaction(async (tx) => {
      // Create membership — unique index on (tenant_id, user_id) enforces idempotency.
      await tx
        .insert(tenantMembers)
        .values({
          tenantId: invitation.tenantId,
          userId: user.id,
          role: invitation.role,
        })
        .onConflictDoNothing();

      await tx
        .update(invitations)
        .set({ acceptedAt: new Date() })
        .where(eq(invitations.id, invitation.id));

      // Set as active tenant if user has no active one.
      if (!user.activeTenantId) {
        await tx
          .update(users)
          .set({ activeTenantId: invitation.tenantId, updatedAt: new Date() })
          .where(eq(users.id, user.id));
      }

      await tx.insert(auditLogs).values({
        tenantId: invitation.tenantId,
        userId: user.id,
        action: "member.invitation_accepted",
        targetType: "invitation",
        targetId: invitation.id,
        ipAddress: req.headers.get("x-forwarded-for") ?? null,
        userAgent: req.headers.get("user-agent") ?? null,
        metadata: { role: invitation.role },
      });
    });

    logger.info(
      { userId: user.id, tenantId: invitation.tenantId, role: invitation.role },
      "invitation.accepted",
    );

    return NextResponse.json({ ok: true, tenantId: invitation.tenantId });
  } catch (err) {
    logger.error({ err, token: parsed.data.token }, "invitation.accept_failed");
    return NextResponse.json({ error: "Could not accept invitation." }, { status: 500 });
  }
}
