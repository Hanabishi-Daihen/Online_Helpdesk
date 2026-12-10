// ผู้ช่วย AI (AiAssist.gs): key only in Script Properties, Admin only (selected users later), Gemini tool loop, case JSON, limits, errors
const vm=require('vm'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const signed=b=>Array.from(b).map(x=>x>127?x-256:x),buf=a=>Buffer.from(a.map(x=>x&255));
const mkSheet=name=>{const rows=[];const sh={rows,getName:()=>name,getLastRow:()=>rows.length,getMaxRows:()=>Math.max(1000,rows.length),insertRowsAfter(){},setFrozenRows(){},
 getRange(r,c,nr,nc){nr=nr||1;nc=nc||1;const R={setValues(v){v.forEach((row,i)=>{while(rows.length<r+i)rows.push([]);row.forEach((x,j)=>rows[r+i-1][c+j-1]=x)});return R},setNumberFormat:()=>R,setFontWeight:()=>R,
  getValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>{const v=(rows[r+i-1]||[])[c+j-1];return v==null?'':v})),getDisplayValues:()=>R.getValues().map(x=>x.map(String)),
  setValue(v){return R.setValues([[v]])},getValue:()=>R.getValues()[0][0],getDisplayValue:()=>String(R.getValues()[0][0]),setWrap:()=>R};return R}};return sh};
