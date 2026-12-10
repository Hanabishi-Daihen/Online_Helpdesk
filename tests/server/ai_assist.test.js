// ผู้ช่วย AI (AiAssist.gs): key only in Script Properties, Admin only (selected users later), Gemini tool loop, case JSON, limits, errors
const vm=require('vm'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const signed=b=>Array.from(b).map(x=>x>127?x-256:x),buf=a=>Buffer.from(a.map(x=>x&255));
const mkSheet=name=>{const rows=[];const sh={rows,getName:()=>name,getLastRow:()=>rows.length,getMaxRows:()=>Math.max(1000,rows.length),insertRowsAfter(){},setFrozenRows(){},
 getRange(r,c,nr,nc){nr=nr||1;nc=nc||1;const R={setValues(v){v.forEach((row,i)=>{while(rows.length<r+i)rows.push([]);row.forEach((x,j)=>rows[r+i-1][c+j-1]=x)});return R},setNumberFormat:()=>R,setFontWeight:()=>R,
  getValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>{const v=(rows[r+i-1]||[])[c+j-1];return v==null?'':v})),getDisplayValues:()=>R.getValues().map(x=>x.map(String))};return R}};return sh};
const book={};const SS={getSheetByName:n=>book[n]||null,insertSheet:n=>book[n]=mkSheet(n)};
const props={},cache={};let calls=[],replies=[];
const res=(code,o)=>({getResponseCode:()=>code,getContentText:()=>typeof o==='string'?o:JSON.stringify(o)});
const ctx={console:{log(){},warn(){}},JSON,Math,Date,String,Number,Array,Object,Error,RegExp,isFinite,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]},getProperties:()=>({...props})})},
 Utilities:{formatDate:(d,z,f)=>f==='yyyyMMdd'?'20261210':f==='dd/MM/yyyy'?'10/12/2026':'10/12/2026 09:00:00',DigestAlgorithm:{MD5:'md5'},computeDigest:(a,s)=>signed(crypto.createHash(a).update(s).digest()),base64EncodeWebSafe:a=>buf(a).toString('base64url'),getUuid:()=>crypto.randomUUID()},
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
T('tool result slimmed: list cut, _ / email keys dropped',fr.name==='search_stock'&&out.indexOf('_raw')<0&&out.indexOf('a@b')<0&&out.indexOf('อีก 35 รายการ')>=0,out&&out.substring(0,200));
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
