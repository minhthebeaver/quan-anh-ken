// Dữ liệu & hàm dùng chung cho server (Node) và trình duyệt.

export const SHOP_NAME = 'QUÁN ANH KEN';

export const TABLE_H = 0.62;
export const STOOL_H = 0.42;
export const UNIT = 0.8;          // mỗi "khúc" bàn dài 0.8m, mỗi bên 1 ghế
export const SIDE = 0.82;         // khoảng cách ghế dọc tới tâm bàn
export const END = 0.42;          // ghế đầu bàn cách mép bàn

/* ---------- Loại bàn: 4 – 6 – 8 – 12 – 16 người, bàn tiệc 20 ---------- */
export const KINDS = {
  1: { label: 'Bàn tâm sự', style: 'red' },
  2: { label: 'Bàn nhóm bạn', style: 'blue' },
  3: { label: 'Bàn gia đình', style: 'blue' },
  5: { label: 'Bàn công ty', style: 'inox' },
  7: { label: 'Bàn tiệc lớn', style: 'inox' },
  9: { label: 'Bàn tiệc', style: 'inox' }
};
/* Vỉa hè trước quán: x −17..12. Sân vườn bên phải: x 12.6..33, z −5..17 (sân khấu cuối sân, quay ra đường) */
export const YARD = { x1: 12.6, x2: 33, z2: 17 };
const RAW = [
  // hàng A (sát đường)
  { x: -5.2, z: -2.9, u: 7 }, { x: -12.4, z: -2.9, u: 1 }, { x: 4.2, z: -2.9, u: 5 }, { x: 16.7, z: -1.4, u: 2, row: 3 },
  // hàng B (giữa)
  { x: -4.6, z: 0.6, u: 5, npc: 'vanphong', name: 'Bàn hội văn phòng' }, { x: -10.2, z: 0.6, u: 2 }, { x: -14.2, z: 0.6, u: 1 },
  { x: 3.4, z: 0.6, u: 3 }, { x: 9.0, z: 0.6, u: 2, npc: 'congtrinh', name: 'Bàn anh em công trình' }, { x: 21.6, z: -1.4, u: 1, row: 3 },
  // hàng C (sát quán)
  { x: -3.2, z: 4.1, u: 3, npc: 'chutu', name: 'Bàn chú Tư' }, { x: -8.2, z: 4.1, u: 2 }, { x: -11.9, z: 4.1, u: 1 },
  { x: 2.3, z: 4.1, u: 1 }, { x: 7.2, z: 4.1, u: 3 }, { x: 26.6, z: -1.4, u: 2, row: 3 },
  // sân vườn: hai dãy bàn tiệc đặt trước, 40 ghế
  { x: 22.6, z: 5.6, u: 9, row: 4, party: true, name: 'Tiệc UI Say Say · dãy 1' }, { x: 22.6, z: 9.4, u: 9, row: 5, party: true, name: 'Tiệc UI Say Say · dãy 2' }
];
let num = 0;
export const TABLES = RAW.map((t, id) => {
  const n = 2 * t.u + 2, L = t.u * UNIT;
  const name = t.name || `Bàn ${++num} · ${KINDS[t.u].label} (${n})`;
  return { ...t, id, n, L, name, style: KINDS[t.u].style, row: t.row ?? (t.z < -1 ? 0 : t.z < 2.5 ? 1 : 2) };
});

