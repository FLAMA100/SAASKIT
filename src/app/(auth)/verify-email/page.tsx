import { VerifyEmailClient } from "@/components/auth/verify-email-client";
import { getCurrentUser } from "@/lib/auth/server";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ required?: string; status?: string }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUser();

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-display font-bold tracking-tight">Verify your email</h1>
        <p className="text-sm text-muted-foreground">
          {user
            ? `We've sent a verification link to ${user.email}.`
            : "We've sent you a verification link."}
        </p>
      </div>

      {params.required === "true" && (
        <div
          role="alert"
          className="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm text-warning-foreground"
        >
          You need to verify your email to access the dashboard. Please check your inbox.
        </div>
      )}

      <div className="glass-card p-6">
        <VerifyEmailClient email={user?.email ?? null} initialStatus={params.status ?? null} />
      </div>
    </div>
  );
}
