// Sinh người mẫu tư thế chữ A (GLB tĩnh, có texture) để thử công cụ rig khi chưa có model thật.
// Bề mặt liền một khối như model do AI tạo: hàm khoảng cách + surface nets.
import zlib from 'node:zlib';
import { binBuilder, writeGlb } from './glb.mjs';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h); };
const ell = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2]; return (Math.hypot(x, y, z) - 1) * Math.min(...r); };
const cap = (p, a, b, ra, rb) => {
  const d = b.map((v, i) => v - a[i]), q = p.map((v, i) => v - a[i]), t = clamp((q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1);
  return Math.hypot(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t) - (ra + (rb - ra) * t);
};

/* o: arm (độ, tính từ phương thẳng đứng), head (cỡ đầu), nu, apron, shorts, fused (tay dính thân), cell */
function body(o) {
  const hs = o.head ?? 1.15, nu = !!o.nu, A = (o.arm ?? 42) * Math.PI / 180, W = nu ? 0.165 : 0.185, k = o.thin ?? 1;
  const arms = [1, -1].map(s => {
    const S = [s * W, 1.42, 0], d = [s * Math.sin(A), -Math.cos(A), 0.06], at = t => S.map((v, i) => v + d[i] * t), n = [s * Math.cos(A), Math.sin(A), 0];
    return { s, S, E: at(0.27), R: at(0.5), F: at(0.67), d, n };
  });
  const legs = [1, -1].map(s => ({ s, H: [s * 0.088, 0.88, 0], K: [s * 0.105, 0.47, 0.012], F: [s * 0.12, 0.075, -0.005], T: [s * 0.135, 0.03, 0.15], B: [s * 0.12, 0.03, -0.045] }));
  const armD = (p, a) => {
    let D = cap(p, a.S, a.E, 0.056 * k, 0.043 * k); D = smin(D, cap(p, a.E, a.R, 0.042 * k, 0.03 * k), 0.02);
    const q = p.map((v, i) => v - a.R[i]), l = q[0] * a.d[0] + q[1] * a.d[1] + q[2] * a.d[2], h = q[0] * a.n[0] + q[1] * a.n[1] + q[2] * a.n[2], w = q[2] - 0.06 * l;   // bàn tay dẹt, lòng bàn tay hướng vào đùi
    D = smin(D, (Math.hypot((l - 0.085) / 0.095, h / 0.02, w / 0.045) - 1) * 0.02, 0.015);
    return Math.min(D, cap(p, a.R.map((v, i) => v + a.d[i] * 0.04 + (i === 2 ? 0.03 : 0)), a.R.map((v, i) => v + a.d[i] * 0.09 + (i === 2 ? 0.065 : 0)), 0.014, 0.012));
  };
  const legD = (p, L) => {
    let D = smin(cap(p, L.H, L.K, 0.088 * k, 0.06 * k), cap(p, L.K, L.F, 0.057 * k, 0.04 * k), 0.02);
    return Math.max(smin(D, cap(p, L.B, L.T, 0.042, 0.04), 0.025), -p[1]);
  };
  const HY = 1.66 + (hs - 1) * 0.05, hair = p => {
    let D = Math.max(ell(p, [0, HY + 0.035, -0.012], [0.102 * hs, 0.128 * hs, 0.118 * hs]), -(p[1] - HY - 0.055 * hs + (p[2] < 0.03 ? 0.13 : 0)));
    if (nu) D = smin(D, cap(p, [0, HY + 0.02, -0.115 * hs], [0, HY - 0.24, -0.15], 0.038, 0.02), 0.02);
    return D;
  };
  return p => {
    let T = ell(p, [0, 0.93, 0], [nu ? 0.172 : 0.165, 0.125, 0.115]);
    T = smin(T, ell(p, [0, 1.12, 0], [nu ? 0.128 : 0.152, 0.24, 0.1]), 0.05);
    T = smin(T, ell(p, [0, 1.32, 0], [W * 0.92, 0.155, 0.112]), 0.05);
    if (nu) for (const s of [1, -1]) T = smin(T, ell(p, [s * 0.06, 1.3, 0.075], [0.058, 0.055, 0.05]), 0.03);
    T = smin(T, cap(p, [0, 1.42, -0.005], [0, 1.6, 0.0], 0.05, 0.045), 0.04);
    for (const s of [1, -1]) T = smin(T, cap(p, [s * 0.03, 1.5, -0.01], [s * W * 0.85, 1.425, -0.005], 0.045, 0.045), 0.03);
    let D = Infinity;
    for (const L of legs) D = Math.min(D, smin(T, legD(p, L), 0.03));
    for (const a of arms) if (p[0] * a.s > 0) D = Math.min(D, smin(T, armD(p, a), 0.035));
    if (o.fused) D = smin(D, Math.min(...arms.map(a => cap(p, [a.s * 0.17, 1.35, 0], [a.s * 0.2, 0.75, 0.02], 0.06, 0.05))), 0.02);
    let H = smin(ell(p, [0, HY, 0], [0.094 * hs, 0.125 * hs, 0.104 * hs]), ell(p, [0, HY - 0.06 * hs, 0.025], [0.07 * hs, 0.07 * hs, 0.078 * hs]), 0.02);
    H = smin(H, ell(p, [0, HY - 0.02 * hs, 0.108 * hs], [0.014, 0.022, 0.022]), 0.012);
    D = smin(D, H, 0.02);
    D = Math.min(D, hair(p));
    if (o.apron) D = Math.min(D, Math.max(Math.abs(p[2] - 0.112) - 0.014, Math.abs(p[0]) - 0.17, p[1] - 1.0, 0.62 - p[1]));
    return D;
  };
}

/* Ô màu trong texture 512x256 (4 cột x 2 hàng): da, tóc, áo, quần, dép, tạp dề, mắt, môi */
const CELL = { da: 0, toc: 1, ao: 2, quan: 3, dep: 4, tapde: 5, mat: 6, moi: 7 };
function region(p, o) {
  const [x, y, z] = p, hs = o.head ?? 1.15, HY = 1.66 + (hs - 1) * 0.05, ax = Math.abs(x);
  if (y > 1.5 || (o.nu && z < -0.1 && y > 1.38)) {
    if (z > 0.06 && Math.abs(y - HY - 0.01) < 0.016 && Math.abs(ax - 0.036 * hs) < 0.02) return 'mat';
    if (z > 0.08 && Math.abs(y - HY + 0.066 * hs) < 0.012 && ax < 0.026) return 'moi';
    return y > HY + 0.052 * hs || (z < 0.02 && y > HY - 0.08) || (o.nu && z < -0.075) ? 'toc' : 'da';
  }
  if (o.apron && z > 0.092 && y > 0.61 && y < 1.01 && ax < 0.18) return 'tapde';
  const A = (o.arm ?? 42) * Math.PI / 180, W = o.nu ? 0.165 : 0.185, t = (ax - W) * Math.sin(A) + (1.42 - y) * Math.cos(A), off = Math.abs((ax - W) * Math.cos(A) - (1.42 - y) * Math.sin(A));
  if (off < 0.085 && ax > 0.2 && t > 0.05) return t < 0.2 ? 'ao' : 'da';
  if (y > 0.93) return y > 1.47 && ax < 0.1 ? 'da' : 'ao';
  if (y < 0.07) return 'dep';
  return o.shorts && y < 0.52 ? 'da' : 'quan';
}

function png(w, h, rgb) {
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const o = Buffer.alloc(12 + data.length); o.writeUInt32BE(data.length, 0); o.write(type, 4, 'latin1'); data.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + data.length)), 8 + data.length); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3)); for (let y = 0; y < h; y++) rgb.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function palette(o = {}, S = 128) {
  const cols = o.flat ? Object.fromEntries(Object.keys(CELL).map(k => [k, o.flat])) : { da: [226, 172, 138], toc: [24, 18, 16], ao: o.ao || [222, 216, 200], quan: o.quan || [44, 54, 78], dep: [84, 52, 34], tapde: [40, 38, 42], mat: [20, 14, 12], moi: [178, 88, 84] };
  const w = S * 4, h = S * 2, rgb = Buffer.alloc(w * h * 3);
  for (const [n, c] of Object.entries(CELL)) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = 0.94 + 0.06 * Math.sin(x * 0.9 + y * 0.35) * Math.sin(y * 0.8), i = (((n in CELL ? c >> 2 : 0) * S + y) * w + (c & 3) * S + x) * 3;
    for (let q = 0; q < 3; q++) rgb[i + q] = clamp(Math.round(cols[n][q] * k), 0, 255);
  }
  return png(w, h, rgb);
}

