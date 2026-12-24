// 민사고 설계 파일들이 같이 쓰는 도구: 건물 안 자리(실제 m) → 지도 자리, 뚫은 자리 마감 상자 (kmla2.js · kmla3.js)
'use strict';
const R = (v) => +v.toFixed(2), P = (q, r) => [R(q[0]), R(q[1]), r];
const loc = ([E, N, fE, fN]) => { const th = Math.atan2(fE, -fN), c = Math.cos(th), s = Math.sin(th); return (x, z, r) => { const q = [R(E + x * c + z * s), R(N + x * s - z * c)]; if (r !== undefined) q.push(r); return q; }; };
const ch = loc([113, 22, -.967, .256]), da = loc([112.5, 108.5, -.971, -.24]), dk = loc([252.5, -90.5, .035, 1]); // 충무관 · 다산관 · 덕고관
// 마감 상자: f = ch · da · dk, 자리는 건물 안 실제 m [처음, 끝], 높이는 게임 y [아래, 위]. bx = trim 한 줄, hole = cut 한 줄, lid = 등 달린 천장(아랫면 y)
const quad4 = (f, [x0, x1], [z0, z1]) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].flatMap(([x, z]) => { const [E, N] = f(x, z); return [-2 * E, 2 * N]; });
const bx = (f, x, z, [y0, y1], k = 'wall') => [k, y0, y1, ...quad4(f, x, z)], hole = (f, x, z, [y0, y1]) => [y0, y1, ...quad4(f, x, z)];
const lid = (f, x, z, y, k = 'ceil', nx = Math.max(1, Math.round((x[1] - x[0]) / 4)), nz = Math.max(1, Math.round((z[1] - z[0]) / 4))) => [bx(f, x, z, [y, y + .3], k), ...Array.from({ length: nx * nz }, (_, i) => { const cx = x[0] + (i % nx + .5) * (x[1] - x[0]) / nx, cz = z[0] + (Math.floor(i / nx) + .5) * (z[1] - z[0]) / nz; return bx(f, [cx - .6, cx + .6], [cz - .15, cz + .15], [y - .06, y + .02], 'lamp'); })];
const room = (f, pts) => pts.map((q) => f(...q)); // areas의 pts
module.exports = { R, P, loc, ch, da, dk, quad4, bx, hole, lid, room };
