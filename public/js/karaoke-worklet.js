// Âm thanh karaoke: nén giọng hát (IMA ADPCM), đổi tần số, chặn khoảng lặng, bộ đệm chống giật và canh nhịp video.
// Phần đầu là hàm thuần (server và test Node dùng chung); cuối file là 2 AudioWorklet cho trình duyệt.
export const RATE = 24000, FRAME = 1440;              // 1 gói = 60 ms giọng hát
export const HEAD = 6, PKT_BYTES = HEAD + FRAME / 2;  // [seq u16][mẫu đầu i16][bậc u8][trống u8] + 4 bit mỗi mẫu
const HOLD = 3;                                       // người nghe đệm sẵn 3 gói
export const LAG = (HOLD + 1) * FRAME / RATE + 0.06;  // video người nghe đi sau ca sĩ chừng này giây cho khớp giọng

/* ---------- IMA ADPCM 4 bit ---------- */
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const MOVE = [-1, -1, -1, -1, 2, 4, 6, 8];
const lim = (v, a, b) => (v < a ? a : v > b ? b : v);
function advance(st, code) {
  const s = STEPS[st.i];
  let d = s >> 3; if (code & 4) d += s; if (code & 2) d += s >> 1; if (code & 1) d += s >> 2;
  st.p = lim(st.p + (code & 8 ? -d : d), -32768, 32767); st.i = lim(st.i + MOVE[code & 7], 0, 88);
}
/* Mỗi gói mang theo trạng thái đầu gói nên rớt gói nào chỉ mất đúng gói đó */
export function encode(pcm, seq, st) {
  const out = new Uint8Array(PKT_BYTES), dv = new DataView(out.buffer);
  dv.setUint16(0, seq & 65535, true); dv.setInt16(2, st.p, true); out[4] = st.i;
  for (let k = 0; k < FRAME; k++) {
    const s = STEPS[st.i]; let d = pcm[k] - st.p, c = 0;
    if (d < 0) { c = 8; d = -d; }
    if (d >= s) { c |= 4; d -= s; } if (d >= s >> 1) { c |= 2; d -= s >> 1; } if (d >= s >> 2) c |= 1;
    advance(st, c); out[HEAD + (k >> 1)] |= k & 1 ? c << 4 : c;
  }
  return out;
}
export function decode(b) {
  if (!(b instanceof Uint8Array) || b.length !== PKT_BYTES) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.length), st = { p: dv.getInt16(2, true), i: lim(b[4], 0, 88) }, pcm = new Float32Array(FRAME);
  for (let k = 0; k < FRAME; k++) { const v = b[HEAD + (k >> 1)]; advance(st, k & 1 ? v >> 4 : v & 15); pcm[k] = st.p / 32768; }
  return { seq: dv.getUint16(0, true), pcm };
}

