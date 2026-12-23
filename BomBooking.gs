/**
 * ═════════════════════════════════════════════════════════════════════
 *  BOOKING BOM — จอง Item ตาม BOM ของโปรเจกต์ที่จะผลิต เพื่อเช็คว่า Onhand + กำลังเข้า พอหรือไม่
 *  • Import (Admin)  : ไฟล์ BOM .xlsx อ่านในเบราว์เซอร์ (คอลัมน์ B = PROJECT, C = CODE, H = จำนวน)
 *                      Import โปรเจกต์เดิมซ้ำ = แทนที่ BOM ทั้งชุด (Revision ใหม่)
 *  • วันที่ต้องใช้      : จากตารางงานการผลิต (Q_SchedulesForUpdate) — ProjectNo ที่เป็นส่วนต้นของชื่อโปรเจกต์
 *                      (PP1024 ↔ PP1024D01) · Start-date ที่ใกล้ที่สุดของ LCC หรือ RCC (จองรวมกัน)
 *                      Admin กำหนดเองทับได้รายโปรเจกต์
 *  • Onhand          : Item stock รวมทุกคลัง · กำลังเข้า = Pending Order ที่ยังไม่ปิด (ไม่เกิน 1 ปี)
 *  • จัดสรร           : ต่อ CODE เรียงตามวันที่ต้องใช้ — ใช้ Onhand ก่อน แล้วของที่จะเข้าทันวัน แล้วของที่เข้าไม่ทัน
 *  • ปิดโปรเจกต์       : Admin ปิดเอง หรืออัตโนมัติเมื่อเลยวันที่ต้องใช้ N วัน (ตั้งค่าได้, 0 = ปิดเองเท่านั้น)
 *  • ความเร็ว          : ผลคำนวณเก็บเป็น snapshot (cache + ชีต BomSnap) คำนวณใหม่เมื่อ Import / ปิด / ตั้งค่า
 *                      และเมื่อซิงค์ Stock / Pending Order / ตารางงาน
 *  ต้องมี Code.gs, OrderService.gs, StockAlert.gs (ใช้ helper ร่วมกัน)
 * ═════════════════════════════════════════════════════════════════════
 */
var BOM_PROJ_SHEET = 'BomProjects';
var BOM_PROJ_HEADER = ['PROJECT', 'TITLE', 'REV', 'FILE', 'ITEMS', 'NEED_DATE', 'STATUS', 'IMPORTED', 'CLOSED', 'NOTE'];
var BOM_ITEM_SHEET = 'BomItems';
var BOM_ITEM_HEADER = ['PROJECT', 'CODE', 'QTY', 'MATERIAL', 'TYPE', 'RATED', 'MAKER', 'REMARK', 'ITEM'];
var BOM_SNAP_SHEET = 'BomSnap', BOM_SNAP_CHUNK = 40000;
var BOM_SNAP_VER = 6;                                 // v2: + ผู้สั่งล่าสุด (LastOfRequest_By) · v3: + พยากรณ์ของขาด (fc) · v4: + stockRows, no empty-stock builds · v5: + ship (Shipment issued) · v6: + pj (By Project CODEs) — older snapshots are rebuilt once
var BOM_DEF = { process: 'auto', autoClose: 0, formCode: 'PLf200-011-0-1/1', formRev: 'Rev.1', orderBy: 'DS13' };

function bomCfg_() {
  var c = {}; try { c = JSON.parse(schedProp_('BOM_CFG') || '{}') || {}; } catch (e) {}
  var a = Number(c.autoClose);
  return { process: { auto: 1, LCC: 1, RCC: 1 }[c.process] ? c.process : BOM_DEF.process, autoClose: a >= 0 && a <= 365 ? Math.round(a) : 0,
    formCode: c.formCode != null ? String(c.formCode) : BOM_DEF.formCode, formRev: c.formRev != null ? String(c.formRev) : BOM_DEF.formRev,
    orderBy: c.orderBy ? String(c.orderBy) : BOM_DEF.orderBy };
}
function saveBomCfg(token, cfg) { apiOnly_();
  requireAdmin_(token);
  cfg = cfg || {};
  var a = Number(cfg.autoClose);
  if (!(a >= 0 && a <= 365)) throw new Error('จำนวนวันปิดอัตโนมัติต้องอยู่ระหว่าง 0–365 (0 = ปิดเองเท่านั้น)');
  var old = bomCfg_();
  var c = { process: { auto: 1, LCC: 1, RCC: 1 }[cfg.process] ? cfg.process : 'auto', autoClose: Math.round(a),
    formCode: cfg.formCode != null ? ordStr_(cfg.formCode, 40) : old.formCode, formRev: cfg.formRev != null ? ordStr_(cfg.formRev, 20) : old.formRev,
    orderBy: cfg.orderBy != null && String(cfg.orderBy).trim() ? ordStr_(String(cfg.orderBy).trim(), 30) : old.orderBy };
  schedProp_('BOM_CFG', JSON.stringify(c));
  audit_([['Admin', 'ตั้งค่า Booking BOM', '', 'Process ' + c.process + ' · ปิดอัตโนมัติ ' + (c.autoClose ? c.autoClose + ' วันหลังวันที่ต้องใช้' : 'ปิด') + ' · ใบเบิก ' + c.formCode + ' / ' + c.formRev + ' · สร้างใบสั่งเฉพาะผู้สั่ง ' + c.orderBy]]);
  bomSnapBuild_();
  return c;
}

// ── sheets ──────────────────────────────────────────────────────────
function bomSheet_(name, header) {
  var s = ss_().getSheetByName(name);
  if (!s) { s = ss_().insertSheet(name); s.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold'); s.setFrozenRows(1); }
  return s;
}
function bomProjects_() {
  var s = ss_().getSheetByName(BOM_PROJ_SHEET), out = [];
  if (!s || s.getLastRow() < 2) return out;
  s.getRange(2, 1, s.getLastRow() - 1, BOM_PROJ_HEADER.length).getDisplayValues().forEach(function (r, i) {
    if (!r[0]) return;
    out.push({ row: i + 2, project: r[0], title: r[1], rev: r[2], file: r[3], items: Number(r[4]) || 0, needManual: r[5], status: r[6] || 'active',
      imported: r[7], closed: r[8], note: r[9] });
  });
  return out;
}
function bomItems_() {
  var s = ss_().getSheetByName(BOM_ITEM_SHEET), out = {};
  if (!s || s.getLastRow() < 2) return out;
  s.getRange(2, 1, s.getLastRow() - 1, BOM_ITEM_HEADER.length).getDisplayValues().forEach(function (r) {
    if (!r[0] || !r[1]) return;
    (out[r[0]] = out[r[0]] || []).push({ code: r[1], qty: Number(r[2]) || 0, material: r[3], type: r[4], rated: r[5], maker: r[6], remark: r[7], item: r[8] });
  });
  return out;
}
function bomKey_(p) { return String(p || '').toUpperCase().replace(/\s+/g, ''); }

// ── Admin: preview (stock name / onhand for the codes in the files) ──
function bomPreview(token, codes) { apiOnly_();
  requireAdmin_(token);
  var want = {}, out = {};
  (codes || []).slice(0, 3000).forEach(function (c) { var k = ordCodeKey_(c); if (k) want[k] = 1; });
  var rows = []; try { rows = stockRowsFor_(want); } catch (e) { errLog_(e, 'bomPreview'); }
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i], t = p.indexOf('\t'); if (t < 0) continue;
    var k = ordCodeKey_(p.substring(0, t)); if (!want[k]) continue;
    var f = p.split('\t'), q = saNum_(f[3]), o = out[k] || (out[k] = { desc: f[1], unit: f[4], onhand: 0, by: '' });
    if (!o.by && f[7]) o.by = String(f[7]).trim();
    if (q != null) o.onhand = Math.round((o.onhand + q) * 1000) / 1000;
  }
  var exist = bomProjects_().reduce(function (m, p) { m[bomKey_(p.project)] = { rev: p.rev, status: p.status, items: p.items }; return m; }, {});
  return { stock: out, existing: exist };
}

