import { test, expect, type Page } from '@playwright/test';

// Refinement 2026-12-28 (normal build): played-for carousel, Media page, phone hero cut, nav.
async function hermetic(page: Page) {
  const external: string[] = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => { external.push(route.request().url()); return route.abort(); });
  return external;
}
const isPhone = (info: { project: { name: string } }) => info.project.name === 'phone';
const SUPPLIED = ['SpaceX', 'Morgan Stanley', 'Taco Bell', 'BMW', 'Barstool Sports', 'Kenwood', 'Stallion Express', 'Moonshine Flats & Beach',
  'Ergodyne', 'Odies', 'The Stage', 'Category 10', "Dierks Bentley's Whiskey Row", "Jason Aldeans/Postys/Luke Bryan's", 'Jelly Rolls Goodnight Nashville'];

test('hero picks the cut for the device: 1280 on desktop, native-resolution portrait crop on a phone', async ({ page }, info) => {
  await hermetic(page);
  await page.goto('/');
  const video = page.locator('[data-hero-video]');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc), { timeout: 10000 }).toMatch(isPhone(info) ? /reel-portrait\.(mp4|webm)$/ : /reel-1280\.(mp4|webm)$/);
  expect(await video.getAttribute('poster')).toMatch(isPhone(info) ? /reel-poster-portrait/ : /reel-poster-1280/);
  const dims = await video.evaluate((v: HTMLVideoElement) => new Promise<[number, number]>((r) => (v.readyState >= 1 ? r([v.videoWidth, v.videoHeight]) : v.addEventListener('loadedmetadata', () => r([v.videoWidth, v.videoHeight]), { once: true }))));
  expect(dims).toEqual(isPhone(info) ? [540, 720] : [1280, 720]);
});

