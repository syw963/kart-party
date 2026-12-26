// 차끼리 부딪힘 확인 (서버 · 화면 없이 node만, 1초): node tools/bump-check.js
//  옆으로 부딪히면 통 하고 벌어지는지, 뒤에서 들이받기 · 공중 · 살살 닿기에서는 더 안 튕기는지, 무게대로 나뉘는지, 폰의 계산(collide)과 서버의 계산(collideCars)이 같은지. 숫자는 public/kart.js의 CAR_*
'use strict';
const { Track, Kart } = require('./sim.js'), P = Kart.P, H = P.H, F = Kart.F, Z = P.SIZE, T = Track.build('blue');
T.t0 = T.now = 0; T.banGone.fill(1);
let bad = 0; const ok = (c, name, more) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + name + (more ? ' — ' + more : '')); }, near = (a, b, e) => Math.abs(a - b) <= e;
const off = (f) => { const v = P.CAR_POP, w = P.CAR_SLIDE; P.CAR_POP = P.CAR_SLIDE = 0; try { return f(); } finally { P.CAR_POP = v; P.CAR_SLIDE = w; } }; // 예전처럼 (더 안 튕김)
const mk = (x, z, vx, vz, o) => Object.assign(Kart.create(x, z, (o && o.yaw) || 0, (o && o.kt) || 0), { vx, vz }, o);
// 빈터에서 한 번 부딪힘 → 두 차의 속도. a는 왼쪽(+x)에서 오른쪽으로, b는 그 반대로 다가감
function hit(a, b) { const r = {}; Kart.collideCars(a, b, r); return { a, b, r, open: Math.hypot(r.jx, r.jz) }; }
const side = (v, o, q) => hit(mk(0.78 * Z, 0, -v / 2, 25, o), mk(-0.78 * Z, 0, v / 2, 25, q)), rear = () => hit(mk(0, 0, 0, 30), mk(0, 2.6 * Z, 0, 22)); // Z: 차 크기
{
  const n = side(3), w = off(() => side(3)), gap = (h) => h.a.vx - h.b.vx;
  ok(near(gap(n) - gap(w), P.CAR_POP, 0.01), '옆으로 부딪히면 더 벌어짐', '떨어지는 빠르기 ' + gap(w).toFixed(1) + ' → ' + gap(n).toFixed(1) + 'm/s');
  ok(near(n.a.vz, w.a.vz, 1e-9) && near(n.b.vz, w.b.vz, 1e-9), '앞뒤 속도는 그대로');
  ok(near(n.a.vx, -n.b.vx, 1e-9), '같은 무게면 반씩');
  const s = side(0.4), s0 = off(() => side(0.4)); ok(gap(s) - gap(s0) < 0.3 && gap(s) >= gap(s0), '살살 닿으면 조금만', '+' + (gap(s) - gap(s0)).toFixed(2) + 'm/s');
  const r = rear(), r0 = off(rear); ok(near(r.a.vz, r0.a.vz, 1e-6) && near(r.b.vz, r0.b.vz, 1e-6), '뒤에서 들이받을 때는 예전과 같음', '30 · 22 → ' + r.a.vz.toFixed(1) + ' · ' + r.b.vz.toFixed(1));
  const u = side(3, { air: 1 }), u0 = off(() => side(3, { air: 1 })); ok(near(gap(u), gap(u0), 1e-9), '공중에서는 예전과 같음');
  const i = side(3, { icy: 0.12 }); ok(gap(i) - gap(w) < 0.2 * P.CAR_POP, '얼음에서는 접지력만큼만', '+' + (gap(i) - gap(w)).toFixed(2) + 'm/s');
  const m = side(3, { kt: 4 }, { kt: 1 }), k = Math.hypot(m.r.ox, m.r.oz) / Math.hypot(m.r.jx, m.r.jz); ok(near(k, Kart.TYPES[4].mass / Kart.TYPES[1].mass, 1e-6), '무게대로 나뉨', '몸싸움 ' + Math.hypot(m.r.jx, m.r.jz).toFixed(1) + ' : 코너링 ' + Math.hypot(m.r.ox, m.r.oz).toFixed(1));
  ok(n.a.grip >= 0.6 * P.GRIP && n.a.grip < P.GRIP, '접지력이 잠깐 빠지지만 게이지가 찰 만큼은 아님', '10 → ' + n.a.grip.toFixed(1));
}
{ // 접지력이 센 길(신들의 탑의 기울어진 굽이): 뒤에서 살짝 닿아도 접지력이 안 빠지고, 옆으로 부딪혀도 드리프트 게이지가 찰 만큼은 안 빠짐
  const C = Track.build('temple'), i = C.gp.indexOf(Math.max(...C.gp)), g = Track.posAt(C, i * C.ds, 0), k = C.gp[i];
  const warm = (jx) => { const c = Kart.create(g.x, g.z, g.yaw, 0), I = Kart.newInput(); I.go = true; C.t0 = C.now = 0; c.vx = Math.sin(g.yaw) * 30; c.vz = Math.cos(g.yaw) * 30; for (let n = 0; n < 4; n++) Kart.step(c, I, C); c.grip = P.GRIP * k; Kart.shove(c, jx * Math.cos(c.yaw), -jx * Math.sin(c.yaw)); return c.grip / (P.GRIP * k); };
  ok(near(warm(0), 1, 0.02) && warm(5) > 0.58 && warm(5) < 0.65, '접지력이 센 길에서도 같은 비율만 빠짐', '×' + k.toFixed(1) + ' 자리에서 그대로 ' + (warm(0) * 100).toFixed(0) + '% · 옆으로 ' + (warm(5) * 100).toFixed(0) + '%');
}
{ // 다른 폰에서 보는 모습: 30m/s로 달리던 차가 옆으로 5m/s 튕김(그 뒤 진짜 차처럼 잦아듦). 소식은 33ms마다, 늦게 닿음. 화면의 자리가 진짜 자리에서 얼마나 벗어나는지
  const path = (t) => (t < 0 ? 0 : 5 * (1 - Math.exp(-8 * t)) / 8), vel = (t) => (t < 0 ? 0 : 5 * Math.exp(-8 * t));
  const watch = (late, mine) => { // mine: 내가 부딪힌 차 (내 화면에서 0초에 바로 밀림). 아니면 구경만 하는 셋째 폰
    const p = Kart.proxyNew(); let far = 0; const q = [];
    for (let k = -60; k < 90; k++) {
      const t = k / 120, now = 1e5 + t * 1000;
      if (k % 4 === 0) q.push({ at: now + late, s: { x: path(t), z: 30 * t, yaw: 0, vx: vel(t), vz: 30, w: 0, flags: 0, t: now } });
      while (q.length && q[0].at <= now) Kart.proxySample(p, q.shift().s, now);
      if (mine && k === 0) { p.vx += 5; p.bumpT = now; p.bvx = 5; p.bvz = 0; }
      if (p.t < 0) continue; if (k > -30) far = Math.max(far, Math.abs(p.dx - path(t))); Kart.proxyStep(p, H, now + H * 1000);
    } return far;
  }, a = watch(60, false), b = watch(110, false), c = watch(60, true);
  ok(a < 0.45 && b < 0.7, '구경하는 폰에서 튕긴 차가 휙 날아가지 않음', '소식이 60ms 늦으면 ' + a.toFixed(2) + 'm, 110ms 늦으면 ' + b.toFixed(2) + 'm 벗어남');
  ok(c < 0.6, '부딪힌 폰에서 상대가 두 배로 날아가지 않음', c.toFixed(2) + 'm 벗어남');
}
{ // 폰(collide: 상대는 Proxy)과 서버(collideCars)가 같은 답을 내는지: 여러 각도 · 속도 · 무게
  let worst = 0, cnt = 0; const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let k = 0; k < 4000; k++) {
    const A = () => mk(0, 0, 0, 0), a = A(), b = A(), ang = rnd() * 6.283, d = (1 + rnd() * 1.6) * Z; Kart.setType(a, k % 5); Kart.setType(b, (k / 5 | 0) % 5);
    a.yaw = rnd() * 0.8; b.yaw = rnd() * 0.8; b.x = Math.cos(ang) * d; b.z = Math.sin(ang) * d; for (const c of [a, b]) { const v = 15 + rnd() * 25, w = c.yaw + (rnd() - 0.5) * 0.5; c.vx = Math.sin(w) * v; c.vz = Math.cos(w) * v; } if (k % 7 === 0) b.air = 1;
    const view = (me, o) => { const p = Object.assign(Kart.proxyNew(), { x: o.x, z: o.z, dx: o.x, dz: o.z, yaw: o.yaw, dyaw: o.yaw, vx: o.vx, vz: o.vz, y: o.y, t: 0, m: o.K.mass, flags: o.air ? F.AIR : 0 }), c = Object.assign(Kart.create(0, 0, 0, me.kt), me), r = {}; Kart.collide(c, p, r, 0); return { c, p, r }; };
    const pa = view(a, b), pb = view(b, a), r = {}; Kart.collideCars(a, b, r); if (r.hit) cnt++;
    worst = Math.max(worst, Math.abs(pa.c.vx - a.vx), Math.abs(pa.c.vz - a.vz), Math.abs(pa.p.vx - b.vx), Math.abs(pa.p.vz - b.vz), Math.abs(pa.c.grip - a.grip), pa.r.hit !== pb.r.hit ? 9 : 0);
  }
  ok(worst < 1e-9 && cnt > 500, '폰과 서버의 계산이 같음', cnt + '번 부딪힘, 가장 큰 차이 ' + worst.toExponential(1));
}
{ // 실제 길에서: 나란히 달리다 옆으로 붙은 뒤 틈이 얼마나 벌어지고 몇 번 다시 닿는지
  const run = () => {
    const A = Track.posAt(T, 6, 1.6 * Z), B = Track.posAt(T, 6, -1 * Z), a = Kart.create(A.x, A.z, A.yaw, 0), b = Kart.create(B.x, B.z, B.yaw, 0), ia = Kart.newInput(), ib = Kart.newInput(), r = {}; let hits = 0, at = -1, open = 0;
    for (const c of [a, b]) { c.vx = Math.sin(c.yaw) * 29; c.vz = Math.cos(c.yaw) * 29; c.y = Track.groundAt(T, c.x, c.z, null, {}, null); } ia.go = ib.go = true;
    for (let k = 0; k * H < 1; k++) { const t = k * H; ia.steer = t < 0.25 ? 1 : at >= 0 && t > at + 0.15 ? Kart.clamp(-4 * Kart.wrap(A.yaw - a.yaw), -1, 1) : 0; Kart.step(a, ia, T); Kart.step(b, ib, T); if (k % 2) continue; Kart.collideCars(a, b, r); if (r.hit) { hits++; if (at < 0) at = t; } if (at >= 0 && t < at + 0.3) open = Math.max(open, Math.hypot(a.x - b.x, a.z - b.z)); }
    return { hits, open };
  }, n = run(), w = off(run);
  ok(n.hits <= 3 && n.hits < w.hits && n.open > w.open + 0.2, '붙은 채 비비지 않음', '1초 동안 닿은 횟수 ' + w.hits + ' → ' + n.hits + ', 두 차 사이 ' + w.open.toFixed(2) + ' → ' + n.open.toFixed(2) + 'm');
}
console.log(bad ? '\n문제 ' + bad + '개' : '\n모두 괜찮아요'); process.exit(bad ? 1 : 0);
