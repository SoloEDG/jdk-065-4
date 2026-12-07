/*
 * dsp.js — 零依赖音频合成 / FFT 滤波 / 扫频反卷积 / WAV 读写
 * UMD：Node 与浏览器（报告内试听可选）共用。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.DSP = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------------- 迭代基-2 FFT（标准约定：正变换 e^{-j2πkn/N}） ---------------- */
  function fft(re, im, inverse) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (2 * Math.PI / len) * (inverse ? 1 : -1);
      const wr0 = Math.cos(ang), wi0 = Math.sin(ang);
      const half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let wr = 1, wi = 0;
        for (let k = 0; k < half; k++) {
          const ur = re[i + k], ui = im[i + k];
          const vr = re[i + k + half] * wr - im[i + k + half] * wi;
          const vi = re[i + k + half] * wi + im[i + k + half] * wr;
          re[i + k] = ur + vr; im[i + k] = ui + vi;
          re[i + k + half] = ur - vr; im[i + k + half] = ui - vi;
          const nwr = wr * wr0 - wi * wi0;
          wi = wr * wi0 + wi * wr0;
          wr = nwr;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }

  function nextPow2(n) { let p = 1; while (p < n) p <<= 1; return p; }

  /**
   * 用稠密复频率响应 Hgrid={freqs, Hre, Him} 对时域信号做频域滤波。
   * 网格外（高于 max）H 取 0；低频从 0 起线性插值实/虚部。
   */
  function filterWithH(x, sr, Hgrid) {
    const n = x.length;
    const N = nextPow2(n);
    const xr = new Float64Array(N), xi = new Float64Array(N);
    xr.set(x);
    fft(xr, xi, false);
    const hf = Hgrid.freqs;
    const hre = Hgrid.Hre, him = Hgrid.Him;
    const hmax = hf[hf.length - 1];
    const interp = (f) => {
      if (f <= hf[0]) return [hre[0], him[0]];
      if (f >= hmax) return [0, 0];
      // 二分
      let lo = 0, hi = hf.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (hf[mid] <= f) lo = mid; else hi = mid; }
      const t = (f - hf[lo]) / (hf[hi] - hf[lo]);
      return [hre[lo] + (hre[hi] - hre[lo]) * t, him[lo] + (him[hi] - him[lo]) * t];
    };
    const yr = new Float64Array(N), yi = new Float64Array(N);
    for (let k = 0; k <= N / 2; k++) {
      const f = (k * sr) / N;
      const [hr, hi] = interp(f);
      const Xr = xr[k], Xi = xi[k];
      yr[k] = Xr * hr - Xi * hi;
      yi[k] = Xr * hi + Xi * hr;
      if (k > 0 && k < N / 2) { // 负频共轭
        yr[N - k] = yr[k]; yi[N - k] = -yi[k];
      }
    }
    fft(yr, yi, true);
    return yr.slice(0, n);
  }

  /* ---------------- WAV（16-bit PCM 单声道） ---------------- */
  function writeWav(filePath, samples, sr) {
    const fs = require('fs');
    const n = samples.length;
    const buf = Buffer.alloc(44 + n * 2);
    buf.write('RIFF', 0, 'ascii');
    buf.writeUInt32LE(36 + n * 2, 4);
    buf.write('WAVE', 8, 'ascii');
    buf.write('fmt ', 12, 'ascii');
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);          // PCM
    buf.writeUInt16LE(1, 22);          // mono
    buf.writeUInt32LE(sr, 24);
    buf.writeUInt32LE(sr * 2, 28);     // byte rate
    buf.writeUInt16LE(2, 32);          // block align
    buf.writeUInt16LE(16, 34);         // bits
    buf.write('data', 36, 'ascii');
    buf.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      let s = samples[i];
      if (!Number.isFinite(s)) s = 0;
      s = Math.max(-1, Math.min(1, s));
      buf.writeInt16LE(Math.round(s * (s < 0 ? 32768 : 32767)), 44 + i * 2);
    }
    fs.writeFileSync(filePath, buf);
    return { bytes: buf.length, seconds: n / sr };
  }

  /** 读取 16-bit PCM 单声道 WAV（本项目写出的格式） */
  function readWav(filePath) {
    const fs = require('fs');
    const buf = fs.readFileSync(filePath);
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not wav: ' + filePath);
    let off = 12, sr = 48000, dataOff = 0, dataLen = 0, bits = 16;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4);
      const len = buf.readUInt32LE(off + 4);
      if (id === 'fmt ') { sr = buf.readUInt32LE(off + 12); bits = buf.readUInt16LE(off + 22); }
      if (id === 'data') { dataOff = off + 8; dataLen = len; break; }
      off += 8 + len + (len & 1);
    }
    const n = Math.floor(dataLen / (bits / 8));
    const out = new Float64Array(n);
    if (bits === 16) for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(dataOff + i * 2) / 32768;
    else if (bits === 24) for (let i = 0; i < n; i++) { const b = dataOff + i * 3; let v = buf[b] | (buf[b + 1] << 8) | (buf[b + 2] << 16); if (v & 0x800000) v -= 1 << 24; out[i] = v / 8388608; }
    return { samples: out, sr };
  }

  function mix(...tracks) {
    const n = Math.max(...tracks.map(t => t.length));
    const out = new Float64Array(n);
    for (const t of tracks) for (let i = 0; i < t.length; i++) out[i] += t[i];
    return out;
  }
  function gain(x, g) { const o = new Float64Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x[i] * g; return o; }
  function normalize(x, targetPeak = 0.9) {
    let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
    const g = pk > 1e-9 ? targetPeak / pk : 1;
    return gain(x, g);
  }
  /** 固定增益 + 温和软削波（试听母带），不做逐文件归一化以保留布置间电平差 */
  function master(x, g) {
    const o = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) { const v = x[i] * g; o[i] = Math.tanh(v * 1.1) / Math.tanh(1.1) * 0.98; }
    return o;
  }

  function expEnv(t, dur, tau) { return Math.exp(-t / tau) * Math.min(1, t / 0.008); }
  function adsr(t, dur, a, d, sustain, r) {
    if (t < a) return t / a;
    if (t < a + d) return 1 - (1 - sustain) * ((t - a) / d);
    if (t < dur - r) return sustain;
    return Math.max(0, sustain * (1 - (t - (dur - r)) / r));
  }

  /** 音段一：低段四音动机（A3 C#4 E4 A4），暖色加性拨弦，能量集中 200–900Hz */
  function renderSegment1(sr = 48000) {
    const notes = [220.00, 277.18, 329.63, 440.00];
    const noteDur = 0.62, gap = 0.10, tail = 0.5;
    const total = notes.length * (noteDur + gap) + tail;
    const x = new Float64Array(Math.ceil(total * sr));
    const harms = [[1, 1.0], [2, 0.34], [3, 0.16], [4, 0.07], [5, 0.03]];
    notes.forEach((f0, ni) => {
      const start = Math.floor(ni * (noteDur + gap) * sr);
      const N = Math.floor((noteDur + tail) * sr);
      for (let i = 0; i < N && start + i < x.length; i++) {
        const t = i / sr;
        let s = 0;
        for (const [h, amp] of harms) s += amp * Math.sin(2 * Math.PI * f0 * h * t + 0.3 * h);
        const env = expEnv(t, noteDur, 0.32) * (t < noteDur ? 1 : Math.exp(-(t - noteDur) / 0.18));
        x[start + i] += s * env * 0.30;
      }
    });
    // 简单立体声无关的整体淡入淡出
    fadeEdges(x, sr, 0.02, 0.12);
    return x;
  }

  /** 音段二：高段四音钟铃动机（D6 G6 B6 D7），非谐和分音，能量 1.1–2.6kHz 为主 */
  function renderSegment2(sr = 48000) {
    const notes = [1174.66, 1567.98, 1975.53, 2349.32];
    const ratios = [1, 2.01, 2.72, 4.16, 5.43];
    const amps = [1.0, 0.5, 0.32, 0.16, 0.08];
    const noteDur = 0.55, gap = 0.09, tail = 0.9;
    const total = notes.length * (noteDur + gap) + tail;
    const x = new Float64Array(Math.ceil(total * sr));
    notes.forEach((f0, ni) => {
      const start = Math.floor(ni * (noteDur + gap) * sr);
      const N = Math.floor((noteDur + tail) * sr);
      for (let i = 0; i < N && start + i < x.length; i++) {
        const t = i / sr;
        let s = 0;
        for (let h = 0; h < ratios.length; h++) s += amps[h] * Math.sin(2 * Math.PI * f0 * ratios[h] * t + h);
        const env = Math.exp(-t / 0.55) * Math.min(1, t / 0.004);
        x[start + i] += s * env * 0.22;
      }
    });
    fadeEdges(x, sr, 0.01, 0.15);
    return x;
  }

  function fadeEdges(x, sr, fin, fout) {
    const ni = Math.floor(fin * sr), no = Math.floor(fout * sr);
    for (let i = 0; i < ni && i < x.length; i++) x[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / ni);
    for (let i = 0; i < no && i < x.length; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / no);
  }

  /** 对数扫频（未参与设计的复核信号）：f0->f1，时长 T 秒 */
  function logSweep(sr = 48000, dur = 6.0, f0 = 80, f1 = 3600) {
    const n = Math.floor(dur * sr);
    const x = new Float64Array(n);
    const r = f1 / f0;
    const k = Math.log(r);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const phase = (2 * Math.PI * f0 * dur / k) * (Math.exp(k * t / dur) - 1);
      x[i] = Math.sin(phase);
    }
    // 10ms 余弦淡入淡出，避免端点咔哒
    const fe = Math.floor(0.01 * sr);
    for (let i = 0; i < fe; i++) { const w = 0.5 - 0.5 * Math.cos(Math.PI * i / fe); x[i] *= w; x[n - 1 - i] *= w; }
    return x;
  }

  /** 加性白噪声（测量底噪），seed 确定性 */
  function noise(n, seed = 1234) {
    let a = seed >>> 0;
    const rnd = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = (rnd() * 2 - 1);
    return x;
  }

  /**
   * 扫频反卷积测量：由原始扫频 x 与经过网络的 y 估计 H。
   * 频谱除法 + 正则化（ε 按 X 能量缩放），叠加的测量噪声会带来少量估计方差。
   * 返回正频率 bin 的 {freqs, Hre, Him, magDb}（只取 0..sr/2 中能量有效的段）。
   */
  function deconvolveSweep(x, y, sr, epsRel = 1e-5) {
    const N = nextPow2(Math.max(x.length, y.length));
    const Xr = new Float64Array(N), Xi = new Float64Array(N);
    const Yr = new Float64Array(N), Yi = new Float64Array(N);
    Xr.set(x); Yr.set(y);
    fft(Xr, Xi, false); fft(Yr, Yi, false);
    let maxX2 = 0;
    for (let k = 0; k <= N / 2; k++) { const m2 = Xr[k] * Xr[k] + Xi[k] * Xi[k]; if (m2 > maxX2) maxX2 = m2; }
    const eps = epsRel * maxX2;
    const freqs = [], Hre = [], Him = [], magDb = [];
    for (let k = 0; k <= N / 2; k++) {
      const x2 = Xr[k] * Xr[k] + Xi[k] * Xi[k];
      const den = x2 + eps;
      // H = Y * conj(X) / (|X|^2+eps)
      const hr = (Yr[k] * Xr[k] + Yi[k] * Xi[k]) / den;
      const hi = (Yi[k] * Xr[k] - Yr[k] * Xi[k]) / den;
      const f = (k * sr) / N;
      freqs.push(f); Hre.push(hr); Him.push(hi); magDb.push(20 * Math.log10(Math.hypot(hr, hi) + 1e-12));
    }
    return { freqs, Hre, Him, magDb, N };
  }

  return { fft, nextPow2, filterWithH, writeWav, readWav, mix, gain, normalize, master, renderSegment1, renderSegment2, logSweep, noise, deconvolveSweep, fadeEdges };
});
