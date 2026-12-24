// Dựng lại lưới và ảnh màu cho model AI bị chia vụn đường nối (tools/chibi-ai.mjs gọi khi KHOP có nuong: true).
// Hàn đỉnh trùng → giảm mặt → trải ảnh theo 6 hướng → chép màu từ bề mặt gốc sang ảnh mới.
import zlib from 'node:zlib';

const AX = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], UVX = [[0, 1], [0, 1], [2, 1], [2, 1], [0, 2], [0, 2]];

export function writePng(w, h, px) {   // RGB 8 bit
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const part = (t, d) => { const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, d.length + 8)), d.length + 8); return b; };
  const H = Buffer.alloc(13); H.writeUInt32BE(w); H.writeUInt32BE(h, 4); H.set([8, 2, 0, 0, 0], 8); const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) raw.set(px.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', H), part('IDAT', zlib.deflateSync(raw, { level: 6 })), part('IEND', Buffer.alloc(0))]);
}

/* Trải: mỗi mặt chọn 1 trong 6 hướng chiếu, gom thành mảng liền nhau, mảng tự đè lên nhau thì tách ra */
function traiMang(P, F) {
  const n = F.length / 3, fn = [], nb = Array.from({ length: n }, () => []), E = new Map();
  for (let f = 0; f < n; f++) {
    const [a, b, c] = [P[F[f * 3]], P[F[f * 3 + 1]], P[F[f * 3 + 2]]], u = b.map((v, i) => v - a[i]), v = c.map((x, i) => x - a[i]), k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...k) || 1; fn.push(k.map(x => x / l));
    for (let c = 0; c < 3; c++) { const i = F[f * 3 + c], j = F[f * 3 + (c + 1) % 3], key = i < j ? i + '_' + j : j + '_' + i; for (const g of E.get(key) || []) { nb[f].push(g); nb[g].push(f); } E.set(key, [...(E.get(key) || []), f]); }
  }
  const d = (f, a) => fn[f][0] * AX[a][0] + fn[f][1] * AX[a][1] + fn[f][2] * AX[a][2] + (a === 0 ? 0.12 : 0), lab = fn.map((_, f) => { let b = 0; for (let a = 1; a < 6; a++) if (d(f, a) > d(f, b)) b = a; return b; });
  for (let it = 0; it < 6; it++) for (let f = 0; f < n; f++) { let b = lab[f], s = -9; for (let a = 0; a < 6; a++) { const x = d(f, a); if (x < 0.25) continue; const v = x + 0.3 * nb[f].filter(g => lab[g] === a).length; if (v > s) { s = v; b = a; } } lab[f] = b; }
  const gom = () => { const c = new Int32Array(n).fill(-1), L = []; for (let f = 0; f < n; f++) if (c[f] < 0) { const q = [f]; c[f] = L.length; for (let i = 0; i < q.length; i++) for (const g of nb[q[i]]) if (c[g] < 0 && lab[g] === lab[f]) { c[g] = L.length; q.push(g); } L.push(q); } return L; };
  for (let it = 0; it < 8; it++) for (const q of gom()) if (q.length < 24) { const S = new Set(q), vote = new Array(6).fill(0); for (const f of q) for (const g of nb[f]) if (!S.has(g)) vote[lab[g]]++; const a = vote.indexOf(Math.max(...vote)); if (vote[a] && q.every(f => d(f, a) > 0.05)) for (const f of q) lab[f] = a; }
  /* tách chỗ đè */
  const out = [], R = 500; let lech = 0;
  for (let todo = gom(); todo.length;) {
    const next = [];
    for (const q of todo) {
      const [ix, iy] = UVX[lab[q[0]]], own = new Map(), ok = new Set(), du = new Set();
      for (const f of q) {
        const T = [0, 1, 2].map(c => P[F[f * 3 + c]]).map(p => [p[ix] * R, p[iy] * R]), hit = [];
        raster(T, (x, y) => hit.push(x + '_' + y), 0);
        const de = hit.filter(k => own.has(k)).length; if (de > hit.length * 0.4 && de > 1) du.add(f); else { hit.forEach(k => own.set(k, f)); ok.add(f); }
      }
      out.push([...ok]); lech += du.size;
      while (du.size) { const [f0] = du, r = [f0]; du.delete(f0); for (let i = 0; i < r.length; i++) for (const g of nb[r[i]]) if (du.has(g)) { du.delete(g); r.push(g); } next.push(r); }
    }
    todo = next;
  }
  return { mang: out.filter(q => q.length), lab, lech };
}
/* gọi put(x, y, w0, w1, w2) cho mọi điểm ảnh có tâm nằm trong tam giác, nới thêm ext điểm */
export function raster(T, put, ext) {
  const [a, b, c] = T, D = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(D) < 1e-9) return;
  const x0 = Math.floor(Math.min(a[0], b[0], c[0]) - ext), x1 = Math.ceil(Math.max(a[0], b[0], c[0]) + ext), y0 = Math.floor(Math.min(a[1], b[1], c[1]) - ext), y1 = Math.ceil(Math.max(a[1], b[1], c[1]) + ext);
  const L = [Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]), Math.hypot(a[0] - b[0], a[1] - b[1])].map(l => -ext * l / Math.abs(D));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - a[0], py = y + 0.5 - a[1], v = (px * (c[1] - a[1]) - py * (c[0] - a[0])) / D, w = (py * (b[0] - a[0]) - px * (b[1] - a[1])) / D, u = 1 - v - w; if (u >= L[0] && v >= L[1] && w >= L[2]) put(x, y, u, v, w);
  }
}

