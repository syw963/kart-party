// 코스의 한 부분을 위에서 본 그림(PNG)으로 저장 — 벽 · 지름길 · 지형지물 · 주행 궤적을 눈으로 확인하는 용도
// 쓰는 법: const { plot } = require('./plot.js'); await plot('tunnel', { cx, cz, r, file, paths: [[{x,z},...]], marks: [{x,z,label}] })
'use strict';
const { Track } = require('./sim.js');
function svg(id, o) {
  const T = Track.build(id), W = o.size || 900, r = o.r || 40, cx = o.cx, cz = o.cz, k = W / (2 * r);
  const X = (x) => ((x - cx) * k + W / 2).toFixed(1), Y = (z) => (W / 2 - (z - cz) * k).toFixed(1); // z가 위쪽
  const inView = (x, z) => Math.abs(x - cx) < r * 1.3 && Math.abs(z - cz) < r * 1.3;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" style="background:#1d2430;font-family:sans-serif">`;
  const poly = (pts, st) => { if (pts.length > 1) s += `<polyline points="${pts.map((p) => X(p[0]) + ',' + Y(p[1])).join(' ')}" fill="none" ${st}/>`; };
  const edge = (C, hwOf, st, cst) => {
    for (const sg of [1, -1]) { let run = []; for (let i = 0; i <= C.N; i++) { const j = C.open ? Math.min(i, C.N - 1) : i % C.N, x = C.xs[j] + C.nx[j] * sg * hwOf(j), z = C.zs[j] + C.nz[j] * sg * hwOf(j); if (inView(x, z) && !(C === T && T.skipB && j > T.skipA && j < T.skipB)) run.push([x, z]); else { poly(run, st); run = []; } } poly(run, st); }
    let run = []; for (let i = 0; i <= C.N; i++) { const j = C.open ? Math.min(i, C.N - 1) : i % C.N; if (inView(C.xs[j], C.zs[j])) run.push([C.xs[j], C.zs[j]]); else { poly(run, cst); run = []; } } poly(run, cst);
  };
  edge(T, (i) => T.hw[i], 'stroke="#ff6b6b" stroke-width="1.6"', 'stroke="#55607a" stroke-width="1" stroke-dasharray="4 4"');
  T.links.forEach((L, li) => edge(L, () => L.half, `stroke="${L.rail ? '#b98cff' : L.dead ? '#ffa94d' : '#ffd43b'}" stroke-width="1.3"`, 'stroke="#6b6b3a" stroke-width="1" stroke-dasharray="3 5"'));
  for (const pl of T.plazas) s += `<circle cx="${X(pl.x)}" cy="${Y(pl.z)}" r="${(pl.r * k).toFixed(1)}" fill="none" stroke="#63e6be" stroke-width="1.3"/>`;
  Track.moveObs(T, o.now || 0);
  for (const ob of T.obs) if (inView(ob.x, ob.z)) s += `<circle cx="${X(ob.x)}" cy="${Y(ob.z)}" r="${(ob.r * k).toFixed(1)}" fill="#8d6e63" stroke="#d7ccc8"/>`;
  for (const b of T.bananas) if (inView(b.x, b.z)) s += `<circle cx="${X(b.x)}" cy="${Y(b.z)}" r="${(0.5 * k).toFixed(1)}" fill="#ffe066"/>`;
  for (let i = 0; i < T.N; i += 10) if (inView(T.xs[i], T.zs[i])) s += `<text x="${X(T.xs[i])}" y="${Y(T.zs[i])}" fill="#8fa3c7" font-size="11">${Math.round(i * T.ds)}</text>`;
  const cols = ['#4dabf7', '#69db7c', '#f783ac', '#ffa94d', '#e599f7'];
  (o.paths || []).forEach((p, i) => poly(p.filter((q) => inView(q.x, q.z)).map((q) => [q.x, q.z]), `stroke="${cols[i % cols.length]}" stroke-width="1.5"`));
  for (const c of o.cars || []) { // 차: 앞뒤 원 2개
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    for (const q of [0.55, -0.55]) s += `<circle cx="${X(c.x + sy * q)}" cy="${Y(c.z + cy * q)}" r="${(0.8 * k).toFixed(1)}" fill="${q > 0 ? '#ffffff' : '#adb5bd'}" fill-opacity="0.8" stroke="#000"/>`;
  }
  for (const m of o.marks || []) if (inView(m.x, m.z)) s += `<circle cx="${X(m.x)}" cy="${Y(m.z)}" r="5" fill="none" stroke="${m.color || '#fff'}" stroke-width="2"/><text x="${+X(m.x) + 8}" y="${+Y(m.z) - 6}" fill="${m.color || '#fff'}" font-size="13">${m.label || ''}</text>`;
  s += `<text x="8" y="18" fill="#fff" font-size="14">${T.name} (${id}) 중심 (${cx.toFixed(0)}, ${cz.toFixed(0)}) 반경 ${r}m ${o.title || ''}</text></svg>`;
  return s;
}
async function plot(id, o) {
  const { chromium } = require('playwright');
  const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: o.size || 900, height: o.size || 900 } });
  await pg.setContent('<body style="margin:0">' + svg(id, o) + '</body>');
  await pg.screenshot({ path: o.file });
  await b.close();
}
async function plotMany(list) {
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  for (const [id, o] of list) { const pg = await b.newPage({ viewport: { width: o.size || 900, height: o.size || 900 } }); await pg.setContent('<body style="margin:0">' + svg(id, o) + '</body>'); await pg.screenshot({ path: o.file }); await pg.close(); }
  await b.close();
}
module.exports = { svg, plot, plotMany };
