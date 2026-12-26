// 카트 종류(성능) 균형 맞추기: 봇끼리 수백 판을 돌려서 어느 카트가 너무 센지 · 약한지 봄
// (게임과 같은 public/track.js · public/kart.js를 그대로 씀. 서버 · 화면 없이 node만)
//
//   node tools/kart-balance.js [solo|pack|push|all] [코스id...]
//     (solo · pack은 규칙으로 짠 옛 운전이라 좁은 굽이가 이어지는 코스에서 서툶. 어느 카트가 빠른지는 스스로 배운 봇으로 재는 tools/ai/balance.js karts · pack을 볼 것)
//     solo : 혼자 달리기. 코스마다 카트 종류마다 봇 운전 여러 가지(줄 · 지름길 · 사람처럼 늦게 꺾기)로 3바퀴 → '기본' 대비 시간 차(%)
//     pack : 여럿이 부딪히며 달리기. 봇 8대(다섯 종류를 고루 섞음)가 차끼리 충돌 · 슬립스트림을 켜고 3바퀴 → 종류별 평균 등수와 시간 차
//     push : 부딪힘 세기. 두 차가 옆에서 · 뒤에서 부딪혔을 때 각자 잃는 속도
//     feel : 손에 느껴지는 차이. 최고 속도 · 출발 · 느려진 뒤 회복 · 도는 크기 · 드리프트 · 벽 · 바나나 · 밀림 (계산만, 몇 초)
//   RACES=판 수(pack, 코스마다 기본 12)  LAPS=바퀴 수(기본 3, 편도 · 1바퀴 코스는 그 코스대로)  JOBS=동시에 돌릴 수(기본 CPU 수)
//   숫자를 잠깐 바꿔서 돌려 보기 (kart.js는 그대로):
//     STEP='{"v":0.01}'          막대 한 칸의 배율 (kart.js의 STEP과 같은 모양, 바꿀 것만)
//     BARS='[[3,3,3,3],[2,3,5,2],...]'  카트마다 막대 [최고 속도, 가속, 코너링, 무게]
//     TYPES='[{},{"gauge":1.2},{},{},{}]'  막대 계산 뒤에 배율을 직접 덮어씀 (바꿀 칸만)
'use strict';
const os = require('os'), path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { simulate, Track, Kart, rng } = require('./sim.js');
const P = Kart.P, H = P.H;

if (process.env.STEP) Object.assign(Kart.STEP, JSON.parse(process.env.STEP));
if (process.env.BARS) JSON.parse(process.env.BARS).forEach((b, k) => { if (Kart.TYPES[k]) Kart.TYPES[k].bars = b; });
Kart.TYPES.forEach(Kart.applyBars);
if (process.env.TYPES) JSON.parse(process.env.TYPES).forEach((o, k) => { if (Kart.TYPES[k]) Object.assign(Kart.TYPES[k], o); });
const NT = Kart.TYPES.length, NAMES = Kart.TYPES.map((t) => t.name);
const LAPS = Number(process.env.LAPS) || 3;
const lapsOf = (T) => (T.p2p ? 1 : T.laps < 3 ? T.laps : LAPS); // (긴 코스는 원래 1바퀴)

// ---------- 혼자 달리기 ----------
const SOLO_DRV = [
  { name: '가운데', kind: 'bot', o: { lane: 0 } },
  { name: '왼쪽 줄', kind: 'bot', o: { lane: 2.5 } },
  { name: '오른쪽 줄', kind: 'bot', o: { lane: -2.5 } },
  { name: '바깥 줄', kind: 'bot', o: { lane: 4.5 } },
  { name: '지름길', kind: 'bot', o: { lane: 0, cut: true, fork: 1 } },
  { name: '지름길 2', kind: 'bot', o: { lane: 1.2, cut: true, fork: 0 } },
  { name: '사람 흉내', kind: 'human', o: { lane: 0 }, lag: 0.08 },
  { name: '사람(늦음)', kind: 'human', o: { lane: -1.2 }, lag: 0.18 },
  { name: '끌기·순부', kind: 'bot', o: { lane: 0, ib: 1, drag: 1 } },
  { name: '사람 끌기·순부', kind: 'human', o: { lane: 0.6, ib: 1, drag: 1 }, lag: 0.08 },
];
function soloCourse(id) {
  const T = Track.build(id), laps = lapsOf(T), rows = [];
  for (const drv of SOLO_DRV) {
    if (drv.o.cut && !T.links.length) continue;
    const t = [];
    for (let kt = 0; kt < NT; kt++) { const st = simulate(id, drv, { laps, kt, noBanana: false }); t.push(st.finished ? st.t : NaN); }
    t.human = drv.kind === 'human'; rows.push(t);
  }
  return { id, name: T.name, laps, rows: rows.map((t) => ({ t, human: t.human })) };
}

