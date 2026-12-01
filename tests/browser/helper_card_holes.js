// helper: screw holes on a card (2 / 4 holes, Ø, edge distances, {nohole}) + "//" = a real "/" inside one text line
// checks the drawing, the DXF and the order row; exits 1 on a page error or a wrong result
const OUT=__dirname+'/../out/';
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});const ctx=await b.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/**',r=>r.abort());
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
const http=require('http'),fs=require('fs');const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(fs.readFileSync(OUT+'order.html'))}).listen(8825);
const bad=[];const ok=(c,m)=>{if(!c)bad.push(m)};
await p.goto('http://localhost:8825/');await p.waitForTimeout(2000);
await p.locator('aside nav button',{hasText:'Order Item'}).first().click();await p.waitForTimeout(1200);
await p.locator('.zq-or-tabs button').first().click();await p.waitForTimeout(300);
await p.locator('.zq-or-type button',{hasText:'Order Project'}).click();await p.waitForTimeout(200);
await p.locator('input[aria-label="Trans. Production No. (โปรเจกต์)"]').fill('PP1005B');
await p.locator('button:has-text("ตัวช่วยหน้าแบบ")').click();await p.waitForTimeout(400);
const K=p.locator('[role=dialog][aria-label="ตัวช่วย Order Project"]');const G=i=>K.locator('section.zq-kit-g').nth(i);
// 1) 60x15 stainless, 2 holes Ø5, 5 mm from the sides, 7 mm from the top
await G(0).locator('select:has(option[value=stainless])').selectOption('stainless');
await G(0).locator('label[title^="รูยึด Screw"] select').selectOption('2');
await G(0).locator('label[title^="ระยะจากขอบบน"] input').fill('7');
await G(0).locator('textarea').first().fill(['43LTR/LTC SELECT SW.','184CS/LTC CONTROL SW.','43CA/FAN CONTROL SW.','83C/FAN SELECT SW.','86ACO/86A CUT-OFF SW.','86A/LOCK OUT RELAY','43HL/HEATER SW.','CONIL/AC 230V, 10 A {nohole}'].join('\n'));
// 2) 50x20 stainless, no holes, "//" keeps AC400/230V on one line
await K.locator('button:has-text("＋ Card holder")').click();
await G(1).locator('.zq-kit-sz button',{hasText:/^50x20$/}).click();await G(1).locator('select:has(option[value=stainless])').selectOption('stainless');
await G(1).locator('textarea').first().fill('MAIN AC SUPPLY/AC400//230V, 3Ø, 60Hz.');
// 3) 57x40 push-button plate, stainless, 2 holes Ø4 in the top corners (5 mm / 5 mm)
await K.locator('button:has-text("＋ Card holder")').click();
await G(2).locator('.zq-kit-sz button',{hasText:/^57x40$/}).click();await G(2).locator('select:has(option[value=stainless])').selectOption('stainless');
await G(2).locator('label[title^="รูยึด Screw"] select').selectOption('2');
ok(await G(2).locator('label[title^="รูยึด Screw"] select option').count()===2,'button: only "none" and 2 holes');
ok(await G(2).locator('label',{hasText:/^Ø/}).locator('input').inputValue()==='4','button: Ø4 by default');
await G(2).locator('textarea').first().fill('FAN GROUP 1/ON\nFAN GROUP 1/OFF\nFAN GROUP 2/ON\nFAN GROUP 2/OFF');
await p.waitForTimeout(800);
const cv=K.locator('.zq-kit-r canvas');await cv.nth(2).screenshot({path:OUT+'holes_btn.png'});await cv.nth(0).screenshot({path:OUT+'holes_p1.png'});await cv.nth(1).screenshot({path:OUT+'holes_p2.png'});
// the text checker sees one card with two lines, not three
const [dl]=await Promise.all([p.waitForEvent('download'),K.locator('button:has-text("📐 DXF")').click()]);
const path=OUT+'holes.dxf';await dl.saveAs(path);const t=fs.readFileSync(path,'utf8');
const cnt=k=>t.split('\r\n0\r\n'+k+'\r\n').length-1;
ok(cnt('CIRCLE')===26,'7 cards × 2 holes (CONIL {nohole}) + 4 buttons × (Ø30 + 2 holes), got '+cnt('CIRCLE'));
ok(cnt('POLYLINE')===13,'13 outlines, got '+cnt('POLYLINE'));
ok(t.includes('\r\n2-%%c5\r\n')&&t.includes('\r\n7mm.\r\n')&&(t.match(/\r\n5\r\n/g)||[]).length>=2,'hole dimensions 2-Ø5 / 7 / 5');
ok(t.includes('\r\nLTC SELECT SW.\r\n')&&t.includes('\r\nCONIL\r\n'),'texts');
ok(t.includes('\r\nMAIN AC SUPPLY\r\n')&&t.includes('\r\nAC400/230V, 3%%c, 60Hz.\r\n'),'AC400/230V on one line');
// order rows
await K.locator('button:has-text("ใส่ลงใบสั่ง")').click();await p.waitForTimeout(500);
const rows=await p.locator('.zq-or-items tbody tr.it').evaluateAll(T=>T.map(t=>[...t.querySelectorAll('input,textarea')].slice(0,7).map(i=>i.value).join(' | ')));console.log(rows.join('\n'));
ok(rows.some(r=>/^3694 \| CARD HOLDER \(LCC\) \| STAINLESS \| 60x15 mm\. 2-Ø5\(P\.\d\/\d\) \| 8 \|/.test(r)),'stainless row with 2-Ø5');
ok(rows.some(r=>/^3694 \| CARD HOLDER \(LCC\) \| STAINLESS \| 57x40 mm\. 2-Ø4\(P\.\d\/\d\) \| 4 \|/.test(r)),'button row with 2-Ø4');
ok(rows.some(r=>/^3694 \| CARD HOLDER \(LCC\) \| STAINLESS \| 50x20 mm\.\(P\.\d\/\d\) \| 1 \|/.test(r)),'plastic row without holes');
console.log(bad.length?'FAILED:\n  '+bad.join('\n  '):'all checks passed');
console.log('errors:',errs);srv.close();await b.close();process.exit(errs.length||bad.length?1:0)})();
