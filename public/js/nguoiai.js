import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { litByPool } from './mood.js';
import { damp, hash } from './util.js';
import { STOOL_H } from './shared.js';
import { BLOB_M, HAIRS, HATS, PANTS, SKINS, bake, basePose, makeChar, makeGlass, setPose, withRim } from './human.js';
import { addLod } from './lod.js';

/* Nhân vật chibi từ model AI (tools/chibi-ai.mjs), trả về cùng kiểu với makeChar(): cùng tư thế, cùng tay cầm, cùng chỗ đội mũ.
   Cả người là 1 lưới, 1 lần vẽ. Màu áo, da, tóc, quần đổi ngay trên ảnh màu nên một model ra được nhiều người. */
const M = {};
const clamp01 = x => Math.max(0, Math.min(1, x)), V = a => new THREE.Vector3(...a), Q = a => new THREE.Quaternion(...a);

/* Nạp model, không ném lỗi: thiếu file thì game dùng nhân vật tự nặn */
export async function loadAi(names = ['khach-nam', 'khach-nu']) {
  await Promise.all(names.map(async name => {
    try {
      const r = await fetch(new URL(`../models/${name}.bin`, import.meta.url), { signal: AbortSignal.timeout?.(15000) }); if (!r.ok) throw new Error(r.status);
      const buf = await r.arrayBuffer(), L = new DataView(buf).getUint32(0, true), X = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, L))), n = X.n; let at = 4 + L;
      const take = (T, k) => { const a = new T(buf, at, k); at += Math.ceil(a.byteLength / 4) * 4; return a; };
      const q = take(Uint16Array, n * 3), nor = take(Int8Array, n * 4), uv = take(Uint16Array, n * 2), si = take(Uint8Array, n * 4), sw = take(Uint8Array, n * 4), hi = take(Uint16Array, X.hi), lo = take(Uint16Array, X.lo), pos = new Float32Array(n * 3), vung = new Float32Array(n);
      for (let i = 0; i < n * 3; i++) pos[i] = X.min[i % 3] + q[i] / 65535 * X.size; for (let i = 0; i < n; i++) vung[i] = nor[i * 4 + 3] / 60;
      const A = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true), uv: new THREE.BufferAttribute(uv, 2, true), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4, true), vung: new THREE.BufferAttribute(vung, 1) };
      const geo = I => { const g = new THREE.BufferGeometry(); for (const k in A) g.setAttribute(k, A[k]); g.setIndex(new THREE.BufferAttribute(I, 1)); return g; };
      const map = new THREE.Texture(await createImageBitmap(new Blob([new Uint8Array(buf, at, X.anh.bytes)], { type: X.anh.mime }), { imageOrientation: 'none' })); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.needsUpdate = true;
      const K = M[name] = { X, map, hi: geo(hi), lo: geo(lo) }; tune(K);
    } catch (e) { console.warn(`Không dùng được model ${name}, dùng nhân vật tự nặn.`, e.message || e); }
  }));
}
export const hasAi = name => !!M[name];

