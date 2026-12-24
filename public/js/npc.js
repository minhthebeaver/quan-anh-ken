import * as THREE from 'three';
import { KEN_CUP, NPC_SEATS, TABLES, seatPos, KITCHEN, WAITER_NAMES, WAITER_SPEED, waiterPath, staffPath, pointAt, pathLen, CARTS, cartState, DZO_HIT, ALL_ITEMS, STAFF, STAFF_HOME } from './shared.js';
import { setPose, BLOB_M } from './human.js';
import { makePerson } from './nguoiai.js';
import { NOEL, santaHat } from './xmas.js';
import { hash, textSprite, liveTex, fitText, softDot, lerpAngle, bakeParts, rng } from './util.js';
import { VC, VCM } from './world.js';
import { part, rev, shape, ribbon, tube, curve, fuse, propMat, GLASS } from './props.js';

/* ---------- Các bàn khách quen ---------- */
const GROUPS = {
  chutu: {
    seats: NPC_SEATS.chutu, drunk: 0.75, slump: 2,
    people: [{ shirt: '#f2f2f2', hair: 'hoi', belly: 1 }, { shirt: '#8a8f99', hair: 'ngan', belly: 1 }, { shirt: '#3b6fa8', hair: 'hoi' }, { shirt: '#f2e6c8', hair: 'dinh', belly: 1 }, { shirt: '#6a4a8a', hair: 'ngan' }],
    lines: ['Hồi đó tao với mày…', 'Uống đi, nghĩ ngợi chi!', 'Nay tao bao, đứa nào giành tao giận!', 'Quán Anh Ken mồi bén ghê', 'Đời mà, vui là chính!', 'Một ly nữa thôi rồi về…', 'Thằng Út dạo này sao rồi?'],
    items: ['bia', 'bia', 'bia', 'bia', 'bia', 'bia', 'kho_muc', 'dau_phong', 'oc_len', 'khan']
  },
  vanphong: {
    seats: NPC_SEATS.vanphong, drunk: 0.35,
    people: [{ shirt: '#ffffff', hair: 'vuot', shorts: false }, { gender: 'nu', shirt: '#bcd6f2', hair: 'dai', shorts: false }, { gender: 'nu', shirt: '#f2d0d8', hair: 'bui', shorts: false }, { shirt: '#ffffff', hair: 'ngan', shorts: false, belly: 1 },
      { shirt: '#dfe8f0', hair: 'dinh', shorts: false }, { gender: 'nu', shirt: '#ffffff', hair: 'ngang', shorts: false }, { shirt: '#a8c8e8', hair: 'ngan', shorts: false }, { gender: 'nu', shirt: '#f2e0a8', hair: 'duoi', shorts: false }, { shirt: '#2a3a5a', hair: 'vuot', shorts: false }],
    lines: ['Sếp mới khó tính dữ thần', 'Deadline thứ Hai đó nha', 'Thôi nay quên KPI đi!', 'Ủa ai chưa nộp báo cáo?', 'Team building mà, cạn đi!', 'Lương về là nhậu liền', 'Mai xin WFH nha mấy ông', 'Chị bao bàn này nha!'],
    items: ['bia', 'bia', 'bia', 'bia', 'nuoc_ngot', 'tra_da', 'tra_da', 'lau_thai', 'goi_xoai', 'canh_ga', 'dau_hu', 'khan', 'khan']
  },
  congtrinh: {
    seats: NPC_SEATS.congtrinh, drunk: 0.55,
    people: [{ shirt: '#f28a2a', hair: 'mu' }, { shirt: '#2a5aa8', hair: 'ngan' }, { shirt: '#3a6a3a', hair: 'mu' }, { shirt: '#9a7a5a', hair: 'dinh', belly: 1 }, { shirt: '#e8c040', hair: 'ngan' }],
    lines: ['Công trình xong rồi, xả hơi thôi!', 'Ông thầu chưa trả tiền nữa', 'Mai đổ bê tông 5 giờ sáng đó', 'Một hai ba, dô!', 'Ốc ở đây ngon số dách', 'Nhậu xong ai chở ai về?'],
    items: ['bia', 'bia', 'bia', 'bia', 'bia', 'nghieu', 'dau_hu', 'oc_len']
  }
};
const STAFF_LINES = ['Dzô anh chị ơi! 🍻', 'Chúc cả bàn làm ăn phát đạt!', 'Một hai ba… dzô!', 'Uống từ từ thôi nha!', 'Mồi ngon không anh chị?', 'Hôm nay vui ghê á!', 'Cạn ly nè!', 'Nhớ ghé Anh Ken hoài nha!'];

const bubbleCache = new Map();
function bubble(text, o) {
  const k = text + (o?.bg || '');
  if (!bubbleCache.has(k) && bubbleCache.size > 240) { const [old, b] = bubbleCache.entries().next().value; bubbleCache.delete(old); b.material.map.dispose(); b.material.dispose(); }   // lời chúc có tên khách nên phải giới hạn
  if (!bubbleCache.has(k)) bubbleCache.set(k, textSprite(text, { bg: 'rgba(255,248,232,.95)', color: '#3a1604', size: 30, scale: 0.34, ...o }));
  return bubbleCache.get(k);
}

