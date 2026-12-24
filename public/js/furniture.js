import * as THREE from 'three';
import { TABLE_H, STOOL_H, UNIT } from './shared.js';
import { bakeParts, canvasTex, rng } from './util.js';

/* Đồ đạc dựng bằng code: ghế nhựa, bàn, thùng đá, két bia, xe máy, cây.
   Mỗi hàm trả về geometry màu đỉnh (hoặc danh sách khối cho bakeParts), không tạo vật liệu mới ngoài leafMat(). */

/* ---------------- Dụng cụ dựng khối ---------------- */
const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;
const memo = f => { const m = new Map(); return (...a) => { const k = a.join('|'); if (!m.has(k)) m.set(k, f(...a)); return m.get(k); }; };

/* Tam giác rời → geometry có pháp tuyến mượt theo diện tích, giữ cạnh sắc khi góc gập > crease độ.
   Mặt lớn lấn át mặt vát nên vát 1 nấc nhìn vẫn tròn. */
function solid(tris, crease = 45) {
  const n = tris.length / 9, face = new Float32Array(n * 4), at = new Map(), keys = new Float64Array(n * 3), lim = Math.cos(crease * Math.PI / 180);
  for (let t = 0; t < n; t++) {
    const i = t * 9, ux = tris[i + 3] - tris[i], uy = tris[i + 4] - tris[i + 1], uz = tris[i + 5] - tris[i + 2], vx = tris[i + 6] - tris[i], vy = tris[i + 7] - tris[i + 1], vz = tris[i + 8] - tris[i + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    face[t * 4] = x / l; face[t * 4 + 1] = y / l; face[t * 4 + 2] = z / l; face[t * 4 + 3] = l;
    for (let c = 0; c < 3; c++) {
      const k = ((Math.round(tris[i + c * 3] * 1e4) + 65536) * 131072 + Math.round(tris[i + c * 3 + 1] * 1e4) + 65536) * 131072 + Math.round(tris[i + c * 3 + 2] * 1e4) + 65536;   // lưới 0,1 mm, toạ độ trong ±6,5 m
      keys[t * 3 + c] = k; const l2 = at.get(k); l2 ? l2.push(t) : at.set(k, [t]);
    }
  }
  const nor = new Float32Array(n * 9);
  for (let v = 0; v < n * 3; v++) {
    const t = (v / 3 | 0) * 4, a = face[t], b = face[t + 1], c = face[t + 2]; let x = 0, y = 0, z = 0;
    for (const q of at.get(keys[v])) { const j = q * 4; if (a * face[j] + b * face[j + 1] + c * face[j + 2] >= lim || j === t) { x += face[j] * face[j + 3]; y += face[j + 1] * face[j + 3]; z += face[j + 2] * face[j + 3]; } }
    const l = Math.hypot(x, y, z) || 1; nor[v * 3] = x / l; nor[v * 3 + 1] = y / l; nor[v * 3 + 2] = z / l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}
const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;
const tri = (o, a, b, c) => { if (!same(a, b) && !same(b, c) && !same(a, c)) o.push(...a, ...b, ...c); };
const quad = (o, a, b, c, d) => { tri(o, a, b, c); tri(o, a, c, d); };
/* Quay mặt ra ngoài (dựa vào thể tích có dấu tính từ tâm) */
function outward(t) {
  let cx = 0, cy = 0, cz = 0, v = 0; const n = t.length / 3;
  for (let i = 0; i < t.length; i += 3) { cx += t[i] / n; cy += t[i + 1] / n; cz += t[i + 2] / n; }
  for (let i = 0; i < t.length; i += 9) {
    const a = t[i] - cx, b = t[i + 1] - cy, c = t[i + 2] - cz, d = t[i + 3] - cx, e = t[i + 4] - cy, f = t[i + 5] - cz, g = t[i + 6] - cx, h = t[i + 7] - cy, k = t[i + 8] - cz;
    v += a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  }
  if (v < 0) for (let i = 0; i < t.length; i += 9) for (let k = 0; k < 3; k++) { const s = t[i + 3 + k]; t[i + 3 + k] = t[i + 6 + k]; t[i + 6 + k] = s; }
  return t;
}
/* Nối các vòng điểm (cùng số điểm) thành vỏ; caps: 1 = bịt đầu, 2 = bịt cuối, 3 = cả hai */
function loftTris(rings, caps = 3) {
  const o = [], N = rings[0].length;
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < N; j++) { const k = (j + 1) % N; quad(o, rings[i - 1][j], rings[i - 1][k], rings[i][k], rings[i][j]); }
  const fan = (r, f) => { for (let j = 1; j < N - 1; j++) f ? tri(o, r[0], r[j + 1], r[j]) : tri(o, r[0], r[j], r[j + 1]); };
  if (caps & 1) fan(rings[0], true); if (caps & 2) fan(rings.at(-1), false);
  return outward(o);
}
const loft = (rings, caps, crease) => solid(loftTris(rings, caps), crease);
/* Ống theo đường gấp khúc; r = số hoặc mảng bán kính; flat = bẹt theo phương thứ hai */
function tubeTris(path, r, seg = 6, caps = 0, flat = 1, up = [0, 1, 0]) {
  const P = path.map(p => new THREE.Vector3(...p)), rings = [], d = new THREE.Vector3(), a = new THREE.Vector3(...up), b = new THREE.Vector3();
  P.forEach((p, i) => {
    d.set(0, 0, 0); if (i) d.add(p.clone().sub(P[i - 1]).normalize()); if (i < P.length - 1) d.add(P[i + 1].clone().sub(p).normalize()); d.normalize();
    if (Math.abs(a.dot(d)) > 0.95) a.set(Math.abs(d.x) < 0.8 ? 1 : 0, 0, Math.abs(d.x) < 0.8 ? 0 : 1);
    a.addScaledVector(d, -a.dot(d)).normalize(); b.crossVectors(d, a);
    const R = Array.isArray(r) ? r[i] : r, ring = [];
    for (let k = 0; k < seg; k++) { const t = (k + 0.5) / seg * TAU, c = Math.cos(t) * R, s = Math.sin(t) * R * flat; ring.push([p.x + a.x * c + b.x * s, p.y + a.y * c + b.y * s, p.z + a.z * c + b.z * s]); }
    rings.push(ring);
  });
  return loftTris(rings, caps);
}
const tube = (path, r, seg, caps, flat, up, crease = 62) => solid(tubeTris(path, r, seg, caps, flat, up), crease);
/* Tròn xoay quanh trục y. Biên dạng [bán kính, y] đi từ dưới lên = mặt hướng ra ngoài */
function revolve(prof, seg = 12, crease = 45) {
  const o = [];
  for (let i = 1; i < prof.length; i++) for (let k = 0; k < seg; k++) {
    const a = k / seg * TAU, b = (k + 1) / seg * TAU, [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
    quad(o, [Math.cos(a) * r0, y0, Math.sin(a) * r0], [Math.cos(a) * r1, y1, Math.sin(a) * r1], [Math.cos(b) * r1, y1, Math.sin(b) * r1], [Math.cos(b) * r0, y0, Math.sin(b) * r0]);
  }
  return solid(o, crease);
}
/* Hình chữ nhật bo góc trên mặt phẳng ngang, k điểm mỗi góc */
function rrect(w, d, r, k, y) {
  const o = [];
  for (let c = 0; c < 4; c++) for (let i = 0; i < k; i++) {
    const a = (c + (k > 1 ? i / (k - 1) : 0.5)) * Math.PI / 2, sx = c === 0 || c === 3 ? 1 : -1, sz = c < 2 ? 1 : -1, q = k > 1 ? r : 0;
    o.push([sx * (w / 2 - r) + (k > 1 ? Math.cos(a) * q : sx * r), y, sz * (d / 2 - r) + (k > 1 ? Math.sin(a) * q : sz * r)]);
  }
  return o;
}
/* Khối chữ nhật bo góc theo biên dạng [thụt vào, y] */
const slab = memo((w, d, r, k, caps, prof) => loft(JSON.parse(`[${prof}]`).map(([q, y]) => rrect(w - q * 2, d - q * 2, Math.max(r - q, 0.0015), k, y)), caps, 50));
const plate = memo((w, d, y) => solid([w, y, d, w, y, -d, -w, y, -d, w, y, d, -w, y, -d, -w, y, d].map((v, i) => i % 3 === 1 ? v : v / 2)));
const S = (w, d, r, k, caps, prof) => slab(w, d, r, k, caps, JSON.stringify(prof).slice(1, -1));
const box = memo((w, h, d, b = 0) => b ? S(w, d, b, 2, 3, [[b, -h / 2], [0, -h / 2 + b], [0, h / 2 - b], [b, h / 2]]) : new THREE.BoxGeometry(w, h, d));
/* Vòng siêu elip trong mặt phẳng xy tại z (thân xe, yên) */
const sec = (z, y, hw, hh, n = 10, p = 2.6) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * TAU, c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.abs(c) ** p + Math.abs(s) ** p, -1 / p); return [c * k * hw, y + s * k * hh, z]; });
/* Nhân màu đỉnh với hệ số che khuất f(x,y,z,nx,ny,nz) */
function shade(g, f) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
  return g;
}
const joinTris = list => { const o = []; for (const l of list) for (const v of l) o.push(v); return o; };