// ── Admin: import ───────────────────────────────────────────────────
// list = [{ project, title, rev, file, items: [{ code, qty, material, type, rated, maker, remark, item }] }]
function importBom(token, list) { apiOnly_();
  requireAdmin_(token);
  list = (list || []).slice(0, 50).map(function (p) {
    var items = {}, order = [];
    (p.items || []).slice(0, 2000).forEach(function (it) {
      var k = ordCodeKey_(it.code), q = Number(String(it.qty).replace(/,/g, ''));
      if (!k || !(q > 0)) return;
      if (!items[k]) { items[k] = { code: k, qty: 0, material: ordStr_(it.material, 120), type: ordStr_(it.type, 80), rated: ordStr_(it.rated, 80),
        maker: ordStr_(it.maker, 60), remark: ordStr_(it.remark, 120), item: ordStr_(it.item, 10) }; order.push(k); }
      else if (it.remark) items[k].remark = ordStr_((items[k].remark ? items[k].remark + ', ' : '') + it.remark, 120);
      items[k].qty = Math.round((items[k].qty + q) * 1000) / 1000;
    });
    return { project: bomKey_(ordStr_(p.project, 40)), title: ordStr_(p.title, 120), rev: ordStr_(p.rev, 10), file: ordStr_(p.file, 120),
      items: order.map(function (k) { return items[k]; }) };
  }).filter(function (p) { return /^[A-Z0-9][A-Z0-9_\-\/.]{2,39}$/.test(p.project) && p.items.length; });
  if (!list.length) throw new Error('ไม่พบข้อมูลที่ Import ได้ (ต้องมี PROJECT, CODE และจำนวน > 0)');
  var res = withLock_(function () {
    var ps = bomSheet_(BOM_PROJ_SHEET, BOM_PROJ_HEADER), is = bomSheet_(BOM_ITEM_SHEET, BOM_ITEM_HEADER);
    var names = {}; list.forEach(function (p) { names[p.project] = 1; });
    // items: keep other projects, replace these
    var keep = is.getLastRow() > 1 ? is.getRange(2, 1, is.getLastRow() - 1, BOM_ITEM_HEADER.length).getDisplayValues().filter(function (r) { return r[0] && !names[r[0]]; }) : [];
    var add = []; list.forEach(function (p) { p.items.forEach(function (it) { add.push([p.project, it.code, String(it.qty), it.material, it.type, it.rated, it.maker, it.remark, it.item]); }); });
    var all = keep.concat(add);
    if (is.getLastRow() > 1) is.getRange(2, 1, is.getLastRow() - 1, BOM_ITEM_HEADER.length).clearContent();
    if (all.length) {
      if (is.getMaxRows() < all.length + 1) is.insertRowsAfter(is.getMaxRows(), all.length + 1 - is.getMaxRows());
      var rg = is.getRange(2, 1, all.length, BOM_ITEM_HEADER.length); rg.setNumberFormat('@'); rg.setValues(all);
    }
    var cur = {}; bomProjects_().forEach(function (p) { cur[p.project] = p; });
    var now = nowStr_(), audits = [];
    list.forEach(function (p) {
      var c = cur[p.project];
      var row = [p.project, p.title || (c && c.title) || '', p.rev || '', p.file, String(p.items.length), c ? c.needManual : '', 'active', now, '',
        c ? ('Rev ' + (c.rev || '-') + ' → ' + (p.rev || '-') + ' (' + now.split(' ')[0] + ')') : ''];
      writeText_(ps, c ? c.row : ps.getLastRow() + 1, 1, row);
      audits.push(['Admin', c ? 'Import BOM ทับ (Revision ใหม่)' : 'Import BOM', p.project, p.items.length + ' รายการ · ' + p.file]);
    });
    audit_(audits);
    return list.map(function (p) { return { project: p.project, items: p.items.length, replaced: !!cur[p.project] }; });
  });
  bomSnapBuild_();
  return res;
}

// ── Admin: project actions ──────────────────────────────────────────
// action: 'close' | 'reopen' | 'delete' | 'needDate' (value = dd/MM/yyyy or '' to use the schedule)
function bomProjectAction(token, project, action, value) { apiOnly_();
  requireAdmin_(token);
  var key = bomKey_(project);
  if (action === 'needDate' && value && !/^\d{2}\/\d{2}\/\d{4}$/.test(value)) throw new Error('วันที่ต้องเป็นรูปแบบ วว/ดด/ปปปป');
  withLock_(function () {
    var p = bomProjects_().filter(function (x) { return x.project === key; })[0];
    if (!p) throw new Error('ไม่พบโปรเจกต์ ' + key);
    var s = ss_().getSheetByName(BOM_PROJ_SHEET);
    if (action === 'close') s.getRange(p.row, 7, 1, 3).setValues([['closed', p.imported, nowStr_() + ' (Admin)']]);
    else if (action === 'reopen') s.getRange(p.row, 7, 1, 3).setValues([['active', p.imported, '']]);
    else if (action === 'needDate') { var r = s.getRange(p.row, 6); r.setNumberFormat('@'); r.setValue(value || ''); }
    else if (action === 'delete') {
      s.deleteRow(p.row);
      var is = ss_().getSheetByName(BOM_ITEM_SHEET);
      if (is && is.getLastRow() > 1) {
        var keep = is.getRange(2, 1, is.getLastRow() - 1, BOM_ITEM_HEADER.length).getDisplayValues().filter(function (r) { return r[0] && r[0] !== key; });
        is.getRange(2, 1, is.getLastRow() - 1, BOM_ITEM_HEADER.length).clearContent();
        if (keep.length) { var rg = is.getRange(2, 1, keep.length, BOM_ITEM_HEADER.length); rg.setNumberFormat('@'); rg.setValues(keep); }
      }
    } else throw new Error('คำสั่งไม่ถูกต้อง');
    audit_([['Admin', { close: 'ปิดโปรเจกต์ BOM', reopen: 'เปิดโปรเจกต์ BOM อีกครั้ง', needDate: 'กำหนดวันที่ต้องใช้ BOM', 'delete': 'ลบโปรเจกต์ BOM' }[action], key, value || '']]);
  });
  return bomView_(bomSnapBuild_());
}

