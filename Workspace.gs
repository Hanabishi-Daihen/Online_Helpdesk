/**
 * ═════════════════════════════════════════════════════════════════════
 *  WORKSPACE — มุมมองรวมข้อมูลข้ามฟังก์ชัน (อ่านอย่างเดียว ใช้ snapshot/cache ที่มีอยู่)
 *  • getItem360(token, code)   แผงข้อมูล CODE: คลัง/PK, กำลังเข้า, จอง BOM, ใบสั่ง, Stock Alert,
 *                              Stock ช่วยใช้, ประวัติคงเหลือ (StockChangeLog) และคาดวันหมด
 *  • getMyDay(token)           หน้า "งานของฉัน" ทุกบทบาทในครั้งเดียว (จัดซื้อ / คลัง / ผู้อนุมัติ / Admin)
 *  • getProjects(token)        รายการโปรเจกต์ (ตารางงาน + Booking BOM) · getProject360(token, base) รายละเอียด
 *  • wsLogChanges_()           จดเฉพาะ CODE ที่จำนวนรวมเปลี่ยน ทุกครั้งที่ซิงค์ Stock (เรียกจาก rsTrack_)
 *  ต้องมี Code.gs, OrderService.gs, OrderApproval.gs, StockAlert.gs, RemainStock.gs, BomBooking.gs, BomExport.gs
 * ═════════════════════════════════════════════════════════════════════
 */
var WS_LOG_SHEET = 'StockChangeLog', WS_LOG_MAX = 300000, WS_LOG_KEEP = 240000;

