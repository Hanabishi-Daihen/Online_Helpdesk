/**
 * Online Helpdesk & Schedule Portal — Google Apps Script backend
 * Deploy: Web app → Execute as: Me → Who has access: Anyone
 * Script properties (Project Settings): ADMIN_PASSCODE = รหัสเริ่มต้นสำหรับตั้งรหัสผ่านส่วนตัวของ Admin ครั้งแรก · STOCK_COST_CODE = รหัสดูราคา Item stock (ไม่มีค่าเริ่มต้นในโค้ด)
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
  var out = HtmlService.createHtmlOutputFromFile('index')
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
      var real = String(PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE') || '');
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
  return { me: admMe_(token).u || '', min: ADM_PASS_MIN, sharedOff: admSharedOff_(), passcodeSet: !!pc, passcodeWeak: pc === 'control',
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

// ═════════════════════════════════════════════════════════════════════
//  E-MAIL  —  templates are DATA (EMAIL_DEFAULTS). Admin → Settings → "แก้ไขรูปแบบอีเมล" saves overrides to
//  Settings!B1 (JSON: {templates:{key:{...}}, brand:{...}}). Layout/design lives in emailHtml_().
// ═════════════════════════════════════════════════════════════════════
var EMAIL_CFG = {
  brand: '#cc785c', brandDark: '#a9583e', ink: '#141413', muted: '#6c6a64', line: '#e6dfd8', bg: '#f5f0e8',
  company: 'DAIHEN ELECTRIC CO., LTD.', product: 'Online Helpdesk', senderName: 'DAIHEN Helpdesk'
};
var EMAIL_BASE = JSON.parse(JSON.stringify(EMAIL_CFG));          // pristine copy (brand overrides are applied per run)
var EMAIL_FOOTER_DEFAULT = 'อีเมลฉบับนี้ส่งโดยอัตโนมัติจากระบบแจ้งปัญหาออนไลน์ กรุณาอย่าตอบกลับอีเมลนี้โดยตรง หากต้องการสอบถามเพิ่มเติม ให้ใช้ปุ่มด้านบนเพื่อเปิดเคสและส่งข้อความถึงทีมงาน';
var STATUS_TH = { 'New': 'ใหม่', 'Waiting': 'รอดำเนินการ', 'In Progress': 'กำลังแก้ไข', 'Resolved': 'แก้ไขแล้ว', 'Closed': 'ปิดงาน' };
var STATUS_ORDER = ['New', 'Waiting', 'In Progress', 'Resolved', 'Closed'];
var STATUS_COL = { 'New': '#3b82f6', 'Waiting': '#d97706', 'In Progress': '#7c3aed', 'Resolved': '#059669', 'Closed': '#6b7280' };
var PRIORITY_TH = { 'Low': 'ต่ำ', 'Medium': 'ปานกลาง', 'High': 'สูง', 'Urgent': 'ด่วนมาก' };
var PRIORITY_COL = { 'Low': ['#e0f2fe', '#075985'], 'Medium': ['#fef3c7', '#92400e'], 'High': ['#ffedd5', '#9a3412'], 'Urgent': ['#ffe4e6', '#9f1239'] };
var STATUS_INTRO = {
  'New': 'เคสของคุณถูกบันทึกเข้าระบบแล้ว และกำลังรอทีมงานตรวจสอบ',
  'Waiting': 'เคสของคุณอยู่ในสถานะรอดำเนินการ ทีมงานจะเริ่มดำเนินการโดยเร็วที่สุด',
  'In Progress': 'ทีมงานเริ่มดำเนินการแก้ไขปัญหาของคุณแล้ว',
  'Resolved': 'ปัญหาของคุณได้รับการแก้ไขเรียบร้อยแล้ว หากยังพบปัญหาเดิม สามารถตอบกลับผ่านหน้าติดตามสถานะได้',
  'Closed': 'เคสนี้ปิดงานเรียบร้อยแล้ว ขอบคุณที่แจ้งให้เราทราบ'
};
var EMAIL_DEFAULTS = {
  new_admin:         { enabled: true, subject: '[Helpdesk] เคสใหม่ {{id}}{{urgentTag}} — {{project}}',
                       heading: 'มีเคสแจ้งปัญหาใหม่', intro: '{{reporter}} แจ้งปัญหาในแผนก {{section}} กรุณาตรวจสอบและรับเรื่อง',
                       button: 'เปิดเคสในระบบ', button2: 'ลิงก์หน้าติดตามสถานะ' },
  new_reporter:      { enabled: true, subject: '[Helpdesk] เราได้รับเรื่องของคุณแล้ว ({{id}})',
                       heading: 'เราได้รับเรื่องของคุณแล้ว', intro: 'ขอบคุณที่แจ้งปัญหา ทีมงานจะตรวจสอบและแจ้งความคืบหน้าทางอีเมลนี้ คุณสามารถติดตามสถานะได้ทุกเมื่อจากปุ่มด้านล่าง',
                       button: 'ติดตามสถานะเคส' },
  status_reporter:   { enabled: true, subject: '[Helpdesk] {{id}} — สถานะเปลี่ยนเป็น {{statusLabel}}',
                       heading: 'อัปเดตสถานะเคสของคุณ', intro: '{{statusIntro}}', button: 'ดูความคืบหน้า' },
  status_admin:      { enabled: false, subject: '[Helpdesk] {{id}} เปลี่ยนสถานะเป็น {{statusLabel}}',
                       heading: 'เคสเปลี่ยนสถานะ', intro: '{{id}} เปลี่ยนจาก {{oldStatusLabel}} เป็น {{statusLabel}}', button: 'เปิดเคสในระบบ' },
  assigned_reporter: { enabled: true, subject: '[Helpdesk] {{id}} — มีผู้รับผิดชอบเคสของคุณแล้ว',
                       heading: 'มีผู้รับผิดชอบเคสของคุณแล้ว', intro: '{{assignee}} รับผิดชอบเคสนี้ และจะติดตามจนกว่าปัญหาจะได้รับการแก้ไข', button: 'ดูความคืบหน้า' },
  reply_reporter:    { enabled: true, subject: '[Helpdesk] {{id}} — ทีมงานตอบกลับเคสของคุณ',
                       heading: 'ทีมงานตอบกลับเคสของคุณ', intro: 'มีข้อความใหม่จากทีมงานเกี่ยวกับเคส {{id}}', button: 'เปิดดูและตอบกลับ' },
  reminder_admin:    { enabled: true, subject: '[Helpdesk] เคสค้างเกิน {{days}} วัน: {{count}} รายการ',
                       heading: 'สรุปเคสที่ค้างอยู่', intro: 'มี {{count}} เคสที่ยังไม่ปิดและค้างเกิน {{days}} วัน', button: 'เปิดแดชบอร์ด' }
};

Object.keys(EMAIL_DEFAULTS).forEach(function (k) {
  EMAIL_DEFAULTS[k].showCard = k !== 'reminder_admin';
  EMAIL_DEFAULTS[k].showStepper = (k === 'status_reporter' || k === 'status_admin' || k === 'new_reporter');
});

// Labels shown in the admin editor
var EMAIL_META = {
  new_admin:         { label: 'เคสใหม่ → ผู้ดูแล', desc: 'ส่งทันทีที่มีคนแจ้งปัญหาใหม่ ถึงอีเมลผู้ดูแล (To) และ CC ที่ตั้งไว้ใน Email Notifications' },
  new_reporter:      { label: 'ตอบรับเคส → ผู้แจ้ง', desc: 'ส่งให้ผู้แจ้งที่กรอกอีเมลไว้ เพื่อยืนยันว่าได้รับเรื่องแล้ว พร้อมลิงก์ติดตามสถานะ' },
  status_reporter:   { label: 'เปลี่ยนสถานะ → ผู้แจ้ง', desc: 'ส่งทุกครั้งที่สถานะเคสเปลี่ยน (ผู้ดูแลได้รับสำเนาด้วย)' },
  assigned_reporter: { label: 'มอบหมายผู้รับผิดชอบ → ผู้แจ้ง', desc: 'ส่งเมื่อมีการระบุ/เปลี่ยนผู้รับผิดชอบเคส โดยสถานะไม่ได้เปลี่ยน' },
  reply_reporter:    { label: 'ทีมงานตอบกลับ → ผู้แจ้ง', desc: 'ส่งเมื่อ Admin ตอบข้อความในเคส (ข้อความจะแสดงในกล่องสีฟ้า)' },
  reminder_admin:    { label: 'สรุปเคสค้าง (รายวัน)', desc: 'ส่งตามตัวตั้งเวลา installDailyReminder สรุปเคสที่ค้างเกินจำนวนวันที่ตั้งไว้' },
  status_admin:      { label: 'เปลี่ยนสถานะ → ผู้ดูแล', inactive: true,
                       desc: 'ยังไม่ถูกใช้งานในระบบ — ผู้ดูแลได้รับอีเมลสถานะผ่านเทมเพลต "เปลี่ยนสถานะ → ผู้แจ้ง" อยู่แล้ว' }
};
var EMAIL_VARS = [
  ['id', 'เลขเคส'], ['project', 'หัวข้อปัญหา'], ['description', 'รายละเอียด'], ['reporter', 'ชื่อผู้แจ้ง'],
  ['section', 'แผนก'], ['category', 'หมวดหมู่'], ['priorityLabel', 'ความสำคัญ (ไทย)'], ['priority', 'ความสำคัญ (Urgent...)'],
  ['statusLabel', 'สถานะ (ไทย)'], ['status', 'สถานะ (New...)'], ['statusIntro', 'ข้อความอธิบายสถานะ'],
  ['assignee', 'ผู้รับผิดชอบ'], ['reportedDate', 'วันที่แจ้ง'], ['closedDate', 'วันที่ปิดงาน'],
  ['urgentTag', '" (ด่วนมาก)" เฉพาะเคส Urgent'], ['link', 'ลิงก์เปิดเคส (Admin)'], ['trackLink', 'ลิงก์ติดตามสถานะ']
];

var __emailStore = null;
// Overrides live in Settings!B1 (kept apart from A1 so a big logo can never push them out). Falls back to the legacy A1 key.
var EMAIL_ROSTER_DEFAULT = ['premwit@daihen.co.th', 'thutchanon@daihen.co.th', 'panudech@daihen.co.th', 'panuwat@daihen.co.th', 'teerapol@daihen.co.th', 'nuttapol@daihen.co.th'];
function rosterDefault_() {
  return EMAIL_ROSTER_DEFAULT.map(function (e) { var n = e.split('@')[0]; return { email: e, name: n.charAt(0).toUpperCase() + n.slice(1) }; });
}
function cleanRoster_(arr) {
  var seen = {}, out = [];
  (Array.isArray(arr) ? arr : []).forEach(function (r) {
    var e = String((r && r.email) || '').trim().toLowerCase();
    if (!/^[^@\s,;]+@[^@\s,;]+$/.test(e) || seen[e] || out.length >= 50) return;
    seen[e] = 1;
    out.push({ email: e, name: String((r && r.name) || '').replace(/[\r\n]+/g, ' ').trim().substring(0, 40) || e.split('@')[0] });
  });
  return out;
}
function emailStore_() {
  if (__emailStore) return __emailStore;
  var out = { templates: {}, brand: {}, roster: null };
  try {
    var sh = ss_().getSheetByName(CONFIG.SETTINGS), raw = sh ? String(sh.getRange('B1').getValue() || '') : '';
    if (raw) { var o = JSON.parse(raw); out.templates = o.templates || {}; out.brand = o.brand || {}; if (Array.isArray(o.roster)) out.roster = cleanRoster_(o.roster); }
    else out.templates = settings_().emailTemplates || {};
  } catch (e) { console.warn(e); }
  if (!out.roster) out.roster = rosterDefault_();
  return (__emailStore = out);
}
function emailList_(s) { return String(s || '').split(/[,;\s]+/).filter(function (e) { return /^[^@\s]+@[^@\s]+$/.test(e); }); }
function cleanBrand_(b) {
  b = b || {}; var o = {};
  ['brand', 'brandDark'].forEach(function (k) { if (/^#[0-9a-fA-F]{6}$/.test(String(b[k] || ''))) o[k] = String(b[k]); });
  ['product', 'company', 'senderName', 'footer'].forEach(function (k) {
    var v = String(b[k] == null ? '' : b[k]).replace(/[\r\n]+/g, ' ').trim();
    if (v) o[k] = v.substring(0, k === 'footer' ? 500 : 80);
  });
  return o;
}
function cleanTpl_(s) {
  var o = {};
  if (!s || typeof s !== 'object') return o;
  ['subject', 'heading', 'intro', 'button', 'button2', 'footer'].forEach(function (f) {
    if (s[f] != null && String(s[f]) !== '') o[f] = String(s[f]).substring(0, (f === 'footer' || f === 'intro') ? 1500 : 400);
  });
  ['enabled', 'showStepper', 'showCard'].forEach(function (f) { if (typeof s[f] === 'boolean') o[f] = s[f]; });
  return o;
}
function applyBrand_(draftBrand) {
  Object.keys(EMAIL_BASE).forEach(function (k) { EMAIL_CFG[k] = EMAIL_BASE[k]; });
  var b = cleanBrand_(draftBrand !== undefined && draftBrand !== null ? draftBrand : emailStore_().brand);
  Object.keys(b).forEach(function (k) { EMAIL_CFG[k] = b[k]; });
}

var __settingsCache = null;
function settings_() { if (!__settingsCache) __settingsCache = getSettings(); return __settingsCache; }
function emails_(k) { return String((settings_().admin || {})[k] || '').split(/[,;\s]+/).filter(function (e) { return /@/.test(e); }); }
function tpl_(key, draftOv) {                    // draftOv = unsaved override from the editor (preview / test send)
  var o = {}, d = EMAIL_DEFAULTS[key] || {};
  var ov = (draftOv !== undefined && draftOv !== null) ? cleanTpl_(draftOv) : ((emailStore_().templates || {})[key] || {});
  Object.keys(d).forEach(function (k) { o[k] = d[k]; });
  Object.keys(ov).forEach(function (k) { if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') o[k] = ov[k]; });
  return o;
}
function baseUrl_() { return ScriptApp.getService().getUrl(); }
function link_(id) { return baseUrl_() + '?issue=' + encodeURIComponent(id); }
function trackLink_(id) { return baseUrl_() + '?track=' + encodeURIComponent(id); }
function fill_(str, v) { return String(str == null ? '' : str).replace(/\{\{(\w+)\}\}/g, function (_, k) { return v[k] == null ? '' : String(v[k]); }); }

function vars_(i, extra) {
  var v = {
    id: i.id, project: i.project, description: i.description, reporter: i.reporter, section: i.section, category: i.category,
    priority: i.priority, priorityLabel: PRIORITY_TH[i.priority] || i.priority,
    status: i.status, statusLabel: STATUS_TH[i.status] || i.status, statusIntro: STATUS_INTRO[i.status] || '',
    assignee: i.assignee || 'ยังไม่มีผู้รับผิดชอบ', reportedDate: i.reportedDate, closedDate: i.closedDate || '',
    link: link_(i.id), trackLink: trackLink_(i.id), urgentTag: i.priority === 'Urgent' ? ' (ด่วนมาก)' : ''
  };
  Object.keys(extra || {}).forEach(function (k) { v[k] = extra[k]; });
  return v;
}

// ── HTML building blocks (table layout + inline CSS = works in Gmail / Outlook / mobile) ──
function pill_(text, bg, fg) {
  return '<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:' + bg + ';color:' + fg + ';font-size:12pt;font-weight:700;">' + esc_(text) + '</span>';
}
function button_(label, url, primary) {
  var C = EMAIL_CFG;
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-block;margin:4px 6px 4px 0;"><tr>' +
    '<td bgcolor="' + (primary ? C.brand : '#ffffff') + '" style="border-radius:10px;' + (primary ? '' : 'border:1px solid ' + C.line + ';') + '">' +
    '<a href="' + esc_(url) + '" target="_blank" style="display:inline-block;padding:13px 24px;font-size:16pt;font-weight:700;color:' + (primary ? '#ffffff' : C.ink) +
    ';text-decoration:none;border-radius:10px;font-family:inherit;">' + esc_(label) + '</a></td></tr></table>';
}
function stepper_(status) {
  var idx = STATUS_ORDER.indexOf(status), C = EMAIL_CFG, bar = '', dots = '';
  STATUS_ORDER.forEach(function (s, n) {
    var done = n < idx || status === 'Closed', now = n === idx && status !== 'Closed';
    var col = done ? '#059669' : (now ? C.brand : '#e6dfd8');
    bar += '<td height="5" bgcolor="' + col + '" style="font-size:0;line-height:0;' + (n ? 'border-left:2px solid #ffffff;' : '') + '">&nbsp;</td>';
    dots += '<td align="center" width="20%" style="padding-top:8px;font-size:11pt;line-height:1.3;color:' + (done || now ? C.ink : '#9a968d') + ';font-weight:' + (now ? '700' : '500') + ';">' +
      (done ? '✓ ' : (now ? '● ' : '')) + esc_(STATUS_TH[s]) + '</td>';
  });
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 6px;"><tr>' + bar + '</tr><tr>' + dots + '</tr></table>';
}
function infoRow_(label, valueHtml) {
  return '<tr><td style="padding:8px 12px 8px 0;width:150px;font-size:16pt;color:' + EMAIL_CFG.muted + ';vertical-align:top;">' + esc_(label) +
    '</td><td style="padding:8px 0;font-size:16pt;line-height:1.5;color:' + EMAIL_CFG.ink + ';vertical-align:top;">' + valueHtml + '</td></tr>';
}
function caseCard_(i) {
  var C = EMAIL_CFG, pc = PRIORITY_COL[i.priority] || PRIORITY_COL.Medium, sc = STATUS_COL[i.status] || '#6b7280';
  var rows = infoRow_('ความสำคัญ', pill_(PRIORITY_TH[i.priority] || i.priority, pc[0], pc[1])) +
    infoRow_('สถานะ', pill_(STATUS_TH[i.status] || i.status, sc, '#ffffff')) +
    infoRow_('แผนก / หมวด', esc_(i.section) + ' · ' + esc_(i.category)) +
    infoRow_('ผู้แจ้ง', esc_(i.reporter)) +
    infoRow_('แจ้งเมื่อ', esc_(i.reportedDate)) +
    infoRow_('ผู้รับผิดชอบ', i.assignee ? esc_(i.assignee) : '<span style="color:#9a968d;">ยังไม่มีผู้รับผิดชอบ</span>') +
    (i.closedDate ? infoRow_('ปิดงานเมื่อ', esc_(i.closedDate)) : '');
  var desc = String(i.description || ''); if (desc.length > 600) desc = desc.substring(0, 600) + '…';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ' + C.line + ';border-radius:14px;background:#faf9f5;margin:18px 0;"><tr><td style="padding:18px 20px;">' +
    '<div style="font-size:14pt;font-weight:700;color:' + C.brand + ';letter-spacing:.04em;">#' + esc_(i.id) + '</div>' +
    '<div style="font-size:18pt;font-weight:700;color:' + C.ink + ';line-height:1.4;margin:4px 0 10px;">' + esc_(i.project) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ' + C.line + ';">' + rows + '</table>' +
    '<div style="margin-top:10px;padding:12px 14px;background:#ffffff;border:1px solid ' + C.line + ';border-left:4px solid ' + C.brand + ';border-radius:8px;font-size:16pt;line-height:1.65;color:#3d3d3a;white-space:pre-line;">' + esc_(desc) + '</div>' +
    '</td></tr></table>';
}
function emailHtml_(o) {
  var C = EMAIL_CFG, btns = (o.buttons || []).map(function (b, n) { return button_(b.label, b.url, n === 0); }).join('');
  return '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc_(o.title || '') + '</title></head>' +
    '<body style="margin:0;padding:0;background:' + C.bg + ';font-family:\'Segoe UI\',\'Sarabun\',Tahoma,Arial,sans-serif;">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">' + esc_(o.preheader || '') + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.bg + '"><tr><td align="center" style="padding:24px 12px;">' +
    '<table role="presentation" width="680" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:680px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid ' + C.line + ';">' +
    '<tr><td bgcolor="' + C.brand + '" style="padding:20px 28px;"><table role="presentation" width="100%"><tr>' +
    '<td style="font-size:18pt;font-weight:800;color:#ffffff;">✽ ' + esc_(C.product) + '</td>' +
    '<td align="right" style="font-size:11pt;color:#ffe9e0;letter-spacing:.06em;">' + esc_(C.company) + '</td></tr></table></td></tr>' +
    '<tr><td style="padding:28px 28px 8px;">' +
    '<div style="font-size:18pt;font-weight:800;color:' + C.ink + ';line-height:1.35;">' + esc_(o.heading) + '</div>' +
    '<div style="font-size:16pt;color:#3d3d3a;line-height:1.7;margin-top:8px;">' + esc_(o.intro) + '</div>' +
    (o.stepper && o.issue ? stepper_(o.issue.status) : '') +
    (o.message ? '<div style="margin-top:16px;padding:14px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;font-size:14pt;line-height:1.7;color:#1e3a8a;white-space:pre-line;"><b style="display:block;font-size:16pt;margin-bottom:4px;">' + esc_(o.messageLabel || 'ข้อความ') + '</b>' + esc_(o.message) + '</div>' : '') +
    (o.issue && o.showCard !== false ? caseCard_(o.issue) : '') +
    (o.extraHtml || '') +
    '<div style="margin:6px 0 4px;">' + btns + '</div>' +
    '</td></tr>' +
    '<tr><td style="padding:18px 28px 26px;border-top:1px solid ' + C.line + ';font-size:11pt;line-height:1.7;color:' + C.muted + ';">' +
    esc_(o.footer || EMAIL_CFG.footer || EMAIL_FOOTER_DEFAULT) +
    '<br>© ' + esc_(C.company) + '</td></tr></table></td></tr></table></body></html>';
}
function emailText_(o, v) {
  var L = [o.heading, '', o.intro, ''];
  if (o.issue) L.push('เคส: #' + o.issue.id + ' — ' + o.issue.project, 'สถานะ: ' + (STATUS_TH[o.issue.status] || o.issue.status), 'ความสำคัญ: ' + (PRIORITY_TH[o.issue.priority] || o.issue.priority), '');
  if (o.message) L.push((o.messageLabel || 'ข้อความ') + ': ' + o.message, '');
  (o.buttons || []).forEach(function (b) { L.push(b.label + ': ' + b.url); });
  return L.join('\n');
}

// Build one e-mail: {subject, html, text, enabled, extraTo, extraCc}. draft = {tpl, brand} from the admin editor (unsaved).
function renderEmail_(key, issue, extra, draft) {
  applyBrand_(draft ? draft.brand : undefined);
  var t = tpl_(key, draft ? draft.tpl : undefined), v = vars_(issue, extra), isAdminMail = /_admin$/.test(key);
  var buttons = [{ label: fill_(t.button, v), url: isAdminMail ? v.link : v.trackLink }];
  if (t.button2 && isAdminMail) buttons.push({ label: fill_(t.button2, v), url: v.trackLink });
  var o = {
    title: fill_(t.subject, v), preheader: fill_(t.intro, v), heading: fill_(t.heading, v), intro: fill_(t.intro, v), issue: issue,
    stepper: t.showStepper === true, showCard: t.showCard !== false,
    message: v.message || '', messageLabel: v.messageLabel || '', buttons: buttons, footer: t.footer ? fill_(t.footer, v) : ''
  };
  return { subject: fill_(t.subject, v).replace(/[\r\n]+/g, ' '), html: emailHtml_(o), text: emailText_(o, v), enabled: t.enabled !== false,
    extraTo: emailList_(t.extraTo), extraCc: emailList_(t.extraCc) };
}

function logMail_(ev, id, to, subject, result, cc) {
  try {
    var s = sheet_('EmailLog', ['Time', 'Event', 'Case', 'To', 'Subject', 'Result', 'Cc']);
    if (s.getMaxColumns() < 7) s.insertColumnsAfter(s.getMaxColumns(), 7 - s.getMaxColumns());
    if (!s.getRange(1, 7).getValue()) s.getRange(1, 7).setValue('Cc');
    s.appendRow([nowStr_(), ev, id, to, subject, result, cc || '']);
    if (s.getLastRow() > 1500) s.deleteRows(2, 500);
  } catch (e) { console.warn(e); }
}
// Recipients: Settings → Email Notifications (adminEmails = To, ccEmails = Cc) are always the base;
// the case's own e-mail (Issues column "Reporter Email"), when filled in, is added on top.
function uniq_(list) {
  var seen = {}, out = [];
  (list || []).forEach(function (x) { x = String(x || '').trim(); var k = x.toLowerCase(); if (/@/.test(x) && !seen[k]) { seen[k] = 1; out.push(x); } });
  return out;
}
function recipients_(issueEmail) {
  var to = uniq_(emails_('adminEmails').concat(String(issueEmail || '').split(/[,;\s]+/))), have = {};
  to.forEach(function (x) { have[x.toLowerCase()] = 1; });
  var cc = uniq_(emails_('ccEmails')).filter(function (x) { return !have[x.toLowerCase()]; });
  return { to: to, cc: cc };
}
function sendMail_(ev, id, to, cc, m) {
  if (!m.enabled) { return; }
  // Recipients come ONLY from Settings → Email Notifications (adminEmails / ccEmails) + the case's reporter e-mail.
  to = uniq_(to || []);
  var have = {}; to.forEach(function (x) { have[x.toLowerCase()] = 1; });
  cc = uniq_(cc || []).filter(function (x) { return !have[x.toLowerCase()]; });
  var ccs = cc.join(',');
  if (!to.length) { logMail_(ev, id, '', m.subject, 'ข้าม: ไม่มีอีเมลผู้รับ', ccs); return; }
  try {
    if (MailApp.getRemainingDailyQuota() < 1) { logMail_(ev, id, to.join(','), m.subject, 'ไม่ส่ง: โควตาอีเมลรายวันหมด', ccs); return; }
    var opts = { to: to.join(','), cc: cc.join(','), subject: m.subject, htmlBody: m.html, body: m.text, name: EMAIL_CFG.senderName };
    var rp = emails_('adminEmails')[0]; if (rp) opts.replyTo = rp;
    MailApp.sendEmail(opts);
    logMail_(ev, id, to.join(','), m.subject, 'ส่งแล้ว', ccs);
  } catch (e) { console.warn(e); logMail_(ev, id, to.join(','), m.subject, 'ผิดพลาด: ' + e.message, ccs); }
}

// ── events ──
function notifyNew_(i) {
  var r = recipients_('');
  sendMail_('new_admin', i.id, r.to, r.cc, renderEmail_('new_admin', i));
  if (/@/.test(i.reporterEmail || '')) {            // confirmation to the person who filed it (admins already got new_admin)
    var rr = recipients_(i.reporterEmail), adm = {};
    emails_('adminEmails').forEach(function (x) { adm[x.toLowerCase()] = 1; });
    sendMail_('new_reporter', i.id, rr.to.filter(function (x) { return !adm[x.toLowerCase()]; }), [], renderEmail_('new_reporter', i));
  }
}
// cur = stored issue before the change, m = issue after the change
function notifyChange_(cur, m) {
  var statusChanged = cur.status !== m.status, assignChanged = !!m.assignee && cur.assignee !== m.assignee;
  var ex = { oldStatusLabel: STATUS_TH[cur.status] || cur.status };
  if (statusChanged) {
    var rs = recipients_(m.reporterEmail);
    sendMail_('status_reporter', m.id, rs.to, rs.cc, renderEmail_('status_reporter', m, ex));
  } else if (assignChanged) {
    var ra = recipients_(m.reporterEmail);
    sendMail_('assigned_reporter', m.id, ra.to, ra.cc, renderEmail_('assigned_reporter', m));
  }
  var replies = m.chat.slice(cur.chat.length).filter(function (c) { return c.sender === 'Admin' && !c.type; });
  if (replies.length) {
    var msg = replies.map(function (c) { return c.message; }).join('\n\n');
    var rq = recipients_(m.reporterEmail);
    sendMail_('reply_reporter', m.id, rq.to, rq.cc, renderEmail_('reply_reporter', m, { message: msg, messageLabel: 'ข้อความจากทีมงาน' }));
  }
}
function dateOf_(s) {
  var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s)); if (!m) return null;
  var y = +m[3]; if (y > 2400) y -= 543;
  return new Date(y, +m[2] - 1, +m[1]);
}
function dailyReminder() { trustEntry_();                     // run by a daily trigger
  var days = Number((settings_().admin || {}).reminderDays) || 7, now = Date.now(), list = [];
  getIssues('').forEach(function (r) {
    var d = dateOf_(r[7]);
    if (String(r[13]) === '1') return;            // skip archived
    if (r[8] !== 'Resolved' && r[8] !== 'Closed' && d && (now - d.getTime()) / 864e5 >= days)
      list.push({ id: r[0], project: r[1], status: r[8], priority: r[10], age: Math.floor((now - d.getTime()) / 864e5), assignee: r[14] || '' });
  });
  if (!list.length) return;
  sendMail_('reminder_admin', '', emails_('adminEmails'), emails_('ccEmails'), buildReminder_(list, days));
}
function buildReminder_(list, days, draft) {   // shared by the daily trigger and the admin preview
  applyBrand_(draft ? draft.brand : undefined);
  list.sort(function (a, b) { return b.age - a.age; });
  var C = EMAIL_CFG, rows = list.slice(0, 40).map(function (x) {
    var pc = PRIORITY_COL[x.priority] || PRIORITY_COL.Medium;
    return '<tr><td style="padding:9px 8px;border-bottom:1px solid ' + C.line + ';font-size:16pt;"><a href="' + esc_(link_(x.id)) + '" style="color:' + C.brand + ';font-weight:700;text-decoration:none;">' + esc_(x.id) + '</a><br><span style="color:#3d3d3a;">' + esc_(x.project) + '</span></td>' +
      '<td style="padding:9px 8px;border-bottom:1px solid ' + C.line + ';font-size:14pt;">' + pill_(STATUS_TH[x.status] || x.status, '#f5f0e8', '#3d3d3a') + '<br><span style="color:' + C.muted + ';">' + esc_(x.assignee || 'ยังไม่มีผู้รับผิดชอบ') + '</span></td>' +
      '<td align="right" style="padding:9px 8px;border-bottom:1px solid ' + C.line + ';font-size:16pt;font-weight:700;color:' + pc[1] + ';">' + x.age + ' วัน</td></tr>';
  }).join('');
  var table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border:1px solid ' + C.line + ';border-radius:12px;"><tr bgcolor="#faf9f5"><td style="padding:8px;font-size:12pt;color:' + C.muted + ';">เคส</td><td style="padding:8px;font-size:12pt;color:' + C.muted + ';">สถานะ / ผู้รับผิดชอบ</td><td align="right" style="padding:8px;font-size:12pt;color:' + C.muted + ';">อายุเคส</td></tr>' + rows + '</table>' +
    (list.length > 40 ? '<div style="font-size:12pt;color:' + C.muted + ';">แสดง 40 รายการแรกจากทั้งหมด ' + list.length + ' รายการ</div>' : '');
  var t = tpl_('reminder_admin', draft ? draft.tpl : undefined), v = { days: days, count: list.length }, subject = fill_(t.subject, v);
  var html = emailHtml_({ title: subject, preheader: fill_(t.intro, v), heading: fill_(t.heading, v), intro: fill_(t.intro, v), extraHtml: table,
    footer: t.footer ? fill_(t.footer, v) : '', buttons: [{ label: fill_(t.button, v), url: baseUrl_() }] });
  return { enabled: t.enabled !== false, subject: subject, html: html, text: subject + '\n' + baseUrl_(),
    extraTo: emailList_(t.extraTo), extraCc: emailList_(t.extraCc) };
}

// Admin: send a sample of every e-mail design to one address (Settings → ส่งอีเมลทดสอบ)
function sampleIssue_() {
  return { id: 'ISS-2026999', project: 'เครื่องพิมพ์ฉลากบาร์โค้ดไม่ตอบสนอง', reporter: 'สมชาย ใจดี', reporterEmail: '', section: 'MF', category: 'ระบบไอที',
    priority: 'Urgent', status: 'In Progress', reportedDate: '09/10/2026 09:15:00', closedDate: '', assignee: 'Neung',
    description: 'เครื่องพิมพ์ฉลากที่สายการผลิต 2 ไม่ตอบสนองตั้งแต่เช้า ลองรีสตาร์ตแล้วยังไม่หาย กระทบการติดฉลากตู้ควบคุม\nรบกวนตรวจสอบด่วนครับ', chat: [] };
}
function sendTestEmails(token, to) { apiOnly_();
  requireAdmin_(token);
  to = String(to || '').trim();
  if (!/^[^@\s]+@[^@\s]+$/.test(to)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  var i = sampleIssue_(), out = [], items = [
    ['new_admin', i, {}], ['new_reporter', i, {}], ['status_reporter', i, { oldStatusLabel: 'ใหม่' }],
    ['assigned_reporter', i, {}], ['reply_reporter', i, { message: 'รับเรื่องแล้วครับ ช่างจะเข้าไปตรวจสอบเครื่องพิมพ์ภายในวันนี้', messageLabel: 'ข้อความจากทีมงาน' }]];
  items.forEach(function (it) {
    var m = renderEmail_(it[0], it[1], it[2]); m.enabled = true; m.extraTo = []; m.extraCc = []; m.subject = '[ตัวอย่าง] ' + m.subject;
    sendMail_('test:' + it[0], i.id, [to], [], m); out.push('✓ ' + it[0]);
  });
  var c = Object.assign({}, i, { status: 'Resolved', closedDate: '09/10/2026 14:30:00' });
  var m2 = renderEmail_('status_reporter', c, { oldStatusLabel: 'กำลังแก้ไข' }); m2.extraTo = []; m2.extraCc = []; m2.subject = '[ตัวอย่าง] ' + m2.subject; sendMail_('test:status_resolved', c.id, [to], [], m2); out.push('✓ status_reporter (Resolved)');
  out.push('ส่งไปที่ ' + to + ' — ดูประวัติได้ที่แท็บ EmailLog');
  return out;
}
// ── Admin e-mail editor API (Settings → แก้ไขรูปแบบอีเมล) ─────────────────
function getEmailConfig(token) { apiOnly_();
  requireAdmin_(token);
  var general = EMAIL_VARS.slice();
  var keys = Object.keys(EMAIL_DEFAULTS).map(function (k) {
    var meta = EMAIL_META[k] || {}, vars = general.slice();
    if (k === 'reminder_admin') vars = [['days', 'จำนวนวันที่ค้าง'], ['count', 'จำนวนเคสที่ค้าง']];
    else if (k === 'status_reporter' || k === 'status_admin') vars.push(['oldStatusLabel', 'สถานะเดิม (ไทย)']);
    return { key: k, label: meta.label || k, desc: meta.desc || '', inactive: !!meta.inactive,
      adminMail: /_admin$/.test(k), reminder: k === 'reminder_admin', vars: vars, defaults: EMAIL_DEFAULTS[k] };
  });
  return { keys: keys, overrides: emailStore_(), defaultBrand: EMAIL_BASE, defaultFooter: EMAIL_FOOTER_DEFAULT, roster: emailStore_().roster };
}
function saveEmailTemplates(token, payload) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    var T = {}, src = (payload && payload.templates) || {};
    Object.keys(EMAIL_DEFAULTS).forEach(function (k) {
      var o = cleanTpl_(src[k]);
      if (Object.keys(o).length) T[k] = o;
    });
    var js = JSON.stringify({ templates: T, brand: cleanBrand_(payload && payload.brand), roster: emailStore_().roster });
    if (js.length > 45000) throw new Error('ข้อความเทมเพลตยาวเกินไป (' + js.length + ' ตัวอักษร)');
    sheet_(CONFIG.SETTINGS).getRange('B1').setNumberFormat('@').setValue(js);
    __emailStore = null;
    audit_([['Admin', 'แก้ไขแม่แบบอีเมล', '', Object.keys(T).join(', ') || '(คืนค่าเริ่มต้น)']]);
    return true;
  });
}
// Recipient roster (single list used by every To/Cc picker; selection itself is stored in Settings → admin.adminEmails / ccEmails)
function getEmailRoster(token) { apiOnly_(); requireAdmin_(token); return emailStore_().roster; }
function saveEmailRoster(token, roster) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    __emailStore = null;
    var st = emailStore_(), R = cleanRoster_(roster);
    var js = JSON.stringify({ templates: st.templates, brand: st.brand, roster: R });
    if (js.length > 45000) throw new Error('ข้อมูลยาวเกินไป');
    sheet_(CONFIG.SETTINGS).getRange('B1').setNumberFormat('@').setValue(js);
    __emailStore = null;
    audit_([['Admin', 'แก้ไขรายชื่ออีเมล', '', R.length + ' รายชื่อ']]);
    return R;
  });
}
// Builds a sample mail for the editor: draft = {tpl, brand} (unsaved), opts = {status}
function buildSample_(key, draft, opts) {
  if (!EMAIL_DEFAULTS[key]) throw new Error('ไม่รู้จักเทมเพลต: ' + key);
  draft = draft || {}; opts = opts || {};
  var d = { tpl: (draft.tpl && typeof draft.tpl === 'object') ? draft.tpl : {}, brand: draft.brand || {} };
  if (key === 'reminder_admin') {
    return buildReminder_([
      { id: 'ISS-2026012', project: 'Wiring ผิดตำแหน่งที่ตู้ควบคุม', status: 'Waiting', priority: 'High', age: 12, assignee: '' },
      { id: 'ISS-2026031', project: 'เครื่องพิมพ์ฉลากบาร์โค้ดไม่ตอบสนอง', status: 'In Progress', priority: 'Urgent', age: 9, assignee: 'Neung' },
      { id: 'ISS-2026044', project: 'ขอปรับปรุงชั้นวางอุปกรณ์', status: 'New', priority: 'Low', age: 7, assignee: '' }], 7, d);
  }
  var i = sampleIssue_();
  if (opts.status && STATUS_TH[opts.status]) i.status = opts.status;
  if (i.status === 'Resolved' || i.status === 'Closed') i.closedDate = '09/10/2026 14:30:00';
  var extra = { oldStatusLabel: 'ใหม่' };
  if (key === 'reply_reporter') { extra.message = 'รับเรื่องแล้วครับ ช่างจะเข้าไปตรวจสอบเครื่องพิมพ์ภายในวันนี้'; extra.messageLabel = 'ข้อความจากทีมงาน'; }
  return renderEmail_(key, i, extra, d);
}
function previewEmail(token, key, draft, opts) { apiOnly_();
  requireAdmin_(token);
  var m = buildSample_(key, draft, opts);
  return { subject: m.subject, html: m.html, enabled: m.enabled, extraTo: m.extraTo, extraCc: m.extraCc };
}
function sendTestEmail(token, key, draft, to, opts) { apiOnly_();
  requireAdmin_(token);
  to = String(to || '').trim();
  if (!/^[^@\s]+@[^@\s]+$/.test(to)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  var m = buildSample_(key, draft, opts);
  m.enabled = true; m.extraTo = []; m.extraCc = []; m.subject = '[ตัวอย่าง] ' + m.subject;
  sendMail_('test:' + key, 'SAMPLE', [to], [], m);
  return 'ส่งตัวอย่างไปที่ ' + to + ' แล้ว (ดูผลที่แท็บ EmailLog)';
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


// ══ Schedules auto-sync from a OneDrive / SharePoint "Anyone with the link" CSV ══
var SCHED_HEADER = ['ProjectNo', 'MVA', 'RatingVolt', 'Purchaser', 'Customer', 'DeliveryByPO', 'NewDelivery', 'ActualPlanDelivery', 'Process', 'Start-date', 'Finish-date'];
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
// Triggers for Stock / PendingOrder / Readtime / Schedules can fire at the same moment. A sync waits
// (up to ~4 min) for another one to finish instead of running alongside it. The flag expires after
// 15 min in case a run was killed. The script lock is held only for a moment, so users are not blocked.
function syncMutex_(lastKey, why, fn) {
  var P = PropertiesService.getScriptProperties(), L = LockService.getScriptLock(), until = Date.now() + 240000, me = Utilities.getUuid();
  while (true) {
    var got = false;
    if (L.tryLock(5000)) {
      try {
        var cur = String(P.getProperty('SYNC_BUSY') || ''), at = Number(cur.split('|')[0]) || 0;
        if (!cur || Date.now() - at > 15 * 60000) { P.setProperty('SYNC_BUSY', Date.now() + '|' + me + '|' + lastKey); got = true; }
      } finally { L.releaseLock(); }
    }
    if (got) break;
    if (Date.now() > until) {
      var info = { time: nowStr_(), why: why, ok: false, msg: 'ข้าม: มีการซิงค์ข้อมูลอื่นทำงานอยู่นานเกินไป — จะลองใหม่รอบถัดไป' };
      schedProp_(lastKey, JSON.stringify(info));
      return info;
    }
    Utilities.sleep(10000);
  }
  try { var res = fn(); syncAlert_(lastKey, res); return res; }
  finally { if (String(P.getProperty('SYNC_BUSY') || '').indexOf('|' + me + '|') > 0) P.deleteProperty('SYNC_BUSY'); }
}
// ── sync failure alert: the same source failing twice in a row → one e-mail to Admin, and one more when it works again ──
// SYNC_FAIL = { KEY: { n, first, msg, mailed } } · SYNC_ALERT_TO = recipients (blank = Settings → อีเมล Admin, '-' = off)
var SYNC_ALERT_NAMES = { STOCK_SYNC_LAST: 'Item stock', PO_SYNC_LAST: 'Pending Order', SCHED_SYNC_LAST: 'ตารางงานผลิต', RT_SYNC_LAST: 'Readtime',
  DOC_SYNC_LAST: 'เอกสาร (Doc)', SHIP_SYNC_LAST: 'Shipment (Estimate Cost)' }, SYNC_ALERT_N = 2;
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
function syncSchedulesRun_(why, force) { return syncMutex_('SCHED_SYNC_LAST', why, function () { return syncSchedulesInner_(why, force); }); }
function syncSchedulesInner_(why, force) {
  var url = schedProp_('SCHED_SRC_URL'), info = { time: nowStr_(), why: why };
  if (!url) throw new Error('ยังไม่ได้ตั้งค่าลิงก์ OneDrive');
  try {
    var text = downloadShared_(url);
    var hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text));
    var prev = schedSyncInfo_();
    if (!force && prev && prev.ok && prev.hash === hash) {
      info.ok = true; info.unchanged = true; info.rows = prev.rows; info.projects = prev.projects; info.hash = hash;
      info.msg = 'ไฟล์ไม่มีการเปลี่ยนแปลง';
      schedProp_('SCHED_SYNC_LAST', JSON.stringify(info)); return info;
    }
    var data = Utilities.parseCsv(text);
    var h = data[0] || [], norm = function (x) { return String(x || '').toLowerCase().replace(/[^a-z]/g, ''); };
    if (norm(h[0]) !== 'projectno' || norm(h[8]) !== 'process' || h.length < 11) throw new Error('หัวคอลัมน์ไม่ตรงรูปแบบ ต้องเป็น: ' + SCHED_HEADER.join(', '));
    var dateCols = [5, 6, 7, 9, 10], projects = {}, zero = 0;
    var rows = data.slice(1).map(function (r) {
      var o = []; for (var c = 0; c < 11; c++) o.push(String(r[c] == null ? '' : r[c]).trim());
      dateCols.forEach(function (c) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(o[c]); if (m && +m[3] < 1950) { o[c] = ''; zero++; } });
      if (o[0]) projects[o[0]] = 1;
      return o;
    }).filter(function (o) { return o.some(function (v) { return v; }); });
    if (!rows.length) throw new Error('ไฟล์ไม่มีข้อมูล');
    withLock_(function () {
      var sh = sheet_(CONFIG.SCHEDULES), all = [SCHED_HEADER].concat(rows);
      sh.clearContents();
      ensureRows_(sh, all.length);
      var rg = sh.getRange(1, 1, all.length, 11); fmtText_(rg); rg.setValues(all);
      var extra = sh.getMaxRows() - all.length; if (extra > 200) sh.deleteRows(all.length + 101, extra - 100);
      verBump_('SCHED', 'sync');
    });
    try { bomRefresh_(); } catch (e) { console.warn('bomRefresh_', e); }   // Booking BOM: need dates changed
    if (typeof wsWarmSafe_ === 'function') wsWarmSafe_('ตารางงาน');        // Workspace.gs: pre-build the shared page caches
    info.ok = true; info.rows = rows.length; info.projects = Object.keys(projects).length; info.zeroDates = zero; info.hash = hash;
    info.msg = 'อัปเดต ' + rows.length + ' แถว (' + info.projects + ' Project)';
    audit_([['System', 'ซิงค์ตารางงานจาก OneDrive', '', info.why + ' · ' + info.msg]]);
  } catch (e) {
    info.ok = false; info.msg = e.message || String(e);
    if (info.why !== 'อัตโนมัติ') audit_([['System', 'ซิงค์ตารางงานไม่สำเร็จ', '', info.msg]]);
  }
  schedProp_('SCHED_SYNC_LAST', JSON.stringify(info));
  return info;
}
function scheduleAutoSync() { trustEntry_(); if (schedProp_('SCHED_SRC_URL')) syncSchedulesRun_('อัตโนมัติ', false); }   // time trigger
function getScheduleSource(token) { apiOnly_();
  requireAdmin_(token);
  var hrs = trigHas_('scheduleAutoSync') ? Number(schedProp_('SCHED_SYNC_HOURS') || 1) : 0;
  return { url: schedProp_('SCHED_SRC_URL') || '', hours: hrs, last: schedSyncInfo_() };
}
function setScheduleSource(token, url, hours) { apiOnly_();
  requireAdmin_(token);
  url = String(url || '').trim();
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://');
  if (/_layouts\/15\/onedrive\.aspx|\/Forms\/AllItems\.aspx/i.test(url)) throw new Error('นี่คือลิงก์หน้าโฟลเดอร์ OneDrive (จากแถบที่อยู่เบราว์เซอร์) ไม่ใช่ลิงก์แชร์ไฟล์ — คลิกขวาที่ไฟล์ .csv → Share → Copy link แล้ววางลิงก์นั้นแทน');
  schedProp_('SCHED_SRC_URL', url || null);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'scheduleAutoSync') ScriptApp.deleteTrigger(t); });
  hours = Number(hours) || 0;
  if (url && hours > 0) {
    var tb = ScriptApp.newTrigger('scheduleAutoSync').timeBased();
    syncTrigger_(tb, hours, 6, 1);
    schedProp_('SCHED_SYNC_HOURS', String(hours));
  }
  audit_([['Admin', 'ตั้งค่าซิงค์ตารางงาน', '', (url ? 'ตั้งลิงก์แล้ว' : 'ลบลิงก์') + ' · ' + syncLabel_(hours)]]);
  return getScheduleSource(token);
}
function syncSchedulesNow(token) { apiOnly_(); requireAdmin_(token); return syncSchedulesRun_('สั่งโดย Admin', true); }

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
  try { if (!admSharedOff_() && String(PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE') || '') === 'control') h.warn.push('รหัสเริ่มต้น ADMIN_PASSCODE ยังเป็นค่าเดิม "control" — เปลี่ยนใน Project Settings → Script properties (หรือลบเมื่อ Admin ทุกคนตั้งรหัสส่วนตัวแล้ว)'); } catch (e) { errLog_(e, 'health passcode'); }
  h.audit = getAuditLog(token, 30);
  return h;
}
function installDailyReminder() { trustEntry_();              // run ONCE manually from the editor
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyReminder') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyReminder').timeBased().everyDays(1).atHour(8).create();
}

// ── Schedules CSV import (chunked: temp sheet → swap in one final call) ──
function importScheduleRows(token, header, rows, first, last, mode) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    var TMP = 'Schedules_Import_Tmp', book = ss_(), tmp = book.getSheetByName(TMP);
    if (first && tmp) { book.deleteSheet(tmp); tmp = null; }
    if (!tmp) tmp = book.insertSheet(TMP);
    if (rows.length) {
      var at = tmp.getLastRow() + 1;
      ensureRows_(tmp, at + rows.length);
      var r = tmp.getRange(at, 1, rows.length, 11);
      fmtText_(r); r.setValues(rows);
    }
    if (!last) return { staged: tmp.getLastRow() };
    var all = tmp.getLastRow() ? tmp.getRange(1, 1, tmp.getLastRow(), 11).getValues() : [];
    var main = sheet_(CONFIG.SCHEDULES);
    if (mode === 'replace' || main.getLastRow() < 1) {
      main.clearContents();
      all.unshift(header.slice(0, 11));
      ensureRows_(main, all.length);
      var w = main.getRange(1, 1, all.length, 11);
      fmtText_(w); w.setValues(all);
    } else if (all.length) {
      var start = main.getLastRow() + 1;
      ensureRows_(main, start + all.length);
      var a = main.getRange(start, 1, all.length, 11);
      fmtText_(a); a.setValues(all);
    }
    book.deleteSheet(tmp);
    verBump_('SCHED', verWho_(token));
    return { rows: all.length };
  });
}
function ensureRows_(sh, needed) {
  var max = sh.getMaxRows();
  if (max < needed) sh.insertRowsAfter(max, needed - max);
}
// ── Run this ONCE from the Apps Script editor (select it → ▶ Run) to authorize external requests
//    and to see exactly what OneDrive returns for each download method (View → Logs / Execution log).
function testScheduleSync() { trustEntry_();
  var url = schedProp_('SCHED_SRC_URL');
  if (!url) { Logger.log('✗ ยังไม่ได้บันทึกลิงก์ในหน้า ตารางงานการผลิต → การ์ด ☁ ซิงค์ตารางงานจาก OneDrive'); return; }
  Logger.log('ลิงก์ที่บันทึกไว้: ' + url);
  shareCandidates_(url).forEach(function (u, i) {
    try {
      var r = fetchWithCookies_(u), head = r.res ? r.res.getContentText().substring(0, 160).replace(/\s+/g, ' ') : '';
      Logger.log('#' + (i + 1) + ' ' + u + '\n   สถานะ: ' + r.trail + '\n   ข้อมูลต้นไฟล์: ' + head);
    } catch (e) { Logger.log('#' + (i + 1) + ' ' + u + '\n   ผิดพลาด: ' + e.message); }
  });
  var res = syncSchedulesRun_('ทดสอบจาก Editor', true);
  Logger.log((res.ok ? '✓ ' : '✗ ') + res.msg);
}

// ══════════════════════════════════════════════════════════════════════
//  ITEM STOCK — separate spreadsheet (auto-created in the attachments folder),
//  synced from a OneDrive "Anyone with the link" CSV (Q_ItemOnhand). Search runs on the
//  server and returns one page at a time, so the browser never loads 190k+ rows.
// ══════════════════════════════════════════════════════════════════════
var STOCK_SHEET = 'Stock';
var STOCK_HEADER = ['ITEMNO', 'DESC', 'COMMENT1', 'QTYONHAND', 'STOCKUNIT', 'LOCATION', 'PICKINGSEQ',
  'LastOfRequest_By', 'LASTCOST', 'LastOfRequisition_No', '_packed', 'LASTSHIPDT', 'ACTIVE'];
// Sheet: A–J data, K hidden packed search column (kept at K so an older sheet still reads), L LASTSHIPDT, M ACTIVE.
// Packed row = 12 fields: the 10 data columns, then [10] LASTSHIPDT (yyyymmdd or '') and [11] ACTIVE ('1' / '0' / '' = not in file)
var STOCK_NCOL = 12, STOCK_W = 11, STOCK_WW = 13, STOCK_LU_COL = 10, STOCK_ACT_COL = 11, STOCK_FMT = 3;   // FMT 3: LASTSHIPDT date formats → re-read once
var STOCK_COST_COL = 8, STOCK_REQ_COL = 9;         // LASTCOST (admin / cost code) · Requisition No (admin only)
var STOCK_ALL_MAX = 1500;                          // ≤ this many matches → return all rows at once
var STOCK_CHUNK = 15000;

// The Item-stock workbook (sheets Stock, PendingOrder, StockRT). A new workbook is created ONLY when none was
// ever set up — a temporary openById failure must not replace it (that used to orphan PendingOrder / StockRT).
function stockSS_() {
  var id = schedProp_('STOCK_SS_ID');
  if (id) {
    var err;
    for (var n = 0; n < 3; n++) {
      try { return SpreadsheetApp.openById(id); } catch (e) { err = e; Utilities.sleep(1500 * (n + 1)); }
    }
    throw new Error('เปิดไฟล์ Helpdesk_ItemStock ไม่ได้ (' + (err && err.message || err) + ') — ระบบจะลองใหม่รอบถัดไป ไม่ได้สร้างไฟล์ใหม่');
  }
  var ss = SpreadsheetApp.create('Helpdesk_ItemStock');
  try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID)); } catch (e) {}
  schedProp_('STOCK_SS_ID', ss.getId());
  return ss;
}
function stockInfo_() { try { return JSON.parse(schedProp_('STOCK_SYNC_LAST') || 'null'); } catch (e) { return null; } }
function stockMeta_() { try { return JSON.parse(schedProp_('STOCK_META') || 'null'); } catch (e) { return null; } }

// one CSV line → fields (Access export; multi-line records are joined before this)
function csvLine_(s) {
  var out = [], cur = '', q = false;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (q) { if (ch === '"') { if (s.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
function stockNum_(v) {                             // "?4380750.07" → "4380750.07"
  var s = String(v || '').replace(/[^0-9.\-]/g, '');
  return s === '' || s === '-' || s === '.' ? '' : s;
}
// LASTSHIPDT "20210331" → "20210331" (a real date) · "0" / blank / anything else → "" (never used / unknown)
// Accepts 20210331 · 2021-03-31 · 31/03/2021 or 3/31/2021 (with or without a time; order = 'dm' | 'md' from
// poDateOrder_ over a sample of the file) · Buddhist years (2564) · Excel day numbers (44286).
function stockLu_(v, order) {
  var raw = String(v == null ? '' : v).trim(), s = raw.replace(/\D/g, ''), y, m, d;
  if (!raw || /^0+$/.test(raw)) return '';
  if (/^\d{8}$/.test(raw)) { y = +s.substring(0, 4); m = +s.substring(4, 6); d = +s.substring(6, 8); }
  else if (/^\d{5}(\.\d+)?$/.test(raw)) { var t = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(raw)) * 864e5); y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate(); }
  else { var x = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(poDate_(raw, order || 'dm')); if (!x) return ''; d = +x[1]; m = +x[2]; y = +x[3]; }
  if (y > 2400) y -= 543;
  if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  return String(y) + (m < 10 ? '0' : '') + m + (d < 10 ? '0' : '') + d;
}
function stockAct_(v) { var s = String(v == null ? '' : v).trim(); return s === '' ? '' : /^(0|n|no|false|inactive)$/i.test(s) ? '0' : '1'; }
function stockLuDmy_(s) { return s && s.length === 8 ? s.substring(6, 8) + '/' + s.substring(4, 6) + '/' + s.substring(0, 4) : ''; }
// ix = { lu, act } column positions of LASTSHIPDT / ACTIVE in the file (-1 = not there)
function stockRow_(f, ix) {
  var r = [];
  for (var c = 0; c < 10; c++) r.push(String(f[c] == null ? '' : f[c]).replace(/[\t\r\n]+/g, ' ').trim());
  r[3] = stockNum_(r[3]); r[8] = stockNum_(r[8]);
  var lu = ix && ix.lu >= 0 ? stockLu_(f[ix.lu], ix.luOrder) : '', act = ix && ix.act >= 0 ? stockAct_(f[ix.act]) : '';
  r.push([r.join('\t'), lu, act].join('\t'), lu, act);   // K packed · L LASTSHIPDT · M ACTIVE
  return r;
}

function syncStockRun_(why, force) { return syncMutex_('STOCK_SYNC_LAST', why, function () { return syncStockInner_(why, force); }); }
function syncStockInner_(why, force) {
  var url = schedProp_('STOCK_SRC_URL'), info = { time: nowStr_(), why: why }, t0 = Date.now();
  if (!url) throw new Error('ยังไม่ได้ตั้งค่าลิงก์ OneDrive ของ Item stock');
  try {
    var text = downloadShared_(url), lap = function (k) { tm[k] = Math.round((Date.now() - t1) / 1000); t1 = Date.now(); }, tm = {}, t1 = t0;
    lap('dl');
    var hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text));
    var prev = stockInfo_();
    if (!force && prev && prev.ok && prev.hash === hash && prev.fmt === STOCK_FMT) {
      info.ok = true; info.unchanged = true; info.rows = prev.rows; info.hash = hash; info.msg = 'ไฟล์ไม่มีการเปลี่ยนแปลง';
      schedProp_('STOCK_SYNC_LAST', JSON.stringify(info)); return info;
    }
    var lines = text.split(/\r?\n/); text = null;
    var head = csvLine_(lines[0] || '').map(function (x) { return String(x).trim().toUpperCase(); });
    if (head[0] !== 'ITEMNO' || head[3] !== 'QTYONHAND' || head[8] !== 'LASTCOST' || head.length < 10)
      throw new Error('หัวคอลัมน์ไม่ตรงรูปแบบ ต้องเป็น: ' + STOCK_HEADER.slice(0, 10).join(', ') + ' (ต่อด้วย LASTSHIPDT, ACTIVE ได้)');
    var ix = { lu: head.indexOf('LASTSHIPDT') >= 0 ? head.indexOf('LASTSHIPDT') : head.indexOf('LASTUSED'), act: head.indexOf('ACTIVE') }, nOff = 0, nLu = 0, luRaw = '';   // LASTSHIPDT (older files: LASTUSED)
    if (ix.lu >= 0) {                                                 // day / month order of LASTSHIPDT from a sample of the file
      var smp = [];
      for (var si = 1; si < lines.length && smp.length < 3000; si += Math.max(1, Math.floor(lines.length / 3000))) { var sf = csvLine_(lines[si] || ''); if (sf[ix.lu]) smp.push([String(sf[ix.lu]).trim()]); }
      ix.luOrder = poDateOrder_(smp, 0);
      for (var sj = 0; sj < smp.length && !luRaw; sj++) if (!/^0*$/.test(smp[sj][0])) luRaw = smp[sj][0];   // shown in the sync message
    }
    var rows = [], locs = {}, codes = {}, bys = {};
    for (var i = 1, buf = ''; i < lines.length; i++) {
      buf = buf ? buf + ' ' + lines[i] : lines[i];
      if (!buf) continue;
      if ((buf.match(/"/g) || []).length % 2) continue;      // quoted field spans a line break → join next line
      var r = stockRow_(csvLine_(buf), ix); buf = '';
      if (!r[0]) continue;
      if (r[12] === '0') nOff++;
      if (r[11]) nLu++;
      rows.push(r); codes[r[0]] = 1; if (r[5]) locs[r[5]] = (locs[r[5]] || 0) + 1; if (r[7]) bys[r[7]] = (bys[r[7]] || 0) + 1;
    }
    lines = null;
    if (!rows.length) throw new Error('ไฟล์ไม่มีข้อมูล');
    lap('parse');

    // Write in place: the "Stock" sheet keeps its sheet ID and the other sheets (PendingOrder, StockRT) are never touched.
    // (Before: a temp sheet was swapped in and every other sheet in the workbook was deleted.)
    var ss = stockSS_(), sh = ss.getSheetByName(STOCK_SHEET) || ss.insertSheet(STOCK_SHEET);
    var left = ss.getSheetByName(STOCK_SHEET + '_new'); if (left) ss.deleteSheet(left);   // leftover of the old method
    var need = rows.length + 1;
    if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
    if (sh.getMaxColumns() < STOCK_WW) sh.insertColumnsAfter(sh.getMaxColumns(), STOCK_WW - sh.getMaxColumns());
    sh.clearContents();
    sh.getRange(1, 1, need, STOCK_WW).setNumberFormat('@');
    sh.getRange(1, 1, 1, STOCK_WW).setValues([STOCK_HEADER]).setFontWeight('bold');
    for (var s = 0; s < rows.length; s += STOCK_CHUNK) {
      var blk = rows.slice(s, s + STOCK_CHUNK);
      sh.getRange(s + 2, 1, blk.length, STOCK_WW).setValues(blk);
      SpreadsheetApp.flush();
    }
    var spare = sh.getMaxRows() - need; if (spare > 200) sh.deleteRows(need + 101, spare - 100);
    sh.setFrozenRows(1); fitCols_(sh, STOCK_WW); sh.hideColumns(STOCK_W);
    lap('write');

    var locList = Object.keys(locs).sort().map(function (k) { return [k, locs[k]]; });
    schedProp_('STOCK_META', JSON.stringify({ rows: rows.length, items: Object.keys(codes).length, locations: locList, bys: stockUnitList_(bys), time: info.time }));
    schedProp_('STOCK_HASH', hash);
    try { stockWarm_(rows.map(function (r) { return r[STOCK_W - 1]; }), hash); stockBundle_(); } catch (e) {}   // prime fast caches (Item stock usable now)
    lap('cache');
    // Stock ช่วยใช้ history, Booking BOM, order tracking and the shared page caches run in a SECOND execution
    // (stockAfterSync, own 6-min budget). Doing everything in one run went past the Apps Script time limit.
    var nRows = rows.length; rows = null;
    var post = stockPostQueue_(why);
    info.ok = true; info.rows = nRows; info.items = Object.keys(codes).length; info.hash = hash; info.fmt = STOCK_FMT;
    info.t = tm; info.post = post;
    info.cols = (ix.lu >= 0 ? 'LASTSHIPDT ' : '') + (ix.act >= 0 ? 'ACTIVE' : ''); info.inactive = nOff;
    info.secs = Math.round((Date.now() - t0) / 1000);
    info.msg = 'อัปเดต ' + nRows.toLocaleString() + ' แถว (' + info.items.toLocaleString() + ' รายการ) ใช้เวลา ' + info.secs + ' วินาที' +
      (ix.act >= 0 ? ' · เลิกใช้ (ACTIVE=0) ' + nOff.toLocaleString() + ' แถว' : '') +
      (ix.lu >= 0 ? ' · มีวันที่ LASTSHIPDT ' + nLu.toLocaleString() + ' แถว' + (!nLu && luRaw ? ' (อ่านรูปแบบ "' + luRaw.substring(0, 20) + '" ไม่ได้)' : '') : '') + (ix.lu < 0 || ix.act < 0 ? ' · ไฟล์ไม่มีคอลัมน์ ' + [ix.lu < 0 ? 'LASTSHIPDT' : '', ix.act < 0 ? 'ACTIVE' : ''].filter(String).join(', ') : '') +
      ' (ดาวน์โหลด ' + tm.dl + ' · อ่าน ' + tm.parse + ' · เขียนชีต ' + tm.write + ' วินาที)' +
      (post === 'queued' ? ' · ' + STOCK_POST_WAIT : post === 'done' ? ' · คำนวณ Stock ช่วยใช้ / BOM / ติดตามใบสั่ง เสร็จแล้ว' : ' · คำนวณต่อไม่สำเร็จ: ' + post);
    audit_([['System', 'ซิงค์ Item stock จาก OneDrive', '', info.why + ' · ' + info.msg]]);
  } catch (e) {
    info.ok = false; info.msg = e.message || String(e);
    if (info.why !== 'อัตโนมัติ') audit_([['System', 'ซิงค์ Item stock ไม่สำเร็จ', '', info.msg]]);
  }
  schedProp_('STOCK_SYNC_LAST', JSON.stringify(info));
  return info;
}
// ── Fast data cache ──────────────────────────────────────────────────
// Reading 190k cells from the sheet costs ~3–6 s per search. Instead keep the packed rows
// gzip-compressed in CacheService (chunks ≤ 90KB, 6 h) → one getAll() + unzip ≈ 0.3–0.8 s.
var STOCK_CACHE_TTL = 21600, STOCK_CHUNK_B64 = 90000, _stockMem = null;
function stockWarm_(packed, hash) {
  var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(packed.join('\n'), 'text/plain')).getBytes());
  var put = {}, n = Math.ceil(b64.length / STOCK_CHUNK_B64);
  for (var i = 0; i < n; i++) put['stkd_' + hash.substring(0, 10) + '_' + i] = b64.substring(i * STOCK_CHUNK_B64, (i + 1) * STOCK_CHUNK_B64);
  var cache = CacheService.getScriptCache();
  for (var keys = Object.keys(put), k = 0; k < keys.length; k += 30) {
    var part = {}; keys.slice(k, k + 30).forEach(function (x) { part[x] = put[x]; });
    cache.putAll(part, STOCK_CACHE_TTL);
  }
  cache.put('stkd_' + hash.substring(0, 10) + '_n', String(n), STOCK_CACHE_TTL);
  _stockMem = { hash: hash, rows: packed };
  try { stockIdxWarm_(packed, hash); } catch (e) { errLog_(e, 'stockWarm_ index'); }
  return n;
}
function stockData_() {
  var hash = schedProp_('STOCK_HASH') || '';
  if (_stockMem && _stockMem.hash === hash) return _stockMem.rows;
  var cache = CacheService.getScriptCache(), pre = 'stkd_' + hash.substring(0, 10) + '_', n = Number(cache.get(pre + 'n') || 0);
  if (hash && n) {
    var keys = []; for (var i = 0; i < n; i++) keys.push(pre + i);
    var got = cache.getAll(keys), parts = [], ok = true;
    for (var j = 0; j < n; j++) { if (got[keys[j]] == null) { ok = false; break; } parts.push(got[keys[j]]); }
    if (ok) {
      try {
        var txt = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(parts.join('')), 'application/x-gzip')).getDataAsString();
        _stockMem = { hash: hash, rows: txt.split('\n') }; return _stockMem.rows;
      } catch (e) { errLog_(e, 'Code:1956'); }
    }
  }
  var sh = stockSS_().getSheetByName(STOCK_SHEET);           // cache miss → read sheet once, then re-prime
  if (!sh || sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, STOCK_W, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); });
  try { if (hash) stockWarm_(rows, hash); } catch (e) { _stockMem = { hash: hash, rows: rows }; }
  return rows;
}
// ── CODE index: Item stock rows split into 256 buckets by CODE (cache, per STOCK_HASH) ──────────────
// A lookup of a few CODEs (Item 360, Order Item info, costs, the retired-CODE check, BOM preview) reads only
// their buckets (~30 KB each) instead of unpacking all 190k rows. Built with the fast cache at sync time;
// a missing bucket rebuilds the whole index from stockData_() once.
var SIDX_N = 256, _sidxMem = null;
function sidxOf_(k) { var h = 5381; for (var i = 0; i < k.length; i++) h = ((h << 5) + h + k.charCodeAt(i)) | 0; return (h >>> 0) % SIDX_N; }
function stockIdxWarm_(packed, hash) {
  var B = []; for (var i = 0; i < SIDX_N; i++) B.push([]);
  for (var j = 0; j < packed.length; j++) { var p = packed[j], t = p.indexOf('\t'); if (t < 0) continue; B[sidxOf_(ordCodeKey_(p.substring(0, t)))].push(p); }
  var pre = 'sidx_' + hash.substring(0, 10) + '_', put = {}, C = CacheService.getScriptCache();
  B.forEach(function (rows, i) { put[pre + i] = rows.length ? Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(rows.join('\n'), 'text/plain')).getBytes()) : '-'; });
  var keys = Object.keys(put);
  for (var k = 0; k < keys.length; k += 40) { var part = {}; keys.slice(k, k + 40).forEach(function (x) { part[x] = put[x]; }); try { C.putAll(part, STOCK_CACHE_TTL); } catch (e) { errLog_(e, 'stockIdxWarm_'); } }
  _sidxMem = { hash: hash, B: {} }; B.forEach(function (rows, i) { _sidxMem.B[i] = rows; });
}
// want = { CODE: 1 } → the packed Item stock rows of those CODEs (every location)
function stockRowsFor_(want) {
  var hash = schedProp_('STOCK_HASH') || '', ks = Object.keys(want || {}).map(ordCodeKey_).filter(Boolean);
  if (!ks.length) return [];
  if (!hash) { var w0 = {}; ks.forEach(function (k) { w0[k] = 1; }); return stockData_().filter(function (p) { var t = p.indexOf('\t'); return t >= 0 && w0[ordCodeKey_(p.substring(0, t))]; }); }   // no sync yet: plain scan
  if (!_sidxMem || _sidxMem.hash !== hash) _sidxMem = { hash: hash, B: {} };
  var need = {}; ks.forEach(function (k) { var b = sidxOf_(k); if (!_sidxMem.B[b]) need[b] = 1; });
  var nb = Object.keys(need);
  if (nb.length) {
    var pre = 'sidx_' + hash.substring(0, 10) + '_', got = {};
    try { got = CacheService.getScriptCache().getAll(nb.map(function (b) { return pre + b; })); } catch (e) { errLog_(e, 'stockRowsFor_ cache'); }
    if (nb.some(function (b) { return got[pre + b] == null; })) { stockIdxWarm_(stockData_(), hash); }   // evicted → rebuild once
    else nb.forEach(function (b) { var v = got[pre + b]; _sidxMem.B[b] = v === '-' ? [] : Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(v), 'application/x-gzip')).getDataAsString().split('\n'); });
  }
  var w = {}; ks.forEach(function (k) { w[k] = 1; });
  var out = [], seen = {};
  ks.forEach(function (k) { var b = sidxOf_(k); if (seen[b]) return; seen[b] = 1; (_sidxMem.B[b] || []).forEach(function (p) { var t = p.indexOf('\t'); if (t >= 0 && w[ordCodeKey_(p.substring(0, t))]) out.push(p); }); });
  return out;
}
// time trigger every ~5 h keeps the cache warm so nobody hits the slow path (installed by setStockSource)
function stockKeepWarm() { trustEntry_(); try { stockData_(); stockBundle_(); } catch (e) { errLog_(e, 'Code:1999'); } }

// ── Browser-side search bundle ───────────────────────────────────────
// Public columns only (0–7: CODE…LastOfRequest_By). LASTCOST / Requisition No never leave the server.
// + [8] LASTSHIPDT, [9] ACTIVE (public: when the code was last used / still open in the Official system)
var STOCK_PUB_COLS = 8;
function stockBundle_() {
  var hash = schedProp_('STOCK_HASH') || '', cache = CacheService.getScriptCache(), pre = 'stkb' + STOCK_FMT + '_' + hash.substring(0, 10) + '_';
  var n = Number(cache.get(pre + 'n') || 0);
  if (hash && n) {
    var keys = []; for (var i = 0; i < n; i++) keys.push(pre + i);
    var got = cache.getAll(keys), parts = [];
    for (var j = 0; j < n; j++) { if (got[keys[j]] == null) { parts = null; break; } parts.push(got[keys[j]]); }
    if (parts) return { hash: hash, b64: parts.join(''), v: STOCK_FMT };
  }
  var pub = stockData_().map(function (p) { var f = p.split('\t'); return f.slice(0, STOCK_PUB_COLS).concat([f[STOCK_LU_COL] || '', f[STOCK_ACT_COL] || '']).join('\t'); });
  var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(pub.join('\n'), 'text/plain')).getBytes());
  try {
    var put = {}, m = Math.ceil(b64.length / STOCK_CHUNK_B64);
    for (var k = 0; k < m; k++) put[pre + k] = b64.substring(k * STOCK_CHUNK_B64, (k + 1) * STOCK_CHUNK_B64);
    var ks = Object.keys(put);
    for (var x = 0; x < ks.length; x += 30) { var part = {}; ks.slice(x, x + 30).forEach(function (y) { part[y] = put[y]; }); cache.putAll(part, STOCK_CACHE_TTL); }
    cache.put(pre + 'n', String(m), STOCK_CACHE_TTL);
  } catch (e) { errLog_(e, 'Code:2022'); }
  return { hash: hash, b64: b64, v: STOCK_FMT };
}
// public: gzip+base64 of public columns; the page stores it in IndexedDB keyed by hash
function getStockBundle() { apiOnly_(); return stockBundle_(); }

// public: LASTCOST / Requisition No for the rows on screen (keys = ["CODE|LOCATION", ...], max 200)
function getStockCosts(token, costCode, keys) { apiOnly_();
  var admin = isAdmin_(token), cost = admin || stockCostOk_(costCode);
  if (!cost && !admin) return { cost: false, admin: false, map: {} };
  var want = {}, codes = {};
  (keys || []).slice(0, 200).forEach(function (k) { k = String(k); want[k] = 1; codes[k.split('|')[0]] = 1; });
  var map = {}, rows = stockRowsFor_(codes);                       // CODE index: only these CODEs' buckets
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i];
    if (!codes[p.substring(0, p.indexOf('\t'))]) continue;   // cheap code check before splitting
    var f = p.split('\t'), k = f[0] + '|' + f[5];
    if (!want[k]) continue;
    if (!map[k]) map[k] = [cost ? f[STOCK_COST_COL] : '', admin ? f[STOCK_REQ_COL] : ''];
  }
  return { cost: cost, admin: admin, map: map };
}

function stockAutoSync() { trustEntry_(); if (schedProp_('STOCK_SRC_URL')) syncStockRun_('อัตโนมัติ', false); }   // time trigger

// ── after a Stock sync: second stage in its own execution ──
// Stage 1 (the sync) only downloads, writes the sheet and primes the search cache. This stage recomputes what
// depends on the new quantities: Stock ช่วยใช้ history (StockHistory / StockChangeLog), Booking BOM,
// order tracking + notifications and the shared page caches. A one-off time trigger starts it ~30 s later.
var STOCK_POST_WAIT = 'กำลังคำนวณ Stock ช่วยใช้ / Booking BOM / ติดตามใบสั่ง ต่อเบื้องหลัง (1–3 นาที)';
function stockPostQueue_(why) { return postQueue_('stock', why); }
// second stage after a sync, started ~30 s later by a one-off trigger (own 6-min budget):
//   stock → stockAfterSync (Stock ช่วยใช้ history, Booking BOM, order tracking, page caches)
//   po    → pendingAfterSync (Booking BOM, order tracking + notifications, page caches)
var POST_KIND = { stock: ['STOCK_POST', 'stockAfterSync', function (w) { return stockPost_(w); }],
  po: ['PO_POST', 'pendingAfterSync', function (w) { return pendingPost_(w); }],
  ship: ['SHIP_POST', 'shipAfterSync', function (w) { return shipPost_(w); }] };
var PO_POST_WAIT = 'กำลังคำนวณ Booking BOM / ติดตามใบสั่ง ต่อเบื้องหลัง (1–2 นาที)';
function postQueue_(kind, why) {
  var K = POST_KIND[kind];
  schedProp_(K[0], JSON.stringify({ why: why, at: Date.now() }));
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === K[1]) ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger(K[1]).timeBased().after(30 * 1000).create();
    return 'queued';
  } catch (e) {                                    // no trigger available (quota / permission) → do it here
    console.warn('postQueue_ ' + kind, e);
    try { schedProp_(K[0], null); K[2](why); return 'done'; } catch (e2) { return String(e2 && e2.message || e2); }
  }
}
function pendingAfterSync() { trustEntry_();                      // trigger handler (one-off)
  try { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pendingAfterSync') ScriptApp.deleteTrigger(t); }); } catch (e) {}
  var job = null; try { job = JSON.parse(schedProp_('PO_POST') || 'null'); } catch (e) {}
  if (!job) return;
  syncMutex_('PO_POST_LAST', job.why, function () { schedProp_('PO_POST', null); return pendingPost_(job.why); });
}
function pendingPost_(why) {
  var t0 = Date.now(), done = [], fail = [], step = function (nm, fn) {
    var t = Date.now(); try { fn(); done.push(nm + ' ' + Math.round((Date.now() - t) / 1000) + 's'); } catch (e) { fail.push(nm); console.warn('pendingPost_ ' + nm, e); }
  };
  step('Lead time จริง', function () { if (typeof ltLog_ === 'function') ltLog_(ltPendRows_()); });
  step('Booking BOM', function () { bomRefresh_(); });
  step('ติดตามใบสั่ง', function () { if (typeof trkScanSafe_ === 'function') trkScanSafe_('Pending Order'); });
  step('สถิติ', function () { if (typeof statBuild_ === 'function' && schedProp_('SHIP_VER')) statBuild_(); });
  var secs = Math.round((Date.now() - t0) / 1000), info = { time: nowStr_(), why: why, ok: !fail.length, secs: secs, steps: done, fail: fail };
  schedProp_('PO_POST_LAST', JSON.stringify(info));
  try {
    var last = poInfo_();
    if (last && last.ok) {
      last.msg = String(last.msg || '').replace(' · ' + PO_POST_WAIT, '') + ' · คำนวณต่อ' + (fail.length ? 'ไม่ครบ (' + fail.join(', ') + ')' : 'เสร็จ') + ' ' + info.time.substring(11, 16) + ' (' + secs + ' วินาที)';
      last.post = fail.length ? 'fail' : 'done'; schedProp_('PO_SYNC_LAST', JSON.stringify(last));
    }
  } catch (e) { errLog_(e, 'Code:2092'); }
  perf_('pendingPost_ ' + done.join(', '), t0);
  return info;
}
function stockAfterSync() { trustEntry_();                        // trigger handler (one-off)
  try { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'stockAfterSync') ScriptApp.deleteTrigger(t); }); } catch (e) {}
  var job = null; try { job = JSON.parse(schedProp_('STOCK_POST') || 'null'); } catch (e) {}
  if (!job) return;
  syncMutex_('STOCK_POST_LAST', job.why, function () { schedProp_('STOCK_POST', null); return stockPost_(job.why); });
}
function stockPost_(why) {
  var t0 = Date.now(), done = [], fail = [], step = function (nm, fn) {
    var t = Date.now(); try { fn(); done.push(nm + ' ' + Math.round((Date.now() - t) / 1000) + 's'); } catch (e) { fail.push(nm); console.warn('stockPost_ ' + nm, e); }
  };
  // rows for rsTrack_: [CODE, …, QTY at 3, …, packed at K] rebuilt from the cached packed rows (no sheet read)
  var rows = stockData_().map(function (p) { var f = p.split('\t'), r = f.slice(0, 10); r[STOCK_W - 1] = p; return r; });
  step('Stock ช่วยใช้', function () { rsTrack_(rows); CacheService.getScriptCache().remove('rs_flags'); });
  rows = null;
  step('Booking BOM', function () { bomRefresh_(); });
  step('ติดตามใบสั่ง', function () { if (typeof trkScanSafe_ === 'function') trkScanSafe_('Item stock'); });
  step('สถิติ', function () { if (typeof statBuild_ === 'function' && schedProp_('SHIP_VER')) statBuild_(); });
  var secs = Math.round((Date.now() - t0) / 1000), info = { time: nowStr_(), why: why, ok: !fail.length, secs: secs, steps: done, fail: fail };
  schedProp_('STOCK_POST_LAST', JSON.stringify(info));
  try {                                             // show the result on the sync card
    var last = stockInfo_();
    if (last && last.ok) {
      last.msg = String(last.msg || '').replace(' · ' + STOCK_POST_WAIT, '') + ' · คำนวณต่อ' + (fail.length ? 'ไม่ครบ (' + fail.join(', ') + ')' : 'เสร็จ') + ' ' + info.time.substring(11, 16) + ' (' + secs + ' วินาที)';
      last.post = fail.length ? 'fail' : 'done'; schedProp_('STOCK_SYNC_LAST', JSON.stringify(last));
    }
  } catch (e) { errLog_(e, 'Code:2121'); }
  perf_('stockPost_ ' + done.join(', '), t0);
  return info;
}
// Admin / editor: run the second stage now (e.g. after a sync that stopped at the time limit)
function stockPostNow(token) { trustEntry_(); requireAdmin_(token); return syncMutex_('STOCK_POST_LAST', 'สั่งโดย Admin', function () { schedProp_('STOCK_POST', null); return stockPost_('สั่งโดย Admin'); }); }
function getStockSource(token) { apiOnly_();
  requireAdmin_(token);
  var hrs = trigHas_('stockAutoSync') ? Number(schedProp_('STOCK_SYNC_HOURS') || 8) : 0;
  var id = schedProp_('STOCK_SS_ID');
  return { url: schedProp_('STOCK_SRC_URL') || '', hours: hrs, last: stockInfo_(), sheetUrl: id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : '' };
}
function setStockSource(token, url, hours) { apiOnly_();
  requireAdmin_(token);
  url = String(url || '').trim();
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://');
  if (/_layouts\/15\/onedrive\.aspx|\/Forms\/AllItems\.aspx/i.test(url)) throw new Error('นี่คือลิงก์หน้าโฟลเดอร์ OneDrive ไม่ใช่ลิงก์แชร์ไฟล์ — คลิกขวาที่ไฟล์ .csv → Share → Copy link แล้ววางลิงก์นั้นแทน');
  schedProp_('STOCK_SRC_URL', url || null);
  ScriptApp.getProjectTriggers().forEach(function (t) { var h = t.getHandlerFunction(); if (h === 'stockAutoSync' || h === 'stockKeepWarm') ScriptApp.deleteTrigger(t); });
  if (url) ScriptApp.newTrigger('stockKeepWarm').timeBased().everyHours(4).create();
  hours = Number(hours) || 0;
  if (url && hours > 0) {
    var tb = ScriptApp.newTrigger('stockAutoSync').timeBased();
    syncTrigger_(tb, hours, 5, 8);
    schedProp_('STOCK_SYNC_HOURS', String(hours));
  }
  audit_([['Admin', 'ตั้งค่าซิงค์ Item stock', '', (url ? 'ตั้งลิงก์แล้ว' : 'ลบลิงก์') + ' · ' + syncLabel_(hours)]]);
  return getStockSource(token);
}
function syncStockNow(token) { apiOnly_(); requireAdmin_(token); return syncStockRun_('สั่งโดย Admin', true); }

function stockUnitList_(u) { return Object.keys(u).sort(function (a, b) { return u[b] - u[a] || a.localeCompare(b); }).map(function (k) { return [k, u[k]]; }); }
// public: summary for the page header
function getStockMeta() { apiOnly_();
  var m = stockMeta_() || {}, l = stockInfo_();
  m.hash = (schedProp_('STOCK_HASH') || '').substring(0, 10);
  if (m.rows && !m.bys) {                            // data synced before this list existed → build once
    try {
      var sh = stockSS_().getSheetByName(STOCK_SHEET), u = {};
      sh.getRange(2, 8, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { var k = String(r[0]).trim(); if (k) u[k] = (u[k] || 0) + 1; });
      m.bys = stockUnitList_(u); schedProp_('STOCK_META', JSON.stringify(m));
    } catch (e) { m.bys = []; }
  }
  return { hash: m.hash || '', rows: m.rows || 0, items: m.items || 0, locations: m.locations || [], bys: m.bys || [], updated: m.time || '', lastOk: l ? !!l.ok : null };
}

// public search. q: words (all must match), field: all|code|desc, loc: LOCATION filter ('' = all)
// the code lives only in Script Properties (STOCK_COST_CODE) — not set = nobody but Admin sees cost
function stockCostCode_() { return String(schedProp_('STOCK_COST_CODE') || ''); }
function stockCostOk_(code) { var c = String(code || ''), real = stockCostCode_(); return !!c && !!real && c === real; }
// public: user enters the cost code to reveal LASTCOST (case-sensitive)
function verifyStockCostCode(code) { apiOnly_();
  var ok = stockCostOk_(code);
  if (!ok) Utilities.sleep(800);                     // slow down guessing
  return { ok: ok };
}
function getStockCostCode(token) { apiOnly_(); requireAdmin_(token); return { code: stockCostCode_() }; }
function setStockCostCode(token, code) { apiOnly_();
  requireAdmin_(token);
  code = String(code || '').trim();
  if (code.length < 4 || code.length > 40) throw new Error('รหัสต้องยาว 4–40 ตัวอักษร');
  schedProp_('STOCK_COST_CODE', code);
  audit_([['Admin', 'เปลี่ยนรหัสดูราคา Item stock', '', '']]);
  return { code: code };
}

// act: '' = all · 'on' = hide codes closed in the Official system (ACTIVE=0) · 'off' = only those
function searchStock(token, q, field, loc, page, size, by, sort, costCode, act) { apiOnly_();
  var admin = isAdmin_(token), cost = admin || stockCostOk_(costCode);
  size = Math.min(Math.max(Number(size) || 50, 10), 100); page = Math.max(1, Number(page) || 1);
  q = String(q || '').toLowerCase().replace(/\s+/g, ' ').trim().substring(0, 80);
  field = { code: 'code', desc: 'desc' }[field] || 'all'; loc = String(loc || '').trim(); by = String(by || '').trim();
  sort = /^(code|desc|qty|unit|loc|cost|used)_(asc|desc)$/.test(String(sort || '')) ? String(sort) : '';
  act = act === 'on' || act === 'off' ? act : '';
  var key = 'stk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    [schedProp_('STOCK_HASH') || '', q, field, loc, page, size, admin ? 1 : 0, by, sort, cost ? 1 : 0, act, STOCK_FMT].join('|')));
  var cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var vals = stockData_();
  if (!vals.length) return { total: 0, page: 1, pages: 1, rows: [], admin: admin, cost: cost, empty: true };
  var terms = q ? q.split(' ') : [], hits = [];
  for (var i = 0; i < vals.length; i++) {
    var p = vals[i]; if (!p) continue;
    var f = p.split('\t');
    if (loc && f[5] !== loc) continue;
    if (by && f[7] !== by) continue;            // filter: LastOfRequest_By
    if (act && (f[STOCK_ACT_COL] === '0') !== (act === 'off')) continue;
    var rank = 2;
    if (terms.length) {
      var code = f[0].toLowerCase(), desc = (f[1] + ' ' + f[2]).toLowerCase();
      var hay = field === 'code' ? code : field === 'desc' ? desc : code + ' ' + desc, ok = true;
      for (var t = 0; t < terms.length; t++) if (hay.indexOf(terms[t]) < 0) { ok = false; break; }
      if (!ok) continue;
      if (field !== 'desc') rank = code === q ? 0 : code.indexOf(q) === 0 ? 1 : 2;
    }
    hits.push([rank, i, f]);
  }
  if (sort === 'cost_asc' || sort === 'cost_desc') { if (!cost) sort = ''; }
  if (sort) {
    var sp = sort.split('_'), col = { code: 0, desc: 1, qty: 3, unit: 4, loc: 5, cost: 8, used: 10 }[sp[0]], dir = sp[1] === 'desc' ? -1 : 1;
    hits.sort(function (a, b) {
      var x = a[2][col] || '', y = b[2][col] || '', d;
      if (col === 3 || col === 8) { x = x === '' ? -Infinity : Number(x); y = y === '' ? -Infinity : Number(y); d = x - y; }
      else d = x < y ? -1 : x > y ? 1 : 0;
      return d * dir || a[1] - b[1];
    });
  } else if (terms.length) hits.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
  // small result → send every match once; the browser pages locally (next page = instant)
  var all = hits.length <= STOCK_ALL_MAX;
  var pages = Math.max(1, Math.ceil(hits.length / size)); if (page > pages) page = pages;
  var rows = (all ? hits : hits.slice((page - 1) * size, page * size)).map(function (h) {
    var f = h[2].slice(0, STOCK_NCOL); while (f.length < STOCK_NCOL) f.push('');
    if (!cost) f[STOCK_COST_COL] = '';
    if (!admin) f[STOCK_REQ_COL] = '';
    return f;
  });
  var res = { total: hits.length, page: page, pages: pages, rows: rows, admin: admin, cost: cost, all: all };
  try { var js = JSON.stringify(res); if (js.length < 95000) cache.put(key, js, 600); } catch (e) {}
  return res;
}

// Run ONCE from the editor (▶ Run) after saving the link, to authorize and see timing in the log.
function testStockSync() { trustEntry_();
  if (!schedProp_('STOCK_SRC_URL')) { Logger.log('✗ ยังไม่ได้บันทึกลิงก์ในหน้า Item stock → การ์ด ☁ ซิงค์ Item stock'); return; }
  var r = syncStockRun_('ทดสอบจาก Editor', true);
  Logger.log((r.ok ? '✓ ' : '✗ ') + r.msg);
}
// ══════════════════════════════════════════════════════════════════════
//  PENDING ORDER — PR / PO tracking, synced from a OneDrive "Anyone with the link" CSV.
//  Stored in the Helpdesk_ItemStock spreadsheet (sheet "PendingOrder"). The whole table is
//  small enough to send to the browser once (gzip, cached) and filtered there.
// ══════════════════════════════════════════════════════════════════════
var PO_SHEET = 'PendingOrder';
var PO_HEADER = ['Item_Id', 'Requisition_No', 'PO_NO', 'Specification_No', 'Status', 'Item_Name', 'Request_Date',
  'EXPARRIVAL', 'PO_Issue_Date', 'PO_Delivery', 'Record_By', 'Value', 'Request_By', 'Quantity', 'Unit', 'Vendor'];
var PO_VENDOR_KEYS = ['vendor', 'vendorname', 'supplier', 'suppliername', 'vendorid', 'supplierid'];   // optional column (supplier score)
var PO_DATE_COLS = [6, 7, 8, 9];                   // Request_Date, EXPARRIVAL, PO_Issue_Date, PO_Delivery
var PO_QTY_COL = 13;

function poInfo_() { try { return JSON.parse(schedProp_('PO_SYNC_LAST') || 'null'); } catch (e) { return null; } }
function poKey_(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

// Dates in the export may be d/m/y or m/d/y (Access). Decide per column from values whose day part > 12.
function poDateOrder_(rows, c) {
  var dm = 0, md = 0;
  for (var i = 0; i < rows.length; i++) {
    var m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(rows[i][c]); if (!m) continue;
    if (+m[1] > 12) dm++; else if (+m[2] > 12) md++;
  }
  return md > dm ? 'md' : 'dm';
}
function poDate_(v, order) {
  v = String(v || '').trim(); if (!v) return '';
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v), d, mo, y;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else {
    m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(v); if (!m) return v;
    d = order === 'md' ? +m[2] : +m[1]; mo = order === 'md' ? +m[1] : +m[2]; y = +m[3];
    if (y < 100) y += 2000; else if (y > 2400) y -= 543;
  }
  if (y < 1950 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return (d < 10 ? '0' : '') + d + '/' + (mo < 10 ? '0' : '') + mo + '/' + y;
}

function syncPendingRun_(why, force) { return syncMutex_('PO_SYNC_LAST', why, function () { return syncPendingInner_(why, force); }); }
function syncPendingInner_(why, force) {
  var url = schedProp_('PO_SRC_URL'), info = { time: nowStr_(), why: why }, t0 = Date.now();
  if (!url) throw new Error('ยังไม่ได้ตั้งค่าลิงก์ OneDrive ของ Pending Order');
  try {
    var text = downloadShared_(url);
    var hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text));
    var prev = poInfo_();
    if (!force && prev && prev.ok && prev.hash === hash) {
      info.ok = true; info.unchanged = true; info.rows = prev.rows; info.hash = hash; info.msg = 'ไฟล์ไม่มีการเปลี่ยนแปลง';
      schedProp_('PO_SYNC_LAST', JSON.stringify(info)); return info;
    }
    var lines = text.split(/\r?\n/); text = null;
    var head = csvLine_(lines[0] || '').map(poKey_), idx = PO_HEADER.map(function (h) { return head.indexOf(poKey_(h)); });
    if (idx[15] < 0) PO_VENDOR_KEYS.some(function (k) { var j = head.indexOf(k); if (j >= 0) idx[15] = j; return j >= 0; });
    if (idx[0] < 0 || (idx[1] < 0 && idx[2] < 0))
      throw new Error('หัวคอลัมน์ไม่ตรงรูปแบบ ต้องมีอย่างน้อย Item_Id และ Requisition_No หรือ PO_NO · รูปแบบเต็ม: ' + PO_HEADER.join(', '));
    var rows = [];
    for (var i = 1, buf = ''; i < lines.length; i++) {
      buf = buf ? buf + ' ' + lines[i] : lines[i];
      if (!buf) continue;
      if ((buf.match(/"/g) || []).length % 2) continue;      // quoted field spans a line break
      var f = csvLine_(buf); buf = '';
      var r = idx.map(function (c) { return c < 0 ? '' : String(f[c] == null ? '' : f[c]).replace(/[\t\r\n]+/g, ' ').trim(); });
      if (!r.some(function (x) { return x; })) continue;
      r[PO_QTY_COL] = stockNum_(r[PO_QTY_COL]) || r[PO_QTY_COL];
      rows.push(r);
    }
    lines = null;
    if (!rows.length) throw new Error('ไฟล์ไม่มีข้อมูล');
    PO_DATE_COLS.forEach(function (c) { var o = poDateOrder_(rows, c); rows.forEach(function (r) { r[c] = poDate_(r[c], o); }); });

    var ss = stockSS_(), sh = ss.getSheetByName(PO_SHEET) || ss.insertSheet(PO_SHEET), all = [PO_HEADER].concat(rows);
    sh.clearContents();
    if (sh.getMaxRows() < all.length) sh.insertRowsAfter(sh.getMaxRows(), all.length - sh.getMaxRows());
    if (sh.getMaxColumns() < PO_HEADER.length) sh.insertColumnsAfter(sh.getMaxColumns(), PO_HEADER.length - sh.getMaxColumns());
    fitCols_(sh, PO_HEADER.length);
    var rg = sh.getRange(1, 1, all.length, PO_HEADER.length); rg.setNumberFormat('@'); rg.setValues(all);
    sh.getRange(1, 1, 1, PO_HEADER.length).setFontWeight('bold'); sh.setFrozenRows(1);
    var extra = sh.getMaxRows() - all.length; if (extra > 200) sh.deleteRows(all.length + 101, extra - 100);

    schedProp_('PO_HASH', hash);
    try { pendingBundle_(true); } catch (e) { errLog_(e, 'Code:2326'); }                       // Pending Order page / search usable now
    // Booking BOM, order tracking + notifications and the shared page caches: second execution (pendingAfterSync)
    var post = postQueue_('po', why);
    var prs = {}, pos = {};
    rows.forEach(function (r) { if (r[1]) prs[r[1]] = 1; if (r[2]) pos[r[2]] = 1; });
    info.ok = true; info.rows = rows.length; info.hash = hash; info.secs = Math.round((Date.now() - t0) / 1000);
    info.post = post;
    info.msg = 'อัปเดต ' + rows.length.toLocaleString() + ' แถว (PR ' + Object.keys(prs).length + ' · PO ' + Object.keys(pos).length + ') ใช้เวลา ' + info.secs + ' วินาที' +
      (post === 'queued' ? ' · ' + PO_POST_WAIT : post === 'done' ? ' · คำนวณ Booking BOM / ติดตามใบสั่ง เสร็จแล้ว' : ' · คำนวณต่อไม่สำเร็จ: ' + post);
    audit_([['System', 'ซิงค์ Pending Order จาก OneDrive', '', info.why + ' · ' + info.msg]]);
  } catch (e) {
    info.ok = false; info.msg = e.message || String(e);
    if (info.why !== 'อัตโนมัติ') audit_([['System', 'ซิงค์ Pending Order ไม่สำเร็จ', '', info.msg]]);
  }
  schedProp_('PO_SYNC_LAST', JSON.stringify(info));
  return info;
}

// gzip+base64 of the TSV rows, chunked in CacheService (6 h) so most page loads skip the sheet read.
function pendingBundle_(rebuild) {
  var hash = schedProp_('PO_HASH') || '', cache = CacheService.getScriptCache(), pre = 'pob_' + hash.substring(0, 10) + '_';
  if (!hash) return { hash: '', b64: '' };
  if (!rebuild) {
    var n = Number(cache.get(pre + 'n') || 0);
    if (n) {
      var keys = []; for (var i = 0; i < n; i++) keys.push(pre + i);
      var got = cache.getAll(keys), parts = [];
      for (var j = 0; j < n; j++) { if (got[keys[j]] == null) { parts = null; break; } parts.push(got[keys[j]]); }
      if (parts) return { hash: hash.substring(0, 10), b64: parts.join('') };
    }
  }
  var sh = stockSS_().getSheetByName(PO_SHEET);
  var rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(PO_HEADER.length, sh.getMaxColumns())).getDisplayValues() : [];   // a sheet from before the Vendor column has 15
  var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(rows.map(function (r) { return r.join('\t'); }).join('\n'), 'text/plain')).getBytes());
  try {
    var put = {}, m = Math.ceil(b64.length / STOCK_CHUNK_B64);
    for (var k = 0; k < m; k++) put[pre + k] = b64.substring(k * STOCK_CHUNK_B64, (k + 1) * STOCK_CHUNK_B64);
    var ks = Object.keys(put);
    for (var x = 0; x < ks.length; x += 30) { var part = {}; ks.slice(x, x + 30).forEach(function (y) { part[y] = put[y]; }); cache.putAll(part, STOCK_CACHE_TTL); }
    cache.put(pre + 'n', String(m), STOCK_CACHE_TTL);
  } catch (e) { errLog_(e, 'Code:2366'); }
  return { hash: hash.substring(0, 10), b64: b64 };
}
// public: summary + data hash (the page keeps the data in IndexedDB keyed by hash)
function getPendingMeta() { apiOnly_();
  var l = poInfo_();
  return { hash: (schedProp_('PO_HASH') || '').substring(0, 10), rows: l && l.ok ? l.rows : (l && l.rows) || 0,
    updated: l && l.ok ? l.time : '', lastOk: l ? !!l.ok : null };
}
function getPendingBundle() { apiOnly_(); return pendingBundle_(false); }

function pendingAutoSync() { trustEntry_(); if (schedProp_('PO_SRC_URL')) syncPendingRun_('อัตโนมัติ', false); }   // time trigger
function getPendingSource(token) { apiOnly_();
  requireAdmin_(token);
  var hrs = trigHas_('pendingAutoSync') ? Number(schedProp_('PO_SYNC_HOURS') || 4) : 0;
  var id = schedProp_('STOCK_SS_ID');
  return { url: schedProp_('PO_SRC_URL') || '', hours: hrs, last: poInfo_(), sheetUrl: id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : '' };
}
function setPendingSource(token, url, hours) { apiOnly_();
  requireAdmin_(token);
  url = String(url || '').trim();
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://');
  if (/_layouts\/15\/onedrive\.aspx|\/Forms\/AllItems\.aspx/i.test(url)) throw new Error('นี่คือลิงก์หน้าโฟลเดอร์ OneDrive ไม่ใช่ลิงก์แชร์ไฟล์ — คลิกขวาที่ไฟล์ .csv → Share → Copy link แล้ววางลิงก์นั้นแทน');
  schedProp_('PO_SRC_URL', url || null);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pendingAutoSync') ScriptApp.deleteTrigger(t); });
  hours = Number(hours) || 0;
  if (url && hours > 0) {
    var tb = ScriptApp.newTrigger('pendingAutoSync').timeBased();
    syncTrigger_(tb, hours, 6, 4);
    schedProp_('PO_SYNC_HOURS', String(hours));
  }
  audit_([['Admin', 'ตั้งค่าซิงค์ Pending Order', '', (url ? 'ตั้งลิงก์แล้ว' : 'ลบลิงก์') + ' · ' + syncLabel_(hours)]]);
  return getPendingSource(token);
}
function syncPendingNow(token) { apiOnly_(); requireAdmin_(token); return syncPendingRun_('สั่งโดย Admin', true); }

// Run ONCE from the editor after saving the link, to authorize and check the result in the log.
function testPendingSync() { trustEntry_();
  if (!schedProp_('PO_SRC_URL')) { Logger.log('✗ ยังไม่ได้บันทึกลิงก์ในหน้า Pending Order → การ์ด ☁ ซิงค์ Pending Order'); return; }
  var r = syncPendingRun_('ทดสอบจาก Editor', true);
  Logger.log((r.ok ? '✓ ' : '✗ ') + r.msg);
}
