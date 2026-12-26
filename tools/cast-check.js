// 큰 화면 3D 중계(public/cast.js) 검사: 진짜 서버로 봇 경기를 한 판 받아 적은 뒤, 메인 화면을 가짜 시계로 돌리며 카메라를 잼.
//   node tools/cast-check.js [코스 ...]        (없으면 모든 코스)
//   ITEM=1 아이템전   LEVEL=3 봇 실력   LAPS=1   MEN=3 (봇 가운데 이만큼을 사람인 척)   NET=0 (사람인 척하는 차의 소식을 폰처럼 초당 20번 · 늦게 받는 흉내를 끔)
//   REC=폴더 (받아 적은 경기를 두는 곳. 있으면 다시 달리지 않음)   PICS=폴더 (장면마다 사진 한 장씩)   VERBOSE=1 (장면 목록)
// 표: 가림 = 카메라와 보는 차 사이가 막힌 화면의 비율, 벗어남 = 보는 차가 화면 밖(다시 보기에서는 결과에 덮인 쪽도), 묻힘 = 카메라가 벽 · 집에 붙음, 부딪힘 = 카메라 바로 앞(차 크기에 맞춘 0.9m)으로 차가 지나감,
//     떨림 = 차가 한 화면 사이에 앞뒤로 튀는 정도(cm, 95%), 돌기 = 카메라가 도는 빠르기(도/초, 95%)
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), http = require('http'), WebSocket = require('ws'), { chromium } = require('playwright'), { initScript, MIME, ROOT } = require('./browser.js'), Track = require('../public/track.js');
const E = process.env, ITEM = E.ITEM === '1', LEVEL = +(E.LEVEL || 3), LAPS = +(E.LAPS || 1), MEN = +(E.MEN || 3), NET = E.NET !== '0', REC = E.REC || '/tmp/cast-rec', FPS = +(E.FPS || 30), V = !!E.VERBOSE;

// ---------- 경기 받아 적기 ----------
function record(id, port) {
  const file = path.join(REC, [id, LAPS, LEVEL, ITEM ? 'item' : 'speed'].join('-') + '.json'); if (fs.existsSync(file)) return Promise.resolve(file);
  return new Promise((done, fail) => {
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...E, PORT: String(port), GRACE_SEC: '12', HUB_URL: '', DATA_DIR: path.join(REC, 'data-' + port) }, stdio: 'ignore' }), log = []; let t0 = 0, ws = null;
    const end = (e) => { clearTimeout(cap); try { ws.close(); } catch (x) { /* */ } srv.kill(); if (e) return fail(new Error(id + ': ' + e)); fs.writeFileSync(file, JSON.stringify(log)); done(file); }, cap = setTimeout(() => end('시간 초과'), 9 * 60e3);
    setTimeout(() => {
      ws = new WebSocket('ws://127.0.0.1:' + port + '/ws'); ws.on('error', (e) => end(e.message));
      ws.on('open', () => { for (const m of [{ t: 'host' }, { t: 'track', id }, { t: 'laps', n: LAPS }, { t: 'bots', n: 7 }, { t: 'botlevel', v: LEVEL }, { t: 'set', k: 'item', v: ITEM }]) ws.send(JSON.stringify(m)); setTimeout(() => { t0 = performance.now(); ws.send(JSON.stringify({ t: 'start' })); }, 500); });
      ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); log.push([t0 ? Math.round((performance.now() - t0) * 10) / 10 : 0, m]); if (t0 && m.t === 'state' && m.phase === 'result') setTimeout(() => end(), 100); });
    }, 900);
  });
}
// 봇 몇을 사람인 척: 이름을 바꾸고, 소식은 폰 8대일 때처럼 0.05초마다 · 5~45ms 늦게 (가끔 0.15초 밀림)
function dress(log) {
  const last = log.find((q) => q[1].t === 'state' && q[1].phase === 'race')[1], men = last.players.slice(0, MEN).map((p) => p.id), hist = new Map(), NAMES = ['정우', '민수', '지아', '서연']; let sd = 7; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (const [, m] of log) {
    if (m.t === 'state') for (const p of m.players.concat(m.results || [])) { const k = men.indexOf(p.id); if (k >= 0) { p.bot = false; p.name = NAMES[k]; } }
    if (m.t === 'w' && NET) for (const a of m.c) { if (!men.includes(a[0])) continue; const h = hist.get(a[0]) || { q: [], next: 0, cur: null }, T0 = m.tm - a[8]; hist.set(a[0], h);
      if (T0 >= h.next) { h.next = T0 + 50; h.q.push([m.tm + 5 + rnd() * 40 + (rnd() < 0.01 ? 150 : 0), T0, a.slice()]); } while (h.q.length && h.q[0][0] <= m.tm) h.cur = h.q.shift(); if (h.cur) { const f = a[7] & 32; for (let i = 1; i < 8; i++) a[i] = h.cur[2][i]; a[7] |= f; a[12] = h.cur[2][12]; a[13] = h.cur[2][13]; a[8] = Math.max(0, Math.min(400, m.tm - h.cur[1])); } }
  }
  return log;
}

