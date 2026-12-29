// Kart Party — 타임어택 (혼자 연습 전용): 달린 것을 적어 두고, 똑같이 다시 달리게 하고, 진짜로 달린 기록인지 확인함
//
// 원칙
//  - 주행 계산(kart.js)은 1/120초 고정 간격이고 난수가 없어서, 같은 자리에서 같은 버튼을 같은 때 누르면 언제나 똑같이 달림
//    → 영상 대신 '몇 번째 스텝에 어떤 버튼을 누르고 있었는지'만 적음 (2분 달린 것이 몇 KB). 반투명 상대와 1위 영상은 이것으로 다시 달린 것
//  - 시간도 스텝 수로 잼 (출발 신호 = 0번째). 폰이 느려도 빨라도 같은 시간이 나옴. 화면이 멈춰서 계산을 건너뛴 시간은 기록에 그대로 더함(lost)
//  - 0.2초마다 차의 자리 · 속도도 같이 적음 (cp). 기록을 확인할 때 견주고, 게임을 고쳐서 계산이 달라진 뒤에는 이것만으로 다시 보여 줌
//  - 기차 · 셔터 · 도는 지형지물도 늘 같은 때 같은 자리에 있게, 타임어택의 시계는 출발 신호가 언제나 GO(ms)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./track.js'), require('./kart.js'));
  else root.Attack = factory(root.Track, root.Kart);
})(typeof self !== 'undefined' ? self : this, function (Track, Kart) {
  'use strict';
  const H = Kart.P.H, MS = 1000 * H, F = Kart.F, wrap = Kart.wrap;
  const GO = 4500;                    // 타임어택 시계에서 출발 신호의 시각 (ms)
  const CK = 24;                      // 차의 자리를 적는 간격 (스텝: 0.2초)
  const BAN_BACK = 720;               // 밟은 바나나가 다시 생길 때까지 (스텝: 6초)
  const RESET_GAP = 360;              // 복귀는 3초에 한 번
  const ROAD = 12;                    // 복귀할 자리를 적어 두는 간격 (스텝: 0.1초)
  const START_LATE = 120;             // 출발 부스터는 출발 신호 뒤 이 스텝 안에만 (0.55초 + 늦은 화면 몫)
  const SECTOR_MIN = 240;             // 다음 구간까지 적어도 이만큼은 걸림 (서버와 같이 2초)
  const AGO = 75;                     // 복귀 · 추락 뒤의 자리를 견줄 '조금 전' (적어 둔 자리 75개: 15초)
  const NEAR = 0.08;                  // 다시 달린 차가 적어 둔 자리에서 이 안(m)이면 '똑같이 달림'
  const MAX_MS = 20 * 60 * 1000;      // 이보다 오래 걸린 것은 기록으로 안 침

  // ---------- 한 스텝 (달릴 때 · 다시 달릴 때 · 확인할 때 모두 이 함수로만 나아감) ----------
  // 버튼을 숫자 하나로: 아래 두 자리 = 방향(0 왼쪽, 1 안 누름, 2 오른쪽), 4 드리프트, 8 브레이크, 16 부스터(누른 순간), 32 익시드(누른 순간), 64 복귀, 128 · 256 출발 부스터(1 조금 어긋남, 2 딱 맞춤), 512 그 부스터가 큰 버튼에서 온 것(kart.js의 inp.stock. 이것이 생기기 전 기록에는 없고, 없으면 예전 그대로 순간 부스터부터)
  // INST는 적지 않고 화면에 켤 버튼을 알려 줄 때만 씀 (작은 순간 부스터 버튼)
  const B = { DRIFT: 4, BRAKE: 8, BOOST: 16, EXCEED: 32, RESET: 64, LEVEL: 128, STOCK: 512, INST: 1024 };
  const NONE = 1; // 아무것도 안 누름

  // 출발선에 선 차. 신호 전에 화면이 몇 장 그려졌든 똑같은 차로 시작하게, 새로 만들어서 땅에 내려앉힘
  function startCar(T, kt, pet) {
    const g = Track.grid(T, 0), c = Kart.create(g.x, g.z, g.yaw, kt, pet), inp = Kart.newInput(); c.y = Track.groundAt(T, g.x, g.z, null, L1, null);
    const w = T.now, z = T.t0; T.now = GO; T.t0 = GO; for (let k = 0; k < 12; k++) Kart.step(c, inp, T); T.now = w; T.t0 = z; c.ev = 0; c.hit = 0;
    return c;
  }
  // 한 번의 달리기. car: 이 차를 그대로 씀 (주행 화면의 내 차)
  function open(T, kt, laps, pet, car) {
    const c = startCar(T, kt, pet), road = { k: -1, s: c.s, d: c.d, hi: c.hi }; if (car) Object.assign(car, c);
    return { T, c: car || c, road, // road: 마지막으로 길 위를 달린 자리 (복귀하면 여기로)
       inp: Kart.newInput(), n: 0, laps: T.p2p ? 1 : laps, ban: new Uint8Array(T.bananas.length), back: [], resetAt: -RESET_GAP, boosted: false, seen: 0, // seen: 이번 스텝에 생긴 일 (kart.js의 ev)
      ps: Track.newProgress(), hi: null, s: 0, was: null, secAt: 0, line: null, lap: [], sp: [], fin: null }; // line: 이번 바퀴에 출발선을 넘은 때(ms), lap: 바퀴 시간들(선에서 선까지), sp: 구간마다 지난 때, fin: 완주한 때
  }
  function step(R, b) {
    const c = R.c, i = R.inp, lv = b >> 7 & 3;
    if (lv && !R.boosted && R.n <= START_LATE) { R.boosted = true; Kart.startBoost(c, Math.min(2, lv)); }
    if (b & B.RESET && canReset(R)) { R.resetAt = R.n; Kart.markRoad(c, R.T, R.road); const n = Kart.comeback(c, R.T, R.road); n.ev = c.ev | 1024; Object.assign(c, n); }
    i.go = true; i.steer = (b & 3) - 1; i.drift = !!(b & B.DRIFT); i.brake = !!(b & B.BRAKE); i.boost = !!(b & B.BOOST); i.stock = !!(b & B.STOCK); i.exceed = !!(b & B.EXCEED); i.hold = false;
    live(R);
    if (R.seen & 2048 && c.ws >= 0) { R.road.k = c.wk; R.road.s = c.ws; } // (끊긴 길을 건넌 뒤 떨어졌으면 건너온 쪽에서)
    if (R.seen & 2048 && ahead(R) > 30) { const n = Kart.comeback(c, R.T, R.road); c.fx = n.x; c.fz = n.z; c.fy = n.y; c.fyaw = n.yaw; c.fl = R.road.k; } // (떨어져서 앞쪽 다른 길로 옮겨지는 것도 막음)
    if (R.n % ROAD === 0) Kart.markRoad(c, R.T, R.road);
  }
  // 떨어진 차를 다시 놓을 자리(c.fx, c.fz)가 마지막으로 달리던 자리보다 얼마나 앞인지 (m)
  function ahead(R) {
    const T = R.T, c = R.c, k = c.fl >= 0 && T.links[c.fl] ? c.fl : -1; Track.locate(k < 0 ? T : T.links[k], c.fx, c.fz, null, 0, L1, k < 0 ? c.fy : undefined);
    const go = Kart.mainS(T, k, L1.s) - Kart.mainS(T, R.road.k, R.road.s); return go - T.len * Math.round(go / T.len);
  }
  // 이 달리기의 시계와 바나나로 한 스텝. drive(c, inp): 버튼을 정함 (봇 상대가 씀. 코스는 다른 차들과 같이 쓰는 것이라 끝나면 되돌려 놓음)
  function live(R, drive) {
    const T = R.T, c = R.c, now = T.now, t0 = T.t0, gone = T.banGone, item = T.item, ev = c.ev;
    while (R.back.length && R.back[0].n <= R.n) R.ban[R.back.shift().i] = 0;
    T.now = GO + R.n * MS; T.t0 = GO; T.banGone = R.ban; T.item = 0; c.ev = 0; c.inf = 0; c.tow = 0; c.towA = 0;
    if (drive) drive(c, R.inp);
    Kart.step(c, R.inp, T);
    if (c.ev & 64 && c.ban >= 0 && !R.ban[c.ban]) { R.ban[c.ban] = 1; R.back.push({ n: R.n + BAN_BACK, i: c.ban }); }
    T.now = now; T.t0 = t0; T.banGone = gone; T.item = item; R.seen = c.ev; c.ev |= ev;
    R.n++;
  }
  const canReset = (R) => R.n - R.resetAt >= RESET_GAP && !(R.c.fallT > 0);

  // 구간 · 바퀴 · 완주 판정 (server.js · practice.html의 onCarState와 같은 규칙을 스텝마다). 시간은 선을 넘은 순간(지난 스텝과 이번 스텝 사이)까지 셈
  const L1 = {}, L2 = {};
  function judge(R, x, z, y) {
    if (R.fin != null) return;
    const T = R.T, t = R.n * MS;
    Track.locate(T, x, z, R.hi, 30, L1, y); if (Math.abs(L1.d) > T.half + 1) Track.locate(T, x, z, null, 0, L1, y);
    R.hi = L1.i; const s = Track.progress(T, x, z, y, L1.s, L1.d), was = R.was; R.was = s; R.s = s;
    if (Track.strayed(T, x, z, L1, L2)) return;
    const next = R.ps.next; if (Track.linkPass(T, R.ps, x, z, y, L1.s, L1.d)) { for (let k = next; k !== R.ps.next; k = (k + 1) % T.sectors) R.sp.push(t); return; } // (멀리 도는 갈림길로 건너뛴 구간도 지난 때를 적음: 다른 길로 온 기록과 같은 구간끼리 견주게)
    if (Track.sectorOf(T, s) !== R.ps.next) return;
    if (R.secAt && R.n - R.secAt < SECTOR_MIN) return;
    R.secAt = R.n;
    const line = Track.advance(T, R.ps, s); let cross = t;
    if (line && was != null && was > T.len / 2 && s < T.len / 2) { const before = T.len - was; cross = t - MS + MS * (before / Math.max(1e-6, before + s)); }
    if (T.p2p) {
      if (line) R.line = cross;
      if (Track.finished(T, R.ps, 1)) { cross = t; if (was != null && was < T.fin && s >= T.fin && s - was < 60) cross = t - MS + MS * ((T.fin - was) / Math.max(1e-6, s - was)); R.lap.push(cross - R.line); R.fin = cross; }
    } else if (line) {
      if (R.ps.lap >= 1) R.lap.push(cross - R.line);
      R.line = cross; if (R.ps.lap >= R.laps) R.fin = cross;
    }
    R.sp.push(cross);
  }

  // ---------- 적기 · 읽기 ----------
  // 숫자 줄을 글자로 (한 글자에 5비트씩, 여섯째 비트는 '더 있음'. 작은 수일수록 짧음)
  const CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', IX = new Int8Array(128).fill(-1); for (let k = 0; k < 64; k++) IX[CH.charCodeAt(k)] = k;
  const put = (out, v) => { do { const d = v & 31; v = Math.floor(v / 32); out.push(CH[v ? d | 32 : d]); } while (v); }, puts = (out, v) => put(out, v < 0 ? -v * 2 - 1 : v * 2);
  function reader(s) {
    let i = 0;
    const get = () => { let v = 0, m = 1; for (;;) { const d = i < s.length ? IX[s.charCodeAt(i++) & 127] : -1; if (d < 0 || m > 4e9) throw new Error('기록을 읽을 수 없어요'); v += (d & 31) * m; m *= 32; if (d < 32) return v; } };
    return { get, gets: () => { const v = get(); return v & 1 ? -(v + 1) / 2 : v / 2; }, end: () => i >= s.length };
  }
  const QX = 50, QV = 20, QW = 500, QY = 20, QG = 20; // 자리 2cm, 속도 5cm/s, 방향 0.002rad, 높이 5cm, 게이지 1/20
  const snap = (c) => [Math.round(c.x * QX), Math.round(c.z * QX), Math.round(c.vx * QV), Math.round(c.vz * QV), Math.round(wrap(c.yaw) * QW), Math.round(c.y * QY), Kart.flagsOf(c), Math.round(c.gauge * QG), c.boosters, Math.round(c.ex * QG)];
  const TURN = Math.round(2 * Math.PI * QW), guess = (p, v) => p + Math.round(v * CK * H * QX / QV); // 다음 자리의 어림: 지금 속도로 곧게 (어긋난 만큼만 적음)
  function encode(I, C, sp, lap) { // I: [이어진 스텝 수, 버튼]의 줄, C: CK 스텝마다의 snap (끝난 순간의 것도 하나 더)
    const a = [], c = [], q = [], r = [];
    for (const v of I) put(a, v);
    let p = null;
    for (const v of C) {
      if (!p) for (const x of v) puts(c, x);
      else { puts(c, v[0] - guess(p[0], p[2])); puts(c, v[1] - guess(p[1], p[3])); for (let k = 2; k < v.length; k++) { let d = v[k] - p[k]; if (k === 4) { if (d > TURN / 2) d -= TURN; else if (d < -TURN / 2) d += TURN; } if (k === 6) put(c, v[6] ^ p[6]); else puts(c, d); } }
      p = v;
    }
    let w = 0; for (const x of sp) { const v = Math.round(x); put(q, v - w); w = v; } for (const x of lap) put(r, Math.round(x));
    return [a, c, q, r].map((x) => x.join('')).join('.');
  }
  function decode(d) {
    const [a, c, q, r] = String(d).split('.'), I = [], C = [], sp = [], lap = []; if (r == null) throw new Error('기록을 읽을 수 없어요');
    let R = reader(a), n = 0; while (!R.end()) { const k = R.get(); I.push(k, R.get()); n += k; if (!k || n > MAX_MS / MS) throw new Error('기록을 읽을 수 없어요'); }
    R = reader(c); let p = null;
    while (!R.end()) {
      const v = []; for (let k = 0; k < 10; k++) { const x = p && k === 6 ? R.get() : R.gets(); v.push(!p ? x : k === 6 ? x ^ p[6] : k < 2 ? x + guess(p[k], p[k + 2]) : p[k] + x); }
      v[4] -= TURN * Math.round(v[4] / TURN); C.push(p = v); if (C.length > Math.ceil(n / CK) + 1) break; // (끝없이 큰 값 · 긴 줄을 보내서 폰을 멈추게 하지 못하게)
    }
    R = reader(q); let w = 0; while (!R.end()) sp.push(w += R.get());
    R = reader(r); while (!R.end()) lap.push(R.get());
    if (C.length !== Math.ceil(n / CK) + 1) throw new Error('기록을 읽을 수 없어요');
    return { I, C, sp, lap, n };
  }

  // 달리면서 적기. 버튼(b)을 넣어 한 스텝 나아가고, 완주하면 done()으로 기록을 꺼냄
  function recorder(T, kt, laps, pet, car) {
    const R = open(T, kt, laps, pet, car), I = [], C = [snap(R.c)];
    return { R, step(b) {
      step(R, b); const k = I.length; if (k && I[k - 1] === b) I[k - 2]++; else I.push(1, b);
      if (R.n % CK === 0) C.push(snap(R.c));
      judge(R, R.c.x, R.c.z, R.c.y); return R.fin != null;
    }, done(lost) { const best = Math.min(...R.lap); if (R.n % CK) C.push(snap(R.c)); return { ms: Math.round(R.fin + (lost || 0)), lost: Math.round(lost || 0), lap: Math.round(best), laps: R.laps, kt: R.c.kt, d: encode(I, C, R.sp, R.lap) }; } };
  }

  // ---------- 다시 달리기 (반투명 상대 · 1위 영상) ----------
  // 적어 둔 자리만으로 다시 보여 줄 때: 부스터 누름 가운데 순간 부스터였던 것(몇 번째 스텝). 0.2초 토막 안에 짧은 부스터가 새로 켜졌고, 누른 수가 쓴 부스터보다 많으면 큰 버튼 표시가 없는 첫 누름이 순간 부스터
  function smallTaps(D) {
    const out = new Set(), by = new Map(); let n = 0;
    for (let k = 0; k < D.I.length; k += 2) { const b = D.I[k + 1]; if (b & B.BOOST) for (let m = 0; m < D.I[k]; m++) { const q = Math.floor((n + m) / CK); if (!by.has(q)) by.set(q, []); by.get(q).push([n + m, b]); } n += D.I[k]; }
    for (const [q, L] of by) { const a = D.C[q], w = D.C[q + 1]; if (!w || a[6] & F.MINI || !(w[6] & F.MINI) || L.length <= a[8] - w[8]) continue; const p = L.find((x) => !(x[1] & B.STOCK)); if (p) out.add(p[0]); }
    return out;
  }
  // same: 그 기록을 낸 때와 주행 계산이 같은지 (phys). 같으면 버튼만으로 똑같이 달리고, 다르면(또는 달리다 어긋나면) 적어 둔 자리를 부드럽게 이어서 보여 줌
  // inst: 이번 스텝에 누른 부스터가 순간 부스터로 나갔는지 (화면에 켤 버튼을 고를 때 씀)
  function follow(T, run, same, pet, car) { // (적어 둔 자리로만 이을 때는 smallTaps가 어림함)
    const D = decode(run.d), R = open(T, run.kt, run.laps, pet, car), G = { R, D, b: NONE, inst: false, loose: !same, end: D.n, off: 0 }; let k = 0, left = D.I.length ? D.I[0] : 0, small = null;
    G.step = () => {
      if (R.n >= D.n) return false;
      while (left <= 0) { k += 2; left = D.I[k]; } left--; G.b = D.I[k + 1];
      G.inst = false;
      if (G.loose) { if (G.b & B.BOOST) G.inst = (small || (small = smallTaps(D))).has(R.n); glide(R, D, G.b); return true; }
      step(R, G.b); G.inst = !!(G.b & B.BOOST && R.seen & 4096) && !(G.b & B.STOCK);
      if (R.n % CK === 0) { const v = D.C[R.n / CK]; G.off = Math.max(Math.abs(v[0] / QX - R.c.x), Math.abs(v[1] / QX - R.c.z)); if (G.off > NEAR) { G.loose = true; } }
      return true;
    };
    return G;
  }
  // 적어 둔 자리 사이를 이은 길 위에 차를 놓음 (계산은 안 하고, 보이는 상태만 적어 둔 대로 입힘)
  const at = { x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, w: 0, jump: false, v: null };
  function between(D, n, o) {
    const k = Math.min(Math.floor(n / CK), D.C.length - 1), a = D.C[k], b = D.C[Math.min(k + 1, D.C.length - 1)], end = Math.min((k + 1) * CK, D.n), u = a === b ? 0 : (n - k * CK) / (end - k * CK), dt = (end - k * CK) * H;
    const ax = a[0] / QX, az = a[1] / QX, bx = b[0] / QX, bz = b[1] / QX, avx = a[2] / QV, avz = a[3] / QV, bvx = b[2] / QV, bvz = b[3] / QV, far = Math.hypot(bx - ax, bz - az), sp = Math.max(Math.hypot(avx, avz), Math.hypot(bvx, bvz));
    o.jump = far > sp * dt * 1.6 + 2.5; o.v = u < 0.5 || a === b ? a : b; // (웜홀 · 다시 출발: 사이를 잇지 않고 가운데에서 건너뜀)
    if (a === b || o.jump) { const q = o.v, e = a === b ? (n - k * CK) * H : u < 0.5 ? u * dt : (u - 1) * dt; o.vx = q[2] / QV; o.vz = q[3] / QV; o.x = q[0] / QX + o.vx * e; o.z = q[1] / QX + o.vz * e; o.y = q[5] / QY; o.yaw = q[4] / QW; o.w = 0; return o; }
    const u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
    o.x = ax * h0 + avx * dt * h1 + bx * h2 + bvx * dt * h3; o.z = az * h0 + avz * dt * h1 + bz * h2 + bvz * dt * h3;
    o.vx = avx + (bvx - avx) * u; o.vz = avz + (bvz - avz) * u; o.y = (a[5] + (b[5] - a[5]) * u) / QY;
    let dy = b[4] - a[4]; if (dy > TURN / 2) dy -= TURN; else if (dy < -TURN / 2) dy += TURN; o.w = dy / QW / dt; o.yaw = wrap(a[4] / QW + dy / QW * u);
    return o;
  }
  function glide(R, D, b) {
    const c = R.c, T = R.T, was = Kart.flagsOf(c); R.n++; between(D, R.n, at);
    const v = at.v, f = v[6], on = (m) => !!(f & m), up = (m) => on(m) && !(was & m), hold = (m, t) => (on(m) ? Math.max(t, 0.05) : 0), far = Math.hypot(at.x - c.x, at.z - c.z) > 3;
    c.x = at.x; c.z = at.z; c.yaw = at.yaw; c.vx = at.vx; c.vz = at.vz; c.w = at.w; c.steer += Kart.clamp((b & 3) - 1 - c.steer, -8 * H, 8 * H);
    c.drift = on(F.DRIFT_R) ? 1 : on(F.DRIFT_L) ? -1 : 0; c.boostT = hold(F.BOOST, 0); c.padT = 0; c.miniT = hold(F.MINI, 0); c.mk = on(F.MINI) ? 1 : 0; c.spinT = hold(F.SPIN, 0); c.ghostT = hold(F.GHOST, 0); c.flatT = hold(F.FLAT, 0); c.fallT = hold(F.FALL, 0); c.rail = on(F.RAIL) ? c.rail || 1 : 0; c.exOn = on(F.EX) ? 1 : 0; c.air = on(F.AIR) ? 1 : 0;
    c.gauge = v[7] / QG; c.boosters = v[8]; c.ex = v[9] / QG; c.ct = 0; c.hit = 0;
    const sp = Math.hypot(c.vx, c.vz); c.slip = sp > 4 && !c.air ? wrap(Math.atan2(c.vx, c.vz) - c.yaw) : 0; if (Math.abs(c.slip) > Kart.P.LEAN_MAX) c.slip = 0; // (뒤로 가는 중)
    const drag = c.drag; c.dd = !on(F.DRAG) || c.drift ? 0 : Math.abs(c.slip) > 0.05 ? Math.sign(c.slip) : c.dd; c.drag = c.dd && (drag || Math.abs(c.slip) > Kart.P.SLIDE_END) ? 1 : 0; // 버튼을 놓고 미끄러지는 중(누운 쪽) · 그중 끌기: 기울기 · 불꽃 · 자국 · 게이지 빛이 이것을 봄
    c.ly = Track.rideY(T, c.x, c.z, at.y, Track.groundAt(T, c.x, c.z, far ? null : c.hi, L1, at.y), L1); c.hi = L1.i; c.s = L1.s; c.d = L1.d; c.y = c.air || c.fallT ? at.y : c.ly; c.snap = 0;
    if (far || c.flatT || c.rail || (was & F.FALL && !c.fallT)) Kart.edgeOff(c); else if (T.hasCliff && !c.fallT) Kart.edgeLook(c, T, c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw), c.hi, c.ly, c.air, H); // 길 끝에 걸쳐 기운 모습 (다시 출발하면 바로 섬)
    c.ev |= (up(F.BOOST) ? 1 : 0) | (up(F.MINI) && !on(F.BOOST) ? 2 : 0) | (up(F.EX) ? 65536 : 0) | (up(F.AIR) ? 16 : 0) | (was & F.AIR && !on(F.AIR) ? 8 : 0) | (up(F.FALL) ? 2048 : 0) | (up(F.FLAT) ? 512 : 0) | (up(F.RAIL) ? 32 : 0) | (c.drag && !drag ? 16384 : 0) | (far ? 1024 : 0);
  }

  // ---------- 진짜로 달린 기록인지 ----------
  // 같은 주행 계산(same)이면 버튼대로 다시 달려 봐서 적힌 시간에 완주하는지, 아니면 적힌 길이 코스를 다 돌고 말이 되는 빠르기인지 봄.
  // 조금씩 나눠서 계산함 (yield마다 쉬어 감). { ok, why }
  function* check(T, run, same) {
    let D; try { D = decode(run.d); } catch (e) { return { ok: false, why: '읽을 수 없음' }; }
    if (T.drill || !(run.ms > 5000) || run.ms > MAX_MS || !(run.lost >= 0) || !Kart.TYPES[run.kt] || run.laps !== (T.p2p ? 1 : run.laps) || !(run.laps >= 1)) return { ok: false, why: '값이 이상함' };
    const R = open(T, run.kt, run.laps); let bad = 0;
    if (same) {
      for (let k = 0; k < D.I.length; k += 2) for (let m = 0; m < D.I[k]; m++) {
        if (R.fin != null) return { ok: false, why: '완주한 뒤에도 달림' };
        step(R, D.I[k + 1]); judge(R, R.c.x, R.c.z, R.c.y);
        if (R.n % CK === 0) {
          const v = D.C[R.n / CK], ex = v[0] / QX - R.c.x, ez = v[1] / QX - R.c.z, e = Math.max(Math.abs(ex), Math.abs(ez)); if (e > bad) bad = e;
          if (e > NEAR) return { ok: false, why: '버튼대로 달리면 다른 곳으로 감', at: R.n * H, off: e };
        }
        if (R.n % 120 === 0) yield;
      }
    } else {
      const g = Track.grid(T, 0), dt = CK * H; if (Math.hypot(D.C[0][0] / QX - g.x, D.C[0][1] / QX - g.z) > 3) return { ok: false, why: '출발 자리가 다름' };
      let odd = 0, jump = 0, skip = 0, last = T.len - 9, lastN = 0, moved = false, fly = 0, px = g.x, pz = g.z; const w = T.warp, W0 = w && Track.posAt(T, w.s0, 0), W1 = w && Track.posAt(T, w.s1, 0), fine = new Map(); // 적힌 속도와 움직인 거리가 안 맞는 토막(벽에 부딪히면 조금 생김) · 건너뛴 토막(웜홀 · 복귀 · 추락)
      const off = (v, x, z, y) => Math.hypot(v[0] / QX - x, v[1] / QX - z, v[5] / QY - y);
      for (let k = 1; k * CK <= D.n; k++) {
        const a = D.C[k - 1], b = D.C[k], bx = b[0] / QX, bz = b[1] / QX, dx = bx - a[0] / QX, dz = bz - a[1] / QX, far = Math.hypot(dx, dz), rail = (a[6] | b[6]) & F.RAIL, sp = Math.max(Math.hypot(a[2], a[3]), Math.hypot(b[2], b[3])) / QV;
        if (far > sp * dt * 1.6 + 2.5) { // 건너뛴 토막: 복귀 · 추락은 조금 전에 지나온 곳 가까이로만, 웜홀은 정해진 곳으로만
          jump++; let d = w && off(a, W0.x, W0.z, W0.y) < 60 && off(b, W1.x, W1.z, W1.y) < 60 ? -1 : 1e9; for (let q = k - 1; q >= 0 && q >= k - AGO; q--) d = Math.min(d, off(D.C[q], bx, bz, b[5] / QY)); if (d < 40) { fine.set(k, d < 0 ? 1e9 : 120); if (d > 10) skip += d; }
        } else if (sp > (rail ? 220 : 90)) return { ok: false, why: '너무 빠름' }; else if (!rail && Math.hypot(dx - (a[2] + b[2]) / QV / 2 * dt, dz - (a[3] + b[3]) / QV / 2 * dt) > 1) odd++;
      }
      if (odd > 5 + D.C.length * 0.06 || jump > 4 + D.C.length * 0.1 || skip > 120) return { ok: false, why: '움직임이 이상함', odd, jump, skip };
      while (R.n < D.n + 3 && R.fin == null) {
        const wait = T.p2p && R.ps.lap < 0, k = Math.floor((R.n + 1) / CK), v = D.C[Math.min(k, D.C.length - 1)], v2 = D.C[Math.min(k + 1, D.C.length - 1)]; R.n++; between(D, R.n, at); if (!at.jump) fly += Math.hypot(at.x - px, at.z - pz); px = at.x; pz = at.z; // fly: 마지막 '달리던 자리'를 떠나 떠 있는 동안 지나온 거리
        const land = at.jump && at.v === v2 && !moved; if (land) R.hi = null; judge(R, at.x, at.z, at.y); if (R.n % 240 === 0) yield;
        if (land) { // 옮겨진 자리가 달리던 자리보다 앞이면 안 됨 (복귀 · 추락은 뒤로만. 지나온 곳 가까이면, 갈림길에서 진행 거리가 조금 튀는 것까지는 봐줌)
          const lim = fine.get(k + 1) || 40, go = R.s - last + (wait ? T.len : 0), a = T.p2p ? go : go - T.len * Math.round(go / T.len); if (check.log) check.log.push([Math.round(a), lim, Math.round(R.s), Math.round(last)]); // (떠 있던 동안 날아온 거리 fly만큼은 더 앞이어도 됨: 끊긴 길을 뛰어 건너자마자 떨어지면 건너온 쪽에서 다시 출발함)
          if (a > lim + (lim === 120 ? fly : 0) || (lim === 40 && a < -300)) return { ok: false, why: '길을 건너뜀', at: R.n * H, from: last, to: R.s };
        }
        moved = at.jump && at.v === v2; if (moved || (!at.jump && (R.n - lastN > AGO * CK || !((v[6] | v2[6]) & (F.FALL | F.FLAT | F.AIR | F.RAIL))))) { last = R.s; lastN = R.n; fly = 0; } // (떠 있거나 떨어지는 동안의 자리는 아래쪽 다른 길로 잡힐 수 있어서 '달리던 자리'로 안 침. 너무 오래 떠 있으면 침)
      } // (적어 둔 자리는 2cm 단위라, 끝 선에 살짝 못 미쳐 보일 수 있어서 3스텝 더)
    }
    if (R.fin == null) return { ok: false, why: '완주하지 않음' };
    const gap = Math.abs(R.fin + run.lost - run.ms), best = Math.min(...R.lap); // (적어 둔 자리는 2cm · 0.2초 간격이라 조금 어긋날 수 있음)
    if (gap > (same ? 3 : 60)) return { ok: false, why: '시간이 다름', gap };
    if (Math.abs(best - run.lap) > (same ? 3 : 120)) return { ok: false, why: '최고 바퀴가 다름', best };
    return { ok: true, bad, best, sp: R.sp };
  }
  const verify = (T, run, same) => { const it = check(T, run, same); let r; do r = it.next(); while (!r.done); return r.value; };

  // 주행 계산이 같은 판인지 알아보는 표시: kart.js와 (다른 코스를 뺀) track.js, 이 파일의 달리는 부분의 글에서 설명 · 빈칸을 빼고 셈. 설명만 고친 것은 같은 판으로 봄
  //  파일을 새로 받지 않고 지금 돌고 있는 함수의 글을 읽음 (화면을 열어 둔 사이에 새 판이 올라와도 틀린 표시를 안 붙이게)
  const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/\s+/g, '');
  // 초보모드에만 걸리는 줄(kart.js의 '@초보')을 뺀 글: 타임어택은 언제나 보통 드리프트라서, 초보모드만 고친 것은 같은 판임
  const ordinary = (s) => s.replace(/^.*@초보<[\s\S]*?@초보>.*$/gm, '').replace(/^.*@초보\s*$/gm, '');
  function hash(s, h = 0x811c9dc5) { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
  let base = 0; const marks = new Map();
  function phys(id) {
    if (!base) { const t = Track.text(), a = t.indexOf('const DEFS = {'), b = t.indexOf('\n  };', a); base = hash(bare(ordinary(Kart.text())) + bare(a < 0 || b < 0 ? t : t.slice(0, a) + t.slice(b)) + bare([startCar, open, step, ahead, live, canReset, judge].join('\n')) + [GO, BAN_BACK, RESET_GAP, ROAD, START_LATE, SECTOR_MIN]) || 1; }
    if (!marks.has(id)) marks.set(id, hash(JSON.stringify(Track.DEFS[id]), base).toString(36)); return marks.get(id);
  }

  // 한 주는 한국 시간 월요일 0시부터. 몇 번째 주인지 (저장소 규칙 firestore.rules와 같은 계산)
  const WEEK = 7 * 864e5, MON = 313200000; // 1970년 1월 5일(월) 0시 KST
  const weekOf = (ms) => Math.floor((ms - MON) / WEEK), weekStart = (w) => w * WEEK + MON;

  // 순위판 이름: 코스 + 기본 바퀴 수(바뀌면 새 순위판). 주행이 크게 달라져 옛 기록과 견줄 수 없으면 앞머리를 바꿔 새로 시작함(옛 기록은 저장소에 그대로 남음).
  // d2 = 2026-12-27 카러플 녹화에 맞춘 드리프트부터. 저장소 규칙이 받는 글자는 영어 소문자와 숫자뿐(firestore.rules)
  const SEASON = 'd3', board = (id) => { const m = Track.meta(id); return SEASON + id + '-' + (m.p2p ? 1 : m.laps); }, boardId = (k) => k.slice(SEASON.length).replace(/-\d+$/, ''); // boardId: 순위판 이름에서 코스 id

  return { GO, CK, MS, B, NONE, START_LATE, board, boardId, open, step, live, judge, canReset, recorder, follow, check, verify, encode, decode, phys, ordinary, weekOf, weekStart };
});
