global.window = global; require('../signalzone/sz-engine.js'); const SZ = global.WaddeySZ; const fs = require('fs');
const URL = 'wss://api.derivws.com/trading/v1/options/ws/public'; let ws, rid = 1; const pend = new Map();
const open = () => new Promise((r, j) => { ws = new WebSocket(URL); ws.onopen = r; ws.onerror = j; ws.onmessage = e => { const m = JSON.parse(e.data); const p = pend.get(m.req_id); if (p) { pend.delete(m.req_id); m.error ? p.j(new Error(m.error.message)) : p.r(m); } }; });
const send = o => new Promise((r, j) => { o.req_id = rid++; pend.set(o.req_id, { r, j }); ws.send(JSON.stringify(o)); setTimeout(() => { if (pend.has(o.req_id)) { pend.delete(o.req_id); j(new Error('timeout')); } }, 30000); });
const candles = async (g, n) => ((await send({ ticks_history: 'frxXAUUSD', end: 'latest', style: 'candles', granularity: g, count: n, adjust_start_time: 1 })).candles || []).map(b => ({ t: +b.epoch, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: 1 }));
(async () => { await open(); const now = Math.floor(Date.now() / 1000);
  let newsT = []; try { newsT = (JSON.parse(fs.readFileSync('signalzone/news.json')).events || []).filter(e => e.impact === 'High' && /USD/.test(e.country || e.cur || 'USD')).map(e => +e.t).filter(Boolean); } catch (e) {}
  const d1 = await candles(86400, 400); let e = null; const bias = d1.filter(b => b.t + 86400 <= now).map(b => { e = e == null ? b.c : b.c * (2 / 51) + e * (49 / 51); return { t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }; });
  const CFG = Object.assign({}, SZ.DEF, { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: false, bbwFilter: false, slStruct: false, beR: 0, pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, rr: 1.2, newsFilter: true, newsT });
  const days = [['Rabu 16 Dis (MYT)', Date.UTC(2026, 11, 15, 16) / 1000, Date.UTC(2026, 11, 16, 16) / 1000], ['Khamis 17 Dis setakat ini', Date.UTC(2026, 11, 16, 16) / 1000, now]];
  for (const [tf, sec] of [['M5', 300], ['M15', 900], ['H1', 3600]]) {
    const bars = (await candles(sec, 3000)).filter(b => b.t + sec <= now);
    const R = SZ.compute(bars, Object.assign({}, CFG, { tfSec: sec, bias }), 1500);
    const tr = []; let o = null;
    R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (o && !o.res) { o.res = 'inv'; o.px = R.C[x.k]; } o = { t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tp: x.tp, res: null, tags: x.tags || [] }; tr.push(o); }
      else if (o && !o.res) { if (x.type === 'tp') { o.res = 'tp'; o.px = o.tp; } else if (x.type === 'sl') { o.res = 'sl'; o.px = o.sl; } else if (x.type === 'inv') { o.res = 'inv'; o.px = R.C[x.k]; } } });
    for (const [lab, a, b] of days) {
      const t = tr.filter(x => x.t >= a && x.t < b), tp = t.filter(x => x.res === 'tp'), sl = t.filter(x => x.res === 'sl'), inv = t.filter(x => x.res === 'inv'), run = t.filter(x => !x.res);
      const mv = x => (x.px - x.e) * x.d; const sum = a => a.reduce((s, x) => s + mv(x), 0);
      console.log(`${tf} | ${lab} | signal ${t.length} | TP ${tp.length} (+$${sum(tp).toFixed(2)}) | SL ${sl.length} ($${sum(sl).toFixed(2)}) | INV ${inv.length} ($${sum(inv).toFixed(2)}) | berjalan ${run.length} | bersih $${sum(t.filter(x => x.res)).toFixed(2)}`);
      if (tf === 'M5' && lab.startsWith('Rabu')) t.forEach(x => console.log(`   ${new Date((x.t + 8 * 3600) * 1000).toISOString().slice(11, 16)} ${x.d > 0 ? 'BUY ' : 'SELL'} ${x.e.toFixed(2)} → ${x.res || 'berjalan'} ${x.res ? (mv(x) >= 0 ? '+' : '') + mv(x).toFixed(2) : ''}`));
    }
  }
  ws.close(); })().catch(e => { console.log('RALAT', e.message); process.exit(1); });
