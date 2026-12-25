// 한계 기록 찾기: 한 코스를 차 N대로 달리면서, 조금 갈 때마다 가장 앞서고 앞날이 좋은 차들만 복사해 이어 감 (지금 신경망의 운전을 바탕으로 조금씩 다르게 눌러 봄). 봇이 그 맵에서 얼마나 더 빨라질 수 있는지 보는 도구
//   NET=신경망.js V=가치.json node tools/ai/search.js 코스 [mask]      N=96 차 수  M=6 몇 번 정할 때마다 고르는지  TEMP=1 얼마나 다르게 눌러 볼지  KEEP=0.3 남기는 비율  SEED=1  DRAG=0.05 끌기를 섞어 볼 확률  STICK=0.02 아무 버튼이나 잠깐 누르고 있어 볼 확률
'use strict';
const path = require('path'), { Track, Kart, Brain, rng } = require('./env.js'), H = Kart.P.H, { HOLD, NOBS, NACT } = Brain;
if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET)));
const V = process.env.V && JSON.parse(require('fs').readFileSync(process.env.V)), E = process.env, N = Number(E.N || 96), M = Number(E.M || 6), KEEP = Number(E.KEEP || 0.3), HEAT = Number(E.HEAT || 1), DRAG = Number(E.DRAG || 0), STICK = Number(E.STICK || 0);
const VL = V && V.L.map((l) => ({ n: l.n, m: l.m, w: new Float32Array(Buffer.from(l.w, 'base64').buffer.slice(0)), b: Float32Array.from(l.b), out: new Float32Array(l.m) }));
if (V) V.L.forEach((l, i) => { const q = Buffer.from(l.w, 'base64'); VL[i].w = new Float32Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.length)); });
function value(x) { if (!V) return 0; let a = new Float32Array(NOBS); for (let i = 0; i < NOBS; i++) a[i] = Math.max(-6, Math.min(6, (x[i] - V.mean[i]) * V.inv[i])); VL.forEach((l, q) => { const y = l.out; y.set(l.b); for (let i = 0; i < l.n; i++) { const v = a[i]; if (v === 0) continue; const r = i * l.m; for (let k = 0; k < l.m; k++) y[k] += v * l.w[r + k]; } if (q < VL.length - 1) for (let k = 0; k < l.m; k++) if (y[k] < 0) y[k] = 0; a = y; }); return a[0] * V.rs + V.rm; }
const copy = (p) => { const q = Object.assign({}, p, { c: Object.assign({}, p.c), A: Object.assign({}, p.A, { q: p.A.q.slice() }), inp: Object.assign({}, p.inp), ps: Object.assign({}, p.ps), acts: { up: p.acts, a: [] } }); p.acts = { up: p.acts, a: [] }; return q; };
function search(id, mask, seed, n, heat) {
  const T = Track.build(id), R = rng(seed), ob = new Float32Array(NOBS); T.banGone.fill(0); T.t0 = 0; T.item = 0; T.drops = null;
  const g = Track.grid(T, 0), c = Kart.create(g.x, g.z, g.yaw, 0), A = Brain.agent({ mask, rnd: R }); Kart.startBoost(c, 2);
  let ps = [{ c, A, inp: Kart.newInput(), ps: Track.newProgress(), G: 0, fin: 0, wall: 0, drag: 0, mac: 0, mk: 0, md: 0, mr: 0, mg: 1, mv: 0, acts: { up: null, a: [] } }]; ps[0].inp.go = true; while (ps.length < n) ps.push(copy(ps[0]));
  const maxT = T.len / 8 + 40; let best = null;
  for (let t = 0; t * HOLD * H < maxT && !best; t++) {
    T.now = t * HOLD * H * 1000;
    for (const p of ps) {
      T.now = t * HOLD * H * 1000; Brain.observe(p.A, p.c, T, [p.c], ob, 0); const y = Brain.forward(Brain.net, ob, 0), G = () => (p === ps[0] ? 0 : -Math.log(-Math.log(R() * 0.999999 + 1e-9) + 1e-9) * heat), pick = (s, k) => { let b = 0, v = -1e9; for (let i = 0; i < k; i++) { const q = y[s + i] + G(); if (q > v) { v = q; b = i; } } return b; };
      let k = pick(0, NACT);
      if (p !== ps[0]) { const c = p.c, st = (d) => (d * p.A.mir) + 1; // 신경망이 안 해 보는 것도 섞어 봄
        if (p.mac > 0) { p.mac--; k = p.mk === 1 ? (p.mac >= p.mr ? st(p.md) + 3 : p.mac % p.mg === 0 && p.mac < p.mr - 3 ? st(p.md) : 1) : p.mv; if (p.mk === 1 && p.mac < p.mr - 3 && !c.drag) p.mac = 0; }
        else if (DRAG && c.fast && !c.drift && !c.air && !c.dd && R() < DRAG) { const n = 2 + Math.floor(R() * 4); p.mk = 1; p.md = R() < 0.5 ? 1 : -1; p.mr = 6 + Math.floor(R() * 30); p.mac = p.mr + n; p.mg = 3 + Math.floor(R() * 8); k = st(p.md) + 3; p.mac--; }
        else if (STICK && R() < STICK) { p.mk = 2; p.mv = k = Math.floor(R() * NACT); p.mac = 1 + Math.floor(R() * 8); } }
      const a = k + NACT * (pick(NACT, 2) + 2 * pick(NACT + 2, 2)); p.acts.a.push(a); const P0 = p.A.P, u0 = P0 ? P0.cs[p.A.i] + p.A.a : 0; Brain.act(p.A, p.c, p.inp, a);
      for (let s = 0; s < HOLD && !p.fin; s++) { T.now = (t * HOLD + s) * H * 1000; const h0 = p.c.hit; Kart.step(p.c, p.inp, T); if (p.c.hit > h0 && p.c.hit > 1.5) p.wall++; if (p.c.ev & (2048 | 512)) p.G -= 2; if (p.c.ev & 16384) p.drag++; p.c.ev = 0; const e = Track.progress(T, p.c.x, p.c.z, p.c.y, p.c.s, p.c.d); if (!Track.linkPass(T, p.ps, p.c.x, p.c.z, p.c.ly, p.c.s, p.c.d)) Track.advance(T, p.ps, e); if (Track.finished(T, p.ps, 1)) p.fin = (t * HOLD + s) * H; }
      Brain.follow(p.A, p.c, T); const P1 = p.A.P; if (P0 === P1 && P0) { let d = P1.cs[p.A.i] + p.A.a - u0; if (d < -P1.len / 2) d += P1.len; else if (d > P1.len / 2) d -= P1.len; if (Math.abs(d) < 25) p.G += d * 0.02; } else p.G -= P0 ? 1 : 0;
      if (p.fin && (!best || p.fin < best.fin)) best = p;
    }
    if (n > 1 && t % M === M - 1 && !best) { for (const p of ps) { Brain.observe(p.A, p.c, T, [p.c], ob, 0); p.S = p.G + value(ob); } ps.sort((a, b) => b.S - a.S); const k = Math.max(1, Math.round(n * KEEP)), out = ps.slice(0, k); for (let i = 0; out.length < n; i++) out.push(copy(out[i % k])); ps = out; }
  }
  if (!best) return null; const acts = []; for (let q = best.acts; q; q = q.up) acts.unshift(...q.a); return { t: best.fin, wall: best.wall, drag: best.drag, acts };
}
module.exports = { search };
if (require.main === module) { const id = process.argv[2], mask = Number(process.argv[3] || (Brain.net && 0) || 0), t0 = Date.now(), one = search(id, mask, 1, 1, 0), S = Number(E.SEED || 1), r = search(id, mask, S, N, HEAT); console.log(id.padEnd(10), 'mask', mask, '지금 봇', one ? one.t.toFixed(2) : '-', '찾은 기록', r ? r.t.toFixed(2) : '-', '벽', one && one.wall, r && r.wall, '끌기', r && r.drag, ((Date.now() - t0) / 1000).toFixed(0) + '초 걸림'); }
