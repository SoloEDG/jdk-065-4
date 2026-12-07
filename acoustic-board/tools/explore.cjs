/* 探索：极端/手构布置的带内指标，理解条型与节点套件的控制能力 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');

const root = path.resolve(__dirname, '..');
const net = JSON.parse(fs.readFileSync(path.join(root, 'out/data/network-g3.json'), 'utf8'));
const R1 = net.outerIds[0], R2 = net.outerIds[3];

const freqs = [];
for (let f = 80; f <= 3200; f += 10) freqs.push(f);

function metrics(arr, label) {
  const res = E.solveTransfer(net, arr, freqs);
  const d1 = res.freqs.map((_, k) => E.db(Math.hypot(res.H1re[k], res.H1im[k])));
  const d2 = res.freqs.map((_, k) => E.db(Math.hypot(res.H2re[k], res.H2im[k])));
  const band = (dbi, lo, hi) => {
    const vs = [];
    res.freqs.forEach((f, k) => { if (f >= lo && f <= hi) vs.push({ f, v: dbi[k] }); });
    const mn = vs.reduce((a, b) => (b.v < a.v ? b : a));
    const mx = vs.reduce((a, b) => (b.v > a.v ? b : a));
    const mean = vs.reduce((s, x) => s + x.v, 0) / vs.length;
    return { mn, mx, mean };
  };
  const m1b1 = band(d1, 200, 760), m2b2 = band(d2, 1150, 2700);
  const x1b2 = band(d1, 1150, 2700), x2b1 = band(d2, 200, 760);
  console.log(`\n${label}  (D条=${arr.strips.filter(v=>v===1).length}, 非K0节点=${arr.kits.filter(k=>k!=='K0').length})`);
  console.log(` R1: B1 pass min/mean/max = ${m1b1.mn.v.toFixed(1)}@${m1b1.mn.f}  ${m1b1.mean.toFixed(1)}  ${m1b1.mx.v.toFixed(1)}@${m1b1.mx.f}`);
  console.log(` R1: B2 xt  max = ${x1b2.mx.v.toFixed(1)}@${x1b2.mx.f}  (mean ${x1b2.mean.toFixed(1)})`);
  console.log(` R2: B2 pass min/mean/max = ${m2b2.mn.v.toFixed(1)}@${m2b2.mn.f}  ${m2b2.mean.toFixed(1)}  ${m2b2.mx.v.toFixed(1)}@${m2b2.mx.f}`);
  console.log(` R2: B1 xt  max = ${x2b1.mx.v.toFixed(1)}@${x2b1.mx.f}  (mean ${x2b1.mean.toFixed(1)})`);
  // 各带最大峰 top3
  const tops = (dbi, lo, hi, p) => res.freqs.map((f, k) => ({ f, v: dbi[k], p })).filter(x => x.f >= lo && x.f <= hi).sort((a, b) => b.v - a.v).slice(0, 3);
  console.log('  peaks R1/B2:', tops(d1, 1150, 2700, 1).map(x => `${x.f}Hz/${x.v.toFixed(0)}`).join(' '));
  console.log('  peaks R2/B1:', tops(d2, 200, 760, 2).map(x => `${x.f}Hz/${x.v.toFixed(0)}`).join(' '));
  return { res, d1, d2 };
}

const mk = (label, stripMode, kitMode) => {
  const arr = A.baseline(net, R1, R2);
  if (stripMode === 'allD') arr.strips.fill(1);
  if (stripMode === 'mix50') { const rng = E.mulberry32(7); arr.strips = arr.strips.map(() => rng() < 0.5 ? 1 : 0); }
  if (kitMode === 'allK1') arr.kits = arr.kits.map((k, n) => (n === arr.source || arr.receivers.includes(n)) ? 'K0' : 'K1');
  if (kitMode === 'allK2') arr.kits = arr.kits.map((k, n) => (n === arr.source || arr.receivers.includes(n)) ? 'K0' : 'K2');
  if (kitMode === 'allK3') arr.kits = arr.kits.map((k, n) => (n === arr.source || arr.receivers.includes(n)) ? 'K0' : 'K3');
  if (kitMode === 'mixK2K3') arr.kits = arr.kits.map((k, n, i) => (n === arr.source || arr.receivers.includes(n)) ? 'K0' : (i % 2 ? 'K2' : 'K3'));
  arr.label = label;
  metrics(arr, label);
};

mk('E0 A0 all-H K0', 'allH', 'allK0');
mk('E1 all-D K0', 'allD', 'allK0');
mk('E2 all-H all-K2', 'allH', 'allK2');
mk('E3 all-D all-K2', 'allD', 'allK2');
mk('E4 all-H all-K1', 'allH', 'allK1');
mk('E5 all-H all-K3', 'allH', 'allK3');
mk('E6 random50D all-K2K3', 'mix50', 'mixK2K3');
