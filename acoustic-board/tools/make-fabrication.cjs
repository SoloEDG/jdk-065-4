#!/usr/bin/env node
/*
 * make-fabrication.cjs — 由选定 A2 布置生成可实际拼装的交付文件：
 *   strips-cut-list.csv      每条导声条段（编号/端点/坐标/切割长度/类型/族）
 *   strip-BOM.csv            两种条型汇总
 *   stock-cutting-plan.csv   500mm 料棒 FFD 套料（含锯缝）
 *   nodes-cut-list.csv       每个节点块（坐标/套件/开口/阻尼/度数/邻接条）
 *   node-BOM.csv             节点套件计数
 *   parts-BOM.csv            总采购/制作清单
 *   board-layout.svg         带全部节点编号的拼装/钻孔模板
 *   assembly-guide.md        中文装配、校准与验收指南
 *   build-manifest.json      机器可读汇总
 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');
const N = require('../src/svg-network.cjs');

const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'out', 'data');
const fabDir = path.join(root, 'fabrication');
fs.mkdirSync(fabDir, { recursive: true });
const read = f => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
const designs = read('designs.json');
const net = read('network-g3.json');
const results = read('results.json');
const arr = A.deserialize(net, designs.designs.A2.arr);
const CHOSEN = designs.chosenPair;

function csvRow(fields) {
  return fields.map(v => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',');
}
function writeCsv(name, header, rows) {
  const txt = '﻿' + [csvRow(header), ...rows.map(csvRow)].join('\r\n');
  fs.writeFileSync(path.join(fabDir, name), txt);
  console.log('fab', name, rows.length, 'rows');
}

/* ---------------- 条段切割清单 ---------------- */
const stripRows = [];
const typeCount = { H: 0, D: 0 };
const typeLen = { H: 0, D: 0 };
for (const e of net.edges) {
  const typeId = arr.strips[e.id] === 1 ? 'D' : 'H';
  typeCount[typeId]++; typeLen[typeId] += e.Lmm;
  const na = net.nodes[e.a], nb = net.nodes[e.b];
  stripRows.push([
    `ST${String(e.id + 1).padStart(3, '0')}`,
    `E${e.id}`,
    `N${e.a}`, `N${e.b}`,
    na.xMm.toFixed(1), na.yMm.toFixed(1), nb.xMm.toFixed(1), nb.yMm.toFixed(1),
    e.Lmm.toFixed(2),
    (e.Lmm + 0).toFixed(2), // 切割长度=几何长度（端点到端口肩）
    '±0.3',
    typeId, E.STRIP_TYPES[typeId].name,
    `Φ12 内径 / Φ16 外径`,
    `F${e.family}`, e.srcTiles.join('|'),
  ]);
}
writeCsv('strips-cut-list.csv',
  ['strip_id', 'edge_id', 'node_a', 'node_b', 'x1_mm', 'y1_mm', 'x2_mm', 'y2_mm', 'geometry_len_mm', 'cut_length_mm', 'tolerance_mm', 'strip_type', 'type_name', 'spec', 'direction_family', 'provenance_tiles'],
  stripRows);

writeCsv('strip-BOM.csv',
  ['strip_type', 'name', 'quantity_segments', 'total_length_m', 'bore_mm', 'outer_dia_mm', 'material', 'acoustic_note'],
  [
    ['H', E.STRIP_TYPES.H.name, typeCount.H, (typeLen.H / 1000).toFixed(2), 12, 16, E.STRIP_TYPES.H.material, `c_eff≈${E.STRIP_TYPES.H.cEff}m/s, α@1kHz≈${E.STRIP_TYPES.H.alphaRef}Np/m`],
    ['D', E.STRIP_TYPES.D.name, typeCount.D, (typeLen.D / 1000).toFixed(2), 12, 16, E.STRIP_TYPES.D.material, `c_eff≈${E.STRIP_TYPES.D.cEff}m/s, α@1kHz≈${E.STRIP_TYPES.D.alphaRef}Np/m（含衬层）`],
  ]);

