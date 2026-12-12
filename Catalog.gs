/* ══ DEVICE CATALOG (Admin) — Content Control library + Catalog per BOM project ══
   Sheet ContentControl (main spreadsheet): one row per device type → Description / Type / Manufacturer / Country (+ aliases, PDF in Drive).
   Basic data is imported once from a Google Sheet (or pasted rows); each type's PDF is uploaded later from the page.
   Catalog of a BOM project: the BOM TYPEs are matched to the library, then
     📁 a Drive folder (00 Content.pdf + "NN Description_Type_Maker.pdf") · 🗜 the same as one ZIP in Drive · 📄 one merged PDF (made in the browser) */
var CAT_SHEET = 'ContentControl';
var CAT_HEAD = ['ID', 'DESCRIPTION', 'TYPE', 'MANUF', 'COUNTRY', 'ALIAS', 'CATEGORY', 'FILE_ID', 'FILE_NAME', 'FILE_KB', 'FILE_DATE', 'ACTIVE', 'REMARK', 'UPDATED', 'BY'];
var CAT_LOG = 'CatalogLog', CAT_LOG_HEAD = ['TIME', 'WHO', 'PROJECT', 'MODE', 'ITEMS', 'FILES', 'URL'];
var CAT_TXT = /^[\x20-\x7E]*$/;                 // drawn in the Content PDF with the standard Helvetica font → English only
var CAT_MAXB = 20 * 1024 * 1024;                // one uploaded PDF (sent by the browser as base64)
var CAT_ZIPB = 45 * 1024 * 1024;                // Apps Script blobs stop around 50 MB

function catKey_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function catClean_(s, n) { return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().substring(0, n || 120); }
function catTxt_(s, n, what) { s = catClean_(s, n); if (!CAT_TXT.test(s)) throw new Error(what + ': ใช้ได้เฉพาะภาษาอังกฤษ / ตัวเลข (' + s + ')'); return s; }
function catSheet_() {
  var s = sheet_(CAT_SHEET, CAT_HEAD);
  if (s.getLastRow() === 0) s.appendRow(CAT_HEAD);
  return s;
}
// all rows → [{row, id, desc, type, manuf, country, alias, cat, fileId, fileName, kb, fileDate, active, remark, updated, by}]
function catRows_() {
  var s = catSheet_(), n = s.getLastRow() - 1; if (n < 1) return [];
  return s.getRange(2, 1, n, CAT_HEAD.length).getDisplayValues().map(function (r, i) {
    return { row: i + 2, id: r[0], desc: r[1], type: r[2], manuf: r[3], country: r[4], alias: r[5], cat: r[6], fileId: r[7], fileName: r[8], kb: Number(r[9]) || 0,
      fileDate: r[10], active: String(r[11]).toUpperCase() !== 'FALSE', remark: r[12], updated: r[13], by: r[14] };
  }).filter(function (x) { return x.id && x.type; });
}
function catPub_(x) { var o = {}; ['id', 'desc', 'type', 'manuf', 'country', 'alias', 'cat', 'fileId', 'fileName', 'kb', 'fileDate', 'active', 'remark', 'updated', 'by'].forEach(function (k) { o[k] = x[k]; }); return o; }
function catLine_(x) { return [x.id, x.desc, x.type, x.manuf, x.country, x.alias || '', x.cat || '', x.fileId || '', x.fileName || '', x.kb ? String(x.kb) : '', x.fileDate || '', x.active === false ? 'FALSE' : 'TRUE', x.remark || '', x.updated || '', x.by || '']; }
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
    if (o.fileFrom) {
      var src = rows.filter(function (r) { return r.id === o.fileFrom; })[0];
      if (!src || !src.fileId) throw new Error('รายการต้นทางยังไม่มีไฟล์ PDF');
      y.fileId = src.fileId; y.fileName = src.fileName; y.kb = src.kb; y.fileDate = src.fileDate;
    } else if (o.dropFile) { y.fileId = ''; y.fileName = ''; y.kb = 0; y.fileDate = ''; }
    y.updated = nowStr_(); y.by = catWho_();
    catWrite_(s, x ? x.row : s.getLastRow() + 1, y);
    audit_([['Admin', x ? 'แก้ Content Control' : 'เพิ่ม Content Control', y.type, y.desc + (y.manuf ? ' · ' + y.manuf : '')]]);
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
// best library row for one BOM line: same Type → an alias → the longest library Type the BOM Type starts with (PKZM0-1.6 → PKZM0);
// the maker breaks ties and a different maker only matches when nothing else does
function catMatch_(rows, type, maker) {
  var k = catKey_(type), mk = catKey_(maker); if (!k) return null;
  var mkOk = function (r) { var a = catKey_(r.manuf); return !mk || !a || a.indexOf(mk) >= 0 || mk.indexOf(a) >= 0; };
  var best = null, score = -1;
  rows.forEach(function (r) {
    if (!r.active) return;
    var keys = [[catKey_(r.type), 3]].concat(String(r.alias || '').split(/[,;\/]+/).map(function (a) { return [catKey_(a), 2]; }));
    keys.forEach(function (p) {
      var key = p[0]; if (!key) return;
      var how = key === k ? (p[1] === 3 ? 'exact' : 'alias') : (key.length >= 2 && k.indexOf(key) === 0 ? 'prefix' : '');
      if (!how) return;
      var sc = (how === 'exact' ? 3e6 : how === 'alias' ? 2e6 : 1e6) + key.length * 10 + (mkOk(r) ? 5e6 : 0) + (r.fileId ? 1 : 0);
      if (sc > score) { score = sc; best = { id: r.id, how: how, maker: mkOk(r) }; }
    });
  });
  return best;
}
// a BOM project → its distinct types (in BOM order) with the matched library row
function catBom(token, project) { apiOnly_();
  requireAdmin_(token);
  var key = bomKey_(project), all = bomItems_(), items = all[project] || all[key] || [];
  if (!items.length) Object.keys(all).forEach(function (k) { if (!items.length && bomKey_(k) === key) items = all[k]; });
  if (!items.length) throw new Error('ไม่พบรายการใน BOM ของ ' + project);
  var rows = catRows_(), by = {}, out = [];
  items.forEach(function (it) {
    var t = catClean_(it.type, 80); if (!t) return;
    var k = catKey_(t) + '|' + catKey_(it.maker);
    if (by[k]) { by[k].qty += Number(it.qty) || 0; by[k].codes.push(it.code); return; }
    var m = catMatch_(rows, t, it.maker);
    by[k] = { type: t, maker: catClean_(it.maker, 60), material: catClean_(it.material, 120), qty: Number(it.qty) || 0, codes: [it.code], match: m ? m.id : '', how: m ? m.how : '', makerOk: m ? m.maker : true };
    out.push(by[k]);
  });
  return { project: project, items: out.map(function (x) { x.codes = x.codes.slice(0, 5); return x; }), noType: items.filter(function (it) { return !catClean_(it.type); }).length, rows: rows.map(catPub_) };
}

