// Chạy: node --test test/karaoke.test.js – server thật trên cổng ngẫu nhiên, nối bằng socket.io-client
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { attachGame } from '../game.js';
import { parseYt } from '../karaoke.js';
import { RATE, FRAME, PKT_BYTES, encode, decode, Down, Gate, Jitter, driftPlan } from '../public/js/karaoke-worklet.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) assert.fail('chờ quá lâu: ' + f); await wait(15); } };
const ID = 'aaaaaaaaaaa', ID2 = 'bbbbbbbbbbb';

async function boot(t, cfg = {}) {
  const server = http.createServer(), io = new Server(server), game = attachGame(io), clients = [];
  Object.assign(game.kara.cfg, { GAP: 0 }, cfg);
  await new Promise(r => server.listen(0, r));
  t.after(() => { clients.forEach(c => c.close()); io.close(); });
  const url = `http://localhost:${server.address().port}`;
  const join = async (name, extra = {}) => {
    const c = connect(url, { forceNew: true, reconnection: false, transports: ['websocket'] }); clients.push(c);
    c.toasts = []; c.ends = []; c.voice = []; c.claps = []; c.pos = [];
    c.on('k:state', s => (c.s = s)); c.on('toast', m => c.toasts.push(m)); c.on('k:end', e => c.ends.push(e));
    c.on('k:v', b => c.voice.push(b)); c.on('k:clap', d => c.claps.push(d)); c.on('k:pos', d => c.pos.push(d));
    await new Promise(r => c.on('connect', r));
    c.emit('join', { name, token: `token-ca-si-${name}`, ...extra });
    await until(() => c.s);
    return c;
  };
  const add = async (c, link = ID, title) => { c.emit('k:add', { link, title }); await wait(60); };
  // c lên sân khấu và bắt đầu hát
  const sing = async c => { await until(() => c.s.cur?.id === c.id); const n = c.s.cur.n; c.emit('k:go', n); c.emit('k:pos', { n, p: 0, d: 200, s: 1 }); await until(() => c.s.cur?.began); return n; };
  return { game, kara: game.kara, join, add, sing };
}
const tone = (n, f, rate = RATE, a = 0.5) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * f * i / rate));
const pcm16 = x => Int16Array.from(x, v => v * 32767);
const packet = (seq = 0) => encode(pcm16(tone(FRAME, 440)), seq, { p: 0, i: 0 });

test('đọc link YouTube', () => {
  for (const s of [ID, ` ${ID} `, `https://www.youtube.com/watch?v=${ID}`, `https://www.youtube.com/watch?list=x&v=${ID}&t=30s`, `youtube.com/watch?v=${ID}`, `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=abc`, `https://youtube.com/shorts/${ID}`, `https://www.youtube.com/embed/${ID}`, `https://music.youtube.com/watch?v=${ID}&feature=share`, `HTTPS://YOUTU.BE/${ID}`, `Nghe thử nè https://youtu.be/${ID}`])
    assert.equal(parseYt(s), ID, s);
  assert.equal(parseYt('https://youtu.be/A-_4567890z'), 'A-_4567890z');
  for (const s of ['', 'abc', 'x'.repeat(12), `https://evil.com/watch?v=${ID}`, `https://youtube.com.evil.com/watch?v=${ID}`, `https://youtube.com@evil.com/watch?v=${ID}`, `https://notyoutube.com/watch?v=${ID}`,
    'https://youtube.com/watch', 'https://youtube.com/watch?v=<script>al', `https://youtube.com/channel/${ID}`, `javascript:alert("${ID}")`, 'https://', 'x'.repeat(600), null, undefined, 5, {}, [ID], { toString: () => ID }])
    assert.equal(parseYt(s), null, String(typeof s === 'string' ? s : typeof s));
});

