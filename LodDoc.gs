/**
 * ═════════════════════════════════════════════════════════════════════
 *  LIST OF DRAWING (Admin only) — Cover + Contents + List of Drawing + the drawings → one PDF
 *  • lodInit(token)      projects from the Production Schedule (purchaser, customer, rating, units),
 *                        the names of active Admin accounts (for the signature boxes) and the settings
 *  • lodSaveCfg(token,c) distribution departments (cDS2, cMF, cMF25, cMF253, cQC), the parts of attached drawings
 *                        (each part = one row: title, drawing-number suffix, one or many files, required, copies
 *                        per department — add / remove / reorder freely), default signers (Admin names or blank),
 *                        the drawing groups of the official Dwg database (E01…E04, M01) and the main one (E04)
 *  • lodUpload(token,o)  keeps an attached PDF in Drive (folder ListOfDrawing/PP1006D) so a later Rev can reuse it
 *  • lodSave(token,rec)  one row per issued List of Drawing (sheet ListOfDrawing: project, Rev, cover / rows, file ids)
 *  • lodHist(token,base) the issued ones of a project, newest first · lodFile(token,id) one kept PDF back to the browser
 *  • Ref. No of the List of Drawing page runs by itself: CD-0001/26 = issue 1 of 2026, back to 0001 every new year
 *    (DocReg.gs, sheet DocRegister) · lodRefs(token,yy) the register of a year · lodRefVoid(token,ref,why) cancel a number
 *    (never given again) · lodRefStart(token,n) carry on from a paper register (next number pushed forward only)
 *  The PDF itself is built in the browser (pdf-lib). Project 360 shows each issue on its timeline (Admin).
 * ═════════════════════════════════════════════════════════════════════
 */
var LOD_DEF = {
  dist: [{ n: 'cDS2' }, { n: 'cMF' }, { n: 'cMF25' }, { n: 'cMF253' }, { n: 'cQC' }],
  parts: [
    { id: 'sch', label: 'Schematic diagram / Control drawing', title: 'CONTROL SCHEMATIC DIAGRAM', suf: '4S', multi: false, req: true, q: [1, 1, 0, 1, 2] },
    { id: 'wir', label: 'Wiring diagram (Internal wiring LCC / RCC, External wiring)', title: 'WIRING DIAGRAM', suf: '4M', multi: true, req: false, q: [0, 1, 1, 1, 2] }
  ],
  sign: { approved: '', checked: '', designed: '' },
  groups: [{ id: 'E01', name: 'Fundamental (F)', on: false }, { id: 'E02', name: 'Insulation (I)', on: false }, { id: 'E03', name: 'Wiring (W)', on: false },
    { id: 'E04', name: 'Control (C)', on: true }, { id: 'M01', name: 'Core-Clamper', on: false }],
  main: 'E04',
  drawingOf: 'CONTROL (C)', form: 'DSd002-004-2-1/2', product: 'POWER TRANSFORMER',
  refPre: 'CD'   // Ref. No of the List of Drawing page: CD-0001/26
};
var LOD_TXT = /^[\x20-\x7E]*$/;   // the PDF uses the standard Helvetica font: English letters, digits and symbols only
var LOD_PID = /^[a-z][a-z0-9]{0,11}$/, LOD_GID = /^[A-Z]{1,3}\d{1,3}$/;

