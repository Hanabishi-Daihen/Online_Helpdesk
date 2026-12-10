/**
 * 🤖 ผู้ช่วย AI (Google Gemini API) — Admin only for now; later also people Admin picks (Settings → เมนู → 👥, menu "ai").
 *
 * The API key lives ONLY in Script Properties (AI_GEMINI_KEY): never in the code, the repo, the Config sheet or the page.
 * Admin enters it on the settings page; the page only ever sees whether a key is set and its last 4 characters.
 * Every request goes from this server to generativelanguage.googleapis.com (UrlFetchApp, scope script.external_request).
 *
 * Three jobs (aiAsk kind):
 *   ask   — a question in plain words about the system's data. Gemini may call the read-only tools below (stock search,
 *           Item 360, Stock Alert, order tracking, Project 360, cases, forecast); each tool runs the page's own function
 *           with the caller's token, so the AI sees only what this person may see (prices follow priceOk_).
 *   issue — one case: summary, likely cause, steps, similar solved cases, a draft reply.
 *   stock — Stock Alert written up for a supervisor.
 * Each call is logged in the AiLog sheet (who, kind, tokens, time) and counted against a per-person daily limit.
 */
var AI_KEY_PROP = 'AI_GEMINI_KEY', AI_HOST = 'https://generativelanguage.googleapis.com/v1beta/';
var AI_DEF = { model: 'gemini-2.5-flash', limit: 50, users: false, maxOut: 4096 };
var AI_LOG = 'AiLog', AI_LOG_HEAD = ['TIME', 'WHO', 'KIND', 'INPUT', 'MODEL', 'IN_TOK', 'OUT_TOK', 'MS', 'RESULT'];

