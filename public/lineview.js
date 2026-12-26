// Kart Party — 라인 연습 (혼자 연습의 practice.html이 부르고 game.js가 씀. window.LineView = { load, make, sign, ... })
//
// 하는 일: 가장 빠른 봇이 달린 길을 바닥에 색 화살표로 보여 줌. 색은 그 자리에서 봇이 누르고 있던 버튼 (아래 LOOKS)
//  - 봇의 길은 public/lines.json (tools/ai/lines.js가 봇을 달리게 해서 만듦). 봇을 다시 가르쳤거나 코스 · 주행 숫자를 바꿨으면 그 도구를 다시 돌릴 것
//  - 코스가 라인을 뽑을 때와 다르면(sign이 다름) 틀린 길을 보여 주지 않게 그 코스의 라인은 안 나옴
//  - 겉모습뿐이라 주행 계산 · 기록에는 영향이 없음. 내 차 앞 AHEAD개만 그려서 그리기 명령은 많아야 두 번
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null); // (tools/ai/lines.js · tools/line-check.js)
  else root.LineView = factory(root);
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';
  // ---------- 숫자 (맛을 바꾸려면 여기) ----------
  const AHEAD = 24, AHEAD_LITE = 15, BEHIND = 1;   // 내 차 앞으로 · 뒤로 보여 줄 화살표 수 (하나에 약 6m. 간격은 tools/ai/lines.js의 GAP)
  const LOOKS = [ // 색 · 이름. 화살표의 종류 번호 = 이 줄의 번호
    { color: '#2fe36b', name: '그냥 달리기', icon: '▲' },
    { color: '#ffd21a', name: '왼쪽 드리프트', icon: '◀' },
    { color: '#b45cff', name: '오른쪽 드리프트', icon: '▶' },
    { color: '#ff2f2f', name: '브레이크', icon: '■' },
    { color: '#1fa8ff', name: '부스터', icon: '⚡' },
  ];
  const GO = 0, LEFT = 1, RIGHT = 2, BRAKE = 3, BOOST = 4;
  const MARKS = [null, { color: '#1fa8ff', word: '부스터' }, { color: '#1fa8ff', word: '순간!' }, { color: '#ff5edb', word: '익시드' }]; // 버튼을 누르는 자리의 화살표 색과 글자판
  const LEAN = 0.3;          // 드리프트 화살표의 코를 그쪽으로 기울이는 정도 (색을 헷갈려도 모양으로 보이게)
  const ROWS = 2;            // 누르는 자리부터 화살표 몇 개를 그 색으로 칠할지 (옆에 화살표를 더 놓으면 여러 바퀴의 라인이 겹친 것처럼 보여서, 언제나 한 줄만 그림)
  const SIGN_D = 4.6, SIGN_W = 1.5, SIGN_Y = 0.7, SIGN_K = 2; // 누르는 자리 옆에 세운 글자판: 라인에서 옆으로 · 반폭(높이도 이만큼) · 바닥에서 띄운 높이 (m), 몇 번째 화살표부터 (코앞에서는 화면을 가리니 안 그림)
  const ALPHA = 0.7, EDGE = 0.45; // 화살표 색 · 검은 테두리의 진하기 (0 안 보임 ~ 1 안 비침). 너무 낮추면 밝은 길에서 색을 가리기 어려움
  const LIFT = 0.12;         // 화살표를 땅에서 띄우는 높이 (m). 차가 작아서(바퀴 지름 0.27m) 더 높이면 차가 화살표에 잠겨 보임. 그려진 바닥이 더 높은 자리는 game.js의 liftAt만큼 더 올림
  const SCALE = 0.6;         // 화살표 크기 (1이면 폭 3.4m · 길이 4.6m)
  const LEGEND_MS = 9000;    // 출발하고 이만큼 지나면 색 설명을 접음 (단추만 남음)

  // ---------- 적는 모양 (lines.json) ----------
  // 화살표마다 한 바이트(누른 것) + 앞 화살표에서 옮겨 간 만큼 세 바이트(6cm 단위의 x · y · z). 멀리 건너뛴 자리는 세 바이트씩 온 값
  const U = 0.06, K_BRAKE = 4, K_CUT = 32, K_ON = 64, K_ABS = 128; // 비트: 0~1 드리프트(1 왼쪽 2 오른쪽) · 2 브레이크 · 3~4 표시(MARKS) · 5 앞과 끊김 · 6 부스터가 켜져 있음 · 7 온 값
  const LOOK = new Set(['name', 'theme', 'laps', 'label', 'road', 'roof', 'hide']); // 코스 정의에서 달리는 길과 상관없는 것 (바꿔도 라인은 그대로 씀)
  function sign(T, def) { // 코스의 도장 (def: Track.DEFS[T.id]): 길 · 벽 · 지형지물 · 바나나 가운데 하나라도 바뀌면 달라짐
    let h = 2166136261; const mix = (v) => { h ^= v; h = Math.imul(h, 16777619); }, at = (v) => mix(Math.round(v * 20) | 0);
    at(T.len); for (const C of [T, ...T.links]) for (let i = 0; i < C.N; i += 4) { at(C.xs[i]); at(C.zs[i]); at(C.ys[i]); at(C.hl[i]); at(C.hr[i]); }
    const text = JSON.stringify(def, (k, v) => (LOOK.has(k) ? undefined : v)); for (let i = 0; i < text.length; i++) mix(text.charCodeAt(i));
    return (h >>> 0).toString(36);
  }
  function pack(list) { // (도구에서만)
    const b = []; let x = 0, y = 0, z = 0;
    list.forEach((q, i) => {
      const X = Math.round(q.x / U), Y = Math.round(q.y / U), Z = Math.round(q.z / U), d = [X - x, Y - y, Z - z], far = !i || d.some((v) => v < -127 || v > 127);
      b.push(q.dir | (q.brake ? K_BRAKE : 0) | (q.mark << 3) | (q.cut ? K_CUT : 0) | (q.on ? K_ON : 0) | (far ? K_ABS : 0));
      if (far) for (const v of [X, Y, Z]) b.push(v & 255, (v >> 8) & 255, (v >> 16) & 255); else for (const v of d) b.push(v & 255);
      x = X; y = Y; z = Z;
    });
    return Buffer.from(b).toString('base64');
  }
  function unpack(text) {
    const t = atob(text), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i);
    const L = { n: 0, x: [], y: [], z: [], dir: [], kind: [], mark: [], cut: [] }; let x = 0, y = 0, z = 0, i = 0;
    const s8 = () => (b[i++] << 24) >> 24, s24 = () => { const v = b[i] | (b[i + 1] << 8) | (b[i + 2] << 16); i += 3; return (v << 8) >> 8; };
    while (i < b.length) {
      const k = b[i++], dir = k & 3; if (k & K_ABS) { x = s24(); y = s24(); z = s24(); } else { x += s8(); y += s8(); z += s8(); }
      L.x.push(x * U); L.y.push(y * U); L.z.push(z * U); L.dir.push(dir); L.mark.push((k >> 3) & 3); L.cut.push(k & K_CUT ? 1 : 0); L.kind.push(k & K_BRAKE ? BRAKE : dir || (k & K_ON ? BOOST : GO)); L.n++;
    }
    return L;
  }

  // ---------- 받기 ----------
  let book = null, asked = null;
  function load() { // lines.json은 라인 연습을 켰을 때 한 번만 받음. 못 받으면 다음에 다시
    if (!asked) asked = fetch('lines.json' + (win.__kpV || '')).then((r) => { if (!r.ok) throw new Error('lines.json ' + r.status); return r.json(); }).then((j) => (book = j.lines || {}), (e) => { asked = null; throw e; });
    return asked;
  }
  const timeOf = (id) => (book && book[id] ? book[id].ms : 0); // 그 코스에서 봇의 한 바퀴(편도 코스는 완주) 시간 ms

  const clock = (ms) => { const c = Math.floor(ms / 10), m = Math.floor(c / 6000); return m + ':' + ((c % 6000) / 100).toFixed(2).padStart(5, '0'); };

  // ---------- 화면 ----------
  const CSS = `
#game .line { position: absolute; left: calc(14px + var(--sl)); top: calc(92px + var(--st)); font-size: 12px; font-weight: 800; line-height: 1; color: #fff; pointer-events: none; }
#game .line[hidden], #game.watch .line, #game.res .line, #game.edit .line { display: none; }
#game .line .lon { pointer-events: auto; cursor: pointer; display: inline-block; padding: 7px 11px; border-radius: 999px; background: rgba(20,22,30,.55); border: 1.5px solid rgba(255,255,255,.55); white-space: nowrap; }
#game .line .lon i { font-style: normal; color: ${LOOKS[GO].color}; margin-right: 5px; }
#game .line.off .lon { opacity: .75; } #game .line.off .lon i { color: #a9adbd; }
#game .line .lgd { display: grid; grid-template-columns: auto auto; column-gap: 12px; width: max-content; margin-top: 5px; padding: 5px 11px 5px 8px; border-radius: 11px; background: rgba(20,22,30,.62); }
#game .line .lgd span { display: flex; align-items: center; gap: 7px; height: 17px; white-space: nowrap; }
#game .line .lgd b { align-self: center; padding-left: 20px; color: #c9cde0; font-size: 11px; white-space: nowrap; }
#game .line .lgd i { width: 13px; text-align: center; font-style: normal; font-size: 12px; text-shadow: 0 0 2px #000, 0 1px 2px #000; }
#game .line.side .lgd { position: absolute; left: calc(100% + 8px); top: -16px; margin: 0; }
#game .line.fold .lgd, #game .line.off .lgd { display: none; }
`;
  // 화살표 모양: 앞이 +z, 왼쪽이 +x. 흰 속(색은 화살표마다 곱함)과 그 둘레의 검은 테두리. 속이 비쳐도 색이 탁해지지 않게 테두리는 속과 겹치지 않는 고리로
  function arrowGeo(THREE) {
    const pos = [], col = [], half = (w, tip, back, notch) => [[0, tip], [w, tip - (tip - notch) * 0.95], [w, back], [0, notch]].map((q) => [q[0] * SCALE, q[1] * SCALE]); // [반폭, 코, 꼬리 끝, 안쪽 패임] → 왼쪽 반의 네 꼭짓점
    const out = half(1.72, 2.3, -2.3, -0.75), inn = half(1.4, 1.84, -1.8, -0.3);
    for (const s of [1, -1]) { const tri = (a, b, d, c, al) => { for (const [x, z] of s > 0 ? [a, b, d] : [a, d, b]) { pos.push(s * x, 0, z); col.push(c, c, c, al); } };
      for (let i = 0; i < 3; i++) { tri(out[i], out[i + 1], inn[i + 1], 0.02, EDGE); tri(out[i], inn[i + 1], inn[i], 0.02, EDGE); }
      tri(inn[0], inn[1], inn[2], 1, ALPHA); tri(inn[0], inn[2], inn[3], 1, ALPHA); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); return g;
  }
  function wordsTex(THREE) { // 글자판 세 개를 한 장에
    const c = win.document.createElement('canvas'), W = 256, H = 128; c.width = W; c.height = H * 4; const x = c.getContext('2d');
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 82px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif'; x.lineJoin = 'round';
    for (let k = 1; k < MARKS.length; k++) { x.lineWidth = 22; x.strokeStyle = '#0b0d14'; x.strokeText(MARKS[k].word, W / 2, H * (k - 0.5), W - 26); x.fillStyle = k === 2 ? '#ffffff' : MARKS[k].color; x.fillText(MARKS[k].word, W / 2, H * (k - 0.5), W - 26); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  // K(game.js가 넘겨 줌): { THREE, scene, camera, root, Track, layer, liftAt }. liftAt(x, y, z): 그려진 바닥이 계산한 땅보다 얼마나 높은지. layer: 뒤를 비추는 작은 화면에는 안 나오게 앞 화면 카메라만 보는 층
  function make(K) {
    const { THREE, Track } = K, st = win.document.createElement('style'); st.textContent = CSS; win.document.head.appendChild(st);
    const box = win.document.createElement('div'); box.className = 'line'; box.hidden = true;
    box.innerHTML = '<div class="lon"><i>▲</i><span></span></div><div class="lgd">' + [GO, BOOST, LEFT, RIGHT, BRAKE].map((k) => LOOKS[k]).map((q) => `<span><i style="color:${q.color}">${q.icon}</i>${q.name}</span>`).join('') + '<b></b></div>'; K.root.insertBefore(box, K.root.querySelector('.btn')); // (버튼보다 아래: 버튼을 이 자리로 옮겨 둔 사람은 버튼이 눌리게)
    const label = box.querySelector('.lon span'), guide = box.querySelector('.lgd'), goal = box.querySelector('.lgd b'); let said = '';
    box.querySelector('.lon').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); toggle(); });
    const MAX = AHEAD + BEHIND + 1, geo = arrowGeo(THREE), over = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }, mat = new THREE.MeshBasicMaterial(Object.assign({ vertexColors: true }, over));
    const mesh = (n, order, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); return dress(m, order, name); };
    const dress = (m, order, name) => { m.frustumCulled = false; m.renderOrder = order; m.name = name; m.visible = false; m.layers.set(K.layer); K.scene.add(m); return m; };
    const main = mesh(MAX, 3, 'line'); main.count = 0;
    const WORDS = 8, wg = new THREE.BufferGeometry(), wp = new Float32Array(WORDS * 12), wu = new Float32Array(WORDS * 8), wi = []; for (let i = 0; i < WORDS; i++) wi.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    wg.setAttribute('position', new THREE.BufferAttribute(wp, 3).setUsage(THREE.DynamicDrawUsage)); wg.setAttribute('uv', new THREE.BufferAttribute(wu, 2).setUsage(THREE.DynamicDrawUsage)); wg.setIndex(wi); wg.setDrawRange(0, 0);
    const words = dress(new THREE.Mesh(wg, new THREE.MeshBasicMaterial(Object.assign({ map: wordsTex(THREE) }, over))), 4, 'line-word'); K.camera.layers.enable(K.layer);
    const colors = LOOKS.map((q) => new THREE.Color(q.color)), marks = MARKS.map((q) => q && new THREE.Color(q.color));

    let T = null, L = null, frames = null, done = null, on = false, shown = true, covered = false, loop = false, at = -1, from = 0, drawn = null, far = 0, lookAt = 0, run = 0, light = false, plain = false, placeAt = 0;
    const loc = {}, lk = {}, s0 = {}, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), O = new THREE.Vector3();
    const say = (t) => { if (said !== t) { said = t; label.textContent = t; } };
    const hits = () => { const a = guide.getBoundingClientRect(); return [...K.root.querySelectorAll('.btn')].some((e) => { const b = e.getBoundingClientRect(); return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }); };
    function place() { // 색 설명이 조작 버튼(왼손 배치나 옮겨 둔 버튼)과 겹치면 단추 옆으로, 거기도 겹치면 접어 둠
      box.classList.remove('side', 'fold'); if (!shown || !hits()) return; box.classList.add('side'); if (hits()) box.classList.add('fold');
    }
    const paint = () => { const v = on && shown && !covered && !!L && at >= 0; main.visible = v; words.visible = v && wg.drawRange.count > 0; };
    const face = () => { box.classList.toggle('off', !shown); say(!L ? (book ? '이 코스는 라인이 아직 없어요' : '라인 불러오는 중') : shown ? '라인 켬' : '라인 끔'); goal.textContent = L ? '봇 ' + (loop ? '한 바퀴 ' : '완주 ') + clock(timeOf(T.id)) : ''; };
    function toggle() { if (!on || !L) return; shown = !shown; at = -1; drawn = null; lookAt = 0; face(); paint(); }
    // i번 화살표의 이웃 (끊긴 곳 너머면 자기 자신). 한 바퀴 코스는 끝과 처음이 이어짐
    const step = (i, d) => { let j = i + d; if (j < 0 || j >= L.n) { if (!loop) return i; j = (j + L.n) % L.n; } return L.cut[d > 0 ? j : i] ? i : j; };

    // i번 화살표가 놓일 면: 자리와 왼쪽 · 위 · 앞 축 12개. 처음 보일 때 한 번만 셈
    function frameOf(i) {
      const o = i * 12; if (done[i]) return o; done[i] = 1;
      const a = step(i, -1), b = step(i, 1), x = L.x[i], z = L.z[i]; let y = L.y[i]; Z.set(L.x[b] - L.x[a], 0, L.z[b] - L.z[a]); if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1); Z.normalize();
      const hgt = (f, d) => Track.groundAt(T, x + Z.x * f + Z.z * d, z + Z.z * f - Z.x * d, null, loc, y), g = hgt(0, 0);
      O.set(x, y, z);
      if (T.hasRoll && T.wp[loc.i]) { // 말린 길: 펼친 길에서의 자리를 말린 면 위로. 앞뒤 · 좌우의 네 점도 옮겨서 그 면에 맞춰 눕힘 (길이 비틀리는 곳은 가운데와 가장자리의 비탈이 다름)
        const h = Math.max(0, y - g), hint = loc.i, on = (f, d, v) => { Track.locate(T, x + fx * f + fz * d, z + fz * f - fx * d, hint, 8, loc); Track.surf(T, loc.s, loc.d, h, s0); return v.set(s0.x, s0.y, s0.z); }, fx = Z.x, fz = Z.z;
        Z.copy(on(1.8, 0, Z)).sub(on(-1.8, 0, Y)).normalize(); X.copy(on(0, 1.4, X)).sub(on(0, -1.4, Y)).normalize(); on(0, 0, O); Y.crossVectors(Z, X).normalize();
      } else if (y - g > 0.35) { Z.y = (L.y[b] - L.y[a]) / (Math.hypot(L.x[b] - L.x[a], L.z[b] - L.z[a]) || 1); Z.normalize(); Y.set(0, 1, 0); O.y += 0.25; } // 공중: 날아간 길을 따라 떠 있음
      else { // 땅: 앞뒤 · 좌우의 높이를 재서 비탈과 기울어진 굽이에 맞춰 눕힘 (높이가 뚝 끊긴 가장자리는 평평한 것으로)
        const e = 1.8, slope = (u, v) => { const k = (u - v) / (2 * e); return Math.abs(k) > 0.8 || Math.abs(u - g) > 1.2 || Math.abs(v - g) > 1.2 ? 0 : k; }, kf = slope(hgt(e, 0), hgt(-e, 0)), kd = slope(hgt(0, e), hgt(0, -e));
        O.y = Math.abs(y - g) < 1.2 ? g : y; if (K.liftAt) O.y += Math.max(0, K.liftAt(x, O.y, z)); X.set(Z.z, kd, -Z.x); Z.set(Z.x, kf, Z.z).normalize(); Y.crossVectors(Z, X).normalize();
      }
      X.crossVectors(Y, Z).normalize(); Y.crossVectors(Z, X); O.addScaledVector(Y, LIFT);
      X.toArray(frames, o); Y.toArray(frames, o + 3); Z.toArray(frames, o + 6); O.toArray(frames, o + 9); return o;
    }
    // o의 면 위에 화살표 하나. lean: 코를 왼쪽으로 기울이는 정도
    function put(m, k, o, lean, c) {
      const F = frames, e = m.instanceMatrix.array, q = k * 16; for (let j = 0; j < 3; j++) { const x = F[o + j], y = F[o + 3 + j], z = F[o + 6 + j]; e[q + j] = x; e[q + 4 + j] = y; e[q + 8 + j] = z + x * lean; e[q + 12 + j] = F[o + 9 + j]; }
      e[q + 3] = e[q + 7] = e[q + 11] = 0; e[q + 15] = 1; c.toArray(m.instanceColor.array, k * 3);
    }
    function lapFrom(ps, laps) { // 지금 바퀴의 첫 화살표(출발선)에서 세어 내 차가 몇 번째 화살표에 있는지. 출발선에 못 미쳤으면 음수, 결승선을 넘었으면 L.n 이상 → 지난 바퀴 · 다음 바퀴의 화살표는 안 그림
      if (!loop || !ps) return at; if (ps.lap >= laps) return L.n + BEHIND; // (다 달림)
      if (at >= L.n - AHEAD && (ps.lap < 0 || ps.next === 1)) return at - L.n; // 출발 자리, 또는 막 선을 넘었는데 가장 가까운 화살표는 아직 선 앞의 것
      return at < AHEAD && ps.lap >= 0 && ps.next === 0 ? at + L.n : at; // 아직 선을 안 넘었는데 가장 가까운 화살표는 벌써 선 너머의 것
    }
    function fill() { // 내 차 앞의 화살표들을 다시 늘어놓음 (다음 화살표로 넘어갔을 때만). 한 바퀴의 끝(결승선)에서 멈춤
      let n = 0, nw = 0; const most = (light ? AHEAD_LITE : AHEAD) + BEHIND;
      for (let k = -BEHIND, since = ROWS, press = null; k + BEHIND < most; k++) {
        const i = from + k; if (i < 0) continue; if (i >= L.n) break;
        const o = frameOf(i), dir = L.dir[i], mk = L.mark[i];
        if (!n) for (let b = 1, j = i; b < ROWS && b <= i && !mk; b++) { j = step(j, -1); if (L.mark[j]) { press = marks[L.mark[j]]; since = b; break; } } // (첫 화살표 앞에서 누른 것도 이어서)
        if (mk) { press = marks[mk]; since = 0; if (k >= SIGN_K && nw < WORDS) word(nw++, o, i, mk); }
        put(main, n++, o, dir === LEFT ? LEAN : dir === RIGHT ? -LEAN : 0, since++ < ROWS ? press : colors[L.kind[i]]);
      }
      main.count = n; main.instanceMatrix.needsUpdate = true; main.instanceColor.needsUpdate = true;
      wg.setDrawRange(0, nw * 6); if (nw) { wg.attributes.position.needsUpdate = true; wg.attributes.uv.needsUpdate = true; } drawn = from;
    }
    function word(k, o, i, mk) { // 누르는 자리 옆에 세운 글자판: 길이 더 넓은 쪽에, 달려오는 쪽을 보고
      const x = L.x[i], z = L.z[i], F = frames; let C = T, at = loc; Track.groundAt(T, x, z, null, loc, L.y[i]);
      if (Math.abs(loc.d) > Track.halfAt(T, loc) || !Track.sameLevel(T, loc.s, L.y[i])) { const n = Track.linkAt(T, x, z, lk); if (n >= 0) { C = T.links[n]; at = lk; } } // (갈림길 위면 그 길에서)
      const d0 = at.d * (F[o] * C.nx[at.i] + F[o + 2] * C.nz[at.i]) > 0 ? -SIGN_D : SIGN_D;
      [[1, 0, 0, 1], [-1, 0, 1, 1], [-1, 1, 1, 0], [1, 1, 0, 0]].forEach(([d, h, u, v], c) => { for (let j = 0; j < 3; j++) wp[k * 12 + c * 3 + j] = F[o + 9 + j] + F[o + j] * (d0 + d * SIGN_W) + F[o + 3 + j] * (SIGN_Y + h * SIGN_W); wu[k * 8 + c * 2] = u; wu[k * 8 + c * 2 + 1] = 1 - (mk - 1 + v) / 4; });
    }

    const gap2 = (c, i) => { const dx = c.x - L.x[i], dz = c.z - L.z[i], dy = c.y - L.y[i]; return dx * dx + dz * dz + dy * dy * 6; }; // (위아래로 겹친 길을 가리려고 높이 차이는 크게 침)
    function seek(c, t) { // 내 차에서 가장 가까운 화살표
      let best = Infinity, bi = at;
      if (at >= 0) for (let k = -4; k <= 9; k++) { let i = at + k; if (loop) i = (i + L.n) % L.n; else if (i < 0 || i >= L.n) continue; const q = gap2(c, i); if (q < best) { best = q; bi = i; } }
      if (best > 256 && t > lookAt) { lookAt = t + 250; for (let i = 0; i < L.n; i++) { const q = gap2(c, i); if (q < best) { best = q; bi = i; } } } // 16m 넘게 벗어남(다른 길로 감 · 웜홀 · 복귀): 모두 뒤져서 가장 가까운 곳부터
      far = best; at = bi;
    }
    function open(data) {
      L = null; if (data && data.k === sign(T, Track.DEFS[T.id])) { L = unpack(data.d); if (plain) L.mark = L.mark.map((m) => (m === 3 ? 0 : m)); frames = new Float32Array(L.n * 12); done = new Uint8Array(L.n); loop = !T.p2p; at = -1; drawn = null; lookAt = 0; }
      else if (data) win.console.warn('라인을 뽑은 뒤에 코스 모양이 바뀌었어요. node tools/ai/lines.js ' + T.id);
      face(); paint();
    }
    return {
      start(t, want, lite, noEx) { // 판이 시작될 때마다. want: 이번 판에 라인을 보여 줄지, noEx: 익시드를 끈 판 (익시드를 누르는 자리 표시를 뺌)
        T = t; L = null; plain = !!noEx; on = !!want; shown = true; covered = false; light = !!lite; at = -1; placeAt = 0; const mine = ++run; box.hidden = !on; box.classList.remove('fold'); if (!on) { paint(); return; } // (달리다가 끈 것은 그 판에서만)
        if (book) open(book[T.id]); else { face(); paint(); load().then(() => { if (mine === run && on) open(book[T.id]); }, () => { if (mine === run && on) say('라인을 못 불러왔어요'); }); }
      },
      frame(c, t, since, ps, laps) { // 매 화면. since: 출발하고 지난 시간 (ms, 출발 전이면 음수), ps: 내가 달린 바퀴 { lap, next } (Track.advance), laps: 모두 몇 바퀴
        if (!on || !L) return; if (since > LEGEND_MS) box.classList.add('fold'); else if (t > placeAt) { placeAt = t + 500; place(); } if (!shown) return;
        seek(c, t); from = lapFrom(ps, laps); if (from !== drawn) fill(); paint();
      },
      toggle,
      cover(v) { covered = v; paint(); }, // 중계 · 다시 보기 동안에는 숨김
      stop() { on = false; run++; box.hidden = true; paint(); },
      el: box, state: () => ({ on, shown, covered, n: L ? L.n : 0, at, from, far: Math.sqrt(far), main: main.visible ? main.count : 0, word: words.visible ? wg.drawRange.count / 6 : 0, kind: L && at >= 0 ? L.kind[at] : -1, L }),
    };
  }
  return { load, make, sign, pack, unpack, timeOf, clock, LOOKS, MARKS, has: (id) => !!(book && book[id]) };
});
