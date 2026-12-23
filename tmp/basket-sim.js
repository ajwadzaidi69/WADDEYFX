// Simulasi Waddey Basket EA v1.00 atas data M1 Dukascopy setahun.
// Laluan harga dalam setiap candle M1: open -> low -> high -> close (candle hijau) atau open -> high -> low -> close (merah), langkah 0.1.
// Unit akaun: 0.01 lot = 1 unit setiap $1 pergerakan emas (sama dengan USC dalam akaun cent, atau USD dalam akaun standard).
const fs = require('fs'), zlib = require('zlib');
const M1 = JSON.parse(zlib.gunzipSync(fs.readFileSync(__dirname + '/m1.json.gz'))).map(b => ({ t: b[0], o: b[1], h: b[2], l: b[3], c: b[4] }));
const newsT = JSON.parse(fs.readFileSync(__dirname + '/newsT.json', 'utf8'));
const LOTS = [0.03, 0.05, 0.09, 0.07, 0.03, 0.05, 0.08, 0.10, 0.04, 0.06];
const PIP = 0.1, SPREAD = 0.25;   // spread emas 2.5 pip
// EMA M1 pada candle tertutup
const a5 = 2 / 6, a13 = 2 / 14; let e5 = null, e13 = null; const E5 = [], E13 = [];
for (const b of M1) { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); E5.push(e5); E13.push(e13); }
const nearNews = t => newsT.some(n => Math.abs(n - t) <= 1800);
const dayOf = t => Math.floor((t + 8 * 3600) / 86400);   // hari ikut waktu Malaysia

function run({ cap, scale, target = 0, slPct = 20, restart = false, label }) {
  let bal = cap, pos = [], li = 0, peak = 0, lastClose = -1e9, day = -1, dayStart = cap, dayDone = false;
  const stat = { label, cap, scale, target, baskets: 0, bB: 0, bS: 0, win: 0, loss: 0, blown: 0, blownDays: [], days: {}, worstFloat: 0, slHits: 0, maxLots: 0, gaps: 0 };
  let runStartDay = null;
  const lotNext = () => Math.max(0.01, Math.round(LOTS[li++ % LOTS.length] * scale * 100) / 100);
  const pnl = px => pos.reduce((s, p) => s + (px - p.e) * p.d * p.l * 100, 0);
  const closeAll = (px, why) => { const v = pnl(px); bal += v; stat.baskets++; if (v >= 0) stat.win++; else stat.loss++; if (why === 'sl') stat.slHits++; pos = []; peak = 0; return v; };
  for (let i = 1; i < M1.length; i++) {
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
      if (eq <= 0) {   // akaun hangus
        bal = 0; pos = []; stat.blown++; stat.blownDays.push(d0 - runStartDay);
        if (!restart) { stat.days[day] = bal - dayStart; return finish(stat, bal); }
        bal = cap; dayStart = cap; runStartDay = d0 + 1; dayDone = true; break;
      }
      const tgt = Math.max(1, 10 * PIP * lots * 100);
      if (v >= tgt) { closeAll(px, 'tp'); lastClose = b.t; break; }
      if (v >= 15 * PIP * lots * 100) peak = Math.max(peak, v);
      if (peak > 0 && v <= peak * 0.65) { closeAll(px, 'trail'); lastClose = b.t; break; }
      if (slPct > 0 && v <= -bal * slPct / 100) { closeAll(px, 'sl'); lastClose = b.t; break; }
      if (target > 0 && eq - dayStart >= target) { closeAll(px, 'day'); lastClose = b.t; dayDone = true; break; }
      if (pos.length < 10) { const last = pos[pos.length - 1], mv = (px - (last.e - last.d * SPREAD)) * last.d / PIP;
        if (mv <= -3 || mv >= 3) pos.push({ d: last.d, e: px + last.d * SPREAD, l: lotNext() }); }
    }
    if (target > 0 && !dayDone && bal - dayStart >= target && !pos.length) dayDone = true;
  }
  stat.days[day] = bal - dayStart;
  return finish(stat, bal);
}
function finish(s, bal) {
  const dv = Object.values(s.days).filter(v => v !== 0 || true), act = Object.entries(s.days).filter(([d, v]) => v !== 0).map(([d, v]) => v).sort((a, b) => a - b);
  const med = act.length ? act[act.length >> 1] : 0;
  return { label: s.label, modal: s.cap, skala: s.scale, sasaran: s.target, akhir: Math.round(bal), hari: act.length, purataHari: act.length ? Math.round(act.reduce((a, v) => a + v, 0) / act.length) : 0, medianHari: Math.round(med),
    hariTerbaik: Math.round(act[act.length - 1] || 0), hariTerburuk: Math.round(act[0] || 0), hariCapaiSasaran: s.target ? act.filter(v => v >= s.target * 0.99).length : null,
    bakul: s.baskets, bakulBUY: s.bB, bakulSELL: s.bS, menang: s.win, kalah: s.loss, kenaHadRugi: s.slHits, hangus: s.blown, hariSebelumHangus: s.blownDays, floatTerburukPct: Math.round(s.worstFloat * 1000) / 10, lotMaks: Math.round(s.maxLots * 100) / 100, tutupLubang: s.gaps };
}
const out = [];
console.log('M1', M1.length, new Date(M1[0].t * 1000).toISOString().slice(0, 10), new Date(M1[M1.length - 1].t * 1000).toISOString().slice(0, 10));
out.push(run({ cap: 4000, scale: 1, restart: true, label: 'A: 4000, lot asal (macam ujian kamu), isi semula bila hangus' }));
out.push(run({ cap: 1000, scale: 0.25, restart: true, label: 'B: 1000 USC, risiko sama, isi semula bila hangus' }));
for (const sc of [1, 2, 5, 10]) out.push(run({ cap: 1000, scale: sc, target: 1000, restart: true, label: `C: 1000 USC, sasaran 1000/hari, lot x${sc} (isi semula 1000 bila hangus)` }));
out.forEach(o => { o.hariSebelumHangus = o.hariSebelumHangus.length ? { bil: o.hariSebelumHangus.length, purata: +(o.hariSebelumHangus.reduce((a, v) => a + v, 0) / o.hariSebelumHangus.length).toFixed(1), maks: Math.max(...o.hariSebelumHangus) } : null; console.log('S', JSON.stringify(o)); });
