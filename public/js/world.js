import * as THREE from 'three';
import { buildPool, measureAmbient, shrinkNear } from './mood.js';
import { TABLES, STOOL_H, TABLE_H, MENU, SHOP_NAME, seatPos, SINK, WASH_PAY, UNIT, YARD } from './shared.js';
import { buildYard } from './yard.js';
import { NOEL, addXmas } from './xmas.js';
import { canvasTex, liveTex, fitText, softDot, bakeParts, mergeStatic, rng, hash, normalTex, sharedMat, weld } from './util.js';
import { dotCloud, groundGlow } from './fx.js';
import { addLod, lodInstances } from './lod.js';
import { stoolGeo, crateGeo, bikeGeo, tableParts, treeParts, leafMat } from './furniture.js';

/* Bố cục: z dương = trong quán (mặt tiền z=6), z âm = ra đường (lề z=-5, đường tới -15) */
const R = rng(2026);
export const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
export const VCM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.5 });
export const VCG = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.05 });
const S_ = (c, o = {}) => sharedMat(THREE.MeshStandardMaterial, c, { roughness: 0.8, ...o });
const B_ = (c, o = {}) => sharedMat(THREE.MeshBasicMaterial, c, o);

const blocks = [], circles = [];
export const addBlock = (x1, x2, z1, z2) => blocks.push({ x1, x2, z1, z2 });
export const addCircle = (x, z, r) => circles.push({ x, z, r });
export function blocked(x, z) {
  if (x < -36 || x > 36 || z < -14 || z > 16) return true;
  if (z > 5.9 && !(x > -11.85 && x < 12.4 && z < 10.3) && !(x > 12.4 && x < YARD.x2 - 0.35)) return true;   // sau mặt tiền chỉ có lòng quán và sân vườn
  for (const b of blocks) if (x > b.x1 - 0.28 && x < b.x2 + 0.28 && z > b.z1 - 0.28 && z < b.z2 + 0.28) return true;
  for (const c of circles) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + 0.28) ** 2) return true;
  return false;
}

