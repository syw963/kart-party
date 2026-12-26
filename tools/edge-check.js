// 길 가장자리(벽 없는 쪽) 물리 확인: 낭떠러지가 있는 코스의 곧은 가장자리마다 차를 놓아 봄 (kart.js의 edgeStep)
//  연석 위: 바깥 바퀴가 눈에 보이는 길 끝(연석) 안에 있으면 → 전혀 안 기움
//  걸쳐 달리기: 바깥 바퀴만 나간 채 길과 나란히 → 안 떨어지고, 조금 기운 채 달림
//  되돌아오기: 무게중심까지 나갔다가 안쪽으로 → 넘어가기 전이면 다시 바로 섬
//  벽이 생김: 가장자리 옆에서 벽이 다시 시작되거나 보호 시간이 켜져도 한 번에 툭 밀리지 않음
//  그대로 두기: 무게중심이 나간 채 그대로 → 잠깐 버티다가 떨어짐. 바퀴가 다 나가면 더 빨리 떨어짐
//  튀어 나가기: 빠르게 옆으로 → 떨어짐
//  넘어가는 모습: 달리다가 바깥으로 나가면(3 · 6 · 10m/s) 똑바로 선 채 떨어지지 않고, 눈에 보이게 기운 뒤 떨어지는지. 내 차와 다른 폰에서 보는 차 모두
//  그동안 자리 · 높이가 툭 튀지 않는지, 같은 버튼이면 똑같이 달리는지(타임어택)도 봄
//  다시 출발하는 자리: 모든 열린 가장자리(굽은 곳 · 끊긴 길 옆 포함)에서 여러 각으로 튀어 나가, 달리던 길의 가까운 뒤쪽에서 다시 출발하는지. 기운 채 뛰어도 뒤집혀 내려앉지 않는지
//  다른 폰의 차: 소식과 소식 사이에도 길 높이를 그대로 따라가는지, 뛰는 동안 땅 높이(그림자 자리)는 길에 남는지 (낭떠러지가 없는 코스도 다 봄)
// node tools/edge-check.js [코스id...]   (몇 초)     VERBOSE=1: 어긋난 자리마다 한 줄
'use strict';
const Track = require('../public/track.js'), Kart = require('../public/kart.js'), P = Kart.P, H = P.H;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().map((t) => t.id), LEN = 17, V = 12, Z = P.SIZE; // Z: 차 크기 (차의 몸에 견준 거리에 곱함)
let bad = 0;

