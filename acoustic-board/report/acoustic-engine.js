/*
 * acoustic-engine.js — 准晶边网声学路由求解引擎（零依赖，Node / 浏览器共用）
 *
 * 物理模型（频域，相量约定 p(x,t)=Re{P(x) e^{jωt}}）：
 *  - 每条边 = 一维声学传输线（导声条），复传播常数 γ = α + jβ，β=ω/c_eff；
 *    特性阻抗 Zc = z0·(1+j zIm)，z0=ρ0 c_eff / S_bore。
 *    两端节点导纳形式：
 *      Q_a = Yc·(coth(γL)·P_a − csch(γL)·P_b)
 *      Q_b = Yc·(coth(γL)·P_b − csch(γL)·P_a)
 *    等价 π 网络：串联导纳 Ys=Yc·csch(γL)，两端并联 Yp=Yc·tanh(γL/2)。
 *  - 每个节点 = 汇流腔（腔体顺性 Cn）+ 可选侧开口（声质量 Ma + 阻尼声阻 Rd
 *    + 管口辐射阻），构成节点对地导纳 Y_n。
 *  - 声源 = 戴维南激励：Ps=1 Pa 串联源阻抗 Zs=Zc(H)；
 *    接收端 = 压力测点 + 匹配麦克风口负载 Ym=1/Zc(H)。
 *  - 节点 KCL → 复线性方程组 Y(f)·P = b(f)，部分主元高斯消元求解。
 *
 * 回路归因：π 等效的串联边电流 I_e=Ys_e(P_a−P_b)；
 * 基本回路（弦+树路径）的循环电流分量 J_k = I_chord_k；
 * 另提供“回路加吸声反事实”参与度排序与回路往返因子 G_L=∏e^{−γL}。
 *
 * UMD：Node 下 module.exports；浏览器下 globalThis.AcousticEngine。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.AcousticEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RHO0 = 1.21;        // 空气密度 kg/m^3 (20°C)
  const C0 = 343.0;         // 声速 m/s
  const TAN_DELTA_WALL = 0.03; // 节点腔壁损耗因子

  /* ---------------- 两种有限导声条 ---------------- */
  const STRIP_TYPES = {
    H: {
      id: 'H', name: 'H 型硬壁光面导声条', short: '硬条 H',
      material: '硬质光滑圆管（6063 铝合金 / 硬 PVC），内壁光整',
      boreMm: 12,
      cEff: 343,            // 有效声速 m/s（近似自由空气）
      alphaRef: 0.13,       // 1 kHz 处衰减常数 Np/m（黏热边界层）
      fRef: 1000,
      q: 0.5,               // α ∝ f^q（光壁管 √f 律）
      zIm: 0.02,
      tol: { c: 0.02, alpha: 0.20, z: 0.05 },
      color: '#c9822e',
      fill: '#e0a458',
    },
    D: {
      id: 'D', name: 'D 型阻尼复合导声条', short: '阻尼条 D',
      material: '内壁多孔阻尼衬层复合管（聚酯纤维+阻尼胶），同外径/内径',
      boreMm: 12,
      cEff: 250,            // 衬层使等效声速降低
      alphaRef: 1.15,       // 高衰减
      fRef: 1000,
      q: 1.0,
      zIm: 0.18,
      tol: { c: 0.04, alpha: 0.25, z: 0.10 },
      color: '#2f7f8c',
      fill: '#5fa8b2',
    },
  };
  const STRIP_IDS = ['H', 'D'];

  /* ---------------- 四种节点套件（开口 × 阻尼的有限组合） ---------------- */
  const NODE_KITS = {
    K0: {
      id: 'K0', name: 'K0 封腔硬节点', apertureMm: 0, dampOhm: 0,
      desc: '侧口封闭，仅汇流腔；硬反射节点', color: '#8a94a6',
      tolR: 0,
    },
    K1: {
      id: 'K1', name: 'K1 微开轻阻', apertureMm: 6, dampOhm: 2.2e6,
      desc: 'Φ6 开口 + 轻阻尼棉；低频微漏、中频保留反射', color: '#7aa6c2',
      tolR: 0.30,
    },
    K2: {
      id: 'K2', name: 'K2 大开强阻', apertureMm: 12, dampOhm: 7.5e6,
      desc: 'Φ12 开口 + 厚阻尼毡；强吸声、压制环路返回', color: '#4e8f6b',
      tolR: 0.30,
    },
    K3: {
      id: 'K3', name: 'K3 开口无阻', apertureMm: 16, dampOhm: 0.15e6,
      desc: 'Φ16 敞口 + 丝网；近压力释放，声能辐射出网', color: '#b06a8f',
      tolR: 0.35,
    },
  };
  const KIT_IDS = ['K0', 'K1', 'K2', 'K3'];

  /* ---------------- 设计规格（两个音段的通带 / 串音限制） ---------------- */
  const BANDS = {
    B1: { name: '音段一低段通带', lo: 200, hi: 760, seg: 'seg1-low.wav', notes: 'A3–A4 低段动机' },
    B2: { name: '音段二高段通带', lo: 1150, hi: 2700, seg: 'seg2-high.wav', notes: 'D6–D7 高段钟铃动机' },
    guard: { lo: 760, hi: 1150 },
    fMax: 4000,
    passMinDb: -10.0,   // 通带内最差频点允许的最低传输
    meanMinDb: -6.0,    // 通带平均电平下限
    xtMaxDb: -16.0,     // 异段串音上限（dB）
  };

  /* ---------------- 复数工具（求解热路径用扁平 Float64 数组） ---------------- */
  function cAbs2(re, im) { return re * re + im * im; }

  function besselJ1(x) {
    // 级数法 J1(x)，用于管口辐射阻
    if (Math.abs(x) < 1e-6) return x / 2;
    let term = x / 2, sum = term;
    const x2q = x * x / 4;
    for (let m = 1; m < 30; m++) {
      term *= -x2q / (m * (m + 1));
      sum += term;
      if (Math.abs(term) < 1e-14 * Math.abs(sum)) break;
    }
    return sum;
  }

  /** 某条型在频率 f 的传输线参数；u 为材料误差乘子（MC 用） */
  function stripParams(typeId, f, u) {
    const t = STRIP_TYPES[typeId];
    const um = (u && u.strips && u.strips[typeId]) || {};
    const c = t.cEff * (um.c || 1);
    const alpha = t.alphaRef * Math.pow(f / t.fRef, t.q) * (um.alpha || 1);
    const S = Math.PI * Math.pow(t.boreMm / 1000 / 2, 2);
    const z0 = (RHO0 * c / S) * (um.z || 1);
    // γ = α + jβ
    const gr = alpha, gi = (2 * Math.PI * f) / c;
    // Zc = z0(1 + j zIm)
    const zcr = z0, zci = z0 * t.zIm;
    // Yc = 1/Zc
    const zd = zcr * zcr + zci * zci;
    const ycr = zcr / zd, yci = -zci / zd;
    return { c, alpha, beta: gi, gr, gi, zcr, zci, ycr, yci, S };
  }

  /** 节点 = 汇流腔（腔体顺性 Cn）+ 可选侧开口（声质量 Ma + 阻尼声阻 Rd
   *    + 管口辐射阻），构成节点对地导纳 Y_n。
   *  汇流腔有效容积取 3 cm³（与 Φ12 条段匹配的紧凑汇流块）。 */
  function nodeShunt(kitId, f, u) {
    const kit = NODE_KITS[kitId] || NODE_KITS.K0;
    const Vn = 3.0e-6; // 汇流腔容积 3 cm^3
    const Cn = Vn / (RHO0 * C0 * C0);
    const w = 2 * Math.PI * f;
    let yr = w * Cn * TAN_DELTA_WALL;
    let yi = w * Cn;
    if (kit.apertureMm > 0) {
      const da = kit.apertureMm / 1000;
      const Sa = Math.PI * (da / 2) * (da / 2);
      // 短颈 12mm + 外端口端修正（带孔壁法兰近似 0.42·d ≈ 0.84a）
      const lEff = 0.012 + 0.42 * da;
      const Ma = (RHO0 * lEff) / Sa;
      const R_d = kit.dampOhm * (((u && u.kits && u.kits[kitId] && u.kits[kitId].R) || 1));
      // 圆形活塞/管口辐射阻（无限挡板近似）：
      //   Rrad = (ρc/Sa)·[1 − J1(2ka)/ka]，低频 → ρc k²/(2π)（半空间辐射）
      const ka = (2 * Math.PI * f / C0) * (da / 2);
      const radBracket = ka > 1e-6 ? Math.max(0, 1 - besselJ1(2 * ka) / ka) : (ka * ka) / 2;
      const Rrad = (RHO0 * C0) / Sa * radBracket;
      // 支路 Z = R_d + Rrad + jω Ma（辐射声质量已含在端修正里）
      const zr = R_d + Rrad, zi = w * Ma;
      const d = zr * zr + zi * zi;
      yr += zr / d;
      yi += -zi / d;
    }
    return { yr, yi };
  }

  /** 源阻抗（戴维南串联）：H 型条特性阻抗 */
  function sourceImpedance(f) {
    return stripParams('H', f, null);
  }
  /** 接收端匹配负载导纳 */
  function micAdmittance(f) {
    const p = stripParams('H', f, null);
    return { yr: p.ycr, yi: p.yci };
  }

  /* ---------------- 复矩阵求解 ---------------- */
  /**
   * 构建并求解 Y(f) P = b（单 RHS：源节点戴维南激励 Ps=1）。
   * 返回 {pr,pi, Yr,Yi?}；默认不返回矩阵。
   * opts: { perturb }
   */
  function solveFrequency(net, arr, f, opts) {
    const N = net.nodes.length;
    const Ar = new Float64Array(N * N), Ai = new Float64Array(N * N);
    const br = new Float64Array(N), bi = new Float64Array(N);
    const u = opts && opts.perturb ? opts.perturb : null;

    const addY = (i, j, yr, yi) => { Ar[i * N + j] += yr; Ai[i * N + j] += yi; };

    // 边（传输线 π 导纳形式）
    for (let e = 0; e < net.edges.length; e++) {
      const edge = net.edges[e];
      const typeId = arr.strips[e] === 1 ? 'D' : 'H';
      const p = stripParams(typeId, f, u);
      if (opts && opts.edgeAlphaBoost && opts.edgeAlphaBoost.has(e)) {
        p.gr *= opts.edgeAlphaBoost.get(e); // 反事实：仅加大该边传播衰减
      }
      const L = edge.Lmm / 1000;
      const thetaR = p.gr * L, thetaI = p.gi * L; // γL
      // cosh / sinh of complex theta
      const ch = ccosh(thetaR, thetaI);
      const sh = csinh(thetaR, thetaI);
      // Yc*coth = Yc*ch/sh ; 先算 coth, csch
      const shD = sh.re * sh.re + sh.im * sh.im;
      // coth = ch/sh
      const cothr = (ch.re * sh.re + ch.im * sh.im) / shD;
      const cothi = (ch.im * sh.re - ch.re * sh.im) / shD;
      // csch = 1/sh
      const cschr = sh.re / shD;
      const cschi = -sh.im / shD;
      // A = Yc*coth ; B = Yc*csch
      const ArA = p.ycr * cothr - p.yci * cothi;
      const AiA = p.ycr * cothi + p.yci * cothr;
      const ArB = p.ycr * cschr - p.yci * cschi;
      const AiB = p.ycr * cschi + p.yci * cschr;
      const a = edge.a, b = edge.b;
      addY(a, a, ArA, AiA); addY(b, b, ArA, AiA);
      addY(a, b, -ArB, -AiB); addY(b, a, -ArB, -AiB);
    }

    // 节点套件对地导纳（源节点为理想压力激励，单独钉定；接收端为高阻压力
    // 测点，只保留小耦合腔 K0 顺性，不加阻性负载）
    const src = arr.source;
    const rcv = arr.receivers;
    for (let n = 0; n < N; n++) {
      if (n === src) continue;
      const kitId = (rcv[0] === n || rcv[1] === n) ? 'K0' : (arr.kits[n] || 'K0');
      const sh = nodeShunt(kitId, f, u);
      addY(n, n, sh.yr, sh.yi);
    }
    // 理想压力源：P_src = Ps = 1 Pa（Dirichlet 钉定），传递 H=P_R/P_S
    for (let j = 0; j < N; j++) { Ar[src * N + j] = 0; Ai[src * N + j] = 0; }
    Ar[src * N + src] = 1; Ai[src * N + src] = 0;
    br[src] = 1; bi[src] = 0;

    // 高斯消元（部分主元）
    const pr = new Float64Array(N), pi = new Float64Array(N);
    const piv = new Int32Array(N);
    for (let k = 0; k < N; k++) {
      let p = k, best = -1;
      for (let i = k; i < N; i++) {
        const m = cAbs2(Ar[i * N + k], Ai[i * N + k]);
        if (m > best) { best = m; p = i; }
      }
      piv[k] = p;
      if (p !== k) {
        for (let j = 0; j < N; j++) {
          let t = Ar[k * N + j]; Ar[k * N + j] = Ar[p * N + j]; Ar[p * N + j] = t;
          t = Ai[k * N + j]; Ai[k * N + j] = Ai[p * N + j]; Ai[p * N + j] = t;
        }
        let t = br[k]; br[k] = br[p]; br[p] = t;
        t = bi[k]; bi[k] = bi[p]; bi[p] = t;
      }
      const dr = Ar[k * N + k], di = Ai[k * N + k];
      const dd = dr * dr + di * di + 1e-300;
      for (let i = k + 1; i < N; i++) {
        // factor = A[i,k]/d
        const fr = (Ar[i * N + k] * dr + Ai[i * N + k] * di) / dd;
        const fi = (Ai[i * N + k] * dr - Ar[i * N + k] * di) / dd;
        Ar[i * N + k] = 0; Ai[i * N + k] = 0;
        for (let j = k + 1; j < N; j++) {
          const kr = Ar[k * N + j], ki = Ai[k * N + j];
          const ir = Ar[i * N + j], ii = Ai[i * N + j];
          Ar[i * N + j] = ir - (fr * kr - fi * ki);
          Ai[i * N + j] = ii - (fr * ki + fi * kr);
        }
        br[i] -= fr * br[k] - fi * bi[k];
        bi[i] -= fr * bi[k] + fi * br[k];
      }
    }
    // 回代
    for (let i = N - 1; i >= 0; i--) {
      let sr = br[i], si = bi[i];
      for (let j = i + 1; j < N; j++) {
        const kr = Ar[i * N + j], ki = Ai[i * N + j];
        sr -= kr * pr[j] - ki * pi[j];
        si -= kr * pi[j] + ki * pr[j];
      }
      const dr = Ar[i * N + i], di = Ai[i * N + i];
      const dd = dr * dr + di * di + 1e-300;
      pr[i] = (sr * dr + si * di) / dd;
      pi[i] = (si * dr - sr * di) / dd;
    }
    return { pr, pi };
  }

  function ccosh(re, im) {
    return { re: Math.cosh(re) * Math.cos(im), im: Math.sinh(re) * Math.sin(im) };
  }
  function csinh(re, im) {
    return { re: Math.sinh(re) * Math.cos(im), im: Math.cosh(re) * Math.sin(im) };
  }
  function cexp(re, im) { return { re: Math.exp(re) * Math.cos(im), im: Math.exp(re) * Math.sin(im) }; }

  /** 批量频率求解，返回两个接收端的复传输（Ps=1） */
  function solveTransfer(net, arr, freqs, opts) {
    const H1re = new Float64Array(freqs.length), H1im = new Float64Array(freqs.length);
    const H2re = new Float64Array(freqs.length), H2im = new Float64Array(freqs.length);
    for (let k = 0; k < freqs.length; k++) {
      const P = solveFrequency(net, arr, freqs[k], opts);
      H1re[k] = P.pr[arr.receivers[0]]; H1im[k] = P.pi[arr.receivers[0]];
      H2re[k] = P.pr[arr.receivers[1]]; H2im[k] = P.pi[arr.receivers[1]];
    }
    return { freqs, H1re, H1im, H2re, H2im };
  }

  /** 全节点压力（用于边电流/回路分析） */
  function solveAll(net, arr, f, opts) {
    return solveFrequency(net, arr, f, opts);
  }

  /** π 等效串联边电流 I_e = Ys_e (P_a - P_b)，方向 a->b（复数） */
  function edgeSeriesCurrents(net, arr, f, P, u) {
    const Ir = new Float64Array(net.edges.length), Ii = new Float64Array(net.edges.length);
    for (let e = 0; e < net.edges.length; e++) {
      const edge = net.edges[e];
      const typeId = arr.strips[e] === 1 ? 'D' : 'H';
      const p = stripParams(typeId, f, u);
      const L = edge.Lmm / 1000;
      const sh = csinh(p.gr * L, p.gi * L);
      const shD = sh.re * sh.re + sh.im * sh.im;
      const Ysr = p.ycr * (sh.re / shD) - p.yci * (-sh.im / shD); // Yc*csch
      const Ysi = p.ycr * (-sh.im / shD) + p.yci * (sh.re / shD);
      const dPr = P.pr[edge.a] - P.pr[edge.b], dPi = P.pi[edge.a] - P.pi[edge.b];
      Ir[e] = Ysr * dPr - Ysi * dPi;
      Ii[e] = Ysr * dPi + Ysi * dPr;
    }
    return { Ir, Ii };
  }

  /**
   * 基本回路循环电流：弦边电流即该基本回路的 mesh 电流（回路基与弦一一对应）。
   * 返回每个 cycle 的 |J| 与相位。
   */
  function cycleCurrents(net, arr, f, P, u) {
    const I = edgeSeriesCurrents(net, arr, f, P, u);
    return net.cycles.map(c => {
      const eid = c.chord;
      return { cycleId: c.id, chord: eid, mag: Math.hypot(I.Ir[eid], I.Ii[eid]), phase: Math.atan2(I.Ii[eid], I.Ir[eid]) };
    });
  }

  /** 回路往返因子 G_L(f)=∏ exp(-γ_e L_e)（沿回路每条边一次） */
  function loopRoundTrip(net, arr, edgeIds, f, u) {
    let sr = 0, si = 0; // 累加 -γL
    let lossNp = 0;
    const typeCount = { H: 0, D: 0 };
    for (const eid of edgeIds) {
      const e = net.edges[eid];
      const typeId = arr.strips[eid] === 1 ? 'D' : 'H';
      typeCount[typeId]++;
      const p = stripParams(typeId, f, u);
      const L = e.Lmm / 1000;
      sr += -p.gr * L;   // 实部 = -αL
      si += -p.gi * L;   // 虚部 = -βL
      lossNp += p.gr * L;
    }
    const g = cexp(sr, si);
    return { gre: g.re, gim: g.im, mag: Math.hypot(g.re, g.im), phaseRad: Math.atan2(g.im, g.re), lossDb: 8.686 * lossNp, phaseDeg: (si * 180) / Math.PI, typeCount };
  }

  /**
   * 回路加吸声反事实参与度：把 loopEdges 上的条段衰减 ×lossBoost 后重解，
   * 测量接收端传输变化 ΔdB。用于在某个谷点排名“主导回路”。
   * 返回 {d1, d2}（dB 变化绝对值，及符号化差值）。
   */
  function loopAblation(net, arr, f, loopEdges, receiverIdx, lossBoost) {
    const base = solveFrequency(net, arr, f);
    const baseMag = Math.hypot(base.pr[arr.receivers[receiverIdx]], base.pi[arr.receivers[receiverIdx]]);
    const arr2 = {
      ...arr,
      // 通过 perturb 无法按边改 α；用临时标记：复制 strips 不行（类型参数全局）。
      // 这里用 edgeBoost 通道：solveFrequency 读取 opts.edgeAlphaBoost: Map(edgeId->mul)
    };
    const P2 = solveFrequency(net, arr2, f, { edgeAlphaBoost: new Map(loopEdges.map(e => [e, lossBoost || 10])) });
    const m2 = Math.hypot(P2.pr[arr.receivers[receiverIdx]], P2.pi[arr.receivers[receiverIdx]]);
    const db0 = 20 * Math.log10(baseMag + 1e-12);
    const db1 = 20 * Math.log10(m2 + 1e-12);
    return { dbBase: db0, dbAblated: db1, deltaDb: db1 - db0, absDelta: Math.abs(db1 - db0) };
  }

  /* ---------------- 规格指标 ---------------- */
  function db(mag) { return 20 * Math.log10(mag + 1e-12); }

  /** 在频率网格结果上计算通带/串音指标；spec 可覆盖 BANDS 中的阈值 */
  function evaluateSpec(res, spec) {
    const SP = Object.assign({}, BANDS, spec || {});
    const idx = (lo, hi) => {
      const out = [];
      for (let k = 0; k < res.freqs.length; k++) if (res.freqs[k] >= lo - 1e-9 && res.freqs[k] <= hi + 1e-9) out.push(k);
      return out;
    };
    const mag1 = res.freqs.map((_, k) => Math.hypot(res.H1re[k], res.H1im[k]));
    const mag2 = res.freqs.map((_, k) => Math.hypot(res.H2re[k], res.H2im[k]));
    const db1 = mag1.map(db), db2 = mag2.map(db);
    const stats = (dbi, lo, hi) => {
      const ks = idx(lo, hi);
      let mn = Infinity, mx = -Infinity, sum = 0, minF = null, maxF = null;
      for (const k of ks) {
        const v = dbi[k];
        if (v < mn) { mn = v; minF = res.freqs[k]; }
        if (v > mx) { mx = v; maxF = res.freqs[k]; }
        sum += v;
      }
      return { minDb: mn, maxDb: mx, meanDb: sum / ks.length, minFreq: minF, maxFreq: maxF, n: ks.length };
    };
    const b1a = stats(db1, BANDS.B1.lo, BANDS.B1.hi);
    const b2a = stats(db2, BANDS.B2.lo, BANDS.B2.hi);
    const xt1 = stats(db1, BANDS.B2.lo, BANDS.B2.hi); // R1 在 B2 的串音
    const xt2 = stats(db2, BANDS.B1.lo, BANDS.B1.hi); // R2 在 B1 的串音
    const pass1 = b1a.minDb >= SP.passMinDb && b1a.meanDb >= SP.meanMinDb;
    const pass2 = b2a.minDb >= SP.passMinDb && b2a.meanDb >= SP.meanMinDb;
    const xtOk1 = xt1.maxDb <= SP.xtMaxDb;
    const xtOk2 = xt2.maxDb <= SP.xtMaxDb;
    // 连续违例量（搜索目标用，dB）
    const deficit =
      Math.max(0, SP.passMinDb - b1a.minDb) + Math.max(0, SP.meanMinDb - b1a.meanDb) +
      Math.max(0, SP.passMinDb - b2a.minDb) + Math.max(0, SP.meanMinDb - b2a.meanDb) +
      Math.max(0, xt1.maxDb - SP.xtMaxDb) + Math.max(0, xt2.maxDb - SP.xtMaxDb);
    const margin =
      Math.min(b1a.minDb - SP.passMinDb, b1a.meanDb - SP.meanMinDb,
        b2a.minDb - SP.passMinDb, b2a.meanDb - SP.meanMinDb,
        SP.xtMaxDb - xt1.maxDb, SP.xtMaxDb - xt2.maxDb);
    return {
      pass1, pass2, xtOk1, xtOk2, ok: pass1 && pass2 && xtOk1 && xtOk2,
      deficit, margin, spec: SP,
      R1: { band: b1a, xt: xt1 }, R2: { band: b2a, xt: xt2 },
    };
  }

  /** 确定性伪随机（MC 材料误差用） */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 生成一组材料误差扰动（名义值 + 公差） */
  function samplePerturb(rng) {
    const p = { strips: { H: {}, D: {} }, kits: {} };
    for (const id of STRIP_IDS) {
      const t = STRIP_TYPES[id].tol;
      p.strips[id] = {
        c: 1 + (rng() * 2 - 1) * t.c,
        alpha: 1 + (rng() * 2 - 1) * t.alpha,
        z: 1 + (rng() * 2 - 1) * t.z,
      };
    }
    for (const k of KIT_IDS) {
      const tol = NODE_KITS[k].tolR;
      if (tol > 0) p.kits[k] = { R: 1 + (rng() * 2 - 1) * tol };
    }
    return p;
  }

  return {
    RHO0, C0, STRIP_TYPES, STRIP_IDS, NODE_KITS, KIT_IDS, BANDS,
    stripParams, nodeShunt, solveFrequency, solveTransfer, solveAll,
    edgeSeriesCurrents, cycleCurrents, loopRoundTrip, loopAblation,
    evaluateSpec, db, mulberry32, samplePerturb, ccosh, csinh, cexp, besselJ1,
  };
});
