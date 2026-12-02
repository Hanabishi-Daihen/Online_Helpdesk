// Estimate Cost (Admin): 🔎 ค้นหา CODE ทุกโปรเจกต์ — which projects issued a CODE, open one of them
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 960 } }), p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(8848);
  await p.goto('http://localhost:8848/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const M = window.__M;
    M.getEstMeta = { ok: true, ver: '1', range: '01/01/2023 – 05/11/2026', last: { ok: true, time: '18/11/2026 04:05:00', msg: 'ok' }, cfg: {}, hasUrl: true,
      names: { '1030P1': { no: 'PP1030D01', cust: 'SESCO', mva: '30', kv: '115' }, '1030P2': { no: 'PP1030D02', cust: 'SESCO', mva: '30', kv: '115' } },
      sum: [['CONTROL WIRING', '1030P1', 'PP103001', 5, -43047.8, '05/11/2026', '20261105'], ['CONTROL WIRING', '1030P2', 'PP103002', 5, -43047.8, '04/11/2026', '20261104'], ['CONTROL WIRING', '1024P2', 'PP102402', 2, -900, '01/10/2026', '20261001'],
        ['TANKING', '1030P1', 'PP103001', 1, -75, '01/11/2026', '20261101'], ['CORE SHEARING', '1043P1', 'PP104301', 4, -10, '01/09/2026', '20260901']] };
    M.getEstCost = { cat: '1030P1', project: 'PP103001', cols: [], lines: [
      ['37000017', 'Winding Thermometer', '20261105', 'MF241A/PP1030D01-02', 'CONTROL WIRING', 'WH1', 2, 'EA', 33949.07, -67898.15, 'USR1'],
      ['4556PP1030C00201', 'Annunciator', '20261104', '154862/3098', 'CONTROL WIRING', 'WH1', 1, 'EA', 37800, 37800, 'USR1'],
      ['4556PP1030C00201', 'Annunciator', '20261103', '154860/3098', 'CONTROL WIRING', 'WH1', 1, 'EA', 37800, -37800, 'USR1'],
      ['46420024', 'SOCKET RELAY PYFZ-14 (FOR MY4N)', '20261102', '154850/3090', 'CONTROL WIRING', 'WH1', 67, 'PC', 190.575, -12768.5, 'USR2'],
      ['46420024', 'SOCKET RELAY PYFZ-14 (FOR MY4N)', '20261101', '154849/3090', 'CONTROL WIRING', 'WH1', 2, 'PC', 190.575, -381.15, 'USR2'],
      ['10190005', 'HEX BOLT M6x20', '20261101', '154000/1', 'TANKING', 'WH2', 50, 'PC', 1.5, -75, 'USR3']] };
    M.saveEstCfg = { 'CONTROL WIRING': { title: 'ESTIMATE COST OF CONTROL CABINET', sign: ['P.Approver', 'C.Checker', 'Y.Preparer'] } };
    M.getEstCodeSearch = { total: 2, more: false, range: '01/01/2023 – 05/11/2026', codes: [
      { code: '46420024', desc: 'SOCKET RELAY PYFZ-14 (FOR MY4N)', unit: 'PC', n: 5, qty: 81, cost: -15436.6, projects: [
        { cat: '1030P1', no: 'PP1030D01', cust: 'SESCO', n: 2, qty: 69, cost: -13149.65, last: '02/11/2026', first: '01/11/2026', depts: ['CONTROL WIRING'] },
        { cat: '1024P2', no: 'PP102402', cust: '', n: 3, qty: 12, cost: -2286.95, last: '01/10/2026', first: '20/09/2026', depts: ['CONTROL WIRING', 'TANKING'] }] },
      { code: '46420025', desc: 'SOCKET RELAY PYF-08', unit: 'PC', n: 1, qty: 4, cost: -400, projects: [
        { cat: '1043P1', no: 'PP104301', cust: 'MEA', n: 1, qty: 4, cost: -400, last: '01/09/2026', first: '01/09/2026', depts: ['CORE SHEARING'] }] }] };
    M.getShipSource = { url: '', hours: 0, last: null, sheetUrl: '' };
  });
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(500);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('premwit');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  await p.locator('aside nav button:has-text("Estimate Cost")').first().click(); await p.waitForTimeout(1000);
  const tab = p.locator('[role=tab]', { hasText: 'ค้นหา CODE ทุกโปรเจกต์' });
  check('two modes: per project / search CODE in every project', await tab.count() === 1 && await p.locator('[role=tab]', { hasText: 'รายโปรเจกต์' }).count() === 1);
  await tab.click(); await p.waitForTimeout(300);
  const q = p.locator('input[aria-label="ค้นหา CODE ทุกโปรเจกต์"]');
  await q.fill('4642'); await q.press('Enter'); await p.waitForTimeout(600);
  const call = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'getEstCodeSearch').pop());
  check('search sent', call && call[1][1] === '4642', call);
  const cards = p.locator('article.zq-ec-code');
  check('one card per CODE with its projects, newest first', await cards.count() === 2 && /PP1030D01[\s\S]*PP102402/.test(await cards.first().innerText()), await cards.first().innerText());
  check('card totals: 2 projects, net qty 81, cost', /2\s*โปรเจกต์/.test(await cards.first().innerText()) && /81\.00/.test(await cards.first().innerText()) && /-15,436\.60/.test(await cards.first().innerText()), await cards.first().innerText());
  check('departments per project', /CONTROL WIRING, TANKING/.test(await cards.first().innerText()));
  await p.locator('select[aria-label="แผนก"]').selectOption('TANKING'); await p.waitForTimeout(300);
  check('department filter: only projects issued by TANKING', await cards.first().locator('tbody tr').count() === 1 && /PP102402/.test(await cards.first().innerText()) && /ไม่มีการเบิกในแผนก TANKING/.test(await cards.nth(1).innerText()));
  await p.locator('select[aria-label="แผนก"]').selectOption('*'); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + 'ec_code.png', fullPage: true });
  await cards.first().locator('button', { hasText: 'PP1030D01' }).click(); await p.waitForTimeout(1000);
  check('click a project → per-project mode with its Estimate cost', await p.locator('[role=tab][aria-selected=true]', { hasText: 'รายโปรเจกต์' }).count() === 1 && await p.locator('.zq-ec-tb tbody tr').count() > 0 && /PP1030D01/.test(await p.locator('main').innerText()));
  console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'all checks passed'); console.log('errors:', errs);
  srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
