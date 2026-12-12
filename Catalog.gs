/* ══ DEVICE CATALOG (Admin) — Content Control library + Catalog per BOM project ══
   Sheet ContentControl (main spreadsheet): one row per device type → Description / Type / Manufacturer / Country (+ aliases, PDF in Drive).
   Basic data is imported once from a Google Sheet (or pasted rows); each type's PDF is uploaded later from the page.
   Catalog of a BOM project: the BOM TYPEs are matched to the library, then
     📁 a Drive folder (00 Content.pdf + "NN Description_Type_Maker.pdf") · 🗜 the same as one ZIP in Drive · 📄 one merged PDF (made in the browser) */
var CAT_SHEET = 'ContentControl';
var CAT_HEAD = ['ID', 'DESCRIPTION', 'TYPE', 'MANUF', 'COUNTRY', 'ALIAS', 'CATEGORY', 'FILE_ID', 'FILE_NAME', 'FILE_KB', 'FILE_DATE', 'ACTIVE', 'REMARK', 'UPDATED', 'BY', 'CODES'];
var CAT_LOG = 'CatalogLog', CAT_LOG_HEAD = ['TIME', 'WHO', 'PROJECT', 'MODE', 'ITEMS', 'FILES', 'URL'];
var CAT_TXT = /^[\x20-\x7E]*$/;                 // drawn in the Content PDF with the standard Helvetica font → English only
var CAT_MAXB = 20 * 1024 * 1024;                // one uploaded PDF (sent by the browser as base64)

