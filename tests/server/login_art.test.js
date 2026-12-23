// Login picture pack: Admin only, checked, kept in Drive; before signing in only the uploaded pictures can be read
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const src = fs.readdirSync(ROOT).filter(f => f.endsWith('.gs')).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); };
const E = f => { try { f(); return ''; } catch (e) { return e.message; } };
const props = {}, files = {}; let nid = 0, isAdm = true, uid = 0;
const dir = { createFile: b => { const id = 'F' + (++nid); files[id] = { b, trashed: false }; return { getId: () => id }; } };
const ctx = { console: { log() {}, warn() {} }, JSON, Math, Date, String, Number, Array, Object, Error, RegExp, isFinite,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => k in props ? props[k] : null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }) },
  Utilities: { getUuid: () => 'uuid-' + (++uid) + '-0000000000', base64Decode: s => Array.from(Buffer.from(s, 'base64')), base64Encode: a => Buffer.from(a).toString('base64'), newBlob: (b, ty, name) => ({ b, ty, name }), formatDate: () => '23/12/2026 10:00:00' },
  DriveApp: { getFolderById: () => ({ getFoldersByName: () => ({ hasNext: () => true, next: () => dir }), createFolder: () => dir }),
    getFileById: id => { const f = files[id]; if (!f) throw new Error('no file'); return { isTrashed: () => f.trashed, setTrashed: v => { f.trashed = v; }, getBlob: () => ({ getContentType: () => f.b.ty, getBytes: () => f.b.b }) }; } } };
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
ctx.apiOnly_ = () => {}; ctx.audit_ = () => {}; ctx.errLog_ = () => {}; ctx.requireAdmin_ = () => { if (!isAdm) throw new Error('Admin only'); }; ctx.authCfg_ = () => ({ on: true, days: 30 });
const jpg = n => Buffer.from([0xff, 0xd8, 0xff, n, 1, 2, 3, 4, 5]).toString('base64'), pack = n => ({ type: 'zq-login-art', n0: jpg(n), n1: jpg(n), n2: jpg(n), n3: Buffer.from('RIFF1234WEBP' + n).toString('base64') });
T('nothing uploaded: no version, no picture', ctx.authInfo().art === '' && ctx.authArt('n3') === null);
T('another file / a broken picture / a script refused', /ไม่ใช่ชุดภาพ/.test(E(() => ctx.saveLoginArt('t', { a: 1 }))) && /ไม่ถูกต้อง/.test(E(() => ctx.saveLoginArt('t', { ...pack(1), n2: '' }))) && /ไม่ถูกต้อง/.test(E(() => ctx.saveLoginArt('t', { ...pack(1), n1: Buffer.from('<svg onload=1>').toString('base64') }))) && nid === 0);
T('too large refused', /ใหญ่เกินไป/.test(E(() => ctx.saveLoginArt('t', { ...pack(1), n0: '/9j/' + 'A'.repeat(1500000) }))));
const r = ctx.saveLoginArt('t', pack(7)), v1 = r.v;
T('saved: 4 files, version given to the sign-in page', r.on && nid === 4 && ctx.authInfo().art === v1 && !!v1);
const a = ctx.authArt('n3'), j = ctx.authArt('n0');
T('read before signing in: data URL with the right type', /^data:image\/webp;base64,UklGR/.test(a.d) && /^data:image\/jpeg;base64,\/9j\//.test(j.d) && a.v === v1, [a, j]);
T('only the four names, never a Drive id', ctx.authArt('F1') === null && ctx.authArt('__proto__') === null && ctx.authArt('ids') === null);
const r2 = ctx.saveLoginArt('t', pack(9));
T('new pack: new version, the old files go to the trash', r2.v !== v1 && ['F1', 'F2', 'F3', 'F4'].every(f => files[f].trashed) && !files.F5.trashed);
files.F8.trashed = true; T('file deleted in Drive → no picture, no error', ctx.authArt('n3') === null);
T('theme: the plant by default; 3D and back; anything else refused', ctx.loginTheme_() === 'art' && ctx.saveLoginTheme('t', '3d').theme === '3d' && ctx.loginTheme_() === '3d' && /ไม่รู้จัก/.test(E(() => ctx.saveLoginTheme('t', 'x'))) && ctx.saveLoginTheme('t', 'art').theme === 'art');
isAdm = false; T('upload / remove / status are Admin only', ['saveLoginArt', 'clearLoginArt', 'getLoginArt', 'saveLoginTheme'].every(f => /Admin only/.test(E(() => ctx[f]('t', pack(1))))));
isAdm = true; T('removed: back to the drawn plant', ctx.clearLoginArt('t').on === false && ctx.authInfo().art === '' && files.F5.trashed);
T('doors: authArt open before sign-in, the rest needs a session', ctx.AUTH_OPEN.authArt === 1 && !ctx.API_FNS.authArt && ['saveLoginArt', 'clearLoginArt', 'getLoginArt', 'saveLoginTheme'].every(f => ctx.API_FNS[f] && !ctx.AUTH_OPEN[f]));
console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