/* ---------------- 500mm 料棒套料（FFD + 锯缝 1mm） ---------------- */
const STOCK = 500, KERF = 1.0;
function pack(typeId) {
  const pieces = net.edges.filter(e => (arr.strips[e.id] === 1 ? 'D' : 'H') === typeId)
    .map(e => ({ eid: e.id, sid: `ST${String(e.id + 1).padStart(3, '0')}`, len: e.Lmm }))
    .sort((a, b) => b.len - a.len);
  const bars = [];
  for (const p of pieces) {
    let placed = false;
    for (const bar of bars) {
      const usedWithKerf = bar.used + (bar.pieces.length ? KERF : 0);
      if (usedWithKerf + p.len <= STOCK) { bar.pieces.push(p); bar.used += p.len + (bar.pieces.length > 1 ? KERF : 0); placed = true; break; }
    }
    if (!placed) bars.push({ barId: `${typeId}-BAR${String(bars.length + 1).padStart(2, '0')}`, type: typeId, pieces: [p], used: p.len });
  }
  return bars;
}
const planRows = [];
const stockSummary = [];
for (const t of ['H', 'D']) {
  const bars = pack(t);
  bars.forEach((b, bi) => {
    b.pieces.forEach((p, pi) => {
      planRows.push([b.barId, t, pi === 0 ? b.pieces.length : '', p.sid, `E${p.eid}`, p.len.toFixed(2), pi === 0 ? b.used.toFixed(1) : '', (STOCK - b.used).toFixed(1)]);
    });
    stockSummary.push([b.barId, t, b.pieces.length, b.used.toFixed(1), (STOCK - b.used).toFixed(1)]);
  });
}
writeCsv('stock-cutting-plan.csv',
  ['stock_bar_id', 'strip_type', 'pieces_in_bar', 'strip_id', 'edge_id', 'piece_length_mm', 'bar_used_mm', 'leftover_mm'],
  planRows);
writeCsv('stock-bars-summary.csv',
  ['stock_bar_id', 'strip_type', 'pieces', 'used_mm', 'leftover_mm'],
  stockSummary);

/* ---------------- 节点清单 ---------------- */
const nodeRows = [];
const kitCount = { K0: 0, K1: 0, K2: 0, K3: 0, SRC: 1, RCV: 2 };
for (const n of net.nodes) {
  const isSrc = n.id === arr.source;
  const rIdx = arr.receivers.indexOf(n.id);
  const role = isSrc ? 'SOURCE' : rIdx >= 0 ? `RECEIVER_R${rIdx + 1}` : 'junction';
  const kitId = isSrc || rIdx >= 0 ? 'K0' : (arr.kits[n.id] || 'K0');
  if (!isSrc && rIdx < 0) kitCount[kitId]++;
  const kit = E.NODE_KITS[kitId];
  const inc = net.edges.filter(e => e.a === n.id || e.b === n.id);
  nodeRows.push([
    `N${n.id}`, role, n.xMm.toFixed(1), n.yMm.toFixed(1),
    isSrc ? 'SOURCE-BLOCK' : rIdx >= 0 ? `MIC-BLOCK-R${rIdx + 1}` : kitId,
    isSrc ? 'Driver mount + sealed back chamber' : rIdx >= 0 ? 'Mic coupler Φ12 + capsule' : `${kit.apertureMm}`,
    isSrc ? '—' : rIdx >= 0 ? 'mic high-Z' : (kit.dampOhm ? kit.dampOhm : 'sealed'),
    inc.length,
    inc.map(e => `E${e.id}:${arr.strips[e.id] === 1 ? 'D' : 'H'}`).join(' '),
  ]);
}
writeCsv('nodes-cut-list.csv',
  ['node_id', 'role', 'x_mm', 'y_mm', 'kit', 'aperture_dia_mm_or_hardware', 'damping_R_acoustic_ohm', 'degree', 'incident_edges_type'],
  nodeRows);

writeCsv('node-BOM.csv',
  ['kit', 'name', 'quantity_blocks', 'aperture_mm', 'damping_insert', 'description'],
  [
    ['K0', E.NODE_KITS.K0.name, kitCount.K0, 0, '密封塞/无', E.NODE_KITS.K0.desc],
    ['K1', E.NODE_KITS.K1.name, kitCount.K1, 6, '轻阻尼棉片', E.NODE_KITS.K1.desc],
    ['K2', E.NODE_KITS.K2.name, kitCount.K2, 12, '厚阻尼毡（密度 ~80kg/m³，厚 6mm）', E.NODE_KITS.K2.desc],
    ['K3', E.NODE_KITS.K3.name, kitCount.K3, 16, '不锈钢丝网 + 薄阻声棉', E.NODE_KITS.K3.desc],
    ['SRC', '声源节点块', 1, '—', '40mm 全频驱动 + 密闭后腔（~30cm³）+ Φ12 出音口', '中心 N' + arr.source],
    ['RCV', '接收节点块', 2, 12, '测量麦/驻极体胶囊 + Φ12 耦合腔（~3cm³）', `R1=N${CHOSEN.r1}, R2=N${CHOSEN.r2}`],
  ]);

