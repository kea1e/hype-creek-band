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

test('hero footage plays muted; no pause button; Space and tap stop it and the stop persists', async ({ page }, info) => {
  await hermetic(page);
  await page.goto('/');
  const video = page.locator('[data-hero-video]');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= 2 && !v.paused && v.muted), { timeout: 10000 }).toBe(true);
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentSrc)).toMatch(/media\/reel-(1280|640|portrait)\.(mp4|webm)$/);
  const toggle = page.locator('[data-hero-toggle]');
  const frame = page.locator('[data-hero-frame]');
  // while playing: no button at all, only the stop hint
  await expect(toggle).toBeHidden();
  expect(await page.locator('[data-hero] button:visible').count()).toBe(0);
  await expect(page.locator('[data-hero-help]')).toBeVisible();
  await expect(frame).toHaveAttribute('aria-describedby', 'hero-motion-help');
  // keyboard: Space on the focused footage stops it; the stop persists after focus leaves
  await frame.focus();
  await page.keyboard.press('Space');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0); // Space did not scroll the page
  await frame.evaluate((f) => (f as HTMLElement).blur());
  await page.waitForTimeout(400);
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  // stopped: the Play-only button shows; pressing it plays and hides it again
  await expect(toggle).toBeVisible();
  await expect(toggle).toContainText('Play footage');
  await toggle.click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  await expect(toggle).toBeHidden();
  // pointer/touch: a tap on the stage (not on a link) stops it; tapping again restarts it
  const fb = (await frame.boundingBox())!;
  const tap = async () => { if (isPhone(info)) await page.touchscreen.tap(fb.x + fb.width / 2, fb.y + 8); else await page.mouse.click(fb.x + fb.width / 2, fb.y + 8); };
  await tap();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await tap();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  // links still work normally and never toggle the footage
  await page.locator('[data-hero] .hero__copy .btn').first().click();
  await expect(page.locator('#book h2')).toBeInViewport({ timeout: 5000 });
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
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

test('booking is form-only: one form link, no email, phone or direct-contact CTA anywhere', async ({ page }) => {
  const external = await hermetic(page);
  for (const route of ['/', '/media/']) {
    await page.goto(route);
    expect(await page.locator('a[href^="mailto:"], a[href^="tel:"]').count(), `${route} contact links`).toBe(0);
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/@gmail\.com|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|Email us/i);
    const ld = await page.locator('script[type="application/ld+json"]').textContent();
    expect(ld).not.toMatch(/"email"|"telephone"|"contactPoint"/);
  }
  await page.goto('/');
  const book = page.locator('#book');
  await expect(book.locator('h2')).toHaveText('Get hype.');
  // heading plus the one form button: no explanatory prose, lists or other contact routes
  expect(await book.locator('p, li, dl, address, form, input, textarea').count()).toBe(0);
  expect((await book.textContent())!.replace(/\s+/g, ' ').trim()).toBe('Get hype.Open the booking form (Google Forms, opens in a new tab)');
  const links = book.locator('a');
  await expect(links).toHaveCount(1);
  await expect(links.first()).toHaveAttribute('href', 'https://forms.gle/7BTJm1ptHvGcbeki7');
  await expect(links.first()).toHaveAttribute('target', '_blank');
  await expect(links.first()).toBeVisible();
  const box = await links.first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  // event panels offer only the booking path
  await expect(page.locator('.rooms__panel .btn-row a')).toHaveCount(3);
  expect(await page.locator('.rooms__panel .btn-row a').evaluateAll((as) => as.every((a) => a.getAttribute('href') === '#book'))).toBe(true);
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

// Regression (fixes batch 1): genre billing in "Your guests pick the next song" must not collide.
// Measured before the fix: inline spans at line-height 0.98 with mixed sizes produced 12-17 overlapping
// line fragments per viewport, separators starting rows, and items split across rows ("R&B" / "GROOVES").
async function billingGeometry(page: Page) {
  return page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>('#show .billing__item')];
    const frags = items.flatMap((it, i) => [...it.getClientRects()].map((r) => ({ i, top: r.top, bottom: r.bottom, left: r.left, right: r.right })));
    const overlaps: string[] = [];
    for (let a = 0; a < frags.length; a++) for (let b = a + 1; b < frags.length; b++) {
      const A = frags[a], B = frags[b];
      if (A.i === B.i) continue;
      const vy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
      const vx = Math.min(A.right, B.right) - Math.max(A.left, B.left);
      if (vy > 1 && vx > 1) overlaps.push(`${items[A.i].textContent!.trim()} × ${items[B.i].textContent!.trim()}`);
    }
    // a separator must never begin a visual row
    const seps = [...document.querySelectorAll<HTMLElement>('#show .billing__sep')];
    const rowStarts = seps.filter((s) => {
      const r = s.getBoundingClientRect();
      const item = s.closest('.billing__item')!;
      const rects = [...item.getClientRects()];
      return rects.length > 1 && Math.abs(r.top - rects[rects.length - 1].top) < 2 && Math.abs(r.left - rects[rects.length - 1].left) < 2;
    }).length;
    const box = document.querySelector('#show .billing')!.getBoundingClientRect();
    const outside = frags.filter((f) => f.right > box.right + 1 || f.left < box.left - 1).length;
    return { overlaps, rowStarts, outside, count: items.length };
  });
}

