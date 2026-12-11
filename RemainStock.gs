/**
 * ═════════════════════════════════════════════════════════════════════
 *  REMAIN STOCK — "Stock ช่วยใช้"  ของค้างนาน / RQN เก่า / ล็อตสุดท้าย → ช่วยกันนำไปใช้ ลดการ Scrap
 *  • ขอบเขต      = Item stock ที่ "ผู้สั่งล่าสุด" (LastOfRequest_By) ตรงกับค่าที่ตั้ง (เริ่มต้น DS13)
 *                  + CODE ที่ Admin ติดป้ายไว้เอง
 *  • ไม่เคลื่อนไหว = เบิกใช้ล่าสุด (LASTSHIPDT จากระบบ Official) นานกว่า N วัน · CODE ที่ไม่มี LASTSHIPDT (ไม่เคยเบิก / ไฟล์ใส่ 0)
 *                  ใช้ประวัติ StockHistory แทน (จำนวนคงเหลือรวมไม่เปลี่ยนมา ≥ N วัน ระบบจดทุกครั้งที่ซิงค์ Stock)
 *  • RQN เก่า     = เลข RQN ล่าสุดเก่ากว่า N ปี (RQNyy-xxxx)
 *  • CODE เลิกใช้  = ACTIVE = 0 ในระบบ Official แต่ยังมีของในคลัง → ควรใช้ให้หมดหรือเคลียร์
 *  • โปรเจกต์ปิด  = CODE By Project (4556PP1034C00701) ของเลขโปรเจกต์ที่ Booking BOM ปิดครบทุกตัวแล้ว แต่ยังมีของ (ไม่ได้จองให้ใคร)
 *  • RQN ใหม่    = สั่งล่าสุด (เลข RQN) ภายใน N ปี → ยังไม่นับ "ไม่เคลื่อนไหว" / "โปรเจกต์ปิด" (เพิ่งสั่ง น่าจะมีแผนใช้) · 0 = ไม่ใช้เกณฑ์นี้
 *  • ป้าย (Admin) = last (ล็อตสุดท้าย/เปลี่ยนรุ่น) · sub (ใช้แทนกันได้ → CODE ใหม่) · skip (ไม่ต้องแจ้ง)
 *  • ราคา / มูลค่า (QTY × LASTCOST) เห็นเฉพาะ Admin
 *  ต้องมี Code.gs, OrderService.gs และ StockAlert.gs (ใช้ helper ร่วมกัน)
 * ═════════════════════════════════════════════════════════════════════
 */
var RS_TAG_SHEET = 'RemainStockTags';
var RS_TAG_HEADER = ['CODE', 'TAG', 'REPLACE_BY', 'USE_BEFORE', 'NOTE', 'UPDATED', 'BY'];
var RS_HIST_SHEET = 'StockHistory';                    // in the Helpdesk_ItemStock workbook
var RS_HIST_HEADER = ['CODE', 'QTY', 'SINCE', 'LAST_SEEN'];
var RS_DEF = { days: 180, rqnYears: 2, freshYears: 1, by: 'DS13' };
// Every item code counts (8-digit stock codes and 16-char job codes such as 3694PP1024C00403)
// except Service codes that start with SV (e.g. SV024355).
var RS_SNAP_VER = 6;   // v6: + fresh (recent RQN → not still / proj) · v5: + pj (By Project CODEs of BOM project numbers — shown once every BOM of that number is closed)                                 // bump when the item filter changes → old snapshots are rebuilt
function rsCodeOk_(k) { k = String(k || ''); return !!k && !/^SV/i.test(k); }
var RS_TAGS = { last: 'ล็อตสุดท้าย / เปลี่ยนรุ่น', sub: 'ใช้แทนกันได้', skip: 'ไม่ต้องแจ้ง' };

function rsCfg_() {
  var c = {}; try { c = JSON.parse(schedProp_('RS_CFG') || '{}') || {}; } catch (e) {}
  var n = function (v, d, lo, hi) { v = Number(v); return isFinite(v) && v >= lo && v <= hi ? Math.round(v) : d; };
  return { days: n(c.days, RS_DEF.days, 1, 3650), rqnYears: n(c.rqnYears, RS_DEF.rqnYears, 0, 20), freshYears: n(c.freshYears, RS_DEF.freshYears, 0, 10),
    by: String(c.by || RS_DEF.by).substring(0, 200) };
}
function saveRemainCfg(token, cfg) { apiOnly_();
  requireAdmin_(token);
  cfg = cfg || {};
  var d = Number(cfg.days), y = Number(cfg.rqnYears), fy = cfg.freshYears == null || cfg.freshYears === '' ? RS_DEF.freshYears : Number(cfg.freshYears), by = String(cfg.by || '').replace(/[^A-Za-z0-9,; ]/g, '').trim();
  if (!(d >= 1 && d <= 3650)) throw new Error('จำนวนวันค้างนานต้องอยู่ระหว่าง 1–3650');
  if (!(y >= 0 && y <= 20)) throw new Error('อายุ RQN ต้องอยู่ระหว่าง 0–20 ปี (0 = ไม่ใช้เกณฑ์นี้)');
  if (!(fy >= 0 && fy <= 10)) throw new Error('RQN ใหม่ต้องอยู่ระหว่าง 0–10 ปี (0 = ไม่ใช้เกณฑ์นี้)');
  if (!by) throw new Error('ต้องระบุผู้สั่งอย่างน้อย 1 ราย เช่น DS13');
  var c = { days: Math.round(d), rqnYears: Math.round(y), freshYears: Math.round(fy), by: by };
  schedProp_('RS_CFG', JSON.stringify(c));
  audit_([['Admin', 'ตั้งค่า Stock ช่วยใช้', '', 'ค้าง ≥ ' + c.days + ' วัน · RQN ≥ ' + c.rqnYears + ' ปี · RQN ใหม่ < ' + c.freshYears + ' ปี · ผู้สั่ง ' + c.by]]);
  try { rsSnapBuild_(); } catch (e) { console.warn(e); }   // new thresholds → refresh the list now
  return c;
}

