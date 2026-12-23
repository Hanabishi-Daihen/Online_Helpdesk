// sign-in theme "3d" (chosen in ตั้งค่าระบบ): first page plays by itself (wheel speeds it up) → "เข้าสู่ระบบ" → forms; held calls; register / forgot;
// remembered session; role from the account (no separate Admin unlock); phone; CDN blocked
// prints what it sees; exits 1 when the page throws an error or a check fails
const OUT = __dirname + '/../out/', fs = require('fs');
const { chromium } = require('playwright');
const lib = p => { try { return fs.readFileSync(require.resolve(p), 'utf8'); } catch (e) { return null; } };
const MAP = [[/three\.js\/r128\/three\.min\.js/, 'three/build/three.min.js'], [/three@0\.128\.0\/(examples\/js\/.*\.js)/, m => 'three/' + m[1]]];
let libsServed = 0;
const cdn = r => { const u = r.request().url(); for (const [re, p] of MAP) { const m = re.exec(u); if (m) { const body = lib(typeof p === 'function' ? p(m) : p); if (body) { libsServed++; return r.fulfill({ contentType: 'application/javascript', body }); } } } return r.abort(); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com/, cdn); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage(), errs = [], fails = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const check = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); c || fails.push(n); };
  const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(OUT + 'auth3d.html')); }).listen(9108);
  await p.goto('http://localhost:9108/'); await p.waitForTimeout(3000);
  const A = p.locator('#zq-auth'), des0 = await p.evaluate(() => localStorage.getItem('zqOrDes') || '');
  check('first page: intro with the sign-in button', await A.getAttribute('data-mode') === 'intro' && await p.locator('#za-go').isVisible());
  check('page calls wait for sign-in', await p.evaluate(() => (window.__apiLog || []).filter(x => !/^auth|getAppUrl/.test(x[0])).length) === 0);
  check('3D libraries served + canvas on', libsServed >= 5 && await p.locator('.za-cv.on').count() === 1, libsServed);
  const capNow = () => p.locator('.za-mode').innerText().catch(() => '');
  const seen = async ms => { const S = new Set(); const t0 = Date.now(); while (Date.now() - t0 < ms) { S.add(await capNow()); await p.waitForTimeout(150); } return S; };
  await p.screenshot({ path: OUT + 'auth3d_intro.png' });
  check('labels on the model (overview)', await p.locator('.za-lb:visible').count() >= 5, await p.locator('.za-lb:visible').count());
  const pr0 = await p.evaluate(() => window.zqAuth.progress()); await p.waitForTimeout(2500); const pr1 = await p.evaluate(() => window.zqAuth.progress());
  console.log('  story progress ' + pr0.toFixed(2) + ' → ' + pr1.toFixed(2) + ' in 2.5 s without input');
  check('plays by itself', pr1 > pr0, [pr0, pr1]);
  const sp0 = await p.evaluate(() => window.zqAuth.speed()); await p.mouse.move(600, 500);
  for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 240); await p.waitForTimeout(40); }
  const sp1 = await p.evaluate(() => window.zqAuth.speed()); console.log('  speed ×' + sp0.toFixed(2) + ' → ×' + sp1.toFixed(2) + ' after 6 wheel notches');
  check('mouse wheel speeds it up (and the page does not scroll)', sp1 > 3 && sp0 < 1.5 && await p.evaluate(() => document.getElementById('zq-auth').scrollTop === 0), [sp0, sp1]);
  await p.screenshot({ path: OUT + 'auth3d_part.png' });
  // the console: live numbers from one model, parts you can isolate, drag to orbit, click a part, exploded view
  const v0 = await p.evaluate(() => window.zqAuth.view());
  const lvTxt = await p.locator('[data-v="lv"]').first().innerText(), hsTxt = await p.locator('[data-v="hs"]').first().innerText();
  check('panels read the model: 33 kV side held near 33 kV by the tap changer (it lags while the tour runs ×10), hot-spot shown', Math.abs(v0.lv - 33) < 1 && /^\d+\.\d{2} kV$/.test(lvTxt) && /°C/.test(hsTxt), [v0.lv, lvTxt, hsTxt]);
  await p.locator('.za-asm [data-k="6"]').click(); await p.waitForTimeout(1500);
  check('assembly button isolates the part', /แกนเหล็ก/.test(await capNow()) && (await p.evaluate(() => window.zqAuth.view())).k === 6, await capNow());
  check('a hand on the controls stops the tour', (await p.evaluate(() => window.zqAuth.view())).play === false);
  await p.locator('.za-disp [data-d="ex"]').click(); await p.waitForTimeout(800);
  check('exploded view', (await p.evaluate(() => window.zqAuth.view())).ex === 1 && /EXPLODED/.test(await capNow()));
  await p.locator('.za-asm [data-k="0"]').click(); await p.waitForTimeout(1500);
  const box = await p.locator('.za-cv').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await p.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 30, { steps: 6 }); await p.mouse.up();
  check('drag orbits (and counts as the user)', (await p.evaluate(() => window.zqAuth.view())).user === true);
  await p.mouse.click(box.x + box.width / 2, box.y + box.height * .56); await p.waitForTimeout(600);
  const kk = (await p.evaluate(() => window.zqAuth.view())).k; check('click on the model isolates the part under the pointer', kk >= 1 && kk <= 7, kk);
  await p.locator('.za-pp').click(); await p.waitForTimeout(300);
  check('play button hands the tour back', (await p.evaluate(() => window.zqAuth.view())).play === true);
  // "เข้าสู่ระบบ" → the form slides in
  await p.click('#za-go'); await p.waitForTimeout(1200);
  check('form page after the button', await A.getAttribute('data-mode') === 'form' && await p.locator('#za-id').isVisible());
  check('form page keeps the details: load / temperature panels and the operator log stay', await p.locator('.za-col.l').evaluate(e => getComputedStyle(e).opacity === '1') && /MVA/.test(await p.locator('.za-col.l').innerText()) && await p.locator('.za-log').evaluate(e => getComputedStyle(e).opacity === '1'));
  check('sign-in card: dark, first in the right column, big primary button', await p.evaluate(() => { const c = document.querySelector('.za-col.r > .za-gocard'), b = document.getElementById('za-go'); return !!c && c === c.parentNode.firstElementChild && getComputedStyle(c).backgroundColor === 'rgb(20, 20, 19)' && b.getBoundingClientRect().height >= 44; }));
  await p.screenshot({ path: OUT + 'auth3d_form.png' });
  await p.fill('#za-id', 'somchai@example.co.th'); await p.fill('#za-pw', 'nope'); await p.click('.za-card .za-btn[type=submit]'); await p.waitForTimeout(500);
  check('sign-in ride starts on the button (along the 132 kV line)', await p.locator('.za-trav.on').count() === 1);
  check('wrong password: the line trips, step 1 red, the reason on screen', /ไม่ถูกต้อง/.test(await p.locator('.za-trav-hd').innerText()) && await p.locator('.za-trav-st span.bad').count() === 1);
  await p.waitForTimeout(1700);
  check('wrong password message', /ไม่ถูกต้อง/.test(await p.locator('.za-msg').innerText()));
  await p.click('.za-tabs button:nth-child(2)'); await p.fill('#za-name', 'New User'); await p.fill('#za-email', 'new@example.co.th'); await p.fill('#za-pw', '1234567'); await p.fill('#za-pw2', '1234567');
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
  await p.waitForSelector('.za-trav-st span.done', { timeout: 3000 }).catch(() => {}); check('a session from forgot-password rides too: step 1 done', await p.locator('.za-trav-st span.done').count() >= 1);
  await p.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 8000 }).catch(() => {});
  check('signed in: page closed', await A.count() === 0, await p.evaluate(() => [document.querySelectorAll('#zq-auth').length, (document.querySelector('.za-trav-hd') || {}).innerText, window.__zqNet, window.__zqNetE, (document.querySelector('.za-msg') || {}).innerText]));
  // sign out: Apps Script nests the page in iframes, so no location.reload() (white page); the app URL opens in the top window
  await p.evaluate(() => { window.zqApp = window.zqApp || {}; window.zqApp.url = location.origin + '/?signed-out'; });
  await p.click('#zq-me'); await p.click('#zq-me-p button:has-text("ออกจากระบบ")'); await p.waitForTimeout(2500);
  check('sign out: app URL opened in the top window, the first page (START HERE) shown', /signed-out/.test(p.url()) && await A.count() === 1 && await A.getAttribute('data-mode') === 'intro' && await p.locator('#za-go').isVisible() && await p.evaluate(() => !localStorage.getItem('zqSes')), p.url());
  // when the top window cannot be opened: the sign-in page comes up in place and Admin mode is dropped
  await p.goto('http://localhost:9108/'); await p.waitForTimeout(1200); await p.click('#za-go'); await p.waitForTimeout(500);
  await p.fill('#za-id', 'admin1'); await p.fill('#za-pw', 'Admin2026x'); await p.click('.za-card .za-btn[type=submit]'); await p.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(400);
  await p.evaluate(() => { window.zqApp = window.zqApp || {}; window.zqApp.url = ''; if (window.__ZQ_BOOT__ && window.__ZQ_BOOT__.r) window.__ZQ_BOOT__.r.getAppUrl = ''; });
  await p.click('#zq-me'); await p.click('#zq-me-p button:has-text("ออกจากระบบ")'); await p.waitForTimeout(1500);
  check('sign out without top window: back to the first page (START HERE · เข้าสู่ระบบ), Admin mode off', await A.count() === 1 && await A.getAttribute('data-mode') === 'intro' && await p.locator('#za-go').isVisible() && !/ADMIN/.test(await p.locator('aside:not(.za-cap)').innerText()));
  await p.click('#za-go'); await p.waitForTimeout(500);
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
  // phone
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await m.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com/, cdn);
  const pm = await m.newPage(); pm.on('pageerror', e => errs.push('phone: ' + e.message));
  await pm.goto('http://localhost:9108/'); await pm.waitForTimeout(3000); await pm.screenshot({ path: OUT + 'auth3d_phone.png' });
  await pm.click('#za-go'); await pm.waitForTimeout(1200); await pm.screenshot({ path: OUT + 'auth3d_phone_form.png' });
  check('phone: form reachable, nothing sideways', await pm.locator('#za-id').isVisible() && !(await pm.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  // reduced motion: still picture, buttons work
  const rm = await b.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' }); await rm.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com/, cdn);
  const pr = await rm.newPage(); pr.on('pageerror', e => errs.push('reduced: ' + e.message));
  await pr.goto('http://localhost:9108/'); await pr.waitForTimeout(2500); const c1 = await pr.locator('.za-mode b').innerText(), t1 = await pr.evaluate(() => window.zqAuth.progress()); await pr.waitForTimeout(3000);
  check('reduced motion: no autoplay', c1 === await pr.locator('.za-mode b').innerText() && t1 === await pr.evaluate(() => window.zqAuth.progress()), c1);
  await pr.click('.za-gocard .za-gol button'); await pr.waitForTimeout(600);
  check('sign-in card link: forgot password opens that form', await pr.locator('#zq-auth').getAttribute('data-mode') === 'form' && await pr.locator('#za-email').isVisible() && !(await pr.locator('#za-pw').isVisible()));
  // CDN blocked
  const n = await b.newContext({ viewport: { width: 1200, height: 800 } }); await n.route(/cdnjs|jsdelivr|unpkg|fonts\./, r => r.abort());
  const pn = await n.newPage(); pn.on('pageerror', e => errs.push('nocdn: ' + e.message));
  await pn.goto('http://localhost:9108/'); await pn.waitForTimeout(1500); check('CDN blocked: the console still reads the model (no 3D)', /^\d+\.\d$/.test(await pn.locator('[data-v="mva"]').innerText()) && await pn.locator('.za-cv.on').count() === 0, await pn.locator('[data-v="mva"]').innerText()); await pn.click('#za-go'); await pn.waitForTimeout(800);
  await pn.fill('#za-id', 'somchai@example.co.th'); await pn.fill('#za-pw', 'Passw0rd99'); await pn.click('.za-card .za-btn[type=submit]'); await pn.waitForFunction(() => !document.querySelector('#zq-auth'), null, { timeout: 15000 }).catch(() => {}); await pn.waitForTimeout(400);
  check('CDN blocked: sign-in still works', await pn.locator('#zq-auth').count() === 0);
  await pn.waitForTimeout(800); const log2 = await pn.evaluate(() => window.__apiLog || []), sent2 = log2.map(x => x[0] + (x[2] ? '[' + x[2] + ']' : ''));
  check('start-up data and the first screen came with the sign-in answer: no separate settings / templates / pulse / cases / badge calls', !sent2.some(f => /getSettings|getPublicTemplates|getPulse|getIssues|getBomSummary|getNotify|getOrderAgeSummary|getOrderTrackSummary/.test(f)) && sent2.length > 1, sent2);
  check('the sign-in page warmed the server before the password check (and got no data)', sent2.indexOf('authWarm') >= 0 && sent2.indexOf('authWarm') < sent2.indexOf('authLogin'), sent2.slice(0, 5));
  console.log('errors:', errs); srv.close(); await b.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
