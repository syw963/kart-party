// 시야 가림 검사: 진짜 브라우저에서 봇이 내 차를 몰게 하고, 0.2초마다 카메라에서 선을 그어 길가 지형지물(나무 · 집 · 구조물 · 표지판)이 화면을 얼마나 가리는지 잼.
//  ① 앞길 가림: 10~90m 앞 길바닥(왼쪽 · 가운데 · 오른쪽 줄, 21곳) 중 지형지물 뒤에 숨은 비율. 언덕 · 벽 · 다른 층의 길에 가린 것은 세지 않음
//  ② 코앞 가림: 화면에 고르게 찍은 24점 중, 9m 안쪽의 지형지물이 덮은 비율 (카메라 바로 앞을 지나가는 큰 나무 · 표지판)
//  ③ 차 가림: 카메라와 내 차 사이에 뭔가 낀 횟수
// 길을 말아 그리는 구간(신들의 탑의 통)은 건너뛰고, 지름길 위에서는 ②③만 잼. 길 위에 놓인 지형지물(상자 · 기둥)은 일부러 둔 것이라 세지 않음.
//   node tools/view-check.js [코스 ...]     (VERBOSE=1: 많이 가린 자리 목록, LEVEL=봇 실력, KART_ROOT=다른 판의 public 폴더)
const B = require('./browser.js'), Track = require('../public/track.js');
async function check(id, level) {
  const page = await B.open({});
  const out = await page.evaluate(async ({ id, level }) => {
    const THREE = await import('/vendor/three.module.min.js'), g = window.__game, S = window.__practice.S, Tr = window.Track;
    S.track = id; S.bots = 0; S.level = level; S.laps = 1; S.bump = true; S.ban = true; window.__practice.watch(true); window.__practice.start(); await window.__settle();
    let d = g.debug(); d.renderer.render = () => {};
    const world = d.scene.children.find((o) => o.children.some((c) => c.name === 'walls')), T = d.T;
    const scenery = world.children.filter((o) => ['props', 'houses', 'trees', 'trunks', 'signs', 'land'].includes(o.name)), solid = world.children.filter((o) => ['walls', 'road', 'islands'].includes(o.name)); // (섬은 벽처럼 코스의 일부: 섬에 가린 것은 장식 탓으로 세지 않음)
    const campus = world.children.find((o) => o.name === 'campus'); if (campus) { let sight = null; for (const m of campus.children) { if (['campus-ext', 'campus-cut', 'campus-int'].includes(m.name)) scenery.push(m); if (m.userData.sight) sight = m.userData.sight(); } // 원본 캠퍼스: 건물 · 실내 + 나무(잎 자리의 어림 모양)
      if (sight) { const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sight, 3)), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.name = 'campus-tree'; scenery.push(m); } }
    const ray = new THREE.Raycaster(), from = new THREE.Vector3(), to = new THREE.Vector3(), dir = new THREE.Vector3(), ndc = new THREE.Vector2(), rows = [], AHEAD = [10, 20, 30, 40, 55, 70, 90];
    const first = (list, far) => { ray.near = 0.05; ray.far = far; const h = ray.intersectObjects(list, false); return h.length ? h[0] : null; };
    // 카메라 → (x, y, z) 사이에 낀 지형지물의 이름 (벽 · 길이 그보다 먼저 가리면 '')
    const hiddenBy = (x, y, z) => { to.set(x, y, z); dir.subVectors(to, from); const len = dir.length(); if (len < 1) return ''; ray.set(from, dir.divideScalar(len));
      const h = first(scenery, len - 0.6); if (!h) return ''; return first(solid, len - 0.6) ? '' : h.object.name; };
    const o = {}; let n = 0, aheadN = 0;
    for (let k = 0; k < 60 * 400; k++) {
      window.__adv(1000 / 60); d = g.debug(); if (!d.running || !d.me || d.finished || d.phase !== 'race') break;
      if (k < 240 || k % 12) continue; // 출발 신호 4초는 건너뜀
      const me = d.me, cam = d.camera, kp = d.myKart.group.position; if (me.hi < 0 || (T.wp && T.wp[me.hi])) continue;
      from.copy(cam.position); cam.updateMatrixWorld(); n++;
      const row = { t: k / 60, s: me.s, d: me.d, kart: '', ahead: 0, aheadBy: {}, near: 0, nearBy: {} };
      { to.set(kp.x, kp.y + 0.7, kp.z); dir.subVectors(to, from); const len = dir.length(); ray.set(from, dir.divideScalar(len)); const h = first(scenery.concat(solid), len - 0.8); if (h) row.kart = h.object.name; }
      if (Math.abs(me.d) <= T.hw[me.hi] + 1) for (const a of AHEAD) { const i2 = ((Math.round((me.s + a) / T.ds) % T.N) + T.N) % T.N, hw = Math.max(0, T.hw[i2] - 2);
        if ((T.p2p && me.s + a > T.len) || Tr.hidden(T, me.s + a)) continue;
        for (const dd of [-hw, 0, hw]) { const p = Tr.posAt(T, me.s + a, dd); if (Math.abs(p.y - me.y) > 12) continue; aheadN++;
          const by = hiddenBy(p.x, p.y + dd * (T.bk ? T.bk[i2] : 0) + 0.3, p.z); if (by) { row.ahead++; row.aheadBy[by] = (row.aheadBy[by] || 0) + 1; } } }
      for (let ix = 0; ix < 6; ix++) for (let iy = 0; iy < 4; iy++) { ndc.set(-0.85 + ix * 0.34, -0.8 + iy * 0.5); ray.setFromCamera(ndc, cam);
        const h = first(scenery, 9); if (h && !first(solid, h.distance)) { row.near++; row.nearBy[h.object.name] = (row.nearBy[h.object.name] || 0) + 1; } }
      if (row.kart || row.ahead || row.near) rows.push(row);
    }
    return { n, aheadN, rows };
  }, { id, level });
  const errors = page.errors.filter((e) => !/GPU stall/.test(e)); await page.context().close();
  return Object.assign(out, { errors });
}
function summarize(r) {
  const s = { n: r.n, kart: 0, ahead: 0, near: 0, aheadBy: {}, nearBy: {}, aheadBad: 0, nearBad: 0 }, add = (a, b) => { for (const k in b) a[k] = (a[k] || 0) + b[k]; };
  for (const q of r.rows) { if (q.kart) s.kart++; s.ahead += q.ahead; s.near += q.near; add(s.aheadBy, q.aheadBy); add(s.nearBy, q.nearBy); if (q.ahead >= 5) s.aheadBad++; if (q.near >= 4) s.nearBad++; }
  s.aheadPct = 100 * s.ahead / Math.max(1, r.aheadN); s.nearPct = 100 * s.near / Math.max(1, r.n * 24);
  return s;
}
module.exports = { check, summarize };
if (require.main === module) (async () => {
  const ids = process.argv.length > 2 ? process.argv.slice(2) : Track.list().map((x) => x.id), level = +(process.env.LEVEL || 1), V = !!process.env.VERBOSE;
  const NAME = { walls: '벽', road: '길', props: '구조물', houses: '집', trees: '나무', trunks: '나무', signs: '표지판' }, nm = (o) => { const m = {}; for (const k in o) m[NAME[k] || k] = (m[NAME[k] || k] || 0) + o[k]; return Object.entries(m).map(([k, v]) => k + ' ' + v).join(', ') || '-'; };
  console.log('0.2초마다 잼. 앞길 가림 = 90m 안 앞길 중 지형지물에 숨은 비율(크게 가린 순간 = 21곳 중 5곳 이상), 코앞 가림 = 화면 24점 중 9m 안 지형지물이 덮은 비율(크게 가린 순간 = 4점 이상)');
  console.log(['코스', '잰 횟수', '앞길 가림%', '크게', '가린 것', '코앞 가림%', '크게', '가린 것', '차 가림'].join('\t'));
  for (const id of ids) {
    const r = await check(id, level), s = summarize(r);
    console.log([id, s.n, s.aheadPct.toFixed(2), s.aheadBad, nm(s.aheadBy), s.nearPct.toFixed(2), s.nearBad, nm(s.nearBy), s.kart].join('\t'));
    if (r.errors.length) console.log('  오류:', r.errors.slice(0, 3));
    if (V) for (const q of r.rows) if (q.kart || q.ahead >= 5 || q.near >= 4) console.log('  t=' + q.t.toFixed(1) + ' s=' + q.s.toFixed(0) + ' d=' + q.d.toFixed(1) + (q.kart ? ' 차:' + (NAME[q.kart] || q.kart) : '') + (q.ahead ? ' 앞길 ' + q.ahead + ' (' + nm(q.aheadBy) + ')' : '') + (q.near ? ' 코앞 ' + q.near + ' (' + nm(q.nearBy) + ')' : ''));
  }
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