/* ---------- Bộ xương, thứ tự như bones trong tools/chibi-ai.mjs ---------- */
function rig(X) {
  const bone = (p, v) => { const b = new THREE.Group(); b.position.set(...v); p?.add(b); return b; }, S = [0, 1];
  const pelvis = bone(null, X.pelvis), spine = bone(pelvis, X.spine), legs = S.map(i => { const th = bone(pelvis, X.hang[i]); return { th, sh: bone(th, X.goi[i]) }; });
  const arms = S.map(i => { const shp = bone(spine, X.vai[i]), el = bone(shp, [0, -X.khuyu[i], 0]); return { shp, el, fg: bone(el, [0, -X.ngon, 0]), hand: bone(el, [(i ? 1 : -1) * 0.045, -X.tay[i], 0.012]) }; });
  for (const a of arms) a.fg.scale.set(1, 0.9, 0.56);   // khép bớt ngón tay đang xòe
  const neck = bone(spine, X.dau), k = X.nua * 0.86 / 0.108, head = bone(neck, [0, X.dinh - 0.232 * k, X.giuaDau]); head.scale.setScalar(k);   // khung đội mũ: cùng toạ độ với đầu trong human.js
  const half = [...S.map(i => [legs[i].th, pelvis]), ...S.map(i => [legs[i].sh, legs[i].th]), ...S.map(i => [arms[i].shp, spine]), ...S.map(i => [arms[i].el, arms[i].shp])].map(([j, p]) => { const h = bone(p, [0, 0, 0]); h.position.copy(j.position); return { h, j, q0: new THREE.Quaternion() }; });
  const bones = [pelvis, legs[0].th, legs[1].th, legs[0].sh, legs[1].sh, spine, arms[0].shp, arms[1].shp, arms[0].el, arms[1].el, ...half.map(x => x.h), neck, arms[0].fg, arms[1].fg];
  S.forEach(i => { arms[i].shp.quaternion.copy(Q(X.qVai[i])); arms[i].el.quaternion.copy(Q(X.qKhuyu[i])); });   // tư thế lúc tạo model
  for (const x of half) x.h.quaternion.copy(x.q0.copy(x.j.quaternion));
  return { pelvis, spine, legs, arms, neck, head, half, bones, curl: 0.15 };
}
function pose(R, X, P, D, glass) {
  const { pelvis, spine, legs, arms, neck, half } = R, sit = clamp01((Math.min(-P.thL, -P.thR) - 0.35) / 0.9), u = clamp01(-P.gl / 1.1);
  pelvis.position.y = P.py - 0.56 + X.pelvis[1] * (1 - sit) + sit * (STOOL_H + X.dui - X.hang[0][1]);   // ngồi: mặt dưới đùi vừa chạm mặt ghế
  legs[0].th.rotation.set(P.thL, 0, P.legSpread + sit * 0.05); legs[1].th.rotation.set(P.thR, 0, -P.legSpread - sit * 0.05); legs[0].sh.rotation.x = P.shnL; legs[1].sh.rotation.x = P.shnR;
  spine.rotation.set(P.sp, P.spy, P.spz); neck.rotation.set(P.hx, P.hy, P.hz);
  arms[0].shp.rotation.set(P.shLx, P.shLy, P.shLz); arms[1].shp.rotation.set(P.shRx + D[0] * u, P.shRy + D[1] * u, P.shRz + D[2] * u);
  arms[0].el.rotation.set(P.elL, 0, 0); arms[1].el.rotation.set(P.elR + D[3] * u, 0, 0);
  arms[0].fg.rotation.z = -0.7; arms[1].fg.rotation.z = R.curl;
  for (const x of half) x.h.quaternion.slerpQuaternions(x.q0, x.j.quaternion, 0.5);
  if (glass) glass.rotation.x = -(P.sp + P.shRx + P.elR + (D[0] + D[3]) * u) + P.gl;
}

/* Chỉnh vai và khuỷu tay phải để miệng ly chạm đúng môi lúc uống */
function tune(K) {
  const X = K.X, R = rig(X), rim = new THREE.Object3D(), g = new THREE.Object3D(), a = new THREE.Vector3(), b = new THREE.Vector3(), lip = new THREE.Object3D(), ch = { T: basePose(), seed: 0, gender: 'nam' };
  K.inv = (R.pelvis.updateMatrixWorld(true), R.bones.map(b => b.matrixWorld.clone().invert())); K.D = [0, 0, 0, 0];
  R.arms[1].hand.add(g); g.scale.setScalar(1.3); g.add(rim); rim.position.set(0, 0.066, -0.034); lip.position.set(...X.mieng); R.neck.add(lip); setPose(ch, { mode: 'sit', act: 'drink', k: 0.5, t: 0 });
  const err = () => { pose(R, X, ch.T, K.D, g); R.pelvis.updateMatrixWorld(true); return rim.getWorldPosition(a).distanceTo(lip.getWorldPosition(b)); };
  let e = err(), s = 0.2; K.err0 = e;
  while (s > 0.002) { let ok = false; for (let i = 0; i < 4; i++) for (const d of [s, -s]) { const o = K.D[i]; K.D[i] = Math.max(-1, Math.min(1, o + d)); const f = err() + 0.004 * K.D.reduce((x, y) => x + y * y, 0); if (f < e - 1e-6) { e = f; ok = true; } else K.D[i] = o; } if (!ok) s /= 2; }
  K.err = err();
}

