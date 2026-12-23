/**
 * ═════════════════════════════════════════════════════════════════════
 *  SIGN-IN — every page call goes through api(token, fn, args)
 *  • Users (sheet "Users"): register with an e-mail code, sign in, forgot password (e-mail code → new password),
 *    change password, sign out (this device / every device). Admin approves new accounts unless their e-mail
 *    domain is on the auto-approve list. Admin accounts (sheet Settings, A13) can sign in with the same form.
 *  • Sessions (sheet "Sessions" + script cache): a random token kept by the browser; the sheet keeps only its hash.
 *  • api() is the only door: it checks the session, then runs one of the functions in API_FNS. Each of those
 *    functions starts with apiOnly_(), so calling it straight from the browser console (google.script.run.x())
 *    is refused — it only runs when api(), doGet or a trigger / editor entry point started the execution.
 *  • Settings (Config sheet key AUTH_CFG): { on, domains, approve, days } — Admin → ตั้งค่าระบบ → บัญชีผู้ใช้งาน.
 *  ต้องมี Code.gs (admUsers_, adminLogin, admHash_, withLock_, sheet_, schedProp_, audit_, nowStr_)
 * ═════════════════════════════════════════════════════════════════════
 */
var __trusted = false, __user = null;                       // set for this execution by api() / an entry point
function apiOnly_() { if (!__trusted) throw new Error('AUTH_REQUIRED: กรุณาเข้าสู่ระบบผ่านหน้าเว็บ'); }
function trustEntry_() { __trusted = true; }                // doGet, triggers, editor helpers, the e-mail approval page

// functions the web page may call through api() — tests/server/auth.test.js checks every call in index.html is listed
var API_FNS = (function () {
  var o = {};
  (
  'adminActOrderApproval adminLogin backupNow bomBook getBomCloseout getCodeGroups bomExportLookup bomExportPrep bomPreview bomProjectAction bomSaveItems ' +
  'changeAdminPassword getArchiveInfo runArchive searchArchive saveSyncAlertTo newAdminSetupCode setAdminSharedOff checkDataVers checkOrderDup claimRemain closeRemainClaim createIssue deleteIssues ' +
  'getLoginArt saveLoginArt clearLoginArt saveLoginTheme deleteKitTemplate deleteOrder deleteOrderDbRow diagnose docLookup exportBomForm exportBomShortReport exportOrder exportStock ' +
  'exportRemainReport getAdminUsers getAppUrl getBom getBomOrdersAll getBomProjOrders getBomShortMailCfg getBomSummary getBomFlags ' +
  'getDataVers getSetLib getSetSeeds saveSetLib deleteSetLib getLugGuide saveLug deleteLug getStatSummary statRebuild getCodeStatus saveCodeStatus deleteCodeStatus getUnitCfg saveUnitCfg getEstCost getEstCodeSearch getEstMeta getShipSource saveEstCfg setShipSource syncShipNow getDocIndex getDocPaths getDocSource getEmailConfig getEmailRoster getExportPdf getFeedback getForecast ' +
  'getIssueFull getIssues getIssuesVer getItem360 getKitTemplate getKitTemplates getMany getMyDay getNotify ' +
  'getOrderAgeSummary getOrderApprovalPulse getOrderBoot getOrderDb getOrderTemplate getOrderTrack getOrderTrackSummary ' +
  'getOrders getP360Cfg getPendingBundle getPendingMeta getPendingSource getProject360 getProjects getPublicTemplates ' +
  'getPulse getProjectOwners getProjectOwnerLog setProjectOwner setProjectOwners importProjectOwners getRemainFlags getRemainStock getRtSource getScheduleSource getSchedules getSettings getStockAlert ' +
  'getStockAlertMailCfg getStockAlertSummary getStockAlertUndo getStockBundle getStockCostCode getStockCosts getStockMeta ' +
  'getStockSource getSystemHealth getUsageSummary importBom importScheduleRows installTriggers listBackups logUsage ' +
  'orderItemInfo previewBomShortMail previewEmail previewStockAlertEmail removeAdminUser resetAdminPassword ' +
  'resetOrderTemplate saveAdminUser saveAllIssues saveAllSchedules saveBomCfg saveCategories saveEmailRoster ' +
  'saveEmailTemplates saveFcCfg saveIssueTemplates saveKitTemplate saveOrder saveOrderAgeCfg saveOrderApprovers ' +
  'saveOrderDbRow saveOrderDbRows saveOrderDupCfg saveOrderKitPdf saveP360Cfg saveRemainCfg saveRemainGroups ' +
  'saveRemainTag saveReportTemplate saveSettings saveStockAlertBulk saveStockAlertItem saveStockWatch searchStock sendBomShortMail ' +
  'sendStockAlertEmail sendTestEmail sendTestEmails setDocOneDrive setDocSource setFeedbackStatus setPendingSource ' +
  'setRtSource setScheduleSource setStockAlertConfig setStockCostCode setStockSource submitFeedback submitOrderApproval ' +
  'syncDocsNow syncPendingNow syncRtNow syncSchedulesNow syncStockNow trackFillRef trackScanNow undoStockAlertBulk ' +
  'uploadOrderTemplate upsertIssues verifyStockCostCode aiAsk aiFbUse aiFeedback aiGetCfg aiModels aiSaveCfg aiSaveKb aiSetKey aiTest lodDwg lodFile lodHist lodInit lodRefs lodRefStart lodRefVoid lodSave lodSaveCfg lodUpload getLodDwgSource setLodDwgSource syncLodDwgNow ' +
  'catInit catSave catDelete catImport catUpload catFile catBom catExport catStore catPurge ' +
  '').split(' ').forEach(function (k) { if (k) o[k] = 1; });
  return o;
})();
// callable before signing in
var AUTH_OPEN = { authWarm: 1, authLogin: 1, authRegisterStart: 1, authRegisterVerify: 1, authForgotStart: 1, authForgotReset: 1, authMe: 1, authInfo: 1, authArt: 1, getAppUrl: 1 };