// ── Admin: edit the CODE list of a booked project, book in the system (no Excel) ──────────────────────
// Both write the same two sheets as importBom, so every page built on them (calculation, PDF, Order Project,
// issue slips) keeps working unchanged.
function bomSig_(items) { return (items || []).map(function (it) { return ordCodeKey_(it.code) + '=' + (Number(it.qty) || 0); }).sort().join('|'); }
// items → clean list: one line per CODE (same CODE adds up), qty > 0, text fields trimmed; names from Item stock when blank
function bomClean_(items) {
  var by = {}, order = [], stock = null;
  (items || []).slice(0, 2000).forEach(function (it) {
    var k = ordCodeKey_(it && it.code), q = Number(String(it && it.qty).replace(/,/g, ''));
    if (!k || !(q > 0) || k.length > 40) return;
    if (!by[k]) { by[k] = { code: k, qty: 0, material: ordStr_(it.material, 120), type: ordStr_(it.type, 80), rated: ordStr_(it.rated, 80), maker: ordStr_(it.maker, 60), remark: ordStr_(it.remark, 120), item: ordStr_(it.item, 10) }; order.push(k); }
    else if (it.remark && by[k].remark.indexOf(it.remark) < 0) by[k].remark = ordStr_((by[k].remark ? by[k].remark + ', ' : '') + it.remark, 120);
    by[k].qty = Math.round((by[k].qty + q) * 1000) / 1000;
  });
  var blank = order.filter(function (k) { return !by[k].material; });
  if (blank.length) {
    try {
      var bw = {}; blank.forEach(function (k) { bw[k] = 1; });
      stock = {}; stockRowsFor_(bw).forEach(function (row) { var t = row.indexOf('\t'); if (t < 0) return; var k = ordCodeKey_(row.substring(0, t)); if (stock[k]) return; var f = row.split('\t'); stock[k] = f; });
      blank.forEach(function (k) { var f = stock[k]; if (f) { by[k].material = ordStr_(f[1], 120); if (!by[k].rated) by[k].rated = ordStr_(f[2], 80); } });
    } catch (e) { console.warn('bomClean_ stock', e); }
  }
  return order.map(function (k) { return by[k]; });
}
// replace one project's rows in BomItems (call inside withLock_)
function bomWriteItems_(key, items) {
  var is = bomSheet_(BOM_ITEM_SHEET, BOM_ITEM_HEADER);
  var keep = is.getLastRow() > 1 ? is.getRange(2, 1, is.getLastRow() - 1, BOM_ITEM_HEADER.length).getDisplayValues().filter(function (r) { return r[0] && r[0] !== key; }) : [];
  var all = keep.concat(items.map(function (it) { return [key, it.code, String(it.qty), it.material || '', it.type || '', it.rated || '', it.maker || '', it.remark || '', it.item || '']; }));
  if (is.getLastRow() > 1) is.getRange(2, 1, is.getLastRow() - 1, BOM_ITEM_HEADER.length).clearContent();
  if (all.length) {
    if (is.getMaxRows() < all.length + 1) is.insertRowsAfter(is.getMaxRows(), all.length + 1 - is.getMaxRows());
    var rg = is.getRange(2, 1, all.length, BOM_ITEM_HEADER.length); rg.setNumberFormat('@'); rg.setValues(all);
  }
}
// what changed, for the audit log and the project note: "+CODE 3 · −CODE · CODE 2→5 · OLD⇄NEW"
function bomDiff_(before, after, swap) {
  var b = {}, a = {}, out = [], sw = {}; before.forEach(function (it) { b[ordCodeKey_(it.code)] = Number(it.qty) || 0; }); after.forEach(function (it) { a[it.code] = it.qty; });
  Object.keys(swap || {}).forEach(function (n) { var nk = ordCodeKey_(n), ok = ordCodeKey_(swap[n]); if (a[nk] != null && b[ok] != null && a[ok] == null) { sw[nk] = ok; out.push(ok + ' ⇄ ' + nk + (a[nk] !== b[ok] ? ' (' + b[ok] + '→' + a[nk] + ')' : '')); } });
  var used = {}; Object.keys(sw).forEach(function (n) { used[n] = 1; used[sw[n]] = 1; });
  Object.keys(a).forEach(function (k) { if (used[k]) return; if (b[k] == null) out.push('+' + k + ' ' + a[k]); else if (b[k] !== a[k]) out.push(k + ' ' + b[k] + '→' + a[k]); });
  Object.keys(b).forEach(function (k) { if (!used[k] && a[k] == null) out.push('−' + k); });
  return out;
}
function bomNote_(old, add) { var n = String(old || ''); return ordStr_((n ? n + ' · ' : '') + add, 500).slice(-500); }
// Over-booking guard (inside withLock_, so two Admins booking at the same time see each other's rows):
// need = { CODE: qty this request adds to the active bookings } · free = Item stock onhand − every active project's booking
// (read live from the sheets, not the snapshot). A By Project CODE (4556PP1034C00701) is stock left by one project —
// no PO will come for it — so it can never go over free. A stock CODE may, only when the Admin ticked "ยืนยันจองเกิน"
// (allow[CODE]) — it then shows as ของขาด and is ordered.
function bomFreeCheck_(need, allow) {
  var codes = Object.keys(need).filter(function (k) { return need[k] > 0; });
  if (!codes.length) return;
  allow = allow || {};
  var act = {}, booked = {}, on = {}, want = {}, items = bomItems_();
  bomProjects_().forEach(function (p) { if (p.status === 'active') act[p.project] = 1; });
  codes.forEach(function (k) { want[k] = 1; });
  Object.keys(items).forEach(function (pk) { if (act[pk]) items[pk].forEach(function (it) { var k = ordCodeKey_(it.code); if (want[k]) booked[k] = (booked[k] || 0) + (Number(it.qty) || 0); }); });
  stockRowsFor_(want).forEach(function (row) {
    var t = row.indexOf('\t'); if (t < 0) return;
    var k = ordCodeKey_(row.substring(0, t)); if (!want[k]) return;
    var q = saNum_(row.split('\t')[3]); if (q != null) on[k] = (on[k] || 0) + q;
  });
  var r3 = function (n) { return Math.round(n * 1000) / 1000; }, bad = [];
  codes.forEach(function (k) {
    var free = r3((on[k] || 0) - (booked[k] || 0)), pj = unitProjC_(k);
    if (need[k] <= free + 1e-9 || (!pj && allow[k])) return;
    bad.push(k + ' ขอ ' + r3(need[k]) + ' ว่าง ' + Math.max(0, free) + ' (คงเหลือ ' + r3(on[k] || 0) + ' − จองแล้ว ' + r3(booked[k] || 0) + ')' + (pj ? ' · CODE By Project จองเกินของที่มีไม่ได้' : ''));
  });
  if (bad.length) throw new Error('จองเกินของว่าง: ' + bad.join(', ') + ' — ตัวเลขบนหน้าจออาจเก่า (มีการจองเพิ่มระหว่างนี้) กด "โหลดใหม่" แล้วลดจำนวน' +
    (bad.some(function (b) { return b.indexOf('By Project') < 0; }) ? ' หรือติ๊ก "ยืนยันจองเกิน" ที่ CODE Stock ที่จะสั่งเพิ่ม' : ''));
}
// Edit: the whole new list of the project (the page sends it), sig = the list the page started from (someone else saved in between → refuse)
// swap = { NEWCODE: OLDCODE } for "เปลี่ยนอุปกรณ์" lines · note = why (shown in the audit log and the project note)
function bomSaveItems(token, project, items, sig, swap, note) { apiOnly_();
  requireAdmin_(token);
  var key = bomKey_(project), clean = bomClean_(items), why = ordStr_(note, 120);
  if (!clean.length) throw new Error('ต้องเหลืออย่างน้อย 1 รายการ — ถ้าไม่ใช้ทั้งโปรเจกต์แล้ว ให้กด "ปิดโปรเจกต์" หรือ "ลบ" แทน');
  var diff = withLock_(function () {
    var p = bomProjects_().filter(function (x) { return x.project === key; })[0];
    if (!p) throw new Error('ไม่พบโปรเจกต์ ' + key);
    var before = bomItems_()[key] || [];
    if (sig != null && bomSig_(before) !== String(sig)) throw new Error('รายการของ ' + key + ' ถูกแก้ไขโดยคนอื่นระหว่างนี้ — กด "โหลดใหม่" แล้วแก้อีกครั้ง');
    var d = bomDiff_(before, clean, swap);
    if (!d.length) return d;
    if (p.status === 'active') {                                     // a By Project CODE raised / added → must fit what is free
      var had = {}, need = {}; before.forEach(function (it) { var k = ordCodeKey_(it.code); had[k] = (had[k] || 0) + (Number(it.qty) || 0); });
      clean.forEach(function (it) { if (unitProjC_(it.code) && it.qty > (had[it.code] || 0)) need[it.code] = it.qty - (had[it.code] || 0); });
      bomFreeCheck_(need, null);
    }
    bomWriteItems_(key, clean);
    var ps = ss_().getSheetByName(BOM_PROJ_SHEET);
    writeText_(ps, p.row, 5, [String(clean.length)]);
    writeText_(ps, p.row, 10, [bomNote_(p.note, 'แก้รายการ ' + nowStr_().split(' ')[0] + ': ' + d.slice(0, 6).join(', ') + (d.length > 6 ? ' …' : '') + (why ? ' (' + why + ')' : ''))]);
    audit_([['Admin', 'แก้ไขรายการ Booking BOM', key, d.join(', ') + (why ? ' · เหตุผล: ' + why : '')]]);
    return d;
  });
  var view = diff.length ? bomView_(bomSnapBuild_()) : getBom(token);
  return { view: view, changes: diff };
}
// Book in the system: req = { project, title, needDate, mode: 'new' | 'add', items: [{ code, qty, remark }], note, allowShort: [CODE] }
// 'new' makes a project (FILE = "จองในระบบ") · 'add' adds to a project (same CODE → quantities add up)
function bomBook(token, req) { apiOnly_();
  requireAdmin_(token);
  req = req || {};
  var key = bomKey_(ordStr_(req.project, 40)), mode = req.mode === 'add' ? 'add' : 'new', need = String(req.needDate || '').trim(), why = ordStr_(req.note, 120);
  if (!/^[A-Z0-9][A-Z0-9_\-\/.]{2,39}$/.test(key)) throw new Error('เลขโปรเจกต์ไม่ถูกต้อง (ตัวอักษร A-Z ตัวเลข และ - _ / . อย่างน้อย 3 ตัว เช่น PP1050B01)');
  if (need && !/^\d{2}\/\d{2}\/\d{4}$/.test(need)) throw new Error('วันที่ต้องใช้ต้องเป็นรูปแบบ วว/ดด/ปปปป');
  var add = bomClean_(req.items);
  if (!add.length) throw new Error('ตะกร้ายังว่าง — เพิ่ม CODE และจำนวนก่อนจอง');
  var res = withLock_(function () {
    var ps = bomSheet_(BOM_PROJ_SHEET, BOM_PROJ_HEADER), p = bomProjects_().filter(function (x) { return x.project === key; })[0], now = nowStr_();
    if (mode === 'new' && p) throw new Error('มีโปรเจกต์ ' + key + ' อยู่แล้ว — เลือก "เพิ่มเข้าโปรเจกต์ที่มีอยู่" แทน');
    if (mode === 'add' && !p) throw new Error('ไม่พบโปรเจกต์ ' + key);
    var before = p ? (bomItems_()[key] || []) : [], allow = {}, ask = {};
    (Array.isArray(req.allowShort) ? req.allowShort : []).forEach(function (c) { var k = ordCodeKey_(c); if (k) allow[k] = 1; });
    add.forEach(function (it) { ask[it.code] = (ask[it.code] || 0) + it.qty; });
    if (p && p.status !== 'active') before.forEach(function (it) { var k = ordCodeKey_(it.code); if (ask[k] != null) ask[k] += Number(it.qty) || 0; });   // reopening brings its old rows back too
    bomFreeCheck_(ask, allow);
    var merged = bomClean_(before.concat(add.map(function (it) { return { code: it.code, qty: it.qty, material: it.material, type: it.type, rated: it.rated, maker: it.maker, remark: it.remark }; })));
    bomWriteItems_(key, merged);
    var d = bomDiff_(before, merged, null), tag = 'จองในระบบ ' + now.split(' ')[0] + ': ' + add.length + ' รายการ' + (why ? ' (' + why + ')' : '');
    if (p) {
      writeText_(ps, p.row, 5, [String(merged.length)]);
      if (p.status !== 'active') writeText_(ps, p.row, 7, ['active', p.imported, '']);   // same as "เปิดอีกครั้ง"
      if (need) writeText_(ps, p.row, 6, [need]);
      writeText_(ps, p.row, 10, [bomNote_(p.note, tag)]);
    } else writeText_(ps, ps.getLastRow() + 1, 1, [key, ordStr_(req.title, 120), '', 'จองในระบบ', String(merged.length), need, 'active', now, '', tag]);
    audit_([['Admin', p ? 'เพิ่มการจองเข้า Booking BOM' : 'จอง Booking BOM ในระบบ', key, d.join(', ') + (why ? ' · ' + why : '')]]);
    return { project: key, added: add.length, created: !p, reopened: !!p && p.status !== 'active', changes: d };
  });
  res.view = bomView_(bomSnapBuild_());
  return res;
}

