// 견인 · 플라잉펫이 경기를 어떻게 바꾸는지 봇 8대로 재기 (서버 · 혼자 연습과 같은 계산, 화면 없이 node만)
//
//   node tools/tow-check.js [코스id...]
//     코스마다 견인 끔 · 견인만(펫 힘 없음) · 견인 + 펫을 같은 판(같은 자리 · 같은 카트)으로 RACES번씩(기본 4) 견줌.
//     '견인 + 펫'은 한 판을 펫만 돌려 가며 네 번 달림 → 모든 차가 네 펫을 한 번씩 → 펫끼리의 차이가 바로 보임.
//   LEVELS=0,0,1,1,1,2,2,3  봇 실력 (기본). 사람들처럼 실력이 섞인 판. 비슷한 실력끼리는 LEVELS=1,1,1,1,1,1,1,1
//   ITEM=1  아이템전으로     PETS='[{"v":1},{},{},{}]'  펫 숫자를 잠깐 바꿔서 돌려 보기 (kart.js의 PETS)     P='{"TOW_V":2}'  견인 숫자도
//   재는 것: 1등 시간, 1등-2등 · 1등-꼴찌 차이, 뒤에서부터 한 대씩의 평균, 선두가 바뀐 횟수, 가장 센 봇이 1등 한 비율, 추락 · 복귀(끼임) · 미완주,
//     펫마다: 그 판 평균 시간과의 차이(%), 1등 비율. '뒤' = 그 판에서 실력이 낮은 절반만 (견인을 많이 받는 차들)
'use strict';
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Kart, rng } = require('./sim.js');
const Items = require('../public/items.js');
const P = Kart.P, H = P.H, BOT = Kart.BOT, NP = Kart.PETS.length;
if (process.env.P) Object.assign(P, JSON.parse(process.env.P));
if (process.env.PETS) JSON.parse(process.env.PETS).forEach((q, i) => Object.assign(Kart.PETS[i], q));
const PET0 = Kart.PETS.map((q) => ({ v: q.v, acc: q.acc }));