// ---------- 메인 화면 ----------
let log = null;
const server = http.createServer((q, r) => {
  const p = q.url.split('?')[0]; if (p === '/hub.js') return r.end('window.HUB = null;'); if (p === '/favicon.ico') return r.end(); if (p === '/log.json') return r.end(JSON.stringify(log)); if (p === '/api/info') return r.end(JSON.stringify({ url: 'http://192.168.0.7:3001/' })); if (p === '/qr.svg' || p.startsWith('/shape/')) { r.writeHead(200, { 'content-type': 'image/svg+xml' }); return r.end('<svg xmlns="http://www.w3.org/2000/svg"/>'); }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { console.log('   없는 파일: ' + p); r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(fs.readFileSync(f));
});
function fakeSocket() { // 받아 적은 소식을 가짜 시계에 맞춰 흘려 줌
  window.__castForce = true;
  window.WebSocket = class { constructor() { this.readyState = 1; window.__ws = this; setTimeout(() => this.onopen(), 1); } send() {} close() {} };
  window.__play = (log) => { const t0 = performance.now(); for (const [at, m] of log) if (at > 0) setTimeout(() => window.__ws.onmessage({ data: JSON.stringify(m) }), at + 0.01); else window.__ws.onmessage({ data: JSON.stringify(m) }); return t0; };
}
async function open(browser, id, w = 1280, h = 720, dsf = 1) {
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf })).newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader|fallback/i.test(m.text()))) errors.push(m.text()); });
  await page.addInitScript(initScript); await page.addInitScript(fakeSocket); await page.goto('http://127.0.0.1:' + server.address().port + '/host.html');
  for (let k = 0; !(await page.evaluate(() => { window.__adv(5); return !!window.__cast; })); k++) { if (k > 200) throw new Error('중계가 안 켜짐: ' + errors.join(' | ')); await new Promise((r) => setTimeout(r, 50)); }
  await page.evaluate(async (id) => { // 대기실에서 코스를 미리 지어 둠
    const log = window.__log = await (await fetch('/log.json')).json(), D = window.__D = window.__cast.debug(), G = D.game; window.__cast.stage = D.stage; G.prepare(id, false); for (let k = 0; k < 30000 && !D.stage.ready(id, false); k++) { window.__adv(4); if (k % 50 === 49) await fetch('/log.json', { method: 'HEAD' }); } if (!D.stage.ready(id, false)) throw new Error('코스를 못 지음'); // (fetch: 진짜 시간도 흘려 보냄. 원본 캠퍼스 묶음은 받는 데 시간이 걸림)
    const r = D.stage.renderer; window.__render = r.render.bind(r); window.__draw = false; r.render = (s, c) => { if (window.__draw) window.__render(s, c); }; window.__play(log);
  }, id);
  page.errors = errors; return page;
}
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };
async function check(browser, id) {
  const page = await open(browser, id), pics = E.PICS; if (pics) fs.mkdirSync(pics, { recursive: true });
  const rows = [], shots = []; let phase = 'race', n = 0, cost = 0, frames = 0;
  for (let guard = 0; guard < 3000; guard++) {
    const r = await page.evaluate(([fps, count]) => {
      const out = [], real = window.__real; let cost = 0;
      for (let i = 0; i < count; i++) {
        const a = real(); window.__adv(1000 / fps); cost += real() - a; const d = window.__cast.debug(), snap = window.__host.snap(), res = snap.phase === 'result'; if (!d.rec) continue; if (!window.__cast.state().shown) { out.push(null); continue; }
        const s = res ? d.reel && d.reel.shot : d.director && d.director.shot; if (!s) continue; const stop = res && (d.reel.stop || d.reel.loop > 0 && d.reel.i >= 0), cam = d.stage.camera, o = d.stage.others.get(s.a), g = o && o.kart.group.position; if (stop) { out.push('stop'); break; } if (!g) continue;
        const q = g.clone().setY(g.y + 0.6).project(cam), f = cam.getWorldDirection(g.clone()); let near = 1e9; for (const x of d.stage.others.values()) if (x.p.t >= 0) near = Math.min(near, x.kart.group.position.distanceTo(cam.position));
        const key = s.type + ':' + (s.type === 'finish' ? '' : s.a) + ':' + Math.round(s.at) + (res ? 'r' + d.reel.i : ''), cars = [...d.stage.others].filter(([, x]) => x.p.t >= 0 && !(x.p.flags & (2048 | 1024))).map(([id, x]) => [id, x.p.dx, x.p.dz, x.p.vx, x.p.vz]);
        out.push({ res, key, type: s.type, a: s.a, b: s.b, clip: res ? d.reel.i : -1, t: res ? d.reel.t : d.viewT, block: s.type !== 'grid' && d.sight && d.sight.done ? +d.sight.blocked(cam.position.x, cam.position.y, cam.position.z, g.x, g.y + 0.9, g.z) : 0, off: s.type !== 'grid' && (q.x < -1 || q.x > 1 - 2 * (res ? d.cover : 0) || Math.abs(q.y) > 1 || q.z > 1) ? 1 : 0, bury: d.sight && d.sight.done && d.sight.tight(cam.position.x, cam.position.y, cam.position.z, 0.35) ? 1 : 0, near, fx: f.x, fy: f.y, fz: f.z, cars, cap: document.querySelector('#cast .cap').innerText.replace(/\s+/g, ' '), dist: g.distanceTo(cam.position), fov: cam.fov, px: cam.position.x, py: cam.position.y, pz: cam.position.z });
        if (window.__stopAtNew && out.length > 1 && out[out.length - 2] && out[out.length - 2].key !== key) break;
      }
      return { out, cost };
    }, [FPS, pics ? 12 : 120]);
    cost += r.cost; let stop = !r.out.length && guard > 400; for (const q of r.out) { frames++; if (q === 'stop') stop = true; else if (q) rows.push(q); else n++; }
    if (pics) { const q = rows[rows.length - 1]; if (q && (!shots.length || shots[shots.length - 1].key !== q.key || (q.clip >= 0 && q.t - shots[shots.length - 1].t > 900)) && rows.filter((x) => x.key === q.key).length > 14) { shots.push({ key: q.key, t: q.t }); await page.evaluate(() => { document.querySelector('#cast .wipe').style.visibility = 'hidden'; window.__draw = true; window.__adv(1); window.__draw = false; }); await page.screenshot({ path: path.join(pics, id + '-' + String(shots.length).padStart(2, '0') + '-' + (q.clip >= 0 ? 'replay' + q.clip : q.res ? 'win' : 'live') + '-' + q.type + '.jpg'), type: 'jpeg', quality: 80 }); } }
    if (stop) break;
  }
  const extra = await page.evaluate(() => { const d = window.__cast.debug(); return { clips: d.reel && d.reel.list ? d.reel.list.map((q) => ({ kind: q.kind, title: q.title, t: Math.round(q.key), a: q.a, b: q.b, score: Math.round(q.score), shot: q.shot && q.shot.type })) : [], tris: d.sight && d.sight.n, seen: d.director ? [...d.director.seen] : [], names: window.__host.snap().players.map((p) => [p.id, p.name]) }; });
  await page.context().close(); return { id, rows, blank: n, extra, errors: page.errors, cost: cost / Math.max(1, frames) };
}
function report(r) {
  const nm = Object.fromEntries(r.extra.names), part = (list) => {
    const seg = []; for (const q of list) { if (!seg.length || seg[seg.length - 1].key !== q.key) seg.push({ key: q.key, type: q.type, a: q.a, b: q.b, clip: q.clip, cap: '', rows: [] }); const s = seg[seg.length - 1]; s.rows.push(q); s.cap = q.cap; }
    const turn = []; for (const s of seg) for (let i = 1; i < s.rows.length; i++) { const a = s.rows[i - 1], b = s.rows[i]; const w = Math.acos(Math.max(-1, Math.min(1, a.fx * b.fx + a.fy * b.fy + a.fz * b.fz))) * 57.3 * FPS; turn.push(w); if (w > (s.top || 0)) { s.top = w; s.topAt = b.t; } }
    const mean = (k) => 100 * list.reduce((s, q) => s + q[k], 0) / Math.max(1, list.length); return { seg, block: mean('block'), off: mean('off'), bury: mean('bury'), hit: list.filter((q) => q.near < 2 * require('../public/kart.js').P.SIZE).length, turn: pct(turn, 0.95), turnMax: Math.max(0, ...turn) };
  };
  const liveRows = r.rows.filter((q) => !q.res), live = part(liveRows), rep = part(r.rows.filter((q) => q.res && q.clip >= 0)), jit = []; // 떨림: 앞 두 화면의 자리와 속도로 어림한 자리에서 벗어난 만큼
  for (let i = 2; i < liveRows.length; i++) { const A = liveRows[i - 2], B = liveRows[i - 1], C = liveRows[i]; for (const c of C.cars) { const a = A.cars.find((x) => x[0] === c[0]), b = B.cars.find((x) => x[0] === c[0]); if (!a || !b || Math.hypot(c[3], c[4]) < 10) continue; const ex = c[1] - 2 * b[1] + a[1], ez = c[2] - 2 * b[2] + a[2], v = Math.hypot(c[3], c[4]); jit.push(Math.abs(ex * c[3] + ez * c[4]) / v * 100); } }
  const len = live.seg.map((s) => s.rows.length / FPS), types = {}; for (const s of live.seg) types[s.type] = (types[s.type] || 0) + 1;
  console.log([r.id, liveRows.length ? (liveRows.length / FPS).toFixed(0) + '초' : '-', live.seg.length + '장면(중간 ' + pct(len, 0.5).toFixed(1) + '초, 1초 안 ' + len.filter((x) => x < 1).length + ')', '가림 ' + live.block.toFixed(1) + '%', '벗어남 ' + live.off.toFixed(1) + '%', '묻힘 ' + live.bury.toFixed(1) + '%', '부딪힘 ' + live.hit, '떨림 ' + pct(jit, 0.95).toFixed(1) + 'cm', '돌기 ' + live.turn.toFixed(0) + '/' + live.turnMax.toFixed(0), Object.entries(types).map(([k, v]) => k + ' ' + v).join(' '), '계산 ' + r.cost.toFixed(2) + 'ms', r.blank ? '지도 ' + r.blank : ''].join(' | '));
  console.log('   다시 보기: ' + r.extra.clips.map((c) => c.title + ' ' + (nm[c.a] || '?') + (c.b != null ? '·' + nm[c.b] : '') + ' ' + (c.t / 1000).toFixed(1) + '초 [' + c.shot + ' ' + c.score + ']').join(' / ') + ' | 가림 ' + rep.block.toFixed(1) + '% 벗어남 ' + rep.off.toFixed(1) + '% 묻힘 ' + rep.bury.toFixed(1) + '% 부딪힘 ' + rep.hit);
  if (V) { for (const s of live.seg.concat(rep.seg)) { const bad = ['block', 'off', 'bury'].map((k) => [k, s.rows.filter((q) => q[k]).length]).filter((x) => x[1]); console.log('     ' + (s.clip >= 0 ? '▶' + s.clip : ' ') + ' ' + (s.rows[0].t / 1000).toFixed(1) + '초 ' + s.type + ' ' + (s.rows.length / FPS).toFixed(1) + '초 ' + s.cap + ' 거리 ' + s.rows[0].dist.toFixed(0) + '→' + s.rows[s.rows.length - 1].dist.toFixed(0) + (s.top > 300 ? '  돌기 ' + s.top.toFixed(0) + ' (' + (s.topAt / 1000).toFixed(1) + '초)' : '') + (bad.length ? '  ✗ ' + bad.map((x) => x.join(' ')).join(', ') : '')); } console.log('     나온 시간: ' + r.extra.seen.map(([id, ms]) => nm[id] + ' ' + (ms / 1000).toFixed(0)).join(', ')); }
  if (r.errors.length) console.log('   오류: ', [...new Set(r.errors)].slice(0, 4));
}
if (require.main === module) (async () => {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((t) => !t.drill).map((t) => t.id); fs.mkdirSync(REC, { recursive: true }); const files = new Map();
  const todo = ids.slice(); let port = 4100; await Promise.all(Array.from({ length: Math.min(+(E.JOBS || 10), ids.length) }, async () => { while (todo.length) { const id = todo.shift(); try { files.set(id, await record(id, port++)); } catch (e) { console.log('✗ ' + e.message); } } }));
  if (E.ONLY === 'rec') process.exit(0);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const id of ids) { if (!files.has(id)) continue; log = dress(JSON.parse(fs.readFileSync(files.get(id), 'utf8'))); try { report(await check(browser, id)); } catch (e) { console.log(id + ' ✗ ' + e.stack.split('\n').slice(0, 3).join(' ')); } }
  await browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
module.exports = { record, dress, open, server, serveLog: (l) => { log = l; } };
