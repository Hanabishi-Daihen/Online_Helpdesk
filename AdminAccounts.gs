/**
 * Admin accounts — sign-in, own passwords, one-time setup codes, the shared ADMIN_PASSCODE switch.
 * (Split out of Code.gs — every .gs file shares one global scope, so nothing else changes.)
 */
// ── admin ───────────────────────────────────────────────────────────
// Admin accounts: user + own password + display name (the name shown as assignee, in chat and in the audit log).
// Stored in sheet Settings from A13 (header) / A14 down: A User · B display name · C new password (typed by hand,
// optional) · D salt · E password hash · F last sign-in. The password itself is never kept: a password typed in column C
// works once, is turned into D/E at that sign-in and C is cleared. A row with nothing in C/E has no password yet: the
// first sign-in uses the shared ADMIN_PASSCODE once and must set a personal password in the same step.
var ADMIN_SEED = [['premwit', 'C.Premwit'], ['panudech', 'J.Panudech'], ['thutchanon', 'S.Thutchanon'], ['nuttapol', 'P.Nuttapol'], ['panuwat', 'P.Panuwat']];
var ADM_FAIL_MAX = 5, ADM_FAIL_SEC = 900, ADM_PASS_MIN = 8;
function admKey_(u) { return String(u == null ? '' : u).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').substring(0, 30); }
var ADM_ROW = 13, ADM_MAX = 30, ADM_HEAD = ['User', 'ชื่อที่แสดง', 'รหัสผ่านใหม่ (พิมพ์ได้ — ระบบเข้ารหัสแล้วลบให้ตอนเข้าใช้)', 'Salt', 'Password hash (ห้ามแก้)', 'เข้าใช้ล่าสุด'];
function admUsers_() {
  var sh = sheet_(CONFIG.SETTINGS), v = sh.getRange(ADM_ROW + 1, 1, ADM_MAX, 6).getDisplayValues(), list = [], seen = {};
  v.forEach(function (r) {
    var u = admKey_(r[0]); if (!u || seen[u]) return; seen[u] = 1;
    list.push({ u: u, n: String(r[1] || '').trim() || u, p: String(r[2] || ''), s: String(r[3] || ''), h: String(r[4] || ''), t: String(r[5] || '') });
  });
  if (list.length) return list;
  // first run: move accounts kept in Script Properties (earlier version) into the sheet, otherwise the 5 starting accounts
  var P = PropertiesService.getScriptProperties(), old = null;
  try { old = JSON.parse(P.getProperty('ADMIN_USERS') || 'null'); } catch (e) {}
  list = Array.isArray(old) && old.length ? old.map(function (a) { return { u: a.u, n: a.n, p: '', s: a.s || '', h: a.h || '', t: a.t || '' }; })
    : ADMIN_SEED.map(function (x) { return { u: x[0], n: x[1], p: '', s: '', h: '', t: '' }; });
  admSave_(list);
  if (old) P.deleteProperty('ADMIN_USERS');
  return list;
}
function admSave_(list) {
  var sh = sheet_(CONFIG.SETTINGS), rows = list.slice(0, ADM_MAX).map(function (a) { return [a.u, a.n, a.p || '', a.s || '', a.h || '', a.t || '']; });
  while (rows.length < ADM_MAX) rows.push(['', '', '', '', '', '']);
  var rg = sh.getRange(ADM_ROW, 1, ADM_MAX + 1, 6); fmtText_(rg); rg.setValues([ADM_HEAD].concat(rows));
  try { sh.getRange(ADM_ROW, 1, 1, 6).setFontWeight('bold').setBackground('#efe9de'); } catch (e) {}
}
function admHash_(salt, pass) {
  var h = salt + '|' + String(pass);
  for (var i = 0; i < 300; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + h, Utilities.Charset.UTF_8));
  return h;
}
function admPassCheck_(pw, a) {
  pw = String(pw == null ? '' : pw);
  if (pw.length < ADM_PASS_MIN || pw.length > 64) throw new Error('รหัสผ่านต้องยาว ' + ADM_PASS_MIN + '–64 ตัวอักษร');
  if (pw === String(PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE') || '')) throw new Error('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเริ่มต้น');
  if (pw.toLowerCase() === a.u || pw.toLowerCase() === String(a.n).toLowerCase()) throw new Error('รหัสผ่านต้องไม่ซ้ำกับชื่อผู้ใช้');
  return pw;
}
function admSetPass_(a, pw) { a.s = Utilities.getUuid().replace(/-/g, ''); a.h = admHash_(a.s, pw); a.p = ''; }
function admTokens_(u, add) {                          // tokens of one account, so removing it / resetting its password signs it out
  var c = CacheService.getScriptCache(), k = 'admtok_' + u, list = [];
  try { list = JSON.parse(c.get(k) || '[]') || []; } catch (e) {}
  if (add) { list.push(add); c.put(k, JSON.stringify(list.slice(-20)), 21600); return; }
  if (list.length) c.removeAll(list.map(function (t) { return 'adm_' + t; }));
  c.remove(k);
}
// ── one-time setup codes: a new / reset Admin account gets its own code (shown once to the Admin who made it) instead of
// the shared ADMIN_PASSCODE. ADM_SHARED_OFF = '1' → the shared passcode no longer opens a first sign-in at all.
var ADM_SETUP_H = 48, ADM_SETUP_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function admSetupAll_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('ADM_SETUP') || '{}') || {}; } catch (e) { return {}; } }
function admSetupPut_(m) { var now = Date.now(); Object.keys(m).forEach(function (k) { if (!m[k] || m[k].exp < now) delete m[k]; }); PropertiesService.getScriptProperties().setProperty('ADM_SETUP', JSON.stringify(m)); }
function admSetupNorm_(c) { return String(c == null ? '' : c).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function admSetupNew_(u) {
  var raw = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''), code = '';
  for (var i = 0; i < 8; i++) code += ADM_SETUP_ABC.charAt(parseInt(raw.substr(i * 3, 3), 16) % ADM_SETUP_ABC.length);
  var m = admSetupAll_(), exp = Date.now() + ADM_SETUP_H * 3600e3; m[u] = { h: admHash_('setup|' + u, code), exp: exp }; admSetupPut_(m);
  return { code: code.substring(0, 4) + '-' + code.substring(4), exp: Utilities.formatDate(new Date(exp), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm') };
}
function admSetupOk_(u, code) { var x = admSetupAll_()[u], c = admSetupNorm_(code); return !!(x && x.exp > Date.now() && c.length === 8 && admHash_('setup|' + u, c) === x.h); }
function admSetupDrop_(u) { var m = admSetupAll_(); if (m[u]) { delete m[u]; admSetupPut_(m); } }
function admSharedOff_() { return PropertiesService.getScriptProperties().getProperty('ADM_SHARED_OFF') === '1'; }
// "control" is written in the code and the tests (anyone who has seen them knows it) → never accepted as the shared passcode
var ADM_WEAK = ['control'];
function admWeak_(p) { return ADM_WEAK.indexOf(String(p || '').trim().toLowerCase()) >= 0; }
// the shared passcode that still opens a first sign-in ('' = none: switched off, not set, or the published default)
function admSharedPass_() { if (admSharedOff_()) return ''; var p = String(PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE') || ''); return admWeak_(p) ? '' : p; }
// every Admin account has its own password → the shared passcode is switched off for good (stays on only when an Admin
// switched it back on by hand: ADM_SHARED_OFF = '0'). New / reset accounts get their own one-time setup code anyway.
function admSharedAuto_(list) {
  var P = PropertiesService.getScriptProperties(), v = P.getProperty('ADM_SHARED_OFF');
  if (v === '1' || v === '0' || !list.length || !list.every(function (a) { return a.h || a.p; })) return false;
  P.setProperty('ADM_SHARED_OFF', '1');
  audit_([['System', 'ปิดรหัสเริ่มต้นร่วม (ADMIN_PASSCODE) อัตโนมัติ', '', 'Admin ทุกบัญชีตั้งรหัสผ่านส่วนตัวแล้ว']]);
  return true;
}
// → { token, user, name, names } · { first: true, name } (must send newPass too) · { err }
function adminLogin(user, pass, newPass) { apiOnly_();
  if (pass === undefined) return '';                  // page from before accounts existed → ask to reload
  var u = admKey_(user), c = CacheService.getScriptCache(), fk = 'admfail_' + u;
  if (!u || pass == null || pass === '') return { err: 'กรอกชื่อผู้ใช้และรหัสผ่าน' };
  if (Number(c.get(fk) || 0) >= ADM_FAIL_MAX) return { err: 'ใส่รหัสผิดเกิน ' + ADM_FAIL_MAX + ' ครั้ง — พักการเข้าสู่ระบบของชื่อนี้ 15 นาที' };
  var fail = function () { c.put(fk, String(Number(c.get(fk) || 0) + 1), ADM_FAIL_SEC); Utilities.sleep(800); return { err: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }; };
  var probe = admUsers_().filter(function (x) { return x.u === u; })[0];
  if (!probe) return fail();
  var typed = !!probe.p, first = !typed && !probe.h;
  if (typed) { if (String(pass) !== probe.p) return fail(); }
  else if (first) {
    if (!admSetupOk_(u, pass)) {                                    // own one-time code first; the shared passcode only while it is still allowed
      if (admSharedOff_()) return fail();
      var real = admSharedPass_();
      if (!real) throw new Error('บัญชีนี้ยังไม่มีรหัสผ่าน — ขอ "รหัสตั้งค่าครั้งแรก" จาก Admin คนอื่น');
      if (String(pass) !== real) return fail();
    }
    if (newPass == null || newPass === '') return { first: true, name: probe.n };
    try { admPassCheck_(newPass, probe); } catch (e) { return { first: true, name: probe.n, err: e.message }; }
  } else if (admHash_(probe.s, pass) !== probe.h) return fail();
  var out = withLock_(function () {
    var list = admUsers_(), a = list.filter(function (x) { return x.u === u; })[0];
    if (!a) return null;
    if (typed) { if (a.p !== String(pass)) return null; admSetPass_(a, String(pass)); }
    else if (first) { if (a.h || a.p) return null; admSetPass_(a, String(newPass)); admSetupDrop_(u); }
    a.t = nowStr_(); admSave_(list);
    try { admSharedAuto_(list); } catch (e) { errLog_(e, 'admSharedAuto_'); }
    return { user: a.u, name: a.n, names: list.map(function (x) { return x.n; }) };
  });
  if (!out) return fail();
  c.remove(fk);
  out.token = Utilities.getUuid();
  c.put('adm_' + out.token, JSON.stringify({ u: out.user, n: out.name }), 21600);
  admTokens_(out.user, out.token);
  __admName = out.name;
  audit_([['Admin', 'เข้าสู่ระบบ Admin', '', first ? 'ตั้งรหัสผ่านส่วนตัวครั้งแรก' : typed ? 'ใช้รหัสที่พิมพ์ในชีต Settings (เข้ารหัสและลบออกจากชีตแล้ว)' : '']]);
  return out;
}
// ── set an Admin password from the Apps Script editor (the script owner; the web page's 8-character rule does not apply) ──
// Easiest: type the password in column C of the account row in sheet Settings (from A14). Or from the editor:
//  A) temporary file in the editor:  function tmpSetAdmin() { setAdminPassword_('premwit', 'your password'); }
//     → select tmpSetAdmin → Run ▶ → then DELETE that file (so the password does not stay in the project)
//  B) Script property SETUP_ADMIN = "user:password" → run setupAdminFromProperty (the property is deleted afterwards)
// The name ends in _ so the web page can never call it (google.script.run cannot reach private functions).
function setAdminPassword_(user, pw) {
  var u = admKey_(user); pw = String(pw == null ? '' : pw);
  if (!u) throw new Error('ไม่ได้ระบุชื่อผู้ใช้');
  if (!pw) throw new Error('ไม่ได้ระบุรหัสผ่าน');
  var name = withLock_(function () {
    var list = admUsers_(), a = list.filter(function (x) { return x.u === u; })[0];
    if (!a) throw new Error('ไม่พบบัญชี ' + u + ' (มี: ' + list.map(function (x) { return x.u; }).join(', ') + ')');
    admSetPass_(a, pw); admSave_(list); return a.n;
  });
  admTokens_(u); try { CacheService.getScriptCache().remove('admfail_' + u); } catch (e) {}
  audit_([['System', 'ตั้งรหัสผ่าน Admin จาก Apps Script editor', '', u + ' (' + name + ')']]);
  console.log('ตั้งรหัสผ่านของ ' + u + ' (' + name + ') แล้ว — เข้าเว็บด้วยชื่อผู้ใช้ ' + u + ' ได้เลย');
  return u;
}
function setupAdminFromProperty() { trustEntry_();
  var P = PropertiesService.getScriptProperties(), raw = String(P.getProperty('SETUP_ADMIN') || ''), i = raw.indexOf(':');
  if (i < 1) throw new Error('ไม่พบ Script property SETUP_ADMIN = user:password');
  try { return setAdminPassword_(raw.substring(0, i), raw.substring(i + 1)); } finally { P.deleteProperty('SETUP_ADMIN'); }
}
// editor helper: every Script property name with its length (values hidden) — the settings page lists only 50
function showScriptProperties() { trustEntry_();
  var P = PropertiesService.getScriptProperties().getProperties(), k = Object.keys(P).sort();
  console.log(k.length + ' properties:\n' + k.map(function (x) { return x + '  (' + String(P[x]).length + ' ตัวอักษร)'; }).join('\n'));
}
function admMe_(token) { try { return JSON.parse(CacheService.getScriptCache().get('adm_' + token) || '{}') || {}; } catch (e) { return {}; } }
// Admin: account list (never the password) · add / rename · remove · reset password · change own password
function getAdminUsers(token) { apiOnly_();
  requireAdmin_(token);
  var S = admSetupAll_(), P = PropertiesService.getScriptProperties(), pc = String(P.getProperty('ADMIN_PASSCODE') || ''), now = Date.now();
  try { admSharedAuto_(admUsers_()); } catch (e) { errLog_(e, 'admSharedAuto_'); }
  return { me: admMe_(token).u || '', min: ADM_PASS_MIN, sharedOff: admSharedOff_(), passcodeSet: !!pc, passcodeWeak: admWeak_(pc), sharedUsable: !!admSharedPass_(),
    users: admUsers_().map(function (a) { var x = S[a.u]; return { user: a.u, name: a.n, hasPass: !!(a.h || a.p), last: a.t || '',
      setupExp: x && x.exp > now && !(a.h || a.p) ? Utilities.formatDate(new Date(x.exp), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm') : '' }; }) };
}
function saveAdminUser(token, user, name) { apiOnly_();
  requireAdmin_(token);
  var u = admKey_(user), n = String(name == null ? '' : name).replace(/[\r\n<>"]/g, ' ').trim().substring(0, 40);
  if (u.length < 3) throw new Error('ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัว (a–z, 0–9, จุด, ขีด)');
  if (!n) throw new Error('กรอกชื่อที่แสดง เช่น C.Premwit');
  var isNew = false;
  withLock_(function () {
    var list = admUsers_(), a = list.filter(function (x) { return x.u === u; })[0];
    if (list.some(function (x) { return x.u !== u && String(x.n).toLowerCase() === n.toLowerCase(); })) throw new Error('ชื่อที่แสดง "' + n + '" มีอยู่แล้ว');
    if (a) { audit_([['Admin', 'แก้ชื่อบัญชี Admin', '', a.u + ': ' + a.n + ' → ' + n]]); a.n = n; }
    else { if (list.length >= ADM_MAX) throw new Error('มีบัญชี Admin ได้สูงสุด ' + ADM_MAX + ' บัญชี'); list.push({ u: u, n: n, p: '', s: '', h: '', t: '' }); audit_([['Admin', 'เพิ่มบัญชี Admin', '', u + ' (' + n + ')']]); isNew = true; }
    admSave_(list);
  });
  var su = isNew ? admSetupFor_(u, n) : null, r = getAdminUsers(token); if (su) r.setup = su;
  return r;
}
function removeAdminUser(token, user) { apiOnly_();
  requireAdmin_(token);
  var u = admKey_(user); if (u === admMe_(token).u) throw new Error('ลบบัญชีที่กำลังใช้อยู่ไม่ได้');
  withLock_(function () {
    var list = admUsers_(), keep = list.filter(function (x) { return x.u !== u; });
    if (keep.length === list.length) throw new Error('ไม่พบบัญชี ' + u);
    if (!keep.length) throw new Error('ต้องเหลือบัญชี Admin อย่างน้อย 1 บัญชี');
    admSave_(keep); audit_([['Admin', 'ลบบัญชี Admin', '', u]]);
  });
  admTokens_(u);
  return getAdminUsers(token);
}
function resetAdminPassword(token, user) { apiOnly_();
  requireAdmin_(token);
  var u = admKey_(user); if (u === admMe_(token).u) throw new Error('บัญชีของตัวเองให้ใช้ "เปลี่ยนรหัสผ่าน"');
  withLock_(function () {
    var list = admUsers_(), a = list.filter(function (x) { return x.u === u; })[0];
    if (!a) throw new Error('ไม่พบบัญชี ' + u);
    a.s = ''; a.h = ''; a.p = ''; admSave_(list); audit_([['Admin', 'รีเซ็ตรหัสผ่าน Admin', '', u + ' (' + a.n + ')']]);
  });
  admTokens_(u); try { CacheService.getScriptCache().remove('admfail_' + u); } catch (e) {}
  var a = admUsers_().filter(function (x) { return x.u === u; })[0], su = admSetupFor_(u, a ? a.n : u), r = getAdminUsers(token); r.setup = su;
  return r;
}
function admSetupFor_(u, n) { var c = admSetupNew_(u); audit_([['Admin', 'ออกรหัสตั้งค่าครั้งแรก', '', u + ' (' + n + ') · ใช้ได้ถึง ' + c.exp]]); return { user: u, name: n, code: c.code, exp: c.exp }; }
// a new code for an account that has no password yet (the old one expired / was lost)
function newAdminSetupCode(token, user) { apiOnly_();
  requireAdmin_(token);
  var u = admKey_(user), a = admUsers_().filter(function (x) { return x.u === u; })[0];
  if (!a) throw new Error('ไม่พบบัญชี ' + u);
  if (a.h || a.p) throw new Error('บัญชีนี้ตั้งรหัสผ่านแล้ว — ถ้าลืมให้กด "รีเซ็ตรหัส"');
  var su = admSetupFor_(u, a.n), r = getAdminUsers(token); r.setup = su; return r;
}
// switch off the shared ADMIN_PASSCODE for first sign-ins (only when no account is left that needs it, or the Admin accepts codes)
function setAdminSharedOff(token, off) { apiOnly_();
  requireAdmin_(token);
  PropertiesService.getScriptProperties().setProperty('ADM_SHARED_OFF', off ? '1' : '0');
  audit_([['Admin', off ? 'ปิดรหัสเริ่มต้นร่วม (ADMIN_PASSCODE)' : 'เปิดรหัสเริ่มต้นร่วม (ADMIN_PASSCODE) อีกครั้ง', '', '']]);
  return getAdminUsers(token);
}
function changeAdminPassword(token, oldPass, newPass) { apiOnly_();
  requireAdmin_(token);
  var u = admMe_(token).u; if (!u) throw new Error('กรุณาเข้าสู่ระบบใหม่');
  withLock_(function () {
    var list = admUsers_(), a = list.filter(function (x) { return x.u === u; })[0];
    if (!a || !(a.p ? a.p === String(oldPass) : a.h && admHash_(a.s, oldPass) === a.h)) { Utilities.sleep(800); throw new Error('รหัสผ่านเดิมไม่ถูกต้อง'); }
    admSetPass_(a, admPassCheck_(newPass, a)); admSave_(list);
    audit_([['Admin', 'เปลี่ยนรหัสผ่านของตัวเอง', '', '']]);
  });
  return true;
}

function saveAllIssues(token, issues, baseVer) { apiOnly_();
  requireAdmin_(token);
  if (baseVer != null) { var cf = verConflict_('ISS', baseVer, verWho_(token)); if (cf) throw new Error('CONFLICT: มีผู้อื่นบันทึกเคสเมื่อ ' + cf + ' หลังจากที่คุณโหลดข้อมูล — กรุณารีเฟรชหน้าแล้วลองใหม่ (ระบบไม่ได้เขียนทับ)'); }
  try { backupRun_('ก่อนเขียนทับ Issues'); } catch (e) { console.warn(e); }
  audit_([['Admin', 'เขียนทับ Issues ทั้งชีต', '', (issues || []).length + ' รายการ']]);
  return withLock_(function () {
    var sh = sheet_(CONFIG.ISSUES, ISSUE_HEADER), dead = issDeleted_();
    issues = (issues || []).filter(function (i) { return dead.indexOf(String(i && i.id || '').trim()) < 0; });   // deleted cases stay deleted
    // archived cases reach the page without their chat → keep the chat already in the sheet (never wipe it)
    var oldChat = {}, lr = sh.getLastRow();
    if (lr > 1) sh.getRange(2, 1, lr - 1, 10).getDisplayValues().forEach(function (r) { if (r[0] && String(r[9] || '').length > 2) oldChat[String(r[0]).trim()] = r[9]; });
    issues.forEach(function (i) {
      var k = String(i && i.id || '').trim();
      if (oldChat[k] && (i._lite || !(i.chat || []).length)) { try { i.chat = JSON.parse(oldChat[k]); } catch (e) {} }
      else if (oldChat[k] && oldChat[k].indexOf('"archived"') >= 0) { try { i.chat = mergeChat_(JSON.parse(oldChat[k]), i.chat || []); } catch (e) {} }
      delete i._lite; delete i.chatN;
    });
    var rows = issues.map(function (i) {
      i.files = persistFiles_(i.files);
      (i.chat || []).forEach(function (m) { if (m.files) m.files = persistFiles_(m.files); });
      return issueToRow_(i);
    });
    ensureIssueCols_(sh);
    sh.clearContents();
    var all = [ISSUE_HEADER].concat(rows);
    var r = sh.getRange(1, 1, all.length, NCOLS);
    fmtText_(r); r.setValues(all);
    issBump_(verWho_(token));
    return true;
  });
}

// NOTE: overwrites the whole sheet. If Q_SchedulesForUpdate is a QUERY()/ImportRange formula sheet, do not use this.
function saveAllSchedules(token, schedules, baseVer) { apiOnly_();
  requireAdmin_(token);
  if (baseVer != null) { var cf = verConflict_('SCHED', baseVer, verWho_(token)); if (cf) throw new Error('CONFLICT: มีการแก้ไข/ซิงค์ตารางงานเมื่อ ' + cf + ' หลังจากที่คุณโหลดข้อมูล — กรุณารีเฟรชหน้าแล้วลองใหม่ (ระบบไม่ได้เขียนทับ)'); }
  try { backupRun_('ก่อนเขียนทับ Schedules'); } catch (e) { console.warn(e); }
  audit_([['Admin', 'เขียนทับ Schedules ทั้งชีต', '', (schedules || []).length + ' รายการ']]);
  return withLock_(function () {
    var sh = sheet_(CONFIG.SCHEDULES);
    var header = ['ID / ชื่องาน (Project)', 'MVA', 'Rating Volt', 'ผู้สั่งซื้อ (Purchaser)', 'ลูกค้า (Customer)',
      'NewDelivery', 'หมายเหตุ', 'ActualPlanDelivery', 'Process', 'Start', 'Finish'];
    var rows = schedules.map(function (s) {
      return [s.id || s.title || '', s.mva || '', s.ratingVolt || '', s.purchaser || '', s.customer || '',
        s.newDelivery || '', s.notes || '', s.actualPlanDelivery || '', s.process || '', s.start || '', s.finish || ''];
    });
    sh.clearContents();
    var all = [header].concat(rows);
    sh.getRange(1, 1, all.length, 11).setValues(all);
    verBump_('SCHED', verWho_(token));
    return true;
  });
}

function saveSettings(token, patch) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    var cur = getSettings();
    ['ui', 'admin', 'emailTemplates'].forEach(function (k) { if (patch[k]) cur[k] = patch[k]; });
    audit_([['Admin', 'แก้ไขการตั้งค่า', '', Object.keys(patch || {}).join(', ')]]);
    var js = JSON.stringify(cur);
    if (js.length > 49000 && cur.ui && cur.ui.logoDataUrl) { delete cur.ui.logoDataUrl; js = JSON.stringify(cur); }
    sheet_(CONFIG.SETTINGS).getRange('A1').setNumberFormat('@').setValue(js);
    bootCfgClear_();
    return js.length <= 49000;
  });
}
