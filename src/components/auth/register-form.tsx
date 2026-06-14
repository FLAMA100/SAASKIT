"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  googleEnabled: boolean;
  githubEnabled: boolean;
}

export function RegisterForm({ googleEnabled, githubEnabled }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const result = await authClient.signUp.email({
      name,
      email,
      password,
      callbackURL: "/onboarding",
    });

    if (result.error) {
      setError(result.error.message ?? "Could not create account.");
      setSubmitting(false);
      return;
    }

    // Better Auth sends verification email & signs the user in.
    // Show a success state — middleware/layout will route them to /verify-email or /onboarding.
    setSuccess(true);
    setTimeout(() => {
      router.push("/verify-email");
      router.refresh();
    }, 1200);
  }

  async function handleOAuth(provider: "google" | "github") {
    setSubmitting(true);
    setError(null);
    await authClient.signIn.social({ provider, callbackURL: "/onboarding" });
  }

  if (success) {
    return (
      <output className="block text-center space-y-3 py-6">
        <div className="mx-auto h-10 w-10 rounded-full bg-success/15 flex items-center justify-center">
          <svg
            className="h-5 w-5 text-success"
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
              clipRule="evenodd"
            />
          </svg>
        </div>
        <p className="text-sm font-medium">Account created — check your email!</p>
        <p className="text-xs text-muted-foreground">Redirecting...</p>
      </output>
    );
  }

  const oauthAvailable = googleEnabled || githubEnabled;

  return (
    <div className="space-y-5">
      {oauthAvailable && (
        <div className="space-y-2">
          {googleEnabled && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={submitting}
              onClick={() => handleOAuth("google")}
            >
              Continue with Google
            </Button>
          )}
          {githubEnabled && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={submitting}
              onClick={() => handleOAuth("github")}
            >
              Continue with GitHub
            </Button>
          )}
          <div className="flex items-center gap-3 my-2">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs uppercase tracking-wider text-muted-foreground">or</span>
            <span className="h-px flex-1 bg-border" />
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input
            id="name"
            type="text"
            autoComplete="name"
            placeholder="Ndi Atia"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            disabled={submitting}
          />
        </div>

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

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            disabled={submitting}
          />
          <p className="text-xs text-muted-foreground">
            Use at least 8 characters with a mix of letters and numbers.
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <Button type="submit" className="w-full" loading={submitting}>
          {submitting ? "Creating account..." : "Create account"}
        </Button>
      </form>
    </div>
  );
}
