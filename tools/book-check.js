// 카트 기술집(public/skillbook.js · public/book/)을 진짜 브라우저에서 눌러 보는 검사 (헤드리스 크로미움, 가짜 시계. 1분쯤): node tools/book-check.js [사진 폴더]
//  1) 내용: 기술마다 연습장 구역 · 영상 · 첫 장면이 있고 버튼 줄의 길이가 영상과 맞는지, 코스 공략이 모든 코스에 하나씩 있는지
//  2) 화면 (폰 가로 · 작은 폰 · 세로 · 컴퓨터): 옆으로 안 넘치는지, 뒤의 대기실이 Enter로 출발하지 않는지, 연습하기 → 그 구역 → 나가기 → 보던 기술, 코스 고르기 · 봇의 길 보며 달리기
'use strict';
const fs = require('fs'), path = require('path'), DIR = process.argv[2] || '', PUB = path.join(__dirname, '..', 'public'), Track = require('../public/track.js'), Drill = require('../public/drill.js');
let bad = 0; const ok = (name, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + name + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
const D = JSON.parse(fs.readFileSync(path.join(PUB, 'book', 'book.json'), 'utf8')), has = (f) => fs.existsSync(path.join(PUB, 'book', f)), courses = Track.list().filter((t) => !t.drill).map((t) => t.id);
// mp4의 길이(초): moov > mvhd의 (길이 ÷ 1초의 눈금)
const long = (f) => { const b = fs.readFileSync(path.join(PUB, 'book', f)), i = b.indexOf('mvhd'); return i < 0 ? 0 : b.readUInt32BE(i + 20) / b.readUInt32BE(i + 16); };
ok('기술마다 연습장 구역이 있음', D.tech.every((t) => Drill.LIST.some((z) => z.key === t.zone)), D.tech.map((t) => t.zone));
ok('영상 · 첫 장면이 있음', D.tech.every((t) => has(t.id + '.mp4') && has(t.id + '.jpg')));
ok('버튼 줄이 영상과 같은 길이 (1초에 30칸)', D.tech.every((t) => Math.abs(long(t.id + '.mp4') - t.keys.length / 30) < 0.1), D.tech.map((t) => [t.id, long(t.id + '.mp4'), t.keys.length / 30]));
ok('코스 공략이 코스마다 하나씩', courses.length === D.courses.length && courses.every((id) => D.courses.some((c) => c.id === id && c.z.length && c.best < c.base)), courses.filter((id) => !D.courses.some((c) => c.id === id)));
// 지도의 점은 [-x, z]. 코스를 고친 뒤 공략을 다시 안 뽑았으면 지도가 길에서 벗어남
const off = courses.map((id) => { const T = Track.build(id), R = [T].concat(T.links), c = D.courses.find((q) => q.id === id); let sum = 0; for (const [x, z] of c.p) { let b = 1e9; for (const r of R) for (let i = 0; i < r.xs.length; i++) b = Math.min(b, Math.hypot(r.xs[i] + x, r.zs[i] - z)); sum += b; } return [id, +(sum / c.p.length).toFixed(1)]; }).filter((q) => q[1] > 5);
ok('공략 지도가 지금 코스와 맞음 (틀리면 공략을 다시 뽑아야 함)', !off.length, off);
ok('오프라인 목록(sw.js)에 있음', ['skillbook.js', 'book/book.json'].every((f) => fs.readFileSync(path.join(PUB, 'sw.js'), 'utf8').includes("'" + f + "'")));

const B = require('./browser.js'), SIZES = [['가로 폰', 844, 390], ['작은 폰', 667, 375], ['세로로 든 폰', 390, 844], ['컴퓨터', 1280, 720]], real = (ms) => new Promise((r) => setTimeout(r, ms));
async function check([name, w, h], full) {
  const page = await B.open({ w, h, dsf: DIR ? 2 : 1 }), say = (m, c, x) => ok(name + ': ' + m, c, x), adv = (ms) => page.evaluate((ms) => { for (let k = 0; k < ms; k += 16.7) window.__adv(16.7); }, ms), shot = async (n) => { if (DIR) await page.screenshot({ path: path.join(DIR, n + '-' + w + '.png') }); };
  const st = () => page.evaluate(() => { const p = window.__practice, g = window.__game.debug(), b = p.book; return { open: b.isOpen(), at: b.at(), track: p.S.track, phase: p.state().phase, inert: document.getElementById('lobby').inert, zone: g.running && g.drill ? window.Drill.LIST[g.drill.state().sel].key : '', s: g.me ? g.me.s : -1, line: !!(g.running && g.api && g.api.line && g.api.line()) }; });
  const wide = () => page.evaluate(() => { const m = document.querySelector('#book main'), f = document.querySelector('#book footer'), o = []; for (const e of document.querySelectorAll('#book header *, #book footer *')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 0.5 || r.left < -0.5)) o.push(e.textContent.slice(0, 20)); } return m.scrollWidth > m.clientWidth || f.scrollWidth > f.clientWidth ? o.concat('넘침') : o; });
  const tap = (sel) => page.evaluate((sel) => document.querySelector(sel).click(), sel), quiet = () => page.evaluate(() => { const R = window.__game.debug().renderer; if (R) R.render = () => {}; });
  await page.evaluate(() => { const n = document.getElementById('news'); if (!n.hidden) document.getElementById('newsok').click(); }); await adv(50); let s = await st(); const first = s.track;
  await tap('#bookb'); await real(400); s = await st(); say('열림', s.open && s.inert && await page.locator('#book .bkrow').count() === D.tech.length && !(await wide()).length, [s, await wide()]); await shot('list');
  say('남은 구역도 모두 있음', await page.locator('#book .bkbase [data-b=drill]').count() === Drill.LIST.length - new Set(D.tech.map((t) => t.zone)).size);
  await page.keyboard.press('Enter'); await adv(100); s = await st(); say('Enter로 뒤에서 출발하지 않음', s.phase === 'lobby' && s.open, s);
  for (const t of full ? D.tech : D.tech.slice(0, 2)) { // 기술 → 연습하기 → 그 구역 → 나가기 → 보던 기술
    await tap('#book [data-b=one][data-v=' + t.id + ']'); await real(150); const o = await wide(), v = await page.evaluate(() => { const v = document.querySelector('#book video'); return { src: v.getAttribute('src'), err: v.error && v.error.code, rows: document.querySelectorAll('#book .bkkeys text').length }; });
    if (t.id === 'cut' || !full) await shot('one'); await tap('#book footer .go'); await quiet(); if (t === D.tech[0]) { await adv(2350); await page.keyboard.press('Space'); await adv(100); const m = await page.evaluate(() => [...document.querySelectorAll('#game .toast.on, #game .dcard')].map((e) => e.textContent).join(' ')); say('다른 구역으로 갈 때는 출발 부스터 말이 안 나옴', !/GO|출발 부스터|일렀/.test(m), m); await adv(650); } else await adv(t.zone === 'start' ? 3000 : 3100); s = await st(); const z = Drill.LIST.find((q) => q.key === t.zone), there = z.stand ? s.zone === 'start' : s.zone === t.zone && s.s > z.sp - 3 && s.s < z.sp + 60;
    await tap('#quit'); await real(50); const b = await st(); say(t.name + ': 보기 → 연습하기 → 나가기', !o.length && v.src === 'book/' + t.id + '.mp4' && v.rows >= 3 && there && !s.open && b.open && b.at.id === t.id && b.track === first && b.phase === 'lobby', { o, v, s, b });
    if (t === D.tech[0]) { await adv(1500); const id = await page.evaluate(() => window.__game.debug().T.id); say('돌아온 뒤에도 연습장을 지어 둔 채로', id === 'drill', id); }
    await page.keyboard.press('Escape'); s = await st(); if (!s.open || s.at.id) say('Esc는 목록으로', false, s); }
  await tap('#book [data-b=courses]'); await real(50); say('코스 공략은 고른 코스부터', (await st()).at.course === first && !(await wide()).length, await wide()); let miss = [];
  for (const id of courses) { await page.selectOption('#bkcourse', id); const q = await page.evaluate(() => ({ n: document.querySelectorAll('#book .bkspot').length, t: document.querySelector('#book option:checked').textContent, svg: document.querySelectorAll('#book .bkmap polyline').length, turn: [...document.querySelectorAll('#book .bkspot')].map((e, i) => { // '왼쪽 …' '오른쪽 …'이라고 적은 굽이는 지도에서도 그쪽으로 꺾여야 함 (y는 아래로 갈수록 큼)
      const s = e.querySelector('span').firstChild.textContent, p = document.querySelectorAll('#book .bkmap polyline')[i + 1].getAttribute('points').split(' ').map((v) => v.split(',').map(Number)); let a = 0; for (let k = 2; k < p.length; k++) { const u = [p[k - 1][0] - p[k - 2][0], p[k - 1][1] - p[k - 2][1]], v = [p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]]; a += Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); } return /^왼쪽/.test(s) && a > 0.2 || /^오른쪽/.test(s) && a < -0.2 ? s : ''; }).filter(Boolean) })); if (!q.n || q.svg !== q.n + 1 || q.turn.length || q.t === id || (await wide()).length) miss.push([id, q]); if (id === 'snow') await shot('course'); }
  say('모든 코스의 공략이 그려짐', !miss.length, miss);
  await page.selectOption('#bkcourse', 'canyon'); await tap('#book [data-b=pick]'); await adv(50); s = await st(); say('이 코스 고르기', !s.open && !s.inert && s.track === 'canyon' && s.phase === 'lobby', s);
  await tap('#bookb'); await tap('#book [data-b=courses]'); await page.selectOption('#bkcourse', 'blue'); await tap('#book [data-b=line]'); await quiet(); await adv(300); s = await st(); say('봇의 길을 보며 달리기', !s.open && s.track === 'blue' && s.phase === 'race' && s.line, s);
  await tap('#quit'); await real(50); s = await st(); say('그냥 달리다 나가면 기술집이 안 뜸', !s.open && s.phase === 'lobby' && !s.inert, s);
  await page.focus('#bookb'); await page.keyboard.press('Enter'); s = await st(); say('단추에서 누른 Enter는 기술집만 엶', s.open && s.phase === 'lobby', s); await page.keyboard.press('Escape'); s = await st(); say('Esc로 닫힘', !s.open && !s.inert, s);
  const errs = page.errors.filter((e) => !/GPU stall/.test(e)); say('오류 없음', !errs.length, errs.slice(0, 3)); await page.context().close();
}
(async () => { await Promise.all(SIZES.map((z, i) => check(z, i === 0).catch((e) => ok(z[0] + ': 끝까지 돎', false, String(e.stack || e).slice(0, 500))))); console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0); })();