function aiCfg_() { var c = {}; try { c = JSON.parse(schedProp_('AI_CFG') || '{}') || {}; } catch (e) {} var o = {}; Object.keys(AI_DEF).forEach(function (k) { o[k] = c[k] == null ? AI_DEF[k] : c[k]; }); return o; }
function aiKey_() { return String(PropertiesService.getScriptProperties().getProperty(AI_KEY_PROP) || ''); }
function aiModel_(m) { return String(m || '').replace(/^models\//, '').replace(/[^A-Za-z0-9._-]/g, '').substring(0, 80); }
function aiWho_() { var u = typeof __user !== 'undefined' ? __user : null; return u && u.e ? (u.a ? 'Admin ' + (u.n || u.e) : u.e) : 'Admin ' + (__admName || ''); }

// Admin always · a signed-in person when Admin turned "ให้ผู้ใช้ที่เลือกใช้ได้" on AND opened the "ai" menu for them
function aiAllowed_(token) {
  if (isAdmin_(token)) return true;
  if (!aiCfg_().users) return false;
  var u = typeof __user !== 'undefined' ? __user : null; if (!u || !u.e) return false;
  try { var x = usrFind_(u.e); return !!(x && x.st === 'active' && x.m && x.m.ai === 1); } catch (e) { return false; }
}
function aiRequire_(token) { if (!aiAllowed_(token)) throw new Error('ผู้ช่วย AI ยังไม่ได้เปิดให้บัญชีนี้ — ติดต่อ Admin'); }

// one HTTPS call to Gemini → the parsed answer; clear Thai messages for the usual failures
function aiFetch_(path, body) {
  var key = aiKey_(); if (!key) throw new Error('ยังไม่ได้ใส่ API Key ของ Gemini — Admin: ตั้งค่าระบบ → 🤖 ผู้ช่วย AI');
  var opt = { method: body ? 'post' : 'get', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch(AI_HOST + path, opt), code = res.getResponseCode(), txt = res.getContentText(), j = null;
  try { j = JSON.parse(txt); } catch (e) {}
  if ((code === 400 || code === 401) && !/[?&]key=/.test(path) && /API key not valid|API_KEY_INVALID|UNAUTHENTICATED/i.test(txt)) {   // some key types are only accepted as ?key=
    res = UrlFetchApp.fetch(AI_HOST + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'key=' + encodeURIComponent(key), opt); code = res.getResponseCode(); txt = res.getContentText(); j = null;
    try { j = JSON.parse(txt); } catch (e) {}
  }
  if (code === 200 && j) return j;
  var m = j && j.error && j.error.message || String(txt || '').substring(0, 200);
  if (/API key not valid|API_KEY_INVALID|UNAUTHENTICATED/i.test(m) || code === 401) throw new Error('API Key ไม่ถูกต้อง — ตรวจ Key ที่ ตั้งค่าระบบ → 🤖 ผู้ช่วย AI');
  if (code === 403) throw new Error('Key นี้ใช้ Gemini API ไม่ได้ (403) — เปิด Generative Language API ในโปรเจกต์ของ Key: ' + m);
  if (code === 404) throw new Error('ไม่พบรุ่น AI ที่เลือก (404) — กด "โหลดรายชื่อรุ่น" แล้วเลือกใหม่: ' + m);
  if (code === 429) throw new Error('ใช้ Gemini เกินโควตา (429) — รอสักครู่ หรือเพิ่มโควตาใน Google AI Studio');
  throw new Error('Gemini ตอบผิดพลาด (' + code + '): ' + m);
}

// ── log + daily limit ──
function aiLog_(row) {
  try {
    var ss = ss_(), sh = ss.getSheetByName(AI_LOG);
    if (!sh) { sh = ss.insertSheet(AI_LOG); sh.getRange(1, 1, 1, AI_LOG_HEAD.length).setValues([AI_LOG_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
    var at = sh.getLastRow() + 1; ensureRows_(sh, at); var rg = sh.getRange(at, 1, 1, AI_LOG_HEAD.length); rg.setNumberFormat('@'); rg.setValues([row]);
  } catch (e) { errLog_(e, 'aiLog_'); }
}
function aiDayKey_(who) { return 'ai_n_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, who + '|' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd'))); }
function aiCount_(who, add) {
  var C = CacheService.getScriptCache(), k = aiDayKey_(who), n = Number(C.get(k) || 0);
  if (add) { n++; C.put(k, String(n), 86400); }
  return n;
}

// ── read-only tools Gemini may call (ask) ──
var AI_TOOLS = [
  { name: 'search_stock', description: 'ค้นหาสินค้าคงคลัง (Item stock) ด้วย CODE หรือคำในรายละเอียด คืนจำนวนคงเหลือ หน่วย คลัง ผู้สั่งล่าสุด (และราคาถ้าผู้ถามมีสิทธิ์)', parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'CODE หรือคำค้น เช่น 43401027 หรือ RELAY' } }, required: ['query'] } },
  { name: 'item_info', description: 'ข้อมูล CODE เดียวแบบละเอียด (Item 360): คงเหลือรายคลัง การใช้ล่าสุด PR/PO ใบสั่ง และการจองใน BOM', parameters: { type: 'OBJECT', properties: { code: { type: 'STRING' } }, required: ['code'] } },
  { name: 'stock_alert', description: 'รายการ Stock Alert: CODE ที่ต่ำกว่า Min หรือหมด ต้องสั่งเติม พร้อมระดับความเร่งด่วน lead time และของที่กำลังเข้า', parameters: { type: 'OBJECT', properties: { only_urgent: { type: 'BOOLEAN', description: 'true = เฉพาะระดับ high / หมด' } } } },
  { name: 'order_track', description: 'ติดตามใบสั่ง: ใบสั่งที่ยังไม่ครบ ขั้นตอนปัจจุบัน (อนุมัติ → PR → PO → ของเข้า) และอายุใบสั่ง', parameters: { type: 'OBJECT', properties: {} } },
  { name: 'project_info', description: 'ภาพรวมโปรเจกต์ (Project 360) เช่น PP1048B: ตารางงาน ความพร้อมของ BOM ของขาด ใบสั่ง และเคสแจ้งปัญหา', parameters: { type: 'OBJECT', properties: { project: { type: 'STRING', description: 'เลขโปรเจกต์ เช่น PP1048B' } }, required: ['project'] } },
  { name: 'find_issues', description: 'ค้นหาเคสแจ้งปัญหา (Helpdesk) ด้วยคำค้น และ/หรือสถานะ', parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' }, status: { type: 'STRING', description: 'New / Waiting / In Progress / Resolved / Closed หรือเว้นว่าง' } } } },
  { name: 'forecast', description: 'พยากรณ์ของขาด: CODE ที่จะขาดตามตารางผลิต วันที่จะขาด และควรสั่งภายในวันไหน', parameters: { type: 'OBJECT', properties: {} } },
  { name: 'production_plan', description: 'แผนผลิต (ตารางงานการผลิต): งานแต่ละขั้นตอน (Process) วันเริ่ม-เสร็จ วันส่งมอบ ลูกค้า MVA ผู้ดูแลโปรเจกต์ และความพร้อมของ BOM · ใช้ตอบ "อีก N วันจะผลิตอะไร", "สัปดาห์นี้มีงานอะไร", "ใครดูแลโปรเจกต์ไหน", "ส่งมอบเดือนนี้มีอะไร" · ช่วงวันนับจากวันนี้ (0 = วันนี้, ติดลบ = ย้อนหลัง)', parameters: { type: 'OBJECT', properties: {
    from_days: { type: 'NUMBER', description: 'เริ่มนับจากวันนี้กี่วัน (ค่าเริ่มต้น 0)' }, to_days: { type: 'NUMBER', description: 'ถึงอีกกี่วัน (ค่าเริ่มต้น 30)' },
    project: { type: 'STRING', description: 'เลขโปรเจกต์ เช่น PP1048B (ระบุแล้วจะได้ทุกขั้นตอนของโปรเจกต์ ไม่จำกัดช่วงวัน)' }, process: { type: 'STRING', description: 'ชื่อขั้นตอน เช่น Assembly, Wiring, Test' },
    owner: { type: 'STRING', description: 'ชื่อผู้ดูแลโปรเจกต์' }, query: { type: 'STRING', description: 'คำค้นอื่น เช่น ชื่อลูกค้า' }, by_delivery: { type: 'BOOLEAN', description: 'true = กรองตามวันส่งมอบแทนวันเริ่ม-เสร็จ' } } } },
  { name: 'project_owner', description: 'ผู้ดูแลโปรเจกต์: ใครดูแลโปรเจกต์ไหน หรือคนนี้ดูแลโปรเจกต์อะไรบ้าง', parameters: { type: 'OBJECT', properties: { project: { type: 'STRING' }, owner: { type: 'STRING' } } } },
  { name: 'find_docs', description: 'ค้นหาเอกสาร Spec / Drawing / ใบสั่ง ในคลังเอกสาร ด้วยคำค้น เลขโปรเจกต์ CODE เลข PO หรือ RQN · คืนชื่อไฟล์ โปรเจกต์ Rev ชนิดไฟล์ (ผู้ใช้เปิดไฟล์ได้ที่เมนู ค้นหาเอกสาร)', parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' } }, required: ['query'] } },
  { name: 'stats_summary', description: 'สถิติและต้นทุน: การเบิกใช้รายเดือน, BOM เทียบของจริง, สุขภาพสต็อก (ค้างนาน หมุนเวียน), การจัดซื้อ (ค้าง เลยกำหนด Lead time) และค่าใช้จ่ายถ้ามีสิทธิ์', parameters: { type: 'OBJECT', properties: {} } },
  { name: 'bom_items', description: 'รายการ CODE ใน BOM ของโปรเจกต์ (Booking BOM) พร้อมสถานะ ok / incoming (PO ทัน) / late (ของมาช้ากว่าวันใช้) / short (ขาด) จำนวนที่ขาด วันของเข้า และผู้สั่ง', parameters: { type: 'OBJECT', properties: { project: { type: 'STRING' }, status: { type: 'STRING', description: 'short / late / incoming / ok หรือเว้นว่าง = ทั้งหมด' } }, required: ['project'] } },
  { name: 'code_usage', description: 'ประวัติการเบิกใช้ของ CODE รายเดือน (24 เดือนล่าสุด) แยกแผนก จาก Shipment · ใช้ตอบ "เบิกเดือนละเท่าไร" "ใช้มากขึ้นไหม"', parameters: { type: 'OBJECT', properties: { code: { type: 'STRING' } }, required: ['code'] } },
  { name: 'check_codes', description: 'ตรวจ CODE หลายตัว: คงเหลือ PR/PO ที่ค้าง ใบสั่งซ้ำที่เปิดอยู่ และสถานะ CODE เลิกใช้ / ใช้แทน', parameters: { type: 'OBJECT', properties: { codes: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['codes'] } }
];
// shrink a page answer so the request stays small: long lists cut, long text cut, private / money-only keys dropped
function aiSlim_(v, d, n) {
  d = d || 0; n = n || 25;
  if (v == null || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.length > 300 ? v.substring(0, 300) + '…' : v;
  if (d > 4) return '…';
  if (Array.isArray(v)) { var a = v.slice(0, n).map(function (x) { return aiSlim_(x, d + 1, n); }); if (v.length > n) a.push('… อีก ' + (v.length - n) + ' รายการ'); return a; }
  var o = {}; Object.keys(v).forEach(function (k) { if (/^_|email|token|^admin$/i.test(k)) return; o[k] = aiSlim_(v[k], d + 1, n); }); return o;
}
// counts the AI can trust: for every list (top level or one level down) its full length, and for short text fields
// (status, level, process, owner…) how many rows have each value — computed BEFORE lists are cut for size
function aiCount_by_(L) {
  var by = {}, seen = {};
  L.slice(0, 5000).forEach(function (x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    Object.keys(x).forEach(function (k) { var v = x[k]; if (/^_|email|token|desc|name|text|note|remark|material|spec/i.test(k) || v == null || v === '' || typeof v === 'object' || String(v).length > 40) return; (by[k] = by[k] || {})[v] = (by[k][v] || 0) + 1; });
  });
  Object.keys(by).forEach(function (k) { var n = Object.keys(by[k]).length; if (n < 2 || n > 15) delete by[k]; });
  return by;
}
function aiSummary_(v) {
  var out = {}, add = function (k, L) { if (!Array.isArray(L) || !L.length) return; var o = { total: L.length }, b = aiCount_by_(L); if (Object.keys(b).length) o.count_by = b; out[k] = o; };
  if (Array.isArray(v)) add('list', v);
  else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { if (/^_/.test(k)) return; if (Array.isArray(v[k])) add(k, v[k]); else if (v[k] && typeof v[k] === 'object') Object.keys(v[k]).forEach(function (k2) { if (Array.isArray(v[k][k2])) add(k + '.' + k2, v[k][k2]); }); });
  return out;
}
function aiJson_(v) {
  var sm = aiSummary_(v), pre = Object.keys(sm).length ? '{"summary_all_rows":' + JSON.stringify(sm) + ',"data":' : '', post = pre ? '}' : '';
  var s = JSON.stringify(aiSlim_(v, 0, 40)); if (s.length > 16000) s = JSON.stringify(aiSlim_(v, 0, 12)); if (s.length > 16000) s = s.substring(0, 16000) + '…';
  return pre + s + post;
}
function aiIssueObj_(r) { return { id: r[0], project: r[1], desc: String(r[2] || '').substring(0, 400), reporter: r[3], section: r[4], category: r[5], date: r[7], status: r[8], priority: r[10], assignee: r[14], closed: r[15] }; }
function aiRunTool_(name, a, token) {
  a = a || {};
  try {
    switch (name) {
      case 'search_stock': return searchStock(token, String(a.query || '').substring(0, 80), 'all', '', 1, 20);
      case 'item_info': return getItem360(token, String(a.code || ''));
      case 'stock_alert': {
        var d = saData_(false), it = (d.items || []).filter(function (x) { return a.only_urgent ? (x.level === 'high' || x.isOut) : (x.level === 'high' || x.level === 'mid' || x.level === 'low'); });
        var lv = {}; it.forEach(function (x) { var k = x.isOut ? 'หมด' : x.level; lv[k] = (lv[k] || 0) + 1; });
        return { time: d.time, count: d.count, total: it.length, byLevel: lv, items: it.slice(0, 60).map(function (x) { return { code: x.code, desc: x.desc, qty: x.qty, unit: x.unit, min: x.min, level: x.level, isOut: x.isOut, lt: x.lt, incoming: x.incoming, booked: x.booked }; }) };
      }
      case 'order_track': return getOrderTrack(token);
      case 'project_info': return getProject360(token, String(a.project || ''));
      case 'find_issues': {
        var q = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean), st = String(a.status || '').toLowerCase();
        var rows = (getIssues(token) || []).filter(function (r) { var t = r.slice(0, 9).join(' ').toLowerCase(); return (!st || String(r[8]).toLowerCase() === st) && q.every(function (w) { return t.indexOf(w) >= 0; }); });
        var bs = {}, bc = {}; rows.forEach(function (r) { bs[r[8] || '-'] = (bs[r[8] || '-'] || 0) + 1; bc[r[5] || '-'] = (bc[r[5] || '-'] || 0) + 1; });
        return { total: rows.length, byStatus: bs, byCategory: bc, cases: rows.slice(-40).reverse().map(aiIssueObj_) };
      }
      case 'forecast': return getForecast(token);
      case 'production_plan': return aiPlan_(a, token);
      case 'project_owner': return aiOwners_(a);
      case 'find_docs': return aiDocs_(a.query);
      case 'stats_summary': return getStatSummary(token);
      case 'check_codes': return aiCodes_(a.codes);
      case 'bom_items': return aiBomItems_(a);
      case 'code_usage': return aiUsage_(a.code);
    }
    return { error: 'ไม่มีเครื่องมือนี้' };
  } catch (e) { return { error: String(e && e.message || e).substring(0, 200) }; }
}

// ── data helpers for the tools ──
function aiToday_() { var t = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy').split('/'); return new Date(+t[2], +t[1] - 1, +t[0]).getTime(); }
function aiDate_(v) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v || '').trim()); return m && +m[3] > 1950 ? new Date(+m[3], +m[2] - 1, +m[1]).getTime() : null; }
function aiOwnMap_() { try { return getProjectOwners('').m || {}; } catch (e) { return {}; } }
// schedule rows [ProjectNo, MVA, RatingVolt, Purchaser, Customer, DeliveryByPO, NewDelivery, ActualPlanDelivery, Process, Start, Finish]
function aiPlan_(a, token) {
  a = a || {};
  var rows = []; try { rows = schedCached_() || []; } catch (e) {}
  var own = aiOwnMap_(), t0 = aiToday_(), D = 864e5, P = String(a.project || '').toUpperCase().replace(/\s+/g, ''),
    hasWin = a.from_days != null || a.to_days != null || !P, from = t0 + (Number(a.from_days) || 0) * D, to = t0 + (a.to_days == null ? 30 : Number(a.to_days)) * D,
    proc = String(a.process || '').toLowerCase(), who = String(a.owner || '').toLowerCase(), q = String(a.query || '').toLowerCase(), ready = {};
  try { (getProjects(token) || []).forEach(function (p) { ready[p.base] = { bomItems: p.total, ready: p.ready, short: p.short, late: p.late }; }); } catch (e) {}
  var out = [];
  rows.forEach(function (r) {
    var id = String(r[0] || '').toUpperCase(); if (!id) return;
    var k = ownKey_(id), o = own[k] || ['', ''], name = o[0] || 'รอระบุ';
    if (P && id.replace(/\s+/g, '').indexOf(P) < 0) return;
    if (proc && String(r[8]).toLowerCase().indexOf(proc) < 0) return;
    if (who && name.toLowerCase().indexOf(who) < 0) return;
    if (q && r.join(' ').toLowerCase().indexOf(q) < 0) return;
    var st = aiDate_(r[9]), fi = aiDate_(r[10]), dl = aiDate_(r[7]) || aiDate_(r[6]) || aiDate_(r[5]);
    if (hasWin) {
      if (a.by_delivery) { if (dl == null || dl < from || dl > to) return; }
      else { var s0 = st != null ? st : fi, f0 = fi != null ? fi : st; if (s0 == null || s0 > to || f0 < from) return; }
    }
    var x = { project: id, process: r[8], start: r[9], finish: r[10], startsInDays: st == null ? null : Math.round((st - t0) / D), delivery: r[7] || r[6] || r[5], deliveryPO: r[5], customer: r[4], mva: r[1], volt: r[2], purchaser: r[3], owner: name };
    var b = typeof bomKey_ === 'function' ? bomKey_(id) : k; if (ready[b]) x.bom = ready[b];
    out.push(x);
  });
  out.sort(function (x, y) { return (aiDate_(x.start) || 0) - (aiDate_(y.start) || 0); });
  var pj = {}, bp = {}, bo = {}, bw = {};
  out.forEach(function (x) { pj[x.project] = 1; bp[x.process || '-'] = (bp[x.process || '-'] || 0) + 1; bo[x.owner] = (bo[x.owner] || 0) + 1; var w = x.startsInDays == null ? '-' : x.startsInDays < 0 ? 'เริ่มไปแล้ว' : 'สัปดาห์ที่ ' + (Math.floor(x.startsInDays / 7) + 1); bw[w] = (bw[w] || 0) + 1; });
  return { byProcess: bp, byOwner: bo, byWeekFromToday: bw, today: Utilities.formatDate(new Date(t0), 'Asia/Bangkok', 'dd/MM/yyyy'), from: hasWin ? Utilities.formatDate(new Date(from), 'Asia/Bangkok', 'dd/MM/yyyy') : '', to: hasWin ? Utilities.formatDate(new Date(to), 'Asia/Bangkok', 'dd/MM/yyyy') : '',
    rows: out.length, projects: Object.keys(pj).length, plan: out.slice(0, 80) };
}
function aiOwners_(a) {
  a = a || {}; var m = aiOwnMap_(), P = String(a.project || '').toUpperCase().replace(/\s+/g, ''), who = String(a.owner || '').toLowerCase(), L = [];
  Object.keys(m).forEach(function (k) { var n = m[k][0] || 'รอระบุ'; if (P && k.indexOf(P.substring(0, 7)) < 0) return; if (who && n.toLowerCase().indexOf(who) < 0) return; L.push({ project: k, owner: n, source: m[k][1] === 'manual' ? 'Admin ตั้ง' : m[k][1] === 'new' ? 'ยังไม่ระบุ' : 'Control Schedule' }); });
  return { total: L.length, owners: L.slice(0, 120) };
}
function aiDocs_(q) {
  q = String(q || '').trim(); var w = q.toLowerCase().split(/\s+/).filter(function (x) { return x.length >= 2; }).slice(0, 6), out = { query: q, files: [] };
  try {
    var X = docIndex_(false); (X.rows || []).forEach(function (r) {
      if (out.files.length >= 30) return; var t = (r[2] + ' ' + r[3] + ' ' + r[4] + ' ' + r[5] + ' ' + r[8]).toLowerCase();
      if (w.length && w.every(function (x) { return t.indexOf(x) >= 0; })) out.files.push({ name: r[2], project: r[5], rev: r[6], type: r[7], rqn: r[3], ds1: r[4] });
    });
    out.indexed = X.n || (X.rows || []).length;
  } catch (e) { out.error = 'คลังเอกสารยังไม่ได้ซิงค์'; }
  try { var L = docLookup(q); if (L && (L.r.length || L.d.length)) out.purchases = L; } catch (e) {}
  return out;
}
function aiBomItems_(a) {
  var P = String(a.project || '').toUpperCase().replace(/\s+/g, ''), st = String(a.status || '').toLowerCase(), S = bomSnapGet_() || {};
  var L = (S.projects || []).filter(function (p) { return P && String(p.project).toUpperCase().indexOf(P) === 0; });
  if (!L.length) return { error: 'ไม่พบโปรเจกต์ ' + P + ' ใน Booking BOM' };
  return L.slice(0, 3).map(function (p) {
    var it = (p.items || []).filter(function (x) { return !st || x.st === st; });
    return { project: p.project, title: p.title, status: p.status, needDate: p.needDate, daysLeft: p.daysLeft, count: p.count, total: p.total,
      items: it.slice(0, 80).map(function (x) { return { code: x.code, material: x.material, qty: x.qty, unit: x.unit, st: x.st, short: x.short, late: x.late, eta: x.eta, fromStock: x.fromStock, onTime: x.onTime, by: x.by }; }) };
  });
}
function aiUsage_(code) {
  var k = ordCodeKey_(code), A = null; if (!k) return { error: 'ใส่ CODE' };
  try { A = statAgg_(); } catch (e) {} if (!A) return { error: 'ยังไม่มีข้อมูลการเบิก (ซิงค์ Shipment ก่อน)' };
  var cut = Utilities.formatDate(new Date(Date.now() - 730 * 864e5), 'Asia/Bangkok', 'yyyyMM'), m = {}, dep = {}, tot = 0;
  A.list.forEach(function (r) { if (ordCodeKey_(r[0]) !== k || String(r[2]) < cut) return; var q = (+r[3] || 0) - (+r[4] || 0); m[r[2]] = (m[r[2]] || 0) + q; dep[r[1]] = (dep[r[1]] || 0) + q; tot += q; });   // quantities only, no money
  var months = Object.keys(m).sort().map(function (x) { return [x.substring(0, 4) + '-' + x.substring(4), Math.round(m[x] * 100) / 100]; });
  return { code: k, desc: (A.desc || {})[k] || '', months: months, byDept: dep, total24m: Math.round(tot * 100) / 100, avgPerMonth: Math.round(tot / 24 * 100) / 100 };
}
function aiCodes_(codes) {
  var C = (Array.isArray(codes) ? codes : String(codes || '').split(/[\s,;]+/)).map(function (c) { return String(c || '').trim(); }).filter(Boolean).slice(0, 30), only = {}, out = { codes: C };
  if (!C.length) return out;
  try { out.info = orderItemInfo(C); } catch (e) {}
  try { out.duplicates = checkOrderDup(C, ''); } catch (e) {}
  try { C.forEach(function (c) { only[ordCodeKey_(c)] = 1; }); out.status = csAll_(false, only); } catch (e) {}
  return out;
}

