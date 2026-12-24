// Karaoke phía server: hàng chờ, nhịp bài hát, bỏ phiếu, vỗ tay và chuyển tiếp giọng ca sĩ. Miễn phí, không đụng tới ví.
// Giọng hát chỉ đi ngang qua server: không lưu, không ghi log, không nối thẳng máy khách với nhau (khỏi lộ IP).
import { PKT_BYTES } from './public/js/karaoke-worklet.js';

const ROOM = 'k:nghe';   // những người đang mở bảng karaoke, chỉ họ mới nhận giọng hát
const LIMITS = {
  QUEUE: 12, EACH: 2,    // tối đa cả quán / mỗi người (tính cả bài đang hát)
  MAX_SEC: 480,          // bài dài nhất 8 phút
  READY: 40,             // tới lượt mà không bấm bắt đầu
  IDLE: 45,              // tạm dừng hoặc im hơi lặng tiếng
  GRACE: 15,             // rớt mạng, chờ vào lại
  GAP: 3                 // nghỉ giữa 2 bài
};

/* Nhận link watch, youtu.be, shorts, embed, live, music.youtube.com, hoặc mã 11 ký tự → mã video, không thì null */
const YT_ID = /^[\w-]{11}$/;
export function parseYt(s) {
  if (typeof s !== 'string' || s.length > 500) return null;
  s = s.trim();
  if (YT_ID.test(s)) return s;
  s = s.match(/https?:\/\/\S+/i)?.[0] ?? 'https://' + s;   // chia sẻ từ điện thoại hay kèm chữ phía trước link
  let u; try { u = new URL(s); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, ''), [a, b] = u.pathname.split('/').filter(Boolean);
  let id = null;
  if (host === 'youtu.be') id = a;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') id = a === 'watch' ? u.searchParams.get('v') : ['shorts', 'embed', 'live', 'v'].includes(a) ? b : null;
  return id && YT_ID.test(id) ? id : null;
}

