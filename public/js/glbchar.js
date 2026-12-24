import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { litByPool } from './mood.js';
import { damp } from './util.js';
import { STOOL_H } from './shared.js';
import { BLOB_M, basePose, makeChar, makeGlass, setPose } from './human.js';

/* Nhân vật từ model GLB (tạo bằng tools/rig-glb.mjs), dùng thay makeChar(): cùng tuỳ chọn, cùng giá trị trả về, cùng setPose().
   Hình, ảnh da và shader dùng chung cho mọi người; mỗi người chỉ có bộ xương và vài thông số màu riêng → 1 draw call / người. */
const FILES = { nam: 'models/khach-nam.glb', nu: 'models/khach-nu.glb', phucvu: 'models/phuc-vu.glb' };
const BONES = ['head', 'spine', 'shH_L', 'shH_R', 'up_L', 'up_R', 'elH_L', 'elH_R', 'pelvis', 'hipH_L', 'hipH_R', 'th_L', 'th_R', 'el_L', 'el_R', 'knH_L', 'knH_R', 'sh_L', 'sh_R', 'ft_L', 'ft_R', 'fg_L', 'fg_R'];
const SHIRT_LAST = 14;   // xương 1..14 phủ vùng có thể là áo
const B = Object.fromEntries(BONES.map((n, i) => [n, i])), SIDE = ['L', 'R'];
const HALF = SIDE.flatMap(s => [[`shH_${s}`, `up_${s}`, 'spine'], [`elH_${s}`, `el_${s}`, `up_${s}`], [`hipH_${s}`, `th_${s}`, 'pelvis'], [`knH_${s}`, `sh_${s}`, `th_${s}`]]);
const REST = basePose(), SIT_PY = 0.54, GRIP_R = 0.034;   // GRIP_R: bán kính ly
const clamp01 = x => Math.max(0, Math.min(1, x));
const models = {};

/* Nạp model, không bao giờ ném lỗi. Model thiếu/hỏng thì bỏ qua để makePerson() quay về makeChar().
   light: bỏ normal map và roughness map cho điện thoại / máy yếu. */
export async function loadCharModels({ files = FILES, timeout = 10000, light = false } = {}) {
  const loader = new GLTFLoader();
  await Promise.all(Object.entries(files).map(async ([key, url]) => {
    let timer;
    try {
      const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('quá thời gian chờ')), timeout); });
      models[key] = prepare(await Promise.race([loader.loadAsync(url), late]), light);
    } catch (e) { console.warn(`Không dùng được model ${url}, dùng nhân vật dựng sẵn.`, e.message || e); } finally { clearTimeout(timer); }
  }));
  return models;
}

