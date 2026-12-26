// 견인 펫 · 익시드를 껐을 때 정말로 다 빠지는지, 켜면 예전 그대로인지 봄 (1분쯤)
//   node tools/off-check.js [사진 폴더]        PART=solo · PART=server 하나만
// solo: 혼자 연습(가짜 시계). 설정 단추 → 버튼 · 키보드 안내 · 게이지 · 봇 · 펫, 연습장 · 타임어택은 익시드가 그대로인지, 끄고 달리는 동안 타임어택 기록 확인이 틀려지지 않는지
// server: 진짜 서버 + 메인 화면 + 폰 둘. 메인 화면에서 끄면 두 폰과 봇에 한 번에 먹는지, 경기 중에 다시 들어온 폰도 그런지, 다시 켜면 돌아오는지
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), { chromium } = require('playwright'), B = require('./browser.js');
const DIR = process.argv[2] || '', PART = process.env.PART || '', wait = (ms) => new Promise((r) => setTimeout(r, ms)), EX = 32768; let bad = 0;
const ok = (m, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
const pic = (p, n) => (DIR ? p.screenshot({ path: path.join(DIR, n + '.png') }) : null);

// ---------- 혼자 연습 ----------
const inPage = () => {
  const P = window.__practice, g = window.__game, q = (s) => document.querySelector(s);
  window.__set = (o) => { P.lobby(); Object.assign(P.S, { track: 'blue', bots: 5, level: 7, laps: 9, item: false, ta: false, line: false, bump: true }, o); };
  window.__go = (watch) => { P.watch(watch); P.start(); const R = g.debug().renderer; if (!window.__R) { window.__R = R.render.bind(R); R.render = () => {}; } };
  // sec초 동안 달리며 봄: 익시드 게이지 · 분홍 불꽃 · 견인 · 그려진 펫 · 켜진 채 남은 T.noEx
  window.__see = (sec) => { const o = { ex: 0, exMe: 0, fire: 0, tow: 0, towMe: 0, pets: 0, left: 0, n: 0 }; for (let k = 0; k < sec * 30; k++) { window.__adv(1000 / 30); const d = g.debug(), st = P.state(); if (!d.me) continue; o.n++; o.exMe = Math.max(o.exMe, d.me.ex); o.towMe = Math.max(o.towMe, d.me.tow); if (d.T.noEx) o.left++;
    for (const p of st.players) if (p.car) { o.ex = Math.max(o.ex, p.car.ex); o.tow = Math.max(o.tow, p.car.tow); if (p.st.f & 32768) o.fire++; }
    for (const e of [...[...d.others.values()].map((x) => x.kart), d.myKart]) if (e.pet != null) o.pets++; } return o; };
  window.__ui = () => { const e = q('#game .bExceed'), k = q('#game .keys'); return { btn: getComputedStyle(e).visibility === 'visible' && e.offsetWidth > 0, keys: /익시드/.test(k.textContent), text: k.textContent }; };
};
async function solo() {
  await Promise.all([['폰', 844, 390, 1], ['컴퓨터', 1280, 720, 0]].map(async ([name, w, h, touch]) => {
    const page = await B.open({ w, h, touch, dsf: DIR ? 2 : 1 }), run = (f, a) => page.evaluate(f, a), say = (m, c, x) => ok(name + ': ' + m, c, x), shot = async (n) => { if (!DIR) return; await run(() => { const R = window.__game.debug().renderer, r = R.render; R.render = window.__R; window.__adv(1); R.render = r; }); await pic(page, `solo-${w}-${n}`); };
    await run(inPage); const S = () => run(() => ({ tow: window.__practice.S.tow, ex: window.__practice.S.ex, saved: JSON.parse(localStorage.getItem('kp-practice-set') || '{}'), t: document.getElementById('tow').textContent, e: document.getElementById('exceed').textContent, row: document.getElementById('petrow').hidden }));
    let s = await S(); say('처음에는 둘 다 켬', s.tow && s.ex && s.t === '켬' && s.e === '켬' && !s.row, s);
    await run(() => { window.__set({}); window.__go(true); }); let r = await run(() => window.__see(60)), u = await run(() => window.__ui()); await shot('on');
    say('켬: 봇도 나도 익시드를 쓰고, 견인을 받고, 펫이 나옴', r.exMe > 0.3 && r.ex > 0.3 && r.fire > 0 && r.tow > 0.3 && r.pets === r.n * 6 && !r.left && u.btn && u.keys, { r, u });
    await run(() => { window.__set({}); document.getElementById('tow').click(); document.getElementById('exceed').click(); }); s = await S(); say('단추를 누르면 둘 다 끔 (기기에 기억)', !s.tow && !s.ex && s.saved.tow === false && s.saved.ex === false && s.t === '끔' && s.e === '끔' && s.row, s);
    if (DIR) { await run(() => document.getElementById('tow').scrollIntoView({ block: 'center' })); await pic(page, `solo-${w}-set-off`); }
    await run(() => window.__go(true)); r = await run(() => window.__see(60)); u = await run(() => window.__ui()); await shot('off');
    say('끔: 아무도 익시드 · 견인 · 펫이 없고 버튼도 사라짐', !r.exMe && !r.ex && !r.fire && !r.tow && !r.towMe && !r.pets && !r.left && r.n > 1500 && !u.btn && !u.keys, { r, u });
    await run(() => { window.__set({ item: true }); window.__go(true); }); r = await run(() => window.__see(30)); u = await run(() => window.__ui()); say('아이템전에서도 끔', !r.exMe && !r.ex && !r.fire && !r.tow && !r.pets && !u.btn && !u.keys && /둘째\s아이템/.test(u.text), { r, u });
    await run(() => { window.__set({ bots: 0 }); window.__go(false); }); r = await run(() => { for (let k = 0; k < 200; k++) window.__adv(50); const t = document.querySelector('#game .toast'); for (const y of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(y, { code: 'KeyV', key: 'v' })); window.__adv(17); const d = window.__game.debug(); return { toast: t.textContent, on: d.me.exOn, inp: d.inp.exceed }; }); say('키보드로 눌러도 안 나가고 까닭을 알려 줌', /꺼 뒀어요/.test(r.toast) && !r.on && !r.inp, r);
    await run(() => { window.__set({ tow: true }); window.__go(true); }); r = await run(() => window.__see(40)); say('하나씩 따로: 견인 펫만 켬', !r.ex && !r.fire && r.tow > 0.3 && r.pets === r.n * 6, r);
    await run(() => { window.__set({ tow: false, ex: true }); window.__go(true); }); r = await run(() => window.__see(40)); u = await run(() => window.__ui()); say('하나씩 따로: 익시드만 켬', r.ex > 0.3 && r.fire > 0 && !r.tow && !r.pets && u.btn && u.keys, { r, u });
    // 버튼을 옮겨 둔 사람: 껐다 켜도 그 자리, 배치 편집 화면에는 꺼 두어도 나옴
    const at = () => run(() => { const e = document.querySelector('#game .bExceed'); return [e.offsetLeft, e.offsetTop]; }); await run(() => window.__set({ ex: false })); await run(() => { window.__go(false); window.__adv(50); }); const a0 = await at(); await run(() => { window.__practice.lobby(); window.__game.editLayout(); }); u = await run(() => window.__ui()); say('버튼 배치 편집에는 꺼 두어도 익시드 버튼이 나옴', u.btn, u); await run(() => document.querySelector('.editbar b[data-e=done]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
    await run(() => { window.__set({ ex: true }); window.__go(false); window.__adv(50); }); const a1 = await at(); say('껐다 켜도 버튼 자리 그대로', a0.join() === a1.join() && a0[0] > 0, [a0, a1]);
    // 연습장: 늘 켬
    await run(() => { window.__set({ track: 'drill', ex: false }); window.__go(true); }); r = await run(() => window.__see(40)); u = await run(() => window.__ui()); say('기술 연습장은 꺼 두어도 익시드가 됨', r.exMe > 0.2 && u.btn && u.keys, { r, u });
    // 타임어택: 늘 켬 + 끄고 달리는 동안에도 기록 확인이 그대로
    if (touch) {
      r = await run(() => { const A = window.Attack, T = window.Track.build('blue'), R = A.recorder(T, 0, 1, 0), B = window.Kart.BOT.config(0, 7), i = window.Kart.newInput(); let used = 0; for (let k = 0; k < 120 * 200 && R.R.fin == null; k++) { i.go = true; i.boost = i.exceed = false; window.Kart.autoDrive(R.R.c, i, T, B.drive); const b = Math.sign(Math.round(i.steer)) + 1 | (i.drift ? 4 : 0) | (i.brake ? 8 : 0) | (i.boost ? 16 : 0) | (i.exceed ? 32 : 0); R.step(b); if (R.R.seen & 65536) used++; } const f = R.done(0); window.__run = { ms: f.ms, lost: 0, lap: f.lap, laps: 1, kt: 0, d: f.d || f.run }; return { used, fin: R.R.fin, keys: Object.keys(f) }; });
      const v = await run(() => { window.__set({ ex: false, bots: 5 }); window.__go(true); const T = window.Track.build('blue'), it = window.Attack.check(T, window.__run, true); let q; for (let k = 0; k < 100000; k++) { window.__adv(17); q = it.next(); if (q.done) break; } return q.value; }); say('끄고 달리는 동안에도 타임어택 기록(익시드 ' + r.used + '번)은 진짜로 확인됨', r.used > 0 && r.fin > 0 && v && v.ok, { r, v });
      await run(() => { window.__set({ ta: true, ex: false, tow: false, bots: 0 }); window.__go(false); }); await wait(300); r = await run(() => { for (let k = 0; k < 400; k++) window.__adv(50); const d = window.__game.debug(); const u = window.__ui(); return { atk: !!d.attack, no: d.T.noEx, u, pet: d.myKart.pet, off: document.getElementById('game').classList.contains('noex') }; }); say('타임어택은 꺼 두어도 익시드가 있고 펫만 안 나옴', r.atk && r.u.btn && !r.off && !r.no && r.pet == null, r);
    }
    const errs = page.errors.filter((e) => !/GPU stall/.test(e)); say('오류 없음', !errs.length, errs.slice(0, 3)); await page.context().close();
  }));
  await B.close();
}

// ---------- 진짜 서버 ----------
async function server() {
  const PORT = Number(process.env.PORT0) || 3961, url = 'http://127.0.0.1:' + PORT, srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), HUB_URL: '', NO_OPEN: '1', COUNT_MS: '1500', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'kart-off-')) }, stdio: ['ignore', 'pipe', 'inherit'] }); process.on('exit', () => srv.kill()); let log = ''; srv.stdout.on('data', (b) => { log += b; }); await wait(900);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
  const open = async (p, o) => { const c = await browser.newContext(Object.assign({ deviceScaleFactor: DIR ? 2 : 1 }, o)), g = await c.newPage(); g.on('pageerror', (e) => errs.push(p + ': ' + e.message)); await g.goto(url + p); return g; };
  const host = await open('/host', { viewport: { width: 1280, height: 720 } }), phones = [];
  for (const [n, w, h] of [['지우', 844, 390], ['민수', 390, 844]]) { const p = await open('/', { viewport: { width: w, height: h }, hasTouch: true, isMobile: true }); await wait(300); await p.fill('#name', n); await p.tap('#go'); phones.push(p); }
  const cmd = (...l) => host.evaluate((l) => l.forEach((m) => window.__host.send(m)), l); await wait(400);
  await cmd({ t: 'track', id: 'blue' }, { t: 'laps', n: 9 }, { t: 'bots', n: 4 }, { t: 'botlevel', v: 7 }); await wait(500); await pic(host, 'server-host-on');
  // 폰이 받은 소식에서 sec초 동안(till이면 익시드를 쓴 차가 보일 때까지만): 익시드 불꽃을 단 차, 폰 화면의 버튼 · 견인 · 펫
  const see = async (sec, till) => { const w = await phones[0].evaluate(async ([sec, EX, till]) => { const g = window.__game, o = { fire: 0, tow: 0, pets: 0, cars: 0, seen: 0 }, t0 = performance.now(); while (performance.now() - t0 < sec * 1000 && !(till && o.fire && o.cars)) { await new Promise((r) => setTimeout(r, 50)); const d = g.debug(); if (!d.running || d.phase !== 'race') continue; o.seen++; for (const [, q] of d.others) { o.cars++; if (q.p.flags & EX) o.fire++; if (q.kart.pet != null) o.pets++; if (q.kart.pull > 0.5) o.tow++; } } return o; }, [sec, EX, !!till]);
    w.ph = await Promise.all(phones.map((p) => p.evaluate(() => { const d = window.__game.debug(), e = document.querySelector('#game .bExceed'); return { run: d.running, btn: getComputedStyle(e).visibility === 'visible', pet: d.myKart && d.myKart.pet, ex: d.me && d.me.ex }; }))); return w; };
  const lobbyText = () => Promise.all(phones.map((p) => p.evaluate(() => ({ info: document.getElementById('info').textContent, pet: document.getElementById('petnote').textContent, dim: document.getElementById('pets').classList.contains('off'), help: document.getElementById('exhelp').offsetHeight > 0 }))));
  await host.click('#start'); await phones[0].waitForFunction(() => window.__game && window.__game.debug().phase === 'race' && window.__game.debug().running, null, { timeout: 30000 }); let r = await see(40, true);
  ok('서버 · 켬: 봇이 익시드를 쓰고 펫이 나오고 폰에 버튼이 있음', r.fire > 0 && r.pets === r.cars && r.cars > 0 && r.ph.every((q) => q.run && q.btn && q.pet != null), r);
  await host.click('#back'); await wait(500); await host.click('#tow'); await host.click('#exceed'); await wait(500);
  const h = await host.evaluate(() => ({ t: document.getElementById('tow').textContent, e: document.getElementById('exceed').textContent, slots: document.getElementById('slots').textContent })); ok('메인 화면: 누르면 둘 다 끔, 이름 옆 펫 그림도 사라짐', h.t === '끔' && h.e === '끔' && !/[🦉🐝🐳🐲]/u.test(h.slots), h); await pic(host, 'server-host-off');
  let l = await lobbyText(); ok('두 폰의 대기 화면에 바로 나옴', l.every((q) => /견인 펫 끔/.test(q.info) && /익시드 끔/.test(q.info) && /안 나와요/.test(q.pet) && q.dim && !q.help), l); if (DIR) { await phones[1].evaluate(() => document.getElementById('pets').scrollIntoView({ block: 'center' })); await pic(phones[1], 'server-phone-off'); }
  await host.click('#start'); await wait(2500); r = await see(25); ok('서버 · 끔: 아무 차도 익시드 · 견인 · 펫이 없고 두 폰의 버튼도 사라짐', r.seen > 200 && !r.fire && !r.pets && !r.tow && r.ph.every((q) => q.run && !q.btn && q.pet == null && !q.ex), r); await pic(phones[0], 'server-race-off');
  await phones[1].reload(); await wait(4000); r = await phones[1].evaluate(() => { const d = window.__game && window.__game.debug(); return d && { run: d.running, btn: getComputedStyle(document.querySelector('#game .bExceed')).visibility, pet: d.myKart && d.myKart.pet, ex: d.me && d.me.ex }; }); ok('경기 중에 다시 들어온 폰도 끔', r && r.run && r.btn === 'hidden' && r.pet == null && !r.ex, r);
  await host.click('#back'); await wait(500); await host.click('#tow'); await host.click('#exceed'); await wait(500); l = await lobbyText(); ok('다시 켜면 폰 안내도 돌아옴', l.every((q) => !/끔/.test(q.info.replace(/충돌 끔/, '')) && !q.dim && q.help), l);
  await host.click('#start'); await wait(2500); r = await see(40, true); ok('다시 켜면 예전 그대로', r.fire > 0 && r.pets === r.cars && r.ph.every((q) => q.btn && q.pet != null), r);
  const se = log.split('\n').filter((x) => /오류|Error/.test(x)); ok('오류 없음', !errs.length && !se.length, errs.concat(se).slice(0, 4)); await browser.close(); srv.kill();
}
(async () => { await Promise.all([PART !== 'server' && solo(), PART !== 'solo' && server()]); console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
