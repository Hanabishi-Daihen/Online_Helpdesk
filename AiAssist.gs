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
  { name: 'forecast', description: 'พยากรณ์ของขาด: CODE ที่จะขาดตามตารางผลิต วันที่จะขาด และควรสั่งภายในวันไหน', parameters: { type: 'OBJECT', properties: {} } }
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
function aiJson_(v) { var s = JSON.stringify(aiSlim_(v)); if (s.length > 14000) s = JSON.stringify(aiSlim_(v, 0, 8)); return s.length > 14000 ? s.substring(0, 14000) + '…' : s; }
function aiIssueObj_(r) { return { id: r[0], project: r[1], desc: String(r[2] || '').substring(0, 400), reporter: r[3], section: r[4], category: r[5], date: r[7], status: r[8], priority: r[10], assignee: r[14], closed: r[15] }; }
function aiRunTool_(name, a, token) {
  a = a || {};
  try {
    switch (name) {
      case 'search_stock': return searchStock(token, String(a.query || '').substring(0, 80), 'all', '', 1, 20);
      case 'item_info': return getItem360(token, String(a.code || ''));
      case 'stock_alert': {
        var d = saData_(false), it = (d.items || []).filter(function (x) { return a.only_urgent ? (x.level === 'high' || x.isOut) : (x.level === 'high' || x.level === 'mid' || x.level === 'low'); });
        return { time: d.time, count: d.count, items: it.slice(0, 40).map(function (x) { return { code: x.code, desc: x.desc, qty: x.qty, unit: x.unit, min: x.min, level: x.level, isOut: x.isOut, lt: x.lt, incoming: x.incoming, booked: x.booked }; }) };
      }
      case 'order_track': return getOrderTrack(token);
      case 'project_info': return getProject360(token, String(a.project || ''));
      case 'find_issues': {
        var q = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean), st = String(a.status || '').toLowerCase();
        var rows = (getIssues(token) || []).filter(function (r) { var t = r.slice(0, 9).join(' ').toLowerCase(); return (!st || String(r[8]).toLowerCase() === st) && q.every(function (w) { return t.indexOf(w) >= 0; }); });
        return { total: rows.length, cases: rows.slice(-20).reverse().map(aiIssueObj_) };
      }
      case 'forecast': return getForecast(token);
    }
    return { error: 'ไม่มีเครื่องมือนี้' };
  } catch (e) { return { error: String(e && e.message || e).substring(0, 200) }; }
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
    var body = { systemInstruction: { parts: [{ text: sys }] }, contents: contents,
      generationConfig: { temperature: opt.temp == null ? 0.3 : opt.temp, maxOutputTokens: Math.min(Math.max(Number(cfg.maxOut) || 4096, 512), 16384) } };
    if (opt.json) body.generationConfig.responseMimeType = 'application/json';
    if (opt.tools && round < 5) body.tools = [{ functionDeclarations: AI_TOOLS }];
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
      res = aiRun_(token, AI_SYS + ' วันนี้คือ ' + nowStr_().split(' ')[0] + ' (วัน/เดือน/ปี ค.ศ.) ใช้เครื่องมือเพื่อดึงข้อมูลจริงก่อนตอบทุกครั้งที่คำถามเกี่ยวกับข้อมูลในระบบ', contents, { tools: true });
    } else if (kind === 'issue') {
      res = aiIssue_(token, String(o.id || '').trim()); input = String(o.id || '');
    } else if (kind === 'stock') {
      res = aiStock_(token); input = 'Stock Alert';
    } else throw new Error('ไม่รู้จักงานนี้');
  } catch (e) { err = String(e && e.message || e); }
  aiCount_(who, true);
  aiLog_([nowStr_(), who, kind, input.substring(0, 300), res ? res.model : aiModel_(cfg.model), res ? res.usage.in : 0, res ? res.usage.out : 0, Date.now() - t0, err ? 'ERR ' + err.substring(0, 200) : 'OK']);
  if (err) throw new Error(err);
  res.left = admin ? null : Math.max(0, (Number(cfg.limit) || AI_DEF.limit) - aiCount_(who));
  return res;
}
// a case's chat (ChatLog JSON: {sender, message, type}) → the last n lines "sender: message"; people's messages only, no file data
function aiChat_(json, n, len) {
  var c = []; try { c = JSON.parse(json || '[]') || []; } catch (e) {}
  return c.filter(function (m) { return m && (m.message || m.text) && m.sender !== 'System'; }).slice(-n).map(function (m) { return (m.sender || '') + ': ' + String(m.message || m.text).substring(0, len); });
}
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
  return { hasKey: !!k, keyTail: k ? k.slice(-4) : '', cfg: cfg, def: AI_DEF, usage: u };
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
  var t0 = Date.now(), r = aiRun_(token, 'ตอบสั้นที่สุด', [{ role: 'user', parts: [{ text: 'ตอบคำว่า "พร้อมใช้งาน" เท่านั้น' }] }], { temp: 0 });
  aiLog_([nowStr_(), aiWho_(), 'test', 'ทดสอบการเชื่อมต่อ', r.model, r.usage.in, r.usage.out, Date.now() - t0, 'OK']);
  return { ok: true, text: r.text, model: r.model, ms: r.ms };
}
