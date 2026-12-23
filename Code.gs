/**
 * Online Helpdesk & Schedule Portal — Google Apps Script backend
 * Deploy: Web app → Execute as: Me → Who has access: Anyone
 * Script properties (Project Settings): ADMIN_PASSCODE = รหัสเริ่มต้นสำหรับตั้งรหัสผ่านส่วนตัวของ Admin ครั้งแรก (ค่า "control" ใช้ไม่ได้ · ปิดเองเมื่อ Admin ทุกบัญชีตั้งรหัสแล้ว) · STOCK_COST_CODE = รหัสดูราคา Item stock (ไม่มีค่าเริ่มต้นในโค้ด)
 */
var CONFIG = {
  SPREADSHEET_ID: '1zJwAM1Cpfpz8-vaMBkjxEhkr2cu2gW6XzpD-en7Kqns',
  DRIVE_FOLDER_ID: '1qA3Mn-NISkI4yWdwDL_mVoP0UEObYRJ7',
  ISSUES: 'Issues',
  SCHEDULES: 'Q_SchedulesForUpdate',
  SETTINGS: 'Settings'
};
var ISSUE_HEADER = ['Issue ID', 'Project', 'Description', 'Reporter', 'Section', 'Category',
  'Files', 'Reported Date', 'Status', 'ChatLog', 'Priority', 'Timestamp', 'Reporter Email', 'Archived', 'Assignee', 'Closed Date', 'Related'];
var NCOLS = ISSUE_HEADER.length;   // 17

// Clickjacking guard: the page may only be framed when Script property ALLOW_EMBED = 1 (e.g. embedded in Google Sites).
function frameMode_() {
  return PropertiesService.getScriptProperties().getProperty('ALLOW_EMBED') === '1'
    ? HtmlService.XFrameOptionsMode.ALLOWALL : HtmlService.XFrameOptionsMode.DEFAULT;
}
function doGet(e) { trustEntry_();
  var ap = (e && e.parameter && e.parameter.ordapprove) || '';
  if (ap) return orderApprovalPage_(ap, (e.parameter.k || ''));     // OrderApproval.gs
  var out = HtmlService.createHtmlOutput(uiPage_())
    .setTitle('Online Helpdesk & Schedule Portal')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(frameMode_());
  var id = (e && e.parameter && e.parameter.issue) || '';
  var tr = (e && e.parameter && e.parameter.track) || '';
  out.append('<script>window.__INIT_ISSUE__=' + JSON.stringify(id).replace(/</g, '\\u003c') +
    ';window.__INIT_TRACK__=' + JSON.stringify(tr).replace(/</g, '\\u003c') + ';</script>');
  // Start-up data rendered into the page: each google.script.run round trip costs ~1 s,
  // so the page answers these first calls locally instead (see bootCall in index.html).
  var t0 = Date.now(), boot = {}, vers = null;
  try { vers = getDataVers(); } catch (e) { errLog_(e, 'Code:36'); }                      // read before the data → conflict checks stay safe
  // cached copies (bootCfg_ / schedCached_) → usually no spreadsheet is opened here; getPulse lets the first page loads keep their cache
  // with sign-in on, the page source carries no data (it is readable before signing in) — only the URL and the version stamps
  var authOn = true; try { authOn = authCfg_().on; } catch (e) { errLog_(e, 'Code:39'); }
  (authOn ? [['getAppUrl', getAppUrl], ['getPulse', getPulse], ['authInfo', authInfo]] :
  [['getAppUrl', getAppUrl], ['getSettings', function () { return bootCfg_().settings; }], ['getSchedules', schedCached_],
   ['getPublicTemplates', function () { return bootCfg_().templates; }], ['getPulse', getPulse], ['authInfo', authInfo]])
    .forEach(function (f) { try { boot[f[0]] = f[1](); } catch (e) { console.warn(f[0], e); } });
  out.append('<script>window.__ZQ_BOOT__=' + JSON.stringify({ t: Date.now(), r: boot, v: vers }).replace(/</g, '\\u003c') + ';</script>');
  perf_('doGet boot', t0);
  return out;
}

// The page is kept in parts: index.html is the shell, each <!--@include ui_x--> line is replaced by the file ui_x.html
// (plain text, no templating — the browser gets exactly the one page it always did). Parts: ui_login_art / ui_login_3d (sign-in theme), ui_auth (sign-in),
// ui_core, ui_stock, ui_bom, ui_settings, ui_order, ui_stockalert (the app script), ui_css, ui_schedpdf.
// Read raw (createTemplateFromFile + getRawContent, never evaluated): a part is a piece of a <script>, not a page,
// so createHtmlOutputFromFile would reject it as "malformed HTML". Only the joined page is checked, as before.
function uiRaw_(name) { return HtmlService.createTemplateFromFile(name).getRawContent(); }
function uiPage_() {
  var login = loginTheme_() === '3d' ? 'ui_login_3d' : 'ui_login_art';   // the sign-in theme chosen by the Admin (LoginArt.gs): only that one is sent
  return uiRaw_('index').replace(/<!--@include ([\w-]+)-->/g, function (m, name) { return uiRaw_(name === 'ui_login_art' ? login : name); });
}