// ── need dates from the production schedule ─────────────────────────
function bomDate_(s) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s || '')); return m ? new Date(+m[3], +m[2] - 1, +m[1]).getTime() : null; }
function bomFmt_(t) { return t == null ? '' : Utilities.formatDate(new Date(t), 'Asia/Bangkok', 'dd/MM/yyyy'); }
function bomNeed_(p, sched, cfg) {
  if (bomDate_(p.needManual) != null) return { t: bomDate_(p.needManual), src: 'manual', label: 'กำหนดเอง' };
  var key = bomKey_(p.project), best = null;
  sched.forEach(function (r) { var pn = bomKey_(r[0]); if (pn && key.indexOf(pn) === 0 && (!best || pn.length > best.length)) best = pn; });
  if (!best) return { t: null, src: 'none', label: 'ไม่พบในตารางงาน' };
  // LCC and RCC are booked together → need date = the earliest Start-date of either process
  var rows = sched.filter(function (r) { return bomKey_(r[0]) === best; });
  var first = function (rs) {
    var b = null;
    rs.forEach(function (r) { var d = bomDate_(r[9]) || bomDate_(r[10]); if (d != null && (!b || d < b.t)) b = { t: d, proc: String(r[8]).trim() }; });
    return b;
  };
  var cc = first(rows.filter(function (r) { return /^(LCC|RCC)$/.test(String(r[8]).toUpperCase().replace(/\s+/g, '')); }));
  if (cc) return { t: cc.t, src: 'sched', label: 'ตารางงาน ' + best + ' · ' + cc.proc + ' (Start ใกล้ที่สุดของ LCC/RCC)' };
  var t;
  var any = first(rows);
  if (any) return { t: any.t, src: 'sched', label: 'ตารางงาน ' + best + ' · ไม่มี LCC/RCC → ' + any.proc + ' (Start)' };
  t = rows.map(function (r) { return bomDate_(r[6]) || bomDate_(r[5]); }).filter(function (x) { return x != null; })[0];
  return t != null ? { t: t, src: 'sched', label: 'ตารางงาน ' + best + ' · Delivery' } : { t: null, src: 'none', label: 'ตารางงาน ' + best + ' ไม่มีวันที่' };
}

