// 어느 그림이 어디로 가는지: 타일 그림 → 배열 A(512) · B(256)의 층, 실내 글자판 → sg 한 장, 실내 조명 지도 → lm · em 한 장, 운동장 그림 → decal 한 장
'use strict';
const { S } = require('./raw.js');
const DECAL = [34, 36, 37, 11, 12, 22, 35], SGS = [47, 63, 78, 83, 104, 111];
const tile = {}, A = [], B = [];
const put = (id) => { if (id < 0 || tile[id] || DECAL.includes(id) || SGS.includes(id) || id === 33) return; const t = S.tex[id]; if (!t.file || !/png$/.test(t.file)) return; const big = Math.max(t.w, t.h) > 256, L = big ? A : B; tile[id] = (big ? 0 : 64) + L.length; L.push(id); };
for (const m of S.mat) if (m.id !== 27 && m.id !== 45) put(m.map); // 바깥
for (const b in S.ints) for (const f of S.ints[b].floors) for (const m of f.meshes) put(m.map);
// 선반 채우기
function shelf(items, W, pad) { let x = pad, y = pad, h = 0; const out = {}; items.sort((a, b) => b.h - a.h); for (const q of items) { if (x + q.w + pad > W) { x = pad; y += h + pad; h = 0; } out[q.id] = [x, y, q.w, q.h]; x += q.w + pad; h = Math.max(h, q.h); } return { W, H: Math.ceil((y + h + pad) / 4) * 4, at: out }; }
const lmL = [], emL = [], seen = new Set(); for (const b in S.ints) for (const f of S.ints[b].floors) if (!seen.has(f.irr)) { seen.add(f.irr); const q = S.tex[f.irr], e = S.tex[f.em]; lmL.push({ id: f.irr, w: q.w, h: q.h }); emL.push({ id: f.em, w: Math.ceil(e.w / 2), h: Math.ceil(e.h / 2) }); }
const lm = shelf(lmL, 1024, 4), em = shelf(emL, 2048, 16);
const dl = shelf(DECAL.map((id) => { const t = S.tex[id], k = id === 34 ? .5 : id === 37 ? 1 : .6; return { id, w: Math.round(t.w * k), h: Math.round(t.h * k) }; }), 2048, 6);
const SGH = { 47: 490, 63: 1860, 78: 1490, 83: 1090, 104: 80, 111: 230 }, SGK = .75; let sy = 0; const sg = { at: {}, W: 2048 * SGK }; for (const id of SGS) { sg.at[id] = [sy, SGH[id]]; sy += SGH[id]; } sg.H = Math.ceil(sy * SGK); sg.rows = sy;
module.exports = { tile, A, B, lm, em, dl, sg, SGK, DECAL, SGS };
if (require.main === module) console.log('A', A.length, 'B', B.length, 'lm', lm.W, lm.H, 'em', em.W, em.H, 'dl', dl.W, dl.H, 'sg', sg.W, sg.H);
