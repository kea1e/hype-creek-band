#!/usr/bin/env node
// Minimal static file server for the isolated TEST fixture build, so it can run beside the
// review preview (astro preview allows one instance per project). Local only, 127.0.0.1.
// Usage: node scripts/serve-static.mjs <dir> <port>
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'dist-fixture');
const port = Number(process.argv[3] || 4326);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.txt': 'text/plain' };

createServer(async (req, res) => {
  try {
    let p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(root)) throw new Error('outside root');
    if ((await stat(p).catch(() => null))?.isDirectory()) p = path.join(p, 'index.html');
    const body = await readFile(p);
    const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
    const head = { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'x-robots-tag': 'noindex, nofollow' };
    if (range) {
      const start = Number(range[1]); const end = range[2] ? Number(range[2]) : body.length - 1;
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': end - start + 1 });
      res.end(body.subarray(start, end + 1));
    } else { res.writeHead(200, { ...head, 'content-length': body.length }); res.end(body); }
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
