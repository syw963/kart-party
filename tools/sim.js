// 주행 시뮬레이션 공통 부분: 코스 하나를 운전 방식 하나로 헤드리스 주행하며 '자연스럽지 않은 순간'을 기록
// (게임과 같은 public/track.js · public/kart.js를 그대로 씀)
'use strict';
const Track = require('../public/track.js');
const Kart = require('../public/kart.js');
require('../public/botbrain.js'); // 게임의 봇(Kart.BOT.config)이 신경망으로 운전하게. 아래 운전 방식들은 규칙으로 달림
const P = Kart.P, H = P.H, wrap = Kart.wrap, clamp = Kart.clamp;

// 난수 (같은 씨앗이면 같은 주행)
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 운전 방식
//  net: 게임의 봇 (신경망, lv = 실력)
//  bot: 규칙으로 짠 운전(autoDrive). speed > 1 이면 사람보다 빠른 차 (길 · 벽 검사를 더 거칠게)
//  human: autoDrive가 낸 조작을 버튼(-1/0/1)으로 바꾸고 lag초 늦게 넣음
//  hug: 한쪽 벽에 계속 붙어서 긁으며 달림 (side +1 왼쪽, -1 오른쪽)
//  chaos: 3초 마구잡이 조작 → 5초 봇 운전을 되풀이 (구석에 끼는 곳 찾기)
const DRIVERS = {
  net0: { name: '게임 봇 쉬움', kind: 'bot', lv: 0 },
  net7: { name: '게임 봇 종말', kind: 'bot', lv: 7 },
  center: { name: '봇 가운데', kind: 'bot', o: { lane: 0 } },
  left: { name: '봇 왼쪽 줄', kind: 'bot', o: { lane: 4.5 } },
  right: { name: '봇 오른쪽 줄', kind: 'bot', o: { lane: -4.5 } },
  edgeL: { name: '봇 왼쪽 끝줄', kind: 'bot', o: { lane: 30 } },
  edgeR: { name: '봇 오른쪽 끝줄', kind: 'bot', o: { lane: -30 } },
  cut: { name: '봇 지름길', kind: 'bot', o: { lane: 0, cut: true, fork: 1 } },
  easy: { name: '봇 쉬운 길', kind: 'bot', o: { lane: 1.2, easy: true } },
  nodrift: { name: '드리프트 안 씀', kind: 'bot', o: { lane: 0, drift: false } },
  god: { name: '빠른 차(1.33배)', kind: 'bot', o: { lane: 0.6, cut: true, fork: 1 }, speed: 1.33, gauge: 5 },
  inf: { name: '무한 부스터', kind: 'bot', o: { lane: 0 }, inf: true },
  tech: { name: '봇 끌기·순부', kind: 'bot', o: { lane: 0, ib: 1, drag: 1 } }, // 드리프트를 놓은 뒤 끌기 · 순간 부스터를 늘 함
  human: { name: '사람 흉내', kind: 'human', o: { lane: 0 }, lag: 0.05 },
  humanTech: { name: '사람 끌기·순부', kind: 'human', o: { lane: 0, ib: 1, drag: 1 }, lag: 0.08 },
  humanLate: { name: '사람 흉내(늦음)', kind: 'human', o: { lane: 2.5 }, lag: 0.18 },
  hugL: { name: '왼쪽 벽 긁기', kind: 'hug', side: 1 },
  hugR: { name: '오른쪽 벽 긁기', kind: 'hug', side: -1 },
  chaos: { name: '마구잡이', kind: 'chaos', seed: 7 },
  chaos2: { name: '마구잡이 2', kind: 'chaos', seed: 99, inf: true },
};

