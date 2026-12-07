#!/usr/bin/env node
/*
 * render-audio.cjs — 实际合成试听材料 + 未参与设计的对数扫频复核
 * 输出 out/audio/*.wav 与 out/data/sweep-verify.json、audio-manifest.json
 *
 * 说明：频响 H 来自 acoustic-engine 的复解（0..6000Hz，1Hz 网格），
 * 经 FFT 频域插值滤波；每个布置的两个接收端使用同一试听增益
 * （按该布置两路上的峰值归一到 -0.7dBFS），因此布置内 R1/R2 的
 * 相对电平与串音关系保持模型值；布置间绝对电平不可直接比较。
 */
const fs = require('fs');
const path = require('path');
const E = require('../src/acoustic-engine.js');
const A = require('../src/arrangements.js');
const D = require('../src/dsp.js');

const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'out', 'data');
const audioDir = path.join(root, 'out', 'audio');
fs.mkdirSync(audioDir, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const SR = 48000;
const designs = JSON.parse(fs.readFileSync(path.join(dataDir, 'designs.json'), 'utf8'));
const net = JSON.parse(fs.readFileSync(path.join(dataDir, 'network-g3.json'), 'utf8'));
const manifest = { sr: SR, files: [], note: 'per-arrangement common listening gain; see render-audio.cjs header' };
function writeWav(name, samples, sr = SR) {
  const info = D.writeWav(path.join(audioDir, name), samples, sr);
  manifest.files.push({ name, seconds: +info.seconds.toFixed(3), bytes: info.bytes });
  log(`  wav ${name} ${info.seconds.toFixed(2)}s ${(info.bytes / 1024).toFixed(0)}KB`);
}
function peak(x) { let p = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > p) p = v; } return p; }

/* ---------- 1) 两段音段与源混合 ---------- */
log('合成两段音段 ...');
const seg1 = D.renderSegment1(SR);
const seg2 = D.renderSegment2(SR);
writeWav('seg1-low-220-440Hz.wav', D.normalize(seg1, 0.97));
writeWav('seg2-high-1175-2349Hz.wav', D.normalize(seg2, 0.97));
const sourceMix = D.mix(seg1, seg2);
writeWav('source-mix.wav', D.normalize(sourceMix, 0.97));

/* ---------- 2) 各布置复响应网格 ---------- */
const af = [];
for (let f = 1; f <= 6000; f += 1) af.push(f);
const Hgrids = {};
for (const key of ['A0', 'A1', 'A2', 'A3']) {
  const d = designs.designs[key];
  if (!d) continue;
  const arr = A.deserialize(net, d.arr);
  log(`求解 ${key} 音频复响应网格 (${af.length} 频点) ...`);
  const res = E.solveTransfer(net, arr, af);
  Hgrids[key] = {
    arr,
    R1: { freqs: af, Hre: res.H1re, Him: res.H1im },
    R2: { freqs: af, Hre: res.H2re, Him: res.H2im },
  };
}

/* ---------- 3) 布置 × 接收端 混音渲染 ---------- */
for (const key of ['A0', 'A1', 'A2', 'A3']) {
  const Hg = Hgrids[key];
  if (!Hg) continue;
  log(`渲染 ${key} ...`);
  const y1 = D.filterWithH(sourceMix, SR, Hg.R1);
  const y2 = D.filterWithH(sourceMix, SR, Hg.R2);
  const g = 0.92 / Math.max(peak(y1), peak(y2), 1e-6);
  manifest[key] = { listeningGain: +g.toFixed(4), rawPeakR1: +peak(y1).toFixed(3), rawPeakR2: +peak(y2).toFixed(3) };
  writeWav(`R1-${key}.wav`, D.gain(y1, g));
  writeWav(`R2-${key}.wav`, D.gain(y2, g));
  // A2 分音段茎叶，便于直接听路由/串音
  if (key === 'A2') {
    const s1R1 = D.filterWithH(seg1, SR, Hg.R1);
    const s2R1 = D.filterWithH(seg2, SR, Hg.R1);
    const s1R2 = D.filterWithH(seg1, SR, Hg.R2);
    const s2R2 = D.filterWithH(seg2, SR, Hg.R2);
    writeWav(`A2-R1-stem-seg1-low.wav`, D.gain(s1R1, g));
    writeWav(`A2-R1-stem-seg2-high-crosstalk.wav`, D.gain(s2R1, g));
    writeWav(`A2-R2-stem-seg1-low-crosstalk.wav`, D.gain(s1R2, g));
    writeWav(`A2-R2-stem-seg2-high.wav`, D.gain(s2R2, g));
  }
}

/* ---------- 4) 未参与设计的对数扫频 + A2 复核 ---------- */
log('生成对数扫频并经 A2 渲染 ...');
const sweep = D.logSweep(SR, 6.0, 80, 3600);
writeWav('sweep-log-80-3600.wav', sweep); // 峰值≈1，端点已淡变
const HgA2 = Hgrids.A2;
const sw1 = D.filterWithH(sweep, SR, HgA2.R1);
const sw2 = D.filterWithH(sweep, SR, HgA2.R2);
// 模拟麦克风/ADC 低底噪（均匀噪声 ~ -75dBFS 量级）
const nz = D.noise(sw1.length, 20261207);
const nscale = 3.0e-4;
const sw1n = D.mix(sw1, D.gain(nz, nscale));
const sw2n = D.mix(sw2, D.gain(D.noise(sw2.length, 777), nscale));
const gsw = 0.95 / Math.max(peak(sw1n), peak(sw2n), 1e-6);
writeWav('sweep-R1-A2.wav', D.gain(sw1n, gsw));
writeWav('sweep-R2-A2.wav', D.gain(sw2n, gsw));