// ── stock change log (Helpdesk_ItemStock → StockChangeLog: DATE, CODE, QTY) ──
// old = { CODE: [code, qty, since, lastSeen] } from StockHistory before this sync, tot = { CODE: qty } now
var __wsInc = null;                                   // { CODE: [before, after] } increases seen by this run's Stock sync (Tracking.gs notifications)
function wsLogChanges_(ss, old, tot) {
  var today = ordToday_(), add = [], first = !Object.keys(old).length;
  __wsInc = {};
  Object.keys(tot).forEach(function (k) {
    var q = String(tot[k]), o = old[k];
    if (first || !o || o[1] !== q) add.push([today, k, q]);
    if (o && Number(tot[k]) > (Number(o[1]) || 0)) __wsInc[k] = [Number(o[1]) || 0, Number(tot[k])];
  });
  Object.keys(old).forEach(function (k) { if (!(k in tot) && old[k][1] !== '0') add.push([today, k, '0']); });
  if (!add.length) return 0;
  var sh = ss.getSheetByName(WS_LOG_SHEET);
  if (!sh) { sh = ss.insertSheet(WS_LOG_SHEET); sh.getRange(1, 1, 1, 3).setValues([['DATE', 'CODE', 'QTY']]); sh.setFrozenRows(1); }
  fitCols_(sh, 3);                                                     // 300,000 rows × 26 empty columns would be 7.8M cells
  var at = sh.getLastRow() + 1;
  if (sh.getMaxRows() < at + add.length) sh.insertRowsAfter(sh.getMaxRows(), at + add.length - sh.getMaxRows());
  var rg = sh.getRange(at, 1, add.length, 3); rg.setNumberFormat('@'); rg.setValues(add);
  var n = sh.getLastRow() - 1;
  if (n > WS_LOG_MAX) sh.deleteRows(2, n - WS_LOG_KEEP);               // keep the newest rows
  try { wsHistIdxAdd_(ss, add); } catch (e) { console.warn('wsHistIdxAdd_', e); }
  return add.length;
}
// ── per-CODE history index (sheet StockHistIdx: CODE · last WS_HIDX_KEEP points as JSON [["dd/MM/yyyy","qty"], …]) ──
// Item 360 reads one row of this sheet instead of searching StockChangeLog (up to 300,000 rows) on every open.
// Updated with the rows each Stock sync adds; built once from StockChangeLog when it does not exist yet.
var WS_HIDX_SHEET = 'StockHistIdx', WS_HIDX_KEEP = 120;
function wsHistIdxAdd_(ss, add) {
  var sh = ss.getSheetByName(WS_HIDX_SHEET), map = {}, order = [];
  var put = function (k, d, q) { var a = map[k]; if (!a) { a = map[k] = []; order.push(k); } a.push([d, q]); if (a.length > WS_HIDX_KEEP) a.splice(0, a.length - WS_HIDX_KEEP); };
  if (!sh || sh.getLastRow() < 2) {                                     // first time: build from the whole log (it already holds `add`)
    var log = ss.getSheetByName(WS_LOG_SHEET); if (!log || log.getLastRow() < 2) return;
    log.getRange(2, 1, log.getLastRow() - 1, 3).getDisplayValues().forEach(function (r) { if (r[1]) put(r[1], r[0], r[2]); });
    if (!sh) sh = ss.insertSheet(WS_HIDX_SHEET);
  } else {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) {
      if (!r[0]) return; var a = []; try { a = JSON.parse(r[1]) || []; } catch (e) {} map[r[0]] = a; order.push(r[0]);
    });
    add.forEach(function (r) { put(r[1], r[0], r[2]); });
  }
  var rows = [['CODE', 'POINTS']].concat(order.map(function (k) { return [k, JSON.stringify(map[k])]; }));
  sh.clearContents(); fitCols_(sh, 2);
  if (sh.getMaxRows() < rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length - sh.getMaxRows());
  var rg = sh.getRange(1, 1, rows.length, 2); rg.setNumberFormat('@'); rg.setValues(rows);
}
function wsHistory_(k) {
  var out = [];
  try {                                                                 // fast path: one row of the index
    var ix = stockSS_().getSheetByName(WS_HIDX_SHEET);
    if (ix && ix.getLastRow() > 1) {
      var h = ix.getRange(2, 1, ix.getLastRow() - 1, 1).createTextFinder(k).matchEntireCell(true).findNext();
      if (!h) return out;
      var pts = []; try { pts = JSON.parse(ix.getRange(h.getRow(), 2).getDisplayValue()) || []; } catch (e) {}
      pts.forEach(function (p) { var t = bomDate_(p[0]); if (t != null) out.push([t, Number(p[1]) || 0]); });
      return out.sort(function (a, b) { return a[0] - b[0]; });
    }
  } catch (e) { console.warn('wsHistory_ index', e); out = []; }
  try {                                                                 // no index yet: search the log (slower)
    var sh = stockSS_().getSheetByName(WS_LOG_SHEET);
    if (!sh || sh.getLastRow() < 2) return out;
    var hits = sh.getRange(2, 2, sh.getLastRow() - 1, 1).createTextFinder(k).matchEntireCell(true).findAll();
    hits.slice(-120).forEach(function (r) {
      var v = sh.getRange(r.getRow(), 1, 1, 3).getDisplayValues()[0];
      var t = bomDate_(v[0]); if (t != null) out.push([t, Number(v[2]) || 0]);
    });
  } catch (e) { console.warn('wsHistory_', e); }
  return out.sort(function (a, b) { return a[0] - b[0]; });
}
// result cache keyed by the data versions it depends on (shared by every viewer). The key changes whenever
// one of those versions (or the day) changes, so a long lifetime is safe: 6 h, pre-built after each sync (wsWarm_)
function wsCached_(name, keys, extra, fn) {
  var P = {}; try { P = getPulse(); } catch (e) { errLog_(e, 'Workspace:86'); }
  var raw = [name, ordToday_(), extra].concat(keys.map(function (k) { return P[k] || ''; })).join('|');
  var key = 'ws_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw)).replace(/=+$/, '');
  var hit = ordCacheGet_(key); if (hit) { hit.cached = true; return hit; }
  var v = fn(), P2 = null; try { P2 = getPulse(); } catch (e) {}
  // data changed while computing → the answer may mix old and new rows: return it, but do not keep it for 6 h
  if (P2 && keys.some(function (k) { return String(P2[k] || '') !== String(P[k] || ''); })) return v;
  ordCachePut_(key, v, 21600); return v;
}
// after Stock / Pending Order / schedule syncs: compute the shared pages now, so the first viewer does not wait
function wsWarm_(why) {
  var t0 = Date.now(), done = [];
  [['myday U', function () { return wsMyDayC_(false); }], ['myday A', function () { return wsMyDayC_(true); }], ['projects', wsProjectsC_],
   ['stock alert', function () { return saData_(false); }], ['forecast', function () { return typeof fcCached_ === 'function' ? fcCached_() : null; }],
   ['order track', function () { return typeof trkCached_ === 'function' ? trkCached_() : null; }],
   ['bom orders', function () { return typeof bomOrdersAllC_ === 'function' ? bomOrdersAllC_() : null; }]].forEach(function (w) {
    if (Date.now() - t0 > 90000) return;                               // stay well inside the 6-min execution limit
    try { w[1](); done.push(w[0]); } catch (e) { console.warn('wsWarm_ ' + w[0], e); }
  });
  perf_('wsWarm_ (' + why + ') ' + done.join(', '), t0);
}
function wsWarmSafe_(why) { try { wsWarm_(why); } catch (e) { console.warn('wsWarm_', e); } }
// Issues: only id / project / description / date / status / archived — never the chat column
function wsIssues_() {
  var s = ss_().getSheetByName(CONFIG.ISSUES), n = s ? s.getLastRow() - 1 : 0;
  if (n < 1) return [];
  var a = s.getRange(2, 1, n, 3).getDisplayValues(), b = s.getRange(2, 8, n, 2).getDisplayValues(), c = s.getRange(2, 14, n, 1).getDisplayValues();
  return a.map(function (r, i) { return { id: r[0], project: r[1], desc: r[2], date: b[i][0], status: b[i][1] || 'New', archived: String(c[i][0]).trim() === '1' }; })
    .filter(function (x) { return x.id && !x.archived; });
}
// Project 360: which schedule processes appear on the timeline ([] = all)
// procs = processes on the timeline ([] = all) · dept = ordering-unit letters (CODE position 11) shown by default · deptNames = "C=DS13,F=DS11"
var P360_DEPT_DEF = 'C', P360_DEPT_NAMES_DEF = 'C=DS13,F=DS11';
function wsP360Cfg_() {
  var c = {}; try { c = JSON.parse(schedProp_('P360_CFG') || '{}') || {}; } catch (e) {}
  var dept = String(c.dept == null ? P360_DEPT_DEF : c.dept).toUpperCase().replace(/[^A-Z]/g, '');
  return { procs: Array.isArray(c.procs) ? c.procs : [], dept: dept, deptNames: c.deptNames != null ? String(c.deptNames) : P360_DEPT_NAMES_DEF };
}
function wsDeptNames_(s) { var m = {}; String(s || '').split(/[,;\n]+/).forEach(function (p) { var x = /^\s*([A-Za-z])\s*[=:]\s*(.+?)\s*$/.exec(p); if (x) m[x[1].toUpperCase()] = x[2]; }); return m; }
function wsProcs_(sched) { var m = {}; (sched || []).forEach(function (r) { var p = String(r[8] || '').trim(); if (p) m[p] = (m[p] || 0) + 1; }); return Object.keys(m).sort(); }
function getP360Cfg(token) { apiOnly_(); requireAdmin_(token); var sched = []; try { sched = schedCached_(); } catch (e) {} var c = wsP360Cfg_(); return { all: wsProcs_(sched), procs: c.procs, dept: c.dept, deptNames: c.deptNames }; }
// procs: list ([] = all) · opt (optional): { dept: 'C' / 'CF', deptNames: 'C=DS13,F=DS11' }
function saveP360Cfg(token, procs, opt) { apiOnly_();
  requireAdmin_(token);
  var cur = wsP360Cfg_(), list = procs == null ? cur.procs : (procs || []).map(function (p) { return ordStr_(p, 40).trim(); }).filter(String).slice(0, 80);
  var dept = opt && opt.dept != null ? String(opt.dept).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10) : cur.dept;
  var names = opt && opt.deptNames != null ? ordStr_(opt.deptNames, 300) : cur.deptNames;
  schedProp_('P360_CFG', JSON.stringify({ procs: list, dept: dept, deptNames: names }));
  dataBump_('SCHED_VER');                                             // open Project 360 pages reload
  audit_([['Admin', 'ตั้งค่า Project 360', '', 'Process ' + (list.length ? list.join(', ') : 'ทั้งหมด') + ' · หน่วยที่สั่ง (ตำแหน่ง 11) ' + (dept || 'ทั้งหมด') + ' · ' + names]]);
  return getP360Cfg(token);
}
function wsToday_() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
function wsPendingRows_(match) {
  var out = [];
  try {
    var b = pendingBundle_(false), txt = b && b.b64 ? Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b.b64), 'application/x-gzip')).getDataAsString() : '';
    txt.split('\n').forEach(function (l) {
      var t = l.indexOf('\t'); if (t < 0) return;
      var f = l.split('\t'); if (match(ordCodeKey_(l.substring(0, t)), f)) out.push(f);
    });
  } catch (e) { errLog_(e, 'Workspace:144'); }
  return out;
}
function wsOrderState_(o) {
  var st = (o.approval || {}).state || '';
  return { key: st || (o.status === 'Exported' ? 'exported' : 'saved'), label: OA_STATE_TH[st] && st ? OA_STATE_TH[st] : (o.status === 'Exported' ? 'ส่งออกแล้ว' : 'บันทึกแล้ว') };
}

