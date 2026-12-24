import * as THREE from 'three';
import { TABLES, TABLE_H, ALL_ITEMS, seatPos } from './shared.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { liveTex, fitText, rng } from './util.js';
import { dotCloud } from './fx.js';
import { litByPool } from './mood.js';

/* Đồ ăn thức uống trên bàn. Mỗi món được dựng một lần rồi dùng lại; cả bàn gộp còn 2 mesh:
   1 mesh đặc (màu + độ nhám + kim loại + tự sáng nằm ở từng đỉnh, nhãn lấy từ 1 ảnh chung)
   1 mesh trong suốt (kính, nước, bóng mờ dưới chân đồ vật). */
const Y = TABLE_H + 0.005;
const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = THREE.MathUtils.lerp;

/* ---------- Ảnh chung 512×512: [x, y, rộng, cao] ---------- */
const AT = 512, WHITE = [440, 480, 0, 0];
const CELL = { label: [0, 0, 512, 144], can: [0, 144, 512, 176], broth: [0, 320, 128, 128], crust: [128, 320, 128, 128], towel: [256, 320, 128, 64], neck: [256, 384, 128, 64], weave: [384, 320, 128, 128] };
const dieCell = v => [(v - 1) * 64, 448, 64, 64];
function drawAtlas(g) {
  const r = rng(77), at = (c, fn) => { g.save(); g.beginPath(); g.rect(...c); g.clip(); g.translate(c[0], c[1]); fn(c[2], c[3]); g.restore(); };
  const dot = (x, y, rad, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, AT, AT); g.textAlign = 'center'; g.textBaseline = 'middle';
  // nhãn bia (hiệu tưởng tượng), in 2 mặt chai
  at(CELL.label, (w, h) => {
    g.fillStyle = '#f1e4c2'; g.fillRect(0, 0, w, h);
    for (const x of [0, 256]) {
      g.fillStyle = '#14305e'; g.fillRect(x, 0, 256, 13); g.fillRect(x, h - 34, 256, 34);
      g.fillStyle = '#d9a63a'; g.fillRect(x, 13, 256, 5); g.fillRect(x, h - 39, 256, 5);
      dot(x + 128, 58, 35, '#14305e'); dot(x + 128, 58, 24, '#f6cf5c'); dot(x + 138, 52, 20, '#14305e');
      for (const s of [-1, 1]) for (const k of [0, 1, 2]) dot(x + 128 + s * (52 + k * 17), 58, 4.5 - k, '#b98a2c');
      g.fillStyle = '#fbeec8'; fitText(g, 'BIA TRĂNG PHỐ', x + 128, h - 16, 236, 27, 900);
    }
  });
  // lon nước cam
  at(CELL.can, (w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffb01e'); gr.addColorStop(0.55, '#f47a12'); gr.addColorStop(1, '#c8480c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (const x of [0, 256]) {
      dot(x + 128, 122, 46, '#fff2d0'); dot(x + 128, 122, 40, '#ff9a1a');
      g.strokeStyle = '#ffe2a0'; g.lineWidth = 4; for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(x + 128, 122); g.lineTo(x + 128 + Math.cos(k * TAU / 8) * 40, 122 + Math.sin(k * TAU / 8) * 40); g.stroke(); }
      for (let k = 0; k < 14; k++) dot(x + r() * 256, 90 + r() * 80, 2 + r() * 4, 'rgba(255,255,255,.45)');
      g.fillStyle = '#fff'; g.fillRect(x + 22, 22, 212, 52); g.fillStyle = '#d8480c'; fitText(g, 'CAM SỦI', x + 128, 50, 190, 44, 900);
    }
  });
  // mặt nước lẩu: váng ớt, váng mỡ
  at(CELL.broth, (w, h) => {
    const gr = g.createRadialGradient(64, 64, 8, 64, 64, 66); gr.addColorStop(0, '#e8702a'); gr.addColorStop(0.7, '#cf4416'); gr.addColorStop(1, '#8e260c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 90; k++) { const x = r() * w, y = r() * h, q = 1.2 + r() * r() * 8; dot(x, y, q, 'rgba(255,170,60,.5)'); dot(x, y, q * 0.72, 'rgba(214,58,14,.75)'); }
    for (let k = 0; k < 46; k++) { g.fillStyle = r() < 0.6 ? '#7a1408' : '#f2c25a'; g.fillRect(r() * w, r() * h, 1.6, 2.4); }
  });
  // vỏ chiên/nướng: nền trắng để nhân với màu đỉnh, xém chỗ đậm chỗ nhạt
  at(CELL.crust, (w, h) => {
    g.fillStyle = '#f4e6d2'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 120; k++) dot(r() * w, r() * h, 2 + r() * 9, `rgba(${150 + r() * 60 | 0},${88 + r() * 40 | 0},46,.2)`);
    for (let k = 0; k < 90; k++) dot(r() * w, r() * h, 0.6 + r() * 2.4, 'rgba(66,28,10,.5)');
    for (let k = 0; k < 120; k++) dot(r() * w, r() * h, 0.6 + r() * 1.6, 'rgba(255,250,225,.75)');
  });
  at(CELL.towel, (w, h) => {
    g.fillStyle = '#f6fbff'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a72c8'; g.fillRect(0, 7, w, 5); g.fillRect(0, h - 12, w, 5);
    fitText(g, 'KHĂN LẠNH', w / 2, h / 2 + 1, w - 26, 24, 900);
  });
  at(CELL.neck, (w, h) => { g.fillStyle = '#d2a544'; g.fillRect(0, 0, w, h); g.fillStyle = '#14305e'; g.fillRect(0, 20, w, 26); for (let k = 0; k < 4; k++) dot(16 + k * 32, 33, 7, '#f6cf5c'); });
  // nan tre đan
  at(CELL.weave, (w, h) => {
    g.fillStyle = '#6e4a22'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const v = r() * 26 | 0, ho = (i + j) % 2; g.fillStyle = `rgb(${206 + v},${162 + v},${96 + v})`; g.fillRect(i * 16 + (ho ? 0 : 3), j * 16 + (ho ? 3 : 0), ho ? 16 : 10, ho ? 10 : 16); }
  });
  // sáu mặt xúc xắc
  for (let v = 1; v <= 6; v++) at(dieCell(v), () => {
    g.fillStyle = '#fbf8ee'; g.fillRect(0, 0, 64, 64);
    const L = 17, M = 32, H = 47, c = v === 1 || v === 4 ? '#c81414' : '#181818';
    ({ 1: [[M, M]], 2: [[L, L], [H, H]], 3: [[L, L], [M, M], [H, H]], 4: [[L, L], [H, L], [L, H], [H, H]], 5: [[L, L], [H, L], [M, M], [L, H], [H, H]], 6: [[L, L], [H, L], [L, M], [H, M], [L, H], [H, H]] })[v].forEach(([x, y]) => dot(x, y, v === 1 ? 9.5 : 6.5, c));
  });
}

/* ---------- Vật liệu: aM = (nhám, kim loại, tự sáng | độ lộ viền kính) theo từng đỉnh ---------- */
function perVertex(s, glass) {
  litByPool(s);
  s.vertexShader = 'attribute vec3 aM; varying vec3 vM;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vM = aM;');
  s.fragmentShader = 'varying vec3 vM;\n' + s.fragmentShader
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;');
  s.fragmentShader = glass
    // kính: nhìn nghiêng và chỗ bắt đèn thì đục hơn, nhìn thẳng thì trong
    ? s.fragmentShader.replace('#include <opaque_fragment>', `float gF = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 2.0 );
  diffuseColor.a = min( 1.0, diffuseColor.a + vM.z * ( gF * 0.6 + max( totalSpecular.r, max( totalSpecular.g, totalSpecular.b ) ) ) );
  #include <opaque_fragment>`)
    : s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vM.z;');
}
export function propMat(map) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true });
  m.onBeforeCompile = s => perVertex(s, false); m.customProgramCacheKey = () => 'prop'; return m;
}
export const GLASS = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true });
GLASS.onBeforeCompile = s => perVertex(s, true); GLASS.customProgramCacheKey = () => 'propGlass';
const SOLID = propMat(liveTex(AT, AT, drawAtlas));

