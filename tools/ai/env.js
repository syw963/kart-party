// 봇 학습장: 여러 경기를 한꺼번에 돌리며 차마다 본 것(obs) · 상(rew)을 내놓음. 게임과 같은 public/track.js · kart.js · botbrain.js를 그대로 씀
'use strict';
const path = require('path'), PUB = process.env.KART_PUB || path.join(__dirname, '../../public');
const Track = require(path.join(PUB, 'track.js')), Kart = require(path.join(PUB, 'kart.js')), Brain = require(path.join(PUB, 'botbrain.js'));
// 학습장에서만: 갈림길에서 40m 넘게 떨어져 있으면 그 길 위의 자리를 자세히 찾지 않고 '길 밖'이라고만 함 (kart.js는 갈림길마다 스텝마다 물어보는데, 멀면 어차피 안 씀. 달린 결과는 똑같음: tools/ai/env-check.js)
if (!process.env.SLOW) { const real = Track.locate; Track.locate = (C, x, z, hint, win, out, yRef) => {
  if (C.open && C.N) { let b = C.box; if (!b || b.xs !== C.xs) { b = C.box = { xs: C.xs, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (let i = 0; i < C.N; i++) { b.x0 = Math.min(b.x0, C.xs[i] - 40); b.x1 = Math.max(b.x1, C.xs[i] + 40); b.z0 = Math.min(b.z0, C.zs[i] - 40); b.z1 = Math.max(b.z1, C.zs[i] + 40); } }
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) { out.i = 0; out.s = 0; out.d = 1e4; out.nx = C.nx ? C.nx[0] : 1; out.nz = C.nz ? C.nz[0] : 0; out.end = true; return out; } }
  return real(C, x, z, hint, win, out, yRef); }; }
