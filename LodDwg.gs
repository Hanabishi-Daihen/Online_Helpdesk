/**
 * ═════════════════════════════════════════════════════════════════════
 *  LIST OF DRAWING × official Dwg database (Admin only)
 *  Source: Dwg exported from the official database as .csv, shared from OneDrive ("Anyone with the link")
 *    columns: ID, Project, Category, DwgNo, Revision, Title, Date, … , Show
 *    Category starts with the drawing group (E01-03, E04-02-01, M01 …): a project that has rows of a group
 *    has its List of Drawing of that group. Only the groups switched on in List of Drawing → ⚙ are kept
 *    (default E04 = Control (C)); rows with Show = False are left out.
 *  Storage: sheet LodDwg in Helpdesk_ItemStock, one row per project (more if long):
 *    PROJECT (PP1037B) | N | SUM json {g: {E04: [count, latest date, latest id]}, s: [schematic DwgNo, Rev]} | gzip+base64 of the lines
 *    line = ID \t group \t Category \t DwgNo \t Revision \t Title \t Date
 *  • getLodDwgSource / setLodDwgSource / syncLodDwgNow   settings → ☁ แหล่งข้อมูล OneDrive
 *  • lodDwg(token, base)                                 the drawings of one project (kept groups)
 *  • lodDwgInit_(projects)                               summary per project for the List of Drawing overview
 * ═════════════════════════════════════════════════════════════════════
 */
var LODDWG_SHEET = 'LodDwg', LODDWG_HEAD = ['PROJECT', 'N', 'SUM', 'DATA'], LODDWG_CELL = 45000;

function lodDwgInfo_() { try { return JSON.parse(schedProp_('LODDWG_SYNC_LAST') || 'null'); } catch (e) { return null; } }
// "PP1037B01" / "pp1037b" → "PP1037B" · anything else stays as typed (upper case)
function lodDwgBase_(p) { p = String(p || '').trim().toUpperCase(); var m = /^([A-Z]{2}\d{4}[A-Z])/.exec(p); return m ? m[1] : p; }
function lodDwgGroup_(cat) { var m = /^([A-Z]{1,3}\d{1,3})/.exec(String(cat || '').trim().toUpperCase()); return m ? m[1] : ''; }
// Access writes dates as "9/3/2016 0:00:00", "03/09/2016" or "2016-09-03" → date part only (yyyy-mm-dd → dd/mm/yyyy)
function lodDwgDate_(v) {
  var s = String(v || '').trim().split(/[ T]/)[0], m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  return m ? ('0' + m[3]).slice(-2) + '/' + ('0' + m[2]).slice(-2) + '/' + m[1] : s;
}
function lodDwgNo_(v) { return /^(false|0|no|n)$/i.test(String(v == null ? '' : v).trim()); }