/* ---------------- Texture ---------------- */
const tileTex = (base, var_, grout, n = 4, dirt = 0.12) => canvasTex(256, 256, g => {
  g.fillStyle = grout; g.fillRect(0, 0, 256, 256);
  const s = 256 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = (R() - 0.5) * var_; const c = new THREE.Color(base).offsetHSL(0, 0, v);
    g.fillStyle = c.getStyle(); g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(i * s + 3, j * s + 3, s - 8, 3);
  }
  for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(30,20,10,${R() * dirt})`; g.beginPath(); g.ellipse(R() * 256, R() * 256, 4 + R() * 22, 3 + R() * 12, R() * 3, 0, 7); g.fill(); }
  for (let k = 0; k < 600; k++) { g.fillStyle = `rgba(0,0,0,${R() * 0.08})`; g.fillRect(R() * 256, R() * 256, 1.5, 1.5); }
});
const rep = (t, x, y) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); return t; };
/* Độ cao gạch (ron lõm, mặt gạch hơi lệch nhau) → normal map */
const tileNormal = (n, gap, strength) => normalTex(canvasTex(256, 256, g => {
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  const s = 256 / n; g.shadowBlur = 3;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 190 + R() * 60 | 0; g.fillStyle = g.shadowColor = `rgb(${v},${v},${v})`; g.fillRect(i * s + gap, j * s + gap, s - gap * 2, s - gap * 2); }
  g.shadowBlur = 0;
  for (let k = 0; k < 700; k++) { g.fillStyle = `rgba(0,0,0,${R() * 0.16})`; g.fillRect(R() * 256, R() * 256, 2, 2); }
}, false).image, strength);
/* Mặt đường: độ nhám có vũng nước đọng (xanh lá = roughness của three.js) */
const wetTex = () => canvasTex(1024, 512, g => {
  g.fillStyle = 'rgb(0,205,0)'; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(0,${150 + R() * 100 | 0},0,.4)`; g.fillRect(R() * 1024, R() * 512, 3, 3); }
  g.filter = 'blur(9px)'; g.shadowBlur = 40; g.shadowColor = g.fillStyle = 'rgba(0,40,0,.8)';
  for (let k = 0; k < 15; k++) { const x = 90 + R() * 844, y = 70 + R() * 372; for (let j = 0; j < 4; j++) { g.beginPath(); g.ellipse(x + (R() - 0.5) * 80, y + (R() - 0.5) * 36, 22 + R() * 46, 9 + R() * 18, R() * 0.5, 0, 7); g.fill(); } }
}, false);
const grainNormal = () => normalTex(canvasTex(256, 256, g => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) { const v = 70 + R() * 120 | 0; g.fillStyle = `rgba(${v},${v},${v},.6)`; g.fillRect(R() * 256, R() * 256, 2, 2); }
}, false).image, 1.4);
/* Đường chân trời thành phố ở xa */
const skylineTex = () => canvasTex(2048, 256, g => {
  for (let layer = 0; layer < 3; layer++) {
    let x = 0; while (x < 2048) {
      const w = 26 + R() * 70, h = (60 + R() * 130) * (1 - layer * 0.24), y = 256 - h;
      g.fillStyle = ['#2b2648', '#221d3b', '#19152e'][layer]; g.fillRect(x, y, w, h);
      for (let wy = y + 6; wy < 250; wy += 8) for (let wx = x + 4; wx < x + w - 5; wx += 7) if (R() < 0.26) { g.fillStyle = R() < 0.75 ? `rgba(255,${190 + R() * 40 | 0},120,${0.12 + R() * 0.3})` : 'rgba(170,205,255,.28)'; g.fillRect(wx, wy, 3, 4); }
      if (h > 150 && R() < 0.5) { g.fillStyle = '#ff4030'; g.fillRect(x + w / 2, y - 5, 3, 5); }
      x += w * (0.8 + R() * 0.5);
    }
  }
});
const moonTex = () => canvasTex(256, 256, g => {
  g.save(); g.beginPath(); g.arc(128, 128, 118, 0, 7); g.clip();
  g.fillStyle = '#f3eedd'; g.fillRect(0, 0, 256, 256); g.filter = 'blur(7px)';
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(140,140,150,${0.1 + R() * 0.22})`; g.beginPath(); g.ellipse(40 + R() * 176, 30 + R() * 190, 8 + R() * 30, 6 + R() * 22, R() * 3, 0, 7); g.fill(); }
  g.restore();
});
const neonTex = (text, color) => liveTex(512, 160, (g, W, H) => {
  g.fillStyle = '#0c0810'; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.strokeStyle = g.shadowColor = color; g.shadowBlur = 22;
  g.strokeRect(16, 16, W - 32, H - 32); g.fillStyle = color; fitText(g, text, W / 2, H / 2 + 4, W - 80, 84, 800);
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.75)'; fitText(g, text, W / 2, H / 2 + 4, W - 80, 82, 600);
});
function roadTex() {
  return canvasTex(512, 512, g => {
    g.fillStyle = '#2a2b2f'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 14000; i++) { const v = 28 + R() * 46 | 0; g.fillStyle = `rgba(${v},${v},${v + 4},.55)`; g.fillRect(R() * 512, R() * 512, 2, 2); }
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(0,0,0,${0.1 + R() * 0.15})`; g.beginPath(); g.ellipse(R() * 512, R() * 512, 30 + R() * 60, 8 + R() * 20, R() * 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(15,15,15,.6)'; g.lineWidth = 2; for (let k = 0; k < 5; k++) { g.beginPath(); let x = R() * 512, y = R() * 512; g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (R() - 0.5) * 60; y += (R() - 0.5) * 60; g.lineTo(x, y); } g.stroke(); }
  });
}
function signTex() {
  return liveTex(2048, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#d0141c'); gr.addColorStop(0.5, '#b00d14'); gr.addColorStop(1, '#6e080c');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#ffd34a'; g.lineWidth = 8; g.strokeRect(14, 14, W - 28, H - 28);
    for (let i = 0; i < 70; i++) { g.fillStyle = i % 2 ? '#fff6cf' : '#ffb02e'; for (const y of [7, H - 7]) { g.beginPath(); g.arc(12 + i * (W - 24) / 69, y, 4.5, 0, 7); g.fill(); } }
    // khối logo bên trái
    g.fillStyle = '#ffd34a'; g.beginPath(); g.arc(150, H / 2, 92, 0, 7); g.fill();
    g.fillStyle = '#b00d14'; g.beginPath(); g.arc(150, H / 2, 80, 0, 7); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe8a0';
    fitText(g, '🍻', 150, H / 2 + 6, 120, 100, 400);
    // chữ chính – luôn vừa khung
    const left = 270, right = W - 50, cx = (left + right) / 2, maxW = right - left;
    g.shadowColor = '#ffcf3a'; g.shadowBlur = 16; g.fillStyle = '#fff3b8';
    fitText(g, SHOP_NAME, cx, 92, maxW, 132, 900);
    g.shadowBlur = 0; g.fillStyle = '#ffe58a';
    fitText(g, 'BIA LẠNH • ỐC • LẨU • NƯỚNG', cx, 192, maxW, 54, 700);
  });
}
function menuTex() {
  return liveTex(512, 720, (g, W, H) => {
    g.fillStyle = '#16231b'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#c9a25a'; g.lineWidth = 12; g.strokeRect(6, 6, W - 12, H - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe9a8';
    fitText(g, 'THỰC ĐƠN', W / 2, 52, W - 60, 46, 800);
    g.fillStyle = '#c9a25a'; fitText(g, SHOP_NAME, W / 2, 92, W - 60, 22, 600);
    Object.values(MENU).forEach((m, i) => {
      const y = 140 + i * 47;
      g.textAlign = 'left'; g.fillStyle = '#f4f0e6'; fitText(g, m.name, 30, y, 340, 26, 500);
      g.textAlign = 'right'; g.fillStyle = '#ffd36b'; fitText(g, (m.price / 1000) + 'k', W - 30, y, 110, 26, 700);
    });
  });
}
function washSignTex() {
  return liveTex(512, 200, (g, W, H) => {
    g.fillStyle = '#fff6d8'; g.fillRect(0, 0, W, H); g.strokeStyle = '#1e6ab8'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#1e6ab8'; fitText(g, 'CẦN NGƯỜI RỬA CHÉN', W / 2, 62, W - 50, 48, 900);
    g.fillStyle = '#c4161c'; fitText(g, `${WASH_PAY / 1000}.000đ / cái – nhận tiền liền`, W / 2, 140, W - 50, 36, 700);
  });
}
function facadeTex(seed, shop, floors = 3, em = false) {
  const K = (c, lit) => em && !lit ? '#000' : c;   // em = bản chỉ giữ phần phát sáng
  let r = rng(seed);
  const walls = ['#d9c7a1', '#c8d6c4', '#e2b9a2', '#b9c3d6', '#e8d27c', '#cfa3a3', '#a9b8a0', '#e4e0d4', '#f0e6c8'];
  const D = r() * 1e6;
  return liveTex(em ? 256 : 512, em ? 512 : 1024, g => {
    r = rng(D); g.setTransform(em ? 1 : 2, 0, 0, em ? 1 : 2, 0, 0);
    g.fillStyle = K(walls[Math.floor(r() * walls.length)]); g.fillRect(0, 0, 256, 512);
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 500; i++) g.fillRect(r() * 256, r() * 512, 1, 2 + r() * 4);
    g.fillStyle = 'rgba(40,30,20,.18)'; for (let i = 0; i < 6; i++) g.fillRect(r() * 256, 0, 2 + r() * 4, 512);
    const fh = 384 / floors;
    for (let f = 0; f < floors; f++) {
      const y = 18 + f * fh, lit = r() < 0.6;
      g.fillStyle = lit ? (r() < 0.6 ? (em ? '#c98f45' : '#ffd88a') : (em ? '#5f7ea6' : '#cfe6ff')) : K('#262a36'); g.fillRect(36, y, 184, fh * 0.6);
      if (lit) { g.fillStyle = 'rgba(90,50,20,.35)'; g.fillRect(36, y, 184, 16); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(60, y + 30, 30, fh * 0.6 - 30); }
      g.strokeStyle = K('#3a3a3a'); g.lineWidth = 4; g.strokeRect(36, y, 184, fh * 0.6);
      g.beginPath(); g.moveTo(128, y); g.lineTo(128, y + fh * 0.6); g.stroke();
      g.fillStyle = K('#4a4a4a'); for (let k = 0; k < 12; k++) g.fillRect(28 + k * 17, y + fh * 0.66, 3, fh * 0.2); g.fillRect(24, y + fh * 0.64, 208, 5); g.fillRect(24, y + fh * 0.86, 208, 5);
      if (r() < 0.5) { g.fillStyle = K(['#e84a5f', '#2f9e44', '#f08c00', '#e0e0e0'][Math.floor(r() * 4)]); for (let k = 0; k < 4; k++) g.fillRect(44 + k * 32, y + fh * 0.68, 20, 14 + r() * 10); }
    }
    if (shop) {
      if (em) { const l = g.createLinearGradient(0, 404, 0, 512); l.addColorStop(0, '#c9a066'); l.addColorStop(1, '#4a3218'); g.fillStyle = l; } else g.fillStyle = '#fff7da';
      g.fillRect(0, 404, 256, 108);
      g.fillStyle = shop.c; g.fillRect(0, 376, 256, 36);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, shop.t, 128, 395, 236, 26, 800);
      g.fillStyle = 'rgba(60,40,20,.45)'; for (let k = 0; k < 5; k++) g.fillRect(14 + k * 48, 428 + (k % 2) * 12, 34, 70);
    } else {
      g.fillStyle = K('#7a7d82'); g.fillRect(0, 392, 256, 120);
      g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 396; y < 512; y += 7) g.fillRect(0, y, 256, 2);
      g.fillStyle = K('#c4161c'); g.fillRect(0, 380, 256, 14);
    }
    for (const [x0, x1] of [[0, 26], [256, 230]]) { const e = g.createLinearGradient(x0, 0, x1, 0); e.addColorStop(0, 'rgba(20,10,20,.45)'); e.addColorStop(1, 'rgba(20,10,20,0)'); g.fillStyle = e; g.fillRect(Math.min(x0, x1), 0, 26, 512); }
  });
}