function api(tok, fn, args) {
  fn = String(fn || '');
  var G = globalThis;
  if (!/^[A-Za-z][A-Za-z0-9]{1,60}$/.test(fn) || !(API_FNS[fn] || AUTH_OPEN[fn] || AUTH_FNS[fn]) || typeof G[fn] !== 'function') throw new Error('not allowed: ' + fn);
  __trusted = true;
  if (!AUTH_OPEN[fn] && authCfg_().on) {
    var u = authSession_(tok);
    if (!u) throw new Error('AUTH_REQUIRED: เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    __user = u;
    if (u.r === 'viewer' && VIEWER_DENY[fn]) throw new Error('บัญชีของคุณเป็น "ผู้ดู" — ดูข้อมูลและแจ้งปัญหาได้ แต่สร้าง / บันทึก / Export ใบสั่ง และจองของไม่ได้ (ขอสิทธิ์จาก Admin)');
  } else if (tok) { try { __user = authSession_(tok); } catch (e) {} }
  return G[fn].apply(null, Array.isArray(args) ? args.slice(0, 20) : []);
}
// role "ผู้ดู" (viewer): sees everything a user sees and can report issues, but cannot write orders or book stock
var VIEWER_DENY = { saveOrder: 1, exportOrder: 1, saveOrderKitPdf: 1, saveKitTemplate: 1, deleteKitTemplate: 1, submitOrderApproval: 1, claimRemain: 1, exportBomForm: 1, trackFillRef: 1 };
// signed-in calls that are not page functions
var AUTH_FNS = { authLogout: 1, authChangePassword: 1, authProfile: 1, authUsers: 1, authUserAction: 1, authUserMenus: 1, authSaveCfg: 1 };

// ── settings ──
// Sign-up: no e-mail code any more — every new account waits for an Admin to approve it (saves the daily mail quota),
// and the Admin(s) in `notify` (blank = อีเมล Admin in Settings) get one e-mail per new sign-up.
var AUTH_DEF = { on: true, domains: '', approve: true, days: 30, notify: '' };
function authCfg_() {
  var c = {}; try { c = JSON.parse(schedProp_('AUTH_CFG') || '{}') || {}; } catch (e) {}
  return { on: c.on !== false, domains: String(c.domains == null ? AUTH_DEF.domains : c.domains), approve: true, days: Math.min(90, Math.max(1, Number(c.days) || AUTH_DEF.days)),
    notify: String(c.notify || '') };
}
function authNotifyTo_() { var L = emailList_(authCfg_().notify); return L.length ? L : emails_('adminEmails'); }
function authDomains_() { return authCfg_().domains.toLowerCase().split(/[\s,;]+/).map(function (d) { return d.replace(/^@/, ''); }).filter(Boolean); }
function authDomainOk_(email) { var d = String(email).split('@')[1] || '', L = authDomains_(); return L.indexOf(d) >= 0; }

// ── users sheet ──
var USR_SHEET = 'Users', USR_HEAD = ['Email', 'Name', 'Dept', 'Status', 'Salt', 'Hash', 'Created', 'Last login', 'Note', 'Role', 'Menus', 'Price'];   // Menus = this person's menu overrides { id: 1 | 0 } (JSON) · Price = what prices they may see (JSON, PRICE_KEYS)
function usrSheet_() { var s = sheet_(USR_SHEET, USR_HEAD); if (s.getLastRow() === 0) s.appendRow(USR_HEAD); return s; }
function usrAll_() {
  var s = usrSheet_(), n = s.getLastRow() - 1;
  return n > 0 ? s.getRange(2, 1, n, USR_HEAD.length).getDisplayValues().map(function (r, i) {
    var rv = String(r[9] || '').toLowerCase(), role = rv === 'admin' || rv === 'viewer' ? rv : 'user';   // viewer = ผู้ดู (no orders)
    return { row: i + 2, e: String(r[0]).trim().toLowerCase(), n: r[1], d: r[2], st: r[3] || 'active', s: r[4], h: r[5], c: r[6], t: r[7], note: r[8], role: role, admin: role === 'admin', m: usrMenus_(r[10]), p: usrPrice_(r[11]) };
  }).filter(function (u) { return u.e; }) : [];
}
function usrMenus_(v) { var o = {}; try { var x = JSON.parse(String(v || '') || '{}'); Object.keys(x || {}).forEach(function (k) { if (/^[A-Za-z0-9_-]{1,40}$/.test(k)) o[k] = x[k] ? 1 : 0; }); } catch (e) {} return o; }
// prices a person may see (Admin: all): stock = ราคา/หน่วย in Item stock and Item 360 · stats = ฿ in สถิติและต้นทุน ·
// remain = มูลค่า in Stock ช่วยใช้ · est = the Estimate Cost page
var PRICE_KEYS = ['stock', 'stats', 'remain', 'est'];
function usrPrice_(v) { var o = {}; try { var x = JSON.parse(String(v || '') || '{}') || {}; PRICE_KEYS.forEach(function (k) { if (x[k]) o[k] = 1; }); } catch (e) {} return o; }
function priceAll_() { var o = {}; PRICE_KEYS.forEach(function (k) { o[k] = 1; }); return o; }
// this call's person may see one kind of price: Admin always · a signed-in user when Admin allowed it (Settings → เมนู → 👥)
function priceOk_(key, token) {
  if (isAdmin_(token)) return true;
  var u = typeof __user !== 'undefined' ? __user : null; if (!u || !u.e || u.e.indexOf('admin:') === 0) return false;
  var C = CacheService.getScriptCache(), ck = 'prc_' + u.e, v = C.get(ck);
  if (v == null) { var x = null; try { x = usrFind_(u.e); } catch (e) { errLog_(e, 'priceOk_'); } v = JSON.stringify(x && x.st === 'active' ? x.p : {}); try { C.put(ck, v, 21600); } catch (e) {} }
  try { return !!(JSON.parse(v) || {})[key]; } catch (e) { return false; }
}
function requirePrice_(key, token) { if (!priceOk_(key, token)) throw new Error('Admin only: ไม่มีสิทธิ์ดูราคาส่วนนี้ — ติดต่อ Admin'); }
function usrFind_(email) { email = authEmail_(email); return usrAll_().filter(function (u) { return u.e === email; })[0] || null; }
function usrWrite_(u) {
  var s = usrSheet_(), row = u.row || s.getLastRow() + 1, rg = s.getRange(row, 1, 1, USR_HEAD.length);
  fmtText_(rg); rg.setValues([[u.e, u.n || '', u.d || '', u.st || 'active', u.s || '', u.h || '', u.c || nowStr_(), u.t || '', u.note || '', u.role === 'admin' || u.role === 'viewer' ? u.role : 'user', u.m && Object.keys(u.m).length ? JSON.stringify(u.m) : '', u.p && Object.keys(u.p).length ? JSON.stringify(u.p) : '']]);
  if (s.getRange(1, USR_HEAD.length).getValue() !== USR_HEAD[USR_HEAD.length - 1]) s.getRange(1, 1, 1, USR_HEAD.length).setValues([USR_HEAD]);   // sheets made before the Menus column
  u.row = row; return u;
}
function authEmail_(e) { e = String(e || '').trim().toLowerCase(); return /^[^@\s<>"']{1,64}@[a-z0-9.-]{3,190}\.[a-z]{2,24}$/.test(e) ? e : ''; }
function authName_(n) { return String(n || '').replace(/[<>"]/g, '').replace(/\s+/g, ' ').trim().substring(0, 40); }
function authPassCheck_(pw, email, name) {
  pw = String(pw == null ? '' : pw);
  if (pw.length < 8 || pw.length > 64) throw new Error('รหัสผ่านต้องยาว 8–64 ตัวอักษร (ตัวเลขล้วนก็ได้)');   // length is the only rule
  return pw;
}
function authPub_(u) { return { email: u.e, name: u.n, dept: u.d, status: u.st, admin: !!u.admin, role: u.role || 'user', menus: u.admin ? {} : u.m || {}, price: u.admin ? priceAll_() : u.p || {} }; }
// Admin role from the session: the page turns Admin mode on (token '' — the server trusts the session, see isAdmin_)
function authAdminInfo_(name) {
  var names = []; try { names = admUsers_().map(function (a) { return a.n; }).concat(usrAll_().filter(function (u) { return u.admin && u.st === 'active'; }).map(function (u) { return u.n; })); } catch (e) { errLog_(e, 'Auth:103'); }
  return { token: 'session', user: '', name: name, names: names.filter(function (n, i) { return n && names.indexOf(n) === i; }) };
}

// ── sessions ──
var SES_SHEET = 'Sessions', SES_HEAD = ['Token hash', 'Email', 'Expires', 'Created', 'Device'];
function sesSheet_() { var s = sheet_(SES_SHEET, SES_HEAD); if (s.getLastRow() === 0) s.appendRow(SES_HEAD); return s; }
function sesHash_(tok) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'ses|' + String(tok), Utilities.Charset.UTF_8)).substring(0, 43); }
function sesNew_(u, remember, device) {
  var tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''), h = sesHash_(tok);
  var exp = Date.now() + (remember ? authCfg_().days * 864e5 : 12 * 3600e3), v = { e: u.e, n: u.n, d: u.d || '', a: u.admin ? 1 : 0, r: u.role === 'viewer' ? 'viewer' : '', x: exp };
  withLock_(function () {
    var s = sesSheet_(), rg = s.getRange(s.getLastRow() + 1, 1, 1, SES_HEAD.length); fmtText_(rg);
    rg.setValues([[h, u.e, String(exp), nowStr_(), String(device || '').substring(0, 80)]]);
    if (s.getLastRow() > 3000) sesPrune_(s);
  });
  CacheService.getScriptCache().put('ses_' + h, JSON.stringify(v), 21600);
  return { token: tok, expires: exp };
}
function sesPrune_(s) {
  var n = s.getLastRow() - 1; if (n < 1) return;
  var now = Date.now(), keep = s.getRange(2, 1, n, SES_HEAD.length).getValues().filter(function (r) { return Number(r[2]) > now; });
  s.getRange(2, 1, n, SES_HEAD.length).clearContent();
  if (keep.length) { var rg = s.getRange(2, 1, keep.length, SES_HEAD.length); fmtText_(rg); rg.setValues(keep); }
}
// → { e, n, d, a } or null
function authSession_(tok) {
  tok = String(tok || ''); if (tok.length < 40 || tok.length > 80) return null;
  var h = sesHash_(tok), C = CacheService.getScriptCache(), v = null;
  try { v = JSON.parse(C.get('ses_' + h) || 'null'); } catch (e) {}
  if (!v) {
    var s = sesSheet_(), n = s.getLastRow() - 1; if (n < 1) return null;
    var hit = s.getRange(2, 1, n, 3).getValues().filter(function (r) { return r[0] === h; })[0];
    if (!hit || Number(hit[2]) < Date.now()) return null;
    var em = String(hit[1]), u = em.indexOf('admin:') === 0 ? authAdminUser_(em.substring(6)) : usrFind_(em);
    if (!u || u.st !== 'active') return null;
    v = { e: u.e, n: u.n, d: u.d || '', a: u.admin ? 1 : 0, r: u.role === 'viewer' ? 'viewer' : '', x: Number(hit[2]) };
    C.put('ses_' + h, JSON.stringify(v), 21600);
  }
  if (!v || v.x < Date.now()) return null;
  return v;
}
function sesRevoke_(email, exceptTok) {                       // sign one account out everywhere
  var keepH = exceptTok ? sesHash_(exceptTok) : '';
  withLock_(function () {
    var s = sesSheet_(), n = s.getLastRow() - 1; if (n < 1) return;
    var rows = s.getRange(2, 1, n, SES_HEAD.length).getValues(), gone = [], keep = rows.filter(function (r) { var mine = String(r[1]) === email && r[0] !== keepH; mine && gone.push('ses_' + r[0]); return !mine; });
    if (!gone.length) return;
    s.getRange(2, 1, n, SES_HEAD.length).clearContent();
    if (keep.length) { var rg = s.getRange(2, 1, keep.length, SES_HEAD.length); fmtText_(rg); rg.setValues(keep); }
    CacheService.getScriptCache().removeAll(gone);
  });
}

// ── e-mail codes (register / forgot) — 6 digits, 15 minutes, 5 tries, rate-limited ──
var OTP_MIN = 15, OTP_TRIES = 5, OTP_PER_HOUR = 4, OTP_PER_DAY = 60;
function otpKey_(kind, email) { return 'otp_' + kind + '_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, email)).substring(0, 16); }
function otpHash_(code, email) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'otp|' + email + '|' + code, Utilities.Charset.UTF_8)); }
function otpSend_(kind, email, name, extra) {
  var C = CacheService.getScriptCache(), hk = 'otpn_' + otpKey_('', email), day = 'otpday_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd');
  var nh = Number(C.get(hk) || 0), nd = Number(C.get(day) || 0), last = Number(C.get(hk + '_t') || 0);
  if (Date.now() - last < 60000) throw new Error('เพิ่งส่งรหัสไปแล้ว กรุณารอ 1 นาทีก่อนขอใหม่');
  if (nh >= OTP_PER_HOUR) throw new Error('ขอรหัสเกิน ' + OTP_PER_HOUR + ' ครั้งในชั่วโมงนี้ กรุณาลองใหม่ภายหลัง');
  if (nd >= OTP_PER_DAY) throw new Error('ระบบส่งอีเมลรหัสครบโควตาของวันนี้แล้ว กรุณาติดต่อ Admin');
  var code = String(Math.floor(100000 + Math.random() * 900000));
  C.put(otpKey_(kind, email), JSON.stringify({ h: otpHash_(code, email), x: Date.now() + OTP_MIN * 60000, n: 0, extra: extra || null }), OTP_MIN * 60);
  var what = kind === 'reg' ? 'ยืนยันอีเมลเพื่อสมัครใช้งาน' : 'ตั้งรหัสผ่านใหม่';
  MailApp.sendEmail({ to: email, subject: '[DAIHEN Helpdesk] รหัส ' + code + ' สำหรับ' + what, name: 'DAIHEN Online Helpdesk',
    body: 'รหัสสำหรับ' + what + ': ' + code + '\nรหัสใช้ได้ ' + OTP_MIN + ' นาที\nถ้าคุณไม่ได้ขอรหัสนี้ ไม่ต้องทำอะไร',
    htmlBody: '<div style="font-family:Tahoma,Arial,sans-serif;max-width:460px;margin:auto;color:#141413"><div style="background:#0093d8;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:700;letter-spacing:.04em">DAIHEN ELECTRIC · Online Helpdesk</div>' +
      '<div style="border:1px solid #d9e2ea;border-top:0;border-radius:0 0 10px 10px;padding:18px">' + (name ? '<p>เรียน ' + esc_(name) + '</p>' : '') +
      '<p>รหัสสำหรับ' + what + '</p><p style="font-size:30px;letter-spacing:.35em;font-weight:700;margin:10px 0;color:#0b5cab">' + code + '</p>' +
      '<p style="color:#5b6876;font-size:13px">รหัสใช้ได้ ' + OTP_MIN + ' นาที · ถ้าคุณไม่ได้ขอรหัสนี้ ไม่ต้องทำอะไร และอย่าส่งรหัสนี้ให้ผู้อื่น</p></div></div>' });
  C.put(hk, String(nh + 1), 3600); C.put(hk + '_t', String(Date.now()), 3600); C.put(day, String(nd + 1), 86400);
}
function otpCheck_(kind, email, code) {
  var C = CacheService.getScriptCache(), k = otpKey_(kind, email), v = null;
  try { v = JSON.parse(C.get(k) || 'null'); } catch (e) {}
  if (!v || v.x < Date.now()) throw new Error('รหัสหมดอายุหรือยังไม่ได้ขอรหัส — กดขอรหัสใหม่');
  if (v.n >= OTP_TRIES) { C.remove(k); throw new Error('ใส่รหัสผิดเกิน ' + OTP_TRIES + ' ครั้ง — กดขอรหัสใหม่'); }
  if (otpHash_(String(code || '').replace(/\D/g, ''), email) !== v.h) { v.n++; C.put(k, JSON.stringify(v), Math.max(1, Math.round((v.x - Date.now()) / 1000))); Utilities.sleep(500); throw new Error('รหัสไม่ถูกต้อง (เหลือ ' + (OTP_TRIES - v.n) + ' ครั้ง)'); }
  C.remove(k);
  return v.extra;
}

