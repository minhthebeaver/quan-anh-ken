// Biến model GLB tĩnh (Tripo AI, đứng thẳng tư thế chữ T hoặc chữ A) thành nhân vật có xương cho game.
//   node tools/rig-glb.mjs                      → làm hết các file trong _tripo/
//   node tools/rig-glb.mjs _tripo/khach-nam.glb → public/models/khach-nam.glb
// Tuỳ chọn: --quay 180 (mặt đang quay ngược)  --truc z (model nằm vì trục đứng là Z)  --cao 1.83  --anh 1024  --ra <thư mục>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RigError, binBuilder, loadScene, readGlb, readImage, writeGlb } from './glb.mjs';
export { RigError };

/* Thứ tự xương cố định, public/js/glbchar.js dựa vào thứ tự này:
   0 là đầu (đỏ mặt khi phê), 1..14 là vùng có thể là áo (đổi màu áo), còn lại là tay chân.
   Xương "H" là xương nửa góc ở khớp gập mạnh, giữ cho khuỷu, gối, vai, háng không bị bẹp. */
export const BONES = ['head', 'spine', 'shH_L', 'shH_R', 'up_L', 'up_R', 'elH_L', 'elH_R', 'pelvis', 'hipH_L', 'hipH_R', 'th_L', 'th_R', 'el_L', 'el_R', 'knH_L', 'knH_R', 'sh_L', 'sh_R', 'ft_L', 'ft_R', 'fg_L', 'fg_R'];
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const PARENT = { head: 'spine', spine: 'pelvis', shH: 'spine', up: 'spine', elH: 'up', el: 'up', fg: 'el', hipH: 'pelvis', th: 'pelvis', knH: 'th', sh: 'th', ft: 'sh' };
const parentOf = n => { const [k, s] = n.split('_'), p = PARENT[k]; return p && (B[p] === undefined ? `${p}_${s}` : p); };
const HALF = ['L', 'R'].flatMap(s => [['spine', `up_${s}`, `shH_${s}`], [`up_${s}`, `el_${s}`, `elH_${s}`], ['pelvis', `th_${s}`, `hipH_${s}`], [`th_${s}`, `sh_${s}`, `knH_${s}`]]).map(t => t.map(n => B[n]));

/* ---------- Toán ---------- */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), rad = d => d * Math.PI / 180;
const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const qAxis = (a, t) => [...a.map(v => v * Math.sin(t / 2)), Math.cos(t / 2)], qInv = q => [-q[0], -q[1], -q[2], q[3]], Q1 = [0, 0, 0, 1];
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qRot = (q, v) => { const t = cross(q, v).map(x => x * 2), c = cross(q, t); return [v[0] + q[3] * t[0] + c[0], v[1] + q[3] * t[1] + c[1], v[2] + q[3] * t[2] + c[2]]; };
const qTo = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; };
const median = a => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;
const DOWN = [0, -1, 0];

/* Bàn tay nhìn dọc theo cẳng tay (toạ độ x, z): góc của phương mỏng nhất, tỉ lệ dẹt, độ mỏng */
function flatness(pts) {
  const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, mz = pts.reduce((a, p) => a + p[2], 0) / n; let xx = 0, xz = 0, zz = 0;
  for (const p of pts) { const x = p[0] - mx, z = p[2] - mz; xx += x * x / n; xz += x * z / n; zz += z * z / n; }
  const m = (xx + zz) / 2, d = Math.hypot((xx - zz) / 2, xz); let t = 0.5 * Math.atan2(2 * xz, xx - zz) + Math.PI / 2; if (t > Math.PI / 2) t -= Math.PI;
  return { t, ratio: (m + d) / Math.max(1e-9, m - d), thin: Math.sqrt(Math.max(0, m - d)) };
}

/* ---------- 1. Chuẩn hoá: trục đứng, một người, quay mặt về +Z, đúng chiều cao ---------- */
const UP = { y: p => p, z: ([x, y, z]) => [x, z, -y], '-y': ([x, y, z]) => [x, -y, -z], '-z': ([x, y, z]) => [x, -z, y], x: ([x, y, z]) => [-y, x, z], '-x': ([x, y, z]) => [y, -x, z] };
const mapVerts = (M, f, g = f) => { for (let i = 0; i < M.pos.length; i += 3) { M.pos.set(f([M.pos[i], M.pos[i + 1], M.pos[i + 2]]), i); M.nor.set(g([M.nor[i], M.nor[i + 1], M.nor[i + 2]]), i); } };
const vert = (M, v) => [M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]];
function bounds(M) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; M.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); return { lo, hi, size: sub(hi, lo) }; }
/* Mỗi tam giác: tâm + diện tích */
function* faces(M) { for (let t = 0; t < M.idx.length; t += 3) { const [a, b, c] = [vert(M, M.idx[t]), vert(M, M.idx[t + 1]), vert(M, M.idx[t + 2])]; yield { c: [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3), area: len(cross(sub(b, a), sub(c, a))) / 2, tri: t, p: [a, b, c] }; } }

/* Đỉnh trùng toạ độ (đường nối UV) gộp thành một nút */
function weld(M, eps) {
  const key = new Map(), of = new Uint32Array(M.pos.length / 3); let n = 0;
  for (let v = 0; v < of.length; v++) { const k = vert(M, v).map(x => Math.round(x / eps)).join(); if (!key.has(k)) key.set(k, n++); of[v] = key.get(k); }
  return { of, n };
}

function checkSingle(M, W, size, say) {
  const up = Array.from({ length: W.n }, (_, i) => i), find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < M.idx.length; t += 3) { const a = find(W.of[M.idx[t]]); up[find(W.of[M.idx[t + 1]])] = a; up[find(W.of[M.idx[t + 2]])] = a; }
  let box = new Map();
  for (const f of faces(M)) {
    const r = find(W.of[M.idx[f.tri]]), b = box.get(r) || { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], area: 0 }; box.set(r, b); b.area += f.area;
    for (const p of f.p) for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], p[k]); b.hi[k] = Math.max(b.hi[k], p[k]); }
  }
  box = [...box.values()].sort((a, b) => b.area - a.area); const gap = Math.max(...size) * 0.015, out = [];
  for (let b of box) for (let i = 0; ; i++) {   // các mảnh có khung chạm nhau (tóc, mắt, giày…) thuộc cùng một vật
    if (i >= out.length) { out.push(b); break; }
    if ([0, 1, 2].every(k => b.lo[k] < out[i].hi[k] + gap && b.hi[k] > out[i].lo[k] - gap)) { const o = out.splice(i, 1)[0]; b = { area: b.area + o.area, lo: b.lo.map((v, k) => Math.min(v, o.lo[k])), hi: b.hi.map((v, k) => Math.max(v, o.hi[k])) }; i = -1; }
  }
  out.sort((a, b) => b.area - a.area); const total = out.reduce((s, b) => s + b.area, 0), h = b => Math.max(...sub(b.hi, b.lo));
  if (out[1] && out[1].area > total * 0.2 && h(out[1]) > h(out[0]) * 0.5) throw new RigError('File có nhiều nhân vật. Mỗi file chỉ được chứa đúng 1 người, hãy tạo lại với "Single character".');
  if (out[1] && out[1].area > total * 0.04) throw new RigError('File có đồ vật rời nằm cạnh nhân vật. Hãy tạo lại với "no props, no base, no background".');
  if (out.length > 1) say(`Có ${out.length - 1} mảnh nhỏ rời khỏi người, vẫn giữ lại.`);
}