/* ---------- Xương ---------- */
function makeRig(M) {
  const b = BONES.map(() => new THREE.Group());
  M.rest.forEach((r, i) => { b[i].position.copy(r.pos); if (r.parent >= 0) b[r.parent].add(b[i]); });
  const att = new THREE.Group(); att.position.copy(M.hat.pos); att.scale.setScalar(M.hat.scale); b[B.head].add(att);   // khung đầu theo toạ độ của human.js để gắn mũ
  const hands = SIDE.map(s => { const h = new THREE.Group(); h.position.copy(M.grip[s].pos); b[B[`el_${s}`]].add(h); return h; });
  return { b, att, hands, curl: [0.2, 0.2] };
}
const _q = new THREE.Quaternion(), _g = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();
/* Thấp nhất của bàn chân so với khớp háng khi đùi xoay a, gối b, bàn chân c */
function footDrop(M, i, a, b, c) {
  const f = M.leg[i], u = a + b, w = u + c, y = -f.thigh * Math.cos(a) - f.shin * Math.cos(u), cs = Math.cos(w), sn = Math.sin(w);
  return Math.min(y - f.ankle * cs - f.toe * sn, y - f.ankle * cs - f.heel * sn);
}
function applyPose(M, R, P, glass) {
  const { b } = R, sit = clamp01((REST.py - P.py) / (REST.py - SIT_PY)), drink = clamp01(-P.gl / 1.1), D = M.drink, flat = 0.5 + 0.5 * sit;
  let drop = 0;
  SIDE.forEach((s, i) => {
    const th = b[B[`th_${s}`]], sh = b[B[`sh_${s}`]], ft = b[B[`ft_${s}`]], k = i ? 'R' : 'L', a = P['th' + k] + sit * M.sit.th, n = P['shn' + k] + sit * M.sit.shn;
    th.rotation.set(a, 0, i ? -P.legSpread : P.legSpread); sh.rotation.x = n; ft.rotation.x = -(a + n) * flat;
    drop = Math.min(drop, footDrop(M, i, a, n, ft.rotation.x));
    // tay buông thì dang ra vừa đủ để không lún vào hông
    const up = b[B[`up_${s}`]], hang = 1 - THREE.MathUtils.smoothstep(Math.abs(P['sh' + k + 'x']), 0.6, 1.2), z = i ? -P.shRz : P.shLz, zz = z + Math.max(0, M.armOut[i] - z) * hang * (1 - sit), d = i ? drink : 0;
    up.rotation.set(P['sh' + k + 'x'] + d * D[0], P['sh' + k + 'y'], (i ? -zz : zz) + d * D[1]);
    b[B[`el_${s}`]].rotation.x = P['el' + k] + d * D[2];
    b[B[`fg_${s}`]].rotation.z = M.grip[s].curl ? (i ? 1 : -1) * R.curl[i] : 0;
  });
  // đứng / đi: chân thấp nhất luôn chạm đất; ngồi: mông đặt lên ghế
  b[B.pelvis].position.y = M.hipToPelvis + (1 - sit) * -drop + sit * M.sit.hip;
  b[B.spine].rotation.set(P.sp, P.spy, P.spz);
  b[B.head].rotation.set(P.hx, P.hy, P.hz);
  for (const [h, c, C] of M.half) b[h].quaternion.identity().slerp(_q.copy(b[c].quaternion).multiply(C), 0.5);
  if (glass) {   // ly luôn thẳng đứng trong lòng bàn tay phải, nghiêng theo P.gl khi uống
    _g.copy(b[B.spine].quaternion).multiply(b[B.up_R].quaternion).multiply(b[B.el_R].quaternion).invert();
    glass.quaternion.copy(_g).multiply(_q.setFromEuler(_e.set(P.gl, 0, 0)));
    glass.position.set(0, -0.045, 0).applyQuaternion(glass.quaternion);
  }
}

