#!/usr/bin/env node
/* make-figures.cjs — 由 results.json / sweep-verify.json / designs.json 生成全部 SVG 图 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');
const C = require('../src/svg-chart.cjs');
const N = require('../src/svg-network.cjs');

const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'out', 'data');
const figDir = path.join(root, 'out', 'figures');
fs.mkdirSync(figDir, { recursive: true });
const read = f => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
const designs = read('designs.json');
const results = read('results.json');
const sweep = read('sweep-verify.json');
const net = read('network-g3.json');
const SPEC = results.spec;
const log = (...a) => console.log(...a);
function writeFig(name, svg) { fs.writeFileSync(path.join(figDir, name), svg); log('fig', name, (svg.length / 1024).toFixed(1) + 'KB'); }

const COL = { A0: '#8b95a1', A1: '#e08a3c', A2: '#c0392b', A3: '#d63384' };
const B1band = { x0: SPEC && 200, x1: 760, color: '#e9b949', opacity: 0.20, label: 'B1 低段通带 200–760 Hz' };
const B2band = { x0: 1150, x1: 2700, color: '#3a929d', opacity: 0.16, label: 'B2 高段通带 1150–2700 Hz' };
const passLine = { y: SPEC.passMinDb, color: '#1f7a4d', dash: '8 5', label: `通带最差限 ${SPEC.passMinDb} dB` };
const meanLine = { y: SPEC.meanMinDb, color: '#5aa469', dash: '3 4', label: `均值限 ${SPEC.meanMinDb} dB` };
const xtLine = { y: SPEC.xtMaxDb, color: '#b03a2e', dash: '8 5', label: `串音上限 ${SPEC.xtMaxDb} dB` };

function seriesFor(key, port) {
  const c = results.curves[key];
  if (!c) return null;
  return { name: key === 'A2' ? 'A2 优化布置' : key === 'A0' ? 'A0 全硬条基准' : key === 'A1' ? 'A1 几何启发式' : 'A3 抵消演示', color: COL[key], points: c.freqs.map((f, i) => [f, c[port][i]]), width: key === 'A2' ? 2.8 : 1.9 };
}

/* ---------- 1) 接收端响应对比 ---------- */
for (const [port, title, band, xtBand, xtKey] of [
  ['R1', '接收端 R1（低段口）传输响应与规格', B1band, B2band, 'R1'],
  ['R2', '接收端 R2（高段口）传输响应与规格', B2band, B1band, 'R2'],
]) {
  const series = ['A0', 'A1', 'A2', 'A3'].map(k => seriesFor(k, port)).filter(Boolean);
  const svg = C.lineChart({
    W: 1000, H: 600, ml: 76, mr: 200, mt: 60, mb: 64,
    title, xLabel: '频率 (Hz)', yLabel: '传输幅度 20log₁₀|P_R / P_S| (dB)',
    xDomain: [80, 3200], yDomain: [-55, 26],
    xTicks: [100, 200, 400, 600, 800, 1200, 1600, 2000, 2400, 2800, 3200],
    yTicks: [-50, -40, -30, -20, -10, 0, 10, 20],
    bands: port === 'R1' ? [B1band, B2band] : [B1band, B2band],
    hLines: [passLine, meanLine, xtLine],
    series,
    annots: [
      { x: 76, y: 47, text: `规格：通带内最差 ≥ ${SPEC.passMinDb} dB、均值 ≥ ${SPEC.meanMinDb} dB；异段频带串音 ≤ ${SPEC.xtMaxDb} dB（绿=通带限，红=串音限）`, size: 12.5, color: '#5a6672' },
    ],
  });
  writeFig(`fig-response-${port}.svg`, svg);
}

