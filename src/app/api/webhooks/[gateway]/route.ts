import {
  BillingProviderError,
  InvalidWebhookSignatureError,
  type NormalizedWebhookEvent,
} from "@/lib/billing/provider";
import { billingService } from "@/lib/billing/service";
import { recordPaymentTransaction } from "@/lib/billing/transactions";
import { db } from "@/lib/db";
import {
  type BillingGateway,
  billingGatewayEnum,
  invoices,
  processedWebhookEvents,
  subscriptions,
} from "@/lib/db/schema";
import { emitEvent } from "@/lib/events";
import { logger } from "@/lib/logger";
import { and, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Universal webhook handler — `/api/webhooks/[gateway]`.
 *
 * Flow:
 *   1. Validate the gateway path param against the enum.
 *   2. Read the raw body (we MUST keep the unparsed bytes for signature verify).
 *   3. Provider verifies the signature — throws InvalidWebhookSignature on
 *      mismatch → 401.
 *   4. Provider parses the event into the normalised shape.
 *   5. **Idempotency**: try INSERT into processed_webhook_events. The unique
 *      constraint on (gateway, event_id) means a duplicate retry from the
 *      gateway short-circuits here with a 200 (signalling success so they
 *      stop retrying). This is lesson L4 — non-negotiable.
 *   6. Apply the event to the subscriptions/invoices tables.
 *   7. Always return 200 once we've successfully recorded it. Anything
 *      else (parse fail, app exception) → 500 so the gateway retries.
 */

export async function POST(req: NextRequest, context: { params: Promise<{ gateway: string }> }) {
  const { gateway: rawGateway } = await context.params;

  // Step 1 — validate gateway path
  if (!isValidGateway(rawGateway)) {
    return NextResponse.json({ error: "Unknown gateway" }, { status: 404 });
  }
  const gateway: BillingGateway = rawGateway;

  const log = logger.child({ webhook: gateway });

  // Step 2 — read raw body (don't use req.json() — we need the bytes for HMAC)
  const rawBody = await req.text();
  const provider = billingService.providerFor(gateway);

  // Step 3 — signature verification
  try {
    await provider.verifyWebhookSignature(rawBody, req.headers);
  } catch (err) {
    if (err instanceof InvalidWebhookSignatureError) {
      log.warn({ err: err.message }, "webhook.invalid_signature");
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
    log.error({ err }, "webhook.signature_check_failed");
    return NextResponse.json({ error: "Signature check failed" }, { status: 500 });
  }

  // Step 4 — parse
  const event = provider.parseWebhook(rawBody, req.headers);
  if (!event) {
    log.info("webhook.no_event_to_handle");
    return NextResponse.json({ ok: true, ignored: true });
  }

  // Step 5 — idempotency. Insert FIRST; the unique constraint blocks dupes.
  try {
    const inserted = await db
      .insert(processedWebhookEvents)
      .values({ gateway, eventId: event.eventId })
      .onConflictDoNothing()
      .returning({ eventId: processedWebhookEvents.eventId });

    if (inserted.length === 0) {
      // Already processed — return 200 so the gateway doesn't retry.
      log.info({ eventId: event.eventId }, "webhook.duplicate_event_skipped");
      return NextResponse.json({ ok: true, duplicate: true });
    }
  } catch (err) {
    log.error({ err, eventId: event.eventId }, "webhook.idempotency_check_failed");
    return NextResponse.json({ error: "Idempotency check failed" }, { status: 500 });
  }

  // Step 6 — apply
  try {
    await applyEvent(gateway, event);
  } catch (err) {
    log.error({ err, eventId: event.eventId, type: event.type }, "webhook.apply_failed");

    // Roll back the idempotency row so the gateway's retry actually retries.
    await db
      .delete(processedWebhookEvents)
      .where(
        and(
          eq(processedWebhookEvents.gateway, gateway),
          eq(processedWebhookEvents.eventId, event.eventId),
        ),
      )
      .catch(() => {});

    if (err instanceof BillingProviderError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }

  log.info({ eventId: event.eventId, type: event.type }, "webhook.processed");
  return NextResponse.json({ ok: true });
}

// ---------------------------------------------------------------------------
// Event application
// ---------------------------------------------------------------------------

async function applyEvent(gateway: BillingGateway, event: NormalizedWebhookEvent): Promise<void> {
  // Single subscription lookup at the top — used for both state updates
  // and for resolving tenantId on event emission. Saves us from doing
  // the same lookup multiple times in different branches.
  const sub = event.gatewaySubscriptionId
    ? ((await db.query.subscriptions.findFirst({
        where: and(
          eq(subscriptions.gateway, gateway),
          eq(subscriptions.gatewaySubscriptionId, event.gatewaySubscriptionId),
        ),
      })) ?? null)
    : null;

  switch (event.type) {
    case "subscription.activated":
    case "subscription.updated":
      await updateSubscriptionStatus(gateway, event, "active");
      break;

    case "subscription.canceled":
      await updateSubscriptionStatus(gateway, event, "canceled");
      if (sub) {
        await emitEvent({
          tenantId: sub.tenantId,
          type: "billing.subscription_canceled",
          payload: {
            gateway,
            subscriptionId: sub.id,
            gatewaySubscriptionId: event.gatewaySubscriptionId,
          },
        });
      }
      break;

    case "invoice.paid": {
      const invoiceId = await recordInvoice(sub, gateway, event, "paid");
      await updateSubscriptionStatus(gateway, event, "active");
      if (sub) {
        // Payment_transactions is the operational record (the attempt);
        // invoices is the accounting record (what was owed). Same event
        // writes to both. The transaction's gateway_transaction_id is
        // sourced from the gateway's invoice id, which is unique per
        // attempt; if a retry-with-different-tx-id later happens (e.g.
        // a refund), a new transaction row is added, but the invoice
        // accounting row is unchanged.
        if (event.gatewayInvoiceId) {
          await recordPaymentTransaction({
            tenantId: sub.tenantId,
            invoiceId,
            subscriptionId: sub.id,
            gateway,
            gatewayTransactionId: event.gatewayInvoiceId,
            status: "succeeded",
            amount: event.amount?.value ?? "0",
            currency: event.amount?.currency ?? "USD",
            rawPayload: (event.raw as Record<string, unknown> | undefined) ?? {},
          });
        }
        await emitEvent({
          tenantId: sub.tenantId,
          type: "billing.payment_received",
          payload: {
            gateway,
            subscriptionId: sub.id,
            invoiceId: event.gatewayInvoiceId,
            amount: event.amount,
          },
        });
      }
      break;
    }

    case "invoice.failed": {
      const invoiceId = await recordInvoice(sub, gateway, event, "failed");
      await updateSubscriptionStatus(gateway, event, "past_due");
      if (sub) {
        if (event.gatewayInvoiceId) {
          await recordPaymentTransaction({
            tenantId: sub.tenantId,
            invoiceId,
            subscriptionId: sub.id,
            gateway,
            gatewayTransactionId: event.gatewayInvoiceId,
            status: "failed",
            amount: event.amount?.value ?? "0",
            currency: event.amount?.currency ?? "USD",
            rawPayload: (event.raw as Record<string, unknown> | undefined) ?? {},
          });
        }
        await emitEvent({
          tenantId: sub.tenantId,
          type: "billing.payment_failed",
          payload: {
            gateway,
            subscriptionId: sub.id,
            invoiceId: event.gatewayInvoiceId,
            amount: event.amount,
          },
        });
      }
      break;
    }

    case "subscription.created":
      // Created but not yet activated — wait for activation event.
      break;

    case "subscription.payment_succeeded":
    case "subscription.payment_failed":
    case "unknown":
      // No side effect — the more specific invoice.* event will follow.
      break;
  }
}

async function updateSubscriptionStatus(
  gateway: BillingGateway,
  event: NormalizedWebhookEvent,
  status: "active" | "canceled" | "past_due",
): Promise<void> {
  if (!event.gatewaySubscriptionId) return;

  await db
    .update(subscriptions)
    .set({ status, updatedAt: new Date() })
    .where(
      and(
        eq(subscriptions.gateway, gateway),
        eq(subscriptions.gatewaySubscriptionId, event.gatewaySubscriptionId),
      ),
    );
}

async function recordInvoice(
  sub: { id: string; tenantId: string } | null,
  gateway: BillingGateway,
  event: NormalizedWebhookEvent,
  status: "paid" | "failed",
): Promise<string | null> {
  if (!event.gatewayInvoiceId) return null;
  if (!sub) {
    logger.warn(
      { gateway, gatewaySubscriptionId: event.gatewaySubscriptionId },
      "webhook.invoice_for_unknown_subscription",
    );
    return null;
  }

  const inserted = await db
    .insert(invoices)
    .values({
      tenantId: sub.tenantId,
      subscriptionId: sub.id,
      gateway,
      gatewayInvoiceId: event.gatewayInvoiceId,
      amount: event.amount?.value ?? "0",
      currency: event.amount?.currency ?? "USD",
      status,
      paidAt: status === "paid" ? new Date() : null,
      metadata: event.metadata ?? {},
    })
    // Dedupes on the unique (gateway, gateway_invoice_id) index — a real
    // constraint now, not a hopeful comment. Defense in depth on top of
    // processed_webhook_events.
    .onConflictDoNothing({ target: [invoices.gateway, invoices.gatewayInvoiceId] })
    .returning({ id: invoices.id });

  // If onConflictDoNothing skipped, look up the existing row so the
  // transaction can still reference it. (This happens when the same
  // webhook event somehow re-enters apply — defense in depth.)
  if (inserted.length > 0 && inserted[0]) {
    return inserted[0].id;
  }
  const existing = await db.query.invoices.findFirst({
    where: and(
      eq(invoices.gateway, gateway),
      eq(invoices.gatewayInvoiceId, event.gatewayInvoiceId),
    ),
    columns: { id: true },
  });
  return existing?.id ?? null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_GATEWAYS = new Set<string>(billingGatewayEnum.enumValues);

function isValidGateway(value: string): value is BillingGateway {
  return VALID_GATEWAYS.has(value);
}