// ── compute ─────────────────────────────────────────────────────────
function bomCompute_() {
  var cfg = bomCfg_(), projs = bomProjects_(), itemsBy = bomItems_(), sched = [];
  try { sched = getSchedules(); } catch (e) { errLog_(e, 'BomBooking:289'); }
  var today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  // auto-close
  if (cfg.autoClose > 0) {
    var s = ss_().getSheetByName(BOM_PROJ_SHEET), closed = [];
    projs.forEach(function (p) {
      if (p.status !== 'active') return;
      var n = bomNeed_(p, sched, cfg);
      if (n.t != null && (today - n.t) / 864e5 > cfg.autoClose) {
        s.getRange(p.row, 7, 1, 3).setValues([['closed', p.imported, nowStr_() + ' (อัตโนมัติ)']]); p.status = 'closed'; p.closed = nowStr_() + ' (อัตโนมัติ)'; closed.push(p.project);
      }
    });
    if (closed.length) audit_([['System', 'ปิดโปรเจกต์ BOM อัตโนมัติ', '', closed.join(', ')]]);
  }
  // Shipment: parts already issued by MF → alert, close after 14 days (BomShip.gs)
  try { bomShipStep_(projs, itemsBy, sched, cfg, today); } catch (e) { console.warn('bomShipStep_', e); }
  var active = projs.filter(function (p) { return p.status === 'active'; });
  var want = {};
  active.forEach(function (p) { p.need = bomNeed_(p, sched, cfg); (itemsBy[p.project] || []).forEach(function (it) { want[ordCodeKey_(it.code)] = 1; }); });
  // onhand (all locations) + descriptions
  // A failed Item stock read used to be swallowed here → every CODE "ไม่พบใน Stock" / ขาด. Now: retry once, then throw
  // (bomSnapBuild_ keeps the last good snapshot and records why).
  var stock = {}, rows = bomStockRows_();
  for (var i = 0; i < rows.length; i++) {
    var pr = rows[i], tb = pr.indexOf('\t'); if (tb < 0) continue;
    var k = ordCodeKey_(pr.substring(0, tb)); if (!want[k]) continue;
    var f = pr.split('\t'), q = saNum_(f[3]), o = stock[k] || (stock[k] = { desc: f[1], unit: f[4], onhand: 0, by: '' });
    if (!o.by && f[7]) o.by = String(f[7]).trim();
    if (q != null) o.onhand = Math.round((o.onhand + q) * 1000) / 1000;
  }
  var stockRows = rows.length; rows = null;
  // incoming = Pending Order not closed (≤ 1 year)
  var inc = {};
  try {
    var b = pendingBundle_(false), txt = b && b.b64 ? Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b.b64), 'application/x-gzip')).getDataAsString() : '';
    txt.split('\n').forEach(function (l) {
      var t2 = l.indexOf('\t'); if (t2 < 0) return;
      var k2 = ordCodeKey_(l.substring(0, t2)); if (!want[k2]) return;
      var g = l.split('\t'); if (ORD_PO_DONE.test(g[4] || '')) return;
      var due = bomDate_(g[9]) || bomDate_(g[7]) || bomDate_(g[6]);
      if (due != null && Math.abs(due - today) > 365 * 864e5) return;
      var qty = Number(g[13]) || 0; if (!(qty > 0)) return;
      (inc[k2] = inc[k2] || []).push({ qty: qty, due: due, pr: g[1], po: g[2], status: g[4] });
    });
  } catch (e) { errLog_(e, 'BomBooking:333'); }
  var sa = {}; try { sa = saSettings_(); } catch (e) { errLog_(e, 'BomBooking:334'); }
  var rt = {}; try { rt = rtMap_(want); } catch (e) { errLog_(e, 'BomBooking:335'); }
  var real = {}; try { real = ltMap_(); } catch (e) { errLog_(e, 'BomBooking:lt'); }
  var fcc = fcCfg_();
  // allocate per code by need date
  var demand = {};
  active.forEach(function (p) { (itemsBy[p.project] || []).forEach(function (it) {
    var k = ordCodeKey_(it.code); (demand[k] = demand[k] || []).push({ p: p, it: it, t: p.need.t });
  }); });
  var res = {}, codes = [];
  Object.keys(demand).forEach(function (k) {
    var st = stock[k] || { desc: '', unit: '', onhand: 0 }, left = Math.max(0, st.onhand);
    var ins = (inc[k] || []).map(function (x) { return { qty: x.qty, due: x.due, pr: x.pr, po: x.po, status: x.status, left: x.qty }; })
      .sort(function (a, b) { return (a.due == null ? 9e15 : a.due) - (b.due == null ? 9e15 : b.due); });
    var dl = demand[k].sort(function (a, b) { return (a.t == null ? 9e15 : a.t) - (b.t == null ? 9e15 : b.t) || String(a.p.project).localeCompare(String(b.p.project)); });
    var booked = 0;
    dl.forEach(function (d) {
      var need = d.it.qty, fromStock = Math.min(left, need); left -= fromStock; need -= fromStock; booked += d.it.qty;
      var onTime = 0, late = 0, eta = null;
      ins.forEach(function (x) {
        if (need <= 0 || x.left <= 0) return;
        if (d.t != null && x.due != null && x.due > d.t) return;      // first pass: in time only
        var u = Math.min(x.left, need); x.left -= u; need -= u; onTime += u; if (x.due != null) eta = Math.max(eta || 0, x.due);
      });
      ins.forEach(function (x) {
        if (need <= 0 || x.left <= 0) return;
        var u = Math.min(x.left, need); x.left -= u; need -= u; late += u; if (x.due != null) eta = Math.max(eta || 0, x.due);
      });
      var stt = need > 0 ? 'short' : late > 0 ? 'late' : onTime > 0 ? 'incoming' : 'ok';
      (res[d.p.project] = res[d.p.project] || []).push({ code: d.it.code, qty: d.it.qty, material: d.it.material || st.desc, type: d.it.type, rated: d.it.rated,
        maker: d.it.maker, remark: d.it.remark, item: d.it.item, pj: unitProjC_(k) ? 1 : 0, unit: st.unit, by: st.by || '', st: stt, fromStock: fromStock, onTime: onTime, late: late, short: Math.max(0, need),
        eta: bomFmt_(eta), known: !!stock[k] });
    });
    var incoming = ins.reduce(function (s2, x) { return s2 + x.qty; }, 0), bal = Math.round((st.onhand + incoming - booked) * 1000) / 1000;
    var mx = sa[k] && sa[k].max != null ? sa[k].max : null;
    var lt = sa[k] && sa[k].lt > 0 ? [sa[k].lt, 'set'] : real[k] ? [real[k], 'real'] : rt[k] ? [rt[k], 'rt'] : [fcc.lt, 'def'], fc = null;
    try { fc = fcCode_(st.onhand, inc[k] || [], dl, sa[k] && sa[k].min != null && !sa[k].notUse ? sa[k].min : null, lt[0], lt[1], today); } catch (e) { console.warn('fcCode_', k, e); }   // Tracking.gs
    codes.push({ code: k, pj: unitProjC_(k) ? 1 : 0, desc: st.desc || (dl[0].it.material || ''), unit: st.unit, by: st.by || '', onhand: st.onhand, incoming: Math.round(incoming * 1000) / 1000,
      booked: Math.round(booked * 1000) / 1000, balance: bal, max: mx, over: mx != null && bal > mx, short: bal < 0, known: !!stock[k],
      fc: fc, projects: dl.map(function (d) { return [d.p.project, d.it.qty]; }), po: (inc[k] || []).slice(0, 5).map(function (x) { return { qty: x.qty, due: bomFmt_(x.due), pr: x.pr, po: x.po, status: x.status }; }) });
  });
  var projects = projs.map(function (p) {
    var its = p.status === 'active' ? (res[p.project] || []) : (itemsBy[p.project] || []).map(function (it) { return { code: it.code, qty: it.qty, material: it.material, type: it.type, rated: it.rated, maker: it.maker, remark: it.remark, item: it.item, pj: unitProjC_(it.code) ? 1 : 0, st: 'closed' }; });
    var c = { ok: 0, incoming: 0, late: 0, short: 0 }; its.forEach(function (x) { if (c[x.st] != null) c[x.st]++; });
    var n = p.need || (p.status === 'active' ? bomNeed_(p, sched, cfg) : { t: null, label: '' });
    return { project: p.project, title: p.title, rev: p.rev, file: p.file, status: p.status, imported: p.imported, closed: p.closed, note: p.note,
      needDate: bomFmt_(n.t), needSrc: n.src || '', needLabel: n.label || '', needManual: p.needManual, daysLeft: n.t != null ? Math.round((n.t - today) / 864e5) : null,
      count: c, total: its.length, items: its, ship: p.ship || null };
  });
  projects.sort(function (a, b) { return (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || (a.daysLeft == null ? 9e9 : a.daysLeft) - (b.daysLeft == null ? 9e9 : b.daysLeft); });
  codes.sort(function (a, b) { return (a.balance - b.balance) || String(a.code).localeCompare(String(b.code)); });
  return { v: BOM_SNAP_VER, projects: projects, codes: codes, cfg: cfg, pjL: unitCfg_().projLetter, built: nowStr_(), stockRows: stockRows, stockTime: (stockInfo_() || {}).time || '', poTime: (poInfo_() || {}).time || '',
    schedTime: (schedSyncInfo_() || {}).time || '' };
}

