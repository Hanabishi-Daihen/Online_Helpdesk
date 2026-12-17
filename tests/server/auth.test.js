// Sign-in: register (no e-mail code — an Admin approves, the Admin e-mail is told), approval, sign in, forgot password, sessions, the api() door
const vm=require('vm'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const mkSheet=()=>{let rows=[];const sh={rows,getLastRow:()=>rows.length,getMaxColumns:()=>26,appendRow:r=>{rows.push(r.map(String))},deleteRow:r=>{rows.splice(r-1,1)},setFrozenRows(){},
 getRange(r,c,nr,nc){nr=nr||1;nc=nc||1;const R={setValues(v){v.forEach((row,i)=>{while(rows.length<r+i)rows.push([]);row.forEach((x,j)=>rows[r+i-1][c+j-1]=String(x))});return R},
  getValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>(rows[r+i-1]||[])[c+j-1]==null?'':(rows[r+i-1]||[])[c+j-1])),getDisplayValues(){return R.getValues()},
  clearContent(){for(let i=0;i<nr;i++)for(let j=0;j<nc;j++)if(rows[r+i-1])rows[r+i-1][c+j-1]='';while(rows.length&&rows[rows.length-1].every(x=>x===''||x==null))rows.pop();return R},setNumberFormat:()=>R,setFontWeight:()=>R,setBackground:()=>R,setValue(v){return R.setValues([[v]])},getValue:()=>R.getValues()[0][0]};return R}};return sh};
const props={ADMIN_PASSCODE:'control'},cache={},sheets={},mails=[];
const SS={getSheetByName:n=>sheets[n]||null,insertSheet:n=>sheets[n]=mkSheet()};
const dig=(alg,s)=>Array.from(crypto.createHash(alg).update(typeof s==='string'?Buffer.from(s,'utf8'):Buffer.from(s)).digest()).map(b=>b>127?b-256:b);
const b64=a=>Buffer.from(a.map(b=>b&255)).toString('base64');
const mk=()=>{const ctx={console:{log(){},warn(){}},JSON,Math,Date,String,Number,Array,Object,Error,RegExp,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]},getProperties:()=>({...props})})},
 Utilities:{formatDate:()=>'14/11/2026 09:00:00',getUuid:()=>crypto.randomUUID(),sleep(){},computeDigest:(a,s)=>dig(a,s),base64Encode:b64,base64EncodeWebSafe:a=>b64(a).replace(/\+/g,'-').replace(/\//g,'_'),DigestAlgorithm:{SHA_256:'sha256',MD5:'md5'},Charset:{UTF_8:'utf8'}},
 SpreadsheetApp:{openById:()=>SS,flush(){}},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){},tryLock:()=>true})},
 MailApp:{sendEmail:o=>mails.push(o)},
 CacheService:{getScriptCache:()=>({get:k=>k in cache?cache[k]:null,put:(k,v)=>{cache[k]=String(v)},putAll:o=>Object.assign(cache,o),getAll:ks=>{const o={};ks.forEach(k=>{if(k in cache)o[k]=cache[k]});return o},remove:k=>{delete cache[k]},removeAll:ks=>ks.forEach(k=>delete cache[k])})}};
 ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);ctx.audit_=()=>{};return ctx};
