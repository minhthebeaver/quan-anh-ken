import * as THREE from 'three';

/* Ánh sáng đêm: trăng xanh lạnh làm nền, đèn vàng toả cục bộ.
   Toàn bộ đèn nhỏ (đèn bàn, dây đèn, lồng đèn, biển hiệu) được cộng sẵn một lần vào "bản đồ ánh sáng"
   nhìn từ trên xuống, nên shader chỉ đọc 2 texture dù có bao nhiêu đèn. Phải import trước khi dựng vật liệu. */
const X0 = -32, Z0 = -21, WX = 68, WZ = 39, NX = 408, NZ = 234, H0 = 0.7;
const uPool = { value: null }, uPoolDir = { value: null }, uAmb = { value: null };
const GAIN = 0.3;

const PARS = `
uniform sampler2D uPool; uniform sampler2D uPoolDir; uniform sampler2D uAmb;
// ánh sáng nền theo 6 hướng (đo sẵn từ môi trường), thay cho việc tra bản đồ môi trường rất tốn ở từng điểm ảnh
vec3 ambCube( vec3 n ) {
  vec3 q = n * n; ivec3 s = ivec3( step( n, vec3( 0.0 ) ) );
  return q.x * texelFetch( uAmb, ivec2( s.x, 0 ), 0 ).rgb + q.y * texelFetch( uAmb, ivec2( 2 + s.y, 0 ), 0 ).rgb + q.z * texelFetch( uAmb, ivec2( 4 + s.z, 0 ), 0 ).rgb;
}
`;
/* Mặt nhám thì phản chiếu cũng chỉ là một mảng màu mờ → dùng luôn 6 hướng; mặt bóng (sàn ướt, inox) vẫn soi thật */
const ENV = THREE.ShaderChunk.envmap_physical_pars_fragment
  .replace('textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 )', 'vec4( ambCube( worldNormal ), 1.0 )')
  .replace('textureCubeUV( envMap, envMapRotation * reflectVec, roughness )', 'roughness > 0.7 ? vec4( ambCube( reflectVec ), 1.0 ) : textureCubeUV( envMap, envMapRotation * reflectVec, roughness )');
const APPLY = `#include <lights_fragment_end>
{
  #ifdef USE_FOG
  vec3 mW = vFogW;
  #else
  vec3 mW = cameraPosition - vViewPosition * mat3( viewMatrix );
  #endif
  vec3 mN = normalize( normal * mat3( viewMatrix ) );
  vec2 mUv = ( mW.xz - vec2( ${X0.toFixed(1)}, ${Z0.toFixed(1)} ) ) / vec2( ${WX.toFixed(1)}, ${WZ.toFixed(1)} );
  vec3 mC = texture2D( uPool, mUv ).rgb * ( 1.0 - smoothstep( 3.4, 9.0, mW.y ) );
  vec3 mD = texture2D( uPoolDir, mUv ).xyz;
  mD.y *= clamp( ( 3.3 - mW.y ) / 2.6, -0.5, 1.0 );
  vec3 mL = normalize( mD + vec3( 0.0, 0.001, 0.0 ) );
  float mK = clamp( dot( mN, mL ) * 0.8 + 0.2, 0.0, 1.0 );
  reflectedLight.directDiffuse += mC * mK * material.diffuseColor;
  if ( material.roughness < 0.86 ) {
  vec3 mV = normalize( vViewPosition ) * mat3( viewMatrix );
  float mS = exp2( 9.0 * ( 1.0 - material.roughness ) + 1.0 );
  reflectedLight.directSpecular += mC * mK * material.specularColor * pow( max( dot( mN, normalize( mL + mV ) ), 0.0 ), mS ) * ( mS + 4.0 ) * 0.12;
  }
}`;
export function litByPool(s) {
  s.uniforms.uPool = uPool; s.uniforms.uPoolDir = uPoolDir; s.uniforms.uAmb = uAmb;
  s.fragmentShader = PARS + s.fragmentShader.replace('#include <lights_fragment_end>', APPLY).replace('#include <envmap_physical_pars_fragment>', ENV);
}
THREE.MeshStandardMaterial.prototype.onBeforeCompile = litByPool;

/* Chỉnh màu kiểu phim: vùng tối ngả xanh, vùng sáng ngả vàng. Gắn vào hàm tone mapping nên bản SD trên điện thoại cũng có. */
const C = THREE.ShaderChunk;
{
  const src = C.tonemapping_pars_fragment, at = src.indexOf('vec3 ACESFilmicToneMapping'), key = 'return saturate( color );', p = src.indexOf(key, at);
  if (at > 0 && p > at) C.tonemapping_pars_fragment = src.slice(0, p) + `
    color = saturate( color );
    float gL = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    color *= mix( vec3( 0.86, 0.98, 1.22 ), vec3( 1.06, 1.0, 0.93 ), smoothstep( 0.02, 0.4, gL ) );
    color = mix( vec3( gL ), color, 1.06 );
    return saturate( color );` + src.slice(p + key.length);
}

