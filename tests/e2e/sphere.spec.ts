import { test, expect, type Page } from '@playwright/test';

// Band-photo sphere, release behaviour (2026-12-28, user request): the 3D view AUTO-LOADS when
// the section comes within 200px of the viewport (one IntersectionObserver, fires once). Before
// that threshold nothing 3D or photo-related downloads, preloads or creates a WebGL context. No
// visible Load/Pause/Close buttons: hover and keyboard focus hold the rotation; Space or a tap on
// empty space stops/restarts it and the stop persists. Real WebGL rotation, drag, focus,
// lifecycle, fallback, scroll safety and tile proportions are measured, not assumed.
async function hermetic(page: Page) {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
}
async function watchGl(page: Page, block = false) {
  await page.addInitScript((blockGl) => {
    (window as any).__glContexts = 0;
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: any[]) {
      if (/webgl/i.test(type)) { (window as any).__glContexts++; if (blockGl) return null; }
      return (orig as any).call(this, type, ...rest);
    } as any;
  }, block);
}
const SPHERE_PHOTO = /\/media\/sphere\/b\d+\.webp$/;
const ALL_PHOTOS = ['b24', 'b26', 'b30', 'b42', 'b45', 'b6'];
const CORE_PHOTOS = ['b24', 'b26', 'b30', 'b45'];
const state = (page: Page) => page.evaluate(() => (window as any).__hcSphere?.getState() ?? null);
const plaques = (page: Page) => page.evaluate(() => (window as any).__hcSphere.getPlaques());
const isPhone = (info: { project: { name: string } }) => info.project.name === 'phone';
const rot = async (page: Page) => (await state(page)).rotation;

async function reachSphere(page: Page) {
  await page.locator('#band').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-sphere-stage] canvas')).toHaveCount(1, { timeout: 10000 });
  await expect(page.locator('[data-sphere-stage]')).toHaveAttribute('data-active', 'true');
}
// keyboard-style focus on the stage (counts as :focus-visible, like Tab)
async function keyFocusStage(page: Page) {
  await page.locator('[data-sphere-stage]').evaluate((el) => (el as HTMLElement).focus());
}
const blurStage = (page: Page) => page.locator('[data-sphere-stage]').evaluate((el) => (el as HTMLElement).blur());
async function frozen(page: Page, ms = 450) {
  await expect.poll(async () => (await state(page)).rafActive).toBe(false);
  const r0 = await rot(page); await page.waitForTimeout(ms);
  return JSON.stringify(await rot(page)) === JSON.stringify(r0);
}
async function turning(page: Page, ms = 450) {
  const r0 = await rot(page); await page.waitForTimeout(ms);
  return JSON.stringify(await rot(page)) !== JSON.stringify(r0);
}

test('no visible Load, Pause or Close buttons; help text says how to stop it', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  expect(await page.locator('#band button').count()).toBe(0);
  await expect(page.locator('#sphere-help')).toBeVisible();
  await expect(page.locator('#sphere-help')).toContainText('press Space');
  await expect(page.locator('#sphere-help')).toContainText('tap an empty spot');
});

test('zero 3D/photo requests before the viewport threshold; one mount on arrival, never repeated', async ({ page }) => {
  await watchGl(page);
  await hermetic(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.goto('/');
  await page.waitForTimeout(500);
  const heavy = () => requests.filter((u) => /\/_assets\/mount\.|three|floating-sphere|\/media\/sphere\/|\.glb|\.gltf|\.hdr|\.ktx2/i.test(u));
  expect(heavy(), 'at the top of the page').toEqual([]);
  // stop 400px short of the 200px pre-load margin and wait: still nothing
  await page.evaluate(() => {
    const top = document.querySelector('[data-sphere-stage]')!.getBoundingClientRect().top + scrollY;
    scrollTo(0, Math.max(0, top - innerHeight - 600));
  });
  await page.waitForTimeout(700);
  expect(heavy(), 'just short of the threshold').toEqual([]);
  expect(await page.locator('link[rel="modulepreload"], link[rel="prefetch"]').count()).toBe(0);
  expect(await page.evaluate(() => (window as any).__glContexts)).toBe(0);
  expect(await page.locator('#band canvas, #band img').count()).toBe(0);
  // arrival: exactly one script chunk, one context, the six photos once each
  await reachSphere(page);
  await expect.poll(async () => (await state(page)).photos.loaded, { timeout: 10000 }).toBe(6);
  const js = heavy().filter((u) => u.endsWith('.js'));
  expect(js.length).toBe(1);
  expect(js[0]).toMatch(/\/_assets\/mount\.[\w-]+\.js$/);
  expect(heavy().filter((u) => SPHERE_PHOTO.test(u)).sort()).toEqual(ALL_PHOTOS.map((id) => `/media/sphere/${id}.webp`).sort());
  expect(await page.evaluate(() => (window as any).__glContexts)).toBe(1);
  // leave and come back: the observer fired once, so no second import or mount
  const n = requests.length;
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.locator('#band').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as any).__hcSphereMounts)).toBe(1);
  expect(requests.slice(n).filter((u) => /mount\.|\/media\/sphere\//.test(u))).toEqual([]);
  expect(await page.evaluate(() => (window as any).__glContexts)).toBe(1);
});

