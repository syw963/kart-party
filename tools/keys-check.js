// 봇 주행 구경에서 봇이 누르는 버튼이 그대로 켜지는지 검사 (25초쯤)
//   node tools/keys-check.js [사진 폴더]      폰 · 컴퓨터에서 매 화면: 봇이 정한 누름과 켜진 버튼이 같은지 + 내가 누르는 것은 안 먹는지 + 구경이 아니면 안 켜지는지
'use strict';
const path = require('path'), B = require('./browser.js'), DIR = process.argv[2] || ''; let bad = 0;
const ok = (m, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
const inPage = () => {
  const cl = { L: 'bL', R: 'bR', drift: 'bDrift', brake: 'bBrake', boost: 'bBoost', ex: 'bExceed', item2: 'bItem2', reset: 'bReset' }, el = {}, q = (s) => document.querySelector('#game ' + s); window.__log = null;
  window.__go = (o, watch) => { const P = window.__practice, g = window.__game; P.lobby(); Object.assign(P.S, { track: 'blue', bots: 3, laps: 9, level: 7, item: false, bump: true, line: false }, o); P.watch(watch); P.start(); const R = g.debug().renderer; if (!window.__R) { window.__R = R.render.bind(R); R.render = () => {}; } for (const k in cl) el[k] = q('.' + cl[k]);
    const api = g.debug().api, L = window.__log = { use: [] }, send = api.send, t = () => performance.now(); if (!api.auto) return; const { before, after } = api.auto;
    api.auto.before = (c, inp, T) => { L.wild = inp.boost || inp.exceed; before(c, inp, T); L.steer = inp.steer; L.drift = inp.drift; L.brake = inp.brake; }; // (봇이 정한 그대로)
    api.auto.after = (c, inp, T) => { if (c.ev & 1) L.boost = t(); if (c.ev & (4096 | 32768)) L.ib = t(); if (c.ev & 65536) L.ex = t(); after(c, inp, T); }; api.send = (m) => { if (m.t === 'use') L.use.push([m.k, m.i, t()]); return send(m); }; };
  window.__lit = () => { const o = {}; for (const k in el) o[k] = el[k].classList.contains('on'); return o; };
  // n장: 켜진 것이 봇의 누름과 다른 장면, 버튼마다 켜진 장면 수 · 켜진 횟수
  window.__watch = (n, ms, until) => { const g = window.__game, L = window.__log, off = [], cnt = {}, ups = {}; let was = {}, k = 0; for (; k < n; k++) { window.__adv(ms); const d = g.debug(), s = window.__lit(), t = performance.now(); if (!d.inp.go) { if (d.finished) break; continue; }
      const w = { L: L.steer < -0.3, R: L.steer > 0.3, drift: !!L.drift, brake: !!L.brake }; for (const b in w) if (w[b] !== s[b]) off.push([k, b, w[b]]); if (s.ex !== t - (L.ex || -1e9) < 180) off.push([k, 'ex', s.ex]);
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
  for (const b of ['drift', 'boost', 'ex', 'R']) { r = await look(6000, 16.7, b); say(b + ': 누를 때 켜짐', !r.n && r.cnt[b] === 1, r); await shot(b); }
  if (touch) say('버튼에 손이 안 닿음 (전체화면 버튼만 눌림)', await run(() => [...document.querySelectorAll('#game .btn')].every((e) => (getComputedStyle(e).pointerEvents === 'none') === !e.classList.contains('bFull'))));
  else {
    const c = await run(() => { let bad = 0; const M = { '←': 'L', '→': 'R', Shift: 'drift', Space: 'boost', V: 'ex', '↓': 'brake', R: 'reset' }; for (let k = 0; k < 900; k++) { window.__adv(16.7); const s = window.__lit(), q = window.__caps(); if (q.length !== 7 || q.some(([t, v]) => s[M[t]] !== v)) bad++; } return { bad, q: window.__caps() }; }); say('키보드 안내 줄의 키도 같이 켜짐', !c.bad, c);
    const twin = async (keys) => { await go({ bots: 0 }); return run((keys) => { const g = window.__game, out = []; let wild = 0; for (let k = 0; k < 900; k++) { if (keys && k % 7 === 0) for (const c of ['ArrowLeft', 'KeyD', 'ShiftLeft', 'ArrowDown', 'Space', 'KeyV', 'KeyC', 'KeyR']) for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c })); window.__adv(16.7); if (window.__log.wild) wild++; } const m = g.debug().me; out.push(m.ex, m.boosters, Math.hypot(m.vx, m.vz) > 5); return { out, wild }; }, keys); };
    const b = await twin(true); say('내가 키를 눌러도 봇의 차에 안 먹음', b.out[2], b); await run(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' })); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' })); });
  }
  if (full) {
    r = await look(400, 50); await go(); r = await look(500, 50); say('초당 20장이어도 그대로', r.k > 300 && !r.n && r.ups.R > 5, r);
    for (const lv of [0, 3]) { await go({ level: lv }); r = await look(2400); say('봇 실력 ' + lv + '도 그대로', !r.n && r.ups.R > 5, r); }
    // 아이템전: 봇이 쓴 칸의 버튼이 켜지고, 부스터 아이템은 누르자마자 나감
    const it = { use: 0, miss: [], late: [] }; for (const lv of [0, 7]) { await go({ item: true, level: lv, laps: 9 }); const q = await run(() => { const L = window.__log, miss = [], late = []; let n = 0, two = 0; for (let k = 0; k < 6000; k++) { const had = L.use.length; window.__adv(16.7); if (L.use.length > had) { const u = L.use[L.use.length - 1]; n++; window.__adv(16.7); window.__adv(16.7); const s = window.__lit(); if (s.item2) two++; if (!s.boost && !s.item2) miss.push(u); if (u[0] === 'boost' && !(L.boost - u[2] < 100 && L.boost >= u[2])) late.push([u, L.boost]); } } return { n, two, miss, late }; }); it.use += q.n; it.miss.push(...q.miss); it.late.push(...q.late); }
    say('아이템전: 쓴 아이템의 버튼이 켜짐', it.use > 5 && !it.miss.length, it); say('아이템전: 부스터 아이템은 누르자마자 나감', !it.late.length, it.late);
    await go({ track: 'drill' }); r = await look(900); say('기술 연습장 구경에서도 켜짐', !r.n && r.ups.R > 0, r); await shot('drill');
    await go(); await look(300); await run(() => window.__game.reset()); await look(2); say('봇이 복귀하면 복귀 버튼이 켜짐', await run(() => window.__lit().reset));
  }
  await go({ bots: 0 }, false); r = await run(() => { for (let k = 0; k < 400; k++) window.__adv(16.7); const s = Object.values(window.__lit()).some(Boolean), g = document.getElementById('game'), el = document.querySelector('#game .bR'); el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, bubbles: true, cancelable: true })); window.__adv(16.7); const on = el.classList.contains('on') && window.__game.debug().inp.steer === 1; window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5 })); window.__adv(16.7); return { s, cls: g.classList.contains('replay'), kbd: window.__caps().length, on, off: window.__game.debug().inp.steer === 0 && !el.classList.contains('on') }; });
  say('내가 달릴 때는 예전 그대로 (저절로 안 켜지고, 누르면 먹음)', !r.s && !r.cls && !r.kbd && r.on && r.off, r);
  const errs = page.errors.filter((e) => !/GPU stall/.test(e)); say('오류 없음', !errs.length, errs.slice(0, 3)); await page.context().close();
}
(async () => { await Promise.all(SIZES.map((z, i) => check(z, i === 0).catch((e) => ok(z[0] + ': 끝까지 돎', false, String(e.stack || e).slice(0, 500))))); await B.close(); console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0); })();