/* ---------------- 总采购/制作清单 ---------------- */
const totalBars = { H: stockSummary.filter(r => r[1] === 'H').length, D: stockSummary.filter(r => r[1] === 'D').length };
const parts = [
  ['H 导声条料棒', '6063 铝合金圆管（或硬 PVC），Φ16×2mm（内径 Φ12），长 500mm', totalBars.H + 1, '根', `套料需 ${totalBars.H} 根，+1 余量；共 ${typeCount.H} 段 / ${(typeLen.H / 1000).toFixed(2)} m`],
  ['D 阻尼导声条料棒', '同规格 Φ16×2 管 + 内壁多孔阻尼衬层（聚酯纤维毡套管/阻尼胶复合）', totalBars.D + 1, '根', `套料需 ${totalBars.D} 根，+1 余量；共 ${typeCount.D} 段 / ${(typeLen.D / 1000).toFixed(2)} m`],
  ['节点汇流块 K0', 'PETG/尼龙 3D 打印或亚克力 CNC，腔容 ~3cm³，Φ16 管接口×度数方向', kitCount.K0, '个', '按 nodes-cut-list 中 K0 行；建议打印 100% 填充、接口公差 +0.1mm'],
  ['节点汇流块 K1', '同上，带 Φ6 侧开口与阻尼棉仓', kitCount.K1, '个', '装轻阻尼棉片'],
  ['节点汇流块 K2', '同上，带 Φ12 侧开口与强阻尼仓', kitCount.K2, '个', '装 6mm 厚阻尼毡'],
  ['节点汇流块 K3', '同上，带 Φ16 敞口与丝网卡槽', kitCount.K3, '个', '装不锈钢丝网'],
  ['声源节点块', '定制：40mm 全频扬声器（4Ω/3W）+ 密闭后腔 + Φ12 出音口', 1, '套', '装于中心 N' + arr.source + '；驱动由功放/声卡给出 source-mix.wav'],
  ['接收端模块', '测量麦克风（如 Dayton EMM-6 / 普通驻极体+前置）×2，Φ12 耦合嘴', 2, '套', `R1=N${CHOSEN.r1}（低段口）、R2=N${CHOSEN.r2}（高段口）`],
  ['阻尼材料', '聚酯阻尼毡 80kg/m³、轻声学棉、不锈钢 20–40 目丝网', 1, '批', '按 node-BOM 各套件裁切；材料参数偏差见 results.uncertainty'],
  ['密封与固定', '中性硅酮密封胶/丁基胶带、Φ16 管卡、M3 螺丝螺母', 1, '批', '所有条-节点插接处密封，避免漏声改变 Y_n'],
  ['底板', 'MDF/亚克力/铝板 520×520×6mm（或两块拼），按 board-layout.svg 钻孔', 1, '块', '板上坐标范围约 400×400mm，四周留 60mm 装夹边'],
  ['电子与回放', 'USB 声卡（≥48kHz）、小功放、录音软件、播放本包 out/audio 全部 WAV 的设备', 1, '套', '复核用 sweep-log-80-3600.wav，录音后与 sweep-verify 对比'],
];
writeCsv('parts-BOM.csv', ['part', 'specification', 'quantity', 'unit', 'note'], parts);

/* ---------------- 板图 / 钻孔模板 ---------------- */
const svg = N.renderBoardSVG(net, arr, {
  W: 1240, H: 1160,
  title: '准晶边网声学样板 · 拼装与钻孔模板（A2 布置，比例 200 mm/单位）',
  subtitle: `76 节点 / 205 条段；坐标原点=中心 N${arr.source}；红色★=声源，红/绿方块=R1/R2；所有节点编号已标注`,
  labelAllNodes: true, nodeRadius: 4.6, edgeWidth: 2.2,
  footer: '按 strips-cut-list.csv 切割条段、nodes-cut-list.csv 定位节点；本图坐标单位 mm，比例尺见左下角。',
});
fs.writeFileSync(path.join(fabDir, 'board-layout.svg'), svg);
console.log('fab board-layout.svg', (svg.length / 1024).toFixed(0) + 'KB');

