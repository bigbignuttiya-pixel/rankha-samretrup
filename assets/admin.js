/* ร้านค้าสำเร็จรูป — back office (POS, kitchen, orders, queue, menu, stock+OCR, members, staff, reports, audit, settings+LINE) */
const A = { me: null, shop: {}, menu: [], cats: [], ings: [], avail: new Map(), tab: null, chans: [], cart: {} };
const TABS = [
  ['pos', '🧾', 'POS ขายหน้าร้าน', ['owner', 'manager', 'cashier']],
  ['orders', '📋', 'ออเดอร์', ['owner', 'manager', 'cashier', 'kitchen']],
  ['kitchen', '👨‍🍳', 'จอครัว', ['owner', 'manager', 'cashier', 'kitchen']],
  ['queue', '🎫', 'คิว', ['owner', 'manager', 'cashier']],
  ['reports', '📊', 'รายงานยอดขาย', ['owner', 'manager']],
  ['menu', '🍢', 'เมนู & สูตร', ['owner', 'manager']],
  ['stock', '📦', 'สต็อก + OCR', ['owner', 'manager']],
  ['members', '⭐', 'สมาชิก & รีวิว', ['owner', 'manager']],
  ['staff', '🧑‍💼', 'พนักงาน & ลงเวลา', ['owner', 'manager', 'cashier', 'kitchen']],
  ['audit', '🛡️', 'Audit Log', ['owner', 'manager']],
  ['settings', '⚙️', 'ตั้งค่า & LINE', ['owner', 'manager']],
];
const ROLE = { owner: 'เจ้าของร้าน', manager: 'ผู้จัดการ', cashier: 'แคชเชียร์', kitchen: 'ครัว' };
const isAdm = () => ['owner', 'manager'].includes(A.me?.role);
const main = () => $('#main');
const head = (title, right = '') => `<div class="topbar"><h2 style="margin:0">${title}</h2><div class="row">${right}</div></div>`;
const sw = (id, on, attrs = '') => `<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${attrs}><span></span></label>`;
const today = () => bkkDate();
const dayRange = (from, to) => [new Date(from + 'T00:00:00+07:00').toISOString(), new Date(to + 'T23:59:59.999+07:00').toISOString()];
let rtChannel = null, timers = [];

/* ================= auth ================= */
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin();
  const { data: me } = await sb.from('staff').select('*').eq('id', session.user.id).maybeSingle();
  if (!me || !me.active) {
    $('#login').classList.remove('hide'); $('#app').classList.add('hide');
    $('#first-hint').innerHTML = `บัญชี ${esc(session.user.email)} ยังไม่ได้รับสิทธิ์พนักงาน ให้เจ้าของร้านเพิ่มในเมนูพนักงาน <button class="btn sm ghost" id="lo">ออกจากระบบ</button>`;
    $('#lo').onclick = () => sb.auth.signOut().then(() => location.reload());
    return;
  }
  A.me = me;
  $('#login').classList.add('hide'); $('#app').classList.remove('hide');
  await loadBase();
  renderSide();
  go(location.hash.slice(1) || (me.role === 'kitchen' ? 'kitchen' : 'pos'));
  startRealtime();
}
async function showLogin() {
  $('#login').classList.remove('hide'); $('#app').classList.add('hide');
  const { data: hasOwner } = await sb.rpc('has_owner');
  if (!hasOwner) {
    $('#first-hint').innerHTML = '<b>ยังไม่มีเจ้าของร้าน</b> — ใส่อีเมลและตั้งรหัสผ่าน (8 ตัวขึ้นไป) แล้วกด <button type="button" class="btn sm teal" id="signup">สร้างบัญชีเจ้าของร้าน</button>';
    $('#signup').onclick = async () => {
      const email = $('#l-email').value.trim(), password = $('#l-pass').value;
      if (!email || password.length < 8) return toast('ใส่อีเมล และรหัสผ่านอย่างน้อย 8 ตัว', 'bad');
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name: 'เจ้าของร้าน' }, emailRedirectTo: location.origin + '/admin.html' } });
      if (error) return toast(error.message, 'bad');
      if (data.session) return boot();
      $('#first-hint').innerHTML = '✅ สร้างบัญชีแล้ว กรุณากดลิงก์ยืนยันในอีเมล แล้วกลับมาเข้าสู่ระบบ';
    };
  }
}
$('#login-f').onsubmit = async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.signInWithPassword({ email: $('#l-email').value.trim(), password: $('#l-pass').value });
  if (error) return toast(error.message.includes('confirm') ? 'ยังไม่ได้ยืนยันอีเมล' : 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'bad');
  boot();
};

async function loadBase() {
  const [s, m, c, i, a] = await Promise.all([
    sb.from('shop_info').select('*').eq('id', 1).single(),
    sb.from('menu_items').select('*').order('sort'),
    sb.from('categories').select('*').order('sort'),
    sb.from('ingredients').select('*').order('name'),
    sb.rpc('menu_availability'),
  ]);
  A.shop = s.data || {}; A.menu = m.data || []; A.cats = c.data || []; A.ings = i.data || [];
  A.avail = new Map((a.data || []).map((x) => [x.menu_id, x.portions]));
}

function renderSide() {
  const tabs = TABS.filter((t) => t[3].includes(A.me.role));
  $('#side').innerHTML = `<div class="brand">${A.shop.logo_url ? `<img class="logo" src="${esc(A.shop.logo_url)}" alt="" style="object-fit:cover">` : '<div class="logo">🍢</div>'}<div>${esc(A.shop.name)}<div class="small muted" style="font-weight:400">${esc(A.me.name)} · ${ROLE[A.me.role]}</div></div></div>
    ${tabs.map(([k, i, n]) => `<button class="tab" data-t="${k}">${i} ${n}${k === 'orders' ? '<span class="n hide" id="n-orders"></span>' : ''}</button>`).join('')}
    <button class="tab" id="to-shop">🏪 ดูหน้าร้าน</button><button class="tab" id="logout">🚪 ออกจากระบบ</button>`;
  $('#side').onclick = (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    if (b.id === 'logout') return sb.auth.signOut().then(() => location.reload());
    if (b.id === 'to-shop') return window.open('/', '_blank');
    go(b.dataset.t);
  };
}
function go(tab) {
  const allowed = TABS.find((t) => t[0] === tab && t[3].includes(A.me.role));
  if (!allowed) tab = A.me.role === 'kitchen' ? 'kitchen' : 'pos';
  A.tab = tab; history.replaceState(null, '', '#' + tab);
  timers.forEach(clearInterval); timers = [];
  if (A.cleanup) { A.cleanup(); A.cleanup = null; }
  $$('#side .tab').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
  const old = main(), fresh = old.cloneNode(false); old.replaceWith(fresh); // drop listeners of the previous tab
  main().innerHTML = '<p class="muted pulse">กำลังโหลด…</p>';
  ({ pos: tPos, orders: tOrders, kitchen: tKitchen, queue: tQueue, reports: tReports, menu: tMenu, stock: tStock, members: tMembers, staff: tStaff, audit: tAudit, settings: tSettings })[tab]()
    .catch((e) => { main().innerHTML = `<div class="card">เกิดข้อผิดพลาด: ${esc(errText(e))}</div>`; });
}

/* realtime: new online orders beep + refresh current view */
function beep() {
  try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.15; o.start(); setTimeout(() => { o.frequency.value = 1320; }, 150); setTimeout(() => { o.stop(); c.close(); }, 350); } catch (_) { /* no audio */ }
}
function startRealtime() {
  if (rtChannel) sb.removeChannel(rtChannel);
  let debounce;
  rtChannel = sb.channel('pd-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (p) => {
      if (p.eventType === 'INSERT' && p.new.channel !== 'pos') { beep(); toast(`🛎️ ออเดอร์ใหม่ #${p.new.daily_no} (${CH[p.new.channel]})`, 'ok'); }
      if (p.eventType === 'UPDATE' && p.new.pay_status === 'pending' && p.old?.pay_status !== 'pending') { beep(); toast(`🧾 ลูกค้าส่งสลิป #${p.new.daily_no}`, 'ok'); }
      clearTimeout(debounce); debounce = setTimeout(() => ['orders', 'kitchen'].includes(A.tab) && go(A.tab), 600);
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'queue_bookings' }, (p) => {
      beep(); toast(`🎫 จองคิวใหม่ คิวที่ ${p.new.queue_no}`, 'ok'); if (A.tab === 'queue') go('queue');
    })
    .subscribe();
}

/* ================= receipts ================= */
async function printReceipt(id) {
  const { data: o } = await sb.from('orders').select('*, order_items(*)').eq('id', id).single();
  const s = A.shop;
  $('#print').innerHTML = `<div class="receipt"><div class="c"><b style="font-size:16px">${esc(s.name)}</b><br>${esc(s.address || '')}${s.phone ? '<br>โทร ' + esc(s.phone) : ''}</div><hr>
    บิล #${o.daily_no} · ${CH[o.channel]}${o.table_no ? ' โต๊ะ ' + esc(o.table_no) : ''}<br>${dateTH(o.created_at)}<hr>
    ${o.order_items.map((i) => `<div class="row between"><span>${esc(i.name)} x${i.qty}</span><span>${num(i.price * i.qty, 2)}</span></div>`).join('')}<hr>
    <div class="row between"><span>รวม</span><span>${num(o.subtotal, 2)}</span></div>
    ${+o.delivery_fee ? `<div class="row between"><span>ค่าส่ง</span><span>${num(o.delivery_fee, 2)}</span></div>` : ''}
    ${+o.discount ? `<div class="row between"><span>ส่วนลด</span><span>-${num(o.discount, 2)}</span></div>` : ''}
    ${o.points_used ? `<div class="row between"><span>ใช้แต้ม ${o.points_used}</span><span>-${num(o.points_used * s.point_value, 2)}</span></div>` : ''}
    <div class="row between" style="font-size:16px"><b>สุทธิ</b><b>${num(o.total, 2)}</b></div>
    ${o.cash_received ? `<div class="row between"><span>รับเงิน</span><span>${num(o.cash_received, 2)}</span></div><div class="row between"><span>เงินทอน</span><span>${num(o.cash_received - o.total, 2)}</span></div>` : ''}
    <div>ชำระ: ${PM[o.pay_method]} · ${PS[o.pay_status]}</div>${o.points_awarded ? `<div>ได้รับแต้ม ${o.points_awarded}</div>` : ''}<hr>
    <div class="c">ขอบคุณที่อุดหนุน 🙏<br>สั่งออนไลน์: ${esc(location.host)}</div></div>`;
  setTimeout(() => window.print(), 100);
}

