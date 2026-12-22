// 위치 찾기(Track.locate) 빠르게 한 것이 하나하나 다 본 것과 완전히 같은지: 코스마다 무작위 점 수만 개를 두 방법으로 찾아 견줌 (소수점 끝까지)
//  node tools/locate-check.js [점 수]
'use strict';
const Track = require('../public/track.js'), LAYER = Track.LAYER;
// 견줄 기준: 묶지 않고 모든 칸을 차례로 보는 방법
function slow(T, x, z, hint, win, out, yRef) {
  const N = T.N, xs = T.xs, zs = T.zs, open = !!T.open, M = open ? N - 1 : N; let from = 0, count = M, ys = null, skipA = 0, skipB = 0;
  if (!open && hint != null && hint >= 0) { const w = win || 10; from = hint - w; count = 2 * w + 1; } else if (T.skipB) { skipA = T.skipA; skipB = T.skipB; }
  if (!(hint != null && hint >= 0) && !open && T.selfX && yRef != null) ys = T.ys;
  let best = Infinity, bi = 0, bt = 0, braw = 0;
  for (let k = 0; k < count; k++) {
    const i = open ? k : ((from + k) % N + N) % N, j = i + 1 === N ? 0 : i + 1; if (skipB && i > skipA && i < skipB) continue;
    if (ys && Math.abs(ys[i] - yRef) > LAYER) { if (k === count - 1 && best === Infinity) { ys = null; k = -1; } continue; }
    const ax = xs[i], az = zs[i], bx = xs[j] - ax, bz = zs[j] - az, l2 = bx * bx + bz * bz, raw = l2 > 0 ? ((x - ax) * bx + (z - az) * bz) / l2 : 0, t = raw < 0 ? 0 : raw > 1 ? 1 : raw, dx = x - (ax + bx * t), dz = z - (az + bz * t), d2 = dx * dx + dz * dz;
    if (d2 < best) { best = d2; bi = i; bt = t; braw = raw; }
  }
  const j = bi + 1 === N ? 0 : bi + 1; let ax = T.nx[bi] + (T.nx[j] - T.nx[bi]) * bt, az = T.nz[bi] + (T.nz[j] - T.nz[bi]) * bt; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
  out.i = bi; out.s = (bi + bt) * T.ds; out.d = (x - (xs[bi] + (xs[j] - xs[bi]) * bt)) * ax + (z - (zs[bi] + (zs[j] - zs[bi]) * bt)) * az; if (T.selfX && yRef != null && best > 9 && best > out.d * out.d * 1.44) out.d = Math.sqrt(best) * (out.d < 0 ? -1 : 1); out.nx = ax; out.nz = az; out.end = open && ((bi === 0 && braw < 0) || (bi === M - 1 && braw > 1));
  return out;
}
const n = +(process.argv[2] || 20000); let seed = 7, bad = 0, total = 0; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const same = (a, b) => a.i === b.i && Object.is(a.s, b.s) && Object.is(a.d, b.d) && Object.is(a.nx, b.nx) && Object.is(a.nz, b.nz) && a.end === b.end;
for (const { id } of Track.list()) {
  const T = Track.build(id), all = [T, ...T.links]; for (const G of T.routes || []) all.push(...G.list); let tf = 0, ts = 0, cnt = 0, b0 = bad;
  for (const C of all) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.xs[i]); x1 = Math.max(x1, T.xs[i]); z0 = Math.min(z0, T.zs[i]); z1 = Math.max(z1, T.zs[i]); }
    const P = [], m = Math.max(500, Math.round(n / all.length));
    for (let k = 0; k < m; k++) { // 길 가까이(대부분) · 코스 둘레 아무 데나 · 점 위(거리가 똑같은 칸이 둘)
      const R = rnd() < 0.5 ? T : C, i = (rnd() * R.N) | 0, q = rnd(), w = q < 0.6 ? 14 : 45;
      if (q > 0.85) P.push([x0 - 80 + rnd() * (x1 - x0 + 160), z0 - 80 + rnd() * (z1 - z0 + 160), R.ys ? R.ys[i] : 0, i]); else if (q > 0.8) P.push([R.xs[i], R.zs[i], R.ys ? R.ys[i] : 0, i]); else P.push([R.xs[i] + (rnd() - 0.5) * 2 * w, R.zs[i] + (rnd() - 0.5) * 2 * w, (R.ys ? R.ys[i] : 0) + (rnd() - 0.5) * 3, i]);
    }
    for (const [h, w, y] of [[null, 0, false], [null, 0, true], ...(C.open ? [] : [[1, 12, true], [1, 40, false], [1, 0, false]])]) {
      const A = P.map(() => ({})), Q = P.map(() => ({}));
      let t = process.hrtime.bigint(); P.forEach((p, k) => Track.locate(C, p[0], p[1], h ? p[3] % C.N : null, w, A[k], y ? p[2] : undefined)); if (!h) tf += Number(process.hrtime.bigint() - t);
      t = process.hrtime.bigint(); P.forEach((p, k) => slow(C, p[0], p[1], h ? p[3] % C.N : null, w, Q[k], y ? p[2] : undefined)); if (!h) { ts += Number(process.hrtime.bigint() - t); cnt += P.length; }
      P.forEach((p, k) => { total++; if (!same(A[k], Q[k]) && bad++ < 5) console.log('다름', id, all.indexOf(C), p, A[k], Q[k]); });
    }
  }
  console.log(id.padEnd(8), bad === b0 ? '같음' : '다름 ' + (bad - b0), '전체 찾기 한 번', (ts / cnt / 1000).toFixed(2) + 'µs →', (tf / cnt / 1000).toFixed(2) + 'µs');
}
console.log(bad ? '실패: ' + bad + '/' + total : '모두 같음: ' + total + '번'); process.exit(bad ? 1 : 0);
