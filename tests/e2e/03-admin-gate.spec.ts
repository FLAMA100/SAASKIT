import { expect, test } from "@playwright/test";

/**
 * E2E test 03 — Admin panel access control.
 *
 * Proves that the platform admin panel is invisible (404) to non-admin users
 * and fully accessible to super-admins. This is the user-facing equivalent of
 * the curl-based smoke test from Phase 6 — it confirms the same boundary
 * holds when navigating through a real browser.
 */

// Each test in this file logs in as a different user. Without isolation,
// the second test inherits the first test's session cookie and ends up
// "already signed in" when it tries to sign in as a different user.
test.beforeEach(async ({ context, page }) => {
  await context.clearCookies();
  // Better Auth's client also stashes session metadata in localStorage.
  // Clearing it requires being on a page with that origin first.
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
});

test("non-admin user gets 404 on every /admin route", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill("demo@saaskit.local");
  await page.getByLabel(/password/i).fill("demo1234");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard/);

  for (const path of ["/admin", "/admin/tenants", "/admin/users", "/admin/audit"]) {
    const response = await page.goto(path);
    expect(response?.status(), `${path} should 404 for non-admin`).toBe(404);
  }
});

test("super-admin sees the platform overview and can navigate", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill("admin@saaskit.local");
  await page.getByLabel(/password/i).fill("admin1234");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/(dashboard|onboarding)/, { timeout: 10_000 });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Platform overview/i);

  // The admin chrome should show the "Admin Mode" badge
  await expect(page.getByText(/admin mode/i)).toBeVisible();

  // Navigate to tenants and back
  await page
    .getByRole("link", { name: /tenants/i })
    .first()
    .click();
  await page.waitForURL(/\/admin\/tenants/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Tenants/i);
});
