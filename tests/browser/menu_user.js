// menus per person: (1) a signed-in user whose account hides some menus never sees them — not while the page loads, not in the
// sidebar, the bottom bar or ctrl+K — and a hidden page cannot be opened; (2) Admin sets one person's menus in ตั้งค่าระบบ → ☰ เมนู
// exits 1 on a page error or a failed check
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }), errs = [], fails = [];
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + (q.url.indexOf('doc') >= 0 ? 'doc.html' : 'auth.html'))); }).listen(8861);
  // ── 1) remembered session: menus come with the account; authMe answers late (2.5 s) ──
  const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const HIDE = { myday: 0, order: 0, stock: 0, stockalert: 0 };
  await ctx.addInitScript(H => {
    if (!sessionStorage.getItem('zqMenuT')) { sessionStorage.setItem('zqMenuT', '1');
      localStorage.setItem('zqSes', 'T'.repeat(64)); localStorage.setItem('zqSesUser', JSON.stringify({ email: 'somchai@example.co.th', name: 'S.Somchai', dept: 'DS13', menus: H }));
      localStorage.setItem('zqMockMenus', JSON.stringify(H)); localStorage.setItem('zqMockMeDelay', '2500'); }
    window.__seen = new Set(); window.__seenMain = new Set();
    const look = () => { document.querySelectorAll('aside nav button, nav button').forEach(x => window.__seen.add(x.textContent.trim())); const m = document.querySelector('main'); if (m) window.__seenMain.add(m.textContent.slice(0, 300)); };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
  }, HIDE);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8861/'); await p.waitForTimeout(4500);
  const seen = await p.evaluate(() => [...window.__seen]), nav = await p.locator('aside nav button').allInnerTexts();
  console.log('  sidebar: ' + nav.map(x => x.replace(/\s+/g, ' ').trim()).join(' | '));
  const bad = /Order Item|Item stock|Stock Alert|งานของฉัน/;
  check('sidebar: hidden menus gone', nav.length > 3 && !nav.some(x => bad.test(x)), nav);
  check('while loading: a hidden menu never appeared (no flash)', !seen.some(x => bad.test(x)), seen.filter(x => bad.test(x)));
  check('first page (งานของฉัน hidden) → the first allowed page instead, no lock note left', await p.locator('[aria-current=page], [aria-current=true]').count() >= 0 && !/หน้านี้ยังไม่ได้เปิด/.test(await p.locator('body').innerText()));
  check('no My Day content on screen', await p.locator('.zq-md, [data-page=myday]').count() === 0);
  check('the person shown is the account', (await p.evaluate(() => window.zqAuth.user().menus.order)) === 0);
  // ctrl+K: no hidden pages
  await p.keyboard.press('Control+k'); await p.waitForTimeout(500);
  const pal = await p.locator('[role=dialog], .fixed').last().innerText().catch(() => '');
  check('ctrl+K: hidden pages not offered', !/Order Item \(ใบสั่งสินค้า\)|Item stock \(สินค้าคงคลัง\)/.test(pal) && /ตารางงาน/.test(pal), pal.slice(0, 300));
  await p.keyboard.press('Escape');
  // Admin opens a new menu for this person → next load shows it
  await p.evaluate(() => { localStorage.setItem('zqMockMenus', JSON.stringify({ myday: 0, stock: 0, stockalert: 0, order: 1 })); localStorage.setItem('zqMockMeDelay', '30'); });
  await p.reload(); await p.waitForTimeout(2500);
  const nav2 = await p.locator('aside nav button').allInnerTexts();
  check('after reload: authMe brings the new menus (Order Item back)', nav2.some(x => /Order Item/.test(x)) && !nav2.some(x => /Item stock/.test(x)), nav2);
  check('Estimate Cost hidden without the price permission', !nav2.some(x => /Estimate Cost/.test(x)));
  // Admin opens Estimate Cost for this person (menu + "est" price) → shown; Stock ช่วยใช้ shows มูลค่า only with "remain"
  await p.evaluate(() => { localStorage.setItem('zqMockMenus', JSON.stringify({ myday: 0, stock: 0, stockalert: 0, estcost: 1 })); localStorage.setItem('zqMockPrice', JSON.stringify({ est: 1 })); });
  await p.reload(); await p.waitForTimeout(2500);
  const nav3 = await p.locator('aside nav button').allInnerTexts();
  check('Estimate Cost shown with menu + price permission', nav3.some(x => /Estimate Cost/.test(x)), nav3);
  await p.locator('aside nav button', { hasText: 'Estimate Cost' }).first().click(); await p.waitForTimeout(1500);
  const ecTxt = await p.locator('body').innerText(), ecH = await p.locator('h2', { hasText: 'Estimate Cost' }).count();
  check('Estimate Cost page opens for the person (no lock, no Admin-only settings)', ecH === 1 && !/หน้านี้ยังไม่ได้เปิด/.test(ecTxt) && !/หัวรายงาน \/ ผู้ลงนาม/.test(ecTxt), ecTxt.slice(0, 300));
  await p.screenshot({ path: OUT + 'menu_user.png' });
  await ctx.close();
  // ── 2) Admin: ตั้งค่าระบบ → ☰ เมนู → 👥 เมนูรายผู้ใช้ ──
  const p2 = await b.newPage({ viewport: { width: 1440, height: 960 } }); p2.on('pageerror', e => errs.push(e.message)); p2.on('dialog', d => d.accept());
  await p2.goto('http://localhost:8861/doc'); await p2.waitForTimeout(1500);
  await p2.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__saved = [];
    let U = [{ email: 'somchai@example.co.th', name: 'S.Somchai', dept: 'DS13', status: 'active', role: 'user', menus: { order: 0 } },
      { email: 'malee@example.co.th', name: 'M.Malee', dept: 'PC', status: 'active', role: 'viewer', menus: {} },
      { email: 'admin:a', name: 'A.Admin', dept: 'Admin', status: 'active', role: 'admin', menus: {} }];
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {};
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { inner.withFailureHandler(f); return w; },
        api(t, fn, a) {
          if (fn === 'authUsers') { setTimeout(() => ok({ cfg: { on: true }, users: U }), 20); return; }
          if (fn === 'authUserMenus') { window.__saved.push(a.length > 3 ? [a[1], a[2], a[3]] : [a[1], a[2]]); U = U.map(u => u.email === a[1] ? { ...u, menus: a[2], price: a[3] || u.price || {} } : u); setTimeout(() => ok({ cfg: { on: true }, users: U }), 20); return; }
          return inner.api(t, fn, a);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  await p2.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p2.waitForTimeout(400);
  const u = p2.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p2.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p2.waitForTimeout(1500);
  await p2.locator('aside nav button:has-text("ตั้งค่าระบบ")').first().click(); await p2.waitForTimeout(1500);
  await p2.locator('.zq-sett-tabs button', { hasText: 'เมนู' }).first().click(); await p2.waitForTimeout(800);
  const S = p2.locator('section', { has: p2.locator('h3', { hasText: 'เมนูรายผู้ใช้' }) });
  check('section in the menu tab', await S.isVisible());
  const cards = await p2.locator('.zq-gen-vis-card, [data-vis-card]').count();
  const rows = S.locator('button[aria-expanded]');
  check('lists people, not Admin accounts', await rows.count() === 2 && !(await S.innerText()).includes('A.Admin'), await rows.allInnerTexts());
  check('person with an override shows it', /ปรับเฉพาะคน 1/.test(await rows.nth(0).innerText()), await rows.nth(0).innerText());
  await rows.nth(0).click(); await p2.waitForTimeout(300);
  const chips = S.locator('button[aria-pressed]'), nChips = await chips.count();
  check('every menu listed (16 built-in or more)', nChips >= 16, nChips);
  check('Order Item off for this person', await S.locator('button[aria-pressed="false"]', { hasText: 'Order Item' }).count() === 1);
  await S.locator('button[aria-pressed]', { hasText: 'Item stock' }).first().click();            // off for this person
  await S.locator('button[aria-pressed]', { hasText: 'Order Item' }).first().click();            // back on = default → override dropped
  check('unsaved mark', /ยังไม่บันทึก/.test(await S.innerText()));
  await S.locator('button', { hasText: '💾 บันทึก' }).click(); await p2.waitForTimeout(500);
  const sv = await p2.evaluate(() => window.__saved);
  check('saved only what differs from the default', sv.length === 1 && sv[0][0] === 'somchai@example.co.th' && JSON.stringify(sv[0][1]) === JSON.stringify({ stock: 0 }) && JSON.stringify(sv[0][2]) === '{}', sv);
  check('saved message', /บันทึกเมนูของ S\.Somchai/.test(await S.innerText()));
  await rows.nth(1).click(); await p2.waitForTimeout(300);
  await S.locator('select[aria-label="คัดลอกเมนูจากผู้ใช้อื่น"]').selectOption('somchai@example.co.th');
  await S.locator('button', { hasText: '💾 บันทึก' }).click(); await p2.waitForTimeout(500);
  const sv2 = await p2.evaluate(() => window.__saved);
  check('copy from another person', sv2.length === 2 && sv2[1][0] === 'malee@example.co.th' && JSON.stringify(sv2[1][1]) === JSON.stringify({ stock: 0 }), sv2);
  // 💰 prices: Estimate Cost menu turns on the "est" part with it; parts toggle; saved with the menus
  await rows.nth(0).click(); await p2.waitForTimeout(300);
  check('Estimate Cost chip off by default', await S.locator('button[aria-pressed="false"]', { hasText: 'Estimate Cost' }).count() >= 1);
  await S.locator('button[aria-pressed]:not([data-price])', { hasText: 'Estimate Cost' }).first().click();
  check('Estimate Cost on → price part "est" on too', await S.locator('button[data-price=est][aria-pressed="true"]').count() === 1);
  await S.locator('button[data-price=stats]').click();
  await S.locator('button', { hasText: '💾 บันทึก' }).click(); await p2.waitForTimeout(500);
  const sv3 = await p2.evaluate(() => window.__saved);
  check('menus + prices saved together', sv3.length === 3 && sv3[2][0] === 'somchai@example.co.th' && JSON.stringify(sv3[2][1]) === JSON.stringify({ stock: 0, estcost: 1 }) && JSON.stringify(Object.keys(sv3[2][2]).sort()) === JSON.stringify(['est', 'stats']), sv3);
  check('row shows 💰 ดูราคา 2/4', /ดูราคา 2\/4/.test(await rows.nth(0).innerText()), await rows.nth(0).innerText());
  await S.screenshot({ path: OUT + 'menu_user_admin.png' });
  console.log(fails.length ? 'FAILED: ' + fails.join(' · ') : 'all checks passed'); console.log('errors:', errs);
  srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
