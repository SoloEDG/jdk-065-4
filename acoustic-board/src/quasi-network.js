/*
 * quasi-network.js — 准晶十重黄金三角形边网
 *
 * 几何规则严格移植自当前工坊项目：
 *   jdk-065-0-1代码生成-4/src/features/growth/model/seed.ts  (makeTiling, 10 重种子)
 *   jdk-065-0-1代码生成-4/src/features/tiles/lib/subdivide.ts (黄金细分)
 *   jdk-065-0-1代码生成-4/src/shared/geometry.ts              (PHI / pointKey)
 *
 * 在原始三角剖分之上做“边平面化”：把所有砖边收集后，在共线重叠段的
 * 全部端点/T  junction 处切开、去重，得到可实际拼装的节点-条段图。
 *
 * 同时给出：5 个方向族、原始三角面（ elementary loops ）、
 * 生成树 + 基本回路基（fundamental cycles）。
 *
 * UMD：Node 下 module.exports，浏览器下挂 globalThis.QuasiNetwork。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.QuasiNetwork = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PHI = (1 + Math.sqrt(5)) / 2;
  const EPS_KEY = 1e-6;

  function pointKey(p) {
    return p.x.toFixed(6) + ',' + p.y.toFixed(6);
  }

  function mix(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /* ---- 与 seed.ts 完全一致的十重对称种子 ---- */
  function makeSeedTiles() {
    const tiles = [];
    for (let i = 0; i < 10; i++) {
      let b = { x: Math.cos(((2 * i - 1) * Math.PI) / 10), y: Math.sin(((2 * i - 1) * Math.PI) / 10) };
      let c = { x: Math.cos(((2 * i + 1) * Math.PI) / 10), y: Math.sin(((2 * i + 1) * Math.PI) / 10) };
      if (i % 2 === 0) { const t = b; b = c; c = t; }
      tiles.push({ id: 'r' + i, kind: 'slender', depth: 0, points: [{ x: 0, y: 0 }, b, c] });
    }
    return tiles;
  }

  /* ---- 与 subdivide.ts 完全一致的黄金细分 ---- */
  function subdivide(tile) {
    const [a, b, c] = tile.points;
    let data;
    if (tile.kind === 'slender') {
      const p = mix(a, b, 1 / PHI);
      data = [
        { kind: 'slender', points: [c, p, b] },
        { kind: 'broad', points: [p, c, a] },
      ];
    } else {
      const q = mix(b, a, 1 / PHI);
      const r = mix(b, c, 1 / PHI);
      data = [
        { kind: 'broad', points: [r, c, a] },
        { kind: 'broad', points: [q, r, b] },
        { kind: 'slender', points: [r, q, a] },
      ];
    }
    return data.map((part, i) => ({ ...part, id: tile.id + '.' + i, parent: tile.id, depth: tile.depth + 1 }));
  }

  function makeTiling(generation) {
    let tiles = makeSeedTiles();
    for (let d = 0; d < generation; d++) tiles = tiles.flatMap(subdivide);
    return tiles;
  }

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  /* 边方向族：十条径向/弦向全部落在 18° + 36°k 的五个轴上 */
  function familyOf(a, b) {
    let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    ang = ((ang % 180) + 180) % 180;
    let k = Math.round((ang - 18) / 36);
    k = ((k % 5) + 5) % 5;
    return k;
  }
  const FAMILY_NAMES = ['F0 @18°', 'F1 @54°', 'F2 @90°', 'F3 @126°', 'F4 @162°'];

  /**
   * 构建平面化边网。
   * @param {number} generation 黄金细分代数（工坊默认 3）
   * @param {number} scaleMm 几何单位 -> 毫米比例尺
   */
  function buildNetwork(generation = 3, scaleMm = 260) {
    const tiles = makeTiling(generation);

    // 1) 收集原始砖边（保留溯源）
    const rawSegs = [];
    for (const t of tiles) {
      for (let i = 0; i < 3; i++) {
        const a = t.points[i], b = t.points[(i + 1) % 3];
        rawSegs.push({ a, b, tile: t.id, kind: t.kind, depth: t.depth, ei: i, key: [pointKey(a), pointKey(b)].sort().join('|') });
      }
    }

    // 2) 规范化点表
    const pointMap = new Map(); // key -> {x,y}
    const getPoint = (p) => {
      const k = pointKey(p);
      if (!pointMap.has(k)) pointMap.set(k, { x: p.x, y: p.y, key: k });
      return pointMap.get(k);
    };
    for (const s of rawSegs) { getPoint(s.a); getPoint(s.b); }
    const allPts = [...pointMap.values()];

    // 3) 对每条原始段，收集落在其上的全部节点参数（T  junction / 重叠端点）
    const intervals = new Map(); // edgeKey -> {aKey,bKey,src:Set, families:Set, lengths:[]}
    let crossingWarnings = [];

    const addInterval = (ka, kb, src) => {
      if (ka === kb) return;
      const key = [ka, kb].sort().join('|');
      if (!intervals.has(key)) {
        const pa = pointMap.get(ka), pb = pointMap.get(kb);
        intervals.set(key, { key, a: ka, b: kb, srcTiles: new Set(), families: new Set(), lengthU: dist(pa, pb) });
      }
      const e = intervals.get(key);
      e.srcTiles.add(src.tile);
      e.families.add(familyOf(pointMap.get(ka), pointMap.get(kb)));
    };

    for (const s of rawSegs) {
      const A = s.a, B = s.b;
      const dx = B.x - A.x, dy = B.y - A.y;
      const len2 = dx * dx + dy * dy;
      const cuts = [{ t: 0, key: pointKey(A) }, { t: 1, key: pointKey(B) }];
      for (const P of allPts) {
        const px = P.x - A.x, py = P.y - A.y;
        const cross = dx * py - dy * px;
        if (Math.abs(cross) > 1e-6) continue;
        const t = (px * dx + py * dy) / len2;
        if (t < -1e-7 || t > 1 + 1e-7) continue;
        const tc = Math.min(1, Math.max(0, t));
        if (cuts.some(c => Math.abs(c.t - tc) < 1e-6)) continue;
        cuts.push({ t: tc, key: P.key });
      }
      cuts.sort((u, v) => u.t - v.t);
      // 合并参数过近的切点
      const merged = [];
      for (const c of cuts) {
        if (merged.length && Math.abs(merged[merged.length - 1].t - c.t) < 2e-6) {
          // 保留更接近实际端点键的那个
          continue;
        }
        merged.push(c);
      }
      for (let i = 0; i < merged.length - 1; i++) {
        addInterval(merged[i].key, merged[i + 1].key, s);
      }
    }

    // 4) 节点数组（稳定编号）
    const nodeKeys = [...pointMap.keys()].sort();
    const nodeIndex = new Map(nodeKeys.map((k, i) => [k, i]));
    const nodes = nodeKeys.map((k, i) => {
      const p = pointMap.get(k);
      return { id: i, key: k, xU: p.x, yU: p.y, xMm: p.x * scaleMm, yMm: p.y * scaleMm, rU: Math.hypot(p.x, p.y) };
    });

    // 5) 边数组
    const edges = [...intervals.values()].map((e, i) => {
      const [ka, kb] = e.key.split('|');
      return {
        id: i,
        key: e.key,
        a: nodeIndex.get(ka),
        b: nodeIndex.get(kb),
        lengthU: e.lengthU,
        Lmm: e.lengthU * scaleMm,
        family: [...e.families][0], // 平面化后一段只属于一个方向族
        families: [...e.families],
        srcTiles: [...e.srcTiles],
      };
    }).sort((e1, e2) => e1.id - e2.id);
    // 重新编号 id（排序后）
    edges.forEach((e, i) => { e.id = i; });

    // 邻接表
    const adj = nodes.map(() => []);
    for (const e of edges) { adj[e.a].push({ node: e.b, edge: e.id }); adj[e.b].push({ node: e.a, edge: e.id }); }

    // 6) 中心节点与外环候选接收节点
    const center = nodes.find(n => Math.abs(n.xU) < 1e-7 && Math.abs(n.yU) < 1e-7);
    const outer = nodes.filter(n => n.rU > 0.999).sort((p, q) => Math.atan2(p.yU, p.xU) - Math.atan2(q.yU, q.xU));

    // 7) 原始三角面（砖）作为“初等回路”；角点之间的原始砖边在平面化后
    //    可能由多条共线图边拼接，按“边中点落在角点线段上”收集有序边界链。
    const xy = q => ({ x: (q.xU != null ? q.xU : q.x), y: (q.yU != null ? q.yU : q.y) });
    const pointOnSeg = (p, A0, B0, tol = 1e-6) => {
      const A = xy(A0), B = xy(B0), P = xy(p);
      const dx = B.x - A.x, dy = B.y - A.y;
      const len2 = dx * dx + dy * dy;
      const cross = dx * (P.y - A.y) - dy * (P.x - A.x);
      if (Math.abs(cross) > tol) return false;
      const t = ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2;
      return t >= -1e-6 && t <= 1 + 1e-6;
    };
    const midOfEdge = (e) => {
      const A = nodes[e.a], B = nodes[e.b];
      return { x: (A.xU + B.xU) / 2, y: (A.yU + B.yU) / 2 };
    };
    const faces = tiles.map((t, i) => {
      const ids = t.points.map(p => nodeIndex.get(pointKey(p)));
      const cornerPts = ids.map(id => nodes[id]);
      const chains = [];
      for (let k = 0; k < 3; k++) {
        const A = cornerPts[k], B = cornerPts[(k + 1) % 3];
        const chain = edges.filter(e => pointOnSeg(midOfEdge(e), A, B)).map(e => e.id);
        // 按从 A 到 B 的投影参数排序
        const dx = B.xU - A.xU, dy = B.yU - A.yU, len2 = dx * dx + dy * dy;
        chain.sort((eid1, eid2) => {
          const tOf = (eid) => {
            const e = edges[eid]; const P = nodes[e.a];
            return ((P.xU - A.xU) * dx + (P.yU - A.yU) * dy) / len2;
          };
          return tOf(eid1) - tOf(eid2);
        });
        chains.push(chain);
      }
      const boundaryEdges = [...new Set(chains.flat())];
      return { id: 'T' + i, tileId: t.id, kind: t.kind, depth: t.depth, nodes: ids, chains, boundaryEdges };
    });

    // 8) 生成树 + 基本回路基
    const treeEdge = new Array(edges.length).fill(false);
    const parent = new Array(nodes.length).fill(-1);
    const parentEdge = new Array(nodes.length).fill(-1);
    const depthN = new Array(nodes.length).fill(0);
    const visited = new Array(nodes.length).fill(false);
    const root = center ? center.id : 0;
    const stack = [root]; visited[root] = true;
    while (stack.length) {
      const u = stack.pop();
      for (const { node: v, edge: eid } of adj[u]) {
        if (!visited[v]) {
          visited[v] = true; parent[v] = u; parentEdge[v] = eid; depthN[v] = depthN[u] + 1;
          treeEdge[eid] = true; stack.push(v);
        }
      }
    }
    const cycles = [];
    for (const e of edges) {
      if (treeEdge[e.id]) continue;
      // 树路径 a -> b
      const pathNodes = [e.a], pathEdges = [];
      let x = e.a, y = e.b;
      const left = [], right = [];
      while (depthN[x] > depthN[y]) { left.push(parentEdge[x]); x = parent[x]; }
      while (depthN[y] > depthN[x]) { right.push(parentEdge[y]); y = parent[y]; }
      while (x !== y) {
        left.push(parentEdge[x]); x = parent[x];
        right.push(parentEdge[y]); y = parent[y];
      }
      const treePathEdges = [...left, ...right.reverse()];
      const cycEdges = [e.id, ...treePathEdges];
      // 有序节点环
      const cycNodes = [e.a];
      let cur = e.a;
      // 沿弦到 b 的树路径顺序：直接构造 a 沿树到 LCA 再到 b
      const chainA = [e.a]; const chainB = [e.b];
      let u2 = e.a, v2 = e.b;
      while (depthN[u2] > depthN[v2]) { chainA.push(parent[u2]); u2 = parent[u2]; }
      while (depthN[v2] > depthN[u2]) { chainB.push(parent[v2]); v2 = parent[v2]; }
      while (u2 !== v2) { chainA.push(parent[u2]); u2 = parent[u2]; chainB.push(parent[v2]); v2 = parent[v2]; }
      const lca = u2;
      const ordered = [...chainA]; // a .. lca
      for (let k = chainB.length - 1; k >= 0; k--) ordered.push(chainB[k]); // lca .. b (lca duplicated? chainB includes b..lca)
      // chainB = [b, ..., lca]; reverse -> [lca,...,b]; chainA ends with lca -> 去重
      const ring = ordered.filter((n, i) => i === 0 || n !== ordered[i - 1]);
      // ring 末尾应为 b，起点 a；回路边序对应
      cycles.push({
        id: 'C' + cycles.length,
        chord: e.id,
        edges: cycEdges,
        nodes: ring,
        lengthU: cycEdges.reduce((s, id) => s + edges[id].lengthU, 0),
        Lmm: cycEdges.reduce((s, id) => s + edges[id].Lmm, 0),
        isFace: false,
      });
    }

    // 9) 统计
    const lens = edges.map(e => e.Lmm).sort((a, b) => a - b);
    const deg = nodes.map((_, i) => adj[i].length);
    const hist = {};
    for (const e of edges) { const b = Math.round(e.Lmm / 10) * 10; hist[b] = (hist[b] || 0) + 1; }
    const stats = {
      generation, scaleMm,
      tiles: tiles.length,
      rawSegments: rawSegs.length,
      nodes: nodes.length,
      edges: edges.length,
      cycles: cycles.length,
      faces: faces.length,
      minEdgeMm: lens[0], maxEdgeMm: lens[lens.length - 1],
      medianEdgeMm: lens[Math.floor(lens.length / 2)],
      degreeMin: Math.min(...deg), degreeMax: Math.max(...deg), degreeAvg: deg.reduce((a, b) => a + b, 0) / deg.length,
      outerVertices: outer.length,
      boardDiameterMm: 2 * Math.max(...nodes.map(n => n.rU)) * scaleMm,
      lengthHistMm: hist,
      crossingWarnings,
    };

    return { PHI, scaleMm, nodes, edges, adj, faces, cycles, centerId: center ? center.id : 0, outerIds: outer.map(n => n.id), stats, FAMILY_NAMES };
  }

  return { PHI, pointKey, mix, makeTiling, makeSeedTiles, subdivide, buildNetwork, FAMILY_NAMES };
});
