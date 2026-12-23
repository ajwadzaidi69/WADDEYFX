// Simulasi Waddey Basket EA v1.00 atas data M1 Dukascopy setahun.
// Laluan harga dalam setiap candle M1: open -> low -> high -> close (candle hijau) atau open -> high -> low -> close (merah), langkah 0.1.
// Unit akaun: 0.01 lot = 1 unit setiap $1 pergerakan emas (sama dengan USC dalam akaun cent, atau USD dalam akaun standard).
const fs = require('fs'), zlib = require('zlib');
const raw = [], bad = [];
for (const f of fs.readdirSync('parts')) { const j = JSON.parse(fs.readFileSync('parts/' + f, 'utf8')); raw.push(...j.c); bad.push(...j.bad); }
raw.sort((a, b) => a[0] - b[0]);
const M1 = raw.map(b => ({ t: b[0], o: b[1], h: b[2], l: b[3], c: b[4] }));
const newsT = JSON.parse(fs.readFileSync(__dirname + '/newsT.json', 'utf8'));
const LOTS = [0.03, 0.05, 0.09, 0.07, 0.03, 0.05, 0.08, 0.10, 0.04, 0.06];
const PIP = 0.1; let SPREAD = 0.25;   // spread emas 2.5 pip
// EMA M1 pada candle tertutup
const a5 = 2 / 6, a13 = 2 / 14; let e5 = null, e13 = null; const E5 = [], E13 = [];
for (const b of M1) { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); E5.push(e5); E13.push(e13); }
const nearNews = t => newsT.some(n => Math.abs(n - t) <= 1800);
const dayOf = t => Math.floor((t + 8 * 3600) / 86400);   // hari ikut waktu Malaysia