// ── public: before signing in ──
function authInfo() { var c = authCfg_(); return { on: c.on, approve: true, domains: [], days: c.days, art: artVer_() }; }
function authAdminUser_(u) {
  var a = admUsers_().filter(function (x) { return x.u === String(u).toLowerCase(); })[0];
  return a ? { e: 'admin:' + a.u, n: a.n, d: 'Admin', st: 'active', admin: true } : null;
}
// id = e-mail, or an Admin user name (sheet Settings) → { token, expires, user, admin?: {token,user,name,names} } · { first: true } · { err }
function authLogin(id, pass, remember, device, newPass) {
  var raw = String(id || '').trim(), C = CacheService.getScriptCache();
  if (!raw || !pass) return { err: 'กรอกอีเมลและรหัสผ่าน' };
  if (raw.indexOf('@') < 0) {                                    // Admin account
    var r = adminLogin(raw, pass, newPass);
    if (!r || r.err || r.first) return r || { err: 'เข้าสู่ระบบไม่สำเร็จ' };
    var au = authAdminUser_(r.user), s = sesNew_(au, !!remember, device);
    audit_([['User', 'เข้าสู่ระบบ', '', au.n + ' (Admin)']]);
    return { token: s.token, expires: s.expires, user: authPub_(au), admin: r, boot: authBoot_(au, true) };
  }
  var email = authEmail_(raw); if (!email) return { err: 'รูปแบบอีเมลไม่ถูกต้อง' };
  var fk = 'usrfail_' + email;
  if (Number(C.get(fk) || 0) >= 5) return { err: 'ใส่รหัสผิดเกิน 5 ครั้ง — พักการเข้าสู่ระบบของอีเมลนี้ 15 นาที หรือกด "ลืมรหัสผ่าน"' };
  var u = usrFind_(email);
  var bad = function () { C.put(fk, String(Number(C.get(fk) || 0) + 1), 900); Utilities.sleep(700); return { err: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }; };
  if (!u || !u.h || admHash_(u.s, pass) !== u.h) return bad();
  if (u.st === 'pending') return { err: 'บัญชีนี้รอ Admin อนุมัติ — แจ้ง Admin ของระบบเพื่อเปิดใช้งาน' };
  if (u.st !== 'active') return { err: 'บัญชีนี้ถูกระงับการใช้งาน — ติดต่อ Admin' };
  C.remove(fk);
  withLock_(function () { var x = usrFind_(email); if (x) { x.t = nowStr_(); usrWrite_(x); } });
  var ses = sesNew_(u, !!remember, device);
  return { token: ses.token, expires: ses.expires, user: authPub_(u), admin: u.admin ? authAdminInfo_(u.n) : null, boot: authBoot_(u, !!u.admin) };
}
// → { pending: true, name, email } — the account is made at once with status "pending"; an Admin approves it
// (ตั้งค่าระบบ → 👤 บัญชีผู้ใช้งาน) and the Admin e-mail gets a note. No e-mail goes to the applicant.
var REG_PER_HOUR = 20;
function authRegisterStart(email, name, dept, pass) {
  email = authEmail_(email); name = authName_(name); dept = String(dept || '').replace(/[^\w .-]/g, '').substring(0, 20);
  if (!email) return { err: 'รูปแบบอีเมลไม่ถูกต้อง' };
  if (!name) return { err: 'กรอกชื่อที่ใช้ในระบบ เช่น S.Somchai' };
  try { authPassCheck_(pass, email, name); } catch (e) { return { err: e.message }; }
  var C = CacheService.getScriptCache(), hk = 'reg_n_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMddHH'), nh = Number(C.get(hk) || 0);
  if (nh >= REG_PER_HOUR) return { err: 'มีผู้สมัครจำนวนมากในชั่วโมงนี้ กรุณาลองใหม่ภายหลัง' };
  var salt = Utilities.getUuid().replace(/-/g, ''), hash = admHash_(salt, pass), why = '';
  var u = withLock_(function () {
    var ex = usrFind_(email);
    if (ex && ex.st !== 'rejected') { why = ex.st === 'pending' ? 'อีเมลนี้สมัครไว้แล้ว รอ Admin อนุมัติ' : 'อีเมลนี้มีบัญชีอยู่แล้ว — ใช้ "ลืมรหัสผ่าน" ถ้าจำรหัสไม่ได้'; return null; }
    return usrWrite_({ row: ex ? ex.row : 0, e: email, n: name, d: dept, st: 'pending', s: salt, h: hash, c: nowStr_(), t: '' });
  });
  if (!u) return { err: why };
  C.put(hk, String(nh + 1), 3700);
  audit_([['User', 'สมัครใช้งาน', '', u.n + ' <' + u.e + '> — รอ Admin อนุมัติ']]);
  try { authNotifyReg_(u); } catch (e) { errLog_(e, 'authNotifyReg_'); }
  return { pending: true, name: u.n, email: u.e };
}
// one short e-mail to the Admin(s) per new sign-up
function authNotifyReg_(u) {
  var to = authNotifyTo_(); if (!to.length) return;
  var url = ''; try { url = ScriptApp.getService().getUrl(); } catch (e) {}
  var pend = 0; try { pend = usrAll_().filter(function (x) { return x.st === 'pending'; }).length; } catch (e) {}
  var subject = '[DAIHEN Helpdesk] ผู้สมัครใหม่รออนุมัติ: ' + u.n + ' (' + (u.d || '-') + ')';
  var body = 'มีผู้สมัครใช้งานใหม่ รอ Admin อนุมัติ\nชื่อ: ' + u.n + '\nอีเมล: ' + u.e + '\nหน่วยงาน: ' + (u.d || '-') + '\nเวลา: ' + u.c +
    '\nรออนุมัติทั้งหมด: ' + pend + ' คน\n\nอนุมัติที่ ตั้งค่าระบบ → 👤 บัญชีและสิทธิ์ → บัญชีผู้ใช้งาน' + (url ? '\n' + url : '');
  var html = '<div style="font-family:Tahoma,Arial,sans-serif;max-width:480px;margin:auto;color:#141413"><div style="background:#0093d8;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:700">DAIHEN ELECTRIC · Online Helpdesk</div>' +
    '<div style="border:1px solid #d9e2ea;border-top:0;border-radius:0 0 10px 10px;padding:18px"><p style="margin-top:0"><b>มีผู้สมัครใช้งานใหม่ รอ Admin อนุมัติ</b></p>' +
    '<table style="font-size:14px;border-collapse:collapse">' + [['ชื่อ', u.n], ['อีเมล', u.e], ['หน่วยงาน', u.d || '-'], ['เวลา', u.c], ['รออนุมัติทั้งหมด', pend + ' คน']].map(function (r) { return '<tr><td style="padding:3px 12px 3px 0;color:#5b6876">' + r[0] + '</td><td style="padding:3px 0"><b>' + esc_(r[1]) + '</b></td></tr>'; }).join('') + '</table>' +
    '<p style="color:#5b6876;font-size:13px">อนุมัติ / ปฏิเสธ ที่ ตั้งค่าระบบ → 👤 บัญชีและสิทธิ์ → บัญชีผู้ใช้งาน</p>' + (url ? '<p><a href="' + esc_(url) + '" style="display:inline-block;background:#cc785c;color:#fff;padding:9px 16px;border-radius:8px;text-decoration:none">เปิดระบบ</a></p>' : '') + '</div></div>';
  var res = 'ส่งแล้ว';
  try { MailApp.sendEmail({ to: to.join(','), subject: subject, name: 'DAIHEN Online Helpdesk', body: body, htmlBody: html }); } catch (e) { res = 'ส่งไม่สำเร็จ: ' + e.message; }
  try { logMail_('register', u.e, to.join(','), subject, res, ''); } catch (e) {}
}
// pages from before this version (a code was already e-mailed): the account still only waits for an Admin
function authRegisterVerify(email, code, remember, device) {
  email = authEmail_(email); if (!email) return { err: 'รูปแบบอีเมลไม่ถูกต้อง' };
  var x; try { x = otpCheck_('reg', email, code); } catch (e) { return { err: e.message }; }
  var auto = false;                                              // every account waits for an Admin now
  var u = withLock_(function () {
    var ex = usrFind_(email); if (ex && ex.st !== 'rejected') return null;
    return usrWrite_({ row: ex ? ex.row : 0, e: email, n: x.n, d: x.d, st: auto ? 'active' : 'pending', s: x.s, h: x.h, c: nowStr_(), t: auto ? nowStr_() : '' });
  });
  if (!u) return { err: 'อีเมลนี้มีบัญชีอยู่แล้ว' };
  audit_([['User', 'สมัครใช้งาน', '', u.n + ' <' + u.e + '>' + (auto ? '' : ' — รอ Admin อนุมัติ')]]);
  if (!auto) return { pending: true, name: u.n };
  var s = sesNew_(u, !!remember, device);
  return { token: s.token, expires: s.expires, user: authPub_(u), boot: authBoot_(u, !!u.admin) };
}
// always answers the same way, so the form cannot be used to find out who has an account
function authForgotStart(email) {
  email = authEmail_(email); if (!email) return { err: 'รูปแบบอีเมลไม่ถูกต้อง' };
  var u = usrFind_(email);
  if (u && u.st === 'active') { try { otpSend_('pw', email, u.n); } catch (e) { return { err: e.message }; } }
  else Utilities.sleep(900);
  return { sent: true, email: email, minutes: OTP_MIN };
}
function authForgotReset(email, code, pass, remember, device) {
  email = authEmail_(email); if (!email) return { err: 'รูปแบบอีเมลไม่ถูกต้อง' };
  var u0 = usrFind_(email);
  try { authPassCheck_(pass, email, u0 && u0.n); } catch (e) { return { err: e.message }; }
  try { otpCheck_('pw', email, code); } catch (e) { return { err: e.message }; }
  var u = withLock_(function () { var x = usrFind_(email); if (!x || x.st !== 'active') return null; x.s = Utilities.getUuid().replace(/-/g, ''); x.h = admHash_(x.s, pass); x.t = nowStr_(); return usrWrite_(x); });
  if (!u) return { err: 'ไม่พบบัญชีที่ใช้งานได้ของอีเมลนี้' };
  sesRevoke_(email);
  CacheService.getScriptCache().remove('usrfail_' + email);
  audit_([['User', 'ตั้งรหัสผ่านใหม่ (ลืมรหัสผ่าน)', '', u.n + ' <' + u.e + '>']]);
  var s = sesNew_(u, !!remember, device);
  return { token: s.token, expires: s.expires, user: authPub_(u), boot: authBoot_(u, !!u.admin) };
}
// → { user, cfg } for a valid session · { none: true }
function authMe(tok) {
  var v = authSession_(tok); if (!v) return { none: true, on: authCfg_().on };
  var m = {}, pr = v.a ? priceAll_() : {}; if (!v.a) { try { var x = usrFind_(v.e); m = x && x.m || {}; pr = x && x.p || {}; } catch (e) { errLog_(e, 'authMe menus'); } }   // the menus this person may see (kept with the account in the browser)
  return { user: { email: v.e, name: v.n, dept: v.d, admin: !!v.a, role: v.a ? 'admin' : v.r || 'user', menus: m, price: pr }, admin: v.a ? authAdminInfo_(v.n) : null, on: authCfg_().on };
}

