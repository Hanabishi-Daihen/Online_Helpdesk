/**
 * ย้ายข้อมูลเก่า (Archive) — keep the main spreadsheet small and fast; old rows move to Helpdesk_Archive.
 *
 * What moves (Admin presses the button; nothing runs by itself — สุขภาพระบบ reminds once a year):
 *   Issues     cases Resolved / Closed whose Closed Date (else Reported Date) is older than ARC_YEARS
 *   OrderItem  order records whose Issue Date is older than ARC_YEARS (tracking / My Day read ≤ 1 year)
 *   AuditLog · EmailLog   rows older than ARC_LOG_YEARS
 * Order of work: backup the whole file → append the rows to the archive (same sheet names, same columns) →
 * read the archive back and check the count → only then write the main sheet without them. Attachments stay in Drive.
 * Old rows are found again with "ค้นในข้อมูลเก่า" (searchArchive).
 * Helpdesk_Archive lives in the attachments folder; its id is ARCHIVE_SS_ID.
 */
var ARC_YEARS = 2, ARC_LOG_YEARS = 1, ARC_NAME = 'Helpdesk_Archive';

function arcSS_(create) {
  var id = schedProp_('ARCHIVE_SS_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { if (!create) throw e; } }
  if (!create) return null;
  var ss = SpreadsheetApp.create(ARC_NAME);
  try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID)); } catch (e) { errLog_(e, 'arcSS_ move'); }
  schedProp_('ARCHIVE_SS_ID', ss.getId());
  return ss;
}
function arcDay_(v) {
  if (v instanceof Date) return v.getTime();
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v || '')); if (m) return new Date(+m[3], +m[2] - 1, +m[1]).getTime();
  var m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m2 ? new Date(+m2[1], +m2[2] - 1, +m2[3]).getTime() : null;
}
// the four sources: sheet, header, which rows move
function arcSources_(now) {
  var y = function (n) { return now - n * 365 * 864e5; }, cut = y(ARC_YEARS), cutLog = y(ARC_LOG_YEARS);
  return [
    { k: 'iss', name: CONFIG.ISSUES, label: 'เคสที่ปิดแล้ว', head: ISSUE_HEADER, old: function (r) { var st = String(r[8] || ''); if (!/^(Resolved|Closed)$/i.test(st)) return false; var t = arcDay_(r[15]) || arcDay_(r[7]); return t != null && t < cut; } },
    { k: 'ord', name: ORD_SHEET, label: 'ใบสั่ง (Order Item)', head: ORD_HEADER, old: function (r) { var t = arcDay_(r[3]); return t != null && t < cut; } },
    { k: 'audit', name: 'AuditLog', label: 'Log การแก้ไข', head: ['Time', 'By', 'Action', 'Case', 'Detail'], old: function (r) { var t = arcDay_(r[0]); return t != null && t < cutLog; } },
    { k: 'mail', name: 'EmailLog', label: 'Log อีเมล', head: ['Time', 'Event', 'Case', 'To', 'Subject', 'Result', 'Cc'], old: function (r) { var t = arcDay_(r[0]); return t != null && t < cutLog; } }
  ];
}
function arcRead_(sh, n) { var last = sh.getLastRow(); return last > 1 ? sh.getRange(2, 1, last - 1, n).getValues() : []; }
// → [{ k, label, total, move }] — nothing is changed
function arcPlan_() {
  var now = Date.now(), book = ss_();
  return arcSources_(now).map(function (s) {
    var sh = book.getSheetByName(s.name), rows = sh ? arcRead_(sh, s.head.length) : [];
    return { k: s.k, label: s.label, total: rows.length, move: rows.filter(s.old).length, years: s.k === 'audit' || s.k === 'mail' ? ARC_LOG_YEARS : ARC_YEARS };
  });
}
function arcRun_(why) {
  var plan = arcPlan_(), n = plan.reduce(function (a, p) { return a + p.move; }, 0);
  if (!n) return { moved: 0, plan: plan };
  var bk = backupRun_('ก่อนย้ายข้อมูลเก่า (Archive)');
  var arc = arcSS_(true), now = Date.now(), done = [];
  withLock_(function () {
    var book = ss_();
    arcSources_(now).forEach(function (s) {
      var sh = book.getSheetByName(s.name); if (!sh) return;
      var W = s.head.length, rows = arcRead_(sh, W), mv = rows.filter(s.old); if (!mv.length) return;
      var keep = rows.filter(function (r) { return !s.old(r); });
      var a = arc.getSheetByName(s.name) || arc.insertSheet(s.name);
      if (a.getLastRow() === 0) a.getRange(1, 1, 1, W).setValues([s.head]).setFontWeight('bold');
      var at = a.getLastRow() + 1, before = a.getLastRow();
      if (a.getMaxRows() < at + mv.length) a.insertRowsAfter(a.getMaxRows(), at + mv.length - a.getMaxRows());
      if (a.getMaxColumns() < W) a.insertColumnsAfter(a.getMaxColumns(), W - a.getMaxColumns());
      a.getRange(at, 1, mv.length, W).setValues(mv);
      SpreadsheetApp.flush();
      if (a.getLastRow() - before !== mv.length) throw new Error('เขียน Archive ไม่ครบ (' + s.name + ') — ยังไม่ลบข้อมูลจากไฟล์หลัก');
      sh.getRange(2, 1, rows.length, W).clearContent();
      if (keep.length) sh.getRange(2, 1, keep.length, W).setValues(keep);
      done.push({ k: s.k, label: s.label, moved: mv.length, left: keep.length });
    });
  });
  try { issBump_('archive'); } catch (e) {}
  try { if (typeof ordMemoReset_ === 'function') ordMemoReset_(); dataBump_('ORD_VER'); } catch (e) {}
  var info = { time: nowStr_(), why: why, done: done, backup: bk && bk.name, url: arc.getUrl() };
  schedProp_('ARCHIVE_LAST', JSON.stringify(info));
  audit_([['Admin', 'ย้ายข้อมูลเก่าไป Archive', '', done.map(function (d) { return d.label + ' ' + d.moved; }).join(' · ') + ' · สำรองก่อนย้าย ' + (bk && bk.name)]]);
  return { moved: n, done: done, url: arc.getUrl(), backup: bk };
}
function arcInfo_() { var x = null; try { x = JSON.parse(schedProp_('ARCHIVE_LAST') || 'null'); } catch (e) {} return x; }