var AI_SYS = 'คุณคือผู้ช่วย AI ในระบบ Online Helpdesk & Schedule Portal ของฝ่ายผลิตตู้ควบคุม (DAIHEN ELECTRIC) ' +
  'ผู้ใช้เป็นพนักงานฝ่ายผลิต / ออกแบบ / จัดซื้อ ตอบเป็นภาษาไทย กระชับ ตรงประเด็น ' +
  'ใช้เฉพาะข้อมูลจากเครื่องมือที่ให้มาหรือที่ผู้ใช้ให้ ถ้าข้อมูลไม่พอให้บอกตรง ๆ ห้ามเดาตัวเลข CODE วันที่ หรือราคา ' +
  'อ้าง CODE / เลขโปรเจกต์ / เลขเคสที่ใช้ตอบเสมอ เขียนเป็นข้อความธรรมดา ขึ้นบรรทัดใหม่ได้ ใช้ • นำหน้าแต่ละข้อ ห้ามใช้ตาราง Markdown';

// the whole conversation with Gemini for one request: tools when asked, up to 5 rounds, under 4.5 minutes
function aiRun_(token, sys, contents, opt) {
  opt = opt || {};
  var cfg = aiCfg_(), model = aiModel_(cfg.model) || AI_DEF.model, t0 = Date.now(), use = { in: 0, out: 0 }, used = [];
  for (var round = 0; round < 6; round++) {
    var body = { systemInstruction: { parts: [{ text: opt.bare ? sys : aiSysPlus_(sys) }] }, contents: contents,
      generationConfig: { temperature: opt.temp == null ? 0.3 : opt.temp, maxOutputTokens: Math.min(Math.max(Number(cfg.maxOut) || 4096, 512), 16384) } };
    if (opt.json) body.generationConfig.responseMimeType = 'application/json';
    if (opt.tools && round < 5) body.tools = [{ functionDeclarations: opt.only ? AI_TOOLS.filter(function (t) { return opt.only.indexOf(t.name) >= 0; }) : AI_TOOLS }];
    var j = aiFetch_('models/' + model + ':generateContent', body), um = j.usageMetadata || {};
    use.in += Number(um.promptTokenCount) || 0; use.out += (Number(um.candidatesTokenCount) || 0) + (Number(um.thoughtsTokenCount) || 0);
    var cand = (j.candidates || [])[0];
    if (!cand || !cand.content) {
      var why = j.promptFeedback && j.promptFeedback.blockReason || cand && cand.finishReason || 'ไม่มีคำตอบ';
      throw new Error('Gemini ไม่ตอบคำถามนี้ (' + why + ')');
    }
    var parts = cand.content.parts || [], calls = parts.filter(function (p) { return p.functionCall; });
    if (calls.length && opt.tools && Date.now() - t0 < 240000) {
      contents.push(cand.content);                                  // the model's turn as it came (keeps any thought signatures)
      contents.push({ role: 'user', parts: calls.map(function (p) {
        var f = p.functionCall; used.push(f.name + (f.args && (f.args.query || f.args.code || f.args.project) ? ' ' + (f.args.query || f.args.code || f.args.project) : ''));
        return { functionResponse: { name: f.name, response: { result: aiJson_(aiRunTool_(f.name, f.args, token)) } } };
      }) });
      continue;
    }
    var text = parts.filter(function (p) { return p.text && !p.thought; }).map(function (p) { return p.text; }).join('').trim();
    if (!text && cand.finishReason === 'MAX_TOKENS') throw new Error('คำตอบยาวเกินกำหนด — เพิ่ม "ความยาวคำตอบสูงสุด" ในตั้งค่า หรือถามให้แคบลง');
    return { text: text || '(ไม่มีข้อความตอบกลับ)', model: model, usage: use, tools: used, ms: Date.now() - t0, finish: cand.finishReason || '' };
  }
  throw new Error('AI เรียกข้อมูลหลายรอบเกินไป — ลองถามให้เจาะจงขึ้น');
}

