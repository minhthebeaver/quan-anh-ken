import * as THREE from 'three';
import { litByPool } from './mood.js';
import { makeRoute, strollState } from './shared.js';
import { damp, hash, lerpAngle } from './util.js';
import { BLOB_M } from './human.js';

/* Chó cỏ và mèo quanh quán. Mỗi con là 1 SkinnedMesh màu đỉnh + 1 bóng dưới chân.
   Hình nặn bằng "khối mờ": các khối tròn hoà vào nhau thành một mặt liền, rồi bắn tia từ trong ra để đặt từng đỉnh lên mặt đó. */

export const PET_NAMES = ['Vàng', 'Mướp', 'Mun'];
const KINDS = ['dog', 'cat', 'cat'];

/* ---------- Đường đi ----------
   act(kiểu, giây): tag mang luôn độ dài lượt nghỉ để con vật biết lúc nào phải đứng dậy trước khi đi tiếp */
const act = (k, stop) => ({ stop, tag: { k, stop, out: 0 } });
/* ROUTES-BEGIN */
export const PET_ROUTES = [
  { speed: 0.85, points: [
    { x: 0, z: -4.2, ry: Math.PI, ...act('sit', 11) }, { x: 0, z: 2.35 }, { x: -2.05, z: 2.35 },
    { x: -2.25, z: 1.5, ry: -1.9, ...act('beg', 16) },                                                  // xin ăn bàn hội văn phòng
    { x: -2.05, z: 2.35 }, { x: 0, z: 2.5 }, { x: 0, z: 4.95 },
    { x: -1.5, z: 4.9, ry: -2.0, ...act('beg', 18) },                                                   // xin ăn bàn chú Tư
    { x: 0, z: 4.95 }, { x: 0, z: 2.35 }, { x: 5.4, z: 2.35, ry: 0.6, ...act('sniff', 5) }, { x: 11.2, z: 2.35, ry: 2.4, ...act('scratch', 8) },
    { x: 14.4, z: 2.35 }, { x: 15.4, z: 7.5 }, { x: 22.8, z: 7.35, ry: Math.PI, ...act('beg', 12) }, { x: 28.4, z: 7.5 }, { x: 28.4, z: 11.3 },
    { x: 17.2, z: 12.2, ry: 2.5, ...act('sleep', 34) }, { x: 17.2, z: 12.0, ry: 2.5, ...act('stretch', 4) },
    { x: 16.2, z: 10.8 }, { x: 16.0, z: 7.5 }, { x: 14.4, z: 6.2 }, { x: 14.4, z: 0.3, ry: 2.2, ...act('sniff', 4) }, { x: 12.4, z: -1.15 }, { x: 0, z: -1.15 }
  ] },
  { speed: 0.55, points: [
    { x: 1, z: 5.4, ry: 2.9, ...act('wash', 15) }, { x: 0, z: 5.35 }, { x: 0, z: 3.0 },
    { x: -0.66, z: 3.0, ry: -0.6, ...act('sleep', 42) }, { x: -0.5, z: 2.75, ry: 1.2, ...act('stretch', 4) },
    { x: 0, z: 3.0 }, { x: 0, z: 5.35 }, { x: -5.4, z: 5.4, ry: Math.PI, ...act('sit', 9) },
    { x: -10.3, z: 5.4, ry: -1.45, ...act('sit', 17) }, { x: -7.6, z: 5.4, ry: 2.6, ...act('wash', 9) }                 // rình bếp nướng
  ] },
  { speed: 0.6, points: [
    { x: 12.9, z: 8.6, ry: 2.0, ...act('sleep', 46) }, { x: 13.2, z: 8.3, ry: 1.9, ...act('stretch', 4) }, { x: 14.4, z: 7.5 }, { x: 14.4, z: 0.3 },
    { x: 19.3, z: 0.4, ry: 0.4, ...act('wash', 13) }, { x: 28.2, z: 0.4 }, { x: 28.2, z: 3.3, ry: -1.9, ...act('sit', 12) },
    { x: 22.6, z: 3.5, ry: -1.2, ...act('stretch', 4) }, { x: 14.6, z: 3.4, ry: -2.4, ...act('sit', 9) }, { x: 14.4, z: 7.2 }
  ] }
];
/* ROUTES-END */

/* ---------- Khối mờ ---------- */
const clamp01 = v => Math.min(1, Math.max(0, v)), step = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const cap = (a, b, ra, rb, k, s = [1, 1, 1]) => { const A = a.map((v, i) => v / s[i]), D = b.map((v, i) => v / s[i] - A[i]); return { A, D, q: 1 / (D[0] * D[0] + D[1] * D[1] + D[2] * D[2] || 1), ra, dr: rb - ra, k, s, m: Math.min(...s) }; };
const ell = (c, r, k) => cap(c, c, 1, 1, k, r);
/* Khoảng cách tới mặt da: âm = đang ở trong */
function dist(L, x, y, z) {
  let d = 9;
  for (const { A, D, q, ra, dr, k, s, m } of L) {
    const X = x / s[0] - A[0], Y = y / s[1] - A[1], Z = z / s[2] - A[2], h = clamp01((X * D[0] + Y * D[1] + Z * D[2]) * q);
    const u = X - h * D[0], v = Y - h * D[1], w = Z - h * D[2], e = (Math.sqrt(u * u + v * v + w * w) - ra - h * dr) * m, g = Math.max(k - Math.abs(d - e), 0) / k;
    d = Math.min(d, e) - g * g * k * 0.25;
  }
  return d;
}
const outOf = (L, c, dx, dy, dz, max) => { let t = 0; for (let i = 0; i < 90 && t < max; i++) { const d = dist(L, c[0] + dx * t, c[1] + dy * t, c[2] + dz * t); if (d > -2e-4) break; t += Math.max(-d * 0.9, 3e-4); } return Math.min(t, max); };
const frontZ = (L, x, y) => { let z = 0.6; for (let i = 0; i < 160 && z > -0.2; i++) { const d = dist(L, x, y, z); if (d < 2e-4) break; z -= Math.max(d * 0.9, 3e-4); } return z; };