// ── snapshot (CacheService + sheet BomSnap in Helpdesk_ItemStock) ────
function bomSnapPut_(snap) {
  var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(snap), 'application/json')).getBytes()), parts = [];
  for (var i = 0; i < b64.length; i += BOM_SNAP_CHUNK) parts.push(b64.substring(i, i + BOM_SNAP_CHUNK));
  try { var put = { bom_n: String(parts.length) }; parts.forEach(function (p, i) { put['bom_' + i] = p; }); CacheService.getScriptCache().putAll(put, 21600); } catch (e) { console.warn(e); }
  try {
    var ss = stockSS_(), sh = ss.getSheetByName(BOM_SNAP_SHEET) || ss.insertSheet(BOM_SNAP_SHEET);
    sh.clearContents(); sh.getRange(1, 1, parts.length, 1).setValues(parts.map(function (p) { return [p]; }));
  } catch (e) { console.warn(e); }
  schedProp_('BOM_VER', String(Date.now()));
  __bomBooked = null;
  try { saBump_(); } catch (e) {}                                   // Stock Alert recomputes with the new bookings
  try { CacheService.getScriptCache().remove('rs_flags'); } catch (e) {}
}
// { CODE: { qty: booked by active projects, balance, projects: [[project, qty], …] } } — read from the snapshot (cheap)
var __bomBooked = null;
function bomBooked_() {
  if (__bomBooked) return __bomBooked;
  var m = {}, s = null;
  try { s = bomSnapGet_(); } catch (e) { errLog_(e, 'BomBooking:407'); }
  (s && s.codes || []).forEach(function (c) { if (c.booked > 0) m[c.code] = { qty: c.booked, balance: c.balance, onhand: c.onhand, incoming: c.incoming, projects: c.projects }; });
  return (__bomBooked = m);
}
function bomSnapGet_() {
  var b64 = '';
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get('bom_n') || 0);
    if (n) { var keys = []; for (var i = 0; i < n; i++) keys.push('bom_' + i); var got = c.getAll(keys);
      if (keys.every(function (k) { return got[k] != null; })) b64 = keys.map(function (k) { return got[k]; }).join(''); }
  } catch (e) { errLog_(e, 'BomBooking:417'); }
  if (!b64) {
    try {
      var sh = stockSS_().getSheetByName(BOM_SNAP_SHEET);
      if (sh && sh.getLastRow()) {
        b64 = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(function (r) { return r[0]; }).join('');
        var parts = {}, k = 0; for (var j = 0; j < b64.length; j += BOM_SNAP_CHUNK) parts['bom_' + (k++)] = b64.substring(j, j + BOM_SNAP_CHUNK);
        parts.bom_n = String(k); try { CacheService.getScriptCache().putAll(parts, 21600); } catch (e) {}
      }
    } catch (e) { errLog_(e, 'BomBooking:426'); }
  }
  if (!b64) return null;
  try { return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString()); } catch (e) { return null; }
}
// menu badge: CODEs that are "ไม่พอ" (Onhand + incoming < all bookings) — same rule as the CODE tab filter
function getBomSummary() { apiOnly_();
  return wsCached_('bomsum', ['bom'], '', function () {
    var s = bomSnapGet_() || {}, out = { short: 0, late: 0, projects: 0, ship: 0 };
    (s.codes || []).forEach(function (c) { if (c.short) out.short++; });
    (s.projects || []).forEach(function (p) { if (p.status !== 'active') return; out.projects++; out.late += (p.count && p.count.late) || 0; if (p.ship && p.ship.alert) out.ship++; });
    return out;
  });
}
// Item stock page: what Booking BOM has reserved, per CODE (from the snapshot, cached per BOM version).
// { at, codes: { CODE: { q: booked, on: onhand in all locations, inc: incoming PO, u: unit, d: description, miss: 1 when not in Item stock,
//   p: [[project, qty, need date, status ok|incoming|late|short, 1 when the parts were already issued (Shipment)], …] by need date } } }
function getBomFlags() { apiOnly_();
  return wsCached_('bomflags', ['bom'], '', function () {
    var s = bomSnapGet_() || {}, P = {}, out = { at: s.built || '', codes: {} };
    (s.projects || []).forEach(function (p) {
      if (p.status !== 'active') return;
      var st = {}; (p.items || []).forEach(function (i) { st[ordCodeKey_(i.code)] = i.st; });
      P[p.project] = { need: p.needDate || '', st: st, ship: p.ship && p.ship.alert ? 1 : 0 };
    });
    (s.codes || []).forEach(function (c) {
      if (!(c.booked > 0)) return;
      var o = out.codes[c.code] = { q: c.booked, on: c.onhand, inc: c.incoming, u: c.unit || '', d: c.desc || '',
        p: (c.projects || []).map(function (x) { var p = P[x[0]] || { need: '', st: {}, ship: 0 }; return [x[0], x[1], p.need, p.st[c.code] || '', p.ship]; }) };
      if (!c.known) o.miss = 1;
    });
    return out;
  });
}
// Item stock rows for the calculation. Item stock has data (STOCK_META.rows > 0) but the read failed or came back
// empty → retry straight from the sheet once, then throw instead of booking against an empty stock.
function bomStockRows_() {
  var meta = null; try { meta = stockMeta_(); } catch (e) { errLog_(e, 'BomBooking:443'); }
  var expect = meta && meta.rows > 0, rows = null, err = '';
  for (var n = 0; n < 2; n++) {
    try { rows = stockData_(); } catch (e) { rows = null; err = e && e.message || String(e); }
    if (rows && (rows.length > 1 || !expect)) return rows;
    console.warn('bomStockRows_ try ' + (n + 1) + ': ' + (rows ? rows.length + ' rows' : err));
    _stockMem = null; Utilities.sleep(2000);
  }
  if (!expect) return rows || [];
  throw new Error('อ่าน Item stock ไม่สำเร็จ' + (err ? ' (' + err + ')' : ' (ได้ 0 แถว จาก ' + meta.rows + ')'));
}
// A failed calculation never replaces a good snapshot: the old one stays, with the error shown on the page.
function bomSnapBuild_() {
  var s;
  try { s = bomCompute_(); } catch (e) {
    var msg = e && e.message || String(e), old = null;
    console.warn('bomSnapBuild_', msg);
    try { old = bomSnapGet_(); } catch (e2) {}
    if (old && old.v === BOM_SNAP_VER) { old.err = msg; old.errAt = nowStr_(); old.errT = Date.now(); bomSnapPut_(old); return old; }
    throw e;
  }
  bomSnapPut_(s); return s;
}
// called after Stock / Pending Order / Schedule syncs (only when there are BOM projects)
function bomRefresh_() { if (ss_().getSheetByName(BOM_PROJ_SHEET)) bomSnapBuild_(); }
function bomView_(snap) {
  snap = snap || { projects: [], codes: [] };
  var today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  (snap.projects || []).forEach(function (p) { var t = bomDate_(p.needDate); p.daysLeft = t != null ? Math.round((t - today) / 864e5) : null; });
  return snap;
}

