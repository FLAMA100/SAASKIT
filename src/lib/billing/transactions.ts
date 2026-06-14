import { db } from "@/lib/db";
import {
  type BillingGateway,
  type PaymentTransactionStatus,
  paymentTransactions,
} from "@/lib/db/schema";
import { logger } from "@/lib/logger";

/**
 * Record a payment transaction attempt.
 *
 * Transactions are separate from invoices because an invoice can have
 * multiple transactions over its lifetime (initial attempt, retry after
 * a network blip, refund, chargeback). The accounting record is the
 * invoice; the operational record is the transaction.
 *
 * Idempotency: unique on `(gateway, gateway_transaction_id)`. A duplicate
 * insert is silently ignored — this is defence in depth on top of the
 * webhook handler's `processed_webhook_events` short-circuit.
 *
 * Fire-and-forget — never throws, never blocks. If a write fails, the
 * audit log + invoice row remain as fallback evidence.
 */
export interface RecordTransactionInput {
  tenantId: string;
  invoiceId?: string | null;
  subscriptionId?: string | null;
  gateway: BillingGateway;
  gatewayTransactionId: string;
  status: PaymentTransactionStatus;
  amount: string;
  currency: string;
  rawPayload?: Record<string, unknown>;
}

export async function recordPaymentTransaction(input: RecordTransactionInput): Promise<void> {
  try {
    await db
      .insert(paymentTransactions)
      .values({
        tenantId: input.tenantId,
        invoiceId: input.invoiceId ?? null,
        subscriptionId: input.subscriptionId ?? null,
        gateway: input.gateway,
        gatewayTransactionId: input.gatewayTransactionId,
        status: input.status,
        amount: input.amount,
        currency: input.currency,
        attemptedAt: new Date(),
        completedAt: input.status === "succeeded" || input.status === "failed" ? new Date() : null,
        rawPayload: input.rawPayload ?? {},
      })
      .onConflictDoNothing({
        target: [paymentTransactions.gateway, paymentTransactions.gatewayTransactionId],
      });
  } catch (err) {
    logger.error(
      {
        err,
        gateway: input.gateway,
        gatewayTransactionId: input.gatewayTransactionId,
      },
      "payment_transaction.record_failed",
    );
  }
}
