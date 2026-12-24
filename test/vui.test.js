// Chuyện vui quanh quán: vé số, anh Ken, xiếc, chụp hình, chó mèo, tiệc UI Say Say; và bố trí bàn, đường đi
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { attachGame } from '../game.js';
import { START_MONEY, TABLES, seatPos, VESO, VESO_ROUTE, KEN, KEN_CUP, KEN_SPEED, KEN_RUSH, kenState, kenPath, kenTurn, kenSpot, pathLen, pointAt, strollState, XIEC, PARTY } from '../public/js/shared.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), once = (c, ev, ms = 2500) => new Promise((ok, no) => { const h = setTimeout(() => no(new Error(`không nhận được "${ev}"`)), ms); c.once(ev, d => { clearTimeout(h); ok(d); }); });
const none = async (c, ev, ms = 250) => { let n = 0; const f = () => n++; c.on(ev, f); await wait(ms); c.off(ev, f); assert.equal(n, 0, `không được có "${ev}"`); };
/* Chỉnh giờ của server cho đúng lúc cần thử (giây, theo chu kỳ) */
const real = Date.now; let shift = 0; Date.now = () => real() + shift;
const open = new Set(), jump = s => { shift += s * 1000; for (const c of open) if (c.io.engine) c.io.engine._pingTimeoutTime = Infinity; };   // socket.io-client tự ngắt khi thấy đồng hồ nhảy, nên bỏ mốc chờ của nó
const setPhase = (period, ph) => jump((((ph - Date.now() / 1000 % period) % period) + period) % period);

async function boot(t) {
  const server = http.createServer(), io = new Server(server), game = attachGame(io), clients = [];
  await new Promise(r => server.listen(0, r)); t.after(() => { clients.forEach(c => { open.delete(c); c.close(); }); io.close(); });
  const join = async (name, extra = {}) => {
    const c = connect(`http://localhost:${server.address().port}`, { forceNew: true, reconnection: false, transports: ['websocket'] }); clients.push(c); open.add(c); await once(c, 'connect');
    const init = once(c, 'init'); c.emit('join', { name, token: `token-vui-${name}`, ...extra }); c.init = await init; c.player = () => game.players.get(c.id); c.money = () => c.player().w.money; return c;
  };
  const go = async (c, x, z) => { c.emit('move', { x, z, ry: 0, moving: false }); await wait(50); };
  const sit = async (c, T, s) => { const p = seatPos(T, s); await go(c, p.x, p.z); c.emit('sit', { t: T, s }); await wait(60); assert.ok(c.player().seat, 'phải ngồi được'); };
  return { game, join, go, sit };
}

test('vé số: phải đứng gần mới mua được, trừ đúng tiền, tối đa 5 tờ, xổ đúng luật', async t => {
  const { join, go } = await boot(t), a = await join('A'); setPhase(VESO.every, 60);
  await go(a, 0, 10); a.emit('veso:buy', 1); await none(a, 'veso'); assert.equal(a.money(), START_MONEY, 'đứng xa thì không mất tiền');
  const near = async () => { const C = strollState(VESO_ROUTE, Date.now() / 1000); await go(a, C.x, C.z); }; await wait(900);
  await near(); let got = once(a, 'veso'); a.emit('veso:buy', 3); let v = await got;
  assert.equal(v.mine.length, 3); assert.ok(v.mine.every(n => /^\d{6}$/.test(n))); assert.equal(a.money(), START_MONEY - 3 * VESO.price);
  await wait(1050); await near(); a.emit('veso:buy', 3); await none(a, 'veso'); assert.equal(a.money(), START_MONEY - 3 * VESO.price, 'quá 5 tờ thì từ chối, không trừ tiền');
  const kq = once(a, 'veso:kq', 4000); jump(v.at - Date.now() / 1000 + 0.2); const R = await kq;
  assert.deepEqual(R.mine.map(m => m.no).sort(), [...v.mine].sort());
  for (const m of R.mine) { const hit = [3, 2, 1].find(k => m.no.slice(-k) === R.kq.slice(-k)) || 0; assert.equal(m.hit, hit); assert.equal(m.prize, VESO.prize[hit] || 0); }
  assert.equal(R.sum, R.mine.reduce((s, m) => s + m.prize, 0)); assert.equal(a.money(), START_MONEY - 3 * VESO.price + R.sum);
});

