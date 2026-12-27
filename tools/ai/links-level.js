// 실력마다 빠른 길이 다른 코스 찾기: 봇의 실력(보통 ~ 종말)마다 코스의 기본 바퀴 수를 그대로 일곱 대가 길을 나눠 달려 보고, links.json이 고른 길보다 뚜렷하게 빠른 길이 있으면 links-level.json에 적음 (export.py가 public/botnet.js에 같이 담음)
//  지름길 안에서는 드리프트로 게이지를 못 모아서, 드리프트를 잘하는 봇은 본길이 더 빠르고 느린 봇은 지름길이 더 빠른 코스가 있음 (태엽 장난감 공장 · 화산 갈림길). 기차처럼 때를 타는 코스는 바퀴 수도 맞춰서 재야 함
//  혼자 달려서 재면 틀림: 종말 봇이 혼자 달리면 장난감 공장은 두 길이 비슷한데, 진짜 경기에서는 좁은 지름길에서 서로 부딪혀 본길이 1.5초 빠름. 설산은 거꾸로 나옴
//   node tools/ai/links-level.js [코스id...]     links.js 다음에 돌릴 것 (모든 코스 40분쯤)     RUNS=24  한 길마다 달리는 차 수 (비슷하게 나온 코스는 80으로 다시)     LV=1,2,3,4,5,6,7
//   고른 길이 0.4% 넘게, 오차의 두 배 넘게 빠를 때만 적음. 모양: { 코스: { 실력: 갈림길 비트 } }
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), { Worker, isMainThread, parentPort } = require('worker_threads');
const { Track, Kart, Brain } = require('./env.js'), { race } = require('./eval.js'), RUNS = Number(process.env.RUNS) || 24, LV = (process.env.LV || '1,2,3,4,5,6,7').split(',').map(Number);
if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET)));
function heat({ id, lv, ms, r }) { // 진짜 경기처럼 일곱 대가 길을 나눠 섞여 달림. 판마다 출발 자리와 카트를 바꿔 가며
  const b = Kart.BOT.LEVELS[lv], own = (k) => (k + r) % ms.length, d = Array.from({ length: 7 }, (_, k) => ({ t: 'x', name: 'net', opt: Object.assign({ mask: ms[own(k)], start: b.start }, b.ai) }));
  return race(id, d, 50 + r * 131, 0, d.map((_, k) => (k + (r / ms.length | 0)) % 5)).map((q, k) => [ms[own(k)], q.t, q.stuck + q.dnf]); // (한 판이라도 끼는 길은 안 고름)
}
if (!isMainThread) { parentPort.on('message', (j) => { if (!j) process.exit(0); parentPort.postMessage(Object.assign(j, { out: heat(j) })); }); return; }
const table = JSON.parse(fs.readFileSync(path.join(__dirname, 'links.json'))), file = process.env.OUT || path.join(__dirname, 'links-level.json'), ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(table), todo = [], got = [], t0 = Date.now();
for (const id of ids) {
  const T = Track.build(id), best = table[id][0], ms = new Set([0, ...table[id]]); T.links.forEach((L, k) => { if (Brain.usable(L)) ms.add(best ^ (1 << k)); }); // 지금 고른 길 · 본길 · 하나씩 바꿔 본 길
  const all = [...new Set([...ms].map((q) => Brain.pathOf(T, q, 0).mask))], n = Math.ceil(RUNS * all.length / 7); // (n: 한 길마다 RUNS번쯤 달리는 판 수)
  if (all.length > 1) for (const lv of LV) for (let r = 0; r < Math.ceil(n / all.length) * all.length; r++) todo.push({ id, lv, ms: all, r, w: T.len * (T.p2p ? 1 : T.laps) });
}
todo.sort((a, b) => a.w - b.w); let live = 0;
for (let j = 0; j < Math.min(Number(process.env.JOBS) || os.cpus().length, todo.length); j++) { const w = new Worker(__filename, { env: process.env }), next = () => w.postMessage(todo.pop() || null); live++; next(); w.on('message', (m) => { got.push(m); next(); }); w.on('error', (e) => { console.error(e); process.exit(1); }); w.on('exit', () => { if (--live === 0) end(); }); }
function end() {
  let out = {}; try { out = JSON.parse(fs.readFileSync(file)); } catch (e) { /* 처음 */ }
  for (const id of ids) {
    const T = Track.build(id), use = new Set(table[id].map((q) => Brain.pathOf(T, q, 0).mask)), o = Object.assign({}, out[id]);
    for (const lv of LV) {
      const by = new Map(); for (const g of got) if (g.id === id && g.lv === lv) for (const [m, t, bad] of g.out) { const e = by.get(m) || { m, bad: 0, a: [] }; e.bad += bad; e.a.push(t); by.set(m, e); }
      if (!by.size) continue; const a = [...by.values()].map((e) => { const n = e.a.length, t = e.a.reduce((x, y) => x + y) / n; return { m: e.m, bad: e.bad, t, e: Math.sqrt(e.a.reduce((x, y) => x + (y - t) ** 2, 0) / n / Math.max(1, n - 1)) }; }).sort((p, q) => p.t - q.t); // (완주 시간의 평균과 오차)
      const now = a.filter((q) => use.has(q.m)).pop(), b = a.find((q) => !q.bad) || now, win = now.t - b.t > Math.max(0.004 * b.t, 2 * Math.hypot(now.e, b.e)); // (now: 봇마다 나눠서 가는 길 가운데 느린 쪽)
      if (win) o[lv] = b.m; else delete o[lv]; console.log(`${win ? '▲' : ' '} ${id.padEnd(11)}실력 ${lv}  ${a.slice(0, 4).map((q) => `${use.has(q.m) ? '*' : ' '}${q.m.toString(2)} ${q.t.toFixed(2)}±${q.e.toFixed(2)}초${q.bad ? ` 낌${q.bad}` : ''}`).join('  ')}`);
    }
    if (Object.keys(o).length) out[id] = o; else delete out[id];
  }
  fs.writeFileSync(file, JSON.stringify(out) + '\n'); console.log(`${file}: 코스 ${Object.keys(out).length}개, ${((Date.now() - t0) / 1000).toFixed(0)}초 걸림`);
}