function normalise(M, o, H, say) {
  const upFn = UP[o.up || 'y']; if (!upFn) throw new RigError(`Trục đứng "${o.up}" không hợp lệ, chỉ nhận: ${Object.keys(UP).join(', ')}.`);
  if (o.up && o.up !== 'y') mapVerts(M, upFn);
  let b = bounds(M);
  if (!(Math.max(...b.size) > 0)) throw new RigError('Model rỗng, không có kích thước.');
  checkSingle(M, weld(M, Math.max(...b.size) * 1e-5), b.size, say);
  if (b.size[1] < 0.85 * Math.max(b.size[0], b.size[2])) throw new RigError('Nhân vật không đứng thẳng (đang nằm hoặc dang tay quá rộng). Nếu model bị nằm vì khác trục, thử thêm: --truc z');

  /* Trục hai tay = phương ngang trải rộng nhất → đưa về X. File có xương thì dùng luôn háng trái/phải. */
  let yaw;
  if (o.leftRight) yaw = Math.atan2(o.leftRight[2], o.leftRight[0]);
  else {
    let s = 0, mx = 0, mz = 0, xx = 0, xz = 0, zz = 0;
    for (const { c, area } of faces(M)) { s += area; mx += c[0] * area; mz += c[2] * area; }
    mx /= s; mz /= s;
    for (const { c, area } of faces(M)) { const x = c[0] - mx, z = c[2] - mz; xx += x * x * area; xz += x * z * area; zz += z * z * area; }
    yaw = 0.5 * Math.atan2(2 * xz, xx - zz);
  }
  const q = Math.round(yaw / (Math.PI / 2)) * Math.PI / 2; if (Math.abs(yaw - q) < rad(12)) yaw = q;
  const turn = a => { const c = Math.cos(a), s = Math.sin(a); mapVerts(M, ([x, y, z]) => [x * c + z * s, y, z * c - x * s]); };
  turn(yaw); b = bounds(M);
  const k = H / b.size[1], mid = [(b.lo[0] + b.hi[0]) / 2, b.lo[1], (b.lo[2] + b.hi[2]) / 2];
  mapVerts(M, p => sub(p, mid).map(v => v * k), n => n);

  /* Mũi chân chìa ra phía trước so với cổ chân → biết mặt quay về đâu */
  let turned = yaw, side = 0;
  if (!o.leftRight) {
    const f = [0, 0], a = [0, 0];
    for (const { c, area } of faces(M)) { if (c[1] < 0.035 * H) { f[0] += c[2] * area; f[1] += area; } else if (c[1] > 0.06 * H && c[1] < 0.12 * H) { a[0] += c[2] * area; a[1] += area; } }
    side = f[0] / (f[1] || 1) - a[0] / (a[1] || 1);
    if (side < 0) { turn(Math.PI); turned += Math.PI; }
    if (Math.abs(side) < 0.008 * H) say('Không chắc mặt quay về hướng nào. Nếu vào game thấy nhân vật quay lưng, chạy lại với --quay 180');
  }
  if (o.turn) { turn(rad(o.turn)); turned += rad(o.turn); }
  return { scale: k, yaw: turned, orig: p => { const c = Math.cos(yaw), s = Math.sin(yaw), v = sub([p[0] * c + p[2] * s, p[1], p[2] * c - p[0] * s], mid).map(x => x * k), t = turned - yaw; return [v[0] * Math.cos(t) + v[2] * Math.sin(t), v[1], v[2] * Math.cos(t) - v[0] * Math.sin(t)]; } };
}

/* ---------- 2. Khối đặc: lưới ô ~1,2 cm và các mảng rời trong từng lát ngang ---------- */
function voxelize(M, H) {
  const h = H / 150, b = bounds(M), o = b.lo.map(v => v - 2 * h), [nx, ny, nz] = b.size.map(s => Math.ceil(s / h) + 5), at = (i, j, k) => (j * nz + k) * nx + i, S = new Uint8Array(nx * ny * nz);
  const cell = p => at(Math.floor((p[0] - o[0]) / h), Math.floor((p[1] - o[1]) / h), Math.floor((p[2] - o[2]) / h));
  for (const { p: [a, u, w] } of faces(M)) {
    const e = sub(u, a), f = sub(w, a), n = Math.max(1, Math.ceil(Math.max(len(e), len(f), len(sub(w, u))) / (h * 0.5)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) S[cell(add(add(a, e, i / n), f, j / n))] = 1;
  }
  /* Bên trong = có bề mặt ở cả hai phía theo X lẫn theo Z. Không cần lưới kín, và khe giữa hai chân / nách vẫn trống. */
  const inX = new Uint8Array(S.length);
  for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { let a = -1, z = -1; for (let i = 0; i < nx; i++) if (S[at(i, j, k)]) { if (a < 0) a = i; z = i; } for (let i = a; a >= 0 && i <= z; i++) inX[at(i, j, k)] = 1; }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let a = -1, z = -1; for (let k = 0; k < nz; k++) if (S[at(i, j, k)] === 1) { if (a < 0) a = k; z = k; } for (let k = a; a >= 0 && k <= z; k++) if (!S[at(i, j, k)] && inX[at(i, j, k)]) S[at(i, j, k)] = 2; }
  const X = i => o[0] + (i + 0.5) * h, Y = j => o[1] + (j + 0.5) * h, Z = k => o[2] + (k + 0.5) * h;

  const L = [], stack = [], id = new Int16Array(S.length);
  for (let j = 0; j < ny; j++) {
    const comps = []; L.push(comps);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      if (!S[at(i, j, k)] || id[at(i, j, k)]) continue;
      const c = { id: comps.length + 1, j, n: 0, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, cells: [] }; comps.push(c); stack.push(i, k); id[at(i, j, k)] = c.id;
      while (stack.length) {
        const kk = stack.pop(), ii = stack.pop(), x = X(ii), z = Z(kk); c.n++; c.cells.push([ii, kk]);
        c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.z0 = Math.min(c.z0, z); c.z1 = Math.max(c.z1, z);
        for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const u = at(ii + a, j, kk + b); if (S[u] && !id[u]) { id[u] = c.id; stack.push(ii + a, kk + b); } }
      }
    }
  }
  return { h, S, id, L, at, X, Y, Z, nx, ny, nz, row: y => clamp(Math.floor((y - o[1]) / h), 0, ny - 1), rows: (a, b) => L.slice(clamp(Math.floor((a - o[1]) / h), 0, ny), clamp(Math.floor((b - o[1]) / h), 0, ny)), cellOf: p => at(...p.map((v, q) => clamp(Math.floor((v - o[q]) / h), 1, [nx, ny, nz][q] - 2))) };
}
const biggest = cs => cs.reduce((a, c) => (!a || c.n > a.n ? c : a), null);

