"use client";

import { createAuthClient } from "better-auth/react";

/**
 * Browser-side auth client.
 *
 * Better Auth exposes methods (signIn, signUp, forgetPassword, etc.) via a
 * Proxy. Destructuring strips the Proxy and breaks both the runtime and the
 * TypeScript types — so we export the client directly. Use it like:
 *
 *   await authClient.signIn.email({ email, password });
 *   await authClient.signUp.email({ ... });
 *   const { data } = authClient.useSession();
 */
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
});