/* Xương: thứ tự này dùng cho skinIndex */
const B = { hong: 0, nguc: 1, dau: 2, taiL: 3, taiR: 4, mat: 5, nham: 6, luoi: 7, duoi: 8, chan: 13 };   // đuôi 5 khúc, chân trước L R sau L R mỗi chân 3 khúc
const _c = new THREE.Color(), _k = new THREE.Color(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _t = new THREE.Vector3();
const mix = (css, k) => { if (k > 0) _c.lerp(_k.set(css), Math.min(1, k)); };

function clay(all) {
  const pos = [], nor = [], col = [], si = [], sw = [], idx = []; let n = 0;
  const normal = (x, y, z) => { const e = 0.002; return _n.set(dist(all, x + e, y, z) - dist(all, x - e, y, z), dist(all, x, y + e, z) - dist(all, x, y - e, z), dist(all, x, y, z + e) - dist(all, x, y, z - e)).normalize(); };
  const put = (x, y, z, w, shade = 1) => { pos.push(x, y, z); nor.push(_n.x, _n.y, _n.z); col.push(_c.r * shade, _c.g * shade, _c.b * shade); si.push(w[0], w[1] ?? 0, 0, 0); sw.push(1 - (w[2] ?? 0), w[2] ?? 0, 0, 0); return n++; };
  const G = {
    /* Bọc da: mỗi vòng là [tâm, trục, góc so với trục (0 hay 180 = chóp), xương, giới hạn bán kính] */
    skin(L, rings, seg, paint, lift = 0) {
      let prev = null;
      rings.forEach(([c, ax, deg, w, max = 1], i) => {
        const a = deg * Math.PI / 180, s = Math.sin(a), k = Math.cos(a), pole = s < 1e-3, ring = [];
        _t.set(...ax).normalize(); _x.set(1, 0, 0).addScaledVector(_t, -_t.x).normalize(); _y.crossVectors(_t, _x);
        for (let j = 0; j < (pole ? 1 : seg); j++) {
          const q = j / seg * Math.PI * 2, u = Math.cos(q) * s, v = Math.sin(q) * s, dx = _x.x * u + _y.x * v + _t.x * k, dy = _x.y * u + _y.y * v + _t.y * k, dz = _x.z * u + _y.z * v + _t.z * k;
          const r = outOf(L, c, dx, dy, dz, max) + lift, x = c[0] + dx * r, y = Math.max(0.002, c[1] + dy * r), z = c[2] + dz * r; normal(x, y, z);
          paint(x, y, z, _n, i / (rings.length - 1));
          ring.push(put(x, y, z, w, 0.5 + 0.5 * clamp01(dist(all, x + _n.x * 0.045, y + _n.y * 0.045, z + _n.z * 0.045) / 0.04)));   // chỗ khuất (nách, bụng, dưới cằm) tối lại
        }
        if (prev) for (let j = 0; j < seg; j++) {
          const h = (j + 1) % seg, p = prev.length > 1, q = ring.length > 1;
          if (p && q) idx.push(prev[j], prev[h], ring[h], prev[j], ring[h], ring[j]); else if (p) idx.push(prev[j], prev[h], ring[0]); else idx.push(prev[0], ring[h], ring[j]);
        }
        prev = ring;
      });
    },
    /* Miếng bầu dục dán lên mặt, nhìn từ phía trước (mắt, đốm sáng); c2 = màu ở rìa */
    disc(cx, cy, rx, ry, css, w, lift, seg = 12, c2 = css, dy = 0) {
      const at = (x, y, up) => { const z = frontZ(all, x, y); normal(x, y, z); return put(x + _n.x * up, y + _n.y * up, z + _n.z * up, w); };
      _c.set(css); const o = at(cx, cy + dy, lift * 1.6), ring = []; _c.set(c2);
      for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2; ring.push(at(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, lift)); }
      ring.forEach((v, j) => idx.push(o, v, ring[(j + 1) % seg]));
    },
    /* Nét vẽ mảnh dán lên mặt (miệng, mi nhắm, vằn trán). pts: [x, y, nửa bề rộng] từ trái sang phải */
    line(pts, css, w, lift = 0.002) {
      let a0, b0; _c.set(css);
      pts.forEach(([x, y, h], i) => {
        const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = -(q[1] - p[1]) / l * h, uy = (q[0] - p[0]) / l * h;
        const at = (X, Y) => { const z = frontZ(all, X, Y); normal(X, Y, z); return put(X + _n.x * lift, Y + _n.y * lift, z + _n.z * lift, w); }, a = at(x + ux, y + uy), b = at(x - ux, y - uy);
        if (i) idx.push(a0, b0, b, a0, b, a); a0 = a; b0 = b;
      });
    },
    /* Vằn vắt ngang lưng tại z, từ góc a0 tới a1 (độ), nhọn dần về hai đầu */
    stripe(L, cy, z, a0, a1, h, css, w, seg = 7, lift = 0.003) {
      let p; _c.set(css);
      for (let i = 0; i <= seg; i++) {
        const t = i / seg, a = (a0 + (a1 - a0) * t) * Math.PI / 180, hw = h * Math.sin(Math.PI * (0.06 + 0.88 * t)) ** 0.7, bow = -0.02 * (2 * t - 1) ** 2, e = [];
        for (const s of [-1, 1]) { const c = [0, cy, z + bow + s * hw], r = outOf(L, c, Math.cos(a), Math.sin(a), 0, 1) + lift, x = Math.cos(a) * r, y = cy + Math.sin(a) * r; normal(x, y, c[2]); e.push(put(x, y, c[2], w)); }
        if (p) idx.push(p[0], e[0], e[1], p[0], e[1], p[1]); p = e;
      }
    },
    /* Sợi râu mảnh, hai mặt */
    hair(a, b, h, css, w) { _c.set(css); _n.set(0, 0.5, 0.86); const p = put(a[0], a[1] - h, a[2], w), q = put(a[0], a[1] + h, a[2], w), r = put(...b, w); idx.push(p, q, r, p, r, q); },
    ball([x, y, z], [rx, ry, rz], seg, rows, css, w, c2 = css) {
      let prev; for (let i = 0; i <= rows; i++) {
        const f = i / rows * Math.PI, ring = []; for (let j = 0; j < (i % rows ? seg : 1); j++) { const a = j / seg * Math.PI * 2, X = Math.sin(f) * Math.cos(a), Y = Math.cos(f), Z = Math.sin(f) * Math.sin(a); _c.set(c2); mix(css, step(-0.5, 0.7, Y)); _n.set(X / rx, Y / ry, Z / rz).normalize(); ring.push(put(x + X * rx, y + Y * ry, z + Z * rz, w)); }
        if (prev) for (let j = 0; j < seg; j++) { const h = (j + 1) % seg; if (prev.length > 1 && ring.length > 1) idx.push(prev[j], prev[h], ring[h], prev[j], ring[h], ring[j]); else if (prev.length > 1) idx.push(prev[j], prev[h], ring[0]); else idx.push(prev[0], ring[h], ring[j]); }
        prev = ring;
      }
    },
    done() {
      const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k);
      g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('color', f(col, 3));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(si), 4)); g.setAttribute('skinWeight', f(sw, 4)); g.setIndex(idx); return g;
    }
  };
  return G;
}

