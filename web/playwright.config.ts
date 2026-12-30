import { defineConfig, devices } from "@playwright/test";

/** Four ports in a row: the site, one free request, no key, and the stand-in for the AI service. */
const PORT = Number(process.env.E2E_PORT ?? 4962);
const AI = PORT + 3;
const site = (port: number, env: Record<string, string> = {}) => ({
  command: `npx next start -p ${port}`,
  url: `http://localhost:${port}/api/live`,
  reuseExistingServer: false,
  env: {
    LLM_BASE_URL: `http://127.0.0.1:${AI}/v1`,
    LLM_API_KEY: "not-a-real-key",
    LLM_MODEL: "fake",
    APP_NAME: "brandcheck",
    QUOTA_MEMORY_OK: "1",
    LIMIT_PER_VISITOR: "1000",
    LIMIT_PER_DAY: "1000",
    ...env,
  },
});

/** Runs against `next build`. One server as usual, one with a single free request, one without a key. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, locale: "en-GB", timezoneId: "Europe/Berlin" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "phone",
      use: { ...devices["Desktop Chrome"], viewport: { width: 360, height: 740 }, hasTouch: true },
    },
  ],
  webServer: [
    { command: "node e2e/fake-ai.mjs", port: AI, env: { PORT: String(AI) } },
    site(PORT),
    site(PORT + 1, { LIMIT_PER_VISITOR: "1" }),
    site(PORT + 2, { LLM_API_KEY: "" }),
  ],
});
