#!/usr/bin/env node
// Writes host config into dist/. Preview/demo builds (default) send noindex both as
// <meta name="robots"> and as an X-Robots-Tag header (Cloudflare Pages _headers),
// while robots.txt keeps crawling allowed so crawlers can actually see the noindex.
import { writeFile } from 'node:fs/promises';
const indexing = process.env.SITE_INDEXING === 'true';
const headers = [
  '/*',
  indexing ? null : '  X-Robots-Tag: noindex, nofollow',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '/_assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
].filter(Boolean).join('\n') + '\n';
const dist = process.env.DIST_DIR || 'dist';
await writeFile(`${dist}/_headers`, headers);
await writeFile(`${dist}/robots.txt`, 'User-agent: *\nAllow: /\n');
console.log(`postbuild: indexing=${indexing ? 'ON (production)' : 'OFF (noindex preview)'}`);