// Ghế xếp vòng quanh bàn → ghế có số liền nhau thì ngồi kế nhau
export function seatOffsets(u) {
  const L = u * UNIT, out = [];
  for (let i = 0; i < u; i++) out.push({ x: -L / 2 + UNIT / 2 + i * UNIT, z: SIDE, fx: 0, fz: -1 });
  out.push({ x: L / 2 + END, z: 0, fx: -1, fz: 0 });
  for (let i = u - 1; i >= 0; i--) out.push({ x: -L / 2 + UNIT / 2 + i * UNIT, z: -SIDE, fx: 0, fz: 1 });
  out.push({ x: -L / 2 - END, z: 0, fx: 1, fz: 0 });
  return out;
}
const OFFS = {}; for (const k of [1, 2, 3, 5, 7, 9]) OFFS[k] = seatOffsets(k);
export function seatPos(t, s) {
  const T = TABLES[t], o = OFFS[T.u][s];
  return { x: T.x + o.x, z: T.z + o.z, ry: Math.atan2(o.fx, o.fz), fx: o.fx, fz: o.fz, ox: o.x, oz: o.z };
}
export const seatCount = t => TABLES[t].n;

/* ---------- Tiệc đặt trước: hai dãy bàn 40 ghế, để trống cho khách vô ngồi ---------- */
export const PARTY = {
  name: 'UI Say Say', tables: TABLES.filter(t => t.party).map(t => t.id), x: 22.6,
  back: 16.2,                                  // phông nền
  photo: { x: 22.6, z: 14.4, r: 2.4 }          // chỗ đứng chụp hình
};
/* Ghế có khách quen ngồi sẵn (npc.js vẽ người, máy chủ cần biết để anh Ken tới cụng ly) */
export const NPC_SEATS = { congtrinh: [0, 1, 2, 3, 4], vanphong: [0, 1, 2, 3, 4, 6, 8, 9, 10], chutu: [0, 1, 3, 5, 6] };

/* ---------- Thực đơn – giá quán vỉa hè ---------- */
export const MENU = {
  bia:       { name: 'Bia chai',             emo: '🍺', price: 25000,  prep: 1.5, model: 'bottle' },
  tra_da:    { name: 'Trà đá',               emo: '🧊', price: 5000,   prep: 1,   model: 'tea' },
  nuoc_ngot: { name: 'Nước ngọt',            emo: '🥤', price: 15000,  prep: 1,   model: 'can' },
  khan:      { name: 'Khăn lạnh',            emo: '🧻', price: 2000,   prep: 1,   model: 'towel' },
  dau_phong: { name: 'Đậu phộng rang',       emo: '🥜', price: 25000,  prep: 2,   model: 'peanut' },
  dau_hu:    { name: 'Đậu hũ chiên giòn',    emo: '🟨', price: 45000,  prep: 4,   model: 'tofu' },
  goi_xoai:  { name: 'Gỏi xoài khô cá',      emo: '🥗', price: 65000,  prep: 4,   model: 'salad' },
  nghieu:    { name: 'Nghêu hấp sả',         emo: '🦪', price: 75000,  prep: 5,   model: 'clam' },
  oc_len:    { name: 'Ốc len xào dừa',       emo: '🐚', price: 85000,  prep: 6,   model: 'snail' },
  canh_ga:   { name: 'Cánh gà chiên mắm',    emo: '🍗', price: 95000,  prep: 6,   model: 'wing' },
  kho_muc:   { name: 'Khô mực nướng',        emo: '🦑', price: 120000, prep: 5,   model: 'squid' },
  lau_thai:  { name: 'Lẩu Thái hải sản',     emo: '🍲', price: 250000, prep: 8,   model: 'hotpot' }
};
export const CART_ITEMS = {
  kho_muc_xe: { name: 'Khô mực (xe đẩy)',  emo: '🦑', price: 80000, model: 'squid' },
  banh_trang: { name: 'Bánh tráng trộn',   emo: '🥡', price: 25000, model: 'banhtrang' },
  keo_keo:    { name: 'Kẹo kéo',           emo: '🍬', price: 10000, model: 'candy' }
};
export const ALL_ITEMS = { ...MENU, ...CART_ITEMS };
export const MAX_ORDER = 16;                 // tối đa số món mỗi lần gọi (client và server cùng dùng)

/* ---------- Ví ---------- */
export const START_MONEY = 500000;