/* ---------------- Ghế nhựa ---------------- */
export function stoolGeo() {
  const H = STOOL_H, N = 20, P = 3.4;
  const pt = (deg, r, y) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), k = r * Math.pow(Math.abs(c) ** P + Math.abs(s) ** P, -1 / P); return [c * k, y, s * k]; };
  const ring = (r, y) => Array.from({ length: N }, (_, i) => pt((i + 0.5) * 360 / N, r, y));
  const w = '#ffffff', p = [[loft([ring(0.149, H - 0.052), ring(0.153, H - 0.013), ring(0.133, H), ring(0.114, H - 0.011)], 3, 55), w]];
  // lỗ thoáng trên mặt ghế: 1 lỗ giữa + 4 khe
  const holes = [], y = H - 0.0095, fan = pts => { for (let j = 1; j < pts.length - 1; j++) tri(holes, pts[0], pts[j + 1], pts[j]); };
  fan(Array.from({ length: 6 }, (_, i) => [Math.cos(i * TAU / 6) * 0.017, y, Math.sin(i * TAU / 6) * 0.017]));
  for (let i = 0; i < 4; i++) { const c = Math.cos(i * TAU / 4), s = Math.sin(i * TAU / 4); fan([[0.046, 0.026], [0.06, 0.026], [0.06, -0.026], [0.046, -0.026]].map(([u, v]) => [u * c - v * s, y, u * s + v * c]).reverse()); }
  p.push([solid(holes), '#4a4a4a']);
  // chân: tấm cong ôm góc, loe ở vai, thuôn xuống dưới
  const legs = [], prof = [[H - 0.048, 0.1475, 39], [H - 0.11, 0.151, 19], [0.15, 0.158, 14.5], [0, 0.171, 10.5]];
  for (let q = 0; q < 4; q++) {
    const m = 45 + q * 90;
    legs.push(loftTris(prof.map(([yy, r, d]) => [pt(m - d, r, yy), pt(m, r, yy), pt(m + d, r, yy), pt(m + d * 0.72, r - 0.02, yy), pt(m - d * 0.72, r - 0.02, yy)]), 1 | 2));
    // vòng giằng nối hai chân kề nhau
    const a = pt(m + 12, 0.1575, 0), b = pt(m + 78, 0.1575, 0), k = 0.9;
    legs.push(loftTris([a, b].map(([x, , z]) => [[x, 0.138, z], [x, 0.166, z], [x * k, 0.166, z * k], [x * k, 0.138, z * k]]), 0));
  }
  p.push([solid(joinTris(legs), 58), w]);
  return shade(bakeParts(p), (x, yy, z, nx, ny, nz) => ny < -0.5 && yy > 0.2 ? 0.3 : (yy < H - 0.05 ? lerp(0.8, 1, yy / H) : 1) * (yy < H - 0.05 && nx * x + nz * z < -0.02 ? 0.55 : 1));
}