/* ---------- Chuẩn bị model: đọc xương, đo màu áo/da/quần, cân tư thế ngồi và uống theo tỉ lệ người ---------- */
function prepare(gltf, light) {
  const X = gltf.userData, meshes = []; gltf.scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  if (X.rig !== 1 || !meshes.length) throw new Error('file chưa qua tools/rig-glb.mjs');
  const sk = meshes[0].skeleton; if (sk.bones.length !== BONES.length || sk.bones.some((n, i) => n.name !== BONES[i])) throw new Error('bộ xương không khớp phiên bản game, hãy chạy lại tools/rig-glb.mjs');
  const pos = i => sk.bones[i].position, bind = sk.boneInverses.map(m => new THREE.Quaternion().setFromRotationMatrix(m.clone().invert()));
  const M = {
    parts: meshes.map(m => ({ geo: m.geometry, map: m.material.map, color: m.material.color, ...(!light && { normalMap: m.material.normalMap, normalScale: m.material.normalScale, roughnessMap: m.material.roughnessMap }) })), inverses: sk.boneInverses, chin: X.chin,
    rest: sk.bones.map((n, i) => ({ pos: pos(i).clone(), parent: sk.bones.indexOf(n.parent) })), armOut: X.armOut,
    half: HALF.map(([h, c, p]) => [B[h], B[c], bind[B[c]].clone().invert().multiply(bind[B[p]])]),
    hat: { scale: X.hat.scale, pos: new THREE.Vector3(0, X.hat.top - 0.235 * X.hat.scale, X.hat.z + 0.008 * X.hat.scale) }, mouth: new THREE.Vector3(...X.mouth), drink: [0, 0, 0], sit: { th: 0, shn: 0, hip: 0 }
  };
  M.grip = Object.fromEntries(SIDE.map((s, i) => { const g = X.grip[s]; return [s, { curl: g.curl, pos: new THREE.Vector3(g.p[0] + (i ? 1 : -1) * (g.thick + GRIP_R), g.p[1], g.p[2] - 0.005) }]; }));
  M.hipToPelvis = -pos(B.th_L).y;
  M.leg = SIDE.map(s => { const f = pos(B[`ft_${s}`]), hip = pos(B.pelvis).y + pos(B[`th_${s}`]).y, thigh = -pos(B[`sh_${s}`]).y, shin = -f.y, z = pos(B[`th_${s}`]).z + pos(B[`sh_${s}`]).z + f.z; return { thigh, shin, ankle: hip - thigh - shin, toe: X.sole[1] - z, heel: X.sole[0] - z }; });

  /* Ngồi: mông vừa chạm mặt ghế, cẳng chân gần thẳng đứng, bàn chân chạm đất dù chân dài hay ngắn */
  const seat = { T: basePose(), P: basePose(), seed: 0, gender: 'nam' }; setPose(seat, { mode: 'sit', t: 0 }); const L = M.leg[0], tilt = seat.T.thL + seat.T.shnL;
  M.sit.hip = STOOL_H + X.seat * 0.8;
  const th = -Math.acos(Math.max(-0.35, Math.min(0.4, (M.sit.hip - L.shin * Math.cos(tilt) - L.ankle) / L.thigh)));
  M.sit.th = th - seat.T.thL; M.sit.shn = tilt - th - seat.T.shnL;
  M.sit.hip = L.thigh * Math.cos(th) + L.shin * Math.cos(tilt) + L.ankle;

  /* Uống: chỉnh vai và khuỷu để miệng ly chạm đúng môi, dù đầu to hay tay ngắn */
  setPose(seat, { mode: 'sit', act: 'drink', k: 0.5, t: 0 });
  const R = makeRig(M), glass = new THREE.Object3D(), rim = new THREE.Object3D(), lip = new THREE.Object3D(); R.hands[1].add(glass); glass.add(rim); rim.position.set(0, 0.095, -0.036); lip.position.copy(M.mouth); R.b[B.head].add(lip);
  const err = () => { applyPose(M, R, seat.T, glass); R.b[B.pelvis].updateMatrixWorld(true); return rim.getWorldPosition(new THREE.Vector3()).sub(lip.getWorldPosition(_v)); };
  for (let it = 0; it < 40; it++) {
    const e = err(); if (e.length() < 0.002) break;
    const J = [0, 1, 2].map(i => { M.drink[i] += 0.01; const d = err().sub(e).divideScalar(0.01); M.drink[i] -= 0.01; return d; });
    const A = new THREE.Matrix3(), v = [0, 1, 2].map(i => -J[i].dot(e)), g = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) g.push(J[r].dot(J[c]) + (r === c ? 0.002 : 0));
    const s = new THREE.Vector3(...v).applyMatrix3(A.set(...g).invert()); [s.x, s.y, s.z].forEach((d, i) => { M.drink[i] = THREE.MathUtils.clamp(M.drink[i] + THREE.MathUtils.clamp(d, -0.25, 0.25), -0.9, 0.9); });
  }
  M.drinkErr = err().length();
  for (const p of M.parts) p.tint = p.map ? sampleColors(p) : null;
  return M;
}