// ── export ──
function catLogRows_(project) {
  var s = ss_().getSheetByName(CAT_LOG); if (!s || s.getLastRow() < 2) return [];
  return s.getRange(2, 1, s.getLastRow() - 1, CAT_LOG_HEAD.length).getDisplayValues().filter(function (r) { return r[0] && (!project || r[2] === project); })
    .map(function (r) { return { time: r[0], who: r[1], project: r[2], mode: r[3], items: Number(r[4]) || 0, files: Number(r[5]) || 0, url: r[6] }; }).reverse();
}
function catLog_(project, mode, items, files, url) {
  try { var s = sheet_(CAT_LOG, CAT_LOG_HEAD); if (s.getLastRow() === 0) s.appendRow(CAT_LOG_HEAD); s.appendRow([nowStr_(), catWho_(), project, mode, items, files, url]); } catch (e) { errLog_(e, 'catLog_'); }
}
// req = { project, mode: 'folder' | 'zip' | 'pdf', rows: [library id in Content order], content: base64 of 00 Content.pdf (made in the browser), title }
function catExport(token, req) { apiOnly_();
  requireAdmin_(token);
  req = req || {};
  var project = catFileName_(req.project || 'Catalog').substring(0, 40) || 'Catalog', mode = { folder: 1, zip: 1, pdf: 1 }[req.mode] ? req.mode : 'folder';
  var lib = catRows_(), byId = {}; lib.forEach(function (r) { byId[r.id] = r; });
  var list = (Array.isArray(req.rows) ? req.rows : []).slice(0, 300).map(function (id) { var r = byId[id]; if (!r) throw new Error('ไม่พบรายการ ' + id + ' ใน Content Control — รีเฟรชหน้า'); return r; });
  if (!list.length) throw new Error('ยังไม่ได้เลือกรายการ');
  if (mode === 'pdf') { catLog_(project, 'pdf', list.length, list.filter(function (r) { return r.fileId; }).length, ''); audit_([['Admin', 'สร้าง Catalog (PDF)', project, list.length + ' รายการ']]); return { ok: true, log: catLogRows_(project).slice(0, 10) }; }
  var cb = Utilities.base64Decode(String(req.content || ''));
  if (!cb.length || cb.length > 5 * 1024 * 1024) throw new Error('หน้า Content ไม่ถูกต้อง');
  var stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd_HHmm'), name = 'Catalog ' + project;
  var dir = catSub_('Export').createFolder(name + ' ' + stamp), blobs = [], total = cb.length, missing = [], done = {}, n = 0;
  var content = Utilities.newBlob(cb, 'application/pdf', '00 Content.pdf');
  dir.createFile(content); blobs.push(content);
  list.forEach(function (r, i) {
    var no = ('0' + (i + 1)).slice(-2);
    if (!r.fileId) { missing.push(r.type); return; }
    if (done[r.fileId]) return;                                    // one PDF shared by several types → copied once, named after the first
    var f; try { f = catFileOk_(r.fileId, lib); } catch (e) { missing.push(r.type); return; }
    var fn = catFileName_(no + ' ' + [r.desc, r.type, r.manuf].filter(Boolean).join('_')) + '.pdf';
    if (mode === 'zip') { total += f.getSize(); if (total > CAT_ZIPB) throw new Error('ไฟล์รวมเกิน 45 MB — ZIP ไม่ได้ ใช้แบบโฟลเดอร์แทน'); var b = f.getBlob().setName(fn); blobs.push(b); }
    else f.makeCopy(fn, dir);
    done[r.fileId] = 1; n++;
  });
  var url = dir.getUrl(), zipUrl = '';
  if (mode === 'zip') { var z = dir.createFile(Utilities.zip(blobs, name + '.zip')); zipUrl = 'https://drive.google.com/uc?export=download&id=' + z.getId(); url = z.getUrl(); }
  catLog_(project, mode, list.length, n, url);
  audit_([['Admin', 'สร้าง Catalog (' + (mode === 'zip' ? 'ZIP' : 'โฟลเดอร์') + ')', project, list.length + ' รายการ · ' + n + ' ไฟล์' + (missing.length ? ' · ไม่มีไฟล์ ' + missing.length : '')]]);
  return { ok: true, url: url, zip: zipUrl, folder: dir.getUrl(), files: n, missing: missing, log: catLogRows_(project).slice(0, 10) };
}
