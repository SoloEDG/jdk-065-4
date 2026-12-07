#!/usr/bin/env node
/* 导出准晶边网 JSON（gen=2 备用简化网，gen=3 工坊默认当前网）并打印规模统计 */
const fs = require('fs');
const path = require('path');
const QN = require('../src/quasi-network.js');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'out', 'data');
fs.mkdirSync(outDir, { recursive: true });

for (const gen of [2, 3]) {
  // 先用临时比例尺 1 求几何长度范围（scale=1 时 mm 数值==几何单位）
  const probe = QN.buildNetwork(gen, 1);
  const lminU = probe.stats.minEdgeMm, lmaxU = probe.stats.maxEdgeMm;
  // 目标：最短条段 >= 28 mm（可夹持/插接），最长 <= 260 mm（料材长度），比例尺向上取整到 10
  let scale = Math.min(260 / lmaxU, 28 / lminU);
  scale = Math.max(80, Math.ceil(scale / 10) * 10);
  const net = QN.buildNetwork(gen, scale);

  const payload = {
    meta: {
      name: 'quasicrystal-penrose-golden-triangle-edge-network',
      source: 'jdk-065-0-1代码生成-4/src/features/growth/model/seed.ts + tiles/lib/subdivide.ts (faithful port)',
      generation: gen,
      scaleMmPerUnit: scale,
      generatedAt: new Date().toISOString(),
      conventions: 'node coords mm; edge Lmm; family index 0..4 = 18+36k degrees; planarized at all overlap/T endpoints',
    },
    stats: net.stats,
    familyNames: QN.FAMILY_NAMES,
    centerId: net.centerId,
    outerIds: net.outerIds,
    nodes: net.nodes.map(n => ({ id: n.id, xMm: +n.xMm.toFixed(2), yMm: +n.yMm.toFixed(2), xU: +n.xU.toFixed(6), yU: +n.yU.toFixed(6), rU: +n.rU.toFixed(6) })),
    edges: net.edges.map(e => ({ id: e.id, a: e.a, b: e.b, Lmm: +e.Lmm.toFixed(2), lengthU: +e.lengthU.toFixed(6), family: e.family, srcTiles: e.srcTiles })),
    faces: net.faces.map(f => ({ id: f.id, tileId: f.tileId, kind: f.kind, depth: f.depth, nodes: f.nodes, chains: f.chains, boundaryEdges: f.boundaryEdges })),
    cycles: net.cycles.map(c => ({ id: c.id, chord: c.chord, edges: c.edges, nodes: c.nodes, Lmm: +c.Lmm.toFixed(2) })),
  };
  const file = path.join(outDir, `network-g${gen}.json`);
  fs.writeFileSync(file, JSON.stringify(payload, null, 1));
  console.log(`\n=== generation ${gen} -> ${file}`);
  console.log(JSON.stringify(net.stats, null, 1));
  console.log('centerId', net.centerId, 'outerIds', net.outerIds.join(','));
  console.log('scale', scale, 'mm/unit; board diameter', net.stats.boardDiameterMm.toFixed(0), 'mm');
  const deg = net.nodes.map((_, i) => net.adj[i].length);
  console.log('degree histogram:', JSON.stringify(deg.reduce((h, d) => (h[d] = (h[d] || 0) + 1, h), {})));
  console.log('length hist (10mm bins):', JSON.stringify(net.stats.lengthHistMm));
}
