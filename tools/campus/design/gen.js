// d.js(모서리 [동, 북, 반지름], 높이 구간) → 게임 코스 정의. 높이: 'g' = 원본 땅을 따라감, 숫자 = 그 높이
'use strict';
const path = require('path'), fs = require('fs'), REPO = path.join(__dirname, '../../../'), { hRaw } = require('../ground.js'), Track = require(REPO + 'public/track.js');
function geo(corners, closed) { // 모서리마다 호 가운데 s (track.js 의 path 와 같은 계산)
  const n = corners.length, V = corners.map(([E, N, r]) => [-2 * E, 2 * N, r || 0]), t = [], th = [], sm = [];
  for (let i = 0; i < n; i++) { if (!closed && (i === 0 || i === n - 1)) { t.push(0); th.push(0); continue; } const P = V[i], A = V[(i - 1 + n) % n], B = V[(i + 1) % n]; let ix = P[0] - A[0], iz = P[1] - A[1], ox = B[0] - P[0], oz = B[1] - P[1]; const a = Math.atan2(ix * oz - iz * ox, ix * ox + iz * oz); th.push(a); t.push(Math.abs(a) < 1e-6 || !P[2] ? 0 : P[2] * Math.tan(Math.abs(a) / 2)); }
  let s = 0; const s0 = [0], s1 = [0], bad = []; sm.push(0);
  for (let e = 0; e < (closed ? n : n - 1); e++) { const j = (e + 1) % n, L = Math.hypot(V[j][0] - V[e][0], V[j][1] - V[e][1]), l = L - t[e] - t[j]; if (l < -1e-6) bad.push(`모서리 ${e}→${j}: 거리 ${L.toFixed(1)} < 필요한 ${(t[e] + t[j]).toFixed(1)}`); s += l; if (j === 0) break; const a = t[j] ? V[j][2] * Math.abs(th[j]) : 0; s0[j] = s; s1[j] = s + a; sm[j] = s + a / 2; s += a; }
  return { len: s, s0, s1, sm, th, V, bad };
}
// 's' 자리에 글자를 쓸 수 있음: 'c3' = 모서리 3 호의 가운데, 'c3a' = 호 시작, 'c3b' = 호 끝, 뒤에 +20 / -15
const res = (v, g) => { if (typeof v !== 'string') return v; const m = /^c(\d+)([ab]?)([+-][\d.]+)?$/.exec(v); if (!m) throw new Error('s 표기 오류: ' + v); const k = +m[1]; return +((m[2] === 'a' ? g.s0 : m[2] === 'b' ? g.s1 : g.sm)[k] + (m[3] ? +m[3] : 0)).toFixed(1); };

const R2 = (v) => Math.round(v * 100) / 100 + 0;
function heights(d, g, closed, name) { // d.y: [[s0, s1, 'g'|높이|[y0,y1], 더하기]], 빈 곳은 곧게 이음. 땅 구간은 길 폭의 가운데 세 줄 평균을 넓게 폄
  const L = g.len, st = 4, Y = [], P = { corners: d.corners || d.pts }; const T0 = d._T; const at = (s) => Track.posAt(T0, Math.max(0, Math.min(L - .01, s)), 0), raw = (s) => { let a = 0; for (const o of [-4, 0, 4]) { const p = at(s); a += hRaw(p.x + p.nx * o, p.z + p.nz * o); } return a / 3; };
  const pts = []; for (const q of d.y) { const s0 = res(q[0], g), s1 = res(q[1], g), v = q[2], up = q[3] || 0, W = q[4] || 14; if (v === 'g') { for (let s = s0; s <= s1 + .01; s += st) { let a = 0, n = 0; for (let k = -W; k <= W; k += 3.5) { const u = s + k; if (u < 0 || u > L) continue; const w = 1 - Math.abs(k) / (W + 3); a += raw(u) * w; n += w; } pts.push([s, a / n + up]); } } else if (Array.isArray(v)) { v.forEach((h, i) => pts.push([s0 + (s1 - s0) * i / (v.length - 1), h])); } else pts.push([s0, v], [s1, v]); }
  for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[i - 1][0] - .01) throw new Error(name + ' 높이 차례 ' + pts[i - 1] + ' → ' + pts[i]);
  const out = []; for (const p of pts) { const q = p.map(R2); if (out.length && Math.abs(out[out.length - 1][0] - q[0]) < .02 && Math.abs(out[out.length - 1][1] - q[1]) < .02) continue; out.push(q); } // 곧은 데는 줄임
  for (let i = out.length - 2; i > 0; i--) { const [a, b, c] = [out[i - 1], out[i], out[i + 1]]; if (c[0] - a[0] < 1 || Math.abs(a[0] - b[0]) < .5 || Math.abs(c[0] - b[0]) < .5) continue; if (c[0] - a[0] < 40 && Math.abs(a[1] + (c[1] - a[1]) * (b[0] - a[0]) / (c[0] - a[0]) - b[1]) < .04) out.splice(i, 1); }
  return out; }
