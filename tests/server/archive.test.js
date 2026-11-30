// ย้ายข้อมูลเก่า (Archive.gs): plan, backup first, append to Helpdesk_Archive, check, then trim the main sheets; search
const vm=require('vm'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const mkSheet=name=>{const rows=[];const sh={rows,getName:()=>name,getLastRow:()=>rows.length,getMaxRows:()=>Math.max(1000,rows.length),getMaxColumns:()=>40,insertRowsAfter(){},insertColumnsAfter(){},setFrozenRows(){},appendRow:r=>rows.push(r.slice()),deleteRows(a,n){rows.splice(a-1,n)},
 getRange(r,c,nr,nc){if(typeof r==='string'){r=1;c=1;}nr=nr||1;nc=nc||1;const R={setValues(v){v.forEach((row,i)=>{while(rows.length<r+i)rows.push([]);row.forEach((x,j)=>rows[r+i-1][c+j-1]=x)});return R},setNumberFormat:()=>R,setFontWeight:()=>R,setBackground:()=>R,
  getValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>{const v=(rows[r+i-1]||[])[c+j-1];return v==null?'':v})),getDisplayValues(){return R.getValues().map(x=>x.map(String))},getValue(){return R.getValues()[0][0]},setValue(v){return R.setValues([[v]])},
  clearContent(){for(let i=0;i<nr;i++)if(rows[r+i-1])for(let j=0;j<nc;j++)rows[r+i-1][c+j-1]='';while(rows.length>1&&rows[rows.length-1].every(x=>x===''||x==null))rows.pop();return R}};return R}};return sh};
const mkBook=id=>{const sheets={};return{id,sheets,getId:()=>id,getUrl:()=>'https://docs.google.com/'+id,getSheetByName:n=>sheets[n]||null,insertSheet:n=>sheets[n]=mkSheet(n),getSheets:()=>Object.values(sheets)}};
const books={MAIN:mkBook('MAIN')},props={},cache={};let flushes=0;
const mk=()=>{const ctx={console:{log(){},warn(){}},JSON,Math,Date,String,Number,Array,Object,Error,RegExp,isFinite,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]},getProperties:()=>({...props})})},
 Utilities:{formatDate:(d,tz,f)=>{const p=n=>String(n).padStart(2,'0');return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear()+(/HH/.test(f)?' '+p(d.getHours())+':'+p(d.getMinutes())+(/ss/.test(f)?':00':''):'')},getUuid:()=>crypto.randomUUID(),sleep(){}},
 SpreadsheetApp:{openById:id=>{if(!books[id])throw new Error('no file '+id);return books[id]},create:n=>books.ARC=mkBook('ARC'),flush(){flushes++}},DriveApp:{getFileById:()=>({moveTo(){}}),getFolderById:()=>({})},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){},tryLock:()=>true})},
 CacheService:{getScriptCache:()=>({get:k=>k in cache?cache[k]:null,put:(k,v)=>{cache[k]=String(v)},putAll:o=>Object.assign(cache,o),getAll:ks=>{const o={};ks.forEach(k=>{if(k in cache)o[k]=cache[k]});return o},remove:k=>{delete cache[k]}})}};
 ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);ctx.__trusted=true;ctx.__user={e:'admin:a',n:'A.Admin',a:1};return ctx};
let ok=0,bad=0;const T=(n,c,x)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)))};
const E=f=>{try{f();return''}catch(e){return e.message}};
const c=mk();c.CONFIG.SPREADSHEET_ID='MAIN';const audits=[],bks=[];c.audit_=r=>audits.push(...r);c.backupRun_=w=>{bks.push(w);return{name:'Helpdesk_Backup_x'}};c.isAdmin_=()=>true;
const y=n=>{const d=new Date();d.setFullYear(d.getFullYear()-n);return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear()};
const M=books.MAIN,I=M.insertSheet('Issues');I.rows.push(c.ISSUE_HEADER.slice());
const iss=(id,st,rep,closed)=>{const r=Array(17).fill('');r[0]=id;r[1]='Panel '+id;r[2]='desc '+id;r[3]='S.Somchai';r[7]=rep;r[8]=st;r[15]=closed;I.rows.push(r)};
iss('C-001','Closed',y(4),y(3));iss('C-002','Open',y(4),'');iss('C-003','Resolved',y(1),y(1));iss('C-004','Closed',y(3),'');
const O=M.insertSheet('OrderItem');O.rows.push(c.ORD_HEADER.slice());const ord=(id,d)=>{const r=Array(28).fill('');r[0]=id;r[1]='RQN-'+id;r[3]=d;r[4]='S.Somchai';r[21]='42040008';O.rows.push(r)};ord('ORD-1',y(3));ord('ORD-2',y(0));
const A=M.insertSheet('AuditLog');A.rows.push(['Time','By','Action','Case','Detail'],[y(2)+' 09:00:00','Admin','แก้','C-001','x'],[y(0)+' 09:00:00','Admin','แก้','C-009','y']);
let g=c.getArchiveInfo('');const P=k=>g.plan.find(p=>p.k===k);
T('plan: closed cases > 2 years (by Closed Date, else Reported), open ones never',P('iss').move===2&&P('iss').total===4,g.plan);
T('plan: orders > 2 years, Log > 1 year, nothing changed yet',P('ord').move===1&&P('audit').move===1&&I.rows.length===5&&!books.ARC,g.plan);
const r=c.runArchive('');
T('run: backup first, then archive file made',bks.length===1&&!!books.ARC&&!!props.ARCHIVE_SS_ID&&r.moved===4,r);
const AI=books.ARC.sheets.Issues.rows;
T('archive: same sheet name and header, the old rows appended',AI[0][0]==='Issue ID'&&AI.length===3&&AI.some(x=>x[0]==='C-001')&&AI.some(x=>x[0]==='C-004'),AI.map(x=>x[0]));
T('main: only the kept rows left (open + recent), header untouched',I.rows.length===3&&I.rows[0][0]==='Issue ID'&&I.rows.map(x=>x[0]).join()==='Issue ID,C-002,C-003',I.rows.map(x=>x[0]));
T('orders and Log trimmed too',O.rows.length===2&&O.rows[1][0]==='ORD-2'&&A.rows.length===2&&books.ARC.sheets.AuditLog.rows.length===2,[O.rows.map(x=>x[0]),A.rows.length]);
T('recorded: last run + audit line naming the backup',JSON.parse(props.ARCHIVE_LAST).done.length===3&&audits.some(a=>/ย้ายข้อมูลเก่า/.test(a[1])&&/Helpdesk_Backup_x/.test(a[3])),audits);
const r2=c.runArchive('');T('second run: nothing to move, no new backup',r2.moved===0&&bks.length===1);
let s=c.searchArchive('','c-001','');
T('search: finds the case and its Log line, newest first',s.rows.length===2&&s.rows.some(x=>x.k==='iss'&&x.id==='C-001'&&x.date)&&s.rows.some(x=>x.k==='audit'),s);
s=c.searchArchive('','42040008','ord');T('search: order by CODE, only orders',s.rows.length===1&&s.rows[0].id==='ORD-1',s);
T('search: needs 2 letters',/อย่างน้อย 2/.test(E(()=>c.searchArchive('','x',''))));
T('Admin only + page may call them',['getArchiveInfo','runArchive','searchArchive'].every(f=>c.API_FNS[f])&&(()=>{const u=mk();u.__user={e:'u:s',n:'S',a:0};u.isAdmin_=()=>false;return /Admin/.test(E(()=>u.getArchiveInfo('')))})());
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
