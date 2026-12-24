// Nặn nhân vật chibi của game bằng hàm khoảng cách (SDF) → public/models/nguoi.bin
// Mỗi phần (da, áo, quần, dép, đầu, tóc…) là một khối kín, màu do game tô lúc chạy. Không dùng model của ai.
//   npm install --no-save meshoptimizer   (chỉ cần khi nặn lại, game không cần)
//   node tools/nan-nguoi.mjs [--chi dau,toc]   → chỉ nặn lại các phần có tên bắt đầu như vậy
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const argv = isMainThread ? process.argv : workerData.argv, arg = n => { const i = argv.indexOf('--' + n); return i > 0 ? argv[i + 1] : null; };
const { MeshoptSimplifier: MS } = await import(arg('meshopt') ? pathToFileURL(arg('meshopt')).href : 'meshoptimizer').catch(() => { console.error('Thiếu thư viện giảm lưới, chạy: npm install --no-save meshoptimizer'); process.exit(1); });
await MS.ready;

/* ---------- Phép nặn ---------- */
const { abs, min, max, hypot, sin, cos, sqrt, atan2, PI } = Math;
const clamp = (x, a, b) => max(a, min(b, x)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };       // hợp mềm
const smx = (a, b, k) => -sm(-a, -b, k);                                                                         // cắt mềm
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => { const a = x - cx, b = y - cy, c = z - cz, k0 = hypot(a / rx, b / ry, c / rz), k1 = hypot(a / (rx * rx), b / (ry * ry), c / (rz * rz)); return k1 < 1e-9 ? -min(rx, ry, rz) : k0 * (k0 - 1) / k1; };
const cap = (x, y, z, a, b, ra, rb = ra) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1); return hypot(px - dx * t, py - dy * t, pz - dz * t) - lerp(ra, rb, t); };
const chain = (x, y, z, P, R, k = 0.004) => { let D = 1; for (let i = 1; i < P.length; i++) D = sm(D, cap(x, y, z, P[i - 1], P[i], R[i - 1], R[i]), k); return D; };
const box = (x, y, z, hx, hy, hz, r) => { const a = abs(x) - hx + r, b = abs(y) - hy + r, c = abs(z) - hz + r; return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r; };

/* ---------- Khung xương lúc nặn: tay dang 40°, chân dang nhẹ. Phải khớp với public/js/human.js ---------- */
const ARM = 40 * PI / 180, LEG = 0.03, UPPER = 0.165, HIPY = 0.52, SY = 0.905;
const JOINT = { nam: { SW: 0.135, HX: 0.074 }, nu: { SW: 0.12, HX: 0.07 }, ken: { SW: 0.172, HX: 0.076 } };
const toArm = (J, x, y, z) => { const a = x - J.SW, b = y - SY; return [a * cos(ARM) + b * sin(ARM), -a * sin(ARM) + b * cos(ARM), z]; };   // toạ độ theo cánh tay (y âm = về phía bàn tay)
const toLeg = (J, x, y, z) => { const a = x - J.HX, b = y - HIPY; return [a * cos(LEG) + b * sin(LEG), -a * sin(LEG) + b * cos(LEG), z]; };

/* Dáng chibi: khoảng 3 đầu, thân tròn như trứng, tay chân mũm mĩm, bàn tay liền ngón */
function person(g, belly) {
  const J = JOINT[g], F = g === 'nu', W = F ? 0.92 : 1;
  const trunk = (x, y, z) => {
    let D = F ? ell(x, y, z, 0, 0.8, -0.002, 0.116, 0.13, 0.09) : ell(x, y, z, 0, 0.8, -0.002, 0.136, 0.135, 0.1);
    D = sm(D, F ? ell(x, y, z, 0, 0.69, 0.002, 0.117, 0.12, 0.098) : ell(x, y, z, 0, 0.685, 0.004, 0.14, 0.13, 0.112), 0.06);
    D = sm(D, F ? ell(x, y, z, 0, 0.585, 0, 0.14, 0.085, 0.11) : ell(x, y, z, 0, 0.59, 0, 0.137, 0.085, 0.108), 0.06);
    if (belly) D = sm(D, ell(x, y, z, 0, 0.675, 0.042, 0.156, 0.125, 0.128), 0.06);
    return sm(D, cap(x, y, z, [0.02, 0.913, -0.004], [J.SW * 0.82, SY - 0.014, 0], F ? 0.043 : 0.05, F ? 0.043 : 0.05), 0.05);
  };
  const shirt = (x, y, z) => {
    const q = toArm(J, x, y, z), r = F ? 0.86 : 1;
    let S = cap(...q, [0, 0.002, 0], [0, -0.17, 0], 0.056 * r, 0.074 * r);
    S = smx(S, -0.118 - q[1], 0.014); S = smx(S, -cap(...q, [0, -0.1, 0], [0, -0.22, 0], 0.052 * r, 0.062 * r), 0.007);
    let D = sm(trunk(x, y, z), S, 0.04);
    D = smx(D, 0.552 - y, 0.016); D = smx(D, -ell(x, y, z, 0, 0.535, 0, 0.128, 0.045, 0.1), 0.008);   // gấu áo
    return smx(D, -cap(x, y, z, [0, 0.935, 0.004], [0, 1.1, 0.02], F ? 0.056 : 0.06), 0.008);
  };
  const collar = (x, y, z) => {
    const v = y - 0.938 + 0.34 * z, rr = hypot(x, z * 0.96 - 0.004), R = (F ? 0.061 : 0.066) + 0.55 * max(0, 0.014 - v);
    const D = smx(abs(rr - R) - 0.0082, abs(v) - 0.022, 0.01);
    return z > 0 ? smx(D, 0.011 + 0.42 * (0.022 + v) - abs(x) - (z < 0.03 ? 1 : 0), 0.007) : D;
  };
  const arm = (x, y, z) => {
    const u = toArm(J, x, y, z), e = [u[0], u[1] + UPPER, u[2]], r = F ? 0.9 : 1;
    let D = cap(...u, [0, -0.03, 0], [0, -0.165, 0], 0.042 * r, 0.037 * r);
    D = sm(D, cap(...e, [0, 0, 0], [0, -0.15, 0.002], 0.037 * r, 0.032 * r), 0.02);
    D = sm(D, ell(...e, -0.002, -0.196, 0.002, 0.032 * W, 0.044 * W, 0.041 * W), 0.02);
    D = sm(D, ell(...e, -0.017, -0.224, 0, 0.026 * W, 0.03 * W, 0.037 * W), 0.014);
    return sm(D, chain(...e, [[-0.004, -0.178, 0.029 * W], [-0.018, -0.198, 0.046 * W], [-0.034, -0.21, 0.046 * W]], [0.0155 * W, 0.015 * W, 0.0125 * W]), 0.01);
  };
  const neck = (x, y, z) => cap(x, y, z, [0, 0.87, -0.006], [0, 1.03, 0], 0.049, 0.049);
  const hips = (x, y, z) => ell(x, y, z, 0, 0.565, 0, 0.134, 0.08, 0.105);
  const pantsLong = (x, y, z) => {
    const q = toLeg(J, x, y, z), r = F ? 0.95 : 1;
    let D = cap(...q, [0, -0.01, 0], [0, -0.22, 0.002], 0.074 * r, 0.065 * r); D = sm(D, cap(...q, [0, -0.22, 0.002], [0, -0.47, -0.002], 0.065 * r, 0.066 * r), 0.02);
    D = smx(D, -0.43 - q[1], 0.014); D = smx(D, -cap(...q, [0, -0.41, -0.002], [0, -0.56, -0.002], 0.05 * r, 0.054 * r), 0.007);
    return sm(D, hips(x, y, z), 0.035);
  };
  const pantsShort = (x, y, z) => {
    const q = toLeg(J, x, y, z), r = F ? 0.95 : 1, L = F ? 0.15 : 0.2;
    let D = cap(...q, [0, -0.01, 0], [0, -0.26, 0.002], 0.075 * r, 0.088 * r); D = smx(D, -L - q[1], 0.014); D = smx(D, -cap(...q, [0, -L + 0.02, 0.002], [0, -0.4, 0.002], 0.066 * r, 0.074 * r), 0.007);
    return sm(D, hips(x, y, z), 0.035);
  };
  const leg = (x, y, z) => {
    const q = toLeg(J, x, y, z), r = F ? 0.93 : 1;
    let D = cap(...q, [0, -0.08, 0], [0, -0.22, 0.002], 0.056 * r, 0.047 * r); D = sm(D, cap(...q, [0, -0.22, 0.004], [0, -0.47, -0.006], 0.046 * r, 0.037 * r), 0.02);
    return sm(D, ell(...q, 0, -0.31, -0.012, 0.046 * r, 0.08, 0.048 * r), 0.03);
  };
  const footLocal = (x, y, z) => { const q = toLeg(J, x, y, z), a = 0.14; return [q[0] * cos(a) - q[2] * sin(a), q[1] + HIPY, q[0] * sin(a) + q[2] * cos(a)]; };   // y: cao so với đất
  const foot = (x, y, z) => {
    const p = footLocal(x, y, z);
    let D = cap(...p, [0, 0.12, -0.006], [0, 0.062, -0.008], 0.036 * W, 0.037 * W); D = sm(D, ell(...p, 0, 0.052, -0.02, 0.039 * W, 0.036, 0.042), 0.02);
    D = sm(D, ell(...p, 0.001, 0.05, 0.034, 0.045 * W, 0.031, 0.066), 0.025);
    for (const [tx, tz, tr] of [[-0.027, 0.092, 0.0165], [-0.004, 0.098, 0.0145], [0.0165, 0.092, 0.0135], [0.0335, 0.08, 0.0125]]) D = sm(D, ell(...p, tx * W, 0.042, tz, tr, tr * 0.95, tr * 1.25), 0.008);
    return D;
  };
  const sole = (x, y, z) => { const [X, Y, Z] = footLocal(x, y, z), t = clamp((Z + 0.026) / 0.09, 0, 1), D = hypot(X - 0.002 * t, Z + 0.026 - t * 0.09) - lerp(0.045, 0.056, t) * W; return smx(D, abs(Y - 0.014) - 0.014, 0.009); };
  const strap = (x, y, z) => { const [X, Y, Z] = footLocal(x, y, z), D = foot(x, y, z) - 0.0075; return smx(smx(D, abs(Z - 0.047 - 0.12 * abs(X)) - (F ? 0.016 : 0.024), 0.005), 0.016 - Y, 0.004); };
  /* Đồ dán lên áo: lấy chính mặt áo đẩy ra vài mm nên luôn ôm sát */
  const placket = (x, y, z) => smx(shirt(x, y, z) - 0.0032, z < 0 ? 1 : box(x, y - 0.868, 0, 0.0135, 0.052, 1, 0.005), 0.003);
  const button = (x, y, z) => (z < 0 ? 1 : min(...[0.888, 0.856, 0.828].map(v => smx(shirt(x, y, z) - 0.0068, hypot(x, y - v) - 0.0072, 0.003))));
  const trim = (x, y, z) => { const q = toArm(J, x, y, z); return smx(shirt(x, y, z) - 0.0026, max(q[1] + 0.1, hypot(q[0], q[2]) - 0.11, -q[1] - 0.13), 0.004); };
  const pocket = (x, y, z) => smx(shirt(abs(x), y, z) - 0.004, z < 0 ? 1 : box(x - (F ? 0.054 : 0.063), y - 0.795, 0, 0.027, 0.029, 1, 0.009), 0.004);
  const under = (x, y, z) => sm(shirt(x, y, z), sm(pantsLong(x, y, z), cap(x, y, z, [0, 0.56, 0.02], [0, 0.4, 0.02], 0.09), 0.05), 0.04);
  const apron = (x, y, z) => smx(under(x, y, z) - 0.009, z < -0.02 ? 1 : sm(box(x, y - 0.51, 0, 0.14, 0.13, 1, 0.035), box(x, y - 0.75, 0, 0.078, 0.115, 1, 0.022), 0.03), 0.005);
  const apronPocket = (x, y, z) => smx(under(x, y, z) - 0.0145, z < -0.02 ? 1 : box(x, y - 0.535, 0, 0.066, 0.042, 1, 0.014), 0.005);
  return { J, shirt, collar, arm, neck, pantsLong, pantsShort, leg, foot, sole, strap, placket, button, trim, pocket, apron, apronPocket };
}

