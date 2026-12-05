/* ร้านค้าสำเร็จรูป — customer storefront */
const S = {
  shop: {}, cats: [], menu: [], avail: new Map(), cat: 'all', q: '',
  cart: JSON.parse(localStorage.getItem('pd-cart') || '{}'),
  me: JSON.parse(localStorage.getItem('pd-me') || '{}'),
  ch: 'pickup', table: null, chat: [],
};
const params = new URLSearchParams(location.search);
if (params.get('t')) { S.table = params.get('t').slice(0, 10); S.ch = 'dine_in'; }

const saveCart = () => { localStorage.setItem('pd-cart', JSON.stringify(S.cart)); renderCartBar(); };
const myOrders = () => JSON.parse(localStorage.getItem('pd-orders') || '[]');
const portionsLeft = (id) => (S.avail.has(id) ? S.avail.get(id) : Infinity);
const isOut = (m) => m.sold_out || portionsLeft(m.id) <= 0;

async function load() {
  const [shop, cats, menu, avail, rv] = await Promise.all([
    sb.from('shop_info').select('*').eq('id', 1).single(),
    sb.from('categories').select('*').eq('active', true).order('sort'),
    sb.from('menu_items').select('*').eq('active', true).order('sort'),
    sb.rpc('menu_availability'),
    sb.from('reviews').select('name,rating,comment,created_at').eq('visible', true).order('created_at', { ascending: false }).limit(30),
  ]);
  S.shop = shop.data || {}; S.cats = cats.data || []; S.menu = menu.data || [];
  S.avail = new Map((avail.data || []).map((a) => [a.menu_id, a.portions]));
  // drop cart items that no longer exist
  Object.keys(S.cart).forEach((id) => { if (!S.menu.find((m) => m.id == id)) delete S.cart[id]; });
  renderShop(); renderCats(); renderMenu(); renderDeal(); renderReviews(rv.data || []); renderCartBar();
  route();
}

const LOGO_SVG = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 20 20 4"/><circle cx="9" cy="15" r="2.2" fill="#fff"/><circle cx="13" cy="11" r="2.2" fill="#fff"/><circle cx="17" cy="7" r="2.2" fill="#fff"/></svg>';
const logoHTML = (s) => (s.logo_url ? `<img class="logo" src="${esc(s.logo_url)}" alt="${esc(s.name)}">` : `<div class="logo">${LOGO_SVG}</div>`);
const ICON = {
  qr: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFB020" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 20h1M17 20h1M20 17h1"/></svg>',
  star: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFB020" stroke-width="2" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  clock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFB020" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};
