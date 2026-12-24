// File nhân vật nặn sẵn (public/models/nguoi.bin): đủ phần, dữ liệu lành. Hướng mặt bằng 0 làm GPU ra NaN rồi loang đen cả màn hình.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const b = fs.readFileSync(new URL('../public/models/nguoi.bin', import.meta.url)), n = b.readUInt32LE(0), head = JSON.parse(b.subarray(4, 4 + n).toString());
const names = new Set(head.parts.map(p => p.name)), HAIR = { nam: ['ngan', 'dinh', 'vuot', 'hoi'], nu: ['dai', 'duoi', 'bui', 'ngang', 'chung'] };

test('đủ mọi phần mà human.js cần', () => {
  for (const g of ['nam', 'nu']) {
    const need = ['ao', 'nut', 'cuc', 'tui', 'co', 'tay', 'cobe', 'quandai', 'quandui', 'chan', 'banchan', 'dep', 'tapde', 'tuitapde', 'dau', 'ma', 'mat', 'trong', 'dongtu', 'long', 'may', 'mi', 'nham', 'nham_da', 'cuoi', 'luoi', 'rang', 'mim', 'meo', 'kinh', ...(g === 'nam' ? ['ria'] : ['no']), ...HAIR[g].map(h => 'toc_' + h), ...(g === 'nam' ? ['ao_bung', 'nut_bung', 'cuc_bung'] : [])];
    for (const p of need) assert.ok(names.has(`${g}_${p}`), `thiếu ${g}_${p}`);
  }
  for (const p of ['ao', 'nut', 'cuc', 'nepao', 'co', 'tay', 'cobe', 'quandai', 'that', 'khoa', 'giay', 'dau', 'ma', 'mat', 'trong', 'dongtu', 'long', 'may', 'mi', 'nepmi', 'nham', 'nham_da', 'cuoi', 'rang', 'luoi', 'ria', 'nepcuoi', 'toc_ken']) assert.ok(names.has(`ken_${p}`), `thiếu ken_${p}`);
  assert.ok(b.length < 850 * 1024, `file ${Math.round(b.length / 1024)} KB, quá nặng cho điện thoại`);
});

test('chỉ số, hướng mặt và trọng số xương đều hợp lệ', () => {
  for (const p of head.parts) {
    let at = 4 + n + p.at; const size = p.n * 6 + (p.i0 + p.i1) * 2 + p.n * 5 + (p.skin ? p.n * 8 : 0);
    assert.ok(size <= p.len && at + p.len <= b.length && at % 4 === 0, `${p.name}: sai kích thước`); at += p.n * 6;
    assert.ok(p.i0 > 0 && p.i0 % 3 === 0 && p.i1 % 3 === 0, `${p.name}: số tam giác lẻ`);
    for (let i = 0; i < p.i0 + p.i1; i++) assert.ok(b.readUInt16LE(at + i * 2) < p.n, `${p.name}: chỉ số ra ngoài`); at += (p.i0 + p.i1) * 2;
    for (let i = 0; i < p.n; i++) { const l = Math.hypot(b.readInt8(at + i * 3), b.readInt8(at + i * 3 + 1), b.readInt8(at + i * 3 + 2)) / 127; assert.ok(l > 0.9 && l < 1.1, `${p.name}: hướng mặt hỏng ở đỉnh ${i} (${l.toFixed(2)})`); } at += p.n * 5;
    if (p.skin) for (let i = 0; i < p.n; i++) { let s = 0; for (let k = 0; k < 4; k++) { assert.ok(b[at + i * 4 + k] < 18, `${p.name}: xương lạ`); s += b[at + p.n * 4 + i * 4 + k]; } assert.equal(s, 255, `${p.name}: tổng trọng số đỉnh ${i}`); }
  }
});
