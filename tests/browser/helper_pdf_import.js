// helper: 📄 Import PDF — reads schematic sheets (text positions of the CD-PP1005B 4T-05…09 sample sheets, title block removed)
// through a stand-in pdf.js and checks what lands in the helper; exits 1 on a page error or a wrong result
const OUT=__dirname+'/../out/';
const FX=require(__dirname+'/../mock/kitpdf.json');
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});const ctx=await b.newContext({viewport:{width:1440,height:1000}});
await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/**',r=>r.abort());
await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/**',r=>r.abort());
// stand-in pdf.js: the file holds "FX:<sheet>", each item comes back as pdf.js gives it (transform = font size + position, viewport already applied)
await ctx.addInitScript(fx=>{const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
  window.pdfjsWorker={};window.pdfjsLib={Util:{transform:mul},getDocument:({data})=>{const id=new TextDecoder().decode(data).replace(/^FX:/,'').trim(),P=fx[id]||[];
    return{promise:Promise.resolve({numPages:P.length,destroy(){},getPage:n=>Promise.resolve({getViewport:()=>({width:P[n-1].W,height:P[n-1].H,transform:[1,0,0,1,0,0]}),getTextContent:()=>Promise.resolve({items:P[n-1].items.map(([s,x,y,w,fh])=>({str:s,width:w,transform:[fh,0,0,fh,x,y]}))})})})}}}},FX);
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
const http=require('http'),fs=require('fs');const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(fs.readFileSync(OUT+'order.html'))}).listen(8823);
const bad=[];const ok=(c,m)=>{if(!c)bad.push(m)};
await p.goto('http://localhost:8823/');await p.waitForTimeout(2000);
await p.locator('aside nav button',{hasText:'Order Item'}).first().click();await p.waitForTimeout(1200);
await p.locator('.zq-or-tabs button').first().click();await p.waitForTimeout(300);
await p.locator('.zq-or-type button',{hasText:'Order Project'}).click();await p.waitForTimeout(200);
await p.locator('input[aria-label="Trans. Production No. (โปรเจกต์)"]').fill('PP1005B');
await p.locator('button:has-text("ตัวช่วยหน้าแบบ")').click();await p.waitForTimeout(400);
const K=p.locator('[role=dialog][aria-label="ตัวช่วย Order Project"]');
const file=(id,name)=>({name:name||'CD-PP1005B-4T-'+id+'-Model.pdf',mimeType:'application/pdf',buffer:Buffer.from('FX:'+id)});

// ── LCC: sheets 05 + 06 + annunciator 09, several files at once ──
await K.locator('button:has-text("📄 Import PDF")').click();
const D=p.locator('[role=dialog][aria-label="Import PDF"]');
await D.locator('input[type=file]').setInputFiles([file('05'),file('06'),file('09')]);await p.waitForTimeout(800);
const st=await D.locator('.zq-kit-chk').innerText();console.log(st);
ok(/ตู้ LCC/.test(st),'cabinet LCC found');ok(/Annunciator 35 ช่อง/.test(st),'35 windows');
const titles=await D.locator('section.zq-kit-g h4').allInnerTexts();console.log(titles.join(' | '));
const want=['60x15','50x20','25x10','20x10','300x40 · Aluminum','57x40','Cam switch','Annunciator 35'];want.forEach(w=>ok(titles.some(t=>t.includes(w)),'group '+w));
const T=await D.locator('section.zq-kit-g textarea').evaluateAll(a=>a.map(t=>t.value));
const card=T[titles.findIndex(t=>t.includes('60x15'))]||'',hl=T[titles.findIndex(t=>t.includes('50x20'))]||'',ql=T[titles.findIndex(t=>t.includes('25x10'))]||'';
const cam=T[titles.findIndex(t=>t.includes('Cam'))]||'',ann=T[titles.findIndex(t=>t.includes('Annunciator'))]||'',pb=T[titles.findIndex(t=>t.includes('57x40'))]||'';
ok(card==='AMMETER (X1)\nAMMETER (X2)\nAMMETER (X3)\nVOLTMETER','60x15 = '+JSON.stringify(card));
ok(hl.split('\n').length===12&&hl.includes('TAP CHANGE/IN PROGRESS')&&hl.startsWith('FAN GROUP1 ON\nFAN GROUP1 OFF'),'50x20 = '+JSON.stringify(hl));
ok(ql.includes('MAIN/AC. SUPPLY')&&ql.includes('OVERCURRENT/RELAY SUPPLY')&&ql.includes('FAN MOTOR/STAND-BY'),'25x10 = '+JSON.stringify(ql));
ok(pb==='ACKNOWLEDGE\nLAMP TEST\nHORN/ON OFF','57x40 = '+JSON.stringify(pb));
ok(cam.includes('43FLR | FAN SELECTOR SW. | LOCAL / REMOTE')&&cam.includes('43HL | HEATER SW. | AUTO / OFF / ON | CA10 A210 EG')&&cam.split('\n').length===6,'cam = '+JSON.stringify(cam));
const A=ann.split('\n');ok(A.length===34&&A[0]==='TR. BUCH./TRIP'&&A[6]==='_'&&A[20]==='AVR/U<,U>,I>'&&A[33]==='AC. CONTROL/FAILURE','ann = '+JSON.stringify(A));
await D.locator('button:has-text("ใส่ลงตัวช่วย")').click();await p.waitForTimeout(800);
ok(!(await D.count()),'import dialog closed');
const kitT=await K.locator('section.zq-kit-g h4').allInnerTexts();console.log(kitT.join(' | '));
ok(kitT.length===8,'8 groups in the helper');
ok(await K.locator('input[placeholder="LCC"]').inputValue()==='LCC','cabinet LCC');
ok(/นำเข้าจาก PDF แล้ว/.test(await K.locator('.zq-kit-h').innerText()),'message');
await p.waitForTimeout(600);
const pages=await K.locator('.zq-kit-r canvas').count();ok(pages>=8,'drawing pages '+pages);
await K.locator('.zq-kit-r canvas').first().screenshot({path:OUT+'kpdf_p1.png'});

// ── RCC sheet 07 added on top: "add" mode merges by size; two cabinets → warning ──
await K.locator('button:has-text("📄 Import PDF")').click();
await D.locator('input[type=file]').setInputFiles([file('07'),file('08')]);await p.waitForTimeout(800);
const t2=await D.locator('section.zq-kit-g h4').allInnerTexts();console.log(t2.join(' | '));
ok(t2.some(t=>t.includes('200x40')),'company name 200x40');ok(t2.some(t=>t.includes('300x40'))&&!t2.some(t=>t.includes('300x40 · Aluminum')),'RCC nameplate plastic');
const T2=await D.locator('section.zq-kit-g textarea').evaluateAll(a=>a.map(t=>t.value));
const c2=T2[t2.findIndex(t=>t.includes('60x15'))]||'',h2=T2[t2.findIndex(t=>t.includes('50x20'))]||'';
ok(c2==='AMMETER (X1)\nAMMETER (X2)\nAMMETER (X3)\nVOLTMETER\nANNUNCIATOR\nTAP POSITION\nOPERATION COUNTER\nOLTC OFF SWITCH\nVOLTAGE REGULATOR','07 60x15 = '+JSON.stringify(c2));
ok(h2.split('\n').length===21&&h2.includes('FAN LOCAL/CONTROL')&&h2.includes('DC. SUPPLY/FAILURE')&&h2.includes('FAN & OLTC/SCPS. CONTROL')&&!h2.includes('ALARM & TRIP'),'07 50x20 = '+JSON.stringify(h2));
ok(T2.some(t=>t==='บริษัท ไดเฮ็น อิเล็คทริค จำกัด'),'company text');
ok(!(await D.locator('.zq-kit-help',{hasText:'หลายตู้'}).count()),'one cabinet only (RCC)');
await D.locator('input[type=file]').setInputFiles([file('05')]);await p.waitForTimeout(600);
ok(await D.locator('.zq-kit-help',{hasText:'หลายตู้'}).count()===1,'mixed cabinets warning');
await D.locator('button[aria-label="เอาไฟล์ออก"]').last().click();await p.waitForTimeout(200);
ok(!(await D.locator('.zq-kit-help',{hasText:'หลายตู้'}).count()),'warning gone after removing the file');

// ── a scanned sheet (no text) is reported ──
await D.locator('input[type=file]').setInputFiles([file('xx','scan.pdf')]);await p.waitForTimeout(500);
ok(/ไม่พบข้อความ/.test(await D.locator('.zq-kit-chk').innerText()),'scan reported');
await D.locator('button[aria-label="ปิด"]').click();

console.log(bad.length?'FAILED:\n  '+bad.join('\n  '):'all checks passed');
console.log('errors:',errs);srv.close();await b.close();process.exit(errs.length||bad.length?1:0)})();
