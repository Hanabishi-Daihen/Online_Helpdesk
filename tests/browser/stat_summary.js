// สถิติและต้นทุน: four tabs from one summary; a user sees no money, Admin sees cost columns and can rebuild
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
const M = Array.from({ length: 24 }, (_, i) => { const d = new Date(2024, 11 + i, 1); return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2); });
const S = { v: 2, built: '25/11/2026 03:20:00', notes: [], months: M, scope: { by: 'DS13', dept: 'CONTROL WIRING' }, $mineCost12: 12800, mine12: 2,
  depts: [{ name: 'CONTROL WIRING', $m: M.map((m, i) => 100000 + i * 5000), n: M.map((m, i) => 40 + i), $tot: 3780000 }, { name: 'TANKING', $m: M.map(() => 2000), n: M.map(() => 3), $tot: 48000 }],
  $topCost: [{ code: '42046001', desc: 'MCB C6', unit: 'PC', q: 100, r: 2, $c: 9800, $cr: 200, rp: 2, depts: 1, mine: true }, { code: '4556PP1048C00201', desc: 'ANNUNCIATOR', unit: 'EA', q: 1, r: 0, $c: 3000, $cr: 0, rp: 0, depts: 1, pc: true }], topQty: [{ code: '46700402', desc: 'TERMINAL UK6N', unit: 'PC', q: 300, r: 0, $c: 6000, $cr: 0, rp: 0, depts: 1 }, { code: '4556PP1048C00201', desc: 'ANNUNCIATOR', unit: 'EA', q: 1, r: 0, $c: 3000, $cr: 0, rp: 0, depts: 1, pc: true }],
  returns: [{ code: '42046001', desc: 'MCB C6', unit: 'PC', q: 100, r: 2, $c: 9800, $cr: 200, rp: 2, depts: 1 }], $costAll12: 16300, $share20: 100, codes12: 3,
  $projects: [{ project: 'PP1048B02', cat: '1048P2', title: 'Local Control Cabinet (LCC)', type: 'LCC', n: 5, $c: 16400, $cr: 200, last: '09/10/2026' }], $types: [{ type: 'LCC', n: 1, $avg: 16400, $min: 16400, $max: 16400 }],
  bom: { projects: [{ project: 'PP1048B02', title: 'LCC', status: 'closed', imported: '25/07/2026', n: 3, issued: 2, notIssued: 1, under: 0, extra: 1, extraCodes: ['47280030'], pc: 1, pcCodes: ['4556PP1048C00201'], acc: 60 }], avg: 60, over: [{ code: '46700402', desc: 'TERMINAL UK6N', n: 3, pct: 40 }] },
  stock: { $value: 120600, buckets: [{ name: 'ไม่เกิน 1 ปี', n: 2, $v: 100300 }, { name: '1–2 ปี', n: 0, $v: 0 }, { name: '2–3 ปี', n: 0, $v: 0 }, { name: 'เกิน 3 ปี', n: 1, $v: 20000 }, { name: 'ไม่เคยเบิก', n: 1, $v: 300 }, { name: 'ไม่เคยเบิก · มี PR/PO ใน 5 ปี (รอใช้งาน)', n: 1, $v: 500, wait: true }], items: 4, pcN: 1, $pcV: 10000 },
  $dead: [{ code: '99990001', desc: 'OLD RELAY', unit: 'PC', on: 40, $v: 20000, last: '05/07/2023', idle: 1240, act: false }], dead: [{ code: '99990002', desc: 'NEVER USED', unit: 'PC', on: 10, last: '', idle: null, act: true }],
  waiting: [{ code: '77770001', desc: 'NEW SPARE', unit: 'PC', on: 5, $v: 500, pr: '10/03/2025' }],
  groups: [{ g: '4670', n: 1, q: 300, $v: 100000, $use: 6000, turn: 0.06 }], low: [{ code: '42046001', desc: 'MCB C6', unit: 'PC', on: 3, use12: 98, cover: 11, lt: 45, $v: 300 }],
  over: [{ code: '46700402', desc: 'TERMINAL UK6N', unit: 'PC', on: 5000, use12: 300, cover: 6083, lt: 30, $v: 100000 }],
  po: { real: { start: '05/11/2026', n: 3, open: 4, minN: 2, used: 1, all: { n: 3, med: 17, p80: 20, onTime: 33, lateMed: 6 }, codes: [{ code: '42040008', desc: 'MCB', n: 2, med: 17, p80: 20, onTime: 0, last: '21/11/2026', used: true }], vendors: [{ vendor: 'ABC Co.', n: 3, med: 17, p80: 20, onTime: 33, lateMed: 6 }], late: [] }, open: 2, staleN: 1, stale: [{ code: '42046001', name: 'MCB OLD', pr: 'PR7', po: 'PO7', status: 'On P/O', req: '05/11/2022', due: '05/01/2023', years: 3.9, days: 1420, qty: 2, unit: 'PC', by: 'DS13' }], ages: [['≤ 30 วัน', 0], ['31–60 วัน', 0], ['61–90 วัน', 1], ['เกิน 90 วัน', 1]], prpo: 6, podue: 55, def: 30, lateN: 2, late: [{ code: '4203PP0600C00901', name: 'MCCB BW250JAG', pr: 'rqn18-00895', po: 'DE-PO0200/18', status: 'On P/O', due: '01/06/2018', days: 3100, qty: 2, unit: 'Pc', by: 'DS13' }, { code: '42046001', name: 'MCB', pr: 'PR1', po: 'PO1', status: 'Open', due: '01/10/2026', days: 55, qty: 5, unit: 'PC', by: 'DS13' }], diff: [{ code: '42046001', desc: 'MCB C6', n: 2, pend: 80, prpo: 6, podue: 70, rt: 45 }] },
  minmax: [{ code: '42046001', desc: 'MCB C6', unit: 'PC', use12: 98, lt: 45, ltSrc: 'rt', min: 19, max: 44, curMin: 1, curMax: 2, on: 3, $c: 9800 }], secs: 4 };
