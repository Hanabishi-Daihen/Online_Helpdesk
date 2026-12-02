// ผู้รับผิดชอบโปรเจกต์ (ProjectOwner.gs): Control Schedule import (main), new projects from the schedule sync (รอระบุ), Admin names, history
const vm=require('vm'),fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const signed=b=>Array.from(b).map(x=>x>127?x-256:x),buf=a=>Buffer.from(a.map(x=>x&255));
const blob=(b,ty)=>({b,getBytes:()=>signed(b),getDataAsString:e=>!e||/utf/i.test(e)?b.toString('utf8'):/874/.test(e)?new TextDecoder('windows-874').decode(b):b.toString('latin1'),setContentType(){return this},getContentType:()=>ty});
const mkSheet=name=>{let rows=[];const sh={name,rows,getName:()=>name,setName(n){delete book.sheets[name];name=n;book.sheets[n]=sh},getLastRow:()=>rows.length,getMaxRows:()=>Math.max(1000,rows.length),insertRowsAfter(){},clearContents(){rows.length=0},
 getRange(r,c,nr,nc){nr=nr||1;nc=nc||1;const R={setValues(v){v.forEach((row,i)=>{while(rows.length<r+i)rows.push([]);row.forEach((x,j)=>rows[r+i-1][c+j-1]=x)});return R},setNumberFormat:()=>R,
  getValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>{const v=(rows[r+i-1]||[])[c+j-1];return v==null?'':v}))};return R}};return sh};
const book={sheets:{},id:'SHIPSS'};const SS={getId:()=>book.id,getSheetByName:n=>book.sheets[n]||null,insertSheet:n=>book.sheets[n]=mkSheet(n),deleteSheet:sh=>{delete book.sheets[sh.getName()]},getSheets:()=>Object.values(book.sheets)};
let FILE=Buffer.from(''),ETAG='"1"',fetches=[],ranged=true;const props={},cache={},trig=[];
const mk=()=>{const ctx={console:{log(){},warn(){}},JSON,Math,Date,String,Number,Array,Object,Error,RegExp,isFinite,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]},getProperties:()=>({...props})})},
 Utilities:{formatDate:()=>'18/11/2026 09:00:00',getUuid:()=>crypto.randomUUID(),sleep(){},DigestAlgorithm:{MD5:'md5',SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
  computeDigest:(a,s)=>signed(crypto.createHash(a).update(typeof s==='string'?Buffer.from(s,'utf8'):buf(s)).digest()),base64Encode:a=>buf(a).toString('base64'),base64Decode:s=>signed(Buffer.from(s,'base64')),
  newBlob:(d,ty)=>blob(typeof d==='string'?Buffer.from(d,'utf8'):buf(d),ty),gzip:b=>blob(zlib.gzipSync(b.b)),ungzip:b=>blob(zlib.gunzipSync(b.b))},
 UrlFetchApp:{fetch(url,o){const m=/bytes=(\d+)-(\d+)/.exec(o.headers.Range||'');fetches.push(m?[+m[1],+m[2]]:null);
  if(!ranged||!m){return{getResponseCode:()=>200,getAllHeaders:()=>({ETag:ETAG}),getBlob:()=>blob(FILE)}}
  const a=+m[1],z=Math.min(+m[2],FILE.length-1);return{getResponseCode:()=>206,getAllHeaders:()=>({'Content-Range':'bytes '+a+'-'+z+'/'+FILE.length,ETag:ETAG}),getBlob:()=>blob(FILE.subarray(a,z+1))}}},
 SpreadsheetApp:{openById:()=>SS,create:()=>{book.sheets['Sheet1']=mkSheet('Sheet1');return SS},flush(){}},DriveApp:{getFileById:()=>({moveTo(){}}),getFolderById:()=>({})},
 ScriptApp:{getProjectTriggers:()=>trig.slice(),deleteTrigger:t=>trig.splice(trig.indexOf(t),1),newTrigger:h=>{const b={timeBased:()=>b,everyDays:()=>b,everyHours:()=>b,atHour:()=>b,nearMinute:()=>b,create:()=>{const t={getHandlerFunction:()=>h};trig.push(t);return t}};return b}},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){},tryLock:()=>true})},
 CacheService:{getScriptCache:()=>({get:k=>k in cache?cache[k]:null,put:(k,v)=>{cache[k]=String(v)},putAll:o=>Object.assign(cache,o),getAll:ks=>{const o={};ks.forEach(k=>{if(k in cache)o[k]=cache[k]});return o},remove:k=>{delete cache[k]}})}};
 ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);ctx.audit_=()=>{};ctx.__trusted=true;ctx.__user={e:'admin:a',n:'A.Admin',a:1};return ctx};
let ok=0,bad=0;const T=(n,c,x)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)))};
const E=f=>{try{f();return''}catch(e){return e.message}};


const _ins=SS.insertSheet;SS.insertSheet=n=>{const sh=_ins(n),gr=sh.getRange.bind(sh);sh.setFrozenRows=()=>{};sh.getRange=(r,c,nr,nc)=>{const R=gr(r,c,nr,nc);nr=nr||1;nc=nc||1;R.setFontWeight=()=>R;
 R.getDisplayValues=()=>R.getValues().map(x=>x.map(String));R.clearContent=()=>{for(let i=0;i<nr;i++)if(sh.rows[r+i-1])for(let j=0;j<nc;j++)sh.rows[r+i-1][c+j-1]='';while(sh.rows.length>1&&sh.rows[sh.rows.length-1].every(x=>x===''||x==null))sh.rows.pop();return R};return R};return sh};


