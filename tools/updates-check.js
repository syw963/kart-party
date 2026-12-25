// 업데이트 소식(public/updates.js)을 봄. 줄을 더한 뒤에 돌리면 됨 (10초쯤)
//   node tools/updates-check.js          적은 모양 + 혼자 연습 화면에서 창이 제대로 뜨는지
//   node tools/updates-check.js text     적은 모양만 (바로 끝남, 브라우저가 없어도 됨)
//   SHOT=폴더 node tools/updates-check.js  화면도 저장
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), FILE = 'public/updates.js', KEY = 'kp-practice-ver'; let bad = 0;
const ok = (c, m, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
const read = (src) => { const w = {}; vm.runInNewContext(src, { window: w }); return w.KartUpdates; };
const src = fs.readFileSync(path.join(ROOT, FILE), 'utf8'), L = read(src), N = L.length, ver = (i) => 'ver 1.' + (N - i);

function text() {
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 시간
  ok(src.split('\n').filter((l) => /^ {2}\['\d{4}-\d\d-\d\d', '.*'\],$/.test(l)).length === N, '한 소식이 한 줄씩 (' + N + '줄, ' + ver(0) + ')');
  const odd = L.filter((u) => !Array.isArray(u) || u.length < 2 || u.length > 5 || u.some((x) => typeof x !== 'string' || !x.trim()) || !(new Date(u[0]).toISOString().slice(0, 10) === u[0]) || u[0] > today);
  ok(!odd.length, '날짜 · 제목 · 설명 0~3개', odd);
  const long = L.filter((u) => u[1].length > 30 || u.slice(2).some((x) => x.length > 45)); ok(!long.length, '짧게 적음 (제목 30자, 설명 45자까지)', long);
  ok(new Set(L.map((u) => u.join('|'))).size === N, '같은 줄이 두 번 없음');
  ok(/'updates\.js'/.test(fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8')), '홈 화면 앱(sw.js)도 저장해 둠');
  try { // main보다 게임 파일이 달라졌는데 소식이 그대로면 알려 줌
    const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }), base = git('merge-base', 'origin/main', 'HEAD').trim();
    const files = git('diff', '--name-only', base, '--', 'public', 'server.js').split('\n').filter((f) => f && f !== FILE); let was = 0; try { was = read(git('show', base + ':' + FILE)).length; } catch { /* 그때는 이 파일이 없었음 */ }
    ok(N >= was, '예전 소식을 지우지 않음', { 전: was, 지금: N });
    if (files.length && N <= was) console.log('! 게임 파일이 ' + files.length + '개 바뀌었는데 새 소식이 없어요. 하는 사람이 느낄 변화면 ' + FILE + ' 맨 위에 한 줄 더해 주세요.');
  } catch { /* git이 없거나 origin/main을 모르는 곳 */ }
}

async function screen() {
  const { chromium } = require('playwright'), http = require('http'), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, 'public', decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(path.join(ROOT, 'public')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const URL0 = 'http://127.0.0.1:' + srv.address().port + '/practice.html';
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const look = (p) => p.evaluate(() => { const n = document.getElementById('news'), b = n.querySelector('.box').getBoundingClientRect(), k = document.getElementById('newsok').getBoundingClientRect(), c = document.getElementById('ver'), l = document.getElementById('newsl'); return { open: !n.hidden, chip: c.hidden ? null : c.querySelector('b').textContent, vers: [...document.querySelectorAll('#newsl .v b')].map((e) => e.textContent), more: !!document.getElementById('newsm'), fit: b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight + 0.5 && b.right <= innerWidth + 0.5 && k.height >= 40 && k.bottom <= b.bottom && l.scrollWidth <= l.clientWidth, wide: document.documentElement.scrollWidth > innerWidth, phase: window.__practice ? window.__practice.state().phase : '' }; });
  const load = async (p) => { await p.goto(URL0); await p.waitForFunction(() => window.__practice && window.__game && document.readyState === 'complete', null, { timeout: 60000 }); return look(p); };
  const vers = (n) => L.slice(0, n).map((u, i) => ver(i)), eq = (a, b) => a.join() === b.join(), shot = async (p, name) => { if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, name + '.png') }); };
  for (const [name, w, h] of [['세로 폰', 390, 844], ['작은 세로 폰', 320, 568], ['가로 폰', 844, 390], ['낮은 가로 폰', 667, 320], ['컴퓨터', 1280, 720]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: process.env.SHOT ? 2 : 1, hasTouch: w < 1000, isMobile: w < 1000 }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const tap = (s) => (w < 1000 ? p.tap(s) : p.click(s)); let s = await load(p);
    ok(s.open && s.fit && !s.wide && s.chip === ver(0) && eq(s.vers, vers(Math.min(3, N))), name + ': 처음 열면 최근 소식이 화면 안에 뜸', s); await shot(p, w + 'x' + h);
    if (s.more) { await tap('#newsm'); s = await look(p); ok(s.open && s.fit && eq(s.vers, vers(N)), name + ': ‘지난 소식 더 보기’로 모두 보임', s.vers.length); }
    await tap('#newsok'); s = await look(p); ok(!s.open && s.phase === 'lobby', name + ': 확인을 누르면 닫힘'); await shot(p, w + 'x' + h + '-lobby');
    s = await load(p); ok(!s.open && s.chip === ver(0), name + ': 다시 열면 안 뜨고 ver만 보임', s);
    await tap('#ver'); s = await look(p); ok(s.open, name + ': ver를 누르면 다시 열림'); await tap('#newsok');
    ok(!errs.length, name + ': 오류 없음', errs); await ctx.close();
  }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), p = await ctx.newPage(); const set = (v) => p.evaluate(([k, v]) => localStorage.setItem(k, String(v)), [KEY, v]); let s = await load(p);
  await p.keyboard.press('Enter'); s = await look(p); ok(!s.open && s.phase === 'lobby', 'Enter로 닫아도 경기가 바로 시작되지 않음', s);
  if (N > 9) { await set(N - 1); s = await load(p); ok(s.open && eq(s.vers, vers(1)), '하나 올라왔으면 그것만 뜸', s.vers); await p.keyboard.press('Escape'); await set(N - 9); s = await load(p); ok(s.open && eq(s.vers, vers(5)), '많이 밀렸으면 최근 5개만', s.vers); }
  await p.evaluate(() => window.__practice.start()); s = await p.evaluate(() => getComputedStyle(document.getElementById('news')).display); ok(s === 'none', '달리는 화면은 안 덮음', s);
  await ctx.route(/updates\.js/, (r) => r.abort()); s = await load(p); ok(!s.open && s.chip === null && s.phase === 'lobby', '소식 파일을 못 받아도 게임은 됨', s);
  await browser.close(); srv.close();
}

(async () => { text(); if (process.argv[2] !== 'text') await screen(); console.log(bad ? '\n✗ ' + bad + '개 확인 필요' : '\n모두 괜찮아요'); process.exit(bad ? 1 : 0); })();
