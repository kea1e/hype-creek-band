import { defineConfig } from '@playwright/test';
import { headlessShell } from './scripts/headless-shell.mjs';

// Isolated chrome-headless-shell from ~/Library/Caches/ms-playwright; never Google Chrome.app.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: false,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: process.env.QA_URL || 'http://127.0.0.1:4325',
    launchOptions: { executablePath: headlessShell() },
    // Keep tests hermetic and never touch the real booking form.
    serviceWorkers: 'block',
  },
  webServer: process.env.QA_URL ? undefined : {
    command: 'npx astro preview --host 127.0.0.1 --port 4325',
    url: 'http://127.0.0.1:4325',
    reuseExistingServer: true,
    timeout: 30_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
});