/* ---------- Phục vụ ngồi cùng nâng ly ---------- */
export const STAFF = [
  { name: 'Em Vy', gender: 'nu', shirt: '#e8436a', hair: 'duoi' },
  { name: 'Em Thảo', gender: 'nu', shirt: '#2f9e8f', hair: 'dai' },
  { name: 'Anh Long', gender: 'nam', shirt: '#1d1d24', hair: 'vuot' }
];
export const STAFF_PRICE = 50000;
export const STAFF_MIN = 5; // phút

/* ---------- Rửa chén kiếm tiền ---------- */
export const SINK = { x: 10.6, z: 9.0, ry: 0 };
export const SINK_R = 1.5;
export const WASH_PAY = 5000;
export const WASH_NEED = [2.6, 3.4];          // giây kỳ cọ tối thiểu mỗi cái
export const WASH_CAP_5M = 12;               // tối đa 12 cái / 5 phút  (= 60.000đ ≈ 2 chai)
export const WASH_CAP_1H = 36;               // tối đa 36 cái / giờ     (= 180.000đ)
export const DISHES = [
  { k: 'chen', name: 'Chén' }, { k: 'dia', name: 'Dĩa' }, { k: 'ly', name: 'Ly' }, { k: 'to', name: 'Tô lẩu' }
];

/* ---------- Đường đi của nhân viên ---------- */
export const KITCHEN = [{ x: -1.6, z: 8.3 }, { x: 1.6, z: 8.3 }, { x: 14.4, z: 10.2 }];   // người thứ ba đứng quầy bia ngoài sân
export const WAITER_NAMES = ['Bé Na', 'Anh Tèo', 'Anh Bảy'];
export const waitersFor = t => (TABLES[t].row >= 3 ? [2] : [0, 1]);
export const WAITER_SPEED = 2.4;
/* Lối đi phía trên (NORTH) và phía dưới (SOUTH) của từng hàng bàn */
const NORTH = [-1.15, 2.35, 5.55, 0.3, 7.5, 11.3], SOUTH = [-4.4, -1.15, 2.35, -3.1, 3.8, 7.5];
const FRONT = 5.55, LANE = 14.4;   // lối trước quán, lối dọc sân vườn
const spine = (from, row, a) => (row >= 3 ? [{ x: from.x, z: FRONT }, { x: LANE, z: FRONT }, { x: LANE, z: a }] : [{ x: from.x, z: FRONT }, { x: 0, z: FRONT }, { x: 0, z: a }]);
export function waiterPath(w, t) {
  const K = KITCHEN[w], T = TABLES[t], a = NORTH[T.row];
  return [{ x: K.x, z: K.z }, ...(K.x > YARD.x1 ? [{ x: LANE, z: a }] : spine(K, T.row, a)), { x: T.x, z: a }];
}
export function staffPath(from, t, s) {
  const T = TABLES[t], sp = seatPos(t, s);
  const a = sp.oz < -0.1 ? SOUTH[T.row] : NORTH[T.row];
  return [{ x: from.x, z: from.z }, ...spine(from, T.row, a), { x: sp.x, z: a }, { x: sp.x, z: sp.z }];
}
export const STAFF_HOME = [{ x: -3.2, z: 7.4 }, { x: -2.4, z: 7.4 }, { x: 3.2, z: 7.4 }];
export function pathLen(p) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); return L; }
export function pointAt(p, d) {
  for (let i = 1; i < p.length; i++) {
    const L = Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
    if (d <= L || i === p.length - 1) {
      const k = L ? Math.max(0, Math.min(1, d / L)) : 1;
      return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * k, z: p[i - 1].z + (p[i].z - p[i - 1].z) * k, ry: Math.atan2(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z) };
    }
    d -= L;
  }
  return { ...p[p.length - 1], ry: 0 };
}