// ── tags (main spreadsheet) ─────────────────────────────────────────
function rsTagSheet_() {
  var s = ss_().getSheetByName(RS_TAG_SHEET);
  if (!s) { s = ss_().insertSheet(RS_TAG_SHEET); s.getRange(1, 1, 1, RS_TAG_HEADER.length).setValues([RS_TAG_HEADER]).setFontWeight('bold'); s.setFrozenRows(1); }
  return s;
}
function rsTags_() {
  var s = ss_().getSheetByName(RS_TAG_SHEET), out = {};
  if (!s || s.getLastRow() < 2) return out;
  s.getRange(2, 1, s.getLastRow() - 1, RS_TAG_HEADER.length).getDisplayValues().forEach(function (r, i) {
    var k = ordCodeKey_(r[0]); if (!k || !RS_TAGS[r[1]]) return;
    out[k] = { row: i + 2, tag: r[1], replaceBy: r[2], useBefore: r[3], note: r[4], updated: r[5] };
  });
  return out;
}
// tag = 'last' | 'sub' | 'skip' | '' (remove)
function saveRemainTag(token, code, t) { apiOnly_();
  requireAdmin_(token);
  t = t || {};
  var k = ordCodeKey_(code), tag = String(t.tag || '');
  if (!k || k.length > 40) throw new Error('CODE ไม่ถูกต้อง');
  if (!rsCodeOk_(k)) throw new Error('Stock ช่วยใช้ ไม่รองรับ CODE ที่ขึ้นต้นด้วย SV (รหัส Service ไม่นำมาคิด)');
  if (tag && !RS_TAGS[tag]) throw new Error('ป้ายไม่ถูกต้อง');
  var useBefore = String(t.useBefore || '').trim();
  if (useBefore && !/^\d{2}\/\d{2}\/\d{4}$/.test(useBefore)) throw new Error('วันที่ควรใช้ให้หมดก่อน ต้องเป็นรูปแบบ วว/ดด/ปปปป');
  var ok = withLock_(function () {
    var s = rsTagSheet_(), cur = rsTags_()[k];
    var row = [k, tag, ordStr_(t.replaceBy, 40).toUpperCase().replace(/\s+/g, ''), useBefore, ordStr_(t.note, 300), nowStr_(), 'Admin'];
    if (!tag) { if (cur) s.deleteRow(cur.row); }
    else if (cur) writeText_(s, cur.row, 1, row);
    else writeText_(s, s.getLastRow() + 1, 1, row);
    audit_([['Admin', tag ? 'ติดป้าย Stock ช่วยใช้: ' + RS_TAGS[tag] : 'ลบป้าย Stock ช่วยใช้', k, row[2] ? '→ ' + row[2] : '']]);
    CacheService.getScriptCache().remove('rs_flags');
    return true;
  });
  try { rsSnapBuild_(); } catch (e) { console.warn(e); }   // tags change which items are listed
  return ok;
}

