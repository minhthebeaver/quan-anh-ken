import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { STOOL_H } from '../public/js/shared.js';

/* File model nhân vật do tools/chibi-ai.mjs tạo: đọc lại đúng như public/js/nguoiai.js */
for (const ten of ['khach-nam', 'khach-nu']) {
const b = fs.readFileSync(new URL(`../public/models/${ten}.bin`, import.meta.url)), L = b.readUInt32LE(0), X = JSON.parse(b.toString('utf8', 4, 4 + L)), n = X.n; let at = 4 + L;
const take = (T, k) => { const a = new T(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + k * T.BYTES_PER_ELEMENT)); at += Math.ceil(a.byteLength / 4) * 4; return a; };
const q = take(Uint16Array, n * 3), nor = take(Int8Array, n * 4); take(Uint16Array, n * 2); const si = take(Uint8Array, n * 4), sw = take(Uint8Array, n * 4), hi = take(Uint16Array, X.hi), lo = take(Uint16Array, X.lo), y = Array.from({ length: n }, (_, i) => X.min[1] + q[i * 3 + 1] / 65535 * X.size);

test(ten + ': đủ dữ liệu, ảnh màu nằm đúng cuối file, nhẹ để tải trên điện thoại', () => {
  assert.equal(at + X.anh.bytes, b.length); assert.deepEqual([...b.subarray(at, at + 2)], X.anh.mime === 'image/jpeg' ? [0xff, 0xd8] : [0x89, 0x50]);
  assert.ok(b.length < 600 * 1024, `${b.length} byte`); assert.ok(hi.length / 3 <= 10000); assert.ok(lo.length > 0 && lo.length < hi.length * 0.6);
});
test(ten + ': tam giác trỏ đúng đỉnh, xương trỏ đúng tên, trọng số mỗi đỉnh cộng lại tròn 1', () => {
  assert.ok(Math.max(...hi) < n && Math.max(...lo) < n);
  for (let i = 0; i < n; i++) { assert.equal(sw[i * 4] + sw[i * 4 + 1] + sw[i * 4 + 2] + sw[i * 4 + 3], 255); for (let c = 0; c < 4; c++) assert.ok(si[i * 4 + c] < X.bones.length); }
  for (let i = 0; i < n; i++) { const l = Math.hypot(nor[i * 4], nor[i * 4 + 1], nor[i * 4 + 2]) / 127; assert.ok(l > 0.9 && l < 1.1, 'hướng mặt bằng 0 làm GPU ra NaN rồi loang đen'); }
  assert.ok(X.size < 1.65, 'có đỉnh văng ra xa');
  const used = new Set(); for (let i = 0; i < n * 4; i++) if (sw[i] > 100) used.add(X.bones[si[i]]);
  for (const k of ['pelvis', 'spine', 'head', 'thL', 'thR', 'shL', 'shR', 'upL', 'upR', 'elL', 'elR', 'fgL', 'fgR']) assert.ok(used.has(k), 'không đỉnh nào theo xương ' + k);
});
test(ten + ': chân chạm đất, cao cỡ nhân vật cũ, ngồi vừa ghế nhựa, đầu cứng một khối', () => {
  assert.ok(Math.abs(Math.min(...y)) < 0.005); const h = Math.max(...y); assert.ok(h > 1.4 && h < 1.65, `cao ${h}`);
  const chan = X.pelvis[1] + X.hang[0][1]; assert.ok(STOOL_H + X.dui - chan < 0.2 && STOOL_H + X.dui > chan, 'ngồi lên ghế phải nhấc người lên một chút');
  const head = X.bones.indexOf('head'), eye = X.mat.y; for (let i = 0; i < n; i++) if (y[i] > eye - 0.1) assert.ok(si[i * 4] === head && sw[i * 4] === 255);
  for (let i = 0; i < n; i++) if (y[i] > eye) assert.ok(nor[i * 4 + 3] === 0 || (X.tocVe && nor[i * 4 + 3] === -60));   // vùng đầu để tô đúng màu tóc, da; -60 là chắc chắn tóc
  if (X.tocVe) { let t = 0, sau = 0; for (let i = 0; i < n; i++) if (y[i] > eye + 0.25) { t++; if (nor[i * 4 + 3] === -60) sau++; } assert.ok(sau > t * 0.3, 'tóc phải được đánh dấu, không thì lốm đốm màu da'); }
  for (let i = 0; i < n; i++) if (y[i] < 0.4) assert.equal(nor[i * 4 + 3], 120, 'chân, dép bị coi là thân nên dính màu áo');
});
}
