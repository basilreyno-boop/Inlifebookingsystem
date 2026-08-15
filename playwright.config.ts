import { defineConfig, devices } from "@playwright/test";

/** Port the end-to-end suite runs its own server on, kept clear of `npm run dev`. */
const PORT = Number(process.env.E2E_PORT ?? 3210);
const baseURL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  // The suite books real slots against a shared database, so parallel workers
  // would race each other for the same times.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? "line" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Some environments ship a Chromium build that does not match the one
        // this Playwright version would download. Setting CHROMIUM_PATH points
        // the suite at that binary instead of requiring `playwright install`.
        ...(process.env.CHROMIUM_PATH
          ? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } }
          : {}),
      },
    },
  ],
  webServer: {
    // Reseeds first so every run starts from the same known data.
    command: `npm run db:reset && npx next build && npx next start -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    stdout: "pipe",
  },
});