// ── history: when did each CODE's total quantity last change? (Helpdesk_ItemStock → StockHistory) ──
// Called after every successful Stock sync. One row per CODE, so it stays small.
function rsTrack_(rows) {
  var tot = {};
  rows.forEach(function (r) { var k = ordCodeKey_(r[0]); if (!k) return; var q = Number(r[3]); tot[k] = Math.round(((tot[k] || 0) + (isFinite(q) ? q : 0)) * 1000) / 1000; });
  var ss = stockSS_(), sh = ss.getSheetByName(RS_HIST_SHEET) || ss.insertSheet(RS_HIST_SHEET), today = ordToday_(), old = {};
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().forEach(function (r) { if (r[0]) old[r[0]] = r; });
  try { if (typeof wsLogChanges_ === 'function') wsLogChanges_(ss, old, tot); } catch (e) { console.warn('wsLogChanges_', e); }   // Workspace.gs: history for the CODE panel
  var out = Object.keys(tot).sort().map(function (k) {
    var o = old[k], q = String(tot[k]);
    return [k, q, o && o[1] === q && o[2] ? o[2] : today, today];
  });
  var all = [RS_HIST_HEADER].concat(out);
  sh.clearContents(); fitCols_(sh, 4);
  if (sh.getMaxRows() < all.length) sh.insertRowsAfter(sh.getMaxRows(), all.length - sh.getMaxRows());
  var rg = sh.getRange(1, 1, all.length, 4); rg.setNumberFormat('@'); rg.setValues(all);
  sh.setFrozenRows(1);
  if (!schedProp_('RS_HIST_START')) schedProp_('RS_HIST_START', today);
  try { rsMeasure_(ss, tot, rows); } catch (e) { console.warn('rsMeasure_', e); }
}
// Compare the flagged list remembered at the previous sync with today's totals:
// every decrease of a flagged CODE = stock put to use instead of scrap → RemainStockSaved.
// Then remember today's flagged list (sheet RemainStockPrev in Helpdesk_ItemStock).
var RS_PREV_SHEET = 'RemainStockPrev', RS_SAVED_SHEET = 'RemainStockSaved';
var RS_SAVED_HEADER = ['DATE', 'CODE', 'DESC', 'QTY_USED', 'UNIT', 'VALUE', 'WHY'];
function rsMeasure_(ss, tot, rows) {
  var prevSh = ss.getSheetByName(RS_PREV_SHEET) || ss.insertSheet(RS_PREV_SHEET), today = ordToday_(), used = [];
  var newFmt = prevSh.getLastColumn() >= 7;            // a list written by the old rule (6 columns, open projects included) is not compared once
  if (newFmt && prevSh.getLastRow() > 1) prevSh.getRange(2, 1, prevSh.getLastRow() - 1, 7).getDisplayValues().forEach(function (r) {
    var k = r[0], q0 = Number(r[1]), q1 = tot[k] || 0, c = Number(r[2]) || 0, bk = Number(r[6]) || 0;
    var u = Math.min(q0 - q1, q0 - bk);                    // stock booked for a project is not "ช่วยใช้" when it is issued
    if (k && u > 0) used.push([today, k, r[3], String(Math.round(u * 1000) / 1000), r[4], String(Math.round(u * c * 100) / 100), r[5]]);
  });
  if (used.length) {
    var agg = rsSavedAgg_();                          // read the tally before the new rows are added
    var sv = rsSheet_(RS_SAVED_SHEET, RS_SAVED_HEADER);
    var rg = sv.getRange(sv.getLastRow() + 1, 1, used.length, RS_SAVED_HEADER.length); rg.setNumberFormat('@'); rg.setValues(used);
    rsSavedAdd_(agg, used);
    rsCloseClaims_(used.map(function (u) { return u[1]; }));
  }
  var snap = rsCompute_(rows.map(function (r) { return r[STOCK_W - 1]; }), true);   // packed column (K)
  rsSnapPut_(snap);                                   // the page reads this instead of recomputing
  // remember only what the page lists today (rsView_): a By Project CODE of a project that is still open, or stock fully
  // booked for a project, is not "Stock ช่วยใช้" — issuing it later is normal production, not stock saved from scrap
  var cur = rsView_(snap, true).items.filter(function (x) { return !x.skip; })
    .map(function (x) { return [x.key, String(x.qty), String(x.cost || 0), x.desc || '', x.unit || '', (x.why || []).join(','), String(x.booked || 0)]; });
  var all = [['CODE', 'QTY', 'COST', 'DESC', 'UNIT', 'WHY', 'BOOKED']].concat(cur);
  prevSh.clearContents();
  var rg2 = prevSh.getRange(1, 1, all.length, 7); rg2.setNumberFormat('@'); rg2.setValues(all);
}
function rsSheet_(name, header) {
  var s = ss_().getSheetByName(name);
  if (!s) { s = ss_().insertSheet(name); s.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold'); s.setFrozenRows(1); }
  return s;
}
// Running tally of RemainStockSaved (Script property RS_SAVED_AGG) so the page never reads the whole log:
// { m: { 'MM/yyyy': [items, value] }, all: [items, value], recent: [last 10 rows] }
// one-time repair (RS_FIX_PJ): before 02/12/2026 every By Project CODE of a project in Booking BOM was remembered, even while
// the project was open, so issuing it for production was logged as "ถูกนำไปใช้". Those rows have no reason (WHY empty) and
// their project is not closed: remove them and rebuild the tally.
function rsFixPj_() {
  if (schedProp_('RS_FIX_PJ')) return 0;
  var n = 0;
  withLock_(function () {
    var s = ss_().getSheetByName(RS_SAVED_SHEET), W = RS_SAVED_HEADER.length, pre = {};
    try { pre = bomPreState_(); } catch (e) { errLog_(e, 'rsFixPj_'); return; }
    if (s && s.getLastRow() > 1) {
      var rows = s.getRange(2, 1, s.getLastRow() - 1, W).getDisplayValues();
      var keep = rows.filter(function (r) {
        var k = ordCodeKey_(r[1]), pm = /PP\d{4}[A-Z]/.exec(k), ps = pm && pre[pm[0]];
        var bad = !String(r[6] || '').trim() && unitProjC_(k) && !(ps && !ps.active && ps.closed.length);
        if (bad) n++; return !bad;
      });
      if (n) { s.getRange(2, 1, rows.length, W).clearContent(); if (keep.length) { var rg = s.getRange(2, 1, keep.length, W); rg.setNumberFormat('@'); rg.setValues(keep); } }
    }
    schedProp_('RS_SAVED_AGG', null);                                       // rebuilt from the log on the next read
    schedProp_('RS_FIX_PJ', nowStr_() + ' · ' + n);
    if (n) audit_([['System', 'Stock ช่วยใช้: ลบรายการ "ถูกนำไปใช้" ที่นับผิด (CODE By Project ของโปรเจกต์ที่ยังไม่ปิด)', '', n + ' แถว']]);
  });
  return n;
}
function rsSavedAgg_() {
  var a = null; try { a = JSON.parse(schedProp_('RS_SAVED_AGG') || 'null'); } catch (e) {}
  if (a && a.all) return a;
  a = { m: {}, all: [0, 0], recent: [] };                 // first time: build once from the log
  var s = ss_().getSheetByName(RS_SAVED_SHEET);
  if (s && s.getLastRow() > 1) rsSavedAdd_(a, s.getRange(2, 1, s.getLastRow() - 1, RS_SAVED_HEADER.length).getDisplayValues(), true);
  schedProp_('RS_SAVED_AGG', JSON.stringify(a));
  return a;
}
function rsSavedAdd_(a, rows, noSave) {
  rows.forEach(function (r) {
    var v = Number(r[5]) || 0, mm = String(r[0]).slice(3), m = a.m[mm] || (a.m[mm] = [0, 0]);
    m[0]++; m[1] = Math.round((m[1] + v) * 100) / 100; a.all[0]++; a.all[1] = Math.round((a.all[1] + v) * 100) / 100;
    a.recent.unshift([r[0], r[1], String(r[2]).substring(0, 60), r[3], r[4], v]);
  });
  a.recent = a.recent.slice(0, 10);
  if (!noSave) schedProp_('RS_SAVED_AGG', JSON.stringify(a));
}
function rsSavedSummary_(admin) {
  var a = rsSavedAgg_(), now = new Date(), mm = ('0' + (now.getMonth() + 1)).slice(-2) + '/' + now.getFullYear(), m = a.m[mm] || [0, 0];
  return { month: { items: m[0], value: admin ? Math.round(m[1]) : null }, all: { items: a.all[0], value: admin ? Math.round(a.all[1]) : null },
    recent: a.recent.map(function (r) { return { date: r[0], code: r[1], desc: r[2], qty: r[3], unit: r[4], value: admin ? Number(r[5]) || 0 : null }; }) };
}

// ── category names for the first 4 digits of a CODE (sheet RemainStockGroups: CODE4, NAME) ──
var RS_GROUP_SHEET = 'RemainStockGroups';
function rsGroups_() {
  var s = ss_().getSheetByName(RS_GROUP_SHEET), out = {};
  if (s && s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) {
    var k = String(r[0]).trim(); if (/^\d{4}$/.test(k) && String(r[1]).trim()) out[k] = String(r[1]).trim();
  });
  return out;
}
// map = { '1001': 'Bolt & Nut', ... } — replaces the whole list (empty name = remove)
function saveRemainGroups(token, map) { apiOnly_();
  requireAdmin_(token);
  var rows = Object.keys(map || {}).filter(function (k) { return /^\d{4}$/.test(k) && String(map[k] || '').trim(); }).sort()
    .map(function (k) { return [k, ordStr_(map[k], 80).replace(/[\r\n]+/g, ' ').trim()]; });
  if (rows.length > 2000) throw new Error('ตั้งชื่อหมวดได้สูงสุด 2,000 หมวด');
  return withLock_(function () {
    var s = rsSheet_(RS_GROUP_SHEET, ['CODE4', 'NAME']);
    if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, 2).clearContent();
    if (rows.length) { var rg = s.getRange(2, 1, rows.length, 2); rg.setNumberFormat('@'); rg.setValues(rows); }
    dataBump_('RS_VER');
    audit_([['Admin', 'ตั้งชื่อหมวด Stock ช่วยใช้ (4 หลักแรก)', '', rows.length + ' หมวด']]);
    return rsGroups_();
  });
}
function rsGroupLabel_(k, names) { return names && names[k] ? k + ' — ' + names[k] : k; }
// public: the category names (first 4 digits of a CODE) — Booking BOM's catalogue groups Item stock by them. Cached by RS_VER.
function getCodeGroups() { apiOnly_();
  var C = CacheService.getScriptCache(), key = 'rsgrp_' + String(schedProp_('RS_VER') || '0').replace(/[^\w]/g, '').substring(0, 30), hit = C.get(key);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var g = rsGroups_(); try { C.put(key, JSON.stringify(g), 21600); } catch (e) {}
  return g;
}