/* ---------------- Két bia ---------------- */
export function crateGeo() {
  const w = '#ffffff', dark = '#1a1a1a', A = 0.42, D = 0.3, H = 0.28, p = [];
  // ruột tối + nan ngang + nẹp miệng
  p.push([S(A - 0.011, D - 0.011, 0.004, 1, 2, [[0, 0.004], [0, 0.215]]), dark]);
  const slats = [];
  for (const [y0, y1] of [[0, 0.052], [0.084, 0.126], [0.158, 0.2]]) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const half = (dx ? D : A) / 2 - 0.032, off = (dx ? A : D) / 2 - 0.001;
    const at = (u, y, o) => dx ? [dx * o, y, -dx * u] : [dz * u, y, dz * o];
    quad(slats, at(-half, y0, off), at(half, y0, off), at(half, y1, off), at(-half, y1, off));
    if (y1 < 0.1) quad(slats, at(-half, y1, off), at(half, y1, off), at(half, y1 + 0.003, off - 0.004), at(-half, y1 + 0.003, off - 0.004));
  }
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {   // trụ góc
    const X = sx * A / 2, Z = sz * D / 2, i = 0.034, c = 0.01, poly = [[X - sx * i, Z], [X - sx * c, Z], [X, Z - sz * c], [X, Z - sz * i]];
    if (sx * sz > 0) poly.reverse();
    for (let k = 0; k < 3; k++) quad(slats, [poly[k + 1][0], 0, poly[k + 1][1]], [poly[k][0], 0, poly[k][1]], [poly[k][0], 0.2, poly[k][1]], [poly[k + 1][0], 0.2, poly[k + 1][1]]);
  }
  p.push([solid(slats, 50), w]);
  p.push([S(A, D, 0.012, 2, 0, [[0, 0.198], [0, H - 0.005], [0.014, H], [0.018, 0.212]]), w]);
  // tay xách bốn mặt
  const grip = [];
  for (const [dx, dz, u] of [[1, 0, 0.045], [-1, 0, 0.045], [0, 1, 0.055], [0, -1, 0.055]]) {
    const at = (a, y) => dx ? [dx * (A / 2 + 0.0015), y, -dx * a] : [dz * a, y, dz * (D / 2 + 0.0015)];
    quad(grip, at(-u, 0.22), at(u, 0.22), at(u, 0.25), at(-u, 0.25));
  }
  p.push([solid(grip), '#0c0c0c']);
  // cổ chai + nắp
  const neck = tube([[0, 0.205, 0], [0, 0.318, 0]], [0.027, 0.0135], 4, 0), cap = revolve([[0.0185, 0.314], [0.0165, 0.333], [0, 0.335]], 5, 40);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = -0.15 + i * 0.1, z = -0.09 + j * 0.09; p.push([neck, '#7a7468', x, 0, z, 0, i + j], [cap, '#ffffff', x, 0, z, 0, i * 2 + j]); }
  return bakeParts(p);
}

