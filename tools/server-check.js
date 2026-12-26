// 진짜 서버(server.js)를 코스마다 하나씩 띄우고, 가짜 폰 1대 + 봇 7대로 한 판을 끝까지 돌려 봄.
// 서버가 운전하는 봇이 (1) 모두 완주하는지 (2) 끼어서 '길 가운데로 복귀'(순간이동)를 몇 번 하는지 (3) 서버가 오류 없이 도는지를 확인. 낭떠러지로 떨어졌다 돌아온 것은 복귀가 아니라 '추락'으로, 기차 · 프레스에 깔린 것은 '납작'으로 따로 보여 줌 (봇끼리 부딪혀 떨어질 수 있음).
// node tools/server-check.js [봇 실력 0~7] [코스id...]   (JOBS=한꺼번에 띄울 서버 수, ITEM=1: 아이템전으로. 폰이 받은 아이템 소식의 수도 보여 줌)
const { spawn } = require('child_process'), path = require('path'), WebSocket = require('ws'), Track = require('../public/track.js');
const level = process.argv[2] != null ? +process.argv[2] : 2, ids = process.argv.slice(3).length ? process.argv.slice(3) : Track.list().filter((x) => !x.drill).map((x) => x.id);
function one(id, port) {
  return new Promise((done) => {
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), GRACE_SEC: '45', HUB_URL: '' }), stdio: ['ignore', 'pipe', 'pipe'] });
    let log = ''; srv.stdout.on('data', (b) => { log += b; }); srv.stderr.on('data', (b) => { log += b; });
    const res = { id, ev: {}, resets: 0, resetAt: [], flats: 0, falls: 0, fallAt: [], ticks: 0, results: null, err: null, maxGap: 0 }, last = new Map(); let host = null, ply = null, lastTm = 0, timer = null;
    let over = false; const finish = (why) => { if (over) return; over = true; if (timer) clearTimeout(timer); res.why = why; res.log = log.split('\n').filter((l) => /오류|Error|error|TypeError|ReferenceError/.test(l)).slice(0, 5); try { host && host.close(); ply && ply.close(); } catch (e) { /* */ } srv.kill(); done(res); };
    timer = setTimeout(() => finish('시간 초과'), 9 * 60 * 1000);
    setTimeout(() => {
      host = new WebSocket('ws://127.0.0.1:' + port + '/ws'); ply = new WebSocket('ws://127.0.0.1:' + port + '/ws');
      host.on('error', (e) => { res.err = String(e); finish('연결 실패'); }); ply.on('error', () => {});
      ply.on('open', () => ply.send(JSON.stringify({ t: 'join', key: 'verify-' + id + '-0001', name: '검증' })));
      host.on('open', () => { host.send(JSON.stringify({ t: 'host' }));
        setTimeout(() => { for (const m of [{ t: 'set', k: 'random', v: false }, { t: 'track', id }, { t: 'laps', n: 1 }, { t: 'bots', n: 7 }, { t: 'botlevel', v: level }, { t: 'set', k: 'item', v: process.env.ITEM === '1' }, { t: 'start' }]) host.send(JSON.stringify(m)); }, 600); });
      let started = false;
      ply.on('message', (raw) => { let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
        if (m.t === 'w') { res.ticks++; if (lastTm) res.maxGap = Math.max(res.maxGap, m.tm - lastTm); lastTm = m.tm;
          for (const a of m.c) { const p = last.get(a[0]); if (p && !(a[7] & 32)) { const dd = Math.hypot(a[1] - p[1], a[2] - p[2]), sp = Math.hypot(a[4], a[5]); if (dd > 4 && dd > sp * 0.1 && !(Track.build(id).warp)) { if (p[7] & 2048) { res.falls++; res.fallAt.push(Math.round(p[11])); } else if (p[7] & 1024) res.flats++; else { res.resets++; res.resetAt.push(Math.round(p[11])); } } } last.set(a[0], a); } }
        else if (m.t === 'items') { for (const e of m.e) res.ev[e[0]] = (res.ev[e[0]] || 0) + 1; }
        else if (m.t === 'state') { if (m.phase === 'race') started = true; if (started && m.phase === 'result') { res.results = m.results; res.track = m.track; finish('끝'); } } });
    }, 900);
  });
}
const KO = { box: '상자', drop: '바나나 놓음', rk: '로켓', sh: '방패', hit: '맞음', blk: '막음', miss: '빗나감' };
(async () => {
  console.log('봇 실력 ' + level + ', 코스마다 서버 하나 · 봇 7대 · 1바퀴(편도는 완주)');
  const out = []; let next = 0, bad = 0; // 한꺼번에 몇 개씩만 (27개를 다 띄우면 서버가 늦게 켜져서 연결이 안 됨)
  await Promise.all(Array.from({ length: Math.min(ids.length, Number(process.env.JOBS) || Math.max(2, require('os').cpus().length)) }, async () => { while (next < ids.length) { const k = next++; out[k] = await one(ids[k], (Number(process.env.PORT0) || 3940) + k); } }));
  for (const r of out) {
    const bots = (r.results || []).filter((p) => p.name !== '검증'), fin = bots.filter((p) => p.time != null), times = fin.map((p) => p.time / 1000);
    const okAll = r.results && fin.length === bots.length && bots.length === 7 && !r.resets && !r.log.length; if (!okAll) bad++;
    console.log((okAll ? '✓ ' : '✗ ') + r.id + (r.track && r.track !== r.id ? '(실제 ' + r.track + ')' : '') + ': ' + r.why + ', 봇 완주 ' + fin.length + '/' + bots.length + (times.length ? ' (' + Math.min(...times).toFixed(1) + '~' + Math.max(...times).toFixed(1) + '초)' : '') + ', 복귀(순간이동) ' + r.resets + '번' + (r.resetAt.length ? ' s=' + r.resetAt.slice(0, 8).join(',') : '') + (r.flats ? ', 납작 ' + r.flats + '번' : '') + (r.falls ? ', 낭떠러지 추락 ' + r.falls + '번 s=' + r.fallAt.slice(0, 8).join(',') : '') + ', 소식 ' + r.ticks + '번(가장 긴 간격 ' + r.maxGap + 'ms)' + (process.env.ITEM === '1' ? ', 아이템 ' + Object.keys(KO).map((k) => KO[k] + ' ' + (r.ev[k] || 0)).join(' · ') : '') + (r.log.length ? ' 서버 오류: ' + r.log.join(' / ') : '') + (r.err ? ' ' + r.err : ''));
  }
  console.log(bad ? '문제 있는 코스 ' + bad + '개' : '모든 코스 통과'); process.exit(bad ? 1 : 0);
})();