// ── "ฉันจะนำไปใช้" claims ────────────────────────────────────────────
var RS_CLAIM_SHEET = 'RemainStockClaims';
var RS_CLAIM_HEADER = ['ID', 'CODE', 'QTY', 'NAME', 'PURPOSE', 'CREATED', 'STATUS', 'CLOSED'];
function rsClaims_(openOnly) {
  var s = ss_().getSheetByName(RS_CLAIM_SHEET), out = {};
  if (!s || s.getLastRow() < 2) return out;
  s.getRange(2, 1, s.getLastRow() - 1, RS_CLAIM_HEADER.length).getDisplayValues().forEach(function (r, i) {
    if (!r[0] || (openOnly && r[6] !== 'open')) return;
    (out[r[1]] = out[r[1]] || []).push({ id: r[0], row: i + 2, qty: r[2], name: r[3], purpose: r[4], created: r[5], status: r[6] });
  });
  return out;
}
function claimRemain(code, c) { apiOnly_();
  c = c || {};
  var k = ordCodeKey_(code), name = ordStr_(c.name, 60).trim(), purpose = ordStr_(c.purpose, 200).trim(), qty = ordStr_(c.qty, 12).replace(/[^0-9.]/g, '');
  if (!k) throw new Error('CODE ไม่ถูกต้อง');
  if (!name) throw new Error('กรุณากรอกชื่อผู้จะนำไปใช้');
  if (!purpose) throw new Error('กรุณาระบุงาน / โปรเจกต์ที่จะนำไปใช้');
  var rc = CacheService.getScriptCache(), rk = 'rs_cl_' + name.toLowerCase(), n = Number(rc.get(rk) || 0);
  if (n >= 20) throw new Error('จองถี่เกินไป กรุณารอสักครู่');
  return withLock_(function () {
    var s = rsSheet_(RS_CLAIM_SHEET, RS_CLAIM_HEADER), id = 'RS' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10);
    writeText_(s, s.getLastRow() + 1, 1, [id, k, qty, name, purpose, nowStr_(), 'open', '']);
    rc.put(rk, String(n + 1), 3600); dataBump_('RS_VER');
    audit_([['User: ' + name, 'จองใช้ Stock ช่วยใช้', k, (qty ? qty + ' · ' : '') + purpose]]);
    return rsClaims_(true);
  });
}
// status: 'done' | 'cancel'  (Admin)
function closeRemainClaim(token, id, status) { apiOnly_();
  requireAdmin_(token);
  if (status !== 'done' && status !== 'cancel') throw new Error('สถานะไม่ถูกต้อง');
  return withLock_(function () {
    var all = rsClaims_(true), hit = null;
    Object.keys(all).forEach(function (k) { all[k].forEach(function (x) { if (x.id === id) hit = x; }); });
    if (!hit) throw new Error('ไม่พบรายการจอง ' + id);
    ss_().getSheetByName(RS_CLAIM_SHEET).getRange(hit.row, 7, 1, 2).setValues([[status, nowStr_()]]); dataBump_('RS_VER');
    audit_([['Admin', status === 'done' ? 'ปิดรายการจอง (นำไปใช้แล้ว)' : 'ยกเลิกรายการจอง', id, '']]);
    return rsClaims_(true);
  });
}
function rsCloseClaims_(codes) {                      // stock went down → open claims on that CODE are done
  var want = {}; codes.forEach(function (k) { want[k] = 1; });
  var s = ss_().getSheetByName(RS_CLAIM_SHEET); if (!s) return;
  var all = rsClaims_(true), t = nowStr_();
  Object.keys(all).forEach(function (k) { if (want[k]) all[k].forEach(function (x) { s.getRange(x.row, 7, 1, 2).setValues([['done', t]]); }); });
}

// ── for the duplicate-order popup: substitutable / leftover stock for the CODEs being ordered ──
function rsForOrder_(keys) {
  var want = {}, out = {}; keys.forEach(function (k) { want[k] = 1; });
  var snap; try { snap = rsSnap_(); } catch (e) { return out; }
  rsView_(snap, false).items.forEach(function (x) {
    if (x.skip) return;
    var target = x.replaceBy && want[x.replaceBy] ? x.replaceBy : want[x.key] ? x.key : '';
    if (!target) return;
    (out[target] = out[target] || []).push({ code: x.code, desc: x.desc, qty: x.qty, unit: x.unit, why: x.why, self: target === x.key,
      useBefore: x.tag && x.tag.useBefore || '' });
  });
  return out;
}
function rsHist_(want) {
  var out = {};
  try {
    var sh = stockSS_().getSheetByName(RS_HIST_SHEET);
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues().forEach(function (r) { if (want[r[0]]) out[r[0]] = r[2]; });
  } catch (e) { errLog_(e, 'RemainStock:261'); }
  return out;
}
function rsDays_(dmy) {
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(dmy || ''));
  if (!m) return null;
  var now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.round((t0 - new Date(+m[3], +m[2] - 1, +m[1]).getTime()) / 864e5));
}
// "ไม่เคลื่อนไหว" (still, days): from the last issue in the Official system (LASTSHIPDT → lastUsed) when the file has one,
// otherwise from this system's own history (since = total quantity unchanged since). stillSrc = 'ship' | 'hist'
function rsStill_(x) {
  var d = rsDays_(x.lastUsed);
  if (d != null) { x.still = d; x.stillSrc = 'ship'; } else { x.still = rsDays_(x.since); x.stillSrc = x.still != null ? 'hist' : ''; }
  delete x.idle;
  return x;
}
// "6 ปี 28 วัน" — calendar years / months / days from the date the count starts (lastUsed or since) to today
function rsYmd_(x) {
  if (!x) return '-';
  if (x.stillSrc !== 'ship' || x.still == null) return 'ไม่พบประวัติการเบิก';   // no LASTSHIPDT in the file
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String((x.stillSrc === 'ship' ? x.lastUsed : x.since) || '')), y, mo, d;
  if (m) {
    var a = new Date(+m[3], +m[2] - 1, +m[1]), n = new Date(), b = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    if (a > b) return '0 วัน';
    y = b.getFullYear() - a.getFullYear(); mo = b.getMonth() - a.getMonth(); d = b.getDate() - a.getDate();
    if (d < 0) { mo--; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); }
    if (mo < 0) { y--; mo += 12; }
  } else { y = Math.floor(x.still / 365); mo = Math.floor(x.still % 365 / 30); d = x.still % 365 % 30; }
  var p = []; if (y) p.push(y + ' ปี'); if (mo) p.push(mo + ' เดือน'); if (d || !p.length) p.push(d + ' วัน');
  return p.join(' ');
}
// ordered recently (latest RQN younger than freshYears; RQN carries only the year) → likely to be used soon, not leftover yet
function rsFresh_(x, cfg) { return cfg.freshYears > 0 && x.rqnAge != null && x.rqnAge < cfg.freshYears; }
function rsRqnYear_(rqn) { var m = /RQN\s*(\d{2})\s*-/i.exec(String(rqn || '')); return m ? 2000 + Number(m[1]) : null; }

