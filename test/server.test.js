// Chạy: npm test – dựng server thật trên cổng ngẫu nhiên, nối bằng socket.io-client
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { attachGame } from '../game.js';
import { MENU, MAX_ORDER, START_MONEY, seatPos } from '../public/js/shared.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const TABLE = 13;

async function boot(t) {
  const server = http.createServer(), io = new Server(server), game = attachGame(io), clients = [];
  await new Promise(r => server.listen(0, r));
  t.after(() => { clients.forEach(c => c.close()); io.close(); });
  const url = `http://localhost:${server.address().port}`;
  const raw = async () => { const c = connect(url, { forceNew: true, reconnection: false, transports: ['websocket'] }); clients.push(c); await new Promise(r => c.on('connect', r)); return c; };
  const join = async (name, extra = {}) => {
    const c = await raw();
    const init = new Promise(r => c.once('init', r));
    c.emit('join', { name, token: `token-khach-${name}`, ...extra });
    c.init = await init;
    c.player = () => game.players.get(c.id);
    return c;
  };
  const sit = async (c, s = 0) => { const p = seatPos(TABLE, s); c.emit('move', { x: p.x, z: p.z, ry: 0, moving: false }); c.emit('sit', { t: TABLE, s }); await wait(60); assert.ok(c.player().seat, 'phải ngồi được'); };
  return { game, raw, join, sit, T: game.tables[TABLE] };
}

test('gói tin sai kiểu không làm sập server', async t => {
  const { raw, join, sit } = await boot(t);
  const log = t.mock.method(console, 'error', () => {});
  const bad = { toString: 1, valueOf: 1 };
  const c = await raw();
  c.emit('join', { name: bad, token: bad, shirt: bad, hair: bad, prevId: bad }); await wait(60);
  const a = await join('A'); await sit(a);
  const values = [undefined, null, 0, -1, 1e9, 'length', 'constructor', '__proto__', [], {}, bad, { cart: 'length', k: 'x' }, { t: bad, s: bad }, { x: bad }, { text: bad }, { constructor: 1 }];
  for (const ev of ['move', 'sit', 'glass', 'drink', 'order', 'buy', 'staff:order', 'dzo:start', 'dzo:hit', 'rps:start', 'rps:join', 'rps:pick', 'spin:start', 'dice:start', 'dice:bet', 'bill:open', 'table:clear', 'wash:start', 'wash:done', 'wash:stop', 'chat'])
    for (const v of values) a.emit(ev, v);
  await wait(200);
  const b = await join('B');
  assert.ok(b.init.selfId, 'server còn sống và nhận khách mới');
  assert.equal(log.mock.callCount(), 0, 'không sự kiện nào ném lỗi');
});

test('không gọi được món lạ, ví không thành NaN', async t => {
  const { join, sit, T } = await boot(t);
  const a = await join('A'); await sit(a);
  a.emit('order', { constructor: 1, toString: 2, hasOwnProperty: 1 }); await wait(60);
  assert.equal(a.player().w.money, START_MONEY);
  assert.equal(T.total, 0);
});

test('gọi món trừ đúng tiền; quá giới hạn thì từ chối, không trừ tiền', async t => {
  const { join, sit, T } = await boot(t);
  const a = await join('A'); await sit(a);
  const toasts = []; a.on('toast', m => toasts.push(m));
  a.emit('order', { tra_da: 6, khan: 6, bia: 6 }); await wait(60);
  assert.equal(a.player().w.money, START_MONEY);
  assert.match(toasts[0], new RegExp(String(MAX_ORDER)));
  const b = await join('B'); await sit(b, 1);
  b.emit('order', { bia: 2, khan: 1 }); await wait(60);
  assert.equal(b.player().w.money, START_MONEY - 2 * MENU.bia.price - MENU.khan.price);
  assert.equal(T.items.length, 3);
});

test('khách mới không thấy hoá đơn của khách trước, khách cũ ngồi lại thì còn', async t => {
  const { join, sit, T } = await boot(t);
  const a = await join('A'); await sit(a);
  a.emit('order', { bia: 2 }); await wait(60);
  a.emit('stand'); await wait(60);
  await sit(a);
  assert.equal(T.total, 2 * MENU.bia.price, 'đứng lên ngồi lại vẫn giữ hoá đơn');
  a.emit('stand'); await wait(60);
  const b = await join('B'); await sit(b);
  assert.equal(T.total, 0);
  assert.equal(T.items.length, 0);
});

test('vào lại sau khi rớt mạng: gỡ kết nối cũ, giữ điểm và ví', async t => {
  const { join, sit, game } = await boot(t);
  const a = await join('A'); await sit(a);
  a.player().score = 7;
  a.emit('order', { bia: 1 }); await wait(60);
  const again = await join('A', { prevId: a.id });
  assert.equal(game.players.size, 1);
  assert.equal(again.player().score, 7);
  assert.equal(again.init.money, START_MONEY - MENU.bia.price);
  await sit(again);
});

test('không đá được người khác bằng prevId của họ', async t => {
  const { join, game } = await boot(t);
  const a = await join('A');
  await join('B', { prevId: a.id });
  assert.equal(game.players.size, 2);
});
