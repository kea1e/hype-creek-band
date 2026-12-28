// @ts-check
import { defineConfig } from 'astro/config';

// BASE_PATH lets the same source build for a domain root (default, Cloudflare)
// or a project subpath, e.g. BASE_PATH=/hype-creek-band/ npm run build
const base = process.env.BASE_PATH || '/';
// DIST_DIR keeps the isolated TEST fixture build (FEED_FIXTURES=1) out of the normal dist/.
const outDir = process.env.DIST_DIR || 'dist';

export default defineConfig({
  site: process.env.SITE_URL || 'https://hypecreekband.com',
  base,
  output: 'static',
  outDir,
  trailingSlash: 'ignore',
  build: { assets: '_assets', inlineStylesheets: 'auto' },
  server: { host: '127.0.0.1', port: 4321 },
  preview: { host: '127.0.0.1', port: 4325 },
  devToolbar: { enabled: false },
  // The click-loaded band sphere chunk (Three.js renderer + kit) is ~550 KB raw / ~136 KB gzip.
  // It never loads before "Load 3D gallery" is pressed (tests/e2e/sphere.spec.ts), so the
  // default 500 KB warning is raised just above it rather than ignored.
  vite: { build: { chunkSizeWarningLimit: 600 } },
});