function lodCfg_() {
  var c = {}; try { c = JSON.parse(schedProp_('LOD_CFG') || '{}') || {}; } catch (e) {}
  var o = JSON.parse(JSON.stringify(LOD_DEF));
  if (Array.isArray(c.dist) && c.dist.length) o.dist = c.dist.map(function (x) { return { n: String(x.n || '') }; });
  if (Array.isArray(c.parts) && c.parts.length) o.parts = c.parts;
  else if (Array.isArray(c.dist) && c.dist.length) {      // settings saved before parts existed: schematic copies (s) + other copies (o)
    o.parts[0].q = c.dist.map(function (x) { return Number(x.s) || 0; }); o.parts[1].q = c.dist.map(function (x) { return Number(x.o) || 0; });
    ['sch', 'wir'].forEach(function (k, i) { if (c[k]) { if (c[k].title) o.parts[i].title = c[k].title; if (c[k].suf != null) o.parts[i].suf = c[k].suf; } });
  }
  o.parts.forEach(function (p) { p.q = o.dist.map(function (d, j) { return Number((p.q || [])[j]) || 0; }); });
  if (c.sign) ['approved', 'checked', 'designed'].forEach(function (k) { o.sign[k] = String(c.sign[k] || ''); });
  if (Array.isArray(c.groups) && c.groups.length) o.groups = c.groups;
  if (c.main) o.main = c.main;
  if (!o.groups.some(function (g) { return g.id === o.main; })) o.main = o.groups[0].id;
  if (DREG_PRE.test(String(c.refPre || ''))) o.refPre = c.refPre;
  return o;
}
// signer names: the display names of the Admin accounts (ตั้งค่าระบบ → บัญชี Admin) + active users marked Admin
function lodAdmins_() {
  var seen = {}, out = [], add = function (n) { n = String(n || '').trim(); if (n && !seen[n]) { seen[n] = 1; out.push(n); } };
  try { admUsers_().forEach(function (a) { add(a.n); }); } catch (e) { errLog_(e, 'lodAdmins_ adm'); }
  try { usrAll_().forEach(function (u) { if (u.admin && u.st === 'active') add(u.n); }); } catch (e) { errLog_(e, 'lodAdmins_'); }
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
  try { var om = (getProjectOwners('') || {}).m || {}; pj.forEach(function (p) { var o = om[p.base]; p.owner = o ? String(o[0] || '') : ''; }); } catch (e) { errLog_(e, 'lod owners'); }   // ผู้รับผิดชอบโปรเจกต์ (Control Schedule)
  var dwg = null; try { dwg = lodDwgInit_(pj); } catch (e) { errLog_(e, 'lodDwgInit_'); }
  return { cfg: lodCfg_(), admins: lodAdmins_(), projects: pj, done: lodDone_(), dwg: dwg, ref: lodRefInfo_() };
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
    return { n: n };
  });
  var P = Array.isArray(c.parts) ? c.parts : [];
  if (!P.length || P.length > 8) throw new Error('ส่วนของแบบต้องมี 1–8 ส่วน');
  var ids = {}, parts = P.map(function (x, i) {
    x = x || {};
    var id = String(x.id || ''); if (!LOD_PID.test(id) || ids[id]) id = 'p' + (i + 1) + Math.random().toString(36).slice(2, 6);
    ids[id] = 1;
    var label = String(x.label == null ? '' : x.label).replace(/[\r\n\t]+/g, ' ').trim().substring(0, 80), title = txt(x.title, 60, 'ชื่อแถวของส่วนที่ ' + (i + 1));
    if (!title) throw new Error('ส่วนที่ ' + (i + 1) + ': ใส่ชื่อแถว (Title) ที่ลงใน List of Drawing');
    return { id: id, label: label || title, title: title, suf: txt(x.suf, 10, 'ตัวท้ายเลขแบบของส่วนที่ ' + (i + 1)), multi: !!x.multi, req: !!x.req,
      q: dist.map(function (d, j) { return qty((x.q || [])[j], d.n + ' (ส่วนที่ ' + (i + 1) + ')'); }) };
  });
  var adm = lodAdmins_(), sign = {};
  ['approved', 'checked', 'designed'].forEach(function (k) {
    var v = String((c.sign || {})[k] || '').trim();
    if (v && adm.indexOf(v) < 0) throw new Error('ผู้ลงนามต้องเป็นชื่อแสดงของบัญชี Admin ที่ใช้งานอยู่: ' + v);
    if (v && !LOD_TXT.test(v)) throw new Error('ชื่อผู้ลงนาม "' + v + '" มีภาษาไทย — เปลี่ยนชื่อแสดงของบัญชีเป็นภาษาอังกฤษก่อน');
    sign[k] = v;
  });
  var G = Array.isArray(c.groups) && c.groups.length ? c.groups : LOD_DEF.groups, gs = {};
  if (G.length > 12) throw new Error('กลุ่มแบบมีได้ไม่เกิน 12 กลุ่ม');
  var groups = G.map(function (g) {
    var id = String(g && g.id || '').trim().toUpperCase();
    if (!LOD_GID.test(id)) throw new Error('รหัสกลุ่มไม่ถูกต้อง: "' + id + '" (เช่น E04, M01)');
    if (gs[id]) throw new Error('รหัสกลุ่มซ้ำ: ' + id);
    gs[id] = 1;
    return { id: id, name: String(g.name || '').replace(/[\r\n\t]+/g, ' ').trim().substring(0, 40), on: !!g.on };
  });
  var main = String(c.main || '').toUpperCase(); if (!gs[main]) main = (groups.filter(function (g) { return g.on; })[0] || groups[0]).id;
  groups.forEach(function (g) { if (g.id === main) g.on = true; });
  var pre = String(c.refPre == null || c.refPre === '' ? 'CD' : c.refPre).trim().toUpperCase();
  if (!DREG_PRE.test(pre)) throw new Error('ตัวนำหน้า Ref. No ต้องเป็นตัวอักษรอังกฤษ 1–6 ตัว (เช่น CD)');
  var o = { dist: dist, parts: parts, sign: sign, groups: groups, main: main, refPre: pre };
  if (JSON.stringify(o).length > 8500) throw new Error('การตั้งค่ายาวเกินไป');
  var before = lodCfg_().groups.filter(function (g) { return g.on; }).map(function (g) { return g.id; }).join();
  schedProp_('LOD_CFG', JSON.stringify(o));
  audit_([['Admin', 'ตั้งค่า List of Drawing', '', parts.map(function (p) { return p.title + ' ' + p.q.join('/'); }).join(' · ') + ' · กลุ่ม ' + main]]);
  var out = lodCfg_();
  out.regroup = before !== groups.filter(function (g) { return g.on; }).map(function (g) { return g.id; }).join();   // a sync is needed to load the other groups
  out.refInfo = lodRefInfo_();
  return out;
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
    return { k: LOD_PID.test(String(r.k || '')) ? String(r.k) : 'sch', title: str(r.title, 80), dwg: str(r.dwg, 40), rev: str(r.rev, 12), dist: (r.dist || []).slice(0, 8).map(function (q) { q = Number(q); return q >= 0 && q <= 99 ? Math.round(q) : 0; }), dn: str(r.dn, 120) };
  });
  if (!rows.length) throw new Error('ไม่มีรายการเอกสาร');
  var files = (Array.isArray(rec.files) ? rec.files : []).slice(0, 40).map(function (f) {
    var id = String(f.id || ''); if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) throw new Error('ไฟล์ ' + (f.name || '') + ' ยังไม่ได้เก็บใน Drive');
    return { id: id, name: String(f.name || '').substring(0, 120), pages: Math.max(0, Math.round(Number(f.pages) || 0)), part: LOD_PID.test(String(f.part || '')) ? String(f.part) : 'sch' };
  });
  if (!files.length) throw new Error('ยังไม่ได้แนบแบบ');
  lodCfg_().parts.forEach(function (p) { if (p.req && !files.some(function (f) { return f.part === p.id; })) throw new Error('ต้องแนบ ' + (p.label || p.title)); });
  var fj = JSON.stringify(files);
  if (JSON.stringify({ v: V, rows: rows }).length > 44900 || fj.length > 45000) throw new Error('ข้อมูลยาวเกินไป');
  var who = lodWho_(), rev = V.rev || '-', pre = lodCfg_().refPre;
  return withLock_(function () {
    // Ref. No: saving the same Rev again keeps its number · a new Rev (or a number made VOID) takes the next one
    var now = nowStr_(), R = dregRows_('LOD'), want = String(V.lref || '').trim().toUpperCase();
    var cur = want ? R.filter(function (x) { return x.ref === want && x.project === base && x.rev === rev && x.st !== 'VOID'; })[0] : null;
    V.lref = cur ? cur.ref : dregTake_('LOD', pre, { project: base, rev: rev, title: 'List of Drawing ' + V.serial, who: who, time: now }, R);
    var s = lodSheet_(), row = s.getLastRow() + 1, rg = s.getRange(row, 1, 1, LOD_HEAD.length);
    try { rg.setNumberFormat('@'); } catch (e) {}
    rg.setValues([[now, who, base, V.serial, rev, V.ref, JSON.stringify({ v: V, rows: rows }), fj, String(Math.round(Number(rec.pages) || 0))]]);
    audit_([['Admin', 'ออก List of Drawing', base, V.lref + ' · Rev ' + rev + ' · ' + files.length + ' ไฟล์ · ' + (Number(rec.pages) || 0) + ' หน้า' + (cur ? ' (เลขเดิม)' : '')]]);
    return { hist: lodRows_(base, true).slice(0, 30), done: lodDone_(), lref: V.lref, reused: !!cur, ref: lodRefInfo_() };
  });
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

