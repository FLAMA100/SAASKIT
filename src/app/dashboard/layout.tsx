import { DashboardShell } from "@/components/dashboard/shell";
import { requireUserWithTenant } from "@/lib/auth/server";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUserWithTenant();

  return (
    <DashboardShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        isSuperAdmin: user.isSuperAdmin,
      }}
      activeTenant={{
        id: user.activeTenant.id,
        name: user.activeTenant.name,
        slug: user.activeTenant.slug,
      }}
      activeRole={user.activeRole}
      memberships={user.memberships}
    >
      {children}
    </DashboardShell>
  );
}
