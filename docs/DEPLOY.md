# Deploy ผ่าน GitHub (ไม่ต้อง Copy โค้ดไป Apps Script)

GitHub Actions workflow `deploy` (`.github/workflows/deploy.yml`) ทำงานตามลำดับนี้:

1. รันชุดทดสอบทั้งหมด ถ้ามีข้อใดไม่ผ่าน จะไม่ Deploy
2. `clasp push`: ส่งไฟล์ทุกไฟล์ที่ Apps Script ใช้ขึ้นไปแทนของเดิม ได้แก่ ไฟล์ `.gs` ทั้งหมด, `index.html`, `ui_*.html`, `OrderApprovalPage.html` และ `appsscript.json`
3. `clasp deploy`: สร้าง **New version** ให้ Web app เดิม ลิงก์ของ Web app ไม่เปลี่ยน

## ตั้งค่าครั้งเดียว

1. **เปิด Apps Script API** ที่ https://script.google.com/home/usersettings แล้วตั้ง Google Apps Script API เป็น **On** โดยใช้บัญชีที่เป็นเจ้าของสคริปต์
2. **ขอสิทธิ์ clasp บน PC** (ทำครั้งเดียว):
   - ติดตั้ง Node.js LTS จาก https://nodejs.org
   - เปิด Command Prompt แล้วพิมพ์:
     ```
     npm install -g @google/clasp@2.4.2
     clasp login
     ```
   - เบราว์เซอร์จะเปิดขึ้นมา ให้ล็อกอินด้วยบัญชีที่เป็นเจ้าของสคริปต์ แล้วกด Allow
   - จะได้ไฟล์ `C:\Users\<ชื่อผู้ใช้>\.clasprc.json`
3. **ใส่ Secret ใน GitHub** ที่ repo → Settings → Secrets and variables → Actions → **New repository secret**:

   | ชื่อ | ค่า |
   |---|---|
   | `CLASPRC_JSON` | ข้อความทั้งหมดในไฟล์ `.clasprc.json` |
   | `SCRIPT_ID` | Apps Script → ⚙ Project Settings → Script ID |
   | `DEPLOYMENT_ID` | Apps Script → Deploy → Manage deployments → Deployment ID ของ Web app (ขึ้นต้นด้วย `AKfy…`) |

4. **ตรวจก่อนรันครั้งแรก**:
   - ใน Apps Script ไม่มีไฟล์ที่ต้องใช้แต่ไม่อยู่ใน repo เพราะ `clasp push` จะลบไฟล์ใน Apps Script ที่ไม่อยู่ใน repo
   - การตั้งค่า Web app ตรงกับ `appsscript.json` คือ Execute as **Me** และ Who has access **Anyone** ถ้าใช้ค่าอื่นอยู่ ต้องแก้ `appsscript.json` ให้ตรงก่อน

## Deploy

- **กดเอง**: GitHub → **Actions** → **deploy** → **Run workflow** → เลือก branch → ใส่หมายเหตุ (ไม่บังคับ) → Run ใช้เวลาประมาณ 10 นาที (ทดสอบก่อน แล้วจึง Deploy)
- **อัตโนมัติ (ไม่บังคับ)**: Settings → Secrets and variables → Actions → แท็บ **Variables** → New repository variable ชื่อ `AUTO_DEPLOY` ค่า `true`
  - ทุกครั้งที่มีโค้ดใหม่ push เข้า branch หลัก ระบบจะทดสอบแล้ว Deploy ให้เอง
  - ปิดได้ด้วยการลบตัวแปรนี้ หรือเปลี่ยนค่าเป็น `false`

ดูผลได้ที่ Actions → รายการ run ล่าสุด (✓ เขียว = Deploy แล้ว) และที่ Apps Script → Deploy → Manage deployments ซึ่งจะมี version ใหม่พร้อมหมายเหตุและรหัส commit

**ย้อนกลับ**: Apps Script → Deploy → Manage deployments → ✏️ → Version: เลือก version ก่อนหน้า → Deploy

## ความปลอดภัย

- `CLASPRC_JSON` คือสิทธิ์เข้าถึงบัญชี Google เจ้าของสคริปต์ (Drive / Apps Script) ให้เก็บใน Secret เท่านั้น ห้ามวางในแชท อีเมล หรือไฟล์ใน repo
- ถ้าสงสัยว่ารั่ว ให้ยกเลิกสิทธิ์ที่ https://myaccount.google.com/permissions (รายการ "clasp") แล้วทำขั้น 2–3 ใหม่
- **repo นี้เป็น Public** ทุกคนอ่านโค้ดได้ แม้ Secret จะไม่ถูกเปิดเผย แต่ควรเปลี่ยนเป็น Private: Settings → General → Danger Zone → Change visibility
