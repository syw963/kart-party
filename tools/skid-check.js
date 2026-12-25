// 드리프트 자국이 제때 사라지는지: 연습 화면을 가짜 시계로 돌려 (1분쯤)
//
//   node tools/skid-check.js [코스id...]      (안 적으면 모든 코스)
//     1) 그림: 봇이 혼자 달리다 남긴 자국 바로 위에서 내려다보며, 자국을 켠 그림과 끈 그림의 차이가 처음에는 그대로 → 옅어짐 → 0이 되는지
//     2) 다시 시작하면 지난 판의 자국이 하나도 없는지, 결과 화면의 다시 보기가 다른 때로 건너뛸 때도 지워지는지
//     3) 코스마다 가장 센 봇 7대 + 구경하는 봇: 6초를 넘긴 자국이 없는지, 칸(SKID_N)이 모자라 일찍 끊기는 자국이 없는지
//   PICS=폴더  1)의 그림을 저장
'use strict';
const os = require('os'), fs = require('fs'), path = require('path');
const B = require('./browser.js'), { Track } = require('./sim.js');
const IDS = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((t) => !t.drill).map((t) => t.id), LIFE = 6.05; // (초. 한 화면만큼 넉넉히)
let bad = 0; const ok = (name, v, note) => { if (!v) bad++; console.log((v ? '  좋음  ' : '  나쁨  ') + name + (note ? '  ' + note : '')); };

// 페이지 안에서: 판을 시작하고, 자국의 상태를 봄
const setup = () => {
  window.__go = (track, bots, laps) => { const S = window.__practice.S; S.track = track; S.bots = bots; S.laps = laps; S.level = window.Kart.BOT.LEVELS.length - 1; window.__practice.watch(true); window.__practice.start(); };
  window.__skid = () => { const s = window.__game.debug().skid, B = s.born.array, N = B.length / 4, age = (k) => s.now.value - B[k % N * 4 + 2]; return { live: s.head - s.tail, N, on: s.m.visible, old: s.head > s.tail ? age(s.tail) : 0, k: s.head, tail: s.tail, t0: s.t0 }; };
  window.__draw = (v) => { const r = window.__game.debug().renderer; if (!window.__rr) window.__rr = r.render; r.render = v ? window.__rr : () => {}; };
};

