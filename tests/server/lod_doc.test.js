// List of Drawing: projects from the schedule (serial PP1006D01-04, rating), Admin names for the signers, settings checks
const vm=require('vm'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const props={},aud=[];
const ctx={console:{log(){},warn(){}},JSON,Math,Date,String,Number,Array,Object,Error,RegExp,isFinite,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]}})},
 CacheService:{getScriptCache:()=>({get:()=>null,put(){},remove(){}})}};
ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);
let ok=0,bad=0;const T=(n,c,x)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)))};
let admin=true;
ctx.apiOnly_=()=>{};ctx.requireAdmin_=()=>{if(!admin)throw new Error('Admin only');};ctx.audit_=r=>aud.push(r[0]);ctx.errLog_=()=>{};
ctx.schedProp_=(k,v)=>{if(v===undefined)return props[k]||'';props[k]=v};
ctx.schedCached_=()=>[['PP1006D03','50/66','67/23','VISAYAN ELECTRIC CO.,INC.','VISAYAN ELECTRIC(VECO)'],['PP1006D01','','','',''],['PP1006D04','50/66','67/23','',''],['PP1006D02','','','',''],
  ['PP2000A01','30 MVA','115/22 kV','Example Co.',''],['XX1','','','',''],['PP2001B','10','22','','Example Grid']];