/* ---------- Xe đẩy bán dạo ---------- */
export const CARTS = [
  { id: 0, name: 'Xe khô mực cô Sáu', sign: 'KHÔ MỰC', items: ['kho_muc_xe', 'banh_trang'], dir: 1, offset: 0, z: -5.7,
    calls: ['Khô mực nướng đây!', 'Mực ngon nè, ủng hộ cô đi con!', 'Bánh tráng trộn hông mấy đứa?'] },
  { id: 1, name: 'Xe kẹo kéo chú Bảy', sign: 'KẸO KÉO', items: ['keo_keo', 'banh_trang'], dir: -1, offset: 80, z: -6.6,
    calls: ['Kẹo kéo đây, kẹo kéo!', 'Ting ting… kẹo kéo nè!', 'Mua kẹo cho đỡ đắng miệng nè!'] }
];
export const CART_PERIOD = 160, CART_SPEED = 1.1, CART_STOP_T = 12;
const CART_STOPS = [-11, -4, 4, 14, 23];
export function cartState(c, t) {
  let p = ((t + c.offset) % CART_PERIOD + CART_PERIOD) % CART_PERIOD;
  const xs = c.dir > 0 ? [-40, ...CART_STOPS, 40] : [40, ...CART_STOPS.slice().reverse(), -40];
  const ry = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  for (let i = 1; i < xs.length; i++) {
    const seg = Math.abs(xs[i] - xs[i - 1]) / CART_SPEED;
    if (p < seg) return { x: xs[i - 1] + Math.sign(xs[i] - xs[i - 1]) * p * CART_SPEED, z: c.z, ry, moving: true, visible: true, stop: -1 };
    p -= seg;
    if (i < xs.length - 1) {
      if (p < CART_STOP_T) return { x: xs[i], z: c.z, ry, moving: false, visible: true, stop: i, stopT: p };
      p -= CART_STOP_T;
    }
  }
  return { x: xs[xs.length - 1], z: c.z, ry, moving: false, visible: false, stop: -1 };
}
export const CART_BUY_DIST = 13;
export const cartNear = (st, T) => st.visible && Math.hypot(st.x - T.x, (st.z - T.z) * (T.z > 5 ? 0.6 : 1)) < CART_BUY_DIST;   // tiệc ngồi sâu trong sân: xe kêu vọng vô, có người chạy ra mua giùm

/* ---------- Người đi dạo trong quán theo giờ server (mọi máy thấy giống nhau) ----------
   route: danh sách điểm { x, z, stop: số giây đứng lại, tag }. Đi hết vòng thì lặp lại. */
export function makeRoute(points, speed) {
  const legs = []; let T = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], L = Math.hypot(q.x - p.x, q.z - p.z), walk = L / speed, stop = p.stop || 0;
    legs.push({ p, q, stop, walk, at: T, ry: Math.atan2(q.x - p.x, q.z - p.z) }); T += stop + walk;
  });
  return { legs, period: T };
}
export function strollState(route, t) {
  const u = ((t % route.period) + route.period) % route.period;
  const L = route.legs.findLast(l => l.at <= u), e = u - L.at;
  if (e < L.stop) return { x: L.p.x, z: L.p.z, ry: L.p.ry ?? L.ry, moving: false, tag: L.p.tag ?? null, e };
  const k = L.walk ? Math.min(1, (e - L.stop) / L.walk) : 1;
  return { x: L.p.x + (L.q.x - L.p.x) * k, z: L.p.z + (L.q.z - L.p.z) * k, ry: L.ry, moving: true, tag: null, e: e - L.stop };
}

