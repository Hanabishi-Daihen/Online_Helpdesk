// Estimate Cost: 🔎 ค้นหารายการที่เบิก — one table row per CODE × project unit, project / department filters, open a unit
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
  const tab = p.locator('[role=tab]', { hasText: 'ค้นหารายการที่เบิก' });
  check('two modes: per project / ค้นหารายการที่เบิก (renamed)', await tab.count() === 1 && await p.locator('[role=tab]', { hasText: 'รายโปรเจกต์' }).count() === 1 && await p.locator('[role=tab]', { hasText: 'ค้นหา CODE ทุกโปรเจกต์' }).count() === 0);
  await tab.click(); await p.waitForTimeout(300);
  const q = p.locator('input[aria-label="ค้นหารายการที่เบิก"]');
  await q.fill('4642'); await q.press('Enter'); await p.waitForTimeout(600);
  let call = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'getEstCodeSearch').pop());
  check('search sent with empty filters', call && call[1][1] === '4642' && call[1][2] && call[1][2].proj === '' && call[1][2].dept === '', call);
  const rows = p.locator('table.zq-ec-rt tbody tr'), cell = (r, c) => rows.nth(r).locator('td').nth(c).innerText();
  check('one table (no cards): a row per CODE × project unit', await p.locator('article.zq-ec-code').count() === 0 && await rows.count() === 3, await rows.count());
  check('headers: CODE · รายการ · Details (โปรเจกต์ · Unit) · ลูกค้า · แผนก · จำนวนสุทธิ · COST · เบิกล่าสุด', (await p.locator('table.zq-ec-rt thead th').allInnerTexts()).join('|') === '#|CODE|รายการ|Details (โปรเจกต์ · Unit)|ลูกค้า|แผนก|จำนวนสุทธิ|COST|เบิกล่าสุด', await p.locator('table.zq-ec-rt thead th').allInnerTexts());
  check('Details: project + Unit (PP1030D · Unit 01, from the schedule number; PP1024 · Unit 02 without a letter)', /PP1030D\s*Unit 01/.test(await cell(0, 3)) && /PP1024\s*Unit 02/.test(await cell(1, 3)) && /PP104301/.test(await cell(2, 3)) && /Unit 01/.test(await cell(2, 3)), [await cell(0, 3), await cell(1, 3), await cell(2, 3)]);
  check('grouped by CODE: the CODE is written once, with how many units', /46420024[\s\S]*2 Unit/.test(await cell(0, 1)) && (await cell(1, 1)).trim() === '' && /46420025/.test(await cell(2, 1)));
  check('summary: 2 CODE · 3 Unit · 3 รายการ · COST total, department per row', /2\s*CODE/.test(await p.locator('.zq-ec-sum').innerText()) && /3\s*Unit/.test(await p.locator('.zq-ec-sum').innerText()) && /-15,836\.60/.test(await p.locator('.zq-ec-sum').innerText()) && /CONTROL WIRING, TANKING/.test(await cell(1, 5)), await p.locator('.zq-ec-sum').innerText());
  await p.locator('select[aria-label="เรียงรายการ"]').selectOption('date'); await p.waitForTimeout(200);
  check('sort: newest issue first, CODE written on every row', /PP1030D/.test(await cell(0, 3)) && /PP1024/.test(await cell(1, 3)) && /46420024/.test(await cell(1, 1)));
  await p.locator('select[aria-label="เรียงรายการ"]').selectOption('code');
  await p.locator('input[aria-label="กรองโปรเจกต์"]').fill('pp1030d'); await p.locator('input[aria-label="กรองโปรเจกต์"]').press('Enter'); await p.waitForTimeout(600);
  call = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'getEstCodeSearch').pop());
  check('project filter sent to the server (upper case)', call && call[1][2].proj === 'PP1030D', call);
  check('project list offers projects and units from the Shipment data', await p.locator('#zq-ec-pjl option[value="PP1030D"]').count() === 1 && await p.locator('#zq-ec-pjl option[value="PP1030D02"]').count() === 1);
  await p.locator('button', { hasText: '✕ โปรเจกต์' }).click(); await p.locator('button', { hasText: '🔎 ค้นหา' }).click(); await p.waitForTimeout(600);
  await p.locator('select[aria-label="แผนก"]').selectOption('TANKING'); await p.waitForTimeout(700);
  call = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'getEstCodeSearch').pop());
  check('department change searches again with that department; rows of other departments hidden', call && call[1][2].dept === 'TANKING' && await rows.count() === 1 && /PP1024/.test(await cell(0, 3)), [call, await rows.count()]);
  await p.locator('select[aria-label="แผนก"]').selectOption('*'); await p.waitForTimeout(700);
  await p.locator('[data-ec-search]').screenshot({ path: OUT + 'ec_code.png' });
  await rows.first().locator('button', { hasText: 'PP1030D' }).click(); await p.waitForTimeout(1000);
  check('click a project → per-project mode with its Estimate cost', await p.locator('[role=tab][aria-selected=true]', { hasText: 'รายโปรเจกต์' }).count() === 1 && await p.locator('.zq-ec-tb tbody tr').count() > 0 && /PP1030D01/.test(await p.locator('main').innerText()));
  console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'all checks passed'); console.log('errors:', errs);
  srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