const P = Kart.P, H = P.H, { HOLD, NOBS, NACT } = Brain, pmod = (a, n) => ((a % n) + n) % n;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 상과 벌 (한 번 정할 때마다). 가장 큰 것은 언제나 '앞으로 나아간 거리'이고, 나머지는 보기 흉한 운전을 막는 작은 벌
const REW = {
  move: 0.02,     // 길을 따라 나아간 1m마다
  wall: 0.024,    // 벽 · 지형지물에 박은 세기(m/s)마다 (게임에서 벽에 스쳐 잃는 속도가 작아서, 벽에 기대 달리는 버릇이 이득이 되지 않게)
  weak: 2.5,      // 쉬운 봇(rest 5초 이상)은 벽 벌을 이만큼 곱함: 조금 느려도 벽에 덜 박게
  lag: 1,         // 반응이 늦은 봇(lag 1 이상, 쉬운 봇 말고)은 벽 벌을 이만큼 곱함
  fallLag: 1,     // 쉬움 ~ 초월 봇(반응이 늦거나 쉬는 봇)은 떨어진 벌을 이만큼 곱함
  fall: 0.5,      // 낭떠러지에서 떨어짐 (1.5초를 잃는 것 말고 더. 떨어지는 동안 나아간 것으로 치는 거리도 여기서 갚음)
  flat: 1.2,      // 기차 · 셔터 · 프레스에 깔림
  ban: 0.2,       // 바나나를 밟음
  bump: 0.0025,   // 다른 차에 부딪힌 세기마다 (옆으로 닿으면 세게 튕김: kart.js CAR_POP)
  steer: 0.002,   // 방향키를 바꿈 (손을 덜덜 떨지 않게)
  btn: 0.0015,    // 드리프트 · 브레이크를 바꿈
  miss: [0.3, 6],  // 가려던 지름길 입구를 놓침: 그만큼 더 도는 거리(× move). 가장 작게 · 가장 크게 (더 도는 거리를 다 갚아야 '한 바퀴를 도는 시간'이 짧은 운전이 가장 많은 상을 받음)
  tip: 0.03,      // 벽 없는 가장자리에서 넘어가는 중 (걸음마다. 떨어지기 전부터 아프게 해야 어디서 잘못했는지 빨리 배움)
  stuck: 0.5,     // 4초 동안 못 나아가서 길로 되돌려짐
};
// 자주 틀리는 자리를 더 연습하기: 길을 CELL m씩 나눠서(본 코스 · 갈림길마다) 지나갈 때마다 받은 벌을 적어 두고, 벌이 많은 자리일수록 그 앞(BACK m)에서 자주 출발함. 그 가운데 ENT만큼은 지름길 입구 앞에서 (많이 놓치는 입구일수록 더)
const CELL = 40, BACK = [30, 320], ENT = 0.45, FARB = [230, 380]; // FARB: 지름길 입구 앞에서는 넷 가운데 셋을 이만큼 앞에서 (부스터를 쓸지 정하는 자리부터)
const TABLE = (() => { try { return JSON.parse(require('fs').readFileSync(process.env.LINKS || path.join(__dirname, 'links.json'))); } catch (e) { return {}; } })();
class Spots {
  constructor(ids, w, more, skip, pin) { // more: { 코스: 배 } 그 코스의 자리를 더 자주, pin: { 코스: [[갈림길(본길 -1), s, 배]...] } 그 자리를 콕 집어 더 자주
    this.c = {}; this.more = more || {}; this.list = []; ids.forEach((id, q) => { const T = Track.build(id), parts = [[-1, T.p2p ? T.fin : T.len], ...T.links.map((L, k) => [k, L.len]).filter(([k]) => Brain.usable(T.links[k]) && Brain.pathOf(T, 1 << k, 0).mask)], M = this.c[id] = {}, p0 = Brain.pathOf(T, 0, 0), on = new Set(); for (let i = 0; i < p0.N; i++) if (p0.lk[i] < 0) on.add(Math.floor(p0.pr[i] / CELL)); // (on: 정말 달리는 자리. 결승선 너머와 웜홀이 건너뛰는 길은 뺌)
      for (const [k, len] of parts) { const n = Math.max(1, Math.ceil(len / CELL)); M[k] = { at: this.list.length, n }; for (let i = 0; i < n; i++) this.list.push({ id, k, s: (i + 0.5) * CELL, w: w[q], p: 0, x: k < 0 && !on.has(i) ? 0 : this.more[id] || 1, ent: k >= 0 && !i && !((skip && skip[id]) || []).includes(k) ? (pmod(T.links[k].sB - T.links[k].sA, T.len) - T.links[k].len < -50 ? 0.1 : 1) : 0, r: 0, n: 1 }); } });
    for (const id in pin || {}) for (const [k, s, m] of this.c[id] ? pin[id] : []) for (const b of [0, 1]) { const g = this.c[id][k], q = g && this.list[g.at + Math.min(g.n - 1, Math.max(0, Math.floor(s / CELL) - b))]; if (q) { q.x *= b ? Math.sqrt(m) : m; q.pin = 0.05; } }
    this.sum = new Float64Array(this.list.length); this.ent = this.list.filter((q) => q.ent); this.esum = new Float64Array(this.ent.length); this.t = 0;
  }
  note(id, k, s, r) { const g = this.c[id][k]; if (!g) return; const q = this.list[g.at + Math.min(g.n - 1, Math.max(0, Math.floor(s / CELL)))]; q.r = q.r * 0.9995 + r; q.n = q.n * 0.9995 + 1; } // (지나간 걸음마다의 벌. 오래된 것은 잊음)
  pick(R) {
    const rate = (q) => (q.n < 40 ? 8 / (40 + q.p) : Math.min(2, q.r / q.n * 14)); // (14걸음 = 한 자리를 한 번 지나는 동안)
    if (this.t-- <= 0) { let a = 0; this.t = 300; this.list.forEach((q, i) => { a += (rate(q) + (q.pin || 0.003)) * q.x; this.sum[i] = a; }); a = 0; this.ent.forEach((q, i) => { a += (rate(q) + 0.15) * q.ent * q.x; // (멀리 도는 갈림길은 조금만)
      this.esum[i] = a; }); }
    const E = this.ent.length && R() < ENT, S = E ? this.esum : this.sum, v = R() * S[S.length - 1]; let a = 0, b = S.length - 1; while (a < b) { const m = (a + b) >> 1; if (S[m] < v) a = m + 1; else b = m; } const q = (E ? this.ent : this.list)[a]; q.p++; return q; // (p: 고른 횟수. 아무리 골라도 아무도 안 지나가는 자리는 차츰 덜 고름)
  }
}
// 떨어졌다가 선 채로 다시 출발하는 연습: 벽 없는 길 앞의 자리(15m마다)를 모아 두고, 자주 떨어지는 자리일수록 더 자주 고름. 드문 일이라 그냥 달려서는 거의 못 겪고, 못 배우면 떨어진 자리에서 또 떨어지기를 되풀이함
const AW = (q) => q.r * q.r * 3 + 0.01; // (잘 떨어지는 자리에 훨씬 더 몰아 줌)
class Again {
  constructor(ids) {
    this.ids = []; this.c = {};
    for (const id of ids) { const T = Track.build(id), L = [], ms = [0, ...T.links.map((l, k) => (Brain.usable(l) ? Brain.pathOf(T, 1 << k, 0).mask : 0)).filter((m) => m)];
      for (const m of ms) { const p = Brain.pathOf(T, m, 0); for (let n = 4; n < p.N - 14; n += 3) { let cl = 0, no = 0; for (let e = -3; e < 14; e++) { const q = n + e; if (p.cl[q] & 3) cl = 1; if ((p.gj[q] && e >= 0) || q === p.brk) no = 1; } const k = p.lk[n], s = p.pr[n]; if (!cl || no || (m && k < 0) || (T.p2p && s > T.fin - 80) || (k >= 0 && (T.links[k].gate || T.links[k].rail || T.links[k].nobot)) || [...(T.belts || []), ...(T.warp ? [T.warp] : [])].some((b) => k < 0 && s > b.s0 - 5 && s < b.s1 + 5)) continue; L.push({ m, n, r: 0.3 }); } } // r: 여기서 출발하면 떨어지는 비율
      // 끊긴 길 앞에서 다시 출발하는 자리도 (위에서는 끊긴 곳이 가까우면 뺌): 선 채로 달려가 뛰어넘고 내려앉는 것까지
      for (const m of ms) { const p = Brain.pathOf(T, m, 0); [T, ...T.links].forEach((C, i) => { const k = i - 1; if ((m === 0) !== (k < 0) || (k >= 0 && (C.gate || C.rail || C.nobot))) return; for (const g of C.gaps || []) { const to = k < 0 ? g.back : C.sA + pmod(C.sB - C.sA, T.len) * g.back / C.len; let n = -1, e = 3; for (let q = 0; q < p.N; q++) if (p.lk[q] === k) { const w = p.pr[q] - to, u = Math.abs(w - T.len * Math.round(w / T.len)); if (u < e) { e = u; n = q; } } if (n >= 0) L.push({ m, n, r: 0.3 }); } }); }
      if (L.length) { this.ids.push(id); this.c[id] = L; } }
  }
  course(R) { const w = this.ids.map((id) => this.c[id].reduce((a, q) => a + AW(q), 0)); let v = R() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) if ((v -= w[i]) <= 0) return this.ids[i]; return this.ids[0]; }
  pick(id, R) { const L = this.c[id]; let v = R() * L.reduce((a, q) => a + AW(q), 0); for (const q of L) if ((v -= AW(q)) <= 0) return q; return L[0]; }
}
// 지금 부스터를 누르면 정말 나가는지 (botbrain.js press와 같게. 반응이 늦은 봇은 누르는 때가 나중이라 모름)
const canBoost = (q) => { const c = q.c, A = q.A; if (c.rail || c.spinT > HOLD * H) return false; return (c.ibT > 0 && !A.noIb && !c.air) || ((c.boosters > 0 || !!c.inf) && !(c.boostT > 0.12) && A.tb + 1 >= A.save * 15); };
// 길이 갑자기(6m 안에 1.2m 넘게) 좁아지는 벽 모서리: [길의 점, 어느 쪽(1: hi, -1: lo)]
const notches = (p, T) => { if (p.nt) return p.nt; const E = []; for (let n = 2; n < p.N - 3; n++) { if ((p.cl[n] & 3) || p.gj[n]) continue; const h = p.hi[n] - Math.min(p.hi[n + 1], p.hi[n + 2]), l = Math.max(p.lo[n + 1], p.lo[n + 2]) - p.lo[n]; if (h > 1.2) E.push([n, 1]); if (l > 1.2) E.push([n, -1]); }
  for (const o of T.obs) if (!o.mv && !o.off && !o.hole && Number.isFinite(o.s)) for (let n = 2; n < p.N - 3; n++) if (p.lk[n] < 0 && p.pr[n] <= o.s && p.pr[n + 1] > o.s) for (let q = 0; q < 3; q++) E.push([n, 0, o]); // 길에 놓인 지형지물(분수대 · 기둥) 앞도
  return p.nt = E; };
