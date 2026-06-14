import { createId } from "@paralleldrive/cuid2";
import { relations } from "drizzle-orm";
import {
  boolean,
  decimal,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// =========================================================================
// Enums — centralised for easy extension
// =========================================================================

export const memberRoleEnum = pgEnum("member_role", ["owner", "admin", "member", "viewer"]);

export const billingGatewayEnum = pgEnum("billing_gateway", [
  "monetbil",
  "mtn_momo",
  "cinetpay",
  "campay",
  "paypal",
  "lemon_squeezy",
]);

/**
 * Each tenant chooses a mode that constrains which gateways they can offer
 * to their end-users. `preferred_gateways` in tenant_billing_settings can
 * narrow further within the chosen mode.
 *
 *   local_only       → only XAF / mobile-money gateways are allowed
 *   global_card_only → only card / merchant-of-record gateways are allowed
 *   hybrid           → both buckets are allowed (default)
 *
 * The mapping from gateway → bucket lives in `src/lib/billing/classification.ts`.
 */
export const billingModeEnum = pgEnum("billing_mode", ["local_only", "global_card_only", "hybrid"]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "incomplete",
  "trialing",
  "active",
  "past_due",
  "canceled",
]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "pending",
  "paid",
  "failed",
  "refunded",
]);

export const paymentTransactionStatusEnum = pgEnum("payment_transaction_status", [
  "pending",
  "succeeded",
  "failed",
  "refunded",
]);

export const billingIntervalEnum = pgEnum("billing_interval", ["monthly", "yearly"]);

// =========================================================================
// Better Auth tables (renamed plural; mapped in auth config)
// =========================================================================

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  email: text("email").notNull().unique(),
  name: text("name"),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // Cached active tenant for the user's session — updated on tenant switch.
  // Not the source of truth for membership; tenantMembers is.
  activeTenantId: text("active_tenant_id"),
  // Platform-level role separate from tenant role. Most users = "user".
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(), // 'credential' | 'google' | 'github'
    password: text("password"), // hashed; only set for the credential provider
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    providerAccountIdx: uniqueIndex("accounts_provider_account_idx").on(t.providerId, t.accountId),
  }),
);

export const verifications = pgTable("verifications", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  identifier: text("identifier").notNull(), // email for email-verify / password-reset
  value: text("value").notNull(), // the token
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// =========================================================================
// Multi-tenancy
// =========================================================================

export const tenants = pgTable(
  "tenants",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    logoUrl: text("logo_url"),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    slugIdx: uniqueIndex("tenants_slug_idx").on(t.slug),
    ownerIdx: index("tenants_owner_idx").on(t.ownerId),
  }),
);

export const tenantMembers = pgTable(
  "tenant_members",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRoleEnum("role").notNull().default("member"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueTenantUser: uniqueIndex("tenant_members_tenant_user_idx").on(t.tenantId, t.userId),
    userIdx: index("tenant_members_user_idx").on(t.userId),
  }),
);

export const invitations = pgTable(
  "invitations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: memberRoleEnum("role").notNull().default("member"),
    token: text("token").notNull().unique(),
    invitedById: text("invited_by_id")
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp("expires_at").notNull(),
    acceptedAt: timestamp("accepted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    tenantEmailIdx: index("invitations_tenant_email_idx").on(t.tenantId, t.email),
  }),
);

// =========================================================================
// Billing
// =========================================================================

export const plans = pgTable("plans", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  priceMonthly: decimal("price_monthly", { precision: 10, scale: 2 }).notNull(),
  priceYearly: decimal("price_yearly", { precision: 10, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  maxSeats: integer("max_seats").notNull().default(5),
  maxApiKeys: integer("max_api_keys").notNull().default(5),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id),
    gateway: billingGatewayEnum("gateway").notNull(),
    gatewaySubscriptionId: text("gateway_subscription_id"),
    status: subscriptionStatusEnum("status").notNull().default("incomplete"),
    interval: billingIntervalEnum("interval").notNull().default("monthly"),
    currentPeriodStart: timestamp("current_period_start"),
    currentPeriodEnd: timestamp("current_period_end"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    tenantIdx: index("subscriptions_tenant_idx").on(t.tenantId),
    gatewayIdx: index("subscriptions_gateway_idx").on(t.gateway, t.gatewaySubscriptionId),
  }),
);

export const invoices = pgTable(
  "invoices",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    subscriptionId: text("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null",
    }),
    gateway: billingGatewayEnum("gateway").notNull(),
    gatewayInvoiceId: text("gateway_invoice_id"),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("USD"),
    status: invoiceStatusEnum("status").notNull().default("pending"),
    paidAt: timestamp("paid_at"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    tenantIdx: index("invoices_tenant_idx").on(t.tenantId, t.createdAt),
    // Dedup guard: a gateway's invoice id is unique per gateway. This makes
    // the webhook handler's `onConflictDoNothing` a real second line of
    // defense on top of `processed_webhook_events`, rather than relying on a
    // constraint that didn't exist. NULL `gateway_invoice_id` rows stay
    // distinct (Postgres treats NULLs as non-equal in unique indexes), which
    // is the desired behavior — only gateway-linked invoices are deduped.
    gatewayInvoiceIdx: uniqueIndex("invoices_gateway_invoice_idx").on(
      t.gateway,
      t.gatewayInvoiceId,
    ),
  }),
);

