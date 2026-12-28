// Regression test for scripts/check-dist.mjs: runs the REAL checker against isolated copies
// of the built output. The untouched copy must pass. Each copy with one synthetic public
// contact (in an HTML page, an emitted JS file or an emitted JSON file) must fail with a
// nonzero exit. Copies go to a temp directory and are always removed; dist/ is never modified.
// Run after `npm run build` (part of `npm run test:dist`).
import { mkdtempSync, cpSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.resolve(root, process.env.DIST_DIR || 'dist');
const checker = path.join(root, 'scripts/check-dist.mjs');
if (!existsSync(path.join(dist, 'index.html'))) { console.error('check-dist-selftest: build first (no dist/index.html)'); process.exit(1); }

// Synthetic contacts only (reserved example domain and 555 numbers); never real band data.
const cases = [
  { name: 'baseline (untouched copy)', expect: 'pass', edit: () => {} },
  { name: 'HTML page with mailto + Email us + phone', expect: 'fail', edit: (d) => {
    const p = path.join(d, 'media/index.html');
    writeFileSync(p, readFileSync(p, 'utf8').replace('</body>', '<div hidden><a href="mailto:fixture@example.invalid">Email us</a> (202) 555-0104</div></body>'));
  } },
  { name: 'inert JS with an email address', expect: 'fail', edit: (d) => writeFileSync(path.join(d, 'qa-inert.js'), '/* never executed */ const sample = { bookingRep: "fixture@example.invalid" };') },
  { name: 'JSON with telephone key and number', expect: 'fail', edit: (d) => writeFileSync(path.join(d, 'qa-inert.json'), '{"telephone":"(202) 555-0104"}') },
  { name: 'JSON with a bare tel: link', expect: 'fail', edit: (d) => writeFileSync(path.join(d, 'qa-tel.json'), '{"alternate":"tel:2025550104"}') },
  { name: 'JS with an HTML-entity-encoded email', expect: 'fail', edit: (d) => writeFileSync(path.join(d, 'qa-entity.js'), 'const s = "fixture&#64;example.invalid";') },
];

let bad = 0;
for (const c of cases) {
  const dir = mkdtempSync(path.join(tmpdir(), 'hc-checkdist-'));
  try {
    cpSync(dist, dir, { recursive: true });
    c.edit(dir);
    const r = spawnSync(process.execPath, [checker], { cwd: root, env: { ...process.env, DIST_DIR: dir }, encoding: 'utf8' });
    if (r.error || r.status === null) throw r.error || new Error(`checker did not exit (${c.name})`);
    const got = r.status === 0 ? 'pass' : 'fail';
    const ok = got === c.expect;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'BAD '} ${c.name}: expected ${c.expect}, checker exit ${r.status}`);
    if (!ok) console.log((r.stdout + r.stderr).trim().split('\n').slice(0, 8).map((l) => `     ${l}`).join('\n'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
if (bad) { console.error(`check-dist-selftest FAILED: ${bad} of ${cases.length} cases`); process.exit(1); }
console.log(`check-dist-selftest OK: ${cases.length} cases (1 baseline pass, ${cases.length - 1} injected leaks rejected)`);
