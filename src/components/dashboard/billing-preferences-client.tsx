"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

type Mode = "local_only" | "global_card_only" | "hybrid";
type Gateway = "monetbil" | "mtn_momo" | "cinetpay" | "campay" | "paypal" | "lemon_squeezy";

interface AvailabilityRow {
  gateway: Gateway;
  configured: boolean;
  allowed: boolean;
  preferred: boolean;
  offerable: boolean;
}

interface Props {
  canManage: boolean;
  initialMode: Mode;
  initialPreferred: Gateway[];
  availability: AvailabilityRow[];
}

const MODE_OPTIONS: Array<{ value: Mode; label: string; description: string }> = [
  {
    value: "local_only",
    label: "Local payments only",
    description: "Mobile money via Monetbil, MTN MoMo, CinetPay, Campay.",
  },
  {
    value: "global_card_only",
    label: "Global cards only",
    description: "International cards via PayPal or Lemon Squeezy.",
  },
  {
    value: "hybrid",
    label: "Hybrid (recommended)",
    description: "Both buckets — customers pick at checkout.",
  },
];

const LOCAL: ReadonlySet<Gateway> = new Set(["monetbil", "mtn_momo", "cinetpay", "campay"]);

const GATEWAY_LABELS: Record<Gateway, string> = {
  monetbil: "Monetbil",
  mtn_momo: "MTN MoMo",
  cinetpay: "CinetPay",
  campay: "Campay",
  paypal: "PayPal",
  lemon_squeezy: "Lemon Squeezy",
};

const GATEWAY_REGIONS: Record<Gateway, string> = {
  monetbil: "Cameroon",
  mtn_momo: "Pan-African",
  cinetpay: "Francophone Africa",
  campay: "Cameroon",
  paypal: "Global",
  lemon_squeezy: "Global",
};

export function BillingPreferencesClient({
  canManage,
  initialMode,
  initialPreferred,
  availability,
}: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [preferred, setPreferred] = useState<Set<Gateway>>(new Set(initialPreferred));
  const [busy, setBusy] = useState(false);

  // Which gateways fit the *currently-selected* mode (not the saved mode).
  // This drives the checklist below — switching mode reshuffles which
  // gateways are toggleable.
  const allowedForMode = useMemo(() => {
    return availability
      .filter((row) => {
        const isLocal = LOCAL.has(row.gateway);
        if (mode === "local_only") return isLocal;
        if (mode === "global_card_only") return !isLocal;
        return true;
      })
      .sort((a, b) => Number(b.configured) - Number(a.configured));
  }, [mode, availability]);

  // Dirty check — disable save until something changed.
  const isDirty = useMemo(() => {
    if (mode !== initialMode) return true;
    const initialSet = new Set(initialPreferred);
    if (preferred.size !== initialSet.size) return true;
    for (const g of preferred) if (!initialSet.has(g)) return true;
    return false;
  }, [mode, preferred, initialMode, initialPreferred]);

  function togglePreferred(gw: Gateway) {
    setPreferred((prev) => {
      const next = new Set(prev);
      if (next.has(gw)) next.delete(gw);
      else next.add(gw);
      return next;
    });
  }

  function handleModeChange(next: Mode) {
    setMode(next);
    // When switching modes, drop preferred gateways that no longer fit.
    setPreferred((prev) => {
      const next2 = new Set<Gateway>();
      for (const g of prev) {
        const isLocal = LOCAL.has(g);
        if (next === "hybrid") next2.add(g);
        else if (next === "local_only" && isLocal) next2.add(g);
        else if (next === "global_card_only" && !isLocal) next2.add(g);
      }
      return next2;
    });
  }

  async function save() {
    if (!canManage) {
      toast.error("Only owners and admins can change billing settings.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/billing/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          preferred_gateways: Array.from(preferred),
        }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: { message?: string } | string;
        };
        const msg =
          typeof data.error === "string"
            ? data.error
            : (data.error?.message ?? "Failed to save settings.");
        toast.error(msg);
        return;
      }

      toast.success("Billing settings updated.");
      router.refresh();
    } catch {
      toast.error("Network error. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold tracking-tight">Payment methods</h2>
          <p className="text-sm text-muted-foreground">
            Choose which payment gateways your tenant will offer to end-users. Credentials are
            configured at the deployment level — this controls which of the configured gateways are
            exposed.
          </p>
        </div>

        {/* Mode selector */}
        <fieldset className="space-y-3" disabled={!canManage || busy}>
          <legend className="text-sm font-medium">Mode</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {MODE_OPTIONS.map((option) => (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer flex-col gap-1 rounded-lg border p-4 text-left transition-colors",
                  mode === option.value
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border hover:border-foreground/30",
                  (!canManage || busy) && "cursor-not-allowed opacity-60",
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium text-sm">{option.label}</span>
                  <input
                    type="radio"
                    name="billing-mode"
                    value={option.value}
                    checked={mode === option.value}
                    onChange={() => handleModeChange(option.value)}
                    className="mt-1 h-3.5 w-3.5 accent-primary"
                  />
                </span>
                <span className="text-xs leading-snug text-muted-foreground">
                  {option.description}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Preferred gateways within the chosen mode */}
        <fieldset className="space-y-3" disabled={!canManage || busy}>
          <legend className="text-sm font-medium">
            Preferred gateways{" "}
            <span className="font-normal text-muted-foreground">
              (in order — first match wins at checkout)
            </span>
          </legend>

          <ul className="space-y-2">
            {allowedForMode.map((row) => {
              const checked = preferred.has(row.gateway);
              return (
                <li
                  key={row.gateway}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-md border border-border bg-card/50 px-4 py-3 transition-colors",
                    !row.configured && "opacity-60",
                  )}
                >
                  <label className="flex flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePreferred(row.gateway)}
                      disabled={!row.configured || !canManage || busy}
                      className="h-4 w-4 accent-primary"
                    />
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">{GATEWAY_LABELS[row.gateway]}</span>
                      <span className="text-xs text-muted-foreground">
                        {GATEWAY_REGIONS[row.gateway]}
                      </span>
                    </div>
                  </label>
                  {row.configured ? (
                    <Badge variant="success">configured</Badge>
                  ) : (
                    <Badge variant="muted">no credentials</Badge>
                  )}
                </li>
              );
            })}
          </ul>

          {preferred.size === 0 && (
            <p className="text-xs text-muted-foreground italic">
              No preferred gateways set — the first configured-and-offerable gateway under your mode
              will be used as fallback at checkout.
            </p>
          )}
        </fieldset>

        <div className="flex items-center gap-3 border-t border-border pt-4">
          <Button onClick={save} disabled={!canManage || busy || !isDirty}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
          {!canManage && (
            <p className="text-xs text-muted-foreground">
              Only owners and admins can change these settings.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
