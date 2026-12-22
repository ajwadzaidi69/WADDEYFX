// Ujian ketahanan v50 dengan data M1 Dukascopy setahun. Candle M5/M15/M30/H1/H4/D1 dibina dari M1.
// Setiap trade enjin disemak semula minit demi minit: mana kena dulu, TP atau SL (enjin kira TP dulu bila satu candle sentuh kedua-dua).
// Laporan: enjin lawan M1, kos 1x/2x, 90 hari terkunci, setting jiran, masuk lambat 1 candle, bulan terbaik dibuang.
const fs = require('fs'), zlib = require('zlib');
require('../signalzone/sz-engine.js');
const SZ = globalThis.WaddeySZ || global.WaddeySZ;
const M1 = JSON.parse(zlib.gunzipSync(fs.readFileSync(__dirname + '/m1.json.gz'))).map(b => ({ t: b[0], o: b[1], h: b[2], l: b[3], c: b[4] }));
const m1T = M1.map(b => b.t);
const idx1 = t => { let lo = 0, hi = m1T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (m1T[m] < t) lo = m + 1; else hi = m; } return lo; };
const TFS = { M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 }, HTF = { M5: 'H1', M15: 'H1', M30: 'H4', H1: 'H4' };
const agg = sec => { const out = []; let cur = null; for (const b of M1) { const k = b.t - b.t % sec; if (!cur || cur.t !== k) { cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c }; out.push(cur); } else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; } } return out; };
const data = {}; for (const tf of Object.keys(TFS)) { data[tf] = agg(TFS[tf]); data[tf].pop(); console.log(tf, data[tf].length); }
const a = 2 / 51; let e = null; const bias = []; data.D1.forEach(b => { e = e == null ? b.c : b.c * a + e * (1 - a); bias.push({ t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }); });
const htfOf = tf => { const hs = TFS[HTF[tf]], a5 = 2 / 6, a13 = 2 / 14; let e5 = null, e13 = null; return data[HTF[tf]].map(b => { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); return { t: b.t + hs, d: e5 > e13 ? 1 : e5 < e13 ? -1 : 0 }; }); };
const newsT = JSON.parse(fs.readFileSync(__dirname + '/newsT.json', 'utf8'));
const BASE = { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: true, bbwFilter: false, slStruct: false, beR: 0,
  pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, newsFilter: true, newsT };
const SPR = 0.3, rows = [], tEnd = M1[M1.length - 1].t, lockT = tEnd - 90 * 86400;
const SLS = [0.2, 0.3, 0.4, 0.5, 0.7], RRS = [0.8, 1.0, 1.2, 1.4];
for (const tf of ['M5', 'M15', 'M30', 'H1']) {
  const bars = data[tf], sec = TFS[tf], htf = htfOf(tf), C = bars.map(b => b.c), H = bars.map(b => b.h), L = bars.map(b => b.l);
  for (const slm of SLS) for (const rr of RRS) {
    const cfg = Object.assign({}, SZ.DEF, BASE, { tfSec: sec, htf, bias, slMult: slm, rr });
    const R = SZ.compute(bars, cfg, bars.length); const tr = []; let op = null;
    R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (op && op.res == null) { op.res = 'inv'; op.xk = x.k; } op = { k: x.k, t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tp: x.tp, res: null }; tr.push(op); }
      else if (op && op.res == null && ['tp', 'sl', 'be', 'inv'].includes(x.type)) { op.res = x.type; op.xk = x.k; } });
    const done = tr.filter(o => o.res != null && Number.isFinite(o.tp));
    let amb = 0;
    const walk = (o, e0, from, risk) => { const stopT = o.res === 'inv' ? bars[o.xk].t + sec : Infinity;
      for (let q = from; q < M1.length && m1T[q] < stopT && q < from + 60 * 24 * 20; q++) { const b = M1[q];
        if (o.d > 0 ? b.l <= o.sl : b.h >= o.sl) return (o.sl - e0) * o.d; if (o.d > 0 ? b.h >= o.tp : b.l <= o.tp) return (o.tp - e0) * o.d; }
      return o.res === 'inv' ? (C[o.xk] - e0) * o.d : null; };
    const res = done.map(o => {
      const risk = Math.abs(o.e - o.sl), eng = o.res === 'tp' ? Math.abs(o.tp - o.e) : o.res === 'sl' ? -risk : o.res === 'inv' ? (C[o.xk] - o.e) * o.d : 0;
      const xb = o.xk; if ((o.res === 'tp' || o.res === 'sl') && (o.d > 0 ? H[xb] >= o.tp && L[xb] <= o.sl : L[xb] <= o.tp && H[xb] >= o.sl)) amb++;
      let j = idx1(o.t), endT = o.t + sec, fill = -1;
      for (; j < M1.length && m1T[j] < endT; j++) if (o.d > 0 ? M1[j].l <= o.e : M1[j].h >= o.e) { fill = j; break; }
      if (fill < 0) fill = idx1(o.t);
      let m1r = (o.d > 0 ? M1[fill].l <= o.sl : M1[fill].h >= o.sl) ? -risk : walk(o, o.e, fill + 1, risk);
      if (m1r == null) m1r = eng;
      // masuk lambat 1 candle TF: harga tutup candle isi, SL/TP sama
      const lk = idx1(endT) , le = C[o.k]; let late = null;
      if ((le - o.sl) * o.d > 0 && (o.tp - le) * o.d > 0) late = walk(o, le, lk, risk);
      return { t: o.t, eng, m1: m1r, late }; });
    const st = (arr, key, spr = SPR) => { const n = arr.length, w = arr.filter(r => r[key] > 0).length; let cu = 0, pk = 0, dd = 0; arr.forEach(r => { cu += r[key] - spr; pk = Math.max(pk, cu); dd = Math.max(dd, pk - cu); }); return { n, win: n ? +(100 * w / n).toFixed(1) : 0, net: +cu.toFixed(0), dd: +dd.toFixed(0) }; };
    const byM = {}; res.forEach(r => { const m = new Date(r.t * 1000).toISOString().slice(0, 7); byM[m] = (byM[m] || 0) + r.m1 - SPR; });
    const mv = Object.entries(byM).sort((x, y) => y[1] - x[1]);
    const row = { tf, sl: slm, rr, amb, engine: st(res, 'eng'), m1: st(res, 'm1'), m1x2: st(res, 'm1', 0.6), m1old: st(res.filter(r => r.t < lockT), 'm1'), m1lock: st(res.filter(r => r.t >= lockT), 'm1'),
      late: st(res.filter(r => r.late != null), 'late'), lateMiss: res.filter(r => r.late == null).length,
      months: mv.length, posM: mv.filter(x => x[1] > 0).length, bestM: mv.length ? [mv[0][0], +mv[0][1].toFixed(0)] : null, noBest: mv.length ? +(mv.slice(1).reduce((s, x) => s + x[1], 0)).toFixed(0) : 0,
      byM: Object.fromEntries(Object.entries(byM).map(([k, v]) => [k, +v.toFixed(0)])) };
    rows.push(row); console.log('R', JSON.stringify(row));
  }
}
console.log('HASIL_JSON_MULA'); console.log(JSON.stringify({ from: M1[0].t, to: tEnd, lockT, rows })); console.log('HASIL_JSON_TAMAT');
