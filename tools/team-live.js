// 스피드 팀전을 진짜 서버 + 진짜 화면(메인 화면 1 · 폰 2, 헤드리스 크로미움)으로 한 판 돌려 봄
//   node tools/team-live.js [코스id=blue] [바퀴=1] [사진 폴더]
//   폰의 차는 봇이 몲. 폰이 만든 부스터가 팀 게이지에 들어가는지, 팀 부스터를 받아서 쓰는지, 다시 들어와도 팀이 그대로인지 봄
const { spawn } = require('child_process'), path = require('path'), os = require('os'), { chromium } = require('playwright');
const id = process.argv[2] || 'blue', laps = +(process.argv[3] || 1), dir = process.argv[4] || '', port = 3860 + Math.floor(Math.random() * 60), url = 'http://127.0.0.1:' + port, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null;
(async () => {
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), HUB_URL: '', GRACE_SEC: '20', DATA_DIR: path.join(os.tmpdir(), 'kart-team-live-' + port) }, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; srv.stdout.on('data', (b) => { log += b; }); srv.stderr.on('data', (b) => { log += b; });
  await wait(900);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
  const open = async (p, o) => { const c = await browser.newContext(o), g = await c.newPage(); g.on('pageerror', (e) => errs.push(p + ': ' + e.message)); await g.goto(url + p); return g; };
  const host = await open('/host.html', { viewport: { width: 1280, height: 720 } }), phones = [];
  const shot = async (p, name) => { if (dir) await p.screenshot({ path: path.join(dir, 'team-' + name + '.png') }); };
  for (const name of ['지우', '민수']) { const p = await open('/play.html', { viewport: phones.length ? { width: 667, height: 320 } : { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.fill('#name', name); await p.click('#go'); phones.push(p); }
  await host.evaluate(([id, laps]) => { const s = window.__host.send; s({ t: 'track', id }); s({ t: 'laps', n: laps }); s({ t: 'bots', n: 5 }); s({ t: 'botlevel', v: 4 }); }, [id, laps]);
  await host.click('#team'); await wait(600); await shot(host, 'host-lobby'); await phones[0].locator('#teambox').scrollIntoViewIfNeeded(); await shot(phones[0], 'phone-lobby');
  const mine = () => phones[1].evaluate(() => document.querySelector('#teams').innerText.replace(/\s+/g, ' ')); const a = await mine(); await phones[1].click('#tmove'); await wait(400); console.log('팀 바꾸기 앞:', a, '/ 뒤:', await mine()); await shot(phones[1], 'phone-lobby2');
  await host.evaluate(() => window.__host.send({ t: 'start' }));
  const drive = async (p) => { await p.addScriptTag({ url: '/botnet.js' }); await p.addScriptTag({ url: '/botbrain.js' }); return p.evaluate(async () => { // 차를 봇처럼 몲 (3D는 안 그림: 이 컴퓨터에는 그래픽 카드가 없어서 느림)
    for (let k = 0; k < 200; k++) { const d = window.__game && window.__game.debug(); if (d && d.running && d.api && d.me) break; await new Promise((r) => setTimeout(r, 50)); }
    const d = window.__game.debug(), cfg = Kart.BOT.config(6, 4); let sx = 0, sz = 0, at = 0; window.__render = window.__render || d.renderer.render; d.renderer.render = () => {}; const n = window.__team = window.__team || { made: 0, tgo: 0, up: 0, used: 0 };
    const send = d.api.send; d.api.send = (m) => { if (m.t === 'tb') n.made++; send(m); }; let tt = false, tb = 0;
    d.api.auto = { before(c, inp, T) { if (inp.go) Kart.autoDrive(c, inp, T, cfg.drive); }, after(c, inp) { if (!inp.go) return; if (c.tt && !tt) n.used++; tt = !!c.tt; if ((c.tb | 0) > tb) n.up++; tb = c.tb | 0; const t = performance.now(); if (Math.hypot(c.x - sx, c.z - sz) > 5 || c.fallT > 0 || inp.hold) { sx = c.x; sz = c.z; at = t; } else if (t - at > 4000) { at = t; window.__game.reset(); } } };
  }); };
  const photo = async (p, name) => { if (!dir) return; await p.evaluate(() => { window.__game.debug().renderer.render = window.__render; }); await wait(250); await shot(p, name); await p.evaluate(() => { window.__game.debug().renderer.render = () => {}; }); };
  await wait(1200); if (dir) await shot(phones[0], 'phone-count');
  await Promise.all(phones.map(drive));
  const look = (p) => p.evaluate(() => { const d = window.__game.debug(), q = (s) => { const e = document.querySelector(s); return e && e.offsetParent !== null ? e.innerText.replace(/\s+/g, ' ') : null; }; return { ...window.__team, tb: d.me && d.me.tb | 0, tt: d.me && d.me.tt | 0, score: q('.tscore'), rows: q('.result') }; });
  const t0 = Date.now(), done = {}; let reloaded = false;
  for (;;) {
    await wait(150); const st = await host.evaluate(() => ({ phase: window.__host.snap().phase, feed: document.querySelector('#feed').innerText.replace(/\n/g, ' '), n: document.querySelector('#feed').children.length }));
    if (st.phase === 'result' || Date.now() - t0 > 170000) break;
    if (/팀 부스터/.test(st.feed) && !done.host) { done.host = 1; await shot(host, 'host-race'); console.log('메인 화면 소식:', st.feed); }
    const l = await look(phones[0]); if (l.tb && !done.has) { done.has = 1; await photo(phones[0], 'phone-has'); } if (l.tt && !done.use) { done.use = 1; await photo(phones[0], 'phone-use'); }
    if (!done.mid && Date.now() - t0 > 12000) { done.mid = 1; await photo(phones[1], 'phone-mid'); }
    if (!reloaded && Date.now() - t0 > 20000) { reloaded = true; await phones[1].reload(); await drive(phones[1]); console.log('새로 고침 뒤', JSON.stringify(await look(phones[1]))); }
  }
  await wait(1500); for (const p of phones) console.log(JSON.stringify(await look(p)));
  if (dir) { for (const [k, p] of phones.entries()) await photo(p, 'phone-result' + (k + 1)); await shot(host, 'host-result'); }
  console.log(log.trim().split('\n').slice(-3).join('\n')); console.log('오류', errs.concat(log.split('\n').filter((l) => /오류|Error/.test(l))));
  await browser.close(); srv.kill(); process.exit(errs.length ? 1 : 0);
})().catch((e) => { console.error(e); if (srv) srv.kill(); process.exit(1); });