test('static block sphere: varied colours and proportions, no text on blocks, decorative', async ({ page }) => {
  await hermetic(page);
  await page.route(/\/_assets\/mount\./, (r) => r.abort()); // keep the still frame on screen
  await page.goto('/#band');
  const still = page.locator('[data-sphere-still]');
  await expect(still).toBeVisible();
  await expect(still).toHaveAttribute('aria-hidden', 'true');
  const blocks = still.locator('.sphere__block');
  expect(await blocks.count()).toBeGreaterThan(30);
  expect((await still.innerText()).trim()).toBe('');
  const info = await blocks.evaluateAll((els) => els.map((e) => { const cs = getComputedStyle(e); return { bg: cs.backgroundColor, img: cs.backgroundImage, w: e.offsetWidth, h: e.offsetHeight }; }));
  expect(info.every((b) => b.img === 'none')).toBe(true);
  expect(new Set(info.map((b) => b.bg)).size).toBeGreaterThanOrEqual(6);
  const ratios = info.map((b) => b.w / b.h);
  expect(ratios.some((r) => r > 1.3)).toBe(true);
  expect(ratios.some((r) => r < 0.8)).toBe(true);
  expect(ratios.some((r) => r > 0.9 && r < 1.1)).toBe(true);
});

test('3D: rotates; hover holds it; Space stop persists after focus leaves; tap focus and Escape; proportions kept', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  const stage = page.locator('[data-sphere-stage]');
  expect((await state(page)).itemCount).toBe(64);
  expect(await turning(page)).toBe(true);
  const ps = await plaques(page);
  expect(Math.max(...ps.map((p: any) => Math.abs(p.sx / p.sy - p.w / p.h)))).toBeLessThan(1e-6);
  const box = (await stage.boundingBox())!;
  if (!isPhone(info)) {
    await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.05);
    await expect(stage).toHaveAttribute('data-hold', 'transient');
    expect(await frozen(page)).toBe(true);
    await page.mouse.move(2, 2);
    await expect(stage).toHaveAttribute('data-hold', 'none');
    expect(await turning(page)).toBe(true);
  }
  // keyboard: Space stops; the stop persists after focus leaves; Space restarts
  await keyFocusStage(page);
  await page.keyboard.press('Space');
  await expect(stage).toHaveAttribute('data-hold', 'user');
  await blurStage(page);
  expect(await frozen(page), 'user stop persists after blur').toBe(true);
  await keyFocusStage(page);
  const k0 = await rot(page);
  await page.keyboard.press('ArrowRight');
  expect(await rot(page)).not.toEqual(k0); // arrows still turn it while stopped
  await page.keyboard.press('Space');
  await blurStage(page);
  await expect(stage).toHaveAttribute('data-hold', 'none');
  expect(await turning(page)).toBe(true);
  // tap/click a block: it comes forward (ratio kept) and rotation stays stopped after Escape
  for (const [dx, dy] of [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.05], [0, -0.05], [0.06, 0.06], [-0.06, -0.06], [0.08, -0.04]]) {
    const px = box.x + box.width * (0.5 + dx), py = box.y + box.height * (0.5 + dy);
    if (isPhone(info)) await page.touchscreen.tap(px, py); else await page.mouse.click(px, py);
    await page.waitForTimeout(150);
    if ((await state(page)).focusedId !== null) break;
  }
  await expect.poll(async () => (await state(page)).focusedId).not.toBeNull();
  await page.waitForTimeout(900);
  const fp = await page.evaluate(() => { const c = (window as any).__hcSphere; const id = c.getState().focusedId; return c.getPlaques().find((p: any) => p.id === id); });
  expect(fp.sx / fp.w).toBeGreaterThan(1.8);
  expect(Math.abs(fp.sx / fp.sy - fp.w / fp.h)).toBeLessThan(1e-6);
  await expect(stage).toHaveAttribute('data-hold', 'user');
  await keyFocusStage(page);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).focusedId).toBeNull();
  await blurStage(page);
  if (!isPhone(info)) await page.mouse.move(2, 2);
  expect(await frozen(page, 600), 'still stopped after the block is released').toBe(true);
  expect(errors).toEqual([]);
});

