// 코스 기록(한 바퀴 시간)이 통신 상태와 상관없이 맞게 남는지 확인.
// 진짜 서버(server.js)를 띄우고, 로그인한 가짜 폰 1대가 코스 가운데 줄을 '일정한 속도'로 달림
//  → 선에서 선까지 한 바퀴는 언제나 정확히 (코스 길이 ÷ 속도)초. 저장된 기록이 이보다 짧으면 잘못 잰 것.
// 1바퀴째가 끝나는 출발선 앞뒤에서 통신을 1.2초 막았다가 한꺼번에 보냄 (와이파이가 잠깐 멎은 상황):
//  '몰림' = 막힌 동안의 소식이 모두 쌓였다가 한꺼번에 도착,  '끊김' = 처음 0.3초 치만 쌓이고 나머지는 사라짐
// node tools/record-check.js [코스id] [속도 m/s]     (한 번에 1분 30초쯤)
'use strict';
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), { performance } = require('perf_hooks');
const WebSocket = require('ws'), Track = require('../public/track.js');
const id = process.argv[2] || 'canyon', V = +process.argv[3] || 45, LAPS = 3, SEND_MS = 16, TOL = 25;
const T = Track.build(id);
if (!T || T.p2p) { console.error('바퀴를 도는 코스 id를 주세요'); process.exit(1); }
const lapMs = T.len / V * 1000;

function one(sc, port) {
  return new Promise((done) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kart-rec-'));
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), DATA_DIR: dir, COUNT_MS: '1500', NO_OPEN: '1', HUB_URL: '' }), stdio: ['ignore', 'pipe', 'pipe'] });
    let log = ''; srv.stdout.on('data', (b) => { log += b; }); srv.stderr.on('data', (b) => { log += b; });
    const res = { sc, laps: [], pbs: [], record: null, note: '' }; let host = null, ply = null, drive = null, over = null;
    const finish = (why) => { clearInterval(drive); clearTimeout(over); res.why = why; res.err = log.split('\n').filter((l) => /오류|Error/.test(l)).slice(0, 3); try { host.close(); ply.close(); } catch (e) { /* */ } srv.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } done(res); };
    over = setTimeout(() => finish('시간 초과'), (LAPS * lapMs) + 40000);
    setTimeout(() => {
      host = new WebSocket('ws://127.0.0.1:' + port + '/ws'); ply = new WebSocket('ws://127.0.0.1:' + port + '/ws');
      const say = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
      host.on('error', () => finish('연결 실패')); ply.on('error', () => {});
      host.on('open', () => say(host, { t: 'host' }));
      ply.on('open', () => { say(ply, { t: 'join', key: 'record-check-0001', name: '기록검증' }); say(ply, { t: 'signup', id: 'rec_check', pw: 'x' }); });
      let off = Infinity, goAt = 0, s0 = null, phase = 'lobby', started = false, held = null, stallDone = false, dropped = 0;
      const srvNow = () => performance.now() - off;
      ply.on('message', (raw) => {
        let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
        if (m.t === 'acct' && m.ok && !started) { started = true; for (const x of [{ t: 'set', k: 'random', v: false }, { t: 'track', id }, { t: 'laps', n: LAPS }, { t: 'bots', n: 0 }, { t: 'start' }]) say(host, x); }
        else if (m.t === 'w') { const o = performance.now() - m.tm; if (o < off) off = o; }
        else if (m.t === 'grid') { const o = {}; Track.locate(T, m.x, m.z, null, 0, o); s0 = o.s - T.len; } // 출발 자리 (출발선 9m 뒤)
        else if (m.t === 'lap') res.laps[m.lap] = m.ms;
        else if (m.t === 'pb') res.pbs.push(m.ms);
        else if (m.t === 'state') {
          goAt = m.goAt; const was = phase; phase = m.phase;
          if (phase === 'race' && was !== 'race' && !drive) drive = setInterval(tick, SEND_MS);
          if (phase === 'result' && was === 'race') { const r = (m.records || [])[0]; res.record = r ? r.ms : null; res.fin = m.results[0] && m.results[0].time; finish('끝'); }
        }
      });
      // 선을 넘는 순간(1바퀴째 끝)의 서버 시각과, 그 앞뒤로 통신이 막히는 구간
      const crossAt = () => goAt + (-s0 + T.len) / V * 1000;
      function tick() {
        if (s0 == null || !Number.isFinite(off) || phase !== 'race') return;
        const now = srvNow(), run = Math.max(0, now - goAt) / 1000, s = s0 + V * run, p = Track.posAt(T, ((s % T.len) + T.len) % T.len, 0);
        const msg = { t: 's', p: [p.x, p.z, p.yaw, Math.sin(p.yaw) * V, Math.cos(p.yaw) * V, 0, p.y, 0].map((v) => Math.round(v * 1000) / 1000), f: 0, ts: Math.round(now * 10) / 10 };
        const a = crossAt() + sc.from, b = crossAt() + sc.to;
        if (!stallDone && now >= a && now < b) { if (!held) held = []; if (held.length < sc.keep) held.push(msg); else dropped++; return; } // 막힌 동안: 쌓아 두거나(keep개까지) 버림
        if (held) { for (const h of held) say(ply, h); res.note = '쌓였다 한꺼번에 간 소식 ' + held.length + '개, 사라진 소식 ' + dropped + '개'; held = null; stallDone = true; }
        say(ply, msg);
      }
    }, 900);
  });
}

