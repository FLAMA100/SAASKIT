import { type Database, db } from "@/lib/db";
import { apiKeys, plans, subscriptions, tenantMembers } from "@/lib/db/schema";
import { and, count, eq, isNull, sql } from "drizzle-orm";

/**
 * Plan limit enforcement.
 *
 * Reads the active plan for a tenant (or falls back to "free") and checks
 * whether they're under the limit for the resource being created.
 *
 * Lesson L3: ALWAYS reads from the DB. Never hardcodes limits in code.
 *
 * Concurrency: the naive "count, then insert" is a TOCTOU race — two
 * simultaneous requests can both read `current = limit - 1`, both pass the
 * check, and both insert, blowing past the cap. `withTenantResourceLock`
 * serialises check+insert per tenant via a Postgres transaction-level
 * advisory lock, so the count a request sees is the count it acts on. The
 * limit-check functions accept an `exec` (db or tx) so the count runs inside
 * that transaction.
 */

// The transaction handle Drizzle passes to `db.transaction(cb)`. Has the same
// query/select/insert API as `db`, so the helpers below accept either.
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Tx;

export interface PlanLimitCheck {
  allowed: boolean;
  current: number;
  limit: number;
  planName: string;
}

/**
 * Run `body` inside a transaction that holds a per-tenant advisory lock, so
 * concurrent resource-creation requests for the same tenant can't both pass a
 * limit check. The lock is transaction-scoped (`pg_advisory_xact_lock`) and
 * releases automatically on commit or rollback — no manual unlock, no leak on
 * error. Different tenants never contend (distinct lock keys); the same tenant
 * serialises.
 *
 * Usage:
 *   const result = await withTenantResourceLock(tenantId, async (tx) => {
 *     const limit = await checkApiKeyLimit(tenantId, tx);
 *     if (!limit.allowed) return { limited: true, limit } as const;
 *     const [row] = await tx.insert(apiKeys).values({ ... }).returning();
 *     return { limited: false, row } as const;
 *   });
 */
export async function withTenantResourceLock<T>(
  tenantId: string,
  body: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    // Two int4 keys → the (int, int) advisory-lock overload. A constant
    // namespace + the tenant hash keeps the key stable per tenant. A hash
    // collision across tenants only causes harmless extra serialisation,
    // never an incorrect limit decision.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('saaskit:resource_limit'), hashtext(${tenantId}))`,
    );
    return body(tx);
  });
}

async function getActivePlanForTenant(tenantId: string, exec: Executor = db) {
  // Find the most recent active subscription, fall back to free plan.
  const sub = await exec.query.subscriptions.findFirst({
    where: and(eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, "active")),
    orderBy: (s, { desc }) => [desc(s.createdAt)],
    with: { plan: true },
  });

  if (sub?.plan) return sub.plan;

  // No active subscription → free tier.
  const [freePlan] = await exec.select().from(plans).where(eq(plans.slug, "free"));
  if (!freePlan) {
    throw new Error("Free plan not seeded — run pnpm db:seed");
  }
  return freePlan;
}

export async function checkApiKeyLimit(
  tenantId: string,
  exec: Executor = db,
): Promise<PlanLimitCheck> {
  const plan = await getActivePlanForTenant(tenantId, exec);
  const rows = await exec
    .select({ count: count() })
    .from(apiKeys)
    .where(and(eq(apiKeys.tenantId, tenantId), isNull(apiKeys.revokedAt)));
  const current = rows[0]?.count ?? 0;

  return {
    allowed: current < plan.maxApiKeys,
    current,
    limit: plan.maxApiKeys,
    planName: plan.name,
  };
}

export async function checkSeatLimit(
  tenantId: string,
  exec: Executor = db,
): Promise<PlanLimitCheck> {
  const plan = await getActivePlanForTenant(tenantId, exec);
  const rows = await exec
    .select({ count: count() })
    .from(tenantMembers)
    .where(eq(tenantMembers.tenantId, tenantId));
  const current = rows[0]?.count ?? 0;

  return {
    allowed: current < plan.maxSeats,
    current,
    limit: plan.maxSeats,
    planName: plan.name,
  };
}
