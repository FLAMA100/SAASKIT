import { RegisterForm } from "@/components/auth/register-form";
import { features } from "@/env";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-display font-bold tracking-tight">Create your account</h1>
        <p className="text-sm text-muted-foreground">
          Start building your SaaS in minutes — no credit card required.
        </p>
      </div>

      <div className="glass-card p-6">
        <RegisterForm googleEnabled={features.googleOAuth} githubEnabled={features.githubOAuth} />
      </div>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>

      <p className="text-center text-xs text-muted-foreground">
        By creating an account you agree to our terms and privacy policy.
      </p>
    </div>
  );
}