// ── snapshot: the full (Admin) list computed at Stock sync / tag or setting change ──
// Stored gzip+base64 in CacheService (fast) and in sheet RemainStockSnap of Helpdesk_ItemStock (survives cache expiry).
var RS_SNAP_SHEET = 'RemainStockSnap', RS_SNAP_CHUNK = 40000;
function rsSnapPut_(snap) {
  var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(snap), 'application/json')).getBytes()), parts = [];
  for (var i = 0; i < b64.length; i += RS_SNAP_CHUNK) parts.push(b64.substring(i, i + RS_SNAP_CHUNK));
  try {
    var c = CacheService.getScriptCache(), put = { rss_n: String(parts.length) };
    parts.forEach(function (p, i) { put['rss_' + i] = p; });
    c.putAll(put, 21600);
  } catch (e) { console.warn('rsSnap cache', e); }
  try {
    var ss = stockSS_(), sh = ss.getSheetByName(RS_SNAP_SHEET) || ss.insertSheet(RS_SNAP_SHEET);
    sh.clearContents();
    sh.getRange(1, 1, parts.length, 1).setValues(parts.map(function (p) { return [p]; }));
  } catch (e) { console.warn('rsSnap sheet', e); }
  CacheService.getScriptCache().remove('rs_flags');
  dataBump_('RS_VER');
}
function rsSnapGet_() {
  var b64 = '';
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get('rss_n') || 0);
    if (n) { var keys = []; for (var i = 0; i < n; i++) keys.push('rss_' + i); var got = c.getAll(keys);
      if (keys.every(function (k) { return got[k] != null; })) b64 = keys.map(function (k) { return got[k]; }).join(''); }
  } catch (e) { errLog_(e, 'RemainStock:320'); }
  if (!b64) {
    try {
      var sh = stockSS_().getSheetByName(RS_SNAP_SHEET);
      if (sh && sh.getLastRow()) { b64 = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(function (r) { return r[0]; }).join('');
        var cc = CacheService.getScriptCache(), parts = {}, k = 0;               // re-prime the cache
        for (var j = 0; j < b64.length; j += RS_SNAP_CHUNK) parts['rss_' + (k++)] = b64.substring(j, j + RS_SNAP_CHUNK);
        parts.rss_n = String(k); try { cc.putAll(parts, 21600); } catch (e) {} }
    } catch (e) { errLog_(e, 'RemainStock:328'); }
  }
  if (!b64) return null;
  try { var o = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString()); return o && o.v === RS_SNAP_VER ? o : null; } catch (e) { return null; }
}
function rsSnapBuild_() {
  var rows = []; try { rows = stockData_(); } catch (e) { errLog_(e, 'RemainStock:334'); }
  var snap = rsCompute_(rows, true); snap.v = RS_SNAP_VER; rsSnapPut_(snap); return snap;
}
function rsSnap_() { return rsSnapGet_() || rsSnapBuild_(); }
// per-viewer copy: refresh the day counters, strip prices for non-Admin, sort
function rsView_(snap, admin, money) {
  if (money === undefined) money = admin;
  var cfg = rsCfg_(), total = 0, bk = {};
  try { bk = bomBooked_(); } catch (e) { errLog_(e, 'RemainStock:341'); }                          // Booking BOM: reserved stock is not leftover
  var pre = {}; try { pre = bomPreState_(); } catch (e) { errLog_(e, 'RemainStock:pre'); }
  var items = (snap && snap.items || []).map(function (x) {
    var B = bk[x.key];
    if (B && B.qty >= x.qty) return null;                         // fully booked by projects → not "ช่วยใช้"
    var y = {}; Object.keys(x).forEach(function (k) { y[k] = x[k]; }); y.why = (x.why || []).slice();
    var fresh = rsFresh_(x, cfg);
    if (x.pj && !fresh) { var ps = pre[x.pj]; if (ps && !ps.active && ps.closed.length) { y.why.push('proj'); y.projClosed = ps.closed.slice(0, 3); } }
    if (B) { y.booked = B.qty; y.bookedBy = B.projects; y.value = Math.round((x.qty - B.qty) * (x.cost || 0) * 100) / 100; }
    rsStill_(y);
    if (fresh) { y.fresh = true; y.why = y.why.filter(function (w) { return w !== 'still'; }); }
    else if (y.still != null && y.still >= cfg.days && y.why.indexOf('still') < 0) y.why.unshift('still');
    if (!y.why.length && !y.skip) return null;                    // a By Project CODE whose project is still open
    if (!y.skip) total += y.value || 0;
    if (!money) { delete y.cost; delete y.value; } if (!admin) delete y.rqn;
    return y;
  }).filter(Boolean);
  items.sort(function (a, b) { return money ? (b.value - a.value) : ((b.still || 0) - (a.still || 0) || (b.rqnAge || 0) - (a.rqnAge || 0)); });
  return { items: items, cfg: cfg, admin: admin, money: money, histStart: schedProp_('RS_HIST_START') || '', total: money ? Math.round(total) : null,
    stockTime: (stockInfo_() || {}).time || '' };
}

