#!/usr/bin/env node
// Static checks over the built site: references resolve, preview is noindex,
// integrations are honest, and nothing private ships. Covers every route.
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve(process.env.DIST_DIR || 'dist');
const fail = [];
const ok = (cond, msg) => { if (!cond) fail.push(msg); };
const base = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');
const indexing = process.env.SITE_INDEXING === 'true';
const ROUTES = ['index.html', 'media/index.html'];
const pages = {};
for (const r of ROUTES) pages[r] = await readFile(path.join(dist, r), 'utf8').catch(() => null);
for (const r of ROUTES) ok(pages[r] !== null, `route missing from build: ${r}`);
const html = pages['index.html'] || '';
const media = pages['media/index.html'] || '';

// 0. The isolated fixture build never leaks into a normal build
const routesFound = [];
async function listHtml(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await listHtml(p);
    else if (e.name.endsWith('.html')) routesFound.push(path.relative(dist, p));
  }
}
await listHtml(dist);
ok(!routesFound.some((r) => r.startsWith('test-fixtures')), 'fixture routes must not exist in a normal build');

// 1. Every local src/srcset/href/poster resolves to a file in dist, on every route
let checked = 0;
for (const [route, page] of Object.entries(pages)) {
  if (!page) continue;
  const refs = new Set();
  for (const m of page.matchAll(/\s(?:src|data-src|href|poster|data-mobile|data-portrait|data-poster-mobile|data-poster-portrait|data-full)="([^"]+)"/g)) refs.add(m[1]);
  for (const m of page.matchAll(/\ssrcset="([^"]+)"/g)) m[1].split(',').forEach((s) => refs.add(s.trim().split(/\s+/)[0]));
  for (const r of refs) {
    if (!r.startsWith(base) || r.startsWith('//')) continue;
    const rel = decodeURIComponent(r.slice(base.length).split(/[?#]/)[0]);
    if (!rel) continue;
    const target = rel.endsWith('/') ? path.join(dist, rel, 'index.html') : path.join(dist, rel);
    try { await stat(target); checked++; } catch { fail.push(`missing asset on ${route}: ${r}`); }
  }
  // links from another route to home sections must point at ids that exist on home
  if (route !== 'index.html') {
    for (const m of page.matchAll(/href="([^"]*)#([\w-]+)"/g)) {
      if (m[1] === base) ok(new RegExp(`id="${m[2]}"`).test(html), `${route} links to ${base}#${m[2]} but home has no such id`);
    }
  }
}
// same-page anchors on home resolve
for (const m of html.matchAll(/href="#([\w-]+)"/g)) ok(new RegExp(`id="${m[1]}"`).test(html), `home anchor #${m[1]} has no target`);

// 2. Preview indexing gate, SEO essentials, alt text, silent video: every route
for (const [route, page] of Object.entries(pages)) {
  if (!page) continue;
  if (!indexing) {
    ok(/<meta name="robots" content="noindex, nofollow">/.test(page), `${route}: preview build must carry meta robots noindex`);
    ok(!/<link rel="canonical"/.test(page), `${route}: preview must not declare a canonical`);
  }
  ok(/<title>[^<]{20,70}<\/title>/.test(page), `${route}: title 20-70 chars`);
  ok(/<meta name="description" content="[^"]{70,170}"/.test(page), `${route}: meta description 70-170 chars`);
  ok((page.match(/<h1[\s>]/g) || []).length === 1, `${route}: exactly one h1`);
  // a bare `alt` attribute is an empty alt (decorative), so it counts as present
  const imgsNoAlt = [...page.matchAll(/<img(?![^>]*\balt(?:=|[\s>]))[^>]*>/g)].length;
  ok(imgsNoAlt === 0, `${route}: ${imgsNoAlt} <img> without alt attribute`);
  ok(/href="[^"]*media\/"[^>]*data-nav-link/.test(page), `${route}: nav links to the Media page`);
  ok(!/TEST FIXTURE|fixture-banner|TESTFIXTURE/.test(page), `${route}: fixture data or banner leaked into a normal build`);
  ok(!/<video[^>]*\scontrols[\s>=]/.test(page), `${route}: no native video controls (no unmute path)`);
  ok(!/<video[^>]*\sautoplay/.test(page), `${route}: no autoplay attribute (JS decides; reduced-motion respected)`);
  ok(!/<video(?![^>]*\smuted)[^>]*>/.test(page), `${route}: every video is muted`);
  ok(!/<iframe/.test(page), `${route}: no iframe in the static HTML (YouTube players load only on click)`);
}
if (!indexing) {
  const headers = await readFile(path.join(dist, '_headers'), 'utf8').catch(() => '');
  ok(/X-Robots-Tag: noindex/.test(headers), '_headers must send X-Robots-Tag: noindex for preview');
}
const robots = await readFile(path.join(dist, 'robots.txt'), 'utf8').catch(() => '');
ok(!/Disallow:\s*\/\s*$/m.test(robots), 'robots.txt must not block crawling (crawlers must see noindex)');
ok(/Nashville/.test(html) && /wedding/i.test(html) && /corporate/i.test(html), 'core positioning copy is crawlable');

// 3. Booking paths and media
for (const [route, page] of Object.entries(pages)) {
  if (!page) continue;
  ok(page.includes('https://forms.gle/7BTJm1ptHvGcbeki7'), `${route}: booking form link reachable`);
}
ok(media.includes(`href="${base}#book"`), 'media page links back to the home booking section');
// Booking is form-only: no public email, phone, mailto:/tel: link or contact metadata on any route
const EMAIL_RE = /[A-Za-z0-9._%+-]+@(?!2x\b)[A-Za-z0-9-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
for (const [route, page] of Object.entries(pages)) {
  if (!page) continue;
  ok(!/mailto:|tel:/i.test(page), `${route}: no mailto: or tel: links (booking form only)`);
  ok(!EMAIL_RE.test(page.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')), `${route}: no email address in the page`);
  ok(!PHONE_RE.test(page), `${route}: no phone number in the page`);
  const ld = (page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || '{}';
  ok(!/"(email|telephone|contactPoint)"/.test(ld) && !EMAIL_RE.test(ld), `${route}: structured data carries no email/telephone`);
  ok(!/Email us|Call us/i.test(page), `${route}: no direct-contact CTA beside the booking form`);
}
ok(!html.includes('(757)'), 'retired phone absent');
for (const id of ['9UNndIRTuFo', 'rgfaOXI15xU', '4mZ4tFKX8M8', '6gWCe1B_qwE']) ok(html.includes(id), `YouTube reel ${id} referenced`);
ok(/<video[^>]*muted/.test(html), 'hero video is muted');
ok(/<video[^>]*preload="none"/.test(html) && !/<source[^>]*\ssrc=/.test(html), 'hero footage has no source until script picks the cut (low-bandwidth deferral)');
const heroHtml = (html.match(/<section[^>]*data-hero[\s\S]*?<\/section>/) || [''])[0];
ok(heroHtml.length > 0, 'hero section found');
ok(!/youtube|<iframe|data-yt/i.test(heroHtml), 'hero must not embed or reference YouTube (silent self-hosted loop only)');
ok(/href="#watch"/.test(heroHtml), 'hero reel CTA links to the Watch section');
ok(!/curated-stills|yt-[a-z]+-\d+s/.test(html + media), 'no YouTube-derived stills shipped');

// 4. Played-for list: every supplied name exactly, only identity-certain marks
const supplied = ['SpaceX', 'Morgan Stanley', 'Taco Bell', 'BMW', 'Barstool Sports', 'Kenwood', 'Stallion Express', 'Moonshine Flats & Beach',
  'Ergodyne', 'Odies', 'The Stage', 'Category 10', "Dierks Bentley's Whiskey Row", "Jason Aldeans/Postys/Luke Bryan's", 'Jelly Rolls Goodnight Nashville'];
const listBlock = (html.match(/<ul[^>]*data-client-list[\s\S]*?<\/ul>/) || [''])[0];
const norm = (s) => s.replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&').trim();
// each item's accessible name: typeset text or caption (aria-hidden stand-ins excluded), or a
// mark whose alt is the exact supplied name
const names = [...listBlock.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => {
  const text = norm(m[1].replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>[^<]*<\/\1>/g, '').replace(/<[^>]+>/g, ''));
  return text || norm((m[1].match(/\balt="([^"]*)"/) || [])[1] || '');
});
ok(/data-marquee-copy[^>]*>|aria-hidden="true"[^>]*data-marquee-copy/.test(html), 'carousel loop copy is marked aria-hidden');
ok(JSON.stringify(names) === JSON.stringify(supplied), `played-for list must be the 15 supplied names exactly; got ${JSON.stringify(names)}`);
ok(/does not imply endorsement/i.test(html), 'no-endorsement line present');
const logos = await readdir(path.join(dist, 'media/logos')).catch(() => []);
ok(logos.length > 0, 'logo marks shipped');
// every mark the page references ships, and no mark is a stand-in for an unconfirmed identity
for (const m of listBlock.matchAll(/src="[^"]*media\/logos\/([^"]+)"/g)) ok(logos.includes(m[1]), `carousel mark ${m[1]} ships`);
ok(!logos.some((f) => /kenwood|odie/i.test(f)), 'no mark shipped for the unconfirmed Kenwood/Odies identities');
ok(!logos.some((f) => /kenwood|odies/i.test(f)), 'unconfirmed identities (Kenwood, Odies) ship no logo file');

// 5. Honest integrations
const cal = JSON.parse(await readFile('src/data/feeds/calendar.json', 'utf8'));
const ig = JSON.parse(await readFile('src/data/feeds/instagram.json', 'utf8'));
if (cal.state === 'disconnected') {
  ok(html.includes('Calendar connection pending'), 'disconnected calendar must say pending');
  ok(!/data-cal-list/.test(html), 'no show list rendered while calendar disconnected');
}
if (ig.state === 'disconnected') ok(/Instagram feed connection pending|Curated picks/.test(html), 'disconnected Instagram must say so');
ok(!/scontent|cdninstagram|fbcdn/.test(html), 'no Instagram CDN URLs shipped');
for (const [name, snap] of [['calendar', cal], ['instagram', ig]]) {
  const t = JSON.stringify(snap);
  ok(!/access_token|[?&]key=|pageToken|AIza|IGQ|IGAA/.test(t), `${name} snapshot holds no credential-shaped text`);
  ok(snap.items.every((i) => i.remoteImage == null), `${name} snapshot holds no remote (CDN) image URLs`);
}

// 6. Nothing private or internal in any shipped text file
const bad = [/\/Users\//, /research\//, /docs\/internal/, /simon-email/i, /simon-imessage/i, /drive\.google\.com/, /docs\.google\.com\/(document|spreadsheets)/, /calendar\/ical\/[^"]*private-/, /AIza[0-9A-Za-z_-]{20,}/, /IGQ[A-Za-z0-9_-]{20,}/, /IGAA[A-Za-z0-9_-]{20,}/, /EAA[A-Za-z0-9]{20,}/, /BEGIN (RSA|PRIVATE)/, /\$\s?7000|\$\s?7800|\$\s?8500/];
// One contact-leak seam for every emitted text file (HTML, JS, CSS, JSON, SVG, XML, maps,
// manifests, _headers): booking is form-only, so no email address, phone number, mailto:/tel:
// link, contact key or direct-contact CTA may ship anywhere. HTML entities are decoded first so
// encoded addresses cannot slip past. Exercised by scripts/check-dist-selftest.mjs.
const decodeEntities = (t) => t
  .replace(/&#(?:x([0-9a-f]+)|(\d+));?/gi, (_, hex, dec) => String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)))
  .replace(/&commat;/gi, '@');
const CONTACT_RULES = [
  ['mailto:/tel: link', /mailto:|\btel:/i],
  ['email address', /[\w.%+-]+@(?![23]x\b)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i],
  ['phone number', /(?:\+1[-.\s]?)?(?:\(\d{3}\)\s?|\b\d{3}[-.\s])\d{3}[-.\s]\d{4}\b/],
  ['contact key', /["'](?:telephone|email|contactPoint|phone)["']\s*:/i],
  ['direct-contact CTA', /\b(?:email|call|text)\s+us\b/i],
];
function contactLeaks(text) {
  const t = decodeEntities(text);
  return CONTACT_RULES.filter(([, re]) => re.test(t)).map(([name]) => name);
}
const TEXT_FILE = /\.(html|js|mjs|css|json|txt|xml|svg|map|webmanifest)$|_headers$/;

async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (TEXT_FILE.test(e.name)) {
      const t = await readFile(p, 'utf8');
      for (const re of bad) if (re.test(t)) fail.push(`private/secret pattern ${re} in ${path.relative(dist, p)}`);
      for (const hit of contactLeaks(t)) fail.push(`public contact data (${hit}) shipped in ${path.relative(dist, p)}`);
    }
  }
}
await walk(dist);

// 7. Band sphere: no eager 3D. It auto-loads near the viewport (release 2026-12-28, user request)
//    through a dynamic import() only, so nothing 3D is preloaded or in eagerly loaded scripts
for (const [route, page] of Object.entries(pages)) {
  if (!page) continue;
  ok(!/<link[^>]+rel="(modulepreload|prefetch|preload)"[^>]*\.(m?js)/.test(page), `${route}: no script preload/prefetch (3D loads only via dynamic import near the viewport)`);
  for (const m of page.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
    if (!m[1].startsWith(base)) continue;
    const js = await readFile(path.join(dist, m[1].slice(base.length)), 'utf8').catch(() => '');
    ok(!/WebGLRenderer|getContext\(["']webgl/.test(js), `${route}: eagerly loaded ${m[1]} must not contain WebGL/Three.js code`);
  }
  // inline module scripts may only reach 3D code through a dynamic import()
  for (const m of page.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)) ok(!/WebGLRenderer/.test(m[1]), `${route}: inline script holds no WebGL code`);
}
ok(/data-sphere-still/.test(html), 'band sphere has its static block fallback');
ok(!/<img[^>]*sphere/i.test(html), 'band sphere fallback loads no images');
// sphere photos may appear only as data for the click-loaded view, never as an eager fetch
for (const [route, page] of Object.entries(pages)) {
  if (!page) continue;
  ok(!/<(?:img|link|source|video|image)[^>]*media\/sphere\//i.test(page) && !/url\([^)]*media\/sphere\//i.test(page), `${route}: no eager reference to sphere photos`);
}
const spherePhotos = await readdir(path.join(dist, 'media/sphere')).catch(() => []);
let sphereBytes = 0;
for (const f of spherePhotos) {
  const b = await readFile(path.join(dist, 'media/sphere', f));
  sphereBytes += b.length;
  ok(f.endsWith('.webp') && !/EXIF|XMP |<x:xmpmeta|ICCP/.test(b.toString('latin1')), `sphere photo ${f} is metadata-free WebP`);
}
ok(sphereBytes <= 200 * 1024, `sphere photos total ${sphereBytes} B within 200 KiB`);

// 8. Direction contract never ships
ok(!/THESIS:|OWN-WORLD:|FIRST VIEWPORT:|seed 9d4ae3bc/.test(html), 'design contract text leaked into build');

if (fail.length) { console.error('check-dist FAILED:\n- ' + fail.join('\n- ')); process.exit(1); }
console.log(`check-dist OK: ${ROUTES.length} routes (${routesFound.length} html files), ${checked} local references resolved; noindex=${!indexing}; integrations honest; 15 supplied names exact; no fixture leak; no private patterns.`);
