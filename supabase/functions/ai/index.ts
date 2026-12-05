// AI chat for customers, receipt OCR for the back office, and PromptPay slip verification
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const MODEL = "claude-haiku-5-5";

async function secrets() {
  const { data } = await db.from("app_secrets").select("*").eq("id", 1).single();
  return data || {};
}

async function claude(key: string, system: string, messages: unknown[], max_tokens = 500) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens, system, messages }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || `AI ${r.status}`);
  return (j.content || []).map((c: any) => c.text || "").join("");
}

async function shopContext() {
  const [{ data: shop }, { data: menu }, { data: cats }, { data: avail }, { data: rv }] = await Promise.all([
    db.from("shop_info").select("*").eq("id", 1).single(),
    db.from("menu_items").select("id,name,description,price,cat,sold_out,recommended").eq("active", true).order("sort"),
    db.from("categories").select("id,name").eq("active", true),
    db.rpc("menu_availability"),
    db.from("reviews").select("rating").eq("visible", true),
  ]);
  const left = new Map((avail || []).map((a: any) => [a.menu_id, a.portions]));
  const cn = new Map((cats || []).map((c: any) => [c.id, c.name]));
  const menuTxt = (menu || []).map((m: any) => {
    const out = m.sold_out || left.get(m.id) === 0;
    return `- ${m.name} ${m.price} บาท [${cn.get(m.cat) || ""}]${m.recommended ? " (แนะนำ)" : ""}${out ? " (หมด)" : ""}${m.description ? " — " + m.description : ""}`;
  }).join("\n");
  const avg = rv?.length ? (rv.reduce((a: number, b: any) => a + b.rating, 0) / rv.length).toFixed(1) : null;
  return { shop, menu: menu || [], menuTxt, avg, n: rv?.length || 0 };
}

function fallbackAnswer(q: string, ctx: any) {
  const s = ctx.shop || {};
  const t = q.toLowerCase();
  if (/เปิด|ปิด|กี่โมง|เวลา/.test(t)) return `ร้านเปิด ${s.hours || "-"} ค่ะ${s.is_open ? " ตอนนี้รับออเดอร์อยู่" : " ตอนนี้ปิดรับออเดอร์ชั่วคราว"}`;
  if (/ส่ง|เดลิ|ค่าส่ง/.test(t)) return `ค่าส่ง ${s.delivery_fee} บาท${s.delivery_min ? ` สั่งขั้นต่ำ ${s.delivery_min} บาท` : ""} ${s.delivery_terms || ""}`;
  if (/แนะนำ|อร่อย|ขายดี/.test(t)) {
    const r = ctx.menu.filter((m: any) => m.recommended).map((m: any) => `${m.name} (${m.price}฿)`);
    return r.length ? `เมนูแนะนำ: ${r.join(", ")}` : "ทุกเมนูอร่อยค่ะ ลองดูในหน้าเมนูได้เลย";
  }
  if (/แต้ม|สะสม|สมาชิก/.test(t)) return `สะสมแต้มอัตโนมัติด้วยเบอร์โทร ทุก ${Math.round(1 / (s.points_per_baht || 0.1))} บาท ได้ 1 แต้ม ใช้แทนเงินได้แต้มละ ${s.point_value} บาท ที่หน้าร้าน`;
  if (/ที่อยู่|อยู่ไหน|แผนที่|ทาง/.test(t)) return s.address ? `ร้านอยู่ที่ ${s.address}` : `สอบถามเส้นทางได้ที่ ${s.phone || "เบอร์ร้าน"}`;
  if (/จอง|คิว/.test(t)) return "จองคิวได้ที่ปุ่ม \"จองคิว\" ด้านบนเลยค่ะ ระบบจะแสดงลำดับคิวให้ดูแบบสด";
  const hit = ctx.menu.filter((m: any) => t.includes(m.name.toLowerCase().split(" ")[0]));
  if (hit.length) return hit.map((m: any) => `${m.name} ราคา ${m.price} บาท${m.sold_out ? " (หมดชั่วคราว)" : ""}`).join("\n");
  return `ขอโทษค่ะ ยังตอบเรื่องนี้ไม่ได้ ติดต่อร้านได้ที่ ${s.phone || ""} ${s.line_url || ""}`.trim();
}