// "*คำ*" in the headline = accent colour
const heroHTML = (t) => esc(t || '').replace(/\*([^*]+)\*/g, '<span>$1</span>');
function renderShop() {
  const s = S.shop, every = Math.round(1 / (s.points_per_baht || 0.1));
  document.title = `${s.name} · สั่งอาหารออนไลน์`;
  $('#brand .logo').outerHTML = logoHTML(s);
  $('#shop-name').textContent = s.name;
  $('#shop-tag').textContent = s.tagline || '';
  $('#hero-h').innerHTML = heroHTML(s.hero_title || s.name);
  const hb = $('#hero-badge'); hb.textContent = s.hero_badge || ''; hb.classList.toggle('hide', !s.hero_badge);
  if (s.cover_url) $('#hero-photo').innerHTML = `<img src="${esc(s.cover_url)}" alt="${esc(s.name)}">`;
  $('#hero-perks').innerHTML = `<span>${ICON.qr}QR พร้อมเพย์</span><span>${ICON.star}สะสมแต้มทุก ${every} บาท</span><span>${ICON.clock}ติดตามออเดอร์สด</span>`;
  const an = $('#announce'); an.classList.toggle('hide', !s.announcement); an.textContent = s.announcement || '';
  const p = $('#open-pill');
  p.textContent = s.is_open ? `เปิด ${s.hours || ''} · เปิดรับออเดอร์อยู่` : `ปิดรับออเดอร์ชั่วคราว · เวลาเปิด ${s.hours || ''}`;
  p.style.color = s.is_open ? 'var(--mut)' : 'var(--bad)';
  $('#ch-del-d').textContent = `ส่งถึงบ้านรอบร้าน ค่าส่ง ${num(s.delivery_fee)} บาท`;
  const chs = s.channels || [];
  $$('#chan button').forEach((b) => b.classList.toggle('hide', !chs.includes(b.dataset.ch)));
  $('#cta-queue').classList.toggle('hide', !chs.includes('queue'));
  const ln = $('#cta-line'); if (s.line_url) { ln.href = s.line_url; ln.classList.remove('hide'); }
  $('#perks').innerHTML = [
    ['จ่ายง่าย ยอดตรงบิล', 'QR พร้อมเพย์ล็อกยอดให้ สแกนแล้วแนบสลิปในหน้าเดียว'],
    ['สะสมแต้มอัตโนมัติ', `ใช้เบอร์โทร ทุก ${every} บาทได้ 1 แต้ม ใช้แทนเงินที่หน้าร้าน`],
    ['ติดตามออเดอร์สด', 'ดูสถานะตั้งแต่รับออเดอร์ กำลังทำ จนถึงพร้อมเสิร์ฟ'],
    ['รีวิวได้ทุกบิล', 'ให้ดาวหลังรับอาหาร ช่วยร้านปรับให้อร่อยขึ้น'],
  ].map(([t, d]) => `<div><b>${t}</b><span>${d}</span></div>`).join('');
  if (S.table) {
    $('#chan-sec').classList.add('hide');
    const tb = $('#table-banner'); tb.classList.remove('hide');
    tb.innerHTML = `ทานที่ร้าน · <b>โต๊ะ ${esc(S.table)}</b> — สั่งได้เลย อาหารจะมาส่งที่โต๊ะ`;
  } else {
    if (!chs.includes(S.ch) || S.ch === 'dine_in') S.ch = chs.find((c) => c !== 'queue' && c !== 'dine_in') || 'pickup';
    $$('#chan button').forEach((b) => b.classList.toggle('on', b.dataset.ch === S.ch));
  }
  $('#footer').innerHTML = `<div class="row between" style="align-items:flex-start;gap:20px">
    <div class="col" style="gap:4px"><div class="brand">${logoHTML(s)}${esc(s.name)}</div>
      <span>เปิด ${esc(s.hours || '-')}${s.phone ? ` · โทร <a href="tel:${esc(s.phone)}">${esc(s.phone)}</a>` : ''}</span>
      ${s.address ? `<span>${esc(s.address)}${s.map_url ? ` · <a href="${esc(s.map_url)}" target="_blank" rel="noopener">แผนที่</a>` : ''}</span>` : ''}
      <span>เดลิเวอรี: ${esc(s.delivery_terms || '')} · ค่าส่ง ${baht(s.delivery_fee)}</span>
      <span>สะสมแต้มทุก ${every} บาท = 1 แต้ม · ใช้แทนเงินแต้มละ ${baht(s.point_value)}</span>
      <span class="row" style="gap:8px;margin-top:6px">${s.line_url ? `<a class="btn sm line" href="${esc(s.line_url)}" target="_blank" rel="noopener">LINE ร้าน</a>` : ''}${s.facebook ? `<a class="btn sm teal" href="${esc(s.facebook)}" target="_blank" rel="noopener">Facebook</a>` : ''}</span></div>
    <span class="small" style="align-self:flex-end">ระบบโดย <b>ร้านค้าสำเร็จรูป</b></span></div>`;
}
function renderDeal() {
  const d = S.menu.find((m) => m.recommended && !isOut(m) && m.price >= 100) || S.menu.find((m) => m.recommended && !isOut(m));
  const el = $('#float-deal'); if (!d) return el.classList.add('hide');
  el.classList.remove('hide'); el.textContent = `${d.name} ${num(d.price)}.-`; el.dataset.id = d.id;
}

function renderCats() {
  const used = new Set(S.menu.map((m) => m.cat));
  const list = [{ id: 'all', name: 'ทั้งหมด' }, ...S.cats.filter((c) => used.has(c.id))];
  $('#cats').innerHTML = list.map((c) => `<button class="chip ${S.cat === c.id ? 'on' : ''}" data-c="${esc(c.id)}">${esc(c.name)}</button>`).join('');
}