export function attachKaraoke(io, players, { now, num, clean }) {
  const cfg = { ...LIMITS };
  let cur = null, queue = [], seq = 0, nextAt = 0, clapTimer = null;
  const votes = new Set(), clappers = new Set();
  const bucket = (rate, burst) => { let n = burst, at = now(); return () => { const t = now(); n = Math.min(burst, n + (t - at) * rate); at = t; if (n < 1) return false; n--; return true; }; };

  const need = () => Math.floor(players.size / 2) + 1;   // quá bán số người đang có mặt
  const item = q => ({ n: q.n, v: q.v, t: q.title, id: q.id, name: q.name, away: !!q.away });
  const pub = () => ({
    cur: cur && { ...item(cur), phase: cur.phase, until: cur.until, began: !!cur.began, pos: cur.pos, at: cur.at, play: cur.play, dur: cur.dur, mic: cur.mic, claps: cur.claps, votes: votes.size, need: need() },
    queue: queue.map(item)
  });
  const push = () => io.emit('k:state', pub());
  const all = () => (cur ? [cur, ...queue] : queue);

  function finish(why) {
    const c = cur; if (!c) return;
    cur = null; votes.clear(); clappers.clear(); nextAt = now() + cfg.GAP;
    io.emit('k:end', { n: c.n, id: c.id, name: c.name, claps: c.claps, why });
    push();
  }
  function advance() {
    if (cur || now() < nextAt) return;
    const i = queue.findIndex(q => !q.away); if (i < 0) return;   // người rớt mạng thì nhường lượt, vẫn giữ chỗ
    cur = { ...queue.splice(i, 1)[0], phase: 'ready', until: now() + cfg.READY, start: 0, began: 0, seen: 0, pos: 0, at: now(), play: false, dur: 0, titled: false, mic: false, claps: 0 };
    push();
  }
  const passVote = () => { if (!cur || votes.size < need()) return false; finish('vote'); return true; };

  setInterval(() => {
    const t = now(), gone = q => q.away && t - q.away > cfg.GRACE;
    if (queue.some(gone)) { queue = queue.filter(q => !gone(q)); push(); }
    if (cur) {
      if (gone(cur)) finish('left');
      else if (cur.phase === 'ready') { if (t > cur.until) finish('noshow'); }
      else if (t - cur.start > cfg.MAX_SEC + cfg.IDLE) finish('long');
      else if (cur.play && cur.dur && cur.pos + t - cur.at > cur.dur + 8) finish('end');
      else if (t - cur.seen > cfg.IDLE) finish('idle');
    }
    advance();
  }, 500).unref?.();

  /* Rời quán: giữ chỗ một lát, lỡ rớt mạng rồi vào lại (nhận ra nhau bằng ví, tức mã bí mật của máy đó) */
  function leave(p) {
    let hit = votes.delete(p.id) || !!cur;
    for (const q of all()) if (q.id === p.id) { q.away = now(); hit = true; }
    if (cur?.id === p.id) cur.mic = false;
    if (!passVote() && hit) push();
  }
  function join(p) {
    let hit = !!cur;
    for (const q of all()) if (q.away && q.w === p.w) { q.away = 0; q.id = p.id; q.name = p.name; hit = true; }
    if (hit) push(); else io.to(p.id).emit('k:state', pub());
  }

  function bind(socket, on) {
    const me = () => players.get(socket.id), mine = () => !!cur && cur.id === socket.id && players.has(socket.id);
    const toast = m => socket.emit('toast', m);
    const act = bucket(3, 8), beat = bucket(3, 8), voice = bucket(20, 12), clap = bucket(5, 5);
    // volatile bỏ gói khi đường truyền đang bận, nên mấy gói tới dồn một lúc phải nhả cách nhau vài ms mới khỏi mất tiếng
    const relay = []; let pacing = false;
    const pump = () => { const b = relay.shift(); pacing = !!b; if (b) { socket.to(ROOM).volatile.emit('k:v', b); setTimeout(pump, 5); } };

    on('k:add', (d, done) => {
      const p = me(); if (!p || !act()) return;
      const v = parseYt(d?.link);
      if (!v) return toast('Link này không phải video YouTube rồi, dán lại giùm quán nha!');
      if (queue.length >= cfg.QUEUE) return toast(`Hàng chờ đầy ${cfg.QUEUE} bài rồi, chờ xíu nha!`);
      if (all().filter(q => q.w === p.w).length >= cfg.EACH) return toast(`Mỗi người giữ tối đa ${cfg.EACH} bài thôi, nhường mic cho anh em với!`);
      queue.push({ n: ++seq, v, title: clean(d.title, 60), id: p.id, w: p.w, name: p.name, away: 0 });
      if (typeof done === 'function') done(true);
      push(); advance();
    });
    on('k:del', n => {
      const i = queue.findIndex(q => q.n === n && q.id === socket.id); if (i < 0) return;
      queue.splice(i, 1); push();
    });
    on('k:go', n => {
      if (!mine() || cur.n !== n || cur.phase !== 'ready') return;
      Object.assign(cur, { phase: 'sing', start: now(), seen: now(), at: now() }); push();
    });
    // Nhịp của ca sĩ: cả quán chạy theo
    on('k:pos', d => {
      if (!mine() || d?.n !== cur.n || cur.phase !== 'sing') return;
      if (d.s === 2) return finish('end');
      if (!beat()) return;
      const t = now(), dur = Math.max(0, num(d.d)), play = d.s === 1, fresh = play && !cur.began;
      if (dur > cfg.MAX_SEC) return finish('long');
      Object.assign(cur, { pos: Math.min(Math.max(0, num(d.p)), cfg.MAX_SEC), at: t, play, dur: dur || cur.dur });
      if (play) cur.seen = t;
      if (fresh) cur.began = t;
      const title = cur.titled ? '' : clean(d.t, 80);
      if (title) { cur.title = title; cur.titled = true; }
      if (fresh) io.emit('system', `🎤 ${cur.name} lên sân khấu rồi! Bấm nút 🎤 để nghe chung.`);
      if (fresh || title) push();
      else socket.broadcast.emit('k:pos', { n: cur.n, pos: cur.pos, at: t, play });
    });
    on('k:fail', n => { if (mine() && cur.n === n) finish('fail'); });
    on('k:skip', n => {
      const p = me(); if (!p || !cur || cur.n !== n || !act()) return;
      if (cur.id === p.id) return finish('skip');
      if (!votes.delete(p.id)) votes.add(p.id);   // bấm lần nữa là rút phiếu
      if (!passVote()) push();
    });
    on('k:mic', v => {
      if (!mine() || typeof v !== 'boolean' || cur.mic === v || (v && !act())) return;
      cur.mic = v; push();
    });
    on('k:tune', v => { if (v === true && me()) socket.join(ROOM); else socket.leave(ROOM); });
    // Giọng hát: chỉ nhận từ ca sĩ đang bật mic, đúng cỡ gói, đúng nhịp; sai là bỏ qua
    on('k:v', b => {
      if (!mine() || !cur.mic || !Buffer.isBuffer(b) || b.length !== PKT_BYTES || !voice()) return;
      relay.push(b); if (!pacing) pump();
    });
    on('k:clap', n => {
      const p = me(); if (!p || !cur || cur.n !== n || cur.phase !== 'sing' || cur.id === p.id || !clap()) return;
      cur.claps++; clappers.add(p.id);
      clapTimer ??= setTimeout(() => {
        clapTimer = null; if (cur) io.emit('k:clap', { n: cur.n, claps: cur.claps, by: [...clappers].slice(0, 12) }); clappers.clear();
      }, 300);
    });
  }

  return { bind, join, leave, cfg, get cur() { return cur; }, get queue() { return queue; } };
}
