/* ร้านค้าสำเร็จรูป — shared helpers (customer + back office) */
window.CFG = {
  url: 'https://cmambuzzqwcxuxrlmovt.supabase.co',
  key: 'sb_publishable_XtPtBUaa6cAmhxgFgxxyIQ_id7XHKnq',
};
window.sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, storageKey: 'posdee-auth' } });

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const baht = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ฿';
const num = (n, d = 0) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: d });
const CH = { dine_in: 'ทานที่ร้าน', delivery: 'เดลิเวอรี', pickup: 'รับที่ร้าน', pos: 'หน้าร้าน' };
const PM = { cash: 'เงินสด', qr: 'QR พร้อมเพย์', cod: 'เก็บเงินปลายทาง', transfer: 'โอน' };
const ST = { new: 'ออเดอร์ใหม่', accepted: 'รับออเดอร์แล้ว', cooking: 'กำลังทำ', ready: 'พร้อมเสิร์ฟ/รับ', delivering: 'กำลังจัดส่ง', done: 'เสร็จสิ้น', cancelled: 'ยกเลิก' };
const PS = { unpaid: 'ยังไม่ชำระ', pending: 'รอตรวจสลิป', paid: 'ชำระแล้ว', refunded: 'คืนเงิน' };
const bkkDate = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const timeTH = (iso) => new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
const dateTH = (iso) => new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

const ERR = {
  EMPTY_CART: 'ตะกร้าว่าง', SHOP_CLOSED: 'ร้านปิดรับออเดอร์อยู่ตอนนี้', PHONE_REQUIRED: 'กรุณาใส่เบอร์โทร',
  ADDRESS_REQUIRED: 'กรุณาใส่ที่อยู่จัดส่ง', BAD_CHANNEL: 'ช่องทางนี้ปิดอยู่', NOT_ENOUGH_POINTS: 'แต้มไม่พอ',
  FORBIDDEN: 'ไม่มีสิทธิ์ทำรายการนี้', NAME_PHONE_REQUIRED: 'กรุณาใส่ชื่อและเบอร์โทร', BAD_DATE: 'วันที่ไม่ถูกต้อง',
};
function errText(e) {
  const m = String(e?.message || e || '');
  const k = m.split(':')[0];
  if (k === 'OUT_OF_STOCK') return `ขออภัย วัตถุดิบ "${m.split(':')[1]}" ไม่พอ`;
  if (k === 'UNAVAILABLE') return `เมนู "${m.split(':')[1]}" หมดชั่วคราว`;
  if (k === 'MIN_ORDER') return `เดลิเวอรีสั่งขั้นต่ำ ${m.split(':')[1]} บาท`;
  return ERR[k] || m || 'เกิดข้อผิดพลาด';
}

function toast(msg, type = '') {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.className = 'show ' + type;
  clearTimeout(t._h); t._h = setTimeout(() => (t.className = ''), 2800);
}

function modal(html, opts = {}) {
  const w = document.createElement('div');
  w.className = 'modal-wrap';
  w.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''}" role="dialog"><button class="x" aria-label="ปิด">×</button>${html}</div>`;
  document.body.appendChild(w);
  const close = () => { w.remove(); opts.onClose && opts.onClose(); };
  w.addEventListener('click', (e) => { if (e.target === w || e.target.classList.contains('x')) close(); });
  w.close = close;
  return w;
}
function confirmBox(msg, okText = 'ยืนยัน', withInput = false) {
  return new Promise((res) => {
    const m = modal(`<h3>${esc(msg)}</h3>${withInput ? '<input id="cb-in" placeholder="เหตุผล" class="inp">' : ''}
      <div class="row end" style="margin-top:14px"><button class="btn ghost" id="cb-no">ยกเลิก</button><button class="btn danger" id="cb-ok">${esc(okText)}</button></div>`, { onClose: () => res(null) });
    $('#cb-no', m).onclick = () => m.close();
    $('#cb-ok', m).onclick = () => { const v = withInput ? $('#cb-in', m).value.trim() || '-' : true; m.remove(); res(v); };
  });
}

/* ---------- PromptPay (EMVCo) with locked amount ---------- */
function crc16(s) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function promptpayPayload(target, amount) {
  const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
  let id = String(target || '').replace(/\D/g, '');
  let acc;
  if (id.length >= 15) acc = f('03', id); // e-wallet
  else if (id.length === 13) acc = f('02', id); // national id / tax id
  else acc = f('01', ('0000000000000' + id.replace(/^0/, '66')).slice(-13));
  const amt = Number(amount || 0);
  let p = f('00', '01') + f('01', amt > 0 ? '12' : '11') + f('29', f('00', 'A000000677010111') + acc) + f('53', '764');
  if (amt > 0) p += f('54', amt.toFixed(2));
  p += f('58', 'TH') + '6304';
  return p + crc16(p);
}
function qrSvg(text, size = 220) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), c = size / (n + 8);
  let d = '';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) d += `M${(k + 4) * c},${(r + 4) * c}h${c}v${c}h-${c}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000" shape-rendering="crispEdges"/></svg>`;
}
function promptpayBlock(pp, amount, shopName) {
  if (!pp) return '<p class="muted">ร้านยังไม่ได้ตั้งค่าพร้อมเพย์</p>';
  return `<div class="ppbox"><div class="pphead"><b>Thai QR Payment</b><span>PromptPay</span></div>
    ${qrSvg(promptpayPayload(pp, amount), 230)}
    <div class="ppamt">${baht(amount)}</div><div class="muted small">${esc(shopName || '')} · ยอดล็อกตรงบิล สแกนแล้วจ่ายได้ทันที</div></div>`;
}

async function fnCall(name, body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session?.access_token || CFG.key}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

async function compressImage(file, max = 1400, q = 0.8) {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', q));
}
const blobToB64 = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); });

const FOOD_EMOJI = { grill: '🍢', rice: '🍜', side: '🥟', drink: '🧋' };
function menuThumb(m) {
  if (m.img_url) return `<img src="${esc(m.img_url)}" alt="${esc(m.name)}" loading="lazy" onerror="this.outerHTML='<div class=&quot;ph&quot;>${FOOD_EMOJI[m.cat] || '🍽️'}</div>'">`;
  return `<div class="ph">${FOOD_EMOJI[m.cat] || '🍽️'}</div>`;
}
