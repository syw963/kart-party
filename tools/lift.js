// 보이는 바닥과 계산의 길 높이가 어긋난 자리 찾기: 갈림길 어귀 · 광장처럼 바닥 두 장이 겹친 곳에서는 차가 바닥에 파묻히거나(+) 떠(−) 보임
//   node tools/lift.js [코스id...]   (안 적으면 모든 코스, 코스 하나에 5~20초)
// 나온 줄을 public/game.js의 LIFT에 그대로 붙이면 그 자리에서 차 그림만 그만큼 올리거나 내림 (달리는 계산은 그대로). 코스의 길 높이 · 광장 · 갈림길을 고쳤으면 다시 뽑을 것
//   ("ground"는 길 밖의 풀밭이라 빼고, 민사고 맵의 진짜 바닥인 "campus-ground"는 넣음)
//   이미 LIFT에 든 것은 빼고 보여 주지 않음: 늘 처음부터 다시 잼
const B = require('./browser.js'), Track = require('../public/track.js');
(async () => {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id);
  for (const id of ids) {
    const page = await B.open({ w: 300, h: 160, dsf: 1 });
    await page.evaluate((id) => { const S = window.__practice.S; S.track = id; S.laps = 1; S.bots = 0; window.__practice.watch(false); window.__practice.start(); }, id); await B.settle(page);
    const segs = await page.evaluate(async () => {
      for (let k = 0; k < 10; k++) window.__adv(16.7);
      const T3 = await import('/vendor/three.module.min.js'), d = window.__game.debug(), T = d.T, ray = new T3.Raycaster(), down = new T3.Vector3(0, -1, 0), L = [], skip = /skid|samples|shaft|sky|cliff|train|press|mover|obstacles|bananas|shutter|props|rail|walls|land|^ground/; d.scene.updateMatrixWorld();
      d.scene.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position) return; for (let q = o; q; q = q.parent) if (q === d.myKart.group || q === d.camera || (q.name && skip.test(q.name))) return; const m = [].concat(o.material)[0]; if ((m.transparent && m.opacity < 0.9) || m.colorWrite === false) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); L.push(o); });
      const at = (C, i, f) => { const w = f > 0 ? C.hl[i] : C.hr[i], x = C.xs[i] + C.nx[i] * f * w, z = C.zs[i] + C.nz[i] * f * w, y = window.Track.groundAt(T, x, z, null, {}, C.ys[i]); ray.set(new T3.Vector3(x, y + 0.9, z), down); ray.near = 0; ray.far = 1.8; const h = []; for (const o of L) o.raycast(ray, h); h.sort((a, b) => a.distance - b.distance); return { x, y, z, v: h.length ? 0.9 - h[0].distance : 0 }; };
      const out = [], r2 = (v) => Math.round(v * 100) / 100;
      for (const C of [T, ...T.links]) { if (C.rail && C !== T) continue; const st = Math.max(1, Math.round(2 / C.ds));
        for (const f of [-0.6, 0, 0.6]) { let run = [];
          const flush = () => { if (run.length < 2) { run = []; return; } // (한 점뿐인 것은 턱 · 점프대 끝이라 뺌) 이어진 점들을 곧은 조각으로: 자리는 0.6m, 높이 차이는 5cm 안에서
            let a = 0; while (a < run.length) { let b = Math.min(a + 1, run.length - 1); const ok = (e) => { for (let k = a + 1; k < e; k++) { const u = (k - a) / (e - a), A = run[a], Z = run[e], q = run[k]; if (Math.hypot(A.x + (Z.x - A.x) * u - q.x, A.z + (Z.z - A.z) * u - q.z) > 0.6 || Math.abs(A.v + (Z.v - A.v) * u - q.v) > 0.05) return false; } return true; };
              while (b + 1 < run.length && ok(b + 1)) b++; const A = run[a], Z = run[b]; out.push([r2(A.x), r2(A.z), r2(Z.x), r2(Z.z), r2((A.y + Z.y) / 2), r2(A.v), r2(Z.v), r2(A.w)]); if (b === run.length - 1) break; a = b; } run = []; };
          for (let i = 0; i < C.N; i += st) { const no = (C.gap && C.gap[i]) || (C.wp && C.wp[i]) || (C.belt && C.belt[i]) || (C.rail && C.rail[i]) || (C === T && window.Track.hidden(T, i * T.ds)); const q = no ? null : at(C, i, f); if (q && (q.v > 0.1 || q.v < -0.14)) { q.w = (C.hl[i] + C.hr[i]) * 0.16 + 0.3; run.push(q); } else flush(); } flush(); } }
      return out;
    });
    console.log(segs.length ? '  ' + id + ': ' + JSON.stringify(segs) + ',' : '  // ' + id + ': 없음'); await page.context().close();
  }
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
