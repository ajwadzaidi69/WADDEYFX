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

function run({ from = 1, to = 1e12, cap, scale, target = 0, slPct = 20, slAbs = 0, restart = false, label, mode = 'lama', D = null, hold = null, barSec = 60, rev = false, minit = false, flip = false, sz = null }) {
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
    const pts = (b.c >= b.o) !== rev ? [b.o, b.l, b.h, b.c] : [b.o, b.h, b.l, b.c], path = [];
    for (let k = 0; k < 3; k++) { const a = pts[k], z = pts[k + 1], n = Math.max(1, Math.round(Math.abs(z - a) / 0.1)); for (let s = 1; s <= n; s++) path.push(a + (z - a) * s / n); }
    // dot bertukar arah: tutup bakul pada harga buka candle baru
    if (flip && pos.length && (E5[i - 1] > E13[i - 1] ? 1 : -1) !== pos[0].d) { closeAll(b.o, 'flip'); lastClose = -1e9; }
    if (hold && pos.length && hold[i - 1] !== pos[0].d) { closeAll(b.o, 'flip'); lastClose = -1e9; }
    // mula bakul pada awal candle (arah dari candle tertutup sebelumnya)
    if (!pos.length && !dayDone && (!minit || barSec === 60 || Math.floor(M1[i - 1].t / barSec) !== Math.floor(b.t / barSec)) && (mode === 'dot' || b.t - lastClose >= 30)) {
      const p = M1[i - 1], dir = D ? D[i - 1] : E5[i - 1] > E13[i - 1] ? 1 : E5[i - 1] < E13[i - 1] ? -1 : 0;
      const ok = mode === 'dot' ? dir !== 0 && (!sz || sz[i - 1] === dir) : dir > 0 ? p.c > p.o && p.c >= E5[i - 1] : dir < 0 ? p.c < p.o && p.c <= E5[i - 1] : false;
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
    if (minit && pos.length && (i + 1 >= M1.length || Math.floor(M1[i + 1].t / barSec) !== Math.floor(b.t / barSec))) closeAll(b.c, 'minit');   // tutup di hujung setiap candle M1
    if (target > 0 && !dayDone && bal - dayStart >= target && !pos.length) { dayDone = true; targetDays++; }
  }
  if (pos.length) closeAll(M1[Math.min(to, M1.length) - 1].c, 'end');
  const bd = stat.blownDays;
  return { label, modal: cap, skala: scale, akhir: Math.round(bal), jumlahModalMasuk: dep, bersih: Math.round(bal - dep), hangus: stat.blown, purataHariHidup: bd.length ? +(bd.reduce((a, v) => a + v + 1, 0) / bd.length).toFixed(1) : null, hariCapaiSasaran: targetDays,
    bakul: stat.baskets, BUY: stat.bB, SELL: stat.bS, winPct: +(100 * stat.win / Math.max(1, stat.baskets)).toFixed(1), kenaSL: stat.slHits, purataSebakul: +((bal - dep) / Math.max(1, stat.baskets)).toFixed(2), tutupLubang: stat.gaps, dead };
}

const show = o => console.log('S', JSON.stringify(o));
// peraturan: EMA(n) menaik/menurun + candle tutup di atas/bawah garisan + EMA5/13 setuju. Candle TERTUTUP sahaja.
function rule(sec, len) {
  const bars = []; let c = null; M1.forEach((b, i) => { const t = b.t - b.t % sec; if (!c || c.t !== t) { c = { t, o: b.o, c: b.c, i0: i, i1: i }; bars.push(c); } else { c.c = b.c; c.i1 = i; } });
  let e = null, f = null, s = null, pe = null; const dirB = [], side = [];
  bars.forEach(b => { pe = e; const u = (p, n) => p == null ? b.c : p + (b.c - p) * 2 / (n + 1); e = u(e, len); f = u(f, 5); s = u(s, 13);
    side.push(b.c > e ? 1 : -1); dirB.push(pe != null && e > pe && b.c > e && f > s ? 1 : pe != null && e < pe && b.c < e && f < s ? -1 : 0); });
  const D = new Int8Array(M1.length), hold = new Int8Array(M1.length); let k = 0;
  M1.forEach((b, i) => { while (k < bars.length && bars[k].i1 <= i) k++; D[i] = k ? dirB[k - 1] : 0; hold[i] = k ? side[k - 1] : 0; });
  // ketepatan arah: candle berikutnya, tanpa basket dan tanpa spread
  let n = 0, ok = 0, sum = 0; for (let j = 1; j < bars.length; j++) { if (!dirB[j - 1] || bars[j].t - bars[j - 1].t !== sec) continue; const v = (bars[j].c - bars[j].o) * dirB[j - 1]; n++; if (v > 0) ok++; sum += v; }
  return { D, hold, acc: { n, betulPct: +(100 * ok / n).toFixed(1), purataPip: +(sum / n / PIP).toFixed(3) } };
}
const big = { cap: 1e8, scale: 1, slAbs: 800, mode: 'dot' }, t90 = M1[M1.length - 1].t - 90 * 86400, i90 = M1.findIndex(b => b.t >= t90);
const slim = o => ({ bersih: o.bersih, bakul: o.bakul, win: o.winPct, SL: o.kenaSL, sebakul: o.purataSebakul });
for (const len of [11, 50]) for (const [tf, sec] of [['M1', 60], ['M5', 300]]) {
  const { D, hold, acc } = rule(sec, len), nm = 'EMA' + len + ' ' + tf; show({ ARAH: nm, ...acc });
  const X = { 'TP/SL bakul': { D }, 'tutup bila candle lintas EMA': { D, hold }, 'tutup setiap candle': { D, minit: true, barSec: sec } };
  for (const x in X) { const o = { ...big, ...X[x] }; SPREAD = 0; const z = slim(run(o)); SPREAD = 0.25; const a = slim(run(o)), rv = slim(run({ ...o, rev: true })), old = slim(run({ ...o, to: i90 })), nw = slim(run({ ...o, from: i90 }));
    show({ BASKET: nm + ' | ' + x, tanpaSpread: z, spread25: a, laluanTerbalik: rv, sebelum90hari: old, akhir90hari: nw });
    for (const [cap, scale, target] of [[4000, 1, 0], [1000, 0.25, 0], [1000, 5, 1000]]) { const q = run({ mode: 'dot', ...X[x], cap, scale, target, restart: true }); show({ MODAL: cap, lot: scale, target, cara: nm + ' | ' + x, bersih: q.bersih, hangus: q.hangus, hidup: q.purataHariHidup, capai: q.hariCapaiSasaran, bakul: q.bakul, win: q.winPct }); }
    const w = []; for (let p = 1; p + 13000 < M1.length; p += 13800) w.push(run({ mode: 'dot', ...X[x], from: p, to: p + 13800, cap: 4000, scale: 1 }).bersih); show({ duaMinggu: nm + ' | ' + x, n: w.length, untung: w.filter(v => v > 0).length, terbaik: Math.max(...w) }); }
}