// ── Item 360 ─────────────────────────────────────────────────────────
function getItem360(token, code) { apiOnly_();
  var t0 = Date.now(), k = ordCodeKey_(code), admin = isAdmin_(token);
  if (!k) throw new Error('CODE ไม่ถูกต้อง');
  var out = { code: String(code).trim(), key: k, found: false, desc: '', comment: '', unit: '', by: '', rqn: '', onhand: 0, locs: [], admin: admin, money: admin || priceOk_('stock', token) };
  try {
    var rows = stockRowsFor_((function () { var w = {}; w[k] = 1; return w; })());   // CODE index
    for (var i = 0; i < rows.length; i++) {
      var p = rows[i], t = p.indexOf('\t'); if (t < 0 || ordCodeKey_(p.substring(0, t)) !== k) continue;
      var f = p.split('\t'), q = saNum_(f[3]) || 0;
      out.found = true; out.code = String(f[0]).trim();
      out.desc = out.desc || f[1] || ''; out.comment = out.comment || f[2] || ''; out.unit = out.unit || f[4] || '';
      out.by = out.by || String(f[7] || '').trim(); out.rqn = out.rqn || f[9] || '';
      if (out.money && !out.cost && saNum_(f[8])) out.cost = saNum_(f[8]);
      out.onhand = Math.round((out.onhand + q) * 1000) / 1000;
      if (f[10] && f[10] > (out._lu || '')) out._lu = f[10];
      if (f[11] === '0') out._off = (out._off || 0) + 1; else if (f[11] === '1') out._on = (out._on || 0) + 1;
      out.locs.push({ loc: String(f[5] || '').trim(), pk: String(f[6] || '').trim(), qty: q });
    }
    out.locs.sort(function (a, b) { return b.qty - a.qty; });
    out.lastUsed = stockLuDmy_(out._lu || ''); out.inactive = !!(out._off && !out._on); delete out._lu; delete out._on; delete out._off;
  } catch (e) { errLog_(e, 'Workspace:173'); }
  // Pending Order: open (≤ 1 year) and recent closed, plus the planned lead time of closed POs
  var today = wsToday_(), YEAR = 365 * 864e5, open = [], done = [], lts = [];
  wsPendingRows_(function (kk) { return kk === k; }).forEach(function (g) {
    var due = bomDate_(g[9]) || bomDate_(g[7]), req = bomDate_(g[6]);
    var rec = { pr: g[1], spec: g[3], po: g[2], status: g[4], due: g[9] || g[7], req: g[6], qty: Number(g[13]) || 0, unit: g[14], by: g[12] };
    if (ORD_PO_DONE.test(g[4] || '')) { done.push(rec); if (req != null && due != null && due > req) lts.push((due - req) / 864e5); return; }
    if (due != null && Math.abs(due - today) > YEAR) return;
    rec.t = due; open.push(rec);
  });
  open.sort(function (a, b) { return (a.t == null ? 9e15 : a.t) - (b.t == null ? 9e15 : b.t); });
  done.sort(function (a, b) { return (bomDate_(b.req) || 0) - (bomDate_(a.req) || 0); });
  out.incoming = open.slice(0, 8); out.incomingQty = open.reduce(function (s, x) { return s + x.qty; }, 0);
  out.received = done.slice(0, 5);
  lts = lts.slice(0, 6); out.ltPlan = lts.length ? Math.round(lts.reduce(function (s, x) { return s + x; }, 0) / lts.length) : null; out.ltN = lts.length;
  // Booking BOM
  try {
    var snap = bomSnapGet_() || {}, need = {}, c = null;
    (snap.projects || []).forEach(function (pr) {
      if (pr.status !== 'active') return;
      pr.items.forEach(function (it) { if (ordCodeKey_(it.code) === k) need[pr.project] = { project: pr.project, needDate: pr.needDate, daysLeft: pr.daysLeft, qty: it.qty, st: it.st, short: it.short || 0 }; });
    });
    (snap.codes || []).forEach(function (x) { if (x.code === k) c = x; });
    var list = Object.keys(need).map(function (x) { return need[x]; }).sort(function (a, b) { return (a.daysLeft == null ? 9e9 : a.daysLeft) - (b.daysLeft == null ? 9e9 : b.daysLeft); });
    out.bom = c || list.length ? { booked: c ? c.booked : 0, balance: c ? c.balance : null, short: list.reduce(function (s, x) { return s + x.short; }, 0), projects: list } : null;
    out.fc = c && c.fc || null;                                       // Tracking.gs: forecast
  } catch (e) { out.bom = null; }
  // Order Item (newest first)
  try {
    var ords = [];
    ordAll_().forEach(function (o) {
      var st = wsOrderState_(o); if (st.key === 'rejected') return;
      (o.items || []).forEach(function (it) {
        if (ordCodeKey_(it.code) === k) ords.push({ id: o.id, spec: o.spec, rqn: o.rqn, date: o.issueDate, qty: it.qty, unit: it.unit, state: st.key, stateTh: st.label, remark: o.remark });
      });
    });
    out.orders = ords.reverse().slice(0, 6);
  } catch (e) { out.orders = []; }
  // Stock Alert
  try {
    var sa = saData_(false), hit = null;
    sa.items.forEach(function (x) { if (ordCodeKey_(x.code) === k) hit = x; });
    out.sa = hit ? { level: hit.level, min: hit.min, max: hit.max, lt: hit.lt, ltSrc: hit.ltSrc, suggest: hit.suggest, notUse: hit.notUse, note: hit.note } : null;
    out.saBy = sa.cfg.by;
  } catch (e) { out.sa = null; }
  // Stock ช่วยใช้ (this CODE or a substitute for it)
  try { out.remain = rsForOrder_([k])[k] || []; } catch (e) { out.remain = []; }
  // history + forecast
  var hist = wsHistory_(k), since = '';
  try { since = rsHist_((function () { var w = {}; w[k] = 1; return w; })())[k] || ''; } catch (e) { errLog_(e, 'Workspace:222'); }
  out.since = since; out.histStart = schedProp_('RS_HIST_START') || '';
  var cut = today - 90 * 864e5, pts = hist.filter(function (x) { return x[0] >= cut; }), before = hist.filter(function (x) { return x[0] < cut; }).pop();
  if (before) pts.unshift([cut, before[1]]);
  if (!pts.length || pts[pts.length - 1][0] < today) pts.push([today, out.onhand]);
  out.series = pts.map(function (x) { return [bomFmt_(x[0]), x[1]]; });
  var used = 0; for (var j = 1; j < pts.length; j++) if (pts[j][1] < pts[j - 1][1]) used += pts[j - 1][1] - pts[j][1];
  var span = pts.length > 1 ? (pts[pts.length - 1][0] - pts[0][0]) / 864e5 : 0;
  out.usePerDay = span >= 14 && used > 0 ? Math.round(used / span * 100) / 100 : null;
  out.spanDays = Math.round(span);
  var free = out.onhand - (out.bom ? out.bom.booked || 0 : 0);
  out.daysLeft = out.usePerDay ? Math.max(0, Math.floor(free / out.usePerDay)) : null;
  out.suggestOrder = Math.max(out.bom ? Math.ceil(out.bom.short || 0) : 0, out.sa ? out.sa.suggest || 0 : 0);
  if (admin && out.cost) out.value = Math.round(out.onhand * out.cost);
  perf_('getItem360', t0);
  return out;
}

