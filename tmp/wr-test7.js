// Ujian ketahanan kaedah v50 (SL 0.3 ATR, TP 1.0R) dengan enjin dashboard sebenar atas data Deriv XAUUSD.
// 1) Kunci data: pilih setting guna data lama sahaja, buka 90 hari terakhir sekali.  2) Kos 1x/1.5x/2x.
// 3) Setting jiran.  4) Critic: masuk lambat 1 candle, buang bulan terbaik.
const fs = require('fs');
require('../signalzone/sz-engine.js');
const SZ = globalThis.WaddeySZ || global.WaddeySZ;
const ENDPOINTS = ['wss://api.derivws.com/trading/v1/options/ws/public', 'wss://ws.derivws.com/websockets/v3?app_id=1089'];
const SYMBOL = 'frxXAUUSD', TFS = { M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 }, HTF = { M5: 'H1', M15: 'H1', M30: 'H4', H1: 'H4' };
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
  for (const tf of ['M5', 'M15', 'M30', 'H1', 'H4', 'D1']) { data[tf] = (await history(TFS[tf], tf === 'M5' ? 120000 : 60000)).filter(b => b.t + TFS[tf] <= now); console.log(tf, data[tf].length, new Date(data[tf][0].t * 1000).toISOString().slice(0, 10)); }
  const a = 2 / 51; let e = null; const bias = []; data.D1.forEach(b => { e = e == null ? b.c : b.c * a + e * (1 - a); bias.push({ t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }); });
  const htfOf = tf => { const hs = TFS[HTF[tf]], a5 = 2 / 6, a13 = 2 / 14; let e5 = null, e13 = null; return data[HTF[tf]].map(b => { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); return { t: b.t + hs, d: e5 > e13 ? 1 : e5 < e13 ? -1 : 0 }; }); };
  const newsT = JSON.parse(fs.readFileSync(__dirname + '/newsT.json', 'utf8'));
  const BASE = { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: true, bbwFilter: false, slStruct: false, beR: 0,
    pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, newsFilter: true, newsT, rr: 1.0, slMult: 0.3 };
  const SPR = 0.3;   // 3 pip, lot 0.01: nilai dalam USD per 1.0 harga = 1, jadi 0.3 = 3 pip
  const out = { grid: [], lock: [], cost: [], critic: [] };
  for (const tf of ['M5', 'M15', 'M30', 'H1']) {
    const bars = data[tf], sec = TFS[tf], htf = htfOf(tf), tEnd = bars[bars.length - 1].t, lockT = tEnd - 90 * 86400;
    const H = bars.map(b => b.h), L = bars.map(b => b.l), C = bars.map(b => b.c);
    const run = v => { const cfg = Object.assign({}, SZ.DEF, BASE, { tfSec: sec, htf, bias }, v), rr = cfg.rr;
      const R = SZ.compute(bars, cfg, bars.length); const tr = []; let op = null;
      R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (op && op.res == null) { op.res = 'inv'; op.r = (C[x.k] - op.e) * op.d / (Math.abs(op.e - op.sl) || 1); op.xk = x.k; } op = { k: x.k, t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tp0: x.tp, res: null }; tr.push(op); }
        else if (op && op.res == null) { const rk = Math.abs(op.e - op.sl) || 1; if (x.type === 'tp') { op.res = 'tp'; op.r = rr; } else if (x.type === 'sl') { op.res = 'sl'; op.r = -1; } else if (x.type === 'be') { op.res = 'be'; op.r = 0; } else if (x.type === 'inv') { op.res = 'inv'; op.r = (C[x.k] - op.e) * op.d / rk; } if (op.res) op.xk = x.k; } });
      const done = tr.filter(o => o.res != null); done.forEach(o => { o.risk = Math.abs(o.e - o.sl); o.usd = o.r * o.risk; o.tp = Number.isFinite(o.tp0) ? o.tp0 : o.e + o.d * rr * o.risk; });
      return { done, rr }; };
    const st = (arr, spr = SPR, key = 'usd') => { const n = arr.length, w = arr.filter(o => o[key] > 0).length; let pk = 0, cu = 0, dd = 0; arr.forEach(o => { cu += o[key] - spr; pk = Math.max(pk, cu); dd = Math.max(dd, pk - cu); });
      return { n, win: n ? +(100 * w / n).toFixed(1) : 0, net: +cu.toFixed(0), dd: +dd.toFixed(0) }; };
    // 1+3) grid setting jiran: semua tempoh, dan bahagian lama sahaja (sebelum 90 hari terakhir)
    const SLS = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.7], RRS = [0.8, 1.0, 1.2, 1.4], cache = {};
    for (const sl of SLS) for (const rr of RRS) { const { done } = run({ slMult: sl, rr }); cache[sl + '_' + rr] = done;
      const row = { tf, sl, rr, all: st(done), old: st(done.filter(o => o.t < lockT)), lock: st(done.filter(o => o.t >= lockT)) }; out.grid.push(row); console.log('G', JSON.stringify(row)); }
    // 1) pilih setting terbaik guna data lama sahaja, kemudian buka 90 hari terkunci sekali
    const cand = out.grid.filter(g => g.tf === tf), best = cand.slice().sort((x, y) => y.old.net - x.old.net)[0];
    const v50 = cand.find(g => g.sl === 0.3 && g.rr === 1.0), old = cand.find(g => g.sl === 0.5 && g.rr === 1.2);
    out.lock.push({ tf, pick: { sl: best.sl, rr: best.rr, old: best.old, lock: best.lock }, v50: { old: v50.old, lock: v50.lock }, lama: old ? { old: old.old, lock: old.lock } : null });
    // 2) kos
    const base = cache['0.3_1'];
    out.cost.push({ tf, x1: st(base, 0.3), x15: st(base, 0.45), x2: st(base, 0.6), x3: st(base, 0.9) });
    // 4) Critic: masuk lambat 1 candle (harga tutup candle isi), SL/TP sama; buang bulan terbaik
    const sim = (o, delay) => { let e0 = o.e, k0 = o.k; if (delay) { e0 = C[o.k]; if ((e0 - o.sl) * o.d <= 0 || (o.tp - e0) * o.d <= 0) return null; }
      const stop = o.res === 'inv' ? o.xk : bars.length - 1;
      for (let j = k0 + 1; j <= Math.min(bars.length - 1, k0 + 2000); j++) {
        const hitSL = o.d > 0 ? L[j] <= o.sl : H[j] >= o.sl, hitTP = o.d > 0 ? H[j] >= o.tp : L[j] <= o.tp;
        if (hitSL) return { usd: (o.sl - e0) * o.d }; if (hitTP) return { usd: (o.tp - e0) * o.d };
        if (j >= stop && o.res === 'inv') return { usd: (C[j] - e0) * o.d }; }
      return null; };
    const s0 = base.map(o => sim(o, false)).filter(Boolean), s1 = base.map(o => sim(o, true)).filter(Boolean);
    const byM = {}; base.forEach(o => { const m = new Date(o.t * 1000).toISOString().slice(0, 7); byM[m] = (byM[m] || 0) + o.usd - SPR; });
    const bestM = Object.entries(byM).sort((x, y) => y[1] - x[1])[0], worstM = Object.entries(byM).sort((x, y) => x[1] - y[1])[0];
    const months = Object.keys(byM).length, posM = Object.values(byM).filter(v => v > 0).length;
    out.critic.push({ tf, engine: st(base), simNow: st(s0), simLate: st(s1), missedLate: base.length - s1.length, bestMonth: { m: bestM[0], usd: +bestM[1].toFixed(0) }, worstMonth: { m: worstM[0], usd: +worstM[1].toFixed(0) },
      noBest: st(base.filter(o => new Date(o.t * 1000).toISOString().slice(0, 7) !== bestM[0])), months, posM });
    console.log('C', JSON.stringify(out.critic[out.critic.length - 1]));
  }
  console.log('HASIL_JSON_MULA'); console.log(JSON.stringify({ from: data.M5[0].t, to: data.M5[data.M5.length - 1].t, fromH1: data.H1[0].t, lock: out.lock, cost: out.cost, critic: out.critic, grid: out.grid })); console.log('HASIL_JSON_TAMAT');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