// ── public: everything the page needs (everyone can view; Admin edits) ──
function getBom(token) { apiOnly_();
  var t0 = Date.now(), snap = bomSnapGet_();
  if (snap && snap.v !== BOM_SNAP_VER) snap = null;
  if (snap && snap.err && Date.now() - (snap.errT || 0) > 3e5) { try { snap = bomSnapBuild_(); } catch (e) { errLog_(e, 'BomBooking:479'); } }   // last build failed → retry on open (≤ every 5 min)
  if (!snap) snap = ss_().getSheetByName(BOM_PROJ_SHEET) ? bomSnapBuild_() : { projects: [], codes: [], cfg: bomCfg_() };
  var out = bomView_(snap); out.admin = isAdmin_(token); out.cfg = bomCfg_();
  try { out.exports = bomExpLast_(); } catch (e) { out.exports = {}; }
  perf_('getBom', t0);
  return out;
}

// project-number prefix (PP1034C) → { active: n, closed: [{ project, closed }] } from the snapshot (Stock ช่วยใช้: "โปรเจกต์ปิดแล้ว")
function bomPreState_() {
  var s = null; try { s = bomSnapGet_(); } catch (e) { errLog_(e, 'bomPreState_'); }
  var out = {};
  (s && s.projects || []).forEach(function (p) {
    var k = bomProjPrefix_(p.project), o = out[k] || (out[k] = { active: 0, closed: [] });
    if (p.status === 'active') o.active++; else o.closed.push({ project: p.project, closed: String(p.closed || '').split(' ')[0] });
  });
  return out;
}

