// Karaoke phía người chơi: bảng hát, video YouTube (trình phát chính chủ), mic ca sĩ và góc sân khấu 3D trong quán
import * as THREE from 'three';
import { addBlock, addCircle, VCG } from './world.js';
import { bakeParts, liveTex, fitText, emojiSprite, freeSprite } from './util.js';
import { encode, decode, driftPlan, LAG } from './karaoke-worklet.js';

const SPOT = { x: -10.3, z: 7.75, r: 1.25 };   // chỗ đứng hát: sát vách trái trong quán

/* ====================== GÓC SÂN KHẤU ====================== */
function buildCorner(scene) {
  const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 14), sph = new THREE.SphereGeometry(1, 10, 6), tor = new THREE.TorusGeometry(1, 0.09, 5, 18);
  const X = -11.62, Z = 6.95, F = X + 0.27, side = Math.PI / 2, parts = [];
  const P = (...a) => parts.push(a), face = (y, r) => {   // một củ loa trên mặt thùng (mặt loa hướng +x)
    P(cyl, '#0c0c10', F, y, Z, 0, 0, side, r, 0.03, r); P(tor, '#c9ced6', F + 0.02, y, Z, 0, side, 0, r, r, 1);
    P(cyl, '#2a2a32', F + 0.02, y, Z, 0, 0, side, r * 0.72, 0.03, r * 0.72); P(sph, '#5a5f6a', F + 0.03, y, Z, 0, 0, 0, 0.03, r * 0.3, r * 0.3);
  };
  P(box, '#17171c', X, 0.72, Z, 0, 0, 0, 0.54, 1.36, 0.74); P(box, '#7a1230', X, 1.42, Z, 0, 0, 0, 0.56, 0.05, 0.76); P(box, '#7a1230', X, 0.03, Z, 0, 0, 0, 0.56, 0.06, 0.76);
  face(0.42, 0.27); face(0.96, 0.2); face(1.27, 0.07);
  P(box, '#24262e', X, 1.56, Z, 0, 0, 0, 0.4, 0.2, 0.6);                                                    // đầu máy trên nóc
  for (let i = 0; i < 5; i++) P(cyl, i % 2 ? '#d8dde4' : '#ffb030', X + 0.21, 1.53, Z - 0.2 + i * 0.1, 0, 0, side, 0.026, 0.03, 0.026);
  const mx = -11.0, mz = SPOT.z;                                                                           // micro trên chân đứng
  P(cyl, '#1b1b20', mx, 0.02, mz, 0, 0, 0, 0.19, 0.04, 0.19); P(cyl, '#b8bec6', mx, 0.72, mz, 0, 0, 0, 0.014, 1.4, 0.014);
  P(cyl, '#17171c', mx + 0.05, 1.47, mz, 0, 0, -0.95, 0.024, 0.2, 0.024); P(sph, '#c9ced6', mx + 0.15, 1.54, mz, 0, 0, 0, 0.048, 0.048, 0.048);
  const body = new THREE.Mesh(bakeParts(parts), VCG); body.castShadow = body.receiveShadow = true; scene.add(body);
  addBlock(-11.95, X + 0.3, Z - 0.38, Z + 0.38); addCircle(mx, mz, 0.1);

  // dây led trên thùng loa + vòng đứng hát dưới sàn: chung một mesh, cùng nhấp nháy
  const glow = new THREE.Mesh(bakeParts([
    [new THREE.RingGeometry(0.52, 0.66, 32), '#ffffff', SPOT.x, 0.02, SPOT.z, -side], [box, '#ffffff', F + 0.01, 0.72, Z - 0.34, 0, 0, 0, 0.02, 1.2, 0.025], [box, '#ffffff', F + 0.01, 0.72, Z + 0.34, 0, 0, 0, 0.02, 1.2, 0.025]
  ]), new THREE.MeshBasicMaterial({ color: 0xff4fae, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(glow);
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.7), new THREE.MeshBasicMaterial({ map: liveTex(512, 162, (g, w, h) => {
    g.fillStyle = '#1a0712'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = '#ffb347'; g.shadowColor = '#ff8a2a'; g.shadowBlur = 14; g.strokeRect(12, 12, w - 24, h - 24);
    g.shadowColor = '#ff2a9a'; g.shadowBlur = 24; g.fillStyle = '#ff8acb'; for (let i = 0; i < 2; i++) fitText(g, 'KARAOKE', w / 2, h / 2 - 12, w - 70, 78, 900);
    g.shadowBlur = 8; g.fillStyle = '#ffe9b0'; fitText(g, 'Hát miễn phí · bấm là lên', w / 2, h - 34, w - 90, 24, 700);
  }) }));
  neon.position.set(-11.93, 2.45, 7.5); neon.rotation.y = side; scene.add(neon);
  return { glow, neon };
}

