// Bộ hình ảnh của tiệc "UI Say Say": chữ crôm vát cạnh, đèn neon hun hút kiểu sân khấu show âm nhạc. Vẽ bằng canvas, không dùng ảnh ngoài.
import { fitText, rng } from './util.js';

export const NEON = ['#35e6ff', '#2a7bff', '#7a4dff', '#ff7ad0', '#f3fbff'];
/* Chữ nét thẳng vát góc, ô cao 1.4 */
const GLYPH = {
  U: [1, [[[0, 0], [0, 1.14], [0.25, 1.4], [0.75, 1.4], [1, 1.14], [1, 0]]]], I: [0.02, [[[0.01, 0], [0.01, 1.4]]]],
  S: [0.94, [[[0.94, 0], [0.24, 0], [0, 0.2], [0, 0.48], [0.2, 0.67], [0.74, 0.73], [0.94, 0.92], [0.94, 1.2], [0.7, 1.4], [0, 1.4]]]],
  A: [1.14, [[[0, 1.4], [0.57, 0], [1.14, 1.4]]]], Y: [1.06, [[[0, 0], [0.53, 0.74], [1.06, 0]], [[0.53, 0.74], [0.53, 1.4]]]],
  '“': [0.36, [[[0.12, -0.06], [0, 0.26]], [[0.42, -0.06], [0.3, 0.26]]]], '”': [0.36, [[[0.06, -0.06], [-0.06, 0.26]], [[0.36, -0.06], [0.24, 0.26]]]], ' ': [0.34, []]
};
export const wordWidth = (text, size, gap) => [...text].reduce((w, c) => w + GLYPH[c][0] * size + gap * size, -gap * size);
export function neonWord(g, text, cx, y, size, { gap = 0.42, thick = 0.27, depth = 0.1, glow = 26 } = {}) {
  const path = (dx, dy) => { let x = cx - wordWidth(text, size, gap) / 2 + dx; g.beginPath(); for (const c of text) { const [w, lines] = GLYPH[c]; for (const l of lines) l.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + a * size, y + dy + b * size)); x += (w + gap) * size; } };
  g.save(); g.lineJoin = 'miter'; g.miterLimit = 3; g.lineCap = 'butt'; g.lineWidth = size * thick;
  g.shadowColor = '#1fb6ff'; g.shadowBlur = glow; g.strokeStyle = '#0a3c78'; path(0, 0); g.stroke(); g.stroke(); g.shadowBlur = 0;
  for (let i = 7; i > 0; i--) { g.strokeStyle = i > 5 ? '#071238' : `rgb(${16 + i * 4},${40 + i * 6},${118 - i * 6})`; path(0, size * depth * i / 7); g.stroke(); }
  const gr = g.createLinearGradient(0, y, 0, y + size * 1.4);
  for (const [k, c] of [[0, '#ffe9f6'], [0.2, '#ffffff'], [0.42, '#8df0ff'], [0.55, '#2f8bff'], [0.62, '#c9f6ff'], [0.82, '#8fa2ff'], [1, '#ffc1ea']]) gr.addColorStop(k, c);
  g.strokeStyle = gr; path(0, 0); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = size * thick * 0.14; path(-size * thick * 0.3, -size * thick * 0.28); g.stroke();
  g.restore();
}

