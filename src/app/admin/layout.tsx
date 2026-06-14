import { Topbar } from "@/components/admin/admin-topbar";
import { ToastViewport } from "@/components/ui/toast";
import { requireSuperAdmin } from "@/lib/auth/server";
import Link from "next/link";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireSuperAdmin();

  return (
    <div className="min-h-screen flex bg-background">
      <aside className="hidden lg:flex flex-col w-60 h-screen sticky top-0 border-r border-warning/30 bg-warning/5 backdrop-blur-md">
        <div className="px-5 py-4 border-b border-warning/30 space-y-1">
          <p className="text-[10px] font-semibold text-warning uppercase tracking-widest">
            Platform Admin
          </p>
          <p className="text-xs text-muted-foreground">God-mode access. Audit-logged.</p>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Admin navigation">
          <NavLink href="/admin" label="Overview" />
          <NavLink href="/admin/tenants" label="Tenants" />
          <NavLink href="/admin/users" label="Users" />
          <NavLink href="/admin/audit" label="Audit Log" />
        </nav>
        <div className="px-3 py-3 border-t border-warning/30">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            ← Back to dashboard
          </Link>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar user={{ id: user.id, name: user.name, email: user.email, image: user.image }} />
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 overflow-x-hidden">{children}</main>
      </div>
      <ToastViewport />
    </div>
  );
}

function NavLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
    >
      {label}
    </Link>
  );
}