// ---------- 여럿이 부딪히며 달리기 ----------
// 규칙으로 짠 운전으로 줄을 나눠 달리고(절반은 지름길), 출발 부스터를 씀. 차끼리 충돌은 원래 게임(사람끼리)처럼 켬
const LANES = [0, 2.5, -2.5, 4.5, -4.5, 1.2, -1.2, 3.5];
function packRace(id, kts, seed) {
  const T = Track.build(id), laps = lapsOf(T), rnd = rng(seed), n = kts.length;
  T.banGone.fill(0); const banBack = [];
  const order = kts.map((_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const x = order[i]; order[i] = order[j]; order[j] = x; } // 출발 자리를 섞음
  const cars = order.map((slot, k) => {
    const g = Track.grid(T, k), c = Kart.create(g.x, g.z, g.yaw, kts[slot]);
    const lane = LANES[(slot + seed) % LANES.length] * 0.8 + (rnd() - 0.5) * 1.2;
    return { slot, kt: kts[slot], c, inp: Kart.newInput(), ps: Track.newProgress(), o: { lane, cut: (slot + seed) % 2 === 0, fork: slot % 2, easy: (slot + seed) % 2 === 1, dodge: 1.6, risk: 0.2, ib: 0.5, drag: 0.3 }, // (ib · drag: '보통' 봇처럼 끌기 · 순간 부스터를 가끔)
      start: rnd() < 0.7 ? 2 : rnd() < 0.5 ? 1 : 0, fin: null, hits: 0, lost: 0, stuck: 0, sx: g.x, sz: g.z, sAt: 0 };
  });
  const prox = Kart.proxyNew(), res = {}, wakeL = cars.map((q) => q.c), maxT = T.len * laps / 12 + 90, touch = new Float64Array(n * n).fill(-9); // touch: 그 두 차가 마지막으로 닿아 있던 때
  let done = 0;
  for (let k = 0; k * H < maxT && done < n; k++) {
    const t = k * H; T.now = t * 1000; T.t0 = 0;
    while (banBack.length && banBack[0].t <= t) T.banGone[banBack.shift().i] = 0;
    for (const q of cars) {
      const c = q.c;
      if (q.fin != null) { q.inp.go = false; Kart.step(c, q.inp, T); continue; }
      q.inp.go = true;
      if (k === 0 && q.start) Kart.startBoost(c, q.start);
      if (k % 4 === 0) { wakeL[cars.indexOf(q)] = null; Kart.wake(c, wakeL.filter(Boolean), 4 * H); wakeL[cars.indexOf(q)] = c; }
      Kart.autoDrive(c, q.inp, T, q.o);
      Kart.step(c, q.inp, T);
      if (c.ev & 64) { T.banGone[c.ban] = 1; banBack.push({ i: c.ban, t: t + 6 }); }
      c.ev = 0;
      // 끼면 4초 뒤 길 가운데로 (서버 봇과 같음)
      if (Math.hypot(c.x - q.sx, c.z - q.sz) > 5 || q.inp.hold || c.flatT > 0 || c.fallT > 0) { q.sx = c.x; q.sz = c.z; q.sAt = t; }
      else if (t - q.sAt > 4) { const g = Track.posAt(T, c.s, 0), m = Kart.create(g.x, g.z, g.yaw, c.kt); m.hi = c.hi; m.gauge = c.gauge; m.boosters = c.boosters; m.ghostT = 1.5; q.c = m; wakeL[cars.indexOf(q)] = m; q.sAt = t; q.stuck++; }
      const s = Track.progress(T, q.c.x, q.c.z, q.c.y, q.c.s, q.c.d);
      if (!Track.linkPass(T, q.ps, q.c.x, q.c.z, q.c.ly, q.c.s, q.c.d)) Track.advance(T, q.ps, s);
      if (Track.finished(T, q.ps, laps)) { q.fin = t; done++; }
    }
    // 차끼리 충돌: 한 쌍에 한 번씩 (원래 게임에서는 두 폰이 각자 자기 차를 계산하지만 결과는 같음)
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const A = cars[i], B = cars[j], a = A.c, b = B.c;
      if (A.fin != null || B.fin != null || a.ghostT > 0 || b.ghostT > 0 || t < 0.05) continue;
      const dx = a.x - b.x, dz = a.z - b.z; if (dx * dx + dz * dz > 9) continue;
      Object.assign(prox, { x: b.x, z: b.z, dx: b.x, dz: b.z, yaw: b.yaw, dyaw: b.yaw, vx: b.vx, vz: b.vz, y: b.y, ex: 0, ez: 0, eyaw: 0, flags: Kart.flagsOf(b), bumpT: -1, m: b.K.mass });
      Kart.collide(a, prox, res, t * 1000);
      if (!res.hit) continue;
      b.x = prox.dx; b.z = prox.dz; b.vx = prox.vx; b.vz = prox.vz;
      const ja = Math.hypot(res.jx, res.jz), jb = Math.hypot(res.ox, res.oz);
      if (t - touch[i * n + j] > 0.3) { A.hits++; B.hits++; } // (0.3초 넘게 떨어져 있다가 다시 닿으면 새로 부딪힌 것)
      touch[i * n + j] = t; A.lost += ja; B.lost += jb;
    }
  }
  return cars.map((q) => ({ kt: q.kt, t: q.fin != null ? q.fin : maxT, done: q.fin != null, hits: q.hits, lost: q.lost, stuck: q.stuck }));
}
function packCourse(id, races, seed0) {
  const out = [];
  for (let r = 0; r < races; r++) {
    const kts = []; for (let i = 0; i < 8; i++) kts.push((i + r) % NT); // 다섯 종류를 돌아가며 섞음 (판마다 한 칸씩 밀어서 둘씩 나오는 종류가 바뀜)
    out.push(packRace(id, kts, seed0 + r * 7919));
  }
  return { id, name: Track.build(id).name, races: out };
}

