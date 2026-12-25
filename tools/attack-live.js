// 타임어택을 진짜 화면(헤드리스 크로미움)에서 해 봄: 봇이 키보드를 누르는 것처럼 한 판 달리고 → 기록 → 다시 달리기(내 최고 · 봇 반투명) → 영상
//   node tools/attack-live.js [코스id]      SHOT=폴더: 화면 사진도 남김     SIZE=390x844: 화면 크기     STORE=1: 흉내 저장소(tools/record-store-check.js의 준비)에 올리고 받는 것까지
'use strict';
const fs = require('fs'), path = require('path'), B = require('./browser.js'), track = process.argv[2] || 'skybell', SHOT = process.env.SHOT, [w, h] = (process.env.SIZE || '844x390').split('x').map(Number), STORE = !!process.env.STORE;
let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c && x == null || x == null ? '' : ' — ' + JSON.stringify(x))); };
const emu = "window.KartRecordConfig = { project: 'demo-kart', key: 'fake', admin: '관리자', auth: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1', token: 'http://127.0.0.1:9099/securetoken.googleapis.com/v1', db: 'http://127.0.0.1:8080/v1' };";
module.exports = { emu };
// 페이지 안에서: 봇(autoDrive)이 정한 버튼을 사람처럼 -1 / 0 / 1로 눌러 줌
const driver = () => {
  const g = window.__game, K = window.Kart, inp = K.newInput(), o = { lane: 0, ib: 1, drag: 1, cut: true };
  window.__drive = (n, ms) => { // n장 그리며 운전. 끝나면(결과 화면) 멈춤
    for (let k = 0; k < n; k++) {
      const d = g.debug(), ta = window.__practice.ta; if (!ta.active() || ta.phase() === 'result') return true;
      if (d.me && d.attack && !d.attack.watch) { const s = ta.state(); if (s.R && !s.fin) { inp.go = true; inp.boost = inp.exceed = false; const T = d.T, w = T.now, z = T.t0, b = T.banGone; T.now = d.attack.now(); T.t0 = 4500; T.banGone = s.R.ban; K.autoDrive(d.me, inp, T, o); T.now = w; T.t0 = z; T.banGone = b;
        d.inp.steer = Math.abs(inp.steer) < 0.3 ? 0 : Math.sign(inp.steer); d.inp.drift = !!inp.drift; d.inp.brake = !!(inp.brake || inp.hold); if (inp.boost) d.inp.boost = true; if (inp.exceed) d.inp.exceed = true; } }
      window.__adv(typeof ms === 'number' ? ms : ms[k % ms.length]);
    }
    return false;
  };
  window.__noDraw = (v) => { const r = g.debug().renderer; if (!r.__r) r.__r = r.render; r.render = v ? () => {} : r.__r; };
};
// 흉내 저장소에 사람 셋의 기록을 넣어 두고: 순위판 → 1위 영상 → 1등과 겨루기 → 이름 정하고 올리기 → 가짜 1위 거르기
async function store() {
  const make = require('../public/records.js'), Attack = require('../public/attack.js'), Track = require('../public/track.js'), Kart = require('../public/kart.js'), cfg = new Function('window', emu + 'return window.KartRecordConfig')({}), wk = Attack.weekOf(Date.now()), trk = track + '-' + (Track.meta(track).p2p ? 1 : Track.meta(track).laps);
  for (const u of ['http://127.0.0.1:8080/emulator/v1/projects/demo-kart/databases/(default)/documents', 'http://127.0.0.1:9099/emulator/v1/projects/demo-kart/accounts']) await fetch(u, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  const box = () => { const m = {}; return { get: (k) => m[k] || null, set: (k, v) => { m[k] = v; } }; }, phys = Attack.phys(track);
  const { drive } = require('./attack-check.js'), runs = [drive(track, 1, false).run, drive(track, 0, true).run].sort((x, y) => x.ms - y.ms); // 번개가 더 빠름
  const user = async (n) => { const R = make(cfg, box()); await R.login(n, '1234'); return R; }, a = await user('번개'), b = await user('거북이'), c = await user('사기꾼'), put = async (R, r, w = [wk, null]) => { for (const q of w) await R.put(q, trk, Object.assign({ skin: 3, ver: '1.55', phys }, r)); };
  await put(a, runs[0]); await put(b, runs[1]); await put(c, Object.assign({}, runs[0], { ms: runs[0].ms - 9000, lap: runs[0].lap - 9000 })); // 사기꾼: 시간만 9초 줄임
  const page = await B.open({ w, h, files: { 'record-config.js': emu }, date: Date.now() }); await page.evaluate(driver); const real = (ms) => new Promise((r) => setTimeout(r, ms)), tick = async (n) => { for (let k = 0; k < n; k++) { await page.evaluate(() => window.__adv(40)); await real(4); } };
  const shot = async (n) => { if (SHOT) { await page.evaluate(() => window.__noDraw(false)); await tick(2); await page.screenshot({ path: path.join(SHOT, n + '.png') }); await page.evaluate(() => window.__noDraw(true)); } }, until = async (f, n = 300, arg) => { for (let k = 0; k < n; k++) { if (await page.evaluate(f, arg)) return true; await tick(3); } return false; };
  const click = (t) => page.evaluate((t) => { const L = [...document.querySelectorAll('button')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed'), e = L.reverse().find((x) => x.textContent.includes(t)); if (e) e.click(); return !!e; }, t), text = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ''; }, s);
  await page.evaluate((id) => { const S = window.__practice.S; S.track = id; document.getElementById('mta').click(); }, track);
  ok(await until(() => /번개/.test(document.getElementById('ta').innerText)), '대기실: 이번 주 1위에 번개 (사기꾼은 다시 달려 보고 거름)', await text('#ta')); await page.evaluate(() => document.getElementById('ta').scrollIntoView()); await shot('s-lobby');
  await click('이번 주 트랙 레코드'); ok(await until(() => document.querySelectorAll('.tabox .r').length >= 2), '이번 주 순위 창', await text('.tabox')); await shot('s-week'); await click('역대 트랙 레코드'); await until(() => /역대/.test(document.querySelector('.tabox h2').innerText) && document.querySelectorAll('.tabox .r').length >= 2); ok(/ver 1.55/.test(await text('.tabox')), '역대 창: 날짜와 ver', await text('.tabox')); await shot('s-all');
  await click('▶ 1위 영상'); ok(await until(() => window.__practice.ta.active()), '순위 창에서 1위 영상 켜기'); await tick(5); await page.evaluate(() => window.__noDraw(true)); for (let k = 0; k < 100; k++) if (await page.evaluate(() => window.__drive(240, 16.7))) break;
  const f = await page.evaluate(() => { const s = window.__practice.ta.state(); return { phase: s.phase, loose: s.G.loose, ms: s.film.ms }; }); ok(f.phase === 'result' && !f.loose && f.ms === runs[0].ms, '영상이 끝까지 똑같이', f); await shot('s-filmend');
  await click('이 기록과 겨루기'); await until(() => window.__practice.ta.state().film === null && window.__practice.ta.active()); await tick(5); let g = null; for (let k = 0; k < 100; k++) { if (await page.evaluate(() => window.__drive(240, 16.7))) break; if (k === 0) { const near = () => page.evaluate(() => { const d = window.__game.debug(), o = [...d.others.values()][0]; return o && o.p.t >= 0 ? Math.hypot(o.p.dx - d.me.x, o.p.dz - d.me.z) : 0; }); for (let q = 0; q < 200 && (await near()) < 7; q++) await page.evaluate(() => window.__drive(6, 16.7)); await shot('s-near'); } if (k === 5) { g = await page.evaluate(() => [window.__practice.ta.state().ghosts.map((x) => x.name), document.querySelector('#game .gap').textContent]); await shot('s-ghost'); } }
  ok(g && /번개/.test(g[0][0]) && /1등보다/.test(g[1]), '1등을 반투명으로 두고 겨룸', g); await until(() => /이름을 정하면/.test(document.querySelector('#game .result').innerText)); await shot('s-result'); ok(await click('이름 정하기'), '결과에서 이름 정하기', await text('#game .result .box')); await tick(2); await shot('s-name');
  await page.evaluate(() => { const [a, p] = document.querySelectorAll('.tabox input'); a.value = '번개'; p.value = '0000'; document.querySelector('.tabox form').requestSubmit(); }); ok(await until(() => /비밀번호가 달라요/.test(document.querySelector('.tabox .bad').textContent)), '남의 이름은 못 씀'); await shot('s-name2');
  await page.evaluate(() => { const [a, p] = document.querySelectorAll('.tabox input'); a.value = '새사람'; p.value = '0000'; document.querySelector('.tabox form').requestSubmit(); }); ok(await until(() => /이번 주 \d+위/.test(document.querySelector('#game .result').innerText)), '이름을 정하자 순위에 올라감', await text('#game .result .box')); await shot('s-result2');
  const t = await make(cfg, box()).top(wk, trk); ok(t.some((e) => e.name === '새사람'), '저장소에 들어감', t.map((e) => [e.name, e.ms])); await click('트랙 레코드'); await until(() => /새사람/.test(document.querySelector('.tabox') ? document.querySelector('.tabox').innerText : '')); await shot('s-week2');
  await page.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); }); ok(await page.evaluate(() => !document.querySelector('.tabox') && window.__practice.ta.active()), 'Esc는 창만 닫음');
  // 있던 이름으로 들어가면 이름 없이 낸 기록을 올릴지 물어봄 · 상대 기록을 기다리는 동안 다른 코스를 누르면 안 떠남
  await page.evaluate(() => { window.Records.logout(); window.__practice.lobby(); }); await page.evaluate(([k, r]) => localStorage.setItem('kp-practice-ta//a/' + k, JSON.stringify(r)), [trk, Object.assign({ skin: 0, ver: '1.55', phys, at: Date.now() }, runs[1])]); await tick(20);
  await click('이름 정하기'); await page.evaluate(() => { const [a, p] = document.querySelectorAll('.tabox input'); a.value = '거북이'; p.value = '1234'; document.querySelector('.tabox form').requestSubmit(); }); ok(await until(() => /이름 없이 낸 기록이 1개/.test((document.querySelector('.tabox') || {}).innerText || '')), '이름 없이 낸 기록은 물어보고 올림'); await shot('s-ask');
  await click('그냥 두기'); await tick(10); ok(await page.evaluate((k) => !!localStorage.getItem('kp-practice-ta//a/' + k), trk), '그냥 두면 그대로 남음');
  await page.evaluate(() => { const g = window.Records.top; window.Records.top = (...a) => new Promise((r) => setTimeout(() => r(g(...a)), 2500)); window.__practice.S.track = 'blue'; window.__practice.start(); }); await tick(10); const say = await page.evaluate(() => document.getElementById('go').textContent);
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /눈꽃/.test(b.textContent)).click()); await tick(200); ok(/받는 중/.test(say) && await page.evaluate(() => !window.__practice.ta.active()), '상대 기록을 기다리는 동안 다른 코스를 누르면 안 떠남', say);
  const errs = page.errors.filter((e) => !/GPU stall|Failed to load resource|기록을 거름/.test(e)); ok(!errs.length, '오류 없음', errs.slice(0, 5)); await B.close(); console.log(bad ? `✗ ${bad}개 틀림` : '모두 맞음'); process.exit(bad ? 1 : 0);
}
(async () => {
  if (require.main !== module) return;
  if (STORE) return store();
  const page = await B.open({ w, h }); const tick = async (ms, st = 50) => { for (let k = 0; k < ms; k += st) { await page.evaluate((d) => window.__adv(d), st); await new Promise((r) => setTimeout(r, 0)); } }, real = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (n) => { if (SHOT) { await page.evaluate(() => { window.__noDraw(false); }); await tick(34, 17); await page.screenshot({ path: path.join(SHOT, n + '.png') }); await page.evaluate(() => window.__noDraw(true)); } };
  const st = () => page.evaluate(() => { const s = window.__practice.ta.state(); return { on: s.on, phase: s.phase, n: s.R && s.R.n, sp: s.R && s.R.sp.length, fin: s.fin && s.fin.ms, lap: s.fin && s.fin.lap, d: s.fin && s.fin.d ? s.fin.d.length : 0, lost: s.lost, ghosts: s.ghosts.map((g) => [g.name, g.done]), text: document.querySelector('#game .result .box').innerText, gap: document.querySelector('#game .gap').textContent, time: document.querySelector('#game .time').textContent }; });
  await page.evaluate(driver);
  await page.evaluate((id) => { const S = window.__practice.S; S.track = id; document.getElementById('mta').click(); }, track); await tick(600); await real(300); await tick(200); await shot('lobby');
  const go = async (what) => { await page.evaluate((w) => { if (w === 'again') window.__practice.ta.again(); else window.__practice.start(); }, what); for (let k = 0; k < 200 && !(await page.evaluate(() => window.__practice.ta.active())); k++) { await tick(50); await real(10); } await page.evaluate(() => window.__noDraw(true)); };
  const lap = async (ms, mid) => { for (let k = 0, did = 0; k < 400; k++) { if (await page.evaluate(([n, ms]) => window.__drive(n, ms), [240, ms])) break; if (mid && !did && k === 6) { did = 1; await mid(); } } };
  await go(); await tick(1500); await shot('count'); let s = await st(); ok(s.on && s.n == null && s.time === '0:00.00', '출발 신호 전에는 시간이 안 감', s.time);
  await lap(1000 / 60, () => shot('run')); s = await st(); ok(s.fin > 20000 && s.phase === 'result' && s.d > 1000, '완주하고 결과가 뜸', { ms: s.fin, lap: s.lap, KB: s.d / 1024, text: s.text }); const first = s.fin; await real(1500); await tick(300); await shot('result');
  const v = await page.evaluate((id) => { const f = window.__practice.ta.state().fin, T = window.Track.build(id); return window.Attack.verify(T, f, true); }, track); ok(v.ok, '적은 것을 다시 달리면 똑같음', v);
  // 반투명 상대와 다시. 화면 간격이 들쭉날쭉하고 한 번 크게 멈춰도
  await page.evaluate(() => { const S = window.__practice.S; S.gh.mine = S.gh.bot = true; S.level = 3; }); await go('again'); let mid; await lap([11, 23, 16.7, 40, 8, 700, 16.7, 16.7].concat(Array(400).fill(16.7)), async () => { mid = await page.evaluate(() => { const d = window.__game.debug(); return [...d.others.values()].map((o) => ({ name: o.name, t: o.p.t, far: Math.hypot(o.p.dx - d.me.x, o.p.dz - d.me.z), op: o.kart.op })); }); await shot('ghost'); });
  s = await st(); ok(mid && mid.length === 2 && mid.every((g) => Number.isFinite(g.far)), '반투명 상대 둘이 같이 달림', mid); ok(s.fin > 20000 && s.lost > 400, '멈춘 시간은 기록에 더함', { ms: s.fin, lost: s.lost }); const v2 = await page.evaluate((id) => window.Attack.verify(window.Track.build(id), window.__practice.ta.state().fin, true), track); ok(v2.ok, '들쭉날쭉한 화면에서 달린 것도 똑같이 다시 달려짐', v2);
  // 영상
  await page.evaluate((id) => { const ta = window.__practice.ta, f = JSON.parse(localStorage.getItem('kp-practice-ta//a/' + id + '-' + (window.Track.meta(id).p2p ? 1 : window.Track.meta(id).laps))); ta.start({ id, film: { wk: null, title: '역대 1위', name: '시험', skin: 1, ms: f.ms, run: f, same: true } }); }, track).catch((e) => ok(false, '영상 켜기', String(e))); for (let k = 0; k < 100 && !(await page.evaluate(() => !!window.__practice.ta.state().film)); k++) { await tick(50); await real(5); }
  await page.evaluate(() => window.__noDraw(true)); let lit = null; await lap(1000 / 60, async () => { lit = await page.evaluate(() => { const seen = {}; for (let k = 0; k < 600; k++) { window.__adv(16.7); for (const c of ['bL', 'bR', 'bDrift', 'bBoost']) if (document.querySelector('#game .' + c).classList.contains('on')) seen[c] = 1; } const s = window.__practice.ta.state(); return { seen, loose: s.G.loose, off: s.G.off }; }); await shot('film'); });
  s = await st(); ok(lit && !lit.loose && Object.keys(lit.seen).length >= 2, '영상: 버튼이 켜지고 똑같이 달림', lit); ok(s.phase === 'result', '영상이 끝나면 다시 보기 · 겨루기', s.text); await tick(300); await shot('filmend');
  const errs = page.errors.filter((e) => !/GPU stall|Failed to load resource/.test(e)); ok(!errs.length, '오류 없음', errs.slice(0, 5)); await B.close(); console.log(bad ? `✗ ${bad}개 틀림` : '모두 맞음'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