// ── helpers ─────────────────────────────────────────────────────────
var __ss = null;                                   // one openById per server call (each call is a fresh execution)
function ss_() { return __ss || (__ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)); }
// handler names of the project's time triggers — ScriptApp.getProjectTriggers() costs ~0.5 s, so read it once per execution
var __trig = null;
function trigHas_(name) { if (!__trig) { __trig = {}; try { ScriptApp.getProjectTriggers().forEach(function (t) { __trig[t.getHandlerFunction()] = 1; }); } catch (e) {} } return !!__trig[name]; }
// timing → Executions log (Apps Script editor → Executions); compare before / after
function perf_(name, t0) { try { console.log('[perf] ' + name + ' ' + (Date.now() - t0) + ' ms'); } catch (e) {} }
// A new sheet has 26 columns; Google counts every cell of the grid (empty ones too) toward the 10-million-cell limit
// of a spreadsheet. Log sheets use 3–15 columns but grow to 100,000s of rows, so drop the unused columns.
function fitCols_(sh, n) {
  try { var m = sh.getMaxColumns(); if (m > n) sh.deleteColumns(n + 1, m - n); } catch (e) { console.warn('fitCols_', e); }
  return sh;
}
function sheet_(name, header) {
  var s = ss_().getSheetByName(name);
  if (!s) { s = ss_().insertSheet(name); if (header) s.appendRow(header); }
  return s;
}
// make sure the Issues sheet has all columns (Archived, Assignee, Closed Date, Related) + headers
function ensureIssueCols_(s) {
  if (s.getMaxColumns() < NCOLS) s.insertColumnsAfter(s.getMaxColumns(), NCOLS - s.getMaxColumns());
  if (s.getLastRow() >= 1) {
    var h = s.getRange(1, 1, 1, NCOLS).getValues()[0], dirty = false;
    for (var i = 13; i < NCOLS; i++) if (!h[i]) { h[i] = ISSUE_HEADER[i]; dirty = true; }
    if (dirty) s.getRange(1, 1, 1, NCOLS).setValues([h]);
  }
}
// ── error log: every caught error that used to vanish is written here (last 40 + count per day) → สุขภาพระบบ ──
var __errN = 0;
function errLog_(e, where) {
  try {
    console.warn('errLog_ ' + where + ': ' + (e && e.stack || e));
    if (++__errN > 15) return;                                     // one bad run never floods the log
    var P = PropertiesService.getScriptProperties(), L = {}; try { L = JSON.parse(P.getProperty('ERR_LOG') || '{}') || {}; } catch (x) { L = {}; }
    var day = nowStr_().substring(0, 10), msg = String(e && e.message || e).substring(0, 140);
    L.d = L.d || {}; L.d[day] = (L.d[day] || 0) + 1;
    Object.keys(L.d).sort().slice(0, -14).forEach(function (k) { delete L.d[k]; });
    L.l = [[nowStr_(), String(where).substring(0, 60), msg]].concat(L.l || []).slice(0, 40);
    var js = JSON.stringify(L); while (js.length > 8500 && L.l.length > 5) { L.l.pop(); js = JSON.stringify(L); }
    P.setProperty('ERR_LOG', js);
  } catch (x) {}
}
function errLogGet_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('ERR_LOG') || '{}') || {}; } catch (e) { return {}; } }
function nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm:ss'); }
function getAppUrl() { apiOnly_(); return ScriptApp.getService().getUrl(); }
function parse_(v) { try { var a = JSON.parse(v); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { throw new Error('ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่นอยู่ กรุณาลองอีกครั้งในไม่กี่วินาที'); }
  if (typeof ordMemoReset_ === 'function') ordMemoReset_();
  try { return fn(); } finally { try { SpreadsheetApp.flush(); } catch (e) {} lock.releaseLock(); }   // writes are visible to others before the lock opens
}
// the token of a signed-in Admin maps to { u: user, n: display name } for 6 h; __admName = who is acting in this call
var __admName = '';
function isAdmin_(token) {
  // signed in with an Admin role (Auth.gs) → Admin for every call, whatever token the page sends
  if (typeof __user !== 'undefined' && __user && __user.a) { __admName = String(__user.n || ''); return true; }
  if (!token) return false;
  var v = CacheService.getScriptCache().get('adm_' + token); if (!v) return false;
  try { var o = JSON.parse(v); if (o && o.n) __admName = String(o.n); } catch (e) {}
  return true;
}
function requireAdmin_(token) { if (!isAdmin_(token)) throw new Error('Admin only: สิทธิ์ Admin หมดอายุหรือยังไม่ได้ปลดล็อค'); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
// Plain-text format. Google Sheets "Tables" refuse a multi-column format change
// ("โปรดเลือกภายในคอลัมน์เดียว…"), so fall back to one column at a time.
function fmtText_(rg) {
  try { rg.setNumberFormat('@'); return; } catch (e) {}
  var sh = rg.getSheet(), r0 = rg.getRow(), c0 = rg.getColumn(), nr = rg.getNumRows(), nc = rg.getNumColumns();
  for (var j = 0; j < nc; j++) { try { sh.getRange(r0, c0 + j, nr, 1).setNumberFormat('@'); } catch (e2) {} }
}
function writeText_(sh, row, col, values) {
  var r = sh.getRange(row, col, 1, values.length);
  fmtText_(r);                      // keep text as-is (no formula / date auto-conversion)
  r.setValues([values]);
}
function rowToIssue_(r) {
  return {
    id: String(r[0]).trim(), project: r[1], description: r[2], reporter: r[3],
    section: r[4] || 'MF', category: r[5] || 'อื่นๆ', files: parse_(r[6]),
    reportedDate: r[7], status: r[8] || 'New', chat: parse_(r[9]),
    priority: r[10] || 'Medium', timestamp: r[11], reporterEmail: r[12] || undefined,
    archived: String(r[13] || '').trim() === '1',
    assignee: r[14] || '', closedDate: r[15] || '',
    related: String(r[16] || '').split(/[,\s]+/).filter(Boolean)
  };
}
function issueToRow_(i) {
  return [i.id, i.project, i.description, i.reporter, i.section, i.category,
    JSON.stringify(i.files || []), i.reportedDate, i.status, chatFit_(i),
    i.priority, i.timestamp, i.reporterEmail || '', i.archived ? '1' : '',
    i.assignee || '', i.closedDate || '', (i.related || []).join(',')];
}

// Move base64 data-URL attachments into the Drive folder; return Drive links.
// Allowlist: only these extensions are accepted, and the MIME type is taken from the extension (never from the client).
var FILE_ALLOW = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff',
  txt: 'text/plain', csv: 'text/csv', log: 'text/plain',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ppt: 'application/vnd.ms-powerpoint',
  zip: 'application/zip', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar',
  dwg: 'application/acad', dxf: 'application/dxf', step: 'application/step', stp: 'application/step',
  igs: 'model/iges', iges: 'model/iges', mp4: 'video/mp4', mov: 'video/quicktime'
};
var FILE_MAX_BYTES = 20 * 1024 * 1024;
function fileExt_(nm) { var m = /\.([A-Za-z0-9]{1,5})$/.exec(nm || ''); return m ? m[1].toLowerCase() : ''; }
function extForMime_(mime) {                          // pasted images often arrive without a usable file name
  for (var k in FILE_ALLOW) if (FILE_ALLOW[k] === mime && k !== 'jpeg' && k !== 'tif') return k;
  return '';
}
function safeFileUrl_(u) { return /^https?:\/\/[^\s"'<>]+$/i.test(String(u || '')); }   // blocks javascript:/data: links
function persistFiles_(files) {
  return (files || []).map(function (f) {
    if (!f || !f.url) return f;
    if (f.url.indexOf('data:') !== 0) {               // already stored: keep only plain http(s) links
      if (!safeFileUrl_(f.url)) throw new Error('ลิงก์ไฟล์แนบไม่ถูกต้อง: ' + String(f.name || '').substring(0, 60));
      return { name: String(f.name || 'file').substring(0, 120), type: String(f.type || '').substring(0, 120), size: f.size,
        url: f.url, thumbnail: safeFileUrl_(f.thumbnail) ? f.thumbnail : null };
    }
    var nm = String(f.name || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').substring(0, 120) || 'file';
    var comma = f.url.indexOf(',');
    if (comma < 0) throw new Error('ไฟล์ "' + nm + '" ไม่ถูกต้อง');
    var ext = fileExt_(nm);
    if (!ext) { ext = extForMime_(f.url.substring(5, comma).split(';')[0].toLowerCase()); if (ext) nm = nm.substring(0, 110) + '.' + ext; }
    if (!FILE_ALLOW[ext]) throw new Error('ไม่อนุญาตให้แนบไฟล์ชนิดนี้: ' + nm + ' (อนุญาต: ' + Object.keys(FILE_ALLOW).join(', ') + ')');
    if ((f.url.length - comma) * 0.75 > FILE_MAX_BYTES) throw new Error('ไฟล์ "' + nm + '" ใหญ่เกิน 20MB');
    f.name = nm;
    var mime = FILE_ALLOW[ext];
    var blob = Utilities.newBlob(Utilities.base64Decode(f.url.substring(comma + 1)), mime, f.name);
    var file = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID).createFile(blob);
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    var id = file.getId();
    return {
      name: f.name, type: mime, size: f.size,
      url: 'https://drive.google.com/file/d/' + id + '/view',
      thumbnail: f.thumbnail ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000' : null
    };
  });
}

// ── reads (public) ──────────────────────────────────────────────────
// ── issues version: bumped on every write; the 60 s poll asks for it first (one cache read)
// and only re-reads the sheet when it changed. The 5-minute bucket still picks up edits made
// directly in the sheet within 5 minutes.
function issVer_() {
  var c = CacheService.getScriptCache(), v = c.get('iss_ver');
  if (!v) { v = PropertiesService.getScriptProperties().getProperty('ISS_VER') || '0'; c.put('iss_ver', v, 21600); }
  return v + ':' + Math.floor(Date.now() / 3e5);
}
function issBump_(who) {
  var v = verBump_('ISS', who || 'u');
  CacheService.getScriptCache().put('iss_ver', v, 21600);
}
// ── data versions: who changed Issues / Schedules since a browser loaded them ──
// Each write stamps a version (ms) and logs [version, writer]. A whole-sheet overwrite is refused
// when anyone other than the same Admin session wrote after the version the browser loaded.
var VER_LOG_MAX = 40;
function verWho_(token) { return token ? 'a:' + String(token).substring(0, 12) : 'u'; }
function verBump_(kind, who) {
  var P = PropertiesService.getScriptProperties(), cur = Number(P.getProperty(kind + '_VER') || 0);
  var v = String(Math.max(Date.now(), cur + 1)), log = [];
  try { log = JSON.parse(P.getProperty(kind + '_VERLOG') || '[]'); } catch (e) {}
  log.push([v, who]); if (log.length > VER_LOG_MAX) log = log.slice(-VER_LOG_MAX);
  P.setProperties((function () { var o = {}; o[kind + '_VER'] = v; o[kind + '_VERLOG'] = JSON.stringify(log); return o; })());
  return v;
}
// '' = no conflict · otherwise the time of the other write
function verConflict_(kind, base, who) {
  var P = PropertiesService.getScriptProperties(), cur = P.getProperty(kind + '_VER') || '0';
  if (String(base) === cur) return '';
  var log = []; try { log = JSON.parse(P.getProperty(kind + '_VERLOG') || '[]'); } catch (e) {}
  var b = Number(base) || 0, after = log.filter(function (x) { return Number(x[0]) > b; });
  var covered = log.length && (Number(log[0][0]) <= b || log.length < VER_LOG_MAX);
  var other = after.filter(function (x) { return x[1] !== who; });
  if (covered && !other.length) return '';
  var t = Number((other[other.length - 1] || [cur])[0]) || Date.now();
  return Utilities.formatDate(new Date(t), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm');
}
// ── data pulse: one cheap call tells every open page what changed ──────────
// Each data source has a version stamp in Script Properties. The browser polls getPulse() every
// 30 s (and when the tab comes back into view) and reloads only the pages whose sources changed.
//   iss   cases            sched  production schedule     stock  Item stock (hash)
//   po    Pending Order    rt     lead time (StockRT)      sa     Stock Alert settings
//   bom   Booking BOM      rs     Stock ช่วยใช้             ord    Order Item list
//   oa    order approvals  odb    DatabaseItemOrder        ntf    notifications (Tracking.gs)
//   doc   FileList (DocSearch.gs)  isb  5-minute bucket: the case list re-reads the sheet to catch edits made by hand
// commit this execution's sheet writes BEFORE the version moves: a page that sees the new version must also see the new
// rows — otherwise it caches the old list under the new version and never reloads (ติดตามใบสั่ง showed 7 while the badge said 8)
function dataBump_(key) { try { SpreadsheetApp.flush(); } catch (e) {} PropertiesService.getScriptProperties().setProperty(key, String(Date.now())); }
function getPulse() { apiOnly_();
  var P = PropertiesService.getScriptProperties().getProperties(), g = function (k) { return String(P[k] || ''); };
  var iv = issVer_().split(':');                                   // iss = real version · isb = 5-minute bucket (only the case list uses it)
  return { iss: iv[0], isb: iv[1] || '', sched: g('SCHED_VER'), stock: g('STOCK_HASH').substring(0, 16), po: g('PO_HASH').substring(0, 16),
    rt: g('RT_HASH').substring(0, 16), sa: g('SA_VER') + '|' + g('SA_CFG').length, bom: g('BOM_VER') + '|' + g('BOM_EXP_VER'),
    rs: g('RS_VER'), ord: g('ORD_VER'), oa: g('ORD_AP_VER'), odb: g('ORD_DB_VER'), ntf: g('NTF_VER'), doc: g('DOC_HASH').substring(0, 16) + '|' + g('DOC_OD_VER') };
}
// browser records these when it loads Issues / Schedules
function getDataVers() { apiOnly_();
  var P = PropertiesService.getScriptProperties();
  return { iss: P.getProperty('ISS_VER') || '0', sched: P.getProperty('SCHED_VER') || '0' };
}
// pre-check before "write everything back" (both sheets)
function checkDataVers(token, vers) { apiOnly_();
  requireAdmin_(token); vers = vers || {};
  var who = verWho_(token), out = {};
  if (vers.iss == null || vers.sched == null) return { nobase: true };
  var a = verConflict_('ISS', vers.iss, who), b = verConflict_('SCHED', vers.sched, who);
  if (a) out.iss = a; if (b) out.sched = b;
  return out;
}
function getIssuesVer() { apiOnly_(); return issVer_(); }
// several small reads in one round trip (each google.script.run call costs ~0.5–1 s before any work starts).
// calls = [[name, args]] run in order → [{ v } | { e }]. Only the read functions below; each keeps its own checks.
var MANY_OK = ['getPulse', 'getDataVers', 'getIssuesVer', 'getIssues', 'getSchedules', 'getBomSummary', 'getStockAlertSummary',
  'getOrderAgeSummary', 'getOrderTrackSummary', 'getNotify', 'getRemainFlags', 'getStockMeta', 'getPendingMeta', 'getOrderApprovalPulse',
  // settings page (Admin): the data-source panels, e-mail roster, Project 360 settings — small reads, one round trip
  'getRtSource', 'getStockSource', 'getPendingSource', 'getScheduleSource', 'getDocSource', 'getShipSource', 'getEmailRoster', 'getP360Cfg'];
function getMany(calls) { apiOnly_();
  var t0 = Date.now(), G = globalThis;
  var out = (Array.isArray(calls) ? calls : []).slice(0, 20).map(function (c) {
    var n = String(c && c[0] || '');
    if (MANY_OK.indexOf(n) < 0 || typeof G[n] !== 'function') return { e: 'not allowed: ' + n };
    try { return { v: G[n].apply(null, Array.isArray(c[1]) ? c[1] : []) }; } catch (e) { return { e: String(e && e.message || e) }; }
  });
  perf_('getMany ' + out.length, t0);
  return out;
}
// Every open browser re-reads the cases when the version or its 5-minute bucket changes (issVer_), so the rows are
// cached under that same stamp: browsers in one 5-minute window share one sheet read. Writes bump the version → new key.
function getIssues(token) { apiOnly_();
  var t0 = Date.now(), admin = isAdmin_(token), key = 'issrows_' + (admin ? 'A' : 'U') + issVer_().replace(/[^\w]/g, '_');
  var hit = ordCacheGet_(key); if (hit) { perf_('getIssues (cache)', t0); return hit; }
  var s = ss_().getSheetByName(CONFIG.ISSUES);
  if (!s || s.getLastRow() < 2) return [];
  ensureIssueCols_(s);
  var rows = s.getRange(2, 1, s.getLastRow() - 1, NCOLS).getDisplayValues();
  if (!admin) rows.forEach(function (r) { r[12] = ''; });   // reporter email: admin only
  // Archived cases travel without their chat (the bulk of the sheet as cases pile up): column 18 = message count.
  // The page loads the full case with getIssueFull when someone opens it.
  rows.forEach(function (r) {
    if (String(r[13] || '').trim() !== '1' || String(r[9] || '').length < 3) return;
    var n = 0; try { n = (JSON.parse(r[9]) || []).length; } catch (e) {}
    r[9] = '[]'; r[17] = String(n || 1);
  });
  ordCachePut_(key, rows, 600);
  perf_('getIssues', t0);
  return rows;
}
// one case with its full chat (archived cases arrive without it, see getIssues)
function getIssueFull(token, id) { apiOnly_();
  var s = ss_().getSheetByName(CONFIG.ISSUES), k = String(id || '').trim(); if (!s || !k || s.getLastRow() < 2) return null;
  var hit = s.getRange(2, 1, s.getLastRow() - 1, 1).createTextFinder(k).matchEntireCell(true).findNext();
  if (!hit) return null;
  var r = s.getRange(hit.getRow(), 1, 1, NCOLS).getDisplayValues()[0];
  if (!isAdmin_(token)) r[12] = '';
  try {                                                              // long conversation: moved messages first, then the rest
    var chat = JSON.parse(r[9] || '[]') || [];
    if (chat.some(function (m) { return m && m.type === 'archived'; })) {
      var bin = ss_().getSheetByName(CHAT_BIN), old = [];
      if (bin && bin.getLastRow() > 1) bin.getRange(2, 1, bin.getLastRow() - 1, 1).createTextFinder(k).matchEntireCell(true).findAll().forEach(function (h) {
        try { old = old.concat(JSON.parse(bin.getRange(h.getRow(), 3).getDisplayValue()) || []); } catch (e) {}
      });
      r[9] = JSON.stringify(old.concat(chat.filter(function (m) { return m && m.type !== 'archived'; })));
    }
  } catch (e) { console.warn('getIssueFull chat', e); }
  return r;
}
function getSchedules() { apiOnly_();
  var s = ss_().getSheetByName(CONFIG.SCHEDULES);
  var rows = !s || s.getLastRow() < 2 ? [] : s.getRange(2, 1, s.getLastRow() - 1, 11).getDisplayValues();
  ordCachePut_(schedCacheKey_(), rows, 600);
  return rows;
}
// page-load copy of the schedule: keyed by SCHED_VER (every save / import / sync bumps it), kept 10 min so
// edits typed straight into the sheet still show within 10 min. The page's reload button reads the sheet.
function schedCacheKey_() { return 'schedrows_' + (PropertiesService.getScriptProperties().getProperty('SCHED_VER') || '0'); }
function schedCached_() { return ordCacheGet_(schedCacheKey_()) || getSchedules(); }
// settings + public templates for doGet (Settings A1, C1, D1, E1): one range read, cached 30 min, cleared on every save
function bootCfg_() {
  var c = CacheService.getScriptCache(), hit = c.get('boot_cfg');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var sh = ss_().getSheetByName(CONFIG.SETTINGS), v = sh ? sh.getRange('A1:E1').getValues()[0] : ['', '', '', '', ''];
  var j = function (x) { try { return x ? JSON.parse(String(x)) : null; } catch (e) { return null; } };
  var out = { settings: j(v[0]) || {}, templates: { issue: j(v[2]), report: j(v[3]), categories: j(v[4]) } };
  try { var js = JSON.stringify(out); if (js.length < 95000) c.put('boot_cfg', js, 1800); } catch (e) {}
  return out;
}
function bootCfgClear_() { try { CacheService.getScriptCache().remove('boot_cfg'); } catch (e) {} }
function getSettings() { apiOnly_();
  var s = ss_().getSheetByName(CONFIG.SETTINGS);
  if (!s) return {};
  try { return JSON.parse(s.getRange('A1').getValue()) || {}; } catch (e) { return {}; }
}

// ── issue writes (public, same openness as the original app) ────────
function nextId_(sh) {
  var year = String(new Date().getFullYear()), max = 0;
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
    var id = String(r[0]);
    if (id.indexOf('ISS-' + year) === 0) max = Math.max(max, parseInt(id.substring(8), 10) || 0);
  });
  issDeleted_().forEach(function (id) { if (id.indexOf('ISS-' + year) === 0) max = Math.max(max, parseInt(id.substring(8), 10) || 0); });   // never reuse a deleted number
  return 'ISS-' + year + ('00' + (max + 1)).slice(-3);
}

function createIssue(issue) { apiOnly_();
  var t0 = Date.now();
  clean_(issue); rateLimit_(issue);
  issue.files = persistFiles_(issue.files);                     // Drive uploads happen outside the lock
  (issue.chat || []).forEach(function (m) { if (m && m.files) m.files = persistFiles_(m.files); });
  var res = withLock_(function () {
    issue.archived = false; issue.assignee = ''; issue.closedDate = ''; issue.related = [];   // admin-only fields
    issue.status = 'New';                                       // a new case always starts as New
    if (!isAdmin_(issue._token)) (issue.chat || []).forEach(function (m) { if (m && String(m.sender || '').trim().toLowerCase() === 'admin') m.sender = 'User'; });
    var tk = issue._token || ''; delete issue._token;
    var sh = sheet_(CONFIG.ISSUES, ISSUE_HEADER), oldId = issue.id;
    ensureIssueCols_(sh);
    var last = sh.getLastRow();
    var ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
    if (!oldId || ids.indexOf(oldId) >= 0 || issDeleted_().indexOf(oldId) >= 0) issue.id = nextId_(sh);
    writeText_(sh, Math.max(last, 1) + 1, 1, issueToRow_(issue));
    issBump_(verWho_(isAdmin_(tk) ? tk : ''));
    return { oldId: oldId, issue: issue };
  });
  try { notifyNew_(issue); } catch (e) { console.warn(e); }      // mail after the lock — never blocks other users
  perf_('createIssue', t0);
  return res;
}

// ── long conversations: a cell holds at most 50,000 characters. Past CHAT_CELL_MAX the oldest messages move to
// sheet ChatArchive (Issue ID · moved at · JSON) and one note stays first in the case: { type:'archived', n, h:[hashes] }.
// getIssueFull puts them back for reading; mergeChat_ never writes a moved message (hash) or a note from a browser again.
var CHAT_CELL_MAX = 40000, CHAT_BIN = 'ChatArchive';
function chatKey_(m) { return [m.sender, m.time, m.message, m.type || '', m.newStatus || ''].join('|'); }
function chatHash_(m) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, chatKey_(m), Utilities.Charset.UTF_8)).substring(0, 10); }
function chatFit_(i) {
  var chat = Array.isArray(i.chat) ? i.chat : [], js = JSON.stringify(chat);
  if (js.length <= CHAT_CELL_MAX || !i.id) return js;
  var note = chat.filter(function (m) { return m && m.type === 'archived'; })[0] || null, keep = chat.filter(function (m) { return m && m.type !== 'archived'; }), moved = [];
  while (keep.length > 10 && JSON.stringify(keep).length > CHAT_CELL_MAX * 0.6) moved.push(keep.shift());
  if (!moved.length) return js;
  var sh = sheet_(CHAT_BIN, ['Issue ID', 'Moved At', 'Messages (JSON)']); fitCols_(sh, 3);
  var rg = sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, 1, 3); fmtText_(rg); rg.setValues([[String(i.id).trim(), nowStr_(), JSON.stringify(moved)]]);
  var n = (note && note.n || 0) + moved.length, h = (note && note.h || []).concat(moved.map(chatHash_));
  note = { sender: 'System', type: 'archived', read: true, time: nowStr_().substring(11, 16), n: n, h: h,
    message: 'ข้อความเก่า ' + n + ' ข้อความ ย้ายไปเก็บแยกแล้ว (เคสคุยยาว) — เปิดเคสเพื่อดูทั้งหมด' };
  i.chat = [note].concat(keep);
  return JSON.stringify(i.chat);
}
function chatMoved_(chat) {                       // hashes of messages already moved to ChatArchive
  var set = {}; (chat || []).forEach(function (m) { if (m && m.type === 'archived') (m.h || []).forEach(function (x) { set[x] = 1; }); });
  return set;
}
function mergeChat_(oldChat, newChat) {
  var key = chatKey_, moved = chatMoved_(oldChat), hasMoved = Object.keys(moved).length > 0;
  var out = oldChat.slice(), map = {};
  out.forEach(function (m, i) { map[key(m)] = i; });
  newChat.forEach(function (m) {
    if (!m || m.type === 'archived' || (hasMoved && moved[chatHash_(m)])) return;   // notes are the server's · moved messages stay moved
    var k = key(m);
    if (k in map) { if (m.read) out[map[k]].read = true; }
    else {
      m.message = String(m.message || '').substring(0, 2000); if (m.files) m.files = persistFiles_(m.files);
      if (__admName && (m.sender === 'Admin' || m.sender === 'System')) m.by = __admName; else delete m.by;   // who in the team (set here, never by the browser)
      map[k] = out.length; out.push(m);
    }
  });
  return out;
}