/* Lấy màu tiêu biểu của áo, da, quần ngay trên texture để biết điểm ảnh nào là áo mà đổi màu */
function sampleColors({ geo, map }) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(map.image, 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data, { position: P, uv, skinIndex: J, skinWeight: W } = geo.attributes, got = { ao: [], da: [], quan: [] }; let top = 0, face = -Infinity;
  for (let v = 0; v < P.count; v++) if (J.getX(v) === B.head) { top = Math.max(top, P.getY(v)); face = Math.max(face, P.getZ(v)); }
  for (let v = 0; v < P.count; v++) {
    if (W.getX(v) < 0.9) continue; const j = J.getX(v), y = P.getY(v), z = P.getZ(v);
    const k = j === B.spine ? 'ao' : j === B.th_L || j === B.th_R ? 'quan' : j === B.fg_L || j === B.fg_R || (j === B.head && z > face - 0.05 && y < top - 0.17) ? 'da' : null; if (!k) continue;
    const x = Math.floor(THREE.MathUtils.euclideanModulo(uv.getX(v), 1) * (N - 1)), r = Math.floor(THREE.MathUtils.euclideanModulo(uv.getY(v), 1) * (N - 1)), i = (r * N + x) * 4; got[k].push([px[i], px[i + 1], px[i + 2]]);
  }
  if (got.ao.length < 20) return null;
  const mid = a => new THREE.Color().setRGB(...[0, 1, 2].map(k => (a.length ? a.map(p => p[k]).sort((x, y) => x - y)[a.length >> 1] : 0) / 255), THREE.SRGBColorSpace);
  return { ao: mid(got.ao), da: mid(got.da), quan: mid(got.quan) };
}

/* ---------- Vật liệu ---------- */
const root3 = c => new THREE.Vector3(Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b));
function makeMat(part, shirt, chin) {
  const m = new THREE.MeshStandardMaterial({ map: part.map, color: part.color, roughness: part.roughnessMap ? 1 : 0.78, metalness: 0, ...(part.normalMap && { normalMap: part.normalMap, normalScale: part.normalScale }), ...(part.roughnessMap && { roughnessMap: part.roughnessMap }) }), t = part.tint, on = t && shirt ? 1 : 0, c = new THREE.Color(shirt || '#ffffff');
  const u = m.userData.u = {
    uDrunk: { value: new THREE.Color(1, 1, 1) }, uShirt: { value: new THREE.Vector4(c.r, c.g, c.b, on) }, uAo: { value: new THREE.Vector4(...(t ? root3(t.ao) : [1, 1, 1]), t ? Math.max(0.03, t.ao.r * 0.2126 + t.ao.g * 0.7152 + t.ao.b * 0.0722) : 1) },
    uDa: { value: t ? root3(t.da) : new THREE.Vector3() }, uQuan: { value: t ? root3(t.quan) : new THREE.Vector3() }, uChin: { value: chin }
  };
  m.onBeforeCompile = s => {
    litByPool(s); Object.assign(s.uniforms, u);
    s.vertexShader = 'varying vec2 vPart; uniform float uChin;\n' + s.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
      vPart.x = dot( step( skinIndex, vec4( 0.5 ) ), skinWeight );   // phần đầu; cổ áo nằm dưới cằm vẫn tính là áo
      vPart.y = dot( step( vec4( 0.5 ), skinIndex ) * step( skinIndex, vec4( ${SHIRT_LAST}.5 ) ), skinWeight ) + vPart.x * step( position.y, uChin );`);
    s.fragmentShader = `varying vec2 vPart; uniform vec3 uDrunk; uniform vec4 uShirt; uniform vec4 uAo; uniform vec3 uDa; uniform vec3 uQuan;
      float farFrom( vec3 q, vec3 r ) { vec3 d = q - r; float l = dot( d, vec3( 0.3333 ) ); return length( d - l ) * 2.2 + abs( l ) * 0.6; }
    ` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 q = sqrt( max( diffuseColor.rgb, 0.0 ) );
        float isAo = uShirt.a * smoothstep( 0.35, 0.65, vPart.y ) * smoothstep( -0.03, 0.05, min( farFrom( q, uDa ), farFrom( q, uQuan ) ) - farFrom( q, uAo.rgb ) );
        float lum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / uAo.a;
        diffuseColor.rgb = mix( diffuseColor.rgb, uShirt.rgb * clamp( lum, 0.15, 1.5 ), isAo ) * mix( vec3( 1.0 ), uDrunk, vPart.x );
      }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float rimK = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 3.0 );
      totalEmissiveRadiance += rimK * vec3( 0.20, 0.27, 0.46 ) * ( 0.3 + diffuseColor.rgb );`);
  };
  m.customProgramCacheKey = () => 'glbchar';
  return m;
}