/* ---------- 3. Dáng người: chân, đầu ---------- */
function body(V, H, o) {
  const xm = median(V.rows(0.55 * H, 0.9 * H).map(biggest).filter(Boolean).map(c => (c.x0 + c.x1) / 2)), many = (rows, f) => rows.filter(f).length / (rows.length || 1);
  const blobs = r => { const m = biggest(r)?.n || 0; return r.filter(c => c.n >= m * 0.35 && c.n > 6).length; };
  const face = V.rows(0.84 * H, 0.95 * H), shin = V.rows(0.07 * H, 0.2 * H);
  if (many(face, r => blobs(r) >= 2) > 0.5) throw new RigError(many(shin, r => blobs(r) === 1) > 0.5 ? 'Nhân vật đang lộn ngược, đầu ở dưới. Thử thêm: --truc -y' : 'File có nhiều nhân vật (thấy nhiều cái đầu). Mỗi file chỉ được chứa đúng 1 người.');
  const ctr = r => { let x = 0, z = 0, n = 0; for (const c of r) for (const [i, k] of c.cells) { x += V.X(i); z += V.Z(k); n++; } return [x / n, z / n]; }, a = ctr(V.rows(0.85 * H, 0.95 * H).flat()), b = ctr(shin.flat());
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.14 * H) throw new RigError('Nhân vật không đứng thẳng, người đang nghiêng. Hãy tạo lại với "Standing straight in A-pose".');
  const isLeg = (c, s) => (s > 0 ? c.x0 > xm - 0.02 * H : c.x1 < xm + 0.02 * H) && c.n > 5;
  if (!o.skinned && many(shin, r => r.some(c => isLeg(c, 1)) && r.some(c => isLeg(c, -1))) < 0.7) throw new RigError('Hai chân dính vào nhau, hoặc nhân vật mặc váy dài / đứng trên đế. Hãy tạo lại với "legs slightly apart, no base".');

  /* Chỗ hai chân nhập vào hông: chính giữa người dày gần bằng chỗ dày nhất. Hai đùi chạm nhau thì ở giữa vẫn lõm, tạp dề phía trước thì ở giữa mỏng, nên không bị tính nhầm. */
  const im = Math.round((xm - V.X(0)) / V.h), reach = Math.round(0.1 * H / V.h), depth = (i, j) => { let n = 0; for (let k = 0; k < V.nz; k++) n += V.S[V.at(i, j, k)] ? 1 : 0; return n; };
  const joined = j => { let most = 0, mid = Infinity; for (let i = im - reach; i <= im + reach; i++) { const n = depth(i, j); most = Math.max(most, n); if (Math.abs(i - im) <= 2) mid = Math.min(mid, n); } return mid > most * 0.78; };
  let jc = V.row(0.22 * H); const top = V.row(0.62 * H);
  for (; jc < top; jc++) { let ok = true; for (let q = 0; q < 6 && ok; q++) ok = joined(jc + q); if (ok) break; }
  const crotch = V.Y(jc);
  if (!o.skinned && crotch < 0.35 * H) throw new RigError('Hai đùi dính vào nhau quá thấp hoặc mặc váy, không tách được chân. Hãy tạo lại với "legs slightly apart" và mặc quần.');
  const crotchY = Math.min(crotch, 0.52 * H);

  /* Mảng to nhất gần trục giữa trong mỗi lát (bỏ qua bàn tay ở ngoài, tạp dề mỏng ở trước), chỉ lấy nửa người bên đó */
  const legRow = (s, j) => {
    const c = biggest(V.L[j].filter(q => (s > 0 ? q.x1 > xm + V.h && q.x0 - xm < 0.09 * H : q.x0 < xm - V.h && xm - q.x1 < 0.09 * H))); if (!c) return null;
    let x = 0, z = 0, n = 0, z0 = Infinity, z1 = -Infinity; for (const [i, k] of c.cells) if (s * (V.X(i) - xm) > 0) { x += V.X(i); z += V.Z(k); n++; z0 = Math.min(z0, V.Z(k)); z1 = Math.max(z1, V.Z(k)); }
    return { c, x: x / n, z: z / n, z0, z1, n };
  };
  const legAt = (s, y0, y1) => { const r = []; for (let j = V.row(y0); j <= V.row(y1); j++) { const q = legRow(s, j); if (q?.n) r.push(q); } const avg = k => r.reduce((a, q) => a + q[k], 0) / r.length; return r.length ? { x: avg('x'), z: avg('z'), z0: avg('z0'), z1: avg('z1') } : null; };
  return { xm, crotch: crotchY, jc: V.row(crotchY), legAt, isCore: c => c.x0 <= xm + 0.02 * H && c.x1 >= xm - 0.02 * H, legRow };
}

function headInfo(V, D, H, shoulderY) {
  const core = V.L.map(r => biggest(r.filter(D.isCore)) || biggest(r)), w = j => (core[j] ? core[j].x1 - core[j].x0 : Infinity), lo = V.row(shoulderY + 0.012 * H), hi = V.row(Math.min(shoulderY + 0.17 * H, 0.93 * H));
  let jn = lo; for (let j = lo; j <= hi; j++) if (w(j) < w(jn) - 1e-9) jn = j;
  let half = 0; for (let j = V.row(V.Y(jn) + 0.04 * H); j < V.ny; j++) if (core[j]) half = Math.max(half, w(j) / 2);
  let neckY = V.Y(jn); if (w(jn) > half * 2 * 0.85) neckY = shoulderY + 0.075 * H;   // tóc dài che cổ
  const c = core[V.row(neckY)], im = Math.round((D.xm - V.X(0)) / V.h), front = j => { let z = -Infinity; for (let i = im - 1; i <= im + 1; i++) for (let k = V.nz - 1; k >= 0; k--) if (V.S[V.at(i, j, k)]) { z = Math.max(z, V.Z(k)); break; } return z; };
  let faceZ = -Infinity; for (let j = V.row(neckY + 0.02 * H); j < V.row(H * 0.97); j++) faceZ = Math.max(faceZ, front(j));
  const nz = c ? (c.z0 + c.z1) / 2 : 0, nf = front(V.row(neckY)); let jch = V.row(neckY);
  while (jch < V.row(neckY + 0.07 * H) && front(jch) < nf + 0.35 * (faceZ - nf)) jch++;
  const chin = V.Y(jch), my = chin + 0.18 * (H - chin), joint = [D.xm, neckY + 0.004 * H, nz], hc = core[V.row(chin + 0.6 * (H - chin))];
  return { joint, half, chin, mouth: [D.xm, my, front(V.row(my)) + V.h * 0.3], skullZ: hc ? (hc.z0 + hc.z1) / 2 : nz };
}