test('3D: tap on empty space toggles the persistent stop (touch)', async ({ page }, info) => {
  test.skip(!isPhone(info), 'touch path');
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  const stage = page.locator('[data-sphere-stage]');
  const box = (await stage.boundingBox())!;
  await page.touchscreen.tap(box.x + 6, box.y + 6); // corner: empty space
  await expect(stage).toHaveAttribute('data-hold', 'user');
  expect(await frozen(page)).toBe(true);
  await page.touchscreen.tap(box.x + 6, box.y + 6);
  await expect(stage).toHaveAttribute('data-hold', 'none');
  expect(await turning(page)).toBe(true);
});

test('3D: horizontal drag turns it (desktop mouse)', async ({ page }, info) => {
  test.skip(isPhone(info), 'mouse drag; touch is covered by the vertical-scroll test');
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  await keyFocusStage(page);
  await page.keyboard.press('Space'); // stop auto-rotation so only the drag moves it
  await blurStage(page);
  await expect.poll(async () => (await state(page)).rafActive).toBe(false);
  const r0 = await rot(page);
  const box = (await page.locator('[data-sphere-stage]').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * (0.3 + i * 0.04), box.y + box.height / 2);
  await page.mouse.up();
  expect(Math.abs((await rot(page)).y - r0.y)).toBeGreaterThan(0.05);
  expect((await state(page)).focusedId).toBeNull();
});

test('3D: wheel and vertical swipe over the canvas still scroll the page', async ({ page }, info) => {
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  const box = (await page.locator('[data-sphere-stage]').boundingBox())!;
  const y0 = await page.evaluate(() => scrollY);
  if (isPhone(info)) {
    const cdp = await page.context().newCDPSession(page);
    const x = box.x + box.width / 2, ys = box.y + box.height * 0.8;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: ys }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: ys - i * 40 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await page.locator('[data-sphere-stage] canvas').evaluate((c) => getComputedStyle(c).touchAction)).toBe('pan-y');
  } else {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 500);
  }
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y0 + 100);
});

test('lifecycle: suspends offscreen; pagehide tears down; a back/forward restore mounts once again', async ({ page }) => {
  await watchGl(page);
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(async () => (await state(page)).state).toBe('suspended');
  expect((await state(page)).rafActive).toBe(false);
  await page.locator('#band').scrollIntoViewIfNeeded();
  await expect.poll(async () => (await state(page)).state).toBe('active');
  const ctl = await page.evaluateHandle(() => (window as any).__hcSphere);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  expect(await ctl.evaluate((c: any) => c.getState().state)).toBe('destroyed');
  await expect(page.locator('[data-sphere-stage] canvas')).toHaveCount(0);
  await expect(page.locator('[data-sphere-still]')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(page.locator('[data-sphere-stage] canvas')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__hcSphereMounts)).toBe(2);
  expect(await page.evaluate(() => (window as any).__glContexts)).toBe(2);
});

test('reduced motion: mounts without rotation, still interactive', async ({ browser }, info) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: isPhone(info) ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  expect((await state(page)).reducedMotion).toBe(true);
  expect(await frozen(page, 500)).toBe(true);
  await keyFocusStage(page);
  const r0 = await rot(page);
  await page.keyboard.press('ArrowLeft');
  expect(await rot(page)).not.toEqual(r0);
  await ctx.close();
});

test('WebGL unavailable: honest message, still blocks stay, page keeps working', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await watchGl(page, true);
  await hermetic(page);
  await page.goto('/');
  await page.locator('#band').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-sphere-status]')).toContainText('could not start', { timeout: 10000 });
  await expect(page.locator('[data-sphere-still]')).toBeVisible();
  await expect(page.locator('[data-sphere-stage] canvas')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('photos: six panes decode as sRGB textures at their pane ratio; the other 58 stay colour', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  await expect.poll(async () => (await state(page)).photos.loaded, { timeout: 10000 }).toBe(6);
  const ps = await plaques(page);
  expect(ps).toHaveLength(64);
  const withPhoto = ps.filter((p: any) => p.photo === 'loaded');
  expect(withPhoto.map((p: any) => p.id).sort()).toEqual([...ALL_PHOTOS].sort());
  expect(ps.filter((p: any) => p.photo === null)).toHaveLength(58);
  for (const p of withPhoto) {
    expect(p.tex.colorSpace).toBe('srgb');
    expect(Math.max(p.tex.w, p.tex.h)).toBeLessThanOrEqual(512);
    expect(Math.abs((p.tex.w / p.tex.h) / (p.w / p.h) - 1), `${p.id} fits its pane`).toBeLessThan(0.01);
  }
  await page.evaluate(() => (window as any).__hcSphere.setFocus('b6'));
  await page.waitForTimeout(900);
  const f = (await plaques(page)).find((p: any) => p.id === 'b6');
  expect(f.sx / f.w).toBeGreaterThan(1.8);
  expect(Math.abs(f.sx / f.sy - f.w / f.h)).toBeLessThan(1e-6);
  expect(await page.locator('[data-sphere-still] img').count()).toBe(0);
});

