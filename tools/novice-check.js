// 초보모드(kart.js의 NOV, c.nov) 확인
//   node tools/novice-check.js [사진 폴더]      PART=drive · solo · server 하나만 (drive는 화면 없이 1분쯤)
// drive: 초보모드가 보통 드리프트를 하나도 안 바꾸는지(초보모드 줄을 뺀 kart.js와 같은 버튼으로 달려 자리가 똑같은지), 초보모드의 드리프트가 정한 대로인지, 모든 코스를 완주하는지
// solo: 혼자 연습의 단추 · 기억 · 버튼 모습 · 복귀 뒤에도 이어지는지, 봇 구경 · 연습장 · 타임어택은 언제나 보통인지
// server: 진짜 서버 + 폰 둘. 한 폰만 켜면 그 폰만 바뀌는지, 다시 들어와도 그대로인지
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const DIR = process.argv[2] || '', PART = process.env.PART || '', PUB = path.join(__dirname, '..', 'public'), wait = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
const ok = (m, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x === undefined ? '' : ' — ' + JSON.stringify(x))); };

// ---------- 주행 ----------
function drive() {
  const Track = require('../public/track.js'), Kart = require('../public/kart.js'), Attack = require('../public/attack.js'), P = Kart.P, H = P.H; require('../public/botbrain.js');
  const file = fs.readFileSync(path.join(PUB, 'kart.js'), 'utf8'), mod = { exports: {} }; new Function('module', 'require', Attack.ordinary(file))(mod, () => Track); const Plain = mod.exports; // 초보모드 줄을 뺀 kart.js
  ok('초보모드 줄이 다 빠짐', !/\bnov\b|NOV/.test(Plain.text()) && /\bNOV\b/.test(Kart.text()));
  const ids = Track.list().filter((t) => !t.drill).map((t) => t.id);
  // 같은 버튼(봇의 버튼 + 가끔 마구)을 두 계산에 넣고 자리를 견줌
  let far = 0, n = 0;
  for (const id of ['blue', 'temple', 'skybell', 'clayfort', 'icesea']) {
    const T = Track.build(id), g = Track.grid(T, 0), a = Kart.create(g.x, g.z, g.yaw, 1, 0), b = Plain.create(g.x, g.z, g.yaw, 1, 0), i = Kart.newInput(), o = Kart.BOT.config(0, 7, () => 0.5).drive; T.banGone.fill(0); T.t0 = 0; T.item = 0;
    for (let k = 0; k < 120 * 60; k++) {
      T.now = k * 1000 * H; i.go = true; Kart.autoDrive(a, i, T, o); if (k % 1500 > 1300) { i.steer = (k >> 5) % 3 - 1; i.drift = !!((k >> 4) & 1); i.brake = (k >> 6) % 5 === 0; }
      const j = Object.assign({}, i); Kart.step(a, i, T); Plain.step(b, j, T); n++; if (a.x !== b.x || a.z !== b.z || a.yaw !== b.yaw || a.gauge !== b.gauge) { far++; break; }
    }
  }
  ok('보통 드리프트는 초보모드를 넣기 전과 똑같이 달림 (' + n + '스텝)', !far && n > 7200 * 5 - 1, { far, n });

  // 넓은 마당에서 드리프트 한 번: 0.6초 누르고 놓음
  Track.DEFS.novTest = { name: '시험 마당', width: 400, laps: 1, corners: [[0, 0, 100], [0, 3000, 100], [3000, 3000, 100], [3000, 0, 100]] };
  const T = Track.build('novTest'); T.item = 0; T.now = T.t0 = 0; delete Track.DEFS.novTest;
  const one = (nov, sec, press) => {
    const g = Track.posAt(T, 800, 0), c = Kart.create(g.x, g.z, g.yaw, 0, 0), i = Kart.newInput(), q = { lean: 0, up: null, off: null, top: 0, ev: 0, g: 0 }; c.nov = nov; i.go = true; c.vx = Math.sin(g.yaw) * P.VMAX; c.vz = Math.cos(g.yaw) * P.VMAX;
    for (let k = 0; k * H < sec; k++) { press(k * H, i); const was = c.drift; Kart.step(c, i, T); q.ev |= c.ev; q.lean = Math.max(q.lean, Math.abs(c.slip)); if (was && !c.drift) q.off = k * H; if (q.off !== null) { q.top = Math.max(q.top, Math.hypot(c.vx, c.vz)); if (q.up === null && !c.dd) q.up = k * H - q.off; } }
    q.turn = -Kart.wrap(c.yaw - g.yaw) * 180 / Math.PI; q.g = c.gauge + c.boosters; q.c = c; return q;
  };
  const a = one(1, 2, (t, i) => { i.steer = t < 0.6 ? 1 : 0; i.drift = t < 0.6; }), hold = one(1, 1.5, (t, i) => { i.steer = 1; i.drift = true; }), tap = one(1, 1, (t, i) => { i.steer = t < 0.2 ? 1 : 0; i.drift = t < 0.2; });
  ok('ㄱ자: 0.6초 누르고 놓으면 80 ~ 95도 돎', a.turn > 80 && a.turn < 95, a.turn); ok('놓으면 0.4초 안에 저절로 펴짐', a.up !== null && a.up < 0.4, a.up); ok('놓으면 순간 가속 (보통 최고 속도의 1.05 ~ 1.2배)', a.top > P.VMAX * 1.05 && a.top < P.VMAX * 1.2 && a.ev & 2, a.top / P.VMAX);
  { const v = [0, 1].map((nov) => { const c = one(nov, 6, () => {}).c; return Math.hypot(c.vx, c.vz) * 6.4; }); ok('평소 최고 속도: 보통 200 · 초보모드 184km/h', Math.abs(v[0] - 200) < 2 && Math.abs(v[1] - 184) < 2, v); }
  ok('짧게 톡 치면 순간 가속 없음', !(tap.ev & 2) && tap.top < P.VMAX * 1.02, tap.top / P.VMAX); ok('계속 눌러도 1.15초에 저절로 풀림', hold.off > 1.1 && hold.off < 1.2, hold.off);
  ok('어려운 기술(끌기 · 순간 부스터 · 역방향 게이지)은 안 나옴', !((a.ev | hold.ev | tap.ev) & (16384 | 8192 | 4096 | 32768 | 2097152 | 1048576)));

  // 규칙 운전(사람처럼 0.08초 늦게)으로 모든 코스를 한 바퀴: 끼거나 뱅뱅 돌지 않고 완주
  const br = Kart.BOT.brain, stop = []; let sum = [0, 0]; Kart.BOT.brain = null;
  for (const id of ids) for (const nov of [0, 1]) {
    const T = Track.build(id), g = Track.grid(T, 0), ps = Track.newProgress(), i = Kart.newInput(), s = Kart.newInput(), q = [], o = { lane: 0 }; let c = Kart.create(g.x, g.z, g.yaw, 0, 0), at = { x: c.x, z: c.z, k: 0 }, fin = null; T.banGone.fill(1); T.t0 = 0; T.item = 0; c.nov = nov; s.go = i.go = true;
    for (let k = 0; k * H < 400 && fin === null; k++) {
      T.now = k * 1000 * H; Kart.autoDrive(c, i, T, o); q.push([Math.abs(i.steer) < 0.3 ? 0 : Math.sign(i.steer), i.drift, i.brake, i.hold, i.boost]); i.boost = false; if (q.length > 10) { const w = q.shift(); s.steer = w[0]; s.drift = w[1]; s.brake = w[2]; s.hold = w[3]; if (w[4]) s.boost = true; }
      Kart.step(c, s, T); if (!Number.isFinite(c.x + c.vx + c.yaw + c.gauge)) break;
      if (Math.hypot(c.x - at.x, c.z - at.z) > 4 || c.flatT > 0 || c.fallT > 0 || i.hold) at = { x: c.x, z: c.z, k }; else if (k - at.k > 360) { c = Kart.comeback(c, T); c.nov = nov; at = { x: c.x, z: c.z, k }; }
      if (!Track.linkPass(T, ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, ps, Track.progress(T, c.x, c.z, c.ly, c.s, c.d)); if (Track.finished(T, ps, 1)) fin = k * H;
    }
    if (fin === null) stop.push(id + (nov ? ' 초보' : ' 보통')); sum[nov] += fin || 400;
  }
  Kart.BOT.brain = br; ok('규칙 운전: ' + ids.length + '코스 한 바퀴 평균 보통 ' + (sum[0] / ids.length).toFixed(1) + '초 · 초보모드 ' + (sum[1] / ids.length).toFixed(1) + '초', !stop.some((q) => / 초보$/.test(q)), stop);
}

// ---------- 혼자 연습 ----------
async function solo() {
  const B = require('./browser.js');
  await Promise.all([['폰 가로', 844, 390, 1], ['폰 세로', 390, 844, 1], ['컴퓨터', 1280, 720, 0]].map(async ([name, w, h, touch]) => {
    const page = await B.open({ w, h, touch, dsf: DIR ? 2 : 1 }), run = (f, a) => page.evaluate(f, a), say = (m, c, x) => ok(name + ': ' + m, c, x), pic = (n) => DIR && page.screenshot({ path: path.join(DIR, `nov-${w}-${n}.png`) });
    await run(() => {
      const P = window.__practice, g = window.__game, q = (s) => document.querySelector(s);
      window.__set = (o) => { P.lobby(); Object.assign(P.S, { track: 'blue', bots: 2, level: 1, laps: 3, item: false, ta: false, line: false }, o); P.lobby(); };
      window.__go = (watch) => { P.watch(watch); P.start(); for (let k = 0; k < 160; k++) window.__adv(1000 / 30); const d = g.debug(), b = q('#game .bInst'); return { nov: d.me.nov, tag: q('#game .ktag').textContent, inst: getComputedStyle(b).visibility, drift: getComputedStyle(q('#game .bDrift')).visibility }; };
      window.__lob = () => ({ t: q('#nov').textContent, sel: q('#nov').classList.contains('sel'), dis: q('#nov').disabled, info: q('#novinfo').textContent, show: q('#nov').offsetWidth > 0, saved: JSON.parse(localStorage.getItem('kp-practice-set') || '{}').nov });
    });
    let l = await run(() => { window.__set({}); return window.__lob(); }), r = await run(() => window.__go(false)); say('처음에는 끔, 보통 드리프트', l.t === '끔' && !l.sel && r.nov === 0 && !r.tag && r.inst === 'visible', { l, r });
    l = await run(() => { window.__set({}); document.getElementById('nov').click(); document.getElementById('nov').scrollIntoView({ block: 'center' }); return window.__lob(); }); await pic('set'); say('단추를 누르면 켜지고 기억함', l.t === '켬' && l.sel && l.saved === true && l.show, l);
    r = await run(() => window.__go(false)); await pic('race'); say('달리면 초보모드, 불꽃 버튼은 사라지고 이름표가 나옴', r.nov === 1 && r.tag === '초보모드' && r.inst === 'hidden' && r.drift === 'visible', r);
    r = await run(() => { const g = window.__game, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c })); let mini = 0, dr = 0; for (let j = 0; j < 6; j++) { key('keydown', 'ArrowRight'); key('keydown', 'ShiftLeft'); for (let k = 0; k < 15; k++) { window.__adv(1000 / 30); if (g.debug().me.drift) dr++; } key('keyup', 'ShiftLeft'); key('keyup', 'ArrowRight'); for (let k = 0; k < 25; k++) { window.__adv(1000 / 30); if (g.debug().me.miniT > 0) mini++; } } const bots = window.__practice.state().players.filter((p) => p.car).map((p) => p.car.nov); g.reset(); window.__adv(33); return { mini, dr, bots, after: g.debug().me.nov }; });
    say('키보드로 드리프트 · 순간 가속, 봇은 보통, 복귀해도 초보모드', r.dr > 10 && r.mini > 5 && r.bots.length === 2 && r.bots.every((x) => !x) && r.after === 1, r);
    r = await run(() => { window.__set({}); return window.__go(true); }); say('봇 주행 구경은 보통', r.nov === 0 && !r.tag, r);
    r = await run(() => { window.__set({ item: true }); return window.__go(false); }); say('아이템전에서도 초보모드', r.nov === 1, r);
    r = await run(() => { window.__set({ track: 'drill' }); return window.__go(false); }); say('기술 연습장은 보통', r.nov === 0 && r.inst === 'visible', r);
    r = await run(() => { window.__set({}); document.getElementById('mta').click(); return window.__lob(); }); say('타임어택에서는 단추가 안 보임', !r.show, r);
    const errs = page.errors.filter((e) => !/GPU stall/.test(e)); say('오류 없음', !errs.length, errs.slice(0, 3)); await page.context().close();
  }));
  await B.close();
}

