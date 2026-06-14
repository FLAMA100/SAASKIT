import { LoginForm } from "@/components/auth/login-form";
import { features } from "@/env";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-display font-bold tracking-tight">Welcome back</h1>
        <p className="text-sm text-muted-foreground">Sign in to your SaaSKit account.</p>
      </div>

      <div className="glass-card p-6">
        <Suspense fallback={<div className="h-64" />}>
          <LoginForm googleEnabled={features.googleOAuth} githubEnabled={features.githubOAuth} />
        </Suspense>
      </div>

      <p className="text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          Create one
        </Link>
      </p>
    </div>
  );
}
