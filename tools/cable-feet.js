// 케이블카 탑 다리가 닿는 땅 높이: node tools/cable-feet.js kmla2 → 테마의 town.cable.feet에 넣을 숫자 (길이나 탑 자리를 고치면 다시)
// 원본 캠퍼스 자료(tools/campus/읽기.md의 1번)가 있어야 함
'use strict';
const path = require('path'), id = process.argv[2] || 'kmla2', TR = require(path.join(__dirname, '../public/track.js')), T = TR.build(id), G = require('./campus/ground.js'), Q = T.theme.town.cable, { h } = G.build(T, require('./campus/corr.js').corridors(T));
const land = (x, z) => { const u = (960 - x) / G.ST, v = (G.wz(0) - z) / G.ST, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (a, b) => h[b * G.N2 + a]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; };
const out = Q.towers.map((s) => { const i = Math.round(s / T.ds), XR = T.hl[i] + 4.7, y = T.ys[i], r = [];
  for (const sg of [1, -1]) for (const e of [1, -1]) { let b = -10; for (let k = 0; k < 8; k++) { const a = sg * (XR + (15.2 - b) * 0.05), f = e * (0.7 + (15.2 - b) * 0.055); b = land(T.xs[i] + T.nx[i] * a + T.tx[i] * f, T.zs[i] + T.nz[i] * a + T.tz[i] * f) - y; } r.push(+(b + y).toFixed(1)); }
  return r; });
console.log('feet: ' + JSON.stringify(out).replace(/,/g, ', ')); console.log('길 높이', Q.towers.map((s) => T.ys[Math.round(s / T.ds)].toFixed(1)).join(' '));