/* ---------- Đầu (toạ độ khớp đầu, cằm ở y = 0; game phóng to thêm). Mắt, miệng, chân mày là miếng dán cong theo mặt nên nét căng ở mọi cỡ ---------- */
const EX = 0.0465, EY = 0.0865;
/* Bộ đồ vẽ nét mặt: miếng dán và nét cọ cong theo mặt */
function headTools(skull) {
  const front = (x, y) => { let z = 0.15; for (let i = 0; i < 40; i++) z -= skull(abs(x), y, z) * 0.9; return z; };
  const put = (x, y, off) => { const z = front(x, y), h = 8e-4, s = (a, b, c) => skull(abs(a), b, c), n = [s(x + h, y, z) - s(x - h, y, z), s(x, y + h, z) - s(x, y - h, z), s(x, y, z + h) - s(x, y, z - h)], l = hypot(...n); return [[x + n[0] / l * off, y + n[1] / l * off, z + n[2] / l * off], n.map(v => v / l)]; };
  const sheet = (rows, fan) => { const P = [], N = [], I = []; for (const [x, y, o] of rows) { const [p, n] = put(x, y, o); P.push(...p); N.push(...n); } fan(I); return { P: Float32Array.from(P), N: Float32Array.from(N), I: Uint32Array.from(I) }; };
  /* Miếng tròn: ed(góc) → điểm trên mép */
  const disc = (cx, cy, ed, off, seg = 28, ring = 2) => { const R = [[cx, cy, off]]; for (let r = 1; r <= ring; r++) for (let j = 0; j < seg; j++) { const [x, y] = ed(j / seg * 2 * PI), t = r / ring; R.push([lerp(cx, x, t), lerp(cy, y, t), off]); }
    return sheet(R, I => { const at = (r, j) => 1 + (r - 1) * seg + j % seg; for (let j = 0; j < seg; j++) { I.push(0, at(1, j), at(1, j + 1)); for (let r = 1; r < ring; r++) I.push(at(r, j), at(r + 1, j), at(r + 1, j + 1), at(r, j), at(r + 1, j + 1), at(r, j + 1)); } }); };
  const oval = (cx, cy, rx, ry, off, seg, ring, tilt = 0) => disc(cx, cy, t => { const x = rx * cos(t), y = ry * sin(t); return [cx + x * cos(tilt) - y * sin(tilt), cy + x * sin(tilt) + y * cos(tilt)]; }, off, seg, ring);
  /* Nét cọ: đường cong qua các điểm, dày mỏng tuỳ chỗ, hai đầu bo */
  const stroke = (K, w, off, n = 18) => {
    const at = u => { const s = clamp(u, 0, 1) * (K.length - 1), i = min(K.length - 2, Math.floor(s)), t = s - i, p = j => K[clamp(j, 0, K.length - 1)], f = c => { const a = p(i - 1)[c], b = p(i)[c], d = p(i + 1)[c], e = p(i + 2)[c]; return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3); }; return [f(0), f(1), lerp(w[i], w[i + 1], t)]; };
    const R = []; for (let i = 0; i <= n; i++) { const u = i / n, [x, y, r] = at(u), a = at(u - 0.01), b = at(u + 0.01), dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy) || 1; if (!i) R.push([x - dx / l * r, y - dy / l * r, off]); R.push([x - dy / l * r, y + dx / l * r, off], [x + dy / l * r, y - dx / l * r, off]); if (i === n) R.push([x + dx / l * r, y + dy / l * r, off]); }
    return sheet(R, I => { I.push(0, 2, 1); for (let i = 0; i < n; i++) { const a = 1 + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } I.push(1 + n * 2, 2 + n * 2, 3 + n * 2); });
  };
  return { front, put, sheet, disc, oval, stroke, two: m => merge(m, mirror(m)) };
}
function headOf(F) {
  const RX = F ? 0.0225 : 0.021, RY = F ? 0.0285 : 0.0258;
  const skull = (x, y, z) => {   // x đã lấy trị tuyệt đối
    let D = ell(x, y, z, 0, 0.124, -0.006, 0.112, 0.104, 0.104);
    D = sm(D, ell(x, y, z, 0, 0.071, 0.008, F ? 0.1 : 0.103, 0.064, 0.09), 0.05);
    return sm(D, ell(x, y, z, 0, 0.021, 0.046, F ? 0.03 : 0.038, 0.02, 0.034), 0.045);
  };
  const H_ = headTools(skull), { front, oval, stroke, disc, two } = H_;
  const nz = front(0, 0.0665);
  const skin = (x, y, z) => {
    let D = skull(x, y, z);
    if (z > 0.03) D += 0.006 * sstep(1, 0.8, hypot((x - EX) / (RX - 0.001), (y - EY) / (RY - 0.001)));       // lõm nhẹ sau miếng mắt để không bao giờ lòi da
    D = sm(D, ell(x, y, z, 0, 0.0665, nz + 0.001, 0.0092, 0.0072, 0.0078), 0.009);                          // mũi hạt nút
    const a = x - 0.111, b = y - 0.083, c = z + 0.004, X = a * 0.94 - c * 0.34, Z = a * 0.34 + c * 0.94;       // tai
    return sm(D, smx(ell(X, b, Z, 0.004, 0, 0, 0.0115, 0.0275, 0.021), -ell(X, b, Z, 0.0155, 0.001, 0.004, 0.0075, 0.016, 0.0115), 0.006), 0.009);
  };
  const ec = a => [EX + RX * cos(a), EY + RY * sin(a)], IX = EX - 0.0012, IY = EY - 0.0012, irx = F ? 0.0182 : 0.0166, iry = F ? 0.0238 : 0.0214;
  const arc = (a0, a1, n, k = 1) => Array.from({ length: n }, (_, i) => { const [x, y] = ec(lerp(a0, a1, i / (n - 1))); return [EX + (x - EX) * k, EY + (y - EY) * k]; });
  const y0 = 0.047, mw = F ? 0.0155 : 0.0175, md = F ? 0.0148 : 0.0158;
  const face = {
    mat: ['trang', two(oval(EX, EY, RX, RY, 0.0004))],
    trong: ['trong', two(oval(IX, IY, irx, iry, 0.0012, 28, 4))],
    dongtu: ['den', two(oval(IX, IY + 0.0015, irx * 0.56, iry * 0.6, 0.002, 22, 1))],
    long: ['sang', merge(...[1, -1].flatMap(s => [oval(IX * s - 0.0058, IY + 0.0092, F ? 0.0064 : 0.0058, F ? 0.0074 : 0.0066, 0.0028, 16, 1, 0.3), oval(IX * s + 0.0062, IY - 0.0105, 0.0031, 0.0034, 0.0028, 12, 1)]))],
    mi: ['den', two(F ? stroke([...arc(2.75, 0.55, 5), [EX + RX + 0.0035, EY + 0.0135], [EX + RX + 0.0078, EY + 0.0185]], [0.0008, 0.0022, 0.0029, 0.0031, 0.0032, 0.0022, 0.0004], 0.0022, 24) : stroke(arc(2.7, 0.3, 5), [0.0006, 0.0017, 0.0022, 0.0021, 0.0008], 0.0022, 20))],
    nham_da: ['da', two(oval(EX, EY, RX + 0.0012, RY + 0.0012, 0.0006, 28, 3))],
    nham: ['den', two(stroke([[EX - 0.0195, EY - 0.006], [EX - 0.0115, EY + 0.0045], [EX, EY + 0.0085], [EX + 0.0115, EY + 0.0045], [EX + 0.0195, EY - 0.006]], [0.0014, 0.0026, 0.003, 0.0026, 0.0014], 0.0018))],
    may: ['may', two(stroke(F ? [[EX - 0.0145, EY + 0.0415], [EX, EY + 0.0465], [EX + 0.0165, EY + 0.0415]] : [[EX - 0.0165, EY + 0.0385], [EX, EY + 0.044], [EX + 0.0185, EY + 0.039]], F ? [0.0014, 0.0021, 0.0009] : [0.0026, 0.0034, 0.0014], 0.0012, 14))],
    ma: ['da', two(oval(0.0695, 0.0535, 0.021, 0.0135, 0.0009, 22, 4))],
    cuoi: ['mieng', disc(0, y0 - md * 0.42, t => { const c = cos(t), s = sin(t); return s < 0 ? [mw * Math.sign(c) * abs(c) ** 0.8, y0 + md * s] : [mw * c, y0 + 0.0022 * c * c * (1 - s) - 0.0012 * s]; }, 0.0012, 32, 2)],
    luoi: ['luoi', oval(0, y0 - md * 0.71, mw * 0.56, md * 0.215, 0.0018, 16, 1)],
    rang: ['trang', stroke([[-mw * 0.66, y0 - 0.0026], [0, y0 - 0.0036], [mw * 0.66, y0 - 0.0026]], [0.0011, 0.0016, 0.0011], 0.0018, 8)],
    mim: ['mieng', stroke([[-0.0135, 0.0445], [-0.007, 0.0402], [0, 0.0388], [0.007, 0.0402], [0.0135, 0.0445]], [0.001, 0.0017, 0.0019, 0.0017, 0.001], 0.0014)],
    meo: ['mieng', stroke([[-0.0135, 0.0445], [-0.0068, 0.0392], [0, 0.0432], [0.0068, 0.0392], [0.0135, 0.0445]], [0.001, 0.0016, 0.0016, 0.0016, 0.001], 0.0014, 24)],
    ria: ['may', two(stroke([[0.0015, 0.0565], [0.0085, 0.0578], [0.0165, 0.053], [0.0225, 0.0555]], [0.0026, 0.0038, 0.0027, 0.0006], 0.0014, 12))]
  };
  const zg = front(EX, EY) + 0.007, GR = RY + 0.0035, glasses = (x, y, z) => {
    let D = hypot(hypot(x - EX, y - EY + 0.001) - GR, z - zg + 0.55 * (x - EX) * (x > EX ? 1 : 0.55)) - 0.0023;
    D = min(D, cap(x, y, z, [0, EY + 0.006, zg + 0.012], [EX - GR + 0.001, EY + 0.004, zg + 0.0085], 0.002));
    return min(D, cap(x, y, z, [EX + GR - 0.001, EY + 0.005, zg - 0.0155], [0.1165, EY + 0.012, -0.01], 0.002));
  };
  return { skull, skin, front, face, glasses };
}

