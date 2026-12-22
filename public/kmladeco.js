// 민사고 다이브 코스의 바탕: 캠퍼스 땅(높이표 · 땅 그림), 건물 껍데기(길이 지나는 자리는 저절로 뚫림), 바닥 · 벽지 그림. 지도 숫자는 kmlamap.js
//  건물 안팎의 자세한 꾸밈은 TD.kmla.rooms에 더하는 다른 파일(kmlayard · kmlavillage · kmlaforest · kmladorm · kmlachung · kmladasan.js)이 그림. 모두 그림일 뿐이라 차와 부딪히지 않음 (부딪히는 것은 track.js의 벽뿐)
(function () {
  const TD = window.TownDeco; if (!TD || !TD.kmla) return;
  const M = TD.kmla, { FLOORS, parts, art } = TD, { seeded, blocks, specks, poly, bandV } = art, TAU = Math.PI * 2, K = M.K;
  M.rooms = []; M.papers = {}; M.claimed = {}; M.sets = { dive: [M.rooms, M.claimed] }; // sets: 코스마다의 꾸밈 묶음 (테마 town.kmla.set, 기본 'dive' = 민사고 다이브). 같은 캠퍼스의 다른 코스는 M.sets.이름 = [[], {}] 를 더해 자기 것만 지음. rooms: function*(kit), papers: 벽지 { 이름: { w, l(m), px, draw(c, n) } }, claimed: 껍데기를 따로 짓는 건물 이름

  // ---------- 땅 ----------
  const g = M.grid, inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [d, e] = P[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
  const box = (P) => [Math.min(...P.map((q) => q[0])), Math.max(...P.map((q) => q[0])), Math.min(...P.map((q) => q[1])), Math.max(...P.map((q) => q[1]))], within = (b, x, y, m = 0) => x > b[0] - m && x < b[1] + m && y > b[2] - m && y < b[3] + m;
  let hs = null; const cell = (i, j) => { if (!hs) { hs = new Float32Array(g.nx * g.ny); for (let k = 0; k < hs.length; k++) hs[k] = parseInt(g.h.slice(k * 2, k * 2 + 2), 36) / g.k + g.lo; } return hs[j * g.nx + i]; };
  M.gy = (E, N) => { const u = Math.max(0, Math.min(g.nx - 1.001, (E - g.x0) / g.st)), v = Math.max(0, Math.min(g.ny - 1.001, (N - g.y0) / g.st)), i = u | 0, j = v | 0, a = u - i, b = v - j; return (cell(i, j) * (1 - a) + cell(i + 1, j) * a) * (1 - b) + (cell(i, j + 1) * (1 - a) + cell(i + 1, j + 1) * a) * b; }; // 지도 자리의 땅 높이(게임 m)
  M.toG = (E, N) => [-E * K, N * K]; M.toC = (x, z) => [-x / K, z / K];
  M.inPoly = inPoly; M.rect = (b, E, N, m = 0) => { const dx = E - b[1], dy = N - b[2], c = Math.cos(b[5]), s = Math.sin(b[5]); return Math.abs(dx * c + dy * s) < b[3] + m && Math.abs(-dx * s + dy * c) < b[4] + m; }; // 지도 자리가 건물 네모 안인지
  const forest = M.FOREST.map(([k, P]) => [k, P, box(P)]), clearing = M.CLEAR.map((P) => [P, box(P)]), farm = M.FARM.map(([k, P]) => [k, P, box(P)]);
  M.wood = (E, N) => { if (clearing.some(([P, b]) => within(b, E, N) && inPoly(P, E, N))) return 0; let d = 0; for (const [k, P, b] of forest) if (k > d && within(b, E, N) && inPoly(P, E, N)) d = k; return d; }; // 숲의 빽빽함 0~0.6
  const REG = [-345, 365, -262, 238]; // 땅 그림이 덮는 곳 (지도 m: 서, 동, 남, 북)
  const lin = (h) => { const v = parseInt(h.slice(1), 16), f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return [f(v >> 16), f((v >> 8) & 255), f(v & 255)]; };
  const FAR = { grass: lin('#8fb563'), wood: lin('#5c8a48'), paddy: lin('#b7bf62'), soil: lin('#b08a62'), green: lin('#86ab52'), rock: lin('#a08d6c') };
  TD.grids = TD.grids || {};
  TD.grids.kmla = {
    box: [-REG[1] * K, -REG[0] * K, REG[2] * K, REG[3] * K],
    h: (x, z) => M.gy(-x / K, z / K),
    cap: (x, z) => { const E = -x / K, N = z / K; let c = 1e9; for (const b of M.B) if (b[7] > 3 && M.rect(b, E, N, 0.5)) c = Math.min(c, b[6] - 0.5); return c; },
    tint(x, z, ay, r) { const E = -x / K, N = z / K, w = M.wood(E, N), f = farm.find(([, P, b]) => within(b, E, N) && inPoly(P, E, N)), c = ay < 0.62 ? FAR.rock : f ? FAR[f[0]] : w > 0.25 ? FAR.wood : FAR.grass, s = ay < 0.55 ? 0.72 : ay < 0.75 ? 0.88 : 1; void r; return [c[0], c[1], c[2], s, s * (ay < 0.55 ? 0.94 : 1), s * (ay < 0.55 ? 0.86 : 1)]; },
    tex(canvasTex, lite) { // 위에서 본 캠퍼스 그림: 풀밭 · 숲 바닥 · 밭 · 학교 길 · 주차장 · 육상 트랙 · 축구장 (가로 = 서쪽 → 동쪽, 위 = 북쪽)
      const W = lite ? 1024 : 2048, s = W / (REG[1] - REG[0]), H = Math.round((REG[3] - REG[2]) * s), X = (E) => (E - REG[0]) * s, Y = (N) => (REG[3] - N) * s;
      return canvasTex(W, H, (c) => {
        const r = seeded(4711), path = (P, close = true) => { c.beginPath(); P.forEach((p, i) => (i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1])))); if (close) c.closePath(); }, area = (P, col) => { path(P); c.fillStyle = col; c.fill(); };
        const spray = (P, n, cols, r0, r1) => { const b = box(P); c.save(); path(P); c.clip(); for (let i = 0; i < n; i++) { c.fillStyle = cols[(r() * cols.length) | 0]; const q = (r0 + r() * (r1 - r0)) * s; c.beginPath(); c.ellipse(X(b[0] + r() * (b[1] - b[0])), Y(b[2] + r() * (b[3] - b[2])), q, q * (0.6 + r() * 0.4), r() * 3, 0, TAU); c.fill(); } c.restore(); };
        const all = [[REG[0], REG[2]], [REG[1], REG[2]], [REG[1], REG[3]], [REG[0], REG[3]]];
        c.fillStyle = '#8fb563'; c.fillRect(0, 0, W, H); spray(all, 2600, ['rgba(120,160,80,.35)', 'rgba(170,196,110,.3)', 'rgba(96,140,66,.28)'], 1.5, 7);
        for (const [k, P] of M.FOREST) if (k > 0.25) { area(P, 'rgba(98,130,66,.8)'); spray(P, 900, ['rgba(70,102,50,.35)', 'rgba(150,120,70,.28)', 'rgba(120,150,76,.3)'], 1, 4.5); }
        for (const [k, P] of M.FARM) { const q = { paddy: '#c2c66a', soil: '#b48d63', green: '#8db457' }[k]; area(P, q); const b = box(P); c.save(); path(P); c.clip(); c.strokeStyle = 'rgba(70,60,30,.2)'; c.lineWidth = 0.5 * s; for (let e = b[0] - 80; e < b[1] + 80; e += 2.6) { c.beginPath(); c.moveTo(X(e), Y(b[2])); c.lineTo(X(e + 40), Y(b[3])); c.stroke(); } c.restore(); }
        area(M.RANGE, '#9ccf6e');
        for (const [w, t, P] of M.ROADS) { const col = { y: '#8d8f94', z: '#9b9c9f', a: '#b3ada0', b: '#c9bfa9', c: '#c8a57a' }[t] || '#b9ae98'; c.lineCap = c.lineJoin = 'round'; path(P, false); c.strokeStyle = 'rgba(70,80,50,.35)'; c.lineWidth = (w + 1.4) * s; c.stroke(); path(P, false); c.strokeStyle = col; c.lineWidth = w * s; c.stroke(); }
        for (const [col, P] of M.LOTS) { area(P, col); spray(P, 160, ['rgba(255,255,255,.08)', 'rgba(0,0,0,.06)'], 1, 4); }
        // 육상 트랙 + 축구장 (가운데 (-42, 75), 14.7도 기울어짐)
        c.save(); c.translate(X(-42), Y(75)); c.rotate(14.7 * Math.PI / 180); const oval = (a, b, col) => { const R = b * s, L = (a - b) * s; c.beginPath(); c.moveTo(-L, -R); c.lineTo(L, -R); c.arc(L, 0, R, -Math.PI / 2, Math.PI / 2); c.lineTo(-L, R); c.arc(-L, 0, R, Math.PI / 2, Math.PI * 1.5); c.closePath(); if (col) { c.fillStyle = col; c.fill(); } else c.stroke(); };
        oval(56, 38, '#a9bd74'); oval(52, 34, '#c4573f'); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 0.22 * s; for (let k = 1; k < 6; k++) oval(52 - k * 1.25, 34 - k * 1.25, null); oval(44.6, 26.6, '#6fae48');
        c.save(); c.beginPath(); c.rect(-37 * s, -23 * s, 74 * s, 46 * s); c.clip(); for (let k = 0; k < 10; k++) { c.fillStyle = k % 2 ? '#79bb50' : '#6aa944'; c.fillRect((-37 + k * 7.4) * s, -23 * s, 7.5 * s, 46 * s); } c.restore();
        c.strokeStyle = '#f4f8ee'; c.lineWidth = 0.4 * s; c.strokeRect(-36 * s, -22 * s, 72 * s, 44 * s); c.beginPath(); c.moveTo(0, -22 * s); c.lineTo(0, 22 * s); c.stroke(); c.beginPath(); c.arc(0, 0, 6.5 * s, 0, TAU); c.stroke(); for (const e of [-1, 1]) { c.strokeRect((e > 0 ? 25 : -36) * s, -11 * s, 11 * s, 22 * s); c.strokeRect((e > 0 ? 32 : -36) * s, -5 * s, 4 * s, 10 * s); } c.restore();
      });
    },
  };

  // ---------- 바닥 그림 (한 장이 w m × l m, 위쪽이 달리는 앞쪽) ----------
  const flat = (c, n, col) => { c.fillStyle = col; c.fillRect(0, 0, n, n); };
  const planks = (c, n, rnd, cols, tones, gap = 'rgba(60,34,16,.5)') => { const w = n / cols; for (let k = 0; k < cols; k++) { let y = -rnd() * n * 0.4; while (y < n) { const h = n * (0.28 + rnd() * 0.3); c.fillStyle = tones[(rnd() * tones.length) | 0]; c.fillRect(k * w, y, w, h); c.fillStyle = gap; c.fillRect(k * w, y, w, 2); y += h; } c.fillStyle = gap; c.fillRect(k * w, 0, 2, n); } };
  Object.assign(FLOORS, {
    kasphalt: { w: 24, l: 24, draw(c, n) { const r = seeded(31), m = n / 24; flat(c, n, '#6d7179'); specks(c, n, r, 2600, 3, 0.1, 0.1); for (let k = 0; k < 4; k++) { c.fillStyle = '#f2c14a'; c.fillRect(n / 2 - 0.12 * m, k * n / 4, 0.24 * m, n / 8); } for (const x of [-7.6, 7.6]) { c.fillStyle = 'rgba(255,255,255,.72)'; c.fillRect(n / 2 + (x - 0.1) * m, 0, 0.2 * m, n); } } },
    ktrack: { w: 24, l: 24, draw(c, n) { const r = seeded(32), m = n / 24; flat(c, n, '#c4573f'); specks(c, n, r, 3000, 3, 0.1, 0.1); for (let k = -4; k <= 4; k++) { c.fillStyle = '#f4efe6'; c.fillRect(n / 2 + (k * 2.44 - 0.07) * m, 0, 0.14 * m, n); } } },
    kwood: { w: 20, l: 20, draw(c, n) { const r = seeded(33); planks(c, n, r, 16, ['#b07a4a', '#a56f42', '#bb8654', '#9c683c']); specks(c, n, r, 500, 3, 0.06, 0.08); } },
    kcourt: { w: 24, l: 24, draw(c, n) { const r = seeded(34); planks(c, n, r, 28, ['#d9a866', '#d2a05e', '#e0b172', '#cc9a58'], 'rgba(120,76,34,.35)'); } },
    kpath: { w: 24, l: 24, draw(c, n) { const r = seeded(35), m = n / 24; flat(c, n, '#b8935f'); for (let k = 0; k < 40; k++) { c.fillStyle = k % 2 ? 'rgba(150,112,66,.35)' : 'rgba(214,180,126,.35)'; c.beginPath(); c.ellipse(r() * n, r() * n, 20 + r() * 50, 6 + r() * 12, 0, 0, TAU); c.fill(); } for (const x of [-4.4, -2.4, 2.4, 4.4]) { c.fillStyle = 'rgba(110,80,46,.32)'; c.fillRect(n / 2 + (x - 0.5) * m, 0, m, n); } specks(c, n, r, 1600, 4, 0.12, 0.14); } },
    kyard: { w: 24, l: 24, world: true, draw(c, n) { const r = seeded(36); blocks(c, n, r, 6, 8, ['#cfc8b8', '#c4bcaa', '#d8d2c4', '#bdb5a2'], '#8f8a7c', 4); specks(c, n, r, 900, 3, 0.07, 0.1); } },
    kclass: { w: 24, l: 24, draw(c, n) { const r = seeded(37); blocks(c, n, r, 12, 12, ['#e4e0d4', '#dcd7c9', '#e9e6dc'], '#c2bcac', 2, 0); specks(c, n, r, 700, 3, 0.05, 0.08); } },
    kdorm: { w: 24, l: 24, draw(c, n) { const r = seeded(38), m = n / 24; blocks(c, n, r, 10, 10, ['#d9cdb4', '#d2c5aa', '#dfd4bd'], '#b7a98a', 2, 0); bandV(c, n, n / 2 - 8.2 * m, 0.6 * m, '#8a6a48'); bandV(c, n, n / 2 + 8.2 * m, 0.6 * m, '#8a6a48'); } },
    klift: { w: 24, l: 12, draw(c, n) { flat(c, n, '#7d828c'); for (let k = 0; k < 12; k++) { c.fillStyle = k % 2 ? '#868b95' : '#747983'; c.fillRect(0, k * n / 12, n, n / 12); c.fillStyle = 'rgba(30,32,40,.35)'; c.fillRect(0, k * n / 12, n, 3); } c.strokeStyle = '#ffd23a'; c.lineWidth = n / 26; c.lineJoin = 'miter'; for (const x of [0.25, 0.5, 0.75]) { c.beginPath(); c.moveTo(n * (x - 0.07), n * 0.68); c.lineTo(n * x, n * 0.32); c.lineTo(n * (x + 0.07), n * 0.68); c.stroke(); } } },
    ksky: { w: 24, l: 24, draw(c, n) { const m = n / 24; flat(c, n, '#cfe3ee'); for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { c.fillStyle = (a + b) % 2 ? '#c2dbe9' : '#d8eaf3'; c.fillRect(a * n / 8 + 2, b * n / 8 + 2, n / 8 - 4, n / 8 - 4); } bandV(c, n, n / 2, 0.5 * m, '#f2c230'); } },
    klobby: { w: 24, l: 24, draw(c, n) { const r = seeded(39), m = n / 24; blocks(c, n, r, 10, 10, ['#efe9db', '#e7e0cf', '#f4f0e6'], '#cfc6b2', 2, 0); specks(c, n, r, 1200, 3, 0.07, 0.05); for (const x of [-6.8, 6.8]) bandV(c, n, n / 2 + x * m, 0.4 * m, '#8a2f2a'); } },
    kstage: { w: 20, l: 20, draw(c, n) { const m = n / 20; flat(c, n, '#8f2836'); for (let k = 0; k < 10; k++) { c.fillStyle = k % 2 ? 'rgba(60,10,20,.14)' : 'rgba(255,180,170,.08)'; c.fillRect(0, k * n / 10, n, n / 10); } for (const x of [-7, 7]) bandV(c, n, n / 2 + x * m, 0.5 * m, '#f2c14a'); } },
  });

  // ---------- 벽지 (한 장이 w m × l m, 아래쪽이 바닥 쪽) ----------
  const glass = (c, x, y, w, h, a = '#6f9fc0', b = '#a9cfe2') => { const q = c.createLinearGradient(x, y, x + w * 0.6, y + h); q.addColorStop(0, b); q.addColorStop(0.5, a); q.addColorStop(1, b); c.fillStyle = q; c.fillRect(x, y, w, h); };
  M.glass = glass;
  const win = (wall, frameC, rows) => (c, n) => { flat(c, n, wall); specks(c, n, seeded(51), 260, 3, 0.04, 0.05); for (const [x, y, w, h] of rows) { c.fillStyle = frameC; c.fillRect((x - 0.02) * n, (y - 0.02) * n, (w + 0.04) * n, (h + 0.04) * n); glass(c, x * n, y * n, w * n, h * n); c.fillStyle = frameC; c.fillRect((x + w / 2 - 0.008) * n, y * n, 0.016 * n, h * n); } };
  Object.assign(M.papers, {
    giwa: { w: 4, l: 4, px: 256, draw(c, n) { flat(c, n, '#434b54'); for (let k = 0; k < 8; k++) { const x = k * n / 8, q = c.createLinearGradient(x, 0, x + n / 8, 0); q.addColorStop(0, '#2f363d'); q.addColorStop(0.35, '#6a737d'); q.addColorStop(0.7, '#4a525b'); q.addColorStop(1, '#2a3036'); c.fillStyle = q; c.fillRect(x, 0, n / 8, n); } c.fillStyle = 'rgba(20,24,28,.4)'; for (let k = 0; k < 6; k++) c.fillRect(0, k * n / 6, n, 3); } },
    office: { w: 7, l: 6.8, px: 256, draw: win('#e9e3d3', '#f8f6ef', [[0.14, 0.3, 0.72, 0.42]]) },
    dorm: { w: 6.4, l: 6.12, px: 256, draw: win('#eeede8', '#fbfbf8', [[0.16, 0.24, 0.68, 0.46]]) },
    brick: { w: 6, l: 6, px: 256, draw(c, n) { blocks(c, n, seeded(52), 10, 20, ['#b4644c', '#a95b44', '#bd6e55', '#9f523c'], '#d8c4b4', 2); } },
    plaster: { w: 8, l: 8, px: 128, draw(c, n) { flat(c, n, '#f1ede3'); specks(c, n, seeded(53), 200, 3, 0.04, 0.05); c.fillStyle = 'rgba(120,96,70,.5)'; c.fillRect(0, n * 0.9, n, n * 0.1); } },
    hanok: { w: 5, l: 8.8, px: 256, draw(c, n) { flat(c, n, '#f3efe4'); c.fillStyle = '#6b4630'; c.fillRect(0, 0, n * 0.1, n); c.fillRect(0, 0, n, n * 0.08); c.fillRect(0, n * 0.82, n, n * 0.06); c.fillStyle = '#8f8a7c'; c.fillRect(0, n * 0.88, n, n * 0.12); c.fillStyle = '#7a5236'; c.fillRect(n * 0.26, n * 0.24, n * 0.6, n * 0.56); c.fillStyle = '#fbf6e6'; for (let a = 0; a < 5; a++) for (let b = 0; b < 6; b++) c.fillRect(n * (0.28 + a * 0.115), n * (0.26 + b * 0.088), n * 0.1, n * 0.075); } },
    panel: { w: 4, l: 4, px: 128, draw(c, n) { flat(c, n, '#dfe2e0'); c.fillStyle = 'rgba(0,0,0,.12)'; for (let k = 0; k < 8; k++) c.fillRect(k * n / 8, 0, 2, n); } },
    ceil: { w: 4.8, l: 4.8, px: 128, draw(c, n) { flat(c, n, '#f2f1ec'); c.strokeStyle = 'rgba(0,0,0,.14)'; c.lineWidth = 2; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) c.strokeRect(a * n / 4, b * n / 4, n / 4, n / 4); c.fillStyle = '#fffbe8'; c.fillRect(n * 0.27, n * 0.02, n * 0.21, n * 0.46); } },
  });

  // ---------- 도구 상자: 길이 지나는 빈자리를 알고 짓는 벽 · 바닥 · 지붕 ----------
  M.kit = function* (base) {
    const { T, frame, canvasTex, THREE, C, dim } = base, G = 28, roads = [T, ...T.links], CLR = 7.6;
    const lanes = [], hash = new Map(), key = (a, b) => a * 4096 + b, CELL = 12;
    for (const [k, R] of roads.entries()) { yield;
      const n = R.N, hi = new Float32Array(n), lo = new Float32Array(n); for (let i = 0; i < n; i++) { hi[i] = R.ys[i] + CLR; lo[i] = R.ys[i] - 0.95; }
      for (const [s0, s1, h, v, , land] of R.jumps || []) { const i1 = Math.round(s1 / R.ds), Y0 = R.ys[Math.min(n - 1, i1 - 1)] + h, L = land || 26, t = L / Math.max(20, v || 32), Y1 = R.ys[Math.min(n - 1, i1 + Math.round(L / R.ds))], vy = (Y1 - Y0 + G / 2 * t * t) / t;
        for (let i = Math.max(0, Math.round(s0 / R.ds)); i < Math.min(n, i1 + Math.round((L + 12) / R.ds)); i++) { const u = Math.max(0, Math.min(1, (i * R.ds - s1) / L)) * t, y = i < i1 ? Y0 : Y0 + vy * u - G / 2 * u * u; hi[i] = Math.max(hi[i], y + CLR + 0.6); if (R.gap && R.gap[i]) lo[i] = Math.min(R.ys[i], y) - 1.5; } }
      for (let i = 0; i < n; i++) { const w = Math.max(R.hl[i], R.hr[i]) + 4, id = lanes.push([R, i, lo[i], hi[i], k - 1]) - 1; for (let a = Math.floor((R.xs[i] - w) / CELL); a <= Math.floor((R.xs[i] + w) / CELL); a++) for (let b = Math.floor((R.zs[i] - w) / CELL); b <= Math.floor((R.zs[i] + w) / CELL); b++) { const q = key(a + 2048, b + 2048); let v = hash.get(q); if (!v) hash.set(q, v = []); v.push(id); } } }
    // (x, z) 자리에서 길이 지나가 비워야 하는 높이 구간들 [[아래, 위], ...]. m: 길 가장자리에서 더 비울 너비
    const holes = (x, z, m = 0.8) => { const v = hash.get(key(Math.floor(x / CELL) + 2048, Math.floor(z / CELL) + 2048)); if (!v) return []; const out = [];
      for (const id of v) { const [R, i, lo, hi] = lanes[id], dx = x - R.xs[i], dz = z - R.zs[i]; if (Math.abs(dx * R.tx[i] + dz * R.tz[i]) > 1.1) continue; const d = dx * R.nx[i] + dz * R.nz[i]; if (d > R.hl[i] + m || d < -R.hr[i] - m) continue; const p = out.find((q) => lo <= q[1] + 1 && hi >= q[0] - 1); if (p) { p[0] = Math.min(p[0], lo); p[1] = Math.max(p[1], hi); } else out.push([lo, hi]); }
      return out; };
    const isOpen = (x, y, z, m) => holes(x, z, m).some(([a, b]) => y > a && y < b);
    const solid = (iv, h0, h1) => { let v = [[h0, h1]]; for (const [a, b] of iv) v = v.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([e, f]) => f - e > 0.35))); return v; };

    // 벽지 통: 한 벽지에 한 덩어리
    const bins = {}, bin = (name) => bins[name] || (bins[name] = { p: [], u: [], c: [], i: [], d: M.papers[name] });
    const SUN = [0.431, 0.862, 0.287], sh = (n, inside) => (inside ? [0.93 + 0.07 * Math.abs(n[0]), 0.93 + 0.07 * Math.abs(n[0]), 0.92 + 0.07 * Math.abs(n[0])] : (() => { const u = 0.5 + 0.5 * n[1], l = Math.max(0, n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]); return [0.66 + 0.06 * u + 0.5 * l, 0.62 + 0.1 * u + 0.48 * l, 0.64 + 0.14 * u + 0.38 * l]; })());
    // 벽지를 바른 네모 한 장: F 틀 안의 네 점(왼아래 · 오른아래 · 오른위 · 왼위)과 그 점들의 벽지 자리 [가로 m, 세로 m]. o.in: 실내(햇빛 없음), o.tint: 색
    const paper = (F, name, P, U, o = {}) => { const b = bin(name), q = P.map(F.pt), a = q[0], ux = q[1][0] - a[0], uy = q[1][1] - a[1], uz = q[1][2] - a[2], vx = q[3][0] - a[0], vy = q[3][1] - a[1], vz = q[3][2] - a[2]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((e) => e / l); const s = sh(n, o.in), t = o.tint ? C(o.tint) : [1, 1, 1];
      b.i.push(!!o.in, !!o.in); for (const i of [0, 1, 2, 0, 2, 3]) { b.p.push(...q[i]); b.u.push(U[i][0] / b.d.w, U[i][1] / b.d.l); b.c.push(s[0] * t[0], s[1] * t[1], s[2] * t[2]); } };
    // 색(#..)이거나 벽지 이름인 옷으로 네모 한 장
    const skin = (F, st, P, U, o) => { if (!st) return; if (typeof st === 'string' && st[0] !== '#') return paper(F, st, P, U, o); if (o && o.in) { const e = C(st); return F.glow().face(...P, dim(e, 0.86), e); } F.face(...P, st); };

    // 벽: F 틀에서 a0~a1, 높이 h0~h1, f 자리. 길이 지나는 자리는 저절로 뚫림
    //  o = { out: 앞(+f)쪽 옷, inn: 뒤쪽 옷, edge: 뚫린 자리 테두리 색, t: 두께, m: 길에서 더 비울 너비, step, outIn / innIn: 그쪽이 실내인지(innIn 기본 true), cut: [[a0, a1, h0, h1], ...] 더 뚫을 자리(문 · 큰 창) }
    const wall = (F, a0, a1, h0, h1, f, o = {}) => { const st = o.step || 1, n = Math.max(1, Math.round((a1 - a0) / st)), w = (a1 - a0) / n, t = (o.t === undefined ? 0.5 : o.t) / 2, m = o.m === undefined ? 0.7 : o.m, r4 = (v) => Math.round(v * 2) / 2, cols = [];
      const at = (a) => { const v = []; for (const e of t ? [-t, t] : [0]) { const p = F.pt([a, 0, f + e]); for (const [lo, hi] of holes(p[0], p[2], m)) v.push([r4(lo - F.y - 0.2), r4(hi - F.y + 0.2)]); } return v; }; let last = at(a0);
      for (let i = 0; i < n; i++) { const nx = at(a0 + w * (i + 1)), x0 = a0 + w * i, cut = (o.cut || []).filter((c) => x0 + w / 2 > c[0] && x0 + w / 2 < c[1]).map((c) => [c[2], c[3]]); cols.push(solid([...last, ...nx, ...cut], h0, h1)); last = nx; }
      const eq = (a, b) => a.length === b.length && a.every((q, i) => Math.abs(q[0] - b[i][0]) < 0.01 && Math.abs(q[1] - b[i][1]) < 0.01), ed = o.edge || '#d8d0bc', oi = { in: !!o.outIn }, ii = { in: o.innIn !== false };
      for (let i = 0; i < n;) { let j = i + 1; while (j < n && eq(cols[i], cols[j])) j++; const x0 = a0 + w * i, x1 = a0 + w * j;
        for (const [y0, y1] of cols[i]) {
          skin(F, o.out, [[x0, y0, f + t], [x1, y0, f + t], [x1, y1, f + t], [x0, y1, f + t]], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], oi);
          skin(F, o.inn, [[x1, y0, f - t], [x0, y0, f - t], [x0, y1, f - t], [x1, y1, f - t]], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]], ii);
          if (t && y0 > h0 + 0.01) F.face([x0, y0, f - t], [x1, y0, f - t], [x1, y0, f + t], [x0, y0, f + t], ed); if (t && (y1 < h1 - 0.01 || o.cap)) F.face([x0, y1, f + t], [x1, y1, f + t], [x1, y1, f - t], [x0, y1, f - t], ed); }
        if (t && j < n) { for (const [y0, y1] of cols[i]) for (const [p, q] of solid(cols[j], y0, y1)) F.face([x1, p, f + t], [x1, p, f - t], [x1, q, f - t], [x1, q, f + t], ed); for (const [y0, y1] of cols[j]) for (const [p, q] of solid(cols[i], y0, y1)) F.face([x1, p, f - t], [x1, p, f + t], [x1, q, f + t], [x1, q, f - t], ed); }
        i = j; } };
    // 옆으로 선 벽(f 방향으로 뻗음): a 자리, f0~f1. out은 +a쪽 옷
    const side = (F, f0, f1, h0, h1, a, o = {}) => wall(F.sub(a, 0, 0, Math.PI / 2), -f1, -f0, h0, h1, 0, { ...o, cut: (o.cut || []).map(([p, q, y0, y1]) => [-q, -p, y0, y1]) });
    // 바닥판 · 천장: a0~a1 × f0~f1, 높이 h. o = { top: 윗면 옷, under: 밑면 옷, step, m, t: 두께, topIn / underIn: 실내인지(기본 true), hole: (a, f) => true면 비움 }
    const slab = (F, a0, a1, f0, f1, h, o = {}) => { const st = o.step || 2, nx = Math.max(1, Math.round((a1 - a0) / st)), nz = Math.max(1, Math.round((f1 - f0) / st)), wx = (a1 - a0) / nx, wz = (f1 - f0) / nz, open = [], t = o.t === undefined ? 0.4 : o.t, m = o.m === undefined ? 0.4 : o.m;
      for (let j = 0; j < nz; j++) { const row = []; for (let i = 0; i < nx; i++) { let e = false; for (const [u, v] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) { const a = a0 + (i + u) * wx, f = f0 + (j + v) * wz, p = F.pt([a, h, f]); if (isOpen(p[0], p[1], p[2], m) || isOpen(p[0], p[1] - t, p[2], m) || (o.hole && u === 0.5 && o.hole(a, f))) { e = true; break; } } row.push(e); } open.push(row); }
      const used = open.map((r) => r.map(() => false)); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (open[j][i] || used[j][i]) continue; let e = i; while (e + 1 < nx && !open[j][e + 1] && !used[j][e + 1]) e++; let k = j; const ok = (r) => { for (let q = i; q <= e; q++) if (open[r][q] || used[r][q]) return false; return true; }; while (k + 1 < nz && ok(k + 1)) k++; for (let r = j; r <= k; r++) for (let q = i; q <= e; q++) used[r][q] = true;
        const x0 = a0 + i * wx, x1 = a0 + (e + 1) * wx, z0 = f0 + j * wz, z1 = f0 + (k + 1) * wz;
        skin(F, o.top, [[x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0]], [[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]], { in: o.topIn !== false }); skin(F, o.under, [[x0, h - t, z0], [x1, h - t, z0], [x1, h - t, z1], [x0, h - t, z1]], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], { in: o.underIn !== false }); } };
    // 지붕: 너비 w(a) × 깊이 d(f), 처마 높이 h, 솟는 높이 up. kind: 'giwa'(처마가 들린 우진각) · 'gable'(맞배) · 'box'(평지붕 + 난간). 길이 지나는 칸은 비움
    const roof = (F, w, d, h, up, o = {}) => { const over = o.over === undefined ? 2.2 : o.over, W = w / 2 + over, D = d / 2 + over, st = o.skin || 'giwa', kind = o.kind || 'giwa';
      if (kind === 'box') { slab(F, -w / 2, w / 2, -d / 2, d / 2, h, { top: o.top || '#cfcdc6', under: o.under || null, topIn: false, step: o.step || 4 }); for (const e of [-1, 1]) { wall(F.sub(0, 0, 0, e < 0 ? Math.PI : 0), -w / 2, w / 2, h, h + 1.3, d / 2 - 0.3, { out: o.rim || '#e6e4dc', inn: o.rim || '#e6e4dc', innIn: false, cap: true, step: 2 }); wall(F.sub(0, 0, 0, e * Math.PI / 2), -d / 2, d / 2, h, h + 1.3, w / 2 - 0.3, { out: o.rim || '#e6e4dc', inn: o.rim || '#e6e4dc', innIn: false, cap: true, step: 2 }); } return; }
      const long = w >= d, A = long ? W : D, B = long ? D : W, hip = kind === 'giwa' ? Math.min(A * 0.45, B * 0.62) : 0, Q = long ? F : F.sub(0, 0, 0, Math.PI / 2), rows = kind === 'giwa' ? 4 : 2, curl = kind === 'giwa' ? (o.curl === undefined ? 0.9 : o.curl) : 0; // Q: 긴 쪽이 a
      const hAt = (u) => h - 0.25 + (kind === 'giwa' ? up * (0.72 * u + 0.28 * u * u) : up * u), P = (a, u, sg) => { const lim = A - hip * u, x = a * lim, z = sg * B * (1 - u); return [x, hAt(u) + curl * Math.pow(Math.abs(a), 6) * (1 - u) * (1 - u), z]; }, n = Math.max(4, Math.round(2 * A / (o.step || 5)));
      const ok = (p) => p.every((q) => { const v = Q.pt(q); return !isOpen(v[0], v[1], v[2], 0.4) && !isOpen(v[0], v[1] - 0.7, v[2], 0.4); }), un = o.under || '#5a3d2a';
      for (const sg of [1, -1]) for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const u0 = r / rows, u1 = (r + 1) / rows, a0 = (-1 + 2 * i / n) * sg, a1 = (-1 + 2 * (i + 1) / n) * sg, q = [P(a0, u0, sg), P(a1, u0, sg), P(a1, u1, sg), P(a0, u1, sg)]; if (!ok(q)) continue; const U = q.map((e, k) => [e[0] * sg, (k < 2 ? u0 : u1) * B * 1.2]); skin(Q, st, q, U, {}); if (r < 2) Q.face(q[1], q[0], q[3], q[2], un); }
      if (hip) for (const sg of [1, -1]) for (let r = 0; r < rows; r++) { const m = Math.max(2, Math.round(2 * B / 6)), u0 = r / rows, u1 = (r + 1) / rows, E = (b, u) => [sg * (A - hip * u), hAt(u) + curl * Math.pow(Math.abs(b), 6) * (1 - u) * (1 - u), -sg * b * B * (1 - u)]; for (let i = 0; i < m; i++) { const b0 = -1 + 2 * i / m, b1 = -1 + 2 * (i + 1) / m, q = [E(b0, u0), E(b1, u0), E(b1, u1), E(b0, u1)]; if (!ok(q)) continue; skin(Q, st, q, q.map((e, k) => [e[2] * -sg, (k < 2 ? u0 : u1) * hip * 1.4]), {}); if (r < 2) Q.face(q[1], q[0], q[3], q[2], un); } }
      else for (const sg of [1, -1]) { const x = sg * (A - over), e = [[x, h - 0.25, -sg * -(B - over)], [x, h - 0.25, -sg * (B - over)], [x, hAt(1) - 0.3, 0]]; if (ok(e)) Q.tri(e[0], e[1], e[2], C(o.gable || '#e9e3d3')); }
      const R = A - hip, bar = (x0, x1) => { const v = [[x0, hAt(1), 0], [x1, hAt(1), 0]]; if (ok(v)) Q.box((x0 + x1) / 2, hAt(1) - 0.35, 0, x1 - x0, 0.8, 0.9, o.ridge || '#30363c'); }; for (let i = 0; i < 6; i++) bar(-R + 2 * R * i / 6, -R + 2 * R * (i + 1) / 6); };
    // 상자가 길에 안 걸리는지: F 틀의 가운데 (a, f), 밑 h, 크기 w × H × d. m: 길 가장자리에서 떨어질 너비
    const fits = (F, a, h, f, w, H, d, m = 0.9) => { const nx = Math.max(1, Math.ceil(w / 2)), nz = Math.max(1, Math.ceil(d / 2)); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const p = F.pt([a - w / 2 + w * i / nx, h, f - d / 2 + d * j / nz]); for (const [lo, hi] of holes(p[0], p[2], m)) if (p[1] < hi && p[1] + H > lo) return false; } return true; };
    // 건물 틀: 큰 건물 이름(SITE)의 가운데 바닥에 정면이 +f. 자리는 게임 m (= 받은 모형의 실제 m × 2), a = 모형 x × 2, f = 모형 z × 2, h = 바닥에서의 높이 × 2
    const site = (id) => { const [E, N, y, fE, fN] = M.SITE[id], [x, z] = M.toG(E, N); return frame(x, y, z, Math.atan2(fE, -fN) + Math.PI); };
    const lot = (b) => { const [x, z] = M.toG(b[1], b[2]); return frame(x, b[6], z, b[5] + Math.PI); }; // 건물 네모(M.B의 한 줄)의 틀: 크기 b[3] · b[4] × 4, 높이 b[7] × 2
    // 상자 껍데기: 네 벽 + 지붕 (길이 지나는 자리는 뚫림). o = { out, inn, h: 벽 높이, up: 지붕 솟음, roof: roof의 o, base: 땅속으로 내릴 깊이 }
    const shell = (F, w, d, h, o = {}) => { const wo = { out: o.out || 'plaster', inn: o.inn || null, edge: o.edge, t: o.inn ? 0.6 : 0, step: o.step || 1, m: o.m }, b = -(o.base === undefined ? 2 : o.base); for (const e of [0, 1]) { wall(F.sub(0, 0, 0, e * Math.PI), -w / 2, w / 2, b, h, d / 2, wo); wall(F.sub(0, 0, 0, Math.PI / 2 + e * Math.PI), -d / 2, d / 2, b, h, w / 2, wo); } if (o.roof !== null) roof(F, w, d, h, o.up === undefined ? Math.min(w, d) * 0.28 : o.up, o.roof || {}); };
    // 이름판: 모두 그림 한 장에 모아서 한 번에 그림 (판마다 그림 한 장 + 그리는 명령 하나씩이면 폰이 무거움)
    const plates = [], plate = (F, a, h, f, text, bg, turn, w = 11) => { plates.push([F.pt([a, h, f]), F.ry + turn, w, text, bg]); };
    const plateArt = function* (addCut) { if (!plates.length) return; const keys = [...new Set(plates.map((q) => q[3] + '|' + q[4]))], W = lite ? 1024 : 2048, cw = W / 4, ch = cw / 4, rows = Math.ceil(keys.length / 4), H = Math.max(ch, 2 ** Math.ceil(Math.log2(rows * ch))), k = cw / 512;
      yield; const map = canvasTex(W, H, (c) => keys.forEach((key, n) => { const [text, bg] = key.split('|'), x = (n % 4) * cw, y = Math.floor(n / 4) * ch; c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = bg; c.fillRect(0, 0, 512, 128); c.strokeStyle = '#f2c14a'; c.lineWidth = 10; c.strokeRect(8, 8, 496, 112); c.fillStyle = '#fff6df'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 84px sans-serif'; c.font = '900 ' + Math.max(24, Math.min(84, Math.floor(84 * 440 / c.measureText(text).width))) + 'px sans-serif'; c.fillText(text, 256, 68); c.restore(); })); map.anisotropy = 4;
      const p = [], u = [], c = []; for (const [q, ry, w, text, bg] of plates) { const n = keys.indexOf(text + '|' + bg), x = Math.cos(ry) * w / 2, z = -Math.sin(ry) * w / 2, y = w / 8, u0 = ((n % 4) * cw + 3) / W, u1 = ((n % 4 + 1) * cw - 3) / W, v0 = 1 - (Math.floor(n / 4) * ch + ch - 3) / H, v1 = 1 - (Math.floor(n / 4) * ch + 3) / H;
        const P = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]; for (const i of [0, 1, 2, 0, 2, 3]) { const [a, b, s, t] = P[i]; p.push(q[0] + a * x, q[1] + b * y, q[2] + a * z); u.push(s, t); c.push(1, 1, 1); } }
      yield* addCut('props', new THREE.MeshBasicMaterial({ map }), { position: [p, 3], uv: [u, 2] }, 2400); };
    // 건물 안의 것(실내 벽지 · 실내 색 세모)은 건물마다 따로 담아서, 그 건물 가까이에서만 그림. 건물 안에 있을 때는 먼 나무 · 장식을 안 그림 (문으로 내다보이는 앞쪽만 남김)
    const INS = ['chungmu', 'dasan', 'gajeong', 'gym', 'english', 'deokgo'].map((id) => ({ id, lots: M.B.filter((b) => b[0] === id), list: [], on: true })), SEE = 65, OUT = 230;
    const zoneOf = (x, y, z) => { const E = -x / K, N = z / K; for (const q of INS) for (const b of q.lots) if (y > b[6] - 1 && y < b[6] + b[7] * 2 + 0.5 && M.rect(b, E, N, -0.3)) return q; return null; };
    const split = function* (addCut, mat, at, max, inside) { // 세모를 건물 안(건물마다)과 밖으로 갈라 담음
      const P = at.position[0], n = P.length / 9, by = new Map(), keys = Object.keys(at); for (let t = 0; t < n; t++) { if (!(t & 2047)) yield; const o = t * 9, q = !inside || inside[t] ? zoneOf((P[o] + P[o + 3] + P[o + 6]) / 3, (P[o + 1] + P[o + 4] + P[o + 7]) / 3, (P[o + 2] + P[o + 5] + P[o + 8]) / 3) : null; let v = by.get(q); if (!v) { v = {}; for (const k of keys) v[k] = [[], at[k][1]]; by.set(q, v); }
        for (const k of keys) { const w = at[k][1] * 3, a = at[k][0]; for (let i = 0; i < w; i++) v[k][0].push(a[t * w + i]); } }
      for (const [q, v] of by) { yield; const ms = yield* addCut('props', mat, v, max); for (const m of ms) m.userData.kind = (mat.map ? '벽지' : '색') + (q ? '안' : '밖'); if (q) q.list.push(...ms); } };
    const flush = function* (addCut) { for (const k in bins) { const b = bins[k], d = b.d, n = d.px || 512; if (!b.p.length) continue; yield; const px = lite && n > 128 ? n / 2 : n, map = canvasTex(px, px, (c) => { c.scale(px / n, px / n); if (d.glow) flat(c, n, '#000000'); d.draw(c, n); }); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 4; yield* split(addCut, new THREE.MeshBasicMaterial({ map, vertexColors: true }), { position: [b.p, 3], uv: [b.u, 2], color: [b.c, 3] }, 2400, b.i); }
      yield* plateArt(addCut);
      const g = base.bins.glow; yield* split(addCut, new THREE.MeshBasicMaterial({ vertexColors: true }), { position: [g.p, 3], color: [g.c, 3] }, 3000); for (const k of ['p', 'n', 'c']) g[k] = [];
      let far = null; base.views.push((cam) => { const { x, y, z } = cam.position, E = -x / K, N = z / K; let inn = false; for (const q of INS) { let on = false; for (const b of q.lots) if (M.rect(b, E, N, SEE)) { on = true; if (y > b[6] - 1 && y < b[6] + b[7] * 2 && M.rect(b, E, N, -1)) inn = true; } if (on !== q.on) { q.on = on; for (const m of q.list) m.visible = on; } }
        if (!far) { const mine = new Set([...INS.flatMap((q) => q.list), ...base.near, ...base.swaps.flat()]); far = base.world.children.filter((m) => (m.name === 'trees' || m.name === 'props') && (m.boundingSphere || (m.geometry && m.geometry.boundingSphere)) && !mine.has(m)); far.was = false; }
        const gone = (m) => { const s = m.isInstancedMesh || !m.geometry ? m.boundingSphere : m.geometry.boundingSphere; return Math.hypot(s.center.x + m.position.x - x, s.center.z + m.position.z - z) > s.radius + OUT; };
        if (inn) { for (const m of far) if (gone(m)) m.visible = false; else if (far.was) m.visible = true; for (const [a, b] of base.swaps) { const s = a.boundingSphere; if (Math.hypot(s.center.x - x, s.center.z - z) > s.radius + OUT) a.visible = b.visible = false; } }
        else if (far.was) for (const m of far) m.visible = true;
        far.was = inn; }); };
    return { ...base, M, plate, holes, isOpen, paper, skin, wall, side, slab, roof, fits, site, lot, shell, flush, roads, papers: M.papers };
  };

  // ---------- 짓기 ----------
  parts.push(function* (base) {
    if (!base.tw.kmla) return; const [rooms, claimed] = M.sets[base.tw.kmla.set || 'dive'] || [[], {}];
    const kit = yield* M.kit(base), { built, land, lot, shell, lite } = kit;
    built.ground = (x, z) => { const E = -x / K, N = z / K; for (const b of M.B) if (b[7] > 3 && Math.hypot(E - b[1], N - b[2]) < b[3] + b[4] + 6 && M.rect(b, E, N, 2.5)) return null; for (const [, P] of M.LOTS) if (inPoly(P, E, N)) return null; const y = land.h(x, z); for (const [a, b] of [[4, 0], [0, 4], [-4, 0], [0, -4]]) if (Math.abs(land.h(x + a, z + b) - y) > 5) return null; return y; }; // 나무를 심을 수 있는 땅의 높이
    // 따로 짓지 않는 건물: 껍데기만
    for (const b of M.B) { if (claimed[b[0]] || b[7] < 3) continue; yield; const F = lot(b), w = b[3] * 4, d = b[4] * 4, h = b[7] * 2, kind = b[10], paper = { deokgo: 'dorm', chungmu: 'office', dasan: 'office', gym: 'brick', minjok: 'hanok', simyu: 'hanok', gajeong: 'hanok', factory: 'panel', gate: 'plaster', golf: 'panel' }[b[0]] || 'office';
      const wallH = kind === 'giwa' ? h * 0.74 : kind === 'gable' ? h * 0.78 : h; shell(F, w, d, wallH, { out: paper, step: b[0] === 'factory' ? 8 : 1, up: kind === 'box' ? 0 : kind === 'giwa' ? Math.min(w, d) * 0.24 : Math.min(w, d) * 0.2, roof: { kind, over: kind === 'giwa' ? 2.4 : 1, skin: kind === 'gable' ? b[9] : undefined } }); }
    for (const f of rooms) { yield; try { yield* f(kit); } catch (e) { console.warn('민사고 꾸미기 하나를 못 지음', e); } } // (장식이 잘못돼도 경기는 되게)
    void lite; yield* kit.flush(base.addCut);
  });
})();
