// @ts-check
import { defineConfig } from 'astro/config';

// BASE_PATH lets the same source build for a domain root (default, Cloudflare)
// or a project subpath, e.g. BASE_PATH=/hype-creek-band/ npm run build
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  site: process.env.SITE_URL || 'https://hypecreekband.com',
  base,
  output: 'static',
  trailingSlash: 'ignore',
  build: { assets: '_assets', inlineStylesheets: 'auto' },
  server: { host: '127.0.0.1', port: 4321 },
  preview: { host: '127.0.0.1', port: 4325 },
  devToolbar: { enabled: false },
});
