// 나무: 원본의 나무 자리 · 크기 · 색 그대로. 길에 걸치는 것만 뺌
'use strict';
const { S, arr, Soup, addMesh } = require('./raw.js'), gnd = require('./ground.js');
const KINDS = [202, 203, 204, 205, 206, 207, 208, 209, 210], SMALL = [147, 154, 155]; // 큰 나무 · 떨기나무(가까이서는 진짜 모양, 멀리서는 그림), 작은 풀은 길가 것만 붙박이로
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const all = () => { const L = []; for (const q of S.inst) { const k = KINDS.indexOf(q.g); if (k < 0) continue; const m = arr(q.im), c = arr(q.ic); for (let i = 0; i < q.count; i++) { const a = m.subarray(i * 16, i * 16 + 16), sx = Math.hypot(a[0], a[1], a[2]), sy = Math.hypot(a[4], a[5], a[6]), sz = Math.hypot(a[8], a[9], a[10]); L.push({ k, x: -2 * a[12], y: 2 * a[13] + 10, z: -2 * a[14], sx: sx + sz, sy: 2 * sy, r: Math.atan2(-a[2], a[0]) + Math.PI, c: [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]] }); } } return L; };
const aspect = () => { const L = all(); return KINDS.map((_, k) => { const q = L.filter((t) => t.k === k); return q.reduce((s, t) => s + t.sx / t.sy, 0) / q.length; }); };
// 나무 모양 하나 (단위 크기 · 원본 좌표 그대로, 게임처럼 반 바퀴 돌린 것은 r에 넣음)
const shape = (k) => { const g = S.geo[KINDS[k]], P = arr(g.a.position), N = arr(g.a.normal), C = arr(g.a.color), U = arr(g.a.uv), I = g.i ? arr(g.i) : Uint16Array.from({ length: P.length / 3 }, (_, i) => i); return { P, N, C, U, I, cs: g.a.color.s || 3 }; };
const bound = (k) => { const P = shape(k).P; let r = 0, a = 9, b = -9; for (let i = 0; i < P.length; i += 3) { r = Math.max(r, Math.hypot(P[i], P[i + 2])); a = Math.min(a, P[i + 1]); b = Math.max(b, P[i + 1]); } return [r * 1.02, Math.max(a, -.3), b + .01]; }; // 반지름, 아래, 위
const texOf = (k) => (KINDS[k] === 202 || KINDS[k] === 203 || KINDS[k] === 208 || KINDS[k] === 209 ? 38 : 39);
// 높이 열 칸마다 잎 · 줄기가 닿는 반지름 (아래로 퍼진 침엽수의 낮은 가지까지)
const prof = (k) => { const P = shape(k).P, [, a, b] = bound(k), r = new Array(10).fill(0); for (let i = 0; i < P.length; i += 3) { const f = Math.max(0, Math.min(9, Math.floor((P[i + 1] - a) / (b - a) * 10))); r[f] = Math.max(r[f], Math.hypot(P[i], P[i + 2])); } return r.map((v, f) => [a + (f + .5) / 10 * (b - a), Math.max(v, .6 * (r[f - 1] || 0), .6 * (r[f + 1] || 0))]); };
const B = {}, PR = {};
function place(K, G) { const kept = [], gone = []; // K: 길 토막(평면), G: 새 땅
  for (const t of all()) { const gi = Math.round((960 - t.x) / gnd.ST), gj = Math.round((gnd.wz(0) - t.z) / gnd.ST), o = gj * gnd.N2 + gi; let y = t.y; if (gi >= 0 && gj >= 0 && gi < gnd.N2 && gj < gnd.N2) { const d = G.h[o] - G.h0[o]; if (Math.abs(d) > .15) y += d; }
    const bd = B[t.k] ??= bound(t.k), R = t.sx * bd[0], near = K.fat.near(t.x - R - 1, y - 1, t.z - R - 1, t.x + R + 1, y + t.sy + 1, t.z + R + 1); let hit = false; const inside = (x, yy, z) => near.some((p) => p.pl.every((q) => q[0] * x + q[1] * yy + q[2] * z + q[3] > 0));
    if (near.length) for (const [f, r] of PR[t.k] ??= prof(t.k)) { const yy = y + f * t.sy; if (inside(t.x, yy, t.z)) hit = true; for (let a = 0; a < 16 && !hit; a++) { const c = Math.cos(a * Math.PI / 8) * r * t.sx, s = Math.sin(a * Math.PI / 8) * r * t.sx; hit = inside(t.x + c * .92, yy, t.z + s * .92) || inside(t.x + c * .5, yy, t.z + s * .5); } if (hit) break; }
    if (hit) gone.push(t); else kept.push({ ...t, y }); }
  return { kept, gone }; }
module.exports = { KINDS, SMALL, all, aspect, shape, bound, texOf, place };
if (require.main === module) console.log(aspect().map((v) => v.toFixed(2)).join(), all().length);
