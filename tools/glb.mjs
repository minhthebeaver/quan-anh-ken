// Đọc / ghi file GLB (glTF 2.0) bằng Node thuần, không cần thư viện.

/* Lỗi do file đầu vào không dùng được: in thẳng câu tiếng Việt cho người dùng, không kèm stack */
export class RigError extends Error {}

const COMP = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 0], 5126: ['getFloat32', 4, 0] };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const PACKED = { KHR_draco_mesh_compression: 'Draco', EXT_meshopt_compression: 'Meshopt', KHR_texture_basisu: 'KTX2/Basis' };

export function readGlb(buf) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw new RigError('File không phải GLB. Trên Tripo hãy chọn tải về dạng GLB, không phải FBX/OBJ/ZIP.');
  if (buf.readUInt32LE(4) !== 2) throw new RigError('File GLB phiên bản cũ, cần glTF 2.0.');
  let json = null, bin = Buffer.alloc(0);
  for (let p = 12; p + 8 <= buf.length;) {
    const len = buf.readUInt32LE(p), type = buf.readUInt32LE(p + 4);
    if (p + 8 + len > buf.length) throw new RigError('File GLB bị cụt, có thể tải chưa xong. Hãy tải lại.');
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 0x4e4f534a) { try { json = JSON.parse(data.toString('utf8')); } catch { throw new RigError('File GLB hỏng (không đọc được phần mô tả). Hãy tải lại.'); } }
    else if (type === 0x004e4942) bin = data;
    p += 8 + len;
  }
  if (!json) throw new RigError('File GLB hỏng (thiếu phần mô tả). Hãy tải lại.');
  for (const e of json.extensionsRequired || []) if (PACKED[e]) throw new RigError(`File GLB đang nén kiểu ${PACKED[e]}, công cụ không đọc được. Hãy tải lại bản không nén.`);
  return { json, bin };
}

const bytesOf = (g, i) => {
  const v = g.json.bufferViews[i], b = g.json.buffers[v.buffer || 0];
  if (b.uri) throw new RigError('File GLB trỏ sang file dữ liệu bên ngoài. Hãy xuất lại thành một file GLB duy nhất.');
  return g.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
};

/* Trả về Float64Array, số nguyên chuẩn hoá đã đổi sang 0..1 / -1..1 */
export function readAccessor(g, i) {
  const a = g.json.accessors[i], k = NUM[a.type], [get, size, div] = COMP[a.componentType], out = new Float64Array(a.count * k);
  if (a.sparse) throw new RigError('File GLB dùng dữ liệu dạng thưa (sparse), công cụ chưa hỗ trợ.');
  if (a.bufferView === undefined) return out;
  const b = bytesOf(g, a.bufferView), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), stride = g.json.bufferViews[a.bufferView].byteStride || k * size;
  for (let n = 0; n < a.count; n++) for (let c = 0; c < k; c++) {
    const v = dv[get]((a.byteOffset || 0) + n * stride + c * size, true);
    out[n * k + c] = a.normalized && div ? Math.max(-1, v / div) : v;
  }
  return out;
}

export function readImage(g, texIndex) {
  const tex = g.json.textures?.[texIndex]; if (!tex) return null;
  const img = g.json.images?.[tex.extensions?.EXT_texture_webp?.source ?? tex.source]; if (!img) return null;
  if (img.bufferView !== undefined) return { mime: img.mimeType, bytes: Buffer.from(bytesOf(g, img.bufferView)) };
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(img.uri || '');
  if (!m) throw new RigError('Ảnh texture nằm ngoài file GLB. Hãy tải lại bản GLB có kèm texture.');
  return { mime: m[1], bytes: Buffer.from(m[2], 'base64') };
}

export function writeGlb(json, bin) {
  const pad = (b, fill) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - b.length % 4, fill)]) : b);
  const j = pad(Buffer.from(JSON.stringify(json)), 0x20), b = pad(bin, 0), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + b.length, 8);
  head.writeUInt32LE(j.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  mid.writeUInt32LE(b.length, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, j, mid, b]);
}

/* Gom nhiều mảng thành một bin: add(typedArray, accessor?) trả về chỉ số accessor (hoặc bufferView nếu không có accessor) */
export function binBuilder() {
  const parts = [], bufferViews = [], accessors = []; let size = 0;
  return {
    bufferViews, accessors, bin: () => Buffer.concat(parts),
    add(arr, acc, view = {}) {
      const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), gap = (4 - b.length % 4) % 4;
      bufferViews.push({ buffer: 0, byteOffset: size, byteLength: b.length, ...view });
      parts.push(b); if (gap) parts.push(Buffer.alloc(gap)); size += b.length + gap;
      return acc ? accessors.push({ bufferView: bufferViews.length - 1, ...acc }) - 1 : bufferViews.length - 1;
    }
  };
}

/* ---------- Ma trận 4x4 (cột trước, như glTF) ---------- */
export const mul4 = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const nodeMatrix = n => {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
};