// ── public ──
// kind: ask {q, hist:[[q,a],…]} · issue {id} · stock {}
function aiAsk(token, kind, o) { apiOnly_();
  aiRequire_(token); o = o || {};
  var cfg = aiCfg_(), who = aiWho_(), admin = isAdmin_(token);
  if (!admin && aiCount_(who) >= (Number(cfg.limit) || AI_DEF.limit)) throw new Error('ใช้ผู้ช่วย AI ครบ ' + cfg.limit + ' ครั้งของวันนี้แล้ว — ใช้ได้อีกพรุ่งนี้');
  var t0 = Date.now(), res = null, input = '', err = '';
  try {
    if (kind === 'ask') {
      var q = String(o.q || '').trim().substring(0, 2000); if (!q) throw new Error('พิมพ์คำถามก่อน'); input = q;
      var contents = [];
      (Array.isArray(o.hist) ? o.hist : []).slice(-6).forEach(function (h) { if (h && h[0] && h[1]) { contents.push({ role: 'user', parts: [{ text: String(h[0]).substring(0, 2000) }] }); contents.push({ role: 'model', parts: [{ text: String(h[1]).substring(0, 4000) }] }); } });
      contents.push({ role: 'user', parts: [{ text: q }] });
      res = aiRun_(token, AI_SYS + ' วันนี้คือ ' + nowStr_().split(' ')[0] + ' (วัน/เดือน/ปี ค.ศ.) ใช้เครื่องมือเพื่อดึงข้อมูลจริงก่อนตอบทุกครั้งที่คำถามเกี่ยวกับข้อมูลในระบบ · คำถามเรื่องแผนผลิต / อีกกี่วันผลิตอะไร / ส่งมอบ / ผู้ดูแลโปรเจกต์ ใช้ production_plan หรือ project_owner (แปลง "สัปดาห์หน้า" "เดือนนี้" เป็นจำนวนวันเอง) · หาเอกสารใช้ find_docs · ถามสถิติใช้ stats_summary · ตรวจ CODE หลายตัวใช้ check_codes', contents, { tools: true });
    } else if (kind === 'issue') {
      res = aiIssue_(token, String(o.id || '').trim()); input = String(o.id || '');
    } else if (Object.prototype.hasOwnProperty.call(AI_KINDS, kind)) {
      res = AI_KINDS[kind](token, o); input = res.input || kind; delete res.input;
    } else if (kind === 'stock') {
      res = aiStock_(token); input = 'Stock Alert';
    } else throw new Error('ไม่รู้จักงานนี้');
  } catch (e) { err = String(e && e.message || e); }
  aiCount_(who, true);
  aiLog_([nowStr_(), who, kind, input.substring(0, 300), res ? res.model : aiModel_(cfg.model), res ? res.usage.in : 0, res ? res.usage.out : 0, Date.now() - t0, err ? 'ERR ' + err.substring(0, 200) : 'OK']);
  if (err) throw new Error(err);
  res.q = input; res.left = admin ? null : Math.max(0, (Number(cfg.limit) || AI_DEF.limit) - aiCount_(who));
  return res;
}
// a case's chat (ChatLog JSON: {sender, message, type}) → the last n lines "sender: message"; people's messages only, no file data
function aiChat_(json, n, len) {
  var c = []; try { c = JSON.parse(json || '[]') || []; } catch (e) {}
  return c.filter(function (m) { return m && (m.message || m.text) && m.sender !== 'System'; }).slice(-n).map(function (m) { return (m.sender || '') + ': ' + String(m.message || m.text).substring(0, len); });
}

