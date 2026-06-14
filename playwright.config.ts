import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3000);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  /* Match the unit-test convention */
  fullyParallel: false, // E2E tests share a database; serial is safer
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",

  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 5_000,
    navigationTimeout: 15_000,
  },

  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],

  /**
   * If E2E_BASE_URL points at an already-running server (CI), don't try to
   * boot one. Locally, spin up the standalone production server — testing
   * against `next dev` is unreliable because of HMR-related races.
   *
   * `DISABLE_AUTH_RATELIMIT=true` so the test runner's rapid-fire logins
   * from a single loopback origin don't trip Better Auth's built-in
   * per-IP rate limiter. The application's own Upstash limiter (gated by
   * env) remains effective in production.
   */
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node .next/standalone/server.js",
        port: PORT,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
        env: { DISABLE_AUTH_RATELIMIT: "true" },
      },
});
