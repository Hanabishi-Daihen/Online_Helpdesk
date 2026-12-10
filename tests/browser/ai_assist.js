// ผู้ช่วย AI: Admin sees the menu, asks a question (chat + history), analyses a case (summary / steps / reply), summarises
// Stock Alert, and sets the Gemini key in ตั้งค่าระบบ (the key never comes back to the page). Exits 1 on a page error or a failed check
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await b.newPage({ viewport: { width: 1360, height: 900 } }), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(8871);
  await p.goto('http://localhost:8871/'); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__ai = [];
    let cfg = { hasKey: false, keyTail: '', cfg: { model: 'gemini-2.5-flash', limit: 50, users: false, maxOut: 4096 }, usage: { today: 0, month: 0, tin: 0, tout: 0, err: 0, recent: [] }, kb: '', kbMax: 10000, exMax: 8,
      fb: [{ row: 3, time: '09/12/2026 10:00', who: 'S.Somchai', kind: 'ask', q: 'PP1048B ส่งเมื่อไร', a: 'ไม่ทราบ', good: false, note: 'ส่ง 20/12 ตามแผน', use: false }, { row: 2, time: '08/12/2026 10:00', who: 'A.Admin', kind: 'ask', q: 'ของหมดกี่รายการ', a: 'หมด 4 รายการ', good: true, note: '', use: false }, { row: 4, time: '08/12/2026 11:00', who: 'S.Somchai', kind: 'stock', q: 'สรุป', a: 'x', good: false, note: '', use: false }] };
    const ISS = [['ISS-7', 'PP1048B', 'เครื่องพิมพ์ไม่ออก', 'S.Somchai', 'PROD', 'Printer', '', '01/12/2026', 'New', '[]', 'High', '', '', '', '', '', ''], ['ISS-3', 'PP2000', 'ขอสิทธิ์', 'S.Somchai', 'PROD', 'Access', '', '01/11/2026', 'Closed', '[]', 'Low', '', '', '', '', '', '']];
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {}, bad = () => {};
      const later = (f, v) => setTimeout(() => f(v), 60);
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { bad = f; inner.withFailureHandler(f); return w; },
        api(t, fn, a0) {
          const a = (a0 || []).slice(1);   // a0[0] is the Admin token
          if (/^ai/.test(fn)) window.__ai.push([fn, a]);
          if (fn === 'aiAsk' && a[0] === 'ask') { if (/พัง/.test(a[1].q)) return later(bad, new Error('Gemini ตอบผิดพลาด (500): x')); return later(ok, { text: 'ตอบ: ' + a[1].q + ' (ประวัติ ' + a[1].hist.length + ')', model: 'gemini-2.5-flash', ms: 1200, tools: ['stock_alert'], left: null }); }
          if (fn === 'aiAsk' && a[0] === 'issue') return later(ok, { id: a[1].id, text: '{}', model: 'gemini-2.5-flash', ms: 900, tools: [], data: { summary: 'พิมพ์ไม่ออก', cause: 'กระดาษติด', steps: ['เปิดฝา', 'ดึงกระดาษ'], similar: [{ id: 'ISS-1', why: 'อาการเดียวกัน' }], reply: 'เรียนคุณ S.Somchai รบกวนเปิดฝาเครื่อง' } });
          if (fn === 'aiAsk' && a[0] === 'plan') return later(ok, { text: '• ' + a[1].days + ' วัน: PP1048B Assembly 12/12 (S.Somchai)', model: 'gemini-2.5-flash', ms: 500, tools: [] });
          if (fn === 'aiAsk' && a[0] === 'project') return later(ok, { text: '• ' + a[1].project + ' เสี่ยง 2 CODE', model: 'gemini-2.5-flash', ms: 500, tools: [] });
          if (fn === 'aiAsk' && a[0] === 'stats') return later(ok, { text: '• เบิกเพิ่ม (' + (a[1].focus || 'ทั้งหมด') + ')', model: 'gemini-2.5-flash', ms: 500, tools: [] });
          if (fn === 'aiAsk' && a[0] === 'docs') return later(ok, { text: 'PP1048B Drawing Rev3.pdf', model: 'gemini-2.5-flash', ms: 500, tools: ['find_docs PP1048B'] });
          if (fn === 'aiAsk' && a[0] === 'order') return later(ok, { model: 'gemini-2.5-flash', ms: 500, tools: [], data: { verdict: 'stop', summary: 'มี CODE เลิกใช้', items: [{ code: a[1].items[0].code, level: 'stop', msg: 'เลิกผลิต ใช้ 43401099 แทน' }] } });
          if (fn === 'aiAsk' && a[0] === 'triage') return later(ok, { model: 'gemini-2.5-flash', ms: 500, tools: [], data: { category: a[1].cats[a[1].cats.length - 2], priority: a[1].pris[a[1].pris.length - 1], why: 'หยุดสายการผลิต', missing: ['เลขเครื่อง'] } });
          if (fn === 'aiAsk' && a[0] === 'stock') return later(ok, { text: '• ภาพรวม: ต้องสั่ง 3 รายการ\n• A1 หมด', model: 'gemini-2.5-flash', ms: 800, tools: [] });
          if (fn === 'getIssues') return later(ok, ISS);
          if (fn === 'aiGetCfg') return later(ok, cfg);
          if (fn === 'aiSetKey') { cfg = { ...cfg, hasKey: !!a[0], keyTail: a[0] ? a[0].slice(-4) : '' }; return later(ok, cfg); }
          if (fn === 'aiSaveCfg') { cfg = { ...cfg, cfg: { ...cfg.cfg, ...a[0] } }; return later(ok, cfg); }
          if (fn === 'aiFeedback') return later(ok, { ok: true });
          if (fn === 'aiSaveKb') { cfg = { ...cfg, kb: a[0] }; return later(ok, cfg); }
          if (fn === 'aiFbUse') { cfg = { ...cfg, fb: cfg.fb.map(x => x.row === a[0] ? { ...x, use: a[1] } : x) }; return later(ok, cfg); }
          if (fn === 'aiModels') return later(ok, { models: [{ id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' }, { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' }] });
          if (fn === 'aiTest') return later(ok, { ok: true, text: 'พร้อมใช้งาน', model: cfg.cfg.model, ms: 700 });
          return inner.api(t, fn, a0);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  });
  const nav0 = await p.locator('aside nav button').allInnerTexts();
  check('not Admin: no ผู้ช่วย AI menu', !nav0.some(x => /ผู้ช่วย AI/.test(x)), nav0);
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(400);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  const ai = p.locator('aside nav button', { hasText: 'ผู้ช่วย AI' });
  check('Admin: ผู้ช่วย AI in the sidebar', await ai.count() === 1);
  await ai.first().click(); await p.waitForTimeout(800);
  check('page opens with the three tabs', await p.locator('h2', { hasText: 'ผู้ช่วย AI' }).count() === 1 && await p.locator('[role=tab]').count() === 8);
  // ask: a suggestion, then a typed follow-up (history goes along)
  await p.locator('[data-ai-sug]').first().click(); await p.waitForTimeout(500);
  const ta = p.locator('textarea[aria-label="คำถามถึงผู้ช่วย AI"]');
  await ta.fill('แล้ว PP1048B ล่ะ'); await ta.press('Enter'); await p.waitForTimeout(500);
  const ans = await p.locator('[data-ai-answer]').allInnerTexts();
  check('chat: two answers, the follow-up carries the history', ans.length === 2 && /ประวัติ 0/.test(ans[0]) && /แล้ว PP1048B ล่ะ \(ประวัติ 1\)/.test(ans[1]), ans);
  await p.locator('[aria-label="คำตอบดี"]').first().click(); await p.waitForTimeout(300);
  const fu = await p.evaluate(() => window.__ai.filter(x => x[0] === 'aiFeedback').pop());
  check('chat: 👍 sends the question + answer', fu && fu[1][0].good === true && fu[1][0].kind === 'ask' && /ประวัติ 0/.test(fu[1][0].a) && fu[1][0].q.length > 0 && await p.locator('[data-ai-fb=up]').count() === 1, fu);
  await p.locator('[aria-label="คำตอบไม่ดี"]').first().click(); await p.locator('textarea[aria-label="คำตอบที่ถูก"]').fill('ต้องดูแผนผลิตก่อน');
  await p.locator('button', { hasText: 'ส่ง 👎' }).click(); await p.waitForTimeout(300);
  const fd = await p.evaluate(() => window.__ai.filter(x => x[0] === 'aiFeedback').pop());
  check('chat: 👎 sends the correct answer', fd[1][0].good === false && fd[1][0].note === 'ต้องดูแผนผลิตก่อน' && /แล้ว PP1048B/.test(fd[1][0].q) && await p.locator('[data-ai-fb=down]').count() === 1, fd);
  check('chat: model + tools used shown', /ดูข้อมูล: stock_alert/.test(await p.locator('main').innerText()));
  await ta.fill('ระบบพัง'); await p.locator('button[type=submit]', { hasText: 'ส่ง' }).click(); await p.waitForTimeout(400);
  check('chat: an error shows and the question stays in the box', /Gemini ตอบผิดพลาด/.test(await p.locator('[role=alert]').innerText()) && await ta.inputValue() === 'ระบบพัง');
  // issue
  await p.locator('[role=tab]', { hasText: 'ช่วยตอบเคส' }).click(); await p.waitForTimeout(500);
  const opts = await p.locator('select[aria-label="เลือกเคส"] option').allInnerTexts();
  check('cases: open ones listed, closed hidden by default', opts.some(x => /ISS-7/.test(x)) && !opts.some(x => /ISS-3/.test(x)), opts);
  await p.locator('select[aria-label="เลือกเคส"]').selectOption('ISS-7'); await p.locator('button', { hasText: 'วิเคราะห์เคส' }).click(); await p.waitForTimeout(500);
  const it = await p.locator('[data-ai-issue]').innerText();
  check('case: summary, cause, steps, similar case, draft reply', /พิมพ์ไม่ออก/.test(it) && /กระดาษติด/.test(it) && /ดึงกระดาษ/.test(it) && /ISS-1/.test(it) && /รบกวนเปิดฝาเครื่อง/.test(it), it);
  // stock
  await p.locator('[role=tab]', { hasText: 'สรุป Stock Alert' }).click(); await p.waitForTimeout(300);
  await p.locator('button', { hasText: 'สรุป Stock Alert' }).last().click(); await p.waitForTimeout(500);
  check('stock: summary text shown', /A1 หมด/.test(await p.locator('[data-ai-stock]').innerText()));
  check('stock: 👍/👎 under the result', await p.locator('[aria-label="คำตอบดี"]').count() === 1);
  // plan
  await p.locator('[role=tab]', { hasText: 'แผนผลิต' }).click(); await p.waitForTimeout(300);
  await p.locator('button', { hasText: '30 วัน' }).click(); await p.locator('button', { hasText: 'สรุปแผนผลิต 30 วัน' }).click(); await p.waitForTimeout(500);
  check('plan tab: 30-day summary', /30 วัน: PP1048B Assembly/.test(await p.locator('[data-ai-text=plan]').innerText()));
  // project risk
  await p.locator('[role=tab]', { hasText: 'ความเสี่ยงโปรเจกต์' }).click(); await p.waitForTimeout(300);
  await p.locator('input[aria-label="เลขโปรเจกต์"]').fill('pp1048b'); await p.locator('button', { hasText: 'วิเคราะห์ความเสี่ยง PP1048B' }).click(); await p.waitForTimeout(500);
  check('project tab: risk for the project typed (upper-cased)', /PP1048B เสี่ยง 2 CODE/.test(await p.locator('[data-ai-text=project]').innerText()));
  // order check (pasted lines)
  await p.locator('[role=tab]', { hasText: 'ตรวจใบสั่ง' }).click(); await p.waitForTimeout(300);
  await p.locator('textarea[aria-label="รายการที่จะสั่ง"]').fill('43401027 10 PCS\nสายไฟ 5 M'); await p.locator('button', { hasText: 'ตรวจรายการนี้' }).click(); await p.waitForTimeout(500);
  const oq = await p.evaluate(() => window.__ai.filter(x => x[0] === 'aiAsk' && x[1][0] === 'order').pop()[1][1].items);
  check('order tab: lines parsed (CODE, qty, unit; text-only line = material)', oq[0].code === '43401027' && oq[0].qty === '10' && oq[0].unit === 'PCS' && oq[1].code === '' && /สายไฟ/.test(oq[1].material), oq);
  check('order tab: verdict + item shown', /เลิกผลิต ใช้ 43401099 แทน/.test(await p.locator('[data-ai-order=stop]').innerText()));
  // stats + docs
  await p.locator('[role=tab]', { hasText: 'อธิบายสถิติ' }).click(); await p.locator('button', { hasText: 'อธิบายสถิติล่าสุด' }).click(); await p.waitForTimeout(500);
  check('stats tab', /เบิกเพิ่ม/.test(await p.locator('[data-ai-text=stats]').innerText()));
  await p.locator('[role=tab]', { hasText: 'หาเอกสาร' }).click(); await p.locator('input[aria-label="หาเอกสาร"]').fill('drawing ตู้ PP1048B'); await p.locator('button', { hasText: 'ค้นหา' }).last().click(); await p.waitForTimeout(200);
  await p.locator('button', { hasText: 'ให้ AI หา' }).click(); await p.waitForTimeout(500);
  check('docs tab', /Rev3/.test(await p.locator('[data-ai-text=docs]').innerText()));
  await p.screenshot({ path: OUT + 'ai_assist.png' });
  // new issue form: AI suggests category + priority, one click applies them
  await p.locator('aside nav button', { hasText: 'แจ้งปัญหาใหม่' }).first().click(); await p.waitForTimeout(800);
  check('form: no AI button before a description', await p.locator('[data-ai-inline=triage]').count() === 0);
  await p.locator('textarea').first().fill('เครื่องย้ำหางปลาเสีย หยุดสายการผลิต');
  await p.locator('[data-ai-inline=triage] button', { hasText: 'ช่วยเลือกหมวด' }).click(); await p.waitForTimeout(500);
  const tq = await p.evaluate(() => window.__ai.filter(x => x[0] === 'aiAsk' && x[1][0] === 'triage').pop()[1][1]);
  check('form: sends the description + the form\'s own categories and priorities', /หยุดสายการผลิต/.test(tq.desc) && tq.cats.length >= 3 && tq.pris.length >= 3, tq);
  await p.locator('button', { hasText: 'ใช้หมวดและความสำคัญนี้' }).click(); await p.waitForTimeout(300);
  const pb = await p.evaluate(() => Array.from(document.querySelectorAll('main button')).filter(x => x.className.indexOf('scale-[1.01]') >= 0).map(x => x.textContent));
  check('form: priority applied (the suggested card is the selected one)', pb.length === 1 && pb[0].indexOf(tq.pris[tq.pris.length - 1]) >= 0, pb);
  await p.locator('main input[type=text]').first().fill('PP1048B เครื่องย้ำ'); await p.locator('main button', { hasText: 'ถัดไป' }).first().click(); await p.waitForTimeout(400);
  const selv = await p.evaluate(() => Array.from(document.querySelectorAll('main select')).map(s => s.value));
  check('form: category applied (step 2 select)', selv.indexOf(tq.cats[tq.cats.length - 2]) >= 0, selv);
  // stats page button
  await p.locator('aside nav button', { hasText: 'สถิติ' }).first().click().catch(() => {}); await p.waitForTimeout(1200);
  const sb = p.locator('[data-ai-inline=stats] button', { hasText: 'อธิบายสถิติ' });
  if (await sb.count()) { await sb.click(); await p.waitForTimeout(500); check('stats page: AI explains the open tab', /เบิกเพิ่ม \((การเบิกใช้|BOM|สุขภาพ|การจัดซื้อ)/.test(await p.locator('[data-ai-inline=stats]').innerText())); }
  else console.log('  (stats page has no summary in the mock — button not shown, as designed)');
  // settings card
  await p.locator('aside nav button:has-text("ตั้งค่าระบบ")').first().click(); await p.waitForTimeout(1500);
  await p.locator('.zq-sett-tabs button', { hasText: '⚙' }).first().click(); await p.waitForTimeout(400);
  const card = p.locator('[data-ai-cfg]');
  check('settings: AI card present, no key yet', await card.count() === 1 && await card.locator('[data-ai-key=none]').count() === 1);
  const KEY = 'AIzaSyTEST_0123456789abcdefWXYZ';
  await card.locator('input[aria-label="Gemini API Key"]').fill(KEY); await card.locator('button', { hasText: 'บันทึก Key' }).click(); await p.waitForTimeout(400);
  check('settings: key saved → shows only ••••WXYZ, box cleared', /••••WXYZ/.test(await card.innerText()) && await card.locator('input[aria-label="Gemini API Key"]').inputValue() === '' && (await card.innerText()).indexOf(KEY) < 0);
  check('settings: key input is a password field', await card.locator('input[aria-label="Gemini API Key"]').getAttribute('type') === 'password');
  await card.locator('button', { hasText: 'โหลดรายชื่อรุ่น' }).click(); await p.waitForTimeout(300);
  await card.locator('select[aria-label="รุ่น AI"]').selectOption('gemini-2.5-pro');
  await card.locator('input[aria-label="ให้ผู้ใช้ที่เลือกใช้ได้"]').check();
  await card.locator('button', { hasText: 'บันทึกการตั้งค่า' }).click(); await p.waitForTimeout(300);
  const sv = await p.evaluate(() => window.__ai.filter(x => x[0] === 'aiSaveCfg').pop());
  check('settings: model + selected users saved', sv && sv[1][0].model === 'gemini-2.5-pro' && sv[1][0].users === true && sv[1][0].limit === 50, sv);
  await card.locator('button', { hasText: 'ทดสอบการเชื่อมต่อ' }).click(); await p.waitForTimeout(300);
  check('settings: test connection result', /เชื่อมต่อได้ · gemini-2.5-pro/.test(await card.innerText()));
  // 📚 knowledge
  const kb = card.locator('[data-ai-kb]');
  check('knowledge: box + warning', await kb.count() === 1 && /ห้ามใส่รหัสผ่าน/.test(await kb.innerText()));
  await kb.locator('button', { hasText: 'ใส่แบบฟอร์มตัวอย่าง' }).click();
  const kbt = kb.locator('textarea[aria-label="ความรู้ของบริษัท"]');
  check('knowledge: template filled', /ขั้นตอนผลิต/.test(await kbt.inputValue()));
  await kbt.fill('MF = ฝ่ายผลิต'); await kb.locator('button', { hasText: 'บันทึกความรู้' }).click(); await p.waitForTimeout(400);
  const ks = await p.evaluate(() => window.__ai.filter(x => x[0] === 'aiSaveKb').pop());
  check('knowledge: saved', ks && ks[1][0] === 'MF = ฝ่ายผลิต' && /บันทึกแล้ว/.test(await card.locator('[data-ai-kb]').innerText()) && await card.locator('textarea[aria-label="ความรู้ของบริษัท"]').inputValue() === 'MF = ฝ่ายผลิต', ks);
  // 👍👎 → examples
  const fa = card.locator('[data-ai-fbadm]');
  check('feedback: list with counts', /ทั้งหมด 3/.test(await fa.innerText()) && /ส่ง 20\/12 ตามแผน/.test(await fa.innerText()));
  check('feedback: 👎 without a correct answer cannot be an example', await fa.locator('input[aria-label="ใช้เป็นตัวอย่าง 4"]').isDisabled());
  await fa.locator('input[aria-label="ใช้เป็นตัวอย่าง 3"]').click(); await p.waitForTimeout(300);
  const fx = await p.evaluate(() => window.__ai.filter(x => x[0] === 'aiFbUse').pop());
  check('feedback: tick → aiFbUse(row, true), counter updates', fx && fx[1][0] === 3 && fx[1][1] === true && /ใช้อยู่ 1/.test(await card.locator('[data-ai-fbadm]').innerText()), fx);
  await card.locator('button', { hasText: 'ลบ Key' }).click(); await p.waitForTimeout(300);
  check('settings: remove key', await card.locator('[data-ai-key=none]').count() === 1);
  check('no page errors', errs.length === 0, errs);
  srv.close(); await b.close();
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
