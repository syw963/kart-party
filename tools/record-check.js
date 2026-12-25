// 코스 기록이 출발 자리 · 통신 상태와 상관없이 맞게 남는지 확인.
// 진짜 서버(server.js)를 경우마다 하나씩 띄우고, 로그인한 가짜 폰 1대가 코스 가운데 줄을 '일정한 속도'로 달림
//  → 선에서 선까지 한 바퀴는 언제나 정확히 (코스 길이 ÷ 속도)초, 편도 코스는 (출발선 ~ 결승선 거리 ÷ 속도)초.
//    저장된 기록이 이것과 다르면 잘못 잰 것 (짧으면 가짜 기록, 길면 출발 신호부터 선까지 간 시간이 섞인 것).
// 경우: 견인을 받음 / 통신이 깨끗함 / 1바퀴째가 끝나는 출발선 앞뒤에서 통신이 1.2초 막혔다 풀림(와이파이가 잠깐 멎음) / 편도 코스
//  '몰림' = 막힌 동안의 소식이 모두 쌓였다가 한꺼번에 도착,  '끊김' = 처음 0.3초 치만 쌓이고 나머지는 사라짐
// node tools/record-check.js [속도 m/s]     (한 번에 1분 40초쯤)
'use strict';
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), { performance } = require('perf_hooks');
const WebSocket = require('ws'), Track = require('../public/track.js');
const V0 = +process.argv[2] || 45, SEND_MS = 16, TOL = 25;
const KT = 3; // 가짜 폰이 고르는 카트 종류 (최고속도). 위치를 직접 보내서 달리므로 시간에는 영향 없음 — 기록에 종류가 붙는지만 봄
const f = (ms) => (ms == null ? '없음' : (ms / 1000).toFixed(3) + '초');

