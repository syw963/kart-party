// 라인 연습(가장 빠른 봇이 달린 길을 바닥 화살표로, public/lineview.js · public/lines.json) 검사 (15초쯤)
//   node tools/line-check.js [사진 폴더]      코스마다 라인이 있고 길 위에 있는지 + 진짜 브라우저에서 켜고 끄기 · 겹침 · 따라가기 · 지금 바퀴의 라인만 보이는지 (사진 폴더를 적으면 사진도)
//   node tools/line-check.js text             라인 파일만 (1초. 코스를 고친 뒤 '다시 뽑을 코스'를 볼 때)
'use strict';
const fs = require('fs'), path = require('path'), Track = require('../public/track.js'), LV = require('../public/lineview.js');
const DIR = process.argv[2] && process.argv[2] !== 'text' ? process.argv[2] : '', TEXT = process.argv[2] === 'text';
const LATE = 4; // 드리프트를 누르면 차 머리가 먼저 돌고 가는 길은 0.6초쯤(화살표 넷) 늦게 휨. 그만큼 뒤의 길과 견줌 (주행을 바꿔서 여기가 틀리면 먼저 이 늦음이 달라졌는지 볼 것)
let bad = 0; const ok = (name, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + name + (c || x == null ? '' : ' — ' + (typeof x === 'string' ? x : JSON.stringify(x)))); };

// ---------- 라인 파일 ----------
const book = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/lines.json'), 'utf8')).lines, old = [], none = [], off = [], far = [], ban = [], side = [], o = {};
for (const x of Track.list()) {
  if (x.drill) continue; const q = book[x.id]; if (!q) { none.push(x.id); continue; }
  const T = Track.build(x.id); if (q.k !== LV.sign(T, Track.DEFS[x.id])) { old.push(x.id); continue; }
  const L = LV.unpack(q.d); let out = 0, turn = 0, all = 0, marks = 0; if (L.n !== q.n) off.push(x.id + ' 개수');
  const near = (a, z, w) => Math.abs(o.d) < Track.halfAt(T, o) + w || Track.linkAt(T, a, z, {}, w) >= 0 || Track.plazaAt(T, a, z) >= 0 || (T.areas.length > 0 && Track.areaAt(T, a, z) >= 0);
  for (let i = 0; i < L.n; i++) {
    const x1 = L.x[i], z1 = L.z[i], g = Track.groundAt(T, x1, z1, null, o, L.y[i]), over = g - L.y[i] > Track.LAYER, air = over || L.y[i] - g > 0.5; if (L.mark[i]) marks++;
    if (air) Track.locate(T, x1, z1, null, 0, o); // (높이는 빼고 가장 가까운 길. over: 점프해서 제 층의 길이 없는 곳을 날아가는 중이라 위층 길이 잡힘. 하늘 종탑의 점프대)
    if ((!over && !(L.y[i] - g > -1.5)) || L.y[i] - g > 40 || !near(x1, z1, air ? 45 : 1.5)) out++; // (공중에서는 넉넉히: 봇은 점프대에서 벽을 넘어 다음 길에 내려앉기도 함)
    if (!i || L.cut[i]) continue;
    const dx = x1 - L.x[i - 1], dz = z1 - L.z[i - 1], d = Math.hypot(dx, dz); if (d > 16) far.push(x.id + ' ' + i + '번 ' + d.toFixed(0) + 'm');
    const j = i - 1 - LATE; if (j > 0 && L.dir[j] && ![...Array(LATE + 1)].some((_, k) => L.cut[j + k])) { const ax = L.x[i - 1] - L.x[i - 2], az = L.z[i - 1] - L.z[i - 2]; const w = Math.atan2(az * dx - ax * dz, ax * dx + az * dz) * (L.dir[j] === 1 ? 1 : -1); turn += w; all += Math.abs(w); } // (+x가 왼쪽: 왼쪽 드리프트에서는 왼쪽으로 돌아야 함)
    for (const b of T.bananas || []) { const u = Math.max(0, Math.min(1, ((b.x - x1 + dx) * dx + (b.z - z1 + dz) * dz) / (d * d || 1))), e = Math.hypot(x1 - dx + dx * u - b.x, z1 - dz + dz * u - b.z); if (e < 1.8 && Math.abs(L.y[i] - b.y) < 1.5) ban.push(x.id + ' ' + i + '번 ' + e.toFixed(1) + 'm'); }
  }
  if (out > 1) off.push(x.id + ' ' + out + '/' + L.n); if (!(turn > 1 && turn > all * 0.4)) side.push(x.id + ' ' + turn.toFixed(1) + '/' + all.toFixed(1)); /* 짧게 끊는 드리프트라 휜 각의 몫으로 봄 (맞으면 0.55 넘음, 좌우가 바뀌면 음수) */ if (marks < 5 || !L.kind.some((k) => k === 1) || !L.kind.some((k) => k === 2)) side.push(x.id + ' 표시 ' + marks);
  const e = L.n - 1, end = T.p2p ? (() => { Track.groundAt(T, L.x[e], L.z[e], null, o, L.y[e]); return Math.abs(o.s - T.fin); })() : Math.hypot(L.x[0] - L.x[e], L.z[0] - L.z[e]); if (end > 25) far.push(x.id + (T.p2p ? ' 결승까지 ' : ' 출발선 ') + end.toFixed(0) + 'm');
}
ok('모든 코스에 라인이 있음', !none.length, none.join(' ')); ok('라인을 뽑은 뒤로 코스가 그대로임', !old.length, '다시 뽑기: node tools/ai/lines.js ' + old.join(' '));
ok('화살표가 길 위에 있음', !off.length, off.join(', ')); ok('화살표가 끊기지 않고 이어짐', !far.length, far.slice(0, 8).join(', '));
ok('바나나를 피해 감', !ban.length, ban.slice(0, 8).join(', ')); ok('드리프트 색과 도는 쪽이 맞고 버튼 표시가 있음', !side.length, side.join(', '));
if (TEXT) { console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0); }

