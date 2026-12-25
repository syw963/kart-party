// 길 끝 검사: 눈에 보이는 길 끝과 물리의 길 끝이 같은 자리인지 진짜 게임 화면의 3D 모델에서 1m마다 잼. (벽이 있고 없고는 wall-check.js, 떨어지는 느낌은 edge-check.js)
//  낭떠러지 · 끊긴 길: 바닥 그림이 끝나는 자리 ↔ 차의 무게중심이 나간 것으로 치는 자리 (kart.js의 edgeStep). 10cm 넘게 다르면 틀림
//   끊긴 길의 끝은 세 줄(왼쪽 · 가운데 · 오른쪽)의 가운데 값으로 봄 (원본 캠퍼스의 바닥은 끝이 비스듬함)
//  벽: 벽 그림의 안쪽 면 ↔ 차 옆면이 닿아 멈추는 자리. 고깔 · 기둥처럼 띄엄띄엄 선 것은 사이가 비어 보이므로 값만 알려 줌
// node tools/rim-check.js [코스id...]     VERBOSE=1: 어긋난 자리마다 한 줄. OUT=폴더: 잰 값을 모두 적음
const B = require('./browser.js'), Track = require('../public/track.js');
async function inPage() {
  const g = window.__game.debug(), T = g.T, Track = window.Track, Kart = window.Kart; T.now = 0;
  const CELL = 2, flat = new Map(), key = (a, b) => a * 100003 + b, names = {};
  const segs = new Map(), tri = []; // flat: 바닥 세모(위 · 아래를 보는 것), upright: 선 세모
  const upright = new Map(), put = (M, x0, x1, z0, z1, i) => { for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) { const k = key(a, b); if (!near.has(k)) continue; const l = M.get(k); if (l) l.push(i); else M.set(k, [i]); } };
  // 가장자리 둘레의 칸만 담음 (캠퍼스처럼 큰 모델이 있어서)
  const near = new Set(), mark = (x, z) => { const a = Math.floor(x / CELL), b = Math.floor(z / CELL); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) near.add(key(a + i, b + j)); };
  for (const C of [T, ...T.links]) if (!C.rail) for (let i = 0; i < C.N; i++) { if (C === T && Track.hidden(T, i * T.ds)) continue; for (const d of [C.hl[i], -C.hr[i], 0, C.hl[i] / 2, -C.hr[i] / 2]) mark(C.xs[i] + C.nx[i] * d, C.zs[i] + C.nz[i] * d); }
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !m.visible || !m.geometry.attributes.position || m.geometry.isInstancedBufferGeometry || /^(ground|cliff|pit|sky|kart|shadow|xfence|river|props|signs)/.test(m.name)) return; for (let p = m; p; p = p.parent) if (!p.visible) return;
    if (m.material && m.material.colorWrite === false) return;
    const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, e = m.matrixWorld.elements, v = [0, 0, 0, 0, 0, 0, 0, 0, 0]; let c = 0;
    for (let q = 0; q + 2 < n; q += 3) {
      for (let k = 0; k < 3; k++) { const j = ix ? ix.getX(q + k) : q + k, x = p.getX(j), y = p.getY(j), z = p.getZ(j); v[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      const x0 = Math.min(v[0], v[3], v[6]), x1 = Math.max(v[0], v[3], v[6]), z0 = Math.min(v[2], v[5], v[8]), z1 = Math.max(v[2], v[5], v[8]);
      if (x1 - x0 < 60 && z1 - z0 < 60) { let hit = false; for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL) && !hit; a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) if (near.has(key(a, b))) { hit = true; break; } if (!hit) continue; }
      const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2], wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
      const i = tri.push([...v, m.name]) - 1; put(Math.abs(ny) / l > (m.name === 'road' ? 0.05 : 0.6) ? flat : upright, x0, x1, z0, z1, i); c++;
    }
    names[m.name] = (names[m.name] || 0) + c;
  });
  // (x, z)에서 높이 y 근처의 바닥: 가장 높은 것의 [높이, 모델 이름]
  const floor = (x, z, y, up = 0.3, dn = 0.3) => { let best = null; for (const i of flat.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) { const t = tri[i]; const a = (t[3] - t[0]) * (z - t[2]) - (t[5] - t[2]) * (x - t[0]), b = (t[6] - t[3]) * (z - t[5]) - (t[8] - t[5]) * (x - t[3]), c = (t[0] - t[6]) * (z - t[8]) - (t[2] - t[8]) * (x - t[6]); if (!((a >= -1e-6 && b >= -1e-6 && c >= -1e-6) || (a <= 1e-6 && b <= 1e-6 && c <= 1e-6))) continue; const s = a + b + c; if (Math.abs(s) < 1e-9) continue; const h = (b * t[1] + c * t[4] + a * t[7]) / s; if (h < y + up && h > y - dn && (!best || h > best[0])) best = [h, t[9]]; } return best; };
  // (x, z)에서 (nx, nz) 쪽으로 갈 때 높이 y의 평면에서 처음 만나는 선 면까지의 거리
  const face = (x, z, nx, nz, y, far) => { let best = far, who = ''; const seen = new Set(); for (let u = 0; u <= far + CELL; u += CELL / 2) for (const i of upright.get(key(Math.floor((x + nx * u) / CELL), Math.floor((z + nz * u) / CELL))) || []) { if (seen.has(i)) continue; seen.add(i); const t = tri[i], P = []; for (let k = 0; k < 3; k++) { const a = k * 3, b = ((k + 1) % 3) * 3, ya = t[a + 1] - y, yb = t[b + 1] - y; if ((ya > 0) !== (yb > 0)) { const f = ya / (ya - yb); P.push([t[a] + (t[b] - t[a]) * f, t[a + 2] + (t[b + 2] - t[a + 2]) * f]); } } if (P.length < 2) continue;
    const ex = P[1][0] - P[0][0], ez = P[1][1] - P[0][1], den = nx * ez - nz * ex; if (Math.abs(den) < 1e-9) continue; const ax = P[0][0] - x, az = P[0][1] - z, r = (ax * ez - az * ex) / den, w = (ax * nz - az * nx) / den; if (r >= 0 && w >= -1e-6 && w <= 1 + 1e-6 && r < best) { best = r; who = t[9]; } } return [best, who]; };
  const inp = Kart.newInput(), out = { cliff: [], gap: [], wall: [], names };
  const hangAt = (x, z, yaw, y, hint) => { const q = Kart.create(x, z, yaw); q.y = q.ly = y; return Kart.edgeStep(q, T, x, z, Math.sin(yaw), Math.cos(yaw), hint, y, 0, 1 / 120); };
  const pushed = (x, z, yaw, y, hint) => { const c = Kart.create(x, z, yaw); c.y = c.ly = y; c.snap = 0; c.hi = hint; inp.go = false; T.now = 0; Kart.step(c, inp, T); return [c.x - x, c.z - z]; };
  let k = -2; const o = {};
  for (const C of [T, ...T.links]) {
    k++; if (C.rail) continue;
    for (let i = 0; i < C.N; i++) {
      const s = i * C.ds; if (C === T && (Track.hidden(T, s) || (T.rail && T.rail[i]) || (T.belt && T.belt[i]) || (T.wp && T.wp[i]))) continue; if (C.gap && C.gap[i]) continue;
      const yaw = Math.atan2(C.tx[i], C.tz[i]), y = C.ys[i]; let hint = i; if (C !== T) { Track.locate(T, C.xs[i], C.zs[i], null, 0, o); hint = o.i; }
      for (const sg of [1, -1]) {
        const H = sg > 0 ? C.hl : C.hr, h = H[i], j = C.open ? Math.min(C.N - 1, i + 1) : (i + 1) % C.N, mid = (A, f) => A[i] + (A[j] - A[i]) * f, at = (e, f = 0) => { const D = sg * (mid(H, f) + e); return [mid(C.xs, f) + mid(C.nx, f) * D, mid(C.zs, f) + mid(C.nz, f) * D]; }, tag = [k, Math.round(s), sg > 0 ? 'L' : 'R'];
        if (C.cl && (C.cl[i] & (sg > 0 ? 1 : 2))) { if (j === i || Math.abs(C.ys[j] - C.ys[i]) > 1.3 * C.ds) continue; const F = 0.4, // (계단처럼 꺼지는 칸은 뺌)
            y = mid(C.ys, F); // (점과 점 사이에서 잼: 점 바로 위는 세모와 세모가 만나는 틈)
          let vis = null, phy = null, who = ''; for (let e = -1.61; e <= 2.5; e += 0.02) { const [x, z] = at(e, F); if (vis === null) { const f = floor(x, z, y) || floor(...at(e + 0.03, F), y); if (!f) vis = e; else who = f[1]; } if (phy === null && hangAt(x, z, yaw, y, hint) >= 2) phy = e; if (vis !== null && phy !== null) break; }
          if (phy !== null && (vis === null || vis > phy)) { const [x, z] = at(phy + 0.4, F); if (Track.roomAt(T, x, z, y) > -0.3) continue; } // (바로 옆에 다른 길이 붙어 있어서 바닥이 이어져 보이는 어귀)
          out.cliff.push([...tag, vis === null ? 99 : +vis.toFixed(2), phy === null ? 99 : +phy.toFixed(2), who, +y.toFixed(1)]);
        } else if (i % 2 === 0) {
          const [x, z] = at(-0.4), p = pushed(x, z, yaw, y, hint), m = (p[0] * C.nx[i] + p[1] * C.nz[i]) * -sg; if (m < 0.2 || m > 0.6 || Math.abs(p[0] * C.tx[i] + p[1] * C.tz[i]) > 0.1) continue; // 그 벽이 민 것만
          const lim = -0.4 - m + 0.8, [x1, z1] = at(-1.2); let best = 9, who = ''; for (const hh of [0.05, 0.1, 0.2, 0.35, 0.6, 0.9]) { const f = face(x1, z1, C.nx[i] * sg, C.nz[i] * sg, y + hh, 4); if (f[0] < best) { best = f[0]; who = f[1]; } }
          out.wall.push([...tag, +(best - 1.2).toFixed(2), +lim.toFixed(2), best >= 4 ? '없음' : who, +y.toFixed(1)]);
        }
      }
    }
    for (const G of C.gaps || []) for (const [s0, dir] of [[G.s0, 1], [G.s1, -1]]) { const i0 = Math.round(s0 / C.ds), i = C.open ? Math.max(0, Math.min(C.N - 1, i0)) : ((i0 % C.N) + C.N) % C.N; for (const d of [-(C.hr[i] - 1.5), 0, C.hl[i] - 1.5]) {
      const at = (e) => { const u = (s0 + dir * e) / C.ds, a = Math.floor(u), f = u - a, w = (n) => (C.open ? Math.max(0, Math.min(C.N - 1, n)) : ((n % C.N) + C.N) % C.N), j = w(a), j2 = w(a + 1), L = (A) => A[j] + (A[j2] - A[j]) * f; return [L(C.xs) + L(C.nx) * d, L(C.zs) + L(C.nz) * d, L(C.ys), Math.atan2(C.tx[j], C.tz[j]), j]; };
      let y = at(-1)[2], vis = null, phy = null, who = ''; for (let e = -1.61; e <= 2.5; e += 0.02) { const [x, z, , yaw, j] = at(e); let hint = j; if (C !== T) { Track.locate(T, x, z, null, 0, o); hint = o.i; } y = Track.groundAt(T, x, z, hint, o, y); if (vis === null) { const f = floor(x, z, y, 0.4, 0.4) || floor(...at(e + 0.03).slice(0, 2), y, 0.4, 0.4); if (!f) vis = e; else who = f[1]; } if (phy === null && hangAt(x, z, yaw, y, hint) >= 2) phy = e; }
      out.gap.push([k, Math.round(s0), dir > 0 ? '앞' : '뒤', vis === null ? 99 : +vis.toFixed(2), phy === null ? 99 : +phy.toFixed(2), who, +d.toFixed(1)]);
    } }
  }
  return out;
}
(async () => {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((x) => x.id); let bad = 0;
  for (const id of ids) {
    const page = await B.open({});
    await page.evaluate((id) => { const S = window.__practice.S; S.track = id; S.bots = 0; S.laps = 1; window.__practice.watch(true); window.__practice.start(); window.__game.debug().renderer.render = () => {}; }, id); await B.settle(page); await page.evaluate(() => { for (let k = 0; k < 5; k++) window.__adv(16.7); });
    const r = await page.evaluate(inPage); await page.context().close();
    const odd = (l) => l.filter((e) => Math.abs(e[3] - e[4]) > 0.1), mid = (l) => l.map((e) => e[3] - e[4]).sort((a, b) => a - b)[l.length >> 1], say = (n, l, w) => { if (!l.length) return ''; return n + ' ' + l.length + '곳 (보이는 끝 - 물리 끝: 가운데 값 ' + (mid(l) * 100).toFixed(0) + 'cm' + (w ? '' : ', 10cm 넘게 다른 곳 ' + odd(l).length) + ')'; };
    const ends = {}; for (const e of r.gap) if (e[3] > -1.6 && e[3] < 90) (ends[e.slice(0, 3)] = ends[e.slice(0, 3)] || []).push(e);
    const gap = Object.values(ends).map((l) => l.sort((a, b) => a[3] - b[3])[l.length >> 1]), under = r.gap.length / 3 - gap.length, solid = r.wall.filter((e) => e[5] !== '없음'), n = odd(r.cliff).length + odd(gap).length; bad += n;
    console.log((n ? '✗ ' : '✓ ') + id.padEnd(11) + [say('낭떠러지', r.cliff), say('끊긴 길 끝', gap) + (under ? ' + 원본 바닥이라 못 잼 ' + under : ''), say('벽', solid, 1)].filter(Boolean).join(' · '));
    if (process.env.VERBOSE) for (const e of [...odd(r.cliff), ...odd(gap)]) console.log('   ✗ ' + (e[0] < 0 ? '본 코스' : '갈림길 ' + e[0]) + ' s ' + e[1] + ' ' + e[2] + ': 보이는 끝 ' + e[3] + 'm, 물리 끝 ' + e[4] + 'm');
    if (process.env.OUT) require('fs').writeFileSync(process.env.OUT + '/rim-' + id + '.json', JSON.stringify(r));
  }
  console.log(bad ? '어긋난 곳 ' + bad : '모두 맞음'); await B.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
