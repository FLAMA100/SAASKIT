import { OnboardingForm } from "@/components/auth/onboarding-form";
import { getCurrentUser } from "@/lib/auth/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Set up your workspace" };

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?redirect=/onboarding");

  // Already has a tenant? Skip onboarding.
  if (user.activeTenant) redirect("/dashboard");

  return (
    <div className="min-h-screen flex flex-col">
      <div aria-hidden="true" className="fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 -right-40 h-[500px] w-[500px] rounded-full bg-brand-500/10 blur-3xl" />
      </div>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-lg space-y-6 animate-fade-up">
          <div className="space-y-2 text-center">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Step 1 of 1
            </p>
            <h1 className="text-3xl font-display font-bold tracking-tight">
              Create your workspace
            </h1>
            <p className="text-muted-foreground">
              A workspace is your organisation&apos;s home. Invite teammates, manage billing, and
              use the API.
            </p>
          </div>

          <div className="glass-card p-6">
            <OnboardingForm defaultName={user.name ?? ""} />
          </div>

          <p className="text-center text-xs text-muted-foreground">
            You can invite teammates after you create the workspace.
          </p>
        </div>
      </main>
    </div>
  );
}
