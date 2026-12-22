// 원본 땅(2.5m 칸 높이표) + 길이 지나는 자리만 깎고 돋운 땅 → 평평한 곳은 성기게, 길가는 촘촘하게 (이음새 없는 RTIN)
'use strict';
const { S, arr } = require('./raw.js');
const gm = S.meshes.find((m) => m.m && S.mat[m.m[0]].id === 63), gp = arr(S.geo[gm.g].a.position), GN = Math.round(Math.sqrt(gp.length / 3)); // 북서에서 시작, 행 = 남쪽으로
const X0 = gp[0], Z0 = gp[2], GS = gp[3] - gp[0];
const hRaw = (x, z) => { const u = Math.min(GN - 1.001, Math.max(0, (-x / 2 - X0) / GS)), v = Math.min(GN - 1.001, Math.max(0, (-z / 2 - Z0) / GS)), i = u | 0, j = v | 0, f = u - i, g = v - j, q = (a, b) => gp[(b * GN + a) * 3 + 1]; const a = q(i, j), b = q(i + 1, j), c = q(i, j + 1), d = q(i + 1, j + 1); return 2 * (f + g <= 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g)) + 10; }; // 게임 자리 → 게임 높이
for (const b of S.rects) { b.c = Math.cos(b.a); b.s = Math.sin(b.a); } // 건물 자리: 가운데(동 · 북, m), 반폭, 기운 각
const inRect = (x, z, m = 0) => { const E = -x / 2, N = z / 2; for (const b of S.rects) { const dx = E - b.x, dy = N - b.y; if (Math.abs(dx * b.c + dy * b.s) < b.hx + m && Math.abs(-dx * b.s + dy * b.c) < b.hy + m) return true; } return false; };
const N2 = 2049, SZ = 1920, ST = SZ / (N2 - 1), OX = -960 - (0), wx = (i) => 960 - i * ST, wz = (j) => (-Z0 * 2) - j * ST; // i: 서(+x) → 동, j: 북 → 남
function build(T, cors, { FILL = 7 } = {}) {
  const h = new Float32Array(N2 * N2), h0 = new Float32Array(N2 * N2), near = new Float32Array(N2 * N2).fill(1e9); for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) h[j * N2 + i] = h0[j * N2 + i] = hRaw(wx(i), wz(j));
  const roads = [T, ...T.links.filter((l) => !l.rail)], R = 26, lo = new Float32Array(N2 * N2).fill(1e9), hi = new Float32Array(N2 * N2).fill(-1e9), low = new Float32Array(N2 * N2).fill(1e9); // low: 그 자리를 지나는 길 가운데 가장 낮은 것 (위층 길을 받치려던 흙이 아래층 길을 덮지 않게)
  for (const C of roads) for (let k = 0; k < C.N; k++) { const gap = C.gap && C.gap[k], x = C.xs[k], z = C.zs[k], y = C.ys[k], hw = Math.max(C.hl[k], C.hr[k]) + R, tx = C.tx[k], tz = C.tz[k], nx = C.nx[k], nz = C.nz[k]; const ci = (960 - x) / ST, cj = (wz(0) - z) / ST, r = hw / ST;
    for (let j = Math.max(0, Math.ceil(cj - r)); j <= Math.min(N2 - 1, cj + r); j++) for (let i = Math.max(0, Math.ceil(ci - r)); i <= Math.min(N2 - 1, ci + r); i++) { const dx = wx(i) - x, dz = wz(j) - z, a = dx * tx + dz * tz; if (Math.abs(a) > .9) continue; const d = dx * nx + dz * nz, e = d > 0 ? d - C.hl[k] : -d - C.hr[k], o = j * N2 + i, dd = Math.max(0, e); if (dd > R) continue; if (dd < near[o]) near[o] = dd; if (gap) continue; if (dd < 14 && C.ys[k] < low[o]) low[o] = C.ys[k]; const g = h0[o], s = (C.ys[Math.min(C.N - 1, k + 1)] - C.ys[Math.max(0, k - 1)]) / (2 * C.ds), yy = y + a * s;
        if (g > yy - .5 && g < yy + 24 && inRect(wx(i), wz(j), .9)) { lo[o] = Math.min(lo[o], yy - .45); continue; } // 건물 안으로 들어온 땅은 비탈 없이 길 높이로
        if (g > yy - .5 - (dd > .6 ? .2 : 0) && g < yy + 24) lo[o] = Math.min(lo[o], yy - .45 + Math.max(0, dd - .7) * 1.25);
        else if (g <= yy - .5 && yy - g < FILL + dd) hi[o] = Math.max(hi[o], yy - .75 - Math.max(0, dd - .6) * .8); } }
  let cut = 0, fill = 0; for (let o = 0; o < h.length; o++) { if (hi[o] > h[o] && hi[o] < low[o] - .3) { const i = o % N2, j = o / N2 | 0; if (!inRect(wx(i), wz(j), 3)) { h[o] = hi[o]; fill++; } } if (lo[o] < h[o]) { h[o] = lo[o]; cut++; } }
  return { h, h0, near, cut, fill }; }
// martini (RTIN): 오차를 자리마다 다르게 봄
function mesh(G, tol) { const { h } = G, n = N2, tile = n - 1, nT = tile * tile * 2 - 2, nP = nT - tile * tile, err = new Float32Array(n * n);
  const co = (id) => { let ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0; id += 2; if (id & 1) { bx = by = cx = tile; } else { ax = ay = cy = tile; } while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; } return [ax, ay, bx, by]; };
  for (let i = nT - 1; i >= 0; i--) { const [ax, ay, bx, by] = co(i), mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx, m = my * n + mx, e = Math.abs((h[ay * n + ax] + h[by * n + bx]) / 2 - h[m]) / tol(m); err[m] = Math.max(err[m], e); if (i < nP) err[m] = Math.max(err[m], err[((ay + cy) >> 1) * n + ((ax + cx) >> 1)], err[((by + cy) >> 1) * n + ((bx + cx) >> 1)]); }
  const id = new Int32Array(n * n).fill(-1), V = [], I = [], v = (x, y) => { const o = y * n + x; if (id[o] < 0) { id[o] = V.length; V.push(o); } return id[o]; };
  const rec = (ax, ay, bx, by, cx, cy) => { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * n + mx] > 1) { rec(cx, cy, ax, ay, mx, my); rec(bx, by, cx, cy, mx, my); } else I.push(v(ax, ay), v(bx, by), v(cx, cy)); }; rec(0, 0, tile, tile, tile, 0); rec(tile, tile, 0, 0, 0, tile); return { V, I }; }
const normal = (h, o) => { const i = o % N2, j = o / N2 | 0, a = h[j * N2 + Math.max(0, i - 1)], b = h[j * N2 + Math.min(N2 - 1, i + 1)], c = h[Math.max(0, j - 1) * N2 + i], d = h[Math.min(N2 - 1, j + 1) * N2 + i]; /* x는 i가 커지면 작아짐 */ const nx = (b - a) / (2 * ST), nz = (d - c) / (2 * ST), l = Math.hypot(nx, 1, nz); return [nx / l, 1 / l, nz / l]; };
module.exports = { build, mesh, hRaw, inRect, normal, wx, wz, N2, ST };