function one(sc, port) {
  return new Promise((done) => {
    const V = sc.v || V0;
    const T = Track.build(sc.id), laps = T.p2p ? 1 : sc.laps, runMs = (T.p2p ? T.fin : T.len * laps) / V * 1000;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kart-rec-'));
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), DATA_DIR: dir, COUNT_MS: '1500', NO_OPEN: '1', HUB_URL: '', GRACE_SEC: '60' }), stdio: ['ignore', 'pipe', 'pipe'] });
    let log = ''; srv.stdout.on('data', (b) => { log += b; }); srv.stderr.on('data', (b) => { log += b; });
    const res = { sc, T, laps: [], record: null, fin: null, note: '' }; let host = null, ply = null, drive = null, over = null;
    const finish = (why) => { clearInterval(drive); clearTimeout(over); res.why = why; res.err = log.split('\n').filter((l) => /오류|Error/.test(l)).slice(0, 3); try { host.close(); ply.close(); } catch (e) { /* */ } srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } done(res); };
    over = setTimeout(() => finish('시간 초과'), runMs + 40000);
    setTimeout(() => {
      host = new WebSocket('ws://127.0.0.1:' + port + '/ws'); ply = new WebSocket('ws://127.0.0.1:' + port + '/ws');
      const say = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
      host.on('error', () => finish('연결 실패')); ply.on('error', () => {});
      host.on('open', () => say(host, { t: 'host' }));
      ply.on('open', () => { say(ply, { t: 'join', key: 'record-check-0001', name: '기록검증' }); say(ply, { t: 'kt', v: KT }); say(ply, { t: 'signup', id: 'rec_check', pw: 'x' }); }); // (카트 종류를 골라 두고: 기록에 그 종류가 붙는지도 봄)
      let off = Infinity, goAt = 0, s0 = null, phase = 'lobby', started = false, held = null, stallDone = !sc.stall, dropped = 0;
      const srvNow = () => performance.now() - off;
      ply.on('message', (raw) => {
        let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
        if (m.t === 'acct' && m.ok && !started) { started = true; for (const x of [{ t: 'set', k: 'random', v: false }, { t: 'track', id: sc.id }, { t: 'laps', n: laps }, { t: 'bots', n: sc.bots || 0 }, { t: 'botlevel', v: 7 }, { t: 'set', k: 'tow', v: sc.tow !== false }, { t: 'start' }]) say(host, x); }
        else if (m.t === 'w') { const o = performance.now() - m.tm; if (o < off) off = o; }
        else if (m.t === 'grid') { const o = {}; Track.locate(T, m.x, m.z, null, 0, o); s0 = o.s - T.len; } // 출발 자리 (출발선 9m 뒤 → -9)
        else if (m.t === 'lap') { res.laps[m.lap] = m.ms; if (m.tow) res.towed = (res.towed || 0) + 1; }
        else if (m.t === 'state') {
          goAt = m.goAt; const was = phase; phase = m.phase;
          if (phase === 'race' && was !== 'race' && !drive) drive = setInterval(tick, SEND_MS);
          if (phase === 'result' && was === 'race') { const r = (m.records || [])[0]; res.record = r ? r.ms : null; res.recKt = m.mine ? m.mine.pbK : null; res.otherKt = r ? r.kt : undefined; /* 기록 순위에는 카트 종류가 없어야 함 (본인 폰의 mine.pbK에만) */ res.fin = (m.results.find((q) => q.name === '기록검증') || {}).time; res.gridMs = -s0 / V * 1000; finish('끝'); }
        }
      });
      function tick() {
        if (s0 == null || !Number.isFinite(off) || phase !== 'race') return;
        const now = srvNow(), run = Math.max(0, now - goAt) / 1000, s = s0 + V * run, p = Track.posAt(T, ((s % T.len) + T.len) % T.len, 0);
        const msg = { t: 's', p: [p.x, p.z, p.yaw, Math.sin(p.yaw) * V, Math.cos(p.yaw) * V, 0, p.y, 0].map((v) => Math.round(v * 1000) / 1000), f: 0, ts: Math.round(now * 10) / 10 };
        if (!stallDone) { // 통신이 막히는 구간: 정한 선(at번째 출발선 통과, 0 = 출발 직후)을 넘는 순간의 앞뒤
          const cross = goAt + (-s0 + T.len * sc.stall.at) / V * 1000, a = cross + sc.stall.from, b = cross + sc.stall.to;
          if (now >= a && now < b) { if (!held) held = []; if (held.length < sc.stall.keep) held.push(msg); else dropped++; return; } // 막힌 동안: 쌓아 두거나(keep개까지) 버림
          if (held) { for (const h of held) say(ply, h); res.note = '쌓였다 한꺼번에 간 소식 ' + held.length + '개, 사라진 소식 ' + dropped + '개'; held = null; stallDone = true; }
        }
        say(ply, msg);
      }
    }, 900);
  });
}