/* Gộp mọi mesh trong cảnh về toạ độ thế giới. Nếu file đã có xương thì trả kèm trọng số theo chỉ số node. */
export function loadScene(g) {
  const { json } = g, nodes = json.nodes || [], world = [], parent = nodes.map(() => -1);
  nodes.forEach((n, i) => (n.children || []).forEach(c => (parent[c] = i)));
  const W = i => (world[i] ??= parent[i] < 0 ? nodeMatrix(nodes[i]) : mul4(W(parent[i]), nodeMatrix(nodes[i])));
  const live = new Set(), visit = i => { if (!live.has(i)) { live.add(i); (nodes[i].children || []).forEach(visit); } };
  (json.scenes?.[json.scene || 0]?.nodes || nodes.map((_, i) => i).filter(i => parent[i] < 0)).forEach(visit);

  const pos = [], nor = [], uv = [], idx = [], sj = [], sw = [], parts = [];
  let skinned = false, noNormal = false;
  for (const ni of live) {
    const n = nodes[ni]; if (n.mesh === undefined) continue;
    const skin = n.skin === undefined ? null : json.skins[n.skin];
    let JM = null;
    if (skin) {
      const ibm = skin.inverseBindMatrices === undefined ? null : readAccessor(g, skin.inverseBindMatrices);
      JM = skin.joints.map((j, k) => (ibm ? mul4(W(j), Array.from(ibm.subarray(k * 16, k * 16 + 16))) : W(j)));
    }
    for (const pr of json.meshes[n.mesh].primitives) {
      if ((pr.mode ?? 4) !== 4 || pr.attributes.POSITION === undefined) continue;
      const P = readAccessor(g, pr.attributes.POSITION), N = pr.attributes.NORMAL === undefined ? null : readAccessor(g, pr.attributes.NORMAL);
      const bct = json.materials?.[pr.material]?.pbrMetallicRoughness?.baseColorTexture, tr = bct?.extensions?.KHR_texture_transform;
      const uvSet = pr.attributes[`TEXCOORD_${tr?.texCoord ?? bct?.texCoord ?? 0}`], T = uvSet === undefined ? null : readAccessor(g, uvSet);
      const J = JM && pr.attributes.JOINTS_0 !== undefined ? readAccessor(g, pr.attributes.JOINTS_0) : null, Wt = J ? readAccessor(g, pr.attributes.WEIGHTS_0) : null;
      const base = pos.length / 3, count = P.length / 3, M0 = W(ni);
      if (!N) noNormal = true;
      let flip = false;
      for (let v = 0; v < count; v++) {
        let M = M0;
        if (J) {
          M = new Array(16).fill(0); let sum = 0;
          for (let c = 0; c < 4; c++) sum += Wt[v * 4 + c];
          for (let c = 0; c < 4; c++) { const w = Wt[v * 4 + c] / (sum || 1); if (w) { const m = JM[J[v * 4 + c]]; for (let e = 0; e < 16; e++) M[e] += m[e] * w; } }
          skinned = true;
        }
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        pos.push(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]);
        // pháp tuyến nhân ma trận phụ hợp để đúng cả khi node co giãn không đều hoặc lật gương
        const [a, b, c, , d, e, f, , i, j, k] = M, C = [e * k - f * j, f * i - d * k, d * j - e * i, c * j - b * k, a * k - c * i, b * i - a * j, b * f - c * e, c * d - a * f, a * e - b * d];
        const det = a * C[0] + b * C[1] + c * C[2]; if (det < 0) flip = true;
        if (N) { const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2], s = det < 0 ? -1 : 1, X = s * (C[0] * nx + C[3] * ny + C[6] * nz), Y = s * (C[1] * nx + C[4] * ny + C[7] * nz), Z = s * (C[2] * nx + C[5] * ny + C[8] * nz), l = Math.hypot(X, Y, Z) || 1; nor.push(X / l, Y / l, Z / l); }
        else nor.push(0, 0, 0);
        let u = T ? T[v * 2] : 0, t = T ? T[v * 2 + 1] : 0;
        if (tr) { const r = tr.rotation || 0, [sx, sy] = tr.scale || [1, 1], [ox, oy] = tr.offset || [0, 0], U = u * sx, V = t * sy; u = Math.cos(r) * U + Math.sin(r) * V + ox; t = -Math.sin(r) * U + Math.cos(r) * V + oy; }
        uv.push(u, t);
        for (let c = 0; c < 4; c++) { sj.push(J ? skin.joints[J[v * 4 + c]] : -1); sw.push(J ? Wt[v * 4 + c] : 0); }
      }
      const I = pr.indices === undefined ? Float64Array.from({ length: count }, (_, k) => k) : readAccessor(g, pr.indices), start = idx.length;
      for (let t = 0; t + 2 < I.length; t += 3) idx.push(base + I[t], base + I[t + (flip ? 2 : 1)], base + I[t + (flip ? 1 : 2)]);
      parts.push({ start, count: idx.length - start, material: pr.material });
    }
  }
  if (!idx.length) throw new RigError('File GLB không có mô hình nào bên trong.');
  return { pos: Float64Array.from(pos), nor: Float64Array.from(nor), uv: Float64Array.from(uv), idx: Uint32Array.from(idx), parts, noNormal, skin: skinned ? { j: sj, w: sw, nodes, parent, world: W } : null };
}
