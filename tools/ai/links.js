// 코스마다 어느 갈림길 · 지름길로 가는 것이 빠른지 신경망으로 달려 보고 links.json에 적음 (export.py가 public/botnet.js에 같이 담음)
//   LINKS=파일  적을 곳     화면의 %는 그 갈림길에 들어간 비율
//   고른 갈림길에 정말 다 들어간 길만 침 (10번에 한 번 넘게 놓치는 길은 빼고 견줌)
//   node tools/ai/links.js [코스id...]      RUNS=24  한 길마다 달리는 판 수     NEAR=0.004  이만큼(비율) 안에서 비슷한 길은 봇마다 나눠서 감
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Brain } = require('./env.js'), { race } = require('./eval.js'), RUNS = Number(process.env.RUNS) || 24, NEAR = Number(process.env.NEAR) || 0.004;
if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET)));
if (!isMainThread) {
  parentPort.on('message', (id) => {
    if (!id) process.exit(0); const T = Track.build(id), ks = T.links.map((L, k) => (Brain.usable(L) ? k : -1)).filter((k) => k >= 0), laps = T.p2p ? 1 : Math.min(2, T.laps), res = new Map(), hit = new Map();
    const time = (m) => { const real = Brain.pathOf(T, m, 0).mask; if (!res.has(real)) { let s = 0, in_ = 0, of = 0; for (let r = 0; r < RUNS; r++) { const q = race(id, [{ t: 'x', name: 'net', opt: { mask: real, temp: 0.3, start: 2, sloppy: 0.15 * (r % 3), lag: r % 2 } }], 50 + r, laps, [0])[0]; s += q.t; for (let k = 0; k < T.links.length; k++) if ((real >> k) & 1) { of += laps; in_ += Math.min(laps, q.took[k] || 0); } } res.set(real, s / RUNS + (of && in_ / of < 0.9 ? 1000 : 0)); hit.set(real, of ? in_ / of : 1); } return res.get(real); };
    let best = 0; time(0); for (let pass = 0; pass < 2; pass++) for (const k of ks) { const m = best ^ (1 << k); if (time(m) < time(best)) best = Brain.pathOf(T, m, 0).mask; } // 하나씩 바꿔 보며 더 빠른 쪽으로
    const all = [...res].sort((a, b) => a[1] - b[1]); parentPort.postMessage({ id, all, hit: [...hit] });
  }); return;
}
const ids = (process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id)).filter((id) => Track.build(id).links.some((L) => Brain.usable(L))), out = {}, file = process.env.LINKS || path.join(__dirname, 'links.json'), todo = ids.slice().sort((a, b) => Track.build(b).links.length * Track.build(b).len - Track.build(a).links.length * Track.build(a).len); let live = 0;
for (let j = 0; j < Math.min(Number(process.env.JOBS) || os.cpus().length, todo.length); j++) { const w = new Worker(__filename, { env: process.env }); live++; const next = () => w.postMessage(todo.shift() || null); w.on('message', (m) => { const b = m.all[0][1]; out[m.id] = m.all.filter((q) => q[1] < b * (1 + NEAR)).map((q) => q[0]); console.log(m.id.padEnd(11), m.all.map((q) => `${q[0].toString(2).padStart(3, '0')} ${(q[1] % 1000).toFixed(2)}초` + (q[0] ? ` ${Math.round(new Map(m.hit).get(q[0]) * 100)}%` : '')).join('  ')); next(); }); w.on('error', (e) => { console.error(e); process.exit(1); }); w.on('exit', () => { if (--live) return; const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}; Object.assign(old, out); fs.writeFileSync(file, JSON.stringify(old) + '\n'); }); next(); }