/* ---------------- Bàn ---------------- */
/* Mặt bàn: gờ nhô 5mm quanh mép, mặt trong lõm; tổng cao = TABLE_H */
const topRim = (w, d, drop) => S(w, d, 0.022, 2, 1, [[0, -drop], [0, -0.004], [0.013, 0.005], [0.03, 0]]);
const topPanel = (w, d) => plate(w - 0.056, d - 0.056, 0);
const bar = memo((x0, y0, z0, x1, y1, z1, r0, r1, seg, flat = 1) => tube([[x0, y0, z0], [x1, y1, z1]], [r0, r1], seg, 0, flat, undefined, seg < 6 ? 30 : 65));
const deco = {
  box: () => S(0.12, 0.07, 0.006, 1, 2, [[0, 0], [0, 0.066], [0.004, 0.07]]),
  tissue: memo(() => { const o = []; for (const [a, b] of [[0.026, 0.008], [-0.01, 0.017]]) { const q = [[-a, 0.068, -b], [a, 0.068, b], [a * 0.9 + 0.006, 0.098, b * 0.3], [-a * 0.5, 0.108, -b * 0.4]]; quad(o, ...q); quad(o, ...q.reverse()); } return solid(o, 20); }),
  jar: memo(() => revolve([[0.027, 0], [0.032, 0.14], [0, 0.125]], 6, 40)),
  sticks: memo(() => solid(joinTris([[-0.012, 0.004, 0.232], [0.01, 0.01, 0.222], [0.014, -0.008, 0.236], [-0.004, -0.014, 0.226]].map(([x, z, h]) => tubeTris([[x * 0.5, 0.1, z * 0.5], [x * 1.7, h, z * 1.7]], [0.003, 0.0045], 3, 0))), 30)),
  chili: memo(() => revolve([[0.021, 0], [0.023, 0.085], [0.011, 0.118]], 6, 40)),
  chiliTop: memo(() => revolve([[0.013, 0.115], [0.0035, 0.158]], 6, 40)),
  soy: memo(() => revolve([[0.021, 0], [0.021, 0.075], [0.009, 0.122]], 6, 50)),
  soyTop: memo(() => revolve([[0.0125, 0.119], [0.0115, 0.139], [0, 0.14]], 5, 40)),
  tea: memo(() => revolve([[0.05, 0], [0.0565, 0.125]], 9, 40)),
  jug: memo(() => revolve([[0.0565, 0.125], [0.0635, 0.2], [0.056, 0.2], [0, 0.13]], 9, 40)),
  jugHandle: memo(() => tube([[0.056, 0.172, 0], [0.1, 0.165, 0], [0.098, 0.085, 0], [0.052, 0.06, 0]], 0.0085, 4, 0, 1.3))
};
/* Thùng đá xốp: thân thuôn, sọc xanh, nắp có gờ, quai hai bên, vòi xả */
function iceBox(x, z, ry) {
  const W = 0.5, D = 0.36, body = (prof, k = 0) => S(W, D, 0.03, 2, k, prof), c = Math.cos(ry), s = Math.sin(ry), at = (px, pz) => [x + px * c + pz * s, 0, z - px * s + pz * c, 0, ry];
  return [
    [body([[0.024, 0], [0.016, 0.15]], 1), '#eef1f4', ...at(0, 0)], [body([[0.012, 0.15], [0.007, 0.235]]), '#2f86d0', ...at(0, 0)], [body([[0.011, 0.235], [0.004, 0.348]]), '#eef1f4', ...at(0, 0)],
    [S(0.53, 0.39, 0.034, 2, 1, [[0.002, 0.345], [0, 0.378], [0.014, 0.396], [0.05, 0.392]]), '#ffffff', ...at(0, 0)],
    [plate(0.436, 0.296, 0.392), '#e2e8ee', ...at(0, 0)],
    ...[-1, 1].map(q => [box(0.026, 0.026, 0.15), '#2f86d0', x + q * 0.25 * c, 0.29, z - q * 0.25 * s, 0, ry]),
    [box(0.03, 0.03, 0.03), '#2f86d0', x + 0.17 * c + 0.17 * s, 0.05, z - 0.17 * s + 0.17 * c, 0, ry]
  ];
}
export function tableParts(T) {
  const L = T.L, W = 0.86, top = TABLE_H, plast = [], metal = [], glossy = [];
  if (T.style === 'inox') {
    metal.push([topRim(L + 0.06, W, 0.05), '#d3d9df', 0, top], [topPanel(L + 0.06, W), '#dfe4e9', 0, top], [S(L - 0.05, W - 0.1, 0.004, 1, 0, [[0, -0.1], [0, -0.03]]), '#8e959e', 0, top]);
    const seam = []; for (let i = 1; i < T.u; i++) { const x = -L / 2 + i * UNIT; quad(seam, [x - 0.006, 0.002, 0.4], [x + 0.006, 0.002, 0.4], [x + 0.006, 0.002, -0.4], [x - 0.006, 0.002, -0.4]); }
    if (seam.length) metal.push([solid(seam), '#8a9098', 0, top]);
    const n = 4, zl = W / 2 - 0.075, xe = L / 2 - 0.07, odd = T.u % 2 / 2;
    for (let i = 0; i < n; i++) {   // khung chân: ống thuôn, giằng ngang, chống xéo
      const e = i === 0 || i === n - 1, x0 = lerp(-xe, xe, i / (n - 1)), x = e ? x0 : Math.sign(x0) * (Math.round(Math.abs(x0) / UNIT - odd) + odd) * UNIT;   // khung giữa nằm đúng khe nối, không chắn chân khách
      for (const s of [-1, 1]) metal.push([bar(0, 0, s * (zl + 0.015), 0, top - 0.05, s * zl, 0.014, 0.021, 6), '#b8bec6', x], ...(e ? [[bar(0, 0.36, s * (zl + 0.006), 0, top - 0.09, s * (zl - 0.17), 0.007, 0.007, 3), '#9ea5ae', x]] : []));
      metal.push([bar(0, 0.13, -zl - 0.01, 0, 0.13, zl + 0.01, 0.012, 0.012, 4), '#aab1ba', x]);
    }
    metal.push([bar(-xe, 0.13, 0, xe, 0.13, 0, 0.012, 0.012, 4), '#aab1ba']);
  } else {
    const red = T.style === 'red', c = red ? '#c81e1e' : '#1e5fc0', hi = red ? '#d42a26' : '#2a6ccb', d = red ? '#981414' : '#164a96', w = UNIT - 0.012, lx = UNIT / 2 - 0.085, lz = W / 2 - 0.085, fx = lx + 0.025, fz = lz + 0.025;
    for (let i = 0; i < T.u; i++) {
      const x = -L / 2 + UNIT / 2 + i * UNIT;
      glossy.push([topRim(w, W, 0.034), c, x, top], [topPanel(w, W), hi, x, top], [S(w - 0.07, W - 0.07, 0.004, 1, 0, [[0.012, -0.082], [0, -0.03]]), d, x, top]);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) glossy.push([bar(sx * fx, 0, sz * fz, sx * lx, top - 0.03, sz * lz, 0.021, 0.036, 4), d, x]);
      // giằng chữ X gấp được + thanh khoá chân
      for (const s of [-1, 1]) metal.push([bar(-fx + 0.01, 0.13, -s * (fz - 0.01), fx - 0.01, 0.13, s * (fz - 0.01), 0.011, 0.011, 4, 1.6), '#a9b0b8', x, s * 0.006],
        [bar(s * (lx + 0.008), 0.33, 0, s * (lx - 0.15), top - 0.06, 0, 0.007, 0.007, 3), '#a9b0b8', x, 0, s * lz]);
    }
  }
  // đồ trên bàn: hộp giấy, ống đũa, chai tương ớt/xì dầu, bình trà đá (vị trí như cũ)
  const decoX = T.u === 1 ? [0] : T.u <= 3 ? [-L / 2 + 0.2, L / 2 - 0.2] : [-L / 2 + 0.2, 0, L / 2 - 0.2];
  decoX.forEach((x, i) => {
    plast.push([deco.box(), i % 2 ? '#7fb8d8' : '#e9a8b0', x - 0.04, top, 0, 0, 0.2], [deco.tissue(), '#ffffff', x - 0.04, top, 0, 0, 0.2]);
    plast.push([deco.jar(), '#c99a4e', x + 0.06, top, 0.03], [deco.sticks(), '#e8d8b0', x + 0.06, top, 0.03, 0, i * 1.3]);
    glossy.push([deco.chili(), '#d8301a', x + 0.02, top, -0.06], [deco.chiliTop(), '#2fae66', x + 0.02, top, -0.06]);
    glossy.push([deco.soy(), '#3a1a0a', x + 0.08, top, -0.07], [deco.soyTop(), '#e8c040', x + 0.08, top, -0.07]);
    if (i === 0) glossy.push([deco.tea(), '#b8702c', x - 0.12, top, 0.07], [deco.jug(), '#d6eaf2', x - 0.12, top, 0.07], [deco.jugHandle(), '#d6eaf2', x - 0.12, top, 0.07, 0, -0.5]);
  });
  plast.push(...iceBox(L / 2 + 0.75, -0.55, 0.3));
  return { plast, metal, glossy };
}