// ── signed in ──
function authLogout(tok, all) {
  var v = __user || authSession_(tok); if (!v) return { ok: true };
  if (all) sesRevoke_(v.e); else {
    var h = sesHash_(tok);
    withLock_(function () {
      var s = sesSheet_(), n = s.getLastRow() - 1; if (n < 1) return;
      var rows = s.getRange(2, 1, n, 1).getValues(); for (var i = 0; i < rows.length; i++) if (rows[i][0] === h) { s.deleteRow(i + 2); break; }
    });
    CacheService.getScriptCache().remove('ses_' + h);
  }
  return { ok: true };
}
function authChangePassword(tok, oldPass, newPass) {
  var v = __user || authSession_(tok); if (!v) throw new Error('AUTH_REQUIRED: กรุณาเข้าสู่ระบบ');
  if (v.a) return { err: 'บัญชี Admin เปลี่ยนรหัสที่ ตั้งค่าระบบ → บัญชี Admin' };
  var u = usrFind_(v.e); if (!u || admHash_(u.s, oldPass) !== u.h) { Utilities.sleep(700); return { err: 'รหัสผ่านเดิมไม่ถูกต้อง' }; }
  try { authPassCheck_(newPass, u.e, u.n); } catch (e) { return { err: e.message }; }
  withLock_(function () { var x = usrFind_(v.e); x.s = Utilities.getUuid().replace(/-/g, ''); x.h = admHash_(x.s, newPass); usrWrite_(x); });
  sesRevoke_(v.e, tok);
  audit_([['User', 'เปลี่ยนรหัสผ่าน', '', u.n + ' <' + u.e + '>']]);
  return { ok: true };
}
function authProfile(tok, name, dept) {
  var v = __user || authSession_(tok); if (!v || v.a) throw new Error('AUTH_REQUIRED: กรุณาเข้าสู่ระบบ');
  name = authName_(name); if (!name) return { err: 'กรอกชื่อ' };
  var u = withLock_(function () { var x = usrFind_(v.e); x.n = name; x.d = String(dept || '').replace(/[^\w .-]/g, '').substring(0, 20); return usrWrite_(x); });
  sesRevoke_(v.e, tok); CacheService.getScriptCache().remove('ses_' + sesHash_(tok));
  return { ok: true, user: authPub_(u) };
}

