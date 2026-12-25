// 봇 여럿이 함께 달릴 때 서로 겹쳐 달리지 않는지 재기 (서버 · 혼자 연습의 봇과 같은 계산, 화면 없이 node만)
//
//   node tools/bot-traffic.js [코스id...]
//     코스마다 봇 BOTS대(기본 7)가 서버처럼 달림: 실력별 빠르기 · 게이지 · 출발 부스터 · 연타 부스터 · 슬립스트림 · 바나나 · 4초 끼면 복귀.
//     MODE=old,new,ghost 로 방식을 골라 나란히 비교 (기본 old,new)
//       old   : 예전 서버 — 봇끼리 비키지도 부딪히지도 않음 (서로 뚫고 지나감)
//       new   : 지금 서버 — 봇이 둘레의 차를 보고 비켜 가고(autoDrive의 cars), 봇끼리 부딪힘(Kart.collideCars) ('차끼리 충돌' 켬)
//       ghost : '차끼리 충돌' 끔 — 비켜 가기만 하고 부딪히지는 않음
//       solo  : 견줄 기준 — 봇마다 혼자 달린 것처럼 (서로 슬립스트림도 없음. 바나나만 같이 씀)
//   TR='{"ttc":4}'  비켜 가기 숫자(kart.js의 TR)를 잠깐 바꿔서 돌려 보기
//   FALLS=1  낭떠러지로 떨어질 때마다 자리를 찍음
//   MIX=5,6,7  난이도끼리 붙이기: 한 판에 여러 실력을 섞어(자리는 판마다 무작위) 실력마다 평균 등수 · 1등 비율 · 완주 시간을 보여 줌 (LEVEL 대신)
//   LEVEL=봇 실력(0 쉬움 ~ 7 종말, 기본 1, 쉼표로 여럿)  RACES=코스마다 판 수(기본 4)  BOTS=봇 수(기본 7)  LAPS=바퀴(기본: 코스 기본값)  JOBS=동시에 돌릴 수
//   재는 것 (봇 한 대가 달린 시간 중):
//     겹침  : 다른 차와 몸이 겹쳐 있던 시간 비율 (앞뒤 원 둘씩, 반지름 P.R)
//     포개짐 : 거의 같은 자리(가운데끼리 1.3m 안)에 있던 시간 비율 — 화면에서 '한 대처럼 포개져' 보이는 것
//     붙음  : 바로 옆 · 앞뒤 2.2m 안에 다른 차가 있던 시간 비율 (줄지어 딱 붙어 다니는 느낌)
//     닿음  : 1분에 새로 부딪힌 횟수 (부딪힘을 켠 방식에서만). 세게: 그중 두 차의 속도가 합쳐 8m/s 넘게 바뀐 것
//     벽    : 1분에 벽에 세게(6m/s 넘게) 박은 횟수
//     시간  : 완주 시간 평균, 꼴찌 - 1등, 카트 종류마다 그 판 평균과의 차(%)
'use strict';
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Kart, rng } = require('./sim.js');
const P = Kart.P, H = P.H, F = Kart.F;

if (process.env.TR) Object.assign(Kart.TRAFFIC, JSON.parse(process.env.TR)); // 비켜 가기 숫자를 잠깐 바꿔서 돌려 보기 (kart.js의 TR과 같은 모양, 바꿀 것만)
const BOT = Kart.BOT; // 서버 · 혼자 연습과 같은 봇 설정 (줄 · 실력)
const NT = Kart.TYPES.length;

