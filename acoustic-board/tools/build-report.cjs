#!/usr/bin/env node
/* build-report.cjs — 生成 report/report-data.js（内联全部数据）并拷贝浏览器版引擎 */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'out', 'data');
const repDir = path.join(root, 'report');
fs.mkdirSync(repDir, { recursive: true });
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));

const network = readJson(path.join(dataDir, 'network-g3.json'));
const results = readJson(path.join(dataDir, 'results.json'));
const designs = readJson(path.join(dataDir, 'designs.json'));
const sweep = readJson(path.join(dataDir, 'sweep-verify.json'));
const manifest = fs.existsSync(path.join(dataDir, 'audio-manifest.json')) ? readJson(path.join(dataDir, 'audio-manifest.json')) : null;
let fab = null;
try { fab = readJson(path.join(root, 'fabrication', 'build-manifest.json')); } catch (e) { fab = null; }

// 报告只需要网络的几何/图结构（去掉溯源长数组以减小体积）
const netLite = {
  meta: network.meta, stats: network.stats, familyNames: network.familyNames,
  centerId: network.centerId, outerIds: network.outerIds,
  nodes: network.nodes.map(n => ({ id: n.id, xMm: n.xMm, yMm: n.yMm, xU: n.xU, yU: n.yU, rU: n.rU })),
  edges: network.edges.map(e => ({ id: e.id, a: e.a, b: e.b, Lmm: e.Lmm, lengthU: e.lengthU, family: e.family })),
  faces: network.faces.map(f => ({ id: f.id, nodes: f.nodes, boundaryEdges: f.boundaryEdges })),
  cycles: network.cycles.map(c => ({ id: c.id, chord: c.chord, edges: c.edges, nodes: c.nodes, Lmm: c.Lmm })),
};

const reportData = {
  generatedAt: new Date().toISOString(),
  spec: results.spec,
  chosenPair: results.chosenPair,
  source: results.source,
  network: netLite,
  metrics: results.metrics,
  routes: results.routes || null,
  curves: results.curves,
  loopAnalysis: results.loopAnalysis,
  uncertainty: results.uncertainty,
  sweep: {
    errorR1: sweep.errorR1, errorR2: sweep.errorR2,
    checkCount: sweep.checks.length,
    checks: sweep.checks,
    curveMeas: sweep.curveMeas,
    sweepMeta: sweep.sweep,
  },
  designs: {
    A0: { arr: designs.designs.A0 && designs.designs.A0.arr, dense: designs.designs.A0 && designs.designs.A0.dense },
    A1: { arr: designs.designs.A1 && designs.designs.A1.arr, dense: designs.designs.A1 && designs.designs.A1.dense },
    A2: { arr: designs.designs.A2 && designs.designs.A2.arr, dense: designs.designs.A2 && designs.designs.A2.dense, complexity: designs.designs.A2 && designs.designs.A2.complexity },
    A3: designs.designs.A3 ? { arr: designs.designs.A3.arr, demo: designs.designs.A3.demo } : null,
  },
  audioManifest: manifest,
  fab,
  audioFiles: [
    { file: 'seg1-low-220-440Hz.wav', title: '音段一（低段动机 220–440 Hz）', group: 'source' },
    { file: 'seg2-high-1175-2349Hz.wav', title: '音段二（高段钟铃 1175–2349 Hz）', group: 'source' },
    { file: 'source-mix.wav', title: '声源混合（S 节点输入）', group: 'source' },
    { file: 'R1-A0.wav', title: 'R1 · A0 全硬条基准', group: 'A0' },
    { file: 'R2-A0.wav', title: 'R2 · A0 全硬条基准', group: 'A0' },
    { file: 'R1-A1.wav', title: 'R1 · A1 几何启发式', group: 'A1' },
    { file: 'R2-A1.wav', title: 'R2 · A1 几何启发式', group: 'A1' },
    { file: 'R1-A2.wav', title: 'R1 · A2 优化布置（推荐）', group: 'A2' },
    { file: 'R2-A2.wav', title: 'R2 · A2 优化布置（推荐）', group: 'A2' },
    { file: 'A2-R1-stem-seg1-low.wav', title: 'A2 分茎：低段→R1（目标信号）', group: 'stems' },
    { file: 'A2-R1-stem-seg2-high-crosstalk.wav', title: 'A2 分茎：高段→R1（串音）', group: 'stems' },
    { file: 'A2-R2-stem-seg1-low-crosstalk.wav', title: 'A2 分茎：低段→R2（串音）', group: 'stems' },
    { file: 'A2-R2-stem-seg2-high.wav', title: 'A2 分茎：高段→R2（目标信号）', group: 'stems' },
    { file: 'sweep-log-80-3600.wav', title: '复核扫频（未参与设计）', group: 'sweep' },
    { file: 'sweep-R1-A2.wav', title: '扫频经 A2 → R1（含底噪/16bit）', group: 'sweep' },
    { file: 'sweep-R2-A2.wav', title: '扫频经 A2 → R2（含底噪/16bit）', group: 'sweep' },
  ],
};
if (designs.designs.A3) {
  reportData.audioFiles.push(
    { file: 'R1-A3.wav', title: 'R1 · A3 回路抵消演示', group: 'A3' },
    { file: 'R2-A3.wav', title: 'R2 · A3 回路抵消演示', group: 'A3' });
}

fs.writeFileSync(path.join(repDir, 'report-data.js'), 'window.REPORT_DATA = ' + JSON.stringify(reportData) + ';\n');
fs.copyFileSync(path.join(root, 'src', 'acoustic-engine.js'), path.join(repDir, 'acoustic-engine.js'));
console.log('report-data.js', (fs.statSync(path.join(repDir, 'report-data.js')).size / 1024).toFixed(0) + 'KB; acoustic-engine.js copied');
