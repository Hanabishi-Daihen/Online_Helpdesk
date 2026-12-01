// รายการเฝ้าระวังพิเศษ (StockWatch.gs): groups → sub-groups → CODEs, and 36-month Shipment usage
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
const c=mk();c.ss_=()=>SS;c.requireAdmin_=()=>{};c.getStockAlert=()=>'reloaded';c.errLog_=e=>{throw e};
T('no sheet yet → empty list, nothing created',c.swRows_().length===0&&!book.sheets.StockWatch&&c.swForAlert_().n===0);
const G=[{g:'TNB Project',subs:[{s:'Armoured multicable',codes:[{code:'16300044',note:'4C x 2.5'},{code:' 16800042 '},{code:'16300044'}]},{s:'Internal wiring',codes:[{code:'16800021',note:'FLAME RETARDANT'}]}]},
 {g:'MEA Project',subs:[{s:'Internal wiring',codes:[{code:'16301208'},{code:''}]}]}];
T('save → reloads Stock Alert',c.saveStockWatch('t',G)==='reloaded');
const rows=book.sheets.StockWatch.rows;
T('sheet rows in order, duplicate in the same sub-group dropped, blank CODE skipped',rows.length===5&&rows[1][2]==='16300044'&&rows[2][2]==='16800042'&&rows[3][1]==='Internal wiring'&&rows[4][0]==='MEA Project',rows);
const tr=c.swTree_(c.swRows_());
T('tree keeps groups and sub-groups apart (Internal wiring under TNB and MEA)',tr.length===2&&tr[0].subs.length===2&&tr[1].subs[0].s==='Internal wiring'&&tr[0].subs[0].codes[0].note==='4C x 2.5',tr);
T('swCodes_ = every CODE once',Object.keys(c.swCodes_()).sort().join()==='16300044,16301208,16800021,16800042');
T('a group without a name is refused',/ชื่อกลุ่ม/.test(E(()=>c.saveStockWatch('t',[{g:' ',subs:[]}]))));
// usage: monthly totals [code, dept, yyyymm, qIssued, qReturned, cost, costRet]
const now=new Date(),ym=d=>String(d.getFullYear())+String(d.getMonth()+1).padStart(2,'0'),back=n=>ym(new Date(now.getFullYear(),now.getMonth()-n,1));
props.SHIP_VER='1';
c.statAgg_=()=>({desc:{},list:[['16300044','CONTROL WIRING',back(1),120,20,0,0],['16300044','PANEL',back(13),60,0,0,0],['16300044','CONTROL WIRING',back(30),300,0,0,0],['16300044','CONTROL WIRING',back(40),999,0,0,0],['16300044','CONTROL WIRING',back(0),77,0,0,0],['99999999','X',back(2),5,0,0,0]]});
let u=c.swUsage_({'16300044':1});
const a=u.use['16300044'];
T('36 full months: this month and older than 36 months left out, returns subtracted',a.tot===460&&a.y[0]===100&&a.y[1]===60&&a.y[2]===300&&u.months===36,a);
T('average per month over 36 months',Math.abs(a.avgM-460/36)<0.01&&a.m.length===36&&a.m[35]===100,a.avgM);
T('only watched CODEs',!u.use['99999999']);
c.statAgg_=()=>({desc:{},list:[['16300044','CONTROL WIRING',back(10),50,0,0,0],['16300044','CONTROL WIRING',back(2),70,0,0,0]]});
u=c.swUsage_({'16300044':1});
T('shorter history → average over the months that have data (10)',u.months===10&&Math.abs(u.use['16300044'].avgM-12)<0.01,u);
delete props.SHIP_VER;
T('no Shipment synced yet → no usage',c.swUsage_({'16300044':1}).months===0);
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
