// 준비 → 저절로 시작 → 맵 밴 → 추첨 → 경기 → 결과 → 다음 판까지를 진짜 서버 + 진짜 화면(메인 화면 1 · 폰 3, 헤드리스 크로미움)으로 돌려 봄
//   node tools/pick-live.js [사진 폴더]     (PART=1: 맵 밴부터 출발까지 · 직접 고르기, PART=2: 결과 화면에서 다음 판으로, PART=3: 코스 랜덤으로 결과 화면에서 다음 판으로. 저마다 40초 안쪽)
//   폰 1은 세로, 폰 2는 가로, 폰 3은 작은 세로 폰. 경기는 끝까지 달리지 않음: 폰 셋이 한꺼번에 끊기면 서버가 경기를 끝내는 것을 써서 결과 화면으로 감
const { spawn } = require('child_process'), path = require('path'), { chromium } = require('playwright');
const dir = process.argv[2] || '', part = Number(process.env.PART) || 0, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const srvs = [], ok = (c, m, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (x != null ? ' — ' + x : '')); };
async function room(port, env, bots) { // 서버 하나 + 메인 화면 + 폰 셋
  const url = 'http://127.0.0.1:' + port, srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), HUB_URL: '', DATA_DIR: require('os').tmpdir() + '/kart-pick-live-' + port, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  srvs.push(srv); let log = ''; srv.stdout.on('data', (b) => { log += b; }); srv.stderr.on('data', (b) => { log += b; }); await wait(900);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [], phones = [];
  const open = async (p, o) => { const c = await browser.newContext(o), g = await c.newPage(); g.setDefaultTimeout(6000); g.on('pageerror', (e) => errs.push(p + ': ' + e.message)); await g.goto(url + p); return g; };
  const host = await open('/host', { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const join = async (name, w, h) => { const p = await open('/', { viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await wait(250); await p.fill('#name', name); await p.tap('#go'); return p; };
  for (const [name, w, h] of [['지우', 390, 844], ['민수', 844, 390], ['하늘', 320, 568]]) phones.push(await join(name, w, h));
  await host.evaluate((n) => { window.__host.send({ t: 'bots', n }); }, bots); await wait(900);
  const snap = () => host.evaluate(() => window.__host.snap()), phase = async () => (await snap()).phase;
  const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await wait(40); } return -1; };
  const end = async () => { const se = log.split('\n').filter((l) => /오류|Error/.test(l)); console.log(log.split('\n').filter((l) => /맵 밴|경기/.test(l)).join('\n')); ok(!errs.length && !se.length, '오류 없음', errs.concat(se).join(' / ') || null); await browser.close(); srv.kill(); };
  return { url, host, phones, join, snap, phase, until, end, shot: async (g, n) => { if (dir) await g.screenshot({ path: dir + '/' + n + '.png' }); } };
}
async function one() {
  const { host, phones, snap, phase, until, shot, end } = await room(3931, {}, 2);
  let s = await snap(); const fresh = s.tracks.filter((t) => t.fresh).map((t) => t.id);
  ok(s.settings.veto && s.cand.length === 10 && s.cand[9] === '*' && new Set(s.cand).size === 10, '후보 10개 (기타 랜덤 1개 포함, 겹침 없음)', s.cand.join(' '));
  await shot(host, 'lobby-host'); for (let i = 0; i < 3; i++) await shot(phones[i], 'lobby-phone' + (i + 1));
  await phones[0].tap('#ready'); await phones[1].tap('#ready'); await wait(700); ok(await phase() === 'lobby', '2/3명 준비: 아직 시작 안 함'); await shot(host, 'ready-host'); await shot(phones[0], 'ready-phone1');
  await phones[2].tap('#ready'); const t0 = await until(async () => await phase() === 'pick', 2000); ok(t0 >= 0, '셋 모두 준비: 저절로 맵 밴 시작', t0 + 'ms');
  await wait(300); const tap = (p, i) => p.locator('#scr-pick .pv-t').nth(i).tap();
  await tap(phones[0], 0); await tap(phones[1], 2); await tap(phones[2], 2); await wait(150); s = await snap(); ok(s.pick.out.join() === '0,2', '빠진 맵', s.pick.out.join());
  await tap(phones[2], 4); await tap(phones[1], 9); if (fresh.includes(s.cand[8])) await tap(phones[1], 8); await wait(200); s = await snap(); ok(s.pick.out.join() === '0,2,4', '바꿔 고르기 · 기타 랜덤과 신맵은 안 빠짐', s.pick.out.join());
  await shot(host, 'pick-host'); for (let i = 0; i < 3; i++) await shot(phones[i], 'pick-phone' + (i + 1));
  await until(async () => (await snap()).pick.win != null, 6000); s = await snap(); const took = s.pick.endAt - s.pick.at, win = s.pick.win, real = s.pick.real; ok(took === 5000 && !s.pick.out.includes(win), '5초 뒤 추첨, 안 빠진 맵이 뽑힘', s.cand[win] + ' → ' + real);
  await wait(900); await shot(host, 'draw-host'); await shot(phones[0], 'draw-phone1'); await wait(1300); await shot(host, 'won-host'); for (let i = 0; i < 3; i++) await shot(phones[i], 'won-phone' + (i + 1));
  const hot = await Promise.all([host, ...phones].map((g) => g.evaluate(() => { const e = [...document.querySelectorAll('.pv .pv-t')]; return e.findIndex((x) => x.classList.contains('hot')); }))); ok(hot.every((x) => x === win), '불빛이 멈춘 칸이 모두 같음', hot.join());
  await until(async () => await phase() === 'race', 4000); s = await snap(); ok(s.phase === 'race' && s.track === real && s.players.every((p) => p.racing && !p.ready), '뽑힌 맵으로 경기 시작, 준비는 풀림', s.trackName + ' ' + s.laps + '바퀴');
  await wait(2500); const inGame = await Promise.all(phones.map((p) => p.evaluate(() => !!(window.__game && window.__game.debug().running)))); ok(inGame.every(Boolean), '폰 셋 모두 주행 화면'); await shot(phones[1], 'race-phone2');
  await host.click('#back'); await wait(300); s = await snap(); ok(s.phase === 'lobby' && s.cand && !s.cand.includes(real), '대기실로: 방금 한 맵은 다음 후보에 없음'); await wait(400);
  // 직접 고르기: 3초 뒤 저절로 시작, 그 사이 취소하면 멈춤
  await host.click('#cone'); await wait(300); await shot(host, 'direct-host'); for (const p of phones) await p.tap('#ready'); await wait(900); s = await snap(); ok(s.phase === 'lobby' && s.autoAt > 0, '직접 고르기: 초읽기'); await shot(host, 'auto-host');
  await phones[0].tap('#ready'); await wait(3200); s = await snap(); ok(s.phase === 'lobby' && !s.autoAt, '한 명이 취소하면 초읽기도 멈춤'); await phones[0].tap('#ready'); const t1 = await until(async () => await phase() === 'race', 5000); ok(t1 > 2500 && t1 < 3800, '다시 준비하면 3초 뒤 시작', t1 + 'ms');
  await end();
}
async function two() {
  const { url, host, phones, join, snap, phase, until, shot, end } = await room(3932, { PICK_MS: '1500', DRAW_MS: '2600', COUNT_MS: '600' }, 0);
  await host.click('#start'); ok(await until(async () => await phase() === 'race', 8000) >= 0, '준비 없이 메인 화면에서 바로 시작'); await wait(900);
  await Promise.all(phones.map((p) => p.goto('about:blank'))); await wait(100); await Promise.all(phones.map((p) => p.goto(url + '/')));
  ok(await until(async () => await phase() === 'result', 8000) >= 0, '경기 끝: 결과 화면'); await Promise.all(phones.map((p) => p.waitForSelector('#game .result.on .rdy', { state: 'visible', timeout: 25000 })));
  const late = await join('늦은사람', 390, 844); await until(async () => (await snap()).players.length === 4, 4000); let s = await snap(); ok(s.players.length === 4, '결과 화면에서도 새로 들어올 수 있음', s.players.map((p) => p.name).join());
  for (const p of phones.slice(0, 2)) await p.tap('#game .result .rdy'); await wait(400); ok(await phase() === 'result', '2/4명 준비: 결과 화면 그대로'); ok((await Promise.all(phones.map((p) => p.isVisible('#readybar')))).every((v) => !v), '결과 상자 위에 대기 화면의 준비 줄이 안 겹침'); await shot(phones[0], 'result-phone1'); await shot(phones[1], 'result-phone2'); await shot(phones[2], 'result-phone3'); await shot(host, 'result-host');
  await phones[2].tap('#game .result .rdy'); await late.tap('#ready'); const t3 = await until(async () => await phase() === 'pick', 3000); ok(t3 >= 0, '넷 모두 준비: 바로 다음 맵 밴', t3 + 'ms'); await wait(250);
  await phones[0].locator('#scr-pick .pv-t').nth(1).tap(); await wait(100); s = await snap(); ok(s.pick.out.join() === '1', '돌려 그린 맵 밴 화면(세로 폰)에서도 누른 칸이 맞음', s.pick.out.join()); await shot(phones[0], 'next-phone1'); await shot(phones[1], 'next-phone2');
  ok(await until(async () => await phase() === 'race', 8000) >= 0 && (await snap()).players.every((p) => p.racing), '넷이 다음 경기 시작'); await end();
}
async function three() {
  const { url, host, phones, snap, phase, until, end } = await room(3933, { COUNT_MS: '600' }, 0);
  await host.evaluate(() => { window.__host.send({ t: 'set', k: 'random', v: true }); window.__host.send({ t: 'start' }); }); ok(await until(async () => await phase() === 'race', 8000) >= 0, '코스 랜덤으로 시작'); await wait(900); const t0 = (await snap()).track;
  await Promise.all(phones.map((p) => p.goto('about:blank'))); await wait(100); await Promise.all(phones.map((p) => p.goto(url + '/')));
  ok(await until(async () => await phase() === 'result', 8000) >= 0, '경기 끝: 결과 화면'); await Promise.all(phones.map((p) => p.waitForSelector('#game .result.on .rdy', { state: 'visible', timeout: 25000 })));
  for (const p of phones) await p.tap('#game .result .rdy'); ok(await until(async () => await phase() === 'race', 8000) >= 0, '모두 준비: 바로 다음 경기'); await wait(600); const t1 = (await snap()).track;
  const seen = await Promise.all(phones.map((p) => p.waitForFunction((id) => { const d = window.__game.debug(); return d.running && d.phase === 'race' && d.T && d.T.id === id; }, t1, { timeout: 15000 }).then(() => t1, () => p.evaluate(() => window.__game.debug().T.id)))); ok(t1 !== t0 && seen.every((x) => x === t1), '폰 셋 모두 새 코스가 보임', t0 + ' → ' + t1 + ' · 폰: ' + seen.join()); await end();
}
(async () => { if (!part || part === 1) await one(); if (!part || part === 2) await two(); if (!part || part === 3) await three(); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); srvs.forEach((s) => s.kill()); process.exit(1); });
