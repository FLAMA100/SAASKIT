import { expect, test } from "@playwright/test";

/**
 * E2E test 02 — API key lifecycle.
 *
 * Covers the complete dashboard → API integration flow:
 *   1. Sign in as demo user
 *   2. Navigate to API Keys
 *   3. Create a key and capture the one-time-revealed value
 *   4. Use that key to call /api/v1/me — must 200
 *   5. Revoke the key in the UI
 *   6. Use the revoked key — must 401
 *
 * This is the single most important E2E test in the project: it proves the
 * trust chain from session-authenticated dashboard action through to public
 * API authentication, including revocation propagation.
 */

test.beforeEach(async ({ context, page }) => {
  await context.clearCookies();
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
});

test("create, use, and revoke an API key end-to-end", async ({ page, request }) => {
  // Sign in
  await page.goto("/login");
  await page.getByLabel(/email/i).fill("demo@saaskit.local");
  await page.getByLabel(/password/i).fill("demo1234");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard/);

  // Navigate to API keys page
  await page.goto("/dashboard/api-keys");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/API Keys/i);

  // Open create modal
  await page.getByRole("button", { name: /create API key/i }).click();
  const modal = page.getByRole("dialog", { name: /create api key/i });
  await expect(modal).toBeVisible();

  const keyName = `e2e-${Date.now()}`;
  await modal.getByLabel(/name/i).fill(keyName);
  await modal.getByRole("button", { name: /create key/i }).click();

  // Reveal modal appears with the raw key
  const revealModal = page.getByRole("dialog", { name: /save your api key/i });
  await expect(revealModal).toBeVisible({ timeout: 5_000 });

  // The raw key is in a font-mono block. Pull it via DOM rather than
  // relying on locale-specific labels.
  const rawKey = await revealModal.locator("div.font-mono").innerText();
  expect(rawKey).toMatch(/^sk_(live|test)_[A-Za-z0-9_-]+$/);

  // Confirm "I've saved my key" and close
  await revealModal.getByRole("checkbox").check();
  await revealModal.getByRole("button", { name: /done/i }).click();

  // Use the key against the public API — should succeed
  const okResponse = await request.get("/api/v1/me", {
    headers: { Authorization: `Bearer ${rawKey}` },
  });
  expect(okResponse.status()).toBe(200);
  const okBody = (await okResponse.json()) as {
    api_key: { name: string };
    tenant: { slug: string };
  };
  expect(okBody.api_key.name).toBe(keyName);
  expect(okBody.tenant.slug).toBe("acme-demo");

  // Revoke the key in the UI
  page.on("dialog", (d) => d.accept()); // confirm() prompt
  await page.getByText(keyName).first().scrollIntoViewIfNeeded();
  await page
    .getByRole("listitem")
    .filter({ hasText: keyName })
    .getByRole("button", { name: /revoke/i })
    .click();

  // Wait for the row to leave the active list (it moves to "Revoked keys")
  await expect(page.locator("ul").first().getByText(keyName, { exact: true })).not.toBeVisible({
    timeout: 5_000,
  });

  // Use the revoked key — must 401
  const revokedResponse = await request.get("/api/v1/me", {
    headers: { Authorization: `Bearer ${rawKey}` },
  });
  expect(revokedResponse.status()).toBe(401);
  const errBody = (await revokedResponse.json()) as { error: { code: string } };
  expect(errBody.error.code).toBe("invalid_credentials");
});
