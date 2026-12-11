// List of Drawing (Admin): pick a project → cover fields, attach Schematic + Wiring PDFs, rows + distribution, signers,
// preview of the three front pages, one merged PDF (front pages A4 portrait + every attached page at its own size), settings
const OUT = __dirname + '/../out/', fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const PL = require(require.resolve('pdf-lib', { paths: [path.join(__dirname, '..')] }));
(async () => {
  const mkPdf = async (n, size) => { const d = await PL.PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage(size); return Buffer.from(await d.save()); };
  const SCH = await mkPdf(1, [841.89, 595.28]), W1 = await mkPdf(2, [1190.55, 841.89]), W2 = await mkPdf(1, [595.28, 841.89]);
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/**', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(require.resolve('pdf-lib/dist/pdf-lib.min.js', { paths: [path.join(__dirname, '..')] }), 'utf8') }));
  const p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(8872);
  await p.goto('http://localhost:8872/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__lod = [];
    let cfg = { dist: [{ n: 'cDS2', s: 1, o: 0 }, { n: 'cMF', s: 1, o: 1 }, { n: 'cMF25', s: 0, o: 1 }, { n: 'cMF253', s: 1, o: 1 }, { n: 'cQC', s: 2, o: 2 }], sign: { approved: '', checked: '', designed: '' },
      sch: { title: 'CONTROL SCHEMATIC DIAGRAM', suf: '4S' }, wir: { title: 'WIRING DIAGRAM', suf: '4M' }, drawingOf: 'CONTROL (C)', form: 'DSd002-004-2-1/2', product: 'POWER TRANSFORMER' };
    const init = () => ({ cfg, admins: ['A.Admin', 'C.Admin'], projects: [{ base: 'PP1006D', serial: 'PP1006D01-04', units: 4, purchaser: 'VISAYAN ELECTRIC CO.,INC.', customer: 'VISAYAN ELECTRIC(VECO)', rating: '50/66MVA 67/23kV' }] });
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {}, bad = () => {};
      const later = (f, v) => setTimeout(() => f(v), 40);
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { bad = f; inner.withFailureHandler(f); return w; },
        api(t, fn, a0) {
          const a = (a0 || []).slice(1);
          if (/^lod/.test(fn)) window.__lod.push([fn, a]);
          if (fn === 'lodInit') return later(ok, init());
          if (fn === 'lodSaveCfg') { cfg = { ...cfg, ...a[0] }; return later(ok, cfg); }
          if (fn === 'lodLog') return later(ok, true);
          return inner.api(t, fn, a0);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  const nav0 = await p.locator('aside nav button').allInnerTexts();
  check('not Admin: no List of Drawing menu', !nav0.some(x => /List of Drawing/.test(x)), nav0);
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  const nav = p.locator('aside nav button', { hasText: 'List of Drawing' });
  check('Admin: List of Drawing in the sidebar', await nav.count() === 1);
  await nav.first().click(); await p.waitForTimeout(800);
  check('page opens', await p.locator('[data-lod]').count() === 1 && await p.locator('h2', { hasText: 'List of Drawing' }).count() === 1);
  await p.locator('input[aria-label="เลขโปรเจกต์ List of Drawing"]').fill('pp1006d');
  await p.locator('button', { hasText: 'ใช้โปรเจกต์นี้' }).click(); await p.waitForTimeout(300);
  const val = l => p.locator(`[data-lod-step="1"] input[aria-label="${l}"]`).inputValue();
  check('cover: Ref. No. CD-PP1006D-4S, serial, rating, purchaser, customer from the schedule', await val('Ref. No.') === 'CD-PP1006D-4S' && await val('Serial No.') === 'PP1006D01-04' && await val('Rating') === '50/66MVA 67/23kV' && await val('ผู้ซื้อ (Purchaser)') === 'VISAYAN ELECTRIC CO.,INC.' && await val('ลูกค้า (Customer)') === 'VISAYAN ELECTRIC(VECO)' && /^\d\d\/\d\d\/\d{4}$/.test(await val('Date')));
  check('one row before any wiring file', await p.locator('[data-lod-rows] tbody tr').count() === 1);
  await p.locator('input[aria-label="แนบ Schematic"]').setInputFiles({ name: 'schematic.pdf', mimeType: 'application/pdf', buffer: SCH }); await p.waitForTimeout(500);
  await p.locator('input[aria-label="แนบ Wiring"]').setInputFiles([{ name: 'LCC.pdf', mimeType: 'application/pdf', buffer: W1 }, { name: 'RCC.pdf', mimeType: 'application/pdf', buffer: W2 }]); await p.waitForTimeout(600);
  const st2 = await p.locator('[data-lod-step="2"]').innerText();
  check('files listed with page counts', /schematic\.pdf/.test(st2) && /LCC\.pdf[\s\S]*2 หน้า/.test(st2) && /RCC\.pdf/.test(st2), st2);
  const rows = await p.locator('[data-lod-rows] tbody tr').count(), dwg2 = await p.locator('input[aria-label="DWG No. แถว 2"]').inputValue(), t2 = await p.locator('input[aria-label="Title แถว 2"]').inputValue();
  check('all wiring files = one row WIRING DIAGRAM / CD-PP1006D-4M', rows === 2 && dwg2 === 'CD-PP1006D-4M' && t2 === 'WIRING DIAGRAM', { rows, dwg2, t2 });
  const tot = await p.locator('[data-lod-rows] tbody tr td:last-child').allInnerTexts();
  check('distribution totals 5 / 5 (schematic 1,1,0,1,2 · wiring 0,1,1,1,2)', tot.join() === '5,5', tot);
  await p.locator('button[aria-label="เลื่อนลง LCC.pdf"]').click(); await p.waitForTimeout(100);
  check('wiring files can be reordered', /RCC\.pdf[\s\S]*LCC\.pdf/.test(await p.locator('[data-lod-step="2"]').innerText()));
  await p.locator('select[aria-label="Approved by"]').selectOption('A.Admin');
  await p.locator('[data-lod-step="1"] input[aria-label="ลูกค้า (Customer)"]').fill('การไฟฟ้า');
  await p.locator('button', { hasText: '📄 สร้าง PDF รวม' }).click(); await p.waitForTimeout(300);
  check('Thai text → clear error, no PDF', /ภาษาอังกฤษ[\s\S]*ลูกค้า/.test(await p.locator('[data-lod-step="4"] [role=alert]').innerText()));
  await p.locator('[data-lod-step="1"] input[aria-label="ลูกค้า (Customer)"]').fill('VISAYAN ELECTRIC(VECO)');
  await p.locator('button', { hasText: 'ดูตัวอย่าง 3 หน้าแรก' }).click(); await p.waitForTimeout(1200);
  const T = await p.evaluate(() => window.__zqLodTxt || []);
  check('preview shown', await p.locator('iframe[data-lod-preview]').count() === 1);
  check('front pages carry cover / contents / list text', ['CONTROL SCHEMATIC DIAGRAM', 'VISAYAN ELECTRIC CO.,INC.', '50/66MVA 67/23kV', 'POWER TRANSFORMER', 'CONTENTS', 'CD-PP1006D-4S', 'CD-PP1006D-4M', 'LIST OF DRAWING', 'CONTROL (C)', 'A.Admin', 'cMF253', 'Summary:', 'DSd002-004-2-1/2'].every(s => T.indexOf(s) >= 0), T);
  const iL = T.indexOf('LIST OF DRAWING'), L3 = T.slice(iL);
  check('list of drawing: rows numbered 1, 2 before their titles', L3[L3.indexOf('CONTROL SCHEMATIC DIAGRAM') - 1] === '1' && L3[L3.indexOf('WIRING DIAGRAM') - 1] === '2', L3);
  check('summary total 10 copies', T.indexOf('10') >= 0, T);
  check('blank signers stay blank (sign by hand)', T.indexOf('C.Admin') < 0);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('button', { hasText: '📄 สร้าง PDF รวม' }).click()]);
  fs.copyFileSync(await dl.path(), OUT + 'lod_doc.pdf'); const out = await PL.PDFDocument.load(fs.readFileSync(await dl.path())), sz = out.getPages().map(x => x.getSize()).map(s => Math.round(s.width) + 'x' + Math.round(s.height));
  check('one PDF: 3 front pages + schematic + RCC + LCC (2) = 7 pages', out.getPageCount() === 7, out.getPageCount());
  check('front pages A4 portrait, drawings keep their size and order', sz.join() === '595x842,595x842,595x842,842x595,595x842,1191x842,1191x842', sz);
  check('file name', /^ListOfDrawing_PP1006D01-04_\d{8}\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await p.waitForTimeout(200);
  const lg = await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodLog').pop());
  check('export logged (project, files, pages)', lg && lg[1][0].project === 'PP1006D01-04' && lg[1][0].files === 3 && lg[1][0].pages === 7, lg);
  await p.locator('input[aria-label="แนบ Wiring"]').setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') }); await p.waitForTimeout(400);
  check('broken / locked PDF → message, file not added', /bad\.pdf: เปิดไม่ได้/.test(await p.locator('[data-lod]').innerText()) && !/📄 bad\.pdf/.test(await p.locator('[data-lod-step="2"]').innerText()));
  await p.locator('button[aria-label="ลบ RCC.pdf"]').click(); await p.locator('button[aria-label="ลบ LCC.pdf"]').click(); await p.waitForTimeout(200);
  check('no wiring files → back to one row', await p.locator('[data-lod-rows] tbody tr').count() === 1);
  await p.screenshot({ path: OUT + 'lod_doc.png', fullPage: true });
  // settings
  await p.locator('[data-lod-cfg] summary').click();
  await p.locator('[data-lod-cfg] button', { hasText: 'เพิ่มหน่วยงาน' }).click();
  await p.locator('input[aria-label="ชื่อหน่วยงาน 6"]').fill('cPE'); await p.locator('input[aria-label="Schematic cPE"]').fill('1');
  await p.locator('select[aria-label="ค่าเริ่มต้น Checked by"]').selectOption('C.Admin');
  await p.locator('[data-lod-cfg] button', { hasText: 'บันทึกค่าเริ่มต้น' }).click(); await p.waitForTimeout(400);
  const sv = await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodSaveCfg').pop());
  check('settings saved: new column + default signer', sv && sv[1][0].dist.length === 6 && sv[1][0].dist[5].n === 'cPE' && sv[1][0].dist[5].s === 1 && sv[1][0].sign.checked === 'C.Admin', sv);
  const hd = await p.locator('[data-lod-rows] thead th').allInnerTexts();
  check('rows table gets the new column', hd.indexOf('cPE') >= 0, hd);
  check('no page errors', errs.length === 0, errs);
  srv.close(); await b.close();
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
