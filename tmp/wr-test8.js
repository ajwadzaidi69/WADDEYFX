// Semak "TP dulu" enjin: bila satu candle sentuh TP dan SL, guna candle M1 di dalamnya untuk tahu mana kena dulu.
// Juga mula kira dari minit order diisi (bukan candle selepasnya). Bandingkan v50 dengan kaedah lama dan beberapa jiran.
const fs = require('fs');
require('../signalzone/sz-engine.js');
const SZ = globalThis.WaddeySZ || global.WaddeySZ;
const ENDPOINTS = ['wss://api.derivws.com/trading/v1/options/ws/public', 'wss://ws.derivws.com/websockets/v3?app_id=1089'];
const SYMBOL = 'frxXAUUSD', TFS = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 }, HTF = { M5: 'H1', M15: 'H1', M30: 'H4', H1: 'H4' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws = null, pend = new Map(), id = 1;
const connect = url => new Promise((res, rej) => { const s = new WebSocket(url); const t = setTimeout(() => { try { s.close(); } catch (e) {} rej(new Error('timeout')); }, 10000);
  s.onopen = () => { clearTimeout(t); res(s); }; s.onerror = () => { clearTimeout(t); rej(new Error('gagal')); }; });
async function open() { for (const u of ENDPOINTS) { try { ws = await connect(u); break; } catch (e) { ws = null; } } if (!ws) throw new Error('tiada sambungan');
  ws.onmessage = ev => { let m; try { m = JSON.parse(String(ev.data)); } catch (e) { return; } const p = pend.get(m.req_id); if (!p) return; pend.delete(m.req_id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m); };
  ws.onclose = () => { ws = null; for (const p of pend.values()) p.reject(new Error('tutup')); pend.clear(); }; }
const send = o => new Promise((res, rej) => { if (!ws || ws.readyState !== 1) return rej(new Error('soket tiada')); const r = id++; o.req_id = r; pend.set(r, { resolve: res, reject: rej });
  setTimeout(() => { if (pend.has(r)) { pend.delete(r); rej(new Error('tiada jawapan')); } }, 15000); ws.send(JSON.stringify(o)); });
async function get(o) { for (let i = 0; i < 4; i++) { try { if (!ws || ws.readyState !== 1) await open(); return await send({ ...o }); } catch (e) { ws = null; await sleep(1500); } } return null; }
async function history(sec, maxBars) { let end = 'latest', all = [];
  while (all.length < maxBars) { const r = await get({ ticks_history: SYMBOL, end, style: 'candles', granularity: sec, count: 5000 });
    const c = (r?.candles || []).map(b => ({ t: +b.epoch, o: +b.open, h: +b.high, l: +b.low, c: +b.close }));
    const fresh = all.length ? c.filter(b => b.t < all[0].t) : c; if (!fresh.length) break; all = fresh.concat(all); end = fresh[0].t - 1; await sleep(250); }
  return all; }

(async () => {
  const now = Math.floor(Date.now() / 1000), data = {};
  for (const tf of ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1']) { data[tf] = (await history(TFS[tf], tf === 'M1' ? 600000 : tf === 'M5' ? 120000 : 60000)).filter(b => b.t + TFS[tf] <= now); console.log(tf, data[tf].length, new Date(data[tf][0].t * 1000).toISOString().slice(0, 10)); }
  const M1 = data.M1, m1T = M1.map(b => b.t), m1Start = m1T[0];
  const idx1 = t => { let lo = 0, hi = m1T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (m1T[m] < t) lo = m + 1; else hi = m; } return lo; };   // M1 pertama dengan t >= t
  const a = 2 / 51; let e = null; const bias = []; data.D1.forEach(b => { e = e == null ? b.c : b.c * a + e * (1 - a); bias.push({ t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }); });
  const htfOf = tf => { const hs = TFS[HTF[tf]], a5 = 2 / 6, a13 = 2 / 14; let e5 = null, e13 = null; return data[HTF[tf]].map(b => { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); return { t: b.t + hs, d: e5 > e13 ? 1 : e5 < e13 ? -1 : 0 }; }); };
  const newsT = JSON.parse(fs.readFileSync(__dirname + '/newsT.json', 'utf8'));
  const BASE = { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: true, bbwFilter: false, slStruct: false, beR: 0,
    pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, newsFilter: true, newsT };
  const SPR = 0.3, rows = [];
  const SETS = [['v50', 0.3, 1.0], ['lama', 0.5, 1.2], ['sl0.4 tp1.0', 0.4, 1.0], ['sl0.5 tp1.0', 0.5, 1.0], ['sl0.7 tp1.0', 0.7, 1.0], ['sl0.3 tp1.2', 0.3, 1.2], ['sl0.4 tp1.2', 0.4, 1.2], ['sl0.7 tp1.4', 0.7, 1.4]];
  for (const tf of ['M5', 'M15', 'M30', 'H1']) {
    const bars = data[tf], sec = TFS[tf], htf = htfOf(tf), C = bars.map(b => b.c), H = bars.map(b => b.h), L = bars.map(b => b.l);
    for (const [nm, slm, rr] of SETS) {
      const cfg = Object.assign({}, SZ.DEF, BASE, { tfSec: sec, htf, bias, slMult: slm, rr });
      const R = SZ.compute(bars, cfg, bars.length); const tr = []; let op = null;
      R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (op && op.res == null) { op.res = 'inv'; op.xk = x.k; } op = { k: x.k, t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tp: x.tp, res: null }; tr.push(op); }
        else if (op && op.res == null) { if (['tp', 'sl', 'be', 'inv'].includes(x.type)) { op.res = x.type; op.xk = x.k; } } });
      const done = tr.filter(o => o.res != null && o.t >= m1Start && Number.isFinite(o.tp));
      let amb = 0;
      const res = done.map(o => {
        const risk = Math.abs(o.e - o.sl), eng = o.res === 'tp' ? Math.abs(o.tp - o.e) : o.res === 'sl' ? -risk : o.res === 'inv' ? (C[o.xk] - o.e) * o.d : 0;
        // adakah candle keluar enjin sentuh kedua-dua TP dan SL?
        const xb = o.xk; if ((o.res === 'tp' || o.res === 'sl') && (o.d > 0 ? H[xb] >= o.tp && L[xb] <= o.sl : L[xb] <= o.tp && H[xb] >= o.sl)) amb++;
        // M1: cari minit order diisi dalam candle k, kemudian jalan minit demi minit
        let j = idx1(o.t), endT = o.t + sec, fill = -1;
        for (; j < M1.length && m1T[j] < endT; j++) { if (o.d > 0 ? M1[j].l <= o.e : M1[j].h >= o.e) { fill = j; break; } }
        if (fill < 0) fill = idx1(o.t);   // tiada M1 sentuh paras (data beza sedikit): anggap diisi awal candle
        const stopT = o.res === 'inv' ? bars[o.xk].t + sec : Infinity;
        let m1r = null;
        if (o.d > 0 ? M1[fill].l <= o.sl : M1[fill].h >= o.sl) m1r = -risk;   // minit yang sama: kira SL (berjaga-jaga)
        for (let q = fill + 1; m1r == null && q < M1.length && m1T[q] < stopT && q < fill + 60 * 24 * 20; q++) {
          const b = M1[q], hs = o.d > 0 ? b.l <= o.sl : b.h >= o.sl, ht = o.d > 0 ? b.h >= o.tp : b.l <= o.tp;
          if (hs) m1r = -risk; else if (ht) m1r = Math.abs(o.tp - o.e); }
        if (m1r == null) m1r = o.res === 'inv' ? (C[o.xk] - o.e) * o.d : eng;
        return { t: o.t, eng, m1: m1r }; });
      const st = key => { const n = res.length, w = res.filter(r => r[key] > 0).length; let cu = 0, pk = 0, dd = 0; res.forEach(r => { cu += r[key] - SPR; pk = Math.max(pk, cu); dd = Math.max(dd, pk - cu); }); return { n, win: n ? +(100 * w / n).toFixed(1) : 0, net: +cu.toFixed(0), dd: +dd.toFixed(0) }; };
      const st2 = (key, spr) => { let cu = 0; res.forEach(r => { cu += r[key] - spr; }); return +cu.toFixed(0); };
      const row = { tf, name: nm, sl: slm, rr, amb, engine: st('eng'), m1: st('m1'), m1x2: st2('m1', 0.6), days: res.length ? +((res[res.length - 1].t - res[0].t) / 86400).toFixed(0) : 0 };
      rows.push(row); console.log('R', JSON.stringify(row));
    }
  }
  console.log('HASIL_JSON_MULA'); console.log(JSON.stringify({ m1From: m1Start, rows })); console.log('HASIL_JSON_TAMAT');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
