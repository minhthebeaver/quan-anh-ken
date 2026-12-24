import * as THREE from 'three';
import './mood.js';   // công thức sương phải được vá trước
import { XIEC, xiecPhase } from './shared.js';
import { makeChar, setPose } from './human.js';
import { bakeParts, rng } from './util.js';

/* Xiếc phun lửa: cả màn diễn là hàm của giờ máy chủ nên ai cũng thấy giống nhau, vào giữa chừng vẫn đúng đoạn.
   Tổng 5 lệnh vẽ: thân, đầu, đồ nghề (khăn, áo choàng, 3 cây đuốc), lửa, mặt đất (bóng chân + quầng sáng). */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const sat = x => (x < 0 ? 0 : x > 1 ? 1 : x), ease = x => (x = sat(x), x * x * (3 - 2 * x)), mix = (a, b, k) => a + (b - a) * k;
const IN = [13.5, -4.6], OUT_RY = Math.atan2(IN[0] - XIEC.x, IN[1] - XIEC.z), IN_RY = Math.atan2(XIEC.x - IN[0], XIEC.z - IN[1]), WAY = Math.hypot(IN[0] - XIEC.x, IN[1] - XIEC.z);
const WALK_IN = [0, 4.1], WALK_OUT = [43.1, 46], TIP = 0.31, STEP = 0.05, NH = 9;

/* ---------- Kịch bản ---------- */
/* Thế người (hệ toạ độ dưới chân anh xiếc, x+ là tay trái, z+ là trước mặt):
   tay trái, tay phải, hướng đuốc trái, hướng đuốc phải, gập lưng, ngửa đầu (âm), nghiêng, nhún gối, cười tít */
const both = (h, d, ...q) => [...h, -h[0], h[1], h[2], ...d, -d[0], d[1], d[2], ...q];
const flip = p => [-p[3], p[4], p[5], -p[0], p[1], p[2], -p[9], p[10], p[11], -p[6], p[7], p[8], p[12], p[13], -p[14], p[15], p[16]];
const wind = [0.40, 0.90, -0.10, -0.13, 0.86, 0.34, 0.55, 0.8, -0.2, 0.1, 0.8, 0.6, -0.2, -0.12, 0, 0.5, 0];
const go = [0.40, 1.02, -0.12, -0.08, 0.93, 0.37, 0.6, 0.8, -0.25, 0.06, 0.62, 0.78, 0.06, -0.56, 0, 0.08, 0];
const POSE = {
  carry: both([0.31, 0.74, 0.2], [0.28, 1, 0.12], 0.04, 0, 0, 0, 0),
  greet: both([0.42, 0.98, 0.16], [0.5, 0.9, 0.1], -0.05, -0.08, 0, 0, 1),
  bow: both([0.4, 0.66, 0.2], [0.75, 0.6, 0.3], 0.62, 0.22, 0, 0.12, 1),
  ready: both([0.38, 0.72, 0.2], [0.55, 0.85, 0.2], 0.02, 0, 0, 0.15, 0),
  clash: both([0.2, 1.05, 0.32], [-0.5, 0.86, 0.2], -0.04, -0.2, 0, 0, 0),
  poi1: both([0.39, 0.86, 0.22], [0, 1, 0.15], 0, 0, 0, 0.1, 0),
  poi2: both([0.42, 1.02, 0.17], [0, 1, 0.15], -0.05, -0.1, 0, 0, 1),
  jug: both([0.3, 0.8, 0.3], [0.3, 1, 0.1], -0.03, -0.24, 0, 0.12, 0),
  tada: both([0.41, 1.1, 0.06], [0.6, 0.85, 0], -0.08, -0.16, 0, 0, 1),
  wind, go, windM: flip(wind), goM: flip(go),
  windX: [0.42, 0.86, -0.1, -0.14, 0.82, 0.33, 0.6, 0.75, -0.3, 0.1, 0.85, 0.5, -0.3, -0.1, 0, 0.95, 0],
  goX: [0.41, 1.06, -0.08, -0.1, 1.03, 0.35, 0.65, 0.75, -0.2, 0.06, 0.8, 0.6, -0.06, -0.72, 0, 0, 0]
};
/* [lúc, bao lâu, thế, hướng mặt, nhảy xoay] */
const TRACK = [
  [0, 0.01, 'carry', IN_RY, 0], [3.9, 0.7, 'carry', 0, 0], [4.6, 0.5, 'greet', 0, 0], [5.6, 0.45, 'bow', 0, 0], [6.8, 0.45, 'greet', 0, 0], [7.5, 0.4, 'ready', 0, 0], [8, 0.2, 'clash', 0, 0],
  [8.45, 0.4, 'poi1', 0, 0], [11.2, 0.5, 'poi2', 0, 0], [13.9, 0.5, 'jug', 0, 0], [19.65, 0.35, 'tada', 0, 0.12],
  [21.7, 0.6, 'ready', 1.62, 0.1], [22.5, 0.6, 'wind', 1.62, 0], [23.4, 0.16, 'go', 1.62, 0], [25.2, 0.45, 'tada', 0.5, 0.08],
  [26.3, 0.6, 'windM', -1.85, 0.12], [27.3, 0.16, 'goM', -1.85, 0], [29.3, 0.45, 'tada', -0.3, 0.08],
  [30.2, 0.6, 'wind', 1.5, 0.12], [31.1, 0.16, 'go', 1.5, 0], [31.25, 1.35, 'go', 2.3, 0], [33.4, 0.5, 'ready', 0, 0.1],
  [36.35, 0.55, 'windX', 1.72, 0.14], [37.2, 0.18, 'goX', 1.72, 0], [40.2, 0.5, 'tada', 0, 0.12], [41, 0.5, 'bow', 0, 0], [42.3, 0.45, 'greet', 0, 0], [43, 0.5, 'carry', OUT_RY, 0]
].map(([t, d, p, ry, hop]) => ({ t, d, p: Float32Array.from(POSE[p]), ry, hop }));
/* lúc, kéo dài, tầm xa (m), góc ngửa lúc đầu và lúc cuối */
const BREATH = [{ t: 23.45, d: 0.95, L: 2.4, a: 0.56, b: 0.66 }, { t: 27.35, d: 1.15, L: 2.6, a: 0.58, b: 0.7 }, { t: 31.15, d: 1.4, L: 2.6, a: 0.56, b: 0.68 }, { t: 37.25, d: 2.1, L: 3.3, a: 0.72, b: 1.0 }];
const SAY = [
  [0.7, 'Xiếc phun lửa đây bà con ơi!'], [3.6, null], [4.7, 'Dạ con chào cô chú anh chị!'], [7.6, null], [8.9, 'Coi chừng nóng nha bà con!'], [11.6, null], [12.6, 'Giờ chơi ba cây luôn nè!'], [14.5, null],
  [19.7, 'Dễ ẹc hà!'], [21.6, null], [22, 'Lùi ra xíu nha, con phun nè!'], [23.3, null], [25.3, 'Chưa hết đâu nha!'], [27, null], [29.4, 'Thêm miếng nữa nè!'], [31, null], [33.5, 'Cú chót nè, bà con đếm phụ con!'], [35, 'Một…'], [35.6, 'Hai…'], [36.2, 'Ba!'], [37, null],
  [40.4, 'Cho con xin tràng pháo tay!'], [42.7, 'Con cảm ơn! Lát con quay lại nha!'], [45.6, null]
];
const CUES = [[8.2, 'fire', 0.45, 0.5], ...BREATH.map((b, i) => [b.t, 'fire', [0.75, 0.85, 0.9, 1][i], b.d + 0.4]), [19.8, 'cheer', 0.5], [28.3, 'cheer', 0.7], [32.4, 'cheer', 0.7], [38.6, 'cheer', 1], [41.1, 'cheer', 0.8]].sort((a, b) => a[0] - b[0]);
const SNUFF = 42.4;

