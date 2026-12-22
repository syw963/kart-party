// 성벽 도시와 흙 발굴장(토우 성곽길)의 바닥 그림과 꾸미기. towndeco.js의 도구 상자(kit)를 받아 같은 방식으로 지음
//  코스 데이터: theme.skins의 floor에 아래 바닥 이름, theme.town.clay에 무엇을 어디에 지을지 (track.js의 clayfort 참고)
//  여기 있는 것은 모두 그림일 뿐이라 차와 부딪히지 않음 (부딪히는 것은 track.js의 벽 · 섬뿐)
(function () {
  const TD = window.TownDeco; if (!TD) return;
  const { FLOORS, parts, art } = TD, { seeded, blocks, specks, poly, diamond, star, bandV, wave } = art, TAU = Math.PI * 2;

  // ---------- 바닥 그림 (n = 512px, w m × l m) ----------
  const dots = (c, n, rnd, count, colors, r0, r1) => { for (let i = 0; i < count; i++) { c.fillStyle = colors[(rnd() * colors.length) | 0]; const r = r0 + rnd() * (r1 - r0); c.fillRect(rnd() * (n - r), rnd() * (n - r), r, r); } };
  const water = (c, n, sd, base, dark, light) => { const rnd = seeded(sd); c.fillStyle = base; c.fillRect(0, 0, n, n); for (let k = 0; k < 8; k++) wave(c, n, k * n / 8, 8 + (k % 3) * 4, 1 + (k % 2), k * 1.9, 18, k % 2 ? dark : light); for (let i = 0; i < 70; i++) { c.fillStyle = 'rgba(236,252,255,.5)'; c.fillRect(rnd() * (n - 50), rnd() * (n - 4), 12 + rnd() * 38, 2.4); } };
  Object.assign(FLOORS, {
    cstreet: { w: 26, l: 26, draw(c, n) { // 장터 큰길: 푸른 아스팔트 + 노란 가운데 줄 + 흰 가장자리 줄
      const rnd = seeded(401), m = n / 26; c.fillStyle = '#59647a'; c.fillRect(0, 0, n, n); dots(c, n, rnd, 4200, ['#616d84', '#515b70', '#667289', '#4d566a'], 1, 4);
      for (const x of [-6, 6]) { c.globalAlpha = 0.22; bandV(c, n, n / 2 + x * m, 2.6 * m, '#3a4254'); c.globalAlpha = 1; } for (const sg of [-1, 1]) { bandV(c, n, n / 2 + sg * 11.4 * m, 0.34 * m, '#f3f1e6'); bandV(c, n, n / 2 + sg * 0.34 * m, 0.26 * m, '#f3b92c'); }
      c.fillStyle = '#e9ebea'; for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) c.fillRect(n / 2 + sg * 5.9 * m - 0.13 * m, (k * 8.667 + 2) * m, 0.26 * m, 3.6 * m);
    } },
    cflag: { w: 15, l: 15, world: true, draw(c, n) { // 성벽 옆길: 큰 잿빛 돌판
      const rnd = seeded(409); blocks(c, n, rnd, 4, 6, ['#a3aaae', '#969da2', '#b0b6b8', '#8d959b', '#9fa5a6'], '#646c73', 6);
      dots(c, n, rnd, 260, ['rgba(255,255,255,.10)', 'rgba(60,72,84,.12)'], 4, 26); specks(c, n, rnd, 700, 3, 0.07, 0.12);
      for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(112,150,84,.5)'; const x = (((rnd() * 4) | 0) / 4) * n, y = (((rnd() * 6) | 0) / 6) * n; c.fillRect(Math.min(n - 22, x + rnd() * 90), Math.max(0, y - 3), 8 + rnd() * 14, 5); }
    } },
    cbrick: { w: 20, l: 20, draw(c, n) { // 성벽 위: 회색 벽돌 + 가운데 화강암 길 + 붉은 띠
      const rnd = seeded(419), m = n / 20; blocks(c, n, rnd, 20, 40, ['#8c8f96', '#7f838b', '#999ba0', '#868a90'], '#5c6067', 2); c.fillStyle = '#6a6e76'; c.fillRect(n / 2 - 3.3 * m, 0, 6.6 * m, n);
      for (let k = 0; k < 8; k++) for (let e = 0; e < 2; e++) { c.fillStyle = ['#cfcabb', '#c2bdad', '#d9d4c6'][(rnd() * 3) | 0]; c.fillRect(n / 2 + (e - 1) * 3.1 * m + 3, k * n / 8 + 3 + (e ? n / 16 : 0) * 0, 3.1 * m - 6, n / 8 - 6); }
      for (const sg of [-1, 1]) { bandV(c, n, n / 2 + sg * 7.9 * m, 0.8 * m, '#a8402f'); bandV(c, n, n / 2 + sg * 7.9 * m, 0.2 * m, '#f0c75a'); } specks(c, n, rnd, 700, 3, 0.07, 0.1);
    } },
    cturf: { w: 26, l: 26, draw(c, n) { // 고분 정원 길: 다져서 깐 황토 포장 + 양옆 돌띠
      const rnd = seeded(421), m = n / 26; c.fillStyle = '#d9b98a'; c.fillRect(0, 0, n, n); dots(c, n, rnd, 3600, ['#e2c497', '#cfae7e', '#dfc08f', '#c9a676'], 1, 5);
      for (const x of [-5.5, 5.5]) { c.globalAlpha = 0.2; bandV(c, n, n / 2 + x * m, 2.8 * m, '#8c6238'); c.globalAlpha = 1; }
      for (const sg of [-1, 1]) for (let k = 0; k < 13; k++) { c.fillStyle = k % 2 ? '#b9bdb8' : '#a7aca9'; c.fillRect(n / 2 + sg * 11 * m - 0.7 * m, k * n / 13 + 2, 1.4 * m, n / 13 - 4); }
      for (let k = 0; k < 2; k++) { const y = (k + 0.5) * n / 2; star(c, n / 2, y, 2.3 * m, 1.9 * m, 12, '#b98a52'); star(c, n / 2, y, 1.9 * m, 0.9 * m, 6, '#f0dcb0'); star(c, n / 2, y, 0.7 * m, 0.5 * m, 8, '#8f4f34'); }
    } },
    cwood: { w: 14, l: 14, draw(c, n) { // 나무 회랑: 가로로 깐 널마루
      const rnd = seeded(431), R = 20, h = n / R; for (let r = 0; r < R; r++) { c.fillStyle = ['#a9713f', '#9c6637', '#b57c48', '#935d31'][(rnd() * 4) | 0]; c.fillRect(0, r * h, n, h); c.fillStyle = 'rgba(52,26,10,.6)'; c.fillRect(0, r * h, n, 2.4); for (let e = 0; e < 3; e++) { c.fillStyle = 'rgba(70,36,14,.16)'; c.fillRect(rnd() * n * 0.7, r * h + rnd() * h, n * 0.3, 2); } const x = (0.15 + rnd() * 0.7) * n; c.fillStyle = 'rgba(52,26,10,.6)'; c.fillRect(x, r * h, 3, h); }
      const m = n / 14; for (const sg of [-1, 1]) { bandV(c, n, n / 2 + sg * 5.7 * m, 0.7 * m, '#2f7d6b'); bandV(c, n, n / 2 + sg * 5.7 * m, 0.18 * m, '#f0c75a'); }
    } },
    cearth: { w: 16, l: 16, world: true, draw(c, n) { // 발굴장: 주황빛 흙 + 붓질 자국 + 잔돌
      const rnd = seeded(433); c.fillStyle = '#d58a4b'; c.fillRect(0, 0, n, n); dots(c, n, rnd, 3400, ['#dd9657', '#cb7f41', '#e0a064', '#c1763a'], 1, 6);
      for (let i = 0; i < 26; i++) { const x = 40 + rnd() * (n - 120), y = 30 + rnd() * (n - 60), a = rnd() * 0.5; for (let k = 0; k < 5; k++) { c.strokeStyle = k % 2 ? 'rgba(255,214,160,.28)' : 'rgba(128,66,24,.2)'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y + k * 5); c.quadraticCurveTo(x + 30, y + k * 5 - 10 * a, x + 62, y + k * 5 + 8 * a); c.stroke(); } }
      for (let i = 0; i < 90; i++) { const x = 8 + rnd() * (n - 16), y = 8 + rnd() * (n - 16), r = 1.5 + rnd() * 3.6; c.fillStyle = ['#a65f2e', '#efc08a', '#8f4f26'][(rnd() * 3) | 0]; c.beginPath(); c.ellipse(x, y, r * 1.4, r, 0, 0, TAU); c.fill(); }
    } },
    cdeck: { w: 9, l: 9, draw(c, n) { // 발굴장 널다리
      const rnd = seeded(439), R = 14, h = n / R; for (let r = 0; r < R; r++) { c.fillStyle = ['#d8b988', '#cdac79', '#e2c597', '#c39f6b'][(rnd() * 4) | 0]; c.fillRect(0, r * h, n, h); c.fillStyle = 'rgba(80,48,20,.7)'; c.fillRect(0, r * h, n, 4); for (const x of [0.12, 0.88]) { c.beginPath(); c.arc(x * n, (r + 0.5) * h, 4, 0, TAU); c.fill(); } }
    } },
    cbrook: { w: 20, l: 20, draw(c, n) { // 개울길: 납작한 냇돌 + 푸른 줄
      const rnd = seeded(443), m = n / 20; blocks(c, n, rnd, 14, 18, ['#b7b3a4', '#a9a698', '#c4c0b1', '#9f9d92'], '#767468', 4); for (const sg of [-1, 1]) { bandV(c, n, n / 2 + sg * 7.6 * m, 1.1 * m, '#e9e4d2'); bandV(c, n, n / 2 + sg * 7.6 * m, 0.66 * m, '#2f86b0'); }
      for (let k = 0; k < 2; k++) { const y = (k + 0.5) * n / 2; diamond(c, n / 2, y, 1.7 * m, 2.6 * m, '#e9e4d2'); diamond(c, n / 2, y, 1.2 * m, 1.9 * m, '#2f86b0'); diamond(c, n / 2, y, 0.5 * m, 0.8 * m, '#f0c75a'); } specks(c, n, rnd, 600, 3, 0.07, 0.1);
    } },
    cwater: { w: 26, l: 26, world: true, flow: 1.6, draw(c, n) { water(c, n, 449, '#2f97c4', 'rgba(20,104,154,.4)', 'rgba(120,214,236,.34)'); } }, // 개울 · 연못
  });

  // ---------- 짓기 ----------
  parts.push(function* (kit) { // (yield: 여기서 쉬었다 가도 됨)
    const { THREE, T, th, tw, world, Track, C, dim, frame, at, half, beside, look, clear, plate, person, flows, built, canvasTex, lite } = kit, q = tw.clay; if (!q) return;
    const rnd = seeded(9241), o = {}, TILE = '#59636f', TILE2 = '#454e59', RED = '#a8402f', GREEN = '#2f7d6b', GOLD = '#f0c75a', WHITE = '#f4eedd', WOOD = '#8a4f2c', STONE = '#b4b7b5', CLAY = ['#c9713a', '#b9622f', '#d58750', '#a95729'], FIVE = ['#2f63b8', '#d23c33', '#f0b62e', '#f6f1e2', '#2f3a48'];
    const roads = [T, ...T.links], plazas = T.areas.filter((A) => !A.C), pits = th.pit && th.pit.cells ? th.pit.cells : null, DEEP = th.pit ? th.pit.deep : 0, inPit = (x, z) => !!pits && pits.has(Math.round(x) + ',' + Math.round(z));
    const roadGap = (x, z) => { let g = 1e9; for (const R of roads) { Track.locate(R, x, z, null, 0, o); if (!o.end) g = Math.min(g, Math.abs(o.d) - ((o.d > 0 ? R.hl : R.hr)[o.i] || R.half)); } for (const A of plazas) if (Track.nearPoly(A, x, z, 40)) g = Math.min(g, Track.polyDist(A, x, z, {})); return g; }; // 가장 가까운 길 끝까지의 거리
    const open = (x, z, r) => { for (const b of built) if (Math.hypot(b[0] - x, b[1] - z) < b[2] + r) return false; return true; };
    const wet = (x, z, m = 0) => (q.water || []).some(([x0, x1, z0, z1]) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m);

    // 기와지붕: 네 귀가 들린 팔작지붕. 처마 너비 w × d, 처마 높이 y, 용마루까지 up. far = 멀리서만 보는 것 (간단하게)
    const roof = (F, w, d, y, up, far, tile = TILE) => {
      const N = far ? 2 : 4, lift = far ? 0 : Math.min(1.1, up * 0.3), rl = w > d ? w - d * 0.72 : w * 0.28, X = w / 2, Z = d / 2, P = (sx, sz, u, t) => { // u: 처마를 따라 -1~1, t: 처마 0 → 용마루 1
        const e = Math.pow(Math.abs(u), 3) * lift * (1 - t) * (1 - t), h = y + e + up * (0.62 * t + 0.38 * t * t); return sz ? [u * (X + (rl / 2 - X) * t), h, sz * Z * (1 - t)] : [sx * (X + (rl / 2 - X) * t), h, u * Z * (1 - t)]; };
      const lo = dim(tile, 0.86), hi = dim(tile, 1.16), rows = far ? [0, 1] : [0, 0.45, 1];
      for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) for (let k = 0; k < N; k++) for (let r = 0; r + 1 < rows.length; r++) { let a = -1 + 2 * k / N, b = -1 + 2 * (k + 1) / N; if (sz < 0 || sx > 0) [a, b] = [b, a]; F.face(P(sx, sz, a, rows[r]), P(sx, sz, b, rows[r]), P(sx, sz, b, rows[r + 1]), P(sx, sz, a, rows[r + 1]), r ? tile : lo, r ? hi : tile); }
      if (!far) { F.face([-X, y - 0.02, -Z], [X, y - 0.02, -Z], [X, y - 0.02, Z], [-X, y - 0.02, Z], '#5e3a26'); for (const s of [1, -1]) { F.box(0, y - 0.45, s * (Z - 0.5), w - 1, 0.42, 0.24, GREEN, { under: true }); F.box(s * (X - 0.5), y - 0.45, 0, 0.24, 0.42, d - 1, GREEN, { under: true }); } }
      F.box(0, y + up - 0.15, 0, rl + 0.5, 0.55, 0.5, far ? TILE2 : '#e9e4d6', { g: 1 }); if (!far) for (const s of [1, -1]) F.box(s * (rl / 2 + 0.1), y + up - 0.1, 0, 0.5, 1.05, 0.56, TILE2);
    };
    // 기와집: 돌 기단 + 흰 벽 + 붉은 기둥 + 창살. f+ 쪽이 길을 봄
    const giwa = (F, w, d, fl, n, far) => {
      const wall = [WHITE, '#efe2c4', '#f1e6d6', '#e9d3ae'][n % 4]; F.box(0, -0.3 - F.y, 0, w + 0.8, 0.9 + F.y, d + 0.8, STONE); let y = 0.6;
      for (let k = 0; k < fl; k++) { const W = w - k * 1.6, D = d - k * 1.4, H = 3.2; F.box(0, y, 0, W, H, D, wall, { g: 0.86 });
        if (!far) { const S = F.fine(), m = Math.max(2, Math.round(W / 2.9)); for (let e = 0; e <= m; e++) F.box((e / m - 0.5) * (W - 0.1), y, D / 2, 0.3, H, 0.3, RED); for (let e = 0; e < m; e++) { const a = ((e + 0.5) / m - 0.5) * W, door = !k && e === (n % m); S.box(a, y + (door ? 0 : 0.8), D / 2 + 0.03, W / m - 0.7, door ? 2.6 : 1.7, 0.1, door ? '#6d3b22' : '#f7e9c2'); if (!door) for (const g of [-0.28, 0, 0.28]) S.box(a + g * (W / m - 0.7), y + 0.8, D / 2 + 0.09, 0.09, 1.7, 0.06, '#6d3b22'); } S.box(0, y + H - 0.55, D / 2 + 0.05, W, 0.3, 0.2, GREEN); }
        y += H; if (k + 1 < fl) { roof(F, W + 2.2, D + 2.2, y - 0.1, 1.2, true); y += 0.7; } }
      roof(F, w - (fl - 1) * 1.6 + 2.6, d - (fl - 1) * 1.4 + 2.6, y, 2.6, far, [TILE, '#4f5f6d', '#66625f'][n % 3]); return y + 2.6;
    };
    // 정자 · 문루: 기둥 위의 지붕 (벽 없음)
    const pavilion = (F, w, d, y0, h, nx, nz, up, two) => { for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) { if (i && k && i < nx - 1 && k < nz - 1) continue; const a = (i / (nx - 1) - 0.5) * w, f = (k / (nz - 1) - 0.5) * d; F.lathe(a, f, [[0.62, y0, STONE], [0.62, y0 + 0.5, STONE], [0.42, y0 + 0.5, RED], [0.4, y0 + h, RED]], 8, RED); }
      roof(F, w + 4.2, d + 4.2, y0 + h, up, false); if (two) { F.box(0, y0 + h + up * 0.5, 0, w * 0.62, up * 0.5 + 2, d * 0.62, WHITE); for (const s of [1, -1]) for (let e = -2; e <= 2; e++) F.box(e * w * 0.13, y0 + h + up * 0.9, s * d * 0.31, w * 0.09, 1.3, 0.16, GREEN); roof(F, w * 0.62 + 4, d * 0.62 + 4, y0 + h + up + 2, up * 0.95, false); } };
    // 솔나무: 휜 줄기 + 납작한 잎 구름
    const pine = (x, z, s, n, y = 0) => { const F = frame(x, y, z, n * 1.3), b = 0.7 * s; F.lathe(0, 0, [[0.42 * s, 0], [0.3 * s, 2.4 * s]], 5, '#8a5638'); F.lathe(b * 0.5, 0, [[0.3 * s, 2.3 * s], [0.18 * s, 5 * s]], 5, '#a3633e'); for (const [a, h, f, r] of [[0, 3.6, 0.6, 1.7], [b * 1.4, 4.6, -0.3, 2.1], [0.2, 5.6, 0.1, 1.5]]) F.lathe(a, f * s, [[0, (h - 0.35) * s, '#2f6b3c'], [r * s, h * s, '#3b7d45'], [r * 0.62 * s, (h + 0.75) * s, '#549a50'], [0, (h + 1.05) * s, '#6bae5a']], lite ? 5 : 6, '#3b7d45'); };

    yield;
    // ----- 물: q.water = [[x0, x1, z0, z1]] 개울 · 연못 (길바닥보다 2cm 아래) + 둘레의 돌 -----
    built.ground = (x, z) => (wet(x, z, 1.5) ? null : 0); // 물 위에는 나무를 안 세움
    if (q.water) { const p = [], u = [], y = -0.02, D = FLOORS.cwater; for (const [x0, x1, z0, z1] of q.water) for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]]) { p.push(x, y, z); u.push(x / D.w, z / D.l); }
      const tex = canvasTex(512, 512, D.draw), g = new THREE.BufferGeometry(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, depthWrite: false })); m.renderOrder = -9.4; m.name = 'river'; world.add(m); flows.push({ tex, k: D.flow / D.l });
      for (const [x0, x1, z0, z1] of q.water) for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) { const l = Math.hypot(bx - ax, bz - az), m = Math.round(l / 3.2), ry = Math.atan2(bx - ax, bz - az); for (let k = 0; k < m; k++) { const t = (k + 0.5) / m, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (roadGap(x, z) < 1.2 || wet(x, z, -0.3)) continue; frame(x, 0, z, ry).box(0, -0.2, 0, 1.1, 0.6 + (k % 3) * 0.12, 3.1, ['#b9bbb4', '#a9aca6', '#c6c7bf'][k % 3]); } } }

    yield;
    // ----- 성벽: q.wall = [[길 번호, s0, s1]] 높은 길의 양옆을 땅까지 큰 돌로 쌓고, 길가에 여장(톱니 담)과 깃발 -----
    const STONES = ['#a7aaa8', '#b6b8b3', '#9b9f9f', '#bfc0b8', '#aeb0a9'], inPlaza = (x, z, y) => plazas.some((A) => Math.abs(A.y - y) < 3 && Track.nearPoly(A, x, z, 2) && Track.polyDist(A, x, z, {}) < 0.9), onWay = (k, x, z, y) => roads.some((R, i) => { if (i - 1 === k) return false; Track.locate(R, x, z, null, 0, o, y); return !o.end && Math.abs(o.d) < ((o.d > 0 ? R.hl : R.hr)[o.i] || R.half) + 0.9; });
    const teeth = (W, l, n) => { W.box(0, -0.3, 0, 0.95, 1.55, l + 0.04, '#9a9da1', { top: '#c9cac4' }); if (n % 2 === 0) W.box(0, 1.25, 0, 0.8, 0.95, l * 0.62, '#a9acad', { top: '#d3d4cd' }); };
    const banner = (W, n) => { W.lathe(0, 0, [[0.1, 1], [0.07, 7]], 5, WOOD); const c = FIVE[n % 5], z = (k) => Math.sin(k * 1.4 + n) * 0.28; for (let e = 0; e < 3; e++) W.two([z(e), 4.1, 0.1 + e * 0.8], [z(e + 1), 4.1 + (e === 2 ? 0.7 : 0), 0.9 + e * 0.8], [z(e + 1), 6.8 - (e === 2 ? 0.7 : 0), 0.9 + e * 0.8], [z(e), 6.8, 0.1 + e * 0.8], c); };
    for (const [k, s0, s1] of q.wall || []) for (const sg of [1, -1]) for (let s = s0, n = 0; s < s1; s += 2.4, n++) {
      if (n % 12 === 0) yield; const R = roads[k + 1], i = Math.round((s + 1.2) / R.ds) % R.N; if (R.gap && R.gap[i]) continue;
      const p = beside(k, s + 1.2, sg, 1.3); if (inPlaza(p.x, p.z, p.y) || onWay(k, p.x, p.z, p.y)) continue;
      const F = frame(0, 0, 0, 0), top = Math.min(beside(k, s, sg, 0).y, beside(k, s + 2.4, sg, 0).y) - 0.1, m = Math.max(1, Math.round(top / 1.45)), out = (u, h) => { const e = beside(k, u, sg, 1.5 + (1 - h / Math.max(top, 0.1)) * 0.9); return [e.x, h, e.z]; }, [u0, u1] = sg > 0 ? [s, s + 2.4] : [s + 2.4, s]; if (top < 0.4) continue;
      for (let r = 0; r < m; r++) { const h0 = top * r / m, h1 = top * (r + 1) / m, g = STONES[(n * 3 + r * 7 + (n * r) % 3) % 5]; F.face(out(u0, h0), out(u1, h0), out(u1, h1), out(u0, h1), dim(g, 0.8 + 0.13 * h0 / top), g); }
      if (R.cl && (R.cl[i] & (sg > 0 ? 1 : 2))) continue; const W = frame(p.x, p.y, p.z, p.yaw); teeth(W, 2.4, n); if (n % 6 === 3) banner(W, (n / 6) | 0);
    }

    // ----- 땅 위에 선 성벽: q.ramparts = [[x0, z0, x1, z1, 높이]] 앞길을 가리는 자리는 저절로 낮아지고, 길에 닿는 자리는 비움 -----
    for (const [ax, az, bx, bz, H] of q.ramparts || []) { const l = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(l / 4.8)), w = l / m, ry = Math.atan2(bx - ax, bz - az); for (let k = 0; k < m; k++) { yield; const t = (k + 0.5) / m, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (roadGap(x, z) < 2.2 || inPit(x, z)) continue; const h = Math.min(H, Math.max(1.6, clear(x, z, 2.8) - 3)), F = frame(x, 0, z, ry), rows = Math.max(1, Math.round(h / 2.3));
      for (let r = 0; r < rows; r++) for (const e of [-0.25, 0.25]) { const g = STONES[(k * 3 + r * 7 + (e > 0 ? 2 : 0)) % 5]; F.box(0, h * r / rows - (r ? 0 : 0.2), e * w, 2.2 + (1 - r / rows) * 0.6, h / rows + (r ? 0 : 0.2), w / 2 + 0.01, g, { g: 0.9 }); } for (const e of [-1, 1]) { const T2 = F.sub(e * 0.85, h, 0); T2.box(0, 0, 0, 0.6, 0.7, w, '#9a9da1', { top: '#c9cac4' }); for (const f of [-0.25, 0.25]) T2.box(0, 0.7, f * w, 0.6, 0.8, w * 0.3, '#a9acad', { top: '#d3d4cd' }); } if (k % 4 === 1 && h > H * 0.7) banner(F.sub(0, h - 0.6, 0), k); built.push([x, z, 3]); } }

    yield;
    // ----- 높은 광장의 성벽 둘레: q.keeps = [몇 번째 광장] -----
    for (const i of q.keeps || []) { yield; const A = plazas[i], P = Track.polyOffset(A, 1.3), y = A.y, flip = A.sg > 0; for (let e = 0; e < P.length; e++) { const f = (e + 1) % P.length, l = Math.hypot(P[f][0] - P[e][0], P[f][1] - P[e][1]), m = Math.max(1, Math.round(l / 2.4)), ux = (P[f][0] - P[e][0]) / l, uz = (P[f][1] - P[e][1]) / l, ox = flip ? uz : -uz, oz = flip ? -ux : ux; for (let k = 0; k < m; k++) {
      const a = [P[e][0] + ux * l * k / m, P[e][1] + uz * l * k / m], b = [P[e][0] + ux * l * (k + 1) / m, P[e][1] + uz * l * (k + 1) / m], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if (onWay(-2, mx, mz, y) || [1.5, -1.5].some((t) => inPit(mx + ox * t, mz + oz * t)) || plazas.some((B) => B !== A && Math.abs(B.y - y) < 3 && Track.nearPoly(B, mx, mz, 1) && Track.polyDist(B, mx, mz, {}) < 0.9)) continue;
      const F = frame(0, 0, 0, 0), out = Track.polyDist(A, mx + ox, mz + oz, {}) > Track.polyDist(A, mx, mz, {}) ? 1 : -1, pt = (p, h) => { const t = (0.2 + (1 - h / y) * 0.9) * out; return [p[0] + ox * t, h, p[1] + oz * t]; }, rows = Math.max(1, Math.round(y / 1.45)); for (let r = 0; r < rows; r++) { const g = STONES[(k * 3 + r * 7 + e) % 5], h0 = y * r / rows, h1 = y * (r + 1) / rows - (r === rows - 1 ? 0.1 : 0); F.two(pt(a, h0), pt(b, h0), pt(b, h1), pt(a, h1), dim(g, 0.9), g); }
      const W = frame(mx, y, mz, Math.atan2(ux, uz)); teeth(W, l / m, k); if (k % 6 === 3) banner(W, (k + e) % 5); } } }

    yield;
    // ----- 성문: q.gates = [[길 번호, s, 이름]] 길 위에 선 두꺼운 무지개 돌문 + 두 층 문루 -----
    for (const [k, s, text] of q.gates || []) { yield; const c = at(k, s, 0), a = half(k, s, 1), b = half(k, s, -1), F = frame(c.x, c.y, c.z, c.yaw).sub((a - b) / 2, 0, 0), ow = a + b + 3.4, D = 9, sp = 5, ap = 9.6, top = 11.6; F.gate(-0.2, top, ow + 17, D, ow, sp, ap, '#b1b4b0', { top: '#d3d4cd', seg: 14 });
      for (const e of [-1, 1]) { for (let n = 0; n < 17; n++) { const u = -1 + 2 * (n + 0.5) / 17, y = sp + (ap - sp) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 1.7)), 0.62); F.box(u * ow / 2, y - 0.1, e * (D / 2 + 0.1), ow / 17 + 0.05, 1.15, 0.24, n % 2 ? '#d9d8ce' : '#c4c5be'); } for (const x of [-1, 1]) { const X = x * (ow / 2 + 4.2); for (let r = 0; r < 7; r++) for (const g of [-1, 0, 1]) F.box(X + g * 2.6 + (r % 2) * 0.5 - 0.25, r * 1.6, e * (D / 2 + 0.08), 2.45, 1.5, 0.2, STONES[(r * 3 + g + 1 + n0(x)) % 5]); F.box(X, 3, e * (D / 2 + 0.3), 2.6, 5.6, 0.14, x > 0 ? '#2f63b8' : '#d23c33'); F.box(X, 8.5, e * (D / 2 + 0.34), 3.1, 0.3, 0.3, WOOD); }
        for (let n = 0; n * 2.6 < ow + 17; n++) F.box(-(ow + 17) / 2 + 1.3 + n * 2.6, top, e * (D / 2 - 0.4), 1.5, 1.2, 0.7, '#a9acad', { top: '#d3d4cd' }); }
      pavilion(F, ow * 0.74, D - 2.6, top, 4.6, 6, 2, 3, true); if (text) for (const e of [-1, 1]) plate(F, 0, top + 3.9, e * (D / 2 + 1), text, '#1f2f4a', e < 0 ? Math.PI : 0, 11); }
    function n0(x) { return x > 0 ? 2 : 0; }

    yield;
    // ----- 성벽 모서리의 망루: q.towers = [[x, z, 길 높이, 크기]] -----
    for (const [x, z, y, k = 1] of q.towers || []) { const F = frame(x, 0, z, 0.4), r = 5.6 * k; F.lathe(0, 0, [[r * 1.24, -0.2, '#8f9392'], [r * 1.05, y, '#a9aca9'], [r, y + 4.6, '#b9bbb5'], [r * 1.14, y + 5, '#cfd0c8'], [r * 1.14, y + 5.5, '#cfd0c8'], [0, y + 5.5, '#7e8286']], 14, '#a9aca9'); for (let k2 = 0; k2 < 12; k2++) { const S = F.sub(0, y + 5.5, 0, k2 * TAU / 12); S.box(0, 0, r * 1.05, 1.6, 1.2, 0.7, '#a9acad', { top: '#d3d4cd' }); } for (let k2 = 0; k2 < 6; k2++) F.sub(0, 0, 0, k2 * TAU / 6 + 0.3).arch(0, y + 1.4, r * 1.04, 1.1, 2.2, '#3a3f47'); pavilion(F.sub(0, 0, 0, 0), r * 1.05, r * 1.05, y + 5.5, 3.6, 2, 2, 2.4); built.push([x, z, r * 1.3]); }

    // ----- 봉수대: q.beacon = [x, z, 밑 높이]. 층층이 좁아지는 돌탑 + 타오르는 불 -----
    if (q.beacon) { const [bx, bz, y] = q.beacon, F = frame(bx, y, bz, 0.2), G = F.glow(); if (y > 0.5) F.lathe(0, 0, [[9.4, -y, '#8f9392'], [7.6, -0.3]], 12, '#a9aca9'); built.push([bx, bz, 9.5]); F.lathe(0, 0, [[7.2, -0.4, '#94908a'], [6.4, 1.6], [6.6, 1.9, '#cfcbc0'], [5, 2], [4.2, 6.2], [4.5, 6.6, '#cfcbc0'], [4.5, 7.3, '#cfcbc0'], [3.6, 7.3, '#6a655f'], [2.6, 6.8, '#4a4642']], 12, '#aaa69d'); for (let k = 0; k < 8; k++) F.sub(0, 0, 0, k * TAU / 8).box(0, 7.3, 4, 1.4, 0.9, 0.7, '#b7b3a9'); F.sub(0, 0, 0, 0.6).arch(0, 2, 4.85, 1.7, 2.8, '#35302c');
      for (const [r, h, w, c] of [[0, 6.4, 2.3, '#ff7a2a'], [0.7, 6.4, 1.6, '#ff9d32'], [-0.6, 6.4, 1.5, '#ffb23c'], [0.1, 6.6, 1.1, '#ffe28a']]) G.lathe(r, r * 0.6, [[w * 0.7, h], [w, h + 0.9], [w * 0.45, h + 2.4], [0, h + 3.8 + r]], 7, c); }

    yield;
    // ----- 기와집 동네: q.rows = [[길 번호, s0, s1, 쪽, 길 끝에서 거리, 층수, 뒷줄 수]] · q.fill = [[x0, x1, z0, z1, 층수]] -----
    const inHall = (x, z, m = 0) => (q.halls || []).some(([x0, x1, z0, z1]) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m);
    for (const [x0, x1, z0, z1] of q.halls || []) for (let x = x0; x <= x1 + 9; x += 9) for (let z = z0; z <= z1 + 9; z += 9) built.push([Math.min(x, x1), Math.min(z, z1), 6.4]); // (발굴장 안에는 집 · 나무를 안 세움)
    let hn = 0; const put = (x, z, ry, w, d, gap, fl, far, y = 0) => { const r = Math.hypot(w, d) / 2; if (wet(x, z, r * 0.8) || !open(x, z, r * 0.82)) return false; for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const X = x + Math.cos(ry) * a * w / 2 + Math.sin(ry) * b * d / 2, Z = z - Math.sin(ry) * a * w / 2 + Math.cos(ry) * b * d / 2; if (roadGap(X, Z) < gap || inPit(X, Z)) return false; } const cap = clear(x, z, r); let f = fl; while (f > 0 && y + 3.2 + f * 3.9 > cap) f--; if (!f) return false; giwa(frame(x, y, z, ry), w, d, f, hn++, far); built.push([x, z, Math.min(w, d) * 0.72]); return true; };
    for (const [k, s0, s1, sg, gap, fl, back = 0] of q.rows || []) for (let row = 0; row <= (lite ? 0 : back); row++) for (let s = s0 + row * 5; s < s1;) { yield; const w = 9 + ((rnd() * 3) | 0) * 1.8, d = 7.4, p = beside(k, s + w / 2, sg, gap + d / 2 + row * 14); s += put(p.x, p.z, look(p.yaw, sg), w, d, gap * 0.7, fl - ((rnd() * 1.6) | 0) + (row ? 1 : 0), row > 0, row || p.y > 3 ? 0 : p.y) ? w + 3.2 : 4; }
    for (const [x0, x1, z0, z1, fl] of q.fill || []) for (let x = x0; x < x1; x += lite ? 36 : 18) for (let z = z0; z < z1; z += lite ? 32 : 16) { yield; put(x + rnd() * 4, z + rnd() * 4, ((rnd() * 4) | 0) * Math.PI / 2, 9 + rnd() * 4, 7.4, 4.5, 1 + ((rnd() * fl) | 0), true); }

    yield;
    // ----- 고분: q.mounds = [[x, z, 반지름, 높이]] 둥근 풀 언덕 + 둘레돌. 길에 닿으면 저절로 작아짐 -----
    for (const [x, z, r0, h0] of q.mounds || []) { const r = Math.min(r0, roadGap(x, z) - 3), h = Math.min(h0 * r / r0, clear(x, z, r * 0.7) - 0.6); if (r < 5 || h < 1.6) continue; const F = frame(x, 0, z, x), g = ['#6fae4e', '#84c05a', '#9bd06a', '#a9da78'], pr = [[r, 0.7, g[0]]]; for (let k = 1; k <= 5; k++) { const a = k / 5 * Math.PI / 2; pr.push([Math.cos(a) * r, 0.7 + Math.sin(a) * (h - 0.7), g[Math.min(3, (k / 1.5) | 0)]]); } F.lathe(0, 0, pr, 18, g[1]); const m = Math.round(r * 1.7); for (let k = 0; k < m; k++) F.sub(0, 0, 0, k * TAU / m).box(0, -0.2, r + 0.1, TAU * r / m - 0.12, 1.15, 0.8, k % 2 ? '#bfc0b6' : '#aeb0a8'); built.push([x, z, r + 1.5]); }

    // ----- 흙인형 (토우): 우리가 새로 지은 모양 다섯 가지 — 노래하는 사람 · 오리 · 돼지 · 말 · 거북. s = 크기, c = 흙 색 -----
    const HOLE = '#4a2413', figure = (F, kind, s, c, far) => { // far = 길에서 먼 것 (둥근 것을 덜 둥글게, 작은 구멍은 뺌)
      const L = (a, f, p, n = 7, turn = 0) => F.lathe(a * s, f * s, p.map(([r, h, q2]) => [r * s, h * s, q2]), far ? 5 : n, c, turn), B = (a, h, f, w, t, d, k = c) => far && w * t < 0.07 ? 0 : F.box(a * s, h * s, f * s, w * s, t * s, d * s, k, { under: true }), d2 = dim(c, 0.82), l2 = dim(c, 1.12);
      if (kind === 0) { L(0, 0, [[0.62, 0, d2], [0.5, 0.9], [0.56, 1.3], [0.2, 1.62]], 8); L(0, 0, [[0.2, 1.55], [0.44, 1.8], [0.47, 2.15, l2], [0.3, 2.5, l2], [0, 2.6, l2]], 8); for (const a of [-0.17, 0.17]) B(a, 2.12, 0.42, 0.11, 0.13, 0.1, HOLE); B(0, 1.84, 0.42, 0.2, 0.16, 0.12, HOLE); B(-0.62, 1.0, 0.24, 0.2, 0.62, 0.2, d2); B(0.66, 1.3, 0.1, 0.2, 0.85, 0.2, l2); L(0, 0, [[0.16, 2.55, d2], [0.2, 2.8, d2], [0, 2.95, d2]], 6); }
      else if (kind === 1) { L(0, 0, [[0.34, 0, d2], [0.24, 0.35, d2], [0.72, 0.62], [0.86, 1.0], [0.6, 1.32, l2], [0, 1.42, l2]], 8); B(0, 0.95, -0.95, 0.42, 0.3, 0.7, d2); L(0, 0.62, [[0.26, 1.0], [0.2, 1.75]], 6); L(0, 0.68, [[0, 1.62], [0.34, 1.85, l2], [0.26, 2.15, l2], [0, 2.25, l2]], 7); B(0, 1.8, 1.12, 0.26, 0.12, 0.46, l2); for (const a of [-0.3, 0.3]) B(a, 1.92, 0.8, 0.1, 0.12, 0.12, HOLE); }
      else if (kind === 2) { for (const a of [-0.38, 0.38]) for (const f of [-0.5, 0.45]) B(a, 0, f, 0.26, 0.5, 0.26, d2); B(0, 0.42, 0, 1.15, 0.86, 1.6); B(0, 1.26, -0.05, 0.8, 0.2, 1.25, l2); B(0, 0.55, 1.0, 0.82, 0.75, 0.6, l2); B(0, 0.68, 1.38, 0.4, 0.34, 0.24, d2); for (const a of [-0.1, 0.1]) B(a, 0.8, 1.5, 0.08, 0.1, 0.04, HOLE); for (const a of [-0.3, 0.3]) { B(a, 1.28, 0.95, 0.2, 0.26, 0.12, d2); B(a * 0.8, 1.06, 1.29, 0.1, 0.11, 0.06, HOLE); } }
      else if (kind === 3) { for (const a of [-0.3, 0.3]) for (const f of [-0.62, 0.55]) B(a, 0, f, 0.24, 0.95, 0.24, d2); B(0, 0.9, 0, 0.88, 0.76, 1.7); B(0, 1.5, 0.86, 0.46, 1.0, 0.5); B(0, 2.2, 1.12, 0.42, 0.44, 0.95, l2); B(0, 1.7, 0.6, 0.14, 1.05, 0.16, d2); for (const a of [-0.14, 0.14]) B(a, 2.62, 0.82, 0.1, 0.24, 0.1, d2); for (const a of [-0.21, 0.21]) B(a, 2.42, 1.12, 0.05, 0.12, 0.12, HOLE); B(0, 1.66, -0.1, 0.94, 0.14, 0.6, GREEN); B(0, 1.05, -0.95, 0.16, 0.62, 0.16, d2); }
      else { for (const a of [-0.7, 0.7]) for (const f of [-0.5, 0.55]) B(a, 0, f, 0.4, 0.3, 0.36, d2); L(0, 0, [[0.95, 0.24, d2], [1.05, 0.42], [0.8, 0.85], [0.42, 1.12, l2], [0, 1.18, l2]], 8, 0.2); B(0, 0.42, 1.2, 0.3, 0.3, 0.7, d2); B(0, 0.62, 1.52, 0.44, 0.42, 0.44, l2); for (const a of [-0.2, 0.2]) B(a, 0.86, 1.66, 0.07, 0.1, 0.13, HOLE); }
    };
    // 발굴장 구덩이 바닥에 줄지어 선 흙인형: 구덩이 칸(4.2m 바둑판)마다 하나, 길에서 12m 넘게 먼 곳은 두 칸에 하나. 몇은 반쯤 묻혀 있거나 돌아서 있음
    if (pits) for (const [x0, x1, z0, z1] of q.digs || []) { let n = 0, g = 0; for (let i = 0, x = x0; x < x1; x += lite ? 8.4 : 4.2, i++) { yield; for (let j = 0, z = z0; z < z1; z += lite ? 8.4 : 4.2, j++) { if (![[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].every(([a, b]) => inPit(x + a, z + b)) || (g = roadGap(x, z)) < 1.7 || (g > 12 && (i + j) % 2)) continue; if ((q.giants || []).some((b) => Math.hypot(b[0] - x, b[1] - z) < b[2] * 1.5)) continue; const h = rnd(), k = (i * 2 + ((j / 3) | 0)) % 5, F = frame(x, -DEEP - (h < 0.16 ? 0.9 : 0), z, (j % 2 ? 0 : Math.PI) + (h - 0.5) * 0.5 + (h < 0.08 ? 1.4 : 0), 'fine'); if (h > 0.93) { F.lathe(0, 0, [[0.7, 0], [1.3, 1], [1.05, 1.9], [0.65, 2.2], [0.85, 2.6], [0.6, 2.5, HOLE], [0, 2, HOLE]], 8, CLAY[1]); } else figure(F, k, 1.55 + (h * 7 % 1) * 0.35, CLAY[n % 4], g > 6); n++; } } }
    // 흙인형 큰 것: q.giants = [[x, z, 크기, 모양, 보는 쪽(도), 밑 높이]]
    for (const [x, z, s, kind, deg, y = 0] of q.giants || []) { const F = frame(x, y, z, deg * Math.PI / 180); if (!y) { F.box(0, -0.2, 0, s * 2.4, 1.3, s * 3, STONE, { top: '#d3d4cd' }); figure(F.sub(0, 1.1, 0), kind, s, CLAY[2]); } else figure(F, kind, s, CLAY[2]); built.push([x, z, s * 1.6]); }

    yield;
    // ----- 발굴장 지붕: q.halls = [[x0, x1, z0, z1, 벽 높이, 가운데 높이, 길이 드나드는 문 높이(9), 어두운 지붕(참이면 짙은 쇠 지붕에 하늘 창 몇 개)]] 쇠 뼈대 + 하늘이 비치는 유리. 길이 드나드는 자리는 벽을 비움 -----
    for (const [x0, x1, z0, z1, H, top, LOW = 9, dark] of q.halls || []) { const NX = Math.round((x1 - x0) / 14), NZ = 12, zc = (z0 + z1) / 2, R = (z1 - z0) / 2, Y = (k) => H + Math.sin(k / NZ * Math.PI) * (top - H), Z = (k) => zc - Math.cos(k / NZ * Math.PI) * R, X = (i) => x0 + (x1 - x0) * i / NX, F = frame(0, 0, 0, 0), steel = dark ? '#3f4a57' : '#dfe5ea', thin = dark ? '#55626f' : '#c4ccd3', glass = dark ? ['#5f7382', '#54697a', '#6a7f8e'] : ['#bfe3f5', '#a9d6ee', '#cdebf8'], pane = dark ? ['#6d8494', '#7a92a2'] : ['#a9d6ee', '#bfe3f5'];
      for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) { yield; const c = k === 0 || k === NZ - 1 ? '#7f95a3' : dark && i % 2 && (k === 3 || k === 5 || k === 8) ? '#d3edf8' : glass[(i + k * 2) % 3], G = c === '#7f95a3' ? F : F.glow(), a = [X(i), Y(k), Z(k)], b = [X(i + 1), Y(k), Z(k)], d = [X(i + 1), Y(k + 1), Z(k + 1)], e = [X(i), Y(k + 1), Z(k + 1)]; G.two(a, b, d, e, c); }
      const beam = (p, r, w, c = steel) => { const d = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], l = Math.hypot(...d) || 1, u = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0], x = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], lx = Math.hypot(...x), a = x.map((v) => v / lx * w / 2), b = [(d[1] * a[2] - d[2] * a[1]) / l, (d[2] * a[0] - d[0] * a[2]) / l, (d[0] * a[1] - d[1] * a[0]) / l], g = (e, i, j) => [e[0] + a[0] * i + b[0] * j, e[1] + a[1] * i + b[1] * j, e[2] + a[2] * i + b[2] * j]; for (const [i, j, m, n] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) F.face(g(p, m, n), g(p, i, j), g(r, i, j), g(r, m, n), c); };
      for (let i = 0; i <= NX; i++) { yield; for (let k = 0; k < NZ; k++) { const p = [X(i), Y(k) - 0.4, Z(k)], r = [X(i), Y(k + 1) - 0.4, Z(k + 1)], dn = (v) => [v[0], v[1] - 2.2, v[2]]; beam(p, r, 0.6); if (k > 0 && k < NZ - 1) { beam(dn(p), dn(r), 0.4); beam(k % 2 ? p : dn(p), k % 2 ? dn(r) : r, 0.26, thin); } } } for (let k = 2; k < NZ - 1; k += 2) beam([x0, Y(k) - 0.5, Z(k)], [x1, Y(k) - 0.5, Z(k)], 0.34, thin);
      // 둘레 벽: 붉은 벽돌 + 높은 창. 한 칸 6m
      const edge = (ax, az, bx, bz, end) => { const l = Math.hypot(bx - ax, bz - az), m = Math.round(l / 6), ry = Math.atan2(bx - ax, bz - az); for (let k = 0; k < m; k++) { const t = (k + 0.5) / m, x = ax + (bx - ax) * t, z = az + (bz - az) * t, G = frame(x, 0, z, ry), w = l / m, hTop = end ? H + Math.sin(Math.acos(Math.max(-1, Math.min(1, (z - zc) / R)))) * (top - H) - 0.3 : H, gap = [-0.5, 0, 0.5].some((e) => { const v = G.pt([0, 0, e * w]); return roadGap(v[0], v[2]) < 1.4; }), y0 = gap ? LOW : -0.2; if (hTop <= y0) continue;
        G.box(0, y0, 0, 0.9, Math.min(hTop, gap ? LOW + 1.4 : 4.4) - y0, w + 0.02, gap ? thin : k % 2 ? '#b5653f' : '#ad5e3a', { under: gap }); if (hTop > 4.4) { const a = gap ? LOW + 1.4 : 4.4; if (hTop > a) { G.box(0, a, 0, 0.4, hTop - a, w + 0.02, pane[k % 2 ? 0 : 1], { g: 1 }); G.box(0, a, w / 2, 0.8, hTop - a, 0.4, steel); if (hTop > 12) G.box(0, 11.6, 0, 0.7, 0.4, w, steel); } } } };
      edge(x0, z0, x1, z0); edge(x1, z1, x0, z1); edge(x1, z0, x1, z1, true); edge(x0, z1, x0, z0, true);
    }
    // 길 끝의 발굴 도구: 나무 상자 · 흙더미 · 사다리 · 작업등
    for (const [k, s, sg, off, kind] of q.kit || []) { const p = beside(k, s, sg, off), G = frame(p.x, 0, p.z, look(p.yaw, sg)), S = G.fine(); if (inPit(p.x, p.z) || roadGap(p.x, p.z) < 1.2) continue; if (kind === 0) { for (const [a, h, f, w] of [[0, 0, 0, 1.7], [1.8, 0, 0.3, 1.4], [0.7, 1.5, 0.1, 1.3]]) { S.box(a, h, f, w, w * 0.86, w, '#b98a52', { top: '#cfa269' }); S.box(a, h + w * 0.36, f, w + 0.08, 0.16, w + 0.08, '#8a5f32'); } } else if (kind === 1) { S.lathe(0, 0, [[2.6, 0, '#b86f38'], [1.4, 1.2, '#cc8347'], [0, 1.8, '#dd9a5c']], 8, '#cc8347'); S.box(1.2, 0.8, 1.2, 0.12, 1.9, 0.12, WOOD); } else { S.lathe(0, 0, [[0.6, 0], [0.12, 0.3], [0.1, 4.6]], 5, '#3f4650'); S.box(0, 4.5, 0.2, 1.8, 0.7, 0.3, '#f0b62e'); G.glow().box(0, 4.6, 0.38, 1.5, 0.5, 0.06, '#fff6cf', { g: 1 }); } }

    yield;
    // ----- 나무 회랑: q.arcade = [s0, s1] 길 위를 덮은 기와 회랑. 붉은 기둥 사이로 밖이 보임 -----
    if (q.arcade) { const [s0, s1] = q.arcade, L = 5.4, m = Math.round((s1 - s0) / L); for (let k = 0; k <= m; k++) { yield; const s = s0 + (s1 - s0) * k / m, c = at(-1, s, 0), F = frame(c.x, c.y, c.z, c.yaw), a = half(-1, s, 1) + 1.5, b = half(-1, s, -1) + 1.5, d = (s1 - s0) / m, mid = (a - b) / 2, W = (a + b) / 2, E = 6.3, U = 3.4;
        for (const [x, sg] of [[a, 1], [-b, -1]]) { F.lathe(x, 0, [[0.6, -0.1, STONE], [0.6, 0.6, STONE], [0.4, 0.6, RED], [0.38, E, RED]], 7, RED); F.box(x - sg * 0.9, E - 1.05, 0, 1.8, 0.4, 0.34, GREEN, { under: true }); }
        F.box(mid, E - 0.5, 0, W * 2 + 0.6, 0.6, 0.5, GREEN, { under: true }); F.box(mid, E - 0.62, 0, W * 2, 0.12, 0.54, GOLD, { under: true }); F.box(mid, E, 0, 0.5, U - 0.5, 0.4, RED); if (k === m) break;
        for (const [x, sg] of [[a, 1], [-b, -1]]) { const p0 = [x + sg * 1.6, E - 0.5, 0], p1 = [x + sg * 1.6, E - 0.5, d], q0 = [mid, E + U, 0], q1 = [mid, E + U, d], [e0, e1, r0, r1] = sg > 0 ? [p1, p0, q0, q1] : [p0, p1, q1, q0]; F.face(e0, e1, r0, r1, dim(TILE, 0.85), dim(TILE, 1.15)); const dn = (v) => [v[0], v[1] - 0.16, v[2]]; F.face(dn(e1), dn(e0), dn(r1), dn(r0), '#7a4a2c', '#5a3521'); for (const t of [0.25, 0.5, 0.75]) F.box(x + (mid - x) * t, E - 0.42 + (U + 0.4) * t, d / 2, 0.22, 0.22, d, '#8f5a36', { under: true }); F.box(x, 0.9, d / 2, 0.16, 0.22, d, RED); if (k % 2) { const S = F.fine(); for (let e = 1; e < 6; e++) S.box(x, 0, d * e / 6, 0.12, 0.95, 0.12, RED); } }
        F.box(mid, E + U - 0.1, d / 2, 0.6, 0.5, d + 0.02, '#e9e4d6'); if (k % 3 === 1) { const G = F.sub(mid, 0, d / 2).glow(); G.lathe(0, 0, [[0.2, E - 1.7], [0.62, E - 1.4], [0.62, E - 0.7], [0.2, E - 0.4]], 8, k % 2 ? '#ffb45a' : '#ff8f6a'); } } }

    // ----- 큰 나무문: q.portals = [[길 번호, s, 이름, 바탕색]] 붉은 기둥 둘과 기와지붕 -----
    for (const [k, s, text, bg] of q.portals || []) { const c = at(k, s, 0), a = half(k, s, 1) + 2.2, b = half(k, s, -1) + 2.2, mid = (a - b) / 2, W = a + b, F = frame(c.x, c.y, c.z, c.yaw).sub(mid, 0, 0), dn = -c.y; for (const x of [-W / 2, W / 2]) { F.box(x, dn, 0, 2.2, 1 - dn, 2.2, STONE); F.lathe(x, 0, [[0.72, 1], [0.66, 9]], 9, RED); F.box(x, 7.4, 0, 1.9, 0.5, 1.9, GREEN); } F.box(0, 8.1, 0, W + 2.4, 1.1, 1.1, GREEN, { under: true }); F.box(0, 9.2, 0, W + 3.4, 0.4, 1.8, GOLD, { under: true }); roof(F, W + 6.4, 6.6, 9.6, 3.1, false); if (text) for (const e of [1, -1]) plate(F, 0, 7.1, e * 0.75, text, bg || '#1f2f4a', e < 0 ? Math.PI : 0, 9.6); }

    yield;
    // ----- 고가 가로등: q.lamps = [[길 번호, s0, s1, 쪽, 간격]] -----
    for (const [k, s0, s1, sg, step] of q.lamps || []) for (let s = s0; s < s1; s += step) { const p = beside(k, s, sg, 1.4), F = frame(p.x, p.y, p.z, look(p.yaw, sg)); if (roadGap(p.x, p.z) < 0.8) continue; F.lathe(0, 0, [[0.3, -0.6], [0.2, 0.6], [0.14, 7.6]], 6, '#3f5a66'); F.box(0, 7.4, 1.1, 0.2, 0.2, 2.4, '#3f5a66', { under: true }); F.glow().box(0, 7.1, 2, 0.5, 0.3, 0.9, '#fff3c0', { g: 1, under: true }); }
    // ----- 연못 정자: q.pavilions = [[x, z, 크기]] · 연잎과 연꽃: q.lotus = [[x0, x1, z0, z1, 수]] -----
    for (const [x, z, s] of q.pavilions || []) { const F = frame(x, 0, z, 0.3); F.lathe(0, 0, [[s * 1.05, -0.3], [s, 1], [0, 1.02]], 10, STONE); pavilion(F, s * 1.1, s * 1.1, 1, 3.8, 2, 2, 2.6); built.push([x, z, s * 1.2]); }
    for (const [x0, x1, z0, z1, n] of lite ? [] : q.lotus || []) for (let k = 0; k < n; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (roadGap(x, z) < 2) continue; const F = frame(x, 0.04, z, k, 'fine'); for (const [a, f, r] of [[0, 0, 0.9], [1.3, 0.5, 0.7], [-0.6, 1.3, 0.8]]) F.lathe(a, f, [[r, 0, '#4b9a52'], [0, 0.05, '#6fbc62']], 7, '#4b9a52'); if (k % 2) F.lathe(0.3, 0.5, [[0.1, 0], [0.42, 0.35, '#f28fb0'], [0.2, 0.75, '#fbd3e0'], [0, 0.6, '#f7d24a']], 6, '#f28fb0'); }
    // ----- 솔숲: q.pines = [[x0, x1, z0, z1, 수, 크기]] -----
    for (const [x0, x1, z0, z1, n, s] of q.pines || []) for (let k = 0; k < (lite ? n / 2 : n); k++) { if (k % 8 === 0) yield; const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), e = s * (0.75 + rnd() * 0.5); if (roadGap(x, z) < 3 + e * 1.6 || wet(x, z, 1.5) || inPit(x, z) || !open(x, z, 1.6) || inHall(x, z, 4) || clear(x, z, 2.2 * e) < 7.2 * e) continue; pine(x, z, e, k); built.push([x, z, 1.6]); }
  });
})();
