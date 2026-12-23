// Kemas kini makro.json: real yield AS 10 tahun (FRED DFII10) dan COT emas (CFTC). Data awam, tanpa kunci.
const fs = require('fs'), path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'signalzone', 'makro.json');
const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(r.status + ' ' + u); return r; };
const ymd = d => d.toISOString().slice(0, 10);
(async () => {
  let old = {}; try { old = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) {}
  const m = { yield: old.yield || null, cot: old.cot || null };
  try {
    const t = await (await get('https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFII10&cosd=' + ymd(new Date(Date.now() - 90 * 864e5)))).text();
    const a = t.trim().split(/\r?\n/).slice(1).map(l => l.split(',')).filter(x => x[1] && isFinite(+x[1])).map(x => [x[0], +x[1]]), n = a.length - 1;
    if (n >= 20) m.yield = { d: a[n][0], v: a[n][1], c5: +(a[n][1] - a[n - 5][1]).toFixed(2), c20: +(a[n][1] - a[n - 20][1]).toFixed(2) };
  } catch (e) { console.log('yield gagal, guna data lama:', e.message); }
  try {
    const q = 'cftc_contract_market_code=088691&$select=report_date_as_yyyy_mm_dd,noncomm_positions_long_all,noncomm_positions_short_all,open_interest_all&$order=report_date_as_yyyy_mm_dd%20DESC&$limit=156';
    const a = (await (await get('https://publicreporting.cftc.gov/resource/6dca-aqww.json?' + q)).json()).map(r => ({ d: r.report_date_as_yyyy_mm_dd.slice(0, 10), l: +r.noncomm_positions_long_all, s: +r.noncomm_positions_short_all, o: +r.open_interest_all }));
    if (a.length === 156 && a.every(x => x.o > 0)) { const net = a.map(x => (x.l - x.s) / x.o);
      m.cot = { d: a[0].d, l: a[0].l, s: a[0].s, dl: a[0].l - a[1].l, ds: a[0].s - a[1].s, pct: Math.round(net.filter(v => v < net[0]).length / 156 * 100) }; }
  } catch (e) { console.log('COT gagal, guna data lama:', e.message); }
  if (!m.yield && !m.cot) process.exit(1);
  fs.writeFileSync(out, JSON.stringify(m)); console.log(JSON.stringify(m));
})();
