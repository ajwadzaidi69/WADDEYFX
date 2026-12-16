// Simulasi akaun cent: mod agresif (risiko tinggi, layer ikut arah, layer purata, had rugi harian)
global.window = global; require('../signalzone/sz-engine.js'); const SZ = global.WaddeySZ;
const URL = 'wss://api.derivws.com/trading/v1/options/ws/public'; let ws, rid = 1; const pend = new Map();
const open = () => new Promise((r, j) => { ws = new WebSocket(URL); ws.onopen = r; ws.onerror = j; ws.onmessage = e => { const m = JSON.parse(e.data); const p = pend.get(m.req_id); if (p) { pend.delete(m.req_id); m.error ? p.j(new Error(m.error.message)) : p.r(m); } }; });
const send = o => new Promise((r, j) => { o.req_id = rid++; pend.set(o.req_id, { r, j }); ws.send(JSON.stringify(o)); setTimeout(() => { if (pend.has(o.req_id)) { pend.delete(o.req_id); j(new Error('timeout')); } }, 30000); });
async function hist(sym, g, target) { let out = [], end = 'latest';
  for (let i = 0; i < 12 && out.length < target; i++) { let r; for (let a = 0; a < 8; a++) { try { r = await send({ ticks_history: sym, end, style: 'candles', granularity: g, count: 5000 }); break; } catch (e) { if (!/rate limit/i.test(e.message) || a === 7) throw e; await new Promise(z => setTimeout(z, 45000)); } }
    await new Promise(z => setTimeout(z, 2500)); const c = (r.candles || []).map(b => ({ t: +b.epoch, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: 1 })); if (!c.length) break; out = c.concat(out.filter(b => b.t > c[c.length - 1].t)); end = c[0].t - 1; if (c.length < 100) break; }
  const seen = new Set(); return out.filter(b => !seen.has(b.t) && seen.add(b.t)).sort((a, b) => a.t - b.t).slice(-target); }

const SPREAD = 0.30, CS = 100, START = 800, MINLOT = 0.01, RR = 1.4;
const lotFor = (bal, riskPct, dist) => { const l = Math.floor(bal * riskPct / 100 / (dist * CS) / 0.01) * 0.01; return Math.max(MINLOT, Math.round(l * 100) / 100); };
const lo = (a, t) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m].t < t) l = m + 1; else h = m; } return l; };
const dayOf = t => Math.floor((t + 8 * 3600) / 86400);   // hari MYT

// simulasi satu trade dengan layer. Kembalikan P&L USC dan masa tutup.
function runTrade(bars, sig, nextSigT, bal, sc) {
  const d = sig.d, e0 = sig.e, risk = Math.abs(e0 - sig.sl); if (risk <= 0) return null;
  const searah = sig.tags.includes('Searah D1'), lawan = sig.tags.includes('Lawan D1');
  const rp = searah ? sc.rS : lawan ? sc.rL : sc.rL;
  const lot0 = lotFor(bal, rp, risk);
  let pos = [{ e: e0, lot: lot0 }], sl = sig.sl, tp = e0 + d * risk * RR, added = 0;
  const lvls = sc.layer === 'arah' ? [0.5, 1.0] : sc.layer === 'purata' ? [-0.35, -0.7] : [];
  const pnl = px => pos.reduce((s, p) => s + ((px - p.e) * d - SPREAD) * p.lot * CS, 0);
  let k0 = lo(bars, sig.t1); for (let k = k0; k < bars.length; k++) {
    const b = bars[k], fav = d > 0 ? b.h : b.l, adv = d > 0 ? b.l : b.h;
    // andaian KONSERVATIF: layer purata diisi dahulu (harga lalu paras layer sebelum sampai SL),
    // kemudian SL, dan TP tidak dikira pada candle yang sama layer baru diisi
    let addNow = false;
    if (sc.layer === 'purata') while (added < lvls.length && (adv - (e0 + d * risk * lvls[added])) * d <= 0) { pos.push({ e: e0 + d * risk * lvls[added], lot: Math.max(MINLOT, Math.round(lot0 * sc.mult * 100) / 100) }); added++; addNow = true; }
    if ((adv - sl) * d <= 0) return { pl: pnl(sl), k, t: b.t };
    if (!addNow && (fav - tp) * d >= 0) return { pl: pnl(tp), k, t: b.t };
    // layer ikut arah (pyramid): tambah lot, naikkan SL
    if (sc.layer === 'arah') while (added < lvls.length && (fav - (e0 + d * risk * lvls[added])) * d >= 0) {
      pos.push({ e: e0 + d * risk * lvls[added], lot: lot0 * sc.mult }); added++;
      sl = added === 1 ? e0 : e0 + d * risk * 0.5;   // SL ke Entry selepas layer 1, ke +0.5R selepas layer 2
    }
    if (nextSigT != null && b.t >= nextSigT) return { pl: pnl(b.o), k, t: b.t };   // signal lawan: tutup
  }
  return { pl: pnl(bars[bars.length - 1].c), k: bars.length - 1, t: bars[bars.length - 1].t };
}

