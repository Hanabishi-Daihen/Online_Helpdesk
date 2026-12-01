/**
 * ══════════════════════════════════════════════════════════════════════
 *  ORDER ITEM — ใบสั่งสินค้า (FormOrder) สำหรับ Stock
 *  • DatabaseItemOrder : ฐานข้อมูลสินค้าที่สั่งได้ (Admin เพิ่ม/แก้ไขได้)
 *  • OrderItem          : บันทึกใบสั่งทุกใบ (แท็บในสเปรดชีตหลัก)
 *  • Export             : คัดลอกแม่แบบ FormOrder (Google Sheet) → เติมข้อมูล → PDF / Excel
 *  • Stock / PendingOrder ใช้ข้อมูลที่ซิงค์ไว้แล้วในโมดูล Item stock / Pending Order
 *  ต้องมีไฟล์ OrderTemplate.gs (แม่แบบ .xlsx แบบ base64) อยู่ในโปรเจกต์เดียวกัน
 * ══════════════════════════════════════════════════════════════════════
 */
var ORD_DB_SHEET = 'DatabaseItemOrder';
var ORD_DB_DEFAULT_HEADER = ['CODE', 'MATERIAL', 'TYPE', 'SPEC', 'UNIT', 'MANUFACTURER'];
var ORD_SHEET = 'OrderItem';
var ORD_HEADER = ['Order ID', 'RQN No', 'Spec No', 'Issue Date', "DES'D", "CHK'D", "APP'D", 'Revisions',
  'Manufacturer', 'Supplier', 'Delivery Date', 'Place', 'Remark', 'Items', 'Note', 'Images',
  'Status', 'Created', 'Updated', 'PDF', 'XLSX', 'Item Codes', 'Approval', 'Sect Line', 'Order Type', 'Trans Prod No', 'Name', 'Kit'];