ctx.usrAll_=()=>[{n:'A.Admin',admin:true,st:'active'},{n:'S.Somchai',admin:false,st:'active'},{n:'B.Admin',admin:true,st:'suspended'},{n:'C.Admin',admin:true,st:'active'},{n:'',admin:true,st:'active'}];
const r=ctx.lodInit('t'),p=r.projects;
T('projects grouped per number, sorted',p.map(x=>x.base).join()==='PP1006D,PP2000A,PP2001B',p);
T('serial from the first to the last unit',p[0].serial==='PP1006D01-04'&&p[0].units===4,p[0]);
T('one unit / no unit',p[1].serial==='PP2000A01'&&p[2].serial==='PP2001B',p);
T('purchaser / customer / rating from the schedule',p[0].purchaser==='VISAYAN ELECTRIC CO.,INC.'&&p[0].customer==='VISAYAN ELECTRIC(VECO)'&&p[0].rating==='50/66MVA 67/23kV',p[0]);
T('rating keeps units already there',p[1].rating==='30 MVA 115/22 kV'&&p[2].rating==='10MVA 22kV',p);
T('signers: active Admin names only',JSON.stringify(r.admins)==='["A.Admin","C.Admin"]',r.admins);
ctx.admUsers_=()=>[{u:'u1',n:'D.Daeng'},{u:'u2',n:'E.Ek'},{u:'x',n:'A.Admin'}];
T('signers: the display names of the Admin accounts too (no repeats, sorted)',JSON.stringify(ctx.lodAdmins_())==='["A.Admin","C.Admin","D.Daeng","E.Ek"]',ctx.lodAdmins_());
delete ctx.admUsers_;
T('default: 5 departments, 2 parts (schematic 1/1/0/1/2 one required file, wiring 0/1/1/1/2 many files)',r.cfg.dist.map(x=>x.n).join()==='cDS2,cMF,cMF25,cMF253,cQC'&&r.cfg.parts.length===2&&r.cfg.parts[0].id==='sch'&&r.cfg.parts[0].q.join('')==='11012'&&r.cfg.parts[0].req&&!r.cfg.parts[0].multi&&r.cfg.parts[1].q.join('')==='01112'&&r.cfg.parts[1].multi&&!r.cfg.parts[1].req,r.cfg);
T('default groups: E01–E04 + M01, main E04 (only E04 kept)',r.cfg.groups.map(g=>g.id).join()==='E01,E02,E03,E04,M01'&&r.cfg.main==='E04'&&r.cfg.groups.filter(g=>g.on).map(g=>g.id).join()==='E04',r.cfg.groups);
T('default signers blank (sign by hand), fixed Drawing of',!r.cfg.sign.approved&&!r.cfg.sign.checked&&!r.cfg.sign.designed&&r.cfg.drawingOf==='CONTROL (C)',r.cfg);
props.LOD_CFG=JSON.stringify({dist:[{n:'cDS2',s:1,o:0},{n:'cQC',s:2,o:3}],sign:{approved:'A.Admin'},sch:{title:'CTRL',suf:'4S'},wir:{title:'WIRING',suf:'4M'}});
const old=ctx.lodInit('t').cfg;
T('settings saved before parts → 2 parts with the old copies and titles',old.parts.length===2&&old.parts[0].q.join()==='1,2'&&old.parts[1].q.join()==='0,3'&&old.parts[0].title==='CTRL'&&old.parts[1].title==='WIRING'&&old.sign.approved==='A.Admin',old.parts);
delete props.LOD_CFG;
const P2=[{id:'sch',label:'แบบ Schematic',title:'CONTROL SCHEMATIC DIAGRAM',suf:'4S',multi:false,req:true,q:[1,2]},{id:'wir',label:'Wiring',title:'WIRING DIAGRAM',suf:'4M',multi:true,req:false,q:[0,2]},{label:'Nameplate',title:'NAME PLATE LIST',suf:'4T',multi:true,req:false,q:[1,1]}];
const base={dist:[{n:'cDS2'},{n:'cQC'}],parts:P2,sign:{approved:'A.Admin',checked:'',designed:'C.Admin'}};
const c=ctx.lodSaveCfg('t',base);
T('save: departments, 3 parts (new one gets an id), signers kept',c.dist.length===2&&c.parts.length===3&&c.parts[2].id&&c.parts[2].id!=='sch'&&c.parts[2].q.join()==='1,1'&&c.parts[0].label==='แบบ Schematic'&&c.sign.approved==='A.Admin'&&c.sign.designed==='C.Admin'&&aud.length===1,c);
T('saved settings come back from lodInit',ctx.lodInit('t').cfg.parts.length===3);
const err=o=>{try{ctx.lodSaveCfg('t',o);return ''}catch(e){return e.message}};
T('signer must be an active Admin',/Admin/.test(err({...base,sign:{approved:'B.Admin'}})));
T('Thai text in a PDF title refused (Thai label on the web is fine)',/ภาษาอังกฤษ/.test(err({...base,parts:[{...P2[0],title:'แบบไฟฟ้า'}]})));
T('duplicate department refused',/ซ้ำ/.test(err({...base,dist:[{n:'cMF'},{n:'CMF'}]})));
T('0 or >8 departments refused',/1–8/.test(err({...base,dist:[]}))&&/1–8/.test(err({...base,dist:Array.from({length:9},(_,i)=>({n:'c'+i}))})));
T('0 or >8 parts refused',/1–8 ส่วน/.test(err({...base,parts:[]}))&&/1–8 ส่วน/.test(err({...base,parts:Array.from({length:9},()=>P2[1])})));
T('part without a title refused',/Title/.test(err({...base,parts:[{...P2[0],title:''}]})));
T('copies 0–20 only',/0–20/.test(err({...base,parts:[{...P2[0],q:[21,1]}]}))&&/0–20/.test(err({...base,parts:[{...P2[0],q:[1.5,1]}]})));
T('repeated part id → a new id',(()=>{const x=ctx.lodSaveCfg('t',{...base,parts:[P2[0],{...P2[1],id:'sch'}]});return x.parts[0].id==='sch'&&x.parts[1].id!=='sch'})());
T('groups: bad / repeated code refused',/รหัสกลุ่ม/.test(err({...base,groups:[{id:'E 4'}]}))&&/ซ้ำ/.test(err({...base,groups:[{id:'E04'},{id:'e04'}]})));
const g1=ctx.lodSaveCfg('t',{...base,groups:[{id:'E01',name:'F',on:true},{id:'e04',name:'C',on:false},{id:'ME01',name:'M',on:false}],main:'E04'});
T('groups: main is always kept, codes upper case, change of kept groups flagged',g1.main==='E04'&&g1.groups[1].id==='E04'&&g1.groups[1].on&&g1.groups.filter(g=>g.on).length===2&&g1.regroup===true,g1.groups);
T('same groups again → no re-sync needed',ctx.lodSaveCfg('t',{...base,groups:g1.groups,main:'E04'}).regroup===false);
ctx.lodSaveCfg('t',base);
ctx.getProjectOwners=()=>({v:'1',m:{PP1006D:['Somchai','cs'],PP2000A:['','new']}});
T('lodInit: responsible person from Project Owner (blank when not set)',(()=>{const x=ctx.lodInit('t').projects;return x[0].owner==='Somchai'&&x[1].owner===''&&x[2].owner===''})());
ctx.getProjectOwners=()=>{throw new Error('no sheet')};
T('lodInit still works when the owner list fails',ctx.lodInit('t').projects.length===3);
admin=false;
T('not Admin → refused',/Admin only/.test(err(base))&&(()=>{try{ctx.lodInit('t');return false}catch(e){return true}})());
admin=true;
T('page may call the List of Drawing functions',['lodInit','lodSaveCfg','lodSave','lodHist','lodUpload','lodFile','lodDwg','getLodDwgSource','setLodDwgSource','syncLodDwgNow'].every(f=>ctx.API_FNS[f]===1),ctx.API_FNS&&Object.keys(ctx.API_FNS).length);

