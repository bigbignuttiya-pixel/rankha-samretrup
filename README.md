# ร้านค้าสำเร็จรูป — ระบบจัดการร้าน & POS (Cloud + App + AI)

เว็บแอปเดียว ครบทั้งหน้าร้าน หลังบ้าน ออนไลน์ และ Cloud สำหรับร้านอาหาร คาเฟ่ ชาบู ปิ้งย่าง และเดลิเวอรี

## หน้าเว็บ
- `/` — หน้าลูกค้า: เมนู ตะกร้า รับที่ร้าน/เดลิเวอรี, `/?t=5` สั่งที่โต๊ะ 5, จองคิว, ติดตามออเดอร์, QR พร้อมเพย์ยอดล็อกตรงบิล + แนบสลิป, สะสมแต้ม, รีวิว, แชท AI
- `/admin.html` — หลังร้าน (แตะชื่อร้าน 5 ครั้ง): POS, ออเดอร์ (realtime), จอครัว, คิว, รายงาน, เมนู & สูตร, สต็อก + OCR, สมาชิก & รีวิว, พนักงาน + สแกนหน้าลงเวลา, Audit Log, ตั้งค่า & LINE OA

## Backend (Supabase `cmambuzzqwcxuxrlmovt`)
- ตาราง + RLS ตามสิทธิ์ (owner / manager / cashier / kitchen)
- RPC: `place_order`, `pos_checkout`, `track_order`, `attach_slip`, `book_queue`, `queue_status`, `add_review`, `apply_purchase`, `adjust_stock`, `sales_report`, `set_secrets`
- Triggers: ตัดสต็อกตามสูตร, คืนสต็อก/แต้มเมื่อยกเลิก, สะสมแต้มเมื่อชำระ, Audit Log, แจ้ง LINE
- Edge Functions: `line-notify` (แจ้งยอดขาย LINE OA + webhook + สรุปรายวันด้วย pg_cron), `ai` (แชท, OCR ใบเสร็จ, ตรวจสลิป SlipOK), `staff-admin`

## Deploy
Static site — Vercel ไม่ต้องตั้ง build command (Framework: Other, Output: `.`)