let ok=0,bad=0;const T=(n,c,x)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)))};
const E=f=>{try{const r=f();return r&&r.err?r.err:''}catch(e){return e.message}};
const lastCode=()=>{const m=mails[mails.length-1];return m&&(/(\d{6})/.exec(m.subject)||[])[1]};
const skipWait=()=>Object.keys(cache).filter(k=>/^otpn_.*_t$/.test(k)).forEach(k=>delete cache[k]);
let c=mk();
// ── the door ──
T('unknown function refused',/not allowed/.test(E(()=>c.api('', 'eval',['1+1']))));
T('private function refused',/not allowed/.test(E(()=>c.api('', 'admHash_',['a','b']))));
T('page function needs a session',/AUTH_REQUIRED/.test(E(()=>c.api('', 'getPulse',[]))));
c=mk();T('direct call (console) refused',/AUTH_REQUIRED/.test(E(()=>c.getPulse())));
c=mk();T('auth functions are open',c.api('', 'authInfo',[]).on===true);
// ── register: password = length only (8–64), digits only is fine ──
cache['adm_ADM']=JSON.stringify({u:'admin1',n:'A.Admin'});
let r0=c.authSaveCfg('ADM',{on:true,days:30,notify:'it.admin@example.co.th'});
T('settings: Admin e-mail for new sign-ups saved',r0.cfg.notify==='it.admin@example.co.th'&&r0.notifyTo.join()==='it.admin@example.co.th',r0.cfg);
T('settings: bad notify address refused',/ไม่ถูกต้อง/.test(E(()=>c.authSaveCfg('ADM',{on:true,notify:'not-an-email'}))));
T('short password',/8–64/.test(E(()=>c.api('', 'authRegisterStart',['somchai@example.co.th','Somchai','DS13','1234567']))));
T('bad e-mail',/อีเมล/.test(E(()=>c.api('', 'authRegisterStart',['somchai@','Somchai','DS13','12345678']))));
// ── register → pending at once, no mail to the applicant, one mail to the Admin ──
let r=c.api('', 'authRegisterStart',['Somchai@Example.co.th','Somchai K.','DS13','20262026']);
T('digits-only password accepted · account waits for Admin (no e-mail code)',r.pending===true&&r.email==='somchai@example.co.th'&&sheets.Users.rows[1][3]==='pending',r);
T('Admin e-mail told about the new sign-up (name, e-mail, dept) · nothing sent to the applicant',mails.length===1&&mails[0].to==='it.admin@example.co.th'&&/ผู้สมัครใหม่รออนุมัติ: Somchai K\. \(DS13\)/.test(mails[0].subject)&&/somchai@example\.co\.th/.test(mails[0].body)&&!mails.some(m=>/somchai@/.test(m.to)),mails);
T('same e-mail again → "waiting for Admin", no second mail',/รอ Admin อนุมัติ/.test(E(()=>c.api('', 'authRegisterStart',['somchai@example.co.th','Somchai K.','DS13','20262026'])))&&mails.length===1);
T('pending cannot sign in',/รอ Admin/.test(E(()=>c.api('', 'authLogin',['somchai@example.co.th','20262026',true]))));
// ── Admin approves ──
cache['adm_ADM']=JSON.stringify({u:'admin1',n:'A.Admin'});
T('users list needs Admin',/Admin only/.test(E(()=>c.authUsers('x'))));
r=c.authUserAction('ADM','somchai@example.co.th','approve');T('approve',r.users[0].status==='active',r);
r=c.api('', 'authLogin',['somchai@example.co.th','20262026',true,'pc']);
T('sign-in answer carries the start-up data (settings, templates, schedules, pulse, versions)',!!(r.boot&&r.boot.r&&r.boot.r.getSettings&&r.boot.r.getPublicTemplates&&'getSchedules' in r.boot.r&&r.boot.r.getPulse&&r.boot.v),r.boot&&Object.keys(r.boot.r||{}));
T('sign-in answer carries the first screen too (cases, My Day, menu badges)',['getIssues','getMyDay','getBomSummary','getNotify'].every(k=>k in r.boot.r),Object.keys(r.boot.r));
T('sign in',r.token&&r.user.name==='Somchai K.'&&r.user.email==='somchai@example.co.th',r);
const tok=r.token;
T('session hash only in the sheet',!JSON.stringify(sheets.Sessions.rows).includes(tok));
T('page function with session',(()=>{const x=mk();x.getPulse=()=>({ok:1});const v=x.api(tok,'getPulse',[]);return v.ok===1&&x.__user.e==='somchai@example.co.th'})());
T('session survives a cache flush (read from the sheet)',(()=>{Object.keys(cache).filter(k=>k.startsWith('ses_')).forEach(k=>delete cache[k]);return mk().authMe(tok).user.name==='Somchai K.'})());
// ── lockout ──
for(let i=0;i<5;i++)c.api('', 'authLogin',['somchai@example.co.th','wrong'+i]);
T('5 wrong passwords lock the e-mail',/5 ครั้ง/.test(E(()=>c.api('', 'authLogin',['somchai@example.co.th','20262026']))));
// ── forgot password ──
const n0=mails.length;r=c.api('', 'authForgotStart',['nobody@example.co.th']);T('unknown e-mail: same answer, no mail',r.sent&&mails.length===n0,r);
skipWait();r=c.api('', 'authForgotStart',['somchai@example.co.th']);T('forgot sends a code',r.sent&&mails.length===n0+1&&/รหัสผ่านใหม่/.test(mails[mails.length-1].subject));
T('weak new password',/8–64/.test(E(()=>c.api('', 'authForgotReset',['somchai@example.co.th',lastCode(),'x1']))));
r=c.api('', 'authForgotReset',['somchai@example.co.th',lastCode(),'NewPass2026',false]);
T('reset gives a new session',!!r.token,r);
T('old session signed out',mk().authMe(tok).none===true);
T('lock cleared, new password works',!!c.api('', 'authLogin',['somchai@example.co.th','NewPass2026']).token);
T('old password refused',/ไม่ถูกต้อง/.test(E(()=>c.api('', 'authLogin',['somchai@example.co.th','20262026']))));
// ── every sign-up waits for an Admin (no auto-approved domains any more) ──
cache['adm_ADM']=JSON.stringify({u:'admin1',n:'A.Admin'});c.authSaveCfg('ADM',{on:true,domains:'@example.co.th',approve:false,notify:''});
T('old settings (auto domain / no approval) are ignored',c.api('', 'authInfo',[]).approve===true&&c.authUsers('ADM').cfg.domains==='');
r=c.api('', 'authRegisterStart',['malee@example.co.th','Malee','DS11','Malee2026x']);
T('company domain waits for approval too',r.pending===true&&!r.token,r);
T('notify blank → the Admin e-mail in Settings (none set → no mail, no error)',mails.filter(m=>/Malee/.test(m.subject)).length===0);
c.authUserAction('ADM','malee@example.co.th','approve');
// ── change password / sign out ──
const t2=c.api('', 'authLogin',['malee@example.co.th','Malee2026x',true]).token,t3=c.api('', 'authLogin',['malee@example.co.th','Malee2026x',true]).token;
T('change password needs the old one',/เดิมไม่ถูกต้อง/.test(E(()=>c.api(t2,'authChangePassword',[t2,'nope','Malee2027x']))));
r=c.api(t2,'authChangePassword',[t2,'Malee2026x','Malee2027x']);T('change password',r.ok===true,r);
T('other devices signed out, this one kept',mk().authMe(t3).none===true&&!!mk().authMe(t2).user);
c.api(t2,'authLogout',[t2]);T('sign out',mk().authMe(t2).none===true);
// ── Admin account signs in on the same form ──
c=mk();c.adminLogin=()=>({token:'AT',user:'admin1',name:'A.Admin',names:['A.Admin']});c.admUsers_=()=>[{u:'admin1',n:'A.Admin'}];
r=c.api('', 'authLogin',['admin1','whatever',true]);T('Admin user name signs in and unlocks Admin',!!r.token&&r.admin.token==='AT'&&r.user.admin===true,r);
// ── Admin actions ──
cache['adm_ADM']=JSON.stringify({u:'admin1',n:'A.Admin'});
r=c.authUserAction('ADM','malee@example.co.th','reset');T('reset gives a temporary password',/^Dh/.test(r.temp)&&!!c.api('', 'authLogin',['malee@example.co.th',r.temp]).token,r);
c.authUserAction('ADM','malee@example.co.th','disable');T('disabled cannot sign in',/ระงับ/.test(E(()=>c.api('', 'authLogin',['malee@example.co.th',r.temp]))));
// ── role: a registered user made Admin ──
c.authUserAction('ADM','malee@example.co.th','enable');r=c.authUserAction('ADM','malee@example.co.th','admin');
T('role set to admin',r.users.find(u=>u.email==='malee@example.co.th').role==='admin');
const pwM=c.authUserAction('ADM','malee@example.co.th','reset').temp;r=c.api('', 'authLogin',['malee@example.co.th',pwM,true]);
T('Admin role signs in with Admin mode',!!r.token&&r.user.admin===true&&r.admin&&r.admin.token==='session'&&r.admin.names.includes('Malee'),r);
const tA=r.token;T('Admin role: Admin functions work without an Admin token',(()=>{const x=mk();return Array.isArray(x.api(tA,'authUsers',[''] ).users)})());
T('authMe gives the role back after reload',(()=>{const m=mk().authMe(tA);return m.user.admin===true&&m.admin.name==='Malee'})());
const tU=c.api('', 'authLogin',['somchai@example.co.th','NewPass2026',true]).token;
T('normal user is refused Admin functions',/Admin only/.test(E(()=>mk().api(tU,'authUsers',['']))));
c.authUserAction('ADM','malee@example.co.th','user');T('back to user: old Admin session signed out',mk().authMe(tA).none===true);
// ── role: ผู้ดู (viewer) ──
r=c.authUserAction('ADM','somchai@example.co.th','viewer');
T('role set to viewer, shown in the list, sessions signed out',r.users.find(u=>u.email==='somchai@example.co.th').role==='viewer'&&mk().authMe(tU).none===true);
const tV=c.api('', 'authLogin',['somchai@example.co.th','NewPass2026',true]).token;
T('viewer: order writing / Export / booking refused with a clear message',['saveOrder','exportOrder','claimRemain','submitOrderApproval','exportBomForm'].every(f=>/ผู้ดู/.test(E(()=>mk().api(tV,f,[{}])))));
T('viewer: reading still works (not refused for the role)',!/ผู้ดู/.test(E(()=>mk().api(tV,'getIssues',[]))));
T('viewer: role comes back to the page',mk().authMe(tV).user.role==='viewer');
c.authUserAction('ADM','somchai@example.co.th','user');
// ── menus per person: saved with the account, sent with sign-in / authMe, Admin only ──
T('menus: Admin only',/Admin only/.test(E(()=>c.authUserMenus('x','somchai@example.co.th',{order:0}))));
T('menus: page may call it',!!c.AUTH_FNS.authUserMenus);
r=c.authUserMenus('ADM','somchai@example.co.th',{order:0,stock:1,'bad key!':1,'x_m1':0});
T('menus: saved (bad ids dropped), list sends them back',JSON.stringify(r.users.find(u=>u.email==='somchai@example.co.th').menus)===JSON.stringify({order:0,stock:1,x_m1:0}),r.users);
T('menus: own column in the Users sheet (header Menus)',sheets.Users.rows[0][10]==='Menus'&&/"order":0/.test(sheets.Users.rows[1][10]),sheets.Users.rows[0]);
r=mk().api('', 'authLogin',['somchai@example.co.th','NewPass2026',true,'pc2']);
T('menus: sign-in answer carries them',!!r.token&&r.user.menus.order===0&&r.user.menus.stock===1,r.user||r);
T('menus: authMe carries them (no flash after reload)',JSON.stringify(mk().authMe(r.token).user.menus)===JSON.stringify({order:0,stock:1,x_m1:0}));
T('menus: unknown account refused',/ไม่พบ|not found/i.test(E(()=>c.authUserMenus('ADM','nobody@example.co.th',{order:0}))));
// ── prices per person: Admin allows parts (stock / stats / remain / est); the server checks every call ──
r=c.authUserMenus('ADM','somchai@example.co.th',{estcost:1},{stock:1,est:1,bad:1});
T('price: saved (only known parts), list sends them',JSON.stringify(r.users.find(u=>u.email==='somchai@example.co.th').price)===JSON.stringify({stock:1,est:1}),r.users);
T('price: own column L (Price)',sheets.Users.rows[0][11]==='Price'&&/"est":1/.test(sheets.Users.rows[1][11]),sheets.Users.rows[0]);
{ const lg=mk().api('', 'authLogin',['somchai@example.co.th','NewPass2026',true,'pc3']);
  T('price: sign-in + authMe carry them',lg.user.price.est===1&&!lg.user.price.stats&&mk().authMe(lg.token).user.price.stock===1,lg.user);
  const w=mk(); w.__user={e:'somchai@example.co.th',n:'S.Somchai'};
  T('price: priceOk_ follows the account',w.priceOk_('est','')&&w.priceOk_('stock','')&&!w.priceOk_('stats','')&&!w.priceOk_('remain',''));
  const w2=mk(); T('price: Estimate Cost refused without the "est" part',(()=>{c.authUserMenus('ADM','somchai@example.co.th',{},{stock:1});return /ไม่มีสิทธิ์ดูราคา/.test(E(()=>w2.api(lg.token,'getEstCost',['PP1030D01'])))})());
  T('price: menus-only save keeps the prices',(()=>{const x=c.authUserMenus('ADM','somchai@example.co.th',{order:0});return x.users.find(u=>u.email==='somchai@example.co.th').price.stock===1})());
  const w3=mk(); w3.__user={e:'nobody@example.co.th',n:'N'}; T('price: unknown person sees none',!w3.priceOk_('stock',''));
  T('price: Admin sees all',(()=>{const a=mk();a.__user={e:'admin:a',n:'A',a:1};return a.priceOk_('est','')&&JSON.stringify(a.authPub_({e:'x',admin:true}).price)==='{"stock":1,"stats":1,"remain":1,"est":1}'})()); }
