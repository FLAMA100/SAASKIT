"use client";

import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { ToastViewport } from "@/components/ui/toast";
import type { MemberRole, Tenant } from "@/lib/db/schema";
import { useState } from "react";

interface Props {
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
    isSuperAdmin: boolean;
  };
  activeTenant: { id: string; name: string; slug: string };
  activeRole: MemberRole;
  memberships: Array<{ tenant: Tenant; role: MemberRole }>;
  children: React.ReactNode;
}

export function DashboardShell({ user, activeTenant, activeRole, memberships, children }: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-background">
      <Sidebar
        activeTenant={activeTenant}
        activeRole={activeRole}
        memberships={memberships}
        isSuperAdmin={user.isSuperAdmin}
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar user={user} onMobileMenuOpen={() => setDrawerOpen(true)} />
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 overflow-x-hidden">{children}</main>
      </div>
      <ToastViewport />
    </div>
  );
}
