"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  token: string;
  email: string;
  workspaceName: string;
  role: string;
  isSignedIn: boolean;
}

export function AcceptInviteClient({ token, email, workspaceName, role, isSignedIn }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function acceptForExistingUser() {
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/invitations/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not accept invitation.");
      setSubmitting(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  async function acceptForNewUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    // Create the account first (Better Auth will sign the user in).
    const signUpResult = await authClient.signUp.email({ name, email, password });
    if (signUpResult.error) {
      setError(signUpResult.error.message ?? "Could not create account.");
      setSubmitting(false);
      return;
    }

    // Then accept the invitation, which creates the membership.
    const res = await fetch("/api/invitations/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Account created, but couldn't join the workspace. Contact support.");
      setSubmitting(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  if (isSignedIn) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          You&apos;re signed in as <strong className="text-foreground">{email}</strong>. Click below
          to accept the invitation and join{" "}
          <strong className="text-foreground">{workspaceName}</strong> as a {role}.
        </p>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <Button onClick={acceptForExistingUser} loading={submitting} className="w-full">
          {submitting ? "Joining..." : `Accept and join ${workspaceName}`}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={acceptForNewUser} className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Create an account for <strong className="text-foreground">{email}</strong> to join.
      </p>

      <div className="space-y-2">
        <Label htmlFor="name">Full name</Label>
        <Input
          id="name"
          type="text"
          autoComplete="name"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          disabled={submitting}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" value={email} disabled readOnly />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={submitting}
          placeholder="At least 8 characters"
        />
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <Button type="submit" loading={submitting} className="w-full">
        {submitting ? "Creating account..." : `Join ${workspaceName}`}
      </Button>
    </form>
  );
}