S.$cost = { months: Array.from({ length: 24 }, (_, i) => [String(2025 + Math.floor(i / 12)) + String(i % 12 + 1).padStart(2, '0'), i * 1000, 1]), t12: 120000, n12: 40, thisMonth: 9000, avg: 10000,
  grp: [{ k: '4204', v: 80000, n: 20 }], proj: [{ k: 'Stock', v: 100000, n: 30 }, { k: 'PP1034', v: 20000, n: 10 }], ven: [], who: [{ k: 'DS13', v: 120000, n: 40 }],
  alerts: [{ code: '42046001', desc: 'MCB', po: 'PO26-0100', date: '01/11/2026', qty: 5, unit: 1000, ref: 500, src: 'po', n: 3, pct: 100, v: 5000, extra: 2500, ven: '' }], alertN: 1, lines: 60, logLines: 60, start: '05/11/2026', up: 0.3, min: 50 };
const pub = JSON.parse(JSON.stringify(S, (k, v) => k && k[0] === '$' ? undefined : v));
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } }), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'doc.html')); }).listen(8851);
  await p.goto('http://localhost:8851/'); await p.waitForTimeout(1500);
  await p.evaluate(([S, pub]) => {
    const G = window.google.script, d = Object.getOwnPropertyDescriptor(G, 'run'); window.__rb = 0;
    Object.defineProperty(G, 'run', { configurable: true, get() {
      const inner = d.get.call(G); let ok = () => {};
      const w = { withSuccessHandler(f) { ok = f; inner.withSuccessHandler(f); return w; }, withFailureHandler(f) { inner.withFailureHandler(f); return w; },
        api(t, fn, a) {
          if (fn === 'getStatSummary') { setTimeout(() => ok(window.__adm ? { ...S, admin: true } : { ...pub, admin: false }), 20); return; }
          if (fn === 'statRebuild') { window.__rb++; setTimeout(() => ok({ ...S, admin: true, built: '25/11/2026 09:00:00' }), 30); return; }
          if (fn === 'getCodeGroups') { setTimeout(() => ok({ '4670': 'Terminal block' }), 10); return; }
          return inner.api(t, fn, a);
        } };
      return new Proxy(w, { get: (o, k) => k in o ? o[k] : inner[k] });
    } });
  }, [S, pub]);
  const open = async () => { await p.locator('aside nav button:has-text("สถิติและต้นทุน")').first().click(); await p.waitForTimeout(1200); };
  const tab = async t => { await p.locator('.zq-sx-tabs button', { hasText: t }).click(); await p.waitForTimeout(300); return p.locator('.zq-sx').innerText(); };
  await open();
  let t = await tab('การเบิกใช้');
  check('user: menu item and page; no ฿ anywhere, no rebuild button', /สถิติและต้นทุน/.test(t) && !/฿/.test(t) && await p.locator('button:has-text("คำนวณใหม่")').count() === 0, t.slice(0, 300));
  check('user: monthly chart of lines per month (24 bars), top CODE by quantity', (await p.locator('.zq-sx-bar').count()) === 24 && /Top CODE ตามจำนวนที่ MF เบิก/.test(t) && /46700402/.test(t), t.slice(0, 800));
  check('scope shown: orderer DS13, MF → CONTROL WIRING, By Project CODEs; who ordered each CODE', /ผู้สั่ง DS13/.test(t) && /MF เบิกเข้า CONTROL WIRING/.test(t) && /CODE By Project/.test(t) && /By Project/.test(await p.locator('.zq-sx-t').first().innerText()) && /หน่วยอื่นสั่ง/.test(t), t.slice(0, 600));
  t = await tab('สุขภาพสต็อก');
  check('user stock: counts by idle time, idle list by days, no value', /จำนวน CODE ของ DS13 ตามเวลาที่ไม่เคลื่อนไหว/.test(t) && /99990002/.test(t) && !/99990001/.test(t) && !/฿/.test(t), t.slice(0, 600));
  for (const x of ['BOM เทียบของจริง', 'การจัดซื้อ']) { t = await tab(x); check('user ' + x + ': no money', !/฿/.test(t)); }
  check('user: no ค่าใช้จ่าย tab', await p.locator('.zq-sx-tabs button', { hasText: 'ค่าใช้จ่าย' }).count() === 0);
  // Admin
  await p.evaluate(() => { window.__adm = true; });
  await p.locator('button', { hasText: /Admin|ปลดล็อค/ }).first().click(); await p.waitForTimeout(500);
  const u = p.locator('input[autocomplete=username]'); if (await u.count()) await u.fill('a.admin');
  const pw = p.locator('input[type=password]'); await pw.first().fill('control'); await pw.first().press('Enter'); await p.waitForTimeout(1500);
  await open();
  t = await tab('การเบิกใช้');
  check('Admin usage: 12-month MF cost, the DS13 / By Project share, top-20 share, cost per CODE, project and type tables', /฿16,300/.test(t) && /฿12,800/.test(t) && /79% ของยอดเบิก MF/.test(t) && /100%/.test(t) && /฿9,800/.test(t) && /ต้นทุนเฉลี่ยตามชนิดงาน/.test(t) && /PP1048B02/.test(t), t.slice(0, 900));
  await p.locator('.zq-sx-bar').last().hover(); await p.waitForTimeout(200);
  check('chart: hovering a bar shows the month and value', /฿215,000/.test(await p.locator('.zq-sx-bar').last().innerText()), await p.locator('.zq-sx-bar').last().innerText());
  await p.locator('select[aria-label="แผนก"]').selectOption('TANKING'); await p.waitForTimeout(200);
  check('chart: department switch', /฿2,000/.test(await p.locator('.zq-sx-bar').last().innerText()));
  t = await tab('BOM เทียบของจริง');
  check('BOM tab: accuracy, issued / CODE Project / not issued / outside BOM, CODEs used over BOM', /60%/.test(t) && /CODE Project/.test(t) && /\+1/.test(t) && /PP1048B02/.test(t) && /CODE ที่มักเบิกเกิน BOM/.test(t) && /\+40%/.test(t), t.slice(0, 700));
  t = await tab('สุขภาพสต็อก');
  check('Admin stock: value, idle list by value, cover and turnover', /฿120,600/.test(t) && /ไม่เคยเบิก · รอใช้งาน/.test(t) && /ไม่เคยเบิก แต่มี PR\/PO ภายใน 5 ปี/.test(t) && /77770001/.test(t) && /PR\/PO ล่าสุด/.test(t) && /ของ By Project ค้างในสต็อก/.test(t) && /฿10,000/.test(t) && /99990001/.test(t) && /11 วัน/.test(t) && /16.7 ปี/.test(t) && /0.06×/.test(t) && /Terminal block/.test(t), t.slice(0, 900));
  t = await tab('ค่าใช้จ่าย');
  check('Admin ค่าใช้จ่าย: 12-month total, monthly bars, by group / project, price alert with what was paid extra', /฿120,000/.test(t) && /ยอดสั่งซื้อรายเดือน/.test(t) && /4204/.test(t) && /PP1034/.test(t) && /ราคาต่อหน่วยสูงผิดปกติ/.test(t) && /PO26-0100/.test(t) && /\+100%/.test(t) && /฿2,500/.test(t) && /ยังไม่มีคอลัมน์ผู้ขาย/.test(t), t.slice(0, 1500));
  await p.locator('.zq-sx').screenshot({ path: OUT + 'stat_cost.png' });
  t = await tab('การจัดซื้อ');
  check('purchasing: open lines, late list, lead time vs StockRT, suggested Min / Max', /PR1 \/ PO1/.test(t) && /เลยกำหนดเกิน 3 ปี/.test(t) && /เลยกำหนดส่งเกิน 3 ปี — น่าจะลืมปิด/.test(t) && /PR7 \/ PO7/.test(t) && /55 วัน/.test(t) && /คำนวณด้วยเกณฑ์เดิม/.test(t) && /80 วัน/.test(t) && /19 \/ 44/.test(t) && /1 \/ 2/.test(t), t.slice(0, 900));
  const ltT = await p.locator('section[aria-label="Lead time จริง"]').innerText().catch(() => '');
  check('purchasing: Lead time จริง — since when, median / 80% / on time, per CODE (✓ used), supplier score', /ตั้งแต่ 05\/11\/2026/.test(ltT) && /17 วัน/.test(ltT) && /80% เข้าภายใน 20 วัน/.test(ltT) && /33%/.test(ltT) && /42040008/.test(ltT) && /✓/.test(ltT) && /คะแนนผู้ขาย/.test(ltT) && /ABC Co\./.test(ltT), ltT);
  const lateT = await p.locator('section.zq-sx-card', { hasText: 'เลยกำหนดส่งแล้ว' }).innerText(), staleT = await p.locator('section.zq-sx-card', { hasText: 'น่าจะลืมปิด' }).innerText();
  check('a summary built before the rule: the 2018 line (3100 days past due) moves to "น่าจะลืมปิด", out of the late table and count', !/rqn18-00895/.test(lateT) && /rqn18-00895/.test(staleT) && /8\.5 ปี/.test(staleT) && /เลยกำหนดเกิน 3 ปี/.test(t), [lateT.slice(0, 300), staleT.slice(0, 400)]);
  await p.screenshot({ path: OUT + 'stat_summary.png' });
  await p.locator('button:has-text("คำนวณใหม่")').click(); await p.waitForTimeout(600);
  check('Admin: ↻ คำนวณใหม่ rebuilds and shows the new time', (await p.evaluate(() => window.__rb)) === 1 && /09:00:00/.test(await p.locator('.zq-sx').innerText()));
  check('no page errors', errs.length === 0, errs);
  srv.close(); await b.close(); process.exit(fails.length || errs.length ? 1 : 0);
})();
