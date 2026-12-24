// Biến model chibi do AI tạo (GLB tĩnh, dang tay, đầu to nửa người) thành nhân vật có xương dùng chung động tác với public/js/human.js.
//   npm install --no-save meshoptimizer
//   node tools/chibi-ai.mjs _tripo/goc/khach-nam-goc.glb khach-nam   → public/models/khach-nam.bin
// Tuỳ chọn: --meshopt <file .js> --mat 9000 --xa 2600 --anh 1024
// Số đo khớp nằm trong KHOP, tính theo model cao 1 đơn vị, chân ở y = 0, mặt quay về +Z, tay trái ở +X.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readAccessor, readGlb, readImage } from './glb.mjs';
import { loangMau, nuongLai, raster, writePng } from './nuong-lai.mjs';
import { shrinkImage } from './rig-glb.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KHOP = {
  'khach-nam': {
    giua: 0.0135, co: [0.49, 0.015], hang: [0.068, 0.25, 0], goi: [0.08, 0.145, 0], nach: [0.124, 0.392],
    vai: [[0.1, 0.447, 0.004], [0.1, 0.45, 0]], khuyu: [[0.185, 0.434, 0.035], [0.185, 0.434, 0.015]], tay: [[0.262, 0.402, 0.112], [0.265, 0.386, 0.082]],
    ao: [0.24, 0.532], mat: { x: 0.0854, y: 0.652, r: 0.0315, lech: -0.0062 }, mieng: [0.556, 0.19], than: 1.75, dau: 0.76
  },
  /* Khách nữ: tay buông chéo xuống, tóc phủ qua vai, trong đầu còn vỏ và nhãn cầu bị che kín */
  'khach-nu': {
    giua: -0.0085, co: [0.418, 0.01], hang: [0.066, 0.2, 0], goi: [0.066, 0.122, 0], nach: [0.0945, 0.302],
    vai: [[0.082, 0.365, -0.002], [0.082, 0.365, -0.002]], khuyu: [[0.142, 0.302, -0.009], [0.142, 0.302, -0.009]], tay: [[0.205, 0.235, -0.006], [0.205, 0.235, -0.006]],
    ao: [0.19, 0.43], coAo: 0.45, gauAo: 0.42, xoay: 80, mat: { x: 0.124, y: 0.611, r: 0.044, lech: 0.0138 }, mieng: [0.503, 0.245], than: 1.92, dau: 0.505,
    khuat: true, duoiAo: [0.16, 0.25], lungQuan: 0.1, eo: [0.82, 0.84], chanDai: 1.2, nuong: true, xuoi: 0.65, cai: [0.73, 0.68, 0], chan: 0.25, day: 0.155, spAo: [0.2, 0.3], spDa: [0.22, 0.27], vungChan: 0.2035, tamDau: 0.63, vaiQuan: [0.09, 0.2], dui: 0.06,
    toc: [0.36, 70], may: [0.09, 0.685, 0.2, 0.735]
  }
};
const CHUNG = { cai: [0, 1, 0], chan: 0.3, day: 0.19, spAo: [0.25, 0.37], spDa: [0.27, 0.33], vungChan: 0.245, tamDau: 0.59, eo: [1, 1], chanDai: 1, vaiQuan: [0.13, 0.24], dui: 0.065 };

/* ---------- Toán ---------- */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), norm = a => a.map(v => v / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qInv = q => [-q[0], -q[1], -q[2], q[3]], qAxis = (a, t) => [...a.map(v => v * Math.sin(t / 2)), Math.cos(t / 2)], qRot = (q, v) => { const t = cross(q, v).map(x => x * 2), c = cross(q, t); return v.map((x, i) => x + q[3] * t[i] + c[i]); };
const qTo = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [...c, w].map(v => v / l); }, DOWN = [0, -1, 0];

/* PNG 8 bit không xen kẽ → { w, h, k, px } */
function png(b) {
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), k = { 2: 3, 6: 4 }[b[25]], z = []; if (b[24] !== 8 || !k || b[28]) throw new Error('Ảnh màu phải là PNG RGB/RGBA 8 bit');
  for (let p = 8; p + 12 <= b.length;) { const n = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') z.push(b.subarray(p + 8, p + 8 + n)); p += n + 12; }
  const s = zlib.inflateSync(Buffer.concat(z)), px = new Uint8Array(w * h * k), L = w * k;
  for (let y = 0; y < h; y++) for (let f = s[y * (L + 1)], x = 0; x < L; x++) {
    const a = x >= k ? px[y * L + x - k] : 0, u = y ? px[(y - 1) * L + x] : 0, c = x >= k && y ? px[(y - 1) * L + x - k] : 0, q = a + u - c, d = [Math.abs(q - a), Math.abs(q - u), Math.abs(q - c)];
    px[y * L + x] = s[y * (L + 1) + 1 + x] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (d[0] <= d[1] && d[0] <= d[2] ? a : d[1] <= d[2] ? u : c) : 0);
  }
  return { w, h, k, px };
}

