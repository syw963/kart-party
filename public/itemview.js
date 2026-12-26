// Kart Party — 아이템전의 폰 화면 (game.js가 씀. window.ItemView = { CSS, make, ICON }): 아이템 버튼 · 선물 상자 · 바나나 · 로켓 · 방패 · 조준 표시 · 경고
//
// 규칙과 판정은 items.js(서버)가 함. 여기는 보여 주고, 버튼을 누르면 '씀'을 알림.
//  - 누르자마자 내 화면에서 먼저 처리하고(부스터는 바로 붙음) 서버에 알림. 서버가 돌려주는 칸 소식('it')은 내가 매긴 번호(u)까지 반영된 것만 믿음
//  - 떨어뜨린 바나나를 밟았는지는 내 폰이 바로 알아내서 알림 (코스의 바나나와 같음)
// K(game.js가 넘겨 줌): { THREE, merge, mat4, bananaGeo, scene, root, els, others, inp, sfx, toast(글, ms), now() 서버 시각, me(), T(), myId(), myTotal(), finished(), send(소식), shake(세기), auto() 봇 주행 구경인지, lit(n, 아이템) 봇이 누른 칸을 켬 (0 큰 버튼, 1 작은 버튼) }
(function () {
'use strict';
const ICON = {
  boost: '<svg viewBox="0 0 48 48"><path d="M27 3L9 27h12l-3 18 21-26H26z" fill="#ffc21a" stroke="#fff" stroke-width="2.500" stroke-linejoin="round"/></svg>',
  shield: '<svg viewBox="0 0 48 48"><path d="M24 4l16 6v12c0 11-7 18-16 22C15 40 8 33 8 22V10z" fill="#4fd2ff"/><path d="M24 4l16 6v12c0 11-7 18-16 22z" fill="#2aa7e6"/><path d="M16 23l6 6 11-12" fill="none" stroke="#fff" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ban: '<svg viewBox="0 0 48 48"><path d="M22 9c1 9-2 15-14 22-3 2-3 5 0 6 8 2 14-2 16-8 1 7 5 12 12 13 4 0 5-3 3-5-7-7-10-15-11-27z" fill="#ffd83a" stroke="#c98a12" stroke-width="2" stroke-linejoin="round"/><path d="M21 4h7v7h-7z" fill="#7a5522"/><path d="M24 14c0 6 0 11 0 15" fill="none" stroke="#c98a12" stroke-width="2" stroke-linecap="round"/></svg>',
  rocket: '<svg viewBox="0 0 48 48"><g transform="rotate(40 24 24)"><path d="M24 3c6 5 8 12 8 19v12H16V22c0-7 2-14 8-19z" fill="#fff"/><path d="M24 3c3.600 3 5.800 6.700 7 10.500H17C18.200 9.700 20.400 6 24 3z" fill="#ff4d5e"/><circle cx="24" cy="20" r="4" fill="#3aa0ff"/><path d="M16 25l-7 9v5l7-4zM32 25l7 9v5l-7-4z" fill="#ff4d5e"/><path d="M19 35h10l-5 11z" fill="#ffc21a"/></g></svg>',
};
const CSS = `
#game .bBoost .ic, #game .bBoost .sub, #game .bBoost .cnt, #game .bItem2 { display: none; }
#game.item .speed .gauge, #game.item .speed .pips { display: none; }
#game.item:not(.edit) .bBoost { border-color: rgba(255,255,255,.65); background: rgba(20,22,30,.42); }
#game.item:not(.edit) .bBoost .lb { display: none; }
#game.item:not(.edit) .bBoost .ic { display: block; position: relative; width: 62%; height: 62%; }
#game .bBoost .ic svg, #game .bItem2 svg { width: 100%; height: 100%; display: block; visibility: hidden; filter: drop-shadow(0 1px 2px rgba(0,0,0,.45)); }
#game .bBoost .ic svg { position: absolute; left: 0; top: 0; }
#game .bBoost .ic svg.on, #game .bItem2 svg.on { visibility: inherit; }
#game.item:not(.edit) .bBoost.has { border-color: #ffc21a; }
#game.item:not(.edit) .bBoost.roll .ic, #game.item .bItem2.roll svg { opacity: .55; }
#game.item:not(.edit) .bBoost.on { background: rgba(255,255,255,.45); }
#game.item:not(.edit) .bBoost .sub { display: block; position: absolute; left: 50%; top: calc(100% + 5px); transform: translateX(-50%); font-size: 13px; white-space: nowrap; text-shadow: 0 1px 3px #000, 0 0 2px #000; }
#game.item:not(.edit) .bBoost.many .cnt { display: grid; place-items: center; position: absolute; right: -4px; bottom: -2px; min-width: 24px; height: 24px; border-radius: 12px; background: #ffc21a; color: #20222b; font-size: 15px; text-shadow: none; }
#game.item:not(.edit) .bBoost.guard { border-color: #fff; background: rgba(79,210,255,.45); box-shadow: 0 0 0 3px rgba(79,210,255,.6), 0 0 12px 3px rgba(79,210,255,.5); }
#game.item:not(.edit) .bBoost.guard::before { content: ''; position: absolute; inset: -3px; border-radius: 50%; box-shadow: 0 0 0 6px rgba(79,210,255,.8), 0 0 28px 9px rgba(79,210,255,.85); animation: kpGuard .18s linear infinite alternate; pointer-events: none; }
#game.item:not(.edit) .bBoost.guard .sub { font-size: 17px; text-shadow: 0 0 7px #4fd2ff, 0 1px 3px #000; }
@keyframes kpGuard { from { opacity: 0; } to { opacity: 1; } }
#game.item:not(.edit) .bItem2 { display: grid; width: 56%; height: 56%; left: -40%; top: -28%; border-radius: 50%; border-width: 2.5px; background: rgba(20,22,30,.5); }
#game.item .bItem2 svg { grid-area: 1 / 1; width: 68%; height: 68%; margin: auto; }
#game.item:not(.edit) .bItem2.none { opacity: .45; }
#game .rear.alarm { border-color: #ff3d3c; box-shadow: 0 0 16px 3px rgba(255,61,60,.9); }
#game .rear.alarm span { font-size: 14px; background: #ff3d3c; padding: 3px 10px; border-radius: 999px; text-shadow: none; left: 5px; top: 5px; }
`;

function make(K) {
  const { THREE, merge, mat4, scene, root, els, others, BANANA } = K, Items = window.Items, Kart = window.Kart, Track = window.Track, F = Kart.F;
  const Z = Kart.P.SIZE, MAX_BOX = 72, SEE = 230; // 한 번에 그리는 상자 수 · 보이는 거리 (m)
  const NAME = Items.KINDS, KINDS = Object.keys(NAME), mix = (a, b, k) => a + (b - a) * k;
  let on = false, boxes = [], gone = [], drops = [], rockets = new Map(), slots = [], seq = 0, shUntil = 0, safeUntil = 0, pend = false, aim = null, threat = null, beepAt = 0, shown = '', autoAt = 0, booms = [];

  // ---------- 그림 (모두 '같은 모양을 여럿 찍는' 덩어리라 종류마다 그리기 한 번) ----------
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const inst = (geo, m, n) => { const q = new THREE.InstancedMesh(geo, m, n); q.count = 0; q.visible = false; q.frustumCulled = false; q.matrixAutoUpdate = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(q); return q; };
  const bow = () => new THREE.TorusGeometry(0.26, 0.09, 5, 9);
  const giftM = inst(merge([
    { geo: B(1.5, 1.2, 1.5), color: '#ff4f86', m: mat4(0, 0, 0) }, { geo: B(1.62, 0.32, 1.62), color: '#ff86ad', m: mat4(0, 0.66, 0) },
    { geo: B(0.34, 1.24, 1.54), color: '#ffe14d', m: mat4(0, 0, 0) }, { geo: B(1.54, 1.24, 0.34), color: '#ffe14d', m: mat4(0, 0, 0) },
    { geo: B(0.36, 0.34, 1.66), color: '#fff0a0', m: mat4(0, 0.67, 0) }, { geo: B(1.66, 0.34, 0.36), color: '#fff0a0', m: mat4(0, 0.67, 0) },
    { geo: bow(), color: '#ffe14d', m: mat4(-0.27, 1.02, 0) }, { geo: bow(), color: '#ffe14d', m: mat4(0.27, 1.02, 0) },
  ]), mat, MAX_BOX);
  const dropM = inst(K.bananaGeo(), mat, Items.DROP_MAX + 2);
  const cone = (r, h, n) => { const g = new THREE.ConeGeometry(r, h, n); g.rotateX(Math.PI / 2); return g; }, tube = new THREE.CylinderGeometry(0.34, 0.4, 1.3, 10); tube.rotateX(Math.PI / 2);
  const tail = cone(0.26, 0.9, 8); tail.rotateY(Math.PI);
  const rockM = inst(merge([
    { geo: tube, color: '#ffffff', m: mat4(0, 0, 0) }, { geo: cone(0.35, 0.7, 10), color: '#ff4d5e', m: mat4(0, 0, 1) }, { geo: tail, color: '#ffc21a', m: mat4(0, 0, -1.05) },
    { geo: B(1.3, 0.09, 0.45), color: '#ff4d5e', m: mat4(0, 0, -0.45) }, { geo: B(0.09, 1.3, 0.45), color: '#ff4d5e', m: mat4(0, 0, -0.45) }, { geo: new THREE.SphereGeometry(0.17, 8, 6), color: '#3aa0ff', m: mat4(0, 0.3, 0.3) },
  ]), mat, 8);
  const bubM = inst(new THREE.SphereGeometry(1.75, 14, 10), new THREE.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.32, depthWrite: false }), 9);
  const boomM = inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffb020 }), 6);
  const aimS = (() => { // 조준 표시 (노린 차 위의 빨간 과녁)
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
    c.lineWidth = 10; c.strokeStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(64, 64, 46, 0, 6.3); c.stroke(); c.lineWidth = 6.5; c.strokeStyle = '#ff3d3c'; c.beginPath(); c.arc(64, 64, 46, 0, 6.3); c.stroke();
    for (let k = 0; k < 4; k++) { c.save(); c.translate(64, 64); c.rotate(k * Math.PI / 2); c.lineWidth = 7; c.beginPath(); c.moveTo(0, -60); c.lineTo(0, -34); c.stroke(); c.restore(); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: false, sizeAttenuation: false })); s.visible = false; s.renderOrder = 5; scene.add(s); return s;
  })();
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
  const put = (m, i, x, y, z, yaw, s, pitch) => { E.set(pitch || 0, yaw, 0); m.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromEuler(E), S.set(s, s, s))); };
  const show = (m, n) => { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; };

  // ---------- 상태 ----------
  const ico = els.boost.querySelector('.ic'), sub = els.boost.querySelector('.sub'), cnt = els.boost.querySelector('.cnt'), two = els.boost.querySelector('.bItem2'), rearT = els.rear.querySelector('span');
  const icons = (el) => { // 그림 넷을 처음에 한 번만 만들어 두고 보일 것만 바꿈 (칸이 도는 동안 0.085초마다 SVG를 새로 읽으면 하필 바쁜 때에 화면이 끊김). 돌려주는 것: 보일 아이템을 정하는 함수
    el.innerHTML = KINDS.map((k) => ICON[k]).join(''); const all = [...el.children]; let now = -1;
    return (k) => { const i = KINDS.indexOf(k); if (i === now) return; if (now >= 0) all[now].classList.remove('on'); if (i >= 0) all[i].classList.add('on'); now = i; };
  };
  const icoShow = icons(ico), twoShow = icons(two);
  const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; }, keysText = els.keys.textContent; // keysText: 스피드전의 키보드 안내 (첫 판이 아이템전이어도 도로 돌려놓게)
  function start(use) {
    on = !!use; root.classList.toggle('item', on);
    boxes = on ? Items.boxes(K.T()) : []; gone = boxes.map(() => 0); // gone[i]: 이때(서버 시각)까지 사라져 있음
    drops = []; rockets.clear(); slots = []; seq = 0; evTm = -Infinity; shUntil = 0; safeUntil = 0; pend = false; aim = null; threat = null; shown = ''; booms = [];
    setText(els.keys, on ? keysText.replace(/Space[^·]*· ↑[^·]*·/, 'Space\u00a0아이템 · C\u00a0둘째\u00a0아이템 ·') : keysText);
    if (!on) for (const m of [giftM, dropM, rockM, bubM, boomM]) show(m, 0);
    aimS.visible = false;
  }
  const name = (id) => { const o = others.get(id); return id === K.myId() ? '나' : o ? o.name : '누군가'; };
  function where(id) { if (id === K.myId() && !K.watch()) { const m = K.me(); return m && { x: m.x, y: m.y, z: m.z }; } const o = others.get(id); return o && o.p.t >= 0 ? { x: o.p.dx, y: o.p.y, z: o.p.dz } : null; }
  function boom(id) { const w = where(id); if (w) { booms.push({ ...w, t: performance.now() }); if (booms.length > 5) booms.shift(); } }
  function hitMe() { // 로켓에 맞음 (공중이면 땅에 닿은 뒤)
    const me = K.me(); if (!me || me.fallT > 0 || me.flatT > 0) return;
    if (me.air) { pend = true; return; }
    pend = false; Kart.spinOut(me, Items.GUARD); K.shake(0.5);
  }

  // ---------- 서버 소식 ----------
  let evTm = -Infinity; // 마지막 아이템 소식의 서버 시각. 아이템 소식은 확실한 길, 위치 소식은 빠른 길로 따로 와서 순서가 바뀔 수 있음
  function events(list, tm) {
    if (!on || !Array.isArray(list)) return;
    if (tm > evTm) evTm = tm;
    const t = K.now(), my = K.myId();
    for (const e of list) {
      const k = e[0];
      if (k === 'it') { if (e[1] < seq) continue; seq = e[1]; const had = slots.length; slots = e[2].map((q) => ({ k: q[0], n: q[1], at: t + q[2], roll: q[2] > 0 })); if (slots.length > had) K.sfx('box'); }
      else if (k === 'box') { const i = e[1]; if (i < gone.length) { if (!(gone[i] > t)) boxPop(i); gone[i] = t + Items.BOX_BACK; } }
      else if (k === 'drop') { drops.push({ id: e[1], x: e[2], y: e[3], z: e[4], by: e[5], t, a: performance.now() }); if (e[5] === my) K.sfx('drop'); }
      else if (k === 'und') cut(e[1]);
      else if (k === 'sh') { if (e[1] === my) shUntil = Math.max(shUntil, t + Items.SHIELD - 60); }
      else if (k === 'rk') { if (e[2] === my) K.sfx('rocket'); else if (e[3] === my) { K.sfx('rocket'); beepAt = 0; } }
      else if (k === 'miss') rockets.delete(e[1]);
      else if (k === 'no') K.toast(e[1] === 'rocket' ? '앞에 쏠 차가 없어요' : '여기에는 못 놓아요', 1200);
      else if (k === 'hit' || k === 'blk') {
        const [, who, by, kind, num] = e, ban = kind === 'ban'; if (ban) cut(num); else rockets.delete(num);
        if (who === my) {
          if (k === 'blk') { shUntil = 0; K.sfx('block'); K.toast('막았다!', 1300); }
          else { const known = ban && safeUntil > t; safeUntil = t + Kart.P.SPIN_T * 1000 + Items.SAFE; if (!ban) { hitMe(); K.sfx('boom'); boom(who); K.toast(name(by) + '의 로켓에 맞았어요!', 1500); } else if (!known) K.toast('바나나! 미끄덩~', 1300); }
        } else {
          if (k === 'hit' && !ban) boom(who);
          if (by === my) { K.sfx(k === 'hit' ? 'gain' : 'block'); K.toast(k === 'blk' ? name(who) + ' 막음!' : ban ? name(who) + ' · 내 바나나를 밟았어요!' : name(who) + ' 명중!', 1500); }
        }
      }
      else if (k === 'all') { for (const [i, ms] of e[1]) if (i < gone.length) gone[i] = t + ms; drops = e[2].map((q) => ({ id: q[0], x: q[1], y: q[2], z: q[3], by: q[4], t: 0, a: 0 })); }
    }
  }
  function cut(id) { const i = drops.findIndex((q) => q.id === id); if (i >= 0) drops.splice(i, 1); }
  function boxPop(i) { const m = K.me(); if (m && Math.hypot(boxes[i].x - m.x, boxes[i].z - m.z) < 60) booms.push({ x: boxes[i].x, y: boxes[i].y + 1, z: boxes[i].z, t: performance.now(), small: 1 }); if (booms.length > 5) booms.shift(); }
  // 위치 소식('w'): 로켓 자리. tm: 그 소식의 서버 시각
  function world(m) {
    if (!on || m.tm < evTm) return; // (방금 터진 로켓이 그 전에 만들어진 위치 소식 때문에 되살아나지 않게)
    const seen = new Set();
    for (const q of m.r || []) {
      const [id, x, y, z, yaw, by, to, left] = q; seen.add(id); let r = rockets.get(id);
      if (!r) rockets.set(id, r = { x, y, z, vx: 0, vy: 0, vz: 0, t: m.tm, dx: x, dy: y, dz: z });
      const dt = (m.tm - r.t) / 1000; if (dt > 0.004) { const k = Math.hypot(x - r.x, z - r.z) > 25 ? 0 : 1 / dt; r.vx = (x - r.x) * k; r.vy = (y - r.y) * k; r.vz = (z - r.z) * k; }
      Object.assign(r, { x, y, z, yaw, by, to, left, t: m.tm });
    }
    for (const id of rockets.keys()) if (!seen.has(id)) rockets.delete(id);
  }

  // ---------- 쓰기 ----------
  const incoming = () => { for (const r of rockets.values()) if (r.to === K.myId()) return r; return null; };
  function target() { // 로켓이 노릴 바로 앞차 (서버의 target과 같은 규칙)
    const mine = K.myTotal(), me = K.me(), T = K.T(); let best = null, bg = Items.RANGE;
    for (const [id, o] of others) {
      if (o.p.t < 0 || (o.p.flags & (F.DONE | F.SAFE | F.GHOST | F.FLAT | F.FALL | F.RAIL))) continue;
      const g = Track.total(T, o, o.s) - mine; if (g <= 0 || g > bg || Math.hypot(o.p.dx - me.x, o.p.dz - me.z) > Items.RANGE + 10) continue;
      let busy = false; for (const r of rockets.values()) if (r.to === id) busy = true; if (busy) continue;
      bg = g; best = { id, o, g };
    }
    return best;
  }
  const guardAt = () => (threat && !(shUntil > K.now()) ? slots.findIndex((q) => q.k === 'shield' && q.at <= K.now()) : -1); // 지금 누르면 막을 수 있는 방패 칸
  // 아이템전에는 작은 순간 부스터 버튼(불꽃)이 없고, 차가 펴진 뒤 0.45초 동안 큰 버튼이 대신함. 스피드전의 누를 수 있는 시간(P.IB_WIN)이 길어져도 여기는 그대로: 길면 아이템을 쓰려던 누름을 삼킴
  const instOn = () => { const me = K.me(); return !!me && me.ibT > Math.max(0, Kart.P.IB_WIN - 0.45); };
  // 버튼을 누름. n: 0 큰 버튼, 1 왼쪽 위 작은 버튼(둘째 칸)
  function press(n) {
    const me = K.me(), inp = K.inp, t = K.now(); if (!on || !me || !inp.go || K.finished()) return;
    const g = n ? -1 : guardAt(); if (g >= 0) { use(g); return; } // 로켓이 오는 중이면 방패부터
    if (!n && instOn() && !me.air) { inp.boost = true; return; } // 차가 펴지는 순간: 순간 부스터 (아이템은 그대로)
    const q = slots[n]; if (!q) { if (!n) inp.boost = true; return; } // (빈 칸: 순간 부스터를 일찍 눌렀다는 안내만)
    if (q.at > t) return; // 아직 뭐가 나올지 도는 중
    use(n);
  }
  function use(i) {
    const me = K.me(), t = K.now(), q = slots[i], k = q.k; let to;
    if (me.spinT > 0 || me.fallT > 0 || me.flatT > 0) return;
    if (k === 'rocket') { const a = target(); if (!a) { K.toast('앞에 쏠 차가 없어요', 1100); return; } to = a.id; }
    if (k === 'ban' && (me.air || me.rail)) { K.toast('지금은 못 놓아요', 900); return; }
    if (k === 'boost') { if (me.rail) return; me.ibT = 0; me.boosters = 1; K.inp.boost = true; }
    if (k === 'shield') { shUntil = t + Items.SHIELD; me.banT = Math.max(me.banT, Items.SHIELD / 1000); K.sfx('shield'); } // (banT: 방패가 켜진 동안은 코스의 바나나도 안 밟힘)
    if (--q.n <= 0) slots.splice(i, 1);
    K.send({ t: 'use', i, k, u: ++seq, to }); return true;
  }

  // ---------- 매 계산 스텝 · 매 화면 ----------
  function step() {
    const me = K.me(); if (!on || !K.inp.go) return;
    if (pend && !me.air) hitMe();
    const t = K.now(), q = drops.length ? Items.on(me, K.myId(), drops, t, safeUntil > t) : null; if (!q) return;
    cut(q.id); const blk = shUntil > t; K.send({ t: 'touch', id: q.id, b: blk ? 1 : 0 });
    if (blk) return; // (방패로 막음: 알림은 서버 소식으로)
    Kart.spinOut(me, Items.GUARD); safeUntil = t + Kart.P.SPIN_T * 1000 + Items.SAFE; K.shake(0.3); K.sfx('spin'); K.toast(q.by === K.myId() ? '내 바나나를 밟았어요!' : name(q.by) + '의 바나나! 미끄덩~', 1400);
  }
  function auto(t) { // 봇 주행 구경: 내 차의 아이템도 저절로 씀
    const g = guardAt(), go = (i) => { const n = i === Math.max(0, g) ? 0 : 1, k = slots[i].k; if (use(i)) K.lit(n, k); }; // (로켓이 오는 중이면 방패가 큰 버튼에 나옴)
    if (g >= 0 && threat.left < 900) { go(g); return; }
    if (t < autoAt) return; autoAt = t + 700; const me = K.me(), T = K.T(), rail = T.trains.some((R) => R.xs.some((X) => (X.s - me.s + T.len) % T.len < 110)); // rail: 건널목 앞 (봇이 기차를 기다리느라 부스터를 참는 곳)
    for (let i = 0; i < slots.length; i++) { const q = slots[i], held = t - q.at; if (held < 700) continue; if (q.k === 'boost' ? me.boostT <= 0 && !me.air && !rail && Math.abs(me.steer) < 0.5 : q.k === 'rocket' ? !!target() : q.k === 'ban' ? held > 2500 : slots.length > 1 && held > 9000) { go(i); return; } }
  }
  function frame(t, dt, cam) { // t: 화면 시각. 그리기 바로 앞에 부름
    if (!on) return;
    const me = K.me(), now = K.now(), live = K.inp.go && !K.finished();
    threat = live ? incoming() : null; if (!live) aim = null;
    if (live) {
      for (let i = 0; i < boxes.length && slots.length < Items.SLOTS; i++) { const b = boxes[i]; if (!(gone[i] > now) && Math.abs(b.x - me.x) < 2.5 && Math.abs(b.z - me.z) < 2.5 && Math.hypot(b.x - me.x, b.z - me.z) < Items.BOX_R && Math.abs(b.y - me.y) < 3) { boxPop(i); gone[i] = now + Items.BOX_BACK; } } // 지나가자마자 내 화면에서 먼저 사라짐 (받는 것은 서버가 정함)
      const armed = slots.some((q) => q.k === 'rocket' && q.at <= now); aim = armed ? target() : null;
      if (threat && t >= beepAt) { beepAt = t + (threat.left > 1200 ? 300 : threat.left > 600 ? 190 : 110); K.sfx('alarm'); }
      if (K.auto()) auto(now);
    }
    // 상자: 둥둥 떠서 돎. 다시 생길 때는 작게 시작해서 커짐
    let n = 0; const cx = cam.position.x, cz = cam.position.z, A = giftM.instanceMatrix.array; // (매 화면 수십 개라 행렬을 바로 적음: 위로 돌고 고르게 커지기만 하므로 자리는 여덟뿐)
    for (let i = 0; i < boxes.length && n < MAX_BOX; i++) { const b = boxes[i], g = gone[i] - now; if (g > 0 || Math.abs(b.x - cx) > SEE || Math.abs(b.z - cz) > SEE) continue; const o = n++ * 16, s = 0.62 * Math.min(1, 0.2 - g / 300), w = b.yaw + t * 0.0011 + i * 0.4, c = Math.cos(w) * s, d = Math.sin(w) * s; A[o] = A[o + 10] = c; A[o + 2] = -d; A[o + 8] = d; A[o + 5] = s; A[o + 12] = b.x; A[o + 13] = b.y + 0.78 + Math.sin(t * 0.003 + i) * 0.07; A[o + 14] = b.z; A[o + 15] = 1; }
    show(giftM, n);
    n = 0; for (const q of drops) if (n < dropM.instanceMatrix.count) put(dropM, n++, q.x, q.y + 0.03, q.z, q.id * 1.3, BANANA * Math.min(1, 0.3 + (t - q.a) / 200)); show(dropM, n);
    // 로켓: 받은 자리 · 속도로 지금 자리를 이어 계산하고, 튀지 않게 부드럽게 따라감
    n = 0; const f = 1 - Math.exp(-dt * 22);
    for (const r of rockets.values()) { if (n >= 8) break; const a = Math.min(0.12, Math.max(0, (now - r.t) / 1000)); r.dx = mix(r.dx + r.vx * dt, r.x + r.vx * a, f); r.dy = mix(r.dy + r.vy * dt, r.y + r.vy * a, f); r.dz = mix(r.dz + r.vz * dt, r.z + r.vz * a, f); if (Math.hypot(r.dx - r.x, r.dz - r.z) > 14) { r.dx = r.x; r.dy = r.y; r.dz = r.z; } put(rockM, n++, r.dx, r.dy - 0.25, r.dz, r.yaw, 0.65); }
    show(rockM, n);
    n = 0; const pulse = 1 + 0.05 * Math.sin(t * 0.02); // 방패
    if (shUntil > now && !K.watch()) put(bubM, n++, me.x, me.y + 0.75 * Z, me.z, 0, pulse * Z);
    for (const o of others.values()) if (o.p.t >= 0 && (o.p.flags & F.SHIELD) && n < 9) put(bubM, n++, o.p.dx, o.p.y + 0.75 * Z, o.p.dz, 0, pulse * Z);
    show(bubM, n);
    n = 0; if (booms.length) booms = booms.filter((q) => t - q.t < (q.small ? 180 : 380)); for (const q of booms) { const u = (t - q.t) / (q.small ? 180 : 380); if (n < 6) put(boomM, n++, q.x, q.y + (q.small ? 0 : 0.4), q.z, t * 0.01, (q.small ? 0.7 : 1.5) * Math.sin(Math.PI * Math.min(1, 0.25 + u * 0.75))); } show(boomM, n);
    aimS.visible = !!aim; if (aim) { aimS.position.set(aim.o.p.dx, aim.o.p.y + 0.8 * Z, aim.o.p.dz); const s = 0.17 + 0.012 * Math.sin(t * 0.012); aimS.scale.set(s, s, 1); }
    hud(t, now, live);
  }
  function hud(t, now, live) {
    const g = live ? guardAt() : -1, end = K.finished(), A = end ? null : g >= 0 ? slots[g] : slots[0], C = end ? null : g > 0 ? slots[0] : slots[1];
    const face = (q) => (!q ? '' : q.at > now ? KINDS[Math.floor(t / 85) % KINDS.length] : q.k);
    for (const q of slots) if (q.roll && q.at <= now) { q.roll = false; K.sfx('gain'); }
    const a = face(A), c = face(C), roll = A && A.at > now, roll2 = C && C.at > now;
    const label = !live || !A || roll ? '' : g >= 0 ? '막기!' : A.k === 'rocket' ? (aim ? '조준 ' + Math.round(aim.g) + 'm' : '앞차 없음') : NAME[A.k];
    const sig = a + '|' + (A ? A.n : 0) + '|' + c + '|' + (C ? C.n : 0) + '|' + (roll ? 1 : 0) + (roll2 ? 1 : 0) + (g >= 0 ? 1 : 0);
    if (sig !== shown) {
      shown = sig;
      icoShow(a); twoShow(c); setText(cnt, A ? String(A.n) : ''); const cl = els.boost.classList; cl.toggle('has', !!A); cl.toggle('many', !!A && !roll && A.n > 1); cl.toggle('roll', !!roll); cl.toggle('guard', g >= 0); two.classList.toggle('none', !C); two.classList.toggle('roll', !!roll2);
    }
    setText(sub, label);
    const al = !!threat; if (al !== els.rear.classList.contains('alarm')) els.rear.classList.toggle('alarm', al); setText(rearT, al ? '로켓이 와요!' : '뒤');
  }
  // 미니맵: 상자(분홍) · 바나나(노랑) · 로켓(빨강). at: 코스 좌표 → 지도 좌표
  function map(c, at, W, H) {
    if (!on) return; const now = K.now(), dot = (x, z, r, col) => { const a = at(x, z); if (a[0] < 3 || a[1] < 3 || a[0] > W - 3 || a[1] > H - 3) return; c.fillStyle = col; c.beginPath(); c.arc(a[0], a[1], r, 0, 6.283); c.fill(); };
    for (let i = 0; i < boxes.length; i++) if (!(gone[i] > now)) dot(boxes[i].x, boxes[i].z, 3.2, '#ff7fab');
    for (const q of drops) dot(q.x, q.z, 3.6, '#ffe14d');
    for (const r of rockets.values()) dot(r.dx, r.dz, 5, '#ff2f2f');
  }
  // 중계 화면(메인 화면의 cast.js): 소식을 차례로 받지 않고, 보고 있는 시각의 상자 · 바나나 · 로켓을 통째로 받음
  function set(s) { gone = s.gone; drops = s.drops; rockets = s.rockets; }
  return { start, events, world, press, instOn, step, frame, map, set, boom, get on() { return on; }, get threat() { return threat; }, state: () => ({ on, slots, drops, rockets: [...rockets.values()], boxes, gone, aim, threat, shUntil, safeUntil, seq }) };
}
window.ItemView = { CSS, make, ICON };
})();
