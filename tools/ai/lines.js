// 라인 연습의 길 뽑기: 가장 센 봇(종말)을 코스마다 여러 번 달리게 해서, 가장 빨랐던 한 바퀴(편도 코스는 처음부터 끝까지)를 바닥 화살표로 바꿔 public/lines.json에 적음
//   node tools/ai/lines.js [코스id...]     봇을 다시 가르쳤거나, 주행 숫자 · 코스를 바꿨으면 다시 돌릴 것 (모든 코스 2분쯤. 코스를 적으면 그 코스만 고치고 나머지는 그대로)
//   RUNS=48  코스마다 달리는 판 수 (긴 코스는 절반)    NET=파일  다른 신경망     OUT=파일  적을 곳     EACH=1  판마다 보기
//   KART_PUB=폴더  봇과 주행 계산을 가져올 public 폴더 (다른 브랜치의 봇으로 뽑아 볼 때)
// 고르는 법: 바퀴 시간에, 벽에 박은 세기만큼(살짝 스치면 0.5초쯤, 세게 박으면 5초 넘게) · 바나나나 추락 4초 · 모아 둔 부스터를 쓴 만큼을 더해서 가장 작은 것. 거의 같으면(0.3% 안) 덜 박고 버튼을 덜 누른 쪽
//  갈 길: 라인은 혼자 달릴 때 보는 것이라, 혼자 달릴 때 빠른 길(links.json)과 경기에서 빠른 길(links-level.json)이 다르면 둘 다 달려 보고 빠른 쪽을 적음 (태엽 장난감 공장은 여럿이면 지름길, 혼자면 본길이 빠름)
//  봇이 늘 바나나를 밟는 코스는 바나나를 치우고 달리게 한 뒤, 라인을 바나나 옆으로 비켜 놓음 (dodge)
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
let env = null; try { env = require('./env.js'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; console.error('봇을 가르치는 도구(tools/ai/env.js)나 봇의 머리(public/botbrain.js)를 못 찾았어요: ' + e.message.split('\n')[0]); process.exit(1); }
const { Track, Kart, Brain, rng } = env, LV = require('../../public/lineview.js'), P = Kart.P, H = P.H, RUNS = Number(process.env.RUNS) || 48, GAP = 6;
if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET)));

// ---------- 달리기 ----------
// 한 판: 1/120초마다 자리와 누른 것을 적음. 바퀴마다 [처음 칸, 끝 칸]과 그동안 박은 횟수
const ROW = 6; // x · y · z · 누른 것(비트) · 게이지 · 시간
const DR_L = 1, DR_R = 2, BRAKE = 4, OFF = 8, BOOST = 16, IB = 32, EX = 64, ON = 128; // OFF: 레일 · 기다림 · 떨어짐처럼 길을 안 그릴 곳
function ride(T, seed, laps, clear, mask) { // clear: 바나나를 치우고, mask: 갈 길 (안 적으면 봇이 고르는 대로)
  const g = Track.grid(T, 0), c = Kart.create(g.x, g.z, g.yaw, 0), I = Kart.newInput(), ps = Track.newProgress(), rnd = rng(seed * 7919 + 17), rec = [], out = Object.assign([], { rec }), maxT = T.len * laps / 12 + 60;
  T.banGone.fill(clear ? 1 : 0); T.t0 = 0; T.item = 0; T.drops = null; Kart.startBoost(c, 2); c.y = Track.groundAt(T, g.x, g.z, null, {}, null);
  const A = Brain.agent({ slot: seed % 6, cut: true, level: 7, mir: seed % 2 ? -1 : 1, temp: [0, 0.3, 0.7, 0.15, 1][seed % 5], sloppy: seed % 4 === 3 ? 0.3 : 0, rnd }); // (판마다 조금씩 다르게 달리게)
  if (mask !== undefined) { A.want = mask; A.iv = A.slot % 3; A.slot = -1; }
  I.go = true;
  let from = 0, bad = 0, slip = 0, s0 = null, sx = c.x, sz = c.z, sAt = 0; const stock = () => c.boosters + c.gauge + Math.max(0, c.boostT) * 0.4 + (c.ex || 0) * 0.35;
  for (let i = 0; i * H < maxT; i++) {
    const t = i * H; T.now = t * 1000; Brain.drive(A, c, I, T, null); const h0 = c.hit; Kart.step(c, I, T);
    if (c.hit > h0 && c.hit > 1.5) bad += c.hit * 0.25; if (c.ev & (64 | 512 | 2048)) { bad += 4; slip++; } // 벽에 박음 · 바나나 · 깔림 · 추락 (잃은 시간 말고 더 매기는 벌, 초)
    let k = (c.drift < 0 ? DR_L : c.drift > 0 ? DR_R : 0) | (I.brake ? BRAKE : 0) | (c.rail || I.hold || c.fallT > 0 || c.flatT > 0 ? OFF : 0) | (c.ev & 1 ? BOOST : 0) | (c.ev & 4096 ? IB : 0) | (c.ev & 65536 ? EX : 0) | (c.boostT > 0 ? ON : 0); c.ev = 0;
    rec.push(c.x, c.y, c.z, k, c.gauge, t);
    if (Math.hypot(c.x - sx, c.z - sz) > 5 || I.hold) { sx = c.x; sz = c.z; sAt = t; } else if (t - sAt > 4) return out; // 끼임
    let line = false; const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d); if (!Track.linkPass(T, ps, c.x, c.z, c.ly, c.s, c.d)) line = Track.advance(T, ps, s);
    if (T.p2p) { if (line) from = i; if (Track.finished(T, ps, 1)) { out.push({ a: 0, b: i, line: from, t: t - rec[from * ROW + 5], bad, slip, lack: 0 }); break; } continue; }
    if (!line) continue;
    if (s0 !== null) out.push({ a: from, b: i, line: from, t: t - rec[from * ROW + 5], bad, slip, lack: s0 - stock() }); // lack: 모아 둔 것을 쓴 만큼 (쓰고 끝난 바퀴는 다음 바퀴가 느려짐)
    from = i; bad = slip = 0; s0 = stock(); if (ps.lap >= laps) break;
  }
  return out;
}