/* ---------- 5) 从交付 WAV 反卷积并与独立频点引擎解对比 ---------- */
log('从交付扫频 WAV 反卷积复核 ...');
const inWav = D.readWav(path.join(audioDir, 'sweep-log-80-3600.wav'));
const out1 = D.readWav(path.join(audioDir, 'sweep-R1-A2.wav'));
const out2 = D.readWav(path.join(audioDir, 'sweep-R2-A2.wav'));
const meas1 = D.deconvolveSweep(inWav.samples, out1.samples, SR, 1e-5);
const meas2 = D.deconvolveSweep(inWav.samples, out2.samples, SR, 1e-5);

function interpComplex(freqs, re, im, f) {
  if (f <= freqs[0]) return [re[0], im[0]];
  if (f >= freqs[freqs.length - 1]) return [re[freqs.length - 1], im[freqs.length - 1]];
  let lo = 0, hi = freqs.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (freqs[m] <= f) lo = m; else hi = m; }
  const t = (f - freqs[lo]) / (freqs[hi] - freqs[lo]);
  return [re[lo] + (re[hi] - re[lo]) * t, im[lo] + (im[hi] - im[lo]) * t];
}
const checkF = [];
for (let k = 0; k < 48; k++) checkF.push(+(90 * Math.pow(3500 / 90, k / 47)).toFixed(2));
const a2arr = HgA2.arr;
const checks = [];
let err1s = [], err2s = [];
for (const f of checkF) {
  const P = E.solveFrequency(net, a2arr, f);
  const e1 = Math.hypot(P.pr[a2arr.receivers[0]], P.pi[a2arr.receivers[0]]);
  const e2 = Math.hypot(P.pr[a2arr.receivers[1]], P.pi[a2arr.receivers[1]]);
  const [m1r, m1i] = interpComplex(meas1.freqs, meas1.Hre, meas1.Him, f);
  const [m2r, m2i] = interpComplex(meas2.freqs, meas2.Hre, meas2.Him, f);
  const m1 = Math.hypot(m1r, m1i) / gsw; // 去除交付文件试听增益
  const m2 = Math.hypot(m2r, m2i) / gsw;
  const dbE1 = E.db(e1), dbM1 = E.db(m1), dbE2 = E.db(e2), dbM2 = E.db(m2);
  const inRange = f >= 120 && f <= 3400;
  if (inRange) { err1s.push(dbM1 - dbE1); err2s.push(dbM2 - dbE2); }
  checks.push({ f, engineR1: +dbE1.toFixed(2), measuredR1: +dbM1.toFixed(2), errR1: +(dbM1 - dbE1).toFixed(2), engineR2: +dbE2.toFixed(2), measuredR2: +dbM2.toFixed(2), errR2: +(dbM2 - dbE2).toFixed(2) });
}
const stats = errs => ({ rms: +Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / errs.length).toFixed(2), maxAbs: +Math.max(...errs.map(Math.abs)).toFixed(2), mean: +(errs.reduce((a, b) => a + b, 0) / errs.length).toFixed(2), n: errs.length });
const verify = {
  createdAt: new Date().toISOString(),
  sweep: { type: 'log', f0: 80, f1: 3600, durationSec: 6, sr: SR, usedInDesign: false, note: '设计仅用 200-760/1150-2700 的离散网格；扫频连续覆盖 80-3600，未参与任何布置选择' },
  deliveryGain: +gsw.toFixed(4),
  regularizationEpsRel: 1e-5,
  checkFreqs: checkF,
  checks,
  errorR1: stats(err1s), errorR2: stats(err2s),
  curveMeas: (() => {
    const cf = []; for (let k = 0; k < 120; k++) cf.push(+(100 * Math.pow(3600 / 100, k / 119)).toFixed(1));
    return {
      freqs: cf,
      R1: cf.map(f => { const [r, i] = interpComplex(meas1.freqs, meas1.Hre, meas1.Him, f); return +E.db(Math.hypot(r, i) / gsw).toFixed(2); }),
      R2: cf.map(f => { const [r, i] = interpComplex(meas2.freqs, meas2.Hre, meas2.Him, f); return +E.db(Math.hypot(r, i) / gsw).toFixed(2); }),
    };
  })(),
};
fs.writeFileSync(path.join(dataDir, 'sweep-verify.json'), JSON.stringify(verify, null, 1));
fs.writeFileSync(path.join(dataDir, 'audio-manifest.json'), JSON.stringify(manifest, null, 1));
log(`扫频复核误差 R1 RMS=${verify.errorR1.rms}dB max=${verify.errorR1.maxAbs} | R2 RMS=${verify.errorR2.rms}dB max=${verify.errorR2.maxAbs}`);
log('音频与复核数据写出完成 -> out/audio, out/data/sweep-verify.json');