/* Đường chân tóc: độ cao thấp nhất của tóc theo góc quanh đầu (0 = trước mặt, PI = sau gáy) */
const LINE = { nam: [[0, 0.172], [0.55, 0.168], [0.95, 0.146], [1.25, 0.12], [1.5, 0.104], [1.75, 0.112], [2.0, 0.066], [2.4, 0.038], [PI, 0.03]], nu: [[0, 0.176], [0.5, 0.17], [0.95, 0.14], [1.3, 0.11], [1.55, 0.1], [1.78, 0.108], [2.05, 0.058], [2.4, 0.034], [PI, 0.026]] };
const hairline = (L, x, z) => { const t = atan2(abs(x), z + 0.008); for (let i = 1; i < L.length; i++) if (t <= L[i][0]) return lerp(L[i - 1][1], L[i][1], sstep(L[i - 1][0], L[i][0], t)); return L.at(-1)[1]; };
/* Tóc chibi: khối to, ít lọn nhưng lọn nào ra lọn đó */
function hairs(H, F) {
  const L = LINE[F ? 'nu' : 'nam'], up = [0, 0.13, -0.006];
  const waves = (x, y, z, n, amp) => amp * cos(atan2(x, z + 0.006) * n + 0.6 * sin(y * 40)) * sstep(0.235, 0.19, y);
  const coat = (t, amp = 0.0022, n = 11, lift = 0) => (x, y, z) => { const D = H.skull(abs(x), y, z) - t - 0.008 * sstep(0.16, 0.235, y) + waves(x, y, z, n, amp); return smx(D, (hairline(L, x, z) + lift - y) * 0.8, 0.016); };
  /* điểm nằm trên mặt đầu theo hướng (góc quanh, góc ngẩng), nhô ra off */
  const on = (a, e, off) => { const d = [sin(a) * cos(e), sin(e), cos(a) * cos(e)]; let r = 0.2; for (let i = 0; i < 40; i++) r -= H.skull(abs(up[0] + d[0] * r), up[1] + d[1] * r, up[2] + d[2] * r) * 0.85; return d.map((v, i) => up[i] + v * (r + off)); };
  const lock = (P, R, k = 0.012) => (x, y, z) => chain(x, y, z, P, R, k);
  const join = (base, locks, k = 0.009) => (x, y, z) => { let D = base(x, y, z); for (const f of locks) D = sm(D, f(x, y, z), k); return D; };
  const bang = (a0, a1, e1, r = 0.026, tip = 0.006) => lock([on(a0 * 0.6, 1.1, 0.004), on(lerp(a0, a1, 0.45), 0.72, 0.008), on(a1, e1 + 0.17, 0.0065), on(a1 * 1.03, e1, 0.004)], [r * 0.9, r, r * 0.62, tip]);
  const curtain = [bang(-0.12, -0.62, 0.24, 0.026), bang(-0.05, -0.98, 0.12, 0.024), bang(0.12, 0.45, 0.3, 0.025), bang(0.2, 0.86, 0.16, 0.025)];
  const styles = {
    /* Nam */
    ngan: () => join(coat(0.017, 0.0028, 9), [bang(-0.55, -0.72, 0.2, 0.027), bang(-0.3, -0.36, 0.2, 0.029), bang(-0.02, 0.02, 0.235, 0.029), bang(0.24, 0.4, 0.22, 0.028), bang(0.5, 0.82, 0.18, 0.025), lock([[-0.004, 0.236, -0.02], [0.004, 0.272, -0.03], [0.034, 0.292, -0.026]], [0.021, 0.0155, 0.003]), lock([[-0.012, 0.236, -0.03], [-0.026, 0.262, -0.044], [-0.056, 0.268, -0.05]], [0.019, 0.013, 0.003])]),
    dinh: () => join(coat(0.0095, 0, 9), [lock([on(-0.45, 0.62, 0.002), on(0, 0.62, 0.004), on(0.45, 0.62, 0.002)], [0.009, 0.013, 0.009])], 0.02),
    vuot: () => join(coat(0.015, 0.0022, 9), [-2, -1, 0, 1, 2].map(i => lock([on(i * 0.3, 0.42, 0.003), on(i * 0.27, 0.74, 0.022 - abs(i) * 0.002), on(i * 0.24 + 0.06, 1.12, 0.03 - abs(i) * 0.003), on(i * 0.4 + 0.2, 1.42, 0.012)], [0.012, 0.024, 0.026, 0.016]))),
    hoi: () => { const c = coat(0.0145, 0.0022, 10), S = [0, 1, 2].map(i => lock([-1.15, -0.6, 0, 0.6, 1.1].map(a => { const d = [sin(a), cos(a), 0.12 - i * 0.24]; let r = 0.2; for (let j = 0; j < 40; j++) r -= H.skull(abs(d[0] * r), 0.13 + d[1] * r, -0.006 + d[2] * r) * 0.8; return [d[0] * (r + 0.002), 0.13 + d[1] * (r + 0.002), -0.006 + d[2] * (r + 0.002)]; }), [0.0045, 0.004, 0.0038, 0.0034, 0.0012], 0.006)); return (x, y, z) => min(smx(smx(c(x, y, z), (y - 0.138 - 0.024 * sstep(0.0, -0.09, z)) * 0.9, 0.02), z - 0.012, 0.024), ...S.map(f => f(x, y, z))); },
    /* Nữ */
    dai: () => join((c => (x, y, z) => { const ax = abs(x); let B = ell(x, y, z, 0, 0.06, -0.05, 0.126, 0.14, 0.076); B = sm(B, ell(x, y, z, 0, -0.045, -0.078, 0.104, 0.1, 0.044), 0.05) + 0.003 * cos(x * 95) * sstep(0.1, 0, y);
      B = sm(B, chain(ax, y, z, [[0.092, 0.17, 0.042], [0.118, 0.105, 0.036], [0.116, 0.025, 0.034], [0.094, -0.055, 0.044]], [0.018, 0.0225, 0.0225, 0.007], 0.012), 0.012); return sm(c(x, y, z), B, 0.018); })(coat(0.0175, 0.0022, 9)), curtain),
    duoi: () => join(coat(0.0155, 0.0024, 9), [...curtain, lock([on(-0.92, 0.42, 0.006), on(-1.08, 0.08, 0.009), on(-1.06, -0.3, 0.01), on(-0.9, -0.68, 0.008)], [0.0165, 0.0155, 0.0135, 0.003]), lock([on(0.92, 0.42, 0.006), on(1.08, 0.08, 0.009), on(1.06, -0.3, 0.01), on(0.9, -0.68, 0.008)], [0.0165, 0.0155, 0.0135, 0.003]), lock([[0, 0.196, -0.1], [0, 0.216, -0.142], [0, 0.17, -0.186], [0, 0.075, -0.19], [0.012, -0.01, -0.152]], [0.022, 0.034, 0.046, 0.04, 0.007], 0.016)]),
    bui: () => join(coat(0.0155, 0.0024, 9), [...curtain, lock([on(-0.92, 0.42, 0.006), on(-1.08, 0.08, 0.009), on(-1.06, -0.3, 0.01), on(-0.9, -0.68, 0.008)], [0.015, 0.014, 0.012, 0.003]), lock([on(0.92, 0.42, 0.006), on(1.08, 0.08, 0.009), on(1.06, -0.3, 0.01), on(0.9, -0.68, 0.008)], [0.015, 0.014, 0.012, 0.003]), (x, y, z) => ell(x, y, z, 0, 0.272, -0.034, 0.056, 0.049, 0.056) + 0.0026 * sin(atan2(z + 0.034, x) * 2 + (y - 0.272) * 95)]),
    ngang: () => join((c => (x, y, z) => { let B = ell(x, y, z, 0, 0.092, -0.014, 0.139, 0.125, 0.122) + 0.0024 * cos(atan2(x, z) * 13) * sstep(0.13, 0.05, y); B = smx(B, 0.006 - y, 0.03); B = smx(B, z - 0.05 + 0.3 * max(0, 0.06 - y), 0.02); return sm(c(x, y, z), B, 0.018); })(coat(0.019, 0.0022, 9)), [-3, -2, -1, 0, 1, 2, 3].map(i => bang(i * 0.2, i * 0.27, 0.235 - 0.012 * abs(i), 0.0245, 0.0125))),
    chung: () => join(coat(0.0115, 0.0018, 9), [lock([on(-0.95, 0.32, 0.004), on(-1.13, 0.0, 0.006), on(-1.08, -0.45, 0.006)], [0.013, 0.0125, 0.003]), lock([on(0.95, 0.32, 0.004), on(1.13, 0.0, 0.006), on(1.08, -0.45, 0.006)], [0.013, 0.0125, 0.003]), lock([[0, 0.07, -0.098], [0, 0.03, -0.128], [0, -0.05, -0.118]], [0.022, 0.03, 0.007])])
  };
  const bow = (x, y, z) => { const a = abs(x), b = y - 0.212, c = z + 0.119, q = [a * 0.88 + b * 0.24, b * 0.94 - a * 0.24]; return sm(ell(q[0], q[1], c, 0.03, 0, 0, 0.027, 0.0195, 0.0125), ell(a, b, c, 0, 0, 0, 0.0105, 0.012, 0.0155), 0.004); };
  return { ...Object.fromEntries(Object.entries(styles).filter(([k]) => (F ? ['dai', 'duoi', 'bui', 'ngang', 'chung'] : ['ngan', 'dinh', 'vuot', 'hoi']).includes(k)).map(([k, f]) => [k, f()])), bow };
}

