// ตั้งค่าระบบ: one topic at a time (tabs) + search across every card
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } }), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message));
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(8853);
  await p.goto('http://localhost:8853/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__unit = [];
    let cfg = { by: 'DS13', mfDept: 'CONTROL WIRING', svPrefix: 'SV', projLetter: 'C', codeLen: 8 };
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {};
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { inner.withFailureHandler(f); return w; },
        api(t, fn, a) {
          if (fn === 'getUnitCfg') { setTimeout(() => ok({ cfg, def: cfg, admin: true }), 20); return; }
          if (fn === 'saveUnitCfg') { window.__unit.push(a[1]); cfg = { ...a[1], codeLen: Number(a[1].codeLen) }; setTimeout(() => ok({ cfg, def: cfg, admin: true }), 20); return; }
          if (fn === 'getLoginArt') { setTimeout(() => ok({ theme: 'art', on: false, v: '' }), 20); return; }
          if (fn === 'saveLoginTheme') { window.__th = (window.__th || []).concat(a[1]); setTimeout(() => ok({ theme: a[1], on: false, v: '' }), 20); return; }
          if (fn === 'saveLoginArt') { window.__art1 = a[1]; setTimeout(() => ok({ theme: 'art', on: true, v: 'v1', at: '23/12/2026 10:00:00', by: 'A.Admin' }), 20); return; }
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
  const tabs = await p.locator('.zq-sett-tabs button').allInnerTexts();
  check('seven topics as tabs (หน่วยงาน first), each with its card count', tabs.length === 7 && /หน่วยงาน/.test(tabs[0]) && /ข้อมูลและการซิงค์/.test(tabs[1]) && /บัญชีและสิทธิ์/.test(tabs.join()) && /การแจ้งเตือน/.test(tabs.join()), tabs);
  let v = await vis();
  check('ข้อมูลและการซิงค์: Google Sheets + every OneDrive sync card, nothing else', v.length >= 7 && v.every(x => /Google Sheets|ซิงค์/.test(x)), v);
  const tab = async t => { await p.locator('.zq-sett-tabs button', { hasText: t }).click(); await p.waitForTimeout(300); return vis(); };
  v = await tab('หน่วยงาน');
  const un = p.locator('section[aria-label="หน่วยงาน"]');
  check('หน่วยงาน: one card with the orderer, MF department, skipped prefixes, By Project letter, CODE length', v.length === 1 && /หน่วยงาน/.test(v[0]) && (await un.locator('input').count()) === 5 && await un.locator('input').first().inputValue() === 'DS13', v);
  await un.locator('input').nth(2).fill('SV, SR'); await un.locator('button:has-text("บันทึก")').click(); await p.waitForTimeout(500);
  const su = await p.evaluate(() => window.__unit[0]);
  check('หน่วยงาน: saves all five values', su && su.by === 'DS13' && su.mfDept === 'CONTROL WIRING' && su.svPrefix === 'SV, SR' && su.projLetter === 'C' && Number(su.codeLen) === 8 && /บันทึกแล้ว/.test(await un.innerText()), su);
  v = await tab('บัญชีและสิทธิ์');
  check('บัญชีและสิทธิ์: Admin access, Admin accounts, user accounts, price code', v.length === 4 && v.some(x => /Admin Access/.test(x)) && v.some(x => /บัญชีผู้ใช้งาน/.test(x)) && v.some(x => /รหัสดูราคา/.test(x)), v);
  v = await tab('เมนู');
  const body = () => p.evaluate(() => Array.from(document.querySelectorAll('.zq-sett > :not(.zq-sett-hd):not(style)')).map(e => e.innerText).join('\n'));
  const menuTxt = await body();
  check('เมนู: who sees which menu (from the theme card, without the colours), menu layout, extra menus', v.some(x => /จัดหมวดและลำดับเมนู/.test(x)) && v.some(x => /เมนูเพิ่มเติม/.test(x)) && /สิทธิ์การแสดงผลฟังก์ชั่น/.test(menuTxt) && !/ชุดสี|ฟอนต์/.test(menuTxt), v);
  // every menu has its card: 17 ผู้ช่วย AI and 18 Estimate Cost start hidden for users; link menus have cards too
  const card = t => p.locator('.zq-sett div.p-4.rounded-2xl', { has: p.locator('h5', { hasText: t }) });
  check('cards 17 ผู้ช่วย AI and 18 Estimate Cost, hidden for users until turned on', await card('17. ผู้ช่วย AI').count() === 1 && await card('18. Estimate Cost').count() === 1 && /ปิดการแสดงผล/.test(await card('17. ผู้ช่วย AI').innerText()) && /ปิดการแสดงผล/.test(await card('18. Estimate Cost').innerText()) && /สิทธิ์ดูราคา/.test(await card('18. Estimate Cost').innerText()));
  check('Admin-only menus named under the cards', /เฉพาะ Admin เสมอ[\s\S]*List of Drawing[\s\S]*Device Catalog/.test(menuTxt));
  await card('17. ผู้ช่วย AI').locator('button').click(); await p.waitForTimeout(300);
  check('turn on ผู้ช่วย AI for users → saved with the settings', /เปิดแสดงผล/.test(await card('17. ผู้ช่วย AI').innerText()) && await p.evaluate(() => (JSON.parse(localStorage.getItem('helpdesk_ui_settings_v2') || '{}').userMenuVisibility || {}).ai === true));
  await card('17. ผู้ช่วย AI').locator('button').click(); await p.waitForTimeout(300);
  check('turn it off again', await p.evaluate(() => (JSON.parse(localStorage.getItem('helpdesk_ui_settings_v2') || '{}').userMenuVisibility || {}).ai === false));
  const lk = p.locator('[data-vis-link]');
  if (await lk.count()) {
    const id = await lk.first().getAttribute('data-vis-link'), on0 = /เปิดแสดงผล/.test(await lk.first().innerText());
    await lk.first().locator('button').click(); await p.waitForTimeout(300);
    check('link menu card: switches its "show to User"', await p.evaluate(([i, o]) => { const m = (JSON.parse(localStorage.getItem('helpdesk_ui_settings_v2') || '{}').customMenus || []).find(x => x.id === i); return m && (m.show !== false) === !o; }, [id, on0]));
    await lk.first().locator('button').click(); await p.waitForTimeout(300);
  } else console.log('  (no link menus on this test page)');
  v = await tab('ธีมและหน้าตา');
  const lookTxt = await body();
  check('ธีมและหน้าตา: theme card without the menu visibility block, and the login pictures card', v.length === 2 && /Theme/.test(v[0]) && /ธีมหน้าเข้าสู่ระบบ/.test(v[1]) && !/สิทธิ์การแสดงผลฟังก์ชั่น/.test(lookTxt), v);
  // login pictures: a wrong file is refused in the page, the pack goes to saveLoginArt, then the card says it is in use
  const la = p.locator('[data-login-art]'), pick = (n, t) => la.locator('input[type=file]').setInputFiles({ name: n, mimeType: 'application/json', buffer: Buffer.from(t) });
  const th = k => la.locator('[data-login-theme="' + k + '"]'), chk = async () => [await th('art').getAttribute('aria-checked'), await th('3d').getAttribute('aria-checked')].join();
  check('login theme: two choices with a picture, the plant in use', await la.locator('[role=radio] img').count() === 2 && await chk() === 'true,false', await chk());
  await la.scrollIntoViewIfNeeded(); await la.screenshot({ path: OUT + 'login_theme.png' });
  await th('3d').click(); await p.waitForTimeout(300);
  check('login theme: choose the 3D transformer → saved, marked in use', await chk() === 'false,true' && /หม้อแปลง 3D แล้ว/.test(await la.innerText()) && await p.evaluate(() => window.__th.join() === '3d'));
  await th('3d').click(); await th('art').click(); await p.waitForTimeout(300);
  check('login theme: back to the plant (a second click on the one in use sends nothing)', await chk() === 'true,false' && await p.evaluate(() => window.__th.join() === '3d,art'));
  await pick('x.json', '{"a":1}'); await p.waitForTimeout(300);
  check('login pictures: another file refused', /ไม่ใช่ชุดภาพ/.test(await la.innerText()) && await p.evaluate(() => !window.__art1));
  await pick('art.json', JSON.stringify({ type: 'zq-login-art', n0: '/9j/a', n1: '/9j/a', n2: '/9j/a', n3: '/9j/a' })); await p.waitForTimeout(400);
  check('login pictures: pack sent, card shows it is in use, can be removed', await p.evaluate(() => window.__art1 && window.__art1.n3 === '/9j/a') && /ใช้รูปอยู่/.test(await la.innerText()) && await la.locator('button', { hasText: 'ลบรูป' }).count() === 1, await la.innerText());
  v = await tab('การแจ้งเตือน'); check('การแจ้งเตือน: e-mail card', v.length === 1 && /อีเมล/.test(v[0]), v);
  v = await tab('อื่น ๆ'); check('อื่น ๆ: Project 360 and connection speed', v.some(x => /Project 360/.test(x)) && v.some(x => /ความเร็ว/.test(x)), v);
  await p.screenshot({ path: OUT + 'settings_tabs.png' });
  await p.locator('input[aria-label="ค้นหาการตั้งค่า"]').fill('รหัส'); await p.waitForTimeout(500);
  v = await vis();
  check('search "รหัส": cards from several topics that mention it, tabs hidden', v.some(x => /รหัสดูราคา/.test(x)) && v.length >= 2 && await p.locator('.zq-sett-tabs').count() === 0 && /พบ \d+ หัวข้อ/.test(await p.locator('.zq-sett-hd').innerText()), v);
  await p.locator('.zq-sett-hd button:has-text("ล้างคำค้น")').click(); await p.waitForTimeout(300);
  check('clear search → back to the last tab', (await vis()).some(x => /Project 360/.test(x)));
  check('remembered tab after leaving and coming back', await (async () => { await p.locator('aside nav button:has-text("งานของฉัน")').first().click(); await p.waitForTimeout(800); await p.locator('aside nav button:has-text("ตั้งค่าระบบ")').first().click(); await p.waitForTimeout(1200); return /อื่น ๆ/.test(await p.locator('.zq-sett-tabs button[aria-selected=true]').innerText()); })());
  check('no page errors', errs.length === 0, errs);
  srv.close(); await b.close(); process.exit(fails.length || errs.length ? 1 : 0);
})();
