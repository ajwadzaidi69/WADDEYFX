import { chromium } from 'playwright';
const b = await chromium.launch();
const out = {};
for (const [dev, vp] of [['android', { width: 412, height: 915 }], ['iphone', { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, locale: 'ms-MY', timezoneId: 'Asia/Kuala_Lumpur' });
  const pg = await ctx.newPage(); const errs = [], cons = [];
  pg.on('pageerror', e => errs.push(String(e).slice(0, 200))); pg.on('console', m => { if (m.type() === 'error') cons.push(m.text().slice(0, 160)); });
  await pg.goto('http://127.0.0.1:8000/signalzone/index.html'); await pg.waitForTimeout(16000);
  const rep = {};
  for (const tf of ['M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1']) {
    await pg.evaluate(t => { const x = document.querySelector(`#tfSeg button[data-tf=${t}]`); x && x.click(); }, tf); await pg.waitForTimeout(6000);
    rep[tf] = await pg.evaluate(() => [document.getElementById('stBar').textContent, (document.getElementById('vMethod') || {}).innerText?.split('\n')[1] || '', document.querySelectorAll('.skel').length]);
  }
  await pg.evaluate(() => document.querySelector('#tfSeg button[data-tf=M5]').click()); await pg.waitForTimeout(5000);
  await pg.screenshot({ path: `out/${dev}_dash.png` });
  await pg.evaluate(() => document.getElementById('navDesk').click()); await pg.waitForTimeout(7000);
  rep.desk = await pg.evaluate(() => ['dkSub', 'dkDec', 'dkK1', 'dkK4'].map(i => document.getElementById(i).textContent));
  await pg.screenshot({ path: `out/${dev}_desk.png` });
  await pg.evaluate(() => document.getElementById('navLog').click()); await pg.waitForTimeout(3000);
  for (const t of ['zb', 'mtf', 'lot', 'news', 'opt', 'set']) { await pg.evaluate(() => document.getElementById('navDash').click()); await pg.evaluate(t => document.querySelector(`#tabbar button[data-t=${t}]`).click(), t); await pg.waitForTimeout(1200); }
  out[dev] = { rep, errs, cons: [...new Set(cons)].slice(0, 6) }; await ctx.close();
}
console.log('LAPORAN', JSON.stringify(out)); await b.close();