/* ---------------- Mô hình gộp ---------------- */
const GE = {
  box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6), sph: new THREE.SphereGeometry(1, 12, 8), tor: new THREE.TorusGeometry(1, 0.32, 6, 16),
  ico: new THREE.IcosahedronGeometry(1, 1), cone: new THREE.ConeGeometry(1, 1, 10), bowl: new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
};
/* ======================================================================= */
export function buildWorld(scene, renderer, { light = false } = {}) {
  const W = { dyn: {}, bikes: [], pools: [] };
  const S = new THREE.Group(); scene.add(S);

  /* Phản chiếu: chụp chính con phố này (biển hiệu, dây đèn, bếp) làm môi trường */
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  W.captureEnv = () => {
    const old = scene.position.clone(); scene.environment = null;
    scene.position.set(0, -1.7, 1.5); scene.updateMatrixWorld(true);
    const rt = pmrem.fromScene(scene, 0.02, 0.1, 600);
    scene.position.copy(old); scene.updateMatrixWorld(true);
    envRT?.dispose(); envRT = rt; scene.environment = rt.texture; scene.environmentIntensity = 0.32; measureAmbient(renderer, rt.texture);
  };

  /* Bầu trời đêm */
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h=vP.y; vec3 c=mix(vec3(.17,.14,.20), vec3(.045,.075,.19), smoothstep(-.02,.24,h)); c=mix(c, vec3(.008,.016,.055), smoothstep(.2,.85,h)); float g=max(dot(vP,normalize(vec3(-.42,.50,-.76))),0.); c+=vec3(.10,.17,.34)*(pow(g,10.)*.55+pow(g,90.)*.9); gl_FragColor=vec4(c,1.); }'
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), skyMat); sky.userData.dynamic = true; scene.add(sky); W.sky = sky;
  const sp = []; for (let i = 0; i < 1100; i++) { const u = R() * 6.28, v = Math.acos(0.12 + R() * 0.86); sp.push(Math.sin(v) * Math.cos(u) * 280, Math.cos(v) * 280, Math.sin(v) * Math.sin(u) * 280); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex(), color: new THREE.Color(1.5, 1.45, 1.3), fog: false, transparent: true, depthWrite: false }));
  moon.scale.setScalar(26); moon.position.set(-105, 125, -190); scene.add(moon);
  const skyT = skylineTex(); rep(skyT, 2, 1);
  const line = new THREE.Mesh(new THREE.CylinderGeometry(190, 190, 62, 48, 1, true), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false }));
  line.position.y = 26; scene.add(line);

  /* Ánh sáng (giữ ít đèn để nhẹ máy) */
  scene.add(new THREE.HemisphereLight(0x5f86d8, 0x1c2236, 0.42));
  // Ánh trăng đổ bóng. Bóng của cảnh tĩnh chỉ dựng một lần (bakeShadows) nên gần như không tốn máy.
  const key = new THREE.DirectionalLight(0x86a8ff, 0.95); key.position.set(-10, 20, -7.5); key.target.position.set(0, 0, 2.5); scene.add(key, key.target);
  key.castShadow = true; key.shadow.mapSize.setScalar(light ? 1024 : 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 2.5;
  key.position.x += 7; key.target.position.set(7, 0, 5);
  Object.assign(key.shadow.camera, { left: -27, right: 27, top: 15, bottom: -14, near: 1, far: 56 });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  W.bakeShadows = () => { renderer.shadowMap.needsUpdate = true; };
  const lamps = [];   // [x, y, z, màu, cường độ, bán kính] → nướng vào bản đồ ánh sáng ở cuối hàm
  for (const x of [-9, -3, 3, 9]) lamps.push([x, 3.2, 8.4, 0xffe6c2, 9, 7.5]);            // đèn trong quán
  for (const x of [-10, -3, 3, 10]) lamps.push([x, 3.1, 5.2, 0xff5a2a, 4.5, 5]);           // lồng đèn đỏ
  for (let x = -7; x <= 7; x += 3.5) lamps.push([x, 4.6, 4.2, 0xff7a40, 3, 7]);            // biển hiệu hắt xuống
  lamps.push([-20, 6, -6.5, 0xff9a40, 60, 11], [22, 6, -14, 0xff9a40, 60, 11]);            // đèn đường

  /* Mặt đất */
  const walkT = tileTex('#868b90', 0.1, '#3c3f46', 4, 0.2); walkT.wrapS = walkT.wrapT = THREE.RepeatWrapping; walkT.repeat.set(52, 7.5);
  const walkN = rep(tileNormal(4, 3, 2.2), 52, 7.5), big = new THREE.Vector2(0.7, 0.7);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(104, 11), S_(0xffffff, { map: walkT, normalMap: walkN, normalScale: big, roughnessMap: rep(wetTex(), 5, 1), roughness: 0.8 })); walk.rotation.x = -Math.PI / 2; walk.position.set(0, 0, 0.5); S.add(walk);
  const inT = tileTex('#e8e4dc', 0.05, '#b8b0a4', 4, 0.06); inT.wrapS = inT.wrapT = THREE.RepeatWrapping; inT.repeat.set(12, 2.4);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(24, 4.7), S_(0xc4c0ba, { map: inT, normalMap: rep(tileNormal(4, 2, 1.4), 12, 2.4), roughness: 0.22 })); inner.rotation.x = -Math.PI / 2; inner.position.set(0, 0.006, 8.35); S.add(inner);
  const rt = roadTex(); rt.wrapS = rt.wrapT = THREE.RepeatWrapping; rt.repeat.set(18, 2);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(220, 10), S_(0xffffff, { map: rt, normalMap: rep(grainNormal(), 44, 2), normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: rep(wetTex(), 7, 1), roughness: 1 })); road.rotation.x = -Math.PI / 2; road.position.set(0, -0.12, -10); S.add(road);
  const oppT = walkT.clone(); oppT.repeat.set(90, 2.5); oppT.needsUpdate = true;
  const opp = new THREE.Mesh(new THREE.PlaneGeometry(220, 5), S_(0xffffff, { map: oppT, normalMap: rep(tileNormal(4, 3, 2), 90, 2.5) })); opp.rotation.x = -Math.PI / 2; opp.position.set(0, 0, -17.5); S.add(opp);
  const curb = S_(0xb4ada2), curbP = S_(0xd8cf3a);
  for (const z of [-5, -15]) { const c = new THREE.Mesh(GE.box, curb); c.scale.set(220, 0.16, 0.3); c.position.set(0, -0.04, z); S.add(c); }
  for (let x = -40; x < 40; x += 2) { const c = new THREE.Mesh(GE.box, x % 4 === 0 ? curbP : S_(0x222222)); c.scale.set(1, 0.162, 0.302); c.position.set(x + 1, -0.04, -5); S.add(c); }
  const dash = S_(0xe8e2c4, { roughness: 0.6 });
  for (let i = 0; i < 9; i++) { const z = new THREE.Mesh(GE.box, dash); z.scale.set(0.5, 0.01, 4.2); z.position.set(13.5 + i * 0.95, -0.112, -10); S.add(z); }   // vạch qua đường
  for (let x = -100; x < 100; x += 6) { const d = new THREE.Mesh(GE.box, dash); d.scale.set(2.6, 0.01, 0.14); d.position.set(x, -0.11, -10); S.add(d); }
  const man = new THREE.Mesh(GE.cyl, S_(0x3a3a3a, { metalness: 0.6, roughness: 0.5 })); man.scale.set(0.35, 0.01, 0.35); man.position.set(6, -0.11, -8); S.add(man);

  /* ===== Quán Anh Ken ===== */
  const wallM = S_(0xf0ead8), tileWall = (() => { const t = tileTex('#f4f4f0', 0.04, '#cfcac0', 8, 0.05); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 2); return S_(0xffffff, { map: t, normalMap: rep(tileNormal(8, 2, 1.6), 12, 2), roughness: 0.2 }); })();
  const darkM = S_(0x2a1e18), steel = S_(0xc0c8d0, { metalness: 0.8, roughness: 0.3 }), redM = S_(0xb8161c, { roughness: 0.5 });
  const bx = (w, h, d, m, x, y, z, ry = 0, par = S) => { const o = new THREE.Mesh(GE.box, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.rotation.y = ry; par.add(o); return o; };
  bx(24.4, 3.6, 0.3, tileWall, 0, 1.8, 10.6);
  bx(0.3, 3.6, 4.8, wallM, -12.1, 1.8, 8.3); bx(0.3, 3.6, 1.5, wallM, 12.1, 1.8, 9.95); addBlock(11.95, 12.25, 9.2, 10.7);   // vách phải mở thông ra sân vườn
  bx(24.6, 0.3, 4.9, S_(0x8a7f74), 0, 3.65, 8.25);
  for (const x of [-12, -6, 6, 12]) { bx(0.5, 3.8, 0.5, S_(0xe8dcc0), x, 1.9, 6.0); addBlock(x - 0.25, x + 0.25, 5.75, 6.25); }
  bx(24.6, 0.32, 0.36, steel, 0, 3.85, 6.0);  // hộp cuốn cửa
  // tầng trên + ban công
  const upT = facadeTex(11, null, 3), upE = facadeTex(11, null, 3, true); for (const t of [upT, upE]) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = 5; }
  const up = new THREE.Mesh(new THREE.PlaneGeometry(24.4, 7), S_(0xffffff, { map: upT, emissive: 0xffffff, emissiveMap: upE, emissiveIntensity: 0.7 })); up.position.set(0, 7.55, 6.04); up.rotation.y = Math.PI; S.add(up);
  bx(24.4, 7, 4.4, S_(0xd6c49c), 0, 7.55, 8.3);
  for (const y of [6.3, 8.6]) {
    bx(24, 0.12, 0.8, S_(0xcfc6b4), 0, y, 5.65);
    for (let x = -11.8; x <= 11.8; x += 0.25) bx(0.03, 0.9, 0.03, darkM, x, y + 0.5, 5.28);
    bx(24, 0.05, 0.05, darkM, 0, y + 0.95, 5.28);
  }
  const potM = S_(0x9a4a2a), plantM = S_(0x2f6a2a, { flatShading: true }), flowerM = S_(0xe84a6a, { emissive: 0x200008 });
  for (let i = 0; i < 14; i++) { const x = -11 + i * 1.7 + R() * 0.4, y = R() < 0.5 ? 6.36 : 8.66; const pot = new THREE.Mesh(GE.cyl, potM); pot.scale.set(0.14, 0.2, 0.14); pot.position.set(x, y + 0.1, 5.55); S.add(pot); const pl2 = new THREE.Mesh(GE.ico, R() < 0.3 ? flowerM : plantM); pl2.scale.setScalar(0.22 + R() * 0.1); pl2.position.set(x, y + 0.36, 5.55); S.add(pl2); }
  for (const [x, y] of [[-8, 7.6], [4, 9.9], [9, 7.6]]) { bx(0.8, 0.5, 0.35, S_(0xeeeeee), x, y, 5.7); }
  // phơi đồ
  for (let i = 0; i < 6; i++) bx(0.35, 0.45, 0.02, S_([0xe84a5f, 0x2f6fe8, 0xf2c230, 0xffffff, 0x2fae66, 0x9b5de5][i]), -5 + i * 0.45, 9.1, 5.32);

  // Bảng hiệu – chữ luôn nằm gọn trong bảng
  bx(16.2, 2.4, 0.2, darkM, 0, 4.85, 6.12);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.0), new THREE.MeshBasicMaterial({ map: signTex(), color: new THREE.Color().setScalar(1.35) }));
  sign.position.set(0, 4.85, 6.0); sign.rotation.y = Math.PI; S.add(sign);
  // bảng đứng nhỏ trước quán
  const stand = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), new THREE.MeshBasicMaterial({ map: liveTex(256, 360, (g, w, h) => { g.fillStyle = '#c4161c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff3b0'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'ANH KEN', w / 2, 60, w - 30, 54, 900); g.fillStyle = '#ffffff'; ['BIA LẠNH', 'ỐC • LẨU', 'NƯỚNG'].forEach((t, i) => fitText(g, t, w / 2, 150 + i * 56, w - 30, 40, 800));  }) }));
  stand.position.set(12.4, 0.85, -4.1); stand.rotation.y = Math.PI + 0.3; S.add(stand); addCircle(12.4, -4.1, 0.4);

  // Bếp
  bx(9, 1, 0.8, steel, 0, 0.5, 9.4); bx(9.2, 0.05, 0.95, S_(0xdfe5ea, { metalness: 0.7, roughness: 0.25 }), 0, 1.02, 9.4);
  addBlock(-4.6, 4.6, 9.0, 9.8);
  const potS = S_(0x9aa0a8, { metalness: 0.8, roughness: 0.35 }), fireM = B_(0x4aa8ff);
  W.dyn.steam = [];
  for (const x of [-3.2, -1.2, 1.2, 3.2]) {
    const pot = new THREE.Mesh(GE.cyl, potS); pot.scale.set(0.28, 0.35, 0.28); pot.position.set(x, 1.22, 9.45); S.add(pot);
    const f = new THREE.Mesh(GE.cyl, fireM); f.scale.set(0.2, 0.02, 0.2); f.position.set(x, 1.05, 9.45); S.add(f);
    W.dyn.steam.push(new THREE.Vector3(x, 1.5, 9.45));
  }
  bx(4, 0.04, 0.4, steel, 0, 2.2, 10.35); for (let i = 0; i < 8; i++) { const h = new THREE.Mesh(GE.cyl, potS); h.scale.set(0.1, 0.03, 0.1); h.position.set(-1.6 + i * 0.45, 2.0, 10.35); S.add(h); }
  const shelf = []; for (let i = 0; i < 22; i++) { const c = ['#2f7a34', '#8a4a1a', '#c9a227', '#2f6b2a', '#b8261e'][i % 5], x = -1.85 + i * 0.176; shelf.push([GE.cyl8, c, x, 2.33, 10.38, 0, 0, 0, 0.036, 0.22, 0.036], [GE.cyl6, c, x, 2.48, 10.38, 0, 0, 0, 0.013, 0.09, 0.013]); }
  S.add(new THREE.Mesh(bakeParts(shelf), VCG));
  // bếp than nướng trước cửa
  bx(0.95, 0.12, 0.5, darkM, -13.2, 0.72, 5.1); for (const [gx, gz] of [[-13.6, 4.92], [-12.8, 4.92], [-13.6, 5.28], [-12.8, 5.28]]) bx(0.04, 0.7, 0.04, darkM, gx, 0.35, gz);
  bx(0.85, 0.03, 0.4, B_(0xff5a18), -13.2, 0.785, 5.1);
  for (let i = 0; i < 12; i++) bx(0.012, 0.012, 0.5, steel, -13.6 + i * 0.073, 0.83, 5.1);
  for (let i = 0; i < 6; i++) bx(0.07, 0.03, 0.2, S_(0xb0602a, { roughness: 0.4 }), -13.52 + i * 0.13, 0.85, 5.1);
  addBlock(-13.7, -12.7, 4.8, 5.4); W.dyn.steam.push(new THREE.Vector3(-13.2, 0.95, 5.1), new THREE.Vector3(-13.0, 0.95, 5.1));
  // chậu cây hai bên cửa
  for (const px of [-12.3, 12.6]) {
    const pot = new THREE.Mesh(GE.cyl, S_(0xa85a34)); pot.scale.set(0.2, 0.4, 0.2); pot.position.set(px, 0.2, 5.45); S.add(pot); addCircle(px, 5.45, 0.2);
    for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(GE.sph, S_(i % 2 ? 0x2f7a34 : 0x4a9a3e)); const a = i * 0.7; l.scale.set(0.05, 0.4, 0.13); l.rotation.set(Math.cos(a) * 0.6, a, Math.sin(a) * 0.6); l.position.set(px + Math.sin(a) * 0.16, 0.68, 5.45 + Math.cos(a) * 0.16); S.add(l); }
  }
  // bình gas
  for (const x of [-4.2, 4.2]) { const g2 = new THREE.Mesh(GE.cyl, S_(0x2a62c9, { metalness: 0.3, roughness: 0.4 })); g2.scale.set(0.16, 0.5, 0.16); g2.position.set(x, 0.25, 10.2); S.add(g2); }
  // Tủ bia
  const fridgeTex = canvasTex(128, 256, g => {
    g.fillStyle = '#cfe8ff'; g.fillRect(0, 0, 128, 256);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) { g.fillStyle = ['#1f7a3a', '#c9a227', '#b01e1e'][(r + c) % 3]; g.fillRect(8 + c * 19, 14 + r * 48, 12, 36); g.fillStyle = '#fff'; g.fillRect(10 + c * 19, 26 + r * 48, 8, 8); }
    g.fillStyle = '#c4161c'; g.fillRect(0, 0, 128, 12); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(90, 0, 10, 256);
  });
  for (const x of [5.9, 7.2]) {
    bx(1.2, 2, 0.8, redM, x, 1, 10.05);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.75), new THREE.MeshBasicMaterial({ map: fridgeTex })); door.position.set(x, 1.05, 9.64); door.rotation.y = Math.PI; S.add(door);
  }
  addBlock(5.2, 7.9, 9.55, 10.5);
  // Bồn rửa chén
  bx(1.8, 0.85, 0.75, steel, SINK.x, 0.425, 10.1);
  bx(1.5, 0.08, 0.55, S_(0x7a8088, { metalness: 0.9, roughness: 0.2 }), SINK.x, 0.82, 10.1);
  const fau = new THREE.Mesh(GE.cyl8, steel); fau.scale.set(0.03, 0.4, 0.03); fau.position.set(SINK.x, 1.05, 10.4); S.add(fau);
  const fau2 = new THREE.Mesh(GE.cyl8, steel); fau2.scale.set(0.025, 0.25, 0.025); fau2.rotation.x = Math.PI / 2; fau2.position.set(SINK.x, 1.24, 10.28); S.add(fau2);
  const rack = S_(0xd0d6dc, { metalness: 0.6, roughness: 0.4 }); bx(0.6, 0.35, 0.35, rack, SINK.x + 1.2, 1.05, 10.3);
  const plateW = S_(0xf4f2ec, { roughness: 0.3 });
  for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(GE.cyl, plateW); p.scale.set(0.12, 0.01, 0.12); p.rotation.x = Math.PI / 2 - 0.2; p.position.set(SINK.x + 1.0 + i * 0.07, 1.12, 10.3); S.add(p); }
  // thau chén dơ
  for (const [x, z] of [[SINK.x - 1.25, 9.9], [SINK.x - 1.2, 9.2]]) {
    const tub = new THREE.Mesh(GE.cyl, S_(0xd0302a, { roughness: 0.4 })); tub.scale.set(0.35, 0.22, 0.35); tub.position.set(x, 0.11, z); S.add(tub);
    for (let i = 0; i < 7; i++) { const p = new THREE.Mesh(GE.cyl, plateW); p.scale.set(0.1, 0.012, 0.1); p.rotation.set(R() * 0.6, 0, R() * 0.6); p.position.set(x + (R() - 0.5) * 0.3, 0.2 + i * 0.02, z + (R() - 0.5) * 0.3); S.add(p); }
    addCircle(x, z, 0.35);
  }
  addBlock(SINK.x - 0.95, SINK.x + 1.55, 9.7, 10.5);
  const wsign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6), new THREE.MeshBasicMaterial({ map: washSignTex() })); wsign.position.set(SINK.x, 1.95, 10.43); wsign.rotation.y = Math.PI; S.add(wsign);
  W.sinkGlow = (() => { const r = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 32), new THREE.MeshBasicMaterial({ color: 0x5ab0ff, transparent: true, opacity: 0.5, depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.set(SINK.x, 0.02, SINK.z); r.userData.dynamic = true; scene.add(r); return r; })();

  // Thực đơn, TV, bàn thờ ông Địa
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.5), S_(0xffffff, { map: menuTex(), emissive: 0x333333, roughness: 0.6 })); menu.position.set(-9.4, 1.9, 10.44); menu.rotation.y = Math.PI; S.add(menu);
  bx(1.2, 0.8, 0.6, redM, -11.4, 0.4, 10.1); addBlock(-12, -10.8, 9.7, 10.5);
  const gold = S_(0xe8b830, { emissive: 0x402800, metalness: 0.7, roughness: 0.3 });
  const god = new THREE.Mesh(GE.sph, gold); god.scale.set(0.16, 0.2, 0.14); god.position.set(-11.2, 0.95, 10.15); S.add(god);
  for (const x of [-11.7, -11.0]) { const c = new THREE.Mesh(GE.sph, B_(0xff2a2a)); c.scale.set(0.05, 0.08, 0.05); c.position.set(x, 0.92, 9.95); S.add(c); }
  const tvTex = canvasTex(256, 144, g => { g.fillStyle = '#2f8a3a'; g.fillRect(0, 0, 256, 144); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(10, 10, 236, 124); g.beginPath(); g.moveTo(128, 10); g.lineTo(128, 134); g.stroke(); g.beginPath(); g.arc(128, 72, 22, 0, 7); g.stroke(); g.fillStyle = '#000a'; g.fillRect(0, 0, 130, 22); g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.fillText("VN 2 - 1 THA  78'", 6, 16); });
  bx(2.1, 1.25, 0.12, darkM, -6.3, 2.75, 10.38);
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.07), new THREE.MeshBasicMaterial({ map: tvTex })); tv.position.set(-6.3, 2.75, 10.31); tv.rotation.y = Math.PI; S.add(tv);
  for (const x of [-8, -3, 3, 8]) { bx(1.3, 0.05, 0.08, B_(0xf2fbff), x, 3.45, 7.2); bx(1.3, 0.05, 0.08, B_(0xf2fbff), x, 3.45, 9.4); }
  // két bia
  const crates = [];
  const crate = (x, y, z, ry, col) => crates.push([new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), new THREE.Color(col)]);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) crate(-8.6 + i * 0.44, j * 0.3, 10.25, 0, j % 2 ? '#2a7a3a' : '#c4161c');
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) crate(-8.6 + i * 0.44, j * 0.3, 9.85, 0, '#d8a020');
  addBlock(-8.9, -6.9, 9.6, 10.5);
  TABLES.forEach((T, i) => { if (T.npc || hash(i, 9) < 0.5) { crate(T.x - T.L / 2 - 0.75, 0, T.z + 0.5, 0.4, '#2a7a3a'); if (T.npc) crate(T.x - T.L / 2 - 0.75, 0.3, T.z + 0.5, 0.5, '#c4161c'); } });
  lodInstances(scene, weld(crateGeo()), VCG, crates, { cell: 0.05, dist: 7, r: 0.5 });
  // quạt
  W.dyn.fans = [];
  for (const x of [-3.5, 3.5]) {
    const fan = new THREE.Group(); fan.position.set(x, 3.0, 10.3); fan.rotation.y = Math.PI; scene.add(fan);
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(GE.box, S_(0x6ab0e8)); b.scale.set(0.12, 0.42, 0.02); b.position.y = 0.2; const p = new THREE.Group(); p.rotation.z = i * 2.09; p.add(b); fan.add(p); }
    fan.add(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.015, 4, 24), S_(0xdddddd)));
    W.dyn.fans.push(fan);
  }

  /* Dây đèn trang trí (không mái che) */
  const postM = S_(0x2a2a2a, { metalness: 0.6, roughness: 0.4 });
  const PH = 4.9, postXs = [-16.4, -5.6, 5.6, 13.2, 32.6];   // cột cao, trần đèn thoáng hơn
  for (const x of postXs) { const p = new THREE.Mesh(GE.cyl8, postM); p.scale.set(0.045, PH, 0.045); p.position.set(x, PH / 2, -4.9); S.add(p); addCircle(x, -4.9, 0.08); }
  const bulbs = [], wires = [];
  const strand = (a, b, sag, n) => { let prev = null; for (let i = 0; i <= n; i++) { const k = i / n, p = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - Math.sin(k * Math.PI) * sag, a[2] + (b[2] - a[2]) * k]; if (i && i < n || n < 3) bulbs.push(p); if (prev) wires.push(...prev, ...p); prev = p; } };
  for (const [a, b] of [[-16.4, -11.8], [-5.6, -11.8], [-5.6, -4], [-5.6, 0], [5.6, 0], [5.6, 4], [5.6, 11.8], [13.2, 11.8]]) strand([a, PH, -4.9], [b, 3.75, 5.95], 0.75, 22);
  for (let i = 1; i < postXs.length; i++) strand([postXs[i - 1], PH, -4.9], [postXs[i], PH, -4.9], i === 4 ? 0.8 : 0.45, i === 4 ? 26 : 13);
  strand([-26, PH, -5.2], [-16.4, PH, -4.9], 0.5, 12);
  const yardPools = buildYard({ S, scene, W, bx, strand, lamps, addBlock, addCircle, S_, GE, darkM, steel, tileTex, tileNormal, rep, light });
  const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 6, 4), shrinkNear(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd59a).multiplyScalar(2.2) })), bulbs.length);
  const bm = new THREE.Matrix4(), bcol = new THREE.Color();
  bulbs.forEach((b, i) => { bm.makeTranslation(b[0], b[1] - 0.04, b[2]); bulbMesh.setMatrixAt(i, bm); bulbMesh.setColorAt(i, bcol.set(i % 7 === 0 ? '#ff8a6a' : i % 5 === 0 ? '#fff2d0' : '#ffd08a')); });
  bulbMesh.frustumCulled = false; scene.add(bulbMesh); W.bulbs = bulbMesh;
  // quầng sáng quanh bóng đèn (đẹp cả khi không bật bloom)
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(b => [b[0], b[1] - 0.04, b[2]]), 3));
  W.halo = new THREE.Points(hg, shrinkNear(new THREE.PointsMaterial({ map: softDot('rgba(255,180,90,.8)', 64), color: 0xffc080, size: 0.42, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 })));
  scene.add(W.halo);
  const wireM = new THREE.LineBasicMaterial({ color: 0x111111 });
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); scene.add(new THREE.LineSegments(wg, wireM));
  // lồng đèn đỏ treo mặt tiền
  const lanternM = S_(0xd8301c, { emissive: 0xff3010, emissiveIntensity: 1.1 });
  for (const x of [-10, -3, 3, 10]) { const l = new THREE.Mesh(GE.sph, lanternM); l.scale.set(0.3, 0.36, 0.3); l.position.set(x, 3.2, 5.7); S.add(l); bx(0.02, 0.3, 0.02, darkM, x, 3.6, 5.7); }

  /* Đèn chao treo trên từng bàn */
  const pend = []; TABLES.forEach(T => (T.u >= 9 ? [-T.L / 3, 0, T.L / 3] : T.u >= 5 ? [-T.L / 4, T.L / 4] : [0]).forEach(o => pend.push([T.x + o, T.z])));
  const PY = 2.85, pm = new THREE.Matrix4();
  const inst = (geo, mat, y) => { const m = new THREE.InstancedMesh(geo, mat, pend.length); pend.forEach(([px, pz], i) => m.setMatrixAt(i, pm.makeTranslation(px, y, pz))); m.frustumCulled = false; scene.add(m); return m; };
  inst(new THREE.CylinderGeometry(0.05, 0.2, 0.16, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f4a3a, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide, emissive: 0x2a1405 }), PY + 0.06);
  inst(new THREE.SphereGeometry(0.065, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc878).multiplyScalar(3) }), PY - 0.01);
  inst(new THREE.CylinderGeometry(0.006, 0.006, 1.3, 4), new THREE.MeshBasicMaterial({ color: 0x0c0c0c }), PY + 0.79);
  // chùm sáng nhạt dưới chao đèn
  const coneM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: 'varying float vK; varying vec3 vN, vV; void main(){ vK=uv.y; vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-p.xyz); gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying float vK; varying vec3 vN, vV; void main(){ float e=pow(abs(dot(normalize(vN),normalize(vV))),2.); gl_FragColor=vec4(vec3(1.,.62,.28)*e*vK*vK*.075,1.); }' });
  inst(new THREE.CylinderGeometry(0.17, 1.25, 2.1, 20, 1, true), coneM, PY - 1.05).renderOrder = 2;
  pend.forEach(([px, pz]) => lamps.push([px, PY, pz, 0xffa048, 27, 4.2]));
  bulbs.forEach((b, i) => { if (i % 5 === 0) lamps.push([b[0], b[1], b[2], 0xffa860, 0.3, 5]); });

  // vũng sáng giả dưới đèn
  const poolM = 'rgba(255,150,70,0.10)', glow = groundGlow(); W.glow = glow;
  const pool = (x, z, rx, rz, c = poolM, y = 0.015) => glow.add(c, x, y, z, rx * 2, rz * 2);
  TABLES.forEach(T => pool(T.x, T.z, T.L / 2 + 1.9, 2.1)); yardPools.forEach(p => pool(...p));
  // bóng tiếp xúc dưới bàn, ghế, thùng đá
  const spots = []; TABLES.forEach((T, i) => { spots.push([T.x, T.z, T.L + 0.7, 1.7], [T.x + T.L / 2 + 0.75, T.z - 0.55, 0.95, 0.8]); for (let s = 0; s < T.n; s++) { const p = seatPos(i, s); spots.push([p.x, p.z, 0.66, 0.66]); } });
  const ao = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, g => { g.filter = 'blur(7px)'; g.fillStyle = 'rgba(0,0,0,.75)'; g.beginPath(); g.roundRect ? g.roundRect(13, 13, 38, 38, 12) : g.rect(13, 13, 38, 38); g.fill(); }), transparent: true, depthWrite: false }), spots.length);
  const am = new THREE.Matrix4(); spots.forEach(([ax, az, sx, sz], i) => { am.makeScale(sx, 1, sz); am.setPosition(ax, 0.02, az); ao.setMatrixAt(i, am); }); ao.frustumCulled = false; ao.renderOrder = 1; scene.add(ao);
  const sodium = 'rgba(255,140,40,0.22)';
  pool(-20, -6.5, 7, 7, sodium); pool(22, -13.8, 7, 7, sodium);
  const inPool = 'rgba(255,225,190,0.06)';
  pool(0, 8.2, 12, 3, inPool);
  // ánh biển hiệu hắt xuống mặt đường ướt
  const streak = (x, z, rx, rz, c) => pool(x, z, rx, rz, c, -0.1);
  streak(0, -8, 8.5, 2.9, 'rgba(255,60,36,.26)'); for (const lx of [-10, -3, 3, 10]) streak(lx, -7, 0.9, 2.2, 'rgba(255,170,80,.2)');
  // bảng neon bên kia đường
  for (const [nx, ny, t, c, rgb] of [[-16, 4.6, 'KARAOKE', '#ff3d9a', '255,60,150'], [-5.5, 5.2, 'BIDA 24H', '#35e0ff', '50,210,255'], [4.5, 4.5, 'TRÀ SỮA', '#ffb03a', '255,170,50'], [14.5, 5.1, 'HỦ TIẾU', '#5dff8f', '80,255,130'], [26, 4.6, 'KHÁCH SẠN', '#b98aff', '170,120,255']]) {
    bx(3.3, 1.1, 0.14, darkM, nx, ny, -19.55);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1), new THREE.MeshBasicMaterial({ map: neonTex(t, c), color: new THREE.Color(1.7, 1.7, 1.7) })); n.position.set(nx, ny, -19.46); S.add(n);
    lamps.push([nx, ny - 1.2, -18.4, c, 9, 7]);
    streak(nx, -12.6, 1.7, 3, `rgba(${rgb},.4)`);
  }

  /* Bàn & ghế */
  const stoolMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
  const stools = [];
  const stoolCols = { red: ['#2f6fe8', '#e8432f', '#2f6fe8', '#e8432f'], blue: ['#e8432f', '#f2c230', '#2f6fe8', '#e8432f'], inox: ['#2f6fe8', '#2f6fe8', '#e8432f', '#2f6fe8'] };
  TABLES.forEach((T, i) => {
    const parts = tableParts(T);
    for (const [arr, mt] of [[parts.plast, VC], [parts.metal, VCM], [parts.glossy, VCG]]) {
      if (!arr.length) continue;
      const m = new THREE.Mesh(bakeParts(arr), mt); m.position.set(T.x, 0, T.z); S.add(m);
    }
    addBlock(T.x - T.L / 2 - 0.05, T.x + T.L / 2 + 0.05, T.z - 0.45, T.z + 0.45);
    addBlock(T.x + T.L / 2 + 0.5, T.x + T.L / 2 + 1.0, T.z - 0.75, T.z - 0.35);
    for (let s = 0; s < T.n; s++) {
      const sp = seatPos(i, s);
      stools.push([new THREE.Matrix4().makeRotationY(hash(i, s) * 3).setPosition(sp.x + (hash(s, i) - 0.5) * 0.05, 0, sp.z + (hash(i + 3, s) - 0.5) * 0.05), new THREE.Color(stoolCols[T.style][(i + s) % 4])]);
      addCircle(sp.x, sp.z, 0.12);
    }
  });
  lodInstances(scene, weld(stoolGeo()), stoolMat, stools, { cell: 0.05, dist: 6, r: 0.45 });

  /* Rác dưới chân bàn – vỏ đậu, giấy, nắp chai */
  const litN = 520, lit = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1.15, 0), new THREE.MeshStandardMaterial({ roughness: 0.85 }), litN);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  const lcol = ['#8a5a2a', '#a8743a', '#f4f2ec', '#f8f8f8', '#d8b030', '#b8bec4'];
  for (let i = 0; i < litN; i++) {
    const T = TABLES[i % TABLES.length], k = i % 6;
    const x = T.x + (R() - 0.5) * (T.L + 2.2), z = T.z + (R() - 0.5) * 2.4;
    const s = k >= 2 && k <= 3 ? 0.035 + R() * 0.03 : k === 4 ? 0.016 : 0.012;
    m4.compose(new THREE.Vector3(x, s * 0.4, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3)), new THREE.Vector3(s, k === 4 ? s * 0.3 : s * 0.7, s));
    lit.setMatrixAt(i, m4); lit.setColorAt(i, col.set(lcol[k]));
  }
  scene.add(lit);

  /* Nhà phố hai bên & đối diện */
  const shops = [{ t: 'TẠP HÓA 24H', c: '#1e8a3a' }, null, { t: 'PHỞ BÒ', c: '#c4161c' }, null, { t: 'NHÀ THUỐC', c: '#1e6ab8' }, { t: 'TIỆM VÀNG', c: '#b8860b' }, null, { t: 'CƠM TẤM', c: '#e8722a' }];
  const faces = new Map(), face = (i, floors) => {
    const s = i % shops.length, key = s + '|' + floors + '|' + (i % 2);
    if (!faces.has(key)) { const t = facadeTex(100 + i, shops[s], floors); faces.set(key, S_(0xffffff, { map: t, emissive: 0xffffff, emissiveMap: facadeTex(100 + i, shops[s], floors, true), emissiveIntensity: 0.75, roughness: 0.9 })); }
    return faces.get(key);
  };
  const fronts = []; let x = -12.2, k = 0;
  while (x > -48) { const w = 4 + R() * 1.6; fronts.push([x - w / 2, w, 8 + R() * 7, 6, k++]); x -= w; }
  x = YARD.x2 + 0.2; while (x < 50) { const w = 4 + R() * 1.6; fronts.push([x + w / 2, w, 8 + R() * 7, 6, k++]); x += w; }
  x = 4; while (x < 38) { const w = 4.4 + R() * 1.6; fronts.push([x + w / 2, w, 7 + R() * 5, YARD.z2 + 0.5, k++]); x += w; }      // dãy nhà sau lưng sân vườn
  x = -48; while (x < 48) { const w = 4 + R() * 1.8; fronts.push([x + w / 2, w, 8 + R() * 9, -19.8, k++, true]); x += w; }
  for (const [cx, w, h, z, i, flip] of fronts) {
    const shop = shops[i % shops.length];
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), face(i, Math.min(4, Math.max(2, Math.round(h / 3.3)))));
    f.position.set(cx, h / 2, flip ? z + 0.01 : z - 0.01); if (!flip) f.rotation.y = Math.PI; S.add(f);
    const back = new THREE.Mesh(GE.box, S_(0xbfb6a6)); back.scale.set(w, h, 8); back.position.set(cx, h / 2, flip ? z - 4.01 : z + 4.01); S.add(back);
    const dz = flip ? 1 : -1;
    for (let fy = 3.3; fy < h - 1; fy += h / Math.max(2, Math.round(h / 3.3))) { const s = new THREE.Mesh(GE.box, S_(0xcfc6b4)); s.scale.set(w - 0.3, 0.1, 0.7); s.position.set(cx, fy, z + dz * 0.35); S.add(s); }
    if (R() < 0.7) { const ac = new THREE.Mesh(GE.box, S_(0xeeeeee)); ac.scale.set(0.8, 0.5, 0.35); ac.position.set(cx + w * 0.25, h * 0.55, z + dz * 0.2); S.add(ac); }
    if (shop) lamps.push([cx, 2, flip ? z + 1.6 : z - 1.4, 0xffe0b0, 4, 5.5]);
    if (!flip) addBlock(cx - w / 2, cx + w / 2, z, z + 8);
  }

  /* Cột điện + dây rối */
  const concrete = S_(0x9a968e), tops = [-29, -15.5, 15.5, 29];
  for (const px of tops) {
    const p = new THREE.Mesh(GE.cyl6, concrete); p.scale.set(0.13, 9, 0.13); p.position.set(px, 4.5, -5.3); S.add(p); addCircle(px, -5.3, 0.15);
    const cross = new THREE.Mesh(GE.box, concrete); cross.scale.set(1.4, 0.1, 0.1); cross.position.set(px, 8.2, -5.3); S.add(cross);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.08, 6, 14), S_(0x1a1a1a)); coil.position.set(px + 0.3, 6.5, -5.15); coil.rotation.y = 0.5; S.add(coil);
    const box2 = new THREE.Mesh(GE.box, S_(0x5a6066)); box2.scale.set(0.4, 0.5, 0.25); box2.position.set(px, 5.5, -5.1); S.add(box2);
  }
  const cab = [];
  for (let i = 1; i < tops.length; i++) for (let c = 0; c < 8; c++) {
    const x1 = tops[i - 1], x2 = tops[i], y1 = 7 + c * 0.2 + R() * 0.3, y2 = 7 + c * 0.2 + R() * 0.3, zz = -5.3 + (R() - 0.5) * 0.5, sag = 0.6 + R() * 1.0;
    for (let s = 0; s < 14; s++) { const a = s / 14, b = (s + 1) / 14; cab.push(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a - Math.sin(a * Math.PI) * sag, zz, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b - Math.sin(b * Math.PI) * sag, zz); }
  }
  for (let c = 0; c < 8; c++) { const px = tops[c % 4]; const y1 = 7 + R(), y2 = 6 + R() * 2; for (let s = 0; s < 10; s++) { const a = s / 10, b = (s + 1) / 10; cab.push(px, y1 + (y2 - y1) * a - Math.sin(a * Math.PI) * 1.2, -5.3 + (-14.2) * a, px, y1 + (y2 - y1) * b - Math.sin(b * Math.PI) * 1.2, -5.3 + (-14.2) * b); } }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3)); scene.add(new THREE.LineSegments(cg, wireM));

  /* Đèn đường */
  for (const [lx, lz, dir] of [[-20, -5.3, -1], [22, -15.2, 1]]) {
    const p = new THREE.Mesh(GE.cyl6, S_(0x5a6066, { metalness: 0.5 })); p.scale.set(0.09, 6.4, 0.09); p.position.set(lx, 3.2, lz); S.add(p);
    const arm = new THREE.Mesh(GE.box, S_(0x5a6066)); arm.scale.set(0.08, 0.08, 1.2); arm.position.set(lx, 6.3, lz + dir * 0.55); S.add(arm);
    const head = new THREE.Mesh(GE.box, B_(0xffc070)); head.scale.set(0.3, 0.1, 0.5); head.position.set(lx, 6.2, lz + dir * 1.1); S.add(head);
  }

  /* Cây xanh */
  [[-24, -4.7, 1.2], [31.1, 14.4, 1.15], [14.5, 14.7, 1.05], [-34, -4.7, 1.0], [34, -4.7, 1.2], [-8, -18, 1.3], [6, -18.2, 1.2], [20, -18, 1], [-22, -18.1, 1.1]].forEach(([tx, tz, s], i) => {
    const { wood, leaves } = treeParts(1 + i % 3);
    for (const [g, m] of [[wood, VC], [leaves, leafMat()]]) { const o = new THREE.Mesh(g, m); o.position.set(tx, 0, tz); o.rotation.y = i * Math.PI / 2; o.scale.setScalar(s); S.add(o); }
    addCircle(tx, tz, 0.5);
  });

  /* Xe máy đậu */
  const parkCols = ['#c4161c', '#1e1e1e', '#e8e8e8', '#2f6fe8', '#7a7a7a', '#3a7a3a'];
  const parkGeos = parkCols.map(c => bikeGeo(c, false));
  const parkSpots = [[-17.2, -3.8], [-18.1, -3.8], [-19, -3.8], [-19.9, -3.8], [-20.8, -3.8], [28.4, -3.8], [29.3, -3.8], [30.2, -3.8], [31.1, -3.8], [32, -3.8], [-17.9, 2.5], [-18.8, 2.5], [-19.7, 2.5]];
  parkSpots.forEach(([px, pz], i) => {
    const b = new THREE.Mesh(parkGeos[i % parkGeos.length], VCG); b.position.set(px, 0, pz); b.rotation.y = (pz < 0 ? 0 : Math.PI) + (R() - 0.5) * 0.3; S.add(b);
    addBlock(px - 0.25, px + 0.25, pz - 0.75, pz + 0.75);
  });

  /* Xe máy chạy ngoài đường */
  const dots = W.dots = dotCloud(28), riders = new Map(); let nDot = 0; W.addDot = (css, a) => { dots.color(nDot, css, a); return nDot++; };
  for (let i = 0; i < 12; i++) {
    const dir = i % 2 ? -1 : 1, g = new THREE.Group(); scene.add(g);
    const col = parkCols[i % parkCols.length]; if (!riders.has(col)) riders.set(col, weld(bikeGeo(col, true)));
    g.add(addLod(new THREE.Mesh(riders.get(col), VCG), 0.06, 10));
    const hl = W.addDot('rgb(255,245,210)'), tl = W.addDot('rgb(255,40,30)'), bp = glow.add('rgba(255,230,170,0.45)', 0, -0.1, 0, 2.4, 5);
    g.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    W.bikes.push({ g, hl, tl, bp, dir, z: dir > 0 ? -12.6 - (i % 3) * 0.5 : -8.2 + (i % 3) * 0.4, speed: 6 + (i * 1.7) % 5, off: i * 19.3 });
  }

  if (NOEL) W.xmas = addXmas(S, scene, W, { addCircle, light });
  scene.add(glow.build(softDot('rgba(255,255,255,1)', 128)), dots.mesh);
  W.staticCount = mergeStatic(S, scene);
  scene.remove(S);
  buildPool(lamps);
  W.captureEnv(); W.bakeShadows();

  W.update = (dt, t) => {
    W.dyn.fans.forEach(f => (f.rotation.z -= dt * 12));
    for (const b of W.bikes) { const span = 120, xx = ((t * b.speed + b.off) % span) - span / 2; const x = b.dir * xx; b.g.position.set(x, -0.1, b.z); dots.set(b.hl, x + b.dir * 0.7, 0.85, b.z, 1.1); dots.set(b.tl, x - b.dir * 0.86, 0.61, b.z, 0.35); glow.move(b.bp, x + b.dir * 3, -0.09, b.z, b.g.rotation.y); }
    W.halo.material.opacity = 0.58 + Math.sin(t * 2.1) * 0.05 + Math.sin(t * 5.3) * 0.03;
    W.sinkGlow.material.opacity = 0.3 + Math.sin(t * 3) * 0.2;
    W.dyn.stage(t, W.hype || 0);
    W.xmas?.(dt, t);
  };
  return W;
}