// ── the list ────────────────────────────────────────────────────────
function getRemainStock(token) { apiOnly_();
  var t0 = Date.now(), admin = isAdmin_(token), money = admin || priceOk_('remain', token);
  var out = rsView_(rsSnap_(), admin, money);
  out.claims = rsClaims_(true);
  out.groups = rsGroups_();
  try { rsFixPj_(); } catch (e) { errLog_(e, 'rsFixPj_'); }
  out.saved = rsSavedSummary_(money);
  perf_('getRemainStock', t0);
  return out;
}
// rows = packed Item-stock rows ("ITEMNO\tDESC\t…" strings)
function rsCompute_(rows, admin) {
  var cfg = rsCfg_(), isBy = saByMatch_(cfg.by), tags = rsTags_(), items = {};
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i]; if (!p) continue;
    var f = p.split('\t'), k = ordCodeKey_(f[0]);
    if (!rsCodeOk_(k) || !(isBy(f[7]) || tags[k])) continue;
    var q = saNum_(f[3]), c = saNum_(f[8]);
    var it = items[k] || (items[k] = { code: f[0], desc: f[1], comment: f[2], unit: f[4], qty: 0, locs: [], cost: 0, rqn: '', by: f[7], lu: '', on: 0, off: 0 });
    if (f[10] && f[10] > it.lu) it.lu = f[10];
    if (f[11] === '0') it.off++; else if (f[11] === '1') it.on++;
    if (q != null) it.qty += q;
    it.locs.push([f[5] || '-', q == null ? '' : q]);
    if (c != null && c > it.cost) it.cost = c;
    if (f[9] && String(f[9]) > String(it.rqn)) it.rqn = f[9];
    if (!it.unit && f[4]) it.unit = f[4];
    if (isBy(f[7])) it.by = f[7];
  }
  var want = {}; Object.keys(items).forEach(function (k) { want[k] = 1; });
  var hist = rsHist_(want), year = new Date().getFullYear(), out = [], total = 0, start = schedProp_('RS_HIST_START') || '';
  var cs = {}; try { if (typeof csAll_ === 'function') cs = csAll_(false); } catch (e) { errLog_(e, 'RemainStock:388'); }
  var bomPre = {}; try { bomProjects_().forEach(function (p) { bomPre[bomProjPrefix_(p.project)] = 1; }); } catch (e) { errLog_(e, 'RemainStock:pj'); }   // ทะเบียน CODE เลิกใช้: leftover stock → consider scrap
  Object.keys(items).forEach(function (k) {
    var it = items[k], tg = tags[k] || null;
    it.qty = Math.round(it.qty * 1000) / 1000;
    if (!(it.qty > 0)) return;
    it.since = hist[k] || '';
    var ry = rsRqnYear_(it.rqn); it.rqnAge = ry ? year - ry : null;
    it.lastUsed = stockLuDmy_(it.lu); it.inactive = it.off > 0 && !it.on;
    delete it.lu; delete it.on; delete it.off;
    rsStill_(it);
    var why = [];
    if (it.inactive || (cs[k] && cs[k].level === 'off')) why.push('off');
    it.fresh = rsFresh_(it, cfg);
    if (it.still != null && it.still >= cfg.days && !it.fresh) why.push('still');
    if (cfg.rqnYears > 0 && it.rqnAge != null && it.rqnAge >= cfg.rqnYears) why.push('rqn');
    if (tg && (tg.tag === 'last' || tg.tag === 'sub')) why.push(tg.tag);
    it.skip = !!(tg && tg.tag === 'skip');
    var pm = /PP\d{4}[A-Z]/.exec(k); if (pm && unitProjC_(k) && bomPre[pm[0]] && !it.fresh) it.pj = pm[0];   // "โปรเจกต์ปิด" is decided per view (rsView_)
    if (!why.length && !it.skip && !it.pj) return;
    it.why = why; it.key = k; it.len = k.length;
    if (tg) it.tag = { tag: tg.tag, replaceBy: tg.replaceBy, useBefore: tg.useBefore, note: tg.note };
    if (tg && tg.replaceBy) it.replaceBy = tg.replaceBy;
    it.value = Math.round(it.qty * it.cost * 100) / 100;
    if (!it.skip) total += it.value;
    if (!admin) { delete it.cost; delete it.value; delete it.rqn; }
    out.push(it);
  });
  out.sort(function (a, b) { return admin ? (b.value - a.value) : ((b.still || 0) - (a.still || 0) || (b.rqnAge || 0) - (a.rqnAge || 0)); });
  return { items: out, cfg: cfg, admin: admin, histStart: start, total: admin ? Math.round(total) : null,
    stockTime: (stockInfo_() || {}).time || '' };
}

// small public map for badges in Item stock: { CODE: 'last' | 'sub' | 'old' }
function getRemainFlags() { apiOnly_();
  var c = CacheService.getScriptCache(), hit = c.get('rs_flags');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var m = {};
  try { rsView_(rsSnap_(), false).items.forEach(function (x) { if (!x.skip) m[x.key] = x.why.indexOf('last') >= 0 ? 'last' : x.why.indexOf('sub') >= 0 ? 'sub' : 'old'; }); } catch (e) { errLog_(e, 'RemainStock:423'); }
  try { c.put('rs_flags', JSON.stringify(m), 3600); } catch (e) {}
  return m;
}

