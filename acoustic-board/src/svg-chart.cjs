/*
 * svg-chart.cjs — 极简零依赖 SVG 图表生成（折线/区间/水平条/分组柱）
 * 所有函数返回完整 <svg> 字符串。
 */
'use strict';

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function niceTicks(lo, hi, n = 6) {
  if (lo === hi) return [lo];
  const span = hi - lo;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(10));
  return ticks;
}

/**
 * 折线图
 * opts: W,H,ml,mr,mt,mb,xDomain:[lo,hi],yDomain:[lo,hi],
 *   xTicks,yTicks(可选数组), xFormat,yFormat, title, xLabel, yLabel,
 *   series:[{name,color,points:[[x,y]...],width=2,dash=null,fill=false,opacity=1}],
 *   areaBands:[{name,color,opacity,upper:[[x,y]],lower:[[x,y]]}],
 *   bands:[{x0,x1,color,opacity,label}], hLines:[{y,color,dash,label,width}],
 *   vLines:[{x,color,dash,label}], markers:[{x,y,color,label,dx,dy}],
 *   legend:{x,y,items?} 或 true(自动右上), annots:[{x,y,text,color,anchor}]
 */
function lineChart(o) {
  const W = o.W || 960, H = o.H || 560;
  const ml = o.ml != null ? o.ml : 70, mr = o.mr != null ? o.mr : 210;
  const mt = o.mt != null ? o.mt : 54, mb = o.mb != null ? o.mb : 60;
  const iw = W - ml - mr, ih = H - mt - mb;
  const [x0, x1] = o.xDomain, [y0, y1] = o.yDomain;
  const X = v => ml + ((v - x0) / (x1 - x0)) * iw;
  const Y = v => mt + ih - ((v - y0) / (y1 - y0)) * ih;
  const yFmt = o.yFormat || (v => String(v));
  const xFmt = o.xFormat || (v => String(v));
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family=" 'Noto Sans CJK SC','Source Han Sans SC','Microsoft YaHei',sans-serif">`);
  parts.push(`<rect width="${W}" height="${H}" fill="#fbfaf6"/>`);
  if (o.title) parts.push(`<text x="${W / 2}" y="28" text-anchor="middle" font-size="19" font-weight="700" fill="#1f2d3a">${esc(o.title)}</text>`);

  // 绘图区背景与网格
  parts.push(`<rect x="${ml}" y="${mt}" width="${iw}" height="${ih}" fill="#ffffff" stroke="#d8d4c8"/>`);
  const yt = o.yTicks || niceTicks(y0, y1, 7);
  for (const t of yt) {
    const y = Y(t);
    parts.push(`<line x1="${ml}" x2="${ml + iw}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e8e4d8" stroke-width="1"/>`);
    parts.push(`<text x="${ml - 9}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12.5" fill="#5a6672">${esc(yFmt(t))}</text>`);
  }
  const xt = o.xTicks || niceTicks(x0, x1, 8);
  for (const t of xt) {
    const x = X(t);
    parts.push(`<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${mt}" y2="${mt + ih}" stroke="#efece2" stroke-width="1"/>`);
    parts.push(`<text x="${x.toFixed(1)}" y="${mt + ih + 20}" text-anchor="middle" font-size="12.5" fill="#5a6672">${esc(xFmt(t))}</text>`);
  }
  // 轴
  parts.push(`<line x1="${ml}" y1="${mt + ih}" x2="${ml + iw}" y2="${mt + ih}" stroke="#33414f" stroke-width="1.4"/>`);
  parts.push(`<line x1="${ml}" y1="${mt}" x2="${ml}" y2="${mt + ih}" stroke="#33414f" stroke-width="1.4"/>`);
  if (o.xLabel) parts.push(`<text x="${ml + iw / 2}" y="${H - 16}" text-anchor="middle" font-size="14" fill="#33414f">${esc(o.xLabel)}</text>`);
  if (o.yLabel) parts.push(`<text x="20" y="${mt + ih / 2}" text-anchor="middle" font-size="14" fill="#33414f" transform="rotate(-90 20 ${mt + ih / 2})">${esc(o.yLabel)}</text>`);

  // 频带底色
  for (const b of (o.bands || [])) {
    const bx = X(b.x0), bw = X(b.x1) - X(b.x0);
    parts.push(`<rect x="${bx.toFixed(1)}" y="${mt}" width="${bw.toFixed(1)}" height="${ih}" fill="${b.color || '#f2c14e'}" opacity="${b.opacity != null ? b.opacity : 0.16}"/>`);
    if (b.label) parts.push(`<text x="${(bx + bw / 2).toFixed(1)}" y="${mt + 16}" text-anchor="middle" font-size="12" font-weight="700" fill="${b.textColor || '#8a6d1f'}">${esc(b.label)}</text>`);
  }
  // 水平阈值线
  for (const h of (o.hLines || [])) {
    const y = Y(h.y);
    parts.push(`<line x1="${ml}" x2="${ml + iw}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${h.color || '#c0392b'}" stroke-width="${h.width || 1.4}" stroke-dasharray="${h.dash || '7 5'}"/>`);
    if (h.label) parts.push(`<text x="${ml + iw - 6}" y="${(y - 5).toFixed(1)}" text-anchor="end" font-size="11.5" fill="${h.color || '#c0392b'}">${esc(h.label)}</text>`);
  }
  for (const v of (o.vLines || [])) {
    const x = X(v.x);
    parts.push(`<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${mt}" y2="${mt + ih}" stroke="${v.color || '#7a5'}" stroke-width="1.2" stroke-dasharray="${v.dash || '4 4'}"/>`);
    if (v.label) parts.push(`<text x="${(x + 4).toFixed(1)}" y="${mt + ih - 8}" font-size="11.5" fill="${v.color || '#555'}">${esc(v.label)}</text>`);
  }

  // 区间带
  for (const ab of (o.areaBands || [])) {
    const up = ab.upper.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
    const lo = ab.lower.slice().reverse().map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
    parts.push(`<polygon points="${up} ${lo}" fill="${ab.color}" opacity="${ab.opacity != null ? ab.opacity : 0.22}"/>`);
  }
  // 曲线
  for (const s of (o.series || [])) {
    if (s.fill) {
      const line = s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
      const base = Y(s.baseY != null ? s.baseY : y0);
      parts.push(`<path d="${line} L${X(s.points[s.points.length - 1][0]).toFixed(1)},${base.toFixed(1)} L${X(s.points[0][0]).toFixed(1)},${base.toFixed(1)} Z" fill="${s.color}" opacity="0.10"/>`);
    }
    const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
    parts.push(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-dasharray="${s.dash || ''}" opacity="${s.opacity != null ? s.opacity : 1}" stroke-linejoin="round" stroke-linecap="round"/>`);
  }
  // 标记点
  for (const m of (o.markers || [])) {
    const x = X(m.x), y = Y(m.y);
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${m.r || 4.5}" fill="${m.color || '#c0392b'}" stroke="#fff" stroke-width="1.4"/>`);
    if (m.label) parts.push(`<text x="${(x + (m.dx != null ? m.dx : 8)).toFixed(1)}" y="${(y + (m.dy != null ? m.dy : -8)).toFixed(1)}" font-size="12" font-weight="700" fill="${m.color || '#c0392b'}">${esc(m.label)}</text>`);
  }
  for (const an of (o.annots || [])) {
    parts.push(`<text x="${an.x}" y="${an.y}" font-size="${an.size || 12.5}" fill="${an.color || '#33414f'}" text-anchor="${an.anchor || 'start'}">${esc(an.text)}</text>`);
  }
  // 图例
  if (o.legend !== false) {
    const items = o.legendItems || (o.series || []).map(s => ({ name: s.name, color: s.color, dash: s.dash }));
    const lx = o.legendX != null ? o.legendX : W - mr + 14;
    let ly = o.legendY != null ? o.legendY : mt + 10;
    parts.push(`<rect x="${lx - 8}" y="${ly - 16}" width="${mr - 14}" height="${items.length * 22 + 12}" rx="6" fill="#ffffff" opacity="0.92" stroke="#d8d4c8"/>`);
    for (const it of items) {
      parts.push(`<line x1="${lx}" x2="${lx + 26}" y1="${ly}" y2="${ly}" stroke="${it.color}" stroke-width="3" stroke-dasharray="${it.dash || ''}"/>`);
      parts.push(`<text x="${lx + 32}" y="${ly + 4}" font-size="12.5" fill="#2c3a47">${esc(it.name)}</text>`);
      ly += 22;
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}

/** 水平条形图（回路排名等）；items:[{label,value,color,sub}] */
function hBarChart(o) {
  const W = o.W || 960, rowH = o.rowH || 30, ml = o.ml || 150, mr = o.mr || 120, mt = o.mt || 50, mb = o.mb || 46;
  const items = o.items || [];
  const H = mt + mb + items.length * rowH;
  const iw = W - ml - mr;
  const vmax = o.vmax != null ? o.vmax : Math.max(...items.map(i => i.value), 1e-9) * 1.12;
  const X = v => ml + (v / vmax) * iw;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Noto Sans CJK SC','Microsoft YaHei',sans-serif">`];
  parts.push(`<rect width="${W}" height="${H}" fill="#fbfaf6"/>`);
  if (o.title) parts.push(`<text x="${W / 2}" y="28" text-anchor="middle" font-size="19" font-weight="700" fill="#1f2d3a">${esc(o.title)}</text>`);
  if (o.subtitle) parts.push(`<text x="${W / 2}" y="46" text-anchor="middle" font-size="12.5" fill="#6a7682">${esc(o.subtitle)}</text>`);
  // 网格刻度
  const ticks = niceTicks(0, vmax, 6);
  for (const t of ticks) {
    const x = X(t);
    parts.push(`<line x1="${x}" x2="${x}" y1="${mt - 6}" y2="${H - mb}" stroke="#e8e4d8"/>`);
    parts.push(`<text x="${x}" y="${H - mb + 18}" text-anchor="middle" font-size="12" fill="#5a6672">${o.xFormat ? esc(o.xFormat(t)) : t.toFixed(1)}</text>`);
  }
  items.forEach((it, i) => {
    const y = mt + i * rowH;
    const bw = Math.max(0, X(it.value) - ml);
    parts.push(`<text x="${ml - 10}" y="${y + rowH / 2 + 4}" text-anchor="end" font-size="13" font-weight="${it.bold ? 700 : 400}" fill="#2c3a47">${esc(it.label)}</text>`);
    parts.push(`<rect x="${ml}" y="${y + 5}" width="${bw.toFixed(1)}" height="${rowH - 12}" rx="4" fill="${it.color || '#3a929d'}" opacity="${it.opacity != null ? it.opacity : 0.9}"/>`);
    parts.push(`<text x="${(ml + bw + 8).toFixed(1)}" y="${y + rowH / 2 + 4}" font-size="12.5" fill="#2c3a47">${esc(it.sub != null ? it.sub : it.value)}</text>`);
  });
  if (o.xLabel) parts.push(`<text x="${ml + iw / 2}" y="${H - 12}" text-anchor="middle" font-size="13.5" fill="#33414f">${esc(o.xLabel)}</text>`);
  parts.push('</svg>');
  return parts.join('\n');
}

/** 分组柱图：groups:[{label, values:[{name,value,color}]}]，seriesNames/colors 由调用方在 value 内给出 */
function groupedBarChart(o) {
  const W = o.W || 960, H = o.H || 520;
  const ml = 64, mr = 30, mt = 54, mb = 70;
  const iw = W - ml - mr, ih = H - mt - mb;
  const groups = o.groups || [];
  const y0 = o.yDomain ? o.yDomain[0] : 0, y1 = o.yDomain ? o.yDomain[1] : Math.max(...groups.flatMap(g => g.values.map(v => v.value))) * 1.15;
  const Y = v => mt + ih - ((v - y0) / (y1 - y0)) * ih;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Noto Sans CJK SC','Microsoft YaHei',sans-serif">`];
  parts.push(`<rect width="${W}" height="${H}" fill="#fbfaf6"/>`);
  if (o.title) parts.push(`<text x="${W / 2}" y="28" text-anchor="middle" font-size="19" font-weight="700" fill="#1f2d3a">${esc(o.title)}</text>`);
  parts.push(`<rect x="${ml}" y="${mt}" width="${iw}" height="${ih}" fill="#fff" stroke="#d8d4c8"/>`);
  for (const t of niceTicks(y0, y1, 7)) {
    const y = Y(t);
    parts.push(`<line x1="${ml}" x2="${ml + iw}" y1="${y}" y2="${y}" stroke="#e8e4d8"/>`);
    parts.push(`<text x="${ml - 8}" y="${y + 4}" text-anchor="end" font-size="12" fill="#5a6672">${o.yFormat ? esc(o.yFormat(t)) : t}</text>`);
  }
  parts.push(`<line x1="${ml}" y1="${mt + ih}" x2="${ml + iw}" y2="${mt + ih}" stroke="#33414f" stroke-width="1.4"/>`);
  if (o.hLines) for (const h of o.hLines) { const y = Y(h.y); parts.push(`<line x1="${ml}" x2="${ml + iw}" y1="${y}" y2="${y}" stroke="${h.color || '#c0392b'}" stroke-dasharray="7 5" stroke-width="1.4"/>`); parts.push(`<text x="${ml + iw - 6}" y="${y - 5}" text-anchor="end" font-size="11.5" fill="${h.color || '#c0392b'}">${esc(h.label)}</text>`); }
  const gw = iw / groups.length;
  const nSer = groups[0] ? groups[0].values.length : 1;
  const bw = Math.min(34, (gw * 0.62) / nSer);
  groups.forEach((g, gi) => {
    const cx = ml + gw * (gi + 0.5);
    g.values.forEach((v, si) => {
      const bx = cx - (nSer * bw) / 2 + si * bw + 1;
      const y = Y(v.value), bh = mt + ih - y;
      parts.push(`<rect x="${bx.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="3" fill="${v.color}"/>`);
      parts.push(`<text x="${(bx + bw / 2 - 1).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#2c3a47">${v.label != null ? esc(v.label) : v.value.toFixed(1)}</text>`);
    });
    parts.push(`<text x="${cx.toFixed(1)}" y="${mt + ih + 22}" text-anchor="middle" font-size="13" font-weight="700" fill="#2c3a47">${esc(g.label)}</text>`);
  });
  if (o.yLabel) parts.push(`<text x="20" y="${mt + ih / 2}" text-anchor="middle" font-size="14" fill="#33414f" transform="rotate(-90 20 ${mt + ih / 2})">${esc(o.yLabel)}</text>`);
  if (o.legendItems) {
    let lx = ml + 10, ly = mt + 16;
    for (const it of o.legendItems) {
      parts.push(`<rect x="${lx}" y="${ly - 10}" width="14" height="14" rx="3" fill="${it.color}"/>`);
      parts.push(`<text x="${lx + 20}" y="${ly + 2}" font-size="12.5" fill="#2c3a47">${esc(it.name)}</text>`);
      lx += 20 + it.name.length * 13 + 26;
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}

module.exports = { lineChart, hBarChart, groupedBarChart, niceTicks, esc };
