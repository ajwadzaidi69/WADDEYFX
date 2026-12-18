// Uji cara entry user: lawan lonjakan di hujung Bollinger + RSI(8) ekstrem, layer berperingkat, tanpa TP/SL,
// keluar di "supply/demand tertinggi" (beberapa tafsiran), henti bila floating rugi 60% ekuiti. XAUUSD Deriv ~1 tahun.
const fs = require('fs');
const ENDPOINTS = ['wss://api.derivws.com/trading/v1/options/ws/public', 'wss://ws.derivws.com/websockets/v3?app_id=1089'];
const SYMBOL = 'frxXAUUSD';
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
    const fresh = all.length ? c.filter(b => b.t < all[0].t) : c; if (!fresh.length) break; all = fresh.concat(all); end = fresh[0].t - 1; await sleep(200); }
  return all; }

function indicators(B) {
  const n = B.length, C = B.map(b => b.c), mid = new Array(n).fill(null), up = mid.slice(), lo = mid.slice(), rsi = mid.slice(), atr = mid.slice();
  for (let i = 19; i < n; i++) { let s = 0, q = 0; for (let j = i - 19; j <= i; j++) { s += C[j]; q += C[j] * C[j]; } const m = s / 20, sd = Math.sqrt(Math.max(0, q / 20 - m * m)); mid[i] = m; up[i] = m + 2 * sd; lo[i] = m - 2 * sd; }
  let ag = 0, al = 0; for (let i = 1; i < n; i++) { const d = C[i] - C[i - 1], g = Math.max(d, 0), l = Math.max(-d, 0);
    if (i <= 8) { ag += g / 8; al += l / 8; if (i === 8) rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); }
    else { ag = (ag * 7 + g) / 8; al = (al * 7 + l) / 8; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } }
  let a = null; for (let i = 1; i < n; i++) { const tr = Math.max(B[i].h - B[i].l, Math.abs(B[i].h - C[i - 1]), Math.abs(B[i].l - C[i - 1])); a = a == null ? tr : (a * 13 + tr) / 14; if (i >= 14) atr[i] = a; }
  return { mid, up, lo, rsi, atr };
}