/* ---------- Bộ dựng hình ---------- */
const _c = new THREE.Color(), _d = new THREE.Color(), _v = V(0, 0, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _a = V(0, 0, 0), _b = V(0, 0, 0);
const mix = (c, hex, k) => c.lerp(_d.set(hex), THREE.MathUtils.clamp(k, 0, 1));

/* Một khối đã tô: p vị trí, e góc xoay, s tỉ lệ, r nhám, m kim loại, g tự sáng, a độ đục (có a = vào lớp kính),
   uv ô ảnh, plan phủ ảnh từ trên xuống (skew: kéo chéo theo chiều cao để mặt bên không bị sọc), tint(màu, đỉnh) chỉnh màu từng đỉnh trước khi đặt vào chỗ */
export function part(geo, color, { p = [0, 0, 0], e = [0, 0, 0], s = 1, r = 0.6, m = 0, g = 0, a, uv, plan, skew = 0, tint } = {}) {
  const src = geo.attributes, n = src.position.count, k = a === undefined && !geo.userData.glass ? 3 : 4, out = new THREE.BufferGeometry();
  const pos = src.position.clone(), nor = src.normal.clone(), col = new Float32Array(n * k), mt = new Float32Array(n * 3), tx = new Float32Array(n * 2);
  const [cx, cy, cw, ch] = uv || WHITE;
  for (let i = 0; i < n; i++) {
    if (src.color) _c.fromBufferAttribute(src.color, i); else _c.set(color);
    _v.fromBufferAttribute(pos, i);
    if (tint) tint(_c, _v, i);
    _c.toArray(col, i * k); if (k === 4) col[i * 4 + 3] = a ?? src.color.getW(i);
    if (src.aM) { mt[i * 3] = src.aM.getX(i); mt[i * 3 + 1] = src.aM.getY(i); mt[i * 3 + 2] = src.aM.getZ(i); } else { mt[i * 3] = r; mt[i * 3 + 1] = m; mt[i * 3 + 2] = g; }
    let U = 0.5, W = 0.5;
    if (plan) { U = (_v.x + _v.y * skew) * plan + 0.5; W = (_v.z - _v.y * skew) * plan + 0.5; U = Math.abs(((U % 2) + 2) % 2 - 1); W = Math.abs(((W % 2) + 2) % 2 - 1); } else if (uv && src.uv) { U = src.uv.getX(i); W = src.uv.getY(i); }
    tx[i * 2] = (cx + (cw ? 2 + U * (cw - 4) : 0)) / AT; tx[i * 2 + 1] = 1 - (cy + (ch ? 2 + (1 - W) * (ch - 4) : 0)) / AT;
  }
  out.setAttribute('position', pos); out.setAttribute('normal', nor); out.setAttribute('uv', new THREE.BufferAttribute(tx, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, k)); out.setAttribute('aM', new THREE.BufferAttribute(mt, 3));
  _m.compose(_v.fromArray(p), _q.setFromEuler(_e.set(e[0], e[1], e[2], e[3] || 'XYZ')), Array.isArray(s) ? _a.fromArray(s) : _a.setScalar(s));
  out.applyMatrix4(_m);
  // bỏ tam giác dẹt (chỏm cầu, vành trùng nhau) để khỏi tốn đỉnh
  const I = geo.index.array, keep = [], P = i => _v.fromBufferAttribute(pos, i);
  for (let i = 0; i < I.length; i += 3) { _a.copy(P(I[i])); _b.copy(P(I[i + 1])).sub(_a); const u = P(I[i + 2]).sub(_a); if (_b.cross(u).lengthSq() > 1e-17) keep.push(I[i], I[i + 1], I[i + 2]); }
  out.setIndex(keep); return out;
}
export const fuse = list => list.length ? mergeGeometries(list, false) : null;

/* Hình tròn xoay. Mỗi vành: [bán kính, cao, màu, nhám, kim loại, tự sáng, độ đục]; bỏ trống = như vành trước.
   Hai vành trùng chỗ = cạnh sắc / đổi màu gọn. Mặt ngoài đi từ dưới lên, lòng trong đi từ trên xuống. */
export function rev(rows, seg = 18, glass = false) {
  const g = new THREE.LatheGeometry(rows.map(q => new THREE.Vector2(q[0], q[1])), seg); g.normalizeNormals();
  let st = ['#ffffff', 0.5, 0, 0, 1]; const R = rows.map(q => { st = st.map((x, i) => q[i + 2] ?? x); return [_c.set(st[0]).toArray(), ...st.slice(1)]; });
  const n = g.attributes.position.count, col = new Float32Array(n * 4), mt = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const q = R[i % rows.length]; col.set([...q[0], q[4]], i * 4); mt.set([q[1], q[2], q[3]], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('aM', new THREE.BufferAttribute(mt, 3)); g.userData.glass = glass;
  return g;
}
/* Nắn một khối có sẵn rồi tính lại pháp tuyến liền mạch */
export function shape(geo, fn) {
  let g = geo.clone(); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); fn(_v); p.setXYZ(i, _v.x, _v.y, _v.z); }
  g.computeVertexNormals(); return g;
}
const mesh = (P, I, U) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (U) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
export const curve = (pts, n) => new THREE.CatmullRomCurve3(pts.map(q => V(...q))).getPoints(n);
/* Dải mỏng hai mặt chạy theo đường cong (lá, sợi, râu mực) */
export function ribbon(pts, w, { twist = 0, up = V(0, 1, 0) } = {}) {
  const P = [], I = [], U = [], n = pts.length, t = V(0, 0, 0), d = V(0, 0, 0);
  for (let f = 0; f < 2; f++) for (let i = 0; i < n; i++) {
    const k = i / (n - 1); t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    d.crossVectors(t, up).normalize().applyAxisAngle(t, twist * k).multiplyScalar((typeof w === 'function' ? w(k) : w) / 2);
    P.push(pts[i].x + d.x, pts[i].y + d.y, pts[i].z + d.z, pts[i].x - d.x, pts[i].y - d.y, pts[i].z - d.z); U.push(k, 0, k, 1);
    if (i < n - 1) { const a = f * n * 2 + i * 2, b = a + 1, c = a + 2, e = a + 3; f ? I.push(a, b, c, b, e, c) : I.push(a, c, b, b, c, e); }
  }
  return mesh(P, I, U);
}
/* Ống có bán kính thay đổi theo đường cong (tôm, sả, quai nồi, kẹo) */
export function tube(pts, rad, sides = 6, { up = V(0, 1, 0), twist = 0, flat = 1, cap = true } = {}) {
  const P = [], I = [], n = pts.length, t = V(0, 0, 0), d = V(0, 0, 0), h = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), R = typeof rad === 'function' ? rad(k) : rad; t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    d.crossVectors(t, up).normalize(); h.crossVectors(d, t);
    for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU + twist * k, x = Math.cos(a) * R, y = Math.sin(a) * R * flat; P.push(pts[i].x + d.x * x + h.x * y, pts[i].y + d.y * x + h.y * y, pts[i].z + d.z * x + h.z * y);
      if (i < n - 1) { const A = i * sides + j, B = i * sides + (j + 1) % sides; I.push(A, A + sides, B, B, A + sides, B + sides); }
    }
  }
  if (cap) for (const e of [0, n - 1]) { const c = P.length / 3; P.push(pts[e].x, pts[e].y, pts[e].z); for (let j = 0; j < sides; j++) { const A = e * sides + j, B = e * sides + (j + 1) % sides; e ? I.push(c, B, A) : I.push(c, A, B); } }
  return mesh(P, I);
}

