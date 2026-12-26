// 타임어택(attack.js) 확인: 달린 것을 적었다가 버튼만으로 다시 달리면 똑같은지, 가짜 기록을 거르는지
//  코스마다 봇이 버튼(-1/0/1)으로 기본 바퀴 수를 달림 → 적은 것을 풀어서 다시 달림(확인) → 조금씩 고친 가짜 기록들이 걸러지는지 → 적어 둔 자리만으로 이은 길(계산이 바뀐 뒤)이 얼마나 가까운지
// node tools/attack-check.js [코스id...]   (math만 쓰면 track.js의 수학 함수만 확인)
//     DUMP=파일: 달린 기록을 남김 (다른 자바스크립트 엔진에서 다시 달려 볼 때: tools/attack-jsc.sh)
'use strict';
const fs = require('fs'), path = require('path');
const Track = require('../public/track.js'), Kart = require('../public/kart.js'), Attack = require('../public/attack.js');
const ids = require.main !== module ? [] : process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((t) => !t.drill).map((t) => t.id), H = Kart.P.H, B = Attack.B;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 봇이 사람 버튼으로 한 판. wild: 가끔 마구 눌러서 벽 · 추락 · 복귀도 섞음
function drive(id, kt, wild, seed = 8) {
  const T = Track.build(id), laps = T.p2p ? 1 : T.laps || Track.meta(id).laps, A = Attack.recorder(T, kt, laps, 0), R = A.R, c = R.c, inp = Kart.newInput(), rnd = rng(seed + kt), o = { lane: 0, ib: 1, drag: 1, cut: true };
  let stuck = { x: c.x, z: c.z, n: 0 }, mad = 0, mb = Attack.NONE;
  for (let n = 0; n < 120 * 60 * 12; n++) {
    inp.go = true; const w = T.now, z = T.t0, g = T.banGone; T.now = Attack.GO + n * Attack.MS; T.t0 = Attack.GO; T.banGone = R.ban; Kart.autoDrive(c, inp, T, o); T.now = w; T.t0 = z; T.banGone = g;
    let b = (Math.abs(inp.steer) < 0.3 ? 1 : Math.sign(inp.steer) + 1) | (inp.drift ? B.DRIFT : 0) | (inp.brake || inp.hold ? B.BRAKE : 0) | (inp.boost ? B.BOOST | (wild ? B.STOCK : 0) : 0) | (inp.exceed ? B.EXCEED : 0); inp.boost = inp.exceed = false;
    if (n === 0) b |= B.LEVEL * 2;
    if (wild) { if (mad > 0) { mad--; if (n % 20 === 0) mb = Math.floor(rnd() * 3) | (rnd() < 0.4 ? B.DRIFT : 0) | (rnd() < 0.2 ? B.BRAKE : 0); b = mb; } else if (rnd() < 1 / 1800) mad = 180; if (seed % 2 && c.air && rnd() < 1 / 60 && Attack.canReset(R)) b |= B.RESET; } // (뛰는 중의 복귀도)
    if (Math.hypot(c.x - stuck.x, c.z - stuck.z) > 4 || inp.hold || c.flatT > 0 || c.fallT > 0) stuck = { x: c.x, z: c.z, n }; else if (n - stuck.n > 360 && Attack.canReset(R)) { b |= B.RESET; stuck.n = n; }
    if (A.step(b)) return { T, run: A.done(0) };
  }
  return { T, run: null };
}
// 달리는 내내(지름길 안 · 공중에서도) 복귀를 누른다면 어디로 가는지: 조금 전까지 실제로 달린 길에서 얼마나 떨어진 곳인지의 최댓값 (멀면 복귀로 앞질러 갈 수 있음)
function resets(id) {
  const T = Track.build(id), R = Attack.open(T, 0, T.p2p ? 1 : 1), inp = R.inp, c = R.c, o = { lane: 0, ib: 1, drag: 1, cut: true }, trail = []; let max = 0, n = 0, at = null;
  for (let k = 0; k < 120 * 200 && R.fin == null; k++) {
    Attack.live(R, () => { inp.go = true; Kart.autoDrive(c, inp, T, o); }); Attack.judge(R, c.x, c.z, c.y); if (k % 12 === 0) { Kart.markRoad(c, T, R.road); }
    trail.push(c.x, c.z); if (trail.length > 2 * 120 * 25) trail.splice(0, 2400);
    if (k % 30 === 0 && k > 240 && Attack.canReset(R)) { const m = Object.assign({}, R.road); Kart.markRoad(c, T, m); const q = Kart.comeback(c, T, m); let d = 1e9; for (let i = 0; i < trail.length; i += 2) d = Math.min(d, Math.hypot(trail[i] - q.x, trail[i + 1] - q.z)); n++; if (d > 15 && m.k < 0 && Math.abs(m.d) > T.hw[m.hi]) { const go = q.s - Kart.mainS(T, R.road.k, R.road.s); d = Math.max(0, go - T.len * Math.round(go / T.len)) / 2; } /* 넓은 마당에서 옆의 길로 옮기는 것은 앞으로 30m까지만 */ if (d > max) { max = d; at = { s: Math.round(R.s), t: +(k / 120).toFixed(1), road: m, air: c.air }; } }
  }
  // 본 코스 어디에 적어 뒀든(발판 · 끊긴 곳 바로 앞 포함) 복귀한 차가 튀어 오르거나 엉뚱한 곳으로 가지 않는지. 막다른 길은 안 적는지
  let odd = null; const idle = Kart.newInput(); idle.brake = true;
  for (let s = 3; s < T.len - 3 && !odd; s += T.belt || T.gaps.length ? 1 : 7) {
    const hi = Math.floor(s / T.ds) % T.N, a = Track.posAt(T, s, 0), m = { k: -1, s, d: 0, hi }, z = Kart.create(a.x, a.z, a.yaw, 0, 0), t = { k: -2 }; if (T.warp && s > T.warp.s0 - 5 && s < T.warp.s1 + 5) continue; z.snap = 0; z.y = z.ly = a.y; z.s = s; z.hi = hi; Kart.markRoad(z, T, t); if (t.k !== -1) continue;
    const q = Kart.comeback(z, T, m), y = q.y, x0 = q.x, z0 = q.z; let up = 0, off = 0; for (let k = 0; k < 40; k++) { Kart.step(q, idle, T); up = Math.max(up, q.y - y); off = Math.max(off, Math.hypot(q.x - x0, q.z - z0)); } if (up > 3 || off > 12) odd = { s, up: +up.toFixed(1), off: +off.toFixed(1) };
  }
  T.links.forEach((L, k) => { if (!L.dead) return; const i = L.N - 3, z = Kart.create(L.xs[i], L.zs[i], 0, 0, 0), t = { k: -2, s: 0 }; z.snap = 0; z.y = z.ly = L.ys[i]; Track.locate(T, z.x, z.z, null, 0, z, z.y); z.hi = z.i; Kart.markRoad(z, T, t); if (t.k === k) odd = { dead: k }; });
  return { max, n, at, odd };
}
module.exports = { drive };
if (require.main === module) main();
function main() {
if (process.argv[2] === 'math') { // track.js의 똑같은 수학: 브라우저(여기서는 node) 것과 끝자리쯤만 달라야 함
  const M = Track.Math, rnd = rng(1), worst = {}; let ok = true;
  const see = (k, a, b, lim) => { const e = Math.abs(a - b) / Math.max(1e-300, Math.abs(b) < 1e-3 && k !== 'exp' ? 1e-3 : Math.abs(b)); if (!(e <= (worst[k] || 0))) worst[k] = e; if (!(e < lim)) { ok = false; console.log('✗', k, a, b); } };
  for (let n = 0; n < 2e6; n++) {
    const s = [1, 10, 1000][n % 3], x = (rnd() - 0.5) * 2 * s, y = (rnd() - 0.5) * 2 * s, e = (rnd() - 0.9) * 20;
    see('sin', M.sin(x), Math.sin(x), 1e-12); see('cos', M.cos(x), Math.cos(x), 1e-12); see('atan2', M.atan2(y, x), Math.atan2(y, x), 1e-14); see('exp', M.exp(e), Math.exp(e), 1e-14); see('hypot', M.hypot(x, y), Math.hypot(x, y), 1e-14); const p = 0.05 + rnd() * 6, q = (rnd() - 0.4) * 5; see('log', M.log(p), Math.log(p), 1e-14); see('pow', M.pow(p, q), Math.pow(p, q), 1e-13);
  }
  for (const [y, x] of [[0, 1], [-0, 1], [0, -1], [-0, -1], [1, 0], [-1, 0], [0, 0], [-0, 0], [0, -0], [-0, -0], [1, -1], [-1, -1], [1e-300, -1], [5, 1e-300]]) if (!Object.is(M.atan2(y, x), Math.atan2(y, x)) && Math.abs(M.atan2(y, x) - Math.atan2(y, x)) > 1e-15) { ok = false; console.log('✗ atan2', y, x, M.atan2(y, x), Math.atan2(y, x)); }
  console.log(worst, ok ? '맞음' : '틀림'); process.exit(ok ? 0 : 1);
}
const more = new Set(['skybell', 'kmla', 'kmla2', 'kmla3', 'icesea', 'twindragon', 'gorge', 'factory']), out = []; let bad = 0; const fail = (s) => { bad++; console.log('  ✗ ' + s); };
const f = (ms) => (ms / 1000).toFixed(2);
for (const id of ids) {
  const list = []; let line = id.padEnd(11);
  for (const [kt, wild] of [[0, false], [3, true]]) {
    const { T, run } = drive(id, kt, wild); if (!run) { line += ' (봇이 완주 못 함)'; continue; }
    list.push(run); out.push(Object.assign({ trk: id }, run));
    const t0 = process.hrtime.bigint(), v = Attack.verify(T, run, true), ms = Number(process.hrtime.bigint() - t0) / 1e6, D = Attack.decode(run.d);
    line += ` | ${wild ? '섞어' : '봇'} ${f(run.ms)}초 · 최고 바퀴 ${f(run.lap)} · ${(run.d.length / 1024).toFixed(1)}KB (버튼 ${(run.d.indexOf('.') / 1024).toFixed(1)}) · 확인 ${ms.toFixed(0)}ms`;
    if (!v.ok) { console.log(line); fail(`${id}: 진짜 기록인데 '${v.why}' ${JSON.stringify(v)}`); continue; }
    // 계산이 바뀐 뒤: 적어 둔 자리만으로 이은 길
    const v2 = Attack.verify(T, run, false); if (!v2.ok) fail(`${id}: 적어 둔 길만으로는 '${v2.why}' ${JSON.stringify(v2)}`);
    const a = Attack.follow(T, run, true), b = Attack.follow(T, run, false); let far = 0, sum = 0, n = 0, ia = 0, ib = 0, wrong = 0; while (a.step() && b.step()) { if (a.inst) ia++; if (b.inst) ib++; if (a.inst !== b.inst) wrong++; const d = Math.hypot(a.R.c.x - b.R.c.x, a.R.c.z - b.R.c.z); if (d < 3) { sum += d; n++; if (d > far) far = d; } }
    line += ` · 순간 부스터 ${ia}번 (적어 둔 자리만으로 ${ib}번)`; if (wrong > 1 + ia * 0.1) fail(`${id}: 화면에 켤 순간 부스터 버튼이 다름 ${ia} · ${ib} · 어긋난 것 ${wrong}`);
    if (a.loose) fail(`${id}: 다시 달리다 어긋남 ${a.off}`);
    line += ` · 이은 길 평균 ${(sum / n * 100).toFixed(1)}cm 최대 ${far.toFixed(2)}m`;
    if (wild) continue;
    // 가짜: 시간만 줄임 / 버튼을 조금 고침 / 카트를 바꿈 / 앞부분을 잘라 냄 / 자리를 앞으로 당김
    const try1 = (name, r, same) => { let q; try { q = Attack.verify(T, r, same); } catch (e) { q = { ok: false, why: e.message }; } if (q.ok) fail(`${id}: 가짜(${name}, ${same ? '같은 판' : '다른 판'})를 못 거름`); };
    for (const same of [true, false]) {
      try1('시간만 0.2초 줄임', Object.assign({}, run, { ms: run.ms - 200 }), same); try1('시간을 절반으로', Object.assign({}, run, { ms: run.ms / 2 | 0 }), same);
      try1('바퀴 수를 늘려 적음', Object.assign({}, run, { laps: run.laps + 1 }), same && !T.p2p); if (T.p2p) try1('편도에 두 바퀴', Object.assign({}, run, { laps: 2 }), same);
      { const C = D.C.filter((_, k) => k % 2 === 0), I = [(C.length - 1) * Attack.CK, 1]; let r; try { r = Object.assign({}, run, { ms: Math.round(run.ms / 2), d: Attack.encode(I, C, D.sp.map((x) => x / 2), D.lap.map((x) => x / 2)) }); } catch (e) { r = null; } if (r) try1('두 배 빠르게', r, same); }
      if (!same) for (const [from, len] of [[1, 50], [1, 100], [1, 150], [D.C.length >> 2, 50], [D.C.length >> 1, 50], [D.C.length * 3 >> 2, 50]]) { const C = D.C.slice(0, from).concat(D.C.slice(from + len)), n = (C.length - 1) * Attack.CK, q = Object.assign({}, run, { ms: Math.round(n * Attack.MS), d: Attack.encode([n, 1], C, D.sp, D.lap) }), z = Attack.verify(T, q, false); if (z.why === '시간이 다름') q.ms -= Math.round(z.gap); if (z.best) q.lap = Math.round(z.best); Attack.check.log = []; const z2 = Attack.verify(T, q, false), loop = Attack.check.log.some((m) => m[0] < -30); Attack.check.log = null; if (z2.ok && loop) { line += ` · (못 거름: ${from}째부터 ${len / 5}초는 길을 놓쳐 되돌아온 토막)`; continue; } try1(`${from}째 자리부터 ${len / 5}초를 잘라 냄`, q, false); } // (길을 놓쳐 헛돈 토막을 잘라 내면 진짜 추락 뒤 복귀와 자리만으로는 못 가름. 앞질러 간 것은 아님)
      { const cut = Math.floor(D.C.length / 3), C = D.C.slice(0, 1).concat(D.C.slice(cut)), n = (C.length - 1) * Attack.CK; try1('앞의 1/3을 건너뜀', Object.assign({}, run, { ms: Math.round(n * Attack.MS), d: Attack.encode([n, 1], C, D.sp, D.lap) }), same); }
    }
    { const I = D.I.slice(), idle = [], fo = Attack.follow(T, run, true); while (fo.step()) idle.push(fo.R.c.fallT > 0 || fo.R.c.flatT > 0 || fo.R.c.rail || fo.R.c.air); let k = 2 * Math.floor(I.length / 4), t = 0; for (let q = 0; q < k; q += 2) t += I[q]; while (I[k] < 20 || idle.slice(t, t + I[k]).filter((v) => !v).length < 20) { t += I[k]; k += 2; } // (떨어지는 중 · 자동 이동 · 공중에서는 버튼이 원래 안 먹으니 땅 위에서 누른 것을 고침)
      I[k + 1] = I[k + 1] & ~3 | ((I[k + 1] & 3) + 1) % 3; try1('버튼 하나를 고침', Object.assign({}, run, { d: Attack.encode(I, D.C, D.sp, D.lap) }), true); }
    try1('카트를 바꿔 적음', Object.assign({}, run, { kt: 4 }), true); for (const same of [true, false]) try1('최고 바퀴만 줄임', Object.assign({}, run, { lap: 5000 }), same);
  }
  // 떨어짐 · 복귀가 섞인 진짜 기록이 계산이 바뀐 뒤에도 안 버려지는지
  if (more.has(id)) { let n = 0; for (let k = 0; k < 6; k++) { const { T, run } = drive(id, k % 5, true, 100 + k * 13); if (!run) continue; n++; for (const same of [true, false]) { const v = Attack.verify(T, run, same); if (!v.ok) fail(`${id}: 섞어 달린 진짜 기록(${k}, ${same ? '같은 판' : '다른 판'})인데 '${v.why}' ${JSON.stringify(v)}`); } } line += ` · 섞어 달린 ${n}판도 맞음`; }
  { const r = resets(id); line += ` · 복귀 ${r.n}번 가장 앞으로 ${r.max.toFixed(1)}m`; if (r.max > 15) fail(`${id}: 복귀로 ${r.max.toFixed(0)}m 옮겨짐 (${JSON.stringify(r.at)})`); if (r.odd) fail(`${id}: 복귀한 자리가 이상함 ${JSON.stringify(r.odd)}`); }
  console.log(line);
}
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, JSON.stringify(out));
console.log(`주행 계산 표시: blue ${Attack.phys('blue')} · snow ${Attack.phys('snow')}`);
{ const w = Attack.weekOf(Date.UTC(2026, 11, 27, 14, 59, 59)), w2 = Attack.weekOf(Date.UTC(2026, 11, 27, 15, 0, 0)); if (w2 !== w + 1) fail('월요일 0시(KST)에 주가 안 바뀜'); }
console.log(bad ? `✗ ${bad}개 틀림` : '모두 맞음'); process.exit(bad ? 1 : 0);
}
