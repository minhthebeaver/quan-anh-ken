import * as THREE from 'three';

/* Vật ở xa dùng bản ít tam giác: gom các đỉnh nằm chung một ô lưới (cell mét) thành một đỉnh.
   Vị trí gom theo ô nên không hở mép; màu, hướng mặt, xương thì tách riêng để cạnh sắc và ranh giới màu còn nguyên. */
export function simplify(geo, cell) {
  if (geo.userData.lo?.[cell]) return geo.userData.lo[cell];
  const A = geo.attributes, P = A.position, n = P.count, idx = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  const spots = new Map(), verts = new Map(), at = new Int32Array(n), sp = new Int32Array(n), sum = [], keep = [], nor = [];
  const q = (a, i, k) => { let s = ''; for (let j = 0; j < a.itemSize; j++) s += Math.round(a.array[i * a.itemSize + j] * k) + ','; return s; };
  for (let i = 0; i < n; i++) {
    const bone = A.skinIndex ? A.skinIndex.getX(i) + ';' : '', c = bone + Math.floor(P.getX(i) / cell) + ',' + Math.floor(P.getY(i) / cell) + ',' + Math.floor(P.getZ(i) / cell);
    let s = spots.get(c); if (s === undefined) { spots.set(c, s = sum.length); sum.push([0, 0, 0, 0]); }
    const t = sum[s]; t[0] += P.getX(i); t[1] += P.getY(i); t[2] += P.getZ(i); t[3]++; sp[i] = s;
    const key = s + '|' + q(A.normal, i, 1) + (A.color ? q(A.color, i, 8) : '') + (A.uv ? q(A.uv, i, 40) : '') + (A.aM ? q(A.aM, i, 5) : '');
    let v = verts.get(key); if (v === undefined) { verts.set(key, v = keep.length); keep.push(i); nor.push([0, 0, 0]); }
    nor[v][0] += A.normal.getX(i); nor[v][1] += A.normal.getY(i); nor[v][2] += A.normal.getZ(i); at[i] = v;
  }
  const I = [], seen = new Set();
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if (sp[a] === sp[b] || sp[b] === sp[c] || sp[a] === sp[c]) continue;
    const k = [at[a], at[b], at[c]].sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); I.push(at[a], at[b], at[c]);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(A)) {
    const k = a.itemSize, arr = new a.array.constructor(keep.length * k);
    keep.forEach((v, i) => { for (let j = 0; j < k; j++) arr[i * k + j] = a.array[v * k + j]; });
    if (name === 'position') keep.forEach((v, i) => { const t = sum[sp[v]]; for (let j = 0; j < 3; j++) arr[i * 3 + j] = t[j] / t[3]; });
    if (name === 'normal') nor.forEach((v, i) => { const l = Math.hypot(...v) || 1; for (let j = 0; j < 3; j++) arr[i * 3 + j] = v[j] / l; });
    out.setAttribute(name, new THREE.BufferAttribute(arr, k, a.normalized));
  }
  out.setIndex(I); (geo.userData.lo ||= {})[cell] = out; return out;
}

/* Danh sách mesh tự đổi chi tiết theo khoảng cách tới ống kính. cell: cỡ ô lưới, hoặc đưa thẳng bản gọn có sẵn */
const list = new Set(), _p = new THREE.Vector3(), _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _s = new THREE.Sphere(), _c = new THREE.Color();
export function addLod(mesh, cell, dist) { const L = { mesh, hi: mesh.geometry, lo: cell.isBufferGeometry ? cell : simplify(mesh.geometry, cell), d: dist, miss: 0 }; list.add(L); mesh.userData.lod = L; return mesh; }
/* Đổi hẳn hình (vd nhắm mắt) mà giữ nguyên mức chi tiết đang dùng */
export function swapLod(mesh, hi, lo) { const L = mesh.userData.lod; if (L.hi === hi) return; const far = mesh.geometry === L.lo; L.hi = hi; L.lo = lo; mesh.geometry = far ? lo : hi; }

/* Nhiều vật giống nhau (ghế, két bia): lọc từng cái ngoài khung hình, cái gần vẽ kỹ, cái xa vẽ gọn */
const groups = [];
export function lodInstances(scene, geo, mat, items, { cell, dist, r }) {
  const make = g => { const m = new THREE.InstancedMesh(g, mat, items.length); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.setColorAt(0, _c.set('#fff')); scene.add(m); return m; };
  const G = { hi: make(geo), lo: make(simplify(geo, cell)), items, d: dist, r }; groups.push(G); return G;
}

let zoom = 1;
export function updateLod(camera, renderer) {
  camera.getWorldPosition(_p); zoom = Math.tan(29 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360);   // góc nhìn hẹp thì coi như lại gần
  for (const L of list) {
    if (!L.mesh.parent) { if (++L.miss > 900) list.delete(L); continue; }
    const e = L.mesh.matrixWorld.elements, d = Math.hypot(e[12] - _p.x, e[13] - _p.y, e[14] - _p.z) / zoom, far = L.mesh.geometry === L.lo;
    L.miss = 0; if (far ? d < L.d - 0.5 : d > L.d + 0.5) L.mesh.geometry = far ? L.hi : L.lo;   // đệm 1 m để khỏi nhấp nháy
  }
  _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const all = renderer.shadowMap.needsUpdate;   // đang dựng bóng đổ thì phải có đủ
  for (const G of groups) {
    let a = 0, b = 0;
    for (const [m, c] of G.items) {
      const e = m.elements; _s.center.set(e[12], e[13] + G.r * 0.5, e[14]); _s.radius = G.r;
      if (!all && !_f.intersectsSphere(_s)) continue;
      const near = !all && _s.center.distanceTo(_p) / zoom < G.d, M = near ? G.hi : G.lo, i = near ? a++ : b++;
      M.setMatrixAt(i, m); M.setColorAt(i, c);
    }
    G.hi.count = a; G.lo.count = b;
    for (const M of [G.hi, G.lo]) { M.visible = M.count > 0; M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true; }
  }
}