// ── history (sheet ListOfDrawing) + files kept in Drive ──
const mkSh=rowsS=>({getLastRow:()=>rowsS.length,appendRow:r=>rowsS.push(r.map(String)),getRange:(r,c,nr,nc)=>{const R={setNumberFormat:()=>R,setValues:v=>{v.forEach((row,i)=>{while(rowsS.length<r+i)rowsS.push([]);row.forEach((x,k)=>rowsS[r+i-1][c+k-1]=String(x))});return R},getDisplayValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,k)=>{const v=(rowsS[r+i-1]||[])[c+k-1];return v==null?'':v}))};return R}});
const rowsS=[],SH=mkSh(rowsS),regS=[],RSH=mkSh(regS);
ctx.sheet_=(n,h)=>{if(n==='DocRegister')return RSH;if(n!=='ListOfDrawing')throw new Error('sheet '+n);return SH};
let YY='26';ctx.dregYY_=()=>YY;ctx.withLock_=f=>f();
let tick=0;ctx.nowStr_=()=>['10/12/2026 09:00:00','11/12/2026 10:30:00','11/12/2026 11:00:00'][tick++]||'12/12/2026 08:00:00';
const files={},folders={};let nid=0;
const mkFolder=(name,parent)=>{const id='FOLDER'+(++nid)+'xxxxxxxx',f={id,name,parent,getId:()=>id,isTrashed:()=>false,getName:()=>name,getParents:()=>{let d=false;return{hasNext:()=>!d&&!!parent,next:()=>{d=true;return folders[parent]}}},
  createFolder:n=>mkFolder(n,id),getFoldersByName:n=>{const L=Object.values(folders).filter(x=>x.parent===id&&x.name===n);let i=0;return{hasNext:()=>i<L.length,next:()=>L[i++]}},
  createFile:b=>{const fid='FILE'+(++nid)+'abcdefghij';files[fid]={id:fid,name:b.name,bytes:b.bytes,parent:id,trashed:false};return{getId:()=>fid}}};folders[id]=f;return f};
