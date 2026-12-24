// Sign-in: register with an e-mail code, approval, sign in, forgot password, sessions, the api() door
const vm=require('vm'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const mkSheet=()=>{let rows=[];const sh={rows,getLastRow:()=>rows.length,getMaxColumns:()=>26,appendRow:r=>{rows.push(r.map(String))},deleteRow:r=>{rows.splice(r-1,1)},setFrozenRows(){},
 getRange(r,c,nr,nc){nr=nr||1;nc=nc||1;const R={setValues(v){v.forEach((row,i)=>{while(rows.length<r+i)rows.push([]);row.forEach((x,j)=>rows[r+i-1][c+j-1]=String(x))});return R},
  getValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>(rows[r+i-1]||[])[c+j-1]==null?'':(rows[r+i-1]||[])[c+j-1])),getDisplayValues(){return R.getValues()},
  clearContent(){for(let i=0;i<nr;i++)for(let j=0;j<nc;j++)if(rows[r+i-1])rows[r+i-1][c+j-1]='';while(rows.length&&rows[rows.length-1].every(x=>x===''||x==null))rows.pop();return R},setNumberFormat:()=>R,setFontWeight:()=>R,setBackground:()=>R,setValue(v){return R.setValues([[v]])}};return R}};return sh};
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
// ── Booking BOM: edit a project's CODE list · book in the system (cart) ──
// the shared sheet fake lacks a few calls Import BOM makes (grid size, bold header): no-ops here
const _ins=SS.insertSheet;SS.insertSheet=n=>{const sh=_ins(n),gr=sh.getRange.bind(sh);sh.getMaxRows=()=>Math.max(1000,sh.rows.length+1);sh.insertRowsAfter=()=>{};
  sh.getRange=(...a)=>{const R=gr(...a);return new Proxy(R,{get:(t,k)=>k in t?t[k]:()=>R})};return sh};