/* ---------------- 装配指南 ---------------- */
let sweepErr = null;
try { sweepErr = read('sweep-verify.json').errorR1 ? { R1: read('sweep-verify.json').errorR1, R2: read('sweep-verify.json').errorR2 } : null; } catch (e) { sweepErr = null; }
const manifest = {
  generatedAt: new Date().toISOString(),
  network: { generation: 3, scaleMmPerUnit: net.meta ? net.meta.scaleMmPerUnit : 200, nodes: net.nodes.length, edges: net.edges.length },
  chosenPair: CHOSEN, source: arr.source,
  stripCounts: typeCount, stripTotalM: { H: +(typeLen.H / 1000).toFixed(2), D: +(typeLen.D / 1000).toFixed(2) },
  stockBars: totalBars, kitCounts: kitCount,
  metricsA2: results.metrics.A2,
  uncertaintyYield: results.uncertainty.yield,
  sweepError: sweepErr,
};
fs.writeFileSync(path.join(fabDir, 'build-manifest.json'), JSON.stringify(manifest, null, 1));

const sweepTxt = manifest.sweepError
  ? `模型合成链在 48 个独立频点上的误差为 R1 RMS ${manifest.sweepError.R1.rms} dB / 最大 ${manifest.sweepError.R1.maxAbs} dB，R2 RMS ${manifest.sweepError.R2.rms} dB / 最大 ${manifest.sweepError.R2.maxAbs} dB（数字链自洽复核；实物还会叠加材料与装配误差，预期 ±3–6 dB，落在不确定性 5–95% 带内即合格）；`
  : '扫频复核数据在 render-audio 后生成（out/data/sweep-verify.json、fig-sweep-verify.svg）；实物误差预期 ±3–6 dB，落在不确定性 5–95% 带内即合格；';

