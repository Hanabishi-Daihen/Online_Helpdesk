// Item stock ↔ Booking BOM: reserved badge, what is really free, the projects, filter, booked CODEs that are not in Item stock, jump to Booking BOM
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const errs = [], fails = [], check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(9109);
  const setup = async (vp, opt) => {
    const ctx = await b.newContext({ viewport: vp }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:9109/'); await p.waitForTimeout(1200);
    await p.evaluate(o => {
      const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__s = [];
      const day = n => { const t = new Date(Date.now() + n * 864e5); return ('0' + t.getDate()).slice(-2) + '/' + ('0' + (t.getMonth() + 1)).slice(-2) + '/' + t.getFullYear(); };
      const R = [['43401049', 'AUXILIARY RELAY 4C DC125V', 'Maker A', '726', 'Pcs.', 'STORE1', '1B2', 'STORE/PL', '20261205', '1'], ['43402004', 'AUXILIARY RELAY 2C DC110V', '', '273', 'Pc', 'STORE1', '1B3', 'DS13', '20241206', '1'],
        ['43402004', 'AUXILIARY RELAY 2C DC110V', '', '7', 'Pc', 'STORE2', '', 'DS13', '20241206', '1'], ['43401016', 'AUXILIARY RELAY DC100/110V', '', '25', 'PCS', 'STORE1', '', 'STORE/PL', '', '1'], ['43409999', 'TIMER', '', '5', 'PCS', 'STORE1', '', 'DS13', '', '1']];
      const F = { at: '23/12/2026 10:00', codes: { '43401049': { q: 165, on: 726, inc: 50, u: 'Pcs.', d: 'AUXILIARY RELAY 4C', p: [['PP1001B01', 60, day(-2), 'ok', 1], ['PP1002B01', 45, day(5), 'ok', 0], ['PP1003B01', 20, day(20), 'ok', 0], ['PP1004B01', 10, day(30), 'ok', 0], ['PP1005B01', 10, day(40), 'ok', 0], ['PP1006B01', 10, day(50), 'ok', 0], ['PP1007B01', 10, '', 'ok', 0]] },
        '43402004': { q: 80, on: 280, inc: 0, u: 'Pc', d: 'AUXILIARY RELAY 2C', p: [['PP1002B01', 80, day(5), 'ok', 0]] }, '43401016': { q: 40, on: 25, inc: 0, u: 'PCS', d: 'RELAY', p: [['PP1002B01', 40, day(5), 'short', 0]] },
        '43408888': { q: 4, on: 0, inc: 0, u: '', d: 'SPECIAL RELAY', miss: 1, p: [['PP1003B01', 4, day(20), 'short', 0]] } } };
      const gz = async t => { const cs = new CompressionStream('gzip'), w = cs.writable.getWriter(); w.write(new TextEncoder().encode(t)); w.close(); const u = new Uint8Array(await new Response(cs.readable).arrayBuffer()); let s = ''; u.forEach(c => s += String.fromCharCode(c)); return btoa(s); };
      const bundle = gz(R.map(r => r.join('\t')).join('\n'));
      Object.defineProperty(G, 'run', { configurable: true, get() {
        const inner = d.get.call(G); let ok = () => {}, no = () => {};
        const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { no = f; inner.withFailureHandler(f); return w; },
          api(t, fn, a) {
            if (fn === 'getStockMeta') { setTimeout(() => ok({ hash: 'bk12345678', rows: 5, items: 4, locations: ['STORE1', 'STORE2'], bys: [['DS13', 3]], updated: '23/12/2026 06:00' }), 20); return; }
            if (fn === 'getStockBundle') { if (o.noBundle) { setTimeout(() => no(new Error('no bundle')), 20); return; } bundle.then(b64 => ok({ hash: 'bk12345678', b64, v: 3 })); return; }
            if (fn === 'searchStock') { window.__s.push(a); setTimeout(() => ok({ total: 1, page: 1, pages: 1, all: true, rows: [R[3].slice(0, 8).concat(['', '', '', '1'])], admin: false, cost: false }), 20); return; }
            if (fn === 'getBomFlags') { if (o.fail) { setTimeout(() => no(new Error('x')), 20); return; } setTimeout(() => ok(F), o.slow || 20); return; }
            return inner.api(t, fn, a);
          } };
        return new Proxy(w, { get: (o2, k) => k in o2 ? o2[k] : inner[k] });
      } });
    }, opt || {});
    if (vp.width < 700) { await p.evaluate(() => { [].find.call(document.querySelectorAll('aside nav button'), x => /Item stock/.test(x.textContent)).click(); }); } else await p.locator('aside nav button', { hasText: 'Item stock' }).first().click();
    await p.waitForTimeout(1500); return p;
  };
  const p = await setup({ width: 1440, height: 1000 }), row = c => p.locator('.zq-sk-wrap', { hasText: c });
  const sq = p.locator('input[placeholder^="พิมพ์ CODE หรือรายละเอียดสินค้า"]').first(); await sq.fill('4340'); await p.waitForTimeout(500);
  let t = await row('43401049').innerText();
  check('row: reserved badge and what is really free', /📌 จอง 165/.test(t) && /ใช้ได้ 561/.test(t), t);
  t = await row('43402004').first().innerText(); check('CODE in two locations: free counted over all of them', /ใช้ได้รวม 200/.test(t), t);
  t = await row('43401016').innerText(); check('reserved more than stock: said in the row', /จองเกิน 15/.test(t), t);
  t = await row('43409999').innerText(); check('CODE nobody booked: no badge', !/จอง/.test(t), t);
  t = await p.locator('.zq-skb.miss').innerText(); check('booked but not in Item stock: listed above the table', /1 CODE/.test(t) && /43408888/.test(t) && /PP1003B01/.test(t), t);
  await row('43401049').locator('button.zq-sk-r').click(); await p.waitForTimeout(200);
  const box = row('43401049').locator('.zq-skb'); t = await box.innerText();
  check('details: onhand − booked = free, incoming, projects', /จองไว้ 165 Pcs\./.test(t) && /7 โปรเจกต์/.test(t) && /726/.test(t) && /561/.test(t) && /\+ 50/.test(t), t);
  check('details: need date with days, parts already issued', /เลย 2 วัน/.test(t) && /อีก 5 วัน/.test(t) && /เบิกแล้ว รอปิดโปรเจกต์/.test(t), t);
  check('details: 6 projects, then all', await box.locator('.zq-skb-l>div').count() === 6); await box.locator('button', { hasText: 'ดูทั้งหมด 7' }).click(); check('…all 7, one without a date', await box.locator('.zq-skb-l>div').count() === 7 && /ไม่มีวันที่ต้องใช้/.test(await box.innerText()));
  await p.screenshot({ path: OUT + 'stock_booking.png' });
  const f = p.locator('select[aria-label="กรองตาม Booking BOM"]'); check('filter names the counts', /ถูกจอง \(3 CODE\)/.test(await f.innerText()) && /จองเกินคงเหลือ \(1 CODE\)/.test(await f.innerText()), await f.innerText());
  await sq.fill(''); await f.selectOption('book'); await p.waitForTimeout(500);
  check('filter: only reserved CODEs', await p.locator('.zq-sk-wrap').count() === 4 && await row('43409999').count() === 0);
  await f.selectOption('over'); await p.waitForTimeout(400); check('filter: reserved more than stock', await p.locator('.zq-sk-wrap').count() === 1 && await row('43401016').count() === 1);
  await p.locator('button', { hasText: 'ล้างตัวกรอง' }).click(); await p.waitForTimeout(400); check('clear filter', await p.locator('.zq-sk-wrap').count() === 5);
  if (!await box.count()) await row('43401049').locator('button.zq-sk-r').click(); await p.locator('.zq-skb-p', { hasText: 'PP1002B01' }).first().click(); await p.waitForTimeout(600);
  check('project name → Booking BOM on that project', await p.evaluate(() => JSON.parse(sessionStorage.getItem('zqK:bom.open'))) === 'PP1002B01' && await p.locator('.zq-bx-seg').count() === 1);
  // the server does the search (data not downloaded): the filter goes along
  const s = await setup({ width: 1200, height: 800 }, { noBundle: true }); await s.locator('select[aria-label="กรองตาม Booking BOM"]').selectOption('over'); await s.waitForTimeout(800);
  check('search on the server gets the filter', await s.evaluate(() => { const a = window.__s[window.__s.length - 1]; return a[10] === 'over'; }), await s.evaluate(() => window.__s.slice(-1)));
  // bookings could not be read → the page works as before
  const x = await setup({ width: 1200, height: 800 }, { fail: true }); check('no booking data: the stock list still shows', await x.locator('.zq-sk-wrap').count() === 5 && await x.locator('.zq-skb-t').count() === 0);
  const m = await setup({ width: 390, height: 844 }); await m.locator('.zq-sk-wrap', { hasText: '43401049' }).locator('button.zq-sk-r').click(); await m.waitForTimeout(300);
  check('phone: nothing sideways, free shown', !(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && /ใช้ได้ 561/.test(await m.locator('.zq-sk-wrap', { hasText: '43401049' }).innerText()));
  await m.locator('.zq-sk-wrap', { hasText: '43401049' }).evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 80)); await m.screenshot({ path: OUT + 'stock_booking_phone.png' });
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
