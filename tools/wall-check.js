// 벽 검사: '그려진 벽'과 '실제로 막히는 벽'이 같은 자리인지 진짜 게임 화면의 3D 모델에서 직접 확인.
//  - 안 보이는 벽: 차는 막히는데 그 자리에 벽이 안 그려져 있음
//  - 가짜 벽: 벽이 그려져 있는데 차가 그냥 지나감 (판의 어느 쪽에 차를 대도 안 밀림)
// node tools/wall-check.js [코스id...]
const B = require('./browser.js'), Track = require('../public/track.js');
async function inPage() {
  const g = window.__game.debug(), T = g.T, Track = window.Track, Kart = window.Kart;
  // 이름이 같은 모델(여러 덩어리로 나뉘어 있음)의 세모를 죽 늘어놓은 점 목록으로 (순서표가 있으면 풀어서)
  const soup = (name) => { const out = []; g.scene.traverse((m) => { if (m.name !== name) return; const p = m.geometry.attributes.position.array, ix = m.geometry.index; if (ix) for (const i of ix.array) out.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); else for (const v of p) out.push(v); }); return out; };
  const pos = soup('walls'), faces = []; // 세로로 선 판: [x0, z0, x1, z1, 바닥 높이]
  if (!pos.length) return { err: '벽 모델을 못 찾음' };
  for (let q = 0; q + 17 < pos.length; q += 18) {
    const v = []; for (let k = 0; k < 6; k++) v.push([pos[q + k * 3], pos[q + k * 3 + 1], pos[q + k * 3 + 2]]);
    // 길 쪽을 보는 벽 면만: 두 기둥(같은 자리의 아래 · 위 점)의 높이가 모두 1.1m. 윗면 · 바깥 옹벽 · 다리 옆판은 뺌
    const cols = []; for (const p of v) { const c = cols.find((q) => Math.hypot(q.x - p[0], q.z - p[2]) < 1e-3); if (c) { c.lo = Math.min(c.lo, p[1]); c.hi = Math.max(c.hi, p[1]); } else cols.push({ x: p[0], z: p[2], lo: p[1], hi: p[1] }); }
    if (cols.length !== 2 || Math.abs(cols[0].hi - cols[0].lo - 1.1) > 0.02 || Math.abs(cols[1].hi - cols[1].lo - 1.1) > 0.02) continue;
    const a = [cols[0].x, cols[0].lo, cols[0].z], b = [cols[1].x, cols[1].lo, cols[1].z], hi = Math.max(cols[0].hi, cols[1].hi);
    if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.05) continue;
    faces.push([a[0], a[2], b[0], b[2], Math.max(a[1], b[1]), hi]);
  }
  // 섬의 옆면: 따로 만든 모델('islands')의 세로 판 (높이는 섬마다 다름)
  { const p = soup('islands');
    for (let q = 0; q + 17 < p.length; q += 9) { const v = [0, 1, 2].map((k) => [p[q + k * 3], p[q + k * 3 + 1], p[q + k * 3 + 2]]), lo = Math.min(v[0][1], v[1][1], v[2][1]), hi = Math.max(v[0][1], v[1][1], v[2][1]); if (hi - lo < 0.9) continue; const a = v[0], b = v.find((r) => Math.hypot(r[0] - a[0], r[2] - a[2]) > 0.05); if (b) faces.push([a[0], a[2], b[0], b[2], lo + 0.1, hi]); } }
  // 네거리(평면 교차)의 빛 울타리: 가로지르는 길 위에는 벽 대신 그 구간을 달리는 차에게만 보이는 띠를 세움 → '안 보이는 벽' 검사에서는 그려진 벽으로 침 (가짜 벽 검사에서는 뺌: 가로지르는 차는 지나가야 함)
  const walls = faces.length; let fences = 0;
  g.scene.traverse((m) => { if (m.name !== 'xfence') return; const w = m.geometry.parameters.width / 2, cx = Math.cos(m.rotation.y) * w, cz = -Math.sin(m.rotation.y) * w, y = m.position.y - 0.75;
    faces.push([m.position.x - cx, m.position.z - cz, m.position.x + cx, m.position.z + cz, y, y + 1.1]); fences++; });
  // 트랙을 걷어낸 구간(theme.campus.bare)의 가장자리: 연석 · 가드레일 같은 물건은 그려진 벽으로 치고, '-'(원본 건물의 진짜 벽)는 그 자리에 정말 벽이 있는지 원본 모델에 광선을 쏴서 봄
  let guides = []; g.scene.traverse((m) => { if (m.userData && m.userData.guides) guides = m.userData.guides; }); const real = guides.filter((q) => q[5]); for (const q of guides) faces.push([q[0], q[1], q[2], q[3], q[4], q[4] + 1.1]);
  const bareOpen = []; if (real.length) { const THREE = await import('/vendor/three.module.min.js').catch(() => import('./vendor/three.module.min.js')), solid = []; g.scene.traverse((m) => { if (m.isMesh && /^campus-(int|ext|cut|glass|trim)/.test(m.name) && !m.geometry.isInstancedBufferGeometry) { m.updateWorldMatrix(true, false); solid.push(m); } });
    const ray = new THREE.Raycaster(), O = new THREE.Vector3(), D = new THREE.Vector3(); ray.far = 3; for (const q of real) { const ex = q[2] - q[0], ez = q[3] - q[1], l = Math.hypot(ex, ez); if (l < .05) continue; const mx = (q[0] + q[2]) / 2, mz = (q[1] + q[3]) / 2; let sg = 0; for (const s of [1, -1]) { const c = Track.locate(T, mx + ez / l * s, mz - ex / l * s, null, 0, {}, q[4]); const i = c.i, inside = Math.abs(T.ys[i] - q[4]) < 2 && c.d < T.hl[i] - .5 && c.d > -T.hr[i] + .5; /* 위 · 아래층 길은 빼고 */ if (inside || T.areas.some((A) => A.C !== T && Math.abs((A.C ? Track.stripY(A, mx, mz) : A.y) - q[4]) < 2 && Track.nearPoly(A, mx + ez / l * s, mz - ex / l * s, 0) && Track.polyDist(A, mx + ez / l * s, mz - ex / l * s, {}) <= 0)) sg = s; } if (!sg) continue;
      let hit = 1e9; for (const h of [.5, .9, 1.8]) { O.set(mx + ez / l * sg * 1.2, q[4] + h, mz - ex / l * sg * 1.2); D.set(-ez / l * sg, 0, ex / l * sg); ray.set(O, D); const r = ray.intersectObjects(solid, false)[0]; if (r) hit = Math.min(hit, r.distance - 1.2); } if (hit > 1.4 || hit < -.7) bareOpen.push({ x: +mx.toFixed(1), z: +mz.toFixed(1), y: +q[4].toFixed(1), gap: hit > 1e8 ? null : +hit.toFixed(2) }); } }
  const N = T.N, nearX = (i) => (T.xings || []).some((q) => [q.i, q.j].some((a) => { const d = Math.abs(i - a); return Math.min(d, N - d) <= T.width + 8; })); // 네거리 근처: 그 구간을 달리는 차로 놓고 봄 (가장 가까운 길을 찾으면 가로지르는 길로 잡힘)
  // 격자에 담아 두고 가까운 판 찾기
  const CELL = 4, grid = new Map(), key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  faces.forEach((f, i) => { const n = Math.max(2, Math.ceil(Math.hypot(f[2] - f[0], f[3] - f[1]) / 2)); for (let q = 0; q <= n; q++) { const x = f[0] + (f[2] - f[0]) * q / n, z = f[1] + (f[3] - f[1]) * q / n; { const k = key(x, z); if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(i); } } });
  const nearFace = (x, z, y) => { let best = 1e9; for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const s = grid.get(key(x + dx * CELL, z + dz * CELL)); if (!s) continue; for (const i of s) { const f = faces[i]; if (y < f[4] - 2.5 || y > f[5] + 1.5) continue; const ex = f[2] - f[0], ez = f[3] - f[1], l2 = ex * ex + ez * ez, t = Math.max(0, Math.min(1, ((x - f[0]) * ex + (z - f[1]) * ez) / l2)); best = Math.min(best, Math.hypot(x - f[0] - ex * t, z - f[1] - ez * t)); } } return best; };
  const inp = Kart.newInput();
  const R = Kart.P.R, IN = R * 0.625, PUSH = R - IN; // 차 반지름, 벽에서 차를 놓는 자리까지, 진짜 벽이면 밀려날 거리
  const pushed = (x, z, yaw, y, hint) => { // 그 자리에 가만히 둔 차가 벽에 밀려나는지 (밀린 거리). hint: 그 차가 달리던 구간(네거리 근처에서만 줌)
    const c = Kart.create(x, z, yaw); c.y = c.ly = y; c.snap = 0; if (hint != null) c.hi = hint; else { Track.locate(T, x, z, null, 0, c.loc || (c.loc = {}), y); c.hi = c.loc.i; } inp.go = false; T.now = 0;
    Kart.step(c, inp, T); return Math.hypot(c.x - x, c.z - z);
  };
  const out = { faces: walls, fences, real: real.length, bareOpen, invisible: [], fake: [], checked: 0 };
  // 1) 안 보이는 벽: 길 가장자리 선마다, 벽에서 차 반지름보다 조금 안쪽에 둔 차가 밀려나면 '진짜 벽' → 그 선 근처(0.9m 안)에 그려진 판이 있어야 함
  const edge = (x, z, nx, nz, tx, tz, y, tag, hint) => { // (x, z): 가장자리 선 위, (nx, nz): 길 안쪽을 향함
    const p = pushed(x + nx * IN, z + nz * IN, Math.atan2(tx, tz), y, hint); if (p < PUSH * 0.5 || p > PUSH * 1.5) return; // PUSH만큼 밀려야 그 벽이 막는 것 (다른 벽이 미는 경우는 뺌)
    out.checked++; const d = nearFace(x, z, y); if (d > 0.9) out.invisible.push({ tag, x: +x.toFixed(1), z: +z.toFixed(1), y: +y.toFixed(1), gap: +d.toFixed(2) });
  };
  const o = {}, rolled = (x, z, y) => { if (!T.hasRoll) return false; Track.locate(T, x, z, null, 0, o, y); for (let k = -3; k <= 3; k++) if (T.wp[((o.i + k) % T.N + T.N) % T.N] && Math.abs(o.d) < T.hw[o.i] + 30) return true; return false; }; // 말린 길은 그림만 말아 놓은 것이라 자리가 다름 → 뺌
  for (let i = 0; i < T.N; i++) { if (Track.hidden(T, i * T.ds) || (T.rail && T.rail[i]) || (T.belt && T.belt[i]) || (T.wp && T.wp[i])) continue; if (T.warp && i * T.ds > T.warp.s0 - 2 && i * T.ds < T.warp.s1 + 2) continue;
    for (const sg of [1, -1]) edge(T.xs[i] + T.nx[i] * sg * (sg > 0 ? T.hl : T.hr)[i], T.zs[i] + T.nz[i] * sg * (sg > 0 ? T.hl : T.hr)[i], -T.nx[i] * sg, -T.nz[i] * sg, T.tx[i], T.tz[i], T.ys[i], '본 코스 s=' + Math.round(i * T.ds) + (sg > 0 ? ' 왼쪽' : ' 오른쪽'), nearX(i) ? i : null); }
  T.links.forEach((L, k) => { if (L.rail) return; for (let j = 0; j < L.N; j++) for (const sg of [1, -1]) { const h = L.hl ? (sg > 0 ? L.hl : L.hr)[j] : L.half; edge(L.xs[j] + L.nx[j] * sg * h, L.zs[j] + L.nz[j] * sg * h, -L.nx[j] * sg, -L.nz[j] * sg, L.tx[j], L.tz[j], L.ys[j], '갈림길' + k + ' s=' + Math.round(j * L.ds) + (sg > 0 ? ' 왼쪽' : ' 오른쪽')); } });
  T.plazas.forEach((pl, k) => { for (let a = 0; a < 6.283; a += 1 / pl.r) { const cx = Math.cos(a), cz = Math.sin(a); edge(pl.x + cx * pl.r, pl.z + cz * pl.r, -cx, -cz, -cz, cx, pl.y, '광장' + k); } });
  // 다각형 광장 · 폭이 뚝 바뀌는 자리의 둘레(안쪽에서) · 섬(바깥쪽에서). 꼭짓점 0.8m 안은 다른 변이 밀 수 있어서 뺌
  const ring = (A, inward, tag) => { for (let e = 0; e < A.n; e++) { const p = A.pts[e], q = A.pts[(e + 1) % A.n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l, sg = A.sg * (inward ? -1 : 1);
    for (let u = l > 2 ? 0.9 : l / 2; u < l; u += 0.7) edge(p[0] + tx * u, p[1] + tz * u, tz * sg, -tx * sg, tx, tz, A.C ? Track.stripY(A, p[0], p[1]) : A.y, tag); } };
  (T.areas || []).forEach((A, k) => ring(A, true, (A.C ? '폭 바뀜 s=' + Math.round(A.s0) : '각진 광장' + k)));
  (T.islands || []).forEach((A, k) => ring(A, false, '섬' + k));
  // 2) 가짜 벽: 그려진 판 한가운데에 차를 놓으면 반드시 밀려나야 함
  for (const f of faces.slice(0, walls)) { const mx = (f[0] + f[2]) / 2, mz = (f[1] + f[3]) / 2; if (rolled(mx, mz, f[4])) continue;
    const ex = f[2] - f[0], ez = f[3] - f[1], l = Math.hypot(ex, ez), yaw = Math.atan2(ex, ez), px = -ez / l * IN, pz = ex / l * IN; // 판의 양쪽 IN 자리 (진짜 벽이면 길 쪽에 둔 차가 PUSH만큼 밀림. 광장과 길이 살짝 겹친 띠의 얇은 칸막이는 한가운데에 둔 차만 밀림)
    if (pushed(mx + px, mz + pz, yaw, f[4]) < PUSH / 3 && pushed(mx - px, mz - pz, yaw, f[4]) < PUSH / 3 && pushed(mx, mz, yaw, f[4]) < PUSH / 8) out.fake.push({ x: +mx.toFixed(1), z: +mz.toFixed(1), y: +f[4].toFixed(1) }); }
  return out;
}
(async () => {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((x) => x.id); let bad = 0;
  for (const id of ids) {
    const page = await B.open({});
    await page.evaluate((id) => { const S = window.__practice.S; S.track = id; S.bots = 0; S.laps = 1; window.__practice.watch(true); window.__practice.start(); window.__game.debug().renderer.render = () => {}; }, id); await B.settle(page); await page.evaluate(() => { for (let k = 0; k < 5; k++) window.__adv(16.7); });
    const r = await page.evaluate(inPage); await page.context().close();
    if (r.err) { console.log(id, r.err); bad++; continue; }
    const grp = (list, f) => { const m = new Map(); for (const e of list) { const k = f(e); m.set(k, (m.get(k) || 0) + 1); } return [...m].map(([k, n]) => k + '×' + n).slice(0, 14).join(', '); };
    console.log(id + ': 그려진 벽 판 ' + r.faces + '개' + (r.fences ? '(+ 네거리 빛 울타리 ' + r.fences + '개)' : '') + ', 막히는 가장자리 ' + r.checked + '곳 확인 → 안 보이는 벽 ' + r.invisible.length + ', 가짜 벽 ' + r.fake.length);
    if (r.invisible.length) console.log('   안 보이는 벽: ' + grp(r.invisible, (e) => e.tag.replace(/s=(\d+)/, (m, s) => 's≈' + Math.round(s / 10) * 10)));
    if (r.fake.length) console.log('   가짜 벽: ' + grp(r.fake, (e) => '(' + Math.round(e.x / 5) * 5 + ',' + Math.round(e.z / 5) * 5 + ')'));
    if (r.real) console.log('   진짜 벽에 기댄 가장자리 ' + r.real + '칸 가운데 그 자리에 벽이 없거나(또는 길 안으로 들어와 있음) 한 곳 ' + r.bareOpen.length + (r.bareOpen.length ? ': ' + grp(r.bareOpen, (e) => '(' + Math.round(e.x / 5) * 5 + ',' + Math.round(e.z / 5) * 5 + ' y' + Math.round(e.y) + ' ' + (e.gap == null ? '없음' : e.gap > 0 ? '멀리' : '안쪽') + ')') : ''));
    if (process.env.VERBOSE) console.log(JSON.stringify({ fake: r.fake, invisible: r.invisible, bareOpen: r.bareOpen }));
    bad += r.invisible.length + r.fake.length;
  }
  console.log('합계 ' + bad); await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