/* Surface nets: mỗi ô bị mặt cắt qua cho 1 đỉnh, mỗi cạnh lưới đổi dấu cho 1 tứ giác */
function mesh(f, cell, lo, hi) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 1), at = (i, j, k) => (k * n[1] + j) * n[0] + i, F = new Float64Array(n[0] * n[1] * n[2]), V = [], id = new Map(), I = [];
  const B = 4, pt = (i, j, k) => [lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell];
  for (let c = 0; c < n[2]; c += B) for (let b = 0; b < n[1]; b += B) for (let a = 0; a < n[0]; a += B) {
    const d = f(pt(a + 1.5, b + 1.5, c + 1.5)), far = d > cell * 3.2;   // khối ở xa bề mặt thì khỏi tính từng điểm
    for (let k = c; k < Math.min(n[2], c + B); k++) for (let j = b; j < Math.min(n[1], b + B); j++) for (let i = a; i < Math.min(n[0], a + B); i++) F[at(i, j, k)] = far ? d : f(pt(i, j, k));
  }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const s = [0, 0, 0]; let c = 0;
    const edge = (a, b, pa, ax) => { const u = F[a], v = F[b]; if ((u < 0) !== (v < 0)) { const t = u / (u - v); for (let q = 0; q < 3; q++) s[q] += pa[q] + (q === ax ? t : 0); c++; } };
    for (let q = 0; q < 4; q++) {
      const a = q & 1, b = q >> 1;
      edge(at(i, j + a, k + b), at(i + 1, j + a, k + b), [0, a, b], 0); edge(at(i + a, j, k + b), at(i + a, j + 1, k + b), [a, 0, b], 1); edge(at(i + a, j + b, k), at(i + a, j + b, k + 1), [a, b, 0], 2);
    }
    if (c) { id.set(at(i, j, k), V.length); V.push([lo[0] + (i + s[0] / c) * cell, lo[1] + (j + s[1] / c) * cell, lo[2] + (k + s[2] / c) * cell]); }
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const inn = F[at(i, j, k)] < 0, quad = (o, a, b, c, d) => { const q = [a, b, c, d].map(x => id.get(x)), r = o ? q : q.reverse(); I.push([r[0], r[1], r[2]], [r[0], r[2], r[3]]); };
    if (inn !== F[at(i + 1, j, k)] < 0) quad(inn, at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k));
    if (inn !== F[at(i, j + 1, k)] < 0) quad(inn, at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1));
    if (inn !== F[at(i, j, k + 1)] < 0) quad(inn, at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k));
  }
  return { V, I };
}

