// 길 가장자리(벽 없는 쪽) 물리 확인: 낭떠러지가 있는 코스의 곧은 가장자리마다 차를 놓아 봄 (kart.js의 edgeStep)
//  걸쳐 달리기: 바깥 바퀴만 나간 채 길과 나란히 → 안 떨어지고, 조금 기운 채 달림
//  되돌아오기: 무게중심까지 나갔다가 안쪽으로 → 넘어가기 전이면 다시 바로 섬
//  그대로 두기: 무게중심이 나간 채 그대로 → 잠깐 버티다가 떨어짐. 바퀴가 다 나가면 더 빨리 떨어짐
//  튀어 나가기: 빠르게 옆으로 → 떨어짐
//  그동안 자리 · 높이가 툭 튀지 않는지, 같은 버튼이면 똑같이 달리는지(타임어택)도 봄
// node tools/edge-check.js [코스id...]   (몇 초)     VERBOSE=1: 어긋난 자리마다 한 줄
'use strict';
const Track = require('../public/track.js'), Kart = require('../public/kart.js'), P = Kart.P, H = P.H;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id), LEN = 17, V = 12;
let bad = 0;

// 길 C의 s 자리, 가장자리에서 e만큼 나간 곳에 차를 놓고 sec초 달림. out: 바깥으로 가는 속도, back: 이때부터(초) 안쪽으로 가는 속도 2.5m/s를 줌
function go(T, C, i, sg, e, v, out, sec, back) {
  const w = sg * ((sg > 0 ? C.hl : C.hr)[i] + e), nx = C.nx[i] * sg, nz = C.nz[i] * sg, yaw = Math.atan2(C.tx[i], C.tz[i]), c = Kart.create(C.xs[i] + C.nx[i] * w, C.zs[i] + C.nz[i] * w, yaw), inp = Kart.newInput();
  c.snap = 0; c.y = c.ly = C.ys[i]; const o = {}; Track.locate(T, C.xs[i] + C.nx[i] * (w - sg * (e + 1)), C.zs[i] + C.nz[i] * (w - sg * (e + 1)), null, 0, o, c.ly); c.hi = o.i;
  c.vx = Math.sin(yaw) * v + nx * out; c.vz = Math.cos(yaw) * v + nz * out; inp.go = true;
  const r = { fell: -1, tip: 0, hang: 0, jump: 0, drop: 0, end: 3, key: 0 };
  for (let n = 0; n * H < sec; n++) {
    if (back != null && Math.abs(n * H - back) < H / 2) { const u = c.vx * nx + c.vz * nz; c.vx -= nx * (u + 2.5); c.vz -= nz * (u + 2.5); }
    const x = c.x, y = c.y, z = c.z, sp = Math.hypot(c.vx, c.vz), air = c.air; Kart.step(c, inp, T); inp.go = true;
    if (c.fallT > 0) { r.fell = n * H; break; }
    r.jump = Math.max(r.jump, Math.hypot(c.x - x, c.z - z) - Math.max(sp, Math.hypot(c.vx, c.vz)) * H); if (!air && !c.air) r.drop = Math.max(r.drop, Math.abs(c.y - y)); r.tip = Math.max(r.tip, c.tip); r.hang = Math.max(r.hang, c.hang); if (back == null || n * H > back) r.end = Math.min(r.end, c.hang);
  }
  r.v = Math.hypot(c.vx, c.vz); r.key = c.x + c.z * 7 + c.yaw * 31 + c.tip * 131; return r;
}
// 앞으로 LEN m가 곧고 평평하고 벽 없는 가장자리인 자리
function spots(T, C) {
  const out = [], n = Math.ceil(LEN / C.ds);
  if (C.rail || !C.cl) return out;
  for (const sg of [1, -1]) for (let i = 2; i + n < C.N - 2; i += 6) {
    let ok = true;
    for (let k = i - 2; k <= i + n && ok; k++) {
      const w = (sg > 0 ? C.hl : C.hr), t = (k - i) * C.ds, px = C.xs[i] + C.tx[i] * t + C.nx[i] * sg * w[i], pz = C.zs[i] + C.tz[i] * t + C.nz[i] * sg * w[i], d = Math.abs((C.xs[k] - px) * C.nx[i] + (C.zs[k] - pz) * C.nz[i] + sg * w[k] * (C.nx[k] * C.nx[i] + C.nz[k] * C.nz[i]));
      ok = !!(C.cl[k] & (sg > 0 ? 1 : 2)) && d < 0.13 && !(C.gap && C.gap[k]) && !(C.belt && C.belt[k]) && !(C.rail && C.rail[k]) && Math.abs(C.ys[k + 1] - 2 * C.ys[k] + C.ys[k - 1]) < 0.01 && !(C.bk && Math.abs(C.bk[k]) > 0.01);
      if (ok) { const o = {}, q = w[k] + 0.8, x = C.xs[k] + C.nx[k] * sg * q, z = C.zs[k] + C.nz[k] * sg * q; ok = Track.roomAt(T, x, z, C.ys[k]) < 0; } // (바로 옆에 다른 길이 붙어 있지 않은 곳)
    }
    if (ok) out.push([i, sg]);
  }
  return out;
}
for (const id of ids) {
  const T = Track.build(id); T.now = 0; T.t0 = 0; if (T.banGone) T.banGone.fill(1); if (!T.hasCliff) continue;
  T.obs = T.obs || []; const S = []; [T, ...T.links].forEach((C, k) => { for (const [i, sg] of spots(T, C)) S.push([C, i, sg, k - 1]); });
  const cnt = { ride: 0, back: 0, stay: 0, off: 0 }, no = []; let tFall = 0, tOff = 0, tip = 0, slow = 0;
  for (const [C, i, sg, k] of S) {
    const at = (k < 0 ? '본 코스' : '갈림길 ' + k) + ' s ' + Math.round(i * C.ds) + (sg > 0 ? ' 왼쪽' : ' 오른쪽'), want = (name, ok, r) => { if (ok && r.jump < 0.06 && r.drop < 0.12) cnt[name]++; else no.push([name, at, r]); };
    const a = go(T, C, i, sg, -0.35, V, 0, 1); want('ride', a.fell < 0 && a.hang === 1 && a.tip < 0.3, a); tip += a.tip; slow += go(T, C, i, sg, -1.1, V, 0, 1).v - a.v;
    const b = go(T, C, i, sg, 0.15, V, 0, 1.1, 0.25); want('back', b.fell < 0 && b.hang === 2 && b.end < 2, b);
    const c = go(T, C, i, sg, 0.2, V, 0, 1.2); want('stay', c.fell > 0.2, c); tFall += Math.max(0, c.fell);
    const d = go(T, C, i, sg, -1, V, 14, 1.2); want('off', d.fell > 0 && d.fell < 0.8, d); tOff += Math.max(0, d.fell);
    const e = go(T, C, i, sg, 0.15, V, 0, 1.1, 0.25); if (e.key !== b.key) no.push(['같은 버튼인데 다름', at, e]);
  }
  const n = S.length; if (!n) { console.log(id.padEnd(11), '곧은 가장자리가 없어 건너뜀 (굽은 가장자리 · 끊긴 길뿐)'); continue; }
  bad += no.length; console.log(id.padEnd(11), `자리 ${n} | 걸쳐 달리기 ${cnt.ride} (기움 ${(tip / n * 57.3).toFixed(0)}도, 안쪽보다 1초에 ${(-slow / n * 3.6).toFixed(1)}km/h) · 되돌아오기 ${cnt.back} · 그대로 두면 ${(tFall / n).toFixed(2)}초 뒤 떨어짐 ${cnt.stay} · 튀어 나가면 ${(tOff / n).toFixed(2)}초 뒤 떨어짐 ${cnt.off}` + (no.length ? `  ✗ ${no.length}` : ''));
  if (process.env.VERBOSE) for (const [q, at, r] of no) console.log('   ✗', q, at, JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
}
console.log(bad ? `어긋난 자리 ${bad}` : '모두 맞음'); process.exit(bad ? 1 : 0);