test('played-for: carousel sits directly under the hero and lists every supplied name exactly', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  // order: hero (jukebox copy and CTAs inside it), then the carousel, then "Your guests pick the next song"
  const order = await page.evaluate(() => [...document.querySelectorAll('main > section')].slice(0, 3).map((s) => s.id));
  expect(order).toEqual(['top', 'played', 'show']);
  await expect(page.locator('#top')).toContainText(/Book the band/i);
  await expect(page.locator('#top')).toContainText(/Watch the reel/i);
  await expect(page.locator('#show h2')).toHaveText('Your guests pick the next song');
  // one common box per entry: same stage height and same item height, logo or typeset
  const boxes = await page.locator('[data-client-list] li').evaluateAll((els) => els.map((e) => {
    const st = e.querySelector('.played__stage')!.getBoundingClientRect(); const r = e.getBoundingClientRect();
    return [Math.round(r.width), Math.round(r.height), Math.round(st.height)];
  }));
  expect(new Set(boxes.map((b) => b.join('x'))).size, JSON.stringify(boxes)).toBe(1);
  // marks are contained, never stretched: rendered content box keeps the file's own ratio
  // (object-fit: contain inside a fixed box, or width:auto at a set height), and every mark,
  // nested ones included, sits inside its item's common stage
  await page.locator('[data-client-list]').scrollIntoViewIfNeeded();
  await page.locator('[data-client-list] img').evaluateAll((els) => els.forEach((i) => { (i as HTMLImageElement).loading = 'eager'; }));
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('[data-client-list] img')].every((i) => i.complete && i.naturalWidth > 0));
  const marks = await page.locator('[data-client-list] img').evaluateAll((els) => els.map((i) => {
    const img = i as HTMLImageElement; const r = img.getBoundingClientRect(); const st = img.closest('.played__stage')!.getBoundingClientRect();
    const fit = getComputedStyle(img).objectFit;
    const natural = img.naturalWidth / img.naturalHeight;
    // with contain, the painted mark is the box shrunk to the natural ratio; otherwise the box itself
    const painted = fit === 'contain' ? natural : r.width / r.height;
    return { src: img.src.split('/').pop(), fit, natural, painted, boxRatio: r.width / r.height, inside: r.left >= st.left - 1 && r.right <= st.right + 1 && r.top >= st.top - 1 && r.bottom <= st.bottom + 1 };
  }));
  for (const m of marks) {
    expect(m.fit, m.src).toBe('contain');
    expect(Math.abs(m.painted / m.natural - 1), `${m.src} not stretched`).toBeLessThan(0.03);
    expect(m.inside, `${m.src} inside its stage`).toBe(true);
  }
  const items = page.locator('[data-client-list] li');
  await expect(items).toHaveCount(15);
  // accessible name per item: typeset text or caption (aria-hidden stand-ins excluded), or the mark's alt
  const names = await items.evaluateAll((els) => els.map((e) => {
    const c = e.cloneNode(true) as HTMLElement; c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    return c.textContent!.trim() || e.querySelector('img')?.getAttribute('alt') || '';
  }));
  expect(names).toEqual(SUPPLIED);
  // exactly one source of the name per item: never both a named alt and a caption/text
  expect(await items.evaluateAll((els) => els.every((e) => !(e.querySelector('img[alt]:not([alt=""])') && e.textContent!.trim())))).toBe(true);
  await expect(page.locator('#played')).toContainText('does not imply endorsement');
  // the loop copy is hidden from assistive tech and holds no alt text
  const copy = page.locator('[data-marquee-copy]');
  await expect(copy).toHaveAttribute('aria-hidden', 'true');
  expect(await copy.locator('img').evaluateAll((els) => els.every((e) => e.getAttribute('alt') === ''))).toBe(true);
  // Kenwood and Odies (unconfirmed identities) are the only typeset entries
  expect(await page.locator('[data-client-list] .played__name').allInnerTexts()).toEqual(['KENWOOD', 'ODIES']);
  // BMW: official roundel, captioned (its letters are too small to read at this size)
  const bmw = items.nth(3);
  await expect(bmw.locator('img')).toHaveAttribute('src', /logos\/bmw\.svg$/);
  await expect(bmw.locator('.played__cap')).toHaveText('BMW');
  // combined entries stay one record each, with nested authentic marks and the exact caption
  const moon = items.nth(7);
  await expect(moon.locator('.played__group img')).toHaveCount(2);
  await expect(moon.locator('.played__cap')).toHaveText('Moonshine Flats & Beach');
  const trio = items.nth(13);
  await expect(trio.locator('.played__group img')).toHaveCount(2);
  await expect(trio.locator('.played__part-text')).toHaveAttribute('aria-hidden', 'true');
  await expect(trio.locator('.played__cap')).toHaveText("Jason Aldeans/Postys/Luke Bryan's");
  expect(await page.locator('[data-client-list] .played__group img').evaluateAll((els) => els.every((i) => i.getAttribute('alt') === ''))).toBe(true);
  await expect(items.nth(14).locator('.played__cap')).toHaveText('Jelly Rolls Goodnight Nashville');
  // no focusable element anywhere in either track (the copy adds no tab stops)
  expect(await page.locator('[data-marquee-track] a, [data-marquee-track] button, [data-marquee-track] [tabindex]').count()).toBe(0);
});

