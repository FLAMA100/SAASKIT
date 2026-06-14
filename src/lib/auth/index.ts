import { env, features } from "@/env";
import { db } from "@/lib/db";
import * as dbSchema from "@/lib/db/schema";
import { sendEmail } from "@/lib/email";
import { resetPasswordTemplate, verifyEmailTemplate } from "@/lib/email/templates";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";

/**
 * Better Auth configuration.
 *
 * Choices:
 *  - Email/password is always enabled.
 *  - OAuth providers are conditionally enabled based on env presence —
 *    so the app boots cleanly without those keys.
 *  - Email verification is required before dashboard access (enforced in middleware + layout).
 *  - Password reset uses Better Auth's built-in flow with our email transport.
 *  - The Drizzle adapter receives our plural-named schema via explicit mapping.
 *  - `nextCookies()` plugin handles Next.js cookie semantics on the server.
 *
 * Custom user fields:
 *  - activeTenantId: cached pointer to the tenant the user is currently working in
 *  - isSuperAdmin:   platform-level admin flag (separate from tenant role)
 */
export const auth = betterAuth({
  appName: "SaaSKit",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,

  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: dbSchema.users,
      session: dbSchema.sessions,
      account: dbSchema.accounts,
      verification: dbSchema.verifications,
    },
  }),

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false, // We enforce in middleware/layout instead, gives flexibility
    minPasswordLength: 8,
    maxPasswordLength: 128,
    sendResetPassword: async ({ user, url }) => {
      const { subject, html } = resetPasswordTemplate({ url, name: user.name });
      await sendEmail({ to: user.email, subject, html });
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      const { subject, html } = verifyEmailTemplate({ url, name: user.name });
      await sendEmail({ to: user.email, subject, html });
    },
  },

  // Conditionally include OAuth providers — they crash Better Auth if both
  // ID and secret aren't set, so include only complete pairs.
  socialProviders: {
    ...(features.googleOAuth && {
      google: {
        // biome-ignore lint/style/noNonNullAssertion: features.googleOAuth gates this branch
        clientId: env.GOOGLE_CLIENT_ID!,
        // biome-ignore lint/style/noNonNullAssertion: features.googleOAuth gates this branch
        clientSecret: env.GOOGLE_CLIENT_SECRET!,
      },
    }),
    ...(features.githubOAuth && {
      github: {
        // biome-ignore lint/style/noNonNullAssertion: features.githubOAuth gates this branch
        clientId: env.GITHUB_CLIENT_ID!,
        // biome-ignore lint/style/noNonNullAssertion: features.githubOAuth gates this branch
        clientSecret: env.GITHUB_CLIENT_SECRET!,
      },
    }),
  },

  user: {
    additionalFields: {
      activeTenantId: { type: "string", required: false, defaultValue: null },
      isSuperAdmin: { type: "boolean", required: false, defaultValue: false },
    },
    changeEmail: { enabled: false }, // Disabled in v1 — adds complexity without clear value
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh once per day
    cookieCache: { enabled: true, maxAge: 60 * 5 }, // 5 min in-memory cache, kills the per-request DB hit
  },

  trustedOrigins: [env.BETTER_AUTH_URL, env.NEXT_PUBLIC_APP_URL].filter(Boolean),

  /**
   * Better Auth ships a built-in rate limiter (10 requests / 60s by default)
   * that fires on /sign-in, /sign-up, etc. In production this is desirable
   * — combined with our `auth` Upstash limiter it's defence-in-depth.
   * Set `DISABLE_AUTH_RATELIMIT=true` for E2E test runs (or local dev where
   * the same loopback IP would otherwise quickly trip the limit).
   * In production, leave it unset.
   */
  rateLimit: {
    enabled: process.env.DISABLE_AUTH_RATELIMIT !== "true",
  },

  // nextCookies must be the last plugin — handles cookie set/delete in Next.js Server Actions.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