// Non-admin callers may not post messages as the team (that would also trigger "reply" e-mails),
// and may not add System / status-change entries (the status itself is admin-only).
// Messages already stored (same key as in mergeChat_) pass through untouched so "read" flags still work.
function userChat_(list, oldChat) {
  var key = function (m) { return [m.sender, m.time, m.message, m.type || '', m.newStatus || ''].join('|'); }, have = {};
  (oldChat || []).forEach(function (m) { have[key(m)] = 1; });
  return (Array.isArray(list) ? list : []).filter(function (m) {
    if (!m || typeof m !== 'object') return false;
    if (have[key(m)]) return true;
    return m.sender !== 'System' && m.type !== 'status' && !m.newStatus;
  }).map(function (m) {
    if (!have[key(m)] && String(m.sender || '').trim().toLowerCase() === 'admin') m.sender = 'User';
    return m;
  });
}
function nz_(v) { return v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)); }
// Merge one incoming issue into the stored one (pure function — no sheet access).
function mergeOne_(cur, inc, admin) {
  if (!admin) return mergeUser_(cur, inc);
  var m = {
    id: cur.id, project: inc.project, description: inc.description, reporter: inc.reporter,
    section: inc.section, category: inc.category,
    files: cur.files.length ? cur.files : persistFiles_(inc.files),
    reportedDate: cur.reportedDate, status: inc.status, priority: inc.priority,
    timestamp: cur.timestamp, reporterEmail: inc.reporterEmail || cur.reporterEmail,
    chat: mergeChat_(cur.chat, inc.chat || []),
    archived: admin ? !!inc.archived : cur.archived,
    assignee: admin ? String(inc.assignee || '') : cur.assignee,
    related: admin ? (inc.related || []) : cur.related,
    closedDate: ''
  };
  // Conflict guard: inc._base = the values this client last saw from the server.
  // Fields the client did not touch keep the latest server value; if both sides changed the same field, the first save wins.
  var b = inc._base;
  if (b && typeof b === 'object') {
    var F = ['project', 'description', 'section', 'category', 'status', 'priority'], conf = [];
    if (admin) F = F.concat(['assignee', 'archived', 'related']);
    F.forEach(function (f) {
      var n = nz_(inc[f]), bb = nz_(b[f]), c = nz_(cur[f]);
      if (n === bb) m[f] = cur[f];
      else if (c !== bb && c !== n) { m[f] = cur[f]; conf.push(f); }
    });
    if (conf.length) m._conflicts = conf;
  }
  // real close date: set once when the case first becomes Resolved/Closed, cleared when re-opened
  if (m.status === 'Resolved' || m.status === 'Closed') m.closedDate = cur.closedDate || (admin && inc.closedDate) || nowStr_();
  return m;
}

