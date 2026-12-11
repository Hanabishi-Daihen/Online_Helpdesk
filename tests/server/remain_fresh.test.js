// Stock ช่วยใช้: a CODE ordered recently (latest RQN within freshYears) is not "ไม่เคลื่อนไหว" / "โปรเจกต์ปิด" yet
const vm=require('vm'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'../..');
const src=fs.readdirSync(ROOT).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')).join('\n');
const props={};
const ctx={console:{log(){},warn(){}},JSON,Math,Date,String,Number,Array,Object,Error,RegExp,isFinite,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]}})},
 CacheService:{getScriptCache:()=>({get:()=>null,put(){},remove(){}})}};
ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);
let ok=0,bad=0;const T=(n,c,x)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)))};
const Y=new Date().getFullYear()%100,dmy=y=>'13/09/'+(2000+y);
props.RS_CFG=JSON.stringify({days:730,rqnYears:5,by:'DS13'});
ctx.schedProp_=(k,v)=>{if(v===undefined)return props[k]||'';props[k]=v};
ctx.bomBooked_=()=>({});ctx.bomPreState_=()=>({PP1046A:{active:0,closed:['PP1046A01']}});ctx.stockInfo_=()=>({});
const it=(key,rqnY,lastUsed,why,pj)=>({key,code:key,qty:1,cost:10,value:10,rqn:'RQN'+String(rqnY).padStart(2,'0')+'-00001',rqnAge:(2000+Y)-(2000+rqnY),lastUsed,why:why||[],pj});
const snap={items:[
  it('48371002',Y,dmy(Y-2-1),['still']),                 // still 3 years, but ordered this year → hidden
  it('4321PP1046C00101',Y,'',[],'PP1046A'),             // closed project, ordered this year → hidden
  it('1680PP0615C00702',Y-8,dmy(Y-6),['still','rqn']),  // old RQN + still → shown
  it('43400001',Y-3,dmy(Y-3),['still']),                // still, RQN 3 years → shown
  it('4321PP1046C00999',Y-3,'',[],'PP1046A')]};         // closed project, old RQN → shown (proj)
T('default freshYears = 1',ctx.rsCfg_().freshYears===1,ctx.rsCfg_());
let v=ctx.rsView_(snap,true),keys=v.items.map(x=>x.key);
T('ordered this year + still → not listed',keys.indexOf('48371002')<0,keys);
T('ordered this year + closed project → not listed',keys.indexOf('4321PP1046C00101')<0,keys);
T('old RQN + still → listed',keys.indexOf('1680PP0615C00702')>=0&&keys.indexOf('43400001')>=0,keys);
T('closed project with an old RQN → listed as proj',(v.items.find(x=>x.key==='4321PP1046C00999')||{}).why.indexOf('proj')>=0,v.items);
props.RS_CFG=JSON.stringify({days:730,rqnYears:5,freshYears:0,by:'DS13'});
keys=ctx.rsView_(snap,true).items.map(x=>x.key);
T('freshYears 0 → rule off (both listed again)',keys.indexOf('48371002')>=0&&keys.indexOf('4321PP1046C00101')>=0,keys);
props.RS_CFG=JSON.stringify({days:730,rqnYears:5,freshYears:4,by:'DS13'});
keys=ctx.rsView_(snap,true).items.map(x=>x.key);
T('freshYears 4 → RQN 3 years ago also counts as recent',keys.indexOf('43400001')<0&&keys.indexOf('1680PP0615C00702')>=0,keys);
T('rsFresh_ needs an RQN',ctx.rsFresh_({rqnAge:null},{freshYears:1})===false);
ctx.apiOnly_=()=>{};ctx.requireAdmin_=()=>{};ctx.audit_=()=>{};ctx.rsSnapBuild_=()=>{};
T('save keeps freshYears',ctx.saveRemainCfg('t',{days:730,rqnYears:5,freshYears:2,by:'DS13'}).freshYears===2&&ctx.rsCfg_().freshYears===2);
let e='';try{ctx.saveRemainCfg('t',{days:730,rqnYears:5,freshYears:11,by:'DS13'})}catch(x){e=x.message}
T('save refuses freshYears > 10',/0–10/.test(e),e);
T('old setting without freshYears → 1',ctx.saveRemainCfg('t',{days:730,rqnYears:5,by:'DS13'}).freshYears===1);
console.log(ok+' passed, '+bad+' failed');process.exit(bad?1:0);
