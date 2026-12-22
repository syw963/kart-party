// 눈산과 얼음 바다(설산 얼음 바다)의 땅 모양 · 바닥 그림 · 꾸미기. towndeco.js의 도구 상자(kit)를 받아 같은 방식으로 지음
//  코스 데이터: theme.terrain에 땅과 바다, theme.skins의 floor에 아래 바닥 이름, theme.town.ice에 무엇을 어디에 지을지 (track.js의 icesea 참고)
//  여기 있는 것은 모두 그림일 뿐이라 차와 부딪히지 않음 (부딪히는 것은 track.js의 벽뿐)
(function () {
  const TD = window.TownDeco; if (!TD) return;
  const { FLOORS, parts, art } = TD, { seeded, specks } = art, TAU = Math.PI * 2;
  const SLAB = 2.6; // 땅에서 높이 떠 있는 길판의 두께 (m)

  // ---------- 땅 모양 ----------
  // theme.terrain = {
  //   cell: 땅 그물의 한 칸(m), slope: 길에서 멀어질수록 낮아지는 가파르기(1m에 몇 m), plain: 들판의 높이,
  //   sea: [[x, z], ...] 바다의 둘레(코스 밖까지 넉넉히 두른 다각형). 바다 위의 길은 땅이 받치지 않고 떠 있음, shore: 둘레의 앞에서부터 몇 점까지가 물가(흰 선)인지,
  //   air: [[길 번호(-1 = 본 코스), s0, s1]] 땅이 받쳐 올리지 않는 구간(높이 떠서 지나가는 길 · 다리: 그 밑은 들판),
  //   shoulder: 길 양옆으로 길 높이 그대로 이어지는 땅의 너비(m, 없으면 0), flats: [[x, z, 높이, 반지름]] 평평하게 돋운 터(마을 자리),
  //   cuts: [[s0, s1, 바닥 높이, 반폭]] 본 코스 아래로 파인 골짜기(다리 밑 · 발사대 밑), peaks: [[x, z, 높이, 반지름]] 따로 솟은 봉우리 }
  //   grid: 이름을 주면 들판 · 바다 대신 정해진 땅 높이표를 씀 (TD.grids[이름] = { h(x, z): 높이, cap(x, z): 이보다 높으면 안 되는 자리(건물 안), tex: 땅 그림, tint: 그림 밖의 색 }, kmladeco.js)
  // 땅의 높이 = 길이 받쳐 올린 산비탈과 들판 가운데 높은 쪽. 다만 어느 길이든 그 둘레에서는 길바닥보다 늘 낮게 눌러서, 땅이 길을 뚫고 나오는 일이 없음
  TD.land = function* ({ THREE, T, th, world, addCut, canvasTex, box, lite }) {
    const q = th.terrain, Track = window.Track, cell = q.cell || 8, k2 = q.slope || 1, G = q.grid ? TD.grids[q.grid] : null, seaP = q.sea ? Track.poly(q.sea) : null, pd = {}, offSea = (x, z) => (seaP ? Track.polyDist(seaP, x, z, pd) : 1e3);
    const line = (a, b) => { const v = []; for (const e of [620, 330, 170, 90, 40]) v.push(a - 110 - e); for (let x = a - 110; x <= b + 110; x += cell) v.push(x); const m = v[v.length - 1]; for (const e of [40, 90, 170, 330, 620]) v.push(m + e); return v; }; // 코스 둘레는 촘촘히, 그 밖은 성기게
    const X = line(box[0], box[1]), Z = line(box[2], box[3]), nx = X.length, nz = Z.length, n = nx * nz, H = new Float32Array(n), cap = new Float32Array(n).fill(1e9), wet = new Float32Array(n);
    const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    const noise = (x, z) => { const a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b, e = u * u * (3 - 2 * u), f = v * v * (3 - 2 * v), p = hash(a, b), r = hash(a + 1, b), s = hash(a, b + 1), t = hash(a + 1, b + 1); return p + (r - p) * e + (s - p) * f + (p - r - s + t) * e * f; };
    const rough = new Float32Array(n);
    for (let j = 0; j < nz; j++) { yield; for (let i = 0; i < nx; i++) { // 바다까지의 거리 · 울퉁불퉁함 · 들판
      const k = j * nx + i, x = X[i], z = Z[j], d = offSea(x, z); wet[k] = d; rough[k] = noise(x / 34, z / 34) * 0.65 + noise(x / 13 + 9, z / 13) * 0.35;
      if (G) { H[k] = G.h(x, z); cap[k] = G.cap(x, z); continue; }
      H[k] = d < 0 ? Math.max(-14, -0.6 + d * 0.35) : Math.min(q.plain || 6, Math.max(0, d - 7) * 0.09) + rough[k] * Math.min(9, Math.max(0, d - 14) * 0.08);
    } }
    const span = (v, a, b) => { let lo = 0, hi = v.length - 1; while (lo < hi && v[lo] < a) lo++; while (hi > lo && v[hi] > b) hi--; return [lo, hi]; };
    const around = (x, z, r, f) => { const [i0, i1] = span(X, x - r, x + r), [j0, j1] = span(Z, z - r, z + r); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(X[i] - x, Z[j] - z); if (d < r) f(j * nx + i, d, X[i] - x, Z[j] - z); } };
    const lift = (x, z, y, w, sl = k2) => around(x, z, w + y / (sl * 0.7) + 4, (k, d) => { const e = Math.max(0, d - w), h = y - e * sl * (0.72 + rough[k] * 0.62) + Math.min(5, e * 0.12) * (rough[k] - 0.5) * 2 + Math.min(0, wet[k]) * 2.4; if (h > H[k]) H[k] = h; });
    const under = cell * 1.5 + 1, press = (x, z, y, w) => around(x, z, w + 95, (k, d) => { const c = y - 0.7 + Math.max(0, d - w - under) * 0.62; if (c < cap[k]) cap[k] = c; });
    for (const [x, z, y, r] of q.peaks || []) { yield; lift(x, z, y, r * 0.06, y / r); }
    for (const [x, z, y, r] of q.flats || []) { yield; lift(x, z, y, r); }
    const cutAt = (s) => (q.cuts || []).find((c) => s >= c[0] && s < c[1]), inAir = (C, s) => { const k = C === T ? -1 : T.links.indexOf(C); return (q.air || []).some((a) => a[0] === k && s >= a[1] && s < a[2]); };
    for (const C of [T, ...T.links]) for (let i = 0, m = 0; i < C.N; i += 3, m++) {
      if (!(m & 15)) yield;
      const x = C.xs[i], z = C.zs[i], w = Math.max(C.hl[i], C.hr[i]), y = Math.min(C.ys[i], C.ys[Math.min(C.N - 1, i + 3)]), c = C === T && cutAt(i * C.ds);
      if (c) { around(x, z, c[3] + 90, (k, d, dx, dz) => { const e = Math.hypot(dx * C.tx[i] + dz * C.tz[i], Math.max(0, Math.abs(dx * C.nx[i] + dz * C.nz[i]) - c[3])), h = c[2] + rough[k] * 5 + e * 3.2; if (h < cap[k]) cap[k] = h; }); continue; }
      if (C.gap && C.gap[i]) continue;
      press(x, z, y, w); if (offSea(x, z) > 0 && !(m & 1) && !inAir(C, i * C.ds)) lift(x, z, y - 0.9, w + 1.5 + (q.shoulder || 0));
    }
    for (const A of T.areas) for (const p of A.pts) press(p[0], p[1], A.C ? Track.stripY(A, p[0], p[1]) : A.y, 3); // 옆으로 난 홈
    for (let k = 0; k < n; k++) if (cap[k] < H[k]) H[k] = cap[k];

    // (x, z)의 땅 높이: 그려진 세모 그대로. 네모 한 칸은 높이 차가 작은 대각선으로 나눔
    const at = (v, x) => { let lo = 0, hi = v.length - 1; if (x <= v[0]) return 0; if (x >= v[hi]) return hi - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (v[m] <= x) lo = m; else hi = m; } return lo; };
    const slash = (a, b, c, d) => Math.abs(a - d) <= Math.abs(b - c);
    const h = (x, z) => { const i = at(X, x), j = at(Z, z), k = j * nx + i, u = Math.max(0, Math.min(1, (x - X[i]) / (X[i + 1] - X[i]))), v = Math.max(0, Math.min(1, (z - Z[j]) / (Z[j + 1] - Z[j]))), a = H[k], b = H[k + 1], c = H[k + nx], d = H[k + nx + 1];
      if (slash(a, b, c, d)) return u > v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u; return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); };
    // 길 옆면의 아래 끝: 땅이 가까우면 땅속까지 옹벽, 멀면(바다 위 · 골짜기 위) 길판 두께만큼
    const free = (x, y, z) => { const g = h(x, z); return y - Math.max(g, 0) > (g < 0 ? 5 : 15); }, foot = (p) => (free(p[0], p[1], p[2]) ? p[1] - SLAB : Math.max(-0.6, h(p[0], p[2]) - 1.2));

    // 그리기: 눈 덮인 완만한 곳은 밝게, 가파른 곳은 푸른 바위. 햇빛은 색에 미리 구워 넣음
    const hex = (s) => { const c = new THREE.Color(s); return [c.r, c.g, c.b]; }, [snow, shade, rock, rock2] = (q.colors || ['#e4edfb', '#c3d3ef', '#8296c4', '#6f83b4']).map(hex), sun = [0.431, 0.862, 0.287], pos = [], cols = [];
    const tp = [], tu = [], tc = [], B = G && G.box; // (땅 그림이 있는 코스: 그림 안쪽은 그림 × 햇빛)
    const tri = (a, b, c) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let ax = uy * vz - uz * vy, ay = uz * vx - ux * vz, az = ux * vy - uy * vx; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
      const r = hash(Math.round(a[0] + c[0]), Math.round(a[2] + b[2])), e = ay > 0.66 ? snow : ay > 0.48 ? shade : r < 0.5 ? rock : rock2, L = (0.66 + 0.4 * Math.max(0, ax * sun[0] + ay * sun[1] + az * sun[2])) * (0.97 + r * 0.06);
      if (G) { const x = (a[0] + b[0] + c[0]) / 3, z = (a[2] + b[2] + c[2]) / 3, w = G.tint(x, z, ay, r); if (x > B[0] && x < B[1] && z > B[2] && z < B[3]) { tp.push(...a, ...b, ...c); for (const p of [a, b, c]) tu.push((B[1] - p[0]) / (B[1] - B[0]), (p[2] - B[2]) / (B[3] - B[2])); for (let t = 0; t < 3; t++) tc.push(w[3] * L, w[4] * L, w[5] * L); } else { pos.push(...a, ...b, ...c); for (let t = 0; t < 3; t++) cols.push(w[0] * L, w[1] * L, w[2] * L); } return; }
      pos.push(...a, ...b, ...c); for (let t = 0; t < 3; t++) cols.push(Math.min(1, e[0] * L), Math.min(1, e[1] * L), Math.min(1, e[2] * L));
    };
    for (let j = 0; j + 1 < nz; j++) { yield; for (let i = 0; i + 1 < nx; i++) {
      const k = j * nx + i, a = H[k], b = H[k + 1], c = H[k + nx], d = H[k + nx + 1]; if (Math.max(a, b, c, d) < -0.3) continue; // (바닷속은 안 그림)
      const A = [X[i], a, Z[j]], B = [X[i + 1], b, Z[j]], C = [X[i], c, Z[j + 1]], D = [X[i + 1], d, Z[j + 1]];
      if (slash(a, b, c, d)) { tri(A, D, B); tri(A, C, D); } else { tri(A, C, B); tri(B, C, D); }
    } }
    yield* addCut('land', new THREE.MeshBasicMaterial({ vertexColors: true }), { position: [pos, 3], color: [cols, 3] }, 1600);

    if (G) { const map = G.tex(canvasTex, lite); yield; yield* addCut('land', new THREE.MeshBasicMaterial({ map, vertexColors: true }), { position: [tp, 3], uv: [tu, 2], color: [tc, 3] }, 1600); return { h, foot, free, SLAB, wet: () => false }; }

    // 바다: 짙은 파랑 위에 물결 몇 줄
    const tex = canvasTex(512, 512, (c, m) => { const r = seeded(611); c.fillStyle = q.water || '#2f6bb1'; c.fillRect(0, 0, m, m); for (let e = 0; e < 26; e++) { c.fillStyle = e % 2 ? 'rgba(70,132,204,.22)' : 'rgba(22,74,140,.2)'; c.beginPath(); c.ellipse(r() * m, r() * m, 30 + r() * 70, 8 + r() * 16, 0, 0, TAU); c.fill(); }
      c.strokeStyle = '#7fb0e6'; c.lineWidth = 3; c.lineJoin = 'round'; for (let e = 0; e < 9; e++) { const x = 30 + r() * (m - 130), y = 20 + r() * (m - 40); c.beginPath(); for (let t = 0; t <= 4; t++) c.lineTo(x + t * 15, y + (t % 2 ? -5 : 4)); c.stroke(); } });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(30, 30);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshBasicMaterial({ map: tex })); w.rotation.x = -Math.PI / 2; w.position.set((box[0] + box[1]) / 2, 0, (box[2] + box[3]) / 2); w.name = 'ground'; world.add(w);
    // 물가의 흰 선
    const fp = [], S = q.sea.slice(0, q.shore || 0), side = (i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    for (let i = 0; i + 1 < S.length; i++) { const a = S[i], b = S[i + 1], u = side(i), v = side(i + 1), P = (p, m, e) => [p[0] + m[0] * e, 0.35, p[1] + m[1] * e], c = [P(a, u, 4.5), P(a, u, -4.5), P(b, v, 4.5), P(b, v, -4.5)]; for (const e of [0, 1, 2, 1, 3, 2]) fp.push(...c[e]); }
    if (fp.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#eef6ff', side: THREE.DoubleSide })); m.name = 'river'; world.add(m); }
    return { h, foot, free, SLAB, wet: (x, z) => offSea(x, z) < 0 };
  };

  // ---------- 바닥 그림 (n = 512px, w m × l m) ----------
  const flecks = (c, n, rnd, count, colors, r0, r1) => { for (let i = 0; i < count; i++) { c.fillStyle = colors[(rnd() * colors.length) | 0]; const r = r0 + rnd() * (r1 - r0); c.fillRect(rnd() * (n - r), rnd() * (n - r), r, r); } };
  const crack = (c, rnd, x, y, len, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); let a = rnd() * TAU; for (let k = 0; k < 4; k++) { a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * len / 4; y += Math.sin(a) * len / 4; c.lineTo(x, y); if (k === 1) { c.lineTo(x + Math.cos(a + 1) * len / 5, y + Math.sin(a + 1) * len / 5); c.moveTo(x, y); } } c.stroke(); };
  const ice = (c, n, sd, base, tones, line) => { const rnd = seeded(sd); c.fillStyle = base; c.fillRect(0, 0, n, n); for (let k = 0; k < 14; k++) { c.fillStyle = tones[k % tones.length]; c.beginPath(); const x = 60 + rnd() * (n - 120), y = 60 + rnd() * (n - 120); for (let e = 0; e < 6; e++) { const a = e / 6 * TAU, r = 22 + rnd() * 38; c.lineTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r); } c.fill(); } for (let k = 0; k < 9; k++) crack(c, rnd, 70 + rnd() * (n - 140), 70 + rnd() * (n - 140), 70 + rnd() * 60, line, 2.5); return rnd; };
  Object.assign(FLOORS, {
    isnow: { w: 26, l: 26, draw(c, n) { // 눈길: 흰 눈 + 바퀴 자국 + 가로 물결 (달릴 때 땅이 지나가는 게 보이게)
      const rnd = seeded(601), m = n / 26; c.fillStyle = '#f7faff'; c.fillRect(0, 0, n, n);
      for (let k = 0; k < 13; k++) { c.fillStyle = k % 2 ? '#edf3fc' : '#e6eefa'; const x = rnd() * n * 0.7, y = (k + 0.3) * n / 13; c.beginPath(); c.ellipse(x + 40, y, 46 + rnd() * 60, 5 + rnd() * 5, 0, 0, TAU); c.fill(); }
      for (const x of [-7.2, -4.6, 4.6, 7.2]) { c.fillStyle = 'rgba(176,198,232,.34)'; c.fillRect(n / 2 + (x - 0.42) * m, 0, 0.84 * m, n); for (let k = 0; k < 26; k++) { c.fillStyle = 'rgba(140,168,214,.32)'; c.fillRect(n / 2 + (x - 0.42) * m, (k + 0.2) * n / 26, 0.84 * m, 5); } }
      flecks(c, n, rnd, 900, ['#ffffff', '#dbe6f7', '#e9f0fb'], 1, 4);
    } },
    iice: { w: 24, l: 24, draw(c, n) { const rnd = ice(c, n, 607, '#7fe2f7', ['#92e9fb', '#70d8f1', '#a3effd'], 'rgba(244,254,255,.85)'); for (let k = 0; k < 16; k++) { c.fillStyle = 'rgba(240,253,255,.5)'; const x = rnd() * (n - 60), y = rnd() * (n - 30); c.save(); c.translate(x, y); c.rotate(-0.5); c.fillRect(0, 0, 26 + rnd() * 34, 3); c.restore(); } } }, // 얼음길
    icave: { w: 24, l: 24, draw(c, n) { ice(c, n, 621, '#35c4dd', ['#45cee5', '#2cb7d1', '#5ad9ec'], 'rgba(214,250,255,.7)'); c.fillStyle = 'rgba(200,248,255,.28)'; c.fillRect(n * 0.42, 0, n * 0.16, n); } }, // 동굴 바닥: 짙은 청록 + 가운데에 비친 빛
    iglass: { w: 16, l: 16, draw(c, n) { ice(c, n, 613, '#2f9ae8', ['#3aa5f0', '#268ddb', '#4bb0f5'], 'rgba(235,248,255,.95)'); const rnd = seeded(617); for (let k = 0; k < 5; k++) crack(c, rnd, 90 + rnd() * (n - 180), 90 + rnd() * (n - 180), 130, 'rgba(200,232,255,.9)', 4); } }, // 유리 얼음
    iwood: { w: 14, l: 12, draw(c, n) { // 나무다리: 가로로 깐 굵은 널
      const rnd = seeded(619), R = 8, h = n / R; for (let r = 0; r < R; r++) { c.fillStyle = r % 2 ? '#dfa468' : '#cf9152'; c.fillRect(0, r * h, n, h); c.fillStyle = 'rgba(96,56,24,.75)'; c.fillRect(0, r * h, n, 5); for (let e = 0; e < 4; e++) { c.fillStyle = 'rgba(120,72,32,.22)'; c.fillRect(rnd() * n * 0.6, r * h + 10 + rnd() * (h - 16), n * 0.35, 3); } for (const x of [0.08, 0.92]) { c.fillStyle = '#7a4f2b'; c.beginPath(); c.arc(x * n, (r + 0.5) * h, 6, 0, TAU); c.fill(); } }
      for (let k = 0; k < 7; k++) { c.fillStyle = 'rgba(248,252,255,.7)'; c.beginPath(); c.ellipse((rnd() < 0.5 ? 0.06 + rnd() * 0.12 : 0.82 + rnd() * 0.12) * n, rnd() * n, 18 + rnd() * 26, 7 + rnd() * 8, 0, 0, TAU); c.fill(); } specks(c, n, rnd, 400, 3);
    } },
  });

  // ---------- 짓기 ----------
  parts.push(function* (kit) { // (yield: 여기서 쉬었다 가도 됨)
    const { THREE, T, th, tw, world, Track, C, dim, frame, at, half, look, clear, plate, spinners, built, land, lite } = kit, q = tw.ice; if (!q || !land) return;
    const rnd = seeded(6151), o = {}, W0 = frame(0, 0, 0, 0), G0 = W0.glow(), roads = [T, ...T.links], ICE = '#8fe3f6', DEEP = '#2aa6cf', WHITE = '#f4faff', HOOP = '#b79af0';
    const surf = (k, s) => { for (const r of th.skinAt || []) if (r[0] === k && s >= r[1] && s < r[2]) return r[3]; return 'snow'; };
    const gap = (x, z) => { let g = 1e9; for (const R of roads) { Track.locate(R, x, z, null, 0, o); if (!o.end) g = Math.min(g, Math.abs(o.d) - Math.max(R.hl[o.i], R.hr[o.i])); } return g; }; // 가장 가까운 길 끝까지
    // 나무 · 장식이 설 땅: 바다 · 가파른 비탈 · 봉우리 꼭대기는 비움
    built.ground = (x, z) => { const y = land.h(x, z); if (y < 0.6 || land.wet(x, z)) return null; for (const [a, b] of [[4, 0], [0, 4], [-4, 0], [0, -4]]) if (Math.abs(land.h(x + a, z + b) - y) > 4.4) return null; return y - 0.25; };
    const sweep = (F, pts, w, n, color, tone) => { // 점들을 따라가는 둥근 관: pts = [[x, y, z], ...], w = 굵기(또는 0~1 자리마다 굵기를 주는 함수). 관의 단면은 (진행 방향에 수직인) 둥근 고리. tone: 위를 보는 정도(-1~1)로 색을 정함 (스스로 밝은 통에 그릴 때의 음영)
      let last = null; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], r = typeof w === 'number' ? w : w(i / (pts.length - 1)); let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; let ux = -tz, uz = tx; const m = Math.hypot(ux, uz) || 1; ux /= m; uz /= m; if (last && last.ux * ux + last.uz * uz < 0) { ux = -ux; uz = -uz; } const vx = ty * uz, vy = tz * ux - tx * uz, vz = -ty * ux, ring = [];
        for (let j = 0; j < n; j++) { const e = j / n * TAU, c = Math.cos(e) * r, s = Math.sin(e) * r; ring.push([pts[i][0] + ux * c + vx * s, pts[i][1] + vy * s, pts[i][2] + uz * c + vz * s]); }
        if (last) for (let j = 0; j < n; j++) { const j1 = (j + 1) % n; F.face(last.ring[j], last.ring[j1], ring[j1], ring[j], tone ? tone(vy * Math.sin((j + 0.5) / n * TAU)) : color); }
        last = { ring, ux, uz }; } };

    // ----- 떠 있는 길판의 밑면 · 고드름 · 바다에서 올라온 얼음 기둥 -----
    const icicle = (F, x, y, z, r, l, c) => { const p = (a) => [x + Math.sin(a) * r, y, z + Math.cos(a) * r], v = [p(0), p(2.1), p(4.2)], e = [x, y - l, z]; for (let k = 0; k < 3; k++) F.tri(v[(k + 1) % 3], v[k], e, C(c), C(c), C(WHITE)); };
    for (let k = -1; k < T.links.length; k++) { const R = roads[k + 1]; let since = 20;
      for (let s = 0; s + 4 <= R.len; s += 4) {
        if (!(s & 63)) yield; const i = Math.round(s / R.ds), j = Math.min(R.N - 1, Math.round((s + 4) / R.ds)); if (R.gap && (R.gap[i] || R.gap[j])) { since = 20; continue; } const m = at(k, s, 0); if (!land.free(m.x, m.y, m.z)) { since = 20; continue; }
        const E = (t, sg) => { const p = at(k, t, sg * (half(k, t, sg) + 0.6)); return [p.x, p.y - SLAB, p.z]; }, a = E(s, 1), b = E(s, -1), c = E(s + 4, -1), d = E(s + 4, 1), kind = surf(k, s), under = { ice: '#5cc4e4', cave: '#3aa9cc', glass: '#2c7fc4', wood: '#8a5a33', ramp: '#5b6784' }[kind] || '#b3c6e8';
        W0.face(a, b, c, d, under);
        if (kind === 'wood' || kind === 'ramp') { since = 20; continue; }
        if (!lite) for (const [p, t] of [[a, d], [b, c]]) for (let e = 0; e < 2; e++) { const f = (e + rnd()) / 2; icicle(W0.fine(), p[0] + (t[0] - p[0]) * f, p[1] + 0.05, p[2] + (t[2] - p[2]) * f, 0.16 + rnd() * 0.2, 0.7 + rnd() * rnd() * 3.2, kind === 'snow' ? '#c9dcf4' : ICE); }
        if ((since += 4) < 44) continue; const g = land.h(m.x, m.z), top = m.y - SLAB, tall = top - Math.max(0, g); if (tall < 3) continue; since = 0;
        const wide = Math.min(half(k, s, 1), half(k, s, -1)) * 0.8, r = Math.min(3.4, 1.6 + tall * 0.03); // 얼음 기둥: 위아래가 넓고 가운데가 잘록함
        frame(m.x, 0, m.z, s).lathe(0, 0, [[r * 1.9, Math.min(g, 0) - 0.4, '#4d9fd0'], [r * 1.25, Math.max(0, g) + tall * 0.16, '#66bfe2'], [r, Math.max(0, g) + tall * 0.5, ICE], [r * 1.15, top - Math.min(9, tall * 0.3), '#a9ecfa'], [Math.max(r * 1.5, wide), top + 0.1, '#d3f6fd']], lite ? 6 : 8, ICE);
      } }

    // ----- 나무다리: 땅(바다)까지 내려가는 기둥과 가로대 q.bridges = [[길 번호, s0, s1, 간격]] -----
    for (const [k, s0, s1, step] of q.bridges || []) { let last = null; for (let s = s0; s <= s1 + 0.1; s += step) { yield; const m = at(k, s, 0), L = at(k, s, half(k, s, 1) + 0.2), R = at(k, s, -half(k, s, -1) - 0.2), F = frame(m.x, 0, m.z, m.yaw), wl = half(k, s, 1) + 0.2, wr = half(k, s, -1) + 0.2, g = Math.max(-1, Math.min(land.h(L.x, L.z), land.h(R.x, R.z)) - 0.5), top = m.y - 0.9, w = 1.15;
      for (const a of [wl, -wr]) { F.box(a, g, 0, w, top - g + 1.6, w, '#a06a3b', { g: 0.72 }); F.box(a, top + 1.4, 0, w + 0.3, 0.5, w + 0.3, WHITE); }
      F.box((wl - wr) / 2, top - 1.3, 0, wl + wr + 1.6, 1, 0.9, '#8a5a33', { under: true });
      for (let y = top - 13; y > g + 5; y -= 13) { F.box((wl - wr) / 2, y, 0, wl + wr, 0.7, 0.6, '#8a5a33', { under: true }); const t = y + 12.2; F.two([wl, y + 0.5, 0.35], [wl, y + 1.3, 0.35], [-wr, t, 0.35], [-wr, t - 0.8, 0.35], '#96643a'); }
      if (last) for (const sg of [1, -1]) { const p = last[sg > 0 ? 0 : 1], r = sg > 0 ? L : R; W0.two([p.x, last[2] - 0.6, p.z], [r.x, top - 0.6, r.z], [r.x, top + 0.3, r.z], [p.x, last[2] + 0.3, p.z], '#8a5a33'); if (top - g > 24) for (let y = 13; y < top - g - 6; y += 26) W0.two([p.x, last[2] - y - 12, p.z], [r.x, top - y, r.z], [r.x, top - y + 0.8, r.z], [p.x, last[2] - y - 11.2, p.z], '#96643a'); }
      last = [L, R, top]; } }

    // ----- 얼음 동굴: 울퉁불퉁한 청록 얼음벽 q.cave = [s0, s1, 높이] -----
    if (q.cave) { const [s0, s1, h] = q.cave, M = lite ? 8 : 12, step = 5, n = Math.round((s1 - s0) / step), jag = (i, j) => { const v = Math.sin(i * 12.99 + j * 78.23) * 43758.5; return (v - Math.floor(v)) * (j && j < M ? 1.5 : 0.5); };
      const P = (i, j, e = 0) => { const s = s0 + i * step, a = j / M * Math.PI, c = Math.cos(a), g = e + jag(i, j), w = half(-1, s, c >= 0 ? 1 : -1) + 0.9 + g, p = at(-1, s, c * w); return [p.x, p.y - 0.4 + Math.pow(Math.sin(a), 0.86) * (h + g), p.z]; }, mp = [];
      const wall = ['#1593b4', '#1fa9c8', '#37c1dc', '#62d8ec', '#93ecf8', '#b9f6fd'].map(C); // 아래는 짙고 위로 갈수록 빛이 비침
      for (let i = 0; i < n; i++) { yield; for (let j = 0; j < M; j++) { const a = P(i, j), b = P(i, j + 1), c = P(i + 1, j), d = P(i + 1, j + 1), t = (u, f) => { const k = (1 - Math.abs(u / M * 2 - 1)) * 5, m = Math.min(4, k | 0); return wall[m].map((v, e) => (v + (wall[m + 1][e] - v) * (k - m)) * f); }, f = 0.9 + ((i * 7 + j * 3) % 5) * 0.035; G0.tri(a, c, d, t(j, f), t(j, f), t(j + 1, f)); G0.tri(a, d, b, t(j, f * 0.95), t(j + 1, f * 0.95), t(j + 1, f * 0.95)); // 안쪽 면만 그림: 밖에서 보면 비쳐서 3D 중계가 안을 볼 수 있음
          const A = P(i, j, 0.5), B = P(i, j + 1, 0.5), D = P(i + 1, j, 0.5), E = P(i + 1, j + 1, 0.5); mp.push(...A, ...B, ...D, ...B, ...E, ...D); }
        if (i % 2 && !lite) for (let e = 0; e < 3; e++) { const p = P(i + rnd() * 0.9, Math.round(M * (0.3 + rnd() * 0.4)), -0.2); icicle(G0, p[0], p[1], p[2], 0.24 + rnd() * 0.26, 0.9 + rnd() * 1.7, '#8fe6f5'); } }
      for (const i of [0, n]) { const pts = []; for (let j = 0; j <= M; j++) pts.push(P(i, j, 0.5)); sweep(G0, pts, 1.15, 7, WHITE, (u) => (u > 0.45 ? WHITE : u > -0.2 ? '#cdf2fb' : '#93def0')); for (let j = 2; j < M - 1; j++) { const p = P(i, j, -0.5); icicle(G0, p[0], p[1], p[2], 0.34, 1 + rnd() * 1.3, ICE); } } // 두꺼운 어귀 + 고드름
      { const s = s1 + 1.5, R0 = -half(-1, s, -1), wd = half(-1, s, 1) - R0, N = 10; for (let r = 0; r < 2; r++) for (let j = 0; j < N; j++) { const Z = (u, f) => { const p = at(-1, s + f * 2, R0 + wd * u / N); return [p.x, p.y + 0.07, p.z]; }; G0.face(Z(j + 1, r), Z(j, r), Z(j, r + 1), Z(j + 1, r + 1), (j + r) % 2 ? '#7d63d8' : WHITE); } } // 나가는 곳의 보라 · 흰 바둑판 줄
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#79d9f3', transparent: true, opacity: 0.5, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false })); m.name = 'shafts'; world.add(m); }

    // ----- 얼음 고래의 뼈 q.hoops = [s, ...] : 길을 넘는 연보라 갈비뼈. 40m 안쪽으로 이어진 것끼리는 등뼈로 이음 -----
    { const M = lite ? 10 : 16, H = 10.5, BONE = '#e6defc', LOW = C('#a893dc'), TOP = C('#f3eeff'), tone = (u) => LOW.map((v, e) => v + (TOP[e] - v) * (0.55 + 0.45 * u)), rib = (s) => { const pts = []; for (let j = 0; j <= M; j++) { const a = j / M * Math.PI, c = Math.cos(a), p = at(-1, s + Math.sin(a) * 2.4, c * (half(-1, s, c >= 0 ? 1 : -1) + 1.5)); pts.push([p.x, p.y - 0.8 + Math.pow(Math.sin(a), 0.8) * H, p.z]); } return pts; };
      const hs = q.hoops || []; for (let i = 0; i < hs.length; i++) { yield; const pts = rib(hs[i]); sweep(G0, pts, (u) => 0.62 + 0.55 * Math.abs(Math.cos(u * Math.PI)), 8, BONE, tone); for (const j of [0, M]) G0.sub(pts[j][0], pts[j][1], pts[j][2]).lathe(0, 0, [[1.5, -1.6, '#b7a4e6'], [1.75, 0.5, '#d3c6f6'], [1, 1.9, '#ece5fd']], 7, BONE);
        const nx = hs[i + 1], last = !(nx - hs[i] < 40), s1 = last ? hs[i] + 9 : nx; for (let s = hs[i] - (hs[i] - (hs[i - 1] || -99) < 40 ? 0 : 9); s < s1; s += 4.5) { const u = Math.min(s1, s + 4.5), a = at(-1, s, 0), b = at(-1, u, 0), F = frame(a.x, a.y + H - 0.4, a.z, a.yaw); sweep(G0, [[a.x, a.y + H, a.z], [b.x, b.y + H, b.z]], 0.8, 7, BONE, tone); F.glow().lathe(0, 0, [[0.7, -1.1], [1.35, -0.3, '#b7a4e6'], [1.35, 0.5, '#d9cdf8'], [0.6, 1.3], [0.3, 2.1, '#f3eeff'], [0, 2.8, '#ffffff']], 7, '#a893dc'); } } }

    // ----- 얼음성 q.castle = [x, z, 방향, 크기] (앞(f+)이 길을 봄) -----
    if (q.castle) { const [x, z, ry, k] = q.castle, y = land.h(x, z) - 0.5, F = frame(x, y, z, ry), A = '#bfe9f8', B = '#9ed8ef', ROOF = '#8f7be0', ROOF2 = '#6f86dc';
      const tower = (a, f, r, h, roof) => { F.lathe(a * k, f * k, [[r * 1.18 * k, -9, B], [r * 1.1 * k, 1.5 * k, B], [r * k, 2 * k, A], [r * 0.94 * k, h * k, WHITE], [r * 1.24 * k, (h + 0.9) * k, WHITE], [r * 1.24 * k, (h + 1.9) * k, WHITE]], 10, A); F.lathe(a * k, f * k, [[r * 1.42 * k, (h + 1.7) * k, dim(roof, 0.8)], [r * 0.6 * k, (h + 1.7 + r * 1.7) * k, roof], [0, (h + 1.7 + r * 3.3) * k, WHITE]], 10, roof); const S = F.fine(); for (let e = 0; e < 3; e++) S.box(a * k, h * (0.35 + e * 0.2) * k, (f + r * 0.97) * k, 0.7 * k, 1.5 * k, 0.3 * k, '#4f78c8'); };
      const wall = (a0, f0, a1, f1, h) => { const w = Math.hypot(a1 - a0, f1 - f0), G = F.sub((a0 + a1) / 2 * k, 0, (f0 + f1) / 2 * k, Math.atan2(-(f1 - f0), a1 - a0)); G.box(0, -9, 0, w * k, (h * k) + 9, 1.8 * k, A, { top: WHITE }); for (let e = 0; e < Math.floor(w / 2.2); e++) G.box((-w / 2 + 1.2 + e * 2.2) * k, h * k, 0.5 * k, 1.1 * k, 1.2 * k, 0.9 * k, WHITE); };
      yield; for (const [a0, f0, a1, f1] of [[-17, 12, 17, 12], [17, 12, 17, -12], [17, -12, -17, -12], [-17, -12, -17, 12]]) wall(a0, f0, a1, f1, 7);
      F.box(0, -9, 0, 17 * k, 9 + 15 * k, 13 * k, B, { top: WHITE }); F.box(0, 15 * k, 0, 11 * k, 7 * k, 8.5 * k, A, { top: WHITE }); for (let e = 0; e < 7; e++) F.box((-7.6 + e * 2.53) * k, 15 * k, 6 * k, 1.3 * k, 1.3 * k, 0.9 * k, WHITE);
      for (const [a, f, r, h, c] of [[-17, 12, 3, 12, ROOF2], [17, 12, 3, 12, ROOF2], [-17, -12, 3, 15, ROOF], [17, -12, 3, 15, ROOF], [-4.6, 12.6, 2.1, 10, ROOF], [4.6, 12.6, 2.1, 10, ROOF], [-7.6, 5.6, 2, 20, ROOF2], [7.6, 5.6, 2, 20, ROOF2], [0, -1.5, 3.4, 27, ROOF]]) { yield; tower(a, f, r, h, c); }
      F.sub(0, 0, 13.1 * k).arch(0, -0.4, 0, 5.4 * k, 6.4 * k, '#35589f', '#4f78c8'); F.sub(0, 0, 6.6 * k).arch(0, 7.8 * k, 0, 3.6 * k, 5 * k, '#4f78c8', '#7fb4f0');
      for (const [a, f, h] of [[-17, 12, 24], [17, 12, 24], [0, -1.5, 42]]) { F.lathe(a * k, f * k, [[0.12 * k, (h - 3) * k], [0.1 * k, (h + 3.4) * k]], 5, WHITE); F.two([a * k, (h + 1.4) * k, f * k], [(a + 4) * k, (h + 2.1) * k, (f + 0.7) * k], [(a + 4) * k, (h + 2.5) * k, (f + 0.7) * k], [a * k, (h + 3.3) * k, f * k], HOOP); }
      built.push([x, z, 24 * k]); }

    // ----- 발사대 옆의 빨간 헬리콥터 q.heli = [x, 높이, z, 방향] -----
    if (q.heli) { const [x, y, z, ry] = q.heli, F = frame(x, y, z, ry), RED = '#dc3b35', DARK = '#34466b', E = (f, h, rx, ry2, rz, color, glass) => { const N = 10, M = 6, P = (u, v) => { const a = u / N * TAU, b = v / M * Math.PI; return [Math.sin(b) * Math.cos(a) * rx, h - Math.cos(b) * ry2, f + Math.sin(b) * Math.sin(a) * rz]; }; for (let u = 0; u < N; u++) for (let v = 0; v < M; v++) { const p = P(u + 0.5, v + 0.5), c = glass && p[2] > f + rz * 0.34 && p[1] > h - ry2 * 0.25 ? '#bfe9fb' : color, a = P(u, v), b = P(u + 1, v), d = P(u + 1, v + 1), e = P(u, v + 1); F.tri(a, d, b, C(c)); F.tri(a, e, d, C(c)); } };
      E(0, 0, 1.7, 1.8, 2.9, RED, true); F.box(0, -0.1, -4.6, 0.55, 0.6, 5.2, RED, { under: true }); F.box(0, 0, -7.2, 0.3, 2.2, 1.1, '#b72d2a', { under: true }); F.box(0, 1.6, 0, 0.35, 0.9, 0.35, DARK); F.box(0, -0.35, 0, 3.46, 0.35, 3.4, WHITE);
      for (const sg of [1, -1]) { F.box(sg * 1.25, -2.6, 0.1, 0.18, 0.18, 4.8, DARK, { under: true }); for (const f of [-1, 1.2]) F.box(sg * 1.15, -2.5, f, 0.14, 1.3, 0.14, DARK); }
      const blade = (R, w, n) => { const p = [], c = [], g = new THREE.BufferGeometry(); for (let e = 0; e < n; e++) { const a = e / n * TAU, dx = Math.cos(a), dy = Math.sin(a), v = [[0, w], [0, -w], [R, -w], [R, w]].map(([r, s]) => [dx * r - dy * s, dy * r + dx * s, 0]); for (const t of [0, 1, 2, 0, 2, 3]) { p.push(...v[t]); const h = C(t > 1 ? '#5b6d94' : DARK); c.push(h[0], h[1], h[2]); } } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); };
      const top = blade(6.4, 0.24, 4), tail = blade(1.3, 0.14, 4), tp = F.pt([0, 2.55, 0]), bp = F.pt([0.3, 1.4, -7.3]);
      top.position.set(tp[0], tp[1], tp[2]); top.rotation.x = -Math.PI / 2; top.userData.w = 17; tail.position.set(bp[0], bp[1], bp[2]); tail.rotation.order = 'YXZ'; tail.rotation.y = ry + Math.PI / 2; tail.userData.w = 23; for (const m of [top, tail]) { m.name = 'mover'; world.add(m); spinners.push(m); } } // (제자리에서 z축으로 돎: game.js의 spinners)

    // ----- 길바닥 화살표 q.arrows = [[길 번호, s0, s1, 간격, 색]] -----
    for (const [k, s0, s1, step, color] of q.arrows || []) for (let s = s0; s <= s1; s += step) { yield; const R = roads[k + 1], P = (f, d) => { const p = at(k, s + f, d); return [p.x, p.y + 0.075, p.z]; }, c = C(color), i = Math.round(s / R.ds); if (R.gap && R.gap[i]) continue;
      for (let f = -4; f < 1; f++) G0.face(P(f, 0.55), P(f, -0.55), P(f + 1, -0.55), P(f + 1, 0.55), c); for (let f = 0; f < 4; f++) { const a = 1.9 * (1 - f / 4), b = 1.9 * (1 - (f + 1) / 4); if (b > 0.01) G0.face(P(1 + f, a), P(1 + f, -a), P(2 + f, -b), P(2 + f, b), c); else G0.tri(P(1 + f, a), P(1 + f, -a), P(2 + f, 0), c); } }

    // ----- 바다에 떠다니는 얼음 조각 · 눈사람 -----
    yield; if (q.floes) { const [x0, x1, z0, z1, n] = q.floes; for (let e = 0, m = 0; e < n * 8 && m < n; e++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), r = 3 + rnd() * 7; if (!land.wet(x, z) || land.h(x, z) > -3 || gap(x, z) < r + 5) continue; m++; const F = frame(x, 0, z, rnd() * 6), N = 7, R = Array.from({ length: N }, () => r * (0.75 + rnd() * 0.4)), h = 0.5 + rnd() * 0.8, P = (j, y, f) => { const a = j / N * TAU, w = R[j % N] * f; return [Math.sin(a) * w, y, Math.cos(a) * w]; }; for (let j = 0; j < N; j++) { F.face(P(j, -0.3, 1.06), P(j + 1, -0.3, 1.06), P(j + 1, h, 1), P(j, h, 1), DEEP, ICE); F.tri(P(j, h, 1), P(j + 1, h, 1), [0, h + 0.1, 0], C(WHITE)); } if (r > 7) F.lathe(r * 0.2, 0, [[r * 0.42, h], [r * 0.26, h + r * 0.4], [0, h + r * 0.75]], 5, '#d3f0fb'); } }
    for (const [k, s, off, sc = 1] of q.snowmen || []) { const sg = off > 0 ? 1 : -1, p = at(k, s, off + sg * half(k, s, sg)), g = land.h(p.x, p.z), F = frame(p.x, Math.max(g, p.y - 1.4), p.z, look(p.yaw, sg)); const ball = (y, r) => F.lathe(0, 0, [[0, y - r], [r * 0.7, y - r * 0.7], [r, y], [r * 0.7, y + r * 0.7], [0, y + r]], 9, WHITE); ball(0.9 * sc, 1.15 * sc); ball(2.45 * sc, 0.82 * sc); ball(3.6 * sc, 0.58 * sc); F.box(0, 4.02 * sc, 0, 1.1 * sc, 0.12 * sc, 1.1 * sc, '#34466b'); F.box(0, 4.1 * sc, 0, 0.72 * sc, 0.7 * sc, 0.72 * sc, '#34466b'); F.box(0, 2.95 * sc, 0, 1.3 * sc, 0.3 * sc, 1.3 * sc, '#dc3b35'); F.box(0, 3.55 * sc, 0.75 * sc, 0.16 * sc, 0.16 * sc, 0.6 * sc, '#ff8a2a'); for (const e of [-1, 1]) F.box(e * 0.2 * sc, 3.72 * sc, 0.53 * sc, 0.12 * sc, 0.12 * sc, 0.1 * sc, '#20222b'); }

    // ----- 이름판 q.signs = [[길 번호, s, 길 끝에서 거리(+ 왼쪽, 0 = 길 위), 높이, 글자, 바탕색, 너비]] -----
    for (const [k, s, off, h, text, bg, w] of q.signs || []) { const sg = off > 0 ? 1 : -1, p = off ? at(k, s, off + sg * half(k, s, sg)) : at(k, s, 0), F = frame(p.x, p.y, p.z, p.yaw + Math.PI); plate(F, 0, h, 0.12, text, bg, 0, w); F.box(0, h - w / 8 - 0.25, -0.12, w + 0.5, w / 4 + 0.5, 0.3, '#ffffff', { g: 1, under: true }); if (off) for (const e of [-1, 1]) F.box(e * w * 0.36, -SLAB, -0.1, 0.4, h + SLAB - w / 8, 0.4, '#34466b'); }
    void clear; void Track; void dim; void TAU;
  });

  // ---------- 길가 꾸미기: 울타리 · 바위벽 · 산장 마을 · 펭귄 · 이글루 (town.ice의 아래 칸들) ----------
  // 광고판 울타리의 그림 여덟 장 (한 장 512 × 192px). 모두 이 게임에서 지어낸 이름
  const ADS = [['설산 그랑프리', '#2468d8', '#ffffff', '❄'], ['달려라 펭귄!', '#ffc93c', '#22305c', '🐧'], ['따끈 코코아', '#d8433b', '#fff3dc', '☕'], ['빙글빙글 빙판', '#7a55d6', '#ffffff', '🌀'], ['눈꽃 타이어', '#23a06b', '#ffffff', '❄'], ['카트 파티', '#ff7f2a', '#ffffff', '🏁'], ['얼음 붕어빵', '#28b4dc', '#ffffff', '🐟'], ['대점프 주의!', '#22305c', '#ffd23a', '⛷']];
  const adsArt = (c) => { c.textAlign = 'center'; c.textBaseline = 'middle'; ADS.forEach(([text, bg, fg, mark], i) => { const x = (i % 2) * 512, y = (i >> 1) * 192, rnd = seeded(640 + i); c.save(); c.beginPath(); c.rect(x, y, 512, 192); c.clip(); c.fillStyle = bg; c.fillRect(x, y, 512, 192);
    c.fillStyle = 'rgba(255,255,255,.14)'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + rnd() * 512, y + rnd() * 192, 18 + rnd() * 46, 0, TAU); c.fill(); } c.fillStyle = 'rgba(0,0,0,.12)'; c.beginPath(); c.moveTo(x, y + 192); c.lineTo(x, y + 150); c.lineTo(x + 512, y + 112); c.lineTo(x + 512, y + 192); c.fill();
    c.fillStyle = fg; c.font = '92px sans-serif'; c.fillText(mark, x + 74, y + 100); c.font = '900 62px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif'; c.fillText(text, x + 312, y + 100, 368); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 10; c.strokeRect(x + 5, y + 5, 502, 182); c.restore(); }); };

  parts.push(function* (kit) {
    const { THREE, T, tw, world, Track, C, dim, frame, at, half, look, clear, built, land, lite, addCut, canvasTex } = kit, q = tw.ice; if (!q || !land) return;
    const rnd = seeded(7207), o = {}, pd = {}, W0 = frame(0, 0, 0, 0), roads = [T, ...T.links], WHITE = '#f4faff', LOG = '#b9773f', SHADE = '#c9d8f0';
    const edge = (k, s, sg, e) => at(k, s, sg * (half(k, s, sg) + e));
    const gap = (x, z) => { let g = 1e9; for (const R of roads) { Track.locate(R, x, z, null, 0, o); if (!o.end) g = Math.min(g, Math.abs(o.d) - Math.max(R.hl[o.i], R.hr[o.i])); } for (const A of T.areas) g = Math.min(g, Track.polyDist(A, x, z, pd)); return g; }; // 가장 가까운 길 끝까지 (층은 안 가림)
    const open = (k, x, z, y) => { for (const R of roads) { if (R === roads[k + 1]) continue; Track.locate(R, x, z, null, 0, o); if (!o.end && Math.abs(o.d) < Math.max(R.hl[o.i], R.hr[o.i]) + 0.4 && Math.abs(Track.yAt(R, o.s) - y) < 5) return true; } return T.areas.some((A) => Track.polyDist(A, x, z, pd) < 0.4); }; // 갈림길 어귀처럼 벽이 없는 자리
    // 길에서 바깥으로 볼 때 앞면이 되도록: a → b는 바깥쪽(위쪽)으로, 0 → 1은 달리는 쪽으로
    const strip = (F, sg, a0, a1, b0, b1, c0, c1) => (sg > 0 ? F.face(a0, a1, b1, b0, c0, c1) : F.face(a1, a0, b0, b1, c0, c1));

    // ----- 길가의 벽 q.banks = [[길 번호, s0, s1, 쪽(1 왼쪽 · -1 오른쪽), 종류, 길 끝에서 거리, 높이]] : 'rock' 눈 얹힌 바위벽 · 'ice' 얼음벽 · 'shelf' 바다에 뜬 얼음 마당(거리 = 너비) -----
    //  다른 길과 겹치거나 앞길을 가리는 자리는 저절로 낮아지거나 끊김
    const shelves = [];
    for (const [k, s0, s1, sg, kind, foot, tall = 0] of q.banks || []) { const shelf = kind === 'shelf', n = Math.max(3, Math.round((s1 - s0) / (kind === 'ice' ? 4.5 : 6))), rows = [], deep = shelf ? foot : foot + 9; let last = null;
      for (let i = 0; i <= n; i++) { yield; const s = s0 + (s1 - s0) * i / n, y = at(k, s, 0).y; let room = 0; for (let e = shelf ? 1.5 : foot; e <= deep; e += 1.5) { const p = edge(k, s, sg, e); if (gap(p.x, p.z) < Math.min(e, 4) - 0.7) break; room = e; }
        const r = rnd(), end = Math.min(1, Math.min(i, n - i) / 2 + 0.12), pt = (e, h) => { const p = edge(k, s, sg, e); return [p.x, h, p.z]; };
        if (shelf) { if (room < 2.5) { rows.push(null); continue; } const w = Math.max(1.2, Math.min(room, foot * (0.78 + r * 0.3)) * end), top = y - 0.3; rows.push([pt(0.62, top), pt(w, top - 0.1), pt(w + 1.3, -0.7)]); shelves.push([k, sg, s, w, top]); continue; }
        if (room < foot + 4) { rows.push(null); continue; }
        const p1 = edge(k, s, sg, foot + 2), cap = clear(p1.x, p1.z, 3.2) - y - 0.6, H = Math.min(tall * (0.66 + r * 0.5) * end, cap); if (H < 1.4) { rows.push(null); continue; }
        const lo = (e) => { const p = edge(k, s, sg, e), g = land.h(p.x, p.z); return Math.min(g < 0 ? -1 : g - 1.4, y); }, j = kind === 'ice' ? (i % 2) * 1.1 : r * 1.3, e0 = foot + j, back = Math.max(e0 + 4, Math.min(room, foot + 8.5));
        rows.push([pt(e0, lo(e0)), pt(e0 + 0.7, y + H * 0.5), pt(e0 + 1.7, y + H - 1.3), pt(e0 + 0.7, y + H - 0.9), pt(e0 + 1, y + H), pt(e0 + 3.4, y + H + 0.7), pt(back, lo(back))]); }
      const tone = shelf ? [['#eaf5fd', '#f6fbff'], ['#5fcbe6', '#c9f3fc']] : kind === 'ice' ? [['#2aa3c8', '#4cc6e0'], ['#4cc6e0', '#a5effa'], ['#5fb9d8'], ['#e3f5fd', WHITE], [WHITE], ['#d5ecf8', '#8fd6ea']] : [['#666b8c', '#7f84a6'], ['#7f84a6', '#9a9ebc'], ['#7d88b4'], ['#dbe7f8', WHITE], [WHITE], ['#dfe9f8', '#b7c5e2']];
      for (let i = 0; i <= n; i++) { const a = last, b = rows[i]; last = b; if (!a || !b) continue; for (let j = 0; j + 1 < b.length; j++) { const f = 1 - (i % 2) * (j < 2 && !shelf ? 0.1 : 0.03), [c0, c1] = tone[j]; strip(W0, sg, a[j], b[j], a[j + 1], b[j + 1], dim(c0, f), dim(c1 || c0, f)); } } }
    // 장식이 설 높이: 얼음 마당 위 또는 땅 위. 없으면(바다 · 뚝 떨어진 곳) null
    const floor = (k, s, off) => { const sg = off > 0 ? 1 : -1, e = Math.abs(off), y = at(k, s, 0).y; let b = null; for (const v of shelves) if (v[0] === k && v[1] === sg && Math.abs(v[2] - s) < 5 && (!b || Math.abs(v[2] - s) < Math.abs(b[2] - s))) b = v; if (b) return e < b[3] - 0.8 ? b[4] : null; const p = edge(k, s, sg, e), g = land.h(p.x, p.z); return g > 0.5 && !land.wet(p.x, p.z) && y - g < 6 ? g - 0.1 : null; };
    const stand = (k, s, off, turn = 0) => { const y = floor(k, s, off); if (y === null) return null; const sg = off > 0 ? 1 : -1, p = edge(k, s, sg, Math.abs(off)); return frame(p.x, y, p.z, look(p.yaw, sg) + turn); }; // 길을 바라보고 섬

    // ----- 울타리 q.rails = [[길 번호, s0, s1, 쪽(1 · -1 · 0 = 양쪽), 종류]] : 'log' 눈 쌓인 통나무 · 'bridge' 나무다리의 통나무(늘 두 줄) · 'ads' 광고판 · 'frost' 보라 난간 + 얼음 창. 길 벽 바로 바깥 위에 얹음. 앞길을 가리는 자리에서는 저절로 낮아짐 -----
    const adP = [], adU = [], adC = [], STEP = 4;
    for (const [k, s0, s1, side, kind] of q.rails || []) for (const sg of side ? [side] : [1, -1]) { let prev = null; const n = Math.floor((Math.min(s1, roads[k + 1].len) - s0) / STEP);
      for (let i = 0; i <= n; i++) { if (!(i & 3)) yield; const s = s0 + i * STEP, m = edge(k, s, sg, 0.45); if (open(k, m.x, m.z, m.y)) { prev = null; continue; }
        const see = kind === 'bridge' ? 9 : clear(m.x, m.z, 0.8) - m.y - 0.1, P = (e, h) => { const p = edge(k, s, sg, e); return [p.x, p.y + h, p.z]; }, cur = { P, see, i }, F = frame(m.x, m.y, m.z, m.yaw).fine();
        const bar = (e, h0, h1, w, color, top) => { if (Math.min(prev.see, see) < h1) return; const A = prev.P; strip(W0, sg, A(e, h0), P(e, h0), A(e, h1), P(e, h1), dim(color, 0.84), color); strip(W0, sg, A(e, h1), P(e, h1), A(e + w, h1), P(e + w, h1), top || color); strip(W0, -sg, A(e + w, h0), P(e + w, h0), A(e + w, h1), P(e + w, h1), dim(color, 0.7)); };
        if (kind === 'log' || kind === 'bridge') { const h = Math.min(2.3, see); if (h > 1.3) { F.box(0, 0.6, 0, 0.42, h - 0.6, 0.42, '#a5673a'); if (!lite) F.box(0, h, 0, 0.56, 0.2, 0.56, WHITE); } if (prev) { bar(0.3, 1.24, 1.5, 0.22, LOG, WHITE); bar(0.3, 1.78, 2.04, 0.22, LOG, WHITE); } }
        else if (kind === 'frost') { if (!(i % 2) && see > 1.9) F.box(0, 0.8, 0, 0.6, 1.6, 0.6, '#7d63d8', { top: '#c9b8ff' }); if (prev) { bar(0.25, 1.12, 1.82, 0.3, i % 2 ? '#56b8ea' : '#8fdcf8', '#c9f3fc'); bar(0.15, 1.82, 2.08, 0.5, '#8f74e6', '#b9a6f6'); } }
        else { if (see > 3) F.box(0, 0.8, 0, 0.26, 2.3, 0.26, '#2f6fd6'); if (prev) { bar(0.32, 1.12, 1.3, 0.16, '#2f6fd6'); bar(0.32, 2.86, 3.06, 0.2, '#3f86ee', WHITE);
          if (Math.min(prev.see, see) > 2.75) { const a = prev.P(0.34, 1.32), b = P(0.34, 1.32), c = P(0.34, 2.72), d = prev.P(0.34, 2.72), v = sg > 0 ? [a, b, c, d] : [b, a, d, c], g = Math.floor((s0 + i * STEP) / STEP + (sg > 0 ? 0 : 3)) % 8, u0 = (g % 2) / 2, y1 = 1 - (g >> 1) * 0.1875, uv = [[u0, y1 - 0.1875], [u0 + 0.5, y1 - 0.1875], [u0 + 0.5, y1], [u0, y1]]; for (const t of [0, 1, 2, 0, 2, 3]) { adP.push(...v[t]); adU.push(...uv[t]); adC.push(1, 1, 1); } W0.face(v[1], v[0], v[3], v[2], '#5b78b8'); } } }
        prev = cur; } }
    // 큰 광고판 q.ads = [[길 번호, s, 길 끝에서 거리, 그림 번호]] : 다리 둘 위의 넓은 판, 달려오는 쪽을 봄
    for (const [k, s, off, g] of q.ads || []) { yield; const sg = off > 0 ? 1 : -1, p = edge(k, s, sg, Math.abs(off)), y0 = floor(k, s, off); if (y0 === null || clear(p.x, p.z, 4.6) < p.y + 7) continue; const F = frame(p.x, p.y, p.z, p.yaw + Math.PI + sg * 0.32), u0 = (g % 2) / 2, y1 = 1 - (g >> 1) * 0.1875; for (const e of [-3, 3]) F.box(e, y0 - p.y - 0.5, -0.3, 0.4, 4 - y0 + p.y, 0.4, '#4a5578'); F.box(0, 3, -0.2, 8.6, 3.4, 0.34, '#33508f', { g: 1, under: true, top: WHITE });
      const v = [[-4.1, 3.18, 0], [4.1, 3.18, 0], [4.1, 6.22, 0], [-4.1, 6.22, 0]].map(F.pt), uv = [[u0, y1 - 0.1875], [u0 + 0.5, y1 - 0.1875], [u0 + 0.5, y1], [u0, y1]]; for (const t of [0, 1, 2, 0, 2, 3]) { adP.push(...v[t]); adU.push(...uv[t]); adC.push(1, 1, 1); } }
    if (adP.length) { yield; const tex = canvasTex(1024, 1024, adsArt); tex.anisotropy = 2; yield* addCut('props', new THREE.MeshBasicMaterial({ map: tex, vertexColors: true }), { position: [adP, 3], uv: [adU, 2], color: [adC, 3] }, 600); }

    // ----- 산장 q.lodges = [[길 번호, s, 길 끝에서 집 가운데까지, 크기, 지붕을 돌림(0 · 1)]] : 흰 벽에 짙은 나무 기둥, 두껍게 눈 쌓인 뾰족지붕 -----
    for (const [k, s, off, z = 1, n = 0] of q.lodges || []) { yield; const F0 = stand(k, s, off); if (!F0) continue; const F = n ? F0.sub(0, 0, 0, -Math.PI / 2) : F0, S = F.fine(), G = F.glow(), w = 9 * z, d = 8 * z, h = 4.6 * z, r = 5 * z, wood = '#6b4128', e = 1.1 * z;
      F.box(0, -6, 0, w + 0.6, 6.7, d + 0.6, '#9aa3bd', { top: WHITE }); F.box(0, 0.7, 0, w, h - 0.7, d, '#f3ead8'); for (const f of [d / 2, -d / 2]) { const a = [-w / 2, h, f], b = [w / 2, h, f], t = [0, h + r, f]; if (f > 0) F.tri(a, b, t, C('#efe4cf')); else F.tri(b, a, t, C('#efe4cf')); }
      for (const sg of [1, -1]) { const x = sg * (w / 2 + e), y = h - e * r / (w / 2), T0 = [0, h + r + 0.25, d / 2 + e], T1 = [0, h + r + 0.25, -d / 2 - e], E0 = [x, y, d / 2 + e], E1 = [x, y, -d / 2 - e], up = (p, v) => [p[0], p[1] + v, p[2]], A = sg > 0 ? [E0, E1, T1, T0] : [E1, E0, T0, T1]; F.face(...A.map((p) => up(p, 0.75)), SHADE, WHITE); F.face(A[1], A[0], A[3], A[2], '#5a3622'); F.face(A[0], A[1], up(A[1], 0.75), up(A[0], 0.75), WHITE); // 지붕의 눈 · 처마 밑 · 처마 끝
        for (const [p, t] of [[E0, T0], [E1, T1]]) F.two(p, t, up(t, 0.75), up(p, 0.75), WHITE); }
      for (const f of [d / 2 + 0.06, -d / 2 - 0.06]) { for (const a of [-w / 2 + 0.2, 0, w / 2 - 0.2]) S.box(a, 0.7, f, 0.34 * z, h - 0.7, 0.16, wood); S.box(0, h - 0.2, f, w, 0.4 * z, 0.2, wood); S.box(0, h * 0.5, f, w, 0.26 * z, 0.16, wood); S.box(0, h, f, 0.3 * z, r * 0.8, 0.16, wood); }
      for (const a of [-w / 2 - 0.06, w / 2 + 0.06]) { for (const f of [-d / 2 + 0.2, 0, d / 2 - 0.2]) S.box(a, 0.7, f, 0.16, h - 0.7, 0.34 * z, wood); S.box(a, h * 0.5, 0, 0.16, 0.26 * z, d, wood); }
      const win = (a, y, f, u, t) => { G.box(a, y, f, u, t, 0.12, '#ffd98a', { g: 1 }); S.box(a, y, f + 0.08, 0.1, t, 0.06, wood); S.box(a, y - 0.2, f + 0.1, u + 0.4, 0.2, 0.4, WHITE); }; for (const a of [-w * 0.27, w * 0.27]) win(a, h * 0.58, d / 2 + 0.1, 1.5 * z, 1.3 * z); win(-w * 0.27, 1.3, d / 2 + 0.1, 1.5 * z, 1.1 * z); win(0, h + r * 0.28, d / 2 + 0.16, 1.2 * z, 1.2 * z); S.box(w * 0.25, 0.7, d / 2 + 0.1, 1.5 * z, 2.1 * z, 0.16, '#9c3b2c');
      F.box(w * 0.28, h + r * 0.3, -d * 0.2, 1.1 * z, r * 0.75, 1.1 * z, '#a4523f', { top: WHITE }); }
    for (const [, x, z] of (q.lodges || []).map((v) => { const p = edge(v[0], v[1], v[2] > 0 ? 1 : -1, Math.abs(v[2])); return [0, p.x, p.z]; })) built.push([x, z, 7]);

    // ----- 출발문 q.start = 글자: 원래 있던 문을 감싸는 파란 철탑 둘 + 넓은 이름판 + 초록 깃발 -----
    if (q.start) { yield; const m = at(-1, 0, 0), F = frame(m.x, m.y, m.z, m.yaw + Math.PI), G = Math.max(half(-1, 0, 1), half(-1, 0, -1)) + 2.6, B = '#2f6fd6', B2 = '#5f9bf2';
      for (const a of [-G, G]) { for (const u of [-0.9, 0.9]) for (const f of [-0.9, 0.9]) F.box(a + u, -3, f, 0.28, 15, 0.28, B); for (let y = 0; y < 12; y += 3) { F.box(a, y, 0, 2.1, 0.24, 2.1, B2); for (const f of [-0.9, 0.9]) F.two([a - 0.9, y, f], [a + 0.9, y + 2.7, f], [a + 0.9, y + 3, f], [a - 0.9, y + 0.3, f], B2); } F.box(a, 12, 0, 2.8, 0.7, 2.8, WHITE); F.box(a, 12.7, 0, 0.16, 3.4, 0.16, '#e8eefc'); const e = a > 0 ? -1 : 1; F.two([a, 14, 0], [a + e * 3.4, 14.3, 0.4], [a + e * 3.4, 16, 0.4], [a, 16, 0], '#2fae5e'); }
      F.box(0, 8.9, 0, G * 2 - 2, 0.35, 1.6, B2, { under: true }); F.box(0, 12.1, 0, G * 2 - 2, 0.35, 1.6, B2, { under: true, top: WHITE }); kit.plate(F, 0, 10.65, 0.86, q.start, '#e2453c', 0, 11.2); kit.plate(F, 0, 10.65, -0.86, q.start, '#2468d8', Math.PI, 11.2); F.box(0, 9.24, 0, 11.6, 2.86, 1.5, WHITE, { g: 1 }); for (const a of [-1, 1]) for (let j = 0; j < 4; j++) { const x0 = a * (5.9 + j * (G - 7) / 4), x1 = a * (5.9 + (j + 1) * (G - 7) / 4); for (const f of [-0.7, 0.7]) F.two([x0, j % 2 ? 9.2 : 11.8, f], [x1, j % 2 ? 11.8 : 9.2, f], [x1, j % 2 ? 12.1 : 9.5, f], [x0, j % 2 ? 9.5 : 12.1, f], B2); } }

    // ----- 펭귄 응원단 q.penguins = [[길 번호, s, 길 끝에서 거리, 마리 수, 크기]] · 이글루 q.igloos = [[길 번호, s, 거리, 크기]] -----
    const penguin = (F, z, n) => { const S = F.fine(), K = '#26304f', k = lite ? 6 : 8; S.lathe(0, 0, [[0.3 * z, 0.06 * z], [0.56 * z, 0.5 * z], [0.46 * z, 1.05 * z], [0.3 * z, 1.3 * z], [0.38 * z, 1.56 * z], [0.24 * z, 1.86 * z], [0, 1.94 * z]], k, K); S.lathe(0, 0.13 * z, [[0.26 * z, 0.12 * z], [0.47 * z, 0.5 * z], [0.38 * z, 1.02 * z], [0.1 * z, 1.26 * z]], k, WHITE); S.box(0, 1.48 * z, 0.36 * z, 0.4 * z, 0.26 * z, 0.08 * z, WHITE); S.box(0, 1.46 * z, 0.48 * z, 0.18 * z, 0.13 * z, 0.3 * z, '#ff9a2b');
      for (const a of [-1, 1]) { S.box(a * 0.12 * z, 1.62 * z, 0.41 * z, 0.08 * z, 0.09 * z, 0.05 * z, '#14182a'); S.box(a * 0.22 * z, 0, 0.26 * z, 0.26 * z, 0.1 * z, 0.4 * z, '#ff9a2b'); const up = (n + (a > 0 ? 1 : 0)) % 3 === 0; S.two([a * 0.46 * z, 1.12 * z, 0.05], [a * 0.92 * z, (up ? 1.5 : 0.52) * z, 0.05], [a * 0.8 * z, (up ? 1.72 : 0.42) * z, 0.05], [a * 0.4 * z, (up ? 0.86 : 0.8) * z, 0.05], K); }
      if (n % 2) S.lathe(0, 0, [[0.36 * z, 1.18 * z], [0.44 * z, 1.28 * z], [0.33 * z, 1.4 * z]], k, ['#e2453c', '#ffc93c', '#2fae5e'][n % 3]); };
    let pn = 0; for (const [k, s, off, n, z = 1.5] of q.penguins || []) for (let i = 0; i < (lite ? Math.ceil(n / 2) : n); i++) { yield; const sg = off > 0 ? 1 : -1, F = stand(k, s + (i - (n - 1) / 2) * 1.5 * z, off + sg * (i % 2) * 1.1 * z, (rnd() - 0.5) * 0.7); if (F) penguin(F, z * (0.82 + rnd() * 0.3), pn++); }
    for (const [k, s, off, z = 1] of q.igloos || []) { yield; const F = stand(k, s, off); if (!F) continue; const R = 4.2 * z, N = lite ? 10 : 14, M = 5, P = (i, j, r = R) => { const a = i / N * TAU, b = j / M * Math.PI / 2; return [Math.sin(a) * Math.cos(b) * r, Math.sin(b) * r * 0.92, Math.cos(a) * Math.cos(b) * r]; };
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const e = (j % 2) * 0.5, c = (i + j) % 2 ? '#e9f7fe' : '#c4e6f6'; if (j === M - 1) F.tri(P(i + e, j), P(i + 1 + e, j), [0, R * 0.92, 0], C(c)); else F.face(P(i + e, j), P(i + 1 + e, j), P(i + 1 + e, j + 1), P(i + e, j + 1), c); }
      const w = 1.5 * z, L = R + 1.7 * z, Q = (j, f, r = w) => { const a = j / 6 * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r * 1.25, f]; }; for (let j = 0; j < 6; j++) { F.face(Q(j, L), Q(j, R * 0.6), Q(j + 1, R * 0.6), Q(j + 1, L), j % 2 ? '#d3edf9' : '#eef9fe'); F.face(Q(j, L, w * 0.72), Q(j, L), Q(j + 1, L), Q(j + 1, L, w * 0.72), WHITE); F.tri([0, 0, L - 0.05], Q(j, L - 0.05, w * 0.74), Q(j + 1, L - 0.05, w * 0.74), C('#2b5f96')); } }
  });
})();
