// 옮겨 둔 조작 버튼이 기본 자리로 돌아가지 않는지 봄 (헤드리스 크로미움, 1분쯤)
//   node tools/layout-check.js                                  여섯을 한꺼번에
//   node tools/layout-check.js practice|next|lobby|keep|share|fit   하나만
// practice: 연습 화면(가짜 시계). 한 판 끝난 뒤 '다시' · 결과 화면에서 폰을 돌림 · 경기 뒤에 연 편집 화면
// next: 진짜 서버에서 결과 화면을 보는 동안 폰을 돌렸다 되돌림 → 모두 준비 → 바로 다음 판
// lobby: 진짜 서버에서 결과 → 대기실 → 맵 밴 → 다음 판, 대기실에서 연 편집 화면
// keep: 저장한 배치가 남는지. 컴퓨터 주소가 바뀜(127.0.0.1 → localhost = 폰의 저장 공간이 새것), 브라우저 업데이트, 연결이 끊긴 사이 · 로그인 전에 옮긴 것
// share: 편집 화면에서 진짜로 끌리는지(위에 다른 것이 안 덮였는지), 폰 하나를 여럿이 쓸 때, 폰 시계가 앞서 있었을 때, 저장을 막아 둔 브라우저
// fit: 여러 화면 크기에서 기본 배치 · 좌우 바꾼 배치 · 예전에 저장한 배치(순간 부스터 · 익시드가 없던 때)에 버튼끼리 안 겹치는지, 순간 부스터 버튼을 끌어 옮긴 것이 남는지
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), { chromium, devices } = require('playwright'), B = require('./browser.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
const L1 = { bL: { x: 0.3, y: 0.5, s: 1.2 }, bR: { x: 0.5, y: 0.5, s: 1.2 }, bDrift: { x: 0.7, y: 0.4, s: 0.8 }, bBoost: { x: 0.8, y: 0.8, s: 1 } }, L2 = { bL: { x: 0.2, y: 0.3, s: 1 }, bDrift: { x: 0.6, y: 0.7, s: 1.1 } };
const KEYS = ['bL', 'bR', 'bDrift', 'bBoost', 'bBrake', 'bExceed', 'bInst'];
// 버튼이 실제로 그려진 가운데 자리 (화면 비율). 안 보이면 null
const seen = (p) => p.evaluate((KEYS) => { const g = document.getElementById('game'), W = g.offsetWidth, H = g.offsetHeight, o = {}; for (const k of KEYS) { const e = g.querySelector('.' + k), c = getComputedStyle(e); o[k] = e.offsetWidth && c.visibility === 'visible' ? { x: (e.offsetLeft + e.offsetWidth / 2) / W, y: (e.offsetTop + e.offsetHeight / 2) / H } : null; } return o; }, KEYS);
const near = (o, L) => Object.keys(L).every((k) => o[k] && Math.abs(o[k].x - L[k].x) < 0.004 && Math.abs(o[k].y - L[k].y) < 0.004), blank = (o) => KEYS.every((k) => !o[k]);
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('kp_layout') || 'null')), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function practice() {
  const pages = []; for (const [name, w, h] of [['가로 폰', 844, 390], ['세로로 든 폰', 390, 844], ['작은 폰', 667, 375]]) pages.push([name, w, h, await B.open({ w, h })]);
  await Promise.all(pages.map(async ([name, w, h, page]) => {
    const adv = async (ms) => { for (let k = 0; k < ms; k += 100) await page.evaluate(() => window.__adv(100)); };
    await page.evaluate((L) => localStorage.setItem('kp_layout', JSON.stringify(L)), L1); await page.reload(); for (let k = 0; k < 200 && !(await page.evaluate(() => !!(window.__practice && window.__game))); k++) await wait(50);
    const race = async () => { const o = { track: 'blue', bots: 0, level: 7, laps: 1, watch: true }; Object.defineProperty(o, 'page', { value: page }); await B.run(o); const s = await seen(page); await adv(6000); return s; }; // (page는 화면 안으로 못 넘기는 것이라 숨겨서 줌)
    let s = await race(); ok(near(s, L1), name + ': 첫 판', s); s = await seen(page); ok(blank(s), name + ': 결과 화면에는 버튼이 안 보임', s);
    await page.evaluate(() => { document.getElementById('again').click(); }); await adv(500); s = await seen(page); ok(near(s, L1), name + ': ‘다시’로 이어진 둘째 판', s);
    await race(); await page.setViewportSize({ width: h, height: w }); await wait(100); await page.setViewportSize({ width: w, height: h }); await wait(100);
    await page.evaluate(() => { document.getElementById('again').click(); }); await adv(500); s = await seen(page); ok(near(s, L1), name + ': 결과 화면에서 폰을 돌렸다 되돌린 뒤의 판', s);
    await race(); await page.evaluate(() => { window.__practice.lobby(); document.getElementById('btnedit').click(); }); s = await seen(page); ok(near(s, L1), name + ': 경기 뒤에 연 편집 화면', s);
    const tap = (e) => page.evaluate((e) => { document.querySelector('.editbar b[data-e=' + e + ']').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }, e);
    await tap('flip'); s = await seen(page); ok(near(s, { bDrift: { x: 1 - L1.bDrift.x, y: L1.bDrift.y } }), name + ': 거기서 좌우 바꾸기', s); await tap('done');
    const errs = page.errors.filter((e) => !/GPU stall/.test(e)); ok(!errs.length, name + ': 오류 없음', errs.slice(0, 3)); await page.context().close();
  }));
}