function catKey_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function catClean_(s, n) { return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().substring(0, n || 120); }
function catTxt_(s, n, what) { s = catClean_(s, n); if (!CAT_TXT.test(s)) throw new Error(what + ': ใช้ได้เฉพาะภาษาอังกฤษ / ตัวเลข (' + s + ')'); return s; }
function catSheet_() {
  var s = sheet_(CAT_SHEET, CAT_HEAD);
  if (s.getLastRow() === 0) s.appendRow(CAT_HEAD);
  else { try { var h = s.getRange(1, 1, 1, CAT_HEAD.length).getDisplayValues()[0]; if (h.join('|') !== CAT_HEAD.join('|')) s.getRange(1, 1, 1, CAT_HEAD.length).setValues([CAT_HEAD]); } catch (e) {} }   // a column added later gets its title
  return s;
}
// all rows → [{row, id, desc, type, manuf, country, alias, cat, fileId, fileName, kb, fileDate, active, remark, updated, by}]
function catRows_() {
  var s = catSheet_(), n = s.getLastRow() - 1; if (n < 1) return [];
  return s.getRange(2, 1, n, CAT_HEAD.length).getDisplayValues().map(function (r, i) {
    return { row: i + 2, id: r[0], desc: r[1], type: r[2], manuf: r[3], country: r[4], alias: r[5], cat: r[6], fileId: r[7], fileName: r[8], kb: Number(r[9]) || 0,
      fileDate: r[10], active: String(r[11]).toUpperCase() !== 'FALSE', remark: r[12], updated: r[13], by: r[14], codes: r[15] || '' };
  }).filter(function (x) { return x.id && x.type; });
}
function catPub_(x) { var o = {}; ['id', 'desc', 'type', 'manuf', 'country', 'alias', 'cat', 'fileId', 'fileName', 'kb', 'fileDate', 'active', 'remark', 'updated', 'by'].forEach(function (k) { o[k] = x[k]; }); o.codes = String(x.codes || ''); o.nCodes = x.codes ? String(x.codes).split(',').filter(Boolean).length : 0; return o; }
function catLine_(x) { return [x.id, x.desc, x.type, x.manuf, x.country, x.alias || '', x.cat || '', x.fileId || '', x.fileName || '', x.kb ? String(x.kb) : '', x.fileDate || '', x.active === false ? 'FALSE' : 'TRUE', x.remark || '', x.updated || '', x.by || '', x.codes || '']; }
function catWrite_(s, row, x) { var rg = s.getRange(row, 1, 1, CAT_HEAD.length); try { rg.setNumberFormat('@'); } catch (e) {} rg.setValues([catLine_(x)]); }
function catNewId_(rows) { var m = 0; rows.forEach(function (x) { var k = /^C(\d+)$/.exec(x.id); if (k) m = Math.max(m, +k[1]); }); return 'C' + ('0000' + (m + 1)).slice(-4); }
function catSame_(a, b) { return catKey_(a.type) === catKey_(b.type) && catKey_(a.manuf) === catKey_(b.manuf); }
function catWho_() { try { return (typeof __admName !== 'undefined' && __admName) || (__user && __user.n) || 'Admin'; } catch (e) { return 'Admin'; } }
function catRoot_() {
  var id = schedProp_('CAT_FOLDER_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var f2 = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID).createFolder('DeviceCatalog');
  schedProp_('CAT_FOLDER_ID', f2.getId());
  return f2;
}
function catSub_(name) { var r = catRoot_(), it = r.getFoldersByName(name); return it.hasNext() ? it.next() : r.createFolder(name); }
function catFileName_(s) { return String(s || '').replace(/[\\\/:*?"<>|\r\n\t]+/g, '_').replace(/\s{2,}/g, ' ').trim().substring(0, 150); }

// ── library ──
function catInit(token) { apiOnly_();
  requireAdmin_(token);
  var rows = catRows_(), projects = [];
  try { projects = bomProjects_().map(function (p) { return { project: p.project, title: p.title, rev: p.rev, items: p.items, status: p.status }; }); } catch (e) { errLog_(e, 'catInit bom'); }
  var url = ''; try { var id = schedProp_('CAT_FOLDER_ID'); if (id) url = 'https://drive.google.com/drive/folders/' + id; } catch (e) {}
  return { rows: rows.map(catPub_), projects: projects, folder: url, src: schedProp_('CAT_SRC_URL') || '', log: catLogRows_('').slice(0, 20) };
}
// one row: add (no id) or edit; fileFrom = id of another row whose PDF this type shares
function catSave(token, o) { apiOnly_();
  requireAdmin_(token);
  o = o || {};
  return withLock_(function () {
    var s = catSheet_(), rows = catRows_(), x = o.id ? rows.filter(function (r) { return r.id === o.id; })[0] : null;
    if (o.id && !x) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว) — รีเฟรชหน้า');
    var v = { desc: catTxt_(o.desc, 80, 'Description'), type: catTxt_(o.type, 60, 'Type'), manuf: catTxt_(o.manuf, 60, 'Manufacturer'), country: catTxt_(o.country, 40, 'Country'),
      alias: catTxt_(o.alias, 300, 'ชื่อ Type อื่น'), cat: catClean_(o.cat, 40), remark: catClean_(o.remark, 200), active: o.active !== false };
    if (!v.desc || !v.type) throw new Error('ต้องกรอก Description และ Type');
    var dup = rows.filter(function (r) { return r !== x && catSame_(r, v); })[0];
    if (dup) throw new Error('มี Type ' + v.type + (v.manuf ? ' (' + v.manuf + ')' : '') + ' อยู่แล้ว');
    var y = x || { id: catNewId_(rows) };
    Object.keys(v).forEach(function (k) { y[k] = v[k]; });
    var moved = [];
    if (o.codes !== undefined) {                                     // CODEs typed by hand: a CODE belongs to one device → taken from any other row
      var cs = [], bad = [];
      String(o.codes || '').split(/[,;\s]+/).forEach(function (c) { c = ordCodeKey_(c); if (!c) return; if (!/^[A-Z0-9._\/-]{2,30}$/.test(c)) bad.push(c); else if (cs.indexOf(c) < 0) cs.push(c); });
      if (bad.length) throw new Error('CODE ไม่ถูกต้อง: ' + bad.slice(0, 5).join(', '));
      if (cs.length > 300) throw new Error('CODE ได้ไม่เกิน 300 ตัว');
      rows.forEach(function (r) {
        if (r === x) return;
        var had = String(r.codes || '').split(',').map(function (c) { return c.trim(); }).filter(Boolean), keep = had.filter(function (c) { return cs.indexOf(c) < 0; });
        if (keep.length !== had.length) { had.filter(function (c) { return cs.indexOf(c) >= 0; }).forEach(function (c) { moved.push(c + ' (จาก ' + r.type + ')'); }); r.codes = keep.join(','); catWrite_(s, r.row, r); }
      });
      y.codes = cs.join(',');
    }
    if (o.fileFrom) {
      var src = rows.filter(function (r) { return r.id === o.fileFrom; })[0];
      if (!src || !src.fileId) throw new Error('รายการต้นทางยังไม่มีไฟล์ PDF');
      y.fileId = src.fileId; y.fileName = src.fileName; y.kb = src.kb; y.fileDate = src.fileDate;
    } else if (o.dropFile) { y.fileId = ''; y.fileName = ''; y.kb = 0; y.fileDate = ''; }
    y.updated = nowStr_(); y.by = catWho_();
    catWrite_(s, x ? x.row : s.getLastRow() + 1, y);
    audit_([['Admin', x ? 'แก้ Content Control' : 'เพิ่ม Content Control', y.type, y.desc + (y.manuf ? ' · ' + y.manuf : '') + (moved.length ? ' · ย้าย CODE ' + moved.join(', ') : '')]]);
    return catRows_().map(catPub_);
  });
}
function catDelete(token, id) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    var rows = catRows_(), x = rows.filter(function (r) { return r.id === id; })[0];
    if (!x) throw new Error('ไม่พบรายการนี้');
    catSheet_().deleteRow(x.row);
    audit_([['Admin', 'ลบ Content Control', x.type, x.desc]]);
    return catRows_().map(catPub_);
  });
}
// read a source table: a Google Sheet URL / id, or rows pasted from a spreadsheet (tab separated) → [{desc,type,manuf,country}]
function catSrcRows_(src) {
  var V;
  if (src.text) V = String(src.text).split(/\r?\n/).map(function (l) { return l.split('\t'); });
  else {
    var m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(String(src.url || '')) || /^([A-Za-z0-9_-]{20,})$/.exec(String(src.url || '').trim());
    if (!m) throw new Error('ลิงก์ Google Sheet ไม่ถูกต้อง');
    var book; try { book = SpreadsheetApp.openById(m[1]); } catch (e) { throw new Error('เปิด Google Sheet ไม่ได้ — แชร์ชีตให้บัญชีที่ deploy ระบบ (Viewer) ก่อน หรือ Copy ตารางมาวางแทน'); }
    var g = /[#&?]gid=(\d+)/.exec(String(src.url || '')), sh = null;
    if (g) book.getSheets().forEach(function (x) { if (String(x.getSheetId()) === g[1]) sh = x; });
    sh = sh || book.getSheets()[0];
    V = sh.getDataRange().getDisplayValues();
  }
  var hi = -1, col = {};
  for (var i = 0; i < Math.min(V.length, 10) && hi < 0; i++) {
    var h = V[i].map(function (c) { return String(c || '').toUpperCase().replace(/[^A-Z]/g, ''); });
    var f = function (names) { for (var k = 0; k < names.length; k++) { var j = h.indexOf(names[k]); if (j >= 0) return j; } return -1; };
    var t = f(['TYPE', 'MODEL']);
    if (t >= 0) { hi = i; col = { desc: f(['DESCRIPTION', 'DESC', 'NAME', 'ITEM']), type: t, manuf: f(['MANUF', 'MANUFACTURER', 'MANUFACTURERSNAME', 'MAKER', 'BRAND']), country: f(['COUNTRY', 'ORIGIN']) }; }
  }
  if (hi < 0) throw new Error('ไม่พบหัวคอลัมน์ TYPE ในตาราง (ต้องมี Description · TYPE · MANUF · COUNTRY)');
  var at = function (r, j) { var c = j >= 0 ? String(r[j] == null ? '' : r[j]) : ''; c = catClean_(c, 120); return /^[-–—.]$/.test(c) ? '' : c; };
  return V.slice(hi + 1).map(function (r) { return { desc: at(r, col.desc), type: at(r, col.type), manuf: at(r, col.manuf), country: at(r, col.country) }; }).filter(function (x) { return x.type; });
}
// import the basic data (description / type / maker / country — no files); rows already in the library are kept as they are
function catImport(token, src) { apiOnly_();
  requireAdmin_(token);
  src = src || {};
  var list = catSrcRows_(src);
  if (!list.length) throw new Error('ไม่พบรายการในตาราง');
  return withLock_(function () {
    var s = catSheet_(), rows = catRows_(), add = [], skip = 0, dup = 0, bad = [], seen = {}, now = nowStr_(), who = catWho_();
    list.forEach(function (x) {
      var k = catKey_(x.type) + '|' + catKey_(x.manuf);
      if (seen[k]) { dup++; return; } seen[k] = 1;
      if (!CAT_TXT.test(x.desc + x.type + x.manuf + x.country)) { bad.push(x.type); return; }
      if (rows.some(function (r) { return catSame_(r, x); })) { skip++; return; }
      var y = { id: '', desc: x.desc.substring(0, 80), type: x.type.substring(0, 60), manuf: x.manuf.substring(0, 60), country: x.country.substring(0, 40), active: true, updated: now, by: who };
      y.id = catNewId_(rows.concat(add)); add.push(y);
    });
    if (add.length) {
      if (add.length > 2000) throw new Error('นำเข้าได้ครั้งละไม่เกิน 2,000 รายการ');
      var r0 = s.getLastRow() + 1, rg = s.getRange(r0, 1, add.length, CAT_HEAD.length);
      try { rg.setNumberFormat('@'); } catch (e) {}
      rg.setValues(add.map(catLine_));
    }
    if (src.url) schedProp_('CAT_SRC_URL', String(src.url).substring(0, 500));
    audit_([['Admin', 'นำเข้า Content Control', '', 'เพิ่ม ' + add.length + ' · มีอยู่แล้ว ' + skip + ' · ซ้ำในตาราง ' + dup + (bad.length ? ' · ภาษาไทย ' + bad.length : '')]]);
    return { added: add.length, skipped: skip, dup: dup, bad: bad.slice(0, 20), rows: catRows_().map(catPub_) };
  });
}
// PDF of one type → Drive folder DeviceCatalog/Library; the old file is trashed when no other row still uses it
function catUpload(token, o) { apiOnly_();
  requireAdmin_(token);
  o = o || {};
  var name = catFileName_(o.name || 'catalog.pdf'), bytes = Utilities.base64Decode(String(o.b64 || ''));
  if (!bytes.length || bytes.length > CAT_MAXB) throw new Error(name + ': ไฟล์ว่างหรือใหญ่เกิน 20 MB');
  if (String.fromCharCode.apply(null, bytes.slice(0, 5).map(function (b) { return b & 255; })) !== '%PDF-') throw new Error(name + ': ไม่ใช่ไฟล์ PDF');
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  return withLock_(function () {
    var s = catSheet_(), rows = catRows_(), x = rows.filter(function (r) { return r.id === o.id; })[0];
    if (!x) throw new Error('ไม่พบรายการนี้ — รีเฟรชหน้า');
    var f = catSub_('Library').createFile(Utilities.newBlob(bytes, 'application/pdf', name)), old = x.fileId;
    x.fileId = f.getId(); x.fileName = name; x.kb = Math.max(1, Math.round(bytes.length / 1024)); x.fileDate = nowStr_().substring(0, 10);
    x.updated = nowStr_(); x.by = catWho_();
    catWrite_(s, x.row, x);
    var also = [];
    (o.same || []).forEach(function (id) { var y = rows.filter(function (r) { return r.id === id && r !== x; })[0]; if (y) { y.fileId = x.fileId; y.fileName = name; y.kb = x.kb; y.fileDate = x.fileDate; y.updated = x.updated; y.by = x.by; catWrite_(s, y.row, y); also.push(y.type); } });
    if (old && old !== x.fileId && !catRows_().some(function (r) { return r.fileId === old; })) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) {} }
    audit_([['Admin', 'แนบ PDF Content Control', x.type, name + ' · ' + x.kb + ' KB' + (also.length ? ' · ใช้กับ ' + also.join(', ') : '')]]);
    return catRows_().map(catPub_);
  });
}
function catFileOk_(id, rows) {
  id = String(id || ''); if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) throw new Error('ไฟล์ไม่ถูกต้อง');
  if (!(rows || catRows_()).some(function (r) { return r.fileId === id; })) throw new Error('ไฟล์นี้ไม่ได้อยู่ใน Content Control');
  var f; try { f = DriveApp.getFileById(id); } catch (e) { throw new Error('ไม่พบไฟล์ใน Drive (อาจถูกลบไปแล้ว) — แนบใหม่'); }
  if (f.isTrashed()) throw new Error('ไฟล์ ' + f.getName() + ' อยู่ในถังขยะของ Drive — แนบใหม่');
  return f;
}
// one stored PDF as base64 (merged into one PDF in the browser)
function catFile(token, id) { apiOnly_();
  requireAdmin_(token);
  var f = catFileOk_(id);
  if (f.getSize() > CAT_MAXB) throw new Error(f.getName() + ': ใหญ่เกิน 20 MB — ใช้แบบโฟลเดอร์แทน');
  return { id: f.getId(), name: f.getName(), b64: Utilities.base64Encode(f.getBlob().getBytes()) };
}

