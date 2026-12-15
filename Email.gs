/**
 * E-mail — templates, HTML layout, case events, the Admin e-mail editor.
 * (Split out of Code.gs — every .gs file shares one global scope, so nothing else changes.)
 */
// ═════════════════════════════════════════════════════════════════════
//  E-MAIL  —  templates are DATA (EMAIL_DEFAULTS). Admin → Settings → "แก้ไขรูปแบบอีเมล" saves overrides to
//  Settings!B1 (JSON: {templates:{key:{...}}, brand:{...}}). Layout/design lives in emailHtml_().
// ═════════════════════════════════════════════════════════════════════
var EMAIL_CFG = {
  brand: '#cc785c', brandDark: '#a9583e', ink: '#141413', muted: '#6c6a64', line: '#e6dfd8', bg: '#f5f0e8',
  company: 'DAIHEN ELECTRIC CO., LTD.', product: 'Online Helpdesk', senderName: 'DAIHEN Helpdesk'
};
var EMAIL_BASE = JSON.parse(JSON.stringify(EMAIL_CFG));          // pristine copy (brand overrides are applied per run)
var EMAIL_FOOTER_DEFAULT = 'อีเมลฉบับนี้ส่งโดยอัตโนมัติจากระบบแจ้งปัญหาออนไลน์ กรุณาอย่าตอบกลับอีเมลนี้โดยตรง หากต้องการสอบถามเพิ่มเติม ให้ใช้ปุ่มด้านบนเพื่อเปิดเคสและส่งข้อความถึงทีมงาน';
var STATUS_TH = { 'New': 'ใหม่', 'Waiting': 'รอดำเนินการ', 'In Progress': 'กำลังแก้ไข', 'Resolved': 'แก้ไขแล้ว', 'Closed': 'ปิดงาน' };
var STATUS_ORDER = ['New', 'Waiting', 'In Progress', 'Resolved', 'Closed'];
var STATUS_COL = { 'New': '#3b82f6', 'Waiting': '#d97706', 'In Progress': '#7c3aed', 'Resolved': '#059669', 'Closed': '#6b7280' };
var PRIORITY_TH = { 'Low': 'ต่ำ', 'Medium': 'ปานกลาง', 'High': 'สูง', 'Urgent': 'ด่วนมาก' };
var PRIORITY_COL = { 'Low': ['#e0f2fe', '#075985'], 'Medium': ['#fef3c7', '#92400e'], 'High': ['#ffedd5', '#9a3412'], 'Urgent': ['#ffe4e6', '#9f1239'] };
var STATUS_INTRO = {
  'New': 'เคสของคุณถูกบันทึกเข้าระบบแล้ว และกำลังรอทีมงานตรวจสอบ',
  'Waiting': 'เคสของคุณอยู่ในสถานะรอดำเนินการ ทีมงานจะเริ่มดำเนินการโดยเร็วที่สุด',
  'In Progress': 'ทีมงานเริ่มดำเนินการแก้ไขปัญหาของคุณแล้ว',
  'Resolved': 'ปัญหาของคุณได้รับการแก้ไขเรียบร้อยแล้ว หากยังพบปัญหาเดิม สามารถตอบกลับผ่านหน้าติดตามสถานะได้',
  'Closed': 'เคสนี้ปิดงานเรียบร้อยแล้ว ขอบคุณที่แจ้งให้เราทราบ'
};
var EMAIL_DEFAULTS = {
  new_admin:         { enabled: true, subject: '[Helpdesk] เคสใหม่ {{id}}{{urgentTag}} — {{project}}',
                       heading: 'มีเคสแจ้งปัญหาใหม่', intro: '{{reporter}} แจ้งปัญหาในแผนก {{section}} กรุณาตรวจสอบและรับเรื่อง',
                       button: 'เปิดเคสในระบบ', button2: 'ลิงก์หน้าติดตามสถานะ' },
  new_reporter:      { enabled: true, subject: '[Helpdesk] เราได้รับเรื่องของคุณแล้ว ({{id}})',
                       heading: 'เราได้รับเรื่องของคุณแล้ว', intro: 'ขอบคุณที่แจ้งปัญหา ทีมงานจะตรวจสอบและแจ้งความคืบหน้าทางอีเมลนี้ คุณสามารถติดตามสถานะได้ทุกเมื่อจากปุ่มด้านล่าง',
                       button: 'ติดตามสถานะเคส' },
  status_reporter:   { enabled: true, subject: '[Helpdesk] {{id}} — สถานะเปลี่ยนเป็น {{statusLabel}}',
                       heading: 'อัปเดตสถานะเคสของคุณ', intro: '{{statusIntro}}', button: 'ดูความคืบหน้า' },
  status_admin:      { enabled: false, subject: '[Helpdesk] {{id}} เปลี่ยนสถานะเป็น {{statusLabel}}',
                       heading: 'เคสเปลี่ยนสถานะ', intro: '{{id}} เปลี่ยนจาก {{oldStatusLabel}} เป็น {{statusLabel}}', button: 'เปิดเคสในระบบ' },
  assigned_reporter: { enabled: true, subject: '[Helpdesk] {{id}} — มีผู้รับผิดชอบเคสของคุณแล้ว',
                       heading: 'มีผู้รับผิดชอบเคสของคุณแล้ว', intro: '{{assignee}} รับผิดชอบเคสนี้ และจะติดตามจนกว่าปัญหาจะได้รับการแก้ไข', button: 'ดูความคืบหน้า' },
  reply_reporter:    { enabled: true, subject: '[Helpdesk] {{id}} — ทีมงานตอบกลับเคสของคุณ',
                       heading: 'ทีมงานตอบกลับเคสของคุณ', intro: 'มีข้อความใหม่จากทีมงานเกี่ยวกับเคส {{id}}', button: 'เปิดดูและตอบกลับ' },
  reminder_admin:    { enabled: true, subject: '[Helpdesk] เคสค้างเกิน {{days}} วัน: {{count}} รายการ',
                       heading: 'สรุปเคสที่ค้างอยู่', intro: 'มี {{count}} เคสที่ยังไม่ปิดและค้างเกิน {{days}} วัน', button: 'เปิดแดชบอร์ด' }
};