/* Sương đêm: dày dần theo khoảng cách, đọng thấp và nhiều hơn ngoài đường */
C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogW;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogW = cameraPosition + mvPosition.xyz * mat3( viewMatrix );\n#endif';
C.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW; uniform float fogNear; uniform float fogFar;\n#endif';
C.fog_fragment = `#ifdef USE_FOG
  float fogStreet = smoothstep( 1.0, -13.0, vFogW.z );
  float fogLow = exp( - max( vFogW.y, 0.0 ) * 0.28 );
  float fogFactor = 1.0 - exp( - max( vFogDepth - fogNear, 0.0 ) * ( 0.007 + 0.03 * fogLow * fogStreet ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, min( fogFactor, 0.82 ) );
#endif`;

/* Bóng đèn / quầng sáng ở sát ống kính thì thu nhỏ lại, khỏi loá kín màn hình */
export function shrinkNear(m) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', m.isPointsMaterial
      ? '#include <project_vertex>\n float nearK = smoothstep( 0.5, 3.5, - mvPosition.z );'
      : 'vec4 cV = modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); transformed *= smoothstep( 0.4, 3.0, - cV.z );\n#include <project_vertex>');
    if (m.isPointsMaterial) s.vertexShader = s.vertexShader.replace('#include <logdepthbuf_vertex>', 'gl_PointSize *= nearK;\n#include <logdepthbuf_vertex>');
  };
  m.customProgramCacheKey = () => 'near' + m.type;
  return m;
}

/* Đo ánh sáng nền theo 6 hướng ±x ±y ±z từ môi trường vừa chụp, cất vào ảnh 6×1 */
const ambRT = new THREE.WebGLRenderTarget(6, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
export function measureAmbient(renderer, env) {
  const h = env.image.height, mip = Math.log2(h) - 2;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { envMap: { value: env } }, depthTest: false, depthWrite: false, toneMapped: false,
    defines: { ENVMAP_TYPE_CUBE_UV: '', CUBEUV_TEXEL_WIDTH: 1 / (3 * Math.max(2 ** mip, 112)), CUBEUV_TEXEL_HEIGHT: 1 / h, CUBEUV_MAX_MIP: mip.toFixed(1) },
    vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: 'uniform sampler2D envMap;\n#include <common>\n#include <cube_uv_reflection_fragment>\nvoid main(){ int i=int(gl_FragCoord.x); float s=i%2==0?1.:-1.; vec3 d=i<2?vec3(s,0.,0.):i<4?vec3(0.,s,0.):vec3(0.,0.,s); gl_FragColor=vec4(textureCubeUV(envMap,d,1.).rgb,1.); }'
  }));
  const old = renderer.getRenderTarget(); renderer.setRenderTarget(ambRT); renderer.render(quad, new THREE.Camera()); renderer.setRenderTarget(old);
  quad.geometry.dispose(); quad.material.dispose(); uAmb.value = ambRT.texture;
}

/* lamps: [x, y, z, màu, cường độ, bán kính] */
export function buildPool(lamps) {
  const col = new Uint16Array(NX * NZ * 4), dir = new Uint16Array(NX * NZ * 4), hf = THREE.DataUtils.toHalfFloat;
  const acc = new Float32Array(NX * NZ * 6), c = new THREE.Color();
  for (const [x, y, z, color, power, range] of lamps) {
    c.set(color); const lum = 0.3 * c.r + 0.6 * c.g + 0.1 * c.b, dy = y - H0;
    const i0 = Math.max(0, Math.floor((x - range - X0) / WX * NX)), i1 = Math.min(NX - 1, Math.ceil((x + range - X0) / WX * NX));
    const j0 = Math.max(0, Math.floor((z - range - Z0) / WZ * NZ)), j1 = Math.min(NZ - 1, Math.ceil((z + range - Z0) / WZ * NZ));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = x - (X0 + (i + 0.5) / NX * WX), dz = z - (Z0 + (j + 0.5) / NZ * WZ), h2 = dx * dx + dz * dz;
      if (h2 > range * range) continue;
      const d2 = h2 + dy * dy, d = Math.sqrt(d2), f = 1 - h2 / (range * range), e = GAIN * power * f * f / (d2 + 0.5), k = (j * NX + i) * 6, w = e * lum;
      acc[k] += e * c.r; acc[k + 1] += e * c.g; acc[k + 2] += e * c.b;
      acc[k + 3] += w * dx / d; acc[k + 4] += w * dy / d; acc[k + 5] += w * dz / d;
    }
  }
  for (let n = 0; n < NX * NZ; n++) {
    const a = n * 6, b = n * 4, l = Math.hypot(acc[a + 3], acc[a + 4], acc[a + 5]) || 1;
    for (let q = 0; q < 3; q++) { col[b + q] = hf(acc[a + q]); dir[b + q] = hf(acc[a + 3 + q] / l); }
    if (l === 1 && !acc[a + 4]) dir[b + 1] = hf(1);
    col[b + 3] = dir[b + 3] = hf(1);
  }
  const tex = d => { const t = new THREE.DataTexture(d, NX, NZ, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  uPool.value = tex(col); uPoolDir.value = tex(dir);
}
