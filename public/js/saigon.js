// Chuyện vui quanh quán: anh Ken đi chào bàn, cô Tư bán vé số, chụp hình ở phông tiệc, vuốt chó mèo, cho tiền xiếc
import * as THREE from 'three';
import { KEN, KEN_CUP, KEN_SHOW, kenState, seatPos, TABLES, VESO, VESO_ROUTE, strollState, PARTY, XIEC, xiecPhase, fmtVND, MENU } from './shared.js';
import { makeChar, setPose } from './human.js';
import { makePerson } from './nguoiai.js';
import { bakeParts, hash, lerpAngle, textSprite, emojiSprite, fitText, canvasTex } from './util.js';
import { drawSign } from './saysay.js';

const $ = s => document.querySelector(s);
/* Lời anh Ken nói giữa các câu hát (không phải lời bài hát nào) */
const KEN_SAY = {
  vay: ['Chào bà con cô bác! 👋', 'Mấy đứa đằng kia vui hông?', 'Vô đây ngồi nè, còn bàn trống!', 'Cả quán vẫy tay cái coi!'],
  hat: ['🎤 Là la lá la…', '🎤 Ú u ù… á a à…', '🎤 Lá la là là la…', '🎵 Bài này anh tặng cả quán!'],
  moi: ['Bàn tiệc trống nè, ai ngồi anh ra cụng liền!', 'Ngồi xuống là anh rót bia tới nơi!', 'Hát xong anh đi cụng từng bàn nha!']
};
const CUP_SAY = [n => `Chúc ${n} mạnh giỏi! Cạn nha!`, n => `${n} ơi, một trăm phần trăm!`, n => `Anh kính ${n} một ly!`, n => `Quý lắm mới cụng nha ${n}!`];
/* Giai điệu tự viết cho anh Ken ngân nga: bậc trong thang năm cung, null là nghỉ */
const TUNE = [0, 2, 4, null, 4, 5, 4, 2, 0, null, 2, 4, 2, 0, -1, null, 0, 2, 4, 5, 7, null, 5, 4, 2, 4, 2, 0, -1, 0, null, null], SCALE = [0, 2, 4, 7, 9];
const VESO_SAY = ['Vé số chiều xổ nè con ơi!', 'Mua giùm cô tờ lấy hên đi con!', 'Số đẹp lắm nè, chín chín luôn!', 'Mai mốt trúng nhớ cô Tư nha!'];

