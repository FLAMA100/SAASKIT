import { getCurrentUser } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { auditLogs, tenantMembers, tenants, users } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { slugify } from "@/lib/utils";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

const Body = z.object({
  name: z.string().trim().min(2).max(60),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Slug must be lowercase letters, numbers, and dashes only"),
});

const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "dashboard",
  "docs",
  "help",
  "login",
  "register",
  "settings",
  "support",
  "www",
]);

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // If they already have an active tenant, redirect them — don't create another one
  // accidentally.
  if (user.activeTenant) {
    return NextResponse.json({ error: "You already have a workspace." }, { status: 409 });
  }

  const json = await req.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const name = parsed.data.name;
  const slug = slugify(parsed.data.slug);

  if (RESERVED_SLUGS.has(slug)) {
    return NextResponse.json(
      { error: "That URL is reserved. Please choose another." },
      { status: 400 },
    );
  }

  // Atomic creation: tenant + membership + active-tenant pointer.
  // Drizzle's transaction ensures we never end up with a tenant but no membership.
  try {
    const tenant = await db.transaction(async (tx) => {
      // Slug uniqueness — let the unique index catch races.
      const [created] = await tx
        .insert(tenants)
        .values({ name, slug, ownerId: user.id })
        .returning();
      if (!created) throw new Error("Tenant insert returned no row");

      await tx.insert(tenantMembers).values({
        tenantId: created.id,
        userId: user.id,
        role: "owner",
      });

      await tx
        .update(users)
        .set({ activeTenantId: created.id, updatedAt: new Date() })
        .where(eq(users.id, user.id));

      // Fire-and-forget audit log — same transaction so it's consistent.
      await tx.insert(auditLogs).values({
        tenantId: created.id,
        userId: user.id,
        action: "tenant.create",
        targetType: "tenant",
        targetId: created.id,
        ipAddress: req.headers.get("x-forwarded-for") ?? null,
        userAgent: req.headers.get("user-agent") ?? null,
        metadata: { name, slug },
      });

      return created;
    });

    logger.info({ tenantId: tenant.id, slug, userId: user.id }, "tenant.created");

    return NextResponse.json({ tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name } });
  } catch (err) {
    // Postgres unique-constraint violation = slug taken.
    if (err && typeof err === "object" && "code" in err && err.code === "23505") {
      return NextResponse.json(
        { error: "That URL is already taken. Please choose another." },
        { status: 409 },
      );
    }
    logger.error({ err, slug, userId: user.id }, "tenant.create_failed");
    return NextResponse.json({ error: "Could not create workspace." }, { status: 500 });
  }
}
