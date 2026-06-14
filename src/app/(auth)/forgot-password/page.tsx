"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";
import Link from "next/link";
import { useState } from "react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);

    // Better Auth's requestPasswordReset returns success regardless of whether
    // the email exists — built-in enumeration protection.
    await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });

    setSubmitted(true);
    setSubmitting(false);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-display font-bold tracking-tight">Reset password</h1>
        <p className="text-sm text-muted-foreground">
          Enter your email and we&apos;ll send you a link to reset your password.
        </p>
      </div>

      <div className="glass-card p-6">
        {submitted ? (
          <output className="block space-y-3 text-center">
            <div className="mx-auto h-10 w-10 rounded-full bg-success/15 flex items-center justify-center">
              <svg
                className="h-5 w-5 text-success"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M2.94 6.94l7-7a1.5 1.5 0 012.12 0l7 7-1.06 1.06L11 2.06V18a1 1 0 11-2 0V2.06L4 8l-1.06-1.06z"
                  transform="rotate(180 10 10)"
                />
              </svg>
            </div>
            <p className="text-sm font-medium">Check your inbox</p>
            <p className="text-sm text-muted-foreground">
              If an account exists for <strong>{email}</strong>, we&apos;ve sent a password reset
              link. The link expires in 1 hour.
            </p>
          </output>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <Button type="submit" className="w-full" loading={submitting}>
              {submitting ? "Sending..." : "Send reset link"}
            </Button>
          </form>
        )}
      </div>

      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
