/* Trang trí Noel: tự bật từ 1/12 tới 6/1. Ép bật/tắt bằng ?noel=1 hoặc ?noel=0 */
import * as THREE from 'three';
import { liveTex, fitText, softDot, bakeParts, sharedMat, rng } from './util.js';

export const NOEL = (() => {
  const q = new URLSearchParams(location.search).get('noel');
  if (q === '1') return true;
  if (q === '0') return false;
  const d = new Date();
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
})();

const R = rng(1225);
const S_ = (c, o = {}) => sharedMat(THREE.MeshStandardMaterial, c, { roughness: 0.8, ...o });
const G = {
  cone: new THREE.ConeGeometry(1, 1, 12), cyl: new THREE.CylinderGeometry(1, 1, 1, 12), sph: new THREE.SphereGeometry(1, 10, 8),
  leaf: new THREE.IcosahedronGeometry(1, 0), box: new THREE.BoxGeometry(1, 1, 1), tor: new THREE.TorusGeometry(1, 0.3, 6, 14)
};
const VCX = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
const BALL_COLS = ['#d61f2c', '#f2c230', '#2f6fe8', '#e8e8f0', '#c0182a', '#e88a1a'];
const LIGHT_COLS = ['#ff4040', '#40ff70', '#ffd040', '#4a90ff', '#ffffff'].map(c => new THREE.Color(c).multiplyScalar(1.8));

/* Mũ ông già Noel gắn lên đầu nhân vật (toạ độ theo khung đầu trong human.js) */
let hatGeo = null;
export function santaHat() {
  hatGeo ??= bakeParts([
    [G.tor, '#f4f1ea', 0, 0, 0, Math.PI / 2, 0, 0, 0.106, 0.106, 0.1],
    [G.cone, '#c8141e', 0, 0.12, -0.01, -0.12, 0, 0, 0.098, 0.24, 0.098],
    [G.sph, '#f4f1ea', 0, 0.25, -0.04, 0, 0, 0, 0.034, 0.034, 0.034]
  ]);
  const m = new THREE.Mesh(hatGeo, VCX);
  m.position.set(0, 0.182, -0.012); m.rotation.set(-0.42, 0, 0.12);
  return m;
}

