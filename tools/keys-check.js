// 봇 주행 구경에서 봇이 누르는 버튼이 그대로 켜지는지 검사 (25초쯤)
//   node tools/keys-check.js [사진 폴더]      폰 · 컴퓨터에서 매 화면: 봇이 정한 누름과 켜진 버튼이 같은지 + 내가 누르는 것은 안 먹는지 + 구경이 아니면 안 켜지는지
'use strict';
const path = require('path'), B = require('./browser.js'), DIR = process.argv[2] || ''; let bad = 0;
const ok = (m, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
const inPage = () => {
  const cl = { L: 'bL', R: 'bR', drift: 'bDrift', brake: 'bBrake', boost: 'bBoost', ex: 'bExceed', inst: 'bInst', item2: 'bItem2', reset: 'bReset' }, el = {}, q = (s) => document.querySelector('#game ' + s); window.__log = null;
  window.__go = (o, watch) => { const P = window.__practice, g = window.__game; P.lobby(); Object.assign(P.S, { track: 'blue', bots: 3, laps: 9, level: 7, item: false, bump: true, line: false }, o); P.watch(watch); P.start(); const R = g.debug().renderer; if (!window.__R) { window.__R = R.render.bind(R); R.render = () => {}; } for (const k in cl) el[k] = q('.' + cl[k]);
    const api = g.debug().api, L = window.__log = { use: [] }, send = api.send, t = () => performance.now(); if (!api.auto) return; const { before, after } = api.auto;
    api.auto.before = (c, inp, T) => { L.wild = inp.boost || inp.exceed; before(c, inp, T); L.steer = inp.steer; L.drift = inp.drift; L.brake = inp.brake; }; // (봇이 정한 그대로)
    api.auto.after = (c, inp, T) => { if (c.ev & 1) L.boost = t(); if (c.ev & 4096) L.ib = t(); if (c.ev & 65536) L.ex = t(); after(c, inp, T); }; api.send = (m) => { if (m.t === 'use') L.use.push([m.k, m.i, t()]); return send(m); }; };
  window.__lit = () => { const o = {}; for (const k in el) o[k] = el[k].classList.contains('on'); return o; };
  // n장: 켜진 것이 봇의 누름과 다른 장면, 버튼마다 켜진 장면 수 · 켜진 횟수
  window.__watch = (n, ms, until) => { const g = window.__game, L = window.__log, off = [], cnt = {}, ups = {}; let was = {}, k = 0; for (; k < n; k++) { window.__adv(ms); const d = g.debug(), s = window.__lit(), t = performance.now(); if (!d.inp.go) { if (d.finished) break; continue; }
      const w = { L: L.steer < -0.3, R: L.steer > 0.3, drift: !!L.drift, brake: !!L.brake }; for (const b in w) if (w[b] !== s[b]) off.push([k, b, w[b]]); if (s.ex !== t - (L.ex || -1e9) < 180) off.push([k, 'ex', s.ex]); if (t - (L.ib || -1e9) < 180 && !s[document.getElementById('game').classList.contains('item') ? 'boost' : 'inst']) off.push([k, 'ib', false]); if (s.inst && !(t - (L.ib || -1e9) < 180)) off.push([k, 'inst', true]); if (!s.boost && !s.item2 && t - (L.boost || -1e9) < 150) off.push([k, 'boost', false]); if (document.querySelector('#game .tap, #game .ib, #game .lit')) off.push([k, '지금 누르세요 표시']);
      for (const b in s) { if (s[b]) { cnt[b] = (cnt[b] || 0) + 1; if (!was[b]) ups[b] = (ups[b] || 0) + 1; } } was = s; if (until && s[until]) break; } return { off: off.slice(0, 5), n: off.length, k, cnt, ups }; };
  window.__caps = () => [...document.querySelectorAll('#game .keys kbd')].map((e) => [e.textContent, e.classList.contains('on')]);
};
const SIZES = [['가로 폰', 844, 390, 1], ['세로로 든 폰', 390, 844, 1], ['컴퓨터', 1280, 720, 0]];
async function check([name, w, h, touch], full) {
  const page = await B.open({ w, h, touch, dsf: DIR ? 2 : 1 }), say = (m, c, x) => ok(name + ': ' + m, c, x), run = (f, a) => page.evaluate(f, a), go = (o, watch = true) => run(([o, w]) => window.__go(o, w), [o || {}, watch]); await run(inPage);
  const shot = async (n) => { if (!DIR) return; await run(() => { const R = window.__game.debug().renderer, r = R.render; R.render = window.__R; window.__adv(1); R.render = r; }); await page.screenshot({ path: path.join(DIR, `keys-${w}x${h}-${n}.png`) }); };
  const look = (n, ms = 16.7, until) => run(([n, ms, u]) => window.__watch(n, ms, u), [n, ms, until]);
  await go(); await run(() => { for (let k = 0; k < 150; k++) window.__adv(16.7); }); say('출발 전: 켜진 버튼 없이 안내가 나옴', await run(() => !Object.values(window.__lit()).some(Boolean) && /분홍색/.test(document.querySelector('#game .toast').textContent))); await shot('count');
  let r = await look(1800); say('방향키 · 드리프트 · 브레이크가 매 화면 봇이 누른 그대로 켜짐', r.k > 1500 && !r.n && r.ups.L > 5 && r.ups.R > 5 && r.ups.drift > 3 && r.ups.boost > 2, r);
  for (const b of ['drift', 'boost', 'ex', 'R', 'inst']) { if (b === 'inst') await go({ level: 4 }); r = await look(6000, 16.7, b); say(b + ': 누를 때 켜짐', !r.n && r.cnt[b] === 1, r); await shot(b); if (b === 'inst') await go(); } // (순간 부스터는 부스터가 거의 늘 켜져 있는 종말 봇보다 지옥 봇이 자주 씀)
  { r = await run(() => { for (let k = 0; k < 6000; k++) { window.__adv(16.7); const e = document.querySelector('#game .bExceed'); if (e.classList.contains('use') && !e.classList.contains('on')) return getComputedStyle(e).boxShadow; } return '못 봄'; }); say('익시드를 쓰는 동안에는 누른 것처럼 안 보임', r === 'none', r); }
  if (touch) say('버튼에 손이 안 닿음 (전체화면 버튼만 눌림)', await run(() => [...document.querySelectorAll('#game .btn')].every((e) => (getComputedStyle(e).pointerEvents === 'none') === !e.classList.contains('bFull'))));
  else {
    const c = await run(() => { let bad = 0; const M = { '←': 'L', '→': 'R', Shift: 'drift', Space: 'boost', '↑': 'inst', V: 'ex', '↓': 'brake', R: 'reset' }; for (let k = 0; k < 900; k++) { window.__adv(16.7); const s = window.__lit(), q = window.__caps(); if (q.length !== 8 || q.some(([t, v]) => s[M[t]] !== v)) bad++; } return { bad, q: window.__caps() }; }); say('키보드 안내 줄의 키도 같이 켜짐', !c.bad, c);
    const twin = async (keys) => { await go({ bots: 0 }); return run((keys) => { const g = window.__game, out = []; let wild = 0; for (let k = 0; k < 900; k++) { if (keys && k % 7 === 0) for (const c of ['ArrowLeft', 'KeyD', 'ShiftLeft', 'ArrowDown', 'ArrowUp', 'KeyW', 'Space', 'KeyV', 'KeyC', 'KeyR']) for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c })); window.__adv(16.7); if (window.__log.wild) wild++; } const m = g.debug().me; out.push(m.ex, m.boosters, Math.hypot(m.vx, m.vz) > 5); return { out, wild }; }, keys); };
    const b = await twin(true); say('내가 키를 눌러도 봇의 차에 안 먹음', b.out[2], b); await run(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' })); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' })); });
  }
  if (full) {
    r = await look(400, 50); await go(); r = await look(500, 50); say('초당 20장이어도 그대로', r.k > 300 && !r.n && r.ups.R > 5, r);
    for (const lv of [0, 3]) { await go({ level: lv }); r = await look(2400); say('봇 실력 ' + lv + '도 그대로', !r.n && r.ups.R > 5, r); }
    // 아이템전: 봇이 쓴 칸의 버튼이 켜지고, 부스터 아이템은 누르자마자 나감
    for (const lv of [4, 7]) { await go({ item: true, level: lv, track: 'twin' }); r = await look(4500); say('아이템전에서도 그대로 (봇 실력 ' + lv + ')', !r.n && r.ups.boost > 3, r); }
    const it = { use: 0, miss: [], late: [] }; for (const lv of [0, 7]) { await go({ item: true, level: lv, laps: 9 }); const q = await run(() => { const L = window.__log, miss = [], late = []; let n = 0, two = 0; for (let k = 0; k < 6000; k++) { const had = L.use.length; window.__adv(16.7); if (L.use.length > had) { const u = L.use[L.use.length - 1]; n++; window.__adv(16.7); window.__adv(16.7); const s = window.__lit(); if (s.item2) two++; if (!s.boost && !s.item2) miss.push(u); if (u[0] === 'boost' && !(L.boost - u[2] < 100 && L.boost >= u[2])) late.push([u, L.boost]); } } return { n, two, miss, late }; }); it.use += q.n; it.miss.push(...q.miss); it.late.push(...q.late); }
    say('아이템전: 쓴 아이템의 버튼이 켜짐', it.use > 5 && !it.miss.length, it); say('아이템전: 부스터 아이템은 누르자마자 나감', !it.late.length, it.late);
    await go({ track: 'drill' }); r = await look(900); say('기술 연습장 구경에서도 켜짐', !r.n && r.ups.R > 0, r); await shot('drill');
    await go(); await look(300); await run(() => window.__game.reset()); await look(2); say('봇이 복귀하면 복귀 버튼이 켜짐', await run(() => window.__lit().reset));
  }
  if (!touch) { // 좁은 창: 키보드 안내 줄이 버튼 밑으로 안 들어감 · 첫 판이 아이템전이었어도 스피드전의 안내로
    const p2 = await B.open({ w, h }); await p2.evaluate(inPage); const over = [];
    for (const o of [[true, true], [false, true], [true, false], [false, false]]) { const item = o.join(); await p2.evaluate(([item, watch]) => { window.__go({ item, track: 'blue' }, watch); for (let k = 0; k < 20; k++) window.__adv(16.7); }, o); for (const [a, b] of [[1280, 720], [1261, 720], [1100, 700], [1024, 768], [910, 600], [800, 600]]) { await p2.setViewportSize({ width: a, height: b }); const q = await p2.evaluate(() => { window.dispatchEvent(new Event('resize')); window.__adv(16.7); const R = (e) => e.getBoundingClientRect(), k = document.querySelector('#game .keys'), a = R(k); if (!a.width) return 0; return Math.max(...[...document.querySelectorAll('#game .btn')].map((e) => { const b = R(e); return Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); })); }); if (q > 1) over.push([item, a, b, q]); } await p2.setViewportSize({ width: w, height: h }); }
    say('창 크기를 바꿔도 키보드 안내 줄이 버튼과 안 겹침', !over.length, over); const tx = await p2.evaluate(() => document.querySelector('#game .keys').textContent); say('첫 판이 아이템전이어도 스피드전 안내로 돌아옴', /Space\s부스터/.test(tx) && !/둘째/.test(tx), tx); await p2.context().close();
  }
  await go({ bots: 0 }, false); r = await run(() => { for (let k = 0; k < 400; k++) window.__adv(16.7); const s = Object.values(window.__lit()).some(Boolean), g = document.getElementById('game'), el = document.querySelector('#game .bR'); el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, bubbles: true, cancelable: true })); window.__adv(16.7); const on = el.classList.contains('on') && window.__game.debug().inp.steer === 1; window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5 })); window.__adv(16.7); return { s, cls: g.classList.contains('replay'), kbd: window.__caps().length, on, off: window.__game.debug().inp.steer === 0 && !el.classList.contains('on') }; });
  say('내가 달릴 때는 예전 그대로 (저절로 안 켜지고, 누르면 먹음)', !r.s && !r.cls && !r.kbd && r.on && r.off, r);
  const errs = page.errors.filter((e) => !/GPU stall/.test(e)); say('오류 없음', !errs.length, errs.slice(0, 3)); await page.context().close();
}
(async () => { await Promise.all(SIZES.map((z, i) => check(z, i === 0).catch((e) => ok(z[0] + ': 끝까지 돎', false, String(e.stack || e).slice(0, 500))))); await B.close(); console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0); })();