/* ---------- Cô Tư bán vé số: đi vòng quanh các bàn ---------- */
export const VESO = {
  name: 'Cô Tư vé số', price: 10000, max: 5, every: 300, reach: 3.4,           // 5 phút xổ một lần
  prize: { 1: 20000, 2: 150000, 3: 1000000 }                                    // trùng 1, 2, 3 số cuối
};
export const VESO_ROUTE = makeRoute([
  { x: -16.6, z: -1.15 }, { x: -12.4, z: -1.15, stop: 7, ry: 0 }, { x: -7.4, z: -1.15, stop: 7, ry: Math.PI }, { x: 0, z: -1.15 }, { x: 4.2, z: -1.15, stop: 8, ry: Math.PI }, { x: 11.4, z: -1.15 }, { x: 13.4, z: 0.3 },
  { x: 16.7, z: 0.3, stop: 7, ry: Math.PI }, { x: 21.6, z: 0.3, stop: 7, ry: Math.PI }, { x: 26.6, z: 0.3, stop: 7, ry: Math.PI }, { x: 28.4, z: 0.3 }, { x: 28.4, z: 7.5 },
  { x: 25.2, z: 7.5, stop: 8, ry: 0 }, { x: 20.4, z: 7.5, stop: 8, ry: Math.PI }, { x: 14.4, z: 7.5 }, { x: 14.4, z: 2.35 },
  { x: 8.0, z: 2.35, stop: 7, ry: 0 }, { x: 3.0, z: 2.35, stop: 7, ry: Math.PI }, { x: -3.6, z: 2.35, stop: 7, ry: 0 }, { x: -9.2, z: 2.35, stop: 7, ry: 0 }, { x: -16.6, z: 2.35 }
], 1.0);

/* ---------- Anh Ken, chủ quán ----------
   Quán vắng thì đứng hát trên sân khấu. Có ai ngồi xuống bàn thì xuống chúc bia: tới từng người cụng ly, cạn 100%,
   rót đầy lại rồi qua người kế, bàn kế. Máy chủ giao từng "chặng" (path, start, arrive), mọi máy tính ra cùng một chỗ. */