// ---------- 부딪힘 세기 ----------
// 두 차가 나란히 달리다 옆으로 3m/s로 붙음 · 뒤차가 앞차를 8m/s 빠르게 들이받음 → 각자 속도가 얼마나 바뀌는지
function pushTest() {
  const rows = [];
  for (let a = 0; a < NT; a++) for (let b = 0; b < NT; b++) {
    const A = Kart.create(0, 0, 0, a), B = Kart.create(1.55 * P.SIZE, 0, 0, b), p = Kart.proxyNew(), res = {};
    A.vz = 25; A.vx = 1.5; Object.assign(p, { x: B.x, z: B.z, dx: B.x, dz: B.z, yaw: 0, dyaw: 0, vx: -1.5, vz: 25, y: 0, flags: 0, m: B.K.mass, t: 0 });
    Kart.collide(A, p, res, 0); const side = [Math.hypot(res.jx, res.jz), Math.hypot(res.ox, res.oz)];
    const C = Kart.create(0, 0, 0, a), q = Kart.proxyNew(); C.vz = 30; Object.assign(q, { x: 0, z: 2.6 * P.SIZE, dx: 0, dz: 2.6 * P.SIZE, yaw: 0, dyaw: 0, vx: 0, vz: 22, y: 0, flags: 0, m: Kart.TYPES[b].mass, t: 0 });
    Kart.collide(C, q, res, 0); const rear = [C.vz, q.vz];
    rows.push({ a, b, side, rear });
  }
  return rows;
}

