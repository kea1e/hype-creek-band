#!/usr/bin/env node
// Server-side feed refresh. Run at build time or on a schedule (see README "Live feeds").
// Reads secrets ONLY from the environment; writes public-safe snapshots:
//   src/data/feeds/calendar.json, src/data/feeds/instagram.json, public/feeds/instagram/*.jpg
// Missing credentials produce an honest "disconnected" snapshot, never sample data.
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { emptySnapshot, mergeOutcome } from '../src/lib/feeds/types.ts';
import { fetchPublicShows } from '../src/lib/feeds/calendar.ts';
import { fetchLatestPosts } from '../src/lib/feeds/instagram.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'src/data/feeds');
const imgDir = path.join(root, 'public/feeds/instagram');
const env = process.env;

async function readPrev(name) {
  try { return JSON.parse(await readFile(path.join(dataDir, name), 'utf8')); } catch { return null; }
}
async function write(name, snap) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, name), JSON.stringify(snap, null, 2) + '\n');
  console.log(`${name}: ${snap.state} (${snap.items.length} items) — ${snap.message}`);
}

async function cacheImages(posts) {
  await mkdir(imgDir, { recursive: true });
  const keep = new Set();
  for (const p of posts) {
    if (!p.remoteImage) continue;
    const file = `${p.id.replace(/[^0-9A-Za-z_-]/g, '')}.jpg`;
    try {
      const res = await fetch(p.remoteImage);
      const type = res.headers.get('content-type') || '';
      if (res.ok && type.startsWith('image/')) {
        await writeFile(path.join(imgDir, file), Buffer.from(await res.arrayBuffer()));
        p.localImage = `feeds/instagram/${file}`;
        keep.add(file);
      }
    } catch { /* leave localImage null; card falls back to text + permalink */ }
    p.remoteImage = null; // CDN URLs expire; never ship them
  }
  for (const f of await readdir(imgDir).catch(() => [])) if (f.endsWith('.jpg') && !keep.has(f)) await unlink(path.join(imgDir, f));
}

// Calendar
{
  const prev = await readPrev('calendar.json');
  const out = await fetchPublicShows({ calendarId: env.GCAL_PUBLIC_CALENDAR_ID, apiKey: env.GCAL_API_KEY });
  const snap = !out.ok && out.disconnected
    ? emptySnapshot('google-calendar', out.error)
    : mergeOutcome(prev, out, 'google-calendar');
  await write('calendar.json', snap);
}

// Instagram
{
  const prev = await readPrev('instagram.json');
  const out = await fetchLatestPosts({ accessToken: env.IG_ACCESS_TOKEN, apiVersion: env.IG_API_VERSION });
  if (out.ok) await cacheImages(out.items);
  const snap = !out.ok && out.disconnected
    ? emptySnapshot('instagram', out.error)
    : mergeOutcome(prev, out, 'instagram');
  await write('instagram.json', snap);
}
