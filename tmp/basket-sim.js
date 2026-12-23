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
const PIP = 0.1, SPREAD = 0.25;   // spread emas 2.5 pip
// EMA M1 pada candle tertutup
const a5 = 2 / 6, a13 = 2 / 14; let e5 = null, e13 = null; const E5 = [], E13 = [];
for (const b of M1) { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); E5.push(e5); E13.push(e13); }
const nearNews = t => newsT.some(n => Math.abs(n - t) <= 1800);
const dayOf = t => Math.floor((t + 8 * 3600) / 86400);   // hari ikut waktu Malaysia

function run({ from = 1, to = 1e12, cap, scale, target = 0, slPct = 20, restart = false, label }) {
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
    // mula bakul pada awal candle (arah dari candle tertutup sebelumnya)
    if (!pos.length && !dayDone && b.t - lastClose >= 30) {
      const p = M1[i - 1], dir = E5[i - 1] > E13[i - 1] ? 1 : E5[i - 1] < E13[i - 1] ? -1 : 0;
      const ok = dir > 0 ? p.c > p.o && p.c >= E5[i - 1] : dir < 0 ? p.c < p.o && p.c <= E5[i - 1] : false;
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
      if (slPct > 0 && v <= -bal * slPct / 100) { closeAll(px, 'sl'); lastClose = b.t; break; }
      if (target > 0 && eq - dayStart >= target) { closeAll(px, 'day'); lastClose = b.t; dayDone = true; targetDays++; break; }
      if (pos.length < 10) { const last = pos[pos.length - 1], mv = (px - (last.e - last.d * SPREAD)) * last.d / PIP;
        if (mv <= -3 || mv >= 3) pos.push({ d: last.d, e: px + last.d * SPREAD, l: lotNext() }); }
    }
    if (target > 0 && !dayDone && bal - dayStart >= target && !pos.length) { dayDone = true; targetDays++; }
  }
  if (pos.length) closeAll(M1[Math.min(to, M1.length) - 1].c, 'end');
  const bd = stat.blownDays;
  return { label, modal: cap, skala: scale, akhir: Math.round(bal), jumlahModalMasuk: dep, bersih: Math.round(bal - dep), hangus: stat.blown, purataHariHidup: bd.length ? +(bd.reduce((a, v) => a + v + 1, 0) / bd.length).toFixed(1) : null, hariCapaiSasaran: targetDays,
    bakul: stat.baskets, BUY: stat.bB, SELL: stat.bS, winPct: +(100 * stat.win / Math.max(1, stat.baskets)).toFixed(1), kenaSL: stat.slHits, tutupLubang: stat.gaps, dead };
}
const out = [];
console.log('M1', M1.length, new Date(M1[0].t * 1000).toISOString().slice(0, 10), new Date(M1[M1.length - 1].t * 1000).toISOString().slice(0, 10));
const nd = new Set(M1.map(b => dayOf(b.t))).size; console.log('S hari data', nd, 'fail gagal', bad.length, bad.join(','));
const show = o => console.log('S', JSON.stringify(o));
show(run({ cap: 4000, scale: 1, restart: true, label: 'A 4000 lot asal' }));
show(run({ cap: 1000, scale: 0.25, restart: true, label: 'B 1000 lot x0.25' }));
for (const sc of [1, 2, 5, 10]) show(run({ cap: 1000, scale: sc, target: 1000, restart: true, label: 'C 1000 sasaran 1000 lot x' + sc }));
// A dimulakan semula setiap 2 minggu: berapa kerap ujian pendek nampak cantik?
const w = []; for (let a = 1; a + 13000 < M1.length; a += 13800) w.push(run({ from: a, to: a + 13800, cap: 4000, scale: 1, label: 'w' }));
show({ tingkap2minggu: w.length, untung: w.filter(x => x.bersih > 0).length, hangus: w.filter(x => x.dead).length, bersih: w.map(x => x.bersih) });
