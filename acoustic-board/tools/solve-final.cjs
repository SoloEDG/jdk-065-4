#!/usr/bin/env node
/*
 * solve-final.cjs — 对 designs.json 中的 A0/A1/A2/A3 做最终密网格求解：
 *   1) 1Hz 复响应 -> 报告/图用 dB 曲线（2Hz 抽样存储）
 *   2) 关键频点的回路加吸声反事实排名（主导回路归因）
 *   3) A2 材料公差蒙特卡洛（条型 c/α/Zc + 节点阻尼 R）-> 5/50/95% 带与规格成品率
 * 输出 out/data/results.json
 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');

const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'out', 'data');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const designs = JSON.parse(fs.readFileSync(path.join(dataDir, 'designs.json'), 'utf8'));
const net = JSON.parse(fs.readFileSync(path.join(dataDir, 'network-g3.json'), 'utf8'));
const SPEC = designs.spec || { passMinDb: -12, meanMinDb: -7, xtMaxDb: -14 };

/* 密网格（最终曲线） */
const F0 = 60, F1 = 4000, DF = 1;
const freqs = [];
for (let f = F0; f <= F1 + 1e-9; f += DF) freqs.push(+f.toFixed(2));
/* 报告存储用 2Hz 抽样 */
const repFreqs = freqs.filter((_, k) => k % 2 === 0);

function dbCurves(res) {
  const d1 = res.freqs.map((_, k) => +E.db(Math.hypot(res.H1re[k], res.H1im[k])).toFixed(2));
  const d2 = res.freqs.map((_, k) => +E.db(Math.hypot(res.H2re[k], res.H2im[k])).toFixed(2));
  return { d1, d2 };
}
function sampleAt(full, targetFreqs) {
  // full: {freqs,d1,d2} 等长；按索引抽样
  const map = new Map(full.freqs.map((f, k) => [f, k]));
  return targetFreqs.map(f => { const k = map.get(f); return k === undefined ? null : [full.d1[k], full.d2[k]]; });
}

const curves = {};
const metrics = {};
const complexCache = {}; // 供回路分析

for (const key of ['A0', 'A1', 'A2', 'A3']) {
  const d = designs.designs[key];
  if (!d) continue;
  const arr = A.deserialize(net, d.arr);
  arr.label = d.meta.label;
  log(`求解 ${key} (${arr.label}) ...`);
  const res = E.solveTransfer(net, arr, freqs);
  const sp = E.evaluateSpec(res, SPEC);
  const dc = dbCurves(res);
  curves[key] = {
    freqs: repFreqs,
    R1: repFreqs.map((_, oi) => dc.d1[2 * oi]),
    R2: repFreqs.map((_, oi) => dc.d2[2 * oi]),
  };
  metrics[key] = {
    ok: sp.ok, deficit: +sp.deficit.toFixed(3), margin: +sp.margin.toFixed(3),
    R1: { band: roundStats(sp.R1.band), xt: roundStats(sp.R1.xt) },
    R2: { band: roundStats(sp.R2.band), xt: roundStats(sp.R2.xt) },
  };
  complexCache[key] = { arr, res };
  log(`  ${key}: ok=${sp.ok} margin=${sp.margin.toFixed(2)} R1B1 min=${sp.R1.band.minDb.toFixed(1)} mean=${sp.R1.band.meanDb.toFixed(1)} | R2B2 min=${sp.R2.band.minDb.toFixed(1)} mean=${sp.R2.band.meanDb.toFixed(1)} | xt ${sp.R1.xt.maxDb.toFixed(1)}/${sp.R2.xt.maxDb.toFixed(1)}`);
}

function roundStats(s) {
  return { minDb: +s.minDb.toFixed(2), maxDb: +s.maxDb.toFixed(2), meanDb: +s.meanDb.toFixed(2), minFreq: s.minFreq, maxFreq: s.maxFreq, n: s.n };
}

/* ---------------- 回路归因（在最紧/最差频点做反事实排名） ---------------- */
function loopRankAt(arr, f, recv, topN = 12) {
  const loops = [];
  for (const fc of net.faces) if (fc.boundaryEdges.length >= 2 && fc.boundaryEdges.length <= 16) loops.push({ id: fc.id, edges: fc.boundaryEdges, kind: 'triangle-face' });
  for (const c of net.cycles) if (c.edges.length >= 2 && c.edges.length <= 16) loops.push({ id: c.id, edges: c.edges, kind: 'fundamental-cycle' });
  const ranked = [];
  for (const lp of loops) {
    const ab = E.loopAblation(net, arr, f, lp.edges, recv, 12);
    ranked.push({ loopId: lp.id, kind: lp.kind, edges: lp.edges, n: lp.edges.length, deltaDb: +ab.deltaDb.toFixed(2), absDelta: +ab.absDelta.toFixed(2) });
  }
  ranked.sort((a, b) => b.absDelta - a.absDelta);
  return { f, recv, top: ranked.slice(0, topN), all: ranked };
}