Object.keys(EMAIL_DEFAULTS).forEach(function (k) {
  EMAIL_DEFAULTS[k].showCard = k !== 'reminder_admin';
  EMAIL_DEFAULTS[k].showStepper = (k === 'status_reporter' || k === 'status_admin' || k === 'new_reporter');
});

// Labels shown in the admin editor
var EMAIL_META = {
  new_admin:         { label: 'เคสใหม่ → ผู้ดูแล', desc: 'ส่งทันทีที่มีคนแจ้งปัญหาใหม่ ถึงอีเมลผู้ดูแล (To) และ CC ที่ตั้งไว้ใน Email Notifications' },
  new_reporter:      { label: 'ตอบรับเคส → ผู้แจ้ง', desc: 'ส่งให้ผู้แจ้งที่กรอกอีเมลไว้ เพื่อยืนยันว่าได้รับเรื่องแล้ว พร้อมลิงก์ติดตามสถานะ' },
  status_reporter:   { label: 'เปลี่ยนสถานะ → ผู้แจ้ง', desc: 'ส่งทุกครั้งที่สถานะเคสเปลี่ยน (ผู้ดูแลได้รับสำเนาด้วย)' },
  assigned_reporter: { label: 'มอบหมายผู้รับผิดชอบ → ผู้แจ้ง', desc: 'ส่งเมื่อมีการระบุ/เปลี่ยนผู้รับผิดชอบเคส โดยสถานะไม่ได้เปลี่ยน' },
  reply_reporter:    { label: 'ทีมงานตอบกลับ → ผู้แจ้ง', desc: 'ส่งเมื่อ Admin ตอบข้อความในเคส (ข้อความจะแสดงในกล่องสีฟ้า)' },
  reminder_admin:    { label: 'สรุปเคสค้าง (รายวัน)', desc: 'ส่งตามตัวตั้งเวลา installDailyReminder สรุปเคสที่ค้างเกินจำนวนวันที่ตั้งไว้' },
  status_admin:      { label: 'เปลี่ยนสถานะ → ผู้ดูแล', inactive: true,
                       desc: 'ยังไม่ถูกใช้งานในระบบ — ผู้ดูแลได้รับอีเมลสถานะผ่านเทมเพลต "เปลี่ยนสถานะ → ผู้แจ้ง" อยู่แล้ว' }
};
var EMAIL_VARS = [
  ['id', 'เลขเคส'], ['project', 'หัวข้อปัญหา'], ['description', 'รายละเอียด'], ['reporter', 'ชื่อผู้แจ้ง'],
  ['section', 'แผนก'], ['category', 'หมวดหมู่'], ['priorityLabel', 'ความสำคัญ (ไทย)'], ['priority', 'ความสำคัญ (Urgent...)'],
  ['statusLabel', 'สถานะ (ไทย)'], ['status', 'สถานะ (New...)'], ['statusIntro', 'ข้อความอธิบายสถานะ'],
  ['assignee', 'ผู้รับผิดชอบ'], ['reportedDate', 'วันที่แจ้ง'], ['closedDate', 'วันที่ปิดงาน'],
  ['urgentTag', '" (ด่วนมาก)" เฉพาะเคส Urgent'], ['link', 'ลิงก์เปิดเคส (Admin)'], ['trackLink', 'ลิงก์ติดตามสถานะ']
];

