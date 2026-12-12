// Device Catalog: Content Control library (import, add / edit, PDF per type), BOM matching, export folder (ZIP / PDF made in the browser)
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
ctx.apiOnly_=()=>{};ctx.requireAdmin_=()=>{if(!admin)throw new Error('Admin only');};ctx.audit_=r=>aud.push(r[0]);ctx.errLog_=()=>{};ctx.withLock_=f=>f();
ctx.schedProp_=(k,v)=>{if(v===undefined)return props[k]||'';props[k]=v};ctx.nowStr_=()=>'12/12/2026 09:00:00';
// sheets
const book={};
const mkSheet=()=>{const R=[];const S={rows:R,getLastRow:()=>R.length,appendRow:r=>R.push(r.map(String)),deleteRow:i=>R.splice(i-1,1),
  getRange:(r,c,nr,nc)=>{nr=nr||1;nc=nc||1;const G={setNumberFormat:()=>G,setValues:v=>{v.forEach((row,i)=>{while(R.length<r+i)R.push([]);row.forEach((x,k)=>R[r+i-1][c+k-1]=String(x))});return G},
    getDisplayValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,k)=>{const v=(R[r+i-1]||[])[c+k-1];return v==null?'':v}))};return G}};return S};
ctx.sheet_=(n,h)=>{if(!book[n]){book[n]=mkSheet();if(h)book[n].appendRow(h)}return book[n]};
ctx.ss_=()=>({getSheetByName:n=>book[n]||null});
// a Google Sheet to import from (like the user's ContentControl sheet: Description · TYPE · MANUF · COUNTRY · LinkFiles)
const SRC=[['Description','TYPE','MANUF','COUNTRY','LinkFiles'],['Auxiliary relay','MY4N-GS','OMRON','JAPAN','https://x'],['Magnetic contactor','SC','FUJI ELECTRIC','JAPAN',''],
  ['Magnetic contactor','SW03','FUJI ELECTRIC','JAPAN',''],['Cam switch','CA10 ','KRAUS & NAIMER','AUSTRALIA',''],['Annunciator','ESPAN02','ESP','THAILAND','-'],['Annunciator','ESPAN02','ESP','THAILAND','-'],
  ['Motor circuit breaker','PKZM0','EATON','SERBIA/ROMANIA',''],['Motor circuit breaker','PKZM','EATON','SERBIA/ROMANIA',''],['Outlet','IEC','PANASONIC','-',''],['รีเลย์','X1','Y','TH',''],['','','','','']];
let openErr=false;
ctx.SpreadsheetApp={openById:id=>{if(openErr)throw new Error('no access');if(id!=='1tadSRCxxxxxxxxxxxxxxxxxxxxx')throw new Error('bad id');return{getSheets:()=>[{getSheetId:()=>0,getDataRange:()=>({getDisplayValues:()=>SRC})}]}}};
// Drive
const files={},folders={};let nid=0;
const mkFolder=(name,parent)=>{const id='FOLDER'+(++nid)+'xxxxxxxx',f={id,name,parent,t:0,getId:()=>id,isTrashed:()=>!!f.t,setTrashed:v=>{f.t=v},getUrl:()=>'https://drive/'+id,getName:()=>name,getDateCreated:()=>new Date(f.made||Date.now()),
  getParents:()=>{const L=parent?[folders[parent]]:[];let i=0;return{hasNext:()=>i<L.length,next:()=>L[i++]}},
  getFolders:()=>{const L=Object.values(folders).filter(x=>x.parent===id&&!x.t);let i=0;return{hasNext:()=>i<L.length,next:()=>L[i++]}},
  getFiles:()=>{const L=Object.values(files).filter(x=>x.parent===id&&!x.trashed).map(x=>ctx.DriveApp.getFileById(x.id));let i=0;return{hasNext:()=>i<L.length,next:()=>L[i++]}},
  createFolder:n=>mkFolder(n,id),getFilesByName:n=>{const L=Object.values(files).filter(x=>x.parent===id&&x.name===n&&!x.trashed).map(x=>ctx.DriveApp.getFileById(x.id));let i=0;return{hasNext:()=>i<L.length,next:()=>L[i++]}},
  getFoldersByName:n=>{const L=Object.values(folders).filter(x=>x.parent===id&&x.name===n);let i=0;return{hasNext:()=>i<L.length,next:()=>L[i++]}},
  createFile:b=>{const fid='FILE'+(++nid)+'abcdefghij';files[fid]={id:fid,name:b.name,bytes:b.bytes,parent:id,trashed:false,zip:b.zip};return{getId:()=>fid,getUrl:()=>'https://drive/file/'+fid}}};folders[id]=f;return f};
