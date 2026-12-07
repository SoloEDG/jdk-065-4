#!/usr/bin/env node
/*
 * final-feasibility.cjs — A2 最终可行性精修：
 *  在抛光版 A2 基础上，去掉复杂度正则，用 step2 密网格全变量坐标下降，
 *  再对最紧频点做单频快速下降，最后 step1 网格终检；更新 designs.json 的 A2。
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

const g2 = [];
for (let f = 200; f <= 760; f += 2) g2.push(+f.toFixed(1));
for (let f = 1150; f <= 2700; f += 2) g2.push(+f.toFixed(1));
const g1 = [];
for (let f = 200; f <= 760; f += 1) g1.push(f);
for (let f = 1150; f <= 2700; f += 1) g1.push(f);

function obj(arr, freqs) {
  const res = E.solveTransfer(net, arr, freqs);
  const sp = E.evaluateSpec(res, SPEC);
  return { J: sp.deficit - 0.1 * sp.margin, sp, res };
}
function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

const arr = A.deserialize(net, designs.designs.A2.arr);
const nodeVars = net.nodes.map((_, n) => n).filter(n => n !== arr.source && !arr.receivers.includes(n));

function cdGrid(freqs, passes, seed, tag) {
  const rng = E.mulberry32(seed);
  let cur = obj(arr, freqs);
  for (let pass = 0; pass < passes; pass++) {
    let improved = false; const t0 = Date.now();
    for (const e of shuffle([...Array(net.edges.length).keys()], rng)) {
      const old = arr.strips[e]; arr.strips[e] = old === 1 ? 0 : 1;
      const t = obj(arr, freqs);
      if (t.J < cur.J - 1e-11) { cur = t; improved = true; } else arr.strips[e] = old;
    }
    for (const n of shuffle(nodeVars.slice(), rng)) {
      const oldK = arr.kits[n]; let bk = oldK, best = cur;
      for (const k of E.KIT_IDS) { if (k === oldK) continue; arr.kits[n] = k; const t = obj(arr, freqs); if (t.J < best.J - 1e-11) { best = t; bk = k; } }
      arr.kits[n] = bk; if (bk !== oldK) { cur = best; improved = true; }
    }
    log(`  [${tag}] pass${pass}: deficit=${cur.sp.deficit.toFixed(3)} margin=${cur.sp.margin.toFixed(2)} ok=${cur.sp.ok} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    if (!improved) break;
  }
  return cur;
}

function tightFreqs(sp) {
  // 六个判据中裕量最小的频点
  const cands = [
    { f: sp.R1.band.minFreq, recv: 0, kind: 'R1-B1-min' },
    { f: sp.R2.band.minFreq, recv: 1, kind: 'R2-B2-min' },
    { f: sp.R1.xt.maxFreq, recv: 0, kind: 'R1-B2-xt' },
    { f: sp.R2.xt.maxFreq, recv: 1, kind: 'R2-B1-xt' },
  ];
  return cands;
}

function cdSingle(f, recv, passes, seed) {
  const rng = E.mulberry32(seed);
  const target = arr.receivers[recv];
  const mag = () => { const P = E.solveFrequency(net, arr, f); return Math.hypot(P.pr[target], P.pi[target]); };
  let best = mag();
  for (let pass = 0; pass < passes; pass++) {
    let imp = false;
    for (const e of shuffle([...Array(net.edges.length).keys()], rng)) {
      const old = arr.strips[e]; arr.strips[e] = old === 1 ? 0 : 1;
      const m = mag();
      if (m < best * (1 - 1e-7)) { best = m; imp = true; } else arr.strips[e] = old;
    }
    for (const n of shuffle(nodeVars.slice(), rng)) {
      const oldK = arr.kits[n]; let bk = oldK, bm = best;
      for (const k of E.KIT_IDS) { if (k === oldK) continue; arr.kits[n] = k; const m = mag(); if (m < bm * (1 - 1e-7)) { bm = m; bk = k; } }
      arr.kits[n] = bk; if (bk !== oldK) { best = bm; imp = true; }
    }
    if (!imp) break;
  }
  log(`  [single ${f}Hz R${recv + 1}] -> ${E.db(best).toFixed(2)} dB`);
}

log('Phase A: step2 密网格 CD（无复杂度惩罚）...');
cdGrid(g2, 4, 4242, 'g2');

log('Phase B: step1 终检并对最紧频点单频下降 ...');
let check = obj(arr, g1);
log(`step1 终检: ok=${check.sp.ok} margin=${check.sp.margin.toFixed(2)} deficit=${check.sp.deficit.toFixed(3)}`);
log(`  R1B1 min ${check.sp.R1.band.minDb.toFixed(2)}@${check.sp.R1.band.minFreq} mean ${check.sp.R1.band.meanDb.toFixed(2)} | R2B2 min ${check.sp.R2.band.minDb.toFixed(2)}@${check.sp.R2.band.minFreq} mean ${check.sp.R2.band.meanDb.toFixed(2)}`);
log(`  xt R1/B2 ${check.sp.R1.xt.maxDb.toFixed(2)}@${check.sp.R1.xt.maxFreq} | R2/B1 ${check.sp.R2.xt.maxDb.toFixed(2)}@${check.sp.R2.xt.maxFreq}`);
for (const c of tightFreqs(check.sp)) {
  const marginComp = c.kind.includes('min') ? (c.recv === 0 ? check.sp.R1.band.minDb - SPEC.passMinDb : check.sp.R2.band.minDb - SPEC.passMinDb)
    : (SPEC.xtMaxDb - (c.recv === 0 ? check.sp.R1.xt.maxDb : check.sp.R2.xt.maxDb));
  if (marginComp < 1.0 && c.f != null) cdSingle(c.f, c.recv, 3, 7000 + c.f);
}
// 单频调整后再用 g2 平衡一轮
cdGrid(g2, 2, 99, 'g2-rebalance');
check = obj(arr, g1);
const finalSummary = { ok: check.sp.ok, deficit: +check.sp.deficit.toFixed(3), margin: +check.sp.margin.toFixed(3), spec: SPEC,
  R1: { band: check.sp.R1.band, xt: check.sp.R1.xt }, R2: { band: check.sp.R2.band, xt: check.sp.R2.xt } };
log(`最终 step1: ok=${finalSummary.ok} margin=${finalSummary.margin} deficit=${finalSummary.deficit}`);
log(`  R1B1 min ${finalSummary.R1.band.minDb.toFixed(2)}@${finalSummary.R1.band.minFreq} mean ${finalSummary.R1.band.meanDb.toFixed(2)} | R2B2 min ${finalSummary.R2.band.minDb.toFixed(2)}@${finalSummary.R2.band.minFreq} mean ${finalSummary.R2.band.meanDb.toFixed(2)}`);
log(`  xt R1/B2 ${finalSummary.R1.xt.maxDb.toFixed(2)}@${finalSummary.R1.xt.maxFreq} | R2/B1 ${finalSummary.R2.xt.maxDb.toFixed(2)}@${finalSummary.R2.xt.maxFreq}`);

designs.designs.A2Polished = designs.designs.A2;
arr.label = 'A2-final';
designs.designs.A2 = { meta: { label: arr.label }, arr: A.serialize(arr), dense: finalSummary, complexity: A.complexity(arr), finalFeasibility: { at: new Date().toISOString(), gridStep: 1, margin: finalSummary.margin, ok: finalSummary.ok } };
designs.finalFeasibility = finalSummary;
fs.writeFileSync(file, JSON.stringify(designs, null, 1));
log('designs.json A2 已更新为最终可行性版（抛光版备份 A2Polished）');