// ── matching a BOM to the library ──
// order: 1) the CODE was matched before (remembered at export, column CODES) 2) same Type 3) an alias 4) the longest library Type
// the BOM Type starts with (PKZM0-1.6 → PKZM0) 5) a library Type found inside the item text (BOM material / type / rated / maker +
// the Item stock description, e.g. "MINIATURE CIRCUIT BREAKERPLS6-C40/4 … EATON" → PLS6) — short types (≤3 letters) never match from text
function catIdx_(rows) {
  var code = {}, keys = [];
  rows.forEach(function (r) {
    if (!r.active) return;
    String(r.codes || '').split(',').forEach(function (c) { c = String(c).trim().toUpperCase(); if (c) code[c] = r; });
    var mk = catKey_(r.manuf);
    String(r.alias || '').split(/[,;\/]+/).forEach(function (a) { a = String(a).trim().toUpperCase().replace(/\s+/g, ''); if (/\d{4,}/.test(a) && !code[a]) code['~' + a] = r; });
    [[catKey_(r.type), 3]].concat(String(r.alias || '').split(/[,;\/]+/).map(function (a) { return [catKey_(a), 2]; })).forEach(function (p) { if (p[0]) keys.push({ k: p[0], w: p[1], r: r, mk: mk }); });
  });
  keys.sort(function (a, b) { return b.k.length - a.k.length; });
  return { code: code, keys: keys };
}
function catMatch_(rows, type, maker, text, code) {
  var I = rows.code ? rows : catIdx_(rows), k = catKey_(type), mk = catKey_(maker), tx = catKey_(text);
  var mkOk = function (a) { return !mk || !a || a.indexOf(mk) >= 0 || mk.indexOf(a) >= 0; };
  var ck = String(code || '').trim().toUpperCase(), c = ck && (I.code[ck] || I.code['~' + ck]); if (c) return { id: c.id, how: 'code', maker: true };
  var best = null, score = -1;
  I.keys.forEach(function (p) {
    var how = '';
    if (k && p.k === k) how = p.w === 3 ? 'exact' : 'alias';
    else if (k && p.k.length >= 2 && k.indexOf(p.k) === 0) how = 'prefix';
    else if (tx && p.k.length >= 4 && tx.indexOf(p.k) >= 0 && (!p.mk || tx.indexOf(p.mk) >= 0 || p.k.length >= 6)) how = 'text';
    if (!how) return;
    var okM = how === 'text' ? (!p.mk || tx.indexOf(p.mk) >= 0) : mkOk(p.mk);
    var sc = ({ exact: 4e6, alias: 3e6, prefix: 2e6, text: 1e6 })[how] + p.k.length * 10 + (okM ? 5e6 : 0) + (p.r.fileId ? 1 : 0);
    if (sc > score) { score = sc; best = { id: p.r.id, how: how, maker: okM }; }
  });
  return best;
}
// the model written after "Type" in an item name ("Transmitter Type: PT95 DC.110V" → PT95) — used as the Type when the BOM has none
// (CODE Project lines never have one); it must hold a digit so words like "Type: Standard" are skipped
function catTypeIn_(s) {
  var m = /(?:^|[^A-Z])TYPE\s*[:：.=]?\s*([A-Z0-9][A-Z0-9.\-\/+]*)/i.exec(String(s || ''));
  return m && /\d/.test(m[1]) ? m[1].replace(/[.\-\/+]+$/, '').toUpperCase() : '';
}
// one pass over Item stock: the name of each BOM CODE + the project's own CODEs ("CODE Project", ordered for this job only:
// not 8 digits, carrying the project number + unit letter C, e.g. PP1024D01 → …PP1024C… — the same rule as the By Project form)
function catStockScan_(want, pre) {
  var desc = {}, proj = {};
  try {
    bomStockRows_().forEach(function (pr) {
      var tb = pr.indexOf('\t'); if (tb < 0) return;
      var k = ordCodeKey_(pr.substring(0, tb)); if (!k) return;
      var f = pr.split('\t'), d = String(f[1] || '').trim();
      if (want[k] && !desc[k]) desc[k] = d;
      if (pre && pre.length >= 4 && k.indexOf(pre) >= 0 && !/^\d{8}$/.test(k)) {
        var o = proj[k] || (proj[k] = { code: k, desc: d, qty: 0 });
        o.qty = Math.round((o.qty + (Number(String(f[3] || '').replace(/,/g, '')) || 0)) * 1000) / 1000;
        if (!o.desc) o.desc = d;
      }
    });
  } catch (e) { errLog_(e, 'catStockScan_'); }
  return { desc: desc, proj: proj };
}
// a BOM project → one line per library device it uses (BOM order, quantities added) + the lines nothing matched.
// Lines = the BOM (Stock CODEs) + the project's own CODEs in Item stock that the BOM does not list.
function catBom(token, project) { apiOnly_();
  requireAdmin_(token);
  var key = bomKey_(project), all = bomItems_(), items = all[project] || all[key] || [];
  if (!items.length) Object.keys(all).forEach(function (k) { if (!items.length && bomKey_(k) === key) items = all[k]; });
  var pre = ''; try { pre = bomProjPrefix_(key); } catch (e) {}
  var rows = catRows_(), I = catIdx_(rows), want = {};
  items.forEach(function (it) { want[ordCodeKey_(it.code)] = 1; });
  var sc = catStockScan_(want, pre), desc = sc.desc, lines = items.map(function (it) { return { it: it, src: 'bom' }; });
  Object.keys(sc.proj).sort().forEach(function (k) { if (!want[k]) lines.push({ it: { code: sc.proj[k].code, qty: sc.proj[k].qty, material: sc.proj[k].desc, type: '', rated: '', maker: '' }, src: 'proj' }); });
  if (!lines.length) throw new Error('ไม่พบรายการใน BOM ของ ' + project + ' และไม่พบ CODE Project (' + pre + ') ใน Item stock');
  var by = {}, out = [], miss = [], missBy = {}, nProj = 0, RANK = { code: 5, exact: 4, alias: 3, prefix: 2, text: 1, manual: 6 };
  lines.forEach(function (L) {
    var it = L.it, ck = ordCodeKey_(it.code), sd = desc[ck] || (L.src === 'proj' ? it.material : ''), t = catClean_(it.type, 80);
    if (L.src === 'proj') nProj++;
    var dt = t || catClean_(catTypeIn_(sd) || catTypeIn_(it.material), 80);
    var m = catMatch_(I, dt, it.maker, [it.material, it.type, it.rated, it.maker, sd].join(' '), ck);
    var name = catClean_(sd || [it.material, it.type, it.rated, it.maker].filter(Boolean).join(' '), 140), q = Number(it.qty) || 0;
    if (m) {
      var g = by[m.id];
      if (g) { g.qty += q; g.codes.push(ck); if (g.types.indexOf(t) < 0 && t) g.types.push(t); if (g.src.indexOf(L.src) < 0) g.src.push(L.src); if (RANK[m.how] > RANK[g.how]) { g.how = m.how; g.makerOk = m.maker; } return; }
      by[m.id] = { type: t || catClean_(rows.filter(function (r) { return r.id === m.id; })[0].type, 80), types: t ? [t] : [], maker: catClean_(it.maker, 60), material: name, qty: q, codes: [ck], match: m.id, how: m.how, makerOk: m.maker, src: [L.src] };
      out.push(by[m.id]);
    } else {
      if (missBy[ck]) { missBy[ck].qty += q; return; }
      missBy[ck] = { type: dt, types: dt ? [dt] : [], maker: catClean_(it.maker, 60), material: name, qty: q, codes: [ck], match: '', how: '', makerOk: true, src: [L.src] };
      miss.push(missBy[ck]);
    }
  });
  var cut = function (x) { x.codes = x.codes.slice(0, 8); return x; };
  return { project: project, items: out.map(cut), miss: miss.map(cut), lines: items.length, proj: nProj, pre: pre, stock: Object.keys(desc).length, rows: rows.map(catPub_) };
}
// remember which library device each CODE was (written at export) → the next BOM with that CODE matches at once
function catLearn_(map) {
  if (!Array.isArray(map) || !map.length) return 0;
  var s = catSheet_(), rows = catRows_(), byId = {}, owner = {}, n = 0, dirty = {};
  rows.forEach(function (r) { byId[r.id] = r; r._c = String(r.codes || '').split(',').map(function (c) { return c.trim(); }).filter(Boolean); r._c.forEach(function (c) { owner[c] = r; }); });
  map.slice(0, 300).forEach(function (m) {
    var r = byId[m && m.id]; if (!r) return;
    (Array.isArray(m.codes) ? m.codes : []).slice(0, 50).forEach(function (c) {
      c = ordCodeKey_(c); if (!c || !/^[A-Z0-9._\/-]{2,30}$/.test(c)) return;
      var o = owner[c]; if (o === r) return;
      if (o) { o._c = o._c.filter(function (x) { return x !== c; }); dirty[o.id] = o; }
      r._c.push(c); owner[c] = r; dirty[r.id] = r; n++;
    });
  });
  Object.keys(dirty).forEach(function (id) { var r = dirty[id]; r.codes = r._c.join(',').substring(0, 45000); catWrite_(s, r.row, r); });
  return n;
}

