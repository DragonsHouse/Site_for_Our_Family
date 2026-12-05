import { defineConfig, devices } from '@playwright/test';

// The extension build under test and the static server port can be overridden so an isolated build
// (see wxt.e2e.config.ts) is used instead of the default `.output`, which the installed extension may use.
const extensionDir = process.env.PLAYWRIGHT_EXTENSION_DIR ?? '.output/chrome-mv3';
const staticPort = process.env.PLAYWRIGHT_STATIC_PORT ?? '4176';
process.env.PLAYWRIGHT_DASHBOARD_URL ??= `http://127.0.0.1:${staticPort}/dashboard.html`;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /(real-backend|visible-concurrency)\.spec\.ts/u,
  outputDir: './playwright-results/real-backend',
  globalSetup: './tests/e2e/global-setup-real-backend.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  webServer: {
    command: `node tests/e2e/static-server.mjs "${extensionDir}" ${staticPort}`,
    url: `http://127.0.0.1:${staticPort}/dashboard.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'shared-assets-firefox',
      testMatch: /real-backend\.spec\.ts/u,
      grep: /SHARED ASSET:/u,
      use: { ...devices['Desktop Firefox'], viewport: { width: 1366, height: 768 } },
    },
    {
      name: 'real-backend-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } },
    },
  ],
});