var ORD_NCOL = ORD_HEADER.length;   // 28 · Kit = Order Project helper (card holder / strip marker drawings, JSON) (Approval = JSON, see OrderApproval.gs · Sect Line = 4 boxes after "C")
// Order type: 'stock' (Trans. Production No. = STOCK, Name. = MATERIAL of item 1, full CODE) or
// 'project' (Trans. Production No. = the project e.g. PP1040D, Name. typed freely, CODE = its first 4 digits only —
// the Official system makes the full code when it opens the PR, e.g. 3694 + PP1044 + C… = 3694PP1044C01301)
// Order Project helper data (drawn in the browser): { cab, pages, groups: [card | strip] } — kept small and plain
function ordKitClean_(k) {
  if (!k || typeof k !== 'object' || !Array.isArray(k.groups) || !k.groups.length) return null;
  var S = function (v, n) { return String(v == null ? '' : v).substring(0, n); }, N = function (v, a, b, d) { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
  var out = { cab: S(k.cab, 30), pages: N(k.pages, 0, 60, 0), groups: k.groups.slice(0, 8).map(function (g) {
    if (g && g.kind === 'meter') return { kind: 'meter', maker: S(g.maker, 40), tA: S(g.tA, 30), tV: S(g.tV, 30), rows: (Array.isArray(g.rows) ? g.rows : []).slice(0, 8).map(function (r) {
      r = r || {}; return { t: r.t === 'V' ? 'V' : 'A', pri: S(r.pri, 12), sec: S(r.sec, 6), ol: S(r.ol, 8), inp: S(r.inp, 6), scale: S(r.scale, 20), qty: N(r.qty, 0, 999, 1) };
    }) };
    if (g && g.kind === 'cam') return { kind: 'cam', type: S(g.type, 30), step: N(g.step, 0, 180, 0), manu: S(g.manu, 40), plate: g.plate !== false, font: S(g.font, 12), wf: N(g.wf, 0.3, 3, 1), text: S(g.text, 12000) };
    if (g && g.kind === 'ann') return { kind: 'ann', mode: g.mode === 'eng' ? 'eng' : 'ann', model: S(g.model, 20), win: N(g.win, 1, 96, 35), wh: N(g.wh, 10, 200, 40), ww: N(g.ww, 10, 200, 50), units: N(g.units, 1, 99, 1),
      manu: S(g.manu, 40), col: /^(r1|or|r)$/.test(g.col) ? g.col : '', font: S(g.font, 12) || 'arial', wf: N(g.wf, 0.3, 3, 1), spec: S(g.spec, 600), text: S(g.text, 12000) };
    if (g && g.kind === 'strip') return { kind: 'strip', type: S(g.type, 12), dir: g.dir === 'HOR' ? 'HOR' : 'VER', sets: N(g.sets, 1, 20, 2), per: N(g.per, 1, 20, 10), font: S(g.font, 12), wf: N(g.wf, 0.3, 3, 1), text: S(g.text, 12000) };
    return { kind: 'card', w: N(g && g.w, 5, 1000, 60), h: N(g && g.h, 5, 1000, 15), shape: /^(rect|button|vert)$/.test(g && g.shape) ? g.shape : 'rect',
      mat: g && (g.mat === 'aluminum' || g.mat === 'stainless') ? g.mat : 'plastic', letter: N(g && g.letter, 1, 200, 5), font: S(g && g.font, 12) || 'arial', wf: N(g && g.wf, 0.3, 3, 1), text: S(g && g.text, 12000), note: S(g && g.note, 600),
      holes: [0, 2, 4].indexOf(Number(g && g.holes)) >= 0 ? Number(g.holes) : 0, hd: N(g && g.hd, 1, 50, 5), hx: N(g && g.hx, 0.5, 500, 5), hy: N(g && g.hy, 0, 500, 0) };
  }) };
  if (JSON.stringify(out).length > 40000) throw new Error('ข้อมูลตัวช่วย Card holder / Strip marker ยาวเกินไป — แยกเป็นหลายใบสั่ง');
  return out;
}
// ── shared sets of the Order Project helper (sheet "KitTemplates": Name | By | Updated | JSON) ──
var KIT_TPL_SHEET = 'KitTemplates', KIT_TPL_MAX = 200;
function kitTplSheet_() {
  var s = ss_().getSheetByName(KIT_TPL_SHEET);
  if (!s) { s = ss_().insertSheet(KIT_TPL_SHEET); s.getRange(1, 1, 1, 4).setValues([['Name', 'By', 'Updated', 'JSON']]).setFontWeight('bold'); s.setFrozenRows(1); }
  return s;
}
function kitTplRows_() { var s = kitTplSheet_(), n = s.getLastRow() - 1; return n > 0 ? s.getRange(2, 1, n, 4).getDisplayValues() : []; }
function kitTplList_() {
  return kitTplRows_().map(function (r) { var k = null; try { k = JSON.parse(r[3]); } catch (e) {} return r[0] && k ? { name: r[0], by: r[1], at: r[2], n: (k.groups || []).length, cab: k.cab || '' } : null; }).filter(Boolean);
}
// public: names of the shared sets (the set itself loads on demand)
function getKitTemplates() { apiOnly_(); return kitTplList_(); }
function getKitTemplate(name) { apiOnly_();
  name = ordStr_(name, 60); var r = kitTplRows_().filter(function (x) { return x[0] === name; })[0];
  if (!r) throw new Error('ไม่พบชุด "' + name + '"');
  var k = ordKitClean_(JSON.parse(r[3])); if (!k) throw new Error('ชุด "' + name + '" ว่าง');
  return k;
}
// public (like saving an order): a set with the same name is replaced only when replace = true
function saveKitTemplate(name, kit, by, replace) { apiOnly_();
  name = ordStr_(name, 60); if (!name) throw new Error('ตั้งชื่อชุดก่อน');
  var k = ordKitClean_(kit); if (!k) throw new Error('ชุดนี้ยังไม่มีรายการ');
  k.pages = 0;
  return withLock_(function () {
    var s = kitTplSheet_(), rows = kitTplRows_(), ix = -1; rows.forEach(function (r, i) { if (r[0] === name) ix = i; });
    if (ix >= 0 && !replace) return { exists: true, list: kitTplList_() };
    if (ix < 0 && rows.length >= KIT_TPL_MAX) throw new Error('ชุดที่บันทึกไว้ครบ ' + KIT_TPL_MAX + ' ชุดแล้ว — ให้ Admin ลบชุดที่ไม่ใช้');
    writeText_(s, ix >= 0 ? ix + 2 : rows.length + 2, 1, [name, ordStr_(by, 40), nowStr_(), JSON.stringify(k)]);
    audit_([['User', (ix >= 0 ? 'แทนที่' : 'บันทึก') + 'ชุดตัวช่วย Order Project', name, ordStr_(by, 40)]]);
    return { ok: true, list: kitTplList_() };
  });
}
function deleteKitTemplate(token, name) { apiOnly_();
  requireAdmin_(token); name = ordStr_(name, 60);
  return withLock_(function () {
    var s = kitTplSheet_(), rows = kitTplRows_(), ix = -1; rows.forEach(function (r, i) { if (r[0] === name) ix = i; });
    if (ix >= 0) { s.deleteRow(ix + 2); audit_([['Admin', 'ลบชุดตัวช่วย Order Project', name, '']]); }
    return { ok: true, list: kitTplList_() };
  });
}
function ordIsProj_(o) { return !!o && o.otype === 'project'; }
function ordProjBase_(p) { var m = /^([A-Z]+\d+)/.exec(String(p || '').toUpperCase().replace(/\s+/g, '')); return m ? m[1] : ''; }
// does a full code from Pending Order belong to this line of a project order? (prefix + project number)
function ordProjMatch_(prefix, proj, code) { var b = ordProjBase_(proj), c = ordCodeKey_(code); return !!prefix && !!b && c.indexOf(ordCodeKey_(prefix) + b) === 0; }
var ORD_MAX_ITEMS = 8, ORD_MAX_TOTAL = 24, ORD_MAX_REVS = 3, ORD_MAX_IMAGES = 6;   // 8 items per form page · up to 3 form pages per order
var ORD_PLACE_DEFAULT = "DELCO'S FACTORY";
// cell map of the template (sheet "Order")
var ORD_ITEM_ROW0 = 21, ORD_NOTE_ROW = 38, ORD_IMG_ROW0 = 41, ORD_IMG_ROW1 = 65, ORD_PRINT_ROWS = 67, ORD_PRINT_COLS = 25;

// ── helpers ─────────────────────────────────────────────────────────
function ordStr_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().substring(0, max || 300); }
function ordYY_(dmy) { var m = /(\d{4})\s*$/.exec(String(dmy || '')); return String(m ? +m[1] : new Date().getFullYear()).slice(-2); }
function ordToday_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy'); }
function ordNorm_(h) { return String(h || '').toUpperCase().replace(/[^A-Z0-9฀-๿]/g, ''); }
function ordCodeKey_(c) { return String(c || '').toUpperCase().replace(/\s+/g, ''); }
function ordFolder_() {
  var id = schedProp_('ORDER_FOLDER_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var f2 = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID).createFolder('FormOrder');
  schedProp_('ORDER_FOLDER_ID', f2.getId());
  return f2;
}

// ── DatabaseItemOrder ───────────────────────────────────────────────
// Finds the tab in the main spreadsheet (or Helpdesk_ItemStock); creates it with a default header if missing.
function ordDbSheet_() {
  var books = [ss_()]; try { if (schedProp_('STOCK_SS_ID')) books.push(stockSS_()); } catch (e) { errLog_(e, 'OrderService:106'); }
  for (var b = 0; b < books.length; b++) {
    var sh = books[b].getSheetByName(ORD_DB_SHEET);
    if (!sh) sh = books[b].getSheets().filter(function (s) { return ordNorm_(s.getName()) === ordNorm_(ORD_DB_SHEET); })[0];
    if (sh) {
      if (sh.getLastRow() < 1 || !sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0].join('').trim())
        sh.getRange(1, 1, 1, ORD_DB_DEFAULT_HEADER.length).setValues([ORD_DB_DEFAULT_HEADER]).setFontWeight('bold');
      return sh;
    }
  }
  var s = ss_().insertSheet(ORD_DB_SHEET);
  s.getRange(1, 1, 1, ORD_DB_DEFAULT_HEADER.length).setValues([ORD_DB_DEFAULT_HEADER]).setFontWeight('bold');
  s.setFrozenRows(1);
  return s;
}
// header name → field (works with CODE / Item Code / ITEMNO, MATERIAL / DETAILS / DESC, MANUFAC' / Maker …)
var ORD_ALIAS = {
  code: ['CODE', 'ITEMCODE', 'ITEMNO', 'ITEMID', 'PARTNO', 'รหัส', 'รหัสสินค้า'],
  material: ['MATERIAL', 'DETAILS', 'DETAIL', 'DESC', 'DESCRIPTION', 'ITEMNAME', 'NAME', 'รายละเอียด', 'ชื่อสินค้า'],
  type: ['TYPE', 'MODEL', 'ประเภท'],
  spec: ['SPEC', 'SPECS', 'SPECIFICATION', 'สเปค'],
  unit: ['UNIT', 'UNITS', 'STOCKUNIT', 'UOM', 'หน่วย'],
  manufac: ['MANUFAC', 'MANUFACTURER', 'MANUFACT', 'MAKER', 'BRAND', 'MFR', 'MFG', 'ผู้ผลิต', 'ยี่ห้อ'],
  supplier: ['SUPPLIER', 'VENDOR', 'ผู้จัดหา']
};
function ordDbMap_(header) {
  var map = {}, H = header.map(ordNorm_);
  Object.keys(ORD_ALIAS).forEach(function (k) {
    var al = ORD_ALIAS[k], i;
    for (var a = 0; a < al.length && map[k] == null; a++) { i = H.indexOf(al[a]); if (i >= 0) map[k] = i; }
    if (map[k] == null && k === 'manufac') { i = H.findIndex(function (h) { return h.indexOf('MANUFAC') === 0; }); if (i >= 0) map[k] = i; }
  });
  if (map.code == null) map.code = 0;
  return map;
}
function ordDbRead_() {
  var sh = ordDbSheet_(), lc = Math.max(1, sh.getLastColumn()), lr = sh.getLastRow();
  var header = sh.getRange(1, 1, 1, lc).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  while (header.length > 1 && !header[header.length - 1]) header.pop();
  var rows = lr > 1 ? sh.getRange(2, 1, lr - 1, header.length).getDisplayValues() : [];
  var out = [];
  rows.forEach(function (r, i) { if (r.join('').trim()) out.push({ row: i + 2, v: r.map(function (x) { return String(x).trim(); }) }); });
  return { sheet: sh, header: header, rows: out, map: ordDbMap_(header) };
}
// public: whole item database (small table — sent once)
// small gzip+chunked JSON cache (CacheService values are limited to ~100KB each)
function ordCachePut_(key, obj, ttl) {
  try {
    var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(obj), 'application/json')).getBytes());
    var put = {}, n = Math.ceil(b64.length / 90000);
    for (var i = 0; i < n; i++) put[key + '_' + i] = b64.substring(i * 90000, (i + 1) * 90000);
    put[key + '_n'] = String(n);
    CacheService.getScriptCache().putAll(put, ttl || 21600);
  } catch (e) { errLog_(e, 'OrderService:159'); }
}
function ordCacheGet_(key) {
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get(key + '_n') || 0); if (!n) return null;
    var keys = []; for (var i = 0; i < n; i++) keys.push(key + '_' + i);
    var got = c.getAll(keys), parts = [];
    for (var j = 0; j < n; j++) { if (got[keys[j]] == null) return null; parts.push(got[keys[j]]); }
    return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(parts.join('')), 'application/x-gzip')).getDataAsString());
  } catch (e) { return null; }
}
function ordDbKey_() { return 'orddb_' + (schedProp_('ORD_DB_VER') || '0'); }
function ordDbBump_() { schedProp_('ORD_DB_VER', String(Date.now())); }
// public: whole item database. Cached 10 min (admin edits refresh it at once; force = read the sheet now)
function getOrderDb(force) { apiOnly_();
  var key = ordDbKey_();
  if (!force) { var hit = ordCacheGet_(key); if (hit) return hit; }
  var d = ordDbRead_(), sh = d.sheet;
  var out = { header: d.header, rows: d.rows, map: d.map, sheetName: sh.getName(), book: sh.getParent().getName(),
    url: sh.getParent().getUrl() + '#gid=' + sh.getSheetId(), ver: key + '_' + Date.now() };
  ordCachePut_(key, out, 600);
  return out;
}
// admin: add (row = 0) or edit one row. expectCode protects against editing a row that moved.
function saveOrderDbRow(token, row, values, expectCode) { apiOnly_();
  requireAdmin_(token);
  var isNew = !Number(row);
  return withLock_(function () {
    var d = ordDbRead_(), sh = d.sheet, n = d.header.length, ci = d.map.code;
    var v = []; for (var c = 0; c < n; c++) v.push(ordStr_((values || [])[c], 500));
    if (!v[ci]) throw new Error('ต้องกรอก ' + (d.header[ci] || 'CODE'));
    var key = ordCodeKey_(v[ci]);
    var dup = d.rows.filter(function (x) { return ordCodeKey_(x.v[ci]) === key && x.row !== Number(row); })[0];
    if (dup) throw new Error('มี CODE "' + v[ci] + '" อยู่แล้วในแถวที่ ' + dup.row);
    row = Number(row) || 0;
    if (row) {
      var cur = d.rows.filter(function (x) { return x.row === row; })[0];
      if (!cur || ordCodeKey_(cur.v[ci]) !== ordCodeKey_(expectCode)) throw new Error('ข้อมูลในชีตเปลี่ยนไปแล้ว กรุณาโหลดใหม่แล้วลองอีกครั้ง');
    } else row = sh.getLastRow() + 1;
    writeText_(sh, row, 1, v);
    audit_([['Admin', isNew ? 'เพิ่มสินค้าใน DatabaseItemOrder' : 'แก้ไข DatabaseItemOrder', v[ci], v.join(' | ')]]);
    ordDbBump_();
    return getOrderDb(true);
  });
}
// admin: add many new rows at once (pasted from Excel or typed in the grid). list = [[value per column], …] in sheet order.
// All or nothing: every row needs a CODE, no CODE may repeat inside the list or exist already. A blank ID column
// (header "ID" / "NO") is numbered on from the largest number in the sheet. One sheet write for the whole list.
var ORD_DB_BULK_MAX = 500;
function saveOrderDbRows(token, list) { apiOnly_();
  requireAdmin_(token);
  list = (Array.isArray(list) ? list : []).filter(function (r) { return Array.isArray(r) && r.join('').trim(); });
  if (!list.length) throw new Error('ไม่มีรายการที่จะเพิ่ม');
  if (list.length > ORD_DB_BULK_MAX) throw new Error('เพิ่มได้ครั้งละไม่เกิน ' + ORD_DB_BULK_MAX + ' รายการ');
  return withLock_(function () {
    var d = ordDbRead_(), sh = d.sheet, n = d.header.length, ci = d.map.code, errs = [], seen = {}, have = {};
    var idc = d.header.map(ordNorm_).reduce(function (f, h, i) { return f < 0 && /^(ID|NO|ลำดับ)$/.test(h) && i !== ci ? i : f; }, -1);
    d.rows.forEach(function (x) { have[ordCodeKey_(x.v[ci])] = x.row; });
    var nextId = idc < 0 ? 0 : d.rows.reduce(function (m, x) { var v = Number(String(x.v[idc]).replace(/[^\d.]/g, '')); return isFinite(v) && v > m ? v : m; }, 0);
    var out = list.map(function (src, i) {
      var v = []; for (var c = 0; c < n; c++) v.push(ordStr_(src[c], 500));
      var k = ordCodeKey_(v[ci]), no = 'รายการที่ ' + (i + 1);
      if (!k) errs.push(no + ': ไม่มี ' + (d.header[ci] || 'CODE'));
      else if (have[k]) errs.push(no + ': CODE ' + v[ci] + ' มีอยู่แล้วในแถวที่ ' + have[k]);
      else if (seen[k]) errs.push(no + ': CODE ' + v[ci] + ' ซ้ำกับรายการที่ ' + seen[k]);
      else seen[k] = i + 1;
      if (idc >= 0 && !v[idc]) v[idc] = String(++nextId);
      return v;
    });
    if (errs.length) throw new Error('ยังไม่ได้บันทึก — แก้ ' + errs.length + ' จุดก่อน:\n' + errs.slice(0, 15).join('\n') + (errs.length > 15 ? '\n… และอีก ' + (errs.length - 15) + ' จุด' : ''));
    var at = Math.max(sh.getLastRow(), 1) + 1;
    if (sh.getMaxRows() < at + out.length) sh.insertRowsAfter(sh.getMaxRows(), at + out.length - sh.getMaxRows());
    var rg = sh.getRange(at, 1, out.length, n); fmtText_(rg); rg.setValues(out);
    audit_([['Admin', 'เพิ่มสินค้าใน DatabaseItemOrder ' + out.length + ' รายการ', '', out.map(function (v) { return v[ci]; }).join(', ').substring(0, 450)]]);
    ordDbBump_();
    var db = getOrderDb(true); db.added = out.length;
    return db;
  });
}
function deleteOrderDbRow(token, row, expectCode) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    var d = ordDbRead_(), ci = d.map.code;
    var cur = d.rows.filter(function (x) { return x.row === Number(row); })[0];
    if (!cur || ordCodeKey_(cur.v[ci]) !== ordCodeKey_(expectCode)) throw new Error('ข้อมูลในชีตเปลี่ยนไปแล้ว กรุณาโหลดใหม่แล้วลองอีกครั้ง');
    d.sheet.deleteRow(cur.row);
    audit_([['Admin', 'ลบสินค้าจาก DatabaseItemOrder', cur.v[ci], cur.v.join(' | ')]]);
    ordDbBump_();
    return getOrderDb(true);
  });
}