const TOP=mkFolder('Helpdesk',null);ctx.CONFIG.DRIVE_FOLDER_ID=TOP.id;
ctx.Drive={Files:{remove:id=>{if(files[id])files[id].gone=files[id].trashed=true;else if(folders[id]){folders[id].gone=folders[id].t=true;Object.values(files).filter(x=>x.parent===id).forEach(x=>x.gone=x.trashed=true)}else throw new Error('404')}}};
ctx.DriveApp={getStorageUsed:()=>5*1024**3,getStorageLimit:()=>15*1024**3,getFolderById:id=>{if(!folders[id])throw new Error('no folder');return folders[id]},getFileById:id=>{const f=files[id];if(!f)throw new Error('no file');return{getId:()=>id,getName:()=>f.name,isTrashed:()=>f.trashed,setTrashed:v=>{f.trashed=v},getSize:()=>f.bytes.length,
  getBlob:()=>({getBytes:()=>f.bytes,setName:n=>({name:n,bytes:f.bytes})}),makeCopy:(n,dir)=>{const c=dir.createFile({name:n,bytes:f.bytes});return c}}}};
ctx.Utilities={base64Decode:s=>Array.from(Buffer.from(s,'base64')).map(x=>x>127?x-256:x),base64Encode:a=>Buffer.from(a.map(x=>x&255)).toString('base64'),newBlob:(bytes,ty,name)=>({bytes,name,setName(n){this.name=n;return this}}),
  formatDate:()=>'20261212_0900',zip:(bl,name)=>({name,bytes:[1,2,3],zip:bl.map(b=>b.name)})};
const PDF=n=>Buffer.from('%PDF-1.7 '+(n||'x')).toString('base64');
const err=f=>{try{f();return ''}catch(e){return e.message}};

// ── import ──
T('bad link refused',/ลิงก์/.test(err(()=>ctx.catImport('t',{url:'https://example.com/x'}))));
openErr=true;T('sheet not shared → says to share it or paste the table',/แชร์|วาง/.test(err(()=>ctx.catImport('t',{url:'https://docs.google.com/spreadsheets/d/1tadSRCxxxxxxxxxxxxxxxxxxxxx/edit#gid=0'}))));openErr=false;
const im=ctx.catImport('t',{url:'https://docs.google.com/spreadsheets/d/1tadSRCxxxxxxxxxxxxxxxxxxxxx/edit?gid=0#gid=0'});
T('import: 8 types added, duplicate row counted, Thai row reported, empty row ignored',im.added===8&&im.dup===1&&im.bad.join()==='X1'&&im.rows.length===8,im);
const L=im.rows;
T('import: header + columns of the Content Control sheet',book.ContentControl.rows[0].join()===ctx.CAT_HEAD.join()&&ctx.CAT_HEAD.indexOf('ALIAS')>0&&ctx.CAT_HEAD.indexOf('FILE_ID')>0,book.ContentControl.rows[0]);
T('import: ids C0001…, text trimmed, "-" means blank, no file yet',L[0].id==='C0001'&&L[7].id==='C0008'&&L[3].type==='CA10'&&L.find(x=>x.type==='IEC').country===''&&L.every(x=>!x.fileId&&x.active),L);
T('import: link of the source sheet remembered',props.CAT_SRC_URL&&/1tadSRC/.test(props.CAT_SRC_URL));
const im2=ctx.catImport('t',{text:'Description\tTYPE\tMANUF\tCOUNTRY\nAuxiliary relay\tMY4N-GS\tOMRON\tJAPAN\nPilot lamp\tNPL22\tNOVA\tTHAILAND'});
T('import again from pasted rows: existing kept, only the new one added',im2.added===1&&im2.skipped===1&&im2.rows.length===9,im2);
T('table without a TYPE column refused',/TYPE/.test(err(()=>ctx.catImport('t',{text:'a\tb\n1\t2'}))));

