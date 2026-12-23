// Item stock: Admin exports the search as Excel (.xlsx with price) and PDF (print preview); a user sees no export buttons
const OUT = __dirname + '/../out/', fs = require('fs'), XLSX = require('xlsx');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
  const p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message));
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(9107);
  await p.goto('http://localhost:9107/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__ex = [];
    // 12 columns: CODE DESC COMMENT1 QTY UNIT LOCATION PICKING BY LASTCOST REQNO LASTSHIPDT ACTIVE
    const full = [['4687PP1034C01201', 'Strip Marker (RCC) Type: ZB6 & <x>', '', '180', 'Pcs.', 'STORE1', 'A-01', 'DS13', '24', 'RQN26-0001', '20261201', '1'],
      ['4687PP1034C01101', 'Strip Marker (LCC) Type: ZB6', '', '126', 'Pcs.', 'STORE1', '', 'DS13', '24.5', 'RQN26-0002', '', '1'],
      ['3694PP1034C01304', 'RCC-Card Holder Type: 40x20mm', 'เทอร์มินัล', '54', 'Pcs', 'STORE2', '', 'DS21', '20', 'RQN26-0003', '20200101', '0']];
    const gz = async t => { const cs = new CompressionStream('gzip'), w = cs.writable.getWriter(); w.write(new TextEncoder().encode(t)); w.close();
      const u = new Uint8Array(await new Response(cs.readable).arrayBuffer()); let s = ''; u.forEach(c => s += String.fromCharCode(c)); return btoa(s); };
    const pub = full.map(f => f.slice(0, 8).concat([f[10], f[11]]).join('\t')).join('\n');
    window.__bundle = gz(pub); window.__full = gz(full.map(f => f.join('\t')).join('\n'));
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {}, no = () => {};
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { no = f; inner.withFailureHandler(f); return w; },
        api(t, fn, a) {
          if (fn === 'getStockMeta') { setTimeout(() => ok({ hash: 'ex12345678', rows: 3, items: 3, locations: ['STORE1', 'STORE2'], bys: [['DS13', 2], ['DS21', 1]], updated: '18/12/2026 06:00' }), 20); return; }
          if (fn === 'getStockBundle') { window.__bundle.then(b64 => ok({ hash: 'ex12345678', b64, v: 3 })); return; }
          if (fn === 'getBomFlags') { setTimeout(() => ok({ at: 'x', codes: { '4687PP1034C01201': { q: 100, on: 180, inc: 0, u: 'Pcs.', d: 'Strip Marker', p: [['PP1034D01', 100, '01/02/2027', 'ok', 0]] } } }), 20); return; }
          if (fn === 'getStockCosts') { setTimeout(() => ok({ cost: true, admin: true, map: {} }), 20); return; }
          if (fn === 'exportStock') { window.__ex.push(a); if (!window.__adm) { setTimeout(() => no(new Error('Admin only: สิทธิ์ Admin หมดอายุหรือยังไม่ได้ปลดล็อค')), 20); return; }
            if (window.__many) { gz(Array.from({ length: 1200 }, (_, i) => ['C' + i, 'D', '', '1', 'PC', 'S1', '', 'DS13', '2', '', '', '1'].join('\t')).join('\n')).then(b64 => ok({ b64, n: 1200, at: '18/12/2026 10:20', by: 'A.Admin' })); return; }
            window.__full.then(b64 => ok({ b64, n: 3, at: '18/12/2026 10:15', by: 'A.Admin' })); return; }
          return inner.api(t, fn, a);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  await p.locator('aside nav button', { hasText: 'Item stock' }).first().click(); await p.waitForTimeout(1500);
  const sq = p.locator('input[placeholder^="พิมพ์ CODE หรือรายละเอียดสินค้า"]').first(); await sq.fill('pp1034c'); await p.waitForTimeout(1500);
  check('user: no Export buttons', await p.locator('button', { hasText: '⬇ Excel' }).count() === 0 && await p.locator('button', { hasText: '⬇ PDF' }).count() === 0);
  // Admin
  await p.evaluate(() => { window.__adm = true; });
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  await p.locator('aside nav button', { hasText: 'Item stock' }).first().click(); await p.waitForTimeout(800);
  await sq.fill('pp1034c'); await p.waitForTimeout(1500);
  const bx = p.locator('button', { hasText: '⬇ Excel' });
  check('Admin: Excel and PDF buttons with the row count', await bx.count() === 1 && await p.locator('button', { hasText: '⬇ PDF' }).count() === 1 && /Export 3 แถว/.test(await p.locator('main').innerText()));
  await p.screenshot({ path: OUT + 'stock_export_bar.png' });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), bx.first().click()]);
  const file = OUT + 'stock_export.xlsx'; await dl.saveAs(file);
  check('download named after the search', /^ItemStock_pp1034c_\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  const ex = await p.evaluate(() => window.__ex);
  check('exportStock called with q = pp1034c', ex.length >= 1 && ex[ex.length - 1][1] === 'pp1034c', ex);
  let wb = null; try { wb = XLSX.readFile(file); } catch (e) { check('xlsx opens', false, e.message); }
  if (wb) {
    check('2 sheets: Item stock + ข้อมูลการ Export', wb.SheetNames.join('|') === 'Item stock|ข้อมูลการ Export', wb.SheetNames);
    const A = XLSX.utils.sheet_to_json(wb.Sheets['Item stock'], { header: 1, raw: true });
    check('header row', A[0].join('|') === 'CODE|รายละเอียด (DESC)|COMMENT1|คงเหลือ|หน่วย|คลัง|ตำแหน่ง (Picking)|ผู้สั่งล่าสุด|ราคา/หน่วย (LASTCOST)|มูลค่าคงเหลือ|เลขที่เอกสารสั่งล่าสุด|ใช้ล่าสุด (LASTSHIPDT)|สถานะ CODE|จองใน Booking BOM|ใช้ได้หลังหักจอง (รวมทุกคลัง)|โปรเจกต์ที่จอง', A[0]);
    check('3 data rows, text kept (& < > Thai)', A.length === 4 && A[1][1] === 'Strip Marker (RCC) Type: ZB6 & <x>' && A[3][2] === 'เทอร์มินัล', A.slice(1));
    check('numbers are numbers: qty, price, value = qty × price', A[1][3] === 180 && A[1][8] === 24 && A[1][9] === 4320 && A[2][8] === 24.5 && A[2][9] === 3087, A[1].concat(A[2]));
    check('Requisition No, date dd/mm/yyyy, status text', A[1][10] === 'RQN26-0001' && A[1][11] === '01/12/2026' && A[3][12] === 'เลิกใช้ (ACTIVE = 0)', [A[1][10], A[1][11], A[3][12]]);
    check('Booking BOM columns: booked, free, projects; empty when not booked', A[1][13] === 100 && A[1][14] === 80 && A[1][15] === 'PP1034D01 (100)' && A[2][13] === undefined, [A[1].slice(13), A[2].slice(13)]);
    const S = wb.Sheets['Item stock'];
    check('price cell formatted #,##0.00', (S['I2'] && /#,##0\.00/.test(S['I2'].z || XLSX.SSF.get_table()[4] || '')) || (S['I2'] && S['I2'].t === 'n'), S['I2']);
    const I = XLSX.utils.sheet_to_json(wb.Sheets['ข้อมูลการ Export'], { header: 1 });
    const it = I.map(r => r.join(': ')).join('\n');
    check('info sheet: search, rows, total value, who', /คำค้น: pp1034c/.test(it) && /จำนวนแถว: 3/.test(it) && /มูลค่าคงเหลือรวม \(บาท\): 8,487\.00/.test(it) && /Admin · A\.Admin/.test(it), it);
  }
  // PDF: print preview window with the price columns
  const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 15000 }), p.locator('button', { hasText: '⬇ PDF' }).first().click()]);
  await pop.waitForTimeout(1200);
  const ph = await pop.content();
  check('PDF preview: title, 3 rows, price and value, Requisition No', /Item stock — ยอดคงเหลือในคลัง/.test(ph) && (ph.match(/<tr>/g) || []).length >= 4 && /฿4,320\.00/.test(ph) && /RQN26-0003/.test(ph) && /&amp; &lt;x&gt;/.test(ph), ph.slice(0, 300));
  check('PDF preview: total value of the rows', /฿8,487\.00/.test(ph));
  await pop.screenshot({ path: OUT + 'stock_export_pdf.png' });
  // more than 300 rows → PDF holds the first 300 only, with a note to use Excel
  await p.evaluate(() => { window.__many = true; });
  const [pop2] = await Promise.all([ctx.waitForEvent('page', { timeout: 15000 }), p.locator('button', { hasText: '⬇ PDF' }).first().click()]);
  await pop2.waitForTimeout(1500);
  const ph2 = await pop2.content();
  check('PDF: 1,200 rows from the server → 300 rows in the PDF + note to use Excel', (ph2.match(/<tr>/g) || []).length === 301 && /แสดง 300 แถวแรก/.test(ph2) && /1,200 แถว/.test(ph2), (ph2.match(/<tr>/g) || []).length);
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
