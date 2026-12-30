// 봇의 머리: 학습한 신경망으로 운전하는 봇 (서버 · 혼자 연습 · 학습 도구가 같이 씀)
//
// 원칙
//  - 차는 사람과 똑같음: 속도 · 가속 · 게이지에 아무 이득이 없고, Kart.step에 사람이 누를 수 있는 버튼(왼쪽 · 오른쪽 · 드리프트 · 브레이크 · 부스터 · 익시드)만 넣음
//  - 1초에 15번(HZ) 둘레를 보고(observe) 다음에 누를 버튼을 정함(think). 그 사이에는 누른 대로 있음
//  - 보는 것: 앞길의 모양(레이싱 라인 · 좌우 가장자리 · 높이 · 낭떠러지 · 얼음), 둘레의 차, 지형지물, 발판, 내 차 상태. 코스 이름은 안 봄 → 새 코스에서도 달림
//  - 신경망의 숫자(가중치)는 public/botnet.js. tools/ai/ 의 학습 도구가 만들어 냄 (고치는 법: tools/ai/README.md)
//  - 난이도는 차가 아니라 '손'의 차이: 반응이 늦음(lag) · 손이 느림(hold) · 어림이 어긋남(sloppy) · 못 쓰는 기술(noDrag · noIb · noSnake)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { let d = null; try { d = require('./botnet.js'); } catch (e) { d = null; } module.exports = factory(require('./track.js'), require('./kart.js'), d); }
  else root.Brain = factory(root.Track, root.Kart, root.BotNet);
})(typeof self !== 'undefined' ? self : this, function (Track, Kart, NET) {
  'use strict';
  const P = Kart.P, clamp = Kart.clamp, wrap = Kart.wrap;
  const HOLD = 8;            // 이만큼(1/120초 스텝)마다 한 번 정함 → 1초에 15번
  const PITCH = 3;           // 길 점 사이의 거리 (m)
  const pmod = (a, n) => ((a % n) + n) % n;

  // ---------- 달릴 길: 본 코스에 지름길 · 섬 사이 길을 끼워 넣은 한 바퀴 ----------
  // mask: 지름길 번호마다 한 비트 (1이면 그 길로 감). iv: 섬 사이 길을 고르는 번호 (0 = 가장 빠른 길)
  // 점마다: x · z(길 가운데) · nx · nz(왼쪽 방향) · y · hi · lo(왼쪽 · 오른쪽 가장자리까지, 왼쪽이 +) · d(레이싱 라인의 옆 자리) · lx · lz(라인의 자리)
  //  cs(처음부터의 거리) · pr(본 코스로 친 진행 거리) · cl(낭떠러지 1 왼쪽 2 오른쪽) · ice(접지력 배율이 1보다 모자란 만큼) · gj(1 끊긴 길, -1 점프대)
  const LINE = { edge: 3.4, cliff: 2.2, jump: 2.6, ban: 2.7, iter: 420, quick: 40, len: 0.15 };
  const paths = new WeakMap(), lo0 = { i: 0, s: 0, d: 0, nx: 0, nz: 0 };
  function routeTime(R) { // 섬 사이 길 하나를 지나는 데 걸리는 시간 어림
    const v = Float64Array.from({ length: R.N }, (_, i) => Math.min(R.v[i], 44)); let t = 0;
    for (let i = 1; i < R.N; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 50 * R.ds)); for (let i = R.N - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 40 * R.ds));
    for (let i = 0; i < R.N; i++) t += R.ds / Math.max(3, v[i]);
    return t;
  }
  let table = null, byLevel = null; // 코스마다 빠른 갈림길 (신경망 파일에 같이 들어 있음). byLevel: 실력마다 빠른 길이 다른 코스 { 코스: { 실력: 갈림길 비트 } }
  const usable = (L) => !L.dead && !(L.parent >= 0); // 끼워 넣을 수 있는 갈림길 (자동 이동 레일 · 뛰어넘는 지름길도)
  const plain = (L) => usable(L) && !L.rail && !L.nobot; // 재 보지 않은 새 코스에서도 그냥 가도 되는 갈림길
  // quick: 달리는 중에 급히 필요한 길 (밀려서 다른 길로 들어섬). 줄을 덜 다듬어서 화면이 멈칫하지 않게. lane: 섬을 고른 쪽과 다르게 지날 때 [T.routes 번호, 그 안의 길 번호]
  function pathOf(T, mask, iv, quick, lane) {
    let M = paths.get(T); if (!M) paths.set(T, M = new Map());
    if (!(T.routes && T.routes.length)) iv = 0; const key = mask * 8 + (iv | 0) + (lane ? ':' + lane : ''); let p = M.get(key); if (!p) M.set(key, p = makePath(T, mask, iv | 0, quick, lane));
    return p;
  }
  // 봇이 갈 길 고르기. cut: 빠른 길로 가는 봇인지. 재 본 코스는 신경망 파일에 적힌 가장 빠른 길(비슷하게 빠른 길이 여럿이면 봇마다 나눠서), 새 코스는 멀리 돌지 않는 지름길 모두(길이가 같은 갈림길은 절반씩)
  function choose(T, slot, cut, level) {
    if (!cut) { let m = 0; T.links.forEach((L, k) => { if (plain(L) && L.split && slot % 2) m |= 1 << k; }); return m; }
    const lv = byLevel && byLevel[T.id]; if (lv && lv[level] !== undefined) return lv[level];
    const t = table && table[T.id]; if (t && t.length) return t[slot % t.length];
    let m = 0; T.links.forEach((L, k) => { if (plain(L) && !L.long && (!L.split || slot % 2)) m |= 1 << k; }); return m;
  }
  // 봇들(slots: 봇 번호들, level: 실력)이 갈 길을 미리 계산해 둠 (안 하면 출발할 때 멈칫함). 조금씩 나눠서 하려면 돌려받은 목록을 하나씩 부름
  // more: 길을 놓치거나 옆 길로 밀렸을 때 갈아탈 길까지 (대기실 · 카운트다운에서 하나씩 해 두면 달리는 중에 멈칫하지 않음)
  function prepare(T, slots, level, more) { const out = [], seen = new Set(); for (const k of slots) { const m = choose(T, k, Kart.BOT.cutOf(k, level), level), iv = T.routes && T.routes.length ? k % 3 : 0, q = m * 8 + iv; if (seen.has(q)) continue; seen.add(q); out.push(() => pathOf(T, m, iv)); }
    if (more) for (const q of [...seen]) { (T.routes || []).forEach((g, r) => g.list.forEach((_, i) => out.push(() => pathOf(T, Math.floor(q / 8), q % 8, true, [r, i])))); for (let b = 0; b < T.links.length; b++) { const m = Math.floor(q / 8), e = (m ^ (1 << b)) * 8 + q % 8; if ((m >> b) & 1 && !seen.has(e)) { seen.add(e); out.push(() => pathOf(T, m ^ (1 << b), q % 8, true)); } } }
    return out; }
  function makePath(T, mask, iv, quick, lane) {
    // 1) 조각: 본 코스 · 갈림길 · 섬 사이 길 · 웜홀(건너뜀)을 차례로
    const src = [], brk = [], rt = {}; // rt: 섬마다 고른 길 번호
    // src: [길, 점 번호, 본 코스로 친 거리, 갈림길 번호(-1 = 본 코스)]
    const G = T.routes || [];
    const pick = (g) => { if (lane && G[lane[0]] === g) return g.list[lane[1]]; const L = g.list.map((R) => [routeTime(R), R]).sort((a, b) => a[0] - b[0]), ok = L.filter((q) => q[0] < L[0][0] * 1.12); return ok[iv % ok.length][1]; };
    const run = (C, k, a, b, prog) => { // 길 C의 a~b (m). 그 안의 섬 사이 길은 바꿔 끼움
      const gs = G.filter((g) => g.k === k && g.sB > a && g.sA < b).sort((p, q) => p.sA - q.sA); let u = a;
      const plain = (e) => { for (let i = Math.ceil(u / C.ds); i * C.ds < e; i++) { const j = C.open ? Math.min(C.N - 1, i) : pmod(i, C.N); src.push([C, j, prog(i * C.ds), k]); } u = e; };
      for (const g of gs) {
        const s0 = Math.max(a, g.sA), s1 = Math.min(b, g.sB); if (s0 < u) continue; plain(s0);
        const R = pick(g); rt[G.indexOf(g)] = g.list.indexOf(R); const n0 = Math.round((s0 - g.sA) / (g.sB - g.sA) * (R.N - 1)), n1 = Math.round((s1 - g.sA) / (g.sB - g.sA) * (R.N - 1));
        for (let i = n0; i < n1; i++) src.push([R, i, prog(g.sA + (g.sB - g.sA) * i / (R.N - 1)), k, C, g.sA + (g.sB - g.sA) * i / (R.N - 1)]);
        u = s1;
      }
      plain(b);
    };
    const id = (s) => s;
    const main = (a, b) => {
      if (T.warp && a < T.warp.s0 && b > T.warp.s1) { run(T, -1, a, T.warp.s0, id); brk.push(src.length - 1); run(T, -1, T.warp.s1 + 4, b, id); } else run(T, -1, a, b, id);
    };
    const at = (s, k) => T[k][pmod(Math.round(s / T.ds), T.N)], chosen = []; T.links.forEach((L, k) => { if ((mask >> k) & 1 && usable(L) && Math.hypot(L.xs[0] - at(L.sA, 'xs'), L.zs[0] - at(L.sA, 'zs')) < 15) chosen.push([L, k]); }); // (다른 갈림길 안에서만 들어갈 수 있는 길은 뺌)
    chosen.sort((a, b) => a[0].sA - b[0].sA);
    let u = 0; const last = chosen[chosen.length - 1]; if (last) { const e = last[0].sA + pmod(last[0].sB - last[0].sA, T.len); if (e > T.len) u = e - T.len; }
    const begin = u, used = [];
    for (const [L, k] of chosen) {
      const skip = pmod(L.sB - L.sA, T.len); if (L.sA < u) continue;
      main(u, L.sA); used.push(k); run(L, k, 0, L.len, (s) => L.sA + skip * s / L.len); u = L.sA + skip;
    }
    if (u < T.len + begin - 1e-6) { if (begin > 0 || u < T.len) main(u, T.len); }
    // 2) PITCH m마다 한 점
    let real = 0; for (const k of used) real |= 1 << k;
    const keep = []; { let acc = PITCH; for (let i = 0; i < src.length; i++) { if (acc >= PITCH - 0.01 || brk.includes(i) || brk.includes(i - 1)) { keep.push(i); acc = 0; } const a = src[i], b = src[(i + 1) % src.length]; acc += Math.min(4, Math.hypot(b[0].xs[b[1]] - a[0].xs[a[1]], b[0].zs[b[1]] - a[0].zs[a[1]])); } }
    const N = keep.length, F = () => new Float64Array(N), F1 = () => new Float64Array(N + 1);
    const p = { T, mask: real, iv, rt, N, x: F(), z: F(), y: F(), nx: F(), nz: F(), hi: F(), lo: F(), d: F(), lx: F(), lz: F(), cs: F1(), pr: F1(), yaw: F(), cl: new Uint8Array(N), ice: new Float32Array(N), gj: new Int8Array(N), brk: -1, len: 0, im: new Int32Array(T.N).fill(-1), il: T.links.map(() => null), lk: new Int8Array(N), sh: F(), pads: [], slow: [], sig: [], ent: [] };
    const breaks = new Set(brk);
    for (let n = 0; n < N; n++) {
      const [C, i, pr, k, B, bs] = src[keep[n]]; p.x[n] = C.xs[i]; p.z[n] = C.zs[i]; p.nx[n] = C.nx[i]; p.nz[n] = C.nz[i]; p.pr[n] = pr; p.lk[n] = k;
      if (breaks.has(keep[n])) p.brk = n;
      const D = B || C, bi = B ? (B.open ? Math.min(B.N - 1, Math.round(bs / B.ds)) : pmod(Math.round(bs / B.ds), B.N)) : i; p.y[n] = D.ys[bi]; // (섬 사이 길: 폭은 가장 가까운 벽까지, 나머지는 그 자리의 길 것)
      let a, b; if (B) { a = -C.room[i]; b = C.room[i]; } else { a = -C.hr[i]; b = C.hl[i]; }
      if (!B && D !== T) { // 갈림길이 아직(벌써) 본 코스 위를 지나는 어귀: 본 코스의 폭까지 씀
        Track.locate(T, p.x[n], p.z[n], null, 0, lo0, p.y[n]); const m = lo0.i;
        if (Math.abs(T.ys[m] - p.y[n]) < 1.5 && lo0.d < T.hl[m] - 1 && -lo0.d < T.hr[m] - 1 && T.tx[m] * C.tx[i] + T.tz[m] * C.tz[i] > 0.85) { a = Math.min(a, -T.hr[m] - lo0.d); b = Math.max(b, T.hl[m] - lo0.d); }
      }
      p.lo[n] = a; p.hi[n] = b; p.cl[n] = D.cl ? D.cl[bi] : 0;
      let g = T.grip || 1; if (D === T && T.gp) g *= Math.min(1, T.gp[bi]); const s = bi * D.ds; for (const z of D.zones || []) if (z.k === 3 && s >= z.s0 && s <= z.s1) { g *= T.iceGrip || P.ICE_GRIP; break; }
      p.ice[n] = 1 - g; if (D.gap && D.gap[bi]) p.gj[n] = 1; else for (const j of D.jumps) if (s >= j[0] - 1 && s <= j[1] + 1) p.gj[n] = -1;
      if (D === T) p.im[bi] = n; else { if (!p.il[k]) p.il[k] = new Int32Array(D.N).fill(-1); p.il[k][bi] = n; }
    }
    // 갈림길이 본 코스의 옆쪽에서 시작하거나 끝나면(방향은 나란함) 그 자리에서 길이 옆으로 툭 꺾이므로, 갈림길 쪽 점들을 옆으로 밀어 비스듬히 이어지게 (sh: 민 거리, 왼쪽 +). 차가 그 옆을 지날 때 길을 벗어난 것으로 잘못 보지 않게
    for (let n = 0; n < N; n++) {
      const m = (n + 1) % N; if (p.lk[n] === p.lk[m] || n === p.brk) continue; const e = (p.x[m] - p.x[n]) * p.nx[n] + (p.z[m] - p.z[n]) * p.nz[n], J = Math.abs(e); if (J < 0.8 || J > 12 || p.nx[n] * p.nx[m] + p.nz[n] * p.nz[m] < 0.86) continue;
      const inn = p.lk[m] >= 0, k = inn ? p.lk[m] : p.lk[n], M = Math.max(4, Math.ceil(J * 4 / PITCH)), i0 = inn ? m : n;
      for (let q = 0; q < M; q++) { const i = pmod(inn ? i0 + q : i0 - q, N); if (p.lk[i] !== k || p.nx[i] * p.nx[i0] + p.nz[i] * p.nz[i0] < 0.86) break; const w = 1 - q / M, o = (inn ? -e : e) * w * w * (3 - 2 * w); p.x[i] += p.nx[i] * o; p.z[i] += p.nz[i] * o; p.hi[i] -= o; p.lo[i] -= o; p.sh[i] += o; }
    }
    const fill = (A, loop) => { let v = -1; for (let i = 0; i < A.length; i++) { if (A[i] >= 0) v = A[i]; else if (v >= 0) A[i] = v; } if (loop && v >= 0) for (let i = 0; i < A.length && A[i] < 0; i++) A[i] = v; };
    // 본 코스 점 번호 → 이 길의 점 번호 (지름길로 건너뛴 자리는 -1로 둠)
    { const skipd = new Uint8Array(T.N); for (const k of used) { const L = T.links[k], w = pmod(L.sB - L.sA, T.len); for (let s = 4; s < w - 4; s++) skipd[pmod(Math.round((L.sA + s) / T.ds), T.N)] = 1; } const own = p.im.slice(); fill(p.im, true); for (let i = 0; i < T.N; i++) if (skipd[i]) p.im[i] = -1;
      for (const k of used) { let i = pmod(Math.round(T.links[k].sB / T.ds) - Math.ceil(4 / T.ds), T.N), n = i, e = 0; while (own[n] < 0 && e++ < 40) n = (n + 1) % T.N; if (own[n] >= 0) for (; i !== n; i = (i + 1) % T.N) if (!skipd[i]) p.im[i] = own[n]; } } // (만나는 곳 바로 뒤의 점은 갈림길 앞이 아니라 그다음 점으로)
    for (const A of p.il) if (A) { fill(A, false); const e = A.findIndex((v) => v >= 0); if (e > 0) A.fill(A[e], 0, e); }
    p.pr[N] = p.pr[0] + T.len;
    for (let n = 0; n < N; n++) { const m = (n + 1) % N; p.cs[n + 1] = p.cs[n] + (n === p.brk ? 4 : Math.hypot(p.x[m] - p.x[n], p.z[m] - p.z[n])); p.yaw[n] = Math.atan2(-p.nz[n], p.nx[n]); }
    p.len = p.cs[N];
    steep(p); line(p, quick ? LINE.quick : LINE.iter); evenPad(p); extras(p);
    return p;
  }
  // 가파르게(HOP.g 넘게) 오르면서 급하게(반지름 1/HOP.k m 안쪽) 도는 굽이: 안쪽으로 붙으면 오르막이 갑자기 줄어 차가 떠서 벽을 넘어감(민사고 다이브 s 850). p.hop: 안쪽이 오른쪽이면 1, 왼쪽이면 -1 → 선이 가운데보다 안쪽으로 안 들어가게
  const HOP = { g: 0.3, k: 1 / 25, back: 5, fwd: 4 }; // back · fwd: 앞뒤로 몇 점(3m)까지 더
  function steep(p) {
    const N = p.N, R = new Int8Array(N); p.hop = new Int8Array(N);
    for (let n = 0; n < N; n++) {
      const a = pmod(n - 1, N), b = (n + 1) % N; if (n === p.brk || a === p.brk || p.gj[n]) continue;
      const l = p.cs[n + 1] - p.cs[n] + p.cs[a + 1] - p.cs[a]; if ((p.y[b] - p.y[a]) / l >= HOP.g && Math.abs(wrap(p.yaw[b] - p.yaw[a])) / l >= HOP.k) R[n] = Math.sin(p.yaw[b]) * p.nx[a] + Math.cos(p.yaw[b]) * p.nz[a] > 0 ? 1 : -1;
    }
    for (let n = 0; n < N; n++) if (R[n]) for (let e = -HOP.back; e <= HOP.fwd; e++) p.hop[pmod(n + e, N)] = R[n];
  }
  // 갈림길의 점프대 바로 앞에서 길 한쪽 바닥이 낮으면(본 길과 섞이는 곳. 케이블카 벼랑 지름길) 그쪽으로 밀린 차가 턱에 걸려 떠서 점프대를 못 밟음 → 점프대 앞뒤로 선을 고른 쪽으로 PADS.d m 옮김
  const PADS = { d: 2.5, lead: 14, ramp: 8, step: 0.4 }; // lead: 점프대 몇 m 앞부터 · ramp: 몇 m에 걸쳐 · step: 턱이 이만큼(m) 넘게 차이 날 때만
  function evenPad(p) {
    const T = p.T, o = {};
    for (const J of T.launch || []) {
      if (J.k < 0 || !((p.mask >> J.k) & 1)) continue; const L = J.C, h = [0, 0];
      for (const q of [0, 1]) for (let s = J.s0 - 7; s <= J.s0 - 1; s++) {
        const i = Math.max(0, Math.round(s / L.ds)), d = (q ? 1 : -1) * Math.min(3, L.half - 1.5), x = L.xs[i] + L.nx[i] * d, z = L.zs[i] + L.nz[i] * d;
        Track.locate(T, x, z, null, 0, o, L.ys[i]); const e = Math.abs(Track.groundAt(T, x, z, o.i, {}, L.ys[i]) - L.ys[i]); if (e < 3) h[q] = Math.max(h[q], e);
      }
      const side = h[0] - h[1] > PADS.step ? 1 : h[1] - h[0] > PADS.step ? -1 : 0; if (!side) continue;
      for (let n = 0; n < p.N; n++) {
        if (p.lk[n] !== J.k) continue; const u = J.s0 - pmod(p.pr[n] - L.sA, T.len) / pmod(L.sB - L.sA, T.len) * L.len; if (u > PADS.lead + PADS.ramp || u < -10) continue;
        const w = u > PADS.lead ? 1 - (u - PADS.lead) / PADS.ramp : u < -2 ? 1 + (u + 2) / 8 : 1, v = clamp(p.d[n] + side * PADS.d * w, p.lo[n] + 0.8, p.hi[n] - 0.8);
        p.d[n] = v; p.lx[n] = p.x[n] + p.nx[n] * v; p.lz[n] = p.z[n] + p.nz[n] * v;
      }
    }
  }
  // 3) 레이싱 라인: 6m마다의 점을 옆으로만 옮기며 덜 꺾이고 짧게 (이어 붙인 길 전체에). 길 위의 바나나 · 지형지물 · 감속 지대는 빈 틈으로, 발판은 꼭 밟게
  function line(p, iter) {
    const T = p.T, N = p.N, st = 2, M = Math.floor(N / st), at = (i) => pmod(i, M), F = () => new Float64Array(M);
    const lo = F(), hi = F(), d = F(), px = F(), pz = F(), ks = (i) => i * st;
    const put = (i, e) => { const k = ks(i); d[i] = e; px[i] = p.x[k] + p.nx[k] * e; pz[i] = p.z[k] + p.nz[k] * e; };
    const near = (k, m, f) => { for (let e = -m; e <= m; e++) f(pmod(k + e, N)); };
    for (let i = 0; i < M; i++) {
      const k = ks(i); let a = -1e9, b = 1e9, mL = 0, mR = 0, jm = 0;
      near(k, 2, (q) => { a = Math.max(a, p.lo[q]); b = Math.min(b, p.hi[q]); if (p.cl[q] & 2) mL = LINE.cliff; if (p.cl[q] & 1) mR = LINE.cliff; });
      near(k, 11, (q) => { if (p.gj[q]) jm = LINE.jump; });
      const E = Math.min(LINE.edge, 0.42 * (b - a)); mL = Math.max(mL, jm); mR = Math.max(mR, jm); a += E + mL; b -= E + mR; if (a > b) a = b = (a + b) / 2;
      if (p.hop[k] > 0) b = Math.max(a, Math.min(b, 0)); else if (p.hop[k] < 0) a = Math.min(b, Math.max(a, 0));
      lo[i] = a; hi[i] = b;
    }
    // 이 길 위의 자리로 옮겨서: 막힌 자리 [cs, 앞뒤 반길이, 가운데 d, 반폭] · 꼭 밟을 자리
    const bad = [], good = [];
    const onPath = (x, z, y, f) => { let bi = -1, bd = 1e9; for (let n = 0; n < N; n++) { const ax = x - p.x[n], az = z - p.z[n], q = ax * ax + az * az; if (q < bd && Math.abs(y - p.y[n]) < 3) { bd = q; bi = n; } } if (bi < 0) return; const e = (x - p.x[bi]) * p.nx[bi] + (z - p.z[bi]) * p.nz[bi]; if (bd < 900 && e > p.lo[bi] - 2 && e < p.hi[bi] + 2 && Math.abs((x - p.x[bi]) * p.nz[bi] - (z - p.z[bi]) * p.nx[bi]) < 6) f(bi, e); };
    for (const b of T.bananas) if (!b.fly) onPath(b.x, b.z, b.y, (n, e) => bad.push([n, 1, e, LINE.ban]));
    for (const o of T.obs) { if (o.mv && o.mv.lap) continue; const R = o.mv ? o.mv.R : 0, x = o.mv ? o.mv.cx : o.x, z = o.mv ? o.mv.cz : o.z; onPath(x, z, o.y, (n, e) => bad.push([n, 1 + Math.round((o.r + (o.mv && o.mv.mode === 'side' ? 0 : R)) / PITCH), e, o.r + R + 2.2])); }
    const spans = (C, k, s0, s1, f) => { for (let n = 0; n < N; n++) if (p.lk[n] === k) { const u = k < 0 ? p.pr[n] : (p.pr[n] - C.sA) / pmod(C.sB - C.sA, T.len) * C.len; let e = u - (s0 + s1) / 2; if (k < 0) { if (e > T.len / 2) e -= T.len; else if (e < -T.len / 2) e += T.len; } if (Math.abs(e) <= (s1 - s0) / 2 + 1.5) f(n); } };
    [T, ...T.links].forEach((C, q) => { if (C.rail) return; for (const z of C.zones || []) { if (z.k === 2 || z.k === 4) spans(C, q - 1, z.s0, z.s1, (n) => { const a = Math.max(z.d0 - p.sh[n], p.lo[n]), b = Math.min(z.d1 - p.sh[n], p.hi[n]); bad.push([n, 0, (a + b) / 2, (b - a) / 2 + 2]); }); else if (z.k === 1) spans(C, q - 1, z.s0, z.s1, (n) => good.push([n, 0, z.d0 - p.sh[n] + 1.5, z.d1 - p.sh[n] - 1.5])); } });
    for (const q of T.pads) { const C = q.link || T, i = C.open ? clamp(Math.round(q.s / C.ds), 0, C.N - 1) : pmod(Math.round(q.s / C.ds), C.N), x = C.xs[i] + C.nx[i] * q.d, z = C.zs[i] + C.nz[i] * q.d; onPath(x, z, C.ys[i], (n, e) => good.push([n, 1, e - q.w / 2 + 1, e + q.w / 2 - 1])); }
    const idx = (n) => at(Math.round(n / st)), each = (n, r, f) => { const a = Math.floor((n - r) / st), b = Math.ceil((n + r) / st); for (let i = a; i <= b; i++) f(at(i)); };
    for (const g of good) each(g[0], g[1], (i) => { const l = Math.max(lo[i], g[2]), r = Math.min(hi[i], g[3]); if (l <= r) { lo[i] = l; hi[i] = r; } });
    for (let i = 0; i < M; i++) put(i, clamp(0, lo[i], hi[i]));
    const B = LINE.len, W = 1.6 / (6 + 2 * B), hop = p.brk >= 0 ? idx(p.brk) : -9;
    const relax = (iter) => { for (let it = 0; it < iter; it++) for (let i = 0; i < M; i++) {
      if (lo[i] === hi[i] || (hop >= 0 && Math.abs(i - hop) < 4)) continue;
      const a2 = at(i - 2), a1 = at(i - 1), b1 = at(i + 1), b2 = at(i + 2), ex = px[a1] - 2 * px[i] + px[b1], ez = pz[a1] - 2 * pz[i] + pz[b1];
      const gx = px[a2] - 2 * px[a1] + 2 * px[i] - 2 * px[b1] + px[b2] - (2 + B) * ex, gz = pz[a2] - 2 * pz[a1] + 2 * pz[i] - 2 * pz[b1] + pz[b2] - (2 + B) * ez, k = ks(i);
      put(i, clamp(d[i] - W * (p.nx[k] * gx + p.nz[k] * gz), lo[i], hi[i]));
    } };
    relax(iter);
    if (bad.length) {
      const H = Array.from({ length: M }, () => []); for (const q of bad) each(q[0], q[1], (i) => H[i].push([q[2] - q[3], q[2] + q[3]]));
      for (let i = 0; i < M; i++) { const h = H[i]; if (!h.length || lo[i] === hi[i]) continue; h.sort((a, b) => a[0] - b[0]); // 지금 줄에서 가장 가까운 빈 틈
        let u = lo[i], best = 1e9, l = lo[i], r = hi[i]; for (let k = 0; k <= h.length; k++) { const e = k < h.length ? Math.min(h[k][0], hi[i]) : hi[i]; if (e >= u) { const q = Math.abs(clamp(d[i], u, e) - d[i]) + (e - u < 1 ? 2 : 0); if (q < best) { best = q; l = u; r = e; } } if (k < h.length) u = Math.max(u, h[k][1]); }
        lo[i] = l; hi[i] = r; put(i, clamp(d[i], l, r)); }
      relax(iter);
    }
    for (let n = 0; n < N; n++) { const u = n / st, i = Math.floor(u), f = u - i, e = d[at(i)] + (d[at(i + 1)] - d[at(i)]) * f, v = clamp(e, p.lo[n] + 0.8, Math.max(p.lo[n] + 0.8, p.hi[n] - 0.8)); p.d[n] = v; p.lx[n] = p.x[n] + p.nx[n] * v; p.lz[n] = p.z[n] + p.nz[n] * v; }
  }
  // 길 위의 발판 · 감속 지대 · 때를 맞춰야 하는 것(건널목 · 셔터 · 프레스)을 이 길의 거리(cs)로
  function extras(p) {
    const T = p.T, N = p.N;
    const find = (C, k, s) => { // 길 C의 s가 이 길의 어디인지 (없으면 -1)
      const i = C.open ? clamp(Math.round(s / C.ds), 0, C.N - 1) : pmod(Math.round(s / C.ds), C.N), A = k < 0 ? p.im : p.il[k]; return A ? A[i] : -1;
    };
    const lat = (n, x, z) => (x - p.x[n]) * p.nx[n] + (z - p.z[n]) * p.nz[n], along = (n, x, z) => (x - p.x[n]) * -p.nz[n] + (z - p.z[n]) * p.nx[n];
    const put = (list, C, k, s, d, o) => { const n = find(C, k, s); if (n < 0) return; const i = C.open ? clamp(Math.round(s / C.ds), 0, C.N - 1) : pmod(Math.round(s / C.ds), C.N), x = C.xs[i] + C.nx[i] * d, z = C.zs[i] + C.nz[i] * d; list.push(Object.assign({ u: p.cs[n] + clamp(along(n, x, z), -6, 6), d: lat(n, x, z) }, o)); };
    for (const q of T.pads) { const C = q.link || T, k = q.link ? T.links.indexOf(q.link) : -1; put(p.pads, C, k, q.s, q.d, { w: q.w / 2, len: q.len }); }
    [T, ...T.links].forEach((C, q) => { if (C.rail) return; for (const z of C.zones || []) { const d0 = Math.max(z.d0, -30), d1 = Math.min(z.d1, 30); if (z.k === 1) put(p.pads, C, q - 1, z.s0, (d0 + d1) / 2, { w: (d1 - d0) / 2, len: z.s1 - z.s0 }); else if (z.k === 2 || z.k === 4) put(p.slow, C, q - 1, z.s0, (d0 + d1) / 2, { w: (d1 - d0) / 2, len: z.s1 - z.s0 }); } });
    for (const R of T.trains) for (const X of R.xs) put(p.sig, T, -1, X.s, 0, { kind: 1, R, X, w: 30 });
    T.links.forEach((L, k) => { if (L.gate) put(p.sig, L, k, L.gate.s, 0, { kind: 2, G: L.gate, w: 30 }); });
    for (const q of T.presses) put(p.sig, q.C, q.C === T ? -1 : T.links.indexOf(q.C), q.s, q.d, { kind: 3, G: q, w: q.w / 2 });
    p.il.forEach((A, k) => { // 갈림길 입구: 거리 · 얼마나 꺾어 들어가는지(왼쪽 +) · 들어간 뒤 60m에서 가장 좁은 반폭
      if (!A || A[0] < 0) return; const n = A[0], y0 = p.yaw[pmod(n - 3, N)]; let q = 0, w = 99; for (let e = 0; e <= 20; e++) { const i = pmod(n + e, N), a = wrap(p.yaw[i] - y0); if (e <= 12 && Math.abs(a) > Math.abs(q)) q = a; w = Math.min(w, (p.hi[i] - p.lo[i]) / 2); } p.ent.push({ u: p.cs[n], k, turn: q, w });
    });
    for (const A of [p.pads, p.slow, p.sig, p.ent]) A.sort((a, b) => a.u - b.u);
  }

  // ---------- 봇 하나의 상태 ----------
  // o: { slot: 봇 번호 · cut: 빠른 길로 갈지 (갈 길을 스스로 고름) · level: 봇의 실력(실력마다 빠른 길이 다른 코스에서 씀), 또는 mask: 갈 지름길들 · iv: 섬 사이 길, lag: 반응이 늦는 정도(번), hold: 몇 번에 한 번만 새로 정하는지(1 ~ 3), sloppy: 어림이 어긋나는 정도(m), noDrag · noIb · noSnake: 못 쓰는 기술, rest: 드리프트를 하고 나서 쉬는 시간(초), save: 찬 부스터를 묵혀 두는 시간(초), care: 굽이 앞에서 브레이크로 줄이는 정도, risk: 건널목에서 무리하는 비율(1 = 스스로 어림), rnd: 난수 }
  function agent(o) {
    return Object.assign({ mask: 0, want: 0, iv: 0, lag: 0, hold: 1, sloppy: 0, noDrag: 0, noIb: 0, noSnake: 0, rest: 0, save: 0, care: 0, risk: 1, temp: 0, mir: 1, rnd: Math.random,
      P: null, i: 0, a: 0, d: 0, wait: 0, tick: 0, tr: 1e9, tb: 0, slo: 0, tt: 0, back: 0, rec: 0, b0: 0, jam: 0, q: [], pv: 1, nz: 0, lane: null, last: 1, h1: 1, h2: 1, h3: 1, is: 0, id: false, ib: false, ovr: false, T: null }, o, { want: (o && o.mask) || 0, wait: o && o.slot >= 0 ? o.slot % HOLD : 0 }); // (wait: 봇마다 생각하는 때를 엇갈리게. 한꺼번에 하면 그 화면만 늦어짐)
  }
  const loc = { i: 0, s: 0, d: 0, nx: 0, nz: 0 };
  // 길 p의 점 i0 둘레(앞 f칸 · 뒤 b칸)에서 (x, z)에 가장 가까운 자리 → A.i · A.a(그 점에서 앞으로 간 거리) · A.d(옆 자리)
  function seek(A, p, x, z, y, i0, b, f) {
    const N = p.N; let best = 1e18, bi = i0, bt = 0;
    for (let k = -b; k <= f; k++) {
      const i = pmod(i0 + k, N); if (i === p.brk || Math.abs(p.y[i] - y) > 9) continue; const j = i + 1 === N ? 0 : i + 1, ex = p.x[j] - p.x[i], ez = p.z[j] - p.z[i], l2 = ex * ex + ez * ez || 1; let t = ((x - p.x[i]) * ex + (z - p.z[i]) * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - p.x[i] - ex * t, dz = z - p.z[i] - ez * t, q = dx * dx + dz * dz; if (q < best) { best = q; bi = i; bt = t; }
    }
    const j = bi + 1 === N ? 0 : bi + 1, nx = p.nx[bi] + (p.nx[j] - p.nx[bi]) * bt, nz = p.nz[bi] + (p.nz[j] - p.nz[bi]) * bt;
    A.i = bi; A.t = bt; A.a = bt * (p.cs[bi + 1] - p.cs[bi]); A.d = (x - p.x[bi] - (p.x[j] - p.x[bi]) * bt) * nx + (z - p.z[bi] - (p.z[j] - p.z[bi]) * bt) * nz;
    return best;
  }
  // 섬이 있는 곳에서 지금 어느 길에 들어가 있는지 → [T.routes 번호, 길 번호] (고른 길 그대로면 null). k: 본 코스 -1 또는 갈림길 번호, s: 그 길의 거리
  function laneAt(T, k, s, x, z) {
    const G = T.routes || []; for (let i = 0; i < G.length; i++) { const g = G[i]; if (g.k !== k || s < g.sA || s > g.sB) continue; let b = -1, bd = 1e9; g.list.forEach((R, r) => { for (let n = 0; n < R.N; n++) { const a = x - R.xs[n], c = z - R.zs[n], q = Math.max(0, Math.sqrt(a * a + c * c) - R.room[n] * 0.5); if (q < bd) { bd = q; b = r; } } }); return b < 0 ? null : [i, b]; }
    return null;
  }
  const edge = (A, p) => { const j = A.i + 1 === p.N ? 0 : A.i + 1; A.hi = p.hi[A.i] + (p.hi[j] - p.hi[A.i]) * A.t; A.lo = p.lo[A.i] + (p.lo[j] - p.lo[A.i]) * A.t; };
  // 차가 지금 길의 어디에 있는지. 밀려나거나 떨어졌다 돌아와서 고른 길 밖에 있으면, 실제로 있는 길에 맞춰 길을 바꿈 (다시 만나는 곳을 지나면 원래대로)
  function follow(A, c, T) {
    let p = A.P; const y = c.air ? c.ly : c.y;
    if (A.T !== T) { A.T = T; A.P = p = null; if (A.slot >= 0) { A.want = choose(T, A.slot, A.cut, A.level); A.iv = A.slot % 3; } A.want = A.mask = pathOf(T, A.want, A.iv).mask; }
    if (p) {
      const far = seek(A, p, c.x, c.z, y, A.i, 6, 10); edge(A, p);
      const M = c.hang > 1 ? 8 : 1.5; // (길 가장자리에 걸쳐 바퀴가 뜬 동안에는 조금 더 벗어나도 아직 이 길: 옆의 다른 길로 옮겨 치면 앞길이 통째로 딴 길로 보임)
      if (A.d < A.hi + M && A.d > A.lo - M && far < A.d * A.d + 9) {
        if (A.mask !== A.want && p.lk[A.i] < 0) { // 원래 고른 길로 되돌릴 수 있는지: 다른 비트의 갈림길 구간(어귀 80m 앞 ~ 만나는 곳) 밖이면
          const s = p.pr[A.i]; let m = A.mask; for (let k = 0; k < T.links.length; k++) if (((A.mask ^ A.want) >> k) & 1) { const L = T.links[k], e = pmod(s - (L.sA - 60), T.len); if (e > pmod(L.sB - L.sA, T.len) + 66 || (e < 45 && s < L.sA)) m ^= 1 << k; }
          if (m !== A.mask) { const q = pathOf(T, m, A.iv, true), n = q.im[c.hi >= 0 ? c.hi : 0]; if (n >= 0) { A.mask = m; A.P = q; seek(A, q, c.x, c.z, y, n, 8, 8); edge(A, q); } }
        }
        if (A.lane) { const g = T.routes[A.lane[0]], e = p.pr[A.i] - (g.k < 0 ? g.sB : T.links[g.k].sB); if (p.lk[A.i] < 0 && pmod(e, T.len) < T.len / 2 && pmod(e, T.len) > 4) { const q = pathOf(T, A.mask, A.iv, true), n = q.im[c.hi >= 0 ? c.hi : 0]; if (n >= 0) { A.lane = null; A.P = q; seek(A, q, c.x, c.z, y, n, 8, 8); edge(A, q); } } } // (섬을 다 지나면 고른 길로)
        return;
      }
    }
    if (p) for (let k = 0; k < T.links.length; k++) if ((A.mask >> k) & 1) { // 옆으로 꺾어 들어가는 갈림길의 입구 앞을 지나는 중: 입구 폭 안이면 아직 들어갈 수 있음 (놓친 것이 아님)
      const L = T.links[k], ex = c.x - L.xs[0], ez = c.z - L.zs[0], a = ex * L.tx[0] + ez * L.tz[0], b = ex * L.nx[0] + ez * L.nz[0], n = p.il[k] ? p.il[k][0] : -1; if (n < 0 || a > 0 || a < -30 || b > L.hl[0] + 2 || b < -L.hr[0] - 2 || Math.abs(L.ys[0] - y) > 3 || Math.abs(c.d) > T.hl[c.hi] + T.hr[c.hi]) continue;
      A.i = n; A.t = A.a = 0; A.d = b - p.sh[n]; edge(A, p); return;
    }
    if (p && c.rail > 1 && (A.mask >> (c.rail - 2)) & 1) return; // 레일에 실려 가는 중 (끌려가며 조금 벗어난 것)
    // 처음이거나 길에서 벗어남: 실제로 있는 길을 찾음
    const k = Track.linkAt(T, c.x, c.z, loc, 1); let on = k >= 0 && Math.abs(Track.yAt(T.links[k], loc.s) - y) < Track.LAYER ? k : -1, ls = loc.s;
    let hi = c.hi, s = c.s; if (!(hi >= 0)) { Track.locate(T, c.x, c.z, null, 0, loc, y); hi = loc.i; s = loc.s; }
    const inMain = Math.abs(c.d) <= (c.d > 0 ? T.hl : T.hr)[hi] + 1.5 && Track.sameLevel(T, s, y);
    if (on < 0 && !inMain) { let near = Math.abs(c.d) - (c.d > 0 ? T.hl : T.hr)[hi]; if (near > 25) T.links.forEach((L, q) => { // 어느 길 위도 아님 (벽 없는 맨땅으로 벗어남): 본 코스가 25m 넘게 떨어져 있으면 가장 가까운 갈림길로(가까우면 본 코스로 돌아가는 편이 빠름). 안 그러면 100m 넘게 떨어진 본 코스를 보고 벽에 대고 달리며 영영 못 나옴 (토우 성곽길의 발굴장)
      if (!usable(L)) return; Track.locate(L, c.x, c.z, null, 0, loc, y); const e = Math.abs(loc.d) - (loc.d > 0 ? L.hl : L.hr)[loc.i]; if (!loc.end && e < near && Math.abs(Track.yAt(L, loc.s) - y) < Track.LAYER) { near = e; on = q; ls = loc.s; } }); }
    let m = p ? A.mask : A.want;
    if (on >= 0 && usable(T.links[on]) && !(inMain && ls < 12)) { const L = T.links[on]; m |= 1 << on; for (let q = 0; q < T.links.length; q++) if (q !== on && (m >> q) & 1) { const O = T.links[q], a = pmod(O.sA - L.sA, T.len), w = pmod(L.sB - L.sA, T.len), v = pmod(L.sA - O.sA, T.len), w2 = pmod(O.sB - O.sA, T.len); if (a < w || v < w2) m &= ~(1 << q); } }
    else for (let q = 0; q < T.links.length; q++) if ((m >> q) & 1) { const L = T.links[q], e = pmod(s - L.sA, T.len); if (e > 3 && e < pmod(L.sB - L.sA, T.len) - 3 && on !== q) m &= ~(1 << q); }
    A.lane = p ? laneAt(T, on, on >= 0 ? ls : s, c.x, c.z) : null; if (A.lane && pathOf(T, m, A.iv, true).rt[A.lane[0]] === A.lane[1]) A.lane = null; // (고른 길 그대로면 새로 만들지 않음)
    const q = pathOf(T, m, A.iv, !!p, A.lane); let n = on >= 0 && q.il[on] ? q.il[on][Math.min(T.links[on].N - 1, Math.max(0, Math.round(ls / T.links[on].ds)))] : -1; if (n < 0) n = q.im[hi]; if (n < 0) n = 0;
    A.mask = m; A.P = q; seek(A, q, c.x, c.z, y, n, 14, 14); edge(A, q);
  }
  // 지금까지의 진행 (한 바퀴 안에서, 본 코스로 친 거리)
  function progress(A) { const p = A.P; return p.pr[A.i] + (p.pr[A.i + 1] - p.pr[A.i]) * A.t; }

  // 정신을 바짝 차려야 하는 굽이가 앞에 있는지: 105m 안에 벽이 없으면서(낭떠러지) 크게 꺾이는 곳이 있으면 2, 30m 안에 좁으면서 크게 꺾이는 곳이 있으면 1, 아니면 0.
  // 이런 곳에서는 드리프트를 아끼는 봇(rest)도 드리프트를 하고, 낭떠러지 앞에서는 반응이 늦은 봇(lag · hold)도 재빨라짐 (안 그러면 같은 굽이에서 떨어지기만 되풀이함. 바로 앞에서 갑자기 바꾸면 오히려 더 떨어져서 일찍 바꿈)
  const tight = (A) => { const p = A.P, y0 = p.yaw[A.i]; let q = 0; for (let k = 0; k <= 35; k++) { const i = (A.i + k) % p.N; if (p.cl[i]) q = 2; else if (!q && k <= 10 && p.hi[i] - p.lo[i] < 8) q = 1; if ((q > 1 || (q && k <= 10)) && Math.abs(wrap(p.yaw[i] - y0)) > 0.9) return q; } return 0; };
  const slow = (A) => (A.tt > 1 ? Math.min(1, A.lag) : A.lag), keep = (A) => (A.tt > 1 ? 1 : A.hold);

  // ---------- 보는 것 ----------
  const LOOK = [2, 5, 9, 14, 20, 27, 35, 44, 54, 66, 80, 96, 115, 140], NL = LOOK.length, FLAG = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12], NF = FLAG.length, NC = 4, NH = 4;
  const FAR = [170, 205, 245, 290, 340]; // 더 먼 앞길: 부스터를 지금 쓸지 아낄지는 그것이 끝날 때쯤(2.8초, 120m 뒤)의 길이 정함
  const NOLD = NL * 5 + NF * 4 + NC * 6 + NH * 6 + 8 + 4 + 4 + 84, NOBS = NOLD + FAR.length * 6 + 5 + 6 + 25 + 16 + 6 + NH * 2 + 8 + 3;
  const TRV = [0, 1, 2, 3, 4, 5, 0, 6, 0, 7, 0, 8, 0, 0], trv = new Float32Array(16); // TRV: LOOK 가운데 가는 방향에서도 볼 것 (5 · 9 · 14 · 20 · 27 · 44 · 66 · 96m)
  const cz = new Float64Array(NC * 7), hz = new Float64Array(NH * 7);
  function insert(B, n, w, key, a, b, c, d, e, f) { // 가까운 것 n개만 (w칸짜리 줄, 첫 칸 = 거리)
    let i = n - 1; if (B[i * w] <= key) return; while (i > 0 && B[(i - 1) * w] > key) { for (let k = 0; k < w; k++) B[i * w + k] = B[(i - 1) * w + k]; i--; }
    const q = i * w; B[q] = key; B[q + 1] = a; B[q + 2] = b; B[q + 3] = c; B[q + 4] = d; B[q + 5] = e; B[q + 6] = f;
  }
  const next = (list, u, len, back) => { // 이 길에서 u보다 앞에 있는(뒤로는 back까지) 가장 가까운 것
    let b = null, bd = 1e9; for (let i = 0; i < list.length; i++) { const q = list[i]; let e = q.u - u; if (e < -len / 2) e += len; else if (e > len / 2) e -= len; if (e > -(back + (q.len || 0) * 0.5) && e < bd) { bd = e; b = q; } } nd = bd; return b;
  };
  let nd = 0, used = 0;
  // 봇 A(차 c)가 보는 것을 out[o...]에 적음. cars: 같은 경기의 차들 (나 자신은 건너뜀)
  // 길의 점마다 굽이인지 (kart.js bend와 같은 기준: 20m 뒤 ~ 45m 앞의 길이 얼마나 벌어지는지)
  function bends(p) { const N = p.N, B = new Float32Array(N); for (let i = 0; i < N; i++) { let m = 1; for (let k = -7; k <= 15; k++) { const j = i + k; if (p.brk >= 0 && (j < 0 || j >= N)) continue; m = Math.min(m, Math.cos(p.yaw[(j + N) % N] - p.yaw[i])); } B[i] = clamp((P.BEND0 - m) / (P.BEND0 - P.BEND1), 0, 1); } return B; }
  function observe(A, c, T, cars, out, o) {
    follow(A, c, T); A.tt = A.lag || A.rest ? tight(A) : 0;
    const p = A.P, N = p.N, m = A.mir, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), u = p.cs[A.i] + A.a, start = o, K = c.K || Kart.TYPES[0];
    const vf = c.vx * sy + c.vz * cy, vl = c.vx * cy - c.vz * sy, sp = Math.hypot(c.vx, c.vz), off = A.nz; // off: 어림이 어긋난 만큼
    // 가는 방향(fr): 드리프트로 80도까지 누워 있을 때는 차 머리와 많이 다름 (거의 멈췄거나 뒤로 갈 때는 차 머리로 침). 앞길을 여기서 본 것(TRV)도 따로 적음
    const sl = sp > 0.5 ? wrap(Math.atan2(c.vx, c.vz) - c.yaw) : 0, fr = c.yaw + sl * clamp((sp - 3) / 4, 0, 1) * clamp((1.9 - Math.abs(sl)) / 0.3, 0, 1), ty = Math.sin(fr), tc = Math.cos(fr);
    let j = A.i, base = 0; // base: 출발선을 넘어간 만큼
    for (let k = 0; k < NL; k++) {
      const D = LOOK[k]; let to = u + D - base; while (j !== p.brk && p.cs[j + 1] < to) if (++j === N) { j = 0; base += p.len; to -= p.len; }
      const n = j + 1 === N ? 0 : j + 1; let f = (to - p.cs[j]) / (p.cs[j + 1] - p.cs[j]), x, z, y, hi, lo;
      if (j === p.brk) { x = p.lx[j] - p.nz[j] * (to - p.cs[j]); z = p.lz[j] + p.nx[j] * (to - p.cs[j]); y = p.y[j]; hi = p.hi[j] - p.d[j]; lo = p.lo[j] - p.d[j]; } // 웜홀 너머: 곧게 이어지는 것처럼
      else { f = f < 0 ? 0 : f > 1 ? 1 : f; x = p.lx[j] + (p.lx[n] - p.lx[j]) * f; z = p.lz[j] + (p.lz[n] - p.lz[j]) * f; y = p.y[j] + (p.y[n] - p.y[j]) * f; hi = p.hi[j] - p.d[j] + (p.hi[n] - p.d[n] - p.hi[j] + p.d[j]) * f; lo = p.lo[j] - p.d[j] + (p.lo[n] - p.d[n] - p.lo[j] + p.d[j]) * f; }
      const dx = x - c.x, dz = z - c.z, l = (dx * cy - dz * sy + off) * m, g = dx * sy + dz * cy, w = 1 / (D + 3); if (TRV[k]) { trv[TRV[k] * 2 - 2] = clamp((dx * tc - dz * ty + off) * m * w, -3, 3); trv[TRV[k] * 2 - 1] = clamp((dx * ty + dz * tc) * w, -3, 3); }
      out[o++] = clamp(l * w, -3, 3); out[o++] = clamp(g * w, -3, 3); out[o++] = clamp((m > 0 ? hi : -lo) / 8, 0, 3); out[o++] = clamp((m > 0 ? -lo : hi) / 8, 0, 3); out[o++] = clamp((y - c.y) * w * 2, -2, 2);
      if (FLAG.includes(k)) { const L = p.cl[n] & 1, R = p.cl[n] & 2 ? 1 : 0; out[o++] = m > 0 ? L : R; out[o++] = m > 0 ? R : L; out[o++] = p.ice[n]; out[o++] = p.gj[n]; }
    }
    // 둘레의 차
    for (let k = 0; k < NC; k++) cz[k * 7] = 1e9;
    if (cars) for (let k = 0; k < cars.length; k++) {
      const q = cars[k]; if (!q || q === c || Math.abs((q.y || 0) - c.y) > 2.5) continue; const dx = q.x - c.x, dz = q.z - c.z, r = dx * dx + dz * dz; if (r > 1600) continue;
      if (q.f !== undefined ? q.f & (Kart.F.FALL | Kart.F.RAIL | Kart.F.GHOST) : q.fallT > 0 || q.rail || q.ghostT > 0) continue;
      const f = dx * sy + dz * cy; if (f < -14) continue; insert(cz, NC, 7, r, f, dx * cy - dz * sy, (q.vx - c.vx) * sy + (q.vz - c.vz) * cy, (q.vx - c.vx) * cy - (q.vz - c.vz) * sy, 1, 0);
    }
    for (let k = 0; k < NC; k++) { const q = k * 7; if (cz[q] < 1e8) { const r = Math.sqrt(cz[q]); out[o++] = 1; out[o++] = cz[q + 1] / 15; out[o++] = clamp(cz[q + 2] * m / 5, -4, 4); out[o++] = clamp(cz[q + 3] / 10, -3, 3); out[o++] = clamp(cz[q + 4] * m / 8, -3, 3); out[o++] = Math.exp(-r / 4); } else for (let e = 0; e < 6; e++) out[o++] = 0; }
    // 길 위의 것: 바나나 · 떨어뜨린 바나나 · 지형지물 (움직이는 것은 빠르기까지)
    for (let k = 0; k < NH; k++) hz[k * 7] = 1e9; const fc = Math.cos(fr - c.yaw), fs = Math.sin(fr - c.yaw); // (깊이 누워 있을 때는 가는 쪽에 있는 것도 봄)
    const see = (x, z, y, r, vx, vz, kind) => { const dx = x - c.x, dz = z - c.z, q = dx * dx + dz * dz; if (q > 3600 || Math.abs(y - c.y) > 2.5) return; const f = dx * sy + dz * cy, l = dx * cy - dz * sy; if ((f < -2 - r || Math.abs(l) > 14 + r) && (f * fc + l * fs < 0 || Math.abs(l * fc - f * fs) > 10 + r)) return; insert(hz, NH, 7, q, f, l, r, (vx || 0) * cy - (vz || 0) * sy, kind, 0); };
    { const B = T.bananas, gone = T.banGone; for (let k = 0; k < B.length; k++) if (!gone[k]) see(B[k].x, B[k].z, B[k].y, P.BAN_R, 0, 0, 1); }
    if (T.drops) for (const b of T.drops) see(b.x, b.z, b.y, P.BAN_R, 0, 0, 1);
    { const O = T.obs; for (let k = 0; k < O.length; k++) { const b = O[k]; see(b.x, b.z, b.y, b.r + P.R, b.vx, b.vz, -1); } }
    for (let k = 0; k < NH; k++) { const q = k * 7; if (hz[q] < 1e8) { out[o++] = Math.exp(-Math.max(0, hz[q + 1]) / 15); out[o++] = hz[q + 1] / 20; out[o++] = clamp(hz[q + 2] * m / 5, -3, 3); out[o++] = hz[q + 3] / 2; out[o++] = clamp(hz[q + 4] * m / 6, -3, 3); out[o++] = hz[q + 5]; } else for (let e = 0; e < 6; e++) out[o++] = 0; }
    // 때를 맞춰야 하는 것: 거리, 지금 빠르기로 닿을 때 막혀 있을지, 막히기 시작 · 풀리기까지(닿는 때를 0으로), 옆 자리 · 반폭
    { const q = p.sig.length ? next(p.sig, u, p.len, 3) : null;
      if (q && nd < 110) {
        const rt = Track.raceT(T), eta = Math.max(0, nd - 3) / Math.max(sp, 10); let t0, t1;
        if (q.kind === 1) { const R = q.R, due = Track.trainDue(R, q.X.u - 2, rt), body = (R.L + 6) / R.v; const since = R.period - due; if (since < body) { t0 = -since; t1 = body - since; if (t1 < eta - 0.3) { t0 = due; t1 = due + body; } } else { t0 = due; t1 = due + body; } }
        else if (q.kind === 2) { const G = q.G, f = pmod(rt - G.ph, G.period), shut = G.period - G.open; if (f < G.open) { t0 = G.open - f; t1 = t0 + shut; } else { t0 = G.open - f; t1 = G.period - f; if (t1 < eta) { t0 += G.period; t1 += G.period; } } }
        else { const G = q.G, dn = 0.22 + G.down + 0.2, up = G.period - G.down - 0.22 - 0.8, f = pmod(rt - G.ph, G.period); t0 = up - f; t1 = t0 + dn; if (t1 < eta - 0.2) { t0 += G.period; t1 += G.period; } }
        out[o++] = 1; out[o++] = nd / 50; out[o++] = eta > t0 - 0.2 && eta < t1 + 0.1 ? 1 : 0; out[o++] = clamp((t0 - eta) / 2, -2, 2); out[o++] = clamp((t1 - eta) / 2, -2, 2); out[o++] = clamp((q.d - A.d) * m / 6, -3, 3); out[o++] = Math.min(3, q.w / 5); out[o++] = Math.exp(-Math.max(0, nd) / 12);
      } else for (let e = 0; e < 8; e++) out[o++] = 0; }
    { const q = p.pads.length ? next(p.pads, u, p.len, 0) : null; if (q && nd < 80) { out[o++] = Math.exp(-Math.max(0, nd) / 25); out[o++] = nd / 40; out[o++] = clamp((q.d - A.d) * m / 6, -3, 3); out[o++] = Math.min(3, q.w / 4); } else for (let e = 0; e < 4; e++) out[o++] = 0; }
    { const q = p.slow.length ? next(p.slow, u, p.len, 0) : null; if (q && nd < 60) { out[o++] = Math.exp(-Math.max(0, nd) / 20); out[o++] = nd / 40; out[o++] = clamp((q.d - A.d) * m / 8, -3, 3); out[o++] = Math.min(4, q.w / 6); } else for (let e = 0; e < 4; e++) out[o++] = 0; }
    // 내 차
    const e = wrap(c.yaw - p.yaw[A.i]) * m, hi = m > 0 ? A.hi - A.d : A.d - A.lo, lo = m > 0 ? A.d - A.lo : A.hi - A.d;
    out[o++] = vf / 30; out[o++] = clamp(vl * m / 15, -3, 3); out[o++] = sp / 30; out[o++] = c.w * m / 3; out[o++] = c.steer * m; out[o++] = c.grip / 10; out[o++] = clamp(c.slip * m, -2, 2);
    out[o++] = Math.sin(e); out[o++] = Math.cos(e); out[o++] = clamp((hi + off * m) / 6, -1, 3); out[o++] = clamp((lo - off * m) / 6, -1, 3); out[o++] = Math.exp(-Math.max(0, hi + off * m - 0.8) / 1.5); out[o++] = Math.exp(-Math.max(0, lo - off * m - 0.8) / 1.5);
    out[o++] = c.drift * m; out[o++] = c.drift ? 1 : 0; out[o++] = c.driftT; out[o++] = (c.drift || c.dd) && c.sT >= P.SLIDE_T ? 1 : 0; out[o++] = c.driftLock;
    out[o++] = c.gauge; out[o++] = c.boosters > 0 || c.inf ? 1 : 0; out[o++] = c.boosters > 1 ? 1 : 0; out[o++] = c.inf ? 1 : 0; out[o++] = Math.max(0, Math.min(P.BOOST_T, c.boostT)) / 2; /* (팀 부스터는 더 길지만, 배운 적 있는 만큼까지만 봄) */ out[o++] = c.boostT > 0 ? 1 : 0; out[o++] = Math.max(0, c.miniT); out[o++] = Math.max(0, c.padT); out[o++] = Math.max(0, c.ibs) * 2;
    out[o++] = c.ibT > 0 ? 1 : 0; out[o++] = Math.max(0, c.ibT) / 2; out[o++] = c.ibArm; out[o++] = c.dd * m; out[o++] = c.dd ? Math.min(2.5, c.ddT) : 0;
    out[o++] = c.drag; out[o++] = c.dragT; out[o++] = c.dragL; out[o++] = c.drift || c.dd ? Math.min(1.5, c.mt) : 0; out[o++] = Math.max(0, c.al) * 3; out[o++] = A.care / 10; out[o++] = c.op; out[o++] = c.pst * m; // (mt: 드리프트 버튼을 누른 뒤 지난 시간. al: 드리프트가 풀린 뒤 접지력이 돌아오는 중 남은 시간. care: 굽이 앞에서 저절로 브레이크를 밟는 정도. op: 드리프트 버튼을 놓은 뒤 반대 방향키를 눌러서 끊는 중)
    out[o++] = c.air ? 1 : 0; out[o++] = clamp((c.y - c.ly) / 4, -2, 3); out[o++] = clamp(c.vy / 10, -3, 3); out[o++] = Math.max(0, c.slipT); out[o++] = c.slipC; out[o++] = c.icy ? 1 - c.icy : 0; out[o++] = c.ct > 0 ? 1 : 0;
    out[o++] = c.spinT > 0 ? 1 : 0; out[o++] = Math.min(2, Math.max(0, c.banT)); out[o++] = c.ghostT > 0 ? 1 : 0; out[o++] = c.rail ? 1 : 0; out[o++] = T.item ? 1 : 0;
    out[o++] = (K.v - 1) * 30; out[o++] = (K.acc - 1) * 2; out[o++] = (K.turn - 1) * 5; out[o++] = (K.gauge - 1) * 5; out[o++] = (K.mass - 1); out[o++] = (c.tow || 0) / 2; out[o++] = (c.towA || 0);
    out[o++] = c.ex || 0; out[o++] = c.exOn || 0; out[o++] = c.ex - c.exU >= P.EX_MIN ? 1 : 0;
    out[o++] = slow(A) / 3; out[o++] = (keep(A) - 1) / 2; out[o++] = A.sloppy; out[o++] = A.noDrag; out[o++] = A.noIb; out[o++] = A.noSnake;
    for (let k = 0; k < 3; k++) { const h = k === 0 ? A.h1 : k === 1 ? A.h2 : A.h3; out[o++] = h % 3 - 1; out[o++] = Math.floor(h / 3) % 2; out[o++] = h >= 6 ? 1 : 0; } // 방금 누른 것들
    out[o++] = Math.min(A.rest, 6.5) / 10; out[o++] = c.drift || A.tt ? 0 : clamp(A.rest - A.tr / 15, 0, 6.5) / 10; out[o++] = Math.min(A.save, 9) / 10; out[o++] = c.boosters > 0 ? clamp(A.save - A.tb / 15, 0, 9) / 10 : 0; // (배울 때 겪은 만큼까지만)
    out[o++] = c.exU || 0; out[o++] = c.ibW; // (ibW: 켜 둔 부스터가 꺼지면 켜질 순간 부스터가 있음)
    while (o < start + NOLD) out[o++] = 0;
    // 먼 앞길 (위의 140m에서 이어서)
    for (let k = 0; k < FAR.length; k++) {
      const D = FAR[k]; let to = u + D - base; while (j !== p.brk && p.cs[j + 1] < to) if (++j === N) { j = 0; base += p.len; to -= p.len; }
      const n = j + 1 === N ? 0 : j + 1; let x = p.lx[j], z = p.lz[j]; if (j === p.brk) { x -= p.nz[j] * (to - p.cs[j]); z += p.nx[j] * (to - p.cs[j]); }
      const dx = x - c.x, dz = z - c.z, w = 1 / (D + 3); out[o++] = clamp((dx * cy - dz * sy) * m * w, -3, 3); out[o++] = clamp((dx * sy + dz * cy) * w, -3, 3);
      out[o++] = clamp((m > 0 ? p.hi[j] - p.d[j] : p.d[j] - p.lo[j]) / 8, 0, 3); out[o++] = clamp((m > 0 ? p.d[j] - p.lo[j] : p.hi[j] - p.d[j]) / 8, 0, 3); out[o++] = clamp((p.y[j] - c.y) * w * 2, -2, 2); out[o++] = p.gj[n];
    }
    // 다음 갈림길 입구: 거리 · 꺾이는 정도 · 좁은 정도
    { const q = p.ent.length ? next(p.ent, u, p.len, 0) : null; if (q && nd < 340) { out[o++] = Math.exp(-Math.max(0, nd) / 40); out[o++] = Math.exp(-Math.max(0, nd) / 150); out[o++] = nd / 150; out[o++] = q.turn * m; out[o++] = Math.min(3, q.w / 5); } else for (let e = 0; e < 5; e++) out[o++] = 0; }
    // 다음 발판 둘 (320m 앞까지)
    { let a = null, b = null, da = 320, db = 320; const Q = p.pads; for (let k = 0; k < Q.length; k++) { let e = Q[k].u - u; if (e < -p.len / 2) e += p.len; else if (e > p.len / 2) e -= p.len; if (e <= 0) continue; if (e < da) { b = a; db = da; a = Q[k]; da = e; } else if (e < db) { b = Q[k]; db = e; } }
      out[o++] = a ? Math.exp(-da / 80) : 0; out[o++] = a ? da / 150 : 0; out[o++] = a ? clamp((a.d - A.d) * m / 6, -3, 3) : 0; out[o++] = b ? Math.exp(-db / 80) : 0; out[o++] = b ? db / 150 : 0; out[o++] = b && a ? clamp((b.d - a.d) * m / 6, -3, 3) : 0; }
    // 길 가장자리(벽 없는 쪽)에 걸친 정도: 바깥 바퀴가 나감 · 넘어가는 중 · 바퀴가 안 닿음, 무게중심이 나간 거리, 바깥 방향(차에서 본 옆 · 앞), 기운 각과 그 빠르기 (kart.js edgeStep)
    if (c.edge > -9) { const a = (c.edX * cy - c.edZ * sy) * m, b = c.edX * sy + c.edZ * cy; out[o++] = c.hang === 1 ? 1 : 0; out[o++] = c.hang === 2 ? 1 : 0; out[o++] = c.hang === 3 ? 1 : 0; out[o++] = clamp(c.edge + 1.2, 0, 3); out[o++] = a; out[o++] = b; out[o++] = c.tip / P.TIP_MAX; out[o++] = clamp((c.tvX * c.edX + c.tvZ * c.edZ) / 2, -2, 2); }
    else for (let e = 0; e < 8; e++) out[o++] = 0;
    // 미끄러짐: 누운 각(미끄러지는 쪽이 +) · 눕는 빠르기 · 가는 방향이 도는 빠르기 · 손을 떼도 이어지는 각까지 · 저절로 펴지는 각까지 (kart.js SLIDE_*)
    const sd = c.drift || c.dd, lean = sd ? c.slip * sd : 0;
    out[o++] = clamp(lean, -1.5, 1.5); out[o++] = sd ? (-c.w - c.pw) * m / 3 : 0; out[o++] = c.pw * m / 2; out[o++] = sd ? clamp((Math.abs(lean) - P.SLIDE_ON) * 4, -1, 1) : 0; out[o++] = sd ? clamp((Math.abs(lean) - P.SLIDE_END) * 4, -1, 1) : 0;
    // 드리프트 보상의 몫(굽이이거나 가는 방향을 많이 돌려야 붙음): 지금 몫 · 돈 각 · 순간 가속과 순간 부스터의 세기 · 아직 덜 받은 게이지 · 이 자리와 30m 앞이 굽이인지 (kart.js PAY_* · bend)
    { const s = c.drift || c.dd, B = p.bend || (p.bend = bends(p)); out[o++] = s ? c.pay : 0; out[o++] = clamp((c.turn * (s || m) - (s ? c.owe : 0)) / P.PAY1, -2, 2); out[o++] = c.miniT > 0 ? c.mk : 0; out[o++] = c.ibs > 0 ? c.is : 0; out[o++] = s ? Math.min(2, (c.raw - c.low) * (1 - c.pay) * 4) : 0; out[o++] = B[A.i]; out[o++] = B[(A.i + 10) % N]; }
    out[o++] = sd ? Math.min(2, c.sT) : 0; out[o++] = c.gauge >= 1 ? 1 : 0; out[o++] = Math.sin(wrap(fr - p.yaw[A.i])) * m; out[o++] = Math.cos(fr - p.yaw[A.i]); out[o++] = sd ? c.pk : 0; for (let k = 0; k < 16; k++) out[o++] = trv[k];
    // 지금 두 손을 떼면 미끄러짐이 끝날 때 어디에 어느 쪽을 보고 있을지: 그때 차 머리와 길의 방향, 양쪽 벽까지, 달릴 줄에서 벗어난 정도, 그때까지 가는 거리 (kart.js leadOf)
    { const L = Kart.leadOf(c, sp); let q = A.i, r = A.a + L.len; while (q !== p.brk && r > p.cs[q + 1] - p.cs[q]) { r -= p.cs[q + 1] - p.cs[q]; if (++q === N) q = 0; }
      const d = (L.x - p.x[q]) * p.nx[q] + (L.z - p.z[q]) * p.nz[q], a = wrap(L.yaw - p.yaw[q]) * m; out[o++] = Math.sin(a); out[o++] = Math.cos(a); out[o++] = clamp((m > 0 ? p.hi[q] - d : d - p.lo[q]) / 6, -3, 3); out[o++] = clamp((m > 0 ? d - p.lo[q] : p.hi[q] - d) / 6, -3, 3); out[o++] = clamp((d - p.d[q]) * m / 6, -3, 3); out[o++] = L.len / 50; } // 미끄러지기 시작한 지 · 찬 게이지가 차가 펴지기를 기다리는 중 · 가는 방향과 길의 방향
    for (let k = 0; k < NH; k++) { const q = k * 7, on = hz[q] < 1e8, f = hz[q + 1], l = hz[q + 2]; out[o++] = on ? clamp((l * fc - f * fs) * m / 5, -3, 3) : 0; out[o++] = on ? clamp((f * fc + l * fs) / 20, -1, 3) : 0; } // 길 위의 것을 가는 방향에서 본 옆 · 앞
    // 반대로 끊기: 지금 쪽으로 가장 많이 누웠던 각과 끊으면 순간 부스터가 될 만큼인지, 넘기기 바로 앞의 그것, 일자를 지나면 역방향 게이지를 받는 중, 순간 부스터가 켜지기까지, 부스터가 꺼진 지, 발판 뒤에 저절로 나갈 순간 부스터 (kart.js cutOff · REV_*)
    out[o++] = c.qk; out[o++] = c.qk >= P.CUT_PK ? 1 : 0; out[o++] = c.cp; out[o++] = c.cp >= P.CUT_PK ? 1 : 0; out[o++] = c.rv; out[o++] = Math.max(0, c.ibD) * 3; out[o++] = Math.min(1, c.nb); out[o++] = c.aqW;
    // 드리프트 버튼을 이어서 누른 시간과, 그 때문에 지금 속도를 얼마나 잃는지 (0.33초까지는 거의 안 잃고 0.55초부터 다 잃음: kart.js HOLD_*)
    out[o++] = Math.min(1.2, c.ht); { const h = clamp((c.ht - P.HOLD_T0) / (P.HOLD_T1 - P.HOLD_T0), 0, 1); out[o++] = h * h * (3 - 2 * h); } out[o++] = c.dh ? 1 : 0;
    used = o - start; while (o < start + NOBS) out[o++] = 0; // (남는 칸은 0: 나중에 볼 것을 더해도 지금의 신경망을 이어서 가르칠 수 있게)
    return o;
  }

  // ---------- 누르는 것 ----------
  // 행동 번호 v = a + 12 × (부스터 + 2 × 익시드). a = 방향(3) × 드리프트(2) × 브레이크(2) = 12가지, a % 3 - 1 = 방향(+ 오른쪽)
  const NACT = 12, OFF = 6; // OFF: 길 가장자리에서 이만큼(m) 넘게 벗어나면 길로 돌아가기부터 함
  const bentAhead = (A, c) => { // 곧 굽이가 있거나 차가 길에서 많이 돌아가 있는지 (noSnake: 곧은 길에서는 드리프트를 안 함). 39m 안에 점프나 끊긴 길이 있으면 90m까지 봄: 내려앉자마자 굽이인 곳(하늘 종탑 발코니)은 뛰기 전에 미리 돌려 놓아야 함
    const p = A.P, y0 = p.yaw[A.i]; if (Math.abs(wrap(c.yaw - y0)) > 0.35) return true; let M = 13; for (let k = 0; k <= 13; k++) if (p.gj[(A.i + k) % p.N]) { M = 30; break; }
    for (let k = 1; k <= M; k++) { if (Math.abs(wrap(p.yaw[(A.i + k) % p.N] - y0)) > 0.4) return true; } return false;
  };
  const bendSide = (A) => { const p = A.P, y0 = p.yaw[A.i]; for (let k = 1; k <= 22; k++) { const e = wrap(p.yaw[(A.i + k) % p.N] - y0); if (Math.abs(e) > 0.4) return e > 0 ? -1 : 1; } return 0; }; // 66m 안에 있는 다음 굽이의 쪽 (+ 오른쪽). toBend: noSnake여도 그 쪽으로는 미리 드리프트해도 됨 (balance.js가 기술의 이득을 잴 때만 씀)
  // 조심스러운 봇(care): 30m 앞까지 길이 꺾이는 만큼 미리 브레이크를 밟아 속도를 줄임 (90도 굽이 앞에서 care 1마다 약 7km/h씩 더)
  const tooFast = (A, c) => { const p = A.P, y0 = p.yaw[A.i]; let m = 0; for (let k = 2; k <= 10; k++) m = Math.max(m, Math.abs(wrap(p.yaw[(A.i + k) % p.N] - y0))); return m > 0.3 && Math.hypot(c.vx, c.vz) > P.VMAX - A.care * Math.min(1.2, m); };
  // 차에서 (x, z)까지 곧게 갈 수 있는지 (사이에 벽 · 섬 · 지형지물이 없는지)
  const clear = (T, c, x, z) => {
    const dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz) || 1, n = Math.ceil(l / 1.5);
    for (const o of T.obs) { if (Math.abs(o.y - c.y) > 3) continue; const u = ((o.x - c.x) * dx + (o.z - c.z) * dz) / l; if (u > 0 && u < l && Math.abs((o.x - c.x) * dz - (o.z - c.z) * dx) / l < o.r + 1) return false; }
    for (let k = 1; k < n; k++) if (Track.roomAt(T, c.x + dx * k / n, c.z + dz * k / n, c.y) < 1.3) return false; return true;
  };
  // 끼었거나 길을 벗어난 차가 향할 곳: 막힘 없이 곧게 갈 수 있는 자리 가운데 가장 앞(12m 앞 ~ 30m 뒤). 없으면 옆 자리가 길 폭 안에 드는 가장 가까운 뒤쪽 점(섬 모서리를 돌아 들어갈 수 있는 곳)의 조금 앞, 그것도 없으면 멀리 벗어난 만큼 뒤쪽
  const back = (A, p, c, off) => {
    if (off < 25) for (let k = 4; k > -10; k--) { const n = pmod(A.i + k, p.N); if (clear(A.T, c, p.lx[n], p.lz[n])) return n; }
    if (off > 0) for (let k = 0; k < 14; k++) { const n = (A.i - k + p.N) % p.N, e = (c.x - p.x[n]) * p.nx[n] + (c.z - p.z[n]) * p.nz[n]; if (e < p.hi[n] - 1 && e > p.lo[n] + 1) return (n + 1) % p.N; }
    return (A.i + 4 - Math.round(clamp(off, 0, 40) * 0.35) + p.N) % p.N;
  };
  // 정한 행동을 버튼으로. 기술을 못 쓰는 봇은 그 기술이 될 누름을 뺌
  function press(A, c, inp, v) {
    const a = v % NACT, x = Math.floor(v / NACT); let st = (a % 3 - 1) * A.mir, dr = Math.floor(a / 3) % 2 === 1, br = a >= 6, boost = x & 1;
    if (A.noSnake && dr && !c.drift && !bentAhead(A, c) && !(A.toBend && st && st === bendSide(A))) dr = false;
    A.tr = c.drift ? 0 : A.tr + 1; if (dr && !c.drift && A.tr < A.rest * 15 && !A.tt) dr = false;
    if (A.noDrag && c.drag && !dr && st * c.dd > 0.5) st = 0; // (끌기를 못 하는 봇: 저절로 이어지는 것을 같은 쪽 방향키로 더 끌지 못함. 위에서 드리프트를 뺀 뒤에 봐야 함)
    if (A.care && !c.drift && !c.air && !A.tt && tooFast(A, c)) br = true;
    if (br && !dr && !c.drift && !c.air && Math.hypot(c.vx, c.vz) < 12 && !A.T.timed) br = false; // 느린데 또 브레이크를 밟아서 제자리에서 앞뒤로만 왔다 갔다 하지 않게 (앞으로 돌고 뒤로 도로 돎)
    A.tb = c.boosters > 0 || c.inf ? A.tb + 1 : 0; if (!(c.ibT > 0 && !A.noIb && !c.air) && (!(c.boosters > 0 || c.inf) || c.boostT > 0.12 || A.tb < A.save * 15)) boost = 0; // 쓸 것이 있을 때만, 쓰는 중이 아닐 때만 누름 (순간 부스터는 언제나. 순간 부스터를 못 쓰는 봇은 큰 부스터 버튼(stock)으로 모아 둔 것만)
    // 길에서 멀리 벗어났거나(넓은 광장) 벽에 코를 박고 거의 못 움직이면 신경망 대신: 길 쪽으로 몰고, 막혔으면 잠깐(2초쯤, 또 막히면 더 길게. 1초 뒤부터는 갈 곳을 바라보면 그만) 뒤로 빼면서 돌림
    A.ovr = false; const v2 = c.vx * c.vx + c.vz * c.vz, off = Math.max(A.d - A.hi, A.lo - A.d); A.slo = (v2 < 16 || (v2 < 144 && Math.abs(wrap(c.yaw - A.P.yaw[A.i])) > 1.9)) && !c.air && !c.rail ? A.slo + 1 : Math.min(A.slo, 0); if (v2 > 200) A.jam = 0;
    if (A.back > 0 || A.rec > 0 || A.slo > 9 || (off > OFF && !c.air && !c.rail)) {
      A.ovr = true; const p = A.P, n = back(A, p, c, off), e = wrap(Math.atan2(p.lx[n] - c.x, p.lz[n] - c.z) - c.yaw); // 멀수록 조금 뒤쪽의 길로 (바로 옆으로 가면 사이에 벽이 있을 수 있음)
      if (!A.back && A.slo > (Math.abs(e) > 0.4 ? 9 : off > 0 ? 15 : 40)) { A.back = Math.min(60, 28 + 10 * A.jam++); A.b0 = A.back; }
      if (A.back > 0) { A.back = Math.abs(e) < 0.2 && A.slo <= 0 && A.b0 - A.back >= 14 ? 0 : A.back - 1; if (!A.back) { A.slo = -8; A.rec = 22; } st = Math.sign(e); dr = false; br = true; boost = 0; }
      else if (off > OFF || A.rec > 0) { A.rec = off < -1 && Math.abs(e) < 0.12 && A.rec < 10 ? 0 : Math.max(0, A.rec - 1); st = Math.abs(e) < 0.08 ? 0 : -Math.sign(e); dr = false; br = Math.abs(e) > (A.rec > 0 ? 0.7 : 1.2) && v2 > (A.rec > 0 ? 80 : 200); boost = 0; } // (뺀 뒤 1.5초도)
    }
    inp.steer = st; inp.drift = dr; inp.brake = br; inp.hold = false; if (boost) { inp.boost = true; inp.stock = !!A.noIb; } if (x & 2) inp.exceed = true;
  }
  // 행동 하나를 정한 뒤 (1초에 15번): 손이 느린 봇(hold)은 몇 번에 한 번만 새로 정하고, 반응이 늦은 봇(lag)은 줄에 세웠다가 lag번 뒤에 누름
  function act(A, c, inp, v) {
    if (c.flatT > 0 || c.fallT > 0) { inp.steer = 0; inp.drift = false; inp.brake = false; inp.boost = false; inp.hold = false; A.q.length = 0; A.pv = 1; return; }
    if (A.tick++ % keep(A)) v = A.last; else { const a = v % NACT; A.last = a; A.h3 = A.h2; A.h2 = A.h1; A.h1 = a; }
    const n = slow(A); if (!A.lag) return press(A, c, inp, v);
    A.q.push(v); while (A.q.length > n + 1) A.q.shift(); const w = A.q.length <= n ? A.pv % NACT : A.q.shift(); A.pv = w; press(A, c, inp, w); // (줄이 모자라면 누르던 대로: 여기서 손을 떼면 드리프트가 도중에 끊김)
  }
  function drift0(A) { if (A.sloppy) A.nz += -A.nz * 0.05 + (A.rnd() + A.rnd() + A.rnd() - 1.5) * 0.63 * A.sloppy; } // 어림이 어긋나는 정도: 1.3초에 걸쳐 천천히 바뀜 (크기 ≈ sloppy m)

  // ---------- 신경망 ----------
  // W = { mean, std, L: [{ n: 들어오는 수, m: 나가는 수, w: Float32Array(n × m, 들어오는 것마다 한 줄), b }] }. 층 사이는 ReLU. 마지막 층의 앞 12개 = 행동, 다음 2개 = 부스터(안 누름 · 누름), 다음 2개 = 익시드
  let net = null;
  function unpack(d) { // botnet.js의 글자 → 숫자
    const bytes = (t) => { if (typeof Buffer !== 'undefined') return new Int8Array(Buffer.from(t, 'base64')); const q = atob(t), r = new Int8Array(q.length); for (let i = 0; i < r.length; i++) r[i] = q.charCodeAt(i); return r; };
    return { x: new Float32Array(d.L[0].n), mean: Float32Array.from(d.mean), inv: Float32Array.from(d.inv), L: d.L.map((l) => { const q = bytes(l.w), w = new Float32Array(q.length); for (let i = 0; i < l.n; i++) for (let k = 0; k < l.m; k++) w[i * l.m + k] = q[i * l.m + k] * l.s[i]; return { n: l.n, m: l.m, w, b: Float32Array.from(l.b), out: new Float32Array(l.m) }; }) };
  }
  function setNet(d) { if (d && d.cut) { table = d.cut; byLevel = d.cutLevel || null; } return (net = d && unpack(d)); }
  function forward(W, x, o) {
    let a = W.x; const n0 = a.length, mean = W.mean, inv = W.inv; for (let i = 0; i < n0; i++) { const v = (x[o + i] - mean[i]) * inv[i]; a[i] = v > 6 ? 6 : v < -6 ? -6 : v; }
    for (let q = 0; q < W.L.length; q++) {
      const l = W.L[q], w = l.w, m = l.m, y = l.out, last = q === W.L.length - 1; y.set(l.b);
      for (let i = 0; i < l.n; i++) { const v = a[i]; if (v === 0) continue; const r = i * m; for (let k = 0; k < m; k++) y[k] += v * w[r + k]; }
      if (!last) for (let k = 0; k < m; k++) if (y[k] < 0) y[k] = 0;
      a = y;
    }
    return a;
  }

  // ---------- 운전 (Kart.autoDrive 자리에서 1/120초마다 부름) ----------
  const ob = new Float32Array(NOBS);
  function drive(A, c, inp, T, cars) {
    if (A.wait-- > 0) { inp.steer = A.is; inp.drift = A.id; inp.brake = A.ib; inp.hold = false; } // (누른 대로 있음. 구경 화면은 사람의 버튼이 그 사이에 섞일 수 있어서 다시 적음)
    else { A.wait = HOLD - 1; drift0(A); decide(A, c, inp, T, cars); A.is = inp.steer; A.id = inp.drift; A.ib = inp.brake; inp.hold = false; }
    if (A.risk < 1 && T.trains.length && inp.go && !c.air) { Kart.trainWait(c, inp, T, Math.hypot(c.vx, c.vz), A.dare || (A.dare = { risk: A.risk, lane: A.rnd() * 9 })); if (inp.hold) A.slo = 0; } // 건널목: 기차가 걸리겠으면 정지선에 섬
  }
  function decide(A, c, inp, T, cars) {
    if (!inp.go) { // 출발 전: 가만히. 완주한 뒤: 길을 따라가며 천천히 멈춤
      inp.steer = 0; inp.drift = inp.brake = inp.boost = inp.exceed = false; if (c.vx * c.vx + c.vz * c.vz < 9) return;
      follow(A, c, T); const p = A.P, n = (A.i + 5) % p.N, e = wrap(Math.atan2(p.lx[n] - c.x, p.lz[n] - c.z) - c.yaw); inp.steer = Math.abs(e) < 0.06 ? 0 : clamp(-e * 2.5, -1, 1); return;
    }
    if (A.tick % keep(A)) return act(A, c, inp, 0);
    observe(A, c, T, cars, ob, 0); const y = forward(net, ob, 0);
    if (A.temp) for (let k = 0; k < y.length; k++) y[k] -= Math.log(-Math.log(A.rnd() + 1e-9) + 1e-9) * A.temp; // (temp 1 = 배울 때처럼 확률대로, 0 = 늘 가장 좋은 것)
    let a = 0; for (let k = 1; k < NACT; k++) if (y[k] > y[a]) a = k;
    if (y[NACT + 1] > y[NACT]) a += NACT; if (y[NACT + 3] > y[NACT + 2]) a += 2 * NACT;
    act(A, c, inp, a);
  }

  if (NET && 'brain' in Kart.BOT) { setNet(NET); Kart.BOT.brain = { agent, drive }; } // kart.js의 autoDrive · BOT.config가 이걸로 운전함
  return { HOLD, PITCH, NOBS, NACT, LOOK, pathOf, usable, routeTime, choose, prepare, agent, follow, progress, observe, NOLD, press, act, sway: drift0, setNet, forward, drive, get net() { return net; }, get used() { return used; } };
});
