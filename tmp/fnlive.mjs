import { chromium } from 'playwright';
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
for (let i = 0; i < 20; i++) { await pg.goto('https://ajwadzaidi69.github.io/WADDEYFX/signalzone/?v=' + Date.now()); await pg.waitForTimeout(3000); const v = await pg.evaluate(() => document.body.innerText.includes('v52.1')); if (v) break; await pg.waitForTimeout(15000); }
await pg.waitForTimeout(15000);
await pg.evaluate(() => document.getElementById('navDesk').click()); await pg.waitForTimeout(25000);
for (const k of ['M5', 'M15', 'M30', 'H1']) {
  await pg.evaluate(k => document.querySelector('#fnChips button[data-k=' + k + ']').click(), k); await pg.waitForTimeout(2500);
  console.log('FN', k, await pg.evaluate(() => document.getElementById('fnSum').textContent));
  console.log('   ', JSON.stringify(await pg.evaluate(() => [0, 1, 2, 3, 4, 5].map(i => document.getElementById('fnV' + i).textContent + ' | ' + document.getElementById('fnS' + i).textContent))));
  console.log('   LOG', JSON.stringify(await pg.evaluate(() => [...document.querySelectorAll('#fnLog .e')].map(e => e.innerText))));
}
console.log('SPR', JSON.stringify(await pg.evaluate(()=>({n:sprHist.length,last:sprHist.slice(-5),chip:document.getElementById('sprChip').hidden?'':document.getElementById('sprChip').textContent,dec:document.getElementById('dkDecTxt').textContent,lg:document.getElementById('dkLogHd').textContent,k:[1,2,3].map(i=>document.getElementById('dkK'+i).textContent)}))));console.log('ERR', JSON.stringify(errs)); await b.close();