c.authUserMenus('ADM','somchai@example.co.th',{},{});
r=c.authUserMenus('ADM','somchai@example.co.th',{});T('menus: {} = back to the default',JSON.stringify(r.users.find(u=>u.email==='somchai@example.co.th').menus)==='{}');
// ── sign-in off ──
c.authSaveCfg('ADM',{on:false});c=mk();c.getPulse=()=>({ok:2});T('sign-in off: pages work without a session',c.api('', 'getPulse',[]).ok===2);
T('sign-in off: console call still refused',/AUTH_REQUIRED/.test(E(()=>mk().getSchedules())));
// ── every page call is on the list ──
const html=require('../tools/page.js')(),pub=new Set();fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).forEach(f=>{for(const m of fs.readFileSync(path.join(ROOT,f),'utf8').matchAll(/^function ([A-Za-z0-9]+)\(/gm))pub.add(m[1])});
const lits=new Set([...html.matchAll(/["']([A-Za-z][A-Za-z0-9]+)["']/g)].map(m=>m[1]));
const miss=[...pub].filter(f=>lits.has(f)&&!c.API_FNS[f]&&!c.AUTH_OPEN[f]&&!c.AUTH_FNS[f]&&!['doGet','api','getOrderApprovalView','actOrderApproval'].includes(f));
T('every function the page names is on API_FNS',!miss.length,miss);
// ── warm-up on the sign-in page ──
{ const w=mk(); const x=w.api('', 'authWarm',[]); T('warm-up: open before sign-in, sends no data',x.ok===1&&Object.keys(x).every(k=>k==='ok'||k==='skip'),x);
  T('warm-up: at most once per 3 minutes',w.api('', 'authWarm',[]).skip===1);
  T('warm-up leaves no signed-in user behind',w.__user===null||w.__user===undefined||!w.__user.a); }
// ── settings page: the data-source panels travel in one getMany and read the trigger list once ──
{ const w=mk(); let n=0; w.ScriptApp={getProjectTriggers:()=>{n++;return[{getHandlerFunction:()=>'rtAutoSync'},{getHandlerFunction:()=>'docAutoSync'}]}};
  w.__trusted=true; w.__user={e:'admin:a',n:'A',a:1};
  const out=w.getMany(['getRtSource','getStockSource','getPendingSource','getScheduleSource','getDocSource'].map(f=>[f,['session']]));
  T('source panels: all answered in one batch',out.length===5&&out.every(x=>x&&!('e' in x)&&'hours' in x.v),out.map(x=>x&&(x.e||Object.keys(x.v||{}).join(','))));
  T('source panels: trigger list read once (was once per panel)',n===1,n);
  T('source panels: hours follow the triggers',out[0].v.hours===24&&out[4].v.hours===24&&out[1].v.hours===0,out.map(x=>x.v&&x.v.hours)); }
// ── Admin: own one-time setup code instead of the shared ADMIN_PASSCODE ──
{const a=mk();a.__trusted=true;a.isAdmin_=()=>true;a.admUsers_();
 T('admin: the published default "control" never opens a first sign-in',/ยังไม่มีรหัสผ่าน/.test(E(()=>a.adminLogin('premwit','control')))&&a.getAdminUsers('').passcodeWeak===true&&a.getAdminUsers('').sharedUsable===false);
 props.ADMIN_PASSCODE='Shared#Code9';
 T('admin: another shared passcode still opens a first sign-in while allowed',!!(a.adminLogin('premwit','Shared#Code9')||{}).first&&a.getAdminUsers('').sharedUsable===true);
 const r=a.newAdminSetupCode('','panudech'),code=r.setup&&r.setup.code;
 T('admin: setup code issued (XXXX-XXXX, shown once, expiry)',/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code)&&!!r.setup.exp&&!!r.users.find(x=>x.user==='panudech').setupExp&&!JSON.stringify(props.ADM_SETUP).includes(code.replace('-','')),r.setup);
 T('admin: code of one account does not open another',!!a.adminLogin('thutchanon',code).err);
 T('admin: setup code asks for a personal password',!!(a.adminLogin('panudech',code.toLowerCase())||{}).first);
 const ok1=a.adminLogin('panudech',code,'Strong#Pass1');
 T('admin: setup code + new password → signed in, code used up',!!(ok1&&ok1.token)&&!JSON.parse(props.ADM_SETUP||'{}').panudech&&!!a.adminLogin('panudech',code).err,ok1);
 T('admin: account with a password cannot get a setup code (reset instead)',/รีเซ็ตรหัส/.test(E(()=>a.newAdminSetupCode('','panudech'))));
 const rs=a.resetAdminPassword('','panudech');T('admin: reset issues a fresh setup code',!!(rs.setup&&rs.setup.code)&&rs.setup.code!==code);
 a.setAdminSharedOff('',true);
 T('admin: shared passcode off → refused for accounts without a password',!!a.adminLogin('thutchanon','Shared#Code9').err&&a.getAdminUsers('').sharedOff===true);
 T('admin: …the setup code still works',!!(a.adminLogin('panudech',rs.setup.code)||{}).first);
 const m=JSON.parse(props.ADM_SETUP);m.panudech.exp=Date.now()-1;props.ADM_SETUP=JSON.stringify(m);
 T('admin: expired code refused',!!a.adminLogin('panudech',rs.setup.code).err);
 T('admin: page may call the new functions',!!a.API_FNS.newAdminSetupCode&&!!a.API_FNS.setAdminSharedOff);
 a.setAdminSharedOff('',false);
 // every account has its own password → switched off by itself (once); an Admin who switched it back on by hand is respected
 delete props.ADM_SHARED_OFF;
 T('admin: still on while an account has no password',a.getAdminUsers('').sharedOff===false&&!props.ADM_SHARED_OFF);
 a.admUsers_().forEach(x=>{if(!x.h&&!x.p)a.setAdminPassword_(x.u,'Strong#Pass'+x.u)});
 const g=a.getAdminUsers('');
 T('admin: all accounts have a password → shared passcode switched off automatically',g.sharedOff===true&&props.ADM_SHARED_OFF==='1'&&g.sharedUsable===false,g);
 a.setAdminSharedOff('',false);
 T('admin: switched back on by hand → not switched off again',a.getAdminUsers('').sharedOff===false&&props.ADM_SHARED_OFF==='0');
 a.setAdminSharedOff('',false);props.ADMIN_PASSCODE='control';}
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