// ---------- 길 → 화살표 ----------
const kindOf = (k) => (k & OFF ? OFF : k & (DR_L | DR_R | BRAKE));
function arrows(T, rec, lap) {
  // 1. 같은 것을 누른 동안끼리 묶음. 손끝이 스친 것(0.1초도 안 되는 것)은 앞의 것에 붙임
  const runs = []; for (let i = lap.a; i <= lap.b; i++) { const k = kindOf(rec[i * ROW + 3]), q = runs[runs.length - 1]; if (q && q.k === k) q.b = i; else runs.push({ k, a: i, b: i }); }
  const sec = (q) => (q.b - q.a + 1) * H;
  for (let pass = 0; pass < 2; pass++) for (let j = 1; j < runs.length; j++) { // 톡톡 끊어 밟은 브레이크는 하나로
    const p = runs[j - 1], q = runs[j], r = runs[j + 1]; if (r && p.k & BRAKE && r.k === p.k && !(q.k & (BRAKE | OFF)) && sec(q) < 0.2) { p.b = r.b; runs.splice(j, 2); j--; }
  }
  for (let j = 1; j < runs.length; j++) {
    const p = runs[j - 1], q = runs[j], r = runs[j + 1], again = r && !q.k && p.k === r.k; if (q.k === OFF || p.k === OFF || again || sec(q) >= 0.11) continue; // (again: 한 번의 드리프트가 다 차서 놓았다 다시 누른 틈은 남김)
    if (r && r.k !== OFF && !(q.k & BRAKE)) { r.a = q.a; runs.splice(j, 1); } else { p.b = q.b; runs.splice(j, 1); } j--;
    if (j > 0 && runs[j] && runs[j].k === runs[j - 1].k) { runs[j - 1].b = runs[j].b; runs.splice(j, 1); j--; }
  }
  if (runs.length > 1 && sec(runs[0]) < 0.11 && runs[0].k !== OFF && runs[1].k !== OFF) { runs[1].a = runs[0].a; runs.shift(); } // (맨 앞의 스친 것도: 출발선에 화살표 둘이 겹치지 않게)
  // 2. 묶음마다 처음 누른 자리에 하나, 그 뒤로 GAP m쯤마다 고르게
  const out = [], at = (i) => ({ x: rec[i * ROW], y: rec[i * ROW + 1], z: rec[i * ROW + 2] }), step = (i) => Math.hypot(rec[i * ROW] - rec[i * ROW - ROW], rec[i * ROW + 2] - rec[i * ROW - ROW + 2]);
  let cut = true; for (let j = 0; j < runs.length; j++) {
    const q = runs[j]; if (q.k === OFF) { cut = true; continue; }
    let L = 0, warp = -1; for (let i = q.a + 1; i <= q.b; i++) { const d = step(i); if (d > 3) { warp = i; break; } L += d; } // (한 걸음에 3m 넘게 옮겨짐 = 웜홀 · 복귀: 거기서 끊음)
    if (warp > 0) { runs.splice(j + 1, 0, { k: q.k, a: warp, b: q.b, cut: true }); q.b = warp - 1; }
    const n = Math.max(1, Math.round(L / GAP)); let go = 0, next = 0, m = 0; if (q.cut) cut = true;
    for (let i = q.a; i <= q.b && m < n; i++) { if (i > q.a) go += step(i); if (go + 1e-9 < next) continue; out.push(Object.assign(at(i), { i, dir: q.k & DR_L ? 1 : q.k & DR_R ? 2 : 0, brake: q.k & BRAKE ? 1 : 0, mark: 0, on: rec[i * ROW + 3] & ON ? 1 : 0, cut })); cut = false; m++; next = m * L / n; }
  }
  // 3. 부스터 · 순간 부스터 · 익시드를 누른 자리: 가장 가까운 화살표에 표시. 순간 부스터는 드리프트를 놓은 바로 뒤에만 되고 다시 드리프트하면 사라지므로, 꼭 누르기 전의 화살표(= 드리프트를 놓은 자리)에
  for (let i = lap.a; i <= lap.b; i++) {
    const k = rec[i * ROW + 3], m = k & IB ? 2 : k & BOOST ? 1 : k & EX ? 3 : 0; if (!m || !out.length) continue;
    let j = out.findIndex((q) => q.i > i); if (j < 0) j = out.length; j = Math.max(0, j - 1); if (m !== 2 && j + 1 < out.length && out[j + 1].i - i < i - out[j].i) j++;
    if (out[j].mark && j + 1 < out.length && !out[j + 1].mark) j++; if (!out[j].mark) out[j].mark = m;
  }
  // 4. 한 바퀴의 끝을 처음과 이음: 마지막 30m를 조금씩 옆으로 옮겨서 출발선에서 라인이 툭 끊기지 않게
  if (!T.p2p && out.length > 20) {
    const a = at(lap.a), b = at(lap.b), dx = a.x - b.x, dz = a.z - b.z, W = 30; if (Math.hypot(dx, dz) < 9) { let left = 0; for (let j = out.length - 1; j >= 0 && left < W; j--) { const q = out[j], r = out[j + 1] || b, w = 1 - left / W, k = w * w * (3 - 2 * w); left += Math.hypot(q.x - r.x, q.z - r.z); q.nx = q.x + dx * k; q.nz = q.z + dz * k; } for (const q of out) if (q.nx !== undefined) { q.x = q.nx; q.z = q.nz; } } }
  dodge(T, out); return out;
}
// 바나나에 닿는 자리는 옆으로 비켜 놓음: 바나나에서 CLEAR m까지, 앞뒤 20m에 걸쳐 부드럽게
const CLEAR = 2.1;
function dodge(T, out) {
  for (let pass = 0; pass < 8; pass++) { let moved = false;
    for (const b of T.bananas || []) for (let j = 1; j < out.length; j++) {
      const p = out[j - 1], q = out[j]; if (q.cut || Math.abs(q.y - b.y) > 1.5) continue;
      const dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((b.x - p.x) * dx + (b.z - p.z) * dz) / l2)), nx = p.x + dx * u - b.x, nz = p.z + dz * u - b.z, d = Math.hypot(nx, nz); if (d >= CLEAR - 0.01) continue;
      const l = Math.sqrt(l2), sg = nx * dz - nz * dx >= 0 ? 1 : -1, ox = sg * dz / l * (CLEAR - d + 0.02), oz = -sg * dx / l * (CLEAR - d + 0.02); moved = true;
      for (const [from, dir] of [[j - 1, -1], [j, 1]]) { let go = Math.hypot(out[from].x - b.x, out[from].z - b.z); for (let i = from; i >= 0 && i < out.length && go < 20; i += dir) { const w = go < 6 ? 1 : (20 - go) / 14, k = w * w * (3 - 2 * w), r = out[i + dir]; const c = out[i]; if (r) go += Math.hypot(r.x - c.x, r.z - c.z); c.x += ox * k; c.z += oz * k; if (!r || (dir > 0 ? r.cut : c.cut)) break; } }
    }
    if (!moved) break; }
}