/* ---------- 4. Cánh tay: lần từ đầu ngón tay vào tới nách, lấy đường tâm ---------- */
function arm(V, D, H, s) {
  const fused = why => new RigError(`Tay ${s > 0 ? 'trái' : 'phải'} dính vào thân hoặc quá sát người (${why}). Hãy tạo lại với "T-pose, arms away from body".`);
  let tip = null; for (let j = V.row(0.22 * H); j < V.ny; j++) for (const c of V.L[j]) { const x = s > 0 ? c.x1 : -c.x0; if (!tip || x > tip.x) tip = { x, c, j }; }
  const core = c => (c.j >= D.jc ? D.isCore(c) : c === D.legRow(s, c.j)?.c), ids = (c, j) => new Set(c.cells.flatMap(([i, k]) => { const q = V.id[V.at(i, j, k)]; return q ? [q] : []; })), next = (cs, j) => [...new Set(cs.flatMap(c => [...ids(c, j)]))].map(q => V.L[j][q - 1]);
  let ap = null, edge = 0, cur = [tip.c], j = tip.j;
  if (!core(tip.c)) for (;;) {
    const up = next(cur, j + 1); if (!up.length) break;
    if (up.some(core)) {   // lát này tay đã nhập vào thân → nách
      const inner = Math.min(...cur.map(c => (s > 0 ? c.x0 : -c.x1))), body = V.L[j].filter(c => core(c) || D.isCore(c)).map(c => (s > 0 ? c.x1 : -c.x0)); edge = body.length ? Math.max(...body) : inner - V.h;
      if (V.Y(j) - V.Y(tip.j) > 0.1 * H) ap = [s * (inner + edge) / 2, V.Y(j) + V.h, 0]; break;
    }
    cur = up; j++;
  }
  if (!ap) {   // tay dang gần ngang (chữ T): cắt lát dọc từ ngoài vào, gặp thân thì chiều cao mảng tăng vọt
    const iTip = Math.round((s * tip.x - V.X(0)) / V.h); let row = [tip.j, tip.j]; const under = new Map();
    for (let i = iTip; s * (V.X(i) - D.xm) > 0; i -= s) {
      const on = q => { for (let k = 0; k < V.nz; k++) if (V.S[V.at(i, q, k)]) return true; return false; }; let a = row[0], b = row[1];
      while (a < b && !on(a)) a++; if (!on(a)) break; b = a; while (on(a - 1)) a--; while (on(b + 1)) b++;
      if ((b - a) * V.h > 0.2 * H) {   // mép thân lấy ở ngay dưới nách, đáy tay lấy cách mép thân một chút
        if (Math.abs(i - iTip) * V.h > 0.2 * H) {
          const low = median([...under.values()].slice(-8)), side = V.rows(low - 0.06 * H, low - 0.02 * H).map(r => biggest(r.filter(D.isCore))).filter(Boolean).map(c => (s > 0 ? c.x1 : -c.x0));
          edge = side.length ? Math.max(...side) : s * V.X(i); ap = [s * edge, under.get(Math.round((s * (edge + 0.02 * H) - V.X(0)) / V.h)) ?? low, 0];
        }
        break;
      }
      row = [a, b]; under.set(i, V.Y(a));
    }
    if (!ap) throw fused('không thấy khe hở giữa tay và thân');
  }

  /* Trục cánh tay: tinh chỉnh vài lần bằng tâm các lát vuông góc */
  const cells = []; for (let q = V.row(0.2 * H); q < V.ny; q++) for (const c of V.L[q]) for (const [i, k] of c.cells) if (s * (V.X(i) - D.xm) > 0.02 * H) cells.push([V.X(i), V.Y(q), V.Z(k)]);
  let u = norm([s * tip.x - ap[0] - s * 0.02 * H, V.Y(tip.j) - ap[1] - 0.03 * H, 0]), A = add(ap, [s * 0.02 * H, 0.03 * H, 0]), mine = [], T = 0, C = [];
  A[2] = median(V.L[j].flatMap(c => c.cells.map(([, k]) => V.Z(k))));
  const bis = () => { const d = norm([u[0], u[1] - 1, 0]); return { d, n: [s * -d[1], s * d[0], 0] }; };   // mặt phẳng chia đôi góc nách
  for (let it = 0; it < 4; it++) {
    const { n } = bis(); mine = cells.filter(c => { const d = sub(c, ap), t = dot(d, u), r = sub(c, A); return t > 0 && dot(d, n) > 0 && len(add(r, u, -dot(r, u))) < 0.085 * H; });
    if (mine.length < 60) throw fused('phần tay tách ra quá ngắn');
    T = mine.reduce((m, c) => Math.max(m, dot(sub(c, ap), u)), 0); const N = 14, bins = Array.from({ length: N }, () => []); mine.forEach(c => bins[Math.min(N - 1, Math.floor(dot(sub(c, ap), u) / T * N))].push(c));
    C = bins.map(b => (b.length ? b.reduce((a, c) => add(a, c), [0, 0, 0]).map(v => v / b.length) : null)).filter(Boolean);
    const a = C.slice(0, 3).reduce((x, c) => add(x, c), [0, 0, 0]).map(v => v / 3), b = C.slice(5, 8).reduce((x, c) => add(x, c), [0, 0, 0]).map(v => v / 3); u = norm(sub(b, a)); A = a;
  }
  if (T < 0.24 * H) throw fused('phần tay tách ra quá ngắn');
  /* Khớp vai: kéo trục cánh tay vào tới mép thân */
  const base = add(A, u, dot(sub(ap, A), u)), over = s * base[0] - (edge + 0.006 * H), ext = clamp(over / Math.max(0.15, s * u[0]), 0, 0.035 * H / clamp(s * u[0], 0.5, 1)), S = add(base, u, -ext), L = T + ext;
  const at = (a, b) => { const q = mine.filter(c => { const t = dot(sub(c, S), u) / L; return t > a && t < b; }); return q.reduce((x, c) => add(x, c), [0, 0, 0]).map(v => v / q.length); };
  const E = at(0.38, 0.46), G = at(0.8, 0.92), dir = norm(sub(G, E)), flag = new Uint8Array(V.S.length); mine.forEach(c => (flag[V.cellOf(c)] = 1));
  return { s, S, E, G, u: norm(sub(E, S)), f: dir, ap, cut: bis(), L, flag, r: Math.sqrt(mine.length * V.h * V.h * V.h / T / Math.PI) };
}