const c=mk(),audits=[];c.audit_=r=>audits.push(...r);c.__trusted=true;c.__user={e:'admin:a',n:'A.Admin',a:1};
c.bomSnapBuild_=()=>({projects:[],codes:[]});                                     // the calculation itself is not under test here
c.stockData_=()=>['42040008\tMiniature circuit breaker\tPLS6-C32/3\t5\tPC\tSTORE1','42046001\tMiniature circuit breaker\tPLS6-C6/2-DC\t3\tPCS\tSTORE1','43401027\tAUXILIARY RELAY\tRH4B-U\t10\tPCS\tSTORE1'];
const items=()=>c.bomItems_(),proj=k=>c.bomProjects_().filter(p=>p.project===k)[0];
// a project as Import BOM leaves it
c.importBom('session',[{project:'PP1039D01',title:'RCC',rev:'A',file:'bom.xlsx',items:[{code:'42040008',qty:1,material:'MCB 32A'},{code:'42046001',qty:3,material:'MCB 6A'},{code:'99999999',qty:2,material:'Old part'}]}]);
const sig0=c.bomSig_(items().PP1039D01);
// edit: qty change, swap a CODE, cancel a line
let r=c.bomSaveItems('session','PP1039D01',[{code:'42040008',qty:2,material:'MCB 32A'},{code:'43401027',qty:3},{code:'99999999',qty:0}],sig0,{'43401027':'42046001'},'เปลี่ยนรุ่นตามลูกค้า');
const it=items().PP1039D01||[];
T('edit: the new list replaces the old one',it.length===2&&it.find(x=>x.code==='42040008').qty===2&&it.find(x=>x.code==='43401027').qty===3&&!it.find(x=>x.code==='99999999'),it);
T('edit: a new CODE gets its name from Item stock',it.find(x=>x.code==='43401027').material==='AUXILIARY RELAY',it.find(x=>x.code==='43401027'));
T('edit: the changes are listed (qty, swap, cancelled)',r.changes.some(x=>/42040008 1→2/.test(x))&&r.changes.some(x=>/42046001 ⇄ 43401027/.test(x))&&r.changes.some(x=>/−99999999/.test(x)),r.changes);
T('edit: audit log + project note + item count',/แก้ไขรายการ/.test(audits.map(a=>a[1]).join())&&/เปลี่ยนรุ่นตามลูกค้า/.test(proj('PP1039D01').note)&&proj('PP1039D01').items===2,[proj('PP1039D01'),audits.slice(-1)]);
T('edit: someone else saved in between → refused',/ถูกแก้ไขโดยคนอื่น/.test(E(()=>c.bomSaveItems('session','PP1039D01',[{code:'42040008',qty:9}],sig0,null,''))));
T('edit: cannot empty the list (close / delete instead)',/อย่างน้อย 1 รายการ/.test(E(()=>c.bomSaveItems('session','PP1039D01',[{code:'42040008',qty:0}],null,null,''))));
{const a0=audits.length;let x=null,er='';try{x=c.bomSaveItems('session','PP1039D01',items().PP1039D01,c.bomSig_(items().PP1039D01),null,'')}catch(e){er=e.message}T('edit: nothing changed → no write, no Booking BOM audit',x&&!x.changes.length&&!audits.slice(a0).some(r=>/BOM|รายการ/.test(r[1])),[er,x&&x.changes,audits.slice(a0)])}
// book in the system
r=c.bomBook('session',{project:'pp1050b01',title:'LCC',needDate:'05/12/2026',mode:'new',items:[{code:'42040008',qty:2},{code:'42040008',qty:1},{code:'43401027',qty:4,remark:'สำรอง'}],note:'ทดสอบตะกร้า'});
const nb=items().PP1050B01||[],pn=proj('PP1050B01');
T('book new: project made (upper-case, from the cart, need date, "จองในระบบ")',r.created&&pn&&pn.file==='จองในระบบ'&&pn.needManual==='05/12/2026'&&pn.status==='active'&&pn.title==='LCC',pn);
T('book new: same CODE in the cart adds up',nb.length===2&&nb.find(x=>x.code==='42040008').qty===3,nb);
T('book new: a project that exists is refused (use "add")',/มีโปรเจกต์ PP1050B01 อยู่แล้ว/.test(E(()=>c.bomBook('session',{project:'PP1050B01',mode:'new',items:[{code:'42040008',qty:1}]}))));
T('book: more than free (onhand 5 − booked 5) without "ยืนยันจองเกิน" → refused with the live numbers',/จองเกินของว่าง: 42040008 ขอ 1 ว่าง 0 \(คงเหลือ 5 − จองแล้ว 5\)/.test(E(()=>c.bomBook('session',{project:'PP1039D01',mode:'add',items:[{code:'42040008',qty:1},{code:'42046001',qty:2}]})))&&items().PP1039D01.length===2);
r=c.bomBook('session',{project:'PP1039D01',mode:'add',items:[{code:'42040008',qty:1},{code:'42046001',qty:2}],allowShort:['42040008']});
const na=items().PP1039D01;
T('book add: quantities add to the project, new CODEs join',!r.created&&na.find(x=>x.code==='42040008').qty===3&&na.find(x=>x.code==='42046001').qty===2&&na.length===3,na);
T('book: other projects untouched',(items().PP1050B01||[]).length===2);
T('book: empty cart / bad project number / bad date refused',/ตะกร้ายังว่าง/.test(E(()=>c.bomBook('session',{project:'PP1',mode:'new',items:[]})))||/เลขโปรเจกต์/.test(E(()=>c.bomBook('session',{project:'PP1',mode:'new',items:[]}))));
T('book: bad need date refused',/วว\/ดด\/ปปปป/.test(E(()=>c.bomBook('session',{project:'PP2000A01',mode:'new',needDate:'2026-12-01',items:[{code:'42040008',qty:1}]}))));
T('Admin only: a signed-in user cannot book or edit',(()=>{const u=mk();u.__trusted=true;u.__user={e:'u@x',n:'U',a:0};return /Admin|admin|สิทธิ์/.test(E(()=>u.bomBook('',{project:'PP2000A01',mode:'new',items:[{code:'1',qty:1}]})))&&/Admin|admin|สิทธิ์/.test(E(()=>u.bomSaveItems('','PP1039D01',[{code:'1',qty:1}])))})());
c.bomProjectAction('session','PP1050B01','close');r=c.bomBook('session',{project:'PP1050B01',mode:'add',items:[{code:'42046001',qty:1}]});
T('book add to a closed project: reopened, closed time cleared',r.reopened&&proj('PP1050B01').status==='active'&&!proj('PP1050B01').closed,proj('PP1050B01'));
// By Project CODE (stock left by project 1034) booked into other projects: never over free, editable / removable
c.stockData_=()=>['42040008\tMiniature circuit breaker\tPLS6-C32/3\t5\tPC\tSTORE1','42046001\tMiniature circuit breaker\tPLS6-C6/2-DC\t3\tPCS\tSTORE1','43401027\tAUXILIARY RELAY\tRH4B-U\t10\tPCS\tSTORE1','4556PP1034C00701\tTerminal block\tUK5N\t2\tPCS\tSTORE2','4556PP1034C00701\tTerminal block\tUK5N\t1\tPCS\tSTORE3'];
c.bomBook('session',{project:'PP1039D01',mode:'add',items:[{code:'4556PP1034C00701',qty:2}]});
T('By Project: booked within free (onhand 3)',(items().PP1039D01.find(x=>x.code==='4556PP1034C00701')||{}).qty===2);
{const m=E(()=>c.bomBook('session',{project:'PP1050B01',mode:'add',items:[{code:'4556PP1034C00701',qty:2}],allowShort:['4556PP1034C00701']}));
T('By Project: another Admin over-books → refused even with "ยืนยันจองเกิน"',/4556PP1034C00701 ขอ 2 ว่าง 1/.test(m)&&/By Project/.test(m)&&!(items().PP1050B01||[]).some(x=>x.code==='4556PP1034C00701'),m)}
{const L=items().PP1039D01.map(x=>x.code==='4556PP1034C00701'?{...x,qty:4}:x);
T('By Project: edit raising the qty over free → refused',/จองเกินของว่าง/.test(E(()=>c.bomSaveItems('session','PP1039D01',L,c.bomSig_(items().PP1039D01),null,''))))}
{const L=items().PP1039D01.map(x=>x.code==='4556PP1034C00701'?{...x,qty:3}:x);c.bomSaveItems('session','PP1039D01',L,c.bomSig_(items().PP1039D01),null,'แก้จำนวน CODE By Project');
T('By Project: edit up to free → saved',(items().PP1039D01.find(x=>x.code==='4556PP1034C00701')||{}).qty===3)}
{const L=items().PP1039D01.filter(x=>x.code!=='4556PP1034C00701');r=c.bomSaveItems('session','PP1039D01',L,c.bomSig_(items().PP1039D01),null,'ลบ CODE By Project ที่จองผิด');
T('By Project: wrong CODE removed → listed, and free again for another project',!items().PP1039D01.some(x=>x.code==='4556PP1034C00701')&&r.changes.some(x=>/−4556PP1034C00701/.test(x))&&!E(()=>c.bomBook('session',{project:'PP1050B01',mode:'add',items:[{code:'4556PP1034C00701',qty:3}]})),r.changes)}
{const x=c.bomExportPrep('session','PP1050B01','project'),R=x.rows.filter(r=>r.code==='4556PP1034C00701');
T('Export By Project: booked By Project CODE of another project number joins, booked qty only, split by location',R.length===2&&R[0].qty===2&&R[1].qty===1&&R.every(r=>r.booked===1),x.rows)}
// Export By Project: PR quantities, what Shipment says was issued already, CODEs ordered but not in Item stock, earlier ใบเบิก
{const pend=(code,pr,po,st,due,by,qty)=>{const f=Array(15).fill('');f[0]=code;f[1]=pr;f[2]=po;f[4]=st;f[5]='Card Holder';f[9]=due;f[12]=by;f[13]=String(qty);f[14]='Pcs';return f};
 const old=c.stockData_;c.stockData_=()=>old().concat(['3694PP1050C00601\tCard Holder 80x15\t\t0\tPcs\tSTORE1\t\tDS13','3694PP1050C00602\tCard Holder 60x15\t\t0\tPcs\tSTORE1\t\tDS13','3694PP1050C00603\tCard Holder 50x20\t\t5\tPcs\tSTORE1\t\tDS13']);
 const PO=[pend('3694PP1050C00601','RQN26-1','PO26-1','Issued','08/12/2026','DS13',3),pend('3694PP1050C00601','RQN26-2','','Requested','','DS13',1),pend('3694PP1050C00601','RQN26-3','','Cancelled','','DS13',9),pend('3694PP1050C00601','RQN26-4','','Requested','','DS21',50),
  pend('3694PP1050C00602','RQN26-1','PO26-1','Received','01/12/2026','DS13',8),pend('3694PP1050C00699','RQN26-5','','Requested','','DS13',2),pend('42040008','RQN26-9','','Requested','','DS13',7)];
 c.wsPendingRows_=m=>PO.filter(f=>m(c.ordCodeKey_(f[0]),f));
 const sl=(code,d8,qty,dept,doc,cost)=>[code,'x',d8,doc||'MF253P/1',dept||'CONTROL WIRING','WH1',qty,'PC',10,cost==null?-10*qty:cost,'U'];
 c.shipMeta_=()=>({ver:'1',newest:'20261220',idx:{'1050P1':[2],'1050P2':[3],'1051P1':[4]}});
 const LN={'1050P1':[sl('3694PP1050C00602','20261210',6),sl('3694PP1050C00602','20261212',3),sl('3694PP1050C00602','20261213',1,'','',10),sl('42040008','20261210',2),sl('9999PP1050C00001','20261201',1),sl('9999PP1050C00001','20261202',1,'','',10)],
  '1050P2':[sl('3694PP1050C00603','20261211',4,'ASSEMBLY')],'1051P1':[sl('3694PP1050C00601','20261211',4)]};
 c.shipLines_=(m,cat)=>LN[cat]||[];
 let x=c.bomExportPrep('session','PP1050B01','project'),q=x.prq;
 T('PR qty: lines of DS13 added up, cancelled and other units left out',q['3694PP1050C00601'].q===4&&q['3694PP1050C00601'].pr==='RQN26-1, RQN26-2',q['3694PP1050C00601']);
 T('PR state: the least advanced line; received = done',q['3694PP1050C00601'].st==='pr'&&q['3694PP1050C00602'].st==='done'&&q['3694PP1050C00602'].q===8,q);
 T('PR: no 8-digit CODE in a By Project form',!q['42040008']);
 T('ordered but not in Item stock → offered with the rest',(x.excluded.find(e=>e.code==='3694PP1050C00699')||{}).why==='มี PR แต่ไม่พบใน Item stock',x.excluded);
 const I=x.iss.by;
 T('issued: net of returns, last date, unit and department',I['3694PP1050C00602'].q===8&&I['3694PP1050C00602'].last==='12/12/2026'&&/PP105001 · CONTROL WIRING/.test(I['3694PP1050C00602'].to)&&x.iss.to==='20/12/2026',x.iss);
 T('issued to another unit or department of the same project number counts',I['3694PP1050C00603'].q===4&&/PP105002 · ASSEMBLY/.test(I['3694PP1050C00603'].to),I);
 T('issued and returned in full → no warning · another project number → not counted',!I['9999PP1050C00001']&&!I['3694PP1050C00601'],I);
 T('no prices in what the preview gets',!/"cost"/.test(JSON.stringify([x.prq,x.iss])));
 c.shipLines_=()=>{throw new Error('sheet busy')};c.errLog_=()=>{};x=c.bomExportPrep('session','PP1050B01','project');
 T('Shipment read fails → the preview still opens with the PR quantities',x.rows.length>0&&x.prq['3694PP1050C00601'].q===4);
 c.shipMeta_=()=>null;x=c.bomExportPrep('session','PP1050B01','project');T('no Shipment data → said so',x.iss.ok===false);
 c.writeText_=(s,r,col,v)=>{s.rows[r-1]=v.slice()};c.dataBump_=()=>{};
 c.bomExpLog_({time:'04/12/2026 08:35:31',project:'PP1050B01',kind:'project',docNo:'MF253P',items:1,qty:4,by:'Admin',codes:'3694PP1050C00601=4'});
 x=c.bomExportPrep('session','PP1050B01','project');T('earlier ใบเบิก of the same kind: CODE, qty, when',x.exd['3694PP1050C00601']&&x.exd['3694PP1050C00601'].q===4&&/^04\/12\/2026/.test(x.exd['3694PP1050C00601'].t),x.exd);
 T('…not mixed with By Stock',!c.bomExportPrep('session','PP1050B01','stock').exd['3694PP1050C00601']);c.stockData_=old}
T('page may call both (allow-list)',!!c.API_FNS.bomBook&&!!c.API_FNS.bomSaveItems);
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