/* ---------- Dáng từng loài (mét, mặt quay về +z). Khớp: [y, z] ---------- */
const SHAPE = {
  dog: {
    hong: [0.2, -0.09], nguc: [0.225, 0.0], co: [0.31, 0.135], eyeY: 0.4,
    skull: [0.405, 0.185, 0.128, 0.112, 0.106], cheek: [0.058, 0.368, 0.225, 0.06], muzzle: [0.364, 0.245, 0.358, 0.3, 0.05, 0.04],
    hip: [0.22, -0.085, 0.08, 0.08, 0.092], chest: [0.23, 0.07, 0.088, 0.09, 0.098], neckR: 0.074,
    legX: [0.05, 0.053], legZ: [0.095, -0.108], legTop: 0.165, knee: 0.095, legR: 0.03, thigh: [0.043, 0.06, 0.055],
    tail: [[0.235, -0.14, 0.03], [0.275, -0.2, 0.034], [0.335, -0.222, 0.038], [0.392, -0.196, 0.038], [0.41, -0.14, 0.035], [0.38, -0.1, 0.028]],
    ear: [0.074, 0.468, 0.17, 0.102, 0.59, 0.158, 0.046, 0.009]
  },
  cat: {
    hong: [0.17, -0.09], nguc: [0.185, 0.0], co: [0.255, 0.115], eyeY: 0.328,
    skull: [0.338, 0.165, 0.12, 0.099, 0.094], cheek: [0.055, 0.31, 0.2, 0.052], muzzle: [0.302, 0.215, 0.3, 0.243, 0.036, 0.029],
    hip: [0.186, -0.085, 0.069, 0.07, 0.088], chest: [0.19, 0.06, 0.07, 0.072, 0.084], neckR: 0.058,
    legX: [0.04, 0.043], legZ: [0.08, -0.105], legTop: 0.14, knee: 0.08, legR: 0.0235, thigh: [0.035, 0.05, 0.048],
    tail: [[0.2, -0.13, 0.022], [0.203, -0.195, 0.0205], [0.203, -0.255, 0.02], [0.203, -0.315, 0.02], [0.203, -0.37, 0.0195], [0.203, -0.42, 0.016]],
    ear: [0.068, 0.39, 0.155, 0.096, 0.492, 0.145, 0.047, 0.005]
  }
};
const LOOK = [
  { base: '#e0a048', back: '#bd7630', pale: '#fff0d4', ink: '#2a1710', nose: '#2a1a18', ear: '#e9a58c', tip: '#8d5023' },
  { base: '#a8a197', back: '#857d74', pale: '#fbf6ee', ink: '#46403b', nose: '#e58a8a', ear: '#eab0a6', tip: '#6b645d', iris: ['#e8dc58', '#7fa23a'], tabby: true },
  { base: '#3b3543', back: '#2c2733', pale: '#fbf6ee', ink: '#1d1822', nose: '#ee9a9c', ear: '#c58f98', tip: '#2c2733', iris: ['#fbe25a', '#c9a024'], bell: true }
];

