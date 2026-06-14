"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { cn, formatCurrency } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface PlanCard {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  priceMonthly: string;
  priceYearly: string;
  currency: string;
  maxSeats: number;
  maxApiKeys: number;
  features: string[];
}

interface CurrentSub {
  interval: "monthly" | "yearly";
  gateway: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}

interface InvoiceRow {
  id: string;
  amount: string;
  currency: string;
  status: string;
  paidAt: string | null;
  createdAt: string;
  gateway: string;
}

interface Props {
  canManage: boolean;
  plans: PlanCard[];
  currentPlanSlug: string;
  currentSubscription: CurrentSub | null;
  invoices: InvoiceRow[];
  returnStatus: string | null;
}

export function BillingClient({
  canManage,
  plans,
  currentPlanSlug,
  currentSubscription,
  invoices,
  returnStatus,
}: Props) {
  const router = useRouter();
  const [interval, setInterval] = useState<"monthly" | "yearly">(
    currentSubscription?.interval ?? "monthly",
  );
  const [busy, setBusy] = useState(false);

  // Show a toast based on the gateway return status, then clear the URL.
  useEffect(() => {
    if (!returnStatus) return;
    if (returnStatus === "success") {
      toast.success("Payment received — your subscription is being activated.");
    } else if (returnStatus === "cancel") {
      toast("Checkout cancelled — no charge was made.", "info");
    }
    // Clean URL so refreshing doesn't re-toast.
    router.replace("/dashboard/billing");
  }, [returnStatus, router]);

  async function checkout(planSlug: string) {
    if (!canManage) {
      toast.error("Only owners can manage billing.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planSlug, interval }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not start checkout.");
        return;
      }
      window.location.href = data.checkoutUrl;
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!confirm("Cancel subscription? You'll keep access until the end of the billing period."))
      return;
    setBusy(true);
    try {
      const res = await fetch("/api/billing/cancel", { method: "POST" });
      if (res.ok) {
        toast.success("Subscription cancelled");
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not cancel");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Interval toggle */}
      <div className="flex items-center justify-center gap-2 p-1 rounded-lg bg-muted/30 w-fit mx-auto">
        <button
          type="button"
          onClick={() => setInterval("monthly")}
          className={cn(
            "px-4 py-1.5 rounded-md text-sm font-medium transition-colors",
            interval === "monthly"
              ? "bg-background shadow-sm text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Monthly
        </button>
        <button
          type="button"
          onClick={() => setInterval("yearly")}
          className={cn(
            "px-4 py-1.5 rounded-md text-sm font-medium transition-colors",
            interval === "yearly"
              ? "bg-background shadow-sm text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Yearly <span className="text-success ml-1">−20%</span>
        </button>
      </div>

      {/* Plan cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plans.map((plan) => {
          const isCurrent = plan.slug === currentPlanSlug;
          const price = interval === "yearly" ? plan.priceYearly : plan.priceMonthly;
          const free = Number(price) === 0;

          return (
            <Card
              key={plan.id}
              className={cn(
                "flex flex-col",
                plan.slug === "pro" && "border-primary/40",
                isCurrent && "ring-2 ring-primary/30",
              )}
            >
              <CardContent className="space-y-4 flex-1 flex flex-col">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-lg">{plan.name}</h3>
                    {plan.slug === "pro" && <Badge variant="default">Popular</Badge>}
                    {isCurrent && <Badge variant="success">Current</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{plan.description}</p>
                </div>

                <div className="space-y-1">
                  <p className="text-3xl font-display font-bold">
                    {free ? "Free" : formatCurrency(price, plan.currency)}
                    {!free && (
                      <span className="text-sm text-muted-foreground font-normal">
                        {interval === "yearly" ? "/yr" : "/mo"}
                      </span>
                    )}
                  </p>
                </div>

                <ul className="space-y-2 text-sm flex-1">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <svg
                        className="h-4 w-4 text-success flex-shrink-0 mt-0.5"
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
                      <span className="text-muted-foreground">{feat}</span>
                    </li>
                  ))}
                </ul>

                {canManage &&
                  (isCurrent ? (
                    plan.slug !== "free" && currentSubscription ? (
                      <Button
                        variant="outline"
                        onClick={cancel}
                        disabled={busy || currentSubscription.cancelAtPeriodEnd}
                        className="w-full"
                      >
                        {currentSubscription.cancelAtPeriodEnd ? "Cancelling…" : "Cancel"}
                      </Button>
                    ) : (
                      <Button variant="ghost" disabled className="w-full">
                        Current plan
                      </Button>
                    )
                  ) : (
                    <Button
                      onClick={() => checkout(plan.slug)}
                      disabled={busy || free}
                      className="w-full"
                    >
                      {free ? "Free" : `Upgrade to ${plan.name}`}
                    </Button>
                  ))}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Invoices */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          Invoice history
        </h2>
        <Card>
          <CardContent className="p-0">
            {invoices.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No invoices yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {invoices.map((inv) => (
                  <li key={inv.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {formatCurrency(inv.amount, inv.currency)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(inv.createdAt).toLocaleDateString()} · {inv.gateway}
                      </p>
                    </div>
                    <Badge
                      variant={
                        inv.status === "paid"
                          ? "success"
                          : inv.status === "failed"
                            ? "destructive"
                            : "muted"
                      }
                    >
                      {inv.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