(async () => {
  const jam = { at: 1, from: -300, to: 900, keep: Infinity }, cut = { at: 1, from: -800, to: 400, keep: 20 };
  const scenarios = [
    { name: '깨끗한 통신 (3바퀴)', id: 'canyon', laps: 3, stall: null, want: 'all' },                                  // 첫 바퀴까지 모두 진짜 한 바퀴 시간이어야 함
    { name: '몰림 (1바퀴째 끝의 선에서 통신이 막힘, 모두 쌓였다 도착)', id: 'canyon', laps: 3, stall: jam, want: 'last' }, // 1 · 2바퀴는 어긋나게 재짐 → 기록은 깨끗한 3바퀴째
    { name: '끊김 (처음 0.3초 치만 쌓이고 나머지는 사라짐)', id: 'canyon', laps: 3, stall: cut, want: 'last' },
    { name: '편도 코스, 깨끗한 통신', id: 'rally', stall: null, want: 'p2p' },                                          // 기록 = 출발선 ~ 결승선
    { name: '편도 코스, 출발선에서 통신이 막힘', id: 'rally', stall: { at: 0, from: -150, to: 900, keep: Infinity }, want: 'none' }, // 출발선을 넘은 순간을 모름 → 기록 없음
    { name: '빠른 봇에게 뒤처져 견인을 받음', id: 'canyon', laps: 2, v: 30, bots: 1, want: 'tow' },                    // 견인을 받은 바퀴 → 기록 없음
    { name: '같은 판, 견인 끔', id: 'canyon', laps: 2, v: 30, bots: 1, tow: false, want: 'all' },                      // 뒤처졌어도 기록이 남음
  ];
  console.log(`가운데 줄을 초속 ${V0}m로 달림. 기록이 맞는지: 선에서 선까지(편도는 출발선에서 결승선까지) 거리 ÷ 속도와 비교`);
  const out = await Promise.all(scenarios.map((sc, k) => one(sc, 3960 + k))); let bad = 0;
  for (const r of out) {
    const T = r.T, sc = r.sc, V = sc.v || V0, lapMs = T.len / V * 1000, near = (a, b) => a != null && Math.abs(a - b) <= TOL, notes = [];
    let ok = r.why === '끝' && !r.err.length, real;
    if (T.p2p) {
      real = T.fin / V * 1000;
      if (!near(r.fin, real + r.gridMs)) { ok = false; notes.push('완주 시간(출발 신호부터)이 ' + f(real + r.gridMs) + '가 아님: ' + f(r.fin)); }
      if (sc.want === 'none') { if (r.record != null) { ok = false; notes.push('출발선을 넘은 순간을 모르는데 기록이 남음'); } }
      else if (!near(r.record, real)) { ok = false; notes.push('기록이 출발선 ~ 결승선 시간 ' + f(real) + '과 다름'); }
    } else {
      real = lapMs;
      const laps = r.laps.slice(1), want = sc.want === 'all' || sc.want === 'tow' ? laps.map((_, k) => k) : [laps.length - 1]; // 진짜 시간과 같아야 하는 바퀴
      if (laps.length !== sc.laps) { ok = false; notes.push('바퀴 소식이 ' + laps.length + '개만 옴'); }
      for (const k of want) if (!near(laps[k], lapMs)) { ok = false; notes.push((k + 1) + '바퀴가 진짜 시간과 다름: ' + f(laps[k])); }
      if (sc.want === 'tow') { if (r.towed !== sc.laps) { ok = false; notes.push('견인을 받은 바퀴로 알린 것이 ' + (r.towed || 0) + '개뿐'); } if (r.record != null) { ok = false; notes.push('견인을 받은 바퀴가 기록으로 남음'); } }
      else if (!near(r.record, lapMs)) { ok = false; notes.push(r.record != null && r.record < lapMs ? '기록이 진짜 한 바퀴보다 ' + ((lapMs - r.record) / 1000).toFixed(3) + '초 짧음: 잘못 잰 기록' : '기록이 진짜 한 바퀴와 다름'); }
    }
    if (r.record != null && r.recKt !== KT) { ok = false; notes.push('기록에 붙은 카트 종류가 ' + KT + '가 아님: ' + r.recKt); }
    if (r.otherKt !== undefined) { ok = false; notes.push('기록 순위에 카트 종류가 드러남: ' + r.otherKt); }
    if (!ok) bad++;
    console.log(`\n${ok ? '✓' : '✗'} ${T.name} · ${sc.name}: ${r.why}${r.note ? ' · ' + r.note : ''}`);
    console.log(`   진짜 ${T.p2p ? '출발선 ~ 결승선' : '한 바퀴'} ${f(real)} · 저장된 기록 ${f(r.record)} · 완주 시간(출발 신호부터) ${f(r.fin)}`);
    if (!T.p2p) console.log('   서버가 잰 바퀴 시간: ' + r.laps.slice(1).map((ms, k) => (k + 1) + '바퀴 ' + f(ms)).join(', '));
    for (const n of notes) console.log('   ← ' + n);
    if (r.err.length) console.log('   서버 오류: ' + r.err.join(' / '));
  }
  console.log(bad ? `\n문제 ${bad}건` : '\n모두 통과');
  process.exit(bad ? 1 : 0);
})();