function run({ from = 1, to = 1e12, cap, scale, target = 0, slPct = 20, slAbs = 0, restart = false, label, mode = 'lama', minit = false, flip = false, sz = null, main = null, rev = false }) {
  let dep = cap, dead = false, targetDays = 0, bal = cap, pos = [], li = 0, peak = 0, lastClose = -1e9, day = -1, dayStart = cap, dayDone = false;
  const stat = { label, cap, scale, target, baskets: 0, bB: 0, bS: 0, win: 0, loss: 0, blown: 0, blownDays: [], days: {}, worstFloat: 0, slHits: 0, maxLots: 0, gaps: 0 };
  let runStartDay = null;
  const lotNext = () => Math.max(0.01, Math.round(LOTS[li++ % LOTS.length] * scale * 100) / 100);
  const pnl = px => pos.reduce((s, p) => s + (px - p.e) * p.d * p.l * 100, 0);
  const closeAll = (px, why) => { const v = pnl(px); bal += v; stat.baskets++; if (v >= 0) stat.win++; else stat.loss++; if (why === 'sl') stat.slHits++; pos = []; peak = 0; return v; };
  for (let i = from; i < Math.min(to, M1.length); i++) {
    // hangus: baki kurang 10% modal. Rekod, kemudian tambah modal baru esok (jika restart)
    if (!pos.length && bal < cap * 0.1) { stat.blown++; stat.blownDays.push(dayOf(M1[i].t) - runStartDay); if (!restart) { dead = true; break; } bal += cap; dep += cap; dayStart = bal; dayDone = true; day = dayOf(M1[i].t); runStartDay = day + 1; }
    const b = M1[i], d0 = dayOf(b.t);
    // lubang data (lebih 30 minit tanpa candle): tutup bakul pada harga terakhir sebelum lubang
    if (pos.length && b.t - M1[i - 1].t > 1800) { closeAll(M1[i - 1].c, 'gap'); stat.gaps++; lastClose = M1[i - 1].t; }
    if (d0 !== day) { if (day >= 0) stat.days[day] = bal - dayStart; day = d0; dayStart = bal; dayDone = false; if (runStartDay == null) runStartDay = d0; }
    // laluan harga candle ini
    const pts = b.c >= b.o ? [b.o, b.l, b.h, b.c] : [b.o, b.h, b.l, b.c], path = [];
    for (let k = 0; k < 3; k++) { const a = pts[k], z = pts[k + 1], n = Math.max(1, Math.round(Math.abs(z - a) / 0.1)); for (let s = 1; s <= n; s++) path.push(a + (z - a) * s / n); }
    // dot bertukar arah: tutup bakul pada harga buka candle baru
    if (flip && pos.length && (E5[i - 1] > E13[i - 1] ? 1 : -1) !== pos[0].d) { closeAll(b.o, 'flip'); lastClose = -1e9; }
    // mula bakul pada awal candle (arah dari candle tertutup sebelumnya)
    if (!pos.length && !dayDone && (mode === 'dot' || b.t - lastClose >= 30)) {
      const p = M1[i - 1], dir = (rev ? -1 : 1) * (E5[i - 1] > E13[i - 1] ? 1 : E5[i - 1] < E13[i - 1] ? -1 : 0);
      const ok = mode === 'dot' ? dir !== 0 && (!main || main[i - 1] === dir) && (!sz || sz[i - 1] === dir) : dir > 0 ? p.c > p.o && p.c >= E5[i - 1] : dir < 0 ? p.c < p.o && p.c <= E5[i - 1] : false;
      if (ok && !nearNews(b.t)) { li = 0; for (let k = 0; k < 3; k++) pos.push({ d: dir, e: b.o + dir * SPREAD, l: lotNext() }); if (dir > 0) stat.bB++; else stat.bS++; }
    }
    for (const px of path) {
      if (!pos.length) break;
      const lots = pos.reduce((s, p) => s + p.l, 0), v = pnl(px), eq = bal + v;
      stat.maxLots = Math.max(stat.maxLots, lots);
      if (v < 0) stat.worstFloat = Math.min(stat.worstFloat, v / Math.max(1, bal));
      if (eq <= 0) { bal = 0; pos = []; stat.baskets++; stat.loss++; break; }   // margin habis
      const tgt = Math.max(1, 10 * PIP * lots * 100);
      if (v >= tgt) { closeAll(px, 'tp'); lastClose = b.t; break; }
      if (v >= 15 * PIP * lots * 100) peak = Math.max(peak, v);
      if (peak > 0 && v <= peak * 0.65) { closeAll(px, 'trail'); lastClose = b.t; break; }
      if (slAbs > 0 ? v <= -slAbs : slPct > 0 && v <= -bal * slPct / 100) { closeAll(px, 'sl'); lastClose = b.t; break; }
      if (target > 0 && eq - dayStart >= target) { closeAll(px, 'day'); lastClose = b.t; dayDone = true; targetDays++; break; }
      if (pos.length < 10) { const last = pos[pos.length - 1], mv = (px - (last.e - last.d * SPREAD)) * last.d / PIP;
        if (mv <= -3 || mv >= 3) pos.push({ d: last.d, e: px + last.d * SPREAD, l: lotNext() }); }
    }
    if (minit && pos.length) closeAll(b.c, 'minit');   // tutup di hujung setiap candle M1
    if (target > 0 && !dayDone && bal - dayStart >= target && !pos.length) { dayDone = true; targetDays++; }
  }
  if (pos.length) closeAll(M1[Math.min(to, M1.length) - 1].c, 'end');
  const bd = stat.blownDays;
  return { label, modal: cap, skala: scale, akhir: Math.round(bal), jumlahModalMasuk: dep, bersih: Math.round(bal - dep), hangus: stat.blown, purataHariHidup: bd.length ? +(bd.reduce((a, v) => a + v + 1, 0) / bd.length).toFixed(1) : null, hariCapaiSasaran: targetDays,
    bakul: stat.baskets, BUY: stat.bB, SELL: stat.bS, winPct: +(100 * stat.win / Math.max(1, stat.baskets)).toFixed(1), kenaSL: stat.slHits, purataSebakul: +((bal - dep) / Math.max(1, stat.baskets)).toFixed(2), tutupLubang: stat.gaps, dead };
}