// ---------- 손에 느껴지는 차이 ----------
// 평지 직선에서의 가속은 kart.js step의 엔진 식 그대로 (부스터 · 슬립스트림 없이)
function accelTime(K, v0, v1) {
  const vmax = P.VMAX * K.v; let v = v0, t = 0;
  while (v < v1 && t < 30) { v += Math.min(P.ACC + (P.ACC_HI - P.ACC) * Math.max(0, Math.min(1, (v - P.ACC_V0) / (P.ACC_V1 - P.ACC_V0))), P.ACC_K * (vmax - v)) * K.acc * H; t += H; }
  return t;
}
// 넓은 빈 땅에서 최고 속도로 달리다 드리프트를 꾹 누르고, 게이지 한 칸을 채우는 데 걸리는 시간
let flat = null;
function gaugeTime(k) {
  if (!flat) { Track.DEFS.flat = Object.assign({}, Track.DEFS.blue, { name: '빈 땅', width: 24, laps: 1, corners: [[-900, 0, 50], [900, 0, 50], [900, 1500, 50], [-900, 1500, 50]], areas: [{ pts: [[-880, -600], [880, -600], [880, 1400], [-880, 1400]] }], hills: undefined, jumps: undefined, pads: undefined, links: undefined, bananas: [] }); flat = Track.build('flat'); delete Track.DEFS.flat; }
  const c = Kart.create(0, 100, 0, k), inp = Kart.newInput(); inp.go = true; c.vz = P.VMAX * Kart.TYPES[k].v; let t = 0;
  for (let i = 0; i < 0.5 / H; i++) Kart.step(c, inp, flat); // (땅에 자리를 잡음)
  for (inp.steer = 1, inp.drift = true; t < 9 && c.gauge < 1; t += H) Kart.step(c, inp, flat);
  return t;
}
function feelRows() {
  const KMH = 6.4, side = pushTest();
  return Kart.TYPES.map((K, k) => {
    const v150 = 150 / KMH, sp = side.find((r) => r.a === k && r.b === 0);
    return {
      name: K.name, top: P.VMAX * K.v * KMH, boost: P.VBOOST * K.v * KMH,
      start: accelTime(K, 0, v150), back: accelTime(K, 80 / KMH, v150), // 출발해서 150km/h까지 · 80km/h로 느려진 뒤 150km/h까지 (초)
      r: v150 / (P.TURN * K.turn * Math.pow(P.TURN_V / Math.max(v150, 14), P.TURN_VP)), // 150km/h에서 방향키만으로 도는 원의 반지름 (m)
      dw: K.drift, grip: K.grip, drag: K.drag, gauge: gaugeTime(k), // 드리프트 회전 · 접지 · 미끄럼 손실 배율, 게이지 한 칸을 채우는 시간(초)
      wall: 1 - Math.min(0.5, 15 * 0.03) * K.sturdy, ban: K.sturdy === 1 ? P.SPIN_KEEP : 1 - (1 - P.SPIN_KEEP) * K.sturdy, // 벽에 15m/s로 박은 뒤 · 바나나를 밟은 순간 남는 속도
      push: sp.side[0], // 기본 카트와 옆으로 붙었을 때 내가 받는 속도 변화 (기본끼리 3.7)
    };
  });
}

