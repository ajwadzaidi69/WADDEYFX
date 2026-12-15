// Kajian: adakah kekuatan USD (anggaran DXY dari 6 pasangan Deriv) berguna sebagai rujukan untuk XAUUSD?
global.window = global; require('../signalzone/sz-engine.js'); const SZ = global.WaddeySZ;
const URL = 'wss://api.derivws.com/trading/v1/options/ws/public';
let ws, rid = 1; const pend = new Map();
const open = () => new Promise((r, j) => { ws = new WebSocket(URL); ws.onopen = r; ws.onerror = j; ws.onmessage = e => { const m = JSON.parse(e.data); const p = pend.get(m.req_id); if (p) { pend.delete(m.req_id); m.error ? p.j(new Error(m.error.message)) : p.r(m); } }; });
const send = o => new Promise((r, j) => { o.req_id = rid++; pend.set(o.req_id, { r, j }); ws.send(JSON.stringify(o)); setTimeout(() => { if (pend.has(o.req_id)) { pend.delete(o.req_id); j(new Error('timeout')); } }, 30000); });
async function hist(sym, g, target) {
  let out = [], end = 'latest';
  for (let i = 0; i < 12 && out.length < target; i++) {
    let r; for (let a = 0; a < 8; a++) { try { r = await send({ ticks_history: sym, end, style: 'candles', granularity: g, count: 5000 }); break; } catch (e) { if (!/rate limit/i.test(e.message) || a === 7) throw e; console.log('had kadar, tunggu 45s…'); await new Promise(z => setTimeout(z, 45000)); } }
    await new Promise(z => setTimeout(z, 2500));
    const c = (r.candles || []).map(b => ({ t: +b.epoch, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: 1 }));
    if (!c.length) break; out = c.concat(out.filter(b => b.t > c[c.length - 1].t)); end = c[0].t - 1;
    if (c.length < 100) break;
  }
  const seen = new Set(); return out.filter(b => !seen.has(b.t) && seen.add(b.t)).sort((a, b) => a.t - b.t).slice(-target);
}
const PAIRS = [['frxEURUSD', -1, .576], ['frxUSDJPY', 1, .136], ['frxGBPUSD', -1, .119], ['frxUSDCAD', 1, .091], ['frxUSDCHF', 1, .036], ['frxAUDUSD', -1, .042]];
const pct = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
(async () => {
  await open();
  const now = Math.floor(Date.now() / 1000);
  // ---- indeks USD dari H1
  const ph = []; for (const p of PAIRS) ph.push(await hist(p[0], 3600, 6000));
  const xh = await hist('frxXAUUSD', 3600, 6000);
  const maps = ph.map(c => new Map(c.map(b => [b.t, b.c]))), xm = new Map(xh.map(b => [b.t, b.c]));
  const ts = xh.map(b => b.t).filter(t => maps.every(m => m.has(t)));
  const idx = ts.map(t => PAIRS.reduce((a, p, i) => a + p[1] * p[2] * Math.log(maps[i].get(t)), 0));
  const xl = ts.map(t => Math.log(xm.get(t)));
  console.log(`Data H1: ${ts.length} candle (${new Date(ts[0] * 1000).toISOString().slice(0, 10)} → ${new Date(ts.at(-1) * 1000).toISOString().slice(0, 10)})`);
  const corr = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return s / Math.sqrt(sa * sb); };
  // 1) korelasi serentak
  for (const L of [1, 4, 24]) { const a = [], b = []; for (let i = L; i < ts.length; i += L) { a.push(idx[i] - idx[i - L]); b.push(xl[i] - xl[i - L]); } console.log(`Korelasi serentak USD vs emas (${L}j): ${corr(a, b).toFixed(2)}`); }
  // 2) ramalan: keadaan USD sekarang vs gerakan emas seterusnya
  const st = i => { const d1 = (Math.exp(idx[i] - idx[Math.max(0, i - 24)]) - 1) * 100, h4 = (Math.exp(idx[i] - idx[Math.max(0, i - 4)]) - 1) * 100, s = d1 * .7 + h4 * .3; return s >= .25 ? 2 : s >= .08 ? 1 : s <= -.25 ? -2 : s <= -.08 ? -1 : 0; };
  for (const F of [1, 4, 24]) {
    const g = { kuat: [], neu: [], lemah: [] };
    for (let i = 50; i + F < ts.length; i++) { const l = st(i), r = (xl[i + F] - xl[i]) * 100; (l >= 1 ? g.kuat : l <= -1 ? g.lemah : g.neu).push(r); }
    const m = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, up = a => a.length ? a.filter(x => x > 0).length / a.length * 100 : 0;
    console.log(`Emas ${F}j seterusnya: bila USD KUAT purata ${m(g.kuat).toFixed(3)}% naik ${up(g.kuat).toFixed(0)}% (n=${g.kuat.length}) · NEUTRAL ${m(g.neu).toFixed(3)}% naik ${up(g.neu).toFixed(0)}% · LEMAH ${m(g.lemah).toFixed(3)}% naik ${up(g.lemah).toFixed(0)}% (n=${g.lemah.length})`);
  }
  // keadaan USD pada masa t (guna candle H1 yang dah tutup sahaja)
  const stateAt = t => { let lo = 0, hi = ts.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m] + 3600 <= t) { k = m; lo = m + 1; } else hi = m - 1; } return k < 30 ? null : st(k); };
  // bias D1
  const d1 = await hist('frxXAUUSD', 86400, 600); let e = null; const bias = d1.filter(b => b.t + 86400 <= now).map(b => { e = e == null ? b.c : b.c * (2 / 51) + e * (49 / 51); return { t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }; });
  // 3) signal dashboard v29 ditapis ikut USD
  const CFG = Object.assign({}, SZ.DEF, { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: false, bbwFilter: false, slStruct: false, beR: 0, pullback: true, pbDeep: true, pbBars: 6, extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, rr: 1.2, newsFilter: false });
  for (const [tf, sec, n] of [['M5', 300, 20000], ['M15', 900, 15000], ['H1', 3600, 6000]]) {
    const bars = (sec === 3600 ? xh : await hist('frxXAUUSD', sec, n)).filter(b => b.t + sec <= now);
    const R = SZ.compute(bars, Object.assign({}, CFG, { tfSec: sec, bias }), bars.length);
    const tr = []; let o = null;
    R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (o && !o.res) { o.res = 'inv'; o.r = (R.C[x.k] - o.e) * o.d / Math.abs(o.e - o.sl); } o = { t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tags: x.tags || [], res: null }; tr.push(o); }
      else if (o && !o.res) { const rk = Math.abs(o.e - o.sl); if (x.type === 'tp') { o.res = 'tp'; o.r = CFG.rr; } else if (x.type === 'sl') { o.res = 'sl'; o.r = -1; } else if (x.type === 'inv') { o.res = 'inv'; o.r = (R.C[x.k] - o.e) * o.d / rk; } } });
    const done = tr.filter(x => x.res && x.t > ts[40]);
    const grp = {}; const add = (k, x) => { (grp[k] = grp[k] || []).push(x); };
    done.forEach(x => { const l = stateAt(x.t + sec); if (l == null) return; const a = l * x.d; add(a <= -1 ? 'A searah USD (BUY bila USD lemah / SELL bila kuat)' : a >= 1 ? 'C lawan USD' : 'B USD neutral', x); add('Z semua', x); if (x.tags.includes('Searah D1')) add((a <= -1 ? 'D1+A' : a >= 1 ? 'D1+C' : 'D1+B') + ' Searah D1', x); });
    const days = (bars.at(-1).t - Math.max(bars[0].t, ts[40])) / 86400;
    console.log(`\n== ${tf} (${days.toFixed(0)} hari, RR ${CFG.rr})`);
    Object.keys(grp).sort().forEach(k => { const a = grp[k], tp = a.filter(x => x.res === 'tp').length, sl = a.filter(x => x.res === 'sl').length, w = a.filter(x => x.res === 'tp' || (x.res === 'inv' && x.r > 0)).length, r = a.reduce((s, x) => s + (x.r || 0), 0);
      console.log(`${k.padEnd(52)} n=${String(a.length).padStart(4)} TP ${String(tp).padStart(4)} SL ${String(sl).padStart(4)} menang ${(w / a.length * 100).toFixed(0)}%  ${r >= 0 ? '+' : ''}${r.toFixed(1)}R  purata ${(r / a.length).toFixed(3)}R`); });
  }
  ws.close();
})().catch(e => { console.log('RALAT', e.message); process.exit(1); });
