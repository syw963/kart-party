// 진짜 브라우저(헤드리스 크로미움)에서 연습 화면을 띄워, 게임의 화면 루프를 '가짜 시계'로 한 장씩 돌리는 도구.
// - 화면 주사율(30/60/144Hz, 들쭉날쭉, 멈칫)을 마음대로 흉내 냄
// - 다른 차 소식에 통신 지연 · 흔들림 · 몰림을 끼워 넣음 (봇을 '멀리 있는 폰'처럼)
// - 매 화면의 내 차 · 카메라 · 다른 차 그려진 자리를 기록
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = process.env.KART_ROOT || path.join(__dirname, '..', 'public'); // (KART_ROOT: 다른 판의 public 폴더로 돌려 볼 때)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

const NET_SHIM = "const tell = (m) => { if (!on) return; if (window.__net) window.__net(m, (x) => { if (on) game.onMessage(x); }); else game.onMessage(m); };";
function serve() {
  return new Promise((res) => {
    const srv = http.createServer((q, r) => {
      let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/practice.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) { r.writeHead(404); return r.end(); }
      let body = fs.readFileSync(file);
      if (p === '/practice.html') { // 소식이 지나가는 자리에 통신 흉내를 끼움
        let s = body.toString(); const a = "const tell = (m) => { if (on) game.onMessage(m); };";
        if (!s.includes(a)) throw new Error('practice.html의 tell을 못 찾음'); body = s.replace(a, NET_SHIM);
      }
      r.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(body);
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

// 페이지 안에서 먼저 도는 것: 가짜 시계 + 통신 흉내
function initScript() {
  let vt = 1000, tid = 1, rafs = []; const timers = new Map();
  let seed = 12345; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rnd = (() => { let s2 = 987654321; return () => { s2 = (s2 * 1103515245 + 12345) >>> 0; return s2 / 4294967296; }; })();
  // 원본 캠퍼스를 얹는 코스(theme.campus): 묶음을 받아 붙일 때까지 (페이지 안에서 기다릴 때. fetch가 진짜 시간을 흘려 보냄)
  window.__settle = async () => { for (let k = 0; k < 4000; k++) { const d = window.__game.debug(); if (!d.T || !d.T.theme || !d.T.theme.campus || !window.Campus || d.scene.getObjectByName('campus')) return; if (window.__game.hurry) window.__game.hurry(); await (await fetch('/sw.js')).text(); } throw new Error('캠퍼스가 안 붙음'); };
  window.__real = performance.now.bind(performance); // (진짜 시계: tools/perfcheck.js가 계산 시간을 잴 때 씀)
  performance.now = () => vt; Date.now = () => (window.__date0 || 1.7e12) + vt;
  window.requestAnimationFrame = (cb) => { rafs.push({ id: tid, cb }); return tid++; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r.id !== id); };
  const add = (cb, ms, rep, args) => { ms = Math.max(rep ? 1 : 0, +ms || 0); timers.set(tid, { cb, ms, at: vt + ms, rep, args }); return tid++; };
  window.setInterval = (cb, ms, ...a) => add(cb, ms, true, a); window.setTimeout = (cb, ms, ...a) => add(cb, ms, false, a);
  window.clearInterval = window.clearTimeout = (id) => { timers.delete(id); };
  window.__vt = () => vt;
  window.__adv = (dt) => { // dt(ms)만큼 시간을 보냄: 그 사이의 타이머를 순서대로 부르고, 끝에 화면 한 장
    const end = vt + dt;
    for (let guard = 0; guard < 100000; guard++) {
      let best = null, bid = 0; for (const [id, t] of timers) if (t.at <= end && (!best || t.at < best.at)) { best = t; bid = id; }
      if (!best) break;
      vt = Math.max(vt, best.at); if (best.rep) best.at += best.ms; else timers.delete(bid);
      best.cb.apply(null, best.args || []);
    }
    vt = end; const r = rafs; rafs = []; for (const x of r) x.cb(vt);
  };
  // ----- 통신 흉내 -----
  // cfg = { up, upJ, down, downJ, spikeP, spikeMs, sendMs }: 올라가는 길 · 내려오는 길의 지연(ms)과 흔들림, 가끔 몰림(TCP라 뒤 소식도 같이 밀림)
  window.__netCfg = null; window.__truth = new Map(); window.__netLog = { sent: 0, got: 0 };
  const hist = new Map(); let downAt = 0, pongAt = 0;
  const delay = (base, jit, c) => base + jit * rnd() + (rnd() < (c.spikeP || 0) ? (c.spikeMs || 0) * (0.5 + rnd()) : 0);
  window.__net = (m, deliver) => {
    const c = window.__netCfg;
    if (m.t === 'w') {
      for (const a of m.c) { let h = window.__truth.get(a[0]); if (!h) window.__truth.set(a[0], h = []); h.push(m.tm - a[8], a[1], a[2], a[12]); }
      if (!c) return deliver(m);
      const out = { t: 'w', tm: m.tm, left: m.left, c: [], r: m.r, tg: m.tg };
      for (const a of m.c) {
        let h = hist.get(a[0]); if (!h) hist.set(a[0], h = { q: [], last: -1e9, upAt: 0, cur: null });
        const T0 = m.tm - a[8];
        if (T0 - h.last >= (c.sendMs || 16) - 2) { h.last = T0; h.upAt = Math.max(h.upAt, T0 + delay(c.up, c.upJ, c)); h.q.push({ at: h.upAt, T: T0, a }); }
        while (h.q.length && h.q[0].at <= m.tm) h.cur = h.q.shift();
        if (!h.cur) continue;
        const b = h.cur.a.slice(); b[8] = Math.round(m.tm - h.cur.T); b[9] = a[9]; b[10] = a[10]; b[11] = a[11]; out.c.push(b);
      }
      downAt = Math.max(downAt, m.tm + delay(c.down, c.downJ, c)); window.__netLog.sent++;
      setTimeout(() => { window.__netLog.got++; deliver(out); }, Math.max(0, downAt - vt));
    } else if (!c) deliver(m);
    else if (m.t === 'pong') { pongAt = Math.max(pongAt, vt + delay(c.up, c.upJ, c) + delay(c.down, c.downJ, c)); setTimeout(() => deliver(m), pongAt - vt); }
    else { downAt = Math.max(downAt, vt + delay(c.down, c.downJ, c)); setTimeout(() => deliver(m), downAt - vt); }
  };
  // ----- 화면 여러 장 돌리며 기록 -----
  // pat = { kind: 'fixed', ms } | { kind: 'jitter', lo, hi } | { kind: 'spiky', ms, p, spike }
  const frnd = (() => { let s3 = 42; return () => { s3 = (s3 * 1664525 + 1013904223) >>> 0; return s3 / 4294967296; }; })();
  window.__frames = (n, pat, others) => {
    const g = window.__game, rec = [], oth = [], v = g.debug().camera.position.clone(), q = v.clone();
    let done = false;
    for (let k = 0; k < n; k++) {
      const dt = pat.kind === 'fixed' ? pat.ms : pat.kind === 'jitter' ? pat.lo + (pat.hi - pat.lo) * frnd() : (frnd() < pat.p ? pat.spike : pat.ms);
      window.__adv(dt);
      const d = g.debug(); if (!d.running || !d.me) { done = true; break; }
      const me = d.me, cam = d.camera, kp = d.myKart.group.position;
      cam.updateMatrixWorld(); if (cam.matrixWorldInverse && cam.matrixWorld) cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      v.set(0, 0, -1).applyQuaternion(cam.quaternion); q.set(kp.x, kp.y + 0.5, kp.z).project(cam);
      rec.push(vt, dt, me.x, me.y, me.z, me.yaw, Math.hypot(me.vx, me.vz), me.air ? 1 : 0, me.s, me.d, kp.x, kp.y, kp.z, d.myKart.group.rotation.y, cam.position.x, cam.position.y, cam.position.z, v.x, v.y, v.z, q.x, q.y, d.shake, d.myKart.pitch, d.camRoll, d.srvNow(), d.acc, me.hit || 0, d.finished ? 1 : 0, me.drift ? 1 : 0);
      if (others) for (const [id, o] of d.others) { const p = o.kart.group.position; oth.push(k, id, p.x, p.y, p.z, o.kart.group.rotation.y, o.p.t < 0 ? 0 : 1, o.p.flags); }
      if (d.finished || d.phase !== 'race') { done = true; break; }
    }
    return { rec, oth, done };
  };
}
const COLS = ['t', 'dt', 'x', 'y', 'z', 'yaw', 'v', 'air', 's', 'd', 'kx', 'ky', 'kz', 'kyaw', 'cx', 'cy', 'cz', 'fx', 'fy', 'fz', 'nx', 'ny', 'shake', 'pitch', 'roll', 'now', 'acc', 'hit', 'fin', 'drift'];

let srv = null, browser = null;
async function open(o = {}) {
  if (!srv) srv = await serve();
  if (!browser) browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: o.w || 844, height: o.h || 390 }, deviceScaleFactor: o.dsf || 1, hasTouch: !!o.touch }); // (touch: 폰처럼. 없으면 컴퓨터로 보고 키보드 안내 줄이 나옴)
  const page = await ctx.newPage(); const errors = [], files = Object.assign({ 'record-config.js': "window.KartRecordConfig = { project: '', key: '', admin: '관리자' };" }, o.files); for (const f in files) await page.route('**/' + f + '*', (r) => r.fulfill({ contentType: 'text/javascript', body: files[f] })); // (시험이 진짜 기록 저장소를 건드리지 않게 늘 빈 주소로) (files: 이 파일들은 다른 내용으로)
  if (o.date) await page.addInitScript((d) => { window.__date0 = d; }, o.date);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  await page.addInitScript(initScript); await page.addInitScript(() => { try { localStorage.setItem('kp-practice-ver', '99999'); } catch (e) { /* 무시 */ } }); // (업데이트 소식 창이 안 뜨게)
  await page.goto('http://127.0.0.1:' + srv.address().port + '/practice.html');
  // (페이지의 시계가 가짜라서 waitForFunction은 못 씀: 게임 파일을 다 받아 준비될 때까지 여기서 기다림)
  for (let k = 0; ; k++) { if (await page.evaluate(() => !!(window.__practice && window.__game))) break; if (k > 400) throw new Error('연습 화면이 안 뜸: ' + errors.join(' | ')); await new Promise((r) => setTimeout(r, 50)); }
  page.errors = errors; return page;
}
// 원본 캠퍼스를 얹는 코스(theme.campus)는 묶음을 받아 붙일 때까지 기다림
async function settle(page) { for (let k = 0; k < 600; k++) { if (await page.evaluate(() => { const d = window.__game.debug(); if (window.__game.hurry) window.__game.hurry(); return !d.T || !d.T.theme || !d.T.theme.campus || !window.Campus || !!d.scene.getObjectByName('campus'); })) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('캠퍼스가 안 붙음: ' + page.errors.join(' | ')); }
// 한 판 달리기. o = { track, bots, level, laps, watch, pat, net, render, maxSec, others }
async function run(o) {
  const page = o.page || await open(o);
  await page.evaluate((o) => {
    const S = window.__practice.S; S.track = o.track; S.bots = o.bots || 0; S.level = o.level == null ? 1 : o.level; S.laps = o.laps || 1; S.bump = o.bump !== false; S.ban = o.ban !== false;
    window.__netCfg = o.net || null; window.__truth = new Map();
    window.__practice.watch(o.watch !== false); window.__practice.start();
    if (!o.render) { const r = window.__game.debug().renderer; r.render = () => {}; }
  }, o);
  if (o.render) await settle(page);
  const pat = o.pat || { kind: 'fixed', ms: 1000 / 60 }, rec = [], oth = []; let frames = 0, done = false;
  const avg = pat.kind === 'fixed' ? pat.ms : pat.kind === 'jitter' ? (pat.lo + pat.hi) / 2 : pat.ms * (1 - pat.p) + pat.spike * pat.p, max = Math.ceil((o.maxSec || 400) * 1000 / avg);
  while (!done && frames < max) {
    const r = await page.evaluate(([n, pat, others]) => window.__frames(n, pat, others), [Math.min(o.render ? 120 : 1500, max - frames), pat, !!o.others]);
    const base = frames; frames += r.rec.length / COLS.length; for (const x of r.rec) rec.push(x); for (let i = 0; i < r.oth.length; i += 8) { r.oth[i] += base; } for (const x of r.oth) oth.push(x); done = r.done;
    if (o.onChunk) await o.onChunk(page, frames);
  }
  const truth = o.others ? await page.evaluate(() => [...window.__truth].map(([id, h]) => [id, h])) : [];
  const state = await page.evaluate(() => { const st = window.__practice.state(); return { phase: st.phase, results: st.results, players: st.players.map((p) => ({ id: p.id, bot: p.bot, fin: p.finishT, best: p.best, lap: p.ps.lap })) }; });
  const errors = page.errors.slice(); if (!o.page && !o.keep) await page.context().close();
  return { cols: COLS, n: frames, rec, oth, truth, state, errors, finished: done, page };
}
async function close() { if (browser) await browser.close(); if (srv) srv.close(); browser = srv = null; }
const col = (r, name) => { const k = COLS.indexOf(name), W = COLS.length, out = new Float64Array(r.n); for (let i = 0; i < r.n; i++) out[i] = r.rec[i * W + k]; return out; };
module.exports = { open, settle, run, close, col, COLS, initScript, MIME, ROOT };