test('hàng chờ: thứ tự, giới hạn, chỉ xoá được bài của mình, tên bài được lọc', async t => {
  const { join, add, kara } = await boot(t, { QUEUE: 3 });
  const a = await join('A'), b = await join('B'), c = await join('C');
  await add(a, ID, '<img src=x onerror=1>  Bài   A');
  assert.equal(b.s.cur.id, a.id); assert.equal(b.s.cur.phase, 'ready'); assert.equal(b.s.cur.v, ID);
  assert.ok(!/[<>]/.test(b.s.cur.t)); assert.match(b.s.cur.t, /Bài A$/);
  await add(a, ID2); await add(a, ID2);
  assert.equal(kara.queue.length, 1, 'mỗi người tối đa 2 bài'); assert.match(a.toasts.at(-1), /tối đa 2/);
  await add(b, 'không phải link'); assert.match(b.toasts.at(-1), /không phải/); assert.equal(kara.queue.length, 1);
  await add(b, ID); await add(b, ID2); assert.equal(kara.queue.length, 3);
  await add(c, ID); assert.equal(kara.queue.length, 3); assert.match(c.toasts.at(-1), /đầy/);
  const [qa, qb] = c.s.queue; assert.deepEqual([qa.id, qb.id], [a.id, b.id]);
  c.emit('k:del', qa.n); b.emit('k:del', qa.n); await wait(60); assert.equal(kara.queue.length, 3, 'không xoá được bài người khác');
  b.emit('k:del', qb.n); await until(() => c.s.queue.length === 2);
  assert.ok(!('w' in c.s.queue[0]) && !JSON.stringify(c.s).includes('token'), 'không lộ ví hay mã bí mật');
  assert.equal(a.game, undefined);
});

test('ca sĩ dẫn nhịp; người khác không điều khiển được; hết bài thì tự qua bài kế', async t => {
  const { join, add, sing, kara } = await boot(t);
  const a = await join('A'), b = await join('B');
  await add(a); await add(b, ID2);
  const n = a.s.cur.n;
  b.emit('k:go', n); await wait(60); assert.equal(kara.cur.phase, 'ready', 'người khác không bấm bắt đầu giùm được');
  await sing(a);
  b.emit('k:pos', { n, p: 99, d: 200, s: 2 }); b.emit('k:fail', n); await wait(60);
  assert.equal(kara.cur.n, n); assert.ok(kara.cur.pos < 1);
  a.emit('k:pos', { n, p: 12.5, d: 200, s: 1, t: 'Tên thật <b>' }); await until(() => b.s.cur.pos === 12.5); assert.equal(b.s.cur.t, 'Tên thật b');
  a.emit('k:pos', { n, p: 15, d: 200, s: 0, t: 'đổi tên' }); await until(() => b.pos.some(d => d.pos === 15 && d.play === false));
  assert.equal(kara.cur.title, 'Tên thật b');
  a.emit('k:pos', { n, p: 200, d: 200, s: 2 }); await until(() => b.s.cur?.id === b.id);
  assert.equal(b.ends[0].why, 'end'); assert.equal(b.s.cur.v, ID2); assert.equal(b.s.queue.length, 0);
});

test('bài quá dài, bỏ lượt, tạm dừng quá lâu đều được dọn', async t => {
  const { join, add, sing } = await boot(t, { READY: 0.3, IDLE: 0.4 });
  const a = await join('A'), b = await join('B');
  await add(a); let n = a.s.cur.n; a.emit('k:go', n); a.emit('k:pos', { n, p: 0, d: 3600, s: 1 });
  await until(() => b.ends[0]?.why === 'long');
  await add(a); await until(() => b.ends[1]?.why === 'noshow');
  await wait(1100); await add(a); n = await sing(a); a.emit('k:pos', { n, p: 5, d: 200, s: 0 });
  await until(() => b.ends[2]?.why === 'idle'); assert.equal(b.s.cur, null);
});

test('chỉ ca sĩ đang bật mic mới phát được giọng, và chỉ người mở bảng mới nhận', async t => {
  const { join, add, sing } = await boot(t);
  const a = await join('A'), b = await join('B'), c = await join('C');
  await add(a); await sing(a);
  b.emit('k:tune', true); a.emit('k:tune', true); await wait(40);
  a.emit('k:v', packet(1)); await wait(60); assert.equal(b.voice.length, 0, 'chưa bật mic thì không chuyển');
  b.emit('k:mic', true); b.emit('k:v', packet(2)); await wait(60); assert.equal(b.s.cur.mic, false); assert.equal(a.voice.length, 0, 'người khác không chen giọng vào được');
  a.emit('k:mic', true); await until(() => b.s.cur.mic);
  const p = packet(3); a.emit('k:v', p); await until(() => b.voice.length === 1);
  assert.deepEqual(new Uint8Array(b.voice[0]), p, 'giọng tới nơi nguyên vẹn');
  assert.equal(c.voice.length, 0, 'chưa mở bảng thì không tốn băng thông'); assert.equal(a.voice.length, 0, 'không dội lại ca sĩ');
  b.emit('k:tune', false); await wait(40); a.emit('k:v', packet(4)); await wait(60); assert.equal(b.voice.length, 1);
  b.emit('k:tune', true); a.emit('k:mic', false); await until(() => !b.s.cur.mic); a.emit('k:v', packet(5)); await wait(60); assert.equal(b.voice.length, 1, 'tắt mic là ngưng');
});

