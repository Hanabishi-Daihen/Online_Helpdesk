// Item stock Export Excel / PDF (Admin): permission, columns with price, same filters and order as the search page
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
const _ins=SS.insertSheet;SS.insertSheet=n=>{const sh=_ins(n);sh.setFrozenRows=()=>{};sh.appendRow=r=>sh.rows.push(r.map(String));sh.deleteRow=r=>sh.rows.splice(r-1,1);sh.getMaxColumns=()=>26;const gr=sh.getRange.bind(sh);sh.getRange=(...a)=>{const R=gr(...a);R.getDisplayValues=()=>R.getValues().map(r=>r.map(String));const P=new Proxy(R,{get:(t,k)=>k in t?(typeof t[k]==='function'?(...x)=>{const v=t[k](...x);return v===t?P:v}:t[k]):()=>P});return P};return sh};
let ok=0,bad=0;const T=(n,c,x)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)))};
// Item stock → Excel / PDF: exportStock is Admin only and returns every row of the search with LASTCOST + Requisition No
const c=mk();const audits=[];c.audit_=r=>audits.push(r);c.Utilities.base64EncodeWebSafe=a=>Buffer.from(a.map(x=>x&255)).toString('base64').replace(/\+/g,'-').replace(/\//g,'_');
const STOCK=['4687PP1034C01201\tStrip Marker (RCC) Type: ZB6\t\t180\tPcs.\tSTORE1\tA-01\tDS13\t24\tRQN26-0001\t20261201\t1',
 '4687PP1034C01101\tStrip Marker (LCC) Type: ZB6\t\t126\tPcs.\tSTORE1\t\tDS13\t24\tRQN26-0002\t\t1',
 '3694PP1034C01304\tRCC-Card Holder Type: 40x20mm\t\t54\tPcs\tSTORE2\t\tDS21\t20\tRQN26-0003\t20200101\t0',
 '42040008\tMiniature circuit breaker\tPLS6-C32/3\t5\tPC\tSTORE1\t\tDS13\t310.5\tRQN26-0004\t\t1'];
c.stockData_=()=>STOCK;
const rows=r=>zlib.gunzipSync(Buffer.from(r.b64,'base64')).toString('utf8').split('\n').filter(x=>x).map(l=>l.split('\t'));
// not Admin → refused, nothing leaves the server
c.__user={e:'somchai@daihen.co.th',n:'S.Somchai',a:0};
let refused='';try{c.exportStock('',`pp1034c`,'all','','','','')}catch(e){refused=e.message}
T('user (not Admin) → refused',/Admin only/.test(refused),refused);
T('…and no audit line',audits.length===0,audits);
// Admin
c.__user={e:'admin:a',n:'A.Admin',a:1};
let r=c.exportStock('','pp1034c','all','','','','');
let R=rows(r);
T('Admin → every matching row (3)',r.n===3&&R.length===3,R.map(x=>x[0]));
T('rows carry LASTCOST and Requisition No',R[0][8]==='24'&&R[0][9]==='RQN26-0001',R[0]);
T('12 columns incl. LASTSHIPDT and ACTIVE',R[0].length===12&&R[0][10]==='20261201'&&R[2][11]==='0',R[0]);
T('who / when for the file',r.by==='A.Admin'&&!!r.at,[r.by,r.at]);
T('audit line names the search and row count',audits.length===1&&/Export Item stock/.test(audits[0][0][1])&&/pp1034c/.test(audits[0][0][3])&&/3 แถว/.test(audits[0][0][3]),audits);
// same filters as the page: by, active, sort
R=rows(c.exportStock('','pp1034c','all','','DS21','',''));
T('filter ผู้สั่งล่าสุด',R.length===1&&R[0][7]==='DS21',R);
R=rows(c.exportStock('','pp1034c','all','','','','on'));
T('filter สถานะ CODE ใช้งานอยู่ (ACTIVE=0 out)',R.length===2&&R.every(x=>x[11]!=='0'),R);
R=rows(c.exportStock('','','all','','','qty_asc',''));
T('empty search = everything, sorted as asked (qty ascending)',R.map(x=>x[3]).join()==='5,54,126,180',R.map(x=>x[3]));
// export order = what searchStock shows
const s=c.searchStock('','pp1034c','all','',1,50,'','','','');
R=rows(c.exportStock('','pp1034c','all','','','',''));
T('export rows in the same order as the search page',s.rows.map(f=>f[0]).join()===R.map(f=>f[0]).join(),[s.rows.map(f=>f[0]),R.map(f=>f[0])]);
T('search page still hides nothing for Admin (cost shown)',s.cost&&s.rows[0][8]==='24');
c.__user={e:'somchai@daihen.co.th',n:'S.Somchai',a:0};
const su=c.searchStock('','pp1034c','all','',1,50,'','','','');
T('search page for a user still has no cost / Requisition No (unchanged)',!su.cost&&su.rows.every(f=>f[8]===''&&f[9]===''),su.rows[0]);
console.log(ok+' passed, '+bad+' failed');
