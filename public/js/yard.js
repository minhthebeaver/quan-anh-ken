// Sân vườn bên phải quán: nền gạch tàu, cây xanh, quầy bia, sân khấu và băng rôn tiệc "UI Say Say"
import * as THREE from 'three';
import { YARD, PARTY, TABLES } from './shared.js';
import { liveTex, fitText, rng } from './util.js';
import { drawBackdrop, drawBanner, drawSign, tunnel } from './saysay.js';

export function buildYard({ S, scene, W, bx, strand, lamps, addBlock, addCircle, S_, GE, darkM, steel, tileTex, tileNormal, rep, light }) {
  const R = rng(88), { x1, x2, z2 } = YARD, w = x2 - x1 + 0.5, d = z2 - 5.6, cx = (x1 + x2) / 2 - 0.1, cz = (6 + z2 + 0.4) / 2, pools = [];
  const T = light ? 0.5 : 1, glowM = (hex, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
  const cyl = (r, h, m, x, y, z, g = GE.cyl) => { const o = new THREE.Mesh(g, m); o.scale.set(r, h, r); o.position.set(x, y, z); S.add(o); return o; };
  const up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), bar = (a, b, r, m) => { const o = new THREE.Mesh(GE.cyl6, m), L = v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).length(); o.scale.set(r, L, r); o.quaternion.setFromUnitVectors(up, v.divideScalar(L)); o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); S.add(o); };

  /* ---- Nền gạch tàu, tường rào ---- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, d), S_(0xffffff, { map: rep(tileTex('#9c6450', 0.12, '#4a332a', 4, 0.2), 10.5, 5.6), normalMap: rep(tileNormal(4, 3, 2), 10.5, 5.6), roughness: 0.62 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cx, 0.004, cz); S.add(ground);
  const wall = S_(0x8d5a46), cap = S_(0xb98a6a), plain = S_(0x877c74);
  bx(0.3, 2.3, z2 - 6 + 0.4, wall, x2 + 0.12, 1.15, (6 + z2 + 0.4) / 2); bx(0.4, 0.1, z2 - 6 + 0.4, cap, x2 + 0.12, 2.34, (6 + z2 + 0.4) / 2);
  bx(w, 2.3, 0.3, wall, cx, 1.15, z2 + 0.25); bx(w, 0.1, 0.4, cap, cx, 2.34, z2 + 0.25);
  bx(12, 7.4, 6.8, plain, 6.24, 3.7, 14.1);   // khối nhà sau bếp
  addBlock(x2 - 0.05, x2 + 0.3, 6, z2 + 1); addBlock(0, 12.3, 10.7, z2 + 1);

  /* ---- Cây xanh ---- */
  const greens = [0x2f6b34, 0x3f8a42, 0x4f9a4c, 0x2a5c38].map(c => S_(c, { roughness: 0.75 })), pot = S_(0xb5633c), pot2 = S_(0x3a4a56);
  const bush = (x, z, k = 1) => { for (let i = 0; i < 5; i++) { const o = new THREE.Mesh(GE.ico, greens[i % 4]), r = (0.2 + R() * 0.14) * k; o.scale.set(r, r * 0.9, r); o.position.set(x + (R() - 0.5) * 0.5 * k, (0.46 + R() * 0.3) * k, z + (R() - 0.5) * 0.34 * k); S.add(o); } };
  const leaf = new THREE.PlaneGeometry(0.16, 1, 1, 5); { const p = leaf.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5; p.setXYZ(i, p.getX(i) * Math.sin(0.25 + t * 2.7), t * 0.95 - t * t * 0.42, t * t * 0.55); } leaf.computeVertexNormals(); }
  const leafM = S_(0x3f9048, { side: THREE.DoubleSide, roughness: 0.6 });
  const palm = (x, z, k = 1) => { cyl(0.2 * k, 0.4 * k, R() < 0.5 ? pot : pot2, x, 0.2 * k, z); for (let i = 0; i < 11; i++) { const o = new THREE.Mesh(leaf, leafM); o.position.set(x, 0.4 * k, z); o.rotation.set(0, i * 2.4, 0); o.scale.setScalar(k * (0.95 + R() * 0.7)); S.add(o); } addCircle(x, z, 0.22 * k); };
  for (let x = 14.4; x < 17; x += 0.8) bush(x, 16.85); for (let x = 28.9; x < 32.7; x += 0.8) bush(x, 16.85);
  for (let z = 6.8; z < 12; z += 0.95) { bx(0.36, 0.34, 0.86, pot2, 32.66, 0.17, z); bush(32.66, z, 0.8); }
  addBlock(32.45, 32.9, 6.2, 12.3);
  for (const [x, z, k] of [[13.05, 13.4, 1.1], [13.1, 7.4, 0.9], [32.2, -4.2, 0.95], [16.6, 15.9, 1.15], [28.7, 15.9, 1.15], [32.2, 5.4, 1.05]]) palm(x, z, k);

  /* ---- Trần dây đèn ---- */
  const H = 5.1;
  for (const x of [17.1, 28.1]) { cyl(0.06, 5.7, steel, x, 2.85, 2.2, GE.cyl8); cyl(0.22, 0.05, steel, x, 0.025, 2.2); addCircle(x, 2.2, 0.16); }
  for (const x of [13.0, 32.8]) { cyl(0.045, H, darkM, x, H / 2, 12.2, GE.cyl8); addCircle(x, 12.2, 0.08); }
  const mid = [17.1, 28.1];
  strand([13.2, 4.9, -4.9], [17.1, 5.6, 2.2], 0.3, 9); strand([32.6, 4.9, -4.9], [28.1, 5.6, 2.2], 0.3, 9);
  for (const [a, b] of [[[17.1, 5.6, 2.2], [12.1, 4.2, 6]], [[17.1, 5.6, 2.2], [13.0, H, 12.2]], [[17.1, 5.6, 2.2], [17.7, 5.5, 16]], [[28.1, 5.6, 2.2], [27.5, 5.5, 16]], [[28.1, 5.6, 2.2], [32.8, H, 12.2]], [[17.1, 5.6, 2.2], [27.5, 5.5, 16]], [[28.1, 5.6, 2.2], [17.7, 5.5, 16]], [[13.0, H, 12.2], [17.7, 5.5, 16]], [[32.8, H, 12.2], [27.5, 5.5, 16]]]) strand(a, b, 0.55, Math.round(Math.hypot(a[0] - b[0], a[2] - b[2]) * 1.5));

  /* ---- Băng rôn căng ngang cổng sân ---- */
  const banT = liveTex(2048 * T, 256 * T, drawBanner), banM = new THREE.MeshBasicMaterial({ map: banT, color: 0xd8d8d8 });
  for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.2), banM); b.position.set(22.6, 4.95, 2.2 + s * 0.012); b.rotation.y = s < 0 ? Math.PI : 0; S.add(b); }
  for (const [x, m] of [[17.8, 17.1], [27.4, 28.1]]) for (const y of [4.38, 5.52]) bar([x, y, 2.2], [m, y + (y > 5 ? 0.1 : -0.1), 2.2], 0.008, darkM);

  /* ---- Sân khấu: phông, giàn, đèn, loa ---- */
  const X = PARTY.x, Z = PARTY.back;
  const bdT = liveTex(2048 * T, 940 * T, drawBackdrop), bd = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 4.4), new THREE.MeshBasicMaterial({ map: bdT, color: new THREE.Color(1.12, 1.12, 1.12) }));
  bd.position.set(X, 2.72, Z); bd.rotation.y = Math.PI; S.add(bd); bx(9.7, 4.5, 0.08, darkM, X, 2.72, Z + 0.06); bx(9.9, 0.5, 0.3, darkM, X, 0.25, Z + 0.1);
  const truss = (a, b, n) => {   // giàn nhôm vuông
    const D = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], vert = Math.abs(D[1]) > Math.abs(D[0]), q = 0.11, C = vert ? [[-q, 0, -q], [q, 0, -q], [q, 0, q], [-q, 0, q]] : [[0, -q, -q], [0, q, -q], [0, q, q], [0, -q, q]], at = (c, k) => [0, 1, 2].map(i => a[i] + c[i] + D[i] * k);
    C.forEach((c, i) => { bar(at(c, 0), at(c, 1), 0.02, steel); if (i !== 2) for (let k = 0; k < n; k++) bar(at(c, k / n), at(C[(i + 1) % 4], (k + 1) / n), 0.009, steel); });
  };
  for (const s of [-1, 1]) { truss([X + s * 5.05, 0, Z - 0.1], [X + s * 5.05, 5.4, Z - 0.1], 9); bx(0.6, 0.05, 0.6, darkM, X + s * 5.05, 0.025, Z - 0.1); }
  truss([X - 5.05, 5.4, Z - 0.1], [X + 5.05, 5.4, Z - 0.1], 15);
  const cy = glowM(0x35e6ff, 1.7), pk = glowM(0xff6ac8, 1.7);
  for (const s of [-1, 1]) {
    bx(0.07, 4.3, 0.05, cy, X + s * 4.86, 2.7, Z - 0.04); for (const [k, m] of [[5.55, pk], [5.85, cy]]) bx(0.08, 2.6 - (k - 5.55) * 2.6, 0.08, m, X + s * k, 1.32 - (k - 5.55) * 1.3, Z - 0.15);
    for (const [y, h] of [[0.46, 0.92], [1.28, 0.72], [1.9, 0.52]]) bx(0.66, h - 0.03, 0.55, darkM, X + s * 6.45, y, Z - 0.35);   // chồng loa
    for (const [y, r] of [[0.46, 0.25], [1.28, 0.2], [1.9, 0.15]]) { const o = new THREE.Mesh(GE.cyl, S_(0x4a4f58, { roughness: 0.5 })); o.rotation.x = Math.PI / 2; o.scale.set(r, 0.04, r); o.position.set(X + s * 6.45, y, Z - 0.635); S.add(o); }
    addBlock(X + s * 6.45 - 0.35, X + s * 6.45 + 0.35, Z - 0.65, Z + 0.4);
  }
  addBlock(X - 5.3, X + 5.3, Z - 0.35, Z + 0.4);
  // thảm sân khấu viền đèn, chỗ đứng chụp hình
  const matT = liveTex(1024 * T, 320 * T, (g, W_, H_) => {
    g.save(); g.scale(W_ / 1024, H_ / 320); tunnel(g, 1024, 320, 512, 60, 12); g.fillStyle = 'rgba(2,6,18,.45)'; g.fillRect(0, 0, 1024, 320);
    g.strokeStyle = '#35e6ff'; g.lineWidth = 6; g.shadowColor = '#35e6ff'; g.shadowBlur = 18; g.strokeRect(14, 14, 996, 292); g.strokeStyle = '#ff8ad4'; g.shadowColor = '#ff8ad4'; g.lineWidth = 5; g.setLineDash([24, 14]); g.beginPath(); g.ellipse(512, 176, 150, 104, 0, 0, 7); g.stroke(); g.setLineDash([]);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; fitText(g, 'CHỤP HÌNH Ở ĐÂY', 512, 176, 230, 30, 900); g.restore();
  });
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.1), new THREE.MeshBasicMaterial({ map: matT, color: 0xb0b0b0 })); mat.rotation.set(-Math.PI / 2, 0, Math.PI); mat.position.set(X, 0.012, 14.25); S.add(mat);
  // đèn vòng chụp hình
  bar([17.3, 0, 12.9], [17.3, 1.65, 12.9], 0.016, darkM); for (const a of [0, 2.1, 4.2]) bar([17.3, 0.3, 12.9], [17.3 + Math.cos(a) * 0.3, 0, 12.9 + Math.sin(a) * 0.3], 0.01, darkM);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.025, 6, 24), glowM(0xffffff, 2)); ring.position.set(17.3, 1.85, 12.9); ring.rotation.y = 1.15; S.add(ring); addCircle(17.3, 12.9, 0.2);
  // bong bóng hai bên phông, bảng "đã đặt bàn"
  const bal = [0x35c6ff, 0xff8ad4, 0xdfe8f2, 0x7a5cf0].map(c => S_(c, { roughness: 0.18, metalness: 0.1 }));
  for (const s of [-1, 1]) for (let i = 0; i < 17; i++) { const o = new THREE.Mesh(GE.sph, bal[(i * 7 + (s > 0 ? 1 : 0)) % 4]), r = 0.13 + R() * 0.1, t = i / 16; o.scale.set(r, r * 1.12, r); o.position.set(X + s * (5.0 + Math.sin(t * 5) * 0.16 + (R() - 0.5) * 0.3), 0.25 + t * 5.1, Z - 0.38 - R() * 0.14); S.add(o); }
  const signT = liveTex(360, 500, drawSign), signM = new THREE.MeshBasicMaterial({ map: signT, color: 0xe0e0e0 });
  for (const t of PARTY.tables) { const z = TABLES[t].z, x = X - 5.15, b = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.0), signM), g = new THREE.Group(); g.position.set(x, 0, z - 0.35); g.rotation.y = Math.PI + 0.5; S.add(g); b.position.set(0, 0.92, 0.035); b.rotation.x = -0.1; g.add(b); bx(0.78, 1.06, 0.03, darkM, 0, 0.92, 0, 0, g).rotation.x = -0.1; for (const q of [-0.3, 0.3]) bx(0.035, 1.5, 0.035, steel, q, 0.74, -0.03, 0, g); addCircle(x, z - 0.35, 0.3); }

  /* ---- Quầy bia hơi: anh Bảy đứng bưng cho khách ngoài sân ---- */
  const wood = S_(0x6b4128), top = S_(0xc9d0d6, { metalness: 0.7, roughness: 0.3 });
  bx(0.8, 0.95, 2.5, wood, 12.85, 0.475, 10.55); bx(0.95, 0.06, 2.62, top, 12.85, 0.98, 10.55); for (let i = 0; i < 6; i++) bx(0.03, 0.8, 0.05, S_(0x8a5a38), 13.27, 0.48, 9.5 + i * 0.42);
  for (let i = 0; i < 3; i++) { cyl(0.17, 0.5, steel, 12.75, 1.26, 9.8 + i * 0.5); cyl(0.175, 0.05, S_([0x2fae66, 0xe8432f, 0xf2b01e][i]), 12.75, 1.3, 9.8 + i * 0.5); bx(0.05, 0.05, 0.05, darkM, 12.95, 1.2, 9.8 + i * 0.5); }
  for (let i = 0; i < 8; i++) cyl(0.04, 0.12, S_(0xe8a020, { roughness: 0.15 }), 13.05 + (i % 2) * 0.13, 1.07, 11.2 + (i >> 1) * 0.12, GE.cyl8);
  const biaT = liveTex(512, 160, (g, W_, H_) => { g.fillStyle = '#101820'; g.fillRect(0, 0, W_, H_); g.strokeStyle = '#ffb03a'; g.lineWidth = 6; g.shadowColor = '#ffb03a'; g.shadowBlur = 20; g.strokeRect(12, 12, W_ - 24, H_ - 24); g.fillStyle = '#ffe2a0'; g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, 'BIA HƠI SÂN VƯỜN', W_ / 2, H_ / 2 + 4, 440, 60, 900); });
  const bia = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.72), new THREE.MeshBasicMaterial({ map: biaT, color: new THREE.Color(1.5, 1.5, 1.5) })); bia.position.set(12.42, 2.35, 10.55); bia.rotation.y = Math.PI / 2; S.add(bia); bx(0.12, 0.84, 2.42, darkM, 12.33, 2.35, 10.55);
  addBlock(12.4, 13.35, 9.25, 11.85);

  /* ---- Góc nướng ngoài trời ---- */
  bx(1.5, 0.08, 0.6, steel, 31.2, 0.84, 7.2 - 3.9); bx(1.5, 0.22, 0.6, darkM, 31.2, 0.7, 3.3); bx(1.36, 0.03, 0.46, glowM(0xff4a10, 1.6), 31.2, 0.885, 3.3); for (const a of [-0.68, 0.68]) for (const b of [-0.24, 0.24]) bx(0.05, 0.62, 0.05, darkM, 31.2 + a, 0.3, 3.3 + b);
  for (let i = 0; i < 9; i++) { bx(0.05, 0.035, 0.4, S_([0xb4602a, 0xe0a060, 0xd8482a][i % 3]), 30.65 + i * 0.14, 0.93, 3.3); }
  addBlock(30.4, 32, 2.95, 3.65);

  /* ---- Ánh sáng nướng sẵn ---- */
  lamps.push([X, 3.2, 14.6, 0x3aa8ff, 17, 7], [X - 1.9, 2.3, 12.9, 0xffc898, 17, 4], [X + 1.9, 2.3, 12.9, 0xffc898, 17, 4], [X - 4.4, 2.6, 14.6, 0xff62cc, 13, 5], [X + 4.4, 2.6, 14.6, 0xff62cc, 13, 5], [X, 4.6, 1.2, 0x7ac8ff, 5, 5.5], [13.6, 2.4, 10.5, 0xffb050, 9, 5], [31.2, 1.5, 3.3, 0xff6a2a, 5, 3.5]);
  for (const [x, z] of [[14.6, 3], [14.4, 14], [30, 9], [30.6, 14.2]]) lamps.push([x, 3.6, z, 0xffb070, 7, 5.5]);
  pools.push([X, 13.9, 6.5, 2.6, 'rgba(50,170,255,.30)'], [X - 5, 14.6, 2.4, 2, 'rgba(255,90,200,.26)'], [X + 5, 14.6, 2.4, 2, 'rgba(255,90,200,.26)'], [X, -8, 6.5, 2.8, 'rgba(70,190,255,.20)', -0.1], [13.9, 10.5, 2, 2, 'rgba(255,170,70,.14)'], [31.2, 3.2, 1.6, 1.4, 'rgba(255,90,30,.25)']);

  /* ---- Đèn quét sân khấu ---- */
  const N = 6, beamG = new THREE.CylinderGeometry(0.045, 0.62, 1, 18, 1, true).translate(0, -0.5, 0), COL = [0x35d6ff, 0xff70d0, 0x7a6aff, 0x7a6aff, 0xff70d0, 0x35d6ff];
  const beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: 'varying float vK; varying vec3 vN, vV, vC; void main(){ vK=uv.y; vC=instanceColor; vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=normalize(normalMatrix*mat3(instanceMatrix)*normal); vV=normalize(-p.xyz); gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying float vK; varying vec3 vN, vV, vC; void main(){ float e=pow(abs(dot(normalize(vN),normalize(vV))),1.6); gl_FragColor=vec4(vC*e*vK*vK*.34,1.); }' });
  const beams = new THREE.InstancedMesh(beamG, beamM, N), c = new THREE.Color(), o3 = new THREE.Object3D(); beams.frustumCulled = false; beams.renderOrder = 3;
  for (let i = 0; i < N; i++) { beams.setColorAt(i, c.set(COL[i])); const o = new THREE.Mesh(GE.cyl8, darkM); o.scale.set(0.09, 0.2, 0.09); o.position.set(X - 4.2 + i * 1.68, 5.2, Z - 0.35); S.add(o); }
  scene.add(beams);
  W.dyn.stage = (t, hype = 0) => {   // hype: 0 lúc thường, 1 khi cả tiệc dzô
    for (let i = 0; i < N; i++) { const s = 0.5 + hype * 1.6, a = t * s + i * 1.3; o3.position.set(X - 4.2 + i * 1.68, 5.1, Z - 0.35); o3.rotation.set(0.62 + Math.sin(a * 0.9) * 0.3, 0, Math.sin(a) * 0.55); o3.scale.set(1 + hype * 0.3, 6.6, 1 + hype * 0.3); o3.updateMatrix(); beams.setMatrixAt(i, o3.matrix); }
    beams.instanceMatrix.needsUpdate = true;
  };
  W.dyn.stage(0);
  return pools;
}
