import * as THREE from 'three';

/* Nạp các phần cơ thể do tools/nan-nguoi.mjs nặn sẵn, tô màu rồi ghép thành một lưới cho mỗi kiểu người */
async function load(tries = 4) {
  for (let i = 1; ; i++) try { const r = await fetch(new URL('../models/nguoi.bin', import.meta.url)); if (!r.ok) throw new Error('nguoi.bin ' + r.status); return await r.arrayBuffer(); } catch (e) {
    if (i >= tries) { const s = document.querySelector('#loading span'); if (s) s.textContent = 'Mạng yếu quá, bạn tải lại trang giúp quán nha!'; throw e; }
    await new Promise(ok => setTimeout(ok, 700 * i));   // mạng điện thoại chập chờn: chờ chút rồi thử lại
  }
}
const buf = await load(), headLen = new DataView(buf).getUint32(0, true);
const META = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headLen)));
export const BIND = { arm: META.arm, leg: META.leg };   // tay dang, chân dang lúc nặn
const PART = new Map(META.parts.map(p => [p.name, p]));
export const hasPart = n => PART.has(n);

function read(p) {
  if (p.data) return p.data;
  let at = 4 + headLen + p.at; const take = (T, n) => { const a = new T(buf, at, n); at += a.byteLength; return a; }, n = p.n;
  return p.data = { q: take(Uint16Array, n * 3), hi: take(Uint16Array, p.i0), lo: take(Uint16Array, p.i1), nor: take(Int8Array, n * 3), ao: take(Uint8Array, n), tint: take(Uint8Array, n), ...(p.skin && { si: take(Uint8Array, n * 4), sw: take(Uint8Array, n * 4) }) };
}

const _c = new THREE.Color(), _t = new THREE.Color();
/* Ửng hồng ở má, mũi, tai, đầu gối, bàn tay; tròng mắt sáng dần xuống dưới; tóc có vệt bóng vòng quanh đầu */
const _w = new THREE.Color('#ffd9b8'), TINT = { da: c => _t.setRGB(c.r * 1.02, c.g * 0.56, c.b * 0.52), trong: () => _t.set('#b8713a'), toc: c => _t.copy(c).lerp(_w, 0.2) };

/* Mặt lấy hướng sáng gần như một khối tròn: đèn quán ở trên cao, để hướng thật thì nửa mặt dưới tối như có râu */
const _n = new THREE.Vector3(), _d = new THREE.Vector3();
const soften = (nor, j, x, y, z) => { _n.set(nor[j], nor[j + 1], nor[j + 2]).normalize(); _d.set(x * 0.9, y + 0.035, z + 0.03).normalize(); const f = Math.min(1, Math.max(0, (z - 0.01) / 0.05)); _n.lerp(_d, 0.68 * f).normalize(); nor[j] = Math.round(_n.x * 127); nor[j + 1] = Math.round(_n.y * 127); nor[j + 2] = Math.round(_n.z * 127); };

/* list: [[tên phần, màu, lúc nào hiện]], extra: hình thêm (mũ), face: đang ghép đầu → các mức chi tiết dùng chung một bộ đỉnh.
   'nham' chỉ hiện khi nhắm mắt, 'mo' chỉ hiện khi mở: xếp tam giác theo thứ tự nhắm | chung | mở rồi chọn khúc cần vẽ, nên chớp mắt không tốn gì thêm.
   Trả về [gần, xa] hoặc [gần, xa, gần nhắm mắt, xa nhắm mắt] */
export function assemble(list, extra = null, face = false) {
  const ps = list.map(([name, col, when = 'chung']) => ({ p: PART.get(name), col, when })), skin = !!ps[0].p.skin, n0 = ps.reduce((s, a) => s + a.p.n, 0), n = n0 + (extra ? extra.attributes.position.count : 0);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), col = new Float32Array(n * 3), si = skin && new Uint8Array(n * 4), sw = skin && new Uint8Array(n * 4), I = [0, 1].map(() => ({ nham: [], chung: [], mo: [] })); let o = 0;
  for (const { p, col: css, when } of ps) {
    const d = read(p); _c.set(css); if (p.slot === 'sang') _c.multiplyScalar(1.7); const t = TINT[p.slot]?.(_c);
    for (let i = 0; i < p.n; i++) {
      const a = d.ao[i] / 255, k = d.tint[i] / 255, j = (o + i) * 3;
      for (let c = 0; c < 3; c++) { pos[j + c] = p.lo[c] + d.q[i * 3 + c] / 65535 * p.size; nor[j + c] = d.nor[i * 3 + c]; }
      if (face && p.slot !== 'toc' && p.slot !== 'no') soften(nor, j, pos[j], pos[j + 1], pos[j + 2]);
      // chỗ khuất tối dần, ngả ấm
      col[j] = (t ? _c.r + (t.r - _c.r) * k : _c.r) * Math.pow(a, 0.8); col[j + 1] = (t ? _c.g + (t.g - _c.g) * k : _c.g) * a; col[j + 2] = (t ? _c.b + (t.b - _c.b) * k : _c.b) * Math.pow(a, 1.08);
    }
    if (skin) { si.set(d.si, o * 4); sw.set(d.sw, o * 4); }
    for (const v of d.hi) I[0][when].push(v + o); for (const v of d.lo) I[1][when].push(v + o);
    o += p.n;
  }
  if (extra) {
    const A = extra.attributes; pos.set(A.position.array, o * 3); col.set(A.color.array, o * 3); for (let i = 0; i < A.normal.array.length; i++) nor[o * 3 + i] = Math.round(A.normal.array[i] * 127);
    for (let i = 0; i < A.position.count; i++) { I[0].chung.push(o + i); I[1].chung.push(o + i); }
  }
  const at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3, true), color: new THREE.BufferAttribute(col, 3), ...(skin && { skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4, true) }) };
  const ix = I.map(({ nham, chung, mo }) => ({ a: new THREE.BufferAttribute(new Uint16Array([...nham, ...chung, ...mo]), 1), n: nham.length, c: chung.length, m: mo.length }));
  const make = ({ a, n, c, m }, shut) => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(a); g.setDrawRange(shut ? 0 : n, c + (shut ? n : m)); return g; };
  return face ? [make(ix[0]), make(ix[1]), make(ix[0], true), make(ix[1], true)] : ix.map(i => make(i));
}