/* ---------- 2) 六类裕量分组柱 ---------- */
{
  const keys = ['A0', 'A1', 'A2', 'A3'].filter(k => results.metrics[k]);
  const cats = [
    { label: 'R1·B1 最差点', get: m => m.R1.band.minDb - SPEC.passMinDb },
    { label: 'R1·B1 均值', get: m => m.R1.band.meanDb - SPEC.meanMinDb },
    { label: 'R2·B2 最差点', get: m => m.R2.band.minDb - SPEC.passMinDb },
    { label: 'R2·B2 均值', get: m => m.R2.band.meanDb - SPEC.meanMinDb },
    { label: 'R1 对 B2 串音', get: m => SPEC.xtMaxDb - m.R1.xt.maxDb },
    { label: 'R2 对 B1 串音', get: m => SPEC.xtMaxDb - m.R2.xt.maxDb },
  ];
  const groups = cats.map(c => ({
    label: c.label,
    values: keys.map(k => ({ value: +c.get(results.metrics[k]).toFixed(2), color: COL[k], label: keys.length > 1 ? undefined : undefined, name: k })),
  }));
  const svg = C.groupedBarChart({
    W: 1000, H: 560, title: '各布置相对规格的裕量（dB，>0 满足）', yLabel: '裕量 (dB)',
    yDomain: [-45, 30], groups,
    hLines: [{ y: 0, color: '#33414f', width: 1.6, label: '满足线 0 dB' }],
    legendItems: keys.map(k => ({ name: { A0: 'A0 全硬条', A1: 'A1 启发式', A2: 'A2 优化', A3: 'A3 抵消演示' }[k], color: COL[k] })),
    yFormat: v => v.toFixed(0),
  });
  writeFig('fig-margins.svg', svg);
}

/* ---------- 3) 回路主导排名（A0 抵消谷点 + A2 最紧点） ---------- */
function rankBar(title, subtitle, ranked, file, colorTop) {
  const items = ranked.slice(0, 10).map((r, i) => ({
    label: `${r.loopId} · ${r.n} 边`,
    value: r.absDelta,
    sub: `Δ吸声 ${r.deltaDb} dB`,
    color: i === 0 ? (colorTop || '#d63384') : (i < 4 ? '#3a929d' : '#9fb6bd'),
    bold: i === 0,
  })).reverse(); // hBar 自上而下
  const svg = C.hBarChart({ W: 1000, rowH: 34, ml: 170, mr: 150, mt: 64, mb: 52, title, subtitle, items, xLabel: '对该谷点的回路加吸声反事实响应变化 |ΔdB|（越大越主导）', xFormat: v => v.toFixed(0) });
  writeFig(file, svg);
}
const a3demo = results.loopAnalysis.A3demo;
if (a3demo) {
  rankBar(`主导回路归因：A0 基准在 ${a3demo.dip.f} Hz 的最深抵消谷（R${a3demo.dip.recv + 1}）`,
    `谷深 ${a3demo.dip.db.toFixed(1)} dB；对每条候选回路施加 α×12 吸声后重解全网`,
    a3demo.ranked, 'fig-loop-ranking-A0.svg', '#d63384');
}
// A2：在四个关键判据点中选裕量最小（最紧）的一组回路用于排名/板图/往返图
const M2 = results.metrics.A2;
const a2MarginOf = i => i === 0 ? M2.R1.band.minDb - SPEC.passMinDb
  : i === 1 ? M2.R2.band.minDb - SPEC.passMinDb
  : i === 2 ? SPEC.xtMaxDb - M2.R1.xt.maxDb
  : SPEC.xtMaxDb - M2.R2.xt.maxDb;
let a2Idx = 0;
for (let i = 1; i < Math.min(4, (results.loopAnalysis.A2 || []).length); i++) if (a2MarginOf(i) < a2MarginOf(a2Idx)) a2Idx = i;
const a2tight = results.loopAnalysis.A2[a2Idx];
if (a2tight) {
  rankBar(`A2 优化布置最紧频点 ${a2tight.f} Hz（${a2tight.tag}，裕量 ${a2MarginOf(a2Idx).toFixed(2)} dB）的剩余主导回路`,
    '优化后这些回路仍决定残余波动与材料敏感性',
    a2tight.top, 'fig-loop-ranking-A2.svg', '#c0392b');
}

