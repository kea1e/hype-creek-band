import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

// TEST FIXTURE build only: fictional feed data (tests/fixtures/feeds) with the browser clock pinned,
// so the nine-tile grid and the rolling 30-day calendar can be checked deterministically.
// Fixture refresh: 2027-03-01T11:17Z. VIEW is the next day; STALE_VIEW is 9 days later.
const VIEW = new Date('2027-03-02T18:00:00Z');
const STALE_VIEW = new Date('2027-03-10T12:00:00Z');
const SHOTS = 'docs/internal/refinement-2026-12-28/screens';

async function open(page: Page, at: Date, path = '/') {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.clock.setFixedTime(at);
  await page.goto(path);
}
const visibleTitles = (page: Page) =>
  page.locator('[data-feed="calendar"] li[data-ev-start]').evaluateAll((els) => els.filter((e) => !(e as HTMLElement).hidden).map((e) => e.querySelector('strong')!.textContent!));

test('fixture build is labeled as a test build', async ({ page }) => {
  await open(page, VIEW);
  await expect(page.locator('.fixture-banner')).toContainText('TEST FIXTURE BUILD');
});

test('Instagram: latest nine as a 3 x 3 grid', async ({ page }, info) => {
  await open(page, VIEW, '/#latest');
  const ig = page.locator('[data-feed="instagram"]');
  await expect(ig).toHaveAttribute('data-state', 'live');
  await expect(ig.locator('.status')).toHaveText('Live from Instagram');
  const tiles = ig.locator('[data-ig-grid] > li');
  await expect(tiles).toHaveCount(9);
  for (const width of info.project.name === 'phone' ? [390, 320] : [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(100);
    const rows = await tiles.evaluateAll((els) => {
      const tops = new Map<number, number>();
      for (const e of els) { const t = Math.round(e.getBoundingClientRect().top); tops.set(t, (tops.get(t) || 0) + 1); }
      return [...tops.values()];
    });
    expect(rows, `3 x 3 at ${width}px`).toEqual([3, 3, 3]);
  }
  for (const a of await ig.locator('[data-ig-grid] a').all()) {
    await expect(a).toHaveAttribute('target', '_blank');
    await expect(a).toHaveAttribute('rel', 'noopener');
    await expect(a).toHaveAttribute('href', /^https:\/\/www\.instagram\.com\//);
  }
  await mkdir(SHOTS, { recursive: true });
  await page.setViewportSize(info.project.name === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
  await ig.scrollIntoViewIfNeeded();
  await page.locator('#latest').screenshot({ path: `${SHOTS}/fixture-${info.project.name}-instagram-9.png` });
});

test('fewer posts render as they are, never padded', async ({ page }) => {
  await open(page, VIEW, '/test-fixtures/few/');
  await expect(page.locator('[data-ig-grid] > li')).toHaveCount(5);
  await expect(page.locator('[data-ig-grid]')).toHaveAttribute('data-count', '5');
  // a live calendar with nothing public shows the honest empty line
  await expect(page.locator('[data-cal-empty]')).toBeVisible();
  await expect(page.locator('[data-cal-empty]')).toContainText('No public shows');
});

test('calendar: rolling 30 days from the moment of viewing', async ({ page }, info) => {
  await open(page, VIEW, '/#shows');
  const cal = page.locator('[data-feed="calendar"]');
  await expect(cal.locator('.status')).toHaveText('Live from the band calendar');
  await expect(cal).toHaveAttribute('data-shown', '5');
  expect(await visibleTitles(page)).toEqual([
    'TEST FIXTURE show B (tonight)',
    'TEST FIXTURE show C (all-day festival)',
    'TEST FIXTURE show D (after DST change)',
    'TEST FIXTURE show G (all-day, last day in window)',
    'TEST FIXTURE show E (29 days 23 hours out)',
  ]);
  // ended before viewing, and day 31 (timed and all-day), are hidden
  for (const id of ['A (ended', 'F (31', 'H (all-day, day 31']) await expect(cal.getByText(`TEST FIXTURE show ${id}`, { exact: false })).toBeHidden();
  await expect(cal).toContainText('Next 30 days');
  await expect(page.locator('[data-cal-coverage]')).toBeHidden();
  await mkdir(SHOTS, { recursive: true });
  await page.locator('#shows').screenshot({ path: `${SHOTS}/fixture-${info.project.name}-calendar-30d.png` });
});

test('calendar and Instagram read stale after 8 days; coverage gap is stated', async ({ page }, info) => {
  await open(page, STALE_VIEW, '/#shows');
  const cal = page.locator('[data-feed="calendar"]');
  await expect(cal.locator('[data-feed-status]')).toHaveText('Last update is over 8 days old');
  await expect(cal.locator('[data-feed-status]')).toHaveAttribute('data-state', 'stale');
  await expect(page.locator('[data-feed="instagram"] [data-feed-status]')).toHaveText('Last update is over 8 days old');
  await expect(page.locator('[data-cal-coverage]')).toBeVisible();
  await expect(page.locator('[data-cal-coverage]')).toContainText('Apr 8, 2027');
  expect(await visibleTitles(page)).not.toContain('TEST FIXTURE show B (tonight)');
  await page.locator('#shows').screenshot({ path: `${SHOTS}/fixture-${info.project.name}-calendar-stale.png` });
});

test('without JavaScript the fetched list shows with its as-of date', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.goto('/#shows');
  await expect(page.locator('[data-feed="calendar"] li[data-ev-start]')).toHaveCount(8);
  await expect(page.locator('[data-feed="calendar"]')).toContainText('dates as of Mar 1, 2027');
  await ctx.close();
});