/* ---------- Anh Ken, chủ quán: vai rộng, ngực nở, bắp tay căng ống tay áo; sơ mi trắng bỏ thùng, quần tây, giày da ---------- */
function kenBody() {
  const J = JOINT.ken, UP = UPPER;
  const trunk = (x, y, z) => {   // x đã lấy trị tuyệt đối
    let D = ell(x, y, z, 0, 0.828, -0.008, 0.172, 0.118, 0.108);
    D = sm(D, ell(x, y, z, 0.073, 0.842, 0.056, 0.08, 0.06, 0.06), 0.022);                        // cơ ngực
    D = sm(D, ell(x, y, z, 0.112, 0.765, -0.012, 0.062, 0.1, 0.08), 0.045);                       // xô
    D = sm(D, ell(x, y, z, 0, 0.665, 0.002, 0.116, 0.12, 0.092), 0.06);
    return sm(D, cap(x, y, z, [0.024, 0.93, -0.008], [J.SW * 0.86, SY + 0.002, -0.002], 0.054, 0.068), 0.04);
  };
  const sleeveR = (q, off) => { let S = ell(...q, 0.002, -0.008, 0, 0.084 + off, 0.076, 0.082 + off); S = sm(S, cap(...q, [0, -0.04, 0.002], [0, -0.17, 0.004], 0.072 + off, 0.068 + off), 0.03); S = sm(S, ell(...q, 0, -0.095, 0.028, 0.066 + off, 0.056, 0.064 + off), 0.018); return sm(S, ell(...q, 0, -0.1, -0.03, 0.062 + off, 0.056, 0.054 + off), 0.018); };
  const END = 0.142;
  const shirt = (x, y, z) => {
    const q = toArm(J, x, y, z); let S = smx(sleeveR(q, 0), -END - q[1], 0.01); S = smx(S, -cap(...q, [0, -0.115, 0.003], [0, -0.24, 0.003], 0.058, 0.062), 0.006);
    let D = sm(trunk(x, y, z), S, 0.026); D = smx(D, 0.585 - y, 0.012);
    return smx(D, -cap(x, y, z, [0, 0.94, 0.006], [0, 1.1, 0.03], 0.062), 0.008);
  };
  const cuff = (x, y, z) => { const q = toArm(J, x, y, z); return smx(smx(sleeveR(q, 0.0055), abs(q[1] + END - 0.012) - 0.0135, 0.006), -sleeveR(q, -0.008), 0.003); };   // tay áo xắn lên, bó sát bắp tay
  const arm = (x, y, z) => {
    const u = toArm(J, x, y, z), e = [u[0], u[1] + UP, u[2]];
    let D = cap(...u, [0, -0.04, 0.002], [0, -0.16, 0], 0.062, 0.052); D = sm(D, ell(...e, 0, -0.045, 0.002, 0.054, 0.068, 0.054), 0.02); D = sm(D, cap(...e, [0, -0.02, 0], [0, -0.15, 0.002], 0.047, 0.036), 0.02);
    D = sm(D, ell(...e, -0.003, -0.2, 0.0, 0.041, 0.044, 0.048), 0.014); D = sm(D, ell(...e, -0.013, -0.222, 0.004, 0.033, 0.028, 0.041), 0.012);          // nắm tay
    return sm(D, chain(...e, [[0.004, -0.184, 0.026], [0.004, -0.182, 0.052], [0.003, -0.176, 0.073]], [0.0165, 0.0158, 0.0145]), 0.008);   // ngón cái chìa ra trước: đưa tay lên là "số một"
  };
  const neck = (x, y, z) => cap(x, y, z, [0, 0.87, -0.006], [0, 1.03, 0], 0.056, 0.053);
  const collar = (x, y, z) => { const v = y - 0.944 + 0.34 * z, rr = hypot(x, z * 0.96 - 0.004), R = 0.0685 + 0.6 * max(0, 0.016 - v), D = smx(abs(rr - R) - 0.0085, abs(v) - 0.024, 0.01); return z > 0 ? smx(D, 0.013 + 0.55 * (0.024 + v) - abs(x) - (z < 0.03 ? 1 : 0), 0.007) : D; };
  const pants = (x, y, z) => {
    const q = toLeg(J, x, y, z); let D = cap(...q, [0, -0.01, 0], [0, -0.2, 0.004], 0.077, 0.066); D = sm(D, cap(...q, [0, -0.2, 0.004], [0, -0.47, -0.002], 0.064, 0.06), 0.02); D = sm(D, ell(...q, 0, -0.1, 0.012, 0.074, 0.09, 0.072), 0.02);
    D = smx(D, -0.444 - q[1], 0.01); D = smx(D, -cap(...q, [0, -0.425, -0.002], [0, -0.56, -0.002], 0.046, 0.05), 0.006);
    return smx(sm(D, sm(ell(x, y, z, 0, 0.565, -0.004, 0.132, 0.085, 0.108), trunk(x, y, z) - 0.003, 0.02), 0.03), y - 0.624, 0.004);
  };
  const waist = (x, y, z) => min(trunk(x, y, z), pants(x, min(y, 0.615), z));
  const belt = (x, y, z) => smx(smx(waist(x, y, z) - 0.0075, abs(y - 0.614) - 0.0145, 0.005), -waist(x, y, z) - 0.006, 0.003);
  const buckle = (x, y, z) => smx(smx(waist(x, y, z) - 0.0125, z < 0 ? 1 : box(x, y - 0.614, 0, 0.021, 0.0155, 1, 0.004), 0.003), -(z < 0 ? 1 : box(x, y - 0.614, 0, 0.0125, 0.0075, 1, 0.002)), 0.002);
  const local = (x, y, z) => { const q = toLeg(J, x, y, z), a = 0.16; return [q[0] * cos(a) - q[2] * sin(a), q[1] + HIPY, q[0] * sin(a) + q[2] * cos(a)]; };
  const shoe = (x, y, z) => { const [X, Y, Z] = local(x, y, z); let D = ell(X, Y, Z, 0, 0.05, -0.022, 0.046, 0.06, 0.05); D = sm(D, ell(X, Y, Z, 0.002, 0.036, 0.046, 0.0475, 0.034, 0.08), 0.025); const s = smx(hypot(X - 0.001, max(0, abs(Z - 0.028) - 0.05)) - 0.0475, abs(Y - 0.0075) - 0.0085, 0.004); return min(smx(D, 0.006 - Y, 0.006), s); };
  const placket = (x, y, z) => smx(shirt(x, y, z) - 0.003, z < 0 ? 1 : box(x, y - 0.76, 0, 0.0135, 0.168, 1, 0.004), 0.003);
  const button = (x, y, z) => (z < 0 ? 1 : min(...[0.9, 0.858, 0.812, 0.762, 0.712, 0.662].map(v => smx(shirt(x, y, z) - 0.0065, hypot(x, y - v) - 0.0072, 0.003))));
  // nếp vải căng toả ra từ nút áo ngực và ở bắp tay
  const line = (x, y, a, b, r) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1); return hypot(x - a[0] - dx * t, y - a[1] - dy * t) - r * (1 - 0.75 * t); };
  const folds = (x, y, z) => {
    const c = z < 0.02 ? 1 : min(line(x, y, [0.019, 0.858], [0.062, 0.872], 0.0021), line(x, y, [0.019, 0.852], [0.058, 0.846], 0.0021), line(x, y, [0.019, 0.812], [0.054, 0.822], 0.0019), line(x, y, [0.019, 0.806], [0.047, 0.798], 0.0017), line(x, y, [0.136, 0.862], [0.098, 0.85], 0.0024), line(x, y, [0.139, 0.848], [0.107, 0.831], 0.002));
    const q = toArm(J, x, y, z), a = q[2] < 0 ? 1 : min(line(q[0], q[1], [-0.055, -0.055], [0.004, -0.068], 0.0024), line(q[0], q[1], [0.06, -0.112], [0.004, -0.104], 0.0024), line(q[0], q[1], [-0.055, -0.118], [-0.008, -0.122], 0.002));
    return smx(shirt(x, y, z) - 0.0016, min(c, a), 0.0015);
  };
  return { J, shirt, cuff, arm, neck, collar, pants, belt, buckle, shoe, placket, button, folds };
}
/* Mặt anh Ken: hàm vuông, tai vểnh, mắt cười hơi híp, mày rậm, mũi to, cười hở răng, tóc đen rẽ ngôi vuốt sang hai bên */
function kenHead(H0) {
  const X0 = 0.0455, Y0 = 0.088, RX = 0.0218, RY = 0.0138;
  const skull = (x, y, z) => { let D = ell(x, y, z, 0, 0.126, -0.006, 0.109, 0.104, 0.104); D = sm(D, ell(x, y, z, 0, 0.069, 0.008, 0.101, 0.066, 0.09), 0.045); D = sm(D, ell(x, y, z, 0.052, 0.036, 0.022, 0.044, 0.036, 0.052), 0.04); return sm(D, ell(x, y, z, 0, 0.014, 0.046, 0.043, 0.022, 0.036), 0.035); };
  const H = headTools(skull), { front, oval, stroke, disc, two } = H, nz = front(0, 0.066), nb = front(0, 0.096) - 0.003;
  const skin = (x, y, z) => {
    let D = skull(x, y, z); if (z > 0.03) D += 0.0055 * sstep(1, 0.8, hypot((x - X0) / (RX - 0.001), (y - Y0) / (RY - 0.001)));
    D = sm(D, ell(x, y, z, 0, 0.066, nz + 0.003, 0.0118, 0.0086, 0.0108), 0.009); D = sm(D, ell(x, y, z, 0.0098, 0.0635, nz - 0.001, 0.0068, 0.0058, 0.0072), 0.006); D = sm(D, cap(x, y, z, [0, 0.096, nb], [0, 0.07, nz], 0.0045, 0.0072), 0.012);
    const a = x - 0.112, b = y - 0.08, c = z + 0.004, X = a * 0.86 - c * 0.5, Z = a * 0.5 + c * 0.86;
    return sm(D, smx(ell(X, b, Z, 0.006, 0, 0, 0.0115, 0.0295, 0.023), -ell(X, b, Z, 0.0175, 0.001, 0.004, 0.0075, 0.018, 0.013), 0.006), 0.009);
  };
  const ec = (a, k = 1) => [X0 + RX * cos(a) * k, Y0 + RY * sin(a) * k], arc = (a0, a1, n, k) => Array.from({ length: n }, (_, i) => ec(lerp(a0, a1, i / (n - 1)), k)), y0 = 0.0452, mw = 0.0268, md = 0.0175;
  const face = {
    mat: ['trang', two(oval(X0, Y0, RX, RY, 0.0004))], trong: ['trong', two(oval(X0 - 0.0006, Y0 + 0.0004, 0.0136, 0.0132, 0.0012, 28, 4))], dongtu: ['den', two(oval(X0 - 0.0006, Y0 + 0.001, 0.0084, 0.0088, 0.002, 22, 1))],
    long: ['sang', merge(...[1, -1].flatMap(s => [oval(X0 * s - 0.0052, Y0 + 0.0056, 0.0044, 0.0044, 0.0028, 16, 1, 0.3), oval(X0 * s + 0.0052, Y0 - 0.006, 0.0023, 0.0023, 0.0028, 12, 1)]))],
    mi: ['den', two(merge(stroke([...arc(2.95, 0.25, 6), [X0 + RX + 0.0038, Y0 - 0.0002]], [0.001, 0.0024, 0.003, 0.0031, 0.003, 0.0024, 0.0006], 0.0022, 24)))],
    nepmi: ['nep', two(stroke(arc(2.6, 0.32, 5, 1.36), [0.0003, 0.0009, 0.0011, 0.001, 0.0003], 0.0012, 14))],
    nham_da: ['da', two(oval(X0, Y0, RX + 0.0012, RY + 0.0014, 0.0006, 28, 3))], nham: ['den', two(stroke([[X0 - 0.02, Y0 - 0.006], [X0 - 0.0115, Y0 + 0.003], [X0, Y0 + 0.0062], [X0 + 0.0115, Y0 + 0.003], [X0 + 0.021, Y0 - 0.0062]], [0.0014, 0.0026, 0.003, 0.0026, 0.0012], 0.0018))],
    may: ['may', two(stroke([[X0 - 0.021, Y0 + 0.0238], [X0 - 0.008, Y0 + 0.0288], [X0 + 0.009, Y0 + 0.0308], [X0 + 0.0265, Y0 + 0.0232]], [0.0042, 0.0056, 0.0049, 0.0012], 0.0013, 16))],
    ma: ['da', two(oval(0.0705, 0.054, 0.0195, 0.0125, 0.0009, 22, 4))],
    cuoi: ['mieng', disc(0, y0 - md * 0.36, t => { const c = cos(t), s = sin(t); return s < 0 ? [mw * Math.sign(c) * abs(c) ** 0.75, y0 + md * s * 0.92] : [mw * c, y0 + 0.0048 * c * c * (1 - s) - 0.001 * s]; }, 0.0012, 36, 2)],
    rang: ['trang', disc(0, y0 - 0.0036, t => { const c = cos(t), s = sin(t), x = mw * 0.84 * Math.sign(c) * abs(c) ** 0.7; return [x, s < 0 ? y0 - 0.0028 + 0.0074 * s + 0.0044 * (x / mw) ** 2 : y0 - 0.0022 + 0.0042 * (x / mw) ** 2]; }, 0.0019, 32, 1)],
    luoi: ['luoi', oval(0, y0 - md * 0.72, mw * 0.46, md * 0.14, 0.0018, 16, 1)],
    ria: ['ria', two(stroke([[0.0022, 0.0545], [0.0105, 0.0552], [0.02, 0.0512], [0.0265, 0.0478]], [0.0011, 0.002, 0.0015, 0.0004], 0.0012, 12))],
    nepcuoi: ['nep', two(stroke([[0.0302, 0.0522], [0.0326, 0.0475], [0.0322, 0.0425]], [0.0003, 0.001, 0.0003], 0.0012, 8))]
  };
  /* tóc */
  const L = [[0, 0.183], [0.5, 0.181], [0.9, 0.163], [1.2, 0.128], [1.5, 0.108], [1.75, 0.112], [2.0, 0.06], [2.4, 0.036], [PI, 0.028]], up = [0, 0.13, -0.006];
  const on = (a, e, off) => { const d = [sin(a) * cos(e), sin(e), cos(a) * cos(e)]; let r = 0.2; for (let i = 0; i < 40; i++) r -= skull(abs(up[0] + d[0] * r), up[1] + d[1] * r, up[2] + d[2] * r) * 0.85; return d.map((v, i) => up[i] + v * (r + off)); };
  const coat = (x, y, z) => smx(skull(abs(x), y, z) - 0.0095 - 0.014 * sstep(0.165, 0.235, y), (hairline(L, x, z) - y) * 0.8, 0.012);
  const wave = (a0, d, R) => { const P = d.map(([a, e, o]) => on(a0 + a, e, o)); return (x, y, z) => chain(x, y, z, P, R, 0.012); };
  const locks = [
    wave(-0.12, [[0, 0.8, 0.008], [0.34, 0.86, 0.036], [0.78, 0.7, 0.036], [1.12, 0.44, 0.016]], [0.013, 0.026, 0.027, 0.01]), wave(-0.12, [[0.02, 1.02, 0.014], [0.55, 1.08, 0.036], [1.2, 0.82, 0.028], [1.52, 0.42, 0.01]], [0.018, 0.027, 0.026, 0.01]),
    wave(-0.12, [[-0.05, 0.8, 0.008], [-0.36, 0.86, 0.033], [-0.72, 0.7, 0.033], [-1.0, 0.42, 0.014]], [0.012, 0.024, 0.026, 0.01]), wave(-0.12, [[-0.06, 1.02, 0.014], [-0.6, 1.08, 0.034], [-1.1, 0.82, 0.027], [-1.36, 0.42, 0.01]], [0.018, 0.026, 0.026, 0.01]),
    wave(0, [[0.1, 1.3, 0.018], [1.9, 1.25, 0.02], [2.4, 0.9, 0.012]], [0.026, 0.028, 0.016]), wave(0, [[-0.3, 1.3, 0.018], [-1.9, 1.25, 0.02], [-2.4, 0.9, 0.012]], [0.026, 0.028, 0.016])
  ], strand = wave(0, [[0.3, 0.8, 0.034], [0.46, 0.6, 0.018], [0.44, 0.44, 0.01], [0.26, 0.34, 0.006]], [0.0062, 0.0054, 0.0044, 0.0012]);
  const hair = (x, y, z) => { let D = coat(x, y, z); for (const f of locks) D = sm(D, f(x, y, z), 0.0065); return sm(D, strand(x, y, z), 0.004); };
  return { ...H, skull, skin, face, hair };
}

