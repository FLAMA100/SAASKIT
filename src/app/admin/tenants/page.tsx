import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { count, desc, ilike, or } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Admin · Tenants" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function AdminTenantsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string }>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const q = params.q?.trim() ?? "";

  const filter = q ? or(ilike(tenants.name, `%${q}%`), ilike(tenants.slug, `%${q}%`)) : undefined;

  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(tenants)
      .where(filter)
      .orderBy(desc(tenants.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),

    db.select({ value: count() }).from(tenants).where(filter),
  ]);

  const total = totalRows[0]?.value ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6 max-w-6xl animate-fade-up">
      <header className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-bold tracking-tight">Tenants</h1>
          <p className="text-muted-foreground text-sm">
            {total} workspace{total === 1 ? "" : "s"} on the platform.
          </p>
        </div>
        <form className="w-full max-w-xs" action="/admin/tenants" method="get">
          <Input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search name or slug…"
            aria-label="Search tenants"
          />
        </form>
      </header>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Name</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Slug</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Created</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                      {q ? `No tenants match "${q}".` : "No tenants yet."}
                    </td>
                  </tr>
                ) : (
                  rows.map((t) => (
                    <tr
                      key={t.id}
                      className="border-b border-border/50 last:border-0 hover:bg-muted/20"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/tenants/${t.id}`}
                          className="text-sm font-medium hover:underline"
                        >
                          {t.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-muted-foreground">
                        {t.slug}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {t.createdAt.toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <p className="text-muted-foreground">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-3">
            {page > 1 && (
              <Link
                href={`/admin/tenants?page=${page - 1}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                className="text-primary hover:underline"
              >
                ← Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={`/admin/tenants?page=${page + 1}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                className="text-primary hover:underline"
              >
                Next →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