// Non-admin update: the case itself is read-only — only new chat messages (and "read" flags) are accepted.
// Status, description, priority, reporter, reporter e-mail, files, etc. always keep the stored values,
// so nobody can take over another person's case (or redirect its notification e-mails).
function mergeUser_(cur, inc) {
  var m = JSON.parse(JSON.stringify(cur));
  m.chat = mergeChat_(cur.chat, userChat_(inc.chat || [], cur.chat));
  var F = ['project', 'description', 'reporter', 'section', 'category', 'status', 'priority', 'reporterEmail'], tried = [];
  F.forEach(function (f) { if (inc[f] !== undefined && nz_(inc[f]) !== nz_(cur[f]) && !(f === 'reporterEmail' && !inc[f])) tried.push(f); });
  if (tried.length) m._denied = tried;
  return m;
}

// One read + one write per call (fast even for bulk Archive / bulk status change).
function upsertIssues(list, token) { apiOnly_();
  var t0 = Date.now(), notify = [];
  var out = withLock_(function () {
    var admin = isAdmin_(token);
    var sh = sheet_(CONFIG.ISSUES, ISSUE_HEADER), result = [], appendRows = [], dirty = {}, audits = [];
    ensureIssueCols_(sh);
    var last = sh.getLastRow();
    var all = last > 1 ? sh.getRange(2, 1, last - 1, NCOLS).getDisplayValues() : [];
    var idx = {}, dead = issDeleted_();
    all.forEach(function (r, i) { idx[String(r[0]).trim()] = i; });
    list.forEach(function (inc) {
      if (!(String(inc.id).trim() in idx) && dead.indexOf(String(inc.id).trim()) >= 0) return;   // deleted by Admin → skip
      clean_(inc);
      if (!admin) { inc.archived = false; }           // only admin can archive / restore / assign / link
      var key = String(inc.id).trim();
      if (!(key in idx)) {                             // row removed manually → recreate (admin only)
        if (!admin) throw new Error('ไม่พบเคส ' + key + ' — กรุณารีเฟรชหน้า (ผู้ใช้ทั่วไปสร้างเคสได้จากแบบฟอร์มแจ้งปัญหาเท่านั้น)');
        inc.files = persistFiles_(inc.files);
        idx[key] = all.length; all.push(issueToRow_(inc)); appendRows.push(idx[key]);
        result.push(inc); return;
      }
      var i = idx[key], cur = rowToIssue_(all[i]);
      var m = mergeOne_(cur, inc, admin);
      all[i] = issueToRow_(m);
      if (appendRows.indexOf(i) < 0) dirty[i] = true;
      if (m._denied) { audits.push(['User', 'พยายามแก้ไขเคส (ถูกปฏิเสธ)', m.id, m._denied.join(', ')]); delete m._denied; }
      notify.push([cur, m]); auditDiff_(cur, m, admin, audits); if (m._conflicts) audits.push([admin ? 'Admin' : 'User', 'ชนกันกับผู้อื่น (ใช้ค่าเดิม)', m.id, m._conflicts.join(', ')]);
      result.push(admin ? m : JSON.parse(JSON.stringify(m, function (k, v) { return k === 'reporterEmail' ? undefined : v; })));
    });
    var rows = Object.keys(dirty).map(Number).sort(function (a, b) { return a - b; });
    if (rows.length && rows.length <= 4) {
      rows.forEach(function (i) {
        var full = all[i], row = i + 2;
        writeText_(sh, row, 2, full.slice(1, 7));        // B:G
        writeText_(sh, row, 9, full.slice(8, 11));       // I:K
        writeText_(sh, row, 13, full.slice(12, NCOLS));  // M:Q
      });
    } else if (rows.length) {                            // bulk: write one block
      var lo = rows[0], hi = rows[rows.length - 1], blk = all.slice(lo, hi + 1);
      var rg = sh.getRange(lo + 2, 1, blk.length, NCOLS);
      fmtText_(rg); rg.setValues(blk);
    }
    if (appendRows.length) {
      var first = appendRows[0], blk2 = all.slice(first);
      var rg2 = sh.getRange(first + 2, 1, blk2.length, NCOLS);
      fmtText_(rg2); rg2.setValues(blk2);
    }
    audit_(audits);
    if (rows.length || appendRows.length) issBump_(verWho_(admin ? token : ''));
    return result;
  });
  notify.forEach(function (p) {                          // mails after the lock — a mail problem never blocks saving
    try { notifyChange_(p[0], p[1]); } catch (e) { console.warn(e); }
  });
  perf_('upsertIssues', t0);
  return out;
}

// ── Admin: delete cases for good (test / prank / mistyped reports) ─────────────
// The rows move to sheet DeletedIssues (recycle bin: time, Admin, then the 17 case columns — copy a row back to
// Issues to restore it). Their IDs are remembered (ISS_DELETED, newest 500) so a browser that still shows them
// cannot write them back, and the ID number is never handed out again. Attached files stay in Drive.
var ISS_DEL_MAX = 500, ISS_BIN = 'DeletedIssues';
function issDeleted_() { try { return JSON.parse(schedProp_('ISS_DELETED') || '[]') || []; } catch (e) { return []; } }
function deleteIssues(token, ids) { apiOnly_();
  requireAdmin_(token);
  var want = {};
  (Array.isArray(ids) ? ids : [ids]).slice(0, 200).forEach(function (x) { var k = String(x == null ? '' : x).trim(); if (k) want[k] = 1; });
  if (!Object.keys(want).length) throw new Error('ไม่ได้เลือกเคสที่จะลบ');
  var t0 = Date.now();
  var out = withLock_(function () {
    var sh = sheet_(CONFIG.ISSUES, ISSUE_HEADER); ensureIssueCols_(sh);
    var last = sh.getLastRow(), all = last > 1 ? sh.getRange(2, 1, last - 1, NCOLS).getDisplayValues() : [];
    var hit = [];
    all.forEach(function (r, i) { if (want[String(r[0]).trim()]) hit.push(i); });
    if (!hit.length) return { deleted: [] };
    var bin = sheet_(ISS_BIN, ['Deleted At', 'Deleted By'].concat(ISSUE_HEADER)), stamp = nowStr_(), who = verWho_(token);
    var binRows = hit.map(function (i) { return [stamp, __admName || who].concat(all[i]); });
    var at = Math.max(bin.getLastRow(), 1) + 1, rg = bin.getRange(at, 1, binRows.length, binRows[0].length);
    fmtText_(rg); rg.setValues(binRows);                                     // keep a copy first, then remove
    for (var k = hit.length - 1; k >= 0;) {                                  // bottom-up, contiguous runs in one call
      var end = hit[k], start = end; while (k > 0 && hit[k - 1] === start - 1) { k--; start--; } k--;
      sh.deleteRows(start + 2, end - start + 1);
    }
    var gone = hit.map(function (i) { return String(all[i][0]).trim(); });
    var dead = issDeleted_().filter(function (x) { return gone.indexOf(x) < 0; }).concat(gone);
    schedProp_('ISS_DELETED', JSON.stringify(dead.slice(-ISS_DEL_MAX)));
    audit_(hit.map(function (i) {
      var r = all[i]; return ['Admin', 'ลบเคสถาวร', String(r[0]).trim(), (r[1] || '-') + ' · ' + String(r[2] || '').substring(0, 120) + ' · ผู้แจ้ง ' + (r[3] || '-') + ' (สำเนาอยู่ในชีต ' + ISS_BIN + ')'];
    }));
    issBump_(who);
    return { deleted: gone };
  });
  perf_('deleteIssues ' + out.deleted.length, t0);
  return out;
}