/* ---------- 4) 主导回路往返相位/损耗曲线（组合图） ---------- */
function loopPanel(net, arr, edgeIds, title, color, dipF) {
  const fs2 = []; for (let f = 100; f <= 3000; f += 20) fs2.push(f);
  const ph = [], ls = [];
  for (const f of fs2) {
    const rt = E.loopRoundTrip(net, arr, edgeIds, f);
    let deg = ((rt.phaseDeg % 360) + 360) % 360;
    ph.push([f, deg]);
    ls.push([f, -rt.lossDb]); // 画负损耗（往返衰减 dB 的相反数向下）
  }
  const p1 = C.lineChart({
    W: 980, H: 330, ml: 70, mr: 60, mt: 40, mb: 46,
    title, xDomain: [100, 3000], yDomain: [0, 360],
    xTicks: [200, 600, 1000, 1400, 1800, 2200, 2600, 3000],
    yTicks: [0, 90, 180, 270, 360], yFormat: v => v.toFixed(0) + '°',
    xLabel: '频率 (Hz)', yLabel: '往返相位 mod 360°',
    hLines: [{ y: 180, color: '#b03a2e', dash: '7 5', label: '反相 180°（抵消条件）' }],
    vLines: dipF ? [{ x: dipF, color: '#d63384', dash: '4 4', label: `谷点 ${dipF}Hz` }] : [],
    series: [{ name: '回路往返相位', color, points: ph, width: 2.4 }],
    legend: false,
  });
  const p2 = C.lineChart({
    W: 980, H: 300, ml: 70, mr: 60, mt: 30, mb: 50,
    title: '该回路往返衰减（条段损耗累计，dB）', xDomain: [100, 3000], yDomain: [-12, 0],
    xTicks: [200, 600, 1000, 1400, 1800, 2200, 2600, 3000],
    yTicks: [-12, -9, -6, -3, 0], yFormat: v => v.toFixed(0),
    xLabel: '频率 (Hz)', yLabel: '往返损耗 (dB)',
    series: [{ name: '往返衰减', color: '#2f7f8c', points: ls, width: 2.4, fill: true, baseY: 0 }],
    legend: false,
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="980" height="660" viewBox="0 0 980 660"><rect width="980" height="660" fill="#fbfaf6"/>
    <svg x="0" y="0" width="980" height="330" viewBox="0 0 980 330">${p1.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg>
    <svg x="0" y="330" width="980" height="300" viewBox="0 0 980 300">${p2.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg></svg>`;
}
if (a3demo) {
  const a0arr = A.deserialize(net, designs.designs.A0.arr);
  writeFig('fig-loop-roundtrip-A0.svg', loopPanel(net, a0arr, a3demo.topLoop.edges,
    `主导回路 ${a3demo.topLoop.loopId}（${a3demo.topLoop.n} 条段）的往返相位与损耗 · A0 全硬条`, '#d63384', a3demo.dip.f));
}
if (a2tight) {
  const a2arr = A.deserialize(net, designs.designs.A2.arr);
  writeFig('fig-loop-roundtrip-A2.svg', loopPanel(net, a2arr, a2tight.top[0].edges,
    `A2 关键回路 ${a2tight.top[0].loopId}（${a2tight.top[0].n} 条段）的往返相位与损耗`, '#c0392b', a2tight.f));
}

/* ---------- 5) 材料不确定性带 ---------- */
{
  const U = results.uncertainty;
  const f = U.freqs;
  const band = port => ({
    upper: f.map((x, i) => [x, U[port][i].hi]),
    lower: f.map((x, i) => [x, U[port][i].lo]),
  });
  const med = port => ({ name: `${port === 'R1' ? 'R1' : 'R2'} 中位数`, color: port === 'R1' ? '#c0392b' : '#2e7d32', points: f.map((x, i) => [x, U[port][i].med]), width: 2.4 });
  const svg = C.lineChart({
    W: 1000, H: 600, ml: 76, mr: 190, mt: 60, mb: 64,
    title: `A2 材料公差蒙特卡洛 ${U.M} 次：5–95% 区间（全规格良率 ${(U.yield * 100).toFixed(0)}%）`,
    xLabel: '频率 (Hz)', yLabel: '传输幅度 (dB)',
    xDomain: [100, 3200], yDomain: [-45, 15],
    xTicks: [200, 500, 760, 1150, 1600, 2000, 2400, 2700, 3200],
    yTicks: [-40, -30, -20, -10, 0, 10],
    bands: [B1band, B2band], hLines: [passLine, xtLine],
    areaBands: [
      { color: '#c0392b', opacity: 0.16, upper: band('R1').upper, lower: band('R1').lower },
      { color: '#2e7d32', opacity: 0.16, upper: band('R2').upper, lower: band('R2').lower },
    ],
    series: [med('R1'), med('R2')],
    legendItems: [
      { name: 'R1 中位 + 5/95% 带', color: '#c0392b' },
      { name: 'R2 中位 + 5/95% 带', color: '#2e7d32' },
      { name: '阈值线（通带/串音）', color: '#b03a2e', dash: '8 5' },
    ],
    annots: [{ x: 76, y: 47, size: 12.5, color: '#5a6672', text: `材料公差 MC ${U.M} 次：H 条 c±2%/α±20%/Zc±5%；D 条 c±4%/α±25%/Zc±10%；节点阻尼 R±30–35%；色带=5–95%` }],
  });
  writeFig('fig-uncertainty.svg', svg);
}

/* ---------- 6) 扫频复核 ---------- */
{
  const cf = sweep.curveMeas.freqs;
  const engAt = port => {
    const c = results.curves.A2;
    return cf.map(f => {
      // 结果曲线 2Hz 网格，线性取最近
      let k = Math.round((f - c.freqs[0]) / (c.freqs[1] - c.freqs[0]));
      k = Math.max(0, Math.min(c.freqs.length - 1, k));
      return [f, c[port][k]];
    });
  };
  const svg = C.lineChart({
    W: 1000, H: 600, ml: 76, mr: 200, mt: 60, mb: 64,
    title: '未参与设计的对数扫频复核：引擎预测 vs 交付 WAV 反卷积',
    xLabel: '频率 (Hz)', yLabel: '传输幅度 (dB)',
    xDomain: [100, 3600], yDomain: [-45, 15],
    xTicks: [100, 200, 500, 1000, 1500, 2000, 2500, 3000, 3600],
    yTicks: [-40, -30, -20, -10, 0, 10],
    bands: [B1band, B2band], hLines: [passLine, xtLine],
    series: [
      { name: '引擎 A2·R1', color: '#c0392b', points: engAt('R1'), width: 2.6 },
      { name: '扫频反卷积·R1', color: '#c0392b', points: cf.map((f, i) => [f, sweep.curveMeas.R1[i]]), width: 1.8, dash: '7 5' },
      { name: '引擎 A2·R2', color: '#2e7d32', points: engAt('R2'), width: 2.6 },
      { name: '扫频反卷积·R2', color: '#2e7d32', points: cf.map((f, i) => [f, sweep.curveMeas.R2[i]]), width: 1.8, dash: '7 5' },
    ],
    annots: [
      { x: 76, y: 47, size: 12.5, color: '#5a6672', text: `48 个独立对数频点核对（引擎解 vs 交付 WAV 反卷积，含 16bit/底噪）：R1 RMS ${sweep.errorR1.rms} dB / 最大 ${sweep.errorR1.maxAbs}；R2 RMS ${sweep.errorR2.rms} / 最大 ${sweep.errorR2.maxAbs}` },
    ],
  });
  writeFig('fig-sweep-verify.svg', svg);
}

/* ---------- 7) 板图：A2 最终布置 + A0 取消回路 ---------- */
{
  const a2arr = A.deserialize(net, designs.designs.A2.arr);
  const tightLoop = a2tight.top[0];
  const svg = N.renderBoardSVG(net, a2arr, {
    W: 1040, H: 960,
    title: '交付布置 A2：准晶边网声学样板（gen-3 边网，比例尺 200 mm/单位）',
    subtitle: `S=N${designs.source} 中心；R1=N${results.chosenPair.r1}、R2=N${results.chosenPair.r2}；品红高亮最紧点 ${a2tight.f}Hz 主导回路 ${tightLoop.loopId}（${a2tight.tag}）`,
    highlightEdges: tightLoop.edges, highlightLabel: `主导回路 ${tightLoop.loopId}`,
    footer: `H 硬条 ${a2arr.strips.filter(v => v === 0).length} 段 / D 阻尼条 ${a2arr.strips.filter(v => v === 1).length} 段；节点套件分布见 fabrication/nodes-cut-list.csv`,
  });
  writeFig('fig-board-A2.svg', svg);
}
if (a3demo) {
  const a0arr = A.deserialize(net, designs.designs.A0.arr);
  const svg = N.renderBoardSVG(net, a0arr, {
    W: 1040, H: 960,
    title: '问题布置 A0（全 H 硬条）：最深抵消谷的主导回路',
    subtitle: `谷点 ${a3demo.dip.f} Hz @ R${a3demo.dip.recv + 1}（${a3demo.dip.db.toFixed(1)} dB）；品红 = 吸声反事实排名第一的回路 ${a3demo.topLoop.loopId}`,
    highlightEdges: a3demo.topLoop.edges, highlightColor: '#d63384', highlightLabel: `抵消回路 ${a3demo.topLoop.loopId}`,
    dimRest: true,
    footer: '该回路往返波与直达波在谷点近似反相；挪任一共享节点/改其开口阻尼会同时改变 R1 与 R2。',
  });
  writeFig('fig-board-A0-cancel.svg', svg);
}
log('全部图生成完毕 ->', figDir);