// ── Stock + PendingOrder lookup for the codes on the form ───────────
var ORD_PO_DONE = /receiv|complete|close|finish|cancel|รับแล้ว|รับครบ|ครบ|ปิด|ยกเลิก/i;
function orderItemInfo(codes) { apiOnly_();
  var want = {}, out = {};
  (codes || []).slice(0, 20).forEach(function (c) { var k = ordCodeKey_(c); if (k) { want[k] = 1; out[k] = { stock: [], total: null, unit: '', pending: [], pendQty: 0 }; } });
  if (!Object.keys(want).length) return out;
  try {                                                     // Item stock (cached packed rows)
    var rows = stockRowsFor_(want);                     // only the buckets of these CODEs (CODE index)
    for (var i = 0; i < rows.length; i++) {
      var p = rows[i], t = p.indexOf('\t'); if (t < 0) continue;
      var k = ordCodeKey_(p.substring(0, t)); if (!want[k]) continue;
      var f = p.split('\t'), q = f[3] === '' ? null : Number(f[3]);
      out[k].stock.push({ loc: f[5] || '', qty: q, unit: f[4] || '' });
      if (f[10] && f[10] > (out[k].lu || '')) out[k].lu = f[10];
      if (f[11] === '0') out[k].off = (out[k].off || 0) + 1; else if (f[11] === '1') out[k].on = (out[k].on || 0) + 1;
      if (q != null && !isNaN(q)) out[k].total = (out[k].total || 0) + q;
      if (!out[k].unit && f[4]) out[k].unit = f[4];
    }
  } catch (e) { errLog_(e, 'OrderService:269'); }
  try {                                                     // Pending Order (PR / PO not yet received) — cached bundle
    var b = pendingBundle_(false), txt = b && b.b64 ? Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b.b64), 'application/x-gzip')).getDataAsString() : '';
    var now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), YEAR = 365 * 864e5;
    var day = function (v) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v || ''); return m ? new Date(+m[3], +m[2] - 1, +m[1]).getTime() : null; };
    txt.split('\n').forEach(function (l) {
      var t2 = l.indexOf('\t'); if (t2 < 0) return;
      var k2 = ordCodeKey_(l.substring(0, t2)); if (!want[k2]) return;
      var f = l.split('\t'); if (ORD_PO_DONE.test(f[4] || '')) return;
      var d = day(f[9]) || day(f[7]) || day(f[6]);             // PO_Delivery → EXPARRIVAL → Request_Date
      if (d != null && Math.abs(d - t0) > YEAR) { out[k2].stale = (out[k2].stale || 0) + 1; return; }   // > 1 ปี = ข้อมูลค้างจากต้นทาง
      out[k2].pending.push({ pr: f[1], po: f[2], spec: f[3], status: f[4], name: f[5], req: f[6], due: f[9] || f[7], by: f[12], qty: f[13], unit: f[14], dist: d == null ? 9e15 : Math.abs(d - t0) });
      out[k2].pendQty += Number(f[13]) || 0;
    });
    Object.keys(out).forEach(function (k3) { out[k3].pending.sort(function (x, y) { return x.dist - y.dist; }); });
  } catch (e) { errLog_(e, 'OrderService:284'); }
  Object.keys(out).forEach(function (k) { var o = out[k]; o.lastUsed = stockLuDmy_(o.lu || ''); o.inactive = !!(o.off && !o.on); delete o.lu; delete o.on; delete o.off; });
  return out;
}