const loopAnalysis = {};
// A0：取其带内最差谷点（与 A3 构造一致时直接复用 designs 里的 dip）
if (complexCache.A0) {
  const a0 = complexCache.A0.arr;
  const sp0 = metrics.A0;
  // 选 A0 六个指标中“最违规/最差”的频点：R1 B1 minFreq 与 R2 B2 minFreq
  const cand = [
    { f: sp0.R1.band.minFreq, recv: 0, tag: 'A0-R1-B1-worst' },
    { f: sp0.R2.band.minFreq, recv: 1, tag: 'A0-R2-B2-worst' },
    { f: sp0.R1.xt.maxFreq, recv: 0, tag: 'A0-R1-B2-xt-peak' },
    { f: sp0.R2.xt.maxFreq, recv: 1, tag: 'A0-R2-B1-xt-peak' },
  ];
  loopAnalysis.A0 = cand.map(c => ({ tag: c.tag, ...loopRankAt(a0, c.f, c.recv) }));
  log('A0 回路排名完成:', loopAnalysis.A0.map(x => `${x.tag}@${x.f}:${x.top[0].loopId}(${x.top[0].absDelta}dB)`).join(' | '));
}
// A2：在裕量最小的频点做同样分析（剩余主导回路 + 不确定性来源）
if (complexCache.A2) {
  const a2 = complexCache.A2.arr;
  const sp2 = metrics.A2;
  const cand = [
    { f: sp2.R1.band.minFreq, recv: 0, tag: 'A2-R1-B1-min' },
    { f: sp2.R2.band.minFreq, recv: 1, tag: 'A2-R2-B2-min' },
    { f: sp2.R1.xt.maxFreq, recv: 0, tag: 'A2-R1-B2-xtmax' },
    { f: sp2.R2.xt.maxFreq, recv: 1, tag: 'A2-R2-B1-xtmax' },
  ];
  loopAnalysis.A2 = cand.map(c => ({ tag: c.tag, ...loopRankAt(a2, c.f, c.recv, 10) }));
  log('A2 回路排名完成:', loopAnalysis.A2.map(x => `${x.tag}@${x.f}:${x.top[0].loopId}(${x.top[0].absDelta}dB)`).join(' | '));
}
// A3 demo 信息（搜索阶段已算）
if (designs.designs.A3 && designs.designs.A3.demo) loopAnalysis.A3demo = designs.designs.A3.demo;

/* ---------------- A2 材料误差蒙特卡洛 ---------------- */
const MC_M = 240;
const mcFreqs = [];
for (let f = 100; f <= 3200; f += 4) mcFreqs.push(+f.toFixed(1));
const outFreqs = mcFreqs.filter((_, k) => k % 4 === 0); // 16Hz 输出
log(`蒙特卡洛 ${MC_M} 样本 × ${mcFreqs.length} 频点 ...`);
const rng = E.mulberry32(20261207);
const acc1 = outFreqs.map(() => []), acc2 = outFreqs.map(() => []);
let passCount = 0;
const critPass = { p1: 0, p2: 0, xt1: 0, xt2: 0 };
const yieldByMargin = [];
const tMC = Date.now();
for (let m = 0; m < MC_M; m++) {
  const u = E.samplePerturb(rng);
  const res = E.solveTransfer(net, complexCache.A2.arr, mcFreqs, { perturb: u });
  const sp = E.evaluateSpec(res, SPEC);
  if (sp.ok) passCount++;
  if (sp.pass1) critPass.p1++; if (sp.pass2) critPass.p2++;
  if (sp.xtOk1) critPass.xt1++; if (sp.xtOk2) critPass.xt2++;
  for (let oi = 0; oi < outFreqs.length; oi++) {
    const kk = oi * 4; // outFreqs 取 mcFreqs 中每 4 个
    acc1[oi].push(E.db(Math.hypot(res.H1re[kk], res.H1im[kk])));
    acc2[oi].push(E.db(Math.hypot(res.H2re[kk], res.H2im[kk])));
  }
  if ((m + 1) % 40 === 0) log(`  MC ${m + 1}/${MC_M}  良率 ${(passCount / (m + 1) * 100).toFixed(0)}%  (${((Date.now() - tMC) / 1000).toFixed(0)}s)`);
}
function quantiles(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { med: +q(0.5).toFixed(2), lo: +q(0.05).toFixed(2), hi: +q(0.95).toFixed(2) };
}
const uncertainty = {
  M: MC_M, seed: 20261207, spec: SPEC,
  tolerances: {
    H: E.STRIP_TYPES.H.tol, D: E.STRIP_TYPES.D.tol,
    K1: E.NODE_KITS.K1.tolR, K2: E.NODE_KITS.K2.tolR, K3: E.NODE_KITS.K3.tolR,
  },
  freqs: outFreqs,
  R1: outFreqs.map((_, i) => quantiles(acc1[i])),
  R2: outFreqs.map((_, i) => quantiles(acc2[i])),
  yield: +(passCount / MC_M).toFixed(3),
  criterionYield: { pass1: +(critPass.p1 / MC_M).toFixed(3), pass2: +(critPass.p2 / MC_M).toFixed(3), xt1: +(critPass.xt1 / MC_M).toFixed(3), xt2: +(critPass.xt2 / MC_M).toFixed(3) },
};
log(`MC 完成: 全规格良率 ${(uncertainty.yield * 100).toFixed(1)}%  分项 ${JSON.stringify(uncertainty.criterionYield)}  耗时 ${((Date.now() - tMC) / 1000).toFixed(0)}s`);