// one job per page button: plan · project · triage · order · stats · docs
function aiOne_(token, prompt, opt) { return aiRun_(token, AI_SYS, [{ role: 'user', parts: [{ text: prompt }] }], opt || { temp: 0.3 }); }
function aiParse_(res) { try { res.data = JSON.parse(String(res.text || '').replace(/^```(json)?\s*|\s*```$/g, '')); } catch (e) { res.data = null; } return res; }
var AI_KINDS = {
  plan: function (token, o) {
    var days = Math.min(Math.max(Math.round(Number(o.days) || 14), 1), 120), d = aiPlan_({ from_days: 0, to_days: days }, token), dv = aiPlan_({ from_days: 0, to_days: days, by_delivery: true }, token);
    var r = aiOne_(token, 'แผนผลิต ' + days + ' วันข้างหน้า (' + d.from + ' – ' + d.to + ') จากตารางงานการผลิต:\n' + aiJson_(d) + '\n\nส่งมอบในช่วงนี้:\n' + aiJson_(dv) +
      '\n\nสรุปแผนผลิตให้หัวหน้าอ่านเข้าใจใน 1 หน้าจอ: 1) ภาพรวม (กี่โปรเจกต์ กี่งาน) 2) ไล่ตามสัปดาห์/วัน: โปรเจกต์ ขั้นตอน วันเริ่ม-เสร็จ ผู้ดูแล 3) ส่งมอบที่ใกล้ถึง 4) จุดเสี่ยง: งานที่ BOM ยังขาด/ของมาช้า, โปรเจกต์ที่ผู้ดูแล "รอระบุ", งานซ้อนกันมาก · ใช้ • นำหน้า');
    r.input = 'แผนผลิต ' + days + ' วัน'; return r;
  },
  project: function (token, o) {
    var P = String(o.project || '').trim().toUpperCase(); if (!P) throw new Error('ใส่เลขโปรเจกต์ก่อน เช่น PP1048B');
    var d = getProject360(token, P), pl = aiPlan_({ project: P }, token);
    var r = aiOne_(token, 'ข้อมูลโปรเจกต์ ' + P + ' (Project 360 / Booking BOM):\n' + aiJson_(d) + '\n\nแผนผลิตของโปรเจกต์:\n' + aiJson_(pl) +
      '\n\nวิเคราะห์ความเสี่ยงของโปรเจกต์นี้: 1) สถานะโดยรวม (BOM พร้อมกี่ % วันเริ่มผลิต/ส่งมอบ ผู้ดูแล) 2) CODE ที่เสี่ยงขาดหรือของมาช้ากว่าวันใช้ เรียงตามความเร่งด่วน พร้อมเหตุผล (คงเหลือ จอง PR/PO วันที่ของเข้า) 3) สิ่งที่ควรทำก่อน (ใครทำอะไร) ไม่เกิน 5 ข้อ · ใช้ • นำหน้า');
    r.input = 'ความเสี่ยง ' + P; return r;
  },
  triage: function (token, o) {
    var desc = String(o.desc || '').trim(); if (desc.length < 5) throw new Error('พิมพ์รายละเอียดปัญหาก่อน');
    var cats = (o.cats || []).map(String).slice(0, 40), pris = (o.pris || []).map(String).slice(0, 10);
    var r = aiParse_(aiOne_(token, 'ผู้ใช้กำลังแจ้งปัญหาใหม่\nหัวข้อ/โปรเจกต์: ' + String(o.title || '').substring(0, 200) + '\nแผนก: ' + String(o.section || '') + '\nรายละเอียด: ' + desc.substring(0, 1500) +
      '\n\nหมวดที่เลือกได้: ' + JSON.stringify(cats) + '\nระดับความสำคัญที่เลือกได้: ' + JSON.stringify(pris) +
      '\nตอบ JSON เท่านั้น {"category":"หนึ่งในหมวดที่ให้","priority":"หนึ่งในระดับที่ให้","why":"เหตุผลสั้น ๆ","missing":["ข้อมูลที่ควรเพิ่มให้ผู้ดูแลแก้ได้เร็ว เช่น เลขเครื่อง รูป"]} · ความสำคัญสูงสุดเฉพาะเมื่อหยุดสายการผลิตหรืออันตราย', { json: true, temp: 0.1 }));
    if (r.data) { if (cats.indexOf(r.data.category) < 0) r.data.category = ''; if (pris.indexOf(r.data.priority) < 0) r.data.priority = ''; }
    r.input = 'แจ้งปัญหา: ' + desc.substring(0, 80); return r;
  },
  order: function (token, o) {
    var it = (o.items || []).slice(0, 30).map(function (x) { return { code: String(x.code || '').trim(), material: String(x.material || '').substring(0, 120), spec: String(x.spec || '').substring(0, 160), qty: x.qty, unit: x.unit }; }).filter(function (x) { return x.code || x.material; });
    if (!it.length) throw new Error('ใบสั่งยังไม่มีรายการ');
    var chk = aiCodes_(it.map(function (x) { return x.code; }).filter(Boolean));
    var r = aiParse_(aiOne_(token, 'ใบสั่งที่กำลังจะส่ง' + (o.project ? ' (โปรเจกต์ ' + o.project + ')' : '') + ':\n' + JSON.stringify(it) + '\n\nข้อมูลในระบบของ CODE เหล่านี้ (คงเหลือ PR/PO ค้าง ใบสั่งซ้ำ สถานะเลิกใช้):\n' + aiJson_(chk) +
      '\n\nตรวจก่อนส่ง: CODE เลิกใช้/มีของใช้แทน, สั่งซ้ำกับใบสั่งหรือ PR/PO ที่ยังค้าง, มีของในคลังพออยู่แล้ว, จำนวนผิดปกติ (0, ติดลบ, มากเกินเทียบหน่วย), ไม่มี CODE หรือรายละเอียดไม่พอ, หน่วยไม่สอดคล้อง ' +
      '· ตอบ JSON เท่านั้น {"verdict":"ok|warn|stop","summary":"สรุป 1 ประโยค","items":[{"code":"CODE หรือชื่อรายการ","level":"warn|stop|info","msg":"ปัญหาและสิ่งที่ควรทำ"}]} · items เฉพาะรายการที่มีข้อสังเกต', { json: true, temp: 0.1 }));
    r.input = 'ตรวจใบสั่ง ' + it.length + ' รายการ'; return r;
  },
  stats: function (token, o) {
    var d = getStatSummary(token); if (!d || d.none) throw new Error('ยังไม่มีสรุปสถิติ — กด ↻ คำนวณใหม่ ที่หน้าสถิติและต้นทุนก่อน');
    var f = String(o.focus || '').substring(0, 200);
    var r = aiOne_(token, 'สรุปสถิติและต้นทุน (คำนวณล่าสุด ' + (d.built || '') + '):\n' + aiJson_(d) + '\n\n' + (f ? 'ผู้ใช้อยากรู้: ' + f + '\n' : '') +
      'อธิบายเป็นภาษาคน: 1) แนวโน้มสำคัญ (เบิกเพิ่ม/ลด เดือนไหน แผนกไหน เพราะอะไรเท่าที่ข้อมูลบอก) 2) จุดผิดปกติ (สต็อกค้างนาน สั่งเลยกำหนด BOM ไม่ตรง' + (d.money ? ' ราคาสูงผิดปกติ' : '') + ') 3) ข้อแนะนำ ไม่เกิน 4 ข้อ · ใช้ • นำหน้า · ห้ามเดาตัวเลขที่ไม่มีในข้อมูล');
    r.input = 'อธิบายสถิติ' + (f ? ': ' + f : ''); return r;
  },
  docs: function (token, o) {
    var q = String(o.q || '').trim(); if (!q) throw new Error('พิมพ์สิ่งที่ต้องการหาก่อน');
    var r = aiRun_(token, AI_SYS + ' งานนี้คือช่วยหาเอกสาร: เรียก find_docs ด้วยคำค้นสั้น ๆ (เลขโปรเจกต์ CODE ชื่ออุปกรณ์ ภาษาอังกฤษ) ลองหลายคำได้ แล้วตอบรายการไฟล์ที่ตรงที่สุด (ชื่อไฟล์ โปรเจกต์ Rev) พร้อมบอกให้เปิดที่เมนู ค้นหาเอกสาร',
      [{ role: 'user', parts: [{ text: q }] }], { tools: true, only: ['find_docs', 'item_info', 'project_info', 'search_stock'] });
    r.input = 'ค้นเอกสาร: ' + q; return r;
  }
};