// ---------- 화면 ----------
const B = require('./browser.js'), SIZES = [['가로 폰', 844, 390], ['작은 폰', 667, 375], ['세로로 든 폰', 390, 844], ['컴퓨터', 1280, 720]];
async function check([name, w, h], full) {
  const page = await B.open({ w, h, dsf: DIR ? 2 : 1 }), say = (m, c, x) => ok(name + ': ' + m, c, x), adv = (ms) => page.evaluate((ms) => { for (let k = 0; k < ms; k += 16.7) window.__adv(16.7); }, ms);
  const st = () => page.evaluate(() => { const d = window.__game.debug(), q = window.__game.lineState(); return { on: q.on, shown: q.shown, n: q.n, at: q.at, far: q.far, main: q.main, box: getComputedStyle(document.querySelector('#game .line')).display !== 'none', lgd: getComputedStyle(document.querySelector('#game .line .lgd')).display !== 'none', text: document.querySelector('#game .line .lon span').textContent, run: d.running }; });
  const race = (o) => page.evaluate((o) => { Object.assign(window.__practice.S, { track: 'blue', bots: 0, laps: 9, item: false, line: true, lite: false }, o); window.__practice.watch(!!o.watch); window.__practice.start(); const R = window.__game.debug().renderer; if (!window.__R) { window.__R = R.render.bind(R); R.render = () => {}; } }, o || {});
  const shot = async (n) => { if (DIR) { await page.evaluate(() => { const R = window.__game.debug().renderer, off = R.render; R.render = window.__R; window.__adv(16.7); R.render = off; }); await page.screenshot({ path: path.join(DIR, `line-${w}x${h}-${n}.png`) }); } };
  // 대기실: 단추로 켬
  const lob = await page.evaluate(() => { const b = document.getElementById('line'), was = b.textContent; b.click(); return { was, now: b.textContent, saved: JSON.parse(localStorage.getItem('kp-practice-set')).line }; }); say('처음에는 꺼져 있고 단추로 켜짐', lob.was === '끔' && lob.now === '켬' && lob.saved === true, lob);
  await page.focus('#line'); await page.keyboard.press('Enter'); const ent = await page.evaluate(() => { const v = { line: window.__practice.S.line, phase: window.__practice.state().phase }; window.__practice.lobby(); return v; }); say('단추를 누른 뒤 Enter로 출발해도 켜진 채', ent.line === true && ent.phase !== 'lobby', ent);
  await page.evaluate(() => window.LineView.load()); await new Promise((r) => setTimeout(r, 50)); say('봇의 시간이 나옴', /봇은 한 바퀴에 0:\d\d\.\d\d/.test(await page.evaluate(() => document.getElementById('lineinfo').textContent)));
  // 출발 전: 라인 · 색 설명이 보이고 다른 것과 안 겹침
  await race(); await adv(2500); let s = await st(); say('출발 전에 라인과 색 설명이 보임', s.on && s.n > 50 && s.main > 15 && s.lgd, s); await shot('start');
  const overlap = () => page.evaluate(() => { const g = document.getElementById('game'), r = (e) => { const q = e.getBoundingClientRect(), c = getComputedStyle(e); return c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0 || !q.width ? null : q; }, mine = [...g.querySelectorAll('.line .lon, .line .lgd')], bad = [];
    const all = [...g.querySelectorAll('.btn, .ui')].concat(document.getElementById('quit')).filter((e) => !e.closest('.line') && !e.classList.contains('big') && !e.classList.contains('keys') && e.offsetWidth < Math.max(innerWidth, innerHeight) * 0.8);
    for (const a of mine) { const p = r(a); if (!p) continue; if (p.left < 0 || p.top < 0 || p.right > innerWidth || p.bottom > innerHeight) bad.push('화면 밖'); for (const e of all) { const q = r(e); if (q && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) bad.push(a.className + ' × ' + e.className + e.id); } } return bad; }), over = await overlap();
  say('라인 단추 · 색 설명이 다른 것과 안 겹침', !over.length, over);
  // 라인대로 옮겨 가면 화살표가 따라옴. 단추 · L 키로 켜고 끔
  const ride = (from, to) => page.evaluate(([from, to]) => { const g = window.__game, L = g.lineState().L, seen = []; for (let i = from; i < to; i++) { const k = (i + L.n) % L.n, j = (k + 1) % L.n, m = g.debug().me, yaw = Math.atan2(L.x[j] - L.x[k], L.z[j] - L.z[k]); m.x = L.x[k]; m.z = L.z[k]; m.y = L.y[k]; m.yaw = yaw; m.vx = m.vz = 0; window.__adv(16.7); seen.push(Math.abs(g.lineState().at - k) <= 1 || Math.abs(g.lineState().at - k) >= L.n - 1); } return { n: seen.length, ok: seen.filter(Boolean).length }; }, [from, to]);
  await adv(2600); const r = await ride(-3, full ? s.n + 5 : 40); say('라인을 따라가면 화살표도 따라옴', r.ok === r.n, r); await adv(9000); s = await st(); say('조금 달리면 색 설명은 접힘', !s.lgd && s.box && s.text === '라인 켬', s); await shot('drive');
  const tap = () => page.evaluate(() => document.querySelector('#game .line .lon').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))), key = (c) => page.evaluate((c) => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c })); }, c);
  await tap(); await adv(50); s = await st(); say('단추를 누르면 라인이 꺼짐', !s.main && s.text === '라인 끔', s); await key('KeyL'); await adv(50); s = await st(); say('L 키로 다시 켜짐', s.main > 15 && s.text === '라인 켬', s);
  if (full) {
    const lay = await page.evaluate(() => { const d = window.__game.debug(), m = d.scene.getObjectByName('line'), cam = d.camera; return { front: cam.layers.test(m.layers), plain: m.layers.mask & 1 }; }); say('뒷거울에는 안 나옴', lay.front && !lay.plain, lay);
    await page.evaluate(() => window.__practice.lobby()); await page.evaluate(() => { document.getElementById('btnedit').click(); for (const e of ['flip', 'done']) document.querySelector(`#game .editbar b[data-e="${e}"]`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true })); });
    await race(); await adv(3000); let ov = await overlap(); s = await st(); say('왼손 배치에서도 안 겹침', !ov.length && s.lgd, { ov, s }); await shot('left');
    await tap(); await adv(50); await page.evaluate(() => window.__practice.lobby()); await race(); await adv(3000); s = await st(); say('달리다 꺼도 다음 판에는 대기실에서 고른 대로 켜짐', s.shown && s.main > 15, s);
    await page.evaluate(() => { window.__practice.lobby(); document.getElementById('btnedit').click(); for (const e of ['flip', 'done']) document.querySelector(`#game .editbar b[data-e="${e}"]`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true })); }); await race(); await adv(3000); s = await st();
    const many = s.main; await page.evaluate(() => window.__practice.lobby()); await race({ lite: true }); await adv(3000); s = await st(); say('가벼운 그래픽에서는 덜 그림', s.main > 8 && s.main < many, { many, s });
    await page.evaluate(() => window.__practice.lobby()); s = await st(); say('대기실로 나가면 사라짐', !s.on && !s.main, s);
    await race({ line: false }); await adv(3000); s = await st(); say('끄고 출발하면 안 나옴', s.run && !s.on && !s.main && !s.box, s); await page.evaluate(() => window.__practice.lobby());
    await race({ item: true }); await adv(3000); s = await st(); say('아이템전에는 안 나옴', s.run && !s.on && !s.main && !s.box, s); await page.evaluate(() => window.__practice.lobby());
    await race({ track: 'drill' }); await adv(3000); s = await st(); say('기술 연습장에는 안 나옴', s.run && !s.on && !s.main && !s.box, s); await page.evaluate(() => window.__practice.lobby());
    await race({ watch: true, bots: 1, laps: 2 }); await adv(9000); s = await st(); say('봇 주행 구경에서도 보임', s.main > 15 && s.at >= 0, s);
    // 봇이 2바퀴를 끝까지 달리는 동안 매 화면: 그려진 화살표가 모두 한 바퀴 안에서 이어지고(지난 · 다음 바퀴 것이 안 섞임), 내 차 앞에 끊기지 않고 있고, 다 달리면 사라짐
    await page.evaluate(() => window.__practice.lobby()); await race({ watch: true, bots: 1, laps: 2 }); const lap = { mix: [], gone: [], laps: 0, end: null };
    for (let q = 0; q < 30 && !lap.end; q++) { const r = await page.evaluate(() => { const g = window.__game, mix = [], gone = []; let laps = 0, end = null; for (let k = 0; k < 240 && !end; k++) { window.__adv(16.7); const s = g.lineState(), d = g.debug(), L = s.L, m = d.scene.getObjectByName('line'), e = m.instanceMatrix.array, lo = Math.max(0, s.from - 1), hi = Math.min(L.n - 1, s.from + 23), now = [d.ps.lap, d.ps.next, s.at, s.from, s.main]; laps = Math.max(laps, d.ps.lap);
        if (d.ps.lap >= 2) { window.__adv(50); end = { left: g.lineState().main, finished: g.debug().finished }; break; }
        if (s.main !== hi - lo + 1 || (d.ps.lap < 0 && s.from > 0) || (d.ps.next === 0 && d.ps.lap >= 0 && s.from < L.n / 2)) mix.push(now); if (!s.main) gone.push(now);
        for (let i = 0; i < s.main; i++) if (Math.hypot(e[i * 16 + 12] - L.x[lo + i], e[i * 16 + 14] - L.z[lo + i]) > 1) { mix.push(now); break; }
        const all = []; d.scene.traverse((q) => { if (/^line/.test(q.name) && q.isInstancedMesh && q.visible) all.push(q.count); }); if (all.length > 1 || (all[0] || 0) !== s.main) mix.push(['여러 줄', ...all]); } return { mix, gone, laps, end }; }); lap.mix.push(...r.mix); lap.gone.push(...r.gone); lap.laps = Math.max(lap.laps, r.laps); lap.end = r.end; }
    say('지금 바퀴의 라인 한 줄만 보임 (결승선에서 끊기고, 선을 넘으면 다음 바퀴 것)', lap.end && lap.laps >= 1 && !lap.mix.length && !lap.gone.length, { ...lap, mix: lap.mix.slice(0, 3), gone: lap.gone.slice(0, 3) }); say('다 달리면 라인이 사라짐', lap.end && lap.end.finished && !lap.end.left, lap.end); await page.evaluate(() => window.__practice.lobby());
    await page.evaluate(() => { const T = window.Track.build('snow'); T.len += 1; }); await race({ track: 'snow' }); await adv(3000); s = await st(); say('코스 모양이 바뀌었으면 틀린 라인 대신 알려 줌', !s.main && s.box && /없어요/.test(s.text), s);
  }
  const errs = page.errors.filter((e) => !/GPU stall|라인을 뽑은 뒤에/.test(e)); say('오류 없음', !errs.length, errs.slice(0, 3)); await page.context().close();
}
(async () => { await Promise.all(SIZES.map((z, i) => check(z, i === 0).catch((e) => ok(z[0] + ': 끝까지 돎', false, String(e.stack || e).slice(0, 500))))); await B.close(); console.log(bad ? '틀림 ' + bad : '모두 맞음'); process.exit(bad ? 1 : 0); })();
