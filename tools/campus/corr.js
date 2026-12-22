// 길이 지나가는 자리(본 길 + 갈림길)를 볼록한 토막들로. 토막 안은 비워야 하는 곳
'use strict';
const CLEAR = 4.35, SIDE = 0.75, UNDER = 1.1; // 길 위로 비울 높이(카메라 2.3 + 여유. 원본 덕고관의 천장이 4.8이라 그보다 낮게: 천장이 그대로 남음), 옆 여유(벽 두께 0.6 포함), 길 밑으로 비울 깊이(바닥판이 길과 겹치지 않게)
function corridors(T) {
  const out = [], roads = [T, ...T.links.filter((l) => !l.rail)];
  roads.forEach((C, ci) => { const N = C.N, n = C.open ? N - 1 : N, y = Float32Array.from(C.ys), top = new Float32Array(N), bot = new Float32Array(N), at = (i) => C.open ? Math.max(0, Math.min(N - 1, i)) : ((i % N) + N) % N;
    for (let i = 0; i < N; i++) { const g = Math.abs(C.ys[at(i + 8)] - C.ys[at(i - 8)]) / (16 * C.ds), dn = Math.max(0, C.ys[at(i)] - C.ys[at(i + 14)]); top[i] = y[i] + CLEAR + Math.min(2, g * 4); bot[i] = y[i] - UNDER; }
    // 날아가는 구간. 내려앉을 자리(far)가 정해진 발사대는 kart.js의 launchStep과 같은 포물선(느릴수록 높이 떠서, 그 자리가 보장하는 빠르기 v보다 조금 느린 차까지)만큼만. 나머지는 가장 빠른 차까지 넉넉히
    for (const [s0, s1, h = 0, v = 0, , far = 0] of C.jumps || []) { const i1 = Math.round(s1 / C.ds), y1 = C.ys[at(i1)], G = 28 * (T.grav || 1), slow = v * .92, D = far && v ? far : Math.max(far, 20) + 14, up = (h || 1) + 3.2, drop = y1 - C.ys[at(i1 + Math.round(far / C.ds))];
      for (let k = far && v ? 0 : -6; k * C.ds < D; k++) { const i = at(i1 + k), x = Math.max(0, k * C.ds), t = x / D, arc = far && v ? y1 - drop * t + G * x * (far - x) / (2 * slow * slow) : y1 + up * 4 * t * (1 - t) * .9 + 1.2; top[i] = Math.max(top[i], Math.max(arc, C.ys[i]) + CLEAR); } }
    // 더 비울 구간 (theme.campus.room: [[처음 s, 끝 s, 위로, 옆으로]], 본 길): 케이블카 칸처럼 길보다 큰 것이 지나가는 자리
    const side = new Float32Array(N); if (!ci) for (const [s0, s1, up, out] of (T.theme && T.theme.campus && T.theme.campus.room) || []) for (let i = Math.round(s0 / C.ds); i <= s1 / C.ds; i++) { top[at(i)] = Math.max(top[at(i)], y[at(i)] + up); side[at(i)] = out; }
    let i = 0; while (i < n) { let j = i + 1; const dev = (a, b) => { for (let k = a + 1; k < b; k++) { const f = (k - a) / (b - a), q = at(k), A = at(a), B = at(b); if (Math.hypot(C.xs[A] + (C.xs[B] - C.xs[A]) * f - C.xs[q], C.zs[A] + (C.zs[B] - C.zs[A]) * f - C.zs[q]) > .06) return true; for (const v of [y, top, bot, C.hl, C.hr, side]) if (Math.abs(v[A] + (v[B] - v[A]) * f - v[q]) > .09) return true; } return false; };
      while (j < n && j - i < 24 && !dev(i, j + 1)) j++; const A = at(i), B = at(j), gap = !!(C.gap && (C.gap[A] || C.gap[at(j - 1)]));
      const L = (k, m) => [C.xs[k] + C.nx[k] * (C.hl[k] + side[k] + m), C.zs[k] + C.nz[k] * (C.hl[k] + side[k] + m)], R = (k, m) => [C.xs[k] - C.nx[k] * (C.hr[k] + side[k] + m), C.zs[k] - C.nz[k] * (C.hr[k] + side[k] + m)];
      out.push({ c: ci, i0: i, i1: j, s: i * C.ds, gap, y0: y[A], y1: y[B], t0: top[A], t1: top[B], b0: bot[A], b1: bot[B], quad: (m) => [L(A, m), L(B, m), R(B, m), R(A, m)], cx: (C.xs[A] + C.xs[B]) / 2, cz: (C.zs[A] + C.zs[B]) / 2 }); i = j; } });
  return out; }
// 토막을 여섯 평면으로 (안쪽이 +). m: 옆 여유, lo/hi: 바닥 · 천장 (함수면 그것으로)
function planes(p, m, lo, hi) { const q = p.quad(m), pl = [], cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cz = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4]; let nx = b[1] - a[1], nz = a[0] - b[0]; const l = Math.hypot(nx, nz); x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); z0 = Math.min(z0, a[1]); z1 = Math.max(z1, a[1]); if (l < 1e-6) continue; nx /= l; nz /= l; let d = -(nx * a[0] + nz * a[1]); if (nx * cx + nz * cz + d < 0) { nx = -nx; nz = -nz; d = -d; } pl.push([nx, 0, nz, d]); }
  const ma = [(q[0][0] + q[3][0]) / 2, (q[0][1] + q[3][1]) / 2], mb = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2], dx = mb[0] - ma[0], dz = mb[1] - ma[1], l2 = dx * dx + dz * dz, slab = (h0, h1, sg) => { const g = (h1 - h0) / l2; return [-sg * g * dx, sg, -sg * g * dz, -sg * (h0 - g * (dx * ma[0] + dz * ma[1]))]; }; // y - (h0 + g·((p-ma)·d))
  const B0 = lo ? lo(p.y0, p.b0) : p.b0, B1 = lo ? lo(p.y1, p.b1) : p.b1, T0 = hi ? hi(p.y0, p.t0) : p.t0, T1 = hi ? hi(p.y1, p.t1) : p.t1; pl.push(slab(B0, B1, 1), slab(T0, T1, -1));
  return { pl, box: [x0, Math.min(B0, B1), z0, x1, Math.max(T0, T1), z1], p }; }
class Hash { constructor(list, c = 16) { this.c = c; this.m = new Map(); this.list = list; list.forEach((q, k) => { for (let i = Math.floor(q.box[0] / c); i <= Math.floor(q.box[3] / c); i++) for (let j = Math.floor(q.box[2] / c); j <= Math.floor(q.box[5] / c); j++) { const key = i * 4096 + j; let a = this.m.get(key); if (!a) this.m.set(key, a = []); a.push(k); } }); this.st = new Int32Array(list.length).fill(-1); this.t = 0; }
  near(x0, y0, z0, x1, y1, z1) { const o = [], c = this.c, t = ++this.t; for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) { const a = this.m.get(i * 4096 + j); if (a) for (const k of a) { if (this.st[k] === t) continue; this.st[k] = t; const b = this.list[k].box; if (b[0] < x1 && b[3] > x0 && b[1] < y1 && b[4] > y0 && b[2] < z1 && b[5] > z0) o.push(this.list[k]); } } return o; } }
module.exports = { corridors, planes, Hash, CLEAR, SIDE, UNDER };
