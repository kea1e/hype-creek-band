// Resolve an isolated Playwright chrome-headless-shell (never Google Chrome.app).
// Override with PW_HEADLESS_SHELL=/path/to/chrome-headless-shell
import { readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
export function headlessShell() {
  if (process.env.PW_HEADLESS_SHELL) return process.env.PW_HEADLESS_SHELL;
  const cache = path.join(homedir(), 'Library/Caches/ms-playwright');
  const dirs = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
  for (const d of dirs) {
    for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64']) {
      const bin = path.join(cache, d, sub, 'chrome-headless-shell');
      if (existsSync(bin)) return bin;
    }
  }
  return undefined; // fall back to Playwright's default resolution
}