// Admin: connection / permission self-test (run from Settings → ตรวจสอบการเชื่อมต่อ, or from the editor)
function diagnose(token) { apiOnly_();
  requireAdmin_(token);
  return diagnoseRun_();
}
function diagnoseRun_() {
  var out = [];
  try {
    var ss = ss_();
    out.push('✓ เปิดสเปรดชีตได้: ' + ss.getName());
    out.push('แท็บ: ' + ss.getSheets().map(function (x) { return x.getName(); }).join(', '));
    var s = ss.getSheetByName(CONFIG.ISSUES);
    if (!s) out.push('✗ ไม่พบแท็บ "' + CONFIG.ISSUES + '"');
    else {
      out.push('Issues: ' + s.getLastRow() + ' แถวข้อมูล, ตารางกว้าง ' + s.getMaxColumns() + ' คอลัมน์');
      try { ensureIssueCols_(s); out.push('✓ คอลัมน์ครบ ' + NCOLS + ' คอลัมน์'); } catch (e) { out.push('✗ เพิ่มคอลัมน์ไม่ได้: ' + e.message); }
      try { var c = s.getRange(1, 1); c.setValue(c.getValue()); out.push('✓ ทดสอบเขียนลงชีต: ผ่าน'); } catch (e) { out.push('✗ เขียนลงชีตไม่ได้: ' + e.message); }
      try { s.getRange(1, 1, 1, 2).setNumberFormat('@'); out.push('✓ ตั้งรูปแบบข้อความหลายคอลัมน์: ผ่าน'); } catch (e) { out.push('⚠ แท็บ Issues น่าจะเป็น "ตาราง (Table)" ของ Google Sheets — ระบบใช้วิธีสำรองตั้งรูปแบบทีละคอลัมน์ให้แล้ว (' + e.message + ')'); }
      try {
        var p = s.getProtections(SpreadsheetApp.ProtectionType.SHEET).concat(s.getProtections(SpreadsheetApp.ProtectionType.RANGE));
        if (p.length) out.push('⚠ แท็บ Issues มีการป้องกัน (Protected) ' + p.length + ' รายการ');
      } catch (e) {}
    }
  } catch (e) { out.push('✗ เปิดสเปรดชีตไม่ได้: ' + e.message + ' (ตรวจ SPREADSHEET_ID และสิทธิ์แก้ไขของบัญชีที่ Deploy)'); }
  try { DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID).getName(); out.push('✓ โฟลเดอร์ไฟล์แนบ: เข้าถึงได้'); } catch (e) { out.push('✗ เข้าโฟลเดอร์ไฟล์แนบไม่ได้: ' + e.message); }
  return out;
}

// ── validation / anti-spam ──────────────────────────────────────────
function clean_(i) {
  var L = function (v, n) { return String(v == null ? '' : v).substring(0, n); };
  i.project = L(i.project, 200); i.description = L(i.description, 5000);
  i.reporter = L(i.reporter, 100); i.reporterEmail = L(i.reporterEmail, 120);
  i.assignee = L(i.assignee, 80); i.closedDate = L(i.closedDate, 30);
  i.related = (Array.isArray(i.related) ? i.related : []).map(String).filter(function (x) { return /^[A-Za-z0-9-]{3,24}$/.test(x); }).slice(0, 20);
  if ((i.files || []).length > 5) throw new Error('แนบไฟล์ได้สูงสุด 5 ไฟล์ต่อเคส');
  (i.files || []).forEach(function (f) { if (f && f.url && f.url.length > 28000000) throw new Error('ไฟล์ "' + (f.name || '') + '" มีขนาดใหญ่เกินไป (สูงสุด 20MB)'); });
}
function rateLimit_(i) {                       // max 10 new issues / hour per reporter
  var c = CacheService.getScriptCache(), k = 'rl_' + String(i.reporterEmail || i.reporter).toLowerCase().substring(0, 80);
  var n = Number(c.get(k) || 0);
  if (n >= 10) throw new Error('ส่งเคสถี่เกินไป กรุณารอสักครู่');
  c.put(k, String(n + 1), 3600);
}

// ══ Templates for users: issue templates (Settings!C1) + report template (Settings!D1) ══
function readJsonCell_(a1) {
  try { var sh = ss_().getSheetByName(CONFIG.SETTINGS), raw = sh ? String(sh.getRange(a1).getValue() || '') : ''; return raw ? JSON.parse(raw) : null; }
  catch (e) { return null; }
}
function writeJsonCell_(a1, obj) {
  var js = JSON.stringify(obj);
  if (js.length > 45000) throw new Error('ข้อมูลยาวเกินไป (' + js.length + ' ตัวอักษร)');
  sheet_(CONFIG.SETTINGS).getRange(a1).setNumberFormat('@').setValue(js);
  bootCfgClear_();
}
function cleanIssueTpls_(list) {
  var P = { Low: 1, Medium: 1, High: 1, Urgent: 1 }, L = function (v, n) { return String(v == null ? '' : v).substring(0, n); };
  return (Array.isArray(list) ? list : []).map(function (t) {
    return { label: L(t && t.label, 60).trim(), title: L(t && t.title, 200), desc: L(t && t.desc, 2000), cat: L(t && t.cat, 80), pri: P[t && t.pri] ? t.pri : 'Medium', section: L(t && t.section, 80) };
  }).filter(function (t) { return t.label; }).slice(0, 40);
}
function cleanReportTpl_(o) {
  o = o || {}; var r = {}, L = function (v, n) { return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').substring(0, n); };
  ['company', 'title', 'subtitle', 'sign1', 'sign2', 'sign3', 'note', 'docNo'].forEach(function (k) { if (o[k] != null) r[k] = L(o[k], k === 'note' ? 600 : 120); });
  ['showKpi', 'showAnalysis', 'showTable', 'land', 'full', 'logOn', 'showLogo', 'showSign', 'showReporter'].forEach(function (k) { if (typeof o[k] === 'boolean') r[k] = o[k]; });
  return r;
}
function getPublicTemplates() { apiOnly_(); return { issue: readJsonCell_('C1'), report: readJsonCell_('D1'), categories: readJsonCell_('E1') }; }
function cleanNameList_(list) {
  var seen = {}, out = [];
  (Array.isArray(list) ? list : []).forEach(function (v) {
    var t = String(v == null ? '' : v).replace(/[\r\n,]+/g, ' ').trim().substring(0, 60);
    if (t && !seen[t.toLowerCase()] && out.length < 50) { seen[t.toLowerCase()] = 1; out.push(t); }
  });
  return out;
}
function saveCategories(token, list) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () { var L = cleanNameList_(list); if (!L.length) throw new Error('ต้องมีหมวดหมู่อย่างน้อย 1 รายการ'); writeJsonCell_('E1', L); audit_([['Admin', 'แก้ไขหมวดหมู่ปัญหา', '', L.join(', ')]]); return L; });
}   // read by every user
function saveIssueTemplates(token, list) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () { var L = cleanIssueTpls_(list); writeJsonCell_('C1', L); audit_([['Admin', 'แก้ไขแม่แบบปัญหา', '', L.length + ' รายการ']]); return L; });
}
function saveReportTemplate(token, tpl) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () { var R = cleanReportTpl_(tpl); writeJsonCell_('D1', R); audit_([['Admin', 'แก้ไขแม่แบบรายงาน', '', '']]); return R; });
}

// ══ Audit log (sheet AuditLog) ══
function audit_(rows) {
  if (!rows || !rows.length) return;
  try {
    var s = sheet_('AuditLog', ['Time', 'By', 'Action', 'Case', 'Detail']), t = nowStr_();
    var data = rows.map(function (r) { return [t, r[0] === 'Admin' && __admName ? 'Admin · ' + __admName : r[0], r[1], r[2] || '', String(r[3] || '').substring(0, 500)]; });
    var at = s.getLastRow() + 1; s.getRange(at, 1, data.length, 5).setNumberFormat('@').setValues(data);
    if (s.getLastRow() > 20000) s.deleteRows(2, 2000);              // normally moved to Helpdesk_Archive first (Archive.gs, older than 1 year)
  } catch (e) { console.warn(e); }
}
function auditDiff_(cur, m, admin, out) {
  var by = admin ? 'Admin' : 'User';
  if (cur.status !== m.status) out.push([by, 'เปลี่ยนสถานะ', m.id, cur.status + ' → ' + m.status]);
  if ((cur.assignee || '') !== (m.assignee || '')) out.push([by, 'เปลี่ยนผู้รับผิดชอบ', m.id, (cur.assignee || '-') + ' → ' + (m.assignee || '-')]);
  if (!!cur.archived !== !!m.archived) out.push([by, m.archived ? 'ย้ายเข้า Archive' : 'นำออกจาก Archive', m.id, '']);
  if (cur.priority !== m.priority) out.push([by, 'เปลี่ยนความสำคัญ', m.id, cur.priority + ' → ' + m.priority]);
  var ed = ['project', 'description', 'section', 'category'].filter(function (k) { return String(cur[k] || '') !== String(m[k] || ''); });
  if (ed.length) out.push([by, 'แก้ไขรายละเอียด', m.id, ed.join(', ')]);
  var n = (m.chat || []).length - (cur.chat || []).length;
  if (n > 0) out.push([by, 'ข้อความใหม่', m.id, n + ' ข้อความ']);
}
function getAuditLog(token, limit) { trustEntry_();
  requireAdmin_(token);
  var s = ss_().getSheetByName('AuditLog'); if (!s || s.getLastRow() < 2) return [];
  var n = Math.min(Number(limit) || 100, 500), last = s.getLastRow(), from = Math.max(2, last - n + 1);
  return s.getRange(from, 1, last - from + 1, 5).getDisplayValues().reverse();
}

