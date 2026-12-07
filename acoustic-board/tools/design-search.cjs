#!/usr/bin/env node
/*
 * design-search.cjs — 布置搜索
 *  Stage1 全部 45 个外环接收端对 × 粗网格坐标下降（启发式初值），按目标排名
 *  Stage2 前三名对 × 细网格多轮坐标下降（边条型翻转 + 节点套件选择）
 *  Stage3 选定全局最优 A2；A0=全硬条基准、A1=几何启发式；A3=定向加深的环路抵消演示
 * 输出 out/data/designs.json
 *
 * 用法：
 *   node tools/design-search.cjs            # 全流程（后台数分钟）
 *   QUICK=1 node tools/design-search.cjs    # 只做 0/3 对的快速验证
 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');

const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'out', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const net = JSON.parse(fs.readFileSync(path.join(dataDir, 'network-g3.json'), 'utf8'));

const QUICK = !!process.env.QUICK;
const log = (...a) => { console.log(new Date().toISOString().slice(11, 19), ...a); };

/* 发布给样板的规格（搜索目标阈值；最终用更密网格复核） */
const SPEC = { passMinDb: -12.0, meanMinDb: -7.0, xtMaxDb: -14.0 };

function grid(lo1, hi1, s1, lo2, hi2, s2) {
  const f = [];
  for (let x = lo1; x <= hi1 + 1e-9; x += s1) f.push(+x.toFixed(2));
  for (let x = lo2; x <= hi2 + 1e-9; x += s2) f.push(+x.toFixed(2));
  return f;
}
const GRID_COARSE = grid(200, 760, 40, 1150, 2700, 80);           // 35 点
const GRID_FINE = grid(200, 760, 10, 1150, 2700, 10);             // 213 点
const GRID_DENSE = grid(180, 780, 4, 1100, 2750, 4);              // 560 点（复核）

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

function evaluate(net, arr, freqs, spec) {
  const res = E.solveTransfer(net, arr, freqs);
  const sp = E.evaluateSpec(res, spec);
  const cx1 = sp.R1.band.meanDb - sp.R1.xt.maxDb; // R1：目标低段 vs 高段串音
  const cx2 = sp.R2.band.meanDb - sp.R2.xt.maxDb;
  const cxp = A.complexity(arr);
  const J = sp.deficit
    - 0.03 * Math.max(0, sp.margin)
    - 0.012 * (cx1 + cx2)
    + 0.004 * cxp.dStrips + 0.05 * cxp.tunedNodes;
  return { J, sp, cx1, cx2 };
}