// ── Admin ──
function authUsers(token) {
  requireAdmin_(token);
  return { cfg: authCfg_(), notifyTo: authNotifyTo_(), users: usrAll_().map(function (u) { return { email: u.e, name: u.n, dept: u.d, status: u.st, role: u.role, created: u.c, last: u.t, menus: u.m || {}, price: u.p || {} }; }) };
}
// act: approve | disable | enable | reject | delete | reset (→ temporary password) | signout | admin | user | viewer (role)
function authUserAction(token, email, act) {
  requireAdmin_(token); email = authEmail_(email); if (!email) throw new Error('อีเมลไม่ถูกต้อง');
  var temp = '';
  var u = withLock_(function () {
    var x = usrFind_(email); if (!x) return null;
    if (act === 'delete') { usrSheet_().deleteRow(x.row); return x; }
    if (act === 'approve' || act === 'enable') x.st = 'active';
    else if (act === 'disable') x.st = 'disabled';
    else if (act === 'reject') x.st = 'rejected';
    else if (act === 'admin' || act === 'user' || act === 'viewer') x.role = act;
    else if (act === 'reset') { temp = 'Dh' + Math.random().toString(36).slice(2, 7) + Math.floor(10 + Math.random() * 89); x.s = Utilities.getUuid().replace(/-/g, ''); x.h = admHash_(x.s, temp); }
    else if (act !== 'signout') throw new Error('คำสั่งไม่ถูกต้อง');
    return usrWrite_(x);
  });
  if (!u) throw new Error('ไม่พบผู้ใช้ ' + email);
  if (act !== 'approve' && act !== 'enable') sesRevoke_(email);
  audit_([['Admin', { approve: 'อนุมัติผู้ใช้', disable: 'ระงับผู้ใช้', enable: 'เปิดใช้ผู้ใช้', reject: 'ปฏิเสธผู้สมัคร', delete: 'ลบผู้ใช้', reset: 'รีเซ็ตรหัสผ่านผู้ใช้', signout: 'ออกจากระบบทุกเครื่อง (ผู้ใช้)', admin: 'ตั้งเป็น Admin', user: 'เปลี่ยนเป็นผู้ใช้ทั่วไป (สั่งของได้)', viewer: 'ตั้งเป็นผู้ดู (สั่งของไม่ได้)' }[act], '', u.n + ' <' + u.e + '>']]);
  var out = authUsers(token); if (temp) out.temp = temp; return out;
}
// Admin: one person's menu overrides { id: 1 | 0 } — only what differs from the default for everybody (Settings → เมนู).
// The person gets them with the account on the next page load / sign-in; nobody is signed out.
function authUserMenus(token, email, menus, price) {
  requireAdmin_(token); email = authEmail_(email); if (!email) throw new Error('อีเมลไม่ถูกต้อง');
  var m = usrMenus_(JSON.stringify(menus || {})), p = price == null ? null : usrPrice_(JSON.stringify(price));   // price left out = unchanged
  if (Object.keys(m).length > 80) throw new Error('รายการเมนูมากเกินไป');
  var u = withLock_(function () { var x = usrFind_(email); if (!x) return null; x.m = m; if (p) x.p = p; return usrWrite_(x); });
  if (!u) throw new Error('ไม่พบผู้ใช้ ' + email);
  try { CacheService.getScriptCache().put('prc_' + email, JSON.stringify(u.p || {}), 21600); } catch (e) {}   // takes effect on this person's next call
  var pk = Object.keys(u.p || {});
  audit_([['Admin', 'ตั้งเมนูรายผู้ใช้', '', u.n + ' <' + email + '> · ' + (Object.keys(m).length ? Object.keys(m).map(function (k) { return k + (m[k] ? ' เปิด' : ' ปิด'); }).join(', ') : 'ใช้ค่าเริ่มต้น') +
    ' · ดูราคา: ' + (pk.length ? pk.join(', ') : 'ไม่มี')]]);
  return authUsers(token);
}
function authSaveCfg(token, c) {
  requireAdmin_(token); c = c || {};
  var nt = emailList_(String(c.notify || '').toLowerCase()).filter(function (e) { return !!authEmail_(e); });
  if (String(c.notify || '').trim() && !nt.length) throw new Error('อีเมลแจ้งผู้สมัครใหม่ไม่ถูกต้อง');
  var v = { on: c.on !== false, domains: '', approve: true, days: Math.min(90, Math.max(1, Number(c.days) || 30)), notify: nt.slice(0, 10).join(', ') };
  schedProp_('AUTH_CFG', JSON.stringify(v));
  audit_([['Admin', 'ตั้งค่าการเข้าสู่ระบบ', '', JSON.stringify(v)]]);
  return authUsers(token);
}