/* ---------- Lấy mặt: surface nets, rồi ép từng đỉnh về đúng mặt cong ---------- */
function mesh(f, [x0, y0, z0], [x1, y1, z1], s) {
  const nx = Math.ceil((x1 - x0) / s) + 1, ny = Math.ceil((y1 - y0) / s) + 1, nz = Math.ceil((z1 - z0) / s) + 1, V = new Float32Array(nx * ny * nz).fill(1), id = (i, j, k) => i + nx * (j + ny * k), B = 6;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {   // bỏ qua khối ở xa mặt cong
    if (abs(f(x0 + (i + B / 2) * s, y0 + (j + B / 2) * s, z0 + (k + B / 2) * s)) > B * s * 1.6) { const v = f(x0 + (i + B / 2) * s, y0 + (j + B / 2) * s, z0 + (k + B / 2) * s); for (let c = k; c < min(nz, k + B); c++) for (let b = j; b < min(ny, j + B); b++) for (let a = i; a < min(nx, i + B); a++) V[id(a, b, c)] = v; continue; }
    for (let c = k; c < min(nz, k + B); c++) for (let b = j; b < min(ny, j + B); b++) for (let a = i; a < min(nx, i + B); a++) V[id(a, b, c)] = f(x0 + a * s, y0 + b * s, z0 + c * s);
  }
  const at = new Int32Array(V.length).fill(-1), P = [], I = [], C = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = id(i, j, k); let m = 0; for (let c = 0; c < 8; c++) if (V[o + C[c]] < 0) m |= 1 << c; if (!m || m === 255) continue;
    let X = 0, Y = 0, Z = 0, n = 0; for (const [a, b] of E) { const u = V[o + C[a]], v = V[o + C[b]]; if (u < 0 === v < 0) continue; const t = u / (u - v), p = q => [q & 1, q >> 1 & 1, q >> 2], A = p(a), Q = p(b); X += lerp(A[0], Q[0], t); Y += lerp(A[1], Q[1], t); Z += lerp(A[2], Q[2], t); n++; }
    at[o] = P.length / 3; P.push(x0 + (i + X / n) * s, y0 + (j + Y / n) * s, z0 + (k + Z / n) * s);
  }
  const quad = (a, b, c, d, flip) => { if (min(a, b, c, d) < 0) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = id(i, j, k), v = V[o] < 0;
    if (v !== V[o + 1] < 0) quad(at[o - nx - nx * ny], at[o - nx * ny], at[o], at[o - nx], !v);
    if (v !== V[o + nx] < 0) quad(at[o - 1 - nx * ny], at[o - 1], at[o], at[o - nx * ny], !v);
    if (v !== V[o + nx * ny] < 0) quad(at[o - 1 - nx], at[o - nx], at[o], at[o - 1], !v);
  }
  const N = new Float32Array(P.length), h = s * 0.35, grad = (x, y, z) => [f(x + h, y, z) - f(x - h, y, z), f(x, y + h, z) - f(x, y - h, z), f(x, y, z + h) - f(x, y, z - h)].map(v => v / (2 * h));
  for (let i = 0; i < P.length; i += 3) {
    for (let it = 0; it < 3; it++) { const g = grad(P[i], P[i + 1], P[i + 2]), l2 = max(0.25, g[0] ** 2 + g[1] ** 2 + g[2] ** 2), d = clamp(f(P[i], P[i + 1], P[i + 2]), -s, s); for (let c = 0; c < 3; c++) P[i + c] -= g[c] / l2 * d; }
    const g = grad(P[i], P[i + 1], P[i + 2]), l = hypot(...g) || 1; for (let c = 0; c < 3; c++) N[i + c] = g[c] / l;
  }
  // chỗ hàm phẳng lì không có hướng → lấy hướng của các tam giác quanh đỉnh (hướng bằng 0 làm GPU ra NaN)
  const T = new Float32Array(N.length); for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], u = [0, 1, 2].map(q => P[b + q] - P[a + q]), v = [0, 1, 2].map(q => P[c + q] - P[a + q]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const o of [a, b, c]) for (let q = 0; q < 3; q++) T[o + q] += n[q]; }
  for (let i = 0; i < N.length; i += 3) { const l = hypot(T[i], T[i + 1], T[i + 2]); if (N[i] * T[i] + N[i + 1] * T[i + 1] + N[i + 2] * T[i + 2] < 0.2 * l) for (let q = 0; q < 3; q++) N[i + q] = l > 0 ? T[i + q] / l : q === 1 ? 1 : 0; }
  return { P: Float32Array.from(P), N, I: Uint32Array.from(I) };
}
const merge = (...L) => { const P = [], N = [], I = []; for (const m of L) { const o = P.length / 3; P.push(...m.P); N.push(...m.N); for (const i of m.I) I.push(i + o); } return { P: Float32Array.from(P), N: Float32Array.from(N), I: Uint32Array.from(I) }; };
const mirror = m => { const P = m.P.slice(), N = m.N.slice(), I = m.I.slice(); for (let i = 0; i < P.length; i += 3) { P[i] *= -1; N[i] *= -1; } for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; return { P, N, I }; };

