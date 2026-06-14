import Link from "next/link";

export function MarketingFooter() {
  return (
    <footer className="border-t border-border/40 mt-16">
      <div className="container mx-auto px-4 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <span
            className="h-5 w-5 rounded bg-gradient-to-br from-brand-400 to-brand-700 flex items-center justify-center text-white text-[10px] font-bold"
            aria-hidden="true"
          >
            S
          </span>
          <span>© {new Date().getFullYear()} SaaSKit. Built for ICT University Yaoundé.</span>
        </div>
        <nav className="flex items-center gap-4">
          <Link href="/pricing" className="hover:text-foreground transition-colors">
            Pricing
          </Link>
          <Link href="/docs" className="hover:text-foreground transition-colors">
            Docs
          </Link>
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>
          <Link href="/api/v1/openapi.json" className="hover:text-foreground transition-colors">
            API spec
          </Link>
        </nav>
      </div>
    </footer>
  );
}
