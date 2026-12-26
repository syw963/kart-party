// Kart Party — 스피드 팀전 규칙 (서버 · 폰 화면 · 메인 화면 · 혼자 연습이 같이 씀)
//
// 두 팀(빨강 · 파랑), 많으면 4대4.
//  - 이기는 법: 순위 점수(1등 10점 … 8등 1점)를 팀끼리 더해서 높은 팀. 같으면 1등이 있는 팀. 못 들어온 사람은 끝날 때 달리던 순위로 점수를 받음
//  - 팀 부스터: 팀원이 부스터를 하나 만들 때마다 팀 게이지가 참(달리는 팀원 수 × FILL개면 가득). 가득 차면 팀원마다 '들고 있던' 부스터 하나가
//    더 오래가는 팀 부스터로 바뀜. 부스터가 없는 사람은 그때는 못 받음 → 게이지가 거의 찼을 때 하나 남겨 두는 것이 요령
// 숫자는 카러플 스피드 팀전 녹화(12-26, 4대4)에서 잼: 점수표, 못 들어온 사람의 점수, 팀 부스터 4.5초(두 번 다 4.5, 보통은 3.0), 부스터를 아홉 개쯤 만들 때마다 게이지가 참(2분 12초에 열두 번)
//
// 누가 무엇을 정하나
//  - 팀 게이지: 서버. 부스터는 폰이 자기 차로 만들므로, 만들 때마다 폰이 'tb'를 보내 알림. 가득 차면 서버가 모두에게 'tgo'(팀 번호)를 보냄. 게이지가 얼마나 찼는지는 위치 소식('w'의 tg)에 얹음
//  - 부스터를 팀 부스터로 바꾸고 쓰는 것: 그 차를 모는 쪽(폰, 봇이면 서버)이 여기의 up · step으로
//
// 주행 계산(kart.js)은 안 건드림: kart.js가 바뀌면 타임어택이 '다른 판의 주행'으로 보고 예전 기록을 느슨하게 다루게 되므로 (attack.js phys)
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./kart.js')); else root.Team = make(root.Kart);
})(typeof self !== 'undefined' ? self : this, function (Kart) {
  'use strict';
  const P = Kart.P;
  const TEAMS = [{ name: '빨강', color: '#ff3d5a', dark: '#c01f3b' }, { name: '파랑', color: '#2f8bff', dark: '#1a5fc4' }];
  const POINTS = [10, 8, 6, 5, 4, 3, 2, 1]; // 1등부터
  const SIZE = 4;       // 한 팀에 많으면 이만큼
  const BOOST_T = 4.5;  // 팀 부스터가 가는 시간(초). 보통 부스터는 kart.js의 P.BOOST_T(3초)
  const FILL = 2;       // 팀 게이지가 가득 차는 데 드는 부스터 수 = 달리는 팀원 수 × 이것
  const MAKE_MS = 800;  // 부스터 하나를 만드는 데 적어도 이만큼은 걸림 (서버가 너무 많이 알려 오는 폰을 거름)
  const LATE = 0.3;     // 게이지가 차기 바로 앞에(이 초 안에) 켠 부스터도 팀 부스터가 됨: 내가 만든 부스터로 게이지가 찼는데, 소식이 오기 전에 눌러 버린 때
  const FLAG = 65536;   // 깃발: 팀 부스터를 쓰는 중 (다른 화면에서 불꽃이 팀 색으로 보임). kart.js의 F 다음 자리

  // ---------- 색 ----------
  // 같은 팀 안에서 차를 구별하는 색: 팀 색 그대로 · 밝게 · 어둡게 · 아주 밝게
  const SHADES = [null, [255, 0.42], [0, 0.32], [255, 0.64]];
  function shade(t, k) {
    const n = parseInt(TEAMS[t].color.slice(1), 16), m = SHADES[k & 3];
    return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(m ? v + (m[0] - v) * m[1] : v).toString(16).padStart(2, '0')).join('');
  }

  // ---------- 팀 나누기 ----------
  // 팀 인원 h[0] · h[1](사람만)과 봇 수로, 두 팀을 똑같이 맞췄을 때 한 팀의 인원. 봇이 모자라면 더 들어가고(혼자면 1대1), 사람이 한 팀에 몰려 있으면 상대 팀을 봇이 채움
  const side = (h, bots) => Math.min(SIZE, Math.max(h[0], h[1], Math.ceil((h[0] + h[1] + bots) / 2)));
  const smaller = (h) => (h[1] < h[0] ? 1 : 0); // 사람이 적은 팀 (같으면 빨강)
  // 같은 팀끼리 색이 겹치지 않게: 이미 겹치지 않는 사람은 그대로 (팀 한 줄을 받음. 사람마다 team · shade)
  function paint(list) {
    const used = [new Set(), new Set()], rest = [];
    for (const p of list) { const u = used[p.team]; if (Number.isInteger(p.shade) && p.shade >= 0 && p.shade < SIZE && !u.has(p.shade)) u.add(p.shade); else rest.push(p); }
    for (const p of rest) { const u = used[p.team]; let k = 0; while (u.has(k) && k < SIZE - 1) k++; u.add(k); p.shade = k; }
  }

  // 출발 자리: 한 팀이 앞쪽에 몰리지 않게 두 팀을 섞어 세움 (앞줄부터 가 · 나 / 나 · 가 …). 팀 안의 차례는 받은 그대로. teamOf: 그 사람의 팀 번호
  function line(list, teamOf) {
    if (!list.length) return []; const a = teamOf(list[0]), q = [list.filter((p) => teamOf(p) === a), list.filter((p) => teamOf(p) !== a)], out = [];
    for (let k = 0; out.length < list.length; k++) { const w = k % 4 === 0 || k % 4 === 3 ? 0 : 1; out.push((q[w].length ? q[w] : q[1 - w]).shift()); }
    return out;
  }

  // ---------- 점수 ----------
  const points = (place) => POINTS[place - 1] || 0;
  // teams: 1등부터 차례로 그 사람의 팀 번호. → { sum: [빨강, 파랑], win: 이긴 팀, tie: 점수가 같아서 1등으로 정함 }
  function score(teams) {
    const sum = [0, 0]; teams.forEach((t, k) => { if (t === 0 || t === 1) sum[t] += points(k + 1); });
    const tie = sum[0] === sum[1]; return { sum, win: tie ? teams[0] | 0 : sum[1] > sum[0] ? 1 : 0, tie };
  }

  // ---------- 팀 게이지 ----------
  // G: { c: 팀마다 이번에 모은 부스터 수, n: 팀마다 지금 달리는 사람 수 }
  const open = () => ({ c: [0, 0], n: [0, 0] });
  const need = (G, t) => Math.max(1, G.n[t]) * FILL;
  const full = (G, t) => G.n[t] > 0 && G.c[t] >= need(G, t);
  function gain(G, t) { G.c[t]++; return fire(G, t); } // 팀원이 부스터를 하나 만듦. 가득 찼으면 비우고 true
  function fire(G, t) { if (!full(G, t)) return false; G.c[t] = 0; return true; } // (팀원이 들어오거나 나가서 필요한 수가 줄었을 때도 이것으로)
  const wire = (G) => [0, 1].map((t) => Math.min(99, Math.round(G.c[t] / need(G, t) * 100))); // 위치 소식에 얹는 모습: 팀마다 찬 정도(%)

  // ---------- 차 ----------
  // c.tb: 들고 있는 부스터 가운데 팀 부스터의 수, c.tt: 지금 팀 부스터를 쓰는 중, c.tu: 보통 부스터를 켠 지 얼마 안 됨(남은 초)
  function up(c) { // 팀 게이지가 가득 참: 들고 있던 부스터 하나를 바꿈. 없으면 방금 켠 부스터를 늘림. 그것도 없으면 false
    if (c.boosters > (c.tb | 0)) { c.tb = (c.tb | 0) + 1; return true; }
    if (c.tu > 0 && c.boostT > 0 && !c.tt) { c.tu = 0; c.tt = 1; c.boostT += BOOST_T - P.BOOST_T; return true; }
    return false;
  }
  // 팀전에서는 Kart.step 대신 이것으로 한 스텝: 팀 부스터가 있으면 그것부터 쓰고, 더 오래감
  function step(c, inp, T) {
    const old = c.ev & 1, t0 = c.boostT; if (c.tu > 0) c.tu -= P.H; c.ev &= ~1; // (1: 부스터 사용. 이번 스텝에 쓴 것만 가려냄)
    Kart.step(c, inp, T);
    if (c.ev & 1 && !c.inf) {
      const lit = c.boostT > 0; // (같은 스텝에 세게 박아서 바로 꺼졌으면 0)
      if (c.tb > 0) { c.tb--; if (lit) { c.tt = 1; c.boostT = BOOST_T; } }
      else if (!c.tt) c.tu = lit ? LATE : 0;
      else if (lit && t0 > c.boostT) c.boostT = t0; // 팀 부스터를 쓰는 중에 보통 부스터를 또 눌러도 짧아지지 않음
    }
    c.ev |= old; if (c.tb > c.boosters) c.tb = c.boosters;
    if (c.tt && !(c.boostT > 0)) c.tt = 0;
  }
  const flags = (c) => (c.tt ? FLAG : 0);
  function keep(n, c) { n.tb = c.tb | 0; return n; } // 복귀한 새 차 n에 앞의 차 c의 팀 부스터를 옮김 (부스터 수는 Kart.keepGauge가 옮김)

  return { TEAMS, POINTS, SIZE, BOOST_T, FILL, MAKE_MS, LATE, FLAG, shade, side, smaller, paint, line, points, score, open, need, gain, fire, wire, up, step, flags, keep };
});