async function chat(body: any) {
  const msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-10)
    .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 600) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return json({ error: "no message" }, 400);
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  const ctx = await shopContext();
  const s = await secrets();
  if (!s.anthropic_key) return json({ reply: fallbackAnswer(msgs[msgs.length - 1].content, ctx), mode: "basic" });
  const sh = ctx.shop || {};
  const system = `คุณคือผู้ช่วยตอบแชทของร้าน "${sh.name}" ตอบภาษาไทย สุภาพ เป็นกันเอง สั้น กระชับ (ไม่เกิน 4 บรรทัด) ลงท้ายด้วย "ค่ะ"
ตอบเฉพาะเรื่องร้าน เมนู ราคา เวลาเปิด การสั่ง การจัดส่ง การจ่ายเงิน แต้มสะสม และการจองคิว ถ้าไม่รู้ให้แนะนำติดต่อร้าน ห้ามแต่งข้อมูลที่ไม่มีด้านล่าง ห้ามสัญญาส่วนลดเอง
ข้อมูลร้าน:
เวลาเปิด: ${sh.hours} | สถานะ: ${sh.is_open ? "เปิดรับออเดอร์" : "ปิดรับออเดอร์ชั่วคราว"}
โทร: ${sh.phone || "-"} | LINE: ${sh.line_url || "-"} | ที่อยู่: ${sh.address || "-"}
ช่องทาง: ทานที่ร้าน (สแกน QR ที่โต๊ะ), รับที่ร้าน, เดลิเวอรี (ค่าส่ง ${sh.delivery_fee} บาท, ขั้นต่ำ ${sh.delivery_min} บาท, ${sh.delivery_terms || ""}), จองคิวผ่านเว็บ
จ่ายเงิน: QR พร้อมเพย์ยอดตรงบิล, เงินสด, เก็บปลายทาง
แต้ม: ทุก ${Math.round(1 / (sh.points_per_baht || 0.1))} บาทได้ 1 แต้ม ใช้แทนเงินแต้มละ ${sh.point_value} บาทที่หน้าร้าน
รีวิว: ${ctx.avg ? `${ctx.avg}/5 จาก ${ctx.n} รีวิว` : "ยังไม่มี"}
เมนู:
${ctx.menuTxt}`;
  try {
    return json({ reply: await claude(s.anthropic_key, system, msgs, 400), mode: "ai" });
  } catch (_e) {
    return json({ reply: fallbackAnswer(msgs[msgs.length - 1].content, ctx), mode: "basic" });
  }
}

async function requireAdmin(req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const uc = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data } = await uc.rpc("is_admin");
  return !!data;
}

async function ocr(req: Request, body: any) {
  if (!(await requireAdmin(req))) return json({ error: "forbidden" }, 403);
  const s = await secrets();
  if (!s.anthropic_key) return json({ error: "ยังไม่ได้ใส่ AI key (ตั้งค่า > คีย์เชื่อมต่อ) — กรอกรายการเองได้" }, 400);
  const { data: ings } = await db.from("ingredients").select("id,name,unit");
  const list = (ings || []).map((i: any) => `${i.id}: ${i.name} (${i.unit})`).join("\n");
  const prompt = `อ่านใบเสร็จ/ใบส่งของในรูปนี้ แล้วตอบเป็น JSON อย่างเดียว ไม่ต้องมีคำอธิบาย รูปแบบ:
{"supplier":"ชื่อร้านที่ขาย","doc_date":"YYYY-MM-DD หรือ null","total":ยอดรวมตัวเลข,"items":[{"name":"ชื่อตามใบเสร็จ","qty":จำนวนแปลงเป็นหน่วยของวัตถุดิบที่จับคู่,"unit":"หน่วย","amount":ราคารวมของบรรทัด,"ingredient_id":id ที่ตรงที่สุดหรือ null}]}
แปลงหน่วยให้ตรงกับหน่วยของวัตถุดิบ เช่น 2 กก. ของวัตถุดิบหน่วย g = 2000 ปี พ.ศ. ให้แปลงเป็น ค.ศ.
รายการวัตถุดิบในร้าน (id: ชื่อ (หน่วย)):
${list}`;
  const text = await claude(s.anthropic_key, "You extract structured data from Thai receipts. Output strict JSON only.", [{
    role: "user",
    content: [
      { type: "image", source: { type: "base64", media_type: body.media_type || "image/jpeg", data: body.image } },
      { type: "text", text: prompt },
    ],
  }], 1500);
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return json({ error: "อ่านใบเสร็จไม่สำเร็จ", raw: text }, 422);
  return json({ ok: true, data: JSON.parse(m[0]) });
}

async function verifySlip(body: any) {
  const id = Number(body.id), code = String(body.code || "");
  const { data: o } = await db.from("orders").select("id,total,track_code,slip_path,pay_status").eq("id", id).single();
  if (!o || o.track_code !== code || !o.slip_path) return json({ error: "not found" }, 404);
  if (o.pay_status === "paid") return json({ ok: true, verified: true });
  const s = await secrets();
  if (!s.slipok_key || !s.slipok_branch) return json({ ok: true, verified: false, mode: "manual" });
  const { data: file } = await db.storage.from("slips").download(o.slip_path);
  if (!file) return json({ error: "no file" }, 404);
  const fd = new FormData();
  fd.append("files", file, "slip.jpg");
  fd.append("amount", String(o.total));
  fd.append("log", "true");
  const r = await fetch(`https://api.slipok.com/api/line/apikey/${s.slipok_branch}`, { method: "POST", headers: { "x-authorization": s.slipok_key }, body: fd });
  const j = await r.json().catch(() => ({}));
  const ok = r.ok && j?.success && j?.data?.success !== false && Number(j?.data?.amount) === Number(o.total);
  await db.from("orders").update({
    slip_check: { provider: "slipok", ok, code: j?.code, message: j?.message, amount: j?.data?.amount, ref: j?.data?.transRef, at: new Date().toISOString() },
    ...(ok ? { pay_status: "paid" } : {}),
  }).eq("id", id);
  return json({ ok: true, verified: ok, message: ok ? "ยืนยันยอดเงินแล้ว" : (j?.message || "ตรวจสลิปไม่ผ่าน ร้านจะตรวจสอบให้") });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "chat") return await chat(body);
    if (body.action === "ocr") return await ocr(req, body);
    if (body.action === "verify_slip") return await verifySlip(body);
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