/* Trả về Buffer GLB. scale/yaw/offset giả lập tỉ lệ, hướng, gốc toạ độ tuỳ ý; two: hai người; lying: nằm ngang; rig: kèm sẵn xương kiểu Mixamo */
export function makeBody(o = {}) {
  const f = body(o), { V, I } = mesh(f, o.cell ?? 0.023, [-0.85, -0.05, -0.32], [0.85, 2.0, 0.32]);
  const key = new Map(), P = [], N = [], T = [], X = [];
  const vert = (v, r) => {
    const k = v + r; if (key.has(k)) return key.get(k);   // đường nối giữa hai vùng màu tách đỉnh, giống seam UV thật
    const p = V[v], e = 0.004, g = [0, 1, 2].map(a => { const q = p.slice(), w = p.slice(); q[a] += e; w[a] -= e; return f(q) - f(w); }), l = Math.hypot(...g) || 1, c = CELL[r];
    P.push(...p); N.push(...g.map(x => x / l)); T.push(((c & 3) + 0.1 + 0.8 * clamp(p[0] * 0.5 + 0.5, 0, 1)) / 4, ((c >> 2) + 0.1 + 0.8 * clamp(p[1] / 2, 0, 1)) / 2);
    key.set(k, P.length / 3 - 1); return P.length / 3 - 1;
  };
  for (const t of I) { const m = [0, 1, 2].map(a => (V[t[0]][a] + V[t[1]][a] + V[t[2]][a]) / 3), r = region(m, o); X.push(...t.map(v => vert(v, r))); }

  const b = binBuilder(), n = P.length / 3, mm = a => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < a.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a[i]); hi[i % 3] = Math.max(hi[i % 3], a[i]); } return { min: lo, max: hi }; };
  const pa = Float32Array.from(P);
  const attributes = { POSITION: b.add(pa, { componentType: 5126, count: n, type: 'VEC3', ...mm(pa) }), NORMAL: b.add(Float32Array.from(N), { componentType: 5126, count: n, type: 'VEC3' }), TEXCOORD_0: b.add(Float32Array.from(T), { componentType: 5126, count: n, type: 'VEC2' }) };
  const indices = b.add(Uint32Array.from(X), { componentType: 5125, count: X.length, type: 'SCALAR' }), s = o.scale ?? 1, a = (o.yaw ?? 0) * Math.PI / 360;
  const rot = o.lying ? [Math.SQRT1_2, 0, 0, Math.SQRT1_2] : [0, Math.sin(a), 0, Math.cos(a)], off = o.offset || [0, 0, 0];
  const node = (dx = 0, extra) => ({ mesh: 0, rotation: rot, scale: [s, s, s], translation: [off[0] + dx * s, off[1], off[2]], ...extra });
  const json = { asset: { version: '2.0', generator: 'body-mau' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [node()] };
  if (o.two) { json.nodes.push(node(o.two)); json.scenes[0].nodes.push(1); }
  if (o.rig) {   // xương kiểu Mixamo, trọng số cứng theo đoạn xương gần nhất
    const A = (o.arm ?? 42) * Math.PI / 180, W = o.nu ? 0.165 : 0.185, J = [['Hips', -1, [0, 0.95, 0]], ['Spine', 0, [0, 1.02, 0]], ['Spine2', 1, [0, 1.25, 0]], ['Neck', 2, [0, 1.47, 0]], ['Head', 3, [0, 1.54, 0]]];
    for (const [nm, q] of [['Left', 1], ['Right', -1]]) {
      const at = t => [q * (W + Math.sin(A) * t), 1.42 - Math.cos(A) * t, 0.06 * t], c = J.length;
      J.push([nm + 'Shoulder', 2, [q * 0.06, 1.42, 0]], [nm + 'Arm', c, at(0)], [nm + 'ForeArm', c + 1, at(0.27)], [nm + 'Hand', c + 2, at(0.5)]);
      J.push([nm + 'UpLeg', 0, [q * 0.088, 0.9, 0]], [nm + 'Leg', c + 4, [q * 0.105, 0.47, 0.012]], [nm + 'Foot', c + 5, [q * 0.12, 0.08, 0]], [nm + 'ToeBase', c + 6, [q * 0.13, 0.03, 0.1]]);
    }
    const kids = J.map((_, i) => J.flatMap((q, k) => (q[1] === i ? [k] : []))), jt = new Uint8Array(n * 4), wt = new Float32Array(n * 4), ibm = new Float32Array(J.length * 16);
    for (let v = 0; v < n; v++) {
      let best = 0, bd = 9; const p = P.slice(v * 3, v * 3 + 3);
      J.forEach(([nm, , j], i) => { if (p[0] * j[0] < 0) return; const e = kids[i].length ? J[kids[i][0]][2] : j.map((x, c) => x + (nm === 'Head' ? [0, 0.3, 0] : [j[0] * 0.2, -0.08, 0.03])[c]), d = cap(p, j, e, 0, 0); if (d < bd) { bd = d; best = i; } });
      jt[v * 4] = best; wt[v * 4] = 1;
    }
    J.forEach(([nm, par, p], i) => { json.nodes.push({ name: 'mixamorig:' + nm, translation: p.map((x, c) => x - (par < 0 ? 0 : J[par][2][c])), children: kids[i].length ? kids[i].map(k => k + 1) : undefined }); ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1], i * 16); });
    attributes.JOINTS_0 = b.add(jt, { componentType: 5121, count: n, type: 'VEC4' }); attributes.WEIGHTS_0 = b.add(wt, { componentType: 5126, count: n, type: 'VEC4' });
    json.skins = [{ joints: J.map((_, i) => i + 1), inverseBindMatrices: b.add(ibm, { componentType: 5126, count: J.length, type: 'MAT4' }) }];
    json.nodes[0] = { mesh: 0, skin: 0 }; json.nodes.push({ name: 'Armature', rotation: rot, scale: [s, s, s], translation: off, children: [1] }); json.scenes[0].nodes = [0, json.nodes.length - 1];
  }
  const image = b.add(palette(o, o.texCell));
  Object.assign(json, {
    meshes: [{ primitives: [{ attributes, indices, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 1, ...(o.pbr && { metallicRoughnessTexture: { index: 1 } }) }, ...(o.pbr && { normalTexture: { index: 2 } }) }], textures: [], images: [],
    accessors: b.accessors, bufferViews: b.bufferViews
  });
  for (const v of [image, ...(o.pbr ? [b.add(palette({ flat: [0, 200, 0] }, o.texCell)), b.add(palette({ flat: [128, 128, 255] }, o.texCell))] : [])]) { json.textures.push({ source: json.images.length }); json.images.push({ bufferView: v, mimeType: 'image/png' }); }
  const bin = b.bin(); json.buffers = [{ byteLength: bin.length }];
  return writeGlb(json, bin);
}
