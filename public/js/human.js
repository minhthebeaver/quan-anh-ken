import * as THREE from 'three';
import { litByPool } from './mood.js';
import { bakeParts, damp, hash, softDot } from './util.js';
import { BIND, assemble, hasPart } from './body.js';
import { handheld } from './fx.js';
import { addLod, swapLod } from './lod.js';

/* Nhân vật chibi nam / nữ: 1 SkinnedMesh thân + 1 mesh đầu → 2 draw call / người. Hình nặn sẵn bằng tools/nan-nguoi.mjs */
/* Viền sáng quanh người + chút sáng nền theo màu da áo, giúp nhân vật tươi và nổi khỏi nền tối */
export const withRim = m => {
  m.onBeforeCompile = s => {
    litByPool(s);
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float rimK = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 3.0 );
      totalEmissiveRadiance += rimK * vec3( 0.20, 0.27, 0.46 ) * ( 0.3 + diffuseColor.rgb ) + diffuseColor.rgb * vec3( 0.13, 0.115, 0.11 );`);
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
};
const BODY = withRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }));
/* Bóng mềm dưới chân cho người di chuyển (người ngồi yên dùng bóng dựng sẵn) */
const BLOB_G = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2);
export const BLOB_M = new THREE.MeshBasicMaterial({ map: softDot('rgba(0,0,0,.62)', 64), transparent: true, depthWrite: false });
const G = { cap: new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.5), cyl: new THREE.CylinderGeometry(1, 1, 1, 18), cone: new THREE.ConeGeometry(1, 1, 20, 1), sph: new THREE.SphereGeometry(1, 9, 7) };
export const SKINS = ['#f2c4a2', '#e8b490', '#f7d2b6', '#dba582', '#f9dcc6'];
export const HAIRS = ['#2a1b15', '#1f1719', '#3d2418', '#2a1b15', '#5a3420'];
export const PANTS = ['#2b2f3a', '#3b4a63', '#5a4a3a', '#1f2a24', '#6b6f78', '#20232b', '#4a5d7a'];
const SANDALS = ['#2a62c9', '#d23a2a', '#1d1d1d', '#e0e0e0', '#8a5a3a'];

const HEAD = 2.3, INV = {}, cache = new Map(), cached = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
export const HATS = {
  mu: [[G.cap, '#2a55b8', 0, 0.15, -0.008, -0.1, 0, 0, 0.129, 0.108, 0.129], [G.cyl, '#2a55b8', 0, 0.163, 0.105, 0.14, 0, 0, 0.088, 0.009, 0.075], [G.sph, '#ffffff', 0, 0.205, 0.1, -0.6, 0, 0, 0.026, 0.02, 0.008]],
  nonla: [[G.cone, '#ecd99a', 0, 0.222, -0.004, 0, 0, 0, 0.215, 0.13, 0.215]]
};
export const bake = (key, parts) => { if (!cache.has(key)) cache.set(key, bakeParts(parts)); return cache.get(key); };

export function makeChar(o = {}) {
  const seed = o.seed ?? Math.floor(Math.random() * 1e6);
  const g = o.model === 'ken' ? 'ken' : o.gender === 'nu' ? 'nu' : 'nam', F = g === 'nu', KEN = g === 'ken';
  const skin = KEN ? '#f6cfb0' : o.skin || SKINS[Math.floor(hash(seed, 1) * SKINS.length)];
  const shirt = o.shirt || '#e8432f';
  const pants = o.pants || PANTS[Math.floor(hash(seed, 2) * PANTS.length)];
  const sandal = o.sandal || SANDALS[Math.floor(hash(seed, 3) * SANDALS.length)];
  const shorts = o.shorts ?? (F ? hash(seed, 4) < 0.35 : hash(seed, 4) < 0.6);
  const hair = o.hair || (F ? 'dai' : 'ngan');
  const belly = F ? 0 : (o.belly ?? (hash(seed, 5) < 0.3 ? 1 : 0));
  const apron = o.apron || null;
  const hairCol = KEN ? '#17110f' : o.hairColor || (hair === 'hoi' && hash(seed, 6) < 0.6 ? '#5d5753' : HAIRS[Math.floor(hash(seed, 6) * HAIRS.length)]);
  // nét mặt mỗi người một kiểu
  const mouth = o.mouth || (hash(seed, 7) < 0.55 ? 'cuoi' : hash(seed, 7) < (F ? 0.8 : 0.9) ? 'mim' : 'meo'), specs = o.specs ?? hash(seed, 8) < 0.16, ria = !F && (o.ria ?? (hair === 'hoi' || (belly && hash(seed, 9) < 0.4)));
  const c = new THREE.Color(shirt), hsl = c.getHSL({}, THREE.SRGBColorSpace);
  const accent = c.setHSL(hsl.h, hsl.s * 0.9, hsl.l + (hsl.l > 0.45 ? -0.17 : 0.15), THREE.SRGBColorSpace).getStyle();   // viền áo cùng tông, đậm hơn hoặc nhạt hơn một bậc
  const SW = KEN ? 0.172 : F ? 0.12 : 0.135;   // nửa bề rộng vai
  const HX = F ? 0.07 : 0.074;   // khớp háng cách giữa người
  const key = [g, skin, shirt, pants, sandal, shorts, hair, belly, apron, hairCol].join('|');

  /* Khớp. Tên và vị trí phải khớp với tools/nan-nguoi.mjs */
  const root = new THREE.Group(), bone = (parent, x, y, z) => { const b = new THREE.Group(); b.position.set(x, y, z); parent.add(b); return b; };
  const pelvis = bone(root, 0, 0.56, 0), spine = bone(pelvis, 0, 0.02, 0);
  const legs = [1, -1].map(s => { const th = bone(pelvis, s * HX, -0.04, 0); return { th, sh: bone(th, 0, -0.22, 0) }; });
  const arms = [1, -1].map(s => { const shp = bone(spine, s * SW, 0.325, 0), el = bone(shp, 0, -0.165, 0); return { shp, el, hand: bone(el, s * -0.034, -0.208, 0.004) }; });
  // xương nửa góc: xoay một nửa so với khớp thật, giữ cho khuỷu, gối, vai, háng không bị bẹp
  const half = [legs.map(l => [l.th, pelvis]), legs.map(l => [l.sh, l.th]), arms.map(a => [a.shp, spine]), arms.map(a => [a.el, a.shp])].flat().map(([j, p]) => { const h = bone(p, 0, 0, 0); h.position.copy(j.position); return { h, j, q0: new THREE.Quaternion() }; });
  const bones = [pelvis, legs[0].th, legs[1].th, legs[0].sh, legs[1].sh, spine, arms[0].shp, arms[1].shp, arms[0].el, arms[1].el, ...half.map(x => x.h)];
  [1, -1].forEach((s, i) => { legs[i].th.rotation.z = s * BIND.leg; arms[i].shp.rotation.z = s * BIND.arm; });   // tư thế lúc nặn
  for (const x of half) x.h.quaternion.copy(x.q0.copy(x.j.quaternion));
  if (!INV[g]) { root.updateMatrixWorld(true); INV[g] = bones.map(b => b.matrixWorld.clone().invert()); }

  /* Thân */
  const C = { da: skin, ao: shirt, vien: accent, quan: pants, dep: sandal, trang: '#f1ece2', tapde: apron, do: '#c4161c' }, big = belly ? '_bung' : '';
  const [bodyHi, bodyLo] = cached('body' + key, () => assemble(KEN ? [['ao', shirt], ['nut', '#e9eef5'], ['cuc', '#aeb8c6'], ['nepao', '#c3ccda'], ['co', '#eef2f8'], ['tay', skin], ['cobe', skin], ['quandai', pants], ['that', '#3a2417'], ['khoa', '#e2bd5a'], ['giay', '#1c1411']].map(([n, c]) => ['ken_' + n, c]) : [['ao' + big, 'ao'], ['nut' + big, 'vien'], ['cuc' + big, 'trang'], ['co', 'vien'], ['tay', 'da'], ['cobe', 'da'], [shorts ? 'quandui' : 'quandai', 'quan'], ['banchan', 'da'], ['dep', 'dep'],
    ...(shorts ? [['chan', 'da']] : []), ...(apron ? [['tapde', 'tapde'], ['tuitapde', 'do']] : belly ? [] : [['tui', 'vien']])].map(([n, c]) => [g + '_' + n, C[c]])));
  const body = new THREE.SkinnedMesh(bodyHi, BODY), skeleton = new THREE.Skeleton(bones, INV[g]);
  body.bind(skeleton, new THREE.Matrix4()); body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1); root.add(addLod(body, bodyLo, 9.5));

  /* Đầu – vật liệu riêng để đỏ mặt khi phê; phóng to hơn người thật cho ra dáng hoạt hình */
  const headMat = withRim(BODY.clone()), head = bone(spine, 0, 0.372, 0.008); head.scale.setScalar(HEAD);
  const looks = cached('head' + [g, skin, hair, hairCol, mouth, specs, ria, hair === 'duoi' && accent], () => {
    const F_ = (n, c) => [g + '_' + n, c], h = hasPart(g + '_toc_' + hair) ? 'toc_' + hair : F ? 'toc_chung' : 'toc_dinh', dark = hairCol === '#5d5753' ? '#4a4542' : '#2b1a13', ink = '#1c1210', lip = F ? '#a83e4a' : '#7c3028';
    return assemble([F_('dau', skin), F_('ma', skin), F_('may', KEN ? '#1d1512' : dark), F_(h, hairCol), ...(KEN ? [F_('nepmi', '#a8684c'), F_('nepcuoi', '#d99c7c'), F_('ria', '#d3a184')] : []), ...(h === 'toc_duoi' ? [F_('no', accent)] : []), ...(specs ? [F_('kinh', '#2a2022')] : []), ...(ria && !KEN ? [F_('ria', dark)] : []),
      ...(mouth === 'cuoi' ? [F_('cuoi', '#7a1f28'), F_('luoi', '#ee7f86'), F_('rang', '#fffaf2')] : [F_(mouth, lip)]),
      ...[['mat', '#fffaf4'], ['trong', '#3a1d10'], ['dongtu', '#120a08'], ['long', '#ffffff'], ['mi', ink]].map(([n, c]) => [...F_(n, c), 'mo']), [...F_('nham_da', skin), 'nham'], [...F_('nham', ink), 'nham']], HATS[hair] ? bakeParts(HATS[hair]) : null, true);
  });
  const face = addLod(new THREE.Mesh(looks[0], headMat), looks[1], 9); head.add(face); if (KEN) head.scale.multiplyScalar(0.93); let blink = 1 + hash(seed, 10) * 4;

  const blob = new THREE.Mesh(BLOB_G, BLOB_M); blob.position.y = 0.035; blob.renderOrder = 1; root.add(blob);
  const P = basePose(), T = basePose();
  const ch = {
    root, blob, dispose() { headMat.dispose(); skeleton.dispose(); }, pelvis, spine, head, headMat, legs, arms, handL: arms[0].hand, handR: arms[1].hand, P, T, seed, gender: F ? 'nu' : 'nam',
    glass: null, drunk: -1, happy: false,
    setGlass(kind) { if (ch.glass) ch.handR.remove(ch.glass); ch.glass = kind ? makeGlass(kind) : null; if (ch.glass) { ch.glass.scale.setScalar(1.3); ch.handR.add(ch.glass); } },
    setDrunk(d) { if (Math.abs(d - ch.drunk) < 0.01) return; ch.drunk = d; headMat.color.setRGB(1, 1 - d * 0.24, 1 - d * 0.3); },
    update(dt, k = 12) {
      for (const n in P) P[n] = damp(P[n], T[n], k, dt);
      pelvis.position.y = P.py;
      legs[0].th.rotation.set(P.thL, 0, P.legSpread); legs[1].th.rotation.set(P.thR, 0, -P.legSpread);
      legs[0].sh.rotation.x = P.shnL; legs[1].sh.rotation.x = P.shnR;
      spine.rotation.set(P.sp, P.spy, P.spz);
      head.rotation.set(P.hx, P.hy, P.hz);
      arms[0].shp.rotation.set(P.shLx, P.shLy, P.shLz); arms[1].shp.rotation.set(P.shRx, P.shRy, P.shRz);
      arms[0].el.rotation.x = P.elL; arms[1].el.rotation.x = P.elR;
      for (const x of half) x.h.quaternion.slerpQuaternions(x.q0, x.j.quaternion, 0.5);
      if ((blink -= dt) < -0.13) blink = 1.8 + Math.random() * 3.6;   // chớp mắt; vui quá thì mắt cười tít
      const i = ch.happy || blink < 0 ? 2 : 0; swapLod(face, looks[i], looks[i + 1]);
      if (ch.glass) ch.glass.rotation.x = -(P.sp + P.shRx + P.elR) + P.gl;
    }
  };
  ch.setDrunk(0);
  return ch;
}

/* Ly bia / ly trà đá: mỗi loại vẽ 1 lần cho cả quán */
export const glasses = handheld();
const GLASS_M = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x2a1400, roughness: 0.15 });
const glassGeo = new THREE.CylinderGeometry(0.036, 0.03, 0.11, 12);
const foamGeo = new THREE.CylinderGeometry(0.037, 0.037, 0.02, 12);
const iceGeo = new THREE.BoxGeometry(0.025, 0.025, 0.025);
export function makeGlass(kind) {
  const beer = kind === 'bia', p = [[glassGeo, beer ? '#f2a51e' : '#9c5a24', 0, 0, 0]];
  if (beer) p.push([foamGeo, '#fff8e8', 0, 0.06, 0], [iceGeo, '#eef8ff', -0.012, 0.072, 0, 0.4, 0, 0.3]);
  else p.push([iceGeo, '#eef8ff', -0.012, 0.06, 0, 0.4, 0, 0.3], [iceGeo, '#e2f2ff', 0.01, 0.062, 0.004, 0.4, 1, 0.3]);
  const g = glasses.make(kind, bake('glass' + kind, p), GLASS_M);
  return g;
}

/* ---------- Tư thế ---------- */
export function basePose() {
  return { py: 0.56, thL: 0, thR: 0, shnL: 0, shnR: 0, legSpread: 0, sp: 0, spz: 0, spy: 0, hx: 0, hy: 0, hz: 0, shLx: 0.05, shLy: 0, shLz: 0.3, shRx: 0.05, shRy: 0, shRz: -0.3, elL: -0.2, elR: -0.2, gl: 0 };
}
export function setPose(ch, st) {
  const T = ch.T, t = st.t, F = ch.gender === 'nu';
  Object.assign(T, basePose());
  const breathe = Math.sin(t * 1.7 + ch.seed) * 0.015;
  T.sp = breathe;
  if (F) { T.shLz = 0.26; T.shRz = -0.26; }
  if (st.mode === 'walk') {
    const s = Math.sin(st.ph * 1.25), c = Math.cos(st.ph * 1.25);   // chân ngắn nên bước nhanh, người nhún nhảy
    T.thL = -s * 0.72; T.thR = s * 0.72;
    T.shnL = 0.1 + Math.max(0, c) * 0.8; T.shnR = 0.1 + Math.max(0, -c) * 0.8;
    T.shLx = s * 0.75; T.shRx = -s * 0.75; T.elL = T.elR = -0.55;
    T.py = 0.545 + Math.abs(c) * 0.03; T.sp = 0.06; T.spy = s * 0.08; T.spz = s * 0.045; T.hz = -s * 0.04;
  } else if (st.mode === 'sit') {
    T.py = 0.56; T.thL = T.thR = -1.42; T.shnL = T.shnR = 1.25; T.legSpread = F ? 0.03 : 0.16;
    T.sp = 0.1 + breathe;
    T.shLx = -0.5; T.shLz = -0.12; T.elL = -0.95;
    T.shRx = -0.5; T.shRz = 0.12; T.elR = -0.95;
  }
  T.hy = st.look || 0;
  const a = st.act, k = st.k ?? 0;
  ch.happy = a === 'cheer' || a === 'raise' || (a === 'drink' && k > 0.2 && k < 0.9);
  if (a === 'raise') { T.shRx = -2.05; T.shRz = -0.3; T.elR = -0.2; T.sp = 0.14; T.hx = -0.14; }
  else if (a === 'toast') { T.shRx = -1.45; T.shRz = 0.15 + (st.side || 0) * 0.5; T.shRy = (st.side || 0) * 0.6; T.elR = -0.5; T.hy = (st.side || 0) * 0.6; T.sp = 0.15; }
  else if (a === 'drink') {
    const u = Math.sin(Math.min(1, k) * Math.PI);
    T.shRx = -0.5 - (F ? 1.48 : 1.55) * u; T.shRy = (F ? 0.2 : 0.28) * u; T.shRz = 0.12 + 0.085 * u; T.elR = -0.95 + (F ? 0.47 : 0.54) * u; T.hx = -0.45 * u; T.gl = -1.1 * u;
  } else if (a === 'rps') { T.shRx = -1.1 + Math.sin(t * 14) * 0.3; T.elR = -0.7; T.shRz = 0.25; }
  else if (a === 'reveal') { T.shRx = -1.3; T.elR = -0.45; T.shRz = 0.25; }
  else if (a === 'cheer') { T.shLx = T.shRx = -2.75; T.shLz = 0.95; T.shRz = -0.95; T.elL = T.elR = -0.3; T.hx = -0.2; T.hz = Math.sin(t * 9) * 0.08; }
  else if (a === 'clap') { T.shLx = T.shRx = -1.15; T.shLz = -0.45 - Math.sin(t * 16) * 0.12; T.shRz = 0.45 + Math.sin(t * 16) * 0.12; T.elL = T.elR = -0.6; }
  else if (a === 'talk') { T.shLx = -0.75 + Math.sin(t * 3.1 + ch.seed) * 0.25; T.shLz = -0.05; T.elL = -1.25 + Math.sin(t * 2.3) * 0.2; T.hy = (st.look || 0) + Math.sin(t * 0.9 + ch.seed) * 0.35; }
  else if (a === 'carry') { T.shLx = T.shRx = -0.8; T.shLz = -0.12; T.shRz = 0.12; T.elL = T.elR = -0.85; }
  else if (a === 'push') { T.shLx = T.shRx = -1.15; T.elL = T.elR = -0.35; T.sp = 0.15; }
  else if (a === 'wave') { T.shRx = -2.6; T.shRz = -0.95 + Math.sin(t * 9) * 0.28; T.elR = -0.3; T.hz = 0.1; }
  else if (a === 'like') { T.shRx = -1.32; T.shRz = -0.06; T.elR = -0.34 + Math.sin(t * 5) * 0.05; T.shLz = 0.42; T.hz = 0.09; T.hx = 0.03; }   // giơ ngón cái
  else if (a === 'flex') { const u = 0.5 + 0.5 * Math.sin(t * 3.4); T.shLx = T.shRx = -1.57; T.shLz = 1.5; T.shRz = -1.5; T.elL = T.elR = -1.2 - 0.35 * u; T.sp = -0.04; T.spy = Math.sin(t * 1.7) * 0.16; T.hy = Math.sin(t * 1.7) * 0.3; }   // gồng tay khoe chuột
  else if (a === 'scrub') {
    T.sp = 0.38; T.hx = 0.3;
    T.shLx = -0.95 + Math.sin(t * 9) * 0.12; T.shLz = -0.25 + Math.cos(t * 9) * 0.1; T.elL = -0.9;
    T.shRx = -0.95 - Math.sin(t * 9) * 0.12; T.shRz = 0.25 - Math.cos(t * 9) * 0.1; T.elR = -0.9;
  }
  if (st.mode === 'sit' && st.slump) { T.sp += 0.15 * st.slump; T.hx += 0.25 * st.slump; }
}
