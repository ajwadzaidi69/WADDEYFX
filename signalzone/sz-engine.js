// Waddey Signal Zone + BBMA - enjin kiraan (port terus dari Waddey_Signal_Zone.mq5)
// bars: [{t,o,h,l,c,v}] candle yang SUDAH TUTUP, lama -> baru.
(function (g) {
const DEF = {
  emaFast: 5, emaSlow: 13, atrLen: 14, slMult: 0.5, rr: 3.0, confirm: true,
  zoneBars: 3, requireZone: false,
  pivL: 4, pivR: 4, baseBars: 10, zoneMode: 0 /*0 kedua,1 supply,2 demand*/, zh: 2 /*0 wick,1 body,2 hybrid*/,
  minZH: 0.42, maxZH: 1.15, volMa: 20, useVolFilter: false, minVolMult: 0.70, volW: 0.62, reactW: 0.38,
  strong: 1.35, mid: 1.05, showSupply: true, showDemand: true, maxSupply: 3, maxDemand: 3,
  deleteBroken: true, conflict: true, mergeATR: 0.38, conflictATR: 0.22, fadeFar: true, nearATR: 5.0,
  bbLen: 20, bbDev: 2.0, maFast: 5, maSlow: 10, bbEma: 50, reCooldown: 3, requireBBMA: false,
  showExt: true, showMom: true, showCsa: true, showRe: true, showMhv: true,
  entrySrc: 'ema' /*ema | re | csa_ext | ema_re | lengkap | zmd | scm (v54: scalping M5, aras + arah M15 dan H1)*/, zmd: null, scPts: 10, kuat: false, zmSL: 3, zmTP: 8, zmTouch: 3, minGrade: 1, seqBars: 60, mhvATR: 0.3, nearE50: 3.0, fwdBars: 30,
  lateConfirm: 0,   // silang EMA pada candle lawan: beri X candle lagi untuk pengesahan (0 = tutup)
  reEntry: false, reMinBars: 3, reGap: 5,   // masuk semula ikut trend: harga tarik balik sentuh EMA5, tutup searah (atas EMA13 & EMA50)
  newsFilter: false, newsT: null, newsMin: 30,   // tapis berita: tiada trade baru +/- newsMin minit dari berita impak tinggi (newsT = [epoch saat])
  slStruct: false, structBars: 10, structBuf: 0.2, minSLATR: 0.5, maxSLATR: 4.0, // SL ikut struktur (swing / zon)
  beR: 0,
  roomFilter: false, pullback: false, pbBars: 3, sessLN: false, extFilter: false, extCandleATR: 2.0, extEmaATR: 3.0, bbwFilter: false,   // breakeven: alih SL ke entry selepas untung X R (0 = tiada)
  requireHTF: false, htf: null,   // htf: [{t: masa tutup candle TF besar, d: 1/-1}] untuk penapis TF besar
  noInv: false,   // true: signal arah lawan TIDAK tutup trade berjalan (biar sampai TP/SL)
  badHours: null, badDays: null,   // jam UTC (0-23) / hari UTC (0=Ahad) tanpa signal baru
  adxMin: 0, volLo: 0, volHi: 0,   // ADX(14) minimum; ATR / purata ATR 100 candle mesti antara volLo..volHi (0 = tutup)
  pbDeep: false,   // pullback lebih dalam: tunggu harga sampai EMA13
  bias: null, requireBias: false, ma5: null, requireMA5: false,   // v29: bias D1 [{t: masa tutup candle D1, d: 1/-1}] (harga vs EMA50 D1). Label 'Searah D1' / 'Lawan D1'; requireBias = sekat signal lawan D1
  zoneTP: false, pad: 0, dojiBody: 0.25, dojiLook: 10, fixSL: 0, hardSL: 0, fixTP: 0, tp2Zone: true, swingSL: false, swT: null, swSL: false, swTP: false, slTouch: false, slMin: 0, slMax: 0, slSkip: false /* had jarak SL swing (jarak harga): dekat = dijauhkan ke slMin, jauh = dihadkan ke slMax (slSkip: tiada signal) */ /* swing TF besar: [{t: masa sah, v, h: 1 high / -1 low}] ikut masa */ /* v53.13: TP1 tetap (jarak harga); TP2 = zon seterusnya selepas TP1; SL di swing low/high terakhir */, minTP: 0 /* v53.12: TP1 pada atau kurang jarak harga ini = tiada signal */ /* v53.6: SL tetap (jarak harga, sah bila candle tutup) dan SL keras (sentuh = keluar); 0 = ikut zon / tiada */, collect: false,   // v53: TP di zon lawan (sentuh), SL sah bila candle TUTUP; pad = 3 pip (0 = ikut harga)
  asiaFilter: false, tfSec: 300   // asiaFilter: sembunyi signal BUY/SELL 00:00-07:00 UTC (08:00-15:00 MYT) untuk TF H1 ke bawah
};

// v53: skor AI (regresi logistik) kebarangkalian kena TP1 sebelum SL. Dilatih pada XAUUSD 2010-2026, tanpa volum.
const SCORE = {"60":{"w":[0.72385,0.93633,-0.20047,0.06884,0.0215,-0.01238,-0.01508,0.00231,0.00327,0.01362,-0.0056,0.00294,-0.01303,-0.00316,0.01927],"mu":[0.64176,-0.00064,-0.03555,0.52009,0.48594,0.12268,-0.02112,0.54413,1.162,0.99538,0.02001,-0.08871,-0.11456,-0.00577],"sd":[1.29439,1.37907,0.56735,0.4996,0.23624,0.38061,0.15617,0.49805,0.57779,0.16917,0.71336,0.69487,0.99342,0.99987]},"300":{"w":[0.61242,1.13806,-0.10838,0.05285,0.00383,-0.01033,-0.00407,-0.00296,0.00706,-0.00271,-0.00478,0.03927,-0.01199,-0.00782,0.0211],"mu":[0.42117,0.90498,0.8209,0.56036,0.47677,0.1181,-0.01397,0.57998,1.15581,0.9683,0.03646,-0.05484,-0.12766,-0.01097],"sd":[1.32423,1.3489,0.51094,0.49634,0.23906,0.37076,0.12761,0.49356,0.58178,0.20595,0.70809,0.70304,0.99182,0.99983]},"900":{"w":[0.5576,1.05466,-0.23087,0.08621,-0.00589,-0.02892,0.01947,-0.00874,0.02948,0.04054,-0.01546,0.07701,-0.03951,-0.04337,0.02037],"mu":[0.32568,1.53966,1.42556,0.57308,0.48459,0.1113,-0.00976,0.58867,1.20584,0.96895,0.04837,-0.06574,-0.26512,-0.02262],"sd":[1.36559,1.33571,0.44444,0.49463,0.25296,0.39259,0.11332,0.49208,0.66517,0.18411,0.69129,0.71795,0.96421,0.99964]},"1800":{"w":[0.57785,1.17002,-0.19093,0.02821,0.03257,-0.08346,0.07549,-0.00635,-0.0006,0.01589,0.0132,0.08466,-0.05554,-0.0905,0.00562],"mu":[0.28472,1.95272,1.8129,0.58177,0.49633,0.10683,-0.00804,0.59031,1.24784,0.97306,0.08625,-0.08351,-0.19174,-0.05639],"sd":[1.37188,1.32354,0.40357,0.49327,0.26551,0.40628,0.10706,0.49178,0.71869,0.14733,0.68589,0.71774,0.98145,0.99841]},"3600":{"w":[0.6664,1.03966,-0.21429,0.03587,0.03946,-0.01772,0.00389,0.00342,0.02072,-0.00944,-0.01879,0.08614,-0.03438,-0.01393,0.04406],"mu":[0.35714,2.27675,2.19576,0.5683,0.50279,0.10692,-0.01197,0.57976,1.28116,0.98347,0.05429,-0.19473,-0.28022,-0.0901],"sd":[1.30163,1.28595,0.37899,0.49531,0.2706,0.39971,0.11486,0.4936,0.76725,0.12738,0.70582,0.67894,0.95994,0.99593]},"14400":{"w":[0.84428,0.792,-0.51731,0.13792,-0.0857,0.03088,-0.05448,0.07446,0.10613,0.01641,-0.0398,0.10743,-0.01516,0.0077,0.1422],"mu":[0.46865,2.90874,2.89823,0.62169,0.52475,0.12716,-0.00968,0.60232,1.33772,0.99493,-0.11909,-0.10684,-0.22402,-0.1685],"sd":[1.29232,1.28023,0.35409,0.48497,0.27712,0.38155,0.09793,0.48942,0.78225,0.11956,0.72303,0.67203,0.97459,0.9857]}};
function scoreOf(tfSec, f) {
  const m = SCORE[tfSec]; if (!m || !f.every(isFinite)) return null;
  let z = m.w[0]; for (let i = 0; i < f.length; i++) z += m.w[i + 1] * (f[i] - m.mu[i]) / m.sd[i];
  return 1 / (1 + Math.exp(-z));
}

function compute(bars, cfgIn, startBars) {
  const P = Object.assign({}, DEF, cfgIn || {});
  const N = bars.length;
  const O = bars.map(b => b.o), H = bars.map(b => b.h), L = bars.map(b => b.l), C = bars.map(b => b.c), T = bars.map(b => b.t);
  const V = bars.map(b => b.v != null ? b.v : 1);
  // EMA, ATR (RMA), volume MA
  const EF = [], ES = [], A = [], VM = []; const af = 2 / (P.emaFast + 1), as = 2 / (P.emaSlow + 1);
  let atr = 0, vs = 0;
  for (let i = 0; i < N; i++) {
    EF[i] = i ? C[i] * af + EF[i - 1] * (1 - af) : C[i];
    ES[i] = i ? C[i] * as + ES[i - 1] * (1 - as) : C[i];
    const tr = i ? Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1])) : H[i] - L[i];
    if (i < P.atrLen) { atr += tr; A[i] = atr / (i + 1); } else A[i] = (A[i - 1] * (P.atrLen - 1) + tr) / P.atrLen;
    vs += V[i]; if (i >= P.volMa) vs -= V[i - P.volMa];
    VM[i] = i >= P.volMa - 1 ? vs / P.volMa : 0;
  }
  // ADX(14) Wilder & nisbah ATR / purata ATR 100 candle (hanya bila penapis dipakai)
  const ADX = new Float64Array(N), VR = new Float64Array(N);
  if (P.adxMin > 0) {
    let tr14 = 0, pdm14 = 0, mdm14 = 0, adx = 0;
    for (let i = 1; i < N; i++) {
      const up = H[i] - H[i - 1], dn = L[i - 1] - L[i];
      const pdm = up > dn && up > 0 ? up : 0, mdm = dn > up && dn > 0 ? dn : 0;
      const tr = Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1]));
      tr14 = tr14 - tr14 / 14 + tr; pdm14 = pdm14 - pdm14 / 14 + pdm; mdm14 = mdm14 - mdm14 / 14 + mdm;
      const pdi = tr14 ? 100 * pdm14 / tr14 : 0, mdi = tr14 ? 100 * mdm14 / tr14 : 0, dx = pdi + mdi ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
      adx = i < 28 ? (adx * (i - 1) + dx) / i : (adx * 13 + dx) / 14; ADX[i] = adx;
    }
  }
  if (P.volLo > 0 || P.volHi > 0) { let s = 0; for (let i = 0; i < N; i++) { s += A[i]; if (i >= 100) s -= A[i - 100]; VR[i] = A[i] / (s / Math.min(i + 1, 100)); } }
  // BBMA
  const lw = (x, i, n) => { const m = Math.min(n, i + 1); let a = 0, d = 0; for (let j = 0; j < m; j++) { const w = m - j; a += x[i - j] * w; d += w; } return a / d; };
  const UP = [], MD = [], LO = [], MHF = [], MHS = [], MLF = [], MLS = [], E50 = [], BTr = []; const ae = 2 / (P.bbEma + 1);
  for (let i = 0; i < N; i++) {
    const n = Math.min(P.bbLen, i + 1); let sm = 0; for (let j = i - n + 1; j <= i; j++) sm += C[j];
    const mean = sm / n; let sq = 0; for (let j = i - n + 1; j <= i; j++) sq += (C[j] - mean) ** 2;
    const sd = Math.sqrt(sq / n); MD[i] = mean; UP[i] = mean + P.bbDev * sd; LO[i] = mean - P.bbDev * sd;
    MHF[i] = lw(H, i, P.maFast); MHS[i] = lw(H, i, P.maSlow); MLF[i] = lw(L, i, P.maFast); MLS[i] = lw(L, i, P.maSlow);
    E50[i] = i ? C[i] * ae + E50[i - 1] * (1 - ae) : C[i];
    BTr[i] = (MLF[i] > MD[i] && MLS[i] > MD[i] && C[i] > E50[i]) ? 1 : ((MHF[i] < MD[i] && MHS[i] < MD[i] && C[i] < E50[i]) ? -1 : 0);
  }

  // RSI(8) & purata julat 100 candle untuk skor AI v53
  const RS = new Float64Array(N), AR = new Float64Array(N);
  if (P.zoneTP) { let g = 0, l = 0, ar = N ? H[0] - L[0] : 0; for (let i = 0; i < N; i++) { const x = i ? C[i] - C[i - 1] : 0; g += (Math.max(x, 0) - g) / 8; l += (Math.max(-x, 0) - l) / 8; RS[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); ar += ((H[i] - L[i]) - ar) * 2 / 101; AR[i] = ar; } }

  // v54: dot dan MA 120/360 TF ini (candle tutup)
  const SC = P.entrySrc === 'scm', ZM = SC || P.entrySrc === 'zmd', SG = SC ? scalpSig(bars, P.zmd) : null, DM = ZM ? dotMa(bars) : null;
  let zDemK = -1e9, zSupK = -1e9, zDemF = null, zSupF = null, zi = 0;   // sentuhan zon terakhir + tepi luar zon itu (null = sudah pecah)
  const zmAt = t => { const E = P.zmd; if (!E || !E.length) return null; while (zi + 1 < E.length && E[zi + 1].t <= t) zi++; return E[zi].t <= t ? E[zi] : null; };
  // ---- zon
  const Sup = [], Dem = [];
  const mid = (t, b) => (t + b) / 2;
  const strength = sc => sc >= P.strong ? 'STRONG' : sc >= P.mid ? 'MID' : 'BASE';
  const distATR = (k, t, b) => { const d = C[k] > t ? C[k] - t : C[k] < b ? b - C[k] : 0; return A[k] > 0 ? d / A[k] : 0; };
  const score = (vm, ra) => { const ws = Math.max(P.volW + P.reactW, 0.01); return Math.max((vm * P.volW + Math.min(ra, 3) / 2 * P.reactW) / ws, 0.01); };
  const sameSide = (z, t, b, a) => z.some(o => (b <= o.top && t >= o.bot) || Math.abs(mid(t, b) - mid(o.top, o.bot)) <= a * P.mergeATR);
  const conflict = (z, t, b, a) => { const tol = a * P.conflictATR; return z.some(o => (b <= o.top + tol && t >= o.bot - tol) || Math.abs(mid(t, b) - mid(o.top, o.bot)) <= tol); };
  const isPH = p => { for (let j = 1; j <= P.pivL; j++) if (H[p - j] >= H[p]) return false; for (let j = 1; j <= P.pivR; j++) if (H[p + j] > H[p]) return false; return true; };
  const isPL = p => { for (let j = 1; j <= P.pivL; j++) if (L[p - j] <= L[p]) return false; for (let j = 1; j <= P.pivR; j++) if (L[p + j] < L[p]) return false; return true; };
  function zoneStep(k) {
    const R = P.pivR, BB = P.baseBars; if (k <= R + BB + 5) return;
    const p = k - R; if (p - P.pivL < 0 || p - BB + 1 < 0) return;
    const supOn = P.showSupply && (P.zoneMode === 0 || P.zoneMode === 1), demOn = P.showDemand && (P.zoneMode === 0 || P.zoneMode === 2);
    for (let side = 0; side < 2; side++) {
      const isSup = side === 0;
      if (isSup && (!supOn || !isPH(p))) continue;
      if (!isSup && (!demOn || !isPL(p))) continue;
      let wT = -Infinity, wB = Infinity, bT = -Infinity, bB = Infinity, v = 0;
      for (let j = p - BB + 1; j <= p; j++) { wT = Math.max(wT, H[j]); wB = Math.min(wB, L[j]); bT = Math.max(bT, O[j], C[j]); bB = Math.min(bB, O[j], C[j]); v += V[j]; }
      let t, b;
      if (isSup) { t = P.zh === 1 ? bT : wT; b = P.zh === 0 ? wB : bB; } else { t = P.zh === 0 ? wT : bT; b = P.zh === 1 ? bB : wB; }
      const a = A[k], m = mid(t, b), minH = a * P.minZH, maxH = a * P.maxZH;
      if (Math.max(t - b, 1e-9) < minH) { t = m + minH / 2; b = m - minH / 2; }
      if (t - b > maxH) { if (isSup) b = t - maxH; else t = b + maxH; }
      if (!(t > b)) continue;
      const baseVol = v / BB, volBase = VM[p] > 0 ? VM[p] : baseVol, vm = volBase > 0 ? baseVol / volBase : 1;
      const aP = A[p] > 0 ? A[p] : a; let react = 0;
      if (isSup) { let ll = Infinity; for (let j = p; j <= k; j++) ll = Math.min(ll, L[j]); react = H[p] - ll; }
      else { let hh = -Infinity; for (let j = p; j <= k; j++) hh = Math.max(hh, H[j]); react = hh - L[p]; }
      const sc = score(vm, aP > 0 ? Math.max(react / aP, 0) : 0);
      const volOK = !P.useVolFilter || vm >= P.minVolMult;
      const ovOK = isSup ? !sameSide(Sup, t, b, a) : !sameSide(Dem, t, b, a);
      const cfOK = !P.conflict || (isSup ? !conflict(Dem, t, b, a) : !conflict(Sup, t, b, a));
      if (volOK && ovOK && cfOK) {
        const arr = isSup ? Sup : Dem, mx = isSup ? P.maxSupply : P.maxDemand;
        arr.push({ top: t, bot: b, score: sc, left: p - BB + 1 }); while (arr.length > mx) arr.shift();
      }
    }
  }

  // ---- gelung utama
  const S = Math.max(3, N - (startBars || 1500));
  const Mk = [], Blk = [], Fn = [];   // Fn: jejak funnel ejen (paparan sahaja, tidak mengubah signal)
  // swing TF besar terakhir yang sudah sah pada masa signal dan berada di sebelah yang dikehendaki (side 1 = high di atas harga, -1 = low di bawah harga)
  const swOf = (tm, px, side) => { const W = P.swT || []; let a = 0, b = W.length; while (a < b) { const m = (a + b) >> 1; if (W[m].t <= tm) a = m + 1; else b = m; } for (let i = a - 1; i >= 0; i--) if (W[i].h === side && (W[i].v - px) * side > 0) return W[i].v; return null; };
  const NB = Math.max(600, Math.ceil(86400 / (P.tfSec || 86400)));   // sekatan dan jejak disimpan sekurang-kurangnya 24 jam (M1 = 1440 candle)
  const fnP = (k, d, st, v, sl) => { if (k >= N - NB) Fn.push(sl == null ? { t: T[k], d, st, v } : { t: T[k], d, st, v, sl }); };
  let inPos = false, posType = 0, entry = 0, sl = 0, tp = 0, posBar = -1, tpLv = [], tpHit = [], posRisk = 0, beDone = false, posTags = [];
  const ZDT = new Uint8Array(N), ZST = new Uint8Array(N);   // candle menyentuh zon Demand / Supply
  let lastDemTouch = -1e9, lastSupTouch = -1e9, lastDemStr = '', lastSupStr = '', lastReB = -1e9, lastReS = -1e9, lastDemBot = 0, lastSupTop = 0;
  // arah TF besar pada masa candle k tutup (candle TF besar yang sudah tutup sahaja, tiada repaint)
  const HT = P.htf && P.htf.length ? P.htf : null; let hi0 = 0;
  const htfDir = tClose => { if (!HT) return 0; while (hi0 + 1 < HT.length && HT[hi0 + 1].t <= tClose) hi0++; return HT[hi0].t <= tClose ? HT[hi0].d : 0; };
  const BS = P.bias && P.bias.length ? P.bias : null; let bi0 = 0;
  const biasDir = tClose => { if (!BS) return 0; while (bi0 + 1 < BS.length && BS[bi0 + 1].t <= tClose) bi0++; return BS[bi0].t <= tClose ? BS[bi0].d : 0; };
  const MS = P.ma5 && P.ma5.length ? P.ma5 : null; let mi0 = 0;   // arah MA M5 (SMA 60 lawan 250), candle M5 yang sudah tutup sahaja
  const ma5Dir = tClose => { if (!MS) return 0; while (mi0 + 1 < MS.length && MS[mi0 + 1].t <= tClose) mi0++; return MS[mi0].t <= tClose ? MS[mi0].d : 0; };
  let zp = null, zHit = false; const COL = [];
  let lastFlags = {}; let pend = null, seqB = null, seqS = null;
  let crossK = -1e9, crossD = 0, crossUsed = true, lastReEnB = -1e9, lastReEnS = -1e9;
  const NW = P.newsFilter && P.newsT && P.newsT.length ? P.newsT.slice().sort((a, b) => a - b) : null;
  const inNews = t => !!NW && NW.some(n => Math.abs(t - n) <= P.newsMin * 60);
  for (let k = S; k < N; k++) {
    const last = k === N - 1; let newsBlk = false;
    zoneStep(k);
    let supT = false, supB = false, demT = false, demB = false;
    Sup.forEach(z => { if (H[k] >= z.bot && L[k] <= z.top) { supT = true; ZST[k] = 1; lastSupTouch = k; lastSupStr = strength(z.score); lastSupTop = z.top; } if (C[k] > z.top) supB = true; });
    Dem.forEach(z => { if (H[k] >= z.bot && L[k] <= z.top) { demT = true; ZDT[k] = 1; lastDemTouch = k; lastDemStr = strength(z.score); lastDemBot = z.bot; } if (C[k] < z.bot) demB = true; });
    if (P.deleteBroken) {
      for (let i = Sup.length - 1; i >= 0; i--) if (C[k] > Sup[i].top) Sup.splice(i, 1);
      for (let i = Dem.length - 1; i >= 0; i--) if (C[k] < Dem[i].bot) Dem.splice(i, 1);
    }
    if (ZM) {
      let f = null; Dem.forEach(z => { if (H[k] >= z.bot && L[k] <= z.top) f = f == null ? z.bot : Math.min(f, z.bot); }); if (f != null) { zDemK = k; zDemF = f; } if (zDemF != null && C[k] < zDemF) zDemF = null;
      f = null; Sup.forEach(z => { if (H[k] >= z.bot && L[k] <= z.top) f = f == null ? z.top : Math.max(f, z.top); }); if (f != null) { zSupK = k; zSupF = f; } if (zSupF != null && C[k] > zSupF) zSupF = null;
    }
    const zc = ZM ? zmAt(T[k] + P.tfSec) : null; let dotX = false;
    let tpFinal = false, slHit = false, inv = false, invType = 0; const beAtExit = beDone;
    let zEnd = null;
    if (P.zoneTP && inPos) {
      // sentuhan TP berlaku semasa candle; SL hanya dinilai pada harga tutup, jadi susunan sentiasa pasti
      const d = posType, m = zp;
      // SL keras: sentuh = keluar terus. Kalau candle yang sama turut sentuh TP, dikira SL keras dahulu (kiraan berhati-hati)
      if (m.hard != null && (d > 0 ? L[k] <= m.hard : H[k] >= m.hard)) { m.g += m.w * (d > 0 ? Math.min(O[k], m.hard) : Math.max(O[k], m.hard)); m.w = 0; m.sl = true; m.hx = true; }
      const t1 = m.w > 0 && (d > 0 ? H[k] >= m.tp1 : L[k] <= m.tp1);
      if (!m.hit && t1) { m.hit = true; m.g = m.tp2 == null ? m.tp1 : 0.5 * m.tp1; m.w = m.tp2 == null ? 0 : 0.5; if (m.tp2 != null) tpHit[0] = true; zHit = true; }
      if (m.hit && m.w > 0 && (d > 0 ? H[k] >= m.tp2 : L[k] <= m.tp2)) { m.g += m.w * m.tp2; m.w = 0; m.full = true; }
      if (m.w > 0 && (C[k] - sl) * d < 0) { m.g += m.w * C[k]; m.w = 0; m.sl = true; }
      if (ZM && m.w > 0 && zc && zc.b === -d) { m.g += m.w * C[k]; m.w = 0; m.dot = dotX = true; m.sl = (C[k] - entry) * d <= 0; m.hit = !m.sl; }   // dot TF besar bertukar: keluar pada harga tutup
      if (m.w === 0) { zEnd = { exit: m.g, dot: !!m.dot, hx: !!m.hx && !P.slTouch, part: !!(m.hit && m.sl && !m.dot), full: !!m.full, r: (m.g - entry) * d / posRisk }; tpFinal = m.hit; slHit = !m.hit; inPos = false; posType = 0; }
    }
    if (!P.zoneTP) {
    if (inPos && posType > 0) { if (H[k] >= tp) { tpFinal = true; inPos = false; posType = 0; } else if (L[k] <= sl) { slHit = true; inPos = false; posType = 0; } }
    if (inPos && posType < 0) { if (L[k] <= tp) { tpFinal = true; inPos = false; posType = 0; } else if (H[k] >= sl) { slHit = true; inPos = false; posType = 0; } }
    }
    const newHits = [];
    if (zHit) { if (inPos) newHits.push(0); zHit = false; }
    if (inPos && !P.zoneTP) tpLv.forEach((lv, i) => { if (!tpHit[i] && ((posType > 0 && H[k] >= lv) || (posType < 0 && L[k] <= lv))) { tpHit[i] = true; newHits.push(i); } });
    // breakeven: berkuat kuasa mulai candle seterusnya
    if (inPos && P.beR > 0 && !beDone && posRisk > 0 && ((posType > 0 && H[k] >= entry + P.beR * posRisk) || (posType < 0 && L[k] <= entry - P.beR * posRisk))) { sl = entry; beDone = true; }

    // ---- setup BBMA (dikira dulu supaya boleh jadi pencetus entry)
    const w = UP[k] - LO[k], w1 = UP[k - 1] - LO[k - 1], w2 = UP[k - 2] - LO[k - 2];
    const extB = MLF[k] < LO[k] && !(MLF[k - 1] < LO[k - 1]), extS = MHF[k] > UP[k] && !(MHF[k - 1] > UP[k - 1]);
    const momBr = C[k] > UP[k] && C[k] > O[k] && w > w1, momSr = C[k] < LO[k] && C[k] < O[k] && w > w1;
    const momB1 = C[k - 1] > UP[k - 1] && C[k - 1] > O[k - 1] && w1 > w2, momS1 = C[k - 1] < LO[k - 1] && C[k - 1] < O[k - 1] && w1 > w2;
    const csaB = C[k] > MD[k] && C[k - 1] <= MD[k - 1] && C[k] > MHF[k] && C[k] > MHS[k];
    const csaS = C[k] < MD[k] && C[k - 1] >= MD[k - 1] && C[k] < MLF[k] && C[k] < MLS[k];
    const reB = BTr[k] === 1 && L[k] <= Math.max(MLF[k], MLS[k]) && C[k] > MLF[k] && C[k] > MLS[k] && !momBr && k - lastReB > P.reCooldown;
    const reS = BTr[k] === -1 && H[k] >= Math.min(MHF[k], MHS[k]) && C[k] < MHF[k] && C[k] < MHS[k] && !momSr && k - lastReS > P.reCooldown;
    if (reB) lastReB = k; if (reS) lastReS = k;
    // turutan EXT -> MHV -> CSA -> RE
    if (seqB && k - seqB.k > P.seqBars) seqB = null;
    if (seqS && k - seqS.k > P.seqBars) seqS = null;
    let mhvB = false, mhvS = false;
    if (extB) seqB = { k, ext: L[k], mhv: false, csa: false };
    else if (seqB && !seqB.mhv) {
      if (C[k] < LO[k]) seqB.ext = Math.min(seqB.ext, L[k]);   // masih di luar BB: ekstrem berterusan
      else if (k - seqB.k >= 2 && MLF[k] >= LO[k] && L[k] <= seqB.ext + P.mhvATR * A[k]) { mhvB = true; seqB.mhv = true; }
    }
    if (extS) seqS = { k, ext: H[k], mhv: false, csa: false };
    else if (seqS && !seqS.mhv) {
      if (C[k] > UP[k]) seqS.ext = Math.max(seqS.ext, H[k]);
      else if (k - seqS.k >= 2 && MHF[k] <= UP[k] && H[k] >= seqS.ext - P.mhvATR * A[k]) { mhvS = true; seqS.mhv = true; }
    }
    const csaExtB = csaB && !!seqB, csaExtS = csaS && !!seqS;
    const lenB = reB && !!seqB && seqB.mhv && seqB.csa, lenS = reS && !!seqS && seqS.mhv && seqS.csa;
    if (csaB && seqB) seqB.csa = true; if (csaS && seqS) seqS.csa = true;
    if (lenB || csaS) seqB = null; if (lenS || csaB) seqS = null;
    // gred: TF besar searah + zon disentuh + dekat EMA50 (<= nearE50 ATR)
    const zBuy = k - lastDemTouch <= P.zoneBars, zSell = k - lastSupTouch <= P.zoneBars;
    const hdK = htfDir(T[k] + P.tfSec), bdK = biasDir(T[k] + P.tfSec), mdK = ma5Dir(T[k] + P.tfSec), nearE = Math.abs(C[k] - E50[k]) <= P.nearE50 * A[k];
    const why = d => ({ htf: HT ? hdK === d : false, zone: d > 0 ? zBuy : zSell, near: nearE });
    const gradeOf = wy => { const n = (wy.htf ? 1 : 0) + (wy.zone ? 1 : 0) + (wy.near ? 1 : 0); return n >= 3 ? 3 : n === 2 ? 2 : 1; };
    const wyB = why(1), wyS = why(-1), gB = gradeOf(wyB), gS = gradeOf(wyS);
    const lo = [], hi = [];
    if (lenB) lo.push('LENGKAP');
    if (P.showExt && extB) lo.push('EXT'); if (P.showMhv && mhvB) lo.push('MHV'); if (P.showMom && momBr && !momB1) lo.push('MOM'); if (P.showCsa && csaB) lo.push('CSA'); if (P.showRe && reB) lo.push('RE');
    if (lenS) hi.push('LENGKAP');
    if (P.showExt && extS) hi.push('EXT'); if (P.showMhv && mhvS) hi.push('MHV'); if (P.showMom && momSr && !momS1) hi.push('MOM'); if (P.showCsa && csaS) hi.push('CSA'); if (P.showRe && reS) hi.push('RE');
    const star = g => '★'.repeat(g);
    if (lo.length) Mk.push({ k, t: T[k], type: 'bbB', txt: lo.join(' ') + ' ' + star(gB), list: lo, grade: gB, lengkap: lenB, why: wyB, tr: C[k] > E50[k] });
    if (hi.length) Mk.push({ k, t: T[k], type: 'bbS', txt: hi.join(' ') + ' ' + star(gS), list: hi, grade: gS, lengkap: lenS, why: wyS, tr: C[k] < E50[k] });

    // ---- signal asas (pencetus entry dipilih melalui entrySrc)
    const bull = EF[k] > ES[k], bear = EF[k] < ES[k], change = bull !== (EF[k - 1] > ES[k - 1]);
    let emaB = bull && change && (!P.confirm || C[k] > O[k]);
    let emaS = bear && change && (!P.confirm || C[k] < O[k]);
    if (change) { crossK = k; crossD = bull ? 1 : -1; crossUsed = emaB || emaS; }
    let kindB = '', kindS = '';
    // pengesahan lewat: candle silang berlawanan, tunggu candle searah dalam X candle
    if (P.lateConfirm > 0 && !change && !crossUsed && k - crossK <= P.lateConfirm) {
      if (crossD > 0 && bull && C[k] > O[k]) { emaB = true; crossUsed = true; kindB = 'Sah lewat'; }
      if (crossD < 0 && bear && C[k] < O[k]) { emaS = true; crossUsed = true; kindS = 'Sah lewat'; }
    }
    // masuk semula ikut trend: harga tarik balik sentuh EMA5 kemudian tutup searah, atas/bawah EMA13 & EMA50 (lulus ujian M15 & H1)
    if (P.reEntry && !change && k - crossK >= P.reMinBars) {
      if (bull && !emaB && L[k] <= EF[k] && C[k] > ES[k] && C[k] > O[k] && C[k] > E50[k] && k - lastReEnB > P.reGap) { emaB = true; lastReEnB = k; kindB = 'Masuk semula'; }
      if (bear && !emaS && H[k] >= EF[k] && C[k] < ES[k] && C[k] < O[k] && C[k] < E50[k] && k - lastReEnS > P.reGap) { emaS = true; lastReEnS = k; kindS = 'Masuk semula'; }
    }
    let stB = false, stS = false, useEma = false;
    switch (P.entrySrc) {
      case 're': stB = reB; stS = reS; break;
      case 'csa_ext': stB = csaExtB; stS = csaExtS; break;
      case 'ema_re': stB = reB; stS = reS; useEma = true; break;
      case 'lengkap': stB = lenB; stS = lenS; break;
      case 'scm': stB = SG.raw[k] === 1 && !dotX; stS = SG.raw[k] === -1 && !dotX; break;   // aras ditembus, atau candle momentum
      case 'zmd': stB = DM.flip[k] === 1 && !dotX; stS = DM.flip[k] === -1 && !dotX; break;   // dot baru TF ini
      default: useEma = true;
    }
    if (P.minGrade > 1) { stB = stB && gB >= P.minGrade; stS = stS && gS >= P.minGrade; }
    let buy = (useEma && emaB) || stB, sell = (useEma && emaS) || stS;
    if (buy && sell) { buy = false; sell = false; }
    const rawB = buy, rawS = sell;   // v48: untuk rekod signal yang disekat (paparan Desk sahaja)
    const zmB = ZM && k - zDemK <= P.zmTouch && zDemF != null, zmS = ZM && k - zSupK <= P.zmTouch && zSupF != null;
    if (SC) { const ok = !P.kuat || SG.k[k]; buy = buy && SG.s[k] === 1 && ok; sell = sell && SG.s[k] === -1 && ok; }
    else if (ZM) { buy = buy && !!zc && zc.d === 1 && zmB; sell = sell && !!zc && zc.d === -1 && zmS; }
    if (P.requireZone) { buy = buy && zBuy; sell = sell && zSell; }
    if (P.requireBBMA) { buy = buy && BTr[k] === 1; sell = sell && BTr[k] === -1; }
    if (P.requireHTF && HT) { buy = buy && hdK === 1; sell = sell && hdK === -1; }
    if (P.requireBias && BS) { buy = buy && bdK === 1; sell = sell && bdK === -1; }
    if (P.requireMA5 && MS) { buy = buy && mdK === 1; sell = sell && mdK === -1; }
    if (P.asiaFilter && P.tfSec <= 3600) { const hh = new Date((T[k] + P.tfSec) * 1000).getUTCHours(); if (hh >= 0 && hh < 7) { buy = false; sell = false; } }
    if (NW && (buy || sell) && inNews(T[k] + P.tfSec)) { buy = false; sell = false; newsBlk = true; }
    if (buy || sell) {
      const tc = new Date((T[k] + P.tfSec) * 1000), hh = tc.getUTCHours(), dd = tc.getUTCDay();
      let blk = (P.badHours && P.badHours.includes(hh)) || (P.badDays && P.badDays.includes(dd));
      if (P.adxMin > 0 && ADX[k] < P.adxMin) blk = true;
      if (P.volLo > 0 && VR[k] < P.volLo) blk = true;
      if (P.volHi > 0 && VR[k] > P.volHi) blk = true;
      if (blk) { buy = false; sell = false; }
    }

    // ---- penapis tambahan (dipilih melalui Uji Strategi)
    if (P.sessLN && P.tfSec <= 3600) { const hh = new Date((T[k] + P.tfSec) * 1000).getUTCHours(); if (hh < 7 || hh >= 17) { buy = false; sell = false; } }
    if (P.extFilter && ((H[k] - L[k]) > P.extCandleATR * A[k] || Math.abs(C[k] - E50[k]) > P.extEmaATR * A[k])) { buy = false; sell = false; }
    if (P.bbwFilter) { let sw = 0, nw = 0; for (let j = Math.max(1, k - 50); j < k; j++) { sw += UP[j] - LO[j]; nw++; } if (nw > 10 && w < 0.7 * (sw / nw)) { buy = false; sell = false; } }
    if (k >= N - NB && ((rawB && !buy) || (rawS && !sell))) {   // v48: sebab signal disekat (tidak mengubah signal)
      const d0 = rawB ? 1 : -1, hh = new Date((T[k] + P.tfSec) * 1000).getUTCHours(); let why = 'Penapis lain';
      if (SC && !newsBlk) why = SG.s[k] ? 'Bukan gred KUAT' : 'Lawan arah M15 / H1';
      else if (ZM && !newsBlk) why = !zc || zc.d !== d0 ? 'Lawan arah MA / dot besar' : 'Bukan di zon';
      else if (P.requireZone && !(d0 > 0 ? zBuy : zSell)) why = 'Bukan di zon';
      else if (P.requireBBMA && BTr[k] !== d0) why = 'Lawan trend BBMA';
      else if (P.requireHTF && HT && hdK !== d0) why = 'Lawan arah TF besar';
      else if (P.requireBias && BS && bdK !== d0) why = 'Lawan D1';
      else if (P.requireMA5 && MS && mdK !== d0) why = 'Lawan arah MA M5';
      else if (newsBlk) why = 'Berita impak tinggi';
      else if (P.asiaFilter && P.tfSec <= 3600 && hh < 7) why = 'Sesi Asia';
      else if (P.sessLN && P.tfSec <= 3600 && (hh < 7 || hh >= 17)) why = 'Luar sesi London/NY';
      else if (P.extFilter && ((H[k] - L[k]) > P.extCandleATR * A[k] || Math.abs(C[k] - E50[k]) > P.extEmaATR * A[k])) why = 'Harga terlampau jauh';
      else if (P.bbwFilter) why = 'Band terlalu sempit';
      Blk.push({ k, d: d0, why });
    }

    // ---- bina pelan trade (entry, SL, TP) dari candle signal ks
    const plan = (d, ks, e, zT) => {
      let s0 = d > 0 ? L[ks] - A[ks] * P.slMult : H[ks] + A[ks] * P.slMult;
      if (P.slStruct) {
        let lv = d > 0 ? Infinity : -Infinity;
        for (let j = Math.max(0, ks - P.structBars + 1); j <= ks; j++) lv = d > 0 ? Math.min(lv, L[j]) : Math.max(lv, H[j]);
        if (d > 0 && zT && lastDemBot > 0) lv = Math.min(lv, lastDemBot);
        if (d < 0 && zT && lastSupTop > 0) lv = Math.max(lv, lastSupTop);
        s0 = lv - d * A[ks] * P.structBuf;
      }
      let r0 = (e - s0) * d;
      if (r0 <= 0) return null;
      if (P.slStruct) { r0 = Math.max(r0, A[ks] * P.minSLATR); r0 = Math.min(r0, A[ks] * P.maxSLATR); }
      const t0 = e + d * r0 * P.rr;
      // ruang ke TP: tiada zon lawan di antara entry dan TP, termasuk zon yang sudah mengandungi harga entry (v46: dibaiki)
      if (P.roomFilter) {
        if (d > 0 && Sup.some(z => z.top > e && z.bot < t0)) { if (ks >= N - NB) Blk.push({ k: ks, d, why: 'Zon supply halang TP' }); return null; }
        if (d < 0 && Dem.some(z => z.bot < e && z.top > t0)) { if (ks >= N - NB) Blk.push({ k: ks, d, why: 'Zon demand halang TP' }); return null; }
      }
      return { e, sl: e - d * r0, tp: t0, risk: r0 };
    };
    let opened = null;
    // ---- v53: pelan zon. TP1/TP2 = tepi zon lawan pertama/kedua kurang pad; SL = SL signal / luar zon / luar doji dalam zon, tambah pad
    const zonePlan = d => {
      if (SC) { const e = C[k], w = P.scPts, t = e + d * w; return { e, fixed: true, sl: e - d * w, hard: e - d * w, tp1: t, tp2: null, risk: w, doji: false, htf: true, f: null, score: null, rr1: 1 }; }   // SL dan TP 100 pip
      if (ZM) {   // v54: SL luar zon + 3 pip, sekurang-kurangnya 3 ATR; TP jauh 8R; keluar biasa bila dot TF besar bertukar
        const e = C[k], pad = P.pad > 0 ? P.pad : e * 0.3 / 3600, far = d > 0 ? zDemF : zSupF, R0 = Math.max((e - far) * d + pad, P.zmSL * A[k]); if ((e - far) * d <= 0) return null;
        const t = e + d * R0 * P.zmTP; return { e, fixed: true, sl: e - d * R0, hard: e - d * R0, tp1: t, tp2: null, risk: R0, doji: false, htf: true, f: null, score: null, rr1: P.zmTP };
      }
      const e = C[k], a = A[k], pad = P.pad > 0 ? P.pad : e * 0.3 / 3600, opp = d > 0 ? Sup : Dem, own = d > 0 ? Dem : Sup;
      const ds = opp.map(z => ((d > 0 ? z.bot : z.top) - e) * d).filter(x => x > 0).sort((x, y) => x - y);
      const wS = P.swSL ? swOf(T[k] + P.tfSec, e, -d) : null, wT = P.swTP ? swOf(T[k] + P.tfSec, e, d) : null;
      if ((P.swSL && wS == null) || (P.swTP && (wT == null || (wT - e) * d - pad <= 0))) return null;
      const FT = P.fixTP > 0 || P.swTP, U = P.pad > 0 ? 1 : e / 3600;
      if (!FT && (!ds.length || ds[0] - pad <= 0)) return null;
      let s0 = d > 0 ? L[k] - a * P.slMult : H[k] + a * P.slMult, bd = 1e18, far = null;
      own.forEach(z => { const nr = (e - (d > 0 ? z.top : z.bot)) * d, fr = (e - (d > 0 ? z.bot : z.top)) * d; if (fr > 0 && nr < bd) { bd = nr; far = d > 0 ? z.bot : z.top; } });
      if (far != null && Math.max(bd, 0) <= 0.5 * a) s0 = d > 0 ? Math.min(s0, far) : Math.max(s0, far);
      let doji = null;
      for (let j = k; j > Math.max(0, k - P.dojiLook); j--) {
        const rg = H[j] - L[j]; if (rg <= 0 || Math.abs(C[j] - O[j]) > P.dojiBody * rg) continue;
        const x = d > 0 ? L[j] : H[j];
        if ((e - x) * d > 0 && own.some(z => L[j] <= z.top && H[j] >= z.bot)) { doji = x; break; }
      }
      let sw = wS;
      if (P.swingSL && sw == null) {   // swing terakhir yang sah (2 candle kiri, 2 kanan) di sebelah SL; tiada: hujung 20 candle
        for (let j = k - 2; j > Math.max(2, k - 120) && sw == null; j--) { const X = d > 0 ? L : H, v = X[j]; if ((e - v) * d > 0 && [j - 2, j - 1, j + 1, j + 2].every(i => (X[i] - v) * d >= 0)) sw = v; }
        if (sw == null) for (let j = Math.max(0, k - 19); j <= k; j++) { const v = d > 0 ? L[j] : H[j]; if (sw == null || (sw - v) * d > 0) sw = v; }
      }
      if (sw != null && (P.slMin > 0 || P.slMax > 0)) { const q = (e - sw) * d + pad, lo = P.slMin * U, hi = P.slMax > 0 ? P.slMax * U : Infinity; if (P.slSkip && (q < lo || q > hi)) return null; sw = e - d * (Math.min(hi, Math.max(lo, q)) - pad); }
      const slv = sw != null ? sw - d * pad : P.fixSL > 0 ? e - d * P.fixSL * U : (doji != null ? doji : s0) - d * pad, hard = P.slTouch ? slv : P.hardSL > 0 ? e - d * P.hardSL * U : null, risk = (e - slv) * d; if (risk <= 0) return null;
      const g1 = P.swTP ? (wT - e) * d - pad : FT ? P.fixTP * U : ds[0] - pad, z2 = FT ? (P.tp2Zone ? ds.find(x => x - pad > g1 + U) : null) : ds.length > 1 && ds[1] > ds[0] ? ds[1] : null, t1 = e + d * g1, t2 = z2 != null ? e + d * (z2 - pad) : null;
      const hr = (T[k] + P.tfSec) / 3600 % 24 * Math.PI / 12, zT = d > 0 ? zBuy : zSell, cl = (x, m) => Math.max(-m, Math.min(m, x));
      const f = [Math.log(risk / g1), Math.log(g1 / e * 3600), Math.log(a / e * 3600), doji != null ? 1 : 0, (RS[k] - 50) / 20 * d, cl((e - E50[k]) * d / a, 10) / 3, BTr[k] * d, zT ? 1 : 0, (H[k] - L[k]) / a, a / (AR[k] || a), Math.sin(hr), Math.cos(hr), hdK * d, bdK * d];
      return { e, fixed: FT, sl: slv, hard, tp1: t1, tp2: t2, risk, doji: doji != null, htf: hdK === d, f, score: P.noScore ? null : scoreOf(P.tfSec, f), rr1: g1 / risk };
    };
    const openPos = (d, pl, tags) => {
      if (inPos && posType === -d) { inv = true; invType = -d; inPos = false; }
      entry = pl.e; sl = pl.sl; tp = pl.tp; posRisk = pl.risk; beDone = false;
      tpLv = []; tpHit = []; for (let i = 1; i <= Math.floor(P.rr) - 1; i++) { tpLv.push(entry + d * posRisk * i); tpHit.push(false); }
      inPos = true; posType = d; posBar = k; opened = { d, tags }; posTags = tags || [];
    };
    const sigTags = d => { const t = []; if (ZM) { if (BS && bdK) t.push(bdK === d ? 'Searah D1' : 'Lawan D1'); if (SC) { t.push(SG.k[k] ? 'KUAT' : 'BIASA', SG.w[k]); return t; } t.push(d > 0 ? 'Demand ' + (lastDemStr || 'BASE') : 'Supply ' + (lastSupStr || 'BASE')); return t; } const kd = d > 0 ? kindB : kindS; if (kd) t.push(kd); if (BS && bdK) t.push(bdK === d ? 'Searah D1' : 'Lawan D1'); if (MS && mdK) t.push(mdK === d ? 'Searah MA M5' : 'Lawan MA M5'); if (d > 0) { if (zBuy) t.push('Demand ' + lastDemStr); if (BTr[k] === 1) t.push('BBMA naik'); } else { if (zSell) t.push('Supply ' + lastSupStr); if (BTr[k] === -1) t.push('BBMA turun'); } return t; };

    if (P.zoneTP) {
      for (const d of [1, -1]) {
        if (!(d > 0 ? buy : sell)) continue;
        const pl = zonePlan(d);
        if (P.collect && pl) COL.push(Object.assign({ k, d }, pl));
        fnP(k, d, 'lulus');
        if (inPos) { fnP(k, d, 'sedia'); if (k >= N - NB) Blk.push({ k, d, why: posType === d ? 'Trade sama arah berjalan' : 'Trade lain masih berjalan' }); continue; }
        if (!pl) { if (k >= N - NB) Blk.push({ k, d, why: 'Tiada zon untuk TP' }); continue; }
        if (!ZM && P.minTP > 0 && Math.abs(pl.tp1 - pl.e) <= (P.pad > 0 ? P.minTP : pl.e * P.minTP / 3600)) { if (k >= N - NB) Blk.push({ k, d, why: 'TP terlalu dekat' }); continue; }
        const tg = sigTags(d); if (pl.doji) tg.push('Doji zon'); if (pl.doji && pl.htf && !pl.fixed) tg.push('⭐ Terpilih');   // v53.13: dengan TP tetap, bintang tidak lagi lebih kerap kena TP1

        entry = pl.e; sl = pl.sl; tp = pl.tp2 != null ? pl.tp2 : pl.tp1; posRisk = pl.risk; beDone = false;
        tpLv = pl.tp2 != null ? [pl.tp1] : []; tpHit = [false]; zp = { hard: pl.hard, tp1: pl.tp1, tp2: pl.tp2, hit: false, w: 1, g: 0, score: pl.score, star: SC ? !!SG.k[k] : pl.doji && pl.htf && !pl.fixed, doji: pl.doji, rr1: pl.rr1 };
        inPos = true; posType = d; posBar = k; opened = { d, tags: tg }; posTags = tg; fnP(k, d, 'terus', pl.e);
      }
      buy = false; sell = false;
    }
    // ---- entry pullback: isi order yang menunggu
    if (pend && P.noInv && inPos) pend = null;
    if (pend && !(inPos && posType === pend.d)) {
      const d = pend.d;
      if (k - pend.k0 > P.pbBars || (d > 0 ? L[k] <= pend.sl0 : H[k] >= pend.sl0)) { fnP(k, d, k - pend.k0 > P.pbBars ? 'luput' : 'batal'); pend = null; }
      else if (NW && (inNews(T[k]) || inNews(T[k] + P.tfSec))) { fnP(k, d, 'berita'); pend = null; newsBlk = true; }   // berita: batal order menunggu
      else if (d > 0 ? L[k] <= pend.level : H[k] >= pend.level) {
        const pl = plan(d, pend.k0, pend.level, pend.zT);
        if (pl) { openPos(d, pl, pend.tags); fnP(k, d, 'isi', pl.e); } else fnP(k, d, 'gagal');
        pend = null;
      }
    }
    for (const d of [1, -1]) {
      if (!(d > 0 ? buy : sell)) continue;
      fnP(k, d, 'lulus');
      if (inPos && posType === d) { fnP(k, d, 'sedia'); continue; }
      if (P.noInv && inPos) continue;
      if (opened) { fnP(k, d, 'sedia'); continue; }
      const zT = d > 0 ? zBuy : zSell;
      if (P.pullback) {
        // tunggu harga tarik balik ke EMA 5 atau 50% candle signal (mana lebih dekat)
        const mid = (H[k] + L[k]) / 2, level = P.pbDeep ? ES[k] : d > 0 ? Math.max(EF[k], mid) : Math.min(EF[k], mid);
        const sl0 = d > 0 ? L[k] - A[k] * P.slMult : H[k] + A[k] * P.slMult;
        if ((d > 0 && level < C[k]) || (d < 0 && level > C[k])) {
          // paras pullback di luar paras batal (harga jauh dari EMA13): order tak mungkin diisi
          const bad = (level - sl0) * d <= 0;
          if (!bad || !P.pbBad) { if (P.roomFilter && !plan(d, k, level, zT)) continue; if (pend) fnP(k, pend.d, 'ganti'); pend = { d, k0: k, level, sl0, zT, tags: sigTags(d) }; fnP(k, d, 'order', level, sl0); continue; }
          if (P.pbBad === 'skip') continue;           // abaikan signal
          if (P.pbBad === 'mid') { const lv = (C[k] + sl0) / 2; if (P.roomFilter && !plan(d, k, lv, zT)) continue; if (pend) fnP(k, pend.d, 'ganti'); pend = { d, k0: k, level: lv, sl0, zT, tags: sigTags(d) }; fnP(k, d, 'order', lv, sl0); continue; }
          // 'market': masuk terus pada harga tutup
        }
      }
      const pl = plan(d, k, C[k], zT);
      if (pl) { openPos(d, pl, sigTags(d)); fnP(k, d, 'terus', pl.e); }
    }
    const showBuy = !!opened && opened.d > 0, showSell = !!opened && opened.d < 0;
    if (newsBlk) Mk.push({ k, t: T[k], type: 'nblk', txt: 'Disekat berita' });
    if (tpFinal) Mk.push(Object.assign({ k, t: T[k], type: 'tp', txt: zEnd ? (zEnd.dot ? 'DOT' : ZM ? 'TP' : zEnd.full ? 'TP2' : 'TP1') : 'TP' }, zEnd || {}));
    if (slHit) Mk.push(beAtExit ? { k, t: T[k], type: 'be', txt: 'BE' } : Object.assign({ k, t: T[k], type: 'sl', txt: zEnd && zEnd.dot ? 'DOT' : 'SL' }, zEnd || {}));
    if (inv) Mk.push({ k, t: T[k], type: 'inv', txt: invType > 0 ? 'INV BUY' : 'INV SELL' });
    if (opened) Mk.push({ k, t: T[k], type: opened.d > 0 ? 'buy' : 'sell', txt: opened.d > 0 ? 'BUY' : 'SELL', tags: opened.tags.slice(), price: entry, sl, tp, ...(P.zoneTP ? { hard: zp.hard, tp1: zp.tp1, tp2: zp.tp2, score: zp.score, star: zp.star, doji: zp.doji, rr1: zp.rr1 } : {}) });
    if (!showBuy && !showSell && inPos) newHits.forEach(i => Mk.push({ k, t: T[k], type: 'tpn', txt: 'TP' + (i + 1) }));
    if (last) lastFlags = { dot: dotX, news: newsBlk, buy: showBuy, sell: showSell, tp: tpFinal, sl: slHit && !beAtExit, be: slHit && beAtExit, inv, supT, demT, supB, demB, bb: (lo.length ? 'BBMA BUY ' + lo.join(' ') + ' ' + star(gB) : '') + (hi.length ? ' BBMA SELL ' + hi.join(' ') + ' ' + star(gS) : '') };
  }
  // keputusan ke depan setiap setup (statistik sahaja): entry tutup candle, SL 1 ATR, TP 1 ATR (1R), dalam fwdBars candle
  Mk.forEach(m => {
    if (m.type !== 'bbB' && m.type !== 'bbS') return;
    const d = m.type === 'bbB' ? 1 : -1, e = C[m.k], a = A[m.k]; let res = null;
    for (let j = m.k + 1; j < N && j <= m.k + P.fwdBars; j++) {
      if (d > 0 ? L[j] <= e - a : H[j] >= e + a) { res = -1; break; }   // kena kedua-dua dalam 1 candle = dikira rugi
      if (d > 0 ? H[j] >= e + a : L[j] <= e - a) { res = 1; break; }
    }
    if (res === null && m.k + P.fwdBars < N) res = 0;
    m.res = res;
  });
  // ranking & ketelusan zon (seperti ALPHA S+)
  const k = N - 1;
  const rankZ = arr => arr.map((z, i) => {
    const ts = z.score / (1 + distATR(k, z.top, z.bot));
    let r = 1; arr.forEach((o, j) => { if (j !== i && o.score / (1 + distATR(k, o.top, o.bot)) > ts) r++; });
    let tr = r <= 2 ? 73 : 85; if (P.fadeFar && distATR(k, z.top, z.bot) > P.nearATR) tr += 12;
    return Object.assign({}, z, { rank: r, alpha: Math.max(0, 1 - Math.min(100, tr) / 100), strength: strength(z.score), t: T[z.left] });
  });
  return {
    ZDT, ZST, T, O, H, L, C, A, EF, ES, UP, MD, LO, MHF, MHS, MLF, MLS, E50, BTr, S,
    sup: rankZ(Sup), dem: rankZ(Dem), marks: Mk, col: COL, last: lastFlags, funnel: Fn,
    blocks: (() => { const seen = new Set(); return Blk.filter(b => { const key = b.k + '|' + b.d; if (seen.has(key)) return false; seen.add(key); return true; }).map(b => ({ t: T[b.k], d: b.d, why: b.why })); })(),
    pos: inPos ? { dir: posType, entry, sl, tp, tpLv: tpLv.slice(), bar: posBar, t: T[posBar], risk: posRisk, be: beDone, tags: posTags.slice(), ...(P.zoneTP ? { zone: true, hard: zp.hard, tp1: zp.tp1, tp2: zp.tp2, hit1: zp.hit, score: zp.score, star: zp.star, doji: zp.doji, rr1: zp.rr1 } : {}) } : null,
    pend: (pend && P.pbBars - (N - 1 - pend.k0) > 0) ? { dir: pend.d, level: pend.level, sl: pend.sl0, t: T[pend.k0], left: P.pbBars - (N - 1 - pend.k0), tags: pend.tags } : null,
    trend: ZM ? DM.ma[k] || (C[k] > E50[k] ? 1 : -1) : EF[k] > ES[k] ? 1 : -1, bbma: ZM ? DM.dot[k] : BTr[k], bb: BTr[k], ema: EF[k] > ES[k] ? 1 : -1,
    zm: ZM ? { sc: SG && SG.z, ctx: P.zmd && P.zmd.length ? zmAt(T[k] + P.tfSec) : null, dot: DM.dot[k], ma: DM.ma[k], dem: k - zDemK <= P.zmTouch && zDemF != null, sup: k - zSupK <= P.zmTouch && zSupF != null } : null
  };
}
// v54: dot (Stochastic 9: BUY atas 56, SELL bawah 49) dan arah SMA 120 lawan 360. flip = dot baru pada candle itu. SAMA dengan sz-dotma.js
function dotMa(b) {
  const n = b.length, dot = new Int8Array(n), flip = new Int8Array(n), ma = new Int8Array(n); let f = 0, s = 0, st = 0;
  for (let i = 0; i < n; i++) {
    f += b[i].c - (i >= 120 ? b[i - 120].c : 0); s += b[i].c - (i >= 360 ? b[i - 360].c : 0);
    if (i >= 359) ma[i] = f / 120 > s / 360 ? 1 : -1;
    if (i >= 8) { let hh = -Infinity, ll = Infinity; for (let j = i - 8; j <= i; j++) { if (b[j].h > hh) hh = b[j].h; if (b[j].l < ll) ll = b[j].l; } const q = hh > ll ? 100 * (b[i].c - ll) / (hh - ll) : 50, z = q > 56 ? 1 : q < 49 ? -1 : st; if (z !== st) { if (st) flip[i] = z; st = z; } }
    dot[i] = st;
  }
  return { dot, flip, ma };
}
// v54: arah besar untuk kaedah zon + MA + dot. h1, h4 = candle yang SUDAH TUTUP. Pulang [{t: masa sah, d: arah dibenarkan (0 = tiada), b: dot besar, m4, m1, e2, d1, d4}]
// M1, M5, M15: dot besar = H1. M30, H1, H4: dot besar = H4. MA 120/360 H4 dan H1 (H4: MA H4 sahaja) serta harga lawan MA200 H1 mesti searah
const ZMTF = { 60: 1, 300: 1, 900: 1, 1800: 4, 3600: 4, 14400: 4 };
function zmdCtx(h1, h4, tfSec) {
  const big = ZMTF[tfSec]; if (!big) return [];
  const A1 = dotMa(h1), A4 = dotMa(h4), out = [], ev = []; let e = null, i = -1, j = -1; const E2 = h1.map((b, q) => { e = e == null ? b.c : e + (b.c - e) * 2 / 201; return q >= 400 ? (b.c > e ? 1 : -1) : 0; });
  h1.forEach(b => ev.push(b.t + 3600)); h4.forEach(b => ev.push(b.t + 14400)); ev.sort((a, b) => a - b);
  let pt = null;
  for (const t of ev) {
    if (t === pt) continue; pt = t;
    while (i + 1 < h1.length && h1[i + 1].t + 3600 <= t) i++; while (j + 1 < h4.length && h4[j + 1].t + 14400 <= t) j++;
    if (i < 0 || j < 0) continue;
    const m4 = A4.ma[j], m1 = A1.ma[i], e2 = E2[i], d1 = A1.dot[i], d4 = A4.dot[j], b = big === 1 ? d1 : d4, ok = m4 && b === m4 && e2 === m4 && (tfSec === 14400 || m1 === m4);
    out.push({ t, d: ok ? m4 : 0, b, m4, m1, e2, d1, d4 });
  }
  return out;
}
// v54: arah untuk scalping M5. m15, h1 = candle yang SUDAH TUTUP. Enam undi: MA 120/360, dot dan EMA200 pada H1; MA 120/360, dot dan EMA50 pada M15
// Pulang [{t: masa sah, v: enam undi (1 / -1), u: jumlah undi, b: sisi EMA50 M15 (syarat keluar), d: arah dibenarkan (sekurang-kurangnya 5 daripada 6)}]
function scalpCtx(m15, h1) {
  const em = (b, n) => { let e = null; return b.map(x => { e = e == null ? x.c : e + (x.c - e) * 2 / (n + 1); return x.c > e ? 1 : -1; }); };
  const A = dotMa(h1), B = dotMa(m15), E2 = em(h1, 200), E5 = em(m15, 50), out = []; let i = -1;
  const ev = [...new Set(h1.map(b => b.t + 3600).concat(m15.map(b => b.t + 900)))].sort((a, b) => a - b); let j = -1;
  for (const t of ev) {
    while (i + 1 < h1.length && h1[i + 1].t + 3600 <= t) i++; while (j + 1 < m15.length && m15[j + 1].t + 900 <= t) j++;
    if (i < 400 || j < 360) continue;
    const v = [A.ma[i], A.dot[i], E2[i], B.ma[j], B.dot[j], E5[j]], u = v.reduce((a, x) => a + x, 0), b = E5[j];
    out.push({ t, v, u, b, d: u * b >= 4 ? b : 0 });
  }
  return out;
}
// Candle TF besar yang baru tutup kadang-kadang lewat sampai: lengkapkan daripada M5 yang sudah tutup. c = candle tutup, s = saat TF
function isiTF(c, s, m5) {
  if (!c.length || !m5.length) return c; const T = m5[m5.length - 1].t + 300, dr = c[c.length - 1].t + s, o = c.filter(x => x.t + s <= T); let z = null;
  for (const b of m5) { if (b.t < dr) continue; const t = Math.floor(b.t / s) * s; if (t + s > T) break; if (!z || z.t !== t) o.push(z = { t, o: b.o, h: b.h, l: b.l, c: b.c }); else { z.h = Math.max(z.h, b.h); z.l = Math.min(z.l, b.l); z.c = b.c; } }
  return o;
}
// v54: pencetus scalping M5. b = candle M5 yang sudah tutup, C = scalpCtx. Hari ikut UTC (Ahad digabung ke Isnin)
// KUAT: M5 tutup melepasi high/low semalam atau julat Asia (00-07 UTC) buat kali pertama hari itu, semua 6 undi searah
// BIASA: jika belum ada signal hari itu, candle M5 berbadan besar (lebih 1.2 ATR) antara 07-18 UTC, sekurang-kurangnya 5 undi searah
function scalpSig(b, C) {
  const n = b.length, s = new Int8Array(n), raw = new Int8Array(n), kk = new Int8Array(n), w = new Array(n).fill(''); let D = null, days = 0, q = -1, at = null, sum = 0;
  let ah = null, al = null, h = -Infinity, l = Infinity, ph = null, pl = null, fa = 0, fp = 0, ada = false;
  for (let i = 0; i < n; i++) {
    const x = b[i], T = x.t + 300, c = x.c, H = Math.floor(x.t % 86400 / 3600), HT = Math.floor(T % 86400 / 3600); let d = Math.floor(x.t / 86400); const su = (d + 4) % 7 === 0; if (su) d++;
    const p = i ? b[i - 1].c : c, tr = Math.max(x.h, p) - Math.min(x.l, p); if (i < 14) { sum += tr; at = sum / (i + 1); } else at = (at * 13 + tr) / 14;
    if (d !== D) { if (D !== null && days > 1) { ph = h; pl = l; } D = d; days++; ah = al = null; h = -Infinity; l = Infinity; fa = fp = 0; ada = false; }   // hari pertama dalam data tidak penuh: tidak dikira
    let r = 0, nm = '';
    if (ph != null) {   // hari pertama dan kedua dalam data tidak dipakai: aras semalam belum diketahui
      if (su || H < 7) { ah = ah == null ? x.h : Math.max(ah, x.h); al = al == null ? x.l : Math.min(al, x.l); }
      else if (ah != null && H < 20) { if (c > ah && !(fa & 1)) { r = 1; nm = 'Tembus Asia tinggi'; fa |= 1; } else if (c < al && !(fa & 2)) { r = -1; nm = 'Tembus Asia rendah'; fa |= 2; } }
      if (c > ph && !(fp & 1)) { r = 1; nm = 'Tembus PDH'; fp |= 1; } else if (c < pl && !(fp & 2)) { r = -1; nm = 'Tembus PDL'; fp |= 2; }
    }
    h = Math.max(h, x.h); l = Math.min(l, x.l);
    while (C && q + 1 < C.length && C[q + 1].t <= T) q++; const z = C && q >= 0 ? C[q] : null;
    if (r && z && z.b === r && z.u * r >= 6) { s[i] = r; kk[i] = 1; w[i] = nm; raw[i] = r; ada = true; continue; }
    const m = c - x.o > 1.2 * at ? 1 : x.o - c > 1.2 * at ? -1 : 0;
    if (ph != null && !ada && m && HT >= 7 && HT < 18) { raw[i] = m; if (z && z.b === m && z.u * m >= 4) { s[i] = m; w[i] = 'Momentum M5'; ada = true; continue; } }
    if (r) raw[i] = r;
  }
  return { s, raw, k: kk, w, z: { ph, pl, ah, al, fa, fp, ada, day: D } };
}
function setupMatch(m, mode) {
  if (!m || !m.list || (m.type !== 'bbB' && m.type !== 'bbS')) return false;
  const modes = String(mode || 'off').split(',').map(x => x.trim()).filter(Boolean);   // boleh lebih dari satu: "lengkap,all3"
  if (modes.length > 1) return modes.some(x => setupMatch(m, x));
  switch (modes[0]) {
    case 're3': return m.list.includes('RE') && m.grade >= 3;
    case 'lengkap': return !!m.lengkap;
    case 'all3': return m.grade >= 3;
    case 'all': return true;
    default: return false;
  }
}
const SRC_NAME = { ema: 'EMA 5/13', re: 'RE BBMA', csa_ext: 'CSA selepas EXT', ema_re: 'EMA + RE', lengkap: 'BBMA lengkap', zmd: 'Zon + MA 120/360 + Dot', scm: 'Scalping M5' };
  // v53.13: swing high/low (2 candle kiri, 2 kanan) daripada candle yang sudah tutup; t = masa swing itu sah
  function swings(b, sec) {
    const r = [];
    for (let j = 2; j < b.length - 2; j++) { const n = [b[j - 2], b[j - 1], b[j + 1], b[j + 2]], t = b[j + 2].t + sec; if (n.every(x => x.h <= b[j].h)) r.push({ t, v: b[j].h, h: 1 }); if (n.every(x => x.l >= b[j].l)) r.push({ t, v: b[j].l, h: -1 }); }
    return r;
  }
  // v53.13: Tembus Swing D1. BUY bila candle M5 tutup atas swing high D1 terakhir dan H1 di atas EMA200 (SELL sebaliknya). SL 2 x ATR14 H1, TP sama jauh, keluar bila disentuh.
  // Setiap swing dipakai sekali, satu trade pada satu masa. m5, h1, d1 = candle yang sudah tutup. Candle H1 sebelum m5 bermula dipakai untuk tahu swing yang sudah ditembus.
  function swingBreak(m5, h1, d1) {
    const Q = swings(d1, 86400), HT = [], HD = [], HA = [], trades = []; let em = null, at = null, q = 0, h = -1, pos = null; const L = { 1: null, '-1': null };
    h1.forEach((b, i) => { const p = i ? h1[i - 1].c : b.c, tr = Math.max(b.h, p) - Math.min(b.l, p); em = em == null ? b.c : em + (b.c - em) * 2 / 201; at = at == null ? tr : at + (tr - at) / 14; HT.push(b.t + 3600); HD.push(b.c > em ? 1 : -1); HA.push(at); });
    const lv = (t, o) => { while (q < Q.length && Q[q].t <= t) { const z = Q[q++]; L[z.h] = (z.v - o) * z.h > 0 ? z.v : null; } };
    if (!m5.length) return { trades, pos, up: null, dn: null, trend: 0, atr: 0 };
    for (const b of h1) { if (b.t + 3600 > m5[0].t) break; lv(b.t, b.o); for (const d of [1, -1]) if (L[d] != null && (b.c - L[d]) * d > 0) L[d] = null; }
    for (const b of m5) {
      lv(b.t, b.o); while (h + 1 < HT.length && HT[h + 1] <= b.t + 300) h++;
      let ada = !!pos;
      if (pos) { const d = pos.d, sl = d > 0 ? b.l <= pos.sl : b.h >= pos.sl, tp = d > 0 ? b.h >= pos.tp : b.l <= pos.tp; if (sl || tp) { pos.res = sl ? 'sl' : 'tp'; pos.px = sl ? (d > 0 ? Math.min(b.o, pos.sl) : Math.max(b.o, pos.sl)) : pos.tp; pos.x = b.t + 300; pos = null; } }
      for (const d of [1, -1]) {
        if (L[d] == null || (b.c - L[d]) * d <= 0) continue;
        const v = L[d]; L[d] = null; if (ada || h < 250 || HD[h] !== d) continue;
        const R = 2 * HA[h]; pos = { t: b.t + 300, d, e: b.c, sl: b.c - d * R, tp: b.c + d * R, v, res: null }; trades.push(pos); ada = true;
      }
    }
    return { trades, pos, up: L[1], dn: L[-1], trend: h >= 0 ? HD[h] : 0, atr: h >= 0 ? HA[h] : 0 };
  }
  // v53.24: TREND H4 (emas): dot H4 baru (Stoch 9: 56/49) searah MA 120/360 H4 dan EMA200 H1. SL 3 x ATR14 H4 (bila disentuh); tiada TP, keluar bila dot H4 bertukar. Candle tutup sahaja
  function trendH4(h4, h1) {
    const HT = [], HD = [], trades = [], n = h4.length; let e = null, h = -1, at = null, f = 0, s = 0, st = 0, pos = null, last = null;
    h1.forEach(b => { e = e == null ? b.c : e + (b.c - e) * 2 / 201; HT.push(b.t + 3600); HD.push(b.c > e ? 1 : -1); });
    for (let i = 0; i < n; i++) {
      const b = h4[i], T = b.t + 14400, p = i ? h4[i - 1].c : b.c, tr = Math.max(b.h, p) - Math.min(b.l, p); let dot = 0, tutup = false;
      at = at == null ? tr : at + (tr - at) / 14; f += b.c - (i >= 120 ? h4[i - 120].c : 0); s += b.c - (i >= 360 ? h4[i - 360].c : 0);
      if (i >= 8) { let hh = -Infinity, ll = Infinity; for (let j = i - 8; j <= i; j++) { hh = Math.max(hh, h4[j].h); ll = Math.min(ll, h4[j].l); } const q = hh > ll ? 100 * (b.c - ll) / (hh - ll) : 50, z = q > 56 ? 1 : q < 49 ? -1 : st; if (z !== st) { if (st) dot = z; st = z; } }
      const ma = i >= 359 ? (f / 120 > s / 360 ? 1 : -1) : 0; while (h + 1 < HT.length && HT[h + 1] <= T) h++; const tn = h >= 400 ? HD[h] : 0;
      if (pos) { const d = pos.d; if (d > 0 ? b.l <= pos.sl : b.h >= pos.sl) { pos.res = 'sl'; pos.px = d > 0 ? Math.min(b.o, pos.sl) : Math.max(b.o, pos.sl); pos.x = T; pos = null; } else if (st === -d) { pos.res = 'dot'; pos.px = b.c; pos.x = T; pos = null; tutup = true; } }
      if (dot && !pos && !tutup && dot === ma && dot === tn) { pos = { t: T, d: dot, e: b.c, sl: b.c - dot * 3 * at, res: null }; trades.push(pos); }
      last = { t: T, dot: st, ma, trend: tn, atr: at };
    }
    return { trades, pos, last };
  }
g.WaddeySZ = { swings, swingBreak, trendH4, compute, dotMa, zmdCtx, ZMTF, scalpCtx, scalpSig, isiTF, DEF, setupMatch, SRC_NAME };
})(typeof window !== 'undefined' ? window : globalThis);