const TWO = ['jumps', 'narrow', 'wide', 'gaps', 'belts', 'zones'], ONE = ['pads', 'widths'];
function part(o, g) { const r = {}; for (const k of ONE) if (o[k]) r[k] = o[k].map((q) => [res(q[0], g), ...q.slice(1)]); for (const k of TWO) if (o[k]) r[k] = o[k].map((q) => [res(q[0], g), res(q[1], g), ...q.slice(2)]); return r; }
const G = ([E, N, ...r]) => [R2(-2 * E), R2(2 * N), ...r];
let n0 = 0; // (Track.build는 이름마다 한 번만 지음)
function toDef(d) { const g = geo(d.corners, true); if (g.bad.length) throw new Error('본 길 ' + g.bad.join(' / '));
  const base = { name: d.name, width: d.width, laps: 1, sectors: d.sectors || 8, ledge: true, smooth: 3 }; base.corners = d.corners.map((q) => G([q[0], q[1], q[2] || 0]));
  const tmp = { ...base, theme: {} }; const it = '_t' + (n0++); Track.DEFS[it] = tmp; d._T = Track.build(it); delete Track.DEFS[it]; const def = { ...base, ...part(d, g) }; def.hills = heights(d, g, true, '본 길'); for (const k of ['finishAt', 'hide']) if (d[k]) def[k] = d[k]; // 편도 코스
  if (d.areas) def.areas = d.areas.map((a) => ({ ...a, pts: a.pts.map((p) => (a.game ? p : G(p))) })), def.areas.forEach((a) => delete a.game);
  const bare = (d.bare || []).map((q) => [-1, res(q[0], g), res(q[1], g), ...q.slice(2)]);
  if (d.links) def.links = d.links.map((l, k) => { const gl = geo(l.pts, false); if (gl.bad.length) throw new Error('갈림길 ' + k + gl.bad.join(' / ')); const pts = l.pts.map((q) => G([q[0], q[1], q[2] || 0])), w = l.width; const id = '_l' + k + '_' + (n0++); Track.DEFS[id] = { ...base, width: 22, theme: {}, corners: [...pts, [pts[pts.length - 1][0] + 300, pts[pts.length - 1][1] + 300, 5], [pts[0][0] + 300, pts[0][1] + 300, 5]] }; l._T = Track.build(id); delete Track.DEFS[id]; const h = l.y ? heights(l, gl, false, '갈림길' + k) : l.hills; for (const q of l.bare || []) bare.push([k, res(q[0], gl), res(q[1], gl), ...q.slice(2)]); const { y, _T, bare: _b, name, ...rest } = l; return { smooth: 3, ...rest, ...part(l, gl), hills: h, pts, road: true, label: name }; });
  def.theme = { ...d.theme, campus: { ...d.theme.campus, bare } }; return { def, g }; }
module.exports = { toDef, Track, hRaw, REPO, R2 };
if (require.main === module) { const f = path.resolve(process.argv[2] || path.join(__dirname, 'kmla.js')), d = require(f), { def, g } = toDef(d); Track.DEFS._x = def; const T = Track.build('_x'); console.log('길이', T.len.toFixed(0), g.sm.map((s, i) => 'c' + i + ':' + s.toFixed(0)).join(' '));
  if (process.argv[3]) { const [a, b, st = 10] = process.argv[3].split(',').map(Number); for (let s = a; s <= b; s += st) { const p = Track.posAt(T, s, 0), i = Math.round(s / T.ds) % T.N, q = (o) => hRaw(p.x + p.nx * o, p.z + p.nz * o).toFixed(1), y0 = Track.yAt(T, s); console.log(String(s).padStart(5), `(${(-p.x / 2).toFixed(1)},${(p.z / 2).toFixed(1)})`.padEnd(18), 'y', y0.toFixed(1).padStart(6), '땅', q(T.hl[i]).padStart(6), q(0).padStart(6), q(-T.hr[i]).padStart(6), ' 폭', T.hl[i].toFixed(1), T.hr[i].toFixed(1), (Track.bareAt(T, T, s) || {}).kind || ''); } }
  { const x1 = 513, z1 = 310, W = 621, H = 396, b = new Float32Array(W * H); if (!fs.existsSync('/tmp/campus-h.f32')) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) b[j * W + i] = hRaw(x1 - (i + .5) * 2, z1 - (j + .5) * 2); fs.writeFileSync('/tmp/campus-h.f32', Buffer.from(b.buffer)); } } // map.py의 등고선
  fs.writeFileSync('/tmp/new.json', JSON.stringify({ m: { len: T.len, N: T.N, ds: T.ds, p: Array.from({ length: T.N }, (_, i) => [T.xs[i], T.zs[i], T.ys[i], T.hl[i], T.hr[i], T.nx[i], T.nz[i], T.gap && T.gap[i] ? 1 : 0, (Track.bareAt(T, T, i * T.ds) || {}).kind || '']) }, l: T.links.map((C) => ({ len: C.len, N: C.N, ds: C.ds, p: Array.from({ length: C.N }, (_, i) => [C.xs[i], C.zs[i], C.ys[i], C.hl[i], C.hr[i], C.nx[i], C.nz[i], C.gap && C.gap[i] ? 1 : 0, (Track.bareAt(T, C, i * C.ds) || {}).kind || '']) })), a: T.areas.filter((A) => !A.C).map((A) => A.pts) })); }