// 길 C의 s 자리, 가장자리(연석의 바깥 끝 = 반폭 + Track.RIM)에서 e만큼 나간 곳에 차를 놓고 sec초 달림. out: 바깥으로 가는 속도, back: 이때부터(초) 안쪽으로 가는 속도 2.5m/s를 줌
function go(T, C, i, sg, e, v, out, sec, back) {
  const w = sg * ((sg > 0 ? C.hl : C.hr)[i] + Track.RIM + e), nx = C.nx[i] * sg, nz = C.nz[i] * sg, yaw = Math.atan2(C.tx[i], C.tz[i]), c = Kart.create(C.xs[i] + C.nx[i] * w, C.zs[i] + C.nz[i] * w, yaw), inp = Kart.newInput();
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
// 달리다가 바깥으로 out(m/s)만큼 나감: 떨어지는 순간 기운 각, 무게중심이 나간 뒤 떨어질 때까지 걸린 시간, 같은 차를 초당 60번 자리만 받아 그리는 화면에서 그때 기운 각
function lean(T, C, i, sg, out, k) {
  const v = 28, w = sg * ((sg > 0 ? C.hl : C.hr)[i] + Track.RIM - 1.2), yaw = Math.atan2(C.tx[i], C.tz[i]) + sg * Math.asin(out / v), c = Kart.create(C.xs[i] + C.nx[i] * w, C.zs[i] + C.nz[i] * w, yaw), inp = Kart.newInput(), o = {}, q = { hang: 0, edge: -9, edX: 0, edZ: 0, tip: 0, tipX: 0, tipZ: 0, tvX: 0, tvZ: 0, off: 0, offY: 0, lipT: 0, fly: false };
  c.snap = 0; c.y = c.ly = C.ys[i]; Track.locate(T, C.xs[i], C.zs[i], null, 0, o, c.ly); c.hi = o.i; c.vx = Math.sin(yaw) * v; c.vz = Math.cos(yaw) * v; let at = -1, lost = false; // lost: 넘어가는 동안 타임어택의 '마지막으로 달린 길'이 다른 길로 바뀜
  for (let n = 0; n < 240; n++) {
    inp.go = true; Kart.step(c, inp, T); if (c.hang > 1 && at < 0) at = n; if (c.hang > 1 && !(c.fallT > 0)) { const m = { k, s: i * C.ds, d: 0, hi: c.hi }; Kart.markRoad(c, T, m); if (m.k !== k) lost = true; } if (c.fallT > 0) return { tip: c.tip, see: q.tip, t: (n - at) * H, lost };
    if (n % 2) Kart.edgeLook(q, T, c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw), c.hi, c.y, !!c.air, 2 * H);
  }
  return null;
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
      if (ok) { const o = {}, q = w[k] + Track.RIM + 0.8, x = C.xs[k] + C.nx[k] * sg * q, z = C.zs[k] + C.nz[k] * sg * q; ok = Track.roomAt(T, x, z, C.ys[k]) < 0; } // (바로 옆에 다른 길이 붙어 있지 않은 곳)
    }
    if (ok) out.push([i, sg]);
  }
  return out;
}
// 본 코스를 따라 33m/s로 달리는 다른 폰의 차: 소식 하나 뒤 0.12초 동안 화면의 높이와 길 높이의 차이, 3m 떠 있을 때의 땅 높이
function others(T) {
  let road = 0, sky = 0; const o = {}, v = 33;
  for (let i = 4; i < T.N - 30; i += 9) {
    let skip = false; for (let k = i - 3; k < i + 12; k++) if ((T.gap && T.gap[k]) || (T.rail && T.rail[k]) || (T.wp && T.wp[k]) || Math.abs(T.ys[k + 1] - T.ys[k]) > 0.5) skip = true; if (skip) continue;
    for (const up of [0, 3]) {
      const p = Kart.proxyNew(), y = Track.groundAt(T, T.xs[i], T.zs[i], i, o, T.ys[i]); p.hi = i;
      Kart.proxySample(p, { x: T.xs[i], z: T.zs[i], yaw: Math.atan2(T.tx[i], T.tz[i]), vx: T.tx[i] * v, vz: T.tz[i] * v, w: 0, y: y + up, vy: 0, flags: up ? Kart.F.AIR : 0, t: 1000 }, 1000, T);
      for (let n = 1; n <= 14; n++) { Kart.proxyStep(p, H, 1000 + n * H * 1000, T); const g = Track.groundAt(T, p.dx, p.dz, p.hi, o, T.ys[i]); if (up) sky = Math.max(sky, Math.abs(p.gy - g)); else road = Math.max(road, Math.abs(p.y - g)); }
    }
  }
  return [road, sky];
}
// 모든 열린 가장자리에서 바깥으로 달려 나감: 떨어졌으면 길 위의 마지막 자리에서 다시 출발하는 자리까지의 거리(끊긴 길 앞에서는 점프대 뒤까지라 조금 멂), 길 위에 내려앉았으면 그때 기운 각
function leave(T) {
  const far = [], tilt = []; let n = 0, fell = 0; const o = {};
  [T, ...T.links].forEach((C, k) => {
    if (C.rail || !C.cl) return;
    for (const sg of [1, -1]) for (let i = 2; i < C.N - 2; i += 8) {
      if (!(C.cl[i] & (sg > 0 ? 1 : 2)) || (C.gap && C.gap[i]) || (C.belt && C.belt[i]) || (C.rail && C.rail[i])) continue;
      for (const [a, v] of [[0.03, 36], [0.12, 30], [0.3, 30], [0.8, 20]]) {
        const w = sg * ((sg > 0 ? C.hl : C.hr)[i] - 0.8), yaw = Math.atan2(C.tx[i], C.tz[i]) + sg * a, c = Kart.create(C.xs[i] + C.nx[i] * w, C.zs[i] + C.nz[i] * w, yaw), inp = Kart.newInput(); n++;
        c.snap = 0; c.y = c.ly = C.ys[i]; Track.locate(T, c.x, c.z, null, 0, o, c.ly); c.hi = o.i; c.vx = Math.sin(yaw) * v; c.vz = Math.cos(yaw) * v; let x = c.x, z = c.z, on = true;
        for (let q = 0; q < 300; q++) {
          inp.go = true; const air = c.air, off = c.off; Kart.step(c, inp, T); if (c.rail || c.flatT > 0 || (T.belt && c.hi >= 0 && T.belt[c.hi])) break;
          if (c.fallT > 0) { fell++; const g = (k ? C : T).gaps, m = Math.hypot(c.fx - x, c.fz - z); if (m > (c.fl === k - 1 ? 75 : 45)) far.push([k - 1, Math.round(i * C.ds), a, Math.round(m), c.fl]); break; }
          if (air && !c.air && c.tip > (off ? P.TIP_MAX : 0.35)) tilt.push([k - 1, Math.round(i * C.ds), a, +c.tip.toFixed(2)]);
          if (!c.air && c.hang < 2) { x = c.x; z = c.z; }
        }
      }
    }
  });
  return { n, fell, far, tilt };
}
// 가장자리 옆(연석 위 · 그 안쪽)을 달리는데 벽이 생김: 낭떠러지가 끝나고 벽이 다시 시작되는 자리, 아이템에 맞아 보호 시간이 켜짐. 한 스텝에 옆으로 밀리는 거리의 가장 큰 값
function jolt(T) {
  let most = 0; const o = {}, V = 24;
  [T, ...T.links].forEach((C) => {
    if (C.rail || !C.cl) return;
    for (const sg of [1, -1]) { const b = sg > 0 ? 1 : 2, ok = (i) => i > 2 && i < C.N - 14 && (C.cl[i] & b) && !(C.gap && C.gap[i]) && !(C.belt && C.belt[i]) && !(C.rail && C.rail[i]);
      for (let i = 3; i < C.N - 14; i++) { const ends = ok(i) && !(C.cl[i + 1] & b), hit = ok(i) && i % 40 === 0; if (!ends && !hit) continue; let near = 9; for (let k = i - 3; k < i + 12; k++) near = Math.min(near, C.tx[i] * C.tx[k] + C.tz[i] * C.tz[k], 1 - Math.abs((sg > 0 ? C.hl : C.hr)[k] - (sg > 0 ? C.hl : C.hr)[i])); if (near < 0.985) continue; // (곧고 폭이 그대로인 곳만)
        for (const a of [0, 0.17, 0.35, 0.52]) for (let e = -1.5; e <= 0; e += 0.15) {
          const k0 = i - 2, w = sg * ((sg > 0 ? C.hl : C.hr)[k0] + e), yaw = Math.atan2(C.tx[k0], C.tz[k0]) + sg * a, c = Kart.create(C.xs[k0] + C.nx[k0] * w, C.zs[k0] + C.nz[k0] * w, yaw), inp = Kart.newInput();
          c.snap = 0; c.y = c.ly = C.ys[k0]; Track.locate(T, c.x, c.z, null, 0, o, c.ly); c.hi = o.i; c.vx = C.tx[k0] * V; c.vz = C.tz[k0] * V;
          for (let q = 0; q < 24; q++) { if (hit && q === 4) Kart.spinOut(c, 1); const x = c.x, z = c.z, vx = c.vx, vz = c.vz; Kart.step(c, inp, T); if (c.fallT > 0 || c.flatT > 0) break; most = Math.max(most, Math.abs((c.x - x - vx * H) * C.nx[k0] + (c.z - z - vz * H) * C.nz[k0])); }
        } }
    }
  });
  return most;
}
for (const id of ids) {
  const T = Track.build(id); T.now = 0; T.t0 = 0; if (T.banGone) T.banGone.fill(1);
  const [road, sky] = others(T); if (road > 0.02 || sky > 0.02) { bad++; console.log(id.padEnd(11), `✗ 다른 폰의 차: 길에서 ${road.toFixed(2)}m, 뛰는 동안 땅 높이 ${sky.toFixed(2)}m 어긋남`); }
  if (!T.hasCliff) continue;
  T.obs = T.obs || []; const S = []; [T, ...T.links].forEach((C, k) => { for (const [i, sg] of spots(T, C)) S.push([C, i, sg, k - 1]); });
  const J = jolt(T); if (J > 0.16) { bad++; console.log(id.padEnd(11), `✗ 가장자리 옆에서 벽이 생길 때 한 번에 ${J.toFixed(2)}m 밀림`); }
  const L = leave(T); if (L.far.length || L.tilt.length) { bad += L.far.length + L.tilt.length; console.log(id.padEnd(11), `✗ 튀어 나가기 ${L.n}번 중 ${L.fell}번 떨어짐: 멀리서 다시 출발 ${L.far.length}, 기운 채 내려앉음 ${L.tilt.length}`); if (process.env.VERBOSE) { for (const q of L.far) console.log('   ✗ 멀리', JSON.stringify(q)); for (const q of L.tilt) console.log('   ✗ 기욺', JSON.stringify(q)); } }
  const cnt = { kerb: 0, ride: 0, back: 0, stay: 0, off: 0 }, no = []; let tFall = 0, tOff = 0, tip = 0, slow = 0, lt = 9, ls = 9, lm = 9;
  for (const [C, i, sg, k] of S) {
    const at = (k < 0 ? '본 코스' : '갈림길 ' + k) + ' s ' + Math.round(i * C.ds) + (sg > 0 ? ' 왼쪽' : ' 오른쪽'), want = (name, ok, r) => { if (ok && r.jump < 0.06 && r.drop < 0.12) cnt[name]++; else no.push([name, at, r]); };
    const k0 = go(T, C, i, sg, -P.WHEEL_X - 0.1 * Z, V, 0, 0.6); want('kerb', k0.fell < 0 && !k0.hang && !k0.tip, k0);
    const a = go(T, C, i, sg, -0.35 * Z, V, 0, 1); want('ride', a.fell < 0 && a.hang >= 1 && a.hang < 3 && a.tip < 0.3, a); tip += a.tip; slow += go(T, C, i, sg, -1.1, V, 0, 1).v - a.v;
    const b = go(T, C, i, sg, 0.15 * Z, V, 0, 1.1, 0.25); want('back', b.fell < 0 && b.hang === 2 && b.end < 2, b);
    const c = go(T, C, i, sg, 0.2 * Z, V, 0, 1.2); want('stay', c.fell > 0.2, c); tFall += Math.max(0, c.fell);
    const d = go(T, C, i, sg, -1, V, 14, 1.2); want('off', d.fell > 0 && d.fell < 0.8, d); tOff += Math.max(0, d.fell);
    for (const u of [3, 6, 10, 18, 25]) { const f = lean(T, C, i, sg, u, T.links.indexOf(C)); if (!f || f.t > 0.7) continue; /* (길 끝을 타고 가다 다른 데서 떨어짐) */ if (f.lost) no.push(['다른 길로 적힘', at + ' ' + u + 'm/s', f]); if (f.tip < (u > 15 ? 0.6 : 0.7) || f.see < 0.5 || f.t < (u > 15 ? 0.18 : 0.25)) no.push(['기울지 않고 떨어짐', at + ' ' + u + 'm/s', f]); lt = Math.min(lt, f.tip); ls = Math.min(ls, f.see); lm = Math.min(lm, f.t); }
    const e = go(T, C, i, sg, 0.15 * Z, V, 0, 1.1, 0.25); if (e.key !== b.key) no.push(['같은 버튼인데 다름', at, e]);
  }
  const n = S.length; if (!n) { console.log(id.padEnd(11), '곧은 가장자리가 없어 건너뜀 (굽은 가장자리 · 끊긴 길뿐)'); continue; }
  bad += no.length; console.log(id.padEnd(11), `자리 ${n} | 연석 위 ${cnt.kerb} · 걸쳐 달리기 ${cnt.ride} (기움 ${(tip / n * 57.3).toFixed(0)}도, 안쪽보다 1초에 ${(-slow / n * 3.6).toFixed(1)}km/h) · 되돌아오기 ${cnt.back} · 그대로 두면 ${(tFall / n).toFixed(2)}초 뒤 떨어짐 ${cnt.stay} · 튀어 나가면 ${(tOff / n).toFixed(2)}초 뒤 떨어짐 ${cnt.off} · 넘어가는 모습 적어도 ${(lt * 57.3).toFixed(0)}도(다른 폰 ${(ls * 57.3).toFixed(0)}도) · ${lm.toFixed(2)}초` + (no.length ? `  ✗ ${no.length}` : ''));
  if (process.env.VERBOSE) for (const [q, at, r] of no) console.log('   ✗', q, at, JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
}
console.log(bad ? `어긋난 자리 ${bad}` : '모두 맞음'); process.exit(bad ? 1 : 0);
