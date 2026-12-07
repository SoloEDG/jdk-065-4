/* app.js — 准晶声学样板交互报告（浏览器端使用与 Node 相同的 acoustic-engine） */
(function () {
  'use strict';
  const D = window.REPORT_DATA;
  const E = window.AcousticEngine;
  const net = D.network;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const db = m => 20 * Math.log10((m || 1e-12) + 1e-12);
  const ARR_COLOR = { A0: '#8b95a1', A1: '#e08a3c', A2: '#c0392b', A3: '#d63384', custom: '#1f2d3a' };
  const R_COLOR = ['#d1495b', '#2e7d32'];

  const state = {
    view: 'A2',
    arr: loadArr('A2'),
    selectedNode: null,
    loop: null,
    live: null,          // {freqs,d1,d2,spec}
    cursor: null,
  };

  function loadArr(key) {
    const src = D.designs[key] && D.designs[key].arr;
    if (!src) return null;
    return {
      label: key,
      source: src.source,
      receivers: src.receivers.slice(),
      strips: src.strips.map(s => (s === 'D' || s === 1 ? 1 : 0)),
      kits: src.kits.slice(),
    };
  }
  function cloneArr(a) { return { label: a.label, source: a.source, receivers: a.receivers.slice(), strips: a.strips.slice(), kits: a.kits.slice() }; }

  /* ================= 迷你 SVG 图表 ================= */
  let uidc = 0;
  function niceTicks(lo, hi, n) {
    if (lo === hi) return [lo];
    const step0 = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(step0))), norm = step0 / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const t = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) t.push(+v.toFixed(2));
    return t;
  }
  function chartHTML(o) {
    const uid = 'c' + (++uidc);
    const W = o.W || 1000, H = o.H || 560;
    const ml = o.ml || 70, mr = o.mr || 30, mt = o.mt || 46, mb = o.mb || 58;
    const iw = W - ml - mr, ih = H - mt - mb;
    const [x0, x1] = o.xDomain, [y0, y1] = o.yDomain;
    const X = v => ml + ((v - x0) / (x1 - x0)) * iw;
    const Y = v => mt + ih - ((v - y0) / (y1 - y0)) * ih;
    const yFmt = o.yFormat || (v => v.toFixed(0));
    const p = [];
    p.push(`<svg id="${uid}-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="chart-svg" style="width:100%;height:auto">`);
    p.push(`<rect width="${W}" height="${H}" fill="#fffdf8"/>`);
    if (o.title) p.push(`<text x="${W / 2}" y="26" text-anchor="middle" font-size="18" font-weight="800" fill="#1f2d3a">${esc(o.title)}</text>`);
    p.push(`<rect x="${ml}" y="${mt}" width="${iw}" height="${ih}" fill="#ffffff" stroke="#d8d4c8"/>`);
    for (const t of (o.yTicks || niceTicks(y0, y1, 7))) {
      const y = Y(t);
      p.push(`<line x1="${ml}" x2="${ml + iw}" y1="${y}" y2="${y}" stroke="#ece7d8"/>`);
      p.push(`<text x="${ml - 8}" y="${y + 4}" text-anchor="end" font-size="12" fill="#5a6672">${esc(yFmt(t))}</text>`);
    }
    for (const t of (o.xTicks || niceTicks(x0, x1, 8))) {
      const x = X(t);
      p.push(`<line x1="${x}" x2="${x}" y1="${mt}" y2="${mt + ih}" stroke="#f1edE1"/>`);
      p.push(`<text x="${x}" y="${mt + ih + 19}" text-anchor="middle" font-size="12" fill="#5a6672">${esc(o.xFormat ? o.xFormat(t) : t)}</text>`);
    }
    p.push(`<line x1="${ml}" y1="${mt + ih}" x2="${ml + iw}" y2="${mt + ih}" stroke="#33414f" stroke-width="1.4"/>`);
    p.push(`<line x1="${ml}" y1="${mt}" x2="${ml}" y2="${mt + ih}" stroke="#33414f" stroke-width="1.4"/>`);
    if (o.xLabel) p.push(`<text x="${ml + iw / 2}" y="${H - 14}" text-anchor="middle" font-size="13.5" fill="#33414f">${esc(o.xLabel)}</text>`);
    if (o.yLabel) p.push(`<text x="18" y="${mt + ih / 2}" text-anchor="middle" font-size="13.5" fill="#33414f" transform="rotate(-90 18 ${mt + ih / 2})">${esc(o.yLabel)}</text>`);
    for (const b of (o.bands || [])) {
      const bx = X(b.x0), bw = X(b.x1) - X(b.x0);
      p.push(`<rect x="${bx}" y="${mt}" width="${bw}" height="${ih}" fill="${b.color}" opacity="${b.opacity == null ? 0.16 : b.opacity}"/>`);
      if (b.label) p.push(`<text x="${bx + bw / 2}" y="${mt + 15}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${b.textColor || '#8a6d1f'}">${esc(b.label)}</text>`);
    }
    for (const h of (o.hLines || [])) {
      const y = Y(h.y);
      p.push(`<line x1="${ml}" x2="${ml + iw}" y1="${y}" y2="${y}" stroke="${h.color}" stroke-width="1.4" stroke-dasharray="${h.dash || '7 5'}"/>`);
      if (h.label) p.push(`<text x="${ml + iw - 5}" y="${y - 5}" text-anchor="end" font-size="11" fill="${h.color}">${esc(h.label)}</text>`);
    }
    for (const ab of (o.areaBands || [])) {
      const up = ab.upper.map(q => `${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(' ');
      const lo = ab.lower.slice().reverse().map(q => `${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(' ');
      p.push(`<polygon points="${up} ${lo}" fill="${ab.color}" opacity="${ab.opacity == null ? 0.22 : ab.opacity}"/>`);
    }
    for (const s of (o.series || [])) {
      const d = s.points.map((q, i) => `${i ? 'L' : 'M'}${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join('');
      p.push(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-dasharray="${s.dash || ''}" opacity="${s.opacity == null ? 1 : s.opacity}" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
    if (o.legend) {
      let lx = ml + 12, ly = mt + 18;
      for (const it of o.legend) {
        p.push(`<line x1="${lx}" x2="${lx + 24}" y1="${ly - 4}" y2="${ly - 4}" stroke="${it.color}" stroke-width="3" stroke-dasharray="${it.dash || ''}"/>`);
        p.push(`<text x="${lx + 30}" y="${ly}" font-size="12" fill="#2c3a47">${esc(it.name)}</text>`);
        lx += 30 + it.name.length * 12.5 + 18;
      }
    }
    p.push(`<line id="${uid}-cursor" x1="0" x2="0" y1="${mt}" y2="${mt + ih}" stroke="#1f2d3a" stroke-width="1" opacity="0.5" style="display:none"/>`);
    if (o.interactive) p.push(`<rect id="${uid}-overlay" x="${ml}" y="${mt}" width="${iw}" height="${ih}" fill="transparent" style="cursor:crosshair"/>`);
    p.push('</svg>');
    return { html: p.join(''), uid, geom: { W, H, ml, mr, mt, mb, iw, ih, x0, x1, y0, y1, X, Y } };
  }
  function mountChart(el, o, onHover) {
    const c = chartHTML(o);
    el.innerHTML = c.html;
    if (o.interactive && onHover) {
      const svg = $(`#${c.uid}-svg`, el);
      const cursor = $(`#${c.uid}-cursor`, el);
      const overlay = $(`#${c.uid}-overlay`, el);
      overlay.addEventListener('pointermove', ev => {
        const r = svg.getBoundingClientRect();
        const px = (ev.clientX - r.left) * c.geom.W / r.width;
        const f = c.geom.x0 + ((px - c.geom.ml) / c.geom.iw) * (c.geom.x1 - c.geom.x0);
        const cx = c.geom.X(f);
        cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx); cursor.style.display = '';
        onHover(f, px);
      });
      overlay.addEventListener('pointerleave', () => { cursor.style.display = 'none'; onHover(null); });
    }
  }

  /* ================= 网络板图（可交互） ================= */
  function netProjection() {
    const W = 1000, H = 900, ml = 30, mr = 30, mt = 24, mb = 46;
    const xs = net.nodes.map(n => n.xMm), ys = net.nodes.map(n => n.yMm);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const s = Math.min((W - ml - mr) / (maxX - minX), (H - mt - mb) / (maxY - minY));
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const OX = ml + (W - ml - mr) / 2, OY = mt + (H - mt - mb) / 2;
    return { W, H, s, X: mm => OX + (mm - cx) * s, Y: mm => OY - (mm - cy) * s };
  }
  function starPoints(x, y, R, r, n) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) { const rad = i % 2 ? r : R; const a = -Math.PI / 2 + i * Math.PI / n; pts.push((x + rad * Math.cos(a)).toFixed(1) + ',' + (y + rad * Math.sin(a)).toFixed(1)); }
    return pts.join(' ');
  }
  function networkHTML() {
    const g = netProjection();
    const arr = state.arr;
    const hl = new Set(state.loop ? state.loop.edges : []);
    const p = [];
    p.push(`<svg viewBox="0 0 ${g.W} ${g.H}" xmlns="http://www.w3.org/2000/svg" class="net-svg">`);
    p.push(`<rect width="${g.W}" height="${g.H}" fill="#f7f4ec" rx="12"/>`);
    const c0 = net.nodes[net.centerId];
    p.push(`<circle cx="${g.X(c0.xMm)}" cy="${g.Y(c0.yMm)}" r="${g.s}" fill="none" stroke="#d9d2c0" stroke-dasharray="3 6"/>`);
    // 边
    for (const e of net.edges) {
      const a = net.nodes[e.a], b = net.nodes[e.b];
      const col = arr.strips[e.id] === 1 ? E.STRIP_TYPES.D.color : E.STRIP_TYPES.H.color;
      const dim = hl.size && !hl.has(e.id) ? 0.25 : 0.95;
      p.push(`<line class="edge" data-edge="${e.id}" x1="${g.X(a.xMm).toFixed(1)}" y1="${g.Y(a.yMm).toFixed(1)}" x2="${g.X(b.xMm).toFixed(1)}" y2="${g.Y(b.yMm).toFixed(1)}" stroke="${col}" stroke-width="2.7" opacity="${dim}" stroke-linecap="round"/>`);
    }
    // 高亮回路
    for (const eid of hl) {
      const e = net.edges[eid], a = net.nodes[e.a], b = net.nodes[e.b];
      p.push(`<line x1="${g.X(a.xMm).toFixed(1)}" y1="${g.Y(a.yMm).toFixed(1)}" x2="${g.X(b.xMm).toFixed(1)}" y2="${g.Y(b.yMm).toFixed(1)}" stroke="#d63384" stroke-width="9" opacity="0.25" stroke-linecap="round" pointer-events="none"/>`);
      p.push(`<line x1="${g.X(a.xMm).toFixed(1)}" y1="${g.Y(a.yMm).toFixed(1)}" x2="${g.X(b.xMm).toFixed(1)}" y2="${g.Y(b.yMm).toFixed(1)}" stroke="#d63384" stroke-width="3.8" opacity="0.95" stroke-linecap="round" pointer-events="none"/>`);
    }
    // 节点
    for (const n of net.nodes) {
      const x = g.X(n.xMm), y = g.Y(n.yMm);
      if (n.id === arr.source || arr.receivers.includes(n.id)) continue;
      const kit = E.NODE_KITS[arr.kits[n.id] || 'K0'];
      const sel = state.selectedNode === n.id;
      p.push(`<circle class="node-dot" data-node="${n.id}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${sel ? 7 : 5}" fill="${kit.color}" stroke="${sel ? '#1f2d3a' : '#fff'}" stroke-width="${sel ? 2.4 : 1.3}"/>`);
    }
    // 源
    {
      const n = net.nodes[arr.source], x = g.X(n.xMm), y = g.Y(n.yMm);
      p.push(`<polygon class="node-dot" data-node="${arr.source}" points="${starPoints(x, y, 14, 6.5, 5)}" fill="#c0392b" stroke="#fff" stroke-width="1.6"/>`);
      p.push(`<text x="${x + 17}" y="${y - 9}" font-size="15" font-weight="800" fill="#c0392b">S 声源 N${arr.source}</text>`);
    }
    // 接收
    arr.receivers.forEach((nid, i) => {
      const n = net.nodes[nid], x = g.X(n.xMm), y = g.Y(n.yMm), col = R_COLOR[i];
      p.push(`<rect class="node-dot" data-node="${nid}" x="${(x - 12).toFixed(1)}" y="${(y - 12).toFixed(1)}" width="24" height="24" rx="5" fill="${col}" stroke="#fff" stroke-width="2"/>`);
      p.push(`<text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="#fff" pointer-events="none">${i + 1}</text>`);
      p.push(`<text x="${x + 19}" y="${y - 2}" font-size="14" font-weight="800" fill="${col}">R${i + 1} N${nid}</text>`);
      p.push(`<text x="${x + 19}" y="${y + 15}" font-size="11" fill="#46525e">${i === 0 ? '低段 B1' : '高段 B2'}</text>`);
    });
    // 比例尺
    const bx = 30, by = g.H - 22, len = 100 * g.s;
    p.push(`<line x1="${bx}" y1="${by}" x2="${(bx + len).toFixed(1)}" y2="${by}" stroke="#33414f" stroke-width="3"/>`);
    p.push(`<text x="${bx + len / 2}" y="${by - 8}" text-anchor="middle" font-size="12" fill="#33414f">100 mm</text>`);
    // 图例
    const lx = g.W - 168, ly = 40;
    p.push(`<rect x="${lx - 10}" y="${ly - 18}" width="150" height="118" rx="9" fill="#ffffff" opacity="0.94" stroke="#ded8c6"/>`);
    p.push(`<line x1="${lx}" x2="${lx + 26}" y1="${ly}" y2="${ly}" stroke="${E.STRIP_TYPES.H.color}" stroke-width="4"/>`);
    p.push(`<text x="${lx + 32}" y="${ly + 4}" font-size="12" fill="#2c3a47">H 硬条</text>`);
    p.push(`<line x1="${lx}" x2="${lx + 26}" y1="${ly + 22}" y2="${ly + 22}" stroke="${E.STRIP_TYPES.D.color}" stroke-width="4"/>`);
    p.push(`<text x="${lx + 32}" y="${ly + 26}" font-size="12" fill="#2c3a47">D 阻尼条</text>`);
    p.push(`<line x1="${lx}" x2="${lx + 26}" y1="${ly + 44}" y2="${ly + 44}" stroke="#d63384" stroke-width="4"/>`);
    p.push(`<text x="${lx + 32}" y="${ly + 48}" font-size="12" fill="#2c3a47">选中回路</text>`);
    p.push(`<circle cx="${lx + 13}" cy="${ly + 68}" r="6" fill="#8a94a6"/><text x="${lx + 32}" y="${ly + 72}" font-size="12" fill="#2c3a47">节点套件 K0–K3</text>`);
    p.push(`<text x="${lx}" y="${ly + 94}" font-size="11" fill="#66727e">点击边/节点可编辑</text>`);
    p.push('</svg>');
    return p.join('');
  }
  function renderNetwork() {
    $('#network-svg').innerHTML = networkHTML();
  }

  /* ================= 节点面板 ================= */
  function renderNodePanel() {
    const el = $('#node-panel');
    const nid = state.selectedNode;
    if (nid == null) { el.innerHTML = '<span class="muted">点击板图上的节点（S/R 为固定硬件端）。</span>'; return; }
    const n = net.nodes[nid];
    if (nid === state.arr.source) { el.innerHTML = `<b>S 声源节点 N${nid}</b><div class="muted">坐标 (${n.xMm.toFixed(0)}, ${n.yMm.toFixed(0)}) mm；中心十辐交汇；模型中为理想压力源 P=1，硬件为 40mm 全频驱动+密闭后腔。</div>`; return; }
    const ri = state.arr.receivers.indexOf(nid);
    if (ri >= 0) { el.innerHTML = `<b>R${ri + 1} 接收端 N${nid}</b><div class="muted">坐标 (${n.xMm.toFixed(0)}, ${n.yMm.toFixed(0)}) mm；高阻压力测点 + Φ12 耦合腔，对应${ri === 0 ? '低段 B1' : '高段 B2'}。</div>`; return; }
    const cur = state.arr.kits[nid];
    let html = `<div><b>节点 N${nid}</b> <span class="muted">(${n.xMm.toFixed(0)}, ${n.yMm.toFixed(0)} mm)</span></div><div class="kit-row btn-row">`;
    for (const k of E.KIT_IDS) {
      const kit = E.NODE_KITS[k];
      html += `<button class="btn kit-btn ${cur === k ? 'active' : ''}" data-kit="${k}">
        <span class="kit-name" style="color:${kit.color}">${k} · ${kit.name.split(' ').slice(1).join(' ') || kit.name}</span>
        <span class="kit-desc">${kit.desc}</span></button>`;
    }
    html += '</div>';
    el.innerHTML = html;
    $$('[data-kit]', el).forEach(b => b.addEventListener('click', () => {
      state.arr.kits[nid] = b.dataset.kit;
      markCustom(); renderNodePanel(); renderNetwork(); scheduleLive(); renderLoopChart();
    }));
  }

  /* ================= 回路选择与归因 ================= */
  function buildLoopOptions() {
    const sel = $('#loop-select');
    let html = '<option value="">— 选择一条回路查看往返相位 —</option>';
    html += '<optgroup label="三角面初等回路（130 个砖面）">';
    net.faces.forEach(f => { html += `<option value="face:${f.id}">${f.id}（${f.boundaryEdges.length} 条图边）</option>`; });
    html += '</optgroup><optgroup label="基本回路基（130 个弦回路）">';
    net.cycles.forEach(c => { html += `<option value="cycle:${c.id}">${c.id}（${c.edges.length} 边，周长 ${c.Lmm.toFixed(0)} mm）</option>`; });
    html += '</optgroup>';
    sel.innerHTML = html;
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (!v) { state.loop = null; renderNetwork(); renderLoopInfo(); renderLoopChart(); return; }
      const [kind, id] = v.split(':');
      const lp = kind === 'face' ? net.faces.find(f => f.id === id) : net.cycles.find(c => c.id === id);
      state.loop = { id, edges: lp.boundaryEdges || lp.edges, label: id };
      renderNetwork(); renderLoopInfo(); renderLoopChart();
    });
  }
  function findLoopEdges(id) {
    const f = net.faces.find(x => x.id === id);
    if (f) return f.boundaryEdges;
    const c = net.cycles.find(x => x.id === id);
    return c ? c.edges : null;
  }
  function renderLoopQuick() {
    const q = $('#loop-quick');
    const chips = [];
    const ad = D.loopAnalysis.A3demo;
    if (ad) ad.ranked.slice(0, 4).forEach(r => chips.push({ id: r.loopId, txt: `${r.loopId}·A0谷点`, color: '#d63384' }));
    (D.loopAnalysis.A2 || []).slice(0, 2).forEach((a, i) => a.top.slice(0, 2).forEach(r => chips.push({ id: r.loopId, txt: `${r.loopId}·A2紧点`, color: '#c0392b' })));
    q.innerHTML = chips.map((c, i) => `<button class="chip" data-loop="${esc(c.id)}" style="border-color:${c.color};color:${c.color}">${esc(c.txt)}</button>`).join('');
    $$('[data-loop]', q).forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.loop, edges = findLoopEdges(id);
      if (!edges) return;
      state.loop = { id, edges, label: id };
      $('#loop-select').value = [...$('#loop-select').options].some(o => o.value.endsWith(':' + id)) ? [...$('#loop-select').options].find(o => o.value.endsWith(':' + id)).value : '';
      $$('.chip', q).forEach(x => x.classList.toggle('active', x === b));
      renderNetwork(); renderLoopInfo(); renderLoopChart();
      $('#network').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }));
  }
  function renderLoopInfo() {
    const el = $('#loop-info');
    if (!state.loop) { el.innerHTML = '<span class="muted">未选回路。可从下拉列表选择，或点上方归因榜中的回路。</span>'; return; }
    const rt = E.loopRoundTrip(net, state.arr, state.loop.edges, 1000);
    const nH = state.loop.edges.filter(e => state.arr.strips[e] === 0).length, nD = state.loop.edges.length - nH;
    const L = state.loop.edges.reduce((s, e) => s + net.edges[e].Lmm, 0);
    el.innerHTML = `<b>${esc(state.loop.label)}</b>：${state.loop.edges.length} 段条边、周长 ${L.toFixed(1)} mm；当前布置含 H×${nH} / D×${nD}。
      @1 kHz 往返因子 |G|=${rt.mag.toFixed(3)}（损耗 ${rt.lossDb.toFixed(2)} dB），相位 ${((rt.phaseDeg % 360) + 360) % 360 | 0}°。`;
  }
  function renderLoopChart() {
    const el = $('#loop-chart');
    if (!state.loop) { el.innerHTML = ''; return; }
    const fs = []; for (let f = 100; f <= 3000; f += 40) fs.push(f);
    const ph = [], ls = [];
    for (const f of fs) {
      const rt = E.loopRoundTrip(net, state.arr, state.loop.edges, f);
      ph.push([f, ((rt.phaseDeg % 360) + 360) % 360]);
      ls.push([f, -rt.lossDb]);
    }
    mountChart(el, {
      W: 420, H: 250, ml: 46, mr: 12, mt: 30, mb: 40,
      title: `${state.loop.label} 往返相位 mod360°`, xDomain: [100, 3000], yDomain: [0, 360],
      xTicks: [500, 1000, 1500, 2000, 2500, 3000], yTicks: [0, 90, 180, 270, 360], yFormat: v => v + '°',
      xLabel: 'Hz', hLines: [{ y: 180, color: '#b03a2e', dash: '6 4', label: '反相' }],
      series: [{ color: '#d63384', points: ph, width: 2.2 }],
    });
    const el2 = document.createElement('div'); el.appendChild(el2);
    mountChart(el2, {
      W: 420, H: 210, ml: 46, mr: 12, mt: 24, mb: 38,
      title: '往返衰减 (dB)', xDomain: [100, 3000], yDomain: [-12, 0],
      xTicks: [500, 1000, 1500, 2000, 2500, 3000], yTicks: [-12, -8, -4, 0],
      xLabel: 'Hz', series: [{ color: '#2f7f8c', points: ls, width: 2.2, fill: true, baseY: 0 }],
    });
  }
  function renderLoopRank() {
    const el = $('#loop-rank');
    const blocks = [];
    const ad = D.loopAnalysis.A3demo;
    if (ad) blocks.push({ title: `A0 最深谷 ${ad.dip.f} Hz @R${ad.dip.recv + 1}（${ad.dip.db.toFixed(1)} dB）`, ranked: ad.ranked, color: '#d63384' });
    (D.loopAnalysis.A2 || []).slice(0, 2).forEach(a => blocks.push({ title: `A2 紧点 ${a.f} Hz · ${a.tag}`, ranked: a.top, color: '#c0392b' }));
    el.innerHTML = blocks.map((b, bi) =>
      `<div class="rank-block"><div class="muted" style="margin:8px 0 4px;font-weight:700">${esc(b.title)}</div>` +
      b.ranked.slice(0, 8).map((r, i) => `<div class="rank-item ${i === 0 ? 'top' : ''}" data-loop="${esc(r.loopId)}">
        <span>${i + 1}. ${esc(r.loopId)}（${r.n} 边）${r.kind ? '·' + (r.kind === 'triangle-face' ? '三角面' : '回路基') : ''}</span>
        <span class="r-delta">Δ ${r.absDelta.toFixed(1)} dB</span></div>`).join('') + '</div>').join('');
    $$('.rank-item', el).forEach(it => it.addEventListener('click', () => {
      const id = it.dataset.loop, edges = findLoopEdges(id);
      if (!edges) return;
      state.loop = { id, edges, label: id };
      renderNetwork(); renderLoopInfo(); renderLoopChart();
      $('#network').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  /* ================= 响应图 ================= */
  const RESP_GRID = [];
  for (let f = 150; f <= 2900; f += 12) RESP_GRID.push(f);
  let liveTimer = null;
  function markCustom() { state.view = 'custom'; syncArrButtons(); }
  function syncArrButtons() {
    $$('#arr-buttons .btn,#resp-arr-buttons .btn').forEach(b => b.classList.toggle('active', b.dataset.arr === state.view));
  }
  function responseData() {
    if (state.view !== 'custom' && D.curves[state.view]) {
      const c = D.curves[state.view];
      return { freqs: c.freqs, d1: c.R1, d2: c.R2, spec: D.metrics[state.view] ? metricLike(D.metrics[state.view]) : null, stored: true };
    }
    if (state.live) return state.live;
    return null;
  }
  function metricLike(m) { return { ok: m.ok, margin: m.margin, R1: m.R1, R2: m.R2 }; }
  function renderResponse() {
    const el = $('#resp-chart');
    const data = responseData();
    if (!data) { el.innerHTML = '<p class="muted">求解中…</p>'; return; }
    // 裁剪到绘图域
    const pts = (arr) => data.freqs.map((f, i) => [f, arr[i]]).filter(q => q[0] >= 80 && q[0] <= 3200);
    const spec = D.spec;
    mountChart(el, {
      W: 1040, H: 580, ml: 78, mr: 150, mt: 52, mb: 62,
      xDomain: [80, 3200], yDomain: [-55, 26],
      xTicks: [100, 200, 400, 600, 800, 1200, 1600, 2000, 2400, 2800, 3200],
      yTicks: [-50, -40, -30, -20, -10, 0, 10, 20],
      xLabel: '频率 (Hz)', yLabel: '20log₁₀|P_R/P_S| (dB)',
      bands: [
        { x0: 200, x1: 760, color: '#e9b949', opacity: 0.2, label: 'B1 低段 200–760' },
        { x0: 1150, x1: 2700, color: '#3a929d', opacity: 0.16, label: 'B2 高段 1150–2700' },
      ],
      hLines: [
        { y: spec.passMinDb, color: '#1f7a4d', dash: '8 5', label: `通带最差限 ${spec.passMinDb}` },
        { y: spec.meanMinDb, color: '#5aa469', dash: '3 4', label: `均值限 ${spec.meanMinDb}` },
        { y: spec.xtMaxDb, color: '#b03a2e', dash: '8 5', label: `串音限 ${spec.xtMaxDb}` },
      ],
      series: [
        { name: 'R1（低段口）', color: R_COLOR[0], points: pts(data.d1), width: 2.7 },
        { name: 'R2（高段口）', color: R_COLOR[1], points: pts(data.d2), width: 2.7 },
      ],
      legend: [{ name: 'R1 低段接收', color: R_COLOR[0] }, { name: 'R2 高段接收', color: R_COLOR[1] }],
      interactive: true,
    }, (f) => {
      const cur = $('#resp-cursor');
      if (f == null) { cur.textContent = ''; return; }
      // 最近点
      let k = 0, bd = Infinity;
      for (let i = 0; i < data.freqs.length; i++) { const d = Math.abs(data.freqs[i] - f); if (d < bd) { bd = d; k = i; } }
      cur.innerHTML = `f≈${data.freqs[k].toFixed(0)} Hz　<b style="color:${R_COLOR[0]}">R1 ${data.d1[k].toFixed(1)} dB</b>　<b style="color:${R_COLOR[1]}">R2 ${data.d2[k].toFixed(1)} dB</b>`;
    });
    renderBadges(data);
  }
  function renderBadges(data) {
    const el = $('#resp-badges');
    let html = '';
    if (data.spec) {
      const s = data.spec;
      html += `<span class="badge ${s.ok ? 'ok' : 'no'}">${state.view === 'custom' ? '自定义' : state.view}：${s.ok ? '满足全部通带/串音限制' : '未完全满足'}</span>`;
      html += `<span class="badge info">最小裕量 ${(s.margin || 0).toFixed(1)} dB</span>`;
      if (s.R1 && s.R2) html += `<span class="badge info">R1 B1 最差 ${s.R1.band.minDb.toFixed(1)} / 串音峰 ${s.R1.xt.maxDb.toFixed(1)}</span><span class="badge info">R2 B2 最差 ${s.R2.band.minDb.toFixed(1)} / 串音峰 ${s.R2.xt.maxDb.toFixed(1)}</span>`;
    } else html = '<span class="badge info">实时求解中…</span>';
    el.innerHTML = html;
  }
  function scheduleLive() {
    clearTimeout(liveTimer);
    $('#resp-badges').innerHTML = '<span class="badge info">实时求解中…</span>';
    liveTimer = setTimeout(() => {
      const res = E.solveTransfer(net, state.arr, RESP_GRID);
      const sp = E.evaluateSpec(res, D.spec);
      state.live = {
        freqs: RESP_GRID,
        d1: Array.from(res.H1re, (_, k) => +db(Math.hypot(res.H1re[k], res.H1im[k])).toFixed(2)),
        d2: Array.from(res.H2re, (_, k) => +db(Math.hypot(res.H2re[k], res.H2im[k])).toFixed(2)),
        spec: sp,
      };
      renderResponse();
    }, 120);
  }
  function buildArrButtons() {
    const wrap1 = $('#arr-buttons'), wrap2 = $('#resp-arr-buttons');
    const defs = [
      ['A0', 'A0 全硬条基准'], ['A1', 'A1 几何启发式'], ['A2', 'A2 优化布置 ★'], ['A3', 'A3 抵消演示'], ['custom', '自定义（当前编辑）'],
    ];
    for (const [key, label] of defs) {
      if ((key === 'A3' && !D.designs.A3) || (key !== 'custom' && !D.designs[key] && key !== 'custom')) continue;
      for (const wrap of [wrap1, wrap2]) {
        const b = document.createElement('button');
        b.className = `btn arr-${key}`; b.dataset.arr = key; b.textContent = label;
        b.addEventListener('click', () => {
          if (key === 'custom') { if (!state.live) scheduleLive(); state.view = 'custom'; }
          else { state.arr = loadArr(key); state.view = key; state.live = null; }
          syncArrButtons(); renderNetwork(); renderNodePanel(); renderLoopInfo(); renderLoopChart(); renderResponse();
        });
        wrap.appendChild(b);
      }
    }
    syncArrButtons();
  }

  function renderRoutes() {
    const el = $('#routes-table');
    if (!el || !D.routes) { if (el) el.innerHTML = ''; return; }
    const rows = Object.entries(D.routes).map(([name, r]) =>
      `<tr><td><b>${name}</b> → N${r.receiverNode}</td><td>${r.minHops} 跳</td><td>${r.shortestLengthMm} mm</td>
      <td>H×${r.stripMixOnShortest.H} / D×${r.stripMixOnShortest.D}</td><td><span class="badge ok">连通</span></td></tr>`).join('');
    el.innerHTML = `<table class="data"><thead><tr><th>路线</th><th>最少边数</th><th>最短几何长度</th><th>最短路上条型</th><th>状态</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="hint">两条路线在拓扑上均连通；实际接收是全网多路径（含环路返回）叠加的结果，见响应与回路章节。</p>`;
  }

  /* ================= 总览表 / KPI / 链接 ================= */
  function renderOverview() {
    $('#spec-pass').textContent = D.spec.passMinDb;
    $('#spec-mean').textContent = D.spec.meanMinDb;
    $('#spec-xt').textContent = D.spec.xtMaxDb;
    const a2 = D.metrics.A2;
    const mc = D.uncertainty;
    const sw = D.sweep;
    const cards = [
      { label: '选定接收端位置', value: `R1=N${D.chosenPair.r1}`, sub: `R2=N${D.chosenPair.r2}（外环 ${D.chosenPair.outerIndex.join('/')}，隔 ${D.chosenPair.sepDeg}°）；S=N${D.source} 中心`, cls: 'info' },
      { label: 'A2 规格判定（1Hz 密网格）', value: a2 && a2.ok ? '全部满足' : '部分满足', sub: `最小裕量 ${a2 ? a2.margin.toFixed(1) : '—'} dB；违例量 ${a2 ? a2.deficit.toFixed(1) : '—'}`, cls: a2 && a2.ok ? 'good' : 'warn' },
      { label: '材料误差良率（240 次 MC）', value: (mc.yield * 100).toFixed(0) + '%', sub: `通带 R1 ${(mc.criterionYield.pass1 * 100) | 0}% / R2 ${(mc.criterionYield.pass2 * 100) | 0}%；串音 ${(mc.criterionYield.xt1 * 100) | 0}% / ${(mc.criterionYield.xt2 * 100) | 0}%`, cls: mc.yield >= 0.7 ? 'good' : 'warn' },
      { label: '扫频复核误差（独立频点）', value: `R1 ${sw.errorR1.rms} / R2 ${sw.errorR2.rms} dB`, sub: `RMS；最大偏差 R1 ${sw.errorR1.maxAbs} / R2 ${sw.errorR2.maxAbs} dB`, cls: 'good' },
      { label: '可拼装规模', value: `${net.stats.edges} 条 / ${net.stats.nodes} 节点`, sub: `H×${D.fab ? D.fab.stripCounts.H : '—'} + D×${D.fab ? D.fab.stripCounts.D : '—'}；板径约 ${net.stats.boardDiameterMm.toFixed(0)} mm`, cls: 'info' },
    ];
    $('#summary-cards').innerHTML = cards.map(c =>
      `<div class="kpi ${c.cls}"><div class="k-label">${esc(c.label)}</div><div class="k-value">${esc(c.value)}</div><div class="k-sub">${esc(c.sub)}</div></div>`).join('');

    const keys = ['A0', 'A1', 'A2', 'A3'].filter(k => D.metrics[k]);
    let html = '<table class="data"><thead><tr><th>布置</th><th>R1·B1 最差/均值</th><th>R2·B2 最差/均值</th><th>R1 对 B2 串音峰</th><th>R2 对 B1 串音峰</th><th>最小裕量</th><th>判定</th></tr></thead><tbody>';
    const name = { A0: 'A0 全硬条基准', A1: 'A1 几何启发式', A2: 'A2 优化布置', A3: 'A3 抵消演示' };
    for (const k of keys) {
      const m = D.metrics[k];
      html += `<tr><td><b style="color:${ARR_COLOR[k]}">${name[k]}</b></td>
        <td>${m.R1.band.minDb.toFixed(1)} / ${m.R1.band.meanDb.toFixed(1)}</td>
        <td>${m.R2.band.minDb.toFixed(1)} / ${m.R2.band.meanDb.toFixed(1)}</td>
        <td style="color:${m.R1.xt.maxDb > D.spec.xtMaxDb ? '#c0392b' : '#1f7a4d'}">${m.R1.xt.maxDb.toFixed(1)} @${m.R1.xt.maxFreq}</td>
        <td style="color:${m.R2.xt.maxDb > D.spec.xtMaxDb ? '#c0392b' : '#1f7a4d'}">${m.R2.xt.maxDb.toFixed(1)} @${m.R2.xt.maxFreq}</td>
        <td><b>${m.margin.toFixed(1)}</b></td>
        <td><span class="badge ${m.ok ? 'ok' : 'no'}">${m.ok ? '满足' : '不满足'}</span></td></tr>`;
    }
    html += '</tbody></table>';
    $('#metrics-table').innerHTML = html;

    const figs = [
      ['fig-response-R1.svg', 'R1 响应曲线'], ['fig-response-R2.svg', 'R2 响应曲线'], ['fig-margins.svg', '裕量对比'],
      ['fig-loop-ranking-A0.svg', 'A0 主导回路排名'], ['fig-loop-roundtrip-A0.svg', 'A0 回路往返相位'],
      ['fig-loop-ranking-A2.svg', 'A2 剩余回路排名'], ['fig-loop-roundtrip-A2.svg', 'A2 回路往返相位'],
      ['fig-uncertainty.svg', '材料误差带'], ['fig-sweep-verify.svg', '扫频复核'],
      ['fig-board-A2.svg', 'A2 板图与主导回路'], ['fig-board-A0-cancel.svg', 'A0 抵消回路板图'],
    ];
    $('#figure-links').innerHTML = figs.map(([f, t]) => `<a href="../out/figures/${f}" target="_blank" rel="noopener">${t} ↗</a>`).join('');
    $('#gen-time').textContent = D.generatedAt.replace('T', ' ').slice(0, 19);
  }

  /* ================= 扫频 / 不确定性 ================= */
  function renderSweep() {
    const sw = D.sweep;
    $('#sweep-stats').innerHTML = `
      <span class="stat-pill">R1 反卷积误差 RMS <b style="color:${R_COLOR[0]}">${sw.errorR1.rms} dB</b> / 最大 ${sw.errorR1.maxAbs}</span>
      <span class="stat-pill">R2 RMS <b style="color:${R_COLOR[1]}">${sw.errorR2.rms} dB</b> / 最大 ${sw.errorR2.maxAbs}</span>
      <span class="stat-pill">核对频点 <b>${sw.checkCount}</b> 个独立对数点（90–3500 Hz）</span>
      <span class="stat-pill">扫频 <b>80–3600 Hz / 6 s</b>，未参与设计</span>`;
    const cf = sw.curveMeas.freqs;
    const cA2 = D.curves.A2;
    const eng = port => cf.map(f => {
      let k = Math.round((f - cA2.freqs[0]) / 2); k = Math.max(0, Math.min(cA2.freqs.length - 1, k));
      return [f, cA2[port][k]];
    });
    mountChart($('#sweep-chart'), {
      W: 1040, H: 560, ml: 78, mr: 40, mt: 50, mb: 60,
      xDomain: [100, 3600], yDomain: [-45, 15],
      xTicks: [100, 200, 500, 1000, 1500, 2000, 2500, 3000, 3600],
      yTicks: [-40, -30, -20, -10, 0, 10],
      xLabel: '频率 (Hz)', yLabel: 'dB',
      bands: [{ x0: 200, x1: 760, color: '#e9b949', opacity: 0.16 }, { x0: 1150, x1: 2700, color: '#3a929d', opacity: 0.14 }],
      hLines: [{ y: D.spec.passMinDb, color: '#1f7a4d', dash: '8 5' }, { y: D.spec.xtMaxDb, color: '#b03a2e', dash: '8 5' }],
      series: [
        { name: '引擎 R1', color: R_COLOR[0], points: eng('R1'), width: 2.6 },
        { name: '扫频 R1', color: R_COLOR[0], points: cf.map((f, i) => [f, sw.curveMeas.R1[i]]), width: 1.8, dash: '7 5' },
        { name: '引擎 R2', color: R_COLOR[1], points: eng('R2'), width: 2.6 },
        { name: '扫频 R2', color: R_COLOR[1], points: cf.map((f, i) => [f, sw.curveMeas.R2[i]]), width: 1.8, dash: '7 5' },
      ],
      legend: [{ name: 'R1 引擎/实测', color: R_COLOR[0] }, { name: 'R2 引擎/实测', color: R_COLOR[1] }, { name: '虚线=反卷积', color: '#777', dash: '7 5' }],
    });
    let rows = '<table class="data"><thead><tr><th>f Hz</th><th>引擎 R1</th><th>实测 R1</th><th>误差</th><th>引擎 R2</th><th>实测 R2</th><th>误差</th></tr></thead><tbody>';
    for (const c of sw.checks) rows += `<tr><td>${c.f}</td><td>${c.engineR1}</td><td>${c.measuredR1}</td><td style="color:${Math.abs(c.errR1) > 3 ? '#c0392b' : '#1f7a4d'}">${c.errR1}</td><td>${c.engineR2}</td><td>${c.measuredR2}</td><td style="color:${Math.abs(c.errR2) > 3 ? '#c0392b' : '#1f7a4d'}">${c.errR2}</td></tr>`;
    $('#sweep-table').innerHTML = rows + '</tbody></table>';
  }
  function renderUncertainty() {
    const U = D.uncertainty;
    $('#unc-stats').innerHTML = `
      <span class="stat-pill">蒙特卡洛 <b>${U.M}</b> 次（种子 ${U.seed}）</span>
      <span class="stat-pill">全规格良率 <b style="color:${U.yield >= 0.7 ? '#1f7a4d' : '#c9822e'}">${(U.yield * 100).toFixed(0)}%</b></span>
      <span class="stat-pill">R1 通带良率 ${(U.criterionYield.pass1 * 100) | 0}%</span>
      <span class="stat-pill">R2 通带良率 ${(U.criterionYield.pass2 * 100) | 0}%</span>
      <span class="stat-pill">R1 串音良率 ${(U.criterionYield.xt1 * 100) | 0}%</span>
      <span class="stat-pill">R2 串音良率 ${(U.criterionYield.xt2 * 100) | 0}%</span>`;
    const f = U.freqs;
    const band = p => ({ upper: f.map((x, i) => [x, U[p][i].hi]), lower: f.map((x, i) => [x, U[p][i].lo]) });
    mountChart($('#unc-chart'), {
      W: 1040, H: 560, ml: 78, mr: 40, mt: 50, mb: 60,
      xDomain: [100, 3200], yDomain: [-45, 15],
      xTicks: [200, 500, 760, 1150, 1600, 2000, 2400, 2700, 3200],
      yTicks: [-40, -30, -20, -10, 0, 10],
      xLabel: '频率 (Hz)', yLabel: 'dB',
      bands: [{ x0: 200, x1: 760, color: '#e9b949', opacity: 0.16 }, { x0: 1150, x1: 2700, color: '#3a929d', opacity: 0.14 }],
      hLines: [{ y: D.spec.passMinDb, color: '#1f7a4d', dash: '8 5' }, { y: D.spec.xtMaxDb, color: '#b03a2e', dash: '8 5' }],
      areaBands: [
        { color: R_COLOR[0], opacity: 0.15, upper: band('R1').upper, lower: band('R1').lower },
        { color: R_COLOR[1], opacity: 0.15, upper: band('R2').upper, lower: band('R2').lower },
      ],
      series: [
        { name: 'R1 中位', color: R_COLOR[0], points: f.map((x, i) => [x, U.R1[i].med]), width: 2.5 },
        { name: 'R2 中位', color: R_COLOR[1], points: f.map((x, i) => [x, U.R2[i].med]), width: 2.5 },
      ],
      legend: [{ name: 'R1 中位+5/95带', color: R_COLOR[0] }, { name: 'R2 中位+5/95带', color: R_COLOR[1] }],
    });
  }

  /* ================= 音频 / 交付 ================= */
  function renderAudio() {
    const groups = [
      ['source', '源信号与混合'], ['A0', 'A0 全硬条基准（问题布置）'], ['A1', 'A1 几何启发式'],
      ['A2', 'A2 优化布置（推荐）'], ['stems', 'A2 分茎：逐段到达每个接收端'], ['A3', 'A3 回路抵消演示'], ['sweep', '扫频复核'],
    ];
    const el = $('#audio-groups');
    el.innerHTML = groups.map(([g, title]) => {
      const items = D.audioFiles.filter(f => f.group === g);
      if (!items.length) return '';
      return `<div class="audio-group"><h4>${title}</h4>` + items.map(f =>
        `<div class="audio-item"><label>${esc(f.title)}</label><audio controls preload="none" src="../out/audio/${encodeURIComponent(f.file)}"></audio></div>`).join('') + '</div>';
    }).join('');
  }
  function renderBuild() {
    const el = $('#build-content');
    const fab = D.fab;
    let summary = '';
    if (fab) {
      summary = `<div class="stats-row">
        <span class="stat-pill">H 硬条 <b>${fab.stripCounts.H}</b> 段 / ${fab.stripTotalM.H} m（${fab.stockBars.H} 根 500mm 料棒）</span>
        <span class="stat-pill">D 阻尼条 <b>${fab.stripCounts.D}</b> 段 / ${fab.stripTotalM.D} m（${fab.stockBars.D} 根）</span>
        <span class="stat-pill">节点块 <b>${net.nodes.length}</b>（K0×${fab.kitCounts.K0} K1×${fab.kitCounts.K1} K2×${fab.kitCounts.K2} K3×${fab.kitCounts.K3} + 声源/2 接收）</span>
        <span class="stat-pill">MC 良率 <b>${(fab.uncertaintyYield * 100).toFixed(0)}%</b></span></div>`;
    }
    const links = [
      ['../fabrication/assembly-guide.md', '📘 装配、校准与验收指南（先读）'],
      ['../fabrication/strips-cut-list.csv', '✂️ 205 条段切割清单（编号/坐标/长度/类型）'],
      ['../fabrication/strip-BOM.csv', '📦 两种导声条 BOM'],
      ['../fabrication/stock-cutting-plan.csv', '📏 500mm 料棒套料方案'],
      ['../fabrication/stock-bars-summary.csv', '📏 料棒需求汇总'],
      ['../fabrication/nodes-cut-list.csv', '🔩 76 节点清单（坐标/套件/邻接条）'],
      ['../fabrication/node-BOM.csv', '🔩 节点套件 BOM'],
      ['../fabrication/parts-BOM.csv', '🛒 总采购/制作清单'],
      ['../fabrication/board-layout.svg', '🗺 拼装与钻孔模板（带全部节点编号，1:1 打印核对）'],
      ['../out/data/designs.json', '🧮 布置搜索结果（全部变量）'],
      ['../out/data/results.json', '📊 响应/回路/不确定性完整数据'],
      ['../out/data/sweep-verify.json', '🎚 扫频反卷积复核数据'],
    ];
    el.innerHTML = `${summary}
      <div class="deliver-grid">${links.map(([href, t]) => `<div class="deliver"><h4><a href="${href}" ${href.endsWith('.svg') || href.endsWith('.md') ? 'target="_blank" rel="noopener"' : ''}>${t}</a></h4></div>`).join('')}</div>
      <h3>复现管线</h3>
      <p class="note"><code>node tools/extract-network.cjs</code> → <code>design-search.cjs</code> → <code>solve-final.cjs</code> → <code>render-audio.cjs</code> → <code>make-figures.cjs</code> → <code>make-fabrication.cjs</code> → <code>build-report.cjs</code>；
      或 <code>node tools/run-all.cjs</code> 一键执行；本地试听服务 <code>node tools/serve.cjs</code>（http://127.0.0.1:8090/report/）。</p>
      <h3>物理实现要点</h3>
      <ul class="note" style="line-height:1.9">
        <li>比例尺 200 mm/几何单位：板径约 ${net.stats.boardDiameterMm.toFixed(0)} mm；条段切割长度 21.9–76.4 mm（φ 幂次三档），内径 Φ12 / 外径 Φ16。</li>
        <li>节点块按 <code>nodes-cut-list.csv</code> 坐标定位，端口方向对齐五个方向族（18°+36°k）；所有非设计接缝必须密封，漏声等价于节点导纳变化。</li>
        <li>声源固定于中心 N${D.source}；R1=N${D.chosenPair.r1}（低段口）、R2=N${D.chosenPair.r2}（高段口）。</li>
        <li>实物验收：播放未参与设计的 6 s 对数扫频并录音反卷积，与 <code>fig-sweep-verify.svg</code> 预测比较；偏差落在蒙特卡洛 5–95% 带（约 ±3–6 dB 叠加装配误差）即合格。</li>
      </ul>`;
  }

  /* ================= 事件委托 ================= */
  $('#network-svg').addEventListener('click', ev => {
    const edgeEl = ev.target.closest ? ev.target.closest('[data-edge]') : null;
    const nodeEl = ev.target.closest ? ev.target.closest('[data-node]') : null;
    if (edgeEl) {
      const eid = +edgeEl.dataset.edge;
      state.arr.strips[eid] = state.arr.strips[eid] === 1 ? 0 : 1;
      markCustom(); renderNetwork(); scheduleLive(); renderLoopChart();
      return;
    }
    if (nodeEl) { state.selectedNode = +nodeEl.dataset.node; renderNetwork(); renderNodePanel(); }
  });

  /* ================= 启动 ================= */
  function init() {
    if (!D || !E) { document.body.insertAdjacentHTML('afterbegin', '<p style="color:red;padding:20px">数据或引擎未加载：请通过 build-report 生成 report-data.js 并确认 acoustic-engine.js 存在。</p>'); return; }
    renderOverview();
    renderRoutes();
    buildArrButtons();
    buildLoopOptions();
    renderLoopQuick();
    renderLoopRank();
    renderNetwork();
    renderNodePanel();
    renderLoopInfo();
    renderResponse();
    renderSweep();
    renderUncertainty();
    renderAudio();
    renderBuild();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
