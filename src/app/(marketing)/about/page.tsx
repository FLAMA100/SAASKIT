import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About",
  description: "Why SaaSKit exists, who built it, and what it's trying to prove.",
};

export default function AboutPage() {
  return (
    <div className="container mx-auto px-4 py-16 max-w-3xl prose-content">
      <header className="space-y-3 mb-12">
        <h1 className="text-4xl sm:text-5xl font-display font-bold tracking-tight">About</h1>
        <p className="text-lg text-muted-foreground">
          Why this exists, and what it&apos;s trying to prove.
        </p>
      </header>

      <article className="space-y-8 text-base leading-relaxed">
        <section className="space-y-3">
          <h2 className="text-2xl font-display font-bold tracking-tight">The problem</h2>
          <p className="text-muted-foreground">
            African startups don&apos;t use Stripe. Stripe doesn&apos;t support most African markets
            — and even where it does, customers don&apos;t have international cards. They have
            mobile money. The dominant SaaS starter kits (Vercel&apos;s
            <code className="text-foreground font-mono text-sm"> nextjs-subscription-payments</code>
            , BoxyHQ&apos;s SaaS Starter Kit, Bullet Train) all assume a Stripe-shaped world.
            African developers have to rip out the billing layer and rebuild it — for Monetbil, for
            MTN MoMo, for CinetPay — every single time.
          </p>
          <p className="text-muted-foreground">That&apos;s the gap this project closes.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-2xl font-display font-bold tracking-tight">The approach</h2>
          <p className="text-muted-foreground">
            One <code className="text-foreground font-mono text-sm">BillingProvider</code>{" "}
            interface. Six implementations. The dashboard, webhooks, and subscription lifecycle
            don&apos;t care which gateway is active — they call the interface, and the right
            provider handles the call. Adding a seventh gateway is a 200-line file, not a refactor.
          </p>
          <p className="text-muted-foreground">
            That&apos;s the Strategy pattern. Combined with Open/Closed (no edits to existing code)
            and Dependency Inversion (the app depends on the interface, not the gateway), it&apos;s
            the textbook Object-Oriented Design example I needed to demonstrate for my final-year
            project.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-2xl font-display font-bold tracking-tight">
            What it&apos;s built on
          </h2>
          <p className="text-muted-foreground">
            Next.js 15 App Router with React Server Components. PostgreSQL with Drizzle ORM
            (snake_case schema, TypeScript-first). Better Auth for authentication (chosen over
            NextAuth v5 for its stability and explicit 1.0 release). Tailwind 3 with a custom design
            system. Biome for linting. Vitest for unit tests, Playwright for end-to-end. pnpm.
            Everything runs locally with one{" "}
            <code className="text-foreground font-mono text-sm">docker compose up</code>.
          </p>
          <p className="text-muted-foreground">
            Production hardening: 51-test RBAC matrix; idempotent webhook handler keyed on{" "}
            <code className="text-foreground font-mono text-sm">(gateway, event_id)</code>; audit
            log on every mutation; SHA-256 API keys with timing-safe comparison; rate limiting via
            Upstash with graceful degradation when Redis is unavailable. 146 unit tests passing.
            Strict TypeScript with{" "}
            <code className="text-foreground font-mono text-sm">noUncheckedIndexedAccess</code>.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-2xl font-display font-bold tracking-tight">The author</h2>
          <p className="text-muted-foreground">
            <strong className="text-foreground">Ndi Che Atia</strong> — final-year Software
            Engineering student at ICT University Yaoundé, Cameroon. Internship at NFC Bank&apos;s
            IT department (Alfresco containerization with Docker). Operating a Wyoming LLC for the
            app monetization side of the work. GitHub:{" "}
            <a
              href="https://github.com/FLAMA100"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              @FLAMA100
            </a>
            .
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-2xl font-display font-bold tracking-tight">
            Defended academic title
          </h2>
          <blockquote className="border-l-2 border-primary/40 pl-4 italic text-muted-foreground">
            Design and Implementation of a Multi-Tenant SaaS Platform with Integrated African
            Payment Gateways using Modern Web Technologies.
          </blockquote>
        </section>

        <section className="pt-4 border-t border-border">
          <Link href="/register" className="text-primary hover:underline font-medium">
            Try it for yourself →
          </Link>
        </section>
      </article>
    </div>
  );
}
