// 기술 연습장(track.js의 drill)의 바닥 그림 · 바닥 안내선 · 구역 문과 안내판 · 길가 꾸미기. towndeco.js의 도구 상자(kit)를 받아 같은 방식으로 지음
//  바닥 안내선: drill.js의 시범을 미리 달려 보고 그 자취를 그대로 그림 (노랑 = 드리프트 누르는 동안, 하늘색 = 끌기, 흰 점선 = 그냥 달림). 시범을 고치면 선도 저절로 맞음
//  코스 데이터는 theme.town.drill (아래 '짓기'의 주석). 여기 있는 것은 모두 그림이라 차와 부딪히지 않음 (부딪히는 것은 track.js의 벽 · 섬뿐)
(function () {
  const TD = window.TownDeco; if (!TD) return;
  const { FLOORS, parts, art } = TD, { seeded, specks } = art, TAU = Math.PI * 2;
  const FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif', YEL = '#ffc21a', BLUE = '#2f9bff', CYAN = '#2fd0ee', PINK = '#ff4f97', ORANGE = '#ff7a1f', WHITE = '#f6f8fb', DARK = '#262b36';
  // 구역마다 다른 색 (drill.js LIST의 key. 문 · 안내판 · 바닥 숫자. 벽과 연석 색은 track.js의 skins)
  const ZONE = { start: '#ff3d8b', mini: '#1fa56a', corner: '#2f7de0', uturn: '#7a55d6', brake: '#e2453c', flip: '#e0862a', cut: '#7f9a1c', drag: '#0f9fb0', use: '#f2641b', zig: '#d8437f', stack: '#e5a400', ice: '#3f9fe6', exceed: '#a63df0', free: '#4b5a78' }, tone = (st) => ZONE[st.key] || '#4b5a78', num = (st, i) => (st.free ? '★' : String(i + 1));
  const TONE = ['#1fa56a', '#2f7de0', '#7a55d6', '#e2453c', '#e0862a', '#0f9fb0', '#d8437f', '#e5a400', '#3f9fe6', '#a63df0', '#4b5a78']; // 꾸미기(정비고 · 깃발 · 천막)에 돌려 쓰는 색

  // ---------- 바닥 그림 (n = 512px, w m × l m) ----------
  Object.assign(FLOORS, {
    dlot: { w: 26, l: 26, draw(c, n) { // 연습장 아스팔트: 이음매 + 바퀴 자국 + 양쪽 흰 줄
      const rnd = seeded(901), m = n / 26; c.fillStyle = '#5a6170'; c.fillRect(0, 0, n, n);
      for (let k = 0; k < 4; k++) { c.fillStyle = k % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.05)'; c.fillRect(0, k * n / 4, n, n / 4); }
      c.fillStyle = 'rgba(20,22,30,.35)'; for (const y of [0, n / 2]) c.fillRect(0, y, n, 3);
      for (const x of [-7.4, -4.8, 4.8, 7.4]) { c.fillStyle = 'rgba(24,26,34,.13)'; c.fillRect(n / 2 + (x - 0.5) * m, 0, m, n); }
      for (const sg of [-1, 1]) { c.fillStyle = 'rgba(246,248,251,.85)'; c.fillRect(n / 2 + sg * 11.1 * m - 0.14 * m, 0, 0.28 * m, n); }
      specks(c, n, rnd, 1500, 3, 0.1, 0.09);
    } },
    dyard: { w: 24, l: 24, world: true, draw(c, n) { // 자유 마당: 밝은 콘크리트 판 + 얼룩진 타이어 자국
      const rnd = seeded(907), h = n / 4; c.fillStyle = '#8d95a3'; c.fillRect(0, 0, n, n);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '30,34,44'},${0.03 + rnd() * 0.05})`; c.fillRect(i * h, j * h, h, h); }
      c.fillStyle = 'rgba(40,45,56,.45)'; for (let i = 0; i < 4; i++) { c.fillRect(i * h, 0, 2, n); c.fillRect(0, i * h, n, 2); }
      c.lineWidth = 6; for (let k = 0; k < 7; k++) { c.strokeStyle = `rgba(32,34,42,${0.07 + rnd() * 0.08})`; const r = 70 + rnd() * 110, x = r + rnd() * (n - 2 * r), y = r + rnd() * (n - 2 * r), a = rnd() * TAU; for (const e of [0, 15]) { c.beginPath(); c.arc(x, y, r - e, a, a + 1.6 + rnd()); c.stroke(); } }
      specks(c, n, rnd, 1100, 3, 0.08, 0.12);
    } },
  });

  // ---------- 글자 그림 ----------
  const fit = (c, text, x, y, w, px, weight = 900) => { do { c.font = `${weight} ${px}px ${FONT}`; px -= 2; } while (c.measureText(text).width > w && px > 14); c.fillText(text, x, y); };
  const round = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  // 바닥 글자 (1024 × 512, 바탕은 투명): 위 두 줄은 낱말 열둘까지(170 × 110), 아래 두 줄은 구역 숫자(146 × 128)
  const WORDS = [['드리프트', YEL], ['떼기', '#8fd0ff'], ['부스터!', '#ffa35c'], ['반대로', '#ff9cc4'], ['반대로!', '#8cecff'], ['브레이크', '#ff8a7d'], ['짧게', YEL], ['길게', YEL], ['익시드!', '#e3a6ff'], ['지름길', '#d6f06a'], ['순간!', '#ffa35c']], WORD = { ex: 8, cut: 9, on: 0, off: 1, ib: 10, boost: 2, flip: 3, drag: 4, brake: 5, short: 6, long: 7 };
  const floorArt = (list) => (c) => { c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    WORDS.forEach(([t, q], i) => { const y = Math.floor(i / 6) * 110 + 57; let px = 80; c.save(); c.translate((i % 6) * 170 + 85, 0); c.scale(170 / 204, 1); do { c.font = `900 ${px}px ${FONT}`; px -= 2; } while (c.measureText(t).width > 184); c.strokeStyle = 'rgba(26,28,38,.9)'; c.lineWidth = 12; c.strokeText(t, 0, y); c.fillStyle = q; c.fillText(t, 0, y); c.restore(); }); // (한 줄에 여섯: 칸이 좁은 만큼 글자를 눌러 그리고, 바닥에 붙일 때 도로 펴짐)
    list.forEach((st, i) => { const x = (i % 7) * 146 + 73, y = 256 + Math.floor(i / 7) * 128 + 64; c.fillStyle = WHITE; round(c, x - 69, y - 58, 138, 116, 34); c.fill(); c.fillStyle = tone(st); round(c, x - 61, y - 50, 122, 100, 28); c.fill(); c.fillStyle = WHITE; fit(c, st.free ? '자유' : String(i + 1), x, y + 5, 112, 92); }); };
  // 구역 문의 이름판 (512 × 102씩, 1024 × 768)
  const gateArt = (list) => (c) => { c.textAlign = 'left'; c.textBaseline = 'middle';
    list.forEach((st, i) => { if (st.free) return; const t = st.name; const x = (i % 2) * 512, y = Math.floor(i / 2) * 102; c.fillStyle = tone(st); c.fillRect(x, y, 512, 102); c.fillStyle = 'rgba(255,255,255,.14)'; for (let k = 0; k < 7; k++) { c.beginPath(); c.moveTo(x + 150 + k * 62, y); c.lineTo(x + 176 + k * 62, y); c.lineTo(x + 146 + k * 62, y + 102); c.lineTo(x + 120 + k * 62, y + 102); c.fill(); }
      c.fillStyle = WHITE; round(c, x + 14, y + 12, 86, 78, 20); c.fill(); c.fillStyle = tone(st); c.textAlign = 'center'; fit(c, String(i + 1), x + 57, y + 54, 76, 66); c.textAlign = 'left'; c.fillStyle = WHITE; fit(c, t, x + 118, y + 54, 380, 62); }); };
  // 길가 안내판 (512 × 170씩, 1024 × 1280): 누르는 차례를 알약 모양으로
  const HOW = {
    start: [['3 · 2 · 1', WHITE], ['GO!에 맞춰', YEL], ['부스터!', ORANGE]], cut: [['오른쪽 줄로', YEL], ['좁은 길로', WHITE], ['벽 조심', PINK]], use: [['드리프트로 채우고', YEL], ['생기면 바로', WHITE], ['부스터!', ORANGE]],
    mini: [['드리프트 0.2초', YEL], ['떼기', BLUE], ['반대로 펴기', PINK]], corner: [['드리프트 0.6초', YEL], ['반대로 펴기', PINK], ['순간 부스터!', ORANGE]], uturn: [['길게 1초', YEL], ['반대로 펴기', PINK], ['순간 부스터!', ORANGE]],
    brake: [['드리프트', YEL], ['+ 브레이크', '#ff6a5c'], ['떼기', BLUE]], flip: [['드리프트', YEL], ['누른 채 반대로', PINK], ['떼기', BLUE]], drag: [['드리프트 0.4초', YEL], ['두 손 떼기', BLUE], ['다 돌면 반대로', CYAN]],
    zig: [['부스터 켜고', ORANGE], ['오른쪽 짧게', YEL], ['왼쪽 짧게', YEL]], stack: [['부스터 켜고', ORANGE], ['발판 밟기', CYAN], ['또 발판', CYAN]], ice: [['바깥쪽 줄', WHITE], ['미리 꺾기', YEL], ['떼기', BLUE]], exceed: [['익시드', '#d58bff'], ['+ 부스터', ORANGE], ['최고 속도!', WHITE]], free: [['기둥 돌아 8자', YEL], ['마음껏 이어 보기', CYAN]] };
  const boardArt = (list) => (c) => { c.textBaseline = 'middle'; c.textAlign = 'center';
    list.forEach((st, i) => { const row = HOW[st.key] || [[st.name, YEL]], x = (i % 2) * 512, y = Math.floor(i / 2) * 170; c.fillStyle = '#20242f'; c.fillRect(x, y, 512, 170); c.fillStyle = tone(st); c.fillRect(x, y, 512, 68); c.fillStyle = WHITE; fit(c, num(st, i) + (st.free ? ' ' : '. ') + st.name, x + 256, y + 37, 470, 50);
      const px = 34; c.font = `900 ${px}px ${FONT}`; const gap = 26, w = row.map(([t]) => c.measureText(t).width + 26), all = w.reduce((a, b) => a + b, 0) + gap * (row.length - 1), k = Math.min(1, 488 / all); c.save(); c.translate(x + 256, y + 119); c.scale(k, k); let a = -all / 2;
      row.forEach(([t, q], j) => { c.fillStyle = q; round(c, a, -34, w[j], 68, 18); c.fill(); c.fillStyle = q === BLUE || q === '#ff6a5c' || q === PINK ? '#fff' : DARK; c.fillText(t, a + w[j] / 2, 2); a += w[j]; if (j + 1 < row.length) { c.fillStyle = WHITE; c.beginPath(); c.moveTo(a + 7, -12); c.lineTo(a + 20, 0); c.lineTo(a + 7, 12); c.fill(); a += gap; } }); c.restore(); }); };
  // 울타리 광고 여덟 장 (512 × 128씩, 1024 × 512). 모두 이 게임에서 지어낸 이름
  const ADS = [['카트 파티', '#ff3d8b', '#fff'], ['미끄럼 타이어', '#22305c', YEL], ['순간 부스터', ORANGE, '#fff'], ['연습은 배신 안 해', '#1fa56a', '#fff'], ['톡톡 음료', '#0f9fb0', '#fff'], ['빙글 정비소', '#7a55d6', '#fff'], ['고무 냄새 카페', YEL, DARK], ['한 바퀴 더!', '#2f7de0', '#fff']];
  const adsArt = (c) => { c.textAlign = 'center'; c.textBaseline = 'middle'; ADS.forEach(([t, bg, fg], i) => { const x = (i % 2) * 512, y = (i >> 1) * 128; c.fillStyle = bg; c.fillRect(x, y, 512, 128); c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(x, y, 512, 30); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(x, y + 104, 512, 24); c.fillStyle = fg; fit(c, t, x + 256, y + 68, 450, 72); }); };

  // ---------- 짓기 ----------
  // theme.town.drill = {
  //   yard: [x0, x1, z0, z1] 자유 마당 (둘레에 고깔 · 바닥 원),
  //   garage: [x, z, 방향, 칸 수] 정비고, control: [x, z] 관제탑, hangar: [x, z, 방향] 격납고, stands: [[s, 쪽, 길이]] 관중석,
  //   tyres: [[s0, s1, 쪽]] 굽이 바깥의 타이어 벽, ads: [[s0, s1, 쪽]] 광고 울타리, lights: [[s, 쪽]] 조명탑, flags: [[s0, s1, 간격, 쪽]] 깃발, tents: [[s, 쪽]] 천막, boxes: [[x, z, 방향, 층]] 컨테이너, lot: [x, z, 줄, 칸] 연습용 카트 주차장 }  쪽 = 1 왼쪽 · -1 오른쪽
  parts.push(function* (kit) {
    const { THREE, T, tw, Track, C, dim, frame, at, half, look, clear, person, built, lite, addCut, canvasTex } = kit, q = tw.drill; if (!q || !window.Drill) return;
    const LIST = window.Drill.LIST, G0 = frame(0, 0, 0, 0).glow(), rnd = seeded(911), o = {}, pd = {};
    const gap = (x, z) => { Track.locate(T, x, z, null, 0, o); let g = Math.abs(o.d) - Math.max(T.hl[o.i], T.hr[o.i]); for (const L of T.links) { Track.locate(L, x, z, null, 0, o); if (!o.end) g = Math.min(g, Math.abs(o.d) - Track.halfAt(L, o)); } for (const A of T.areas) g = Math.min(g, Track.polyDist(A, x, z, pd)); return g; }; // 가장 가까운 길 · 지름길 · 마당 끝까지
    const edge = (s, sg, off) => at(-1, s, sg * (half(-1, s, sg) + off)), stand = (s, sg, off) => { const p = edge(s, sg, off); return frame(p.x, 0, p.z, look(p.yaw, sg)); }; // 길가에서 길을 바라보고 섬
    // 그림이 든 네모를 모으는 통
    const sheet = () => ({ p: [], u: [], n: 0 }), put4 = (S, v, u0, v0, u1, v1) => { const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; for (const k of [0, 1, 2, 0, 2, 3]) { S.p.push(...v[k]); S.u.push(...uv[k]); } S.n++; }; // v: 왼아래 · 오른아래 · 오른위 · 왼위
    const flat = sheet(), gates = sheet(), boards = sheet(), ads = sheet();
    const cell = (i, cols, w, h, W, H, y0 = 0) => { const x = (i % cols) * w, y = y0 + Math.floor(i / cols) * h; return [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H]; };

    // ----- 바닥 안내선 -----
    const Y = 0.075, on = (x, z, yaw, f, d) => [x + Math.sin(yaw) * f + Math.cos(yaw) * d, Y, z + Math.cos(yaw) * f - Math.sin(yaw) * d]; // f 앞 · d 왼쪽
    const patch = (x, z, yaw, f0, f1, d0, d1, color) => G0.face(on(x, z, yaw, f0, d1), on(x, z, yaw, f0, d0), on(x, z, yaw, f1, d0), on(x, z, yaw, f1, d1), C(color));
    const word = (S, x, z, yaw, f, w, l, uv, d = 0) => { const h = Y + 0.012, v = [on(x, z, yaw, f, d + w / 2), on(x, z, yaw, f, d - w / 2), on(x, z, yaw, f + l, d - w / 2), on(x, z, yaw, f + l, d + w / 2)]; for (const a of v) a[1] = h; put4(S, v, ...uv); };
    for (let k = 0; k < LIST.length; k++) {
      yield; const st = LIST[k], { path, marks } = window.Drill.trace(T, st), nx = LIST[k + 1], cut = nx && !nx.free ? path.findIndex((p, i) => { if (i < 20) return false; Track.locate(T, p[0], p[1], null, 0, o); return o.s > nx.sp + 4; }) : -1, lap = st.free ? path.findIndex((p, i) => i > 60 && Math.hypot(p[0] - path[24][0], p[1] - path[24][1]) < 5) : cut < 0 ? path.length : cut; // (다음 구역의 선이 시작하는 곳에서 끊음: 두 선이 겹치지 않게)
      const edges = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; }); // 왼쪽
      yield; for (let i = 0; i + 1 < Math.min(path.length, lap + 1 || path.length); i++) { const p = path[i], r = path[i + 1], kind = st.free ? 0 : r[2]; if (!kind && i % 2) continue; const w = kind ? 0.42 : 0.2, u = edges[i], v = edges[i + 1], c = kind === 1 ? YEL : kind === 2 ? CYAN : st.free ? YEL : '#e9eef6';
        G0.face([p[0] + u[0] * w, Y, p[1] + u[1] * w], [p[0] - u[0] * w, Y, p[1] - u[1] * w], [r[0] - v[0] * w, Y, r[1] - v[1] * w], [r[0] + v[0] * w, Y, r[1] + v[1] * w], C(c)); }
      if (st.free) continue;
      const many = {}; let lastW = null;
      for (const m of marks) { const c = m.k === 'on' ? YEL : m.k === 'off' ? BLUE : m.k === 'flip' ? PINK : m.k === 'drag' ? CYAN : m.k === 'ex' ? '#b65cff' : ORANGE, n = (many[m.k] = (many[m.k] || 0) + 1);
        if (m.k === 'ib' && st.key !== 'corner' && st.key !== 'uturn') continue; // (순간 부스터는 배우는 구역에서만 알려 줌: 바닥이 어지럽지 않게)
        if (m.k === 'ib' || m.k === 'boost' || m.k === 'ex') { for (let j = 0; j < 3; j++) for (const sg of [1, -1]) { const f = j * 1.3; G0.two(on(m.x, m.z, m.yaw, f, 0), on(m.x, m.z, m.yaw, f + 0.7, 0), on(m.x, m.z, m.yaw, f - 0.5, sg * 1.6), on(m.x, m.z, m.yaw, f - 1.2, sg * 1.6), c); } }
        else patch(m.x, m.z, m.yaw, -0.45, 0.45, -2.6, 2.6, c);
        if (st.key === 'zig' && n > 1) continue;
        const w = m.k === 'on' && st.key === 'zig' ? WORD.short : m.k === 'on' && st.key === 'uturn' ? WORD.long : WORD[m.k], far = lastW && Math.hypot(lastW[0] - m.x, lastW[1] - m.z) < 7; // (앞 글자와 겹치면 옆으로)
        word(flat, m.x, m.z, m.yaw, m.k === 'on' ? -5.2 : 0.8, 6.4, 3.45, cell(w, 6, 170, 110, 1024, 512), far ? (m.dir || 1) * 5.6 : 0); lastW = [m.x, m.z];
        if (st.key === 'brake' && m.k === 'on') { const b = path.find((p) => Math.hypot(p[0] - m.x, p[1] - m.z) > 9 && p[2] === 1); if (b) word(flat, b[0], b[1], m.yaw, 0, 6.4, 3.45, cell(WORD.brake, 6, 170, 110, 1024, 512), -4.6); }
      }
    }
    // 지름길 입구로 이끄는 글자와 화살표
    for (const st of LIST) { if (st.link == null || !T.links[st.link]) continue; const L = T.links[st.link], d = st.moves[0].d; for (const back of [46, 30, 14]) { const p = at(-1, L.sA - back, d); if (back === 46) word(flat, p.x, p.z, p.yaw, 0, 6.4, 3.45, cell(WORD.cut, 6, 170, 110, 1024, 512)); else for (let j = 0; j < 3; j++) for (const sg of [1, -1]) { const f = j * 1.3; G0.two(on(p.x, p.z, p.yaw, f, 0), on(p.x, p.z, p.yaw, f + 0.7, 0), on(p.x, p.z, p.yaw, f - 0.5, sg * 1.6), on(p.x, p.z, p.yaw, f - 1.2, sg * 1.6), C('#c6e34a')); } } }
    // 구역 숫자 (문을 지나자마자 길 양옆)
    for (let k = 0; k < LIST.length; k++) { const st = LIST[k]; if (st.free) continue; const s = st.g0 + 3; for (const sg of [1, -1]) { const p = at(-1, s, sg * (half(-1, s, sg) - 3.4)); word(flat, p.x, p.z, p.yaw, 0, 4.6, 5, cell(k, 7, 146, 128, 1024, 512, 256)); } }
    // 자유 마당: 기둥 둘레의 점선 원과 숫자
    if (q.yard) { yield; for (const A of T.islands) { if (A.pts.length < 10) continue; for (const [r, n] of [[13.5, 28], [21, 44]]) for (let j = 0; j < n; j += 2) { const a = j / n * TAU, b = (j + 1) / n * TAU, p = (e, w) => [A.cx + Math.sin(e) * (r + w), Y - 0.012, A.cz + Math.cos(e) * (r + w)]; G0.face(p(a, -0.14), p(a, 0.14), p(b, 0.14), p(b, -0.14), C(WHITE)); } }
      word(flat, -124, 118, Math.PI / 2, 0, 7, 8, cell(LIST.length - 1, 7, 146, 128, 1024, 512, 256)); }

    // ----- 구역 문 · 안내판 -----
    const tyre = (F, a, h, f, r, t, c = '#2b2e38', n = 7) => F.lathe(a, f, [[r * 0.62, h + t * 0.5], [r * 0.8, h], [r, h + t * 0.25], [r, h + t * 0.75], [r * 0.8, h + t], [r * 0.55, h + t * 0.72]], n, c);
    const sail = (F, a, h, f, c, n) => { F.box(a, 0, f, 0.16, h, 0.16, '#d5dae3'); const k = Math.sin(n * 2.3) * 0.4; F.two([a, h - 3.4, f], [a + 0.9, h - 3.1, f + 0.15 + k * 0.3], [a + 1.25, h - 0.9, f + 0.3 + k], [a, h - 0.1, f], c, dim(c, 1.06)); };
    const panel = (S, F, a, h, f, w, t, uv, back) => put4(S, (back ? [[a + w / 2, h, f], [a - w / 2, h, f], [a - w / 2, h + t, f], [a + w / 2, h + t, f]] : [[a - w / 2, h, f], [a + w / 2, h, f], [a + w / 2, h + t, f], [a - w / 2, h + t, f]]).map(F.pt), ...uv);
    for (let k = 0; k < LIST.length; k++) { const st = LIST[k], hue = tone(st); if (st.free) continue; yield;
      const s = st.g0 - 8, p = at(-1, s, 0), F = frame(p.x, 0, p.z, p.yaw + Math.PI), hl = half(-1, s, 1) + 1.7, hr = half(-1, s, -1) + 1.7, uv = cell(k, 2, 512, 102, 1024, 768); // F의 앞(f+)은 달려오는 쪽, a+는 길의 오른쪽 (돌려 세웠으므로)
      if (!st.stand) { // (출발선에는 출발 문이 이미 서 있음)
      for (const [a, e] of [[-hl, -1], [hr, 1]]) { for (const x of [0, 1.5]) for (const z of [-0.6, 0.6]) F.box(a + e * x, 0, z, 0.26, 9.9, 0.26, hue); for (let y = 1; y < 9; y += 2) { F.two([a, y, 0.6], [a + e * 1.5, y + 1.8, 0.6], [a + e * 1.5, y + 2, 0.6], [a, y + 0.2, 0.6], dim(hue, 1.15)); F.box(a + e * 0.75, y, 0, 1.6, 0.16, 1.3, dim(hue, 0.9), { under: true }); } F.box(a + e * 0.75, 0, 0, 2.3, 0.6, 2.2, '#c9ced8'); for (let j = 0; j < 3; j++) tyre(F, a + e * 0.75, j * 0.42, 2, 0.75, 0.42, j % 2 ? WHITE : '#2b2e38'); sail(F.fine(), a + e * 0.75, 13.4, 0, hue, k + e); }
      const c = (hr - hl) / 2, W = hl + hr; F.box(c, 9.4, 0, W + 3, 0.3, 1.4, hue, { under: true }); F.box(c, 7.05, 0, W + 0.4, 0.24, 1.0, hue, { under: true });
      F.box(c, 7.25, 0, 13, 2.3, 0.7, WHITE, { g: 1, under: true }); panel(gates, F, c, 7.35, 0.38, 12.6, 2.1, uv); panel(gates, F, c, 7.35, -0.38, 12.6, 2.1, uv, true);
      for (const e of [-1, 1]) { const x0 = c + e * 6.7, x1 = c + e * (W / 2), n = Math.max(1, Math.round(Math.abs(x1 - x0) / 2.2)); for (let j = 0; j < n; j++) { const a = x0 + (x1 - x0) * j / n, b = x0 + (x1 - x0) * (j + 1) / n, y0 = j % 2 ? 7.3 : 9.2, y1 = j % 2 ? 9.2 : 7.3; F.two([a, y0, 0], [b, y1, 0], [b, y1 + 0.2, 0], [a, y0 + 0.2, 0], hue); } }
      built.push([p.x, p.z, 2]);
      }
      // 안내판: 문 뒤 길가에서 앞이 안 가려지는 첫 자리
      find: for (const ds of [16, 24, 8, 34, 44]) for (const sg of [-1, 1]) { const e = edge(s + ds, sg, 5.4), r = 4.6; if (gap(e.x, e.z) < 4.2 || clear(e.x, e.z, r) < 7.6 || built.some((v) => Math.hypot(v[0] - e.x, v[1] - e.z) < v[2] + r)) continue;
        const B = frame(e.x, 0, e.z, e.yaw + Math.PI - sg * 0.42), u = cell(k, 2, 512, 170, 1024, 1280); for (const a of [-3.4, 3.4]) B.box(a, 0, -0.25, 0.36, 3.2, 0.36, '#4a5264'); B.box(0, 2.9, -0.22, 10.4, 3.7, 0.34, WHITE, { g: 1, under: true }); panel(boards, B, 0, 3.08, 0, 10, 3.32, u); built.push([e.x, e.z, r]); break find; }
    }
    if (q.yard) { const [x0, x1, z0, z1] = q.yard, F = frame(x1 + 4.5, 0, (z0 + z1) / 2, -Math.PI / 2), B = frame(-60, 0, z1 + 4.5, Math.PI), u = cell(LIST.length - 1, 2, 512, 170, 1024, 1280); // 마당 끝의 큰 판 둘
      for (const [H, W] of [[F, 17], [B, 14]]) { const t = W * 0.332; for (const a of [-W * 0.38, W * 0.38]) H.box(a, 0, -0.4, 0.5, 3, 0.5, '#4a5264'); H.box(0, 2.4, -0.3, W + 0.6, t + 0.5, 0.5, WHITE, { g: 1, under: true }); panel(boards, H, 0, 2.65, 0, W, t, u); built.push([H.x, H.z, W * 0.5]); }
      for (const A of T.islands) { const big = A.pts.length >= 10, H = frame(A.cx, A.look, A.cz, 0); if (big) { for (let j = 0; j < 4; j++) tyre(H, 0, j * 1.25, 0, 5.4 - j * 0.35, 1.25, j % 2 ? WHITE : '#30333e', lite ? 9 : 14); H.lathe(0, 0, [[3.2, 4.4], [2.2, 5.2, YEL], [0.3, 9.4, ORANGE], [0, 9.6]], 10, YEL); } else for (let j = 0; j < 3; j++) tyre(H, 0, j * 0.7, 0, 1.6, 0.7, j % 2 ? WHITE : '#e2453c', 9); } }

    // ----- 길가: 타이어 벽 · 광고 울타리 · 깃발 · 조명탑 -----
    const cone = (F, a, f, z = 1) => { F = F.fine(); F.box(a, 0, f, 0.8 * z, 0.1, 0.8 * z, '#d8541c'); F.lathe(a, f, [[0.32 * z, 0.1, ORANGE], [0.22 * z, 0.55 * z, ORANGE], [0.22 * z, 0.55 * z, WHITE], [0.15 * z, 0.8 * z, WHITE], [0.15 * z, 0.8 * z, ORANGE], [0.05 * z, 1.15 * z, ORANGE], [0, 1.15 * z]], 6, ORANGE); };
    for (const [s0, s1, sg] of q.tyres || []) for (let s = s0, j = 0; s < s1; s += lite ? 2.7 : 1.8, j++) { if (!(j & 7)) yield; const e = edge(s, sg, 1.7); if (gap(e.x, e.z) < 1.2) continue; const F = frame(e.x, 0, e.z, 0), c = ['#2b2e38', '#e2453c', '#2b2e38', WHITE][j % 4], n = Math.min(4, Math.floor((clear(e.x, e.z, 0.9)) / 0.52)); for (let t = 0; t < n; t++) F.lathe(0, 0, [[0.78, t * 0.52], [0.86, t * 0.52 + 0.26], [0.78, t * 0.52 + 0.5], ...(t === n - 1 ? [[0.3, t * 0.52 + 0.4]] : [])], 6, c); }
    for (const [s0, s1, sg] of q.ads || []) { const L = 5, n = Math.floor((s1 - s0) / L); let prev = null; for (let i = 0; i <= n; i++) { if (!(i & 7)) yield; const e = edge(s0 + i * L, sg, 1.1), ok = gap(e.x, e.z) > 0.7 && clear(e.x, e.z, 0.6) > 2.7, cur = ok ? e : null; if (ok) frame(e.x, 0, e.z, e.yaw).box(0, 0, 0, 0.18, 2.75, 0.18, '#aab2c0'); if (prev && cur) { const g = (i + (sg > 0 ? 3 : 0)) % 8, uv = cell(g, 2, 512, 128, 1024, 512), P = (r, h) => [r.x, h, r.z], v = sg > 0 ? [P(prev, 1.35), P(cur, 1.35), P(cur, 2.6), P(prev, 2.6)] : [P(cur, 1.35), P(prev, 1.35), P(prev, 2.6), P(cur, 2.6)]; put4(ads, v, ...uv); frame(0, 0, 0, 0).face(v[1], v[0], v[3], v[2], '#7d8798'); } prev = cur; } }
    for (const [s0, s1, step, sg] of q.flags || []) for (let s = s0, j = 0; s < s1; s += step, j++) { const e = edge(s, sg, 2.8); if (gap(e.x, e.z) > 2) sail(frame(e.x, 0, e.z, e.yaw), 0, 6.6, 0, [TONE[0], YEL, TONE[1], '#ff3d8b', TONE[5]][j % 5], j); }
    for (const [s, sg] of q.lights || []) { yield; const F = stand(s, sg, 4.6), r = 1.4; if (gap(F.x, F.z) < 2.5 || built.some((v) => Math.hypot(v[0] - F.x, v[1] - F.z) < v[2] + r)) continue; F.box(0, 0, 0, 1.6, 0.8, 1.6, '#aab2c0'); F.lathe(0, 0, [[0.34, 0.6], [0.2, 15.4]], 6, '#c5ccd8'); F.box(0, 15, 0.4, 4.6, 2.5, 0.4, '#4a5264', { under: true }); const S = F.glow(); for (const a of [-1.6, -0.55, 0.55, 1.6]) for (const h of [15.25, 16.4]) S.box(a, h, 0.64, 0.8, 0.85, 0.1, '#fffbe2', { g: 1 }); built.push([F.x, F.z, r]); }

    // ----- 정비고 · 관제탑 · 격납고 · 주차장 · 천막 · 컨테이너 · 관중석 -----
    const kart = (F, a, f, turn, c) => { const K = F.sub(a, 0, f, turn).fine(); K.box(0, 0.25, 0, 1.3, 0.3, 2.3, c, { top: dim(c, 1.08) }); K.box(0, 0.5, 1.15, 1.5, 0.35, 0.5, WHITE); K.box(0, 0.5, -0.45, 0.8, 0.8, 0.5, '#2b2e38'); for (const x of [-0.85, 0.85]) for (const z of [-0.8, 0.85]) K.box(x, 0, z, 0.4, 0.62, 0.66, '#23252e'); };
    if (q.garage) { yield; const [x, z, ry, n] = q.garage, F = frame(x, 0, z, ry), W = 9, L = n * W, S = F.fine(); F.box(0, 0, -5.4, L, 6.2, 0.6, '#cfd6e1'); F.box(0, 6.2, 0, L + 1.4, 0.7, 12.4, '#33415f', { under: true, top: '#46587f' }); F.box(0, 5, 5.4, L, 1.2, 0.5, WHITE, { under: true }); F.box(0, 0, 0, L, 0.1, 11.4, '#6f7785', { top: '#7b8392' });
      for (let j = 0; j <= n; j++) F.box(-L / 2 + j * W, 0, 0, 0.5, 6.2, 11.2, j % 2 ? '#dfe4ec' : '#c3cad6');
      for (let j = 0; j < n; j++) { const a = -L / 2 + (j + 0.5) * W, hue = TONE[j % 9]; S.box(a, 5.15, 5.7, W - 1, 0.9, 0.1, hue, { g: 1 }); if (j % 3 === 2) { for (let h = 0; h < 5; h += 0.62) F.box(a, h, 5.2, W - 0.6, 0.56, 0.2, h % 1.24 < 0.6 ? '#aab4c4' : '#9aa5b7'); } else { kart(F, a - 1.8, 1.5, 0.15, hue); kart(F, a + 1.9, 0.6, -0.1, TONE[(j + 4) % 9]); S.box(a, 0, -4.6, 6, 1.1, 0.9, '#c8443a'); for (let t = 0; t < 3; t++) tyre(S, a - 3.4, t * 0.4, -3.2, 0.6, 0.4); } if (!lite) person(F, a + 0.2, 4.4, rnd() * 6, j * 5 + 1); built.push([F.pt([a, 0, 0])[0], F.pt([a, 0, 0])[2], 7]); }
      for (let j = 0; j < n; j += 2) { const a = -L / 2 + (j + 0.5) * W; sail(S, a, 11, 5, [YEL, '#ff3d8b', BLUE][(j / 2) % 3], j); S.box(a + W, 6.9, -2, 2.4, 1.3, 1.8, '#dfe4ec'); } }
    if (q.control) { yield; const [x, z] = q.control, F = frame(x, 0, z, Math.PI), G = F.glow(); F.box(0, 0, 0, 11, 4, 9, '#dfe4ec', { top: '#b9c1ce' }); G.box(0, 1.5, 4.55, 9, 1.5, 0.1, '#5aa7d8', { g: 1 }); F.lathe(0, 0, [[2.6, 4], [2.1, 15]], 8, WHITE); for (let j = 0; j < 3; j++) F.lathe(0, 0, [[2.66 - j * 0.13, 6.4 + j * 3], [2.56 - j * 0.13, 7.6 + j * 3]], 8, '#e2453c');
      F.lathe(0, 0, [[2.2, 14.4], [5.2, 16.4], [5.4, 17]], 8, '#c3cad6'); G.lathe(0, 0, [[5.1, 17], [5.7, 20]], 8, '#3f8fc4'); for (let j = 0; j < 8; j++) { const a = j / 8 * TAU; F.two([Math.sin(a) * 5.2, 17, Math.cos(a) * 5.2], [Math.sin(a + 0.06) * 5.2, 17, Math.cos(a + 0.06) * 5.2], [Math.sin(a + 0.06) * 5.85, 20, Math.cos(a + 0.06) * 5.85], [Math.sin(a) * 5.85, 20, Math.cos(a) * 5.85], WHITE); } F.lathe(0, 0, [[6.3, 20], [6.3, 20.7], [0, 22]], 8, '#e2453c'); F.box(0, 21.6, 0, 0.18, 6, 0.18, WHITE); G.box(0, 27.4, 0, 0.7, 0.7, 0.7, '#ff4040'); built.push([x, z, 8]); }
    if (q.hangar) { yield; const [x, z, ry] = q.hangar, F = frame(x, 0, z, ry), R = 15, D = 17, M = lite ? 8 : 14, P = (j, r, f) => { const a = Math.PI * j / M; return [Math.cos(a) * r, Math.sin(a) * r * 0.86, f]; };
      for (let j = 0; j < M; j++) { const c = j % 2 ? '#c5cedb' : '#b3bdcc'; F.face(P(j, R, D), P(j, R, -D), P(j + 1, R, -D), P(j + 1, R, D), dim(c, 0.86), c); F.face(P(j, R - 0.4, -D), P(j, R - 0.4, D), P(j + 1, R - 0.4, D), P(j + 1, R - 0.4, -D), '#5c6679'); F.two(P(j, R - 1.4, D + 0.05), P(j, R, D + 0.05), P(j + 1, R, D + 0.05), P(j + 1, R - 1.4, D + 0.05), '#e2453c'); F.tri(P(j, R - 0.4, -D + 0.5), P(j + 1, R - 0.4, -D + 0.5), [0, 0, -D + 0.5], C('#7a8598')); }
      F.box(0, 0, 0, R * 1.9, 0.08, D * 2, '#8b93a1', { top: '#949cab' }); kart(F, -6, 8, 0.3, TONE[3]); kart(F, 0, 5, 0, TONE[1]); kart(F, 6, 8, -0.3, TONE[7]); for (const a of [-10, 10]) for (let t = 0; t < 4; t++) tyre(F, a, t * 0.6, 12, 1, 0.6, t % 2 ? WHITE : '#2b2e38'); built.push([x, z, 24]); }
    if (q.lot) { yield; const [x, z, rows, cols] = q.lot, F = frame(x, 0, z, 0), W = cols * 3.4 + 2, D = rows * 7 + 1; F.box(0, 0, 0, W, 0.06, D, '#7b8392', { top: '#858d9c' }); for (let r = 0; r < rows; r++) for (let j = 0; j <= cols; j++) { const a = -W / 2 + 1 + j * 3.4, f = -D / 2 + 4 + r * 7; F.fine().box(a, 0.06, f, 0.14, 0.02, 4.4, WHITE); if (j < cols && (r * 7 + j * 5) % 4) kart(F, a + 1.7, f, r % 2 ? Math.PI : 0, TONE[(r * 3 + j) % 9]); } built.push([x, z, Math.max(W, D) * 0.6]); }
    for (const [s, sg] of q.tents || []) { yield; const F = stand(s, sg, 8.2); if (gap(F.x, F.z) < 6.5 || clear(F.x, F.z, 4.8) < 7 || built.some((v) => Math.hypot(v[0] - F.x, v[1] - F.z) < v[2] + 4.6)) continue; const c = TONE[Math.round(s) % 9], S = F.fine(); for (const a of [-3, 3]) for (const f of [-3, 3]) F.box(a, 0, f, 0.2, 3.4, 0.2, '#d5dae3'); const v = [[-3.6, 3.3, 3.6], [3.6, 3.3, 3.6], [3.6, 3.3, -3.6], [-3.6, 3.3, -3.6]], top = [0, 5.8, 0]; for (let j = 0; j < 4; j++) { const a = v[j], b = v[(j + 1) % 4], m = [(a[0] + b[0]) / 2, 3.3, (a[2] + b[2]) / 2]; F.tri(a, m, top, C(c)); F.tri(m, b, top, C(WHITE)); F.two([a[0], 2.7, a[2]], [b[0], 2.7, b[2]], b, a, j % 2 ? c : WHITE); }
      F.box(0, 0, 1.6, 4.4, 1, 0.9, WHITE, { top: c }); for (let j = 0; j < 3; j++) S.lathe(-1.4 + j * 1.4, 1.6, [[0.2, 1], [0.2, 1.5], [0, 1.6]], 6, [YEL, ORANGE, CYAN][j]); if (!lite) { person(F, -1.2, 0.3, 0, Math.round(s)); person(F, 1.4, 3.2, 2.4, Math.round(s) + 3); } built.push([F.x, F.z, 4.8]); }
    for (const [x, z, ry, n = 1] of q.boxes || []) { yield; if (gap(x, z) < 5) continue; const F = frame(x, 0, z, ry), top = clear(x, z, 4) - 0.5; for (let j = 0; j < n && (j + 1) * 2.7 < top; j++) { const c = TONE[(Math.round(x + z) + j * 4 + 90) % 9], a = j % 2 ? 0.5 : 0; F.box(a, j * 2.7, 0, 7, 2.6, 2.8, c, { top: dim(c, 1.1) }); for (let e = -3; e <= 3; e++) F.fine().box(a + e, j * 2.7 + 0.2, 0, 0.16, 2.2, 2.92, dim(c, 0.82)); } built.push([x, z, 4.4]); }
    for (const [s, sg, len] of q.stands || []) { yield; const F = stand(s, sg, 11.5), n = Math.round(len / 6), W = n * 6; let ok = true; for (const a of [-W / 2, 0, W / 2]) for (const f of [-5, 5]) { const p = F.pt([a, 0, f]); if (gap(p[0], p[2]) < 2) ok = false; } if (!ok) continue; for (let r = 0; r < 5; r++) { F.box(0, 0, 3.4 - r * 1.8, W, 1.2 + r * 0.9, 1.8, r % 2 ? '#c3cad6' : '#b2bac8', { top: r % 2 ? BLUE : '#4b8fd8' }); }
      for (let r = 0; r < 5; r++) for (let j = 0; j < n * 3; j++) if (rnd() < (lite ? 0.18 : 0.5)) person(F.sub(-W / 2 + 1 + j * 2, 1.2 + r * 0.9, 3.4 - r * 1.8), 0, 0, 0, Math.floor(rnd() * 60)); for (let j = 0; j <= n; j++) { F.box(-W / 2 + j * 6, 0, -6, 0.4, 10.2, 0.4, '#5c6679'); } F.face([-W / 2 - 1, 9.4, 5], [W / 2 + 1, 9.4, 5], [W / 2 + 1, 10.6, -7], [-W / 2 - 1, 10.6, -7], '#e2453c', '#ff6a5c'); F.face([W / 2 + 1, 9.35, 5], [-W / 2 - 1, 9.35, 5], [-W / 2 - 1, 10.55, -7], [W / 2 + 1, 10.55, -7], '#7d3530'); for (let j = 0; j < n; j++) F.box(-W / 2 + 3 + j * 6, 9.1, 5, 5.6, 1, 0.16, j % 2 ? WHITE : YEL, { under: true }); for (let j = -1; j <= 1; j++) { const p = F.pt([j * W / 3, 0, -1]); built.push([p[0], p[2], Math.max(8, W / 6 + 3)]); } }
    if (q.yard) { yield; const [x0, x1, z0, z1] = q.yard; for (let x = x0 + 20; x < x1; x += 7) for (const z of [z0 - 1.6, z1 + 1.6]) if (gap(x, z) > 1) cone(frame(x, 0, z, 0), 0, 0, 1.5); for (let z = z0 + 22; z < z1 - 18; z += 7) cone(frame(x1 + 1.6, 0, z, 0), 0, 0, 1.5); }

    // ----- 글자가 든 판들을 한 덩어리씩으로 -----
    const tex = (w, h, draw) => { const t = canvasTex(w, h, draw); t.anisotropy = 4; return t; };
    yield; const fl = new THREE.MeshBasicMaterial({ map: tex(1024, 512, floorArt(LIST)), transparent: true, depthWrite: false }); for (const m of yield* addCut('road', fl, { position: [flat.p, 3], uv: [flat.u, 2] }, 200)) m.renderOrder = 2;
    yield; yield* addCut('props', new THREE.MeshBasicMaterial({ map: tex(1024, 768, gateArt(LIST)) }), { position: [gates.p, 3], uv: [gates.u, 2] }, 200);
    yield; yield* addCut('props', new THREE.MeshBasicMaterial({ map: tex(1024, 1280, boardArt(LIST)) }), { position: [boards.p, 3], uv: [boards.u, 2] }, 200);
    yield; if (ads.n) yield* addCut('props', new THREE.MeshBasicMaterial({ map: tex(1024, 512, adsArt) }), { position: [ads.p, 3], uv: [ads.u, 2] }, 600);
  });
})();
