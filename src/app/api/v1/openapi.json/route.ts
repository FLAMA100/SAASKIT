import { env } from "@/env";
import { corsHeaders } from "@/lib/api-auth";
import { NextResponse } from "next/server";

/**
 * OpenAPI 3.1 spec for the public /v1 API.
 *
 * Hand-written rather than generated. With only 3 endpoints, the cost of
 * a generator (zod-openapi, ts-rest) outweighs the maintenance burden of
 * keeping this in sync. When the API grows past ~10 endpoints, switch to
 * a generator that derives this from zod schemas at build time.
 */
const SPEC = {
  openapi: "3.1.0",
  info: {
    title: "SaaSKit Public API",
    version: "1.1.0",
    description:
      "Programmatic access to your SaaSKit workspace. Authenticate every request with an API key created in the dashboard. The same key is used for both `Authorization: Bearer <key>` and `X-API-Key: <key>` styles.",
    contact: { name: "SaaSKit Support" },
    license: { name: "MIT" },
  },
  servers: [{ url: `${env.NEXT_PUBLIC_APP_URL}/api/v1`, description: "Production" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "API Key" },
      apiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key" },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string", example: "invalid_credentials" },
              message: { type: "string" },
            },
          },
        },
      },
      Tenant: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          slug: { type: "string" },
          created_at: { type: "string", format: "date-time" },
        },
      },
      ApiKey: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          prefix: { type: "string", example: "sk_live_aBcD" },
          scopes: { type: "array", items: { type: "string" } },
          created_at: { type: "string", format: "date-time" },
          last_used_at: { type: ["string", "null"], format: "date-time" },
        },
      },
      Member: {
        type: "object",
        properties: {
          id: { type: "string" },
          role: { type: "string", enum: ["owner", "admin", "member", "viewer"] },
          created_at: { type: "string", format: "date-time" },
          user: {
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: ["string", "null"] },
              email: { type: "string", format: "email" },
              email_verified: { type: "boolean" },
            },
          },
        },
      },
      Subscription: {
        type: "object",
        properties: {
          id: { type: "string" },
          status: { type: "string", example: "active" },
          interval: { type: "string", enum: ["monthly", "yearly"] },
          gateway: { type: "string" },
          cancel_at_period_end: { type: "boolean" },
          current_period_start: { type: ["string", "null"], format: "date-time" },
          current_period_end: { type: ["string", "null"], format: "date-time" },
          plan: {
            type: ["object", "null"],
            properties: {
              slug: { type: "string" },
              name: { type: "string" },
              max_seats: { type: "integer" },
              max_api_keys: { type: "integer" },
            },
          },
        },
      },
      Invoice: {
        type: "object",
        properties: {
          id: { type: "string" },
          gateway: {
            type: "string",
            enum: ["monetbil", "mtn_momo", "cinetpay", "campay", "paypal", "lemon_squeezy"],
          },
          gateway_invoice_id: { type: ["string", "null"] },
          amount: { type: "string", example: "29.00" },
          currency: { type: "string", example: "USD" },
          status: { type: "string", enum: ["pending", "paid", "failed", "refunded"] },
          paid_at: { type: ["string", "null"], format: "date-time" },
          created_at: { type: "string", format: "date-time" },
        },
      },
      BillingMode: {
        type: "string",
        enum: ["local_only", "global_card_only", "hybrid"],
      },
      ProviderAvailability: {
        type: "object",
        properties: {
          gateway: {
            type: "string",
            enum: ["monetbil", "mtn_momo", "cinetpay", "campay", "paypal", "lemon_squeezy"],
          },
          configured: { type: "boolean", description: "Gateway has env credentials" },
          allowed: { type: "boolean", description: "Gateway fits tenant's billing mode" },
          preferred: { type: "boolean", description: "Gateway is in preferred list" },
          offerable: { type: "boolean", description: "configured AND allowed" },
        },
      },
      BillingSettings: {
        type: "object",
        properties: {
          mode: { $ref: "#/components/schemas/BillingMode" },
          preferred_gateways: { type: "array", items: { type: "string" } },
        },
      },
      Permission: {
        type: "object",
        properties: {
          value: { type: "string", example: "billing:manage" },
          group: { type: "string", example: "billing" },
          action: { type: "string", example: "manage" },
        },
      },
      Role: {
        type: "object",
        properties: {
          value: { type: "string", enum: ["owner", "admin", "member", "viewer"] },
          label: { type: "string" },
          description: { type: "string" },
          permissions: { type: "array", items: { type: "string" } },
        },
      },
    },
    responses: {
      Unauthorized: {
        description: "Missing or invalid API key",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
      RateLimited: {
        description: "Too many requests. See `Retry-After` header.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
    },
  },
  security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
  paths: {
    "/me": {
      get: {
        summary: "Get the calling identity",
        description:
          "Returns the API key and tenant associated with the request. Useful for verifying credentials and discovering the tenant ID.",
        tags: ["Identity"],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    api_key: { $ref: "#/components/schemas/ApiKey" },
                    tenant: { $ref: "#/components/schemas/Tenant" },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
    },
    "/members": {
      get: {
        summary: "List members of the calling tenant",
        tags: ["Members"],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/Member" },
                    },
                    meta: {
                      type: "object",
                      properties: { count: { type: "integer" } },
                    },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
    },
    "/subscription": {
      get: {
        summary: "Get the active subscription",
        description:
          'Returns the currently active subscription, or `data: null` with `meta.plan: "free"` if the tenant is on the free tier.',
        tags: ["Billing"],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: {
                      oneOf: [{ $ref: "#/components/schemas/Subscription" }, { type: "null" }],
                    },
                    meta: {
                      type: "object",
                      properties: { plan: { type: "string" } },
                    },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
    },
    "/invoices": {
      get: {
        summary: "List invoices for the calling tenant",
        description:
          "Paginated, descending by `created_at`. Use `?limit` (1–100, default 25), `?offset` (default 0), and optional `?status=pending|paid|failed|refunded`.",
        tags: ["Billing"],
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0 } },
          {
            name: "status",
            in: "query",
            schema: { type: "string", enum: ["pending", "paid", "failed", "refunded"] },
          },
        ],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: { type: "array", items: { $ref: "#/components/schemas/Invoice" } },
                    meta: {
                      type: "object",
                      properties: {
                        limit: { type: "integer" },
                        offset: { type: "integer" },
                        count: { type: "integer" },
                      },
                    },
                  },
                },
              },
            },
          },
          "400": {
            description: "Invalid query parameters",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
    },
    "/billing/providers/available": {
      get: {
        summary: "List per-gateway availability for the calling tenant",
        description:
          "Returns each gateway with `configured`, `allowed`, `preferred`, and `offerable` flags. A gateway is offerable iff it has env credentials AND fits the tenant's billing mode.",
        tags: ["Billing"],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/ProviderAvailability" },
                    },
                    meta: {
                      type: "object",
                      properties: {
                        mode: { $ref: "#/components/schemas/BillingMode" },
                        mode_label: { type: "string" },
                        preferred_gateways: { type: "array", items: { type: "string" } },
                      },
                    },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
    },
    "/billing/settings": {
      get: {
        summary: "Get tenant billing settings",
        description: "Returns the current mode and preferred gateways for the calling tenant.",
        tags: ["Billing"],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: { $ref: "#/components/schemas/BillingSettings" },
                    meta: {
                      type: "object",
                      properties: {
                        available_modes: { type: "array" },
                        gateway_classification: { type: "object" },
                      },
                    },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
      put: {
        summary: "Update tenant billing settings",
        description:
          "Updates mode and/or preferred gateways. Requires the API key to carry `billing:manage` or `*` scope.",
        tags: ["Billing"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  mode: { $ref: "#/components/schemas/BillingMode" },
                  preferred_gateways: { type: "array", items: { type: "string" } },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Updated",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { data: { $ref: "#/components/schemas/BillingSettings" } },
                },
              },
            },
          },
          "400": {
            description: "Invalid input",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
          "403": {
            description: "Insufficient scope on the API key",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
          "422": {
            description: "Preferred gateways conflict with the chosen mode",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
    },
    "/permissions": {
      get: {
        summary: "Discover the RBAC matrix",
        description:
          "Returns the role list, the permission list, and the role→permissions mapping. Useful for SDKs that want to render permission UIs without hardcoding the matrix.",
        tags: ["Identity"],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: {
                      type: "object",
                      properties: {
                        roles: { type: "array", items: { $ref: "#/components/schemas/Role" } },
                        permissions: {
                          type: "array",
                          items: { $ref: "#/components/schemas/Permission" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      },
    },
  },
} as const;

export async function GET() {
  return NextResponse.json(SPEC, {
    headers: {
      ...corsHeaders(),
      // Spec is immutable per deploy — cache hard at the edge.
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}
