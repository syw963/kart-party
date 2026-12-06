// 빙빙 도는 지형지물(로봇 카트 · 팽이) 검사: 도는 원을 향해 여러 줄 · 여러 박자로 달려가 부딪혀 보고,
// 그 자리를 지나갈 때까지 걸린 시간을 잼. 12초 안에 못 지나가면 '끌려다님'(도는 것에 붙어서 원을 따라 계속 도는 것).
// (obstacle-test.js는 서 있는 지형지물만 봄)
// node tools/mover-test.js [코스id...]
'use strict';
const { Track, Kart } = require('./sim.js');
const P = Kart.P, H = P.H;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id);
// 부딪힌 뒤의 조작: none 아무것도 안 누름, left · right 한쪽으로만 꺾음(도는 것에서 떨어지면, 길어도 2초 뒤에는 자동 운전), bot 처음부터 자동 운전
const POLICY = { none: 0, left: -1, right: 1, bot: null };
let total = 0, dragAll = 0;
for (const id of ids) {
  const T = Track.build(id); if (!T.obs.some((o) => o.mv)) continue;
  let runs = 0, hits = 0, slow = 0, drag = 0, sum = 0; const where = [];
  T.obs.forEach((ob, oi) => {
    if (!ob.mv) return;
    const s0 = ob.s, per = 2 * Math.PI / Math.abs(ob.mv.w);
    const at = (s) => ((Math.round(s / T.ds) % T.N) + T.N) % T.N, lim = T.hw[at(s0)] - P.R - 0.05, limS = T.hw[at(s0 - 40)] - P.R - 0.05;
    for (const pol of Object.keys(POLICY)) for (let lane = -lim; lane <= lim; lane += 1) for (let q = 0; q < 20; q++) {
      const t0 = q / 20 * per, p = Track.posAt(T, s0 - 40, Math.max(-limS, Math.min(limS, lane))), c = Kart.create(p.x, p.z, p.yaw), inp = Kart.newInput();
      c.vx = Math.sin(p.yaw) * 30; c.vz = Math.cos(p.yaw) * 30; T.banGone.fill(1);
      let hitT = -1, passed = -1;
      for (let n = 0; n < 12 / H; n++) {
        const t = n * H; T.now = (t0 + t) * 1000; inp.go = true;
        const clear = hitT >= 0 && (Math.hypot(ob.x - c.x, ob.z - c.z) > ob.r + 3 || t - hitT > 2);
        if (pol === 'bot' || clear) Kart.autoDrive(c, inp, T, { lane });
        else { inp.steer = hitT >= 0 ? POLICY[pol] : (Math.abs(c.d - lane) > 0.5 ? (c.d > lane ? 0.5 : -0.5) : 0); inp.drift = false; inp.brake = false; inp.boost = false; }
        Kart.step(c, inp, T); c.ev = 0;
        if (hitT < 0 && c.hit > 3 && Math.hypot(ob.x - c.x, ob.z - c.z) < ob.r + 4) hitT = t;
        let ds = c.s - s0; if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len;
        if (ds > 14) { passed = t; break; }
      }
      runs++; if (hitT < 0) continue;
      hits++;
      if (passed < 0) { drag++; if (where.length < 4) where.push(`#${oi} ${pol} 줄 ${lane.toFixed(1)} 박자 ${t0.toFixed(2)}초`); continue; }
      const lost = passed - (40 + 14) / 30; sum += lost; if (lost > 6) slow++;
    }
  });
  total += runs; dragAll += drag;
  console.log(`[${id}] ${T.name}: 시도 ${runs}번, 부딪힘 ${hits}번 (평균 ${(sum / Math.max(1, hits - drag)).toFixed(2)}초 잃음), 6초 넘게 걸림 ${slow}번, 끌려다님 ${drag}번` + (where.length ? `\n   끌려다님: ${where.join(' / ')}` : ''));
}
console.log(`\n시도 ${total}번 중 끌려다님 ${dragAll}번`);
