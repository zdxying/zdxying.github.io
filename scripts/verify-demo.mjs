#!/usr/bin/env node
// Minimal smoke check for the site demo assets, manifest, shared markup and
// the solver adapter used by the browser page.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CylinderSolver, loadSolverModule, preheatStepsFor } from '../js/demo/solver.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assetDir = join(root, 'assets', 'demo', 'cylinder2d');

function fail(message) {
  console.error(`[verify-demo] FAIL: ${message}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

const manifest = JSON.parse(readFileSync(join(assetDir, 'manifest.json'), 'utf8'));
assert(manifest.name === 'cylinder2d', 'unexpected manifest name');
assert(manifest.cse === true, 'manifest should record a cse build');
assert(typeof manifest.checksum100 === 'number', 'manifest missing checksum100');

for (const [name, info] of Object.entries(manifest.files)) {
  const buf = readFileSync(join(assetDir, name));
  assert(buf.length === info.bytes, `${name} size mismatch`);
  const digest = createHash('sha256').update(buf).digest('hex');
  assert(digest === info.sha256, `${name} sha256 mismatch`);
}

for (const [page, scriptPath] of [
  ['index.html', 'js/cylinder-demo.js'],
  ['zh/index.html', '../js/cylinder-demo.js'],
]) {
  const html = readFileSync(join(root, page), 'utf8');
  assert(html.includes('id="demo"'), `${page} missing demo section`);
  assert(html.includes(scriptPath), `${page} missing script ${scriptPath}`);
  assert(!html.includes('id="demo-canvas"'), `${page} still embeds demo markup`);
}

globalThis.document = { documentElement: { lang: 'en' } };
const markup = await import('../js/demo/markup.js');
assert(markup.renderDemoMarkup('en').includes('id="demo-canvas"'), 'English markup missing canvas');
assert(markup.renderDemoMarkup('en').includes('Speed max'), 'English markup missing speed max');
assert(markup.renderDemoMarkup('zh').includes('速度上限'), 'Chinese markup missing speed max');

const module = await loadSolverModule(
  pathToFileURL(join(assetDir, 'cylinder2d.js')).href,
  {
    wasmBinary: readFileSync(join(assetDir, 'cylinder2d.wasm')),
    print: () => {},
    printErr: () => {},
  }
);

const solver = CylinderSolver.create(module, {
  nx: 320, ny: 128, uInlet: 0.06, tau: 0.56,
  cx: 80, cy: 64, radius: 10,
});
solver.step(100);
assert(solver.stepCount === 100, 'step counter mismatch after 100 steps');
let checksum = 0;
for (const value of solver.velocityView()) checksum += value;
assert(
  Math.abs(checksum - manifest.checksum100) < 1e-3,
  `100-step checksum mismatch: ${checksum}`
);
solver.destroy();

const site = CylinderSolver.create(module, {
  nx: 200, ny: 80, uInlet: 0.08, tau: 0.55,
  cx: 50, cy: 40, radius: 8,
});
const siteParams = site.params();
assert(site.nx === 200 && site.ny === 80, 'site default dimensions mismatch');
assert(Math.abs(siteParams.re - 76.8) < 0.05, `site default Re mismatch: ${siteParams.re}`);
assert(preheatStepsFor(siteParams.u, siteParams.radius) === 2500, 'site preheat steps mismatch');
site.step(10);
for (const value of site.velocityView()) {
  assert(Number.isFinite(value), 'non-finite velocity in site default');
}
const moved = site.setCylinder(90, 40, 8);
assert(Math.abs(moved.x - 90) < 0.1, 'setCylinder readback mismatch');
site.resetWithParams(0.08, 0.55);
assert(site.stepCount === 0, 'resetWithParams did not reset step count');
site.destroy();

console.log(
  `[verify-demo] OK checksum=${checksum.toFixed(9)} Re=${siteParams.re.toFixed(1)} ` +
  `commit=${String(manifest.sourceCommit).slice(0, 12)}`
);
