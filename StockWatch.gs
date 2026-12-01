/**
 * รายการเฝ้าระวังพิเศษ (Stock Alert → 🧵 เฝ้าระวัง) — CODEs that take long to order (e.g. cable), kept in groups:
 *   GROUP (e.g. TNB Project) → SUB (e.g. Armoured multicable) → CODE (+ NOTE)
 * Sheet StockWatch in the main spreadsheet (GROUP | SUB | CODE | NOTE | UPDATED | BY), row order = display order.
 * Every CODE here is part of Stock Alert (Onhand, Min / Max, ค้างรับ, LT …) even if DS13 did not order it last,
 * and gets its Shipment usage over the last 36 months (ShipAgg, all departments): per year, per month and the average.
 */
var SW_SHEET = 'StockWatch', SW_HEAD = ['GROUP', 'SUB', 'CODE', 'NOTE', 'UPDATED', 'BY'], SW_MAX = 600, SW_MONTHS = 36;

function swSheet_(create) {
  var ss = ss_(), sh = ss.getSheetByName(SW_SHEET);
  if (!sh && create) { sh = ss.insertSheet(SW_SHEET); sh.getRange(1, 1, 1, SW_HEAD.length).setValues([SW_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
// → [{ g, s, code, key, note }] in sheet order (read only: no sheet = empty list)
function swRows_() {
  var sh = swSheet_(false), n = sh ? sh.getLastRow() - 1 : 0, out = [];
  if (n < 1) return out;
  sh.getRange(2, 1, n, 4).getDisplayValues().forEach(function (r) {
    var key = ordCodeKey_(r[2]); if (!key) return;
    out.push({ g: String(r[0] || '').trim() || 'ไม่ระบุกลุ่ม', s: String(r[1] || '').trim(), code: String(r[2]).trim(), key: key, note: String(r[3] || '').trim() });
  });
  return out;
}
// { CODE: 1 } for Stock Alert
function swCodes_() { var o = {}; try { swRows_().forEach(function (r) { o[r.key] = 1; }); } catch (e) { errLog_(e, 'swCodes_'); } return o; }
// rows → [{ g, subs: [{ s, codes: [{ code, note }] }] }]
function swTree_(rows) {
  var G = [], gi = {};
  rows.forEach(function (r) {
    var g = gi[r.g]; if (!g) { g = gi[r.g] = { g: r.g, subs: [], si: {} }; G.push(g); }
    var s = g.si[r.s]; if (!s) { s = g.si[r.s] = { s: r.s, codes: [] }; g.subs.push(s); }
    s.codes.push({ code: r.code, note: r.note });
  });
  G.forEach(function (g) { delete g.si; });
  return G;
}
// Shipment usage of the given CODEs over the last 36 full months (net = issued − returned, all departments)
// → { months: n of months with data (≤ 36), from: 'yyyymm', to: 'yyyymm', use: { CODE: { m: [36 numbers, oldest first], y: [last 12, 13–24, 25–36], tot, avgM } } }
function swUsage_(want) {
  var out = { months: 0, from: '', to: '', use: {} };
  if (!Object.keys(want).length || typeof statAgg_ !== 'function' || !schedProp_('SHIP_VER')) return out;
  var A = null; try { A = statAgg_(); } catch (e) { errLog_(e, 'swUsage_'); }
  if (!A) return out;
  var now = new Date(), last = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();     // the current month is not complete
  var M = statMonths_(SW_MONTHS, last), at = {}, oldest = '';
  M.forEach(function (m, i) { at[m] = i; });
  A.list.forEach(function (r) {
    if (!oldest || r[2] < oldest) oldest = r[2];
    var k = r[0]; if (!want[k] || at[r[2]] == null) return;
    var u = out.use[k] || (out.use[k] = { m: M.map(function () { return 0; }) });
    u.m[at[r[2]]] += (r[3] || 0) - (r[4] || 0);
  });
  var first = oldest && oldest > M[0] ? M.indexOf(oldest) : 0; if (first < 0) first = 0;
  out.months = SW_MONTHS - first; out.from = M[first]; out.to = M[SW_MONTHS - 1];
  Object.keys(out.use).forEach(function (k) {
    var u = out.use[k], sum = function (a, b) { var s = 0; for (var i = a; i < b; i++) s += u.m[i]; return statR_(s); };
    u.m = u.m.map(function (v) { return statR_(v); });
    u.y = [sum(24, 36), sum(12, 24), sum(0, 12)]; u.tot = sum(0, 36);
    u.avgM = out.months ? statR_(u.tot / out.months, 3) : 0;
  });
  return out;
}
// added to getStockAlert: the tree + usage of every watched CODE
function swForAlert_() {
  var rows = []; try { rows = swRows_(); } catch (e) { errLog_(e, 'swForAlert_'); }
  var want = {}; rows.forEach(function (r) { want[r.key] = 1; });
  var u = { months: 0, use: {} }; try { u = swUsage_(want); } catch (e) { errLog_(e, 'swUsage_'); }
  return { groups: swTree_(rows), n: rows.length, usage: u };
}

// ── Admin: replace the whole list (groups in the order given) ──
function saveStockWatch(token, groups) { apiOnly_();
  requireAdmin_(token);
  var rows = [], seen = {}, dup = [];
  (Array.isArray(groups) ? groups : []).forEach(function (g) {
    var gn = ordStr_(g && g.g, 60); if (!gn) throw new Error('ใส่ชื่อกลุ่มให้ครบ');
    (g.subs || []).forEach(function (s) {
      var sn = ordStr_(s && s.s, 80);
      (s.codes || []).forEach(function (c) {
        var code = ordStr_(c && c.code, 40), k = ordCodeKey_(code); if (!k) return;
        var id = gn + '|' + sn + '|' + k; if (seen[id]) { dup.push(code); return; } seen[id] = 1;
        rows.push([gn, sn, code, ordStr_(c.note, 200)]);
      });
    });
  });
  if (rows.length > SW_MAX) throw new Error('รายการเฝ้าระวังได้สูงสุด ' + SW_MAX + ' บรรทัด');
  return withLock_(function () {
    var sh = swSheet_(true), old = Math.max(0, sh.getLastRow() - 1), now = nowStr_();
    if (old) sh.getRange(2, 1, old, SW_HEAD.length).clearContent();
    if (rows.length) {
      ensureRows_(sh, rows.length + 1);
      var rg = sh.getRange(2, 1, rows.length, SW_HEAD.length); rg.setNumberFormat('@');
      rg.setValues(rows.map(function (r) { return r.concat([now, 'Admin']); }));
    }
    saBump_();
    audit_([['Admin', 'แก้ไขรายการเฝ้าระวัง (Stock Alert)', '', rows.length + ' CODE · ' + (groups || []).length + ' กลุ่ม' + (dup.length ? ' · ตัด CODE ซ้ำ ' + dup.length : '')]]);
    return getStockAlert(token, true);
  });
}