async function picture() { // 1) · 2)
  const p = await B.open({}); await p.evaluate(setup); console.log('혼자 달릴 때 (블루 서킷)');
  const r = await p.evaluate(() => {
    window.__go('blue', 0, 1); window.__draw(false); let s; for (let k = 0; k < 3600; k++) { window.__frames(1, { kind: 'fixed', ms: 1000 / 60 }); s = window.__skid(); if (s.live > 60) break; } // 자국이 60조각 쌓일 때까지
    const g = window.__game.debug(), q = g.skid, o = (q.head - 1) * 12, A = q.pos.array, at = [A[o], A[o + 1], A[o + 2]], t0 = window.__vt(), cam = g.camera.clone(), gl = g.renderer.getContext(); // 방금 찍힌 조각의 자리
    cam.clearViewOffset(); cam.up.set(0, 0, 1); cam.fov = 60; cam.updateProjectionMatrix(); cam.position.set(at[0], at[1] + 7, at[2]); cam.lookAt(at[0], at[1], at[2]);
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, shot = () => { window.__rr.call(g.renderer, g.scene, cam); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const out = [], pics = [];
    for (const age of [0.5, 2, 3.5, 5, 5.7, 6.5, 9]) {
      while (window.__vt() - t0 < age * 1000) window.__frames(1, { kind: 'fixed', ms: 1000 / 60 });
      for (const w of [g.myKart.group, ...g.scene.children.filter((x) => x.isInstancedMesh)]) w.visible = false; // (차는 빼고)
      const v = q.m.visible, a = shot(); pics.push(g.renderer.domElement.toDataURL('image/png')); q.m.visible = false; const b = shot(); q.m.visible = v; let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); out.push([age, d]);
    }
    return { out, pics };
  });
  const d = r.out.map((x) => x[1]), full = d[0]; console.log('    찍힌 뒤(초): 진하기  ' + r.out.map(([a, v]) => a + ': ' + (v / full * 100).toFixed(0) + '%').join('  '));
  if (process.env.PICS) { fs.mkdirSync(process.env.PICS, { recursive: true }); r.pics.forEach((x, i) => fs.writeFileSync(path.join(process.env.PICS, 'skid-' + r.out[i][0] + 's.png'), Buffer.from(x.split(',')[1], 'base64'))); }
  ok('자국이 그려짐', full > 1e4); ok('4초까지는 그대로', d[1] > full * 0.9 && d[2] > full * 0.9); ok('그 뒤로 옅어짐', d[3] < d[2] * 0.75 && d[3] > d[2] * 0.25 && d[4] < d[3] * 0.6); ok('6초 뒤에는 없음', d[5] === 0 && d[6] === 0);
  const again = await p.evaluate(() => { let n = 0; for (let k = 0; k < 7200 && !(window.__skid().live > 20); k++) window.__frames(1, { kind: 'fixed', ms: 1000 / 60 }); n = window.__skid().live; window.__practice.start(); window.__draw(false); window.__frames(2, { kind: 'fixed', ms: 1000 / 60 }); const s = window.__skid(); return { n, live: s.live, on: s.on }; });
  ok('다시 시작하면 깨끗함', again.n > 20 && !again.live && !again.on, '(' + again.n + '조각 → ' + again.live + ')');
  const reel = await p.evaluate(() => { // 봇 3대와 한 바퀴 → 결과의 다시 보기를 끝까지(2분)
    window.__go('blue', 3, 1); window.__draw(false); let max = 0, back = 0, dirty = 0, drew = 0, was = NaN; for (let k = 0; k < 9000 && window.__game.debug().phase === 'race'; k++) { window.__adv(1000 / 60); max = Math.max(max, window.__skid().old); }
    for (let k = 0; k < 7200; k++) { window.__adv(1000 / 60); const s = window.__skid(), now = window.__game.debug().srvNow(), c = window.__game.stage.at; max = Math.max(max, s.old); if (s.live) drew++; if (c < was || c > was + 150) { back++; if (s.live > 8) dirty++; } was = c; }
    const phase = window.__game.debug().phase, end = window.__skid().live; // end: 다 보여 주고 멈춘 그림에 남은 것
    // 큰 화면: 결과가 나오자마자 다음 판을 시작하면 보는 시각은 이어지고 출발 시각(go)만 바뀜 → 그때도 지우는지
    window.__go('blue', 3, 1); window.__draw(false); const st = window.__game.stage, more = () => { for (let k = 0; k < 3600 && window.__skid().live < 60; k++) window.__adv(1000 / 60); }, draw = (now, go) => { st.draw({ now, go, dt: 0, t: window.__vt(), eye: null, aim: () => null }); return window.__skid().live; };
    more(); const G = window.__game.debug().goAt; draw(0, G); more(); const same = draw(17, G), next = draw(34, G + 60000);
    return { phase, max, back, dirty, drew, end, same, next };
  });
  ok('중계 · 다시 보기', reel.phase === 'result' && reel.back > 1 && !reel.dirty && reel.drew > 60 && reel.max < LIFE, '(장면이 건너뛴 것 ' + reel.back + '번, 그때 남아 있던 것 ' + reel.dirty + '번, 가장 오래된 자국 ' + reel.max.toFixed(1) + '초)');
  ok('다시 보기가 끝나 멈춘 그림에 자국이 안 남음', !reel.end, '(' + reel.end + '조각)'); ok('큰 화면에서 바로 다음 판을 시작해도 깨끗함', reel.same >= 60 && !reel.next, '(' + reel.same + '조각 → ' + reel.next + ')');
  const e = p.errors.filter((x) => !/ReadPixels/.test(x)); ok('오류 없음', !e.length, e.slice(0, 3).join(' | ')); await p.context().close();
}

async function courses() { // 3)
  const todo = IDS.slice(), rows = [];
  await Promise.all(Array.from({ length: Math.max(1, os.cpus().length - 1) }, async () => {
    const p = await B.open({}); await p.evaluate(setup);
    for (let id; (id = todo.shift());) rows.push(Object.assign({ id }, await p.evaluate((id) => {
      window.__go(id, 7, 1); window.__draw(false); let max = 0, most = 0, n = 0, cut = 0; // 출발하고 40초쯤
      for (let k = 0; k < 2600; k++) { window.__adv(1000 / 60); const s = window.__skid(); max = Math.max(max, s.old); most = Math.max(most, s.live); if (s.live >= s.N) cut++; n = Math.max(n, s.k); }
      return { max, most, cut, n, N: window.__skid().N };
    }, id)));
    for (const e of p.errors) if (!/ReadPixels/.test(e)) { bad++; console.log('  오류', e); } await p.context().close();
  }));
  rows.sort((a, b) => b.most - a.most); const old = rows.filter((r) => r.max > LIFE), cut = rows.filter((r) => r.cut), none = rows.filter((r) => !r.n);
  console.log('봇 8대 (' + rows.length + '코스, 코스마다 40초). 한꺼번에 남은 조각이 많은 코스: ' + rows.slice(0, 5).map((r) => r.id + ' ' + r.most).join(', ') + ' / ' + rows[0].N);
  ok('6초 넘게 남는 자국 없음', !old.length, old.map((r) => r.id + ' ' + r.max.toFixed(1) + '초').join(', ')); ok('칸이 모자라 일찍 끊기는 자국 없음', !cut.length, cut.map((r) => r.id).join(', ')); ok('어느 코스에서나 자국이 남음', !none.length, none.map((r) => r.id).join(', '));
}
(async () => { await Promise.all([picture(), courses()]); await B.close(); console.log(bad ? '나쁨 ' + bad + '개' : '모두 좋음'); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
