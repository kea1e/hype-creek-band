import { defineConfig } from '@playwright/test';
import { headlessShell } from './scripts/headless-shell.mjs';

// Isolated TEST build only (FEED_FIXTURES=1 into dist-fixture/, served on 4326).
// Run with: npm run test:fixtures. Never points at the normal dist/ or the review preview.
export default defineConfig({
  testDir: 'tests/e2e-fixtures',
  timeout: 45_000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4326',
    launchOptions: { executablePath: headlessShell() },
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'node scripts/serve-static.mjs dist-fixture 4326',
    url: 'http://127.0.0.1:4326',
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
});