// ── sync ───────────────────────────────────────────────────────────────
function syncLodDwgRun_(why, force) { return syncMutex_('LODDWG_SYNC_LAST', why, function () { return syncLodDwgInner_(why, force); }, force); }
function syncLodDwgInner_(why, force) {
  var url = schedProp_('LODDWG_SRC_URL'), info = { time: nowStr_(), why: why }, t0 = Date.now();
  if (!url) throw new Error('ยังไม่ได้ตั้งค่าลิงก์ OneDrive ของฐานข้อมูลแบบ (Dwg)');
  try {
    var text = downloadShared_(url);
    if (/^PK/.test(text)) throw new Error('ไฟล์นี้เป็น .xlsx — ฐานข้อมูลแบบต้อง export เป็น .csv');
    var cfg = lodCfg_(), on = {}; cfg.groups.forEach(function (g) { if (g.on) on[g.id] = 1; });
    var gkey = Object.keys(on).sort().join(','), suf = String((cfg.parts[0] || {}).suf || '').toUpperCase();
    var hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text)) + '|' + gkey + '|' + suf, prev = lodDwgInfo_();
    if (!force && prev && prev.ok && prev.hash === hash) {
      info.ok = true; info.unchanged = true; info.rows = prev.rows; info.projects = prev.projects; info.hash = hash; info.groups = prev.groups;
      info.msg = 'ไฟล์ไม่มีการเปลี่ยนแปลง';
      schedProp_('LODDWG_SYNC_LAST', JSON.stringify(info)); return info;
    }
    var cols = null, by = {}, kept = 0, hidden = 0, other = 0, perG = {};
    var take = function (rec) {
      rec = rec.replace(/\r$/, ''); if (!rec) return;
      var f = rec.indexOf('"') < 0 ? rec.split(',') : csvLine_(rec);
      if (!cols) {
        var hd = f.map(function (x) { return String(x || '').replace(/^﻿/, '').toLowerCase().replace(/[^a-z]/g, ''); });
        var at = function (names) { for (var k = 0; k < names.length; k++) { var j = hd.indexOf(names[k]); if (j >= 0) return j; } return -1; };
        cols = { id: at(['id']), proj: at(['project', 'projectno']), cat: at(['category', 'cat']), dwg: at(['dwgno', 'drawingno', 'dwg']), rev: at(['revision', 'rev']),
          title: at(['title']), date: at(['date']), show: at(['show']) };
        if (cols.proj < 0 || cols.cat < 0 || cols.dwg < 0) throw new Error('หัวคอลัมน์ไม่ตรงรูปแบบ Dwg — ต้องมีอย่างน้อย Project, Category, DwgNo');
        return;
      }
      var g = function (k) { var j = cols[k]; return j < 0 || f[j] == null ? '' : String(f[j]).replace(/[\t\r\n]+/g, ' ').trim(); };
      var grp = lodDwgGroup_(g('cat'));
      if (!on[grp]) { other++; return; }
      if (cols.show >= 0 && lodDwgNo_(g('show'))) { hidden++; return; }
      var base = lodDwgBase_(g('proj')); if (!base) return;
      var id = Number(g('id')) || 0, dwg = g('dwg'), rev = g('rev'), date = lodDwgDate_(g('date'));
      var p = by[base] || (by[base] = { L: [], g: {}, s: null, sid: -1 });
      p.L.push([id, grp, g('cat'), dwg, rev, g('title'), date].join('\t'));
      var c = p.g[grp] || (p.g[grp] = [0, '', -1]); c[0]++; if (id >= c[2]) { c[2] = id; if (date) c[1] = date; }
      if (grp === cfg.main && suf && new RegExp('-' + suf.replace(/[^A-Z0-9]/g, '') + '$').test(dwg.toUpperCase()) && id >= p.sid) { p.s = [dwg, rev]; p.sid = id; }
      perG[grp] = (perG[grp] || 0) + 1; kept++;
    };
    var pos = 0, start = 0, q = 0;
    while (true) {                                          // a quoted Title may hold a line break: a record ends at a newline with an even quote count
      var nl = text.indexOf('\n', pos); if (nl < 0) break;
      var seg = text.substring(pos, nl); if (seg.indexOf('"') >= 0) q ^= (seg.split('"').length - 1) & 1;
      pos = nl + 1; if (q) continue;
      take(text.substring(start, nl)); start = pos;
    }
    if (start < text.length && !q) take(text.substring(start));
    text = null;
    if (!cols) throw new Error('ไฟล์ไม่มีข้อมูล');
    if (!kept) throw new Error('ไม่พบแถวของกลุ่ม ' + gkey + ' — ตรวจคอลัมน์ Category หรือกลุ่มที่เลือกใน List of Drawing → ⚙ ตั้งค่า');
    var rows = [];
    Object.keys(by).sort().forEach(function (base) {
      var p = by[base], sum = JSON.stringify({ g: p.g, s: p.s }), parts = [p.L];
      while (parts.length) {                                // one cell ≤ 50k characters: halve until it fits
        var x = parts.shift(), b = shipB64_(x.join('\n'));
        if (b.length > LODDWG_CELL && x.length > 1) { var h = Math.ceil(x.length / 2); parts.unshift(x.slice(0, h), x.slice(h)); continue; }
        rows.push([base, String(x.length), sum, b]);
      }
    });
    var ss = stockSS_(), sh = ss.getSheetByName(LODDWG_SHEET) || ss.insertSheet(LODDWG_SHEET), out = [LODDWG_HEAD].concat(rows);
    withLock_(function () {
      sh.clearContents(); ensureRows_(sh, out.length);
      var rg = sh.getRange(1, 1, out.length, LODDWG_HEAD.length); fmtText_(rg); rg.setValues(out);
      schedProp_('LODDWG_VER', String(Date.now()));
    });
    info.ok = true; info.rows = kept; info.projects = Object.keys(by).length; info.groups = perG; info.hash = hash; info.secs = Math.round((Date.now() - t0) / 1000);
    info.msg = 'อัปเดต ' + kept.toLocaleString() + ' แบบ · ' + info.projects + ' โปรเจกต์ (' + Object.keys(perG).sort().map(function (k) { return k + ' ' + perG[k].toLocaleString(); }).join(' · ') + ')' +
      (hidden ? ' · ข้าม Show=False ' + hidden : '') + ' ใช้เวลา ' + info.secs + ' วินาที';
    audit_([['System', 'ซิงค์ฐานข้อมูลแบบ (Dwg) จาก OneDrive', '', info.why + ' · ' + info.msg]]);
  } catch (e) {
    info.ok = false; info.msg = e.message || String(e);
    if (info.why !== 'อัตโนมัติ') audit_([['System', 'ซิงค์ฐานข้อมูลแบบ (Dwg) ไม่สำเร็จ', '', info.msg]]);
  }
  schedProp_('LODDWG_SYNC_LAST', JSON.stringify(info));
  return info;
}

