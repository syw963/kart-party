// 코스마다 가장 센 봇(종말)의 최고 기록을 재서, 80초가 넘는 가장 적은 바퀴 수를 알려 줌 (track.js DEFS의 laps를 정할 때)
//   node tools/ai/laps.js [코스id...]      SEC=80  넘어야 하는 시간(초)   RUNS=10  바퀴 수마다 달리는 판 수 (카트 5종을 번갈아)   OUT=파일  결과를 JSON으로도
//   편도 코스는 바퀴가 없어서 기록만 보여 줌. ▲ = 지금 바퀴 수로는 모자란 코스 (ONE: 조금 모자라도 그대로 두기로 정한 코스)
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), { Worker, isMainThread, parentPort } = require('worker_threads');
const { Track, Kart, Brain } = require('./env.js'), { race } = require('./eval.js'), SEC = Number(process.env.SEC) || 80, RUNS = Number(process.env.RUNS) || 10, TOP = Kart.BOT.LEVELS.length - 1, ONE = ['tunnel', 'temple', 'gorge', 'bazaar'];
if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET)));
if (!isMainThread) {
  parentPort.on('message', (id) => {
    if (!id) process.exit(0); const T = Track.build(id), out = {};
    const best = (n) => out[n] || (out[n] = Math.min(...Array.from({ length: RUNS }, (_, r) => race(id, [{ t: 'x', name: 'net', opt: { slot: r, cut: true, level: TOP, start: 2 } }], 900 + r, n, [r % Kart.TYPES.length])[0].t)));
    let n = 1; if (!T.p2p) { n = Math.max(1, Math.min(9, Math.floor(SEC / best(1)))); while (n > 1 && best(n) >= SEC) n--; while (n < 9 && best(n) < SEC) n++; } best(T.laps); best(n);
    parentPort.postMessage({ id, name: T.name, p2p: !!T.p2p, now: T.laps, need: n, best: out });
  }); return;
}
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id), got = {}, todo = ids.slice().sort((a, b) => Track.build(b).len - Track.build(a).len); let live = 0;
for (let j = 0; j < Math.min(Number(process.env.JOBS) || os.cpus().length, todo.length); j++) {
  const w = new Worker(__filename, { env: process.env }), next = () => w.postMessage(todo.shift() || null); live++; next();
  w.on('message', (m) => { got[m.id] = m; next(); }); w.on('error', (e) => { console.error(e); process.exit(1); });
  w.on('exit', () => { if (--live) return; for (const id of ids) { const m = got[id]; console.log((m.p2p || m.now >= m.need || ONE.includes(m.id) ? '  ' : '▲ ') + id.padEnd(11) + (m.p2p ? ' 편도' : ` 지금 ${m.now}바퀴 · 필요 ${m.need}바퀴`) + '  ' + Object.keys(m.best).map((n) => `${n}바퀴 ${m.best[n].toFixed(2)}초`).join('  ')); } if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(got, null, 1)); });
}