/* ---------- Xe đẩy: khung + mồi + than gộp 1 mesh, tủ kính 1 mesh ---------- */
const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
// ảnh chung cho 2 xe (512×512, góc dưới phải để trắng cho phần không có ảnh): [x, y, rộng, cao]
const signCell = i => [0, i * 112, 512, 110], artCell = i => [i * 256, 224, 256, 112];
const cartTex = () => liveTex(512, 512, g => {
  const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.textAlign = 'center'; g.textBaseline = 'middle';
  CARTS.forEach((c, i) => {
    const [bg, fg, ed] = i ? ['#ffce2e', '#b01a0e', '#e8432f'] : ['#c4161c', '#fff3c0', '#ffd23a'], y = i * 112;
    g.fillStyle = bg; g.fillRect(0, y, 512, 110); g.strokeStyle = ed; g.lineWidth = 6; g.strokeRect(9, y + 9, 494, 92);
    g.fillStyle = fg; fitText(g, c.sign, 256, y + 58, 400, 72, 900);
    for (const x of [44, 468]) for (let k = 0; k < 5; k++) dot(x + Math.cos(k * TAU / 5) * 11, y + 55 + Math.sin(k * TAU / 5) * 11, 6, ed);
    // hông xe vẽ tay
    const X = i * 256; g.save(); g.beginPath(); g.rect(X, 224, 256, 112); g.clip();
    g.fillStyle = i ? '#fff0c4' : '#f3e3bd'; g.fillRect(X, 224, 256, 112); g.strokeStyle = i ? '#2a5fb8' : '#c4161c'; g.lineWidth = 7; g.strokeRect(X + 5, 229, 246, 102);
    if (i) for (let k = 0; k < 4; k++) { g.save(); g.translate(X + 46 + k * 55, 268); g.rotate(-0.5); g.fillStyle = '#fffaf0'; g.fillRect(-9, -24, 18, 48); g.fillStyle = ['#e8627e', '#ff9a2a', '#e8627e', '#3aa86a'][k]; for (let q = 0; q < 4; q++) { g.beginPath(); g.moveTo(-9, -24 + q * 13); g.lineTo(9, -18 + q * 13); g.lineTo(9, -12 + q * 13); g.lineTo(-9, -18 + q * 13); g.fill(); } g.restore(); }
    else { g.fillStyle = '#d07a34'; g.beginPath(); g.moveTo(X + 34, 266); g.lineTo(X + 74, 242); g.lineTo(X + 72, 254); g.lineTo(X + 150, 254); g.lineTo(X + 150, 278); g.lineTo(X + 72, 278); g.lineTo(X + 74, 290); g.fill(); g.strokeStyle = '#d07a34'; g.lineWidth = 5; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(X + 148, 256 + k * 4); g.quadraticCurveTo(X + 180, 250 + k * 6, X + 214, 238 + k * 11); g.stroke(); } dot(X + 140, 262, 3.5, '#2a1208'); }
    g.fillStyle = i ? '#b01a0e' : '#8a1410'; fitText(g, i ? 'GIÒN NGỌT · ĐẬU PHỘNG' : 'NƯỚNG THAN HỒNG', X + 128, 314, 220, 22, 900); g.restore();
  });
});
let cartMat = null;
function cartModel(c) {
  const o = [], glass = [], r = rng(40 + c.id), box = new THREE.BoxGeometry(1, 1, 1), nub = new THREE.SphereGeometry(1, 5, 3), K = c.id === 0;
  const add = (geo, col, q) => o.push(part(geo, col, q)), bx = (w, h, d, col, x, y, z, q) => add(box, col, { p: [x, y, z], s: [w, h, d], ...q });
  const inox = { m: 0.75, r: 0.3 }, paint = K ? '#1c6a70' : '#2a5fb8', trim = K ? '#c4161c' : '#ffce2e', panel = new THREE.PlaneGeometry(1, 1);
  // thùng xe sơn, mép và mặt bàn inox, tranh vẽ hai hông
  bx(0.64, 0.45, 1.08, paint, 0, 0.645, 0, { r: 0.42, tint: (q, v) => q.multiplyScalar(v.y < 0 ? 0.6 : 1) });
  bx(0.71, 0.028, 1.15, '#c4cbd2', 0, 0.884, 0, inox); bx(0.67, 0.03, 1.11, trim, 0, 0.42, 0, { r: 0.4 }); bx(0.655, 0.018, 1.095, trim, 0, 0.845, 0, { r: 0.4 });
  for (const s of [-1, 1]) add(panel, '#ffffff', { p: [s * 0.3225, 0.645, 0], e: [0, s * Math.PI / 2, 0], s: [0.78, 0.34, 1], uv: artCell(c.id), r: 0.5, g: 0.12 });
  // bánh lớn có căm, hai bánh nhỏ phía trước
  const tyre = new THREE.TorusGeometry(0.25, 0.027, 5, 18), rim = new THREE.TorusGeometry(0.222, 0.009, 4, 18), hub = new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8);
  for (const s of [-1, 1]) {
    const x = s * 0.375, z = -0.12, e = [0, Math.PI / 2, 0];
    add(tyre, '#17181b', { p: [x, 0.278, z], e, r: 0.85 }); add(rim, '#c9d0d6', { p: [x, 0.278, z], e, ...inox }); add(hub, '#8a9098', { p: [x, 0.278, z], e: [0, 0, Math.PI / 2], ...inox });
    for (let k = 0; k < 6; k++) bx(0.006, 0.44, 0.006, '#c9d0d6', x, 0.278, z, { e: [k * Math.PI / 6, 0, 0], ...inox });
    add(new THREE.TorusGeometry(0.075, 0.024, 5, 10), '#17181b', { p: [s * 0.25, 0.1, 0.43], e, r: 0.85 }); add(hub, '#9aa0a8', { p: [s * 0.25, 0.1, 0.43], e: [0, 0, Math.PI / 2], s: [1.7, 0.6, 1.7], ...inox }); bx(0.05, 0.22, 0.03, '#6a7078', s * 0.25, 0.3, 0.43, inox);
    // tay đẩy bọc cao su
    add(tube(curve([[s * 0.27, 0.8, -0.54], [s * 0.27, 0.86, -0.64], [s * 0.27, 0.96, -0.76], [s * 0.27, 0.985, -0.88]], 6), 0.014, 6), '#c4cbd2', inox); add(tube([V(s * 0.27, 0.982, -0.8), V(s * 0.27, 0.986, -0.9)], 0.02, 7), '#1c1d20', { r: 0.8 });
  }
  add(tube([V(-0.37, 0.278, -0.12), V(0.37, 0.278, -0.12)], 0.013, 6), '#6a7078', inox); add(tube([V(-0.27, 0.9, -0.69), V(0.27, 0.9, -0.69)], 0.011, 6), '#c4cbd2', inox);
  // tủ kính khung nhôm
  const z0 = -0.53, z1 = K ? 0.1 : 0.53, zc = (z0 + z1) / 2, zl = z1 - z0, y0 = 0.9, y1 = 1.38;
  for (const s of [-1, 1]) { for (const z of [z0, z1]) bx(0.02, y1 - y0, 0.02, '#c4cbd2', s * 0.32, (y0 + y1) / 2, z, inox); for (const y of [y0 + 0.008, y1]) bx(0.022, 0.022, zl + 0.02, '#c4cbd2', s * 0.32, y, zc, inox); bx(0.024, 0.014, zl, trim, s * 0.322, 1.14, zc, { r: 0.4 }); }
  for (const z of [z0, z1]) bx(0.64, 0.022, 0.022, '#c4cbd2', 0, y1, z, inox);
  bx(0.62, 0.008, zl, '#8a9098', 0, 1.128, zc, { ...inox, tint: q => q.multiplyScalar(0.8) });
  glass.push(part(box, '#cfe6ee', { p: [0, (y0 + y1) / 2, zc], s: [0.63, y1 - y0 - 0.02, zl - 0.01], r: 0.05, g: 0.7, a: 0.1 }));
  // cột, mái bạt sọc võng nhẹ, diềm răng cưa
  for (const sx of [-1, 1]) for (const z of [-0.53, 0.53]) bx(0.022, 0.96, 0.022, '#c4cbd2', sx * 0.33, 1.38, z, inox);
  const sec = [[-0.5, 1.83], [-0.28, 1.925], [0, 1.965], [0.28, 1.925], [0.5, 1.83]], N = 8, w = 1.44 / N, c1 = K ? '#d0241c' : '#2f6fe0', c2 = K ? '#f6ead0' : '#ffd84a';
  for (let k = 0; k < N; k++) {
    const z = -0.72 + (k + 0.5) * w, col = k % 2 ? c2 : c1;
    add(ribbon(sec.map(([x, y]) => V(x, y, z)), w), col, { r: 0.75, tint: (q, v, i) => { if (i >= sec.length * 2) q.multiplyScalar(0.55); } });
    for (const s of [-1, 1]) add(ribbon([0, 0.5, 1].map(t => V(s * (0.5 + t * 0.012), 1.832 - t * 0.085, z)), t => w * (t < 0.6 ? 1 : 0.42), { up: V(s, 0, 0) }), col, { r: 0.75 });
  }
  for (const z of [-0.72, 0.72]) add(ribbon(sec.map(([x, y]) => V(x, y - 0.03, z)), 0.06, { up: V(0, 0, 1) }), c1, { r: 0.75 });
  // biển hiệu hai mặt có hộp, dây bóng đèn màu
  for (const s of [-1, 1]) {
    bx(0.03, 0.31, 1.17, trim, s * 0.348, 1.555, 0, { r: 0.4 }); add(panel, '#ffffff', { p: [s * 0.3645, 1.555, 0], e: [0, s * Math.PI / 2, 0], s: [1.13, 0.27, 1], uv: signCell(c.id), r: 0.5, g: 0.8 });
    for (let k = 0; k < 9; k++) add(nub, K ? '#ffd890' : ['#ff5a4a', '#ffd23a', '#4ad07a', '#5ab4ff'][k % 4], { p: [s * 0.485, 1.742 - Math.sin(k / 8 * Math.PI * 2) ** 2 * 0.02, -0.64 + k * 0.16], s: 0.0145, g: K ? 2.6 : 2.2 });
  }
  // đèn chụp tôn
  const lamp = (y, z) => { add(rev([[0, 0.06, '#fff2cc', 0.5, 0, 1.2], [0.032, 0.05], [0.094, -0.002]], 12), null, { p: [0, y, z] }); add(rev([[0.096, -0.002, '#2c6e52', 0.4], [0.034, 0.052], [0.012, 0.08], [0, 0.082]], 12), null, { p: [0, y, z] }); add(nub, '#fff0c0', { p: [0, y - 0.004, z], s: [0.03, 0.036, 0.03], g: 4 }); bx(0.006, 1.9 - y, 0.006, '#1c1d20', 0, (y + 0.08 + 1.9) / 2, z); };
  // loa phóng thanh
  add(rev([[0.016, 0, '#dfe3e6', 0.45], [0.022, 0.06], [0.05, 0.11], [0.092, 0.14], [0.086, 0.14, '#8a9098'], [0.04, 0.09, '#3a3d44'], [0, 0.05]], 12), null, { p: [0.2, 1.24, 0.53], e: [Math.PI / 2 - 0.1, 0, 0] });
  if (K) {
    // khô mực treo dây trong tủ
    const hang = (x, y, z, s, warm) => { const q = { p: [x, y, z], s, r: 0.5, g: warm, tint: (cc, v) => cc.multiplyScalar(1.05 - Math.abs(v.z) * 5) };
      add(ribbon([0, 0.025, 0.05, 0.075, 0.1, 0.14, 0.165].map(d => V(Math.sin(d * 24) * 0.004, -d, 0)), t => t < 0.6 ? 0.012 + 0.088 * Math.sin(t / 0.6 * 2.7) : 0.056 - (t - 0.6) * 0.02, { up: V(1, 0, 0) }), '#e0a060', q);
      for (let k = 0; k < 5; k++) add(ribbon([V(0, -0.16, (k - 2) * 0.008), V(0.006, -0.2, (k - 2) * 0.012), V(-0.004, -0.235 - r() * 0.02, (k - 2) * 0.017 + (r() - 0.5) * 0.01)], t => 0.0085 - t * 0.005, { up: V(1, 0, 0) }), '#b8703a', q); };
    for (const x of [-0.27, 0.27]) { for (let k = 0; k < 5; k++) hang(x, 1.355 - (k % 2) * 0.012, -0.455 + k * 0.121, 0.84 + r() * 0.12, 0.3); add(tube([V(x, 1.36, z0), V(x, 1.352, zc), V(x, 1.36, z1)], 0.003, 4), '#e8e0c8'); }
    // kệ dưới: khay khô mực xếp lớp, kệ trên: hũ tương ớt
    for (const [x, z] of [[-0.16, -0.37], [0.16, -0.37], [-0.16, -0.06], [0.16, -0.06]]) {
      add(rev([[0.128, 0, '#dfe6e4', 0.2], [0.15, 0.026], [0.15, 0.026, '#2f7fc4'], [0.154, 0.03], [0.146, 0.03], [0.14, 0.022, '#dfe6e4'], [0.12, 0.006], [0, 0.006]], 12), null, { p: [x, 0.9, z] });
      for (let k = 0; k < 6; k++) add(ribbon([-0.1, -0.07, -0.035, 0.02, 0.06, 0.115].map((d, q) => V(d, (q % 2) * 0.008, 0)), t => t < 0.45 ? 0.016 + 0.095 * Math.sin(t / 0.45 * 2.6) : t < 0.85 ? 0.066 : 0.02), k % 2 ? '#e6ac68' : '#cf8c4a', { p: [x + (r() - 0.5) * 0.04, 0.914 + k * 0.0085, z + (r() - 0.5) * 0.04], e: [(r() - 0.5) * 0.16, r() * TAU, (r() - 0.5) * 0.16], r: 0.5, tint: (q, v) => q.multiplyScalar(1.08 - Math.abs(v.z) * 7) });
    }
    for (const [x, col] of [[-0.24, '#d8240e'], [0.0, '#e8a020'], [0.24, '#d8240e']]) add(rev([[0.036, 0, col, 0.2], [0.038, 0.07], [0.038, 0.07, '#f0ead8', 0.4], [0.038, 0.088], [0, 0.092]], 10), null, { p: [x, 1.133, 0.02] });
    // bếp than: thành gang, than hồng, vỉ, mực đang nướng
    const gz = 0.335; for (const s of [-1, 1]) { bx(0.024, 0.1, 0.37, '#2a2b2f', s * 0.27, 0.948, gz, { r: 0.7, m: 0.3 }); bx(0.56, 0.1, 0.024, '#2a2b2f', 0, 0.948, gz + s * 0.18, { r: 0.7, m: 0.3 }); }
    bx(0.52, 0.01, 0.34, '#ff2c04', 0, 0.93, gz, { g: 1.3 });
    const coal = shape(new THREE.IcosahedronGeometry(1, 0), () => {});
    for (let k = 0; k < 34; k++) { const hot = r(); add(coal, hot < 0.55 ? '#ff5a12' : hot < 0.8 ? '#7a1c08' : '#3a3634', { p: [(r() - 0.5) * 0.47, 0.946 + r() * 0.012, gz + (r() - 0.5) * 0.29], e: [r() * 3, r() * 3, 0], s: [0.026, 0.018, 0.024], r: 0.9, g: hot < 0.55 ? 0.9 + r() * 1.5 : hot < 0.8 ? 1.1 : 0, tint: (q, v) => { if (v.y > 0.5) q.lerp(new THREE.Color('#8a8078'), 0.35); } }); }
    for (let k = 0; k < 9; k++) bx(0.004, 0.004, 0.35, '#8a8f96', -0.24 + k * 0.06, 1.0, gz, inox); for (const z of [-0.12, 0.12]) bx(0.54, 0.004, 0.004, '#8a8f96', 0, 0.997, gz + z, inox);
    for (const [x, z, a] of [[-0.13, 0.01, 0.2], [0.05, -0.03, -0.25], [0.19, 0.03, 0.1]]) {
      const q = { p: [x, 1.006, gz + z], e: [0, a, 0], r: 0.5, g: 0.1, tint: (cc, v) => cc.lerp(new THREE.Color('#5a2408'), Math.min(1, Math.abs(v.x) * 13)) };
      add(ribbon([-0.11, -0.085, -0.055, -0.02, 0.03, 0.065].map((d, i) => V(0, (i % 2) * 0.007, d)), t => t < 0.5 ? 0.016 + 0.1 * Math.sin(t / 0.5 * 2.6) : 0.066), '#e6a45e', q);
      for (let k = 0; k < 5; k++) add(ribbon([V((k - 2) * 0.01, 0.005, 0.06), V((k - 2) * 0.016, 0.014, 0.095), V((k - 2) * 0.02 + r() * 0.01, 0.006, 0.13)], t => 0.009 - t * 0.005), '#b8703a', q);
    }
    lamp(1.29, 0.335);
    // quạt nan treo đầu xe
    add(ribbon([0, 0.06, 0.09, 0.13, 0.18, 0.22, 0.24].map(d => V(0, d, 0)), t => t < 0.25 ? 0.022 : 0.07 + 0.13 * Math.sin((t - 0.25) / 0.75 * 2.7), { up: V(0, 0, 1) }), '#d8b070', { p: [-0.12, 0.6, 0.548], e: [0, 0, 0.35], r: 0.8 });
  } else {
    // kẹo kéo: khối kẹo vắt vòng trên móc, ống kẹo que, kẹo mút xoáy
    const twist = (pts, rad, a, b, q = {}) => { const n = pts.length; add(tube(pts, rad, 8, { twist: n * 0.9, cap: false, ...q.t }), '#ffffff', { r: 0.26, g: 0.08, tint: (cc, v, i) => cc.set(((i % 8) >> 1) % 2 ? a : b), ...q }); };
    for (const x of [-0.2, 0.2]) twist(curve([[x, 1.33, -0.46], [x, 1.22, -0.36], [x, 1.33, -0.24], [x, 1.21, -0.12], [x, 1.33, 0], [x, 1.21, 0.12], [x, 1.33, 0.24], [x, 1.22, 0.36], [x, 1.33, 0.46]], 26), 0.026, '#fff8ea', '#f48aa2', { t: { up: V(1, 0, 0) } });
    [['#e8432f', -0.4], ['#2fae66', -0.14], ['#2f6fe8', 0.14], ['#ff9a2a', 0.4]].forEach(([col, z], i) => { for (const x of [-0.2, 0.2]) {
      add(rev([[0.05, 0, col, 0.3], [0.058, 0.09], [0.06, 0.094], [0.052, 0.09, '#3a2416'], [0, 0.08]], 12), null, { p: [x, 0.9, z] });
      for (let k = 0; k < 5; k++) { const a = k * TAU / 5 + i; twist([V(0, 0.02, 0), V(0, 0.085, 0), V(0, 0.15, 0)], 0.0115, '#fffaf0', ['#e8627e', '#ffb02a', '#52b86a', '#5aa8f0'][(i + k) % 4], { p: [x + Math.cos(a) * 0.028, 0.96, z + Math.sin(a) * 0.028], e: [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22], t: { up: V(1, 0, 0), twist: 3, cap: true } }); }
    } });
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) { const z = -0.42 + k * 0.168, col = ['#ff5a7a', '#ffb02a', '#7a5ae0'][k % 3];
      add(rev([[0.05, 0, col, 0.2, 0, 0.12], [0.046, 0.009], [0.036, 0.011, '#fffaf0'], [0.025, 0.012, col], [0.013, 0.012, '#fffaf0'], [0, 0.013, col]], 9), null, { p: [s * 0.27, 1.2, z], e: [0, 0, -s * Math.PI / 2] }); bx(0.005, 0.07, 0.005, '#f6f0e0', s * 0.27, 1.155, z); }
    lamp(1.27, 0);
    // chuông đồng
    add(rev([[0.036, 0, '#e0b040', 0.25, 0.8], [0.026, 0.02], [0.02, 0.045], [0, 0.052]], 10), null, { p: [0.12, 0.92, -0.69] });
  }
  cartMat ||= propMat(cartTex());
  // xe chạy ngoài vùng đèn cố định nên ánh đèn chụp, dây bóng và than hồng được nướng sẵn vào từng đỉnh
  const geo = fuse(o), P = geo.attributes.position, Q = geo.attributes.normal, M = geo.attributes.aM, p = V(0, 0, 0), q = V(0, 0, 0), l = V(0, 0, 0);
  const lamps = [[0, K ? 1.25 : 1.23, K ? 0.335 : 0, 0.075], [0, 1.7, 0, 0.05], ...[-1, 1].flatMap(s => [-0.45, 0, 0.45].map(z => [s * 0.62, 1.66, z, 0.05])), ...(K ? [[0, 1.02, 0.335, 0.02]] : [])];
  for (let i = 0; i < P.count; i++) {
    if (M.getZ(i) > 0.5) continue;   // biển hiệu, bóng đèn, than đã tự sáng
    let e = 0; p.fromBufferAttribute(P, i); q.fromBufferAttribute(Q, i);
    for (const [x, y, z, w] of lamps) { l.set(x, y, z).sub(p); const d2 = l.lengthSq(); e += w * Math.max(0, q.dot(l.normalize()) * 0.8 + 0.2) / (d2 + 0.06); }
    M.setZ(i, M.getZ(i) + Math.min(0.75, e));
  }
  return [new THREE.Mesh(geo, cartMat), new THREE.Mesh(fuse(glass), GLASS)];
}