// ── Duplicate-order check (Stock Alert → สั่ง / บันทึกใบสั่งใหม่) ─────────────
// For each CODE, look for an order that may already be on its way:
//   pending   : open PR / PO in Pending Order (official system — PH)
//   approving : Order Item waiting for CHK / APP
//   approved  : Order Item approved (or saved / exported without the approval step) but its RQN / Spec
//               is not found in Pending Order yet → not recorded in the official system → check with the requester
// excludeId = the order being edited. Returns only the codes that have a hit.
// Admin-adjustable (Script property ORD_DUP_CFG): days = Order Item older than this is ignored (0 = no limit),
// rejected = also warn about orders that were rejected.
var ORD_DUP_DEF = { days: 120, rejected: false };
function ordDupCfg_() {
  var c = {}; try { c = JSON.parse(schedProp_('ORD_DUP_CFG') || '{}') || {}; } catch (e) {}
  var d = c.days == null || c.days === '' ? NaN : Number(c.days);
  return { days: isFinite(d) && d >= 0 ? Math.min(Math.round(d), 3650) : ORD_DUP_DEF.days, rejected: c.rejected === true };
}
function getOrderDupCfg(token) { trustEntry_(); requireAdmin_(token); return ordDupCfg_(); }
function saveOrderDupCfg(token, cfg) { apiOnly_();
  requireAdmin_(token);
  cfg = cfg || {};
  var d = Number(cfg.days);
  if (!isFinite(d) || d < 0 || d > 3650) throw new Error('จำนวนวันต้องอยู่ระหว่าง 0–3650 (0 = ไม่จำกัด)');
  var c = { days: Math.round(d), rejected: cfg.rejected === true };
  schedProp_('ORD_DUP_CFG', JSON.stringify(c));
  audit_([['Admin', 'ตั้งค่าการเช็คสั่งซ้ำ', '', 'ย้อนหลัง ' + (c.days || 'ไม่จำกัด') + ' วัน · รวมใบที่ไม่อนุมัติ: ' + (c.rejected ? 'ใช่' : 'ไม่')]]);
  return c;
}
function ordRefKey_(v) { return String(v || '').toUpperCase().replace(/\s+/g, ''); }
function ordPoRefs_() {                                   // every RQN / Spec already in Pending Order (any status)
  var refs = {};
  try {
    var b = pendingBundle_(false), txt = b && b.b64 ? Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b.b64), 'application/x-gzip')).getDataAsString() : '';
    txt.split('\n').forEach(function (l) { var f = l.split('\t'); if (f[1]) refs[ordRefKey_(f[1])] = 1; if (f[3]) refs[ordRefKey_(f[3])] = 1; });
  } catch (e) { errLog_(e, 'OrderService:321'); }
  return refs;
}
function ordAgeDays_(dmy) {
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(dmy || ''));
  return m ? (Date.now() - new Date(+m[3], +m[2] - 1, +m[1]).getTime()) / 864e5 : 0;
}
function checkOrderDup(codes, excludeId) { apiOnly_();
  var want = {}, out = {};
  (codes || []).slice(0, 30).forEach(function (c) { var k = ordCodeKey_(c); if (k) want[k] = String(c); });
  var keys = Object.keys(want); if (!keys.length) return out;
  var hit = function (k) { return out[k] || (out[k] = { code: want[k], pending: [], orders: [] }); };
  var info = orderItemInfo(keys);
  keys.forEach(function (k) {
    var p = info[k] && info[k].pending || [];
    if (p.length) hit(k).pending = p.slice(0, 5).map(function (x) {
      return { pr: x.pr, po: x.po, spec: x.spec, status: x.status, due: x.due, by: x.by, qty: x.qty, unit: x.unit };
    });
  });
  try {                                                   // Stock ช่วยใช้: old / substitutable stock for these CODEs
    var rs = rsForOrder_(keys);
    Object.keys(rs).forEach(function (k) { hit(k).remain = rs[k]; });
  } catch (e) { console.warn(e); }
  try {                                                   // Booking BOM: onhand + incoming already cover all bookings → ordering more may overstock
    var bk = bomBooked_();
    keys.forEach(function (k) { var B = bk[k]; if (B && B.balance >= 0) hit(k).bom = { booked: B.qty, balance: B.balance, onhand: B.onhand, incoming: B.incoming, projects: B.projects }; });
  } catch (e) { console.warn(e); }
  var refs = null, cfg = ordDupCfg_();
  ordAll_().forEach(function (o) {
    if (o.id === excludeId) return;
    var a = o.approval || {}, st = a.state || '';
    if (st === 'rejected' && !cfg.rejected) return;
    var mine = (o.items || []).filter(function (i) { return want[ordCodeKey_(i.code)]; });
    if (!mine.length) return;
    var kind = '';
    if (st === 'chk' || st === 'app') kind = 'approving';
    else {
      if (cfg.days && ordAgeDays_(o.issueDate) > cfg.days) return;
      if (refs === null) refs = ordPoRefs_();
      var rq = /\d$/.test(o.rqn) ? ordRefKey_(o.rqn) : '', sp = /\d$/.test(o.spec) ? ordRefKey_(o.spec) : '';
      if ((rq && refs[rq]) || (sp && refs[sp])) return;        // already recorded officially → covered by "pending"
      kind = st === 'approved' ? 'approved' : st === 'rejected' ? 'rejected' : 'saved';
    }
    mine.forEach(function (i) {
      hit(ordCodeKey_(i.code)).orders.push({ id: o.id, spec: o.spec, rqn: o.rqn, des: o.des, issueDate: o.issueDate, qty: i.qty, unit: i.unit,
        kind: kind, state: OA_STATE_TH[st] || (o.status === 'Exported' ? 'ส่งออกแล้ว' : 'บันทึกแล้ว'),
        at: st === 'approved' && a.app ? a.app.at : st ? a.sent : o.updated });
    });
  });
  return out;
}

// ── Orders (sheet OrderItem) ────────────────────────────────────────
function ordSheet_() {
  var s = ss_().getSheetByName(ORD_SHEET);
  if (!s) { s = ss_().insertSheet(ORD_SHEET); s.getRange(1, 1, 1, ORD_NCOL).setValues([ORD_HEADER]).setFontWeight('bold'); s.setFrozenRows(1); }
  if (s.getMaxColumns() < ORD_NCOL) s.insertColumnsAfter(s.getMaxColumns(), ORD_NCOL - s.getMaxColumns());
  if (!s.getRange(1, ORD_NCOL).getValue()) s.getRange(1, 24, 1, ORD_NCOL - 23).setValues([ORD_HEADER.slice(23)]).setFontWeight('bold');   // columns added later
  return s;
}
function ordRowToObj_(r, row) {
  var arr = function (v, d) { try { var x = JSON.parse(v); return Array.isArray(x) ? x : d; } catch (e) { return d; } };
  return {
    row: row, id: r[0], rqn: r[1], spec: r[2], issueDate: r[3], des: r[4], chk: r[5], app: r[6], revs: arr(r[7], []),
    manufacturer: r[8], supplier: r[9], delivery: r[10], place: r[11], remark: r[12], items: arr(r[13], []), note: r[14],
    images: arr(r[15], []), status: r[16] || 'Saved', created: r[17], updated: r[18], pdf: r[19], xlsx: r[20],
    approval: (function () { try { var a = JSON.parse(r[22] || 'null'); return a && typeof a === 'object' ? a : null; } catch (e) { return null; } })(),
    sectLine: r[23] || '', otype: r[24] === 'project' ? 'project' : 'stock', prodNo: r[25] || '', name: r[26] || '',
    kit: (function () { try { var k = JSON.parse(r[27] || 'null'); return k && typeof k === 'object' ? k : null; } catch (e) { return null; } })()
  };
}
function ordObjToRow_(o) {
  return [o.id, o.rqn, o.spec, o.issueDate, o.des, o.chk, o.app, JSON.stringify(o.revs || []), o.manufacturer, o.supplier,
    o.delivery, o.place, o.remark, JSON.stringify(o.items || []), o.note, JSON.stringify(o.images || []), o.status || 'Saved',
    o.created || '', o.updated || '', o.pdf || '', o.xlsx || '', (o.items || []).map(function (i) { return i.code; }).join(', '),
    o.approval ? JSON.stringify(o.approval) : '', o.sectLine || '', o.otype === 'project' ? 'project' : 'stock', o.prodNo || '', o.name || '', o.kit ? JSON.stringify(o.kit) : ''];
}
// browser-safe copy: the approval step key and approvers' e-mails never leave the server
function ordPub_(o) {
  if (!o) return o;
  var x = {}; Object.keys(o).forEach(function (k) { x[k] = o[k]; });
  x.approval = oaPublic_(o.approval);
  return x;
}
function ordPubAll_() { return ordAll_().reverse().map(ordPub_); }
// What the Order Item page receives: orders issued in the last ORD_RECENT_DAYS days (covers this year and last year,
// enough for the Spec-number duplicate check) plus any order still waiting for approval. Older ones load on request
// (getOrders) — the full list would otherwise grow every year and be sent to every browser on every save.
var ORD_RECENT_DAYS = 400;
function ordRecent_(o) { var a = o.approval || {}, d = ordAgeDays_(o.issueDate); return d == null || d <= ORD_RECENT_DAYS || a.state === 'chk' || a.state === 'app'; }
function ordPubRecent_() { return ordAll_().reverse().filter(ordRecent_).map(ordPub_); }
function ordOlderInfo_() {
  var all = ordAll_(), yrs = {}, n = 0;
  all.forEach(function (o) { var m = /(\d{4})$/.exec(String(o.issueDate || '')); if (m) yrs[m[1]] = 1; if (!ordRecent_(o)) n++; });
  return { older: n, years: Object.keys(yrs).sort().reverse(), recentDays: ORD_RECENT_DAYS };
}
// The OrderItem sheet is read at most once per server call: the rows are kept in __ordMemo,
// writes update the memo in place (ordMemoPut_), deleteRow resets it, and withLock_ resets it so
// everything inside a lock works on a fresh read.
var __ordMemo = null;
function ordMemoReset_() { __ordMemo = null; }
function ordMemoPut_(o) {
  if (!__ordMemo) return;
  for (var i = 0; i < __ordMemo.length; i++) if (__ordMemo[i].id === o.id) { __ordMemo[i] = o; return; }
  __ordMemo.push(o);
}
function ordAll_() {
  if (__ordMemo) return __ordMemo.slice();
  var s = ordSheet_(), lr = s.getLastRow();
  if (lr < 2) return (__ordMemo = []).slice();
  __ordMemo = s.getRange(2, 1, lr - 1, ORD_NCOL).getDisplayValues().map(function (r, i) { return ordRowToObj_(r, i + 2); })
    .filter(function (o) { return o.id; });
  return __ordMemo.slice();
}
function ordFind_(id) { return ordAll_().filter(function (o) { return o.id === id; })[0] || null; }