// ---------- 일꾼 (여러 코스를 동시에) ----------
if (!isMainThread) {
  const { job, id, races, seed } = workerData;
  parentPort.postMessage(job === 'solo' ? soloCourse(id) : packCourse(id, races, seed));
  return;
}
const MODES = ['solo', 'pack', 'push', 'feel', 'all'];
const mode = MODES.includes(process.argv[2]) ? process.argv[2] : 'all';
const ids = process.argv.slice(MODES.includes(process.argv[2]) ? 3 : 2);
const IDS = ids.length ? ids : Track.list().filter((x) => !x.drill).map((x) => x.id);
const JOBS = Number(process.env.JOBS) || os.cpus().length, RACES = Number(process.env.RACES) || 12;
function runAll(job) {
  return new Promise((resolve) => {
    const todo = IDS.slice(), out = []; let live = 0;
    const next = () => {
      if (!todo.length && !live) return resolve(out);
      while (live < JOBS && todo.length) {
        const id = todo.shift(); live++;
        const w = new Worker(__filename, { workerData: { job, id, races: RACES, seed: 1 + IDS.indexOf(id) * 101 }, env: process.env, argv: [] });
        w.on('message', (r) => out.push(r)); w.on('error', (e) => { console.error(id, e); }); w.on('exit', () => { live--; next(); });
      }
    };
    next();
  });
}
const pct = (v) => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
const pad = (s, n) => { s = String(s); let w = 0; for (const ch of s) w += ch.charCodeAt(0) > 0x2e80 ? 2 : 1; return s + ' '.repeat(Math.max(0, n - w)); };
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

