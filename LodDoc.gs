/**
 * ═════════════════════════════════════════════════════════════════════
 *  LIST OF DRAWING (Admin only) — Cover + Contents + List of Drawing + the drawings → one PDF
 *  • lodInit(token)      projects from the Production Schedule (purchaser, customer, rating, units),
 *                        the names of active Admin accounts (for the signature boxes) and the settings
 *  • lodSaveCfg(token,c) distribution columns (cDS2, cMF, cMF25, cMF253, cQC: copies for the schematic
 *                        and for the other drawings), default signers (Admin names or blank = sign by hand),
 *                        row titles and drawing-number suffixes
 *  • lodUpload(token,o)  keeps an attached PDF in Drive (folder ListOfDrawing/PP1006D) so a later Rev can reuse it
 *  • lodSave(token,rec)  one row per issued List of Drawing (sheet ListOfDrawing: project, Rev, cover / rows, file ids)
 *  • lodHist(token,base) the issued ones of a project, newest first · lodFile(token,id) one kept PDF back to the browser
 *  The PDF itself is built in the browser (pdf-lib). Project 360 shows each issue on its timeline (Admin).
 * ═════════════════════════════════════════════════════════════════════
 */
var LOD_DEF = {
  dist: [{ n: 'cDS2', s: 1, o: 0 }, { n: 'cMF', s: 1, o: 1 }, { n: 'cMF25', s: 0, o: 1 }, { n: 'cMF253', s: 1, o: 1 }, { n: 'cQC', s: 2, o: 2 }],
  sign: { approved: '', checked: '', designed: '' },
  sch: { title: 'CONTROL SCHEMATIC DIAGRAM', suf: '4S' },
  wir: { title: 'WIRING DIAGRAM', suf: '4M' },
  drawingOf: 'CONTROL (C)', form: 'DSd002-004-2-1/2', product: 'POWER TRANSFORMER'
};
var LOD_TXT = /^[\x20-\x7E]*$/;   // the PDF uses the standard Helvetica font: English letters, digits and symbols only

