/**
 * Lead time จริง — PO → ของเข้า, learned from the Pending Order syncs (the file itself has no receive date).
 *
 * After every Pending Order sync (pendingPost_) the lines are compared with a log (sheet PoLife, Helpdesk_ItemStock):
 *   a new line that has a PO       → logged open (FIRST_SEEN = today)
 *   status received / closed       → CLOSED = today (HOW done)
 *   line gone while the file is complete (≥ 50 % of last time's lines) → CLOSED = today (HOW gone)
 *   cancelled                      → kept out of every number
 *   already closed when first seen → no known receive date, never counted (HOW seen-done)
 * LT = CLOSED − PO_Issue_Date · LATE = CLOSED − PO_Delivery (≤ 0 = on time). Syncs run daily, so ± 1 day.
 * VENDOR comes from an optional Vendor / Supplier column of the Pending Order file (supplier score once it is there).
 * Used as the lead time of a CODE (after Admin's own value) once it has LT_MIN_N receipts: Stock Alert,
 * Booking BOM forecast, สถิติ (Min / Max).
 */
var LT_SHEET = 'PoLife', LT_HEAD = ['KEY', 'CODE', 'PR', 'PO', 'PO_DATE', 'DUE', 'QTY', 'BY', 'VENDOR', 'FIRST_SEEN', 'CLOSED', 'HOW', 'LT', 'LATE', 'VALUE'];   // VALUE = Pending Order Value (สถิติ → ค่าใช้จ่าย)
var LT_MIN_N = 2, LT_KEEP_Y = 3, __ltStats = null;

function ltSheet_() {
  var ss = stockSS_(), sh = ss.getSheetByName(LT_SHEET);
  if (!sh) { sh = ss.insertSheet(LT_SHEET); sh.getRange(1, 1, 1, LT_HEAD.length).setValues([LT_HEAD]); }
  return sh;
}
function ltRows_() { if (!schedProp_('STOCK_SS_ID')) return []; var sh = stockSS_().getSheetByName(LT_SHEET), n = sh ? sh.getLastRow() - 1 : 0; return n > 0 ? sh.getRange(2, 1, n, LT_HEAD.length).getDisplayValues() : []; }   // read only: no sheet → nothing yet
function ltClose_(r, d, how) {
  r[10] = d; r[11] = how;
  var c = bomDate_(d), i = bomDate_(r[4]), du = bomDate_(r[5]);
  r[12] = i != null && c >= i ? String(Math.round((c - i) / 864e5)) : '';
  r[13] = du != null ? String(Math.round((c - du) / 864e5)) : '';
}
// rows = Pending Order lines in PO_HEADER order · day = 'dd/MM/yyyy' → { add, closed, rows }
function ltLog_(rows, day) {
  day = day || nowStr_().substring(0, 10);
  var today = bomDate_(day), log = ltRows_(), by = {}, seen = {}, add = 0, closed = 0;
  var prevN = Number(schedProp_('LT_PN') || 0), complete = !prevN || rows.length >= prevN * 0.5;
  log.forEach(function (r) { by[r[0]] = r; });
  rows.forEach(function (g) {
    var po = String(g[2] || '').trim(), code = ordCodeKey_(g[0]); if (!po || !code) return;
    var key = po + '|' + code + '|' + String(g[1] || '').trim(); seen[key] = 1;
    var st = String(g[4] || ''), cancel = /cancel|ยกเลิก/i.test(st), done = !cancel && ORD_PO_DONE.test(st), r = by[key];
    if (!r) {
      r = [key, code, g[1] || '', po, g[8] || '', g[9] || g[7] || '', String(Number(g[13]) || ''), g[12] || '', g[15] || '', day, cancel || done ? day : '', cancel ? 'cancel' : done ? 'seen-done' : '', '', '', String(g[11] || '').replace(/,/g, '')];
      by[key] = r; log.push(r); add++; return;
    }
    if (g[15] && !r[8]) r[8] = g[15];
    if (g[11] && !r[10]) r[14] = String(g[11]).replace(/,/g, '');      // value may be corrected while the line is open
    if (g[8] && !r[4]) r[4] = g[8];
    if (!r[10] && (g[9] || g[7])) r[5] = g[9] || g[7];                // the due date may move while the line is open
    if (r[10]) return;
    if (cancel) { r[10] = day; r[11] = 'cancel'; closed++; }
    else if (done) { ltClose_(r, day, 'done'); closed++; }
  });
  if (complete) log.forEach(function (r) { if (!r[10] && !seen[r[0]]) { ltClose_(r, day, 'gone'); closed++; } });
  var cut = today - LT_KEEP_Y * 365 * 864e5;
  log = log.filter(function (r) { var c = bomDate_(r[10]); return !(c != null && c < cut); });
  var sh = ltSheet_(), old = Math.max(0, sh.getLastRow() - 1);
  if (old) sh.getRange(2, 1, old, LT_HEAD.length).clearContent();
  if (log.length) { if (sh.getMaxRows() < log.length + 1) sh.insertRowsAfter(sh.getMaxRows(), log.length + 1 - sh.getMaxRows()); var rg = sh.getRange(2, 1, log.length, LT_HEAD.length); rg.setNumberFormat('@'); rg.setValues(log); }
  schedProp_('LT_PN', String(rows.length));
  if (!schedProp_('LT_START')) schedProp_('LT_START', day);
  if (add || closed) { try { SpreadsheetApp.flush(); } catch (e) {} PropertiesService.getScriptProperties().setProperty('LT_VER', Utilities.getUuid().substring(0, 18)); }   // unique: two runs in one millisecond still differ
  __ltStats = null;
  return { add: add, closed: closed, rows: log.length, complete: complete };
}
// the Pending Order sheet as it is now (all PO_HEADER columns, Vendor included)
function ltPendRows_() {
  var sh = stockSS_().getSheetByName(PO_SHEET);
  return sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(PO_HEADER.length, sh.getMaxColumns())).getDisplayValues() : [];
}

