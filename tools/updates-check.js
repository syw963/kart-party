// 업데이트 소식(public/updates.js)을 봄. 줄을 더한 뒤에 돌리면 됨 (10초쯤)
//   node tools/updates-check.js          적은 모양 + 혼자 연습 화면에서 창이 제대로 뜨는지
//   node tools/updates-check.js text     적은 모양만 (바로 끝남, 브라우저가 없어도 됨)
//   SHOT=폴더 node tools/updates-check.js  화면도 저장
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), FILE = 'public/updates.js', KEY = 'kp-practice-ver'; let bad = 0;
const ok = (c, m, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + m + (c || x == null ? '' : ' — ' + JSON.stringify(x))); };
const LINE = /^ {2}\['(\d{4}-\d\d-\d\d)', (?:'(큰|중간|작은)', )?(?!'(?:큰|중간|작은)'\])'.+'\],$/;
const read = (src) => { const w = {}; vm.runInNewContext(src, { window: w }, { filename: FILE }); return w; };
const src = fs.readFileSync(path.join(ROOT, FILE), 'utf8'), rows = src.split('\n'), from = rows.findIndex((l) => l.startsWith('window.KartUpdates = [')), to = rows.indexOf('];');
const day = (s) => { const d = new Date(s); return !isNaN(d) && d.toISOString().slice(0, 10) === s; }, today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // (한국 시간)
let L = [], V = [], N = 0; const ver = (i) => 'ver ' + V[i];

