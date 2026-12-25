// 익시드가 얼마나 빨라지게 하는지 봇 한 대로 재기 (혼자 달림, 화면 없이 node만)
//
//   node tools/exceed-check.js [코스id...]
//     코스마다 익시드 없이 · 익시드를 쓰며 같은 차(기본 카트)로 끝까지 달려 시간을 견줌
//   LEVELS=0,3,7  봇 실력 (기본: 가장 약한 봇 · 가운데 · 가장 센 봇)     P='{"EX_V":5}'  숫자를 잠깐 바꿔서 (kart.js의 P)     EACH=1  코스마다 한 줄씩
//   재는 것: 완주 시간과 줄어든 %, 한 판에 쓴 횟수, 쓰는 중이던 시간의 비율, 가득 찬 채 안 쓴 시간, 추락 · 복귀(끼임)
'use strict';
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Kart } = require('./sim.js');
const P = Kart.P, H = P.H, BOT = Kart.BOT, TOP = BOT.LEVELS.length - 1;
if (process.env.P) Object.assign(P, JSON.parse(process.env.P));
const LV = (process.env.LEVELS || [0, TOP >> 1, TOP].join(',')).split(',').map(Number);

function run(id, lv, ex) {
  const T = Track.build(id), laps = T.p2p ? 1 : T.laps, g = Track.grid(T, 0), cfg = BOT.config(0, lv), inp = Kart.newInput(), ps = Track.newProgress(), maxT = T.len * laps / 12 + 90;
  let c = Kart.create(g.x, g.z, g.yaw, 0, 0), uses = 0, on = 0, full = 0, falls = 0, stuck = 0, sx = c.x, sz = c.z, sAt = 0, started = false; const back = [];
  T.noEx = !ex; T.banGone.fill(0); T.t0 = 0; cfg.drive.cars = [];
  for (let i = 0; i * H < maxT; i++) {
    const t = i * H; T.now = t * 1000; inp.go = true;
    while (back.length && back[0].t <= t) T.banGone[back.shift().i] = 0;
    if (!started) { started = true; if (cfg.start) Kart.startBoost(c, cfg.start); }
    Kart.autoDrive(c, inp, T, cfg.drive); Kart.step(c, inp, T);
    if (c.ev & 64) { T.banGone[c.ban] = 1; back.push({ i: c.ban, t: t + 6 }); }
    if (c.ev & 2048) falls++; if (c.ev & 65536) uses++; if (c.exOn) on += H; else if (c.ex >= P.EX_MAX) full += H;
    Kart.botPace(c, inp, cfg, true); c.ev = 0;
    if (Math.hypot(c.x - sx, c.z - sz) > 5 || inp.hold || c.flatT > 0 || c.fallT > 0) { sx = c.x; sz = c.z; sAt = t; }
    else if (t - sAt > 4) { const b = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d), n = Kart.create(b.x, b.z, b.yaw, c.kt, c.pet); n.hi = c.hi; Kart.keepGauge(n, c); n.ghostT = 1.5; c = n; sAt = t; stuck++; }
    const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d);
    if (!Track.linkPass(T, ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, ps, s);
    if (Track.finished(T, ps, laps)) return { t, uses, on: on / t, full: full / t, falls, stuck };
  }
  return { t: maxT, uses, on: on / maxT, full: full / maxT, falls, stuck, dnf: 1 };
}
if (!isMainThread) { const { id } = workerData; parentPort.postMessage({ id, r: LV.map((lv) => [run(id, lv, false), run(id, lv, true)]) }); return; }
const IDS = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id), mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const todo = IDS.slice(), got = []; let live = 0;
const next = () => {
  if (!todo.length && !live) return report();
  while (live < (Number(process.env.JOBS) || os.cpus().length) && todo.length) { live++; const w = new Worker(__filename, { workerData: { id: todo.shift() }, env: process.env }); w.on('message', (m) => got.push(m)); w.on('error', (e) => console.error(e)); w.on('exit', () => { live--; next(); }); }
};
function report() {
  got.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));
  const line = (name, q) => { const a = q.map((x) => x[0]), b = q.map((x) => x[1]), sum = (l, k) => l.reduce((x, y) => x + (y[k] || 0), 0); console.log(name.padEnd(20), '시간', mean(a.map((x) => x.t)).toFixed(1) + '초 → ' + mean(b.map((x) => x.t)).toFixed(1) + '초 (' + (mean(q.map((x) => x[1].t / x[0].t - 1)) * 100).toFixed(2) + '%)', '· 쓴 횟수', mean(b.map((x) => x.uses)).toFixed(1), '· 쓰는 중', (mean(b.map((x) => x.on)) * 100).toFixed(1) + '%', '· 가득 찬 채', (mean(b.map((x) => x.full)) * 100).toFixed(1) + '%', '· 추락', sum(a, 'falls') + '→' + sum(b, 'falls'), '복귀', sum(a, 'stuck') + '→' + sum(b, 'stuck'), '미완주', sum(a, 'dnf') + '→' + sum(b, 'dnf')); };
  LV.forEach((lv, k) => { if (process.env.EACH) for (const g of got) line(g.id + ' ' + BOT.LEVELS[lv].name, [g.r[k]]); line(BOT.LEVELS[lv].name + ' (' + got.length + '코스)', got.map((g) => g.r[k])); });
}
next();