/* ---------- Khối dùng lại ---------- */
const GE = { ball: new THREE.SphereGeometry(1, 8, 6), nut: new THREE.SphereGeometry(1, 5, 4), crumb: new THREE.SphereGeometry(1, 4, 2), box: new THREE.BoxGeometry(1, 1, 1), nub: new THREE.SphereGeometry(1, 5, 3), half: new THREE.SphereGeometry(1, 7, 3, 0, TAU, 0, Math.PI / 2) };
const at = (x, y, z, e, s) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...e, 'YXZ')), V(s, s, s));
// khối vuông bo góc (đậu hũ, đá viên)
const lump = shape(new THREE.BoxGeometry(2, 2, 2, 2, 2, 2), v => v.divideScalar(Math.pow(Math.abs(v.x) ** 5 + Math.abs(v.y) ** 5 + Math.abs(v.z) ** 5, 0.2)));
// cánh gà: một đầu to, thân cong, thóp dần về đầu xương
const wingShape = (thin, bend) => shape(new THREE.SphereGeometry(1, 7, 7), v => { const k = (v.y + 1) / 2, w = lerp(thin, 0.62, k ** 0.7); [v.x, v.y, v.z] = [v.y * 1.18, -v.x * w * 0.78 - v.y * v.y * 0.18, v.z * w + Math.sin(k * 3.1) * bend]; });
const wingGeo = [wingShape(0.24, 0.12), wingShape(0.44, 0.34)];
const leafGeo = ribbon(curve([[0, 0, 0], [0.34, 0.13, 0], [0.7, 0.15, 0], [1, 0.02, 0]], 4), k => 0.5 * Math.sin(Math.PI * Math.pow(k, 0.72)) + 0.012);
const shrimpGeo = tube(Array.from({ length: 8 }, (_, i) => { const a = i / 7 * 4.1, q = 1 - i * 0.05; return V(Math.cos(a) * q, 0, Math.sin(a) * q); }), k => lerp(0.46, 0.13, k ** 1.3), 5);
const ringGeo = shape(new THREE.TorusGeometry(1, 0.34, 4, 9), v => { [v.y, v.z] = [v.z, -v.y]; });
// vỏ nghêu ngửa: lưng úp xuống, lòng hướng lên
const chilliGeo = new THREE.TorusGeometry(1, 0.36, 3, 6).rotateX(Math.PI / 2);
const shellOut = shape(new THREE.SphereGeometry(1, 7, 2, 0, TAU, 0, Math.PI / 2), v => { v.y *= 0.62; v.z *= 0.8; v.x *= 1.05 - v.z * 0.12; }).rotateX(Math.PI);
const shellIn = rev([[1, 0, '#b89aa0', 0.28], [0.76, -0.14, '#f3eadf'], [0, -0.36, '#fbf6ec']], 7).scale(1, 1, 0.8);
const snailGeo = rev([[0, -0.03, '#e9d6b0', 0.3], [0.3, 0.0, '#e9d6b0'], [0.37, 0.14, '#4c3020', 0.28], [0.27, 0.36, '#a98452'], [0.3, 0.42, '#4a2e1e'], [0.16, 0.68, '#9a7546'], [0.18, 0.73, '#3e2618'], [0.05, 0.98, '#6e4c2c']], 6);

const WHITE_C = '#e4e0d4';
// đĩa sứ có vành màu
const plate = (R, ring = '#2b5aa6', base = WHITE_C) => part(rev([[R * 0.64, 0, base, 0.16], [R * 0.97, 0.0145], [R, 0.0166], [R * 0.97, 0.0178], [R * 0.91, 0.0158], [R * 0.91, 0.0158, ring], [R * 0.85, 0.0135], [R * 0.85, 0.0135, base], [R * 0.68, 0.0075], [0, 0.0065]], 22));
// chén/tô: vành màu, lòng sâu tới 'floor'
const bowl = (R, H, { out = WHITE_C, ring = '#2b5aa6', inn = WHITE_C, seg = 18, floor = 0.3, rough = 0.16 } = {}) => part(rev([[R * 0.5, 0, out, rough], [R * 0.52, 0.006], [R * 0.86, H * 0.55], [R * 0.95, H * 0.8], [R * 0.95, H * 0.8, ring], [R, H], [R * 0.965, H + 0.002], [R * 0.93, H * 0.9], [R * 0.93, H * 0.9, inn], [R * 0.72, H * floor]], seg));
const dip = (x, z, sauce, chilli = true, R = 0.027) => { const at = q => { q.translate(x, 0.0075, z); return q; }; return [at(bowl(R, 0.015, { seg: 12, ring: '#d9d4c6' })), at(part(rev([[R * 0.9, 0.0122, sauce, 0.12], [0, 0.0122]], 12))), ...(chilli ? [0, 1, 2].map(i => at(part(GE.crumb, '#e0230e', { p: [Math.cos(i * 2.3) * 0.011, 0.0135, Math.sin(i * 2.3) * 0.011], s: [0.0042, 0.0018, 0.0034], r: 0.25 }))) : [])]; };
const shadow = (R, a = 0.62, sx = 1, sz = 1) => { const q = part(rev([[R * 1.55, 0, '#000000', 1, 1, 0, 0], [R * 0.98, 0, '#000000', 1, 1, 0, a * 0.7], [R * 0.55, 0, '#000000', 1, 1, 0, a]], 14, true)); q.scale(sx, 1, sz); return q; };
// rải đều theo hoa hướng dương, hơi xô lệch
const pile = (r, n, R, fn) => Array.from({ length: n }, (_, i) => { const a = i * 2.39996 + r() * 0.7, d = R * Math.sqrt((i + 0.5) / n); return fn(Math.cos(a) * d, Math.sin(a) * d, d / R, i); }).flat();
const leaf = (r, x, y, z, L, color = '#3f8a34', o = {}) => part(leafGeo, color, { p: [x, y, z], e: [(r() - 0.5) * 0.7, r() * TAU, (r() - 0.3) * 0.5], s: [L, L, L * 0.9], r: 0.42, tint: (c, v) => mix(c, '#b9d86a', 0.5 - Math.abs(v.z) * 2.4 - v.x * 0.25), ...o });
const sprig = (r, x, y, z, L, color) => [0, 1, 2, 3].map(i => leaf(r, x + (r() - 0.5) * L * 0.5, y + i * L * 0.05, z + (r() - 0.5) * L * 0.5, L * (0.8 + r() * 0.4), color));
const shred = (r, x, y, z, L, w, color, o = {}) => { const a = r() * TAU, b = (r() - 0.5) * 1.6, q = t => [x + Math.cos(a + b * t) * L * t, y + (0.25 - t * t) * L * 0.22 + (r() - 0.5) * 0.004, z + Math.sin(a + b * t) * L * t]; return part(ribbon([-0.5, -0.17, 0.17, 0.5].map(t => V(...q(t))), w, { twist: (r() - 0.5) * 2.4 }), color, { r: 0.5, ...o }); };
const dome = (R, h, color, y = 0.007, o = {}) => part(rev([[R, y, color, 0.55], [R * 0.8, y + h * 0.52], [R * 0.45, y + h * 0.88], [0, y + h]], 14), null, o);
const chilli = (r, x, y, z, s = 1) => part(chilliGeo, '#e02a12', { p: [x, y, z], e: [(r() - 0.5) * 0.8, r() * 3, (r() - 0.5) * 0.8], s: 0.0058 * s, r: 0.22 });
const lime = (x, y, z, ry, s = 0.017) => [part(GE.half, '#4f8f22', { p: [x, y, z], e: [2.2, ry, 0], s: [s, s * 0.9, s], r: 0.35 }), part(rev([[1, 0, '#dcea9a', 0.25], [0.86, 0.01, '#a9cc4a'], [0, 0.01, '#d6e88a']], 7), null, { p: [x, y, z], e: [2.2 - Math.PI, ry, 0], s })];

