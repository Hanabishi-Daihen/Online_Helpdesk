// Device Catalog (Admin): import the Content Control library, add a type, attach a PDF, match a BOM project,
// preview the Content page, export as one merged PDF and as a ZIP (both made in the browser)
const OUT = __dirname + '/../out/', fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const PL = require(require.resolve('pdf-lib', { paths: [path.join(__dirname, '..')] }));
(async () => {
  const mkPdf = async n => { const d = await PL.PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([595.28, 841.89]); return Buffer.from(await d.save()); };
  const P2 = await mkPdf(2), P3 = await mkPdf(3);
  fs.writeFileSync(OUT + 'cat_my4n.pdf', P2); fs.writeFileSync(OUT + 'cat_sc.pdf', P3); fs.writeFileSync(OUT + 'cat_bad.txt', 'hello');
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/**', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(require.resolve('pdf-lib/dist/pdf-lib.min.js', { paths: [path.join(__dirname, '..')] }), 'utf8') }));
  const p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(8874);
  await p.goto('http://localhost:8874/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__cat = [];
    let rows = [], nid = 0, log = []; const FS = {}, D = 864e5;
    let EX = [{ id: 'EXP1xxxxxxxxxx', name: 'Catalog PP1002B 20261212_1000', url: 'https://drive.google.com/drive/folders/EXP1', t: Date.now() - D, date: '12/12/2026 10:00', files: 5, kb: 2048 },
      { id: 'EXP2xxxxxxxxxx', name: 'Catalog PP0900A 20260101_0900', url: 'https://drive.google.com/drive/folders/EXP2', t: Date.now() - 200 * D, date: '01/01/2026 09:00', files: 9, kb: 30720 }], UN = [{ id: 'OLDPDFxxxxxxxx', name: 'old.pdf', kb: 500 }];
    const pub = () => rows.map(r => ({ ...r }));
    const add = o => { rows.push({ id: 'C' + String(++nid).padStart(4, '0'), desc: o.desc, type: o.type, manuf: o.manuf || '', country: o.country || '', alias: o.alias || '', cat: '', fileId: '', fileName: '', kb: 0, fileDate: '', active: true, remark: '', updated: '', by: 'A.Admin' }); };
    const BOM = [{ type: 'MY4N-GS', maker: 'OMRON', material: 'Auxiliary relay', qty: 5, codes: ['A1', 'A2'], k: 'MY4NGS' }, { type: 'PKZM0-1.6', maker: 'EATON', material: 'Motor CB', qty: 1, codes: ['B1'], k: 'PKZM0' },
      { type: 'SW03', maker: 'FUJI ELECTRIC', material: 'Contactor', qty: 2, codes: ['C1'], k: 'SW03' },
      { type: '', maker: '', material: 'SOCKET OUTLETIEC 16A PANASONIC', qty: 3, codes: ['42046001'], k: '' }, { type: 'XYZ', maker: 'NONE', material: 'Thing', qty: 1, codes: ['D1'], k: '' },
      { type: '', maker: '', material: 'SPECIAL HMI PANEL ACME', qty: 1, codes: ['1234PP1002C00102'], k: '', src: ['proj'] }];
    const key = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {}, bad = () => {};
      const later = (f, v) => setTimeout(() => f(v), 40);
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { bad = f; inner.withFailureHandler(f); return w; },
        api(t, fn, a0) {
          const a = (a0 || []).slice(1);
          if (/^cat/.test(fn)) window.__cat.push([fn, a]);
          if (fn === 'catInit') return later(ok, { rows: pub(), projects: [{ project: 'PP1002B', title: 'Gulf-Mukdahan', rev: '1', items: 6, status: 'active' }, { project: 'PP0900A', title: 'Old', rev: '2', items: 3, status: 'closed' }], folder: 'https://drive.google.com/drive/folders/LIB', src: '', log });
          if (fn === 'catImport') { const n0 = rows.length;[['Auxiliary relay', 'MY4N-GS', 'OMRON', 'JAPAN'], ['Magnetic contactor', 'SC', 'FUJI ELECTRIC', 'JAPAN'], ['Motor circuit breaker', 'PKZM0', 'EATON', 'SERBIA/ROMANIA'], ['Outlet', 'IEC', 'PANASONIC', '']].forEach(x => { if (!rows.some(r => r.type === x[1])) add({ desc: x[0], type: x[1], manuf: x[2], country: x[3] }); }); return later(ok, { added: rows.length - n0, skipped: 0, dup: 1, bad: [], rows: pub() }); }
          if (fn === 'catSave') { const o = a[0]; if (o.id) { const r = rows.find(x => x.id === o.id); Object.assign(r, { desc: o.desc, type: o.type, manuf: o.manuf, country: o.country, alias: o.alias }); if (o.codes !== undefined) { r.codes = String(o.codes).toUpperCase().split(/[,\s]+/).filter(Boolean).join(','); r.nCodes = r.codes ? r.codes.split(',').length : 0; } if (o.fileFrom) { const s = rows.find(x => x.id === o.fileFrom); r.fileId = s.fileId; r.fileName = s.fileName; r.kb = s.kb; } } else add(o); return later(ok, pub()); }
          if (fn === 'catDelete') { rows = rows.filter(r => r.id !== a[0]); return later(ok, pub()); }
          if (fn === 'catUpload') { const r = rows.find(x => x.id === a[0].id), id = 'DRIVEFILE' + (++nid) + 'xxxxxx'; FS[id] = a[0]; Object.assign(r, { fileId: id, fileName: a[0].name, kb: Math.round(a[0].b64.length * 3 / 4 / 1024) || 1 }); return later(ok, pub()); }
          if (fn === 'catFile' && window.__catBusy > 0) { window.__catBusy--; window.__catBusyHit = (window.__catBusyHit || 0) + 1; window.__cat.pop(); return later(bad, new Error('Too many simultaneous invocations: Spreadsheets')); }
          if (fn === 'catFile') return FS[a[0]] ? later(ok, { id: a[0], name: FS[a[0]].name, b64: FS[a[0]].b64 }) : later(bad, new Error('ไม่พบไฟล์'));
          if (fn === 'catBom') { const R = BOM.map(x => { const kt = key(x.type); let m = rows.find(r => String(r.codes || '').split(',').includes(x.codes[0])), how = m ? 'code' : '';
              if (!m) { m = kt && rows.find(r => key(r.type) === kt); how = m ? 'exact' : ''; }
              if (!m && kt) { m = rows.find(r => key(r.alias).indexOf(kt) >= 0); how = m ? 'alias' : ''; } if (!m && x.k) { m = rows.find(r => kt.indexOf(key(r.type)) === 0); how = m ? 'prefix' : ''; }
              if (!m && !kt) { m = rows.find(r => key(r.type).length >= 3 && key(x.material).indexOf(key(r.type)) >= 0); how = m ? 'text' : ''; }
              return { src: ['bom'], ...x, types: kt ? [x.type] : [], match: m ? m.id : '', how, makerOk: true }; });
            return later(ok, { project: a[0], lines: 6, proj: 1, pre: 'PP1002C', stock: 5, rows: pub(), items: R.filter(x => x.match), miss: R.filter(x => !x.match) }); }
          if (fn === 'catStore' || fn === 'catPurge') { if (fn === 'catPurge') { const q = a[0]; window.__purge = q; EX = EX.filter(x => !(q.exports || []).includes(x.id)); if (q.unused) UN = []; }
            const r = { exports: EX, exKb: EX.reduce((s, x) => s + x.kb, 0), lib: { files: 3 + UN.length, kb: 9000, unused: UN, unusedKb: UN.reduce((s, x) => s + x.kb, 0) }, quota: { used: 5 * 1024 ** 3, limit: 15 * 1024 ** 3 } };
            if (fn === 'catPurge') { r.done = { n: 1, kb: 2048, hard: !!a[0].hard, bad: [] };
              r.log = [{ time: '12/12/2026 18:00:00', who: 'A.Admin', project: 'PP0900A', mode: a[0].hard ? 'delete!' : 'delete', items: 0, files: 9, url: 'https://drive.google.com/drive/folders/EXP2' },
                { time: '01/01/2026 09:00:00', who: 'A.Admin', project: 'PP0900A', mode: 'folder', items: 8, files: 9, url: '', del: '12/12/2026 18:00:00', delWho: 'A.Admin', delHard: !!a[0].hard }]; }
            return later(ok, r); }
          if (fn === 'catExport') { log = [{ time: '12/12/2026 10:00:00', who: 'A.Admin', project: a[0].project, mode: a[0].mode, items: a[0].rows.length, files: 2, url: a[0].mode === 'folder' ? 'https://drive.google.com/drive/folders/EXP' : '' }].concat(log);
            if (a[0].mode !== 'folder') return later(ok, { ok: true, log });
            const F = {}; let n = 0; a[0].rows.forEach((id, i) => { const r = rows.find(x => x.id === id); if (r && r.fileId) F[id] = { name: String(i + 1).padStart(2, '0') + ' ' + r.type + '.pdf', url: 'https://drive.google.com/file/d/COPY' + (++n) + '/view' }; });
            return later(ok, { ok: true, url: 'https://drive.google.com/drive/folders/EXP', folder: 'https://drive.google.com/drive/folders/EXP', folderId: 'EXPFOLDERxxxxxx', files: F, count: n, missing: ['PKZM0'], log }); }
          if (fn === 'catExportContent') return later(ok, { ok: true, log });
          return inner.api(t, fn, a0);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  const nav0 = await p.locator('aside nav button').allInnerTexts();
  check('not Admin: no Device Catalog menu', !nav0.some(x => /Device Catalog/.test(x)), nav0);
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  const nav = p.locator('aside nav button', { hasText: 'Device Catalog' });
  check('Admin: Device Catalog in the sidebar', await nav.count() === 1);
  await nav.first().click(); await p.waitForTimeout(800);
  check('page opens on the library tab when the library is empty', await p.locator('[data-cat]').count() === 1 && await p.locator('[data-cat-lib]').isVisible() && await p.locator('text=คลังยังว่าง').count() === 1);
  // import
  await p.fill('[aria-label="ลิงก์ Google Sheet"]', 'https://docs.google.com/spreadsheets/d/1abcdefghijklmnopqrstuvwxyz/edit#gid=0');
  await p.click('text=⇩ นำเข้าจากลิงก์'); await p.waitForTimeout(400);
  check('import: rows listed + message', await p.locator('[data-cat-row]').count() === 4 && await p.locator('text=✓ เพิ่ม 4 รายการ').count() === 1);
  check('import: sent the link', (await p.evaluate(() => window.__cat.find(x => x[0] === 'catImport')[1][0].url)).indexOf('1abcdefghij') > 0);
  check('library tab label counts the rows', await p.locator('[role=tab]', { hasText: '· 4' }).count() === 1);
  // add a type
  await p.click('text=➕ เพิ่มรายการ'); await p.waitForTimeout(200);
  const F = p.locator('[data-cat-form]');
  await F.locator('[aria-label="Description *"]').fill('Pilot lamp'); await F.locator('[aria-label="Type *"]').fill('ไฟ');
  check('Thai type → save disabled', await F.locator('button', { hasText: 'บันทึก' }).isDisabled());
  await F.locator('[aria-label="Type *"]').fill('APW'); await F.locator('[aria-label="Manufacturer"]').fill('IDEC'); await F.locator('[aria-label="Country"]').fill('JAPAN');
  await F.locator('button', { hasText: 'บันทึก' }).click(); await p.waitForTimeout(300);
  check('add: new row', await p.locator('[data-cat-row="APW"]').count() === 1 && await p.locator('[data-cat-form]').count() === 0);
  // alias for SC
  await p.click('[aria-label="แก้ SC"]'); await p.waitForTimeout(200);
  await p.fill('[data-cat-form] [aria-label^="ชื่อ Type อื่น"]', 'SC03, SW03'); await p.fill('[data-cat-form] [aria-label^="CODE สินค้า"]', '46410001, 46410002'); await p.click('[data-cat-form] >> text=💾 บันทึก'); await p.waitForTimeout(300);
  check('edit: alias shown', /SW03/.test(await p.locator('[data-cat-row="SC"]').innerText()));
  check('edit: CODEs sent and shown under the alias', (await p.evaluate(() => window.__cat.filter(x => x[0] === 'catSave').pop()[1][0].codes)) === '46410001, 46410002' && await p.locator('[data-cat-row="SC"] [data-cat-codes]').innerText() === 'CODE 46410001, 46410002');
  await p.click('[aria-label="แก้ SC"]'); await p.waitForTimeout(200);
  check('edit again: CODEs filled in the form', await p.inputValue('[data-cat-form] [aria-label^="CODE สินค้า"]') === '46410001, 46410002'); await p.click('[data-cat-form] >> text=ยกเลิก');
  // attach PDFs
  await p.setInputFiles('[aria-label="แนบ PDF MY4N-GS"]', OUT + 'cat_my4n.pdf'); await p.waitForTimeout(500);
  await p.setInputFiles('[aria-label="แนบ PDF SC"]', OUT + 'cat_sc.pdf'); await p.waitForTimeout(500);
  check('attach: file name shown for the type', /cat_my4n\.pdf/.test(await p.locator('[data-cat-row="MY4N-GS"] [data-cat-pdf]').innerText()) && /cat_sc\.pdf/.test(await p.locator('[data-cat-row="SC"] [data-cat-pdf]').innerText()));
  await p.setInputFiles('[aria-label="แนบ PDF IEC"]', OUT + 'cat_bad.txt'); await p.waitForTimeout(200);
  check('attach: not a PDF refused', await p.locator('text=ต้องเป็นไฟล์ PDF').count() === 1);
  await p.click('button[aria-pressed] >> text=ยังไม่มี PDF'); await p.waitForTimeout(150);
  check('filter: without a PDF', await p.locator('[data-cat-row]').count() === 3);
  await p.click('button[aria-pressed] >> text=ทั้งหมด'); await p.fill('[aria-label="ค้นหาในคลัง"]', 'eaton'); await p.waitForTimeout(150);
  check('search', await p.locator('[data-cat-row]').count() === 1); await p.fill('[aria-label="ค้นหาในคลัง"]', '');
  await p.screenshot({ path: OUT + 'cat_lib.png', fullPage: true });
  // build
  await p.click('[role=tab] >> text=สร้าง Catalog'); await p.waitForTimeout(200);
  await p.selectOption('[aria-label="โปรเจกต์ BOM"]', 'PP1002B'); await p.waitForTimeout(400);
  check('BOM: one row per matched device, the row with no Type matched from its item name', (await p.locator('[data-cat-item]').evaluateAll(e => e.map(x => x.getAttribute('data-cat-item')))).join() === 'MY4N-GS,PKZM0-1.6,SW03,42046001');
  check('BOM: prefix / text match flagged, status chips + how many BOM lines / Item stock names read', /ต้นชื่อ Type/.test(await p.locator('[data-cat-item="PKZM0-1.6"]').innerText()) && /พบ Type ในชื่อสินค้า/.test(await p.locator('[data-cat-item="42046001"]').innerText())
    && /BOM ไม่ระบุ Type/.test(await p.locator('[data-cat-item="42046001"]').innerText()) && /SOCKET OUTLETIEC/.test(await p.locator('[data-cat-item="42046001"]').innerText())
    && await p.locator('text=✅ พร้อม 2').count() === 1 && await p.locator('text=⚠️ ยังไม่มี PDF 2').count() === 1 && await p.locator('text=❓ BOM ที่ไม่พบในคลัง 2').count() === 1 && await p.locator('text=BOM 6 แถว · CODE Project 1 (PP1002C) · อ่านชื่อสินค้าจาก Item stock 5 CODE').count() === 1);
  check('BOM: unmatched lines hidden until asked', await p.locator('[data-cat-item="XYZ"]').count() === 0);
  await p.click('text=▼ แสดง รายการ BOM ที่ไม่พบในคลัง (2)'); await p.waitForTimeout(150);
  check('BOM: unmatched line shown (not ticked) with ➕ เพิ่มเข้าคลัง', await p.locator('[data-cat-item="XYZ"] >> text=➕ เพิ่มเข้าคลัง').count() === 1 && !(await p.locator('[aria-label="ใช้ XYZ"]').isChecked())
    && /CODE Project \(สั่งเฉพาะโปรเจกต์/.test(await p.locator('[data-cat-item="1234PP1002C00102"]').innerText()));
  check('BOM: alias match (SW03 → SC)', await p.locator('[aria-label="อุปกรณ์ในคลังของ SW03"]').inputValue() === (await p.evaluate(() => window.__cat.find(x => x[0] === 'catBom') && 'C0002')));
  // add XYZ from the build tab → library form prefilled, back keeps the project
  await p.click('[data-cat-item="XYZ"] >> text=➕ เพิ่มเข้าคลัง'); await p.waitForTimeout(250);
  check('add from BOM: library form prefilled', await p.locator('[data-cat-form] [aria-label="Type *"]').inputValue() === 'XYZ' && await p.locator('[data-cat-form] [aria-label="Description *"]').inputValue() === 'Thing');
  await p.click('[data-cat-form] >> text=ยกเลิก'); await p.click('[role=tab] >> text=สร้าง Catalog'); await p.waitForTimeout(150);
  check('back to build: project still loaded', await p.locator('[data-cat-item]').count() === 6);
  // add a library type not in the BOM, reorder
  await p.selectOption('[aria-label="เพิ่มอุปกรณ์จากคลัง"]', { label: 'Pilot lamp · APW · IDEC' }); await p.click('[data-cat-build] >> button:text-is("เพิ่ม")'); await p.waitForTimeout(150);
  check('extra library type added', await p.locator('[data-cat-item="APW"]').count() === 1);
  await p.click('[aria-label="เลื่อนลง MY4N-GS"]'); await p.waitForTimeout(100);
  check('reorder', (await p.locator('[data-cat-item]').evaluateAll(e => e.map(x => x.getAttribute('data-cat-item')))).slice(0, 2).join() === 'PKZM0-1.6,MY4N-GS');
  check('SW03 points at SC → shown once', await p.locator('text=Type ที่ชี้ไปอุปกรณ์เดียวกัน').count() === 0 && await p.locator('text=5 รายการในหน้า Content').count() === 1);
  // preview
  await p.click('text=👁 ดูตัวอย่างหน้า Content'); await p.waitForTimeout(400);
  const T = await p.evaluate(() => window.__zqCatTxt || []);
  check('preview: title, table head, rows in order', await p.locator('[data-cat-preview] img').count() === 1 && T[0] === 'OPERATION MANUAL' && T[1] === '2. Control Device Catalog' && T.includes("Manufacturer's Name")
    && T.indexOf('PKZM0') < T.indexOf('MY4N-GS') && T.includes('SERBIA/ROMANIA') && T.includes('APW'), T);
  check('preview: modern header (project, date, counts, hint) + Catalog column', T.includes('PP1002B') && T.includes('5 devices  ·  2 with catalog PDF  ·  3 without') && T.includes('Catalog') && T.filter(x => x === 'p. –').length === 2 && T.filter(x => x === 'No PDF').length === 3 && T.includes('Page 1 of 1'), T);
  // link targets of the clickable rows in a PDF
  const links = async bytes => { const d = await PL.PDFDocument.load(bytes), N = n => PL.PDFName.of(n), A = d.getPage(0).node.Annots(); if (!A) return [];
    return A.asArray().map(r => { const o = d.context.lookup(r), a = o.get(N('A')), de = o.get(N('Dest'));
      if (a) { const ad = d.context.lookup(a), S = ad.get(N('S')).toString().replace('/', ''), u = ad.get(N('URI')) || ad.get(N('F')); return S + ':' + u.decodeText(); }
      const ar = d.context.lookup(de); return 'page:' + d.getPages().findIndex(pg => pg.ref === ar.get(0)); }); };
  // two modes only (the Drive folder export was removed): PDF first and chosen by default
  check('modes: PDF ไฟล์เดียว (default) + ZIP, no Drive folder', (await p.locator('[data-cat-out] [role=radio]').allInnerTexts()).join('|') === '📄 PDF ไฟล์เดียว|🗜️ ไฟล์ ZIP' && await p.locator('[role=radio][aria-checked=true]', { hasText: 'PDF ไฟล์เดียว' }).count() === 1, await p.locator('[data-cat-out] [role=radio]').allInnerTexts());
  const nFile = () => p.evaluate(() => window.__cat.filter(x => x[0] === 'catFile').length);
  // one merged PDF: page numbers + rows jump to the page
  await p.click('[role=radio] >> text=📄 PDF ไฟล์เดียว');
  await p.evaluate(() => { window.__catBusy = 2; });   // several people exporting at once: Google refuses the first two file calls
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }).catch(() => null), p.click('text=▶ สร้าง Catalog')]);
  const mb = dl && fs.readFileSync(await dl.path()), merged = mb && await PL.PDFDocument.load(mb);
  check('PDF: Content + MY4N (2) + SC (3, used by SW03 too → once) = 6 pages', merged && merged.getPageCount() === 6 && dl.suggestedFilename() === 'Catalog PP1002B.pdf', merged && merged.getPageCount());
  const T2 = await p.evaluate(() => window.__zqCatTxt || []), lp = mb ? await links(mb) : [];
  check('PDF: Catalog column shows the page, the row jumps there', T2.includes('p. 2') && T2.includes('p. 4') && lp.join() === 'page:1,page:3', { lp, T2 });
  if (mb) fs.writeFileSync(OUT + 'cat_merged.pdf', mb);
  await p.waitForTimeout(400);
  const ex = await p.evaluate(() => window.__cat.filter(x => x[0] === 'catExport').map(x => x[1][0]));
  check('PDF: server gets the ids in Content order + the CODE → device map (learnt for the next BOM)', ex.length === 1 && ex[0].mode === 'pdf' && ex[0].project === 'PP1002B' && ex[0].rows.join() === 'C0003,C0001,C0002,C0004,C0005'
    && ex[0].map.map(m => m.id + ':' + m.codes.join('+')).join() === 'C0003:B1,C0001:A1+A2,C0002:C1,C0004:42046001', ex[0]);
  check('PDF: missing PDF shown + log', /ไม่มี PDF: PKZM0/.test(await p.locator('[data-cat-out]').innerText()) && await p.locator('[data-cat-log]').count() === 1);
  check('progress bar: full and green with the result when done', await p.locator('[data-cat-prog] [role=progressbar]').getAttribute('aria-valuenow') === '100' && /✓ เสร็จ · 6 หน้า/.test(await p.locator('[data-cat-prog]').innerText()));
  await p.screenshot({ path: OUT + 'cat_build.png', fullPage: true });
  const nf1 = await nFile();
  check('busy server (too many calls at once): the file is fetched again by itself, the export still finishes', await p.evaluate(() => window.__catBusyHit) === 2 && await p.evaluate(() => window.__catBusy) === 0 && merged && merged.getPageCount() === 6);
  check('PDF: each PDF pulled from Drive once', nf1 === 2, nf1);
  // ZIP made in the browser: 00 Content.pdf (rows open the PDF next to it) + the PDFs, no 45 MB limit
  await p.click('[role=radio] >> text=🗜️ ไฟล์ ZIP');
  const [dz] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), p.click('text=▶ สร้าง Catalog')]);
  const zb = dz && fs.readFileSync(await dz.path()), Z = [];
  for (let o = 0; zb && zb.readUInt32LE(o) === 0x04034b50;) { const n = zb.readUInt16LE(o + 26), x = zb.readUInt16LE(o + 28), sz = zb.readUInt32LE(o + 18), name = zb.slice(o + 30, o + 30 + n).toString('utf8'), data = zb.slice(o + 30 + n + x, o + 30 + n + x + sz);
    Z.push({ name, data, crc: zb.readUInt32LE(o + 14) === require('zlib').crc32(data) }); o += 30 + n + x + sz; }
  let zipOk = false; try { if (zb) { fs.writeFileSync(OUT + 'cat.zip', zb); require('child_process').execFileSync('python3', ['-m', 'zipfile', '-t', OUT + 'cat.zip']); zipOk = true; } } catch (e) {}
  check('ZIP: downloaded, valid (CRC, python zipfile), Content + 2 PDFs named like the Drive folder', dz && dz.suggestedFilename() === 'Catalog PP1002B.zip' && zipOk && Z.every(z => z.crc)
    && Z.map(z => z.name).join('|') === '00 Content.pdf|02 Auxiliary relay_MY4N-GS_OMRON.pdf|03 Magnetic contactor_SC_FUJI ELECTRIC.pdf', Z.map(z => z.name));
  const lz = Z[0] ? await links(Z[0].data) : [], z1 = Z[1] && await PL.PDFDocument.load(Z[1].data);
  check('ZIP: Content rows open the PDF next to it, PDFs intact', lz.join() === 'GoToR:02 Auxiliary relay_MY4N-GS_OMRON.pdf,GoToR:03 Magnetic contactor_SC_FUJI ELECTRIC.pdf' && z1 && z1.getPageCount() === 2, lz);
  check('ZIP: PDFs already pulled are not downloaded again (faster second export)', await nFile() === nf1, await nFile());
  // a PDF pdf-lib cannot copy ("Expected instance of …, but got instance of undefined") → its pages come in as images via pdf.js
  await p.evaluate(() => { const D = window.PDFLib.PDFDocument.prototype; window.__cp = D.copyPages;
    D.copyPages = function (src, ix) { if (src.getPageCount() === 3) return Promise.reject(new Error('Expected instance of e, but got instance of undefined')); return window.__cp.call(this, src, ix); };
    window.pdfjsWorker = {}; window.pdfjsLib = { getDocument: () => ({ promise: Promise.resolve({ numPages: 3, destroy() {}, getPage: () => Promise.resolve({ getViewport: ({ scale }) => ({ width: 595.28 * scale, height: 841.89 * scale }), render: () => ({ promise: Promise.resolve() }) }) }) }) }; });
  await p.click('[role=radio] >> text=📄 PDF ไฟล์เดียว');
  const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), p.click('text=▶ สร้าง Catalog')]);
  await p.waitForTimeout(600);
  const mb2 = dl2 && fs.readFileSync(await dl2.path()), m2 = mb2 && await PL.PDFDocument.load(mb2), lp2 = mb2 ? await links(mb2) : [], T3 = await p.evaluate(() => window.__zqCatTxt || []);
  check('PDF: a file pdf-lib cannot copy is added as images, page numbers and links still right', m2 && m2.getPageCount() === 6 && lp2.join() === 'page:1,page:3' && T3.includes('p. 4')
    && /แปลงเป็นภาพเพราะโครงสร้างไฟล์ไม่มาตรฐาน: SC/.test(await p.locator('[data-cat-out]').innerText()) && !(await p.locator('[data-cat-out] .err').count()), { n: m2 && m2.getPageCount(), lp2, T: T3.filter(x => /^p\./.test(x)), out: await p.locator('[data-cat-out]').innerText() });
  await p.evaluate(() => { window.PDFLib.PDFDocument.prototype.copyPages = window.__cp; window.pdfjsLib.getDocument = () => ({ promise: Promise.reject(new Error('Invalid PDF structure')) });
    window.PDFLib.PDFDocument.prototype.copyPages = function (src, ix) { if (src.getPageCount() === 3) return Promise.reject(new Error('Expected instance of e')); return window.__cp.call(this, src, ix); }; });
  await p.click('text=▶ สร้าง Catalog'); await p.waitForTimeout(1500);
  check('PDF: a file neither can open → error names the device, no bar left', /SC \(.*\): เปิดไม่ได้/.test(await p.locator('[data-cat-out] [role=alert]').innerText()) && await p.locator('[data-cat-prog]').count() === 0);
  await p.evaluate(() => { window.PDFLib.PDFDocument.prototype.copyPages = window.__cp; });
  check('ZIP + PDF: logged on the server', (await p.evaluate(() => window.__cat.filter(x => x[0] === 'catExport').map(x => x[1][0].mode))).join() === 'pdf,zip,pdf');
  // pick a device by hand for the unmatched line → its CODE is sent too
  await p.selectOption('[aria-label="อุปกรณ์ในคลังของ XYZ"]', 'C0005'); await p.click('[role=radio] >> text=📄 PDF ไฟล์เดียว'); await p.click('text=▶ สร้าง Catalog'); await p.waitForTimeout(1500);
  const ex3 = await p.evaluate(() => window.__cat.filter(x => x[0] === 'catExport').map(x => x[1][0]).pop());
  check('manual pick: ticked + CODE sent with the device', ex3.mode === 'pdf' && ex3.map.some(m => m.id === 'C0005' && m.codes.join() === 'D1'), ex3.map);
  // 🔄 re-match: hand-picked device + rows added by hand stay
  const nBom = () => p.evaluate(() => window.__cat.filter(x => x[0] === 'catBom').length), nb0 = await nBom();
  await p.click('[data-cat-build] >> button:text-is("⟳ จับคู่ใหม่")'); await p.waitForTimeout(400);
  check('re-match: BOM read again, hand pick (XYZ → C0005) and added APW kept', await nBom() === nb0 + 1 && await p.locator('[aria-label="อุปกรณ์ในคลังของ XYZ"]').inputValue() === 'C0005' && await p.locator('[data-cat-item="APW"]').count() === 1
    && await p.locator('text=🔄 จับคู่ใหม่ตามคลังล่าสุดแล้ว · ไม่มีรายการที่จับคู่ได้เพิ่ม').count() === 1);
  // a CODE saved in the library while the list is open → matched again when the build tab is shown
  await p.click('[role=tab] >> text=คลังอุปกรณ์'); await p.click('[aria-label="แก้ MY4N-GS"]'); await p.waitForTimeout(200);
  await p.fill('[data-cat-form] [aria-label^="CODE สินค้า"]', '1234PP1002C00102'); await p.click('[data-cat-form] >> text=💾 บันทึก'); await p.waitForTimeout(300);
  check('re-match: not while the library tab is open', await nBom() === nb0 + 1);
  await p.click('[role=tab] >> text=สร้าง Catalog'); await p.waitForTimeout(500);
  check('re-match: automatic on return, the CODE Project line now matched', await nBom() === nb0 + 2 && await p.locator('text=🔄 จับคู่ใหม่ตามคลังล่าสุดแล้ว · พบเพิ่ม 1 รายการ').count() === 1
    && /จำจาก Catalog ครั้งก่อน/.test(await p.locator('[data-cat-item="1234PP1002C00102"]').innerText()), await p.locator('[data-cat-build]').innerText());
  // many rows → second Content page with the header again
  const n2 = await p.evaluate(async () => { const r = Array.from({ length: 45 }, (_, i) => ({ desc: 'Terminal block', type: 'T' + i, manuf: 'PHOENIX CONTACT', country: 'GERMANY' })); const c = await window.__zqCat.content('OPERATION MANUAL', 'X', r); return [c.doc.getPageCount(), c.T.filter(s => s === 'Country').length]; });
  // company logo (ตั้งค่าระบบ) small at the top centre; project shown without its unit
  await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#c00'; x.fillRect(0, 0, 300, 80);
    localStorage.setItem('helpdesk_ui_settings_v2', JSON.stringify({ logoDataUrl: c.toDataURL('image/png') })); });
  const lgo = await p.evaluate(async () => { const c = await window.__zqCat.content('OPERATION MANUAL', 'Control Device Catalog', [{ desc: 'Relay', type: 'MY4N', manuf: 'OMRON', country: 'JAPAN' }], { project: 'PP1045A01' });
    const b = await c.doc.save(), d = await window.PDFLib.PDFDocument.load(b), xo = d.getPage(0).node.Resources().lookup(window.PDFLib.PDFName.of('XObject'));
    return { img: xo ? xo.keys().length : 0, T: c.T.filter(t => /^PP1045/.test(t)) }; });
  check('Content: company logo drawn on the page, project PP1045A01 shown as PP1045A', lgo.img === 1 && lgo.T.join() === 'PP1045A', lgo);
  const lg0 = await p.evaluate(async () => { localStorage.removeItem('helpdesk_ui_settings_v2'); const c = await window.__zqCat.content('A', 'B', [{ desc: 'x', type: 'y' }], { project: 'PP1' }); const d = await window.PDFLib.PDFDocument.load(await c.doc.save()); const xo = d.getPage(0).node.Resources().lookup(window.PDFLib.PDFName.of('XObject')); return { n: xo ? xo.keys().length : 0, ls: localStorage.getItem('helpdesk_ui_settings_v2'), img: !!document.querySelector('img[alt="Logo"]') }; });
  check('Content: no logo uploaded → no image, nothing breaks', !lg0.n, lg0);
  check('45 rows → 2 Content pages, table head on each', n2[0] === 2 && n2[1] === 2, n2);
  // Drive space
  await p.click('[role=tab] >> text=🧹 พื้นที่ Drive'); await p.waitForTimeout(400);
  check('store: quota, exports with size, unused library PDF', /33\.3%|33%/.test(await p.locator('[data-cat-quota]').innerText()) && await p.locator('[data-cat-ex]').count() === 2 && /32\.0 MB/.test(await p.locator('[data-cat-store]').innerText())
    && await p.locator('text=🗑 ลบ PDF ในคลังที่ไม่มีรายการใช้ (1 · 500 KB)').count() === 1);
  await p.fill('[aria-label="จำนวนวัน"]', '90'); await p.click('[data-cat-store] >> button:text-is("เลือก")'); await p.waitForTimeout(100);
  check('store: select older than 90 days', await p.locator('[aria-label="เลือก Catalog PP0900A 20260101_0900"]').isChecked() && !(await p.locator('[aria-label="เลือก Catalog PP1002B 20261212_1000"]').isChecked()) && await p.locator('text=🗑 ลบ Catalog ที่เลือก (1 · 30.0 MB)').count() === 1);
  await p.click('text=🗑 ลบ Catalog ที่เลือก'); await p.waitForTimeout(400);
  check('store: delete sends the folder ids (Drive trash by default) and refreshes', JSON.stringify(await p.evaluate(() => window.__purge)) === '{"exports":["EXP2xxxxxxxxxx"],"hard":false}' && await p.locator('[data-cat-ex]').count() === 1 && /ถังขยะ Drive 30 วัน/.test(await p.locator('[data-cat-store]').innerText()));
  await p.click('text=ลบถาวร (คืนพื้นที่ทันที'); await p.click('text=🗑 ลบ PDF ในคลังที่ไม่มีรายการใช้'); await p.waitForTimeout(400);
  check('store: unused library PDFs deleted for good', JSON.stringify(await p.evaluate(() => window.__purge)) === '{"unused":true,"hard":true}' && /ลบถาวร คืนพื้นที่แล้ว/.test(await p.locator('[data-cat-store]').innerText()));
  await p.screenshot({ path: OUT + 'cat_store.png', fullPage: true });
  await p.click('[role=tab] >> text=สร้าง Catalog'); await p.waitForTimeout(200);
  check('history: deletions listed, the removed export marked "ลบแล้ว" without its link', /ลบถาวร.*PP0900A · 9 ไฟล์/.test(await p.locator('[data-cat-logrow="del"]').first().innerText())
    && /ลบแล้ว 12\/12\/2026 18:00:00 \(ถาวร\)/.test(await p.locator('[data-cat-logrow="gone"]').innerText()) && await p.locator('[data-cat-logrow="gone"] a').count() === 0 && await p.locator('text=🕘 ประวัติ (สร้าง / ลบ)').count() === 1);
  check('no page errors', !errs.length, errs);
  srv.close(); await b.close();
  console.log(fails.length ? 'FAILED ' + fails.length : 'ALL OK'); process.exit(fails.length ? 1 : 0);
})();