// ── add / edit / delete ──
const id=n=>ctx.catRows_().find(x=>x.type===n).id;
let R=ctx.catSave('t',{desc:'Terminal block',type:'UK5N',manuf:'PHOENIX CONTACT',country:'GERMANY'});
T('add: new id C0010',R.find(x=>x.type==='UK5N').id==='C0010');
T('add: same type + maker refused',/อยู่แล้ว/.test(err(()=>ctx.catSave('t',{desc:'x',type:'uk-5n',manuf:'Phoenix Contact'}))));
T('add: Thai / no type refused',/ภาษาอังกฤษ/.test(err(()=>ctx.catSave('t',{desc:'ขั้วต่อ',type:'A1'})))&&/Type/.test(err(()=>ctx.catSave('t',{desc:'x',type:''}))));
R=ctx.catSave('t',{id:id('SC'),desc:'Magnetic contactor',type:'SC',manuf:'FUJI ELECTRIC',country:'JAPAN',alias:'SC03, SW, SW-03'});
T('edit: alias kept, same id',R.find(x=>x.type==='SC').alias==='SC03, SW, SW-03'&&R.length===10,R.find(x=>x.type==='SC'));
R=ctx.catDelete('t',id('IEC'));T('delete',R.length===9&&!R.some(x=>x.type==='IEC'));

// ── PDF per type ──
T('upload: not a PDF refused',/ไม่ใช่ไฟล์ PDF/.test(err(()=>ctx.catUpload('t',{id:id('SC'),name:'a.pdf',b64:Buffer.from('hello').toString('base64')}))));
R=ctx.catUpload('t',{id:id('SC'),name:'Fuji SC and SW.pdf',b64:PDF('sc'),same:[id('SW03')]});
const sc=R.find(x=>x.type==='SC'),sw=R.find(x=>x.type==='SW03'),lib=Object.values(folders).find(f=>f.name==='Library');
T('upload: kept in DeviceCatalog/Library, file on the row (+ the type that shares it)',lib&&folders[lib.parent].name==='DeviceCatalog'&&files[sc.fileId].parent===lib.id&&sc.fileName==='Fuji SC and SW.pdf'&&sc.kb>=1&&sw.fileId===sc.fileId,{sc,sw});
const old=sc.fileId;R=ctx.catUpload('t',{id:id('SC'),name:'new.pdf',b64:PDF('sc2')});
T('replace: old file kept while another type still uses it',!files[old].trashed&&R.find(x=>x.type==='SW03').fileId===old);
R=ctx.catUpload('t',{id:id('SW03'),name:'sw.pdf',b64:PDF('sw')});T('replace: old file trashed when nothing uses it',files[old].trashed);
R=ctx.catSave('t',{id:id('PKZM'),desc:'Motor circuit breaker',type:'PKZM',manuf:'EATON',country:'SERBIA/ROMANIA',fileFrom:id('SC')});
T('"same file as" another type',R.find(x=>x.type==='PKZM').fileId===R.find(x=>x.type==='SC').fileId);
R=ctx.catSave('t',{id:id('PKZM'),desc:'Motor circuit breaker',type:'PKZM',manuf:'EATON',country:'SERBIA/ROMANIA',dropFile:true});T('remove the file from a type',!R.find(x=>x.type==='PKZM').fileId);
R=ctx.catUpload('t',{id:id('MY4N-GS'),name:'my4n.pdf',b64:PDF('my')});
const f1=ctx.catFile('t',id('MY4N-GS')&&R.find(x=>x.type==='MY4N-GS').fileId);
T('file comes back as base64',Buffer.from(f1.b64,'base64').toString()==='%PDF-1.7 my');
files.FILEoutsidexxxxx={id:'FILEoutsidexxxxx',name:'secret.pdf',bytes:[1],parent:TOP.id};
T('a file that is not in Content Control refused',/Content Control/.test(err(()=>ctx.catFile('t','FILEoutsidexxxxx'))));