async function fit() {
  const SIZES = [[568, 300], [640, 320], [667, 331], [667, 375], [780, 360], [844, 390], [932, 430], [390, 844], [1024, 768], [1366, 1024], [1280, 720]], page = await B.open({ w: 844, h: 390 }), CLS = KEYS.concat('bReset', 'bFull');
  await page.evaluate(() => { const S = window.__practice.S; S.track = 'blue'; S.bots = 0; window.__practice.start(); const R = window.__game.debug().renderer; R.render = () => {}; for (let k = 0; k < 20; k++) window.__adv(16.7); });
  // 서로 가장 가까운 두 버튼의 틈(px, 겹치면 -). 둥근 버튼은 원으로 잼
  const gaps = (only) => page.evaluate(([CLS, only]) => { window.dispatchEvent(new Event('resize')); const g = document.getElementById('game'), S = (e) => { const x = e.offsetLeft, y = e.offsetTop, w = e.offsetWidth, h = e.offsetHeight; return getComputedStyle(e).borderRadius === '50%' ? { x: x + w / 2, y: y + h / 2, r: w / 2 } : { x0: x, y0: y, x1: x + w, y1: y + h }; }, rect = (q, x, y) => Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.y0 - y, 0, y - q.y1));
    const L = CLS.map((c) => [c, S(g.querySelector('.' + c)), g.querySelector('.' + c).offsetWidth]).filter((q) => q[2]), out = [1e9, '']; const m = g.querySelector('.map'), k = m.getBoundingClientRect().width / (g.classList.contains('rot') ? m.offsetHeight : m.offsetWidth), mx = m.offsetLeft + m.offsetWidth * (1 - k), my = m.offsetTop + m.offsetHeight * k, R = 16 * k;
    for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) { const [a, p] = L[i], [b, q] = L[j]; if (only && a !== only && b !== only) continue; const d = p.r && q.r ? Math.hypot(p.x - q.x, p.y - q.y) - p.r - q.r : p.r ? rect(q, p.x, p.y) - p.r : q.r ? rect(p, q.x, q.y) - q.r : Math.max(p.x0 - q.x1, q.x0 - p.x1, p.y0 - q.y1, q.y0 - p.y1); if (d < out[0]) { out[0] = +d.toFixed(1); out[1] = b + ' · ' + a; } }
    const I = S(g.querySelector('.bInst')), cx = mx + R, cy = my - R, dm = (I.x < cx && I.y > cy ? Math.hypot(I.x - cx, I.y - cy) - R : Math.hypot(Math.max(mx - I.x, 0), Math.max(I.y - my, 0))) - I.r, W = g.offsetWidth, H = g.offsetHeight; if (dm < out[0]) { out[0] = +dm.toFixed(1); out[1] = '지도 · bInst'; } if (Math.min(I.x, I.y, W - I.x, H - I.y) < I.r) return [-99, '화면 밖']; return out; }, [CLS, only || '']);
  const set = (L) => page.evaluate((L) => window.__game.setLayout(L, 1), L), size = async ([w, h]) => { await page.setViewportSize({ width: w, height: h }); }, D = (v) => v[0] >= 0;
  const bad = { 기본: [], 뒤집음: [], 예전: [] }, centers = () => page.evaluate((CLS) => { const g = document.getElementById('game'), o = {}; for (const c of CLS) { const e = g.querySelector('.' + c); if (e.offsetWidth) o[c] = { x: (e.offsetLeft + e.offsetWidth / 2) / g.offsetWidth, y: (e.offsetTop + e.offsetHeight / 2) / g.offsetHeight, s: 1 }; } return o; }, CLS);
  for (const z of SIZES) {
    await size(z); await set({}); let v = await gaps(); if (!D(v)) bad.기본.push([z, v]);
    const c = await centers(), flip = {}; for (const k of KEYS) flip[k] = { ...c[k], x: 1 - c[k].x }; [flip.bL, flip.bR] = [flip.bR, flip.bL]; await set(flip); v = await gaps('bInst'); if (!D(v)) bad.뒤집음.push([z, v]);
    const no = (o, ...ks) => { const q = { ...o }; for (const k of ks) delete q[k]; return q; }, near = await (async () => { await set(no(flip, 'bInst')); return centers(); })(); if (Math.abs(near.bInst.x - flip.bInst.x) > 0.01 || Math.abs(near.bInst.y - flip.bInst.y) > 0.01) bad.예전.push([z, '왼손 배치에서 뒤집은 자리가 아님', near.bInst, flip.bInst]);
    for (const [n, L] of [['왼손, 불꽃 없음', no(flip, 'bInst')], ['왼손, 익시드도 없음', no(flip, 'bInst', 'bExceed')], ['L1', L1], ['L2', L2], ['큰 버튼', { bDrift: { x: 0.88, y: 0.72, s: 1.4 }, bBoost: { x: 0.68, y: 0.7, s: 1.3 } }], ['그 자리에 익시드', { bExceed: { ...c.bInst, s: 1.2 } }], ['부스터를 위로', { bBoost: { x: 0.8, y: 0.35, s: 1 } }], ['방향키만 옮김', { bL: { x: 0.15, y: 0.7, s: 1.2 } }]]) { await set(L); v = await gaps('bInst'); if (!D(v)) bad.예전.push([z, n, v]); }
  }
  ok(!bad.기본.length || bad.기본.every((q) => !/bInst/.test(q[1][1])), '기본 배치: 순간 부스터 버튼이 다른 버튼 · 지도와 안 겹침 (화면 크기 ' + SIZES.length + '가지)', bad.기본); ok(!bad.뒤집음.length, '좌우를 바꾼 배치: 순간 부스터 버튼이 안 겹침', bad.뒤집음); ok(!bad.예전.length, '예전에 저장한 배치: 순간 부스터 버튼이 부스터 곁의 빈자리에', bad.예전);
  await size([844, 390]); await set({}); await page.evaluate(() => { window.__practice.lobby(); document.getElementById('btnedit').click(); }); const at = await page.locator('#game .bInst').boundingBox(); await page.mouse.move(at.x + 26, at.y + 26); await page.mouse.down(); await page.mouse.move(at.x - 60, at.y - 70, { steps: 4 }); await page.mouse.up();
  await page.evaluate(() => { for (const e of ['plus', 'plus', 'done']) document.querySelector('.editbar b[data-e=' + e + ']').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }); const s1 = await saved(page); await page.reload(); for (let k = 0; k < 200 && !(await page.evaluate(() => !!(window.__practice && window.__game))); k++) await wait(50); await page.evaluate(() => document.getElementById('btnedit').click()); const b2 = await page.locator('#game .bInst').boundingBox();
  ok(s1 && s1.bInst && s1.bInst.s === 1.2 && Math.abs(b2.width - 62.4) < 1 && Math.abs(b2.x + b2.width / 2 - (at.x - 60)) < 3 && Math.abs(b2.y + b2.height / 2 - (at.y - 70)) < 3, '순간 부스터 버튼을 끌어 옮기고 키운 것이 다시 열어도 남음', { s1, at, b2 });
  { const mv = []; for (const z of SIZES) { await size(z); await set({}); const c = await centers(), e = await page.evaluate(([c, z]) => { const g = document.getElementById('game'), x = g.querySelector('.bExceed'), was = [x.offsetLeft, x.offsetTop]; window.__game.setLayout({ bInst: { ...c.bInst, x: c.bInst.x + 4 / g.offsetWidth, y: c.bInst.y + 3 / g.offsetHeight, s: 0.9 } }, 1); window.dispatchEvent(new Event('resize')); return Math.hypot(x.offsetLeft - was[0], x.offsetTop - was[1]); }, [c, z]); if (e > 1) mv.push([z, e]); } ok(!mv.length, '순간 부스터 버튼을 살짝 옮기거나 줄여도 익시드 버튼은 그대로', mv); }
  const errs = page.errors.filter((e) => !/GPU stall/.test(e)); ok(!errs.length, 'fit: 오류 없음', errs.slice(0, 3)); await page.context().close();
}

