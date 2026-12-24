// Pháo giấy và độ "cháy" của đèn sân khấu ở tiệc UI Say Say: nổ khi anh Ken cụng ly mở màn hoặc cả bàn tiệc dzô trúng nhịp
import * as THREE from 'three';
import { PARTY } from './shared.js';
import { hash } from './util.js';

export function createParty(scene, { light }) {
  const P = { hype: 0 }; let at = -99;
  /* Pháo giấy: cả đợt nổ tính trong shader, lúc thường không vẽ */
  const n = light ? 130 : 260, a = new Float32Array(n * 4), c = new Float32Array(n * 3), col = new THREE.Color(), CO = ['#35e6ff', '#ff70d0', '#fff2a8', '#8a6aff', '#ffffff'];
  for (let i = 0; i < n; i++) { a.set([hash(i, 1), hash(i, 2), hash(i, 3), hash(i, 4)], i * 4); col.set(CO[i % 5]).toArray(c, i * 3); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); cg.setAttribute('aS', new THREE.BufferAttribute(a, 4)); cg.setAttribute('aC', new THREE.BufferAttribute(c, 3));
  const uT = { value: 0 }, uH = { value: 720 }, conf = new THREE.Points(cg, new THREE.ShaderMaterial({ uniforms: { uT, uH }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aS; attribute vec3 aC; uniform float uT,uH; varying vec3 vC; varying float vA; void main(){ float s=aS.x<.5?-1.:1.; float t=uT-aS.y*.35; float up=4.2+aS.z*3.2, k=min(t,1.1), y=1.2+up*k-2.9*k*k-max(t-1.1,0.)*(.55+aS.w*.4);
      vec3 p=vec3(${PARTY.x.toFixed(2)}+s*5.2-s*(.6+aS.w*5.6)*(1.-exp(-t*1.9)), y, 15.4-(1.+aS.z*7.5)*(1.-exp(-t*1.5))); p.x+=sin(t*3.+aS.w*40.)*.12; vC=aC*(.55+.45*abs(sin(t*9.+aS.x*30.))); vA=t<0.||p.y<.03?0.:1.-smoothstep(4.6,5.6,t);
      vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=vA<=0.?0.:uH*projectionMatrix[1][1]*.5*(.045+aS.y*.04)/max(.1,-q.z); }`,
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ gl_FragColor=vec4(vC,vA);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  conf.frustumCulled = false; conf.visible = false; conf.onBeforeRender = r => { const t = r.getRenderTarget(); uH.value = t ? t.height : r.domElement.height; }; scene.add(conf);

  P.boom = st => { if (st - at > 6) at = st; };
  P.update = st => {
    const e = st - at; conf.visible = e >= 0 && e < 6; uT.value = e;
    P.hype = e >= 0 && e < 7 ? Math.min(1, (e + 0.3) / 0.6, (7 - e) / 2) : 0;
  };
  return P;
}