// ── public (Admin) ──
function getArchiveInfo(token) { apiOnly_();
  requireAdmin_(token);
  var arc = null; try { arc = arcSS_(false); } catch (e) {}
  return { plan: arcPlan_(), last: arcInfo_(), url: arc ? arc.getUrl() : '', years: ARC_YEARS, logYears: ARC_LOG_YEARS };
}
function runArchive(token) { apiOnly_(); requireAdmin_(token); return arcRun_('สั่งโดย Admin'); }
// words in any column; kind = 'iss' | 'ord' | 'audit' | 'mail' | '' (all) → up to 60 rows, newest first
function searchArchive(token, q, kind) { apiOnly_();
  requireAdmin_(token);
  var words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || String(q).trim().length < 2) throw new Error('พิมพ์คำค้นอย่างน้อย 2 ตัวอักษร');
  var arc = arcSS_(false); if (!arc) return { rows: [], none: true };
  var out = [], tz = 'Asia/Bangkok', str = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'dd/MM/yyyy HH:mm') : String(v == null ? '' : v); };
  arcSources_(Date.now()).forEach(function (s) {
    if (kind && kind !== s.k) return;
    var sh = arc.getSheetByName(s.name); if (!sh) return;
    arcRead_(sh, s.head.length).forEach(function (r) {
      var t = r.map(str), hay = t.join(' ').toLowerCase();
      if (!words.every(function (w) { return hay.indexOf(w) >= 0; })) return;
      var o = s.k === 'iss' ? { id: t[0], title: t[1], text: t[2].substring(0, 300), who: t[3], date: t[7], st: t[8] }
        : s.k === 'ord' ? { id: t[0], title: [t[1], t[2]].filter(Boolean).join(' · '), text: t[21] || '', who: t[4], date: t[3], st: t[16] }
        : s.k === 'audit' ? { id: t[3], title: t[2], text: t[4], who: t[1], date: t[0], st: '' }
        : { id: t[2], title: t[4], text: t[3] + (t[5] ? ' · ' + t[5] : ''), who: t[1], date: t[0], st: '' };
      o.k = s.k; o.t = arcDay_(t[s.k === 'iss' ? 7 : s.k === 'ord' ? 3 : 0]) || 0; out.push(o);
    });
  });
  out.sort(function (a, b) { return b.t - a.t; });
  return { rows: out.slice(0, 60), total: out.length, url: arc.getUrl() };
}