/* ---------- Từng món: s = bóng dưới chân, g = trong suốt, còn lại là khối đặc ---------- */
const DISH = {
  // v: 0 còn nguyên, 1 uống dở, 2 gần cạn
  bottle(r, v) {
    const S = [[0.026, 0.002], [0.0318, 0.0065], [0.0325, 0.014], [0.0325, 0.148], [0.0298, 0.171], [0.022, 0.196], [0.0155, 0.217], [0.0131, 0.242], [0.0129, 0.268], [0.0148, 0.27], [0.0148, 0.278], [0.0115, 0.28]];
    const lv = [0.232, 0.165, 0.046][v], full = ['#1c6426', 0.07, 0, 0.6, 0.92], air = ['#1f8a34', 0.07, 0, 0.55, 0.68], rows = [];
    S.forEach(([a, y], i) => { rows.push([a, y, ...(y < lv ? full : air)]); const q = S[i + 1]; if (q && y < lv && q[1] >= lv) { const R = lerp(a, q[0], (lv - y) / (q[1] - y)); rows.push([R, lv, ...full], [R, lv, ...air]); } });
    const o = [part(new THREE.CylinderGeometry(0.0331, 0.0331, 0.074, 12, 1, true), '#ffffff', { p: [0, 0.092, 0], uv: CELL.label, r: 0.45 }), part(new THREE.CylinderGeometry(0.0139, 0.0156, 0.03, 10, 1, true), '#ffffff', { p: [0, 0.2345, 0], uv: CELL.neck, r: 0.3, m: 0.5 })];
    if (v === 0) o.push(part(rev([[0.0162, 0.272, '#d9a63a', 0.28, 0.75], [0.0158, 0.2765], [0.0142, 0.2835], [0, 0.285]], 12)));
    return { o, g: [part(rev(rows, 12, true))], s: [shadow(0.034, 0.7)] };
  },
  tea(r) {
    const o = [[0.008, 0.094, 0.004], [-0.011, 0.088, -0.006], [0.002, 0.07, -0.012], [-0.006, 0.062, 0.012]].map(([x, y, z], i) => part(lump, '#e6f4ff', { p: [x, y, z], e: [r() * 2, r() * 3, r() * 2], s: 0.0118 - i * 0.0006, r: 0.08, g: 0.12 }));
    const g = [part(rev([[0.0262, 0.01, '#c4600c', 0.1, 0, 0.2, 0.9], [0.0328, 0.098, '#ffa42c', 0.1, 0, 0.2, 0.8], [0.0328, 0.098, '#ffb854', 0.06, 0, 0.3, 0.6], [0, 0.098]], 12, true)),
      part(rev([[0.028, 0.001, '#cfe6ea', 0.06, 0, 1.2, 0.3], [0.0298, 0.007, '#dcf0f4', 0.06, 0, 1.2, 0.14], [0.0372, 0.121], [0.0366, 0.1228, '#ffffff', 0.06, 0, 1.2, 0.5], [0.0352, 0.1214, '#dcf0f4', 0.06, 0, 1, 0.12], [0.0335, 0.098]], 14, true))];
    return { o, g, s: [shadow(0.031, 0.55)] };
  },
  can() {
    const al = ['#c9ced4', 0.26, 0.8];
    return { o: [part(rev([[0.0245, 0.0005, ...al], [0.0325, 0.0085]], 14)), part(new THREE.CylinderGeometry(0.0328, 0.0328, 0.1, 14, 1, true), '#ffffff', { p: [0, 0.0585, 0], uv: CELL.can, r: 0.28, m: 0.35 }),
      part(rev([[0.0328, 0.1085, ...al], [0.0268, 0.1185], [0.0268, 0.1212], [0.0252, 0.1212], [0.0245, 0.1175], [0, 0.1175]], 14)),
      part(rev([[0.0115, 0], [0.0095, 0.0016], [0, 0.0016]], 8), null, { p: [0, 0.1177, 0.006], s: [0.75, 1, 1.15], tint: c => c.set('#e9edf0') }), part(rev([[0.0062, 0.0002, '#1a0f08', 0.5], [0, 0.0002]], 8), null, { p: [0, 0.1176, -0.0135] })], s: [shadow(0.033, 0.62)] };
  },
  towel() {
    // khăn cuộn trong bao nhựa, hai đầu hàn kín
    const roll = tube([-0.062, -0.052, -0.045, -0.018, 0.018, 0.045, 0.052, 0.062].map(x => V(x, 0.0165, 0)), k => 0.0245 * Math.pow(Math.sin(Math.PI * lerp(0.1, 0.9, k)), 0.34), 10, { flat: 0.68 });
    return { o: [part(roll, '#ffffff', { r: 0.2, tint: (c, v) => { if (v.y < 0.012) c.multiplyScalar(0.72); } }), ...[-1, 1].map(s => part(GE.box, '#dcebf6', { p: [s * 0.066, 0.011, 0], e: [0, 0, s * 0.25], s: [0.012, 0.0016, 0.047], r: 0.18 }))].map((q, i) => { if (!i) { const P = q.attributes.position, U = q.attributes.uv, [x, y, w, h] = CELL.towel; for (let k = 0; k < P.count; k++) U.setXY(k, (x + w * (0.5 + P.getX(k) / 0.126)) / AT, 1 - (y + h * (0.5 + P.getZ(k) / 0.05)) / AT); } return q; }), s: [shadow(0.04, 0.5, 1.6, 0.75)] };
  },
  peanut(r) {
    return { o: [bowl(0.074, 0.044, { ring: '#c23a22' }), dome(0.062, 0.016, '#8a5226', 0.026),
      ...pile(r, 27, 0.056, (x, z, d) => part(GE.nut, r() < 0.45 ? '#efc27c' : r() < 0.6 ? '#c98544' : '#a8582c', { p: [x, 0.046 - d * d * 0.012, z], e: [r() - 0.5, r() * 3, r() - 0.5], s: [0.0118, 0.0074, 0.0076], r: 0.42, tint: (c, v) => mix(c, '#fbe0a8', v.x > 0.7 ? 0.6 : 0) }))], s: [shadow(0.05, 0.7)] };
  },
  tofu(r) {
    const o = [part(rev([[0.082, 0, '#ffffff', 0.7], [0.116, 0.011], [0.119, 0.0165], [0.113, 0.0165], [0.104, 0.008], [0, 0.006]], 20), null, { uv: CELL.weave, plan: 4.1, tint: c => c.set('#f4e2b8') }),
      ...[0.4, 1.9, 3.4, 4.9].map(a => part(leafGeo, '#2f7a30', { p: [Math.cos(a) * -0.052, 0.0095, Math.sin(a) * -0.052], e: [0.05, -a, -0.06], s: [0.15, 0.028, 0.15], r: 0.35, tint: (c, v) => mix(c, '#8fc04a', 0.55 - Math.abs(v.z) * 3) })), ...dip(0.068, 0.052, '#8a1f10')];
    const top = [];
    [[-0.05, 0.03], [-0.052, -0.022], [-0.006, 0.048], [-0.004, 0.0], [0, -0.05], [0.045, -0.028], [0.04, 0.012]].forEach(q => top.push([q[0], 0.028, q[1]])); [[-0.03, 0.012], [0.004, -0.024], [0.016, 0.026]].forEach(q => top.push([q[0], 0.057, q[1]]));
    for (const [x, y, z] of top) o.push(part(lump, '#ffcb62', { p: [x, y, z], e: [(r() - 0.5) * 0.3, r() * 3, (r() - 0.5) * 0.3], s: [0.0215, 0.0165, 0.0205], r: 0.55, uv: CELL.crust, plan: 0.36, skew: 0.6, tint: (c, v) => { mix(c, '#c87a22', Math.max(0, Math.hypot(v.x, v.y, v.z) - 1.02) * 1.9); if (v.y < -0.4) c.multiplyScalar(0.6); } }));
    o.push(...sprig(r, 0.012, 0.074, 0.005, 0.03, '#4a9a3a'));
    return { o, s: [shadow(0.1, 0.6)] };
  },
  snail(r) {
    const dk = { out: '#5a3018', ring: '#7a4826', inn: '#6a3a1e', rough: 0.24, floor: 0.35 };
    return { o: [bowl(0.114, 0.04, dk), part(rev([[0.102, 0.031, '#e8d2a0', 0.2], [0.06, 0.034, '#f2e4c0'], [0, 0.035]], 18)),
      ...pile(r, 12, 0.076, (x, z, d) => part(snailGeo, null, { p: [x, 0.04 + (1 - d) * 0.012, z], e: [1.15 + r() * 0.6, r() * TAU, (r() - 0.5) * 0.6, 'YXZ'], s: 0.046 + r() * 0.006 })),
      ...pile(r, 4, 0.06, (x, z) => leaf(r, x, 0.057, z, 0.032, '#3a8a2e')), ...pile(r, 4, 0.066, (x, z) => chilli(r, x, 0.052, z))], s: [shadow(0.085, 0.68)] };
  },
  clam(r) {
    const o = [bowl(0.116, 0.056, {}), part(rev([[0.105, 0.04, '#c9bc86', 0.1], [0, 0.04, '#e2d8a8']], 18))];
    pile(r, 8, 0.074, (x, z, d) => {
      const y = 0.05 + (1 - d) * 0.014, ry = r() * TAU, tilt = (r() - 0.5) * 0.5, s = 0.026 + r() * 0.003, tone = r() < 0.5 ? '#f0e4ca' : '#dccbb0';
      const M = at(x, y, z, [tilt, ry, 0], s);
      const band = (c, v) => mix(c, '#8a6a5c', Math.sin(v.y * 17) > 0.25 ? 0.5 : 0);
      const w = 1.1 + r() * 0.3, up = { p: [0, 0.8 * Math.sin(w), -0.8 - 0.8 * Math.cos(w)], e: [w, Math.PI, 0] };   // mảnh trên bật quanh bản lề sau
      const one = [part(shellOut, tone, { r: 0.34, tint: band }), part(shellIn), part(shellOut, tone, { ...up, r: 0.34, tint: band }), part(shellIn, null, up), part(GE.nub, '#f0a850', { p: [0, -0.06, 0.02], s: [0.52, 0.24, 0.38], r: 0.25, tint: (c, v) => mix(c, '#fbe6c0', v.y) })];
      one.forEach(q => q.applyMatrix4(M)); o.push(...one); return [];
    });
    for (const [x, z, a] of [[-0.03, 0.055, 0.5], [0.05, -0.045, 2.3]]) o.push(part(tube([V(-0.045, 0, 0), V(0, 0.006, 0), V(0.05, 0, 0)], k => lerp(0.0062, 0.004, k), 6), '#d6dc8a', { p: [x, 0.066, z], e: [0, a, 0.12], r: 0.4, tint: (c, v) => mix(c, '#7fae4a', v.x * 14) }));
    o.push(...pile(r, 5, 0.075, (x, z) => chilli(r, x, 0.073, z)), ...sprig(r, 0.0, 0.074, 0.0, 0.03, '#3d8f36'));
    return { o, s: [shadow(0.085, 0.68)] };
  },
  wing(r) {
    const o = [plate(0.118, '#c23a22'), leaf(r, -0.09, 0.012, 0.045, 0.1, '#6fb03c', { e: [0.1, 0.35, 0.1] }), leaf(r, -0.07, 0.012, -0.075, 0.095, '#7fc046', { e: [0, -0.5, 0.12] })];
    [[-0.036, 0.027, 0.044, 0.35], [0.034, 0.027, 0.034, 2.0], [-0.044, 0.027, -0.016, 1.2], [0.026, 0.027, -0.044, 3.5], [0.0, 0.05, 0.01, 5.2], [-0.018, 0.048, -0.05, 0.3], [0.054, 0.045, -0.004, 4.5]].forEach(([x, y, z, a], q) => {
      const M = at(x, y, z, [(r() - 0.5) * 0.5, a, (r() - 0.5) * 0.3], 0.041 + r() * 0.004);
      const one = [part(wingGeo[q % 2], '#c25a14', { r: 0.26, uv: CELL.crust, plan: 0.42, tint: (c, v) => { mix(c, '#5e2208', 0.35 - v.y * 1.3); mix(c, '#f0a03a', v.y * 1.5); } }), part(GE.nub, '#f3e6c8', { p: [-1.22, -0.24, 0.02], s: [0.2, 0.15, 0.17], r: 0.45 })];
      one.forEach(g => g.applyMatrix4(M)); o.push(...one);
    });
    for (let i = 0; i < 3; i++) o.push(part(rev([[1, -0.12, '#2f7a2a', 0.3], [1, 0.1], [1, 0.1, '#dcecb4', 0.3], [0, 0.1, '#eef4d0']], 10), null, { p: [0.074 - i * 0.011, 0.02 + i * 0.004, 0.066 + i * 0.012 - 0.01], e: [0.25, 0, 0.3], s: 0.017 }));
    o.push(...pile(r, 16, 0.062, (x, z, d) => part(GE.crumb, r() < 0.6 ? '#e8b95a' : '#c98a30', { p: [x, 0.066 - d * d * 0.026, z], e: [r() * 3, r() * 3, 0], s: [0.0048, 0.003, 0.004], r: 0.6 })), ...pile(r, 4, 0.05, (x, z) => chilli(r, x, 0.069, z, 0.9)));
    return { o, s: [shadow(0.092, 0.62)] };
  },
  salad(r) {
    return { o: [plate(0.12, '#3f8f4c'), dome(0.074, 0.019, '#8aa642'),
      ...pile(r, 56, 0.084, (x, z, d, i) => shred(r, x, 0.039 - d * d * 0.024 + r() * 0.006, z, 0.05, 0.0062, i % 8 === 0 ? '#f07a22' : r() < 0.4 ? '#f2e88e' : r() < 0.6 ? '#d3e592' : '#a9c95a')),
      ...pile(r, 7, 0.06, (x, z, d) => shred(r, x, 0.05 - d * d * 0.02, z, 0.042, 0.011, '#9a5a26', { r: 0.55, uv: CELL.crust })),
      ...pile(r, 8, 0.066, (x, z, d) => part(GE.crumb, '#d9a45a', { p: [x, 0.051 - d * d * 0.022, z], s: 0.005, r: 0.5 })), ...pile(r, 6, 0.07, (x, z, d) => leaf(r, x, 0.05 - d * d * 0.022, z, 0.032, r() < 0.5 ? '#3a8a34' : '#5aa840')), ...pile(r, 4, 0.05, (x, z) => chilli(r, x, 0.054, z))], s: [shadow(0.094, 0.62)] };
  },
  squid(r) {
    const o = [plate(0.122, '#7fb8a4', '#bfd9cc')];
    // thân mực khô ép dẹt có hai vây, mép xém
    const body = curve([[-0.07, 0.003, 0], [-0.03, 0.011, 0], [0.018, 0.007, 0], [0.052, 0.011, 0]], 10);
    const W = k => k < 0.4 ? 0.014 + 0.082 * Math.sin(k / 0.4 * 2.55) : lerp(0.059, 0.05, (k - 0.4) / 0.6);
    const toast = (c, v) => { mix(c, '#f6cf92', 0.5 - Math.abs(v.z) * 22); mix(c, '#6a2c0c', Math.max(0, Math.abs(v.z) * 30 - 0.62)); };
    const put = { p: [-0.018, 0.012, -0.024], e: [0, 0.36, 0], s: [1.16, 1.2, 1.16] };
    o.push(part(ribbon(body, W), '#e2a05c', { ...put, uv: CELL.crust, r: 0.5, tint: toast }));
    for (const z of [-0.012, 0.012]) o.push(part(ribbon([0.3, 0.55, 0.8, 1].map(k => { const q = body[Math.round(k * 10)]; return V(q.x, q.y + 0.0012, z); }), 0.0016), '#8a3e12', { ...put, r: 0.6 }));
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.2, L = 0.05 + r() * 0.018, b = (r() - 0.5) * 1.3; o.push(part(ribbon(curve([[0.05, 0.011, a * 0.02], [0.054 + Math.cos(a) * L * 0.5, 0.012 + r() * 0.008, Math.sin(a) * L * 0.5], [0.054 + Math.cos(a + b) * L, 0.006 + r() * 0.01, Math.sin(a + b * 0.6) * L]], 4), k => lerp(0.0078, 0.0022, k), { twist: r() * 1.4 }), '#cf8440', { ...put, r: 0.5, tint: (c, v) => mix(c, '#5e2408', (v.x - 0.075) * 22) })); }
    // mực xé sợi
    o.push(...pile(r, 17, 0.036, (x, z, d) => shred(r, x - 0.026, 0.021 + (1 - d) * 0.012, z + 0.058, 0.052, 0.0062, r() < 0.5 ? '#f8dca6' : '#eebc78', { r: 0.6 })));
    o.push(...dip(0.07, 0.048, '#c8280c', false, 0.03), ...lime(0.087, 0.022, -0.002, 0.6));
    return { o, s: [shadow(0.094, 0.6)] };
  },
  banhtrang(r) {
    const box = part(rev([[0.052, 0, '#b98a52', 0.8], [0.08, 0.044], [0.083, 0.046], [0.079, 0.046, '#d8ad72'], [0.066, 0.024]], 16));
    const o = [box, dome(0.071, 0.02, '#a8441a', 0.03),
      ...pile(r, 40, 0.068, (x, z, d) => shred(r, x, 0.054 - d * d * 0.014 + r() * 0.006, z, 0.046, 0.0062, r() < 0.45 ? '#e98a3a' : r() < 0.6 ? '#f2b870' : '#cf5a1e', { r: 0.34 })),
      ...pile(r, 8, 0.052, (x, z) => shred(r, x, 0.063, z, 0.03, 0.004, '#5e1c0c')), ...pile(r, 6, 0.055, (x, z) => leaf(r, x, 0.062, z, 0.028, '#3f9236'))];
    for (const [x, z, a] of [[-0.028, 0.02, 0.4], [0.03, 0.026, 2.4], [0.0, -0.034, 4]]) o.push(part(GE.half, '#f6f0e2', { p: [x, 0.066, z], e: [Math.PI + 0.35, a, 0], s: [0.0155, 0.013, 0.0125], r: 0.3 }), part(rev([[1, 0, '#fbf6ea', 0.3], [0.62, 0.02], [0.62, 0.02, '#f0a41e', 0.4], [0, 0.18, '#f8bc3a']], 9), null, { p: [x, 0.066, z], e: [0.35, a, 0], s: [0.0155, 0.0155, 0.0125] }));
    for (const s of [-1, 1]) o.push(part(tube([V(0, 0, 0), V(0, 0.105, 0)], k => lerp(0.0014, 0.0022, k), 4, { up: V(1, 0, 0) }), '#e6cb92', { p: [s * 0.012 + 0.02, 0.045, -0.03], e: [-0.62, 0, s * 0.2 - 0.3], r: 0.7 }));
    return { o, s: [shadow(0.06, 0.65)] };
  },
  candy(r) {
    const o = [part(ribbon([-0.084, -0.045, 0, 0.045, 0.084].map((x, i) => V(x, 0.003 + (i % 2) * 0.0022, 0)), 0.13), '#f3ead2', { r: 0.32 })];
    // kẹo kéo xoắn: bốn sợi trắng – hồng – trắng – nâu đậu phộng
    [[-0.046, 0.013, 0.02], [-0.022, 0.013, -0.05], [0.004, 0.013, 0.04], [0.03, 0.013, -0.02], [-0.018, 0.03, 0.12], [0.012, 0.03, -0.14]].forEach(([z, y, a], q) => {
      const col = [q % 2 ? '#f7b8c4' : '#fbf0d8', '#fffaf0', q % 2 ? '#e8627e' : '#e8b45a', '#fffaf0'], n = 9;
      o.push(part(tube(Array.from({ length: n }, (_, i) => V((i / (n - 1) - 0.5) * 0.128, Math.sin(i * 1.1 + q) * 0.0012, Math.sin(i * 0.7 + q * 2) * 0.0022)), k => 0.0108 * Math.pow(Math.sin(Math.PI * lerp(0.12, 0.88, k)), 0.3), 8, { twist: 7.4 }), '#ffffff', { p: [0, y, z], e: [0, a, 0], r: 0.24, tint: (c, v, i) => c.set(i < n * 8 ? col[(i % 8) >> 1] : '#f2d8b0') }));
    });
    return { o, s: [shadow(0.07, 0.5, 1.2, 0.95)] };
  },
  hotpot(r) {
    const o = [], dk = '#26282e';
    // bếp ga mini
    const slab = (w, h, d, y, c, q = {}) => part(shape(new THREE.BoxGeometry(2, 2, 2, 2, 1, 2), v => { const k = Math.abs(v.x) > 0.9 && Math.abs(v.z) > 0.9 ? 0.955 : 1; v.x *= k; v.z *= k; }), c, { p: [0, y, 0], s: [w / 2, h / 2, d / 2], r: 0.34, m: 0.2, ...q });
    o.push(slab(0.318, 0.046, 0.25, 0.031, '#b23a1a'), slab(0.306, 0.008, 0.238, 0.057, dk, { m: 0.6, r: 0.3 }), slab(0.05, 0.03, 0.006, 0.031, '#16171a', { p: [0.118, 0.031, 0.126] }), part(rev([[0.0125, 0, '#d9dde2', 0.25, 0.7], [0.0112, 0.013], [0, 0.0135]], 10), null, { p: [0.118, 0.031, 0.128], e: [Math.PI / 2, 0, 0] }));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) o.push(part(GE.box, '#101114', { p: [x * 0.13, 0.004, z * 0.1], s: [0.026, 0.01, 0.022] }));
    for (let k = 0; k < 4; k++) o.push(part(GE.box, '#3a3d44', { p: [Math.cos(k * TAU / 4 + 0.785) * 0.085, 0.066, Math.sin(k * TAU / 4 + 0.785) * 0.085], e: [0, -k * TAU / 4 - 0.785, 0], s: [0.075, 0.012, 0.006], m: 0.6, r: 0.4 }));
    // lửa ga xanh
    o.push(part(rev([[0.062, 0.061, '#0c3cff', 1, 0, 2.4], [0.066, 0.068, '#2f86ff', 1, 0, 3], [0.068, 0.0735, '#a9dcff', 1, 0, 1.8]], 18)), part(rev([[0.045, 0.061, '#5a5e66', 0.4, 0.7], [0.036, 0.067], [0, 0.067]], 12)));
    // nồi inox
    const st = ['#c4cad0', 0.24, 0.85];
    o.push(part(rev([[0.128, 0.0735, '#7d828a', 0.32, 0.8], [0.139, 0.08, ...st], [0.144, 0.122], [0.144, 0.122, '#9aa0a8'], [0.1455, 0.126, '#d6dbe0'], [0.147, 0.156, ...st], [0.156, 0.1595], [0.156, 0.162, '#eef2f5'], [0.145, 0.1605, ...st], [0.142, 0.14, '#8d9298']], 22)));
    for (const s of [-1, 1]) o.push(part(tube(curve([[0.142, 0.143, -0.032], [0.17, 0.148, -0.03], [0.182, 0.15, 0], [0.17, 0.148, 0.03], [0.142, 0.143, 0.032]], 8), 0.0052, 5, { cap: false }), '#1b1c20', { e: [0, s > 0 ? 0 : Math.PI, 0], r: 0.4 }));
    // nước lẩu và mồi
    o.push(part(rev([[0.143, 0.1465, '#e8d6cc', 0.07], [0, 0.1465]], 22), null, { uv: CELL.broth, plan: 3.45 }));
    [[0.055, 0.045, 0.4], [-0.062, 0.05, 2], [0.075, -0.035, 3.6], [-0.018, 0.092, 5]].forEach(([x, z, a]) => o.push(part(shrimpGeo, '#f07a3a', { p: [x, 0.1505, z], e: [0.18, a, 0.1], s: 0.0195, r: 0.22, tint: (c, v, i) => { if ((i / 5 | 0) % 2) mix(c, '#ffd9bc', 0.75); if (v.y > 0.1) mix(c, '#ffe6d0', 0.25); } })));
    [[-0.09, -0.012, 0.3], [0.02, 0.012, 1], [0.1, 0.03, 2]].forEach(([x, z, a]) => o.push(part(ringGeo, '#f4ead8', { p: [x, 0.1505, z], e: [0.25, a, 0.15], s: 0.0165, r: 0.2 })));
    [[-0.045, -0.02, 0], [0.028, 0.105, 2.4]].forEach(([x, z, a]) => o.push(part(GE.half, '#e0301a', { p: [x, 0.148, z], e: [0.5, a, 0.2], s: [0.024, 0.017, 0.014], r: 0.14, tint: (c, v) => mix(c, '#ff8a5a', 0.4 - v.y) })));
    [[-0.1, 0.045], [0.06, 0.004]].forEach(([x, z]) => o.push(part(rev([[0.0055, -0.004, '#e8d8b8', 0.5], [0.006, 0.004], [0.0185, 0.004, '#a87848', 0.4], [0.014, 0.0125, '#c08c56'], [0, 0.0155]], 9), null, { p: [x, 0.149, z], e: [0.2, 0, -0.15] })));
    // rau muống, ngò gai dồn một góc
    for (let i = 0; i < 11; i++) { const a = 3.7 + r() * 1.5, d = 0.05 + r() * 0.065; o.push(leaf(r, Math.cos(a) * d, 0.152 + r() * 0.012, Math.sin(a) * d, 0.052 + r() * 0.018, r() < 0.5 ? '#2f8434' : '#4ea03c')); }
    for (const a of [0.2, 0.75]) o.push(part(tube([V(-0.05, 0, 0), V(0.05, 0.004, 0)], k => lerp(0.0062, 0.0042, k), 5), '#d3dd90', { p: [-0.028 + a * 0.05, 0.153, -0.038 + a * 0.02], e: [0, a, 0], r: 0.35, tint: (c, v) => mix(c, '#74a944', v.x * 14) }));
    o.push(...pile(r, 6, 0.11, (x, z) => chilli(r, x, 0.1485, z, 1.15)));
    // vá múc
    o.push(part(tube(curve([[0.03, 0.15, -0.075], [0.085, 0.176, -0.1], [0.14, 0.215, -0.122], [0.178, 0.246, -0.14]], 6), 0.0042, 5), '#d2d8dd', { r: 0.22, m: 0.85 }), part(GE.half, '#aeb4ba', { p: [0.022, 0.158, -0.073], e: [Math.PI - 0.35, 0.4, 0], s: [0.03, 0.02, 0.03], r: 0.25, m: 0.8 }));
    return { o, s: [shadow(0.145, 0.72, 1.18, 0.92)] };
  }
};
const cache = {};
function model(key, v = 0) {
  const id = key + v; if (cache[id]) return cache[id];
  const r = rng(key.length * 97 + key.charCodeAt(0) + v * 31), d = (DISH[key] || (() => ({ o: [plate(0.118)], s: [shadow(0.09)] })))(r, v);
  return (cache[id] = { o: fuse(d.o), g: fuse(d.g || []), s: fuse(d.s || []) });
}
const VARIANTS = { bottle: 3, tea: 2, snail: 2, wing: 2, peanut: 2 };

