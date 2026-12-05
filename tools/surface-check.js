// 길 표면 검사: 모든 코스의 본 코스 · 갈림길 위를 촘촘히 찍어서 높이가 뚝 끊기는 곳(턱), 너무 가파른 곳, 폭이 확 바뀌는 곳을 찾음
// node tools/surface-check.js [코스id...]
'use strict';
const Track = require('../public/track.js');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id);
const out = {};
let total = 0;
for (const id of ids) {
  const T = Track.build(id), issues = [];
  const near = (s, list) => list.some(([a, b]) => s > a - 3 && s < b + 4);
  // 1) 본 코스: 진행 방향 · 옆 방향으로 이웃한 두 점의 높이 차
  const STEP = 0.5;
  const o = {};
  const g = (x, z, hint, yRef) => Track.groundAt(T, x, z, hint, o, yRef);
  for (let s = 0; s < T.len; s += STEP) {
    if (T.warp && s > T.warp.s0 - 2 && s < T.warp.s1 + 2) continue;
    const i = ((Math.round(s / T.ds) % T.N) + T.N) % T.N, hw = T.hw[i] - 0.9;
    const yc = Track.yAt(T, s);
    for (let d = -hw; d <= hw + 1e-9; d += 1) {
      const p = Track.posAt(T, s, d), q = Track.posAt(T, s + STEP, d), r = Track.posAt(T, s, d + 1 > hw ? d - 1 : d + 1);
      const y0 = g(p.x, p.z, i, yc), y1 = g(q.x, q.z, i, yc), y2 = g(r.x, r.z, i, yc);
      const dl = Math.hypot(q.x - p.x, q.z - p.z) || STEP;
      const along = Math.abs(y1 - y0) / dl, side = Math.abs(y2 - y0);
      if (near(s, T.jumps)) continue;
      if (along > 0.45 || side > 0.45) issues.push({ where: 'main', s: +s.toFixed(1), d: +d.toFixed(1), along: +along.toFixed(2), side: +side.toFixed(2), y: +y0.toFixed(2) });
    }
  }
  // 2) 갈림길 · 지름길 위
  T.links.forEach((L, k) => {
    if (L.rail) return;
    for (let s = 0; s < L.len - STEP; s += STEP) {
      const i = Math.round(s / L.ds), j = Math.round((s + STEP) / L.ds);
      if (near(s, L.jumps)) continue;
      for (let d = -L.half + 0.9; d <= L.half - 0.9 + 1e-9; d += 1) {
        const x0 = L.xs[i] + L.nx[i] * d, z0 = L.zs[i] + L.nz[i] * d, x1 = L.xs[j] + L.nx[j] * d, z1 = L.zs[j] + L.nz[j] * d;
        const yl = Track.yAt(L, s);
        const y0 = g(x0, z0, null, yl), y1 = g(x1, z1, null, yl);
        const dl = Math.hypot(x1 - x0, z1 - z0) || STEP, along = Math.abs(y1 - y0) / dl;
        if (along > 0.45) issues.push({ where: 'link' + k, s: +s.toFixed(1), d: +d.toFixed(1), along: +along.toFixed(2), y0: +y0.toFixed(2), y1: +y1.toFixed(2), yl: +yl.toFixed(2) });
      }
    }
    // 갈림길 양 끝과 본 코스 높이 차
    for (const [e, sm] of [[0, L.sA], [L.N - 1, L.sB]]) {
      const dy = L.ys[e] - Track.yAt(T, sm);
      if (Math.abs(dy) > 0.3 && Math.abs(dy) <= Track.LAYER) issues.push({ where: 'link' + k + (e ? ' 끝' : ' 입구'), s: +sm.toFixed(1), dy: +dy.toFixed(2) });
    }
  });
  // 3) 폭이 확 바뀌는 곳
  for (let i = 0; i < T.N; i++) { const j = (i + 1) % T.N, dw = Math.abs(T.hw[j] - T.hw[i]) / T.ds; if (dw > 0.62) issues.push({ where: 'width', s: +(i * T.ds).toFixed(1), dw: +dw.toFixed(2), hw: +T.hw[i].toFixed(2) }); } // (폭은 1m에 0.6m까지만 바뀌게 지어짐. 그보다 크면 벽이 확 꺾인 것)
  // 묶기: 가까운 것끼리 하나로
  const groups = [];
  for (const it of issues) {
    const gp = groups.find((q) => q.where === it.where && Math.abs(q.s1 - it.s) < 4);
    if (gp) { gp.s1 = Math.max(gp.s1, it.s); gp.n++; gp.worst = Math.max(gp.worst, it.along || it.side || Math.abs(it.dy || 0) || it.dw || 0); if ((it.along || 0) + (it.side || 0) > (gp.ex.along || 0) + (gp.ex.side || 0)) gp.ex = it; }
    else groups.push({ where: it.where, s0: it.s, s1: it.s, n: 1, worst: it.along || it.side || Math.abs(it.dy || 0) || it.dw || 0, ex: it });
  }
  out[id] = groups; total += groups.length;
  console.log(`\n[${id}] ${T.name}: ${groups.length}곳`);
  for (const q of groups.slice(0, 25)) console.log('  ', q.where, `s=${q.s0}~${q.s1}`, `점 ${q.n}개`, '최대', q.worst, JSON.stringify(q.ex));
}
console.log('\n합계', total);
if (process.env.JSON) require('fs').writeFileSync(process.env.JSON, JSON.stringify(out, null, 1));
