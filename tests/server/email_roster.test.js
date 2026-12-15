// E-mail roster (To / Cc picker list): no addresses in the code — kept in Settings!B1, first built from the chosen Admin / CC e-mails
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const src = fs.readdirSync(ROOT).filter(f => f.endsWith('.gs')).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' → ' + JSON.stringify(x))); };
const cell = {};
const SH = { getRange: a => ({ getValue: () => cell[a] || '', setValue: v => { cell[a] = String(v); }, setNumberFormat() { return this; } }) };
const mk = () => {
  const ctx = { console: { log() {}, warn() {} }, JSON, Math, Date, String, Number, Array, Object, Error, RegExp, isFinite,
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {}, deleteProperty() {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {}, tryLock: () => true }) } };
  ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
  ctx.ss_ = () => ({ getSheetByName: () => SH }); ctx.sheet_ = () => SH; ctx.apiOnly_ = () => {}; ctx.requireAdmin_ = () => {}; ctx.audit_ = () => {};
  return ctx;
};
T('no real addresses in the code (Email.gs)', !/@daihen\./i.test(fs.readFileSync(path.join(ROOT, 'Email.gs'), 'utf8')));
cell.A1 = JSON.stringify({ admin: { adminEmails: 'a.admin@example.co.th, b.boss@example.co.th', ccEmails: 'A.Admin@example.co.th; c.cc@example.co.th' } });
const a = mk(), R = a.getEmailRoster('t');
T('never saved → built from the chosen Admin + CC e-mails (no repeats)', R.map(r => r.email).join() === 'a.admin@example.co.th,b.boss@example.co.th,c.cc@example.co.th' && R[0].name === 'A.admin', R);
T('…and kept in the sheet (Settings!B1) from then on', JSON.parse(cell.B1).roster.length === 3, cell.B1);
a.saveEmailRoster('t', [{ email: 'd.new@example.co.th', name: 'D.New' }]);
cell.A1 = JSON.stringify({ admin: { adminEmails: 'z@example.co.th' } });
const b = mk();
T('an edited roster is read from the sheet (settings change does not rebuild it)', JSON.stringify(b.getEmailRoster('t')) === '[{"email":"d.new@example.co.th","name":"D.New"}]', b.getEmailRoster('t'));
delete cell.B1; cell.A1 = '{}';
T('nothing chosen anywhere → empty list, no error', mk().getEmailRoster('t').length === 0);
console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
