import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/* Hậu kỳ gọn cho GPU tích hợp: bộ đệm màu 32 bit (R11G11B10) thay vì 64 bit, và một lượt cuối làm luôn cả
   chỉnh màu lẫn khử răng cưa (kiểu FXAA rút gọn) thay cho hai lượt riêng. */
const FINAL = {
  uniforms: { tDiffuse: { value: null }, px: { value: new THREE.Vector2() } },
  defines: { AA: 1 },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  // lượt này luôn vẽ thẳng ra màn hình nên three.js đã chèn sẵn toneMapping() và linearToOutputTexel()
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 px; varying vec2 vUv;
    vec3 S( vec2 o ) { return linearToOutputTexel( vec4( toneMapping( texture2D( tDiffuse, vUv + o * px ).rgb ), 1.0 ) ).rgb; }
    float L( vec3 c ) { return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }
    void main() {
      vec3 c = S( vec2( 0.0 ) );
      #ifdef AA
      float m = L( c ), a = L( S( vec2( -1.0, -1.0 ) ) ), b = L( S( vec2( 1.0, -1.0 ) ) ), d = L( S( vec2( -1.0, 1.0 ) ) ), e = L( S( vec2( 1.0, 1.0 ) ) );
      float lo = min( m, min( min( a, b ), min( d, e ) ) ), hi = max( m, max( max( a, b ), max( d, e ) ) );
      if ( hi - lo > max( 0.035, hi * 0.11 ) ) {
        vec2 dir = vec2( d + e - a - b, a + d - b - e );
        dir = clamp( dir / ( min( abs( dir.x ), abs( dir.y ) ) + max( ( a + b + d + e ) * 0.03125, 0.0078 ) ), -8.0, 8.0 );
        vec3 A = 0.5 * ( S( dir * -0.16667 ) + S( dir * 0.16667 ) ), B = A * 0.5 + 0.25 * ( S( dir * -0.5 ) + S( dir * 0.5 ) );
        float lb = L( B ); c = lb < lo || lb > hi ? A : B;
      }
      #endif
      gl_FragColor = vec4( c, 1.0 );
    }`
};

export function makePost(renderer, scene, camera, w, h) {
  const small = renderer.extensions.has('EXT_color_buffer_float');
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w, h, small ? { type: THREE.HalfFloatType, format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' } : { type: THREE.HalfFloatType }));
  // chỉ đèn thật sự phát sáng (>1) mới loé, chữ và bong bóng chat thì không
  const bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.55, 0.65, 1.02), last = new ShaderPass(FINAL);
  // một điểm ảnh hỏng (NaN) mà lọt vào bloom thì loang đen cả màn hình → chặn ngay cửa
  const hp = bloom.materialHighPassFilter, read = /vec4 texel = texture2D\(\s*tDiffuse,\s*vUv\s*\);/;
  if (read.test(hp.fragmentShader)) hp.fragmentShader = hp.fragmentShader.replace(read, '$& if ( ! ( texel.r + texel.g + texel.b < 1e4 ) ) texel = vec4( 0.0, 0.0, 0.0, 1.0 );'); else console.warn('Bloom đổi mã, chưa chặn được điểm ảnh hỏng');
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(last);
  return {
    composer, bloom,
    resize(w, h, pr, msaa) {
      for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.samples = msaa ? 4 : 0; rt.dispose(); }
      composer.setPixelRatio(pr); composer.setSize(w, h);
      bloom.setSize(w * pr / 2, h * pr / 2);   // bloom mờ sẵn, nửa độ phân giải là đủ
      last.uniforms.px.value.set(1 / (w * pr), 1 / (h * pr));
      const aa = msaa ? undefined : 1; if (last.material.defines.AA !== aa) { if (aa) last.material.defines.AA = 1; else delete last.material.defines.AA; last.material.needsUpdate = true; }
    }
  };
}
