// 기술 연습장(track.js의 drill · public/drill.js) 검사: node tools/drill-check.js
//  1) 구역마다 시범이 어느 카트 종류로 달려도 벽에 안 닿고 '성공'으로 판정되는지
//  2) 틀린 운전(드리프트 없이 · 그냥 직진)은 성공으로 안 치는지   3) 사람처럼 누르는 때가 조금씩 어긋나도 성공할 만한지 (구역마다 몇 %)
'use strict';
const Track = require('../public/track.js'), Kart = require('../public/kart.js'), Drill = require('../public/drill.js');
const T = Track.build('drill'), H = Kart.P.H; T.now = 0; T.t0 = 0;
let bad = 0; const fail = (s) => { bad++; console.log('  ✗ ' + s); };
// 한 구역을 달리고 판정을 받음. steer(c, inp, m): 버튼을 정하는 함수
function run(st, kt, drv, set, got) {
  const c = Drill.spawn(T, st, kt), inp = Kart.newInput(), m = Drill.start(st), says = []; let res = null, wall = 0, near = 99, n = 0; inp.go = true; if (set) set(c);
  const co = new Drill.Coach(T, { say: (k, s) => says.push(k + ':' + s), done: (r) => { if (r.key === st.key) res = r; }, fill: (q, part) => { if (q.fill && !c.boosters) c.boosters = 1; if (q.near) { if (!part) c.boosters = 0; Drill.prime(q, c, part); } } });
  if (got) got(co);
  if (st.stand) { co.stand(Drill.LIST.indexOf(st)); const go = drv.go || (drv === demo ? [2, 0] : null); if (go && go[0] > 0) Kart.startBoost(c, go[0]); if (go) co.launch(go[0], go[1]); }
  const o = {}, room = () => { const k = st.link != null ? Track.linkAt(T, c.x, c.z, o, 0) : -1; return k >= 0 ? Track.halfAt(T.links[k], o) - Math.abs(o.d) : st.link != null ? 9 : Math.min(T.hl[c.hi] - c.d, T.hr[c.hi] + c.d); };
  for (; n < 40 / H && !res; n++) { drv(c, inp, m); Kart.step(c, inp, T); wall = Math.max(wall, c.hit); near = Math.min(near, room()); co.step(c, inp); c.ev = 0; if (st.free && m.done) break; }
  return { res, wall, near, says, t: n * H, c, co };
}
const demo = (c, inp, m) => Drill.drive(T, m, c, inp);
const plain = (c, inp) => { Kart.autoDrive(c, inp, T, { lane: 0, drift: false }); inp.drift = false; inp.boost = false; };
module.exports = { run, demo, plain, T };
if (require.main === module) main();
function main() {
// 사람 흉내: 시범의 버튼을 늦거나 이르게(구역마다 한 번 정한 만큼) 누르고, 떼는 때도 흔들림
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.0;
const human = (slop) => { const tap = gauss() * slop * 0.4 + 0.05, go = [tap < -0.35 ? -1 : tap < -0.1 ? 1 : tap <= 0.3 ? 2 : 1, tap * 1000], at = gauss() * slop * 6, hold = gauss() * slop * 0.4; let mine = null; const f = (c, inp, m) => { if (!mine) { mine = m.moves.map((v) => { const o = Object.assign({}, v); if (o.k === 'cut') o.d += gauss() * slop * 3; else if (o.k !== 'boost' && o.k !== 'zig') { o.at += at + gauss() * slop * 6; if (o.hold) o.hold += gauss() * slop * 0.2; o.lead += hold + gauss() * slop * 0.4; } else if (o.k === 'boost') o.at += gauss() * slop * 30; else { o.ang += gauss() * slop * 0.4; o.gap += Math.abs(gauss()) * slop * 0.5; o.hold += gauss() * slop * 0.12; } return o; }); m.moves = mine; } Drill.drive(T, m, c, inp); }; f.go = go; return f; };
for (const st of Drill.LIST) {
  const row = Kart.TYPES.map((_, kt) => run(st, kt, demo)), b = row[0], P0 = run(st, 0, plain);
  if (st.free) { console.log(`${st.name}: 시범 ${b.t.toFixed(1)}초, 벽 ${Math.max(...row.map((r) => r.wall)).toFixed(1)}, 드리프트 가장 길게 ${b.co.long.toFixed(2)}초`); row.forEach((r, k) => { if (r.wall > 1.5) fail(Kart.TYPES[k].name + ' 카트 시범이 벽에 닿음 ' + r.wall.toFixed(1)); }); continue; }
  const pct = [0.25, 0.5, 1].map((q) => { let ok = 0; for (let n = 0; n < 60; n++) { const r = run(st, 0, human(q)); if (r.res && r.res.ok) ok++; } return Math.round(ok / 0.6); });
  console.log(`${st.name}: 시범 ${b.res ? b.res.t.toFixed(2) : '-'}초 (기술 없이 ${P0.res ? P0.res.t.toFixed(2) : '-'}초) 벽 여유 ${b.near.toFixed(1)}m · 카트마다 ${row.map((r) => (r.res && r.res.ok ? r.res.t.toFixed(2) : 'X')).join(' ')} · 어긋나게 눌러도 성공 ${pct.join('/')}%`);
  if (process.env.VERBOSE) console.log('    ' + b.says.join(' | ') + '\n    기술 없이: ' + P0.says.concat(P0.res ? P0.res.why : '').join(' | '));
  row.forEach((r, k) => { if (!r.res || !r.res.ok) fail(Kart.TYPES[k].name + ' 카트 시범이 성공이 아님: ' + (r.res ? r.res.why : '끝까지 못 감') + ' / ' + r.says.join(' | ')); else if (r.wall > 1.5) fail(Kart.TYPES[k].name + ' 카트 시범이 벽에 닿음'); });
  if (P0.res && P0.res.ok && st.key !== 'ice') fail('기술을 안 썼는데 성공으로 침');
  if (!P0.res) fail('기술 없이 달리면 끝까지 못 감');
  if (b.res && P0.res && b.res.t >= P0.res.t + (st.key === 'mini' ? 0.1 : 0)) fail('기술이 더 느림'); // (완만한 굽이의 짧은 드리프트는 빠르기는 비슷하고 게이지가 이득)
  if (b.res && !b.res.fair) fail('제대로 달렸는데 최고 기록에서 빠짐');
  if (!st.fill && !st.near && !st.stand) { const r = run(st, 0, demo, (c) => { c.boostT = 2.8; }); if (r.res && r.res.fair) fail('재는 자리 앞에서 켠 부스터를 최고 기록에서 안 뺌'); }
}
// 판정의 까다로운 경우
const Z = (key) => Drill.LIST.find((q) => q.key === key), won = (r) => !!(r.res && r.res.ok);
{ // 여럿이 하는 방에서 뒷줄에 선 차 (출발선에서 9 · 16 · 23m 뒤 …): 늦게 닿아도 출발 부스터를 판정함
  const st = Z('start'); for (const back of [9, 23, 37]) for (const [lv, dt] of [[2, 0], [0, 0]]) { const r = run(st, 0, Object.assign((c, inp, m) => demo(c, inp, m), { go: [lv, dt] }), (c) => { const p = Track.posAt(T, T.len - back, 0); c.x = p.x; c.z = p.z; c.yaw = p.yaw; }); if (!r.res || won(r) !== (lv === 2)) fail('출발 부스터: ' + back + 'm 뒤에서 출발하면 판정이 틀림 ' + (r.res ? r.res.why : '판정 없음')); }
}
{ // '무한 부스터'를 켠 방: 게이지가 안 차도 누르면 성공
  const at = [1745, 1870], r = run(Z('use'), 0, (c, inp, m) => { c.inf = 1; c.boosters = Kart.P.BOOSTERS_MAX; demo(c, inp, m); inp.boost = !!at.length && c.s >= at[0]; if (inp.boost) at.shift(); }); if (!won(r)) fail('무한 부스터: 부스터 바로 쓰기가 성공이 안 됨 ' + (r.res ? r.res.why : ''));
}
{ // 지름길에 들어갔다가 뒤로 나와서 다시 들어가도 판정함
  let ph = 0; const r0 = {}, r = run(Z('cut'), 0, (c, inp, m) => { const v = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw); demo(c, inp, m); if (!ph && r0.co && r0.co.a && r0.co.a.lin) ph = 1; if (ph === 1) { inp.steer = 0; inp.brake = true; if (c.s < 1035 && v < 0) ph = 2; } else inp.brake = false; }, null, (co) => { r0.co = co; }); if (!r.res) fail('지름길: 뒤로 나왔다 다시 들어가면 판정이 없음');
}
{ // 짧은 드리프트: 카드에 적힌 대로(0.2 ~ 0.3초 누르고 떼고, 차 앞이 다음 길을 보면 반대쪽 방향키로 펴기) 하면 벽에 거의 안 닿음
  let n = 0, hit = 0;
  for (const at of [92, 98, 104, 110]) for (const d of [-9, -6, -3]) for (const hold of [0.2, 0.3]) {
    const p = Track.posAt(T, at, d), c = Kart.create(p.x, p.z, p.yaw), inp = Kart.newInput(); c.vx = Math.sin(p.yaw) * 31; c.vz = Math.cos(p.yaw) * 31; inp.go = true; let w = 0, on = 0;
    for (let t = 0; t < 3 && c.s < 172; t += H) {
      inp.drift = t < hold; inp.steer = t < hold ? 1 : 0;
      if (t >= hold) { if (!on && -Kart.wrap(c.yaw - p.yaw) > 0.785) on = 1; if (on === 1) inp.steer = -1; if (!c.drift && !c.dd) on = 2; }
      if (on === 2) { Kart.autoDrive(c, inp, T, { lane: 0 }); inp.drift = false; inp.boost = false; }
      Kart.step(c, inp, T); w = Math.max(w, c.hit);
    }
    n++; if (w > 1.5) hit++;
  }
  console.log(`짧은 드리프트를 카드에 적힌 대로: ${n}번 가운데 벽 ${hit}번`); if (hit > n / 5) fail('짧은 드리프트: 카드에 적힌 대로 하면 벽에 자주 닿음');
}
{ // 가까이 이어진 굽이에서 벽에 닿으면 그 굽이의 안쪽 · 바깥쪽을 말함 (오른쪽 굽이의 오른쪽 벽 = 안쪽)
  for (const [s, side, word, z, dr] of [[1756, -1, '안쪽'], [1777, 1, '바깥'], [1899, 1, '안쪽'], [150, -1, '안쪽', 'mini'], [168, -1, '안쪽', 'mini'], [205, 1, '안쪽', 'mini'], [166, 1, '안쪽', 'mini', -1], [812, 1, '안쪽', 'flip', -1], [830, -1, '바깥', 'flip', -1]]) { const says = [], co = new Drill.Coach(T, { say: (k, t) => says.push(t) }), p = Track.posAt(T, s, side * 9), c = Kart.create(p.x, p.z, p.yaw), st = Z(z || 'use'); co.begin(Drill.LIST.indexOf(st)); c.s = s; c.d = side * 9; c.hit = 9; if (dr) c.drift = co.dr = co.sl = dr; co.watch(c, Kart.newInput(), st, co.a, 1); if (!says.some((t) => t.startsWith(word))) fail('벽 말이 틀림: ' + s + 'm에서 ' + says.join(' | ')); }
}
console.log(bad ? `\n문제 ${bad}개` : '\n모두 통과'); process.exit(bad ? 1 : 0);
}