for (const zoom of [1, 2]) {
  test(`genre billing has no colliding rows (text zoom ${zoom * 100}%)`, async ({ page }) => {
    await hermetic(page);
    await page.goto('/#show');
    if (zoom !== 1) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(100);
      const g = await billingGeometry(page);
      expect(g.count, 'all seven genres render').toBe(7);
      expect(g.overlaps, `overlapping genre rows at ${width}px`).toEqual([]);
      expect(g.rowStarts, `separator starts a row at ${width}px`).toBe(0);
      expect(g.outside, `genre text escapes its column at ${width}px`).toBe(0);
    }
    await expect(page.locator('#show h2')).toHaveText('Your guests pick the next song');
  });
}

// Regression (fixes batch 1): the hero is the band's own silent loop only. No YouTube player, no audio,
// on load, after the hero CTA, or after pause/resume. The Watch section keeps user-initiated reels.
const YT_PLAYER = /youtube(-nocookie)?\.com\/(embed|iframe_api|s\/player)|googlevideo\.com/;

test('hero never loads a YouTube player (load, CTA, pause/resume)', async ({ page }) => {
  const external = await hermetic(page);
  await page.goto('/');
  await page.waitForTimeout(3000); // past any deferred load-time player
  await page.locator('[data-hero] .hero__copy .btn--ghost').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('[data-hero-frame]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  expect(await page.locator('[data-hero] iframe').count()).toBe(0);
  expect(external.filter((u) => YT_PLAYER.test(u))).toEqual([]);
  expect(await page.locator('[data-hero]').getAttribute('data-yt')).toBeNull();
});

test('hero stays silent through CTA and pause/resume', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  const video = page.locator('[data-hero-video]');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= 2 && !v.paused), { timeout: 10000 }).toBe(true);
  const silent = () => video.evaluate((v: HTMLVideoElement) => ({
    muted: v.muted,
    controls: v.controls,
    audioBytes: (v as any).webkitAudioDecodedByteCount ?? 0,
  }));
  expect(await silent()).toEqual({ muted: true, controls: false, audioBytes: 0 });
  // the hero CTA leads to the Watch section rather than starting any hero audio
  const cta = page.locator('[data-hero] .hero__copy .btn--ghost');
  await expect(cta).toHaveAttribute('href', '#watch');
  await cta.click();
  await expect(page.locator('#watch h2')).toBeInViewport({ timeout: 5000 });
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('[data-hero-frame]').focus();
  await page.keyboard.press('Space');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await page.keyboard.press('Space');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  await page.waitForTimeout(600);
  expect(await silent()).toEqual({ muted: true, controls: false, audioBytes: 0 });
  // no sound / unmute affordance anywhere in the hero
  expect(await page.locator('[data-hero]').getByRole('button', { name: /sound|unmute|audio|volume/i }).count()).toBe(0);
});