const guide = `# 准晶边网双音段声学样板 — 装配、试听与验收指南

> 本包把工坊项目里的**十重对称黄金三角形准晶边网**（gen=3，与 \`src/features/growth/model/seed.ts\` 的 \`makeTiling(3)\` 同构）变成一块可拼装的声学路由板：
> 中心节点放声源 S，两个外环节点 R1/R2 分别接收低段音段 B1（200–760 Hz）与高段音段 B2（1150–2700 Hz）。
> 全部声学结论由 \`acoustic-board/src/acoustic-engine.js\` 的传输线网络求解得到，音频由同一组复响应经 FFT 卷积合成。

## 1. 交付文件

| 文件 | 用途 |
|---|---|
| \`strips-cut-list.csv\` | **205 条导声条段**的逐段切割单：编号 ST001…、端点节点、mm 坐标、切割长度（21.9–76.4 mm 三档 φ 比例）、H/D 型、方向族 |
| \`strip-BOM.csv\` / \`stock-cutting-plan.csv\` / \`stock-bars-summary.csv\` | 两种条型汇总与 500 mm 料棒套料方案（含 1 mm 锯缝、余料） |
| \`nodes-cut-list.csv\` | **76 个节点块**的坐标、角色、套件 K0–K3、开口直径、阻尼声阻、度数与邻接条 |
| \`node-BOM.csv\` / \`parts-BOM.csv\` | 节点套件与全部采购/制作清单 |
| \`board-layout.svg\` | 带全部节点编号、条型配色、S/R 标记和 100 mm 比例尺的拼装/钻孔模板（浏览器直接打开，可按 1:1 打印核对） |
| \`../out/audio/\` | 实际合成的试听 WAV（见第 5 节） |
| \`../out/figures/\` | 响应、裕量、回路归因、不确定性、扫频复核图 |
| \`../out/data/results.json\` / \`designs.json\` / \`sweep-verify.json\` | 全部计算数据 |
| \`../report/index.html\` | 交互式报告：点选回路/节点、实时改布置、试听 |

## 2. 材料与声学参数（模型 nominal 值）

- 空气 ρ₀=1.21 kg/m³，c₀=343 m/s（20 °C）。两种条段内径均为 Φ12（外径 Φ16）：
  - **H 硬壁光面条**：等效声速 343 m/s，α(1 kHz)=0.13 Np/m，损耗∝√f（黏热边界层）；
  - **D 阻尼复合条**：衬层使等效声速≈250 m/s，α(1 kHz)=1.15 Np/m，损耗∝f，特征阻抗带小虚部。
- 节点四套件：K0 封腔（3 cm³ 汇流腔，硬反射）；K1 Φ6 开口+轻阻尼（R≈2.2×10⁶ 声学Ω）；
  K2 Φ12 开口+厚阻尼毡（R≈7.5×10⁶）；K3 Φ16 敞口+丝网（近压力释放/辐射）。
- 求解约定：源节点理想压力 P_S=1 Pa；R1/R2 为高阻压力测点（Φ12 耦合腔）。
  因此 \`20log₁₀|P_R/P_S|\` 是与回放增益无关的网络传输；试听 WAV 对每个布置加了统一的试听增益。

## 3. 装配步骤

1. **备料**：按 \`parts-BOM.csv\` 采购；按 \`stock-cutting-plan.csv\` 把 H/D 料棒切成 205 段，
   切割长度见 \`strips-cut-list.csv\` 的 \`cut_length_mm\`，公差 ±0.3 mm，切口去毛刺、保持内壁洁净。
2. **底板与定位**：取 520×520×6 mm 底板，打开 \`board-layout.svg\`（矢量，可在激光/打印店按 1:1 输出），
   按 \`nodes-cut-list.csv\` 的 x/y（原点为中心 N${arr.source}，单位 mm）标出 76 个节点位置并钻 M3 固定孔。
3. **节点块**：按 \`node-BOM.csv\` 的数量制作/打印 K0–K3 块（PETG 或尼龙，100% 填充；
   接口孔 Φ16.2 mm 以插接 Φ16 管；侧开口按套件直径；阻尼材料按规格裁切塞入并固定）。
   每个节点块的端口方向必须与该节点 incident edges 的方向族一致（板图上条段方向即 18°+36°k 五族）。
4. **铺网**：从中心 N${arr.source} 向外，按切割单逐段插入节点；先铺十重径向主辐条与外环，再补内部细分边。
   条段两端插入节点端口深度建议 6–8 mm，用少量丁基胶带/硅酮密封**所有非设计开口的接缝**——
   漏声会等效改变节点导纳，是实物与模型最大的偏差源之一。
5. **声源**：中心 N${arr.source} 装声源模块（40 mm 全频 + 密闭后腔 + Φ12 出音口对接中心汇流腔）。
6. **接收端**：R1=N${CHOSEN.r1}、R2=N${CHOSEN.r2} 装麦克风耦合模块，麦克风胶囊位于 3 cm³ 耦合腔顶端，
   用柔软密封圈隔振；两路麦克风分别接入声卡两路输入（或分别录音）。
7. **检查**：轻敲每条管应通畅无堵；对源端播 1 kHz 短音，两个接收端都应能收到（本设计两条路线均连通）。

## 4. 设计结果与验收判据（A2）

设计规格（搜索目标，最终以 1 Hz 密网格复核）：

- B1 = 200–760 Hz（音段一）：R1 带内最差点 ≥ ${results.spec.passMinDb} dB、均值 ≥ ${results.spec.meanMinDb} dB；
- B2 = 1150–2700 Hz（音段二）：R2 带内最差点 ≥ ${results.spec.passMinDb} dB、均值 ≥ ${results.spec.meanMinDb} dB；
- 串音：R1 在 B2 的最大电平 ≤ ${results.spec.xtMaxDb} dB，R2 在 B1 的最大电平 ≤ ${results.spec.xtMaxDb} dB。

A2 密网格指标（模型）：

- R1·B1：最差 ${results.metrics.A2.R1.band.minDb.toFixed(1)} dB @${results.metrics.A2.R1.band.minFreq} Hz，均值 ${results.metrics.A2.R1.band.meanDb.toFixed(1)} dB；
- R2·B2：最差 ${results.metrics.A2.R2.band.minDb.toFixed(1)} dB @${results.metrics.A2.R2.band.minFreq} Hz，均值 ${results.metrics.A2.R2.band.meanDb.toFixed(1)} dB；
- 串音峰值：R1/B2 ${results.metrics.A2.R1.xt.maxDb.toFixed(1)} dB @${results.metrics.A2.R1.xt.maxFreq} Hz；
  R2/B1 ${results.metrics.A2.R2.xt.maxDb.toFixed(1)} dB @${results.metrics.A2.R2.xt.maxFreq} Hz；
- 规格裕量 ${results.metrics.A2.margin.toFixed(1)} dB，是否全满足：**${results.metrics.A2.ok ? '是' : '否（见 results.json 分项）'}**。
- 材料公差蒙特卡洛（240 次，H/D 声速/损耗/阻抗与节点阻尼公差）全规格良率 **${(results.uncertainty.yield * 100).toFixed(0)}%**；
  分项良率：R1 通带 ${(results.uncertainty.criterionYield.pass1 * 100).toFixed(0)}%、R2 通带 ${(results.uncertainty.criterionYield.pass2 * 100).toFixed(0)}%、
  R1 串音 ${(results.uncertainty.criterionYield.xt1 * 100).toFixed(0)}%、R2 串音 ${(results.uncertainty.criterionYield.xt2 * 100).toFixed(0)}%。

**实物验收建议**：

1. 播放 \`../out/audio/sweep-log-80-3600.wav\`（6 s 对数扫频，**未参与设计**），R1/R2 同步录音；
2. 用与 \`render-audio.cjs\` 相同的反卷积（频谱除法 + 正则）得到实测 H，与 \`../out/figures/fig-sweep-verify.svg\` 的预测带比较：
   ${sweepTxt}
3. 试听 \`R1-A2.wav\` / \`R2-A2.wav\` 与分茎文件 \`A2-R1-stem-seg1-low.wav\`、\`A2-R1-stem-seg2-high-crosstalk.wav\` 等：
   R1 应清楚听到低段动机、高段仅余轻微串音；R2 反之。
4. 若实物某频带出现额外深谷/峰：优先检查 \`fig-board-A2.svg\` 品红回路对应的条段是否切长/插深异常、
   K1/K2 阻尼片是否压实、接缝是否漏声；按 \`fig-uncertainty.svg\` 的误差带判断是否属于材料公差。

## 5. 试听清单（../out/audio/）

- \`seg1-low-220-440Hz.wav\`：音段一（A3/C#4/E4/A4 暖色拨弦，200–900 Hz 能量）；
- \`seg2-high-1175-2349Hz.wav\`：音段二（D6/G6/B6/D7 钟铃，1.1–2.6 kHz 为主）；
- \`source-mix.wav\`：声源 S 处的两段混合；
- \`R1-A0.wav / R2-A0.wav\`：全硬条基准（环路共振与抵消明显，含 ~220 Hz 全局模与 ~1.6 kHz 峰）；
- \`R1-A1.wav / R2-A1.wav\`：几何启发式布置；
- \`R1-A2.wav / R2-A2.wav\`：**推荐交付布置**的接收结果；
- \`A2-R1-stem-*.wav\`、\`A2-R2-stem-*.wav\`：A2 下每段单独到达每个接收端的分茎（直接量化串音听感）；
- \`R1-A3.wav / R2-A3.wav\`（若存在）：人为加深的回路抵消演示；
- \`sweep-log-80-3600.wav\`、\`sweep-R1-A2.wav\`、\`sweep-R2-A2.wav\`：复核扫频及其 A2 响应。

## 6. 复现与二次设计

\`\`\`sh
cd acoustic-board
node tools/extract-network.cjs    # 重新导出准晶边网（与工坊 TS 同构）
node tools/verify-fidelity.cjs    # 与项目原始 TS 逐砖比对（可选）
node tools/design-search.cjs      # 45 接收端对扫描 + 坐标下降搜索（约 20 分钟）
node tools/polish-design.cjs     # 密网格抛光 + 随机扰动重启
node tools/final-feasibility.cjs  # 去正则密网格精修，把裕量推正
node tools/make-demo-a3.cjs       # 构造 A3 环路抵消演示布置
node tools/solve-final.cjs       # 密曲线 + 回路归因 + 240 次蒙特卡洛
node tools/render-audio.cjs       # 合成全部 WAV + 扫频反卷积复核
node tools/make-figures.cjs      # 生成 SVG（并可用 tools/rasterize.cjs 出 PNG）
node tools/make-fabrication.cjs  # 生成本目录交付文件（即本指南）
node tools/build-report.cjs      # 生成 report/report-data.js 并拷贝引擎
node tools/smoke-report.cjs      # jsdom 交互报告冒烟（可选）
node tools/serve.cjs             # 本地服务：http://127.0.0.1:8090/report/
# 或一键按上述顺序执行：node tools/run-all.cjs
\`\`\`

在交互报告里可直接点击节点切换 K0–K3、点击边切换 H/D，引擎会在浏览器内实时重算两条响应——
这对应“挪一个节点会同时改变两个接收端”的耦合：任意共享节点的改动都会同时反映到 R1 与 R2 曲线。
`;
fs.writeFileSync(path.join(fabDir, 'assembly-guide.md'), guide);
console.log('fab assembly-guide.md', guide.length, 'chars');
console.log('kitCounts', JSON.stringify(kitCount), 'strip', typeCount, 'stockBars', totalBars);