(async () => {
  const f = (v) => +v.toFixed(3);
  console.log('카트 종류 (막대 [최고 속도, 가속, 코너링, 무게] → 배율):\n' + Kart.TYPES.map((t, k) => `  ${k} ${t.name} [${t.bars}] 속도 ${f(t.v)} 가속 ${f(t.acc)} 회전 ${f(t.turn)} 드리프트 ${f(t.drift)} 미끄럼 손실 ${f(t.drag)} 접지 ${f(t.grip)} 게이지 ${f(t.gauge)} 무게 ${f(t.mass)}`).join('\n'));
  if (mode === 'feel' || mode === 'all') {
    console.log('\n[손에 느껴지는 차이] 출발: 0→150km/h(초) · 회복: 80→150km/h(초) · 도는 크기: 150km/h에서 방향키만으로 도는 원의 반지름 · 게이지: 한 칸 채우는 데 미끄러지는 시간 · 벽: 15m/s로 박은 뒤 남는 속도 · 밀림: 기본 카트와 옆으로 붙을 때 받는 충격(기본끼리 3.7)');
    console.log(pad('', 10) + ['최고 속도', '부스터', '출발', '회복', '도는 크기', '드리프트', '접지', '미끄럼 손실', '게이지', '벽', '바나나', '밀림'].map((h) => pad(h, 13)).join(''));
    for (const r of feelRows()) console.log(pad(r.name, 10) + [r.top.toFixed(0) + 'km/h', r.boost.toFixed(0) + 'km/h', r.start.toFixed(2) + '초', r.back.toFixed(2) + '초', r.r.toFixed(1) + 'm', '×' + r.dw.toFixed(2), '×' + r.grip.toFixed(2), '×' + r.drag.toFixed(2), r.gauge.toFixed(2) + '초', Math.round(r.wall * 100) + '%', Math.round(r.ban * 100) + '%', r.push.toFixed(1)].map((v) => pad(v, 13)).join(''));
  }
  if (mode === 'solo' || mode === 'all') {
    const res = (await runAll('solo')).sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));
    console.log('\n[혼자 달리기] 봇 운전 ' + SOLO_DRV.length + '가지 평균, 기본 카트 대비 시간 차 (−가 더 빠름). 맨 오른쪽은 그 코스에서 가장 빠른 카트');
    console.log(pad('코스', 18) + pad('기본(초)', 10) + NAMES.slice(1).map((n) => pad(n, 10)).join('') + '가장 빠름');
    const tot = NAMES.map(() => []), totH = NAMES.map(() => []), wins = NAMES.map(() => 0);
    for (const r of res) {
      const all = r.rows.map((x) => x.t), hum = r.rows.filter((x) => x.human).map((x) => x.t);
      const d = NAMES.map((_, k) => mean(all.filter((x) => x[0] > 0 && x[k] > 0).map((x) => (x[k] / x[0] - 1) * 100)));
      NAMES.forEach((_, k) => totH[k].push(mean(hum.filter((x) => x[0] > 0 && x[k] > 0).map((x) => (x[k] / x[0] - 1) * 100))));
      const t0 = mean(all.map((x) => x[0]).filter((v) => v > 0)), fin = all.every((x) => x.every((v) => v > 0));
      d.forEach((v, k) => tot[k].push(v));
      let bk = 0; d.forEach((v, k) => { if (v < d[bk]) bk = k; }); wins[bk]++;
      console.log(pad(r.name, 18) + pad(t0.toFixed(1), 10) + d.slice(1).map((v) => pad(pct(v), 10)).join('') + NAMES[bk] + (fin ? '' : '  (완주 못 한 주행 있음)'));
    }
    console.log(pad('평균', 18) + pad('', 10) + tot.slice(1).map((a) => pad(pct(mean(a)), 10)).join(''));
    console.log(pad('(사람 흉내만)', 18) + pad('', 10) + totH.slice(1).map((a) => pad(pct(mean(a)), 10)).join('') + '← 늦게 꺾어서 벽에 더 자주 닿는 운전');
    console.log('가장 빠른 코스 수: ' + NAMES.map((n, k) => n + ' ' + wins[k]).join(' · '));
  }
  if (mode === 'pack' || mode === 'all') {
    const res = (await runAll('pack')).sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));
    console.log('\n[여럿이 부딪히며] 코스마다 ' + RACES + '판 × 봇 8대 (다섯 종류를 섞음, 차끼리 충돌 · 슬립스트림 켬). 종류별 평균 등수와 그 판 평균 대비 시간 차');
    console.log(pad('코스', 18) + NAMES.map((n) => pad(n, 16)).join(''));
    const allP = NAMES.map(() => []), allT = NAMES.map(() => []), allL = NAMES.map(() => []), allH = NAMES.map(() => []);
    let unfinished = 0;
    for (const r of res) {
      const pl = NAMES.map(() => []), dt = NAMES.map(() => []);
      for (const race of r.races) {
        const m = mean(race.map((x) => x.t)), sorted = race.slice().sort((a, b) => a.t - b.t);
        race.forEach((x) => { pl[x.kt].push(sorted.indexOf(x) + 1); dt[x.kt].push((x.t / m - 1) * 100); allL[x.kt].push(x.lost); allH[x.kt].push(x.hits); if (!x.done) unfinished++; });
      }
      NAMES.forEach((_, k) => { allP[k].push(...pl[k]); allT[k].push(...dt[k]); });
      console.log(pad(r.name, 18) + NAMES.map((_, k) => pad(mean(pl[k]).toFixed(2) + '등 ' + pct(mean(dt[k])), 16)).join(''));
    }
    console.log(pad('평균', 18) + NAMES.map((_, k) => pad(mean(allP[k]).toFixed(2) + '등 ' + pct(mean(allT[k])), 16)).join(''));
    console.log('한 판에 부딪힌 횟수 · 부딪혀서 바뀐 속도 합(m/s): ' + NAMES.map((n, k) => `${n} ${mean(allH[k]).toFixed(1)}번 · ${mean(allL[k]).toFixed(0)}`).join(' / ') + (unfinished ? `  (시간 안에 못 들어온 차 ${unfinished}대)` : ''));
  }
  if (mode === 'push' || mode === 'all') {
    console.log('\n[부딪힘 세기] 왼쪽 차가 받은 속도 변화 / 오른쪽 차가 받은 속도 변화 (m/s). 옆: 나란히 달리다 3m/s로 붙음, 뒤: 30m/s로 22m/s 앞차를 들이받은 뒤 각자 속도');
    const rows = pushTest();
    console.log(pad('', 12) + NAMES.map((n) => pad('상대 ' + n, 22)).join(''));
    for (let a = 0; a < NT; a++) console.log(pad(NAMES[a], 12) + NAMES.map((_, b) => { const r = rows.find((x) => x.a === a && x.b === b); return pad('옆 ' + r.side[0].toFixed(1) + '/' + r.side[1].toFixed(1) + ' 뒤 ' + r.rear[0].toFixed(0) + '/' + r.rear[1].toFixed(0), 22); }).join(''));
  }
})();