/* ---------- Xương mềm: mỗi khớp có thêm xương nửa góc để khuỷu, gối, vai, háng không bẹp ---------- */
const B = { pelvis: 0, th: 1, sh: 3, spine: 5, shp: 6, el: 8, hipH: 10, knH: 12, shH: 14, elH: 16 };   // xương có cặp: số lẻ thêm 1 cho bên phải
function weights(g, kind, x, y, z) {
  const J = JOINT[g], R = x < 0 ? 1 : 0, ax = abs(x), W = new Map(), add = (b, w) => w > 0.004 && W.set(b, (W.get(b) || 0) + w), tri = (u, a, h, c, w) => { add(a, w * max(0, 1 - 2 * u)); add(h, w * (1 - abs(2 * u - 1))); add(c, w * max(0, 2 * u - 1)); };
  if (kind === 'leg') {
    const q = toLeg(J, ax, y, z), knee = sstep(-0.165, -0.275, q[1]), hip = sstep(0.04, -0.07, q[1]), side = sstep(-0.025, 0.025, x);
    if (q[1] < -0.1) tri(knee, B.th + R, B.knH + R, B.sh + R, 1); else for (const [r, w] of [[0, side], [1, 1 - side]]) tri(hip, B.pelvis, B.hipH + r, B.th + r, w);
  } else if (kind === 'apron') { const s = sstep(0.72, 0.62, y), t = sstep(0.54, 0.4, y) * 0.55; add(B.spine, 1 - s); add(B.pelvis, s * (1 - t)); for (const [r, w] of [[0, sstep(-0.08, 0.08, x)], [1, 1 - sstep(-0.08, 0.08, x)]]) add(B.hipH + r, s * t * w); } else {
    const q = toArm(J, ax, y, z), far = hypot(q[0], q[2]), on = kind === 'arm' ? 1 : sstep(0.125, 0.074, far) * sstep(-0.05, 0.02, -q[1] + (ax - J.SW) * 0.3), el = sstep(-0.12, -0.21, q[1]);
    if (kind === 'arm' && q[1] < -0.08) tri(el, B.shp + R, B.elH + R, B.el + R, 1);
    else { const u = kind === 'arm' ? sstep(-0.012, 0.035, -q[1]) : on, s = sstep(0.7, 0.6, y); tri(u, -1, B.shH + R, B.shp + R, 1); const b = W.get(-1) || 0; W.delete(-1); add(B.spine, b * (1 - s)); add(B.pelvis, b * s); }
  }
  const L = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4), T = L.reduce((s, a) => s + a[1], 0); while (L.length < 4) L.push([0, 0]);
  const w = L.map(a => Math.round(a[1] / T * 255)); w[0] += 255 - w.reduce((a, b) => a + b, 0); return [L.map(a => a[0]), w];
}

