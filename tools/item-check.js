// 아이템전이 제대로 도는지 봇 8대로 재기 (서버 · 혼자 연습과 같은 규칙 public/items.js, 화면 없이 node만)
//
//   node tools/item-check.js [코스id...]
//     코스마다 스피드전 · 아이템전을 RACES판씩(기본 4). 봇 실력은 LEVELS(기본 0,0,1,1,1,2,2,3).
//   BOXES=1  상자가 놓인 자리(본 코스 s)만 보여 줌
//   재는 것: 1등-2등 · 1등-꼴찌 시간 차이, 선두가 바뀐 횟수, 한 사람이 받은 아이템 · 맞은 횟수 · 막은 횟수, 가장 많이 맞은 사람,
//     가장 센 봇이 1등 한 비율, '맞추락' = 맞은 뒤 2.5초 안에 낭떠러지로 떨어진 횟수(0이어야 함), 복귀(끼임), 미완주
'use strict';
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Kart, rng } = require('./sim.js');
const Items = require('../public/items.js');
const P = Kart.P, H = P.H, BOT = Kart.BOT;

function race(id, levels, seed, item) {
  const T = Track.build(id), rnd = rng(seed), laps = T.p2p ? 1 : T.laps, n = levels.length;
  T.banGone.fill(0); T.t0 = 0; Items.off(T); const banBack = [];
  const R = { got: {}, box: 0, use: {}, hit: 0, ban: 0, blk: 0, miss: 0, rk: 0, falls: 0, hitFall: 0, stuck: 0, lead: 0, warn: 1e9 }, hitN = new Array(n).fill(0), hitAt = new Array(n).fill(-99), rkAt = {};
  let now = 0;
  const G = item ? Items.create(T, laps, (e) => {
    if (e[0] === 'box') R.box++; else if (e[0] === 'hit') { R.hit++; hitN[e[1]]++; hitAt[e[1]] = now; if (e[3] === 'ban') R.ban++; else R.warn = Math.min(R.warn, now * 1000 - rkAt[e[4]]); } else if (e[0] === 'blk') R.blk++; else if (e[0] === 'miss') R.miss++; else if (e[0] === 'rk') { R.rk++; rkAt[e[1]] = now * 1000; }
  }, rnd) : null;
  const order = levels.map((l, i) => [rnd(), l]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
  const cars = order.map((lv, k) => { const g = Track.grid(T, k); if (G) Items.join(G, k, lv); const cfg = BOT.config(k, lv); if (item) cfg.gauge = 1; return { k, lv, c: Kart.create(g.x, g.z, g.yaw, Math.floor(rnd() * Kart.TYPES.length)), cfg, inp: Kart.newInput(), ps: Track.newProgress(), fin: null, sx: g.x, sz: g.z, sAt: 0, tot: 0 }; });
  const res = {}, maxT = T.len * laps / 12 + 90; let done = 0, leader = -1;
  for (let i = 0; i * H < maxT && done < n; i += 2) {
    const t = now = i * H; T.now = t * 1000;
    while (banBack.length && banBack[0].t <= t) T.banGone[banBack.shift().i] = 0;
    const live = cars.filter((q) => q.fin == null).map((q) => q.c), all = cars.map((q) => q.c);
    for (const q of cars) {
      const go = q.fin == null; let c = q.c; q.cfg.drive.cars = all;
      if (go) Kart.wake(c, live, 2 * H);
      for (let s = 0; s < 2; s++) {
        q.inp.go = go; if (go && !q.on) { q.on = true; if (q.cfg.start) Kart.startBoost(c, q.cfg.start); }
        Kart.autoDrive(c, q.inp, T, q.cfg.drive); Kart.step(c, q.inp, T);
        if (c.ev & 64) { T.banGone[c.ban] = 1; banBack.push({ i: c.ban, t: t + 6 }); }
        if (c.ev & 2048) { R.falls++; if (t - hitAt[q.k] < 2.5) { R.hitFall++; if (process.env.FALLS) console.error(id, '맞추락', 's', c.s.toFixed(0), 'd', c.d.toFixed(1), (t - hitAt[q.k]).toFixed(2)); } }
        Kart.botPace(c, q.inp, q.cfg, go); c.ev = 0;
      }
      if (!go) continue;
      if (Math.hypot(c.x - q.sx, c.z - q.sz) > 5 || q.inp.hold || c.flatT > 0 || c.fallT > 0) { q.sx = c.x; q.sz = c.z; q.sAt = t; }
      else if (t - q.sAt > 4) { const g = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d), m = Kart.create(g.x, g.z, g.yaw, c.kt); m.hi = c.hi; m.boosters = c.boosters; m.ghostT = 1.5; q.c = c = m; q.sAt = t; R.stuck++; }
      const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d);
      if (!Track.linkPass(T, q.ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, q.ps, s);
      q.tot = Track.total(T, q.ps, s); q.s = s;
      if (Track.finished(T, q.ps, laps)) { q.fin = t; done++; }
    }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (cars[a].fin == null && cars[b].fin == null) Kart.collideCars(cars[a].c, cars[b].c, res);
    if (G) { for (const q of cars) { q.c.f = Kart.flagsOf(q.c); Items.move(G, q.k, q.c, q.s || 0, q.tot, q.fin == null, q.c); } Items.tick(G, t * 1000); }
    if (t > 5) { let b = -1, bt = -1e9; for (const q of cars) if (q.fin == null && q.tot > bt) { bt = q.tot; b = q.k; } if (done === 0 && b !== leader) { if (leader >= 0) R.lead++; leader = b; } }
  }
  const f = cars.map((q) => q.fin == null ? maxT : q.fin).sort((a, b) => a - b), win = cars.slice().sort((a, b) => (a.fin || 1e9) - (b.fin || 1e9))[0];
  return { ...R, t1: f[0], d2: f[1] - f[0], d8: f[n - 1] - f[0], dnf: cars.filter((q) => q.fin == null).length, most: Math.max(...hitN), top: win.lv === Math.max(...levels) ? 1 : 0, n };
}
const LV = (process.env.LEVELS || '0,0,1,1,1,2,2,3').split(',').map(Number), RACES = Number(process.env.RACES) || 4;
if (!isMainThread) { const { id, seed } = workerData, out = [[], []]; for (let r = 0; r < RACES; r++) for (const it of [0, 1]) out[it].push(race(id, LV, seed + r * 7919, it)); parentPort.postMessage({ id, out }); return; }
const IDS = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id);
if (process.env.BOXES) {
  for (const id of IDS) { const T = Track.build(id), B = Items.boxes(T), rows = [...new Set(B.map((b) => b.s))]; console.log(id.padEnd(12), 'len', Math.round(T.p2p ? T.fin : T.len), '줄', rows.map((s) => Math.round(s) + '(' + B.filter((b) => b.s === s).length + ')').join(' ')); }
  return;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), sum = (a) => a.reduce((x, y) => x + y, 0);