test('carousel: no pause button; Space/click/tap stop persists after focus or hover leaves; hover and keyboard focus hold', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await hermetic(page);
  await page.goto('/');
  const root = page.locator('[data-marquee]');
  const vp = page.locator('[data-marquee-viewport]');
  await root.scrollIntoViewIfNeeded();
  if (!isPhone(info)) await page.mouse.move(2, 2);
  await expect(root).toHaveClass(/is-moving/);
  await expect(root).toHaveAttribute('data-marquee-running', 'true');
  expect(await page.locator('#played button').count(), 'no visible pause button').toBe(0);
  await expect(page.locator('#played-help')).toContainText('press Space');
  await expect(vp).toHaveAttribute('tabindex', '0');
  await expect(vp).toHaveAttribute('aria-describedby', 'played-help');
  const track = page.locator('[data-marquee-track]');
  const x = () => track.evaluate((t) => new DOMMatrix(getComputedStyle(t).transform).m41);
  const holds = async () => { await page.waitForTimeout(150); const a = await x(); await page.waitForTimeout(500); return Math.abs((await x()) - a) < 0.5; };
  const moves = async () => { const a = await x(); await page.waitForTimeout(600); return (await x()) < a - 2; };
  expect(await moves()).toBe(true);
  // keyboard: Tab reaches the row; focus alone holds it (transient)
  await page.locator('#played h2').evaluate((h) => { (h as HTMLElement).tabIndex = -1; (h as HTMLElement).focus(); });
  await page.keyboard.press('Tab');
  expect(await vp.evaluate((v) => v === document.activeElement), 'Tab reaches the row').toBe(true);
  await expect(root).toHaveAttribute('data-marquee-running', 'false');
  expect(await holds(), 'keyboard focus holds the row').toBe(true);
  // Space: persistent stop that survives focus leaving
  await page.keyboard.press('Space');
  await expect(root).toHaveAttribute('data-marquee-hold', 'user');
  await vp.evaluate((v) => (v as HTMLElement).blur());
  await expect(root).toHaveAttribute('data-marquee-running', 'false');
  expect(await holds(), 'Space stop persists after focus leaves').toBe(true);
  // Space again restarts (after focus leaves, it really moves)
  await vp.evaluate((v) => (v as HTMLElement).focus());
  await page.keyboard.press('Space');
  await vp.evaluate((v) => (v as HTMLElement).blur());
  await expect(root).toHaveAttribute('data-marquee-running', 'true');
  expect(await moves(), 'restarted by Space').toBe(true);
  // pointer: click/tap stops and the stop persists; a second click/tap restarts
  const box = (await vp.boundingBox())!;
  const tap = async () => { if (isPhone(info)) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); };
  await tap();
  await expect(root).toHaveAttribute('data-marquee-hold', 'user');
  if (!isPhone(info)) await page.mouse.move(2, 2); // hover leaves
  expect(await holds(), 'click/tap stop persists after hover leaves').toBe(true);
  await tap();
  await expect(root).toHaveAttribute('data-marquee-hold', 'none');
  if (!isPhone(info)) await page.mouse.move(2, 2);
  await expect(root).toHaveAttribute('data-marquee-running', 'true');
  expect(await moves(), 'tap restarts even though the tap focused the row').toBe(true);
  if (!isPhone(info)) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(root).toHaveAttribute('data-marquee-running', 'false');
    expect(await holds(), 'hover holds the row').toBe(true);
    await page.mouse.move(5, 5);
    await expect(root).toHaveAttribute('data-marquee-running', 'true');
    expect(await moves()).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('reduced motion: still wrapped wall of names, no drift, no button, no loop copy', async ({ browser }, info) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: isPhone(info) ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await hermetic(page);
  await page.goto('/#played');
  await expect(page.locator('[data-marquee]')).not.toHaveClass(/is-moving/);
  expect(await page.locator('#played button').count()).toBe(0);
  await expect(page.locator('[data-marquee-copy]')).toBeHidden();
  const items = page.locator('[data-client-list] li');
  await expect(items).toHaveCount(15);
  for (let i = 0; i < 15; i++) await expect(items.nth(i)).toBeVisible();
  await ctx.close();
});

test('no JavaScript: every name and mark renders still', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await hermetic(page);
  await page.goto('/#played');
  await expect(page.locator('[data-client-list] li')).toHaveCount(15);
  await expect(page.locator('[data-client-list] li').nth(13)).toBeVisible();
  await expect(page.locator('[data-marquee-copy]')).toBeHidden();
  await ctx.close();
});