/* Bỏ các mặt nằm khuất hẳn bên trong: nhìn từ 64 hướng, mặt nào không lộ ra ở hướng nào thì bỏ */
function boKhuat(pos, idx, giu, bo, gan) {
  const F = idx.length / 3, B = [[0.11, 0.11], [0.44, 0.11], [0.77, 0.11], [0.11, 0.44], [0.44, 0.44], [0.11, 0.77]], k = B.length, pt = new Float32Array(F * k * 3), nr = new Float32Array(F * 3), seen = new Uint8Array(F), W = 640, zb = new Float32Array(W * W), n = 64;
  for (let f = 0; f < F; f++) {
    const [a, b, c] = [0, 1, 2].map(j => [0, 1, 2].map(d => pos[idx[f * 3 + j] * 3 + d])), e = sub(b, a), g = sub(c, a); nr.set(norm(cross(e, g)), f * 3);
    B.forEach(([i, j], q) => pt.set(a.map((v, d) => v + e[d] * i + g[d] * j), (f * k + q) * 3));
  }
  for (let d = 0; d < n; d++) {
    const y = 1 - 2 * (d + 0.5) / n, r = Math.sqrt(1 - y * y), t = Math.PI * (3 - Math.sqrt(5)) * d, D = [Math.cos(t) * r, y, Math.sin(t) * r], u = norm(cross(D, [0, 1, 0.01])), v = cross(u, D), cell = i => {
      const x = pt[i], Y = pt[i + 1] - 0.5, z = pt[i + 2]; return [((x * u[0] + Y * u[1] + z * u[2] + 0.75) / 1.5 * W | 0) + W * ((x * v[0] + Y * v[1] + z * v[2] + 0.75) / 1.5 * W | 0), x * D[0] + Y * D[1] + z * D[2]]; };
    zb.fill(-9); for (let i = 0; i < pt.length; i += 3) { const [c, z] = cell(i); if (z > zb[c]) zb[c] = z; }
    for (const w of [1, W]) { const z0 = zb.slice(); for (let i = w; i < zb.length - w; i++) zb[i] = Math.max(z0[i - w], z0[i], z0[i + w]); }   // bịt lỗ kim giữa các điểm rải, không thì nhìn lọt vào trong
    for (let f = 0; f < F; f++) if (!seen[f]) { const co = nr[f * 3] * D[0] + nr[f * 3 + 1] * D[1] + nr[f * 3 + 2] * D[2]; if (co < 0.4) continue; const du = Math.min(0.0016 + 0.0026 * Math.sqrt(1 - co * co) / co, 0.003 / co);   // nhìn càng thẳng càng khắt khe, để lớp da sát dưới vải không lọt
      for (let q = 0; q < k; q++) { const [c, z] = cell((f * k + q) * 3); if (z > zb[c] - du) { seen[f] = 1; break; } } }
  }
  if (giu) for (let f = 0; f < F; f++) if (!seen[f] && giu([0, 1, 2].map(j => idx[f * 3 + j]), nr.subarray(f * 3, f * 3 + 3))) seen[f] = 1;
  /* Loang thêm vài vòng theo cùng một lớp vỏ cho kín kẽ nách, nếp cổ áo, kẽ ngón tay */
  const id = new Map(), V = Int32Array.from(idx, v => { const k = Math.round(pos[v * 3] * 1e5) + '_' + Math.round(pos[v * 3 + 1] * 1e5) + '_' + Math.round(pos[v * 3 + 2] * 1e5); let i = id.get(k); if (i === undefined) id.set(k, i = id.size); return i; }), H = new Float32Array(id.size * 3), co = new Uint8Array(id.size);
  const them = f => { for (let j = 0; j < 3; j++) { const v = V[f * 3 + j]; co[v] = 1; for (let d = 0; d < 3; d++) H[v * 3 + d] += nr[f * 3 + d]; } }; for (let f = 0; f < F; f++) if (seen[f]) them(f);
  for (let it = 0; it < 5; it++) { const L = []; for (let f = 0; f < F; f++) if (!seen[f]) { let c = 0, d = 0; for (let j = 0; j < 3; j++) { const v = V[f * 3 + j]; if (co[v]) { c++; d += (H[v * 3] * nr[f * 3] + H[v * 3 + 1] * nr[f * 3 + 1] + H[v * 3 + 2] * nr[f * 3 + 2]) / (Math.hypot(H[v * 3], H[v * 3 + 1], H[v * 3 + 2]) || 1); } } if (c > 1 && d / c > 0.35 && !(gan && gan([0, 1, 2].map(j => idx[f * 3 + j])))) L.push(f); } for (const f of L) { seen[f] = 1; them(f); } }
  const out = []; for (let f = 0; f < F; f++) if (seen[f] && !(bo && bo([0, 1, 2].map(j => idx[f * 3 + j])))) out.push(idx[f * 3], idx[f * 3 + 1], idx[f * 3 + 2]);
  console.log(`  bỏ mặt khuất: ${F} → ${out.length / 3}`); return Uint32Array.from(out);
}

