// Export ใบเบิก By Project: fill Q'TY from the PR, warn about CODEs already issued (Shipment) or already on a ใบเบิก
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 940 } })).newPage(), errs = [], fails = [], dlg = []; p.setDefaultTimeout(8000);
  let yes = true; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { dlg.push(d.message()); yes ? d.accept() : d.dismiss(); });
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(9110);
  await p.goto('http://localhost:9110/'); await p.waitForTimeout(1300);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__ex = [];
    const C = n => '3694PP1024C0060' + n, L = q => [{ loc: 'STORE1', pk: 'L5', qty: q }], row = (n, q, t) => ({ code: C(n), material: 'Card Holder ' + n, store: 'STORE1', pk: '', qty: q, unit: 'Pcs', onhand: q, locs: L(q), known: true, by: 'DS13', ...(t || {}) });
    const pr = (q, st, due) => ({ code: '', q, u: 'Pcs', pr: 'RQN26-04925', po: st === 'pr' ? '' : 'PO26-05142', st, due: due || '', by: 'DS13' });
    const prep = { project: 'PP1024D01', title: 'LCC', status: 'active', kind: 'project', prefix: 'PP1024C', docNo: 'MF253P', date: '24/12/2026', stockTime: '24/12/2026 02:03', last: [], admin: false, share: ['PP1024D02'],
      rows: [row(1, 5)], excluded: [2, 3, 4, 5, 6].map(n => row(n, 0, { why: 'Onhand 0 (STORE1)', known: n !== 6 })),
      prq: { [C(1)]: pr(9, 'done'), [C(2)]: pr(8, 'po', '08/12/2026'), [C(3)]: pr(12, 'done'), [C(4)]: pr(23, 'done'), [C(6)]: pr(3, 'pr') },
      iss: { ok: true, to: '20/12/2026', by: { [C(3)]: { q: 12, last: '12/12/2026', to: 'PP102401 · CONTROL WIRING', doc: 'MF253P/9' }, [C(4)]: { q: 10, last: '13/12/2026', to: 'PP102401 · CONTROL WIRING', doc: '' } } },
      exd: { [C(2)]: { n: 1, q: 8, t: '04/12/2026 08:35:31' } } };
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {};
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { inner.withFailureHandler(f); return w; },
        api(t, fn, a) {
          if (fn === 'getBom') { const pj = { project: 'PP1024D01', title: 'LCC', rev: '', file: 'x', status: 'active', imported: '', closed: '', note: '', needDate: '30/12/2026', needSrc: 'manual', needLabel: '', daysLeft: 6, count: { ok: 1, incoming: 0, late: 0, short: 0 }, total: 1, items: [{ code: '42040008', qty: 1, material: 'MCB', st: 'ok', fromStock: 1, onTime: 0, late: 0, short: 0, known: true, by: '', unit: 'PC' }], ship: null }; setTimeout(() => ok({ projects: [pj], codes: [], cfg: {}, exports: {}, built: '', admin: false }), 20); return; }
          if (fn === 'bomExportPrep') { setTimeout(() => ok(JSON.parse(JSON.stringify(a[2] === 'project' ? prep : { ...prep, kind: 'stock', prq: {}, share: [], exd: {}, excluded: [], rows: [{ ...prep.rows[0], code: '42040008' }], iss: { ok: true, to: '', by: { '42040008': { q: 2, last: '', to: '', doc: '' } } } }))), 20); return; }
          if (fn === 'exportBomForm') { window.__ex.push(a[1]); setTimeout(() => ok({ files: [], closed: false, last: [] }), 20); return; }
          return inner.api(t, fn, a);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  const open = async kind => {
    await p.locator('aside nav button', { hasText: 'Booking BOM' }).first().click(); await p.waitForTimeout(1300);
const x = p.locator('button', { hasText: 'ใบเบิก ' + kind }).or(p.locator('[role=menuitem]', { hasText: kind })); if (!await x.first().isVisible().catch(() => false)) { await p.locator('.zq-bx-ic').first().click(); await p.waitForTimeout(250); }
    await x.first().click(); await p.waitForTimeout(600);
  };
  await open('By Project');
  const dl = p.locator('.zq-bm-md'), tr = n => dl.locator('tbody tr', { hasText: '3694PP1024C0060' + n }).first(), qty = async n => dl.locator('tbody tr').evaluateAll((T, c) => { const t = T.find(x => x.querySelector('code') ? x.querySelector('code').textContent === c : [].some.call(x.querySelectorAll('input'), i => i.value === c)); return t ? t.querySelector('input[inputmode=decimal]').value : null; }, '3694PP1024C0060' + n);
  const fill = dl.locator('button', { hasText: 'เติมจำนวนตาม PR' }).first();
  check('nothing to fill yet: button there but off; shared project number said', await fill.isDisabled() && /PP1024C ใช้ร่วมกับ PP1024D02/.test(await dl.innerText()) && /ข้อมูลถึง 20\/12\/2026/.test(await dl.innerText()));
  await dl.locator('button', { hasText: 'ไม่ได้นำมา 5' }).click(); let t = await dl.innerText();
  check('left-out list: PR quantity and what is issued, before adding', /PR 8 Pcs · ออก PO แล้ว · เข้า 08\/12\/2026/.test(t) && /เบิกแล้ว 12 · 12\/12\/2026/.test(t), t.slice(-900));
  await dl.locator('button', { hasText: 'เพิ่มทั้งหมดลงใบเบิก' }).click(); await dl.locator('button', { hasText: 'ไม่ได้นำมา 5' }).click(); await p.waitForTimeout(200);
  t = await dl.locator('.zq-xp-bar').innerText(); check('bar: 3 rows can be filled, 2 issued of which 1 in full', /เติมจำนวนตาม PR \(3\)/.test(t) && /2 รายการเบิกไปแล้ว \(เบิกครบ 1\)/.test(t), t);
  check('row: PR state, earlier ใบเบิก', /PR 8 Pcs/.test(await tr(2).innerText()) && /เคยออกใบเบิก 8 · 04\/12\/2026/.test(await tr(2).innerText()), await tr(2).innerText());
  await fill.click(); await p.waitForTimeout(200);
  const Qy = []; for (const n of [1, 2, 3, 4, 5, 6]) Qy.push(await qty(n));
  check('filled: onhand row kept 5 · PR 8 · fully issued left empty · 23 − 10 issued = 13 · no PR empty · CODE not in stock 3', Qy.join('|') === '5|8||13||3', Qy);
  t = await dl.innerText(); check('message says what was filled, skipped and has no PR', /เติมจำนวนตาม PR 3 แถว/.test(t) && /ข้ามที่เบิกครบแล้ว 1/.test(t) && /ไม่พบ PR 1/.test(t), t.match(/✓ เติม.*/));
  await p.screenshot({ path: OUT + 'bom_export_pr.png' });
  await dl.locator('button', { hasText: 'เอาที่เบิกครบแล้วออก' }).click(); check('issued in full: taken out with one click', await qty(3) === null && await dl.locator('tbody tr').count() === 5);
  await tr(1).locator('.zq-xp-pr button').click(); check('a row\'s own PR button sets that row', await qty(1) === '9');
  await tr(5).locator('input[inputmode=decimal]').fill('1');
  yes = true; dlg.length = 0; const go = dl.locator('.zq-bm-mf button', { hasText: 'Export ใบเบิก' });
  await p.evaluate(() => { const c = window.confirm; window.confirm = m => /เบิกไปแล้ว/.test(m) && window.__no ? (window.__asked = m, false) : c(m); window.__no = true; }); await go.click(); await p.waitForTimeout(300);
  check('export asks about CODEs issued before; "no" sends nothing', await p.evaluate(() => /3694PP1024C00604 — เบิกแล้ว 10 \(13\/12\/2026\) · ใบนี้ 13/.test(window.__asked || '') && window.__ex.length === 0), await p.evaluate(() => window.__asked));
  await p.evaluate(() => { window.__no = false; }); await go.click(); await p.waitForTimeout(500);
  const ex = await p.evaluate(() => window.__ex[0]); check('"yes" exports the filled quantities', ex && ex.rows.map(r => r.qty).join() === '9,8,13,1,3', ex && ex.rows);
  await p.evaluate(() => { [].find.call(document.querySelectorAll('.zq-bm-md button'), x => /เสร็จสิ้น/.test(x.textContent)).click(); });
  await open('By Stock'); t = await dl.innerText(); check('By Stock: issued before is said too, no PR button', /1 รายการเบิกไปแล้ว/.test(t) && /เบิกแล้ว 2/.test(t) && !/เติมจำนวนตาม PR/.test(t), t.slice(0, 500));
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