/* ---------------- 两条名义路线的连通性/最短路径 ---------------- */
function dijkstraPath(net, from, to, useLength) {
  const N = net.nodes.length;
  const dist = new Array(N).fill(Infinity), prev = new Array(N).fill(-1), prevE = new Array(N).fill(-1), done = new Array(N).fill(false);
  dist[from] = 0;
  for (let iter = 0; iter < N; iter++) {
    let u = -1, bd = Infinity;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
    if (u < 0 || u === to) break;
    done[u] = true;
    for (const { node: v, edge: eid } of net.adj2 ? net.adj2[u] : adjList(net)[u]) {
      const w = useLength ? net.edges[eid].Lmm : 1;
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; prevE[v] = eid; }
    }
  }
  const nodes = [to], edges = [];
  let cur = to;
  while (cur !== from && prev[cur] >= 0) { edges.unshift(prevE[cur]); nodes.unshift(prev[cur]); cur = prev[cur]; }
  return { nodes, edges, cost: dist[to] };
}
function adjList(net) {
  const adj = net.nodes.map(() => []);
  for (const e of net.edges) { adj[e.a].push({ node: e.b, edge: e.id }); adj[e.b].push({ node: e.a, edge: e.id }); }
  return adj;
}
const adjForRoutes = adjList(net);
net.adj2 = adjForRoutes;
const routes = {};
if (complexCache.A2) {
  const a2arr = complexCache.A2.arr;
  [['R1', designs.chosenPair.r1, 0], ['R2', designs.chosenPair.r2, 1]].forEach(([name, rnode, ri]) => {
    const byHops = dijkstraPath(net, designs.source, rnode, false);
    const byLen = dijkstraPath(net, designs.source, rnode, true);
    const mix = { H: 0, D: 0 };
    for (const eid of byLen.edges) mix[a2arr.strips[eid] === 1 ? 'D' : 'H']++;
    routes[name] = {
      receiverNode: rnode,
      minHops: byHops.edges.length,
      hopPathEdges: byHops.edges,
      shortestLengthMm: +byLen.cost.toFixed(1),
      lengthPathEdges: byLen.edges,
      lengthPathNodes: byLen.nodes,
      stripMixOnShortest: mix,
    };
    log(`路线 ${name}: S N${designs.source} -> R N${rnode}: 最少 ${byHops.edges.length} 跳；最短几何 ${byLen.cost.toFixed(0)} mm，途经 H×${mix.H}/D×${mix.D}`);
  });
}

/* ---------------- 汇总写出 ---------------- */
const result = {
  createdAt: new Date().toISOString(),
  spec: SPEC,
  routes,
  frequencyGrid: { curve: { f0: F0, f1: F1, step: DF, reportStep: 2 }, mc: { f0: 100, f1: 3200, step: 4, outStep: 16 } },
  chosenPair: designs.chosenPair,
  source: designs.source,
  metrics,
  curves,
  loopAnalysis,
  uncertainty,
  designsSummary: {
    A0: designs.designs.A0 ? { complexity: A.complexity(A.deserialize(net, designs.designs.A0.arr)) } : null,
    A1: designs.designs.A1 ? { complexity: A.complexity(A.deserialize(net, designs.designs.A1.arr)) } : null,
    A2: designs.designs.A2 ? { complexity: designs.designs.A2.complexity } : null,
    A3: designs.designs.A3 ? { complexity: A.complexity(A.deserialize(net, designs.designs.A3.arr)), demo: designs.designs.A3.demo && { dip: designs.designs.A3.demo.dip, notchBeforeDb: designs.designs.A3.demo.notchBeforeDb, notchAfterDb: designs.designs.A3.demo.notchAfterDb, topLoop: designs.designs.A3.demo.topLoop } } : null,
  },
};
fs.writeFileSync(path.join(dataDir, 'results.json'), JSON.stringify(result));
log('写入 results.json');