/* Nón lá / mũ lưỡi trai là dấu hiệu nhận ra người bán hàng nên vẫn giữ */
let hats = null;
function makeHat(kind) {
  hats ??= { nonla: [new THREE.ConeGeometry(0.31, 0.17, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#e3cf8f', roughness: 0.8, side: THREE.DoubleSide })], mu: [new THREE.SphereGeometry(0.119, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: '#1d3e8a', roughness: 0.8, side: THREE.DoubleSide })], vanh: new THREE.CylinderGeometry(0.085, 0.085, 0.01, 16).translate(0, 0.004, 0.09) };
  const g = new THREE.Group(), m = new THREE.Mesh(...hats[kind]); g.add(m);
  if (kind === 'mu') { g.add(new THREE.Mesh(hats.vanh, hats.mu[1])); g.position.set(0, 0.135, -0.004); g.rotation.x = -0.12; m.scale.set(1, 0.95, 1.06); } else g.position.y = 0.255;
  return g;
}

const BLOB_G = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2);

/* Cùng tuỳ chọn với makeChar(). Trả về null nếu chưa có model phù hợp. */
export function makeGlbChar(o = {}) {
  const g = o.gender === 'nu' ? 'nu' : 'nam', M = models[o.model || (o.apron && g === 'nam' && models.phucvu ? 'phucvu' : g)]; if (!M) return null;
  const seed = o.seed ?? Math.floor(Math.random() * 1e6), root = new THREE.Group(), R = makeRig(M), { b } = R; root.add(b[B.pelvis]);
  const skeleton = new THREE.Skeleton(b, M.inverses), mats = M.parts.map(p => makeMat(p, o.shirt, M.chin));
  M.parts.forEach((p, i) => {
    const m = new THREE.SkinnedMesh(p.geo, mats[i]); m.bind(skeleton, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35); root.add(m);   // đủ rộng cho mọi tư thế, khỏi tính lại mỗi khung hình
  });
  if (o.hair === 'nonla' || o.hair === 'mu') R.att.add(makeHat(o.hair));
  const blob = new THREE.Mesh(BLOB_G, BLOB_M); blob.position.y = 0.035; blob.renderOrder = 1; root.add(blob);
  const P = basePose(), T = basePose();
  const ch = {
    root, blob, pelvis: b[B.pelvis], spine: b[B.spine], head: R.att, headMat: mats[0], legs: SIDE.map(s => ({ th: b[B[`th_${s}`]], sh: b[B[`sh_${s}`]] })),
    arms: SIDE.map((s, i) => ({ shp: b[B[`up_${s}`]], el: b[B[`el_${s}`]], hand: R.hands[i] })), handL: R.hands[0], handR: R.hands[1], P, T, seed, gender: g, glass: null, drunk: -1, glb: true,
    dispose() { mats.forEach(m => m.dispose()); skeleton.dispose(); },
    setGlass(kind) { if (ch.glass) ch.handR.remove(ch.glass); ch.glass = kind ? makeGlass(kind) : null; if (ch.glass) ch.handR.add(ch.glass); },
    setDrunk(d) { if (Math.abs(d - ch.drunk) < 0.01) return; ch.drunk = d; mats.forEach(m => m.userData.u.uDrunk.value.setRGB(1, 1 - d * 0.24, 1 - d * 0.3)); },
    update(dt, k = 12) {
      for (const n in P) P[n] = damp(P[n], T[n], k, dt);
      R.curl[1] = damp(R.curl[1], ch.glass ? 1.15 : 0.2, k, dt);
      applyPose(M, R, P, ch.glass);
    }
  };
  ch.setDrunk(0); applyPose(M, R, P, null);
  return ch;
}

/* Thay thẳng cho makeChar(): có model thì dùng model, không thì dựng khối như cũ */
export const makePerson = o => makeGlbChar(o) || makeChar(o);