// ══ Backup (daily copy of the whole spreadsheet into Drive, keep 30 days) ══
var BACKUP_KEEP_DAYS = 30;
function backupFolder_() {
  var P = PropertiesService.getScriptProperties(), id = schedProp_('BACKUP_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var parent = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID), it = parent.getFoldersByName('_Helpdesk_Backups');
  var f = it.hasNext() ? it.next() : parent.createFolder('_Helpdesk_Backups');
  schedProp_('BACKUP_FOLDER_ID', f.getId());
  return f;
}
function backupRun_(why) {
  var folder = backupFolder_(), stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd_HHmm');
  var copy = DriveApp.getFileById(CONFIG.SPREADSHEET_ID).makeCopy('Helpdesk_Backup_' + stamp, folder);
  var cut = Date.now() - BACKUP_KEEP_DAYS * 864e5, it = folder.getFiles(), removed = 0;
  while (it.hasNext()) { var f = it.next(); if (f.getId() !== copy.getId() && f.getDateCreated().getTime() < cut) { f.setTrashed(true); removed++; } }
  var info = { time: nowStr_(), name: copy.getName(), url: copy.getUrl(), why: why || 'อัตโนมัติรายวัน', removed: removed };
  schedProp_('LAST_BACKUP', JSON.stringify(info));
  audit_([['System', 'สำรองข้อมูล', '', info.why + ' · ' + info.name]]);
  return info;
}
function dailyBackup() { trustEntry_(); backupRun_('อัตโนมัติรายวัน'); }   // run by a daily trigger
function backupNow(token) { apiOnly_(); requireAdmin_(token); return backupRun_('สั่งสำรองโดย Admin'); }
function listBackups(token) { apiOnly_();
  requireAdmin_(token);
  var it = backupFolder_().getFiles(), out = [];
  while (it.hasNext()) { var f = it.next(); out.push({ name: f.getName(), url: f.getUrl(), t: f.getDateCreated().getTime() }); }
  return out.sort(function (a, b) { return b.t - a.t; }).slice(0, 40);
}


// ── Settings store ────────────────────────────────────────────────────────────────────────────────
// Script Properties are kept for what must be secret or is read on every poll: passwords, data version
// stamps, file hashes, the sync lock. Everything else — settings, source links, "last sync" notes, folder
// and template ids — lives in the sheet "Config" (Key | Value | Updated) so the property list stays short
// (the Apps Script editor cannot add a property by hand once there are 50).
// Reads: memo of this run → script cache (6 h, checked against CFG_VER) → the sheet. A write updates the sheet and changes CFG_VER.
// A key that is not in the sheet yet is still read from Script Properties, so nothing is lost if the move fails.
var CFG_SHEET = 'Config', CFG_DONE = '__MOVED_FROM_PROPERTIES';
var CFG_KEYS = (function () {
  var o = {};
  ('BOM_CFG FC_CFG OA_AGE_CFG ORD_APPROVERS ORD_DUP_CFG P360_CFG RS_CFG DOC_OD ' +
   'SCHED_SRC_URL STOCK_SRC_URL PO_SRC_URL RT_SRC_URL DOC_SRC_URL ' +
   'SCHED_SYNC_HOURS STOCK_SYNC_HOURS PO_SYNC_HOURS RT_SYNC_HOURS DOC_SYNC_HOURS ' +
   'SCHED_SYNC_LAST STOCK_SYNC_LAST PO_SYNC_LAST RT_SYNC_LAST DOC_SYNC_LAST ' +
   'BOM_EXP_LAST LAST_BACKUP SA_MAIL_LAST BOM_SHORT_MAIL PO_POST_LAST STOCK_POST_LAST STOCK_META RS_HIST_START RS_SAVED_AGG ' +
   'BACKUP_FOLDER_ID BOM_EXP_FOLDER_ID ORDER_FOLDER_ID ORDER_TPL_ID ORDER_TPL_SRC ISS_DELETED AUTH_CFG').split(' ').forEach(function (k) { o[k] = 1; });
  return o;
})();
function cfgIs_(k) { return CFG_KEYS[k] === 1 || /^BOM_TPL_/.test(String(k)); }
var __cfg = null;                                             // { map: {key: value}, ok: the sheet could be read }
function cfgSheet_() {
  var s = ss_().getSheetByName(CFG_SHEET);
  if (!s) {
    s = ss_().insertSheet(CFG_SHEET); s.getRange(1, 1, 1, 3).setValues([['Key', 'Value', 'Updated']]).setFontWeight('bold'); s.setFrozenRows(1);
    try { s.getRange(1, 5).setValue('ค่าตั้งค่าของระบบ — ระบบอ่าน/เขียนเอง อย่าลบชีตนี้ และอย่าแก้ด้วยมือถ้าไม่จำเป็น'); } catch (e) {}
  }
  return s;
}
function cfgCachePut_(map) {
  try {
    var s = JSON.stringify(map), n = Math.ceil(s.length / 90000) || 1, o = { cfg_n: String(n) };
    for (var i = 0; i < n; i++) o['cfg_' + i] = s.substring(i * 90000, (i + 1) * 90000);
    CacheService.getScriptCache().putAll(o, 21600);
  } catch (e) { errLog_(e, 'Code:1437'); }
}
function cfgCacheGet_() {
  try {
    var C = CacheService.getScriptCache(), n = Number(C.get('cfg_n') || 0); if (!n) return null;
    var keys = []; for (var i = 0; i < n; i++) keys.push('cfg_' + i);
    var got = C.getAll(keys), s = ''; for (var j = 0; j < n; j++) { if (got['cfg_' + j] == null) return null; s += got['cfg_' + j]; }
    var m = JSON.parse(s); return m && typeof m === 'object' ? m : null;
  } catch (e) { return null; }
}
// CFG_VER (a Script Property) changes on every write; a cached copy is used only while it carries the current stamp,
// so a reader that was half-way through the sheet when someone saved cannot leave an old copy behind
function cfgVer_() { try { return String(PropertiesService.getScriptProperties().getProperty('CFG_VER') || '0'); } catch (e) { return '0'; } }
function cfgCacheDrop_() { try { PropertiesService.getScriptProperties().setProperty('CFG_VER', String(Date.now()) + Math.floor(Math.random() * 1000)); } catch (e) {} }
function cfgRead_() {                                         // sheet → map (the first row of a key wins)
  var s = cfgSheet_(), n = s.getLastRow() - 1, map = {};
  if (n > 0) s.getRange(2, 1, n, 2).getValues().forEach(function (r) { var k = String(r[0] || '').trim(); if (k && !(k in map)) map[k] = String(r[1] == null ? '' : r[1]); });
  return map;
}
function cfgLoad_() {
  if (__cfg) return __cfg;
  var ver = cfgVer_(), hit = cfgCacheGet_(); if (hit && hit.v === ver && hit.m) return (__cfg = { map: hit.m, ok: true });
  try {
    var map = cfgRead_();
    if (!map[CFG_DONE]) map = cfgMove_(map);
    cfgCachePut_({ v: ver, m: map });
    return (__cfg = { map: map, ok: true });
  } catch (e) { console.warn('cfgLoad_', e); return (__cfg = { map: {}, ok: false }); }
}
// one time: copy the movable keys from Script Properties into the sheet, then delete them from the properties
function cfgMove_(map) {
  var P = PropertiesService.getScriptProperties(), all = P.getProperties(), rows = [], moved = [];
  Object.keys(all).sort().forEach(function (k) { if (cfgIs_(k)) { moved.push(k); if (!(k in map)) { rows.push([k, String(all[k]), nowStr_()]); map[k] = String(all[k]); } } });
  rows.push([CFG_DONE, moved.length + ' keys', nowStr_()]); map[CFG_DONE] = moved.length + ' keys';
  var s = cfgSheet_(), r0 = s.getLastRow() + 1, rg = s.getRange(r0, 1, rows.length, 3);
  fmtText_(rg); rg.setValues(rows); SpreadsheetApp.flush();
  moved.forEach(function (k) { try { P.deleteProperty(k); } catch (e) {} });        // only after the sheet has them
  try { audit_([['System', 'ย้ายค่าตั้งค่าไปชีต Config', String(moved.length) + ' keys', moved.join(', ').substring(0, 400)]]); } catch (e) {}
  return map;
}
function cfgGet_(k) {
  var c = cfgLoad_();
  if (c.ok && Object.prototype.hasOwnProperty.call(c.map, k)) return c.map[k] === '' ? null : c.map[k];
  return PropertiesService.getScriptProperties().getProperty(k);          // not moved yet / the sheet could not be read
}
function cfgSet_(k, v) {
  var val = v == null ? '' : String(v);
  if (val.length > 49000) throw new Error('ค่าตั้งค่า ' + k + ' ยาวเกินไป (' + val.length + ' ตัวอักษร)');
  try {
    var s = cfgSheet_(), n = s.getLastRow() - 1, row = 0;
    if (n > 0) { var K = s.getRange(2, 1, n, 1).getValues(); for (var i = 0; i < K.length; i++) if (String(K[i][0]).trim() === k) { row = i + 2; break; } }
    if (!row) { if (v == null) { cfgForget_(k); return; } row = s.getLastRow() + 1; }
    var rg = s.getRange(row, 1, 1, 3); fmtText_(rg); rg.setValues([[k, val, nowStr_()]]);
    cfgForget_(k);
    if (__cfg && __cfg.ok) __cfg.map[k] = val;
    cfgCacheDrop_();
  } catch (e) {                                              // the sheet is not reachable → keep working on Script Properties
    console.warn('cfgSet_ ' + k, e);
    var P = PropertiesService.getScriptProperties(); if (v == null) P.deleteProperty(k); else P.setProperty(k, val);
  }
}
function cfgForget_(k) { try { PropertiesService.getScriptProperties().deleteProperty(k); } catch (e) {} }   // an old copy must not come back
// every setting goes through here: schedProp_(k) reads · schedProp_(k, v) writes · schedProp_(k, null) deletes
function schedProp_(k, v) {
  if (cfgIs_(k)) { if (v === undefined) return cfgGet_(k); cfgSet_(k, v); return; }
  var P = PropertiesService.getScriptProperties(); if (v === undefined) return P.getProperty(k); if (v === null) P.deleteProperty(k); else P.setProperty(k, v);
}
function schedSyncInfo_() { try { return JSON.parse(schedProp_('SCHED_SYNC_LAST') || 'null'); } catch (e) { return null; } }
// SharePoint/OneDrive "Anyone" links answer with a redirect that sets a FedAuth cookie; UrlFetchApp's automatic
// redirect-following drops cookies and lands on the login page. So redirects are followed manually with a cookie jar,
// trying the direct-download forms of the link first.
function shareCandidates_(u) {
  u = String(u || '').trim();
  var out = [], m = /^(https:\/\/[^\/]+)\/:\w:\/(?:[a-z]\/)?(personal\/[^\/]+|sites\/[^\/]+)\/([^?#\/]+)/i.exec(u);
  if (m) {
    out.push(m[1] + '/' + m[2] + '/_layouts/15/download.aspx?share=' + m[3]);
    out.push(m[1] + '/:u:/g/' + m[2] + '/' + m[3] + '?download=1');
  }
  var base = u.replace(/([?&])nav=[^&]*/g, '$1').replace(/[?&]+$/, '');
  out.push(base + (base.indexOf('?') >= 0 ? '&' : '?') + 'download=1');
  return out;
}
function fetchWithCookies_(url) {
  var jar = {}, trail = [];
  for (var hop = 0; hop < 10; hop++) {
    var ck = Object.keys(jar).map(function (k) { return k + '=' + jar[k]; }).join('; ');
    var hd = { 'User-Agent': 'Mozilla/5.0 (HelpdeskSync)' }; if (ck) hd['Cookie'] = ck;
    var res = UrlFetchApp.fetch(url, { followRedirects: false, muteHttpExceptions: true, headers: hd });
    var code = res.getResponseCode(), h = res.getAllHeaders ? res.getAllHeaders() : res.getHeaders();
    var sc = h['Set-Cookie'] || h['set-cookie'];
    if (sc) [].concat(sc).forEach(function (c) { var p = String(c).split(';')[0], i = p.indexOf('='); if (i > 0) jar[p.substring(0, i).trim()] = p.substring(i + 1).trim(); });
    trail.push(code);
    if (code >= 300 && code < 400) {
      var loc = h['Location'] || h['location']; if (!loc) break;
      loc = [].concat(loc)[0];
      if (/^\//.test(loc)) loc = url.match(/^https:\/\/[^\/]+/)[0] + loc;
      url = loc; continue;
    }
    return { res: res, code: code, trail: trail.join('→') };
  }
  return { res: null, code: 0, trail: trail.join('→') };
}
function downloadShared_(u) {
  var tries = shareCandidates_(u), notes = [];
  for (var i = 0; i < tries.length; i++) {
    try {
      var r = fetchWithCookies_(tries[i]);
      if (!r.res || r.code !== 200) { notes.push('#' + (i + 1) + ' HTTP ' + r.trail); continue; }
      var blob = r.res.getBlob(), text = blob.getDataAsString('UTF-8');
      if (text.indexOf('\uFFFD') >= 0) text = blob.getDataAsString('windows-874');
      text = text.replace(/^\uFEFF/, '');
      if (/^\s*</.test(text)) { notes.push('#' + (i + 1) + ' ได้หน้าเว็บ (' + r.trail + ')'); continue; }
      return text;
    } catch (e) { notes.push('#' + (i + 1) + ' ' + e.message); }
  }
  throw new Error('ดาวน์โหลดไฟล์ไม่ได้ — ตรวจว่าแชร์แบบ "Anyone with the link" และลิงก์ยังไม่หมดอายุ [' + notes.join(' | ') + ']');
}
// Auto-sync schedule code (stored in *_SYNC_HOURS):  1–12 = every N hours · 24 = daily at the default hour
// 100–123 = daily at hour (code − 100), e.g. 105 = every day 05:00 (Apps Script runs it within ±15 min).
function syncTrigger_(tb, code, defHour, defEvery) {
  code = Number(code) || 0;
  if (code >= 100 && code <= 123) return tb.everyDays(1).atHour(code - 100).nearMinute(0).create();
  if (code >= 24) return tb.everyDays(1).atHour(defHour).create();
  return tb.everyHours([1, 2, 4, 6, 8, 12].indexOf(code) >= 0 ? code : defEvery).create();
}
function syncLabel_(code) {
  code = Number(code) || 0;
  if (!code) return 'ปิดอัตโนมัติ';
  if (code >= 100) return 'วันละครั้ง ' + ('0' + (code - 100)).slice(-2) + ':00';
  return code >= 24 ? 'วันละครั้ง' : 'ทุก ' + code + ' ชม.';
}
// ── one data sync at a time ─────────────────────────────────────────────────
// Triggers for Stock / PendingOrder / Readtime / Schedules … can fire at the same moment, and only one sync may write at a time.
// A sync that finds another one running waits at most SYNC_WAIT_MS, then goes into a queue (SYNC_QUEUE) and gives its time
// back: the queue runs it in a NEW execution right after the running one ends (each run gets Google's full 6 minutes).
// Before: it waited up to 4 min inside its own run, so a heavy sync (Item stock) started with ~2 min left, was cut off at the
// 6-min limit, and its busy flag then blocked every other sync for 15 min. The flag now counts as stale after SYNC_STALE_MS
// (a run of a Gmail-owned script can never last longer than 6 min).
var SYNC_WAIT_MS = 45000, SYNC_STALE_MS = 7 * 60000, SYNC_TRIES = 8, SYNC_WAITING = '⏳ รอคิว: มีการซิงค์อื่นทำงานอยู่ — จะซิงค์ให้อัตโนมัติทันทีที่งานนั้นเสร็จ';
// queue key → what to run again (names, so the queue survives between executions)
var SYNC_RUN = { STOCK_SYNC_LAST: 'syncStockRun_', PO_SYNC_LAST: 'syncPendingRun_', SCHED_SYNC_LAST: 'syncSchedulesRun_', RT_SYNC_LAST: 'syncRtRun_',
  DOC_SYNC_LAST: 'syncDocsRun_', SHIP_SYNC_LAST: 'syncShipRun_', LODDWG_SYNC_LAST: 'syncLodDwgRun_',
  STOCK_POST_LAST: 'stockAfterSync', PO_POST_LAST: 'pendingAfterSync', SHIP_POST_LAST: 'shipAfterSync' };
function syncQueue_(q) {
  if (q === undefined) { try { return JSON.parse(schedProp_('SYNC_QUEUE') || '{}') || {}; } catch (e) { return {}; } }
  schedProp_('SYNC_QUEUE', Object.keys(q).length ? JSON.stringify(q) : null);
}
function syncQueueTrig_(ms) {                      // one pending queue trigger at most
  try {
    var T = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'syncQueueRun'; });
    if (T.length) return;
    ScriptApp.newTrigger('syncQueueRun').timeBased().after(ms).create();
  } catch (e) { errLog_(e, 'syncQueueTrig_'); }
}
function syncMutex_(lastKey, why, fn, force) {
  var P = PropertiesService.getScriptProperties(), L = LockService.getScriptLock(), until = Date.now() + SYNC_WAIT_MS, me = Utilities.getUuid();
  while (true) {
    var got = false;
    if (L.tryLock(5000)) {
      try {
        var cur = String(P.getProperty('SYNC_BUSY') || ''), at = Number(cur.split('|')[0]) || 0;
        if (!cur || Date.now() - at > SYNC_STALE_MS) { P.setProperty('SYNC_BUSY', Date.now() + '|' + me + '|' + lastKey); got = true; }
      } finally { L.releaseLock(); }
    }
    if (got) break;
    if (Date.now() > until) return syncWait_(lastKey, why, force);
    Utilities.sleep(5000);
  }
  try {
    var q = syncQueue_(); if (q[lastKey]) { delete q[lastKey]; syncQueue_(q); }   // running now → no longer waiting
    var res = fn(); syncAlert_(lastKey, res); return res;
  } finally {
    if (String(P.getProperty('SYNC_BUSY') || '').indexOf('|' + me + '|') > 0) P.deleteProperty('SYNC_BUSY');
    try { if (Object.keys(syncQueue_()).length) syncQueueTrig_(15000); } catch (e) { errLog_(e, 'syncMutex_ queue'); }
  }
}
// another sync is busy → queue this one (once per source), keep the last result on its card with a "waiting" note
function syncWait_(lastKey, why, force) {
  var q = syncQueue_(), x = q[lastKey] || { at: Date.now(), n: 0 };
  x.why = why; x.force = !!(force || x.force); x.n = (x.n || 0) + 1;
  var prev = null; try { prev = JSON.parse(schedProp_(lastKey) || 'null'); } catch (e) {}
  if (x.n > SYNC_TRIES || !SYNC_RUN[lastKey]) {     // waited a long time (or nothing to run again) → give up and say so
    delete q[lastKey]; syncQueue_(q);
    var info = { time: nowStr_(), why: why, ok: false, msg: 'ข้าม: มีการซิงค์ข้อมูลอื่นทำงานอยู่นานเกินไป — จะลองใหม่รอบถัดไป' };
    if (prev) { prev.msg = String(prev.msg || '').split(' · ' + SYNC_WAITING)[0]; }
    schedProp_(lastKey, JSON.stringify(info));
    return info;
  }
  q[lastKey] = x; syncQueue_(q);
  if (prev) { prev.msg = String(prev.msg || '').split(' · ' + SYNC_WAITING)[0] + ' · ' + SYNC_WAITING; prev.queued = nowStr_(); schedProp_(lastKey, JSON.stringify(prev)); }
  syncQueueTrig_(120000);                          // safety net: the running sync also starts the queue when it ends
  return { time: nowStr_(), why: why, ok: true, queued: true, msg: SYNC_WAITING + ' (ไม่ต้องกดซ้ำ)' };
}
// trigger handler (one-off): run the oldest waiting sync, one per execution
function syncQueueRun() { trustEntry_();
  try { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncQueueRun') ScriptApp.deleteTrigger(t); }); } catch (e) {}
  var q = syncQueue_(), k = Object.keys(q).sort(function (a, b) { return (q[a].at || 0) - (q[b].at || 0); })[0];
  if (!k) return;
  var fn = null; try { fn = globalThis[SYNC_RUN[k]]; } catch (e) {}
  if (typeof fn !== 'function') { delete q[k]; syncQueue_(q); return; }
  if (/AfterSync$/.test(SYNC_RUN[k])) fn(); else fn(q[k].why || 'อัตโนมัติ', !!q[k].force);
}
// ── sync failure alert: the same source failing twice in a row → one e-mail to Admin, and one more when it works again ──
// SYNC_FAIL = { KEY: { n, first, msg, mailed } } · SYNC_ALERT_TO = recipients (blank = Settings → อีเมล Admin, '-' = off)
var SYNC_ALERT_NAMES = { STOCK_SYNC_LAST: 'Item stock', PO_SYNC_LAST: 'Pending Order', SCHED_SYNC_LAST: 'ตารางงานผลิต', RT_SYNC_LAST: 'Readtime',
  DOC_SYNC_LAST: 'เอกสาร (Doc)', SHIP_SYNC_LAST: 'Shipment (Estimate Cost)', LODDWG_SYNC_LAST: 'ฐานข้อมูลแบบ (Dwg)' }, SYNC_ALERT_N = 2;
function syncFailAll_() { try { return JSON.parse(schedProp_('SYNC_FAIL') || '{}') || {}; } catch (e) { return {}; } }
function syncAlertTo_() { var v = String(schedProp_('SYNC_ALERT_TO') || '').trim(); if (v === '-') return []; var L = emailList_(v); return L.length ? L : emails_('adminEmails'); }
function syncAlert_(key, info) {
  var name = SYNC_ALERT_NAMES[key]; if (!name || !info || /^ข้าม:/.test(info.msg || '')) return;   // "another sync was busy" is not a failure
  try {
    var S = syncFailAll_(), x = S[key] || { n: 0 }, send = '';
    if (info.ok) { if (!S[key]) return; if (x.mailed) send = 'ok'; delete S[key]; }
    else { x.n = (x.n || 0) + 1; x.first = x.first || info.time; x.last = info.time; x.msg = String(info.msg || '').substring(0, 300); if (x.n >= SYNC_ALERT_N && !x.mailed) { send = 'fail'; x.mailed = info.time; } S[key] = x; }
    schedProp_('SYNC_FAIL', JSON.stringify(S));
    if (send) syncAlertMail_(send, name, x, info);
  } catch (e) { errLog_(e, 'syncAlert_'); }
}
function syncAlertMail_(kind, name, x, info) {
  var to = syncAlertTo_(), url = ''; try { url = ScriptApp.getService().getUrl(); } catch (e) {}
  var subject = kind === 'fail' ? '⚠ ซิงค์ ' + name + ' ไม่สำเร็จ ' + x.n + ' ครั้งติดกัน' : '✓ ซิงค์ ' + name + ' กลับมาปกติแล้ว';
  var L = kind === 'fail' ? ['ซิงค์ ' + name + ' ไม่สำเร็จ ' + x.n + ' ครั้งติดกัน (ครั้งแรก ' + x.first + ' · ล่าสุด ' + x.last + ')', 'สาเหตุล่าสุด: ' + x.msg,
      'ระหว่างนี้หน้าเว็บใช้ข้อมูลชุดเดิม (ก่อนซิงค์ล้ม) — ตัวเลข Stock / PO อาจไม่ใช่ล่าสุด',
      'ตรวจ: ลิงก์ OneDrive ยังแชร์อยู่ไหม · ไฟล์ถูกย้าย/เปลี่ยนชื่อ/หัวคอลัมน์เปลี่ยนไหม · แล้วกด "ซิงค์ตอนนี้" ที่ ตั้งค่าระบบ → ข้อมูลและการซิงค์']
    : ['ซิงค์ ' + name + ' สำเร็จแล้วเมื่อ ' + info.time + ' (ล้มตั้งแต่ ' + x.first + ' รวม ' + x.n + ' ครั้ง)', 'ข้อมูลบนหน้าเว็บเป็นชุดล่าสุดแล้ว'];
  if (url) L.push('เปิดระบบ: ' + url);
  if (!to.length) { logMail_('sync', name, '', subject, 'ข้าม: ไม่มีอีเมลผู้รับ (ตั้งที่ สุขภาพระบบ → แจ้งเตือนซิงค์ล้ม)', ''); return; }
  try {
    if (MailApp.getRemainingDailyQuota() < 1) { logMail_('sync', name, to.join(','), subject, 'ไม่ส่ง: โควตาอีเมลรายวันหมด', ''); return; }
    MailApp.sendEmail({ to: to.join(','), subject: subject, body: L.join('\n\n'), htmlBody: L.map(function (t) { return '<p style="font-family:sans-serif;font-size:14px">' + esc_(t) + '</p>'; }).join(''), name: EMAIL_CFG.senderName });
    logMail_('sync', name, to.join(','), subject, 'ส่งแล้ว', '');
  } catch (e) { logMail_('sync', name, to.join(','), subject, 'ผิดพลาด: ' + e.message, ''); }
}
function saveSyncAlertTo(token, v) { apiOnly_();
  requireAdmin_(token);
  v = String(v == null ? '' : v).trim(); var L = emailList_(v);
  schedProp_('SYNC_ALERT_TO', v === '-' ? '-' : L.join(', '));
  audit_([['Admin', 'ตั้งผู้รับแจ้งเตือนซิงค์ล้ม', '', v === '-' ? 'ปิด' : L.join(', ') || 'ใช้อีเมล Admin ในการตั้งค่าอีเมล']]);
  return syncAlertInfo_();
}
function syncAlertInfo_() {
  var S = syncFailAll_(), raw = String(schedProp_('SYNC_ALERT_TO') || '');
  return { to: syncAlertTo_(), custom: raw, off: raw === '-', after: SYNC_ALERT_N,
    fail: Object.keys(S).map(function (k) { var x = S[k]; return { name: SYNC_ALERT_NAMES[k] || k, n: x.n, first: x.first, last: x.last, msg: x.msg, mailed: x.mailed || '' }; }) };
}
// ══ System health (Admin → สุขภาพระบบ) ══
function installTriggers(token) { apiOnly_();
  requireAdmin_(token);
  var have = {};
  ScriptApp.getProjectTriggers().forEach(function (t) { have[t.getHandlerFunction()] = 1; });
  var made = [];
  if (!have.dailyReminder) { ScriptApp.newTrigger('dailyReminder').timeBased().everyDays(1).atHour(8).create(); made.push('dailyReminder (08:00)'); }
  if (!have.dailyBackup) { ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(2).create(); made.push('dailyBackup (02:00)'); }
  audit_([['Admin', 'ติดตั้ง Trigger', '', made.join(', ') || 'มีครบแล้ว']]);
  return made;
}
function getSystemHealth(token) { apiOnly_();
  requireAdmin_(token);
  var h = { checkedAt: nowStr_(), warn: [] };
  try { h.mailQuota = MailApp.getRemainingDailyQuota(); } catch (e) { h.mailQuota = null; }
  var trig = {}; try { ScriptApp.getProjectTriggers().forEach(function (t) { trig[t.getHandlerFunction()] = 1; }); } catch (e) {}
  h.triggers = { dailyReminder: !!trig.dailyReminder, dailyBackup: !!trig.dailyBackup };
  try { h.lastBackup = JSON.parse(schedProp_('LAST_BACKUP') || 'null'); } catch (e) { h.lastBackup = null; }
  var book = ss_(), is = book.getSheetByName(CONFIG.ISSUES);
  h.issueRows = is ? Math.max(0, is.getLastRow() - 1) : 0;
  h.cells = 0; book.getSheets().forEach(function (x) { h.cells += x.getMaxRows() * x.getMaxColumns(); });
  h.mailFail = []; h.mailSent7 = 0;
  var el = book.getSheetByName('EmailLog');
  if (el && el.getLastRow() > 1) {
    var n = Math.min(400, el.getLastRow() - 1), rows = el.getRange(el.getLastRow() - n + 1, 1, n, 6).getDisplayValues(), cut = Date.now() - 7 * 864e5;
    rows.forEach(function (r) {
      var d = dateOf_(r[0]); if (!d || d.getTime() < cut) return;
      if (/^ส่งแล้ว/.test(r[5])) h.mailSent7++; else if (!/^ข้าม/.test(r[5])) h.mailFail.push(r);
    });
    h.mailFail = h.mailFail.reverse().slice(0, 10);
  }
  if (h.mailQuota !== null && h.mailQuota < 20) h.warn.push('โควตาอีเมลวันนี้เหลือน้อย (' + h.mailQuota + ')');
  if (!h.triggers.dailyReminder || !h.triggers.dailyBackup) h.warn.push('Trigger รายวันยังติดตั้งไม่ครบ');
  if (!h.lastBackup) h.warn.push('ยังไม่เคยสำรองข้อมูล');
  else { var lb = dateOf_(h.lastBackup.time); if (lb && Date.now() - lb.getTime() > 2 * 864e5) h.warn.push('สำรองข้อมูลล่าสุดเกิน 2 วันแล้ว'); }
  if (h.mailFail.length) h.warn.push('มีอีเมลส่งไม่สำเร็จ ' + h.mailFail.length + ' ฉบับใน 7 วัน');
  if (h.cells > 8e6) h.warn.push('สเปรดชีตใกล้เต็ม (' + h.cells + ' / 10,000,000 เซลล์)');
  h.schedSync = schedSyncInfo_(); h.schedSrc = !!schedProp_('SCHED_SRC_URL');
  if (h.schedSrc && h.schedSync && !h.schedSync.ok) h.warn.push('ซิงค์ตารางงานจาก OneDrive ล่าสุดไม่สำเร็จ: ' + h.schedSync.msg);
  if (typeof fbNewCount_ === 'function') { h.fbNew = fbNewCount_(); if (h.fbNew) h.warn.push('มีข้อเสนอแนะใหม่จากผู้ใช้ ' + h.fbNew + ' รายการ (ดูด้านล่าง)'); }   // Insights.gs
  try {                                                             // once a year: old rows ready to move to Helpdesk_Archive
    var al = typeof arcInfo_ === 'function' ? arcInfo_() : null, ad = al ? dateOf_(al.time) : null;
    if (!ad || Date.now() - ad.getTime() > 365 * 864e5) { var ap = arcPlan_(), an = ap.reduce(function (a, p) { return a + p.move; }, 0); if (an >= 200) h.warn.push('ข้อมูลเก่าพร้อมย้ายไป Archive ' + an + ' แถว — กด "ย้ายข้อมูลเก่า" ด้านล่าง (ไฟล์หลักจะเร็วขึ้น)'); }
  } catch (e) { errLog_(e, 'health archive'); }
  h.syncAlert = syncAlertInfo_();
  h.syncAlert.fail.forEach(function (f) { h.warn.push('ซิงค์ ' + f.name + ' ไม่สำเร็จ ' + f.n + ' ครั้งติดกัน (ล่าสุด ' + f.last + ')' + (f.mailed ? ' · ส่งอีเมลแจ้งแล้ว' : '')); });
  if (h.syncAlert.off) h.warn.push('ปิดอีเมลแจ้งเตือนซิงค์ล้มอยู่');
  var EL = errLogGet_(), today = nowStr_().substring(0, 10);
  h.errDays = EL.d || {}; h.errors = (EL.l || []).slice(0, 20);
  if ((h.errDays[today] || 0) >= 10) h.warn.push('มีข้อผิดพลาดเบื้องหลัง ' + h.errDays[today] + ' ครั้งวันนี้ — ดูรายการด้านล่าง');
  try { if (!admSharedOff_()) { var nop = admUsers_().filter(function (a) { return !(a.h || a.p); }).length; nop && h.warn.push('บัญชี Admin ยังไม่ตั้งรหัสผ่าน ' + nop + ' บัญชี — ใครรู้รหัสเริ่มต้นร่วมก็ใช้บัญชีนั้นได้ · ตั้งค่าระบบ → บัญชี Admin → ออกรหัสตั้งค่าครั้งแรก หรือปิดรหัสร่วม'); } } catch (e) {}
  try { if (admSharedPass_()) h.warn.push('รหัสเริ่มต้นร่วม ADMIN_PASSCODE ยังเปิดอยู่ — ใครรู้รหัสนี้ยึดบัญชี Admin ที่ยังไม่ตั้งรหัสผ่านได้ · ปิดที่ ตั้งค่าระบบ → 👤 บัญชี Admin (ระบบปิดให้เองเมื่อ Admin ทุกคนตั้งรหัสส่วนตัวแล้ว)'); } catch (e) { errLog_(e, 'health passcode'); }
  h.audit = getAuditLog(token, 30);
  return h;
}
function installDailyReminder() { trustEntry_();              // run ONCE manually from the editor
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyReminder') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyReminder').timeBased().everyDays(1).atHour(8).create();
}
