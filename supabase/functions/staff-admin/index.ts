// Owner-only staff management: create staff login, reset password, remove staff
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const ROLES = ["manager", "cashier", "kitchen"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const uc = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
    const { data: isOwner } = await uc.rpc("is_owner");
    if (!isOwner) return json({ error: "เฉพาะเจ้าของร้าน" }, 403);
    const { data: { user: me } } = await uc.auth.getUser();
    const b = await req.json();
    const log = (action: string, id: string, detail: unknown) =>
      admin.from("audit_log").insert({ actor: me?.id, actor_name: "เจ้าของร้าน", action, entity: "staff", entity_id: id, detail });

    if (b.action === "create") {
      if (!b.email || !b.password || String(b.password).length < 8) return json({ error: "ต้องมีอีเมล และรหัสผ่านอย่างน้อย 8 ตัว" }, 400);
      if (!ROLES.includes(b.role)) return json({ error: "ตำแหน่งไม่ถูกต้อง" }, 400);
      const { data, error } = await admin.auth.admin.createUser({ email: b.email, password: b.password, email_confirm: true, user_metadata: { name: b.name } });
      if (error) return json({ error: error.message }, 400);
      const { error: e2 } = await admin.from("staff").insert({ id: data.user.id, name: b.name || b.email, email: b.email, role: b.role });
      if (e2) return json({ error: e2.message }, 400);
      await log("เพิ่มพนักงาน", data.user.id, { name: b.name, email: b.email, role: b.role });
      return json({ ok: true, id: data.user.id });
    }
    if (b.action === "password") {
      if (String(b.password || "").length < 8) return json({ error: "รหัสผ่านอย่างน้อย 8 ตัว" }, 400);
      const { error } = await admin.auth.admin.updateUserById(b.id, { password: b.password });
      if (error) return json({ error: error.message }, 400);
      await log("รีเซ็ตรหัสผ่านพนักงาน", b.id, {});
      return json({ ok: true });
    }
    if (b.action === "delete") {
      if (b.id === me?.id) return json({ error: "ลบตัวเองไม่ได้" }, 400);
      const { error } = await admin.auth.admin.deleteUser(b.id);
      if (error) return json({ error: error.message }, 400);
      await log("ลบพนักงาน", b.id, {});
      return json({ ok: true });
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