/* ---------- Danh sách phần cần nặn ---------- */
let parts = [], job = 0; const only = arg('chi')?.split(',');
/* o: slot màu, tri: số tam giác tối đa, err: sai số cho phép (m), hide: hàm khoảng cách của lớp che ngoài, ao: cảnh để tính bóng khuất */
function add(name, slot, f, lo, hi, cell, o) {
  if (only && !only.some(p => name.startsWith(p))) return;
  if (isMainThread || job++ % workerData.n !== workerData.id) return;   // chia việc cho các luồng
  if (Array.isArray(f)) f = f[0]();
  const t0 = Date.now(); let m = typeof f === 'function' ? mesh(f, lo, hi, cell) : f, raw = m.I.length / 3;
  if (o.hide) { const h = Array.from({ length: m.P.length / 3 }, (_, i) => o.hide(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]) < 0), I = []; for (let i = 0; i < m.I.length; i += 3) if (!(h[m.I[i]] && h[m.I[i + 1]] && h[m.I[i + 2]])) I.push(m.I[i], m.I[i + 1], m.I[i + 2]); m.I = Uint32Array.from(I); }
  const cut = (I, tri, err) => (I.length / 3 <= tri && !err ? I : MS.simplifyWithAttributes(I, m.P, 3, m.N, 3, [o.nw ?? 0.012, o.nw ?? 0.012, o.nw ?? 0.012], null, min(tri * 3, I.length), err, ['ErrorAbsolute'])[0]);
  const I0 = o.keep ? m.I : cut(m.I, o.tri, o.err ?? 0.004), I1 = o.far === 0 ? new Uint32Array(0) : cut(I0, Math.round(min(o.tri, I0.length / 3) * (o.far ?? 0.3)), 0.02);
  const map = new Map(), P = [], N = [], ao = [], tint = [], si = [], sw = [];
  for (const v of I0) {
    if (map.has(v)) continue; map.set(v, P.length / 3); const p = [m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]], n = [m.N[v * 3], m.N[v * 3 + 1], m.N[v * 3 + 2]]; P.push(...p); N.push(...n);
    let occ = 0, w = 0; if (o.ao) for (const [d, k] of [[0.008, 1], [0.02, 0.9], [0.045, 0.7], [0.09, 0.45]]) { occ += k * clamp(1 - o.ao(...p.map((a, i) => a + n[i] * d)) / d, 0, 1); w += k; }
    ao.push(Math.round(255 * (1 - (w ? occ / w : 0) * 0.85))); tint.push(Math.round(255 * clamp(o.tint ? o.tint(...p) : 0, 0, 1)));
    if (o.w) { const [a, b] = weights(o.g, o.w, ...p); si.push(...a); sw.push(...b); }
  }
  for (let i = 0; i < N.length; i += 3) if (!(hypot(N[i], N[i + 1], N[i + 2]) > 0.9)) throw new Error(name + ": có đỉnh hỏng hướng mặt");
  parts.push({ order: job, name, slot, P, N, ao, tint, si, sw, I0: [...I0].map(v => map.get(v)), I1: [...I1].map(v => map.get(v)) });
  console.log(name.padEnd(14), slot.padEnd(7), String(raw).padStart(7), '→', String(I0.length / 3).padStart(5), '/', String(I1.length / 3).padStart(4), 'tam giác', P.length / 3, 'đỉnh', Date.now() - t0 + 'ms');
}

if (isMainThread) {
  const n = max(1, min(4, os.availableParallelism() >> 1));
  parts = (await Promise.all(Array.from({ length: n }, (_, id) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { id, n, argv: process.argv } }); w.once('message', ok); w.once('error', no); })))).flat().sort((a, b) => a.order - b.order);
} else { for (const g of ['nam', 'nu']) sculpt(g); sculptKen(); }

