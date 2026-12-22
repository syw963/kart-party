// 원본의 빛을 셰이더가 쓰는 숫자로 (방향은 모두 게임 좌표)
'use strict';
const { S, DIR } = require('./raw.js'), fs = require('fs'), e = JSON.parse(fs.readFileSync(DIR + '/env.json')), PI = Math.PI, sun = S.lights.find((l) => l.t === 'DirectionalLight'), he = S.lights.find((l) => l.t === 'HemisphereLight'), I = S.envI;
// 난반사 하늘빛을 아홉 항으로 (가중 최소제곱)
const bas = (x, y, z) => [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], A = Array.from({ length: 9 }, () => new Float64Array(12)); let mx = 0;
for (let j = 0; j < e.H; j++) for (let i = 0; i < e.W; i++) { const a = (i + .5) / e.W * 2 * PI, el = ((j + .5) / e.H - .5) * PI, w = Math.cos(el), b = bas(-Math.sin(a) * w, Math.sin(el), -Math.cos(a) * w), o = (j * e.W + i) * 3; for (let r = 0; r < 9; r++) { for (let c = 0; c < 9; c++) A[r][c] += w * b[r] * b[c]; for (let c = 0; c < 3; c++) A[r][9 + c] += w * b[r] * e.irr[o + c]; } }
for (let c = 0; c < 9; c++) { let p = c; for (let r = c; r < 9; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < 9; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 12; k++) A[r][k] -= f * A[c][k]; } }
const sh = A.map((r, i) => [9, 10, 11].map((c) => +(r[c] / r[i] * I).toFixed(5)));
const W = e.W, H = e.H, d = Buffer.alloc(W * H * 4 * 4); ['r06', 'r16', 'r32', 'r62'].forEach((n, k) => { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = (j * W + (i + W / 2) % W) * 3, o = ((k * H + j) * W + i) * 4; /* 게임 방향 = 원본을 반 바퀴 */ for (let c = 0; c < 3; c++) { mx = Math.max(mx, e[n][s + c]); d[o + c] = Math.round(Math.sqrt(Math.min(4, e[n][s + c]) / 4) * 255); } d[o + 3] = 255; } });
module.exports = { dir: [-sun.d[0], sun.d[1], -sun.d[2]], sun: sun.c.map((v) => v * sun.i / PI), sky: he.c.map((v) => v * he.i / PI), gnd: he.g.map((v) => v * he.i / PI), sh, envI: I, env: { w: W, h: H * 4, d: d.toString('base64') }, fog: S.fog.c, fogD: S.fog.d / 2, exp: S.exp, dayC: S.iu.dayC };
if (require.main === module) { console.log(mx, sh); }