test('vé số: số lượng bậy không làm hỏng ví', async t => {
  const { join, go } = await boot(t), a = await join('A'); setPhase(VESO.every, 60);
  for (const n of [-5, 0, NaN, 1e9, 'x', null, {}, [2]]) { const C = strollState(VESO_ROUTE, Date.now() / 1000); await go(a, C.x, C.z); a.emit('veso:buy', n); await wait(1030); }
  assert.ok(Number.isFinite(a.money())); const spent = START_MONEY - a.money(); assert.ok(spent >= VESO.price && spent <= VESO.max * VESO.price && spent % VESO.price === 0, `đã tiêu ${spent}`);
});

test('anh Ken: mời quà một lần mỗi 10 phút, món mời không tính tiền', async t => {
  const { game, join, go, sit } = await boot(t), a = await join('A'), b = await join('B'), near = async c => { const K = kenState(a.init.ken, Date.now() / 1000); await go(c, K.x, K.z); };
  assert.ok(a.init.ken.home, 'quán vắng thì anh Ken ở sân khấu'); await go(a, -10, 0); a.emit('ken:hi'); await none(a, 'ken:hi');
  await wait(3900); await near(a); let g = once(b, 'ken:hi'); a.emit('ken:hi'); assert.equal((await g).what, 'tien'); assert.equal(a.money(), START_MONEY + KEN.gift);
  await wait(4050); await near(a); g = once(b, 'ken:hi'); a.emit('ken:hi'); assert.equal((await g).what, null, 'chưa đủ 10 phút thì chỉ chào'); assert.equal(a.money(), START_MONEY + KEN.gift);
  // ngồi bàn: anh Ken tới tận nơi, chào thì được mời món, hoá đơn không tăng
  const k = once(b, 'ken'); await sit(b, PARTY.tables[1], 2); const K = await k; jump(K.arrive - Date.now() / 1000 + 0.3);
  const items = once(b, 'items'); b.emit('ken:hi'); const I = await items; assert.equal(I.t, PARTY.tables[1]); assert.equal(I.adds.length, 1);
  assert.equal(game.tables[PARTY.tables[1]].total, 0, 'món mời không cộng vào hoá đơn'); assert.equal(b.money(), START_MONEY);
});

/* Tua đồng hồ qua hết phần cụng ly của chặng này để lấy chặng kế */
const nextLeg = async (c, K) => { const g = once(c, 'ken'); jump(Math.max(0, K.arrive + KEN_CUP.end - Date.now() / 1000 + 0.05)); return g; };

test('anh Ken chúc bia: có người ngồi thì xuống ngay, cụng đủ từng người, qua bàn kế, đi vòng mãi, hết khách thì về hát', async t => {
  const { join, sit } = await boot(t), [a, b, c] = [await join('A'), await join('B'), await join('C')], [T1, T2] = PARTY.tables, stage = kenState(a.init.ken, Date.now() / 1000);
  assert.ok(stage.stage && stage.z > 14, 'lúc vắng khách anh Ken đứng trên sân khấu'); await none(a, 'ken', 500);
  const g = once(a, 'ken'); await sit(a, T1, 3); let K = await g; assert.equal(K.home, false); assert.equal(K.t, T1); assert.equal(K.who, a.id); assert.equal(K.name, 'A');
  assert.ok([KEN_SPEED, KEN_RUSH].includes(K.v)); assert.ok(Math.abs(K.arrive - K.start - pathLen(K.path) / K.v) < 0.01); const spot = kenSpot(T1, 3), end = kenState(K, K.arrive + 1); assert.ok(Math.hypot(end.x - spot.x, end.z - spot.z) < 0.01, 'dừng đúng cạnh người được mời');
  await sit(b, T1, 5); await sit(c, 13, 0);
  const log = []; for (let i = 0; i < 6; i++) { const L = await nextLeg(a, K); assert.ok(L.start >= K.arrive + KEN_CUP.end - 0.05, 'phải uống và rót xong mới đi'); assert.ok(Math.hypot(L.path[0].x - kenSpot(K.t, K.s).x, L.path[0].z - kenSpot(K.t, K.s).z) < 0.05, 'đi tiếp từ chỗ đang đứng'); K = L; log.push(K.name); }
  assert.deepEqual(log, ['B', 'C', 'A', 'B', 'C', 'A'], 'hết người bàn này mới qua bàn kia, rồi quay lại');
  a.close(); b.close(); c.close(); const d = await join('D'); K = d.init.ken; for (let i = 0; i < 4 && !K.home; i++) K = await nextLeg(d, K); assert.ok(K.home, 'hết khách thì về sân khấu');
  assert.ok(kenState(K, K.arrive + 1).stage);
});