/* Khối chữ UI vát cạnh như pha lê: thân đổ về điểm tụ, mỗi mặt vát một màu theo hướng */
const BIG = [
  [[0, 0], [2.9, 0.9], [2.9, 6.1], [3.9, 7.1], [6.1, 7.1], [7.1, 6.1], [7.1, 0.9], [10, 0], [10, 7.3], [7.4, 10], [2.6, 10], [0, 7.3]],
  [[11.9, 0.9], [14.8, 0], [14.8, 9.1], [11.9, 10]]
];
const HOLO = [[-1, '#ffd9ef'], [-0.7, '#ff9ed8'], [-0.4, '#c9d4ff'], [-0.1, '#7fe9ff'], [0.2, '#2f9bff'], [0.5, '#2350d8'], [0.75, '#4a35c9'], [1, '#0f1c5c']];
const mix = (a, b, k) => { const h = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), A = h(a), B = h(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`; };
const holo = v => { let i = 0; while (i < HOLO.length - 2 && v > HOLO[i + 1][0]) i++; const [a, ca] = HOLO[i], [b, cb] = HOLO[i + 1]; return mix(ca, cb, Math.max(0, Math.min(1, (v - a) / (b - a)))); };
function inset(P, d) {
  const n = P.length, E = P.map((p, i) => { const q = P[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l; return [p[0] + nx * d, p[1] + ny * d, q[0] - p[0], q[1] - p[1]]; });
  return P.map((_, i) => { const a = E[(i + n - 1) % n], b = E[i], k = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / (a[2] * b[3] - a[3] * b[2]); return [a[0] + a[2] * k, a[1] + a[3] * k]; });
}
export function crystalUI(g, cx, top, h, { vp = [0, 0.9], glow = 60 } = {}) {
  const s = h / 10, X = x => cx + (x - 7.4) * s, Y = y => top + y * s, V = [cx + vp[0] * h, top + vp[1] * h];
  const poly = (pts, fill) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fillStyle = fill; g.fill(); };
  g.save(); g.shadowColor = '#22aaff'; g.shadowBlur = glow; for (const P of BIG) poly(P.map(([x, y]) => [X(x), Y(y)]), '#0c3f86'); g.shadowBlur = 0;
  for (const P of BIG) {
    const A = P.map(([x, y]) => [X(x), Y(y)]), B = A.map(([x, y]) => [x + (V[0] - x) * 0.13, y + (V[1] - y) * 0.13]), I = inset(P, 0.62).map(([x, y]) => [X(x), Y(y)]), n = P.length;
    A.forEach((a, i) => { const j = (i + 1) % n; g.lineWidth = 1; poly([a, A[j], B[j], B[i]], mix('#030a24', '#1c55b8', 0.5 + 0.5 * Math.sin(i * 1.9))); });
    A.forEach((a, i) => { const j = (i + 1) % n, l = Math.hypot(A[j][0] - a[0], A[j][1] - a[1]), nx = (A[j][1] - a[1]) / l, ny = -(A[j][0] - a[0]) / l; poly([a, A[j], I[j], I[i]], holo(ny * 0.8 + nx * 0.45)); });
    const f = g.createLinearGradient(X(P[0][0]), Y(0), X(P[0][0]) + h * 0.55, Y(10));
    for (const [k, c] of [[0, '#ffd6ee'], [0.16, '#d6e6ff'], [0.34, '#5fd6ff'], [0.5, '#2f7df0'], [0.58, '#e9fbff'], [0.64, '#58b6ff'], [0.86, '#3a4fd6'], [1, '#a58bff']]) f.addColorStop(k, c);
    poly(I, f);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = h * 0.006; g.beginPath(); I.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.stroke();
  }
  const star = (x, y, r) => { g.fillStyle = '#fff'; g.shadowColor = '#bff4ff'; g.shadowBlur = r * 0.6; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * 0.1 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
  star(X(9.7), Y(0.35), h * 0.13); star(X(0.7), Y(7.6), h * 0.07); star(X(14.5), Y(9), h * 0.08); g.restore();
}

/* Hành lang đèn neon hun hút về giữa */
export function tunnel(g, W, H, cx, cy, seed = 7) {
  const r = rng(seed); g.save();
  g.fillStyle = '#020714'; g.fillRect(0, 0, W, H);
  const b = g.createRadialGradient(cx, cy, 0, cx, cy, W * 0.52); b.addColorStop(0, 'rgba(38,170,225,.75)'); b.addColorStop(0.3, 'rgba(24,82,190,.5)'); b.addColorStop(0.65, 'rgba(58,28,140,.32)'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, w = 0.006 + r() * 0.03; g.fillStyle = `rgba(${60 + r() * 60 | 0},${160 + r() * 80 | 0},255,${0.02 + r() * 0.05})`; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a - w) * W, cy + Math.sin(a - w) * W); g.lineTo(cx + Math.cos(a + w) * W, cy + Math.sin(a + w) * W); g.fill(); }
  for (const [k, c, lw] of [[0.36, '#1b6bd0', 3], [0.52, '#2aa8e8', 4], [0.76, '#5a4df0', 6], [1.08, '#35e6ff', 9], [1.5, '#ff7ad0', 10]]) {   // khung sáu cạnh, bỏ hở trên dưới
    const x = W * 0.36 * k, y = H * 0.46 * k; g.strokeStyle = c; g.shadowColor = c; g.shadowBlur = 22; g.lineWidth = lw; g.globalAlpha = 0.85;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * x * 0.56, cy - y); g.lineTo(cx + s * x, cy); g.lineTo(cx + s * x * 0.56, cy + y); g.stroke(); }
  }
  g.globalAlpha = 1; g.shadowBlur = 0;
  for (let i = 0; i < 190; i++) { const q = r(); g.fillStyle = `rgba(${q < 0.3 ? '255,170,225' : '170,235,255'},${0.15 + r() * 0.6})`; g.beginPath(); g.arc(r() * W, r() * H, 0.8 + r() * r() * 4.5, 0, 7); g.fill(); }
  g.restore();
}
/* Hàng tay giơ ly dưới chân phông */
function hands(g, W, H, base, n) {
  const r = rng(31); g.save();
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n * W + (r() - 0.5) * 26, y = base + r() * 46, s = 0.85 + r() * 0.35, q = (r() - 0.5) * 0.35;
    g.save(); g.translate(x, y); g.rotate(q); g.scale(s, s); g.strokeStyle = 'rgba(70,205,255,.75)'; g.lineWidth = 2.5; g.fillStyle = '#030b20';
    g.beginPath(); g.moveTo(-13, 60); g.lineTo(-17, 240); g.lineTo(17, 240); g.lineTo(13, 60); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-19, 0); g.lineTo(-14, 56); g.lineTo(14, 56); g.lineTo(19, 0); g.closePath(); g.fillStyle = r() < 0.5 ? '#0b4f86' : '#4a2a8e'; g.fill(); g.stroke();
    g.fillStyle = 'rgba(220,248,255,.9)'; for (const [a, b, c] of [[-11, -3, 8], [1, -7, 9], [12, -2, 7]]) { g.beginPath(); g.arc(a, b, c, 0, 7); g.fill(); }
    g.fillStyle = '#030b20'; g.beginPath(); g.roundRect(-18, 22, 36, 30, 10); g.fill(); g.stroke(); g.restore();
  }
  g.restore();
}
const tracked = (g, text, x, y, maxW, size, weight, sp) => { g.letterSpacing = sp + 'px'; fitText(g, text, x, y, maxW, size, weight); g.letterSpacing = '0px'; };

/* Phông nền sân khấu */
export function drawBackdrop(g, W, H) {
  const cx = W / 2; g.save(); g.scale(W / 2048, H / 940); const w = 2048, h = 940, c = w / 2;
  tunnel(g, w, h, c, 330); hands(g, w, h, 800, 27);
  const f = g.createLinearGradient(0, 560, 0, h); f.addColorStop(0, 'rgba(2,7,20,0)'); f.addColorStop(0.35, 'rgba(2,7,20,.55)'); f.addColorStop(1, 'rgba(2,7,20,.15)'); g.fillStyle = f; g.fillRect(0, 560, w, h - 560);
  crystalUI(g, c, 62, 400); neonWord(g, 'UI “SAY SAY”', c, 548, 104);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#d9f7ff'; g.shadowColor = '#1fb6ff'; g.shadowBlur = 14;
  tracked(g, 'ĐÊM TIỆC ĐẶT TRƯỚC · 40 GHẾ · QUÁN ANH KEN', c, 766, 1500, 40, 800, 7);
  g.restore(); void cx;
}
/* Băng rôn dài căng ngang cổng sân */
export function drawBanner(g, W, H) {
  g.save(); g.scale(W / 2048, H / 256); const w = 2048, h = 256;
  tunnel(g, w, h, 620, 128, 19);
  const e = g.createLinearGradient(0, 0, w, 0); e.addColorStop(0, 'rgba(255,122,208,.35)'); e.addColorStop(0.12, 'rgba(255,122,208,0)'); e.addColorStop(0.7, 'rgba(90,60,220,.25)'); e.addColorStop(1, 'rgba(53,230,255,.35)'); g.fillStyle = e; g.fillRect(0, 0, w, h);
  neonWord(g, 'UI “SAY SAY”', 668, 66, 88, { gap: 0.4 });
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.shadowColor = '#1fb6ff'; g.shadowBlur = 14;
  tracked(g, 'BÀN TIỆC ĐẶT TRƯỚC', 1640, 98, 640, 54, 900, 2); g.fillStyle = '#ffd3ee'; tracked(g, '40 GHẾ · VUI LÒNG VÔ TRONG', 1640, 166, 640, 36, 700, 3); g.shadowBlur = 0;
  g.strokeStyle = '#8df0ff'; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18); g.fillStyle = '#e8edf2'; for (const x of [30, w - 30]) for (const y of [30, h - 30]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
  g.restore();
}
/* Bảng nhỏ đầu bàn */
export function drawSign(g, W, H) {
  g.save(); tunnel(g, W, H, W / 2, H * 0.4, 5); crystalUI(g, W / 2, H * 0.09, H * 0.34, { glow: 20 }); neonWord(g, '“SAY SAY”', W / 2, H * 0.52, H * 0.06, { glow: 10 });
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; fitText(g, 'ĐÃ ĐẶT BÀN', W / 2, H * 0.79, W * 0.82, H * 0.1, 900); g.fillStyle = '#bdefff'; fitText(g, 'Quán Anh Ken', W / 2, H * 0.9, W * 0.8, H * 0.055, 600);
  g.strokeStyle = '#8df0ff'; g.lineWidth = W * 0.02; g.strokeRect(W * 0.02, W * 0.02, W * 0.96, H - W * 0.04); g.restore();
}