// mode: 0 견인 끔, 1 견인만, 2 견인 + 펫(turn만큼 돌림)
function race(id, levels, seed, mode, turn, item) {
  const T = Track.build(id), rnd = rng(seed), laps = T.p2p ? 1 : T.laps, n = levels.length;
  Kart.PETS.forEach((q, i) => { q.v = mode === 2 ? PET0[i].v : 0; q.acc = mode === 2 ? PET0[i].acc : 0; });
  T.banGone.fill(0); T.t0 = 0; Items.off(T); const banBack = [];
  const G = item ? Items.create(T, laps, () => {}, rnd) : null;
  const order = levels.map((l) => [rnd(), l]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
  const cars = order.map((lv, k) => { const g = Track.grid(T, k); if (G) Items.join(G, k, lv); const cfg = BOT.config(k, lv); if (item) cfg.gauge = 1; const kt = Math.floor(rnd() * Kart.TYPES.length), pet = (k + turn) % NP; return { k, lv, pet, c: Kart.create(g.x, g.z, g.yaw, kt, pet), cfg, inp: Kart.newInput(), ps: Track.newProgress(), fin: null, sx: g.x, sz: g.z, sAt: 0, tot: 0, s: 0, towT: 0, towSum: 0 }; });
  const res = {}, maxT = T.len * laps / 12 + 90; let done = 0, leader = -1, lead = 0, falls = 0, stuck = 0, swaps = 0;
  for (let i = 0; i * H < maxT && done < n; i += 2) {
    const t = i * H; T.now = t * 1000;
    while (banBack.length && banBack[0].t <= t) T.banGone[banBack.shift().i] = 0;
    const live = cars.filter((q) => q.fin == null).map((q) => q.c), all = cars.map((q) => q.c);
    for (const q of cars) {
      const go = q.fin == null; let c = q.c; q.cfg.drive.cars = all;
      if (go) { Kart.wake(c, live, 2 * H); Kart.tow(c, mode ? Track.behind(T, laps, lead, q.ps, q.s) : 0, 2 * H); if (c.tow > 0.1) q.towT += 2 * H; q.towSum += c.tow * 2 * H; }
      for (let s = 0; s < 2; s++) {
        q.inp.go = go; if (go && !q.on) { q.on = true; if (q.cfg.start) Kart.startBoost(c, q.cfg.start); }
        Kart.autoDrive(c, q.inp, T, q.cfg.drive); Kart.step(c, q.inp, T);
        if (c.ev & 64) { T.banGone[c.ban] = 1; banBack.push({ i: c.ban, t: t + 6 }); }
        if (c.ev & 2048) falls++;
        Kart.botPace(c, q.inp, q.cfg, go); c.ev = 0;
      }
      if (!go) continue;
      if (Math.hypot(c.x - q.sx, c.z - q.sz) > 5 || q.inp.hold || c.flatT > 0 || c.fallT > 0) { q.sx = c.x; q.sz = c.z; q.sAt = t; }
      else if (t - q.sAt > 4) { const g = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d), m = Kart.create(g.x, g.z, g.yaw, c.kt, c.pet); m.hi = c.hi; m.gauge = c.gauge; m.boosters = c.boosters; m.ghostT = 1.5; q.c = c = m; q.sAt = t; stuck++; }
      const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d);
      if (!Track.linkPass(T, q.ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, q.ps, s);
      q.tot = Track.total(T, q.ps, s); q.s = s; if (q.ps.lap >= 0) lead = Math.max(lead, Track.run(T, q.ps, s));
      if (Track.finished(T, q.ps, laps)) { q.fin = t; done++; }
    }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (cars[a].fin == null && cars[b].fin == null) Kart.collideCars(cars[a].c, cars[b].c, res);
    if (G) { for (const q of cars) { q.c.f = Kart.flagsOf(q.c); Items.move(G, q.k, q.c, q.s || 0, q.tot, q.fin == null, q.c); } Items.tick(G, t * 1000); }
    if (t > 5 && !done) { let b = -1, bt = -1e9; for (const q of cars) if (q.tot > bt) { bt = q.tot; b = q.k; } if (b !== leader) { if (leader >= 0) swaps++; leader = b; } }
  }
  const f = cars.map((q) => q.fin == null ? maxT : q.fin), so = f.slice().sort((a, b) => a - b), win = f.indexOf(so[0]), mid = levels.slice().sort((a, b) => a - b)[n >> 1];
  return { f: so, swaps, falls, stuck, dnf: cars.filter((q) => q.fin == null).length, top: cars[win].lv === Math.max(...levels) ? 1 : 0, cars: cars.map((q, k) => ({ k, pet: q.pet, t: f[k], win: k === win, back: q.lv < mid || (q.lv === mid && q.k % 2 === 0), towT: q.towT / f[k], tow: q.towSum / f[k] })) };
}
const LV = (process.env.LEVELS || '0,0,1,1,1,2,2,3').split(',').map(Number), RACES = Number(process.env.RACES) || 4, ITEM = !!process.env.ITEM;
if (!isMainThread) {
  const { id, seed } = workerData, out = [[], [], []];
  for (let r = 0; r < RACES; r++) { const sd = seed + r * 7919; out[0].push(race(id, LV, sd, 0, 0, ITEM)); out[1].push(race(id, LV, sd, 1, 0, ITEM)); for (let k = 0; k < NP; k++) out[2].push(Object.assign(race(id, LV, sd, 2, k, ITEM), { set: r })); }
  parentPort.postMessage({ id, out }); return;
}
const IDS = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id);
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), f1 = (v) => v.toFixed(1);
(async () => {
  const t0 = Date.now(), todo = IDS.slice(), got = []; let live = 0;
  await new Promise((resolve) => { const next = () => { if (!todo.length && !live) return resolve(); while (live < (Number(process.env.JOBS) || os.cpus().length) && todo.length) { const id = todo.shift(); live++; const w = new Worker(__filename, { workerData: { id, seed: 11 + IDS.indexOf(id) * 101 }, env: process.env }); w.on('message', (m) => got.push(m)); w.on('error', (e) => console.error(id, e)); w.on('exit', () => { live--; next(); }); } }; next(); });
  got.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));
  const line = (name, rs) => { const n = rs[0].f.length, cs = rs.flatMap((r) => r.cars); console.log(name.padEnd(22), '1등', f1(mean(rs.map((r) => r.f[0]))), '| 1등과의 차이', Array.from({ length: n - 1 }, (_, i) => f1(mean(rs.map((r) => r.f[i + 1] - r.f[0])))).join(' '), '| 선두바뀜', f1(mean(rs.map((r) => r.swaps))), '최강1등', Math.round(mean(rs.map((r) => r.top)) * 100) + '%', '견인 받은 시간', Math.round(mean(cs.map((c) => c.towT)) * 100) + '% 평균 +' + (mean(cs.map((c) => c.tow)) * 6.4).toFixed(1) + 'km/h', '| 추락', f1(mean(rs.map((r) => r.falls))), '복귀', rs.reduce((x, r) => x + r.stuck, 0), '미완주', rs.reduce((x, r) => x + r.dnf, 0)); };
  const NAMES = ['견인 끔', '견인만', '견인+펫'];
  if (process.env.EACH) for (const g of got) g.out.forEach((rs, m) => line(g.id + ' ' + NAMES[m], rs));
  console.log(`봇 ${LV.length}대(실력 ${LV.join(',')}) · 코스 ${got.length}개 · ${RACES}판씩${ITEM ? ' · 아이템전' : ''} · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
  for (let m = 0; m < 3; m++) line(NAMES[m], got.flatMap((g) => g.out[m]));
  // 펫끼리: 같은 판 · 같은 차가 펫만 바꿔 달린 네 번의 평균과 견줌
  const all = Kart.PETS.map(() => ({ d: [], b: [], w: 0 })); let races = 0;
  for (const g of got) for (let r = 0; r < RACES; r++) { const four = g.out[2].filter((q) => q.set === r); races += four.length; for (let k = 0; k < LV.length; k++) { const c = four.map((q) => q.cars[k]), avg = mean(c.map((q) => q.t)); for (const q of c) { const d = (q.t / avg - 1) * 100; all[q.pet].d.push(d); if (q.back) all[q.pet].b.push(d); if (q.win) all[q.pet].w++; } } }
  const err = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2)) / Math.max(1, a.length)); };
  all.forEach((q, i) => console.log('  ' + Kart.PETS[i].name.padEnd(6), '시간', (mean(q.d) >= 0 ? '+' : '') + mean(q.d).toFixed(2) + '% (±' + err(q.d).toFixed(2) + ')', '· 뒤쪽 차만', (mean(q.b) >= 0 ? '+' : '') + mean(q.b).toFixed(2) + '% (±' + err(q.b).toFixed(2) + ')', '· 1등', Math.round(q.w / races * 100) + '%'));
})();
