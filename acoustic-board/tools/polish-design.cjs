#!/usr/bin/env node
/*
 * polish-design.cjs — 对 design-search 选出的 A2 做密网格强化局部搜索：
 *   step5 网格全变量坐标下降 + 多次随机扰动重启；step2 密网格终检；
 *   原地更新 out/data/designs.json（原搜索 A2 备份为 designs.A2Search）。
 * 用法：node tools/polish-design.cjs
 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');

const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'out', 'data');
const file = path.join(dataDir, 'designs.json');
const designs = JSON.parse(fs.readFileSync(file, 'utf8'));
const net = JSON.parse(fs.readFileSync(path.join(dataDir, 'network-g3.json'), 'utf8'));
const SPEC = designs.spec;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const grid = [];
for (let f = 200; f <= 760; f += 5) grid.push(+f.toFixed(1));
for (let f = 1150; f <= 2700; f += 5) grid.push(+f.toFixed(1));
const denseGrid = [];
for (let f = 200; f <= 760; f += 2) denseGrid.push(+f.toFixed(1));
for (let f = 1150; f <= 2700; f += 2) denseGrid.push(+f.toFixed(1));

function evaluate(arr, freqs) {
  const res = E.solveTransfer(net, arr, freqs);
  const sp = E.evaluateSpec(res, SPEC);
  const cx1 = sp.R1.band.meanDb - sp.R1.xt.maxDb;
  const cx2 = sp.R2.band.meanDb - sp.R2.xt.maxDb;
  const cxp = A.complexity(arr);
  const J = sp.deficit - 0.03 * Math.max(0, sp.margin) - 0.012 * (cx1 + cx2)
    + 0.004 * cxp.dStrips + 0.05 * cxp.tunedNodes;
  return { J, sp };
}
function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

function cd(arr, passes, seed, label) {
  const rng = E.mulberry32(seed);
  let cur = evaluate(arr, grid);
  const nodeVars = net.nodes.map((_, n) => n).filter(n => n !== arr.source && !arr.receivers.includes(n));
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    const t0 = Date.now();
    for (const e of shuffle([...Array(net.edges.length).keys()], rng)) {
      const old = arr.strips[e]; arr.strips[e] = old === 1 ? 0 : 1;
      const t = evaluate(arr, grid);
      if (t.J < cur.J - 1e-10) { cur = t; improved = true; } else arr.strips[e] = old;
    }
    for (const n of shuffle(nodeVars.slice(), rng)) {
      const oldK = arr.kits[n]; let bestK = oldK, best = cur;
      for (const k of E.KIT_IDS) {
        if (k === oldK) continue;
        arr.kits[n] = k;
        const t = evaluate(arr, grid);
        if (t.J < best.J - 1e-10) { best = t; bestK = k; }
      }
      arr.kits[n] = bestK;
      if (bestK !== oldK) { cur = best; improved = true; }
    }
    log(`  [${label}] pass ${pass}: J=${cur.J.toFixed(3)} deficit=${cur.sp.deficit.toFixed(2)} margin=${cur.sp.margin.toFixed(2)} ok=${cur.sp.ok} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    if (!improved) break;
  }
  return { arr, J: cur.J, sp: cur.sp };
}

function denseSummary(arr) {
  const res = E.solveTransfer(net, arr, denseGrid);
  const sp = E.evaluateSpec(res, SPEC);
  return { ok: sp.ok, deficit: +sp.deficit.toFixed(3), margin: +sp.margin.toFixed(3), spec: sp.spec,
    R1: { band: sp.R1.band, xt: sp.R1.xt }, R2: { band: sp.R2.band, xt: sp.R2.xt } };
}

const base = A.deserialize(net, designs.designs.A2.arr);
const before = denseSummary(base);
log(`抛光前 A2 密网格(step2): ok=${before.ok} margin=${before.margin} deficit=${before.deficit}`);

let best = cd(base, 5, 31337, 'main');
const history = [{ stage: 'main', J: +best.J.toFixed(3), margin: +best.sp.margin.toFixed(2), ok: best.sp.ok }];

// 随机扰动重启
const kicks = [
  { kEdge: 6, kKit: 4, passes: 3, seed: 11 },
  { kEdge: 14, kKit: 8, passes: 3, seed: 22 },
  { kEdge: 24, kKit: 12, passes: 4, seed: 33 },
];
for (const kk of kicks) {
  const rng = E.mulberry32(kk.seed * 7919);
  const trial = clone(best.arr);
  const eids = shuffle([...Array(net.edges.length).keys()], rng);
  for (let i = 0; i < kk.kEdge; i++) trial.strips[eids[i]] = trial.strips[eids[i]] === 1 ? 0 : 1;
  const nodeVars = net.nodes.map((_, n) => n).filter(n => n !== trial.source && !trial.receivers.includes(n));
  shuffle(nodeVars, rng);
  for (let i = 0; i < kk.kKit; i++) trial.kits[nodeVars[i]] = E.KIT_IDS[(rng() * 4) | 0];
  const out = cd(trial, kk.passes, kk.seed, `kick${kk.kEdge}`);
  history.push({ stage: `kick${kk.kEdge}`, J: +out.J.toFixed(3), margin: +out.sp.margin.toFixed(2), ok: out.sp.ok });
  if (out.J < best.J) { best = out; log(`  -> kick${kk.kEdge} 刷新最优 J=${best.J.toFixed(3)}`); }
}
function clone(a) { return { label: a.label, source: a.source, receivers: a.receivers.slice(), strips: a.strips.slice(), kits: a.kits.slice() }; }

const after = denseSummary(best.arr);
log(`抛光后 A2 密网格(step2): ok=${after.ok} margin=${after.margin} deficit=${after.deficit}`);
log(`  R1B1 min ${after.R1.band.minDb.toFixed(1)} mean ${after.R1.band.meanDb.toFixed(1)} | R2B2 min ${after.R2.band.minDb.toFixed(1)} mean ${after.R2.band.meanDb.toFixed(1)} | xt ${after.R1.xt.maxDb.toFixed(1)}/${after.R2.xt.maxDb.toFixed(1)}`);

// 备份搜索版并写入抛光版
designs.designs.A2Search = designs.designs.A2;
best.arr.label = 'A2-optimized-polished';
designs.designs.A2 = {
  meta: { label: best.arr.label },
  arr: A.serialize(best.arr),
  dense: after,
  complexity: A.complexity(best.arr),
  polishedFromSearchMargin: before.margin,
};
designs.polish = {
  at: new Date().toISOString(), spec: SPEC, gridStep: 5, denseStep: 2,
  before: { ok: before.ok, margin: before.margin, deficit: before.deficit },
  after: { ok: after.ok, margin: after.margin, deficit: after.deficit },
  history,
};
fs.writeFileSync(file, JSON.stringify(designs, null, 1));
log('designs.json 已更新（原搜索 A2 -> designs.A2Search）');