const TOP=mkFolder('Helpdesk',null);ctx.CONFIG.DRIVE_FOLDER_ID=TOP.id;
ctx.DriveApp={getFolderById:id=>{if(!folders[id])throw new Error('no folder');return folders[id]},getFileById:id=>{const f=files[id];if(!f)throw new Error('no file');return{getName:()=>f.name,isTrashed:()=>f.trashed,getSize:()=>f.bytes.length,getBlob:()=>({getBytes:()=>f.bytes}),getParents:()=>{let d=false;return{hasNext:()=>!d,next:()=>{d=true;return folders[f.parent]}}}}}};
ctx.Utilities={base64Decode:s=>Array.from(Buffer.from(s,'base64')).map(x=>x>127?x-256:x),base64Encode:a=>Buffer.from(a.map(x=>x&255)).toString('base64'),newBlob:(bytes,ty,name)=>({bytes,name}),formatDate:(d,tz,f)=>{const p=n=>String(n).padStart(2,'0');return f==='dd/MM/yyyy'?p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear():'20261211_1030'}};
const PDF=Buffer.from('%PDF-1.7 fake').toString('base64');
let e2='';try{ctx.lodUpload('t',{base:'PP1006D',name:'x.pdf',b64:Buffer.from('hello').toString('base64')})}catch(x){e2=x.message}
T('upload: not a PDF refused',/ไม่ใช่ไฟล์ PDF/.test(e2),e2);
e2='';try{ctx.lodUpload('t',{base:'P1',name:'x.pdf',b64:PDF})}catch(x){e2=x.message}
T('upload: bad project refused',/เลขโปรเจกต์/.test(e2),e2);
const u1=ctx.lodUpload('t',{base:'PP1006D',name:'Schematic.pdf',b64:PDF}),u2=ctx.lodUpload('t',{base:'pp1006d',name:'LCC',b64:PDF});
const pjF=Object.values(folders).find(f=>f.name==='PP1006D');
T('upload: kept in ListOfDrawing/PP1006D, one folder per project',pjF&&folders[pjF.parent].name==='ListOfDrawing'&&files[u1.id].parent===pjF.id&&files[u2.id].parent===pjF.id&&u2.name==='LCC.pdf',{u1,u2});
const f1=ctx.lodFile('t',u1.id);
T('file comes back (bytes + name without the date prefix)',Buffer.from(f1.b64,'base64').toString()==='%PDF-1.7 fake'&&f1.name==='Schematic.pdf',f1);
const out=mkFolder('Other',TOP.id);files.FILEoutsidexxxxx={id:'FILEoutsidexxxxx',name:'secret.pdf',bytes:[1],parent:out.id};
e2='';try{ctx.lodFile('t','FILEoutsidexxxxx')}catch(x){e2=x.message}
T('file outside the ListOfDrawing folder refused',/ListOfDrawing/.test(e2),e2);
e2='';try{ctx.lodFile('t','FILEmissingxxxxx')}catch(x){e2=x.message}
T('deleted file → clear message',/ถูกลบ/.test(e2),e2);
const V={ref:'CD-PP1006D-4S',rev:'-',serial:'PP1006D01-04',date:'10/12/2026',title:'CONTROL SCHEMATIC DIAGRAM',purchaser:'VISAYAN',rating:'50/66MVA 67/23kV',product:'POWER TRANSFORMER',customer:'VECO',project:'PP1006D01-04',issue:'10/12/2026',lref:'',sign:{approved:'A.Admin',checked:'',designed:''}};
const RW=[{k:'sch',title:'CONTROL SCHEMATIC DIAGRAM',dwg:'CD-PP1006D-4S',rev:'-',dist:[1,1,0,1,2],dn:'cDS2,cMF,cMF25,cMF253,cQC'},{k:'wir',title:'WIRING DIAGRAM',dwg:'CD-PP1006D-4M',rev:'-',dist:[0,1,1,1,2],dn:'x'}];
const FL=[{id:u1.id,name:'Schematic.pdf',pages:1,part:'sch'},{id:u2.id,name:'LCC.pdf',pages:2,part:'wir'}];
e2='';try{ctx.lodSave('t',{base:'PP1006D',v:V,rows:RW,files:[{name:'new.pdf',part:'sch'}],pages:6})}catch(x){e2=x.message}
T('save: a file not kept in Drive refused',/ยังไม่ได้เก็บ/.test(e2),e2);
e2='';try{ctx.lodSave('t',{base:'PP1006D',v:{...V,customer:'การไฟฟ้า'},rows:RW,files:FL,pages:6})}catch(x){e2=x.message}
T('save: Thai text refused',/ภาษาอังกฤษ/.test(e2),e2);
e2='';try{ctx.lodSave('t',{base:'PP1006D',v:V,rows:RW,files:[FL[1]],pages:6})}catch(x){e2=x.message}
T('save: a required part missing refused (named by its label)',/ต้องแนบ แบบ Schematic/.test(e2),e2);
rowsS.push(['TIME','WHO','PROJECT','SERIAL','REV','REF','DATA','FILES','PAGES'],['01/12/2026 08:00:00','A.Admin','PP0999A','PP0999A01','-','CD-PP0999A-4S',JSON.stringify({v:{lref:'CD-0007/26'},rows:[]}),'[]','3']);   // issued before the register: number typed by hand
const s1=ctx.lodSave('t',{base:'PP1006D',v:V,rows:RW,files:FL,pages:6});
T('Ref. No: the hand-typed numbers of earlier issues go into the register once, the next one carries on',regS[0][0]==='REF'&&regS[1][0]==='CD-0007/26'&&regS[1][10]==='นำเข้าจากประวัติเดิม'&&s1.lref==='CD-0008/26'&&regS[2][0]==='CD-0008/26'&&regS[2][3]==='LOD'&&regS[2][4]==='PP1006D'&&regS[2][9]==='ISSUED',regS);
T('Ref. No: written into the saved issue (data.v.lref) and the audit',JSON.parse(rowsS[2][6]).v.lref==='CD-0008/26'&&s1.hist[0].data.v.lref==='CD-0008/26'&&/CD-0008\/26/.test(aud[aud.length-1][3])&&!s1.reused&&s1.ref.next==='CD-0009/26',s1.ref);
rowsS.splice(1,1);
T('save: header + one row (project, serial, Rev, ref)',rowsS[0][0]==='TIME'&&rowsS[1][2]==='PP1006D'&&rowsS[1][3]==='PP1006D01-04'&&rowsS[1][4]==='-'&&rowsS[1][8]==='6',rowsS[1]);
T('save: history back, overview marked done',s1.hist.length===1&&s1.hist[0].files.length===2&&s1.hist[0].data.rows[1].title==='WIRING DIAGRAM'&&s1.done.PP1006D.rev==='-'&&s1.done.PP1006D.n===1,s1.done);
const s2=ctx.lodSave('t',{base:'PP1006D',v:{...V,rev:'A'},rows:RW,files:FL,pages:6});
ctx.lodSave('t',{base:'PP2000A',v:{...V,serial:'PP2000A01'},rows:RW,files:FL,pages:6});
const h=ctx.lodHist('t','PP1006D');
T('history: this project only, newest first',h.length===2&&h[0].rev==='A'&&h[1].rev==='-'&&h[0].data.v.sign.approved==='A.Admin',h.map(x=>x.rev));
T('lodInit: done per project (newest Rev, count)',(()=>{const d=ctx.lodInit('t').done;return d.PP1006D.rev==='A'&&d.PP1006D.n===2&&d.PP2000A.n===1})());
T('lodInit: earliest delivery from the schedule',(()=>{ctx.schedCached_=()=>[['PP1006D01','50/66','67/23','P','C','01/03/2027','','15/02/2027'],['PP1006D02','','','','','','20/01/2027','']];return ctx.lodInit('t').projects[0].delivery==='20/01/2027'})());
const o360={events:[{date:'11/12/2026',label:'วันนี้',kind:'today',days:0},{date:'20/01/2027',label:'Delivery',kind:'delivery',days:40}]};ctx.lodP360_(o360,'PP1006D02');
T('Project 360: issues on the timeline + short list',o360.lod.length===2&&o360.lod[0].rev==='A'&&o360.events.some(e=>e.kind==='lod'&&/Rev -/.test(e.label))&&o360.events.find(e=>e.date==='11/12/2026').label.indexOf('List of Drawing Rev A')>=0,o360);
T('Project 360: timeline still in date order',o360.events.map(e=>e.date).join()==='10/12/2026,11/12/2026,20/01/2027',o360.events.map(e=>e.date));
const o2={events:[]};ctx.lodP360_(o2,'PP9999Z01');T('Project 360: no issue → nothing added',!o2.lod&&!o2.events.length);
admin=false;e2='';try{ctx.lodHist('t','PP1006D')}catch(x){e2=x.message}
T('history / files Admin only',/Admin only/.test(e2));admin=true;

