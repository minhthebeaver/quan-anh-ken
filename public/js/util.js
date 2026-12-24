import { font, fontLoaded } from './fonts.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { litByPool } from './mood.js';

export const hash = (a, b = 0) => {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be59b, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export function rng(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const lerpAngle = (a, b, t) => { const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; };
export const fmt = n => n.toLocaleString('vi-VN') + 'đ';

export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function softDot(color, size = 64) {
  return canvasTex(size, size, (g) => {
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
  });
}

const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
export function textSprite(text, o = {}) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false })); s.renderOrder = 10;
  paintText(s, text, o);
  if (!font.ok) fontLoaded.then(() => { if (font.ok && s.material.map) { s.material.map.dispose(); paintText(s, text, o); } });
  return s;
}
function paintText(s, text, o) {
  const K = 2, fs = (o.size || 34) * K, pad = 26 * K;
  const c = document.createElement('canvas'); const g = c.getContext('2d');
  const face = `${o.weight || 600} ${fs}px ${FONT}`;
  g.font = face;
  const w = Math.min(2000, Math.ceil(g.measureText(text).width) + pad * 2), h = fs + 36 * K;
  c.width = w; c.height = h; g.font = face;
  g.fillStyle = o.bg || 'rgba(20,10,8,.72)';
  g.beginPath(); if (g.roundRect) g.roundRect(4, 4, w - 8, h - 8, h / 2); else g.rect(4, 4, w - 8, h - 8); g.fill();
  if (o.border) { g.strokeStyle = o.border; g.lineWidth = 3 * K; g.stroke(); }
  g.fillStyle = o.color || '#ffe3a8'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2 * K, w - pad);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  s.material.map = t; const sc = (o.scale || 0.38) / h; s.scale.set(w * sc, h * sc, 1);
}
export function emojiSprite(emo, scale = 0.45) {
  const t = canvasTex(128, 128, g => { g.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emo, 64, 72); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.setScalar(scale); s.renderOrder = 11; return s;
}

/* Giải phóng bộ nhớ GPU của một sprite chữ/emoji khi không dùng nữa */
export function freeSprite(s) { if (!s) return; s.parent?.remove(s); s.material.map?.dispose(); s.material.dispose(); }

/* Normal map tính từ ảnh độ cao (xám) – lặp liền mạch ở mép */
export function normalTex(canvas, strength = 2) {
  const w = canvas.width, h = canvas.height, src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), out = g.createImageData(w, h), d = out.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = (H(x - 1, y) - H(x + 1, y)) * strength, ny = (H(x, y + 1) - H(x, y - 1)) * strength, l = 1 / Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    d[i] = (nx * l * 0.5 + 0.5) * 255; d[i + 1] = (ny * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

/* Vật liệu dùng chung: cùng màu + cùng thông số → cùng một vật liệu (gộp mesh được) */
const matCache = new Map();
export function sharedMat(Type, color, o = {}) {
  const c = new THREE.Color(color);
  if (Object.values(o).some(v => v && typeof v === 'object')) return new Type({ color: c, ...o });
  const key = Type.name + c.getHexString() + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new Type({ color: c, ...o }));
  return matCache.get(key);
}

/* Các đỉnh giống hệt nhau dùng chung một chỗ → GPU tính ít đỉnh hơn 2–4 lần, hình không đổi */
export function weld(geo) {
  if (geo.index) return geo;
  const names = Object.keys(geo.attributes), at = names.map(k => geo.attributes[k]), n = at[0].count, W = at.reduce((s, a) => s + a.itemSize, 0);
  const bits = new Uint32Array(n * W), f = new Float32Array(bits.buffer); let o = 0;
  for (const a of at) { const k = a.itemSize, src = a.array; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) f[i * W + o + j] = src[i * k + j] + 0; o += k; }
  let size = 1; while (size < n * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1), idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n), keep = []; const mask = size - 1;
  for (let i = 0; i < n; i++) {
    const p = i * W; let h = 2166136261; for (let j = 0; j < W; j++) h = Math.imul(h ^ bits[p + j], 16777619) ^ (h >>> 13);
    h &= mask;
    for (;;) {
      const e = table[h]; if (e < 0) { table[h] = keep.length; idx[i] = keep.length; keep.push(i); break; }
      const q = keep[e] * W; let same = true; for (let j = 0; j < W; j++) if (bits[p + j] !== bits[q + j]) { same = false; break; }
      if (same) { idx[i] = e; break; }
      h = (h + 1) & mask;
    }
  }
  const out = new THREE.BufferGeometry(); out.userData = geo.userData;
  names.forEach((name, m) => { const a = at[m], k = a.itemSize, arr = new a.array.constructor(keep.length * k); keep.forEach((v, i) => { for (let j = 0; j < k; j++) arr[i * k + j] = a.array[v * k + j]; }); out.setAttribute(name, new THREE.BufferAttribute(arr, k, a.normalized)); });
  out.setIndex(new THREE.BufferAttribute(idx, 1)); return out;
}

