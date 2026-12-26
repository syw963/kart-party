// 순간 부스터의 작은 불꽃 버튼과 큰 부스터 버튼이 서로 제 할 일만 하는지 검사 (헤드리스 크로미움, 20초쯤)
//   node tools/instant-check.js          계산만 볼 때는: node tools/instant-check.js step
// 계산: 누름에 stock 표시가 없으면(봇 · 예전 기록) 예전과 같고, 있으면(큰 버튼) 모아 둔 부스터부터 · 일찍 눌러도 안 놓침
// 화면: 불꽃 버튼 · ↑ · W, 큰 버튼, 꺼져 있을 때, 공중, 아이템전, 타임어택에 적히는 숫자
'use strict';
const Track = require('../public/track.js'), Kart = require('../public/kart.js'), Attack = require('../public/attack.js'), P = Kart.P; let bad = 0;
const ok = (m, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
{
  const T = Track.build('blue'), at = Track.posAt(T, 60, 0), car = (o) => { const c = Kart.create(at.x, at.z, at.yaw), i = Kart.newInput(); i.go = true; c.vx = Math.sin(at.yaw) * 28; c.vz = Math.cos(at.yaw) * 28; for (let k = 0; k < 30; k++) Kart.step(c, i, T); c.ev = 0; Object.assign(c, o); return [c, i]; };
  const tap = (o, key) => { const [c, i] = car(o); Object.assign(i, key); Kart.step(c, i, T); return { inst: c.ibs > 0, b: c.boosters, on: c.boostT > 0, open: c.ibT > 0, ev: c.ev, left: i.boost || i.stock }; }, W = { ibT: P.IB_WIN, ibP: 1 };
  let r = tap({ ...W, boosters: 1 }, { boost: true }); ok('표시 없는 누름: 예전처럼 순간 부스터부터 (부스터는 그대로)', r.inst && r.b === 1 && !r.on, r);
  r = tap({ ...W, boosters: 1 }, { boost: true, stock: true }); ok('큰 버튼: 모아 둔 부스터부터, 순간 부스터는 꺼짐', !r.inst && r.b === 0 && r.on && !r.open, r);
  r = tap({ ...W, boosters: 0 }, { boost: true, stock: true }); ok('큰 버튼: 모아 둔 것이 없으면 순간 부스터', r.inst && r.b === 0 && !r.on, r);
  r = tap({ ...W, boosters: 0, inf: 1 }, { boost: true, stock: true }); ok('큰 버튼: 무한 부스터면 늘 부스터', !r.inst && r.on, r);
  const slide = (key, opp = 1) => { const [c, i] = car({}); let k = 0; for (; k < 90; k++) { i.steer = 1; i.drift = true; Kart.step(c, i, T); } i.steer = 0; i.drift = false; for (; k < 400 && !(c.dd && c.ibArm); k++) Kart.step(c, i, T); c.boosters = 0; c.pay = 1; Object.assign(i, key); Kart.step(c, i, T); const early = !!(c.ev & 32768); for (let n = 0; n < 600 && c.dd; n++) { i.steer = opp ? -1 : 0; c.pay = 1; Kart.step(c, i, T); } Kart.step(c, i, T); return { early, open: c.ibT > 0, dd: c.dd }; };
  r = slide({}); ok('깊게 누운 드리프트를 반대 방향키로 끊으면 켜짐', r.open && !r.early, r); r = slide({}, 0); ok('두 손을 떼서 저절로 풀리면 안 켜짐', !r.open && !r.dd, r);
  r = slide({ boost: true }); ok('미끄러지는 중에 일찍 누름: 알려 주기만 하고 놓치지 않음', r.early && r.open, r); r = slide({ boost: true, stock: true }); ok('미끄러지는 중에 큰 버튼: 놓치지 않음', !r.early && r.open, r);
  ok('다 읽은 누름은 꺼 둠', !tap({}, { boost: true, stock: true }).left); ok('타임어택 버튼 숫자가 서로 안 겹침', new Set(Object.values(Attack.B)).size === Object.keys(Attack.B).length && !(Attack.B.STOCK >> 7 & 3));
}
if (process.argv[2] === 'step') done(); else (async () => {
  const B = require('./browser.js'), page = await B.open({ w: 844, h: 390 }), run = (f, a) => page.evaluate(f, a);
  await run(() => {
    window.__go = (o) => { const P = window.__practice; P.lobby(); Object.assign(P.S, { track: 'blue', bots: 0, laps: 3, level: 2, item: false, ta: false }, o); P.watch(false); P.start(); const R = window.__game.debug().renderer; R.render = () => {}; for (let k = 0; k < 320; k++) window.__adv(16.7); };
    window.__open = (o) => { const m = window.__game.debug().me; Object.assign(m, { ibT: window.Kart.P.IB_WIN, ibW: 0, ibP: 1, ibs: 0, miniT: 0, boostT: 0, drift: 0, dd: 0 }, o); window.__adv(8.4); };
    window.__tap = (c) => { document.querySelector('#game .' + c).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 4, bubbles: true, cancelable: true })); window.__adv(16.7); window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 4 })); };
    window.__key = (c) => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c })); window.__adv(16.7); window.dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c })); };
    window.__see = () => { const m = window.__game.debug().me, e = document.querySelector('#game .bInst'); return { inst: m.ibs > 0, b: m.boosters, on: m.boostT > 0, open: m.ibT > 0, lit: e.classList.contains('lit'), big: document.querySelector('#game .bBoost').classList.contains('ib'), vis: getComputedStyle(e).visibility, w: e.offsetWidth, toast: document.querySelector('#game .toast').textContent }; };
  });
  await run(() => window.__go()); let r;
  r = await run(() => { window.__open({ boosters: 1 }); return window.__see(); }); ok('때가 열리면 불꽃 버튼이 켜짐 (큰 버튼은 그대로)', r.lit && !r.big && r.open, r);
  r = await run(() => { window.__tap('bInst'); return window.__see(); }); ok('불꽃 버튼: 순간 부스터, 모아 둔 부스터는 그대로, 바로 꺼짐', r.inst && r.b === 1 && !r.on && !r.lit, r);
  for (const k of ['ArrowUp', 'KeyW']) { r = await run((k) => { window.__open({ boosters: 1 }); window.__key(k); return window.__see(); }, k); ok('키보드 ' + k, r.inst && r.b === 1 && !r.on, r); }
  r = await run(() => { window.__open({ ibT: 0, boosters: 1 }); window.__tap('bInst'); return window.__see(); }); ok('꺼져 있을 때 불꽃 버튼: 아무 일도 없음 (부스터를 안 씀)', !r.inst && r.b === 1 && !r.on && !r.lit, r);
  r = await run(() => { window.__open({ boosters: 1 }); window.__tap('bBoost'); return window.__see(); }); ok('켜져 있을 때 큰 버튼: 모아 둔 부스터, 불꽃은 꺼짐', !r.inst && r.b === 0 && r.on && !r.lit, r);
  r = await run(() => { window.__open({ boosters: 0 }); window.__key('Space'); return window.__see(); }); ok('모아 둔 것이 없으면 큰 버튼(Space)도 순간 부스터', r.inst && !r.on, r);
  r = await run(() => { const m = window.__game.debug().me; window.__open({ boosters: 1 }); m.y += 0.8; m.air = 1; m.vy = 1; window.__tap('bInst'); const a = window.__see(); let n = 0; while (m.air && n++ < 200) { m.ibT = 0.3; window.__adv(8.4); } window.__adv(16.7); return { a, n, z: window.__see() }; }); ok('공중에서 누르면 땅에 닿을 때 나감', !r.a.inst && r.z.inst && r.z.b === 1 && r.n > 1, r);
  r = await run(() => { const m = window.__game.debug().me, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c })); m.boosters = 0; m.ibs = m.ibT = 0; key('keydown', 'ArrowRight'); key('keydown', 'ShiftLeft'); for (let k = 0; k < 40; k++) window.__adv(16.7); key('keyup', 'ShiftLeft'); key('keyup', 'ArrowRight'); let n = 0; while (!(m.dd && m.ibArm) && n++ < 60) window.__adv(16.7); window.__tap('bInst'); return { dd: m.dd, arm: m.ibArm, z: window.__see() }; }); ok('미끄러지는 중에 불꽃 버튼: 알려 주기만 하고 잃지 않음', r.dd && r.arm && !r.z.inst && /조금 일러요/.test(r.z.toast), r);
  for (const [n, L] of [['불꽃 → 큰 버튼', ['bInst', 'bBoost']], ['큰 버튼 → 불꽃', ['bBoost', 'bInst']]]) { r = await run((L) => { window.__open({ boosters: 1 }); L.forEach((c, k) => document.querySelector('#game .' + c).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 6 + k, bubbles: true, cancelable: true }))); window.__adv(25); window.__adv(16.7); const z = window.__see(); L.forEach((c, k) => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 6 + k }))); return z; }, L); ok('같은 화면에서 두 버튼을 다 누름 (' + n + '): 둘 다 나감', r.inst && r.on && r.b === 0, r); }
  await run(() => window.__go({ item: true })); r = await run(() => { window.__open({}); return window.__see(); }); ok('아이템전: 불꽃 버튼은 안 보이고 (크기는 잴 수 있음) 큰 버튼이 켜짐', r.vis === 'hidden' && r.w > 0 && !r.lit && r.big, r);
  r = await run(() => { window.__key('ArrowUp'); const a = window.__see().inst; window.__tap('bBoost'); return [a, window.__see()]; }); ok('아이템전: 큰 버튼으로 순간 부스터', !r[0] && r[1].inst, r);
  // 타임어택: 적히는 숫자(큰 버튼만 STOCK이 붙음)와, 다시 달릴 때 켜지는 버튼
  await run(() => { const P = window.__practice, A = window.Attack, f = A.recorder; window.__bits = []; A.recorder = (...a) => { const r = f(...a), s = r.step; r.step = (b) => { if (b & A.B.BOOST) window.__bits.push(b & (A.B.BOOST | A.B.STOCK)); return s(b); }; return r; }; P.lobby(); P.S.track = 'blue'; P.S.gh = {}; P.S.ta = true; P.ta.start({ id: 'blue' }); });
  for (let k = 0; k < 100 && !(await run(() => window.__practice.ta.active())); k++) { await run(() => window.__adv(50)); await new Promise((r) => setTimeout(r, 10)); }
  r = await run(() => { const R = window.__game.debug().renderer; R.render = () => {}; for (let k = 0; k < 330; k++) window.__adv(16.7); const go = !!window.__game.debug().inp.go, out = []; for (const c of ['bInst', 'bBoost']) { window.__open({ boosters: 1 }); window.__tap(c); out.push(window.__see()); } return { go, bits: window.__bits, a: out[0], b: out[1] }; }); ok('타임어택: 불꽃 버튼은 16, 큰 버튼은 16 + 512로 적힘', r.go && r.bits.join() === '16,528' && r.a.inst && r.b.on, r);
  r = await run(() => { const T = window.Track.build('blue'), A = window.Attack, B = A.B, go = (b) => { const R = A.recorder(T, 0, 1, 0), c = R.R.c; for (let k = 0; k < 300; k++) R.step(1); Object.assign(c, { ibT: 0.3, ibP: 1, boosters: 1 }); R.step(1 | b); return [c.ibs > 0, c.boosters]; }; return [go(B.BOOST), go(B.BOOST | B.STOCK)]; }); ok('타임어택: 표시 없는 부스터(예전 기록)는 순간 부스터부터, 있으면 모아 둔 부스터', r[0][0] && r[0][1] === 1 && !r[1][0] && r[1][1] === 0, r);
  const errs = page.errors.filter((e) => !/GPU stall/.test(e)); ok('오류 없음', !errs.length, errs.slice(0, 3)); await B.close(); done();
})().catch((e) => { console.error(e); process.exit(1); });
function done() { console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0); }