// suggested running numbers for the year (from saved orders + PendingOrder Requisition_No / Specification_No)
function ordNext_(yy) {
  yy = yy || ordYY_(ordToday_());
  var rq = { max: 0, w: 4 }, sp = { max: 0, w: 3 };
  var take = function (o, re, v) { var m = re.exec(String(v || '').toUpperCase().replace(/\s+/g, '')); if (m && m[1] === yy) { var n = +m[2]; if (n > o.max) { o.max = n; o.w = m[2].length; } } };
  var RQ = /^RQN(\d{2})-(\d+)/, SP = /^DS1C(\d{2})-(\d+)/;
  ordAll_().forEach(function (o) { take(rq, RQ, o.rqn); take(sp, SP, o.spec); });
  try {
    var sh = stockSS_().getSheetByName(PO_SHEET);
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 2, sh.getLastRow() - 1, 3).getDisplayValues().forEach(function (r) { take(rq, RQ, r[0]); take(sp, SP, r[2]); });
  } catch (e) { errLog_(e, 'OrderService:447'); }
  var pad = function (n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; };
  return { yy: yy, rqn: pad(rq.max + 1, rq.w), spec: pad(sp.max + 1, 3).slice(-3) };
}

// public: everything the page needs in one call
function getOrderBoot(token) { apiOnly_();
  var t0 = Date.now(), admin = isAdmin_(token), tpl = null;
  if (admin) { try { tpl = ordTplInfo_(); } catch (e) { tpl = { ok: false, msg: e.message }; } }
  var oi = ordOlderInfo_();
  var out = { db: getOrderDb(), orders: ordPubRecent_(), older: oi.older, years: oi.years, recentDays: oi.recentDays, next: null, today: ordToday_(), admin: admin, tpl: tpl,
    approvers: oaNames_(), approverCfg: admin ? oaCfg_() : null, dupCfg: admin ? ordDupCfg_() : null, apVer: oaVer_(), ageCfg: oaAgeCfg_() };
  perf_('getOrderBoot', t0);
  return out;
}
function getOrders() { apiOnly_(); return ordPubAll_(); }
function getOrderNext(yy) { trustEntry_(); return ordNext_(ordStr_(yy, 2)); }

function ordClean_(o) {
  var d = /^\d{2}\/\d{2}\/\d{4}$/;
  var x = {
    id: ordStr_(o.id, 40), issueDate: d.test(o.issueDate) ? o.issueDate : ordToday_(),
    des: ordStr_(o.des, 60), chk: ordStr_(o.chk, 60), app: ordStr_(o.app, 60),
    manufacturer: ordStr_(o.manufacturer, 120) || '-', supplier: ordStr_(o.supplier, 120) || '-',
    delivery: d.test(o.delivery) ? o.delivery : '', place: ordStr_(o.place, 120) || ORD_PLACE_DEFAULT,
    remark: ordStr_(o.remark, 200), note: ordStr_(o.note, 1500),
    otype: o.otype === 'project' ? 'project' : 'stock'
  };
  x.prodNo = x.otype === 'project' ? ordStr_(o.prodNo, 30).toUpperCase().replace(/\s+/g, '') : '';
  x.name = x.otype === 'project' ? ordStr_(o.name, 120) : '';
  x.kit = x.otype === 'project' ? ordKitClean_(o.kit) : null;
  var yy = ordYY_(x.issueDate);
  var rqn = ordStr_(o.rqnNo, 12).replace(/[^0-9A-Za-z]/g, ''), spec = ordStr_(o.specNo, 4).replace(/\D/g, '');   // 3–4 digits
  x.rqn = 'RQN' + yy + '-' + rqn; x.spec = 'DS1C' + yy + '-' + spec;
  x.rqnNo = rqn; x.specNo = spec;
  var sl = String(o.sectLine == null ? '' : o.sectLine).replace(/[^0-9 ]/g, '').slice(0, 4); x.sectLine = sl.trim() ? sl : '';   // one digit per box (space = empty box)
  x.revs = (o.revs || []).slice(0, ORD_MAX_REVS).map(function (r) { return { rev: ordStr_(r.rev, 6), date: ordStr_(r.date, 12), person: ordStr_(r.person, 40) }; })
    .filter(function (r) { return r.rev || r.date || r.person; });
  x.items = (o.items || []).map(function (i) {
    return { code: ordStr_(i.code, 40), material: ordStr_(i.material, 200), type: ordStr_(i.type, 120), spec: ordStr_(i.spec, 200),
      qty: ordStr_(i.qty, 12).replace(/[^0-9.,]/g, ''), unit: ordStr_(i.unit, 12).toUpperCase(), manufac: ordStr_(i.manufac, 80) };
  }).filter(function (i) { return i.code || i.material; });
  if (!x.items.length) throw new Error('ต้องมีรายการสินค้าอย่างน้อย 1 รายการ');
  if (x.items.length > ORD_MAX_TOTAL) throw new Error('สั่งได้สูงสุด ' + ORD_MAX_TOTAL + ' รายการต่อใบ (' + (ORD_MAX_TOTAL / ORD_MAX_ITEMS) + ' หน้าฟอร์ม)');
  x.items.forEach(function (i, n) { if (!i.code) throw new Error('รายการที่ ' + (n + 1) + ': ต้องมี CODE'); if (!(Number(i.qty.replace(/,/g, '')) > 0)) throw new Error('รายการที่ ' + (n + 1) + ' (' + i.code + '): จำนวนต้องมากกว่า 0'); });
  if (x.otype === 'project') {
    if (!ordProjBase_(x.prodNo)) throw new Error('Order Project: กรอก Trans. Production No. เป็นเลขโปรเจกต์ เช่น PP1040D');
    if (!x.name) throw new Error('Order Project: กรอก Name.');
    x.items.forEach(function (i, n) { i.code = i.code.replace(/\s+/g, ''); if (!/^\d{4}$/.test(i.code)) throw new Error('Order Project รายการที่ ' + (n + 1) + ': CODE ใส่เฉพาะ 4 หลักแรก (เช่น 3694) — Official จะออก CODE เต็มให้ตอนเปิด PR'); });
  }
  if (!x.des) throw new Error("ต้องกรอกชื่อผู้ Order (DES'D)");
  if (spec && (spec.length < 3 || spec.length > 4)) throw new Error('เลข Spec ต้องเป็นตัวเลข 3–4 หลัก (DS1C' + yy + '-____) หรือเว้นว่าง');
  if (!x.delivery) throw new Error('ต้องระบุ Delivery Date (วว/ดด/ปปปป ค.ศ.)');
  var imgs = (o.images || []).slice(0, ORD_MAX_IMAGES);
  imgs.forEach(function (f) { if (f && f.url && f.url.indexOf('data:image/') !== 0 && !/^https:\/\/drive\.google\.com\//.test(f.url)) throw new Error('รูปแนบไม่ถูกต้อง'); });
  x.images = persistFiles_(imgs.map(function (f) { return { name: f.name, type: f.type, size: f.size, url: f.url, thumbnail: f.thumbnail || true }; }))
    .map(function (f, i) { return { name: f.name, url: f.url, thumbnail: f.thumbnail, w: Number(imgs[i].w) || 0, h: Number(imgs[i].h) || 0 }; });
  return x;
}
// public: create / update an order
// what a person edits on the form — the browser keeps this "signature" of the order it opened (o._base)
// and saving is refused when the stored order no longer matches it (someone else saved in between)
function ordSig_(o) {
  var t = function (v) { return String(v == null ? '' : v).trim(); };
  o = o || {};
  return JSON.stringify([
    ['rqn', 'spec', 'issueDate', 'des', 'chk', 'app', 'manufacturer', 'supplier', 'delivery', 'place', 'remark', 'note', 'sectLine'].map(function (k) { return t(o[k]); }),
    (o.items || []).map(function (i) { return ['code', 'material', 'type', 'spec', 'qty', 'unit', 'manufac'].map(function (k) { return t((i || {})[k]); }); }),
    (o.revs || []).map(function (r) { return ['rev', 'date', 'person'].map(function (k) { return t((r || {})[k]); }); })
  ]);
}
function saveOrder(o) { apiOnly_();
  var base = o && typeof o._base === 'string' ? o._base : '', force = !!(o && o._force), csAck = o && o._csAck || null, csTok = o && o._csTok || '', csNote = [];
  var x = ordClean_(o || {});
  return withLock_(function () {
    var s = ordSheet_(), all = ordAll_(), now = nowStr_();
    var dup = all.filter(function (y) { return x.specNo && y.spec === x.spec && y.id !== x.id; })[0];
    if (dup) throw new Error('เลข Spec ' + x.spec + ' ถูกใช้แล้วในใบสั่ง ' + dup.id + ' — กรุณาเปลี่ยนเลข');
    var cur = x.id ? all.filter(function (y) { return y.id === x.id; })[0] : null;
    if (x.id && !cur) throw new Error('ไม่พบใบสั่ง ' + x.id + ' (อาจถูกลบไปแล้ว)');
    if (cur && base && !force && ordSig_(cur) !== base)
      throw new Error('CONFLICT: ใบสั่ง ' + cur.id + ' ถูกแก้ไขโดยผู้อื่นเมื่อ ' + (cur.updated || '-') + ' หลังจากที่คุณเปิดใบสั่งนี้');
    // ทะเบียน CODE เลิกใช้ (CodeStatus.gs): a ⛔ CODE newly added is refused unless Admin confirms it with a reason
    if (x.otype !== 'project' && typeof csOrderCheck_ === 'function') csNote = csOrderCheck_(x.items, cur ? cur.items : [], csAck, csTok);
    if (cur) {
      x.created = cur.created; x.status = 'Saved'; x.pdf = ''; x.xlsx = '';
      var ap = cur.approval;                        // any edit voids a pending / given approval → must be re-submitted
      if (ap && (ap.state === 'chk' || ap.state === 'app' || ap.state === 'approved')) {
        ap = JSON.parse(JSON.stringify(ap));
        oaHist_(ap, 'DES', x.des, 'แก้ไขใบสั่ง — ยกเลิกสถานะอนุมัติเดิม ต้องส่งขออนุมัติใหม่', '');
        ap.state = ''; ap.k = '';
        if (ap.chk) ap.chk.at = ''; if (ap.app) ap.app.at = '';
      }
      x.approval = ap || null;
      if (ap) oaBump_();
    }
    else {
      var yy = ordYY_(x.issueDate), mx = 0;
      all.forEach(function (y) { var m = /^ORD(\d{2})-(\d+)$/.exec(y.id); if (m && m[1] === yy) mx = Math.max(mx, +m[2]); });
      x.id = 'ORD' + yy + '-' + ('000' + (mx + 1)).slice(-4); x.created = now; x.status = 'Saved';
    }
    x.updated = now;
    var row = cur ? cur.row : s.getLastRow() + 1;
    writeText_(s, row, 1, ordObjToRow_(x));
    x.row = row; ordMemoPut_(x); dataBump_('ORD_VER');
    audit_([['User', cur ? 'แก้ไขใบสั่ง (Order Item)' : 'สร้างใบสั่ง (Order Item)', x.id, x.spec + ' · ' + x.rqn + ' · ' + x.items.length + ' รายการ · ' + x.des]]);
    if (csNote.length) audit_([['Admin', 'สั่ง CODE เลิกใช้ (Admin ยืนยัน)', x.id, csNote.join(' · ')]]);
    x.row = row;
    return { order: ordPub_(x), orders: ordPubRecent_() };
  });
}
function deleteOrder(token, id) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    var o = ordFind_(id); if (!o) throw new Error('ไม่พบใบสั่ง ' + id);
    ordSheet_().deleteRow(o.row); ordMemoReset_(); dataBump_('ORD_VER');
    if (o.approval) oaBump_();
    audit_([['Admin', 'ลบใบสั่ง (Order Item)', id, o.spec + ' · ' + o.rqn]]);
    return ordPubRecent_();
  });
}