function sculpt(kind, K) {
  const S = SHAPE[kind], dog = kind === 'dog', sides = [1, -1];
  const [ky, kz, krx, kry, krz] = S.skull, [cx, cy, cz, cr] = S.cheek, [m0y, m0z, m1y, m1z, mr0, mr1] = S.muzzle, [ex, ey, ez, tx, ty, tz, er, et] = S.ear;
  const head = [ell([0, ky, kz], [krx, kry, krz], 0.04), ...sides.map(s => ell([s * cx, cy, cz], [cr, cr * 0.9, cr], 0.05)), ...(dog ? [cap([0, m0y, m0z], [0, m1y, m1z], mr0, mr1, 0.035, [1.12, 0.92, 1])] : sides.map(s => cap([s * 0.012, m0y, m0z], [s * 0.019, m1y, m1z], mr0, mr1, 0.016)))];
  const neck = cap([0, S.chest[0] + 0.02, S.chest[1] + 0.01], [0, S.co[0] + 0.03, S.co[1] + 0.01], S.neckR * 1.05, S.neckR, 0.05);
  const trunk = [ell([0, ...S.hip.slice(0, 2)], S.hip.slice(2), 0.05), ell([0, ...S.chest.slice(0, 2)], S.chest.slice(2), 0.06), cap([0, S.hip[0], S.hip[1]], [0, S.chest[0], S.chest[1]], S.hip[2] * 0.93, S.chest[2] * 0.93, 0.05), neck];
  const legs = [0, 1, 2, 3].map(i => {
    const s = i % 2 ? -1 : 1, h = i >> 1, x = s * S.legX[h], z = S.legZ[h], r = S.legR, kn = [x, S.knee, z + (h ? 0.012 : -0.008)];
    return { x, z, h, kn, L: [cap([x * 0.96, S.legTop, z], kn, r * 1.2, r, 0.03), cap(kn, [x, r, z + (h ? -0.004 : 0)], r, r * 0.92, 0.02), ell([x * 1.03, r * 0.72, z + r * 0.42], [r * 1.12, r * 0.86, r * 1.42], 0.015), ...(h ? [ell([x * 1.04, S.legTop - 0.005, z + 0.005], S.thigh, 0.04)] : [])] };
  });
  const tail = S.tail.slice(1).map((p, i) => cap([0, S.tail[i][0], S.tail[i][1]], [0, p[0], p[1]], S.tail[i][2], p[2], 0.02));
  const ears = sides.map(s => cap([s * ex, ey, ez], [s * tx, ty, tz], er, et, 0.022, [1, 1, 0.5]));
  const all = [...head, ...trunk, ...legs.flatMap(l => l.L), ...tail, ...ears], G = clay(all);

  /* Thân + cổ: một ống liền từ mông lên tới trong đầu */
  const [hy, hz] = S.hip, [ny, nz] = S.chest, [oy, oz] = S.co, ax = d => [0, Math.sin(d * Math.PI / 180), Math.cos(d * Math.PI / 180)], mid = (a, b, t) => a + (b - a) * t;
  const than = (x, y, z, n) => {
    _c.set(K.base); mix(K.back, step(0.25, 0.95, n.y) * 0.85);
    mix(K.pale, Math.max(step(0, -0.7, n.y) * 0.95, step(0.25, 0.75, n.z) * step(nz + 0.03, nz + 0.07, z) * step(0.075, 0.04, Math.abs(x))));   // bụng và yếm trước ngực
  };
  G.skin(trunk, [
    [[0, hy, hz], ax(0), 180, [0]], [[0, hy, hz], ax(0), 143, [0]], [[0, hy, hz], ax(0), 114, [0]], [[0, hy, hz + 0.012], ax(0), 90, [0]],
    [[0, mid(hy, ny, 0.4), mid(hz, nz, 0.36)], ax(0), 90, [0, 1, 0.12]], [[0, mid(hy, ny, 0.7), mid(hz, nz, 0.64)], ax(4), 90, [0, 1, 0.65]], [[0, ny, nz], ax(12), 90, [1]],
    [[0, mid(ny, oy, 0.25), mid(nz, oz, 0.42)], ax(34), 90, [1]], [[0, mid(ny, oy, 0.6), mid(nz, oz, 0.72)], ax(52), 90, [1, 2, 0.15]], [[0, oy, oz], ax(62), 90, [1, 2, 0.6]], [[0, oy + 0.04, oz + 0.015], ax(65), 90, [2]]
  ], 14, than);

  /* Đầu */
  const mask = (x, y, z) => step(dog ? 0.088 : 0.066, dog ? 0.05 : 0.036, Math.hypot(x * (dog ? 0.85 : 0.78), y - m1y + 0.006, (z - m1z) * 0.8));
  const mat = [dog ? 0.01 : 0.0, dog ? 0.025 : 0.015], hc = [0, ky - mat[0], kz + mat[1]];
  G.skin(head, [180, 152, 126, 104, 84, 66, 51, 38, 26, 14, 0].map(d => [hc, ax(dog ? -13 : -10), d, [2]]), 18, (x, y, z, n) => {
    _c.set(K.base); mix(K.back, step(0.45, 1, n.y) * 0.75); mix(K.pale, Math.max(mask(x, y, z), step(-0.35, -0.85, n.y) * 0.9));
    if (K.bell || K.tabby) mix(K.pale, step(0.016, 0.004, Math.abs(x)) * step(ky + 0.075, ky + 0.02, y) * step(0.5, 0.7, n.z) * 0.9);   // vệt trắng giữa trán chạy xuống mũi
  });
  sides.forEach((s, i) => {
    const w = [B.taiL + i], a = [s * ex, ey, ez], b = [s * tx, ty, tz], at = t => a.map((v, j) => v + (b[j] - v) * t), d = b.map((v, j) => v - a[j]);
    G.skin([ears[i]], [[at(-0.12), d, 90, [2]], [at(0.22), d, 90, w], [at(0.6), d, 90, w], [at(0.92), d, 90, w], [at(1), d, 0, w]], 8, (x, y, z, n, u) => { _c.set(K.base); mix(K.back, step(0, -0.5, n.z) * 0.6); mix(K.tip, step(0.35, 0.95, u) * 0.9); });
    for (const m of [-1, 1]) G.line([[0.12, 0.29], [0.42, 0.22], [0.8, 0.06]].map(([t, h]) => { const p = at(t); return [p[0] - s * 0.002 + m * er * h, p[1], er * h]; }), K.ear, w, 0.003);   // lòng tai hồng: hai nửa ôm theo sống tai
  });

  /* Chân */
  legs.forEach(({ x, z, h, kn, L }, i) => {
    const b = B.chan + i * 3, body = h ? 0 : 1, dn = [0, -1, 0], r = S.legR, f = [...L, ...trunk], ra = h ? S.thigh[0] * 1.35 : r * 1.65;
    G.skin(f, [
      [[x * 0.85, S.legTop + 0.02, z], dn, 90, [body], r], [[x, mid(S.legTop, S.knee, 0.36), mid(z, kn[2], 0.36)], dn, 90, [body, b, 0.6], ra], [[x, S.knee, kn[2]], dn, 90, [b, b + 1, 0.5], r * 1.6],
      [[x, mid(S.knee, r, 0.55), mid(kn[2], z, 0.55)], dn, 90, [b + 1]], [[x, r * 1.25, z], dn, 90, [b + 1, b + 2, 0.6]], [[x * 1.03, r * 0.72, z + r * 0.4], dn, 90, [b + 2]], [[x * 1.03, r * 0.72, z + r * 0.4], dn, 42, [b + 2]], [[x * 1.03, r * 0.72, z + r * 0.4], dn, 0, [b + 2]]
    ], 8, (X, y, Z, n, u) => { if (u < 0.2) than(X, y, Z, n); else _c.set(K.base); mix(K.pale, step(r * 2.7, r * 1.7, y)); });
  });

  /* Đuôi */
  const T = S.tail, tr = [];
  T.forEach((p, i) => {
    const q = T[i + 1], o = T[i - 1] || p, e = q || p, d = [0, e[0] - o[0], e[1] - o[1]], b = B.duoi + Math.min(i, 4);
    tr.push([[0, p[0], p[1]], d, 90, i ? [b - (q ? 1 : 0), b, 0.5] : [0, b, 0.3]]);
    if (q) tr.push([[0, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2], [0, q[0] - p[0], q[1] - p[1]], 90, [b]]); else tr.push([[0, p[0], p[1]], d, 45, [b]], [[0, p[0], p[1]], d, 0, [b]]);
  });
  let ringNo = -1, last = -1;
  G.skin(tail, tr, 7, (x, y, z, n, u) => {
    if (u !== last) { ringNo++; last = u; }
    _c.set(K.base);
    if (dog) mix(K.pale, Math.max(step(0.72, 0.95, u), step(0.2, 0.8, -(n.y * (y - 0.32) + n.z * (z + 0.15)) * 12) * 0.9)); else if (K.tabby) mix(K.ink, ringNo % 2 || u > 0.85 ? 0.85 : 0); else mix(K.pale, step(0.84, 0.95, u));
  });

  /* Mặt */
  const E = S.eyeY, eye = [B.mat], w = [2];
  if (dog) {
    sides.forEach(s => {
      const x = s * 0.056; G.disc(x, E, 0.0235, 0.029, '#1c0f0b', eye, 0.003, 14); G.disc(x, E - 0.012, 0.0165, 0.0145, '#8a4c22', eye, 0.0048, 10, '#241109', -0.004);
      G.disc(x + 0.007, E + 0.011, 0.0082, 0.0088, '#ffffff', eye, 0.0062, 8); G.disc(x - 0.0085, E - 0.012, 0.0036, 0.0038, '#ffffff', eye, 0.0062, 6);
      G.disc(s * 0.047, E + 0.05, 0.0135, 0.0095, K.pale, w, 0.002, 8);   // hai chấm mày
      G.disc(s * 0.092, E - 0.036, 0.016, 0.0105, '#f0a184', w, 0.002, 8);
    });
    const nz0 = frontZ(all, 0, m1y + 0.017); G.ball([0, m1y + 0.02, nz0 - 0.002], [0.021, 0.0155, 0.0135], 9, 5, '#5a4442', w, K.nose);
    G.line([[-0.036, m1y - 0.006, 0.0008], [-0.027, m1y - 0.0165, 0.0021], [-0.013, m1y - 0.0195, 0.0024], [0, m1y - 0.013, 0.0024], [0.013, m1y - 0.0195, 0.0024], [0.027, m1y - 0.0165, 0.0021], [0.036, m1y - 0.006, 0.0008]], K.ink, w);
    const lz = frontZ(all, 0, m1y - 0.024); G.ball([0, m1y - 0.033, lz + 0.001], [0.0125, 0.019, 0.006], 8, 4, '#f07f88', [B.luoi], '#e0606e');
  } else {
    sides.forEach(s => {
      const x = s * 0.052; G.disc(x, E, 0.0262, 0.0275, '#17110f', eye, 0.0025, 14); G.disc(x, E - 0.001, 0.0225, 0.0238, K.iris[1], eye, 0.004, 14, K.iris[0], 0.012);
      G.disc(x - s * 0.001, E, 0.0125, 0.0188, '#120c0c', eye, 0.0053, 10);
      G.disc(x + 0.0075, E + 0.0105, 0.0072, 0.0078, '#ffffff', eye, 0.0066, 8); G.disc(x - 0.008, E - 0.011, 0.0034, 0.0036, '#ffffff', eye, 0.0066, 6);
      G.disc(s * 0.083, E - 0.034, 0.013, 0.0085, K.bell ? '#d88e98' : '#e9a79c', w, 0.002, 8);
      for (const [a, b] of [[0.006, 0.02], [-0.001, 0.0], [-0.008, -0.02]]) { const y = m1y + a; G.hair([s * 0.05, y, frontZ(all, s * 0.05, y) - 0.002], [s * 0.152, y + b, 0.2], 0.0013, '#fffaf0', w); }
    });
    const nz0 = frontZ(all, 0, m1y + 0.02); G.ball([0, m1y + 0.021, nz0], [0.0105, 0.0072, 0.007], 8, 4, '#f6a9a4', w, K.nose);
    G.line([[-0.022, m1y - 0.004, 0.0006], [-0.014, m1y - 0.0115, 0.0016], [-0.005, m1y - 0.0095, 0.0018], [0, m1y - 0.001, 0.0018], [0.005, m1y - 0.0095, 0.0018], [0.014, m1y - 0.0115, 0.0016], [0.022, m1y - 0.004, 0.0006]], '#4a2a2a', w);
    G.ball([0, m1y - 0.014, frontZ(all, 0, m1y - 0.012) - 0.002], [0.007, 0.009, 0.004], 6, 4, '#f07f88', [B.luoi], '#e0606e');
  }
  /* Mi nhắm cong xuống ︶ ; xoay nửa vòng quanh trục giữa hai mắt thì thành ︵ = cười tít */
  sides.forEach(s => { const x = s * (dog ? 0.056 : 0.052), r = 0.0225; G.line([-1, -0.6, 0, 0.6, 1].map(u => [x + u * r, E - 0.004 + (u * u - 0.55) * 0.0145, 0.0012 + 0.0022 * (1 - u * u)]), dog || K.bell ? '#1c0f0b' : '#3a2f2a', [B.nham], 0.0035); });

  if (K.tabby) {
    [[hz - 0.035, [0]], [hz + 0.005, [0]], [hz + 0.045, [0, 1, 0.08]], [hz + 0.085, [0, 1, 0.35]], [hz + 0.125, [0, 1, 0.85]], [hz + 0.165, [1]]].forEach(([z, ww], i) => G.stripe(trunk, mid(hy, ny, 0.5), z, 8 + (i % 2) * 9, 172 - (i % 2) * 9, 0.0085, K.ink, ww));
    for (const [x, y0, y1, h] of [[0.0, 0.056, 0.088, 0.0045], [0.024, 0.052, 0.084, 0.0045], [-0.024, 0.052, 0.084, 0.0045]]) G.line([[x * 0.8, ky + y0 - 0.012, 0.0006], [x, ky + (y0 + y1) / 2 - 0.01, h], [x * 1.25, ky + y1 - 0.01, 0.001]], K.ink, w, 0.003);   // chữ M trên trán
    sides.forEach(s => { for (const [y, e] of [[E - 0.012, 0.004], [E - 0.034, -0.004]]) { G.line([[s * 0.086, y, 0.0008], [s * 0.1, y + e * 0.5, 0.0032], [s * 0.113, y + e, 0.0008]], K.ink, w, 0.003); } });
  }
  if (K.bell) {
    const c = [0, mid(ny, oy, 0.72), mid(nz, oz, 0.76)], a = ax(54), ring = (o, l) => [c.map((v, i) => v + a[i] * o), a, 90, [1, 2, 0.25], l];
    G.skin(trunk, [ring(-0.0085), ring(0), ring(0.0085)], 14, () => _c.set('#d8202e'), 0.0045);
    const z = frontZ(trunk, 0, c[1] - 0.028); G.ball([0, c[1] - 0.034, z + 0.008], [0.0135, 0.0135, 0.0135], 8, 5, '#ffd75a', [1, 2, 0.25], '#b87a14');
  }
  const g = G.done(); g.userData.legs = legs; return g;
}

