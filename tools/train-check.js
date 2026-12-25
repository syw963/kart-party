// 경기 시계로 움직이는 장치(기차 · 셔터 · 화물차)가 있는 코스 검사: node tools/train-check.js [코스id...]
//  1) 화물차가 기차와 겹치지 않는지, 네거리에서 화물차끼리 만나지 않는지, 초읽기 동안 출발 줄을 지나지 않는지 (장치가 한 바퀴 도는 시간 전체를 0.05초 간격으로)
//  2) 게임의 봇(신경망) · 규칙으로 짠 운전(무리하지 않는 것 · 무리하는 것)을 여러 출발 시각으로 달려 보고: 다 완주하는지, 몇 번 납작해지는지, 건널목 · 셔터 앞에서 얼마나 기다리는지
//  3) 사람처럼 브레이크만 누르고 있어도 건널목 앞에서 서는지 (뒤로 밀려가지 않는지)
'use strict';
const { Track, Kart, rng } = require('./sim.js'), P = Kart.P, H = P.H;
const ids = (process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id)).filter((id) => Track.build(id).timed);
let bad = 0;
for (const id of ids) {
  const T = Track.build(id); T.t0 = 0;
  console.log(`\n=== [${id}] ${T.name}: 기차 ${T.trains.length}, 건널목 ${T.trains.reduce((a, R) => a + R.xs.length, 0)}, 셔터 ${T.gates.length}, 화물차 ${T.obs.filter((o) => o.kind === 'truck').length}, 네거리 ${T.xings.length} ===`);
  // ---- 1) 화물차 ----
  const trucks = T.obs.filter((o) => o.mv && o.mv.lap), per = trucks.length ? T.len / trucks[0].mv.v : 60;
  let hitTrain = 0, hitTruck = 0, onGrid = 0, minTrain = 1e9;
  for (let t = -4.5; t < per * 2; t += 0.05) {
    T.now = t * 1000; Track.moveObs(T, T.now);
    for (const ob of trucks) {
      for (const R of T.trains) { // 기차와의 틈: 화물차가 철길 위(옆으로 기차 반폭 + 화물차 반지름 안)에 있을 때, 그 자리에 기차가 있거나 곧 오는지
        const ax = ob.x - R.x0, az = ob.z - R.z0, u = ax * R.tx + az * R.tz, lat = Math.abs(ax * R.tz - az * R.tx);
        if (u < 0 || u > R.len || lat > R.hw + ob.r + 0.5) continue;
        if (Track.trainOn(R, u - ob.r, u + ob.r, t)) hitTrain++;
        const due = Track.trainDue(R, u - ob.r, t), since = R.period - due - (R.L + 2 * ob.r) / R.v; minTrain = Math.min(minTrain, due, since < 0 ? 0 : since);
      }
      for (const o2 of trucks) if (o2 !== ob && Math.abs(o2.mv.s0 - ob.mv.s0) > 1 && Math.hypot(o2.x - ob.x, o2.z - ob.z) < ob.r + o2.r) hitTruck++;
      if (t <= 0) { const g0 = T.len - 9 - 3 * 7 - 3.5 - 2, s = ob.s; if (s > g0 && s < T.len - 9 + 2) onGrid++; } // (출발 줄: 8대가 서는 자리)
    }
  }
  console.log(`화물차: 기차와 겹침 ${hitTrain}, 서로 겹침 ${hitTruck}, 초읽기 동안 출발 줄 위 ${onGrid}` + (T.trains.length && trucks.length ? `, 건널목에서 기차와 가장 가까웠던 때 ${minTrain.toFixed(1)}초 차이` : ''));
  if (hitTrain || hitTruck || onGrid) bad++;
  // ---- 2) 봇 ----
  const run = (o0, t0, kind) => {
    const o = o0.lv === undefined ? o0 : Kart.BOT.config(1, o0.lv, rng(Math.round(t0 * 10) + 7)).drive; // lv: 게임의 봇(신경망), 나머지는 규칙으로 짠 운전
    const g = Track.grid(T, 0); let c = Kart.create(g.x, g.z, g.yaw); const inp = Kart.newInput(), ps = Track.newProgress();
    let t = t0, flat = 0, wait = 0, back = 0, lastX = c.x, lastZ = c.z, lastT = t, stuck = 0;
    for (; t < t0 + T.len * 3 / 10 + 60; t += H) {
      inp.go = true; T.now = t * 1000; Kart.autoDrive(c, inp, T, o);
      if (kind === 'human') { inp.brake = inp.brake || inp.hold; inp.hold = false; } // 사람: '서 있기'가 없어서 브레이크를 누르고 있음
      if (inp.hold || (kind === 'human' && inp.brake && Math.hypot(c.vx, c.vz) < 2)) wait += H;
      const vf = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw); if (kind === 'human' && inp.brake && vf < -0.3) back += -vf * H;
      Kart.step(c, inp, T);
      if (c.ev & 512) flat++; c.ev = 0;
      if (Math.hypot(c.x - lastX, c.z - lastZ) > 5 || inp.hold || inp.brake || c.flatT > 0 || c.fallT > 0) { lastX = c.x; lastZ = c.z; lastT = t; } else if (t - lastT > 4) { stuck++; lastT = t; const q = Track.posAt(T, c.s, 0), n = Kart.create(q.x, q.z, q.yaw); n.hi = c.hi; c = n; }
      Track.advance(T, ps, Track.progress(T, c.x, c.z, c.y, c.s, c.d));
      if (Track.finished(T, ps, 3)) return { done: true, t: t - t0, flat, wait, back, stuck };
    }
    return { done: false, t: t - t0, flat, wait, back, stuck };
  };
  for (const [name, o, kind] of [['게임의 봇 쉬움', { lv: 0, risk: 1 }], ['게임의 봇 어려움', { lv: 2, risk: 1 }], ['게임의 봇 종말', { lv: 7, risk: 1 }], ['봇 가운데', { lane: 0 }], ['봇 지름길', { lane: 0.6, cut: true }], ['봇 왼쪽 줄', { lane: 4.5 }], ['봇 오른쪽 줄', { lane: -4.5 }], ['무리하는 봇', { lane: 2.5, risk: 1 }], ['무리하는 봇(지름길)', { lane: -1.2, cut: true, risk: 1 }], ['사람 흉내(브레이크로 기다림)', { lane: 1.2 }, 'human']]) {
    let n = 0, done = 0, flat = 0, wait = 0, back = 0, stuck = 0, sum = 0, worst = 0;
    for (let t0 = 0; t0 < 30; t0 += 0.7) { const r = run(o, t0, kind); n++; if (r.done) done++; flat += r.flat; wait += r.wait; back += r.back; stuck += r.stuck; sum += r.t; worst = Math.max(worst, r.t); }
    console.log(`${name.padEnd(16)} ${n}번: 완주 ${done}, 3바퀴 평균 ${(sum / n).toFixed(1)}초(가장 긴 것 ${worst.toFixed(1)}초), 납작 ${flat}번, 기다린 시간 평균 ${(wait / n).toFixed(1)}초, 끼임 ${stuck}` + (kind === 'human' ? `, 브레이크로 뒤로 밀린 거리 평균 ${(back / n).toFixed(1)}m` : ''));
    if (done < n || stuck || (!o.risk && flat)) bad++;
  }
}
if (!ids.length) console.log('경기 시계로 움직이는 장치가 있는 코스가 없음');
console.log(bad ? `\n문제 ${bad}건` : '\n문제 없음');
process.exit(bad ? 1 : 0);