function lodCfg_() {
  var c = {}; try { c = JSON.parse(schedProp_('LOD_CFG') || '{}') || {}; } catch (e) {}
  var o = JSON.parse(JSON.stringify(LOD_DEF));
  if (Array.isArray(c.dist) && c.dist.length) o.dist = c.dist;
  if (c.sign) ['approved', 'checked', 'designed'].forEach(function (k) { o.sign[k] = String(c.sign[k] || ''); });
  ['sch', 'wir'].forEach(function (k) { if (c[k]) { if (c[k].title) o[k].title = c[k].title; if (c[k].suf != null) o[k].suf = c[k].suf; } });
  return o;
}
function lodAdmins_() {
  var seen = {}, out = [];
  try { usrAll_().forEach(function (u) { var n = String(u.n || '').trim(); if (u.admin && u.st === 'active' && n && !seen[n]) { seen[n] = 1; out.push(n); } }); } catch (e) { errLog_(e, 'lodAdmins_'); }
  return out.sort();
}
// "50/66" + "67/23" → "50/66MVA 67/23kV" (a field that already carries its unit keeps it)
function lodRating_(mva, kv) {
  mva = String(mva || '').trim(); kv = String(kv || '').trim();
  if (mva && !/mva/i.test(mva)) mva += 'MVA';
  if (kv && !/kv/i.test(kv)) kv += 'kV';
  return [mva, kv].filter(Boolean).join(' ');
}
// Production Schedule rows → one entry per project (PP1006D), units PP1006D01…04 → serial "PP1006D01-04"
function lodProjects_() {
  var by = {};
  (schedCached_() || []).forEach(function (r) {
    var no = String(r[0] || '').trim().toUpperCase(), m = /^(PP\d{4}[A-Z])(\d{2})?/.exec(no);
    if (!m) return;
    var p = by[m[1]] || (by[m[1]] = { base: m[1], units: {}, purchaser: '', customer: '', rating: '', delivery: '', dt: null });
    if (m[2]) p.units[m[2]] = 1;
    if (!p.purchaser && r[3]) p.purchaser = String(r[3]).trim();
    if (!p.customer && r[4]) p.customer = String(r[4]).trim();
    if (!p.rating && (r[1] || r[2])) p.rating = lodRating_(r[1], r[2]);
    var dv = String(r[7] || r[6] || r[5] || '').trim(), dt = bomDate_(dv);
    if (dt != null && (p.dt == null || dt < p.dt)) { p.dt = dt; p.delivery = bomFmt_(dt); }
  });
  return Object.keys(by).sort().map(function (k) {
    var p = by[k], u = Object.keys(p.units).sort();
    p.serial = u.length > 1 ? p.base + u[0] + '-' + u[u.length - 1] : p.base + (u[0] || '');
    p.units = u.length; delete p.dt;
    return p;
  });
}
function lodInit(token) { apiOnly_();
  requireAdmin_(token);
  var pj = []; try { pj = lodProjects_(); } catch (e) { errLog_(e, 'lodProjects_'); }
  return { cfg: lodCfg_(), admins: lodAdmins_(), projects: pj, done: lodDone_() };
}
function lodSaveCfg(token, c) { apiOnly_();
  requireAdmin_(token);
  c = c || {};
  var txt = function (v, max, what) {
    v = String(v == null ? '' : v).trim();
    if (v.length > max) throw new Error(what + ' ยาวเกิน ' + max + ' ตัวอักษร');
    if (!LOD_TXT.test(v)) throw new Error(what + ' ต้องเป็นภาษาอังกฤษ / ตัวเลขเท่านั้น (ฟอนต์ใน PDF ไม่มีภาษาไทย)');
    return v;
  };
  var qty = function (v, what) { v = Number(v); if (!(v >= 0 && v <= 20) || Math.round(v) !== v) throw new Error('จำนวนชุดของ ' + what + ' ต้องเป็น 0–20'); return v; };
  var D = Array.isArray(c.dist) ? c.dist : [];
  if (!D.length || D.length > 8) throw new Error('หน่วยงานที่รับเอกสารต้องมี 1–8 หน่วยงาน');
  var seen = {}, dist = D.map(function (x) {
    var n = txt(x && x.n, 12, 'ชื่อหน่วยงาน');
    if (!n) throw new Error('ชื่อหน่วยงานว่างอยู่');
    if (seen[n.toUpperCase()]) throw new Error('ชื่อหน่วยงานซ้ำ: ' + n);
    seen[n.toUpperCase()] = 1;
    return { n: n, s: qty(x.s, n), o: qty(x.o, n) };
  });
  var adm = lodAdmins_(), sign = {};
  ['approved', 'checked', 'designed'].forEach(function (k) {
    var v = String((c.sign || {})[k] || '').trim();
    if (v && adm.indexOf(v) < 0) throw new Error('ผู้ลงนามต้องเป็นชื่อแสดงของบัญชี Admin ที่ใช้งานอยู่: ' + v);
    if (v && !LOD_TXT.test(v)) throw new Error('ชื่อผู้ลงนาม "' + v + '" มีภาษาไทย — เปลี่ยนชื่อแสดงของบัญชีเป็นภาษาอังกฤษก่อน');
    sign[k] = v;
  });
  var row = function (k, what) {
    var x = c[k] || {}, t = txt(x.title, 60, 'ชื่อ' + what);
    return { title: t || LOD_DEF[k].title, suf: txt(x.suf, 10, 'ตัวท้ายเลขแบบ' + what) };
  };
  var o = { dist: dist, sign: sign, sch: row('sch', ' Schematic'), wir: row('wir', ' Wiring') };
  schedProp_('LOD_CFG', JSON.stringify(o));
  audit_([['Admin', 'ตั้งค่า List of Drawing', '', dist.map(function (x) { return x.n + ' ' + x.s + '/' + x.o; }).join(' · ')]]);
  return lodCfg_();
}