async function server(part, PORT) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kart-layout-')), HOME = 'http://127.0.0.1:' + PORT, MOVED = 'http://localhost:' + PORT; // MOVED: 같은 서버, 다른 주소 = 폰 브라우저에게는 처음 보는 곳
  const boot = async () => { const c = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), HUB_URL: '', NO_OPEN: '1', PICK_MS: '1200', DRAW_MS: '1500', DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'inherit'] }); process.on('exit', () => c.kill()); await new Promise((r) => c.stdout.once('data', r)); await wait(500); return c; };
  let srv = await boot();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [], ID = { iphone: devices['iPhone 13 landscape'], android: devices['Pixel 5 landscape'] };
  // 출발 자리 소식(grid) 뒤의 소식을 0.15초 늦게 받게 함: 그 사이에 화면이 몇 장 그려져도 다음 판 화면이 제대로 나와야 함
  const slowGrid = () => { const d = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'onmessage'); let until = 0; Object.defineProperty(WebSocket.prototype, 'onmessage', { ...d, set(f) { d.set.call(this, (e) => { const t = performance.now(); if (t < until) return void setTimeout(() => f(e), until - t); f(e); if (typeof e.data === 'string' && e.data.startsWith('{"t":"grid"')) until = t + 150; }); } }); };
  const phone = async (o) => { const c = await browser.newContext(o); if (part === 'next') await c.addInitScript(slowGrid); c.setDefaultTimeout(10000); c.on('page', (g) => { g.on('pageerror', (e) => errs.push(e.message)); }); return c; };
  const enter = async (ctx, url, name) => { const p = await ctx.newPage(); await p.goto(url + '/play.html'); await wait(400); if (await p.evaluate(() => document.getElementById('scr-join').classList.contains('on'))) { await p.fill('#name', name); await p.click('#go'); } await p.waitForFunction(() => window.__game && document.getElementById('scr-wait').classList.contains('on')); await wait(1200); return p; }; // (배치를 묻고 답이 오기까지. 컴퓨터가 바쁘면 1초 가까이 걸림)
  const edit = async (p, L) => { // 편집 화면을 열고 손가락으로 끌어서 옮김
    await p.evaluate(() => document.getElementById('btnedit').click());
    await p.evaluate((L) => { const g = document.getElementById('game'), W = g.offsetWidth, H = g.offsetHeight; for (const k of Object.keys(L)) { const e = g.querySelector('.' + k), at = { x: e.offsetLeft + e.offsetWidth / 2, y: e.offsetTop + e.offsetHeight / 2 }, ev = (t, x, y) => e.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, clientX: x, clientY: y })); ev('pointerdown', at.x, at.y); ev('pointermove', L[k].x * W, L[k].y * H); ev('pointerup', L[k].x * W, L[k].y * H); } }, L);
    await p.evaluate(() => { document.querySelector('.editbar b[data-e=done]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }); await wait(500);
  };
  const shown = async (p) => { await p.evaluate(() => document.getElementById('btnedit').click()); const s = await seen(p); await p.evaluate(() => { document.querySelector('.editbar b[data-e=done]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }); return s; };
  const login = async (p, kind, id) => { await p.fill('#aid', id); await p.fill('#apw', 'pw1'); await p.click(kind === 'signup' ? '#asignup' : '#alogin'); await p.waitForFunction(() => !document.getElementById('acct-in').hidden); await wait(500); };
  const out = async (p) => { await p.click('#alogout'); await p.waitForFunction(() => document.getElementById('acct-in').hidden); await wait(400); }, leave = async (p) => { await p.click('#leave'); await wait(200); await p.close(); };
  const reboot = async (between) => { await new Promise((r) => { srv.once('exit', r); srv.kill('SIGTERM'); }); if (between) await between(); srv = await boot(); };
  const done = async () => { ok(!errs.length, part + ': 화면 오류 없음', [...new Set(errs)].slice(0, 4)); await browser.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); };
  let s;

  // --- 판을 이어서 함 (로그인 안 한 아이폰 · 안드로이드) ---
  if (part === 'next' || part === 'lobby') {
    const cA = await phone(ID.iphone), cB = await phone(ID.android), A = await enter(cA, HOME, '지우'), C = await enter(cB, HOME, '민수');
    await edit(A, L1); await edit(C, L2); s = await shown(A); ok(near(s, L1), '아이폰: 옮긴 자리에 보임', s);
    const host = await (await browser.newContext()).newPage(); await host.goto(HOME + '/host'); await host.waitForFunction(() => window.__host && window.__host.snap());
    await host.evaluate(() => { const s = window.__host.send; s({ t: 'track', id: 'blue' }); s({ t: 'laps', n: 1 }); s({ t: 'bots', n: 0 }); }); await wait(300); await host.evaluate(() => window.__host.send({ t: 'start' }));
    const still = (p) => p.waitForFunction(() => window.__game.debug().running && window.__game.debug().me, null, { timeout: 60000 }).then(() => p.addScriptTag({ url: '/botnet.js' })).then(() => p.addScriptTag({ url: '/botbrain.js' })).then(() => p.evaluate(() => { const d = window.__game.debug(), cfg = Kart.BOT.config(6, 6); d.renderer.render = () => {}; d.api.auto = { before(c, inp, T) { if (inp.go) { inp.boost = false; Kart.autoDrive(c, inp, T, cfg.drive); } }, after() {} }; })); // (그리지 않고 봇처럼 몲)
    const phase = (p, v) => p.waitForFunction((v) => window.__game.debug().phase === v && window.__game.debug().running, v, { timeout: 120000 });
    await Promise.all([still(A), still(C)]); s = await seen(A); ok(near(s, L1), '아이폰: 첫 판', s); s = await seen(C); ok(near(s, L2), '안드로이드: 첫 판', s);
    await Promise.all([phase(A, 'result'), phase(C, 'result')]); await wait(800); s = await seen(A); ok(blank(s), part + ': 결과 화면에는 버튼이 안 보임', s);
    if (part === 'next') {
      for (const p of [A, C]) { const v = p.viewportSize(); await p.setViewportSize({ width: v.height, height: v.width }); await wait(300); await p.setViewportSize(v); await wait(300); await p.evaluate(() => document.querySelector('.result .rdy').click()); }
    } else {
      await host.evaluate(() => window.__host.send({ t: 'lobby' })); await wait(500); s = await shown(A); ok(near(s, L1), '아이폰: 대기실로 돌아와서 연 편집 화면', s);
      await host.evaluate(() => { window.__host.send({ t: 'set', k: 'veto', v: true }); window.__host.send({ t: 'start' }); });
    }
    await Promise.all([phase(A, 'race'), phase(C, 'race')]); await wait(500); s = await seen(A); ok(near(s, L1), part + ' 아이폰: 둘째 판', s); s = await seen(C); ok(near(s, L2), part + ' 안드로이드: 둘째 판', s);
    return done();
  }

  if (part === 'share') {
    const done1 = (p) => p.evaluate(() => { document.querySelector('.editbar b[data-e=done]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });
    for (const [name, o] of [['가로 폰', ID.iphone], ['세로로 든 폰', devices['iPhone 13']]]) { // 진짜 마우스로 버튼 한가운데를 잡고 끌어 봄
      const c = await phone(o), p = await enter(c, HOME, name); await p.evaluate(() => document.getElementById('btnedit').click()); let miss = [];
      for (const k of KEYS) { const at = async () => { const b = await p.locator('#game .' + k).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, a = await at(); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + 12, a.y + (o === ID.iphone ? -40 : 12), { steps: 3 }); await p.mouse.up(); const b = await at(); if (Math.hypot(b.x - a.x, b.y - a.y) < 10) miss.push(k); }
      ok(!miss.length, name + ': 편집 화면에서 모든 버튼이 끌림', miss); await done1(p); ok(await p.isVisible('#readybar'), name + ': 편집을 끝내면 준비 줄이 다시 보임'); await leave(p); await c.close();
    }
    const c = await phone(ID.android); let p = await enter(c, HOME, '보라'); await login(p, 'signup', 'bora'); await edit(p, L2); await out(p); await leave(p);
    p = await enter(c, HOME, '지우'); await edit(p, L1); await leave(p); p = await enter(c, HOME, '보라'); await login(p, 'login', 'bora'); s = await shown(p); ok(near(s, L2), '같은 폰에서 다른 사람이 (로그인 안 하고) 바꾼 것이 내 계정 배치를 덮지 않음', s); await out(p); await leave(p);
    const cN = await phone(ID.android); p = await enter(cN, MOVED, '지우'); s = await saved(p); ok(s && near(await shown(p), L1), '닉네임마다 따로 남음', s); await leave(p); await cN.close(); await c.close();
    for (const kind of ['닉네임', '계정']) { // 폰 시계가 하루 앞서 있을 때 바꾸고, 시계를 맞춘 뒤 또 바꿈
      const c = await phone(ID.iphone), p = await enter(c, HOME, '시계' + kind); if (kind === '계정') await login(p, 'signup', 'clock'); await p.evaluate(() => { const f = Date.now; window.__now = f; Date.now = () => f() + 86400000; }); await edit(p, L1);
      await p.evaluate(() => { Date.now = window.__now; }); await edit(p, L2); await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('scr-wait').classList.contains('on')); await wait(600); s = await shown(p); ok(near(s, L2), kind + ': 폰 시계가 앞서 있었어도 나중에 바꾼 것이 남음', s); await leave(p); await c.close();
    }
    const cB = await phone(ID.iphone); await cB.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('막힘', 'SecurityError'); } }); });
    p = await enter(cB, HOME, '막힘'); await edit(p, L1); await leave(p); p = await enter(cB, HOME, '막힘'); s = await shown(p); ok(near(s, L1), '저장을 막아 둔 브라우저도 닉네임으로 돌아옴', s); await edit(p, L2); await leave(p); p = await enter(cB, HOME, '막힘'); s = await shown(p); ok(near(s, L2), '거기서 또 바꿔도 남음', s);
    return done();
  }

  // --- 로그인 안 한 폰: 컴퓨터 주소가 바뀜 ---
  const c0 = await phone(ID.iphone); let p = await enter(c0, HOME, '지우'); await edit(p, L1); await leave(p); await c0.close();
  await reboot(); // 서버를 껐다 켬: 닉네임으로 기억한 것이 파일에 남아 있어야 함
  const c1 = await phone(ID.iphone); p = await enter(c1, MOVED, '지우'); s = await saved(p); ok(s && near(await shown(p), L1), '주소가 바뀐 뒤 같은 닉네임(로그인 안 함)', s); await leave(p);
  const c2 = await phone(ID.iphone); p = await enter(c2, MOVED, '하나'); s = await saved(p); ok(!s, '처음 온 닉네임은 기본 자리', s); await leave(p); await c2.close();
  const upd = { ...ID.iphone, userAgent: ID.iphone.userAgent.replace(/Version\/[\d.]+/, 'Version/99.3').replace(/OS [\d_]+/, 'OS 99_3') }; ok(upd.userAgent !== ID.iphone.userAgent, '(브라우저 버전을 바꿔 봄)');
  const c3 = await phone(upd); p = await enter(c3, MOVED, '지우'); s = await saved(p); ok(s && near(await shown(p), L1), '브라우저 업데이트 + 주소가 바뀜', s);
  await p.evaluate(() => { document.getElementById('btnedit').click(); for (const e of ['reset', 'done']) document.querySelector('.editbar b[data-e=' + e + ']').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }); await wait(400); await leave(p); await c3.close(); const fox = (v) => ({ ...ID.android, userAgent: `Mozilla/5.0 (Android 14; Mobile; rv:${v}.0) Gecko/${v}.0 Firefox/${v}.0` }), f1 = await phone(fox(125)); p = await enter(f1, HOME, '여우'); await edit(p, L2); await leave(p); await f1.close(); const f2 = await phone(fox(126)); p = await enter(f2, MOVED, '여우'); s = await saved(p); ok(s && near(await shown(p), L2), '파이어폭스도 업데이트 + 주소가 바뀜', s); await leave(p); await f2.close();
  p = await enter(c1, MOVED, '지우'); s = await saved(p); ok(same(s, {}), '‘처음으로’를 누른 것은 예전 배치가 되살리지 않음', s); await leave(p); await c1.close();

  // --- 계정 ---
  const c4 = await phone(ID.android); p = await enter(c4, HOME, '도윤'); await login(p, 'signup', 'doyun'); await edit(p, L1);
  const c7 = await phone(ID.android); let q = await enter(c7, MOVED, '도윤'); s = await saved(q); ok(s && near(await shown(q), L1), '계정으로 옮긴 것: 주소가 바뀐 뒤 로그인하지 않고 닉네임만', s); await leave(q); await c7.close();
  const c5 = await phone(ID.android); await p.close(); await wait(300); q = await enter(c5, MOVED, '아무개'); await login(q, 'login', 'doyun'); s = await saved(q); ok(s && near(await shown(q), L1), '계정: 주소가 바뀐 뒤 로그인', s); await out(q); await leave(q); await c5.close();
  p = await enter(c4, HOME, '도윤'); await c4.setOffline(true); await p.evaluate(() => { WebSocket.prototype.send = function () {}; }); await edit(p, L2); await c4.setOffline(false); await p.reload(); await p.waitForFunction(() => window.__game && !document.getElementById('acct-in').hidden); await wait(500); s = await shown(p); ok(near(s, L2), '계정: 연결이 끊긴 사이에 옮긴 것이 남음', s);
  await out(p); await edit(p, L1); await login(p, 'login', 'doyun'); s = await shown(p); ok(near(s, L1), '계정: 로그인하기 전에 옮긴 것이 남음', s);
  await out(p); await login(p, 'signup', 'second'); await edit(p, L2); await out(p); await login(p, 'login', 'doyun'); s = await shown(p); ok(near(s, L1), '계정: 같은 폰에서 다른 계정이 바꾼 것은 섞이지 않음', s);
  await p.evaluate(() => { document.getElementById('btnedit').click(); document.querySelector('.editbar b[data-e=done]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }); await out(p); await login(p, 'login', 'second'); s = await shown(p); ok(near(s, L2), '계정: 편집 화면을 열었다 그냥 닫은 것은 바꾼 것으로 안 침', s);
  await p.close(); await c4.close(); await wait(500);
  // 기기 이름에서 브라우저 버전을 빼기 전(2026-12-22 이전)에 저장한 계정: 기기 이름만 예전 것으로 되돌려 놓고 다시 로그인
  await reboot(async () => { const f = path.join(dir, 'accounts.json'), acc = JSON.parse(fs.readFileSync(f, 'utf8'));
  const ua = ID.android.userAgent, src = await (async () => { const c = await phone(ID.android), g = await c.newPage(), v = await g.evaluate(() => Math.max(screen.width, screen.height) + 'x' + Math.min(screen.width, screen.height) + '@' + (window.devicePixelRatio || 1)); await c.close(); return ua + '|' + v + '|'; })();
  let h1 = 2166136261, h2 = 5381; for (let i = 0; i < src.length; i++) { const c = src.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = (Math.imul(h2, 33) + c) | 0; }
  acc.doyun.layouts = { ['d' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16)]: { v: L2, at: 1 } }; fs.writeFileSync(f, JSON.stringify(acc)); });
  const c6 = await phone(ID.android); p = await enter(c6, MOVED, '도윤'); await login(p, 'login', 'doyun'); s = await saved(p); ok(s && near(await shown(p), L2), '계정: 예전 기기 이름으로 저장한 배치도 찾음', s);
  return done();
}
const only = process.argv[2], PARTS = { practice, fit, next: () => server('next', 3952), lobby: () => server('lobby', 3953), keep: () => server('keep', 3954), share: () => server('share', 3955) };
(async () => { await Promise.all(Object.keys(PARTS).filter((k) => !only || k === only).map((k) => PARTS[k]())); await B.close(); console.log(bad ? bad + '개가 다름' : '모두 맞음'); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
