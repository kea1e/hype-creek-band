import { test, expect, type Page } from '@playwright/test';

// Block third-party network: YouTube (hero falls back to the original loop), Google Forms (never submit),
// Instagram. Records any attempt so tests can assert the booking form was never requested.
async function hermetic(page: Page) {
  const external: string[] = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => { external.push(route.request().url()); return route.abort(); });
  return external;
}
const isPhone = (testInfo: { project: { name: string } }) => testInfo.project.name === 'phone';

test('no horizontal overflow and no runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await hermetic(page);
  await page.goto('/');
  for (const y of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => scrollTo(0, document.documentElement.scrollHeight * f), y);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('hero expands with normal scroll and never traps navigation', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  const hero = page.locator('[data-hero]');
  await expect(hero).toHaveClass(/is-scrub/);
  const w0 = await page.locator('[data-hero-frame]').evaluate((el) => el.getBoundingClientRect().width);
  const span = await hero.evaluate((el) => el.offsetHeight - innerHeight);
  await page.evaluate((y) => scrollTo(0, y), Math.round(span / 2));
  await page.waitForTimeout(150);
  const pMid = Number(await hero.getAttribute('data-progress'));
  expect(pMid).toBeGreaterThan(0.3);
  expect(pMid).toBeLessThan(0.7);
  await page.evaluate((y) => scrollTo(0, y), span);
  await page.waitForTimeout(150);
  expect(await hero.getAttribute('data-progress')).toBe('1.000');
  const w1 = await page.locator('[data-hero-frame]').evaluate((el) => el.getBoundingClientRect().width);
  expect(w1).toBeGreaterThan(w0 * 1.3);
  // Keep scrolling past the hero: nothing pulls us back to the top
  await page.evaluate((y) => scrollTo(0, y + 600), span);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(span);
  // Keyboard: End reaches the booking section
  await page.evaluate(() => scrollTo(0, 0));
  await page.keyboard.press('End');
  await expect(page.locator('#book')).toBeInViewport({ timeout: 5000 });
});

test('wheel scrolling moves the page from the top (desktop)', async ({ page }, info) => {
  test.skip(isPhone(info), 'wheel is desktop-only');
  await hermetic(page);
  await page.goto('/');
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(300);
});

test('anchor navigation reaches sections', async ({ page }, info) => {
  await hermetic(page);
  await page.goto('/');
  if (isPhone(info)) {
    await page.click('[data-menu]');
    await page.click('[data-nav] a[href="#shows"]');
  } else {
    await page.click('[data-nav] a[href="#shows"]');
  }
  await expect(page.locator('#shows h2')).toBeInViewport({ timeout: 5000 });
  await page.click('.site-header a.btn[href="#book"]');
  await expect(page.locator('#book h2')).toBeInViewport({ timeout: 5000 });
});

test('mobile menu opens, closes with Escape and returns focus', async ({ page }, info) => {
  test.skip(!isPhone(info), 'menu button only on phone layout');
  await hermetic(page);
  await page.goto('/');
  const btn = page.locator('[data-menu]');
  await expect(page.locator('[data-nav]')).toBeHidden();
  await btn.click();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-nav]')).toBeVisible();
  await expect(page.locator('[data-nav] a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-nav]')).toBeHidden();
  await expect(btn).toBeFocused();
});

test('hero footage plays muted, pauses on demand, falls back when YouTube is blocked', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  const video = page.locator('[data-hero-video]');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= 2 && !v.paused && v.muted), { timeout: 10000 }).toBe(true);
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentSrc)).toMatch(/media\/reel-(1280|640)\.(mp4|webm)$/);
  const toggle = page.locator('[data-hero-toggle]');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toContainText('Play footage');
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await toggle.click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
  // YouTube blocked here: the original loop must still be what is visible
  expect(await page.locator('[data-hero]').getAttribute('data-yt-state')).not.toBe('playing');
  await expect(video).toBeVisible();
});

test('reduced motion: static open stage, footage not autoplayed', async ({ browser }, info) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: isPhone(info) ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await hermetic(page);
  await page.goto('/');
  const hero = page.locator('[data-hero]');
  await expect(hero).not.toHaveClass(/is-scrub/);
  await expect(hero).toHaveAttribute('data-progress', 'static');
  await page.waitForTimeout(800);
  expect(await page.locator('[data-hero-video]').evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await expect(page.locator('[data-hero-toggle]')).toContainText('Play footage');
  expect(await page.locator('[data-hero]').getAttribute('data-yt-state')).toBeNull();
  await ctx.close();
});

test('booking paths are real and the form is never requested', async ({ page }) => {
  const external = await hermetic(page);
  await page.goto('/');
  const form = page.locator('#book a[href="https://forms.gle/7BTJm1ptHvGcbeki7"]');
  await expect(form).toHaveAttribute('target', '_blank');
  await expect(page.locator('#book a[href^="mailto:hypecreek@gmail.com"]').first()).toBeVisible();
  await expect(page.locator('#book a[href="tel:+16159051941"]')).toBeVisible();
  await expect(page.locator('#book')).toContainText('(615) 905-1941');
  await expect(page.locator('body')).not.toContainText('(757)');
  await expect(page.locator('#book')).toContainText('Review demo');
  expect(await page.locator('form').count()).toBe(0);
  expect(external.some((u) => /forms\.gle|docs\.google\.com\/forms/.test(u))).toBe(false);
});

test('calendar and Instagram show honest disconnected states, no fake dates', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  const cal = page.locator('[data-feed="calendar"]');
  await expect(cal).toHaveAttribute('data-state', 'disconnected');
  await expect(cal).toContainText('Calendar connection pending');
  expect(await cal.locator('li').count()).toBe(0);
  const ig = page.locator('[data-feed="instagram"]');
  await expect(ig).toContainText(/connection pending|Curated picks/);
  await expect(ig.locator('a[href^="https://www.instagram.com/hypecreekband"]')).toBeVisible();
});

test('event tabs switch with keyboard', async ({ page }) => {
  await hermetic(page);
  await page.goto('/#rooms');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(3);
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-corporate')).toBeVisible();
  await expect(page.locator('#panel-weddings')).toBeHidden();
});

test('YouTube facade swaps to the official player on click', async ({ page }) => {
  await hermetic(page);
  await page.goto('/#watch');
  const facade = page.locator('[data-yt-facade]').first();
  const id = await facade.getAttribute('data-yt-facade');
  await facade.click();
  await expect(page.locator(`#watch iframe[src*="youtube-nocookie.com/embed/${id}"]`)).toHaveCount(1);
});

test('keyboard: skip link is first and visible on focus', async ({ page }, info) => {
  test.skip(isPhone(info), 'keyboard focus order checked on desktop');
  await hermetic(page);
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.locator('.skip');
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
});
