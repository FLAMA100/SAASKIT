import { expect, test } from "@playwright/test";

/**
 * E2E test 01 — Authentication flows.
 *
 * Covers:
 *   - The marketing landing page loads and links to register
 *   - A new user can register
 *   - After register, they're routed to onboarding
 *   - Demo credentials sign in and land on the dashboard
 *
 * Design notes:
 *   - Each test gets a unique email (timestamp suffix) so re-runs don't clash
 *   - Tests don't depend on each other; each starts from `/`
 *   - We rely on the seeded demo account for the sign-in test
 */

// Each test is a separate session — start with a clean cookie jar so that
// "log in as demo" doesn't accidentally see a previous test's session.
test.beforeEach(async ({ context, page }) => {
  await context.clearCookies();
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
});

test("landing page renders and the primary CTAs are present", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText(/SaaS starter/i);

  const getStartedLinks = page.getByRole("link", { name: /get started/i });
  await expect(getStartedLinks.first()).toBeVisible();

  await expect(page.getByRole("link", { name: /pricing/i }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /docs/i }).first()).toBeVisible();
});

test("a brand new user can register and arrives at onboarding", async ({ page }) => {
  const email = `e2e+${Date.now()}@saaskit.local`;
  const password = "supersecret123";

  await page.goto("/register");

  await page.getByLabel(/name/i).fill("E2E User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);

  await page.getByRole("button", { name: /create account/i }).click();

  // After register, a fresh user has no tenant → routed to /onboarding
  await page.waitForURL(/\/(onboarding|verify-email)/, { timeout: 10_000 });
  expect(page.url()).toMatch(/\/(onboarding|verify-email)/);
});

test("the seeded demo user can sign in and reach the dashboard", async ({ page }) => {
  await page.goto("/login");

  await page.getByLabel(/email/i).fill("demo@saaskit.local");
  await page.getByLabel(/password/i).fill("demo1234");

  await page.getByRole("button", { name: /sign in/i }).click();

  await page.waitForURL(/\/dashboard/, { timeout: 10_000 });

  // The dashboard overview shows the workspace name and "Welcome back"
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Welcome back/i);
});
