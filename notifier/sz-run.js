// Notifier Waddey Signal Zone + BBMA: dijalankan oleh GitHub Actions setiap ~5 minit.
// Kira signal guna enjin yang SAMA dengan dashboard (signalzone/sz-engine.js) dan hantar push ke phone
// bila ada signal BUY/SELL baru, TP kena atau SL kena. Juga amaran berita USD impak tinggi.
const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
require('../signalzone/sz-engine.js');
const SZ = globalThis.WaddeySZ;

const VAPID_PUBLIC = 'BHCXo1QEsFGjJK7op_zETF-Cka01bDyWWbR5DpLn9a6V7JVqfBf3pgU_1xOicefPT2PuFi8KqDHCyibleRO4CtY';
const SUBJECT = 'https://github.com/';
const env = (k, d) => { const v = (process.env[k] || '').trim(); return v === '' ? d : v; };
const SYMBOL = env('SZ_SYMBOL', 'frxXAUUSD');
const TFLIST = env('SZ_TFS', 'M5,M15,M30,H1').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
if (env('SZ_METHOD', 'v53') !== 'custom' && !TFLIST.includes('M30')) TFLIST.splice(Math.max(0, TFLIST.indexOf('H1')), 0, 'M30');   // v50: M30 sentiasa ada
const STATUS_TFS = TFLIST.slice();   // widget phone kekal dengan TF asal
if (env('SZ_METHOD', 'v53') !== 'custom') TFLIST.splice(0, TFLIST.length, 'M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1');   // v53: notifikasi semua timeframe. W1 tiada: Deriv beri 53 candle sahaja, ujian menunjukkan signal palsu
// v54 (31 Dis 2026): emas = signal Scalping M5 sahaja (sama dengan dashboard) dan berita. Trend H4 dan Tembus Swing D1 tidak lagi memberi signal baru;
// hanya trade yang dibuka SEBELUM pertukaran masih dihantar notifikasi keluarnya. SZ_KAD_LAMA=true untuk hidupkan semula kedua-duanya.
const SCM = SYMBOL === 'frxXAUUSD' && env('SZ_METHOD', 'v53') !== 'custom', MULA = 1798687425, LAMA = env('SZ_KAD_LAMA', 'false') === 'true';
const NOTI = env('SZ_NOTIFY_TFS', SCM ? 'M5' : 'semua');
const NOTI_TF = NOTI === 'semua' ? (SCM ? ['M5'] : TFLIST.slice()) : NOTI.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
const OFFSET = parseFloat(env('BROKER_OFFSET', '0')) || 0;
const CFG = {
  requireZone: env('SZ_REQUIRE_ZONE', 'false') === 'true',
  requireBBMA: env('SZ_REQUIRE_BBMA', 'false') === 'true',
  asiaFilter: env('SZ_ASIA_FILTER', 'false') === 'true',
  slStruct: env('SZ_SL_STRUCT', 'false') === 'true',
  requireHTF: env('SZ_REQUIRE_HTF', 'false') === 'true',
  requireMA5: env('SZ_REQUIRE_MA5', 'false') === 'true',
  beR: parseFloat(env('SZ_BE_R', '0')) || 0,
  roomFilter: env('SZ_ROOM', 'false') === 'true',
  pullback: env('SZ_PULLBACK', 'false') === 'true',
  sessLN: env('SZ_SESS_LN', 'false') === 'true',
  extFilter: env('SZ_EXT', 'false') === 'true',
  bbwFilter: env('SZ_BBW', 'false') === 'true',
  entrySrc: env('SZ_ENTRY_SRC', 'ema'),
  minGrade: parseInt(env('SZ_MIN_GRADE', '1'), 10) || 1,
  newsFilter: env('SZ_NEWS_FILTER', 'true') === 'true',
  lateConfirm: parseInt(env('SZ_LATE', '2'), 10) || 0,
  reEntry: env('SZ_REENTRY', 'true') === 'true',
  rr: parseFloat(env('SZ_RR', '3')) || 3
};
// v29: kaedah tetap sama dengan dashboard v29. Variables lama di GitHub (SZ_RR, SZ_PULLBACK dll) diabaikan
// supaya notifikasi tidak tersangkut pada kaedah lama. Letak SZ_METHOD=custom untuk guna variables semula.
// v53: enjin zon, SAMA dengan METHOD dalam dashboard: TP1/TP2 di zon lawan kurang 3 pip (sentuh), SL tambah 3 pip atau luar doji (candle tutup)
const PIP = /XAU/.test(SYMBOL) ? 0.1 : /XAG/.test(SYMBOL) ? 0.01 : /JPY/.test(SYMBOL) ? 0.01 : /^frx/.test(SYMBOL) ? 0.0001 : 1;
const SPR = SYMBOL === 'frxXAUUSD' ? 0.25 : 0;   // spread rujukan, ditolak daripada semua keputusan
const METHOD_V53 = { requireZone: false, requireBBMA: false, requireHTF: false, asiaFilter: false, sessLN: false, roomFilter: false, bbwFilter: false, slStruct: false, beR: 0,
  pullback: false, pbDeep: false, extFilter: false, lateConfirm: 0, reEntry: false, entrySrc: 'ema', minGrade: 1,
  requireBias: false, confirm: true, rr: 1, slMult: 0.5, zoneTP: true, pad: 3 * PIP, noScore: SYMBOL !== 'frxXAUUSD', newsFilter: true };
if (env('SZ_METHOD', 'v53') !== 'custom') Object.assign(CFG, METHOD_V53);
// v53.13 (emas): M15 dan H1 = TP1 tetap, SL di swing TF besar (+3 pip, disentuh, jarak 0.5x hingga 2x TP); M5 SL $8, keras $16; semua TF tiada TP1 10 pip atau kurang. SAMA dengan slGold dalam dashboard
const SWG = { M15: 15, H1: 25 }, SWTF = { M15: 'M30', H1: 'D1' };
const slOf = tf => { if (SCM) return tf === 'M5' ? { entrySrc: 'scm', kuat: env('SZ_KUAT', 'false') === 'true' } : {}; if (SYMBOL !== 'frxXAUUSD' || env('SZ_METHOD', 'v53') === 'custom') return {}; const g = SWG[tf]; return Object.assign({ minTP: 1 }, g ? { fixTP: g, tp2Zone: false, swSL: true, slTouch: true, slMin: g * 0.5, slMax: g * 2 } : tf === 'M5' ? { fixSL: 8, hardSL: 16 } : {}); };
const ALERT_TPSL = env('SZ_ALERT_TPSL', 'true') === 'true';
const ALERT_NEWS = env('SZ_ALERT_NEWS', 'true') === 'true';
const SETUP_ALERT = env('SZ_SETUP_ALERT', 'off');   // off | re3 | lengkap | all3 | all
const TFS = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400, W1: 604800 };
const HTF = { M5: 'H1', M15: 'H1', M30: 'H4', H1: 'H4', H4: 'D1', D1: 'W1', W1: 'W1', M1: 'M15' };
const LABEL = { frxXAUUSD: 'XAUUSD', frxXAGUSD: 'XAGUSD', frxEURUSD: 'EURUSD', frxGBPUSD: 'GBPUSD', frxUSDJPY: 'USDJPY' };
const STATE_FILE = path.join(__dirname, env('SZ_STATE', 'sz-state.json'));
const MODE = env('MODE', 'signal');   // signal | watchdog | weekly
const NEWS_FILE = path.join(__dirname, '..', 'signalzone', 'news.json');
const ENDPOINTS = ['wss://api.derivws.com/trading/v1/options/ws/public', 'wss://ws.derivws.com/websockets/v3?app_id=1089'];

