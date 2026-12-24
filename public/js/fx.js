import * as THREE from 'three';
import './mood.js';   // công thức sương phải được vá trước

/* Gộp các thứ phát sáng nhỏ lẻ (quầng đèn, khói, vệt sáng trên đất, ly trên tay) để cả nhóm chỉ tốn 1 lệnh vẽ. */

/* Đám hạt tròn mềm: mỗi hạt có vị trí, cỡ (mét), màu và độ đậm riêng. Hạt cỡ 0 thì không vẽ. */
export function dotCloud(n, { add = true } = {}) {
  const g = new THREE.BufferGeometry(), at = (k, s) => { const a = new THREE.BufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
  const pos = at('position', 3), col = at('aCol', 4), size = at('aSize', 1), uH = { value: 720 };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uH }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: 'attribute vec4 aCol; attribute float aSize; uniform float uH; varying vec4 vC; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; vC=aCol; gl_PointSize=aSize<=0.?0.:min(aSize*projectionMatrix[1][1]*uH*.5/max(-p.z,.05),900.); if(aSize<=0.) gl_Position=vec4(2.,2.,2.,1.); }',
    fragmentShader: 'varying vec4 vC; void main(){ float k=1.-2.*length(gl_PointCoord-.5); if(k<=0.) discard; gl_FragColor=vec4(vC.rgb*' + (add ? 'pow(k,2.2)' : '1.') + ',vC.a*k);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }'
  }));
  m.frustumCulled = false;
  const v = new THREE.Vector2();
  m.onBeforeRender = r => { const t = r.getRenderTarget(); uH.value = t ? t.height : r.getDrawingBufferSize(v).y; };
  const c = new THREE.Color();
  return {
    mesh: m, n,
    color(i, css, a = 1) { c.set(css); col.setXYZW(i, c.r, c.g, c.b, a); col.needsUpdate = true; },
    alpha(i, a) { col.setW(i, a); col.needsUpdate = true; },
    set(i, x, y, z, s) { pos.setXYZ(i, x, y, z); size.setX(i, s); pos.needsUpdate = size.needsUpdate = true; }
  };
}

/* Vệt sáng nằm trên đất. Ghi trước bằng add(), xong gọi build(). Trả về chỉ số để dời vệt đang chạy theo xe. */
export function groundGlow() {
  const list = [], dummy = new THREE.Object3D(); let mesh = null;
  const put = (i, x, y, z, w, d, ry = 0) => { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(w, 1, d); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); };
  return {
    add(css, x, y, z, w, d) { list.push([css, x, y, z, w, d]); return list.length - 1; },
    move(i, x, y, z, ry) { const q = list[i]; put(i, x, y, z, q[4], q[5], ry); mesh.instanceMatrix.needsUpdate = true; },
    build(map) {
      const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      // sương làm vệt sáng nhạt đi, không cộng thêm màu sương
      m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace(/gl_FragColor\.rgb = mix\([^;]*;/, 'gl_FragColor.rgb *= 1.0 - min( fogFactor, 0.82 );')); };
      m.customProgramCacheKey = () => 'ground';
      mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m, list.length);
      const c = new THREE.Color();
      list.forEach(([css, x, y, z, w, d], i) => { const q = css.match(/[\d.]+/g).map(Number); c.setRGB(q[0] / 255, q[1] / 255, q[2] / 255, THREE.SRGBColorSpace).multiplyScalar(q[3] ?? 1); mesh.setColorAt(i, c); put(i, x, y, z, w, d); });
      mesh.frustumCulled = false; return mesh;
    }
  };
}

/* Vật cầm tay giống hệt nhau (ly bia, ly trà đá): mỗi loại vẽ 1 lần cho tất cả mọi người.
   make() trả về một khung rỗng gắn vào tay; vị trí thật được chép sang lúc vẽ. */
export function handheld(max = 96) {
  const kinds = new Map();
  const inScene = (o, scene) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };
  return {
    make(kind, geo, mat) {
      let K = kinds.get(kind);
      if (!K) { const m = new THREE.InstancedMesh(geo, mat, max); m.count = 0; m.frustumCulled = false; kinds.set(kind, K = { m, set: new Set() }); }
      const o = new THREE.Object3D(); o.userData.miss = 0; K.set.add(o); return o;
    },
    /* Gọi trong scene.onBeforeRender: lúc này ma trận của mọi người đã tính xong */
    sync(scene) {
      for (const { m, set } of kinds.values()) {
        if (!m.parent) scene.add(m);
        let n = 0;
        for (const o of set) {
          if (inScene(o, scene)) { o.userData.miss = 0; if (n < max) m.setMatrixAt(n++, o.matrixWorld); }
          else if (++o.userData.miss > 900) set.delete(o);   // người đã rời quán
        }
        m.count = n; m.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