// ── BOM matching ──
const rows=ctx.catRows_(),M=(t,m)=>{const x=ctx.catMatch_(rows,t,m);return x?ctx.catRows_().find(r=>r.id===x.id).type+':'+x.how:''};
T('match: same type (spaces / case / dash ignored)',M('my4n gs','OMRON')==='MY4N-GS:exact'&&M('ca10','')==='CA10:exact');
T('match: alias',M('SW-03','FUJI')==='SW03:exact'&&M('SW','FUJI ELECTRIC')==='SC:alias');
T('match: longest library type the BOM type starts with (PKZM0-1.6 → PKZM0)',M('PKZM0-1.6','EATON')==='PKZM0:prefix');
T('match: nothing → blank',M('ZZZ9','X')==='');
ctx.catSave('t',{desc:'Other contactor',type:'SC',manuf:'ACME',country:'US'});
T('match: the maker breaks a tie',M('SC','ACME')==='SC:exact'&&ctx.catRows_().find(r=>r.id===ctx.catMatch_(ctx.catRows_(),'SC','ACME').id).manuf==='ACME'&&ctx.catRows_().find(r=>r.id===ctx.catMatch_(ctx.catRows_(),'SC','FUJI ELECTRIC').id).manuf==='FUJI ELECTRIC');
ctx.catSave('t',{desc:'Miniature circuit breaker',type:'PLS6',manuf:'EATON',country:'FRANCE'});
// real case: the BOM row has no TYPE, the type is only in the Item stock name ("…BREAKERPLS6-C40/4 … EATON", words glued)
ctx.bomItems_=()=>({PP1002B:[{code:'A1',qty:2,type:'MY4N-GS',maker:'OMRON',material:'Aux relay'},{code:'A2',qty:3,type:'MY4N-GS',maker:'OMRON'},{code:'B1',qty:1,type:'PKZM0-1.6',maker:'EATON'},
  {code:'42046001',qty:10,type:'',maker:''},{code:'42046002',qty:4,type:'',maker:''},{code:'E1',qty:1,type:'',maker:''},{code:'D1',qty:1,type:'XYZ',maker:'NONE'},{code:'D1',qty:2,type:'XYZ',maker:'NONE'}]});
ctx.bomStockRows_=()=>['42046001\tMINIATURE CIRCUIT BREAKERPLS6-C40/4 AC.400-415 V,4P,40A. EATON','42046002\tMINIATURE CIRCUIT BREAKERPLS6-C6/2-DC DC500V EATON','E1\tDISCONNECT SWITCH 3P','A1\tAUXILIARY RELAY MY4N-GS 24VDC OMRON'];
const B=ctx.catBom('t','PP1002B');
T('BOM: one line per library device (BOM order), quantities + CODEs added',B.items.map(x=>x.type).join()==='MY4N-GS,PKZM0-1.6,PLS6'&&B.items[0].qty===5&&B.items[0].codes.join()==='A1,A2'&&B.items[2].qty===14&&B.items[2].codes.join()==='42046001,42046002',B.items);
T('BOM: matched library row + how (exact / prefix / text in the Item stock name)',B.items[0].match===id('MY4N-GS')&&B.items[0].how==='exact'&&B.items[1].how==='prefix'&&B.items[2].match===id('PLS6')&&B.items[2].how==='text'&&B.items[2].makerOk,B.items);
T('BOM: item name read from Item stock',B.items[0].material==='AUXILIARY RELAY MY4N-GS 24VDC OMRON'&&B.stock===4&&B.lines===8,B);
T('BOM: unmatched lines listed per CODE (short keys like "SC" never matched inside words)',B.miss.map(x=>x.codes[0]+':'+x.qty).join()==='E1:1,D1:3'&&B.miss.every(x=>!x.match),B.miss);
// CODE Project: devices ordered for this job only (Item stock CODE with PP1002C, not in the BOM) are checked too
const stock0=ctx.bomStockRows_;
ctx.bomStockRows_=()=>stock0().concat(['1234PP1002C00101\tAUXILIARY RELAY MY4N-GS 220VAC OMRON\tx\t2','1234PP1002C00101\tAUXILIARY RELAY MY4N-GS 220VAC OMRON\tx\t1','1234PP1002C00102\tSPECIAL HMI PANEL ACME\tx\t1','5678PP1003C00101\tOTHER JOB PLS6 EATON\tx\t5']);
const BP=ctx.catBom('t','PP1002B'),my=BP.items.find(x=>x.match===id('MY4N-GS'));
T('CODE Project: own CODEs from Item stock added (same prefix as the By Project form), matched by item name',BP.proj===2&&BP.pre==='PP1002C'&&my.codes.join()==='A1,A2,1234PP1002C00101'&&my.qty===8&&my.src.join()==='bom,proj'&&BP.miss.some(x=>x.codes[0]==='1234PP1002C00102'&&x.src[0]==='proj')&&!JSON.stringify(BP).includes('PP1003C'),BP);
ctx.bomItems_=(o=>()=>Object.assign({PP1050A:[]},o()))(ctx.bomItems_);
ctx.bomStockRows_=()=>['9999PP1050C00001\tMINIATURE CIRCUIT BREAKER PLS6-C10 EATON\tx\t4'];
const BQ=ctx.catBom('t','PP1050A');
T('CODE Project only (empty BOM) still builds',BQ.items.length===1&&BQ.items[0].match===id('PLS6')&&BQ.items[0].qty===4&&BQ.lines===0&&BQ.proj===1,BQ);
// CODE Project lines have no Type / maker: the model after "Type:" in the item name is used as the Type (real case: "Transmitter Type: PT95 DC.110V")
ctx.bomStockRows_=()=>['9999PP1050C00002\tCam Switch Plate (43RS) Type: CA10 A222 EG Details P.3/3\tx\t1','9999PP1050C00003\tBREAKER Type: PLS6-C16 DC.110V\tx\t2','9999PP1050C00004\tVoltmeter Type: E244-02A Scale 0-15 kV.\tx\t1','9999PP1050C00005\tPANEL Type: Standard grey\tx\t1'];
const BT=ctx.catBom('t','PP1050A'),bt=c=>BT.items.find(x=>x.codes.includes(c))||{};
T('CODE Project: "Type: CA10 A222" → exact CA10, "Type: PLS6-C16" → PLS6 without the maker in the name',bt('9999PP1050C00002').match===id('CA10')&&bt('9999PP1050C00002').how==='exact'&&bt('9999PP1050C00003').match===id('PLS6')&&bt('9999PP1050C00003').how==='prefix',BT);
T('CODE Project: unmatched line shows the Type read from the name (➕ add prefills it), "Type: Standard" is not a model',BT.miss.find(x=>x.codes[0]==='9999PP1050C00004').type==='E244-02A'&&BT.miss.find(x=>x.codes[0]==='9999PP1050C00005').type==='',BT.miss);
T('catTypeIn_',ctx.catTypeIn_('Transmitter Type: PT95 DC.110V, I/P=100')==='PT95'&&ctx.catTypeIn_('RELAY TYPE MY4N-GS.')==='MY4N-GS'&&ctx.catTypeIn_('PROTOTYPE 12')===''&&ctx.catTypeIn_('')==='');
ctx.bomStockRows_=stock0;
T('match: text needs the maker unless the type is long',!ctx.catMatch_(ctx.catRows_(),'','','BREAKER PLS6-C40 SIEMENS')&&ctx.catMatch_(ctx.catRows_(),'','','RELAY MY4NGS 24V').how==='text');
T('BOM: unknown project refused',/ไม่พบ/.test(err(()=>ctx.catBom('t','PP9999Z'))));

