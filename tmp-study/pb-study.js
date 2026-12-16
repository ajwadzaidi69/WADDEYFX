global.window = global; require('../signalzone/sz-engine.js'); const SZ = global.WaddeySZ;
const URL = 'wss://api.derivws.com/trading/v1/options/ws/public'; let ws, rid = 1; const pend = new Map();
const open = () => new Promise((r, j) => { ws = new WebSocket(URL); ws.onopen = r; ws.onerror = j; ws.onmessage = e => { const m = JSON.parse(e.data); const p = pend.get(m.req_id); if (p) { pend.delete(m.req_id); m.error ? p.j(new Error(m.error.message)) : p.r(m); } }; });
const send = o => new Promise((r, j) => { o.req_id = rid++; pend.set(o.req_id, { r, j }); ws.send(JSON.stringify(o)); setTimeout(() => { if (pend.has(o.req_id)) { pend.delete(o.req_id); j(new Error('timeout')); } }, 30000); });
async function hist(sym, g, target) { let out = [], end = 'latest';
  for (let i = 0; i < 12 && out.length < target; i++) { let r; for (let a = 0; a < 8; a++) { try { r = await send({ ticks_history: sym, end, style: 'candles', granularity: g, count: 5000 }); break; } catch (e) { if (!/rate limit/i.test(e.message) || a === 7) throw e; await new Promise(z => setTimeout(z, 45000)); } }
    await new Promise(z => setTimeout(z, 2500)); const c = (r.candles || []).map(b => ({ t: +b.epoch, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: 1 })); if (!c.length) break; out = c.concat(out.filter(b => b.t > c[c.length - 1].t)); end = c[0].t - 1; if (c.length < 100) break; }
  const seen = new Set(); return out.filter(b => !seen.has(b.t) && seen.add(b.t)).sort((a, b) => a.t - b.t).slice(-target); }
(async () => { await open(); const now = Math.floor(Date.now() / 1000);
  const d1 = await hist('frxXAUUSD', 86400, 600); let e = null; const bias = d1.filter(b => b.t + 86400 <= now).map(b => { e = e == null ? b.c : b.c * (2 / 51) + e * (49 / 51); return { t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }; });
  const BASE = Object.assign({}, SZ.DEF, { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: false, bbwFilter: false, slStruct: false, beR: 0, pullback: true, pbDeep: true, pbBars: 6, extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, rr: 1.2, newsFilter: false });
  for (const [tf, sec, n] of [['M5', 300, 20000], ['M15', 900, 15000], ['H1', 3600, 6000]]) {
    const bars = (await hist('frxXAUUSD', sec, n)).filter(b => b.t + sec <= now);
    console.log(`\n== ${tf} (${((bars.at(-1).t - bars[0].t) / 86400).toFixed(0)} hari)`);
    for (const mode of [undefined, 'skip', 'market', 'mid']) {
      const R = SZ.compute(bars, Object.assign({}, BASE, { tfSec: sec, bias, pbBad: mode }), bars.length);
      const tr = []; let o = null;
      R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (o && !o.res) { o.res = 'inv'; o.r = (R.C[x.k] - o.e) * o.d / Math.abs(o.e - o.sl); } o = { t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, res: null }; tr.push(o); }
        else if (o && !o.res) { const rk = Math.abs(o.e - o.sl); if (x.type === 'tp') { o.res = 'tp'; o.r = BASE.rr; } else if (x.type === 'sl') { o.res = 'sl'; o.r = -1; } else if (x.type === 'inv') { o.res = 'inv'; o.r = (R.C[x.k] - o.e) * o.d / rk; } } });
      const a = tr.filter(x => x.res), tp = a.filter(x => x.res === 'tp').length, sl = a.filter(x => x.res === 'sl').length, w = a.filter(x => x.res === 'tp' || (x.res === 'inv' && x.r > 0)).length, r = a.reduce((s, x) => s + (x.r || 0), 0);
      // bilangan pullback "mustahil" yang dipaparkan
      let bad = 0; if (!mode) { /* kira dari semula */ }
      console.log(`${String(mode || 'sekarang').padEnd(9)} trade ${String(a.length).padStart(4)} TP ${String(tp).padStart(4)} SL ${String(sl).padStart(4)} menang ${(w / a.length * 100).toFixed(1)}%  ${r >= 0 ? '+' : ''}${r.toFixed(1)}R  purata ${(r / a.length).toFixed(3)}R`);
    }
    // kira kes pullback mustahil
    const B = bars; let cnt = 0; const R0 = SZ.compute(B, Object.assign({}, BASE, { tfSec: sec, bias, pbBad: 'skip' }), B.length), R1 = SZ.compute(B, Object.assign({}, BASE, { tfSec: sec, bias }), B.length);
    console.log(`signal pullback mustahil (dipapar tapi tak boleh masuk): lebih kurang ${R1.marks.filter(x => x.type === 'buy' || x.type === 'sell').length === R0.marks.filter(x => x.type === 'buy' || x.type === 'sell').length ? 'tiada beza trade' : 'beza trade'}`);
  }
  ws.close(); })().catch(e => { console.log('RALAT', e.message); process.exit(1); });