/* ---------------- Xe máy (xe số) – đầu xe hướng +z ---------------- */
/* Danh sách [geometry, khoá màu] */
const bikeParts = memo(() => {
  const p = [], add = (g, c) => p.push([g, c]), rotX = g => g.clone().rotateZ(Math.PI / 2);
  const SEG = 16, tyre = rotX(revolve([[0.234, -0.024], [0.266, -0.031], [0.287, 0], [0.266, 0.031], [0.234, 0.024]], SEG, 65)), rim = rotX(revolve([[0.236, 0.023], [0.219, 0.012], [0.219, -0.012], [0.236, -0.023]], SEG, 50));
  const spokes = rotX(solid(joinTris(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU, b = a + (i % 2 ? 0.32 : -0.32), s = i % 4 < 2 ? 1 : -1; return tubeTris([[Math.cos(a) * 0.045, s * 0.028, Math.sin(a) * 0.045], [Math.cos(b) * 0.222, 0, Math.sin(b) * 0.222]], 0.0035, 3); })), 70));
  const drum = rotX(revolve([[0, -0.045], [0.05, -0.045], [0.06, -0.03], [0.06, 0.03], [0.05, 0.045], [0, 0.045]], 8, 40));
  for (const z of [0.58, -0.6]) for (const [g, c] of [[tyre, 'k'], [rim, 's'], [spokes, 's'], [drum, 'g']]) add(g.clone().translate(0, 0.27, z), c);
  // chắn bùn: cung quanh bánh
  const guard = (z, a0, a1, r, hw, n) => loft(Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n), c = Math.cos(a), s = Math.sin(a), w = hw * (i === 0 || i === n ? 0.72 : 1); return [[-w, -0.02], [-w * 0.7, 0.006], [w * 0.7, 0.006], [w, -0.02]].map(([x, h]) => [x, 0.27 + s * (r + h), z + c * (r + h)]); }), 3, 50);
  add(guard(0.58, 0.35, 2.75, 0.312, 0.052, 8), 'c'); add(guard(-0.6, 1.25, 3.0, 0.31, 0.062, 6), 'k');
  // phuộc trước, phuộc sau, gắp
  for (const s of [-1, 1]) {
    add(tube([[s * 0.064, 0.27, 0.58], [s * 0.057, 0.52, 0.523]], 0.02, 6), 'g'); add(tube([[s * 0.057, 0.5, 0.528], [s * 0.044, 0.73, 0.478]], 0.014, 6), 's');
    add(tube([[s * 0.1, 0.29, -0.59], [s * 0.1, 0.44, -0.53]], [0.018, 0.024], 6, 0), 's'); add(tube([[s * 0.1, 0.43, -0.534], [s * 0.1, 0.62, -0.46]], 0.026, 6), 'k');
    add(tube([[s * 0.085, 0.27, -0.6], [s * 0.07, 0.31, -0.12]], [0.018, 0.024], 4, 1), 'g');
  }
  // yếm: tấm cong hai cánh ôm về sau
  const rows = [[0.25, 0.225, 0.11, 0.03], [0.34, 0.245, 0.165, 0.075], [0.48, 0.31, 0.198, 0.12], [0.62, 0.385, 0.2, 0.125], [0.75, 0.44, 0.165, 0.095], [0.85, 0.468, 0.105, 0.045]], us = [-1, -0.72, -0.38, 0, 0.38, 0.72, 1];
  add(loft(rows.map(([y, z, hw, wing]) => [...us.map(u => [u * hw, y, z - wing * u * u]), ...[0.94, 0.4, -0.4, -0.94].map(u => [u * hw, y, z - 0.022 - wing * u * u])]), 3, 50), 'c');
  const liner = []; for (let i = 1; i < rows.length - 1; i++) for (let j = 0; j < 4; j++) { const u = [-0.86, -0.4, 0, 0.4, 0.86], q = (r, v) => [v * r[2], r[0], r[1] - 0.027 - r[3] * v * v]; quad(liner, q(rows[i], u[j]), q(rows[i + 1], u[j]), q(rows[i + 1], u[j + 1]), q(rows[i], u[j + 1])); }
  add(solid(liner, 60), 'k');
  // sống giữa thấp (bước qua được)
  add(loft([[0.78, 0.4, 0.045, 0.04], [0.55, 0.29, 0.055, 0.05], [0.44, 0.15, 0.06, 0.055], [0.45, 0, 0.065, 0.06], [0.53, -0.12, 0.07, 0.07]].map(([y, z, w, h], i, a) => { const n = a[Math.min(i + 1, a.length - 1)], m = a[Math.max(i - 1, 0)], l = Math.hypot(n[0] - m[0], n[1] - m[1]), ty = (n[0] - m[0]) / l, tz = (n[1] - m[1]) / l; return Array.from({ length: 8 }, (_, k) => { const t = (k + 0.5) / 8 * TAU, u = Math.cos(t) * w, v = Math.sin(t) * h; return [u, y - tz * v, z + ty * v]; }); }), 0, 60), 'd');
  // thân sau + sọc trang trí + yên
  const tail = [[0.07, 0.535, 0.055, 0.07], [-0.05, 0.56, 0.1, 0.115], [-0.25, 0.595, 0.128, 0.115], [-0.48, 0.65, 0.12, 0.085], [-0.68, 0.7, 0.09, 0.055], [-0.8, 0.715, 0.055, 0.034]];
  add(loft(tail.map(a => sec(...a)), 3, 55), 'c');
  const stripe = [], st = (i, k, s) => { const [z, y, w, h] = tail[i]; return [s * (w * (k > 0 ? 0.985 : 1.012) + 0.0025), y + h * (k > 0 ? 0.36 : [0, 0.3, -0.12, -0.05, 0.22][i]), z]; };
  for (const s of [-1, 1]) for (let i = 1; i < 4; i++) { const q = [st(i, 0, s), st(i, 1, s), st(i + 1, 1, s), st(i + 1, 0, s)]; quad(stripe, ...(s > 0 ? q.reverse() : q)); }
  add(solid(stripe, 60), 'w');
  add(loft([[0.1, 0.655, 0.045, 0.022], [0.02, 0.692, 0.085, 0.035], [-0.14, 0.712, 0.118, 0.045], [-0.3, 0.718, 0.128, 0.045], [-0.37, 0.742, 0.124, 0.045], [-0.56, 0.758, 0.105, 0.038], [-0.67, 0.758, 0.06, 0.022]].map(a => sec(...a, 8, 3)), 3, 60), 'k');
  // cụm đầu đèn + mặt nạ
  add(loft([[0.37, 0.985, 0.075, 0.032], [0.45, 0.985, 0.15, 0.058], [0.55, 0.968, 0.132, 0.066], [0.625, 0.95, 0.098, 0.056]].map(a => sec(...a)), 1, 55), 'c');
  add(loft([[0.624, 0.95, 0.098, 0.056], [0.632, 0.95, 0.09, 0.05]].map(a => sec(...a)), 0, 30), 's');
  add(loft([[0.63, 0.95, 0.09, 0.05], [0.648, 0.949, 0.062, 0.034]].map(a => sec(...a)), 2, 60), '#fff7d0');
  add(loft([[0.92, 0.535, 0.075, 0.05], [0.78, 0.525, 0.082, 0.04], [0.63, 0.475, 0.04, 0.03]].map(([y, z, w, d]) => sec(0, 0, w, d, 8).map(([a, b]) => [a, y, z + b])), 0, 60), 'c');
  for (const s of [-1, 1]) add(box(0.05, 0.034, 0.02).clone().rotateY(s * 0.5).translate(s * 0.082, 0.8, 0.552), '#ff9a2a');
  // tay lái, tay nắm, thắng, kiếng
  add(tube([[-0.22, 1.03, 0.43], [-0.1, 1.0, 0.45], [0.1, 1.0, 0.45], [0.22, 1.03, 0.43]], 0.012, 5), 's');
  for (const s of [-1, 1]) {
    add(tube([[s * 0.2, 1.026, 0.434], [s * 0.315, 1.045, 0.395]], 0.019, 7, s > 0 ? 2 : 2), 'k'); add(tube([[s * 0.17, 1.02, 0.47], [s * 0.3, 1.03, 0.445]], 0.006, 3), 's');
    add(tube([[s * 0.18, 1.03, 0.45], [s * 0.225, 1.1, 0.455], [s * 0.27, 1.15, 0.44]], 0.006, 4), 'k');
    const M = (z, k) => Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) / 8 * TAU; return [s * 0.283 + Math.cos(a) * 0.047 * k, 1.172 + Math.sin(a) * 0.032 * k, z]; });
    add(loft([M(0.424, 1), M(0.444, 0.72)], 3, 70), 'k'); const f = [], m = M(0.4235, 0.86); for (let j = 1; j < 7; j++) tri(f, m[0], m[j + 1], m[j]); add(solid(f), '#a9bccb');
  }
  // máy, pô, ốp sên, gác chân
  add(rotX(revolve([[0, -0.088], [0.078, -0.088], [0.098, -0.068], [0.098, 0.068], [0.078, 0.088], [0, 0.088]], 10, 40)).translate(0, 0.33, -0.08), 'g');
  add(box(0.115, 0.1, 0.17).clone().rotateX(-0.08).translate(0, 0.335, 0.07), '#3c4046');
  for (let i = 0; i < 3; i++) add(box(0.135, 0.118, 0.012).clone().rotateX(-0.08).translate(0, 0.335, 0.03 + i * 0.04), 'g');
  add(tube([[-0.03, 0.3, 0.15], [-0.075, 0.215, 0.1], [-0.115, 0.205, -0.1], [-0.125, 0.235, -0.32]], 0.015, 6), 's');
  add(tube([[-0.125, 0.232, -0.3], [-0.128, 0.25, -0.37], [-0.134, 0.31, -0.68], [-0.136, 0.342, -0.83], [-0.136, 0.35, -0.86]], [0.018, 0.041, 0.045, 0.037, 0.02], 9, 2), 's');
  add(tube([[-0.17, 0.27, -0.42], [-0.176, 0.318, -0.66]], [0.012, 0.012], 4, 3, 2.2), 'k');
  add(loft([[0.02, 0.33, 0.05], [-0.3, 0.31, 0.048], [-0.64, 0.275, 0.05]].map(([z, y, h]) => [[0.086, y - h, z], [0.106, y - h * 0.6, z], [0.106, y + h * 0.6, z], [0.086, y + h, z]]), 3, 40), 'k');
  add(tube([[-0.185, 0.27, 0.06], [0.185, 0.27, 0.06]], 0.011, 4), 'g');
  for (const s of [-1, 1]) add(box(0.085, 0.026, 0.045).clone().translate(s * 0.155, 0.283, 0.06), 'k');
  // tay dắt sau, đèn hậu, xi-nhan, biển số trắng
  add(tube([[0.098, 0.72, -0.5], [0.106, 0.765, -0.67], [0.06, 0.78, -0.81], [-0.06, 0.78, -0.81], [-0.106, 0.765, -0.67], [-0.098, 0.72, -0.5]], 0.0105, 5), 's');
  add(box(0.105, 0.046, 0.034).clone().rotateX(0.15).translate(0, 0.712, -0.805), '#d01010');
  for (const s of [-1, 1]) add(box(0.05, 0.03, 0.026).clone().translate(s * 0.088, 0.672, -0.79), '#ff9a2a');
  add(box(0.16, 0.115, 0.008).clone().rotateX(0.3).translate(0, 0.565, -0.862), 'k'); add(box(0.148, 0.103, 0.008).clone().rotateX(0.3).translate(0, 0.5645, -0.866), '#e8e8e4');
  return p;
});
/* Người lái: khoá màu a = áo, q = quần, h = nón, m = khẩu trang, i = da */
const riderParts = memo(() => {
  const p = [], add = (g, c) => p.push([g, c]), ell = (x, y, z, a, b, c, w = 9, h = 6, ...arc) => new THREE.SphereGeometry(1, w, h, ...arc).scale(a, b, c).translate(x, y, z);
  const ringY = (y, z, w, d, n = 10) => sec(0, 0, w, d, n, 2.3).map(([a, b]) => [a, y, z + b]);
  add(loft([[0.765, -0.17, 0.135, 0.12], [0.86, -0.185, 0.15, 0.125]].map(a => ringY(...a)), 1, 60), 'q');
  add(loft([[0.845, -0.187, 0.157, 0.13], [0.98, -0.175, 0.148, 0.112], [1.14, -0.14, 0.165, 0.112], [1.28, -0.105, 0.182, 0.102], [1.36, -0.088, 0.15, 0.08], [1.405, -0.078, 0.07, 0.058]].map(a => ringY(...a)), 3, 70), 'a');
  add(tube([[0, 1.39, -0.078], [0, 1.47, -0.058]], 0.046, 7), 'i');
  const h0 = p.length;
  add(ell(0, 1.535, -0.04, 0.086, 0.112, 0.1), 'i');
  add(ell(0, 1.497, -0.032, 0.09, 0.066, 0.108, 8, 4, 0, Math.PI, 1.1, 1.75), 'm');
  add(box(0.13, 0.034, 0.03).clone().translate(0, 1.547, 0.047), '#1c1c20');
  // nón bảo hiểm nửa đầu + lưỡi trai
  const T = g => g.rotateX(-0.12).translate(0, 1.565, -0.052);
  add(T(revolve([[0.118, -0.045], [0.13, -0.035], [0.129, 0.03], [0.108, 0.083], [0.062, 0.117], [0, 0.128]], 11, 60).clone().scale(1, 1, 1.1)), 'h');
  add(T(revolve([[0.131, -0.036], [0.134, -0.02], [0.13, -0.004]], 11, 60).clone().scale(1, 1, 1.1)), '#16161a');
  const brim = (y, k) => [[-0.105, 0.085], [-0.06, 0.128], [0, 0.142], [0.06, 0.128], [0.105, 0.085]].map(([x, z]) => [x * k, y - (k > 1 ? 0.012 : 0), z * (k > 1 ? 1.36 : 0.94)]);
  add(T(loft([brim(-0.008, 0.98), brim(-0.008, 1.02), brim(-0.016, 1.02), brim(-0.018, 0.98)].reduce((o, r, i) => { r.forEach((v, j) => (o[j] ||= [])[i] = v); return o; }, []), 3, 50)), 'h');
  for (let i = h0; i < p.length; i++) p[i][0] = p[i][0].clone().translate(0, -1.43, 0.055).scale(1.75, 1.7, 1.7).translate(0, 1.405, -0.055);   // đầu to cho hợp dáng chibi cả quán
  for (const s of [-1, 1]) {
    add(tube([[s * 0.075, 0.83, -0.2], [s * 0.115, 0.82, -0.02], [s * 0.15, 0.775, 0.14], [s * 0.152, 0.7, 0.175], [s * 0.145, 0.54, 0.13], [s * 0.14, 0.385, 0.085]], [0.088, 0.082, 0.07, 0.065, 0.056, 0.046], 7, 0), 'q');
    add(tube([[s * 0.14, 0.4, 0.088], [s * 0.14, 0.33, 0.08]], 0.034, 6), 'i');
    add(loft([[0.02, 0.032, 0.036], [0.08, 0.042, 0.05], [0.16, 0.046, 0.036], [0.225, 0.034, 0.022]].map(([z, w, h]) => sec(z, 0.298 + h, w, h, 8, 3)), 3, 60), '#2a2422');
    add(tube([[s * 0.09, 1.352, -0.09], [s * 0.172, 1.318, -0.083], [s * 0.212, 1.25, -0.055], [s * 0.24, 1.16, 0.0], [s * 0.262, 1.09, 0.1], [s * 0.268, 1.068, 0.24], [s * 0.266, 1.058, 0.345]], [0.034, 0.062, 0.058, 0.05, 0.047, 0.04, 0.033], 7, 0), 'a');
    add(ell(s * 0.262, 1.05, 0.392, 0.034, 0.03, 0.05, 6, 4), 'i');
  }
  return p;
});
/* Khối xe gộp sẵn một lần (kèm hệ số che khuất); mỗi xe chỉ tô màu lại, dùng chung bộ đệm vị trí + pháp tuyến */
const bikeBase = memo(rider => {
  const parts = [...bikeParts(), ...(rider ? riderParts() : [-1, 1].map(s => [tube([[s * 0.07, 0.27, -0.14], [s * 0.115, 0, -0.2]], 0.011, 4), 'k']))];
  const g = shade(bakeParts(parts.map(([q]) => [q, '#ffffff'])), (x, y, z, nx, ny) => (Math.abs(x) < 0.09 && y > 0.3 && y < 0.62 && z < 0.1 ? 0.72 : 1) * (ny < -0.6 ? 0.7 : 1));
  return { g, runs: parts.map(([q, k]) => [q.index ? q.index.count : q.attributes.position.count, k]) };
});
const riderRng = rng(77);
export function bikeGeo(col, rider, rr = riderRng) {
  const c = new THREE.Color(col), pal = { c, d: c.clone().multiplyScalar(0.45), k: '#17171a', s: '#b4bac2', g: '#6b7077', w: c.getHSL({}).l > 0.7 ? '#c4161c' : '#e6e6e2' };
  if (rider) {
    pal.a = ['#2f6fe8', '#e8e8e8', '#e8432f', '#2fae66', '#444', '#f2c230'][Math.floor(rr() * 6)]; pal.h = ['#ffcc00', '#e8432f', '#ffffff', '#1d1d1d', '#2f6fe8'][Math.floor(rr() * 5)];
    Object.assign(pal, { q: '#2b3040', i: '#d9a27c', m: '#bcd6e4' });
  }
  const { g, runs } = bikeBase(!!rider), k = g.attributes.color.array, a = new Float32Array(k.length), t = new THREE.Color(), out = new THREE.BufferGeometry(); let i = 0;
  for (const [n, key] of runs) { t.set(pal[key] ?? key); for (const e = i + n * 3; i < e; i += 3) { a[i] = t.r * k[i]; a[i + 1] = t.g * k[i]; a[i + 2] = t.b * k[i]; } }
  out.setAttribute('position', g.attributes.position); out.setAttribute('normal', g.attributes.normal); out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

/* ---------------- Cây đường phố ---------------- */
let _leaf;
/* Vật liệu lá duy nhất: thẻ lá cắt theo alpha (không trong suốt nên không phải sắp xếp) */
export function leafMat() {
  if (_leaf) return _leaf;
  const r = rng(41), map = canvasTex(256, 256, g => {
    g.fillStyle = 'rgba(70,104,48,.03)'; g.fillRect(0, 0, 256, 256);   // nền gần trong suốt cùng tông lá → mép lá không bị viền đen
    g.lineCap = 'round'; g.strokeStyle = '#4b3a26';
    const tips = [];
    for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + r() * 0.4, l = 62 + r() * 34, x = 128 + Math.cos(a) * l, y = 128 + Math.sin(a) * l; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 128); g.quadraticCurveTo(128 + Math.cos(a + 0.4) * l * 0.5, 128 + Math.sin(a + 0.4) * l * 0.5, x, y); g.stroke(); for (let k = 0.04; k <= 1.01; k += 0.137) tips.push([128 + (x - 128) * k, 128 + (y - 128) * k, a]); }
    tips.sort(() => r() - 0.5);
    for (const [x, y, a] of tips) for (const s of [-1, 1]) {
      const L = 22 + r() * 13, w = 6 + r() * 4, b = a + s * (0.55 + r() * 0.7), li = 25 + r() * 22;
      g.save(); g.translate(x, y); g.rotate(b);
      g.fillStyle = `hsl(${84 + r() * 32},${36 + r() * 18}%,${li}%)`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.4, -w * 1.35, L, 0); g.quadraticCurveTo(L * 0.4, w * 1.35, 0, 0); g.fill();
      g.fillStyle = 'rgba(255,255,210,.16)'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.4, -w * 1.35, L, 0); g.fill();
      g.strokeStyle = 'rgba(210,225,150,.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(2, 0); g.lineTo(L * 0.9, 0); g.stroke();
      g.restore();
    }
  });
  return _leaf = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, roughness: 0.75, metalness: 0 });
}
/* Trả về { wood, leaves }: wood dùng VC, leaves dùng leafMat(). Gốc cây ở (0,0,0); phóng to bằng mesh.scale.
   seed cho dáng khác nhau, nên dùng lại vài seed để tiết kiệm. */