export function createSaigon({ scene, camera, renderer, socket, players, selfId, sfx, sayTo, setAct, showEmo, toast, addMsg, esc, sNow, isTouch, draw, pets, xiec, party, N, duck, closePanels }) {
  const S = {}, near = (p, q, r) => !!p && Math.hypot(p.x - q.x, p.z - q.z) < r, f = x => (isTouch ? `<b>bấm để ${x}</b>` : `<kbd>F</kbd> ${x}`);

  /* ---- Anh Ken ---- */
  const ken = makeChar({ model: 'ken', seed: 5, gender: 'nam', shirt: '#fbfcff', pants: '#15161a', hair: 'ken', shorts: false, belly: 0, specs: false, mouth: 'cuoi' });
  ken.sayY = 2.12; scene.add(ken.root); let hi = null, kw = 0;
  const kl = textSprite(KEN.name, { size: 26, scale: 0.27, bg: 'rgba(150,100,20,.9)', color: '#fff6dc', border: '#ffd76a' }); kl.position.y = 1.86; ken.root.add(kl);
  socket.on('ken:hi', d => {
    const gift = d.what === 'tien' ? `Anh cho ${fmtVND(KEN.gift)} uống trà đá nè!` : d.what ? `Bàn này anh mời ${MENU[d.what].name}!` : ['Khoẻ hông? Nhậu ít thôi nha!', 'Có gì cứ kêu anh!', 'Nay nhìn phong độ ghê ta!'][Math.floor(d.at) % 3];
    hi = { id: d.id, at: sNow(), a: `Chào ${d.name}!`, b: gift };
  });
  /* đồ nghề: micro lúc hát; lúc đi chúc bia thì tay phải cầm ly (mực bia lên xuống được), tay trái xách chai */
  const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }), mic = new THREE.Mesh(bakeParts([[new THREE.CylinderGeometry(0.014, 0.011, 0.13, 8), '#20232b', 0, 0, 0], [new THREE.SphereGeometry(0.027, 10, 8), '#c9d2da', 0, 0.08, 0]]), VC);
  mic.position.set(0, -0.02, 0.035); mic.rotation.x = 1.55; mic.scale.setScalar(1.45); ken.handR.add(mic);
  const cup = new THREE.Group(), beer = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.029, 0.11, 14).translate(0, 0.055, 0), new THREE.MeshStandardMaterial({ color: 0xf0a01c, emissive: 0x7a4200, roughness: 0.45 })), foam = new THREE.Mesh(new THREE.CylinderGeometry(0.0355, 0.0345, 0.022, 14), new THREE.MeshStandardMaterial({ color: 0xfff8e8, emissive: 0x3a3428, roughness: 0.8 }));
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.0385, 0.0325, 0.135, 14, 1, true).translate(0, 0.0625, 0), new THREE.MeshStandardMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.13, roughness: 0.3, metalness: 0, depthWrite: false })), foot = new THREE.Mesh(bakeParts([[new THREE.CylinderGeometry(0.0325, 0.0335, 0.012, 14), '#d8ecf6', 0, -0.004, 0], [new THREE.TorusGeometry(0.028, 0.0065, 6, 12), '#d8ecf6', 0.052, 0.062, 0]]), VC);
  const cupIn = new THREE.Group(); cupIn.add(beer, foam, foot, wall); cupIn.position.y = -0.06; cupIn.scale.setScalar(1.05); cup.add(cupIn); cup.scale.setScalar(1.5); ken.handR.add(cup); ken.glass = cup;
  const bottle = new THREE.Mesh(bakeParts([[new THREE.CylinderGeometry(0.03, 0.03, 0.15, 12), '#1f6b34', 0, 0, 0], [new THREE.CylinderGeometry(0.0125, 0.029, 0.05, 12), '#1f6b34', 0, 0.1, 0], [new THREE.CylinderGeometry(0.0115, 0.0125, 0.06, 10), '#1f6b34', 0, 0.155, 0], [new THREE.CylinderGeometry(0.0308, 0.0308, 0.06, 12), '#f4e3b0', 0, -0.005, 0], [new THREE.CylinderGeometry(0.0312, 0.0312, 0.02, 12), '#c4161c', 0, -0.005, 0]]), VC);
  bottle.scale.setScalar(1.35); ken.handL.add(bottle);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.004, 1, 6).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffc24a })); stream.visible = false; scene.add(stream);
  const notes = ['🎵', '🎶'].map(e => { const q = emojiSprite(e, 0.3); scene.add(q); return q; }), lipP = new THREE.Vector3(), cupP = new THREE.Vector3();
  const fill = v => { beer.visible = v > 0.02; beer.scale.set(0.9 + 0.1 * v, Math.max(0.02, v), 0.9 + 0.1 * v); foam.visible = v > 0.05; foam.position.y = 0.11 * v + 0.008; };
  let job = null, note = -1, step = -1, cupId = -1; S.toast = null;
  S.setKen = d => { job = d; }; socket.on('ken', S.setKen); S.kenAt = st => (job ? kenState(job, st) : null);

  function updateKen(dt, st, t, me) {
    if (!job) { ken.root.visible = false; return; }
    const K = kenState(job, st), e = hi ? st - hi.at : 99, c = K.cup, vol = me ? Math.max(0, 1 - Math.hypot(me.x - K.x, me.z - K.z) / 22) : 0; let ry = K.ry, act = null, text = null, k = 0, look = 0; ken.root.visible = true;
    ken.root.position.set(K.x, 0, K.z); const sing = K.stage, mode = K.moving ? 'walk' : 'stand', greet = e < 5.5 && !(c >= 0);
    mic.visible = sing; cup.visible = bottle.visible = !sing; S.toast = null; let level = 1, pour = false;
    if (greet) { const o = players.get(hi.id); if (o && !K.moving) ry = Math.atan2(o.ch.root.position.x - K.x, o.ch.root.position.z - K.z); text = e < 1.8 ? hi.a : hi.b; if (!K.moving) act = sing ? null : 'like'; }
    if (c >= 0 && !job.home) {   // đang đứng cạnh người được mời
      const C = KEN_CUP, o = job.who && players.get(job.who), name = job.name || TABLES[job.t].name.replace('Bàn ', ''), here = !job.who || job.who.startsWith('staff:') || !!o?.seat && o.seat.t === job.t && o.seat.s === job.s;
      if (!here) text = 'Ủa, mới đây đâu rồi ta?';
      else {
        S.toast = { t: job.t, s: job.s, e: c, x: K.x, z: K.z }; if (c < 2.7) text = CUP_SAY[job.id % CUP_SAY.length](name);
        if (c < C.drink) { act = 'toast'; look = 0; } else if (c < C.dry) { act = 'drink'; k = (c - C.drink) / (C.dry - C.drink); level = 1 - Math.max(0, Math.min(1, (k - 0.18) / 0.6)); }
        else if (c < C.pour) { act = 'raise'; level = 0; text = '100%! Khà… 😮\u200d💨'; } else { level = Math.min(1, (c - C.pour) / (C.end - C.pour - 0.35)); pour = level < 1; text = c < C.pour + 1.4 ? 'Rót đầy, đi tiếp!' : null; }
        if (cupId !== job.id && c >= C.clink) {   // đúng lúc hai ly chạm nhau
          cupId = job.id; if (c < C.clink + 0.6) { sfx.clink(vol); sfx.gulp(vol * 0.7); if (PARTY.tables.includes(job.t) && job.first) { party.boom(st); sfx.cheer(vol); } if (o) showEmo(o, '🍻', 2); if (job.who === selfId()) toast('💪 <b>Anh Ken</b> cụng ly với bạn, cạn 100%!'); }
        }
      }
    } else if (sing && !greet) {
      const L = KEN_SAY[K.tag || 'hat'], slot = Math.floor(st / 5), u = st - slot * 5; if (u < 3.9 && (!K.moving || slot % 2)) text = L[Math.floor(hash(slot, 7) * L.length)];
    }
    ken.root.rotation.y = lerpAngle(ken.root.rotation.y, ry, Math.min(1, dt * 7)); kw += K.moving ? dt * (sing ? 4.2 : 4.3 * job.v) : 0;
    setPose(ken, { mode, act, k, ph: kw, t, look }); const T = ken.T;
    if (sing && !act) {   // cầm mic hát, tay kia vẫy khách hoặc đưa theo nhạc, người lắc nhẹ
      const wave = K.tag === 'vay' || greet; T.shRx = -0.86; T.shRy = 0.34; T.shRz = 0.3; T.elR = -1.32; T.hx = -0.03 + Math.sin(t * 3.1) * 0.05; T.spz = Math.sin(t * 1.55) * 0.07; T.hz = Math.sin(t * 1.55) * 0.09;
      if (wave) { T.shLx = -2.6; T.shLz = 0.95 + Math.sin(t * 7) * 0.3; T.elL = -0.3; } else { T.shLx = -1.2 + Math.sin(t * 1.55) * 0.35; T.shLz = 0.75; T.elL = -0.45; }
    } else if (!sing) {
      if (!act) { T.shRx = -0.62; T.shRz = 0.06; T.elR = -1.0; T.shLx = 0.12; T.shLz = 0.36; T.elL = -0.3; }        // đi: ly trước ngực, chai xách bên hông
      if (act === 'toast') { T.sp = 0.24; T.shRx = -1.2 - Math.max(0, 1 - Math.abs(c - KEN_CUP.clink) / 0.22) * 0.22; T.elR = -0.42; }
      if (pour) { T.shRx = -0.681; T.shRz = -0.105; T.elR = -0.221; T.shLx = -1.402; T.shLy = -0.334; T.shLz = -0.186; T.elL = -0.263; T.hx = 0.24; T.hy = -0.12; }   // số dò được: miệng chai nằm ngay trên miệng ly
    }
    bottle.rotation.set(pour ? -2.193 : 0, 0, pour ? 1.547 : 0); bottle.position.set(0, 0.02, 0.03); fill(level); ken.happy = act === 'raise'; ken.update(dt); sayTo(ken, text);
    const far = Math.max(0.36, Math.min(1, camera.position.distanceTo(ken.root.position) / (camera.aspect < 1 ? 7.5 : 4.6)));   // camera ở gần thì chữ nhỏ lại, khỏi tràn màn hình
    for (const l of [kl, ken.say]) if (l) l.scale.copy(l.userData.size ??= l.scale.clone()).multiplyScalar(far); if (ken.say) ken.say.position.y = kl.position.y + 0.27 * far;
    stream.visible = pour && level > 0.06; if (stream.visible) { ken.root.updateMatrixWorld(true); lipP.set(0, 0.185, 0); bottle.localToWorld(lipP); cup.getWorldPosition(cupP); stream.position.copy(lipP); stream.scale.y = Math.max(0.03, lipP.y - cupP.y + 0.03); }
    notes.forEach((q, i) => { const u = (st * 0.4 + i * 0.5) % 1; q.visible = sing; q.position.set(K.x + (i ? 0.45 : -0.45) + Math.sin(u * 6 + i) * 0.1, 1.5 + u * 0.75, K.z - 0.1); q.material.opacity = Math.sin(u * Math.PI); });
    // tiếng ngân nga theo giờ server, nhỏ dần theo khoảng cách, nhường khi có người hát karaoke thật
    const n = Math.floor(st / 0.42); if (sing && n !== step) { const d = TUNE[n % TUNE.length], v = vol * vol * duck(); if (d != null && v > 0.05) sfx.la(196 * 2 ** ((SCALE[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5)) / 12), 0.4, v); if (n % 4 === 0 && v > 0.05) sfx.bass([98, 98, 73.4, 87.3][Math.floor(n / 8) % 4], v); } step = n;
  }

  /* ---- Cô Tư bán vé số ---- */
  const veso = makePerson({ seed: 612, gender: 'nu', shirt: '#8a6ab8', pants: '#2a2432', hair: 'nonla', hairColor: '#6a625e', shorts: false, mouth: 'cuoi', specs: false });
  veso.sayY = 1.98; scene.add(veso.root); let vw = 0, sold = -9;
  const tick = canvasTex(128, 64, g => { g.fillStyle = '#fff3d0'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#e0483a'; g.fillRect(0, 0, 128, 16); g.fillRect(0, 54, 128, 10); g.fillStyle = '#8a1c14'; g.textAlign = 'center'; fitText(g, '239568', 64, 43, 100, 24, 900); });
  const fan = new THREE.Group(), tm = new THREE.MeshStandardMaterial({ map: tick, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tick, emissiveIntensity: 0.25 });
  { const parts = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.1).translate(0.09, 0, 0), tm, 6), o = new THREE.Object3D(); for (let i = 0; i < 6; i++) { o.position.set(0, 0, i * 0.003); o.rotation.set(0, 0, -0.5 + i * 0.24); o.updateMatrix(); parts.setMatrixAt(i, o.matrix); } parts.frustumCulled = false; fan.add(parts); }
  fan.rotation.set(-1.3, 0, 1.3); fan.position.set(0, -0.04, 0.05); veso.handR.add(fan);
  const bag = new THREE.Mesh(bakeParts([[new THREE.BoxGeometry(0.1, 0.17, 0.2), '#c8543a', 0.2, 0.62, 0.02], [new THREE.BoxGeometry(0.012, 0.42, 0.012), '#7a2c1c', 0.1, 0.86, 0.1, 0, 0, 0.55]]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })); veso.root.add(bag);
  const vl = textSprite(VESO.name, { size: 24, scale: 0.24, bg: 'rgba(110,60,140,.85)', color: '#fff' }); vl.position.y = 1.78; veso.root.add(vl);
  let mine = [], drawAt = 0;
  socket.on('veso', d => { mine = d.mine; drawAt = d.at; toast(`🎫 Vé của bạn: <b>${mine.join(' · ')}</b>`); if (!$('#buyPanel').hidden) openVeso(); });
  socket.on('veso:sold', d => { sold = sNow(); sfx.coin(0.4); S.soldTo = d.name; });
  socket.on('veso:kq', d => {
    mine = [];
    if (d.sum) { sfx.win(); toast(`🎉 Trúng rồi! Số <b>${d.kq}</b> · bạn được <b>${fmtVND(d.sum)}</b>`); const o = players.get(selfId()); if (o) setAct(o, 'cheer', 2.4); }
    else { toast(`🎫 Xổ số <b>${d.kq}</b> – trật lất! Kỳ sau gỡ nha.`); }
    addMsg({ sys: `Vé của bạn: ${d.mine.map(m => m.no + (m.hit ? ` ✅ trùng ${m.hit} số cuối` : ' ❌')).join(', ')}` });
  });
  function openVeso() {
    const left = Math.max(0, Math.round(drawAt - sNow())); closePanels();
    $('#buyTitle').textContent = '🎫 ' + VESO.name;
    $('#buyList').innerHTML = `<p class="hint">Trùng 1 số cuối: ${fmtVND(VESO.prize[1])} · 2 số: ${fmtVND(VESO.prize[2])} · 3 số: ${fmtVND(VESO.prize[3])}. Tiền ảo trong game, 5 phút xổ một lần.</p>${mine.length ? `<p class="hint">Vé đang giữ: <b>${mine.join(' · ')}</b>${left ? ` · xổ sau ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ''}</p>` : ''}`;
    for (const n of [1, 2, 5]) {
      const row = document.createElement('div'); row.className = 'mi'; row.innerHTML = `<span class="e">🎫</span><span class="n">${n} tờ vé số<small>${fmtVND(n * VESO.price)}</small></span><button type="button" class="primary sm">Mua</button>`;
      row.querySelector('button').onclick = () => { sfx.init(); socket.emit('veso:buy', n); }; $('#buyList').appendChild(row);
    }
    S.open = 'veso'; $('#buyPanel').hidden = false;
  }
  function updateVeso(dt, st, t, me) {
    const C = strollState(VESO_ROUTE, st), just = st - sold < 3.5; let text = null, act = null;
    veso.root.position.set(C.x, 0, C.z); veso.root.rotation.y = lerpAngle(veso.root.rotation.y, C.ry, Math.min(1, dt * 7)); vw += C.moving ? dt * 6.4 : 0;
    if (just) { text = 'Cảm ơn con, chúc con trúng độc đắc!'; act = 'wave'; }
    else if (!C.moving && C.e > 0.6 && C.e < 5.4) text = VESO_SAY[Math.floor(hash(Math.floor(st / 11), 3) * 4)];
    setPose(veso, { mode: C.moving ? 'walk' : 'stand', act, ph: vw, t });
    if (!act) { const T = veso.T; T.shRx = -1.0; T.shRz = 0.1; T.elR = -0.75; if (!C.moving) T.sp = 0.1; }
    veso.update(dt); sayTo(veso, text);
  }

  /* ---- Chụp hình ở phông tiệc ---- */
  const box = document.createElement('div'); box.id = 'photoPanel'; box.className = 'photo-pop'; box.hidden = true;
  box.innerHTML = '<div class="photo-card"><img alt="Hình chụp tại tiệc UI Say Say"><div class="photo-btns"><a class="primary sm" id="photoSave" download="ui-say-say.jpg">Lưu hình</a><button type="button" class="ghost sm" id="photoAgain">Chụp lại</button><button type="button" class="ghost sm" id="photoClose">Đóng</button></div></div>';
  const flash = document.createElement('div'); flash.className = 'flash'; $('#hud').append(box); document.body.append(flash);
  const blink = () => { flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); };
  let count = null; const POSES = ['cheer', 'like', 'wave', 'flex'];
  const spot = p => near(p, PARTY.photo, PARTY.photo.r);
  function shoot() {
    const cv = renderer.domElement, w = cv.width, h = cv.height, cw = Math.min(w, h * 4 / 3), ch = cw * 0.75, pos = camera.position.clone(), q = camera.quaternion.clone(), fov = camera.fov, hid = [];
    for (const l of [...[...players.values()].flatMap(o => [o.label, o.bubble?.s, o.emo?.s]), kl, ken.say, ...notes]) if (l?.visible) { l.visible = false; hid.push(l); }   // ảnh chỉ có người và phông, không dính bảng tên
    for (const c of scene.children) if (c.visible && Math.hypot(c.position.x - PARTY.photo.x, c.position.z - 11.05) < 2 && c.getObjectByProperty('isSkinnedMesh', true)) { c.visible = false; hid.push(c); }   // ai đi ngang sát ống kính thì bỏ qua
    camera.position.set(PARTY.photo.x, 1.45, 11.05); camera.lookAt(PARTY.photo.x, 1.93, PARTY.back); camera.fov = 2 * Math.atan(Math.tan(27 * Math.PI / 180) * h / ch) * 180 / Math.PI; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); draw();
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1200; c.height = 1080;
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, 1200, 1080); g.drawImage(cv, (w - cw) / 2, (h - ch) / 2, cw, ch, 40, 40, 1120, 840);
    g.fillStyle = '#16243f'; g.textAlign = 'left'; g.textBaseline = 'middle'; fitText(g, 'UI Say Say · Quán Anh Ken', 60, 950, 720, 52, 900);
    const who = [...players.values()].filter(o => !o.seat && spot(o.ch.root.position)).map(o => o.name).slice(0, 5).join(', '); g.fillStyle = '#5a6680'; fitText(g, `${who} · ${new Date().toLocaleDateString('vi-VN')}`, 60, 1016, 860, 34, 600);
    g.save(); g.translate(1035, 902); g.scale(0.32, 0.32); drawSign(g, 360, 500); g.restore();
    camera.position.copy(pos); camera.quaternion.copy(q); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); hid.forEach(l => (l.visible = true));
    const url = c.toDataURL('image/jpeg', 0.9); box.querySelector('img').src = url; $('#photoSave').href = url; closePanels(); box.hidden = false;
  }
  S.photo = () => {
    if (count) return; box.hidden = true; const o = players.get(selfId()); if (!o || o.seat) return;
    o.targetRy = Math.PI; count = { at: sNow(), n: 3, pose: false }; big('3'); sfx.beat(0);
  };
  const big = s => { const b = $('#dzoBig'); b.textContent = s; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); };
  $('#photoAgain').onclick = () => S.photo(); $('#photoClose').onclick = () => (box.hidden = true);
  function updatePhoto(st, me, moving) {
    if (!count) return; const e = st - count.at;
    if (!spot(me) || moving) { count = null; return toast('Đứng yên vô vòng rồi chụp nha!'); }
    const n = 3 - Math.floor(e / 0.8);
    if (n !== count.n && n > 0) { count.n = n; big(String(n)); sfx.beat(0); }
    if (!count.pose && e > 1.3) { count.pose = true; for (const o of players.values()) if (!o.seat && spot(o.ch.root.position)) setAct(o, POSES[Math.floor(Math.random() * 4)], 2.6); }
    if (e > 2.4) { count = null; shoot(); blink(); sfx.shutter(); socket.emit('photo'); }
  }
  socket.on('photo', d => { const o = players.get(d.id); if (!o) return; setAct(o, 'cheer', 1.8); showEmo(o, '📸', 2.4); });

  /* ---- Xiếc, chó mèo ---- */
  socket.on('xiec:tip', d => { sfx.coin(0.6); xiec?.thank(d.name, sNow()); });
  socket.on('pet', d => { pets?.pet(d.i, d.at); const o = players.get(d.id); if (o) showEmo(o, '❤️', 2.2); });

  /* Thứ gì đang ở gần để bấm F */
  S.near = (p, seated, st) => {
    const L = [], C = strollState(VESO_ROUTE, st), K = S.kenAt(st) || { x: 1e3, z: 0 };
    if (!seated && spot(p) && !count) L.push({ key: 'photo', html: `📸 Phông UI Say Say – ${f('chụp hình')}`, run: S.photo });
    if (near(p, C, VESO.reach)) L.push({ key: 'veso', html: `🎫 ${VESO.name} – ${f('mua')}`, run: openVeso });
    if (near(p, K, KEN.reach)) L.push({ key: 'ken', html: `💪 Anh Ken – ${f('chào')}`, run: () => { socket.emit('ken:hi'); const o = players.get(selfId()); if (o && !o.act) setAct(o, 'wave', 1.4); } });
    if (xiecPhase(st) < XIEC.show && near(p, XIEC, XIEC.reach)) L.push({ key: 'xiec', html: `🔥 Xiếc phun lửa – ${f('cho ' + fmtVND(XIEC.tip))}`, run: () => socket.emit('xiec:tip') });
    const a = !seated && pets?.near(p); if (a) L.push({ key: 'pet', html: `${a.kind === 'dog' ? '🐶' : '🐱'} ${esc(a.name)} – ${f('vuốt')}`, run: () => socket.emit('pet', a.i) });
    return L;
  };
  S.update = (dt, st, t, me, moving) => {
    updateKen(dt, st, t, me); updateVeso(dt, st, t); pets?.update(dt, st, t, me); xiec?.update(dt, st, t, me); if (me) updatePhoto(st, me, moving);
  };
  S.ken = ken; S.veso = veso; S.shoot = shoot; return S;
}
