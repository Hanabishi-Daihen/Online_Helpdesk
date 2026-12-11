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
T('default distribution: schematic 1/1/0/1/2, others 0/1/1/1/2',r.cfg.dist.map(x=>x.n+':'+x.s+x.o).join()==='cDS2:10,cMF:11,cMF25:01,cMF253:11,cQC:22',r.cfg.dist);
T('default signers blank (sign by hand), fixed Drawing of',!r.cfg.sign.approved&&!r.cfg.sign.checked&&!r.cfg.sign.designed&&r.cfg.drawingOf==='CONTROL (C)',r.cfg);
const base={dist:[{n:'cDS2',s:1,o:0},{n:'cQC',s:2,o:2}],sign:{approved:'A.Admin',checked:'',designed:'C.Admin'},sch:{title:'CONTROL SCHEMATIC DIAGRAM',suf:'4S'},wir:{title:'WIRING DIAGRAM',suf:'4M'}};
const c=ctx.lodSaveCfg('t',base);
T('save: columns + signers kept',c.dist.length===2&&c.sign.approved==='A.Admin'&&c.sign.designed==='C.Admin'&&aud.length===1,c);
T('saved settings come back from lodInit',ctx.lodInit('t').cfg.dist.length===2);
const err=o=>{try{ctx.lodSaveCfg('t',o);return ''}catch(e){return e.message}};
T('signer must be an active Admin',/Admin/.test(err({...base,sign:{approved:'B.Admin'}})));
T('Thai text refused',/ภาษาอังกฤษ/.test(err({...base,sch:{title:'แบบไฟฟ้า',suf:'4S'}})));
T('duplicate column refused',/ซ้ำ/.test(err({...base,dist:[{n:'cMF',s:1,o:1},{n:'CMF',s:1,o:1}]})));
T('0 or >8 columns refused',/1–8/.test(err({...base,dist:[]}))&&/1–8/.test(err({...base,dist:Array.from({length:9},(_,i)=>({n:'c'+i,s:1,o:1}))})));
T('copies 0–20 only',/0–20/.test(err({...base,dist:[{n:'cMF',s:21,o:1}]}))&&/0–20/.test(err({...base,dist:[{n:'cMF',s:1.5,o:1}]})));
T('empty title → default',ctx.lodSaveCfg('t',{...base,wir:{title:'',suf:''}}).wir.title==='WIRING DIAGRAM');
admin=false;
T('not Admin → refused',/Admin only/.test(err(base))&&(()=>{try{ctx.lodInit('t');return false}catch(e){return true}})());
admin=true;
T('page may call the List of Drawing functions',['lodInit','lodSaveCfg','lodSave','lodHist','lodUpload','lodFile'].every(f=>ctx.API_FNS[f]===1),ctx.API_FNS&&Object.keys(ctx.API_FNS).length);

// ── history (sheet ListOfDrawing) + files kept in Drive ──
const rowsS=[];const SH={getLastRow:()=>rowsS.length,appendRow:r=>rowsS.push(r.map(String)),getRange:(r,c,nr,nc)=>{const R={setNumberFormat:()=>R,setValues:v=>{v.forEach((row,i)=>{while(rowsS.length<r+i)rowsS.push([]);row.forEach((x,k)=>rowsS[r+i-1][c+k-1]=String(x))});return R},getDisplayValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,k)=>{const v=(rowsS[r+i-1]||[])[c+k-1];return v==null?'':v}))};return R}};
ctx.sheet_=(n,h)=>{if(n!=='ListOfDrawing')throw new Error('sheet '+n);return SH};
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
const s1=ctx.lodSave('t',{base:'PP1006D',v:V,rows:RW,files:FL,pages:6});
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
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