/* Điền điểm ảnh trống (co = 0) bằng trung bình các điểm đã có quanh nó */
export function loangMau(px, co, size, lan) {
  for (let it = 0; it < lan; it++) { const cu = co.slice(); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const q = y * size + x; if (cu[q]) continue; let w = 0; const c = [0, 0, 0]; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= size || Y >= size) continue; const r = Y * size + X; if (cu[r]) { w++; for (let z = 0; z < 3; z++) c[z] += px[r * 3 + z]; } } if (w) { co[q] = 1; for (let z = 0; z < 3; z++) px[q * 3 + z] = c[z] / w; } } }
}

/* MS: MeshoptSimplifier; img: ảnh gốc { w, h, k, px }; trả về lưới mới và ảnh size × size */
export function nuongLai(MS, { pos, nor, uv, idx }, img, { mat, size, say = () => {} }) {
  /* ---------- 1. Hàn và giảm ---------- */
  const key = new Map(), of = new Map(), wp = [], wn = [], at = v => { let w = of.get(v); if (w !== undefined) return w; const k = Math.round(pos[v * 3] * 1e5) + '_' + Math.round(pos[v * 3 + 1] * 1e5) + '_' + Math.round(pos[v * 3 + 2] * 1e5); w = key.get(k); if (w === undefined) { key.set(k, w = key.size); wp.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); wn.push(0, 0, 0); } for (let j = 0; j < 3; j++) wn[w * 3 + j] += nor[v * 3 + j]; of.set(v, w); return w; };
  let wi = []; for (let i = 0; i < idx.length; i += 3) { const a = at(idx[i]), b = at(idx[i + 1]), c = at(idx[i + 2]); if (a !== b && b !== c && a !== c) wi.push(a, b, c); }
  const cha = Int32Array.from({ length: key.size }, (_, i) => i), goc = i => { while (cha[i] !== i) i = cha[i] = cha[cha[i]]; return i; }, dem = new Map(); for (let i = 0; i < wi.length; i += 3) { cha[goc(wi[i])] = goc(wi[i + 1]); cha[goc(wi[i + 1])] = goc(wi[i + 2]); }
  for (let i = 0; i < wi.length; i += 3) dem.set(goc(wi[i]), (dem.get(goc(wi[i])) || 0) + 1); const truoc = wi.length / 3; wi = wi.filter((_, i) => dem.get(goc(wi[i - i % 3])) >= 80);   // mảnh vụn rời còn sót từ vách trong
  const WP = Float32Array.from(wp), WN = Float32Array.from(wn); for (let i = 0; i < WN.length; i += 3) { const l = Math.hypot(WN[i], WN[i + 1], WN[i + 2]) || 1; for (let j = 0; j < 3; j++) WN[i + j] /= l; }
  const [hi, err] = MS.simplifyWithAttributes(Uint32Array.from(wi), WP, 3, WN, 3, [0.08, 0.08, 0.08], null, mat * 3, 1, ['Prune']);
  const id = new Map(), P = [], N = [], F = Uint32Array.from(hi, v => { if (!id.has(v)) { id.set(v, P.length); P.push([...WP.subarray(v * 3, v * 3 + 3)]); N.push([...WN.subarray(v * 3, v * 3 + 3)]); } return id.get(v); });

  /* ---------- 2. Rải điểm màu trên bề mặt gốc, cho vào lưới ô ---------- */
  const C = 0.005, G = [160, 224, 160], cell = (x, y, z) => { const a = Math.floor(x / C) + 80, b = Math.floor(y / C) + 10, c = Math.floor(z / C) + 80; return a < 0 || b < 0 || c < 0 || a >= G[0] || b >= G[1] || c >= G[2] ? -1 : a + G[0] * (b + G[1] * c); };
  const each = fn => { for (let f = 0; f < idx.length; f += 3) { const [a, b, c] = [idx[f], idx[f + 1], idx[f + 2]], e = Math.max(...[[a, b], [b, c], [c, a]].map(([i, j]) => Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]))), n = Math.min(24, Math.max(2, Math.ceil(e / 0.0011))); for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { const u = (i + 1 / 3) / n, v = (j + 1 / 3) / n, w = 1 - u - v; fn(a, b, c, w, u, v); } } };
  let tong = 0; each(() => tong++); const sp = new Float32Array(tong * 3), sn = new Int8Array(tong * 3), sc = new Uint8Array(tong * 3), ci = new Int32Array(tong), dau = new Int32Array(G[0] * G[1] * G[2] + 1); let t = 0;
  each((a, b, c, w, u, v) => {
    for (let j = 0; j < 3; j++) { sp[t * 3 + j] = pos[a * 3 + j] * w + pos[b * 3 + j] * u + pos[c * 3 + j] * v; sn[t * 3 + j] = Math.max(-127, Math.min(127, (nor[a * 3 + j] * w + nor[b * 3 + j] * u + nor[c * 3 + j] * v) * 127)); }
    const x = Math.min(img.w - 1, Math.max(0, Math.floor((uv[a * 2] * w + uv[b * 2] * u + uv[c * 2] * v) * img.w))), y = Math.min(img.h - 1, Math.max(0, Math.floor((uv[a * 2 + 1] * w + uv[b * 2 + 1] * u + uv[c * 2 + 1] * v) * img.h))), q = (y * img.w + x) * img.k; for (let j = 0; j < 3; j++) sc[t * 3 + j] = img.px[q + j];
    ci[t] = cell(sp[t * 3], sp[t * 3 + 1], sp[t * 3 + 2]); if (ci[t] >= 0) dau[ci[t] + 1]++; t++;
  });
  for (let i = 1; i < dau.length; i++) dau[i] += dau[i - 1]; const cho = dau.slice(), thu = new Int32Array(tong); for (let i = 0; i < tong; i++) if (ci[i] >= 0) thu[cho[ci[i]]++] = i;

  let r0 = 0.0015 ** 2, hut = 0;
  const ngoai = (p, n) => {   // lớp ngoài cùng dọc theo hướng mặt: vải che da, tóc che trán
    let cao = -9, bi = -1; for (let z = -2; z <= 2; z++) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      if (Math.abs(x * n[0] + y * n[1] + z * n[2]) * 0.9 + 1.8 < Math.hypot(x, y, z)) continue; const k = cell(p[0] + x * C, p[1] + y * C, p[2] + z * C); if (k < 0) continue;
      for (let i = dau[k]; i < dau[k + 1]; i++) { const q = thu[i] * 3; if (sn[q] * n[0] + sn[q + 1] * n[1] + sn[q + 2] * n[2] < 45) continue; const a = sp[q] - p[0], b = sp[q + 1] - p[1], c = sp[q + 2] - p[2], o = a * n[0] + b * n[1] + c * n[2], l = a * a + b * b + c * c - o * o; if (Math.abs(o) < 0.006 && l < 3.2e-6 && o - Math.sqrt(Math.max(0, l)) * 0.6 > cao) { cao = o - Math.sqrt(Math.max(0, l)) * 0.6; bi = q; } }
    }
    return bi;
  };
  const mau = (p, n) => {
    for (const R of [1, 3]) for (const cung of [0.35, -2]) {   // ưu tiên điểm cùng hướng mặt, không có mới lấy điểm bất kỳ
      let best = 9, bi = R === 1 && cung > 0 ? ngoai(p, n) : -1, W = 0, c = [0, 0, 0];
      if (bi >= 0) best = (sp[bi] - p[0]) ** 2 + (sp[bi + 1] - p[1]) ** 2 + (sp[bi + 2] - p[2]) ** 2; else for (let z = -R; z <= R; z++) for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const k = cell(p[0] + x * C, p[1] + y * C, p[2] + z * C); if (k < 0) continue;
        for (let i = dau[k]; i < dau[k + 1]; i++) { const q = thu[i] * 3; if ((sn[q] * n[0] + sn[q + 1] * n[1] + sn[q + 2] * n[2]) / 127 < cung) continue; const d = (sp[q] - p[0]) ** 2 + (sp[q + 1] - p[1]) ** 2 + (sp[q + 2] - p[2]) ** 2; if (d < best) { best = d; bi = q; } }
      }
      if (bi < 0) continue;
      const lim = (Math.sqrt(best) + Math.sqrt(r0)) ** 2, b = [sp[bi], sp[bi + 1], sp[bi + 2]];   // trung bình các điểm ngay sát điểm gần nhất cho đỡ răng cưa
      for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const k = cell(b[0] + x * C, b[1] + y * C, b[2] + z * C); if (k < 0) continue; for (let i = dau[k]; i < dau[k + 1]; i++) { const q = thu[i] * 3; if ((sn[q] * n[0] + sn[q + 1] * n[1] + sn[q + 2] * n[2]) / 127 < cung) continue; if ((sp[q] - b[0]) ** 2 + (sp[q + 1] - b[1]) ** 2 + (sp[q + 2] - b[2]) ** 2 < r0 && (sp[q] - p[0]) ** 2 + (sp[q + 1] - p[1]) ** 2 + (sp[q + 2] - p[2]) ** 2 < lim) { W++; for (let j = 0; j < 3; j++) c[j] += sc[q + j]; } } }
      return W ? c.map(v => Math.round(v / W)) : [sc[bi], sc[bi + 1], sc[bi + 2]];
    }
    hut++; return null;
  };
  /* ---------- 3. Trải và xếp vào ảnh ---------- */
  const { mang, lab, lech } = traiMang(P, F), box = mang.map(q => { const [ix, iy] = UVX[lab[q[0]]]; let a = 9, b = 9, c = -9, d = -9; for (const f of q) for (let k = 0; k < 3; k++) { const p = P[F[f * 3 + k]]; a = Math.min(a, p[ix]); c = Math.max(c, p[ix]); b = Math.min(b, p[iy]); d = Math.max(d, p[iy]); } 
    let den = 0; for (const f of q) { const v = [0, 1, 2].map(k => F[f * 3 + k]), m = mau([0, 1, 2].map(j => (P[v[0]][j] + P[v[1]][j] + P[v[2]][j]) / 3), N[v[0]]); if (m && Math.max(...m) < 60) den++; }
    return { q, ix, iy, x: a, y: b, w: c - a, h: d - b, k: den > q.length * 0.9 ? 0.3 : 1 }; });   // mảng toàn tóc đen trơn chỉ cần ít điểm ảnh
  const PAD = 3, xep = s => { let x = 0, y = 0, cao = 0; const L = box.map(b => { const w = Math.ceil(b.w * s * b.k) + PAD * 2, h = Math.ceil(b.h * s * b.k) + PAD * 2, quay = h > w; return { b, w: quay ? h : w, h: quay ? w : h, quay }; }).sort((p, q) => q.h - p.h); for (const r of L) { if (r.w > size) return null; if (x + r.w > size) { x = 0; y += cao; cao = 0; } if (y + r.h > size) return null; r.x = x; r.y = y; x += r.w; cao = Math.max(cao, r.h); } return L; };
  let s0 = 50, s1 = size * 4; for (let i = 0; i < 24; i++) { const s = (s0 + s1) / 2; if (xep(s)) s0 = s; else s1 = s; } const S = s0, dat = xep(S);
  const op = [], on = [], ou = [], oi = [];   // đỉnh nằm ở mép hai mảng thì tách đôi
  const huong = f => { const [a, b, c] = [0, 1, 2].map(k => P[F[f * 3 + k]]), u = b.map((v, i) => v - a[i]), v = c.map((x, i) => x - a[i]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }, dv = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const NEP = new Map(); dat.forEach((r, i) => { for (const f of r.b.q) { const h = huong(f); for (let k = 0; k < 3; k++) { const e = i + '_' + F[f * 3 + k], g = NEP.get(e) || [0, 0, 0]; NEP.set(e, g.map((v, j) => v + h[j])); } } });
  const sangNep = (i, v) => { const g = dv(NEP.get(i + '_' + v)), n = N[v], d = g[0] * n[0] + g[1] * n[1] + g[2] * n[2], t = Math.max(0, Math.min(1, (0.75 - d) / 0.35)); return t ? dv(n.map((x, j) => x * (1 - t) + g[j] * t)) : n; };   // ở nếp gấp gắt: lấy hướng theo từng mặt, không thì loé sáng
  for (const [stt, r] of dat.entries()) { const m = new Map(), { b } = r; for (const f of b.q) for (let k = 0; k < 3; k++) { const v = F[f * 3 + k]; if (!m.has(v)) { m.set(v, ou.length / 2); const p = P[v], x = (p[b.ix] - b.x) * S * b.k + PAD, y = (p[b.iy] - b.y) * S * b.k + PAD; op.push(...p); on.push(...sangNep(stt, v)); ou.push(r.x + (r.quay ? y : x), r.y + (r.quay ? x : y)); } oi.push(m.get(v)); } }

  /* ---------- 4. Chép màu ---------- */
  const px = new Uint8Array(size * size * 3), co = new Uint8Array(size * size), _ = (r0 = (0.75 / S) ** 2, hut = 0);
  for (const ext of [0, 0.75]) for (let f = 0; f < oi.length; f += 3) {
    const v = [oi[f], oi[f + 1], oi[f + 2]], T = v.map(i => [ou[i * 2], ou[i * 2 + 1]]);
    raster(T, (x, y, a, b, c) => {
      if (x < 0 || y < 0 || x >= size || y >= size) return; const q = y * size + x; if (co[q]) return; const k = [a, b, c], lay = A => [0, 1, 2].map(j => A[v[0] * 3 + j] * k[0] + A[v[1] * 3 + j] * k[1] + A[v[2] * 3 + j] * k[2]);
      const n = lay(on), l = Math.hypot(...n) || 1, m = mau(lay(op), n.map(x => x / l)); if (!m) return; co[q] = 1; px.set(m, q * 3);
    }, ext);
  }
  const phu = co.reduce((a, b) => a + b, 0) / co.length;
  loangMau(px, co, size, 8);
  say(`trải lại: ${truoc} (bỏ ${truoc - wi.length / 3} mặt vụn) → ${F.length / 3} mặt (lệch ${err.toFixed(4)}), ${mang.length} mảng, ${lech} mặt đè phải tách, ${op.length / 3} đỉnh, phủ ${(phu * 100).toFixed(0)}% ảnh, ${S.toFixed(0)} điểm ảnh/đơn vị, ${hut} điểm không tìm được màu`);
  return { pos: Float32Array.from(op), nor: Float32Array.from(on), uv: Float32Array.from(ou, v => v / size), idx: Uint32Array.from(oi), img: { w: size, h: size, k: 3, px }, png: writePng(size, size, px) };
}
