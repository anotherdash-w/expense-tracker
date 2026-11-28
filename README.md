# สมุดรายรับรายจ่าย

เว็บบันทึกรายรับรายจ่ายรายเดือน มีเงินตั้งต้น บันทึกจากสลิป อ่านสลิปจากรูปด้วย Claude (อ่านสองรอบเพื่อตรวจตัวเลข) และกราฟแนวโน้มการใช้เงิน

- หน้าเว็บ: `index.html` + `app.js` (ไม่มี build step)
- ข้อมูล: Supabase (ล็อกอินด้วยอีเมล + รหัสผ่าน, แต่ละคนเห็นเฉพาะข้อมูลตัวเองด้วย Row Level Security)
- อ่านสลิป: `api/read-slip.js` (Vercel Function) ถือคีย์ Anthropic ไว้ฝั่งเซิร์ฟเวอร์

## 1) Supabase
1. สร้างโปรเจกต์ที่ supabase.com
2. SQL Editor → วางเนื้อหา `supabase/schema.sql` แล้ว Run
3. Project Settings → API → คัดลอก **Project URL** และ **anon public key** ไปใส่ใน `config.js`
   (anon key เปิดเผยได้ เพราะข้อมูลถูกคุมด้วย RLS แต่ห้ามเอา `service_role` key มาใส่)
4. Authentication → Sign In / Providers → Email: ถ้าอยากทดสอบเร็ว ปิด "Confirm email" ชั่วคราว

## 2) คีย์ Anthropic
สร้าง API key ที่ console.anthropic.com แล้วตั้งวงเงินใช้จ่าย (spend limit) ไว้ก่อน
การอ่านสลิป 1 ใบ = เรียก API 2 ครั้ง

## 3) GitHub
```bash
cd expense-tracker
git init
git add .
git commit -m "สมุดรายรับรายจ่าย"
git branch -M main
git remote add origin https://github.com/<ชื่อคุณ>/expense-tracker.git
git push -u origin main
```
`config.js` มีแค่ค่าสาธารณะ commit ได้ ส่วนคีย์ลับอยู่ใน Vercel เท่านั้น

## 4) Vercel
1. Add New → Project → เลือก repo นี้
2. Framework Preset: **Other** (ไม่ต้องใส่ Build Command / Output Directory)
3. Settings → Environment Variables:

| ชื่อ | ค่า |
|---|---|
| `ANTHROPIC_API_KEY` | คีย์จากขั้น 2 |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_ANON_KEY` | anon public key |
| `ALLOWED_EMAILS` | อีเมลของคุณ (คั่นด้วย , ได้หลายคน) |

4. Deploy (ตั้งค่า env แล้วต้อง redeploy หนึ่งครั้ง)
5. Supabase → Authentication → URL Configuration: ใส่โดเมน Vercel ใน **Site URL**

## 5) ปิดไม่ให้คนอื่นสมัครมาใช้โควตา
สมัครบัญชีของคุณเองก่อน แล้วไป Supabase → Authentication → Sign In / Providers → ปิด **Allow new users to sign up**
`ALLOWED_EMAILS` ทำให้เฉพาะอีเมลของคุณเรียกฟังก์ชันอ่านสลิปได้อยู่แล้ว สองอย่างนี้ช่วยกันค่าใช้จ่ายรั่ว

## ลองใช้งาน
- เข้าสู่ระบบ → ใส่เงินตั้งต้น → บันทึกรายการ → ดูกราฟ
- แนบรูปสลิป → ดูผล "ตรงกัน / ตรวจอีกครั้ง" → ตรวจกับรูป → บันทึก

## หมายเหตุ
- ข้อมูลที่เคยกรอกในเวอร์ชันที่เปิดใน Claude จะไม่ย้ายมาอัตโนมัติ
- รูปสลิปถูกย่อเป็นไม่เกิน 1600px ส่งผ่านฟังก์ชันไปให้ Claude อ่านเท่านั้น ไม่ได้เก็บรูปไว้ที่ไหน
- ผลอ่านสลิปมาจาก AI ควรเทียบกับรูปก่อนบันทึกทุกครั้ง
- ถ้าอยากรันในเครื่อง: ติดตั้ง Vercel CLI แล้วรัน `vercel dev` (ต้องตั้ง env ตามตารางด้านบน)