export const treeParts = memo((seed = 1) => {
  const r = rng(seed * 977 + 13), j = k => (r() - 0.5) * k, bark = '#75604c', w = [];
  // bồn cây: bó vỉa vuông + đất
  w.push([S(1, 1, 0.02, 2, 0, [[0, 0], [0, 0.13], [0.012, 0.145], [0.085, 0.145], [0.09, 0.08]]), '#8f8778'], [S(0.84, 0.84, 0.002, 1, 2, [[0, 0.09], [0, 0.1]]), '#3d2f22']);
  // thân cong thuôn, phần gốc quét vôi trắng như cây đường phố
  const lx = j(0.5), lz = j(0.4), at = y => { const k = y / 3.5; return [lx * k * k + Math.sin(k * 3 + seed) * 0.07 * k, y, lz * k * k + Math.cos(k * 2.6 + seed) * 0.07 * k]; }, rad = y => 0.15 * (1 - y * 0.14) + 0.085 * Math.exp(-y * 5);
  const seg = (ys, col, s = 8) => w.push([tube(ys.map(at), ys.map(y => rad(Math.max(0, y - 0.08))), s, 0), col]);
  seg([0.06, 0.22, 0.55, 1.05], '#cfcabd'); seg([1.05, 1.7, 2.4, 3.0, 3.5], bark);
  // cành chính toả ra
  const C = [at(3.5)[0], 4.75, at(3.5)[2]], nb = 5 + (seed % 2);
  for (let i = 0; i < nb; i++) {
    const a = i / nb * TAU + j(0.7), y0 = 2.55 + (i % 3) * 0.4, b = at(y0), l = 1.15 + r() * 0.35, h = 1.35 + r() * 0.5, r0 = rad(y0) * 0.62;
    w.push([tube([b, [b[0] + Math.cos(a) * l * 0.35, y0 + h * 0.42, b[2] + Math.sin(a) * l * 0.35], [b[0] + Math.cos(a) * l * 0.72, y0 + h * 0.75, b[2] + Math.sin(a) * l * 0.72], [b[0] + Math.cos(a) * l, y0 + h * 1.2, b[2] + Math.sin(a) * l]], [r0, r0 * 0.75, r0 * 0.5, r0 * 0.2], 5, 0), bark]);
  }
  // tán gồm nhiều chùm: 1 chùm ngọn + các chùm quanh đầu cành, mỗi chùm có lõi tối để lấp khe hở giữa các thẻ lá
  const blobs = [[C[0] + j(0.3), C[1] + 0.62, C[2] + j(0.3), 0.92]];
  for (let i = 0; i < nb; i++) { const a = i / nb * TAU + j(0.5), d = 0.95 + r() * 0.3; blobs.push([C[0] + Math.cos(a) * d, C[1] - 0.12 + (i % 2 ? 0.28 : -0.22) + j(0.25), C[2] + Math.sin(a) * d, 0.72 + r() * 0.18]); }
  const core = new THREE.IcosahedronGeometry(1, 0), wood = bakeParts([...w, ...blobs.map(([x, y, z, q]) => [core, '#1d2c18', x, y, z, x, z, 0, q * 0.72, q * 0.6, q * 0.72])]);
  // mỗi cụm lá là 2 thẻ bắt chéo; pháp tuyến toả từ tâm chùm và tâm tán nên nhìn có khối
  const pos = [], nor = [], uv = [], col = [], v3 = () => new THREE.Vector3(), X = v3(), Y = v3(), D = v3(), P = v3(), V = v3(), N = v3(), B = v3(), sat = x => Math.min(1, Math.max(0, x));
  blobs.forEach(([bx, by, bz, q], bi) => {
    const n = bi ? 12 : 16, hue = 0.9 + r() * 0.2; B.set(bx - C[0], by - C[1], bz - C[2]);
    for (let i = 0; i < n; i++) {
      const v = 1 - 1.75 * (i + 0.5) / n, a = i * 2.39996 + bi, h = Math.sqrt(1 - v * v);
      D.set(Math.cos(a) * h, v, Math.sin(a) * h); if (bi && D.dot(B) < -0.55) D.multiplyScalar(-1);   // thẻ quay vào lõi cây thì lật ra ngoài
      P.set(bx, by, bz).addScaledVector(V.copy(D).setY(D.y * 0.82), q * (0.78 + r() * 0.3));
      const size = 0.42 + r() * 0.17, tone = hue * (0.9 + r() * 0.2), warm = 1 + j(0.24);
      for (let c = 0; c < 2; c++) {
        if (c) N.set(j(1), j(1), j(1)).addScaledVector(D, 0.25); else N.copy(D).add(V.set(j(0.9), j(0.9) + 0.25, j(0.9)));
        N.normalize(); X.set(j(1), j(1), j(1)).cross(N).normalize(); Y.crossVectors(N, X);
        const card = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => { V.copy(P).addScaledVector(X, s * size).addScaledVector(Y, t * size); return [V.x, V.y, V.z, s * 0.5 + 0.5, t * 0.5 + 0.5]; });
        for (const e of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) {   // hai chiều quay để giữ nguyên pháp tuyến, khỏi cần DoubleSide
          const o = card[e]; V.set(o[0] - bx, o[1] - by, o[2] - bz); const up = V.y / q; N.set(o[0] - C[0], o[1] - C[1], o[2] - C[2]); const far = N.length();
          V.normalize().addScaledVector(N.normalize(), 0.55); V.y += 0.15; V.normalize();
          const ao = lerp(0.36, 1.12, sat(up * 0.62 + 0.5)) * lerp(0.6, 1.05, sat((far - 0.5) / 1.1)) * tone;
          pos.push(o[0], o[1], o[2]); nor.push(V.x, V.y, V.z); uv.push(o[3], o[4]); col.push(ao * warm, ao, ao * 0.92);
        }
      }
    }
  });
  const leaves = new THREE.BufferGeometry();
  for (const [k, a, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) leaves.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  return { wood, leaves };
});