const readState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { return {}; } };
const writeState = s => fs.writeFileSync(STATE_FILE, JSON.stringify(s));
const dp = p => p < 20 ? 5 : p < 1000 ? 3 : 2;
const fmt = (v, ref) => Number(v + OFFSET).toFixed(dp(ref));
const sym = LABEL[SYMBOL] || SYMBOL;

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const t = setTimeout(() => { try { ws.close(); } catch (e) {} reject(new Error('timeout ' + url)); }, 15000);
    ws.onopen = () => { clearTimeout(t); resolve(ws); };
    ws.onerror = () => { clearTimeout(t); reject(new Error('gagal sambung ' + url)); };
  });
}
function client(ws) {
  let id = 1; const pend = new Map();
  ws.onmessage = ev => { let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString()); } catch (e) { return; }
    const p = pend.get(m.req_id); if (!p) return; pend.delete(m.req_id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m); };
  return obj => new Promise((resolve, reject) => {
    const rid = id++; obj.req_id = rid; pend.set(rid, { resolve, reject });
    setTimeout(() => { if (pend.has(rid)) { pend.delete(rid); reject(new Error('tiada jawapan')); } }, 20000);
    ws.send(JSON.stringify(obj));
  });
}
// candle: W1 dibina daripada D1 (minggu bermula Isnin) sama seperti dashboard; lebih 5000 diambil berperingkat
const BC = {};
async function getBars(send, tf, count, now) {   // simpan dalam ingatan: TF yang sama tidak diminta dua kali dalam satu semakan
  const key = tf + '|' + count; if (BC[key]) return BC[key];
  for (let a = 0; ; a++) {
    try { return BC[key] = await getBars0(send, tf, count, now); }
    catch (e) { if (a >= 2 || !/rate limit|tiada jawapan|server error/i.test(e.message)) throw e; await new Promise(r => setTimeout(r, 12000)); }   // had permintaan Deriv: tunggu dan cuba lagi
  }
}
async function getBars0(send, tf, count, now) {
  const w = tf === 'W1', sec = w ? 86400 : TFS[tf], want = w ? Math.min(5000, count * 7) : count; let out = [], end = 'latest';
  for (let g = 0; g < 6 && out.length < want; g++) {
    const r = await send({ ticks_history: SYMBOL, end, style: 'candles', granularity: sec, count: Math.min(5000, want - out.length), adjust_start_time: 1 });
    const c = (r.candles || []).map(b => ({ t: +b.epoch, o: +b.open, h: +b.high, l: +b.low, c: +b.close })), add = out.length ? c.filter(b => b.t < out[0].t) : c;
    if (!add.length) break; out = add.concat(out); end = add[0].t - 1;
  }
  if (w) { const k = []; out.forEach(b => { const t = Math.floor((b.t - 345600) / 604800) * 604800 + 345600, x = k[k.length - 1]; if (x && x.t === t) { x.h = Math.max(x.h, b.h); x.l = Math.min(x.l, b.l); x.c = b.c; } else k.push({ t, o: b.o, h: b.h, l: b.l, c: b.c }); }); out = k; }
  return out.filter(b => b.t + TFS[tf] <= now + 1);
}
async function getMa5(send, tf, now) {   // arah MA M5 (SMA 60 lawan 250): emas M15 dan H1, bila penapis dihidupkan. Sama dengan dashboard
  if (!CFG.requireMA5 || !/XAU/.test(SYMBOL) || (tf !== 'M15' && tf !== 'H1')) return null;
  const b = await getBars(send, 'M5', 19600, now); if (b.length < 300) throw new Error('data M5 tak cukup'); let f = 0, s = 0;
  return b.map((x, i) => { f += x.c - (i >= 60 ? b[i - 60].c : 0); s += x.c - (i >= 250 ? b[i - 250].c : 0); return { t: x.t + 300, d: i >= 249 ? (f / 60 > s / 250 ? 1 : -1) : 0 }; });
}
async function getSw(send, tf, now) {   // swing TF besar untuk SL; gagal = TF itu dilangkau, bukan dikira tanpa SL
  const b = SWTF[tf]; if (!slOf(tf).swSL) return null;
  return SZ.swings(await getBars(send, b, 1600, now), TFS[b]);
}
async function getSc(send, tf, now, bars) {   // arah M15 + H1 untuk scalping M5; candle yang lewat sampai dilengkapkan daripada M5
  if (!SCM || tf !== 'M5') return null;
  const a = SZ.isiTF(await getBars(send, 'M15', 1600, now), 900, bars), b = SZ.isiTF(await getBars(send, 'H1', 1600, now), 3600, bars);
  if (a.length < 400 || b.length < 450) throw new Error('data M15/H1 tak cukup'); return SZ.scalpCtx(a, b);
}
const HC = {};
async function getHtf(send, tf, now) {   // arah EMA 5/13 TF besar, sekali sahaja setiap TF
  const h = HTF[tf]; if (!h || h === tf) return null; if (HC[h]) return HC[h];
  let e5 = null, e13 = null; const a5 = 2 / 6, a13 = 2 / 14, out = [];
  (await getBars(send, h, 1600, now)).forEach(b => { e5 = e5 == null ? b.c : b.c * a5 + e5 * (1 - a5); e13 = e13 == null ? b.c : b.c * a13 + e13 * (1 - a13); out.push({ t: b.t + TFS[h], d: e5 > e13 ? 1 : e5 < e13 ? -1 : 0 }); });
  return HC[h] = out;
}
let DEAD = null;   // kod notifikasi yang dah tamat (disimpan dalam rekod, terus diabaikan)
let PUSH = null;   // v53.24: keputusan hantaran setiap telefon, diterbit dalam status.json (tanpa kod langganan) supaya dashboard tunjuk bila notifikasi tidak sampai
const idKod = u => require('crypto').createHash('sha256').update(u).digest('hex').slice(0, 10);
const catat = (s, x) => { if (PUSH) { const k = idKod(s.endpoint); PUSH[k] = Object.assign(PUSH[k] || {}, x); } };
async function sendAll(subs, payload) {
  let ok = 0;
  for (const s of subs) {
    try { await webpush.sendNotification(s, JSON.stringify(payload), { TTL: 1800, urgency: 'high' }); ok++; catat(s, { ok: Math.floor(Date.now() / 1000), gagal: null }); }
    catch (e) {
      catat(s, { gagal: e.statusCode || 'sambungan' });
      if (e.statusCode === 404 || e.statusCode === 410) process.exitCode = 1;   // sekali sahaja bagi setiap kod: larian ditanda gagal, GitHub hantar emel
      if ((e.statusCode === 404 || e.statusCode === 410) && DEAD && !DEAD.includes(s.endpoint)) DEAD.push(s.endpoint);
      if (e.statusCode === 404 || e.statusCode === 410) console.log('Kod notifikasi sudah tamat (' + (s.endpoint || '').slice(8, 40) + '…). Aktifkan semula dalam app dan simpan kod baru dalam secret PUSH_SUB_ANDROID / PUSH_SUB_IPHONE.');
      else console.log('Gagal hantar:', e.statusCode || '', e.body || e.message);
    }
  }
  console.log(`Dihantar: ${ok}/${subs.length} · ${payload.title}`);
}