function simulate(bars, sigs, sc, reset) {
  let bal = START, peak = START, mdd = 0, day = null, dayStart = START, stopped = false, blown = false;
  const days = new Map();
  for (let i = 0; i < sigs.length; i++) {
    const s = sigs[i], dd = dayOf(s.t);
    if (dd !== day) { day = dd; if (reset) bal = START; dayStart = bal; stopped = false; }
    if (stopped || bal < 50) { if (bal < 50) blown = true; continue; }
    const nxt = sigs.slice(i + 1).find(x => x.d === -s.d);
    const r = runTrade(bars, s, nxt ? nxt.t1 : null, bal, sc); if (!r) continue;
    bal += r.pl; days.set(dd, (days.get(dd) || 0) + r.pl);
    if (sc.stop && bal <= dayStart * (1 - sc.stop / 100)) stopped = true;
    peak = Math.max(peak, bal); mdd = Math.max(mdd, (peak - bal) / peak * 100);
    // langkau signal yang bertindih dengan trade ini
    while (i + 1 < sigs.length && sigs[i + 1].t1 <= r.t) i++;
  }
  return { bal, mdd, days: [...days.values()], blown };
}

(async () => { await open(); const now = Math.floor(Date.now() / 1000);
  const d1 = await hist('frxXAUUSD', 86400, 600); let e = null; const bias = d1.filter(b => b.t + 86400 <= now).map(b => { e = e == null ? b.c : b.c * (2 / 51) + e * (49 / 51); return { t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }; });
  const CFG = Object.assign({}, SZ.DEF, { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: false, bbwFilter: false, slStruct: false, beR: 0, pullback: true, pbDeep: true, pbBars: 6, pbBad: 'mid', extFilter: false, lateConfirm: 2, reEntry: true, reGap: 2, reMinBars: 2, entrySrc: 'ema_re', minGrade: 1, requireBias: false, rr: RR, newsFilter: false });
  const SC = [
    ['A  Asas 1% (EA sekarang)', { rS: 1, rL: 0.5 }],
    ['B  3% Searah / 1% Lawan', { rS: 3, rL: 1 }],
    ['C  5% Searah / 2% Lawan', { rS: 5, rL: 2 }],
    ['D  10% semua', { rS: 10, rL: 10 }],
    ['E  Layer ikut arah 3%+2 layer', { rS: 3, rL: 1, layer: 'arah', mult: 1 }],
    ['F  Layer ikut arah 5%+2 layer x2', { rS: 5, rL: 2, layer: 'arah', mult: 2 }],
    ['G  Layer purata 3%+2 layer', { rS: 3, rL: 1, layer: 'purata', mult: 1 }],
    ['H  Layer purata 5%+2 layer x2', { rS: 5, rL: 2, layer: 'purata', mult: 2 }],
    ['G2 Layer purata 2%+2 layer', { rS: 2, rL: 1, layer: 'purata', mult: 1 }],
    ['G3 Layer purata 3% + rugi harian 25%', { rS: 3, rL: 1, layer: 'purata', mult: 1, stop: 25 }],
    ['H2 Layer purata 5%x2 + rugi harian 30%', { rS: 5, rL: 2, layer: 'purata', mult: 2, stop: 30 }],
  ];
  const m1 = (await hist('frxXAUUSD', 60, 60000)).filter(b => b.t + 60 <= now);
  console.log('M1: ' + m1.length + ' candle dari ' + new Date(m1[0].t * 1000).toISOString().slice(0, 10));
  for (const [tf, sec, n] of [['M5', 300, 20000], ['M15', 900, 15000]]) {
    const bars = (await hist('frxXAUUSD', sec, n)).filter(b => b.t + sec <= now);
    const R = SZ.compute(bars, Object.assign({}, CFG, { tfSec: sec, bias }), bars.length);
    const sigs = R.marks.filter(x => (x.type === 'buy' || x.type === 'sell') && x.t >= m1[0].t).map(x => ({ k: x.k, t: x.t, t1: x.t + sec, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tags: x.tags || [] }));
    const nd = new Set(m1.map(b => dayOf(b.t))).size;
    console.log(`\n== ${tf} · ${nd} hari dagangan · ${sigs.length} signal · spread $${SPREAD} · TP ${RR}R · modal ${START} USC`);
    console.log('Senario                                 | Modal 800 setiap hari: purata/hari · median · hari untung · hari terburuk · hari rugi >50% | Kompaun dari 800: akhir · DD maks');
    for (const [nm, sc] of SC) {
      const a = simulate(m1, sigs, sc, true), b = simulate(m1, sigs, sc, false);
      const ds = a.days.slice().sort((x, y) => x - y), mean = ds.reduce((s, x) => s + x, 0) / ds.length, med = ds[Math.floor(ds.length / 2)];
      const win = ds.filter(x => x > 0).length / ds.length * 100, worst = ds[0], big = ds.filter(x => x <= -400).length;
      console.log(`${nm.padEnd(39)} | ${(mean >= 0 ? '+' : '') + mean.toFixed(0)} · ${(med >= 0 ? '+' : '') + med.toFixed(0)} · ${win.toFixed(0)}% · ${worst.toFixed(0)} · ${big} hari | ${b.blown ? 'PECAH' : b.bal.toFixed(0)} · ${b.mdd.toFixed(0)}%`);
    }
  }
  ws.close(); })().catch(e => { console.log('RALAT', e.message); process.exit(1); });