/* Tung hứng 3 cây: nhịp b giây ném một cây, bay F giây, nằm trong tay D giây */
const J = { t0: 14.6, b: 0.4, F: 0.84, D: 0.36, n: 12 }, J_END = J.t0 + (J.n - 1) * J.b, G9 = 9.8, HALF = 0.13, TILT = 0.32;
const side = h => (h ? -1 : 1);   // 0 = tay trái (x+), 1 = tay phải

/* ---------- Cổ động tác ---------- */
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _e = new THREE.Euler(), _h = V(), _d = V(), _s = V(), _u = V(), UP = V(0, 1, 0);
const UA = 0.165, FA = 0.208, OFF = 0.034, REACH = 0.374;
/* Đưa tay tới đúng điểm cho trước: gập khuỷu theo khoảng cách rồi xoay vai. Trả vị trí bàn tay thật vào out */
function reach(T, i, x, y, z, out) {
  const s = side(i);
  _s.set(s * 0.135, 0.325, 0).applyQuaternion(_q); _s.y += T.py + 0.02;
  _d.set(x, y, z).sub(_s).applyQuaternion(_qi);
  const l = Math.min(REACH, Math.max(0.14, _d.length())); _d.normalize();
  const el = -Math.acos(Math.min(1, Math.max(-0.9, (l * l - UA * UA - FA * FA - OFF * OFF) / (2 * UA * FA)))), c = Math.cos(el), n = Math.sin(el);
  _h.set(-s * OFF, -UA - FA * c - 0.004 * n, -FA * n + 0.004 * c).normalize();
  _e.setFromQuaternion(_qa.setFromUnitVectors(_h, _d));
  if (i) { T.shRx = _e.x; T.shRy = _e.y; T.shRz = _e.z; T.elR = el; } else { T.shLx = _e.x; T.shLy = _e.y; T.shLz = _e.z; T.elL = el; }
  return out.copy(_d).multiplyScalar(l).applyQuaternion(_q).add(_s);
}