// one case → { text, data: { summary, cause, steps[], similar[{id, why}], reply } }
function aiIssue_(token, id) {
  if (!id) throw new Error('เลือกเคสก่อน');
  var r = getIssueFull(token, id); if (!r) throw new Error('ไม่พบเคส ' + id);
  var chat = aiChat_(r[9], 20, 400);
  var me = aiIssueObj_(r), bg = function (s) { s = String(s || '').replace(/\s+/g, '').toLowerCase(); var o = {}; for (var i = 0; i < s.length - 1; i++) o[s.substr(i, 2)] = 1; return o; };
  var B = bg(r[2]), sim = (getIssues(token) || []).filter(function (x) { return x[0] !== r[0] && /resolved|closed/i.test(x[8]); }).map(function (x) {
    var b = bg(x[2]), k = Object.keys(b), hit = k.filter(function (g) { return B[g]; }).length, sc = k.length ? hit / (k.length + Object.keys(B).length - hit) : 0;
    if (x[5] && x[5] === r[5]) sc += 0.15; if (x[4] && x[4] === r[4]) sc += 0.05; return [sc, x];
  }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 5).filter(function (s) { return s[0] > 0.08; }).map(function (s) {
    var x = s[1], last = aiChat_(x[9], 3, 300).join(' | ');
    var o = aiIssueObj_(x); o.lastMessages = last; return o;
  });
  var prompt = 'เคสที่ต้องช่วย:\n' + JSON.stringify(me) + '\nบทสนทนาในเคส (เก่า → ใหม่):\n' + (chat.join('\n') || '(ไม่มี)') +
    '\n\nเคสที่แก้แล้วและคล้ายกัน:\n' + (sim.length ? JSON.stringify(sim) : '(ไม่พบ)') +
    '\n\nตอบเป็น JSON เท่านั้น รูปแบบ {"summary":"สรุปปัญหา 1-2 ประโยค","cause":"สาเหตุที่น่าจะเป็น (บอกถ้าไม่แน่ใจ)","steps":["ขั้นตอนแก้/ตรวจสอบ"],"similar":[{"id":"เลขเคสที่คล้าย","why":"คล้ายตรงไหน / แก้อย่างไร"}],"reply":"ร่างข้อความตอบผู้แจ้ง สุภาพ กระชับ"} ' +
    'similar ใช้เฉพาะเลขเคสจากรายการที่ให้ ถ้าไม่มีให้เป็น []';
  var res = aiRun_(token, AI_SYS, [{ role: 'user', parts: [{ text: prompt }] }], { json: true, temp: 0.2 }), data = null;
  try { data = JSON.parse(res.text.replace(/^```(json)?\s*|\s*```$/g, '')); } catch (e) {}
  if (data && Array.isArray(data.similar)) { var ok = {}; sim.forEach(function (s) { ok[s.id] = 1; }); data.similar = data.similar.filter(function (s) { return s && ok[s.id]; }); }   // only real case numbers
  res.data = data; res.id = r[0]; return res;
}
// Stock Alert → a write-up for a supervisor
function aiStock_(token) {
  var d = aiRunTool_('stock_alert', {}, token), w = null;
  try { w = typeof swForAlert_ === 'function' ? swForAlert_() : null; } catch (e) {}
  var prompt = 'ข้อมูล Stock Alert ล่าสุด (' + (d.time || '') + '):\n' + aiJson_(d) + (w ? '\n\nรายการเฝ้าระวังพิเศษ:\n' + aiJson_(w) : '') +
    '\n\nเขียนสรุปสำหรับส่งหัวหน้า: 1) ภาพรวม (จำนวนรายการแต่ละระดับ) 2) รายการเร่งด่วนที่ต้องสั่งก่อน พร้อมเหตุผลสั้น ๆ (คงเหลือ vs Min, lead time, ของที่กำลังเข้า) ' +
    '3) ข้อสังเกต / ข้อแนะนำ ไม่เกิน 3 ข้อ · ความยาวไม่เกินหนึ่งหน้าจอ';
  return aiRun_(token, AI_SYS, [{ role: 'user', parts: [{ text: prompt }] }], { temp: 0.3 });
}


