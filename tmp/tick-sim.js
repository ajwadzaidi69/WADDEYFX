// Simulasi basket atas tick bid/ask sebenar (tiada andaian laluan harga)
const fs = require('fs'); const wk = process.argv[2];
let X; if (process.argv[3] === 'rawak') { const N = 400000; X = new Float64Array(N * 3); let p = 3600; for (let i = 0; i < N; i++) { p += (Math.random() < .5 ? -1 : 1) * .05; X[i * 3] = 1.79e9 + i; X[i * 3 + 1] = p - .1; X[i * 3 + 2] = p + .1; } }
else { const b = fs.readFileSync('ticks.bin'); X = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
const N = X.length / 3, LOTS = [0.03, 0.05, 0.09, 0.07, 0.03, 0.05, 0.08, 0.10, 0.04, 0.06];
if (N < 5000) { console.log('W', JSON.stringify({ wk, tiada: true })); process.exit(0); }
let sp = 0; for (let i = 0; i < N; i++) sp += X[i * 3 + 2] - X[i * 3 + 1];
// arah pada setiap candle M1 (indeks minit), dari candle tertutup sahaja
function dirs(sec, len, dot) {
  const m = new Map(); let k = -1, c = 0, e = null, f = null, s = null, pe = null, n = 0;
  const fin = () => { pe = e; const u = (p, q) => p == null ? c : p + (c - p) * 2 / (q + 1); e = u(e, len); f = u(f, 5); s = u(s, 13); n++;
    const x = f > s ? 1 : f < s ? -1 : 0, d = dot ? x : x > 0 && e > pe && c > e ? 1 : x < 0 && e < pe && c < e ? -1 : 0;
    return { d: n > 30 ? d : 0, side: dot ? x : c > e ? 1 : -1 }; };
  let last = { d: 0, side: 0 }, min = -1;
  for (let i = 0; i < N; i++) { const t = X[i * 3], b = Math.floor(t / sec); if (b !== k) { if (k >= 0) last = fin(); k = b; } c = X[i * 3 + 1]; const q = Math.floor(t / 60); if (q !== min) { min = q; m.set(q, last); } }
  return m;
}
function run({ D, flip, each, sec, cap, scale, slAbs, target = 0, mid, inv }) {
  let bal = cap, pos = [], li = 0, peak = 0, min = -1, bar = -1, sum = 0, day = -1, ds = cap, done = false, hit = 0, blown = 0, dep = cap; const st = { n: 0, w: 0, sl: 0 };
  let L = 0, LE = 0, dir = 0, last = 0;
  const lot = () => Math.max(.01, Math.round(LOTS[li++ % 10] * scale * 100) / 100);
  const add = (d, px) => { const l = lot(); pos.push(l); L += l; LE += l * px; last = px; dir = d; };
  const close = v => { bal += v; st.n++; if (v >= 0) st.w++; pos = []; L = LE = 0; peak = 0; };
  for (let i = 0; i < N; i++) {
    const t = X[i * 3]; let B = X[i * 3 + 1], A = X[i * 3 + 2]; if (mid) A = B = (A + B) / 2;
    const m = Math.floor(t / 60), nb = m !== min; let v = 0;
    const dd = Math.floor(t / 86400); if (dd !== day) { day = dd; ds = bal; done = false; }
    if (pos.length) { const px = dir > 0 ? B : A; v = (px * L - LE) * dir * 100;
      if (bal + v <= 0) { close(-bal); }
      else if (nb && each && Math.floor(t / sec) !== bar) close(v);
      else if (nb && flip && D.get(m).side === -dir * (inv ? -1 : 1)) close(v);
      else if (v >= Math.max(1, 100 * L)) { close(v); min = m; continue; }
      else { if (v >= 150 * L) peak = Math.max(peak, v);
        if (peak > 0 && v <= peak * .65) { close(v); min = m; continue; }
        if (slAbs ? v <= -slAbs : v <= -bal * .2) { st.sl++; close(v); min = m; continue; }
        if (target && !done && bal + v - ds >= target) { close(v); done = true; hit++; min = m; continue; }
        if (pos.length < 10) { const q = dir > 0 ? A : B; if (Math.abs(q - last) >= .3 - 1e-9) add(dir, q); }
        min = m; continue; } }
    if (!nb) continue; min = m;
    if (bal < cap * .1) { blown++; bal += cap; dep += cap; ds = bal; done = true; continue; }
    if (target && !done && bal - ds >= target) { done = true; hit++; } if (done) continue;
    let d = D.get(m).d; if (inv) d = -d; if (!d) continue; if (each && Math.floor(t / sec) === bar) continue; bar = Math.floor(t / sec);
    li = 0; peak = 0; for (let k = 0; k < 3; k++) add(d, d > 0 ? A : B);
  }
  if (pos.length) { const px = dir > 0 ? X[N * 3 - 2] : X[N * 3 - 1]; close((px * L - LE) * dir * 100); }
  return { net: Math.round(bal - dep), n: st.n, w: st.w, sl: st.sl, blown, hit };
}
const out = { wk, tick: N, spreadPip: +(sp / N * 10).toFixed(2), r: {} };
const M = { 'Dot M1': [dirs(60, 11, true), 60], 'EMA11 M1': [dirs(60, 11), 60], 'EMA11 M5': [dirs(300, 11), 300] };
for (const k in M) for (const [x, o] of [['TP/SL', {}], ['tutup bila tukar', { flip: true }], ['tutup setiap candle', { each: true }]]) {
  const c = { D: M[k][0], sec: M[k][1], ...o };
  out.r[k + ' | ' + x] = { mid: run({ ...c, cap: 1e8, scale: 1, slAbs: 800, mid: true }), tetap: run({ ...c, cap: 1e8, scale: 1, slAbs: 800 }), lawan: run({ ...c, cap: 1e8, scale: 1, slAbs: 800, inv: true }), c4000: run({ ...c, cap: 4000, scale: 1 }), c1000: run({ ...c, cap: 1000, scale: .25 }), c1000x5: run({ ...c, cap: 1000, scale: 5, target: 1000 }) };
}
console.log('W', JSON.stringify(out));