test('gói giọng sai kiểu, quá cỡ, gửi dồn dập: bỏ qua, server không lỗi', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const { join, add, sing, kara } = await boot(t);
  const a = await join('A'), b = await join('B');
  await add(a); await sing(a); a.emit('k:mic', true); b.emit('k:tune', true); await until(() => b.s.cur.mic);
  for (const v of [undefined, null, 1, 'x'.repeat(PKT_BYTES), [], {}, { length: PKT_BYTES }, new Uint8Array(0), new Uint8Array(PKT_BYTES - 1), new Uint8Array(PKT_BYTES + 1), new Uint8Array(200000), [new Uint8Array(PKT_BYTES)], { a: new Uint8Array(PKT_BYTES) }]) a.emit('k:v', v);
  await wait(150); assert.equal(b.voice.length, 0);
  for (let i = 0; i < 16; i++) { a.emit('k:v', packet(i)); if (i % 4 === 3) await wait(240); }   // đúng nhịp hát nhưng mạng dồn 4 gói một lúc
  assert.deepEqual(b.voice.map(v => new DataView(new Uint8Array(v).buffer).getUint16(0, true)), [...Array(16).keys()], 'đủ gói, đúng thứ tự'); b.voice.length = 0;
  for (let i = 0; i < 1000; i++) a.emit('k:v', packet(i));
  await wait(400); assert.ok(b.voice.length >= 1 && b.voice.length <= 40, `chặn gửi dồn: lọt ${b.voice.length}/1000`);
  const bad = { toString: 1, valueOf: 1 }, junk = [undefined, null, 0, -1, NaN, 1e99, '', 'constructor', '__proto__', [], {}, bad, { n: bad }, { n: kara.cur.n, p: bad, d: bad, s: bad, t: bad }, { n: kara.cur.n, p: -5, d: -5, s: 1 }, { link: bad, title: bad }, { link: ID, title: bad }, new Uint8Array(9)];
  for (const c of [a, b]) for (const ev of ['k:add', 'k:del', 'k:go', 'k:pos', 'k:fail', 'k:skip', 'k:mic', 'k:tune', 'k:clap', 'k:v']) for (const v of junk) { c.emit(ev, v); c.emit(ev, v, 'không phải hàm'); }
  await wait(300);
  const c = await join('C'); assert.ok(c.connected && c.s, 'server còn sống');
  assert.equal(log.mock.callCount(), 0, 'không sự kiện nào ném lỗi');
  assert.ok(Number.isFinite(kara.cur?.pos ?? 0) && (kara.cur?.pos ?? 0) >= 0);
});

test('qua bài: ca sĩ tự bấm, hoặc quá bán số người có mặt', async t => {
  const { join, add, sing } = await boot(t);
  const a = await join('A'), b = await join('B'), c = await join('C');
  await add(a); let n = await sing(a);
  b.emit('k:skip', n); await until(() => a.s.cur.votes === 1); assert.equal(a.s.cur.need, 2);
  b.emit('k:skip', n); await until(() => a.s.cur.votes === 0);
  b.emit('k:skip', n); await until(() => a.s.cur.votes === 1);
  c.emit('k:skip', n + 5); await wait(60); assert.equal(a.ends.length, 0, 'phiếu cho bài khác không tính');
  c.emit('k:skip', n); await until(() => a.ends[0]?.why === 'vote');
  await add(a); await until(() => a.s.cur); a.emit('k:skip', a.s.cur.n); await until(() => a.ends[1]?.why === 'skip');
});

test('người bỏ phiếu ra về thì phiếu cũng đi, và mức quá bán tính lại', async t => {
  const { join, add, sing } = await boot(t);
  const a = await join('A'), b = await join('B'), c = await join('C'), d = await join('D');
  await add(a); const n = await sing(a);
  b.emit('k:skip', n); c.emit('k:skip', n); await until(() => a.s.cur.votes === 2); assert.equal(a.s.cur.need, 3);
  b.close(); await until(() => a.s.cur.votes === 1); assert.equal(a.s.cur.need, 2); assert.equal(a.ends.length, 0);
  d.close(); await until(() => a.s.cur?.need === 2);
  c.emit('k:skip', n); c.emit('k:skip', n); await wait(60); assert.equal(a.ends.length, 0);
});

