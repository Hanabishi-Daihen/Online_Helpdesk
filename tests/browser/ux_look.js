// ux: order bar hints, picture ↔ text link in the helper, dark mode, status colour legend — prints what it sees; exits 1 when the page throws an error
const OUT=__dirname+'/../out/';
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});const p=await b.newPage({viewport:{width:1440,height:1000}});const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
const http=require('http'),fs=require('fs');const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(fs.readFileSync(OUT+'order.html'))}).listen(8830);
await p.goto('http://localhost:8830/');await p.waitForTimeout(2000);
await p.locator('aside nav button',{hasText:'Order Item'}).first().click();await p.waitForTimeout(1200);
await p.locator('.zq-or-tabs button').first().click();await p.waitForTimeout(300);
await p.locator('.zq-or-type button',{hasText:'Order Project'}).click();await p.waitForTimeout(300);
console.log('missing chip:',await p.locator('.zq-or-miss').innerText().catch(()=>'-'),'| draft:',await p.locator('.zq-or-draft').innerText().catch(()=>'-'));
await p.locator('.zq-or-miss').click();await p.waitForTimeout(500);
console.log('after click: marked fields',await p.locator('.zq-or-paper .bad').count(),'| focused',await p.evaluate(()=>document.activeElement&&(document.activeElement.getAttribute('aria-label')||document.activeElement.placeholder||document.activeElement.tagName)));
await p.locator('input[aria-label="Trans. Production No. (โปรเจกต์)"]').fill('PP1004B');
await p.locator('button:has-text("ตัวช่วยหน้าแบบ")').click();await p.waitForTimeout(500);
const K=p.locator('[role=dialog][aria-label="ตัวช่วย Order Project"]'),ta=K.locator('section.zq-kit-g').first().locator('textarea').first();
await ta.fill('AMMETER (X1)\nAMMETER (X2)\nVOLTMETER ×2');await p.waitForTimeout(400);
const cv=K.locator('.zq-kit-r canvas').first(),bb=await cv.boundingBox();
// click the 2nd label in the picture (60x15 card: 2nd row sits 22 mm below the 1st, which starts at y = 52 mm)
await p.mouse.click(bb.x+bb.width*105/210,bb.y+bb.height*81.5/297);await p.waitForTimeout(400);
console.log('picture → text: selected',JSON.stringify(await ta.evaluate(t=>t.value.slice(t.selectionStart,t.selectionEnd))));
const px=async(xmm,ymm)=>cv.evaluate((c,[x,y])=>{const d=c.getContext('2d').getImageData(Math.round(x*3),Math.round(y*3),1,1).data;return[d[0],d[1],d[2]].join(',')},[xmm,ymm]);
console.log('highlight on 2nd label (not white):',await px(80,78),'| 1st label (white):',await px(80,56));
// caret on line 3 → both VOLTMETER labels light up
await ta.evaluate(t=>{const a=t.value.indexOf('VOLT');t.focus();t.setSelectionRange(a,a);t.dispatchEvent(new Event('select',{bubbles:true}))});await ta.press('End');await p.waitForTimeout(400);
console.log('text → picture: 3rd label',await px(80,100),'| 4th label',await px(80,122),'| 2nd back to white',await px(80,78));
await K.screenshot({path:OUT+'ux_helper_link.png'});
await K.locator('button[aria-label="ปิด"]').click();
// one small round button bottom-right: its menu holds feedback, dark mode and the colour legend; the page leaves room under it
const bad=[];const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+JSON.stringify(x)));c||bad.push(n)};
const look=p.locator('.zq-look-b'),menu=async t=>{await look.click();await p.waitForTimeout(200);await p.locator('.zq-look-m [role=menuitem]',{hasText:t}).click();await p.waitForTimeout(300)};
ck('one floating button only (no separate dark / legend / feedback buttons)',await look.count()===1&&await p.locator('.zq-fb-btn').count()===0&&await p.locator('.zq-look button').count()===1,await p.locator('.zq-look button').count());
await look.click();await p.waitForTimeout(200);
ck('menu: feedback · dark mode · colour legend',(await p.locator('.zq-look-m [role=menuitem]').allInnerTexts()).map(x=>x.replace(/\s+/g,' ').trim()).join('|')==='💬 ส่งข้อเสนอแนะ / แจ้งปัญหาการใช้งาน|🌙 เปลี่ยนเป็นโหมดมืด (ถนอมสายตา)|🎨 ความหมายของสีสถานะ'&&await look.getAttribute('aria-expanded')==='true',await p.locator('.zq-look-m').innerText().catch(()=>''));
await p.keyboard.press('Escape');await p.waitForTimeout(200);
ck('Escape closes the menu',await p.locator('.zq-look-m').count()===0);
await menu('ส่งข้อเสนอแนะ');
ck('feedback opens from the menu',await p.locator('[role=dialog][aria-label="ส่งข้อเสนอแนะ"]').count()===1);
await p.locator('[role=dialog][aria-label="ส่งข้อเสนอแนะ"] button[aria-label="ปิด"]').click();await p.waitForTimeout(200);
await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await p.waitForTimeout(300);
const gap=await p.evaluate(()=>{const m=document.querySelector('main'),b=document.querySelector('.zq-look-b').getBoundingClientRect();let last=0;m.querySelectorAll('*').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.height&&!e.closest('.zq-look')&&getComputedStyle(e).position!=='fixed')last=Math.max(last,r.bottom)});return{last:Math.round(last),btn:Math.round(b.top)}});
ck('scrolled to the end: the page content ends above the button',gap.last<=gap.btn,gap);
// status colour legend + dark mode
await menu('ความหมายของสีสถานะ');
console.log('legend rows',await p.locator('.zq-lg-r').count());await p.locator('.zq-lg').screenshot({path:OUT+'ux_legend.png'});await p.locator('.zq-lg button:has-text("ปิด")').click();
await menu('โหมดมืด');
ck('dark mode from the menu',await p.evaluate(()=>document.documentElement.classList.contains('zq-dark')));
console.log('dark class',await p.evaluate(()=>document.documentElement.classList.contains('zq-dark')),'| saved',await p.evaluate(()=>localStorage.getItem('zqDark')));
await p.screenshot({path:OUT+'ux_dark_order.png'});
await p.locator('aside nav button',{hasText:'Project 360'}).first().click().catch(()=>{});await p.waitForTimeout(1500);await p.screenshot({path:OUT+'ux_dark_projects.png'});
await p.reload();await p.waitForTimeout(1500);console.log('dark after reload',await p.evaluate(()=>document.documentElement.classList.contains('zq-dark')));
await menu('โหมดสว่าง');ck('light again from the menu',!(await p.evaluate(()=>document.documentElement.classList.contains('zq-dark'))));console.log('light again',!(await p.evaluate(()=>document.documentElement.classList.contains('zq-dark'))));
console.log('errors:',errs);srv.close();await b.close();process.exit(errs.length||bad.length?1:0)})();