// ── numbers ──
function ltQ_(a, q) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; }
function ltAgg_(L) {
  var lt = L.map(function (r) { return r.lt; }), late = L.filter(function (r) { return r.late != null; });
  return { n: L.length, med: Math.round(statMedian_(lt)), p80: ltQ_(lt, 0.8), onTime: late.length ? Math.round(late.filter(function (r) { return r.late <= 0; }).length / late.length * 100) : null,
    lateMed: late.filter(function (r) { return r.late > 0; }).length ? Math.round(statMedian_(late.filter(function (r) { return r.late > 0; }).map(function (r) { return r.late; }))) : 0,
    last: L.reduce(function (m, r) { return r.t > m.t ? r : m; }, { t: 0 }).closed || '' };
}
// { start, n, all, codes: { CODE: agg }, vendors: [ { vendor, ...agg } ], open } · cached per LT_VER
function ltStats_() {
  if (__ltStats) return __ltStats;
  var C = CacheService.getScriptCache(), ck = 'lt1_' + String(schedProp_('LT_VER') || '0').substring(0, 20), hit = C.get(ck);
  if (hit) { try { return (__ltStats = JSON.parse(hit)); } catch (e) {} }
  var rows = []; try { rows = ltRows_(); } catch (e) { errLog_(e, 'ltStats_'); }
  var L = [], open = 0, byC = {}, byV = {};
  rows.forEach(function (r) {
    if (!r[10]) { open++; return; }
    if ((r[11] !== 'done' && r[11] !== 'gone') || r[12] === '') return;
    var x = { code: r[1], vendor: r[8], lt: Number(r[12]), late: r[13] === '' ? null : Number(r[13]), closed: r[10], t: bomDate_(r[10]) || 0 };
    L.push(x); (byC[x.code] = byC[x.code] || []).push(x); if (x.vendor) (byV[x.vendor] = byV[x.vendor] || []).push(x);
  });
  var codes = {}; Object.keys(byC).forEach(function (k) { codes[k] = ltAgg_(byC[k]); });
  var out = { start: schedProp_('LT_START') || '', n: L.length, open: open, all: L.length ? ltAgg_(L) : null, codes: codes,
    vendors: Object.keys(byV).map(function (v) { var a = ltAgg_(byV[v]); a.vendor = v; return a; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 60) };
  try { var s = JSON.stringify(out); if (s.length < 95000) C.put(ck, s, 21600); } catch (e) {}
  return (__ltStats = out);
}
// { CODE: median days } for CODEs with enough receipts — the lead time other pages use after Admin's own value
function ltMap_() {
  var s = null; try { s = ltStats_(); } catch (e) { errLog_(e, 'ltMap_'); }
  var m = {}; Object.keys((s && s.codes) || {}).forEach(function (k) { var a = s.codes[k]; if (a.n >= LT_MIN_N && a.med > 0) m[k] = a.med; });
  return m;
}
