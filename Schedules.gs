/**
 * Production schedule — OneDrive sync, CSV import (Q_SchedulesForUpdate).
 * (Split out of Code.gs — every .gs file shares one global scope, so nothing else changes.)
 */
// ══ Schedules auto-sync from a OneDrive / SharePoint "Anyone with the link" CSV ══
var SCHED_HEADER = ['ProjectNo', 'MVA', 'RatingVolt', 'Purchaser', 'Customer', 'DeliveryByPO', 'NewDelivery', 'ActualPlanDelivery', 'Process', 'Start-date', 'Finish-date'];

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
    try {                                                                   // ProjectOwner.gs: "Design by" column, if the file has one
      var om = typeof ownFromCsv_ === 'function' ? ownFromCsv_(h, data.slice(1)) : null;
      if (om) { var ro = ownMerge_(om, 'Sync'); info.owners = ro; info.msg += ' · ผู้รับผิดชอบ: ใหม่ ' + ro.add + ' · เปลี่ยน ' + ro.change + (ro.keepManual ? ' · Admin ตั้งเองไว้ ' + ro.keepManual : ''); }
    } catch (e) { console.warn('ownMerge_', e); info.msg += ' · อ่านผู้รับผิดชอบไม่สำเร็จ'; }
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