/* ---------- Vật liệu: nhận ra áo trắng, da, tóc, quần theo màu trên ảnh và theo vùng cơ thể ---------- */
const lin = c => new THREE.Color(c), sang = c => c.r * 0.3 + c.g * 0.5 + c.b * 0.2, avg = a => new THREE.Color().setRGB(...a.map(v => v / 255), THREE.SRGBColorSpace);
function material(K, o) {
  const { X, map } = K, m = new THREE.MeshStandardMaterial({ map, roughness: 0.74, metalness: 0, side: X.tocVe ? THREE.DoubleSide : THREE.FrontSide }), da = avg(X.mau.da), quan = avg(X.mau.quan), toc = avg(X.mau.toc), ratio = (c, b) => new THREE.Vector3(c.r / b.r, c.g / b.g, c.b / b.b);
  const u = m.userData.u = { uSay: { value: new THREE.Color(1, 1, 1) }, uAo: { value: lin(o.shirt) }, uDaK: { value: ratio(lin(o.skin), da).multiplyScalar(0.88) }, uTocL: { value: 1 / sang(toc) }, uQuan: { value: lin(o.pants) }, uQuanL: { value: 1 / sang(quan) }, uRia: { value: o.ria ? 1 : 0 }, uMieng: { value: X.pelvis[1] + X.spine[1] + X.dau[1] + X.mieng[1] }, uTocMau: { value: lin(o.hairColor) }, uTap: { value: lin(o.apron || '#fff') }, uCoTap: { value: o.apron ? 1 : 0 }, uMu: { value: new THREE.Vector4(0, X.mat.y + 0.03, X.giuaDau + X.dau[2], o.mu || o.non || o.nonla ? X.mat.y + 0.13 : 0) }, uNham: { value: 0 }, uMat: { value: new THREE.Vector4(X.mat.x, X.mat.y, X.mat.r, X.mat.lech) }, uDaGoc: { value: da }, uDaMau: { value: lin(o.skin).multiplyScalar(0.86) }, uDaL: { value: 1 / sang(da) }, uTocVe: { value: X.tocVe ? 1 : 0 }, uMi: { value: o.gender === 'nu' ? 1 : 0 }, uDa: { value: lin(o.skin).multiplyScalar(0.86 * Math.pow(sang(avg(X.mau.quanhMat)) / sang(da), 0.8)) } };
  m.onBeforeCompile = s => {
    litByPool(s); Object.assign(s.uniforms, u);
    s.vertexShader = 'uniform vec4 uMu; attribute float vung; varying float vVung; varying vec3 vGoc;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvVung = vung; vGoc = position;\nif ( uMu.w > 0.0 && vung < 0.5 ) transformed = mix( transformed, uMu.xyz + ( transformed - uMu.xyz ) * 0.84, smoothstep( uMu.w - 0.05, uMu.w + 0.05, position.y ) );');
    s.fragmentShader = 'varying float vVung; varying vec3 vGoc; uniform vec3 uSay, uAo, uDaK, uQuan, uDa; uniform vec4 uMat; uniform float uNham, uDaL, uTocL, uQuanL, uRia, uMieng, uCoTap; uniform vec3 uTap; uniform float uTocVe, uMi; uniform vec3 uTocMau, uDaMau, uDaGoc; float sangMat = 0.0;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 c = diffuseColor.rgb; float hi = max( c.r, max( c.g, c.b ) ), lo = min( c.r, min( c.g, c.b ) ), dauP = 1.0 - smoothstep( 0.25, 0.75, vVung );
        float mieng = ( 1.0 - smoothstep( 0.08, 0.1, abs( vGoc.x ) ) ) * ( 1.0 - smoothstep( 0.04, 0.055, abs( vGoc.y - uMieng ) ) );
        c = mix( c, uDaGoc, dauP * ( 1.0 - mieng ) * smoothstep( 0.34, 0.46, lo / max( hi, 1e-3 ) ) * smoothstep( 0.12, 0.25, hi ) ); hi = max( c.r, max( c.g, c.b ) ); lo = min( c.r, min( c.g, c.b ) );   // vệt trắng ở mép ảnh
        float chanP = smoothstep( 1.25, 1.75, vVung );
        float trang = smoothstep( 0.42, 0.62, lo / max( hi, 1e-3 ) ) * smoothstep( 0.05, 0.13, hi ); trang = max( trang, 1.0 - smoothstep( 0.05, 0.12, hi ) ) * ( 1.0 - dauP ) * ( 1.0 - chanP );   // vết sẫm trên áo cũng là áo
        float den = ( 1.0 - smoothstep( 0.035, 0.075, hi ) ) * dauP;
        float cao = vGoc.y - uMat.y, chacToc = dauP * max( smoothstep( 0.25, 0.28, cao ), smoothstep( -0.02, 0.05, cao ) * ( 1.0 - smoothstep( -0.02, 0.05, vGoc.z ) ) * ( 1.0 - smoothstep( 0.22, 0.25, abs( vGoc.x ) ) ) );
        if ( uTocVe > 0.5 ) chacToc = smoothstep( 0.3, 0.7, - vVung );   // model có đánh dấu tóc sẵn
        c = mix( c, min( c, vec3( 0.03 ) ), chacToc ); den = max( den, chacToc );   // chỗ chắc chắn là tóc: xoá đốm trắng do ảnh hở mép
        float daP = smoothstep( 1.5, 2.1, c.r / max( c.b, 1e-3 ) ) * smoothstep( 0.1, 0.22, c.r ) * ( 1.0 - den );
        float vaiP = ( 1.0 - smoothstep( 1.0, 1.45, c.r / max( c.b, 1e-3 ) ) ) * chanP;
        vec3 q = c;
        vec3 daM = uDaMau * pow( clamp( dot( c, vec3( 0.3, 0.5, 0.2 ) ) * uDaL, 0.12, 1.5 ), 0.8 ) * ( 1.0 - 0.12 * max( 1.0 - dauP, smoothstep( 0.25, 0.3, abs( vGoc.x ) ) ) );
        q = mix( q, mix( c * uDaK, daM, smoothstep( 0.22, 0.34, c.g / max( c.r, 1e-3 ) ) ), daP );   // da: giữ sáng tối của ảnh, lấy màu da đã chọn; môi và má giữ sắc đỏ
        q = mix( q, uAo * clamp( hi * 1.12, 0.4, 1.1 ), trang ); q = mix( q, uTocMau * ( uTocVe > 0.5 ? 1.0 : clamp( dot( c, vec3( 0.3, 0.5, 0.2 ) ) * uTocL, 0.15, 3.0 ) ), den ); q = mix( q, uQuan * clamp( dot( c, vec3( 0.3, 0.5, 0.2 ) ) * uQuanL, 0.25, 2.2 ), vaiP );
        if ( uCoTap > 0.5 && dauP < 0.5 && chanP < 0.5 ) {   // tạp dề: yếm trước ngực, dây đeo cổ, dây cột eo, túi
          float ax = abs( vGoc.x ), y = vGoc.y, w = 0.006, rong = mix( 0.165, 0.105, smoothstep( 0.56, 0.68, y ) ), truoc = smoothstep( 0.0, 0.03, vGoc.z );
          float yem = truoc * ( 1.0 - smoothstep( rong - w, rong + w, ax ) ) * ( 1.0 - smoothstep( 0.755 - w, 0.755 + w, y ) );
          float day = max( ( 1.0 - smoothstep( 0.011, 0.017, abs( ax - 0.09 ) ) ) * step( 0.74, y ) * step( ax, 0.12 ), ( 1.0 - smoothstep( 0.011, 0.017, abs( y - 0.545 ) ) ) * step( ax, 0.23 ) );
          float tui = truoc * ( 1.0 - smoothstep( 0.003, 0.007, abs( max( ax - 0.075, abs( y - 0.52 ) - 0.045 ) ) ) );
          q = mix( q, uTap * clamp( hi * 1.12, 0.45, 1.05 ), max( yem, day ) ); q *= 1.0 - 0.3 * tui * yem;
        }
        if ( dauP > 0.5 && vGoc.z > 0.1 ) {
          float x = vGoc.x - uMat.w, ben = x < 0.0 ? -1.0 : 1.0, ma = ( 1.0 - smoothstep( 0.16, 0.36, c.g / max( c.r, 1e-3 ) ) ) * smoothstep( 0.2, 0.35, c.r ) * smoothstep( 0.06, 0.085, abs( x ) );
          q = mix( q, uDa * mix( vec3( 1.0, 0.66, 0.62 ), vec3( 1.0, 0.72, 0.68 ), uTocVe ), ma * mix( 0.75, 0.93, uTocVe ) );   // má hồng dịu lại
          vec2 e = vec2( x - ben * uMat.x, vGoc.y - uMat.y ) / uMat.z; float r = length( e ), w = fwidth( e.y ) * 0.9 + 0.015;
          q = mix( q, uDa, 1.0 - smoothstep( 1.4, 1.65, r ) );
          if ( uRia > 0.5 ) { float n = abs( x ) / 0.06, y = ( vGoc.y - uMieng ) / 0.03 + n * n * 0.35; q = mix( q, uDa * 0.03 + uTocMau * 0.8, ( 1.0 - smoothstep( 0.8, 1.0, n ) ) * smoothstep( 0.03, 0.12, n ) * ( 1.0 - smoothstep( 0.2, 0.32, abs( y - 1.32 ) / ( 1.1 - n * 0.55 ) ) ) ); }
          #define O( d, k ) ( 1.0 - smoothstep( ( k ) - w, ( k ) + w, d ) )
          if ( uMi > 0.5 ) {   // lông mi: hai nét hất ở đuôi mắt
            vec2 m = vec2( e.x * ben, uNham > 0.5 ? e.y + 0.62 : e.y ), a1 = m - vec2( 0.86, 0.5 ), a2 = m - vec2( 0.62, 0.82 ), d1 = vec2( 0.5, 0.2 ), d2 = vec2( 0.36, 0.34 );
            float t1 = clamp( dot( a1, d1 ) / dot( d1, d1 ), 0.0, 1.0 ), t2 = clamp( dot( a2, d2 ) / dot( d2, d2 ), 0.0, 1.0 );
            q = mix( q, vec3( 0.014, 0.007, 0.005 ), max( O( length( a1 - d1 * t1 ), 0.13 * ( 1.0 - 0.75 * t1 ) ), O( length( a2 - d2 * t2 ), 0.11 * ( 1.0 - 0.75 * t2 ) ) ) );
          }
          if ( uNham > 0.5 ) { float cong = abs( e.y - 0.3 + e.x * e.x * 0.7 ); q = mix( q, vec3( 0.014, 0.007, 0.005 ), O( cong, 0.12 ) * O( abs( e.x ), 0.95 ) ); }
          else {
            float R = length( e / vec2( 1.0, 1.16 ) ); vec2 i = e - vec2( -ben * 0.06, -0.04 ); float ri = length( i / vec2( 1.0, 1.1 ) );
            q = mix( q, vec3( 0.014, 0.007, 0.005 ), O( length( ( e - vec2( 0.0, 0.1 ) ) / vec2( 1.1, 1.18 ) ), 1.0 ) * smoothstep( -0.1, 0.25, e.y ) );   // mí trên
            q = mix( q, vec3( 0.8, 0.8, 0.82 ) * ( 1.0 - 0.45 * smoothstep( 0.3, 1.0, e.y ) ), O( R, 1.0 ) );
            float mong = O( ri, 0.84 ) * O( R, 1.0 );
            q = mix( q, mix( vec3( 0.36, 0.13, 0.035 ), vec3( 0.035, 0.012, 0.006 ), smoothstep( -0.75, 0.45, i.y ) ), mong );
            q = mix( q, vec3( 0.03, 0.01, 0.006 ), mong * ( 1.0 - O( ri, 0.74 ) ) ); q = mix( q, vec3( 0.006, 0.003, 0.003 ), O( ri, 0.42 ) );
            float dom = max( O( length( e - vec2( -0.3, 0.38 ) ), 0.25 ), 0.8 * O( length( e - vec2( 0.3, -0.36 ) ), 0.12 ) ); q = mix( q, vec3( 1.0 ), dom ); sangMat = dom * 0.35;
          }
        }
        diffuseColor.rgb = q * mix( vec3( 1.0 ), uSay, dauP );
      }`).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      if ( ! gl_FrontFacing && dot( normal, vViewPosition ) < 0.0 ) normal = - normal;   // mảnh lật mặt: chiếu sáng như mặt trước, không thì loé trắng`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float rimK = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 3.0 );
      totalEmissiveRadiance += rimK * vec3( 0.13, 0.17, 0.28 ) * ( 0.3 + diffuseColor.rgb ) + diffuseColor.rgb * vec3( 0.13, 0.115, 0.11 ) + sangMat;`);
  };
  m.customProgramCacheKey = () => 'nguoiai'; return m;
}

const KINH_M = new THREE.MeshStandardMaterial({ color: 0x1c1718, roughness: 0.4 }), MU_M = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
function kinh(X) {   // gọng kính tròn, đặt ngay trước mắt
  if (X.kinh) return X.kinh; const { x, y, r, lech } = X.mat, dy = y - X.pelvis[1] - X.spine[1] - X.dau[1], z = X.mieng[2] + 0.028, at = (g, a, b, c, ry = 0) => g.rotateY(ry).translate(a, b, c);
  const L = [1, -1].map(s => at(new THREE.TorusGeometry(r * 1.52, 0.0065, 5, 20), lech + s * x, dy, z, s * 0.22)); L.push(at(new THREE.CylinderGeometry(0.006, 0.006, 2 * (x - r * 1.45), 5).rotateZ(Math.PI / 2), lech, dy + 0.012, z + 0.012));
  for (const s of [1, -1]) L.push(at(new THREE.CylinderGeometry(0.005, 0.005, 0.27, 5).rotateX(Math.PI / 2), lech + s * (x + r * 1.5 + 0.068), dy + 0.01, z - 0.135, s * -0.5));
  return X.kinh = mergeGeometries(L.map(g => g.toNonIndexed()));
}
const VAT_G = new THREE.CylinderGeometry(0.205, 0.225, 0.17, 12, 1, true, -0.82, 1.64).translate(0, -0.075, 0), vatM = {}, bake2 = c => vatM[c] ??= new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.22, roughness: 0.85, side: THREE.DoubleSide });
/* Kiểu tóc gắn thêm sau đầu, toạ độ theo khớp cổ */
const TOC_G = new THREE.SphereGeometry(1, 14, 10), DAY_G = new THREE.TorusGeometry(1, 0.42, 6, 14);
function tocThem(X, kieu, mau, day) {
  const y = X.dinh, z = X.giuaDau, P = {
    bui: [[TOC_G, mau, 0, y * 0.97, z - 0.11, -0.35, 0, 0, 0.115, 0.1, 0.115], [TOC_G, mau, 0.045, y * 1.03, z - 0.13, 0, 0, 0.5, 0.075, 0.07, 0.08], [DAY_G, day, 0, y * 0.9, z - 0.09, Math.PI / 2 - 0.35, 0, 0, 0.078, 0.078, 0.07]],
    duoi: [[DAY_G, day, 0, y * 0.74, z - 0.245, 0.55, 0, 0, 0.042, 0.042, 0.05], [TOC_G, mau, 0, y * 0.7, z - 0.29, 0.7, 0, 0, 0.075, 0.09, 0.075], [TOC_G, mau, 0, y * 0.44, z - 0.325, 0.12, 0, 0, 0.085, 0.17, 0.075], [TOC_G, mau, 0, y * 0.12, z - 0.3, -0.2, 0, 0, 0.055, 0.14, 0.05]],
    dai: [[TOC_G, mau, 0, y * -0.02, z - 0.185, 0.1, 0, 0, 0.235, 0.27, 0.085], [TOC_G, mau, 0.12, y * -0.12, z - 0.18, 0.1, 0, 0.08, 0.1, 0.25, 0.07], [TOC_G, mau, -0.12, y * -0.12, z - 0.18, 0.1, 0, -0.08, 0.1, 0.25, 0.07]]
  }[kieu]; if (!P) return null;
  return new THREE.Mesh(bake('ai_' + kieu + mau + day, P), TOC_M);
}
const TOC_M = withRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
const BLOB_G = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2);
/* non: nón gắn thêm (vd nón Noel), tóc dưới nón tự ép gọn lại */
/* o: model, seed, shirt, skin, pants, hairColor (đã chọn sẵn trong makeChar) */
export function makeAi(o) {
  const K = M[o.model]; if (!K) return null; const { X, D } = K, R = rig(X), root = new THREE.Group(), mat = material(K, o), skeleton = new THREE.Skeleton(R.bones, K.inv), seed = o.seed;
  root.add(R.pelvis); const body = new THREE.SkinnedMesh(K.hi, mat); body.bind(skeleton, new THREE.Matrix4()); body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.75, 0), 1.1); root.add(addLod(body, K.lo, 8));
  const blob = new THREE.Mesh(BLOB_G, BLOB_M); blob.position.y = 0.035; blob.renderOrder = 1; root.add(blob);
  if (o.kinh) R.neck.add(new THREE.Mesh(kinh(X), KINH_M));
  if (o.mu) { const h = new THREE.Mesh(bake('mu', HATS.mu), MU_M); h.scale.set(0.93, 0.98, 1); h.position.set(0, -0.012, 0); R.head.add(h); }
  if (o.nonla) { const h = new THREE.Mesh(bake('nonla', HATS.nonla), MU_M); h.scale.set(0.84, 1, 0.84); h.position.y = -0.055; R.head.add(h); }
  const toc = o.kieu && tocThem(X, o.kieu, o.hairColor, o.shirt); if (toc) R.neck.add(toc);
  if (o.non) { o.non.scale.multiplyScalar(0.86); o.non.position.y -= X.tocVe ? 0.035 : 0.012; R.head.add(o.non); }
  let vat = null; if (o.apron) { vat = new THREE.Mesh(VAT_G, bake2(o.apron)); vat.position.y = -0.045; R.pelvis.add(vat); }   // vạt tạp dề, đưa theo chân bước
  const P = basePose(), T = basePose(), U = mat.userData.u; let blink = 1 + hash(seed, 10) * 4;
  const ch = {
    root, blob, dispose() { mat.dispose(); skeleton.dispose(); }, pelvis: R.pelvis, spine: R.spine, head: R.head, headMat: mat, legs: R.legs, arms: R.arms, handL: R.arms[0].hand, handR: R.arms[1].hand, P, T, seed, gender: o.gender || 'nam', glass: null, drunk: -1, happy: false, ai: true,
    setGlass(kind) { if (ch.glass) ch.handR.remove(ch.glass); ch.glass = kind ? makeGlass(kind) : null; if (ch.glass) { ch.glass.scale.setScalar(1.3); ch.handR.add(ch.glass); } },
    setDrunk(d) { if (Math.abs(d - ch.drunk) < 0.01) return; ch.drunk = d; U.uSay.value.setRGB(1, 1 - d * 0.24, 1 - d * 0.3); },
    update(dt, k = 12) {
      for (const n in P) P[n] = damp(P[n], T[n], k, dt);
      R.curl = damp(R.curl, ch.glass ? 1.25 : 0.7, k, dt); pose(R, X, P, D, ch.glass); if (vat) vat.rotation.x = Math.min(R.legs[0].th.rotation.x, R.legs[1].th.rotation.x) * 0.4;
      if ((blink -= dt) < -0.13) blink = 1.8 + Math.random() * 3.6; U.uNham.value = ch.happy || blink < 0 ? 1 : 0;
    }
  };
  ch.setDrunk(0); return ch;
}

/* Thay cho makeChar(): dùng model AI theo giới tính, model nào chưa tải được thì dùng nhân vật tự nặn */
export function makePerson(o) {
  const model = o.gender === 'nu' ? 'khach-nu' : 'khach-nam'; if (!M[model]) { const ch = makeChar(o); if (o.non) ch.head.add(o.non); return ch; }
  const s = o.seed, pick = (a, i) => a[Math.floor(hash(s, i) * a.length)], bac = o.hair === 'hoi', nu = o.gender === 'nu';
  return makeAi({ ...o, model, shirt: o.shirt || '#e8432f', skin: o.skin || pick(SKINS, 1), pants: o.pants || pick(PANTS, 2), hairColor: o.hairColor || (bac ? '#8d8782' : pick(HAIRS, 6)), kinh: o.specs ?? hash(s, 8) < 0.2, ria: !nu && (o.ria ?? (bac || hash(s, 9) < 0.22)), mu: o.hair === 'mu', nonla: o.hair === 'nonla', kieu: nu ? o.hair : null });
}