/* Tay buông thẳng phải dang thêm bao nhiêu để không lún vào hông */
function armOut(V, D, A, H) {
  let best = 0;
  for (let j = V.row(A.S[1] - A.L * 0.95); j < V.row(Math.min(A.ap[1] - 2 * V.h, A.S[1] - 0.13 * H)); j++) {
    const c = j >= D.jc ? biggest(V.L[j].filter(D.isCore)) : D.legRow(A.s, j)?.c; if (!c) continue;
    best = Math.max(best, ((A.s > 0 ? c.x1 - D.xm : D.xm - c.x0) + A.r * 0.75 - 0.005 * H - A.s * (A.S[0] - D.xm)) / (A.S[1] - V.Y(j)));
  }
  return Math.asin(clamp(best, 0, 0.4));
}

/* ---------- 5. Xương có sẵn trong file: nhận tên khớp phổ biến (Mixamo, Tripo, UE, VRM) ---------- */
const RULES = [[/toe|ball|foot|ankle/, 'ft'], [/thumb/, 'el'], [/index|middle|ring|pinky|little|finger/, 'fg'], [/hand|wrist/, 'el'], [/fore_?arm|lower_?arm|elbow/, 'el'], [/clavicle|collar|shoulder/, 'spine'], [/arm/, 'up'], [/thigh|up_?leg|upper_?leg/, 'th'], [/calf|shin|knee|leg/, 'sh'],
  [/head|jaw|eye|hair/, 'head'], [/neck|chest|spine|waist|torso|breast/, 'spine'], [/hips?|pelvis|root/, 'pelvis']];
