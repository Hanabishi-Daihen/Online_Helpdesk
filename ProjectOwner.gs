/**
 * ผู้รับผิดชอบโปรเจกต์ (Design) — shown and filtered on the production schedule page.
 *
 * Project = the first 7 characters of a schedule ID: PP1048B01 → PP1048B (also MP / RP / HP …).
 * Source: the schedule CSV that syncs from OneDrive (Q_SchedulesForUpdate) when it carries a "Design by" column
 *         (header DesignBy / Design / Designer / Responsible / PIC / ผู้รับผิดชอบ — any column position).
 *         Admin can also set a name on the schedule page ("manual"): a manual name is never overwritten by the file.
 * Update forward only: a project or a name is never removed because a newer file no longer has it, and every
 * change is appended to ProjectOwnerLog (old → new), so old projects and old owners stay for later statistics.
 * Sheets (main spreadsheet): ProjectOwner — one row per project · ProjectOwnerLog — append only.
 * The page reads one small map ({ PROJECT: [name, src] }) cached per OWN_VER; nothing is fetched per row.
 */
var OWN_SHEET = 'ProjectOwner', OWN_HEAD = ['PROJECT', 'DESIGN', 'SRC', 'FILE_DESIGN', 'FIRST_SEEN', 'UPDATED', 'BY'];
var OWN_LOG = 'ProjectOwnerLog', OWN_LOG_HEAD = ['TIME', 'PROJECT', 'OLD', 'NEW', 'SRC', 'BY'];
var OWN_COL_RE = /^(designby|design|designer|responsible|responsibleperson|responsibility|pic|owner|projectowner|ผู้รับผิดชอบ|ผู้ออกแบบ)$/;