/* ================= POS ================= */
async function tPos() {
  await loadBase();
  const cats = [{ id: 'all', name: 'ทั้งหมด' }, ...A.cats.filter((c) => c.active)];
  let cat = 'all', q = '';
  A.pos = A.pos || { ch: 'pos', table: '', phone: '', member: null, pts: 0, disc: 0 };
  main().innerHTML = head('🧾 POS ขายหน้าร้าน', `<span class="badge">${esc(A.me.name)}</span>`) + `
  <div class="pos">
    <div>
      <div class="chips" id="pc" style="position:static;padding-top:0"></div>
      <input class="inp" id="pq" placeholder="🔎 ค้นหาเมนู" style="margin-bottom:10px">
      <div class="grid" id="pg"></div>
    </div>
    <div class="card ticket" id="tk"></div>
  </div>`;
  const drawGrid = () => {
    $('#pc').innerHTML = cats.map((c) => `<button class="chip ${cat === c.id ? 'on' : ''}" data-c="${c.id}">${esc(c.name)}</button>`).join('');
    const list = A.menu.filter((m) => m.active && (cat === 'all' || m.cat === cat) && (!q || m.name.includes(q)));
    $('#pg').innerHTML = list.map((m) => {
      const left = A.avail.has(m.id) ? A.avail.get(m.id) : null, out = m.sold_out || left === 0;
      return `<button class="pitem ${out ? 'out' : ''}" data-id="${m.id}"><div class="nm">${esc(m.name)}</div><b>${baht(m.price)}</b>${left != null && left <= 5 ? `<div class="small" style="color:var(--warn)">เหลือ ${left}</div>` : ''}${A.cart[m.id] ? `<span class="badge red" style="float:right">${A.cart[m.id]}</span>` : ''}</button>`;
    }).join('');
  };
  const lines = () => Object.entries(A.cart).map(([id, qty]) => ({ m: A.menu.find((x) => x.id == id), qty })).filter((l) => l.m);
  const calc = () => {
    const sub = lines().reduce((a, l) => a + l.m.price * l.qty, 0);
    const ptsVal = (A.pos.pts || 0) * A.shop.point_value;
    return { sub, ptsVal, total: Math.max(0, sub - (A.pos.disc || 0) - ptsVal) };
  };
  const drawTicket = () => {
    const c = calc(), P = A.pos;
    $('#tk').innerHTML = `
      <div class="row" style="gap:6px">${[['pos', '🛍️ กลับบ้าน'], ['dine_in', '🍽️ ทานที่ร้าน']].map(([k, t]) => `<button class="btn sm ${P.ch === k ? '' : 'ghost'}" data-ch="${k}">${t}</button>`).join('')}
        ${P.ch === 'dine_in' ? `<select id="tb" style="width:auto;padding:7px">${Array.from({ length: A.shop.tables_count }, (_, i) => `<option ${P.table == i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>` : ''}</div>
      <div style="max-height:38vh;overflow:auto;margin:10px 0">${lines().length ? lines().map((l) => `<div class="line-item" data-id="${l.m.id}"><div class="grow"><b>${esc(l.m.name)}</b><div class="small muted">${baht(l.m.price)}</div></div>
        <div class="qtyc"><button data-a="-">−</button><b>${l.qty}</b><button data-a="+">+</button></div><b style="width:70px;text-align:right">${num(l.m.price * l.qty)}</b></div>`).join('') : '<p class="muted" style="text-align:center">แตะเมนูเพื่อเพิ่มลงบิล</p>'}</div>
      <div class="row"><input class="inp grow" id="mp" placeholder="เบอร์สมาชิก (สะสมแต้ม)" inputmode="tel" value="${esc(P.phone)}" style="flex:1"><button class="btn sm teal" id="mfind">ค้นหา</button></div>
      <div class="small" id="minfo" style="margin:4px 0;color:var(--teal)">${P.member ? `⭐ ${esc(P.member.name || 'สมาชิก')} · มี ${num(P.member.points)} แต้ม` : P.phone ? 'สมาชิกใหม่ — สมัครอัตโนมัติเมื่อชำระ' : ''}</div>
      ${P.member?.points ? `<div class="row"><span class="small">ใช้แต้ม</span><input class="inp" id="up" type="number" min="0" max="${P.member.points}" value="${P.pts || 0}" style="width:100px;padding:6px"><span class="small muted">= ${baht((P.pts || 0) * A.shop.point_value)}</span></div>` : ''}
      <div class="row" style="margin-top:6px"><span class="small">ส่วนลด (บาท)</span><input class="inp" id="dc" type="number" min="0" value="${P.disc || 0}" style="width:100px;padding:6px"></div>
      <div class="sum" style="margin-top:8px"><span>รวม</span><span>${baht(c.sub)}</span></div>
      ${c.sub !== c.total ? `<div class="sum"><span>ส่วนลด+แต้ม</span><span>-${baht(c.sub - c.total)}</span></div>` : ''}
      <div class="sum tot"><span>สุทธิ</span><span>${baht(c.total)}</span></div>
      <div class="row" style="margin-top:10px"><button class="btn ok grow" data-pay="cash">💵 เงินสด</button><button class="btn teal grow" data-pay="qr">📱 QR</button></div>
      <div class="row" style="margin-top:8px"><button class="btn ghost grow" data-pay="hold">🍳 ส่งครัว · จ่ายทีหลัง</button><button class="btn ghost" id="clr">ล้าง</button></div>`;
  };
  const redraw = () => { drawGrid(); drawTicket(); };
  redraw();
  $('#pc').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { cat = b.dataset.c; drawGrid(); } };
  $('#pq').oninput = (e) => { q = e.target.value.trim(); drawGrid(); };
  $('#pg').onclick = (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const id = b.dataset.id, left = A.avail.has(+id) ? A.avail.get(+id) : 999;
    if ((A.cart[id] || 0) + 1 > left) return toast('วัตถุดิบไม่พอสำหรับจำนวนนี้', 'bad');
    A.cart[id] = (A.cart[id] || 0) + 1; redraw();
  };
  $('#tk').onclick = async (e) => {
    const t = e.target;
    if (t.dataset.ch) { A.pos.ch = t.dataset.ch; if (t.dataset.ch === 'dine_in' && !A.pos.table) A.pos.table = '1'; return drawTicket(); }
    const qb = t.closest('button[data-a]');
    if (qb) { const id = qb.closest('[data-id]').dataset.id; A.cart[id] += qb.dataset.a === '+' ? 1 : -1; if (A.cart[id] <= 0) delete A.cart[id]; return redraw(); }
    if (t.id === 'clr') { A.cart = {}; A.pos = { ch: 'pos', table: '', phone: '', member: null, pts: 0, disc: 0 }; return redraw(); }
    if (t.id === 'mfind') {
      const ph = $('#mp').value.replace(/\D/g, ''); A.pos.phone = ph; A.pos.pts = 0;
      const { data } = await sb.from('members').select('*').eq('phone', ph).maybeSingle(); A.pos.member = data; return drawTicket();
    }
    if (t.dataset.pay) checkout(t.dataset.pay);
  };
  $('#tk').onchange = (e) => {
    if (e.target.id === 'tb') A.pos.table = e.target.value;
    if (e.target.id === 'dc') A.pos.disc = Math.max(0, +e.target.value || 0);
    if (e.target.id === 'up') A.pos.pts = Math.max(0, Math.min(+e.target.value || 0, A.pos.member?.points || 0));
    if (e.target.id === 'mp') { A.pos.phone = e.target.value.replace(/\D/g, ''); A.pos.member = null; }
    drawTicket();
  };
  async function checkout(kind) {
    if (!lines().length) return toast('ยังไม่มีรายการ', 'bad');
    const c = calc(), P = A.pos;
    const send = async (extra) => {
      const p = { channel: P.ch, table_no: P.ch === 'dine_in' ? P.table : null, phone: P.phone, name: P.member?.name || '', discount: P.disc, points_used: P.pts,
        items: lines().map((l) => ({ id: l.m.id, qty: l.qty })), ...extra };
      const { data, error } = await sb.rpc('pos_checkout', { p });
      if (error) { toast(errText(error), 'bad'); return null; }
      A.cart = {}; A.pos = { ch: 'pos', table: '', phone: '', member: null, pts: 0, disc: 0 };
      await loadBase(); redraw();
      return data;
    };
    if (kind === 'hold') { const d = await send({ paid: false, pay_method: 'cash' }); d && toast(`ส่งครัวแล้ว บิล #${d.no}`, 'ok'); return; }
    if (kind === 'cash') {
      const m = modal(`<h3>💵 รับเงินสด</h3><div class="sum tot"><span>ยอดชำระ</span><span>${baht(c.total)}</span></div>
        <label>รับเงินมา</label><input class="inp big" id="rc" type="number" inputmode="decimal" value="${c.total}">
        <div class="row" style="margin:8px 0">${[c.total, 100, 500, 1000].map((v) => `<button class="btn sm ghost" data-v="${v}">${v === c.total ? 'พอดี' : num(v)}</button>`).join('')}</div>
        <div class="sum big"><span>เงินทอน</span><b id="chg">0 ฿</b></div>
        <button class="btn ok block" id="cf" style="margin-top:12px;padding:14px">ยืนยันรับเงิน & พิมพ์ใบเสร็จ</button>`);
      const upd = () => { const ch = (+$('#rc', m).value || 0) - c.total; $('#chg', m).textContent = baht(Math.max(0, ch)); $('#cf', m).disabled = ch < 0; };
      $$('[data-v]', m).forEach((b) => b.onclick = () => { $('#rc', m).value = b.dataset.v; upd(); }); $('#rc', m).oninput = upd; upd();
      $('#cf', m).onclick = async () => { $('#cf', m).disabled = true; const d = await send({ paid: true, pay_method: 'cash', cash_received: +$('#rc', m).value }); m.remove(); if (d) { toast(`ชำระแล้ว บิล #${d.no}`, 'ok'); printReceipt(d.id); } };
    }
    if (kind === 'qr') {
      const m = modal(`<h3 style="text-align:center">📱 สแกนจ่าย</h3>${promptpayBlock(A.shop.promptpay, c.total, A.shop.name)}
        <button class="btn ok block" id="qok" style="padding:14px">✅ ได้รับเงินแล้ว (ตรวจในแอปธนาคาร)</button>
        <button class="btn ghost block" id="qpr" style="margin-top:8px">ได้รับเงินแล้ว & พิมพ์ใบเสร็จ</button>`);
      const fin = async (pr) => { const d = await send({ paid: true, pay_method: 'qr' }); m.remove(); if (d) { toast(`ชำระแล้ว บิล #${d.no}`, 'ok'); pr && printReceipt(d.id); } };
      $('#qok', m).onclick = () => fin(false); $('#qpr', m).onclick = () => fin(true);
    }
  }
}

/* ================= Orders ================= */
async function tOrders() {
  const st = A.oFilter || 'active';
  const d = A.oDate || today();
  const [f, t] = dayRange(d, d);
  const { data: list } = await sb.from('orders').select('*, order_items(name,qty,price,note)').gte('created_at', f).lte('created_at', t).order('created_at', { ascending: false });
  const filt = (list || []).filter((o) => st === 'all' || (st === 'active' ? !['done', 'cancelled'].includes(o.status) || o.pay_status !== 'paid' && o.status !== 'cancelled' : st === 'unpaid' ? o.pay_status !== 'paid' && o.status !== 'cancelled' : o.status === st));
  const pend = (list || []).filter((o) => o.pay_status === 'pending').length;
  const n = $('#n-orders'); if (n) { n.textContent = pend; n.classList.toggle('hide', !pend); }
  main().innerHTML = head('📋 ออเดอร์', `<input type="date" class="inp" id="od" value="${d}" style="width:auto">`) +
    `<div class="chips" style="position:static;padding-top:0">${[['active', 'ยังไม่จบ'], ['unpaid', 'ค้างชำระ'], ['done', 'เสร็จแล้ว'], ['cancelled', 'ยกเลิก'], ['all', 'ทั้งหมด']].map(([k, v]) => `<button class="chip ${st === k ? 'on' : ''}" data-f="${k}">${v}</button>`).join('')}</div>` +
    (filt.length ? filt.map(orderCard).join('') : '<div class="card muted">ไม่มีออเดอร์</div>');
  $('#od').onchange = (e) => { A.oDate = e.target.value; go('orders'); };
  main().onclick = async (e) => {
    const f = e.target.closest('[data-f]'); if (f) { A.oFilter = f.dataset.f; return go('orders'); }
    const b = e.target.closest('[data-act]'); if (!b) return;
    await orderAction(b.dataset.act, +b.closest('[data-oid]').dataset.oid, list.find((o) => o.id == b.closest('[data-oid]').dataset.oid));
  };
}
function nextStatus(o) {
  return { new: ['accepted', 'รับออเดอร์'], accepted: ['cooking', 'เริ่มทำ'], cooking: ['ready', 'ทำเสร็จ'], ready: o.channel === 'delivery' ? ['delivering', 'ออกไปส่ง'] : ['done', 'ส่งมอบแล้ว'], delivering: ['done', 'ส่งถึงแล้ว'] }[o.status];
}
function orderCard(o) {
  const nx = nextStatus(o);
  const payCls = o.pay_status === 'paid' ? 'ok' : o.pay_status === 'pending' ? 'warn' : 'red';
  return `<div class="ocard" data-oid="${o.id}">
    <div class="row between"><div><b style="font:700 18px Prompt">#${o.daily_no}</b> <span class="badge">${CH[o.channel]}${o.table_no ? ' · โต๊ะ ' + esc(o.table_no) : ''}</span> <span class="small muted">${timeTH(o.created_at)}</span></div>
      <div><span class="badge ${o.status === 'cancelled' ? 'red' : 'gray'}">${ST[o.status]}</span> <span class="badge ${payCls}">${PS[o.pay_status]} · ${PM[o.pay_method]}</span></div></div>
    ${o.cust_name || o.cust_phone ? `<div class="small">👤 ${esc(o.cust_name || '')} ${o.cust_phone ? `<a href="tel:${esc(o.cust_phone)}">${esc(o.cust_phone)}</a>` : ''}</div>` : ''}
    ${o.address ? `<div class="small">📍 ${esc(o.address)} ${o.lat ? `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${o.lat},${o.lng}">แผนที่</a>` : ''}</div>` : ''}
    <div class="small" style="margin:6px 0">${o.order_items.map((i) => `${esc(i.name)} ×${i.qty}${i.note ? ` <i class="muted">(${esc(i.note)})</i>` : ''}`).join(' · ')}</div>
    ${o.note ? `<div class="small">📝 ${esc(o.note)}</div>` : ''}
    ${o.slip_check ? `<div class="small">${o.slip_check.ok ? '✅ ตรวจสลิปผ่าน' : '⚠️ ตรวจสลิปอัตโนมัติไม่ผ่าน: ' + esc(o.slip_check.message || '')}</div>` : ''}
    <div class="row between" style="margin-top:8px"><b style="font:700 18px Prompt;color:var(--red)">${baht(o.total)}</b>
      <div class="row" style="gap:6px">
        ${o.status !== 'cancelled' && nx ? `<button class="btn sm teal" data-act="st:${nx[0]}">${nx[1]}</button>` : ''}
        ${o.slip_path ? '<button class="btn sm ghost" data-act="slip">ดูสลิป</button>' : ''}
        ${o.status !== 'cancelled' && o.pay_status !== 'paid' ? '<button class="btn sm ok" data-act="pay">รับชำระ</button>' : ''}
        <button class="btn sm ghost" data-act="print">พิมพ์</button>
        ${o.status !== 'cancelled' ? '<button class="btn sm ghost" data-act="cancel" style="color:var(--bad)">ยกเลิก</button>' : ''}
      </div></div></div>`;
}
async function orderAction(act, id, o) {
  if (act.startsWith('st:')) {
    const { error } = await sb.from('orders').update({ status: act.slice(3) }).eq('id', id);
    if (error) return toast(errText(error), 'bad');
    return go(A.tab);
  }
  if (act === 'print') return printReceipt(id);
  if (act === 'slip') {
    const { data } = await sb.storage.from('slips').createSignedUrl(o.slip_path, 600);
    const m = modal(`<h3>สลิป #${o.daily_no} · ยอด ${baht(o.total)}</h3><img src="${data?.signedUrl}" style="width:100%;border-radius:12px">
      ${o.pay_status !== 'paid' ? '<div class="row" style="margin-top:10px"><button class="btn ok grow" id="sok">✅ ยอดถูกต้อง ยืนยันชำระ</button><button class="btn ghost" id="sbad">สลิปไม่ถูกต้อง</button></div>' : ''}`);
    $('#sok', m) && ($('#sok', m).onclick = async () => { await sb.from('orders').update({ pay_status: 'paid', pay_method: 'qr' }).eq('id', id); m.remove(); toast('ยืนยันชำระแล้ว', 'ok'); go(A.tab); });
    $('#sbad', m) && ($('#sbad', m).onclick = async () => { await sb.from('orders').update({ pay_status: 'unpaid' }).eq('id', id); m.remove(); go(A.tab); });
    return;
  }
  if (act === 'pay') {
    const m = modal(`<h3>รับชำระบิล #${o.daily_no}</h3><div class="sum tot"><span>ยอด</span><span>${baht(o.total)}</span></div>
      <div class="row" style="margin-top:12px"><button class="btn ok grow" data-m="cash">💵 เงินสด</button><button class="btn teal grow" data-m="qr">📱 QR</button></div><div id="pqr"></div>`);
    m.onclick = async (e) => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'qr' && !$('#pqr', m).innerHTML) { $('#pqr', m).innerHTML = promptpayBlock(A.shop.promptpay, o.total, A.shop.name) + '<button class="btn ok block" data-m="qr2">ได้รับเงินแล้ว</button>'; return; }
      const { error } = await sb.from('orders').update({ pay_status: 'paid', pay_method: b.dataset.m === 'cash' ? 'cash' : 'qr' }).eq('id', id);
      if (error) return toast(errText(error), 'bad');
      m.remove(); toast('ชำระแล้ว', 'ok'); go(A.tab);
    };
    return;
  }
  if (act === 'cancel') {
    const why = await confirmBox(`ยกเลิกบิล #${o.daily_no} (${baht(o.total)})? ระบบจะคืนสต็อก และบันทึกใน Audit Log`, 'ยกเลิกบิล', true);
    if (!why) return;
    const { error } = await sb.from('orders').update({ status: 'cancelled', cancel_reason: why, pay_status: o.pay_status === 'paid' ? 'refunded' : o.pay_status }).eq('id', id);
    if (error) return toast(errText(error), 'bad');
    toast('ยกเลิกแล้ว'); go(A.tab);
  }
}

