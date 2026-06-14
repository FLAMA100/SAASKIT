"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  canEditWorkspace: boolean;
  canDeleteWorkspace: boolean;
  workspace: { name: string; slug: string };
  profile: { name: string; email: string };
}

export function SettingsClient({
  canEditWorkspace,
  canDeleteWorkspace,
  workspace,
  profile,
}: Props) {
  const router = useRouter();
  const [wsName, setWsName] = useState(workspace.name);
  const [profileName, setProfileName] = useState(profile.name);
  const [savingWs, setSavingWs] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  async function saveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setSavingWs(true);
    const res = await fetch("/api/settings/workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: wsName }),
    });
    setSavingWs(false);
    if (res.ok) {
      toast.success("Workspace updated");
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error ?? "Could not update");
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    const res = await fetch("/api/settings/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: profileName }),
    });
    setSavingProfile(false);
    if (res.ok) {
      toast.success("Profile updated");
      router.refresh();
    } else {
      toast.error("Could not update profile");
    }
  }

  async function deleteWorkspace() {
    const confirmation = prompt(
      `Type "${workspace.slug}" to confirm permanent deletion of this workspace:`,
    );
    if (confirmation !== workspace.slug) return;

    const res = await fetch("/api/settings/workspace", { method: "DELETE" });
    if (res.ok) {
      toast.success("Workspace deleted");
      router.push("/onboarding");
      router.refresh();
    } else {
      toast.error("Could not delete workspace");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Workspace</h2>
            <p className="text-xs text-muted-foreground">
              Visible to all members of {workspace.name}.
            </p>
          </div>

          <form onSubmit={saveWorkspace} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="ws-name">Workspace name</Label>
              <Input
                id="ws-name"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                disabled={!canEditWorkspace || savingWs}
                required
                minLength={2}
                maxLength={60}
              />
            </div>

            <div className="space-y-2">
              <Label>URL slug</Label>
              <Input value={workspace.slug} disabled readOnly />
              <p className="text-xs text-muted-foreground">
                The slug is permanent and cannot be changed.
              </p>
            </div>

            {canEditWorkspace && (
              <Button type="submit" loading={savingWs} disabled={wsName === workspace.name}>
                Save changes
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Your profile</h2>
            <p className="text-xs text-muted-foreground">How you appear to teammates.</p>
          </div>

          <form onSubmit={saveProfile} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="pf-email">Email</Label>
              <Input id="pf-email" value={profile.email} disabled readOnly />
            </div>

            <div className="space-y-2">
              <Label htmlFor="pf-name">Display name</Label>
              <Input
                id="pf-name"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                disabled={savingProfile}
                required
                minLength={2}
                maxLength={60}
              />
            </div>

            <Button type="submit" loading={savingProfile} disabled={profileName === profile.name}>
              Save changes
            </Button>
          </form>
        </CardContent>
      </Card>

      {canDeleteWorkspace && (
        <Card className="border-destructive/30">
          <CardContent className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-destructive">Danger zone</h2>
              <p className="text-xs text-muted-foreground">
                Deleting this workspace will permanently remove all members, API keys,
                subscriptions, and audit logs. This cannot be undone.
              </p>
            </div>
            <Button variant="destructive" onClick={deleteWorkspace}>
              Delete workspace permanently
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
