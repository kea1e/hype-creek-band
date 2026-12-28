#!/usr/bin/env node
// Seed last-good feed snapshots from the DEPLOYED site before a scheduled refresh.
// Usage: node scripts/seed-feeds.mjs https://example.org/base/
// Reads <site>/feeds/snapshot/{calendar,instagram}.json and the cached images they reference,
// validates them, and writes them where refresh-feeds.mjs looks for the previous snapshot.
// Missing or invalid remote data is skipped: the refresh then starts from the committed
// disconnected snapshot, which is the honest default. Never commits anything.
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { safeImagePath, validSnapshot } from '../src/lib/feeds/seed.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = (process.argv[2] || '').replace(/\/?$/, '/');
if (!/^https:\/\//.test(site)) { console.log('seed-feeds: no https site URL given; skipped'); process.exit(0); }

for (const [file, source] of [['calendar.json', 'google-calendar'], ['instagram.json', 'instagram']]) {
  try {
    const res = await fetch(new URL(`feeds/snapshot/${file}`, site));
    if (!res.ok) { console.log(`seed-feeds: ${file} HTTP ${res.status}; skipped`); continue; }
    const snap = await res.json();
    if (!validSnapshot(snap, source)) { console.log(`seed-feeds: ${file} failed validation; skipped`); continue; }
    if (source === 'instagram') {
      await mkdir(path.join(root, 'public/feeds/instagram'), { recursive: true });
      for (const it of snap.items) {
        const rel = safeImagePath(it.localImage);
        if (!rel) { it.localImage = null; continue; }
        const img = await fetch(new URL(rel, site)).catch(() => null);
        if (img?.ok && (img.headers.get('content-type') || '').startsWith('image/')) {
          await writeFile(path.join(root, 'public', rel), Buffer.from(await img.arrayBuffer()));
        } else it.localImage = null;
      }
    }
    await writeFile(path.join(root, 'src/data/feeds', file), JSON.stringify(snap, null, 2) + '\n');
    console.log(`seed-feeds: ${file} seeded (${snap.state}, ${snap.items.length} items)`);
  } catch (err) {
    console.log(`seed-feeds: ${file} not seeded (${String(err?.message || err).slice(0, 120)})`);
  }
}
