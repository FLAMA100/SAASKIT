import Link from "next/link";

export function MarketingNav() {
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-border/40 bg-background/70 backdrop-blur-md">
      <div className="container mx-auto h-full px-4 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 group">
          <span
            className="h-7 w-7 rounded-md bg-gradient-to-br from-brand-400 to-brand-700 flex items-center justify-center text-white text-sm font-bold"
            aria-hidden="true"
          >
            S
          </span>
          <span className="font-display font-bold text-base tracking-tight">SaaSKit</span>
        </Link>

        <nav className="hidden sm:flex items-center gap-1 text-sm">
          <NavLink href="/pricing">Pricing</NavLink>
          <NavLink href="/docs">Docs</NavLink>
          <NavLink href="/about">About</NavLink>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="hidden sm:inline-flex h-9 items-center px-3 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="inline-flex h-9 items-center px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
          >
            Get started
          </Link>
        </div>
      </div>
    </header>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="px-3 py-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
    >
      {children}
    </Link>
  );
}
