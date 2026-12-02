/**
 * ผู้รับผิดชอบโปรเจกต์ (Design) — shown and filtered on the production schedule page.
 *
 * Project = the first 7 characters of a schedule ID: PP1048B01 → PP1048B (also MP / RP / HP …).
 * Two sources:
 *   1 Control Schedule (the department's own file, sheet CONTROL SCHEDULE: B = PROCESS NO., M = DESIGN BY) — the main
 *     reference. Admin imports the .xlsx on the schedule page; the page reads it, shows what changes, and sends only
 *     the accepted rows (importProjectOwners). SRC = cs.
 *   2 Q_SchedulesForUpdate (the official OneDrive schedule, synced daily) — a project there that is not in the list yet is
 *     added automatically without a name (SRC = new, "รอระบุ") for Admin to assign later (setProjectOwner, SRC = manual).
 * Update forward only: nothing is removed because a newer file no longer has it, and every change is appended to
 * ProjectOwnerLog (old → new), so old projects and old owners stay for later statistics.
 * Sheets (main spreadsheet): ProjectOwner — one row per project · ProjectOwnerLog — append only.
 * The page reads one small map ({ PROJECT: [name, src] }) cached per OWN_VER; nothing is fetched per row.
 */
var OWN_SHEET = 'ProjectOwner', OWN_HEAD = ['PROJECT', 'DESIGN', 'SRC', 'FILE_DESIGN', 'FIRST_SEEN', 'UPDATED', 'BY'];
var OWN_LOG = 'ProjectOwnerLog', OWN_LOG_HEAD = ['TIME', 'PROJECT', 'OLD', 'NEW', 'SRC', 'BY'];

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
    var k = ownKey_(r[0]); if (k) out[k] = { row: i + 2, name: r[1], src: /^(manual|new|old)$/.test(r[2]) ? r[2] : 'cs', file: r[3], first: r[4], upd: r[5], by: r[6] };
  });
  return out;
}
function ownWrite_(cur) {
  var sh = ownSheet_(OWN_SHEET, OWN_HEAD, true), keys = Object.keys(cur).sort();
  var rows = keys.map(function (k) { var o = cur[k]; return [k, o.name || '', o.src || 'cs', o.file || '', o.first || '', o.upd || '', o.by || '']; });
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

// schedule sync (Schedules.gs): projects in the official schedule that are not in the list yet → added without a name
// (only after the first Control Schedule import: before it there is no list to compare with)
function ownAddNew_(ids, who) {
  if (!schedProp_('OWN_CS_TIME')) return 0;
  var want = {}; (ids || []).forEach(function (id) { var k = ownKey_(id); if (k) want[k] = 1; });
  var n = 0; if (!Object.keys(want).length) return 0;
  withLock_(function () {
    var cur = ownRead_(), now = nowStr_(), log = [];
    Object.keys(want).forEach(function (k) { if (cur[k]) return; cur[k] = { name: '', src: 'new', file: '', first: now, upd: now, by: who }; log.push([now, k, '', '', 'new', who]); n++; });
    if (n) { ownWrite_(cur); ownLog_(log); ownBump_(); }
  });
  return n;
}
// ── public ──
// the page's map, sent only when the caller's version is old: { v, m: { PROJECT: [name, 'cs' | 'manual' | 'new'] } } or { v, same: 1 }
function getProjectOwners(ver) { apiOnly_();
  var v = schedProp_('OWN_VER') || '0';
  if (ver && String(ver) === v) return { v: v, same: 1 };
  var C = CacheService.getScriptCache(), ck = 'own_' + v, hit = C.get(ck);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var m = {}, cur = ownRead_();
  Object.keys(cur).forEach(function (k) { m[k] = [cur[k].name || '', cur[k].src]; });
  var out = { v: v, m: m };
  try { var s = JSON.stringify(out); if (s.length < 95000) C.put(ck, s, 21600); } catch (e) {}
  return out;
}
// Admin: name = a person · '' = remove the manual name (back to the Control Schedule name, or "รอระบุ")
function setProjectOwner(token, id, name) { apiOnly_();
  requireAdmin_(token);
  var k = ownKey_(id); if (!k) throw new Error('ไม่พบเลขโปรเจกต์ใน "' + String(id || '').substring(0, 30) + '" (รูปแบบ PP1234A)');
  ownSetMany_([k], name);
  return getProjectOwners('');
}
// Admin: one name for several projects at once (ids = projects or job IDs) → the page map + { n }
function setProjectOwners(token, ids, name) { apiOnly_();
  requireAdmin_(token);
  var keys = {}; (Array.isArray(ids) ? ids : []).slice(0, 2000).forEach(function (id) { var k = ownKey_(id); if (k) keys[k] = 1; });
  if (!Object.keys(keys).length) throw new Error('ยังไม่ได้เลือกโปรเจกต์');
  if (!ownName_(name)) throw new Error('เลือกผู้รับผิดชอบก่อน');
  var n = ownSetMany_(Object.keys(keys), name), out = getProjectOwners('');
  out.n = n; return out;
}
function ownSetMany_(keys, name) {
  var v = ownName_(name), n = 0;
  withLock_(function () {
    var cur = ownRead_(), now = nowStr_(), who = 'Admin', log = [], au = [];
    keys.forEach(function (k) {
      var o = cur[k], old = o ? o.name : '';
      if (v) { if (!o) o = cur[k] = { file: '', first: now }; if (o.name === v && o.src === 'manual') return; o.name = v; o.src = 'manual'; }
      else { if (!o || o.src !== 'manual') return; o.name = o.file || ''; o.src = o.file ? 'cs' : 'new'; }
      o.upd = now; o.by = who; n++;
      log.push([now, k, old, o.name, v ? 'manual' : 'manual-off', who]); au.push(k + ' ' + (old || '-') + ' → ' + (o.name || '-'));
    });
    if (!n) return;
    ownWrite_(cur); ownLog_(log); ownBump_();
    audit_([['Admin', 'ตั้งผู้รับผิดชอบโปรเจกต์' + (n > 1 ? ' ' + n + ' โปรเจกต์' : ''), n === 1 ? keys[0] : '', au.slice(0, 20).join(' · ') + (au.length > 20 ? ' …' : '') + (v ? '' : ' (ใช้ชื่อจาก Control Schedule)')]]);
  });
  return n;
}
// Admin: rows accepted from the Control Schedule file [[PROJECT, DESIGN BY], …] — added or updated (old name logged), SRC = cs.
// Blank names and projects not sent change nothing. → { add, change, same, map }
function importProjectOwners(token, list) { apiOnly_();
  requireAdmin_(token);
  list = (Array.isArray(list) ? list : []).slice(0, 5000);
  var res = { add: 0, change: 0, same: 0 };
  withLock_(function () {
    var cur = ownRead_(), now = nowStr_(), who = 'Admin (Control Schedule)', log = [], dirty = false;
    if (!schedProp_('OWN_CS_TIME')) {                 // first import: every project already in the schedule is the baseline (SRC old,
      var inList = {}; list.forEach(function (r) { var k = ownKey_(r && r[0]); if (k) inList[k] = 1; });   // no name, not "รอระบุ")
      var srows = []; try { srows = schedCached_(); } catch (e) { errLog_(e, 'importProjectOwners'); }
      srows.forEach(function (r) { var k = ownKey_(r[0]); if (k && !cur[k] && !inList[k]) { cur[k] = { name: '', src: 'old', file: '', first: now, upd: now, by: who }; res.old = (res.old || 0) + 1; dirty = true; } });
    }
    list.forEach(function (r) {
      var k = ownKey_(r && r[0]), v = ownName_(r && r[1]); if (!k || !v) return;
      var o = cur[k];
      if (!o) { cur[k] = { name: v, src: 'cs', file: v, first: now, upd: now, by: who }; log.push([now, k, '', v, 'cs', who]); res.add++; dirty = true; return; }
      if (o.name === v && o.src === 'cs' && o.file === v) { res.same++; return; }
      if (o.name !== v) { log.push([now, k, o.name, v, 'cs', who]); if (o.name) res.change++; else res.add++; } else res.same++;
      o.name = v; o.src = 'cs'; o.file = v; o.upd = now; o.by = who; dirty = true;
    });
    if (dirty) { ownWrite_(cur); ownLog_(log); ownBump_(); }
    schedProp_('OWN_CS_TIME', now);
    audit_([['Admin', 'นำเข้าผู้รับผิดชอบจาก Control Schedule', '', 'ใหม่ ' + res.add + ' · เปลี่ยน ' + res.change + ' · เหมือนเดิม ' + res.same]]);
  });
  res.map = getProjectOwners('');
  return res;
}
// history of one project, newest first: [{ time, old, name, src, by }]
function getProjectOwnerLog(id) { apiOnly_();
  var k = ownKey_(id); if (!k) return { project: '', rows: [] };
  var sh = ownSheet_(OWN_LOG, OWN_LOG_HEAD, false), n = sh ? sh.getLastRow() - 1 : 0, rows = [];
  if (n > 0) sh.getRange(2, 1, n, OWN_LOG_HEAD.length).getDisplayValues().forEach(function (r) { if (r[1] === k) rows.push({ time: r[0], old: r[2], name: r[3], src: r[4], by: r[5] }); });
  var o = ownRead_()[k] || null;
  return { project: k, rows: rows.reverse().slice(0, 50), cur: o ? { name: o.name, src: o.src, file: o.file, first: o.first } : null };
}
