"use client";

import type { MemberRole, Tenant } from "@/lib/db/schema";
import { ROLE_LABELS } from "@/lib/rbac";
import { cn, getInitials } from "@/lib/utils";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface SidebarProps {
  activeTenant: { id: string; name: string; slug: string };
  activeRole: MemberRole;
  memberships: Array<{ tenant: Tenant; role: MemberRole }>;
  isSuperAdmin: boolean;
  /** Mobile drawer state — owned by the parent layout. */
  isOpen?: boolean;
  onClose?: () => void;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: "home" },
  { href: "/dashboard/members", label: "Members", icon: "users" },
  { href: "/dashboard/api-keys", label: "API Keys", icon: "key" },
  { href: "/dashboard/billing", label: "Billing", icon: "card" },
  { href: "/dashboard/audit-logs", label: "Audit Log", icon: "shield" },
  { href: "/dashboard/settings", label: "Settings", icon: "cog" },
] as const;

export function Sidebar({
  activeTenant,
  activeRole,
  memberships,
  isSuperAdmin,
  isOpen = false,
  onClose,
}: SidebarProps) {
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  // Focus trap + Escape-to-close on the drawer (a11y).
  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    document.body.style.overflow = "hidden";

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose?.();
        return;
      }
      if (e.key !== "Tab") return;
      const drawer = drawerRef.current;
      if (!drawer) return;
      const focusables = drawer.querySelectorAll<HTMLElement>(
        'button, a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      previouslyFocused?.focus?.();
    };
  }, [isOpen, onClose]);

  const content = (
    <>
      <TenantSwitcher
        activeTenant={activeTenant}
        activeRole={activeRole}
        memberships={memberships}
      />

      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <NavIcon name={item.icon} active={active} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {isSuperAdmin && (
        <div className="px-3 py-2 border-t border-border">
          <Link
            href="/admin"
            onClick={onClose}
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          >
            <NavIcon name="shield" active={false} />
            Platform admin
          </Link>
        </div>
      )}

      <div className="px-6 py-3 border-t border-border text-xs text-muted-foreground">
        <span className="font-medium gradient-text">SaaSKit</span>
        <span className="block text-muted-foreground/70 mt-0.5">v0.1.0</span>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside
        className="hidden lg:flex flex-col w-60 h-screen sticky top-0 border-r border-border bg-card/30 backdrop-blur-md"
        aria-label="Sidebar"
      >
        {content}
      </aside>

      {/* Mobile drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <button
            type="button"
            className="absolute inset-0 bg-background/80 backdrop-blur-sm animate-fade-in"
            aria-label="Close menu"
            onClick={onClose}
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Sidebar menu"
            className="relative flex flex-col w-72 h-full bg-card border-r border-border animate-fade-in"
          >
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="absolute top-4 right-4 p-1.5 rounded-md hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close menu"
            >
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
            {content}
          </aside>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Tenant switcher — dropdown if user has multiple memberships
// ---------------------------------------------------------------------------

function TenantSwitcher({
  activeTenant,
  activeRole,
  memberships,
}: {
  activeTenant: { id: string; name: string; slug: string };
  activeRole: MemberRole;
  memberships: Array<{ tenant: Tenant; role: MemberRole }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  async function switchTo(tenantId: string) {
    if (tenantId === activeTenant.id) {
      setOpen(false);
      return;
    }
    setSwitching(true);
    try {
      const res = await fetch("/api/tenant/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId }),
      });
      if (res.ok) {
        router.push("/dashboard");
        router.refresh();
      }
    } finally {
      setSwitching(false);
      setOpen(false);
    }
  }

  const hasMultiple = memberships.length > 1;

  return (
    <div className="relative px-3 py-4 border-b border-border">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => hasMultiple && setOpen((o) => !o)}
        aria-haspopup={hasMultiple ? "menu" : undefined}
        aria-expanded={hasMultiple ? open : undefined}
        disabled={!hasMultiple || switching}
        className={cn(
          "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          hasMultiple ? "hover:bg-accent" : "cursor-default",
        )}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-md bg-gradient-to-br from-brand-400 to-brand-700 text-white text-xs font-bold">
          {getInitials(activeTenant.name)}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold truncate">{activeTenant.name}</span>
          <span className="block text-xs text-muted-foreground">{ROLE_LABELS[activeRole]}</span>
        </span>
        {hasMultiple && (
          <svg
            className="h-4 w-4 text-muted-foreground"
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M10 3a.75.75 0 01.55.24l3.25 3.5a.75.75 0 11-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 01-1.1-1.02l3.25-3.5A.75.75 0 0110 3zm-3.76 9.2a.75.75 0 011.06.04L10 15.148l2.7-2.908a.75.75 0 111.1 1.02l-3.25 3.5a.75.75 0 01-1.1 0l-3.25-3.5a.75.75 0 01.04-1.06z"
              clipRule="evenodd"
            />
          </svg>
        )}
      </button>

      {open && hasMultiple && (
        <div
          ref={menuRef}
          role="menu"
          className="absolute left-3 right-3 top-full mt-1 z-20 rounded-lg border border-border bg-card shadow-lg overflow-hidden animate-fade-in"
        >
          {memberships.map((m) => {
            const isActive = m.tenant.id === activeTenant.id;
            return (
              <button
                key={m.tenant.id}
                role="menuitem"
                type="button"
                onClick={() => switchTo(m.tenant.id)}
                disabled={switching}
                className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-accent disabled:opacity-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-brand-400 to-brand-700 text-white text-[10px] font-bold">
                  {getInitials(m.tenant.name)}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium truncate">{m.tenant.name}</span>
                  <span className="block text-xs text-muted-foreground">{ROLE_LABELS[m.role]}</span>
                </span>
                {isActive && (
                  <svg
                    className="h-4 w-4 text-primary"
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
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inline icons — simple, no extra dependency
// ---------------------------------------------------------------------------

function NavIcon({ name, active }: { name: string; active: boolean }) {
  const cls = cn("h-4 w-4 flex-shrink-0", active ? "text-primary" : "text-muted-foreground");
  switch (name) {
    case "home":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z" />
        </svg>
      );
    case "users":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d="M9 6a3 3 0 11-6 0 3 3 0 016 0zM17 6a3 3 0 11-6 0 3 3 0 016 0zM12.93 17c.046-.327.07-.66.07-1a6.97 6.97 0 00-1.5-4.33A5 5 0 0119 16v1h-6.07zM6 11a5 5 0 015 5v1H1v-1a5 5 0 015-5z" />
        </svg>
      );
    case "key":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M18 8a6 6 0 01-7.743 5.743L10 14l-1 1-1 1H6v2H2v-4l4.257-4.257A6 6 0 1118 8zm-6-4a1 1 0 100 2 2 2 0 012 2 1 1 0 102 0 4 4 0 00-4-4z"
            clipRule="evenodd"
          />
        </svg>
      );
    case "card":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M4 4a2 2 0 00-2 2v1h16V6a2 2 0 00-2-2H4zm14 5H2v5a2 2 0 002 2h12a2 2 0 002-2V9zM4 13a1 1 0 011-1h1a1 1 0 110 2H5a1 1 0 01-1-1zm5-1a1 1 0 100 2h1a1 1 0 100-2H9z"
            clipRule="evenodd"
          />
        </svg>
      );
    case "shield":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
            clipRule="evenodd"
          />
        </svg>
      );
    case "cog":
      return (
        <svg className={cls} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M11.49 3.17c-.38-1.56-2.6-1.56-2.98 0a1.532 1.532 0 01-2.286.948c-1.372-.836-2.942.734-2.106 2.106.54.886.061 2.042-.947 2.287-1.561.379-1.561 2.6 0 2.978a1.532 1.532 0 01.947 2.287c-.836 1.372.734 2.942 2.106 2.106a1.532 1.532 0 012.287.947c.379 1.561 2.6 1.561 2.978 0a1.533 1.533 0 012.287-.947c1.372.836 2.942-.734 2.106-2.106a1.533 1.533 0 01.947-2.287c1.561-.379 1.561-2.6 0-2.978a1.532 1.532 0 01-.947-2.287c.836-1.372-.734-2.942-2.106-2.106a1.532 1.532 0 01-2.287-.947zM10 13a3 3 0 100-6 3 3 0 000 6z"
            clipRule="evenodd"
          />
        </svg>
      );
    default:
      return null;
  }
}