/* ---------- Vị trí đặt đồ: nước uống gần từng ghế, đồ ăn xếp giữa bàn ---------- */
const PLATE_R = 0.118;
function slotsFor(T) {
  const L = T.L, drinks = [], foods = [];
  for (let s = 0; s < T.n; s++) {
    const sp = seatPos(T.id, s), ox = sp.ox, oz = sp.oz;
    if (Math.abs(oz) > 0.1) drinks.push([ox + 0.1, Math.sign(oz) * 0.32], [ox - 0.12, Math.sign(oz) * 0.3]);
    else drinks.push([Math.sign(ox) * (L / 2 - 0.08), 0.2], [Math.sign(ox) * (L / 2 - 0.08), -0.2]);
  }
  // xen kẽ: mỗi ghế 1 ly trước, rồi tới ly thứ 2
  const d2 = [...drinks.filter((_, i) => i % 2 === 0), ...drinks.filter((_, i) => i % 2 === 1)];
  // hộp giấy, ống đũa, chai tương, bình trà có sẵn trên bàn (tableParts trong furniture.js): [x, z, bán kính]
  const deco = (T.u === 1 ? [0] : T.u <= 3 ? [-L / 2 + 0.2, L / 2 - 0.2] : [-L / 2 + 0.2, 0, L / 2 - 0.2]).flatMap((x, i) => [[x - 0.04, 0, 0.07], [x + 0.06, 0.03, 0.035], [x + 0.02, -0.06, 0.024], [x + 0.08, -0.07, 0.022], ...(i ? [] : [[x - 0.12, 0.07, 0.065]])]);
  const n = Math.max(2, Math.round((L - 0.5) / 0.3) + 1), x0 = L / 2 - (T.u === 1 ? 0.21 : 0.25);
  for (let i = 0; i < n; i++) for (const z of [-0.125, 0.125]) {
    const x = -x0 + 2 * x0 * i / (n - 1), hit = Math.max(...deco.map(([dx, dz, r]) => PLATE_R + r - Math.hypot(x - dx, z - dz)));
    foods.push([x, z, Math.abs(x) + (hit > 0.03 ? 10 : 0)]);
  }
  // ưu tiên chỗ giữa bàn, chỗ vướng hộp giấy/ống đũa để dành sau cùng
  foods.sort((a, b) => a[2] - b[2]);
  return { drinks: d2, foods };
}

