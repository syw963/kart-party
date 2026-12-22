// 삼각형에서 볼록한 토막들을 빼기. 다각형 꼭짓점 = [x, y, z, u, v] (u, v: 원래 삼각형의 무게 좌표)
'use strict';
const EPS = 1e-4;
function split(poly, pl) { const n = poly.length, d = new Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) { const p = poly[i]; d[i] = pl[0] * p[0] + pl[1] * p[1] + pl[2] * p[2] + pl[3]; if (d[i] > EPS) a++; else if (d[i] < -EPS) b++; } if (!b) return [poly, null]; if (!a) return [null, poly];
  const I = [], O = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n, p = poly[i], q = poly[j], e = d[i], f = d[j]; if (e >= -EPS) I.push(p); if (e <= EPS) O.push(p); if ((e > EPS && f < -EPS) || (e < -EPS && f > EPS)) { const t = e / (e - f), m = p.map((v, k) => v + (q[k] - v) * t); I.push(m); O.push(m); } } return [I.length > 2 ? I : null, O.length > 2 ? O : null]; }
// 남는 다각형들 (아무것도 안 잘렸으면 null)
function subtract(tri, prisms) { let keep = [tri], cut = false; for (const pr of prisms) { const next = []; for (const poly of keep) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } const b = pr.box; if (b[0] >= x1 || b[3] <= x0 || b[1] >= y1 || b[4] <= y0 || b[2] >= z1 || b[5] <= z0) { next.push(poly); continue; }
      let ins = poly; const outs = []; for (const pl of pr.pl) { const [I, O] = split(ins, pl); if (O) outs.push(O); ins = I; if (!ins) break; } if (ins) { cut = true; next.push(...outs); } else next.push(poly); } keep = next; if (!keep.length) return []; } return cut ? keep : null; }
const area = (p) => { let a = 0; for (let i = 1; i + 1 < p.length; i++) { const u = [p[i][0] - p[0][0], p[i][1] - p[0][1], p[i][2] - p[0][2]], v = [p[i + 1][0] - p[0][0], p[i + 1][1] - p[0][1], p[i + 1][2] - p[0][2]]; a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };
module.exports = { subtract, split, area };
