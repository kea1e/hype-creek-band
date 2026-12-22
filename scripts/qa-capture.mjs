// Visual QA capture: desktop + phone, hero start/mid/end, full page, menu open.
// Uses Playwright's isolated chrome-headless-shell only. Usage: node scripts/qa-capture.mjs [baseUrl] [outDir]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const url = process.argv[2] || 'http://127.0.0.1:4325/';
const out = process.argv[3] || 'docs/internal/opus-build/screens';
await mkdir(out, { recursive: true });

import { headlessShell } from './headless-shell.mjs';
const browser = await chromium.launch({ executablePath: headlessShell() });
console.log('browser', browser.version());
const views = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };

for (const [name, vp] of Object.entries(views)) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(name === 'desktop' ? 9000 : 1500);
  console.log(name, 'yt-state', await page.locator('[data-hero]').getAttribute('data-yt-state'));
  const heroH = await page.evaluate(() => { const h = document.querySelector('[data-hero]'); return h.offsetHeight - innerHeight; });
  for (const [label, f] of [['start', 0], ['mid', 0.5], ['end', 1]]) {
    await page.evaluate((y) => scrollTo(0, y), Math.round(heroH * f));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-hero-${label}.png` });
  }
  // Full page: settle reveals first
  await page.evaluate(() => document.querySelectorAll('.frame[data-reveal]').forEach((f) => f.classList.add('is-in')));
  // Walk the page so lazy images load, then return to top
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += 700) { await page.evaluate((yy) => scrollTo(0, yy), y); await page.waitForTimeout(120); }
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${name}-full.png`, fullPage: true });
  if (name === 'mobile') {
    await page.click('[data-menu]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/mobile-menu.png` });
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(name, { overflow, errors, heroScrub: heroH });
  await ctx.close();
}
await browser.close();