export async function build(buf, K, o) {
  K = { ...CHUNG, ...K };
  const g = readGlb(buf), prim = g.json.meshes[0].primitives[0], at = prim.attributes; let idx = Uint32Array.from(readAccessor(g, prim.indices)); let pos = Float32Array.from(readAccessor(g, at.POSITION)), uv = Float32Array.from(readAccessor(g, at.TEXCOORD_0)), nor = Float32Array.from(readAccessor(g, at.NORMAL));
  if (g.json.meshes.length > 1 || g.json.meshes[0].primitives.length > 1) throw new Error('Chỉ nhận GLB có đúng một lưới');
  let y0 = Infinity, y1 = -Infinity; for (let i = 1; i < pos.length; i += 3) { y0 = Math.min(y0, pos[i]); y1 = Math.max(y1, pos[i]); }
  for (let i = 0; i < pos.length; i += 3) { pos[i] = pos[i] / (y1 - y0) - K.giua; pos[i + 1] = (pos[i + 1] - y0) / (y1 - y0); pos[i + 2] /= y1 - y0; }

  /* ---------- 1. Giảm lưới, giữ đường nối ảnh màu ---------- */
  const { MeshoptSimplifier: MS } = await import(o.meshopt ? pathToFileURL(path.resolve(o.meshopt)).href : 'meshoptimizer'); await MS.ready;
  let img = png(readImage(g, g.json.materials[prim.material].pbrMetallicRoughness.baseColorTexture.index).bytes), anh = readImage(g, g.json.materials[prim.material].pbrMetallicRoughness.baseColorTexture.index), giam = true;
  if (K.khuat) {
    const giua = T => [0, 1, 2].map(c => (pos[T[0] * 3 + c] + pos[T[1] * 3 + c] + pos[T[2] * 3 + c]) / 3), mau = T => { const [u, v] = [0, 1].map(c => (uv[T[0] * 2 + c] + uv[T[1] * 2 + c] + uv[T[2] * 2 + c]) / 3), q = (Math.min(img.h - 1, Math.floor(v * img.h)) * img.w + Math.min(img.w - 1, Math.floor(u * img.w))) * img.k; return img.px.subarray(q, q + 3); };
    idx = boKhuat(pos, idx, (T, d) => { const [x, y, z] = giua(T), [a, b] = K.duoiAo, c = mau(T); return y > a && y < b && Math.abs(x) < 0.125 && d[0] * x + d[2] * (z - 0.01) > 0 && c[2] > c[0] * 1.2; },   // cạp quần dưới gấu áo: lúc ngồi đùi đưa lên là lộ ra, phải giữ lớp ngoài
      T => { const [x, y] = giua(T), c = mau(T); return y > K.lungQuan && y < 0.36 && Math.abs(x) < (y < K.duoiAo[1] ? 0.125 : 0.085) && c[0] > c[2] * 1.2 && c[1] > c[0] * 0.55; },
      T => { const [x, y, z] = giua(T), m = K.mat; return z > 0.1 && Math.min(Math.hypot(x - m.lech - m.x, y - m.y), Math.hypot(x - m.lech + m.x, y - m.y)) < m.r * 2.2; });   // không loang vào hốc mắt   // da nằm dưới quần áo thì không bao giờ thấy
  }
  if (K.nuong) { const R = nuongLai(MS, { pos, nor, uv, idx }, img, { mat: o.mat, size: o.anh, say: t => console.log('  ' + t) }); ({ pos, nor, uv, idx, img } = R); anh = { mime: 'image/png', bytes: R.png }; giam = false; }
  const A = new Float32Array(pos.length / 3 * 5); for (let i = 0; i < pos.length / 3; i++) A.set([uv[i * 2], uv[i * 2 + 1], nor[i * 3] * 0.3, nor[i * 3 + 1] * 0.3, nor[i * 3 + 2] * 0.3], i * 5);
  const less = (I, n, f) => MS.simplifyWithAttributes(I, pos, 3, A, 5, [5, 5, 1, 1, 1], null, n * 3, 1, f)[0].slice(), hi = giam ? less(idx, o.mat, ['Prune']) : idx, lo = less(hi, o.xa, []);
  const id = new Map(), keep = []; for (const v of hi) if (!id.has(v)) { id.set(v, keep.length); keep.push(v); } const n = keep.length, I = [hi, lo].map(L => Uint16Array.from(L, v => id.get(v)));
  const P = keep.map(v => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]), N = keep.map(v => norm([nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]])), T = keep.map(v => [uv[v * 2], uv[v * 2 + 1]]);

  /* ---------- 2. Khớp ---------- */
  const cao = y => y < K.hang[1] ? y * K.chanDai : y + K.hang[1] * (K.chanDai - 1);   // kéo dài chân
  const S = [1, -1], mir = (p, s) => [p[0] * s, p[1], p[2]], neck = [0, cao(K.co[0]), K.co[1]], k = K.than, big = (p, h) => add(neck.map(v => v * k), sub(p, neck), k * (1 - h * (1 - K.dau)));   // thân phóng to, đầu phóng ít hơn
  const arm = S.map((s, i) => { const a = mir(K.vai[i], s), e = mir(K.khuyu[i], s), t = mir(K.tay[i], s); return { a, e, t, u: norm(sub(e, a)), f: norm(sub(t, e)), L: len(sub(t, e)) }; });

  /* ---------- 3. Trọng số ---------- */
  const col = T.map(([u, v]) => { const j = (Math.min(img.h - 1, Math.floor(v * img.h)) * img.w + Math.min(img.w - 1, Math.floor(u * img.w))) * img.k; return [img.px[j], img.px[j + 1], img.px[j + 2]]; });

  /* Mặt: san phẳng hốc mắt (mắt vẽ trong shader), hướng sáng gần như khối tròn để đèn trên cao không làm mặt tối lem */
  const E = K.mat, eyeR = p => Math.min(...S.map(s => Math.hypot(p[0] - E.lech - s * E.x, p[1] - E.y))) / E.r;
  const daMat = A => {   // lưới thưa ít đỉnh quanh mắt: rải điểm dày trên mặt tam giác, chỉ giữ điểm màu da → [vị trí, màu]
    const L = []; for (let t = 0; t < I[0].length; t += 3) { const v = [I[0][t], I[0][t + 1], I[0][t + 2]]; if (A[v[0]][2] < 0.1 || Math.min(...v.map(i => eyeR(A[i]))) > 3) continue; for (let i = 0; i < 6; i++) for (let j = 0; j < 6 - i; j++) { const a = (i + 0.33) / 6, b = (j + 0.33) / 6, k = [1 - a - b, a, b], f = (M, c) => k.reduce((s, x, q) => s + x * M[v[q]][c], 0), q = (Math.floor(f(T, 1) * img.h) * img.w + Math.floor(f(T, 0) * img.w)) * img.k, c = [img.px[q], img.px[q + 1], img.px[q + 2]]; if (c[0] > 150 && c[0] > c[2] * 1.2) L.push([[f(A, 0), f(A, 1), f(A, 2)], c]); } }
    return L;
  };
  const mauDa = K.nuong ? daMat(P).map(x => x[0]) : null;
  for (const s of S) {
    const cx = E.lech + s * E.x, f = p => { const x = (p[0] - cx) / E.r, y = (p[1] - E.y) / E.r; return [1, x, y, x * x, x * y, y * y]; }, near = p => Math.hypot(p[0] - cx, p[1] - E.y) / E.r; let M = Array.from({ length: 6 }, () => new Array(7).fill(0));
    if (!mauDa) for (let i = 0; i < pos.length; i += 3) { const p = [pos[i], pos[i + 1], pos[i + 2]], r = near(p); if (r > 1.4 && r < 2.1 && p[2] > 0.12 && nor[i + 2] > 0.3) { const v = f(p); for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) M[a][b] += v[a] * v[b]; M[a][6] += v[a] * p[2]; } } }
    const giai = () => { for (let a = 0; a < 6; a++) { let b = a; for (let c = a; c < 6; c++) if (Math.abs(M[c][a]) > Math.abs(M[b][a])) b = c; [M[a], M[b]] = [M[b], M[a]]; for (let c = 0; c < 6; c++) if (c !== a) { const t = M[c][a] / M[a][a]; for (let d = a; d < 7; d++) M[c][d] -= t * M[a][d]; } } };
    if (mauDa) { let L = mauDa.filter(p => { const r = near(p); return r > 1.35 && r < 2.3 && p[2] > 0.12; });   // khớp nhiều lần, mỗi lần bỏ điểm lệch xa mặt cong
      for (const lim of [0.02, 0.008, 0.004, 0.004]) { M = Array.from({ length: 6 }, () => new Array(7).fill(0)); for (const p of L) { const v = f(p); for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) M[a][b] += v[a] * v[b]; M[a][6] += v[a] * p[2]; } } giai(); const e = L.filter(p => Math.abs(f(p).reduce((t, v, a) => t + v * M[a][6] / M[a][a], 0) - p[2]) < lim); if (e.length < 60) break; L = e; }
      console.log(`  hốc mắt ${s > 0 ? 'trái' : 'phải'}: ${L.length} điểm da`); } else giai();
    P.forEach(p => { const r = near(p); if (r < 1.5 && p[2] > 0.15) { const z = f(p).reduce((t, v, a) => t + v * M[a][6] / M[a][a], 0) + 0.004 * Math.max(0, 1 - r * r); p[2] += (z - p[2]) * (1 - step(1.2, 1.5, r)); } });
  }
  P.forEach((p, i) => { const c = col[i], eye = p[2] > 0.13 && eyeR(p) < 1.6; if (p[1] > K.ao[1] && (eye || (c[0] > c[2] * 1.35 && c[0] > 110))) N[i] = norm(add(N[i], sub(norm([p[0] * 0.9, p[1] - K.tamDau, p[2] + 0.07]), N[i]), (eye ? 0.95 : 0.62) * step(0.02, 0.12, p[2]))); });

  const B = ['pelvis', 'thL', 'thR', 'shL', 'shR', 'spine', 'upL', 'upR', 'elL', 'elR', 'hthL', 'hthR', 'hshL', 'hshR', 'hupL', 'hupR', 'helL', 'helR', 'head', 'fgL', 'fgR'], bi = Object.fromEntries(B.map((b, i) => [b, i])), nB = B.length;
  const key = new Map(), of = P.map(p => { const q = p.map(v => Math.round(v * 1e5)).join(); if (!key.has(q)) key.set(q, key.size); return key.get(q); }), m = key.size;
  const Q = new Array(m), ao = new Uint8Array(m), w = new Float64Array(m * nB);
  P.forEach((p, i) => { Q[of[i]] = p; const c = col[i]; if (p[1] > K.ao[0] && p[1] < K.ao[1] && Math.min(...c) > Math.max(...c) * 0.72 && Math.max(...c) > 95) ao[of[i]] = 1; });
  const nb = Array.from({ length: m }, () => new Set()); for (let t = 0; t < I[0].length; t += 3) for (let c = 0; c < 3; c++) { const a = of[I[0][t + c]], b = of[I[0][t + (c + 1) % 3]]; if (a !== b) { nb[a].add(b); nb[b].add(a); } }
  let toc = new Uint8Array(m); const vung = new Int8Array(m);   // tóc: theo màu ảnh, lấy đa số quanh mỗi đỉnh cho hết đốm
  if (K.toc) {
    const den = new Float32Array(m), dem = new Float32Array(m); P.forEach((p, i) => { dem[of[i]]++; den[of[i]] += Math.max(...col[i]) < K.toc[1] ? 1 : 0; });
    toc = Uint8Array.from(den, (v, q) => v * 2 >= dem[q] ? 1 : 0);
    for (let it = 0; it < 2; it++) { const src = toc.slice(); nb.forEach((s, q) => { let t = src[q]; for (const j of s) t += src[j]; toc[q] = t * 2 > s.size + 1 ? 1 : 0; }); }
    Q.forEach((p, q) => { const [x0, a0, x1, a1] = K.may; if (p[1] < K.toc[0] || (p[2] > 0.12 && (eyeR(p) < 1.7 || (p[0] > x0 && p[0] < x1 && p[1] > a0 && p[1] < a1)))) toc[q] = 0; if (toc[q]) ao[q] = 0; });
    P.forEach((p, i) => { const c = col[i]; if (!toc[of[i]] && p[1] > K.ao[0] && p[1] < K.coAo && Math.min(...c) > Math.max(...c) * 0.72 && Math.max(...c) > 95) ao[of[i]] = 1; });
    for (let it = 0; it < 5; it++) { const src = ao.slice(); nb.forEach((s, q) => { if (toc[q] || Q[q][1] < K.ao[0] - 0.03 || Q[q][1] > K.coAo) return; let t = src[q]; for (const j of s) t += src[j]; ao[q] = t * 2 > s.size + 1 ? 1 : 0; }); }   // áo và quần là hai mảnh rời: lấy đa số để cạp quần không lẫn vào áo
  }
  Q.forEach((p, q) => {
    const put = (b, x) => (w[q * nB + bi[b]] += x), r = p[0] > 0 ? 0 : 1, n = 'LR'[r], M = arm[r], x = Math.abs(p[0]); let rest = 1;
    const tren = p[1] - K.nach[1], canh = x - K.nach[0] + (tren < 0 ? K.xuoi * tren : 0.22 * tren);   // tay buông xuôi: mặt phẳng tách tay khỏi thân đi qua nách
    vung[q] = toc[q] || (p[1] > K.ao[1] && !(K.toc && ao[q])) ? 0 : p[1] > K.vungChan || (K.toc && ao[q]) ? 60 : 120; if (toc[q] && [...nb[q]].every(j => toc[j])) vung[q] = -60;   // vùng: -60 chắc chắn là tóc, 0 đầu, 60 thân + tay, 120 chân
    if (toc[q]) return put('head', 1);
    if (K.xuoi ? p[1] < K.co[0] && canh > (tren < 0 ? 0 : -0.022) : p[1] > 0.3 && p[1] < 0.505 && (x > K.nach[0] || tren > 0)) {
      if (K.xuoi) vung[q] = 60;
      const a = K.xuoi ? (tren < 0 ? 1 : step(-0.022, 0.022, canh)) : step(-0.012, 0.05, dot(sub(p, M.a), M.u)), e = step(-0.034, 0.034, dot(sub(p, M.e), norm(add(M.u, M.f)))), t = dot(sub(p, M.e), M.f) / M.L, up = dot(sub(sub(p, M.e), M.f.map(v => v * t * M.L)), mir(K.cai, S[r])), f = up > 0.03 ? 0 : step(1.05, 1.35, t);
      put('up' + n, a * (1 - e)); put('el' + n, a * e * (1 - f)); put('fg' + n, a * e * f); rest -= a;
    } else if (!ao[q] && p[1] < K.chan) {
      const leg = 1 - step(-0.03, 0.03, p[1] - K.hang[1] + 0.25 * p[2]), mid = p[1] < K.day ? 1 : 0.5 + 0.5 * step(0, 0.03, x), kn = 1 - step(-0.03, 0.03, p[1] - K.goi[1]);
      put('th' + n, leg * mid * (1 - kn)); put('sh' + n, leg * mid * kn); put('th' + 'RL'[r], leg * (1 - mid)); rest -= leg;
    }
    const h = ao[q] ? 0 : step(K.co[0] - 0.025, K.co[0] + 0.01, p[1]), sp = step(...(ao[q] ? K.spAo : K.spDa), p[1]);
    put('head', rest * h); put('spine', rest * (1 - h) * sp); put('pelvis', rest * (1 - h) * (1 - sp));
  });
  for (let it = 0; it < 3; it++) { const src = w.slice(); nb.forEach((s, q) => { if (s.size) for (let b = 0; b < nB; b++) { let t = 0; for (const j of s) t += src[j * nB + b]; w[q * nB + b] = 0.5 * src[q * nB + b] + 0.5 * t / s.size; } }); }
  Q.forEach((p, q) => {   // đầu cứng một khối, cổ áo không đi theo đầu
    if ((p[1] > K.ao[1] && !(K.toc && ao[q])) || toc[q]) for (let b = 0; b < nB; b++) w[q * nB + b] = b === bi.head ? 1 : 0;
    else if (ao[q]) { w[q * nB + bi.spine] += w[q * nB + bi.head]; w[q * nB + bi.head] = 0; for (const t of ['thL', 'thR']) { w[q * nB + bi.pelvis] += w[q * nB + bi[t]]; w[q * nB + bi[t]] = 0; }
      if (K.gauAo) { const v = K.gauAo * (1 - step(0.2, 0.29, p[1])) * step(-0.01, 0.05, p[2]) * w[q * nB + bi.pelvis], tr = step(-0.04, 0.04, p[0]); w[q * nB + bi.pelvis] -= v; w[q * nB + bi.thL] += v * tr; w[q * nB + bi.thR] += v * (1 - tr); } }   // gấu áo trước đưa theo đùi một phần để ngồi không bị đùi xuyên áo
    for (const n of 'LR') for (const [a, c, h] of [['pelvis', 'th' + n, 'hth' + n], ['th' + n, 'sh' + n, 'hsh' + n], ['spine', 'up' + n, 'hup' + n], ['up' + n, 'el' + n, 'hel' + n]]) {   // phần pha chuyển qua xương nửa góc
      const u = w[q * nB + bi[a]], v = w[q * nB + bi[c]], t = u + v; if (u <= 0 || v <= 0) continue; const x = v / t;
      w[q * nB + bi[a]] = t * Math.max(0, 1 - 2 * x); w[q * nB + bi[c]] = t * Math.max(0, 2 * x - 1); w[q * nB + bi[h]] += t * (1 - Math.abs(2 * x - 1));
    }
  });

  if (K.nuong) {   // dọn ảnh: áo một màu trắng, chỗ khác không có gì màu trắng (tròng mắt vẽ trong shader)
    const co = new Uint8Array(img.w * img.h).fill(1);
    for (const lop of [0, 1]) for (let t = 0; t < I[0].length; t += 3) {
      const v = [I[0][t], I[0][t + 1], I[0][t + 2]], ca = v.every(i => ao[of[i]]); if (lop ? !ca : v.some(i => ao[of[i]])) continue;
      raster(v.map(i => [T[i][0] * img.w, T[i][1] * img.h]), (x, y) => { if (x < 0 || y < 0 || x >= img.w || y >= img.h) return; const q = (y * img.w + x) * 3, [a, b, c] = img.px.subarray(q, q + 3), min = Math.min(a, b, c), max = Math.max(a, b, c); if (lop) { if (min < 200) img.px.set([226, 226, 226], q); } else if (min > max * 0.76 && max > 100) co[q / 3] = 0; }, 1.2);
    }
    loangMau(img.px, co, img.w, 12);
    anh.bytes = writePng(img.w, img.h, img.px);
  }

  /* ---------- 4. Tư thế gốc: tay đang dang ngang coi là đã xoay khỏi tư thế buông thẳng, lòng bàn tay quay vào đùi ---------- */
  const thon = p => [p[0] * K.eo[0], cao(p[1]), K.co[1] + (p[2] - K.co[1]) * K.eo[1]], arm2 = arm.map(M => { const [a, e, t] = [M.a, M.e, M.t].map(thon); return { a, e, t, u: norm(sub(e, a)), f: norm(sub(t, e)), L: len(sub(t, e)) }; });   // thân thon lại theo K.eo
  const bone = arm2.map((M, i) => {
    const up = qTo(DOWN, M.u), fl = qTo(DOWN, M.f), n = 'LR'[i], palm = Q.filter((p, q) => w[q * nB + bi['fg' + n]] > 0.5).map(p => qRot(qInv(fl), sub(thon(p), M.e)));
    let xx = 0, xz = 0, zz = 0; const c = palm.reduce((a, p) => add(a, p), [0, 0, 0]).map(v => v / palm.length); for (const p of palm) { const x = p[0] - c[0], z = p[2] - c[2]; xx += x * x; xz += x * z; zz += z * z; }
    const wide = 0.5 * Math.atan2(2 * xz, xx - zz), s = S[i]; let roll = -(wide + Math.PI / 2); while (roll > Math.PI / 2) roll -= Math.PI; while (roll < -Math.PI / 2) roll += Math.PI; if (K.xoay) roll = -s * K.xoay * Math.PI / 180;   // phương rộng của bàn tay về trục Z
    return { up, el: qMul(fl, qAxis([0, 1, 0], -roll)), roll: Math.round(roll * 180 / Math.PI), s };
  });
  const gon = (p, h) => [p[0] * (h + (1 - h) * K.eo[0]), cao(p[1]), K.co[1] + (p[2] - K.co[1]) * (h + (1 - h) * K.eo[1])], j = p => big(gon(p, 0), 0), hip = S.map(s => mir(K.hang, s)), knee = S.map(s => mir(K.goi, s)), f4 = a => a.map(v => +v.toFixed(5)), pel = [0, K.hang[1] + 0.04 / k, 0], spn = [0, K.hang[1] + 0.06 / k, 0];

  /* ---------- 5. Ghi ---------- */
  const out = P.map((p, i) => { const q = of[i]; const h = w[q * nB + bi.head]; return big(gon(p, h), h); }), lo3 = [0, 1, 2].map(c => Math.min(...out.map(p => p[c]))), size = Math.max(...[0, 1, 2].map(c => Math.max(...out.map(p => p[c])) - lo3[c]));
  const qp = new Uint16Array(n * 3), qn = new Int8Array(n * 4), qu = new Uint16Array(n * 2), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const q = of[i], r = Array.from({ length: nB }, (_, b) => [w[q * nB + b], b]).sort((a, b) => b[0] - a[0]).slice(0, 4), t = r.reduce((a, x) => a + x[0], 0); let left = 255;
    for (let c = 3; c > 0; c--) { const v = Math.round(r[c][0] / t * 255); si[i * 4 + c] = v ? r[c][1] : 0; sw[i * 4 + c] = v; left -= v; } si[i * 4] = r[0][1]; sw[i * 4] = left;
    for (let c = 0; c < 3; c++) { qp[i * 3 + c] = Math.round((out[i][c] - lo3[c]) / size * 65535); qn[i * 4 + c] = Math.round(N[i][c] * 127); }
    qn[i * 4 + 3] = vung[q];
    qu[i * 2] = Math.round(clamp(T[i][0], 0, 1) * 65535); qu[i * 2 + 1] = Math.round(clamp(T[i][1], 0, 1) * 65535);
  }
  const avg = f => { const c = col.filter((_, i) => f(P[i], col[i], of[i])); return c.length ? [0, 1, 2].map(z => c.map(v => v[z]).sort((a, b) => a - b)[c.length >> 1]) : [128, 128, 128]; };
  const vanh = () => { const L = daMat(P).filter(([p, c]) => { const r = eyeR(p); return r > 1.65 && r < 2 && p[1] > E.y - 0.01 && c[1] > 110; }).map(x => x[1]); return [0, 1, 2].map(z => L.map(c => c[z]).sort((a, b) => a - b)[L.length >> 1]); };
  const pic = shrinkImage(anh, s => console.log('  ' + s), o.anh), head = out.filter((_, i) => P[i][1] > K.ao[1] || toc[of[i]]);
  const meta = {
    v: 1, n, hi: I[0].length, lo: I[1].length, min: f4(lo3), size, bones: B, anh: { mime: pic.mime, bytes: pic.bytes.length },
    pelvis: f4(j(pel)), spine: f4(sub(j(spn), j(pel))), hang: hip.map(p => f4(sub(j(p), j(pel)))), goi: hip.map((p, i) => f4(sub(j(knee[i]), j(p)))), dau: f4(sub(j(neck), j(spn))),
    vai: arm2.map(M => f4(sub(big(M.a, 0), j(spn)))), khuyu: arm2.map(M => +(len(sub(M.e, M.a)) * k).toFixed(5)), tay: arm2.map(M => +(M.L * k).toFixed(5)), qVai: bone.map(b => f4(b.up)), qKhuyu: bone.map(b => f4(qMul(qInv(b.up), b.el))), ngon: +(arm2[0].L * k * 1.15).toFixed(5),
    dui: +(K.dui * k).toFixed(4), dinh: +(Math.max(...head.map(p => p[1])) - neck[1] * k).toFixed(4), nua: +(Math.max(...(K.toc ? head.filter(p => p[1] > big([0, cao(E.y + 0.12), 0], 1)[1]) : head).map(p => Math.abs(p[0])))).toFixed(4), giuaDau: +((Math.max(...head.map(p => p[2])) + Math.min(...head.map(p => p[2]))) / 2 - neck[2] * k).toFixed(4),
    mieng: f4(sub(big([0, cao(K.mieng[0]), K.mieng[1]], 1), neck.map(v => v * k))), ...(K.toc && { tocVe: 1 }), mat: { x: +(E.x * k * K.dau).toFixed(4), y: +big([0, cao(E.y), 0], 1)[1].toFixed(4), r: +(E.r * k * K.dau).toFixed(4), lech: +(E.lech * k * K.dau).toFixed(4) },
    mau: { quanhMat: K.nuong ? vanh() : avg((p, c) => { const r = eyeR(p); return p[2] > 0.13 && r > 1.4 && r < 1.9 && p[1] > E.y - 0.02 && c[0] > 150; }), da: avg((p, c) => p[1] > 0.56 && c[0] > c[2] * 1.5 && c[0] > 150 && c[1] > 90), quan: avg((p, c, q) => p[1] < K.vaiQuan[1] && p[1] > K.vaiQuan[0] && c[2] > c[0]), toc: avg((p, c) => p[1] > 0.88) }
  };
  const H = Buffer.from(JSON.stringify(meta)), pad = Buffer.alloc((4 - (H.length % 4)) % 4, 32), L = Buffer.alloc(4); L.writeUInt32LE(H.length + pad.length);
  const raw = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); return Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]); };
  return { bin: Buffer.concat([L, H, pad, raw(qp), raw(qn), raw(qu), raw(si), raw(sw), raw(I[0]), raw(I[1]), pic.bytes]), meta, roll: bone.map(b => b.roll), ao: ao.reduce((a, b) => a + b, 0) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), o = { mat: 9000, xa: 2600, anh: 1024 }, f = []; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const v = a[++i]; o[a[i - 1].slice(2)] = Number(v) || v; } else f.push(a[i]);
  if (!KHOP[f[1]]) { console.error('Cách dùng: node tools/chibi-ai.mjs <file.glb> <' + Object.keys(KHOP).join('|') + '>'); process.exit(1); }
  const r = await build(fs.readFileSync(f[0]), KHOP[f[1]], o), to = path.join(root, 'public', 'models', f[1] + '.bin'); fs.writeFileSync(to, r.bin);
  const { bones, ...m } = r.meta; console.log(`${path.relative(root, to)}: ${(r.bin.length / 1024).toFixed(0)} KB, ${m.hi / 3} mặt gần, ${m.lo / 3} mặt xa, ${m.n} đỉnh, ảnh ${(m.anh.bytes / 1024).toFixed(0)} KB, xoay lòng bàn tay ${r.roll.join('° / ')}°, ${r.ao} đỉnh áo`); console.log(JSON.stringify(m));
}