export const KEN = { name: 'Anh Ken · chủ quán', reach: 3.2, gift: 20000, every: 600 };   // 10 phút mời mỗi khách một lần
export const KEN_SPEED = 2.2, KEN_RUSH = 3.4;                                                 // đường dài thì rảo bước
export const KEN_CUP = { clink: 1.5, drink: 1.9, dry: 3.6, pour: 4.5, end: 6.5 };         // giây, tính từ lúc tới bên cạnh người được mời
export const KEN_SHOW = makeRoute([
  { x: 20.4, z: 15.1, stop: 9, ry: Math.PI - 0.2, tag: 'hat' }, { x: 21.0, z: 14.9, stop: 6, ry: Math.PI, tag: 'vay' }, { x: 24.8, z: 15.1, stop: 9, ry: Math.PI + 0.2, tag: 'hat' }, { x: 24.2, z: 14.9, stop: 6, ry: Math.PI, tag: 'moi' }   // đứng hai bên, chừa giữa cho khách chụp hình
], 0.75);
const KRING = 0.78, topZ = T => T.z + SIDE + KRING;
/* Chỗ anh Ken đứng khi cụng ly: chếch sau lưng người ngồi, lọt giữa hai ghế */
export function kenSpot(t, s) { const p = seatPos(t, s), x = p.x - p.fx * 0.66 + p.fz * 0.4, z = p.z - p.fz * 0.66 - p.fx * 0.4; return { x, z, ry: Math.atan2(p.x - x, p.z - z) }; }
/* Vòng đi quanh bàn (sau lưng ghế): toạ độ dọc chu vi, 0 ở góc trên phải rồi đi sang trái */
function kenRing(T) {
  const hx = T.L / 2 + END + KRING, hz = SIDE + KRING, W = 2 * hx, H = 2 * hz, P = 2 * (W + H);
  const at = u => { u = ((u % P) + P) % P; return u < W ? { x: T.x + hx - u, z: T.z + hz } : u < W + H ? { x: T.x - hx, z: T.z + hz - (u - W) } : u < 2 * W + H ? { x: T.x - hx + (u - W - H), z: T.z - hz } : { x: T.x + hx, z: T.z - hz + (u - 2 * W - H) }; };
  const pos = (x, z) => {   // điểm gần nhất trên vòng
    const a = Math.max(-hx, Math.min(hx, x - T.x)), b = Math.max(-hz, Math.min(hz, z - T.z)), d = [[hz - b, hx - a], [a + hx, W + hz - b], [b + hz, W + H + a + hx], [hx - a, 2 * W + H + b + hz]]; return d.sort((p, q) => p[0] - q[0])[0][1];
  };
  const walk = (u, v) => { const f = (((v - u) % P) + P) % P, dir = f <= P / 2 ? 1 : -1, len = dir > 0 ? f : P - f, C = [0, W, W + H, 2 * W + H].map(c => (((c - u) * dir % P) + P) % P).filter(c => c > 0.01 && c < len - 0.01).sort((p, q) => p - q); return [at(u), ...C.map(c => at(u + c * dir)), at(v)]; };
  return { hx, at, pos, walk, top: x => pos(Math.max(T.x - hx, Math.min(T.x + hx, x)), T.z + hz) };
}
const hubOf = x => (x > YARD.x1 ? LANE : 0);
/* Đường tới ghế s của bàn t (t = -1: về sân khấu). from.t: đang đứng ở bàn nào, -1 nếu đang trên sân khấu hay trên lối đi */
export function kenPath(from, t, s) {
  const out = [{ x: from.x, z: from.z }], home = t < 0, B = home ? null : TABLES[t], goal = home ? KEN_SHOW.legs[0].p : kenSpot(t, s), R = B && kenRing(B), v = B && R.pos(goal.x, goal.z);
  if (from.t === t && B) return [...out, ...R.walk(R.pos(from.x, from.z), v), goal];
  const zTo = home ? NORTH[5] : NORTH[B.row], hubTo = home ? LANE : hubOf(B.x); let zAt = from.z, x = from.x;
  if (from.t >= 0) {   // vòng ra lối đi phía trên của bàn đang đứng
    const A = TABLES[from.t], Q = kenRing(A); zAt = NORTH[A.row]; const toward = zAt === zTo && hubOf(A.x) === hubTo && B ? B.x : hubOf(A.x), u = Q.pos(from.x, from.z), here = Q.at(u);
    const w = Q.walk(u, Q.top(here.z > topZ(A) - 0.05 ? here.x : toward)); out.push(...w); x = w[w.length - 1].x; out.push({ x, z: zAt });
  } else if (from.z > NORTH[5]) { zAt = NORTH[5]; out.push({ x, z: zAt }); }
  const hub = hubOf(x);
  if (zAt !== zTo || hub !== hubTo) { out.push({ x: hub, z: zAt }); if (hub !== hubTo) out.push({ x: hub, z: FRONT }, { x: hubTo, z: FRONT }); out.push({ x: hubTo, z: zTo }); x = hubTo; }
  if (home) return [...out, { x: goal.x, z: zTo }, { x: goal.x, z: goal.z }];
  const g = R.at(v), w = R.walk(R.top(g.z > topZ(B) - 0.05 ? g.x : x), v); return [...out, { x: w[0].x, z: zTo }, ...w, { x: goal.x, z: goal.z }];
}
/* Đang đi giữa chừng mà phải đổi hướng: đi tiếp tới ngã rẽ gần nhất trên lối đi rồi mới rẽ, khỏi cắt ngang qua bàn.
   Trả về null nếu đã sát bàn (đi nốt cho xong rồi hẵng rẽ) */