/* ====================== BẢNG KARAOKE ====================== */
export function createKaraoke({ scene, socket, players, selfId, sNow, toast, esc, showEmo, sfx, isTouch }) {
  const $ = s => document.querySelector(s), corner = buildCorner(scene);
  const P = $('#kara'), stage = $('#kStage'), hint = $('#kHint');
  let S = { cur: null, queue: [] }, shown = false, more = true, soundOn = true, note = '';
  let going = 0;      // số thứ tự bài mình đã bấm bắt đầu trên máy này
  let set = { song: 60, voice: 90, mute: false };
  try { set = { ...set, ...JSON.parse(localStorage.getItem('nhau-kara') || '{}') }; } catch { }
  const save = () => { try { localStorage.setItem('nhau-kara', JSON.stringify(set)); } catch { } };
  const send = (...a) => socket.connected && socket.emit(...a);
  const mine = () => !!S.cur && S.cur.id === selfId();
  const inView = () => shown && !document.body.classList.contains('photo');   // ẩn HUD để chụp hình thì cũng ngưng video và mic

  /* ---------- Video: chỉ tải YouTube khi có người mở xem ---------- */
  let api = null, yt = null;
  const loadApi = () => api ||= new Promise((ok, no) => {
    if (window.YT?.Player) return ok();
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    const fail = () => { clearTimeout(tm); api = null; s.remove(); no(); }, tm = setTimeout(fail, 25000);
    s.onerror = fail; window.onYouTubeIframeAPIReady = () => { clearTimeout(tm); ok(); };
    document.head.append(s);
  });
  const state = () => { try { return yt.p.getPlayerState(); } catch { return -1; } };
  const target = () => Math.max(0, S.cur.pos + (S.cur.play ? sNow() - S.cur.at : 0) - LAG);
  const setNote = t => { note = t; render(); };
  function dropVideo() {
    if (!yt) return;
    try { yt.p?.destroy(); } catch { }
    yt = null; stage.hidden = true; stage.replaceChildren();
  }
  function applyVol() {
    if (yt?.ready) { yt.p.setVolume(set.song); soundOn ? yt.p.unMute() : yt.p.mute(); }
    if (out) out.gain.value = set.mute || !soundOn ? 0 : set.voice / 100 * 1.4;
  }
  function openVideo(at) {
    const me = yt = { n: S.cur.n, p: null, ready: false, st: -1, held: false, rate: 1, drift: {}, t0: performance.now() }, id = S.cur.v;
    const f = document.createElement('iframe'), host = 'https://www.youtube-nocookie.com';
    f.title = 'Video karaoke'; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.src = `${host}/embed/${id}?${new URLSearchParams({ enablejsapi: 1, autoplay: 1, playsinline: 1, rel: 0, start: Math.floor(at), origin: location.origin })}`;
    const framed = new Promise(r => { f.onload = r; });   // khung tải xong mới gắn trình điều khiển của YouTube
    note = ''; stage.hidden = false; stage.replaceChildren(f);
    loadApi().then(() => framed).then(() => {
      if (yt !== me) return;
      me.p = new YT.Player(f, {
        host, events: {
          onReady: () => { if (yt !== me) return; me.ready = true; applyVol(); me.p.playVideo(); },
          onStateChange: e => {
            if (yt !== me) return;
            me.st = e.data;
            if ((e.data === 1 || e.data === 3) && note) setNote('');
            if (mine() && [0, 1, 2].includes(e.data)) report();
          },
          onError: e => {
            if (yt !== me) return;
            if (mine()) { toast([100, 101, 150].includes(e.data) ? 'Video này không cho phát ở đây, bạn chọn bản karaoke khác nha!' : 'YouTube không tải được video này, bạn thử lại hoặc chọn bản khác nha!'); send('k:fail', me.n); }
            else setNote('Máy bạn không mở được video này, chờ bài kế nha.');
          }
        }
      });
    }, () => {
      if (yt !== me) return;
      if (mine()) { toast('Mạng của bạn không vào được YouTube nên chưa hát được, thử mạng khác nha!'); send('k:fail', me.n); }
      else { dropVideo(); me.p = null; yt = { ...me, dead: true }; setNote('Mạng của bạn không vào được YouTube. Bấm ✕ rồi mở lại để thử lần nữa.'); }
    });
  }
  // Ca sĩ báo nhịp cho cả quán: đang ở giây mấy, đang chạy hay dừng
  function report(s) {
    if (!yt?.ready || !S.cur) return;
    const st = state();
    send('k:pos', { n: yt.n, p: yt.p.getCurrentTime() || 0, d: yt.p.getDuration() || 0, s: s ?? (st === 1 ? 1 : st === 0 ? 2 : 0), t: yt.p.getVideoData?.()?.title });
  }

  /* ---------- Âm thanh ---------- */
  let ac = null, out = null, voice = null, audioReady = null, mic = null, asking = false, tuned = false;
  function audio() {
    if (!audioReady) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      audioReady = !ac.audioWorklet ? Promise.reject(new Error('worklet')) : ac.audioWorklet.addModule(new URL('./karaoke-worklet.js', import.meta.url)).then(() => {
        out = ac.createGain(); out.connect(ac.destination);
        voice = new AudioWorkletNode(ac, 'k-voice', { numberOfInputs: 0, outputChannelCount: [1] }); voice.connect(out); applyVol();
      });
      audioReady.catch(() => { });
    }
    if (ac.state !== 'running') ac.resume().catch(() => { });
    return audioReady;
  }
  const canMic = () => inView() && mine();
  // gói tới dồn thì nhả cách nhau vài ms, gửi liền tay sẽ bị volatile bỏ bớt
  const line = []; let busy = false;
  const flush = () => { const b = line.shift(); busy = !!b; if (b) { if (mic && socket.connected) socket.volatile.emit('k:v', b); setTimeout(flush, 8); } };
  async function startMic() {
    if (mic || asking || !canMic()) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) return toast('Trình duyệt này không cho dùng mic (cần mở quán bằng https). Vẫn hát chay được nha!');
    const n = S.cur.n; let st = null; asking = true; render();
    try {
      st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
      await audio();
      if (!canMic() || S.cur.n !== n) throw null;   // lúc chờ cấp quyền bài đã qua: trả mic ngay
      const src = ac.createMediaStreamSource(st), node = new AudioWorkletNode(ac, 'k-mic', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] }), enc = { p: 0, i: 0 };
      node.port.onmessage = ({ data }) => {
        if (mic?.node !== node) return;
        $('#kMic').style.setProperty('--lv', Math.min(1, data.level * 6).toFixed(2));
        for (const f of data.send) line.push(encode(f.pcm, f.seq, enc));
        if (!busy) flush();
      };
      src.connect(node); node.connect(ac.destination);   // node mic không phát gì ra loa, nối để trình duyệt chịu chạy
      mic = { st, src, node }; st.getAudioTracks()[0].onended = stopMic;
      send('k:mic', true);
    } catch (e) {
      st?.getTracks().forEach(t => t.stop());
      if (e) toast(e.name === 'NotAllowedError' ? 'Bạn chưa cho phép dùng mic. Mở quyền mic của trình duyệt rồi bấm lại nha!' : 'Không mở được mic, coi lại dây cắm hoặc app khác đang giữ mic nha!');
    } finally { asking = false; render(); }
  }
  function stopMic() {
    if (!mic) return;
    const m = mic; mic = null; line.length = 0;
    m.node.port.onmessage = null; m.node.port.postMessage(0); m.src.disconnect(); m.node.disconnect(); m.st.getTracks().forEach(t => t.stop());   // tắt hẳn mic, đèn báo của máy cũng tắt
    send('k:mic', false); render();
  }

  /* ---------- Khớp mọi thứ với trạng thái hiện tại ---------- */
  function refresh() {
    const c = S.cur, view = inView(), want = view && c?.phase === 'sing' && (mine() ? going === c.n : c.began);
    if (yt && (!want || yt.n !== c.n)) {
      if (mine() && yt.n === c.n) { report(0); going = 0; toast('Bài đang tạm dừng. Mở lại 🎤 trong 45 giây để hát tiếp nha!'); }
      dropVideo(); note = '';
    }
    if (want && !yt) openVideo(mine() ? c.pos : target() + 1);
    if (mic && !canMic()) stopMic();
    const t = view && !!c && !mine() && soundOn && !set.mute && set.voice > 0;   // không nghe thì khỏi nhận giọng, đỡ tốn mạng
    if (t !== tuned) { tuned = t; send('k:tune', t); if (t) { audio().catch(() => { }); voice?.port.postMessage(0); } }
    if (ac && !tuned && !mic && !asking && ac.state === 'running') ac.suspend().catch(() => { });
    render();
  }
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function render() {
    const c = S.cur, my = mine(), sing = c?.phase === 'sing', live = sing && !my;
    $('#karaBtn').classList.toggle('live', !!c);
    $('#kBadge').hidden = !(sing && c.claps); setText($('#kBadge'), '👏' + (c?.claps || 0));
    P.hidden = !shown; document.body.classList.toggle('kara-open', shown);
    if (!shown) return;
    P.classList.toggle('video', !stage.hidden); P.classList.toggle('idle', !c);
    const who = document.createElement('b'), what = c ? (my ? 'Tới bạn hát' : c.name) + (c.away ? ' (đang rớt mạng)' : '') : '🎤 Karaoke miễn phí';
    who.textContent = what; $('#kHead').replaceChildren(who, c ? (c.t ? ' · ' + c.t : sing ? ' đang hát' : ' chuẩn bị lên sân khấu') : ' · chưa ai hát');
    const go = $('#kGo'); go.hidden = !my || (sing && going === c.n); setText(go.querySelector('span'), sing ? 'Hát tiếp' : 'Bắt đầu hát');
    const m = $('#kMic'); m.hidden = !my; m.classList.toggle('mic-on', !!mic); m.disabled = asking; setText(m, mic ? '🔴 Mic đang bật · Tắt' : asking ? 'Đang xin mic…' : '🎤 Bật mic');
    $('#kClap').hidden = !sing; $('#kClap').disabled = my; $('#kClap').querySelector('span').hidden = my; setText($('#kClaps'), String(c?.claps || 0));
    const sk = $('#kSkip'); sk.hidden = !c; if (c) setText(sk, my ? (sing ? '⏹ Kết thúc' : '⏭ Bỏ lượt') : `⏭ Qua bài ${c.votes}/${c.need}`);
    const open = more || !c && !S.queue.length; $('#kBody').hidden = !open; $('#kMore').classList.toggle('on', open); $('#kMore').hidden = !c && !S.queue.length;
    const left = c && !sing ? Math.max(0, Math.ceil(c.until - sNow())) : 0;
    const tip = note || (!c ? '' : my && !sing ? `Tới lượt bạn rồi, còn ${left} giây! Muốn cả quán nghe giọng thì đeo tai nghe rồi bấm Bật mic nha.`
      : live && !c.began ? 'Ca sĩ đang mở bài, chờ xíu…' : live && !c.play ? 'Ca sĩ đang tạm dừng.' : '');
    hint.hidden = !tip; setText(hint, tip);
    setText($('#kMute'), set.mute ? '🔈 Mở tiếng người hát' : '🔇 Tắt tiếng người hát');
  }
  function renderQueue() {
    const L = $('#kQueue'); L.replaceChildren();
    if (!S.queue.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = 'Chưa có ai xếp hàng, chọn bài là tới lượt liền!'; L.append(li); }
    for (const q of S.queue) {
      const li = document.createElement('li'), s = document.createElement('small');
      s.textContent = ` ${q.name}${q.away ? ' (rớt mạng)' : ''}`; li.append(q.t || 'Bài của ' + q.name, s);
      if (q.id === selfId()) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Bỏ'; b.onclick = () => send('k:del', q.n); li.append(b); }
      L.append(li);
    }
  }
  function toggle(on = !shown) {
    if (on === shown || !selfId()) return;
    shown = on; if (on) { more = !S.cur; audio().catch(() => { }); renderQueue(); }
    refresh();
  }

  /* ---------- Nhịp 0,5 giây: ca sĩ báo nhịp, người nghe canh theo ---------- */
  let beat = 0, wasView = false;
  setInterval(() => {
    if (inView() !== wasView) { wasView = inView(); refresh(); }
    if (shown && S.cur?.phase === 'ready') render();
    if (!yt || !S.cur) return;
    if (!yt.ready) { if (!note && performance.now() - yt.t0 > 15000) setNote('Video tải hơi lâu, mạng đang chậm chút xíu…'); return; }
    const st = state();
    if (st !== 1 && !note && performance.now() - yt.t0 > 5000 && (st === -1 || st === 5)) setNote('Video chưa chạy. Chờ xíu, hoặc bấm nút ▶ trên video nha.');
    if (mine()) { if (++beat % 4 === 0) report(); return; }
    if (!S.cur.play) { if (st === 1) { yt.held = true; yt.p.pauseVideo(); } return; }
    if (st !== 1) { if (yt.held && st === 2) { yt.held = false; yt.p.playVideo(); } return; }   // người nghe tự bấm dừng thì tôn trọng
    yt.held = false;
    const a = driftPlan(yt.p.getCurrentTime() - target(), yt.drift, performance.now() / 1000);
    if (a.seek) yt.p.seekTo(target() + 0.4, true);
    if (a.rate !== yt.rate) yt.p.setPlaybackRate(yt.rate = a.rate);
  }, 500);

  /* ---------- Mạng ---------- */
  socket.on('k:state', s => {
    const was = S.cur; S = s; renderQueue();
    if (s.cur?.n !== was?.n) {
      voice?.port.postMessage(0); note = '';
      if (s.cur) more = false;
      if (mine()) { shown = true; if (s.cur.phase === 'ready') { sfx.win(0.6); toast('🎤 Tới lượt <b>bạn</b> hát rồi, lên sân khấu thôi!'); } }
    }
    refresh();
  });
  socket.on('k:pos', d => { if (S.cur?.n !== d.n) return; const flip = S.cur.play !== d.play; Object.assign(S.cur, { pos: d.pos, at: d.at, play: d.play }); if (flip) render(); });
  socket.on('k:clap', d => {
    if (S.cur?.n !== d.n) return;
    S.cur.claps = d.claps; render();
    for (const id of d.by) { const o = players.get(id); if (o) showEmo(o, '👏', 1.2); }
  });
  socket.on('k:end', d => {
    const who = `<b>${esc(d.name)}</b>`, thanks = d.claps ? `👏 Cảm ơn ${who} đã hát, được <b>${d.claps}</b> tràng vỗ tay!` : `🎤 Cảm ơn ${who} đã hát tặng cả quán!`;
    toast({ noshow: `${who} chưa kịp lên sân khấu, qua bài kế nha!`, fail: `Video của ${who} không phát được, qua bài kế nha!`, long: 'Bài dài quá 8 phút, quán xin phép dừng ở đây nha!', idle: `${who} nghỉ hơi lâu, nhường mic cho người kế nha!`, left: `${who} rớt mạng mất rồi, qua bài kế nha!`, vote: `Cả quán bỏ phiếu qua bài. ${thanks}` }[d.why] || (d.why === 'skip' && !d.claps ? `${who} đã dừng bài hát.` : thanks));
    if (d.claps) sfx.cheer(0.5);
  });
  socket.on('k:v', b => { if (!tuned || !voice) return; const f = decode(new Uint8Array(b)); if (f) voice.port.postMessage(f, [f.pcm.buffer]); });
  socket.on('init', () => { tuned = false; });                    // kết nối mới: đăng ký nghe lại
  socket.on('disconnect', () => { stopMic(); tuned = false; });   // rớt mạng thì tắt mic, muốn hát tiếp phải bấm bật lại
  addEventListener('pagehide', stopMic);

  /* ---------- Nút bấm ---------- */
  $('#karaBtn').onclick = () => toggle();
  $('#kMin').onclick = () => toggle(false);
  $('#kMore').onclick = () => { more = !more; render(); };
  $('#kGo').onclick = () => { if (!mine()) return; audio().catch(() => { }); going = S.cur.n; if (S.cur.phase === 'ready') send('k:go', S.cur.n); refresh(); };
  $('#kMic').onclick = () => (mic ? stopMic() : startMic());
  $('#kClap').onclick = () => { if (S.cur) { send('k:clap', S.cur.n); sfx.pop(0.5); } };
  $('#kSkip').onclick = () => S.cur && send('k:skip', S.cur.n);
  $('#kMute').onclick = () => { set.mute = !set.mute; save(); applyVol(); refresh(); };
  for (const [id, k] of [['#kSong', 'song'], ['#kVoice', 'voice']]) {
    const r = $(id); r.value = set[k];
    r.oninput = () => { set[k] = +r.value; if (k === 'voice') set.mute = false; applyVol(); };
    r.onchange = () => { save(); refresh(); r.blur(); };   // trả bàn phím lại cho nhân vật
  }
  $('#kForm').addEventListener('submit', e => {
    e.preventDefault(); const L = $('#kLink'), T = $('#kTitle');
    if (!socket.connected) return toast('Đang mất mạng, chờ xíu rồi chọn lại nha!');
    audio().catch(() => { });
    socket.emit('k:add', { link: L.value.trim(), title: T.value.trim() }, () => { L.value = T.value = ''; document.activeElement?.blur(); if (S.cur && !mine()) toast('🎶 Đã xếp hàng, tới lượt quán kêu nha!'); });
  });
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 'k' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.tagName !== 'INPUT') toggle(); });
  document.addEventListener('click', e => { if (more && S.cur && e.target.closest?.('.act,#cartPrompt,#useBtn')) { more = false; render(); } });   // mở thực đơn… thì thu gọn phần hàng chờ
  // Bấm vào video là bàn phím bị YouTube giữ, trả lại cho game để còn đi được
  if (!isTouch) addEventListener('blur', () => setTimeout(() => { if (stage.contains(document.activeElement)) { document.activeElement.blur(); focus(); } }, 300));
  render();

  /* ---------- Mỗi khung hình: đèn sân khấu và biểu tượng mic cạnh tên ca sĩ ---------- */
  let badge = null;
  return {
    near: p => Math.hypot(p.x - SPOT.x, p.z - SPOT.z) < SPOT.r,
    open: () => toggle(true),
    sound: on => { soundOn = on; applyVol(); refresh(); },
    duck: () => (yt?.st === 1 && soundOn ? 0.1 : 1),   // đang nghe hát thì tiếng ồn quán nhỏ lại
    update(t) {
      const live = S.cur?.phase === 'sing', o = live ? players.get(S.cur.id) : null;
      corner.glow.material.opacity = live ? 0.6 + Math.sin(t * 6) * 0.3 : 0.35 + Math.sin(t * 3) * 0.15;
      corner.neon.material.color.setScalar(live ? 1.6 + Math.sin(t * 5) * 0.3 : 1.35);
      if (badge && badge.parent !== o?.ch.root) { freeSprite(badge); badge = null; }
      if (o && !badge) { badge = emojiSprite('🎤', 0.3); badge.position.y = 1.86; o.ch.root.add(badge); }
      if (badge) badge.center.x = 0.5 + (o.label.scale.x / 2 + 0.16) / 0.3;
    }
  };
}