// ── My day (all roles in one call; the browser shows the chosen role) ──
function getMyDay(token) { apiOnly_();
  var t0 = Date.now(), admin = isAdmin_(token);
  var out = wsMyDayC_(admin);
  perf_('getMyDay', t0);
  return out;
}
function wsMyDayC_(admin) {
  return wsCached_('myday', ['sa', 'bom', 'ord', 'oa', 'po', 'stock', 'rs', 'iss', 'sched'], (admin ? 'A' : 'U') + schedProp_('BOM_CFG') + schedProp_('OA_AGE_CFG'), function () { return wsMyDay_(admin); });
}
function wsMyDay_(admin) {
  var today = wsToday_(), out = { time: nowStr_(), admin: admin };
  var cfg = bomCfg_(), ob = String(cfg.orderBy || 'DS13').toUpperCase();
  out.orderBy = cfg.orderBy || 'DS13'; out.ageCfg = oaAgeCfg_();
  // forecast (Tracking.gs): CODEs of the orderer that need an order soon
  try {
    var fcs = (bomSnapGet_() || {}).codes || [], soon = [], n30 = 0;
    fcs.forEach(function (c) {
      if (!c.fc || !c.fc.t || String(c.by || '').toUpperCase() !== ob) return;
      var t = bomDate_(c.fc.t), by = bomDate_(c.fc.by); if (t != null && t - today <= 30 * 864e5) n30++;
      if (c.fc.k === 'short' && by != null && by - today <= 7 * 864e5) soon.push({ code: c.code, desc: c.desc, unit: c.unit, t: c.fc.t, by: c.fc.by, q: c.fc.perm, p: c.fc.p });
    });
    soon.sort(function (a, b) { return bomDate_(a.by) - bomDate_(b.by); });
    out.fc = { soon: soon.slice(0, 8), soonN: soon.length, n30: n30 };
  } catch (e) { out.fc = null; }
  // Stock Alert
  try {
    var sa = saData_(false);
    out.sa = { count: sa.count, by: sa.cfg.by, top: sa.items.filter(function (x) { return x.level === 'high' || x.level === 'mid'; }).slice(0, 8)
      .map(function (x) { return { code: x.code, desc: x.desc, qty: x.qty, unit: x.unit, min: x.min, lt: x.lt, level: x.level, suggest: x.suggest, pend: x.pend }; }) };
  } catch (e) { out.sa = null; }
  // Booking BOM
  var snap = null; try { snap = bomSnapGet_(); } catch (e) { errLog_(e, 'Workspace:272'); }
  var projs = (snap && snap.projects || []).filter(function (p) { return p.status === 'active'; });
  out.bomShort = [];
  projs.forEach(function (p) { p.items.forEach(function (x) {
    if (x.st === 'short') out.bomShort.push({ project: p.project, needDate: p.needDate, daysLeft: p.daysLeft, code: x.code, material: x.material, short: x.short, unit: x.unit, by: x.by || '', mine: String(x.by || '').toUpperCase() === ob });
  }); });
  out.bomShort.sort(function (a, b) { return (a.daysLeft == null ? 9e9 : a.daysLeft) - (b.daysLeft == null ? 9e9 : b.daysLeft); });
  var exp = {}; try { exp = bomExpLast_(); } catch (e) { errLog_(e, 'Workspace:279'); }
  out.projects = projs.map(function (p) { return { project: p.project, title: p.title, needDate: p.needDate, daysLeft: p.daysLeft, count: p.count, total: p.total, last: (exp[p.project] || [])[0] || null, ship: p.ship && p.ship.alert ? { pct: p.ship.pct, full: p.ship.full, n: p.ship.n, last: p.ship.last, closeOn: p.ship.closeOn } : null }; })
    .sort(function (a, b) { return (a.daysLeft == null ? 9e9 : a.daysLeft) - (b.daysLeft == null ? 9e9 : b.daysLeft); });
  // orders (last 120 days) — the browser picks "mine" by the DES'D name it remembers
  out.orders = [];
  try {
    ordAll_().forEach(function (o) {
      if (ordAgeDays_(o.issueDate) > 120) return;
      var st = wsOrderState_(o), a = o.approval || {};
      var since = oaSince_(a);
      out.orders.push({ id: o.id, spec: o.spec, rqn: o.rqn, des: o.des, chk: o.chk, app: o.app, date: o.issueDate, items: (o.items || []).length, state: st.key, stateTh: st.label,
        sent: a.sent || '', since: since, waitDays: st.key === 'chk' || st.key === 'app' ? oaWorkDays_(since) : null, remark: o.remark || '' });
    });
    out.orders.reverse();
  } catch (e) { errLog_(e, 'Workspace:293'); }
  // ทะเบียน CODE เลิกใช้ (CodeStatus.gs): newly retired · still in open orders / BOM bookings · retired with stock left (scrap?)
  try { out.cs = wsCodeStatus_(projs, today); } catch (e) { errLog_(e, 'Workspace:cs'); out.cs = null; }
  // incoming this week (Pending Order due in the next 7 days, not closed)
  var wk = [];
  wsPendingRows_(function (k, f) { return !ORD_PO_DONE.test(f[4] || ''); }).forEach(function (f) {
    var d = bomDate_(f[9]) || bomDate_(f[7]); if (d == null || d < today - 864e5 || d > today + 7 * 864e5) return;
    wk.push({ code: f[0], name: f[5], po: f[2] || f[1], due: f[9] || f[7], qty: Number(f[13]) || 0, unit: f[14], by: f[12], t: d });
  });
  wk.sort(function (a, b) { return a.t - b.t; });
  var wkMine = wk.filter(function (x) { return String(x.by || '').toUpperCase() === ob; });   // ผู้สั่ง = DS13 (ตั้งค่าได้)
  out.incoming = wkMine.slice(0, 40); out.incomingN = wkMine.length; out.incomingMine = wkMine.length; out.incomingAll = wk.length;
  // Stock ช่วยใช้ claims waiting to be handed out
  try { var cl = rsClaims_(true), n = 0; Object.keys(cl).forEach(function (k) { n += cl[k].length; }); out.claims = n; } catch (e) { out.claims = 0; }
  // Admin: cases + system
  if (admin) {
    try {
      var open = 0, old = 0;
      wsIssues_().forEach(function (x) { if (/^(Resolved|Closed)$/.test(x.status)) return; open++; var d = dateOf_(x.date); if (d && (today - d.getTime()) / 864e5 > 7) old++; });
      out.cases = { open: open, old: old };
    } catch (e) { errLog_(e, 'Workspace:311'); }
    out.sync = { stock: stockInfo_(), po: poInfo_(), sched: schedSyncInfo_(), rt: rtInfo_() };
    try { out.backup = JSON.parse(schedProp_('LAST_BACKUP') || 'null'); } catch (e) {}
    try { out.mailQuota = MailApp.getRemainingDailyQuota(); } catch (e) {}
  }
  return out;
}

