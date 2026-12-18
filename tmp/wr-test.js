// Uji cadangan winrate dengan enjin dashboard sebenar (sz-engine.js, kaedah v29) atas data Deriv XAUUSD.
// Setiap varian: M5, M15, H1, TP 1.2R (dashboard) dan 1.4R (EA). Separuh awal lawan separuh akhir (walk-forward).
const fs = require('fs');
require('../signalzone/sz-engine.js');
const SZ = globalThis.WaddeySZ || global.WaddeySZ;
const ENDPOINTS = ['wss://api.derivws.com/trading/v1/options/ws/public', 'wss://ws.derivws.com/websockets/v3?app_id=1089'];
const SYMBOL = 'frxXAUUSD', TFS = { M5: 300, M15: 900, H1: 3600, H4: 14400, D1: 86400 }, HTF = { M5: 'H1', M15: 'H1', H1: 'H4' };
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
  const now = Math.floor(Date.now() / 1000);
  const data = {};
  for (const tf of ['M5', 'M15', 'H1', 'H4', 'D1']) { data[tf] = (await history(TFS[tf], tf === 'M5' ? 120000 : 60000)).filter(b => b.t + TFS[tf] <= now); console.log(tf, data[tf].length, new Date(data[tf][0].t * 1000).toISOString().slice(0, 10)); }
  // bias D1 dan arah HTF, sama seperti notifier
  const a = 2 / 51; let e = null; const bias = []; data.D1.forEach(b => { e = e == null ? b.c : b.c * a + e * (1 - a); bias.push({ t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }); });
  const htfOf = tf => { const hs = TFS[HTF[tf]], a5 = 2 / 6, a13 = 2 / 14; let e5 = null, e13 = null; return data[HTF[tf]].map(b => { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); return { t: b.t + hs, d: e5 > e13 ? 1 : e5 < e13 ? -1 : 0 }; }); };
  const newsT = JSON.parse(fs.readFileSync(__dirname + '/newsT.json', 'utf8'));
  const BASE = { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: false, bbwFilter: false, slStruct: false, beR: 0,
    pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, newsFilter: true, newsT };
  const VAR = [['Asas (v29 sekarang)', {}], ['1 Wajib searah D1', { requireBias: true }], ['2 Sesi London+NY sahaja', { sessLN: true }], ['2b Tanpa sesi Asia', { asiaFilter: true }],
    ['4 Breakeven 1R', { beR: 1 }], ['4b Breakeven 0.8R', { beR: 0.8 }], ['1+2 D1 + London/NY', { requireBias: true, sessLN: true }], ['1+4 D1 + BE 1R', { requireBias: true, beR: 1 }],
    ['2+4 London/NY + BE 1R', { sessLN: true, beR: 1 }], ['1+2+4 Semua', { requireBias: true, sessLN: true, beR: 1 }], ['1+2b D1 + tanpa Asia', { requireBias: true, asiaFilter: true }]];
  const out = [];
  for (const tf of ['M5', 'M15', 'H1']) {
    const bars = data[tf], sec = TFS[tf], htf = htfOf(tf), split = bars[Math.floor(bars.length * 0.5)].t;
    for (const rr of [1.2, 1.4]) for (const [name, v] of VAR) {
      const t0 = Date.now();
      const R = SZ.compute(bars, Object.assign({}, SZ.DEF, BASE, v, { rr, tfSec: sec, htf, bias }), bars.length);
      const tr = []; let open = null;
      R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (open && open.res == null) { open.res = 'inv'; open.r = 0; } open = { t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, res: null }; tr.push(open); }
        else if (open && open.res == null) { const rk = Math.abs(open.e - open.sl) || 1; if (x.type === 'tp') { open.res = 'tp'; open.r = rr; } else if (x.type === 'sl') { open.res = 'sl'; open.r = -1; } else if (x.type === 'be') { open.res = 'be'; open.r = 0; } else if (x.type === 'inv') { open.res = 'inv'; open.r = (R.C[x.k] - open.e) * open.d / rk; } } });
      const done = tr.filter(o => o.res != null);
      const st = arr => { const n = arr.length, w = arr.filter(o => o.r > 0).length, r = arr.reduce((s, o) => s + o.r, 0); let pk = 0, cu = 0, dd = 0; arr.forEach(o => { cu += o.r; pk = Math.max(pk, cu); dd = Math.max(dd, pk - cu); });
        return { n, win: n ? +(100 * w / n).toFixed(1) : 0, r: +r.toFixed(1), rpt: n ? +(r / n).toFixed(3) : 0, dd: +dd.toFixed(1), be: arr.filter(o => o.res === 'be').length }; };
      const row = { tf, rr, name, all: st(done), a: st(done.filter(o => o.t < split)), b: st(done.filter(o => o.t >= split)), ms: Date.now() - t0 };
      out.push(row); console.log(JSON.stringify(row));
    }
  }
  console.log('HASIL_JSON_MULA'); console.log(JSON.stringify({ from: data.M5[0].t, to: data.M5[data.M5.length - 1].t, from15: data.M15[0].t, fromH1: data.H1[0].t, rows: out })); console.log('HASIL_JSON_TAMAT');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