/* ================= Kitchen ================= */
async function tKitchen() {
  const [f] = dayRange(bkkDate(new Date(Date.now() - 86400e3)), today());
  const { data } = await sb.from('orders').select('*, order_items(name,qty,note)').in('status', ['new', 'accepted', 'cooking', 'ready']).gte('created_at', f).order('created_at');
  const list = data || [];
  const mins = (iso) => Math.floor((Date.now() - new Date(iso)) / 60000);
  main().innerHTML = head('👨‍🍳 จอครัว', `<span class="badge">${list.length} ออเดอร์</span><button class="btn sm ghost" id="fs">เต็มจอ</button>`) +
    (list.length ? `<div class="kds">${list.map((o) => {
      const nx = { new: ['cooking', '🔥 เริ่มทำ'], accepted: ['cooking', '🔥 เริ่มทำ'], cooking: ['ready', '✅ เสร็จแล้ว'], ready: [o.channel === 'delivery' ? 'delivering' : 'done', o.channel === 'delivery' ? '🛵 ออกส่ง' : '🍽️ เสิร์ฟแล้ว'] }[o.status];
      const late = mins(o.created_at) >= 20;
      return `<div class="kcard ${o.status}" data-oid="${o.id}"><div class="h"><b style="font:700 20px Prompt">#${o.daily_no}</b><span>${CH[o.channel]}${o.table_no ? ' · โต๊ะ ' + esc(o.table_no) : ''}</span><span class="badge ${late ? 'red' : 'gray'}">${mins(o.created_at)} นาที</span></div>
        <ul>${o.order_items.map((i) => `<li><b>${i.qty}×</b> ${esc(i.name)}${i.note ? `<div class="small" style="color:var(--red)">${esc(i.note)}</div>` : ''}</li>`).join('')}</ul>
        ${o.note ? `<div class="small" style="padding:0 12px">📝 ${esc(o.note)}</div>` : ''}
        <div class="f"><button class="btn block ${o.status === 'cooking' ? 'ok' : o.status === 'ready' ? 'teal' : ''}" data-act="st:${nx[0]}">${nx[1]}</button></div></div>`;
    }).join('')}</div>` : '<div class="card" style="text-align:center;padding:40px"><div style="font-size:48px">🎉</div>ไม่มีออเดอร์ค้าง</div>');
  $('#fs').onclick = () => document.documentElement.requestFullscreen?.();
  main().onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) orderAction(b.dataset.act, +b.closest('[data-oid]').dataset.oid); };
  timers.push(setInterval(() => A.tab === 'kitchen' && go('kitchen'), 60000));
}