T('Ref. No: every new Rev takes the next number',h[0].data.v.lref==='CD-0009/26'&&s2.lref==='CD-0009/26'&&regS.length===5,regS.map(r=>r[0]));
const s3=ctx.lodSave('t',{base:'PP1006D',v:{...V,rev:'A',lref:'cd-0009/26'},rows:RW,files:FL,pages:6});
T('Ref. No: saving the same Rev again keeps its number (no new number)',s3.lref==='CD-0009/26'&&s3.reused&&regS.length===5,s3.lref);
const s4=ctx.lodSave('t',{base:'PP1006D',v:{...V,rev:'B',lref:'CD-0009/26'},rows:RW,files:FL,pages:6});
const s5=ctx.lodSave('t',{base:'PP1006D',v:{...V,rev:'B',lref:'CD-0001/26'},rows:RW,files:FL,pages:6});
T('Ref. No: a number of another Rev / one not in the register cannot be reused → next number',s4.lref==='CD-0011/26'&&s5.lref==='CD-0012/26'&&!s4.reused,[s4.lref,s5.lref]);
let rf=ctx.lodRefs('t');
T('register: this year newest first, years, next number',rf.yy==='26'&&rf.rows[0].ref==='CD-0012/26'&&rf.rows.length===6&&rf.years.join()==='26'&&rf.next.next==='CD-0013/26'&&rf.next.used===6,rf);
rf=ctx.lodRefVoid('t','cd-0012/26','typo in Rev');
T('void: kept in the register as VOID with the reason, never given again',rf.rows[0].st==='VOID'&&/typo in Rev/.test(rf.rows[0].note)&&/ยกเลิก/.test(rf.rows[0].note)&&rf.next.next==='CD-0013/26',rf.rows[0]);
const s6=ctx.lodSave('t',{base:'PP1006D',v:{...V,rev:'B',lref:'CD-0012/26'},rows:RW,files:FL,pages:6});
T('void: saving that Rev again takes a new number',s6.lref==='CD-0013/26'&&!s6.reused,s6.lref);
const verr=(f,...a)=>{try{ctx[f]('t',...a);return ''}catch(e){return e.message}};
T('void: needs a reason, a known number, only once',/เหตุผล/.test(verr('lodRefVoid','CD-0013/26',' '))&&/ไม่พบ/.test(verr('lodRefVoid','CD-0999/26','x'))&&/ไปแล้ว/.test(verr('lodRefVoid','CD-0012/26','x')));
T('start number: cannot go back (no repeats), 1–9999 only',/ย้อนกลับไม่ได้/.test(verr('lodRefStart',5))&&/1–9999/.test(verr('lodRefStart',0))&&/1–9999/.test(verr('lodRefStart',2.5)));
rf=ctx.lodRefStart('t',120);
T('start number: carry on from a paper register',rf.next.next==='CD-0120/26'&&rf.next.start===120&&ctx.lodSave('t',{base:'PP2000A',v:{...V,serial:'PP2000A01'},rows:RW,files:FL,pages:6}).lref==='CD-0120/26');
YY='27';
const s7=ctx.lodSave('t',{base:'PP2000A',v:{...V,serial:'PP2000A01',rev:'A'},rows:RW,files:FL,pages:6});
rf=ctx.lodRefs('t');
T('new year: back to 0001 (old year start number not used)',s7.lref==='CD-0001/27'&&rf.yy==='27'&&rf.years.join()==='27,26'&&rf.rows.length===1&&ctx.lodRefs('t','26').rows.length===8,rf);
ctx.lodSaveCfg('t',{...base,refPre:'dsd'});
T('prefix from the settings, same run of numbers',ctx.lodInit('t').ref.next==='DSD-0002/27'&&ctx.lodInit('t').cfg.refPre==='DSD');
T('prefix: English letters 1–6 only',/ตัวนำหน้า/.test(err({...base,refPre:'C1'}))&&/ตัวนำหน้า/.test(err({...base,refPre:'ABCDEFG'})));
ctx.lodSaveCfg('t',base);YY='26';
admin=false;T('register / void / start: Admin only',/Admin only/.test(verr('lodRefs'))&&/Admin only/.test(verr('lodRefVoid','CD-0013/26','x'))&&/Admin only/.test(verr('lodRefStart',500)));admin=true;
T('page may call the register functions',['lodRefs','lodRefVoid','lodRefStart'].every(f=>ctx.API_FNS[f]===1));
// ── official Dwg database (CSV from OneDrive) ──
const dwgRows=[];let dwgCsv='';
const DSH={getLastRow:()=>dwgRows.length,clearContents:()=>{dwgRows.length=0},getRange:(r,c,nr,nc)=>{const R={setNumberFormat:()=>R,setValues:v=>{v.forEach((row,i)=>{while(dwgRows.length<r+i)dwgRows.push([]);row.forEach((x,k)=>dwgRows[r+i-1][c+k-1]=String(x))});return R},
  getValues:()=>Array.from({length:nr||1},(_,i)=>Array.from({length:nc||1},(_,k)=>{const v=(dwgRows[r+i-1]||[])[c+k-1];return v==null?'':v})),getValue:()=>(dwgRows[r-1]||[])[c-1]};return R}};
