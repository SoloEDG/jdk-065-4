/*
 * svg-network.cjs — 准晶边网板图 SVG 渲染（静态图/交付布局共用）
 * renderBoardSVG(net, arr, opts) -> svg string
 * opts: { W,H, title, subtitle, highlightEdges:[ids], highlightColor, highlightLabel,
 *         labelAllNodes:bool, showLegend:true, dimRest:bool, footer }
 */
'use strict';
const E = require('./acoustic-engine.js');

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function renderBoardSVG(net, arr, opts = {}) {
  const W = opts.W || 1000, H = opts.H || 940;
  const padL = 70, padR = 250, padT = 70, padB = 70;
  const xs = net.nodes.map(n => n.xMm), ys = net.nodes.map(n => n.yMm);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = maxX - minX, spanY = maxY - minY;
  const s = Math.min((W - padL - padR) / spanX, (H - padT - padB) / spanY);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const OX = padL + (W - padL - padR) / 2;
  const OY = padT + (H - padT - padB) / 2;
  const X = mm => OX + (mm - cx) * s;
  const Y = mm => OY - (mm - cy) * s; // y 翻转（SVG 向下）
  const P = n => [X(n.xMm), Y(n.yMm)];

  const hl = new Set(opts.highlightEdges || []);
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Noto Sans CJK SC','Source Han Sans SC','Microsoft YaHei',sans-serif">`);
  parts.push(`<rect width="${W}" height="${H}" fill="#f7f4ec"/>`);
  // 底板圆（准晶十重外轮廓参考）
  const c0 = net.nodes[net.centerId];
  parts.push(`<circle cx="${X(c0.xMm).toFixed(1)}" cy="${Y(c0.yMm).toFixed(1)}" r="${(1 * s).toFixed(1)}" fill="none" stroke="#d9d2c0" stroke-width="1.2" stroke-dasharray="3 6"/>`);
  parts.push(`<circle cx="${X(c0.xMm).toFixed(1)}" cy="${Y(c0.yMm).toFixed(1)}" r="${(0.951 * s).toFixed(1)}" fill="none" stroke="#e6e0cf" stroke-width="1"/>`);

  if (opts.title) parts.push(`<text x="${W / 2 - 90}" y="34" text-anchor="middle" font-size="20" font-weight="700" fill="#1f2d3a">${opts.title}</text>`);
  if (opts.subtitle) parts.push(`<text x="${W / 2 - 90}" y="55" text-anchor="middle" font-size="12.5" fill="#6a7682">${opts.subtitle}</text>`);

  // 边：先普通
  for (const e of net.edges) {
    if (hl.has(e.id)) continue;
    const [x1, y1] = P(net.nodes[e.a]), [x2, y2] = P(net.nodes[e.b]);
    const typeId = arr.strips[e.id] === 1 ? 'D' : 'H';
    const col = E.STRIP_TYPES[typeId].color;
    const dim = opts.dimRest && hl.size ? 0.28 : 0.92;
    parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="${opts.edgeWidth || 2.6}" opacity="${dim}" stroke-linecap="round"><title>edge E${e.id} ${typeId} ${e.Lmm.toFixed(1)}mm family${e.family}</title></line>`);
  }
  // 高亮回路
  if (hl.size) {
    for (const eid of hl) {
      const e = net.edges[eid];
      const [x1, y1] = P(net.nodes[e.a]), [x2, y2] = P(net.nodes[e.b]);
      parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${opts.highlightColor || '#d63384'}" stroke-width="8" opacity="0.28" stroke-linecap="round"/>`);
      parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${opts.highlightColor || '#d63384'}" stroke-width="3.6" opacity="0.95" stroke-linecap="round"/>`);
    }
    // 回路节点脉冲圈
    const hlNodes = new Set();
    for (const eid of hl) { const e = net.edges[eid]; hlNodes.add(e.a); hlNodes.add(e.b); }
    for (const nid of hlNodes) { const [x, y] = P(net.nodes[nid]); parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="none" stroke="${opts.highlightColor || '#d63384'}" stroke-width="1.6" opacity="0.8"/>`); }
  }

  // 节点
  const rcv = arr.receivers;
  for (const n of net.nodes) {
    const [x, y] = P(n);
    if (n.id === arr.source) continue;
    if (rcv[0] === n.id || rcv[1] === n.id) continue;
    const kit = E.NODE_KITS[arr.kits[n.id] || 'K0'];
    const isHlNode = hl.size && (() => { for (const eid of hl) { const e = net.edges[eid]; if (e.a === n.id || e.b === n.id) return true; } return false; })();
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${opts.nodeRadius || 5.2}" fill="${kit.color}" stroke="#ffffff" stroke-width="1.3" opacity="${opts.dimRest && hl.size && !isHlNode ? 0.5 : 0.98}"><title>N${n.id} ${kit.name} (${n.xMm.toFixed(0)},${n.yMm.toFixed(0)}mm) deg${net.adj ? net.adj[n.id].length : '?'}</title></circle>`);
    if (opts.labelAllNodes) parts.push(`<text x="${(x + 6).toFixed(1)}" y="${(y - 5).toFixed(1)}" font-size="8.5" fill="#46525e" opacity="0.85">${n.id}</text>`);
  }
  // 源
  {
    const [x, y] = P(net.nodes[arr.source]);
    parts.push(`<polygon points="${star(x, y, 13, 6.5, 5).map(p => p.join(',')).join(' ')}" fill="#c0392b" stroke="#fff" stroke-width="1.6"><title>声源 S @ N${arr.source}（中心十辐交汇）</title></polygon>`);
    parts.push(`<text x="${(x + 16).toFixed(1)}" y="${(y - 10).toFixed(1)}" font-size="15" font-weight="800" fill="#c0392b">S 声源</text>`);
    parts.push(`<text x="${(x + 16).toFixed(1)}" y="${(y + 6).toFixed(1)}" font-size="11.5" fill="#7a3b34">N${arr.source} · 压力源 P=1</text>`);
  }
  // 接收端
  const recvStyle = [
    { color: '#d1495b', label: `R1 接收端一`, sub: `N${rcv[0]} · 低段 B1` },
    { color: '#2e7d32', label: `R2 接收端二`, sub: `N${rcv[1]} · 高段 B2` },
  ];
  rcv.forEach((nid, i) => {
    const [x, y] = P(net.nodes[nid]);
    const st = recvStyle[i];
    parts.push(`<rect x="${(x - 11).toFixed(1)}" y="${(y - 11).toFixed(1)}" width="22" height="22" rx="4" fill="${st.color}" stroke="#fff" stroke-width="2"><title>${st.label} @ N${nid}</title></rect>`);
    parts.push(`<text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">${i + 1}</text>`);
    const lx = x + 18, ly = y - 4;
    parts.push(`<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-size="15" font-weight="800" fill="${st.color}">${st.label}</text>`);
    parts.push(`<text x="${lx.toFixed(1)}" y="${(ly + 17).toFixed(1)}" font-size="11.5" fill="#46525e">${st.sub}</text>`);
  });

  // 比例尺（100 mm）
  {
    const bx = padL, by = H - 34, len = 100 * s;
    parts.push(`<line x1="${bx}" y1="${by}" x2="${(bx + len).toFixed(1)}" y2="${by}" stroke="#33414f" stroke-width="3"/>`);
    parts.push(`<line x1="${bx}" y1="${by - 6}" x2="${bx}" y2="${by + 6}" stroke="#33414f" stroke-width="2"/>`);
    parts.push(`<line x1="${(bx + len).toFixed(1)}" y1="${by - 6}" x2="${(bx + len).toFixed(1)}" y2="${by + 6}" stroke="#33414f" stroke-width="2"/>`);
    parts.push(`<text x="${bx + len / 2}" y="${by - 9}" text-anchor="middle" font-size="12.5" fill="#33414f">100 mm</text>`);
  }

  // 图例
  if (opts.showLegend !== false) {
    const lx = W - padR + 18, ly = 84;
    parts.push(`<rect x="${lx - 12}" y="${ly - 22}" width="${padR - 26}" height="${opts.legendHeight || 250}" rx="10" fill="#ffffff" opacity="0.95" stroke="#d8d4c8"/>`);
    let yy = ly;
    parts.push(`<text x="${lx}" y="${yy}" font-size="14" font-weight="800" fill="#1f2d3a">图例</text>`); yy += 24;
    const legLine = (color, text, dash) => {
      parts.push(`<line x1="${lx}" x2="${lx + 34}" y1="${yy - 4}" y2="${yy - 4}" stroke="${color}" stroke-width="4" stroke-dasharray="${dash || ''}"/>`);
      parts.push(`<text x="${lx + 42}" y="${yy}" font-size="12.5" fill="#2c3a47">${text}</text>`); yy += 23;
    };
    legLine(E.STRIP_TYPES.H.color, 'H 硬壁导声条');
    legLine(E.STRIP_TYPES.D.color, 'D 阻尼导声条');
    if (hl.size) legLine(opts.highlightColor || '#d63384', opts.highlightLabel || '主导回路', '');
    yy += 4;
    parts.push(`<text x="${lx}" y="${yy}" font-size="12.5" font-weight="700" fill="#2c3a47">节点套件（开口/阻尼）</text>`); yy += 20;
    for (const k of E.KIT_IDS) {
      const kit = E.NODE_KITS[k];
      parts.push(`<circle cx="${lx + 8}" cy="${yy - 4}" r="6" fill="${kit.color}" stroke="#fff" stroke-width="1.2"/>`);
      parts.push(`<text x="${lx + 22}" y="${yy}" font-size="11.5" fill="#2c3a47">${k} ${kit.name.split(' ')[1] || kit.name}</text>`);
      yy += 19;
    }
    yy += 6;
    parts.push(`<polygon points="${star(lx + 8, yy - 5, 8, 3.6, 5).map(p => p.join(',')).join(' ')}" fill="#c0392b"/>`);
    parts.push(`<text x="${lx + 22}" y="${yy}" font-size="12" fill="#2c3a47">声源（中心节点）</text>`); yy += 22;
    parts.push(`<rect x="${lx + 1}" y="${yy - 11}" width="14" height="14" rx="3" fill="#d1495b"/>`);
    parts.push(`<text x="${lx + 22}" y="${yy}" font-size="12" fill="#2c3a47">R1 低段接收端</text>`); yy += 22;
    parts.push(`<rect x="${lx + 1}" y="${yy - 11}" width="14" height="14" rx="3" fill="#2e7d32"/>`);
    parts.push(`<text x="${lx + 22}" y="${yy}" font-size="12" fill="#2c3a47">R2 高段接收端</text>`);
  }
  if (opts.footer) parts.push(`<text x="${W / 2 - 90}" y="${H - 14}" text-anchor="middle" font-size="11.5" fill="#8a8372">${esc(opts.footer)}</text>`);
  parts.push('</svg>');
  return parts.join('\n');
}

function star(cx, cy, R, r, n) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    pts.push([+(cx + rad * Math.cos(a)).toFixed(1), +(cy + rad * Math.sin(a)).toFixed(1)]);
  }
  return pts;
}

module.exports = { renderBoardSVG };
