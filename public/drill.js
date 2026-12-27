// 기술 연습장 (track.js의 drill): 구역마다 어떤 기술인지, 시범 운전, 잘했는지 보는 판정, 화면의 연습 카드
//  - 구역(LIST)의 자리는 모두 본 코스의 거리 s (m). sp = '다시'를 누르면 서는 자리, g0 ~ g1 = 시간을 재는 구간, parts = 굽이마다의 구간
//    stand = 멈춰 서서 3 · 2 · 1을 세고 출발하는 구역, link = 지나야 하는 지름길 번호, main = 가장 잘하는 봇이 부스터 없이 본길로 달린 시간(초), near = 굽이마다 게이지를 이만큼 채워 둠, fill = 부스터(1) · 익시드(2)를 채워 둠, gg = 모아야 하는 게이지
//  - 시범(moves)은 사람과 똑같은 버튼(방향키 · 드리프트 · 브레이크 · 부스터)만 누름. 바닥의 안내선도 이 시범을 미리 달려 보고 그림 (trace)
//  - 판정(Coach)은 주행 계산(kart.js)이 알려 주는 것만 봄. 화면이 없어도 돌아서 tools/drill-check.js가 그대로 시험함
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./track.js'), require('./kart.js'));
  else root.Drill = factory(root.Track, root.Kart);
})(typeof self !== 'undefined' ? self : this, function (Track, Kart) {
  'use strict';
  const P = Kart.P, H = P.H, wrap = Kart.wrap, clamp = Kart.clamp, V0 = 29; // V0: '다시' · 시범이 출발하는 속도

  // moves: at = 버튼을 누르기 시작하는 자리, d = 그 전까지 달리는 줄(왼쪽 +), dir = 1 오른쪽 · -1 왼쪽, to = 이 자리의 길 방향을 볼 때까지, lead = 그보다 이만큼(rad) 일찍 놓음, hold = 드리프트는 이만큼(초)만 누르고 떼어 끌면서 돎, pre = 그 전에 반대쪽으로 살짝 꺾어 두는 시간(초)
  const LIST = [
    { key: 'start', name: '출발 부스터', sp: 3, g0: 5, g1: 60, parts: [[5, 60]], stand: 1,
      how: '멈춘 채로 3 · 2 · 1을 세고, GO!가 뜨는 순간 부스터를 딱 한 번 누르세요. 0.1초 전부터 0.3초 뒤까지 돼요.', goal: 'GO!에 맞춰 출발 부스터 받기',
      moves: [] },
    { key: 'mini', name: '짧은 드리프트', sp: 20, g0: 62, g1: 240, parts: [[80, 165], [165, 240]], hold: [0.4, 1.1],
      how: '방향키와 드리프트를 같이 0.2초쯤 톡 눌렀다 떼세요. 차 앞이 다음 길을 보면 반대쪽 방향키로 펴요. 오래 누를수록 깊게 눕고 더 느려지니, 살짝 꺾인 길에서는 짧게!', goal: '굽이 두 곳을 짧은 드리프트로 돌기',
      moves: [{ k: 'turn', at: 100.384, d: -8.817, dir: 1, to: 126, lead: 1.013 }, { k: 'turn', at: 178.998, d: 8.512, dir: -1, to: 204, lead: 0.847 }] },
    { key: 'corner', name: 'ㄱ자 순간 부스터', sp: 215, g0: 245, g1: 440, parts: [[258, 350], [350, 440]], hold: [0.5, 1.7],
      how: '방향키 + 드리프트를 0.6초쯤 누르고 손을 떼어 미끄러지다가, 반대쪽 방향키 + 드리프트를 0.5초쯤 눌러 끊으세요. 작은 불꽃 버튼(키보드 ↑)이 파랗게 켜지면 누르세요.', goal: '굽이 두 곳에서 순간 부스터 쓰기',
      moves: [{ k: 'turn', at: 272.874, d: -8.301, dir: 1, to: 318, hold: 0.57, lead: -0.27, tap: 0.439, ib: 1 }, { k: 'turn', at: 366.836, d: 4.791, dir: -1, to: 414, hold: 0.57, lead: -0.479, tap: 0.419, ib: 1 }] },
    { key: 'uturn', name: 'U턴 드리프트', sp: 418, g0: 442, g1: 588, parts: [[455, 588]], hold: [1.2, 2.4],
      how: '굽이 바로 앞에서 방향키 + 드리프트를 0.5초쯤 누르고 드리프트만 떼세요. 방향키를 누르고 있으면 계속 미끄러지며 돌아요. 다 돌아 갈 때 방향키도 떼세요.', goal: '드리프트 한 번으로 벽에 안 닿고 돌기',
      moves: [{ k: 'turn', at: 472.725, d: -7.991, dir: 1, to: 551, hold: 0.547, lead: 0.396, ib: 1 }] },
    { key: 'brake', name: '브레이크 드리프트', sp: 555, g0: 592, g1: 712, parts: [[600, 712]], hold: [0.8, 1.9],
      how: '드리프트하면서 브레이크를 같이 누르고 있으면 느려지면서 더 작게 돌아요. 굽이에 늦게 들어갔을 때 써요.', goal: '브레이크를 섞어 벽에 안 닿고 돌기',
      moves: [{ k: 'turn', at: 624.873, d: 1.572, dir: -1, to: 674, lead: -0.188, ib: 1, brake: [0.64, 0.85] }] },
    { key: 'flip', name: 'S자 이어 드리프트', sp: 700, g0: 722, g1: 985, parts: [[735, 858], [858, 985]], hold: [0.3, 1.7],
      how: '드리프트를 누른 채로 방향키만 반대쪽으로 바꾸면 그대로 이어져요.', goal: 'S자 두 곳에서 드리프트 방향 바꾸기',
      moves: [{ k: 'flip', at: 765.322, d: -5.179, dir: 1, to: 795, lead: 0.338, to2: 834, lead2: 0.879, ib: 1 }, { k: 'flip', at: 890.176, d: 9.005, dir: -1, to: 924, lead: 0.537, to2: 959, lead2: 0.669, ib: 1 }] },
    { key: 'cut', name: '지름길', sp: 962, g0: 1000, g1: 1386, parts: [[1000, 1386]], link: 0, main: 11.3,
      how: '갈림길 앞에서 미리 오른쪽으로 붙어 좁은 길로 들어가세요. 빠르기보다 벽에 안 닿는 게 먼저예요.', goal: '벽에 안 닿고 지름길로 지나가기',
      moves: [{ k: 'cut', link: 0, d: -5.572, out: 4.555 }] },
    { key: 'drag', name: '끌기', sp: 1400, g0: 1430, g1: 1612, parts: [[1440, 1612]],
      how: '방향키와 드리프트를 0.4초쯤 눌러 차가 많이 누웠을 때 두 손을 다 떼세요. 누운 채로 쭉 미끄러져요. 다 돌면 저절로 펴져요. 덜 돌고 싶으면 반대쪽 방향키를 눌러요!', goal: '두 손을 떼고 0.8초 넘게 미끄러져 긴 굽이 돌기',
      moves: [{ k: 'drag', at: 1478.36, d: -8.337, dir: 1, hold: 0.341, to: 1576, dlead: -2.052, out: -4.835 }] },
    { key: 'use', name: '부스터 바로 쓰기', sp: 1588, g0: 1622, g1: 1932, parts: [[1622, 1782], [1782, 1932]], near: [0.85, 0.85], hold: [0.5, 3],
      how: '게이지를 조금 남기고 채워 둬요. 드리프트로 마저 채우고, 부스터가 생기자마자 굽이 안에서도 바로 누르세요.', goal: '부스터가 생기고 0.6초 안에 쓰기 두 번',
      moves: [{ k: 'turn', at: 1629.932, d: 5.488, dir: -1, to: 1668, lead: 1.442 }, { k: 'turn', at: 1697.196, d: 8.704, dir: 1, to: 1740, lead: -0.092 }, { k: 'turn', at: 1795.101, d: -9.259, dir: 1, to: 1858, lead: 0.896 }, { k: 'turn', at: 1811.542, d: -4.928, dir: -1, to: 1890, lead: 1.497 }] },
    { key: 'zig', name: '직선 지그재그', sp: 1935, g0: 1980, g1: 2237, parts: [[1970, 2237]], fill: 1, gg: 0.35, hold: [0.1, 1],
      how: '부스터가 켜져 있는 동안 좌우로 드리프트하면 다음 부스터 게이지가 차요. 0.2초쯤 톡 누르고, 반대쪽은 차가 넘어갈 때까지 조금 더 누르세요. 부스터 없이 하면 게이지가 훨씬 덜 차고 느려져요.', goal: '부스터 하나로 다음 게이지 35% 넘게 모으기',
      moves: [{ k: 'boost', at: 2029.58 }, { k: 'zig', at: 1966.58, end: 2092.3, d: 0.993, dir: 1, hold: 0.2, ang: -0.276, gap: 0.314 }] },
    { key: 'stack', name: '부스터 겹치기', sp: 2195, g0: 2241, g1: 2460, parts: [[2241, 2460]], fill: 1,
      how: '첫 발판 바로 앞에서 부스터를 켜세요. 발판과 겹치는 동안 가장 빨라요.', goal: '발판과 부스터를 1.6초 넘게 겹치기',
      moves: [{ k: 'boost', at: 2265 }] },
    { key: 'ice', name: '얼음 굽이', sp: 2480, g0: 2500, g1: 2727, parts: [[2530, 2621], [2621, 2727]], hold: [0.8, 2],
      how: '얼음에서는 가던 쪽으로 크게 밀려요. 바깥쪽 줄에서 미리 꺾어 들어가세요.', goal: '벽에 안 닿고 두 굽이 지나기',
      moves: [{ k: 'turn', at: 2546, d: 6, dir: 1, to: 2612, lead: 0.6, ib: 1 }, { k: 'turn', at: 2632, d: -4, dir: -1, to: 2692, lead: 0.35, ib: 1 }] },
    { key: 'exceed', name: '익시드', sp: 2984, g0: 2997, g1: 3103, parts: [[2997, 3103], [2997, 3103]], fill: 2,
      how: '달리면 두 개까지 모이는 보라색 게이지예요. 익시드를 켜고 바로 부스터까지 겹치면 가장 빨라요.', goal: '익시드를 켜고 부스터와 겹치기',
      moves: [{ k: 'exceed', at: 3001 }, { k: 'boost', at: 3009 }] },
    { key: 'free', name: '자유 연습 마당', sp: 2785, g0: 2727, g1: 2945, parts: [], free: 1, spot: { x: -128, z: 94, yaw: Math.PI / 2, v: 24 },
      how: '기둥 두 개를 돌아 8자를 그려 보세요. 배운 기술을 마음껏 이어 보는 곳이에요.', goal: '',
      moves: [{ k: 'eight', cx: -29, cz: 118, a: 54, b: 26, laps: 2, look: 38, more: 0.25, on: 0.42 }] },
  ];
  const SLOW = 1.5;          // 벽에 이보다 세게(m/s) 부딪히면 '벽에 닿음'
  const DRAGGED = '끌기! 두 손을 뗀 채로 있어 보세요';
  const EARLY = '조금 일렀어요. 반대쪽 방향키 + 드리프트로 끊으면 불꽃 버튼이 파랗게 켜져요. 그때 누르세요';
  const LONG = 0.8;          // 끌기를 이만큼(초) 이으면 성공
  const QUICK = 0.6;         // 부스터가 생기고 이 안에(초) 누르면 '바로 쓰기'
  const idx = (key) => LIST.findIndex((s) => s.key === key), FREE = LIST.findIndex((s) => s.free), MINI = idx('mini'), no = (k) => (k === FREE ? '★' : k + 1);
  const prime = (st, c, part) => { if (!st.near || c.inf || c.boosters) return false; c.gauge = Math.max(c.gauge, st.near[part || 0]); return true; }; // 게이지를 조금 남기고 채워 둠
  // 달린 자리 (본 코스의 거리). 지름길 위에서는 그 길을 지나온 만큼으로 침 (c.s는 가장 가까운 본길 자리라 지름길에서는 건너뜀). lk.k: 지름길 번호 (아니면 -1), lk.f: 그 길을 지나온 비율
  const lk = { k: -1, f: 0 }, tmpL = {};
  function along(T, c) {
    lk.k = -1; if (!T.links.length || c.hi < 0 || Math.abs(c.d) <= (c.d > 0 ? T.hl : T.hr)[c.hi]) return c.s;
    const k = Track.linkAt(T, c.x, c.z, tmpL, 1.5); if (k < 0) return c.s;
    const L = T.links[k]; lk.k = k; lk.f = tmpL.s / L.len; return (L.sA + ((L.sB - L.sA + T.len) % T.len) * lk.f) % T.len;
  }

  // ---------- 시범 운전 ----------
  const tan = (T, s) => { const i = ((Math.round(s / T.ds) % T.N) + T.N) % T.N; return Math.atan2(T.tx[i], T.tz[i]); };
  const toward = (c, inp, x, z) => { const L = Kart.leadOf(c, Math.hypot(c.vx, c.vz)); inp.steer = clamp(-wrap(Math.atan2(x - L.x, z - L.z) - L.yaw) * 3, -1, 1); }, ahead = (c) => 8 + Math.hypot(c.vx, c.vz) * 0.45; // (손을 떼면 잠시 뒤 어디를 보고 있을지로 꺾음)
  function lane(T, c, inp, d) { const L = Kart.leadOf(c, Math.hypot(c.vx, c.vz)), q = Track.posAt(T, c.s + L.len + ahead(c), d); toward(c, inp, q.x, q.z); } // 가운데에서 d만큼 옆의 줄을 따라감
  function start(st) { return { moves: st.moves, near: !!st.near, k: 0, ph: 0, t: 0, d: 0, ib: 0, n: 0, dir: 0 }; }
  function drive(T, m, c, inp) { // 한 스텝의 버튼을 정함. 다 끝났으면 가운데 줄로 달림
    const mv = m.moves[m.k]; inp.steer = 0; inp.drift = false; inp.brake = false; inp.boost = false; inp.stock = false; inp.exceed = false; m.t += H;
    if (m.ib && c.ibT > 0 && c.ibT < P.IB_WIN - 0.1) { inp.boost = true; m.ib = 0; }
    if (m.near && c.boosters > 0 && !(c.boostT > 0)) inp.boost = inp.stock = true; // (부스터가 생기자마자. stock: 큰 부스터 버튼)
    if (!mv) { lane(T, c, inp, m.d); return; }
    const next = (ib) => { m.k++; m.ph = 0; m.t = 0; m.ib = ib ? 1 : 0; };
    if (mv.k === 'cut') { // 지름길: 입구 쪽 줄로 붙었다가 그 길의 가운데를 따라감
      const L = T.links[mv.link], e = ahead(c); Track.locate(L, c.x, c.z, null, 0, tmpL); const u = tmpL.s + e;
      if (c.s < L.sA + 4) lane(T, c, inp, mv.d); else if (u < L.len - 1) { const i = Math.min(L.N - 1, Math.round(u / L.ds)); toward(c, inp, L.xs[i], L.zs[i]); } else { m.d = mv.out; next(0); lane(T, c, inp, m.d); }
      return;
    }
    if (mv.k === 'exceed') { lane(T, c, inp, 0); if (c.s >= mv.at) { inp.exceed = true; next(0); } return; }
    if (mv.k === 'boost') { lane(T, c, inp, 0); if (c.s >= mv.at) { inp.boost = inp.stock = true; next(0); } return; }
    if (mv.k === 'eight') { // 8자: 앞쪽 점을 보고 많이 어긋나면 드리프트
      const at = (a) => ({ x: mv.cx - mv.a * Math.cos(a), z: mv.cz - mv.b * Math.sin(2 * a) });
      if (!m.ph) { m.ph = 1; m.a = 0.35; }
      let q = at(m.a); for (let n = 0; n < 40 && Math.hypot(q.x - c.x, q.z - c.z) < (mv.look || 30); n++) { m.a += 0.01; q = at(m.a); }
      const L = Kart.leadOf(c, Math.hypot(c.vx, c.vz)), e = wrap(Math.atan2(q.x - L.x, q.z - L.z) - L.yaw), side = c.drift || c.dd; inp.steer = side && Math.abs(e) < 0.1 ? 0 : clamp(-e * 2.6, -1, 1);
      if (side ? -e * side > (mv.more || 0.1) || -e * side < -0.9 : Math.abs(e) > (mv.on || 0.42)) { inp.drift = !c.driftLock; inp.steer = e > 0 ? -1 : 1; } else if (!c.drift && c.ibT > 0 && c.ibT < P.IB_WIN - 0.1) inp.boost = true;
      if (m.a > mv.laps * Math.PI * 2 + 0.35) m.done = true;
      return;
    }
    if (m.ph === 0) { lane(T, c, inp, mv.d || 0); if (mv.pre && c.s > mv.at - mv.pre * 30) inp.steer = -mv.dir; if (c.s < mv.at) return; m.ph = 1; m.t = 0; m.dir = mv.dir; m.n = 0; }
    if (mv.k === 'zig') {
      const e = m.dir * wrap(tan(T, c.s) - c.yaw); // 길보다 꺾는 쪽으로 돌아간 각
      if (m.ph === 1) { inp.steer = m.dir; inp.drift = c.steer * m.dir > 0; if ((c.driftT >= mv.hold && e >= mv.ang + m.dir * c.d * 0.02) || m.t > 1.1) { inp.drift = false; inp.steer = 0; m.ph = 2; m.t = 0; m.n++; m.ib = mv.ib; } return; }
      inp.steer = 0; if (m.t > 1) m.ib = 0;
      if (c.s >= mv.end) { if (!m.ib) next(0); } else if (m.t >= mv.gap && !m.ib) { m.dir = -m.dir; m.ph = 1; m.t = 0; }
      return;
    }
    const left = (s, dir) => dir * wrap(c.yaw - tan(T, s)); // 그 방향까지 더 돌아야 하는 각
    if (m.ph === 1) {
      inp.steer = mv.dir; inp.drift = c.steer * mv.dir > 0; if (mv.k === 'drag') { if (c.driftT >= mv.hold) { inp.drift = false; inp.steer = 0; m.ph = 2; m.t = 0; m.n = 0; } return; } if (mv.brake && m.t > mv.brake[0] && m.t < mv.brake[1]) inp.brake = true;
      if (mv.hold && (m.n || c.driftT >= mv.hold)) { m.n = 1; inp.drift = false; if (mv.tap) inp.steer = 0; } // 이만큼만 누르고 떼어 끌면서 돎 (tap이 있으면 두 손을 다 떼고, 없으면 방향키는 누른 채)
      if ((left(mv.to, mv.dir) >= mv.lead || (mv.k === 'turn' && !m.n && c.driftT < (mv.min || 0.2))) && m.t < 2.6 && !(m.n && !c.drift && !c.dd)) return;
      if (mv.k === 'flip' || mv.tap) { m.ph = 3; m.t = 0; inp.steer = -mv.dir; inp.drift = mv.k === 'flip'; return; }
      inp.drift = false; inp.steer = 0; next(mv.ib);
    } else if (m.ph === 2) { // 끌기: 두 손을 떼고 미끄러지다가, 다 돌았으면 반대쪽 방향키로 폄
      if (left(mv.to, mv.dir) < mv.dlead || !c.drag) { if (c.drag) inp.steer = -mv.dir; else if (m.t > P.SLIDE_T) { m.d = mv.out; next(0); } }
    } else if (mv.tap) { // 끊기: 떼었다가 반대쪽으로 드리프트를 tap초만 짧게
      inp.steer = -mv.dir; inp.drift = m.t > 0.05; if (m.t > 0.05 + mv.tap) { inp.drift = false; inp.steer = 0; next(mv.ib); }
    } else { // 이어 드리프트: 누른 채 방향만 반대로
      inp.steer = -mv.dir; inp.drift = true; if ((c.drift === -mv.dir && left(mv.to2, -mv.dir) < mv.lead2) || m.t > 1.2) { inp.drift = false; inp.steer = 0; next(mv.ib); }
    }
  }
  // 구역의 시작 자리에 세운 차
  function spawn(T, st, kt, pet) {
    const p = st.spot || Track.posAt(T, st.sp, (st.moves[0] && st.moves[0].d) || 0), v = st.stand ? 0 : p.v || V0, c = Kart.create(p.x, p.z, p.yaw, kt, pet);
    c.vx = Math.sin(p.yaw) * v; c.vz = Math.cos(p.yaw) * v; if (st.fill) c.boosters = 1; if (st.fill > 1) c.ex = 1; prime(st, c); return c;
  }
  // 시범을 끝까지 달려 봄 (화면 없이). each(c, inp): 스텝마다
  function play(T, st, kt, each) {
    const c = spawn(T, st, kt), inp = Kart.newInput(), m = start(st); inp.go = true; let part = 0; if (st.stand) Kart.startBoost(c, 2);
    for (let n = 0; n < 60 / H; n++) { if (st.near && part + 1 < st.parts.length && c.s >= st.parts[part + 1][0]) { part++; prime(st, c, part); } drive(T, m, c, inp); const boost = inp.boost; Kart.step(c, inp, T); inp.boost = boost; if (each) each(c, inp); c.ev = 0; if (st.free ? m.done : c.s >= st.g1 && c.s < st.g1 + 60) return c; }
    return null;
  }
  // 바닥 안내선: 시범이 지나간 자리. path: [[x, z, 종류]] (0 그냥 · 1 드리프트 · 2 끌기), marks: [{ k: 'on' 누르기 · 'off' 놓기 · 'ib' 순간 부스터 · 'boost' 부스터 · 'ex' 익시드 · 'flip' 방향 바꾸기, x, z, yaw }]
  function trace(T, st) {
    const path = [], marks = []; let n = 0, was = 0, drag = 0, ld = 0, lt = 9;
    play(T, st, 0, (c, inp) => {
      const kind = c.drift ? 1 : c.drag ? 2 : 0, yaw = Math.atan2(c.vx, c.vz), put = (k) => marks.push({ k, x: c.x, z: c.z, yaw, dir: c.drift || was });
      lt += H; if (c.drift !== was) { put(!was && !(st.key === 'corner' && c.drift === -ld && lt < 0.6) ? 'on' : c.drift ? 'flip' : 'off'); if (was) { ld = was; lt = 0; } was = c.drift; } // (끌다가 반대쪽을 눌러 끊는 것도 '반대로')
      if (st.key === 'drag' && c.drag && !drag && inp.steer * c.dd < -0.5) { put('drag'); drag = 1; } // (다 돌고 반대쪽을 누르는 자리)
      if (c.ev & 4096) put('ib'); if (c.ev & 1) put('boost'); if (c.ev & 65536) put('ex');
      if (n++ % 6 === 0) path.push([c.x, c.z, kind]);
    });
    return { path, marks };
  }

  // ---------- 판정 ----------
  // 한 스텝마다 step(c, inp)을 부르면 말할 것(say)과 구역 결과(done)를 콜백으로 알려 줌
  const sec = (v) => v.toFixed(2) + '초', pct = (g) => (g >= 0.01 ? ' · 게이지 +' + Math.round(g * 100) + '%' : ''); // (부스터가 가득이면 게이지가 안 차서 말하지 않음)
  class Coach {
    constructor(T, on) { this.T = T; this.on = on || {}; this.k = 0; this.a = null; this.reset(null); }
    reset(c) { this.want = this.standK = -1; this.tap = null; this.dr = 0; this.dt = 0; this.sl = 0; this.ld = 0; this.st = 0; this.sq = -1; this.br = 0; this.dg = 0; this.ibT = 0; this.hitT = 0; this.ps = c ? c.s : -1; this.pg = c ? c.gauge : 0; this.chain = 0; this.idle = 9; this.long = 0; } // 차를 옮겼을 때 (이어지던 드리프트는 잊음)
    say(kind, text) { if (this.on.say) this.on.say(kind, text); }
    // 지금 자리의 구역: 앞 구역이 끝난 곳부터 그 구역이 끝날 때까지
    at(s) { let b = MINI, g = 1e9; for (let k = 0; k < LIST.length; k++) if (!LIST[k].stand && s < LIST[k].g1 && LIST[k].g1 < g) { b = k; g = LIST[k].g1; } return LIST[b].key === 'exceed' && s > LIST[b].g0 + 40 && this.k !== b ? MINI : b; } // (출발선 앞뒤에서는 다음에 나올 짧은 드리프트. 멈춰서 출발하는 구역은 stand로만 들어감)
    wanted(s) { const w = LIST[this.want]; if (w && w.stand && this.standK === this.want) return true; if (w && !w.free && s > w.sp - 8 && s < w.g0) return true; this.want = -1; return false; } // '다시'로 옮겨 온 구역: 재는 자리에 닿기 전에는 아직 앞 구역 자리일 수 있음
    inYard(c) { const A = this.T.areas[0], o = {}; return !!A && Math.abs(c.d) > 14 && Track.polyDist(A, c.x, c.z, o) < 0; } // (마당을 지나는 길 위는 뺌)
    begin(k) { const st = LIST[k]; this.a = { k, t: 0, ok: st.parts.map(() => false), hit: st.parts.map(() => false), dn: st.parts.map(() => 0), n: 0, brk: 0, drag: 0, stack: 0, top: 0, got: -1, gq: 0, late: false, q: 0, lin: false, lout: false, miss: false, wall: false, used: false, ex: 0, both: 0, gg: 0 }; if ((st.fill || st.near) && this.on.fill) this.on.fill(st, 0); }
    drop() { if (this.a) this.standK = -1; this.a = null; } // '복귀'를 눌렀거나 옮겨 다님: 이번 것은 안 침
    // 멈춰 서서 출발하는 구역에 섬: 출발 신호를 기다림. launch: 부스터를 처음 누른 때 (level 2 딱 맞음 · 1 조금 어긋남 · -1 너무 빠름, dt = 신호보다 몇 ms 뒤인지)
    stand(k) { this.standK = this.k = this.want = k; }
    launch(level, dt) { if (this.standK < 0) return; this.tap = { level, dt }; const off = sec(Math.abs(dt) / 1000); if (this.a && this.a.k === this.standK && level === 2) this.a.ok[0] = true; this.say(level === 2 ? 'ok' : 'bad', level === 2 ? '출발 부스터! GO!보다 ' + off + (dt < 0 ? ' 앞' : ' 뒤') : dt < 0 ? off + ' 일렀어요. GO!를 보고 눌러도 돼요' : off + ' 늦었어요. GO!가 뜨자마자 누르세요'); }
    step(c, inp) {
      let s = along(this.T, c); const onL = lk.k, onF = lk.f, still = this.standK >= 0; if (still && s > this.T.len / 2) s -= this.T.len; // (출발 자리는 출발선 바로 뒤)
      if (still && !this.a) { this.k = this.standK; this.begin(this.standK); this.a.ok[0] = !!this.tap && this.tap.level === 2; this.a.far = s < 0; this.ps = s; }
      const was = this.ps, ds = s - was, dg = c.gauge - this.pg + (c.ev & 4 ? 1 : 0); this.ps = s; this.pg = c.gauge;
      const yard = this.inYard(c), k = yard ? FREE : this.wanted(s) ? this.want : this.at(s); if (k !== this.k) { this.k = k; if (this.on.station) this.on.station(k); }
      const st = LIST[k], a = this.a && !st.free ? this.a : null;
      if (a) { a.t += H; if (dg > 0 && (this.sl || c.drift || c.dd) && (!st.gg || c.boostT > 0 || c.padT > 0)) { a.gg += dg; if (st.gg && a.gg >= st.gg) a.ok[0] = true; } const sp = Math.hypot(c.vx, c.vz); if (sp > a.top) a.top = sp; if (c.boostT > 0 && c.padT > 0) a.stack += H; if (c.exOn) { a.ex += H; if (c.boostT > 0) a.both += H; } if ((c.ev & 1) || c.boostT > 0 || c.exOn) a.used = true; }
      const q = a ? st.parts.findIndex((q) => s >= q[0] && s < q[1]) : -1; if (a && st.near && q > a.q) { a.q = q; if (this.on.fill) this.on.fill(st, q); }
      if (a && st.link != null) this.passing(a, st, c, s, onL, onF);
      this.watch(c, inp, st, a, q);
      const far = a && st.link != null ? 40 : 0; if (ds < -(far || 3) || ds > (far || 6)) { this.a = null; return; } // 옮겨짐 (또는 출발선을 넘음). 지름길에 드나드는 곳에서는 자리가 조금 건너뜀
      if (this.a) { const S = LIST[this.a.k]; if (s >= S.g1) this.finish(); else if (!S.stand && s < S.g0 - 12) this.a = null; }
      if (!this.a) for (let j = 0; j < LIST.length; j++) if (!LIST[j].free && !LIST[j].stand && was < LIST[j].g0 && s >= LIST[j].g0) { this.begin(j); break; }
    }
    passing(a, st, c, s, k, f) { // 지름길: 입구로 들어가서 끝까지 지났는지
      const L = this.T.links[st.link];
      if (k === st.link) { if (!a.lin && f < 0.4) { a.lin = true; this.say('ok', '들어왔어요! 이제 벽만 조심하세요'); } if (a.lin && f > 0.7) a.lout = true; }
      else if (!a.lin && !a.miss && s > L.sA + 55 && s < L.sB) { a.miss = true; this.say('bad', '입구를 지나쳤어요. 갈림길 앞에서 오른쪽으로 붙어 보세요'); }
    }
    watch(c, inp, st, a, q) {
      this.idle += H;
      // 드리프트: 차가 펴지거나 방향이 바뀐 순간에 얼마나 미끄러졌는지 알려 줌 (버튼을 뗀 뒤에도 차가 펴질 때까지는 같은 드리프트)
      if (c.drift !== this.dr && c.drift && c.drift !== this.sl) { const flip = !!this.sl; if (flip) this.drifted(st, a, this.sq, this.st, true, this.br, c); else { if (a && q >= 0) a.dn[q]++; this.sq = q; } this.br = 0; this.dt = 0; } // (미끄러지는 중에 같은 쪽을 다시 누른 것은 이어지는 같은 드리프트)
      if (c.drift) { this.ld = c.drift; this.dt = c.driftT; if (inp.brake) this.br += H; }
      const sl = c.drift || c.dd; if (sl) this.st = c.sT; else if (this.sl) this.drifted(st, a, this.sq, this.st, false, this.br, c);
      this.dr = c.drift; this.sl = sl;
      // 끌기
      if ((c.ev & 16384) && st.key === 'drag') this.say('ok', DRAGGED);
      if ((c.ev & 16384) && st.key === 'zig') this.say('info', '끌기가 됐어요. 더 짧게 톡 누르거나, 바로 반대쪽을 눌러 보세요');
      if (c.drag) { this.dg = c.dragT; this.ds = c.dd; if (a) { a.drag = Math.max(a.drag, c.dragT); if (st.key === 'drag' && a.drag >= LONG) a.ok[0] = true; } } // (이어지는 중에 구역이 끝나도 침)
      else if (this.dg) { const t = this.dg; this.dg = 0; const ok = t >= LONG; if (st.key === 'drag' && !(this.hitT > 0 || c.ct > 0)) this.say( /* (벽에 닿아 끊겼으면 벽 이야기가 먼저) */ ok ? 'ok' : 'bad', '끌기 ' + sec(t) + (ok ? '!' : c.drift ? '. 드리프트를 다시 누르지 말고 두 손을 떼고 있어 보세요' : '. 반대 방향키는 다 돈 뒤에 눌러 보세요')); }
      // 순간 부스터
      if (c.ev & 4096) { this.ibT = 0; if (a && q >= 0) { a.ib = (a.ib || 0) + 1; if (st.key === 'corner') a.ok[q] = true; } this.say('ok', '순간 부스터 성공!'); }
      else if (c.ev & 32768) { this.ibT = 0; if (st.key === 'corner') this.say('bad', EARLY); }
      else { if (this.ibT > 0 && !(c.ibT > 0) && !c.ibW && !c.drift && !c.drag && st.key === 'corner') this.say('bad', c.ev & 1 ? '큰 부스터를 쓰면 순간 부스터는 꺼져요. 불꽃 버튼을 먼저 눌러 보세요' : '순간 부스터를 놓쳤어요. 불꽃 버튼이 파랗게 켜져 있을 때 누르세요'); this.ibT = c.ibT; }
      // 벽
      if (this.hitT > 0) this.hitT -= H;
      if (c.hit > SLOW && this.hitT <= 0) {
        this.hitT = 0.8; this.chain = 0; if (a) { a.wall = true; if (q >= 0) a.hit[q] = true; }
        const mv = st.moves.filter((m, i) => m.dir && c.s < m.at + 110 && c.s > m.at - (i ? 0 : 25)).pop(); // (굽이가 가까이 이어지는 구역에서는 뒤의 것. 앞 굽이를 돌다 닿은 벽은 앞 굽이로 봄)
        if (!st.free) this.say('bad', !mv || st.key === 'zig' ? '벽에 닿았어요' : c.d * (((sl || mv.k === 'flip') && this.ld) || mv.dir) > 0 ? '바깥 벽! 조금 더 일찍 꺾어 보세요' : '안쪽 벽! 조금 더 늦게 꺾거나 빨리 떼 보세요'); // (오른쪽 굽이의 바깥은 왼쪽 = d가 +. 미끄러지는 중이면 자리보다 지금 드리프트의 방향으로 봄: 다음 굽이를 너무 일찍 꺾은 것 · S자의 뒤쪽)
      }
      // 부스터 겹치기
      if (st.key === 'stack' && a && a.stack >= 1.6 && !a.ok[0]) { a.ok[0] = true; this.say('ok', '겹쳤어요! 최고 속도'); }
      // 부스터 바로 쓰기: 게이지가 차서 부스터가 생긴 때부터 누를 때까지
      if (st.key === 'use' && a) {
        if (a.got >= 0) a.got += H;
        if (c.inf && (c.ev & 1) && q >= 0 && !a.ok[q]) { a.ok[q] = true; this.say('ok', '좋아요! 바로 썼어요'); } // ('무한 부스터'를 켠 방: 게이지가 안 차므로 누른 것만 봄)
        if (c.ev & 4) { a.got = 0; a.gq = Math.max(0, q); a.late = false; }
        if (a.got >= 0) {
          if (c.ev & 4096) { a.got = 0; this.say('info', '그건 순간 부스터예요. 큰 부스터 버튼도 누르세요!'); } // (불꽃 버튼을 먼저 누름)
          else if (c.ev & 1) { const t = a.got, ok = t <= QUICK; a.got = -1; if (ok) a.ok[a.gq] = true; this.say(ok ? 'ok' : 'bad', ok ? '좋아요! 생기고 ' + sec(t) + ' 만에 썼어요' : sec(t) + ' 묵혔어요. 생기자마자 눌러 보세요'); }
          else if (a.got > QUICK + 0.2 && !a.late) { a.late = true; this.say('bad', '부스터가 생겼어요. 지금 누르세요!'); }
        }
      }
      // 익시드
      if (st.key === 'exceed' && a) { if (a.ex > 0 && !a.ok[0]) { a.ok[0] = true; this.say('ok', '익시드! 이제 부스터도 눌러 보세요'); } if (a.both >= 1 && !a.ok[1]) { a.ok[1] = true; this.say('ok', '겹쳤어요! 지금이 가장 빨라요'); } }
    }
    drifted(st, a, q, t, flip, br, c) {
      const mini = t >= P.SLIDE_T - 0.01 && c.pk >= P.SLIDE_PK; let kind = mini ? 'ok' : 'bad', text = '드리프트 ' + sec(t);
      if (this.idle > 1.6) this.chain = 0; this.idle = 0; this.chain++; this.long = Math.max(this.long, t);
      const h = st.hold, now = a && q >= 0;
      if (st.free) { this.say(mini ? 'ok' : 'info', text + (this.chain > 1 ? ' · ' + this.chain + '번 이음' : '')); return; }
      if (st.key === 'flip') { if (flip) { if (now) a.ok[q] = true; this.say('ok', '방향 바꾸기 성공!'); return; } if (now && !a.ok[q]) { this.say('bad', '떼지 말고 방향키만 반대로 바꿔 보세요'); return; } }
      else if (st.key === 'drag') { // 끌기가 안 됐으면 왜인지 (된 것은 위에서 말함)
        if (!now || flip || c.dragT > 0 || a.drag > 0) return; kind = 'bad'; text = t < P.SLIDE_T + 0.05 ? '덜 누워서 금방 펴졌어요. 조금만 더 눌러 보세요' : '차가 많이 누웠을 때 두 손을 다 떼 보세요';
      }
      else if (st.key === 'zig') { kind = c.boostT > 0 || c.padT > 0 ? 'ok' : 'info'; text = c.boostT > 0 || c.padT > 0 ? '부스터 중 드리프트' + (now ? pct(a.gg) : '') : '부스터가 꺼졌어요. 이제 흔들지 말고 곧게 달리세요'; }
      else if (!mini) text = sec(t) + (t >= P.SLIDE_T ? '. 살짝만 누웠어요. 조금 더 눌러 보세요' : '. 너무 빨리 폈어요. ' + P.SLIDE_T + '초 넘게 미끄러져 보세요');
      else if (st.key === 'mini') { if (now) a.ok[q] = true; text = sec(t) + (t > h[1] ? '. 돌긴 했지만 조금 더 짧게' : '. 딱 좋아요!'); if (t > h[1]) kind = 'info'; }
      else if (st.key === 'brake') { if (now) a.brk = Math.max(a.brk, br); if (br < 0.12) { kind = 'info'; text = sec(t) + '. 이번에는 브레이크도 같이 눌러 보세요'; } else text = '브레이크 드리프트 ' + sec(t); }
      else if (st.key === 'uturn') { if (t < h[0]) { kind = 'bad'; text = sec(t) + '. 드리프트를 뗀 뒤에도 방향키는 계속 누르고 있어 보세요'; } }
      else if (st.key === 'corner' && t < h[0]) { kind = 'info'; text = sec(t) + '. 조금 더 길게 눌러도 돼요'; }
      this.say(kind, text);
    }
    finish() {
      const a = this.a, st = LIST[a.k], K = st.key; this.a = null; let why = '';
      if (K === 'uturn') { a.ok[0] = !a.wall && a.dn[0] === 1; why = a.wall ? '벽에 닿았어요' : a.dn[0] ? '드리프트 한 번에 돌아 보세요' : '드리프트로 돌아 보세요'; }
      else if (K === 'brake') { a.ok[0] = !a.wall && a.brk >= 0.12; why = a.wall ? '벽에 닿았어요' : '드리프트 중에 브레이크도 눌러 보세요'; }
      else if (K === 'ice') { a.ok = a.hit.map((h) => !h); why = '벽에 닿았어요'; }
      else if (K === 'start') { this.standK = -1; const t = this.tap; why = !t ? 'GO!가 뜨는 순간 부스터를 눌러 보세요' : t.level < 0 ? '너무 일찍 눌렀어요' : t.dt < 0 ? '조금 일렀어요' : '조금 늦었어요'; }
      else if (K === 'cut') { a.ok[0] = a.lin && a.lout && !a.wall; why = !a.lin ? '갈림길 앞에서 오른쪽으로 붙어 보세요' : a.wall ? '벽에 닿았어요' : '지름길 끝까지 달려 보세요'; }
      else if (K === 'use') why = a.used ? '생기자마자 ' + QUICK + '초 안에 눌러 보세요' : '드리프트로 게이지를 채우고 부스터를 누르세요';
      else if (K === 'mini') why = '굽이마다 드리프트로 ' + P.SLIDE_T + '초 넘게 미끄러져 보세요';
      else if (K === 'corner') why = a.used ? '부스터를 켠 동안에는 불꽃이 안 켜져요. 부스터가 끝나면 켜져요' : '0.8초쯤 눌러 깊게 눕힌 뒤, 반대쪽 방향키 + 드리프트를 0.5초쯤 눌러 끊으세요';
      else if (K === 'flip') why = '드리프트를 누른 채 방향키만 바꿔 보세요';
      else if (K === 'drag') why = a.drag > 0 ? '끌기 ' + sec(a.drag) + '. ' + LONG + '초 넘게 이어 보세요' : a.dn[0] ? '방향키와 드리프트를 0.4초쯤 누른 뒤 두 손을 다 떼 보세요' : '드리프트로 차를 눕힌 뒤 두 손을 떼 보세요';
      else if (K === 'zig') why = !a.used ? '부스터를 켜고 해 보세요. 부스터 없이는 게이지가 훨씬 덜 차고 느려져요' : '게이지 +' + Math.round(a.gg * 100) + '%. ' + Math.round(st.gg * 100) + '% 넘게 모아 보세요';
      else if (K === 'exceed') why = a.ex > 0 ? '익시드가 켜진 동안 부스터도 눌러 보세요' : '보라색 익시드 버튼을 눌러 보세요';
      else if (K === 'stack') why = a.used ? '첫 발판 바로 앞에서 켜 보세요' : '부스터 버튼을 눌러 보세요';
      const good = a.ok.filter(Boolean).length, ok = good === a.ok.length, gain = st.main ? st.main - a.t : 0;
      if (this.on.done) this.on.done({ a, k: a.k, key: K, ok, good, of: a.ok.length, t: a.t, why: ok ? '' : why, gain, gauge: st.gg ? a.gg : 0, fair: st.stand ? !a.far : !!st.fill || !!st.near || !a.used, top: a.top });
    }
  }

  // ---------- 화면의 연습 카드 ----------
  const CSS = `
#game .drill { position: absolute; z-index: 3; left: calc(10px + var(--sl)); top: calc(8px + var(--st)); width: 202px; font-size: 12px; line-height: 1.35; color: #fff; pointer-events: none; }
#game .drill[hidden] { display: none; }
#game .drill.voice { left: calc(72px + var(--sl)); } /* 허브의 음성 대화 버튼이 왼쪽 위에 떠 있을 때 비켜 줌 */
#game .drill .dcard { background: rgba(20,22,30,.66); border-radius: 14px; padding: 7px 10px 8px; pointer-events: auto; }
#game .drill h4 { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 900; }
#game .drill h4 i { flex: none; min-width: 19px; height: 19px; border-radius: 6px; background: #ffc21a; color: #20222b; font-style: normal; font-size: 12px; display: grid; place-items: center; }
#game .drill h4 span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#game .drill h4 u { flex: none; display: flex; gap: 3px; text-decoration: none; }
#game .drill h4 u b { width: 9px; height: 9px; border-radius: 50%; background: rgba(255,255,255,.28); }
#game .drill h4 u b:nth-last-child(n+4), #game .drill h4 u b:nth-last-child(n+4) ~ b { width: 6px; height: 6px; margin: 0 -1px; } /* (네 개가 넘으면 작게: 이름이 안 잘리게) */
#game .drill h4 u b.on { background: #5be37d; box-shadow: 0 0 6px #5be37d; }
#game .drill p { margin: 4px 0 0; }
#game .drill .dsay { font-weight: 800; }
#game .drill .dsay.ok { color: #7df09a; } #game .drill .dsay.bad { color: #ffb14a; }
#game .drill .dsay:empty { display: none; } #game .drill .dsay:not(:empty) + .drec { display: none; } /* 할 말이 있을 때는 목표 · 최고 기록 대신 그 말만 */
#game .drill .drec { opacity: .8; font-size: 11px; font-variant-numeric: tabular-nums; }
#game .drill .dbtns { display: flex; gap: 4px; margin-bottom: 6px; pointer-events: none; }
#game .drill .dbtns b { flex: 1 1 0; height: 38px; display: grid; place-items: center; border-radius: 11px; background: rgba(20,22,30,.66); border: 2px solid rgba(255,255,255,.45); font-size: 13px; font-weight: 900; pointer-events: auto; cursor: pointer; }
#game .drill .dbtns b.arr { flex: 0 0 32px; }
#game .drill .dbtns b.on { background: #ffc21a; border-color: #fff; color: #20222b; }
#game .drill.fold .dhow, #game .drill.fold .drec { display: none; }
#game.pc .drill .dbtns b { height: 30px; }
#game.edit .drill, #game.watch .drill, #game.res .drill { display: none !important; }
#game .btn.show { background: rgba(255,61,139,.75) !important; border-color: #fff !important; box-shadow: 0 0 0 4px rgba(255,61,139,.5); } /* 시범이 누르고 있는 버튼 */
#game.drilling .place, #game.drilling .lap { display: none; } /* (순위 · 바퀴 자리에 연습 카드) */
@media (max-height: 350px), (max-width: 350px) { #game .drill .dhow { display: none; } }
`;
  const KEY = 'kart-drill', COUNT = 3200; // COUNT: 출발 부스터 구역에서 신호까지 (ms)
  // host: { first: 처음에 갈 구역의 key (없으면 출발 부스터: 진짜 출발 신호로 연습), count(ms): 이만큼 뒤에 출발 신호 (0 = 그만둠. 내 화면에서만), counting(): 세는 중인지, late(): 출발 신호가 이미 한참 지났는지, T, root(#game), me(): 내 차, inp, put(차): 내 차를 이 차로 바꿔 옮김, release(): 누르던 버튼 놓기, sfx(name) }
  function open(host) {
    const T = host.T, root = host.root, q = (s) => root.querySelector(s); let box = q('.drill');
    if (!box) {
      const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
      box = document.createElement('div'); box.className = 'drill';
      box.innerHTML = '<div class="dbtns"><b class="arr" data-d="prev">◀</b><b data-d="again">다시</b><b data-d="loop">반복</b><b data-d="show">시범</b><b class="arr" data-d="next">▶</b></div>' +
        '<div class="dcard"><h4><i></i><span></span><u></u></h4><p class="dhow"></p><p class="dsay"></p><p class="drec"></p></div>';
      root.appendChild(box);
    }
    const el = { n: box.querySelector('h4 i'), name: box.querySelector('h4 span'), dots: box.querySelector('h4 u'), how: box.querySelector('.dhow'), say: box.querySelector('.dsay'), rec: box.querySelector('.drec'), card: box.querySelector('.dcard') };
    const btn = (d) => box.querySelector('[data-d="' + d + '"]'), keys = { L: q('.bL'), R: q('.bR'), drift: q('.bDrift'), brake: q('.bBrake'), boost: q('.bBoost'), inst: q('.bInst'), ex: q('.bExceed') };
    let save = {}; try { save = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* 저장을 못 쓰는 브라우저 */ }
    const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 못 적어도 진행 */ } };
    let sel = 0, loop = false, demo = null, back = 0, sayT = 0, held = null, boostT = 0, instT = 0, exT = 0, dead = false, hold = 0, last = null, loopK = 0; // sel: 카드에 보이는 구역, back: 이만큼(초) 뒤 처음 자리로, held: 시범 전의 내 카트 종류, hold: 방금 끝낸 구역을 카드에 남겨 두는 시간 (결과를 보고 '다시'를 누르면 그 구역으로), last: 그 결과, loopK: '반복'이 되풀이하는 구역
    const text = (e, s) => { if (e.textContent !== s) e.textContent = s; };
    const say = (kind, s, t = 2.6) => { el.say.className = 'dsay ' + kind; text(el.say, s); sayT = t; };
    let tried = null; // 바로 앞 판정 (시범이 달린 것도. 시험용)
    const rec = () => { const r = save[LIST[sel].key]; text(el.rec, LIST[sel].free ? '' : r ? '성공 ' + r.n + '번' + (r.t ? ' · 최고 ' + sec(r.t) : '') : '목표: ' + LIST[sel].goal); };
    const dots = () => { const a = hold > 0 ? last : coach.a && coach.a.k === sel ? coach.a : null, st = LIST[sel], n = st.parts.length, on = (j) => a && a.ok[j]; if (el.dots.childElementCount !== n) { el.dots.textContent = ''; for (let j = 0; j < n; j++) el.dots.appendChild(document.createElement('b')); } for (let j = 0; j < n; j++) el.dots.children[j].classList.toggle('on', !!on(j)); };
    const show = (k) => { sel = k; const st = LIST[k]; text(el.n, String(no(k))); text(el.name, st.name); text(el.how, st.how); rec(); dots(); };
    const coach = new Coach(T, {
      say: (kind, s) => { if (!demo) say(kind, s); },
      station: (k) => { if (LIST[loopK].free) loopK = k; if (!demo && !(back > 0) && !(hold > 0)) show(k); },
      // 부스터를 배우는 구역은 채워 두고, 게이지를 모으는 구역은 비워 둠 (두 개가 차면 더 안 모임). '반복'으로 곧 되돌아갈 때는 그대로 두고, 앞 구역의 결과가 떠 있으면 말은 안 함
      fill: (st, part) => {
        const c = host.me(); if (!c || back > 0) return; if (st.gg) c.gauge = 0; /* 빈 게이지에서 시작 (가득 차면 펴질 때까지 더 안 차므로) */ if (demo) { if (st.near && part) prime(st, c, part); return; } const tip = (s) => { if (!(hold > 0)) say('info', s); };
        if (st.near) { if (!part && !c.inf) c.boosters = 0; if (prime(st, c, part)) tip(part ? '한 번 더! 게이지를 채워 뒀어요' : '게이지를 채워 뒀어요. 드리프트로 마저 채우세요'); return; }
        const ex = st.fill > 1 && !c.exOn && c.ex < 1; if (ex) c.ex = 1; if (!c.boosters) c.boosters = 1; else if (!ex) return;
        tip(ex ? '익시드와 부스터를 채워 뒀어요' : '부스터를 하나 채워 뒀어요');
      },
      done: (r) => {
        tried = r; if (demo) return;
        const st = LIST[r.k], old = save[st.key];
        if (r.ok) {
          const best = r.fair && (!old || !old.t || r.t < old.t); save[st.key] = { n: (old ? old.n : 0) + 1, t: best ? Math.round(r.t * 1000) / 1000 : old && old.t }; keep(); host.sfx('gain');
          say('ok', no(r.k) + '번 성공! ' + sec(r.t) + (r.gain > 0.05 ? ' · 본길로 잘 달린 것보다 ' + sec(r.gain) + ' 빨라요' : r.gauge ? pct(r.gauge) : best && old && old.t ? ' · 새 최고 기록!' : ''), 4.5);
        } else say('bad', (r.of > 1 && r.good ? r.good + '/' + r.of + ' · ' : '') + r.why, 4.5);
        hold = 3; last = r.a; show(r.k);
      },
    });
    // 허브의 음성 버튼(party-hub의 voice.js, 페이지 맨 위에 뜸)이 카드를 덮으면 옆으로 비킴 (끌어서 옮길 수 있는 버튼이라 가끔 다시 봄)
    let voiceAt = 0; const voice = () => { const h = document.getElementById('party-voice'), m = h && h.shadowRoot && h.shadowRoot.getElementById('mic'); if (!m) { box.classList.remove('voice'); return; } box.classList.remove('voice'); const a = m.getBoundingClientRect(), b = box.getBoundingClientRect(); box.classList.toggle('voice', a.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top); };
    const press = (k, v) => { if (keys[k]) keys[k].classList.toggle('show', v); };
    const unlit = () => { for (const k of Object.keys(keys)) press(k, false); };
    const go = (k) => { // k번 구역의 처음 자리에서 다시
      const c = host.me(); if (!c || !(host.inp.go || host.counting())) return false; first = -1;
      const n = spawn(T, LIST[k], held == null ? c.kt : held, c.pet), fill = n.boosters, ex = n.ex; Kart.keepGauge(n, c); n.ghostT = 1.5 + (LIST[k].stand ? COUNT / 1000 : 0); n.boosters = Math.max(fill, c.boosters); if (LIST[k].near) n.boosters = n.gauge = 0; if (LIST[k].gg) n.gauge = 0; prime(LIST[k], n); n.ex = Math.max(ex, c.ex); held = null; hold = 0; host.put(n); coach.reset(null); coach.drop(); back = 0; loopK = coach.k = coach.want = k; if (LIST[k].stand) coach.stand(k); host.count(LIST[k].stand ? COUNT : 0); show(k); return true;
    };
    const stop = (again) => { if (!demo) return; demo = null; unlit(); const i = host.inp; i.steer = 0; i.drift = i.brake = i.boost = i.stock = i.exceed = false; btn('show').classList.remove('on'); if (again) { go(sel); say('info', '이제 직접 해 보세요!', 3); } else { if (held != null) Kart.setType(host.me(), held); held = null; coach.drop(); say('', ''); } }; // (중간에 이어받은 구역은 시범이 달린 몫이라 안 침)
    const demoOn = () => { const c = host.me(); if (!c || !(host.inp.go || host.counting())) return; if (demo) { stop(true); return; } const kt = c.kt, k = sel; host.release(); if (!go(k)) return; held = kt; Kart.setType(host.me(), 0); demo = start(LIST[k]); btn('show').classList.add('on'); say('info', '시범이에요. 분홍색으로 켜지는 버튼을 보세요', 99); };
    const act = (d) => {
      if (dead) return;
      if (d === 'show') return demoOn();
      stop(false);
      if (d === 'again') go(sel); else if (d === 'prev' || d === 'next') { if (go((sel + (d === 'next' ? 1 : LIST.length - 1)) % LIST.length)) say('', ''); }
      else if (d === 'loop') { loop = !loop; back = 0; if (loop) { loopK = sel; if (hold > 0) go(sel); } btn('loop').classList.toggle('on', loop); say('info', loop ? '이 구역만 되풀이해요' : '되풀이를 껐어요'); }
    };
    box.onpointerdown = (e) => { const b = e.target.closest('[data-d]'); e.preventDefault(); if (b) act(b.dataset.d); else if (e.target.closest('.dcard')) { box.classList.toggle('fold'); save.fold = box.classList.contains('fold') ? 1 : 0; keep(); } };
    box.classList.toggle('fold', !!save.fold); btn('loop').classList.remove('on'); btn('show').classList.remove('on'); box.hidden = false; root.classList.add('drilling');
    let first = host.first ? idx(host.first) : -1; if (LIST[first] && LIST[first].stand) first = -1; show(first < 0 ? 0 : first); if (first >= 0) coach.k = first; else coach.stand(0); say('', '');
    return {
      before(c, inp) {
        if (!inp.go) return; if (first >= 0) { go(first); return; } // (기술집에서 '연습하기'로 들어옴: 출발하자마자 그 구역으로)
        if (coach.standK >= 0 && !coach.a && !demo && host.late()) { coach.reset(c); say('info', '바닥의 노란 선에서 드리프트, 파란 선에서 떼 보세요', 8); } // (경기 중에 들어왔으면 출발 신호가 이미 지났음)
        if (!demo) return; if (LIST[sel].stand && coach.standK >= 0 && !coach.a) { Kart.startBoost(c, 2); coach.launch(2, 0); boostT = 0.6; }
        drive(T, demo, c, inp); press('L', inp.steer < -0.4); press('R', inp.steer > 0.4); press('drift', inp.drift); press('brake', inp.brake); if (inp.boost) { if (c.ibT > 0 && !inp.stock) instT = 0.35; else boostT = 0.35; } press('boost', boostT > 0); boostT -= H; press('inst', instT > 0); instT -= H; if (inp.exceed) exT = 0.35; press('ex', exT > 0); exT -= H;
      },
      starts: () => coach.standK >= 0, // 출발 부스터를 연습하는 중 (아니면 출발 신호 앞뒤로 눌러도 판정 안 함)
      launch(level, dt) { if (!demo) coach.launch(level, dt); }, // 출발 신호 앞뒤로 부스터를 처음 누름 (game.js)
      early() { if (!demo && LIST[coach.k].key === 'corner') say('bad', EARLY); }, // 불꽃 버튼이 켜지기 전에 누름 (game.js. 잃는 것은 없음)
      after(c, inp) {
        if (!inp.go) return; coach.step(c, inp);
        if (sayT > 0 && (sayT -= H) <= 0) { say('', ''); rec(); }
        if (demo && (LIST[sel].free ? demo.done : c.s >= LIST[sel].g1 && c.s < LIST[sel].g1 + 60)) stop(true);
        else if (back > 0) { if ((back -= H) <= 0) go(loopK); }
        else if (loop && !demo && !LIST[loopK].free && c.s >= LIST[loopK].g1 && c.s < LIST[loopK].g1 + 60) back = 0.7;
        else if (hold > 0 && (hold -= H) <= 0) show(coach.k);
      },
      frame() { dots(); if (++voiceAt % 24 === 1) voice(); }, // 초당 12번쯤
      free: () => !!LIST[coach.k].free, // 자유 연습 마당: 어느 쪽으로 달려도 됨
      yard: () => coach.inYard(host.me()),
      user() { if (demo) stop(false); }, // 사람이 버튼을 누름: 시범을 멈추고 그대로 이어서 운전
      lost() { stop(false); host.count(0); const w = coach.want; coach.reset(host.me()); coach.want = w; coach.drop(); back = hold = 0; show(coach.k); }, // '복귀'
      key(code) { const m = { KeyT: 'again', KeyG: 'show', KeyY: 'loop', BracketLeft: 'prev', BracketRight: 'next', PageUp: 'prev', PageDown: 'next' }[code], d = /^Digit(\d)$/.exec(code); if (m) act(m); else if (d) { stop(false); go((+d[1] + 9) % 10); } else if (code === 'Minus') { stop(false); go(FREE); } else return false; return true; },
      go: (key) => { const k = idx(key); if (k < 0) return false; stop(false); return go(k); },
      close() { host.count(0); stop(false); dead = true; box.hidden = true; root.classList.remove('drilling'); unlit(); },
      state: () => ({ sel, loop, demo: !!demo, coach, say: el.say.textContent, save, tried }), // (시험용)
    };
  }

  return { LIST, V0, Coach, drive, start, spawn, prime, play, trace, open };
});