// ── public: รายงานปิดโปรเจกต์ — booked / issued by MF (Shipment) / left; By Project stock left; Order Project ──
function getBomCloseout(token, project) { apiOnly_();
  var key = bomKey_(project), p = bomProjects_().filter(function (x) { return x.project === key; })[0];
  if (!p) throw new Error('ไม่พบโปรเจกต์ ' + key);
  var items = bomItems_()[key] || [], snap = null; try { snap = bomSnapGet_(); } catch (e) { errLog_(e, 'closeout snap'); }
  var sp = ((snap && snap.projects) || []).filter(function (x) { return x.project === key; })[0] || {}, ship = sp.ship || null, shipOk = !!ship;
  if (!ship) { try { var m = bomShipMatch_([{ project: key, imported: p.imported, t: null, items: items }]); ship = m && m[key]; shipOk = !!m; } catch (e) { errLog_(e, 'closeout ship'); } }
  var by = (ship && ship.by) || {}, r3 = function (n) { return Math.round(n * 1000) / 1000; }, t = { full: 0, part: 0, none: 0, back: 0 };
  var rows = items.map(function (it) {
    var k = ordCodeKey_(it.code), q = Number(it.qty) || 0, g = Math.max(0, Number(by[k]) || 0), st = g >= q - 1e-9 ? 'full' : g > 0 ? 'part' : 'none';
    t[st]++; var back = r3(Math.max(0, q - g)); if (back > 0) t.back++;
    return { code: it.code, material: it.material || '', qty: q, issued: r3(g), back: back, st: st, pj: unitProjC_(k) ? 1 : 0 };
  });
  var pre = bomProjPrefix_(key);
  var bk = {}; try { bk = bomBooked_(); } catch (e) { errLog_(e, 'closeout booked'); }
  var st = bomStockIdx_(function (k) { return k.indexOf(pre) >= 0 && !bomIs8_(k); }), left = [];
  Object.keys(st).sort().forEach(function (k) {
    var x = st[k], b = bk[k] ? bk[k].qty : 0, free = r3(x.onhand - b); if (!(x.onhand > 0)) return;
    left.push({ code: x.code, desc: x.desc, unit: x.unit, onhand: x.onhand, booked: b, free: Math.max(0, free), loc: x.locs[0] ? x.locs[0].loc : '', by: (bk[k] && bk[k].projects || []).map(function (y) { return y[0]; }) });
  });
  var od = null; try { od = bomOrdersFor_([key])[key]; } catch (e) { errLog_(e, 'closeout orders'); }
  return { project: key, title: p.title, status: p.status, closed: p.closed || '', imported: p.imported, prefix: pre, shipOk: shipOk, last: ship && ship.last || '',
    total: rows.length, t: t, rows: rows, left: left, leftFree: left.filter(function (x) { return x.free > 0; }).length,
    orders: od ? { n: od.n, total: od.total || 0 } : null, stockTime: (stockInfo_() || {}).time || '' };
}

// ── public: Order Project of BOM projects ───────────────────────────
// Pending Order lines whose CODE carries the By Project prefix (project number + C: PP1024D01 → PP1024C,
// PP1043A01 → PP1043C — the same CODEs "Export ใบเบิก By Project" takes) and that were requested by the
// Booking BOM unit (orderBy, default DS13). Each line shows its PR / PO state and how much of that CODE is
// in Item stock now (ready to issue By Project). One pass over Pending Order serves many projects.
function bomOrdersFor_(keys) {
  var by = String(bomCfg_().orderBy || BOM_DEF.orderBy).trim().toUpperCase(), out = {}, P = {};
  keys.forEach(function (key) {
    var pre = bomProjPrefix_(key);
    out[key] = { project: key, prefix: pre, by: by, lines: [], other: 0, n: { pr: 0, po: 0, late: 0, done: 0, cancel: 0, inStock: 0 } };
    if (pre.length >= 4) (P[pre] = P[pre] || []).push(key);
  });
  var pres = Object.keys(P);
  if (!pres.length) return out;
  var today = wsToday_(), cancel = /cancel|ยกเลิก/i, all = [], want = {};
  wsPendingRows_(function (k) { for (var i = 0; i < pres.length; i++) if (k.indexOf(pres[i]) >= 0) return true; return false; }).forEach(function (f) {
    var k = ordCodeKey_(f[0]), mine = String(f[12] || '').trim().toUpperCase() === by, line = null;
    pres.forEach(function (pre) {
      if (k.indexOf(pre) < 0) return;
      P[pre].forEach(function (key) {
        if (!mine) { out[key].other++; return; }
        if (!line) {
          var st0 = String(f[4] || ''), isC = cancel.test(st0), isD = !isC && ORD_PO_DONE.test(st0);
          var st = isC ? 'cancel' : isD ? 'done' : String(f[2] || '').trim() ? 'po' : 'pr', due = bomDate_(f[9]) || bomDate_(f[7]);
          line = { code: f[0], key: k, name: f[5] || '', qty: Number(f[13]) || 0, unit: f[14] || '', pr: f[1] || '', po: f[2] || '', spec: f[3] || '',
            st: st, due: f[9] || f[7] || '', late: (st === 'pr' || st === 'po') && due != null && due < today ? Math.round((today - due) / 864e5) : 0 };
          all.push(line); want[k] = 1;
        }
        out[key].lines.push(line);
      });
    });
  });
  var stk = bomStockIdx_(function (k) { return want[k]; }), rank = { pr: 0, po: 0, done: 1, cancel: 2 };
  all.forEach(function (l) { var s = stk[l.key]; l.onhand = s ? s.onhand : 0; l.loc = s && s.locs[0] ? s.locs[0].loc : ''; });
  keys.forEach(function (key) {
    var o = out[key], seen = {};
    o.lines.forEach(function (l) { o.n[l.st]++; if (l.late) o.n.late++; if (l.onhand > 0 && !seen[l.key]) { seen[l.key] = 1; o.n.inStock++; } });
    o.lines.sort(function (a, b) { return rank[a.st] - rank[b.st] || b.late - a.late || String(a.code).localeCompare(String(b.code)); });
    o.total = o.lines.length; o.lines = o.lines.slice(0, 300);
  });
  all.forEach(function (l) { delete l.key; });
  return out;
}
// one project (e.g. a closed one) · token first, like every cached page call
function getBomProjOrders(token, project) { apiOnly_();
  var key = bomKey_(project);
  return wsCached_('bomord', ['po', 'stock'], key + '|' + bomProjPrefix_(key) + '|' + bomCfg_().orderBy, function () { return bomOrdersFor_([key])[key]; });
}
// every active project at once — the Booking BOM page loads this in the background so a card opens instantly
function getBomOrdersAll(token) { apiOnly_(); return bomOrdersAllC_(); }
function bomOrdersAllC_() {
  return wsCached_('bomordall', ['po', 'stock', 'bom'], String(bomCfg_().orderBy), function () {
    return bomOrdersFor_(bomProjects_().filter(function (p) { return p.status === 'active'; }).map(function (p) { return p.project; }));
  });
}
