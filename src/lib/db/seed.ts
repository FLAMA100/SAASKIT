/**
 * Idempotent database seed.
 *
 * Always seeds: the three subscription plans (source of truth in DB).
 * Dev only:    a demo user + workspace so you can log in immediately
 *              after `pnpm db:setup` without registering.
 *
 * Run: pnpm db:seed
 */

import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { db } from "./index";
import { accounts, plans, tenantMembers, tenants, users } from "./schema";

// =========================================================================
// Plans — DB is the single source of truth (lesson L3)
// =========================================================================

const PLANS = [
  {
    slug: "free",
    name: "Free",
    description: "Get started with the essentials",
    priceMonthly: "0.00",
    priceYearly: "0.00",
    currency: "USD",
    maxSeats: 3,
    maxApiKeys: 2,
    features: ["Up to 3 team members", "2 API keys", "Community support", "1,000 API calls/month"],
    sortOrder: 1,
  },
  {
    slug: "pro",
    name: "Pro",
    description: "For growing teams that need more",
    priceMonthly: "29.00",
    priceYearly: "278.00",
    currency: "USD",
    maxSeats: 15,
    maxApiKeys: 25,
    features: [
      "Up to 15 team members",
      "25 API keys",
      "Priority email support",
      "100,000 API calls/month",
      "Audit log access",
      "Custom domains",
    ],
    sortOrder: 2,
  },
  {
    slug: "enterprise",
    name: "Enterprise",
    description: "Unlimited scale with dedicated support",
    priceMonthly: "99.00",
    priceYearly: "950.00",
    currency: "USD",
    maxSeats: 100,
    maxApiKeys: 500,
    features: [
      "Unlimited team members (fair use)",
      "Unlimited API keys",
      "24/7 dedicated support",
      "Unlimited API calls",
      "SSO via SAML",
      "SLA guarantees",
      "Custom contracts",
    ],
    sortOrder: 3,
  },
];

// =========================================================================
// Main
// =========================================================================

async function main() {
  // biome-ignore lint/suspicious/noConsole: seed script CLI output
  console.log("🌱 Seeding plans...");

  for (const plan of PLANS) {
    await db
      .insert(plans)
      .values(plan)
      .onConflictDoUpdate({
        target: plans.slug,
        set: {
          name: plan.name,
          description: plan.description,
          priceMonthly: plan.priceMonthly,
          priceYearly: plan.priceYearly,
          maxSeats: plan.maxSeats,
          maxApiKeys: plan.maxApiKeys,
          features: plan.features as unknown as string[],
          sortOrder: plan.sortOrder,
        },
      });
    // biome-ignore lint/suspicious/noConsole: seed script CLI output
    console.log(`  ✓ ${plan.name} ($${plan.priceMonthly}/mo)`);
  }

  // -----------------------------------------------------------------------
  // Demo data — DEV ONLY. Never seed users in production.
  // -----------------------------------------------------------------------
  if (process.env.NODE_ENV === "production") {
    // biome-ignore lint/suspicious/noConsole: seed script CLI output
    console.log("⏭  Skipping demo data (production env)");
    return;
  }

  // biome-ignore lint/suspicious/noConsole: seed script CLI output
  console.log("\n👤 Seeding demo accounts (dev only)...");

  const DEMO_PASSWORD = "demo1234";
  const ADMIN_PASSWORD = "admin1234";

  const [demoUser] = await db
    .insert(users)
    .values({
      email: "demo@saaskit.local",
      name: "Demo User",
      emailVerified: true,
    })
    .onConflictDoNothing({ target: users.email })
    .returning();

  const [adminUser] = await db
    .insert(users)
    .values({
      email: "admin@saaskit.local",
      name: "Platform Admin",
      emailVerified: true,
      isSuperAdmin: true,
    })
    .onConflictDoNothing({ target: users.email })
    .returning();

  // If users already existed, fetch them.
  const finalDemoUser =
    demoUser ??
    (await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, "demo@saaskit.local") }));
  const finalAdminUser =
    adminUser ??
    (await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, "admin@saaskit.local") }));

  if (!finalDemoUser || !finalAdminUser) {
    throw new Error("Failed to create or fetch demo users");
  }

  // Account records (credential provider) for password login.
  // hashPassword is async — Better Auth uses scrypt on libuv's threadpool.
  const [demoHash, adminHash] = await Promise.all([
    hashPassword(DEMO_PASSWORD),
    hashPassword(ADMIN_PASSWORD),
  ]);

  await db
    .insert(accounts)
    .values([
      {
        userId: finalDemoUser.id,
        accountId: finalDemoUser.id,
        providerId: "credential",
        password: demoHash,
      },
      {
        userId: finalAdminUser.id,
        accountId: finalAdminUser.id,
        providerId: "credential",
        password: adminHash,
      },
    ])
    .onConflictDoNothing();

  // Demo workspace
  const [demoTenant] = await db
    .insert(tenants)
    .values({
      name: "Acme Demo",
      slug: "acme-demo",
      ownerId: finalDemoUser.id,
    })
    .onConflictDoNothing({ target: tenants.slug })
    .returning();

  const finalTenant =
    demoTenant ??
    (await db.query.tenants.findFirst({
      where: (t, { eq }) => eq(t.slug, "acme-demo"),
    }));

  if (finalTenant) {
    await db
      .insert(tenantMembers)
      .values({
        tenantId: finalTenant.id,
        userId: finalDemoUser.id,
        role: "owner",
      })
      .onConflictDoNothing();

    // Set as active tenant
    await db.execute(sql`
      UPDATE users SET active_tenant_id = ${finalTenant.id}
      WHERE id = ${finalDemoUser.id}
    `);
  }

  // biome-ignore lint/suspicious/noConsole: seed script CLI output
  console.log("\n✅ Seed complete\n");
  // biome-ignore lint/suspicious/noConsole: seed script CLI output
  console.log("Demo credentials:");
  // biome-ignore lint/suspicious/noConsole: seed script CLI output
  console.log(`  demo@saaskit.local  /  ${DEMO_PASSWORD}`);
  // biome-ignore lint/suspicious/noConsole: seed script CLI output
  console.log(`  admin@saaskit.local  /  ${ADMIN_PASSWORD}\n`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exit(1);
  });