/** 首改进坐标下降：边翻转 + 节点套件枚举 */
function coordinateDescent(net, arr, freqs, spec, opts) {
  const rng = E.mulberry32(opts.seed || 1);
  let cur = evaluate(net, arr, freqs, spec);
  const history = [];
  const nodeVars = net.nodes.map((_, n) => n).filter(n => n !== arr.source && !arr.receivers.includes(n));
  for (let pass = 0; pass < (opts.passes || 4); pass++) {
    let improved = false;
    const t0 = Date.now();
    // --- 边变量：H<->D ---
    const edgeOrder = shuffle([...Array(net.edges.length).keys()], rng);
    let edgeAccept = 0;
    for (const e of edgeOrder) {
      const old = arr.strips[e];
      arr.strips[e] = old === 1 ? 0 : 1;
      const t = evaluate(net, arr, freqs, spec);
      if (t.J < cur.J - 1e-10) { cur = t; improved = true; edgeAccept++; }
      else arr.strips[e] = old;
    }
    // --- 节点变量：四套件 ---
    const nodeOrder = shuffle(nodeVars.slice(), rng);
    let kitAccept = 0;
    for (const n of nodeOrder) {
      const oldK = arr.kits[n];
      let bestK = oldK, best = cur;
      for (const k of E.KIT_IDS) {
        if (k === oldK) continue;
        arr.kits[n] = k;
        const t = evaluate(net, arr, freqs, spec);
        if (t.J < best.J - 1e-10) { best = t; bestK = k; }
      }
      arr.kits[n] = bestK;
      if (bestK !== oldK) { cur = best; improved = true; kitAccept++; }
    }
    history.push({ pass, J: +cur.J.toFixed(4), deficit: +cur.sp.deficit.toFixed(3), margin: +cur.sp.margin.toFixed(2), ok: cur.sp.ok, edgeAccept, kitAccept, ms: Date.now() - t0 });
    log(`   pass ${pass}: J=${cur.J.toFixed(3)} deficit=${cur.sp.deficit.toFixed(2)} margin=${cur.sp.margin.toFixed(2)} ok=${cur.sp.ok} edges+${edgeAccept} kits+${kitAccept} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    if (!improved) break;
  }
  return { arr, J: cur.J, sp: cur.sp, cx1: cur.cx1, cx2: cur.cx2, history };
}

function denseCheck(net, arr) {
  const res = E.solveTransfer(net, arr, GRID_DENSE);
  const sp = E.evaluateSpec(res, SPEC);
  return { res, sp };
}

/* ---------------- Stage 1：接收端对扫描 ---------------- */
function scanPairs() {
  const pairs = [];
  const O = net.outerIds;
  for (let i = 0; i < O.length; i++) for (let j = i + 1; j < O.length; j++) pairs.push([O[i], O[j], i, j]);
  if (QUICK) return [pairs.find(p => p[2] === 0 && p[3] === 3)];
  const results = [];
  for (let pi = 0; pi < pairs.length; pi++) {
    const [r1, r2, oi, oj] = pairs[pi];
    const init = A.heuristic(net, r1, r2);
    init.label = `scan-${oi}-${oj}`;
    const t0 = Date.now();
    const out = coordinateDescent(net, init, GRID_COARSE, SPEC, { passes: 2, seed: 1000 + pi });
    const cxp = A.complexity(out.arr);
    results.push({ pair: [r1, r2], outerIndex: [oi, oj], sepDeg: Math.round(Math.abs(oj - oi) * 36), J: +out.J.toFixed(3), deficit: +out.sp.deficit.toFixed(2), margin: +out.sp.margin.toFixed(2), okCoarse: out.sp.ok, dStrips: cxp.dStrips, tunedNodes: cxp.tunedNodes, ms: Date.now() - t0, arr: A.serialize(out.arr) });
    log(`pair ${pi + 1}/${pairs.length} outer[${oi},${oj}] sep${results[results.length - 1].sepDeg}° -> J=${out.J.toFixed(2)} deficit=${out.sp.deficit.toFixed(1)} margin=${out.sp.margin.toFixed(1)} ok=${out.sp.ok} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
  results.sort((a, b) => a.J - b.J);
  return results;
}

function buildA3(net, r1, r2, a0arr) {
  // 在 A0 最严重的带内谷点，用回路加吸声反事实找主导回路，再枚举该回路条型加深抵消
  const dense = E.solveTransfer(net, a0arr, GRID_DENSE);
  const sp0 = E.evaluateSpec(dense, SPEC);
  // 候选谷点：R1@B1 与 R2@B2 的最差频点
  const d1 = dense.freqs.map((_, k) => E.db(Math.hypot(dense.H1re[k], dense.H1im[k])));
  const d2 = dense.freqs.map((_, k) => E.db(Math.hypot(dense.H2re[k], dense.H2im[k])));
  const worst = [];
  dense.freqs.forEach((f, k) => {
    if (f >= 200 && f <= 760) worst.push({ f, recv: 0, db: d1[k] });
    if (f >= 1150 && f <= 2700) worst.push({ f, recv: 1, db: d2[k] });
  });
  worst.sort((a, b) => a.db - b.db);
  const dip = worst[0];
  log(`A3 目标谷点: R${dip.recv + 1} @ ${dip.f}Hz = ${dip.db.toFixed(1)}dB`);

  // 候选回路：三角面边界链 + 基本回路基
  const loopCandidates = [];
  for (const f of net.faces) loopCandidates.push({ id: f.id, edges: f.boundaryEdges });
  for (const c of net.cycles) loopCandidates.push({ id: c.id, edges: c.edges });
  const ranked = [];
  for (const lp of loopCandidates) {
    if (!lp.edges || lp.edges.length < 2 || lp.edges.length > 16) continue;
    const ab = E.loopAblation(net, a0arr, dip.f, lp.edges, dip.recv, 12);
    ranked.push({ loopId: lp.id, edges: lp.edges, n: lp.edges.length, deltaDb: +ab.deltaDb.toFixed(2), absDelta: +ab.absDelta.toFixed(2) });
  }
  ranked.sort((a, b) => b.absDelta - a.absDelta);
  const top = ranked[0];
  log(`A3 主导回路 ${top.loopId} (${top.n} 边) 吸声后 Δ=${top.deltaDb}dB; top5: ${ranked.slice(0, 5).map(r => `${r.loopId}:${r.absDelta}`).join(' ')}`);

  // 枚举该回路边上的 H/D 组合，使目标接收端在 dip.f 最深处
  const loopEdges = top.edges;
  let best = null;
  const K = loopEdges.length;
  const combos = K <= 14 ? (1 << K) : 2048;
  for (let mask = 0; mask < combos; mask++) {
    const trial = A.cloneArr(a0arr);
    if (K <= 14) {
      for (let k = 0; k < K; k++) trial.strips[loopEdges[k]] = (mask >> k) & 1;
    } else {
      const rng = E.mulberry32(42 + mask);
      for (const e of loopEdges) trial.strips[e] = rng() < 0.5 ? 1 : 0;
    }
    const P = E.solveFrequency(net, trial, dip.f);
    const m = Math.hypot(P.pr[trial.receivers[dip.recv]], P.pi[trial.receivers[dip.recv]]);
    if (!best || m < best.mag) best = { mag: m, mask, trial };
  }
  const a3 = best.trial;
  a3.label = 'A3-loop-cancel-demo';
  const P0 = E.solveFrequency(net, a0arr, dip.f);
  const m0 = Math.hypot(P0.pr[a0arr.receivers[dip.recv]], P0.pi[a0arr.receivers[dip.recv]]);
  log(`A3 枚举 ${combos} 组合: ${E.db(m0).toFixed(1)}dB -> ${E.db(best.mag).toFixed(1)}dB @ ${dip.f}Hz`);
  return { arr: a3, dip, topLoop: top, ranked: ranked.slice(0, 12), notchBeforeDb: +E.db(m0).toFixed(2), notchAfterDb: +E.db(best.mag).toFixed(2) };
}

function main() {
  const tStart = Date.now();
  let pairResults;
  if (QUICK) {
    const [r1, r2, oi, oj] = [net.outerIds[0], net.outerIds[3], 0, 3];
    const init = A.heuristic(net, r1, r2);
    const out = coordinateDescent(net, init, GRID_FINE, SPEC, { passes: 5, seed: 7 });
    pairResults = [{ pair: [r1, r2], outerIndex: [oi, oj], sepDeg: 108, J: +out.J.toFixed(3), deficit: +out.sp.deficit.toFixed(2), margin: +out.sp.margin.toFixed(2), okCoarse: out.sp.ok, arr: A.serialize(out.arr), history: out.history }];
  } else {
    pairResults = scanPairs();
    fs.writeFileSync(path.join(dataDir, 'scan-checkpoint.json'), JSON.stringify({ createdAt: new Date().toISOString(), spec: SPEC, pairResults }, null, 1));
    log('Stage1 检查点已写入 scan-checkpoint.json');
  }

  // Stage2：前三名（QUICK 时只有一个）细网格深度搜索（从粗扫结果继续）
  const topN = QUICK ? 1 : 3;
  const finalists = [];
  for (let k = 0; k < Math.min(topN, pairResults.length); k++) {
    const pr = pairResults[k];
    const [r1, r2] = pr.pair;
    log(`\n=== Stage2 候选 #${k + 1} pair=${r1},${r2} (outer ${pr.outerIndex}) 粗扫 J=${pr.J} ===`);
    const startArr = A.deserialize(net, pr.arr);
    const refined = coordinateDescent(net, startArr, GRID_FINE, SPEC, { passes: QUICK ? 6 : 6, seed: 200 + k });
    // 再从全硬条与启发式各做一次细网格 CD（多起点）
    const starts = [
      A.baseline(net, r1, r2),
      A.heuristic(net, r1, r2),
      A.randomArrangement(net, r1, r2, E.mulberry32(99 + k), 0.3),
    ];
    const restarts = [];
    for (let s = 0; s < starts.length; s++) {
      const o = coordinateDescent(net, starts[s], GRID_FINE, SPEC, { passes: 4, seed: 500 + 10 * k + s });
      restarts.push({ J: +o.J.toFixed(3), deficit: +o.sp.deficit.toFixed(2), margin: +o.sp.margin.toFixed(2), ok: o.sp.ok, arr: A.serialize(o.arr) });
      if (o.J < refined.J) { refined.arr = o.arr; refined.J = o.J; refined.sp = o.sp; }
    }
    const dc = denseCheck(net, refined.arr);
    log(`Stage2 #${k + 1} 密网格复核: ok=${dc.sp.ok} deficit=${dc.sp.deficit.toFixed(2)} margin=${dc.sp.margin.toFixed(2)}`);
    finalists.push({ pair: pr.pair, outerIndex: pr.outerIndex, sepDeg: pr.sepDeg, refined: { J: +refined.J.toFixed(3), arr: A.serialize(refined.arr), history: refined.history }, restarts, dense: { ok: dc.sp.ok, deficit: +dc.sp.deficit.toFixed(3), margin: +dc.sp.margin.toFixed(3), spec: dc.sp.spec,
      R1: { band: dc.sp.R1.band, xt: dc.sp.R1.xt }, R2: { band: dc.sp.R2.band, xt: dc.sp.R2.xt } } });
  }

  // 全局最优 A2 = 密网格 margin 最大（其次 deficit 最小）
  finalists.sort((a, b) => (b.dense.margin - a.dense.margin) || (a.dense.deficit - b.dense.deficit));
  const winner = finalists[0];
  const [wR1, wR2] = winner.pair;
  log(`\n=== 选定 A2: receivers ${wR1} / ${wR2} (outer ${winner.outerIndex}, sep ${winner.sepDeg}°), dense margin=${winner.dense.margin.toFixed(2)} ok=${winner.dense.ok} ===`);

  const a2 = A.deserialize(net, winner.refined.arr);
  a2.label = 'A2-optimized';
  const a0 = A.baseline(net, wR1, wR2); a0.label = 'A0-all-hard';
  const a1 = A.heuristic(net, wR1, wR2); a1.label = 'A1-heuristic';

  // A0/A1 密网格指标
  const d0 = denseCheck(net, a0);
  const d1 = denseCheck(net, a1);
  log(`A0 dense: ok=${d0.sp.ok} margin=${d0.sp.margin.toFixed(2)} | R1B1 min ${d0.sp.R1.band.minDb.toFixed(1)} mean ${d0.sp.R1.band.meanDb.toFixed(1)} | R2B2 min ${d0.sp.R2.band.minDb.toFixed(1)} mean ${d0.sp.R2.band.meanDb.toFixed(1)} | xt ${d0.sp.R1.xt.maxDb.toFixed(1)}/${d0.sp.R2.xt.maxDb.toFixed(1)}`);
  log(`A1 dense: ok=${d1.sp.ok} margin=${d1.sp.margin.toFixed(2)} | R1B1 min ${d1.sp.R1.band.minDb.toFixed(1)} mean ${d1.sp.R1.band.meanDb.toFixed(1)} | R2B2 min ${d1.sp.R2.band.minDb.toFixed(1)} mean ${d1.sp.R2.band.meanDb.toFixed(1)} | xt ${d1.sp.R1.xt.maxDb.toFixed(1)}/${d1.sp.R2.xt.maxDb.toFixed(1)}`);
  log(`A2 dense: ok=${winner.dense.ok} margin=${winner.dense.margin.toFixed(2)} | R1B1 min ${winner.dense.R1.band.minDb.toFixed(1)} mean ${winner.dense.R1.band.meanDb.toFixed(1)} | R2B2 min ${winner.dense.R2.band.minDb.toFixed(1)} mean ${winner.dense.R2.band.meanDb.toFixed(1)} | xt ${winner.dense.R1.xt.maxDb.toFixed(1)}/${winner.dense.R2.xt.maxDb.toFixed(1)}`);

  // A3 抵消演示（基于 A0 与获胜接收端）
  let a3info = null;
  try { a3info = buildA3(net, wR1, wR2, a0); } catch (e) { log('A3 构造失败:', e.message); }

  const out = {
    createdAt: new Date().toISOString(),
    spec: SPEC,
    grid: { coarse: GRID_COARSE.length, fine: GRID_FINE.length, dense: GRID_DENSE.length },
    source: net.centerId,
    pairScan: QUICK ? undefined : pairResults.map(p => ({ ...p, arr: undefined })),
    pairScanFull: pairResults,
    finalists: finalists.map(f => ({ pair: f.pair, outerIndex: f.outerIndex, sepDeg: f.sepDeg, dense: f.dense, refinedJ: f.refined.J, history: f.refined.history, restarts: f.restarts })),
    chosenPair: { r1: wR1, r2: wR2, outerIndex: winner.outerIndex, sepDeg: winner.sepDeg },
    designs: {
      A0: { meta: { label: a0.label }, arr: A.serialize(a0), dense: summarize(d0.sp) },
      A1: { meta: { label: a1.label }, arr: A.serialize(a1), dense: summarize(d1.sp) },
      A2: { meta: { label: a2.label }, arr: A.serialize(a2), dense: winner.dense, complexity: A.complexity(a2) },
      A3: a3info ? { meta: { label: a3info.arr.label }, arr: A.serialize(a3info.arr), demo: { dip: a3info.dip, topLoop: a3info.topLoop, ranked: a3info.ranked, notchBeforeDb: a3info.notchBeforeDb, notchAfterDb: a3info.notchAfterDb } } : null,
    },
    elapsedMs: Date.now() - tStart,
  };
  fs.writeFileSync(path.join(dataDir, 'designs.json'), JSON.stringify(out, null, 1));
  log(`\n写入 designs.json，总耗时 ${((Date.now() - tStart) / 1000).toFixed(1)}s`);
}

function summarize(sp) {
  return { ok: sp.ok, deficit: +sp.deficit.toFixed(3), margin: +sp.margin.toFixed(3), spec: sp.spec,
    R1: { band: sp.R1.band, xt: sp.R1.xt }, R2: { band: sp.R2.band, xt: sp.R2.xt } };
}

main();
