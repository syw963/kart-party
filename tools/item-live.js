// 아이템전을 진짜 서버 + 진짜 화면(메인 화면 1 · 폰 2, 헤드리스 크로미움)으로 한 판 돌려 봄
//   node tools/item-live.js [코스id] [바퀴] [사진 폴더]
//   폰의 차는 봇이 몰고 아이템도 저절로 씀. 폰 하나는 경기 중에 새로 고침해서 다시 들어옴 (칸 · 바나나가 그대로 이어지는지)
const { spawn } = require('child_process'), path = require('path'), { chromium } = require('playwright');
const id = process.argv[2] || 'blue', laps = +(process.argv[3] || 1), dir = process.argv[4] || '', port = 3930, url = 'http://127.0.0.1:' + port, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null;
(async () => {
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), HUB_URL: '', GRACE_SEC: '20' }, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; srv.stdout.on('data', (b) => { log += b; }); srv.stderr.on('data', (b) => { log += b; });
  await wait(900);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
  const open = async (p, o) => { const c = await browser.newContext(o), g = await c.newPage(); g.on('pageerror', (e) => errs.push(p + ': ' + e.message)); await g.goto(url + p); return g; };
  const host = await open('/host.html', { viewport: { width: 1280, height: 720 } }), phones = [];
  for (const name of ['지우', '민수']) { const p = await open('/play.html', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.fill('#name', name); await p.click('#go'); phones.push(p); }
  await host.evaluate(([id, laps]) => { const s = window.__host.send; s({ t: 'track', id }); s({ t: 'laps', n: laps }); s({ t: 'bots', n: 5 }); s({ t: 'botlevel', v: 1 }); }, [id, laps]);
  await host.click('#mitem'); await wait(500); if (dir) { await host.screenshot({ path: dir + '/live-lobby.png' }); await phones[0].screenshot({ path: dir + '/live-phone-lobby.png' }); }
  await host.evaluate(() => { window.__n = {}; const f = window.__host.send; f({ t: 'start' }); });
  const drive = async (p) => { await p.addScriptTag({ url: '/botnet.js' }); await p.addScriptTag({ url: '/botbrain.js' }); return p.evaluate(async () => { // 차를 봇처럼 몲 (3D는 안 그림: 이 컴퓨터에는 그래픽 카드가 없어서 느림)
    for (let k = 0; k < 200; k++) { const d = window.__game && window.__game.debug(); if (d && d.running && d.api && d.me) break; await new Promise((r) => setTimeout(r, 50)); }
    const d = window.__game.debug(), cfg = Kart.BOT.config(6, 2); let on = false, sx = 0, sz = 0, at = 0; window.__render = window.__render || d.renderer.render; d.renderer.render = () => {}; window.__sent = {};
    const send = d.api.send; d.api.send = (m) => { if (m.t === 'use') window.__sent[m.k] = (window.__sent[m.k] || 0) + 1; else if (m.t === 'touch') window.__sent.touch = (window.__sent.touch || 0) + 1; send(m); };
    d.api.auto = { before(c, inp, T) { if (!inp.go) return; if (!on) { on = true; } inp.boost = inp.boost && c.boosters > 0; const b = inp.boost; Kart.autoDrive(c, inp, T, cfg.drive); inp.boost = b; }, after(c, inp) { if (!inp.go) return; const t = performance.now(); if (Math.hypot(c.x - sx, c.z - sz) > 5 || c.fallT > 0 || inp.hold) { sx = c.x; sz = c.z; at = t; } else if (t - at > 4000) { at = t; window.__game.reset(); } } };
  }); };
  await Promise.all(phones.map(drive));
  const look = (p) => p.evaluate(() => { const d = window.__game.debug(), s = d.items; return { phase: d.phase, fin: d.finished, lap: d.ps && d.ps.lap, s: d.me ? Math.round(d.me.s) : null, slots: s.slots.map((q) => q.k + (q.n > 1 ? '×' + q.n : '')), drops: s.drops.length, gone: s.gone.filter((g) => g > d.srvNow()).length, seq: s.seq, sent: window.__sent, item: s.on }; });
  let reloaded = false, shot = 0; const t0 = Date.now();
  for (;;) {
    await wait(250); const st = await host.evaluate(() => ({ phase: window.__host.snap().phase, feed: document.querySelector('#feed').innerText.replace(/\n/g, ' '), n: document.querySelector('#feed').children.length }));
    if (st.phase === 'result' || Date.now() - t0 > 170000) break;
    if (dir && st.n >= 2 && shot < 1) { shot++; await host.screenshot({ path: dir + '/live-host.png' }); }
    if (!reloaded && Date.now() - t0 > 22000) { // 폰 하나를 새로 고침: 앞뒤의 칸 · 바나나 수를 견줌
      reloaded = true; const a = await look(phones[1]); await phones[1].reload(); await drive(phones[1]); await wait(400); const b = await look(phones[1]); console.log('새로 고침 앞', JSON.stringify(a)); console.log('새로 고침 뒤', JSON.stringify(b));
    }
  }
  for (const p of phones) console.log(JSON.stringify(await look(p)));
  if (dir) { await phones[0].evaluate(() => { window.__game.debug().renderer.render = window.__render; }); await wait(300); await phones[0].screenshot({ path: dir + '/live-phone-result.png' }); await host.screenshot({ path: dir + '/live-host-result.png' }); }
  console.log(log.trim().split('\n').slice(-12).join('\n')); console.log('오류', errs.concat(log.split('\n').filter((l) => /오류|Error/.test(l))));
  await browser.close(); srv.kill(); process.exit(errs.length ? 1 : 0);
})().catch((e) => { console.error(e); if (srv) srv.kill(); process.exit(1); });
