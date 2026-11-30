// Lead time จริง: the PO life log built from the Pending Order syncs (LeadTime.gs)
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

props.STOCK_SS_ID='SHIPSS';
const _ins=SS.insertSheet;SS.insertSheet=n=>{const sh=_ins(n),gr=sh.getRange.bind(sh);sh.getRange=(r,c,nr,nc)=>{const R=gr(r,c,nr,nc);nr=nr||1;nc=nc||1;
 R.getDisplayValues=()=>R.getValues().map(x=>x.map(String));R.clearContent=()=>{for(let i=0;i<nr;i++)if(sh.rows[r+i-1])for(let j=0;j<nc;j++)sh.rows[r+i-1][c+j-1]='';while(sh.rows.length>1&&sh.rows[sh.rows.length-1].every(x=>x===''||x==null))sh.rows.pop();return R};return R};return sh};
const c=mk();c.errLog_=(e)=>{throw e};
// PO_HEADER order: 0 Item_Id 1 Req 2 PO 3 Spec 4 Status 5 Name 6 Req date 7 EXPARRIVAL 8 PO date 9 Delivery 10 Record_By 11 Value 12 Request_By 13 Qty 14 Unit 15 Vendor
const L=(code,po,st,pod,due,v)=>[code,'RQN26-0'+po,'PO26-0'+po,'',st,'ITEM','01/10/2026','',pod,due,'','','DS13','10','PC',v||''];
let r=c.ltLog_([L('42040008','100','PO','01/11/2026','10/11/2026','ABC Co.'),L('42040009','101','Received','01/09/2026','10/09/2026'),L('42040010','102','Cancel','01/11/2026','10/11/2026')],'05/11/2026');
const log=()=>book.sheets.PoLife.rows.slice(1);
T('first sync: lines with a PO logged; already received = no known date (seen-done), cancel kept out',r.add===3&&log().find(x=>x[1]==='42040009')[11]==='seen-done'&&log().find(x=>x[1]==='42040010')[11]==='cancel'&&!log().find(x=>x[1]==='42040008')[10],log());
r=c.ltLog_([L('42040008','100','Received','01/11/2026','10/11/2026','ABC Co.'),L('42040009','101','Received','01/09/2026','10/09/2026'),L('42040011','103','PO','03/11/2026','20/11/2026')],'15/11/2026');
let a=log().find(x=>x[1]==='42040008');
T('received → closed today: LT 14 days from the PO date, 5 days late, vendor kept',a[10]==='15/11/2026'&&a[11]==='done'&&a[12]==='14'&&a[13]==='5'&&a[8]==='ABC Co.'&&r.closed===1,a);
r=c.ltLog_([L('42040008','100','Received','01/11/2026','10/11/2026')],'16/11/2026');
T('a file much smaller than last time (partial export) does not close missing lines',!log().find(x=>x[1]==='42040011')[10]&&r.complete===false,r);
r=c.ltLog_([L('42040008','100','Received','01/11/2026','10/11/2026'),L('42040009','101','Received','01/09/2026','10/09/2026'),L('42040012','104','PO','01/11/2026','30/11/2026')],'18/11/2026');
a=log().find(x=>x[1]==='42040011');
T('line gone from a complete file → closed as received ("gone"), on time',a[11]==='gone'&&a[12]==='15'&&Number(a[13])<0,a);
let s=c.ltStats_();
T('stats: only lines with a known receive date count',s.n===2&&s.codes['42040008'].n===1&&!s.codes['42040009']&&!s.codes['42040010']&&s.open===1,s);
T('ltMap_: a CODE needs '+c.LT_MIN_N+' receipts before its lead time is used',!c.ltMap_()['42040008']);
c.ltLog_([L('42040008','100','Received','01/11/2026','10/11/2026'),L('42040011','103','x','03/11/2026','20/11/2026'),L('42040012','104','PO','01/11/2026','30/11/2026'),L('42040008','105','PO','01/11/2026','15/11/2026','ABC Co.')],'19/11/2026');
c.ltLog_([L('42040008','100','Received','01/11/2026','10/11/2026'),L('42040012','104','PO','01/11/2026','30/11/2026'),L('42040008','105','Closed','01/11/2026','15/11/2026','ABC Co.'),L('42040013','106','PO','01/11/2026','30/11/2026')],'21/11/2026');
s=c.ltStats_();
T('two receipts → median used (14 and 20 → 17), on-time % and supplier score',c.ltMap_()['42040008']===17&&s.codes['42040008'].onTime===0&&s.vendors[0].vendor==='ABC Co.'&&s.vendors[0].n===2,[c.ltMap_(),s.codes['42040008'],s.vendors]);
T('collection start date kept',s.start==='05/11/2026');
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
