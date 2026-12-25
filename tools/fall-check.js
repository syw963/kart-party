// 추락 뒤 다시 출발하는 자리 확인: 벽 없는 가장자리 · 끊긴 길 · 점프대 둘레의 곳곳에서 여러 방향 · 빠르기로 차를 보내 떨어뜨려 보고, 돌아온 자리를 봄 (kart.js의 fallStart)
//  다른 길로: 마지막으로 바퀴가 닿은 길이 아닌 엉뚱한 길로 감 · 앞으로: 떨어지기 전보다 앞쪽에서 다시 출발함 · 너무 뒤로: 까닭 없이 14m 넘게 뒤로 감 (끊긴 길 · 점프대 앞으로 가는 것은 괜찮음)
//  또 떨어짐: 다시 출발한 자리에서 봇이 달려 보니 6초 안에 그 언저리에서 또 떨어짐 · 끼임: 벽 · 섬 · 지형지물에 걸친 채 섬 · 높이: 다시 출발한 높이와 길 높이가 다름
//  건넜는데 되돌아감: 끊긴 곳을 뛰어넘어 건너편 길 위까지 왔다가 떨어졌는데 건너기 전으로 감 · 뒤로 또: 다시 출발해서 브레이크를 잠깐(0.6초) 누르고 있었더니 뒤로 가다 또 떨어짐
// node tools/fall-check.js [코스id...]   (VERBOSE=1: 어긋난 것마다 한 줄씩. NET=신경망.js: 다른 신경망으로. ROOT=폴더: 다른 폴더의 게임으로 — 고치기 전과 견줄 때)
'use strict';
const path = require('path'), os = require('os'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const root = path.resolve(process.env.ROOT || path.join(__dirname, '..')), Track = require(path.join(root, 'public/track.js')), Kart = require(path.join(root, 'public/kart.js')), P = Kart.P, H = P.H;
const Brain = require(path.join(root, 'public/botbrain.js')); if (process.env.NET) Brain.setNet(require(path.resolve(process.env.NET))); // 다시 출발해서 달려 보는 것은 게임의 봇(신경망)이 함
const ANG = [-0.9, -0.4, -0.1, 0.1, 0.4, 0.9], VS = [9, 28, 48], LANE = [-0.7, 0, 0.7], o = {}, q = {};

// 바퀴가 닿은 자리의 길들 [{ k, s }] (갈림길 어귀에서는 둘)
function roads(T, c) {
  const r = []; Track.locate(T, c.x, c.z, c.hi, 12, o);
  if (Math.abs(o.d) <= Track.halfAt(T, o) + 0.5 && Track.sameLevel(T, o.s, c.ly) && !(T.gap && T.gap[o.i])) r.push({ k: -1, s: o.s });
  if (T.links.length) T.links.forEach((L, k) => { if (L.rail) return; Track.locate(L, c.x, c.z, null, 0, q); if (!q.end && Math.abs(q.d) <= Track.halfAt(L, q) + 0.5 && Track.sameLevel(L, q.s, c.ly) && !(L.gap && L.gap[q.i])) r.push({ k, s: q.s }); });
  return r;
}
const wrap = (T, a) => a - T.len * Math.round(a / T.len);
// 차를 보내 볼 자리: 벽 없는 곳 · 점프대 끝 둘레
function near(C) { const on = new Uint8Array(C.N), put = (a, b) => { for (let i = Math.floor(a / C.ds); i * C.ds <= b; i++) { const k = C.open ? i : ((i % C.N) + C.N) % C.N; if (k >= 0 && k < C.N) on[k] = 1; } }; if (C.cl) for (let i = 0; i < C.N; i++) if (C.cl[i]) put(i * C.ds - 24, i * C.ds + 2); for (const j of C.jumps || []) put(j[0] - 20, j[1] + 6); return on; }

function course(id) {
  const T = Track.build(id); T.obs = T.obs || []; const R = { id, n: 0, fell: 0, bad: {}, ex: [], far: 0 }, spot = new Map();
  const no = (why, x) => { R.bad[why] = (R.bad[why] || 0) + 1; R.ex.push(why + ' ' + x); };
  // 다시 출발한 자리에서: 가만히 두면 밀려나는지, 봇이 달리면 또 떨어지는지. 자리마다 한 번만
  function after(c) {
    const key = c.fl + ':' + Math.round(c.fx) + ':' + Math.round(c.fz); let r = spot.get(key); if (r !== undefined) return r; r = '';
    const x = c.fx, z = c.fz, y = c.fy, a = Object.assign({}, c), inp = Kart.newInput(); while (a.fallT > 0) { inp.hold = true; Kart.step(a, inp, T); } inp.hold = true; Kart.step(a, inp, T);
    if (Math.abs(a.y - y) > 0.4) r = '높이'; for (let n = 0; n < 30; n++) Kart.step(a, inp, T);
    if (!r && !(T.belts && T.belts.length) && !a.rail && Math.hypot(a.x - x, a.z - z) > 0.15) r = '끼임';
    for (const level of [1, 4, 7]) { if (r) break; const b = Object.assign({}, a), i2 = Kart.newInput(), op = Kart.BOT.config(0, level).drive; for (let t = 0; t < 6; t += H) { i2.go = true; Kart.autoDrive(b, i2, T, op); Kart.step(b, i2, T); if (b.fallT > 0) { if (Math.hypot(b.x - x, b.z - z) < 60) r = '또 떨어짐'; break; } } }
    if (!r) { const b = Object.assign({}, a), i2 = Kart.newInput(); for (let t = 0; t < 3; t += H) { i2.go = true; i2.brake = t < 0.6; Kart.step(b, i2, T); if (b.fallT > 0 && t < 1.5) { r = '뒤로 또'; break; } } }
    spot.set(key, r); return r;
  }
  [T, ...T.links].forEach((C, m) => {
    const k0 = m - 1; if (C.rail === true) return; const on = near(C);
    for (let i = 5; i < C.N - 5; i += 5) {
      if (!on[i] || (C.gap && C.gap[i]) || (C.belt && C.belt[i]) || (C.rail && C.rail[i])) continue;
      const u = i * C.ds, land = (C.gaps || []).some((g) => u >= g.b + 3 && u < g.b + 3 + 5 * C.ds); // 끊긴 곳을 막 건넌 자리에서는 뒤로도 보내 봄
      for (const f of LANE) for (const a of ANG) for (const v of land && a === ANG[2] ? [-9, ...VS] : VS) {
        const w = f * (f > 0 ? C.hl : C.hr)[i], yaw = Math.atan2(C.tx[i], C.tz[i]) + a, c = Kart.create(C.xs[i] + C.nx[i] * w, C.zs[i] + C.nz[i] * w, yaw), inp = Kart.newInput(); R.n++;
        c.snap = 0; c.y = c.ly = C.ys[i]; Track.locate(T, c.x, c.z, null, 0, o, c.ly); c.hi = o.i; c.s = o.s; c.d = o.d; c.vx = Math.sin(yaw) * v; c.vz = Math.cos(yaw) * v;
        let on = null, still = 0, past = null;
        for (let t = 0; t < 3.5; t += H) {
          inp.go = true; inp.brake = v < 0; Kart.step(c, inp, T); if (c.flatT > 0) break;
          if (c.fallT > 0) break;
          if (!c.air && c.hang < 2 && !c.rail) { const r = roads(T, c); if (r.length) { on = { r, x: c.x, z: c.z, t }; past = null; } if (!c.hang && t > 1.2 && ++still > 90) break; } else still = 0;
          if (c.air && on && c.hang < 2 && !past) for (const e of roads(T, c)) { const w = on.r.find((q) => q.k === e.k), D = e.k < 0 ? T : T.links[e.k]; if (w && D.gaps) for (const g of D.gaps) if (w.s < g.b && w.s > g.a - 40 && e.s >= g.b + 1 && e.s < g.b + 15) past = { k: e.k, b: g.b }; } // 떠서 끊긴 곳을 건너옴
        }
        if (!(c.fallT > 0) || !on) continue; R.fell++;
        const at = `${k0 < 0 ? '본 코스' : '갈림길 ' + k0} s ${Math.round(i * C.ds)} 줄 ${f} 각 ${a} ${v}m/s`, F = c.fl >= 0 ? T.links[c.fl] : T; Track.locate(F, c.fx, c.fz, null, 0, q, c.fy); const s = q.s;
        let go = 1e9, same = false; for (const r of on.r) { const g = r.k === c.fl ? (c.fl < 0 ? wrap(T, s - r.s) : s - r.s) : wrap(T, Kart.mainS(T, c.fl, s) - Kart.mainS(T, r.k, r.s)); if (r.k === c.fl) same = true; if (Math.abs(g) < Math.abs(go)) go = g; }
        const fly = Math.hypot(c.x - on.x, c.z - on.z), why = ` ${at} → ${c.fl < 0 ? '본 코스' : '갈림길 ' + c.fl} s ${Math.round(s)} (닿았던 자리에서 ${go.toFixed(0)}m)`;
        const ok = (F.gaps || []).some((g) => Math.abs(g.back - s) < 2) || (F.jumps || []).some((j) => Math.abs(j[0] - 3 - s) < 2) || T.presses.some((p) => Math.abs(p.s - 10 - s) < 2);
        if (!same && Math.abs(go) > 25) no('다른 길로', why); else if (go > Math.max(v < 0 ? 6 : 3, fly * 1.3 - 5)) no('앞으로', why); else if (go < -14 && !ok) no('너무 뒤로', why); if (go < -14) R.far = Math.max(R.far, -go);
        if (past && c.fl === past.k && s < past.b - 1) no('건넜는데 되돌아감', why);
        const x = after(c); if (x) no(x, why);
      }
    }
  });
  return R;
}
if (!isMainThread) { parentPort.on('message', (id) => parentPort.postMessage(course(id))); }
else {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((t) => !t.drill).map((t) => t.id), t0 = Date.now(), todo = ids.slice(); let bad = 0, live = 0;
  const show = (R) => { const w = Object.entries(R.bad); bad += w.reduce((a, b) => a + b[1], 0); console.log(R.id.padEnd(11), `보낸 차 ${R.n} · 떨어짐 ${R.fell} · 가장 멀리 뒤로 ${R.far.toFixed(0)}m` + (w.length ? '  ✗ ' + w.map(([a, b]) => a + ' ' + b).join(' · ') : '')); if (process.env.VERBOSE) { const seen = {}; for (const x of R.ex) { const g = x.replace(/ 줄.*→/, ' →').replace(/\(.*/, ''); if ((seen[g] = (seen[g] || 0) + 1) === 1) console.log('   ✗', x); } } };
  for (let j = 0; j < Math.min(Number(process.env.JOBS) || os.cpus().length, ids.length); j++) { const w = new Worker(__filename); live++; const next = () => { if (todo.length) w.postMessage(todo.shift()); else { w.terminate(); if (!--live) { console.log(bad ? `어긋난 것 ${bad}` : '모두 맞음', ((Date.now() - t0) / 1000).toFixed(0) + '초'); process.exit(bad ? 1 : 0); } } }; w.on('message', (R) => { show(R); next(); }); w.on('error', (e) => { console.error(e); process.exit(2); }); next(); }
}