// ---------- 코스 하나 ----------
const SOLO = JSON.parse(fs.readFileSync(path.join(__dirname, 'links.json'))); // links.js가 혼자 달려 보고 고른 길
const routes = (T) => [...new Set([...[0, 1, 2, 3, 4, 5].map((k) => Brain.choose(T, k, true, 7)), ...(SOLO[T.id] || [])].map((m) => Brain.pathOf(T, m, 0).mask))];
function course(id) {
  const T = Track.build(id), laps = T.p2p ? 1 : T.len > 3000 ? 2 : 3, all = [], ways = routes(T);
  const most = T.len > 3000 ? RUNS / 2 : RUNS; let n = 0; const go = (end, clear) => { for (; n < end; n++) { for (const m of ways) { const q = ride(T, n, laps, clear, m); for (const l of q) all.push({ l, rec: q.rec, r: n, m }); } all.sort((x, y) => worth(x.l) - worth(y.l)); if (all.length > 24) all.length = 24; } };
  go(most); if (!all.length || all[0].l.bad > 2) go(most * 2); if (!all.length || all[0].l.slip) go(most * 3, true); // (깨끗한 판이 없으면 더 달리고, 그래도 바나나를 못 피하면 치우고)
  if (!all.length) return { id, name: T.name, miss: true };
  const press = (q) => { let n = 0, last = -1; for (let i = q.l.a; i <= q.l.b; i++) { const k = kindOf(q.rec[i * ROW + 3]); if (k !== last) n++; last = k; } return n; };
  const near = all.filter((q) => worth(q.l) < worth(all[0].l) * 1.003).map((q) => ({ q, n: press(q) })).sort((x, y) => (Math.abs(x.q.l.bad - y.q.l.bad) > 0.2 ? x.q.l.bad - y.q.l.bad : x.n - y.n)), best = near[0].q, list = arrows(T, best.rec, best.l);
  return { id, name: T.name, p2p: !!T.p2p, t: best.l.t, bad: best.l.bad, lack: best.l.lack, slip: best.l.slip, clear: best.r >= most * 2, run: best.r, runs: n * ways.length, way: ways.length > 1 ? `길 ${best.m.toString(2)} (${ways.map((m) => m.toString(2)).join(' · ')} 가운데)` : '', n: list.length, press: near[0].n, fast: Math.min(...all.map((q) => q.l.t)), line: { k: LV.sign(T, Track.DEFS[id]), ms: Math.round(best.l.t * 1000), n: list.length, d: LV.pack(list) }, kinds: [0, 1, 2, 3, 4].map((k) => list.filter((q) => (k < 3 ? !q.brake && q.dir === k : k === 3 ? q.brake : q.mark)).length) };
}
const worth = (l) => l.t + Math.min(1.5, Math.max(0, l.lack) * 0.8) + l.bad;