test('no sideways overflow at 320px, nor at 390px with 200% text, on home and media', async ({ page }, info) => {
  test.skip(isPhone(info), 'viewports set explicitly');
  await hermetic(page);
  for (const path of ['/', '/media/']) {
    for (const [w, zoom] of [[320, 1], [390, 2], [860, 1]] as const) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.goto(path);
      if (zoom !== 1) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(200);
      for (const y of [0, 0.5, 1]) {
        await page.evaluate((f) => scrollTo(0, document.documentElement.scrollHeight * f), y);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${path} at ${w}px x${zoom}`).toBeLessThanOrEqual(0);
      }
    }
  }
});

test('nav reaches the Media page and back to home sections', async ({ page }, info) => {
  await hermetic(page);
  await page.goto('/');
  if (isPhone(info)) await page.click('[data-menu]');
  await page.click('[data-nav] a[href="/media/"]');
  await expect(page).toHaveURL(/\/media\/$/);
  await expect(page.locator('h1')).toHaveText('Media');
  await expect(page.locator('[data-nav] a[href="/media/"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  if (isPhone(info)) await page.click('[data-menu]');
  await page.click('[data-nav] a[href="/#shows"]');
  await expect(page).toHaveURL(/\/#shows$/);
  await expect(page.locator('#shows h2')).toBeInViewport({ timeout: 5000 });
});

test('media page: photo viewer dialog opens, holds focus, steps with arrows, closes on Escape and returns focus', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await hermetic(page);
  await page.goto('/media/');
  expect(await page.locator('img:not([alt])').count()).toBe(0);
  const links = page.locator('[data-gallery] a');
  await expect(links).toHaveCount(8);
  await links.nth(1).click();
  const dialog = page.locator('[data-viewer]');
  await expect(dialog).toBeVisible();
  await expect(page.locator('[data-viewer-close]')).toBeFocused();
  await expect(page.locator('[data-viewer-count]')).toHaveText('Photo 2 of 8');
  await expect(page.locator('[data-viewer-img]')).toHaveAttribute('alt', /packed room/);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-viewer-count]')).toHaveText('Photo 3 of 8');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-viewer-count]')).toHaveText('Photo 1 of 8');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(links.nth(1)).toBeFocused();
  await expect(page.locator('main')).toContainText('Noveli Photography');
  expect(errors).toEqual([]);
});

test('media page: footage is silent, has a pause control and no native controls; booking is reachable', async ({ page }) => {
  const external = await hermetic(page);
  await page.goto('/media/');
  const video = page.locator('[data-media-video]');
  await video.scrollIntoViewIfNeeded();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.muted && !v.controls), { timeout: 10000 }).toBe(true);
  const toggle = page.locator('[data-media-toggle]');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  expect(await page.locator('main').getByRole('button', { name: /sound|unmute|audio|volume/i }).count()).toBe(0);
  await expect(page.locator('a[href="/#book"]').first()).toBeVisible();
  await expect(page.locator('a[href="https://forms.gle/7BTJm1ptHvGcbeki7"]').first()).toBeVisible();
  expect(external.some((u) => /youtube|googlevideo|forms\.gle/.test(u))).toBe(false);
});

for (const [label, conn] of [['Save-Data', { saveData: true, effectiveType: '4g' }], ['3g', { saveData: false, effectiveType: '3g' }], ['slow-2g', { saveData: false, effectiveType: 'slow-2g' }]] as const) {
  test(`low bandwidth (${label}): poster and Play footage, no footage bytes until the visitor presses play`, async ({ page }, info) => {
    await page.addInitScript((c) => { Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ ...c, addEventListener() {} }) }); }, conn);
    await hermetic(page);
    const media: string[] = [];
    page.on('request', (r) => { if (/reel-(1280|640|portrait)\.(mp4|webm)/.test(r.url())) media.push(r.url()); });
    await page.goto('/');
    await page.waitForTimeout(1200);
    const hero = page.locator('[data-hero]');
    await expect(hero).toHaveAttribute('data-video-state', 'deferred');
    expect(media, 'no footage requested before play').toEqual([]);
    const video = page.locator('[data-hero-video]');
    expect(await video.evaluate((v: HTMLVideoElement) => v.currentSrc)).toBe('');
    expect(await video.getAttribute('poster')).toMatch(isPhone(info) ? /reel-poster-portrait/ : /reel-poster-1280/);
    const toggle = page.locator('[data-hero-toggle]');
    await expect(toggle).toBeVisible();
    await expect(toggle).toContainText('Play footage');
    await toggle.click();
    await expect.poll(() => media.length, { timeout: 10000 }).toBeGreaterThan(0);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.muted), { timeout: 10000 }).toBe(true);
    await expect(toggle).toBeHidden(); // Play-only: hidden while playing, never becomes a pause button
    expect(media[0]).toMatch(isPhone(info) ? /reel-portrait/ : /reel-1280/);
  });
}

test('normal or unknown network: footage starts without a click, as before', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: false, effectiveType: '4g', addEventListener() {} }) }); });
  await hermetic(page);
  await page.goto('/');
  const video = page.locator('[data-hero-video]');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.muted), { timeout: 10000 }).toBe(true);
  await expect(page.locator('[data-hero]')).toHaveAttribute('data-video-state', 'sourced');
});

// Real drift measurement. The carousel is paused while offscreen (IntersectionObserver), so a
// sample started straight after scrolling counts the paused hand-off (diagnosed 2026-12-28:
// motion began 125-324 ms after scrollIntoView under two-worker load). So: wait until the
// component reports running AND the CSS animation is running AND the transform has really
// advanced, then read displacement and the frame timestamp in the SAME animation frame at
// both ends, over at least 2.5 s of real elapsed frame time.
async function measureDrift(page: Page, overridePxPerSec?: number) {
  const root = page.locator('[data-marquee]');
  await expect(root).toHaveAttribute('data-marquee-running', 'true');
  return page.evaluate(async (override) => {
    const rootEl = document.querySelector('[data-marquee]') as HTMLElement;
    const track = document.querySelector('[data-marquee-track]') as HTMLElement;
    if (override) rootEl.style.setProperty('--marquee-s', `${(track.scrollWidth / 2 / override).toFixed(3)}s`);
    const frame = () => new Promise<{ t: number; x: number; play: string | undefined }>((r) => requestAnimationFrame((t) => r({ t, x: new DOMMatrix(getComputedStyle(track).transform).m41, play: track.getAnimations()[0]?.playState })));
    let prev = await frame(), cur = await frame();
    const deadline = performance.now() + 5000;
    while (!(cur.play === 'running' && cur.x < prev.x - 0.01) && performance.now() < deadline) { prev = cur; cur = await frame(); }
    const ready = cur.play === 'running' && cur.x < prev.x - 0.01;
    const start = cur;
    let end = await frame();
    while (end.t - start.t < 2500) end = await frame();
    return { ready, elapsedMs: end.t - start.t, pxPerSec: (start.x - end.x) / ((end.t - start.t) / 1000), running: rootEl.dataset.marqueeRunning };
  }, overridePxPerSec);
}
const RATE_OK = (v: number) => v > 44 && v < 52;

test('carousel tuning: desktop 176px slots / 16px gaps, phone 176 / 24 (seam included), drift ~48 px/s', async ({ page }, info) => {
  await hermetic(page);
  await page.goto('/');
  await page.locator('#played').scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  const m = await page.evaluate(() => {
    const root = document.querySelector('[data-marquee]') as HTMLElement;
    const probe = document.createElement('div'); probe.style.width = 'var(--played-gap)'; root.appendChild(probe);
    const want = probe.getBoundingClientRect().width; probe.remove();
    const items = [...document.querySelectorAll('[data-marquee-track] li')].map((e) => e.getBoundingClientRect());
    const gaps = items.slice(1).map((r, i) => r.left - items[i].right); // includes the list -> copy seam
    return { want, gaps, widths: items.map((r) => Math.round(r.width)) };
  });
  for (const g of m.gaps) expect(Math.abs(g - m.want), `gap ${g} vs ${m.want}`).toBeLessThan(1);
  // release 2026-12-28: desktop (>=1024px) 16px gaps; phone unchanged at 24px; 176px slots on both
  expect(Math.round(m.want)).toBe(isPhone(info) ? 24 : 16);
  expect(new Set(m.widths)).toEqual(new Set([176]));
  const d = await measureDrift(page);
  expect(d.ready, 'animation running and advancing before sampling').toBe(true);
  expect(d.elapsedMs).toBeGreaterThanOrEqual(2500);
  expect(d.running).toBe('true');
  expect(d.pxPerSec).toBeGreaterThan(44);
  expect(d.pxPerSec).toBeLessThan(52);
  // captions and grouped marks never spill out of their own item box (no collisions)
  const spill = await page.locator('[data-client-list] li').evaluateAll((els) => els.filter((li) => {
    const r = li.getBoundingClientRect();
    return [...li.querySelectorAll('img, .played__cap, .played__part-text, .played__name')].some((c) => {
      const b = c.getBoundingClientRect(); return b.left < r.left - 1 || b.right > r.right + 1;
    });
  }).length);
  expect(spill).toBe(0);
});

test('drift check rejects a deliberately wrong rate (inert 40 px/s control)', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  await page.locator('#played').scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  const d = await measureDrift(page, 40);
  expect(d.ready).toBe(true);
  // the real displacement reflects the slower drift, and the same acceptance check fails it
  expect(Math.abs(d.pxPerSec - 40)).toBeLessThan(2);
  expect(RATE_OK(d.pxPerSec)).toBe(false);
});