/* Được anh Ken mời: quay sang giơ ly, chạm ly rồi cạn theo. e: số giây từ lúc anh Ken tới bên cạnh */
export const cupAct = e => (e < KEN_CUP.drink ? 'toast' : e < KEN_CUP.dry ? 'drink' : e < KEN_CUP.pour + 0.4 ? 'cheer' : null), cupK = e => Math.max(0, Math.min(1, (e - KEN_CUP.drink) / (KEN_CUP.dry - KEN_CUP.drink)));
export const cupTurn = (c, p, ry) => (c.e < KEN_CUP.pour ? Math.max(-1.75, Math.min(1.75, lerpAngle(0, Math.atan2(c.x - p.x, c.z - p.z) - ry, 1))) : 0);

export function createNpcs(scene, props, sfx) {
  const N = { tables: [], waiters: [], carts: [], staff: [], jobs: [], staffState: STAFF.map(() => null) };
  const sayTo = (ch, text, o) => {
    if (ch.sayText === text) return;
    if (ch.say) ch.root.remove(ch.say);
    ch.sayText = text; ch.say = null;
    if (text) { const s = bubble(text, o).clone(); s.position.y = ch.sayY || 1.62; ch.root.add(s); ch.say = s; }
  };

  N.sayTo = sayTo;
  TABLES.filter(t => t.npc).forEach(T => {
    const G = GROUPS[T.npc];
    const chars = G.seats.map((s, i) => {
      const o = G.people[i % G.people.length];
      const ch = makePerson({ seed: T.id * 31 + i * 7 + 3, ...o });
      const sp = seatPos(T.id, s);
      ch.root.position.set(sp.x, 0, sp.z); ch.root.rotation.y = sp.ry; ch.baseRy = sp.ry; ch.seat = s;
      ch.setGlass(o.gender === 'nu' && i % 2 ? 'tra' : 'bia'); ch.setDrunk(G.drunk * (0.6 + hash(T.id, i) * 0.6));
      ch.sayY = 1.66; ch.blob.visible = false; ch.root.traverse(m => { if (m.isMesh) m.castShadow = true; }); scene.add(ch.root); return ch;
    });
    props.setItems(T.id, G.items.map((k, i) => ({ id: 9000 + T.id * 50 + i, k, at: 0 })));
    const lbl = textSprite(T.name, { size: 24, scale: 0.24, bg: 'rgba(30,20,10,.6)' }); lbl.position.set(T.x, 2.25, T.z); scene.add(lbl);
    N.tables.push({ T, G, chars, lastClink: -1 });
  });

  /* ---------- Nhân viên bưng món ---------- */
  const trayGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.015, 18);
  const trayMat = new THREE.MeshStandardMaterial({ color: 0xc0c6cc, metalness: 0.8, roughness: 0.3 });
  const onTray = {
    bottle: bakeParts([[new THREE.CylinderGeometry(1, 1, 1, 8), '#2f6b2a', 0, 0.1, 0, 0, 0, 0, 0.03, 0.2, 0.03], [new THREE.CylinderGeometry(1, 1, 1, 6), '#2f6b2a', 0, 0.23, 0, 0, 0, 0, 0.012, 0.07, 0.012]]),
    plate: bakeParts([[new THREE.CylinderGeometry(1, 1, 1, 12), '#f4f2ec', 0, 0.01, 0, 0, 0, 0, 0.1, 0.02, 0.1], [new THREE.SphereGeometry(1, 8, 6), '#c8743a', 0, 0.03, 0, 0, 0, 0, 0.07, 0.03, 0.07]])
  };
  KITCHEN.forEach((K, w) => {
    const ch = makePerson({ seed: 501 + w, gender: w ? 'nam' : 'nu', shirt: ['#c4161c', '#2a2a2a', '#1f7a4a'][w], hair: ['duoi', 'ngan', 'dinh'][w], shorts: false, apron: '#f2e8d0', non: NOEL && santaHat() });
    ch.root.position.set(K.x, 0, K.z); ch.root.rotation.y = Math.PI;
    const lbl = textSprite(WAITER_NAMES[w], { size: 26, scale: 0.26, bg: 'rgba(196,22,28,.85)', color: '#fff' }); lbl.position.y = NOEL ? 2.0 : 1.74; ch.root.add(lbl);
    const tray = new THREE.Group(); tray.position.set(0, 0.8, 0.38); ch.root.add(tray);
    tray.add(new THREE.Mesh(trayGeo, trayMat)); tray.visible = false;
    ch.sayY = NOEL ? 2.3 : 2.04; scene.add(ch.root);
    const W = { ch, tray, items: new THREE.Group(), jobId: -1, walk: 0 }; tray.add(W.items);
    N.waiters.push(W);
  });

  /* ---------- Phục vụ ngồi cùng nâng ly ---------- */
  STAFF.forEach((S, i) => {
    const ch = makePerson({ seed: 800 + i, gender: S.gender, shirt: S.shirt, hair: S.hair, shorts: false, sandal: '#1d1d1d', non: NOEL && santaHat() });
    const H = STAFF_HOME[i]; ch.root.position.set(H.x, 0, H.z); ch.root.rotation.y = Math.PI;
    const lbl = textSprite(S.name + ' 🥂', { size: 26, scale: 0.26, bg: 'rgba(232,67,106,.85)', color: '#fff' }); lbl.position.y = NOEL ? 2.0 : 1.74; ch.root.add(lbl);
    ch.setGlass('bia'); ch.sayY = NOEL ? 2.3 : 2.04; scene.add(ch.root);
    N.staff.push({ ch, walk: 0, ret: null, last: null });
  });
  N.setStaff = (arr, st) => {
    arr.forEach((b, i) => {
      const S = N.staff[i], prev = N.staffState[i];
      if (prev && !b) S.ret = { path: staffPath(STAFF_HOME[i], prev.t, prev.s).reverse(), start: Math.max(st, Math.min(prev.until, st)) };
      if (b) S.ret = null;
      N.staffState[i] = b;
    });
  };

  /* ---------- Xe đẩy ---------- */
  CARTS.forEach(c => {
    const g = new THREE.Group(); scene.add(g);
    g.add(...cartModel(c));
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1), BLOB_M); shade.rotation.x = -Math.PI / 2; shade.position.y = 0.015; g.add(shade);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ map: softDot('rgba(255,210,140,.45)', 64), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02; g.add(glow);
    const seller = makePerson({ seed: 700 + c.id, gender: c.id ? 'nam' : 'nu', shirt: c.id ? '#5a7ab8' : '#b8546a', hair: c.id ? 'mu' : 'nonla', shorts: false });
    seller.sayY = 1.9; scene.add(seller.root);
    const lbl = textSprite(c.name, { size: 24, scale: 0.24, bg: 'rgba(30,20,10,.75)' }); lbl.position.y = 2.25; g.add(lbl);
    N.carts.push({ c, g, seller, lastStop: -2, walk: 0 });
  });

  /* ---------- Cập nhật ---------- */
  N.update = (dt, st, t, listener, dzoActive) => {
    const near = (x, z, r) => listener ? Math.max(0, 1 - Math.hypot(listener.x - x, listener.z - z) / r) : 0;

    for (const NT of N.tables) {
      const id = NT.T.id, k = id / 4, G = NT.G;
      const P = 24 + k * 5, ph = ((st + k * 9) % P + P) % P, round = Math.floor((st + k * 9) / P);
      const dz = ph < 4.8;
      if (dz && ph >= DZO_HIT && NT.lastClink !== round) { NT.lastClink = round; sfx.clink(near(NT.T.x, NT.T.z, 18) * 0.7); sfx.cheer(near(NT.T.x, NT.T.z, 22) * 0.5); }
      const speakSlot = Math.floor(st / 5 + id), speaker = Math.floor(hash(id, speakSlot) * NT.chars.length), speaks = hash(id + 7, speakSlot) < 0.65;
      const spk = NT.chars[speaker].root.position;
      NT.chars.forEach((ch, i) => {
        let act = null, kk = 0, text = null;
        if (dz) {
          if (ph > 0.4 && ph < 3.3) act = 'raise';
          else if (ph >= 3.3) { act = 'drink'; kk = (ph - 3.3) / 1.4; }
          if (i === 0 && ph < 2.25) text = 'Một… hai… ba…';
          if (ph >= 2.25 && ph < 3.6 && i % 3 === 0) text = i % 2 ? 'DZÔ!!!' : 'Dô dô!';
        } else {
          const slot = Math.floor((st + i * 2.3) / 7), dk = (st + i * 2.3) / 7 - slot;
          if (hash(id * 4 + i, slot) < 0.3 && dk < 0.23) { act = 'drink'; kk = dk / 0.23; }
          else if (i === speaker && speaks) { act = 'talk'; text = (st / 5 + id) % 1 > 0.75 ? null : G.lines[Math.floor(hash(id, speakSlot + 99) * G.lines.length)]; }
        }
        const cup = N.toast && N.toast.t === id && N.toast.s === ch.seat ? N.toast : null, turn = cup ? cupTurn(cup, ch.root.position, ch.baseRy) : 0;
        if (cup) { act = cupAct(cup.e); kk = cupK(cup.e); text = cup.e > 2 && cup.e < 3.4 ? 'Cạn luôn anh Ken!' : null; }
        ch.root.rotation.y = lerpAngle(ch.root.rotation.y, ch.baseRy + turn, Math.min(1, dt * 6));
        const p = ch.root.position;
        const look = cup || i === speaker ? 0 : Math.max(-0.9, Math.min(0.9, lerpAngle(0, Math.atan2(spk.x - p.x, spk.z - p.z) - ch.baseRy, 1)));
        setPose(ch, { mode: 'sit', act, k: kk, t, look, slump: G.slump === i ? 0.6 : 0 });
        ch.root.rotation.z = Math.sin(t * 0.8 + i) * 0.03 * ch.drunk;
        ch.update(dt);
        sayTo(ch, text);
      });
    }

    // nhân viên bưng món
    N.jobs = N.jobs.filter(j => j.back > st - 0.5);
    N.waiters.forEach((W, w) => {
      const ch = W.ch, K = KITCHEN[w];
      const job = N.jobs.filter(j => j.w === w && j.start <= st && st < j.back).sort((a, b) => a.start - b.start)[0];
      let mode = 'stand', act = null, text = null;
      if (job) {
        const path = waiterPath(w, job.table), L = pathLen(path);
        if (W.jobId !== job.id) {
          W.jobId = job.id; W.items.clear();
          job.keys.slice(0, 5).forEach((key, i) => { const m = new THREE.Mesh(ALL_ITEMS[key]?.model === 'bottle' ? onTray.bottle : onTray.plate, VC); const a = i / 5 * 6.28; m.position.set(Math.cos(a) * 0.1, 0.008, Math.sin(a) * 0.1); W.items.add(m); });
        }
        if (st < job.arrive) { const p = pointAt(path, (st - job.start) * WAITER_SPEED); ch.root.position.set(p.x, 0, p.z); ch.root.rotation.y = lerpAngle(ch.root.rotation.y, p.ry, Math.min(1, dt * 10)); mode = 'walk'; act = 'carry'; W.tray.visible = W.items.visible = true; }
        else if (st < job.leave) { const p = path[path.length - 1]; ch.root.position.set(p.x, 0, p.z); const T = TABLES[job.table]; ch.root.rotation.y = lerpAngle(ch.root.rotation.y, Math.atan2(T.x - p.x, T.z - p.z), Math.min(1, dt * 8)); act = 'carry'; W.tray.visible = true; W.items.visible = st < job.arrive + 0.8; if (!job.npc) text = 'Món ra rồi nè!'; }
        else { const p = pointAt(path, Math.max(0, L - (st - job.leave) * WAITER_SPEED)); ch.root.position.set(p.x, 0, p.z); ch.root.rotation.y = lerpAngle(ch.root.rotation.y, p.ry + Math.PI, Math.min(1, dt * 10)); mode = 'walk'; W.tray.visible = false; }
      } else { ch.root.position.set(K.x, 0, K.z); ch.root.rotation.y = lerpAngle(ch.root.rotation.y, Math.PI, Math.min(1, dt * 5)); W.tray.visible = false; if (Math.floor(st / 9 + w) % 4 === 0) act = 'wave'; }
      W.walk += mode === 'walk' ? dt * 9 : 0;
      setPose(ch, { mode, act, ph: W.walk, t }); ch.update(dt); sayTo(ch, text);
    });

    // phục vụ ngồi cùng
    N.staff.forEach((S, i) => {
      const ch = S.ch, B = N.staffState[i], H = STAFF_HOME[i];
      let mode = 'stand', act = null, text = null, look = 0;
      if (B) {
        const path = staffPath(H, B.t, B.s);
        if (st < B.arrive) { const p = pointAt(path, (st - B.start) * WAITER_SPEED); ch.root.position.set(p.x, 0, p.z); ch.root.rotation.y = lerpAngle(ch.root.rotation.y, p.ry, Math.min(1, dt * 10)); mode = 'walk'; }
        else {
          const sp = seatPos(B.t, B.s); ch.root.position.set(sp.x, 0, sp.z); ch.root.rotation.y = sp.ry; mode = 'sit';
          const by = N.findPlayer?.(B.by);
          let side = 0;
          if (by) { const d = Math.atan2(by.x - sp.x, by.z - sp.z); look = Math.max(-1, Math.min(1, lerpAngle(0, d - sp.ry, 1))); side = Math.sign(look); }
          const e = st - B.arrive, cyc = e % 14;
          if (dzoActive?.(B.t)) act = 'raise';
          else if (e < 3) { text = 'Chào anh chị, em ngồi chung nha! 😊'; act = 'wave'; }
          else if (cyc < 2.2) { act = 'toast'; text = STAFF_LINES[Math.floor(e / 14 + i) % STAFF_LINES.length]; if (cyc < dt * 1.5 && listener) sfx.clink(near(sp.x, sp.z, 10) * 0.6); }
          else if (cyc < 3.6) { act = 'drink'; return finish((cyc - 2.2) / 1.4); }
          else if (cyc > 9 && cyc < 11) act = 'talk';
          const cup = N.toast && N.toast.t === B.t && N.toast.s === B.s ? N.toast : null;
          if (cup) { ch.root.rotation.y = sp.ry + cupTurn(cup, sp, sp.ry); act = cupAct(cup.e); text = null; look = 0; if (act === 'drink') return finish(cupK(cup.e)); }
        }
      } else if (S.ret && st - S.ret.start < pathLen(S.ret.path) / WAITER_SPEED) {
        const p = pointAt(S.ret.path, (st - S.ret.start) * WAITER_SPEED); ch.root.position.set(p.x, 0, p.z); ch.root.rotation.y = lerpAngle(ch.root.rotation.y, p.ry, Math.min(1, dt * 10)); mode = 'walk';
      } else { S.ret = null; ch.root.position.set(H.x, 0, H.z); ch.root.rotation.y = lerpAngle(ch.root.rotation.y, Math.PI, Math.min(1, dt * 5)); }
      function finish(kk) { S.walk += 0; setPose(ch, { mode, act, k: kk, t, look }); ch.update(dt); sayTo(ch, null); }
      S.walk += mode === 'walk' ? dt * 9 : 0;
      setPose(ch, { mode, act, ph: S.walk, t, look, side: look > 0 ? 1 : -1 }); ch.update(dt); sayTo(ch, text, { bg: 'rgba(255,226,236,.96)' });
    });

    // xe đẩy
    N.carts.forEach(C => {
      const s = cartState(C.c, st);
      C.g.visible = C.seller.root.visible = s.visible;
      if (!s.visible) return;
      C.g.position.set(s.x, 0, s.z); C.g.rotation.y = s.ry;
      const fx = Math.sin(s.ry), fz = Math.cos(s.ry);
      C.seller.root.position.set(s.x - fx * 1.05, 0, s.z - fz * 1.05);
      let text = null, act = 'push', mode = s.moving ? 'walk' : 'stand';
      if (!s.moving) {
        C.seller.root.rotation.y = lerpAngle(C.seller.root.rotation.y, 0, Math.min(1, dt * 4));
        act = s.stopT < 5 ? 'wave' : 'talk';
        if (s.stopT < 6) text = C.c.calls[s.stop % C.c.calls.length];
        if (C.lastStop !== s.stop) { C.lastStop = s.stop; if (C.c.id === 1) sfx.bell(near(s.x, s.z, 24)); else sfx.call(near(s.x, s.z, 24)); }
      } else { C.seller.root.rotation.y = s.ry; C.lastStop = -2; }
      C.walk += s.moving ? dt * 7 : 0;
      setPose(C.seller, { mode, act, ph: C.walk, t }); C.seller.update(dt); sayTo(C.seller, text, { bg: 'rgba(255,236,170,.96)' });
    });
  };
  N.cartPos = (i, st) => cartState(CARTS[i], st);
  return N;
}