// Regression (fixes batch 1, polish): the footage pause control must never sit under the
// HYPE / CREEK wordmark, the hero copy or the header, at start / mid / full expansion, and must be
// the element actually hit at its centre with a ≥44px target. Before the fix it collided with
// CREEK at the phone start frame.
const HERO_SIZES = [
  { width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 768 },
  { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 360, height: 640 },
];
test('hero control spot (stop hint while playing, Play button while stopped) is clear of title, copy and header', async ({ page }, info) => {
  test.skip(isPhone(info), 'viewports are iterated explicitly inside this test');
  await hermetic(page);
  await page.goto('/');
  for (const mode of ['playing', 'stopped'] as const) {
  if (mode === 'stopped') { await page.locator('[data-hero-frame]').focus(); await page.keyboard.press('Space'); await page.locator('[data-hero-frame]').evaluate((f) => (f as HTMLElement).blur()); }
  for (const vp of HERO_SIZES) {
    await page.setViewportSize(vp);
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(150);
    for (const f of [0, 0.5, 1]) {
      await page.evaluate((frac) => { const h = document.querySelector<HTMLElement>('[data-hero]')!; scrollTo(0, (h.offsetHeight - innerHeight) * frac); }, f);
      await page.waitForTimeout(150);
      const r = await page.evaluate(() => {
        const box = (el: Element) => el.getBoundingClientRect();
        const t = document.querySelector('[data-hero-control]')!;
        const T = box(t);
        const hit = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;
        const others: [string, Element][] = [
          ['HYPE', document.querySelector('.hero__hype')!], ['CREEK', document.querySelector('.hero__creek')!],
          ['copy', document.querySelector('.hero__copy')!], ['header', document.querySelector('.site-header')!],
        ];
        const titleO = Number(getComputedStyle(document.querySelector('.hero__title')!).opacity);
        const collisions = others.filter(([n, el]) => (n === 'HYPE' || n === 'CREEK' ? titleO > 0.02 : true) && hit(T, box(el))).map(([n]) => n);
        const top = document.elementFromPoint(T.left + T.width / 2, T.top + T.height / 2);
        const inView = T.top >= 0 && T.left >= 0 && T.right <= innerWidth && T.bottom <= innerHeight;
        return { collisions, hitOk: !!top && t.contains(top), w: T.width, h: T.height, inView };
      });
      const where = `${mode} ${vp.width}x${vp.height} @${f}`;
      expect(r.collisions, `hero control collides at ${where}`).toEqual([]);
      expect(r.hitOk, `hero control not topmost at ${where}`).toBe(true);
      expect(r.inView, `hero control off-screen at ${where}`).toBe(true);
      if (mode === 'stopped') expect(Math.min(r.w, r.h), `Play target too small at ${where}`).toBeGreaterThanOrEqual(44);
    }
  }
  }
});

// Regression (fixes batch 1, polish): at 390px with 200% text the page scrolled sideways by 39px
// (long "@hypecreekband" buttons forcing grid tracks wider), the fixed header pushed its menu button
// past the edge, and the hero heading was clipped.
test('no sideways overflow or clipped header/hero controls at 390px with 200% text', async ({ page }, info) => {
  test.skip(isPhone(info), 'viewport set explicitly');
  await hermetic(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = (sel: string) => [...document.querySelectorAll(sel)].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > vw + 0.5 || b.left < -0.5); }).map((e) => (e.className || e.tagName).toString().slice(0, 40));
    return {
      overflow: document.documentElement.scrollWidth - vw,
      header: out('.site-header a, .site-header button'),
      hero: out('.hero__copy h1, .hero__copy p, .hero__copy .btn, [data-hero-control]'),
    };
  });
  expect(r.overflow, 'document scrolls sideways').toBeLessThanOrEqual(0);
  expect(r.header, 'header controls past the viewport edge').toEqual([]);
  expect(r.hero, 'hero text/controls clipped').toEqual([]);
  // real copy never stacks on the decorative wordmark or the pause control
  const stacked = await page.evaluate(() => {
    const b = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const hit = (a: DOMRect, c: DOMRect) => a.width > 0 && c.width > 0 && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 0 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 0;
    const copy = b('.hero__copy h1'), t = b('.hero__title');
    // decorative wordmark may graze the heading (as on short desktops) but never sit behind most of it
    const covered = t.width > 0 && hit(copy, t) ? (Math.min(copy.bottom, t.bottom) - Math.max(copy.top, t.top)) / copy.height : 0;
    return { title: covered > 0.25, toggle: hit(b('.hero__copy'), b('[data-hero-control]')) };
  });
  expect(stacked).toEqual({ title: false, toggle: false });
  await page.locator('[data-menu]').click();
  await expect(page.locator('[data-nav]')).toBeVisible();
});