/* ================= Queue ================= */
async function tQueue() {
  const d = A.qDate || today();
  const { data } = await sb.from('queue_bookings').select('*').eq('book_date', d).order('queue_no');
  const list = data || [];
  const waiting = list.filter((q) => q.status === 'waiting');
  const SQ = { waiting: ['รอ', 'warn'], called: ['เรียกแล้ว', 'ok'], seated: ['ได้โต๊ะ', 'gray'], cancelled: ['ยกเลิก', 'red'], noshow: ['ไม่มา', 'red'] };
  main().innerHTML = head('🎫 คิว', `<input type="date" class="inp" id="qd" value="${d}" style="width:auto">${waiting.length ? `<button class="btn" id="qnext">📣 เรียกคิวถัดไป (${waiting[0].queue_no})</button>` : ''}`) +
    `<div class="kpis" style="margin-bottom:12px"><div class="kpi"><div class="v">${waiting.length}</div><div class="l">รอเรียก</div></div><div class="kpi"><div class="v">${list.filter((q) => q.status === 'seated').length}</div><div class="l">ได้โต๊ะแล้ว</div></div><div class="kpi"><div class="v">${list.reduce((a, q) => a + (q.status === 'waiting' ? q.people : 0), 0)}</div><div class="l">คนที่รอ</div></div></div>` +
    `<div class="tbl-wrap"><table class="t"><tr><th>คิว</th><th>ชื่อ</th><th>คน</th><th>เวลา</th><th>สถานะ</th><th></th></tr>${list.map((q) => `<tr data-qid="${q.id}"><td><b style="font:700 18px Prompt">${q.queue_no}</b></td><td>${esc(q.name)}<div class="small"><a href="tel:${esc(q.phone)}">${esc(q.phone)}</a>${q.note ? ' · ' + esc(q.note) : ''}</div></td><td>${q.people}</td><td>${esc(q.book_time || '-')}</td>
      <td><span class="badge ${SQ[q.status][1]}">${SQ[q.status][0]}</span></td><td class="row" style="gap:4px">${['waiting', 'called'].includes(q.status) ? `<button class="btn sm teal" data-s="called">เรียก</button><button class="btn sm ok" data-s="seated">ได้โต๊ะ</button><button class="btn sm ghost" data-s="noshow">ไม่มา</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">ไม่มีคิว</td></tr>'}</table></div>`;
  $('#qd').onchange = (e) => { A.qDate = e.target.value; go('queue'); };
  $('#qnext') && ($('#qnext').onclick = async () => { await sb.from('queue_bookings').update({ status: 'called' }).eq('id', waiting[0].id); toast(`เรียกคิว ${waiting[0].queue_no} — ${waiting[0].name}`, 'ok'); go('queue'); });
  main().onclick = async (e) => { const b = e.target.closest('[data-s]'); if (!b) return; await sb.from('queue_bookings').update({ status: b.dataset.s }).eq('id', b.closest('[data-qid]').dataset.qid); go('queue'); };
}

/* ================= Reports ================= */
async function tReports() {
  const r0 = A.rRange || { from: today(), to: today(), k: 'today' };
  const { data: r, error } = await sb.rpc('sales_report', { p_from: r0.from, p_to: r0.to });
  if (error) throw error;
  const { data: inv } = await sb.from('ingredients').select('stock,cost_per_unit,low_level');
  const invVal = (inv || []).reduce((a, i) => a + Math.max(0, i.stock) * i.cost_per_unit, 0);
  const low = (inv || []).filter((i) => i.low_level > 0 && i.stock <= i.low_level).length;
  const profit = r.sales - r.cost, avg = r.bills ? r.sales / r.bills : 0;
  const pre = (k) => { const t = today(); if (k === 'today') return { from: t, to: t }; if (k === 'yest') { const y = bkkDate(new Date(Date.now() - 864e5)); return { from: y, to: y }; } if (k === '7d') return { from: bkkDate(new Date(Date.now() - 6 * 864e5)), to: t }; if (k === 'month') return { from: t.slice(0, 8) + '01', to: t }; };
  const maxDay = Math.max(1, ...r.by_day.map((d) => +d.s)), maxH = Math.max(1, ...Object.values(r.by_hour).map(Number));
  const hbars = (obj, map) => { const tot = Object.values(obj).reduce((a, b) => a + +b, 0) || 1; return Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div style="margin:8px 0"><div class="row between small"><span>${map[k] || k}</span><b>${baht(v)} · ${(v / tot * 100).toFixed(0)}%</b></div><div class="hbar"><i style="width:${v / tot * 100}%"></i></div></div>`).join('') || '<p class="muted small">ไม่มีข้อมูล</p>'; };
  main().innerHTML = head('📊 รายงานยอดขาย', `${[['today', 'วันนี้'], ['yest', 'เมื่อวาน'], ['7d', '7 วัน'], ['month', 'เดือนนี้']].map(([k, v]) => `<button class="btn sm ${r0.k === k ? '' : 'ghost'}" data-k="${k}">${v}</button>`).join('')}
    <input type="date" class="inp" id="rf" value="${r0.from}" style="width:auto;padding:6px"><input type="date" class="inp" id="rt" value="${r0.to}" style="width:auto;padding:6px"><button class="btn sm teal" id="csv">⬇ CSV</button>`) + `
    <div class="kpis">
      <div class="kpi"><div class="l">ยอดขาย</div><div class="v" style="color:var(--red)">${baht(r.sales)}</div></div>
      <div class="kpi"><div class="l">จำนวนบิล</div><div class="v">${num(r.bills)}</div></div>
      <div class="kpi"><div class="l">เฉลี่ย/บิล</div><div class="v">${baht(avg)}</div></div>
      <div class="kpi"><div class="l">ต้นทุนวัตถุดิบ</div><div class="v">${baht(r.cost)}</div></div>
      <div class="kpi"><div class="l">กำไรขั้นต้น</div><div class="v" style="color:var(--ok)">${baht(profit)}</div><div class="small muted">${r.sales ? (profit / r.sales * 100).toFixed(1) : 0}%</div></div>
      <div class="kpi"><div class="l">ส่วนลด/แต้ม</div><div class="v">${baht(r.discount)}</div></div>
      <div class="kpi"><div class="l">ค้างชำระ</div><div class="v" style="color:var(--warn)">${baht(r.unpaid)}</div></div>
      <div class="kpi"><div class="l">มูลค่าสต็อก</div><div class="v">${baht(invVal)}</div>${low ? `<div class="small" style="color:var(--bad)">ใกล้หมด ${low} รายการ</div>` : ''}</div>
    </div>
    <div class="row" style="align-items:stretch;margin-top:12px">
      <div class="card grow" style="min-width:280px"><h4>ยอดรายวัน</h4><div class="bars" style="margin-bottom:22px">${r.by_day.map((d) => `<div class="bar" style="height:${d.s / maxDay * 100}%" title="${d.d}: ${baht(d.s)}"><span>${d.d.slice(5)}</span></div>`).join('') || '<p class="muted small">ไม่มีข้อมูล</p>'}</div></div>
      <div class="card grow" style="min-width:280px"><h4>ช่วงเวลาขายดี</h4><div class="bars" style="margin-bottom:22px">${Array.from({ length: 24 }, (_, h) => h).filter((h) => h >= 6 || r.by_hour[h]).map((h) => `<div class="bar" style="height:${(r.by_hour[h] || 0) / maxH * 100}%" title="${h}:00 ${baht(r.by_hour[h] || 0)}"><span>${h}</span></div>`).join('')}</div></div>
    </div>
    <div class="row" style="align-items:stretch;margin-top:12px">
      <div class="card grow" style="min-width:260px"><h4>แยกช่องทางขาย</h4>${hbars(r.by_channel, CH)}</div>
      <div class="card grow" style="min-width:260px"><h4>แยกวิธีชำระ</h4>${hbars(r.by_method, PM)}</div>
    </div>
    <div class="card" style="margin-top:12px"><h4>เมนูขายดี & กำไรต่อเมนู</h4><div class="tbl-wrap" style="box-shadow:none"><table class="t"><tr><th>เมนู</th><th class="num">จำนวน</th><th class="num">ยอดขาย</th><th class="num">ต้นทุน</th><th class="num">กำไร</th></tr>
      ${r.top.map((t) => `<tr><td>${esc(t.name)}</td><td class="num">${num(t.q)}</td><td class="num">${baht(t.s)}</td><td class="num">${baht(t.c)}</td><td class="num" style="color:var(--ok)">${baht(t.s - t.c)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ไม่มีข้อมูล</td></tr>'}</table></div>
      ${r.cancelled ? `<p class="small" style="color:var(--bad)">ยกเลิก ${r.cancelled} บิลในช่วงนี้ (ดูรายละเอียดใน Audit Log)</p>` : ''}</div>`;
  main().onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { A.rRange = { ...pre(b.dataset.k), k: b.dataset.k }; go('reports'); } };
  const cust = () => { A.rRange = { from: $('#rf').value, to: $('#rt').value, k: 'c' }; go('reports'); };
  $('#rf').onchange = cust; $('#rt').onchange = cust;
  $('#csv').onclick = async () => {
    const [f, t] = dayRange(r0.from, r0.to);
    const { data } = await sb.from('orders').select('daily_no,created_at,channel,table_no,cust_name,cust_phone,status,pay_status,pay_method,subtotal,discount,delivery_fee,points_used,total,cost_total').gte('created_at', f).lte('created_at', t).order('created_at');
    const cols = ['daily_no', 'created_at', 'channel', 'table_no', 'cust_name', 'cust_phone', 'status', 'pay_status', 'pay_method', 'subtotal', 'discount', 'delivery_fee', 'points_used', 'total', 'cost_total'];
    const csv = '﻿' + [cols.join(','), ...(data || []).map((o) => cols.map((c) => `"${String(c === 'created_at' ? dateTH(o[c]) : o[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `sales_${r0.from}_${r0.to}.csv`; a.click();
  };
}

/* ================= Menu & recipes ================= */
async function tMenu() {
  await loadBase();
  const { data: recs } = await sb.from('recipes').select('*');
  const costOf = (id) => (recs || []).filter((r) => r.menu_id === id).reduce((a, r) => a + r.qty * (A.ings.find((i) => i.id === r.ingredient_id)?.cost_per_unit || 0), 0);
  const catName = (id) => A.cats.find((c) => c.id === id)?.name || '-';
  main().innerHTML = head('🍢 เมนู & สูตร', '<button class="btn ghost" id="mc">หมวดหมู่</button><button class="btn" id="madd">+ เพิ่มเมนู</button>') +
    `<div class="tbl-wrap"><table class="t"><tr><th>เมนู</th><th>หมวด</th><th class="num">ราคา</th><th class="num">ต้นทุน</th><th class="num">กำไร%</th><th>เหลือทำได้</th><th>ขาย</th><th>หมด</th><th>แนะนำ</th><th></th></tr>
    ${A.menu.map((m) => { const c = costOf(m.id), left = A.avail.get(m.id); return `<tr data-mid="${m.id}"><td><b>${esc(m.name)}</b></td><td>${esc(catName(m.cat))}</td><td class="num">${baht(m.price)}</td><td class="num">${baht(c)}</td>
      <td class="num" style="color:${m.price && (m.price - c) / m.price < 0.5 ? 'var(--warn)' : 'var(--ok)'}">${m.price ? ((m.price - c) / m.price * 100).toFixed(0) : 0}%</td><td>${left == null ? '<span class="muted small">ไม่ผูกสูตร</span>' : left <= 5 ? `<span class="badge red">${left}</span>` : left}</td>
      <td>${sw('a' + m.id, m.active, 'data-f="active"')}</td><td>${sw('s' + m.id, m.sold_out, 'data-f="sold_out"')}</td><td>${sw('r' + m.id, m.recommended, 'data-f="recommended"')}</td><td><button class="btn sm ghost" data-e>แก้ไข/สูตร</button></td></tr>`; }).join('')}</table></div>`;
  main().onchange = async (e) => {
    const f = e.target.dataset.f; if (!f) return;
    const { error } = await sb.from('menu_items').update({ [f]: e.target.checked }).eq('id', e.target.closest('[data-mid]').dataset.mid);
    error ? toast(errText(error), 'bad') : toast('บันทึกแล้ว', 'ok');
  };
  main().onclick = (e) => {
    if (e.target.id === 'madd') return editMenu(null, recs);
    if (e.target.id === 'mc') return editCats();
    if (e.target.dataset.e !== undefined) editMenu(A.menu.find((m) => m.id == e.target.closest('[data-mid]').dataset.mid), recs);
  };
}
function editMenu(m, recs) {
  m = m || { name: '', price: 0, cat: A.cats[0]?.id, description: '', sort: 0, img_url: '' };
  let rows = (recs || []).filter((r) => r.menu_id === m.id).map((r) => ({ ...r }));
  const md = modal(`<h3>${m.id ? 'แก้ไขเมนู' : 'เพิ่มเมนู'}</h3>
    <label>ชื่อเมนู</label><input class="inp" id="e-name" value="${esc(m.name)}">
    <div class="row"><div class="grow"><label>ราคา</label><input class="inp" id="e-price" type="number" value="${m.price}"></div>
    <div class="grow"><label>หมวด</label><select id="e-cat">${A.cats.map((c) => `<option value="${c.id}" ${c.id === m.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div style="width:90px"><label>ลำดับ</label><input class="inp" id="e-sort" type="number" value="${m.sort}"></div></div>
    <label>คำอธิบาย</label><input class="inp" id="e-desc" value="${esc(m.description || '')}">
    <label>รูป</label><div class="row" id="e-imgrow">${m.img_url ? `<img src="${esc(m.img_url)}" style="width:64px;height:48px;object-fit:cover;border-radius:8px"><button class="btn sm ghost" id="e-imgdel" style="color:var(--bad)">ลบรูป</button>` : ''}<input type="file" accept="image/*" id="e-img"></div>
    <h4 style="margin-top:16px">สูตร (ตัดสต็อกอัตโนมัติต่อ 1 ที่)</h4><div id="rc"></div>
    <button class="btn sm ghost" id="radd">+ เพิ่มวัตถุดิบ</button>
    <div class="row between" style="margin-top:14px">${m.id ? '<button class="btn ghost" id="e-del" style="color:var(--bad)">ลบเมนู</button>' : '<span></span>'}<button class="btn" id="e-save">บันทึก</button></div>`, { wide: true });
  const drawR = () => {
    const cost = rows.reduce((a, r) => a + r.qty * (A.ings.find((i) => i.id == r.ingredient_id)?.cost_per_unit || 0), 0);
    $('#rc', md).innerHTML = rows.map((r, i) => `<div class="row" data-i="${i}" style="margin-bottom:6px"><select data-k="ingredient_id" style="flex:2">${A.ings.map((g) => `<option value="${g.id}" ${g.id == r.ingredient_id ? 'selected' : ''}>${esc(g.name)} (${esc(g.unit)})</option>`).join('')}</select>
      <input class="inp" data-k="qty" type="number" step="any" value="${r.qty}" style="flex:1"><button class="btn sm ghost" data-del>✕</button></div>`).join('') +
      `<div class="small muted">ต้นทุนต่อที่ ≈ <b>${baht(cost)}</b> · กำไร ${baht(($('#e-price', md)?.value || m.price) - cost)}</div>`;
  };
  drawR();
  let removeImg = false;
  $('#e-imgdel', md) && ($('#e-imgdel', md).onclick = () => { removeImg = true; $('#e-imgrow img', md)?.remove(); $('#e-imgdel', md).remove(); toast('จะลบรูปเมื่อกดบันทึก'); });
  $('#rc', md).onchange = (e) => { const i = e.target.closest('[data-i]').dataset.i; rows[i][e.target.dataset.k] = +e.target.value; drawR(); };
  $('#rc', md).onclick = (e) => { if (e.target.dataset.del !== undefined) { rows.splice(e.target.closest('[data-i]').dataset.i, 1); drawR(); } };
  $('#radd', md).onclick = () => { if (!A.ings.length) return toast('เพิ่มวัตถุดิบในหน้าสต็อกก่อน', 'bad'); rows.push({ ingredient_id: A.ings[0].id, qty: 1 }); drawR(); };
  $('#e-del', md) && ($('#e-del', md).onclick = async () => {
    if (!(await confirmBox(`ลบเมนู "${m.name}"? (ถ้าแค่หยุดขายชั่วคราว ให้ปิดสวิตช์ "ขาย" แทน)`, 'ลบถาวร'))) return;
    const { error } = await sb.from('menu_items').delete().eq('id', m.id); if (error) return toast(errText(error), 'bad');
    md.remove(); go('menu');
  });
  $('#e-save', md).onclick = async () => {
    const rec = { name: $('#e-name', md).value.trim(), price: +$('#e-price', md).value, cat: $('#e-cat', md).value, sort: +$('#e-sort', md).value, description: $('#e-desc', md).value };
    if (!rec.name) return toast('ใส่ชื่อเมนู', 'bad');
    const f = $('#e-img', md).files[0];
    if (removeImg && !f) rec.img_url = null;
    if (f) {
      const blob = await compressImage(f, 900, 0.82), path = `m${Date.now()}.jpg`;
      const up = await sb.storage.from('menu').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) return toast(up.error.message, 'bad');
      rec.img_url = sb.storage.from('menu').getPublicUrl(path).data.publicUrl;
    }
    let id = m.id;
    if (id) { const { error } = await sb.from('menu_items').update(rec).eq('id', id); if (error) return toast(errText(error), 'bad'); }
    else { const { data, error } = await sb.from('menu_items').insert(rec).select().single(); if (error) return toast(errText(error), 'bad'); id = data.id; }
    await sb.from('recipes').delete().eq('menu_id', id);
    const clean = Object.values(rows.filter((r) => r.qty > 0).reduce((a, r) => { a[r.ingredient_id] = { menu_id: id, ingredient_id: +r.ingredient_id, qty: (a[r.ingredient_id]?.qty || 0) + +r.qty }; return a; }, {}));
    if (clean.length) { const { error } = await sb.from('recipes').insert(clean); if (error) return toast(errText(error), 'bad'); }
    md.remove(); toast('บันทึกแล้ว', 'ok'); go('menu');
  };
}
function editCats() {
  const md = modal(`<h3>หมวดหมู่</h3><div id="cl">${A.cats.map((c) => `<div class="row" data-cid="${esc(c.id)}" style="margin-bottom:6px"><input class="inp" data-k="name" value="${esc(c.name)}" style="flex:2"><input class="inp" data-k="sort" type="number" value="${c.sort}" style="width:70px">${sw('c' + c.id, c.active, 'data-k="active"')}<button class="btn sm ghost" data-cdel style="color:var(--bad)">ลบ</button></div>`).join('')}</div>
    <p class="small muted">ปิดสวิตช์ = ซ่อนหมวดชั่วคราว · ลบ = ลบหมวดถาวร (เมนูในหมวดยังอยู่ แต่จะไม่มีหมวด)</p>
    <div class="row" style="margin-top:10px"><input class="inp" id="nc" placeholder="ชื่อหมวดใหม่" style="flex:1"><button class="btn" id="ncb">เพิ่ม</button></div>`);
  $('#cl', md).onchange = async (e) => {
    const k = e.target.dataset.k, id = e.target.closest('[data-cid]').dataset.cid;
    await sb.from('categories').update({ [k]: k === 'active' ? e.target.checked : k === 'sort' ? +e.target.value : e.target.value }).eq('id', id); toast('บันทึกแล้ว', 'ok');
  };
  $('#cl', md).onclick = async (e) => {
    if (e.target.dataset.cdel === undefined) return;
    const id = e.target.closest('[data-cid]').dataset.cid, c = A.cats.find((x) => x.id === id);
    const n = A.menu.filter((m) => m.cat === id).length;
    md.remove();
    if (!(await confirmBox(`ลบหมวด "${c.name}" ถาวร?${n ? ` (มี ${n} เมนูในหมวดนี้ เมนูจะยังอยู่แต่ไม่มีหมวด)` : ''}`, 'ลบหมวด'))) return editCats();
    const { error } = await sb.from('categories').delete().eq('id', id); if (error) toast(errText(error), 'bad'); else toast('ลบหมวดแล้ว', 'ok');
    await loadBase(); editCats(); if (A.tab === 'menu') go('menu');
  };
  $('#ncb', md).onclick = async () => {
    const name = $('#nc', md).value.trim(); if (!name) return;
    const { error } = await sb.from('categories').insert({ id: 'c' + Date.now().toString(36), name, sort: A.cats.length + 1 });
    if (error) return toast(errText(error), 'bad'); md.remove(); await loadBase(); editCats();
  };
}

/* ================= Stock + OCR ================= */
async function tStock() {
  await loadBase();
  const { data: pur } = await sb.from('purchases').select('*').order('created_at', { ascending: false }).limit(10);
  main().innerHTML = head('📦 สต็อกวัตถุดิบ', `<label class="btn teal">📷 รับของด้วย OCR<input type="file" accept="image/*" capture="environment" id="ocr" hidden></label><button class="btn ghost" id="pman">➕ รับของ (กรอกเอง)</button><button class="btn ghost" id="mv">ประวัติ</button><button class="btn" id="iadd">+ วัตถุดิบ</button>`) +
    `<div class="tbl-wrap"><table class="t"><tr><th>วัตถุดิบ</th><th class="num">คงเหลือ</th><th>หน่วย</th><th class="num">จุดเตือน</th><th class="num">ต้นทุน/หน่วย</th><th class="num">มูลค่า</th><th></th></tr>
    ${A.ings.map((i) => `<tr data-iid="${i.id}"><td><b>${esc(i.name)}</b> ${i.stock <= 0 ? '<span class="badge red">หมด</span>' : i.low_level > 0 && i.stock <= i.low_level ? '<span class="badge warn">ใกล้หมด</span>' : ''}</td>
      <td class="num"><b>${num(i.stock, 2)}</b></td><td>${esc(i.unit)}</td><td class="num">${num(i.low_level, 2)}</td><td class="num">${num(i.cost_per_unit, 4)}</td><td class="num">${baht(Math.max(0, i.stock) * i.cost_per_unit)}</td>
      <td class="row" style="gap:4px"><button class="btn sm teal" data-a="adjust">ปรับ</button><button class="btn sm ghost" data-a="waste">ของเสีย</button><button class="btn sm ghost" data-a="edit">แก้ไข</button></td></tr>`).join('')}</table></div>
    <h3 style="margin-top:20px">ใบรับของล่าสุด</h3>${(pur || []).map((p) => `<div class="ocard row between"><span><b>${esc(p.supplier || 'ไม่ระบุร้าน')}</b> <span class="small muted">${dateTH(p.created_at)} · ${(p.items || []).length} รายการ</span></span><b>${baht(p.total)}</b></div>`).join('') || '<p class="muted">ยังไม่มี</p>'}`;
  main().onclick = async (e) => {
    const t = e.target;
    if (t.id === 'iadd') return editIng({ name: '', unit: 'g', stock: 0, low_level: 0, cost_per_unit: 0 });
    if (t.id === 'pman') return purchaseForm({ supplier: '', items: [] });
    if (t.id === 'mv') return stockMoves();
    const a = t.dataset.a; if (!a) return;
    const ing = A.ings.find((i) => i.id == t.closest('[data-iid]').dataset.iid);
    if (a === 'edit') return editIng(ing);
    const md = modal(`<h3>${a === 'waste' ? 'ตัดของเสีย' : 'ปรับสต็อก'}: ${esc(ing.name)}</h3><p class="muted">คงเหลือ ${num(ing.stock, 2)} ${esc(ing.unit)}</p>
      <label>${a === 'waste' ? 'จำนวนที่เสีย' : 'เพิ่ม (+) หรือ ลด (−)'} (${esc(ing.unit)})</label><input class="inp" id="dq" type="number" step="any">
      ${a === 'adjust' ? `<label>หรือ ตั้งยอดคงเหลือจริงที่นับได้</label><input class="inp" id="dset" type="number" step="any">` : ''}
      <label>หมายเหตุ</label><input class="inp" id="dn"><button class="btn block" id="dok" style="margin-top:12px">บันทึก</button>`);
    $('#dok', md).onclick = async () => {
      let d = +$('#dq', md).value || 0;
      if (a === 'waste') d = -Math.abs(d);
      if ($('#dset', md)?.value !== '' && $('#dset', md)) d = +$('#dset', md).value - ing.stock;
      if (!d) return toast('ใส่จำนวน', 'bad');
      const { error } = await sb.rpc('adjust_stock', { p_id: ing.id, p_delta: d, p_reason: a, p_note: $('#dn', md).value });
      if (error) return toast(errText(error), 'bad'); md.remove(); toast('บันทึกแล้ว', 'ok'); go('stock');
    };
  };
  $('#ocr').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const wait = modal('<h3>📷 กำลังอ่านใบเสร็จด้วย AI…</h3><p class="muted pulse">ใช้เวลาประมาณ 5–15 วินาที</p>');
    try {
      const blob = await compressImage(f, 1600, 0.85);
      const path = `${Date.now()}.jpg`;
      await sb.storage.from('receipts').upload(path, blob, { contentType: 'image/jpeg' });
      const r = await fnCall('ai', { action: 'ocr', image: await blobToB64(blob), media_type: 'image/jpeg' });
      wait.remove(); purchaseForm({ ...r.data, image_path: path, raw_ocr: r.data });
    } catch (err) { wait.remove(); toast(errText(err), 'bad'); purchaseForm({ supplier: '', items: [] }); }
  };
}
function editIng(i) {
  const md = modal(`<h3>${i.id ? 'แก้ไข' : 'เพิ่ม'}วัตถุดิบ</h3><label>ชื่อ</label><input class="inp" id="g-n" value="${esc(i.name)}">
    <div class="row"><div class="grow"><label>หน่วย</label><input class="inp" id="g-u" value="${esc(i.unit)}" placeholder="g, ml, ชิ้น"></div>${i.id ? '' : `<div class="grow"><label>ยอดตั้งต้น</label><input class="inp" id="g-s" type="number" step="any" value="0"></div>`}</div>
    <div class="row"><div class="grow"><label>จุดเตือนใกล้หมด</label><input class="inp" id="g-l" type="number" step="any" value="${i.low_level}"></div><div class="grow"><label>ต้นทุน/หน่วย (บาท)</label><input class="inp" id="g-c" type="number" step="any" value="${i.cost_per_unit}"></div></div>
    <button class="btn block" id="g-ok" style="margin-top:12px">บันทึก</button>${i.id ? '<button class="btn ghost block" id="g-del" style="margin-top:8px;color:var(--bad)">ลบวัตถุดิบ</button>' : ''}`);
  $('#g-del', md) && ($('#g-del', md).onclick = async () => {
    md.remove();
    if (!(await confirmBox(`ลบ "${i.name}" ถาวร? สูตรเมนูที่ใช้วัตถุดิบนี้จะถูกนำออกด้วย`, 'ลบ'))) return;
    const { error } = await sb.from('ingredients').delete().eq('id', i.id); if (error) return toast(errText(error), 'bad');
    toast('ลบแล้ว', 'ok'); go('stock');
  });
  $('#g-ok', md).onclick = async () => {
    const rec = { name: $('#g-n', md).value.trim(), unit: $('#g-u', md).value.trim() || 'g', low_level: +$('#g-l', md).value, cost_per_unit: +$('#g-c', md).value };
    if (!rec.name) return toast('ใส่ชื่อ', 'bad');
    const { error } = i.id ? await sb.from('ingredients').update(rec).eq('id', i.id) : await sb.from('ingredients').insert({ ...rec, stock: +$('#g-s', md).value || 0 });
    if (error) return toast(errText(error), 'bad'); md.remove(); go('stock');
  };
}
function purchaseForm(d) {
  const rows = (d.items || []).map((x) => ({ name: x.name || '', ingredient_id: x.ingredient_id || '', qty: x.qty || 0, amount: x.amount || 0 }));
  if (!rows.length) rows.push({ name: '', ingredient_id: '', qty: 0, amount: 0 });
  const md = modal(`<h3>🧾 รับของเข้าสต็อก</h3>${d.raw_ocr ? '<p class="badge ok">อ่านจากใบเสร็จแล้ว — ตรวจ/แก้ก่อนบันทึก</p>' : ''}
    <div class="row"><div class="grow"><label>ร้านที่ซื้อ</label><input class="inp" id="p-s" value="${esc(d.supplier || '')}"></div><div><label>วันที่</label><input class="inp" type="date" id="p-d" value="${esc(d.doc_date || today())}"></div></div>
    <div class="tbl-wrap" style="margin-top:10px;box-shadow:none"><table class="t"><tr><th>ตามใบเสร็จ</th><th>จับคู่วัตถุดิบ</th><th>จำนวน (หน่วยวัตถุดิบ)</th><th>ราคารวม</th><th></th></tr><tbody id="pr"></tbody></table></div>
    <button class="btn sm ghost" id="p-add">+ เพิ่มบรรทัด</button>
    <div class="sum tot"><span>รวม</span><span id="p-t"></span></div>
    <p class="small muted">ต้นทุน/หน่วยของวัตถุดิบจะอัปเดตตามราคาล่าสุด → ต้นทุนเมนูและกำไรเรียลไทม์อัปเดตตาม</p>
    <button class="btn block" id="p-ok">บันทึก & เพิ่มสต็อก</button>`, { wide: true });
  const draw = () => {
    $('#pr', md).innerHTML = rows.map((r, i) => `<tr data-i="${i}"><td><input class="inp" data-k="name" value="${esc(r.name)}"></td>
      <td><select data-k="ingredient_id"><option value="">— ไม่ตัดสต็อก —</option>${A.ings.map((g) => `<option value="${g.id}" ${g.id == r.ingredient_id ? 'selected' : ''}>${esc(g.name)} (${esc(g.unit)})</option>`).join('')}</select></td>
      <td><input class="inp" data-k="qty" type="number" step="any" value="${r.qty}"></td><td><input class="inp" data-k="amount" type="number" step="any" value="${r.amount}"></td><td><button class="btn sm ghost" data-del>✕</button></td></tr>`).join('');
    $('#p-t', md).textContent = baht(rows.reduce((a, r) => a + +r.amount, 0));
  };
  draw();
  $('#pr', md).onchange = (e) => { const i = e.target.closest('[data-i]').dataset.i; rows[i][e.target.dataset.k] = e.target.dataset.k === 'name' ? e.target.value : e.target.value === '' ? '' : +e.target.value; draw(); };
  $('#pr', md).onclick = (e) => { if (e.target.dataset.del !== undefined) { rows.splice(e.target.closest('[data-i]').dataset.i, 1); draw(); } };
  $('#p-add', md).onclick = () => { rows.push({ name: '', ingredient_id: '', qty: 0, amount: 0 }); draw(); };
  $('#p-ok', md).onclick = async () => {
    const p = { supplier: $('#p-s', md).value, doc_date: $('#p-d', md).value, total: rows.reduce((a, r) => a + +r.amount, 0), image_path: d.image_path, raw_ocr: d.raw_ocr,
      items: rows.filter((r) => r.name || r.ingredient_id).map((r) => ({ ...r, ingredient_id: r.ingredient_id || null })) };
    const { error } = await sb.rpc('apply_purchase', { p }); if (error) return toast(errText(error), 'bad');
    md.remove(); toast('รับของเข้าสต็อกแล้ว', 'ok'); go('stock');
  };
}
async function stockMoves() {
  const { data } = await sb.from('stock_moves').select('*').order('at', { ascending: false }).limit(200);
  const R = { sale: 'ขาย', cancel: 'คืนจากยกเลิก', purchase: 'รับของ', adjust: 'ปรับ', waste: 'ของเสีย' };
  modal(`<h3>ประวัติเคลื่อนไหวสต็อก</h3><div class="tbl-wrap"><table class="t"><tr><th>เวลา</th><th>วัตถุดิบ</th><th>ประเภท</th><th class="num">จำนวน</th><th>อ้างอิง</th></tr>
    ${(data || []).map((m) => `<tr><td class="small">${dateTH(m.at)}</td><td>${esc(A.ings.find((i) => i.id === m.ingredient_id)?.name || '-')}</td><td>${R[m.reason]}</td><td class="num" style="color:${m.delta < 0 ? 'var(--bad)' : 'var(--ok)'}">${m.delta > 0 ? '+' : ''}${num(m.delta, 2)}</td><td class="small">${esc(m.ref || '')}</td></tr>`).join('')}</table></div>`, { wide: true });
}

/* ================= Members & reviews ================= */
async function tMembers() {
  const [{ data: mem }, { data: rv }] = await Promise.all([
    sb.from('members').select('*').order('total_spent', { ascending: false }).limit(500),
    sb.from('reviews').select('*').order('created_at', { ascending: false }).limit(100),
  ]);
  const avg = rv?.length ? (rv.reduce((a, r) => a + r.rating, 0) / rv.length).toFixed(1) : '-';
  main().innerHTML = head('⭐ สมาชิก & รีวิว') + `<div class="kpis"><div class="kpi"><div class="v">${num(mem?.length)}</div><div class="l">สมาชิก</div></div><div class="kpi"><div class="v">${num((mem || []).reduce((a, m) => a + m.points, 0))}</div><div class="l">แต้มคงค้างทั้งหมด</div></div><div class="kpi"><div class="v">★ ${avg}</div><div class="l">${rv?.length || 0} รีวิว</div></div></div>
    <div class="row" style="align-items:flex-start;margin-top:14px">
      <div class="grow" style="min-width:320px"><input class="inp" id="ms" placeholder="🔎 ค้นหาเบอร์/ชื่อ" style="margin-bottom:8px"><div class="tbl-wrap"><table class="t" id="mt"></table></div></div>
      <div class="grow" style="min-width:300px"><h3>รีวิวล่าสุด</h3>${(rv || []).map((r) => `<div class="ocard" data-rid="${r.id}"><div class="row between"><b>${esc(r.name || 'ลูกค้า')}</b><span style="color:#F59E0B">${'★'.repeat(r.rating)}</span></div><div>${esc(r.comment || '')}</div><div class="row between small muted"><span>${dateTH(r.created_at)}</span><span>แสดงบนเว็บ ${sw('v' + r.id, r.visible, 'data-rv')}</span></div></div>`).join('') || '<p class="muted">ยังไม่มีรีวิว</p>'}</div></div>`;
  const drawM = (q = '') => { $('#mt').innerHTML = `<tr><th>สมาชิก</th><th class="num">แต้ม</th><th class="num">ยอดซื้อ</th><th class="num">ครั้ง</th><th></th></tr>` + (mem || []).filter((m) => !q || m.phone.includes(q) || (m.name || '').includes(q)).slice(0, 200).map((m) => `<tr data-mid="${m.id}"><td>${esc(m.name || '-')}<div class="small muted">${esc(m.phone)}</div></td><td class="num"><b>${num(m.points)}</b></td><td class="num">${baht(m.total_spent)}</td><td class="num">${m.visits}</td><td><button class="btn sm ghost" data-pt>ปรับแต้ม</button></td></tr>`).join(''); };
  drawM();
  $('#ms').oninput = (e) => drawM(e.target.value.trim());
  main().onchange = async (e) => { if (e.target.dataset.rv !== undefined) { await sb.from('reviews').update({ visible: e.target.checked }).eq('id', e.target.closest('[data-rid]').dataset.rid); toast('บันทึกแล้ว', 'ok'); } };
  main().onclick = async (e) => {
    if (e.target.dataset.pt === undefined) return;
    const m = mem.find((x) => x.id == e.target.closest('[data-mid]').dataset.mid);
    const md = modal(`<h3>ปรับแต้ม ${esc(m.name || m.phone)}</h3><p>มี ${num(m.points)} แต้ม</p><label>ตั้งแต้มใหม่</label><input class="inp" id="np" type="number" value="${m.points}"><label>ชื่อ</label><input class="inp" id="nn" value="${esc(m.name || '')}"><button class="btn block" id="nok" style="margin-top:12px">บันทึก</button>`);
    $('#nok', md).onclick = async () => { const { error } = await sb.from('members').update({ points: +$('#np', md).value, name: $('#nn', md).value }).eq('id', m.id); if (error) return toast(errText(error), 'bad'); md.remove(); go('members'); };
  };
}

/* ================= Staff, face clock-in ================= */
const FACE_CDN = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.14';
let faceReady = null;
function loadFace() {
  if (faceReady) return faceReady;
  faceReady = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = FACE_CDN + '/dist/face-api.js';
    s.onload = async () => {
      try {
        await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(FACE_CDN + '/model'), faceapi.nets.faceLandmark68Net.loadFromUri(FACE_CDN + '/model'), faceapi.nets.faceRecognitionNet.loadFromUri(FACE_CDN + '/model')]);
        res(true);
      } catch (e) { rej(e); }
    };
    s.onerror = rej; document.head.appendChild(s);
  });
  faceReady.catch(() => (faceReady = null));
  return faceReady;
}
async function faceDescriptor(video) {
  const r = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptor();
  return r ? Array.from(r.descriptor) : null;
}
async function tStaff() {
  const { data: last } = await sb.from('attendance').select('*').eq('staff_id', A.me.id).order('at', { ascending: false }).limit(1);
  const working = last?.[0]?.kind === 'in';
  let html = head('🧑‍💼 พนักงาน & ลงเวลา') + `<div class="card" style="max-width:420px"><h3>สแกนหน้าลงเวลา</h3>
    <p class="muted small">สถานะ: ${working ? `🟢 เข้างานตั้งแต่ ${timeTH(last[0].at)}` : '⚪ ยังไม่เข้างาน'}</p>
    <video id="cam" class="cam" autoplay playsinline muted></video>
    <p id="fst" class="small muted">${A.me.face_descriptor ? 'ลงทะเบียนใบหน้าแล้ว' : 'ยังไม่ได้ลงทะเบียนใบหน้า — กดลงทะเบียนก่อนครั้งแรก'}</p>
    <div class="row"><button class="btn ${working ? 'ghost' : 'ok'} grow" id="cin" ${working ? 'disabled' : ''}>เข้างาน</button><button class="btn ${working ? 'danger' : 'ghost'} grow" id="cout" ${working ? '' : 'disabled'}>ออกงาน</button></div>
    <button class="btn sm ghost" id="mypw" style="margin-top:8px">🔑 เปลี่ยนรหัสผ่านของฉัน</button>
    <button class="btn sm ghost" id="fenroll" style="margin-top:8px">${A.me.face_descriptor ? 'ลงทะเบียนใบหน้าใหม่' : '📸 ลงทะเบียนใบหน้า'}</button></div>`;
  if (isAdm()) {
    const d = A.aDate || today(); const [f, t] = dayRange(d, d);
    const [{ data: staff }, { data: att }] = await Promise.all([sb.from('staff').select('*').order('created_at'), sb.from('attendance').select('*').gte('at', f).lte('at', t).order('at')]);
    A.staffList = staff || [];
    html += `<div class="topbar" style="margin-top:20px"><h3 style="margin:0">ลงเวลาวันที่</h3><div class="row"><input type="date" class="inp" id="ad" value="${d}" style="width:auto"></div></div>
      <div class="tbl-wrap"><table class="t"><tr><th>เวลา</th><th>พนักงาน</th><th>ประเภท</th><th>ใบหน้า</th><th>รูป</th></tr>${(att || []).map((a) => `<tr><td>${timeTH(a.at)}</td><td>${esc(A.staffList.find((s) => s.id === a.staff_id)?.name || '-')}</td><td>${a.kind === 'in' ? '🟢 เข้า' : '🔴 ออก'}</td><td>${a.face_ok === true ? `<span class="badge ok">ตรง ${(100 - a.face_score * 100).toFixed(0)}%</span>` : a.face_ok === false ? '<span class="badge red">ไม่ตรง</span>' : '<span class="badge gray">ไม่ได้ตรวจ</span>'}</td><td>${a.photo_path ? `<button class="btn sm ghost" data-ph="${esc(a.photo_path)}">ดู</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ยังไม่มี</td></tr>'}</table></div>
      <div class="topbar" style="margin-top:20px"><h3 style="margin:0">รายชื่อพนักงาน & สิทธิ์</h3>${A.me.role === 'owner' ? '<button class="btn" id="sadd">+ เพิ่มพนักงาน</button>' : ''}</div>
      <div class="tbl-wrap"><table class="t"><tr><th>ชื่อ</th><th>อีเมล</th><th>ตำแหน่ง</th><th>ใช้งาน</th><th>ใบหน้า</th><th></th></tr>${A.staffList.map((s) => `<tr data-sid="${s.id}"><td><b>${esc(s.name)}</b></td><td class="small">${esc(s.email || '')}</td>
        <td>${A.me.role === 'owner' && s.role !== 'owner' ? `<select data-role style="width:auto;padding:6px">${['manager', 'cashier', 'kitchen'].map((r) => `<option value="${r}" ${s.role === r ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select>` : ROLE[s.role]}</td>
        <td>${s.role !== 'owner' && A.me.role === 'owner' ? sw('st' + s.id, s.active, 'data-act') : s.active ? '✓' : '✗'}</td><td>${s.face_descriptor ? '✓' : '-'}</td>
        <td>${A.me.role === 'owner' && s.role !== 'owner' ? '<button class="btn sm ghost" data-pw>รีเซ็ตรหัส</button> <button class="btn sm ghost" data-del style="color:var(--bad)">ลบ</button>' : ''}</td></tr>`).join('')}</table></div>
      <p class="small muted">สิทธิ์: เจ้าของร้าน = ทุกอย่าง · ผู้จัดการ = ทุกอย่างยกเว้นจัดการพนักงาน/คีย์ · แคชเชียร์ = POS ออเดอร์ คิว · ครัว = จอครัว ออเดอร์</p>`;
  }
  main().innerHTML = html;
  const video = $('#cam'); let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 480, height: 640 } }); video.srcObject = stream; }
  catch (_) { $('#fst').textContent = 'เปิดกล้องไม่ได้ — อนุญาตการใช้กล้องในเบราว์เซอร์ (ยังลงเวลาได้ แต่ไม่ตรวจใบหน้า)'; }
  const stopCam = () => stream && stream.getTracks().forEach((t) => t.stop());
  A.cleanup = stopCam;
  const snap = () => new Promise((r) => { const c = document.createElement('canvas'); c.width = video.videoWidth || 480; c.height = video.videoHeight || 640; c.getContext('2d').drawImage(video, 0, 0); c.toBlob(r, 'image/jpeg', 0.7); });
  $('#fenroll').onclick = async () => {
    $('#fst').textContent = 'กำลังโหลดระบบจดจำใบหน้า…';
    try {
      await loadFace(); $('#fst').textContent = 'มองกล้องตรง ๆ…';
      const d = await faceDescriptor(video); if (!d) return ($('#fst').textContent = 'ไม่พบใบหน้า ลองใหม่ในที่สว่าง');
      const { error } = await sb.rpc('save_my_face', { p: d }); if (error) throw error;
      A.me.face_descriptor = d; $('#fst').textContent = '✅ ลงทะเบียนใบหน้าแล้ว';
    } catch (e) { $('#fst').textContent = 'ใช้ระบบใบหน้าไม่ได้: ' + errText(e); }
  };
  const clock = async (kind) => {
    $('#fst').textContent = 'กำลังตรวจใบหน้า…';
    let score = null, ok = null;
    if (A.me.face_descriptor && stream) {
      try {
        await loadFace();
        const d = await faceDescriptor(video);
        if (!d) return ($('#fst').textContent = 'ไม่พบใบหน้า มองกล้องแล้วลองใหม่');
        score = faceapi.euclideanDistance(d, A.me.face_descriptor); ok = score < 0.5;
        if (!ok) { $('#fst').textContent = '❌ ใบหน้าไม่ตรงกับที่ลงทะเบียน'; }
      } catch (_) { /* fall back: photo only */ }
    }
    if (ok === false) return;
    let path = null;
    if (stream) { const b = await snap(); path = `${A.me.id}/${Date.now()}.jpg`; const up = await sb.storage.from('faces').upload(path, b, { contentType: 'image/jpeg' }); if (up.error) path = null; }
    const { error } = await sb.from('attendance').insert({ staff_id: A.me.id, kind, photo_path: path, face_score: score, face_ok: ok });
    if (error) return toast(errText(error), 'bad');
    toast(kind === 'in' ? '🟢 เข้างานแล้ว' : '🔴 ออกงานแล้ว', 'ok'); stopCam(); go('staff');
  };
  $('#mypw').onclick = newPasswordForm;
  $('#cin').onclick = () => clock('in'); $('#cout').onclick = () => clock('out');
  if (!isAdm()) return;
  $('#ad').onchange = (e) => { A.aDate = e.target.value; go('staff'); };
  main().addEventListener('click', async (e) => {
    const t = e.target;
    if (t.dataset.ph) { const { data } = await sb.storage.from('faces').createSignedUrl(t.dataset.ph, 300); modal(`<img src="${data?.signedUrl}" style="width:100%;border-radius:12px">`); }
    if (t.id === 'sadd') addStaff();
    const sid = t.closest('[data-sid]')?.dataset.sid; if (!sid) return;
    if (t.dataset.pw !== undefined) { const pw = prompt('ตั้งรหัสผ่านใหม่ (อย่างน้อย 8 ตัว) แล้วแจ้งพนักงานเอง'); if (pw) fnCall('staff-admin', { action: 'password', id: sid, password: pw }).then(() => toast('เปลี่ยนรหัสแล้ว', 'ok')).catch((er) => toast(errText(er), 'bad')); }
    if (t.dataset.del !== undefined && await confirmBox('ลบพนักงานคนนี้ออกจากระบบ? (ถ้าแค่พักงาน ให้ปิดสวิตช์ใช้งานแทน)', 'ลบ')) fnCall('staff-admin', { action: 'delete', id: sid }).then(() => go('staff')).catch((er) => toast(errText(er), 'bad'));
  });
  main().onchange = async (e) => {
    const sid = e.target.closest('[data-sid]')?.dataset.sid; if (!sid) return;
    const upd = e.target.dataset.role !== undefined ? { role: e.target.value } : e.target.dataset.act !== undefined ? { active: e.target.checked } : null;
    if (!upd) return; const { error } = await sb.from('staff').update(upd).eq('id', sid); error ? toast(errText(error), 'bad') : toast('บันทึกแล้ว', 'ok');
  };
}
function addStaff() {
  const md = modal(`<h3>เพิ่มพนักงาน</h3><label>ชื่อ</label><input class="inp" id="s-n"><label>อีเมล (ใช้เข้าระบบ)</label><input class="inp" id="s-e" type="email">
    <label>รหัสผ่านเริ่มต้น (8 ตัวขึ้นไป)</label><input class="inp" id="s-p" type="text"><label>ตำแหน่ง</label><select id="s-r">${['cashier', 'kitchen', 'manager'].map((r) => `<option value="${r}">${ROLE[r]}</option>`).join('')}</select>
    <button class="btn block" id="s-ok" style="margin-top:12px">เพิ่ม</button>`);
  $('#s-ok', md).onclick = async () => {
    try { await fnCall('staff-admin', { action: 'create', name: $('#s-n', md).value, email: $('#s-e', md).value.trim(), password: $('#s-p', md).value, role: $('#s-r', md).value }); md.remove(); toast('เพิ่มพนักงานแล้ว', 'ok'); go('staff'); }
    catch (e) { toast(errText(e), 'bad'); }
  };
}

/* ================= Audit log ================= */
async function tAudit() {
  const { data } = await sb.from('audit_log').select('*').order('at', { ascending: false }).limit(300);
  const fmt = (d) => { if (!d) return ''; return Object.entries(d).filter(([k]) => !['id', 'created_at'].includes(k)).slice(0, 8).map(([k, v]) => `<span class="badge gray" style="margin:1px">${esc(k)}: ${esc(Array.isArray(v) ? `${JSON.stringify(v[0])} → ${JSON.stringify(v[1])}` : typeof v === 'object' ? JSON.stringify(v) : v)}</span>`).join(' '); };
  main().innerHTML = head('🛡️ Audit Log', '<input class="inp" id="af" placeholder="กรอง เช่น ยกเลิก, ส่วนลด, ชื่อพนักงาน" style="width:260px">') +
    '<p class="small muted">บันทึกทุกการยกเลิกบิล เปลี่ยนสถานะชำระ แก้ยอด/ส่วนลด แก้เมนู/ราคา ปรับสต็อก ของเสีย รับของ พนักงาน และการตั้งค่า — แก้ไขหรือลบไม่ได้</p>' +
    `<div class="tbl-wrap"><table class="t" id="at"></table></div>`;
  const draw = (q = '') => { $('#at').innerHTML = '<tr><th>เวลา</th><th>ผู้ทำ</th><th>การกระทำ</th><th>รายการ</th><th>รายละเอียด</th></tr>' + (data || []).filter((a) => !q || JSON.stringify(a).includes(q)).map((a) => `<tr><td class="small" style="white-space:nowrap">${dateTH(a.at)}</td><td>${esc(a.actor_name || '-')}</td><td><b style="color:${/ยกเลิก|ลบ|ส่วนลด|ของเสีย/.test(a.action) ? 'var(--bad)' : 'inherit'}">${esc(a.action)}</b></td><td class="small">${esc(a.entity || '')} ${esc(a.entity_id || '')}</td><td class="small">${fmt(a.detail)}</td></tr>`).join(''); };
  draw(); $('#af').oninput = (e) => draw(e.target.value.trim());
}

/* ================= Settings + LINE ================= */
async function tSettings() {
  const [{ data: s }, { data: lc }, { data: ss }] = await Promise.all([sb.from('shop_info').select('*').eq('id', 1).single(), sb.from('line_config').select('*').eq('id', 1).single(), sb.rpc('secret_status')]);
  const owner = A.me.role === 'owner', base = location.origin;
  const EV = [['online_new', 'ออเดอร์ออนไลน์ใหม่'], ['paid', 'รับเงินแต่ละบิล'], ['slip', 'ลูกค้าส่งสลิป'], ['void', 'ยกเลิกบิล'], ['low_stock', 'วัตถุดิบใกล้หมด'], ['queue', 'จองคิว'], ['daily', 'สรุปยอดรายวัน/สัปดาห์/เดือน']];
  const month = today().slice(0, 7), used = lc.sent_month === month ? lc.sent_count : 0;
  main().innerHTML = head('⚙️ ตั้งค่า & LINE') + `
  <div class="row" style="align-items:flex-start">
  <div class="card grow" style="min-width:300px">
    <h3>ข้อมูลร้าน</h3>
    <div class="setrow"><b>เปิดรับออเดอร์ออนไลน์</b>${sw('s-open', s.is_open)}</div>
    <label>โลโก้ร้าน</label><div class="row">${s.logo_url ? `<img src="${esc(s.logo_url)}" style="width:52px;height:52px;object-fit:cover;border-radius:14px"><button class="btn sm ghost" data-imgdel="logo_url" style="color:var(--bad)">ลบ</button>` : '<div class="logo">🍢</div>'}<input type="file" accept="image/*" data-img="logo_url"></div>
    <label>ภาพปกหน้าร้าน</label><div class="row">${s.cover_url ? `<img src="${esc(s.cover_url)}" style="width:120px;height:52px;object-fit:cover;border-radius:10px"><button class="btn sm ghost" data-imgdel="cover_url" style="color:var(--bad)">ลบ</button>` : '<span class="small muted">ยังไม่มี</span>'}<input type="file" accept="image/*" data-img="cover_url"></div>
    <label>ข้อความหลักหน้าแรก (ขึ้นบรรทัดใหม่ได้ · ครอบคำด้วย *ดอกจัน* = ตัวสีแดง)</label><textarea class="inp" data-s="hero_title" rows="2">${esc(s.hero_title || '')}</textarea>
    <label>ป้ายเล็กเหนือข้อความหลัก</label><input class="inp" data-s="hero_badge" value="${esc(s.hero_badge || '')}">
    <label>ประกาศหน้าร้าน (เช่น โปรโมชัน วันหยุด — เว้นว่าง = ไม่แสดง)</label><textarea class="inp" data-s="announcement" rows="2">${esc(s.announcement || '')}</textarea>
    ${[['name', 'ชื่อร้าน'], ['tagline', 'สโลแกน'], ['phone', 'เบอร์โทร'], ['promptpay', 'พร้อมเพย์ (เบอร์/เลขบัตร/เลขผู้เสียภาษี)'], ['hours', 'เวลาเปิด'], ['address', 'ที่อยู่'], ['map_url', 'ลิงก์ Google Maps'], ['line_url', 'ลิงก์ LINE OA (lin.ee/…)'], ['facebook', 'Facebook'], ['delivery_terms', 'เงื่อนไขจัดส่ง']].map(([k, l]) => `<label>${l}</label><input class="inp" data-s="${k}" value="${esc(s[k] || '')}">`).join('')}
    <div class="row"><div class="grow"><label>ค่าส่ง</label><input class="inp" data-s="delivery_fee" type="number" value="${s.delivery_fee}"></div><div class="grow"><label>ขั้นต่ำเดลิเวอรี</label><input class="inp" data-s="delivery_min" type="number" value="${s.delivery_min}"></div><div class="grow"><label>จำนวนโต๊ะ</label><input class="inp" data-s="tables_count" type="number" value="${s.tables_count}"></div></div>
    <div class="row"><div class="grow"><label>แต้ม: ทุกกี่บาทได้ 1 แต้ม</label><input class="inp" id="s-ppb" type="number" value="${Math.round(1 / (s.points_per_baht || 0.1))}"></div><div class="grow"><label>1 แต้มแทนเงิน (บาท)</label><input class="inp" data-s="point_value" type="number" step="any" value="${s.point_value}"></div></div>
    <label>ช่องทางขายที่เปิด</label><div class="row">${[['dine_in', 'ทานที่ร้าน (QR โต๊ะ)'], ['pickup', 'รับที่ร้าน'], ['delivery', 'เดลิเวอรี'], ['queue', 'จองคิว']].map(([k, l]) => `<label class="row" style="margin:0;color:var(--ink)"><input type="checkbox" data-chn="${k}" ${(s.channels || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    <button class="btn block" id="s-save" style="margin-top:14px">บันทึกข้อมูลร้าน</button>
    <button class="btn ghost block" id="s-qr" style="margin-top:8px">🖨️ พิมพ์ QR สั่งอาหารประจำโต๊ะ</button>
  </div>
  <div class="card grow" style="min-width:300px">
    <h3>🟢 แจ้งยอดขายทาง LINE Official Account</h3>
    <div class="setrow"><span>การเชื่อมต่อ OA</span><span class="badge ${ss?.line ? 'ok' : 'red'}">${ss?.line ? 'ใส่คีย์แล้ว' + (lc.bot_basic_id ? ' · ' + esc(lc.bot_basic_id) : '') : 'ยังไม่เชื่อมต่อ'}</span></div>
    ${owner ? `<details ${ss?.line ? '' : 'open'}><summary class="b" style="cursor:pointer;padding:8px 0">ใส่คีย์ LINE (เฉพาะเจ้าของร้าน)</summary>
      <ol class="small" style="padding-left:18px"><li>manager.line.biz → ตั้งค่า → Messaging API → เปิดใช้งาน แล้วคัดลอก <b>Channel secret</b></li><li>developers.line.biz/console → เลือก channel → แท็บ Messaging API → Issue <b>Channel access token (long-lived)</b></li><li>วางทั้งสองช่องด้านล่าง → บันทึก → กด “ตั้งค่า Webhook อัตโนมัติ”</li><li>LINE OA Manager → ตั้งค่าการตอบกลับ → เปิด <b>Webhook</b></li></ol>
      <label>Channel secret</label><input class="inp" id="k-ls" type="password" placeholder="${ss?.line ? '•••••• (บันทึกแล้ว — ใส่ใหม่เพื่อเปลี่ยน)' : ''}" autocomplete="off">
      <label>Channel access token</label><input class="inp" id="k-lt" type="password" placeholder="${ss?.line ? '•••••• (บันทึกแล้ว)' : ''}" autocomplete="off">
      <div class="row" style="margin-top:8px"><button class="btn teal" id="k-save">บันทึกคีย์</button><button class="btn ghost" id="l-setup">ตั้งค่า Webhook อัตโนมัติ</button></div></details>` : ''}
    <div class="card" style="background:var(--sky);margin:12px 0;box-shadow:none"><b>รับแจ้งเตือนใน LINE:</b> เพิ่มเพื่อน OA ของร้าน (หรือเชิญเข้ากลุ่มพนักงาน) แล้วพิมพ์<div style="font:700 22px Prompt;color:var(--red);margin:6px 0;user-select:all">เชื่อมต่อ ${esc(lc.hook_secret.slice(0, 6))}</div><span class="small muted">รหัสนี้เห็นเฉพาะในหลังร้าน ลูกค้าที่แอดไลน์จะไม่ได้รับข้อมูลยอดขาย · พิมพ์ “ยอดวันนี้” ใน LINE เพื่อดูสรุปทันที</span></div>
    <h4>ผู้รับแจ้งเตือน (${lc.targets.length})</h4>
    <div id="tg">${lc.targets.map((t, i) => `<div class="ocard" data-ti="${i}"><div class="row between"><b>${t.type === 'group' ? '👥' : '👤'} ${esc(t.name)}</b><button class="btn sm ghost" data-rm style="color:var(--bad)">นำออก</button></div>
      <div class="row small" style="gap:8px;margin-top:6px">${EV.map(([k, l]) => `<label class="row" style="margin:0;gap:4px;color:var(--ink)"><input type="checkbox" data-ev="${k}" ${!t.events || t.events.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div></div>`).join('') || '<p class="muted small">ยังไม่มี — พิมพ์คำสั่งเชื่อมต่อใน LINE</p>'}</div>
    <h4 style="margin-top:12px">ส่งอะไรบ้าง</h4>
    <div class="setrow"><span>แจ้งทุกบิลที่ชำระเงิน</span>${sw('l-each', lc.notify_each_bill)}</div>
    <div class="setrow"><span>แจ้งเฉพาะบิลยอดตั้งแต่ (บาท)</span><input class="inp" id="l-min" type="number" value="${lc.each_bill_min}" style="width:110px"></div>
    <div class="setrow"><span>ออเดอร์ออนไลน์ใหม่ / สลิป</span>${sw('l-online', lc.notify_online)}</div>
    <div class="setrow"><span>สรุปยอดตอนปิดร้าน</span><span class="row">${sw('l-daily', lc.notify_daily)}<input class="inp" id="l-time" type="time" value="${esc(lc.daily_time)}" style="width:120px"></span></div>
    <div class="setrow"><span>ยกเลิกบิล (กันทุจริต)</span>${sw('l-void', lc.notify_void)}</div>
    <div class="setrow"><span>วัตถุดิบใกล้หมด</span>${sw('l-low', lc.notify_low_stock)}</div>
    <div class="setrow"><span>จองคิวใหม่</span>${sw('l-queue', lc.notify_queue)}</div>
    <p class="small muted">สรุปรายวันมีเทียบกับวันเดียวกันสัปดาห์ก่อน · ทุกวันจันทร์แนบสรุปสัปดาห์ · วันที่ 1 แนบสรุปเดือน</p>
    <div class="setrow"><span>ข้อความเดือนนี้</span><b>${num(used)} / ~300 (แพ็กเกจฟรี)</b></div>
    ${used > 240 ? '<p class="badge warn">ใกล้ครบโควตา — แนะนำตั้งยอดขั้นต่ำต่อบิล หรือปิดแจ้งทุกบิลแล้วใช้สรุปรายวัน</p>' : ''}
    ${lc.last_error ? `<p class="small" style="color:var(--bad)">ข้อผิดพลาดล่าสุด: ${esc(lc.last_error)}</p>` : ''}
    <div class="row" style="margin-top:10px"><button class="btn" id="l-save">บันทึกการแจ้งเตือน</button><button class="btn ghost" id="l-test">ส่งข้อความทดสอบ</button><button class="btn ghost" id="l-now">ส่งสรุปตอนนี้</button></div>
  </div>
  ${owner ? `<div class="card grow" style="min-width:300px">
    <h3>🤖 AI & ตรวจสลิปอัตโนมัติ</h3>
    <div class="setrow"><span>AI แชทตอบลูกค้า + OCR ใบเสร็จ</span><span class="badge ${ss?.ai ? 'ok' : 'gray'}">${ss?.ai ? 'เปิดใช้ (Claude)' : 'โหมดพื้นฐาน'}</span></div>
    <p class="small muted">ไม่ใส่คีย์ก็ใช้ได้: แชทจะตอบคำถามพื้นฐาน (เวลาเปิด เมนู ค่าส่ง แต้ม) และรับของกรอกเองได้ ใส่ Anthropic API key เพื่อให้ AI ตอบได้ทุกคำถามและอ่านใบเสร็จอัตโนมัติ</p>
    <label>Anthropic API key</label><input class="inp" id="k-ai" type="password" placeholder="${ss?.ai ? '•••••• (บันทึกแล้ว)' : 'sk-ant-…'}" autocomplete="off">
    <div class="setrow" style="margin-top:10px"><span>ตรวจสลิปอัตโนมัติ (SlipOK)</span><span class="badge ${ss?.slipok ? 'ok' : 'gray'}">${ss?.slipok ? 'เปิดใช้' : 'ร้านตรวจเอง'}</span></div>
    <p class="small muted">สมัคร slipok.com → ได้ Branch ID + API key — ระบบจะเช็กยอดและสลิปซ้ำแล้วปิดบิลให้อัตโนมัติ</p>
    <label>SlipOK Branch ID</label><input class="inp" id="k-sb" autocomplete="off" placeholder="${ss?.slipok ? '••••' : ''}"><label>SlipOK API key</label><input class="inp" id="k-sk" type="password" autocomplete="off" placeholder="${ss?.slipok ? '••••••' : ''}">
    <button class="btn teal block" id="k-save2" style="margin-top:10px">บันทึกคีย์</button>
  </div>` : ''}
  </div>`;
  const saveKeys = async (obj) => { const p = Object.fromEntries(Object.entries(obj).filter(([, v]) => v)); if (!Object.keys(p).length) return toast('ยังไม่ได้ใส่คีย์', 'bad'); const { error } = await sb.rpc('set_secrets', { p }); if (error) return toast(errText(error), 'bad'); toast('บันทึกคีย์แล้ว', 'ok'); go('settings'); };
  $('#s-save').onclick = async () => {
    const rec = { is_open: $('#s-open').checked, points_per_baht: 1 / Math.max(1, +$('#s-ppb').value || 10), channels: $$('[data-chn]').filter((c) => c.checked).map((c) => c.dataset.chn), updated_at: new Date().toISOString() };
    $$('[data-s]').forEach((i) => (rec[i.dataset.s] = i.type === 'number' ? +i.value : i.value.trim() || null));
    rec.name = rec.name || 'ร้านของฉัน';
    const { error } = await sb.from('shop_info').update(rec).eq('id', 1); if (error) return toast(errText(error), 'bad');
    await loadBase(); renderSide(); toast('บันทึกแล้ว', 'ok');
  };
  main().addEventListener('change', async (e) => {
    const k = e.target.dataset.img; if (!k || !e.target.files[0]) return;
    toast('กำลังอัปโหลด…');
    const blob = await compressImage(e.target.files[0], k === 'cover_url' ? 1600 : 512, 0.85), path = `shop/${k}-${Date.now()}.jpg`;
    const up = await sb.storage.from('menu').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) return toast(up.error.message, 'bad');
    const { error } = await sb.from('shop_info').update({ [k]: sb.storage.from('menu').getPublicUrl(path).data.publicUrl }).eq('id', 1);
    if (error) return toast(errText(error), 'bad'); toast('อัปโหลดแล้ว', 'ok'); await loadBase(); renderSide(); go('settings');
  });
  main().addEventListener('click', async (e) => {
    const k = e.target.dataset.imgdel; if (!k) return;
    await sb.from('shop_info').update({ [k]: null }).eq('id', 1); toast('ลบรูปแล้ว', 'ok'); await loadBase(); renderSide(); go('settings');
  });
  $('#s-qr').onclick = () => {
    const n = +$('[data-s=tables_count]').value || A.shop.tables_count;
    const md = modal(`<div class="row between"><h3>QR สั่งอาหารประจำโต๊ะ</h3><button class="btn" id="pq">พิมพ์</button></div><div class="qrsheet" id="qs">${Array.from({ length: n }, (_, i) => `<div class="q"><b style="font:700 20px Prompt">${esc(A.shop.name)}</b>${qrSvg(`${base}/?t=${i + 1}`, 170)}<div style="font:700 26px Prompt;color:var(--red)">โต๊ะ ${i + 1}</div><div class="small">สแกนเพื่อสั่งอาหาร · จ่าย QR · สะสมแต้ม</div></div>`).join('')}</div>`, { wide: true });
    $('#pq', md).onclick = () => { $('#print').innerHTML = $('#qs', md).outerHTML; window.print(); };
  };
  $('#k-save') && ($('#k-save').onclick = () => saveKeys({ line_secret: $('#k-ls').value.trim(), line_token: $('#k-lt').value.trim() }));
  $('#k-save2') && ($('#k-save2').onclick = () => saveKeys({ anthropic_key: $('#k-ai').value.trim(), slipok_branch: $('#k-sb').value.trim(), slipok_key: $('#k-sk').value.trim() }));
  $('#l-setup') && ($('#l-setup').onclick = () => fnCall('line-notify', { action: 'setup' }).then((r) => { toast(`เชื่อม OA ${r.basicId} แล้ว`, 'ok'); go('settings'); }).catch((e) => toast(errText(e), 'bad')));
  $('#l-test').onclick = () => fnCall('line-notify', { action: 'test' }).then((r) => toast(r.sent ? `ส่งแล้ว ${r.sent} ปลายทาง` : 'ยังไม่มีผู้รับ หรือส่งไม่สำเร็จ', r.sent ? 'ok' : 'bad')).catch((e) => toast(errText(e), 'bad'));
  $('#l-now').onclick = () => fnCall('line-notify', { action: 'daily_now' }).then((r) => toast(r?.sent ? 'ส่งสรุปแล้ว' : 'ยังไม่มีผู้รับ', r?.sent ? 'ok' : 'bad')).catch((e) => toast(errText(e), 'bad'));
  const targets = lc.targets;
  $('#tg').onchange = (e) => { const i = e.target.closest('[data-ti]').dataset.ti; targets[i].events = $$('[data-ev]', e.target.closest('[data-ti]')).filter((c) => c.checked).map((c) => c.dataset.ev); };
  $('#tg').onclick = async (e) => { if (e.target.dataset.rm === undefined) return; targets.splice(e.target.closest('[data-ti]').dataset.ti, 1); await sb.from('line_config').update({ targets }).eq('id', 1); go('settings'); };
  $('#l-save').onclick = async () => {
    const { error } = await sb.from('line_config').update({ targets, notify_each_bill: $('#l-each').checked, each_bill_min: +$('#l-min').value || 0, notify_online: $('#l-online').checked,
      notify_daily: $('#l-daily').checked, daily_time: $('#l-time').value || '22:00', notify_void: $('#l-void').checked, notify_low_stock: $('#l-low').checked, notify_queue: $('#l-queue').checked }).eq('id', 1);
    error ? toast(errText(error), 'bad') : toast('บันทึกแล้ว', 'ok');
  };
}

$('#forgot').onclick = async (e) => {
  e.preventDefault();
  const email = $('#l-email').value.trim(); if (!email) return toast('ใส่อีเมลก่อน แล้วกดลืมรหัสผ่าน', 'bad');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/admin.html' });
  if (error) return toast(error.message, 'bad');
  $('#first-hint').innerHTML = '📧 ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว (ดูในกล่องจดหมายขยะด้วย)';
};
function newPasswordForm() {
  const m = modal(`<h3>ตั้งรหัสผ่านใหม่</h3><label>รหัสผ่านใหม่ (8 ตัวขึ้นไป)</label><input class="inp" id="np1" type="password" autocomplete="new-password">
    <label>ยืนยันรหัสผ่าน</label><input class="inp" id="np2" type="password" autocomplete="new-password"><button class="btn block" id="npok" style="margin-top:12px">บันทึกรหัสผ่าน</button>`);
  $('#npok', m).onclick = async () => {
    const a = $('#np1', m).value, b = $('#np2', m).value;
    if (a.length < 8) return toast('อย่างน้อย 8 ตัว', 'bad'); if (a !== b) return toast('รหัสผ่านไม่ตรงกัน', 'bad');
    const { error } = await sb.auth.updateUser({ password: a }); if (error) return toast(error.message, 'bad');
    m.remove(); toast('เปลี่ยนรหัสผ่านแล้ว ✅', 'ok'); history.replaceState(null, '', '/admin.html'); boot();
  };
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); if (ev === 'PASSWORD_RECOVERY') newPasswordForm(); });
boot();
