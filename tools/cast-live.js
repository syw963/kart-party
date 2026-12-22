// 큰 화면 3D 중계를 진짜 서버 + 진짜 메인 화면(헤드리스 크로미움, 진짜 시계)으로 확인 (봇만 달림. 카메라가 가리지 않는지는 cast-check.js가 봄)
//   PART=1 node tools/cast-live.js [사진 폴더]     맵 밴 → 경기 → V 키로 끄고 켜기 → 대기실, 랜덤으로 이어 하기 (40초쯤)
//   PART=2 …                                      한 바퀴 → 결과의 다시 보기 (1분쯤)
//   PART=3 …                                      느린 컴퓨터인 척 → 가벼운 그래픽 → 지도로 저절로 바뀌는지 (40초쯤)
'use strict';
const { spawn } = require('child_process'), os = require('os'), path = require('path'), { chromium } = require('playwright');
const dir = process.argv[2] || '', PART = Number(process.env.PART) || 1, SLOW = PART === 3, PORT = 3940 + PART, wait = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (x != null ? ' — ' + x : '')); };
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), HUB_URL: '', PICK_MS: '1200', DRAW_MS: '2600', GRACE_SEC: '6', DATA_DIR: path.join(os.tmpdir(), 'kart-cast-live-' + PORT) }, stdio: 'ignore' }); process.on('exit', () => srv.kill()); await wait(900);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader|fallback/i.test(m.text()))) errs.push(m.text()); });
  if (!SLOW) await page.addInitScript(() => { window.__castForce = true; }); // (그래픽 카드가 없는 시험 컴퓨터라 느림: 저절로 꺼지지 않게)
  await page.goto('http://127.0.0.1:' + PORT + '/host'); await page.waitForFunction(() => window.__cast && window.__host.snap());
  const send = (m) => page.evaluate((q) => window.__host.send(q), m), get = () => page.evaluate(() => { const s = window.__host.snap(), c = window.__cast.state(), d = window.__cast.debug(); return { phase: s.phase, track: s.track, ...c, light: d.light, reel: d.reel ? { i: d.reel.i, n: d.reel.list && d.reel.list.length } : null, big: document.getElementById('map').clientWidth > 300, go: s.goAt - s.now }; });
  const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await get(); if (f(s)) return Date.now() - t; await wait(60); } return -1; }, shot = async (n) => { if (dir) await page.screenshot({ path: path.join(dir, n + '.png') }); };
  await send({ t: 'bots', n: 6 }); await send({ t: 'laps', n: 1 }); let s = await get();
  if (SLOW) { // 화면 하나를 그리는 데 0.12초씩 걸리는 척
    await send({ t: 'track', id: 'rally' }); await page.waitForFunction(() => window.__cast.debug().stage.renderer); await page.evaluate(() => { const r = window.__cast.debug().stage.renderer, f = r.render; r.render = function (a, b) { const t = performance.now(); f.call(r, a, b); while (performance.now() - t < 120); }; });
    await page.waitForFunction(() => window.__cast.debug().stage.ready('rally', false), null, { timeout: 60000 }); await send({ t: 'start' }); ok(await until((q) => q.shown, 9000) >= 0, '3D로 시작'); const a = await until((q) => q.light, 25000); ok(a >= 0, '느리면 가벼운 그래픽으로 바뀜', (a / 1000).toFixed(1) + '초 뒤');
    const b = await until((q) => !q.on && q.big, 60000); ok(b >= 0, '그래도 느리면 지도로', (b / 1000).toFixed(1) + '초 뒤, 버튼: ' + await page.textContent('#castbtn')); await shot('slow'); ok(await page.evaluate(() => localStorage.getItem('kp_cast')) == null, '저절로 꺼진 것은 저장하지 않음 (다음에 켜면 다시 3D)');
  } else if (PART === 1) {
    ok(!s.shown && s.on, '대기실: 중계는 켜져 있고 화면은 대기실'); await send({ t: 'start' }); ok(await until((q) => q.phase === 'race', 9000) >= 0, '맵 밴 → 추첨 → 경기'); const a = await until((q) => q.shown, 20000); s = await get(); ok(a >= 0, '3D가 나옴', '경기 화면이 뜨고 ' + a + 'ms 뒤, 출발까지 ' + Math.round(s.go - a) + 'ms, ' + s.track); await wait(1500); await shot('race');
    await page.keyboard.press('v'); await wait(300); s = await get(); ok(!s.on && !s.shown && s.big, 'V: 지도로 크게'); await shot('map'); await page.keyboard.press('v'); ok(await until((q) => q.shown && !q.big, 3000) >= 0, 'V 한 번 더: 다시 3D'); ok(await page.evaluate(() => { const o = window.__cast.state().order; return !!o && o.length === 6; }), '순위를 알고 있음');
    await send({ t: 'lobby' }); await wait(400); s = await get(); ok(s.phase === 'lobby' && !s.shown, '대기실로'); await shot('lobby');
    // 랜덤으로 이어 하기: 폰 하나가 나가면 경기가 끝나는 것을 써서 바로 결과 화면으로 감
    await send({ t: 'bots', n: 0 }); await send({ t: 'set', k: 'random', v: true }); const url = 'http://127.0.0.1:' + PORT + '/', phone = await (await browser.newContext({ viewport: { width: 400, height: 200 } })).newPage(); await phone.goto(url); await phone.fill('#name', '지우'); await phone.click('#go'); await wait(3500);
    await send({ t: 'start' }); ok(await until((q) => q.shown, 20000) >= 0, '랜덤 코스로 경기'); const old = (await get()).track; await wait(5500); await phone.goto('about:blank'); await wait(200); await phone.goto(url); ok(await until((q) => q.phase === 'result', 15000) >= 0, '결과 화면'); await wait(1500);
    await send({ t: 'start' }); ok(await until((q) => q.phase === 'race' && q.track !== old, 5000) >= 0, '결과에서 바로 다음 판', old + ' → ' + (await get()).track); s = await get(); const b = await until((q) => q.shown, 40000); ok(b >= 0, '다음 코스도 3D', b + 'ms 뒤 (그동안은 지도), 출발까지 ' + Math.round(s.go - b) + 'ms'); await wait(600); await shot('next');
  } else {
    await send({ t: 'track', id: 'blue' }); await send({ t: 'laps', n: 1 }); await wait(300); await send({ t: 'start' }); ok(await until((q) => q.shown, 25000) >= 0, '직접 고른 코스로 경기');
    ok(await until((q) => q.phase === 'result', 200000) >= 0, '경기 끝'); const r = await until((q) => q.reel && q.reel.i >= 0, 20000); s = await get(); ok(r >= 0 && s.reel.n > 0, '다시 보기', s.reel && s.reel.n + '장면, ' + r + 'ms 뒤'); await wait(2500); await shot('replay');
  }
  ok(!errs.length, '오류 없음', [...new Set(errs)].slice(0, 4).join(' / ') || null); await browser.close(); srv.kill(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