// ── export ──
const order=[id('MY4N-GS'),id('SC'),id('PKZM0'),id('SW03')];
R=ctx.catSave('t',{id:id('PKZM0'),desc:'Motor circuit breaker',type:'PKZM0',manuf:'EATON',country:'SERBIA/ROMANIA',fileFrom:id('SC')});
// folder: copies first (each copy's link comes back), then the browser sends 00 Content.pdf with clickable rows
const ex=ctx.catExport('t',{project:'PP1002B',mode:'folder',rows:order});
const dir=Object.values(folders).find(f=>/^Catalog PP1002B 20261212_0900$/.test(f.name)),inDir=()=>Object.values(files).filter(f=>f.parent===(dir&&dir.id)&&!f.trashed).map(f=>f.name).sort();
T('folder: DeviceCatalog/Export/Catalog PP1002B <time>',dir&&folders[dir.parent].name==='Export'&&ex.url===dir.getUrl()&&ex.folderId===dir.id,ex);
T('folder: "NN Description_Type_Maker.pdf", a shared PDF copied once',inDir().join('|')==='01 Auxiliary relay_MY4N-GS_OMRON.pdf|02 Magnetic contactor_SC_FUJI ELECTRIC.pdf|04 Magnetic contactor_SW03_FUJI ELECTRIC.pdf'&&ex.count===3,inDir());
T('folder: link of each copy per library row (shared PDF → same link), missing listed',/^https:\/\/drive\/file\//.test(ex.files[id('MY4N-GS')].url)&&ex.files[id('PKZM0')].url===ex.files[id('SC')].url&&ex.files[id('SC')].name==='02 Magnetic contactor_SC_FUJI ELECTRIC.pdf'&&!ex.missing.length,ex.files);
let ec=ctx.catExportContent('t',{folder:ex.folderId,content:PDF('content')});ctx.catExportContent('t',{folder:ex.folderId,content:PDF('content2')});
T('Content page added to the folder (sent again → replaced)',ec.ok&&inDir().join('|').indexOf('00 Content.pdf|01 ')===0&&inDir().filter(n=>n==='00 Content.pdf').length===1,inDir());
T('Content page: only into a Catalog folder, valid PDF size',/ไม่ใช่ Catalog/.test(err(()=>ctx.catExportContent('t',{folder:TOP.id,content:PDF('c')})))&&/Content/.test(err(()=>ctx.catExportContent('t',{folder:ex.folderId,content:''}))));
T('export logged (sheet CatalogLog) + audit',book.CatalogLog.rows.length===2&&book.CatalogLog.rows[1][2]==='PP1002B'&&book.CatalogLog.rows[1][3]==='folder'&&ex.log.length===1&&aud.some(a=>a[1]==='สร้าง Catalog (โฟลเดอร์)'));
R=ctx.catSave('t',{desc:'Pilot lamp',type:'APW',manuf:'IDEC',country:'JAPAN'});
const nDir=Object.keys(folders).length,ex2=ctx.catExport('t',{project:'PP1002B',mode:'zip',rows:[id('MY4N-GS'),id('APW')]});
T('ZIP (made in the browser, any size) only logged — nothing in Drive',ex2.ok&&Object.keys(folders).length===nDir&&book.CatalogLog.rows.slice(-1)[0][3]==='zip'&&aud.some(a=>a[1]==='สร้าง Catalog (ZIP)'&&/1 ไฟล์/.test(a[3])),ex2);
const oldEx=ctx.catExport('t',{project:'PP1002B',mode:'folder',rows:order,content:PDF('c')});
T('an old page sending the Content with the folder still works',oldEx.count===3&&Object.values(files).some(f=>f.parent===oldEx.folderId&&f.name==='00 Content.pdf'));
const big=ctx.catRows_().find(r=>r.type==='MY4N-GS');
const ex3=ctx.catExport('t',{project:'PP1002B',mode:'pdf',rows:[big.id]});T('PDF (made in the browser) only logged',ex3.ok&&book.CatalogLog.rows.slice(-1)[0][3]==='pdf');
ctx.catExport('t',{project:'PP1002B',mode:'pdf',rows:[id('SC')],map:[{id:id('SC'),codes:['D1']},{id:id('MY4N-GS'),codes:['E1']}]});
let B2=ctx.catBom('t','PP1002B');
T('learn: CODEs chosen at export saved (CODES column) → next BOM matches by CODE',book.ContentControl.rows[0][15]==='CODES'&&ctx.catRows_().find(r=>r.id===id('SC')).codes==='D1'&&B2.miss.length===0&&B2.items.find(x=>x.match===id('SC')).how==='code'&&B2.items[0].codes.join()==='A1,A2,E1',B2);
ctx.catExport('t',{project:'PP1002B',mode:'pdf',rows:[id('APW')],map:[{id:id('APW'),codes:['D1']}]});
T('learn: a CODE moves to the device picked last',ctx.catRows_().find(r=>r.id===id('SC')).codes===''&&ctx.catRows_().find(r=>r.id===id('APW')).codes==='D1');
// CODEs typed in the edit form
const scR=()=>ctx.catRows_().find(r=>r.id===id('SC')),myR=()=>ctx.catRows_().find(r=>r.id===id('MY4N-GS'));
const fo=(r,o)=>Object.assign({id:r.id,desc:r.desc,type:r.type,manuf:r.manuf,country:r.country,alias:r.alias},o);
T('form CODEs: before, MY4N-GS holds E1',myR().codes.split(',').includes('E1'));
ctx.catSave('t',fo(scR(),{codes:'46410001, d1 ,46410001\nE1'}));
T('form CODEs: saved (upper case, no repeats), a CODE taken from the other device + audited',scR().codes==='46410001,D1,E1'&&!myR().codes.split(',').includes('E1')&&ctx.catRows_().find(r=>r.id===id('APW')).codes===''&&aud.some(a=>/ย้าย CODE .*E1 \(จาก MY4N-GS\)/.test(a[3]||'')),[scR().codes,myR().codes]);
T('form CODEs: bad CODE refused',/CODE ไม่ถูกต้อง/.test(err(()=>ctx.catSave('t',fo(scR(),{codes:'46410001, ก1'})))));
ctx.catSave('t',fo(scR(),{remark:'x'}));T('form CODEs: a save without the field keeps them',scR().codes==='46410001,D1,E1');
T('form CODEs: BOM line with that CODE matches at once',ctx.catMatch_(ctx.catRows_(),'','','','46410001').id===id('SC')&&ctx.catPub_(scR()).codes==='46410001,D1,E1'&&ctx.catPub_(scR()).nCodes===3);
ctx.catSave('t',fo(ctx.catRows_().find(r=>r.id===id('PKZM0')),{alias:'46419999'}));
T('a CODE typed in the alias box matches too',ctx.catMatch_(ctx.catRows_(),'','','','46419999').id===id('PKZM0')&&ctx.catMatch_(ctx.catRows_(),'','','','46419999').how==='code');
T('export: unknown id refused',/ไม่พบรายการ/.test(err(()=>ctx.catExport('t',{project:'PP1002B',mode:'folder',rows:['C9999'],content:PDF('c')}))));
ctx.bomProjects_=()=>[{project:'PP1002B',title:'Gulf',rev:'1',items:5,status:'active'}];
const I=ctx.catInit('t');T('catInit: rows, BOM projects, folder link, log',I.rows.length===ctx.catRows_().length&&I.projects[0].project==='PP1002B'&&/drive/.test(I.folder)&&I.log.length===book.CatalogLog.rows.length-1,I.projects);
// ── Drive space ──
T('only the 2 folder exports are in Drive',Object.values(folders).filter(f=>f.parent&&folders[f.parent].name==='Export'&&!f.t).length===2);
R=ctx.catUpload('t',{id:id('APW'),name:'apw.pdf',b64:PDF('apw')});const apwF=ctx.catRows_().find(r=>r.id===id('APW')).fileId;ctx.catDelete('t',id('APW'));
let S=ctx.catStore('t');
T('store: export folders (newest first) with file counts, library + unused PDF, Drive quota',S.exports.length===2&&S.exports.every(x=>/^Catalog PP1002B/.test(x.name)&&x.files>=2&&x.url)&&S.lib.files===4&&S.lib.unused.length===1&&S.lib.unused[0].id===apwF&&S.quota.limit===15*1024**3,S);
const exId=S.exports[0].id;
S=ctx.catPurge('t',{exports:[exId,TOP.id]});
T('purge: export folder to the Drive trash, a folder outside DeviceCatalog/Export refused',folders[exId].t&&!folders[exId].gone&&!TOP.t&&S.done.n===1&&S.done.bad.join()==='Helpdesk'&&S.exports.length===1,S.done);
S=ctx.catPurge('t',{unused:true,hard:true});
T('purge: unused library PDF deleted for good, PDFs in use kept',files[apwF].gone&&S.done.n===1&&S.lib.unused.length===0&&S.lib.files===3&&!files[ctx.catRows_().find(r=>r.type==='SC').fileId].trashed,S.done);
{const L=S.log,d=L.filter(x=>/^delete/.test(x.mode)),ex=L.filter(x=>x.mode==='folder');
T('purge logged: one row per folder (project, files, trash or permanent) + unused PDFs, newest first',d.length===2&&d[0].mode==='delete!'&&d[0].project==='PDF ในคลังที่ไม่ใช้'&&d[0].files===1&&d[1].mode==='delete'&&d[1].project==='PP1002B'&&d[1].files>=2&&L[0]===d[0],L.slice(0,4));
T('purge logged: the export row of the removed folder shows it is gone (no link), the other keeps its link',ex.filter(x=>x.del).length===1&&ex.find(x=>x.del).url===''&&!ex.find(x=>x.del).delHard&&ex.filter(x=>!x.del&&x.url).length===1,ex);}
T('purge audited',aud.filter(a=>a[1]==='ลบไฟล์ Catalog ใน Drive').length===2);
admin=false;T('Admin only',/Admin only/.test(err(()=>ctx.catInit('t')))&&/Admin only/.test(err(()=>ctx.catExport('t',{}))));admin=true;
T('page may call the catalog functions',['catInit','catSave','catDelete','catImport','catUpload','catFile','catBom','catExport','catStore','catPurge','catExportContent'].every(f=>ctx.API_FNS[f]===1));
console.log(ok+' passed, '+bad+' failed');
