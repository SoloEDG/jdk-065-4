/*
 * arrangements.js — 布置（条段类型分配 + 节点套件 + 源/接收端）构造与序列化
 * UMD：Node / 浏览器共用。
 *
 * strips[e]：0 = H 硬条，1 = D 阻尼条（与 AcousticEngine.STRIP_TYPES 对应）
 * kits[n]：'K0'..'K3'
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Arrangements = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function cloneArr(a) {
    return {
      label: a.label || 'arr',
      strips: Array.from(a.strips),
      kits: Array.from(a.kits),
      source: a.source,
      receivers: Array.from(a.receivers),
    };
  }

  /** 全 H 硬条 + 全 K0 封腔；源在中心；接收端取两个外环顶点 */
  function baseline(net, r1, r2) {
    return {
      label: 'A0-all-H-K0',
      strips: new Array(net.edges.length).fill(0),
      kits: new Array(net.nodes.length).fill('K0'),
      source: net.centerId,
      receivers: [r1 ?? net.outerIds[0], r2 ?? net.outerIds[3]],
    };
  }

  /**
   * 几何启发式 A1：
   *  - 外环附近（节点半径 rU>0.80）的边与最短档条段用 D（压制外圈环路）；
   *  - 其余 H 保持直通；
   *  - 沿两个接收端方向的径向走廊优先 H；
   *  - 走廊交汇的少数节点给 K1/K2。
   * 这是“凭几何直觉”的朴素布置，用于和搜索结果对照。
   */
  function heuristic(net, r1, r2) {
    const arr = baseline(net, r1, r2);
    const nodeR = net.nodes.map(n => n.rU);
    const angleOf = (id) => Math.atan2(net.nodes[id].yU, net.nodes[id].xU);
    const corridors = [arr.receivers[0], arr.receivers[1]].map(rid => angleOf(rid));
    const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    for (const e of net.edges) {
      const ra = nodeR[e.a], rb = nodeR[e.b], rm = (ra + rb) / 2;
      const angE = Math.atan2((net.nodes[e.b].yU + net.nodes[e.a].yU) / 2, (net.nodes[e.b].xU + net.nodes[e.a].xU) / 2);
      const nearCorridor = corridors.some(c => angDiff(angE, c) < 0.35);
      const shortest = e.lengthU < 0.18; // φ^-4 档 ~0.146
      if (!nearCorridor && (rm > 0.75 || shortest)) arr.strips[e.id] = 1;
    }
    // 走廊上的节点：轻阻/强阻交替
    for (const n of net.nodes) {
      if (n.id === arr.source || arr.receivers.includes(n.id)) continue;
      const a = angleOf(n.id);
      const onCorr = corridors.some(c => angDiff(a, c) < 0.28) && nodeR[n.id] > 0.25;
      if (onCorr) arr.kits[n.id] = (Math.round(nodeR[n.id] * 10) % 2 === 0) ? 'K2' : 'K1';
    }
    arr.label = 'A1-heuristic';
    return arr;
  }

  /** 随机布置（带种子，供多起点搜索） */
  function randomArrangement(net, r1, r2, rng, pD, kitPool) {
    const arr = baseline(net, r1, r2);
    for (let e = 0; e < net.edges.length; e++) arr.strips[e] = rng() < pD ? 1 : 0;
    const pool = kitPool || ['K0', 'K0', 'K0', 'K1', 'K2', 'K3'];
    for (let n = 0; n < net.nodes.length; n++) {
      if (n === arr.source || arr.receivers.includes(n)) continue;
      arr.kits[n] = pool[Math.floor(rng() * pool.length)];
    }
    arr.label = 'random';
    return arr;
  }

  /** 计算布置的“复杂度”：D 条数量 + 非 K0 节点数（搜索正则用） */
  function complexity(arr) {
    const d = arr.strips.reduce((s, v) => s + (v === 1 ? 1 : 0), 0);
    const k = arr.kits.reduce((s, k) => s + (k !== 'K0' ? 1 : 0), 0);
    return { dStrips: d, tunedNodes: k };
  }

  /** 序列化为可 JSON 存储的普通对象 */
  function serialize(arr) {
    return {
      label: arr.label,
      source: arr.source,
      receivers: arr.receivers,
      strips: arr.strips.map(v => v === 1 ? 'D' : 'H'),
      kits: arr.kits.slice(),
    };
  }

  function deserialize(net, obj) {
    return {
      label: obj.label,
      source: obj.source,
      receivers: obj.receivers.slice(),
      strips: obj.strips.map(s => (s === 'D' || s === 1 ? 1 : 0)),
      kits: obj.kits.slice(),
    };
  }

  return { baseline, heuristic, randomArrangement, complexity, serialize, deserialize, cloneArr };
});
