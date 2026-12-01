// Stock Alert → 🧵 เฝ้าระวังพิเศษ: groups → sub-groups of long-lead CODEs (cable), status per CODE, 3-year use, Admin editor + Excel import
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/xlsx/**', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(require.resolve('xlsx/dist/xlsx.full.min.js'), 'utf8') }));
  const p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html', 'utf8')); }).listen(8862);
  await p.goto('http://localhost:8862/'); await p.waitForTimeout(1500);
  // watched CODEs: below Min / runs out before LT / no Min yet / fine / not in Item stock
  await p.evaluate(() => {
    const it = (code, desc, qty, min, max, lt, level, ex) => Object.assign({ code, desc, comment: '', unit: 'M', qty, locs: [['STORE1', qty]], by: 'DS13', min, max, notUse: false, note: '', lt, ltSrc: 'real', pend: 0, pendList: [], pendStale: 0, booked: 0, bookedBy: [], isOut: qty <= 0, level, suggest: level === 'high' ? 900 : 0, watch: 1 }, ex || {});
    const S = window.__M.getStockAlert;
    S.items = S.items.concat([it('16300044', 'ARMOURED CABLE 4C x 2.5', 120, 500, 1500, 90, 'high'), it('16800042', 'ARMOURED CABLE 4C x 4.0', 800, 300, 1200, 120, 'ok'),
      it('16800021', 'FLAME RETARDANT 1.5', 2000, null, null, 60, 'nomin'), it('16301208', 'CONTROL CABLE', 900, 200, 2000, 45, 'ok', { pend: 500 })]);
    const m = (y) => ({ m: Array(36).fill(0), y, tot: y[0] + y[1] + y[2], avgM: (y[0] + y[1] + y[2]) / 36 });
    S.watch = { n: 5, groups: [{ g: 'TNB Project', subs: [{ s: 'Armoured multicable', codes: [{ code: '16300044', note: '' }, { code: '16800042', note: '' }] }, { s: 'Internal wiring', codes: [{ code: '16800021', note: 'FLAME RETARDANT' }, { code: '16899999', note: 'old code' }] }] },
      { g: 'MEA Project', subs: [{ s: 'Internal wiring', codes: [{ code: '16301208', note: 'CONTROL CABLE' }] }] }],
      usage: { months: 36, from: '202312', to: '202611', use: { '16300044': m([3000, 3600, 4200]), '16800042': m([4000, 3800, 4600]), '16800021': m([2400, 2400, 2400]), '16301208': m([600, 700, 500]) } } };
    window.__M.saveStockWatch = undefined;
  });
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  await p.locator('aside nav button', { hasText: 'Stock Alert' }).first().click(); await p.waitForTimeout(1500);
  const tab = p.locator('[role=tab]', { hasText: 'เฝ้าระวังพิเศษ' });
  check('tab shows the number of watched CODEs', /5/.test(await tab.innerText()), await tab.innerText());
  check('red badge on the tab = CODEs that need attention (2)', (await tab.locator('.bd').innerText()) === '2' && /ต้องดูแล 2/.test(await tab.innerText()), await tab.innerText());
  check('the other tab shows its own badge (ต้องสั่ง)', await p.locator('[role=tab]', { hasText: 'สินค้าที่ต้องสั่งเติม' }).locator('.bd').count() === 1);
  await p.locator('.zq-sa-vt').screenshot({ path: OUT + 'sa_tabs.png' });
  await tab.click(); await p.waitForTimeout(600);
  const t = await p.locator('main').innerText();
  check('groups and sub-groups', /TNB Project/.test(t) && /MEA Project/.test(t) && /Armoured multicable/.test(t) && /Internal wiring/.test(t), t.slice(0, 600));
  check('Shipment period shown', /36 เดือนล่าสุด/.test(t), t.slice(0, 400));
  const row = c => p.locator('.zq-sw-r', { hasText: c }).first().innerText();
  const r1 = await row('16300044'), r2 = await row('16800042'), r3 = await row('16800021'), r4 = await row('16899999'), r5 = await row('16301208');
  check('below Min → "ต่ำกว่า Min — ต้องสั่ง" + how much', /ต่ำกว่า Min — ต้องสั่ง/.test(r1) && /ควรสั่ง\s*900/.test(r1), r1);
  check('above Min but 800 m lasts ~2 months < LT 120 days → "จะหมดก่อนของใหม่มา"', /จะหมดก่อนของใหม่มา/.test(r2), r2);
  check('no Min → suggestion from the 3-year average (200 m/month × 60 d × 1.5 ≈ 593)', /ยังไม่ตั้ง Min/.test(r3) && /แนะนำ 593/.test(r3) && /ใช้ค่านี้/.test(r3), r3);
  check('yearly bars + average per month', /4,200/.test(r1) && /เฉลี่ย 300 M\/เดือน/.test(r1), r1);
  check('CODE not in Item stock is shown, not hidden', /ไม่พบใน Item stock/.test(r4), r4);
  check('pending order counts (900 + 500 ค้างรับ, 50 m/month) → ปกติ', /ปกติ/.test(r5) && /ค้างรับ 500/.test(r5), r5);
  const sum = await p.locator('.zq-sw-sum').innerText();
  check('summary: ต้องดูแล 2', /^2\s*\n?\s*⚠ ต้องดูแล/m.test(sum.trim()) || /2\s+⚠ ต้องดูแล/.test(sum.replace(/\n/g, ' ')), sum);
  await p.locator('.zq-sw-sum button', { hasText: 'ต้องดูแล' }).click(); await p.waitForTimeout(300);
  check('filter "ต้องดูแล" keeps only 2 rows', await p.locator('.zq-sw-r:not(.hd)').count() === 2, await p.locator('.zq-sw-r:not(.hd)').count());
  await p.locator('.zq-sw-sum button', { hasText: 'ต้องดูแล' }).click(); await p.waitForTimeout(200);
  await p.locator('.zq-sa-t button', { hasText: 'MEA Project' }).click(); await p.waitForTimeout(300);
  check('group chip shows one group', !/TNB Project/.test(await p.locator('.zq-sw-grp').first().innerText()) && await p.locator('.zq-sw-grp').count() === 1);
  await p.locator('.zq-sa-t button', { hasText: 'ทุกกลุ่ม' }).click(); await p.waitForTimeout(200);
  await p.screenshot({ path: OUT + 'sa_watch.png', fullPage: true });
  // Admin: "ใช้ค่านี้" saves Min / Max for that CODE (keeps LT source)
  await p.locator('.zq-sw-r', { hasText: '16800021' }).locator('button', { hasText: 'ใช้ค่านี้' }).click(); await p.waitForTimeout(300);
  const call = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'saveStockAlertItem').pop());
  check('ใช้ค่านี้ → saveStockAlertItem(16800021, Min 593, Max 1193)', call && call[1][1] === '16800021' && call[1][2].min === 593 && call[1][2].max === 1193 && call[1][2].lt === '', call);
  // editor: import the Cable List workbook, then save
  await p.locator('button', { hasText: 'จัดการรายการ' }).click(); await p.waitForTimeout(400);
  const D = p.locator('[role=dialog][aria-label="จัดการรายการเฝ้าระวัง"]');
  check('editor lists the groups with their CODEs', await D.locator('input[aria-label="ชื่อกลุ่ม"]').count() === 2 && /16300044/.test(await D.locator('textarea').first().inputValue()));
  const X = require('xlsx'), wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['TNB Project'], ['List muticable fot TNB Armoured Cable'], ['CODE', 'Details'], [16300044, 'Armoured 4C'], [16300045, 'Armoured 5C x 2.5'], ['TNB Project'], ['internal wirin'], ['CODE', 'Details'], [16800021, 'FLAME RETARDANT'], [16800022, 'FLAME RETARDANT']]), 'TNB');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['MEA Project'], ['internal wirin'], ['CODE', 'Details'], [16301209, 'CONTROL CABLE'], [16301210, 'CONTROL CABLE']]), 'MEA');
  const xf = OUT + 'cable_list_test.xlsx'; X.writeFile(wb, xf);
  await D.locator('input[type=file]').setInputFiles(xf); await p.waitForTimeout(1200);
  const info = await D.locator('.zq-em-msg').first().innerText().catch(() => '');
  check('import: new CODEs only — a CODE already in the group is not added again', /CODE ใหม่ 4/.test(info), info);
  const names = await D.locator('input[aria-label="ชื่อหมวด"]').evaluateAll(a => a.map(x => x.value));
  check('import: sub-groups from the title rows', names.includes('List muticable fot TNB Armoured Cable') && names.filter(n => n === 'internal wirin').length === 2, names);
  await D.locator('input[aria-label="ชื่อหมวด"]').nth(2).fill('Armoured multicable (new)');
  await D.locator('button', { hasText: 'บันทึก' }).click(); await p.waitForTimeout(500);
  const sv = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'saveStockWatch').pop());
  const G = sv && sv[1][1];
  check('save sends groups → sub-groups → codes', G && G.length === 2 && G[0].g === 'TNB Project' && G[0].subs.some(s => s.s === 'Armoured multicable (new)' && s.codes.some(c => c.code === '16300045' && c.note === 'Armoured 5C x 2.5')) && G[1].subs.some(s => s.s === 'internal wirin' && s.codes.length === 2), G);
  check('editor closed after save', !(await D.count()));
  console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'all checks passed'); console.log('errors:', errs);
  srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