module.exports = { ride, arrows, course };
if (!isMainThread && workerData === 'lines') { parentPort.on('message', (id) => { if (!id) process.exit(0); parentPort.postMessage(course(id)); }); return; }
if (!isMainThread || require.main !== module) return;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((x) => !x.drill).map((x) => x.id), got = {}, todo = ids.slice().sort((a, b) => Track.build(b).len - Track.build(a).len), file = process.env.OUT || path.join(__dirname, '../../public/lines.json'), t0 = Date.now(); let live = 0;
for (let j = 0; j < Math.min(Number(process.env.JOBS) || os.cpus().length, ids.length); j++) {
  const w = new Worker(__filename, { env: process.env, workerData: 'lines' }), next = () => w.postMessage(todo.shift() || null); live++; next();
  w.on('message', (m) => { got[m.id] = m; next(); }); w.on('error', (e) => { console.error(e); process.exit(1); }); w.on('exit', () => { if (--live === 0) end(); });
}
function end() {
  let old = {}; try { old = JSON.parse(fs.readFileSync(file, 'utf8')).lines || {}; } catch (e) { /* 처음 */ }
  const lines = {}; for (const x of Track.list()) { const m = got[x.id]; if (m && !m.miss) lines[x.id] = m.line; else if (old[x.id] && !(m && m.miss)) lines[x.id] = old[x.id]; }
  for (const id of ids) { const m = got[id]; console.log(m.miss ? `▲ ${id.padEnd(11)} 끝까지 달린 판이 없어서 라인을 못 만듦` : `${m.slip || m.bad > 2 ? '▲' : ' '} ${id.padEnd(11)}${m.t.toFixed(2).padStart(7)}초 (가장 빠른 바퀴 ${m.fast.toFixed(2)}) | 화살표 ${String(m.n).padStart(4)}: 그냥 ${m.kinds[0]} · 왼쪽 ${m.kinds[1]} · 오른쪽 ${m.kinds[2]} · 감속 ${m.kinds[3]} · 부스터 등 ${m.kinds[4]} | 버튼 ${m.press}번${m.way ? ' | ' + m.way : ''}${m.bad ? ' | 벽 ' + m.bad.toFixed(1) : ''}${m.slip ? ' · 바나나나 추락 ' + m.slip + '번!' : ''}${m.clear ? ' | 바나나를 치우고 달림' : ''} | ${m.runs}판`); }
  const text = '{\n "v": 1,\n "lines": {\n' + Object.keys(lines).map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(lines[k])}`).join(',\n') + '\n }\n}\n'; fs.writeFileSync(file, text);
  console.log(`${file}: 코스 ${Object.keys(lines).length}개, ${(text.length / 1024).toFixed(0)}KB, ${((Date.now() - t0) / 1000).toFixed(0)}초 걸림`);
}