function wsCodeStatus_(projs, today) {
  var all = csAll_(false), off = {}, R = [];
  Object.keys(all).forEach(function (k) { if (all[k].level === 'off') off[k] = all[k]; });
  var nm = function (r) { return csReasonName_(r.reason); }, pd = function (s) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s || '')); return m ? new Date(+m[3], +m[2] - 1, +m[1]).getTime() : null; };
  // newly retired: Admin rows updated in the last 14 days (both levels)
  Object.keys(all).forEach(function (k) { var r = all[k], t = pd(r.updated); if (!r.auto && t != null && today - t <= 14 * 864e5) R.push({ code: k, level: r.level, reason: nm(r), replace: r.replace || '', at: String(r.updated || '').split(' ')[0], by: r.by || '' }); });
  R.sort(function (a, b) { return (pd(b.at) || 0) - (pd(a.at) || 0); });
  var inOrd = [], inBom = [];
  ordAll_().forEach(function (o) {
    if (ordAgeDays_(o.issueDate) > 120) return; var st = wsOrderState_(o).key; if (st === 'rejected') return;
    (o.items || []).forEach(function (it) { var k = ordCodeKey_(it.code); if (off[k]) inOrd.push({ id: o.id, des: o.des || '', state: st, code: k, material: it.material || '', reason: nm(off[k]), replace: off[k].replace || '' }); });
  });
  projs.forEach(function (p) { (p.items || []).forEach(function (x) { var k = ordCodeKey_(x.code); if (off[k]) inBom.push({ project: p.project, code: k, material: x.material || '', qty: x.qty, reason: nm(off[k]), replace: off[k].replace || '' }); }); });
  var keys = {}; Object.keys(off).forEach(function (k) { keys[k] = 1; });
  var on = {}, desc = {}, unit = {};
  if (Object.keys(keys).length) stockRowsFor_(keys).forEach(function (row) {
    var f = row.split('\t'), k = ordCodeKey_(f[0]); if (!keys[k]) return; var q = saNum_(f[3]);
    if (q != null) on[k] = Math.round(((on[k] || 0) + q) * 1000) / 1000; desc[k] = desc[k] || f[1]; unit[k] = unit[k] || f[4];
  });
  var left = Object.keys(on).filter(function (k) { return on[k] > 0; }).map(function (k) { return { code: k, desc: desc[k] || '', qty: on[k], unit: unit[k] || '', reason: nm(off[k]), replace: off[k].replace || '' }; })
    .sort(function (a, b) { return b.qty - a.qty; });
  return { recent: R.slice(0, 10), recentN: R.length, inOrd: inOrd.slice(0, 30), inOrdN: inOrd.length, inBom: inBom.slice(0, 30), inBomN: inBom.length, left: left.slice(0, 15), leftN: left.length };
}