function ownKey_(id) { var m = /^([A-Z]{2}\d{4}[A-Z])/.exec(String(id || '').trim().toUpperCase()); return m ? m[1] : ''; }
// one spelling per person: "-", "#N/A" → none · JAPAN / Japanese / Japanis → Japan · "koson" → Koson
function ownName_(v) {
  var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (!s || /^(-+|#?n\/?a|none|null|0)$/i.test(s)) return '';
  if (/^japan(ese|is)?$/i.test(s)) return 'Japan';
  if (s === s.toUpperCase() || s === s.toLowerCase()) s = s.toLowerCase().replace(/(^|[\s&\/,(])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
  return s.substring(0, 60);
}
function ownSheet_(name, head, create) {
  var ss = ss_(), sh = ss.getSheetByName(name);
  if (!sh && create) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
// { PROJECT: { row, name, src, file, first, upd, by } }
function ownRead_() {
  var sh = ownSheet_(OWN_SHEET, OWN_HEAD, false), n = sh ? sh.getLastRow() - 1 : 0, out = {};
  if (n > 0) sh.getRange(2, 1, n, OWN_HEAD.length).getDisplayValues().forEach(function (r, i) {
    var k = ownKey_(r[0]); if (k) out[k] = { row: i + 2, name: r[1], src: r[2] || 'sync', file: r[3], first: r[4], upd: r[5], by: r[6] };
  });
  return out;
}
function ownWrite_(cur) {
  var sh = ownSheet_(OWN_SHEET, OWN_HEAD, true), keys = Object.keys(cur).sort();
  var rows = keys.map(function (k) { var o = cur[k]; return [k, o.name || '', o.src || 'sync', o.file || '', o.first || '', o.upd || '', o.by || '']; });
  var old = Math.max(0, sh.getLastRow() - 1);
  if (old) sh.getRange(2, 1, old, OWN_HEAD.length).clearContent();
  if (rows.length) { ensureRows_(sh, rows.length + 1); var rg = sh.getRange(2, 1, rows.length, OWN_HEAD.length); rg.setNumberFormat('@'); rg.setValues(rows); }
}
function ownLog_(rows) {
  if (!rows.length) return;
  var sh = ownSheet_(OWN_LOG, OWN_LOG_HEAD, true), at = sh.getLastRow() + 1;
  ensureRows_(sh, at + rows.length);
  var rg = sh.getRange(at, 1, rows.length, OWN_LOG_HEAD.length); rg.setNumberFormat('@'); rg.setValues(rows);
}
function ownBump_() { schedProp_('OWN_VER', Utilities.getUuid().substring(0, 18)); }   // unique: two saves in one millisecond still differ

// schedule CSV (header + rows as parsed) → { PROJECT: name } from its "Design by" column; null when the file has none
function ownFromCsv_(head, rows) {
  var at = -1;
  (head || []).forEach(function (h, i) { var k = String(h || '').toLowerCase().replace(/[^a-z฀-๿]/g, ''); if (at < 0 && OWN_COL_RE.test(k)) at = i; });
  if (at < 0) return null;
  var out = {};
  rows.forEach(function (r) { var k = ownKey_(r[0]), v = ownName_(r[at]); if (k && v) out[k] = v; });
  return out;
}
// merge names from the file: new projects added, changed names updated (old one logged), manual names kept,
// projects missing from the file and blank cells change nothing → { add, change, keepManual }
function ownMerge_(map, who) {
  var res = { add: 0, change: 0, keepManual: 0 };
  if (!map || !Object.keys(map).length) return res;
  withLock_(function () {
    var cur = ownRead_(), now = nowStr_(), log = [], dirty = false;
    Object.keys(map).forEach(function (k) {
      var v = map[k], o = cur[k];
      if (!o) { cur[k] = { name: v, src: 'sync', file: v, first: now, upd: now, by: who }; log.push([now, k, '', v, 'sync', who]); res.add++; dirty = true; return; }
      if (o.file !== v) { o.file = v; dirty = true; }
      if (o.src === 'manual') { if (o.name !== v) res.keepManual++; return; }
      if (o.name !== v) { log.push([now, k, o.name, v, 'sync', who]); o.name = v; o.upd = now; o.by = who; res.change++; dirty = true; }
    });
    if (dirty) { ownWrite_(cur); ownLog_(log); ownBump_(); }
  });
  return res;
}

// ── public ──
// the page's map, sent only when the caller's version is old: { v, m: { PROJECT: [name, 'sync' | 'manual'] } } or { v, same: 1 }
function getProjectOwners(ver) { apiOnly_();
  var v = schedProp_('OWN_VER') || '0';
  if (ver && String(ver) === v) return { v: v, same: 1 };
  var C = CacheService.getScriptCache(), ck = 'own_' + v, hit = C.get(ck);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var m = {}, cur = ownRead_();
  Object.keys(cur).forEach(function (k) { if (cur[k].name) m[k] = [cur[k].name, cur[k].src === 'manual' ? 'manual' : 'sync']; });
  var out = { v: v, m: m };
  try { var s = JSON.stringify(out); if (s.length < 95000) C.put(ck, s, 21600); } catch (e) {}
  return out;
}
// Admin: name = a person · '' = remove the manual name (back to the file's name, if any)
function setProjectOwner(token, id, name) { apiOnly_();
  requireAdmin_(token);
  var k = ownKey_(id); if (!k) throw new Error('ไม่พบเลขโปรเจกต์ใน "' + String(id || '').substring(0, 30) + '" (รูปแบบ PP1234A)');
  var v = ownName_(name);
  withLock_(function () {
    var cur = ownRead_(), o = cur[k], now = nowStr_(), who = 'Admin', old = o ? o.name : '';
    if (v) {
      if (!o) o = cur[k] = { file: '', first: now };
      o.name = v; o.src = 'manual'; o.upd = now; o.by = who;
    } else {
      if (!o) return;
      o.name = o.file || ''; o.src = 'sync'; o.upd = now; o.by = who;
    }
    if (old !== o.name || v) ownLog_([[now, k, old, o.name, v ? 'manual' : 'manual-off', who]]);
    ownWrite_(cur); ownBump_();
    audit_([['Admin', 'ตั้งผู้รับผิดชอบโปรเจกต์', k, (old || '-') + ' → ' + (o.name || '-') + (v ? '' : ' (ใช้ชื่อจากไฟล์)')]]);
  });
  return getProjectOwners('');
}
// history of one project, newest first: [{ time, old, name, src, by }]
function getProjectOwnerLog(id) { apiOnly_();
  var k = ownKey_(id); if (!k) return { project: '', rows: [] };
  var sh = ownSheet_(OWN_LOG, OWN_LOG_HEAD, false), n = sh ? sh.getLastRow() - 1 : 0, rows = [];
  if (n > 0) sh.getRange(2, 1, n, OWN_LOG_HEAD.length).getDisplayValues().forEach(function (r) { if (r[1] === k) rows.push({ time: r[0], old: r[2], name: r[3], src: r[4], by: r[5] }); });
  var o = ownRead_()[k] || null;
  return { project: k, rows: rows.reverse().slice(0, 50), cur: o ? { name: o.name, src: o.src, file: o.file, first: o.first } : null };
}