var __emailStore = null;
// Overrides live in Settings!B1 (kept apart from A1 so a big logo can never push them out). Falls back to the legacy A1 key.
// The recipient roster (the list in every To / Cc picker) lives only in the sheet (Settings!B1 → roster) — no addresses in the code.
// Never saved yet → it starts from the addresses already chosen in Settings (Admin + CC e-mails) and is saved there once.
function rosterDefault_() {
  var seen = {}, out = [];
  try { emails_('adminEmails').concat(emails_('ccEmails')).forEach(function (e) { e = String(e).trim().toLowerCase(); if (e && !seen[e]) { seen[e] = 1; out.push({ email: e, name: '' }); } }); } catch (e) { console.warn(e); }
  return cleanRoster_(out).map(function (r) { var n = r.email.split('@')[0]; r.name = n.charAt(0).toUpperCase() + n.slice(1); return r; });
}
function cleanRoster_(arr) {
  var seen = {}, out = [];
  (Array.isArray(arr) ? arr : []).forEach(function (r) {
    var e = String((r && r.email) || '').trim().toLowerCase();
    if (!/^[^@\s,;]+@[^@\s,;]+$/.test(e) || seen[e] || out.length >= 50) return;
    seen[e] = 1;
    out.push({ email: e, name: String((r && r.name) || '').replace(/[\r\n]+/g, ' ').trim().substring(0, 40) || e.split('@')[0] });
  });
  return out;
}
function emailStore_() {
  if (__emailStore) return __emailStore;
  var out = { templates: {}, brand: {}, roster: null };
  try {
    var sh = ss_().getSheetByName(CONFIG.SETTINGS), raw = sh ? String(sh.getRange('B1').getValue() || '') : '';
    if (raw) { var o = JSON.parse(raw); out.templates = o.templates || {}; out.brand = o.brand || {}; if (Array.isArray(o.roster)) out.roster = cleanRoster_(o.roster); }
    else out.templates = settings_().emailTemplates || {};
  } catch (e) { console.warn(e); }
  if (!out.roster) {
    out.roster = rosterDefault_();
    try {                                          // keep it in the sheet from now on (edited at แม่แบบอีเมล → รายชื่ออีเมล)
      var js = JSON.stringify({ templates: out.templates, brand: out.brand, roster: out.roster });
      if (js.length <= 45000) sheet_(CONFIG.SETTINGS).getRange('B1').setNumberFormat('@').setValue(js);
    } catch (e) { console.warn(e); }
  }
  return (__emailStore = out);
}
function emailList_(s) { return String(s || '').split(/[,;\s]+/).filter(function (e) { return /^[^@\s]+@[^@\s]+$/.test(e); }); }
function cleanBrand_(b) {
  b = b || {}; var o = {};
  ['brand', 'brandDark'].forEach(function (k) { if (/^#[0-9a-fA-F]{6}$/.test(String(b[k] || ''))) o[k] = String(b[k]); });
  ['product', 'company', 'senderName', 'footer'].forEach(function (k) {
    var v = String(b[k] == null ? '' : b[k]).replace(/[\r\n]+/g, ' ').trim();
    if (v) o[k] = v.substring(0, k === 'footer' ? 500 : 80);
  });
  return o;
}
function cleanTpl_(s) {
  var o = {};
  if (!s || typeof s !== 'object') return o;
  ['subject', 'heading', 'intro', 'button', 'button2', 'footer'].forEach(function (f) {
    if (s[f] != null && String(s[f]) !== '') o[f] = String(s[f]).substring(0, (f === 'footer' || f === 'intro') ? 1500 : 400);
  });
  ['enabled', 'showStepper', 'showCard'].forEach(function (f) { if (typeof s[f] === 'boolean') o[f] = s[f]; });
  return o;
}
function applyBrand_(draftBrand) {
  Object.keys(EMAIL_BASE).forEach(function (k) { EMAIL_CFG[k] = EMAIL_BASE[k]; });
  var b = cleanBrand_(draftBrand !== undefined && draftBrand !== null ? draftBrand : emailStore_().brand);
  Object.keys(b).forEach(function (k) { EMAIL_CFG[k] = b[k]; });
}

var __settingsCache = null;
function settings_() { if (!__settingsCache) __settingsCache = getSettings(); return __settingsCache; }
function emails_(k) { return String((settings_().admin || {})[k] || '').split(/[,;\s]+/).filter(function (e) { return /@/.test(e); }); }
function tpl_(key, draftOv) {                    // draftOv = unsaved override from the editor (preview / test send)
  var o = {}, d = EMAIL_DEFAULTS[key] || {};
  var ov = (draftOv !== undefined && draftOv !== null) ? cleanTpl_(draftOv) : ((emailStore_().templates || {})[key] || {});
  Object.keys(d).forEach(function (k) { o[k] = d[k]; });
  Object.keys(ov).forEach(function (k) { if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') o[k] = ov[k]; });
  return o;
}
function baseUrl_() { return ScriptApp.getService().getUrl(); }
function link_(id) { return baseUrl_() + '?issue=' + encodeURIComponent(id); }
function trackLink_(id) { return baseUrl_() + '?track=' + encodeURIComponent(id); }
function fill_(str, v) { return String(str == null ? '' : str).replace(/\{\{(\w+)\}\}/g, function (_, k) { return v[k] == null ? '' : String(v[k]); }); }

function vars_(i, extra) {
  var v = {
    id: i.id, project: i.project, description: i.description, reporter: i.reporter, section: i.section, category: i.category,
    priority: i.priority, priorityLabel: PRIORITY_TH[i.priority] || i.priority,
    status: i.status, statusLabel: STATUS_TH[i.status] || i.status, statusIntro: STATUS_INTRO[i.status] || '',
    assignee: i.assignee || 'ยังไม่มีผู้รับผิดชอบ', reportedDate: i.reportedDate, closedDate: i.closedDate || '',
    link: link_(i.id), trackLink: trackLink_(i.id), urgentTag: i.priority === 'Urgent' ? ' (ด่วนมาก)' : ''
  };
  Object.keys(extra || {}).forEach(function (k) { v[k] = extra[k]; });
  return v;
}

// ── HTML building blocks (table layout + inline CSS = works in Gmail / Outlook / mobile) ──
function pill_(text, bg, fg) {
  return '<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:' + bg + ';color:' + fg + ';font-size:12pt;font-weight:700;">' + esc_(text) + '</span>';
}
function button_(label, url, primary) {
  var C = EMAIL_CFG;
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-block;margin:4px 6px 4px 0;"><tr>' +
    '<td bgcolor="' + (primary ? C.brand : '#ffffff') + '" style="border-radius:10px;' + (primary ? '' : 'border:1px solid ' + C.line + ';') + '">' +
    '<a href="' + esc_(url) + '" target="_blank" style="display:inline-block;padding:13px 24px;font-size:16pt;font-weight:700;color:' + (primary ? '#ffffff' : C.ink) +
    ';text-decoration:none;border-radius:10px;font-family:inherit;">' + esc_(label) + '</a></td></tr></table>';
}
function stepper_(status) {
  var idx = STATUS_ORDER.indexOf(status), C = EMAIL_CFG, bar = '', dots = '';
  STATUS_ORDER.forEach(function (s, n) {
    var done = n < idx || status === 'Closed', now = n === idx && status !== 'Closed';
    var col = done ? '#059669' : (now ? C.brand : '#e6dfd8');
    bar += '<td height="5" bgcolor="' + col + '" style="font-size:0;line-height:0;' + (n ? 'border-left:2px solid #ffffff;' : '') + '">&nbsp;</td>';
    dots += '<td align="center" width="20%" style="padding-top:8px;font-size:11pt;line-height:1.3;color:' + (done || now ? C.ink : '#9a968d') + ';font-weight:' + (now ? '700' : '500') + ';">' +
      (done ? '✓ ' : (now ? '● ' : '')) + esc_(STATUS_TH[s]) + '</td>';
  });
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 6px;"><tr>' + bar + '</tr><tr>' + dots + '</tr></table>';
}
function infoRow_(label, valueHtml) {
  return '<tr><td style="padding:8px 12px 8px 0;width:150px;font-size:16pt;color:' + EMAIL_CFG.muted + ';vertical-align:top;">' + esc_(label) +
    '</td><td style="padding:8px 0;font-size:16pt;line-height:1.5;color:' + EMAIL_CFG.ink + ';vertical-align:top;">' + valueHtml + '</td></tr>';
}
function caseCard_(i) {
  var C = EMAIL_CFG, pc = PRIORITY_COL[i.priority] || PRIORITY_COL.Medium, sc = STATUS_COL[i.status] || '#6b7280';
  var rows = infoRow_('ความสำคัญ', pill_(PRIORITY_TH[i.priority] || i.priority, pc[0], pc[1])) +
    infoRow_('สถานะ', pill_(STATUS_TH[i.status] || i.status, sc, '#ffffff')) +
    infoRow_('แผนก / หมวด', esc_(i.section) + ' · ' + esc_(i.category)) +
    infoRow_('ผู้แจ้ง', esc_(i.reporter)) +
    infoRow_('แจ้งเมื่อ', esc_(i.reportedDate)) +
    infoRow_('ผู้รับผิดชอบ', i.assignee ? esc_(i.assignee) : '<span style="color:#9a968d;">ยังไม่มีผู้รับผิดชอบ</span>') +
    (i.closedDate ? infoRow_('ปิดงานเมื่อ', esc_(i.closedDate)) : '');
  var desc = String(i.description || ''); if (desc.length > 600) desc = desc.substring(0, 600) + '…';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ' + C.line + ';border-radius:14px;background:#faf9f5;margin:18px 0;"><tr><td style="padding:18px 20px;">' +
    '<div style="font-size:14pt;font-weight:700;color:' + C.brand + ';letter-spacing:.04em;">#' + esc_(i.id) + '</div>' +
    '<div style="font-size:18pt;font-weight:700;color:' + C.ink + ';line-height:1.4;margin:4px 0 10px;">' + esc_(i.project) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ' + C.line + ';">' + rows + '</table>' +
    '<div style="margin-top:10px;padding:12px 14px;background:#ffffff;border:1px solid ' + C.line + ';border-left:4px solid ' + C.brand + ';border-radius:8px;font-size:16pt;line-height:1.65;color:#3d3d3a;white-space:pre-line;">' + esc_(desc) + '</div>' +
    '</td></tr></table>';
}
function emailHtml_(o) {
  var C = EMAIL_CFG, btns = (o.buttons || []).map(function (b, n) { return button_(b.label, b.url, n === 0); }).join('');
  return '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc_(o.title || '') + '</title></head>' +
    '<body style="margin:0;padding:0;background:' + C.bg + ';font-family:\'Segoe UI\',\'Sarabun\',Tahoma,Arial,sans-serif;">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">' + esc_(o.preheader || '') + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.bg + '"><tr><td align="center" style="padding:24px 12px;">' +
    '<table role="presentation" width="680" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:680px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid ' + C.line + ';">' +
    '<tr><td bgcolor="' + C.brand + '" style="padding:20px 28px;"><table role="presentation" width="100%"><tr>' +
    '<td style="font-size:18pt;font-weight:800;color:#ffffff;">✽ ' + esc_(C.product) + '</td>' +
    '<td align="right" style="font-size:11pt;color:#ffe9e0;letter-spacing:.06em;">' + esc_(C.company) + '</td></tr></table></td></tr>' +
    '<tr><td style="padding:28px 28px 8px;">' +
    '<div style="font-size:18pt;font-weight:800;color:' + C.ink + ';line-height:1.35;">' + esc_(o.heading) + '</div>' +
    '<div style="font-size:16pt;color:#3d3d3a;line-height:1.7;margin-top:8px;">' + esc_(o.intro) + '</div>' +
    (o.stepper && o.issue ? stepper_(o.issue.status) : '') +
    (o.message ? '<div style="margin-top:16px;padding:14px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;font-size:14pt;line-height:1.7;color:#1e3a8a;white-space:pre-line;"><b style="display:block;font-size:16pt;margin-bottom:4px;">' + esc_(o.messageLabel || 'ข้อความ') + '</b>' + esc_(o.message) + '</div>' : '') +
    (o.issue && o.showCard !== false ? caseCard_(o.issue) : '') +
    (o.extraHtml || '') +
    '<div style="margin:6px 0 4px;">' + btns + '</div>' +
    '</td></tr>' +
    '<tr><td style="padding:18px 28px 26px;border-top:1px solid ' + C.line + ';font-size:11pt;line-height:1.7;color:' + C.muted + ';">' +
    esc_(o.footer || EMAIL_CFG.footer || EMAIL_FOOTER_DEFAULT) +
    '<br>© ' + esc_(C.company) + '</td></tr></table></td></tr></table></body></html>';
}
function emailText_(o, v) {
  var L = [o.heading, '', o.intro, ''];
  if (o.issue) L.push('เคส: #' + o.issue.id + ' — ' + o.issue.project, 'สถานะ: ' + (STATUS_TH[o.issue.status] || o.issue.status), 'ความสำคัญ: ' + (PRIORITY_TH[o.issue.priority] || o.issue.priority), '');
  if (o.message) L.push((o.messageLabel || 'ข้อความ') + ': ' + o.message, '');
  (o.buttons || []).forEach(function (b) { L.push(b.label + ': ' + b.url); });
  return L.join('\n');
}

// Build one e-mail: {subject, html, text, enabled, extraTo, extraCc}. draft = {tpl, brand} from the admin editor (unsaved).
function renderEmail_(key, issue, extra, draft) {
  applyBrand_(draft ? draft.brand : undefined);
  var t = tpl_(key, draft ? draft.tpl : undefined), v = vars_(issue, extra), isAdminMail = /_admin$/.test(key);
  var buttons = [{ label: fill_(t.button, v), url: isAdminMail ? v.link : v.trackLink }];
  if (t.button2 && isAdminMail) buttons.push({ label: fill_(t.button2, v), url: v.trackLink });
  var o = {
    title: fill_(t.subject, v), preheader: fill_(t.intro, v), heading: fill_(t.heading, v), intro: fill_(t.intro, v), issue: issue,
    stepper: t.showStepper === true, showCard: t.showCard !== false,
    message: v.message || '', messageLabel: v.messageLabel || '', buttons: buttons, footer: t.footer ? fill_(t.footer, v) : ''
  };
  return { subject: fill_(t.subject, v).replace(/[\r\n]+/g, ' '), html: emailHtml_(o), text: emailText_(o, v), enabled: t.enabled !== false,
    extraTo: emailList_(t.extraTo), extraCc: emailList_(t.extraCc) };
}

function logMail_(ev, id, to, subject, result, cc) {
  try {
    var s = sheet_('EmailLog', ['Time', 'Event', 'Case', 'To', 'Subject', 'Result', 'Cc']);
    if (s.getMaxColumns() < 7) s.insertColumnsAfter(s.getMaxColumns(), 7 - s.getMaxColumns());
    if (!s.getRange(1, 7).getValue()) s.getRange(1, 7).setValue('Cc');
    s.appendRow([nowStr_(), ev, id, to, subject, result, cc || '']);
    if (s.getLastRow() > 1500) s.deleteRows(2, 500);
  } catch (e) { console.warn(e); }
}
// Recipients: Settings → Email Notifications (adminEmails = To, ccEmails = Cc) are always the base;
// the case's own e-mail (Issues column "Reporter Email"), when filled in, is added on top.
function uniq_(list) {
  var seen = {}, out = [];
  (list || []).forEach(function (x) { x = String(x || '').trim(); var k = x.toLowerCase(); if (/@/.test(x) && !seen[k]) { seen[k] = 1; out.push(x); } });
  return out;
}
function recipients_(issueEmail) {
  var to = uniq_(emails_('adminEmails').concat(String(issueEmail || '').split(/[,;\s]+/))), have = {};
  to.forEach(function (x) { have[x.toLowerCase()] = 1; });
  var cc = uniq_(emails_('ccEmails')).filter(function (x) { return !have[x.toLowerCase()]; });
  return { to: to, cc: cc };
}
function sendMail_(ev, id, to, cc, m) {
  if (!m.enabled) { return; }
  // Recipients come ONLY from Settings → Email Notifications (adminEmails / ccEmails) + the case's reporter e-mail.
  to = uniq_(to || []);
  var have = {}; to.forEach(function (x) { have[x.toLowerCase()] = 1; });
  cc = uniq_(cc || []).filter(function (x) { return !have[x.toLowerCase()]; });
  var ccs = cc.join(',');
  if (!to.length) { logMail_(ev, id, '', m.subject, 'ข้าม: ไม่มีอีเมลผู้รับ', ccs); return; }
  try {
    if (MailApp.getRemainingDailyQuota() < 1) { logMail_(ev, id, to.join(','), m.subject, 'ไม่ส่ง: โควตาอีเมลรายวันหมด', ccs); return; }
    var opts = { to: to.join(','), cc: cc.join(','), subject: m.subject, htmlBody: m.html, body: m.text, name: EMAIL_CFG.senderName };
    var rp = emails_('adminEmails')[0]; if (rp) opts.replyTo = rp;
    MailApp.sendEmail(opts);
    logMail_(ev, id, to.join(','), m.subject, 'ส่งแล้ว', ccs);
  } catch (e) { console.warn(e); logMail_(ev, id, to.join(','), m.subject, 'ผิดพลาด: ' + e.message, ccs); }
}

// ── events ──
function notifyNew_(i) {
  var r = recipients_('');
  sendMail_('new_admin', i.id, r.to, r.cc, renderEmail_('new_admin', i));
  if (/@/.test(i.reporterEmail || '')) {            // confirmation to the person who filed it (admins already got new_admin)
    var rr = recipients_(i.reporterEmail), adm = {};
    emails_('adminEmails').forEach(function (x) { adm[x.toLowerCase()] = 1; });
    sendMail_('new_reporter', i.id, rr.to.filter(function (x) { return !adm[x.toLowerCase()]; }), [], renderEmail_('new_reporter', i));
  }
}
// cur = stored issue before the change, m = issue after the change
function notifyChange_(cur, m) {
  var statusChanged = cur.status !== m.status, assignChanged = !!m.assignee && cur.assignee !== m.assignee;
  var ex = { oldStatusLabel: STATUS_TH[cur.status] || cur.status };
  if (statusChanged) {
    var rs = recipients_(m.reporterEmail);
    sendMail_('status_reporter', m.id, rs.to, rs.cc, renderEmail_('status_reporter', m, ex));
  } else if (assignChanged) {
    var ra = recipients_(m.reporterEmail);
    sendMail_('assigned_reporter', m.id, ra.to, ra.cc, renderEmail_('assigned_reporter', m));
  }
  var replies = m.chat.slice(cur.chat.length).filter(function (c) { return c.sender === 'Admin' && !c.type; });
  if (replies.length) {
    var msg = replies.map(function (c) { return c.message; }).join('\n\n');
    var rq = recipients_(m.reporterEmail);
    sendMail_('reply_reporter', m.id, rq.to, rq.cc, renderEmail_('reply_reporter', m, { message: msg, messageLabel: 'ข้อความจากทีมงาน' }));
  }
}
function dateOf_(s) {
  var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s)); if (!m) return null;
  var y = +m[3]; if (y > 2400) y -= 543;
  return new Date(y, +m[2] - 1, +m[1]);
}
function dailyReminder() { trustEntry_();                     // run by a daily trigger
  var days = Number((settings_().admin || {}).reminderDays) || 7, now = Date.now(), list = [];
  getIssues('').forEach(function (r) {
    var d = dateOf_(r[7]);
    if (String(r[13]) === '1') return;            // skip archived
    if (r[8] !== 'Resolved' && r[8] !== 'Closed' && d && (now - d.getTime()) / 864e5 >= days)
      list.push({ id: r[0], project: r[1], status: r[8], priority: r[10], age: Math.floor((now - d.getTime()) / 864e5), assignee: r[14] || '' });
  });
  if (!list.length) return;
  sendMail_('reminder_admin', '', emails_('adminEmails'), emails_('ccEmails'), buildReminder_(list, days));
}
function buildReminder_(list, days, draft) {   // shared by the daily trigger and the admin preview
  applyBrand_(draft ? draft.brand : undefined);
  list.sort(function (a, b) { return b.age - a.age; });
  var C = EMAIL_CFG, rows = list.slice(0, 40).map(function (x) {
    var pc = PRIORITY_COL[x.priority] || PRIORITY_COL.Medium;
    return '<tr><td style="padding:9px 8px;border-bottom:1px solid ' + C.line + ';font-size:16pt;"><a href="' + esc_(link_(x.id)) + '" style="color:' + C.brand + ';font-weight:700;text-decoration:none;">' + esc_(x.id) + '</a><br><span style="color:#3d3d3a;">' + esc_(x.project) + '</span></td>' +
      '<td style="padding:9px 8px;border-bottom:1px solid ' + C.line + ';font-size:14pt;">' + pill_(STATUS_TH[x.status] || x.status, '#f5f0e8', '#3d3d3a') + '<br><span style="color:' + C.muted + ';">' + esc_(x.assignee || 'ยังไม่มีผู้รับผิดชอบ') + '</span></td>' +
      '<td align="right" style="padding:9px 8px;border-bottom:1px solid ' + C.line + ';font-size:16pt;font-weight:700;color:' + pc[1] + ';">' + x.age + ' วัน</td></tr>';
  }).join('');
  var table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border:1px solid ' + C.line + ';border-radius:12px;"><tr bgcolor="#faf9f5"><td style="padding:8px;font-size:12pt;color:' + C.muted + ';">เคส</td><td style="padding:8px;font-size:12pt;color:' + C.muted + ';">สถานะ / ผู้รับผิดชอบ</td><td align="right" style="padding:8px;font-size:12pt;color:' + C.muted + ';">อายุเคส</td></tr>' + rows + '</table>' +
    (list.length > 40 ? '<div style="font-size:12pt;color:' + C.muted + ';">แสดง 40 รายการแรกจากทั้งหมด ' + list.length + ' รายการ</div>' : '');
  var t = tpl_('reminder_admin', draft ? draft.tpl : undefined), v = { days: days, count: list.length }, subject = fill_(t.subject, v);
  var html = emailHtml_({ title: subject, preheader: fill_(t.intro, v), heading: fill_(t.heading, v), intro: fill_(t.intro, v), extraHtml: table,
    footer: t.footer ? fill_(t.footer, v) : '', buttons: [{ label: fill_(t.button, v), url: baseUrl_() }] });
  return { enabled: t.enabled !== false, subject: subject, html: html, text: subject + '\n' + baseUrl_(),
    extraTo: emailList_(t.extraTo), extraCc: emailList_(t.extraCc) };
}

// Admin: send a sample of every e-mail design to one address (Settings → ส่งอีเมลทดสอบ)
function sampleIssue_() {
  return { id: 'ISS-2026999', project: 'เครื่องพิมพ์ฉลากบาร์โค้ดไม่ตอบสนอง', reporter: 'สมชาย ใจดี', reporterEmail: '', section: 'MF', category: 'ระบบไอที',
    priority: 'Urgent', status: 'In Progress', reportedDate: '09/10/2026 09:15:00', closedDate: '', assignee: 'Neung',
    description: 'เครื่องพิมพ์ฉลากที่สายการผลิต 2 ไม่ตอบสนองตั้งแต่เช้า ลองรีสตาร์ตแล้วยังไม่หาย กระทบการติดฉลากตู้ควบคุม\nรบกวนตรวจสอบด่วนครับ', chat: [] };
}
function sendTestEmails(token, to) { apiOnly_();
  requireAdmin_(token);
  to = String(to || '').trim();
  if (!/^[^@\s]+@[^@\s]+$/.test(to)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  var i = sampleIssue_(), out = [], items = [
    ['new_admin', i, {}], ['new_reporter', i, {}], ['status_reporter', i, { oldStatusLabel: 'ใหม่' }],
    ['assigned_reporter', i, {}], ['reply_reporter', i, { message: 'รับเรื่องแล้วครับ ช่างจะเข้าไปตรวจสอบเครื่องพิมพ์ภายในวันนี้', messageLabel: 'ข้อความจากทีมงาน' }]];
  items.forEach(function (it) {
    var m = renderEmail_(it[0], it[1], it[2]); m.enabled = true; m.extraTo = []; m.extraCc = []; m.subject = '[ตัวอย่าง] ' + m.subject;
    sendMail_('test:' + it[0], i.id, [to], [], m); out.push('✓ ' + it[0]);
  });
  var c = Object.assign({}, i, { status: 'Resolved', closedDate: '09/10/2026 14:30:00' });
  var m2 = renderEmail_('status_reporter', c, { oldStatusLabel: 'กำลังแก้ไข' }); m2.extraTo = []; m2.extraCc = []; m2.subject = '[ตัวอย่าง] ' + m2.subject; sendMail_('test:status_resolved', c.id, [to], [], m2); out.push('✓ status_reporter (Resolved)');
  out.push('ส่งไปที่ ' + to + ' — ดูประวัติได้ที่แท็บ EmailLog');
  return out;
}
// ── Admin e-mail editor API (Settings → แก้ไขรูปแบบอีเมล) ─────────────────
function getEmailConfig(token) { apiOnly_();
  requireAdmin_(token);
  var general = EMAIL_VARS.slice();
  var keys = Object.keys(EMAIL_DEFAULTS).map(function (k) {
    var meta = EMAIL_META[k] || {}, vars = general.slice();
    if (k === 'reminder_admin') vars = [['days', 'จำนวนวันที่ค้าง'], ['count', 'จำนวนเคสที่ค้าง']];
    else if (k === 'status_reporter' || k === 'status_admin') vars.push(['oldStatusLabel', 'สถานะเดิม (ไทย)']);
    return { key: k, label: meta.label || k, desc: meta.desc || '', inactive: !!meta.inactive,
      adminMail: /_admin$/.test(k), reminder: k === 'reminder_admin', vars: vars, defaults: EMAIL_DEFAULTS[k] };
  });
  return { keys: keys, overrides: emailStore_(), defaultBrand: EMAIL_BASE, defaultFooter: EMAIL_FOOTER_DEFAULT, roster: emailStore_().roster };
}
function saveEmailTemplates(token, payload) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    var T = {}, src = (payload && payload.templates) || {};
    Object.keys(EMAIL_DEFAULTS).forEach(function (k) {
      var o = cleanTpl_(src[k]);
      if (Object.keys(o).length) T[k] = o;
    });
    var js = JSON.stringify({ templates: T, brand: cleanBrand_(payload && payload.brand), roster: emailStore_().roster });
    if (js.length > 45000) throw new Error('ข้อความเทมเพลตยาวเกินไป (' + js.length + ' ตัวอักษร)');
    sheet_(CONFIG.SETTINGS).getRange('B1').setNumberFormat('@').setValue(js);
    __emailStore = null;
    audit_([['Admin', 'แก้ไขแม่แบบอีเมล', '', Object.keys(T).join(', ') || '(คืนค่าเริ่มต้น)']]);
    return true;
  });
}
// Recipient roster (single list used by every To/Cc picker; selection itself is stored in Settings → admin.adminEmails / ccEmails)
function getEmailRoster(token) { apiOnly_(); requireAdmin_(token); return emailStore_().roster; }
function saveEmailRoster(token, roster) { apiOnly_();
  requireAdmin_(token);
  return withLock_(function () {
    __emailStore = null;
    var st = emailStore_(), R = cleanRoster_(roster);
    var js = JSON.stringify({ templates: st.templates, brand: st.brand, roster: R });
    if (js.length > 45000) throw new Error('ข้อมูลยาวเกินไป');
    sheet_(CONFIG.SETTINGS).getRange('B1').setNumberFormat('@').setValue(js);
    __emailStore = null;
    audit_([['Admin', 'แก้ไขรายชื่ออีเมล', '', R.length + ' รายชื่อ']]);
    return R;
  });
}
// Builds a sample mail for the editor: draft = {tpl, brand} (unsaved), opts = {status}
function buildSample_(key, draft, opts) {
  if (!EMAIL_DEFAULTS[key]) throw new Error('ไม่รู้จักเทมเพลต: ' + key);
  draft = draft || {}; opts = opts || {};
  var d = { tpl: (draft.tpl && typeof draft.tpl === 'object') ? draft.tpl : {}, brand: draft.brand || {} };
  if (key === 'reminder_admin') {
    return buildReminder_([
      { id: 'ISS-2026012', project: 'Wiring ผิดตำแหน่งที่ตู้ควบคุม', status: 'Waiting', priority: 'High', age: 12, assignee: '' },
      { id: 'ISS-2026031', project: 'เครื่องพิมพ์ฉลากบาร์โค้ดไม่ตอบสนอง', status: 'In Progress', priority: 'Urgent', age: 9, assignee: 'Neung' },
      { id: 'ISS-2026044', project: 'ขอปรับปรุงชั้นวางอุปกรณ์', status: 'New', priority: 'Low', age: 7, assignee: '' }], 7, d);
  }
  var i = sampleIssue_();
  if (opts.status && STATUS_TH[opts.status]) i.status = opts.status;
  if (i.status === 'Resolved' || i.status === 'Closed') i.closedDate = '09/10/2026 14:30:00';
  var extra = { oldStatusLabel: 'ใหม่' };
  if (key === 'reply_reporter') { extra.message = 'รับเรื่องแล้วครับ ช่างจะเข้าไปตรวจสอบเครื่องพิมพ์ภายในวันนี้'; extra.messageLabel = 'ข้อความจากทีมงาน'; }
  return renderEmail_(key, i, extra, d);
}
function previewEmail(token, key, draft, opts) { apiOnly_();
  requireAdmin_(token);
  var m = buildSample_(key, draft, opts);
  return { subject: m.subject, html: m.html, enabled: m.enabled, extraTo: m.extraTo, extraCc: m.extraCc };
}
function sendTestEmail(token, key, draft, to, opts) { apiOnly_();
  requireAdmin_(token);
  to = String(to || '').trim();
  if (!/^[^@\s]+@[^@\s]+$/.test(to)) throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  var m = buildSample_(key, draft, opts);
  m.enabled = true; m.extraTo = []; m.extraCc = []; m.subject = '[ตัวอย่าง] ' + m.subject;
  sendMail_('test:' + key, 'SAMPLE', [to], [], m);
  return 'ส่งตัวอย่างไปที่ ' + to + ' แล้ว (ดูผลที่แท็บ EmailLog)';
}
