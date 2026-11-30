// งานของฉัน: ⛔ CODE เลิกใช้ card (Admin / คลัง) + rows in "สิ่งที่ต้องทำวันนี้" for my orders / BOM with a retired CODE
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } }), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message));
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const CS = { recent: [{ code: '46001008', level: 'off', reason: 'ผู้ผลิตเลิกผลิต', replace: '46001009', at: '28/11/2026', by: 'A.Admin' }], recentN: 1,
      inOrd: [{ id: 'ORD26-0101', des: 'S.Somchai', state: 'saved', code: '46001008', material: 'PILOT LAMP', reason: 'ผู้ผลิตเลิกผลิต', replace: '46001009' }], inOrdN: 1,
      inBom: [{ project: 'PP1045A01', code: '43400001', material: 'TRIP RELAY', qty: 2, reason: 'ปัญหาคุณภาพ / หน้างาน', replace: '' }], inBomN: 1,
      left: [{ code: '43400001', desc: 'TRIP RELAY', qty: 32, unit: 'PC', reason: 'ปัญหาคุณภาพ / หน้างาน', replace: '' }], leftN: 1 };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html', 'utf8').replace('k==="getMyDay"?{"time"', 'k==="getMyDay"?{"cs": ' + JSON.stringify(CS) + ', "time"')); }).listen(8857);
  await p.addInitScript(() => { try { localStorage.setItem('zqOrDes', 'S.Somchai'); } catch (e) {} });
  await p.goto('http://localhost:8857/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run');

    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {};
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { inner.withFailureHandler(f); return w; },
        api(t, fn, a) { return inner.api(t, fn, a); } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  await p.locator('aside nav button:has-text("งานของฉัน")').first().click(); await p.waitForTimeout(1500);
  await p.locator('.zq-ws-tabs button', { hasText: 'จัดซื้อ' }).click(); await p.waitForTimeout(400);
  await p.fill('input[placeholder="ชื่อตามใบสั่ง"]', 'S.Somchai'); await p.waitForTimeout(300);
  let t = await p.locator('main').innerText();
  check('จัดซื้อ: my order with a ⛔ CODE and the BOM booking show in today\'s list', /ORD26-0101 · 46001008/.test(t) && /แก้ใบสั่งก่อนส่งจัดซื้อ/.test(t) && /PP1045A01 · 43400001/.test(t) && /ยังจองใน Booking BOM/.test(t), t.slice(t.indexOf('สิ่งที่ต้องทำวันนี้'), t.indexOf('สิ่งที่ต้องทำวันนี้') + 1200));
  await p.locator('.zq-ws-tabs button', { hasText: 'คลังสินค้า' }).click(); await p.waitForTimeout(400);
  const card = p.locator('section[aria-label="CODE เลิกใช้"]');
  t = await card.innerText().catch(() => '');
  check('คลัง: card with new / in orders / in BOM / stock left (scrap)', /เพิ่งตั้งเลิกใช้ \(14 วัน\) \(1\)/.test(t) && /ยังอยู่ในใบสั่ง/.test(t) && /ยังจองใน Booking BOM/.test(t) && /พิจารณา Scrap/.test(t) && /32 PC/.test(t) && /ใช้ 46001009 แทน/.test(t), t);
  await card.screenshot({ path: OUT + 'myday_cs.png' });
  await card.locator('button:has-text("ดู CODE เลิกใช้ทั้งหมด")').click(); await p.waitForTimeout(1200);
  check('button opens Stock Alert on the เลิกใช้ filter', await p.evaluate(() => sessionStorage.getItem('zqK:sa.f')) === '"off"', await p.evaluate(() => sessionStorage.getItem('zqK:sa.f')));
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
