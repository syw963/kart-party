// 바닥 꺾임 검사: 달릴 수 있는 곳(본 코스 · 갈림길 · 광장)을 0.75m 간격으로 찍어, 바닥 기울기가 갑자기 바뀌는 곳(V자 골 · 턱)을 찾음.
// 차가 그런 곳을 지나면 툭 떨어졌다 튀어 오르고 카메라가 꺾임. (점프대는 일부러 꺾인 곳이라 뺌)
// node tools/kink-check.js [코스id...]
'use strict';
const Track = require('../public/track.js');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id);
const G = 0.75, THR = 0.12; let total = 0;
for (const id of ids) {
  const T = Track.build(id), o = {}, l = {}, o2 = {};
  const jumpIn = (C, s) => (C.jumps || []).some((j) => s > j[0] - 6 && s < j[1] + 10);
  // 한 점: 달릴 수 있으면 바닥 높이, 아니면 null. hint = 가까운 본 코스 점 번호, yRef = 어느 층인지
  const at = (x, z, hint, yRef) => {
    Track.locate(T, x, z, hint, 14, o, yRef);
    const onMain = Math.abs(o.d) < Track.halfAt(T, o) - 0.4 && !(T.rail && T.rail[o.i]) && !Track.hidden(T, o.s) && !(T.warp && o.s > T.warp.s0 - 3 && o.s < T.warp.s1 + 3) && Track.sameLevel(T, o.s, yRef);
    const k = Track.linkAt(T, x, z, l), onLink = k >= 0 && !T.links[k].rail && Math.abs(l.d) < Track.halfAt(T.links[k], l) - 0.4 && Track.sameLevel(T.links[k], l.s, yRef);
    if (!onMain && !onLink && Track.plazaAt(T, x, z) < 0) return null;
    if ((onMain && jumpIn(T, o.s)) || (onLink && jumpIn(T.links[k], l.s))) return null;
    return Track.groundAt(T, x, z, o.i, o2, yRef);
  };
  const found = new Map();
  const probe = (x, z, hint, yRef, ux, uz, s, d, tag) => { // (ux, uz): 길 방향. 그 방향과 옆 방향으로 각각 봄
    const c = at(x, z, hint, yRef); if (c == null) return;
    for (const [ax, az] of [[ux * G, uz * G], [-uz * G, ux * G]]) {
      const a = at(x - ax, z - az, hint, c), b = at(x + ax, z + az, hint, c); if (a == null || b == null) continue;
      if (Math.abs(a - c) > 1.5 || Math.abs(b - c) > 1.5) continue;
      const k2 = Math.abs(a - 2 * c + b);
      if (k2 > THR) { const key = tag + Math.round(s / 15), f = found.get(key); if (!f) found.set(key, { k2, s, d, tag, n: 1 }); else { f.n++; if (k2 > f.k2) { f.k2 = k2; f.s = s; f.d = d; } } }
    }
  };
  for (let i = 0; i < T.N; i++) for (let d = -T.hw[i]; d <= T.hw[i]; d += G) probe(T.xs[i] + T.nx[i] * d, T.zs[i] + T.nz[i] * d, i, T.ys[i], T.tx[i], T.tz[i], i * T.ds, d, '본 코스 ');
  T.links.forEach((L, k) => { if (L.rail) return; for (let j = 0; j < L.N; j++) { Track.locate(T, L.xs[j], L.zs[j], null, 0, o, L.ys[j]); const h = o.i; for (let d = -L.half; d <= L.half; d += G) probe(L.xs[j] + L.nx[j] * d, L.zs[j] + L.nz[j] * d, h, L.ys[j], L.tx[j], L.tz[j], j * L.ds, d, '갈림길' + k + ' '); } });
  T.plazas.forEach((pl, k) => { Track.locate(T, pl.x, pl.z, null, 0, o, pl.y); const h = o.i; for (let x = -pl.r; x <= pl.r; x += G) for (let z = -pl.r; z <= pl.r; z += G) if (Math.hypot(x, z) < pl.r - 0.4) { Track.locate(T, pl.x + x, pl.z + z, null, 0, o, pl.y); probe(pl.x + x, pl.z + z, o.i, pl.y, 1, 0, k, 0, '광장' + k + ' '); } });
  const list = [...found.values()].sort((p, q) => q.k2 - p.k2); total += list.length;
  console.log(id + ': 꺾인 곳 ' + list.length + '군데' + (list.length ? ' — ' + list.slice(0, 10).map((f) => f.tag + 's=' + f.s.toFixed(0) + ' d=' + f.d.toFixed(1) + ' 꺾임 ' + (f.k2 / G).toFixed(2) + ' (' + f.n + '점)').join(', ') : ''));
}
console.log('합계 ' + total + '군데');
