// 지형지물 끼임 검사: 길 위의 지형지물마다 여러 줄(옆으로 조금씩 어긋나게)에서 정면으로 들이받고,
// 그 뒤 지형지물을 지나갈 때까지 걸리는 시간을 잼. 오래 걸리면 '끼는 자리'.
// node tools/obstacle-test.js [코스id...]   VERBOSE=1
'use strict';
const { Track, Kart } = require('./sim.js');
const P = Kart.P, H = P.H;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id);
// 부딪힌 뒤의 조작: none 아무것도 안 누름, away 지형지물 반대쪽으로 꺾음, toward 지형지물 쪽으로 꺾음, left · right 한쪽으로만 꺾음, bot 자동 운전 (steer +1 = 화면 오른쪽 = d가 줄어드는 쪽)
const POLICY = { none: () => 0, away: (c, ob) => (c.d > ob.d ? -1 : 1), toward: (c, ob) => (c.d > ob.d ? 1 : -1), left: () => -1, right: () => 1, bot: null };
const onFloor = (T, c, s) => { if (!T.selfX) return; const i = ((Math.round(s / T.ds) % T.N) + T.N) % T.N; c.hi = i; c.s = i * T.ds; c.y = c.ly = T.ys[i]; c.snap = 0; }; // (위아래로 겹친 코스: 그 층에서 시작)
let worstAll = 0, bad = 0, runs = 0;
for (const id of ids) {
  const T = Track.build(id); if (!T.obs.some((o) => Number.isFinite(o.s) && !o.mv)) continue;
  const rows = [];
  T.obs.forEach((ob, oi) => {
    if (!Number.isFinite(ob.s) || ob.mv) return;
    const i0 = ((Math.round(ob.s / T.ds) % T.N) + T.N) % T.N, lim = T.hw[i0] - P.R - 0.05;
    for (const pol of Object.keys(POLICY)) for (let off = -2.6; off <= 2.6 + 1e-9; off += 0.2) {
      const lane = Math.max(-lim, Math.min(lim, ob.d + off));
      const p = Track.posAt(T, ob.s - 40, lane), c = Kart.create(p.x, p.z, p.yaw), inp = Kart.newInput();
      c.vx = Math.sin(p.yaw) * 30; c.vz = Math.cos(p.yaw) * 30; T.banGone.fill(1); onFloor(T, c, ob.s - 40);
      let t = 0, hitT = -1, passed = -1;
      for (let n = 0; n < 10 / H; n++) {
        t = n * H; T.now = 0; inp.go = true;
        // 부딪힌 뒤: 지형지물 옆으로 빠져나올 때까지(길어도 2초) 그 방식대로 꺾고, 그다음은 평범하게 운전(자동 운전에 맡김)
        const clear = hitT >= 0 && (Math.abs(c.d - ob.d) > ob.r + 1.6 || t - hitT > 2);
        if (pol === 'bot' || clear) Kart.autoDrive(c, inp, T, { lane: c.d > ob.d ? ob.d + ob.r + 2.5 : ob.d - ob.r - 2.5 });
        else { inp.steer = hitT >= 0 ? POLICY[pol](c, ob) : 0; inp.drift = false; inp.brake = false; inp.boost = false; }
        Kart.step(c, inp, T); c.ev = 0;
        if (hitT < 0 && c.hit > 3) hitT = t;
        let ds = c.s - ob.s; if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len;
        if (ds > 8) { passed = t; break; }
      }
      runs++;
      const free = (40 + 8) / 30; // 안 부딪혔을 때 걸리는 시간
      const lost = passed < 0 ? 99 : passed - free;
      rows.push({ oi, kind: ob.kind, s: Math.round(ob.s), d: +ob.d.toFixed(1), pol, off: +off.toFixed(1), hit: hitT >= 0, lost: +lost.toFixed(2) });
    }
  });
  // 지형지물마다: 조작 방식별 가장 오래 걸린 경우
  console.log(`\n=== [${id}] ${T.name} ===`);
  const byOb = new Map(); for (const r of rows) { const k = r.oi; if (!byOb.has(k)) byOb.set(k, []); byOb.get(k).push(r); }
  for (const [oi, rs] of byOb) {
    const w = {}; for (const pol of Object.keys(POLICY)) { const q = rs.filter((r) => r.pol === pol).sort((a, b) => b.lost - a.lost)[0]; w[pol] = q; }
    const worst = Math.max(...Object.values(w).map((q) => q.lost)); worstAll = Math.max(worstAll, worst);
    const stuckN = rs.filter((r) => r.lost > 6).length; bad += stuckN;
    console.log(`  #${oi} ${rs[0].kind.padEnd(8)} s=${rs[0].s} d=${rs[0].d}: ` + Object.keys(POLICY).map((pol) => `${pol} ${w[pol].lost >= 99 ? '못 지나감' : '+' + w[pol].lost + 's'}(${w[pol].off})`).join('  ') + `  | 6초 넘게 막힘 ${stuckN}/${rs.length}`);
    if (process.env.VERBOSE) console.log('     ', rs.filter((r) => r.lost > 6).map((r) => `${r.pol}@${r.off}`).join(' '));
  }
}
console.log(`\n시도 ${runs}번 중 6초 넘게 막힘 ${bad}번`);