/**
 * Per-tenant billing preferences. 1:1 with tenants (tenant_id is the PK).
 *
 * `mode` constrains which gateways the tenant can offer. `preferred_gateways`
 * narrows further within the mode and orders the fallback chain when the
 * caller doesn't specify a gateway explicitly.
 *
 * Credentials still live in env vars — the deployer of SaaSKit configures
 * which gateways are available globally; the tenant picks among those.
 * (See ADR-0006 for the rationale and the migration path to per-tenant
 * credentials in a future hosted deployment.)
 */
export const tenantBillingSettings = pgTable("tenant_billing_settings", {
  tenantId: text("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  mode: billingModeEnum("mode").notNull().default("hybrid"),
  preferredGateways: jsonb("preferred_gateways").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * Payment transactions — the *attempts*, separate from invoices.
 *
 * An invoice is the accounting record of what was owed for a period; a
 * payment_transaction is each attempt to settle it. One invoice may have
 * multiple transactions (a retry after a failed first attempt, a refund
 * after a successful capture, a chargeback later).
 *
 * Unique `(gateway, gateway_transaction_id)` gives defense-in-depth on top
 * of the webhook idempotency table — even if a webhook somehow leaked past
 * `processed_webhook_events` (e.g. event_id absent in the payload), the
 * second insert here would still fail cleanly.
 */
export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    invoiceId: text("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    subscriptionId: text("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null",
    }),
    gateway: billingGatewayEnum("gateway").notNull(),
    gatewayTransactionId: text("gateway_transaction_id").notNull(),
    status: paymentTransactionStatusEnum("status").notNull().default("pending"),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("USD"),
    attemptedAt: timestamp("attempted_at").notNull().defaultNow(),
    completedAt: timestamp("completed_at"),
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  },
  (t) => ({
    tenantTimeIdx: index("payment_transactions_tenant_time_idx").on(t.tenantId, t.attemptedAt),
    gatewayTxIdx: uniqueIndex("payment_transactions_gateway_tx_idx").on(
      t.gateway,
      t.gatewayTransactionId,
    ),
  }),
);

// =========================================================================
// API Keys, Audit Log, Webhook Idempotency
// =========================================================================

export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(), // SHA-256, never the raw key
    keyPrefix: text("key_prefix").notNull(), // first 8 chars for display
    scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id),
    lastUsedAt: timestamp("last_used_at"),
    usageCount: integer("usage_count").notNull().default(0),
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    tenantIdx: index("api_keys_tenant_idx").on(t.tenantId),
  }),
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(), // e.g. "member.invite", "api_key.create"
    targetType: text("target_type"), // e.g. "user", "api_key"
    targetId: text("target_id"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    tenantTimeIdx: index("audit_logs_tenant_time_idx").on(t.tenantId, t.createdAt),
  }),
);

/**
 * Idempotency table: webhooks from gateways will retry on network errors.
 * The handler INSERTs into this table BEFORE processing — the unique
 * constraint short-circuits duplicates.
 */
export const processedWebhookEvents = pgTable(
  "processed_webhook_events",
  {
    gateway: billingGatewayEnum("gateway").notNull(),
    eventId: text("event_id").notNull(),
    processedAt: timestamp("processed_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.gateway, t.eventId] }),
  }),
);

// =========================================================================
// Event stream + client-side idempotency
// =========================================================================

/**
 * Notification events — the write-side of an internal event stream.
 *
 * Every meaningful billing/admin/auth action that may need downstream
 * processing (notifications, customer-facing webhooks, analytics) is also
 * written here, alongside the audit log.
 *
 * v1 has NO CONSUMERS — this table is populated but not read. The consumer
 * (rules engine + dispatcher + cron) is a separate planned module. The
 * point of writing the events now is to make sure the producer side of the
 * contract is defined and exercised; the consumer can be added without
 * touching producer call sites.
 *
 * Event `type` is dot-separated: "billing.payment_received",
 * "billing.subscription_canceled", "member.invited", etc. — same grammar
 * as audit_logs.action.
 */
export const notificationEvents = pgTable(
  "notification_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    tenantTimeIdx: index("notification_events_tenant_time_idx").on(t.tenantId, t.createdAt),
    tenantTypeIdx: index("notification_events_tenant_type_idx").on(t.tenantId, t.type),
  }),
);

