import { ApiDocs } from "@/components/marketing/api-docs";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "API Docs",
  description: "Interactive REST API documentation rendered from the OpenAPI 3.1 spec.",
};

export default function DocsPage() {
  return (
    <div className="container mx-auto px-4 py-12 max-w-6xl">
      <header className="space-y-3 mb-8">
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">
          API Documentation
        </h1>
        <p className="text-muted-foreground">
          Programmatic access to your workspace. Authenticate with an API key from the{" "}
          <Link href="/dashboard/api-keys" className="text-primary hover:underline">
            dashboard
          </Link>
          .
        </p>
      </header>

      <section className="space-y-4 mb-10">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <QuickFact title="Base URL" value="/api/v1" />
          <QuickFact title="Auth" value="Bearer token or X-API-Key" />
          <QuickFact title="Rate limit" value="60/min per key" />
        </div>

        <details className="rounded-lg border border-border bg-card p-4 group">
          <summary className="cursor-pointer font-medium text-sm">Quick start (curl)</summary>
          <pre className="mt-3 overflow-x-auto rounded-md bg-muted/50 p-3 text-xs font-mono">
            {`# Get your identity context
curl https://your-domain.com/api/v1/me \\
  -H "Authorization: Bearer sk_live_xxxxx"

# List members
curl https://your-domain.com/api/v1/members \\
  -H "X-API-Key: sk_live_xxxxx"

# Get active subscription
curl https://your-domain.com/api/v1/subscription \\
  -H "Authorization: Bearer sk_live_xxxxx"`}
          </pre>
        </details>
      </section>

      <ApiDocs />

      <p className="text-xs text-muted-foreground text-center mt-8">
        Spec source:{" "}
        <Link href="/api/v1/openapi.json" className="text-primary hover:underline">
          /api/v1/openapi.json
        </Link>
        {" — "}Generate clients with <code className="font-mono">openapi-generator-cli</code> in any
        language.
      </p>
    </div>
  );
}

function QuickFact({ title, value }: { title: string; value: string }) {
  return (
    <div className="glass-card p-4 space-y-1">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </p>
      <p className="text-sm font-mono">{value}</p>
    </div>
  );
}