// ── history + kept files ────────────────────────────────────────────
var LOD_SHEET = 'ListOfDrawing', LOD_HEAD = ['TIME', 'WHO', 'PROJECT', 'SERIAL', 'REV', 'REF', 'DATA', 'FILES', 'PAGES'];
var LOD_MAXB = 20 * 1024 * 1024;   // one attached PDF (the browser sends it as base64)
function lodSheet_() { var s = sheet_(LOD_SHEET, LOD_HEAD); if (s.getLastRow() === 0) s.appendRow(LOD_HEAD); return s; }
function lodWho_() { try { return (typeof __admName !== 'undefined' && __admName) || (__user && __user.n) || 'Admin'; } catch (e) { return 'Admin'; } }
function lodBase_(b) { var m = /^PP\d{4}[A-Z]$/.exec(String(b || '').trim().toUpperCase()); if (!m) throw new Error('เลขโปรเจกต์ไม่ถูกต้อง (เช่น PP1006D)'); return m[0]; }
function lodRoot_() {
  var id = schedProp_('LOD_FOLDER_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var f2 = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID).createFolder('ListOfDrawing');
  schedProp_('LOD_FOLDER_ID', f2.getId());
  return f2;
}
function lodFolder_(base) { var r = lodRoot_(), it = r.getFoldersByName(base); return it.hasNext() ? it.next() : r.createFolder(base); }
// all rows → [{row, time, who, project, serial, rev, ref, data, files, pages}] (data / files parsed only when full)
function lodRows_(base, full) {
  var s = lodSheet_(), n = s.getLastRow() - 1; if (n < 1) return [];
  var w = full ? LOD_HEAD.length : 6, V = s.getRange(2, 1, n, w).getDisplayValues(), out = [];
  for (var i = 0; i < V.length; i++) {
    var r = V[i]; if (base && r[2] !== base) continue;
    var o = { row: i + 2, time: r[0], who: r[1], project: r[2], serial: r[3], rev: r[4], ref: r[5] };
    if (full) { try { o.data = JSON.parse(r[6] || '{}'); } catch (e) { o.data = {}; } try { o.files = JSON.parse(r[7] || '[]'); } catch (e) { o.files = []; } o.pages = Number(r[8]) || 0; }
    out.push(o);
  }
  return out.reverse();
}
// project → { n, rev, time, who } of its newest issue
function lodDone_() {
  var m = {}; try { lodRows_('', false).forEach(function (x) { var d = m[x.project]; if (!d) m[x.project] = { n: 1, rev: x.rev, time: x.time, who: x.who }; else d.n++; }); } catch (e) { errLog_(e, 'lodDone_'); }
  return m;
}
function lodUpload(token, o) { apiOnly_();
  requireAdmin_(token);
  o = o || {};
  var base = lodBase_(o.base), name = String(o.name || 'drawing.pdf').replace(/[\\\/:*?"<>|\r\n\t]+/g, '_').substring(0, 120);
  var bytes = Utilities.base64Decode(String(o.b64 || ''));
  if (!bytes.length || bytes.length > LOD_MAXB) throw new Error(name + ': ไฟล์ว่างหรือใหญ่เกิน 20 MB');
  if (String.fromCharCode.apply(null, bytes.slice(0, 5).map(function (b) { return b & 255; })) !== '%PDF-') throw new Error(name + ': ไม่ใช่ไฟล์ PDF');
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  var f = lodFolder_(base).createFile(Utilities.newBlob(bytes, 'application/pdf', Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd_HHmm') + '_' + name));
  return { id: f.getId(), name: name };
}
function lodFile(token, id) { apiOnly_();
  requireAdmin_(token);
  id = String(id || ''); if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) throw new Error('ไฟล์ไม่ถูกต้อง');
  var f, root = lodRoot_().getId(), ok = false;
  try { f = DriveApp.getFileById(id); } catch (e) { throw new Error('ไม่พบไฟล์ใน Drive (อาจถูกลบไปแล้ว) — แนบใหม่'); }
  if (f.isTrashed()) throw new Error('ไฟล์ ' + f.getName() + ' อยู่ในถังขยะของ Drive — แนบใหม่');
  var ps = f.getParents(); while (ps.hasNext() && !ok) { var p = ps.next(), pp = p.getParents(); while (pp.hasNext()) if (pp.next().getId() === root) { ok = true; break; } }
  if (!ok) throw new Error('ไฟล์นี้ไม่ได้อยู่ในโฟลเดอร์ ListOfDrawing');
  if (f.getSize() > LOD_MAXB) throw new Error(f.getName() + ': ใหญ่เกิน 20 MB');
  return { id: id, name: f.getName().replace(/^\d{8}_\d{4}_/, ''), b64: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function lodSave(token, rec) { apiOnly_();
  requireAdmin_(token);
  rec = rec || {};
  var base = lodBase_(rec.base), v = rec.v || {}, str = function (x, n) { x = String(x == null ? '' : x).substring(0, n); if (!LOD_TXT.test(x)) throw new Error('ใช้ได้เฉพาะภาษาอังกฤษ / ตัวเลข: ' + x); return x; };
  var V = {}; ['ref', 'rev', 'serial', 'date', 'title', 'purchaser', 'rating', 'product', 'customer', 'project', 'issue', 'lref'].forEach(function (k) { V[k] = str(v[k], 120); });
  V.sign = {}; ['approved', 'checked', 'designed'].forEach(function (k) { V.sign[k] = str((v.sign || {})[k], 60); });
  var rows = (Array.isArray(rec.rows) ? rec.rows : []).slice(0, 12).map(function (r) {
    return { k: r.k === 'wir' ? 'wir' : 'sch', title: str(r.title, 80), dwg: str(r.dwg, 40), rev: str(r.rev, 12), dist: (r.dist || []).slice(0, 8).map(function (q) { q = Number(q); return q >= 0 && q <= 99 ? Math.round(q) : 0; }), dn: str(r.dn, 120) };
  });
  if (!rows.length) throw new Error('ไม่มีรายการเอกสาร');
  var files = (Array.isArray(rec.files) ? rec.files : []).slice(0, 40).map(function (f) {
    var id = String(f.id || ''); if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) throw new Error('ไฟล์ ' + (f.name || '') + ' ยังไม่ได้เก็บใน Drive');
    return { id: id, name: String(f.name || '').substring(0, 120), pages: Math.max(0, Math.round(Number(f.pages) || 0)), part: f.part === 'wir' ? 'wir' : 'sch' };
  });
  if (!files.some(function (f) { return f.part === 'sch'; })) throw new Error('ต้องมีแบบ Schematic');
  var data = JSON.stringify({ v: V, rows: rows }), fj = JSON.stringify(files);
  if (data.length > 45000 || fj.length > 45000) throw new Error('ข้อมูลยาวเกินไป');
  var s = lodSheet_(), row = s.getLastRow() + 1, rg = s.getRange(row, 1, 1, LOD_HEAD.length), who = lodWho_();
  try { rg.setNumberFormat('@'); } catch (e) {}
  rg.setValues([[nowStr_(), who, base, V.serial, V.rev || '-', V.ref, data, fj, String(Math.round(Number(rec.pages) || 0))]]);
  audit_([['Admin', 'ออก List of Drawing', base, 'Rev ' + (V.rev || '-') + ' · ' + files.length + ' ไฟล์ · ' + (Number(rec.pages) || 0) + ' หน้า']]);
  return { hist: lodRows_(base, true).slice(0, 30), done: lodDone_() };
}
function lodHist(token, base) { apiOnly_();
  requireAdmin_(token);
  return lodRows_(lodBase_(base), true).slice(0, 30);
}
// Project 360 (Admin): the issued List of Drawing of this project on the timeline + a short list
function lodP360_(out, B) {
  var base = (/^PP\d{4}[A-Z]/.exec(B) || [''])[0]; if (!base) return;
  var L = lodRows_(base, false); if (!L.length) return;
  out.lod = L.slice(0, 5).map(function (x) { return { time: x.time, rev: x.rev, who: x.who }; });
  var now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), ev = out.events || (out.events = []);
  L.slice(0, 5).forEach(function (x) {
    var t = bomDate_(x.time); if (t == null) return;
    var date = bomFmt_(t), lab = 'List of Drawing Rev ' + (x.rev || '-'), hit = ev.filter(function (e) { return e.date === date; })[0];
    if (hit) { if (hit.label.indexOf(lab) < 0) hit.label += ' · ' + lab; } else ev.push({ date: date, label: lab, kind: 'lod', days: Math.round((t - t0) / 864e5) });
  });
  ev.sort(function (a, b) { return (bomDate_(a.date) || 0) - (bomDate_(b.date) || 0); });
}