// Start-up data sent with the sign-in answer. With sign-in on, doGet puts no data into the page source, so these
// first calls would otherwise each be a separate round trip right after signing in; the page answers them locally
// (zqBootLate in index.html). Version stamps first, so the conflict checks stay safe. The user is known here (the
// password was just checked), so the role-dependent first screen goes too: cases, My Day, the menu badges.
var BOOT_FNS = ['getPulse', 'getSettings', 'getSchedules', 'getPublicTemplates', 'getIssues', 'getMyDay',
  'getBomSummary', 'getStockAlertSummary', 'getOrderAgeSummary', 'getOrderTrackSummary', 'getNotify'];
function authBoot_(u, admin) {
  var t0 = Date.now(), r = {}, v = null, keep = __user, tok = admin ? 'session' : '';
  __user = { e: u && u.e || '', n: u && u.n || '', d: u && u.d || '', a: admin ? 1 : 0 };
  try {
    try { v = getDataVers(); } catch (e) { errLog_(e, 'Auth:345'); }
    var F = { getSettings: function () { return bootCfg_().settings; }, getSchedules: schedCached_, getPublicTemplates: function () { return bootCfg_().templates; },
      getIssues: function () { return getIssues(tok); }, getMyDay: function () { return getMyDay(tok); } };
    BOOT_FNS.forEach(function (n) { if (Date.now() - t0 > 12000) return; try { r[n] = (F[n] || globalThis[n])(); } catch (e) { console.warn('authBoot_ ' + n, e); } });
  } finally { __user = keep; }
  perf_('authBoot_ ' + Object.keys(r).length, t0);
  return { r: r, v: v };
}

// The sign-in page asks for this as soon as it opens: it wakes the script and fills the server caches (the same
// reads authBoot_ makes, for both roles) while the person types, so the sign-in answer comes back from warm caches.
// Nothing comes back to the page — before signing in, no data leaves the server. At most once per 3 minutes for
// everybody, a 20 s budget, never in the way of authLogin (its own execution; a busy lock just skips).
function authWarm() {
  var C = CacheService.getScriptCache(); if (C.get('auth_warm')) return { ok: 1, skip: 1 };
  var L = LockService.getScriptLock(); if (!L.tryLock(50)) return { ok: 1, skip: 1 };
  try { if (C.get('auth_warm')) return { ok: 1, skip: 1 }; C.put('auth_warm', '1', 180); } finally { L.releaseLock(); }
  var t0 = Date.now(), n = 0;
  [false, true].forEach(function (admin) { if (Date.now() - t0 > 20000) return; try { n += Object.keys(authBoot_({}, admin).r).length; } catch (e) { console.warn('authWarm', e); } });
  perf_('authWarm ' + n, t0);
  return { ok: 1 };
}