// ── read ───────────────────────────────────────────────────────────────
function lodDwgSheet_() { var ss = stockSS_(); return ss.getSheetByName(LODDWG_SHEET); }
// { PP1037B: { g: {E04: [n, date, id]}, s: [DwgNo, Rev] } } — cached per sync
function lodDwgSum_() {
  var ver = schedProp_('LODDWG_VER'); if (!ver) return {};
  var C = CacheService.getScriptCache(), key = 'lodDwgSum_' + ver, hit = C.get(key);
  if (hit) { try { return JSON.parse(shipUnB64_(hit)); } catch (e) {} }
  var sh = lodDwgSheet_(), n = sh ? sh.getLastRow() - 1 : 0, m = {};
  if (n > 0) sh.getRange(2, 1, n, 3).getValues().forEach(function (r) { var b = String(r[0]); if (b && !m[b]) { try { m[b] = JSON.parse(r[2]); } catch (e) {} } });
  try { var z = shipB64_(JSON.stringify(m)); if (z.length < 95000) C.put(key, z, 21600); } catch (e) {}
  return m;
}
function lodDwgRows_(base) {
  var sh = lodDwgSheet_(), n = sh ? sh.getLastRow() - 1 : 0; if (n < 1) return [];
  var A = sh.getRange(2, 1, n, 1).getValues(), out = [];
  for (var i = 0; i < A.length; i++) {
    if (String(A[i][0]) !== base) continue;
    shipUnB64_(String(sh.getRange(i + 2, 4).getValue())).split('\n').forEach(function (l) {
      var f = l.split('\t'); if (f.length < 7) return;
      out.push({ id: Number(f[0]) || 0, grp: f[1], cat: f[2], dwg: f[3], rev: f[4], title: f[5], date: f[6] });
    });
  }
  out.sort(function (a, b) { return a.cat < b.cat ? -1 : a.cat > b.cat ? 1 : a.dwg < b.dwg ? -1 : a.dwg > b.dwg ? 1 : 0; });
  return out;
}
function lodDwg(token, base) { apiOnly_();
  requireAdmin_(token);
  base = lodBase_(base);
  return { base: base, rows: lodDwgRows_(base), last: lodDwgInfo_() };
}
// for lodInit: the summary of the projects in the overview + the state of the source
function lodDwgInit_(pj) {
  var info = lodDwgInfo_(), has = !!schedProp_('LODDWG_SRC_URL'), all = has || info ? lodDwgSum_() : {}, sum = {};
  (pj || []).forEach(function (p) { if (all[p.base]) sum[p.base] = all[p.base]; });
  return { has: has, last: info ? { time: info.time, ok: info.ok, msg: info.msg } : null, sum: sum, n: Object.keys(all).length };
}

// ── settings (Admin) ───────────────────────────────────────────────────
function lodDwgAutoSync() { trustEntry_(); if (schedProp_('LODDWG_SRC_URL')) syncLodDwgRun_('อัตโนมัติ', false); }   // time trigger
function getLodDwgSource(token) { apiOnly_();
  requireAdmin_(token);
  var hrs = trigHas_('lodDwgAutoSync') ? Number(schedProp_('LODDWG_SYNC_HOURS') || 24) : 0;
  return { url: schedProp_('LODDWG_SRC_URL') || '', hours: hrs, last: lodDwgInfo_(), groups: lodCfg_().groups.filter(function (g) { return g.on; }).map(function (g) { return g.id; }) };
}
function setLodDwgSource(token, url, hours) { apiOnly_();
  requireAdmin_(token);
  url = String(url || '').trim();
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://');
  if (/_layouts\/15\/onedrive\.aspx|\/Forms\/AllItems\.aspx/i.test(url)) throw new Error('นี่คือลิงก์หน้าโฟลเดอร์ OneDrive ไม่ใช่ลิงก์แชร์ไฟล์ — คลิกขวาที่ไฟล์ .csv → Share → Copy link แล้ววางลิงก์นั้นแทน');
  schedProp_('LODDWG_SRC_URL', url || null);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'lodDwgAutoSync') ScriptApp.deleteTrigger(t); });
  hours = Number(hours) || 0;
  if (url && hours > 0) {
    syncTrigger_(ScriptApp.newTrigger('lodDwgAutoSync').timeBased(), hours, 5, 24);
    schedProp_('LODDWG_SYNC_HOURS', String(hours));
  }
  audit_([['Admin', 'ตั้งค่าซิงค์ฐานข้อมูลแบบ (Dwg)', '', (url ? 'ตั้งลิงก์แล้ว' : 'ลบลิงก์') + ' · ' + syncLabel_(hours)]]);
  return getLodDwgSource(token);
}
function syncLodDwgNow(token) { apiOnly_(); requireAdmin_(token); return syncLodDwgRun_('สั่งโดย Admin', true); }