test('anh Ken: chỉ có một bàn khách thì ghé xen kẽ bàn khách quen; người đứng dậy giữa chừng thì không đứng chờ', async t => {
  const { join, sit } = await boot(t), a = await join('A'), g = once(a, 'ken'); await sit(a, PARTY.tables[0], 0); let K = await g; const seq = [];
  for (let i = 0; i < 4; i++) { K = await nextLeg(a, K); seq.push(TABLES[K.t].npc ? 'quen' : K.name); } assert.deepEqual(seq, ['quen', 'quen', 'quen', 'A']);
  const e = once(a, 'ken'); a.emit('stand'); await wait(60); assert.equal(a.player().seat, null); jump(K.arrive - Date.now() / 1000 + 0.1); const L = await e; assert.ok(L.home); assert.ok(L.start < K.arrive + KEN_CUP.clink, 'tới nơi không thấy người thì đi luôn');
});

test('anh Ken ưu tiên khách mới ngồi: đang ghé bàn khách quen thì quay lại ngay, không bắt khách chờ hết vòng', async t => {
  const { join, sit } = await boot(t), a = await join('A'), b = await join('B'), g = once(a, 'ken'); await sit(a, PARTY.tables[0], 0); let K = await nextLeg(a, await g); assert.ok(TABLES[K.t].npc);
  let e = once(a, 'ken'); await sit(b, 13, 1); K = await e; assert.equal(K.name, 'B', 'đang đi giữa đường thì rẽ qua khách mới');
  // đang cụng ly với khách quen: cụng xong người này là qua khách mới, không làm hết bàn
  b.emit('stand'); a.emit('stand'); await wait(60); jump(K.arrive - Date.now() / 1000 + 0.1); await wait(300); await sit(a, PARTY.tables[0], 0); K = await once(a, 'ken'); if (K.home) K = await once(a, 'ken');
  while (K.name !== null) K = await nextLeg(a, K); jump(K.arrive - Date.now() / 1000 + 0.5); await sit(b, 13, 1); K = await nextLeg(a, K); assert.equal(K.name, 'B');
});

test('anh Ken đổi hướng giữa đường không cắt ngang ghế', () => {
  const seats = TABLES.flatMap(T => Array.from({ length: T.n }, (_, s) => ({ t: T.id, s, ...seatPos(T.id, s) }))), R = [...seats, { t: -1 }]; let n = 0;
  for (let i = 0; i < seats.length; i++) for (let j = 0; j < 14; j++) {
    const A = seats[i], B = R[(i * 5 + j * 37 + 11) % R.length], C = R[(i * 3 + j * 53 + 7) % R.length]; if (A === B || B === C) continue;
    const path = kenPath({ ...kenSpot(A.t, A.s), t: A.t }, B.t, B.s), L = pathLen(path), turn = kenTurn({ path, start: 0, v: 2, home: B.t < 0 }, L * ((j + 0.5) / 14) / 2); if (!turn) continue; n++;
    const p = [...turn.pre, ...kenPath(turn.from, C.t, C.s)], M = pathLen(p); assert.ok(M < 110);
    for (let d = 0; d < M; d += 0.2) { const q = pointAt(p, d); for (const c of seats) if ((q.x - c.x) ** 2 + (q.z - c.z) ** 2 < 0.3) assert.fail(`${A.t}:${A.s} → ${B.t}:${B.s} → ${C.t}:${C.s} chạm ghế ${c.t}:${c.s}`); }
  }
  assert.ok(n > 1000, `chỉ thử được ${n} lần`);
});