export function createProps(scene) {
  const P = { tables: TABLES.map(t => ({ group: new THREE.Group(), list: [], shown: -1, hot: [], slots: slotsFor(t) })), steam: [] };
  P.tables.forEach((T, i) => { T.group.position.set(TABLES[i].x, Y, TABLES[i].z); scene.add(T.group); });

  function rebuild(i, st) {
    const T = P.tables[i];
    const vis = T.list.filter(it => it.at <= st);
    if (vis.length === T.shown) return;
    T.shown = vis.length;
    [...T.group.children].forEach(m => { T.group.remove(m); m.geometry.dispose(); });
    let d = 0; T.hot = [];
    const free = T.slots.foods.slice(), solid = [], glass = [], shade = [];   // cả bàn chỉ tốn 2 draw call
    for (const it of vis) {
      const md = ALL_ITEMS[it.k]?.model; if (!md) continue;
      const drink = md === 'bottle' || md === 'tea' || md === 'can' || md === 'towel';
      let slot;
      if (drink) slot = T.slots.drinks[d++];
      else if (md === 'hotpot') {
        // nồi lẩu chiếm cả hai chỗ đối diện nhau, đặt giữa bàn
        const a = free.find(q => free.some(w => w !== q && w[0] === q[0])) || free[0]; if (!a) continue;
        const b = free.find(w => w !== a && w[0] === a[0]) || free.find(w => w !== a);
        slot = b && b[0] === a[0] ? [a[0], 0] : a; [a, b].forEach(q => q && free.splice(free.indexOf(q), 1));
      } else slot = free.shift();
      if (!slot) continue;
      const M = model(md, it.id % (VARIANTS[md] || 1)), ry = md === 'hotpot' ? (slot[0] > 0 ? Math.PI : 0) : (it.id * 1.37) % 6.28;
      const put = (geo, to, y = 0) => { if (geo) to.push(geo.clone().rotateY(ry).translate(slot[0], y, slot[1])); };
      put(M.o, solid); put(M.g, glass); put(M.s, shade, -0.0006 + shade.length * 0.00005);
      if (md === 'hotpot') T.hot.push([slot[0], slot[1]]);
    }
    for (const [geos, mat] of [[solid, SOLID], [[...shade, ...glass], GLASS]]) if (geos.length) { T.group.add(new THREE.Mesh(mergeGeometries(geos, false), mat)); geos.forEach(g => g.dispose()); }
  }
  P.setItems = (i, list) => { P.tables[i].list = list.slice(-44); P.tables[i].shown = -1; };
  P.addItems = (i, adds) => { P.tables[i].list.push(...adds); P.tables[i].list = P.tables[i].list.slice(-44); P.tables[i].shown = -1; };
  P.clear = i => { P.tables[i].list = []; P.tables[i].shown = -1; };

  /* ---------- Xoay chai ---------- */
  const lying = [['o', SOLID], ['g', GLASS]].map(([k, mat]) => [model('bottle', 2)[k].clone().translate(0, -0.15, 0).rotateX(Math.PI / 2), mat]);
  const spins = new Map();
  P.startSpin = (t, s) => {
    let m = spins.get(t)?.m;
    if (!m) { m = new THREE.Group(); lying.forEach(q => m.add(new THREE.Mesh(...q))); m.position.set(TABLES[t].x, Y + 0.24, TABLES[t].z); scene.add(m); }
    const sp = seatPos(t, s.seat);
    spins.set(t, { m, ...s, final: Math.atan2(sp.ox, sp.oz) });
  };

  /* ---------- Xúc xắc ---------- */
  const DR = 0.018, dieBox = new THREE.BoxGeometry(0.05, 0.05, 0.05, 3, 3, 3);   // cạnh bo tròn
  { const p = dieBox.attributes.position, n = dieBox.attributes.normal, u = dieBox.attributes.uv, v = V(0, 0, 0), k = V(0, 0, 0), snap = x => Math.abs(x) < 0.02 ? Math.sign(x) * DR : x, su = x => x < 0.1 ? 0 : x > 0.9 ? 1 : x < 0.5 ? 0.14 : 0.86;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); v.set(snap(v.x), snap(v.y), snap(v.z)); k.set(...['x', 'y', 'z'].map(a => THREE.MathUtils.clamp(v[a], -DR, DR)));
      v.sub(k).normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(0.025 - DR).add(k); p.setXYZ(i, v.x, v.y, v.z); u.setXY(i, su(u.getX(i)), su(u.getY(i)));
    } }
  const dieGeo = fuse([3, 4, 1, 6, 2, 5].map((v, f) => { const q = dieBox.clone(), g = dieBox.groups[f]; q.setIndex([...dieBox.index.array.slice(g.start, g.start + g.count)]); return part(q, '#ffffff', { uv: dieCell(v), r: 0.22 }); }));
  const FACE_ROT = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2] };
  // chén úp sơn mài: lòng trong trước, vành, rồi mặt ngoài lên tới đáy
  const bowlGeo = part(rev([[0, 0.094, '#d8a85a', 0.4], [0.07, 0.088], [0.104, 0.062], [0.124, 0.0], [0.13, 0.0, '#d9a63a', 0.25, 0.5], [0.1295, 0.012], [0.1295, 0.012, '#7e1a10', 0.16, 0], [0.12, 0.05], [0.096, 0.08], [0.056, 0.098], [0.054, 0.109, '#d9a63a', 0.25, 0.5], [0.046, 0.109], [0.044, 0.1, '#5a120a', 0.3, 0], [0, 0.099]], 22));
  const dPlateGeo = plate(0.16), standGeo = part(rev([[0.092, -0.05, '#4a2412', 0.4], [0.094, -0.043], [0.045, -0.024], [0.045, -0.012], [0.13, 0.002], [0.13, 0.0095], [0, 0.0095]], 18));
  const dices = new Map();
  function diceSet(t) {
    let D = dices.get(t);
    if (D) return D;
    const g = new THREE.Group(); g.position.set(TABLES[t].x + TABLES[t].L / 2 - 0.22, Y + 0.05, TABLES[t].z); scene.add(g);
    const plate = new THREE.Mesh(dPlateGeo, SOLID); plate.position.y = 0.01; g.add(plate, new THREE.Mesh(standGeo, SOLID));
    const dice = [0, 1, 2].map(i => { const m = new THREE.Mesh(dieGeo, SOLID); m.position.set(-0.055 + i * 0.055, 0.033, (i % 2) * 0.04 - 0.02); plate.add(m); return m; });
    const bowl = new THREE.Mesh(bowlGeo, SOLID); bowl.position.y = 0.008; plate.add(bowl);
    D = { g, plate, dice, bowl, phase: 'off' }; dices.set(t, D);
    return D;
  }
  const qy = new THREE.Quaternion(), qf = new THREE.Quaternion(), eu = new THREE.Euler(), up = new THREE.Vector3(0, 1, 0);
  P.startDice = (t, d) => { const D = diceSet(t); Object.assign(D, { phase: 'shake', t0: d.t0, until: d.betUntil }); D.g.visible = true; };
  P.endDice = (t, d) => {
    const D = diceSet(t); D.phase = 'reveal'; D.t1 = d.at; D.g.visible = true;
    d.vals.forEach((v, i) => { qf.setFromEuler(eu.set(...FACE_ROT[v])); qy.setFromAxisAngle(up, Math.random() * 6.28); D.dice[i].quaternion.copy(qy).multiply(qf); });
  };

  /* ---------- Khói lẩu & bếp ---------- */
  const cloud = dotCloud(30, { add: false }), steam = Array.from({ length: 30 }, (_, i) => { cloud.color(i, 'rgb(225,225,225)', 0); return { life: Math.random() * 3, e: null, p: new THREE.Vector3() }; });
  scene.add(cloud.mesh);
  P.kitchenSteam = [];

  P.update = (dt, st, t) => {
    P.tables.forEach((T, i) => rebuild(i, st));
    for (const [tid, S] of spins) {
      const u = (st - S.t0) / S.dur;
      if (u > 1 + 6 / S.dur) { scene.remove(S.m); spins.delete(tid); continue; }
      const e = u < 0 ? 0 : u > 1 ? 1 : 1 - Math.pow(1 - u, 3);
      S.m.rotation.y = S.final - (1 - e) * S.turns * Math.PI * 2;
      S.m.position.y = Y + 0.24 + (u > 0 && u < 1 ? Math.sin(u * 40) * 0.003 : 0);
    }
    for (const [, D] of dices) {
      if (D.phase === 'shake') {
        const sh = st < D.until;
        D.plate.position.set(sh ? Math.sin(t * 31) * 0.03 : 0, 0.01 + (sh ? Math.abs(Math.sin(t * 17)) * 0.14 : 0), sh ? Math.cos(t * 27) * 0.02 : 0);
        D.plate.rotation.z = sh ? Math.sin(t * 23) * 0.2 : 0;
        D.bowl.position.set(0, 0.008, 0); D.bowl.rotation.set(0, 0, 0);
        D.dice.forEach(d => d.visible = false);
      } else if (D.phase === 'reveal') {
        const u = Math.min(1, (st - D.t1 - 0.6) / 0.6);
        D.plate.position.set(0, 0.01, 0); D.plate.rotation.z = 0;
        D.dice.forEach(d => d.visible = true);
        D.bowl.position.set(0.16 * Math.max(0, u), 0.008 + 0.18 * Math.max(0, u), 0);
        D.bowl.rotation.z = -1.2 * Math.max(0, u);
        if (st - D.t1 > 9) { D.phase = 'off'; D.g.visible = false; }
      }
    }
    // khói
    const emitters = [...P.kitchenSteam];
    P.tables.forEach((T, i) => T.hot.forEach(h => emitters.push(new THREE.Vector3(TABLES[i].x + h[0], Y + 0.25, TABLES[i].z + h[1]))));
    steam.forEach((s, i) => {
      s.life += dt;
      if (s.life > 3) {
        s.life = 0;
        const e = emitters.length ? emitters[i % emitters.length] : null; s.e = e;
        if (e) s.p.set(e.x + (Math.random() - 0.5) * 0.15, e.y, e.z + (Math.random() - 0.5) * 0.15);
      }
      const L = s.life / 3;
      s.p.y += dt * 0.35; s.p.x += Math.sin(t + i) * dt * 0.05;
      cloud.set(i, s.p.x, s.p.y, s.p.z, s.e ? 0.15 + L * 0.55 : 0); cloud.alpha(i, Math.sin(L * Math.PI) * 0.14);
    });
  };
  return P;
}
