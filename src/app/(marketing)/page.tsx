import { db } from "@/lib/db";
import { plans } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/utils";
import { asc, eq } from "drizzle-orm";
import Link from "next/link";

export const dynamic = "force-dynamic";

const GATEWAYS = [
  {
    name: "Monetbil",
    region: "Cameroon · XAF",
    description: "Mobile money aggregator covering MTN, Orange, and Camtel.",
  },
  {
    name: "MTN MoMo",
    region: "Pan-African · XAF, GHS, UGX",
    description: "Direct integration with MTN's Collections API across 6 markets.",
  },
  {
    name: "CinetPay",
    region: "Francophone Africa · 10 countries",
    description: "Cards, mobile money, and bank transfers across West/Central Africa.",
  },
  {
    name: "PayPal",
    region: "Global · 200+ countries",
    description: "True recurring subscriptions via PayPal's Subscriptions API.",
  },
  {
    name: "Lemon Squeezy",
    region: "Global · merchant-of-record",
    description: "VAT-handled credit card billing for global SaaS sales.",
  },
];

const FEATURES = [
  {
    title: "Multi-tenant from day one",
    body: "Tenant-scoped data, per-workspace API keys, and a tenant switcher built into the dashboard. No add-ons, no migrations later.",
  },
  {
    title: "Real RBAC, not strings",
    body: "Owner / admin / member / viewer with explicit permissions enforced server-side. 51 unit tests cover the matrix.",
  },
  {
    title: "Idempotent webhooks",
    body: "Every gateway event is keyed by (gateway, event_id). Retries replay safely; duplicate handling is impossible to forget.",
  },
  {
    title: "Audit log on every mutation",
    body: "Every action — invite, role change, key issue, plan change — written to the audit table with actor, IP, and timestamp.",
  },
  {
    title: "Public REST API",
    body: "API-key authenticated /v1 endpoints with OpenAPI 3.1 spec, rate limiting, and CORS. Generate clients in any language.",
  },
  {
    title: "African payment-first",
    body: "Six gateways covering Cameroon, francophone Africa, and global markets. Switch with one env var.",
  },
];

export default async function LandingPage() {
  const allPlans = await db
    .select()
    .from(plans)
    .where(eq(plans.isActive, true))
    .orderBy(asc(plans.sortOrder));

  return (
    <>
      {/* Hero */}
      <section className="container mx-auto px-4 pt-16 pb-24 lg:pt-24 lg:pb-32">
        <div className="max-w-3xl mx-auto text-center space-y-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
            <span
              className="h-1.5 w-1.5 rounded-full bg-success animate-pulse"
              aria-hidden="true"
            />
            Final-year project · ICT University Yaoundé
          </span>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-display font-bold tracking-tight leading-tight">
            The SaaS starter that <span className="gradient-text">speaks African payments.</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Multi-tenant, RBAC-secured, audit-logged, with six payment gateways covering Cameroonian
            mobile money to global card networks. Production-grade defaults, zero-config local dev.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Link
              href="/register"
              className="inline-flex h-11 items-center justify-center px-6 rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
            >
              Get started — it&apos;s free
            </Link>
            <Link
              href="/pricing"
              className="inline-flex h-11 items-center justify-center px-6 rounded-md border border-border bg-card font-medium hover:bg-accent transition-colors"
            >
              See pricing
            </Link>
          </div>
          <p className="text-xs text-muted-foreground pt-2">
            No credit card required · Free tier includes 1 workspace, 3 members, 2 API keys
          </p>
        </div>
      </section>

      {/* Gateways */}
      <section className="container mx-auto px-4 py-16 border-t border-border/40">
        <div className="text-center space-y-2 mb-10">
          <h2 className="text-3xl font-display font-bold tracking-tight">
            Six payment gateways. One interface.
          </h2>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            Designed in Cameroon. Tested across the continent. Swap providers with a single
            environment variable — checkout flow, webhook handling, and subscription lifecycle stay
            identical.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl mx-auto">
          {GATEWAYS.map((g) => (
            <div key={g.name} className="glass-card p-5 space-y-1.5">
              <h3 className="font-semibold text-base">{g.name}</h3>
              <p className="text-xs text-muted-foreground font-mono">{g.region}</p>
              <p className="text-sm text-muted-foreground pt-1">{g.description}</p>
            </div>
          ))}
          <div className="glass-card p-5 space-y-1.5 border-dashed border-2">
            <h3 className="font-semibold text-base text-muted-foreground">+ your gateway</h3>
            <p className="text-xs text-muted-foreground font-mono">Implement BillingProvider</p>
            <p className="text-sm text-muted-foreground pt-1">
              Five methods. One interface. The router and webhook handler do the rest.
            </p>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="container mx-auto px-4 py-16 border-t border-border/40">
        <div className="text-center space-y-2 mb-10">
          <h2 className="text-3xl font-display font-bold tracking-tight">
            Built like production software.
          </h2>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            The features you&apos;d normally bolt on after launch — already wired in.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl mx-auto">
          {FEATURES.map((f) => (
            <div key={f.title} className="space-y-2">
              <h3 className="font-semibold text-sm">{f.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing summary */}
      {allPlans.length > 0 && (
        <section className="container mx-auto px-4 py-16 border-t border-border/40">
          <div className="text-center space-y-2 mb-10">
            <h2 className="text-3xl font-display font-bold tracking-tight">
              Simple, transparent pricing.
            </h2>
            <p className="text-muted-foreground">Pay in your currency, on your gateway.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl mx-auto">
            {allPlans.map((plan) => (
              <div
                key={plan.id}
                className={`glass-card p-6 space-y-3 ${plan.slug === "pro" ? "border-primary/40" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-lg">{plan.name}</h3>
                  {plan.slug === "pro" && (
                    <span className="text-[10px] uppercase tracking-wider text-primary font-semibold">
                      Popular
                    </span>
                  )}
                </div>
                <p className="text-3xl font-display font-bold">
                  {Number(plan.priceMonthly) === 0
                    ? "Free"
                    : formatCurrency(plan.priceMonthly, plan.currency)}
                  {Number(plan.priceMonthly) > 0 && (
                    <span className="text-sm text-muted-foreground font-normal">/mo</span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">{plan.description}</p>
              </div>
            ))}
          </div>
          <div className="text-center mt-8">
            <Link href="/pricing" className="text-sm text-primary hover:underline font-medium">
              Compare all features →
            </Link>
          </div>
        </section>
      )}

      {/* Final CTA */}
      <section className="container mx-auto px-4 py-20 border-t border-border/40">
        <div className="max-w-2xl mx-auto text-center space-y-6">
          <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">
            Ready to ship?
          </h2>
          <p className="text-muted-foreground text-lg">
            Three-second sign-up. Sixty-second time-to-first-API-call.
          </p>
          <Link
            href="/register"
            className="inline-flex h-11 items-center justify-center px-8 rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
          >
            Create your workspace
          </Link>
        </div>
      </section>
    </>
  );
}
