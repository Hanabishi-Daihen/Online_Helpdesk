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

function syncPendingRun_(why, force) { return syncMutex_('PO_SYNC_LAST', why, function () { return syncPendingInner_(why, force); }, force); }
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
