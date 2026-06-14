import { type NextRequest, NextResponse } from "next/server";

/**
 * Edge middleware — fast cookie-only auth check.
 *
 * Why only check the cookie, not the full session?
 *   Edge runtime can't talk to Postgres directly. A full session check
 *   would require a fetch back to /api/auth/get-session on every request.
 *   Reading the signed cookie is enough to know "is there a session at
 *   all?" — the dashboard layout (server component) does the proper
 *   email-verified + tenant checks with full DB access.
 *
 * Public routes always pass through. Auth routes always pass through
 * (the auth handler manages its own session logic).
 */

const PUBLIC_ROUTES = new Set([
  "/",
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/about",
  "/pricing",
  "/docs",
  "/accept-invite",
]);

const PUBLIC_PREFIXES = ["/api/auth/", "/api/health", "/api/v1/", "/api/webhooks/"];

// Better Auth's default session cookie. Production uses __Secure-* prefix.
const SESSION_COOKIE_NAMES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

function isPublic(pathname: string): boolean {
  if (PUBLIC_ROUTES.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

function hasSessionCookie(req: NextRequest): boolean {
  return SESSION_COOKIE_NAMES.some((name) => Boolean(req.cookies.get(name)?.value));
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isPublic(pathname)) return NextResponse.next();

  if (!hasSessionCookie(req)) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Run on everything except Next.js internals and static assets.
    "/((?!_next/static|_next/image|favicon.svg|robots.txt|sitemap.xml|.*\\..*).*)",
  ],
};