for (const [label, conn] of [['Save-Data', { saveData: true, effectiveType: '4g' }], ['3g', { saveData: false, effectiveType: '3g' }]] as const) {
  test(`photos on ${label}: the sphere still auto-loads, with only the four core photos`, async ({ page }) => {
    await page.addInitScript((c) => { Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ ...c, addEventListener() {} }) }); }, conn);
    await hermetic(page);
    const photos: string[] = [];
    page.on('request', (r) => { const u = new URL(r.url()).pathname; if (SPHERE_PHOTO.test(u)) photos.push(u); });
    await page.goto('/');
    await reachSphere(page);
    await expect.poll(async () => (await state(page)).photos.loaded, { timeout: 10000 }).toBe(4);
    await page.waitForTimeout(300);
    expect(photos.sort()).toEqual(CORE_PHOTOS.map((id) => `/media/sphere/${id}.webp`).sort());
    expect((await plaques(page)).filter((p: any) => p.photo === null)).toHaveLength(60);
  });
}

test('photos: failed or aborted photos leave their panes coloured and the scene running', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await hermetic(page);
  await page.route('**/media/sphere/b26.webp', (r) => r.fulfill({ status: 404, body: 'nope' }));
  await page.route('**/media/sphere/b30.webp', (r) => r.abort());
  await page.goto('/');
  await reachSphere(page);
  await expect.poll(async () => { const s = (await state(page)).photos; return s.loaded + s.failed; }, { timeout: 10000 }).toBe(6);
  expect((await state(page)).photos).toMatchObject({ requested: 6, loaded: 4, failed: 2, pending: 0 });
  expect((await plaques(page)).find((p: any) => p.id === 'b26').tex).toBeNull();
  expect(await turning(page, 300)).toBe(true);
  expect(errors).toEqual([]);
});

test('photos: teardown mid-load drops late results; the restored mount loads cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await watchGl(page);
  await hermetic(page);
  let hold = true;
  await page.route(SPHERE_PHOTO, async (r) => { if (hold) await new Promise((res) => setTimeout(res, 1500)); await r.continue(); });
  await page.goto('/');
  await reachSphere(page);
  const first = await page.evaluateHandle(() => (window as any).__hcSphere);
  expect((await state(page)).photos.pending).toBe(6);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  expect(await first.evaluate((c: any) => c.getState().state)).toBe('destroyed');
  await page.waitForTimeout(2200); // held photos resolve after teardown
  expect(await first.evaluate((c: any) => c.getPlaques().length)).toBe(0);
  await expect(page.locator('[data-sphere-stage] canvas')).toHaveCount(0);
  hold = false;
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(page.locator('[data-sphere-stage] canvas')).toHaveCount(1);
  await expect.poll(async () => (await state(page)).photos.loaded, { timeout: 10000 }).toBe(6);
  expect(await page.evaluate(() => (window as any).__glContexts)).toBe(2);
  expect(errors).toEqual([]);
});

test('photos: WebGL context loss and restore keep photos and colours', async ({ page }) => {
  await hermetic(page);
  await page.goto('/');
  await reachSphere(page);
  await expect.poll(async () => (await state(page)).photos.loaded, { timeout: 10000 }).toBe(6);
  const ok = await page.evaluate(async () => {
    const c = document.querySelector('[data-sphere-stage] canvas') as HTMLCanvasElement;
    const ext = (c.getContext('webgl2') || c.getContext('webgl'))?.getExtension('WEBGL_lose_context');
    if (!ext) return 'no-ext';
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    const lost = (window as any).__hcSphere.getState().contextLost;
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 600));
    return lost && !(window as any).__hcSphere.getState().contextLost ? 'ok' : 'bad';
  });
  test.skip(ok === 'no-ext', 'context-loss extension unavailable');
  expect(ok).toBe('ok');
  expect((await plaques(page)).filter((p: any) => p.photo === 'loaded')).toHaveLength(6);
});
