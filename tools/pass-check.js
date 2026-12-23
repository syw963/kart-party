// 길 위에 걸쳐 있는데 부딪히지는 않는 그림(지나가지는 벽 · 표지판)을 찾음. wall-check는 길 벽만 보므로, 장식(…deco.js)과 표지판은 이것으로 봄
//
//   node tools/pass-check.js [코스id...]
//     본 코스와 갈림길을 1.5m마다, 0.9m 간격의 줄마다, 차 높이 셋(0.7 · 1.9 · 2.6m)에서 앞으로 1.6m씩 선을 그어 그려진 세모에 닿는지 봄.
//     하늘 · 내 차 · 움직이는 지형지물(mover) · 바나나는 뺌. 섬(islands)과 벽(walls)은 실제로 부딪히는 것이라 뺌. 거의 누운 면(비탈 · 바닥)도 뺌.
'use strict';
const B = require('./browser.js'), Track = require('../public/track.js');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id);

// 화면 안에서 도는 부분: 닿은 자리들을 [길 번호(-1 본 코스), s, d, 높이, 메시 이름]으로 돌려줌
function scan() {
  const SKIP = ['sky', 'mover', 'bananas', 'islands', 'walls'], CELL = 6, HEIGHTS = [0.7, 1.9, 2.6];
  const g = window.__game.debug(), T = g.T, V = g.camera.position.constructor, a = new V(), b = new V(), c = new V(), tris = [], names = [], grid = new Map();
  g.scene.updateMatrixWorld(true);
  const put = (name) => {
    const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y), ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z), nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), l = Math.hypot(nx, ny, nz);
    if (l < 1e-6 || Math.abs(ny) / l > 0.75) return;
    const x0 = Math.floor(Math.min(a.x, b.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL), z0 = Math.floor(Math.min(a.z, b.z, c.z) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
    if ((x1 - x0) * (z1 - z0) > 4000) return;
    const k = tris.push([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]) - 1; names.push(name);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const q = x + ',' + z; if (!grid.has(q)) grid.set(q, []); grid.get(q).push(k); }
  };
  g.scene.traverse((m) => {
    if (!m.isMesh || SKIP.includes(m.name)) return;
    for (let p = m; p; p = p.parent) if (p === g.myKart.group || p.name === 'samples') return; // (samples: 미리 그려 보려고 숨겨 둔 견본)
    const pos = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : pos.count, M = m.matrixWorld.clone(), copies = m.isInstancedMesh ? m.count : 1;
    if (n * copies > 4e6) return;
    for (let q = 0; q < copies; q++) {
      if (m.isInstancedMesh) { m.getMatrixAt(q, M); M.premultiply(m.matrixWorld); }
      for (let i = 0; i + 2 < n; i += 3) { [a, b, c].forEach((v, k) => v.fromBufferAttribute(pos, ix ? ix.getX(i + k) : i + k).applyMatrix4(M)); put(m.name || '이름 없음(표지판 등)'); }
    }
  });
  const hits = (t, o, d, len) => { // 선분과 세모가 만나는지
    const e1 = [t[3] - t[0], t[4] - t[1], t[5] - t[2]], e2 = [t[6] - t[0], t[7] - t[1], t[8] - t[2]], h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], A = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(A) < 1e-9) return false;
    const s = [o[0] - t[0], o[1] - t[1], o[2] - t[2]], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / A; if (u < 0 || u > 1) return false;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / A; if (v < 0 || u + v > 1) return false;
    const w = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / A; return w >= 0 && w <= len;
  };
  const out = [];
  [T, ...T.links].forEach((C, ci) => {
    if (C.rail) return;
    const end = C === T ? (T.p2p ? T.fin : T.len) : C.len - 3;
    for (let s = 2; s < end - 2; s += 1.5) {
      const i = Math.round(s / C.ds) % C.N, j = Math.round((s + 1.6) / C.ds) % C.N;
      if ((C.gap && (C.gap[i] || C.gap[j])) || Math.abs(C.ys[i] - C.ys[j]) > 1) continue;
      for (let d = -C.hr[i] + 1.1; d <= C.hl[i] - 1.1; d += 0.9) for (const h of HEIGHTS) {
        const p = [C.xs[i] + C.nx[i] * d, C.ys[i] + h, C.zs[i] + C.nz[i] * d], q = [C.xs[j] + C.nx[j] * d, C.ys[j] + h, C.zs[j] + C.nz[j] * d], len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), dir = q.map((v, k) => (v - p[k]) / len);
        const near = grid.get(Math.floor((p[0] + q[0]) / 2 / CELL) + ',' + Math.floor((p[2] + q[2]) / 2 / CELL)) || [], k = near.find((t) => hits(tris[t], p, dir, len));
        if (k !== undefined) out.push([ci - 1, +s.toFixed(1), +d.toFixed(1), h, names[k]]);
      }
    }
  });
  return out;
}

(async () => {
  let total = 0;
  for (const id of ids) {
    const page = await B.open({ w: 320, h: 180, dsf: 1 });
    await page.evaluate((k) => { const S = window.__practice.S; S.track = k; S.bots = 0; S.laps = 1; window.__practice.watch(true); window.__practice.start(); }, id); await B.settle(page); await page.evaluate(() => { for (let i = 0; i < 6; i++) window.__adv(16.7); });
    const out = await page.evaluate(scan), spots = [];
    for (const [c, s, d, h, name] of out) { // 가까운 자리끼리 묶기
      let e = spots.find((q) => q.c === c && q.name === name && s - q.s1 < 6); if (!e) spots.push(e = { c, name, s0: s, s1: s, d0: d, d1: d, h: new Set(), n: 0 });
      e.s1 = s; e.d0 = Math.min(e.d0, d); e.d1 = Math.max(e.d1, d); e.h.add(h); e.n++;
    }
    total += spots.length; console.log(`${id}: ${spots.length}곳`);
    for (const e of spots) console.log(`   ${e.c < 0 ? '본 코스' : '갈림길 ' + e.c} s ${e.s0}~${e.s1}  옆 ${e.d0}~${e.d1}  높이 ${[...e.h].sort().join(' · ')}  ${e.name} (${e.n})`);
    await page.close();
  }
  console.log('합계 ' + total + '곳'); await B.close(); process.exit(0);
})();
