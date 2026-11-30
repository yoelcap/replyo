import { defineConfig, devices } from "@playwright/test";
import { BASE_URL, DEMO, E2E_PORT, MOCK_ANTHROPIC_PORT, MOCK_ANTHROPIC_URL, MODELS, localSupabase } from "./tests/e2e/env";

const supabase = localSupabase();

/**
 * Environment of the app under test. Every variable the app reads is set
 * explicitly so nothing leaks in from a developer's .env.local (process env
 * wins over .env files in Next.js). NEXT_PUBLIC_* values are inlined at build
 * time, which is why the E2E server builds the app itself.
 */
const appEnv: Record<string, string> = {
  NEXT_PUBLIC_SITE_URL: BASE_URL,
  NEXT_PUBLIC_SUPABASE_URL: supabase.url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: supabase.anonKey,
  SUPABASE_SERVICE_ROLE_KEY: supabase.serviceRoleKey,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  ANTHROPIC_API_KEY: "e2e-fake-key",
  ANTHROPIC_BASE_URL: MOCK_ANTHROPIC_URL,
  ANTHROPIC_MODEL_COMPLEX: MODELS.complex,
  ANTHROPIC_MODEL_SIMPLE: MODELS.simple,
  AI_USER_MINUTE_LIMIT: "20",
  AI_USER_DAILY_LIMIT: "30",
  AI_DEMO_DAILY_LIMIT: "50",
  AI_GLOBAL_DAILY_LIMIT: "500",
  DEMO_USER_EMAIL: DEMO.email,
  DEMO_USER_PASSWORD: DEMO.password,
  NEXT_TELEMETRY_DISABLED: "1",
};

// E2E_DEV=1 uses `next dev` for quick local iteration; the default (and CI)
// tests the production build.
const appCommand = process.env.E2E_DEV
  ? `npx next dev -p ${E2E_PORT}`
  : `npx next build && npx next start -p ${E2E_PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }], ["list"]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    locale: "es-ES",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /screenshots\.spec\.ts/,
    },
    // README screenshots (`npm run screenshots`), not part of the test suite.
    ...(process.env.SCREENSHOTS
      ? [
          {
            name: "screenshots",
            use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
            testMatch: /screenshots\.spec\.ts/,
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: "node tests/e2e/mock-anthropic.mjs",
      url: `${MOCK_ANTHROPIC_URL}/health`,
      env: { MOCK_ANTHROPIC_PORT: String(MOCK_ANTHROPIC_PORT) },
      reuseExistingServer: false,
      stdout: "ignore",
    },
    {
      command: appCommand,
      url: BASE_URL,
      env: appEnv,
      // Never reuse: a server on this port might be pointing at production.
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
