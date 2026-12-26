// Kart Party — 아이템전 규칙 (서버와 혼자 연습 웹이 같이 씀. 폰 화면은 상자 자리 · 숫자 · 바나나 밟았는지만 씀)
//
// 누가 무엇을 정하나
//  - 상자를 집었는지, 무엇이 나왔는지, 로켓이 맞았는지, 방패로 막았는지: 여기(서버)가 정해서 소식(emit)으로 알려 줌
//  - 떨어뜨린 바나나를 밟았는지: 코스의 바나나처럼 각 폰이 자기 차로 바로 알아냄 (통신이 늦어도 '내 화면에서 피했는데 맞음'이 없게). 폰이 touch로 알려 옴
//  - 맞았을 때 뱅글 도는 것: 그 차를 모는 쪽(폰, 봇이면 여기)이 Kart.spinOut으로
// 소식은 따로 보내지 않고 부른 쪽이 위치 소식('w')에 얹음 (와이파이는 보내는 개수가 많을 때 막힘)
//
// 소식 (모두에게):  ['box', 상자, 차] 집음 · ['drop', 번호, x, y, z, 차] 바나나를 떨어뜨림 · ['rk', 로켓, 쏜 차, 노린 차] 쏨 · ['sh', 차] 방패를 켬
//                   ['hit', 맞은 차, 쏜 차, 'ban' | 'rocket', 번호] · ['blk', 막은 차, 쏜 차, 종류, 번호] · ['miss', 로켓] 빗나감 · ['und', 번호] 오래된 바나나가 사라짐
//       (한 사람에게):  ['it', u, [[종류, 개수, 쓸 수 있을 때까지 ms], ...]] 내 아이템 칸 (u: 여기까지의 '쓰기'를 반영했음) · ['no', 종류] 지금은 못 씀
//                   ['all', 사라진 상자 [[상자, 남은 ms], ...], 바나나 [[번호, x, y, z, 차], ...]] 경기 중에 다시 들어왔을 때
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./track.js'), require('./kart.js')); else root.Items = make(root.Track, root.Kart);
})(typeof self !== 'undefined' ? self : this, function (Track, Kart) {
  'use strict';
  const F = Kart.F;
  const I = {
    ROW_GAP: 280,      // 상자 줄 사이의 거리 (m)
    BOX_R: 1.4,        // 상자를 집는 거리 (m)
    BOX_BACK: 1000,    // 집힌 상자가 다시 생기기까지 (ms)
    BOX_SHARE: 250,    // 집힌 뒤 이 시간(ms) 안에 지나간 차도 같이 받음 (나란히 달리다 간발의 차로 못 받는 일이 없게)
    SLOTS: 2,          // 아이템 칸
    ROLL: 900,         // 상자를 집은 뒤 무엇인지 나올 때까지 (ms)
    SHIELD: 3000,      // 방패가 켜져 있는 시간 (ms)
    SAFE: 5000,        // 맞은 뒤 다시 안 맞는 시간 (ms, 다 돌고 나서부터)
    RANGE: 100,        // 로켓이 노릴 수 있는 거리 (m, 바로 앞차까지)
    RK_MIN: 1500, RK_MAX: 2700, RK_PER_M: 14, // 로켓이 날아가는 시간 (ms) = RK_MIN + 거리 × RK_PER_M. 방패 시간보다 짧아서, 경고를 보고 바로 켜면 늘 막음
    RK_HOLD: 120,      // 닿은 뒤 맞은 것으로 치기까지 (ms): 그 사이에 도착한 '방패' 소식을 받아 줌
    RK_WAIT: 3000,     // 점프 중 · 끊긴 길 앞에서는 이만큼까지 뒤따라가며 기다림 (ms)
    DROP_BACK: 2.4,    // 바나나를 차 뒤 이만큼에 떨어뜨림 (m)
    DROP_LIFE: 45000, DROP_MAX: 24, // 떨어뜨린 바나나가 남아 있는 시간 (ms) · 한꺼번에 놓일 수 있는 개수
    DROP_OWN: 1200,    // 떨어뜨린 사람은 이 시간(ms) 동안 안 밟힘
    GUARD: 0.7,        // 맞은 뒤 다 돌고 나서도 이만큼(초)은 낭떠러지에 안 떨어짐
    GAP_BEFORE: 70,    // 끊긴 길 이만큼(m) 앞부터는 로켓이 안 맞고 바나나도 못 놓음 (느려져서 못 건너고 떨어지지 않게)
    // 나오는 비율: 1등과의 거리(m)가 to보다 가까우면 그 줄. 멀수록 부스터가 많이 (boost3 = 부스터 세 개 묶음). 1등은 앞에 쏠 차가 없어서 로켓이 안 나옴
    ODDS: [
      { to: 0, ban: 46, shield: 38, boost: 16 },
      { to: 40, ban: 26, shield: 22, boost: 26, rocket: 26 },
      { to: 200, ban: 16, shield: 16, boost: 32, rocket: 36 },
      { to: 450, ban: 6, shield: 8, boost: 28, rocket: 28, boost3: 30 },
      { to: Infinity, boost: 25, rocket: 10, boost3: 65 },
    ],
    KINDS: { boost: '부스터', shield: '방패', ban: '바나나', rocket: '로켓' },
    REACT: [0.25, 0.45, 0.6, 0.75, 0.88, 0.94, 0.97, 1], // 봇이 로켓을 보고 방패를 켤 확률 (실력마다)
  };

  // ---------- 상자 자리 ----------
  // 본 코스를 따라 약 ROW_GAP마다 한 줄. 점프 · 끊긴 길 · 레일 · 장애물 · 바나나 · 발판 근처와 갈림길 옆은 피해서, 가장 가까운 알맞은 자리로 옮김
  // boxSteps(T): 조금씩 나눠 세는 것 (yield = 쉬는 자리). 폰은 대기실에서 미리 끝내 두고(출발하는 순간에 하면 멈칫함), boxes(T)는 그 답을 쓰거나 남은 것을 한 번에 셈. 답은 코스마다 한 번만 만듦
  const gOut = {};
  function* boxSteps(T) {
    if (T._boxes) return T._boxes;
    const out = [], n = Math.max(2, Math.round((T.p2p ? T.fin : T.len) / I.ROW_GAP)), gap = (T.p2p ? T.fin : T.len) / n;
    const span = (s, a, b) => s > a && s < b, near = (x, z, q, r) => Math.hypot(x - q.x, z - q.z) < r;
    const cost = (s) => { // 이 자리에 줄을 놓으면 얼마나 나쁜지 (Infinity = 안 됨)
      const i = Math.round(s / T.ds) % T.N, x = T.xs[i], z = T.zs[i], y = T.ys[i], hw = T.hw[i];
      if (s < 60 || s > (T.p2p ? T.fin : T.len) - 50 || Track.hidden(T, s) || hw < 4) return Infinity;
      if (T.warp && span(s, T.warp.s0 - 40, T.warp.s1 + 25)) return Infinity;
      if (T.rl && (T.wp[i] || T.wp[(i + 15) % T.N] || T.wp[(i + T.N - 15) % T.N])) return Infinity; // 말린 길
      for (const r of T.rails) if (span(s, r[0] - 25, r[1] + 15)) return Infinity;
      for (const g of T.gaps) if (span(s, g.s0 - 60, g.s1 + 30)) return Infinity;
      for (const j of T.jumps) if (span(s, j[0] - 20, j[1] + 45)) return Infinity;
      for (const p of T.pads) if (p.link ? near(x, z, p, hw + 6) : Math.abs(s - p.s) < 16) return Infinity;
      for (const b of T.bananas) if (near(x, z, b, hw + 8) && Math.abs(b.y - y) < 3) return Infinity;
      for (const o of T.obs) { if (o.mv && o.mv.lap) continue; const q = o.mv ? { x: o.mv.cx, z: o.mv.cz } : o; if (near(x, z, q, Math.min(hw, 14) + 6 + (o.mv ? o.mv.R : 0)) && Math.abs(o.y - y) < 4) return Infinity; }
      for (const p of T.presses) if (near(x, z, p, 22) && Math.abs(p.y - y) < 4) return Infinity;
      for (const R of T.trains) for (const X of R.xs) if (near(x, z, X, 32)) return Infinity;
      for (const X of T.xings) if (near(x, z, X, 32)) return Infinity;
      let c = 0;
      for (const L of T.links) { // 갈림길이 있는 동안은 되도록 피함 (다른 길로 간 차는 상자를 못 받으므로). 어귀는 길이 겹쳐서 안 됨
        if (L.dead && L.rail) continue;
        const u = ((s - L.sA) % T.len + T.len) % T.len, w = ((L.sB - L.sA) % T.len + T.len) % T.len;
        if (u < 25 || u > T.len - 25 || Math.abs(u - w) < 25) return Infinity;
        if (u < w) c += 160;
      }
      for (const k of T.corners) if (span(s, k.s0 - 5, k.s1 + 5) && k.r < 60) c += 25; // 굽이보다는 곧은 길에
      return c;
    };
    let last = -1e9, tries = 0;
    for (let r = 0; r < n; r++) {
      const want = Math.max(110, (r + 0.45) * gap); let best = Infinity, at = 0;
      for (let k = 0; k <= gap * 0.5 && k < best; k += 2) { for (const s of k ? [want + k, want - k] : [want]) { if (s - last < 120) continue; const c = cost(s) + k; if (c < best) { best = c; at = s; } } if (++tries % 8 === 0) yield; } // (k < best: 더 멀리 가면 멀어진 값만으로도 지금 것보다 나쁨)
      if (best === Infinity) continue;
      last = at;
      const i = Math.round(at / T.ds) % T.N, hl = T.hl[i], hr = T.hr[i], w = hl + hr, m = w < 14.8 ? 3 : w < 20.2 ? 5 : 7, mid = (hl - hr) / 2, step = Math.min(2.7, (w - 4) / (m - 1)); // (상자 사이로 지나가도 하나는 집히게: 간격 < 집는 거리 × 2)
      for (let k = 0; k < m; k++) {
        const d = mid + (k - (m - 1) / 2) * step, g = Track.posAt(T, at, d);
        out.push({ x: g.x, z: g.z, y: Track.groundAt(T, g.x, g.z, null, gOut, g.y), yaw: g.yaw, s: at, d, row: r });
      }
    }
    return T._boxes || (T._boxes = out); // (나눠 세는 사이에 boxes가 먼저 끝냈으면 그것을 그대로: 이미 누가 들고 있음)
  }
  function boxes(T) { if (T._boxes) return T._boxes; const it = boxSteps(T); let r; do r = it.next(); while (!r.done); return r.value; }

  // ---------- 경기 ----------
  // emit(소식, 차 번호 | null = 모두)
  function create(T, laps, emit, rnd) {
    T.item = 1; T.drops = []; // T.item: kart.js가 드리프트로 부스터를 모으지 않음, T.drops: 봇이 비켜 갈 바나나
    const B = boxes(T);
    const G = { T, laps, emit, rnd: rnd || Math.random, boxes: B, gone: new Float64Array(B.length).fill(-1e9), drops: T.drops, rockets: [], cars: new Map(), seq: 0, lead: 0, gaps: [] };
    for (const [C, main] of [[T, true], ...T.links.map((L) => [L, false])]) for (const g of C.gaps || []) { const i = Math.max(0, Math.min(C.N - 1, Math.round(g.s0 / C.ds))); G.gaps.push({ x: C.xs[i], z: C.zs[i], y: C.ys[i], main, s0: g.s0, s1: g.s1 }); }
    return G;
  }
  function off(T) { T.item = 0; T.drops = null; } // 스피드전: 드리프트로 부스터가 모임
  function join(G, id, level) { // level: 봇의 실력 (사람이면 null)
    G.cars.set(id, { id, bot: level != null, react: I.REACT[level] == null ? 0.5 : I.REACT[level], slots: [], u: 0, shieldT: 0, safeT: 0, st: null, alive: false, total: 0, s: 0, car: null, trail: [], far: 0, px: NaN, pz: NaN, given: 0, thinkAt: 0, seen: 0 });
  }
  const slotMsg = (c, t) => ['it', c.u, c.slots.map((q) => [q.k, q.n, Math.max(0, Math.round(q.at - t))])];

  // 차마다 지금 자리를 알려 줌 (매 틱). st: { x, z, y, yaw, vx, vz, f }, s: 본 코스 위 자리, total: 지금까지 달린 거리, alive: 달리는 중(완주 · 끊김이 아님), car: 봇이면 그 차(Kart)
  function move(G, id, st, s, total, alive, car) {
    const c = G.cars.get(id); if (!c) return;
    c.st = st; c.s = s; c.total = total; c.alive = alive; c.car = car || null;
    if (total > G.lead) G.lead = total;
    const R = c.trail, q = R.length ? R[R.length - 1] : null, d = q ? Math.hypot(st.x - q.x, st.z - q.z) : 0;
    if (!q || d >= 1.2) { c.far += d > 14 ? 0.1 : d; R.push({ x: st.x, y: st.y || 0, z: st.z, L: c.far }); if (R.length > 260) R.splice(0, 100); } // 지나온 자리: 로켓은 이걸 따라감 (갈림길 · 점프 · 웜홀도 저절로 따라가게)
  }
  // 지나온 자리에서 g m 뒤 (o에 담음)
  function behind(c, g, o) {
    const R = c.trail, st = c.st, L = c.far - g; let i = R.length - 1;
    if (g <= 0.01 || i < 1) { o.x = st.x; o.y = st.y || 0; o.z = st.z; return o; }
    while (i > 0 && R[i - 1].L > L) i--;
    const b = R[i], a = R[Math.max(0, i - 1)], k = b.L > a.L ? Math.max(0, Math.min(1, (L - a.L) / (b.L - a.L))) : 0;
    o.x = a.x + (b.x - a.x) * k; o.y = a.y + (b.y - a.y) * k; o.z = a.z + (b.z - a.z) * k; return o;
  }
  const risky = (G, c) => { // 여기서 느려지면 끊긴 길을 못 건너고 떨어짐
    for (const g of G.gaps) if (g.main && Math.hypot(c.st.x - g.x, c.st.z - g.z) < I.GAP_BEFORE * 1.6 ? c.s > g.s0 - I.GAP_BEFORE && c.s < g.s1 + 3 : !g.main && Math.hypot(c.st.x - g.x, c.st.z - g.z) < I.GAP_BEFORE && Math.abs((c.st.y || 0) - g.y) < 15) return true;
    return false;
  };
  const busy = F.FLAT | F.FALL | F.RAIL | F.GHOST; // 이미 못 움직이거나 복귀 중인 차는 안 맞음

  function roll(G, c) {
    const gap = Math.max(0, G.lead - c.total), row = I.ODDS.find((q) => gap <= q.to);
    let sum = 0; const ks = Object.keys(row).filter((k) => k !== 'to'); for (const k of ks) sum += row[k];
    let v = G.rnd() * sum; for (const k of ks) { v -= row[k]; if (v < 0) return k; }
    return 'boost';
  }
  // 바로 앞차 (쏠 수 있는 차): RANGE 안에서 가장 가까운 앞차. 방금 맞아서 안 맞는 차 · 이미 로켓이 쫓는 차는 건너뜀
  function target(G, me, t) {
    let best = null, bg = I.RANGE;
    for (const c of G.cars.values()) {
      if (c === me || !c.alive || !c.st || c.safeT > t || (c.st.f & busy)) continue;
      const g = c.total - me.total; if (g <= 0 || g > bg || Math.hypot(c.st.x - me.st.x, c.st.z - me.st.z) > I.RANGE + 10) continue;
      if (G.rockets.some((r) => r.to === c.id)) continue;
      bg = g; best = c;
    }
    return best;
  }
  function spend(c, i) { const q = c.slots[i]; if (--q.n <= 0) c.slots.splice(i, 1); }

  // 아이템 쓰기: i번 칸의 k. u: 폰이 매긴 번호 (폰은 쓰자마자 화면에서 지우므로, 이 번호까지 반영한 칸 소식만 믿음). to: 로켓이면 폰 화면에서 조준하고 있던 차
  function use(G, id, i, k, u, t, to) {
    const c = G.cars.get(id); if (!c) return false;
    if (Number.isInteger(u) && u > c.u) c.u = u;
    const q = c.slots[i]; let ok = false;
    if (q && q.k === k && c.alive && c.st && t >= q.at - 400) {
      if (k === 'boost') ok = true; // (붙이는 것은 그 차를 모는 쪽이 함)
      else if (k === 'shield') { ok = true; c.shieldT = t + I.SHIELD; G.emit(['sh', id], null); }
      else if (k === 'ban') ok = dropBan(G, c, t);
      else if (k === 'rocket') ok = fire(G, c, t, to);
      if (ok) spend(c, i); else G.emit(['no', k], id);
    }
    if (!c.bot) G.emit(slotMsg(c, t), id);
    return ok;
  }
  const bh = {};
  function dropBan(G, c, t) {
    if ((c.st.f & (busy | F.AIR)) || risky(G, c)) return false;
    behind(c, I.DROP_BACK, bh);
    const y = Track.groundAt(G.T, bh.x, bh.z, null, gOut, bh.y);
    if (Math.abs(y - bh.y) > 2) return false; // (허공 위)
    const r2 = (v) => Math.round(v * 100) / 100, q = { id: ++G.seq, x: r2(bh.x), y: r2(y), z: r2(bh.z), by: c.id, t, fly: false };
    G.drops.push(q); G.emit(['drop', q.id, q.x, q.y, q.z, q.by], null);
    if (G.drops.length > I.DROP_MAX) G.emit(['und', G.drops.shift().id], null);
    return true;
  }
  function fire(G, c, t, to) {
    let v = target(G, c, t); const w = to == null || (v && v.id === to) ? null : G.cars.get(to); // 폰이 조준하던 차가 아직 맞힐 만하면 그 차로 (통신이 늦어 순서가 살짝 달라도 화면에 보이던 차를 맞히게)
    if (w && w !== c && w.alive && w.st && w.safeT <= t && !(w.st.f & busy) && w.total - c.total > -8 && w.total - c.total < I.RANGE + 15 && Math.hypot(w.st.x - c.st.x, w.st.z - c.st.z) < I.RANGE + 15 && !G.rockets.some((r) => r.to === w.id)) v = w;
    if (!v) return false;
    // 노린 차가 지나온 자리 가운데 내게서 가장 가까운 곳부터 따라감
    const R = v.trail; let g = Math.hypot(v.st.x - c.st.x, v.st.z - c.st.z), bd = 30; const reach = v.far - R[0].L;
    for (let i = R.length - 1; i >= 0; i--) { const d = Math.hypot(R[i].x - c.st.x, R[i].z - c.st.z); if (d < bd && Math.abs(R[i].y - (c.st.y || 0)) < 6) { bd = d; g = v.far - R[i].L; } }
    g = Math.min(Math.max(g, 2), Math.max(2, reach), I.RANGE * 1.5);
    const r = { id: ++G.seq, by: c.id, to: v.id, t0: t, D: Math.min(I.RK_MAX, I.RK_MIN + g * I.RK_PER_M), g, x: c.st.x, y: c.st.y || 0, z: c.st.z, yaw: c.st.yaw, hold: 0 };
    G.rockets.push(r); G.emit(['rk', r.id, r.by, r.to], null);
    return true;
  }
  // 맞음 / 막음. num: 바나나 · 로켓 번호
  function strike(G, c, by, kind, num, t, blocked) {
    if (blocked || c.shieldT > t) { c.shieldT = 0; G.emit(['blk', c.id, by, kind, num], null); return; }
    c.safeT = t + Kart.P.SPIN_T * 1000 + I.SAFE; if (c.car) Kart.spinOut(c.car, I.GUARD);
    G.emit(['hit', c.id, by, kind, num], null);
  }
  // 떨어뜨린 바나나를 밟음 (폰이 알려 옴). blk: 폰에서 방패가 켜져 있었음
  function touch(G, id, num, blk, t) {
    const c = G.cars.get(id), i = G.drops.findIndex((q) => q.id === num); if (!c || !c.st || i < 0) return;
    const q = G.drops[i]; if (Math.hypot(q.x - c.st.x, q.z - c.st.z) > 25) return;
    G.drops.splice(i, 1);
    strike(G, c, q.by, 'ban', num, t, !!blk && c.shieldT > t - 600);
  }
  // 차 c(Kart)가 떨어뜨린 바나나를 밟고 있으면 그 바나나 (폰 · 봇이 같이 씀). safe: 지금은 안 맞음
  function on(c, id, drops, t, safe) {
    if (safe || c.air || c.spinT > 0 || c.ghostT > 0 || c.flatT > 0 || c.fallT > 0 || c.rail) return null;
    const r2 = Kart.P.BAN_R * Kart.P.BAN_R;
    for (const q of drops) { const dx = q.x - c.x, dz = q.z - c.z; if (dx * dx + dz * dz < r2 && Math.abs(q.y - c.y) < 1 && !(q.by === id && t - q.t < I.DROP_OWN)) return q; }
    return null;
  }

  const rp = {};
  function tick(G, t) {
    const T = G.T;
    for (const c of G.cars.values()) {
      if (!c.st || !c.alive) { c.px = NaN; continue; }
      // 상자: 지난 자리에서 지금 자리까지 지나온 선이 상자에 닿았는지 (위치 소식이 드문드문 와도 안 지나치게)
      const x1 = c.st.x, z1 = c.st.z, x0 = Number.isFinite(c.px) && Math.hypot(x1 - c.px, z1 - c.pz) < 14 ? c.px : x1, z0 = x0 === x1 ? z1 : c.pz, dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
      c.px = x1; c.pz = z1;
      if (c.slots.length < I.SLOTS && !(c.st.f & busy)) for (let i = 0; i < G.boxes.length; i++) {
        const b = G.boxes[i], ago = t - G.gone[i]; if (ago < I.BOX_BACK && (ago > I.BOX_SHARE || c.lastBox === i)) continue;
        if (Math.abs(b.x - x1) > 16 || Math.abs(b.z - z1) > 16 || Math.abs(b.y - (c.st.y || 0)) > 3) continue;
        const k = l2 > 0 ? Math.max(0, Math.min(1, ((b.x - x0) * dx + (b.z - z0) * dz) / l2)) : 0;
        if (Math.hypot(b.x - x0 - dx * k, b.z - z0 - dz * k) > I.BOX_R) continue;
        if (ago >= I.BOX_BACK) G.gone[i] = t; c.lastBox = i;
        G.emit(['box', i, c.id], null);
        const kind = roll(G, c); c.slots.push(kind === 'boost3' ? { k: 'boost', n: 3, at: t + I.ROLL } : { k: kind, n: 1, at: t + I.ROLL });
        if (!c.bot) G.emit(slotMsg(c, t), c.id);
        break;
      }
      if (c.bot && c.car) botTick(G, c, t);
    }
    for (let i = G.drops.length - 1; i >= 0; i--) if (t - G.drops[i].t > I.DROP_LIFE) { G.emit(['und', G.drops[i].id], null); G.drops.splice(i, 1); }
    for (let i = G.rockets.length - 1; i >= 0; i--) { if (fly(G, G.rockets[i], t)) G.rockets.splice(i, 1); }
  }
  function fly(G, r, t) { // 끝났으면 true
    const v = G.cars.get(r.to), by = G.cars.get(r.by);
    if (!v || !v.alive || (v.st.f & (F.FALL | F.FLAT | F.GHOST))) { G.emit(['miss', r.id], null); return true; }
    const u = (t - r.t0) / r.D, wait = u >= 1 && !!((v.st.f & (F.AIR | F.RAIL)) || risky(G, v)), g = Math.max(u >= 1 ? (wait ? 3 : 0) : 0, r.g * (1 - u));
    behind(v, g, rp); rp.y += 0.7;
    const k0 = Math.min(1, (t - r.t0) / 500), k = k0 * k0 * (3 - 2 * k0), s = by && by.st ? by.st : r, ox = r.x, oz = r.z; // 처음 0.5초는 쏜 차 앞에서 나와 길을 찾아감
    r.x = s.x + (rp.x - s.x) * k; r.y = (s.y || 0) + 0.7 + (rp.y - (s.y || 0) - 0.7) * k; r.z = s.z + (rp.z - s.z) * k;
    if (Math.hypot(r.x - ox, r.z - oz) > 0.05) r.yaw = Math.atan2(r.x - ox, r.z - oz);
    r.left = Math.max(0, r.D - (t - r.t0));
    if (u < 1) return false;
    if (wait) { r.hold = 0; if (t - r.t0 - r.D > I.RK_WAIT) { G.emit(['miss', r.id], null); return true; } return false; }
    if (!r.hold) r.hold = t; if (t - r.hold < I.RK_HOLD) return false;
    if (v.safeT > t) { G.emit(['miss', r.id], null); return true; }
    strike(G, v, r.by, 'rocket', r.id, t); return true;
  }

  // ---------- 봇 ----------
  function botTick(G, c, t) {
    const car = c.car, S = c.slots;
    const q = on(car, c.id, G.drops, t, c.safeT > t); if (q) { G.drops.splice(G.drops.indexOf(q), 1); strike(G, c, q.by, 'ban', q.id, t); }
    // 부스터: 칸에 든 만큼 car.boosters로 쥐여 줌 → 곧은 길에서 자동 운전이 알아서 씀. 줄었으면 쓴 것
    for (let used = c.given - car.boosters; used > 0; used--) { const i = S.findIndex((e) => e.k === 'boost' && e.at <= t); if (i >= 0) spend(c, i); }
    let n = 0; for (const e of S) if (e.k === 'boost' && e.at <= t) n += e.n;
    car.boosters = c.given = n;
    // 로켓이 쫓아옴: 실력만큼의 확률로 방패 (로켓마다 한 번만 정함)
    const r = G.rockets.find((e) => e.to === c.id);
    if (r && c.seen !== r.id && r.left < 1100) { c.seen = r.id; const i = S.findIndex((e) => e.k === 'shield' && e.at <= t); if (i >= 0 && G.rnd() < c.react) use(G, c.id, i, 'shield', 0, t); }
    if (t < c.thinkAt) return; c.thinkAt = t + 500 + G.rnd() * 700;
    for (let i = 0; i < S.length; i++) {
      const e = S[i], held = t - e.at; if (held < 600) continue;
      if (e.k === 'rocket' && G.rnd() < 0.6 && target(G, c, t)) { use(G, c.id, i, 'rocket', 0, t); break; }
      if (e.k === 'ban') { // 바로 뒤에 차가 있으면, 없어도 오래 들고 있지는 않음
        let chased = false; for (const o of G.cars.values()) if (o !== c && o.alive && c.total - o.total > 3 && c.total - o.total < 35) chased = true;
        if ((chased && G.rnd() < 0.5) || held > 7000) { use(G, c.id, i, 'ban', 0, t); break; }
      }
      if (e.k === 'shield' && S.length >= I.SLOTS && held > 12000) { use(G, c.id, i, 'shield', 0, t); break; } // 두 칸이 꽉 찬 채로 오래: 하나 씀
      if (e.k === 'rocket' && S.length >= I.SLOTS && held > 15000) { S.splice(i, 1); break; } // 앞에 쏠 차가 없는 채로 너무 오래: 버리고 새 상자를 받음
    }
  }

  // ---------- 소식 만들기 ----------
  const r2 = (v) => Math.round(v * 100) / 100;
  // 날아가는 로켓들: [번호, x, y, z, 방향, 쏜 차, 노린 차, 맞기까지 남은 ms]
  function wire(G) { return G.rockets.map((r) => [r.id, r2(r.x), r2(r.y), r2(r.z), r2(r.yaw), r.by, r.to, Math.round(r.left || 0)]); }
  function flags(G, id, t) { const c = G.cars.get(id); return c ? (c.shieldT > t ? F.SHIELD : 0) | (c.safeT > t ? F.SAFE : 0) : 0; } // 위치 소식의 깃발에 덧붙일 것
  function full(G, id, t) { // 경기 중에 다시 들어온 폰(메인 화면은 id 없음)에게
    const out = [['all', [...G.gone].map((g, i) => [i, Math.round(g + I.BOX_BACK - t)]).filter((q) => q[1] > 0), G.drops.map((q) => [q.id, q.x, q.y, q.z, q.by])]], c = G.cars.get(id);
    if (c) out.push(slotMsg(c, t)); return out;
  }

  return { ...I, boxes, boxSteps, create, off, join, move, tick, use, touch, on, target, wire, flags, full };
});
