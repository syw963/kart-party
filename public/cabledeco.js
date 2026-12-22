// 케이블카 (theme.town.cable): 저절로 가는 구간(belts[0])을 달리는 차를 태우고 가는 객실 줄 + 탑 + 줄 + 옆 줄로 내려가는 빈 곤돌라
//  town.cable = { wall: 객실이 들어가 사라지는 건물 벽의 s, towers: [탑의 s, ...], down: [내려가는 줄의 아래 끝 s, 위 끝 s], feet: 탑마다 다리 넷이 땅에 닿는 높이(원본 캠퍼스 위에서. tools/cable-feet.js가 셈. 없으면 land.h), to: 앞 글자판('덕고관 12층행'), name: 뒤 글자판, floors: [첫 층, 끝 층] }
//  객실은 belts의 빠르기로 차와 같이 감 → 내 차가 객실 안에 서 있는 것처럼 보임. 바닥 그림(FLOORS.cbfloor, 길 옷 skins의 floor)도 객실에 맞물려 같이 흐름
//  그림일 뿐이라 차와 부딪히지 않음. 색은 민사고 원본 모형에 맞춤: 남색 기와 · 흰 벽 · 나무 바닥
(function () {
  const TD = window.TownDeco; if (!TD) return;
  const { seeded, specks, poly } = TD.art, TAU = Math.PI * 2;
  const NAVY = '#24365f', ROOF = '#22335c', WHITE = '#f4f5f3', GREY = '#c9cdd1', STEEL = '#8d949c', TRIM = '#a8713f', WOOD = '#c99b63';
  const GAP = 42, LEN = 25, V = 40, CH = 12.4; // 객실 간격 · 길이(m), 빠르기, 줄이 걸린 높이(길바닥 위)
  const SANS = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
  const rect = (c, x, y, w, h, q) => { c.fillStyle = q; c.fillRect(x, y, w, h); };
  const word = (c, t, x, y, px, q, max, al = 'center') => { c.fillStyle = q; c.textAlign = al; c.textBaseline = 'middle'; c.font = `900 ${px}px ${SANS}`; const w = c.measureText(t).width; if (max && w > max) c.font = `900 ${Math.floor(px * max / w)}px ${SANS}`; c.fillText(t, x, y); };

  Object.assign(TD.FLOORS, {
    // 객실 바닥 한 칸 + 객실 사이의 이음판. 가운데가 객실 한가운데 (맞물려 흐르게 하는 것은 아래 views)
    cbfloor: { w: 20, l: GAP, flow: V, draw(c, n) { const r = seeded(91), X = n / 20, Y = n / GAP, top = n / 2 - LEN / 2 * Y, H = LEN * Y;
      rect(c, 0, 0, n, n, '#6d747c'); for (let k = 0; k < GAP; k++) { rect(c, 0, k * Y, n, 2, 'rgba(20,24,32,.45)'); rect(c, 0, k * Y + 3, n, 2, 'rgba(255,255,255,.14)'); } for (let k = 0; k < 20; k++) rect(c, k * X, 0, 1, n, 'rgba(20,24,32,.3)');
      for (let k = 0; k < 20; k++) { const y = top + k * H / 20; let x = -r() * n * 0.4; while (x < n) { const w = n * (0.3 + r() * 0.3); rect(c, x, y, w, H / 20 + 1, ['#d8b27c', '#d0a870', '#deba86', '#cba269'][(r() * 4) | 0]); rect(c, x, y, 2, H / 20, 'rgba(90,60,30,.35)'); x += w; } rect(c, 0, y, n, 2, 'rgba(90,60,30,.35)'); } // 나무 마루 (충무관 3층 강당과 같은 색)
      for (const e of [-1, 1]) { rect(c, n / 2 + e * 7.5 * X - 0.17 * X, top, 0.34 * X, H, '#ffffff'); const y = e < 0 ? top : top + H - 0.9 * Y; rect(c, 0, y, n, 0.9 * Y, NAVY); rect(c, 0, y + 0.36 * Y, n, 0.18 * Y, '#ffffff'); }
      for (const [z, a] of [[8.6, 0.9], [-6.4, 0.9]]) { c.globalAlpha = a; const y = n / 2 - z * Y; poly(c, [[n / 2 - 3 * X, y + 1.5 * Y], [n / 2, y - 1.1 * Y], [n / 2 + 3 * X, y + 1.5 * Y], [n / 2 + 3 * X, y + 2.9 * Y], [n / 2, y + 0.3 * Y], [n / 2 - 3 * X, y + 2.9 * Y]], '#ffffff'); } c.globalAlpha = 1; specks(c, n, r, 400, 3, 0.04, 0.05); } },
  });

  TD.parts.push(function* cable(base) {
    const { THREE, T, C, dim, land, lite, world, flows, canvasTex, tw, frame } = base, B = T.belts && T.belts[0], Q0 = tw.cable; if (!Q0 || !B) return;
    const ds = T.ds, S0 = B.s0, SW = Q0.wall, W0 = S0 + LEN / 2 + 0.4, TW = Q0.towers, NODE = [S0, ...TW, SW], SIDE = -1, ROPE = 10, [C0, C1] = Q0.down, [F0, F1] = Q0.floors, zE = LEN / 2, ground = land && land.h ? (x, z) => land.h(x, z) : () => 0; // W0: 객실이 승강장에 다 나와 서는 자리, SIDE · ROPE: 내려가는 줄의 쪽과 길 끝에서의 거리
    // 길 위의 자리: o = [x, y, z, 왼쪽 x, 왼쪽 z, 반폭, 앞 x, 앞 z, 비탈, 줄 높이]
    const cab = (s) => { for (let k = 0; k + 1 < NODE.length; k++) if (s <= NODE[k + 1]) { const u = Math.max(0, (s - NODE[k]) / (NODE[k + 1] - NODE[k])); return CH - 5.2 * u * (1 - u); } return CH; }; // (탑 사이에서 1.3m 처짐)
    const sample = (s, o, k) => { const u = s / ds, i = Math.floor(u), t = u - i, j = i + 1, L = (A) => A[i] + (A[j] - A[i]) * t; o[k] = L(T.xs); o[k + 1] = L(T.ys); o[k + 2] = L(T.zs); o[k + 3] = L(T.nx); o[k + 4] = L(T.nz); o[k + 5] = L(T.hl); o[k + 6] = L(T.tx); o[k + 7] = L(T.tz); o[k + 8] = (T.ys[j] - T.ys[i]) / ds; o[k + 9] = cab(s); };

    // ---------- 움직이는 것의 틀: 점마다 [앞뒤 z, 옆 u × 길 반폭, + v, 높이 h, 1이면 줄을 따라 오르내림]. 길이 굽으면 객실도 같이 휘어짐 ----------
    const mould = (Z) => {
      const v = [], col = [], idx = [], uv = [], sides = [], st = (z) => { let b = 0; for (let i = 1; i < Z.length; i++) if (Math.abs(Z[i] - z) < Math.abs(Z[b] - z)) b = i; return b; };
      const put = (p, q) => { const k = st(p[0]); v.push(k, p[0] - Z[k], p[1], p[2], p[3], p[4] || 0); col.push(q[0], q[1], q[2]); return v.length / 6 - 1; };
      const quad = (a, b, c, d, q0, q1) => { q0 = C(q0); q1 = q1 ? C(q1) : q0; const i = put(a, q0); put(b, q0); put(c, q1); put(d, q1); sides.push(4); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
      const tri = (a, b, c, q) => { q = C(q); const i = put(a, q); put(b, q); put(c, q); sides.push(3); idx.push(i, i + 1, i + 2); };
      // 상자: 앞뒤 z0~z1, 옆 L0~L1([u, v], L1이 왼쪽), 높이 h0~h1. q = { l 왼, r 오른, t 위, b 밑, f 앞, k 뒤 } 색 (없으면 안 그림). 길면 자리마다 끊어서 굽이를 따라감
      const box = (z0, z1, L0, L1, h0, h1, q, c = 0) => { const cut = [z0, ...Z.filter((z) => z > z0 + 0.6 && z < z1 - 0.6), z1], P = (z, L, h) => [z, L[0], L[1], h, c];
        if (q.f) quad(P(z1, L0, h0), P(z1, L1, h0), P(z1, L1, h1), P(z1, L0, h1), q.f); if (q.k) quad(P(z0, L1, h0), P(z0, L0, h0), P(z0, L0, h1), P(z0, L1, h1), q.k);
        for (let i = 0; i + 1 < cut.length; i++) { const a = cut[i], b = cut[i + 1]; if (q.l) quad(P(b, L1, h0), P(a, L1, h0), P(a, L1, h1), P(b, L1, h1), q.l); if (q.r) quad(P(a, L0, h0), P(b, L0, h0), P(b, L0, h1), P(a, L0, h1), q.r); if (q.t) quad(P(b, L0, h1), P(b, L1, h1), P(a, L1, h1), P(a, L0, h1), q.t); if (q.b) quad(P(a, L0, h0), P(a, L1, h0), P(b, L1, h0), P(b, L0, h0), q.b); } };
      // 길 양옆의 상자: 길 끝에서 v0~v1 밖. q = { o 바깥, i 안쪽, t, b, f, k }
      const side = (sg, z0, z1, v0, v1, h0, h1, q, c) => box(z0, z1, sg > 0 ? [1, v0] : [-1, -v1], sg > 0 ? [1, v1] : [-1, -v0], h0, h1, { l: sg > 0 ? q.o : q.i, r: sg > 0 ? q.i : q.o, t: q.t, b: q.b, f: q.f, k: q.k }, c);
      const all = (q) => ({ l: dim(q, 0.92), r: dim(q, 0.8), t: dim(q, 1.05), b: dim(q, 0.62), f: dim(q, 0.78), k: dim(q, 0.9) });
      // 비스듬한 막대: (옆 d0, 높이 h0) → (d1, h1). c0 · c1: 줄을 따라가는지
      const beam = (z, w, u, d0, h0, c0, d1, h1, c1, col2) => { const q = all(col2), P = (e, g, d, h, c) => [z + e * w, u, d + g * w, h, c], A = (e, g) => P(e, g, d0, h0, c0), D = (e, g) => P(e, g, d1, h1, c1); quad(A(-1, 1), A(-1, -1), D(-1, -1), D(-1, 1), q.k); quad(A(1, -1), A(1, 1), D(1, 1), D(1, -1), q.f); quad(A(1, 1), A(-1, 1), D(-1, 1), D(1, 1), q.l); quad(A(-1, -1), A(1, -1), D(1, -1), D(-1, -1), q.r); };
      return { v, col, idx, uv, sides, box, side, quad, tri, all, beam, Z }; // (sides: 면마다 점의 수)
    };
    const Zs = [0, 1, 2, 3, 4, 5, 6].map((k) => -zE + k * LEN / 6); // 창살 자리 일곱

    // 객실: 나무 옆바닥 + 붉은 옆판(노란 띠) + 흰 창틀 + 빨간 지붕(위에서만 막혀 보이고, 안에서 올려다보면 유리 천장처럼 트임) + 줄에 매달린 팔
    const core = mould(Zs); { const { box, side, quad, tri, all, beam } = core;
      for (const sg of [1, -1]) { const o = sg > 0 ? 0.95 : 0.8;
        side(sg, -zE, zE, 0.02, 2.75, -0.75, 0.03, { t: dim(WOOD, 1.02), o: dim(NAVY, o), b: dim(NAVY, 0.6), f: NAVY, k: NAVY }); // 옆바닥
        side(sg, -zE, zE, 2.45, 2.72, 0.03, 1.45, { o: dim(WHITE, o), i: dim(WHITE, 0.94), f: WHITE, k: WHITE }); side(sg, -zE, zE, 2.38, 2.8, 1.45, 1.95, { o: dim(NAVY, o + 0.06), i: dim(TRIM, 1), t: dim(TRIM, 1.1), b: dim(TRIM, 0.7), f: NAVY, k: NAVY }); // 옆판과 난간
        side(sg, -zE + 1.6, zE - 1.6, 1.3, 2.45, 0.75, 1, { i: dim(WOOD, 0.75), t: dim(WOOD, 1.15), f: WOOD, k: WOOD }); // 긴 의자
        side(sg, -zE, zE, 2.38, 2.8, 7.75, 8.5, { o: dim(WHITE, o), i: WHITE, b: dim(WHITE, 0.8), f: WHITE, k: WHITE }); side(sg, -zE - 0.5, zE + 0.5, 2.8, 3.3, 8.45, 8.85, { o: dim(WHITE, o), b: dim(WHITE, 0.65), f: WHITE, k: WHITE, t: WHITE }); // 창 위 띠 · 처마
        Zs.forEach((z, k) => { const end = k === 0 || k === 6, w = end ? 0.42 : 0.17, z0 = Math.max(-zE, z - w), z1 = Math.min(zE, z + w), q = WHITE; side(sg, z0, z1, end ? 2.2 : 2.5, 2.74, 1.95, 7.75, { o: dim(q, o), i: dim(q, 0.98), f: dim(q, 0.84), k: dim(q, 0.92) });
          for (const e of [-1, 1]) if ((k > 0 || e > 0) && (k < 6 || e < 0)) { const zz = e < 0 ? z0 : z1, P = (dz, h) => [zz + e * dz, sg, sg * 2.52, h], a = P(0, 6.75), b = P(1.05, 7.75), c = P(0, 7.75); if (e * sg > 0) tri(a, b, c, dim(q, 0.95)); else tri(b, a, c, dim(q, 0.95)); } }); // 창 모서리
        const R = [[1, 3.3, 8.85], [0.62, 0, 10.1], [0, 0, 10.7]].map(([u, v, h]) => [sg * u, sg * v, h]), f4 = (a, b, A, D, q0, q1, up) => { const p = (z, q) => [z, ...q]; if ((sg > 0) === up) quad(p(b, A), p(a, A), p(a, D), p(b, D), q0, q1); else quad(p(a, A), p(b, A), p(b, D), p(a, D), q0, q1); };
        for (let i = 0; i < 6; i++) { const a = Zs[i], b = Zs[i + 1]; for (let r = 0; r < 2; r++) { const q = dim(ROOF, (r ? 1.16 : sg > 0 ? 1.05 : 0.9) * (i % 2 ? 0.93 : 1)); f4(a - (i ? 0 : 0.5), b + (i < 5 ? 0 : 0.5), R[r], R[r + 1], q, q, true); } f4(a, b, [sg, sg * 2.4, 8.5], [sg * 0.66, 0, 9.35], dim(WHITE, 0.98), dim(WHITE, 0.84), false); } // 지붕 바깥 면 · 안쪽 천장(가장자리만)
        box(-zE, zE, sg > 0 ? [0.62, 0] : [-0.66, 0], sg > 0 ? [0.66, 0] : [-0.62, 0], 9.3, 9.6, { l: sg > 0 ? null : TRIM, r: sg > 0 ? TRIM : null, b: TRIM }); }
      Zs.forEach((z, k) => { if (k % 6) box(z - 0.16, z + 0.16, [-0.64, 0], [0.64, 0], 9.35, 9.7, { b: dim(WHITE, 0.86), k: WHITE }); }); box(-zE, zE, [0, -0.45], [0, 0.45], 9.3, 9.75, { b: dim(NAVY, 1.1), l: NAVY, r: NAVY }); // 유리 천장의 살과 등뼈
      for (const e of [-1, 1]) { const z = e * (zE - 0.2); for (const [a, b] of [[-1, -0.45], [-0.45, 0.45], [0.45, 1]]) box(z - 0.25, z + 0.25, [a, a === -1 ? -2.4 : 0], [b, b === 1 ? 2.4 : 0], 7.8, a === -0.45 ? 9.8 : 8.75, { k: e > 0 ? dim(WHITE, 0.97) : NAVY, f: dim(NAVY, 0.9), b: dim(WHITE, 0.8), t: ROOF }); } // 앞뒤 문틀
      for (const sg of [1, -1]) for (const z of [Zs[1], Zs[5]]) { beam(z, 0.3, 0, sg * 4.4, 9.9, 0, sg * 6.5, CH - 0.1, 1, NAVY); const L = [sg * 6.5 - 0.3, sg * 6.5 + 0.3]; box(z - 1.7, z + 1.7, [0, L[0]], [0, L[1]], CH + 0.15, CH + 0.8, all(GREY), 1); for (const w of [-1.1, 1.1]) box(z + w - 0.5, z + w + 0.5, [0, L[0] - 0.14], [0, L[1] + 0.14], CH, CH + 0.98, all('#2a2f3a'), 1); } } // 매다는 팔 → 줄 위의 바퀴
    // 내려가는 빈 곤돌라: 옆 줄에 매달려 스쳐 지나감
    const down = [[WHITE, ROOF]].map(([q, rf]) => { const m = mould([0]), { side, beam, all } = m, r = ROPE, g = '#24425f', bx = (z0, z1, v0, v1, h0, h1, c, o = {}) => side(SIDE, z0, z1, r + v0, r + v1, h0, h1, { i: dim(c, 0.98), o: dim(c, 0.82), k: dim(c, 0.9), f: dim(c, 0.86), t: dim(c, 1.05), b: dim(c, 0.6), ...o });
      bx(-2.7, 2.7, -2.1, 2.1, 1.9, 3.5, q); bx(-2.6, 2.6, -2, 2, 3.5, 5.4, g, { i: '#7fb4d4', o: '#6fa3c4', k: '#8fc4e0', f: '#86b9d6', t: null, b: null }); for (const z of [-2.5, 0, 2.5]) for (const v of [-2, 2]) if (z || v < 0) bx(z - 0.18, z + 0.18, v - 0.14, v + 0.14, 3.5, 5.4, WHITE, { t: null, b: null }); bx(-2.95, 2.95, -2.35, 2.35, 5.4, 5.95, rf); bx(-1.7, 1.7, -1.2, 1.2, 5.95, 6.35, rf, { b: null }); bx(-2.76, 2.76, -2.16, 2.16, 2.9, 3.2, NAVY, { t: null, b: null });
      beam(0, 0.17, SIDE, SIDE * r, 6.3, 0, SIDE * r, CH - 0.1, 1, NAVY); side(SIDE, -0.9, 0.9, r - 0.25, r + 0.25, CH + 0.05, CH + 0.6, all(GREY), 1); return m; });
    yield;

    // 떼: 틀마다 몇 개씩 한 덩어리로. 매 화면 자리만 다시 셈
    const LEAD = 19, N0 = W0 - LEN - 0.9 - LEAD, WE = SW + 6.5, NC = Math.ceil((WE + zE - N0) / GAP), NG = Math.floor((C1 - C0) / GAP) + 1, fleet = (list, mat, uvs) => { let n = 0, ni = 0; for (const m of list) { m.at = n; n += m.v.length / 6; ni += m.idx.length; }
      const pos = new Float32Array(n * 3), col = uvs ? null : new Float32Array(n * 3), idx = new Uint16Array(ni), g = new THREE.BufferGeometry(); let k = 0; for (const m of list) { if (col) col.set(m.col, m.at * 3); for (const i of m.idx) idx[k++] = i + m.at; }
      const pa = new THREE.BufferAttribute(pos, 3); pa.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', pa); if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3)); else { const uv = new Float32Array(n * 2); for (const m of list) uv.set(m.uv, m.at * 2); const ua = new THREE.BufferAttribute(uv, 2); ua.setUsage(THREE.DynamicDrawUsage); g.setAttribute('uv', ua); } g.setIndex(new THREE.BufferAttribute(idx, 1));
      const q = {}, e = {}; let far = 0; sample((S0 + SW) / 2, q, 0); for (const s of [S0, C0, C1, WE]) { sample(s, e, 0); far = Math.max(far, Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2])); } g.boundingSphere = new THREE.Sphere(new THREE.Vector3(q[0], q[1], q[2]), far + 32); const me = new THREE.Mesh(g, mat); me.name = 'mover'; world.add(me); me.onAfterRender = () => { for (const m of list) m.sent = m.told = true; }; return { me, pos, pa, list }; };
    const copy = (m) => ({ ...m, V: m.V || (m.V = new Float32Array(m.v)) }), fr = new Float64Array(80);
    // 건물 벽: 길은 벽 앞에서 아직 굽어 있고 벽은 길이 건물 안에서 뻗는 쪽을 똑바로 봄 → 객실을 길이 아니라 이 벽 면에서 자름 (안 그러면 한쪽은 벽 앞에 떠 있고 한쪽은 벽에 파묻힘)
    const kW = Math.round(B.s1 / ds), wall = []; sample(SW, wall, 0); wall.push(T.tx[kW], T.tz[kW], 0.55); // (0.55: 벽 겉면보다 조금 안쪽)
    // 틀 하나를 길 위의 자리 s에 놓음. a~b를 벗어난 쪽은 그 끝에 접어 넣음(승강장으로 사라짐). w가 있으면 벽 면에서 자르고, 통째로 벽을 넘어간 면은 없앰 (안에서 돌아봐도 안 보이게)
    const place = (F, m, s, a, b, w) => { const { pos } = F, W = m.V, Z = m.Z, n = W.length / 6; let p = m.at * 3; if (s === null) { for (let i = 0; i < n * 3; i++) pos[p + i] = 0; return; }
      for (let k = 0; k < Z.length; k++) { const z = s + Z[k], q = z < a ? a : z > b ? b : z; sample(q, fr, k * 11); fr[k * 11 + 10] = q === z ? 1 : 0; }
      if (w && s + zE + 7 > SW) { let i = 0; for (const c of m.sides) { const p0 = p; let over = 0; for (let j = 0; j < c; j++, i += 6) { const o = W[i] * 11, x = fr[o + 6], z = fr[o + 7], d = W[i + 2] * fr[o + 5] + W[i + 3], X = fr[o] + fr[o + 3] * d, Z = fr[o + 2] + fr[o + 4] * d, lim = (w[12] - (X - w[0]) * w[10] - (Z - w[2]) * w[11]) / (x * w[10] + z * w[11]); let dz = W[i + 1] * fr[o + 10]; if (dz > lim) { dz = lim; over++; }
        pos[p++] = X + x * dz; pos[p++] = fr[o + 1] + W[i + 4] + W[i + 5] * (fr[o + 9] - CH) + fr[o + 8] * dz; pos[p++] = Z + z * dz; } if (over === c) for (let k = p0; k < p; k++) pos[k] = pos[p0 + (k - p0) % 3]; } return; }
      for (let i = 0; i < n * 6; i += 6) { const o = W[i] * 11, dz = W[i + 1] * fr[o + 10], d = W[i + 2] * fr[o + 5] + W[i + 3]; pos[p++] = fr[o] + fr[o + 3] * d + fr[o + 6] * dz; pos[p++] = fr[o + 1] + W[i + 4] + W[i + 5] * (fr[o + 9] - CH) + fr[o + 8] * dz; pos[p++] = fr[o + 2] + fr[o + 4] * d + fr[o + 7] * dz; } };
    // 화면(또는 뒷거울)에 들어올 만한 것만 자리를 셈하고, 바뀐 것만 그래픽 카드로 보냄. 안 보이는 것은 한 번 접어 둠 (자리는 P · Q에서 바로 나오니 다시 보일 때 그냥 놓으면 됨)
    const mid = [], seen = (cam, g, c) => { sample(Math.max(Math.min(S0, C0), Math.min(Math.max(WE, C1), c)), mid, 0); const e = cam.matrixWorld.elements, x = mid[0] - e[12], y = mid[1] + 5 - e[13], z = mid[2] - e[14], d = Math.hypot(x, y, z); if (d < 60 || (g && Math.hypot(mid[0] - g.x, mid[2] - g.z) < 60)) return true; const f = -(x * e[8] + y * e[9] + z * e[10]); return f + 22 > d * 0.17 || (cam.userData.rear && d < 560); }; // (화면 가운데에서 80° 안: 화면 구석은 70°쯤, 나머지는 한 장 사이에 카메라가 도는 몫)
    const put = (F, m, c, a, b, w) => { if (c === null && m.off) { if (!m.sent) F.pa.addUpdateRange(m.at * 3, m.v.length / 2); return; } m.off = c === null; m.sent = false; place(F, m, c, a, b, w); F.pa.addUpdateRange(m.at * 3, m.v.length / 2); }; // (v는 점마다 여섯 → 자리 셋이라 절반)
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true }), cabs = Array.from({ length: NC }, () => copy(core)), cars = Array.from({ length: NG }, () => copy(down[0])), FA = fleet([...cabs, ...cars], mat); yield;

    // 객실의 글자판: 앞 문틀 안쪽은 몇 층 높이인지 알려 주는 불빛 글자, 뒤는 이름
    const NF = F1 - F0 + 1, ROWS = [...Array.from({ length: NF }, (_, i) => i + F0), 'name', 'to'], tw2 = 1024, th = 512, floorOf = (y) => Math.max(F0, Math.min(F1, Math.floor(F0 + 0.3 + (F1 - F0) * (y - T.ys[Math.round(S0 / ds)]) / (T.ys[Math.round(SW / ds)] - T.ys[Math.round(S0 / ds)]))));
    const map = canvasTex(tw2, th, (c) => ROWS.forEach((q, i) => { const x = i < 6 ? 0 : 512, y = (i % 6) * 85; rect(c, x, y, 512, 85, NAVY); rect(c, x + 4, y + 4, 504, 3, '#ffffff'); rect(c, x + 4, y + 78, 504, 3, '#ffffff'); if (q === 'name' || q === 'to') { word(c, q === 'to' ? Q0.to : Q0.name, x + 256, y + 44, 54, '#ffffff', 470); return; }
      word(c, Q0.to, x + 24, y + 45, 40, '#dfe6f2', 270, 'left'); poly(c, [[x + 322, y + 60], [x + 344, y + 26], [x + 366, y + 60]], '#ffffff'); word(c, q + '층', x + 436, y + 45, 60, '#ffffff', 124); })); // (글자판 칸은 12개까지: 층은 열 개)
    map.anisotropy = 4; const uvOf = (i) => { const u = (i < 6 ? 0 : 512) / tw2, v = 1 - ((i % 6) * 85 + 84) / th; return [u + 0.002, v, u + 0.498, v, u + 0.498, v + 83 / th, u + 0.002, v + 83 / th]; };
    const label = () => { const m = mould(Zs), put = (z, w, h0, h1, face, row) => { m.quad([z, 0, -face * w, h0], [z, 0, face * w, h0], [z, 0, face * w, h1], [z, 0, -face * w, h1], '#ffffff'); m.uv.push(...uvOf(row)); }; put(zE - 0.6, 4.9, 7.9, 9.55, -1, 0); put(-zE - 0.2, 4.9, 7.9, 9.55, -1, NF); put(zE + 0.2, 4.9, 7.9, 9.55, 1, NF + 1); // (문틀에서 0.15m 띄움)
      m.V = new Float32Array(m.v); return m; };
    const signs = Array.from({ length: NC }, label), FB = fleet(signs, new THREE.MeshBasicMaterial({ map }), true), uvA = FB.me.geometry.attributes.uv; yield;

    // ---------- 매 화면: 객실 줄을 옮김 ----------
    const flow = flows.findIndex((q) => Math.abs(q.k - V / GAP) < 1e-6), skin = flow >= 0 ? flows.splice(flow, 1)[0].tex : null; // 바닥 그림은 game.js의 시계 대신 객실 자리에 맞물림
    // 줄 전체가 하나로 늘 V쯤으로 흐름(P: 맨 아래 객실의 자리, N0부터 GAP 사이를 되풀이). 멈추거나 건너뛰지 않음:
    //  보는 차가 승강장으로 오는 동안(150m) 닿을 시각을 어림해서 그때 객실이 맞아떨어지게 줄을 조금 빠르게 · 느리게 하고, 타고 나면 그 차를 따라감. 중계에서 화면이 다른 차로 바뀌는 순간에만 바로 맞춤
    //  승강장의 객실은 제자리보다 앞서 나와 천천히 감(shown) → 차가 들어설 때 객실이 거의 다 나와 있음. 66m 뒤부터는 제자리라 바닥 그림과 맞물림
    const iA = Math.round((S0 - 150) / ds), iB = Math.round((SW + 20) / ds), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = (e) => e - Math.round((e + 4) / GAP) * GAP, shown = (n) => { const u = Math.min(1, (n - N0) / 66); return n + LEAD * (1 - u * u * (3 - 2 * u)); };
    const along = (p) => { let k = -1, m = 1e9; for (let i = iA; i <= iB; i++) { const u = p.y - T.ys[i]; if (u < -2 || u > 4) continue; const dx = p.x - T.xs[i], dz = p.z - T.zs[i], q = dx * dx + dz * dz; if (q < m) { m = q; k = i; } } return k < 0 || m > 225 ? -1 : k * ds + (p.x - T.xs[k]) * T.tx[k] + (p.z - T.zs[k]) * T.tz[k]; };
    let P = W0, Q = 0, go = V, sp = V, last = -1e9, who = null, s0 = -1; const cam0 = new THREE.Vector3();
    base.views.push((cam, g) => { // g: 보는 차의 자리 (주행 화면은 내 차, 중계는 비추는 차. game.js · cast.js가 넘겨줌)
      const t = performance.now(), ms = t - last, dt = clamp(ms / 1000, 0, 0.1), s = g ? along(g) : -1, cut = g !== who || ms > 400 || cam.position.distanceTo(cam0) > 14; last = t; who = g; cam0.copy(cam.position);
      if (s >= 0 && s0 >= 0 && !cut) { if (dt) sp += (clamp((s - s0) / dt, 0, 70) - sp) * (1 - Math.exp(-10 * dt)); } else sp = V; s0 = s; // sp: 보는 차의 빠르기
      let want = V, off = 0; if (s >= S0) { off = wrap(s - P); want = Math.min(sp, V) + clamp(3.6 * off, -20, 14); } // 탔음: 내 차가 객실 한가운데에 오도록 (발판으로 빨라지면 조금 앞으로 갔다가 돌아옴)
      else if (s >= 0) { const left = (S0 - s) / Math.max(26, sp * 0.93); off = wrap(S0 - V * left - P); want = V + clamp(off / Math.max(0.5, left), -20, 14) * clamp((sp - 12) / 10, 0, 1); } // 오는 중: 닿을 때 S0에 객실 한가운데가 오게 (서 있거나 기어가면 그냥 V)
      if (cut) { P += off; go = s < 0 ? V : Math.min(want, V); } else { go += (want - go) * (1 - Math.exp(-8 * dt)); P += go * dt; } P -= Math.floor((P - N0) / GAP) * GAP;
      Q = (Q + 15 * dt) % GAP; if (skin) { const v = 0.5 - P / GAP; skin.offset.y = v - Math.floor(v); } // (skin은 길 재질이 쓰는 바로 그 그림: 캠퍼스가 붙어 재질이 바뀌어도 같은 것)
      FA.pa.clearUpdateRanges(); FB.pa.clearUpdateRanges(); uvA.clearUpdateRanges();
      for (let k = 0; k < NC; k++) { const c = shown(P + k * GAP), q = c < WE + zE && seen(cam, g, c) ? c : null, S = signs[k]; put(FA, cabs[k], q, S0, WE, wall); put(FB, S, q, S0, WE, wall); if (q === null) continue; const r = floorOf(T.ys[Math.min(iB, Math.round(c / ds))]) - F0; if (S.row !== r) { S.row = r; S.told = false; uvA.array.set(uvOf(r), S.at * 2); } if (!S.told) { uvA.addUpdateRange(S.at * 2, 8); uvA.needsUpdate = true; } } // (층 글자는 바뀔 때만)
      for (let k = 0; k < NG; k++) { const c = C1 - Q - k * GAP; put(FA, cars[k], c < C0 || !seen(cam, g, c) ? null : c, C0, C1); }
      for (const F of [FA, FB]) if (F.pa.updateRanges.length) F.pa.needsUpdate = true; });

    // ---------- 서 있는 것: 탑 · 줄 (햇빛을 받는 통) ----------
    const at = (s, d) => { const o = []; sample(s, o, 0); return frame(o[0] + o[3] * d, o[1], o[2] + o[4] * d, Math.atan2(o[6], o[7])); }, hw = (s) => T.hl[Math.round(s / ds)];
    // 비스듬한 네모 기둥: F 틀의 [a, h, f] p → q (밑 너비 w0, 위 너비 w1). 관: a 방향으로 누운 둥근 막대
    const strut = (F, p, q, w0, w1, col, c2 = col) => { const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, z]) => [[p[0] + x * w0 / 2, p[1], p[2] + z * w0 / 2], [q[0] + x * w1 / 2, q[1], q[2] + z * w1 / 2]]); for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; F.face(a[0], b[0], b[1], a[1], col, c2); } };
    const tube = (F, a0, a1, h, f, r, n, col, cap = col) => { for (let i = 0; i < n; i++) { const A = i / n * TAU, D = (i + 1) / n * TAU, p = (a, q) => [a, h + Math.cos(q) * r, f + Math.sin(q) * r]; F.face(p(a0, D), p(a1, D), p(a1, A), p(a0, A), col); if (i && i < n - 1) { F.tri(p(a1, 0), p(a1, A), p(a1, D), C(cap)); F.tri(p(a0, 0), p(a0, D), p(a0, A), C(cap)); } } };
    const disc = (F, a, h, f, r, t, n, col, rim) => { for (let i = 0; i < n; i++) { const A = i / n * TAU, D = (i + 1) / n * TAU, p = (x, q) => [x, h + Math.cos(q) * r, f + Math.sin(q) * r]; F.face(p(a - t, D), p(a + t, D), p(a + t, A), p(a - t, A), rim); F.tri([a + t, h, f], p(a + t, A), p(a + t, D), C(col)); F.tri([a - t, h, f], p(a - t, D), p(a - t, A), C(col)); } }; // 옆을 보는 바퀴
    // 다리가 다른 길(위아래로 겹친 층 포함)에 걸리는지
    const hits = (p) => [T, ...T.links].some((R) => { for (let i = 0; i < R.N; i += 2) { const dx = p[0] - R.xs[i], dz = p[2] - R.zs[i]; if (dx * dx + dz * dz > 900) continue; const d = dx * R.nx[i] + dz * R.nz[i], a = dx * R.tx[i] + dz * R.tz[i]; if (Math.abs(a) < 2.5 && Math.abs(d) < (d > 0 ? R.hl[i] : R.hr[i]) + 1.7 && p[1] < R.ys[i] + 7.6 && p[1] > R.ys[i] - 1) return true; } return false; });
    const bad = []; for (const s of TW) { yield; const F = at(s, 0), w = hw(s), XR = w + 4.7, FT = Q0.feet && Q0.feet[TW.indexOf(s)]; let leg = 0;
      for (const sg of [1, -1]) for (const e of [1, -1]) { const top = [sg * XR, 15.2, e * 0.7], foot = (h) => [sg * (XR + (15.2 - h) * 0.05), h, e * (0.7 + (15.2 - h) * 0.055)]; let h = FT ? FT[leg++] - F.y : -10; for (let k = 0; k < 5 && !FT; k++) { const f = foot(h), p = F.pt(f); h = ground(p[0], p[2]) - F.y; } const b = foot(h);
        for (let y = h; y < 14; y += 3) if (hits(F.pt(foot(y)))) bad.push([s, sg, e, Math.round(y)]);
        const mid = foot(h * 0.45); strut(F, foot(h - 1.5), mid, 1.7, 1.35, GREY, WHITE); strut(F, mid, top, 1.35, 1.05, WHITE, WHITE); F.box(b[0], h - 1.5, b[2], 3.2, 2.4, 3.2, '#b9b8b2', { top: '#cfcec8' }); const q = F.pt(b); base.built.push([q[0], q[2], 4]);
        if (e > 0) for (let y = 11; y > h + 5; y -= 8.5) { const f = foot(y); F.box(f[0], y, 0, 0.6, 0.7, f[2] * 2 - 1, WHITE, { g: 1 }); const g = foot(y - 8.5); if (!lite && y - 8.5 > h + 3) strut(F, [g[0], y - 8.5, g[2] - 0.4], [f[0], y, 0.4 - f[2]], 0.36, 0.36, WHITE); } } // 두 다리 사이의 가로대와 빗대 (끝은 다리 안쪽 면을 0.2m쯤 파고든 자리까지만. 색은 다리와 같게: 멀리서 다리 둘이 겹쳐 한 면으로 보일 때 어두운 금처럼 안 보임)
      F.box(0, -2.7, 0, XR * 2 + 1.6, 1.5, 1.7, GREY, { under: true, top: WHITE }); // 길판을 받치는 들보
      const a0 = SIDE < 0 ? -(w + ROPE + 3) : -XR - 1.6, a1 = SIDE < 0 ? XR + 1.6 : w + ROPE + 3; tube(F, a0, a1, 15.4, 0, 1.05, 8, WHITE, NAVY);
      for (const [a, big] of [[-6.5, 1], [6.5, 1], [SIDE * (w + ROPE), 0]]) { const L = big ? 5.6 : 4; F.box(a, 13.7, 0, 0.5, 1, 0.9, STEEL); F.box(a, 13.15, 0, 0.34, 0.6, L, STEEL, { under: true }); for (let k = 0; k < (lite ? 2 : 4); k++) { const f = (k / (lite ? 1 : 3) - 0.5) * (L - 0.9); disc(F, a, CH + 0.52, f, 0.5, 0.2, 8, GREY, '#33383f'); } } } // 줄을 받치는 도르래 줄
    if (bad.length) console.warn('케이블카 탑 다리가 길에 걸림', JSON.stringify(bad));
    yield;
    const rope = (s0, s1, off, r, col, hOf, st = 5) => { let A = null; for (let s = s0; ; s = Math.min(s1, s + st)) { const o = []; sample(s, o, 0); const d = off(o[5]), q = { c: [o[0] + o[3] * d, o[1] + hOf(s, o), o[2] + o[4] * d], n: [o[3], 0, o[4]] }, G = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => [q.c[0] + q.n[0] * x * r, q.c[1] + y * r, q.c[2] + q.n[2] * x * r]);
      if (A) for (let i = 0; i < 4; i++) W0F.face(A[i], A[(i + 1) % 4], G[(i + 1) % 4], G[i], i > 1 ? '#3a4048' : col); A = G; if (s >= s1) break; } }, W0F = frame(0, 0, 0, 0);
    for (const sg of [1, -1]) rope(S0 - 2, SW, () => sg * 6.5, 0.17, '#59616b', (s, o) => o[9]); rope(S0 - 2, SW, () => 0, 0.09, '#59616b', (s, o) => o[9] + 0.5, 8); rope(C0 - 3, C1 + 3, (h) => SIDE * (h + ROPE), 0.13, '#59616b', (s, o) => o[9]); // 매다는 줄 둘 · 끄는 줄 · 내려가는 줄
  });
})();