/* ---------- Tần số của máy → 24 kHz, cắt thành từng gói ---------- */
function lowpass(rate, hz, q) {
  const w = 2 * Math.PI * hz / rate, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a, b1 = (1 - c) / n, b0 = b1 / 2, a1 = -2 * c / n, a2 = (1 - a) / n;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
export class Down {
  constructor(from) {
    this.step = from / RATE; this.at = 0; this.last = 0; this.buf = new Int16Array(FRAME); this.n = 0;
    this.f = from > RATE ? [lowpass(from, 9500, 0.54), lowpass(from, 9500, 1.31)] : [];   // lọc trước cho khỏi rè
  }
  push(input, emit) {
    for (let x of input) {
      for (const f of this.f) x = f(x);
      for (; this.at < 1; this.at += this.step) {
        this.buf[this.n++] = lim((this.last + (x - this.last) * this.at) * 32767, -32768, 32767);
        if (this.n === FRAME) { emit(this.buf); this.buf = new Int16Array(FRAME); this.n = 0; }
      }
      this.at -= 1; this.last = x;
    }
  }
}

/* ---------- Im lặng thì không gửi; mở tiếng thì gửi kèm gói liền trước cho khỏi mất đầu câu ---------- */
export class Gate {
  constructor() { this.seq = 0; this.hang = 8; this.open = true; this.prev = null; this.level = 0; }
  push(pcm) {
    let e = 0; for (const v of pcm) e += v * v;
    this.level = Math.sqrt(e / pcm.length) / 32768;
    const seq = this.seq++, out = [];
    if (this.level > 0.008) this.hang = 6; else if (this.hang) this.hang--;
    if (this.hang) { if (!this.open && this.prev) out.push({ seq: seq - 1, pcm: this.prev }); out.push({ seq, pcm }); }
    this.open = this.hang > 0; this.prev = this.open ? null : pcm;
    return out;
  }
}

/* ---------- Bộ đệm người nghe: mỗi gói có chỗ riêng trên trục thời gian nên khoảng lặng không làm lệch nhịp ---------- */
export class Jitter {
  constructor(rate = RATE) { this.ratio = RATE / rate; this.pos = null; this.slots = new Map(); this.miss = 0; this.late = 0; this.min = 1e9; this.n = 0; this.g = 0; this.v = 0; }
  anchor(seq) { this.pos = (seq - HOLD) * FRAME; for (const k of this.slots.keys()) if (k < seq - HOLD || k > seq + 20) this.slots.delete(k); this.miss = 0; this.min = 1e9; this.n = 0; }
  push(seq, pcm) {
    if (this.pos === null) this.anchor(seq);
    else { const cur = Math.floor(this.pos / FRAME); seq = cur + (((seq - cur) << 16) >> 16); }   // seq 16 bit quay vòng
    let lead = seq - this.pos / FRAME;
    if (lead < 0 && lead > -20 && ++this.miss < 3) { this.late++; return; }                         // tới trễ: bỏ
    if (lead < 0 || lead > HOLD + 5) { this.anchor(seq); lead = HOLD; }                             // trễ liên tục hoặc dồn cục: canh lại
    this.miss = 0; this.slots.set(seq, pcm); this.min = Math.min(this.min, lead);
    if (++this.n >= 50) { if (this.min > HOLD + 0.8) this.pos += (this.min - HOLD) * FRAME; this.min = 1e9; this.n = 0; }   // đệm dư thì rút bớt
  }
  pull(out) {
    if (this.pos === null) return out.fill(0);
    for (let i = 0; i < out.length; i++, this.pos += this.ratio) {
      const k = Math.floor(this.pos), f = Math.floor(k / FRAME), s = this.slots.get(f), j = k - f * FRAME;
      if (f !== this.f) { this.slots.delete(this.f); this.f = f; }
      if (s) { const a = s[j], b = j + 1 < FRAME ? s[j + 1] : this.slots.get(f + 1)?.[0] ?? a; this.v = a + (b - a) * (this.pos - k); }
      this.g += ((s ? 1 : 0) - this.g) * 0.02;   // vào/ra êm, không lụp bụp
      out[i] = this.v * this.g;
    }
    return out;
  }
}

/* ---------- Canh video người nghe theo ca sĩ. e > 0: đang chạy trước ----------
   Lệch ít thì kệ, lệch vừa thì cho chạy nhanh/chậm chút xíu, lệch nhiều mới tua (và không tua dồn dập) */
export function driftPlan(e, m, t) {
  const a = Math.abs(e);
  m.far = a > 1.5 ? (m.far || 0) + 1 : 0; m.off = a > 0.12 ? (m.off || 0) + 1 : 0;   // phải lệch 2 lần đo liền mới chỉnh
  if (m.far >= 2 && t - (m.seekAt ?? -1e9) > 8) { m.seekAt = t; m.far = 0; m.rate = 1; return { rate: 1, seek: true }; }
  m.rate = m.off >= 2 || (m.rate && m.rate !== 1 && a > 0.06) ? (e > 0 ? 0.75 : 1.25) : 1;
  return { rate: m.rate, seek: false };
}

/* ---------- AudioWorklet ---------- */
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('k-mic', class extends AudioWorkletProcessor {
    constructor() { super(); this.on = true; this.down = new Down(sampleRate); this.gate = new Gate(); this.port.onmessage = () => { this.on = false; }; }
    process([input]) {
      if (this.on && input[0]) this.down.push(input[0], pcm => { const send = this.gate.push(pcm); this.port.postMessage({ level: this.gate.level, send }); });
      return this.on;
    }
  });
  registerProcessor('k-voice', class extends AudioWorkletProcessor {
    constructor() { super(); this.j = new Jitter(sampleRate); this.port.onmessage = e => { if (e.data) this.j.push(e.data.seq, e.data.pcm); else this.j = new Jitter(sampleRate); }; }
    process(_, [out]) { this.j.pull(out[0]); return true; }
  });
}