const book={};const SS={getSheetByName:n=>book[n]||null,insertSheet:n=>book[n]=mkSheet(n)};
const props={},cache={};let calls=[],replies=[];
const res=(code,o)=>({getResponseCode:()=>code,getContentText:()=>typeof o==='string'?o:JSON.stringify(o)});
const ctx={console:{log(){},warn(){}},JSON,Math,Date,String,Number,Array,Object,Error,RegExp,isFinite,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]},getProperties:()=>({...props})})},
 Utilities:{formatDate:(d,z,f)=>f==='yyyyMM'?String(d.getFullYear())+String(d.getMonth()+1).padStart(2,'0'):f==='yyyyMMdd'?'20261210':f==='dd/MM/yyyy'?'10/12/2026':'10/12/2026 09:00:00',DigestAlgorithm:{MD5:'md5'},computeDigest:(a,s)=>signed(crypto.createHash(a).update(s).digest()),base64EncodeWebSafe:a=>buf(a).toString('base64url'),getUuid:()=>crypto.randomUUID()},
 UrlFetchApp:{fetch(url,o){calls.push({url,o,body:o.payload?JSON.parse(o.payload):null});const r=replies.shift();if(!r)throw new Error('no reply queued');return typeof r==='function'?r(url,o):r}},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){},tryLock:()=>true})},
 CacheService:{getScriptCache:()=>({get:k=>k in cache?cache[k]:null,put:(k,v)=>{cache[k]=String(v)},remove:k=>{delete cache[k]}})}};
ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);
const audits=[];ctx.audit_=a=>audits.push(a);ctx.__trusted=true;ctx.ss_=()=>SS;ctx.errLog_=e=>{throw e};ctx.nowStr_=()=>'10/12/2026 09:00:00';
const ADMIN={e:'admin:a',n:'A.Admin',a:1},USER={e:'s.somchai@example.co.th',n:'S.Somchai',a:0};
let ME={e:'s.somchai@example.co.th',st:'active',m:{}};ctx.usrFind_=()=>ME;
let ok=0,bad=0;const T=(n,c,x)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)))};
const E=f=>{try{f();return''}catch(e){return e.message}};
const txt=(t,u)=>res(200,{candidates:[{content:{role:'model',parts:[{text:t}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:u||100,candidatesTokenCount:20}});
const fc=(name,args)=>res(200,{candidates:[{content:{role:'model',parts:[{functionCall:{name,args},thoughtSignature:'sig1'}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:50,candidatesTokenCount:5}});
ctx.__user=ADMIN;
// ── key handling ──
T('no key → clear message, nothing fetched',/ยังไม่ได้ใส่ API Key/.test(E(()=>ctx.aiAsk('t','ask',{q:'hi'})))&&calls.length===0);
T('bad key format refused',/รูปแบบ Key/.test(E(()=>ctx.aiSetKey('t','short key!'))));
const KEY='AIzaSyTEST_0123456789abcdefWXYZ';
let g=ctx.aiSetKey('t',KEY);
T('key saved in Script Properties only',props.AI_GEMINI_KEY===KEY&&!book.Config);
T('page sees hasKey + last 4 only, never the key',g.hasKey===true&&g.keyTail==='WXYZ'&&JSON.stringify(g).indexOf(KEY)<0,g);
T('audit names only the last 4',JSON.stringify(audits).indexOf(KEY)<0&&JSON.stringify(audits).indexOf('WXYZ')>=0);
// ── non-admin ──
ctx.__user=USER;
T('user: settings are Admin only',/Admin only/.test(E(()=>ctx.aiGetCfg('t')))&&/Admin only/.test(E(()=>ctx.aiSetKey('t',KEY))));
T('user: not allowed while "selected users" is off',/ยังไม่ได้เปิดให้บัญชีนี้/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'}))));
ctx.__user=ADMIN;ctx.aiSaveCfg('t',{users:true,limit:2});ctx.__user=USER;
T('user: still refused without the ai menu',/ยังไม่ได้เปิดให้บัญชีนี้/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'}))));
ME.m={ai:1};replies=[txt('ok1')];
let r=ctx.aiAsk('t','ask',{q:'x'});
T('user with ai menu + selected users on → allowed, limit counted',r.text==='ok1'&&r.left===1,r);
ME.st='suspended';T('suspended account refused',/ยังไม่ได้เปิดให้บัญชีนี้/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'}))));ME.st='active';
replies=[txt('ok2')];ctx.aiAsk('t','ask',{q:'x'});
T('daily limit reached → refused without a call',/ครบ 2 ครั้ง/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'})))&&replies.length===0);
// ── admin: request shape + tool loop ──
ctx.__user=ADMIN;calls=[];
let seen=null;ctx.searchStock=(tok,q)=>{seen=[tok,q];return{rows:Array.from({length:60},(_,i)=>({code:'4340'+i,qty:i,_raw:'x',email:'a@b'}))}};
replies=[fc('search_stock',{query:'RELAY'}),txt('RELAY เหลือ 5 ชิ้น')];
r=ctx.aiAsk('tokA','ask',{q:'RELAY เหลือเท่าไร',hist:[['ก่อนหน้า','คำตอบเดิม']]});
const b0=calls[0].body,b1=calls[1].body;
T('Gemini URL + key in header (not in URL)',/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-[\w.-]+:generateContent$/.test(calls[0].url)&&calls[0].o.headers['x-goog-api-key']===KEY&&calls[0].url.indexOf(KEY)<0,calls[0].url);
T('system instruction, history, tools sent',b0.systemInstruction.parts[0].text.indexOf('ภาษาไทย')>=0&&b0.contents.length===3&&b0.contents[1].role==='model'&&b0.tools[0].functionDeclarations.some(f=>f.name==='search_stock'));
T('tool runs with the caller token',seen&&seen[0]==='tokA'&&seen[1]==='RELAY');
const fr=b1.contents[b1.contents.length-1].parts[0].functionResponse,mt=b1.contents[b1.contents.length-2];
T('model turn echoed unchanged (thought signature kept)',mt.role==='model'&&mt.parts[0].thoughtSignature==='sig1');
const out=fr&&fr.response.result;
T('tool result: list cut at 40 but the full count travels first, _ / email keys dropped',fr.name==='search_stock'&&out.indexOf('_raw')<0&&out.indexOf('a@b')<0&&out.indexOf('อีก 20 รายการ')>=0&&out.indexOf('"summary_all_rows":{"rows":{"total":60}}')>=0,out&&out.substring(0,200));
T('answer + tools used + usage, admin has no limit',r.text==='RELAY เหลือ 5 ชิ้น'&&r.tools[0]==='search_stock RELAY'&&r.usage.in===150&&r.left===null,r);
const log=book.AiLog.rows;
T('AiLog row: who, kind, tokens, OK',log[0][0]==='TIME'&&log[log.length-1][1]==='Admin A.Admin'&&log[log.length-1][2]==='ask'&&log[log.length-1][8]==='OK');
T('AiLog never holds the key',JSON.stringify(log).indexOf(KEY)<0);
// ── errors ──
replies=[res(400,{error:{code:400,message:'API key not valid. Please pass a valid API key.'}}),res(400,{error:{code:400,message:'API key not valid. Please pass a valid API key.'}})];
T('400 bad key → Thai message',/API Key ไม่ถูกต้อง/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'}))));
T('error logged as ERR',/^ERR/.test(book.AiLog.rows[book.AiLog.rows.length-1][8]));
replies=[res(429,{error:{message:'quota'}})];T('429 → quota message',/โควตา/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'}))));
replies=[res(404,{error:{message:'models/x is not found'}})];T('404 → pick another model',/ไม่พบรุ่น/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'}))));
replies=[res(200,{promptFeedback:{blockReason:'SAFETY'}})];T('blocked prompt → reason shown',/SAFETY/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'}))));
replies=Array.from({length:6},()=>fc('order_track',{}));ctx.getOrderTrack=()=>({rows:[]});
T('tool loop capped',/หลายรอบ/.test(E(()=>ctx.aiAsk('t','ask',{q:'x'})))||calls[calls.length-1].body.tools===undefined);
// ── issue ──
const chat=JSON.stringify([{sender:'S.Somchai',message:'ปริ้นเตอร์ไม่ออก'},{sender:'System',type:'status',message:'เปลี่ยนสถานะ'}]);
const I=(id,desc,st,cat,ct)=>[id,'PP1048B',desc,'S.Somchai','PROD',cat,'','01/12/2026',st,ct||'[]','High','', 'hidden@example.co.th','','','',''];
ctx.getIssueFull=(t,id)=>I(id,'เครื่องพิมพ์ ปริ้นไม่ออก กระดาษติด','New','Printer',chat);
ctx.getIssues=()=>[I('ISS-1','เครื่องพิมพ์ ปริ้นไม่ออก กระดาษติด','New','Printer'),I('ISS-0','เครื่องพิมพ์ปริ้นไม่ออก กระดาษติดถาด','Closed','Printer',JSON.stringify([{sender:'Admin',message:'เปิดฝาดึงกระดาษออก'}])),I('ISS-9','ขอสิทธิ์โฟลเดอร์','Resolved','Access')];
calls=[];replies=[txt(JSON.stringify({summary:'พิมพ์ไม่ออก',cause:'กระดาษติด',steps:['เปิดฝา'],similar:[{id:'ISS-0',why:'เหมือนกัน'},{id:'ISS-777',why:'แต่ง'}],reply:'รบกวนเปิดฝา'}))];
r=ctx.aiAsk('t','issue',{id:'ISS-1'});
const p=calls[0].body.contents[0].parts[0].text;
T('issue: JSON mode, similar closed case + its fix in prompt',calls[0].body.generationConfig.responseMimeType==='application/json'&&p.indexOf('ISS-0')>=0&&p.indexOf('เปิดฝาดึงกระดาษออก')>=0&&p.indexOf('ISS-9')<0,p.substring(0,300));
T('issue: reporter email never sent',p.indexOf('hidden@example.co.th')<0);
T('issue: chat lines from people, System notes left out',p.indexOf('S.Somchai: ปริ้นเตอร์ไม่ออก')>=0&&p.indexOf('เปลี่ยนสถานะ')<0);
T('issue: parsed; made-up case numbers removed',r.data.summary==='พิมพ์ไม่ออก'&&r.data.similar.length===1&&r.data.similar[0].id==='ISS-0'&&r.data.reply==='รบกวนเปิดฝา',r.data);
replies=[txt('ไม่ใช่ JSON')];r=ctx.aiAsk('t','issue',{id:'ISS-1'});
T('issue: non-JSON answer → text kept, data null',r.data===null&&r.text==='ไม่ใช่ JSON');
// ── stock ──
ctx.saData_=()=>({time:'10/12/2026',count:3,items:[{code:'A1',desc:'RELAY',qty:0,min:5,level:'high',isOut:true},{code:'B2',qty:9,min:5,level:'ok'},{code:'C3',qty:3,min:5,level:'low'}]});ctx.swForAlert_=()=>null;
calls=[];replies=[txt('สรุป: A1 หมด')];r=ctx.aiAsk('t','stock',{});
const sp=calls[0].body.contents[0].parts[0].text;
T('stock: alert items only (ok level left out), plain text',sp.indexOf('A1')>=0&&sp.indexOf('C3')>=0&&sp.indexOf('B2')<0&&r.text==='สรุป: A1 หมด'&&!calls[0].body.tools);

// ── production plan + owners (tool) ──
ctx.schedCached_=()=>[
 ['PP1048B01','5','22kV','DS13','EGAT','01/01/2027','','20/01/2027','Assembly','12/12/2026','18/12/2026'],
 ['PP1048B01','5','22kV','DS13','EGAT','01/01/2027','','20/01/2027','Test','05/01/2027','08/01/2027'],
 ['PP2000A01','10','33kV','DS13','PEA','15/12/2026','','15/12/2026','Wiring','01/11/2026','30/11/2026'],
 ['PP3000C01','2','22kV','DS13','MEA','','','','Assembly','','']];
ctx.getProjectOwners=()=>({v:'1',m:{PP1048B:['S.Somchai','cs'],PP2000A:['','new']}});
ctx.getProjects=()=>[{base:'PP1048B01',total:40,ready:30,short:4,late:2}];
let pl=ctx.aiRunTool_('production_plan',{from_days:0,to_days:14},'t');
T('plan: next 14 days = work overlapping the window only, today shown',pl.today==='10/12/2026'&&pl.rows===1&&pl.plan[0].process==='Assembly'&&pl.plan[0].startsInDays===2,pl);
T('plan: owner + BOM readiness attached',pl.plan[0].owner==='S.Somchai'&&pl.plan[0].bom&&pl.plan[0].bom.short===4,pl.plan[0]);
pl=ctx.aiRunTool_('production_plan',{project:'pp1048b'},'t');
T('plan: a project → all its steps, no date window',pl.rows===2&&pl.from==='',pl);
pl=ctx.aiRunTool_('production_plan',{from_days:-30,to_days:0,owner:'รอ'},'t');
T('plan: owner not set → "รอระบุ", past window works',pl.rows===1&&pl.plan[0].project==='PP2000A01'&&pl.plan[0].owner==='รอระบุ',pl);
pl=ctx.aiRunTool_('production_plan',{from_days:0,to_days:10,by_delivery:true},'t');
T('plan: by delivery date',pl.rows===1&&pl.plan[0].project==='PP2000A01',pl);
let ow=ctx.aiRunTool_('project_owner',{owner:'somchai'},'t');
T('owners: by name',ow.total===1&&ow.owners[0].project==='PP1048B',ow);
// docs + codes tools
ctx.docIndex_=()=>({n:2,rows:[['1',0,'PP1048B Drawing Panel Rev3.pdf','','','PP1048B','3','pdf',''],['2',0,'Breaker spec.pdf','RQN123','','','','pdf','']]});ctx.docLookup=()=>({hits:[],r:[],d:[]});
let dc=ctx.aiRunTool_('find_docs',{query:'pp1048b drawing'},'t');
T('docs: all words must match, path not sent',dc.files.length===1&&dc.files[0].rev==='3'&&JSON.stringify(dc).indexOf('\\\\')<0,dc);
ctx.orderItemInfo=c=>({[c[0]]:{total:5,pending:[]}});ctx.checkOrderDup=()=>({'43401027':{orders:[{id:'OR-1'}]}});ctx.csAll_=(w,only)=>({'43401027':{level:'off',reason:'เลิกผลิต'}});
let cc=ctx.aiRunTool_('check_codes',{codes:['43401027']},'t');
T('codes: stock, duplicates, retired status together',cc.info&&cc.duplicates['43401027']&&cc.status['43401027'].level==='off',cc);
// ── jobs ──
calls=[];replies=[txt('• สัปดาห์นี้ PP1048B Assembly')];r=ctx.aiAsk('t','plan',{days:14});
const pp=calls[0].body.contents[0].parts[0].text;
T('job plan: schedule rows + delivery list in the prompt, text answer',pp.indexOf('PP1048B01')>=0&&pp.indexOf('ส่งมอบในช่วงนี้')>=0&&r.text.indexOf('PP1048B')>=0&&!calls[0].body.tools,pp.substring(0,200));
ctx.getProject360=(t,b)=>({base:b,bom:[{short:2}]});calls=[];replies=[txt('เสี่ยง 2 CODE')];r=ctx.aiAsk('t','project',{project:'pp1048b'});
T('job project: Project 360 + its plan',calls[0].body.contents[0].parts[0].text.indexOf('PP1048B')>=0&&r.text==='เสี่ยง 2 CODE');
T('job project: needs a project',/เลขโปรเจกต์/.test(E(()=>ctx.aiAsk('t','project',{}))));
calls=[];replies=[txt(JSON.stringify({category:'ระบบไอที',priority:'Critical',why:'x',missing:['เลขเครื่อง']}))];
r=ctx.aiAsk('t','triage',{title:'คอมเปิดไม่ติด',desc:'คอมพิวเตอร์เปิดไม่ติดตั้งแต่เช้า',cats:['ระบบไอที','อื่นๆ'],pris:['Low','Medium','High']});
T('job triage: JSON, category kept, made-up priority dropped',calls[0].body.generationConfig.responseMimeType==='application/json'&&r.data.category==='ระบบไอที'&&r.data.priority===''&&r.data.missing[0]==='เลขเครื่อง',r.data);
T('job triage: too short refused',/รายละเอียด/.test(E(()=>ctx.aiAsk('t','triage',{desc:'x'}))));
calls=[];replies=[txt(JSON.stringify({verdict:'stop',summary:'มี CODE เลิกใช้',items:[{code:'43401027',level:'stop',msg:'เลิกผลิต'}]}))];
r=ctx.aiAsk('t','order',{items:[{code:'43401027',qty:'10',unit:'PCS'},{code:'',material:''}]});
const op=calls[0].body.contents[0].parts[0].text;
T('job order: empty lines dropped, code checks in the prompt, verdict parsed',op.indexOf('เลิกผลิต')>=0&&op.indexOf('OR-1')>=0&&r.data.verdict==='stop'&&r.input===undefined,r);
T('job order: no items refused',/ยังไม่มีรายการ/.test(E(()=>ctx.aiAsk('t','order',{items:[]}))));
ctx.getStatSummary=()=>({built:'09/12/2026',money:false,use:{months:[1,2]}});calls=[];replies=[txt('• เบิกเพิ่ม')];r=ctx.aiAsk('t','stats',{focus:'การจัดซื้อ'});
T('job stats: summary + focus, no money wording without permission',calls[0].body.contents[0].parts[0].text.indexOf('การจัดซื้อ')>=0&&calls[0].body.contents[0].parts[0].text.indexOf('ราคาสูงผิดปกติ')<0&&r.text==='• เบิกเพิ่ม');
ctx.getStatSummary=()=>({none:true});T('job stats: nothing built yet → clear message',/คำนวณใหม่/.test(E(()=>ctx.aiAsk('t','stats',{}))));
calls=[];replies=[fc('find_docs',{query:'PP1048B drawing'}),txt('PP1048B Drawing Panel Rev3.pdf')];r=ctx.aiAsk('t','docs',{q:'drawing ตู้ PP1048B'});
T('job docs: only the doc-related tools offered, tool result used',calls[0].body.tools[0].functionDeclarations.map(f=>f.name).sort().join()==='find_docs,item_info,project_info,search_stock'&&calls[1].body.contents.some(c=>c.parts.some(p=>p.functionResponse&&p.functionResponse.response.result.indexOf('Rev3')>=0))&&/Rev3/.test(r.text));
T('unknown job / prototype names refused',/ไม่รู้จัก/.test(E(()=>ctx.aiAsk('t','toString',{})))&&/ไม่รู้จัก/.test(E(()=>ctx.aiAsk('t','nope',{}))));
T('ask offers the plan / owner / docs / stats / codes tools',calls.length&&(()=>{replies=[txt('x')];calls=[];ctx.aiAsk('t','ask',{q:'อีก 7 วันผลิตอะไร'});const n=calls[0].body.tools[0].functionDeclarations.map(f=>f.name);return['production_plan','project_owner','find_docs','stats_summary','check_codes'].every(k=>n.indexOf(k)>=0)&&/production_plan/.test(calls[0].body.systemInstruction.parts[0].text)})());

// ── smarter: counts before cutting, new tools, company knowledge, feedback → examples ──
const big={rows:Array.from({length:120},(_,i)=>({code:'C'+i,st:i%3?'ok':'short',by:i%2?'DS13':'DS21',desc:'long text '+i}))};
const js=ctx.aiJson_(big),sum=JSON.parse(js).summary_all_rows.rows;
T('auto summary: full total + counts per short field, long text fields not counted',sum.total===120&&sum.count_by.st.short===40&&sum.count_by.st.ok===80&&sum.count_by.by.DS13===60&&!sum.count_by.desc&&!sum.count_by.code,sum);
ctx.saData_=()=>({time:'t',count:100,items:Array.from({length:100},(_,i)=>({code:'A'+i,level:i<70?'low':'high',isOut:i===99}))});
let sa=ctx.aiRunTool_('stock_alert',{},'t');
T('stock_alert: totals by level over every item',sa.total===100&&sa.byLevel.low===70&&sa.byLevel['หมด']===1&&sa.byLevel.high===29&&sa.items.length===60,sa.byLevel);
pl=ctx.aiRunTool_('production_plan',{from_days:-60,to_days:60},'t');
T('plan: counts by process / owner / week',pl.byProcess.Assembly===1&&pl.byProcess.Test===1&&pl.byOwner['S.Somchai']===2&&pl.byWeekFromToday['เริ่มไปแล้ว']===1,pl);
ctx.bomSnapGet_=()=>({projects:[{project:'PP1048B',title:'X',status:'active',needDate:'20/12/2026',daysLeft:10,count:{short:1,ok:1},total:2,items:[{code:'A1',st:'short',short:3,eta:''},{code:'B2',st:'ok'}]}]});
let bi=ctx.aiRunTool_('bom_items',{project:'pp1048b',status:'short'},'t');
T('bom_items: one project, status filter',bi.length===1&&bi[0].items.length===1&&bi[0].items[0].code==='A1'&&bi[0].count.short===1,bi);
T('bom_items: unknown project → message',/ไม่พบ/.test(ctx.aiRunTool_('bom_items',{project:'PP9999Z'},'t').error));
const ymNow=new Date(),ymS=n=>{const d=new Date(ymNow.getFullYear(),ymNow.getMonth()-n,1);return String(d.getFullYear())+String(d.getMonth()+1).padStart(2,'0')};
ctx.statAgg_=()=>({desc:{'43401027':'RELAY'},list:[['43401027','CW',ymS(1),10,2,999,0],['43401027','PANEL',ymS(2),5,0,999,0],['43401027','CW',ymS(30),100,0,0,0],['99','CW',ymS(1),7,0,0,0]]});
let cu=ctx.aiRunTool_('code_usage',{code:'43401027'},'t');
T('code_usage: 24 months, returns subtracted, by dept, no money',cu.total24m===13&&cu.months.length===2&&cu.byDept.CW===8&&JSON.stringify(cu).indexOf('999')<0,cu);
// knowledge
ctx.__user=ADMIN;
T('knowledge: key / password refused',/ห้ามใส่ API Key/.test(E(()=>ctx.aiSaveKb('t','ใช้ key AIzaSyABCDEFGHIJKLMNOPQRSTUVWX')))&&/ห้ามใส่/.test(E(()=>ctx.aiSaveKb('t','รหัสผ่าน: 1234'))));
g=ctx.aiSaveKb('t','PP = เลขโปรเจกต์\nProcess: Assembly → Wiring → Test');
T('knowledge saved in its sheet, returned to Admin',book.AiKnowledge&&g.kb.indexOf('Wiring')>=0&&g.kbMax===10000);
props.AI_GEMINI_KEY=KEY;calls=[];replies=[txt('ok')];ctx.aiAsk('t','ask',{q:'x'});
const sy=calls[0].body.systemInstruction.parts[0].text;
T('knowledge + counting rule sent with every question',sy.indexOf('ความรู้ของบริษัท')>=0&&sy.indexOf('Assembly → Wiring')>=0&&sy.indexOf('summary_all_rows')>=0);
calls=[];replies=[txt('พร้อมใช้งาน')];ctx.aiTest('t');T('connection test stays bare (no knowledge)',calls[0].body.systemInstruction.parts[0].text.indexOf('ความรู้ของบริษัท')<0);
// feedback
ctx.__user=USER;ME.m={ai:1};
T('feedback: needs AI access (selected users on + menu)',ctx.aiFeedback('t',{kind:'ask',q:'อีก 7 วันผลิตอะไร',a:'PP1 Assembly',good:false,note:'ต้องรวม PP2 Test ด้วย'}).ok===true);
ME.m={};T('feedback: refused without access',/ยังไม่ได้เปิด/.test(E(()=>ctx.aiFeedback('t',{q:'x',a:'y',good:true}))));
ctx.__user=ADMIN;ctx.aiFeedback('t',{kind:'ask',q:'สรุป Stock',a:'คำตอบดี',good:true});ctx.aiFeedback('t',{kind:'ask',q:'ไม่มีแก้',a:'ผิด',good:false});
g=ctx.aiGetCfg('t');
T('Admin sees feedback newest first',g.fb.length===3&&g.fb[0].q==='ไม่มีแก้'&&g.fb[2].good===false&&g.fb[2].note.indexOf('PP2')>=0,g.fb);
T('👎 without a correct answer cannot be an example',/ไม่มี "คำตอบที่ถูก"/.test(E(()=>ctx.aiFbUse('t',g.fb[0].row,true))));
g=ctx.aiFbUse('t',g.fb[2].row,true);g=ctx.aiFbUse('t',g.fb[1].row,true);
T('examples ticked',g.fb.filter(x=>x.use).length===2);
calls=[];replies=[txt('ok')];ctx.aiAsk('t','ask',{q:'y'});
const sy2=calls[0].body.systemInstruction.parts[0].text;
T('examples sent: 👎 teaches its corrected answer, 👍 its answer',sy2.indexOf('ตัวอย่างคำตอบที่ทีมยืนยันแล้ว')>=0&&sy2.indexOf('ต้องรวม PP2 Test ด้วย')>=0&&sy2.indexOf('คำตอบดี')>=0&&sy2.indexOf('PP1 Assembly')<0,sy2.slice(-500));
g=ctx.aiFbUse('t',g.fb.find(x=>x.use).row,false);T('untick',g.fb.filter(x=>x.use).length===1);
T('every answer carries its question (for 👍/👎)',(()=>{replies=[txt('a')];return ctx.aiAsk('t','ask',{q:'คำถาม Q'}).q==='คำถาม Q'})());
T('new functions listed in API_FNS',['aiFeedback','aiFbUse','aiSaveKb'].every(k=>ctx.API_FNS[k]));
// ── settings + models + test ──
g=ctx.aiSaveCfg('t',{model:'models/gemini-x-pro"; drop',limit:99999,maxOut:10});
T('settings clamped and model name cleaned',g.cfg.model==='gemini-x-prodrop'&&g.cfg.limit===1000&&g.cfg.maxOut===512,g.cfg);
T('usage counted from AiLog',g.usage.today>=5&&g.usage.recent.length>0,g.usage);
replies=[res(200,{models:[{name:'models/gemini-2.5-flash',displayName:'Gemini 2.5 Flash',supportedGenerationMethods:['generateContent']},{name:'models/text-embedding-004',supportedGenerationMethods:['embedContent']},{name:'models/gemini-2.5-flash-preview-tts',supportedGenerationMethods:['generateContent']}]})];
const ml=ctx.aiModels('t').models;
T('models: text models only',ml.length===1&&ml[0].id==='gemini-2.5-flash',ml);
replies=[txt('พร้อมใช้งาน')];T('test connection',ctx.aiTest('t').text==='พร้อมใช้งาน');
T('newer AQ.… key format accepted',ctx.aiSetKey('t','AQ.Ab8_TESTONLY-abcdefghijklmnopqrstuvwxyz0123').hasKey===true);
calls=[];replies=[res(400,{error:{message:'API key not valid.'}}),txt('ok-q')];
T('key refused in the header → retried once as ?key=, then works',ctx.aiTest('t').text==='ok-q'&&calls.length===2&&/[?&]key=AQ\.Ab8_TESTONLY/.test(calls[1].url)&&calls[1].o.headers['x-goog-api-key']);
g=ctx.aiSetKey('t','');T('remove key',!props.AI_GEMINI_KEY&&g.hasKey===false);
T('functions are in API_FNS',['aiAsk','aiGetCfg','aiModels','aiSaveCfg','aiSetKey','aiTest'].every(k=>ctx.API_FNS[k]));
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
