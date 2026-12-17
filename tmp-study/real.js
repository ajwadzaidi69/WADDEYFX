// Banding: keputusan enjin (M5 OHLC) vs pelaksanaan sebenar pada laluan M1 untuk signal yang sama
global.window = global; require('../signalzone/sz-engine.js'); const SZ = global.WaddeySZ;
const URL = 'wss://api.derivws.com/trading/v1/options/ws/public'; let ws, rid = 1; const pend = new Map();
const open = () => new Promise((r, j) => { ws = new WebSocket(URL); ws.onopen = r; ws.onerror = j; ws.onmessage = e => { const m = JSON.parse(e.data); const p = pend.get(m.req_id); if (p) { pend.delete(m.req_id); m.error ? p.j(new Error(m.error.message)) : p.r(m); } }; });
const send = o => new Promise((r, j) => { o.req_id = rid++; pend.set(o.req_id, { r, j }); ws.send(JSON.stringify(o)); setTimeout(() => { if (pend.has(o.req_id)) { pend.delete(o.req_id); j(new Error('timeout')); } }, 30000); });
async function hist(sym, g, target) { let out = [], end = 'latest';
  for (let i = 0; i < 12 && out.length < target; i++) { let r; for (let a = 0; a < 8; a++) { try { r = await send({ ticks_history: sym, end, style: 'candles', granularity: g, count: 5000 }); break; } catch (e) { if (!/rate limit/i.test(e.message) || a === 7) throw e; await new Promise(z => setTimeout(z, 45000)); } }
    await new Promise(z => setTimeout(z, 2500)); const c = (r.candles || []).map(b => ({ t: +b.epoch, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: 1 })); if (!c.length) break; out = c.concat(out.filter(b => b.t > c[c.length - 1].t)); end = c[0].t - 1; if (c.length < 100) break; }
  const seen = new Set(); return out.filter(b => !seen.has(b.t) && seen.add(b.t)).sort((a, b) => a.t - b.t).slice(-target); }
const lo = (a, t) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m].t < t) l = m + 1; else h = m; } return l; };
(async () => { await open(); const now = Math.floor(Date.now() / 1000);
  const m1 = (await hist('frxXAUUSD', 60, 20000)).filter(b => b.t + 60 <= now);
  const d1 = await hist('frxXAUUSD', 86400, 600); let e = null; const bias = d1.filter(b => b.t + 86400 <= now).map(b => { e = e == null ? b.c : b.c * (2 / 51) + e * (49 / 51); return { t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }; });
  const RR = 1.4, SPR = +process.env.SPR || 0;
  const CFG = Object.assign({}, SZ.DEF, { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: false, bbwFilter: false, slStruct: false, beR: 0, pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, rr: RR, newsFilter: false });
  console.log(`M1 ${m1.length} candle dari ${new Date(m1[0].t * 1000).toISOString().slice(0, 16)}`);
  for (const [tf, sec] of [['M5', 300], ['M15', 900]]) {
    const bars = (await hist('frxXAUUSD', sec, 3000)).filter(b => b.t + sec <= now);
    const R = SZ.compute(bars, Object.assign({}, CFG, { tfSec: sec, bias }), bars.length);
    // keputusan enjin
    const eng = []; let o = null;
    R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (o && !o.res) o.res = 'inv'; o = { t: x.t, k: x.k, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tp: x.tp, res: null }; eng.push(o); } else if (o && !o.res && (x.type === 'tp' || x.type === 'sl')) o.res = x.type; });
    const sig = eng.filter(x => x.t >= m1[0].t + 3600 && x.res);
    // pelaksanaan pada M1: masuk pada masa enjin isi (candle x.t, harga x.e), semak dari minit PERTAMA candle itu selepas harga sampai ke entry
    let tp = 0, sl = 0, op = 0, engTp = 0, engSl = 0, agree = 0, fillBarSL = 0;
    for (const x of sig) {
      if (x.res === 'tp') engTp++; else if (x.res === 'sl') engSl++;
      let i = lo(m1, x.t), filled = false, res = null;
      const isClose = Math.abs(bars[x.k].c - x.e) < 1e-9;   // masuk pada harga tutup candle
      if (isClose) { i = lo(m1, x.t + sec); filled = true; }
      for (; i < m1.length && i < lo(m1, x.t + sec) + 3000; i++) {
        const b = m1[i];
        if (!filled) { if ((x.d > 0 ? b.l <= x.e : b.h >= x.e)) { filled = true; // dalam minit yang sama selepas isi: andaian SL dahulu jika kedua-dua
            if ((x.d > 0 ? b.l <= x.sl : b.h + SPR >= x.sl)) { res = 'sl'; fillBarSL++; break; } } continue; }
        const hitSL = x.d > 0 ? b.l <= x.sl : b.h + SPR >= x.sl, hitTP = x.d > 0 ? b.h >= x.tp : b.l + SPR <= x.tp;
        if (hitSL && hitTP) { res = b.c >= b.o ? (x.d > 0 ? 'sl' : 'tp') : (x.d > 0 ? 'tp' : 'sl'); break; }
        if (hitSL) { res = 'sl'; break; } if (hitTP) { res = 'tp'; break; }
      }
      if (res === 'tp') tp++; else if (res === 'sl') sl++; else op++;
      if (res === x.res) agree++;
    }
    console.log(`\n${tf}: ${sig.length} trade selesai (enjin: TP/SL) dalam tempoh M1`);
    console.log(`  Enjin dashboard: TP ${engTp} / SL ${engSl} → menang ${(engTp / (engTp + engSl) * 100).toFixed(0)}%`);
    console.log(`  Laluan M1 sebenar: TP ${tp} / SL ${sl} / lain ${op} → menang ${(tp / (tp + sl) * 100).toFixed(0)}% · sama dengan enjin ${agree}/${sig.length} · SL dalam minit isi ${fillBarSL}`);
  }
  ws.close(); })().catch(e => { console.log('RALAT', e.message); process.exit(1); });
