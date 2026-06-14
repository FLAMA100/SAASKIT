import { db } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import { logger } from "@/lib/logger";

/**
 * Audit log: an immutable record of every consequential action.
 *
 * Design notes:
 *  - **Fire-and-forget**: the audit insert never blocks the user-facing
 *    operation. If the insert fails (network glitch, table corruption), we
 *    log the error and the original action still succeeds.
 *  - **Inside vs outside transactions**: this helper always uses the global
 *    connection pool, so it is NOT part of a caller's `db.transaction` and
 *    won't roll back with it. When you need the audit row to commit/rollback
 *    atomically with a mutation, insert into `auditLogs` directly on the `tx`
 *    (see `onboarding/workspace` and `invitations/accept` for that pattern).
 *  - **Action naming**: dot-separated nouns and verbs — "member.invite",
 *    "api_key.create", "billing.subscription_canceled". Greppable, sortable.
 *  - **Targets**: targetType+targetId tells you what was acted upon. Useful
 *    when the answer to "who deleted X?" matters.
 *  - **Metadata**: for context that doesn't fit the schema. Avoid putting
 *    PII or secrets here — this table is read by support staff.
 */

export interface AuditEntry {
  tenantId?: string | null;
  userId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Record an audit entry, fire-and-forget.
 * Returns a promise the caller MAY await but doesn't have to.
 */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      tenantId: entry.tenantId ?? null,
      userId: entry.userId ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      ipAddress: entry.ipAddress ?? null,
      userAgent: entry.userAgent ?? null,
      metadata: entry.metadata ?? {},
    });
  } catch (err) {
    // Don't propagate — logging must never fail the action.
    logger.error({ err, action: entry.action }, "audit.insert_failed");
  }
}

/**
 * Convenience: pull IP + user-agent from a Request and merge with the entry.
 * Works whether the proxy uses x-forwarded-for or a direct connection.
 */
export function audited(req: Request, entry: AuditEntry): Promise<void> {
  const ipAddress =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    null;
  return audit({
    ...entry,
    ipAddress: entry.ipAddress ?? ipAddress,
    userAgent: entry.userAgent ?? req.headers.get("user-agent"),
  });
}
