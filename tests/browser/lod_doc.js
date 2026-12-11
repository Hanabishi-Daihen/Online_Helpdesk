// List of Drawing (Admin): pick a project → cover fields, attach Schematic + Wiring PDFs, rows + distribution, signers,
// preview of the three front pages, one merged PDF (front pages A4 portrait + every attached page at its own size), settings
const OUT = __dirname + '/../out/', fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const PL = require(require.resolve('pdf-lib', { paths: [path.join(__dirname, '..')] }));
(async () => {
  const mkPdf = async (n, size) => { const d = await PL.PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage(size); return Buffer.from(await d.save()); };
  const SCH = await mkPdf(1, [841.89, 595.28]), W1 = await mkPdf(2, [1190.55, 841.89]), W2 = await mkPdf(1, [595.28, 841.89]), W3 = await mkPdf(3, [841.89, 595.28]);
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
    let cfg = { dist: [{ n: 'cDS2' }, { n: 'cMF' }, { n: 'cMF25' }, { n: 'cMF253' }, { n: 'cQC' }], sign: { approved: '', checked: '', designed: '' },
      parts: [{ id: 'sch', label: 'Schematic diagram / Control drawing', title: 'CONTROL SCHEMATIC DIAGRAM', suf: '4S', multi: false, req: true, q: [1, 1, 0, 1, 2] },
        { id: 'wir', label: 'Wiring diagram (Internal wiring LCC / RCC, External wiring)', title: 'WIRING DIAGRAM', suf: '4M', multi: true, req: false, q: [0, 1, 1, 1, 2] }],
      groups: [{ id: 'E01', name: 'Fundamental (F)', on: true }, { id: 'E02', name: 'Insulation (I)', on: false }, { id: 'E04', name: 'Control (C)', on: true }], main: 'E04',
      drawingOf: 'CONTROL (C)', form: 'DSd002-004-2-1/2', product: 'POWER TRANSFORMER' };
    const dd = n => { const x = new Date(Date.now() + n * 864e5), q = v => String(v).padStart(2, '0'); return q(x.getDate()) + '/' + q(x.getMonth() + 1) + '/' + x.getFullYear(); };
    const DB = { PP1006D: [{ id: 5, grp: 'E04', cat: 'E04-02-01', dwg: 'CD-PP1006D-4S', rev: 'B', title: 'CONTROL SCHEMATIC DIAGRAM', date: '12/11/2024' }, { id: 6, grp: 'E04', cat: 'E04-02-04', dwg: 'CD-PP1006D-4M', rev: '', title: 'WIRING DIAGRAM', date: '' }] };
    const dwg = { has: true, n: 2, last: { time: '11/12/2026 08:00:00', ok: true, msg: 'อัปเดต 8 แบบ' }, sum: { PP1006D: { g: { E04: [2, '12/11/2024', 6] }, s: ['CD-PP1006D-4S', 'B'] }, PP2000A: { g: { E04: [6, '01/10/2026', 9], E01: [3, '', 2] }, s: ['CD-PP2000A-4S', '-'] } } };
    const H = [], FS = {}; let nid = 0;
    const done = () => { const m = {}; H.forEach(x => { const d = m[x.project]; if (!d) m[x.project] = { n: 1, rev: x.rev, time: x.time, who: x.who }; else d.n++; }); return m; };
    const init = () => ({ cfg, admins: ['A.Admin', 'C.Admin'], done: done(), dwg, projects: [{ base: 'PP3000C', serial: 'PP3000C01', units: 1, purchaser: 'Example Buyer', customer: 'Example Utility', rating: '20MVA 33/11kV', delivery: dd(10) },{ base: 'PP1006D', serial: 'PP1006D01-04', units: 4, purchaser: 'VISAYAN ELECTRIC CO.,INC.', customer: 'VISAYAN ELECTRIC(VECO)', rating: '50/66MVA 67/23kV', delivery: '20/01/2099' },
      { base: 'PP2000A', serial: 'PP2000A01', units: 1, purchaser: 'Example Co.', customer: 'Example Grid', rating: '30MVA 115/22kV', delivery: '05/01/2099' }] });
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {}, bad = () => {};
      const later = (f, v) => setTimeout(() => f(v), 40);
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { bad = f; inner.withFailureHandler(f); return w; },
        api(t, fn, a0) {
          const a = (a0 || []).slice(1);
          if (/^lod/.test(fn)) window.__lod.push([fn, a]);
          if (fn === 'lodInit') return later(ok, init());
          if (fn === 'lodSaveCfg') { cfg = { ...cfg, ...a[0] }; return later(ok, { ...cfg, regroup: false }); }
          if (fn === 'lodDwg') return later(ok, { base: a[0], rows: DB[a[0]] || [] });
          if (fn === 'getLodDwgSource') return later(ok, { url: 'https://example.sharepoint.com/:x:/g/x', hours: 24, last: dwg.last, groups: ['E04'] });
          if (fn === 'syncLodDwgNow') return later(ok, { ok: true, time: '11/12/2026 09:00:00', msg: 'อัปเดต 8 แบบ · 2 โปรเจกต์' });
          if (fn === 'lodHist') return later(ok, H.filter(x => x.project === a[0]));
          if (fn === 'lodUpload') { const id = 'DRIVEFILE' + (++nid) + 'xxxxxx'; FS[id] = a[0]; return later(ok, { id, name: a[0].name }); }
          if (fn === 'lodFile') return FS[a[0]] ? later(ok, { id: a[0], name: FS[a[0]].name, b64: FS[a[0]].b64 }) : later(bad, new Error('ไม่พบไฟล์ใน Drive'));
          if (fn === 'lodSave') { const r = a[0]; H.unshift({ row: H.length + 2, time: '11/12/2026 1' + H.length + ':00:00', who: 'A.Admin', project: r.base, serial: r.v.serial, rev: r.v.rev, files: r.files, pages: r.pages, data: { v: r.v, rows: r.rows } }); return later(ok, { hist: H.filter(x => x.project === r.base), done: done() }); }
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
  check('no row before any file is attached', await p.locator('[data-lod-rows] tbody tr').count() === 0);
  check('2 parts from the settings (schematic: 1 file, required · wiring: many files)', await p.locator('[data-lod-part]').count() === 2 && /ส่วนที่ 1 · Schematic[\s\S]*1 ไฟล์[\s\S]*ต้องแนบ[\s\S]*ส่วนที่ 2 · Wiring[\s\S]*กี่ไฟล์ก็ได้/.test(await p.locator('[data-lod-step="2"]').innerText()));
  await p.waitForTimeout(300);
  check('Dwg database: drawings of this project listed (main group E04)', /แบบในฐานข้อมูล Dwg · 2 แบบ \(E04\)/.test(await p.locator('[data-lod-dblist] summary').innerText()));
  await p.locator('input[aria-label="แนบ ส่วนที่ 1"]').setInputFiles({ name: 'schematic.pdf', mimeType: 'application/pdf', buffer: SCH }); await p.waitForTimeout(500);
  check('one-file part: the picker gives way to "แทนที่"', await p.locator('input[aria-label="แนบ ส่วนที่ 1"]').count() === 0 && await p.locator('input[aria-label="แทนที่ schematic.pdf"]').count() === 1);
  check('row 1 Rev differs from the Dwg database → hint DB: B', (await p.locator('button[aria-label="ใช้ Rev จากฐานข้อมูล แถว 1"]').innerText()) === 'DB: B');
  await p.locator('button[aria-label="ใช้ Rev จากฐานข้อมูล แถว 1"]').click();
  check('hint applied: row 1 Rev B, hint gone', await p.locator('input[aria-label="Rev แถว 1"]').inputValue() === 'B' && await p.locator('button[aria-label="ใช้ Rev จากฐานข้อมูล แถว 1"]').count() === 0);
  await p.locator('input[aria-label="แนบ ส่วนที่ 2"]').setInputFiles([{ name: 'LCC.pdf', mimeType: 'application/pdf', buffer: W1 }, { name: 'RCC.pdf', mimeType: 'application/pdf', buffer: W2 }]); await p.waitForTimeout(600);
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
  await p.locator('button', { hasText: /บันทึก Rev/ }).click(); await p.waitForTimeout(300);
  check('Thai text → clear error, no PDF', /ภาษาอังกฤษ[\s\S]*ลูกค้า/.test(await p.locator('[data-lod-step="4"] [role=alert]').innerText()));
  await p.locator('[data-lod-step="1"] input[aria-label="ลูกค้า (Customer)"]').fill('VISAYAN ELECTRIC(VECO)');
  await p.locator('button', { hasText: 'ดูตัวอย่าง 3 หน้าแรก' }).click(); await p.waitForTimeout(1200);
  const T = await p.evaluate(() => window.__zqLodTxt || []);
  const imgs = await p.locator('[data-lod-preview] img').evaluateAll(L => L.map(i => i.complete && i.naturalWidth));
  const srcs = await p.locator('[data-lod-preview] img').evaluateAll(L => L.map(i => i.src));
  srcs.forEach((u, i) => /^data:image\/png;base64,/.test(u) && fs.writeFileSync(OUT + 'lod_prev' + (i + 1) + '.png', Buffer.from(u.split(',')[1], 'base64')));
  check('preview: 3 page images drawn in the page (no blocked PDF frame)', imgs.length === 3 && imgs.every(w => w > 900) && await p.locator('iframe').count() === 0, imgs);
  check('front pages carry cover / contents / list text', ['CONTROL SCHEMATIC DIAGRAM', 'VISAYAN ELECTRIC CO.,INC.', '50/66MVA 67/23kV', 'POWER TRANSFORMER', 'CONTENTS', 'CD-PP1006D-4S', 'CD-PP1006D-4M', 'LIST OF DRAWING', 'CONTROL (C)', 'A.Admin', 'cMF253', 'Summary:', 'DSd002-004-2-1/2'].every(s => T.indexOf(s) >= 0), T);
  const iL = T.indexOf('LIST OF DRAWING'), L3 = T.slice(iL);
  check('list of drawing: rows numbered 1, 2 before their titles', L3[L3.indexOf('CONTROL SCHEMATIC DIAGRAM') - 1] === '1' && L3[L3.indexOf('WIRING DIAGRAM') - 1] === '2', L3);
  check('summary total 10 copies', T.indexOf('10') >= 0, T);
  check('blank signers stay blank (sign by hand)', T.indexOf('C.Admin') < 0);
  check('no history yet', /ยังไม่เคยออก/.test(await p.locator('[data-lod-step="1"]').innerText()));
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.locator('button', { hasText: 'บันทึก Rev - + สร้าง PDF รวม' }).click()]);
  fs.copyFileSync(await dl.path(), OUT + 'lod_doc.pdf'); const out = await PL.PDFDocument.load(fs.readFileSync(await dl.path())), sz = out.getPages().map(x => x.getSize()).map(s => Math.round(s.width) + 'x' + Math.round(s.height));
  check('one PDF: 3 front pages + schematic + RCC + LCC (2) = 7 pages', out.getPageCount() === 7, out.getPageCount());
  check('front pages A4 portrait, drawings keep their size and order', sz.join() === '595x842,595x842,595x842,842x595,595x842,1191x842,1191x842', sz);
  check('file name carries the Rev', /^ListOfDrawing_PP1006D01-04_Rev_\d{8}\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await p.waitForTimeout(300);
  const calls = await p.evaluate(() => window.__lod.map(x => x[0]));
  const sv1 = await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodSave').pop());
  check('save: 3 files kept in Drive, then one history row (Rev -, file ids, 7 pages)', calls.filter(x => x === 'lodUpload').length === 3 && sv1 && sv1[1][0].v.rev === '-' && sv1[1][0].files.length === 3 && sv1[1][0].files.every(f => /^DRIVEFILE/.test(f.id)) && sv1[1][0].files[0].part === 'sch' && sv1[1][0].pages === 7, sv1 && sv1[1][0].files);
  check('history shows Rev -, files marked as kept', /Rev -/.test(await p.locator('[data-lod-hist]').innerText()) && await p.locator('[data-lod-step="2"]', { hasText: 'จาก Rev ก่อน' }).count() === 1);
  // new Rev from the saved one: files come back from Drive, replace one, save again
  await p.locator('button', { hasText: 'ทำ Rev ใหม่จากฉบับนี้' }).click(); await p.waitForTimeout(1500);
  check('new Rev: cover Rev - → A, 3 files back from Drive', await val('Rev. No.') === 'A' && (await p.locator('[data-lod-step="2"] li').count()) === 3 && /แก้จาก Rev -/.test(await p.locator('[data-lod-step="1"]').innerText()));
  await p.locator('input[aria-label="แทนที่ LCC.pdf"]').setInputFiles({ name: 'LCC_revA.pdf', mimeType: 'application/pdf', buffer: W3 }); await p.waitForTimeout(500);
  const st3 = await p.locator('[data-lod-step="2"]').innerText();
  check('replace: LCC → LCC_revA (new), others still from the last Rev', /LCC_revA\.pdf[\s\S]*ใหม่/.test(st3) && !/📄 LCC\.pdf/.test(st3) && /RCC\.pdf/.test(st3), st3);
  await p.locator('input[aria-label="Rev แถว 2"]').fill('A');
  const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.locator('button', { hasText: 'บันทึก Rev A + สร้าง PDF รวม' }).click()]);
  const out2 = await PL.PDFDocument.load(fs.readFileSync(await dl2.path()));
  await p.waitForTimeout(300);
  const sv2 = await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodSave').pop()), up2 = await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodUpload').length);
  check('Rev A: only the replaced file uploaded, unchanged files reuse their Drive copy', up2 === 4 && sv2[1][0].v.rev === 'A' && sv2[1][0].files[0].id === sv1[1][0].files[0].id && sv2[1][0].files[1].id === sv1[1][0].files[1].id && sv2[1][0].files[2].id !== sv1[1][0].files[2].id && sv2[1][0].rows[1].rev === 'A', [up2, sv2[1][0].files]);
  check('Rev A PDF: 3 + 1 + 1 + 3 = 8 pages', out2.getPageCount() === 8 && /_RevA_/.test(dl2.suggestedFilename()), [out2.getPageCount(), dl2.suggestedFilename()]);
  check('history: Rev A on top of Rev -', /Rev A[\s\S]*Rev -/.test(await p.locator('[data-lod-hist]').innerText()));
  const [dl3] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.locator('[data-lod-hist] button', { hasText: 'ดาวน์โหลดอีกครั้ง' }).last().click()]);
  const out3 = await PL.PDFDocument.load(fs.readFileSync(await dl3.path()));
  check('download an older Rev again (Rev -: 7 pages, files from Drive)', out3.getPageCount() === 7 && /_Rev_/.test(dl3.suggestedFilename()), [out3.getPageCount(), dl3.suggestedFilename()]);
  const nSave = await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodSave').length);
  await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.locator('button', { hasText: 'สร้าง PDF อย่างเดียว' }).click()]); await p.waitForTimeout(300);
  check('PDF only: no history row', await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodSave').length) === nSave);
  await p.locator('input[aria-label="แนบ ส่วนที่ 2"]').setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') }); await p.waitForTimeout(400);
  check('broken / locked PDF → message, file not added', /bad\.pdf: เปิดไม่ได้/.test(await p.locator('[data-lod]').innerText()) && !/📄 bad\.pdf/.test(await p.locator('[data-lod-step="2"]').innerText()));
  await p.locator('button[aria-label="ลบ RCC.pdf"]').click(); await p.locator('button[aria-label="ลบ LCC_revA.pdf"]').click(); await p.waitForTimeout(200);
  check('no wiring files → back to one row', await p.locator('[data-lod-rows] tbody tr').count() === 1);
  await p.screenshot({ path: OUT + 'lod_doc.png', fullPage: true });
  // overview: projects from the schedule with their List of Drawing state
  await p.locator('[role=tab]', { hasText: 'ภาพรวมโปรเจกต์' }).click(); await p.waitForTimeout(300);
  const o1 = await p.locator('tr[data-lod-proj="PP1006D"]').innerText(), o2 = await p.locator('tr[data-lod-proj="PP2000A"]').innerText(), o3 = await p.locator('tr[data-lod-proj="PP3000C"]').innerText();
  check('overview: Dwg database (E04 count + schematic Rev) and the issues made here (Rev A, 2 times)', /✓ 2 แบบ · 4S Rev B/.test(o1) && /Rev A/.test(o1) && /ออก 2 ครั้ง/.test(o1), o1);
  check('overview: in the database only → done, other kept groups as chips', /✓ 6 แบบ · 4S Rev -/.test(o2) && /E01 ✓3/.test(o2) && /05\/01\/2099/.test(o2) && await p.locator('button[aria-label="ทำ PP2000A"]').getAttribute('class') === 'zq-chip', o2);
  check('overview: nothing anywhere → "ยังไม่มี", red when delivery is within 30 days', /ยังไม่มี/.test(o3) && /อีก 10 วัน/.test(o3) && await p.locator('tr[data-lod-proj="PP3000C"] [data-lod-db] span').evaluate(e => getComputedStyle(e).color) === 'rgb(185, 28, 28)', o3);
  check('overview: Dwg sync card on the tab', await p.locator('[data-lod-over]').count() === 1 && await p.locator('[data-lod-dwgsync]').count() === 1 && /ซิงค์ฐานข้อมูลแบบ/.test(await p.locator('[data-lod-dwgsync]').innerText()));
  const order = await p.locator('tr[data-lod-proj]').evaluateAll(L => L.map(x => x.dataset.lodProj));
  await p.screenshot({ path: OUT + 'lod_over.png', fullPage: true });
  check('overview: nearest delivery first', order.join() === 'PP3000C,PP2000A,PP1006D', order);
  await p.locator('button', { hasText: 'ยังไม่ทำ 1' }).click();
  check('overview: filter "ยังไม่ทำ"', (await p.locator('tr[data-lod-proj]').count()) === 1);
  await p.locator('button[aria-label="ทำ PP3000C"]').click(); await p.waitForTimeout(500);
  check('overview → make: project picked', await p.locator('input[aria-label="เลขโปรเจกต์ List of Drawing"]').inputValue() === 'PP3000C' && await val('Serial No.') === 'PP3000C01');
  check('project not in the Dwg database → note', /ไม่พบโปรเจกต์นี้ในฐานข้อมูล Dwg/.test(await p.locator('[data-lod-step="1"]').innerText()));
  // settings: a department, a third part (moved up to 2nd), a kept group, a default signer
  await p.locator('[data-lod-cfg] summary').click();
  await p.locator('[data-lod-cfg] button', { hasText: 'เพิ่มหน่วยงาน' }).click();
  await p.locator('input[aria-label="ชื่อหน่วยงาน 6"]').fill('cPE'); await p.locator('input[aria-label="cPE ส่วนที่ 1"]').fill('1');
  await p.locator('[data-lod-cfg] button', { hasText: 'เพิ่มส่วน' }).click();
  await p.locator('input[aria-label="ชื่อส่วนที่ 3"]').fill('Nameplate (แผ่นป้าย)'); await p.locator('input[aria-label="Title ส่วนที่ 3"]').fill('NAME PLATE LIST'); await p.locator('input[aria-label="ตัวท้ายเลขแบบ ส่วนที่ 3"]').fill('4T');
  await p.locator('input[aria-label="cQC ส่วนที่ 3"]').fill('2');
  await p.locator('button[aria-label="เลื่อนขึ้น ส่วนที่ 3"]').click();
  await p.locator('input[aria-label="เก็บกลุ่ม E02"]').check();
  await p.locator('select[aria-label="ค่าเริ่มต้น Checked by"]').selectOption('C.Admin');
  await p.locator('[data-lod-cfg]').screenshot({ path: OUT + 'lod_cfg.png' });
  await p.locator('[data-lod-cfg] button', { hasText: 'บันทึกค่าเริ่มต้น' }).click(); await p.waitForTimeout(400);
  const sv = await p.evaluate(() => window.__lod.filter(x => x[0] === 'lodSaveCfg').pop()), sp = sv && sv[1][0];
  check('settings saved: new department + copies, 3 parts in the new order, group E02 kept, default signer', sp && sp.dist.length === 6 && sp.dist[5].n === 'cPE' && sp.parts.map(x => x.title).join() === 'CONTROL SCHEMATIC DIAGRAM,NAME PLATE LIST,WIRING DIAGRAM' && sp.parts[0].q[5] === 1 && sp.parts[1].q.join() === '0,0,0,0,2,0' && sp.parts[1].multi && !sp.parts[1].req && sp.parts[1].label === 'Nameplate (แผ่นป้าย)' && sp.groups[1].on && sp.sign.checked === 'C.Admin', sp);
  await p.waitForTimeout(300);
  const st5 = await p.locator('[data-lod-step="2"]').innerText();
  check('attach card follows the settings: 3 parts, Nameplate 2nd', await p.locator('[data-lod-part]').count() === 3 && /ส่วนที่ 2 · Nameplate \(แผ่นป้าย\)/.test(st5), st5);
  await p.locator('input[aria-label="แนบ ส่วนที่ 2"]').setInputFiles({ name: 'nameplate.pdf', mimeType: 'application/pdf', buffer: W2 }); await p.waitForTimeout(500);
  check('new part → its own row NAME PLATE LIST / CD-PP3000C-4T with its copies', await p.locator('[data-lod-rows] tbody tr').count() === 1 && await p.locator('input[aria-label="Title แถว 1"]').inputValue() === 'NAME PLATE LIST' && await p.locator('input[aria-label="DWG No. แถว 1"]').inputValue() === 'CD-PP3000C-4T' && (await p.locator('[data-lod-rows] tbody tr td:last-child').innerText()) === '2');
  await p.locator('button', { hasText: /บันทึก Rev/ }).click(); await p.waitForTimeout(300);
  check('required part missing → named in the error', /ยังไม่ได้แนบ: Schematic diagram/.test(await p.locator('[data-lod-step="4"] [role=alert]').innerText()));
  const hd = await p.locator('[data-lod-rows] thead th').allInnerTexts();
  await p.locator('[data-lod-step="2"]').screenshot({ path: OUT + 'lod_parts.png' });
  check('rows table gets the new column', hd.indexOf('cPE') >= 0, hd);
  check('no page errors', errs.length === 0, errs);
  srv.close(); await b.close();
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
