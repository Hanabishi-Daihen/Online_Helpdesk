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

function syncStockRun_(why, force) { return syncMutex_('STOCK_SYNC_LAST', why, function () { return syncStockInner_(why, force); }, force); }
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
  var admin = isAdmin_(token), cost = admin || priceOk_('stock', token) || stockCostOk_(costCode);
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
function stockPostNow(token) { trustEntry_(); requireAdmin_(token); schedProp_('STOCK_POST', JSON.stringify({ why: 'สั่งโดย Admin', at: Date.now() })); return syncMutex_('STOCK_POST_LAST', 'สั่งโดย Admin', function () { schedProp_('STOCK_POST', null); return stockPost_('สั่งโดย Admin'); }); }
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
function searchStock(token, q, field, loc, page, size, by, sort, costCode, act, bk) { apiOnly_();
  var admin = isAdmin_(token), cost = admin || priceOk_('stock', token) || stockCostOk_(costCode);
  size = Math.min(Math.max(Number(size) || 50, 10), 100); page = Math.max(1, Number(page) || 1);
  q = String(q || '').toLowerCase().replace(/\s+/g, ' ').trim().substring(0, 80);
  field = { code: 'code', desc: 'desc' }[field] || 'all'; loc = String(loc || '').trim(); by = String(by || '').trim();
  sort = /^(code|desc|qty|unit|loc|cost|used)_(asc|desc)$/.test(String(sort || '')) ? String(sort) : '';
  act = act === 'on' || act === 'off' ? act : ''; bk = bk === 'book' || bk === 'over' ? bk : '';
  var key = 'stk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    [schedProp_('STOCK_HASH') || '', q, field, loc, page, size, admin ? 1 : 0, by, sort, cost ? 1 : 0, act, bk, bk ? schedProp_('BOM_VER') || '' : '', STOCK_FMT].join('|')));
  var cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var vals = stockData_();
  if (!vals.length) return { total: 0, page: 1, pages: 1, rows: [], admin: admin, cost: cost, empty: true };
  var hits = stockHits_(vals, q, field, loc, by, sort, act, cost, bk);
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

// the matching rows of a search, in screen order → [[rank, index, fields]] (shared by searchStock and exportStock)
// bk: '' = all · 'book' = CODEs reserved in Booking BOM · 'over' = reserved more than there is in stock
function stockHits_(vals, q, field, loc, by, sort, act, cost, bk) {
  var BK = bk ? bomBooked_() : null;
  var terms = q ? q.split(' ') : [], hits = [];
  for (var i = 0; i < vals.length; i++) {
    var p = vals[i]; if (!p) continue;
    var f = p.split('\t');
    if (loc && f[5] !== loc) continue;
    if (by && f[7] !== by) continue;            // filter: LastOfRequest_By
    if (act && (f[STOCK_ACT_COL] === '0') !== (act === 'off')) continue;
    if (BK) { var B = BK[ordCodeKey_(f[0])]; if (!B || (bk === 'over' && !(B.qty > B.onhand))) continue; }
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
  return hits;
}

// Admin: every row of the current search (filters + order as on screen) with LASTCOST and Requisition No,
// for the page to save as Excel. gzip+base64 TSV of the 12 stock columns.
var STOCK_EXPORT_MAX = 250000;
function exportStock(token, q, field, loc, by, sort, act, bk) { apiOnly_();
  requireAdmin_(token);
  q = String(q || '').toLowerCase().replace(/\s+/g, ' ').trim().substring(0, 80);
  field = { code: 'code', desc: 'desc' }[field] || 'all'; loc = String(loc || '').trim(); by = String(by || '').trim();
  sort = /^(code|desc|qty|unit|loc|cost|used)_(asc|desc)$/.test(String(sort || '')) ? String(sort) : '';
  act = act === 'on' || act === 'off' ? act : ''; bk = bk === 'book' || bk === 'over' ? bk : '';
  var hits = stockHits_(stockData_(), q, field, loc, by, sort, act, true, bk);
  if (hits.length > STOCK_EXPORT_MAX) throw new Error('ผลค้นหามีมากเกินไป (' + hits.length.toLocaleString() + ' แถว) — เพิ่มคำค้นหรือตัวกรองก่อน Export');
  var tsv = hits.map(function (h) { var f = h[2].slice(0, STOCK_NCOL); while (f.length < STOCK_NCOL) f.push(''); return f.join('\t'); }).join('\n');
  audit_([['Admin', 'Export Item stock (Excel)', '', 'คำค้น: ' + (q || '(ทั้งหมด)') + (by ? ' · ผู้สั่ง ' + by : '') + (loc ? ' · คลัง ' + loc : '') + (act ? ' · สถานะ ' + act : '') + (bk ? ' · Booking BOM ' + bk : '') + ' · ' + hits.length + ' แถว']]);
  return { b64: Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(tsv, 'text/plain')).getBytes()), n: hits.length, at: nowStr_(), by: __admName || '' };
}

// Run ONCE from the editor (▶ Run) after saving the link, to authorize and see timing in the log.
function testStockSync() { trustEntry_();
  if (!schedProp_('STOCK_SRC_URL')) { Logger.log('✗ ยังไม่ได้บันทึกลิงก์ในหน้า Item stock → การ์ด ☁ ซิงค์ Item stock'); return; }
  var r = syncStockRun_('ทดสอบจาก Editor', true);
  Logger.log((r.ok ? '✓ ' : '✗ ') + r.msg);
}