/**
 * Idempotency records — for client-supplied `Idempotency-Key` headers on
 * mutating API endpoints (currently /api/billing/checkout, planned for
 * other mutations). Distinct from `processed_webhook_events`, which is
 * for *incoming* gateway webhooks.
 *
 * Lookup is by `key` (PK). The `request_hash` lets us detect the
 * accidentally-reused-key-with-different-body case and return 409 rather
 * than serving stale cached output for a different request.
 *
 * Wired in Phase 10.5 (pass 2). Table created here so the schema is
 * complete after pass 1.
 */
export const idempotencyRecords = pgTable(
  "idempotency_records",
  {
    key: text("key").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    requestHash: text("request_hash").notNull(),
    responseStatus: integer("response_status").notNull(),
    responseBody: jsonb("response_body").$type<unknown>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => ({
    expiresIdx: index("idempotency_records_expires_idx").on(t.expiresAt),
  }),
);

// =========================================================================
// Relations — for Drizzle's `with` query API
// =========================================================================

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(tenantMembers),
  ownedTenants: many(tenants),
  sessions: many(sessions),
  accounts: many(accounts),
}));

export const tenantsRelations = relations(tenants, ({ one, many }) => ({
  owner: one(users, { fields: [tenants.ownerId], references: [users.id] }),
  members: many(tenantMembers),
  invitations: many(invitations),
  subscriptions: many(subscriptions),
  invoices: many(invoices),
  apiKeys: many(apiKeys),
  billingSettings: one(tenantBillingSettings, {
    fields: [tenants.id],
    references: [tenantBillingSettings.tenantId],
  }),
  paymentTransactions: many(paymentTransactions),
  notificationEvents: many(notificationEvents),
}));

export const tenantMembersRelations = relations(tenantMembers, ({ one }) => ({
  tenant: one(tenants, { fields: [tenantMembers.tenantId], references: [tenants.id] }),
  user: one(users, { fields: [tenantMembers.userId], references: [users.id] }),
}));

export const invitationsRelations = relations(invitations, ({ one }) => ({
  tenant: one(tenants, { fields: [invitations.tenantId], references: [tenants.id] }),
  invitedBy: one(users, { fields: [invitations.invitedById], references: [users.id] }),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  tenant: one(tenants, { fields: [apiKeys.tenantId], references: [tenants.id] }),
  createdBy: one(users, { fields: [apiKeys.createdById], references: [users.id] }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one, many }) => ({
  tenant: one(tenants, { fields: [subscriptions.tenantId], references: [tenants.id] }),
  plan: one(plans, { fields: [subscriptions.planId], references: [plans.id] }),
  invoices: many(invoices),
  paymentTransactions: many(paymentTransactions),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  tenant: one(tenants, { fields: [invoices.tenantId], references: [tenants.id] }),
  subscription: one(subscriptions, {
    fields: [invoices.subscriptionId],
    references: [subscriptions.id],
  }),
  transactions: many(paymentTransactions),
}));

export const tenantBillingSettingsRelations = relations(tenantBillingSettings, ({ one }) => ({
  tenant: one(tenants, {
    fields: [tenantBillingSettings.tenantId],
    references: [tenants.id],
  }),
}));

export const paymentTransactionsRelations = relations(paymentTransactions, ({ one }) => ({
  tenant: one(tenants, { fields: [paymentTransactions.tenantId], references: [tenants.id] }),
  invoice: one(invoices, { fields: [paymentTransactions.invoiceId], references: [invoices.id] }),
  subscription: one(subscriptions, {
    fields: [paymentTransactions.subscriptionId],
    references: [subscriptions.id],
  }),
}));

export const notificationEventsRelations = relations(notificationEvents, ({ one }) => ({
  tenant: one(tenants, { fields: [notificationEvents.tenantId], references: [tenants.id] }),
  actor: one(users, { fields: [notificationEvents.actorUserId], references: [users.id] }),
}));

// =========================================================================
// Type exports — convenience for the rest of the app
// =========================================================================

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type TenantMember = typeof tenantMembers.$inferSelect;
export type Plan = typeof plans.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type ApiKey = typeof apiKeys.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type Invitation = typeof invitations.$inferSelect;
export type MemberRole = (typeof memberRoleEnum.enumValues)[number];
export type BillingGateway = (typeof billingGatewayEnum.enumValues)[number];
export type BillingMode = (typeof billingModeEnum.enumValues)[number];
export type SubscriptionStatus = (typeof subscriptionStatusEnum.enumValues)[number];
export type TenantBillingSettings = typeof tenantBillingSettings.$inferSelect;
export type PaymentTransaction = typeof paymentTransactions.$inferSelect;
export type NewPaymentTransaction = typeof paymentTransactions.$inferInsert;
export type PaymentTransactionStatus = (typeof paymentTransactionStatusEnum.enumValues)[number];
export type NotificationEvent = typeof notificationEvents.$inferSelect;
export type NewNotificationEvent = typeof notificationEvents.$inferInsert;
export type IdempotencyRecord = typeof idempotencyRecords.$inferSelect;