function race(id, level, nBots, seed, mode) {
  const T = Track.build(id), rnd = rng(seed), laps = T.p2p ? 1 : Number(process.env.LAPS) || T.laps;
  const avoid = mode === 'new' || mode === 'ghost', bump = mode === 'new', alone = mode === 'solo';
  T.banGone.fill(0); T.t0 = 0; const banBack = [];
  const cars = [], mix = Array.isArray(level) ? Array.from({ length: nBots }, (_, k) => level[(k + seed) % level.length]) : null; // mix: 봇마다 다른 실력
  if (mix) for (let i = nBots - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = mix[i]; mix[i] = mix[j]; mix[j] = t; }
  for (let k = 0; k < nBots; k++) {
    const g = Track.grid(T, k), kt = Math.floor(rnd() * NT), c = Kart.create(g.x, g.z, g.yaw, kt);
    const lv = mix ? mix[k] : level, cfg = BOT.config(k, lv);
    cars.push({ k, lv, kt, c, cfg, inp: Kart.newInput(), ps: Track.newProgress(), started: false, fin: null, sx: g.x, sz: g.z, sAt: 0, ov: 0, deep: 0, near: 0, live: 0, hits: 0, hard: 0, walls: 0, hitT: -9, stuck: 0, falls: 0 });
  }
  const list = cars.map((q) => q.c), res = {}, touch = new Float64Array(nBots * nBots).fill(-9);
  for (const q of cars) if (avoid) q.cfg.drive.cars = list;
  const maxT = T.len * laps / 12 + 90, TICK = 2; // 서버는 16ms마다 봇을 두 스텝쯤씩 진행
  let done = 0;
  for (let n = 0; n * H < maxT && done < nBots; n += TICK) {
    const t = n * H; T.now = t * 1000;
    while (banBack.length && banBack[0].t <= t) T.banGone[banBack.shift().i] = 0;
    for (let i = 0; i < nBots; i++) list[i] = cars[i].c;
    const wakeL = cars.filter((q) => q.fin == null).map((q) => q.c);
    for (const q of cars) {
      const go = q.fin == null; let c = q.c;
      if (go) Kart.wake(c, alone ? [] : wakeL, TICK * H);
      for (let s = 0; s < TICK; s++) {
        q.inp.go = go;
        if (go && !q.started) { q.started = true; if (q.cfg.start) Kart.startBoost(c, q.cfg.start); }
        Kart.autoDrive(c, q.inp, T, q.cfg.drive);
        Kart.step(c, q.inp, T);
        if (c.ev & 64) { T.banGone[c.ban] = 1; banBack.push({ i: c.ban, t: t + 6 }); }
        if (c.ev & 2048) { q.falls++; if (process.env.FALLS) console.error('추락 ' + id + ' ' + mode + ':' + level + ' 판' + seed + ' 봇' + q.k + ' ' + t.toFixed(1) + '초 s=' + c.s.toFixed(0) + ' d=' + c.d.toFixed(1) + (c.lk ? ' (지름길)' : '') + ' 마지막 부딪힘 ' + (t - (q.bumpT != null ? q.bumpT : -99)).toFixed(1) + '초 전'); }
        if (c.hit > 6 && !(q.hitT > t - 0.3)) { q.walls++; } if (c.hit > 6) q.hitT = t; // 벽에 세게 박음
        Kart.botPace(c, q.inp, q.cfg, go);
        c.ev = 0;
      }
      if (go) {
        if (Math.hypot(c.x - q.sx, c.z - q.sz) > 5 || q.inp.hold || c.flatT > 0 || c.fallT > 0) { q.sx = c.x; q.sz = c.z; q.sAt = t; }
        else if (t - q.sAt > 4) { const g = Track.posAt(T, c.s, 0), m = Kart.create(g.x, g.z, g.yaw, c.kt); m.hi = c.hi; m.gauge = c.gauge; m.boosters = c.boosters; m.ghostT = 1.5; q.c = c = m; q.sAt = t; q.stuck++; }
        const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d);
        if (!Track.linkPass(T, q.ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, q.ps, s);
        if (Track.finished(T, q.ps, laps)) { q.fin = t; done++; }
      }
    }
    for (let i = 0; i < nBots; i++) list[i] = cars[i].c;
    // 봇끼리 부딪힘 (서버 · 혼자 연습과 같은 함수)
    if (bump) for (let i = 0; i < nBots; i++) for (let j = i + 1; j < nBots; j++) {
      const A = cars[i], B = cars[j];
      if (A.fin != null || B.fin != null) continue;
      Kart.collideCars(A.c, B.c, res);
      if (res.hit) { if (t - touch[i * nBots + j] > 0.3) { A.hits++; B.hits++; if (Math.hypot(res.jx, res.jz) + Math.hypot(res.ox, res.oz) > 8) { A.hard++; B.hard++; } } touch[i * nBots + j] = t; A.bumpT = B.bumpT = t; }
    }
    // 재기: 아직 달리는 봇만 (출발 후 3초부터 — 출발 자리는 원래 다닥다닥 붙어 있음)
    if (t < 3) continue;
    for (let i = 0; i < nBots; i++) {
      const A = cars[i], a = A.c; if (A.fin != null || a.fallT > 0 || a.rail) continue;
      A.live += TICK * H;
      let ov = false, deep = false, near = false;
      for (let j = 0; j < nBots; j++) {
        if (j === i) continue;
        const b = cars[j].c; if (b.fallT > 0 || b.rail || Math.abs(a.y - b.y) > 1.2) continue;
        const dx = a.x - b.x, dz = a.z - b.z, d2 = dx * dx + dz * dz;
        if (d2 > 16) continue;
        if (d2 < 1.3 * 1.3) deep = true;
        if (bodyGap(a, b) < 0) ov = true;
        if (bodyGap(a, b) < 0.6) near = true;
      }
      if (ov) A.ov += TICK * H; if (deep) A.deep += TICK * H; if (near) A.near += TICK * H;
    }
  }
  return cars.map((q) => ({ lv: q.lv, kt: q.kt, t: q.fin != null ? q.fin : maxT, done: q.fin != null, live: q.live, ov: q.ov, deep: q.deep, near: q.near, hits: q.hits, hard: q.hard, walls: q.walls, stuck: q.stuck, falls: q.falls }));
}
// 두 차 몸 사이의 빈 거리 (음수면 겹침): 앞뒤 원 두 개씩 중 가장 가까운 것
function bodyGap(a, b) {
  const as = Math.sin(a.yaw), ac = Math.cos(a.yaw), bs = Math.sin(b.yaw), bc = Math.cos(b.yaw); let m = Infinity;
  for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) {
    const dx = a.x + as * P.L * i - b.x - bs * P.L * j, dz = a.z + ac * P.L * i - b.z - bc * P.L * j;
    m = Math.min(m, Math.hypot(dx, dz) - 2 * P.R);
  }
  return m;
}

