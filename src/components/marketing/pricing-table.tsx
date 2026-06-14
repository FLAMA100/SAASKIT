"use client";

import { cn, formatCurrency } from "@/lib/utils";
import Link from "next/link";
import { useState } from "react";

interface Plan {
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

export function PricingTable({ plans }: { plans: Plan[] }) {
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");

  return (
    <div className="space-y-10">
      {/* Toggle */}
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

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-5xl mx-auto">
        {plans.map((plan) => {
          const price = interval === "yearly" ? plan.priceYearly : plan.priceMonthly;
          const isFree = Number(price) === 0;
          const isFeatured = plan.slug === "pro";

          return (
            <div
              key={plan.id}
              className={cn(
                "glass-card p-6 flex flex-col space-y-5",
                isFeatured && "border-primary/40 ring-1 ring-primary/20",
              )}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-xl">{plan.name}</h3>
                  {isFeatured && (
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/15 text-primary font-semibold">
                      Popular
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{plan.description}</p>
              </div>

              <div className="space-y-1">
                <p className="text-4xl font-display font-bold">
                  {isFree ? "Free" : formatCurrency(price, plan.currency)}
                  {!isFree && (
                    <span className="text-sm text-muted-foreground font-normal">
                      {interval === "yearly" ? "/yr" : "/mo"}
                    </span>
                  )}
                </p>
                {!isFree && interval === "monthly" && (
                  <p className="text-xs text-muted-foreground">
                    Or {formatCurrency(plan.priceYearly, plan.currency)} billed yearly
                  </p>
                )}
              </div>

              <ul className="space-y-2.5 text-sm flex-1">
                <li className="flex items-start gap-2">
                  <Check />
                  <span className="text-muted-foreground">
                    Up to <strong className="text-foreground">{plan.maxSeats}</strong> team
                    {plan.maxSeats === 1 ? " member" : " members"}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check />
                  <span className="text-muted-foreground">
                    Up to <strong className="text-foreground">{plan.maxApiKeys}</strong> API
                    {plan.maxApiKeys === 1 ? " key" : " keys"}
                  </span>
                </li>
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check />
                    <span className="text-muted-foreground">{feat}</span>
                  </li>
                ))}
              </ul>

              <Link
                href="/register"
                className={cn(
                  "inline-flex h-10 items-center justify-center px-4 rounded-md font-medium text-sm transition-colors",
                  isFeatured
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "border border-border bg-card hover:bg-accent",
                )}
              >
                {isFree ? "Start free" : `Choose ${plan.name}`}
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Check() {
  return (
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
  );
}