export function addXmas(S, scene, W, { addCircle, light = false }) {
  const lights = [];   // đèn nhấp nháy: [x, y, z]
  const parts = [];    // mọi khối tĩnh có màu đỉnh, gộp thành 1 mesh
  const P = (geo, col, x, y, z, rx, ry, rz, sx, sy, sz) => parts.push([geo, col, x, y, z, rx, ry, rz, sx, sy, sz]);
  const shiny = S_(0xffffff, { roughness: 0.22, metalness: 0.55, vertexColors: true });
  const balls = [];
  const ball = (x, y, z, r, col) => balls.push([G.sph, col, x, y, z, 0, 0, 0, r, r, r]);

  /* ---- Cây thông ---- */
  const stars = [];
  const tree = (x, z, h) => {
    const k = h / 3;
    P(G.cyl, '#b8161c', x, 0.2 * k, z, 0, 0, 0, 0.34 * k, 0.4 * k, 0.34 * k);            // chậu
    P(G.cyl, '#f2c230', x, 0.41 * k, z, 0, 0, 0, 0.36 * k, 0.04 * k, 0.36 * k);
    P(G.cyl, '#5a3a22', x, 0.6 * k, z, 0, 0, 0, 0.08 * k, 0.4 * k, 0.08 * k);             // thân
    const tiers = 4, base = 0.65 * k;
    for (let i = 0; i < tiers; i++) {
      const r = (1 - i * 0.2) * h * 0.34, ch = h * 0.34, y0 = base + i * h * 0.19;
      P(G.cone, i % 2 ? '#2a7a3c' : '#1f6b34', x, y0 + ch / 2, z, 0, i * 0.4, 0, r, ch, r);
      const n = Math.round(10 * (1 - i * 0.2) * k);
      for (let j = 0; j < n; j++) {
        const a = j / n * Math.PI * 2 + i, f = 0.12 + R() * 0.25, rr = r * (1 - f) + 0.02, y = y0 + ch * f;
        ball(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr, 0.055 * k, BALL_COLS[(i + j) % BALL_COLS.length]);
        const a2 = a + Math.PI / n, f2 = 0.3 + R() * 0.45, r2 = r * (1 - f2) + 0.015;
        lights.push([x + Math.cos(a2) * r2, y0 + ch * f2, z + Math.sin(a2) * r2]);
      }
    }
    const top = base + (tiers - 1) * h * 0.19 + h * 0.34;
    stars.push([x, top + 0.13 * k, z, k]);
    // quà dưới gốc
    const gifts = [['#d61f2c', '#f2c230'], ['#2f6fe8', '#ffffff'], ['#2fae66', '#d61f2c'], ['#f2c230', '#c4161c'], ['#9b5de5', '#f2c230']];
    gifts.forEach(([c, rb], i) => {
      const a = i * 1.25 + 0.6, d = 0.55 * k + (i % 2) * 0.12, s = (0.2 + (i % 3) * 0.06) * k, gx = x + Math.cos(a) * d, gz = z + Math.sin(a) * d - 0.1;
      P(G.box, c, gx, s / 2, gz, 0, a, 0, s, s, s);
      P(G.box, rb, gx, s / 2, gz, 0, a, 0, s * 1.02, s * 1.02, s * 0.2);
      P(G.box, rb, gx, s / 2, gz, 0, a, 0, s * 0.2, s * 1.02, s * 1.02);
      P(G.tor, rb, gx, s + 0.02, gz, 0, a, 0, s * 0.18, s * 0.18, s * 0.18);
    });
    addCircle(x, z, 0.36 * h);
  };
  tree(15.0, 3.9, 3.0);
  tree(-14.9, 4.3, 2.3);

  /* ---- Dây lá thông võng dọc mặt tiền ---- */
  const swag = (x1, x2, y, sag, zz) => {
    const n = Math.round((x2 - x1) / 0.075);
    for (let i = 0; i <= n; i++) {
      const t = i / n, px = x1 + (x2 - x1) * t, py = y - Math.sin(t * Math.PI) * sag;
      P(G.leaf, i % 3 ? '#1f6b34' : '#2f8a44', px, py + (R() - 0.5) * 0.03, zz + (R() - 0.5) * 0.04, R() * 3, R() * 3, R() * 3, 0.075, 0.06, 0.075);
      if (i % 9 === 4) ball(px, py - 0.08, zz - 0.02, 0.05, BALL_COLS[(i / 9 | 0) % BALL_COLS.length]);
      if (i % 5 === 2) lights.push([px, py - 0.02, zz - 0.06]);
    }
  };
  for (const [a, b] of [[-12, -6], [-6, 0], [0, 6], [6, 12]]) swag(a, b, 3.72, 0.32, 5.56);

  /* ---- Vòng hoa trên cột ---- */
  for (const px of [-12, -6, 6, 12]) {
    const cy = 2.55, cz = 5.7;
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; P(G.leaf, i % 2 ? '#1f6b34' : '#2a7a3c', px + Math.cos(a) * 0.2, cy + Math.sin(a) * 0.2, cz, R() * 3, R() * 3, 0, 0.07, 0.07, 0.05); }
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.3; ball(px + Math.cos(a) * 0.2, cy + Math.sin(a) * 0.2, cz - 0.05, 0.035, i % 2 ? '#f2c230' : '#d61f2c'); }
    P(G.box, '#c8141e', px - 0.06, cy - 0.21, cz - 0.06, 0, 0, 0.6, 0.11, 0.07, 0.03);
    P(G.box, '#c8141e', px + 0.06, cy - 0.21, cz - 0.06, 0, 0, -0.6, 0.11, 0.07, 0.03);
    P(G.box, '#c8141e', px - 0.04, cy - 0.32, cz - 0.06, 0, 0, 0.25, 0.03, 0.16, 0.02);
    P(G.box, '#c8141e', px + 0.04, cy - 0.32, cz - 0.06, 0, 0, -0.25, 0.03, 0.16, 0.02);
  }

  S.add(new THREE.Mesh(bakeParts(parts), VCX));
  S.add(new THREE.Mesh(bakeParts(balls), shiny));

  /* ---- Băng rôn ---- */
  const banTex = side => liveTex(1024, 192, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d0141c'); gr.addColorStop(1, '#8e0c12');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2c230'; g.fillRect(0, 8, w, 6); g.fillRect(0, h - 14, w, 6);
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 263) % w, 24 + (i * 97) % (h - 48), 2 + (i % 3), 0, 7); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff3c4'; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 8;
    fitText(g, side ? '🎄 GIÁNG SINH AN LÀNH 🎄' : '⭐ MERRY CHRISTMAS ⭐', w / 2, h * 0.43, w - 80, 78, 900);
    g.shadowBlur = 0; g.fillStyle = '#ffe58a';
    fitText(g, side ? 'Quán Anh Ken chúc cả nhà nhậu vui!' : 'Giáng sinh an lành · Quán Anh Ken', w / 2, h * 0.8, w - 160, 30, 700);
  });
  // treo trên lan can ban công tầng 1, ngay trên bảng hiệu
  const bt = banTex(1), banner = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.35), new THREE.MeshStandardMaterial({ map: bt, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.35, roughness: 0.9 }));
  banner.position.set(0, 6.95, 5.2); banner.rotation.y = Math.PI; S.add(banner);

  /* ---- Ngôi sao trên ngọn ---- */
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.08 : 0.19; i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 1 }).translate(0, 0, -0.02);
  const starM = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xffb020, emissiveIntensity: 1.6, metalness: 0.4, roughness: 0.3 });
  const glowM = new THREE.SpriteMaterial({ map: softDot('rgba(255,210,90,.9)', 128), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const glows = [];
  for (const [x, y, z, k] of stars) {
    const s = new THREE.Mesh(starGeo, starM); s.position.set(x, y, z); s.scale.setScalar(k); s.userData.dynamic = true; scene.add(s);
    const gl = new THREE.Sprite(glowM); gl.position.set(x, y, z); gl.scale.setScalar(1.2 * k); scene.add(gl); glows.push([gl, s, k]);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3 * k, 3 * k), new THREE.MeshBasicMaterial({ map: softDot('rgba(255,120,80,.35)', 128), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.02, z); scene.add(pool);
  }

  /* ---- Đèn nhấp nháy trên cây và dây lá ---- */
  const tw = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 6, 4), new THREE.MeshBasicMaterial(), lights.length);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  lights.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); tw.setMatrixAt(i, m4); tw.setColorAt(i, LIGHT_COLS[i % 4]); });
  tw.frustumCulled = false; scene.add(tw);
  const phase = lights.map(() => R() * 6.28);

  // dây đèn cũ đổi sang nhiều màu, chạy đuổi
  W.bulbs.material.color.setScalar(2);
  W.halo.material.color.set(0xffe2c8);

  /* ---- Tuyết rơi nhẹ ngoài trời (trong quán có mái nên không có) ---- */
  // Hạt tuyết rơi trong shader: dữ liệu nạp 1 lần, không đẩy lại mỗi khung hình
  const N = light ? 320 : 720, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (R() - 0.5) * 56; pos[i * 3 + 1] = R() * 10; pos[i * 3 + 2] = -16 + R() * 21.6; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const snowM = new THREE.PointsMaterial({ map: softDot('rgba(255,255,255,1)', 32), size: 0.075, transparent: true, depthWrite: false, opacity: 0.85 });
  const uTime = { value: 0 };
  snowM.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float sp = 0.45 + fract(position.x * 7.13) * 0.3;
      transformed.y = mod(position.y - uTime * sp, 10.0);
      transformed.x += sin(uTime * 0.7 + position.z * 3.1) * 0.35;
      transformed.z += cos(uTime * 0.5 + position.x * 2.3) * 0.25;`);
  };
  const snow = new THREE.Points(sg, snowM);
  snow.frustumCulled = false; scene.add(snow);

  let step = 0, acc = 0;
  return (dt, t) => {
    acc += dt;
    if (acc > 0.16) {
      acc = 0; step++;
      for (let i = 0; i < lights.length; i++) { const on = Math.sin(t * 2.4 + phase[i]) > -0.35; tw.setColorAt(i, on ? LIGHT_COLS[(i + (step >> 3)) % 4] : col.setRGB(0.12, 0.1, 0.08)); }
      tw.instanceColor.needsUpdate = true;
      if (step % 3 === 0) { const b = W.bulbs, n = b.count, s = step / 3 | 0; for (let i = 0; i < n; i++) b.setColorAt(i, LIGHT_COLS[(i + s) % 4]); b.instanceColor.needsUpdate = true; }
    }
    for (const [gl, s, k] of glows) { gl.scale.setScalar((1.1 + Math.sin(t * 3) * 0.12) * k); s.rotation.y = t * 0.8; }
    uTime.value = t % 1000;
  };
}
