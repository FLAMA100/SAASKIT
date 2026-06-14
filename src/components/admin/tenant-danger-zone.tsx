"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
}

export function TenantDangerZone({ tenantId, tenantSlug, tenantName }: Props) {
  const router = useRouter();
  const [confirmSlug, setConfirmSlug] = useState("");
  const [busy, setBusy] = useState(false);

  async function deleteTenant() {
    if (confirmSlug !== tenantSlug) {
      toast.error("The slug you typed doesn't match.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/tenants/${tenantId}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(`${tenantName} deleted`);
        router.push("/admin/tenants");
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not delete tenant");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-destructive/30">
      <CardContent className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-destructive">Danger zone</h2>
          <p className="text-xs text-muted-foreground">
            Deleting this tenant cascades to members, invitations, API keys, subscriptions,
            invoices, and audit logs. There is no recovery.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirm-slug" className="text-xs">
            Type <code className="font-mono">{tenantSlug}</code> to confirm:
          </Label>
          <Input
            id="confirm-slug"
            value={confirmSlug}
            onChange={(e) => setConfirmSlug(e.target.value)}
            placeholder={tenantSlug}
            disabled={busy}
          />
        </div>

        <Button
          variant="destructive"
          onClick={deleteTenant}
          disabled={busy || confirmSlug !== tenantSlug}
        >
          {busy ? "Deleting..." : "Delete tenant permanently"}
        </Button>
      </CardContent>
    </Card>
  );
}
