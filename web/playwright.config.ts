import { defineConfig, devices } from "@playwright/test";

// Default target: the mock build (VITE_API_MOCK=1) served by `vite preview`, started here.
// Set E2E_BASE_URL to run the same checks against a real deployment instead; mock-only cases then skip.
const externalBaseUrl = process.env.E2E_BASE_URL;
const PORT = 4174;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: externalBaseUrl ?? `http://localhost:${PORT}`,
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "smoke",
      testIgnore: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    {
      name: "screenshots",
      testMatch: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: `VITE_API_MOCK=1 npx vite build --outDir dist-mock --logLevel warn && npx vite preview --outDir dist-mock --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