// ── Project 360 ─────────────────────────────────────────────────────
// base = schedule ProjectNo (PP1024); BOM projects are matched by prefix (PP1024D01, PP1024D02)
function wsBase_(p) { var k = bomKey_(p), m = /^([A-Z]+\d+)[A-Z]/.exec(k); return m ? m[1] : k; }
function getProjects(token) { apiOnly_();
  var t0 = Date.now(), out = wsProjectsC_();
  perf_('getProjects', t0);
  return out;
}
function wsProjectsC_() { return wsCached_('projects', ['bom', 'sched'], '', wsProjects_); }
function wsProjects_() {
  var sched = [], by = {}, today = wsToday_();
  try { sched = schedCached_(); } catch (e) {}
  var get = function (b) { return by[b] || (by[b] = { base: b, customer: '', mva: '', next: null, nextLabel: '', delivery: '', bom: [], total: 0, ready: 0, short: 0, late: 0 }); };
  sched.forEach(function (r) {
    var b = bomKey_(r[0]); if (!b) return;
    var P = get(b); P.customer = P.customer || r[4]; P.mva = P.mva || r[1]; P.delivery = P.delivery || r[7] || r[6] || r[5];
    var d = bomDate_(r[9]);
    if (d != null && d >= today && (P.next == null || d < P.next)) { P.next = d; P.nextLabel = String(r[8]).trim() + ' Start'; }
  });
  var snap = null; try { snap = bomSnapGet_(); } catch (e) { errLog_(e, 'Workspace:338'); }
  (snap && snap.projects || []).forEach(function (p) {
    var b = wsBase_(p.project), hit = null;
    Object.keys(by).forEach(function (x) { if (bomKey_(p.project).indexOf(x) === 0 && (!hit || x.length > hit.length)) hit = x; });
    var P = get(hit || b);
    P.bom.push({ project: p.project, status: p.status });
    if (p.status !== 'active') return;
    var c = p.count || {}; P.total += p.total || 0; P.ready += (c.ok || 0) + (c.incoming || 0); P.short += c.short || 0; P.late += c.late || 0;
  });
  var list = Object.keys(by).map(function (b) { var P = by[b]; P.pct = P.total ? Math.round(P.ready / P.total * 100) : null; P.nextDate = bomFmt_(P.next);
    P.daysLeft = P.next != null ? Math.round((P.next - today) / 864e5) : null; return P; })
    .filter(function (P) { return P.bom.length || P.next != null; })
    .sort(function (a, b) { return (a.bom.some(function (x) { return x.status === 'active'; }) ? 0 : 1) - (b.bom.some(function (x) { return x.status === 'active'; }) ? 0 : 1) ||
      (a.next == null ? 9e15 : a.next) - (b.next == null ? 9e15 : b.next); });
  return { projects: list.slice(0, 200), built: snap && snap.built || '' };
}
function getProject360(token, base) { apiOnly_();
  var t0 = Date.now(), B = bomKey_(base);
  if (!B) throw new Error('ไม่ระบุโปรเจกต์');
  var out = wsCached_('p360', ['bom', 'sched', 'ord', 'iss', 'po'], B + '|' + (schedProp_('P360_CFG') || ''), function () { return wsProject360_(B); });
  out.admin = isAdmin_(token);
  if (out.admin) { try { lodP360_(out, B); } catch (e) { errLog_(e, 'lodP360_'); } }   // List of Drawing issues (Admin)
  perf_('getProject360', t0);
  return out;
}
function wsProjOrders_(B) {
  var core = (/^[A-Z]+\d+/.exec(B) || [B])[0], cfg = wsP360Cfg_(), out = { core: core, dept: cfg.dept, names: wsDeptNames_(cfg.deptNames), depts: {}, list: [], lines: 0 };
  if (core.length < 4) return out;
  var by = {}, at = 4 + core.length, cancel = /cancel|ยกเลิก/i;
  wsPendingRows_(function (k) { return k.length > at && k.substr(4, core.length) === core; }).forEach(function (f) {
    var k = ordCodeKey_(f[0]), dp = k.charAt(at), pr = String(f[1] || '').trim(), key = dp + '|' + (pr || '-');
    out.lines++; out.depts[dp] = (out.depts[dp] || 0) + 1;
    var g = by[key] || (by[key] = { pr: pr, dept: dp, spec: String(f[3] || '').trim(), by: f[12] || '', req: f[6] || '', items: [], open: 0, po: 0, done: 0, cancel: 0, due: null, due0: null, pos: [] });
    var st = String(f[4] || ''), isC = cancel.test(st), isD = !isC && ORD_PO_DONE.test(st), due = bomDate_(f[9]) || bomDate_(f[7]);
    if (isC) g.cancel++; else if (isD) g.done++; else { g.open++; if (String(f[2] || '').trim()) g.po++; if (due != null && (g.due == null || due > g.due)) g.due = due; if (due != null && (g.due0 == null || due < g.due0)) g.due0 = due; }
    if (f[2] && g.pos.indexOf(f[2]) < 0) g.pos.push(f[2]);
    if (bomDate_(f[6]) != null && (bomDate_(g.req) == null || bomDate_(f[6]) < bomDate_(g.req))) g.req = f[6];
    if (g.items.length < 40) g.items.push({ code: f[0], name: f[5], qty: Number(f[13]) || 0, unit: f[14] || '', po: f[2] || '', status: st, due: f[9] || f[7] || '', st: isC ? 'cancel' : isD ? 'done' : f[2] ? 'po' : 'pr' });
  });
  var today = wsToday_();
  out.list = Object.keys(by).map(function (k) {
    var g = by[k], live = g.open + g.done;
    g.state = !live ? 'cancel' : !g.open ? 'done' : g.done ? 'part' : g.po === g.open ? 'po' : 'pr';
    g.late = g.open && g.due0 != null && g.due0 < today ? Math.round((today - g.due0) / 864e5) : 0;   // any open line past its due date
    g.due = bomFmt_(g.due); delete g.due0; g.n = g.open + g.done + g.cancel;
    return g;
  }).sort(function (a, b) { return (a.state === 'done' || a.state === 'cancel' ? 1 : 0) - (b.state === 'done' || b.state === 'cancel' ? 1 : 0) || (bomDate_(b.req) || 0) - (bomDate_(a.req) || 0); }).slice(0, 80);
  return out;
}
function wsProject360_(B) {
  var today = wsToday_(), cfgP = wsP360Cfg_().procs, showP = {};
  cfgP.forEach(function (p) { showP[String(p).toUpperCase()] = 1; });
  var out = { base: B, sched: [], bom: [], short: [], orders: [], exports: [], issues: [], events: [], procFilter: cfgP };
  var sched = []; try { sched = schedCached_(); } catch (e) {}
  sched.forEach(function (r) {
    if (bomKey_(r[0]) !== B) return;
    out.sched.push({ process: String(r[8]).trim(), start: r[9], finish: r[10], mva: r[1], volt: r[2], customer: r[4], purchaser: r[3], delivery: r[7] || r[6] || r[5] });
  });
  var info = out.sched[0] || {}; out.customer = info.customer || ''; out.mva = info.mva || ''; out.volt = info.volt || ''; out.delivery = info.delivery || '';
  out.sched.forEach(function (s) {
    if (cfgP.length && !showP[String(s.process).toUpperCase()]) return;
    var d = bomDate_(s.start); if (d != null) out.events.push({ t: d, label: s.process + ' Start', kind: 'sched' });
  });
  if (bomDate_(out.delivery) != null) out.events.push({ t: bomDate_(out.delivery), label: 'Delivery', kind: 'delivery' });
  var snap = null; try { snap = bomSnapGet_(); } catch (e) { errLog_(e, 'Workspace:401'); }
  var exp = {}; try { exp = bomExpLast_(); } catch (e) { errLog_(e, 'Workspace:402'); }
  var cfg = bomCfg_(), ob = String(cfg.orderBy || 'DS13').toUpperCase(), codes = {};
  (snap && snap.projects || []).forEach(function (p) {
    if (bomKey_(p.project).indexOf(B) !== 0) return;
    out.bom.push({ project: p.project, rev: p.rev, title: p.title, status: p.status, needDate: p.needDate, daysLeft: p.daysLeft, count: p.count, total: p.total, imported: p.imported, closed: p.closed });
    var imp = bomDate_(p.imported); if (imp != null) out.events.push({ t: imp, label: 'Import BOM ' + p.project.substring(B.length), kind: 'bom' });
    (exp[p.project] || []).forEach(function (e) {
      out.exports.push({ project: p.project, t: e.t, kind: e.k, n: e.n, pdf: e.pdf, xlsx: e.xlsx });
      var d = bomDate_(e.t); if (d != null) out.events.push({ t: d, label: 'Export ใบเบิก ' + p.project.substring(B.length), kind: 'export' });
    });
    if (p.status !== 'active') return;
    p.items.forEach(function (x) {
      if (x.st !== 'short' && x.st !== 'late') return;
      var k = ordCodeKey_(x.code), S = codes[k];
      if (!S) { S = codes[k] = { code: x.code, material: x.material, unit: x.unit, by: x.by || '', mine: String(x.by || '').toUpperCase() === ob, short: 0, late: 0, eta: '', sets: [], orders: [] }; out.short.push(S); }
      S.short += x.short || 0; S.late += x.late || 0; if (x.eta) S.eta = x.eta; S.sets.push(p.project.substring(B.length) || p.project);
    });
  });
  var tot = 0, ready = 0; out.bom.forEach(function (b) { if (b.status !== 'active') return; var c = b.count || {}; tot += b.total || 0; ready += (c.ok || 0) + (c.incoming || 0); });
  out.pct = tot ? Math.round(ready / tot * 100) : null;
  out.short.sort(function (a, b) { return (b.short ? 1 : 0) - (a.short ? 1 : 0) || b.short - a.short; });
  // orders for this project (remark FOR PROJECT …) or holding its short CODEs
  try {
    ordAll_().forEach(function (o) {
      var st = wsOrderState_(o); if (st.key === 'rejected') return;
      var forMe = bomKey_(o.remark).indexOf('FORPROJECT' + B) >= 0, mine = [];
      (o.items || []).forEach(function (it) { var S = codes[ordCodeKey_(it.code)]; if (S) { mine.push(it.code); S.orders.push({ id: o.id, stateTh: st.label, qty: it.qty }); } });
      if (!forMe && !mine.length) return;
      out.orders.push({ id: o.id, spec: o.spec, date: o.issueDate, items: (o.items || []).length, state: st.key, stateTh: st.label, codes: mine });
      var d = bomDate_(o.issueDate); if (d != null) out.events.push({ t: d, label: 'ใบสั่ง ' + o.id, kind: 'order' });
    });
    out.orders.reverse();
  } catch (e) { errLog_(e, 'Workspace:434'); }
  // Order Project = Pending Order lines whose CODE carries the project number: XXXX + PP1043 + unit letter (position 11) + XXXXX
  try { out.projOrd = wsProjOrders_(B); } catch (e) { console.warn('wsProjOrders_', e); out.projOrd = null; }
  // cases that mention the project
  try {
    wsIssues_().forEach(function (x) { if (bomKey_(x.project + ' ' + x.desc).indexOf(B) >= 0) out.issues.push({ id: x.id, project: x.project, desc: String(x.desc).substring(0, 120), status: x.status, date: x.date }); });
    out.issues = out.issues.reverse().slice(0, 8);
  } catch (e) { errLog_(e, 'Workspace:441'); }
  out.events.push({ t: today, label: 'วันนี้', kind: 'today' });
  // one marker per day: "LCC Start · RCC Start"
  var rank = { today: 0, delivery: 1, sched: 2, export: 3, order: 4, bom: 5 }, day = {};
  out.events.forEach(function (e) {
    var g = day[e.t] || (day[e.t] = { t: e.t, labels: [], kind: e.kind });
    if (g.labels.indexOf(e.label) < 0) g.labels.push(e.label);
    if (rank[e.kind] < rank[g.kind]) g.kind = e.kind;
  });
  out.events = Object.keys(day).map(function (k) { return day[k]; }).sort(function (a, b) { return a.t - b.t; })
    .map(function (g) { return { date: bomFmt_(g.t), label: g.labels.join(' · '), kind: g.kind, days: Math.round((g.t - today) / 864e5) }; });
  return out;
}