ctx.stockSS_=()=>({getSheetByName:n=>n==='LodDwg'?DSH:null,insertSheet:()=>DSH});ctx.withLock_=f=>f();ctx.ensureRows_=()=>{};ctx.fmtText_=()=>{};
ctx.downloadShared_=()=>dwgCsv;ctx.syncMutex_=(k,w,f)=>f();
const zlib=require('zlib');
ctx.Utilities.gzip=b=>({getBytes:()=>Array.from(zlib.gzipSync(Buffer.from(b.bytes||b.str||''))).map(x=>x>127?x-256:x)});
ctx.Utilities.ungzip=b=>({getDataAsString:()=>zlib.gunzipSync(Buffer.from(b.bytes.map(x=>x&255))).toString('utf8')});
const nb=ctx.Utilities.newBlob;ctx.Utilities.newBlob=(x,ty,name)=>typeof x==='string'?{bytes:Array.from(Buffer.from(x,'utf8')),str:x}:nb(x,ty,name);
ctx.Utilities.computeDigest=(alg,t)=>Array.from(require('crypto').createHash('md5').update(String(t)).digest());ctx.Utilities.DigestAlgorithm={MD5:'MD5'};
const ver0=props.LODDWG_VER;
dwgCsv=['ID,Project,Category,DwgNo,Revision,Title,Date,Remarks,ProjMark,Instruction,Customer,DwgStatus,ProjUse,Show',
 '100,PP1006D,E04-02-01,CD-PP1006D-4S,,Control schematic diagram,9/3/2016 0:00:00,,,False,False,True,True,True',
 '101,PP1006D,E04-02-04,CD-PP1006D-4M1,A,"LCC EXTERNAL CABLE WIRING, SHEET 1",,,,False,False,True,True,True',
 '105,PP1006D,E04-02-01,CD-PP1006D-4S,B,Control schematic diagram,2024-11-12,,,False,False,True,True,True',
 '102,PP1006D01,E04-04,CD-PP1006D-4X1,,"RCC INTERNAL ""CABLE""\nWIRING",,,,False,False,True,True,True',
 '103,PP1006D,E01-03,FD-PP1006D-03-01,C,BCT,,,,False,False,True,True,True',
 '104,PP2000A,E04-01,CD-PP2000A-4T-01,,SPEC,,,,False,False,False,False,False',
 '106,RP0101B,E04-01,CD-RP0101B-4T-01,,SPEC,,,,False,False,True,True,True'].join('\r\n');