// ── PDF report ──────────────────────────────────────────────────────
// opt = { group: 'prefix4' | 'length' | 'none', scope: 'all' | '8' | '16', why: 'all' | 'still' | 'rqn' | 'last' | 'sub',
//         claims: true/false (show only items without a claim) }
// Everyone can export; cost / value columns appear only for Admin (same data the page gets).
function exportRemainReport(token, opt) { apiOnly_();
  var t0 = Date.now(); opt = opt || {};
  var d = getRemainStock(token), admin = d.admin, claims = d.claims || {};
  var group = { prefix4: 1, length: 1, none: 1 }[opt.group] ? opt.group : 'prefix4';
  var list = d.items.filter(function (x) {
    if (x.skip) return false;
    if (opt.scope === '8' && x.len !== 8) return false;
    if (opt.scope === '16' && x.len !== 16) return false;
    if (opt.why && opt.why !== 'all' && (x.why || []).indexOf(opt.why) < 0) return false;
    if (opt.unclaimed && claims[x.key]) return false;
    if (opt.prefix && x.key.substring(0, 4) !== opt.prefix) return false;
    return true;
  });
  var names = d.groups || {};
  var keyOf = function (x) { return group === 'prefix4' ? rsGroupLabel_(x.key.substring(0, 4), names) : group === 'length' ? (x.len === 8 ? 'CODE 8 หลัก' : x.len === 16 ? 'CODE 16 หลัก' : 'CODE ' + x.len + ' หลัก') : 'ทุกรายการ'; };
  var groups = {}, order = [];
  list.forEach(function (x) { var k = keyOf(x); if (!groups[k]) { groups[k] = { name: k, items: [], value: 0, qtyItems: 0, oldest: 0, claimed: 0 }; order.push(k); }
    var g = groups[k]; g.items.push(x); g.value += x.value || 0; g.oldest = Math.max(g.oldest, x.stillSrc === 'ship' ? x.still || 0 : 0); if (claims[x.key]) g.claimed++; });
  order.sort(function (a, b) { return admin ? groups[b].value - groups[a].value : String(a).localeCompare(String(b)); });
  var WHY = { still: 'ไม่เคลื่อนไหว', rqn: 'RQN เก่า', off: 'CODE เลิกใช้', proj: 'โปรเจกต์ปิดแล้ว', last: 'ล็อตสุดท้าย', sub: 'ใช้แทนได้' };
  var fmt = function (n) { return n == null || n === '' ? '-' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
  var money = function (n) { return '฿' + Number(Math.round(n || 0)).toLocaleString('en-US'); };
  var cnt = function (w) { return list.filter(function (x) { return (x.why || []).indexOf(w) >= 0; }).length; };
  var total = list.reduce(function (s, x) { return s + (x.value || 0); }, 0);
  var claimedN = list.filter(function (x) { return claims[x.key]; }).length;
  var scopeTxt = { all: 'ทุกความยาว CODE', '8': 'CODE 8 หลัก', '16': 'CODE 16 หลัก' }[opt.scope] || 'ทุกความยาว CODE';
  var groupTxt = { prefix4: 'แบ่งหมวดตาม CODE 4 หลักแรก', length: 'แบ่งตามความยาว CODE (8 / 16 หลัก)', none: 'ไม่แบ่งหมวด' }[group];
  var C = '#cc785c', L = '#e6dfd8', M = '#6c6a64';
  var th = function (t, al) { return '<th style="background:#f5f0e8;border:1px solid ' + L + ';padding:4px 5px;font-size:8.5pt;text-align:' + (al || 'left') + ';">' + esc_(t) + '</th>'; };
  var td = function (t, al, st) { return '<td style="border:1px solid ' + L + ';padding:4px 5px;font-size:8.5pt;vertical-align:top;text-align:' + (al || 'left') + ';' + (st || '') + '">' + t + '</td>'; };
  var kpi = function (v, l, col) { return '<td style="border:1px solid ' + L + ';padding:8px;text-align:center;width:20%;"><div style="font-size:15pt;font-weight:bold;color:' + (col || '#141413') + ';">' + v + '</div><div style="font-size:8pt;color:' + M + ';">' + esc_(l) + '</div></td>'; };
  var top = list.slice().sort(function (a, b) { return admin ? b.value - a.value : (b.still || 0) - (a.still || 0); }).slice(0, 10);
  var h = [];
  h.push('<html><head><meta charset="utf-8"><style>body{font-family:Sarabun,Tahoma,Arial,sans-serif;color:#141413;font-size:9pt;}h1{font-size:17pt;margin:0;}h2{font-size:12pt;margin:16px 0 6px;border-bottom:2px solid ' + C + ';padding-bottom:3px;}table{border-collapse:collapse;width:100%;}table.dt{table-layout:fixed;}table.dt td,table.dt th{overflow-wrap:anywhere;word-break:break-word;}</style></head><body>');
  h.push('<table><tr><td style="background:' + C + ';color:#fff;padding:10px 12px;"><h1>♻ รายงาน Stock ช่วยใช้ (Remain stock)</h1><div style="font-size:9pt;">ช่วยกันนำของค้างไปใช้ เพื่อลดการ Scrap</div></td></tr></table>');
  h.push('<p style="font-size:8.5pt;color:' + M + ';margin:6px 0;">ออกรายงาน ' + esc_(nowStr_()) + ' · ข้อมูล Stock ' + esc_(d.stockTime || '-') + ' · ผู้สั่ง ' + esc_(d.cfg.by) + ' · เกณฑ์: ไม่เคลื่อนไหว (เบิกใช้ล่าสุดตาม LASTSHIPDT) ≥ ' + d.cfg.days + ' วัน' + (d.cfg.rqnYears ? ', RQN เก่า ≥ ' + d.cfg.rqnYears + ' ปี' : '') + (d.cfg.freshYears ? ', ยกเว้นที่สั่งล่าสุด (RQN) ภายใน ' + d.cfg.freshYears + ' ปี' : '') + ' · ' + esc_(scopeTxt) + ' · ' + esc_(groupTxt) + (opt.why && opt.why !== 'all' ? ' · เฉพาะ "' + esc_(WHY[opt.why] || '') + '"' : '') + (opt.unclaimed ? ' · เฉพาะที่ยังไม่มีผู้จอง' : '') + (d.histStart ? ' · เริ่มเก็บประวัติ ' + esc_(d.histStart) : '') + '</p>');
  // 1) summary
  h.push('<h2>1. สรุปภาพรวม</h2><table><tr>' + kpi(fmt(list.length), 'รายการช่วยใช้') +
    (admin ? kpi(money(total), 'มูลค่าเสี่ยง Scrap', '#9f1239') : kpi(fmt(order.length), 'จำนวนหมวด')) +
    kpi(fmt(claimedN), 'มีผู้จองนำไปใช้แล้ว', '#5b21b6') +
    kpi(d.saved ? (admin ? money(d.saved.month.value) : fmt(d.saved.month.items)) : '-', admin ? 'ช่วยลด Scrap เดือนนี้' : 'รายการที่ถูกใช้เดือนนี้', '#065f46') +
    kpi(d.saved ? (admin ? money(d.saved.all.value) : fmt(d.saved.all.items)) : '-', admin ? 'ช่วยลด Scrap สะสม' : 'ถูกใช้สะสม (ครั้ง)', '#065f46') + '</tr></table>');
  h.push('<p style="font-size:8.5pt;margin:6px 0;">แยกตามเหตุผล: ไม่เคลื่อนไหว ' + cnt('still') + ' · RQN เก่า ' + cnt('rqn') + ' · CODE เลิกใช้ ' + cnt('off') + ' · ล็อตสุดท้าย ' + cnt('last') + ' · ใช้แทนได้ ' + cnt('sub') + ' รายการ (1 รายการอาจมีหลายเหตุผล)</p>');
  // 2) top 10
  h.push('<h2>2. ' + (admin ? 'Top 10 มูลค่าสูงสุด — ควรเร่งนำไปใช้ก่อน' : 'Top 10 ไม่เคลื่อนไหวนานที่สุด') + '</h2><table><tr>' + th('#', 'center') + th('CODE') + th('รายการ') + th('คงเหลือ', 'right') + th('ไม่เคลื่อนไหว', 'right') + (admin ? th('มูลค่า', 'right') : '') + '</tr>');
  top.forEach(function (x, i) { h.push('<tr>' + td(String(i + 1), 'center') + td('<b>' + esc_(x.code) + '</b>') + td(esc_(x.desc || '-')) + td(fmt(x.qty) + ' ' + esc_(x.unit || ''), 'right') + td(rsYmd_(x), 'right') + (admin ? td(money(x.value), 'right', 'color:#9f1239;font-weight:bold;') : '') + '</tr>'); });
  h.push('</table>');
  // 3) group summary
  if (group !== 'none') {
    h.push('<h2>3. สรุปตามหมวด (' + esc_(groupTxt) + ')</h2><table><tr>' + th(group === 'prefix4' ? 'หมวด (4 หลักแรก)' : 'หมวด') + th('จำนวนรายการ', 'right') + th('มีผู้จอง', 'right') + th('ไม่เคลื่อนไหวนานสุด', 'right') + (admin ? th('มูลค่ารวม', 'right') + th('สัดส่วน', 'right') : '') + '</tr>');
    order.forEach(function (k) { var g = groups[k]; h.push('<tr>' + td('<b>' + esc_(g.name) + '</b>') + td(fmt(g.items.length), 'right') + td(fmt(g.claimed), 'right') + td(g.oldest ? rsYmd_({ still: g.oldest, stillSrc: 'ship' }) : '-', 'right') + (admin ? td(money(g.value), 'right') + td(total ? (g.value / total * 100).toFixed(1) + '%' : '-', 'right') : '') + '</tr>'); });
    h.push('</table>');
  }
  // 4) detail — every group's table shares the same column widths (fixed layout), so the columns line up down the page
  var cols = '<colgroup>' + (admin ? [11, 26, 7, 10, 10, 7, 11, 10, 8] : [11, 32, 7, 10, 10, 7, 12, 11]).map(function (w) { return '<col style="width:' + w + '%">'; }).join('') + '</colgroup>';
  h.push('<h2>' + (group !== 'none' ? '4' : '3') + '. รายละเอียด</h2>');
  order.forEach(function (k) {
    var g = groups[k];
    if (group !== 'none') h.push('<div style="margin:10px 0 4px;font-weight:bold;font-size:10pt;color:' + C + ';">หมวด ' + esc_(g.name) + ' · ' + g.items.length + ' รายการ' + (admin ? ' · ' + money(g.value) : '') + '</div>');
    h.push('<table class="dt">' + cols + '<tr>' + th('CODE') + th('รายการ / Spec') + th('คงเหลือ', 'right') + th('คลัง') + th('ไม่เคลื่อนไหว', 'right') + th('RQN ล่าสุด', 'right') + th('เหตุผล / ป้าย') + th('ผู้จอง') + (admin ? th('มูลค่า', 'right') : '') + '</tr>');
    g.items.forEach(function (x) {
      var tg = x.tag ? [x.replaceBy ? 'ใช้แทน → ' + x.replaceBy : '', x.tag.useBefore ? 'ใช้ให้หมดก่อน ' + x.tag.useBefore : '', x.tag.note || ''].filter(String).map(esc_).join('<br>') : '';
      var cl = (claims[x.key] || []).map(function (c) { return esc_(c.name) + (c.qty ? ' (' + esc_(c.qty) + ')' : '') + ': ' + esc_(c.purpose); }).join('<br>');
      h.push('<tr>' + td('<b>' + esc_(x.code) + '</b>') + td(esc_(x.desc || '-') + (x.comment ? '<br><span style="color:' + M + ';">' + esc_(x.comment) + '</span>' : '')) +
        td(fmt(x.qty) + ' ' + esc_(x.unit || ''), 'right') + td(esc_((x.locs || []).map(function (l) { return l[0] + ' ' + fmt(l[1]); }).join(', '))) +
        td(rsYmd_(x), 'right') + td(x.rqnAge != null ? x.rqnAge + ' ปีก่อน' + (admin && x.rqn ? '<br><span style="color:' + M + ';">' + esc_(x.rqn) + '</span>' : '') : '-', 'right') +
        td(esc_((x.why || []).map(function (w) { return WHY[w] || w; }).join(', ')) + (tg ? '<br><span style="color:' + M + ';">' + tg + '</span>' : '')) +
        td(cl || '-') + (admin ? td(money(x.value), 'right') : '') + '</tr>');
    });
    h.push('</table>');
  });
  if (!list.length) h.push('<p>ไม่มีรายการตามเงื่อนไขที่เลือก</p>');
  h.push('<p style="font-size:8pt;color:' + M + ';margin-top:14px;">หมายเหตุ: "ไม่เคลื่อนไหว" = ระยะเวลาจากวันที่เบิกใช้ล่าสุดในระบบ Official (LASTSHIPDT) ถึงวันที่ออกรายงาน · "ไม่พบประวัติการเบิก" = ไฟล์ไม่มีวันที่เบิก · "ถูกใช้" นับจากจำนวนที่ลดลงของรายการช่วยใช้' + (admin ? ' · มูลค่า = คงเหลือ × LASTCOST (เอกสารนี้มีข้อมูลราคา — ใช้ภายในเท่านั้น)' : '') + '</p></body></html>');
  var name = 'RemainStock_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd_HHmm') + '_' + group + (opt.scope && opt.scope !== 'all' ? '_' + opt.scope : '') + '.pdf';
  audit_([[admin ? 'Admin' : 'User', 'ออกรายงาน PDF Stock ช่วยใช้', '', groupTxt + ' · ' + scopeTxt + ' · ' + list.length + ' รายการ']]);
  if (opt.html) { perf_('exportRemainReport (html)', t0); return { name: name, html: h.join(''), count: list.length }; }   // browser print preview (zqPrintReport)
  var pdf = Utilities.newBlob(h.join(''), 'text/html', 'r.html').getAs('application/pdf').setName(name);
  perf_('exportRemainReport', t0);
  return { name: name, mime: 'application/pdf', b64: Utilities.base64Encode(pdf.getBytes()), count: list.length };
}
