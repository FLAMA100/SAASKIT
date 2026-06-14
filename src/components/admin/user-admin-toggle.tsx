"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  userId: string;
  userEmail: string;
  isSuperAdmin: boolean;
  isSelf: boolean;
}

export function UserAdminToggle({ userId, userEmail, isSuperAdmin, isSelf }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    const verb = isSuperAdmin ? "REMOVE super-admin from" : "GRANT super-admin to";
    if (!confirm(`${verb} ${userEmail}? This is platform-level access.`)) return;

    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/super-admin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isSuperAdmin: !isSuperAdmin }),
      });
      if (res.ok) {
        toast.success(`Super-admin ${isSuperAdmin ? "revoked" : "granted"}`);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not update");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-warning/30">
      <CardContent className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-warning">Platform access</h2>
          <p className="text-xs text-muted-foreground">
            Super-admins have read/write access to every workspace, every user, and the platform as
            a whole. Use sparingly.
          </p>
        </div>

        {isSelf ? (
          <p className="text-sm text-muted-foreground italic">
            You can&apos;t change your own super-admin status from here. Have another super-admin do
            it.
          </p>
        ) : (
          <Button
            variant={isSuperAdmin ? "destructive" : "primary"}
            onClick={toggle}
            disabled={busy}
          >
            {busy ? "Saving..." : isSuperAdmin ? "Revoke super-admin" : "Grant super-admin"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