/* ---------- Vật liệu: sáng viền như nhân vật để nổi khỏi nền tối ---------- */
const FUR = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
FUR.onBeforeCompile = s => {
  litByPool(s);
  s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    float rimK = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 3.0 );
    totalEmissiveRadiance += rimK * vec3( 0.20, 0.27, 0.46 ) * ( 0.3 + diffuseColor.rgb ) + diffuseColor.rgb * vec3( 0.13, 0.115, 0.11 );`);
};
FUR.customProgramCacheKey = () => 'thu';
const SHADE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/* ---------- Khung xương ---------- */
const REST = { y: 0, px: 0, pz: 0, pw: 0, cx: 0, cy: 0, cz: 0, hx: 0, hy: 0, hz: 0, fz0: 0, fz1: 0, fz2: 0, fz3: 0, fy0: 0, fy1: 0, fy2: 0, fy3: 0, sx0: 0, sx1: 0, sx2: 0, sx3: 0, g: 0, wag: 0, tx: 0, t1: 0, tc: 0, th: 0, ty: 0, ear: 0, shut: 0, joy: 0, ton: 0, scr: 0, wash: 0, br: 0.4, tap: 0 };
const FAR = 22 * 22, HAPPY = 3;

function makePet(i, scene) {
  const kind = KINDS[i], S = SHAPE[kind], geo = sculpt(kind, LOOK[i]), root = new THREE.Group(), at = [];
  const bone = (parent, x, y, z) => { const b = new THREE.Group(), p = parent ? at[parent.userData.k] : [0, 0, 0]; b.userData.k = at.length; at.push([x, y, z]); b.position.set(x - p[0], y - p[1], z - p[2]); (parent || root).add(b); return b; };
  const pel = bone(null, 0, ...S.hong), che = bone(pel, 0, ...S.nguc), head = bone(che, 0, ...S.co);
  const ears = [1, -1].map(s => bone(head, s * S.ear[0], S.ear[1] - 0.01, S.ear[2])), eye = bone(head, 0, S.eyeY, 0), lid = bone(head, 0, S.eyeY, 0), ton = bone(head, 0, S.muzzle[2] - 0.016, S.muzzle[3]);
  const tail = []; for (let k = 0; k < 5; k++) { const b = bone(k ? tail[k - 1] : pel, 0, S.tail[k][0], S.tail[k][1]); tail.push(b); }
  const legs = geo.userData.legs.map(({ x, z, h, kn }) => {
    const u = bone(h ? pel : che, x, S.legTop, z), l = bone(u, x, kn[1], kn[2]), f = bone(l, x, S.legR, z), a = h ? pel : che;
    return { u, l, f, h, z, L1: Math.hypot(kn[1] - S.legTop, kn[2] - z), L2: Math.hypot(S.legR - kn[1], z - kn[2]), a0: Math.atan2(z - kn[2], S.legTop - kn[1]), b0: Math.atan2(kn[2] - z, kn[1] - S.legR), jy: S.legTop - at[a.userData.k][1], jz: z - at[a.userData.k][2] };
  });
  const bones = [pel, che, head, ...ears, eye, lid, ton, ...tail, ...legs.flatMap(l => [l.u, l.l, l.f])];
  const mesh = new THREE.SkinnedMesh(geo, FUR); mesh.bind(new THREE.Skeleton(bones, at.map(p => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]))), new THREE.Matrix4());
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.25, 0), 0.6); root.add(mesh);
  const blob = new THREE.Mesh(SHADE, BLOB_M); blob.position.y = 0.03; blob.renderOrder = 1; root.add(blob); scene.add(root);

  const R = PET_ROUTES[i], route = makeRoute(R.points, R.speed);
  for (const l of route.legs) if (l.p.tag) l.p.tag.out = l.ry;   // hướng sẽ đi sau khi nghỉ
  return { i, kind, S, root, mesh, blob, pel, che, head, ears, eye, lid, ton, tail, legs, route, speed: R.speed, P: { ...REST }, T: { ...REST }, t0: -1e9, s0: 0, bark: 0, info: { i, name: PET_NAMES[i], kind } };
}

/* Ngó nghiêng: giữ một hướng rồi quay phắt sang hướng khác, máy nào cũng tính ra như nhau */
const glance = (st, i, every) => { const n = Math.floor(st / every), k = step(0, 0.16, st / every - n); return (hash(n - 1, i) * (1 - k) + hash(n, i) * k) * 2 - 1; };

/* ---------- Tư thế ---------- */
function sit(T, dog) {
  T.y = dog ? -0.108 : -0.088; T.px = -0.58; T.cx = dog ? -0.16 : -0.2; T.hx = dog ? 0.7 : 0.8;
  T.fz0 = T.fz1 = dog ? -0.035 : -0.03; T.fz2 = T.fz3 = dog ? 0.09 : 0.08; T.sx2 = 0.3; T.sx3 = -0.3;
  if (!dog) { T.tx = -0.1; T.t1 = 0.68; T.tc = T.th = 0; T.ty = 0.66; }   // đuôi mèo quấn quanh chân
}
/* Nằm nghiêng cuộn tròn: lăn người sang bên rồi gập sống lưng, mũi vùi về phía đuôi */
function curl(T, dog) {
  T.y = dog ? -0.112 : -0.098; T.pz = 1.2; T.cx = 0.8; T.hx = 0.85; T.hy = 0.55; T.hz = -0.3; T.shut = 1; T.br = 1; T.ear = 0.3; T.wag = 0;
  T.fy0 = T.fy1 = -0.03; T.fy2 = T.fy3 = -0.035; T.fz0 = 0.02; T.fz1 = 0.05; T.fz2 = 0.06; T.fz3 = 0.09;
  if (dog) { T.tx = -1.95; T.tc = -1.38; } else { T.tx = -0.95; T.t1 = T.tc = -0.75; T.th = -0.5; T.ty = 0; }
}
function setAct(p, a, st, moving) {
  const T = p.T, dog = p.kind === 'dog', i = p.i; Object.assign(T, REST);
  if (!dog) { T.tx = 0.75; T.t1 = T.tc = 0.32; T.th = -0.28; }
  if (moving) { T.g = 1; T.wag = dog ? 0.28 : 0.12; T.hy = glance(st, i, 3.1) * 0.22; T.hx = dog ? 0.02 : 0.06; T.ton = dog ? 1 : 0; return; }
  T.wag = dog ? 0.12 : 0.1;
  if (a === 'sit') { sit(T, dog); T.hy = glance(st, i, 2.3) * 0.75; T.hx += glance(st, i + 9, 3.7) * 0.18; T.hz = glance(st, i + 5, 4.6) * 0.16; T.wag = dog ? 0.25 : 0.12; T.ton = dog && glance(st, i + 3, 6) > 0 ? 1 : 0; }
  else if (a === 'beg') { sit(T, dog); T.hx -= 0.38; T.hz = glance(st, i, 2.7) * 0.3; T.wag = 0.6; T.ear = 0.18; T.ton = 1; if (glance(st, i + 7, 2.9) > 0.1) { T.fy0 = 0.085; T.fz0 = 0.075; T.tap = 1; } }   // lâu lâu giơ một chân xin
  else if (a === 'sleep') curl(T, dog);
  else if (a === 'scratch') { sit(T, dog); T.pz = 0.3; T.hz = -0.5; T.hy = 0.3; T.hx += 0.12; T.fy2 = 0.2; T.fz2 = 0.17; T.sx2 = 0.5; T.sx0 = -0.25; T.sx1 = -0.3; T.fy3 = 0.018; T.scr = 1; T.shut = 0.65; T.ear = 0.2; }
  else if (a === 'wash') { sit(T, dog); const lick = glance(st, i, 3.4) > -0.2; T.fy0 = lick ? 0.15 : 0.215; T.fz0 = lick ? 0.075 : 0.045; T.sx0 = lick ? -0.28 : -0.05; T.hx += lick ? 0.42 : 0.3; T.hz = lick ? 0.1 : 0.42; T.hy = 0.12; T.shut = 1; T.wash = 1; T.ton = lick ? 1 : 0; }
  else if (a === 'stretch') { T.y = -0.014; T.px = 0.46; T.cx = 0.16; T.hx = -0.85; T.fz0 = T.fz1 = 0.125; T.fz2 = T.fz3 = -0.02; T.shut = 1; T.wag = dog ? 0.4 : 0.08; T.ton = 1; if (!dog) T.tx = 1.0; }
  else if (a === 'sniff') { T.px = 0.1; T.cx = 0.35; T.hx = 0.55; T.hy = Math.sin(st * 1.9) * 0.4; T.wag = 0.35; T.br = 1.4; }
}
/* Được vuốt: cười tít mắt. Đang ngủ thì ngóc đầu lim dim, chó đứng dậy ngoáy đuôi, mèo lăn ra phơi bụng */
function setHappy(p, a, st, moving) {
  const T = p.T, dog = p.kind === 'dog';
  if (a === 'sleep') { T.joy = 1; T.hx = 0.35; T.hz = -0.75 + Math.sin(st * 3) * 0.12; T.hy = 0.35; T.wag = dog ? 0.5 : 0.35; return; }
  if (!moving) {
    Object.assign(T, REST);
    if (dog) { T.px = -0.1; T.cx = -0.06; T.hx = -0.12; T.y = -0.006; T.tap = 2; }
    else {
      T.y = 0.084 - p.S.hong[0]; T.px = -0.16; T.pz = 2.55 + Math.sin(st * 3.1) * 0.4; T.cx = 0.3; T.hx = 0.72; T.hy = Math.sin(st * 2.3) * 0.3; T.hz = 0.12; T.tap = 3; T.br = 1;
      T.fy0 = -0.075; T.fy1 = -0.05; T.fy2 = -0.07; T.fy3 = -0.095; T.fz0 = 0.03; T.fz1 = 0.06; T.fz2 = -0.03; T.tx = -0.25; T.t1 = T.tc = T.th = -0.14;
    }
  } else if (!dog) { T.hz = Math.sin(st * 3.4) * 0.2; T.hx = -0.1; T.tx = 1.1; }
  T.joy = T.shut = 1; T.ear = 0.3; T.wag = dog ? 0.85 : 0.4;
  if (dog) { T.ton = 1; T.hz = Math.sin(st * 5.2) * 0.22; }
}

/* Đặt bàn chân vào đúng chỗ rồi suy ra góc đùi và cẳng (chỉ tính trong mặt phẳng dọc thân). Chân ngắn với không tới đất thì giãn ra một chút */
function reach(l, py, pz, a, fy, fz, splay, toe) {
  const c = Math.cos(a), s = Math.sin(a), jy = py + l.jy * c - l.jz * s, jz = pz + l.jy * s + l.jz * c, dy = fy - jy, dz = fz - jz, d = Math.min(Math.hypot(dy, dz), (l.L1 + l.L2) * 0.999) || 1e-3;
  const A = Math.acos(Math.max(-1, Math.min(1, (l.L1 * l.L1 + d * d - l.L2 * l.L2) / (2 * l.L1 * d)))), u = Math.atan2(-dz, -dy) + (l.h ? -A : A);
  const f = Math.hypot(dy, dz) || 1, long = Math.min(1.28, Math.max(1, f / d)), ty = jy + dy / f * d, tz = jz + dz / f * d, v = Math.atan2(-(tz - (jz - Math.sin(u) * l.L1)), -(ty - (jy - Math.cos(u) * l.L1)));
  l.u.rotation.set(u - l.a0 - a, 0, splay); l.l.rotation.x = v - l.b0 - u + l.a0; l.f.rotation.x = toe - v + l.b0; l.u.scale.y = long; l.f.scale.y = 1 / long;
}

const FY = ['fy0', 'fy1', 'fy2', 'fy3'], FZ = ['fz0', 'fz1', 'fz2', 'fz3'], SX = ['sx0', 'sx1', 'sx2', 'sx3'], GAIT = [0, 0.5, 0.5, 0];   // chân chéo nhau đi cùng nhịp
function pose(p, dt, st, dash) {
  const { P, T, S, legs, tail } = p, dog = p.kind === 'dog', i = p.i;
  for (const n in P) P[n] = damp(P[n], T[n], 9, dt);
  const span = dog ? 0.135 : 0.105, ph = dash * 0.5 / span, w = ph * Math.PI * 2, g = P.g, breathe = Math.sin(st * (P.br > 0.8 ? 2 : 2.8) + i) * 0.012 * P.br;
  const wagT = st * (dog ? 19 : 1.7) + i, wag = Math.sin(wagT) * P.wag, tap = P.tap > 1.5 && P.tap < 2.5 ? Math.abs(Math.sin(st * 9)) * 0.014 : 0;
  const px = P.px + Math.sin(w * 2 + 0.8) * 0.02 * g, py = S.hong[0] + P.y - (dog ? 0.012 + Math.cos(w * 2) * 0.009 : 0.009 + Math.cos(w * 2) * 0.006) * g + tap, pz = S.hong[1];
  p.pel.position.y = py; p.pel.rotation.set(px, P.pw + Math.sin(w) * 0.05 * g + (dog ? wag * 0.14 : 0), P.pz + Math.sin(w) * 0.035 * g);
  p.che.rotation.set(P.cx, P.cy - Math.sin(w) * 0.08 * g - (dog ? wag * 0.1 : 0), P.cz); p.che.scale.setScalar(1 + breathe);
  p.head.scale.setScalar(1 / (1 + breathe));
  p.head.rotation.set(P.hx - px * 0.4 * g + Math.sin(w * 2 + 2) * 0.03 * g + Math.sin(st * 8.5) * 0.09 * P.wash, P.hy, P.hz + Math.sin(st * 30) * 0.05 * P.scr);

  const A = px + P.cx, c = Math.cos(px), s = Math.sin(px), dy = S.nguc[0] - S.hong[0], dz = S.nguc[1] - S.hong[1], cy = py + dy * c - dz * s, cz = pz + dy * s + dz * c;
  for (let k = 0; k < 4; k++) {
    const l = legs[k], q = ((ph + GAIT[k]) % 1 + 1) % 1, on = q < 0.5, e = on ? 0 : Math.sin((q - 0.5) * Math.PI * 2), z = on ? 0.5 - q * 2 : -0.5 + step(0, 1, (q - 0.5) * 2);   // nửa nhịp chạm đất, nửa nhịp vung tới
    let fy = S.legR + P[FY[k]] + e * (dog ? 0.045 : 0.034) * g, fz = l.z + P[FZ[k]] + z * span * g;
    if (k === 0) { fy += Math.sin(st * 8.5) * 0.02 * P.wash + (P.tap > 0.4 && P.tap < 1.2 ? Math.sin(st * 7) * 0.012 : 0); fz += Math.cos(st * 8.5) * 0.012 * P.wash; }
    if (k === 2) { fy += Math.sin(st * 30) * 0.022 * P.scr; fz += Math.cos(st * 30) * 0.02 * P.scr; }
    if (P.tap > 2.5) fz += Math.sin(st * 6 + k * 2) * 0.02;
    if (l.h) reach(l, py, pz, px, fy, fz, P[SX[k]], e * 0.7 * g + P[FY[k]] * 3); else reach(l, cy, cz, A, fy, fz, P[SX[k]], e * 0.6 * g + P[FY[k]] * 5);
  }
  const bounce = Math.sin(w * 2) * 0.07 * g;
  for (let k = 0; k < 5; k++) {
    const b = tail[k];
    if (dog) b.rotation.set(k ? P.tc : P.tx + bounce, k ? 0 : P.ty, k ? wag * 0.12 : wag * 0.95);
    else b.rotation.set((k === 0 ? P.tx : k === 1 ? P.t1 : k === 2 ? P.tc : P.th) + bounce * 0.4, P.ty * (k ? 1 : 0.5) + Math.sin(wagT - k * 0.7) * P.wag * 0.6, 0);
  }
  const tw = hash(Math.floor(st * 1.4), i) < 0.16 ? Math.sin((st * 1.4 % 1) * Math.PI * 4) * 0.22 : 0;   // tai giật nhẹ
  p.ears[0].rotation.set(-P.ear + bounce * 1.4, tw, -P.ear * 0.8 + tw); p.ears[1].rotation.set(-P.ear + bounce * 1.4, 0, P.ear * 0.8);
  const u = (st / 3.9 + i * 0.37) % 1, open = P.shut > 0.5 || u < 0.035 ? 0 : 1;
  p.eye.scale.set(1, open || 1e-3, open || 1e-3); p.lid.scale.setScalar(open ? 1e-3 : 1); p.lid.rotation.z = P.joy > 0.5 ? Math.PI : 0;
  const o = P.ton > 0.5 ? 0.85 + Math.sin(st * (dog ? 14 : 8.5)) * 0.15 : 1e-3; p.ton.scale.set(o > 0.1 ? 1 : 1e-3, o, o > 0.1 ? 1 : 1e-3);
  const low = clamp01(-P.y / 0.09); p.blob.scale.set((dog ? 0.42 : 0.36) + low * 0.08, 1, (dog ? 0.74 : 0.62) - low * 0.1);
}

export function createPets(scene, { sfx } = {}) {
  const pets = KINDS.map((_, i) => makePet(i, scene)), ear = new THREE.Vector3(1e6, 0, 0);
  /* Được vuốt thì đứng lại hưởng thụ rồi chạy bù, chừng 7 giây sau lại đúng giờ chung. Vuốt hoài cũng chỉ trễ tối đa 8 giây. */
  const own = (p, st) => Math.min(st, Math.max(st - 8, p.s0 + Math.max(0, st - p.t0 - HAPPY) * 1.8));
  return {
    update(dt, st, t, me) {
      if (me) ear.copy(me);
      for (const p of pets) {
        const s = own(p, st), S = strollState(p.route, s), tag = S.tag, pos = p.root.position; let ry = S.ry, a = tag && tag.k;
        pos.set(S.x, 0, S.z);
        if (tag && tag.stop - S.e < 0.75) { a = null; ry = tag.out; }   // sắp đi: đứng dậy, quay đầu trước
        p.root.rotation.y = lerpAngle(p.root.rotation.y, ry, 1 - Math.exp(-7 * dt));
        if (me && (pos.x - me.x) ** 2 + (pos.z - me.z) ** 2 > FAR) continue;
        const glad = st >= p.t0 && st - p.t0 < HAPPY, held = S.moving && glad && s <= p.s0 + 1e-6, moving = S.moving && !held;
        setAct(p, a, st, moving); if (glad) setHappy(p, a, st, moving);
        pose(p, dt, st, s * p.speed);
      }
    },
    near(q) { let best = null, d = 1.1 * 1.1; for (const p of pets) { const r = (p.root.position.x - q.x) ** 2 + (p.root.position.z - q.z) ** 2; if (r < d) { d = r; best = p.info; } } return best; },
    pet(i, st) {
      const p = pets[i]; if (!p) return; p.s0 = own(p, st); p.t0 = st;
      const v = 0.7 * clamp01(1.15 - p.root.position.distanceTo(ear) / 10); if (v > 0) p.kind === 'dog' ? sfx?.bark?.(v) : sfx?.meow?.(v);
    },
    pos: i => pets[i].root.position
  };
}
