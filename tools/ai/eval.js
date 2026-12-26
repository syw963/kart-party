// 봇 운전 시험: 봇마다 혼자(solo) 또는 여럿이(race) 출발선부터 완주까지 달려서 시간 · 벽 · 추락을 잼. 게임과 같은 계산(Brain.drive → Kart.step), 화면 없이 node만
//   node tools/ai/eval.js [코스id...]       DRV=net,lv7,rule  견줄 운전 방식 (기본 net)
//     net은 따로 안 적으면 본길 · 출발 부스터 없음 (lvN과 견주려면 net:mask=best;start=2;temp=0.3)
//     net[:lag=2;hold=2;sloppy=1;noDrag=1;noIb=1;noSnake=1;rest=2;save=2;temp=0.3;mask=links|none|best;start=2]  신경망     lvN  게임의 봇 N단계(0 쉬움 ~ 7 종말)     rule  규칙으로 짠 옛 운전
//   NET=파일  다른 신경망     LAPS=1  바퀴 수     KT=0..4  카트 종류     CARS=8  여럿이 같이 (DRV를 차례로 돌려 가며 태움)     RUNS=1  판 수     EACH=1  코스마다 보기
'use strict';
const os = require('os'), path = require('path'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Kart, Brain, rng, linkBits } = require('./env.js'), H = Kart.P.H;
if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET)));
const DRV = (process.env.DRV || 'net').split(/,(?=[a-z]+\d*(?::|,|$))/).map((t) => { const [name, o] = t.split(':'), opt = {}; if (o) for (const q of o.split(/[;+]/)) { const [k, v] = q.split('='); opt[k] = isNaN(v) ? v : Number(v); } return { t, name, opt }; });
function race(id, drv, seed, laps, kts) {
  const T = Track.build(id), rnd = rng(seed), n = drv.length, L = laps || (T.p2p ? 1 : T.laps); T.banGone.fill(0); T.t0 = 0; T.item = 0; T.drops = null; const back = [], hit = {};
  const cars = drv.map((d, k) => { const g = Track.grid(T, k), c = Kart.create(g.x, g.z, g.yaw, kts[k]), q = { c, d, inp: Kart.newInput(), ps: Track.newProgress(), fin: null, sx: g.x, sz: g.z, sAt: 0, wall: 0, fall: 0, stuck: 0, flat: 0, gain: 0, ib: 0, drag: 0, tap: 0, ban: 0, ex: 0, rev: 0, v: 0, s0: 0, took: {}, lk: -1 }; const m = /^(lv)(\d)$/.exec(d.name);
    if (d.name === 'rule') q.cfg = { drive: { cut: true, fork: k % 2, ib: 1, drag: 1 } }; else if (m) { q.cfg = Kart.BOT.config(n > 1 ? k : (seed / 131 | 0) % 8, Number(m[2]), rng(seed * 31 + k)); if (q.cfg.start) Kart.startBoost(c, q.cfg.start); } else { const o = Object.assign({}, d.opt); if (o.start) Kart.startBoost(c, o.start); if (o.mask === 'best') { delete o.mask; o.slot = 0; o.cut = true; } else o.mask = o.mask === 'links' ? linkBits(T) : o.mask === 'none' || o.mask === undefined ? 0 : o.mask; o.rnd = rng(seed * 31 + k); q.A = Brain.agent(o); q.off = o.ban; } return q; });
  const all = [], maxT = T.len * L / 10 + 60; let done = 0, t = 0;
  for (let i = 0; i * H < maxT && done < n; i++) {
    t = i * H; T.now = t * 1000; while (back.length && back[0][0] <= t) T.banGone[back.shift()[1]] = 0; if (i % 2 === 0) { all.length = 0; for (const q of cars) if (q.fin === null) all.push(q.c); }
    for (const q of cars) {
      if (q.fin !== null) continue; const c = q.c, I = q.inp; I.go = true; if (i % 2 === 0) Kart.wake(c, all, 2 * H);
      if (q.A) { Brain.drive(q.A, c, I, T, all); if (q.off) { if (q.off === 'flip') { const sd = c.drift || c.dd; if (I.drift && sd && (I.steer * sd < -0.5 || (!c.drift && c.steer * sd < 0))) I.drift = false; } // (반대쪽 드리프트는 앞 드리프트가 다 풀린 뒤에야)
        else I[q.off] = false; } } else { q.cfg.drive.cars = all; Kart.autoDrive(c, I, T, q.cfg.drive); }
      if (Math.abs(I.steer - q.s0) > 0.5) q.tap++; q.s0 = I.steer; const h0 = c.hit; Kart.step(c, I, T); if (c.hit > h0 && c.hit > 1.5) q.wall++;
      if (c.ev & 64) { q.ban++; T.banGone[c.ban] = 1; back.push([t + 6, c.ban]); } if (c.ev & 2048) q.fall++; if (c.ev & 512) q.flat++; if (c.ev & 4) q.gain++; if (c.ev & 4096) q.ib++; if (c.ev & 16384) q.drag++; if (c.ev & 65536) q.ex++; if (c.ev & 2097152) q.rev++; c.ev = 0;
      if (i % 2) continue;
      if (q.A && q.A.P) { const A = q.A, k = A.P.lk[A.i]; if (k !== q.lk) { if (q.lk >= 0 && q.far > 0.6) q.took[q.lk] = (q.took[q.lk] || 0) + 1; q.lk = k; q.far = 0; } else if (k >= 0) { const il = A.P.il[k]; q.far = Math.max(q.far || 0, (A.i - il[0]) / Math.max(1, il[il.length - 1] - il[0])); } } // took: 갈림길마다 끝까지 지나간 횟수
      if (Math.hypot(c.x - q.sx, c.z - q.sz) > 5 || I.hold || c.flatT > 0 || c.fallT > 0) { q.sx = c.x; q.sz = c.z; q.sAt = t; } else if (t - q.sAt > 4) { const g = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d), m = Kart.create(g.x, g.z, g.yaw, c.kt); m.hi = c.hi; Kart.keepGauge(m, c); m.ghostT = 1.5; q.c = m; q.sAt = t; q.stuck++; }
      const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d); if (!Track.linkPass(T, q.ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, q.ps, s); if (Track.finished(T, q.ps, L)) { q.fin = t; done++; }
    }
    if (n > 1 && i % 2) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (cars[a].fin === null && cars[b].fin === null) Kart.collideCars(cars[a].c, cars[b].c, hit);
  }
  return cars.map((q) => ({ d: q.d.t, t: q.fin === null ? maxT : q.fin, dnf: q.fin === null ? 1 : 0, wall: q.wall, fall: q.fall, stuck: q.stuck, flat: q.flat, gain: q.gain, ib: q.ib, drag: q.drag, tap: q.tap, ban: q.ban, ex: q.ex, rev: q.rev, took: q.took, mask: q.A ? q.A.want : 0 }));
}
const LAPS = Number(process.env.LAPS) || 0, CARS = Number(process.env.CARS) || 0, RUNS = Number(process.env.RUNS) || 1, KT = process.env.KT;
function course(id) {
  const out = []; for (let r = 0; r < RUNS; r++) {
    const kt = (k) => KT === undefined ? (CARS ? (k + r) % 5 : 0) : Number(KT);
    if (CARS) { const L = Array.from({ length: CARS }, (_, k) => DRV[(k + r) % DRV.length]); out.push(...race(id, L, 77 + r * 131, LAPS, L.map((_, k) => kt(k)))); } else DRV.forEach((d) => out.push(...race(id, [d], 77 + r * 131, LAPS, [kt(0)])));
  } return out;
}
module.exports = { race, course };
if (!isMainThread) { if (workerData === 'eval') parentPort.on('message', (id) => { if (!id) process.exit(0); parentPort.postMessage({ id, out: course(id) }); }); return; }
if (require.main !== module) return;
const IDS = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id), t0 = Date.now(), got = {}, todo = IDS.slice().sort((a, b) => Track.build(b).len * (LAPS || Track.build(b).laps || 1) - Track.build(a).len * (LAPS || Track.build(a).laps || 1));
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), show = (name, rs) => { const T = rs.reduce((x, q) => x + q.t, 0) / 60, per = (k) => (rs.reduce((x, q) => x + q[k], 0) / T).toFixed(2); return name.padEnd(30) + mean(rs.map((q) => q.t)).toFixed(1).padStart(7) + '초 | 1분에 벽 ' + per('wall') + ' 게이지 ' + per('gain') + ' 순부 ' + per('ib') + ' 끌기 ' + per('drag') + ' 역게 ' + per('rev') + ' 익시드 ' + per('ex') + ' 방향키 ' + per('tap') + ' | 추락 ' + rs.reduce((x, q) => x + q.fall, 0) + ' 깔림 ' + rs.reduce((x, q) => x + q.flat, 0) + ' 바나나 ' + rs.reduce((x, q) => x + q.ban, 0) + ' 끼임 ' + rs.reduce((x, q) => x + q.stuck, 0) + ' 미완주 ' + rs.reduce((x, q) => x + q.dnf, 0); };
let live = 0; for (let j = 0; j < Math.min(Number(process.env.JOBS) || os.cpus().length, todo.length); j++) { const w = new Worker(__filename, { env: process.env, workerData: 'eval' }); live++; const next = () => w.postMessage(todo.shift() || null); w.on('message', (m) => { got[m.id] = m.out; next(); }); w.on('error', (e) => { console.error(e); process.exit(1); }); w.on('exit', () => { if (--live === 0) end(); }); next(); }
function end() {
  if (process.env.EACH) for (const id of IDS) console.log(id.padEnd(11) + DRV.map((d) => { const r = got[id].filter((q) => q.d === d.t); return mean(r.map((q) => q.t)).toFixed(1).padStart(7) + (r.some((q) => q.fall + q.stuck + q.dnf + q.flat) ? ` (떨${r.reduce((x, q) => x + q.fall, 0)} 끼${r.reduce((x, q) => x + q.stuck, 0)} 깔${r.reduce((x, q) => x + q.flat, 0)}${r.some((q) => q.dnf) ? ' 미완' : ''})` : ''); }).join('  |'));
  for (const d of DRV) console.log(show(d.t, IDS.flatMap((id) => got[id].filter((q) => q.d === d.t)))); console.log(((Date.now() - t0) / 1000).toFixed(0) + '초 걸림');
}