require('../signalzone/sz-engine.js'); const SZ = globalThis.WaddeySZ;
// posisi Signal Zone v50 M5 yang diketahui pada penutup setiap candle M1 (tiada intai masa depan)
const TFS = { M5: 300, H1: 3600, D1: 86400 }, data = {};
for (const k in TFS) { const o = []; let c = null; for (const b of M1) { const t = b.t - b.t % TFS[k]; if (!c || c.t !== t) { c = { t, o: b.o, h: b.h, l: b.l, c: b.c }; o.push(c); } else { c.h = Math.max(c.h, b.h); c.l = Math.min(c.l, b.l); c.c = b.c; } } data[k] = o; }
let e = null; const bias = data.D1.map(b => { e = e == null ? b.c : b.c * 2 / 51 + e * 49 / 51; return { t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }; });
let x5 = null, x13 = null; const htf = data.H1.map(b => { x5 = x5 == null ? b.c : b.c * a5 + x5 * (1 - a5); x13 = x13 == null ? b.c : b.c * a13 + x13 * (1 - a13); return { t: b.t + 3600, d: x5 > x13 ? 1 : -1 }; });
const cfg = Object.assign({}, SZ.DEF, { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: true, bbwFilter: false, slStruct: false, beR: 0, pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, newsFilter: true, newsT, rr: 1, slMult: 0.3, tfSec: 300, htf, bias });
const R = SZ.compute(data.M5, cfg, data.M5.length), ev = [];
R.marks.forEach(m => { if (m.type === 'buy' || m.type === 'sell') ev.push([m.t + 300, m.type === 'buy' ? 1 : -1]); else if (['tp', 'sl', 'be', 'inv'].includes(m.type)) ev.push([m.t + 300, 0]); });
let q = 0, cur = 0; const SZP = M1.map(b => { while (q < ev.length && ev[q][0] <= b.t + 60) cur = ev[q++][1]; return cur; });
const show = o => console.log('S', JSON.stringify(o));
show({ m1: M1.length, dari: new Date(M1[0].t * 1000), hingga: new Date(M1[M1.length - 1].t * 1000), hari: new Set(M1.map(b => dayOf(b.t))).size, minitAdaSignalM5: SZP.filter(v => v).length });

const emaS = (C, n) => { const k = 2 / (n + 1); let e = C[0]; return C.map(v => e = v * k + e * (1 - k)); };
const C1 = M1.map(b => b.c), e11 = emaS(C1, 11), e50 = emaS(C1, 50);
const s11 = e11.map((v, i) => i ? Math.sign(v - e11[i - 1]) : 0), s50 = e50.map((v, i) => i ? Math.sign(v - e50[i - 1]) : 0);
const C5 = data.M5.map(b => b.c), f5 = emaS(C5, 5), f13 = emaS(C5, 13), f11 = emaS(C5, 11);
let z = -1; const m5tr = [], m5s11 = []; for (const b of M1) { while (z + 1 < data.M5.length && data.M5[z + 1].t + 300 <= b.t + 60) z++; m5tr.push(z < 0 ? 0 : Math.sign(f5[z] - f13[z])); m5s11.push(z < 1 ? 0 : Math.sign(f11[z] - f11[z - 1])); }
const V = { 'EMA11 M1 + sah 5/13': { mode: 'dot', main: s11 }, 'EMA11 M5 + sah 5/13 M1': { mode: 'dot', main: m5s11 }, 'EMA50 M1 + sah 5/13': { mode: 'dot', main: s50 }, 'trend M5 + sah 5/13 M1': { mode: 'dot', main: m5tr }, 'dot TERBALIK (kawalan)': { mode: 'dot', rev: true } };
for (const k of Object.keys(V)) if (!V[k].rev) V[k + ', tutup setiap minit'] = { ...V[k], minit: true };
for (const k in V) for (const sp of [0, 0.25]) { SPREAD = sp; show(run({ ...V[k], cap: 1e8, scale: 1, slAbs: 800, label: 'TETAP spread ' + sp * 10 + ' | ' + k })); }
SPREAD = 0.25;
for (const k in V) { const o = run({ ...V[k], cap: 4000, scale: 1, restart: true, label: 'MODAL 4000 | ' + k }), w = []; for (let a = 1; a + 13000 < M1.length; a += 13800) w.push(run({ ...V[k], from: a, to: a + 13800, cap: 4000, scale: 1, label: 'w' }));
  show({ label: o.label, bersih: o.bersih, hangus: o.hangus, purataHariHidup: o.purataHariHidup, winPct: o.winPct, bakul: o.bakul, duaMingguUntung: w.filter(x => x.bersih > 0).length + '/' + w.length }); }
