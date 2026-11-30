// Stock Alert: 💡 suggested Min / Max (สถิติ: 12-month MF use × lead time) — filter, detail line, Admin stages it for the bulk save
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } }), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const SUG = '"sugOff": true, "sug": {"min": 14, "max": 44, "use12": 120, "lt": 30, "src": "real"}, ';
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html', 'utf8').replace('"getStockAlert": {"items": [{"code": "42050000", ', '"getStockAlert": {"items": [{"code": "42050000", ' + SUG)); }).listen(8859);
  await p.goto('http://localhost:8859/'); await p.waitForTimeout(1500);
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  await p.locator('aside nav button', { hasText: 'Stock Alert' }).first().click(); await p.waitForTimeout(1500);
  const chip = p.locator('.zq-sa-c button', { hasText: 'Min/Max ควรปรับ' });
  check('chip counts the items whose Min / Max is far from the suggestion', /1/.test(await chip.innerText().catch(() => '')), await chip.innerText().catch(() => ''));
  await chip.click(); await p.waitForTimeout(400);
  const t = await p.locator('main').innerText();
  check('filter shows the item and the explanation + bulk button', /42050000/.test(t) && /ต่างจากค่าแนะนำเกิน 50%/.test(t) && /ใส่ค่าแนะนำให้ทั้ง 1 รายการ/.test(t), t.slice(0, 1200));
  await p.locator('.zq-sa-wrap', { hasText: '42050000' }).first().click(); await p.waitForTimeout(500);
  const t2 = await p.locator('main').innerText();
  check('detail: 💡 Min 14 · Max 44 with the use, lead time and its source', /💡 แนะนำ/.test(t2) && /Min 14 · Max 44/.test(t2) && /MF เบิก 12 เดือน 120/.test(t2) && /LT 30 วัน \(จริง จาก PO\)/.test(t2), t2.slice(0, 2000));
  await p.locator('button', { hasText: 'ใช้ค่าแนะนำ' }).first().click(); await p.waitForTimeout(300);
  check('Admin: "ใช้ค่าแนะนำ" stages the values (✎ แก้ไขแล้ว 1) — saved with the normal bulk save, undo-able', /แก้ไขแล้ว\s*1/.test(await p.locator('.zq-sa-c').innerText()), await p.locator('.zq-sa-c').innerText());
  check('…and switches to the multi-edit mode where the save button is', /ออกจากโหมดแก้ไข/.test(await p.locator('main').innerText()));
  await p.screenshot({ path: OUT + 'sa_minmax.png' });
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