const linkBits = (T) => { let m = 0; T.links.forEach((L, k) => { if (Brain.usable(L) && Brain.pathOf(T, 1 << k, 0).mask) m |= 1 << k; }); return m; }; // (본 코스에서 들어갈 수 있는 갈림길 모두)

const near2 = (p, s, T) => { if (s < p.pr[0]) s += T.len; let a = 0, b = p.N - 1; while (a < b) { const m = (a + b) >> 1; if (p.pr[m] < s) a = m + 1; else b = m; } return a; }; // 본 코스로 친 거리 → 이 길의 점

class Race {
  constructor(n, rnd, opt) { this.n = n; this.rnd = rnd; this.opt = opt; this.cars = []; this.T = null; this.reset(); }
  pick() { // 코스 고르기: 긴 코스를 조금 더 자주
    const { ids, w } = this.opt; let r = this.rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < ids.length; i++) if ((r -= w[i]) <= 0) return ids[i]; return ids[0];
  }
  reset() {
    const R = this.rnd; for (const q of this.cars) if (q.at) q.at.r += 0.05 * (q.fell - q.at.r);
    this.re = this.opt.again && this.opt.again.ids.length && R() < this.opt.re; this.wed = this.re && R() < (this.opt.wedge || 0); this.slow = this.opt.slow && !this.re && R() < this.opt.slow; // wed: 벽 · 모서리에 코를 박고 선 채로 출발하는 짧은 판, slow: 쉬움 ~ 초월 봇이 자주 틀리는 자리 앞에서 그 봇들이 출발하는 판
    const spot = this.spot = !this.re && R() < (this.opt.focus || 0) ? (this.slow ? this.opt.spotsW : this.opt.spots).pick(R) : null, T = this.T = Track.build(this.re && !this.wed ? this.opt.again.course(R) : spot ? spot.id : this.pick());
    this.item = R() < 0.15 ? 1 : 0; this.inf = !this.item && R() < 0.06 ? 1 : 0; this.bump = R() < 0.92; this.tow = R() < 0.7; this.lead0 = R() < 0.35 ? R() * 350 : 0; // lead0: 이 판에 없는 앞차까지의 거리 (견인을 받으며 달리는 것도 배우게)
    this.gone = new Uint8Array(T.bananas.length); this.back = []; this.drops = [];
    this.t0 = Math.floor(R() * 2e5); this.t = 0; this.left = 45 + R() * 60; this.links = linkBits(T) & ~((this.opt.skip && this.opt.skip[T.id]) || []).reduce((a, k) => a | 1 << k, 0); if (spot) { this.left = 14 + R() * 24; if (spot.ent) { this.left = 12 + R() * 10; this.bump = false; } } // (입구 앞 연습은 짧게, 서로 안 부딪히게: 잘 들어가는 법만 배우게)
    if (this.re) { this.left = 5 + R() * 4; this.bump = false; this.item = 0; } this.grid = !spot && !this.re && R() < 0.25; if (!this.grid) this.t = R() * 60; // (출발 자리에서 시작하지 않는 판은 경기 시계도 아무 때나)
    this.at = null; if (spot) { const s = spot.k < 0 ? spot.s : spot.ent ? T.links[spot.k].sA : T.links[spot.k].sA + pmod(T.links[spot.k].sB - T.links[spot.k].sA, T.len) * spot.s / T.links[spot.k].len; const B = spot.ent && R() < 0.75 ? FARB : BACK; this.at = s - B[0] - R() * (B[1] - B[0]) + 22; if (T.p2p) this.at = Math.max(30, this.at); this.at = pmod(this.at, T.len); }
    this.pack = !this.re && !this.grid && !(spot && spot.ent) && R() < (this.opt.pack || 0); // pack: 서너 대씩 나란히 붙은 채로 시작하는 판. 낭떠러지에서 떨어지는 것은 거의 다 굽이에서 옆 차에 밀려서인데, 흩어져 시작하면 붙는 일이 드묾
    this.cars.length = 0; for (let k = 0; k < this.n; k++) this.cars.push(this.spawn(k, this.grid));
  }
  // 봇 한 대: 성격(실력 · 카트 · 펫 · 갈 길)을 아무렇게나
  spawn(k, grid) {
    const R = this.rnd, T = this.T, clean = R() < (this.re ? 0.35 : this.slow ? 0.1 : this.opt.clean || 0.6), at = this.re && !this.wed ? this.opt.again.pick(T.id, R) : null; let real = -1;
    let mask = 0; const m = R(), best = (this.opt.table && this.opt.table[T.id]) || TABLE[T.id] || [0]; if (m < 0.55) mask = best[Math.floor(R() * best.length)]; else if (m < 0.68) mask = this.links; else if (m < 0.85) mask = this.links & Math.floor(R() * 4294967296); mask >>>= 0; // (정해 둔 빠른 길을 가장 많이)
    // 부스터를 억지로 아껴 보기(no: 이때까지 부스터 누름을 뺌, 신경망에게는 '안 누름을 골랐다'고 알림): 부스터가 있으면 곧바로 쓰는 버릇이 굳은 뒤로는 '아꼈다가 지름길 안에서 쓰면 더 빠르다'를 스스로 겪어 볼 일이 없으므로
    //   (save 1: 입구까지 far m 남은 자리부터 지름길 안까지. 더 멀리서부터 아끼면 쓸 수 있는 부스터를 버리는 셈이고, 더 가까우면 이미 늦음. 2: 아무 때나 1~5초)
    const ent = this.spot && this.spot.ent, held = ent && this.opt.hold && (this.opt.hold[T.id] || []).includes(this.spot.k), save = ent && R() < (held ? 0.5 : 0.12) ? 1 : R() < 0.1 ? 2 : 0;
    if (this.spot && this.spot.k >= 0) { const b = 1 << this.spot.k; mask = (mask | b) >>> 0; if (!(Brain.pathOf(T, mask, 0).mask & b)) mask = b; } // (그 갈림길로 가는 봇만)
    if (at) mask = at.m;
    const A = Brain.agent({ mask, iv: at || R() < 0.6 ? 0 : Math.floor(R() * 3), mir: R() < (this.opt.mir || 0.5) ? 1 : -1, rnd: R, wait: 0,
      lag: clean || R() < 0.3 ? 0 : 1 + Math.floor(R() * 4), hold: clean || R() < 0.5 ? 1 : 2 + Math.floor(R() * 2), sloppy: clean || R() < 0.4 ? 0 : R() * 1.6, noDrag: !clean && R() < 0.5 ? 1 : 0, noIb: !clean && R() < 0.5 ? 1 : 0, noSnake: !clean && R() < 0.5 ? 1 : 0,
      rest: clean || R() < 0.45 ? 0 : 0.5 + R() * 6, save: clean || R() < 0.45 ? 0 : R() * 9 });
    if (!clean && R() < ((this.re && this.opt.reWeak) || this.opt.weak || 0)) Object.assign(A, { noDrag: 1, noIb: R() < 0.7 ? 1 : 0, noSnake: 1, rest: 5 + R() * 15, save: 9 + R() * 20, care: R() < 0.2 ? 0 : R() * 10, lag: 1 + Math.floor(R() * 3) }); // 쉬운 봇처럼: 드리프트를 거의 안 하고 굽이 앞에서 브레이크를 밟음. 벽에 덜 박는 쪽으로 배움(아래 벌이 더 큼)
    if (!clean && R() < (this.slow ? 1 : this.opt.real || 0)) { // 게임에 나오는 봇(쉬움 ~ 초월)의 성격 그대로, 숫자만 조금씩 흔들어서
      real = Math.floor(R() * 7); const a = Kart.BOT.LEVELS[real].ai, f = () => 0.75 + R() * 0.5; Object.assign(A, { lag: a.lag || 0, hold: a.hold || 1, sloppy: (a.sloppy || 0) * f(), rest: (a.rest || 0) * f(), save: (a.save || 0) * f(), care: (a.care || 0) * f(), noDrag: a.noDrag || 0, noIb: a.noIb || 0, noSnake: a.noSnake || 0 });
      if (!at && !(this.spot && this.spot.k >= 0) && R() < 0.7) { const o = Math.floor(R() * 7); A.want = A.mask = mask = Brain.choose(T, o, Kart.BOT.cutOf(o, real), real) >>> 0; } // 갈 길도 게임에서 그 실력이 고르는 길로
    }
    const kt = R() < 0.35 ? 0 : Math.floor(R() * Kart.TYPES.length), pet = Math.floor(R() * 4), p = Brain.pathOf(T, mask, A.iv); let x, z, y, yaw, v = 0;
    if (grid) { const g = Track.grid(T, k); x = g.x; z = g.z; yaw = g.yaw; y = T.ys[Math.round((T.len - 10) / T.ds) % T.N]; }
    else {
      const ok = (n) => { for (let e = -3; e < 14; e++) { const j = pmod(n + e, p.N); if (p.gj[j] || j === p.brk) return false; } const s = p.pr[n]; if (T.p2p && s > T.fin - 80) return false; for (const b of [...(T.belts || []), ...(T.warp ? [T.warp] : [])]) if (s > b.s0 - 5 && s < b.s1 + 5) return false; return p.lk[n] < 0 || !(T.links[p.lk[n]].gate || T.links[p.lk[n]].rail || T.links[p.lk[n]].nobot); }; // (레일 위 · 뛰어넘을 곳 바로 앞에서는 시작하지 않음)
      const near = (s) => near2(p, s, T); // (본 코스로 친 거리 → 이 길의 점. 지름길 안도)
      let n = -1; if (this.at !== null && R() < (ent ? 0.97 : 0.8)) { n = near(pmod(this.at - R() * 45, T.len)); if (ent) for (let q = 0; q < 50 && !ok(n); q++) n = pmod(n - 1, p.N); if (!ok(n)) n = -1; } for (let q = 0; n < 0 && q < 50; q++) { const e = Math.floor(R() * p.N); if (ok(e)) n = e; } if (n < 0) n = 0; if (at) { let e = Math.floor(R() * 3); while (e > 0 && (at.n - e < 0 || p.gj[at.n - e])) e--; n = at.n - e; } // (끊긴 곳 바로 뒤에서 다시 출발하는 자리도 있으니 그 안에서는 시작하지 않게)
      if (this.at === null) this.at = p.pr[n];
      const a = p.lo[n] + 2, b = p.hi[n] - 2, d = R() < 0.7 ? Math.max(a, Math.min(b, p.d[n] + (R() - 0.5) * 6)) : a < b ? a + (b - a) * R() : (a + b) / 2;
      x = p.x[n] + p.nx[n] * d; z = p.z[n] + p.nz[n] * d; y = p.y[n]; yaw = p.yaw[n] + (R() - 0.5) * (R() < 0.15 ? 1.6 : 0.2); v = R() < 0.15 ? R() * 12 : R() < 0.4 ? 36 + R() * 8 : 18 + R() * 18;
      if (at || (!ent && R() < (p.cl[n] & 3 ? 0.3 : 0.06))) { v = 0; yaw = p.yaw[n]; const e = (a + b) / 2 + (R() - 0.5) * Math.max(0, b - a) * 0.7; x = p.x[n] + p.nx[n] * e; z = p.z[n] + p.nz[n] * e; } // 떨어졌다가 다시 출발하는 것처럼 선 채로 (벽 없는 길에서 더 자주: 여기서 못 배우면 떨어진 자리에서 또 떨어지기를 되풀이함)
      if (this.wed) { // 벽 · 모서리에 끼인 자리: 길이 갑자기 좁아지는 모서리 앞(셋 가운데 둘) 아니면 아무 벽 옆에, 엉뚱한 쪽을 보고 서 있음. 빠져나오는 법은 그냥 달려서는 거의 못 겪음
        const E = notches(p, T); let m = n, sd = R() < 0.5 ? 1 : -1, ob = null; if (E.length && R() < 0.67) { const g = E[Math.floor(R() * E.length)]; if (ok(g[0])) { m = g[0]; sd = g[1] || sd; ob = g[2]; } } v = 0; const w = sd > 0 ? p.hi[m] : p.lo[m], e = w - sd * (0.6 + R() * R() * 3); x = p.x[m] + p.nx[m] * e; z = p.z[m] + p.nz[m] * e; y = p.y[m]; yaw = p.yaw[m] + (R() < 0.6 ? (R() - 0.5) * 2 : (R() - 0.5) * 5); if (ob) { const a = p.yaw[m] + Math.PI + (R() - 0.5) * 2.4; x = ob.x + Math.sin(a) * (ob.r + 0.5); z = ob.z + Math.cos(a) * (ob.r + 0.5); y = ob.y; }
      }
    }
    let by = null; if (this.pack && k % 4 && this.cars.length === k) { // 앞 번호 차 바로 옆에 (둘 다 본 코스에 있고, 옆자리가 길 안일 때만)
      const o = this.cars[k - 1], w = Math.atan2(o.c.vx, o.c.vz), ov = Math.hypot(o.c.vx, o.c.vz), i = Math.max(0, Math.min(p.N - 1, near2(p, o.s1, T))), l = { i: 0, s: 0, d: 0, nx: 0, nz: 0 }; let sd = R() < 0.5 ? 1 : -1;
      if (ov > 5 && o.on1 && p.lk[i] < 0) for (let q = 0; q < 2 && !by; q++, sd = -sd) { const e = sd * (0.9 + R() * 1.3), f = (R() - 0.5) * 3, X = o.c.x + Math.cos(w) * e + Math.sin(w) * f, Z = o.c.z - Math.sin(w) * e + Math.cos(w) * f; Track.locate(T, X, Z, null, 0, l, o.c.y); const j = Math.max(0, Math.min(p.N - 1, near2(p, l.s, T))); if (p.lk[j] < 0 && Math.hypot(p.x[j] + p.nx[j] * l.d - X, p.z[j] + p.nz[j] * l.d - Z) < 4 && l.d > p.lo[j] + 0.8 && l.d < p.hi[j] - 0.8) by = o; if (by) { x = X; z = Z; y = o.c.y; yaw = w; v = Math.max(5, ov + (R() - 0.5) * 3); } }
    }
    const c = Kart.create(x, z, yaw, kt, pet); c.vx = Math.sin(yaw) * v; c.vz = Math.cos(yaw) * v; c.y = c.ly = y; if (T.layered) c.snap = 0; const lo = { i: 0, s: 0, d: 0, nx: 0, nz: 0 }; Track.locate(T, x, z, null, 0, lo, y); c.hi = lo.i; c.s = lo.s; c.d = lo.d;
    if (!grid) { c.gauge = R(); c.ex = R() * P.EX_MAX; c.boosters = this.inf ? 0 : R() < 0.4 ? 1 : R() < 0.2 ? 2 : 0; c.ghostT = 0.6; if (at && R() < (this.opt.empty || 0.5)) { c.ex = R() * 0.3; if (R() < 0.7) c.boosters = 0; } if (by) c.boostT = by.c.boostT; else if (v > 36 && save !== 1) c.boostT = R() * P.BOOST_T; if (save === 1 && !c.boosters && R() < 0.7) c.boosters = 1; } else if (R() < 0.6) Kart.startBoost(c, R() < 0.5 ? 2 : 1);
    A.tick = Math.floor(R() * A.hold); A.nz = A.sloppy * (R() - 0.5);
    const q = { c, A, inp: Kart.newInput(), sx: x, sz: z, sAt: this.t, tot: 0, real, run: this.cars.length ? this.cars.reduce((a, q) => a + q.run, 0) / this.cars.length : 0, pr: null, s1: 0, u: 0, pp: null, st: 0, dr: false, br: false, box: this.t + R() * 8, rk: this.t + 5 + R() * 40, hit: 0, mk: 0, save, far: 180 + R() * 60, at, fell: 0, no: save === 1 ? 1e9 : save ? this.t + R() * 3 : 0, on: 0 };
    Brain.follow(A, c, T); q.mk = A.mask; q.s1 = Brain.progress(A); q.on1 = A.P && A.P.lk[A.i] < 0; q.by = by ? 1 : 0; q.inp.go = true;
    if (save === 1) { const d = pmod(T.links[this.spot.k].sA - q.s1, T.len); q.far = Math.min(q.far, d - 25); if (q.far < 170 || d > 600) q.save = 0; } return q;
  }
  enter() { const T = this.T; T.t0 = this.t0; T.now = this.t0 + this.t * 1000; T.banGone = this.gone; T.item = this.item; T.drops = this.item ? this.drops : null; } // 코스 정보는 여러 판이 같이 쓰므로, 이 판의 시계 · 바나나를 걸어 놓고 씀
  // 정한 행동으로 1/15초. out: 상 · 끊김(1 = 여기서 다른 판으로 넘어감) · 배우는 데 쓸지
  step(act, k0, rew, cut, use, stat) {
    const T = this.T, cars = this.cars, n = this.n, list = this.list || (this.list = []); this.enter(); list.length = 0;
    for (const q of cars) { list.push(q.c); q.u = q.A.P ? q.A.P.cs[q.A.i] + q.A.a : 0; q.pp = q.A.P; q.r = 0; }
    for (let k = 0; k < n; k++) { const q = cars[k]; if (!q.save) continue; const p = q.A.P;
      if (q.save === 1) { if (q.no && p) { const e = p.lk[q.A.i]; if (e >= 0 && e === (this.spot ? this.spot.k : -1) && q.A.i - p.il[e][0] > 14) q.no = 0; else if (q.lost) q.no = 0; } } // 지름길에 42m 들어가면(또는 놓치면) 풀어 줌
      else if (this.t > q.no) { if (q.on) { q.on = 0; q.no = this.t + 4 + this.rnd() * 12; } else { q.on = 1; q.no = this.t + 1 + this.rnd() * 4; } }
      if ((q.save === 1 ? q.no && p && this.spot && pmod(T.links[this.spot.k].sA - q.s1 + 60, T.len) < q.far + 60 : q.on) && canBoost(q) && !(q.c.ibT > 0 && !q.A.noIb && !q.c.air)) { const v = act[k0 + k]; if (Math.floor(v / NACT) & 1) { act[k0 + k] = v - NACT; q.mod = 1; } } }
    // use: 1 배움, 2 학습장이 고친 행동, 4 · 8 부스터 · 익시드를 누르면 정말 나감
    for (let k = 0; k < n; k++) { const q = cars[k], I = q.inp; use[k0 + k] = q.c.flatT > 0 || q.c.fallT > 0 || q.c.rail > 1 || (q.c.rail && !(T.belt && T.belt[q.c.hi])) || q.A.tick % q.A.hold ? 0 : (q.mod ? 3 : 1) + (q.A.lag || canBoost(q) ? 4 : 0) + (q.A.lag || (!q.c.air && q.c.ex - q.c.exU >= P.EX_MIN) ? 8 : 0); q.mod = 0; Brain.sway(q.A); Brain.act(q.A, q.c, I, act[k0 + k]); if (!q.A.lag && (q.A.ovr || q.c.spinT > HOLD * H)) use[k0 + k] = 0; // (낀 차를 대신 빼 주는 동안 · 바나나를 밟고 도는 동안은 누른 것이 아무 일도 안 하니 안 배움)
      if (I.steer !== q.st) q.r -= REW.steer * Math.abs(I.steer - q.st); if (I.drift !== q.dr) q.r -= REW.btn; if (I.brake !== q.br) q.r -= REW.btn; q.st = I.steer; q.dr = I.drift; q.br = I.brake; if (q.c.hang > 1 && !(q.c.fallT > 0)) q.r -= REW.tip; }
    for (let s = 0; s < HOLD; s++) {
      T.now = this.t0 + this.t * 1000;
      if (s % 4 === 0) for (const q of cars) Kart.wake(q.c, this.spot && this.spot.ent ? [] : list, 4 * H); // (입구 앞 연습에서는 슬립스트림도 없음: 한데 모여 출발해서 모두 너무 빨라짐)
      for (const q of cars) {
        const c = q.c; c.inf = this.inf; const h0 = c.hit; Kart.step(c, q.inp, T);
        if (c.hit > h0 && c.hit > 1.5) { q.r -= REW.wall * (q.A.rest >= 5 && q.A.noSnake ? REW.weak : q.A.lag ? REW.lag : 1) * Math.min(20, c.hit - h0 * 0.9); stat.wall++; }
        if (c.ev & 64) { this.gone[c.ban] = 1; this.back.push([this.t + 6, c.ban]); q.r -= REW.ban; stat.ban++; } if (c.ev & 2048) { q.r -= REW.fall * (q.A.lag || q.A.rest ? REW.fallLag : 1); q.fell = 1; q.drop = 1; if (!q.at) stat.fall++; } if (c.ev & 512) { q.r -= REW.flat; stat.flat++; } if (c.ev & 1024) q.fb = 1; if (c.ev & 4) stat.gain++; if (c.ev & 4096) stat.ib++; if (c.ev & 16384) stat.drag++; if (c.ev & 2097152) stat.rev++; if (c.ev & 65536) stat.ex++;
        c.ev = 0;
      }
      if (this.bump && s % 2 === 1) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { Kart.collideCars(cars[a].c, cars[b].c, hit); if (hit.hit) { const j = Math.min(12, Math.hypot(hit.jx, hit.jz)); cars[a].r -= REW.bump * j; cars[b].r -= REW.bump * j; stat.bump++; } }
      this.t += H;
    }
    T.now = this.t0 + this.t * 1000;
    while (this.back.length && this.back[0][0] <= this.t) this.gone[this.back.shift()[1]] = 0;
    if (this.item) this.items();
    let lead = -1e9; for (const q of cars) lead = Math.max(lead, q.run); lead += this.lead0;
    this.left -= HOLD * H; const over = this.left <= 0;
    for (let k = 0; k < n; k++) {
      const q = cars[k], c = q.c, A = q.A; Kart.tow(c, this.tow ? lead - q.run : 0, HOLD * H);
      if (Math.hypot(c.x - q.sx, c.z - q.sz) > 5 || c.flatT > 0 || c.fallT > 0) { q.sx = c.x; q.sz = c.z; q.sAt = this.t; }
      else if (this.t - q.sAt > 4) { const g = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d), m = Kart.create(g.x, g.z, g.yaw, c.kt, c.pet); m.hi = c.hi; Kart.keepGauge(m, c); m.ghostT = 1.5; q.c = m; q.sx = g.x; q.sz = g.z; q.sAt = this.t; q.r -= REW.stuck; stat.stuck++; }
      Brain.follow(A, q.c, T); let du = 0; const p = A.P;
      { const lost = q.mk & ~A.mask & A.want, s = Brain.progress(A); q.mk = A.mask; q.lost = 0; // 갈림길 길에서 본 코스로 밀려남(입구를 놓침 · 들어갔다가 벽에 박고 튕겨 나옴): 만나는 곳까지 남은 거리가 늘어난 만큼 갚음
        if (lost && p.lk[A.i] < 0 && !(q.c.fallT > 0)) for (let e = 0; e < T.links.length; e++) if ((lost >> e) & 1) {
          const L = T.links[e], w = pmod(L.sB - L.sA, T.len), left = pmod(L.sB - s, T.len), was = pmod(q.s1 - L.sA + 200, T.len) - 200, rest = was > 0 ? L.len * Math.max(0, 1 - was / w) : L.len - was; if (left > w + 120 || rest < 4 || (left - rest < 8 && rest < L.len * 0.8)) continue; // (벌써 다 지나온 갈림길 · 만나는 곳 조금 앞에서 본 코스로 나온 것은 놓친 것이 아님)
          const pay = (this.opt.pay && this.opt.pay[T.id]) || 1; q.r -= Math.min(REW.miss[1], pay * Math.max(REW.miss[0], (left - rest) * REW.move)); q.lost |= 1 << e; stat.miss++; }
        q.s1 = s; }
      if (p === q.pp) { du = p.cs[A.i] + A.a - q.u; if (du < -p.len / 2) du += p.len; else if (du > p.len / 2) du -= p.len; if (Math.abs(du) > 25) du = du > 0 ? 0 : q.fb && du > -300 ? du : -8; } else { const e = p.yaw[A.i]; du = q.c.fallT > 0 ? 0 : (q.c.vx * Math.sin(e) + q.c.vz * Math.cos(e)) * HOLD * H; }
      { const s = Brain.progress(A), e = q.pr === null ? 0 : pmod(s - q.pr + T.len / 2, T.len) - T.len / 2; q.pr = s; if (Math.abs(e) < 60) q.run += e; }
      // (fb: 떨어졌다가 뒤쪽 길에 다시 섬. 다시 달려야 하는 만큼 그대로 갚음)
      q.fb = 0; q.tot += du; stat.dist += du; stat.n++; { const sp = q.real >= 0 && !q.at && !this.wed ? this.opt.spotsW : !A.lag && !A.sloppy && !A.rest && !A.save ? this.opt.spots : null; if (sp) { const k = p.lk[A.i], s = p.pr[A.i], L = k >= 0 ? T.links[k] : null; sp.note(T.id, k, L ? pmod(s - L.sA, T.len) / pmod(L.sB - L.sA, T.len) * L.len : s, Math.max(0, -q.r - 0.006) + (q.drop ? 1.5 : 0)); // (떨어지면 2~3초를 잃으니 더 크게 침)
        if (q.lost) for (let e = 0; e < T.links.length; e++) if ((q.lost >> e) & 1) { const g = sp.list[sp.c[T.id][e].at]; g.r += -q.r; g.n += 14; } } } q.drop = 0; rew[k0 + k] = q.r + REW.move * du; let end = over; if (T.p2p) { const s = Brain.progress(A); if (s > T.fin && s < T.fin + 200) end = true; }
      cut[k0 + k] = end ? 1 : 0; if (end && !over) { this.at = null; cars[k] = this.spawn(k, false); }
    }
    if (over) this.reset();
  }
  // 아이템전 흉내: 부스터를 가끔 얻고, 가끔 로켓에 맞고, 길에 떨어진 바나나를 밟음
  items() {
    const R = this.rnd, D = this.drops;
    for (const q of this.cars) {
      const c = q.c; if (this.t > q.box) { q.box = this.t + 5 + R() * 9; if (c.boosters < 2) c.boosters += R() < 0.3 ? 3 : 1; if (R() < 0.3 && !c.air && c.fallT <= 0) { const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw); D.push({ x: c.x - sy * 4, z: c.z - cy * 4, y: c.y, end: this.t + 45 }); } }
      if (this.t > q.rk) { q.rk = this.t + 15 + R() * 40; if (!c.air && c.fallT <= 0 && c.flatT <= 0 && !c.rail) Kart.spinOut(c, 2); }
      if (c.banT <= 0 && !c.air) for (let i = 0; i < D.length; i++) { const b = D[i]; if (Math.hypot(b.x - c.x, b.z - c.z) < P.BAN_R && Math.abs(b.y - c.y) < 1.5) { D.splice(i, 1); Kart.spinOut(c, 2); q.r -= REW.ban; break; } }
    }
    while (D.length && (D[0].end < this.t || D.length > 14)) D.shift();
  }
  observe(out, k0) { this.enter(); const list = []; for (const q of this.cars) list.push(q.c); for (let k = 0; k < this.n; k++) { const q = this.cars[k]; Brain.observe(q.A, q.c, this.T, list, out, (k0 + k) * NOBS); } }
}
const hit = {};
class Fleet {
  // layout: 판마다 차 몇 대인지 [8, 8, 4, 1 ...]. course: 정하면 그 코스만. hard: { 코스: 배 } 어려워하는 코스를 더 자주, focus: 자주 틀리는 자리 앞에서 출발하는 판의 비율, re: 벽 없는 길에서 선 채로 다시 출발하는 짧은 판의 비율, table: { 코스: [갈림길 비트...] } links.json 대신 배울 때 탈 길, spot: { 코스: 배 } focus 가운데 그 코스를 더 자주, hold: { 코스: [갈림길] } 부스터를 아끼고 들어가야 하는 입구, pay: { 코스: 배 } 입구를 놓친 벌을 더 크게, skip: { 코스: [갈림길] } 들어가도 느려서 안 배울 갈림길, weak · reWeak: 쉬운 봇의 비율(보통 판 · 다시 출발하는 판), real: 게임에 나오는 봇의 성격 그대로인 차의 비율, clean: 종말 봇처럼 달리는 차의 비율, slow: 쉬움 ~ 초월 봇이 자주 틀리는 자리를 따로 연습하는 판의 비율(spotW: { 코스: 배 } 그 가운데 그 코스를 더 자주), wedge: 다시 출발하는 짧은 판 가운데 벽에 끼인 채 출발하는 것의 비율, rew: { 이름: 값 } 상과 벌(REW)을 바꿈, mir: 좌우를 뒤집지 않고 달리는 봇의 비율(게임의 봇은 늘 안 뒤집으니, 다 배운 뒤 마무리로 배울 때 0.9쯤으로), empty: 다시 출발하는 판 가운데 익시드가 거의 빈 채로 출발하는 비율
  constructor(layout, seed, opt) {
    if (opt && opt.rew) Object.assign(REW, opt.rew);
    const ids = Track.list().filter((x) => !x.drill).map((x) => x.id), hard = (opt && opt.hard) || {}, w = ids.map((id) => Math.sqrt(Track.build(id).len) * (hard[id] || 1)); this.opt = Object.assign({ ids, w }, opt); if (this.opt.course) { const only = this.opt.course.split(','); this.opt.ids = only; this.opt.w = only.map(() => 1); } if (this.opt.focus) { this.opt.spots = new Spots(this.opt.ids, this.opt.w, this.opt.spot, this.opt.skip); this.opt.spotsW = this.opt.slow ? new Spots(this.opt.ids, this.opt.w, this.opt.spotW, this.opt.skip, this.opt.pin) : null; } if (this.opt.re) this.opt.again = new Again(this.opt.ids);
    this.races = layout.map((n, i) => new Race(n, rng(seed * 1009 + i * 7919 + 1), this.opt)); this.N = layout.reduce((a, b) => a + b, 0); this.stat = {}; this.clear();
  }
  clear() { for (const k of ['wall', 'ban', 'fall', 'flat', 'gain', 'ib', 'drag', 'rev', 'ex', 'bump', 'stuck', 'miss', 'dist', 'n']) this.stat[k] = 0; }
  observe(obs) { let k = 0; for (const r of this.races) { r.observe(obs, k); k += r.n; } }
  step(act, obs, rew, cut, use) { let k = 0; for (const r of this.races) { r.step(act, k, rew, cut, use, this.stat); r.observe(obs, k); k += r.n; } }
}
module.exports = { Track, Kart, Brain, Fleet, Race, Spots, Again, REW, rng, linkBits, PUB };
