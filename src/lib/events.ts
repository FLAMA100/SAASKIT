import { db } from "@/lib/db";
import { notificationEvents } from "@/lib/db/schema";
import { logger } from "@/lib/logger";

/**
 * Internal event stream — write-side only.
 *
 * Every meaningful billing/admin/auth event is also written to
 * `notification_events`, alongside the audit log. Callers fire-and-forget
 * via `void emitEvent(...)`; failures log but never throw.
 *
 * v1 has NO CONSUMERS — this is the *producer* side of the contract.
 * Consumers (rules engine, dispatcher, cron, customer-facing webhooks) are
 * a separate planned module. Defining the producer surface now means
 * consumers can be added later without touching producer call sites.
 *
 * Event `type` is dot-namespaced — same grammar as audit_logs.action:
 *
 *   billing.checkout_initiated
 *   billing.payment_received
 *   billing.payment_failed
 *   billing.subscription_canceled
 *   billing.subscription_renewed
 *   member.invited
 *   member.removed
 *   api_key.created
 *   api_key.revoked
 *
 * Why a separate table from audit_logs?
 *
 *   Audit logs are an immutable *legal record* — "who did what when". They
 *   should never be filtered, aggregated, or replayed.
 *
 *   Events are an operational *stream* — meant to be consumed, possibly
 *   filtered by rules, possibly dispatched as notifications or webhooks,
 *   possibly retried. They are append-only but consumers can mark them
 *   processed.
 *
 *   Different lifecycles, different access patterns, different
 *   retention — different tables.
 */

export interface EmitEventInput {
  tenantId: string;
  type: string;
  payload?: Record<string, unknown>;
  actorUserId?: string;
}

export async function emitEvent(input: EmitEventInput): Promise<void> {
  try {
    await db.insert(notificationEvents).values({
      tenantId: input.tenantId,
      type: input.type,
      payload: input.payload ?? {},
      actorUserId: input.actorUserId ?? null,
    });
  } catch (err) {
    // Never throw — the event stream must never block a user-facing action.
    // Log it and move on. If a consumer is later added and observes gaps,
    // the audit log is the source of truth for what actually happened.
    logger.error({ err, type: input.type, tenantId: input.tenantId }, "event.emit_failed");
  }
}
