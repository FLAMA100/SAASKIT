import { randomBytes } from "node:crypto";
import { env } from "@/env";
import { audited } from "@/lib/audit";
import { PermissionDeniedError, assertPermission } from "@/lib/auth/permissions";
import { checkSeatLimit, withTenantResourceLock } from "@/lib/billing/limits";
import { invitations, users } from "@/lib/db/schema";
import { sendEmail } from "@/lib/email";
import { inviteTemplate } from "@/lib/email/templates";
import { logger } from "@/lib/logger";
import { eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

const Body = z.object({
  email: z.string().email().toLowerCase(),
  role: z.enum(["admin", "member", "viewer"]),
});

const INVITE_TTL_DAYS = 7;

export async function POST(req: Request) {
  let user: Awaited<ReturnType<typeof assertPermission>>;
  try {
    user = await assertPermission("members:invite");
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
  const { email, role } = parsed.data;

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

  // Seat-limit check + duplicate checks + insert run together under a
  // per-tenant advisory lock. Without it, two concurrent invites at the seat
  // boundary could both pass the count check (TOCTOU). Network IO (email) is
  // intentionally kept OUT of the transaction and runs after it commits.
  const outcome = await withTenantResourceLock(user.activeTenant.id, async (tx) => {
    const limit = await checkSeatLimit(user.activeTenant.id, tx);
    if (!limit.allowed) {
      return { kind: "limited" as const, limit };
    }

    // Already a member? Already invited (and not expired)?
    const existingUser = await tx.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (existingUser) {
      const existingMembership = await tx.query.tenantMembers.findFirst({
        where: (m, { and, eq: e }) =>
          and(e(m.tenantId, user.activeTenant.id), e(m.userId, existingUser.id)),
      });
      if (existingMembership) {
        return { kind: "already_member" as const };
      }
    }

    const existingInvite = await tx.query.invitations.findFirst({
      where: (i, { and, eq: e }) =>
        and(e(i.tenantId, user.activeTenant.id), e(i.email, email), isNull(i.acceptedAt)),
    });
    if (existingInvite && existingInvite.expiresAt > new Date()) {
      return { kind: "already_invited" as const };
    }

    const [invite] = await tx
      .insert(invitations)
      .values({
        tenantId: user.activeTenant.id,
        email,
        role,
        token,
        invitedById: user.id,
        expiresAt,
      })
      .returning();

    return { kind: "created" as const, invite };
  });

  switch (outcome.kind) {
    case "limited":
      return NextResponse.json(
        {
          error: `You've reached the seat limit for the ${outcome.limit.planName} plan (${outcome.limit.current}/${outcome.limit.limit}). Upgrade to invite more members.`,
        },
        { status: 402 },
      );
    case "already_member":
      return NextResponse.json({ error: "This person is already a member." }, { status: 409 });
    case "already_invited":
      return NextResponse.json(
        { error: "An invitation is already pending for this email." },
        { status: 409 },
      );
  }

  const { invite } = outcome;
  if (!invite) {
    return NextResponse.json({ error: "Could not create invitation." }, { status: 500 });
  }

  // Send the invitation email — failure shouldn't roll back the row, the
  // user can resend. We log loud if it fails.
  try {
    const url = `${env.NEXT_PUBLIC_APP_URL}/accept-invite?token=${token}`;
    const { subject, html } = inviteTemplate({
      url,
      workspaceName: user.activeTenant.name,
      inviterName: user.name ?? user.email,
    });
    await sendEmail({ to: email, subject, html });
  } catch (err) {
    logger.error({ err, email }, "invite.email_send_failed");
    // Don't fail the request — the invite exists, user can copy/share the link.
  }

  void audited(req, {
    tenantId: user.activeTenant.id,
    userId: user.id,
    action: "member.invite",
    targetType: "invitation",
    targetId: invite.id,
    metadata: { email, role },
  });

  return NextResponse.json({ ok: true, id: invite.id });
}