(async () => {
  const todo = IDS.slice(), got = []; let live = 0;
  await new Promise((resolve) => { const next = () => { if (!todo.length && !live) return resolve(); while (live < (Number(process.env.JOBS) || os.cpus().length) && todo.length) { const id = todo.shift(); live++; const w = new Worker(__filename, { workerData: { id, seed: 11 + IDS.indexOf(id) * 101 }, env: process.env }); w.on('message', (m) => got.push(m)); w.on('error', (e) => console.error(id, e)); w.on('exit', () => { live--; next(); }); } }; next(); });
  got.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));
  const line = (name, r) => console.log(name.padEnd(20), '1등', mean(r.map((x) => x.t1)).toFixed(1), '1-2등', mean(r.map((x) => x.d2)).toFixed(1), '1-꼴찌', mean(r.map((x) => x.d8)).toFixed(1), '선두바뀜', mean(r.map((x) => x.lead)).toFixed(1), '최강1등', Math.round(mean(r.map((x) => x.top)) * 100) + '%',
    '| 받음', (sum(r.map((x) => x.box)) / sum(r.map((x) => x.n))).toFixed(1), '맞음', (sum(r.map((x) => x.hit)) / sum(r.map((x) => x.n))).toFixed(1), '(바나나', (sum(r.map((x) => x.ban)) / sum(r.map((x) => x.n))).toFixed(1) + ')', '막음', (sum(r.map((x) => x.blk)) / sum(r.map((x) => x.n))).toFixed(1), '최다', mean(r.map((x) => x.most)).toFixed(1), '로켓', sum(r.map((x) => x.rk)), '빗', sum(r.map((x) => x.miss)), '경고', Math.min(...r.map((x) => x.warn)).toFixed(0),
    '| 추락', sum(r.map((x) => x.falls)), '맞추락', sum(r.map((x) => x.hitFall)), '복귀', sum(r.map((x) => x.stuck)), '미완주', sum(r.map((x) => x.dnf)));
  for (const g of got) { line(g.id + ' 스피드', g.out[0]); line(g.id + ' 아이템', g.out[1]); }
  line('모두 스피드전', got.flatMap((g) => g.out[0])); line('모두 아이템전', got.flatMap((g) => g.out[1]));
})();
