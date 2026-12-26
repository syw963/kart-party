// 후방 카메라(뒷거울) 검사 (헤드리스 크로미움, 가짜 시계. 20초쯤): node tools/rear-check.js [사진 폴더]
//  폰 크기 · 노치 · 옮겨 둔 버튼마다: 화면 맨 위에 붙은 얇은 띠인지, 순위 · 시간 · 버튼 · 지도 · 알림 줄과 안 겹치는지, 3D가 그려지는 자리가 테두리와 똑같은지. 비탈에서도 뒤차가 보이는지
'use strict';
const B = require('./browser.js'), path = require('path'), DIR = process.argv[2] || '';
let bad = 0; const ok = (name, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + name + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
// [이름, 가로, 세로, { in: 노치 · 홈바 여백 [위, 오른쪽, 아래, 왼쪽], full: '전체' 버튼이 있는지(아이폰에는 없음), lay: 옮겨 둔 버튼, watch: 구경, item: 아이템전, min: 띠의 최소 너비 }]
const CASES = [['아이폰 가로', 852, 393, { in: [0, 59, 21, 59] }], ['아이폰 세로', 393, 852, { in: [59, 0, 34, 0] }], ['작은 아이폰', 667, 375, {}], ['갤럭시 가로', 780, 360, { full: 1 }], ['갤럭시 세로', 412, 915, { full: 1 }], ['가장 작은 폰', 640, 360, { full: 1, min: 100, tight: 1 }],
  ['봇 구경', 844, 390, { full: 1, watch: 1 }], ['아이템전', 844, 390, { full: 1, item: 1 }], ['복귀 버튼을 위 가운데로 옮긴 폰', 844, 390, { full: 1, min: 100, lay: { bReset: { x: 0.5, y: 0.08, s: 1 } } }], ['컴퓨터', 1440, 900, { full: 1 }], ['아이패드', 1180, 820, { in: [24, 0, 20, 0], full: 1 }]];

async function check([name, w, h, o]) {
  const page = await B.open({ w, h, dsf: DIR ? 2 : 1, touch: w < 1200 }), say = (m, c, x) => ok(name + ': ' + m, c, x);
  if (o.in) { const cdp = await page.context().newCDPSession(page), [top, right, bottom, left] = o.in; await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } }); }
  if (o.lay) { await page.evaluate((v) => localStorage.setItem('kp_layout', JSON.stringify(v)), o.lay); await page.reload(); for (let k = 0; k < 200 && !(await page.evaluate(() => !!(window.__practice && window.__game))); k++) await new Promise((r) => setTimeout(r, 50)); }
  await page.evaluate((o) => { Object.assign(window.__practice.S, { track: 'blue', bots: 7, laps: 2, level: 3, item: !!o.item, ta: false }); window.__practice.watch(!!o.watch); window.__practice.start();
    const R = window.__game.debug().renderer, real = R.render.bind(R), vp = R.setViewport.bind(R); window.__views = []; R.setViewport = (...a) => { window.__views.push(a); vp(...a); }; R.render = () => {}; window.__draw = () => { R.render = real; window.__adv(16.7); R.render = () => {}; };
    document.querySelector('#game .bFull').style.display = o.full ? '' : 'none'; if (!o.watch) { let at = 150; window.__drive = () => { const d = window.__game.debug(), q = window.Track.posAt(d.T, at += 0.3, 0), m = d.me; m.x = q.x; m.z = q.z; m.hi = -1; m.yaw = q.yaw; m.vx = Math.sin(q.yaw) * 18; m.vz = Math.cos(q.yaw) * 18; }; } }, o); // (구경이 아니면 출발선 150m 앞에서 천천히 끌고 감: 봇들이 뒤에서 따라붙게)
  const look = () => page.evaluate(() => {
    const d = window.__game.debug(), g = document.getElementById('game'), box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(), c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.02 || !r.width) return null; return d.rotated ? { x: r.top, y: innerWidth - r.right, r: r.bottom, b: innerWidth - r.left } : { x: r.left, y: r.top, r: r.right, b: r.bottom }; };
    const m = box(g.querySelector('.rear')), hit = []; if (!m) return { on: false };
    for (const e of [...g.querySelectorAll('.btn, .ui')].concat(document.getElementById('quit'))) { if (e.classList.contains('rear') || e.classList.contains('big')) continue; const q = box(e); if (q && Math.min(m.r, q.r) - Math.max(m.x, q.x) > 0.5 && Math.min(m.b, q.b) - Math.max(m.y, q.y) > 0.5) hit.push(e.className || e.id); }
    const v = window.__views.filter((a) => a[3] < d.gh * 0.5).pop(), T = getComputedStyle(g.querySelector('.safe')), t = box(g.querySelector('.time')), p = box(g.querySelector('.place')), l = box(g.querySelector('.lap')), over = (a, b) => !!a && !!b && Math.min(a.r, b.r) > Math.max(a.x, b.x) && Math.min(a.b, b.b) > Math.max(a.y, b.y);
    return { on: true, m, hit, gw: d.gw, gh: d.gh, st: parseFloat(T.paddingTop), view: v && { x: v[0], y: d.gh - v[1] - v[3], r: v[0] + v[2], b: d.gh - v[1] }, tp: over(t, p) || over(t, l), tq: over(t, box(document.getElementById('quit'))), t };
  });
  const shot = async (n) => { if (DIR) { await page.evaluate(() => window.__draw()); await page.screenshot({ path: path.join(DIR, 'rear-' + name.replace(/ /g, '-') + n + '.png') }); } };
  const on = await page.evaluate(() => { for (let k = 0; k < 60 * 30; k++) { if (window.__drive && k > 270) window.__drive(); window.__adv(1000 / 60); if (k > 300 && window.__game.debug().rearOn) { for (let j = 0; j < 25; j++) { if (window.__drive) window.__drive(); window.__adv(1000 / 60); } return k; } } return 0; }); // (4초 신호 + 1초 뒤부터. 켜진 뒤 0.4초: 차가 더 다가온 모습)
  const s = await look(); say('뒤에 차가 붙으면 켜짐', on && s.on, { on, s }); if (!s.on) { await page.context().close(); return; } await shot('');
  const W = s.m.r - s.m.x, H = s.m.b - s.m.y; say('맨 위에 붙은 얇은 띠', Math.abs(s.m.y - s.st) < 0.6 && H <= Math.max(44, s.gh * 0.135) && W >= (o.min || 180) && s.m.x >= 0 && s.m.r <= s.gw, { W, H, ...s });
  say('버튼 · 순위 · 시간 · 지도와 안 겹침', o.tight ? s.hit.every((q) => q === 'quit' || /bFull/.test(q)) : !s.hit.length, s); say('시간이 순위 · 바퀴 · 나가기와 안 겹침', !s.tp && !s.tq, s);
  say('3D 자리 = 테두리', s.view && ['x', 'y', 'r', 'b'].every((k) => Math.abs(s.view[k] - s.m[k]) < 0.6), s);
  // 알림 줄과, 1등이 들어온 뒤의 '리타이어까지'도 뒷거울을 안 덮음
  const h2 = await page.evaluate(() => { const g = document.getElementById('game'), r = (q) => { const e = g.querySelector(q).getBoundingClientRect(); return innerHeight > innerWidth ? [innerWidth - e.right, innerWidth - e.left] : [e.top, e.bottom]; }, t = g.querySelector('.time'), a = { rear: r('.rear'), toast: r('.toast') }, was = t.textContent; t.classList.add('hurry'); t.textContent = '리타이어까지 10초'; a.hurry = r('.time'); a.toast2 = r('.toast'); t.classList.remove('hurry'); t.textContent = was; return a; });
  say('알림 줄 · 리타이어 줄은 뒷거울 밑에 차례로', h2.toast[0] >= h2.rear[1] && h2.hurry[0] >= h2.rear[1] && h2.toast2[0] >= h2.hurry[1], h2);
  const err = page.errors.filter((e) => !/GPU stall|Automatic fallback/.test(e)); say('오류 없음', !err.length, err.slice(0, 3)); await page.context().close();
}
// 비탈(얼음 바다)에서 40초 동안 구경하며: 바로 뒤(2~22m)에 차가 있는데 띠 안에는 하나도 안 보이는 장면이 있는지
async function hill() {
  const p = await B.open({ w: 844, h: 390 }); await p.evaluate(() => { Object.assign(window.__practice.S, { track: 'icesea', bots: 7, laps: 1, level: 2, ta: false }); window.__practice.watch(true); window.__practice.start();
    const R = window.__game.debug().renderer; window.__hill = { on: 0, miss: 0 }; R.render = (s, c) => { const d = window.__game.debug(), m = d.me; if (c === d.camera || !m || !d.rearOn) return; c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); const v = d.camera.position.clone(), sy = Math.sin(m.yaw), cy = Math.cos(m.yaw); let near = 0, seen = 0;
      for (const { p: q } of d.others.values()) { const x = q.dx - m.x, z = q.dz - m.z, back = -(x * sy + z * cy), side = x * cy - z * sy; if (q.t < 0 || back < 2 || back > 22 || Math.abs(side) > back || Math.abs(q.y - m.y) > 6) continue; near++; if ([0.05, 0.25, 0.5].some((h) => Math.abs(v.set(q.dx, q.y + h, q.dz).project(c).y) < 1)) seen++; }
      if (near) { window.__hill.on++; if (!seen) window.__hill.miss++; } }; });
  for (let k = 0; k < 44; k++) await p.evaluate(() => { for (let j = 0; j < 60; j++) window.__adv(1000 / 60); });
  const r = await p.evaluate(() => window.__hill); ok('비탈에서도 뒤차가 띠 안에 보임', r.on > 300 && r.miss <= r.on * 0.02, r); await p.context().close();
}
(async () => {
  await B.open({ w: 100, h: 100 }).then((q) => q.context().close()); const left = CASES.slice(); await Promise.all([hill(), ...[0, 1, 2].map(async () => { while (left.length) await check(left.shift()); })]); // (네 화면씩 같이)
  // 타임어택에는 뒷거울이 없고 시간은 가운데 그대로
  const p = await B.open({ w: 844, h: 390 }); await p.evaluate(() => { Object.assign(window.__practice.S, { track: 'blue', bots: 0, ta: false }); window.__practice.start(); document.querySelector('#game .time').classList.add('hurry'); window.__practice.lobby(); Object.assign(window.__practice.S, { ta: true }); window.__practice.start(); window.__game.debug().renderer.render = () => {}; for (let k = 0; k < 400; k++) window.__adv(1000 / 60); });
  const a = await p.evaluate(() => { const r = document.querySelector('#game .time').getBoundingClientRect(); return { mid: (r.left + r.right) / 2, atk: document.getElementById('game').className, on: window.__game.debug().rearOn, red: document.querySelector('#game .time').classList.contains('hurry') }; }); ok('타임어택: 시간은 가운데', Math.abs(a.mid - 422) < 1 && !a.on && !a.red, a); // (red: 앞 판에서 '리타이어까지'가 나온 채 나와도 안 남음)
  await B.close(); console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