function cardHTML(m) {
  const out = isOut(m), q = S.cart[m.id]?.qty || 0, left = portionsLeft(m.id);
  return `<div class="mcard ${out ? 'out' : ''}" data-id="${m.id}">
    ${out ? '<span class="badge red tag">หมด</span>' : left <= 5 ? `<span class="badge warn tag">เหลือ ${left}</span>` : m.recommended ? '<span class="badge tag" style="background:var(--red);color:#fff">ขายดี</span>' : ''}
    <div class="pic">${menuThumb(m)}</div>
    <div class="bd"><div class="nm">${esc(m.name)}</div><div class="ds">${esc(m.description || '')}</div>
      <div class="pr"><b>${baht(m.price)}</b>${out ? '' : q ? `<div class="qtyc"><button data-a="-">−</button><b style="color:var(--ink)">${q}</b><button data-a="+">+</button></div>` : '<button class="add" data-a="+" aria-label="เพิ่ม">+</button>'}</div>
    </div></div>`;
}
function renderMenu() {
  const q = S.q.trim().toLowerCase();
  const list = S.menu.filter((m) => (S.cat === 'all' || m.cat === S.cat) && (!q || (m.name + m.description).toLowerCase().includes(q)));
  $('#menu').innerHTML = list.length ? list.map(cardHTML).join('') : '<p class="muted">ไม่พบเมนู</p>';
  const reco = S.menu.filter((m) => m.recommended && !isOut(m));
  $('#reco').innerHTML = reco.map(cardHTML).join('');
  $('#reco-t').classList.toggle('hide', !reco.length || !!q || S.cat !== 'all');
  $('#reco').classList.toggle('hide', !reco.length || !!q || S.cat !== 'all');
}
function renderReviews(list) {
  if (!list.length) return;
  const avg = list.reduce((a, r) => a + r.rating, 0) / list.length;
  $('#rv-avg').textContent = `★ ${avg.toFixed(1)} (${list.length})`;
  $('#reviews').innerHTML = list.slice(0, 8).map((r) => `<div class="rv"><div class="row between"><b>${esc(r.name || 'ลูกค้า')}</b><span style="color:#F59E0B">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span></div>${r.comment ? `<div>${esc(r.comment)}</div>` : ''}<div class="small muted">${dateTH(r.created_at)}</div></div>`).join('');
}

function cartLines() {
  return Object.entries(S.cart).map(([id, v]) => ({ m: S.menu.find((x) => x.id == id), ...v })).filter((l) => l.m && l.qty > 0);
}
function cartTotal() { return cartLines().reduce((a, l) => a + l.m.price * l.qty, 0); }
function renderCartBar() {
  const n = cartLines().reduce((a, l) => a + l.qty, 0);
  $('#cartbar').classList.toggle('hide', !n);
  $('#cart-n').textContent = n; $('#cart-t').textContent = baht(cartTotal());
}
function changeQty(id, d) {
  const m = S.menu.find((x) => x.id == id); if (!m) return;
  const cur = S.cart[id]?.qty || 0, next = Math.max(0, Math.min(cur + d, portionsLeft(m.id), 99));
  if (d > 0 && next === cur) return toast('เมนูนี้เหลือเท่านี้แล้ว', 'bad');
  if (next === 0) delete S.cart[id]; else S.cart[id] = { qty: next, note: S.cart[id]?.note || '' };
  saveCart(); renderMenu();
}

