import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/**
 * Single source of truth for environment variables.
 *
 * Fails loudly at startup if anything is missing or malformed — not deep
 * inside a request handler. Lesson from the previous build: silent env
 * issues are the slowest bugs to diagnose.
 *
 * Usage:
 *   import { env } from "@/env"
 *   env.DATABASE_URL  // typed, validated, autocompleted
 */
export const env = createEnv({
  server: {
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    DATABASE_URL: z.string().url(),

    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.string().url(),

    // Optional OAuth — providers conditionally enabled if both keys present.
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),

    // Optional email — falls back to console transport in dev if missing.
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("SaaSKit <onboarding@example.com>"),

    // Optional Redis — rate limiter fails open if absent.
    UPSTASH_REDIS_REST_URL: z.string().url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

    // Active billing provider — defaults to Monetbil (easiest setup).
    BILLING_PROVIDER: z
      .enum(["monetbil", "mtn_momo", "cinetpay", "campay", "paypal", "lemon_squeezy"])
      .default("monetbil"),

    // Gateway credentials — all optional individually so dev can run without
    // any of them; the active provider validates its own keys at request time.
    MONETBIL_SERVICE_KEY: z.string().optional(),
    MONETBIL_SERVICE_SECRET: z.string().optional(),
    MTN_MOMO_PRIMARY_KEY: z.string().optional(),
    MTN_MOMO_USER_ID: z.string().optional(),
    MTN_MOMO_API_KEY: z.string().optional(),
    MTN_MOMO_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
    CINETPAY_API_KEY: z.string().optional(),
    CINETPAY_SITE_ID: z.string().optional(),
    CAMPAY_USERNAME: z.string().optional(),
    CAMPAY_PASSWORD: z.string().optional(),
    CAMPAY_WEBHOOK_KEY: z.string().optional(),
    CAMPAY_ENV: z.enum(["demo", "production"]).default("demo"),
    PAYPAL_CLIENT_ID: z.string().optional(),
    PAYPAL_CLIENT_SECRET: z.string().optional(),
    // The Webhook ID from the PayPal dashboard (Apps & Credentials → your app →
    // Webhooks). REQUIRED for webhook signature verification — it is NOT the
    // client ID. Without it, PayPal's verify-webhook-signature endpoint can
    // never return SUCCESS and all PayPal webhooks are rejected.
    PAYPAL_WEBHOOK_ID: z.string().optional(),
    PAYPAL_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
    LEMON_SQUEEZY_API_KEY: z.string().optional(),
    LEMON_SQUEEZY_WEBHOOK_SECRET: z.string().optional(),
    LEMON_SQUEEZY_STORE_ID: z.string().optional(),

    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.string().url(),
  },
  // In Next.js, only NEXT_PUBLIC_* vars are available client-side.
  // The runtimeEnv below is the bridge.
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    BILLING_PROVIDER: process.env.BILLING_PROVIDER,
    MONETBIL_SERVICE_KEY: process.env.MONETBIL_SERVICE_KEY,
    MONETBIL_SERVICE_SECRET: process.env.MONETBIL_SERVICE_SECRET,
    MTN_MOMO_PRIMARY_KEY: process.env.MTN_MOMO_PRIMARY_KEY,
    MTN_MOMO_USER_ID: process.env.MTN_MOMO_USER_ID,
    MTN_MOMO_API_KEY: process.env.MTN_MOMO_API_KEY,
    MTN_MOMO_ENV: process.env.MTN_MOMO_ENV,
    CINETPAY_API_KEY: process.env.CINETPAY_API_KEY,
    CINETPAY_SITE_ID: process.env.CINETPAY_SITE_ID,
    CAMPAY_USERNAME: process.env.CAMPAY_USERNAME,
    CAMPAY_PASSWORD: process.env.CAMPAY_PASSWORD,
    CAMPAY_WEBHOOK_KEY: process.env.CAMPAY_WEBHOOK_KEY,
    CAMPAY_ENV: process.env.CAMPAY_ENV,
    PAYPAL_CLIENT_ID: process.env.PAYPAL_CLIENT_ID,
    PAYPAL_CLIENT_SECRET: process.env.PAYPAL_CLIENT_SECRET,
    PAYPAL_WEBHOOK_ID: process.env.PAYPAL_WEBHOOK_ID,
    PAYPAL_ENV: process.env.PAYPAL_ENV,
    LEMON_SQUEEZY_API_KEY: process.env.LEMON_SQUEEZY_API_KEY,
    LEMON_SQUEEZY_WEBHOOK_SECRET: process.env.LEMON_SQUEEZY_WEBHOOK_SECRET,
    LEMON_SQUEEZY_STORE_ID: process.env.LEMON_SQUEEZY_STORE_ID,
    LOG_LEVEL: process.env.LOG_LEVEL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
  emptyStringAsUndefined: true,
  skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
});

/** Convenience helpers for conditional features. */
export const features = {
  googleOAuth: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  githubOAuth: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
  email: Boolean(env.RESEND_API_KEY),
  rateLimit: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
} as const;
