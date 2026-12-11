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
admin=true;ctx.lodLog('t',{project:'PP1006D01-04',files:3,pages:12});
T('export is audited',aud.length===3);
T('page may call lodInit / lodSaveCfg / lodLog',['lodInit','lodSaveCfg','lodLog'].every(f=>ctx.API_FNS[f]===1),ctx.API_FNS&&Object.keys(ctx.API_FNS).length);
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