function simulate(id, drvKey, opt) {
  opt = opt || {};
  const drv = typeof drvKey === 'string' ? DRIVERS[drvKey] : drvKey;
  const T = Track.build(id);
  T.banGone.fill(opt.noBanana ? 1 : 0);
  const laps = T.p2p ? 1 : (opt.laps || 1);
  const g = Track.grid(T, opt.grid || 0);
  let c = Kart.create(g.x, g.z, g.yaw, opt.kt); const inp = Kart.newInput();
  const ps = Track.newProgress(), rnd = rng(drv.seed || 1);
  const cfg = drv.lv === undefined ? drv.o : Kart.BOT.config(opt.grid || 0, drv.lv, rnd).drive;
  const ev = { wall: [], stuck: [], off: [], pop: [], kink: [], micro: [], air: [], yaw: [], dip: [], sjump: [], nan: [], level: [], flat: [], fall: [] };
  const st = { id, drv: drv.name, finished: false, t: 0, dist: 0, ev, maxSp: 0, avgSp: 0, trace: opt.trace ? [] : null };
  const maxT = opt.sec || (drv.kind === 'chaos' ? 240 : T.len * laps / 12 + 40);
  const lagN = Math.round((drv.lag || 0) / H), queue = [];
  let lastProg = { x: c.x, z: c.z, t: 0 }, airStart = null, prevHit = 0, prevDy = 0, wasGround = false, hist = [], banBack = [];
  let chaosUntil = 3, chaosMode = true, chaosInp = { steer: 0, drift: false, brake: false }, chaosNext = 0, botStart = null, lastS = 0, landT = -9, spSum = 0;
  const tmp = {};
  for (let n = 0; n * H < maxT; n++) {
    const t = n * H; T.now = t * 1000;
    while (banBack.length && banBack[0].t <= t) T.banGone[banBack.shift().i] = 0;
    inp.go = true; c.inf = drv.inf ? 1 : 0; if (drv.inf) c.boosters = P.BOOSTERS_MAX;
    const sp0 = Math.hypot(c.vx, c.vz);
    // --- 조작
    if (drv.kind === 'bot') Kart.autoDrive(c, inp, T, cfg);
    else if (drv.kind === 'human') {
      Kart.autoDrive(c, inp, T, Object.assign({ ice: false }, drv.o)); // (얼음에서 미리 되돌리는 봇 솜씨는 안 씀)
      queue.push({ steer: Math.abs(inp.steer) < 0.3 ? 0 : Math.sign(inp.steer), drift: inp.drift, brake: inp.brake || inp.hold, boost: inp.boost }); // (사람에게는 '서 있기' 버튼이 없음: 브레이크를 누르고 있음)
      const q = queue.length > lagN ? queue.shift() : { steer: 0, drift: false, brake: false, boost: false };
      inp.steer = q.steer; inp.drift = q.drift; inp.brake = q.brake; inp.boost = q.boost; inp.hold = false;
    } else if (drv.kind === 'hug') {
      const hi = c.hi >= 0 ? c.hi : 0, tgt = Track.posAt(T, c.s + 9 + sp0 * 0.35, drv.side * (T.hw[hi] + 1.2));
      const err = wrap(Math.atan2(tgt.x - c.x, tgt.z - c.z) - c.yaw);
      inp.steer = clamp(-err * 2.4, -1, 1); inp.drift = false; inp.brake = false; inp.boost = false;
    } else if (drv.kind === 'chaos') {
      if (t >= chaosUntil) { chaosMode = !chaosMode; chaosUntil = t + (chaosMode ? 3 : 5); if (!chaosMode) botStart = { x: c.x, z: c.z, t }; }
      if (chaosMode) {
        if (t >= chaosNext) { chaosNext = t + 0.15 + rnd() * 0.9; chaosInp = { steer: Math.floor(rnd() * 3) - 1, drift: rnd() < 0.35, brake: rnd() < 0.2 }; if (rnd() < 0.3) inp.boost = true; }
        inp.steer = chaosInp.steer; inp.drift = chaosInp.drift; inp.brake = chaosInp.brake;
      } else {
        Kart.autoDrive(c, inp, T, { lane: 0 });
        // 봇이 2초 몰고 난 뒤에도 그다음 2.9초 동안 2m를 못 움직이면 '끼임' (벽 앞에서 돌아서는 데 걸리는 시간은 끼임으로 안 침)
        if (botStart && !botStart.mid && t - botStart.t > 2) botStart.mid = { x: c.x, z: c.z };
        if (botStart && t - botStart.t > 4.9) { if (Math.hypot(c.x - botStart.mid.x, c.z - botStart.mid.z) < 2) ev.stuck.push({ s: Math.round(c.s), d: +c.d.toFixed(1), x: +c.x.toFixed(1), z: +c.z.toFixed(1), y: +c.y.toFixed(1), yaw: +c.yaw.toFixed(2), t: +t.toFixed(1) }); botStart = null; }
      }
    }
    const b = { x: c.x, z: c.z, y: c.y, yaw: c.yaw, vx: c.vx, vz: c.vz, w: c.w, vy: c.vy, air: c.air, rail: c.rail, s: c.s, d: c.d, hi: c.hi, ly: c.ly, sp: sp0, spin: c.spinT > 0 };
    Kart.step(c, inp, T);
    // 빠른 차로 달려 보기 (게임의 봇은 안 씀. 길이 빠른 차에서도 안 막히는지 보는 검사용)
    if (drv.speed) {
      const sp = Math.hypot(c.vx, c.vz), top = Kart.topSpeed(c) * drv.speed + (c.exOn ? P.EX_V : 0);
      if (c.rail || (c.air && c.toss < 0)) { /* 그대로 (kart.js의 botPace처럼: 발사대에서 날아가는 동안 늦추면 건너편에 못 닿음) */ } else if (sp > top) { const k = Math.max(top / sp, 1 - 3 * H); c.vx *= k; c.vz *= k; }
      else if (drv.speed > 1 && !c.air && sp > 8 && !inp.hold && c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw) > 0) { const k = 1 + 14 * H / sp; c.vx *= k; c.vz *= k; }
      if (drv.gauge > 1 && c.drift && c.boosters < P.BOOSTERS_MAX) { c.gauge += (P.GAUGE_0 + P.GAUGE_RATE) * (drv.gauge - 1) * H; if (c.gauge >= 1) { c.gauge = 0; c.boosters++; } }
    }
    if (c.ev & 64) { T.banGone[c.ban] = 1; banBack.push({ i: c.ban, t: t + 6 }); }
    const evs = c.ev; c.ev = 0;
    const sp = Math.hypot(c.vx, c.vz); spSum += sp; if (sp > st.maxSp) st.maxSp = sp;
    if (st.trace) st.trace.push({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, vx: c.vx, vz: c.vz, air: c.air, hi: c.hi, ly: c.ly, s: c.s, d: c.d, bt: c.boostT, pt: c.padT, mt: c.miniT, hit: c.hit, ev: evs, drift: c.drift, steer: c.steer, slip: c.slip });
    if (!Number.isFinite(c.x + c.z + c.y + c.yaw + c.vx + c.vz)) { ev.nan.push({ t, s: b.s }); break; }
    const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d);
    if (!Track.linkPass(T, ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, ps, s);
    if (drv.kind !== 'chaos' && Track.finished(T, ps, laps)) { st.finished = true; st.t = t; break; }
    if (n < 5) continue;
    const at = { s: Math.round(c.s), d: +c.d.toFixed(1), t: +t.toFixed(2) };
    const mv = Math.hypot(c.x - b.x, c.z - b.z);
    st.dist += mv < 3 ? mv : 0;
    const warped = !!(evs & (256 | 1024 | 2048)) || c.flatT > 0 || c.fallT > 0, onRail = b.rail || c.rail; // (납작해졌다가 · 떨어졌다가 다시 출발하는 자리로 옮겨지는 것도 순간이동으로 안 침)
    if (evs & 512) ev.flat.push(Object.assign({ x: +c.x.toFixed(0), z: +c.z.toFixed(0) }, at)); // 기차 · 셔터에 깔림
    if (evs & 2048) ev.fall.push(Object.assign({ x: +c.x.toFixed(0), z: +c.z.toFixed(0), sp: +b.sp.toFixed(0) }, at)); // 낭떠러지에서 떨어짐
    // 옆으로 툭 밀림: 속도로 설명되지 않는 이동 (벽 · 지형지물이 한 스텝에 밀어낸 거리)
    const ex = c.x - b.x - b.vx * H, ez = c.z - b.z - b.vz * H, pop = Math.hypot(ex, ez);
    if (!warped && !onRail && pop > 0.12) ev.pop.push(Object.assign({ m: +pop.toFixed(2), sp: +b.sp.toFixed(0) }, at));
    // 순간이동
    if (!warped && mv > Math.max(0.9, ...T.belts.map((B) => (B.pad || B.v) / 60 * 1.05))) ev.sjump.push(Object.assign({ mv: +mv.toFixed(2) }, at));
    // 진행 거리(s)가 뜬금없이 바뀜 (자리 찾기가 다른 구간으로 튐)
    { let ds = c.s - b.s; if (ds > T.len / 2) ds -= T.len; else if (ds < -T.len / 2) ds += T.len;
      if (!warped && Math.abs(ds) > 6 && Math.abs(c.d) <= T.hw[c.hi] + 1 && Math.abs(b.d) <= T.hw[b.hi] + 1) ev.sjump.push(Object.assign({ ds: +ds.toFixed(0) }, at)); }
    // 땅 위에서 높이가 꺾임 (턱): 지난 스텝과 이번 스텝의 높이 변화가 크게 다름
    const ground = !c.air && !b.air && !warped && !onRail, dy = c.y - b.y;
    if (ground && wasGround && Math.abs(dy - prevDy) > 0.05 && t - landT > 0.05) ev.kink.push(Object.assign({ k: +(dy - prevDy).toFixed(2), sp: +sp.toFixed(0) }, at));
    if (ground && Math.abs(dy) > 1) ev.level.push(Object.assign({ dy: +dy.toFixed(2) }, at));
    prevDy = dy; wasGround = ground;
    // 공중
    if (c.fallT > 0) { airStart = null; wasGround = false; } // (떨어지는 중은 점프 · 코스 밖으로 안 침)
    else if (c.air && !b.air) airStart = { t, s: c.s, d: c.d, y: c.y, top: 0, sp };
    if (c.air && airStart) airStart.top = Math.max(airStart.top, c.y - c.ly);
    if (!c.air && b.air) { landT = t; if (airStart) {
      const dur = t - airStart.t, rec = { s: Math.round(airStart.s), d: +airStart.d.toFixed(1), dur: +dur.toFixed(2), top: +airStart.top.toFixed(2), sp: +airStart.sp.toFixed(0), land: +b.vy.toFixed(1), ls: Math.round(c.s), ld: +c.d.toFixed(1), t: +t.toFixed(2) };
      (dur < 0.15 ? ev.micro : ev.air).push(rec); airStart = null; } }
    // 벽 · 지형지물을 새로 박음
    if (c.hit > 3 && c.hit > prevHit * 1.02 + 0.3) ev.wall.push(Object.assign({ v: +c.hit.toFixed(1), air: c.air ? 1 : 0, sp: +b.sp.toFixed(0) }, at));
    prevHit = c.hit;
    // 차 머리가 확 돎: 회전 속도로 설명되지 않는 방향 변화 (벽이 돌려 준 것)
    const dyaw = Math.abs(wrap(c.yaw - b.yaw)) / H;
    if (!warped && !onRail && dyaw > 5) ev.yaw.push(Object.assign({ w: +dyaw.toFixed(1), sp: +b.sp.toFixed(0) }, at));
    // 속도가 확 떨어짐 (0.25초에 8m/s 넘게) — 바나나 · 브레이크 제외
    hist.push(sp); if (hist.length > 30) hist.shift();
    if (hist.length === 30 && hist[0] - sp > 8 && !(c.spinT > 0) && !inp.brake) { ev.dip.push(Object.assign({ from: +hist[0].toFixed(0), to: +sp.toFixed(0) }, at)); hist.length = 0; }
    // 코스 밖 (벽을 뚫음). 벽 없는 가장자리에 걸쳐 있거나 거기서 날아가는 중(hang)은 뺌
    const side = (c.d > 0 ? T.hl : T.hr)[c.hi], flying = c.air && c.y > c.ly + Kart.P.WALL_CLEAR - 0.2;
    if (Math.abs(c.d) > side + 0.6 && !onRail && !warped && !flying && !c.hang && Track.linkAt(T, c.x, c.z, tmp) < 0 && Track.plazaAt(T, c.x, c.z) < 0 && !T.areas.some((A) => Track.nearPoly(A, c.x, c.z, 1) && Track.polyDist(A, c.x, c.z, tmp) < 0.1)) ev.off.push(Object.assign({ over: +(Math.abs(c.d) - side).toFixed(2) }, at));
    else if (T.islands.length && !warped && !c.air && Track.islandDist(T, c.x, c.z, c.y) < 0.2) ev.off.push(Object.assign({ island: 1 }, at)); // 섬 안으로 들어감
    // 끼임 (마구잡이 말고): 3초 동안 5m도 못 감 → 서버 봇처럼 길 가운데로 복귀
    if (drv.kind !== 'chaos') {
      if (Math.hypot(c.x - lastProg.x, c.z - lastProg.z) > 5 || inp.hold || c.flatT > 0 || c.fallT > 0 || (inp.brake && T.timed)) lastProg = { x: c.x, z: c.z, t }; // (건널목 · 셔터 앞에서 기다리는 것은 끼임이 아님)
      else if (t - lastProg.t > 3) {
        ev.stuck.push(Object.assign({ x: +c.x.toFixed(1), z: +c.z.toFixed(1), y: +c.y.toFixed(1), yaw: +c.yaw.toFixed(2) }, at));
        const gg = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d), k = Kart.create(gg.x, gg.z, gg.yaw, c.kt); k.hi = c.hi; k.boosters = c.boosters; c = k; lastProg = { x: c.x, z: c.z, t };
      }
    }
  }
  if (!st.finished) st.t = maxT;
  st.avgSp = spSum / Math.max(1, Math.round(st.t / H));
  return st;
}

// 가까운 자리끼리 묶기 (s 기준)
function group(list, gap) {
  const out = [];
  for (const it of list.slice().sort((a, b) => a.s - b.s)) { const q = out[out.length - 1]; if (q && it.s - q.s1 <= (gap || 8)) { q.s1 = it.s; q.n++; q.items.push(it); } else out.push({ s0: it.s, s1: it.s, n: 1, items: [it] }); }
  return out;
}
module.exports = { Track, Kart, DRIVERS, simulate, group, rng };