export function mapBone(name) {
  const n = name.replace(/^.*:/, '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase(), k = RULES.find(([r]) => r.test(n))?.[1]; if (!k) return null;
  if (BONES.includes(k)) return k;
  const s = /(^|[^a-z])(l|left)([^a-z]|$)/.test(n) ? 'L' : /(^|[^a-z])(r|right)([^a-z]|$)/.test(n) ? 'R' : null; return s && `${k}_${s}`;
}
function mapSkin(K) {
  const to = new Map(), first = {}, used = new Set(K.j.filter((j, i) => j >= 0 && K.w[i] > 0)), depth = i => (K.parent[i] < 0 ? 0 : 1 + depth(K.parent[i]));
  const get = i => { if (i < 0) return 'pelvis'; if (!to.has(i)) to.set(i, mapBone(K.nodes[i].name || '') || get(K.parent[i])); return to.get(i); };
  const all = new Set(); for (let i of used) for (; i >= 0; i = K.parent[i]) all.add(i);
  for (const i of [...all].sort((a, b) => depth(a) - depth(b))) { const b = mapBone(K.nodes[i].name || ''); get(i); if (b && !first[b]) first[b] = K.world(i).slice(12, 15); if (/hand|wrist/i.test(K.nodes[i].name || '')) { const q = mapBone(K.nodes[i].name); if (q && !first['h' + q]) first['h' + q] = K.world(i).slice(12, 15); } }
  const need = ['L', 'R'].flatMap(s => ['up', 'el', 'th', 'sh'].map(k => `${k}_${s}`)), miss = need.filter(n => !first[n]);
  return miss.length ? { miss } : { to, first };
}

/* ---------- Ghép tất cả ---------- */
export function rigGlb(buf, o = {}) {
  const notes = [], say = s => notes.push(s), H = o.height ?? 1.83, g = readGlb(buf), M = loadScene(g), nT = M.idx.length / 3, max = o.maxFaces ?? 40000;
  if (nT > max) throw new RigError(`Model quá nặng: ${nT.toLocaleString('vi-VN')} mặt, tối đa ${max.toLocaleString('vi-VN')}. Hãy tạo lại và đặt giới hạn khoảng 10.000 mặt.`);
  if (nT > 15000) say(`Model có ${nT.toLocaleString('vi-VN')} mặt, nên giảm về khoảng 10.000 để máy yếu chạy mượt.`);

  let K = M.skin && mapSkin(M.skin);
  if (K?.miss) { say(`File có xương nhưng không nhận ra tên khớp (${K.miss.join(', ')}), tự gắn xương lại.`); K = null; }
  const N = normalise(M, { ...o, leftRight: K && UP[o.up || 'y'](sub(K.first.th_L, K.first.th_R)) }, H, say), pos = p => N.orig(UP[o.up || 'y'](p));
  const W = weld(M, H * 1e-4), V = voxelize(M, H), D = body(V, H, { skinned: !!K }), J = {}, Bq = Object.fromEntries(BONES.map(n => [n, Q1]));

  /* Khớp */
  const arms = {}, side = { L: 1, R: -1 };
  for (const [n, s] of Object.entries(side)) {
    if (K) {
      const S = pos(K.first[`up_${n}`]), E = pos(K.first[`el_${n}`]), R = K.first[`hel_${n}`] ? pos(K.first[`hel_${n}`]) : add(E, sub(E, S), 0.85), f = norm(sub(R, E)), L = len(sub(E, S)) + len(sub(R, E)) * 1.75;
      arms[n] = { s, S, E, u: norm(sub(E, S)), f, L, G: add(R, f, len(sub(R, E)) * 0.33), ap: add(S, DOWN, 0.035 * H), r: 0.02 * H };
      J[`th_${n}`] = pos(K.first[`th_${n}`]); J[`sh_${n}`] = pos(K.first[`sh_${n}`]); J[`ft_${n}`] = K.first[`ft_${n}`] ? pos(K.first[`ft_${n}`]) : add(J[`sh_${n}`], [0, 0.045 * H - J[`sh_${n}`][1], 0]);
    } else {
      arms[n] = arm(V, D, H, s);
      const hy = clamp(D.crotch + 0.04 * H, 0.42 * H, 0.56 * H), t = D.legAt(s, D.crotch - 0.03 * H, D.crotch), k = D.legAt(s, 0.5 * hy, 0.54 * hy), a = D.legAt(s, 0.05 * H, 0.075 * H);
      J[`th_${n}`] = [t.x, hy, Math.min(t.z, t.z0 + 0.05 * H)]; J[`sh_${n}`] = [k.x, 0.52 * hy, k.z]; J[`ft_${n}`] = [a.x, 0.045 * H, a.z];
    }
    J[`up_${n}`] = arms[n].S; J[`el_${n}`] = arms[n].E; J[`fg_${n}`] = add(arms[n].E, arms[n].f, 0.45 * arms[n].L);
  }
  const hipY = (J.th_L[1] + J.th_R[1]) / 2, zc = (J.th_L[2] + J.th_R[2]) / 2, hd = headInfo(V, D, H, (J.up_L[1] + J.up_R[1]) / 2);
  J.pelvis = [D.xm, hipY + 0.033 * H, zc]; J.spine = [D.xm, hipY + 0.045 * H, zc]; if (K?.first.spine) { const q = pos(K.first.spine); if (q[1] > hipY && q[1] < hipY + 0.12 * H) J.spine = q; } J.head = K?.first.head ? pos(K.first.head) : hd.joint;

  /* Hướng nghỉ: tay chữ A coi như đang dang ra, xương "nghỉ" là buông thẳng như makeChar(); chân dạng quá 4,5° thì khép bớt */
  const grip = {};
  for (const [n, s] of Object.entries(side)) {
    const A = arms[n], d = sub(J[`ft_${n}`], J[`th_${n}`]), splay = Math.atan2(s * d[0], -d[1]), leg = qAxis([0, 0, 1], s * Math.max(0, splay - rad(4.5)));
    Bq[`th_${n}`] = Bq[`sh_${n}`] = leg; Bq[`knH_${n}`] = leg; Bq[`up_${n}`] = Bq[`elH_${n}`] = qTo(DOWN, A.u);
    let q = qTo(DOWN, A.f), roll = 0, curl = false, thick = 0.012 * H;
    const palm = []; for (let v = 0; v < M.pos.length / 3; v++) { const p = sub(vert(M, v), A.E), t = dot(p, A.f) / A.L; if (t > 0.36 && t < 0.62 && len(add(p, A.f, -dot(p, A.f))) < 0.07 * H) palm.push(qRot(qInv(q), p)); }
    if (palm.length > 12) {   // lòng bàn tay = phương mỏng nhất của bàn tay → xoay cho hướng vào đùi
      const e = flatness(palm); if (e.ratio > 1.8) { roll = -e.t; curl = true; thick = e.thin * 1.7; }
      if (Math.abs(roll) > rad(50)) { say(`Lòng bàn tay ${s > 0 ? 'trái' : 'phải'} không hướng vào đùi, ly có thể cầm hơi lệch.`); roll = clamp(roll, -rad(50), rad(50)); }
    }
    q = qMul(q, qAxis([0, 1, 0], roll)); Bq[`el_${n}`] = Bq[`fg_${n}`] = q;
    J[`shH_${n}`] = J[`up_${n}`]; J[`elH_${n}`] = J[`el_${n}`]; J[`hipH_${n}`] = J[`th_${n}`]; J[`knH_${n}`] = J[`sh_${n}`];
    grip[n] = { p: qRot(qInv(q), sub(A.G, A.E)), thick, curl };
  }

  /* ---------- 6. Trọng số da ---------- */
  const nW = W.n, nB = BONES.length, w = new Float64Array(nW * nB), P = new Float64Array(nW * 3); for (let v = 0; v < W.of.length; v++) P.set(vert(M, v), W.of[v] * 3);
  if (K) for (let v = 0, done = new Uint8Array(nW); v < W.of.length; v++) { const q = W.of[v]; if (done[q]) continue; done[q] = 1; for (let c = 0; c < 4; c++) if (M.skin.w[v * 4 + c] > 0) w[q * nB + B[K.to.get(M.skin.j[v * 4 + c]) || 'pelvis']] += M.skin.w[v * 4 + c]; }
  else {
    const near = (F, p) => { const c = V.cellOf(p); for (const a of [0, 1, -1]) for (const b of [0, V.nx, -V.nx]) for (const d of [0, V.nx * V.nz, -V.nx * V.nz]) if (F[c + a + b + d]) return true; return false; };
    for (let q = 0; q < nW; q++) {
      const p = [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]], put = (n, x) => (w[q * nB + B[n]] += x); let rest = 1;
      const n = p[0] > D.xm ? 'L' : 'R', A = arms[n], s = A.s, d = sub(p, A.ap), r = sub(p, A.S);
      const below = dot(d, A.cut.d) > 0, out = dot(d, A.cut.n);   // dưới nách thì cắt dứt khoát theo mặt chia đôi, trên nách thì pha dần
      if ((!below || out > 0) && (len(r) < 0.075 * H || near(A.flag, p))) {
        const a = step(-0.028 * H, 0.03 * H, dot(r, A.u)) * (below ? 1 : step(-0.03 * H, 0.012 * H, out)), e = step(-0.022 * H, 0.022 * H, dot(sub(p, A.E), norm(add(A.u, A.f)))), t = dot(sub(p, A.E), A.f) / A.L, wr = sub(p, add(A.E, A.f, dot(sub(p, A.E), A.f)));
        const thumb = grip[n].curl && qRot(qInv(Bq[`el_${n}`]), wr)[2] > 0.017 * H && t < 0.5, f = thumb ? 0 : step(0.425, 0.475, t);
        put(`up_${n}`, a * (1 - e)); put(`el_${n}`, a * e * (1 - f)); put(`fg_${n}`, a * e * f); rest -= a;
      } else {
        const h = J[`th_${n}`], tilt = rad(25), y = (p[1] - h[1]) * Math.cos(tilt) - (p[2] - h[2]) * Math.sin(tilt), leg = 1 - step(-0.035 * H, 0.035 * H, Math.min(y, p[1] < D.crotch ? -1 : y)), mid = s * (p[0] - D.xm), m = p[1] < D.crotch ? 1 : 0.5 + 0.5 * step(0, 0.02 * H, mid);
        if (leg > 0) {
          const k = 1 - step(-0.025 * H, 0.025 * H, p[1] - J[`sh_${n}`][1]), f = 1 - step(-0.013 * H, 0.013 * H, p[1] - J[`ft_${n}`][1]);
          put(`th_${n}`, leg * m * (1 - k)); put(`sh_${n}`, leg * m * k * (1 - f)); put(`ft_${n}`, leg * m * k * f); if (m < 1) put(`th_${n === 'L' ? 'R' : 'L'}`, leg * (1 - m)); rest -= leg;
        }
      }
      const c = sub(p, J.head), hw = step(-0.018 * H, 0.018 * H, c[1] * Math.cos(0.42) + Math.max(c[2], -0.02 * H) * Math.sin(0.42)), sp = step(-0.045 * H, 0.045 * H, p[1] - J.spine[1]);
      put('head', rest * hw); put('spine', rest * (1 - hw) * sp); put('pelvis', rest * (1 - hw) * (1 - sp));
    }
    /* Làm mượt dọc theo bề mặt. Hai chân, tay và thân không nối nhau trên bề mặt nên không lem sang nhau. */
    const nb = Array.from({ length: nW }, () => new Set()); for (let t = 0; t < M.idx.length; t += 3) { const a = W.of[M.idx[t]], b = W.of[M.idx[t + 1]], c = W.of[M.idx[t + 2]]; if (a !== b) { nb[a].add(b); nb[b].add(a); } if (b !== c) { nb[b].add(c); nb[c].add(b); } if (a !== c) { nb[a].add(c); nb[c].add(a); } }
    for (let it = 0; it < 4; it++) { const src = w.slice(); for (let q = 0; q < nW; q++) if (nb[q].size) for (let b = 0; b < nB; b++) { let s = 0; for (const k of nb[q]) s += src[k * nB + b]; w[q * nB + b] = 0.5 * src[q * nB + b] + 0.5 * s / nb[q].size; } }
  }
  for (let q = 0; q < nW; q++) for (const [p, c, h] of HALF) {   // phần pha giữa hai xương chuyển qua xương nửa góc
    const a = w[q * nB + p], b = w[q * nB + c], t = a + b; if (a <= 0 || b <= 0) continue; const x = b / t;
    w[q * nB + p] = t * Math.max(0, 1 - 2 * x); w[q * nB + c] = t * Math.max(0, 2 * x - 1); w[q * nB + h] += t * (1 - Math.abs(2 * x - 1));
  }
  const ji = new Uint8Array(nW * 4), wi = new Uint8Array(nW * 4);
  for (let q = 0; q < nW; q++) {
    const r = [...w.subarray(q * nB, q * nB + nB)].map((x, b) => [x, b]).sort((a, b) => b[0] - a[0]).slice(0, 4), s = r.reduce((a, x) => a + x[0], 0) || 1; let left = 255;
    r.forEach(([x, b], k) => { const v = k ? Math.min(left, Math.round(x / s * 255)) : 0; if (k) { left -= v; ji[q * 4 + k] = v ? b : 0; wi[q * 4 + k] = v; } }); ji[q * 4] = r[0][1]; wi[q * 4] = left;
  }

  /* ---------- 7. Ghi file: gốc ở giữa hai bàn chân, khớp háng nằm trên trục Z = 0 ---------- */
  const org = [D.xm, 0, zc], bones = {}, nV = W.of.length;
  for (const n of BONES) J[n] = sub(J[n], org);
  if (M.noNormal) { const s = new Float64Array(nW * 3); for (const { p: [a, b, c], tri } of faces(M)) { const n = cross(sub(b, a), sub(c, a)); for (let k = 0; k < 3; k++) { const q = W.of[M.idx[tri + k]] * 3; s[q] += n[0]; s[q + 1] += n[1]; s[q + 2] += n[2]; } } for (let v = 0; v < nV; v++) M.nor.set(norm([...s.subarray(W.of[v] * 3, W.of[v] * 3 + 3)]), v * 3); }
  const pp = new Float32Array(nV * 3), nn = new Int8Array(nV * 4), uv = new Float32Array(nV * 2), jj = new Uint8Array(nV * 4), ww = new Uint8Array(nV * 4);
  for (let v = 0; v < nV; v++) { const q = W.of[v]; for (let k = 0; k < 3; k++) { pp[v * 3 + k] = M.pos[v * 3 + k] - org[k]; nn[v * 4 + k] = Math.round(clamp(M.nor[v * 3 + k], -1, 1) * 127); } uv[v * 2] = M.uv[v * 2]; uv[v * 2 + 1] = M.uv[v * 2 + 1]; for (let k = 0; k < 4; k++) { jj[v * 4 + k] = ji[q * 4 + k]; ww[v * 4 + k] = wi[q * 4 + k]; } }
  const b = binBuilder(), mm = { min: [0, 1, 2].map(k => pp.reduce((m, x, i) => (i % 3 === k ? Math.min(m, x) : m), Infinity)), max: [0, 1, 2].map(k => pp.reduce((m, x, i) => (i % 3 === k ? Math.max(m, x) : m), -Infinity)) };
  const uvOk = uv.every(x => x >= 0 && x <= 1), VB = { target: 34962 };
  const attributes = {
    POSITION: b.add(pp, { componentType: 5126, count: nV, type: 'VEC3', ...mm }, VB), NORMAL: b.add(nn, { componentType: 5120, normalized: true, count: nV, type: 'VEC3' }, { byteStride: 4, ...VB }),
    TEXCOORD_0: uvOk ? b.add(Uint16Array.from(uv, x => Math.round(x * 65535)), { componentType: 5123, normalized: true, count: nV, type: 'VEC2' }, VB) : b.add(uv, { componentType: 5126, count: nV, type: 'VEC2' }, VB),
    JOINTS_0: b.add(jj, { componentType: 5121, count: nV, type: 'VEC4' }, VB), WEIGHTS_0: b.add(ww, { componentType: 5121, normalized: true, count: nV, type: 'VEC4' }, VB)
  };
  const ibm = new Float32Array(nB * 16);
  BONES.forEach((n, i) => {
    const q = qInv(Bq[n]), c = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => qRot(q, e)), t = qRot(q, J[n]).map(v => -v), p = parentOf(n); ibm.set([...c[0], 0, ...c[1], 0, ...c[2], 0, ...t, 1], i * 16);
    bones[n] = p ? qRot(qInv(Bq[p]), sub(J[n], J[p])) : J[n];
  });
  const f4 = v => v.map(x => +x.toFixed(4)), json = { asset: { version: '2.0', generator: 'nhau-online rig-glb' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [B.pelvis, nB] }] };
  json.nodes = [...BONES.map(n => { const kids = BONES.flatMap((m, i) => (parentOf(m) === n ? [i] : [])); return { name: n, translation: bones[n], ...(kids.length && { children: kids }) }; }), { name: 'body', mesh: 0, skin: 0 }];
  json.skins = [{ joints: BONES.map((_, i) => i), skeleton: B.pelvis, inverseBindMatrices: b.add(ibm, { componentType: 5126, count: nB, type: 'MAT4' }) }];

  const texs = [], mats = [], matId = new Map(), I = nV < 65536 ? Uint16Array : Uint32Array, groups = new Map();
  for (const p of M.parts) { if (!groups.has(p.material)) groups.set(p.material, []); groups.get(p.material).push(M.idx.subarray(p.start, p.start + p.count)); }
  json.meshes = [{
    primitives: [...groups].map(([mi, list]) => {
      const flat = I.from(list.flatMap(a => [...a])), src = g.json.materials?.[mi]?.pbrMetallicRoughness || {}, m = { pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.8, ...(src.baseColorFactor && { baseColorFactor: [...src.baseColorFactor.slice(0, 3), 1] }) } };
      if (!matId.has(mi)) {
        const nt = g.json.materials?.[mi]?.normalTexture, tex = (t, size) => { const img = t && readImage(g, t.index); return img && { index: texs.push(o.shrink ? o.shrink(img, say, size) : img) - 1 }; };
        const col = tex(src.baseColorTexture, o.image || 1024), mr = tex(src.metallicRoughnessTexture, 512), nm = tex(nt, 512);
        if (col) m.pbrMetallicRoughness.baseColorTexture = col; else say('Model không có texture, nhân vật sẽ chỉ có một màu. Hãy tải bản GLB có kèm texture.');
        if (mr) Object.assign(m.pbrMetallicRoughness, { metallicRoughnessTexture: mr, roughnessFactor: 1 });
        if (nm) m.normalTexture = { ...nm, scale: nt.scale ?? 1 };
        matId.set(mi, mats.length); mats.push(m);
      }
      return { attributes, material: matId.get(mi), indices: b.add(flat, { componentType: nV < 65536 ? 5123 : 5125, count: flat.length, type: 'SCALAR' }, { target: 34963 }) };
    })
  }];
  json.materials = mats;
  if (texs.length) { json.samplers = [{ magFilter: 9729, minFilter: 9987 }]; json.textures = texs.map((_, i) => ({ source: i, sampler: 0 })); json.images = texs.map(t => ({ bufferView: b.add(new Uint8Array(t.bytes)), mimeType: t.mime })); }

  const back = Math.min(...['L', 'R'].map(n => D.legAt(side[n], J[`th_${n}`][1] - 0.075 * H, J[`th_${n}`][1] - 0.03 * H)?.z0 ?? 0)) - zc, soleZ = [Infinity, -Infinity]; for (let v = 0; v < nV; v++) if (pp[v * 3 + 1] < 0.02 * H) { soleZ[0] = Math.min(soleZ[0], pp[v * 3 + 2]); soleZ[1] = Math.max(soleZ[1], pp[v * 3 + 2]); }
  json.extras = {
    rig: 1, height: H, seat: +Math.max(0.03, -back).toFixed(4), sole: f4(soleZ), armOut: f4(['L', 'R'].map(n => armOut(V, D, arms[n], H))),
    hat: { scale: +(hd.half / 0.108).toFixed(3), top: +(H - J.head[1]).toFixed(4), z: +(hd.skullZ - zc - J.head[2]).toFixed(4) }, mouth: f4(sub(sub(hd.mouth, org), J.head)), chin: +hd.chin.toFixed(4),
    grip: Object.fromEntries(Object.entries(grip).map(([n, q]) => [n, { p: f4(q.p), thick: +q.thick.toFixed(4), curl: q.curl }]))
  };
  Object.assign(json, { accessors: b.accessors, bufferViews: b.bufferViews }); const bin = b.bin(); json.buffers = [{ byteLength: bin.length }];
  const armDeg = Math.round(Math.acos(clamp(-arms.L.u[1], -1, 1)) * 180 / Math.PI);
  return { glb: writeGlb(json, bin), notes, info: { verts: nV, tris: nT, scale: N.scale, yaw: Math.round(N.yaw * 180 / Math.PI), armDeg, fromSkin: !!K, joints: J, extras: json.extras } };
}

