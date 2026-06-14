import { PricingTable } from "@/components/marketing/pricing-table";
import { db } from "@/lib/db";
import { plans } from "@/lib/db/schema";
import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Simple, transparent pricing for SaaSKit. Pay in your currency, on your gateway.",
};

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const allPlans = await db
    .select()
    .from(plans)
    .where(eq(plans.isActive, true))
    .orderBy(asc(plans.sortOrder));

  return (
    <div className="container mx-auto px-4 py-16">
      <header className="text-center space-y-3 mb-12 max-w-2xl mx-auto">
        <h1 className="text-4xl sm:text-5xl font-display font-bold tracking-tight">
          Pay only for what you use.
        </h1>
        <p className="text-lg text-muted-foreground">
          Start free. Upgrade when you outgrow it. Cancel anytime, no questions asked.
        </p>
      </header>

      <PricingTable
        plans={allPlans.map((p) => ({
          id: p.id,
          slug: p.slug,
          name: p.name,
          description: p.description,
          priceMonthly: p.priceMonthly,
          priceYearly: p.priceYearly,
          currency: p.currency,
          maxSeats: p.maxSeats,
          maxApiKeys: p.maxApiKeys,
          features: p.features,
        }))}
      />

      <section className="max-w-3xl mx-auto mt-20 space-y-8">
        <h2 className="text-2xl font-display font-bold text-center">Frequently asked</h2>
        <div className="space-y-6">
          <FaqItem
            q="Which payment methods do you accept?"
            a="Six gateways: Monetbil and MTN MoMo for Cameroonian mobile money, Campay as a Cameroon aggregator (covers MTN MoMo + Orange Money), CinetPay for francophone Africa, PayPal for global cards, and Lemon Squeezy as merchant-of-record (handles VAT/sales tax for you). The platform owner picks which gateway is active; users see one checkout."
          />
          <FaqItem
            q="Can I switch plans mid-cycle?"
            a="Yes. Upgrades take effect immediately. Downgrades take effect at the end of your current billing period — you keep paid features until then."
          />
          <FaqItem
            q="What happens if I exceed plan limits?"
            a="Limits (seats, API keys) are enforced at creation time, not via overage billing. If you try to add a 4th member on a 3-member plan, you'll get a clear upgrade prompt instead of a surprise charge."
          />
          <FaqItem
            q="Is my data really mine?"
            a="Yes. Every endpoint that returns your data — including audit logs and API keys — is available via the public API. You can export everything any time without filing a ticket."
          />
          <FaqItem
            q="Free tier — what's the catch?"
            a="No catch. The free tier includes 1 workspace, 3 members, 2 API keys, and full access to the dashboard. We just rate-limit API calls more aggressively (60/min instead of 600/min)."
          />
        </div>
      </section>
    </div>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  return (
    <details className="group rounded-lg border border-border bg-card p-4">
      <summary className="cursor-pointer font-medium text-sm flex items-center justify-between gap-3">
        {q}
        <svg
          className="h-4 w-4 text-muted-foreground group-open:rotate-180 transition-transform"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </summary>
      <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{a}</p>
    </details>
  );
}