/* ---------- Đồ nghề ---------- */
/* Vòng ôm sát đầu / eo: đo bán kính thật của lưới ở khoảng cao y0..y1 */
function band(geo, y0, y1, h, out, maxX = 9, dy = 0) {
  const N = 28, P = geo.attributes.position, r = new Float32Array(N), y = (y0 + y1) / 2 + dy, pos = [], idx = [];
  for (let i = 0; i < P.count; i++) { const py = P.getY(i), x = P.getX(i), z = P.getZ(i); if (py < y0 || py > y1 || Math.abs(x) > maxX) continue; const k = Math.round((Math.atan2(x, z) / TAU + 1) * N) % N; r[k] = Math.max(r[k], Math.hypot(x, z)); }
  for (let k = 0; k <= N; k++) {
    const a = k / N * TAU, q = Math.max(r[k % N], (r[(k + 1) % N] + r[(k + N - 1) % N]) / 2, r[(k + 1) % N] * 0.97, r[(k + N - 1) % N] * 0.97) + out;
    [[-out * 1.6, 0.5], [0, 0.36], [0, -0.36], [-out * 1.6, -0.5]].forEach(([o, v]) => pos.push(Math.sin(a) * (q + o), y + v * h, Math.cos(a) * (q + o)));
    if (k < N) for (let j = 0; j < 3; j++) { const p = k * 4 + j; idx.push(p, p + 1, p + 4, p + 1, p + 5, p + 4); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function gearGeo(headGeo, bodyGeo) {
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 9), sph = new THREE.SphereGeometry(1, 10, 7), cone = new THREE.ConeGeometry(1, 1, 5), tor = new THREE.TorusGeometry(1, 0.16, 6, 18);
  const GOLD = '#ffc531', RED = '#d61f1a', open = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 14, 6, true, Math.PI - 1.3, 2.6);
  const groups = [
    [0, [[band(headGeo, 0.135, 0.17, 0.027, 0.005), RED], [sph, RED, 0.03, 0.152, -0.128, 0, 0, 0, 0.015, 0.013, 0.012], [cone, RED, 0.052, 0.118, -0.137, 0.25, 0, 0.55, 0.012, 0.075, 0.004], [cone, RED, 0.022, 0.108, -0.142, 0.3, 0, -0.1, 0.012, 0.085, 0.004]]],
    [1, [[band(bodyGeo, 0.6, 0.66, 0.05, 0.007, 0.2, -0.58), GOLD], [sph, GOLD, 0.115, 0.05, 0.085, 0, 0, 0, 0.024, 0.024, 0.02], [cone, GOLD, 0.125, -0.03, 0.095, 0.1, 0, 0.12, 0.022, 0.13, 0.007], [cone, GOLD, 0.095, -0.02, 0.105, 0.1, 0, -0.18, 0.02, 0.11, 0.007],
      [tor, GOLD, 0, 0.332, 0.002, Math.PI / 2, 0, 0, 0.088, 0.09, 0.09], [sph, '#fff1b8', 0, 0.312, 0.098, 0, 0, 0, 0.02, 0.02, 0.012]]],
    [2, [[open(0.128, 0.225, 0.45), RED, 0, 0.115, -0.012, 0, 0, 0, 1, 1, 0.92], [open(0.224, 0.236, 0.04), GOLD, 0, -0.105, -0.012, 0, 0, 0, 1.012, 1, 0.935]]],
    ...[3, 4, 5].map(b => [b, [[cyl, '#8a5a32', 0, 0.08, 0, 0, 0, 0, 0.013, 0.36, 0.013], [cyl, '#ffffff', 0, -0.02, 0, 0, 0, 0, 0.017, 0.1, 0.017], [cyl, RED, 0, -0.02, 0, 0, 0, 0, 0.018, 0.035, 0.018], [sph, GOLD, 0, -0.1, 0, 0, 0, 0, 0.021, 0.021, 0.021], [cyl, '#c9a24a', 0, 0.235, 0, 0, 0, 0, 0.028, 0.014, 0.028], [cyl, '#2c1a10', 0, 0.28, 0, 0, 0, 0, 0.027, 0.085, 0.027]]])
  ];
  const g = bakeParts(groups.flatMap(q => q[1])), n = g.attributes.position.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4); let o = 0;
  for (const [b, parts] of groups) for (const [p] of parts) for (let c = p.index ? p.index.count : p.attributes.position.count; c--; o++) {
    si[o * 4] = b; sw[o * 4] = 1;
    if (b === 2) { const k = ease((0.3 - g.attributes.position.getY(o)) / 0.36); si[o * 4 + 1] = 1; sw[o * 4] = k; sw[o * 4 + 1] = 1 - k; }   // áo choàng: trên dính lưng, dưới đong đưa
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}

/* Người được lửa của chính mình soi sáng: một đèn giả tính ngay trong vật liệu, không thêm đèn thật vào cảnh */
const uFire = { value: new THREE.Vector4() };
function fireLit(m, base) {
  m.onBeforeCompile = s => {
    base(s); s.uniforms.uFire = uFire;
    s.fragmentShader = 'uniform vec4 uFire;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { mat3 fV = mat3( viewMatrix ); vec3 fL = uFire.xyz - ( cameraPosition - vViewPosition * fV ); float fD = dot( fL, fL );
      totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.46, 0.15 ) * uFire.w * clamp( dot( normalize( normal * fV ), fL ) / sqrt( fD ) * 0.75 + 0.25, 0.0, 1.0 ) / ( 0.3 + fD ); }`);
  };
  m.customProgramCacheKey = () => 'xiec'; return m;
}

/* ---------- Lửa ---------- */
/* aS = (loại, lệch pha, ngẫu nhiên, ngẫu nhiên). Loại 0..2: đuốc, 3: luồng phun, 4: tàn lửa. Mỗi hạt tự quay vòng trong shader, máy tính không phải ghi lại gì. */
const NT = 26, NB = 140, NE = 38;
const FIRE_VS = `
attribute vec4 aS;
uniform float uH, uT, uTau, uDur, uL; uniform vec3 uLit, uM0, uM1, uD0, uD1, uP[${NH * 3}];
varying vec4 vC; varying vec2 vR;
vec3 R; float life, birth;
vec3 wob( vec3 p, float t ) { return vec3( sin( p.y * 5.1 + t * 6. + R.x * 7. ), sin( p.x * 4.3 - t * 5. + R.y * 7. ) * .6, cos( p.y * 4.7 + t * 5.5 + R.z * 7. ) ); }
vec3 torch( float a ) {
  float f = min( max( a, 0. ) * ( .25 + .75 * R.z ) / ${STEP}, ${NH - 1}.0 - .01 ), s = a / life;   // hạt bám đầu đuốc, hạt rớt lại sau
  int i = int( aS.x ) * ${NH} + int( f );
  vec3 p = mix( uP[i], uP[i + 1], fract( f ) );
  p.xz += ( R.xz - .5 ) * .085 * ( 1. - s * .75 ); p.y += a * ( .5 + .5 * R.y ) - .045;
  return p + wob( p, uT ) * .035 * s;
}
vec3 breath( float a ) {
  float f = birth / uDur, s = a / life, press = smoothstep( -.1, .16, f ) * ( 1. - .5 * smoothstep( .8, 1., f ) );
  vec3 d = normalize( mix( uD0, uD1, f ) ), u = normalize( cross( d, vec3( 0., 1., 0. ) ) ), w = cross( u, d );
  float go = uL * ( .5 + .55 * R.x ) * press * ( 1. - exp( -3.6 * a ) ), an = R.y * 6.2832, rr = sqrt( R.z ) * ( .012 + .23 * go );
  vec3 p = mix( uM0, uM1, f ) + d * ( .07 + go ) + ( u * cos( an ) + w * sin( an ) ) * rr;
  p.y += a * a * .8;
  return p + wob( p * .8, uT * .8 ) * .13 * s;
}
vec3 ember( float a ) { vec3 p = breath( min( a, .7 ) ); p += wob( p, uT * .6 ) * .22 * a; p.y += .5 * a - .75 * a * a; return p; }
void main() {
  float k = aS.x, a, n, size, on = 0., heat, stretch = 1.5; vec3 p, q;
  if ( k < 2.5 ) {
    life = .3 + .2 * aS.z; float c = uT / life + aS.y; n = floor( c ); a = ( c - n ) * life; R = fract( vec3( aS.zw, aS.y * 7.3 ) + n * vec3( .379, .713, .137 ) );
    float lit = k < .5 ? uLit.x : k < 1.5 ? uLit.y : uLit.z, s = a / life;
    p = torch( a ); q = torch( a - .02 ); size = mix( .19, .05, s ) * ( .75 + .5 * R.y ) * ( .55 + .45 * lit ); on = min( lit, 1. ) * smoothstep( -.06, .08, s ) * ( 1. - s * s * .8 ); if ( lit < .02 ) size = 0.;
    heat = .84 - s * .72 - R.y * .14; stretch = 1.75;
  } else {
    bool e = k > 3.5; life = e ? .8 + .9 * aS.z : .62 + .42 * aS.z; n = floor( uTau / life - aS.y ); birth = ( n + aS.y ) * life; a = uTau - birth;
    R = fract( vec3( aS.zw, aS.y * 5.7 ) + n * vec3( .379, .713, .137 ) );
    float s = a / life; size = 0.;
    if ( uTau >= 0. && birth >= 0. && birth < uDur ) {
      if ( e ) { p = ember( a ); q = ember( a - .03 ); size = .034 * ( 1. - s * .7 ) * ( .6 + .8 * R.y ); heat = .72 - s * .3; on = 1. - s * s; stretch = 2.6; }
      else {
        p = breath( a ); q = breath( a - .03 ); float g = 1. - exp( -3.6 * a );
        size = ( .06 + .29 * uL * g * ( .55 + .45 * R.x ) ) * ( .72 + .56 * R.y ); heat = .98 - s * .88 - R.z * .3; on = smoothstep( 0., .05, a ) * ( 1. - smoothstep( .55, 1., s ) ); stretch = mix( 1.9, 1.15, g );
      }
    }
  }
  if ( size <= 0. ) { gl_Position = vec4( 2., 2., 2., 1. ); gl_PointSize = 0.; vC = vec4( 0. ); vR = vec2( 0., 1. ); return; }
  vec4 m = modelViewMatrix * vec4( p, 1. ), o = projectionMatrix * modelViewMatrix * vec4( q, 1. );
  gl_Position = projectionMatrix * m;
  vec2 v = ( gl_Position.xy / gl_Position.w - o.xy / o.w ) * vec2( projectionMatrix[1][1] / projectionMatrix[0][0], 1. ); float l = length( v );
  vR = l > 1e-5 && a > .03 ? v / l : vec2( 0., 1. );
  vC = vec4( heat, on, R.x, stretch );
  gl_PointSize = min( size * projectionMatrix[1][1] * uH / max( -m.z, .05 ), 900. );
}`;
const FIRE_FS = `
uniform float uT; varying vec4 vC; varying vec2 vR;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.; q.y = -q.y;
  vec2 p = vec2( q.x * vR.y - q.y * vR.x, dot( q, vR ) );
  float w = sin( p.y * 5. + vC.z * 21. - uT * 9. ) * .17 + sin( p.x * 6. + p.y * 3.4 + vC.z * 43. + uT * 5. ) * .13;   // mép lửa lượn
  float k = ( 1. - dot( q, q ) ) * clamp( 1.15 - length( vec2( ( p.x + w ) * vC.w, p.y ) ) + w * .6, 0., 1. );
  if ( k <= .004 ) discard;
  float h = clamp( vC.x - ( 1. - vC.y ) * .35 + ( k - .5 ) * .8, 0., 1. ), a = smoothstep( .0, .75, k ) * vC.y;
  vec3 c = mix( vec3( .10, .012, .004 ), vec3( .95, .085, .006 ), smoothstep( 0., .38, h ) );
  c = mix( c, vec3( 1.75, .4, .022 ), smoothstep( .34, .68, h ) ); c = mix( c, vec3( 2.7, 1.3, .2 ), smoothstep( .62, 1., h ) );
  gl_FragColor = vec4( c * a, 1. );   // nhân trước khi chỉnh màu thì chỗ mỏng ngả cam chứ không xám
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = a * .84;
}`;
/* Vừa cộng sáng vừa che nền một phần: lửa chồng nhiều lớp vẫn giữ màu cam, không cháy trắng */
const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

function makeFire() {
  const N = NT * 3 + NB + NE, g = new THREE.BufferGeometry(), s = new Float32Array(N * 4), r = rng(77); let o = 0;
  const put = (kind, n) => { for (let i = 0; i < n; i++, o += 4) { s[o] = kind; s[o + 1] = (i + r() * 0.8) / n; s[o + 2] = r(); s[o + 3] = r(); } };
  put(3, NB); put(4, NE); for (const k of [0, 1, 2]) put(k, NT);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4));
  const U = { uH: { value: 720 }, uT: { value: 0 }, uTau: { value: -1 }, uDur: { value: 1 }, uL: { value: 1 }, uLit: { value: V() }, uM0: { value: V() }, uM1: { value: V() }, uD0: { value: V(0, 0, 1) }, uD1: { value: V(0, 0, 1) }, uP: { value: new Float32Array(NH * 9) } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: FIRE_VS, fragmentShader: FIRE_FS, ...OVER })), v = new THREE.Vector2();
  m.frustumCulled = false; m.renderOrder = 6;
  m.onBeforeRender = R => { const t = R.getRenderTarget(); U.uH.value = t ? t.height : R.getDrawingBufferSize(v).y; };
  return { m, U, N };
}
/* Hai miếng vuông nằm trên đất: bóng dưới chân và quầng lửa hắt xuống */
function makeGround() {
  const g = new THREE.BufferGeometry(), c = [-1, -1, -1, 1, 1, -1, 1, 1], p = [];
  for (const k of [0, 1]) for (let i = 0; i < 4; i++) p.push(c[i * 2], k, c[i * 2 + 1]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
  const U = { uB: { value: new THREE.Vector4() }, uG: { value: new THREE.Vector4() } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, ...OVER,
    vertexShader: 'uniform vec4 uB, uG; varying vec3 vP; void main(){ vP=position; vec4 q=position.y<.5?uB:uG; gl_Position=projectionMatrix*viewMatrix*vec4(q.x+position.x*q.z,.033+position.y*.004,q.y+position.z*q.z,1.); }',
    fragmentShader: `uniform vec4 uB, uG; varying vec3 vP; void main(){ float k=1.-length(vP.xz); if(k<=0.) discard; bool g=vP.y>.5;
      gl_FragColor=vec4(vec3(1.,.36,.07)*uG.w*k*k,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor=g?vec4(gl_FragColor.rgb*smoothstep(0.,.5,k),0.):vec4(0.,0.,0.,k*uB.w); }`
  }));
  m.frustumCulled = false; m.renderOrder = 1; return { m, U };
}

/* ---------- Sân khấu ---------- */
export function createXiec(scene, { sfx, sayTo } = {}) {
  const ch = makeChar({ seed: 4242, gender: 'nam', shirt: '#f4f0e6', hair: 'vuot', hairColor: '#1f1719', pants: '#25212f', sandal: '#d23a2a', shorts: false, belly: 0, ria: true, specs: false, mouth: 'cuoi' });
  ch.sayY = 1.9; ch.blob.visible = false;
  let body = null; ch.root.traverse(o => { if (o.isSkinnedMesh) body = o; });
  const face = ch.head.children.find(o => o.isMesh), rim = ch.headMat.onBeforeCompile;
  const bodyMat = fireLit(ch.headMat.clone(), rim); bodyMat.side = THREE.DoubleSide; body.material = bodyMat; fireLit(ch.headMat, rim);

  const G = new THREE.Group(); G.visible = false; G.add(ch.root); scene.add(G);
  const cape = new THREE.Group(); cape.position.set(0, 0.3, -0.09); ch.spine.add(cape);
  const torch = [0, 1, 2].map(() => { const o = new THREE.Object3D(); ch.root.add(o); return o; }), I = () => new THREE.Matrix4();
  const gear = new THREE.SkinnedMesh(gearGeo(face.geometry, body.geometry), bodyMat); gear.frustumCulled = false;
  gear.bind(new THREE.Skeleton([ch.head, ch.spine, cape, ...torch], [I(), I(), I().makeTranslation(0, -0.3, 0.09), I(), I(), I()]), I()); G.add(gear);
  const fire = makeFire(), ground = makeGround(), U = fire.U; G.add(ground.m, fire.m);

  const Q = new Float32Array(17), hand = [V(), V()], hold = [V(), V()], dir = [V(), V()], pos = V(), tip = [V(), V(), V()], lit = [0, 0, 0], fL = V(), FWD = V();
  let ry = 0, hop = 0, wlk = 0, thankAt = -99, thankText = '', last = -1e9, showId = null, cue = 0, warmed = 0;

  const SP = { mode: 'stand', t: 0, ph: 0 };

  /* Vị trí tay lúc bắt (ngoài) và lúc ném (trong) */
  const JX = [0.37, 0.23], JY = 0.84, JZ = 0.3;
  function jugHand(h, ph, out) {
    const t = ph - J.t0, T = 2 * J.b; let u = (t - h * J.b) / T; u -= Math.floor(u);   // 0 = vừa ném xong
    const e = 1 - J.D / T, x = u < e ? mix(JX[1], JX[0], ease(u / e)) : mix(JX[0], JX[1], ease((u - e) / (1 - e)));
    return out.set(side(h) * x, JY + (u < e ? 0 : -0.07 * Math.sin(Math.PI * (u - e) / (1 - e))) + 0.03 * Math.cos(u * TAU), JZ);
  }
  const jugW = ph => ease((ph - J.t0 + 0.45) / 0.4) * (1 - ease((ph - J_END - 0.5) / 0.35));
  const spin = ph => { const u = sat((ph - 8.75) / 5.1), r = 0.14; return 7 * TAU * (u < r ? u * u / (2 * r) : u > 1 - r ? 1 - r - (1 - u) * (1 - u) / (2 * r) : u - r / 2) / (1 - r); };   // vào ra êm, chẵn vòng
  const quiet = ph => ph > 4.6 && ph < 42.9 && !(ph > 7.6 && ph < 20) && !BREATH.some(b => ph > b.t - 1.1 && ph < b.t + b.d + 0.8);

  /* Đặt cả người theo giây ph của màn diễn. tk: số giây từ lúc có người cho tiền */
  function pose(ph, st, tk) {
    let n = 0; while (n + 1 < TRACK.length && TRACK[n + 1].t <= ph) n++;
    const B = TRACK[n], A = TRACK[n ? n - 1 : 0], u = sat((ph - B.t) / B.d), w = ease(u); for (let i = 0; i < 17; i++) Q[i] = mix(A.p[i], B.p[i], w);
    ry = mix(A.ry, B.ry, w); hop = B.hop * Math.sin(Math.PI * u);
    const gone = ph > 30 ? sat((ph - WALK_OUT[0]) / (WALK_OUT[1] - WALK_OUT[0])) : 1 - sat((ph - WALK_IN[0]) / (WALK_IN[1] - WALK_IN[0]));
    wlk = gone > 0 && gone < 1 ? Math.min(1, ease((ph > 30 ? ph - WALK_OUT[0] : WALK_IN[1] - ph) / 0.35)) : 0;
    const grow = ease(Math.min(ph, XIEC.show - ph) / 0.35);   // hiện ra và biến đi êm ở mép đường
    ch.root.position.set(mix(XIEC.x, IN[0], gone), hop, mix(XIEC.z, IN[1], gone)); ch.root.rotation.y = ry; ch.root.scale.setScalar(Math.max(0.01, grow));

    // chân và nhịp người
    SP.mode = wlk > 0 ? 'walk' : 'stand'; SP.t = ph; SP.ph = gone * WAY * 7; setPose(ch, SP); const T = ch.T; let sway = wlk ? Math.sin(gone * WAY * 8.75) : 0;
    T.thL *= wlk || 1; T.thR *= wlk || 1; T.shnL *= wlk || 1; T.shnR *= wlk || 1; if (wlk) T.py = mix(0.56, T.py, wlk);
    let crouch = Q[15], sp = Q[12], hx = Q[13], hz = 0;
    const jw = jugW(ph), pw = ease((ph - 8.6) / 0.3) * (1 - ease((ph - 13.85) / 0.2)), sa = spin(ph);
    if (pw > 0) { T.spy += Math.sin(sa * 0.5) * 0.14 * pw; crouch += (0.12 + 0.12 * Math.cos(sa)) * pw; hz += Math.sin(sa * 0.5) * 0.06 * pw; }
    if (jw > 0) { const s = Math.sin((ph - J.t0) / J.b * Math.PI); T.spz += s * 0.035 * jw; crouch += 0.1 * s * s * jw; T.hy += s * 0.12 * jw; }
    if (ph > 34.95 && ph < 36.75) { const c = (ph - 34.95) / 0.6 % 1, m = 1 - ease((ph - 36.25) / 0.45), s = m * Math.sin(Math.PI * Math.min(1, c * 1.8)); Q[1] += 0.3 * s; Q[4] += 0.3 * s; crouch += 0.3 * m * ease((ph - 34.95) / 0.1) * (1 - s); hx -= 0.1 * s; }   // đếm một, hai, ba
    for (const b of BREATH) { const q = ph - b.t; if (q > 0 && q < b.d) { sp += Math.sin(ph * 47) * 0.012; crouch += 0.06 * Math.sin(ph * 39); } }
    let wave = ph > 42.4 && ph < 45.6 ? ease((ph - 42.4) / 0.4) * (1 - ease((ph - 45.2) / 0.4)) : 0;
    if (tk >= 0 && tk < 3.2 && quiet(ph)) { sp += 0.42 * ease(tk / 0.35) * (1 - ease((tk - 1.05) / 0.4)); wave = Math.max(wave, ease((tk - 1.3) / 0.35) * (1 - ease((tk - 2.8) / 0.4))); ch.happy = true; }
    ch.happy = ch.happy || Q[16] > 0.5 || wave > 0.4;
    T.sp += sp; T.hx += hx; T.hz += hz - T.spz * 0.5; T.spz += Q[14];
    if (crouch > 0) { const a = Math.min(0.85, Math.sqrt(crouch * 0.42)); T.py -= 0.48 * (1 - Math.cos(a)); T.thL -= a; T.thR -= a; T.shnL += 2 * a; T.shnR += 2 * a; T.legSpread += 0.12 * crouch; }

    // tay và hướng đuốc
    _q.setFromEuler(_e.set(T.sp, T.spy, T.spz)); _qi.copy(_q).invert();
    for (let i = 0; i < 2; i++) {
      const s = side(i), H = hold[i].set(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]), d = dir[i].set(Q[6 + i * 3], Q[7 + i * 3], Q[8 + i * 3]).normalize();
      if (wlk) { H.z += sway * s * 0.07 * wlk; H.y += Math.abs(sway) * 0.02; }
      if (pw > 0) { const x = Math.sin(sa), y = Math.cos(sa); d.lerp(_u.set(s * x, y, 0.12 + 0.55 * Math.max(0, -x)), pw).normalize(); H.x -= s * x * 0.03 * pw; H.y -= y * 0.04 * pw; }
      if (jw > 0) { H.lerp(jugHand(i, ph, _u), jw); d.lerp(_u.set(s * Math.sin(TILT), Math.cos(TILT), 0.12), jw).normalize(); }
      if (!i && wave > 0) { const x = Math.sin(st * 8); H.lerp(_u.set(0.4 + x * 0.03, 1.1, 0.12), wave); d.lerp(_u.set(0.55 + x * 0.35, 0.85, 0.1), wave).normalize(); }
      reach(T, i, H.x, H.y, H.z, hand[i]);
    }
    cape.rotation.x = 0.1 + 0.42 * wlk + hop * 4 + Math.sin(ph * 2.3) * 0.05 + (pw + jw) * 0.05 * Math.sin(ph * 7) + Math.max(0, T.sp) * -0.35; cape.rotation.z = Math.sin(ph * 1.7) * 0.05 + sway * 0.12;
    for (const b of BREATH) { const q = ph - b.t; if (q > 0 && q < b.d + 0.6) cape.rotation.x += (0.4 + 0.12 * Math.sin(ph * 21)) * ease(q / 0.2) * (1 - ease((q - b.d) / 0.6)); }   // sức phun hất tung áo choàng
  }

  const BACK = [0.17, 0.62, -0.27];
  const grip = (o, h) => { o.position.copy(hand[h]); o.quaternion.setFromUnitVectors(UP, dir[h]); };
  const slot = (o, T) => { o.position.set(BACK[0], BACK[1] - 0.58, BACK[2]).applyQuaternion(_q); o.position.y += T.py + 0.02; o.quaternion.copy(_q).multiply(_qa.setFromAxisAngle(_u.set(0, 0, 1), 1.05)); };   // giắt sau lưng
  /* Bay từ tay này sang tay kia, xoay đúng một vòng. Đường bay tính cho tâm cây đuốc.
     over = 1: từ sau lưng vọt ra trước, -1: từ trước về lưng → chỉ băng qua lúc đã cao hơn đầu */
  function fly(o, x0, y0, z0, x1, y1, z1, t, F, a0, a1, over = 0) {
    const u = t / F, a = mix(a0, a1, u), s = Math.sin(a), c = Math.cos(a), cx = mix(x0 + Math.sin(a0) * HALF, x1 + Math.sin(a1) * HALF, u), cy = mix(y0 + Math.cos(a0) * HALF, y1 + Math.cos(a1) * HALF, u) + G9 / 2 * t * (F - t);
    const v = over < 0 ? 1 - u : u, zk = ease((v - 0.27) / 0.46);
    o.position.set(cx - s * HALF, cy - c * HALF, over ? mix(BACK[2], JZ, zk) - 0.2 * Math.sin(Math.PI * Math.min(1, v / 0.6)) : mix(z0, z1, u) + 0.07 * Math.sin(Math.PI * u)); o.quaternion.setFromAxisAngle(_u.set(0, 0, 1), -a);
  }
  function torches(ph) {
    const t = ph - J.t0, T = ch.T, UPF = J.F, y = JY + 0.03;
    for (let j = 0; j < 3; j++) {
      const o = torch[j], k = Math.floor((t / J.b - j) / 3) * 3 + j;   // lượt ném gần nhất của cây j
      if (k < 0 || t < 0) {
        const c = 2 * J.b - J.D - t;   // cây thứ ba: hất từ sau lưng qua đầu, còn c giây thì tới tay trái
        if (j < 2) grip(o, j); else if (c > 1.0) slot(o, T); else if (c > 0) fly(o, BACK[0], BACK[1], 0, JX[0], y, 0, 1.0 - c, 1.0, -1.05, TILT + TAU, 1); else grip(o, 0);
      } else {
        const m = Math.min(k, J.n - 3 + j), h = m % 2, s = side(h), q = t - m * J.b;
        if (j === 2 && m === J.n - 1) { if (q < 1.0) fly(o, s * JX[1], y, 0, BACK[0], BACK[1], 0, q, 1.0, s * TILT, -1.05 - TAU, -1); else slot(o, T); }
        else if (q < UPF) fly(o, s * JX[1], y, JZ, -s * JX[0], y, JZ, q, UPF, s * TILT, -s * TILT - s * TAU); else grip(o, 1 - h);
      }
    }
  }
  const burn = (ph, a, b) => { const q = ph - a; return ph < a || ph > b + 0.45 ? 0 : (ease(q / 0.12) + 0.9 * Math.sin(Math.PI * sat(q / 0.55))) * (1 - ease((ph - b) / 0.45)); };   // bùng lên lúc bén lửa

  /* Miệng ở đâu, luồng lửa đi hướng nào: tính một lần cho mỗi cú phun */
  const mouth = (ph, out) => { pose(ph, 0, -1); ch.update(9, 1e6); ch.root.updateMatrixWorld(true); return out.set(0, 0.036, 0.112).applyMatrix4(ch.head.matrixWorld); };
  for (const b of BREATH) { const aim = a => V(Math.sin(ry) * Math.cos(a), Math.sin(a), Math.cos(ry) * Math.cos(a)); b.m0 = mouth(b.t + 0.12, V()); b.d0 = aim(b.a); b.m1 = mouth(b.t + b.d, V()); b.d1 = aim(b.b); }

  /* Vết đầu đuốc vừa đi qua, để ngọn lửa kéo đuôi theo đường quay */
  const NR = 48, rT = new Float64Array(NR), rP = new Float32Array(NR * 9); let rn = 0;
  function trail(ph, fresh) {
    if (fresh) rn = 0;
    if (!rn || ph - rT[(rn - 1) % NR] > 0.013) { const i = rn++ % NR; rT[i] = ph; for (let j = 0; j < 3; j++) tip[j].toArray(rP, i * 9 + j * 3); }
    const lo = Math.max(0, rn - NR), O = U.uP.value; let i = rn - 1, t1 = ph, p1 = -1;   // đi lùi từ hiện tại
    for (let k = 0; k < NH; k++) {
      const want = ph - k * STEP;
      while (i > lo && rT[i % NR] > want) { t1 = rT[i % NR]; p1 = i % NR; i--; }
      const a = i % NR, w = rT[a] >= want || t1 <= rT[a] ? 0 : Math.min(1, (want - rT[a]) / (t1 - rT[a]));
      for (let c = 0; c < 9; c++) { const v1 = p1 < 0 ? tip[(c / 3) | 0].getComponent(c % 3) : rP[p1 * 9 + c]; O[((c / 3) | 0) * NH * 3 + k * 3 + c % 3] = mix(rP[a * 9 + c], v1, w); }
    }
  }

  function off() { G.visible = false; sayTo?.(ch, null); }
  function update(dt, st, t, me) {
    const ph = xiecPhase(st), id = Math.floor(st / XIEC.period), jump = Math.abs(st - last) > 0.6; last = st;
    if (id !== showId) { showId = id; cue = 0; }
    if (ph >= XIEC.show) {
      if (G.visible) off();
      // khung hình đầu tiên: vẽ một lần thật nhỏ để máy dịch sẵn shader, lúc diễn khỏi khựng
      if (!warmed) { warmed = 1; G.visible = true; G.position.y = -40; body.frustumCulled = face.frustumCulled = false; U.uTau.value = -1; U.uLit.value.setScalar(0); }
      return;
    }
    warmed = 1; if (G.position.y) G.position.y = 0; body.frustumCulled = face.frustumCulled = true;
    const fresh = !G.visible || jump; G.visible = true;

    const tk = st - thankAt;
    pose(ph, st, tk); ch.update(Math.max(dt, 1e-3), 1e6); torches(ph);   // thế người tính thẳng theo giờ nên không cần làm mượt
    const base = burn(ph, 8.2, SNUFF); lit[0] = lit[1] = base; lit[2] = burn(ph, J.t0 - 0.35, J_END + 0.75);
    const c = Math.cos(ry), s = Math.sin(ry), P = ch.root.position; fL.set(0, 0, 0); let sum = 0;
    for (let j = 0; j < 3; j++) {
      const p = tip[j].set(0, TIP, 0).applyQuaternion(torch[j].quaternion).add(torch[j].position), x = p.x; p.x = x * c + p.z * s; p.z = p.z * c - x * s; p.add(P);
      const w = Math.min(lit[j], 1); fL.addScaledVector(p, w); sum += w;
    }
    U.uT.value = ph; U.uLit.value.set(lit[0], lit[1], lit[2]); trail(ph, fresh);

    // luồng phun
    let b = null; for (const q of BREATH) if (ph >= q.t && ph < q.t + q.d + 1.9) b = q;
    let I = 0; const flick = 0.86 + 0.1 * Math.sin(ph * 23) * Math.sin(ph * 31 + 1) + 0.06 * Math.sin(ph * 47);
    if (b) { const q = ph - b.t; U.uTau.value = q; U.uDur.value = b.d; U.uL.value = b.L; U.uM0.value.copy(b.m0); U.uM1.value.copy(b.m1); U.uD0.value.copy(b.d0); U.uD1.value.copy(b.d1); I = ease(q / 0.16) * (1 - ease((q - b.d) / 0.75)) * b.L / 2.6; } else U.uTau.value = -1;

    // ánh lửa hắt lên người và xuống đất
    if (sum > 0) fL.multiplyScalar(1 / sum); else fL.copy(P).setY(1);
    const torchI = Math.min(1.6, 0.5 * sum + 0.4 * Math.max(0, base - 1)); let gx = P.x, gz = P.z, gr = 1.9, gi = 0.26 * torchI;
    if (I > 0) { FWD.copy(b.d0).lerp(b.d1, sat((ph - b.t) / b.d)); const k = I / (I + 0.25 * torchI); pos.copy(b.m0).addScaledVector(FWD, 0.75); fL.lerp(pos, k); gx = mix(gx, P.x + FWD.x * b.L * 0.5, k); gz = mix(gz, P.z + FWD.z * b.L * 0.5, k); gr = mix(gr, 1.6 + b.L * 0.95, k); gi += 0.52 * I; }
    uFire.value.set(fL.x, fL.y, fL.z, (0.34 * torchI + 2.6 * I) * flick);
    ground.U.uG.value.set(gx, gz, gr, gi * flick); ground.U.uB.value.set(P.x, P.z, 0.475 * (1 - hop), 0.62 * ch.root.scale.x);

    // lời rao
    if (tk >= 0 && tk < 3) sayTo?.(ch, thankText); else { let i = SAY.length - 1; while (i >= 0 && SAY[i][0] > ph) i--; sayTo?.(ch, i < 0 ? null : SAY[i][1]); }

    // tiếng: mỗi mốc kêu một lần; vào trễ thì bỏ qua mốc cũ
    while (cue < CUES.length && ph >= CUES[cue][0]) {
      const q = CUES[cue++]; if (ph - q[0] > 0.5 || !me || !sfx) continue;
      const v = Math.max(0, 1 - Math.hypot(me.x - P.x, me.z - P.z) / 22) * q[2]; if (v <= 0) continue;
      if (q[1] === 'fire') sfx.fire?.(v, q[3]); else sfx.cheer?.(v);
    }
  }

  return {
    update, char: ch,
    active: st => xiecPhase(st) < XIEC.show,
    thank(name, st) { if (xiecPhase(st) >= XIEC.show) return; thankAt = st; thankText = `Dạ con cảm ơn ${name} nhiều nha!`; }
  };
}