test('vỗ tay: đếm chung, ca sĩ không tự vỗ, có trần tốc độ', async t => {
  const { join, add, sing } = await boot(t);
  const a = await join('A'), b = await join('B');
  await add(a); const n = await sing(a);
  a.emit('k:clap', n); for (let i = 0; i < 100; i++) b.emit('k:clap', n);
  await until(() => a.claps.length); const got = a.claps[0]; assert.ok(got.claps >= 1 && got.claps <= 7, String(got.claps)); assert.deepEqual(got.by, [b.id]);
  a.emit('k:skip', n); await until(() => b.ends.length); assert.equal(b.ends[0].claps, got.claps); assert.equal(b.ends[0].name, 'A');
});

test('ca sĩ rớt mạng: giữ chỗ, vào lại hát tiếp nhưng mic phải tắt; đi luôn thì dọn sạch', async t => {
  const { join, add, sing, kara } = await boot(t, { GRACE: 0.8 });
  const a = await join('A'), b = await join('B');
  await add(a); await add(a, ID2); const n = await sing(a); a.emit('k:mic', true); await until(() => b.s.cur.mic);
  a.close(); await until(() => b.s.cur.away); assert.equal(b.s.cur.mic, false); assert.equal(b.s.cur.n, n);
  const a2 = await join('A', { prevId: a.id });
  assert.equal(a2.s.cur.id, a2.id); assert.equal(a2.s.cur.n, n); assert.equal(a2.s.cur.away, false); assert.equal(a2.s.queue[0].id, a2.id); assert.equal(a2.s.cur.mic, false);
  a2.emit('k:pos', { n, p: 30, d: 200, s: 1 }); await until(() => b.pos.some(d => d.pos === 30));
  a2.close(); await until(() => b.ends[0]?.why === 'left'); await until(() => kara.queue.length === 0 && !kara.cur);
});

test('kết nối mới tới trước khi server biết kết nối cũ đã chết; người lạ không nhận vơ được bằng prevId', async t => {
  const { join, add, sing, kara } = await boot(t);
  const a = await join('A'); await add(a); const n = await sing(a);
  const x = await join('X', { prevId: a.id }); assert.equal(x.s.cur.id, a.id); assert.equal(x.s.cur.away, false);
  const a2 = await join('A', { prevId: a.id }); assert.equal(kara.cur.id, a2.id); assert.equal(kara.cur.n, n);
});

test('người vào trễ nhận đúng bài và đúng chỗ đang hát', async t => {
  const { join, add, sing } = await boot(t);
  const a = await join('A'); await add(a, ID, 'Bài thử'); await add(a, ID2); const n = await sing(a);
  a.emit('k:pos', { n, p: 40, d: 200, s: 1 }); await wait(500);
  const b = await join('B'), c = b.s.cur, here = c.pos + (Date.now() / 1000 - c.at);
  assert.equal(c.v, ID); assert.equal(c.phase, 'sing'); assert.equal(c.play, true); assert.equal(b.s.queue.length, 1);
  assert.ok(here > 40.4 && here < 41.5, `phải tới khoảng giây 40,5, được ${here}`);
});

test('ADPCM: nén rồi giải nén vẫn rõ, rớt gói không hỏng gói sau', () => {
  const N = FRAME * 10, x = tone(N, 220, RATE, 0.3).map((v, i) => v + 0.2 * Math.sin(2 * Math.PI * 660 * i / RATE) + 0.1 * Math.sin(2 * Math.PI * 1800 * i / RATE));
  const st = { p: 0, i: 0 }, pk = []; for (let k = 0; k < 10; k++) pk.push(encode(pcm16(x.subarray(k * FRAME, (k + 1) * FRAME)), 65530 + k, st));
  assert.equal(pk[0].length, 726); assert.equal(decode(pk[7]).seq, 1, 'số thứ tự quay vòng 16 bit');
  const snr = k => { const y = decode(pk[k]).pcm; let s = 0, e = 0; for (let i = 0; i < FRAME; i++) { const v = x[k * FRAME + i]; s += v * v; e += (v - y[i]) ** 2; } return 10 * Math.log10(s / e); };
  for (let k = 1; k < 10; k++) assert.ok(snr(k) > 22, `gói ${k}: SNR ${snr(k).toFixed(1)} dB`);   // giải từng gói độc lập, không cần gói trước
  assert.equal(decode(new Uint8Array(10)), null); assert.equal(decode('x'), null);
  const wild = new Uint8Array(PKT_BYTES).fill(255); assert.ok(decode(wild).pcm.every(v => v >= -1 && v <= 1), 'gói rác cũng không vọt biên độ');
});

