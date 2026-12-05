// LINE Official Account notifications for PosDee
// Called by: (1) DB triggers with x-hook-secret, (2) LINE webhook with x-line-signature, (3) back office with user JWT
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const CH: Record<string, string> = { dine_in: "ทานที่ร้าน", delivery: "เดลิเวอรี", pickup: "รับที่ร้าน", pos: "หน้าร้าน (POS)" };
const PM: Record<string, string> = { cash: "เงินสด", qr: "QR พร้อมเพย์", cod: "เก็บเงินปลายทาง", transfer: "โอน" };
const EVENTS = ["online_new", "paid", "slip", "void", "low_stock", "queue", "daily"];
const baht = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 }) + " ฿";

function bkkNow() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16), dow: d.getUTCDay(), day: d.getUTCDate(), d };
}
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

async function secrets() {
  const { data } = await db.from("app_secrets").select("*").eq("id", 1).single();
  return data || {};
}
async function cfg() {
  const { data } = await db.from("line_config").select("*").eq("id", 1).single();
  return data;
}

async function lineApi(token: string, path: string, method = "POST", body?: unknown) {
  const r = await fetch("https://api.line.me" + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`LINE ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : {};
}

async function push(event: string, text: string) {
  const s = await secrets();
  const c = await cfg();
  if (!s.line_token || !c) return { sent: 0 };
  const targets = (c.targets || []).filter((t: any) => !t.events || t.events.includes(event));
  let sent = 0, err: string | null = null;
  for (const t of targets) {
    try {
      await lineApi(s.line_token, "/v2/bot/message/push", "POST", { to: t.id, messages: [{ type: "text", text: text.slice(0, 4900) }] });
      sent++;
    } catch (e) { err = String(e); }
  }
  const month = bkkNow().date.slice(0, 7);
  await db.from("line_config").update({
    last_error: err, last_sent_at: sent ? new Date().toISOString() : c.last_sent_at,
    sent_month: month, sent_count: (c.sent_month === month ? c.sent_count : 0) + sent,
  }).eq("id", 1);
  return { sent, err };
}

async function orderText(id: number) {
  const { data: o } = await db.from("orders").select("*, order_items(name, qty, price, note)").eq("id", id).single();
  return o;
}
async function todayTotals() {
  const { date } = bkkNow();
  const { data } = await db.rpc("_report", { p_from: date, p_to: date });
  return data || { sales: 0, bills: 0 };
}

function summaryText(title: string, r: any, prev?: any) {
  const profit = Number(r.sales) - Number(r.cost);
  const lines = [
    title,
    `ยอดขาย ${baht(r.sales)} (${r.bills} บิล)`,
    prev ? `เทียบช่วงก่อน ${prev.sales > 0 ? ((r.sales - prev.sales) / prev.sales * 100).toFixed(0) + "%" : "–"} (${baht(prev.sales)})` : "",
    `ต้นทุนวัตถุดิบ ${baht(r.cost)} · กำไรขั้นต้น ${baht(profit)}`,
    Number(r.discount) > 0 ? `ส่วนลด/แต้ม ${baht(r.discount)}` : "",
    "",
    "แยกช่องทาง:",
    ...Object.entries(r.by_channel || {}).map(([k, v]) => `• ${CH[k] || k} ${baht(v as number)}`),
    "แยกการจ่าย:",
    ...Object.entries(r.by_method || {}).map(([k, v]) => `• ${PM[k] || k} ${baht(v as number)}`),
  ];
  if ((r.top || []).length) {
    lines.push("", "เมนูขายดี:");
    (r.top as any[]).slice(0, 5).forEach((t, i) => lines.push(`${i + 1}. ${t.name} × ${t.q}`));
  }
  if (r.cancelled) lines.push("", `⚠️ ยกเลิก ${r.cancelled} บิล`);
  if (Number(r.unpaid) > 0) lines.push(`⏳ ยังไม่ชำระ ${baht(r.unpaid)}`);
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

async function handleEvent(event: string, data: any) {
  if (event === "online_new") {
    await new Promise((r) => setTimeout(r, 2500));
    const o = await orderText(data.id);
    if (!o) return;
    const items = (o.order_items || []).map((i: any) => `• ${i.name} × ${i.qty}${i.note ? ` (${i.note})` : ""}`).join("\n");
    const who = o.channel === "dine_in" ? `โต๊ะ ${o.table_no || "-"}` : `${o.cust_name || ""} ${o.cust_phone || ""}`;
    return push("online_new", `🛎️ ออเดอร์ใหม่ #${o.daily_no} · ${CH[o.channel]}\n${who}${o.address ? "\n📍 " + o.address : ""}\n${items}\nรวม ${baht(o.total)} · ${PM[o.pay_method]}${o.note ? "\nหมายเหตุ: " + o.note : ""}`);
  }
  if (event === "paid") {
    await new Promise((r) => setTimeout(r, 1500));
    const o = await orderText(data.id);
    if (!o) return;
    const t = await todayTotals();
    return push("paid", `💰 รับเงิน #${o.daily_no} · ${baht(o.total)}\n${CH[o.channel]} · ${PM[o.pay_method]}${o.table_no ? " · โต๊ะ " + o.table_no : ""}\n📊 ยอดวันนี้ ${baht(t.sales)} (${t.bills} บิล)`);
  }
  if (event === "slip") {
    const o = await orderText(data.id);
    if (!o) return;
    return push("slip", `🧾 ลูกค้าแนบสลิปแล้ว #${o.daily_no} · ${baht(o.total)}\nกรุณาตรวจยอดในหลังบ้าน`);
  }
  if (event === "void") {
    const o = await orderText(data.id);
    if (!o) return;
    return push("void", `⚠️ ยกเลิกบิล #${o.daily_no} · ${baht(o.total)}\nโดย: ${data.by || "ไม่ระบุ"}${o.cancel_reason ? "\nเหตุผล: " + o.cancel_reason : ""}`);
  }
  if (event === "low_stock") {
    return push("low_stock", `📦 วัตถุดิบใกล้หมด: ${data.name}\nเหลือ ${Number(data.stock).toLocaleString("th-TH")} ${data.unit} (จุดเตือน ${data.low})`);
  }
  if (event === "queue") {
    const { data: q } = await db.from("queue_bookings").select("*").eq("id", data.id).single();
    if (!q) return;
    return push("queue", `🎫 จองคิวใหม่ คิวที่ ${q.queue_no}\n${q.name} · ${q.people} คน\nวันที่ ${q.book_date}${q.book_time ? " เวลา " + q.book_time : ""}\nโทร ${q.phone}`);
  }
  if (event === "daily_tick" || event === "daily_now") {
    const c = await cfg();
    const n = bkkNow();
    if (event === "daily_tick") {
      if (!c?.notify_daily || n.hm < c.daily_time || c.daily_last_date === n.date) return { skip: true };
      await db.from("line_config").update({ daily_last_date: n.date }).eq("id", 1);
    }
    const { data: r } = await db.rpc("_report", { p_from: n.date, p_to: n.date });
    const { data: lw } = await db.rpc("_report", { p_from: addDays(n.date, -7), p_to: addDays(n.date, -7) });
    let msg = summaryText(`📊 สรุปยอดวันนี้ ${n.date}`, r, lw);
    if (n.dow === 1) {
      const { data: w } = await db.rpc("_report", { p_from: addDays(n.date, -7), p_to: addDays(n.date, -1) });
      const { data: pw } = await db.rpc("_report", { p_from: addDays(n.date, -14), p_to: addDays(n.date, -8) });
      msg += "\n\n" + summaryText("🗓️ สรุปสัปดาห์ที่แล้ว", w, pw);
    }
    if (n.day === 1) {
      const end = addDays(n.date, -1);
      const start = end.slice(0, 8) + "01";
      const { data: m } = await db.rpc("_report", { p_from: start, p_to: end });
      msg += "\n\n" + summaryText(`📅 สรุปเดือน ${end.slice(0, 7)}`, m);
    }
    return push("daily", msg);
  }
}

