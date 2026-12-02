// Stock ช่วยใช้ → "ถูกนำไปใช้": only what the page lists is measured (RemainStock.gs rsMeasure_ / rsFixPj_)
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


const _ins=SS.insertSheet;SS.insertSheet=n=>{const sh=_ins(n),gr=sh.getRange.bind(sh);sh.setFrozenRows=()=>{};sh.getLastColumn=()=>sh.rows.reduce((m,r)=>Math.max(m,r.filter(x=>x!==''&&x!=null).length),0);
 sh.getRange=(r,c,nr,nc)=>{const R=gr(r,c,nr,nc);nr=nr||1;nc=nc||1;R.setFontWeight=()=>R;R.getDisplayValues=()=>R.getValues().map(x=>x.map(String));
 R.clearContent=()=>{for(let i=0;i<nr;i++)if(sh.rows[r+i-1])for(let j=0;j<nc;j++)sh.rows[r+i-1][c+j-1]='';while(sh.rows.length>1&&sh.rows[sh.rows.length-1].every(x=>x===''||x==null))sh.rows.pop();return R};return R};return sh};
const c=mk();c.ss_=()=>SS;c.stockSS_=()=>SS;c.errLog_=e=>{throw e};c.rsSnapPut_=()=>{};c.rsCloseClaims_=()=>{};c.stockInfo_=()=>({});c.rsStill_=()=>{};
let pre={PP1039C:{active:1,closed:[]},PP1048C:{active:0,closed:[{project:'PP1048B01',closed:'01/11/2026'}]}},booked={};
c.bomPreState_=()=>pre;c.bomBooked_=()=>booked;
// snapshot: an old CODE (idle), a By Project CODE of an open project (hidden), one of a closed project (shown), a booked old CODE
const it=(key,qty,why,ex)=>Object.assign({key,code:key,qty,cost:10,desc:'D '+key,unit:'PC',why:why||[]},ex||{});
let snap={items:[it('42040008',10,['still']),it('3694PP1039C00903',4,[],{pj:'PP1039C'}),it('4836PP1048C00502',1,[],{pj:'PP1048C'}),it('46700402',20,['rqn'])]};
c.rsCompute_=()=>snap;
const rows=t=>Object.keys(t).map(k=>{const r=[k,'','',String(t[k])];r[c.STOCK_W-1]='x';return r});
book.sheets.RemainStockPrev=undefined;delete book.sheets.RemainStockPrev;
c.rsMeasure_(SS,{},rows({}));
const prev=book.sheets.RemainStockPrev.rows;
T('the list kept for tomorrow = what the page shows (open project CODE left out, closed project CODE in)',prev.length===4&&prev.some(r=>r[0]==='4836PP1048C00502'&&/proj/.test(r[5]))&&!prev.some(r=>r[0]==='3694PP1039C00903')&&prev[0][6]==='BOOKED',prev);
booked={'46700402':{qty:15,projects:['PP1050B01']}};
c.rsMeasure_(SS,{'42040008':10,'3694PP1039C00903':4,'4836PP1048C00502':1,'46700402':20},rows({}));
T('no change in quantity → nothing logged',!book.sheets.RemainStockSaved||book.sheets.RemainStockSaved.rows.length<=1);
// next sync: everything issued
c.rsMeasure_(SS,{'42040008':6,'3694PP1039C00903':0,'4836PP1048C00502':0,'46700402':0},rows({}));
const saved=(book.sheets.RemainStockSaved||{rows:[]}).rows.slice(1);
T('issued: idle CODE (4) and the closed project CODE (1) count as ถูกนำไปใช้',saved.some(r=>r[1]==='42040008'&&r[3]==='4')&&saved.some(r=>r[1]==='4836PP1048C00502'&&r[3]==='1'),saved);
T('open project CODE issued for production is NOT counted',!saved.some(r=>r[1]==='3694PP1039C00903'),saved);
T('booked part is not counted: 20 on hand, 15 booked, all issued → 5',saved.some(r=>r[1]==='46700402'&&r[3]==='5'),saved);
// an old-format list (6 columns, written by the old rule) is not compared once
const P=book.sheets.RemainStockPrev;P.rows.length=0;P.rows.push(['CODE','QTY','COST','DESC','UNIT','WHY'],['3694PP1039C00906','6','16','Card','PC','']);
const n0=saved.length;c.rsMeasure_(SS,{'3694PP1039C00906':0},rows({}));
T('old-format list: no comparison on the first sync after the update',book.sheets.RemainStockSaved.rows.length-1===n0);
// repair of rows logged by the old rule
const S=book.sheets.RemainStockSaved;S.rows.push(['02/12/2026','3694PP1039C00903','Card','4','Pcs','64',''],['02/12/2026','4836PP1048C00502','Door','1','Set','5040',''],['01/12/2026','42040008','Old','2','PC','20','still']);
props.RS_SAVED_AGG='{"m":{},"all":[99,99],"recent":[]}';
T('repair removes only the open-project By Project rows',c.rsFixPj_()===1&&!S.rows.some(r=>r[1]==='3694PP1039C00903')&&S.rows.some(r=>r[1]==='4836PP1048C00502'),S.rows);
const A=c.rsSavedAgg_();
T('tally rebuilt from the log',A.all[0]===S.rows.filter(r=>r[1]).length-1&&!A.recent.some(r=>r[1]==='3694PP1039C00903'),A);
T('repair runs once',c.rsFixPj_()===0);
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