test('đổi tần số 48/44,1 kHz → 24 kHz giữ đúng cao độ, lọc bớt tiếng rè', () => {
  const run = (rate, f) => { const d = new Down(rate), out = []; const x = tone(rate, f, rate); for (let i = 0; i < x.length; i += 128) d.push(x.subarray(i, i + 128), b => out.push(...b)); return out.slice(FRAME); };
  const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) / 32767;
  for (const rate of [48000, 44100, 16000]) {
    const y = run(rate, 440); let z = 0; for (let i = 1; i < y.length; i++) if (y[i - 1] < 0 && y[i] >= 0) z++;
    assert.ok(Math.abs(z / (y.length / RATE) - 440) < 3, `${rate}: ${z / (y.length / RATE)} Hz`); assert.ok(Math.abs(rms(y) - 0.3535) < 0.02);
  }
  assert.ok(rms(run(48000, 20000)) < 0.03, 'tiếng 20 kHz không được dội thành tiếng rè');
});

test('khoảng lặng không gửi gói; mở tiếng gửi kèm gói liền trước', () => {
  const g = new Gate(), quiet = new Int16Array(FRAME), loud = pcm16(tone(FRAME, 300)); let sent = 0;
  for (let i = 0; i < 60; i++) sent += g.push(quiet).length;
  assert.ok(sent < 10, `im lặng gửi ${sent}/60`);
  assert.deepEqual(g.push(loud).map(p => p.seq), [59, 60]); assert.deepEqual(g.push(loud).map(p => p.seq), [61]);
});

test('bộ đệm người nghe: chịu giật, khoảng lặng không làm lệch nhịp, gói trễ bị bỏ', () => {
  const j = new Jitter(48000), src = tone(FRAME * 60, 440), pk = k => src.slice(k * FRAME, (k + 1) * FRAME), out = [], late = [2, 5, 1, 0, 9, 3, 7, 4];
  // mỗi gói tới trễ 0–9 ms ngẫu nhiên; bỏ hẳn gói 20..29 (ca sĩ nghỉ), gói 40 tới trễ 400 ms
  const at = k => k * 60 + late[k % 8] + (k === 40 ? 400 : 0), todo = [...Array(60).keys()].filter(k => k < 20 || k > 29).sort((a, b) => at(a) - at(b));
  for (let ms = 0; ms < 3800; ms += 2) { while (todo.length && at(todo[0]) <= ms) { const k = todo.shift(); j.push(k, pk(k)); } out.push(...j.pull(new Float32Array(96))); }
  assert.equal(j.late, 1);
  const delay = 0.182, err = (a, b) => { let e = 0, n = 0; for (let i = Math.round(a * 48000); i < b * 48000; i++) { e += (out[i] - 0.5 * Math.sin(2 * Math.PI * 440 * (i / 48000 - delay))) ** 2; n++; } return Math.sqrt(e / n); };
  assert.ok(err(0.4, 1.3) < 0.05, `trước khoảng lặng lệch ${err(0.4, 1.3)}`); assert.ok(err(2.1, 2.5) < 0.05, `sau khoảng lặng vẫn đúng nhịp, lệch ${err(2.1, 2.5)}`);
  assert.ok(out.slice(1.5 * 48000, 1.9 * 48000).every(v => Math.abs(v) < 0.01), 'lúc nghỉ thì im');
});

test('canh nhịp video: lệch ít thì kệ, lệch vừa đổi tốc độ, lệch nhiều mới tua và không tua dồn dập', () => {
  assert.deepEqual(driftPlan(0.1, {}, 0), { rate: 1, seek: false });
  const q = {}; assert.equal(driftPlan(0.5, q, 0).rate, 1, 'một lần đo lệch thì chưa vội'); assert.equal(driftPlan(0.5, q, 0.5).rate, 0.75); assert.equal(driftPlan(-0.5, q, 1).rate, 1.25);
  const m = {}; let e = -40, seeks = 0;
  for (let t = 0; t < 30; t += 0.5) { const p = driftPlan(e, m, t); if (p.seek) { seeks++; e = -0.9; } else e += (p.rate - 1) * 0.5; }   // tua xong còn trễ 0,9 giây
  assert.equal(seeks, 1); assert.ok(Math.abs(e) <= 0.12, `còn lệch ${e}`);
  const k = {}; let n = 0; for (let t = 0; t < 20; t += 0.5) if (driftPlan(9, k, t).seek) n++; assert.ok(n <= 3, `mạng kẹt cũng chỉ tua ${n} lần trong 20 giây`);
});
