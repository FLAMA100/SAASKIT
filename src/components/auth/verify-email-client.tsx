"use client";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { useState } from "react";

interface Props {
  email: string | null;
  initialStatus: string | null;
}

export function VerifyEmailClient({ email, initialStatus }: Props) {
  const [status, setStatus] = useState<string | null>(initialStatus);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  async function resend() {
    if (!email || submitting || cooldown > 0) return;
    setSubmitting(true);
    setStatus(null);

    try {
      await authClient.sendVerificationEmail({ email, callbackURL: "/onboarding" });
      setStatus("sent");
      // 30s cooldown to prevent spam
      setCooldown(30);
      const interval = setInterval(() => {
        setCooldown((c) => {
          if (c <= 1) {
            clearInterval(interval);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } catch {
      setStatus("error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 text-sm">
      <ol className="space-y-2 text-muted-foreground list-decimal list-inside">
        <li>Open the email we sent you</li>
        <li>Click the &quot;Verify email&quot; button</li>
        <li>You&apos;ll be redirected to set up your workspace</li>
      </ol>

      {status === "sent" && (
        <p className="rounded-md border border-success/50 bg-success/10 p-3 text-sm text-success-foreground">
          Verification email sent. Check your inbox.
        </p>
      )}
      {status === "error" && (
        <p className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          Could not send email. Please try again in a moment.
        </p>
      )}

      <div className="pt-2 border-t border-border">
        <p className="text-xs text-muted-foreground mb-3">
          Didn&apos;t receive it? Check your spam folder, or resend below.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={resend}
          loading={submitting}
          disabled={!email || cooldown > 0}
        >
          {cooldown > 0
            ? `Resend in ${cooldown}s`
            : submitting
              ? "Sending..."
              : "Resend verification email"}
        </Button>
      </div>

      {process.env.NODE_ENV === "development" && (
        <p className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
          <strong>Dev tip:</strong> If Mailpit is running, view emails at{" "}
          <a
            href="http://localhost:8025"
            className="text-primary hover:underline"
            target="_blank"
            rel="noreferrer"
          >
            localhost:8025
          </a>
          . Otherwise check your terminal logs.
        </p>
      )}
    </div>
  );
}