// ---------- 진짜 서버 ----------
async function server() {
  const { chromium } = require('playwright'), PORT = Number(process.env.PORT0) || 3967, url = 'http://127.0.0.1:' + PORT;
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), HUB_URL: '', NO_OPEN: '1', COUNT_MS: '1500', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'nov-')) }, stdio: 'ignore' }); for (let k = 0; k < 60; k++) { await wait(250); if (await fetch(url + '/host').then((r) => r.ok, () => false)) break; } if (srv.exitCode !== null) throw new Error('서버가 안 켜짐 (npm ci를 했는지 보세요)');
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
  try {
    const ctx = async (w, h) => browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: DIR ? 2 : 1 }), open = async (c, p) => { const g = await c.newPage(); g.on('pageerror', (e) => errs.push(p + ': ' + e.message)); await g.goto(url + p); return g; };
    const host = await open(await browser.newContext({ viewport: { width: 1280, height: 720 } }), '/host'), C = [await ctx(844, 390), await ctx(390, 844)], ph = [];
    for (const [k, n] of ['지우', '민수'].entries()) { const p = await open(C[k], '/'); await wait(300); await p.fill('#name', n); await p.tap('#go'); await p.waitForSelector('#novs button'); ph.push(p); }
    const cmd = (...l) => host.evaluate((l) => l.forEach((m) => window.__host.send(m)), l); await wait(300); await cmd({ t: 'track', id: 'blue' }, { t: 'laps', n: 9 }, { t: 'bots', n: 2 });
    const lob = (p) => p.evaluate(() => ({ desc: document.getElementById('novdesc').textContent, nov: !document.getElementById('novkeys').hidden, std: !document.getElementById('stdkeys').hidden, saved: localStorage.getItem('kp_nov') }));
    let a = await lob(ph[1]); ok('서버: 처음에는 보통, 보통 조작 안내', !a.nov && a.std && a.saved === null, a);
    await ph[1].evaluate(() => document.getElementById('novs').scrollIntoView({ block: 'center' })); await ph[1].tap('#novs button:nth-child(2)'); a = await lob(ph[1]); const b = await lob(ph[0]); if (DIR) await ph[1].screenshot({ path: path.join(DIR, 'nov-server-lobby.png') });
    ok('서버: 한 폰에서 초보모드를 고르면 그 폰의 안내만 바뀜', a.nov && !a.std && a.saved === '1' && !b.nov && b.saved === null, { a, b });
    await wait(300); await host.click('#start'); for (const p of ph) await p.waitForFunction(() => window.__game && window.__game.debug().phase === 'race' && window.__game.debug().running && window.__game.debug().me, null, { timeout: 40000 }); for (const p of ph) await p.waitForFunction(() => { const c = window.__game.debug().me; return Math.hypot(c.vx, c.vz) > 5; }, null, { timeout: 20000 }).catch(() => {}); // (느린 컴퓨터에서는 출발이 늦음)
    const see = (p) => p.evaluate(() => { const d = window.__game.debug(); return { nov: d.me.nov, tag: document.querySelector('#game .ktag').textContent, inst: getComputedStyle(document.querySelector('#game .bInst')).visibility, v: Math.hypot(d.me.vx, d.me.vz) }; });
    let r = [await see(ph[0]), await see(ph[1])]; if (DIR) await ph[1].screenshot({ path: path.join(DIR, 'nov-server-race.png') }); ok('서버: 그 폰만 초보모드로 달림', r[0].nov === 0 && r[1].nov === 1 && r[0].inst === 'visible' && r[1].inst === 'hidden' && r[1].tag === '초보모드' && r.every((q) => q.v > 5), r);
    await ph[1].reload(); await ph[1].waitForFunction(() => window.__game && window.__game.debug().running && window.__game.debug().me && window.__game.debug().phase === 'race', null, { timeout: 40000 }); await wait(500); r = await see(ph[1]); ok('서버: 경기 중에 다시 들어와도 초보모드', r.nov === 1, r);
    ok('서버: 오류 없음', !errs.length, errs.slice(0, 3));
  } finally { await browser.close(); srv.kill(); }
}

(async () => {
  if (!PART || PART === 'drive') drive(); if (!PART || PART === 'solo') await solo(); if (!PART || PART === 'server') await server();
  console.log(bad ? bad + '개 틀림' : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