// ── export ──
// newest first; mode 'delete' / 'delete!' (permanent) = a folder or unused PDFs removed at "Drive space" — the export row of a
// folder removed later carries del (time), delWho, delHard, and no longer offers its link
function catFid_(u) { var m = /(?:folders\/|\/d\/|[?&]id=)([A-Za-z0-9_-]{10,})/.exec(String(u || '')); return m ? m[1] : String(u || ''); }
function catLogRows_(project) {
  var s = ss_().getSheetByName(CAT_LOG); if (!s || s.getLastRow() < 2) return [];
  var all = s.getRange(2, 1, s.getLastRow() - 1, CAT_LOG_HEAD.length).getDisplayValues().filter(function (r) { return r[0]; })
    .map(function (r) { return { time: r[0], who: r[1], project: r[2], mode: r[3], items: Number(r[4]) || 0, files: Number(r[5]) || 0, url: r[6] }; });
  var del = {};
  all.forEach(function (r) { if (/^delete/.test(r.mode) && r.url) del[catFid_(r.url)] = r; });
  all.forEach(function (r) { var d = !/^delete/.test(r.mode) && r.url && del[catFid_(r.url)]; if (d) { r.del = d.time; r.delWho = d.who; r.delHard = d.mode === 'delete!'; r.url = ''; } });
  return all.filter(function (r) { return !project || r.project === project; }).reverse();
}
function catLog_(project, mode, items, files, url) {
  try { var s = sheet_(CAT_LOG, CAT_LOG_HEAD); if (s.getLastRow() === 0) s.appendRow(CAT_LOG_HEAD); s.appendRow([nowStr_(), catWho_(), project, mode, items, files, url]); } catch (e) { errLog_(e, 'catLog_'); }
}
// req = { project, mode: 'folder' | 'zip' | 'pdf', rows: [library id in Content order], map: [{ id, codes }] }
// pdf / zip are built in the browser (no size limit) → only logged here. folder: makes DeviceCatalog/Export/Catalog <project> <time> with
// "NN Description_Type_Maker.pdf" copies and returns each copy's link, so the browser can make 00 Content.pdf with clickable rows
// (then sent with catExportContent). An old page may still send content here: it is added at once.
function catExport(token, req) { apiOnly_();
  requireAdmin_(token);
  req = req || {};
  var project = catFileName_(req.project || 'Catalog').substring(0, 40) || 'Catalog', mode = { folder: 1, zip: 1, pdf: 1 }[req.mode] ? req.mode : 'folder';
  var lib = catRows_(), byId = {}; lib.forEach(function (r) { byId[r.id] = r; });
  var list = (Array.isArray(req.rows) ? req.rows : []).slice(0, 300).map(function (id) { var r = byId[id]; if (!r) throw new Error('ไม่พบรายการ ' + id + ' ใน Content Control — รีเฟรชหน้า'); return r; });
  if (!list.length) throw new Error('ยังไม่ได้เลือกรายการ');
  try { catLearn_(req.map); lib = catRows_(); } catch (e) { errLog_(e, 'catLearn_'); }
  if (mode !== 'folder') {
    var nf = list.filter(function (r) { return r.fileId; }).length;
    catLog_(project, mode, list.length, nf, ''); audit_([['Admin', 'สร้าง Catalog (' + (mode === 'zip' ? 'ZIP' : 'PDF') + ')', project, list.length + ' รายการ · ' + nf + ' ไฟล์']]);
    return { ok: true, log: catLogRows_(project).slice(0, 10) };
  }
  var cb = req.content ? Utilities.base64Decode(String(req.content)) : null;
  if (cb && (!cb.length || cb.length > 5 * 1024 * 1024)) throw new Error('หน้า Content ไม่ถูกต้อง');
  var stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd_HHmm'), name = 'Catalog ' + project;
  var dir = catSub_('Export').createFolder(name + ' ' + stamp), missing = [], done = {}, out = {}, n = 0;
  try {
    if (cb) dir.createFile(Utilities.newBlob(cb, 'application/pdf', '00 Content.pdf'));
    list.forEach(function (r, i) {
      var no = ('0' + (i + 1)).slice(-2);
      if (!r.fileId) { missing.push(r.type); return; }
      if (done[r.fileId]) { out[r.id] = done[r.fileId]; return; }   // one PDF shared by several types → copied once, named after the first
      var f; try { f = catFileOk_(r.fileId, lib); } catch (e) { missing.push(r.type); return; }
      var fn = catFileName_(no + ' ' + [r.desc, r.type, r.manuf].filter(Boolean).join('_')) + '.pdf', c = f.makeCopy(fn, dir);
      done[r.fileId] = out[r.id] = { name: fn, url: c.getUrl() }; n++;
    });
  } catch (e) { try { dir.setTrashed(true); } catch (e2) {} throw e; }
  catLog_(project, 'folder', list.length, n, dir.getUrl());
  audit_([['Admin', 'สร้าง Catalog (โฟลเดอร์)', project, list.length + ' รายการ · ' + n + ' ไฟล์' + (missing.length ? ' · ไม่มีไฟล์ ' + missing.length : '')]]);
  return { ok: true, url: dir.getUrl(), folder: dir.getUrl(), folderId: dir.getId(), files: out, count: n, missing: missing, log: catLogRows_(project).slice(0, 10) };
}
// req = { folder: id from catExport, content: base64 of 00 Content.pdf } → put (or replace) the Content page in that export folder
function catExportContent(token, req) { apiOnly_();
  requireAdmin_(token);
  req = req || {};
  var id = String(req.folder || ''); if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) throw new Error('โฟลเดอร์ไม่ถูกต้อง');
  var dir; try { dir = DriveApp.getFolderById(id); } catch (e) { throw new Error('ไม่พบโฟลเดอร์ (อาจถูกลบไปแล้ว)'); }
  var exDir = catSub_('Export').getId(), ps = dir.getParents(), ok = false; while (ps.hasNext()) if (ps.next().getId() === exDir) ok = true;
  if (!ok) throw new Error('โฟลเดอร์นี้ไม่ใช่ Catalog ที่ระบบสร้าง');
  var cb = Utilities.base64Decode(String(req.content || ''));
  if (!cb.length || cb.length > 5 * 1024 * 1024) throw new Error('หน้า Content ไม่ถูกต้อง');
  var old = dir.getFilesByName('00 Content.pdf'); while (old.hasNext()) old.next().setTrashed(true);
  dir.createFile(Utilities.newBlob(cb, 'application/pdf', '00 Content.pdf'));
  return { ok: true, url: dir.getUrl(), log: catLogRows_('').slice(0, 10) };
}

