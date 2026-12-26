// 봇이 달리는 모습을 폰으로 모는 화면 그대로 영상으로 찍음 (헤드리스 크로미움, 가짜 시계). ffmpeg 필요
//   node tools/ai/film.js 일감.json 결과폴더      일감 = [{ n: 이름, id: 코스, s: 찍기 시작할 본 코스 거리(m, null이면 출발선에서 GO가 뜨기 1초 전부터), lap: 0 첫 바퀴 · 1 둘째 바퀴, sec: 길이(초), mask: 탈 지름길들 }, …]
//     기술 연습장의 시범은 { n, drill: 구역 이름(drill.js의 key), s: 찍기 시작할 자리(m), sec }
//   이름.mp4 (1280×720, 1초에 30장) · 이름.jpg (영상의 40% 자리, 출발은 GO가 뜬 장면) · 이름.json (장면마다 [왼쪽, 오른쪽, 드리프트, 브레이크, 부스터, 익시드, 속도, 게이지, 불꽃(순간 부스터)]) 를 남김
//   NET=신경망 파일     PAR=2  한꺼번에 찍는 수     CRF=25  화질 (작을수록 좋고 큼)
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process'), B = require('../browser.js'), FPS = 30;
const HIDE = '#quit,#game .perf,#game .keys,#game .bReset,#game .bFull,#game .rear{display:none!important}#game.pc .btn{opacity:1!important}#game .bBoost.on{background:rgba(63,208,255,.75)!important}#game .bInst.on{background:rgba(63,208,255,.9)!important}#game .bExceed.on{background:rgba(255,94,219,.7)!important}';
async function film(J, dir, net, chk) {
  const page = await B.open({ w: 800, h: 450, dsf: 1.6 }), out = path.join(dir, J.n + '.mp4'); await page.addStyleTag({ content: HIDE });
  await page.evaluate(([J, net]) => { // 종말 봇이 이 길로 혼자 달리게
    const S = window.__practice.S, G = window.__game, L = window.Kart.BOT.LEVELS; if (net) window.Brain.setNet(net);
    L[7].ai = Object.assign(J.mask == null ? { slot: 0 } : { slot: -1, mask: J.mask }, J.ai || {}); L[7].cut = 1; Object.assign(S, { track: J.drill ? 'drill' : J.id, bots: 0, level: 7, laps: 2, item: false, kt: 0, ta: false, line: false });
    G.prepare(S.track, false); for (let k = 0; k < 60000 && G.preparing(); k++) window.__adv(4);
  }, [J, net]);
  await page.evaluate(() => window.__settle && window.__settle()).catch(() => { /* 이미 다 지음 */ });
  await page.evaluate(([look, drill]) => {
    if (look) window.__look = eval(look);
    const G = window.__game, news = document.getElementById('news'); if (news) news.hidden = true;
    window.__practice.watch(!drill); const r = G.debug().renderer; window.__render = r.render.bind(r); window.__draw = false; r.render = (s, c) => { if (window.__draw) window.__render(s, c); }; window.__practice.start();
    if (drill) document.head.insertAdjacentHTML('beforeend', '<style>#game .drill{display:none!important}</style>'); const lit = {}; // 부스터 · 익시드는 한순간만 누르므로 0.26초 동안 켜 둠
    window.__light = () => {
      const d = G.debug(), m = d.me, I = d.inp || {}, t = window.__vt(); if (!m) return null;
      if (m.boostT > (lit.b0 || 0) + 0.5 || (m.boostT > 0 && !(lit.b0 > 0))) lit.b = t + 260; if ((m.ibs || 0) > (lit.i0 || 0) + 0.3) lit.i = t + 260; if ((m.exU || 0) > (lit.e0 || 0) + 0.05) lit.e = t + 260; lit.b0 = m.boostT; lit.i0 = m.ibs; lit.e0 = m.exU || 0;
      const v = Math.round(Math.hypot(m.vx, m.vz) * 6.4), k = { L: I.steer < -0.1, R: I.steer > 0.1, drift: !!I.drift, brake: !!I.brake, boost: lit.b > t, exceed: lit.e > t }, inst = lit.i > t, on = Object.assign({ inst }, k); for (const n in on) { const e = document.querySelector('#game .btn[data-k="' + n + '"]'); if (e) { e.classList.toggle(drill ? 'show' : 'on', on[n]); e.classList.remove(drill ? 'on' : 'show'); } }
      return { go: I.go, x: window.__look ? window.__look(m, I) : null, lap: d.ps && d.ps.lap, s: Math.round(m.s), k: [...Object.values(k).map(Number), v, +(m.gauge + m.boosters).toFixed(2), +inst] };
    };
  }, [chk && chk.look, J.drill]);
  if (J.drill) await page.evaluate(async (key) => { // 연습장: 출발 신호가 지나면 그 구역의 시범을 틀어 둠
    const go = () => { const d = window.__game.debug(); return d.running && d.inp.go && d.drill; }; for (let i = 0; i < 1200 && !go(); i++) window.__adv(1000 / 60); window.__game.debug().drill.go(key); window.__adv(1000 / 60); document.querySelector('#game .drill [data-d=show]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); window.__game.debug().me.ghostT = 0; // (막 옮겨 온 차는 0.5초쯤 깜박이므로)
  }, J.drill);
  let q = null; for (let n = 0; n < 8000 && !(q && q.ok); n++) q = await page.evaluate(([s, lap]) => { let r; for (let i = 0; i < 4; i++) { window.__adv(1000 / 60); r = window.__light(); if (s == null) { const D = window.__game.debug(); if (r && D.goAt && D.goAt - D.srvNow() < 1000) return Object.assign(r, { ok: 1 }); continue; } if (r && r.go && ((r.lap || 0) >= lap && r.s >= s && r.s < s + 20)) return Object.assign(r, { ok: 1 }); } return r; }, [J.s, J.drill ? -9 : J.lap || 0]);
  if (!q || !q.ok) { console.log(J.n, '그 자리에 못 감', JSON.stringify(q)); await page.context().close(); return false; }
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || '25', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }), log = [], seen = [], n = Math.round(J.sec * FPS);
  for (let i = 0; i < n; i++) {
    const r = await page.evaluate(() => { window.__draw = false; window.__adv(1000 / 60); window.__light(); window.__draw = true; window.__adv(1000 / 60); return window.__light(); }), b = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); log.push(r.k); seen.push(r.x); if (i === (J.s == null ? 33 : Math.round(0.4 * n))) fs.writeFileSync(path.join(dir, J.n + '.jpg'), b);
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); fs.writeFileSync(path.join(dir, J.n + '.json'), JSON.stringify(log));
  console.log(J.n.padEnd(8), J.id.padEnd(11), 's', J.s, 'lap', J.lap || 0, (fs.statSync(out).size / 1024 | 0) + 'KB', page.errors.filter((x) => !/GPU stall/.test(x)).slice(0, 1).join('').slice(0, 200)); await page.context().close(); return !chk || chk.shown(J, seen);
}
async function run(jobs, dir, chk) { // chk = { look: 화면 안에서 차의 모습을 적는 식(글), shown(일감, 장면들): 그 기술이 정말 나왔는지 }. 안 나왔으면 일감의 alts(다음 자리들)를 차례로 찍음
  fs.mkdirSync(dir, { recursive: true }); const net = process.env.NET ? require(path.resolve(process.env.NET)) : null, Q = jobs.slice(); await Promise.all(Array.from({ length: Number(process.env.PAR) || 2 }, async () => { while (Q.length) { const J = Q.shift(); let ok = false; for (const j of [J, ...(J.alts || [])]) { ok = await film(j, dir, net, chk).catch((e) => { console.log(j.n, '오류', String(e).slice(0, 300)); return false; }); if (ok) break; console.log(j.n, '기술이 잘 안 나옴:', j.id, j.s); } if (!ok) { process.exitCode = 1; console.log(J.n, '맞는 자리를 못 찾음'); if (J.alts) for (const e of ['mp4', 'jpg', 'json']) fs.rmSync(path.join(dir, J.n + '.' + e), { force: true }); } } })); }
module.exports = { run };
if (require.main === module) run(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), process.argv[3]).then(() => process.exit());