// ── Template (Google Sheet converted from the FormOrder .xlsx) ───────
function ordConvertXlsx_(blob, name) {
  var folder = ordFolder_(), meta = { name: name, mimeType: MimeType.GOOGLE_SHEETS, parents: [folder.getId()] };
  try {                                                     // Advanced Drive service (enabled in appsscript.json)
    if (typeof Drive !== 'undefined' && Drive.Files) {
      if (Drive.Files.create) return Drive.Files.create(meta, blob).id;
      return Drive.Files.insert({ title: name, mimeType: MimeType.GOOGLE_SHEETS, parents: [{ id: folder.getId() }] }, blob, { convert: true }).id;
    }
  } catch (e) { console.warn('Drive advanced service: ' + e); }
  var bd = 'ord' + Utilities.getUuid().replace(/-/g, '');  // fallback: Drive REST multipart upload with conversion
  var head = Utilities.newBlob('--' + bd + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
    '\r\n--' + bd + '\r\nContent-Type: ' + MimeType.MICROSOFT_EXCEL + '\r\n\r\n').getBytes();
  var tail = Utilities.newBlob('\r\n--' + bd + '--').getBytes();
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true', {
    method: 'post', contentType: 'multipart/related; boundary=' + bd, payload: head.concat(blob.getBytes()).concat(tail),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('แปลงแม่แบบ .xlsx เป็น Google Sheet ไม่สำเร็จ (' + res.getResponseCode() + '): ' + res.getContentText().substring(0, 200) + ' — เปิด Services → Drive API ในโปรเจกต์ Apps Script');
  return JSON.parse(res.getContentText()).id;
}
function ordTplCreate_(blob, why, src) {
  var id = ordConvertXlsx_(blob, 'FormOrder_Template');
  schedProp_('ORDER_TPL_SRC', src || 'upload');
  var old = schedProp_('ORDER_TPL_ID');
  if (old && old !== id) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) {} }
  schedProp_('ORDER_TPL_ID', id);
  audit_([['Admin', 'ตั้งแม่แบบ FormOrder', '', why]]);
  return id;
}
function ordTplId_() {
  var id = schedProp_('ORDER_TPL_ID');
  var ver = 'default:' + (typeof ORDER_TEMPLATE_VER === 'number' ? ORDER_TEMPLATE_VER : 1), src = schedProp_('ORDER_TPL_SRC') || 'default:1';
  var stale = src.indexOf('default:') === 0 && src !== ver;     // embedded default template was updated → rebuild once
  if (id && !stale) { try { if (!DriveApp.getFileById(id).isTrashed()) return id; } catch (e) {} }
  var b64 = typeof ORDER_TEMPLATE_XLSX_B64 === 'string' ? ORDER_TEMPLATE_XLSX_B64 : '';
  if (!b64) throw new Error('ไม่พบแม่แบบ FormOrder — ตรวจว่ามีไฟล์ OrderTemplate.gs ในโปรเจกต์');
  return ordTplCreate_(Utilities.newBlob(Utilities.base64Decode(b64), MimeType.MICROSOFT_EXCEL, 'FormOrder_Template.xlsx'), 'สร้างจากแม่แบบเริ่มต้นของระบบ (' + ver + ')', ver);
}
function ordTplInfo_() {
  var id = schedProp_('ORDER_TPL_ID'), ok = false;
  if (id) { try { ok = !DriveApp.getFileById(id).isTrashed(); } catch (e) {} }
  return { ok: ok, url: ok ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : '', folder: (function () { try { return ordFolder_().getUrl(); } catch (e) { return ''; } })() };
}
function getOrderTemplate(token) { apiOnly_(); requireAdmin_(token); ordTplId_(); return ordTplInfo_(); }
function resetOrderTemplate(token) { apiOnly_();
  requireAdmin_(token); schedProp_('ORDER_TPL_SRC', 'default:reset');
  ordTplId_(); return ordTplInfo_();
}
// admin: replace the template with an uploaded .xlsx (same cell layout as FormOrder_Template.xlsx)
function uploadOrderTemplate(token, dataUrl) { apiOnly_();
  requireAdmin_(token);
  var c = String(dataUrl || '').indexOf(',');
  if (c < 0) throw new Error('ไฟล์ไม่ถูกต้อง');
  ordTplCreate_(Utilities.newBlob(Utilities.base64Decode(String(dataUrl).substring(c + 1)), MimeType.MICROSOFT_EXCEL, 'upload.xlsx'), 'อัปโหลดแม่แบบใหม่ (.xlsx)');
  return ordTplInfo_();
}