(async () => {
  console.log(`${T.name}: 가운데 줄을 초속 ${V}m로 ${LAPS}바퀴. 선에서 선까지 진짜 한 바퀴 = ${(lapMs / 1000).toFixed(3)}초`);
  const scenarios = [
    { name: '몰림 (선을 넘는 순간이 막힌 구간 안, 모두 쌓였다 도착)', from: -300, to: 900, keep: Infinity },
    { name: '끊김 (처음 0.3초 치만 쌓이고 나머지는 사라짐)', from: -800, to: 400, keep: 20 },
  ];
  const out = await Promise.all(scenarios.map((sc, k) => one(sc, 3960 + k))); let bad = 0;
  for (const r of out) {
    const f = (ms) => (ms == null ? '없음' : (ms / 1000).toFixed(3) + '초'), last = r.laps[LAPS];
    const cleanOk = last != null && Math.abs(last - lapMs) <= TOL;            // 마지막 바퀴는 양 끝이 다 깨끗함 → 진짜 시간과 같아야 함
    const recOk = r.record != null && r.record >= lapMs - TOL;                // 저장된 기록이 진짜 한 바퀴보다 짧으면 안 됨
    const ok = r.why === '끝' && cleanOk && recOk && !r.err.length; if (!ok) bad++;
    console.log(`\n${ok ? '✓' : '✗'} ${r.sc.name}: ${r.why}${r.note ? ' · ' + r.note : ''}`);
    console.log('   서버가 잰 바퀴 시간: ' + r.laps.slice(1).map((ms, k) => (k + 1) + '바퀴 ' + f(ms)).join(', ') + '   (1바퀴째는 출발 신호부터라 9m만큼 김)');
    console.log(`   저장된 코스 기록: ${f(r.record)}  ${recOk ? '(진짜 한 바퀴 이상 → 정상)' : '← 진짜 한 바퀴(' + f(lapMs) + ')보다 ' + ((lapMs - r.record) / 1000).toFixed(3) + '초 짧음: 잘못 잰 기록'}`);
    if (!cleanOk) console.log('   깨끗한 마지막 바퀴가 진짜 시간과 다름: ' + f(last));
    if (r.err.length) console.log('   서버 오류: ' + r.err.join(' / '));
  }
  console.log(bad ? `\n문제 ${bad}건` : '\n모두 통과');
  process.exit(bad ? 1 : 0);
})();