function text() {
  const odd = rows.map((l, k) => [k + 1, l]).filter(([k, l]) => { const m = LINE.exec(l); return k - 1 > from && k - 1 < to && !(m && day(m[1]) && m[1] <= today); });
  ok(from >= 0 && to > from && !odd.length, "한 소식이 한 줄씩: ['날짜', '크기', '제목', '설명'], (작은따옴표, 맞는 날짜, 끝에 쉼표)"); for (const [k, l] of odd) console.log('    ' + FILE + ':' + k + '  ' + l.trim().slice(0, 90));
  try { const w = read(src); L = w.KartUpdates; V = w.KartVers; } catch (e) { ok(false, '파일을 읽을 수 있음', e.message + ' ' + (String(e.stack).split('\n')[0])); }
  if (bad) return false;
  N = L.length; ok(L.every((u) => u.length >= 2 && u.length <= 5 && u.every((x) => typeof x === 'string' && x.trim())), '제목과 설명 0~3개 (' + N + '줄, ' + ver(0) + ')', L.filter((u) => u.length < 2 || u.length > 5));
  const long = L.filter((u) => u[1].length > 30 || u.slice(2).some((x) => x.length > 45)); ok(!long.length, '짧게 적음 (제목 30자, 설명 45자까지)', long);
  const names = L.map((u) => u[0] + ' ' + u[1]), twice = names.filter((x, i) => names.indexOf(x) !== i); ok(!twice.length, '같은 소식이 두 번 없음 (고친 줄이 합치면서 둘로 남았으면 옛 줄을 지워 주세요)', twice);
  const other = L.filter((u) => /카러플|카트\s*라이더/.test(u.join(' '))); ok(!other.length, '다른 게임 이름(카러플)을 안 적음 (합치면서 옛 줄이 되살아났으면 그 줄을 지워 주세요)', other);
  const list = rows.slice(from + 1, to), first = list.map((l) => !!LINE.exec(l)[2]).lastIndexOf(true), bare = list.slice(0, Math.max(0, first)).filter((l) => !LINE.exec(l)[2]); // first: 처음으로 크기를 적은 줄 (2.0.0)
  ok(first >= 0 && !bare.length, "크기를 적음: 날짜 뒤에 '큰' · '중간' · '작은' 중 하나", bare.map((l) => l.trim().slice(0, 60)));
  const mock = (...s) => read([...rows.slice(0, from + 1), ...s.map((x, i) => "  ['2026-01-01', " + (x && "'" + x + "', ") + "'" + i + "'],"), ...rows.slice(to)].join('\n')), m = mock('작은', '큰', '작은', '중간', '작은', '작은', '큰', '', '');
  ok(m.KartVers.join() === '3.0.1,3.0.0,2.1.1,2.1.0,2.0.2,2.0.1,2.0.0,1.2,1.1' && m.KartUpdates.every((u, i) => u.join() === '2026-01-01,' + i), '번호 매기기: 큰 것은 앞, 중간은 가운데, 작은 것은 뒤 숫자가 올라감', m.KartVers);
  ok(/'updates\.js'/.test(fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8')), '홈 화면 앱(sw.js)도 저장해 둠');
  try { // main과 견줌: 소식을 빠뜨렸거나 새 줄이 맨 위가 아니면 알려 줌
    const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }), base = git('merge-base', 'origin/main', 'HEAD').trim();
    const files = git('diff', '--name-only', base, '--', 'public', 'server.js').split('\n').filter((f) => f && f !== FILE); let was = [], had = null; try { const w = read(git('show', base + ':' + FILE)); was = w.KartUpdates; had = w.KartVers; } catch { /* 그때는 이 파일이 없었음 */ }
    ok(N >= was.length, '예전 소식을 지우지 않음', { 전: was.length, 지금: N });
    if (had && N >= was.length) { const off = was.map((u, i) => [u[1], had[i], V[N - was.length + i]]).filter((x) => x[1] !== x[2]); ok(!off.length, '이미 나간 번호가 그대로임 (예전 줄을 지우거나 크기를 바꾸면 그 위의 번호가 모두 밀려요)', off.slice(0, 3)); }
    if (files.length && N <= was.length) console.log('! 게임 파일이 ' + files.length + '개 바뀌었는데 새 소식이 없어요. 하는 사람이 느낄 변화면 ' + FILE + ' 맨 위에 한 줄 더해 주세요.');
    const old = new Set(was.map((u) => u[0] + ' ' + u[1])), low = names.findIndex((x) => old.has(x)), under = low < 0 ? [] : names.slice(low).filter((x) => !old.has(x));
    if (N > was.length) ok(!under.length, '새 줄이 맨 위에 있음 (아래에 있으면 이미 본 것으로 쳐서 안 떠요)', under);
  } catch { /* git이 없거나 origin/main을 모르는 곳 */ }
  return true;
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
  await p.evaluate((k) => localStorage.removeItem(k), KEY); await load(p); await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.up('Enter'); s = await look(p); ok(!s.open && s.phase === 'lobby', 'Enter를 꾹 눌러도 창만 닫힘', s);
  await p.focus('#ver'); await p.keyboard.press('Enter'); s = await look(p); ok(s.open && s.phase === 'lobby', 'ver에서 Enter를 누르면 창만 열림', s); await p.keyboard.press('Enter');
  if (N > 9) { await set(N - 1); s = await load(p); ok(s.open && eq(s.vers, vers(1)), '하나 올라왔으면 그것만 뜸', s.vers); await p.keyboard.press('Escape'); await set(N - 9); s = await load(p); ok(s.open && eq(s.vers, vers(5)), '많이 밀렸으면 최근 5개만', s.vers); }
  await p.evaluate(() => window.__practice.start()); s = await p.evaluate(() => getComputedStyle(document.getElementById('news')).display); ok(s === 'none', '달리는 화면은 안 덮음', s);
  await ctx.route(/updates\.js/, (r) => r.abort()); s = await load(p); ok(!s.open && s.chip === null && s.phase === 'lobby', '소식 파일을 못 받아도 게임은 됨', s);
  await browser.close(); srv.close();
}

(async () => { if (text() && process.argv[2] !== 'text') await screen(); console.log(bad ? '\n✗ ' + bad + '개 확인 필요' : '\n모두 괜찮아요'); process.exit(bad ? 1 : 0); })();