test('đường anh Ken đi không xuyên qua ghế, chỗ đứng cụng ly không đè lên ai', () => {
  const seats = TABLES.flatMap(T => Array.from({ length: T.n }, (_, s) => ({ t: T.id, s, ...seatPos(T.id, s) })));
  for (const A of seats) {
    const at = { ...kenSpot(A.t, A.s), t: A.t }; for (const s of seats) assert.ok(Math.hypot(at.x - s.x, at.z - s.z) > 0.6);
    for (const [from, t, s] of [[{ x: 22, z: 15, t: -1 }, A.t, A.s], [at, -1], [at, A.t, (A.s + 1) % TABLES[A.t].n], [at, (A.t * 7 + A.s) % TABLES.length, 0]]) {
      const p = kenPath(from, t, s), L = pathLen(p); assert.ok(L < 70 && Number.isFinite(L));
      for (let d = 0; d < L; d += 0.15) { const q = pointAt(p, d); for (const c of seats) assert.ok((q.x - c.x) ** 2 + (q.z - c.z) ** 2 > 0.3, `chạm ghế ${c.t}:${c.s}`); }
    }
  }
});

test('xiếc: chỉ nhận tiền lúc đang diễn và khi đứng gần', async t => {
  const { join, go } = await boot(t), a = await join('A');
  setPhase(XIEC.period, XIEC.show + 60); await go(a, XIEC.x, XIEC.z); a.emit('xiec:tip'); await none(a, 'xiec:tip'); assert.equal(a.money(), START_MONEY);
  await wait(2900); setPhase(XIEC.period, 10); await go(a, XIEC.x, XIEC.z + 2); const g = once(a, 'xiec:tip'); a.emit('xiec:tip'); assert.equal((await g).name, 'A'); assert.equal(a.money(), START_MONEY - XIEC.tip);
});

test('vuốt chó mèo và chụp hình: báo cho người khác, gói sai thì bỏ qua', async t => {
  const { join, go } = await boot(t), a = await join('A'), b = await join('B');
  for (const v of [-1, 3, 'length', {}, null, 1.5]) a.emit('pet', v); await none(b, 'pet');
  let g = once(b, 'pet'); a.emit('pet', 2); const p = await g; assert.equal(p.i, 2); assert.equal(p.id, a.id);
  await go(a, 0, 0); a.emit('photo'); await none(b, 'photo'); await go(a, PARTY.photo.x, PARTY.photo.z); g = once(b, 'photo'); a.emit('photo'); assert.equal((await g).id, a.id);
});

test('bàn tiệc mặc định trống, 40 ghế đều ngồi được', async t => {
  const { game, join, sit } = await boot(t), a = await join('A'); let n = 0;
  for (const T of PARTY.tables) { assert.ok(!TABLES[T].npc); assert.ok(game.tables[T].seats.every(x => x === null)); n += TABLES[T].n; } assert.equal(n, 40);
  for (const s of [0, 9, 19]) { await sit(a, PARTY.tables[0], s); assert.equal(a.player().seat.s, s); a.emit('stand'); await wait(40); }
});

test('tên gõ kiểu tách dấu (máy Mac, iPhone) được ghép lại cho đúng chữ', async t => {
  const { join } = await boot(t), a = await join('Đỗ Lệ Quyên'.normalize('NFD')); assert.equal(a.player().name, 'Đỗ Lệ Quyên'); assert.equal(a.player().name, a.player().name.normalize('NFC'));
});

test('sân vườn: đi tới được phông, không đi xuyên ra ngoài', async t => {
  const { join, go } = await boot(t), a = await join('A'); await go(a, 22.6, 14.4); assert.equal(a.player().z, 14.4); await go(a, 22.6, 99); assert.ok(a.player().z <= 16.1);
});

test('bố trí: ghế các bàn không chạm nhau, cô Tư không đi xuyên ghế', () => {
  const seats = TABLES.flatMap(T => Array.from({ length: T.n }, (_, s) => ({ ...seatPos(T.id, s), T: T.id })));
  assert.ok(PARTY.tables.reduce((n, T) => n + TABLES[T].n, 0) >= 30, 'tiệc đủ 30 – 40 chỗ');
  for (let i = 0; i < seats.length; i++) for (let j = 0; j < i; j++) if (seats[i].T !== seats[j].T) assert.ok(Math.hypot(seats[i].x - seats[j].x, seats[i].z - seats[j].z) > 1.1);
  for (const [n, R] of [['cô Tư', VESO_ROUTE]]) for (let u = 0; u < R.period; u += 0.1) { const p = strollState(R, u); for (const s of seats) assert.ok(Math.hypot(p.x - s.x, p.z - s.z) > 0.5, `${n} chạm ghế bàn ${s.T} ở ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); }
});
