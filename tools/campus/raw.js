// 원본에서 뽑은 숫자(full/)를 삼각형 묶음으로. 자리는 게임 좌표: x = -2E, y = (해발 - 545)·2, z = 2N
'use strict';
const fs = require('fs'), path = require('path');
const DIR = [process.env.RAW, path.join(__dirname, 'raw'), '/mnt/project-files/kart-kmla/campus-raw'].find((d) => d && fs.existsSync(d + '/scene.json')); if (!DIR) { console.error('원본에서 뽑은 자료가 없음: 프로젝트 파일의 kart-kmla/campus-raw 를 tools/campus/raw 로 복사하거나 RAW=폴더 로 알려 줄 것'); process.exit(1); }
const S = JSON.parse(fs.readFileSync(DIR + '/scene.json', 'utf8')), bins = {}, TY = { Float32Array, Uint16Array, Uint32Array, Uint8Array, Int16Array };
const arr = (o) => { const b = bins[o.f] ??= (() => { const q = fs.readFileSync(`${DIR}/bin/${o.f}.bin`); return q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength); })(); return new TY[o.t](b, o.o, o.n); };
const mul = (a, b) => { const r = new Array(16); for (let c = 0; c < 4; c++) for (let w = 0; w < 4; w++) r[c * 4 + w] = a[w] * b[c * 4] + a[4 + w] * b[c * 4 + 1] + a[8 + w] * b[c * 4 + 2] + a[12 + w] * b[c * 4 + 3]; return r; };
// 원본 three 좌표 → 게임
const G = (x, y, z) => [-2 * x, 2 * y + 10, -2 * z];
// 삼각형 묶음 하나: P 자리 9개씩, N 법선 9, C 색 9(선형), U 무늬 자리 6. extra: 꼭짓점마다 더 들고 다닐 숫자들
class Soup { constructor(ex = 0) { this.P = []; this.N = []; this.C = []; this.U = []; this.X = []; this.ex = ex; this.T = []; } get n() { return this.P.length / 9; } }
function addMesh(s, geoId, m, opt = {}) { // m: 4x4 (원본 세계 좌표로)
  const g = S.geo[geoId], P = arr(g.a.position), N = g.a.normal ? arr(g.a.normal) : g.a.inrm ? arr(g.a.inrm) : null, Cs = g.a.color ? g.a.color.s : 3, C = g.a.color ? arr(g.a.color) : null, U = g.a.uv ? arr(g.a.uv) : null, I = g.i ? arr(g.i) : null, n = I ? I.length : P.length / 3, tint = opt.tint || [1, 1, 1], ix = opt.extra;
  const flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
  // 법선은 역전치 (크기가 축마다 다른 나무용)
  const a = m, det = a[0] * (a[5] * a[10] - a[6] * a[9]) - a[4] * (a[1] * a[10] - a[2] * a[9]) + a[8] * (a[1] * a[6] - a[2] * a[5]), nm = [a[5] * a[10] - a[6] * a[9], a[6] * a[8] - a[4] * a[10], a[4] * a[9] - a[5] * a[8], a[2] * a[9] - a[1] * a[10], a[0] * a[10] - a[2] * a[8], a[1] * a[8] - a[0] * a[9], a[1] * a[6] - a[2] * a[5], a[2] * a[4] - a[0] * a[6], a[0] * a[5] - a[1] * a[4]].map((v) => v / det);
  for (let t = 0; t + 2 < n; t += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { const i = I ? I[t + k] : t + k, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const q = G(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); s.P.push(q[0], q[1], q[2]);
    if (N) { const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2]; let u = nm[0] * nx + nm[3] * ny + nm[6] * nz, v = nm[1] * nx + nm[4] * ny + nm[7] * nz, w = nm[2] * nx + nm[5] * ny + nm[8] * nz; const l = Math.hypot(u, v, w) || 1; s.N.push(-u / l, v / l, -w / l); } else s.N.push(0, 1, 0);
    if (C) s.C.push(C[i * Cs] * tint[0], C[i * Cs + 1] * tint[1], C[i * Cs + 2] * tint[2]); else s.C.push(...tint);
    if (U) s.U.push(U[i * 2], U[i * 2 + 1]); else s.U.push(0, 0);
    if (ix) s.X.push(...ix(x, y, z, i, N ? [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]] : [0, 1, 0], C && Cs === 4 ? C[i * 4 + 3] : 1)); }
  return s; }
module.exports = { S, DIR, arr, mul, G, Soup, addMesh };
