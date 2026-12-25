// 갈림길 · 지름길마다: 들어간 비율과, 제대로 들어간 바퀴의 시간을 본길로 간 바퀴와 견줌 (입구 150m 앞 ~ 만나는 곳 100m 뒤). links.js는 '한 바퀴'를 재고, 이것은 '그 구간'을 잼
//   node tools/ai/audit.js [코스id...]     RUNS=24 판 수   NET=신경망.js   AT=150 입구 몇 m 앞부터   JSON=파일
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), { Worker, isMainThread, parentPort } = require('worker_threads');
const { Track, Kart, Brain, rng } = require('./env.js'), H = Kart.P.H, RUNS = Number(process.env.RUNS) || 24, AT = Number(process.env.AT) || 150, pmod = (a, n) => ((a % n) + n) % n;
if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET)));
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
// 갈림길 k의 구간을 지날 때마다 [걸린 시간, 끝까지 들어갔는지, 입구 20m 앞의 빠르기]
function runs(T, mask, k) {
  const L = T.links[k], a = pmod(L.sA - AT, T.len), w = pmod(L.sB - L.sA, T.len) + AT + 100, out = [], laps = T.p2p || T.len > 2500 ? 1 : 2;
  for (let r = 0; r < RUNS; r++) {
    T.t0 = r * 3777; T.banGone.fill(0); T.now = T.t0; T.item = 0; T.drops = null; const g = Track.grid(T, 0), c = Kart.create(g.x, g.z, g.yaw, 0), A = Brain.agent({ mask, rnd: rng(100 + r), temp: 0.3, sloppy: 0.15 * (r % 3), lag: r % 2 }), I = Kart.newInput(); I.go = true; Kart.startBoost(c, 2);
    let s0 = null, t0 = -1, far = 0, dist = 0, lk = -1, got = 0, v = 0; const maxT = T.len * (laps + 1) / 10;
    for (let i = 0; i * H < maxT; i++) {
      T.now = T.t0 + i * H * 1000; if (i % 2 === 0) Kart.wake(c, [], 2 * H); Brain.drive(A, c, I, T, []); Kart.step(c, I, T); c.ev = 0; if (i % 2) continue;
      const q = A.P.lk[A.i]; if (q !== lk) { if (lk === k && far > 0.6) got = 1; lk = q; far = 0; } else if (q >= 0) { const il = A.P.il[q]; far = Math.max(far, (A.i - il[0]) / Math.max(1, il[il.length - 1] - il[0])); }
      const s = Brain.progress(A); if (s0 === null) { s0 = s; continue; } const e = pmod(s - s0 + T.len / 2, T.len) - T.len / 2; if (Math.abs(e) > 200) { s0 = s; continue; } const was = pmod(s0 - a, T.len), now = pmod(s - a, T.len); dist += e; s0 = s;
      if (t0 < 0 && was > T.len - 60 && now < 60 && e > 0) { t0 = i * H; got = 0; v = 0; } if (t0 >= 0 && !v && now > AT - 20) v = Math.hypot(c.vx, c.vz);
      if (t0 >= 0 && now >= w && now < w + 80) { out.push([i * H - t0, got, v]); t0 = -1; } if (dist > (T.p2p ? T.fin - 5 : T.len * laps + 260)) break;
    }
  } return out;
}
if (!isMainThread) { parentPort.on('message', (j) => { if (!j) process.exit(0); const T = Track.build(j.id); parentPort.postMessage(Object.assign(j, { on: runs(T, j.m1, j.k), off: runs(T, j.m0, j.k) })); }); return; }
const table = JSON.parse(fs.readFileSync(path.join(__dirname, 'links.json'))), jobs = [], got = [];
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id)) { const T = Track.build(id), best = (table[id] || [0])[0]; T.links.forEach((L, k) => { if (!Brain.usable(L) || !Brain.pathOf(T, 1 << k, 0).mask) return; let m1 = best | 1 << k; if (!((Brain.pathOf(T, m1, 0).mask >> k) & 1)) m1 = 1 << k; jobs.push({ id, k, m1, m0: m1 & ~(1 << k), n: jobs.length }); }); }
const todo = jobs.slice(); let live = 0;
for (let j = 0; j < Math.min(Number(process.env.JOBS) || os.cpus().length, todo.length); j++) { const w = new Worker(__filename, { env: process.env }); live++; const next = () => w.postMessage(todo.shift() || null); w.on('message', (m) => { got[m.n] = m; next(); }); w.on('error', (e) => { console.error(e); process.exit(1); }); w.on('exit', () => { if (--live) return; end(); }); next(); }
function end() {
  const out = []; for (const m of got) { const T = Track.build(m.id), L = T.links[m.k], In = m.on.filter((q) => q[1]), no = m.on.filter((q) => !q[1]), q = { id: m.id, k: m.k, gain: Math.round(pmod(L.sB - L.sA, T.len) - L.len), rate: In.length / Math.max(1, m.on.length), tin: mean(In.map((x) => x[0])), tmiss: mean(no.map((x) => x[0])), toff: mean(m.off.map((x) => x[0])), v: mean(m.on.map((x) => x[2])), use: (table[m.id] || [0]).some((b) => (b >> m.k) & 1) }; out.push(q);
    console.log(`${q.id.padEnd(11)}${q.k}  짧아지는 길이 ${String(q.gain).padStart(5)}m  들어감 ${(q.rate * 100).toFixed(0).padStart(3)}%  들어간 판 ${In.length ? q.tin.toFixed(2).padStart(6) : '     -'}초  본길 ${q.toff.toFixed(2).padStart(6)}초  이득 ${In.length ? (q.toff - q.tin).toFixed(2).padStart(6) : '     -'}초  놓친 판 ${no.length ? q.tmiss.toFixed(2) : '-'}  입구 빠르기 ${(q.v * 3.6).toFixed(0)}  ${q.use ? '지금 감' : '지금 안 감'}`); }
  if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(out));
}
