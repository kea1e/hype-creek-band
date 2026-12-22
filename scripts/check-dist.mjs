#!/usr/bin/env node
// Static checks over the built site: references resolve, preview is noindex,
// integrations are honest, and nothing private ships.
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve(process.env.DIST_DIR || 'dist');
const fail = [];
const ok = (cond, msg) => { if (!cond) fail.push(msg); };
const html = await readFile(path.join(dist, 'index.html'), 'utf8');
const base = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');

// 1. Every local src/srcset/href/poster resolves to a file in dist
const refs = new Set();
for (const m of html.matchAll(/\s(?:src|href|poster|data-mobile|data-poster-mobile)="([^"]+)"/g)) refs.add(m[1]);
for (const m of html.matchAll(/\ssrcset="([^"]+)"/g)) m[1].split(',').forEach((s) => refs.add(s.trim().split(/\s+/)[0]));
let checked = 0;
for (const r of refs) {
  if (!r.startsWith(base) || r.startsWith('//')) continue;
  const rel = decodeURIComponent(r.slice(base.length).split(/[?#]/)[0]);
  if (!rel) continue;
  try { await stat(path.join(dist, rel)); checked++; } catch { fail.push(`missing asset: ${r}`); }
}

// 2. Preview indexing gate
const indexing = process.env.SITE_INDEXING === 'true';
if (!indexing) {
  ok(/<meta name="robots" content="noindex, nofollow">/.test(html), 'preview build must carry meta robots noindex');
  const headers = await readFile(path.join(dist, '_headers'), 'utf8').catch(() => '');
  ok(/X-Robots-Tag: noindex/.test(headers), '_headers must send X-Robots-Tag: noindex for preview');
  ok(!/<link rel="canonical"/.test(html), 'preview must not declare a canonical');
}
const robots = await readFile(path.join(dist, 'robots.txt'), 'utf8').catch(() => '');
ok(!/Disallow:\s*\/\s*$/m.test(robots), 'robots.txt must not block crawling (crawlers must see noindex)');

// 3. SEO essentials present as real HTML
ok(/<title>[^<]{20,70}<\/title>/.test(html), 'title 20-70 chars');
ok(/<meta name="description" content="[^"]{70,170}"/.test(html), 'meta description 70-170 chars');
ok((html.match(/<h1[\s>]/g) || []).length === 1, 'exactly one h1');
ok(/Nashville/.test(html) && /wedding/i.test(html) && /corporate/i.test(html), 'core positioning copy is crawlable');
const imgsNoAlt = [...html.matchAll(/<img(?![^>]*\balt=)[^>]*>/g)].length;
ok(imgsNoAlt === 0, `${imgsNoAlt} <img> without alt attribute`);

// 4. Booking paths and media
ok(html.includes('https://forms.gle/7BTJm1ptHvGcbeki7'), 'existing booking form link present');
ok(html.includes('mailto:hypecreek@gmail.com'), 'mailto present');
ok(html.includes('tel:+16159051941'), 'updated tel link present');
ok(html.includes('(615) 905-1941'), 'updated displayed phone present');
ok(!html.includes('(757)') && !html.includes('tel:+1757'), 'retired phone absent');
for (const id of ['9UNndIRTuFo', 'rgfaOXI15xU', '4mZ4tFKX8M8', '6gWCe1B_qwE']) ok(html.includes(id), `YouTube reel ${id} referenced`);
ok(/<video[^>]*muted/.test(html), 'hero video is muted');
const heroHtml = (html.match(/<section[^>]*data-hero[\s\S]*?<\/section>/) || [''])[0];
ok(heroHtml.length > 0, 'hero section found');
ok(!/youtube|<iframe|data-yt/i.test(heroHtml), 'hero must not embed or reference YouTube (silent self-hosted loop only)');
ok(!/<video[^>]*\scontrols[\s>=]/.test(heroHtml), 'hero video must not expose native controls (no unmute path)');
ok(/href="#watch"/.test(heroHtml), 'hero reel CTA links to the Watch section');
ok(!/<video[^>]*\sautoplay/.test(html), 'no autoplay attribute (JS decides; reduced-motion respected)');

// 5. Honest integrations
const cal = JSON.parse(await readFile('src/data/feeds/calendar.json', 'utf8'));
const ig = JSON.parse(await readFile('src/data/feeds/instagram.json', 'utf8'));
if (cal.state === 'disconnected') {
  ok(html.includes('Calendar connection pending'), 'disconnected calendar must say pending');
  ok(!html.includes('cal__list'), 'no show list rendered while calendar disconnected');
}
if (ig.state === 'disconnected') ok(/Instagram feed connection pending|Curated picks/.test(html), 'disconnected Instagram must say so');
ok(!/scontent|cdninstagram|fbcdn/.test(html), 'no Instagram CDN URLs shipped');

// 6. Nothing private or internal in any shipped text file
const bad = [/\/Users\//, /research\//, /docs\/internal/, /simon-email/i, /simon-imessage/i, /drive\.google\.com/, /docs\.google\.com\/(document|spreadsheets)/, /calendar\/ical\/[^"]*private-/, /AIza[0-9A-Za-z_-]{20,}/, /IGQ[A-Za-z0-9_-]{20,}/, /EAA[A-Za-z0-9]{20,}/, /BEGIN (RSA|PRIVATE)/, /\$\s?7000|\$\s?7800|\$\s?8500/];
async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (/\.(html|js|css|json|txt|xml|webmanifest)$|_headers$/.test(e.name)) {
      const t = await readFile(p, 'utf8');
      for (const re of bad) if (re.test(t)) fail.push(`private/secret pattern ${re} in ${path.relative(dist, p)}`);
    }
  }
}
await walk(dist);

// 7. Direction contract never ships
ok(!/THESIS:|OWN-WORLD:|FIRST VIEWPORT:|seed 9d4ae3bc/.test(html), 'design contract text leaked into build');

if (fail.length) { console.error('check-dist FAILED:\n- ' + fail.join('\n- ')); process.exit(1); }
console.log(`check-dist OK: ${checked} local references resolved; noindex=${!indexing}; integrations honest; no private patterns.`);
