/**
 * ═════════════════════════════════════════════════════════════════════
 *  LIST OF DRAWING (Admin only) — Cover + Contents + List of Drawing + the drawings → one PDF
 *  • lodInit(token)      projects from the Production Schedule (purchaser, customer, rating, units),
 *                        the names of active Admin accounts (for the signature boxes) and the settings
 *  • lodSaveCfg(token,c) distribution columns (cDS2, cMF, cMF25, cMF253, cQC: copies for the schematic
 *                        and for the other drawings), default signers (Admin names or blank = sign by hand),
 *                        row titles and drawing-number suffixes
 *  • lodLog(token,o)     audit line when a PDF is made
 *  The PDF itself is built in the browser (pdf-lib): the attached drawings never leave the computer.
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
    var p = by[m[1]] || (by[m[1]] = { base: m[1], units: {}, purchaser: '', customer: '', rating: '' });
    if (m[2]) p.units[m[2]] = 1;
    if (!p.purchaser && r[3]) p.purchaser = String(r[3]).trim();
    if (!p.customer && r[4]) p.customer = String(r[4]).trim();
    if (!p.rating && (r[1] || r[2])) p.rating = lodRating_(r[1], r[2]);
  });
  return Object.keys(by).sort().map(function (k) {
    var p = by[k], u = Object.keys(p.units).sort();
    p.serial = u.length > 1 ? p.base + u[0] + '-' + u[u.length - 1] : p.base + (u[0] || '');
    p.units = u.length;
    return p;
  });
}
function lodInit(token) { apiOnly_();
  requireAdmin_(token);
  var pj = []; try { pj = lodProjects_(); } catch (e) { errLog_(e, 'lodProjects_'); }
  return { cfg: lodCfg_(), admins: lodAdmins_(), projects: pj };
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
function lodLog(token, o) { apiOnly_();
  requireAdmin_(token);
  o = o || {};
  var s = function (v, n) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').substring(0, n); };
  audit_([['Admin', 'สร้าง List of Drawing (PDF)', s(o.project, 30), s(o.files, 10) + ' ไฟล์ · ' + s(o.pages, 10) + ' หน้า']]);
  return true;
}