const c=mk();c.ss_=()=>SS;c.requireAdmin_=()=>{};c.errLog_=e=>{throw e};c.audit_=()=>{};
let sched=[['PP0352D02'],['PP0352D03'],['PP1048B01'],['PP1048B02'],['PP1057D01']];c.schedCached_=()=>sched;
T('project key = first 7 characters',c.ownKey_('pp1048b01')==='PP1048B'&&c.ownKey_('MP0123A02')==='MP0123A'&&c.ownKey_('TR-2601')==='');
T('names: one spelling',c.ownName_('JAPAN')==='Japan'&&c.ownName_('Japanis')==='Japan'&&c.ownName_('-')===''&&c.ownName_('#N/A')===''&&c.ownName_('koson')==='Koson'&&c.ownName_(' Panuwat ')==='Panuwat'&&c.ownName_('TAWEE&NIROJ')==='Tawee&Niroj');
T('schedule sync before the first import adds nothing',c.ownAddNew_(['PP1062D01'],'Sync')===0&&!book.sheets.ProjectOwner);
let r=c.importProjectOwners('t',[['PP1048B','Thutchanon'],['PP1057D','thutchanon'],['PP1043A','Premwit'],['PP1062D','-']]);
let o=c.getProjectOwners('');
T('first import: 3 named (blank "-" skipped), schedule projects not in the file = baseline (old, no name)',r.add===3&&o.m.PP1048B[0]==='Thutchanon'&&o.m.PP1048B[1]==='cs'&&o.m.PP1057D[0]==='Thutchanon'&&o.m.PP0352D[1]==='old'&&o.m.PP0352D[0]===''&&!o.m.PP1062D&&r.old===1,[r,o.m]);
T('import result carries the page map',r.map&&r.map.m&&r.map.m.PP1043A[0]==='Premwit');
sched=sched.concat([['PP1062D01'],['PP1064D01']]);
let n=c.ownAddNew_(sched.map(x=>x[0]),'Sync');o=c.getProjectOwners('');
T('after the import: new schedule projects added as รอระบุ (new), known ones untouched',n===2&&o.m.PP1062D[1]==='new'&&o.m.PP1062D[0]===''&&o.m.PP1064D[1]==='new'&&o.m.PP0352D[1]==='old',[n,o.m]);
T('same schedule again → nothing added',c.ownAddNew_(sched.map(x=>x[0]),'Sync')===0);
const v1=c.getProjectOwners('').v;
c.setProjectOwner('t','PP1062D01','Premwit');o=c.getProjectOwners(v1);
T('Admin assigns a waiting project → manual, new version',o.m.PP1062D[0]==='Premwit'&&o.m.PP1062D[1]==='manual'&&o.v!==v1,o.m&&o.m.PP1062D);
r=c.importProjectOwners('t',[['PP1057D','Nuttapol'],['PP1062D','Panudech'],['PP1048B','Thutchanon']]);o=c.getProjectOwners('');
T('next import (Control Schedule = main): changes applied, also over a name Admin set, unchanged counted, missing projects kept',r.change===2&&r.same===1&&o.m.PP1057D[0]==='Nuttapol'&&o.m.PP1062D[0]==='Panudech'&&o.m.PP1062D[1]==='cs'&&o.m.PP1043A[0]==='Premwit'&&o.m.PP1064D[1]==='new',[r,o.m]);
let lg=c.getProjectOwnerLog('PP1057D02');
T('history newest first: Thutchanon → Nuttapol',lg.project==='PP1057D'&&lg.rows[0].old==='Thutchanon'&&lg.rows[0].name==='Nuttapol'&&lg.rows[1].name==='Thutchanon',lg);
lg=c.getProjectOwnerLog('PP1062D');
T('history of a new project: found in schedule → Admin → Control Schedule',lg.rows.length===3&&lg.rows[2].src==='new'&&lg.rows[1].src==='manual'&&lg.rows[0].src==='cs',lg.rows);
c.setProjectOwner('t','PP1064D','Tawee');c.setProjectOwner('t','PP1064D','');o=c.getProjectOwners('');
T('remove a manual name with no Control Schedule name → back to รอระบุ',o.m.PP1064D[0]===''&&o.m.PP1064D[1]==='new',o.m.PP1064D);
c.setProjectOwner('t','PP1043A','Tawee');c.setProjectOwner('t','PP1043A','');o=c.getProjectOwners('');
T('remove a manual name → back to the Control Schedule name',o.m.PP1043A[0]==='Premwit'&&o.m.PP1043A[1]==='cs',o.m.PP1043A);
o=c.setProjectOwners('t',['PP1064D01','PP1064D02','PP0352D02','TR-1'],'nuttapol');
T('bulk: one name for several projects (job IDs folded to projects), returns the map',o.n===2&&o.m.PP1064D[0]==='Nuttapol'&&o.m.PP1064D[1]==='manual'&&o.m.PP0352D[0]==='Nuttapol',o.m);
T('bulk: same name again changes nothing',c.setProjectOwners('t',['PP1064D'],'Nuttapol').n===0);
T('bulk: no projects / no name refused',/เลือกโปรเจกต์/.test(E(()=>c.setProjectOwners('t',[],'A')))&&/ผู้รับผิดชอบ/.test(E(()=>c.setProjectOwners('t',['PP1064D'],'-'))));
T('bad id refused',/เลขโปรเจกต์/.test(E(()=>c.setProjectOwner('t','TR-2601','x'))));
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
