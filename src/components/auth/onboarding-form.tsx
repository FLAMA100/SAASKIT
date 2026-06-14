"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { slugify } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface Props {
  defaultName: string;
}

export function OnboardingForm({ defaultName }: Props) {
  const router = useRouter();
  const initialWorkspaceName = defaultName ? `${defaultName}'s workspace` : "";

  const [name, setName] = useState(initialWorkspaceName);
  const [slug, setSlug] = useState(slugify(initialWorkspaceName));
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-update slug as user types name, unless they've edited it manually.
  useEffect(() => {
    if (!slugManuallyEdited) setSlug(slugify(name));
  }, [name, slugManuallyEdited]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/onboarding/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not create workspace.");
        setSubmitting(false);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Workspace name</Label>
        <Input
          id="name"
          type="text"
          placeholder="Acme Inc."
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={2}
          maxLength={60}
          disabled={submitting}
          autoFocus
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="slug">Workspace URL</Label>
        <div className="flex items-center gap-0 rounded-md border border-input bg-background overflow-hidden focus-within:ring-2 focus-within:ring-ring">
          <span className="px-3 py-2 text-sm text-muted-foreground bg-muted/50 border-r border-border">
            saaskit.app/
          </span>
          <input
            id="slug"
            type="text"
            value={slug}
            onChange={(e) => {
              setSlug(slugify(e.target.value));
              setSlugManuallyEdited(true);
            }}
            required
            minLength={2}
            maxLength={60}
            disabled={submitting}
            pattern="[a-z0-9\-]+"
            className="flex-1 bg-transparent border-0 px-3 py-2 text-sm focus:outline-none disabled:opacity-50"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Lowercase letters, numbers, and dashes only.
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

      <Button type="submit" className="w-full" loading={submitting} disabled={!name || !slug}>
        {submitting ? "Creating workspace..." : "Create workspace"}
      </Button>
    </form>
  );
}