// ── Export ──────────────────────────────────────────────────────────
function ordSet_(sh, a1, v, opt) {
  var r = sh.getRange(a1); r.setNumberFormat('@').setValue(v == null ? '' : String(v));
  if (opt) { if (opt.size) r.setFontSize(opt.size); if (opt.h) r.setHorizontalAlignment(opt.h); if (opt.wrap) r.setWrap(true); if (opt.v) r.setVerticalAlignment(opt.v); }
  return r;
}
function ordFit_(s, base, steps) {                           // smaller font for long text
  var n = String(s || '').length; for (var i = 0; i < steps.length; i++) if (n > steps[i][0]) return steps[i][1]; return base;
}
// form pages an order needs (8 items each)
function ordFormPages_(o) { var n = 0; (o.items || []).forEach(function (it, i) { if (it && (it.code || it.material || it.spec || it.type)) n = i + 1; }); return Math.max(1, Math.ceil(n / ORD_MAX_ITEMS)); }
// pg = { i: form page index (0 = first), F: form pages, N: all pages incl. the helper's drawing pages } — page 2+ carries items 9.., no note / pictures
function ordFill_(sh, o, pg) {
  pg = pg || { i: 0, F: 1, N: 1 + (o.kit && o.kit.pages || 0) };
  var off = pg.i * ORD_MAX_ITEMS;
  try {                                                     // header + labels (rows 1–19): small template fonts × 1.25 for a clearer print
    var hr = sh.getRange(1, 1, 19, ORD_PRINT_COLS), fz = hr.getFontSizes();
    hr.setFontSizes(fz.map(function (r) { return r.map(function (z) { z = Number(z) || 10; return z <= 12 ? Math.round(z * 1.25) : z; }); }));
  } catch (e) { console.warn('header fonts', e); }
  var yy = ordYY_(o.issueDate), sp = String(o.specNo || String(o.spec || '').split('-').pop() || '').replace(/\D/g, '').slice(-4);
  ordSet_(sh, 'O4', 'RQN' + yy + '-', { h: 'center' });
  try {                                                     // "Page 1/N" when the helper's drawing pages follow (Order Project)
    var pc = sh.getRange(1, 1, 8, ORD_PRINT_COLS).createTextFinder('Page\\s*1\\s*/\\s*\\d+').useRegularExpression(true).findNext();
    if (pc) pc.setValue('Page ' + (pg.i + 1) + '/' + pg.N);
  } catch (e) { console.warn('Page 1/N', e); }
  ordSet_(sh, 'Q4', o.rqnNo != null ? o.rqnNo : String(o.rqn || '').split('-').slice(1).join('-'), { h: 'center' });
  // O5 … X5 = 10 boxes: D S 1 C y y - n n n · a 4-digit number puts the year in one box: D S 1 C yy - n n n n
  (sp.length === 4 ? ['D', 'S', '1', 'C', yy, '-', sp.charAt(0), sp.charAt(1), sp.charAt(2), sp.charAt(3)] : ['D', 'S', '1', 'C', yy.charAt(0), yy.charAt(1), '-', sp.charAt(0), sp.charAt(1), sp.charAt(2)]).forEach(function (ch, i) {
    ordSet_(sh, String.fromCharCode(79 + i) + '5', ch, { h: 'center' });
  });
  if (sp.length === 4) try { sh.getRange('T5:X5').setBorder(true, true, true, true, true, null); } catch (e) {}
  var sl = String(o.sectLine || '');                         // Sect&Line No. of  C [M8][N8][O8][P8]
  ['M8', 'N8', 'O8', 'P8'].forEach(function (a, i) { ordSet_(sh, a, (sl.charAt(i) || '').trim(), { h: 'center' }); });
  ordSet_(sh, 'F6', 'Name.   ' + (ordIsProj_(o) ? o.name || '' : (((o.items || [])[0] || {}).material || '')));   // Stock: MATERIAL ของรายการที่ 1 · Project: กรอกเอง
  try {                                                     // Trans. Production No.: STOCK (template text) or the project
    var tp = sh.getRange(1, 1, 10, ORD_PRINT_COLS).createTextFinder('Trans. Production No').findNext();
    if (tp) tp.setValue('Trans. Production No.   ' + (ordIsProj_(o) ? o.prodNo : 'STOCK'));
  } catch (e) { console.warn('Trans. Production No.', e); }
  ordSet_(sh, 'U10', o.issueDate, { h: 'center' });
  ordSet_(sh, 'U11', o.des, { h: 'center' }); ordSet_(sh, 'U12', o.chk, { h: 'center' }); ordSet_(sh, 'U13', o.app, { h: 'center' });
  for (var k = 0; k < ORD_MAX_REVS; k++) {
    var rv = (o.revs || [])[k] || {}, r = 11 + k;
    ordSet_(sh, 'F' + r, rv.rev || '', { h: 'center' }); ordSet_(sh, 'I' + r, rv.date || '', { h: 'center' }); ordSet_(sh, 'L' + r, rv.person || '', { h: 'center' });
  }
  if ((o.revs || []).length) ordSet_(sh, 'X7', o.revs[o.revs.length - 1].rev, { h: 'center' });
  ordSet_(sh, 'K15', ': ' + (o.manufacturer || '-') + ' / ' + (o.supplier || '-'));
  ordSet_(sh, 'K16', ': ' + (o.delivery || ''));
  ordSet_(sh, 'K17', ':  ' + (o.place || ORD_PLACE_DEFAULT));
  ordSet_(sh, 'K18', ':  ' + (o.remark || ''));
  // item table: only as many rows as there are items; larger text; a row grows (instead of the text shrinking) when it is long
  var items = (o.items || []).slice(off, off + ORD_MAX_ITEMS), n = 0;
  items.forEach(function (it, i) { if (it && (it.code || it.material || it.spec || it.type)) n = i + 1; });
  n = Math.max(1, Math.min(ORD_MAX_ITEMS, n));
  var COLS = [['B', 'B', 'no'], ['C', 'E', 'code'], ['F', 'J', 'material'], ['K', 'N', 'type'], ['O', 'R', 'spec'], ['S', 'U', 'qty'], ['V', 'X', 'manufac']];
  var colW = {}; COLS.forEach(function (c) { var w = 0; for (var x = c[0].charCodeAt(0); x <= c[1].charCodeAt(0); x++) w += sh.getColumnWidth(x - 64); colW[c[2]] = w; });
  for (var i = 0; i < ORD_MAX_ITEMS; i++) {
    var it = items[i], row = ORD_ITEM_ROW0 + i * 2;
    if (!it) { COLS.forEach(function (c) { ordSet_(sh, c[0] + row, ''); }); continue; }
    var qty = it.qty ? it.qty + (it.unit ? ' ' + it.unit : '') : '';
    var val = { no: String(off + i + 1), code: it.code, material: it.material, type: it.type, spec: it.spec, qty: qty, manufac: it.manufac };
    var fs = { no: 16, code: ordFit_(it.code, 16, [[14, 12], [10, 14]]), material: ordFit_(it.material, 16, [[160, 11], [110, 12], [70, 13], [36, 14]]),
      type: ordFit_(it.type, 15, [[160, 10], [100, 11], [60, 12], [30, 13]]), spec: ordFit_(it.spec, 15, [[200, 10], [130, 11], [80, 12], [40, 13]]),
      qty: ordFit_(qty, 16, [[14, 13]]), manufac: ordFit_(it.manufac, 14, [[40, 10], [26, 11], [16, 12]]) };
    var need = 0;
    COLS.forEach(function (c) {
      var k = c[2], v = val[k] == null ? '' : String(val[k]);
      ordSet_(sh, c[0] + row, v, { h: 'center', v: 'middle', wrap: true, size: fs[k] });
      var px = fs[k] * 1.333, perLine = Math.max(1, Math.floor((colW[k] - 10) / (px * 0.56)));
      var lines = v.split(/\n/).reduce(function (t, part) { return t + Math.max(1, Math.ceil(part.length / perLine)); }, 0);
      need = Math.max(need, Math.ceil(lines * px * 1.3 + 12));
    });
    try { var cur = sh.getRowHeight(row) + sh.getRowHeight(row + 1); if (need > cur) { sh.setRowHeight(row, Math.ceil(need / 2)); sh.setRowHeight(row + 1, Math.ceil(need / 2)); } } catch (e) {}
  }
  if (n < ORD_MAX_ITEMS) try { sh.hideRows(ORD_ITEM_ROW0 + n * 2, (ORD_MAX_ITEMS - n) * 2); } catch (e) { console.warn('hideRows', e); }
  var hasImg = !pg.i && (o.images || []).length > 0;
  if (!hasImg) { try { sh.getRange('D38:X40').breakApart(); sh.getRange('D38:W' + ORD_IMG_ROW1).merge(); } catch (e) {} }
  var note = pg.i ? '(ต่อจากหน้า ' + pg.i + ' — รายการที่ ' + (off + 1) + ' เป็นต้นไป)' : o.note || '';
  ordSet_(sh, 'D38', note, { h: 'left', v: 'top', wrap: true, size: ordFit_(note, 12, [[260, 9], [160, 10]]) });
  if (hasImg) ordImages_(sh, o.images);
  try {                                                     // keep the frames closed whatever the merges did
    sh.getRange('B20:X' + (ORD_IMG_ROW1 + 1)).setBorder(null, true, true, true, null, null);
    sh.getRange('A1:Y' + ORD_PRINT_ROWS).setBorder(true, true, true, true, null, null);
  } catch (e) { errLog_(e, 'OrderService:708'); }
}
// place pictures in a grid inside B41:X65, keeping aspect ratio
function ordImages_(sh, imgs) {
  var c0 = 2, c1 = 24, r0 = ORD_IMG_ROW0, r1 = ORD_IMG_ROW1, cw = [], rh = [], W = 0, H = 0, pad = 8;
  for (var c = c0; c <= c1; c++) { cw.push(sh.getColumnWidth(c)); W += cw[cw.length - 1]; }
  for (var r = r0; r <= r1; r++) { rh.push(sh.getRowHeight(r)); H += rh[rh.length - 1]; }
  var n = imgs.length, cols = n <= 1 ? 1 : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols);
  var cellW = (W - pad * (cols + 1)) / cols, cellH = (H - pad * (rows + 1)) / rows;
  var at = function (arr, px) { var i = 0; while (i < arr.length - 1 && px >= arr[i]) { px -= arr[i]; i++; } return [i, Math.max(0, Math.floor(px))]; };
  imgs.forEach(function (f, i) {
    try {
      var m = /\/d\/([\w-]+)/.exec(f.url || ''); if (!m) return;
      var blob = DriveApp.getFileById(m[1]).getBlob();
      var iw = f.w || 4, ih = f.h || 3, sc = Math.min(cellW / iw, cellH / ih), w = Math.floor(iw * sc), h = Math.floor(ih * sc);
      var gx = i % cols, gy = Math.floor(i / cols);
      var x = pad + gx * (cellW + pad) + (cellW - w) / 2, y = pad + gy * (cellH + pad) + (cellH - h) / 2;
      var ax = at(cw, x), ay = at(rh, y);
      var img = sh.insertImage(blob, c0 + ax[0], r0 + ay[0], ax[1], ay[1]);
      img.setWidth(w).setHeight(h);
    } catch (e) { console.warn('image ' + i + ': ' + e); }
  });
}
function ordFetchExport_(ssId, gid, fmt) {
  var base = 'https://docs.google.com/spreadsheets/d/' + ssId + '/export?';
  var q = fmt === 'pdf'
    ? 'format=pdf' + (gid == null ? '' : '&gid=' + gid) + '&size=A4&portrait=true&scale=4&gridlines=false&printtitle=false&sheetnames=false&pagenum=UNDEFINED' +
      '&fzr=false&horizontal_alignment=CENTER&vertical_alignment=TOP&top_margin=0.35&bottom_margin=0.35&left_margin=0.35&right_margin=0.35' +
      (gid == null ? '' : '&r1=0&c1=0&r2=' + ORD_PRINT_ROWS + '&c2=' + ORD_PRINT_COLS)
    : 'format=xlsx';
  var opt = { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  for (var t = 0; t < 3; t++) {
    var res = UrlFetchApp.fetch(base + q, opt);
    if (res.getResponseCode() === 200) return res.getBlob();
    if (res.getResponseCode() !== 429 && res.getResponseCode() < 500) throw new Error('ส่งออกไฟล์ไม่สำเร็จ (' + res.getResponseCode() + ')');
    Utilities.sleep(1500 * (t + 1));
  }
  throw new Error('Google ปฏิเสธการส่งออกชั่วคราว (ส่งออกถี่เกินไป) กรุณาลองใหม่ในอีกสักครู่');
}
// public: fmt = 'pdf' | 'xlsx' | 'both' → files saved in Drive (FormOrder folder) + base64 for direct download
function exportOrder(id, fmt) { apiOnly_();
  var o = ordFind_(id); if (!o) throw new Error('ไม่พบใบสั่ง ' + id + ' — กรุณาบันทึกก่อน');
  fmt = { pdf: 'pdf', xlsx: 'xlsx' }[fmt] || 'both';
  var folder = ordFolder_(), base = ((/\d$/.test(o.spec) ? o.spec : o.id) + (/\d$/.test(o.rqn) ? '_' + o.rqn : '') + (o.revs.length ? '_Rev' + o.revs[o.revs.length - 1].rev : '')).replace(/[\\\/:*?"<>|]+/g, '_');
  var copy = DriveApp.getFileById(ordTplId_()).makeCopy('_tmp_' + base, folder), files = [];
  try {
    var ss = SpreadsheetApp.openById(copy.getId()), sh = ss.getSheetByName('Order') || ss.getSheets()[0];
    ss.getSheets().forEach(function (x) { if (x.getSheetId() !== sh.getSheetId()) ss.deleteSheet(x); });
    sh.setName('Order');
    // more than 8 items → one copy of the form sheet per extra page; the whole workbook is then exported as one PDF / one xlsx
    var F = ordFormPages_(o), N = F + (o.kit && o.kit.pages || 0), pages = [sh];
    for (var k = 1; k < F; k++) { var c = sh.copyTo(ss); c.setName('Order (' + (k + 1) + ')'); ss.setActiveSheet(c); ss.moveActiveSheet(k + 1); pages.push(c); }
    pages.forEach(function (p, i) { ordFill_(p, o, { i: i, F: F, N: N }); });
    if (F > 1) pages.forEach(function (p) {                  // workbook export has no print range: keep only the print area on every page
      try { if (p.getMaxRows() > ORD_PRINT_ROWS) p.deleteRows(ORD_PRINT_ROWS + 1, p.getMaxRows() - ORD_PRINT_ROWS); } catch (e) { try { p.hideRows(ORD_PRINT_ROWS + 1, p.getMaxRows() - ORD_PRINT_ROWS); } catch (e2) {} }
      try { if (p.getMaxColumns() > ORD_PRINT_COLS) p.deleteColumns(ORD_PRINT_COLS + 1, p.getMaxColumns() - ORD_PRINT_COLS); } catch (e) { try { p.hideColumns(ORD_PRINT_COLS + 1, p.getMaxColumns() - ORD_PRINT_COLS); } catch (e2) {} }
    });
    SpreadsheetApp.flush();
    (fmt === 'both' ? ['pdf', 'xlsx'] : [fmt]).forEach(function (f) {
      var blob = ordFetchExport_(ss.getId(), F > 1 ? null : sh.getSheetId(), f).setName(base + (f === 'pdf' ? '.pdf' : '.xlsx'));
      var file = folder.createFile(blob);
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
      var b = blob.getBytes();
      files.push({ fmt: f, name: blob.getName(), mime: blob.getContentType(), url: file.getUrl(), b64: b.length < 9 * 1024 * 1024 ? Utilities.base64Encode(b) : '' });
    });
  } finally { try { copy.setTrashed(true); } catch (e) {} }
  withLock_(function () {
    var cur = ordFind_(id); if (!cur) return;
    files.forEach(function (f) { cur[f.fmt] = f.url; });
    cur.status = 'Exported'; cur.updated = nowStr_();
    writeText_(ordSheet_(), cur.row, 1, ordObjToRow_(cur)); ordMemoPut_(cur); dataBump_('ORD_VER');
  });
  audit_([['User', 'ส่งออกใบสั่ง (' + fmt.toUpperCase() + ')', id, o.spec]]);
  return { files: files, orders: ordPubRecent_() };
}

// public: a PDF the system exported earlier (FormOrder or FormOrder/BOM_Export only) → base64 for the in-app preview
// Order Project: the browser appends the helper's drawing pages to the exported form and sends the whole PDF back.
// It replaces the order's PDF in the FormOrder folder (the form-only copy made a moment ago goes to the trash).
function saveOrderKitPdf(id, b64, name) { apiOnly_();
  var o = ordFind_(String(id || '')); if (!o) throw new Error('ไม่พบใบสั่ง ' + id);
  if (!o.kit) throw new Error('ใบสั่งนี้ไม่มีหน้าแบบจากตัวช่วย');
  var bytes = Utilities.base64Decode(String(b64 || ''));
  if (bytes.length < 100 || bytes.length > 20 * 1024 * 1024) throw new Error('ไฟล์ PDF ไม่ถูกต้อง');
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') throw new Error('ไฟล์ PDF ไม่ถูกต้อง');
  var nm = String(name || (o.spec || o.id) + '.pdf').replace(/[\\\/:*?"<>|]+/g, '_').substring(0, 120); if (!/\.pdf$/i.test(nm)) nm += '.pdf';
  var folder = ordFolder_(), file = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', nm));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  var url = file.getUrl();
  withLock_(function () {
    var cur = ordFind_(o.id); if (!cur) return;
    var old = /\/d\/([\w-]+)/.exec(cur.pdf || '');
    if (old && old[1] !== file.getId()) try { var of = DriveApp.getFileById(old[1]); if (of.getParents().hasNext() && of.getParents().next().getId() === folder.getId()) of.setTrashed(true); } catch (e) {}
    cur.pdf = url; cur.updated = nowStr_();
    writeText_(ordSheet_(), cur.row, 1, ordObjToRow_(cur)); ordMemoPut_(cur); dataBump_('ORD_VER');
  });
  return { fmt: 'pdf', name: nm, mime: 'application/pdf', url: url };
}
function getExportPdf(url) { apiOnly_();
  var m = /\/d\/([\w-]+)/.exec(String(url || '')) || /[?&]id=([\w-]+)/.exec(String(url || ''));
  if (!m) throw new Error('ลิงก์ไฟล์ไม่ถูกต้อง');
  var f = DriveApp.getFileById(m[1]), ok = [schedProp_('ORDER_FOLDER_ID'), schedProp_('BOM_EXP_FOLDER_ID')].filter(String), mine = false;
  for (var it = f.getParents(); it.hasNext() && !mine;) mine = ok.indexOf(it.next().getId()) >= 0;
  if (!mine) throw new Error('เปิดตัวอย่างได้เฉพาะไฟล์ที่ระบบ Export ไว้');
  if (f.getMimeType() !== MimeType.PDF) throw new Error('ไฟล์นี้ไม่ใช่ PDF');
  var out = { fmt: 'pdf', name: f.getName(), mime: 'application/pdf', url: f.getUrl(), b64: '' };
  if (f.getSize() < 9 * 1024 * 1024) out.b64 = Utilities.base64Encode(f.getBlob().getBytes());
  return out;
}

// Run ONCE from the editor (▶ Run) to authorize Drive/export and create the template sheet.
function testOrderSetup() { trustEntry_();
  var id = ordTplId_();
  Logger.log('✓ แม่แบบ: https://docs.google.com/spreadsheets/d/' + id + '/edit');
  var d = getOrderDb();
  Logger.log('✓ ' + d.sheetName + ' (' + d.book + '): ' + d.rows.length + ' แถว · คอลัมน์ ' + d.header.join(', ') + ' · map ' + JSON.stringify(d.map));
  Logger.log('✓ เลขถัดไป: ' + JSON.stringify(ordNext_()));
}