/* Gộp toàn bộ mesh tĩnh trong một group theo vật liệu → giảm draw call.
   Vật liệu trơn (không texture) được nướng màu vào đỉnh nên gộp chung được dù khác màu. */
const isPlain = m => m.isMeshStandardMaterial && !m.map && !m.normalMap && !m.emissiveMap && !m.roughnessMap && !m.transparent && m.emissive.getHex() === 0 && m.side === THREE.FrontSide;
/* Độ nhám và độ kim loại cũng ghi vào đỉnh → cả cảnh trơn chỉ dùng đúng một vật liệu */
const PLAIN = new THREE.MeshStandardMaterial({ vertexColors: true });
PLAIN.onBeforeCompile = s => {
  litByPool(s);
  s.vertexShader = 'attribute vec2 aM; varying vec2 vRM;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRM = aM;');
  s.fragmentShader = 'varying vec2 vRM;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
};
PLAIN.customProgramCacheKey = () => 'plain';
/* Cắt cảnh theo ô 14 m để phần ngoài khung hình khỏi phải vẽ. Khối quá dài (vỉa hè, tường) để riêng một nhóm. */
const CELL = 14, _bs = new THREE.Vector3();
const cellOf = g => { g.computeBoundingSphere(); const s = g.boundingSphere; _bs.copy(s.center); return s.radius > CELL ? 'dai' : Math.floor(_bs.x / CELL) + ',' + Math.floor((_bs.z + 5) / CELL); };
export function mergeStatic(root, scene) {
  root.updateMatrixWorld(true);
  const byMat = new Map(), remove = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic || Array.isArray(o.material)) return;
    const plain = isPlain(o.material), mat = plain ? PLAIN : o.material;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (plain) {
      const n = g.attributes.position.count, src = o.material.vertexColors && g.attributes.color, col = new Float32Array(n * 3), C = o.material.color;
      for (let i = 0; i < n; i++) { col[i * 3] = C.r * (src ? src.getX(i) : 1); col[i * 3 + 1] = C.g * (src ? src.getY(i) : 1); col[i * 3 + 2] = C.b * (src ? src.getZ(i) : 1); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const rm = new Float32Array(n * 2); for (let i = 0; i < n; i++) { rm[i * 2] = Math.max(0.1, o.material.roughness); rm[i * 2 + 1] = o.material.metalness; }
      g.setAttribute('aM', new THREE.BufferAttribute(rm, 2));
      if (o.material.flatShading) g.computeVertexNormals();
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', plain && 'aM'].includes(k)) g.deleteAttribute(k);
    if (plain) g.deleteAttribute('uv');   // không có ảnh thì khỏi cần toạ độ ảnh
    else if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(o.matrixWorld);
    const key = mat.uuid + (plain ? cellOf(g) : '');
    if (!byMat.has(key)) byMat.set(key, { mat, geos: [], plain });
    byMat.get(key).geos.push(g);
    remove.push(o);
  });
  remove.forEach(o => o.parent.remove(o));
  let n = 0;
  for (const { mat, geos, plain } of byMat.values()) {
    const needColor = geos.some(g => g.attributes.color);
    if (needColor) geos.forEach(g => { if (!g.attributes.color) { const a = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); } });
    else geos.forEach(g => g.deleteAttribute('color'));
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const m = new THREE.Mesh(weld(merged), mat); m.matrixAutoUpdate = false;
    m.castShadow = !!plain; m.receiveShadow = !!mat.isMeshStandardMaterial;
    scene.add(m); n++;
  }
  return n;
}

/* Gộp nhiều khối thành 1 geometry có màu đỉnh (dùng cho nhân vật, xe máy...) */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
export function bakeParts(parts) {
  const geos = parts.map(([geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    const n = g.attributes.position.count, col = new Float32Array(n * 3); _c.set(color);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
  return mergeGeometries(geos, false);
}

/* Vẽ chữ luôn nằm gọn trong khung (tự thu nhỏ cỡ chữ) */
export const FONT_FAMILY = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
export function fitText(g, text, x, y, maxW, maxSize, weight = 800, minSize = 8) {
  let size = maxSize;
  g.font = `${weight} ${size}px ${FONT_FAMILY}`;
  const w = g.measureText(text).width;
  if (w > maxW) size = Math.max(minSize, Math.floor(size * maxW / w));
  g.font = `${weight} ${size}px ${FONT_FAMILY}`;
  while (g.measureText(text).width > maxW && size > minSize) { size--; g.font = `${weight} ${size}px ${FONT_FAMILY}`; }
  g.fillText(text, x, y);
  return size;
}
/* Texture vẽ lại khi font web tải xong để chữ đẹp & vẫn vừa khung */
export function liveTex(w, h, draw) {
  const t = canvasTex(w, h, draw);
  const c = t.image;
  if (!font.ok) fontLoaded.then(() => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; });
  return t;
}
