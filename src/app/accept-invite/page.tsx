import { AcceptInviteClient } from "@/components/auth/accept-invite-client";
import { getCurrentUser } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { invitations } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Accept invitation" };

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params.token;

  if (!token) {
    return (
      <div className="space-y-6 text-center">
        <h1 className="text-2xl font-display font-bold tracking-tight">Invitation link missing</h1>
        <p className="text-sm text-muted-foreground">
          This URL doesn&apos;t include an invitation token. Please use the link from your email.
        </p>
        <Link href="/" className="text-sm text-primary hover:underline">
          ← Back to home
        </Link>
      </div>
    );
  }

  // Look up the invitation. We do NOT auto-redirect to login here; we want to
  // show the user what they're being invited to BEFORE asking them to sign in.
  const invitation = await db.query.invitations.findFirst({
    where: eq(invitations.token, token),
    with: { tenant: true },
  });

  if (!invitation) {
    return invalidState({
      heading: "Invitation not found",
      message:
        "This invitation link is invalid or has already been used. Ask your teammate to send a new one.",
    });
  }

  if (invitation.acceptedAt) {
    return invalidState({
      heading: "Invitation already accepted",
      message:
        "This invitation was already accepted. If you have an account, sign in to access the workspace.",
      cta: { href: "/login", label: "Sign in" },
    });
  }

  if (invitation.expiresAt < new Date()) {
    return invalidState({
      heading: "Invitation expired",
      message:
        "This invitation has expired. Ask your teammate to send a new one — they expire 7 days after being sent.",
    });
  }

  const user = await getCurrentUser();

  // If the signed-in user's email doesn't match the invite, block — they need
  // to either sign out, or the inviter needs to send to the right address.
  if (user && user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    return invalidState({
      heading: "Email mismatch",
      message: `This invitation was sent to ${invitation.email}, but you're signed in as ${user.email}. Sign out and try again, or ask the inviter to use the correct email.`,
      cta: { href: "/login", label: "Sign in with another account" },
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-display font-bold tracking-tight">
          Join {invitation.tenant.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          You&apos;ve been invited to collaborate as a{" "}
          <strong className="text-foreground">{invitation.role}</strong>.
        </p>
      </div>

      <div className="glass-card p-6">
        <AcceptInviteClient
          token={token}
          email={invitation.email}
          workspaceName={invitation.tenant.name}
          role={invitation.role}
          isSignedIn={Boolean(user)}
        />
      </div>
    </div>
  );
}

function invalidState({
  heading,
  message,
  cta,
}: {
  heading: string;
  message: string;
  cta?: { href: string; label: string };
}) {
  return (
    <div className="space-y-6 text-center">
      <div className="mx-auto h-12 w-12 rounded-full bg-warning/15 flex items-center justify-center">
        <svg
          className="h-6 w-6 text-warning"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z"
            clipRule="evenodd"
          />
        </svg>
      </div>
      <div className="space-y-2">
        <h1 className="text-xl font-display font-bold">{heading}</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
      <Link href={cta?.href ?? "/"} className="inline-block text-sm text-primary hover:underline">
        {cta?.label ?? "← Back to home"}
      </Link>
    </div>
  );
}
