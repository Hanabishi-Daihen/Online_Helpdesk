// บัญชี Admin: one-time setup code per account, switch off the shared ADMIN_PASSCODE
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } }), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message));
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(8855);
  await p.goto('http://localhost:8855/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__unit = [];
    window.__adm = []; let A = { me: 'a.admin', min: 8, sharedOff: false, passcodeSet: true, passcodeWeak: true, sharedUsable: false, users: [{ user: 'a.admin', name: 'A.Admin', hasPass: true, last: '' }, { user: 'somchai', name: 'S.Somchai', hasPass: false, last: '', setupExp: '' }] };
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {};
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { inner.withFailureHandler(f); return w; },
        api(t, fn, a) {
          if (fn === 'getSystemHealth') { setTimeout(() => ok({ checkedAt: '01/12/2026 09:00', warn: ['ซิงค์ Item stock ไม่สำเร็จ 2 ครั้งติดกัน'], mailQuota: 90, mailSent7: 3, mailFail: [], triggers: {}, lastBackup: null, errDays: {}, errors: [], audit: [], syncAlert: { to: ['admin@example.co.th'], custom: '', off: false, after: 2, fail: [{ name: 'Item stock', n: 2, first: '01/12/2026 06:00', last: '01/12/2026 07:00', msg: 'HTTP 404', mailed: '01/12/2026 07:00' }] } }), 20); return; }
          if (fn === 'getArchiveInfo') { setTimeout(() => ok({ plan: [{ k: 'iss', label: 'เคสที่ปิดแล้ว', total: 900, move: 300, years: 2 }, { k: 'ord', label: 'ใบสั่ง (Order Item)', total: 400, move: 0, years: 2 }, { k: 'audit', label: 'Log การแก้ไข', total: 5000, move: 1200, years: 1 }, { k: 'mail', label: 'Log อีเมล', total: 10, move: 0, years: 1 }], last: null, url: '', years: 2, logYears: 1 }), 20); return; }
          if (fn === 'searchArchive') { window.__adm.push([fn, a[1], a[2]]); setTimeout(() => ok({ rows: [{ k: 'iss', id: 'C-001', title: 'Panel', text: 'desc', who: 'S.Somchai', date: '01/01/2023', st: 'Closed' }], total: 1, url: 'x' }), 20); return; }
          if (fn === 'saveSyncAlertTo') { window.__adm.push([fn, a[1]]); setTimeout(() => ok({ to: ['store@example.co.th'], custom: 'store@example.co.th', off: false, after: 2, fail: [] }), 20); return; }
          if (fn === 'getAdminUsers') { setTimeout(() => ok(JSON.parse(JSON.stringify(A))), 20); return; }
          if (fn === 'newAdminSetupCode') { window.__adm.push([fn, a[1]]); A.users[1].setupExp = '02/12/2026 10:00'; setTimeout(() => ok({ ...JSON.parse(JSON.stringify(A)), setup: { user: 'somchai', name: 'S.Somchai', code: 'K7QM-2XPA', exp: '02/12/2026 10:00' } }), 20); return; }
          if (fn === 'setAdminSharedOff') { window.__adm.push([fn, a[1]]); A.sharedOff = !!a[1]; setTimeout(() => ok(JSON.parse(JSON.stringify(A))), 20); return; }
          return inner.api(t, fn, a);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  await p.locator('aside nav button:has-text("ตั้งค่าระบบ")').first().click(); await p.waitForTimeout(1800);
  const vis = () => p.evaluate(() => Array.from(document.querySelectorAll('.zq-sett section')).filter(s => !s.parentElement.closest('section') && s.offsetParent).map(s => { const h = s.querySelector('h2,h3,h4'); return (h ? h.textContent : Array.from(s.childNodes).filter(x => x.nodeName !== 'STYLE').map(x => x.textContent).join(' ')).trim().slice(0, 40); }));
  await p.locator('.zq-sett-tabs button', { hasText: 'บัญชีและสิทธิ์' }).click(); await p.waitForTimeout(600);
  const card = p.locator('section.zq-ss', { hasText: '👤 บัญชี Admin' });
  p.on('dialog', d => d.accept());
  let t = await card.innerText();
  check('"control" is never accepted: banner says the shared passcode cannot open accounts, the account without a password needs a setup code', await card.locator('[data-adm-shared="unusable"]').count() === 1 && /"control" เป็นรหัสที่เปิดเผยในโค้ด/.test(t) && /ยังไม่ตั้งรหัสผ่าน: S\.Somchai/.test(t) && /ยังไม่ตั้ง · ต้องออกรหัสตั้งค่า/.test(t) && await card.locator('button:has-text("ออกรหัสตั้งค่า")').count() === 1, t);
  await card.locator('button:has-text("ออกรหัสตั้งค่า")').click(); await p.waitForTimeout(400);
  t = await card.innerText();
  check('setup code shown once in a box, with user name and expiry; row shows the expiry', /K7QM-2XPA/.test(t) && /ชื่อผู้ใช้ somchai/.test(t) && /ถึง 02\/12\/2026 10:00/.test(t) && /มีรหัสตั้งค่าถึง 02\/12\/2026 10:00/.test(t), t);
  await card.screenshot({ path: OUT + 'adm_setup.png' });
  await card.locator('button', { hasText: /^ปิด$/ }).click(); await p.waitForTimeout(200);
  check('closing the box hides the code for good', !/K7QM-2XPA/.test(await card.innerText()));
  await card.locator('button:has-text("ปิดรหัสเริ่มต้นร่วม")').click(); await p.waitForTimeout(400);
  t = await card.innerText();
  check('shared passcode switched off (confirmed), banner turns green', JSON.stringify(await p.evaluate(() => window.__adm)) === '[["newAdminSetupCode","somchai"],["setAdminSharedOff",true]]' && /ปิดรหัสเริ่มต้นร่วมแล้ว/.test(t) && /เปิดรหัสร่วมอีกครั้ง/.test(t), t);
  // สุขภาพระบบ → แจ้งเตือนซิงค์ล้ม
  await p.locator('aside nav button:has-text("สุขภาพระบบ")').first().click(); await p.waitForTimeout(800);
  const sa = p.locator('section[aria-label="แจ้งเตือนซิงค์ล้ม"]');
  t = await sa.innerText().catch(() => '');
  check('health: sync-failure card lists the streak and who gets the mail', /Item stock/.test(t) && /ล้ม 2 ครั้งติด/.test(t) && /ส่งอีเมลแล้ว/.test(t) && /admin@example\.co\.th/.test(t), t);
  await sa.locator('input').fill('store@example.co.th'); await sa.locator('button:has-text("บันทึก")').click(); await p.waitForTimeout(400);
  check('health: own recipients saved', /store@example\.co\.th/.test(await sa.innerText()) && (await p.evaluate(() => window.__adm)).some(x => x[0] === 'saveSyncAlertTo' && x[1] === 'store@example.co.th'));
  const ar = p.locator('section[aria-label="ข้อมูลเก่า Archive"]');
  t = await ar.innerText().catch(() => '');
  check('health: archive card — what can move per kind, one button with the total', /เคสที่ปิดแล้ว/.test(t) && /ย้ายได้ 300/.test(t) && /ย้ายได้ 1,200/.test(t) && /ย้ายข้อมูลเก่า \(1,500 แถว\)/.test(t), t);
  await ar.locator('input[aria-label="ค้นในข้อมูลเก่า"]').fill('C-001'); await ar.locator('button:has-text("ค้นหา")').click(); await p.waitForTimeout(400);
  check('health: search the archive shows the old case', /C-001/.test(await ar.innerText()) && (await p.evaluate(() => window.__adm)).some(x => x[0] === 'searchArchive' && x[1] === 'C-001'));
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