// ── 📚 company knowledge (Admin writes it; sent with every question) + 👍/👎 feedback → examples ──
var AI_KB_SHEET = 'AiKnowledge', AI_FB = 'AiFeedback', AI_FB_HEAD = ['TIME', 'WHO', 'KIND', 'QUESTION', 'ANSWER', 'RATING', 'CORRECT ANSWER / NOTE', 'USE AS EXAMPLE'], AI_KB_MAX = 10000, AI_EX_MAX = 8;
function aiKb_() {
  var C = CacheService.getScriptCache(), h = C.get('ai_kb'); if (h != null) return h;
  var t = ''; try { var sh = ss_().getSheetByName(AI_KB_SHEET); if (sh) t = String(sh.getRange(1, 1).getValue() || ''); } catch (e) {}
  try { C.put('ai_kb', t, 3600); } catch (e) {} return t;
}
function aiFbSheet_(make) {
  var ss = ss_(), sh = ss.getSheetByName(AI_FB);
  if (!sh && make) { sh = ss.insertSheet(AI_FB); sh.getRange(1, 1, 1, AI_FB_HEAD.length).setValues([AI_FB_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
// rows Admin ticked "use as example" → [{q, a}] (a 👎 row teaches its corrected answer)
function aiExamples_() {
  var C = CacheService.getScriptCache(), h = C.get('ai_ex'); if (h) { try { return JSON.parse(h); } catch (e) {} }
  var L = []; try { var sh = aiFbSheet_(false), n = sh ? sh.getLastRow() - 1 : 0;
    if (n > 0) sh.getRange(2, 1, n, AI_FB_HEAD.length).getDisplayValues().forEach(function (r) { if (String(r[7]) !== '1') return; var a = r[5] === '👎' ? r[6] : (r[6] ? r[4] + '\n(หมายเหตุ: ' + r[6] + ')' : r[4]); if (r[3] && a) L.push({ kind: r[2], q: r[3].substring(0, 400), a: a.substring(0, 900) }); });
  } catch (e) {}
  L = L.slice(-AI_EX_MAX); try { C.put('ai_ex', JSON.stringify(L), 3600); } catch (e) {} return L;
}
function aiSysPlus_(sys) {
  var kb = aiKb_(), ex = aiExamples_(), t = sys;
  if (kb) t += '\n\n=== ความรู้ของบริษัท (Admin เขียน ใช้เป็นข้อเท็จจริงและกฎในการตอบ) ===\n' + kb.substring(0, AI_KB_MAX);
  if (ex.length) t += '\n\n=== ตัวอย่างคำตอบที่ทีมยืนยันแล้ว (ตอบในแนวเดียวกัน แต่ใช้ข้อมูลล่าสุดจากเครื่องมือเสมอ ห้ามลอกตัวเลขจากตัวอย่าง) ===\n' + ex.map(function (x) { return 'ถาม: ' + x.q + '\nตอบ: ' + x.a; }).join('\n---\n');
  return t + '\n\nถ้าผลจากเครื่องมือมี summary_all_rows / total / by… ให้ใช้ตัวเลขนั้นเมื่อนับหรือสรุป เพราะรายการใน data อาจถูกตัดให้สั้น ห้ามนับเองจากรายการที่ถูกตัด';
}
// anyone who may use the AI: 👍 / 👎 (+ the right answer) on one answer
function aiFeedback(token, f) { apiOnly_();
  aiRequire_(token); f = f || {};
  var good = f.good === true || f.good === 1 || f.good === '1', q = String(f.q || '').trim().substring(0, 500), a = String(f.a || '').substring(0, 3000), note = String(f.note || '').trim().substring(0, 2000);
  if (!q && !a) throw new Error('ไม่มีคำตอบให้ประเมิน');
  var sh = aiFbSheet_(true), at = sh.getLastRow() + 1; ensureRows_(sh, at);
  var rg = sh.getRange(at, 1, 1, AI_FB_HEAD.length); rg.setNumberFormat('@'); rg.setValues([[nowStr_(), aiWho_(), String(f.kind || 'ask').substring(0, 20), q, a, good ? '👍' : '👎', note, '']]);
  return { ok: true };
}
function aiFbList_() {
  var sh = aiFbSheet_(false), n = sh ? sh.getLastRow() - 1 : 0, L = [];
  if (n > 0) { var st = Math.max(2, n - 98); sh.getRange(st, 1, sh.getLastRow() - st + 1, AI_FB_HEAD.length).getDisplayValues().forEach(function (r, i) { L.push({ row: st + i, time: r[0], who: r[1], kind: r[2], q: r[3].substring(0, 300), a: r[4].substring(0, 600), good: r[5] === '👍', note: r[6].substring(0, 600), use: String(r[7]) === '1' }); }); }
  return L.reverse();
}
// Admin: tick / untick one feedback row as an example (at most AI_EX_MAX in use)
function aiFbUse(token, row, use) { apiOnly_();
  requireAdmin_(token); row = Math.round(Number(row));
  var sh = aiFbSheet_(false); if (!sh || row < 2 || row > sh.getLastRow()) throw new Error('ไม่พบรายการ');
  if (use) { var n = sh.getRange(2, 8, sh.getLastRow() - 1, 1).getDisplayValues().filter(function (r) { return String(r[0]) === '1'; }).length; if (n >= AI_EX_MAX && String(sh.getRange(row, 8).getDisplayValue()) !== '1') throw new Error('ใช้เป็นตัวอย่างได้สูงสุด ' + AI_EX_MAX + ' รายการ — เอาอันเก่าออกก่อน'); }
  var r = sh.getRange(row, 8); r.setNumberFormat('@'); r.setValue(use ? '1' : '');
  if (use) { var v = sh.getRange(row, 1, 1, AI_FB_HEAD.length).getDisplayValues()[0]; if (v[5] === '👎' && !String(v[6]).trim()) { r.setValue(''); throw new Error('👎 ที่ไม่มี "คำตอบที่ถูก" ใช้เป็นตัวอย่างไม่ได้'); } }
  CacheService.getScriptCache().remove('ai_ex');
  return aiGetCfg(token);
}
function aiSaveKb(token, text) { apiOnly_();
  requireAdmin_(token); text = String(text || '').replace(/\r/g, '').substring(0, AI_KB_MAX);
  if (/AIza[0-9A-Za-z_\-]{20,}|AQ\.[0-9A-Za-z_\-]{20,}|password\s*[:=]|รหัสผ่าน\s*[:=]/i.test(text)) throw new Error('ห้ามใส่ API Key หรือรหัสผ่านในความรู้ของบริษัท (ข้อความนี้ถูกส่งไปที่ Google ทุกครั้งที่ถาม)');
  var ss = ss_(), sh = ss.getSheetByName(AI_KB_SHEET) || ss.insertSheet(AI_KB_SHEET); var c = sh.getRange(1, 1); c.setNumberFormat('@'); c.setValue(text); c.setWrap(true);
  CacheService.getScriptCache().remove('ai_kb');
  audit_([['Admin', 'แก้ความรู้ของบริษัท (ผู้ช่วย AI)', '', text.length + ' ตัวอักษร']]);
  return aiGetCfg(token);
}

// ── Admin: settings ──
function aiGetCfg(token) { apiOnly_();
  requireAdmin_(token);
  var k = aiKey_(), cfg = aiCfg_(), today = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy'), mon = today.substring(3), u = { today: 0, month: 0, tin: 0, tout: 0, err: 0, recent: [] };
  try {
    var sh = ss_().getSheetByName(AI_LOG), n = sh ? sh.getLastRow() - 1 : 0;
    if (n > 0) sh.getRange(Math.max(2, n - 1998), 1, Math.min(n, 2000), AI_LOG_HEAD.length).getDisplayValues().forEach(function (r) {
      var d = String(r[0]).split(' ')[0];
      if (d.substring(3) === mon) { u.month++; u.tin += Number(r[5]) || 0; u.tout += Number(r[6]) || 0; if (/^ERR/.test(r[8])) u.err++; }
      if (d === today) u.today++;
      u.recent.push({ time: r[0], who: r[1], kind: r[2], input: r[3], ms: Number(r[7]) || 0, ok: !/^ERR/.test(r[8]), msg: /^ERR/.test(r[8]) ? r[8].substring(4) : '' });
    });
    u.recent = u.recent.slice(-15).reverse();
  } catch (e) { errLog_(e, 'aiGetCfg'); }
  var fb = []; try { fb = aiFbList_(); } catch (e) {}
  return { hasKey: !!k, keyTail: k ? k.slice(-4) : '', cfg: cfg, def: AI_DEF, usage: u, kb: aiKb_(), kbMax: AI_KB_MAX, fb: fb, exMax: AI_EX_MAX };
}
function aiSaveCfg(token, c) { apiOnly_();
  requireAdmin_(token); c = c || {};
  var o = aiCfg_();
  if (c.model != null) o.model = aiModel_(c.model) || AI_DEF.model;
  if (c.limit != null) o.limit = Math.min(Math.max(Math.round(Number(c.limit) || AI_DEF.limit), 1), 1000);
  if (c.maxOut != null) o.maxOut = Math.min(Math.max(Math.round(Number(c.maxOut) || AI_DEF.maxOut), 512), 16384);
  if (c.users != null) o.users = !!c.users;
  schedProp_('AI_CFG', JSON.stringify(o));
  audit_([['Admin', 'ตั้งค่าผู้ช่วย AI', o.model, 'จำกัด ' + o.limit + ' ครั้ง/คน/วัน · ผู้ใช้ที่เลือก: ' + (o.users ? 'เปิด' : 'ปิด')]]);
  return aiGetCfg(token);
}
// key '' = remove. The key is never sent back to any page.
function aiSetKey(token, key) { apiOnly_();
  requireAdmin_(token);
  key = String(key || '').trim(); var P = PropertiesService.getScriptProperties();
  if (!key) { P.deleteProperty(AI_KEY_PROP); audit_([['Admin', 'ลบ API Key ของผู้ช่วย AI', '', '']]); return aiGetCfg(token); }
  if (!/^[A-Za-z0-9._\-]{20,300}$/.test(key)) throw new Error('รูปแบบ Key ไม่ถูกต้อง — วางเฉพาะตัว Key (ขึ้นต้นด้วย AIza… หรือ AQ.…) ไม่มีช่องว่างหรือเครื่องหมายคำพูด');   // AI Studio keys: AIza… (classic) or AQ.… (newer)
  P.setProperty(AI_KEY_PROP, key);
  audit_([['Admin', 'ตั้ง API Key ของผู้ช่วย AI', '', '…' + key.slice(-4)]]);
  return aiGetCfg(token);
}
// models this key may use for text: [{ id, name, inLimit, outLimit }]
function aiModels(token) { apiOnly_();
  requireAdmin_(token);
  var j = aiFetch_('models?pageSize=200'), L = (j.models || []).filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && !/embedding|aqa|imagen|tts|image|audio|live/i.test(m.name); })
    .map(function (m) { return { id: aiModel_(m.name), name: m.displayName || aiModel_(m.name), inLimit: m.inputTokenLimit || 0, outLimit: m.outputTokenLimit || 0 }; });
  L.sort(function (a, b) { return a.id < b.id ? 1 : a.id > b.id ? -1 : 0; });
  return { models: L };
}
function aiTest(token) { apiOnly_();
  requireAdmin_(token);
  var t0 = Date.now(), r = aiRun_(token, 'ตอบสั้นที่สุด', [{ role: 'user', parts: [{ text: 'ตอบคำว่า "พร้อมใช้งาน" เท่านั้น' }] }], { temp: 0, bare: true });
  aiLog_([nowStr_(), aiWho_(), 'test', 'ทดสอบการเชื่อมต่อ', r.model, r.usage.in, r.usage.out, Date.now() - t0, 'OK']);
  return { ok: true, text: r.text, model: r.model, ms: r.ms };
}
