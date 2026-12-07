#!/usr/bin/env node
/*
 * make-demo-a3.cjs — 构造可听的“环路抵消”演示布置 A3：
 *  以 A0（全硬条）在 R2·B2（或 R1·B1）的最深带内谷点 f0 为目标，
 *  在主导回路及其图邻域的条段/节点上做单频坐标下降，把该谷调深。
 *  更新 out/data/designs.json 的 designs.A3（保留搜索阶段的 A3 于 A3Search）。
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
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const pair = designs.chosenPair;
const a0 = A.deserialize(net, designs.designs.A0.arr);
a0.label = 'A3-base-A0';

// JSON 网络不含 adj，由边构建邻接表
const adj = net.nodes.map(() => []);
for (const e of net.edges) { adj[e.a].push({ node: e.b, edge: e.id }); adj[e.b].push({ node: e.a, edge: e.id }); }

// 1) step2 网格找 A0 两个目标带内最深点
const grid = [];
for (let f = 200; f <= 760; f += 2) grid.push(f);
for (let f = 1150; f <= 2700; f += 2) grid.push(f);
const res0 = E.solveTransfer(net, a0, grid);
const d1 = grid.map((_, k) => E.db(Math.hypot(res0.H1re[k], res0.H1im[k])));
const d2 = grid.map((_, k) => E.db(Math.hypot(res0.H2re[k], res0.H2im[k])));
const cand = [];
grid.forEach((f, k) => {
  if (f >= 200 && f <= 760) cand.push({ f, recv: 0, db: d1[k] });
  if (f >= 1150 && f <= 2700) cand.push({ f, recv: 1, db: d2[k] });
});
cand.sort((a, b) => a.db - b.db);
const dip = cand[0];
log(`A3 目标谷: R${dip.recv + 1} @ ${dip.f}Hz = ${dip.db.toFixed(1)} dB`);

// 2) 反事实排名找主导回路（复用引擎）
const loops = [];
for (const fc of net.faces) if (fc.boundaryEdges.length >= 2 && fc.boundaryEdges.length <= 16) loops.push({ id: fc.id, edges: fc.boundaryEdges });
for (const c of net.cycles) if (c.edges.length >= 2 && c.edges.length <= 16) loops.push({ id: c.id, edges: c.edges });
const ranked = [];
for (const lp of loops) {
  const ab = E.loopAblation(net, a0, dip.f, lp.edges, dip.recv, 12);
  ranked.push({ loopId: lp.id, edges: lp.edges, n: lp.edges.length, deltaDb: +ab.deltaDb.toFixed(2), absDelta: +ab.absDelta.toFixed(2) });
}
ranked.sort((a, b) => b.absDelta - a.absDelta);
const seedLoop = ranked[0];
log(`主导回路 ${seedLoop.loopId} (${seedLoop.n}边) Δ=${seedLoop.absDelta}dB；簇 top: ${ranked.slice(0, 6).map(r => r.loopId).join(',')}`);

// 3) 局部变量域：种子回路边 + 与这些边端点图距离<=2 的边；相关节点
const seedNodes = new Set();
for (const eid of seedLoop.edges) { const e = net.edges[eid]; seedNodes.add(e.a); seedNodes.add(e.b); }
const nearNodes = new Set(seedNodes);
for (let d = 0; d < 2; d++) {
  const frontier = [...nearNodes];
  for (const nid of frontier) for (const { node } of adj[nid]) nearNodes.add(node);
}
const localEdges = new Set();
for (const nid of nearNodes) for (const { edge } of adj[nid]) localEdges.add(edge);
const edgeVars = [...localEdges];
const kitVars = [...nearNodes].filter(n => n !== a0.source && !a0.receivers.includes(n));
log(`局部变量域: ${edgeVars.length} 条边, ${kitVars.length} 个节点`);

// 4) 单频坐标下降最小化目标接收端幅度
const targetNode = a0.receivers[dip.recv];
function magAt(arr, f) {
  const P = E.solveFrequency(net, arr, f);
  return Math.hypot(P.pr[targetNode], P.pi[targetNode]);
}
let best = A.cloneArr(a0);
let bestMag = magAt(best, dip.f);
const rng = E.mulberry32(998877);
for (let pass = 0; pass < 12; pass++) {
  let improved = false;
  const eo = edgeVars.slice().sort(() => rng() - 0.5);
  for (const eid of eo) {
    const old = best.strips[eid];
    best.strips[eid] = old === 1 ? 0 : 1;
    const m = magAt(best, dip.f);
    if (m < bestMag * (1 - 1e-6)) { bestMag = m; improved = true; }
    else best.strips[eid] = old;
  }
  const ko = kitVars.slice().sort(() => rng() - 0.5);
  for (const nid of ko) {
    const oldK = best.kits[nid];
    let bk = oldK, bm = bestMag;
    for (const k of E.KIT_IDS) {
      if (k === oldK) continue;
      best.kits[nid] = k;
      const m = magAt(best, dip.f);
      if (m < bm * (1 - 1e-6)) { bm = m; bk = k; }
    }
    best.kits[nid] = bk;
    if (bk !== oldK) { bestMag = bm; improved = true; }
  }
  log(`  A3 CD pass ${pass}: |H|=${bestMag.toExponential(3)} = ${E.db(bestMag).toFixed(1)} dB improved=${improved}`);
  if (!improved) break;
}

// 5) 在 step2 网格上验证 A3 全带响应与谷深
const resA3 = E.solveTransfer(net, best, grid);
const dA3 = dip.recv === 0 ? grid.map((_, k) => E.db(Math.hypot(resA3.H1re[k], resA3.H1im[k])))
  : grid.map((_, k) => E.db(Math.hypot(resA3.H2re[k], resA3.H2im[k])));
let minDb = 99, minF = null;
grid.forEach((f, k) => { const inBand = dip.recv === 0 ? f >= 200 && f <= 760 : f >= 1150 && f <= 2700; if (inBand && dA3[k] < minDb) { minDb = dA3[k]; minF = f; } });
const beforeDb = dip.db;
log(`A3 完成: 目标点 ${beforeDb.toFixed(1)}dB -> ${E.db(bestMag).toFixed(1)}dB；带内最深 ${minDb.toFixed(1)}dB@${minF}Hz`);

best.label = 'A3-loop-cancel-tuned';
designs.designs.A3Search = designs.designs.A3 || null;
designs.designs.A3 = {
  meta: { label: best.label },
  arr: A.serialize(best),
  demo: {
    dip: { f: dip.f, recv: dip.recv, db: +beforeDb.toFixed(2) },
    notchBeforeDb: +beforeDb.toFixed(2),
    notchAfterDb: +E.db(bestMag).toFixed(2),
    bandMinAfter: +minDb.toFixed(2), bandMinFreqAfter: minF,
    topLoop: seedLoop,
    ranked: ranked.slice(0, 12),
    localPatch: { edges: edgeVars.length, nodes: kitVars.length },
  },
};
fs.writeFileSync(file, JSON.stringify(designs, null, 1));
log('designs.json 的 A3 已更新（原 A3 备份为 A3Search）');