/* ---------- checkout ---------- */
function openCart() {
  const lines = cartLines();
  if (!lines.length) return;
  const s = S.shop, ch = S.ch;
  const fee = ch === 'delivery' ? Number(s.delivery_fee) : 0;
  const sub = cartTotal();
  const pays = ch === 'delivery' ? [['qr', '📱 QR พร้อมเพย์'], ['cod', '💵 ปลายทาง']] : [['qr', '📱 QR พร้อมเพย์'], ['cash', '💵 จ่ายที่ร้าน']];
  const m = modal(`
    <h3>🛒 ตะกร้า · ${CH[ch]}${S.table ? ' โต๊ะ ' + esc(S.table) : ''}</h3>
    <div id="cl">${lines.map((l) => `<div class="line-item" data-id="${l.m.id}">
      <div class="grow"><b>${esc(l.m.name)}</b><div class="small muted">${baht(l.m.price)}</div>
      <input class="inp small" data-note placeholder="หมายเหตุ เช่น ไม่เผ็ด" value="${esc(l.note || '')}" style="padding:6px 10px;margin-top:4px"></div>
      <div class="qtyc"><button data-a="-">−</button><b>${l.qty}</b><button data-a="+">+</button></div></div>`).join('')}</div>
    ${ch === 'dine_in' ? '' : `
      <label>ชื่อ</label><input class="inp" id="c-name" value="${esc(S.me.name || '')}" autocomplete="name">
      <label>เบอร์โทร (ใช้สะสมแต้ม)</label><input class="inp" id="c-phone" inputmode="tel" value="${esc(S.me.phone || '')}" autocomplete="tel">
      <div id="pts" class="small" style="color:var(--teal);margin-top:4px"></div>`}
    ${ch === 'delivery' ? `<label>ที่อยู่จัดส่ง</label><textarea class="inp" id="c-addr" rows="2">${esc(S.me.address || '')}</textarea>
      <button class="btn ghost sm" id="gps" style="margin-top:6px">📍 ใช้ตำแหน่งปัจจุบัน</button><span id="gps-s" class="small muted"></span>` : ''}
    ${ch === 'dine_in' ? `<label>เบอร์โทร (ไม่บังคับ · ใส่เพื่อสะสมแต้ม)</label><input class="inp" id="c-phone" inputmode="tel" value="${esc(S.me.phone || '')}"><div id="pts" class="small" style="color:var(--teal)"></div>` : ''}
    <label>หมายเหตุถึงร้าน</label><input class="inp" id="c-note">
    <label>วิธีชำระเงิน</label>
    <div class="paysel">${pays.map(([v, t], i) => `<label><input type="radio" name="pay" value="${v}" ${i === 0 ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
    <div style="margin-top:14px">
      <div class="sum"><span>ค่าอาหาร</span><span>${baht(sub)}</span></div>
      ${fee ? `<div class="sum"><span>ค่าจัดส่ง</span><span>${baht(fee)}</span></div>` : ''}
      <div class="sum tot"><span>รวม</span><span>${baht(sub + fee)}</span></div>
      <div class="small muted">จะได้รับ ${Math.floor((sub + fee) * (s.points_per_baht || 0))} แต้มเมื่อชำระเงิน</div>
    </div>
    <button class="btn block" id="place" style="margin-top:14px;padding:14px">ยืนยันสั่งอาหาร</button>`);

  $('#cl', m).addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    changeQty(b.closest('[data-id]').dataset.id, b.dataset.a === '+' ? 1 : -1);
    m.remove(); if (cartLines().length) openCart();
  });
  $$('[data-note]', m).forEach((i) => i.addEventListener('change', () => { const id = i.closest('[data-id]').dataset.id; if (S.cart[id]) { S.cart[id].note = i.value; saveCart(); } }));
  const ph = $('#c-phone', m);
  const showPts = async () => {
    const v = (ph?.value || '').replace(/\D/g, '');
    if (v.length < 9) { $('#pts', m).textContent = ''; return; }
    const { data } = await sb.rpc('member_points', { p_phone: v });
    $('#pts', m).textContent = data != null ? `⭐ คุณมี ${num(data)} แต้ม (ใช้แทนเงินได้ที่หน้าร้าน)` : '✨ สมาชิกใหม่ — สะสมแต้มอัตโนมัติเมื่อชำระเงิน';
  };
  ph && ph.addEventListener('change', showPts); ph && showPts();
  const gps = $('#gps', m); let lat = null, lng = null;
  gps && (gps.onclick = () => {
    $('#gps-s', m).textContent = ' กำลังหาตำแหน่ง…';
    navigator.geolocation.getCurrentPosition((p) => { lat = p.coords.latitude; lng = p.coords.longitude; $('#gps-s', m).textContent = ' ✅ ได้ตำแหน่งแล้ว'; },
      () => ($('#gps-s', m).textContent = ' ไม่สามารถใช้ตำแหน่งได้'), { enableHighAccuracy: true, timeout: 10000 });
  });
  $('#place', m).onclick = async () => {
    const btn = $('#place', m); btn.disabled = true; btn.textContent = 'กำลังส่งออเดอร์…';
    const p = {
      channel: ch, table_no: S.table, name: $('#c-name', m)?.value.trim(), phone: ph?.value.trim(),
      address: $('#c-addr', m)?.value.trim(), lat, lng, note: $('#c-note', m).value.trim(),
      pay_method: $('input[name=pay]:checked', m).value,
      items: cartLines().map((l) => ({ id: l.m.id, qty: l.qty, note: l.note || '' })),
    };
    try {
      const { data, error } = await sb.rpc('place_order', { p });
      if (error) throw error;
      S.me = { name: p.name || S.me.name, phone: p.phone || S.me.phone, address: p.address || S.me.address };
      localStorage.setItem('pd-me', JSON.stringify(S.me));
      const list = myOrders(); list.unshift({ id: data.id, code: data.code, no: data.no, total: data.total, at: Date.now() });
      localStorage.setItem('pd-orders', JSON.stringify(list.slice(0, 30)));
      S.cart = {}; saveCart(); renderMenu(); m.remove();
      location.hash = `o/${data.id}/${data.code}`;
    } catch (e) {
      toast(errText(e), 'bad'); btn.disabled = false; btn.textContent = 'ยืนยันสั่งอาหาร';
      const { data } = await sb.rpc('menu_availability'); S.avail = new Map((data || []).map((a) => [a.menu_id, a.portions])); renderMenu();
    }
  };
}

/* ---------- order tracking ---------- */
let pollT = null;
async function openOrder(id, code) {
  clearInterval(pollT);
  const m = modal('<div id="ov"><p class="muted pulse">กำลังโหลด…</p></div>', { onClose: () => { clearInterval(pollT); history.replaceState(null, '', location.pathname + location.search); } });
  const draw = async () => {
    const { data: o } = await sb.rpc('track_order', { p_id: +id, p_code: code });
    if (!o) { $('#ov', m).innerHTML = '<p>ไม่พบออเดอร์</p>'; return; }
    const steps = o.channel === 'delivery' ? ['รับออเดอร์', 'กำลังทำ', 'กำลังส่ง', 'ถึงแล้ว'] : ['รับออเดอร์', 'กำลังทำ', 'พร้อมแล้ว', 'เสร็จสิ้น'];
    const idx = { new: 0, accepted: 0, cooking: 1, ready: 2, delivering: 2, done: 3 }[o.status] ?? -1;
    const payBox = o.status === 'cancelled' ? '' : o.pay_status === 'paid'
      ? `<div class="card" style="background:#DCFCE7;text-align:center"><b>✅ ชำระเงินแล้ว</b>${o.points ? `<div class="small">ได้รับ ${o.points} แต้ม ⭐</div>` : ''}</div>`
      : o.pay_method === 'qr' ? `${promptpayBlock(S.shop.promptpay, o.total, S.shop.name)}
          ${o.pay_status === 'pending' ? '<p class="badge warn" style="display:block;text-align:center">ส่งสลิปแล้ว · ร้านกำลังตรวจสอบ</p>' : ''}
          <label class="btn teal block" style="color:#fff;margin-top:8px">📎 ${o.pay_status === 'pending' ? 'ส่งสลิปใหม่' : 'แนบสลิปหลังโอน'}<input type="file" accept="image/*" id="slip" hidden></label>
          <p class="small muted" style="text-align:center">บันทึกรูป QR หรือแคปหน้าจอ แล้วเปิดแอปธนาคารเพื่อสแกนได้</p>`
      : `<div class="card" style="text-align:center">${o.pay_method === 'cod' ? '💵 ชำระเงินปลายทางกับพนักงานส่ง' : '💵 ชำระเงินที่เคาน์เตอร์'} · <b>${baht(o.total)}</b></div>`;
    $('#ov', m).innerHTML = `
      <div class="row between" style="padding-right:40px"><h3 style="margin:0">ออเดอร์ #${o.no}</h3><span class="badge ${o.status === 'cancelled' ? 'red' : ''}">${ST[o.status]}</span></div>
      <div class="small muted">${CH[o.channel]}${o.table_no ? ' · โต๊ะ ' + esc(o.table_no) : ''} · ${dateTH(o.created_at)}</div>
      ${o.status === 'cancelled' ? '<p class="badge red">ออเดอร์นี้ถูกยกเลิก หากชำระเงินแล้วกรุณาติดต่อร้าน</p>' :
        `<div class="timeline">${steps.map((s, i) => `<div class="s ${i <= idx ? 'on' : ''}"><i>${i <= idx ? '✓' : i + 1}</i>${s}</div>`).join('')}</div>`}
      <div>${(o.items || []).map((i) => `<div class="sum"><span>${esc(i.name)} × ${i.qty}</span><span>${baht(i.price * i.qty)}</span></div>`).join('')}
      ${Number(o.fee) ? `<div class="sum"><span>ค่าจัดส่ง</span><span>${baht(o.fee)}</span></div>` : ''}
      <div class="sum tot"><span>รวม</span><span>${baht(o.total)}</span></div></div>
      ${payBox}
      ${o.status === 'done' && !o.reviewed ? `<div class="card" style="margin-top:12px;text-align:center"><b>ให้คะแนนร้านหน่อยนะ</b>
        <div class="stars" id="stars">${[1, 2, 3, 4, 5].map((i) => `<span data-v="${i}">★</span>`).join('')}</div>
        <textarea class="inp" id="rv-c" rows="2" placeholder="เล่าให้ฟังหน่อย (ไม่บังคับ)"></textarea>
        <button class="btn block" id="rv-s" style="margin-top:8px">ส่งรีวิว</button></div>` : o.reviewed ? '<p class="small muted" style="text-align:center">ขอบคุณสำหรับรีวิว 🙏</p>' : ''}
      <p class="small muted" style="text-align:center;margin-top:10px">หน้านี้อัปเดตสถานะเองอัตโนมัติ</p>`;
    const sl = $('#slip', m);
    sl && (sl.onchange = async () => {
      const f = sl.files[0]; if (!f) return;
      toast('กำลังอัปโหลดสลิป…');
      try {
        const blob = await compressImage(f, 1600, 0.85);
        const path = `${o.id}/${Date.now()}.jpg`;
        const up = await sb.storage.from('slips').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        const { error } = await sb.rpc('attach_slip', { p_id: o.id, p_code: code, p_path: path });
        if (error) throw error;
        const v = await fnCall('ai', { action: 'verify_slip', id: o.id, code }).catch(() => ({}));
        toast(v.verified ? '✅ ยืนยันการชำระเงินแล้ว' : 'ส่งสลิปแล้ว ร้านจะตรวจสอบให้', 'ok');
        draw();
      } catch (e) { toast(errText(e), 'bad'); }
    });
    let rating = 0;
    $$('#stars span', m).forEach((s) => s.onclick = () => { rating = +s.dataset.v; $$('#stars span', m).forEach((x) => x.classList.toggle('on', +x.dataset.v <= rating)); });
    const rs = $('#rv-s', m);
    rs && (rs.onclick = async () => {
      if (!rating) return toast('เลือกดาวก่อนนะ', 'bad');
      const { error } = await sb.rpc('add_review', { p_id: o.id, p_code: code, p_rating: rating, p_comment: $('#rv-c', m).value });
      if (error) return toast(errText(error), 'bad');
      toast('ขอบคุณสำหรับรีวิว 🙏', 'ok'); clearInterval(pollT); draw();
    });
    if (['done', 'cancelled'].includes(o.status) && o.pay_status === 'paid') clearInterval(pollT);
  };
  await draw();
  pollT = setInterval(() => { if (!document.hidden && !$('#rv-c', m) && document.body.contains(m)) draw(); }, 8000);
}

function openMyOrders() {
  const list = myOrders();
  modal(`<h3>🧾 ออเดอร์ของฉัน</h3>${list.length ? list.map((o) => `<a class="ocard row between" href="#o/${o.id}/${o.code}" style="display:flex;text-decoration:none;color:inherit"><span><b>#${o.no}</b> <span class="small muted">${dateTH(o.at)}</span></span><b>${baht(o.total)}</b></a>`).join('') : '<p class="muted">ยังไม่มีออเดอร์</p>'}
  ${(JSON.parse(localStorage.getItem('pd-queues') || '[]')).map((q) => `<a class="ocard row between" href="#q/${q.id}/${q.code}" style="display:flex;text-decoration:none;color:inherit"><span>🎫 คิวที่ <b>${q.no}</b></span><span class="small muted">${q.date}</span></a>`).join('')}`);
}

/* ---------- queue ---------- */
function openQueueForm() {
  const today = bkkDate();
  const m = modal(`<h3>🎫 จองคิว</h3>
    <label>ชื่อ</label><input class="inp" id="q-name" value="${esc(S.me.name || '')}">
    <label>เบอร์โทร</label><input class="inp" id="q-phone" inputmode="tel" value="${esc(S.me.phone || '')}">
    <div class="row"><div class="grow"><label>จำนวนคน</label><input class="inp" id="q-ppl" type="number" min="1" max="50" value="2"></div>
    <div class="grow"><label>วันที่</label><input class="inp" id="q-date" type="date" min="${today}" value="${today}"></div>
    <div class="grow"><label>เวลา</label><input class="inp" id="q-time" type="time"></div></div>
    <label>หมายเหตุ</label><input class="inp" id="q-note" placeholder="เช่น มีเด็กเล็ก ขอโต๊ะนั่งพื้น">
    <button class="btn block" id="q-go" style="margin-top:14px">ยืนยันจองคิว</button>`);
  $('#q-go', m).onclick = async () => {
    const p = { name: $('#q-name', m).value.trim(), phone: $('#q-phone', m).value.trim(), people: +$('#q-ppl', m).value, date: $('#q-date', m).value, time: $('#q-time', m).value, note: $('#q-note', m).value };
    const { data, error } = await sb.rpc('book_queue', { p });
    if (error) return toast(errText(error), 'bad');
    const l = JSON.parse(localStorage.getItem('pd-queues') || '[]'); l.unshift({ id: data.id, code: data.code, no: data.no, date: data.date });
    localStorage.setItem('pd-queues', JSON.stringify(l.slice(0, 10)));
    S.me = { ...S.me, name: p.name, phone: p.phone }; localStorage.setItem('pd-me', JSON.stringify(S.me));
    m.remove(); location.hash = `q/${data.id}/${data.code}`;
  };
}
async function openQueue(id, code) {
  clearInterval(pollT);
  const m = modal('<div id="qv" style="text-align:center"></div>', { onClose: () => { clearInterval(pollT); history.replaceState(null, '', location.pathname + location.search); } });
  const draw = async () => {
    const { data: q } = await sb.rpc('queue_status', { p_id: +id, p_code: code });
    if (!q) { $('#qv', m).innerHTML = 'ไม่พบคิว'; return; }
    const lbl = { waiting: 'รอเรียกคิว', called: '📣 ถึงคิวแล้ว! เชิญที่หน้าร้าน', seated: 'ได้โต๊ะแล้ว ขอให้อร่อย', cancelled: 'ยกเลิกแล้ว', noshow: 'เลยคิว' }[q.status];
    $('#qv', m).innerHTML = `<div class="muted">คิวของคุณ</div><div style="font:700 64px Prompt;color:var(--red)">${q.no}</div>
      <div class="badge ${q.status === 'called' ? 'ok' : ''}" style="font-size:16px">${lbl}</div>
      ${q.status === 'waiting' ? `<p class="big">รออีก <b>${q.ahead}</b> คิว</p>` : ''}
      <p class="muted">${q.date}${q.time ? ' · ' + q.time : ''} · ${q.people} คน</p><p class="small muted">หน้านี้อัปเดตเองอัตโนมัติ</p>`;
  };
  await draw(); pollT = setInterval(() => !document.hidden && draw(), 10000);
}

/* ---------- AI chat ---------- */
function addBub(role, text) {
  const d = document.createElement('div'); d.className = 'bub ' + (role === 'user' ? 'u' : 'a'); d.textContent = text;
  $('#msgs').appendChild(d); $('#msgs').scrollTop = 1e6; return d;
}
async function sendChat(text) {
  text = text.trim(); if (!text) return;
  S.chat.push({ role: 'user', content: text }); addBub('user', text);
  const w = addBub('assistant', 'กำลังพิมพ์…'); w.classList.add('pulse');
  try {
    const r = await fnCall('ai', { action: 'chat', messages: S.chat });
    w.textContent = r.reply; S.chat.push({ role: 'assistant', content: r.reply });
  } catch (_e) { w.textContent = 'ขออภัย ระบบแชทขัดข้อง ลองใหม่อีกครั้งนะคะ'; }
  w.classList.remove('pulse');
}
function openChat() {
  $('#chat').classList.toggle('hide');
  if (!$('#msgs').children.length) {
    addBub('assistant', `สวัสดีค่ะ ยินดีต้อนรับสู่ ${S.shop.name || 'ร้านเรา'} 😊 ถามเรื่องเมนู ราคา เวลาเปิด การจัดส่ง หรือแต้มสะสมได้เลยค่ะ`);
    $('#quick').innerHTML = ['เมนูแนะนำ', 'เปิดกี่โมง', 'ค่าส่งเท่าไร', 'สะสมแต้มยังไง'].map((t) => `<button>${t}</button>`).join('');
  }
}

/* ---------- routing & events ---------- */
function route() {
  const h = location.hash.slice(1).split('/');
  $$('.modal-wrap').forEach((x) => x.remove());
  if (h[0] === 'o' && h[1]) openOrder(h[1], h[2]);
  else if (h[0] === 'q' && h[1]) openQueue(h[1], h[2]);
}
window.addEventListener('hashchange', route);
$('#menu').addEventListener('click', onCard); $('#reco').addEventListener('click', onCard);
function onCard(e) { const b = e.target.closest('button[data-a]'); if (!b) return; changeQty(b.closest('[data-id]').dataset.id, b.dataset.a === '+' ? 1 : -1); }
$('#cats').addEventListener('click', (e) => { const c = e.target.closest('[data-c]'); if (!c) return; S.cat = c.dataset.c; renderCats(); renderMenu(); });
$('#q').addEventListener('input', (e) => { S.q = e.target.value; renderMenu(); });
$('#cartbar').onclick = () => { if (!S.shop.is_open) return toast('ร้านปิดรับออเดอร์อยู่ตอนนี้', 'bad'); openCart(); };
$('#chan').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ch]'); if (!b) return;
  if (b.dataset.ch === 'queue') return openQueueForm();
  if (b.dataset.ch === 'dine_in') return toast('ทานที่ร้าน: สแกน QR ที่โต๊ะเพื่อสั่งได้เลย');
  S.ch = b.dataset.ch; $$('#chan button').forEach((x) => x.classList.toggle('on', x === b));
  toast(b.dataset.ch === 'delivery' ? `เดลิเวอรี · ค่าส่ง ${baht(S.shop.delivery_fee)}` : 'สั่งแล้วมารับที่ร้าน'); $('#menu-sec').scrollIntoView({ behavior: 'smooth' });
});
$('#btn-myorders').onclick = openMyOrders;
$('#cta-queue').onclick = openQueueForm;
$('#cta-chat').onclick = () => { if ($('#chat').classList.contains('hide')) openChat(); };
$('#float-deal').onclick = (e) => { changeQty(e.currentTarget.dataset.id, 1); toast('เพิ่มลงตะกร้าแล้ว', 'ok'); };
$('#fab').onclick = openChat; $('#chat-x').onclick = () => $('#chat').classList.add('hide');
$('#chat-f').onsubmit = (e) => { e.preventDefault(); const v = $('#chat-in').value; $('#chat-in').value = ''; sendChat(v); };
$('#quick').addEventListener('click', (e) => e.target.tagName === 'BUTTON' && sendChat(e.target.textContent));
let taps = 0, tapT; $('#brand').onclick = () => { taps++; clearTimeout(tapT); tapT = setTimeout(() => (taps = 0), 1500); if (taps >= 5) location.href = '/admin.html'; };
if (location.hash === '#admin') location.href = '/admin.html';
load().catch((e) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errText(e), 'bad'));