// ── Ref. No register (DocReg.gs) ────────────────────────────────────
function lodRefInfo_() {
  try { var x = dregPeek_('LOD', lodCfg_().refPre); x.start = Number((dregStart_().LOD || {})[x.yy]) || 0; return x; } catch (e) { errLog_(e, 'lodRefInfo_'); return null; }
}
// numbers typed by hand in earlier issues (ListOfDrawing → data.v.lref) go into the new register once
function lodRegSeed_(s) {
  var seen = {}, add = [];
  lodRows_('', true).reverse().forEach(function (x) {
    var ref = String((x.data && x.data.v && x.data.v.lref) || '').trim().toUpperCase(), p = dregParse_(ref);
    if (!p || seen[ref]) return;
    seen[ref] = 1;
    add.push([ref, p.yy, String(p.seq), 'LOD', x.project, x.rev || '-', 'List of Drawing ' + (x.serial || x.project), x.time, x.who, 'ISSUED', 'นำเข้าจากประวัติเดิม']);
  });
  dregAppend_(s, add);
}
// the register of one year (newest first) + the years there are + the next number
function lodRefs(token, yy) { apiOnly_();
  requireAdmin_(token);
  var all = dregRows_('LOD'), info = lodRefInfo_(), Y = {};
  all.forEach(function (x) { Y[x.yy] = 1; }); if (info) Y[info.yy] = 1;
  yy = /^\d{2}$/.test(String(yy || '')) ? String(yy) : (info ? info.yy : dregYY_());
  return { yy: yy, years: Object.keys(Y).sort().reverse(), rows: all.filter(function (x) { return x.yy === yy; }).sort(function (a, b) { return b.seq - a.seq; }), next: info };
}
function lodRefVoid(token, ref, why) { apiOnly_();
  requireAdmin_(token);
  ref = String(ref || '').trim().toUpperCase(); why = String(why || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!why) throw new Error('ใส่เหตุผลที่ยกเลิกเลข');
  if (why.length > 200) throw new Error('เหตุผลยาวเกิน 200 ตัวอักษร');
  var who = lodWho_(), yy = withLock_(function () {
    var x = dregRows_('LOD').filter(function (r) { return r.ref === ref; })[0];
    if (!x) throw new Error('ไม่พบเลข ' + ref + ' ในทะเบียน');
    if (x.st === 'VOID') throw new Error(ref + ' ถูกยกเลิกไปแล้ว');
    var rg = dregSheet_().getRange(x.row, 10, 1, 2);
    try { rg.setNumberFormat('@'); } catch (e) {}
    rg.setValues([['VOID', 'ยกเลิก ' + nowStr_() + ' โดย ' + who + ' · ' + why + (x.note ? ' · ' + x.note : '')]]);
    return x.yy;
  });
  audit_([['Admin', 'ยกเลิกเลขที่ List of Drawing', ref, why]]);
  return lodRefs(token, yy);
}
function lodRefStart(token, n) { apiOnly_();
  requireAdmin_(token);
  n = Number(n);
  if (!(n >= 1 && n <= 9999) || Math.round(n) !== n) throw new Error('เลขถัดไปต้องเป็น 1–9999');
  var yy = withLock_(function () {
    var nx = dregPeek_('LOD', lodCfg_().refPre);
    if (n < nx.seq) throw new Error('เลขถัดไปตอนนี้คือ ' + nx.next + ' — ตั้งได้ตั้งแต่ ' + nx.seq + ' ขึ้นไป (ย้อนกลับไม่ได้ เพื่อไม่ให้เลขซ้ำ)');
    var st = dregStart_(); st.LOD = st.LOD || {}; st.LOD[nx.yy] = n;
    Object.keys(st.LOD).forEach(function (k) { if (k < nx.yy) delete st.LOD[k]; });   // only this year matters
    schedProp_('DREG_START', JSON.stringify(st));
    return nx.yy;
  });
  audit_([['Admin', 'ตั้งเลขถัดไป List of Drawing', '', dregFmt_(lodCfg_().refPre, n, yy)]]);
  return lodRefs(token, yy);
}
