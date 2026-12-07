/* 引擎冒烟测试：基准布置在若干接收端对下的响应与耗时 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');

const root = path.resolve(__dirname, '..');
const net = JSON.parse(fs.readFileSync(path.join(root, 'out/data/network-g3.json'), 'utf8'));
console.log('net', net.nodes.length, 'nodes', net.edges.length, 'edges', net.cycles.length, 'cycles; center', net.centerId, 'outer', net.outerIds);

const freqs = [];
for (let f = 80; f <= 3200; f += 25) freqs.push(f);

function report(label, arr) {
  const t0 = Date.now();
  const res = E.solveTransfer(net, arr, freqs);
  const ms = Date.now() - t0;
  const spec = E.evaluateSpec(res);
  const db1 = res.freqs.map((_, k) => E.db(Math.hypot(res.H1re[k], res.H1im[k])));
  const db2 = res.freqs.map((_, k) => E.db(Math.hypot(res.H2re[k], res.H2im[k])));
  const minAt = (dbi, lo, hi) => {
    let mn = 99, fmn = 0;
    res.freqs.forEach((f, k) => { if (f >= lo && f <= hi && dbi[k] < mn) { mn = dbi[k]; fmn = f; } });
    return `${mn.toFixed(1)}dB@${fmn}Hz`;
  };
  console.log(`\n[${label}] solve ${freqs.length} freqs in ${ms}ms (${(ms / freqs.length).toFixed(2)}ms/f)`);
  console.log('  R1 B1 min/mean:', minAt(db1, 200, 760), spec.R1.band.meanDb.toFixed(1), '| R1 B2 xt max:', spec.R1.xt.maxDb.toFixed(1), '@', spec.R1.xt.minFreq, '? maxFreq check');
  console.log('  R2 B2 min/mean:', minAt(db2, 1150, 2700), spec.R2.band.meanDb.toFixed(1), '| R2 B1 xt max:', spec.R2.xt.maxDb.toFixed(1));
  console.log('  spec ok:', spec.ok, 'deficit', spec.deficit.toFixed(2), 'margin', spec.margin.toFixed(2));
  // 最深的几个谷
  const dips = db1.map((v, k) => ({ f: res.freqs[k], v })).concat(db2.map((v, k) => ({ f: res.freqs[k], v, p: 2 })))
    .sort((a, b) => a.v - b.v).slice(0, 8);
  console.log('  deepest points:', dips.map(d => `R${d.p || 1} ${d.f}Hz=${d.v.toFixed(0)}`).join('  '));
  return { res, spec };
}

for (const [i, j] of [[0, 2], [0, 3], [0, 5], [1, 6]]) {
  const r1 = net.outerIds[i], r2 = net.outerIds[j];
  const arr = A.baseline(net, r1, r2);
  report(`A0 pair outer[${i}]=${r1} outer[${j}]=${r2} (sep ${Math.round(Math.abs(j - i) * 36)}°)`, arr);
}
{
  const r1 = net.outerIds[0], r2 = net.outerIds[3];
  report('A1 heuristic pair 0/3', A.heuristic(net, r1, r2));
}