async function verifyLine(body: string, sig: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return btoa(String.fromCharCode(...new Uint8Array(mac))) === sig;
}

async function handleWebhook(raw: string, sig: string) {
  const s = await secrets();
  if (!s.line_secret || !(await verifyLine(raw, sig, s.line_secret))) return json({ error: "bad signature" }, 401);
  const c = await cfg();
  const body = JSON.parse(raw);
  for (const ev of body.events || []) {
    if (ev.type !== "message" || ev.message?.type !== "text") continue;
    const text = String(ev.message.text || "").trim();
    const src = ev.source || {};
    const id = src.groupId || src.roomId || src.userId;
    const reply = (t: string) => lineApi(s.line_token, "/v2/bot/message/reply", "POST", { replyToken: ev.replyToken, messages: [{ type: "text", text: t }] }).catch(() => {});
    const targets: any[] = c.targets || [];
    const isTarget = targets.some((t) => t.id === id);
    const pair = text.match(/^เชื่อมต่อ\s+([0-9a-f]{6})$/i);
    if (pair) {
      if (pair[1].toLowerCase() !== c.hook_secret.slice(0, 6)) { await reply("รหัสไม่ถูกต้อง ดูรหัสได้ในหลังบ้าน > ตั้งค่า > LINE"); continue; }
      if (!isTarget) {
        let name = src.groupId ? "กลุ่ม LINE" : "ผู้ใช้ LINE";
        try {
          const p = src.groupId ? await lineApi(s.line_token, `/v2/bot/group/${src.groupId}/summary`, "GET") : await lineApi(s.line_token, `/v2/bot/profile/${src.userId}`, "GET");
          name = p.groupName || p.displayName || name;
        } catch (_) { /* ignore */ }
        targets.push({ id, type: src.type, name, events: EVENTS, added_at: new Date().toISOString() });
        await db.from("line_config").update({ targets }).eq("id", 1);
      }
      await reply("✅ เชื่อมต่อสำเร็จ จะได้รับแจ้งยอดขายของร้านที่นี่\nพิมพ์ \"ยอดวันนี้\" เพื่อดูสรุปได้ทุกเมื่อ\nพิมพ์ \"ยกเลิกเชื่อมต่อ\" เพื่อหยุดรับแจ้ง");
      continue;
    }
    if (!isTarget) continue; // never leak shop data to customers who just added the OA
    if (text === "ยกเลิกเชื่อมต่อ") {
      await db.from("line_config").update({ targets: targets.filter((t) => t.id !== id) }).eq("id", 1);
      await reply("หยุดส่งแจ้งเตือนมาที่นี่แล้ว");
    } else if (text === "ยอดวันนี้") {
      const n = bkkNow();
      const { data: r } = await db.rpc("_report", { p_from: n.date, p_to: n.date });
      await reply(summaryText(`📊 ยอดวันนี้ ถึง ${n.hm} น.`, r));
    }
  }
  return json({ ok: true });
}