function sculptKen() {
  const g = 'ken', M = kenBody(), H = kenHead(), fold = f => (x, y, z) => f(abs(x), y, z), chin = (x, y, z) => ell(x, y, z, 0, 1.2, 0.01, 0.23, 0.24, 0.21);
  const all = (x, y, z) => { const a = abs(x); return min(M.shirt(a, y, z), M.cuff(a, y, z), M.pants(a, y, z), M.arm(a, y, z), M.shoe(a, y, z), chin(x, y, z), y); }, S = { g, ao: all }, inShirt = (x, y, z) => M.shirt(abs(x), y, z) + 0.001;
  add('ken_ao', 'ao', fold(M.shirt), [-0.38, 0.56, -0.16], [0.38, 1.0, 0.2], 0.0066, { ...S, w: 'torso', tri: 1150, err: 0.0021, nw: 0.014, hide: (x, y, z) => M.pants(abs(x), y, z) + 0.012 });
  add('ken_nut', 'vien', [() => merge(mesh(fold(M.placket), [-0.03, 0.58, 0], [0.03, 0.95, 0.2], 0.0028), mesh(fold(M.cuff), [-0.38, 0.62, -0.1], [0.38, 0.95, 0.12], 0.0036))], 0, 0, 0, { ...S, w: 'torso', tri: 420, err: 0.0024, far: 0.4, hide: inShirt });
  add('ken_cuc', 'trang', fold(M.button), [-0.014, 0.645, 0.02], [0.014, 0.915, 0.17], 0.002, { ...S, w: 'torso', tri: 84, err: 0.0012, far: 0, hide: inShirt });
  add('ken_nepao', 'nep', fold(M.folds), [-0.24, 0.76, -0.02], [0.24, 0.95, 0.18], 0.0026, { ...S, ao: null, w: 'torso', tri: 300, err: 0.0022, far: 0, hide: inShirt });
  add('ken_co', 'vien', fold(M.collar), [-0.12, 0.88, -0.12], [0.12, 1.01, 0.12], 0.0032, { ...S, w: 'torso', tri: 300, err: 0.0014, hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.006 });
  add('ken_tay', 'da', fold(M.arm), [-0.48, 0.48, -0.09], [0.48, 0.95, 0.12], 0.0044, { ...S, w: 'arm', tri: 900, err: 0.0017, hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.004, tint: (x, y, z) => { const q = toArm(M.J, abs(x), y, z); return sstep(-0.365, -0.4, q[1]) * 0.45; } });
  add('ken_cobe', 'da', fold(M.neck), [-0.08, 0.86, -0.08], [0.08, 1.05, 0.08], 0.005, { ...S, w: 'torso', tri: 90, err: 0.002, hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.008 });
  add('ken_quandai', 'quan', fold(M.pants), [-0.2, 0.05, -0.14], [0.2, 0.68, 0.16], 0.0068, { ...S, w: 'leg', tri: 700, err: 0.0028, hide: (x, y, z) => (y > 0.6 ? 1 : M.shirt(abs(x), y, z) + 0.02) });
  add('ken_that', 'that', fold(M.belt), [-0.17, 0.58, -0.15], [0.17, 0.65, 0.17], 0.0042, { ...S, w: 'torso', tri: 260, err: 0.0022, far: 0.4 });
  add('ken_khoa', 'khoa', fold(M.buckle), [-0.03, 0.59, 0.03], [0.03, 0.64, 0.17], 0.0022, { ...S, ao: null, w: 'torso', tri: 120, err: 0.0008, far: 0 });
  add('ken_giay', 'giay', fold(M.shoe), [-0.2, -0.01, -0.12], [0.2, 0.13, 0.18], 0.0044, { ...S, w: 'leg', tri: 420, err: 0.0022, far: 0.35, ao: (x, y, z) => min(M.pants(abs(x), y, z), M.shoe(abs(x), y, z), y + 0.004) });
  const sk = fold(H.skin), nose = H.front(0, 0.066);
  add('ken_dau', 'da', sk, [-0.14, -0.02, -0.125], [0.14, 0.24, 0.135], 0.0034, { g, tri: 1500, err: 0.0006, nw: 0.004, far: 0.4, ao: sk, tint: (x, y, z) => 0.55 * sstep(0.017, 0.004, hypot(x, y - 0.066, z - nose)) + 0.5 * sstep(0.108, 0.12, abs(x)) * sstep(0.035, 0.02, abs(y - 0.08)) });
  for (const [k, [slot, m]] of Object.entries(H.face)) add('ken_' + k, slot, m, 0, 0, 0, { g, keep: 1, tri: 400, far: ['long', 'luoi', 'ma', 'nepmi', 'nepcuoi'].includes(k) ? 0 : 0.45, nw: 0.002, ...(k === 'trong' && { tint: (x, y) => 0.7 * sstep(0.092, 0.07, y) }), ...(k === 'ma' && { tint: (x, y) => 0.55 * sstep(1, 0.05, hypot((abs(x) - 0.0705) / 0.0195, (y - 0.054) / 0.0125)) }) });
  add('ken_toc_ken', 'toc', H.hair, [-0.175, 0.0, -0.18], [0.175, 0.32, 0.16], 0.0046, { g, tri: 1300, err: 0.0013, nw: 0.006, ao: (x, y, z) => min(H.hair(x, y, z), sk(x, y, z)), tint: (x, y, z) => 0.8 * Math.exp(-(((y - 0.2 - 0.006 * cos(atan2(x, z) * 8)) / 0.012) ** 2)) * sstep(-0.1, 0, z), hide: (x, y, z) => H.skull(abs(x), y, z) + 0.003 });
}
function sculpt(g) {
  const F = g === 'nu', M = person(g, false), K = F ? null : person(g, true), fold = f => (x, y, z) => f(abs(x), y, z);
  const chin = (x, y, z) => ell(x, y, z, 0, 1.2, 0.01, 0.23, 0.24, 0.21);   // đầu to che bớt sáng ở cổ, vai
  const body = m => (x, y, z) => { const a = abs(x); return min(m.shirt(a, y, z), m.pantsLong(a, y, z), m.arm(a, y, z), chin(x, y, z)); };
  const short = (x, y, z) => { const a = abs(x); return min(M.shirt(a, y, z), M.pantsShort(a, y, z), M.leg(a, y, z), M.foot(a, y, z), y); }, ground = (x, y, z) => min(body(M)(x, y, z), M.foot(abs(x), y, z), y);
  const A = [-0.36, 0.5, -0.16], Z = [0.36, 1.0, 0.2];
  for (const [m, tag] of K ? [[M, ''], [K, '_bung']] : [[M, '']]) {
    const ao = body(m), inShirt = (x, y, z) => m.shirt(abs(x), y, z) + 0.001;
    add(g + '_ao' + tag, 'ao', fold(m.shirt), A, Z, 0.0065, { g, w: 'torso', tri: 1050, err: 0.0019, nw: 0.014, ao, hide: (x, y, z) => m.pantsShort(abs(x), y, z) + 0.02 });
    add(g + '_nut' + tag, 'vien', [() => merge(mesh(fold(m.placket), [-0.03, 0.8, 0], [0.03, 0.94, 0.2], 0.0026), mesh(fold(m.trim), [-0.33, 0.7, -0.1], [0.33, 0.92, 0.1], 0.0038))], 0, 0, 0, { g, w: 'torso', tri: 320, err: 0.0016, ao, far: 0.4, hide: inShirt });
    add(g + '_cuc' + tag, 'trang', fold(m.button), [-0.014, 0.81, 0.02], [0.014, 0.9, 0.17], 0.002, { g, w: 'torso', tri: 66, err: 0.0012, ao, far: 0, hide: inShirt });
    if (!tag) add(g + '_tui', 'vien', m.pocket, [0, 0.75, 0], [0.11, 0.84, 0.18], 0.003, { g, w: 'torso', tri: 150, err: 0.0005, nw: 0.004, ao, far: 0.4, hide: (x, y, z) => m.shirt(abs(x), y, z) - 0.0002 });
  }
  add(g + '_co', 'vien', fold(M.collar), [-0.11, 0.88, -0.11], [0.11, 1.0, 0.11], 0.0032, { g, w: 'torso', tri: 300, err: 0.0014, ao: (x, y, z) => min(body(M)(x, y, z), M.collar(abs(x), y, z)), hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.006 });
  add(g + '_tay', 'da', fold(M.arm), [-0.46, 0.5, -0.08], [0.46, 0.93, 0.1], 0.0046, { g, w: 'arm', tri: 900, err: 0.0014, ao: body(M), hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.004, tint: (x, y, z) => { const q = toArm(M.J, abs(x), y, z); return sstep(-0.365, -0.4, q[1]) * 0.55 + 0.35 * sstep(0.03, 0, hypot(q[1] + UPPER, q[2] + 0.035)); } });
  add(g + '_cobe', 'da', fold(M.neck), [-0.07, 0.86, -0.07], [0.07, 1.05, 0.07], 0.005, { g, w: 'torso', tri: 90, err: 0.002, ao: body(M), hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.008 });
  add(g + '_quandai', 'quan', fold(M.pantsLong), [-0.2, 0.05, -0.14], [0.2, 0.68, 0.14], 0.0068, { g, w: 'leg', tri: 760, err: 0.0022, ao: ground, hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.016 });
  add(g + '_quandui', 'quan', fold(M.pantsShort), [-0.2, 0.28, -0.14], [0.2, 0.68, 0.14], 0.0065, { g, w: 'leg', tri: 560, err: 0.0022, ao: short, hide: (x, y, z) => M.shirt(abs(x), y, z) + 0.016 });
  add(g + '_chan', 'da', fold(M.leg), [-0.16, 0.05, -0.09], [0.16, 0.44, 0.09], 0.005, { g, w: 'leg', tri: 420, err: 0.0016, ao: short, hide: (x, y, z) => M.pantsShort(abs(x), y, z) + 0.004, tint: (x, y, z) => 0.5 * sstep(0.045, 0, hypot(y - 0.3, z - 0.045)) });
  add(g + '_banchan', 'da', fold(M.foot), [-0.2, 0, -0.1], [0.2, 0.15, 0.16], 0.0036, { g, w: 'leg', tri: 560, err: 0.0014, ao: (x, y, z) => min(ground(x, y, z), M.sole(abs(x), y, z)), far: 0.3, hide: (x, y, z) => M.sole(abs(x), y, z) - 0.001, tint: (x, y, z) => 0.6 * sstep(0.07, 0.11, z) });
  add(g + '_dep', 'dep', [() => merge(mesh(fold(M.sole), [-0.2, -0.01, -0.11], [0.2, 0.05, 0.16], 0.004), mesh(fold(M.strap), [-0.2, 0.01, 0], [0.2, 0.12, 0.12], 0.0032))], 0, 0, 0, { g, w: 'leg', tri: 420, err: 0.0018, ao: ground, far: 0.35, hide: (x, y, z) => (y < 0.032 ? 1 : M.foot(abs(x), y, z) + 0.001) });
  add(g + '_tapde', 'tapde', fold(M.apron), [-0.17, 0.35, -0.03], [0.17, 0.89, 0.2], 0.0062, { g, w: 'apron', tri: 420, err: 0.0022, ao: body(M), hide: (x, y, z) => M.shirt(abs(x), y, z) - 0.001 });
  add(g + '_tuitapde', 'do', fold(M.apronPocket), [-0.08, 0.48, 0], [0.08, 0.59, 0.2], 0.0042, { g, w: 'apron', tri: 60, err: 0.0016, ao: body(M), far: 0.5, hide: (x, y, z) => M.apron(abs(x), y, z) + 0.001 });

  /* Đầu */
  const H = headOf(F), hs = hairs(H, F), sk = fold(H.skin);
  add(g + '_dau', 'da', sk, [-0.135, -0.02, -0.125], [0.135, 0.24, 0.13], 0.0034, { g, tri: 1500, err: 0.0006, nw: 0.004, far: 0.4, ao: sk, tint: (x, y, z) => 0.8 * sstep(0.017, 0.004, hypot(x, y - 0.0665, z - H.front(0, 0.0665))) + 0.6 * sstep(0.108, 0.12, abs(x)) * sstep(0.035, 0.02, abs(y - 0.083)) });
  for (const [k, [slot, m]] of Object.entries(H.face)) add(g + '_' + k, slot, m, 0, 0, 0, { g, keep: 1, tri: 400, far: ['long', 'rang', 'luoi', 'ma'].includes(k) ? 0 : 0.45, nw: 0.002, ...(k === 'trong' && { tint: (x, y) => sstep(EY + 0.006, EY - 0.02, y) }), ...(k === 'ma' && { tint: (x, y) => 0.9 * sstep(1, 0.05, hypot((abs(x) - 0.0695) / 0.021, (y - 0.0535) / 0.0135)) }) });
  add(g + '_kinh', 'den', fold(H.glasses), [-0.125, 0.045, -0.02], [0.125, 0.13, 0.13], 0.0016, { g, tri: 620, err: 0.0009, far: 0.35 });
  const shine = (x, y, z) => 0.95 * Math.exp(-(((y - 0.186 - 0.005 * cos(atan2(x, z) * 9)) / 0.0105) ** 2)) * sstep(-0.1, 0.0, z);   // vệt bóng vòng quanh tóc
  for (const [k, f] of Object.entries(hs)) if (k !== 'bow') add(g + '_toc_' + k, 'toc', f, [-0.175, -0.17, -0.25], [0.175, 0.34, 0.16], 0.0052, { g, tri: k === 'dinh' ? 560 : 1150, err: 0.0011, nw: 0.006, ao: (x, y, z) => min(f(x, y, z), sk(x, y, z)), tint: shine, hide: (x, y, z) => H.skull(abs(x), y, z) + 0.003 });
  if (F) add(g + '_no', 'no', hs.bow, [-0.065, 0.18, -0.145], [0.065, 0.245, -0.09], 0.003, { g, tri: 220, err: 0.001, far: 0.35, ao: hs.duoi });
}

if (!isMainThread) { parentPort.postMessage(parts); process.exit(0); }

/* ---------- Ghi file: phần mô tả JSON + dữ liệu nén số nguyên ---------- */
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', 'nguoi.bin'); fs.mkdirSync(path.dirname(out), { recursive: true });
let old = []; if (only && fs.existsSync(out)) { const b = fs.readFileSync(out), n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n).toString()); old = h.parts.filter(p => !parts.some(q => q.name === p.name)).map(p => ({ ...p, raw: b.subarray(4 + n + p.at, 4 + n + p.at + p.len) })); }
const chunks = [], head = []; let at = 0;
for (const p of parts) {
  const n = p.P.length / 3, lo = [0, 1, 2].map(k => p.P.reduce((m, v, i) => (i % 3 === k ? min(m, v) : m), Infinity)), hi = [0, 1, 2].map(k => p.P.reduce((m, v, i) => (i % 3 === k ? max(m, v) : m), -Infinity)), size = max(...hi.map((v, k) => v - lo[k])) || 1;
  const raw = Buffer.concat([Buffer.from(Uint16Array.from(p.P, (v, i) => Math.round((v - lo[i % 3]) / size * 65535)).buffer), Buffer.from(Uint16Array.from(p.I0).buffer), Buffer.from(Uint16Array.from(p.I1).buffer), Buffer.from(Int8Array.from(p.N, v => Math.round(v * 127)).buffer), Buffer.from(p.ao), Buffer.from(p.tint), Buffer.from(p.si), Buffer.from(p.sw)]);
  const r = p => p.map(v => +v.toFixed(5)), pad = Buffer.concat([raw, Buffer.alloc((4 - raw.length % 4) % 4)]); head.push({ name: p.name, slot: p.slot, n, i0: p.I0.length, i1: p.I1.length, skin: p.si.length ? 1 : 0, lo: r(lo), size: +size.toFixed(5), at, len: pad.length }); chunks.push(pad); at += pad.length;
}
for (const { raw, ...p } of old) { head.push({ ...p, at }); chunks.push(raw); at += raw.length; }
let js = Buffer.from(JSON.stringify({ v: 1, arm: ARM, leg: LEG, parts: head })); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(js.length);
fs.writeFileSync(out, Buffer.concat([len, js, ...chunks])); console.log('Đã ghi', path.relative(process.cwd(), out), Math.round((4 + js.length + at) / 1024), 'KB,', head.length, 'phần');