props.LODDWG_SRC_URL='https://example.sharepoint.com/:x:/g/personal/x/abc';
const sy=ctx.syncLodDwgNow('t');
T('Dwg sync: only the kept group (E04), Show=False left out, quoted line break kept',sy.ok&&sy.rows===5&&sy.projects===2&&sy.groups.E04===5&&!sy.groups.E01&&/Show=False 1/.test(sy.msg),sy);
T('Dwg sync: one row per project in sheet LodDwg',dwgRows[0][0]==='PROJECT'&&dwgRows.slice(1).map(r=>r[0]).join()==='PP1006D,RP0101B'&&dwgRows[1][1]==='4',dwgRows.map(r=>r.slice(0,3)));
const sm=JSON.parse(dwgRows[1][2]);
T('Dwg summary: count, latest date (by ID), schematic Rev of the newest 4S',sm.g.E04[0]===4&&sm.g.E04[1]==='12/11/2024'&&sm.s[0]==='CD-PP1006D-4S'&&sm.s[1]==='B',sm);
const dl=ctx.lodDwg('t','pp1006d');
T('Dwg list of a project: units folded into the project, sorted by category',dl.rows.length===4&&dl.rows.map(r=>r.cat).join()==='E04-02-01,E04-02-01,E04-02-04,E04-04'&&dl.rows.find(r=>r.dwg==='CD-PP1006D-4X1').title==='RCC INTERNAL "CABLE" WIRING'&&dl.rows.find(r=>r.dwg==='CD-PP1006D-4M1').title==='LCC EXTERNAL CABLE WIRING, SHEET 1',dl.rows);
T('Dwg dates: Access m/d/yyyy kept, yyyy-mm-dd → dd/mm/yyyy',dl.rows[0].date==='9/3/2016'||dl.rows[1].date==='9/3/2016',dl.rows.map(r=>r.date));
const ini=ctx.lodInit('t');
T('lodInit: Dwg summary for the schedule projects only',ini.dwg&&ini.dwg.has&&ini.dwg.sum.PP1006D&&!ini.dwg.sum.RP0101B&&ini.dwg.n===2&&ini.dwg.last.ok,ini.dwg);
const sy2=ctx.syncLodDwgRun_('อัตโนมัติ',false);
T('Dwg auto sync: same file → skipped',sy2.ok&&sy2.unchanged,sy2);
ctx.lodSaveCfg('t',{...base,groups:[{id:'E01',name:'F',on:true},{id:'E04',name:'C',on:true}],main:'E04'});
const sy3=ctx.syncLodDwgRun_('อัตโนมัติ',false);
T('Dwg: another group kept → read again even if the file is the same',sy3.ok&&!sy3.unchanged&&sy3.groups.E01===1&&sy3.rows===6,sy3);
dwgCsv='PK\u0003\u0004xxxx';T('Dwg: .xlsx refused',/\.csv/.test(ctx.syncLodDwgNow('t').msg));
dwgCsv='Name,Value\na,b';T('Dwg: wrong columns → clear message',/Project, Category, DwgNo/.test(ctx.syncLodDwgNow('t').msg));
dwgCsv='ID,Project,Category,DwgNo\n1,PP1,E02-01,X';T('Dwg: no row of the kept groups → message',/ไม่พบแถวของกลุ่ม/.test(ctx.syncLodDwgNow('t').msg));
let e3='';try{ctx.setLodDwgSource('t','http://x',0)}catch(x){e3=x.message}T('Dwg link must be https',/https/.test(e3));
admin=false;e3='';try{ctx.lodDwg('t','PP1006D')}catch(x){e3=x.message}T('Dwg list Admin only',/Admin only/.test(e3));admin=true;
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