// ── Drive space: export folders + library PDFs no row uses ──
function catKb_(n) { return Math.round((Number(n) || 0) / 1024); }
function catStore_() {
  var ex = [], it = catSub_('Export').getFolders(), lib = catRows_(), used = {}, unused = [], libKb = 0, libN = 0;
  while (it.hasNext() && ex.length < 500) {
    var f = it.next(), fi = f.getFiles(), n = 0, b = 0;
    while (fi.hasNext()) { var x = fi.next(); n++; b += x.getSize(); }
    var d = f.getDateCreated();
    ex.push({ id: f.getId(), name: f.getName(), url: f.getUrl(), t: d.getTime(), date: Utilities.formatDate(d, 'Asia/Bangkok', 'dd/MM/yyyy HH:mm'), files: n, kb: catKb_(b) });
  }
  ex.sort(function (a, b) { return b.t - a.t; });
  lib.forEach(function (r) { if (r.fileId) used[r.fileId] = 1; });
  var li = catSub_('Library').getFiles();
  while (li.hasNext()) { var g = li.next(), kb = catKb_(g.getSize()); libN++; libKb += kb; if (!used[g.getId()]) unused.push({ id: g.getId(), name: g.getName(), kb: kb }); }
  var exKb = ex.reduce(function (a, x) { return a + x.kb; }, 0);
  var q = null; try { q = { used: DriveApp.getStorageUsed(), limit: DriveApp.getStorageLimit() }; } catch (e) {}
  return { exports: ex, exKb: exKb, lib: { files: libN, kb: libKb, unused: unused, unusedKb: unused.reduce(function (a, x) { return a + x.kb; }, 0) }, quota: q };
}
function catStore(token) { apiOnly_(); requireAdmin_(token); return catStore_(); }
// req = { exports: [folder ids], unused: true (library PDFs no row uses), hard: true (delete for good, not to the Drive trash) }
function catPurge(token, req) { apiOnly_();
  requireAdmin_(token);
  req = req || {};
  return withLock_(function () {
    var exDir = catSub_('Export').getId(), libDir = catSub_('Library'), hard = !!req.hard, n = 0, kb = 0, bad = [], logs = [];
    var gone = function (f) {
      if (hard) { try { Drive.Files.remove(f.getId(), { supportsAllDrives: true }); return; } catch (e) { errLog_(e, 'catPurge remove'); } }
      f.setTrashed(true);                                            // a trashed folder takes its files with it
    };
    (Array.isArray(req.exports) ? req.exports : []).slice(0, 500).forEach(function (id) {
      id = String(id || ''); if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) return;
      var f; try { f = DriveApp.getFolderById(id); } catch (e) { bad.push(id); return; }
      var ps = f.getParents(), ok = false; while (ps.hasNext()) if (ps.next().getId() === exDir) ok = true;
      if (!ok) { bad.push(f.getName()); return; }                   // only folders inside DeviceCatalog/Export
      var fi = f.getFiles(), b = 0, nf = 0; while (fi.hasNext()) { b += fi.next().getSize(); nf++; }
      var nm = f.getName(), pj = (/^Catalog (.+?) \d{8}_\d{4}$/.exec(nm) || [])[1] || nm, url = f.getUrl();
      gone(f); n++; kb += catKb_(b); logs.push([pj, nf, url]);
    });
    if (req.unused) {
      var used = {}; catRows_().forEach(function (r) { if (r.fileId) used[r.fileId] = 1; });
      var li = libDir.getFiles(), del = [];
      while (li.hasNext()) { var g = li.next(); if (!used[g.getId()]) del.push(g); }
      del.forEach(function (g) { kb += catKb_(g.getSize()); gone(g); n++; });
      if (del.length) logs.push(['PDF ในคลังที่ไม่ใช้', del.length, '']);
    }
    logs.forEach(function (l) { catLog_(l[0], hard ? 'delete!' : 'delete', 0, l[1], l[2]); });
    if (n) audit_([['Admin', 'ลบไฟล์ Catalog ใน Drive', hard ? 'ลบถาวร' : 'ถังขยะ', n + ' รายการ · ' + Math.round(kb / 1024 * 10) / 10 + ' MB']]);
    var st = catStore_(); st.done = { n: n, kb: kb, hard: hard, bad: bad }; st.log = catLogRows_().slice(0, 20);
    return st;
  });
}