if (!isMainThread) {
  const { id, levels, modes, races, nBots, seed } = workerData, out = {};
  for (const mode of modes) for (const lv of levels) { const k = mode + ':' + (Array.isArray(lv) ? '섞음' : lv); out[k] = []; for (let r = 0; r < races; r++) out[k].push(race(id, lv, nBots, seed + r * 7919, mode)); }
  parentPort.postMessage({ id, name: Track.build(id).name, out });
  return;
}

const IDS = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id);
const MODES = (process.env.MODE || (process.env.MIX ? 'new' : 'old,new')).split(','), MIX = process.env.MIX ? process.env.MIX.split(',').map(Number) : null, LEVELS = MIX ? [MIX] : (process.env.LEVEL || '1').split(',').map(Number);
const RACES = Number(process.env.RACES) || 4, NB = Number(process.env.BOTS) || 7, JOBS = Number(process.env.JOBS) || os.cpus().length;
const pad = (s, n) => { s = String(s); let w = 0; for (const ch of s) w += ch.charCodeAt(0) > 0x2e80 ? 2 : 1; return s + ' '.repeat(Math.max(0, n - w)); };
const pc = (v) => (v * 100).toFixed(1).padStart(5) + '%';
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function summary(rs) {
  const all = rs.flat(), live = all.reduce((x, r) => x + r.live, 0) || 1;
  const typeDiff = Array.from({ length: NT }, () => []);
  for (const r of rs) { const avg = mean(r.filter((x) => x.done).map((x) => x.t)); for (const x of r) if (x.done) typeDiff[x.kt].push((x.t / avg - 1) * 100); }
  return {
    ov: all.reduce((x, r) => x + r.ov, 0) / live, deep: all.reduce((x, r) => x + r.deep, 0) / live, near: all.reduce((x, r) => x + r.near, 0) / live,
    hits: all.reduce((x, r) => x + r.hits, 0) / (live / 60), hard: all.reduce((x, r) => x + r.hard, 0) / (live / 60), walls: all.reduce((x, r) => x + r.walls, 0) / (live / 60), stuck: all.reduce((x, r) => x + r.stuck, 0), falls: all.reduce((x, r) => x + r.falls, 0),
    dnf: all.filter((r) => !r.done).length, n: all.length,
    t: mean(all.filter((r) => r.done).map((r) => r.t)), spread: mean(rs.map((r) => { const d = r.filter((x) => x.done).map((x) => x.t); return d.length ? Math.max(...d) - Math.min(...d) : 0; })),
    type: typeDiff.map((a) => (a.length ? mean(a) : NaN)),
  };
}
(async () => {
  const t0 = Date.now(), todo = IDS.slice(), got = [];
  await new Promise((resolve) => {
    let live = 0;
    const next = () => {
      if (!todo.length && !live) return resolve();
      while (live < JOBS && todo.length) {
        const id = todo.shift(); live++;
        const w = new Worker(__filename, { workerData: { id, levels: LEVELS, modes: MODES, races: RACES, nBots: NB, seed: 1 + IDS.indexOf(id) * 101 }, env: process.env, argv: [] });
        w.on('message', (r) => got.push(r)); w.on('error', (e) => console.error(id, e)); w.on('exit', () => { live--; next(); });
      }
    };
    next();
  });
  got.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));
  console.log(`봇 ${NB}대 · 코스마다 ${RACES}판 · 실력 ${MIX ? MIX.join(' 대 ') : LEVELS.join(',')} · ${((Date.now() - t0) / 1000).toFixed(0)}초\n`);
  console.log(pad('코스', 18) + pad('방식', 8) + '  겹침  포개짐   붙음  닿음/분 세게 벽/분  복귀 추락 미완주   평균 시간  꼴찌-1등  ' + Kart.TYPES.map((k) => pad(k.name, 7)).join(''));
  const tot = {};
  for (const g of got) for (const key of Object.keys(g.out)) {
    const s = summary(g.out[key]); (tot[key] = tot[key] || []).push(...g.out[key]);
    console.log(pad(g.name, 18) + pad(key, 8) + pc(s.ov) + ' ' + pc(s.deep) + ' ' + pc(s.near) + (bumpOf(key) ? s.hits.toFixed(1).padStart(7) + s.hard.toFixed(1).padStart(5) : '      -    -') + s.walls.toFixed(1).padStart(6) + String(s.stuck).padStart(6) + String(s.falls).padStart(5) + String(s.dnf).padStart(6) + (s.t.toFixed(1) + '초').padStart(12) + (s.spread.toFixed(1) + '초').padStart(9) + '  ' + s.type.map((v) => pad((v >= 0 ? '+' : '') + v.toFixed(1) + '%', 7)).join(''));
  }
  console.log('');
  for (const key of Object.keys(tot)) {
    const s = summary(tot[key]);
    console.log(pad('전체', 18) + pad(key, 8) + pc(s.ov) + ' ' + pc(s.deep) + ' ' + pc(s.near) + (bumpOf(key) ? s.hits.toFixed(1).padStart(7) + s.hard.toFixed(1).padStart(5) : '      -    -') + s.walls.toFixed(1).padStart(6) + String(s.stuck).padStart(6) + String(s.falls).padStart(5) + String(s.dnf).padStart(6) + (s.t.toFixed(1) + '초').padStart(12) + (s.spread.toFixed(1) + '초').padStart(9) + '  ' + s.type.map((v) => pad((v >= 0 ? '+' : '') + v.toFixed(1) + '%', 7)).join(''));
  }
  if (MIX) for (const key of Object.keys(tot)) { // 실력마다: 같이 달린 판에서의 등수
    const by = {};
    for (const r of tot[key]) r.slice().sort((a, b) => (b.done - a.done) || a.t - b.t).forEach((x, k) => { const b = by[x.lv] = by[x.lv] || { n: 0, place: 0, win: 0, t: 0 }; b.n++; b.place += k + 1; if (!k) b.win++; b.t += x.t; });
    console.log('\n' + key + ' — 한 판에 섞어 달린 결과');
    for (const lv of Object.keys(by)) { const b = by[lv]; console.log('  ' + pad(BOT.LEVELS[lv].name, 8) + '평균 ' + (b.place / b.n).toFixed(2) + '등 · 1등 ' + pc(b.win / tot[key].length) + ' · 평균 ' + (b.t / b.n).toFixed(1) + '초 (' + b.n + '대)'); }
  }
})();
function bumpOf(key) { return key.startsWith('new'); }
