// ตารางงาน: 👤 ผู้รับผิดชอบ (Design) — column, filter by person, search, new projects waiting for a name, Admin sets a name,
// history, Admin imports the Control Schedule .xlsx (ProjectOwner.gs)
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/xlsx/**', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(require.resolve('xlsx/dist/xlsx.full.min.js'), 'utf8') }));
  const d = x => { const t = new Date(); t.setDate(t.getDate() + x); return String(t.getDate()).padStart(2, '0') + '/' + String(t.getMonth() + 1).padStart(2, '0') + '/' + t.getFullYear(); };
  const R = (id, proc, s, f, cust) => [id, '30/40', '115/22', '', cust, '', '', '', proc, d(s), d(f)];
  const rows = [R('PP1048B01', 'TN', -3, 5, 'Gulf Development'), R('PP1048B02', 'TO', 2, 9, 'Gulf Development'), R('PP1057D01', 'TO', 4, 12, 'JICA Cambodia'),
    R('PP1043A01', 'TN', 6, 14, 'MEA'), R('PP1062D01', 'TN', 8, 16, 'Sesco'), R('PP1050B01', 'TO', 10, 18, 'Anurak Green Power')];
  const own = { v: 'v1', m: { PP1048B: ['Thutchanon', 'cs'], PP1057D: ['Nuttapol', 'cs'], PP1043A: ['Tawee', 'manual'], PP1050B: ['Panudech', 'cs'], PP1062D: ['', 'new'], PP0035B: ['Koson', 'cs'] } };
  await ctx.addInitScript(([rows, own]) => {
    let M; Object.defineProperty(window, '__M', { configurable: true, get() { return M; }, set(v) { M = v; M.getSchedules = rows; M.getProjectOwners = own;
      M.getProjectOwnerLog = { project: 'PP1062D', rows: [{ time: '01/12/2026 09:00:00', old: 'Koson', name: '', src: 'manual-off', by: 'Admin' }] };
      M.setProjectOwner = { v: 'v2', m: Object.assign({}, own.m, { PP1062D: ['Premwit', 'manual'] }) }; M.importProjectOwners = { add: 1, change: 1 }; } });
    try { localStorage.removeItem('zqOwn'); sessionStorage.clear(); } catch (e) {}
  }, [rows, own]);
  const p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html', 'utf8')); }).listen(8864);
  await p.goto('http://localhost:8864/'); await p.waitForTimeout(1500);
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  await p.locator('aside nav button', { hasText: 'ตารางงานการผลิต' }).first().click(); await p.waitForTimeout(1500);
  const tb = p.locator('table tbody tr'), main = p.locator('main');
  check('6 jobs shown', await tb.count() === 6, await tb.count());
  check('owner column: header + names (Design by project: PP1048B01 / 02 → Thutchanon)', /ผู้รับผิดชอบ/.test(await p.locator('table thead').innerText()) && /Thutchanon/.test(await tb.nth(0).innerText()) && /Thutchanon/.test(await tb.nth(1).innerText()), await tb.nth(0).innerText());
  check('new project from the schedule → 🆕 รอระบุ · manual name marked แก้เอง', /รอระบุ/.test(await p.locator('tr', { hasText: 'PP1062D01' }).innerText()) && /แก้เอง/.test(await p.locator('tr', { hasText: 'PP1043A01' }).innerText()));
  const flt = p.locator('button[aria-pressed]');
  check('filter row: people with job counts + ไม่ระบุ', /กรองตามผู้รับผิดชอบ/.test(await main.innerText()) && await flt.filter({ hasText: 'Thutchanon' }).count() === 1 && /2/.test(await flt.filter({ hasText: 'Thutchanon' }).innerText()) && await flt.filter({ hasText: 'รอระบุ' }).count() === 1);
  check('Admin banner: 1 new project waiting for a name', /รอระบุผู้รับผิดชอบ 1 โปรเจกต์/.test(await main.innerText()));
  await flt.filter({ hasText: 'Thutchanon' }).click(); await p.waitForTimeout(400);
  check('pick Thutchanon → 2 jobs', await tb.count() === 2, await tb.count());
  await flt.filter({ hasText: 'Nuttapol' }).click(); await p.waitForTimeout(400);
  check('+ Nuttapol → 3 jobs', await tb.count() === 3, await tb.count());
  await p.locator('button', { hasText: 'แสดงทุกคน' }).click(); await p.waitForTimeout(300);
  await flt.filter({ hasText: 'รอระบุ' }).click(); await p.waitForTimeout(300);
  check('รอระบุ → 1 job (PP1062D01)', await tb.count() === 1 && /PP1062D01/.test(await tb.first().innerText()));
  await p.locator('button', { hasText: 'แสดงทุกคน' }).click(); await p.waitForTimeout(300);
  await p.locator('tr', { hasText: 'PP1050B01' }).locator('button', { hasText: 'Panudech' }).click(); await p.waitForTimeout(300);
  check('click a name in the table → filter by that person', await tb.count() === 1 && await flt.filter({ hasText: 'Panudech' }).getAttribute('aria-pressed') === 'true');
  await p.locator('button', { hasText: 'แสดงทุกคน' }).click(); await p.waitForTimeout(300);
  const q = p.locator('input[placeholder*="ค้นหา ID"]');
  if (await q.count()) { await q.fill('nuttapol'); await p.waitForTimeout(500); check('search finds the owner name', await tb.count() === 1, await tb.count()); await q.fill(''); await p.waitForTimeout(300); }
  await p.screenshot({ path: OUT + 'sched_owner.png' });
  // Admin: set a name on a project without one
  await p.locator('tr', { hasText: 'PP1062D01' }).locator('button[aria-label^="แก้ผู้รับผิดชอบ"]').click(); await p.waitForTimeout(500);
  const D = p.locator('[role=dialog][aria-label="ผู้รับผิดชอบ PP1062D"]');
  check('dialog with history', /Koson/.test(await D.innerText()) && /ประวัติ/.test(await D.innerText()), await D.innerText());
  await D.locator('input[aria-label="ชื่อผู้รับผิดชอบ"]').fill('Premwit'); await D.locator('button', { hasText: 'บันทึก' }).click(); await p.waitForTimeout(600);
  const call = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'setProjectOwner').pop());
  check('save → setProjectOwner(PP1062D, Premwit)', call && call[1][1] === 'PP1062D' && call[1][2] === 'Premwit', call);
  check('table updated + marked แก้เอง', /Premwit/.test(await p.locator('tr', { hasText: 'PP1062D01' }).innerText()) && /แก้เอง/.test(await p.locator('tr', { hasText: 'PP1062D01' }).innerText()));
  // Admin imports the Control Schedule (same layout as the department file: title row, headers on row 2, PROCESS NO. in B, DESIGN BY in M)
  const X = require('xlsx'), wb = X.utils.book_new(), H = ['NO.', 'PROCESS NO.', 'END USER', 'PURCHASER', 'CAPACITY', 'VOLTAGE', 'UNITS', 'TYPE OF CUBICLE', 'RECEIVED SPEC.', 'NOTICE APP.AWG.', 'PLAN DS REVIEW', 'PLAN SUBMIT DWG.', 'DESIGN BY', 'CHECK BY'];
  const r = (n, pp, d) => [String(n), pp, 'End user', '', '', '', 1, 'LCC', '', '', '', '', d, 'Panuwat'];
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([[], H, r(1, 'PP0035B', 'Koson'), r(2, 'PP1048B', 'Thutchanon'), r(3, 'PP1057D', 'Thutchanon'), r(4, 'PP1043A', 'Premwit'), r(5, 'PP1064D', 'JAPAN'), r(6, 'PP1065B', '-'), r(7, 'PP1050B', 'Panudech')]), 'CONTROL SCHEDULE');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['other']]), 'MF Schedule');
  const xf = OUT + 'control_schedule_test.xlsx'; X.writeFile(wb, xf);
  await p.locator('button', { hasText: 'นำเข้า Control Schedule' }).click(); await p.waitForTimeout(400);
  const I = p.locator('[role=dialog][aria-label="นำเข้า Control Schedule"]');
  await I.locator('input[type=file]').setInputFiles(xf); await p.waitForTimeout(1500);
  const it = await I.innerText();
  check('import preview: 6 named, 1 blank skipped; new 1 (Japan), changed 2 (PP1057D, and PP1043A over Admin name), same 3', /6 โปรเจกต์ที่มีชื่อ/.test(it) && /"-" 1/.test(it) && /แทนชื่อที่ Admin ตั้งเอง/.test(it) && await I.locator('input[type=checkbox]').count() === 3, it.slice(0, 900));
  await I.locator('input[aria-label="รับ PP1043A"]').uncheck();
  await I.locator('button', { hasText: 'บันทึก 2 รายการ' }).click(); await p.waitForTimeout(600);
  const ic = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'importProjectOwners').pop());
  check('import sends only the ticked rows', ic && JSON.stringify(ic[1][1].map(x => x[0]).sort()) === '["PP1057D","PP1064D"]' && ic[1][1].some(x => x[0] === 'PP1064D' && x[1] === 'Japan'), ic && ic[1][1]);
  const calls = await p.evaluate(() => (window.__calls || []).filter(c => c[0] === 'getProjectOwners').length);
  check('owners asked once (no call per row)', calls === 1, calls);
  console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'all checks passed'); console.log('errors:', errs);
  srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
