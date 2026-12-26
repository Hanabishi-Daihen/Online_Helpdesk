// sign-in page "เปิดไฟโรงงาน": the form is there at once; pictures from authArt (cached in the browser) or the drawn lines;
// signing in switches the plant's lights on zone by zone; held calls; register / forgot; remembered session;
// role from the account; phone; reduced motion; no outside library
// prints what it sees; exits 1 when the page throws an error or a check fails
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
const outside = [];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort()); ctx.on('request', r => { if (/three|cdnjs|jsdelivr/.test(r.url())) outside.push(r.url()); });
  const p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'auth.html')); }).listen(8832);
  // four tiny pictures instead of the photograph (it is not kept in the repository)
  const art = await p.evaluate(() => { const o = {}; ['n0', 'n1', 'n2', 'n3'].forEach((k, i) => { const c = document.createElement('canvas'); c.width = 30; c.height = 20; const x = c.getContext('2d'); x.fillStyle = 'rgb(' + i * 60 + ',' + i * 50 + ',40)'; x.fillRect(0, 0, 30, 20); o[k] = c.toDataURL('image/jpeg'); }); return o; });
  await p.addInitScript(a => { window.__art = a; }, art);
  await p.goto('http://localhost:8832/'); await p.waitForTimeout(1500);
  const A = p.locator('#zq-auth'), des0 = await p.evaluate(() => localStorage.getItem('zqOrDes') || '');
  const S = p.locator('.za-st'), lit = pg => pg.evaluate(() => [].filter.call(document.querySelectorAll('.za-pics img'), i => i.classList.contains('on')).map(i => i.dataset.n).join(''));
  const calls = pg => pg.evaluate(() => (window.__apiLog || []).map(x => x[0]));
  check('the form is on the first page, e-mail field focused', await p.locator('#za-id').isVisible() && await p.evaluate(() => document.activeElement.id === 'za-id'));
  check('page calls wait for sign-in', (await calls(p)).filter(x => !/^auth|getAppUrl/.test(x)).length === 0);
  check('four pictures in light order, all lights on, the drawn lines give way', await p.locator('.za-pics img').evaluateAll(L => L.map(i => i.dataset.n).join('')) === '0123' && await S.getAttribute('data-l') === '3' && await lit(p) === '0123' && await p.locator('.za-ln.has').count() === 1, await lit(p));
  check('each picture asked for once', (await calls(p)).filter(x => x === 'authArt').length === 4, await calls(p));
  await p.reload(); await p.waitForTimeout(1200);
  check('second visit: pictures from the browser cache, no authArt call', await p.locator('.za-pics img').count() === 4 && (await calls(p)).filter(x => x === 'authArt').length === 0, await calls(p));
  check('no outside library (three.js) any more', outside.length === 0, outside);
  await p.screenshot({ path: OUT + 'auth_form.png' });
  await p.fill('#za-id', 'somchai@example.co.th'); await p.fill('#za-pw', 'nope'); await p.click('.za-card .za-btn[type=submit]'); await p.waitForTimeout(500);
  check('signing in: the form steps back, the steps show, the lights go off first', await p.locator('.za-trav.on').count() === 1 && await p.locator('#zq-auth.za-run').count() === 1);
  check('wrong password: the plant stays dark, step 1 red, the reason on screen', await S.getAttribute('data-l') === '0' && await lit(p) === '0' && /ไม่ถูกต้อง/.test(await p.locator('.za-trav-hd').innerText()) && await p.locator('.za-trav-st span.bad').count() === 1);
  await p.waitForTimeout(1700);
  check('wrong password message', /ไม่ถูกต้อง/.test(await p.locator('.za-msg').innerText()));
  await p.press('#za-pw', 'End'); await p.type('#za-pw', 'x'); check('typing again brings the lights back', await S.getAttribute('data-l') === '3');
  await p.click('.za-card >> text=สมัครใช้งานใหม่'); await p.fill('#za-name', 'New User'); await p.fill('#za-email', 'new@example.co.th'); await p.fill('#za-pw', '1234567'); await p.fill('#za-pw2', '1234567');
  check('7 digits: length rule not met', (await p.locator('.za-rules span.ok').count()) === 1 && (await p.locator('.za-rules span').count()) === 2);
  await p.fill('#za-pw', '20262026'); await p.fill('#za-pw2', '20262026');
  check('digits only, 8 long: password rules all green (only length + confirm)', (await p.locator('.za-rules span.ok').count()) === 2 && /ตัวเลขล้วนก็ได้/.test(await p.locator('.za-rules').innerText()));
  check('register form: no e-mail code, Admin approves', /ส่งคำขอสมัครใช้งาน/.test(await p.locator('.za-card .za-btn[type=submit]').innerText()) && /ไม่ต้องยืนยันทางอีเมล/.test(await p.locator('.za-card').innerText()));
  await p.click('.za-card .za-btn[type=submit]');
  await p.waitForFunction(() => /รอ Admin อนุมัติ/.test((document.querySelector('.za-card') || {}).innerText || ''), null, { timeout: 6000 }).catch(() => {});
  const rg = await p.evaluate(() => (window.__apiLog || []).filter(x => /^authRegister/.test(x[0])).map(x => x[0]));
  check('waits for Admin approval straight away (no code step), Admin told by e-mail', /ส่งคำขอสมัครแล้ว/.test(await p.locator('.za-card').innerText()) && /แจ้ง Admin ทางอีเมลแล้ว/.test(await p.locator('.za-card').innerText()) && await p.locator('.za-otp').count() === 0 && rg.join() === 'authRegisterStart', [await p.locator('.za-card').innerText(), rg]);
  await p.click('.za-card .za-btn.ghost'); await p.click('.za-card >> text=ลืมรหัสผ่าน?'); await p.fill('#za-email', 'somchai@example.co.th'); await p.click('.za-card .za-btn[type=submit]'); await p.waitForTimeout(300);
  await p.locator('.za-otp input').first().fill('654321'); await p.fill('#za-pw', 'Newpass77'); await p.fill('#za-pw2', 'Newpass77'); await p.click('.za-card .za-btn[type=submit]');
  await p.waitForSelector('.za-trav-st span.done', { timeout: 3000 }).catch(() => {}); check('a session from forgot-password goes through the steps too: step 1 done', await p.locator('.za-trav-st span.done').count() >= 1);
  await p.waitForFunction(() => { const s = document.querySelector('.za-st'), t = document.querySelector('.za-trav-hd b'); return s && s.dataset.l === '3' && /ยินดีต้อนรับ/.test(t && t.textContent || ''); }, null, { timeout: 8000 }).then(() => check('last step: every light on, welcome by name, the power line runs', true)).catch(() => check('last step: every light on, welcome by name', false));
  check('power line drawn', await p.locator('.za-pw.on').count() === 1);
  await p.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 8000 }).catch(() => {});
  check('signed in: page closed', await A.count() === 0, await p.evaluate(() => [document.querySelectorAll('#zq-auth').length, (document.querySelector('.za-trav-hd') || {}).innerText, window.__zqNet, window.__zqNetE, (document.querySelector('.za-msg') || {}).innerText]));
  const sent = await p.evaluate(() => (window.__apiLog || []).filter(x => !/^auth|getAppUrl/.test(x[0])));
  check('held calls went out with the session', sent.length > 0 && sent.every(x => x[1]), sent.slice(0, 4));
  // forgot-password sign-in carries no start-up data in this fake; the plain sign-in below does → its first calls are answered locally
  const side = await p.locator('aside').innerText();
  check('sidebar: user card, no Admin unlock', /S\.Somchai/.test(side) && /ผู้ใช้งาน/.test(side) && !/ปลดล็อค|Admin: Locked/.test(side), side.slice(-160));
  await p.click('#zq-me'); check('account panel', /ออกจากระบบ/.test(await p.locator('#zq-me-p').innerText()));
  const des1 = await p.evaluate(() => localStorage.getItem('zqOrDes'));
  check('DES name: filled when empty, kept when already set', des0 ? des1 === des0 : des1 === 'S.Somchai', [des0, des1]);
  await p.reload(); await p.waitForTimeout(1500);
  check('remembered session: no sign-in page after reload', await A.count() === 0);
  // Admin role from the account
  await p.evaluate(() => { localStorage.removeItem('zqSes'); sessionStorage.removeItem('zqSes'); }); await p.reload(); await p.waitForTimeout(1500);
  await p.fill('#za-id', 'admin1'); await p.fill('#za-pw', 'Admin2026x'); await p.click('.za-card .za-btn[type=submit]'); await p.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(400);
  const side2 = await p.locator('aside').innerText();
  check('Admin account: Admin mode on, no unlock button', /A\.Admin/.test(side2) && /ADMIN/.test(side2) && !/ปลดล็อค/.test(side2), side2.slice(0, 120) + ' … ' + side2.slice(-120));
  await p.reload(); await p.waitForTimeout(2000);
  check('Admin mode comes back after reload', /ADMIN/.test(await p.locator('aside').innerText()));
  await p.screenshot({ path: OUT + 'auth_admin_app.png' });
  // sign out: Apps Script nests the page in iframes, so no location.reload() (white page); the app URL opens in the top window
  await p.evaluate(() => { window.zqApp = window.zqApp || {}; window.zqApp.url = location.origin + '/?signed-out'; });
  await p.click('#zq-me'); await p.click('#zq-me-p button:has-text("ออกจากระบบ")'); await p.waitForTimeout(2500);
  check('sign out: app URL opened in the top window, the sign-in page shown', /signed-out/.test(p.url()) && await A.count() === 1 && await A.getAttribute('data-view') === 'login' && await p.locator('#za-id').isVisible() && await p.evaluate(() => !localStorage.getItem('zqSes')), p.url());
  // when the top window cannot be opened: the sign-in page comes up in place and Admin mode is dropped
  await p.goto('http://localhost:8832/'); await p.waitForTimeout(1200); 
  await p.fill('#za-id', 'admin1'); await p.fill('#za-pw', 'Admin2026x'); await p.click('.za-card .za-btn[type=submit]'); await p.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(400);
  await p.evaluate(() => { window.zqApp = window.zqApp || {}; window.zqApp.url = ''; if (window.__ZQ_BOOT__ && window.__ZQ_BOOT__.r) window.__ZQ_BOOT__.r.getAppUrl = ''; });
  await p.click('#zq-me'); await p.click('#zq-me-p button:has-text("ออกจากระบบ")'); await p.waitForTimeout(1500);
  check('sign out without top window: back to the sign-in page, Admin mode off', await A.count() === 1 && await A.getAttribute('data-view') === 'login' && await p.locator('#za-id').isVisible() && !/ADMIN/.test(await p.locator('aside:not(.za-cap)').innerText()));
  
  await p.fill('#za-id', 'somchai@example.co.th'); await p.fill('#za-pw', 'Passw0rd99'); await p.click('.za-card .za-btn[type=submit]'); await p.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(400);
  const sb3 = await p.locator('aside:not(.za-cap)').innerText().catch(e => 'ERR ' + e.message); check('next sign-in after that works', await A.count() === 0 && /S\.Somchai/.test(sb3), [await A.count(), sb3.slice(-120)]);
  // signed out on this page, then in again: the steps are shown to the end both times (same account: in place; another account: before the page opens anew)
  const again = async (id, pw) => {
    await p.click('#zq-me'); await p.click('#zq-me-p button:has-text("ออกจากระบบ")'); await p.waitForSelector('#za-id, #za-go', { state: 'visible', timeout: 8000 });
    if (await p.locator('#za-go').isVisible().catch(() => false)) { await p.click('#za-go'); await p.waitForTimeout(500); }
    await p.evaluate(() => { window.__seen = []; const t0 = performance.now(); (function f() { const b = document.querySelector('.za-trav-hd b'), a = document.querySelector('#zq-auth'); if (b) { const x = window.__seen, t = b.textContent; if (!x.length || x[x.length - 1][0] !== t) x.push([t, Math.round(performance.now() - t0)]); } if (a || !window.__seen.length) requestAnimationFrame(f); else window.__seen.push(['closed', Math.round(performance.now() - t0)]); })(); });
    await p.fill('#za-id', id); await p.fill('#za-pw', pw); await p.click('.za-card .za-btn[type=submit]');
    await p.waitForFunction(() => window.__seen.length && window.__seen[window.__seen.length - 1][0] === 'closed', null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(300);
    return p.evaluate(() => window.__seen);
  };
  const full = L => L.length === 5 && /ยินดีต้อนรับ/.test(L[3][0]) && L[4][0] === 'closed' && L[4][1] - L[3][1] > 900;
  const s1 = await again('somchai@example.co.th', 'Passw0rd99'); check('sign out, same account in again: every step shown up to the welcome', full(s1), s1);
  const s2 = await again('admin1', 'Admin2026x'); check('sign out, another account in: every step shown too', full(s2) && await A.count() === 0, s2);
  // before signing in the plant is alive: moving canvas, the places light up in turn, pointing at one picks it; it rests while signing in
  const al = await b.newContext({ viewport: { width: 1280, height: 760 } }); await al.route(/fonts\./, r => r.abort());
  const pa = await al.newPage(); pa.on('pageerror', e => errs.push('alive: ' + e.message)); await pa.addInitScript(a => { window.__art = a; localStorage.setItem('zqMockLoginDelay', '1500'); }, art);
  await pa.goto('http://localhost:8832/'); await pa.waitForTimeout(1500);
  const pix = () => pa.evaluate(() => { const c = document.querySelector('.za-am'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, h = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { n++; h = (h * 31 + d[i] + i) % 1e9; } return [n, h]; });
  const a1 = await pix(); await pa.waitForTimeout(400); const a2 = await pix();
  check('idle page: lights move over the plant', a1[0] > 2000 && a1[1] !== a2[1], [a1, a2]);
  check('idle page: the waiting pulse of the sign-in is not visible', await pa.evaluate(() => [].every.call(document.querySelectorAll('.za-lv g'), g => getComputedStyle(g).opacity === '0')));
  const cl = await pa.evaluate(async () => { const c = document.querySelector('.za-sky'); if (!c) return null; const snap = () => new Promise(ok => requestAnimationFrame(() => setTimeout(async () => { const b = await createImageBitmap(c), k = document.createElement('canvas'); k.width = 64; k.height = 20; const x = k.getContext('2d'); x.drawImage(b, 0, 0, 64, 20); ok([].join.call(x.getImageData(0, 0, 64, 20).data)); }))); const r = c.getBoundingClientRect(), s = document.querySelector('.za-st').getBoundingClientRect(); return { h: Math.round(r.height / s.height * 853), gl: !!c.getContext('webgl') }; });
  check('clouds: drawn over the upper part of the picture (where the browser has WebGL)', cl === null || cl.gl && cl.h === 400, cl);
  const seenOn = await pa.waitForFunction(() => { const p = document.querySelector('.za-pin.on'); return p && p.textContent; }, null, { timeout: 12000 }).then(x => x.jsonValue()).catch(() => ''); check('the places light up in turn, with what they are for', /ตารางงานการผลิต.*โปรเจกต์/.test(seenOn), seenOn);
  await pa.locator('.za-pin span', { hasText: 'แจ้งปัญหาหน้างาน' }).hover(); await pa.waitForTimeout(300); check('pointing at a label picks that place', await pa.locator('.za-pin.on').count() === 1 && /แจ้งปัญหาหน้างาน/.test(await pa.locator('.za-pin.on').innerText()));
  const box = await pa.evaluate(() => { const r = document.querySelector('.za-st').getBoundingClientRect(); return [r.left / innerWidth, r.top, r.right - innerWidth, r.bottom - innerHeight].map(v => Math.round(v * 100) / 100); }); check('the picture still fills the window (its left edge melts into the dark behind the form)', box[0] < .2 && box[1] <= 0 && box[2] >= 0 && box[3] >= 0, box);
  await pa.fill('#za-id', 'somchai@example.co.th'); await pa.fill('#za-pw', 'Passw0rd99'); await pa.click('.za-card .za-btn[type=submit]'); await pa.waitForTimeout(900);
  check('signing in: the idle lights step back', await pa.locator('.za-am').evaluate(e => +getComputedStyle(e).opacity) < .05 && await pa.locator('.za-pin.on').count() === 0);
  await al.close();
  for (const [w0, h0] of [[1908, 910], [1536, 700], [1366, 625], [1280, 680], [2560, 1250], [3440, 1300]]) {
    const c0 = await b.newContext({ viewport: { width: w0, height: h0 } }); await c0.route(/fonts\./, r => r.abort()); const p0 = await c0.newPage(); await p0.goto('http://localhost:8832/'); await p0.waitForTimeout(700);
    const v = await p0.evaluate(() => { const r = document.querySelector('.za-st').getBoundingClientRect(), k = r.width / 1280, f = document.querySelector('.za-card').getBoundingClientRect(), X = x => r.left + x * k, Y = y => r.top + y * k; return { roof: Y(248), bottom: innerHeight - Y(714), right: innerWidth - X(1115), sign: X(506) - f.right, cover: [r.top <= 0, r.right >= innerWidth, r.bottom >= innerHeight], pins: [].every.call(document.querySelectorAll('.za-pin'), p => { const q = p.getBoundingClientRect(); return q.top >= 0 && q.bottom <= innerHeight && q.right <= innerWidth && q.left > f.right; }) }; });
    check('window ' + w0 + '×' + h0 + ': the whole plant and its labels are in view beside the form', v.roof > 40 && v.bottom > 0 && v.right > 0 && v.sign > 0 && v.pins && v.cover.every(Boolean), v); await c0.close();
  }
  // a slow server (Apps Script needs some seconds for the password): the page never stands still
  const w = await b.newContext({ viewport: { width: 1200, height: 800 } }); await w.route(/fonts\./, r => r.abort());
  const pw = await w.newPage(); pw.on('pageerror', e => errs.push('slow: ' + e.message)); await pw.addInitScript(a => { window.__art = a; localStorage.setItem('zqMockLoginDelay', '5000'); }, art);
  await pw.goto('http://localhost:8832/'); await pw.waitForTimeout(1200); await pw.fill('#za-id', 'somchai@example.co.th'); await pw.fill('#za-pw', 'Passw0rd99'); await pw.click('.za-card .za-btn[type=submit]');
  const look = () => pw.evaluate(() => { const g = (s, k) => getComputedStyle(document.querySelector(s))[k]; return { live: !!document.querySelector('.za-st.za-live'), step: document.querySelector('.za-trav-hd b').textContent, bar: +document.querySelector('.za-trav-st span').style.getPropertyValue('--p'), pulse: g('.za-lv .b', 'strokeDashoffset'), lamp: g('.za-lv circle', 'opacity'), cam: g('.za-st', 'transform') }; });
  await pw.waitForTimeout(2500); const w1 = await look(); await pw.waitForTimeout(1200); const w2 = await look();
  check('waiting for the password check: pulse, yard lamps, camera and bar all keep moving', w1.live && w2.live && w1.step === w2.step && w2.bar > w1.bar + .05 && w2.bar < 1 && w1.pulse !== w2.pulse && w1.lamp !== w2.lamp && w1.cam !== w2.cam, [w1, w2]);
  await w.close();
  // phone
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await m.route(/fonts\./, r => r.abort());
  const pm = await m.newPage(); pm.on('pageerror', e => errs.push('phone: ' + e.message)); await pm.addInitScript(a => { window.__art = a; }, art);
  await pm.goto('http://localhost:8832/'); await pm.waitForTimeout(1500); await pm.screenshot({ path: OUT + 'auth_phone.png' });
  check('phone: form reachable, nothing sideways, the keyboard does not open by itself', await pm.locator('#za-id').isVisible() && !(await pm.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector('.za-side').scrollWidth > innerWidth)) && await pm.evaluate(() => document.activeElement.id !== 'za-id'));
  await pm.click('.za-card >> text=สมัครใช้งานใหม่'); await pm.waitForTimeout(300); await pm.locator('.za-card .za-btn[type=submit]').scrollIntoViewIfNeeded();
  check('phone: the long register form can be scrolled to its button', await pm.locator('.za-card .za-btn[type=submit]').isVisible());
  // reduced motion: no camera move, buttons work
  const rm = await b.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' }); await rm.route(/fonts\./, r => r.abort());
  const pr = await rm.newPage(); pr.on('pageerror', e => errs.push('reduced: ' + e.message)); await pr.goto('http://localhost:8832/'); await pr.waitForTimeout(1200);
  await pr.evaluate(() => document.getElementById('zq-auth').classList.add('za-run')); check('reduced motion: no idle lights', await pr.locator('.za-am, .za-sky').count() === 0); check('reduced motion: no camera move', await pr.locator('.za-st').evaluate(e => getComputedStyle(e).transform) === 'none'); await pr.evaluate(() => document.getElementById('zq-auth').classList.remove('za-run'));
  await pr.click('.za-card >> text=ลืมรหัสผ่าน?'); await pr.waitForTimeout(200);
  check('forgot password opens that form', await pr.locator('#zq-auth').getAttribute('data-view') === 'forgot' && await pr.locator('#za-email').isVisible() && await pr.locator('#za-pw').count() === 0);
  // no pictures uploaded yet: the drawn plant, nothing asked from the server, sign-in works
  const n = await b.newContext({ viewport: { width: 1200, height: 800 } }); await n.route(/fonts\./, r => r.abort());
  const pn = await n.newPage(); pn.on('pageerror', e => errs.push('nopic: ' + e.message));
  await pn.goto('http://localhost:8832/'); await pn.waitForTimeout(1200);
  check('no picture pack: the plant as lines, no authArt call', await pn.locator('.za-pics img').count() === 0 && await pn.locator('.za-ln:not(.has)').count() === 1 && (await calls(pn)).indexOf('authArt') < 0);
  await pn.fill('#za-id', 'somchai@example.co.th'); await pn.fill('#za-pw', 'Passw0rd99'); await pn.click('.za-card .za-btn[type=submit]'); await pn.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 15000 }).catch(() => {}); await pn.waitForTimeout(400);
  check('no picture pack: sign-in works', await pn.locator('#zq-auth').count() === 0);
  await pn.waitForTimeout(800); const log2 = await pn.evaluate(() => window.__apiLog || []), sent2 = log2.map(x => x[0] + (x[2] ? '[' + x[2] + ']' : ''));
  check('start-up data and the first screen came with the sign-in answer: no separate settings / templates / pulse / cases / badge calls', !sent2.some(f => /getSettings|getPublicTemplates|getPulse|getIssues|getBomSummary|getNotify|getOrderAgeSummary|getOrderTrackSummary/.test(f)) && sent2.length > 1, sent2);
  check('the sign-in page warmed the server before the password check (and got no data)', sent2.indexOf('authWarm') >= 0 && sent2.indexOf('authWarm') < sent2.indexOf('authLogin'), sent2.slice(0, 5));
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
