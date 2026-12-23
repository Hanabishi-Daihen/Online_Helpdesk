/**
 * SIGN-IN THEME — LOGIN_THEME = 'art' (the plant at dusk, default) | '3d' (the transformer simulator), chosen by an Admin for everybody
 *
 * LOGIN PICTURE — the photograph behind the sign-in page ("เปิดไฟโรงงาน": the plant's lights come on step by step)
 * The pictures are NOT in the code (the repository may be public): an Admin uploads one pack file at
 * ตั้งค่าระบบ → ธีมและหน้าตา, it is kept in Drive (folder LoginArt, not shared) and read through authArt().
 *   pack = { type: 'zq-login-art', n0, n1, n2, n3 } — base64 WebP / JPEG of one view:
 *          n0 all lights off · n1 yard and road · n2 production hall · n3 sign and switchyard (all on)
 * No pack → the page draws the plant as light lines, so signing in never depends on the pictures.
 * Script property LOGIN_ART = { v: version, at, by, ids: { n0: Drive file id, … } }
 */
var ART_KEYS = ['n0', 'n1', 'n2', 'n3'], ART_MAX = 1500000;   // base64 characters per picture (≈ 1.1 MB)
function artCfg_() { var c = null; try { c = JSON.parse(PropertiesService.getScriptProperties().getProperty('LOGIN_ART') || 'null'); } catch (e) {} return c && c.v && c.ids ? c : null; }
function artVer_() { var c = artCfg_(); return c ? c.v : ''; }
// before signing in (AUTH_OPEN): one picture as a data URL; only the ids of the uploaded pack can be read
function authArt(k) {
  var c = artCfg_(); k = String(k || '');
  if (!c || ART_KEYS.indexOf(k) < 0 || !c.ids[k]) return null;
  try {
    var f = DriveApp.getFileById(c.ids[k]); if (f.isTrashed()) return null;
    var b = f.getBlob(); return { v: c.v, k: k, d: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
  } catch (e) { errLog_(e, 'authArt'); return null; }
}
// WebP starts "RIFF" (UklGR), JPEG FF D8 FF (/9j/)
function artType_(b64) { return /^UklGR/.test(b64) ? 'image/webp' : /^\/9j\//.test(b64) ? 'image/jpeg' : ''; }
function loginTheme_() { try { return PropertiesService.getScriptProperties().getProperty('LOGIN_THEME') === '3d' ? '3d' : 'art'; } catch (e) { return 'art'; } }
function saveLoginTheme(token, t) { apiOnly_();
  requireAdmin_(token);
  if (t !== 'art' && t !== '3d') throw new Error('ไม่รู้จักธีมนี้');
  if (t !== loginTheme_()) { PropertiesService.getScriptProperties().setProperty('LOGIN_THEME', t); audit_([['Admin', 'เปลี่ยนธีมหน้า Login', '', t === '3d' ? 'หม้อแปลง 3D' : 'เปิดไฟโรงงาน']]); }
  return getLoginArt(token);
}
function getLoginArt(token) { apiOnly_(); requireAdmin_(token); var c = artCfg_(); return { theme: loginTheme_(), on: !!c, v: c ? c.v : '', at: c ? c.at : '', by: c ? c.by : '' }; }
function saveLoginArt(token, pack) { apiOnly_();
  requireAdmin_(token);
  if (!pack || pack.type !== 'zq-login-art') throw new Error('ไฟล์นี้ไม่ใช่ชุดภาพหน้า Login (ต้องเป็นไฟล์ .json ของชุดภาพ)');
  ART_KEYS.forEach(function (k) {
    var s = String(pack[k] || '');
    if (!artType_(s) || !/^[A-Za-z0-9+\/]+=*$/.test(s)) throw new Error('ภาพ ' + k + ' ในชุดภาพไม่ถูกต้อง');
    if (s.length > ART_MAX) throw new Error('ภาพ ' + k + ' ใหญ่เกินไป');
  });
  var old = artCfg_(), root = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID), it = root.getFoldersByName('LoginArt'), dir = it.hasNext() ? it.next() : root.createFolder('LoginArt');
  var v = Utilities.getUuid().replace(/-/g, '').substring(0, 10), ids = {};
  ART_KEYS.forEach(function (k) { var ty = artType_(pack[k]); ids[k] = dir.createFile(Utilities.newBlob(Utilities.base64Decode(pack[k]), ty, 'login_' + k + '_' + v + (ty === 'image/webp' ? '.webp' : '.jpg'))).getId(); });
  PropertiesService.getScriptProperties().setProperty('LOGIN_ART', JSON.stringify({ v: v, at: nowStr_(), by: __admName || '', ids: ids }));
  artTrash_(old);
  audit_([['Admin', 'อัปโหลดภาพหน้า Login', '', '4 ภาพ']]);
  return getLoginArt(token);
}
function clearLoginArt(token) { apiOnly_();
  requireAdmin_(token);
  var old = artCfg_(); PropertiesService.getScriptProperties().deleteProperty('LOGIN_ART'); artTrash_(old);
  audit_([['Admin', 'ลบภาพหน้า Login', '', '']]);
  return getLoginArt(token);
}
function artTrash_(c) { if (c) ART_KEYS.forEach(function (k) { try { c.ids[k] && DriveApp.getFileById(c.ids[k]).setTrashed(true); } catch (e) {} }); }