// satu larian. P: {stepType:'usd'|'atr', step, maxL, exit:'mid'|'band'|'rsi'|'swing', perUsd (pecahan ekuiti setiap $1 setiap layer), cost}
function run(B, I, P) {
  const EQ0 = 100000; let eq = EQ0, peak = EQ0, maxDD = 0, bk = null; const res = [];
  const mtm = (b, px) => b.L.reduce((s, x) => s + (px - x) * b.d, 0) * b.k;   // untung/rugi terapung ($)
  for (let i = 60; i < B.length; i++) {
    const bar = B[i], k1 = i - 1;
    if (bk) {
      // 1) layer tambahan ikut harga lawan (konservatif: berlaku dulu)
      while (bk.L.length < P.maxL) { const nx = bk.L[bk.L.length - 1] - bk.d * bk.step; if ((bk.d > 0 && bar.l <= nx) || (bk.d < 0 && bar.h >= nx)) { bk.L.push(nx); eq -= P.cost * bk.k; } else break; }
      // 2) henti 60%: guna harga paling teruk dalam candle
      const worst = bk.d > 0 ? bar.l : bar.h, fl = mtm(bk, worst);
      bk.maxFl = Math.min(bk.maxFl, fl);
      if (fl <= -0.6 * eq) { const loss = 0.6 * eq; eq -= loss; res.push({ r: 'stop', pl: -loss, n: bk.L.length, bars: i - bk.i, t: bar.t }); bk = null; }
      else {
        // 3) keluar di sasaran (paras dari candle sebelum, tiada pandang depan)
        let tgt = null;
        if (P.exit === 'mid') tgt = I.mid[k1];
        else if (P.exit === 'band') tgt = bk.d > 0 ? I.up[k1] : I.lo[k1];
        else if (P.exit === 'swing') tgt = bk.sw;
        let hit = null;
        if (P.exit === 'rsi') { if ((bk.d > 0 && I.rsi[i] >= 80) || (bk.d < 0 && I.rsi[i] <= 20)) hit = bar.c; }
        else if (tgt != null && ((bk.d > 0 && bar.h >= tgt) || (bk.d < 0 && bar.l <= tgt))) hit = tgt;
        if (hit != null) { const pl = mtm(bk, hit); eq += pl; res.push({ r: pl > 0 ? 'win' : 'loss', pl, n: bk.L.length, bars: i - bk.i, maxFl: bk.maxFl }); bk = null; }
      }
    }
    // ekuiti terapung untuk drawdown
    const fNow = bk ? mtm(bk, bar.c) : 0; peak = Math.max(peak, eq + fNow); maxDD = Math.max(maxDD, (peak - (eq + fNow)) / peak);
    if (eq <= EQ0 * 0.05) break;   // akaun hampir habis
    // 4) setup baru selepas candle tutup
    if (!bk && I.rsi[i] != null && I.lo[i] != null && I.atr[i]) {
      let d = 0; if (bar.c < I.lo[i] && I.rsi[i] <= 20) d = 1; else if (bar.c > I.up[i] && I.rsi[i] >= 80) d = -1;
      if (d) { const k = P.perUsd * eq;   // $ setiap $1 setiap layer, ikut ekuiti semasa (seperti lot naik bila akaun naik)
        let sw = null; if (P.exit === 'swing') { let hh = -Infinity, ll = Infinity; for (let j = Math.max(0, i - 48); j < i; j++) { hh = Math.max(hh, B[j].h); ll = Math.min(ll, B[j].l); } sw = d > 0 ? hh : ll; }
        bk = { d, i, L: [bar.c], k, step: P.stepType === 'atr' ? P.step * I.atr[i] : P.step, sw, maxFl: 0 }; eq -= P.cost * k; }
    }
  }
  const w = res.filter(x => x.r === 'win').length, st = res.filter(x => x.r === 'stop').length;
  return { n: res.length, win: res.length ? +(100 * w / res.length).toFixed(1) : 0, stops: st, ret: +((eq / EQ0 - 1) * 100).toFixed(1), dd: +(maxDD * 100).toFixed(1),
    avgL: res.length ? +(res.reduce((s, x) => s + x.n, 0) / res.length).toFixed(2) : 0, firstStop: (res.find(x => x.r === 'stop') || {}).t || null };
}

(async () => {
  const now = Math.floor(Date.now() / 1000), out = [], TF = { M1: 60, M5: 300, M15: 900, M30: 1800 };
  for (const [tf, sec] of Object.entries(TF)) {
    let B;
    if (process.env.LOCAL) { let p = 3000; B = []; for (let i = 0; i < 20000; i++) { const o = p, c = o + (Math.random() - 0.5) * 2; B.push({ t: i * sec, o, h: Math.max(o, c) + Math.random(), l: Math.min(o, c) - Math.random(), c }); p = c; } }
    else B = (await history(sec, tf === 'M1' ? 400000 : 120000)).filter(b => b.t + sec <= now);
    console.log(tf, B.length, new Date(B[0].t * 1000).toISOString().slice(0, 10)); if (B.length < 500) continue;
    const I = indicators(B);
    for (const perUsd of [0.0005, 0.002]) for (const exit of ['mid', 'band', 'rsi', 'swing']) for (const maxL of [1, 3, 5, 8])
      for (const [stepType, step] of maxL === 1 ? [['usd', 0]] : [['usd', 2], ['usd', 4], ['atr', 1], ['atr', 2]]) {
        const r = run(B, I, { stepType, step, maxL, exit, perUsd, cost: 0.3 });
        const row = { tf, perUsd, exit, maxL, step: stepType + step, ...r }; out.push(row);
      }
    console.log(tf, 'siap');
  }
  console.log('HASIL_JSON_MULA'); console.log(JSON.stringify(out)); console.log('HASIL_JSON_TAMAT'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
