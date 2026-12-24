// Chạy: node --test test/rig-glb.test.js – gắn xương cho người mẫu tự sinh rồi kiểm tra kết quả
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BONES, RigError, mapBone, rigGlb, shrinkImage } from '../tools/rig-glb.mjs';
import { makeBody, palette } from '../tools/body-mau.mjs';
import { mul4, readAccessor, readGlb, readImage } from '../tools/glb.mjs';

const H = 1.83, B = Object.fromEntries(BONES.map((n, i) => [n, i])), cache = new Map();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a.toFixed(3)}, cần ${b} ± ${tol}`);
/* Người mẫu + kết quả rig, đọc lại từ chính file GLB xuất ra */
function rigged(o = {}, opt) {
  const key = JSON.stringify([o, opt]); if (cache.has(key)) return cache.get(key);
  const r = rigGlb(makeBody({ cell: 0.026, ...o }), opt), g = readGlb(r.glb), a = g.json.meshes[0].primitives[0].attributes, [pos, joints, weights, ibm] = [a.POSITION, a.JOINTS_0, a.WEIGHTS_0, g.json.skins[0].inverseBindMatrices].map(i => readAccessor(g, i));
  const n = pos.length / 3, verts = Array.from({ length: n }, (_, v) => ({ x: pos[v * 3], y: pos[v * 3 + 1], z: pos[v * 3 + 2], w: Object.fromEntries([0, 1, 2, 3].flatMap(c => (weights[v * 4 + c] ? [[BONES[joints[v * 4 + c]], weights[v * 4 + c]]] : []))) }));
  const out = { ...r, g, verts, ibm }; cache.set(key, out); return out;
}
/* Tính vị trí đỉnh sau khi xoay vài khớp quanh trục X (giống setPose), {} là tư thế nghỉ */
function pose(r, rot = {}) {
  const nodes = r.g.json.nodes, parent = []; nodes.forEach((n, i) => (n.children || []).forEach(c => (parent[c] = i)));
  const local = i => { const a = rot[nodes[i].name] || 0, c = Math.cos(a), s = Math.sin(a), t = nodes[i].translation; return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, ...t, 1]; }, world = i => (parent[i] === undefined ? local(i) : mul4(world(parent[i]), local(i)));
  const M = BONES.map((_, i) => mul4(world(i), Array.from(r.ibm.subarray(i * 16, i * 16 + 16))));
  return r.verts.map(v => { const p = [0, 0, 0]; for (const [b, w] of Object.entries(v.w)) { const m = M[B[b]]; for (let k = 0; k < 3; k++) p[k] += w * (m[k] * v.x + m[4 + k] * v.y + m[8 + k] * v.z + m[12 + k]); } return p; });
}
const range = (a, k) => a.reduce(([lo, hi], p) => [Math.min(lo, p[k]), Math.max(hi, p[k])], [Infinity, -Infinity]);
const T = { arm: 90, ao: [250, 250, 250] }, A = { arm: 42 };

for (const [name, o] of [['chữ T', T], ['chữ A', A], ['nữ, chữ T', { ...T, nu: true, head: 1.25 }], ['phục vụ đeo tạp dề', { arm: 80, apron: true, shorts: true }]]) test(`trọng số da hợp lệ, không lem giữa các chi (${name})`, () => {
  const r = rigged(o), J = r.info.joints, count = {};
  const legOf = s => Object.entries(s).filter(([b]) => /^(th|knH|sh|ft|hipH)_/.test(b)), armBone = b => /^(up|elH|el|fg|shH)_/.test(b);
  for (const v of r.verts) {
    near(Object.values(v.w).reduce((a, b) => a + b, 0), 1, 1e-6, 'tổng trọng số');
    const side = v.x > 0 ? 'L' : 'R', other = side === 'L' ? '_R' : '_L', arm = Math.abs(v.x) > 0.3;
    if (v.y < 0.55 && !arm) { count.leg = (count.leg || 0) + 1; assert.ok(legOf(v.w).length && !Object.keys(v.w).some(b => b.endsWith(other) || armBone(b)), `chân ${side} tại ${v.x.toFixed(2)},${v.y.toFixed(2)} dính ${JSON.stringify(v.w)}`); }
    if (arm && v.y > 0.6) { count.arm = (count.arm || 0) + 1; assert.ok(Object.keys(v.w).every(b => armBone(b) && b.endsWith(side) || b === 'spine'), `tay ${side} dính ${JSON.stringify(v.w)}`); }
    if (Math.abs(v.x) < 0.2 && v.y > 1.0 && v.y < J.up_L[1] - 0.16 && !arm) { count.body = (count.body || 0) + 1; const a = Object.entries(v.w).filter(([b]) => armBone(b)).reduce((s, [, w]) => s + w, 0); assert.ok(a < 0.2, `hông/sườn tại ${v.x.toFixed(2)},${v.y.toFixed(2)} bị tay kéo ${a.toFixed(2)}`); }
    if (v.y > H - 0.15) { count.head = (count.head || 0) + 1; assert.deepEqual(Object.keys(v.w), ['head']); }
  }
  for (const k of ['leg', 'arm', 'body', 'head']) assert.ok(count[k] > 40, `phải kiểm được nhiều đỉnh ${k}, chỉ có ${count[k]}`);
});

test('chuẩn hoá chiều cao, gốc và hướng mặt dù file gốc to nhỏ, xoay, lệch bất kỳ', () => {
  for (const o of [{ ...T, yaw: 90, scale: 0.3, offset: [5, -2, 1] }, { ...T, yaw: 180, scale: 120 }, { ...A, yaw: 33, offset: [0, 7, 0] }]) {
    const { verts, info } = rigged(o), p = verts.map(v => [v.x, v.y, v.z]), y = range(p, 1), x = range(p, 0), toe = range(p.filter(q => q[1] < 0.05), 2), face = range(p.filter(q => q[1] > 1.5), 2);
    near(y[0], 0, 0.002, 'bàn chân'); near(y[1], H, 0.002, 'đỉnh đầu'); near(x[0] + x[1], 0, 0.03, 'giữa hai tay');
    assert.ok(toe[1] > 0.12 && -toe[0] < toe[1] * 0.8, `mũi chân phải hướng +Z, đang ${toe}`); near(info.armDeg, o.arm, 5, 'góc dang tay'); assert.ok(face[1] > 0.1);
  }
  const back = rigged({ ...T, cell: 0.026 }, { turn: 180 }), toe = range(back.verts.filter(v => v.y < 0.05).map(v => [v.x, v.y, v.z]), 2); assert.ok(-toe[0] > toe[1], '--quay 180 phải lật ngược hướng mặt');
});

test('khớp ước lượng nằm đúng chỗ với mọi góc dang tay', () => {
  for (const [arm, thin] of [[90, 1], [90, 1.35], [65, 1], [42, 1], [28, 1]]) {
    const { info } = rigged({ arm, thin }), k = info.scale, a = arm * Math.PI / 180, at = d => [(0.185 + Math.sin(a) * d) * k, (1.42 - Math.cos(a) * d) * k], off = (j, q) => Math.hypot(j[0] - q[0], j[1] - q[1]);
    assert.ok(off(info.joints.up_L, at(0)) < 0.03, `vai lệch ${off(info.joints.up_L, at(0)).toFixed(3)} m ở góc ${arm}`); assert.ok(off(info.joints.el_L, at(0.27)) < 0.03, `khuỷu lệch ở góc ${arm}`);
    near(info.joints.th_L[1], 0.88 * k, 0.03, 'háng'); near(info.joints.sh_L[1], 0.47 * k, 0.03, 'gối');
  }
});

test('tư thế nghỉ: tay buông thẳng như makeChar(), thân và chân giữ nguyên', () => {
  for (const o of [T, A]) {
    const r = rigged(o), p = pose(r), hand = r.verts.flatMap((v, i) => (v.w.fg_L > 0.9 ? [p[i]] : [])), J = r.info.joints; assert.ok(hand.length > 10);
    near(hand.reduce((s, q) => s + q[0], 0) / hand.length, J.up_L[0], 0.04, 'bàn tay nằm dưới vai'); assert.ok(range(hand, 1)[1] < 0.98 && range(hand, 1)[0] > 0.6, 'bàn tay ngang hông');
    const y = range(p, 1); near(y[0], 0, 0.004, 'bàn chân'); near(y[1], H, 0.004, 'đỉnh đầu');
  }
});

test('co chân trái thì chân phải đứng yên, bàn chân trái đưa ra trước', () => {
  const r = rigged(T), a = pose(r), b = pose(r, { th_L: -1.5, sh_L: 1.4 }); let foot = 0;
  r.verts.forEach((v, i) => {
    const move = Math.hypot(b[i][0] - a[i][0], b[i][1] - a[i][1], b[i][2] - a[i][2]);
    if (v.x < -0.02 && v.y < 0.7) assert.ok(move < 1e-6, 'chân phải bị kéo theo'); if (v.y > 1.2) assert.ok(move < 1e-6, 'thân trên bị kéo theo');
    if (v.x > 0 && v.y < 0.05 && v.z < 0.05) { foot++; assert.ok(b[i][2] - a[i][2] > 0.3 && b[i][1] - a[i][1] > 0.3); }
  });
  assert.ok(foot > 5);
});

test('file đã có xương thì dùng lại xương đó', () => {
  const r = rigged({ ...T, rig: true, yaw: 90, scale: 2 }), J = r.info.joints, k = r.info.scale * 2;
  assert.equal(r.info.fromSkin, true); near(J.up_L[0], 0.185 * k, 0.01, 'vai trái'); near(J.el_L[0], 0.455 * k, 0.01, 'khuỷu trái'); near(J.sh_L[1], 0.47 * k, 0.015, 'gối trái');
  for (const v of r.verts) { if (v.y < 0.3) assert.ok(Object.keys(v.w).every(b => /^(sh|ft|knH)_/.test(b) && b.endsWith(v.x > 0 ? 'L' : 'R'))); }
  const p = pose(r), y = range(p, 1); near(y[0], 0, 0.01, 'bàn chân'); near(y[1], H, 0.01, 'đỉnh đầu');
  for (const [n, b] of [['mixamorig:LeftArm', 'up_L'], ['mixamorig:RightForeArm', 'el_R'], ['L_Thigh', 'th_L'], ['calf_r', 'sh_R'], ['LeftHandIndex1', 'fg_L'], ['L_Clavicle', 'spine'], ['Hips', 'pelvis'], ['Head', 'head'], ['blabla', null]]) assert.equal(mapBone(n), b, n);
});

test('file hỏng hoặc dáng không dùng được thì báo lỗi tiếng Việt rõ ràng', () => {
  const c = { cell: 0.03 }, bad = (f, re) => assert.throws(f, e => e instanceof RigError && re.test(e.message) || assert.fail(`cần ${re}, nhận: ${e.stack}`));
  bad(() => rigGlb(makeBody({ ...c, arm: 12, fused: true })), /Tay .* dính vào thân/);
  bad(() => rigGlb(makeBody({ ...c, ...T, lying: true })), /không đứng thẳng/);
  for (const two of [0.9, 2.2]) bad(() => rigGlb(makeBody({ ...c, arm: 35, two })), /nhiều nhân vật/);
  bad(() => rigGlb(makeBody(c), { up: '-y' }), /lộn ngược|không/);
  bad(() => rigGlb(makeBody(c), { maxFaces: 3000 }), /quá nặng/);
  bad(() => rigGlb(Buffer.from('PK day la file zip, khong phai glb')), /không phải GLB/);
  bad(() => rigGlb(makeBody(c).subarray(0, 5000)), /tải lại/);
  const j = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, extensionsRequired: ['KHR_draco_mesh_compression'] }).padEnd(100)), h = Buffer.alloc(20); [0x46546c67, 2, 120, 100, 0x4e4f534a].forEach((v, i) => h.writeUInt32LE(v, i * 4));
  bad(() => rigGlb(Buffer.concat([h, j])), /Draco/);
});

test('giữ đủ ảnh màu, normal, độ nhám; thu nhỏ còn 1024 và 512', { skip: process.platform !== 'win32' && 'cần Windows để thu nhỏ ảnh' }, () => {
  const seen = [], r = rigGlb(makeBody({ ...T, cell: 0.03, pbr: true, texCell: 512 }), { shrink: (img, say, max) => { const s = shrinkImage(img, say, max); seen.push([max, s.mime]); return s; } }), g = readGlb(r.glb), m = g.json.materials[0];
  assert.deepEqual(r.notes, []); assert.deepEqual(seen, [[1024, 'image/jpeg'], [512, 'image/jpeg'], [512, 'image/jpeg']]);
  const width = i => { const b = readImage(g, i).bytes; for (let p = 2; p < b.length;) { if (b[p + 1] >= 0xc0 && b[p + 1] <= 0xc2) return b.readUInt16BE(p + 7); p += 2 + b.readUInt16BE(p + 2); } };
  assert.equal(width(m.pbrMetallicRoughness.baseColorTexture.index), 1024); assert.equal(width(m.normalTexture.index), 512); assert.equal(width(m.pbrMetallicRoughness.metallicRoughnessTexture.index), 512);
  assert.ok(palette(T, 512).length > readImage(g, 0).bytes.length);
});

test('thứ tự xương trong game khớp với công cụ', () => {
  const src = fs.readFileSync(new URL('../public/js/glbchar.js', import.meta.url), 'utf8'), list = /const BONES = \[([^\]]+)\]/.exec(src)[1].split(',').map(s => s.trim().replace(/'/g, ''));
  assert.deepEqual(list, BONES);
});