async function main() {
  if (!process.env.VAPID_PRIVATE || !process.env.PUSH_SUB_SZ) { console.log('Secret VAPID_PRIVATE atau PUSH_SUB_SZ belum diisi.'); process.exitCode = 1; return; }
  webpush.setVapidDetails(SUBJECT, VAPID_PUBLIC, process.env.VAPID_PRIVATE.trim());
  // Kod notifikasi: PUSH_SUB_SZ (senarai asal) + slot tambahan PUSH_SUB_ANDROID / PUSH_SUB_IPHONE / PUSH_SUB_EXTRA.
  // Satu kod rosak tidak menjejaskan yang lain; kod sama (endpoint sama) dihantar sekali sahaja.
  let subs = [];
  for (const k of ['PUSH_SUB_SZ', 'PUSH_SUB_ANDROID', 'PUSH_SUB_IPHONE', 'PUSH_SUB_EXTRA']) {
    const v = (process.env[k] || '').trim(); if (!v) continue;
    try { const j = JSON.parse(v); (Array.isArray(j) ? j : [j]).forEach(x => { if (x && x.endpoint) subs.push(x); }); }
    catch (e) { console.log('Kod dalam secret ' + k + ' tidak sah (salin semula dari app):', e.message); }
  }
  // Kod tambahan dalam repo: notifier/push-subs.json (kod langganan sahaja; tanpa kunci VAPID rahsia ia tidak boleh dipakai untuk hantar notifikasi)
  try { const f = JSON.parse(fs.readFileSync(path.join(__dirname, 'push-subs.json'), 'utf8')); (Array.isArray(f) ? f : [f]).forEach(x => { if (x && x.endpoint && x.keys) subs.push({ endpoint: x.endpoint, expirationTime: x.expirationTime || null, keys: x.keys }); }); }
  catch (e) { if (e.code !== 'ENOENT') console.log('push-subs.json tidak sah:', e.message); }
  const seen = new Set(); subs = subs.filter(x => !seen.has(x.endpoint) && seen.add(x.endpoint));
  if (!subs.length) { console.log('Tiada kod notifikasi yang sah.'); process.exitCode = 1; return; }
  const state = readState(); state.dead = Array.isArray(state.dead) ? state.dead.slice(-20) : []; DEAD = state.dead; PUSH = state.push = state.push || {};
  const SEMUA = subs.map(x => ({ e: x.endpoint, id: idKod(x.endpoint), n: /apple/.test(x.endpoint) ? 'iPhone' : /fcm|google/.test(x.endpoint) ? 'Android' : 'Pelayar' }));
  for (const k of Object.keys(PUSH)) if (!SEMUA.some(x => x.id === k)) delete PUSH[k];
  { const n0 = subs.length; subs = subs.filter(x => !state.dead.includes(x.endpoint)); if (n0 !== subs.length) console.log('Abaikan ' + (n0 - subs.length) + ' kod notifikasi yang dah tamat.'); }
  writeState(state);

  // ---------- MOD PEMANTAU: amaran jika semakan signal berhenti berjalan
  if (MODE === 'watchdog') {
    const repo = process.env.GITHUB_REPOSITORY || 'ajwadzaidi69/WADDEYFX';
    let w = null;
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/signalzone.yml/runs?per_page=5&status=success`, { headers: { Authorization: 'Bearer ' + (process.env.GITHUB_TOKEN || ''), Accept: 'application/vnd.github+json' } });
      w = ((await r.json()).workflow_runs || [])[0];
    } catch (e) { console.log('Gagal semak status run:', e.message); return; }
    if (!w) { console.log('Tiada run berjaya ditemui'); return; }
    const age = (Date.now() - Date.parse(w.updated_at)) / 60000, d = new Date(), wd = d.getUTCDay(), h = d.getUTCHours();
    const closed = wd === 6 || (wd === 5 && h >= 21) || (wd === 0 && h < 22);
    console.log(`Semakan signal terakhir berjaya ${age.toFixed(0)} minit lalu${closed ? ' (pasaran emas tutup)' : ''}`);
    if (!closed && age > 30 && !state.wdAlert) {
      await sendAll(subs, { title: '⚠️ Notifikasi signal terhenti', body: `Tiada semakan ${Math.round(age)} minit. Semak dashboard.`, tag: 'wsz-watchdog' });
      state.wdAlert = Date.now();
    } else if (state.wdAlert && age <= 15) {
      await sendAll(subs, { title: '✅ Notifikasi signal pulih', body: 'Signal berjalan semula.', tag: 'wsz-watchdog' });
      delete state.wdAlert;
    }
    writeState(state); return;
  }

  if (String(process.env.TEST) === 'true') {
    await sendAll(subs, { title: 'Waddey Signal Zone', body: `Notifikasi berjaya sampai ✅ ${sym}: ${SCM ? 'Signal Scalping M5' : NOTI_TF.join(', ')} dan berita akan dihantar ke sini.`, tag: 'wsz-test' }); writeState(state);
    return;
  }

  // --- amaran berita (dari signalzone/news.json yang dikemas kini oleh workflow berita)
  let now = Date.now() / 1000;
  if (ALERT_NEWS && MODE === 'signal') {
    try {
      const news = JSON.parse(fs.readFileSync(NEWS_FILE, 'utf8')).events || [];
      state.news = state.news || {};
      // v44: berita serentak digabung jadi satu notifikasi, dengan anggaran gerak biasa (kajian 2022-2026), dan satu lagi bila fasa liar tamat
      const NCAT = [[/Non-Farm/, 'NFP (Pekerjaan)', 102], [/Federal Funds|FOMC Statement/, 'FOMC (Kadar faedah)', 121], [/FOMC Press/, 'FOMC sidang media', 121], [/CPI/, 'CPI (Inflasi)', 181], [/PPI/, 'PPI (Inflasi kilang)', 70], [/PCE/, 'PCE (Inflasi)', 78], [/Retail Sales/, 'Jualan runcit', 76], [/GDP/, 'GDP (Ekonomi)', 92], [/Unemployment Claims/, 'Tuntutan pengangguran', 68], [/ISM/, 'ISM PMI', 83], [/JOLTS/, 'JOLTS (Kekosongan kerja)', 79], [/Powell/, 'Ucapan Powell', 69], [/PMI/, 'Flash PMI', 83], [/ADP/, 'ADP (Pekerjaan)', 66], [/Consumer|Sentiment/, 'Keyakinan pengguna', 68], [/Minutes/, 'Minit FOMC', 66]];
      const cat = ts => { for (const [re, nm, pp] of NCAT) if (ts.some(x => re.test(x))) return { nm, pp }; return { nm: ts[0], pp: 66 }; };
      const grp = {};
      news.filter(n => n.impact === 'High').forEach(n => (grp[n.t] = grp[n.t] || []).push(n));
      for (const t of Object.keys(grp).map(Number)) {
        const es = grp[t], c = cat(es.map(e => e.title)), mins = (t - now) / 60, cty = es[0].country;
        const hm = new Date(t * 1000).toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kuala_Lumpur' });
        const kPre = t + '|pra', kPost = t + '|lepas';
        if (mins > 0 && mins <= 30 && !state.news[kPre] && !es.some(e => state.news[t + '|' + e.title])) {
          state.news[kPre] = 1; writeState(state);
          const f0 = es.find(e => e.forecast), fc1 = f0 ? `Jangkaan ${f0.forecast}${f0.previous ? ', sebelum ' + f0.previous : ''}` : '';
          await sendAll(subs, { title: `⚠️ ${c.nm.replace(/ \(.*\)/, '')} dalam ${Math.round(mins)} minit (${hm})`, body: `Emas boleh gerak ~${c.pp} pip. Jangan buka trade baru.${fc1 ? '\n' + fc1 : ''}`, tag: 'wsz-news' });
        }
        if (mins <= -15 && mins > -30 && !state.news[kPost]) {
          state.news[kPost] = 1; writeState(state);
          await sendAll(subs, { title: `✅ ${c.nm.replace(/ \(.*\)/, '')} tamat`, body: 'Fasa liar selesai. Ikut signal biasa.', tag: 'wsz-news' });
        }
      }
      for (const k of Object.keys(state.news)) if (+k.split('|')[0] < now - 86400) delete state.news[k];
    } catch (e) { console.log('Tiada fail berita:', e.message); }
  }

  let ws = null;
  for (const u of ENDPOINTS) { try { ws = await connect(u); break; } catch (e) { console.log(e.message); } }
  if (!ws) throw new Error('Tidak dapat sambung ke Deriv');
  const send = client(ws);
  try { const r = await send({ time: 1 }); if (r.time) now = r.time; } catch (e) {}

  // waktu berita USD impak tinggi untuk tapis berita
  try { CFG.newsT = (JSON.parse(fs.readFileSync(NEWS_FILE, 'utf8')).events || []).filter(n => n.impact === 'High' && String(n.country).toUpperCase() === 'USD').map(n => n.t); } catch (e) { CFG.newsT = []; }
  // v29: bias D1 (harga tutup candle D1 vs EMA50 D1) untuk label Searah D1 / Lawan D1
  let bias = null;
  try {
    const dr = await send({ ticks_history: SYMBOL, end: 'latest', style: 'candles', granularity: 86400, count: 600, adjust_start_time: 1 });
    const a = 2 / 51; let e = null; bias = [];
    (dr.candles || []).map(b => ({ t: +b.epoch, c: +b.close })).filter(b => b.t + 86400 <= now + 1).forEach(b => { e = e == null ? b.c : b.c * a + e * (1 - a); bias.push({ t: b.t + 86400, d: b.c > e ? 1 : b.c < e ? -1 : 0 }); });
  } catch (e) { console.log('gagal ambil D1 untuk bias:', e.message); }

  // ---------- MOD LAPORAN MINGGUAN: prestasi signal 7 hari terakhir (kaedah sama dengan dashboard)
  // laporan mingguan juga dihantar oleh semakan biasa (jadual GitHub untuk weekly.yml kadang-kadang terlepas)
  const nd = new Date(now * 1000), wd0 = nd.getUTCDay(), hr0 = nd.getUTCHours();
  const sun = new Date(Date.UTC(nd.getUTCFullYear(), nd.getUTCMonth(), nd.getUTCDate() - (wd0 === 0 ? 0 : wd0))).toISOString().slice(0, 10);
  const dueWeekly = MODE === 'signal' && ((wd0 === 0 && hr0 >= 13) || (wd0 === 1 && hr0 < 6)) && state.weeklySent !== sun;
  if (MODE === 'weekly' || dueWeekly) {
    const since = now - 7 * 86400, lines = []; let rosak = 0; let tot = { n: 0, tp: 0, sl: 0, r: 0 }, sea = { w: 0, n: 0 }, law = { w: 0, n: 0 };
    for (const tf of SCM ? ['M5'] : TFLIST) {
      const sec = TFS[tf]; if (!sec) continue;
      try {
        const bars = await getBars(send, tf, tf === 'M1' ? 9000 : tf === 'M5' ? 5000 : 1600, now), htf = await getHtf(send, tf, now), swT = await getSw(send, tf, now), ma5 = await getMa5(send, tf, now), zmd = await getSc(send, tf, now, bars);
        const R = SZ.compute(bars, Object.assign({}, CFG, slOf(tf), { tfSec: sec, htf, swT, ma5, zmd, bias: sec < 86400 ? bias : null, newsT: CFG.newsT }), bars.length);
        const out = []; let open = null;
        R.marks.forEach(x => { if (x.type === 'buy' || x.type === 'sell') { if (open && !open.res) { open.res = 'inv'; open.r = 0; } open = { t: x.t, d: x.type === 'buy' ? 1 : -1, e: x.price, sl: x.sl, tags: x.tags || [], res: null }; out.push(open); }
          else if (open && !open.res) { const rk = Math.abs(open.e - open.sl); if (x.r != null) { const v = x.r * rk - SPR; open.res = v > 0 ? 'tp' : 'sl'; open.r = v / rk; open.h1 = x.type === 'tp' && !x.dot; } else if (x.type === 'tp') { open.res = 'tp'; open.r = CFG.rr; } else if (x.type === 'sl') { open.res = 'sl'; open.r = -1; } else if (x.type === 'be') { open.res = 'be'; open.r = 0; } else if (x.type === 'inv') { open.res = 'inv'; open.r = (R.C[x.k] - open.e) * open.d / rk; } } });
        const wk = out.filter(o => o.t >= since && o.res), tp = wk.filter(o => o.res === 'tp').length, sl = wk.filter(o => o.res === 'sl').length, rr = wk.reduce((a, o) => a + (o.r || 0), 0), pipW = /XAU/.test(SYMBOL) ? 0.1 : /XAG/.test(SYMBOL) ? 0.01 : /JPY/.test(SYMBOL) ? 0.01 : /^frx/.test(SYMBOL) ? 0.0001 : 1, pw = Math.round(wk.reduce((a, o) => a + (o.r || 0) * Math.abs(o.e - o.sl), 0) / pipW); tot.p = (tot.p || 0) + pw;
        const win = o => o.res === 'tp' || (o.res === 'inv' && o.r > 0);
        wk.forEach(o => { if (o.tags.includes('Searah D1')) { sea.n++; if (win(o)) sea.w++; } else if (o.tags.includes('Lawan D1')) { law.n++; if (win(o)) law.w++; } });
        tot.n += wk.length; tot.tp += tp; tot.sl += sl; tot.r += rr;
        if (wk.length) lines.push(`${tf}: ${wk.length} signal${SCM ? ` (★ ${wk.filter(o => o.tags.includes('KUAT')).length})` : ''} · kena TP ${Math.round(wk.filter(o => o.h1).length / wk.length * 100)}% · untung ${Math.round(wk.filter(win).length / wk.length * 100)}% · ${rr >= 0 ? '+' : ''}${rr.toFixed(1)}R · ${pw >= 0 ? '+' : ''}${pw} pip`);
      } catch (e) { rosak++; console.log(tf, 'gagal:', e.message); }
    }
    if (rosak && !lines.length) { console.log('Laporan mingguan ditangguh: data gagal diambil.'); try { ws.close(); } catch (e) {} return; }   // jangan hantar laporan kosong; larian seterusnya cuba lagi
    const pc = o => o.n ? Math.round(o.w / o.n * 100) + '%' : '—';
    const body = (lines.join('\n') || 'Tiada signal selesai minggu ini.') + `\nSearah D1 menang ${pc(sea)} · Lawan D1 ${pc(law)}\nJumlah: ${tot.r >= 0 ? '+' : ''}${tot.r.toFixed(1)}R · ${(tot.p || 0) >= 0 ? '+' : ''}${tot.p || 0} pip (untung ${tot.tp} / rugi ${tot.sl}, selepas spread)`;
    console.log(body);
    await sendAll(subs, { title: `📊 Laporan mingguan ${sym}`, body, tag: 'wsz-weekly' });
    if (MODE === 'signal' || dueWeekly) { state.weeklySent = sun; writeState(state); }
    try { ws.close(); } catch (e) {}
    return;
  }
  state.tf = state.tf || {};
  // status ringkas untuk widget phone (diterbitkan ke cawangan 'status')
  const status = { t: now, sym, tf: {}, dxy: null, price: null };
  const d1Tag = tags => (tags || []).includes('Searah D1') ? 'searah' : (tags || []).includes('Lawan D1') ? 'lawan' : null;
  for (const tf of TFLIST) {
    const sec = TFS[tf]; if (!sec) continue;
    const wdg = STATUS_TFS.includes(tf), noti = NOTI_TF.includes(tf); if (!wdg && !noti) continue; if (wdg) status.tf[tf] = { s: 'tutup' };
    // TF tanpa candle baru sejak semakan lepas tiada apa untuk disemak (semua peristiwa dikira bila candle tutup)
    if (!wdg && state.tf[tf] && state.tf[tf].lastBar && now < state.tf[tf].lastBar + 2 * sec) { console.log(tf, 'tiada candle baru'); continue; }
    let bars;
    try {
      bars = await getBars(send, tf, 1600, now);
    } catch (e) { console.log(tf, 'gagal ambil data:', e.message); continue; }
    if (bars.length < 200) { console.log(tf, 'data tak cukup'); continue; }
    const lastT = bars[bars.length - 1].t;
    if (now - (lastT + sec) > Math.max(3600, sec * 2)) { console.log(tf, 'pasaran tutup'); continue; }
    let htf = null; try { htf = await getHtf(send, tf, now); } catch (e) { console.log(tf, 'gagal ambil TF besar:', e.message); }
    let swT = null; try { swT = await getSw(send, tf, now); } catch (e) { console.log(tf, 'gagal ambil swing TF besar:', e.message); continue; }
    let ma5 = null; try { ma5 = await getMa5(send, tf, now); } catch (e) { console.log(tf, 'gagal ambil arah MA M5:', e.message); continue; }
    let zmd = null; try { zmd = await getSc(send, tf, now, bars); } catch (e) { console.log(tf, 'gagal ambil arah M15/H1:', e.message); continue; }
    const R = SZ.compute(bars, Object.assign({}, CFG, slOf(tf), { tfSec: sec, htf, swT, ma5, zmd, bias: sec < 86400 ? bias : null }), 1500);
    if (SCM && tf !== 'M5') { R.marks = []; R.pos = null; R.pend = null; R.blocks = []; R.funnel = []; }   // TF lain arah sahaja, sama dengan dashboard
    if (wdg) {
      const r2 = v => Math.round(v * 100) / 100, P = R.pos, Q = R.pend;
      const lastSig = R.marks.filter(m => m.type === 'buy' || m.type === 'sell').pop();
      const lastRes = R.marks.filter(m => ['tp', 'sl', 'be', 'inv'].includes(m.type)).pop();
      status.price = r2(bars[bars.length - 1].c);
      status.tf[tf] = P ? { s: P.dir > 0 ? 'buy' : 'sell', e: r2(P.entry), sl: r2(P.sl), tp: r2(P.zone && !P.hit1 ? P.tp1 : P.tp), t: P.t + sec, d1: d1Tag(P.tags) }
        : Q ? { s: Q.dir > 0 ? 'pb-buy' : 'pb-sell', e: r2(Q.level), sl: r2(Q.sl), left: Q.left, t: Q.t + sec, d1: d1Tag(Q.tags) }
        : { s: 'tiada', last: lastSig ? { s: lastSig.type, t: lastSig.t + sec, res: lastRes && lastRes.t >= lastSig.t ? lastRes.type : null } : null };
      status.tf[tf].c = bars.slice(-32).map(b => [r2(b.o), r2(b.h), r2(b.l), r2(b.c)]);   // candle untuk chart widget
      // v50.2: data radar mini untuk widget (sama dengan radar Desk)
      const rad = status.rad = status.rad || { tf: {} };
      rad.tf[tf] = R.trend;
      if (htf && htf.length && HTF[tf] === 'H4') rad.tf.H4 = htf[htf.length - 1].d;
      if (tf === 'M5') {
        const px = bars[bars.length - 1].c, inD = (R.dem || []).some(z => px >= z.bot && px <= z.top), inS = (R.sup || []).some(z => px >= z.bot && px <= z.top);
        rad.zon = inD && !inS ? 1 : inS && !inD ? -1 : 0;
        rad.ruang = (R.blocks || []).some(b => /halang TP/.test(b.why) && b.t >= lastT - sec * 6) ? 0 : 1;
        const C = bars.map(b => b.c), n = C.length - 1, w = C.slice(-20), mu = w.reduce((a, v) => a + v, 0) / 20, sd = Math.sqrt(w.reduce((a, v) => a + (v - mu) ** 2, 0) / 20);
        let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = C[i] - C[i - 1], q = i <= 8 ? 1 / 8 : null; if (q) { g += Math.max(d, 0) * q; l += Math.max(-d, 0) * q; } else { g = (g * 7 + Math.max(d, 0)) / 8; l = (l * 7 + Math.max(-d, 0)) / 8; } } const rsi = l === 0 ? 100 : 100 - 100 / (1 + g / l);
        rad.bb = C[n] < mu - 2 * sd && rsi <= 20 ? 1 : C[n] > mu + 2 * sd && rsi >= 80 ? -1 : 0;
      }
      if (tf === 'H1' && bars.length > 30) { const n = bars.length - 1, ch = k => (bars[n].c / bars[n - k].c - 1) * 100, sc = ch(24) * 0.7 + ch(4) * 0.3;
        rad.emas = sc >= 0.8 ? 2 : sc >= 0.3 ? 1 : sc <= -0.8 ? -2 : sc <= -0.3 ? -1 : 0; }
    }
    const st = state.tf[tf] = state.tf[tf] || {};
    // peristiwa baru sejak candle terakhir yang disemak. GitHub selalunya jalankan workflow ~sekali sejam
    // (bukan setiap 5 minit), jadi semak semua candle sejak run lepas, maksimum 3 jam ke belakang.
    const since = Math.max(st.lastBar || (lastT - sec * 2), lastT - 3 * 3600, SCM ? MULA - sec : 0);
    const fresh = R.marks.filter(m => m.t > since && (['buy', 'sell', 'tp', 'tpn', 'sl', 'be', 'inv'].includes(m.type) || SZ.setupMatch(m, SETUP_ALERT)));
    st.lastBar = lastT;
    if (!noti) { console.log(tf, 'semak OK · notifikasi TF ini dimatikan'); continue; }
    const ref = bars[bars.length - 1].c;
    const age = m => { const mn = Math.round((now - (m.t + sec)) / 60); return mn >= 10 ? ` · ${mn >= 60 ? Math.floor(mn / 60) + 'j' + (mn % 60 ? ' ' + (mn % 60) + 'm' : '') : mn + 'm'} lalu` : ''; };
    // gabung: setup BBMA yang searah dengan signal BUY/SELL pada candle yang sama masuk ke dalam notifikasi signal
    const endOf = m => R.marks.slice(R.marks.indexOf(m) + 1).find(x => ['tp', 'sl', 'be', 'inv', 'buy', 'sell'].includes(x.type));
    const arah = !SCM && SYMBOL === 'frxXAUUSD' && CFG.zoneTP && ['M1', 'M5', 'M30'].includes(tf) ? ' (arah sahaja)' : '';   // v53.13: rugi dalam ujian, bukan arahan masuk
    for (const m of fresh) {
      if (SCM) {   // scalping M5: satu notifikasi masuk, satu notifikasi keluar
        const pp = v => Math.round(Math.abs(v - m.price) / PIP), g2 = v => `${v >= 0 ? '+' : ''}${Math.round(v / PIP)} pip`;
        if (m.type === 'buy' || m.type === 'sell') {
          if (endOf(m)) continue;   // sudah tamat sebelum sempat dihantar: hantar keputusan sahaja
          const lewat = now - (m.t + sec) >= 600, law = m.tags.includes('Lawan D1');
          await sendAll(subs, { title: `${m.type === 'buy' ? '🟢 BUY' : '🔴 SELL'} M5 ${m.star ? '★ KUAT' : 'BIASA'} @ ${fmt(m.price, ref)}${age(m)}`,
            body: `TP ${fmt(m.tp1, ref)} (${pp(m.tp1)} pip) · SL ${fmt(m.sl, ref)} (${pp(m.sl)} pip)\nLetak TP dan SL di MT5. Keluar awal bila notifikasi arah M15 bertukar.${lewat ? '\n⚠️ Lewat: semak harga dahulu' : ''}${law ? '\n⚠️ Lawan D1' : ''}${OFFSET ? ' · harga broker' : ''}`, tag: 'wsz-M5-' + m.t });
        } else if ((m.type === 'tp' || m.type === 'sl') && ALERT_TPSL) {
          const sg = R.marks.slice(0, R.marks.indexOf(m)).reverse().find(x => x.type === 'buy' || x.type === 'sell'); if (!sg || sg.t + sec < MULA) continue;
          const D = sg.type === 'buy' ? 1 : -1, nm = `${D > 0 ? 'BUY' : 'SELL'} M5`, net = ((m.exit != null ? m.exit : m.type === 'tp' ? sg.tp : sg.sl) - sg.price) * D - SPR;
          await sendAll(subs, { title: `${m.dot ? '🔁 KELUAR' : m.type === 'tp' ? '✅ TP' : '❌ SL'} ${nm} · ${g2(net)}${age(m)}`, body: `${m.dot ? `Arah M15 bertukar @ ${fmt(m.exit, ref)}. Tutup trade ini. ` : 'Trade selesai. '}Entry ${fmt(sg.price, ref)}. Pip bersih selepas spread.`, tag: 'wsz-res-M5-' + m.t });
        }
        continue;
      }
      if ((m.type === 'buy' || m.type === 'sell') && CFG.zoneTP) {
        const e = endOf(m); if (e && (e.type === 'tp' || e.type === 'sl')) continue;   // sudah tamat sebelum sempat dihantar: hantar keputusan sahaja
        const buy = m.type === 'buy', pp = v => Math.round(Math.abs(v - m.price) / PIP), near = SPR && Math.abs(m.tp1 - m.price) / m.price * 3600 < 1, law = m.tags.includes('Lawan D1');
        const x = [m.score != null ? `Peluang TP1 ${Math.round(m.score * 100)}%` : '', m.star ? '⭐ Terpilih' : '', law ? '⚠️ Lawan D1' : '', near ? '⚠️ TP1 terlalu dekat' : ''].filter(Boolean).join(' · ');
        await sendAll(subs, { title: `${buy ? '🟢 BUY' : '🔴 SELL'} ${tf}${arah} @ ${fmt(m.price, ref)}${age(m)}`,
          body: `TP1 ${fmt(m.tp1, ref)} (${pp(m.tp1)} pip)${m.tp2 != null ? ` · TP2 ${fmt(m.tp2, ref)}` : ''}\nSL ${fmt(m.sl, ref)} (${pp(m.sl)} pip, ${m.hard === m.sl ? 'keluar bila disentuh, letak di MT5' : 'candle tutup'})${m.hard != null && m.hard !== m.sl ? `\nSL KERAS ${fmt(m.hard, ref)} (${pp(m.hard)} pip, letak di MT5)` : ''}${x ? '\n' + x : ''}${OFFSET ? ' · harga broker' : ''}`, tag: 'wsz-' + tf + '-' + m.t });
      } else if (CFG.zoneTP && ['tpn', 'tp', 'sl'].includes(m.type)) {
        if (!ALERT_TPSL) continue;
        const sg = R.marks.slice(0, R.marks.indexOf(m)).reverse().find(x => x.type === 'buy' || x.type === 'sell'); if (!sg) continue;
        const D = sg.type === 'buy' ? 1 : -1, nm = `${D > 0 ? 'BUY' : 'SELL'} ${tf}`, sg2 = v => `${v >= 0 ? '+' : ''}${Math.round(v / PIP)} pip`;
        if (m.type === 'tpn') { const e = endOf(sg); if (e && e.type === 'tp' && fresh.includes(e)) continue; await sendAll(subs, { title: `✅ TP1 kena ${nm}${age(m)}`, body: `${sg2((sg.tp1 - sg.price) * D)} pada separuh. Baki tunggu TP2 ${fmt(sg.tp2, ref)} atau SL.`, tag: 'wsz-tp1-' + tf + '-' + m.t }); continue; }
        const net = (m.exit - sg.price) * D - SPR, t = m.type === 'sl' ? `❌ SL${m.hx ? ' KERAS' : ''} ${nm}` : m.part ? `${net > 0 ? '✅' : '⚠️'} TP1 dulu, baki SL ${nm}` : `✅ ${m.full ? 'TP2' : 'TP1'} ${nm}`;
        await sendAll(subs, { title: `${t} · ${sg2(net)}${age(m)}`, body: `Entry ${fmt(sg.price, ref)}. Trade selesai. Pip bersih selepas spread.`, tag: 'wsz-res-' + tf + '-' + m.t });
      } else if (m.type === 'buy' || m.type === 'sell') {
        const d = m.type === 'buy' ? 'BUY' : 'SELL';
        const KIND = ['Sah lewat', 'Masuk semula'], kind = m.tags.find(t => KIND.includes(t)), lawan = m.tags.includes('Lawan D1'), tg = m.tags.filter(t => !KIND.includes(t) && t !== 'Lawan D1' && !/ MA M5$/.test(t));
        const sup = (kind ? kind + ' · ' : '') + (tg.length ? tg.map(t => t === 'Searah D1' ? '⭐ Searah D1' : t).join(' · ') : 'EMA sahaja') + (lawan ? '\n⚠️ Lawan arah D1: kadar menang lebih rendah' : '');
        const stars = tg.length >= 2 ? '⭐⭐⭐' : tg.length === 1 ? '⭐⭐' : '⭐';
        const st = fresh.find(x => x.k === m.k && x.type === (m.type === 'buy' ? 'bbB' : 'bbS'));
        const stTxt = st ? `\n${st.lengkap ? '⭐ Setup BBMA lengkap' : 'Setup BBMA'}: ${st.list.join(' · ')} ${'⭐'.repeat(st.grade)}` : '';
        await sendAll(subs, { title: `${m.type === 'buy' ? '🟢' : '🔴'} ${d} ${tf} @ ${fmt(m.price, ref)}${age(m)}`,
          body: `SL ${fmt(m.sl, ref)} · TP ${fmt(m.tp, ref)}\n${lawan ? '⚠️ Lawan D1' : tg.includes('Searah D1') ? '⭐ Searah D1' : stars}${st && st.lengkap ? ' · BBMA lengkap' : ''}${OFFSET ? ' · harga broker' : ''}`, tag: 'wsz-' + tf + '-' + m.t });
      } else if (m.type === 'bbB' || m.type === 'bbS') {
        if (fresh.some(x => x.k === m.k && x.type === (m.type === 'bbB' ? 'buy' : 'sell'))) continue;   // sudah digabung dalam notifikasi signal
        const d = m.type === 'bbB' ? 'BUY' : 'SELL', w = m.why || {};
        const why = [w.htf ? 'TF besar searah' : '', w.zone ? (m.type === 'bbB' ? 'di Demand' : 'di Supply') : '', w.near ? 'dekat EMA50' : ''].filter(Boolean).join(' · ') || 'tiada sokongan tambahan';
        await sendAll(subs, { title: `📐 Setup ${d} ${tf} ${'⭐'.repeat(m.grade)}${age(m)}`,
          body: `${m.list.join(' · ')} @ ${fmt(bars[m.k].c, ref)}\nAmaran sahaja, bukan signal`, tag: 'wsz-bb-' + tf + '-' + m.t });
      } else if (ALERT_TPSL) {
        // pips trade ini (emas 1 pip = 0.10)
        const sg = R.marks.slice(0, R.marks.indexOf(m)).reverse().find(x => x.type === 'buy' || x.type === 'sell');
        const pipSz = /XAU/.test(SYMBOL) ? 0.1 : /XAG/.test(SYMBOL) ? 0.01 : /JPY/.test(SYMBOL) ? 0.01 : /^frx/.test(SYMBOL) ? 0.0001 : 1;
        const ex = !sg ? null : m.type === 'tp' ? sg.tp : m.type === 'sl' ? sg.sl : m.type === 'be' ? sg.price : R.C[m.k];
        const pp = sg && ex != null ? Math.round((ex - sg.price) * (sg.type === 'buy' ? 1 : -1) / pipSz) : null;
        const pTxt = pp == null ? '' : ` · ${pp >= 0 ? '+' : ''}${pp} pip`;
        const t = m.type === 'tp' ? `✅ TP ${tf}${pTxt}` : m.type === 'sl' ? `❌ SL ${tf}${pTxt}` : m.type === 'be' ? `⚪ Breakeven ${tf}` : `⚠️ Batal ${tf}${pTxt}`;
        const b = m.type === 'tp' ? `Untung +${CFG.rr}R. Trade selesai.` : m.type === 'sl' ? 'Rugi -1R. Trade selesai.' : m.type === 'be' ? 'Tutup di entry, 0R.' : 'Signal arah lawan keluar.';
        await sendAll(subs, { title: t + age(m), body: b, tag: 'wsz-res-' + tf + '-' + m.t });
      }
    }
    // v52.1: order limit baru (masih menunggu pullback): beritahu supaya masuk guna limit, bukan harga pasaran
    for (const o of (R.funnel || []).filter(f => f.st === 'order' && f.t > since && f.sl != null)) {
      if (!R.pend || R.pend.t !== o.t) continue;   // sudah diisi atau luput: notifikasi signal/keputusan akan menyusul
      const d = o.d > 0 ? 'BUY' : 'SELL', r0 = Math.abs(o.v - o.sl), tpL = o.v + o.d * r0 * CFG.rr;
      await sendAll(subs, { title: `⏳ Limit ${d} ${tf} @ ${fmt(o.v, ref)}`,
        body: `SL ${fmt(o.sl, ref)} · TP ${fmt(tpL, ref)} · luput ${R.pend.left} candle\nLetak order limit, jangan masuk harga pasaran.`, tag: 'wsz-ord-' + tf + '-' + o.t });
    }
    console.log(tf, `semak OK · ${fresh.length} peristiwa baru`);
  }
  // v53.13: Tembus Swing D1, SAMA dengan kad dalam dashboard (emas sahaja)
  if (SYMBOL === 'frxXAUUSD' && env('SZ_METHOD', 'v53') !== 'custom') {
    try {
      const m5 = await getBars(send, 'M5', 1600, now);
      if (m5.length > 300 && now - m5[m5.length - 1].t < 3900) {
        const r = SZ.swingBreak(m5, await getBars(send, 'H1', 1600, now), await getBars(send, 'D1', 1600, now)), end = m5[m5.length - 1].t + 300, ref = m5[m5.length - 1].c;
        const dari = Math.max(state.sw && state.sw.t || end - 600, end - 3 * 3600), ago = t => { const mn = Math.round((now - t) / 60); return mn >= 10 ? ` · ${mn >= 60 ? Math.floor(mn / 60) + 'j ' + (mn % 60) + 'm' : mn + 'm'} lalu` : ''; };
        state.sw = { t: end }; writeState(state);
        for (const x of r.trades) {
          const nm = x.d > 0 ? 'BUY' : 'SELL', pp = v => Math.round(Math.abs(v - x.e) / PIP);
          if (SCM && !LAMA && x.t >= MULA) continue;
          if (x.t > dari && !x.res) await sendAll(subs, { title: `${x.d > 0 ? '🟢' : '🔴'} ${nm} Tembus Swing D1 @ ${fmt(x.e, ref)}${ago(x.t)}`, body: `TP ${fmt(x.tp, ref)} (${pp(x.tp)} pip)\nSL ${fmt(x.sl, ref)} (${pp(x.sl)} pip, keluar bila disentuh, letak di MT5)${OFFSET ? ' · harga broker' : ''}`, tag: 'wsz-sw-' + x.t });
          if (x.res && x.x > dari && ALERT_TPSL) { const g = Math.round(((x.px - x.e) * x.d - SPR) / PIP); await sendAll(subs, { title: `${x.res === 'tp' ? '✅ TP' : '❌ SL'} ${nm} Tembus Swing D1 · ${g >= 0 ? '+' : ''}${g} pip${ago(x.x)}`, body: `Entry ${fmt(x.e, ref)}. Trade selesai. Pip bersih selepas spread.`, tag: 'wsz-sw-res-' + x.t }); }
        }
        console.log('Tembus Swing D1 semak OK ·', r.pos ? 'aktif ' + (r.pos.d > 0 ? 'BUY ' : 'SELL ') + r.pos.e : 'menunggu', '· atas', r.up, 'bawah', r.dn, 'trend', r.trend);
      }
    } catch (e) { console.log('Tembus Swing D1 gagal:', e.message); }
  }
  // v53.24: Trend H4 (dot + MA), SAMA dengan kad dalam dashboard (emas sahaja)
  if (SYMBOL === 'frxXAUUSD' && env('SZ_METHOD', 'v53') !== 'custom') {
    try {
      const q = await getBars(send, 'H4', 1600, now);
      if (q.length > 400 && now - q[q.length - 1].t < 14400 * 2 + 3600) {
        const r = SZ.trendH4(q, await getBars(send, 'H1', 1600, now)), end = r.last.t, ref = q[q.length - 1].c, dari = Math.max(state.th && state.th.t || end - 1, end - 14400), ago = t => { const mn = Math.round((now - t) / 60); return mn >= 10 ? ` · ${mn >= 60 ? Math.floor(mn / 60) + 'j ' + (mn % 60) + 'm' : mn + 'm'} lalu` : ''; };
        state.th = { t: end }; writeState(state);
        for (const x of r.trades) {
          const nm = x.d > 0 ? 'BUY' : 'SELL';
          if (SCM && !LAMA && x.t >= MULA) continue;
          if (x.t > dari && !x.res) await sendAll(subs, { title: `${x.d > 0 ? '🟢' : '🔴'} ${nm} Trend H4 @ ${fmt(x.e, ref)}${ago(x.t)}`, body: `SL ${fmt(x.sl, ref)} (${Math.round(Math.abs(x.sl - x.e) / PIP)} pip, letak di MT5)\nTiada TP: keluar bila notifikasi dot bertukar${OFFSET ? ' · harga broker' : ''}`, tag: 'wsz-th-' + x.t });
          if (x.res && x.x > dari) { const g = Math.round(((x.px - x.e) * x.d - SPR) / PIP); await sendAll(subs, { title: `${x.res === 'sl' ? '❌ SL' : '🔁 KELUAR'} ${nm} Trend H4 · ${g >= 0 ? '+' : ''}${g} pip${ago(x.x)}`, body: x.res === 'sl' ? `Entry ${fmt(x.e, ref)}. Trade selesai.` : `Dot H4 bertukar @ ${fmt(x.px, ref)}. Tutup trade ini. Entry ${fmt(x.e, ref)}.`, tag: 'wsz-th-res-' + x.t }); }
        }
        console.log('Trend H4 semak OK ·', r.pos ? 'aktif ' + (r.pos.d > 0 ? 'BUY ' : 'SELL ') + r.pos.e : 'menunggu', JSON.stringify(r.last));
      }
    } catch (e) { console.log('Trend H4 gagal:', e.message); }
  }
  // kekuatan USD (sama dengan dashboard): 6 pasangan utama, H1, pemberat ala DXY
  try {
    const PAIRS = [['frxEURUSD', -1, .576], ['frxUSDJPY', 1, .136], ['frxGBPUSD', -1, .119], ['frxUSDCAD', 1, .091], ['frxUSDCHF', 1, .036], ['frxAUDUSD', -1, .042]];
    const got = [];
    for (const p of PAIRS) { try { const r = await send({ ticks_history: p[0], end: 'latest', style: 'candles', granularity: 3600, count: 150, adjust_start_time: 1 }); const c = (r.candles || []).map(b => ({ t: +b.epoch, c: +b.close })); if (c.length >= 60) got.push({ p, c }); } catch (e) {} }
    if (got.length >= 3) {
      const maps = got.map(g => new Map(g.c.map(b => [b.t, b.c]))), ts = got[0].c.map(b => b.t).filter(t => maps.every(m => m.has(t)));
      const W = got.reduce((a, g) => a + g.p[2], 0), idx = ts.map(t => got.reduce((a, g, i) => a + g.p[1] * g.p[2] * Math.log(maps[i].get(t)), 0) / W);
      const n = idx.length - 1, ch = b => Math.round((Math.exp(idx[n] - idx[Math.max(0, n - b)]) - 1) * 10000) / 100;
      const ema = (a, l) => { const k = 2 / (l + 1); let e = a[0]; return a.map(v => e = v * k + e * (1 - k)); };
      const e20 = ema(idx, 20), e50 = ema(idx, 50), tr = e20[n] > e50[n] && e20[n] > e20[n - 3] ? 1 : e20[n] < e50[n] && e20[n] < e20[n - 3] ? -1 : 0;
      const d1 = ch(24), h4 = ch(4), sc = d1 * 0.7 + h4 * 0.3, lv = sc >= 0.25 ? 2 : sc >= 0.08 ? 1 : sc <= -0.25 ? -2 : sc <= -0.08 ? -1 : 0;
      status.dxy = { lv, d1, h4, h1: ch(1), w1: ch(120), tr, t: ts[n] + 3600 };
    }
  } catch (e) { console.log('DXY gagal:', e.message); }
  try {   // v50.2: radar: bias D1 dan berita USD impak tinggi (24 jam akan datang + 15 minit lepas)
    const rad = status.rad = status.rad || { tf: {} };
    if (bias && bias.length) rad.d1 = bias[bias.length - 1].d;
    const ev = (JSON.parse(fs.readFileSync(NEWS_FILE, 'utf8')).events || []).filter(n => n.impact === 'High' && String(n.country).toUpperCase() === 'USD' && n.t >= now - 900 && n.t <= now + 86400).sort((a, b) => a.t - b.t);
    rad.news = [...new Map(ev.map(n => [n.t, { t: n.t, n: String(n.title || '').slice(0, 24) }])).values()].slice(0, 4);
  } catch (e) { console.log('radar gagal:', e.message); }
  status.push = SEMUA.map(x => { const z = PUSH[x.id] || {}; return { id: x.id, n: x.n, ok: z.ok || null, gagal: z.gagal || null, mati: state.dead.includes(x.e) }; }); writeState(state);
  try { fs.writeFileSync(path.join(__dirname, 'status.json'), JSON.stringify(status)); console.log('status.json:', JSON.stringify(status)); } catch (e) {}
  writeState(state);
  try { ws.close(); } catch (e) {}
}
main().catch(e => { console.log('Ralat:', e.message); process.exitCode = 1; });
