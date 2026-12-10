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
    let cfg = { hasKey: false, keyTail: '', cfg: { model: 'gemini-2.5-flash', limit: 50, users: false, maxOut: 4096 }, usage: { today: 0, month: 0, tin: 0, tout: 0, err: 0, recent: [] } };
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
          if (fn === 'aiAsk' && a[0] === 'stock') return later(ok, { text: '• ภาพรวม: ต้องสั่ง 3 รายการ\n• A1 หมด', model: 'gemini-2.5-flash', ms: 800, tools: [] });
          if (fn === 'getIssues') return later(ok, ISS);
          if (fn === 'aiGetCfg') return later(ok, cfg);
          if (fn === 'aiSetKey') { cfg = { ...cfg, hasKey: !!a[0], keyTail: a[0] ? a[0].slice(-4) : '' }; return later(ok, cfg); }
          if (fn === 'aiSaveCfg') { cfg = { ...cfg, cfg: { ...cfg.cfg, ...a[0] } }; return later(ok, cfg); }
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
  check('page opens with the three tabs', await p.locator('h2', { hasText: 'ผู้ช่วย AI' }).count() === 1 && await p.locator('[role=tab]').count() === 3);
  // ask: a suggestion, then a typed follow-up (history goes along)
  await p.locator('[data-ai-sug]').first().click(); await p.waitForTimeout(500);
  const ta = p.locator('textarea[aria-label="คำถามถึงผู้ช่วย AI"]');
  await ta.fill('แล้ว PP1048B ล่ะ'); await ta.press('Enter'); await p.waitForTimeout(500);
  const ans = await p.locator('[data-ai-answer]').allInnerTexts();
  check('chat: two answers, the follow-up carries the history', ans.length === 2 && /ประวัติ 0/.test(ans[0]) && /แล้ว PP1048B ล่ะ \(ประวัติ 1\)/.test(ans[1]), ans);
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
  await p.screenshot({ path: OUT + 'ai_assist.png' });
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
  await card.locator('button', { hasText: 'ลบ Key' }).click(); await p.waitForTimeout(300);
  check('settings: remove key', await card.locator('[data-ai-key=none]').count() === 1);
  check('no page errors', errs.length === 0, errs);
  srv.close(); await b.close();
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
