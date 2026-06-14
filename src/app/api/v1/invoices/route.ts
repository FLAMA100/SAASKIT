import { corsHeaders, errorResponse, jsonResponse, requireApiAuth } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { invoices, paymentTransactions } from "@/lib/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
  status: z.enum(["pending", "paid", "failed", "refunded"]).optional(),
  include: z.enum(["transactions"]).optional(),
});

/**
 * GET /api/v1/invoices
 *
 * Tenant-scoped, paginated invoice list. Ordered by `created_at` descending.
 *
 * Query params:
 *   ?limit=N              1–100, default 25
 *   ?offset=N             default 0
 *   ?status=...           optional filter (pending|paid|failed|refunded)
 *   ?include=transactions side-load the payment_transaction rows for each invoice
 *
 * Tenant isolation: the API key resolves to one tenant; the WHERE clause
 * scopes by that tenant. No cross-tenant leakage is possible.
 */
export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if ("response" in auth) return auth.response;
  const { tenant } = auth.context;

  const params = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = QuerySchema.safeParse(params);
  if (!parsed.success) {
    return errorResponse(
      400,
      "invalid_query",
      parsed.error.issues[0]?.message ?? "Invalid query parameters",
    );
  }
  const { limit, offset, status, include } = parsed.data;

  const whereClause = status
    ? and(eq(invoices.tenantId, tenant.id), eq(invoices.status, status))
    : eq(invoices.tenantId, tenant.id);

  const rows = await db
    .select()
    .from(invoices)
    .where(whereClause)
    .orderBy(desc(invoices.createdAt))
    .limit(limit)
    .offset(offset);

  // Side-load transactions only when explicitly requested — they're a
  // bigger payload (raw_payload can be large) and most callers won't need
  // them. Single batch query keyed on invoice ids to avoid N+1.
  let transactionsByInvoice = new Map<string, Array<Record<string, unknown>>>();
  if (include === "transactions" && rows.length > 0) {
    const invoiceIds = rows.map((r) => r.id);
    const txs = await db
      .select()
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.tenantId, tenant.id),
          inArray(paymentTransactions.invoiceId, invoiceIds),
        ),
      )
      .orderBy(desc(paymentTransactions.attemptedAt));

    transactionsByInvoice = txs.reduce((acc, tx) => {
      if (!tx.invoiceId) return acc;
      const list = acc.get(tx.invoiceId) ?? [];
      list.push({
        id: tx.id,
        gateway: tx.gateway,
        gateway_transaction_id: tx.gatewayTransactionId,
        status: tx.status,
        amount: tx.amount,
        currency: tx.currency,
        attempted_at: tx.attemptedAt.toISOString(),
        completed_at: tx.completedAt?.toISOString() ?? null,
      });
      acc.set(tx.invoiceId, list);
      return acc;
    }, new Map<string, Array<Record<string, unknown>>>());
  }

  return jsonResponse({
    data: rows.map((inv) => ({
      id: inv.id,
      gateway: inv.gateway,
      gateway_invoice_id: inv.gatewayInvoiceId,
      amount: inv.amount,
      currency: inv.currency,
      status: inv.status,
      paid_at: inv.paidAt?.toISOString() ?? null,
      created_at: inv.createdAt.toISOString(),
      ...(include === "transactions"
        ? { transactions: transactionsByInvoice.get(inv.id) ?? [] }
        : {}),
    })),
    meta: {
      limit,
      offset,
      count: rows.length,
    },
  });
}