export function kenTurn(job, t) {
  const p = job.path, pos = pointAt(p, Math.max(0, t - job.start) * job.v), at = { x: pos.x, z: pos.z }; let d = Math.max(0, t - job.start) * job.v, i = 1;
  for (; i < p.length - 1; i++) { const L = Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); if (d <= L) break; d -= L; }
  for (let j = i; j < p.length; j++) if ((p[j].x === 0 || p[j].x === LANE) && (p[j].z === FRONT || NORTH.includes(p[j].z))) return { pre: [at, ...p.slice(i, j)], from: { ...p[j], t: -1 } };
  if (job.home) { const j = p.findIndex((q, n) => n >= i && q.z === NORTH[5]); if (j > 0) return { pre: [at, ...p.slice(i, j)], from: { ...p[j], t: -1 } }; }
  const aisle = NORTH.some(z => Math.abs(z - at.z) < 1e-6) && Math.abs(p[i].z - p[i - 1].z) < 1e-6; return job.home || aisle ? { pre: [], from: { ...at, t: -1 } } : null;
}
/* job: { path, start, arrive, v, home, t, s, … } → đang ở đâu, làm gì. cup: số giây đã đứng cạnh người được mời */
export function kenState(job, t) {
  if (t < job.arrive) return { ...pointAt(job.path, Math.max(0, t - job.start) * job.v), moving: true, stage: false, cup: -1 };
  if (job.home) return { ...strollState(KEN_SHOW, t - job.arrive), stage: true, cup: -1 };
  const q = kenSpot(job.t, job.s); return { ...q, moving: false, stage: false, cup: t - job.arrive };
}

/* ---------- Xiếc phun lửa: khoảng trống sát đường, bên phải dãy bàn hàng A ---------- */
export const XIEC = { x: 10.6, z: -3.0, period: 210, show: 46, tip: 10000, reach: 7 };
export const xiecPhase = t => ((t % XIEC.period) + XIEC.period) % XIEC.period;     // 0..show: đang diễn

/* ---------- Độ phê ---------- */
export const DRUNK_PER_BEER = 0.11;
export const DRUNK_DECAY = 0.0045;
export const drunkNow = (d0, at, now) => Math.max(0, d0 - DRUNK_DECAY * Math.max(0, now - at));

/* ---------- Cụng ly ---------- */
export const DZO_BEATS = [0, 0.75, 1.5, 2.25];
export const DZO_HIT = 2.25;
export const DZO_WINDOW = [-0.55, 0.6];

/* ---------- Thật hay thách ---------- */
export const CARDS = [
  ['Thật', 'Kể kỷ niệm quê nhất của bạn hồi đi học.'],
  ['Thật', 'Ai trong bàn bạn muốn đi du lịch cùng nhất?'],
  ['Thật', 'Lần gần nhất bạn khóc là vì chuyện gì?'],
  ['Thật', 'Món ăn bạn ghét nhất mà vẫn phải giả vờ thích?'],
  ['Thật', 'Bạn từng lỡ lời nói xấu ai mà bị nghe thấy chưa?'],
  ['Thật', 'Nếu trúng số 1 tỷ, việc đầu tiên bạn làm là gì?'],
  ['Thật', 'Crush đầu đời của bạn tên gì?'],
  ['Thách', 'Hát một câu bài hát bất kỳ vào chat.'],
  ['Thách', 'Khen từng người trong bàn một câu thật lòng.'],
  ['Thách', 'Nói giọng miền khác trong 3 câu chat tiếp theo.'],
  ['Thách', 'Gõ "Tui là vua bao" vào chat cả quán.'],
  ['Thách', 'Mời cả bàn một ly trà đá (gọi món đi!).'],
  ['Thách', 'Kể một câu chuyện cười, không ai cười thì uống.'],
  ['Thách', 'Đứng dậy đi một vòng quanh quán rồi quay lại.'],
  ['Thách', 'Cụng ly "Dzô" với cả bàn ngay bây giờ.']
];

export const RPS = { bua: '✊', bao: '✋', keo: '✌️' };
export const rpsBeats = (a, b) => (a === 'bua' && b === 'keo') || (a === 'keo' && b === 'bao') || (a === 'bao' && b === 'bua');
export const fmtVND = n => Math.round(n).toLocaleString('vi-VN') + 'đ';