async function handleAdmin(req: Request, body: any) {
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const userClient = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: ok } = await userClient.rpc("is_admin");
  if (!ok) return json({ error: "forbidden" }, 403);
  const s = await secrets();
  if (!s.line_token) return json({ error: "ยังไม่ได้ใส่ Channel access token" }, 400);
  if (body.action === "setup") {
    await lineApi(s.line_token, "/v2/bot/channel/webhook/endpoint", "PUT", { endpoint: `${SB_URL}/functions/v1/line-notify` });
    const info = await lineApi(s.line_token, "/v2/bot/info", "GET");
    await db.from("line_config").update({ bot_basic_id: info.basicId, last_error: null }).eq("id", 1);
    return json({ ok: true, basicId: info.basicId, name: info.displayName });
  }
  if (body.action === "test") return json(await push(body.event || "paid", "🔔 ทดสอบแจ้งเตือนจากระบบ POS สำเร็จ ✅"));
  if (body.action === "daily_now") return json(await handleEvent("daily_now", {}));
  return json({ error: "unknown action" }, 400);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const raw = await req.text();
    const sig = req.headers.get("x-line-signature");
    if (sig) return await handleWebhook(raw, sig);
    const body = raw ? JSON.parse(raw) : {};
    const hook = req.headers.get("x-hook-secret");
    if (hook) {
      const c = await cfg();
      if (!c || hook !== c.hook_secret) return json({ error: "bad hook" }, 401);
      return json((await handleEvent(body.event, body.data || {})) || { ok: true });
    }
    if (body.action) return await handleAdmin(req, body);
    return json({ ok: true, service: "line-notify" });
  } catch (e) {
    await db.from("line_config").update({ last_error: String(e).slice(0, 300) }).eq("id", 1);
    return json({ error: String(e) }, 500);
  }
});