/* Thu nhỏ ảnh texture bằng bộ xử lý ảnh có sẵn của Windows; máy khác hoặc ảnh WebP thì giữ nguyên */
export function shrinkImage(img, say, max) {
  if (process.platform !== 'win32' || !/png|jpe?g/.test(img.mime || '')) { if (img.bytes.length > 6e5) say(`Texture ${img.mime} nặng ${(img.bytes.length / 1e6).toFixed(1)} MB và không tự thu nhỏ được, nên đổi sang JPEG ${max}x${max}.`); return img; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rig-')), src = path.join(dir, 'a'), dst = path.join(dir, 'b.jpg');
  try {
    fs.writeFileSync(src, img.bytes);
    const ps = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile($env:RIG_SRC); $k=[Math]::Min(1.0,${max}/[Math]::Max($i.Width,$i.Height)); $w=[int]($i.Width*$k); $h=[int]($i.Height*$k); $b=New-Object Drawing.Bitmap($w,$h,[Drawing.Imaging.PixelFormat]::Format24bppRgb); $g=[Drawing.Graphics]::FromImage($b); $g.InterpolationMode='HighQualityBicubic'; $g.PixelOffsetMode='HighQuality'; $a=New-Object Drawing.Imaging.ImageAttributes; $a.SetWrapMode('TileFlipXY'); $g.DrawImage($i,(New-Object Drawing.Rectangle(0,0,$w,$h)),0,0,$i.Width,$i.Height,'Pixel',$a); $e=New-Object Drawing.Imaging.EncoderParameters(1); $e.Param[0]=New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality,[long]86); $c=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }; $b.Save($env:RIG_DST,$c,$e); $g.Dispose(); $b.Dispose(); $i.Dispose()`;
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, RIG_SRC: src, RIG_DST: dst }, stdio: 'pipe', timeout: 60000 });
    const out = fs.readFileSync(dst); return out.length < img.bytes.length ? { mime: 'image/jpeg', bytes: out } : img;
  } catch { say('Không thu nhỏ được texture, giữ nguyên ảnh gốc.'); return img; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/* ---------- Dòng lệnh ---------- */
function main(argv) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), opt = {}, files = [], NAME = { quay: 'turn', truc: 'up', cao: 'height', anh: 'image', ra: 'out' };
  for (let i = 0; i < argv.length; i++) { const k = /^--(.+)$/.exec(argv[i])?.[1]; if (!k) files.push(argv[i]); else if (NAME[k] && argv[i + 1] !== undefined) opt[NAME[k]] = argv[++i]; else { console.error(`Tuỳ chọn không hợp lệ: ${argv[i]}. Chỉ có: ${Object.keys(NAME).map(n => '--' + n).join(' ')}`); return 1; } }
  for (const k of ['turn', 'height', 'image']) if (opt[k] !== undefined && !Number.isFinite(opt[k] = Number(opt[k]))) { console.error('Giá trị của --quay, --cao, --anh phải là số.'); return 1; }
  const inbox = path.join(root, '_tripo'), out = opt.out || path.join(root, 'public', 'models');
  if (!files.length && fs.existsSync(inbox)) files.push(...fs.readdirSync(inbox).filter(f => /\.glb$/i.test(f)).map(f => path.join(inbox, f)));
  if (!files.length) { console.error('Chưa có file .glb nào trong thư mục _tripo.'); return 1; }
  let bad = 0; fs.mkdirSync(out, { recursive: true });
  for (const f of files) {
    try {
      const buf = fs.readFileSync(f), r = rigGlb(buf, { ...opt, shrink: shrinkImage }), to = path.join(out, path.basename(f).toLowerCase());
      fs.writeFileSync(to, r.glb);
      console.log(`OK  ${path.basename(f)} → ${path.relative(process.cwd(), to)}  ${(buf.length / 1024).toFixed(0)} KB → ${(r.glb.length / 1024).toFixed(0)} KB, ${r.info.tris} mặt, tay dang ${r.info.armDeg}°, đã xoay ${r.info.yaw}°${r.info.fromSkin ? ', dùng xương có sẵn' : ''}`);
      r.notes.forEach(n => console.log('    Lưu ý: ' + n));
    } catch (e) { bad++; console.error(`LỖI ${path.basename(f)}: ${e instanceof RigError ? e.message : e.code === 'ENOENT' ? 'Không tìm thấy file.' : e.stack}`); }
  }
  return bad ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
