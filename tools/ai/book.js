// 카트 기술집(public/book/)을 지금 봇과 지금 주행으로 다시 만듦. 봇을 다시 가르치거나 차 숫자 · 코스를 고친 뒤에 돌리면 됨 (CPU 4개로 25분쯤, 영상에 ffmpeg 필요)
//   node tools/ai/book.js 작업폴더               재기 → 영상 → 쓰기를 차례로
//   node tools/ai/book.js 작업폴더 measure       기술마다 몇 초 빨라지는지(balance.js skills) · 코스마다 시간을 버는 자리 · 기술이 잘 보이는 자리를 재서 작업폴더에 적음
//   node tools/ai/book.js 작업폴더 courses       위에서 코스와 자리만 다시 (13분쯤. 기술마다 잰 초는 그대로)
//   node tools/ai/book.js 작업폴더 film          잘 보이는 자리마다 영상을 찍음. 마음에 안 드는 자리는 작업폴더/jobs.json을 고치고 ONLY=drag,flip으로 그 기술만 다시
//   node tools/ai/book.js 작업폴더 write         public/book/book.json과 영상을 씀. WEB=폴더를 주면 웹페이지 기술집에 쓰는 tech.json · courses.json · clips도 적음
//   NET=신경망 파일     RUNS=8  기술마다 달려 보는 판 수     LINKS=links.json  갈 지름길을 신경망 파일 대신 여기서
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Kart, Brain, rng } = require('./env.js'), { race } = require('./eval.js'), P = Kart.P, H = P.H, NET = require(process.env.NET ? path.resolve(process.env.NET) : '../../public/botnet.js');
if (process.env.LINKS) { NET.cut = JSON.parse(fs.readFileSync(process.env.LINKS, 'utf8')); NET.cutLevel = null; } Brain.setNet(NET);
const KMH = 6.4, kmh = (v) => Math.round(v * KMH), wrap = Kart.wrap, mod = (a, n) => ((a % n) + n) % n, mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), r1 = (x) => Math.round(x * 10) / 10, IDS = Track.list().filter((x) => !x.drill).map((x) => x.id), cutOf = (id, lv = 7) => { const q = NET.cutLevel && NET.cutLevel[id]; return q && q[lv] !== undefined ? q[lv] : ((NET.cut && NET.cut[id]) || [0])[0]; }; // 그 실력의 봇이 게임에서 가는 길
const BEST = { temp: 0.3 }, BASE = 1; // 견주는 두 봇: 배운 대로 다 쓰는 봇(종말), 보통 봇(BOT.LEVELS의 번호)
const names = { a: '종말 봇', b: Kart.BOT.LEVELS[BASE].name + ' 봇' };

// ---------- 기술: 이름 · 연습장 구역 · balance.js의 이름 · 따라 하는 차례 ----------
// 끌기는 k가 비어 있음: 억지로 못 하게 하면 봇이 벽에 부딪혀 몇 초 이득인지 공평하게 잴 수 없음. 대신 봇이 두 손을 떼고 미끄러진 횟수를 세어, 1분에 두 번이 넘으면 그 횟수를 카드에 적음 (영상은 늘 연습장 시범)
// idle: 봇에게 이득이 거의 없을 때 카드에 덧붙이는 까닭
// demo: 봇은 버튼을 아주 짧게 끊어 눌러서 카드의 차례대로 하는 모습이 영상에 안 보이는 기술. 대신 연습장 시범을 찍음 [찍기 시작할 자리(연습장의 거리 m), 길이(초)]. 봇이 이득을 보면 초도 같이, 안 보이면 초 없이 넣음
const f1 = (x) => x.toFixed(1), WALL = '드리프트하다 벽에 부딪히면 그 드리프트로 모으던 게이지를 잃어요.', TECH = [
  { id: 'start', name: '출발 부스터', zone: 'start', k: '출발 부스터', steps: ['출발 신호가 뜨기 전에 손가락을 부스터 버튼 바로 위에 띄워 두어요. 닿기만 해도 누른 것으로 쳐요.', 'GO가 뜨는 순간 한 번만 눌러요. 0.1초 전부터 0.3초 뒤까지 돼요.'], why: '너무 일찍 누르면 아예 안 걸려요. 여러 번 눌러도 처음 누른 것만 쳐요.', meas: '출발할 때 한 번이에요. 여러 바퀴를 돌아도 이득은 그대로예요.', hard: ['쉬움', '0.4초 안에만 누르면 돼요.'] },
  { id: 'stack', name: '발판과 부스터 겹치기', zone: 'stack', k: '겹치기(효과만)', steps: ['바닥의 부스터 발판을 밟으러 가요.', '밟기 직전이나 밟은 바로 뒤에 부스터를 켜요.', `${f1(P.PAD_T)}초 동안 가장 빠른 속도가 나와요.`], why: `부스터만 켜면 ${kmh(P.VBOOST)}km/h, 발판과 겹치면 ${kmh(P.VSTACK)}km/h까지 올라가요. 익시드까지 겹치면 더 빨라요.` },
  { id: 'ex', name: '익시드', zone: 'exceed', k: '익시드', steps: ['익시드 버튼이 3분의 1쯤 차면 쓸 수 있어요. 봇은 다 찰 때까지 안 기다리고 그때마다 써요.', '부스터가 켜져 있거나 발판을 밟아서 빠를 때 눌러 겹쳐요.', '두 개를 모았으면 첫 번째가 켜진 동안 한 번 더 눌러요. 너무 빨리 두 번 누르면 한 번으로 쳐요.'], why: `한 개를 다 채워 쓰면 ${f1(P.EX_T)}초 동안 최고 속도가 ${kmh(P.EX_V)}km/h 올라가요. 덜 찼으면 그만큼 짧아요. 두 개가 다 찬 채로 두면 더 안 모여요.` },
  { id: 'use', name: '부스터 묵히지 않기', zone: 'use', k: '부스터 바로 쓰기(3초 더 묵힘)', steps: ['게이지가 가득 차면 드리프트를 놓아요. 드리프트가 풀리는 순간 부스터가 생겨요.', '켜진 부스터가 없으면 굽이 안에서도 바로 눌러요. 이미 켜져 있으면 끝나자마자 눌러요. 겹쳐 누르면 남은 시간이 사라져요.', '작은 불꽃 버튼이 켜져 있으면 그것을 먼저 눌러도 돼요. 큰 부스터 버튼을 먼저 누르면 불꽃은 꺼져요.'], why: '부스터를 켠 동안에 드리프트하면 다음 게이지가 더 빨리 차요. 3초씩 아껴 두었다가 쓰는 봇과 견준 값이에요.', late: '부스터 1초 늦게' },
  { id: 'ib', name: '순간 부스터', zone: 'corner', k: '순간 부스터', steps: ['굽이에서 방향키와 드리프트를 0.6초쯤 누르고, 두 손을 떼어 0.3초쯤 끌어요. 차가 깊게 누워요.', '반대쪽 방향키와 드리프트를 같이 0.5초쯤 눌렀다가 놓아요. 차가 거의 똑바로 서요.', `작은 불꽃 버튼(키보드 ↑)이 파랗게 켜져요. ${P.IB_WIN}초 안에 눌러요.`], why: '드리프트로 잃은 속도를 바로 되찾아요. 모아 둔 부스터는 줄지 않아요. 떼지 않고 0.8초쯤 계속 누르고 있어도 켜지지만, 그만큼 더 느려져요. 부스터를 켠 채 끊었으면 그 부스터가 끝날 때 켜져요.', idle: '봇은 부스터가 거의 늘 켜져 있어서 쓸 일이 드물었어요. 모아 둔 부스터가 없을 때 써 보세요.', demo: [246, 5.5], hard: ['보통', '반대쪽 방향키와 드리프트를 같이 눌러 끊는 것이 손에 익어야 해요.'] },
  { id: 'flip', name: '드리프트 뒤집기', zone: 'flip', k: '드리프트 뒤집기', steps: ['첫 굽이를 드리프트로 돌아요.', '드리프트를 놓지 말고 방향키만 반대로 눌러요.', '차가 다음 굽이 쪽으로 넘어가면서 드리프트가 이어져요.'], why: '드리프트가 풀린 뒤에 다시 누르면 처음부터 다시 눕혀야 해요. 뒤집으면 미끄러짐과 게이지가 끊기지 않아요. 드리프트는 이어서 오래 누를수록 느려지는데, 방향을 넘기면 그 시간도 처음부터 다시 세요.', demo: [738, 3.6] },
  { id: 'drag', name: '끌기', zone: 'drag', k: '', steps: ['방향키와 드리프트를 0.4초쯤 눌러 차를 깊게 눕혀요.', '두 손을 다 떼요. 누운 채로 1초쯤 쭉 미끄러져요.', '그냥 두면 저절로 펴져요. 덜 돌고 싶으면 그 전에 반대쪽 방향키만 눌러 펴요.'], why: '누르고 있을 때보다 덜 느려지고, 미끄러지는 동안 게이지가 계속 차요. 0.4초쯤 누르고 떼서 그대로 두면 130도쯤 돌아요. 긴 굽이와 U턴에 좋아요. 0.2초만 누르면 끌기가 안 되고 40도쯤만 돌아요. 0.6초쯤 눌렀다가 끌고, 반대쪽 방향키와 드리프트를 같이 0.5초쯤 눌러 끊으면 순간 부스터도 켜져요. 반대쪽 방향키만 누르면 안 켜질 때가 많아요.', demo: [1436, 4.1], hard: ['쉬움', '드리프트를 조금 눌렀다가 두 손만 떼면 돼요.'] },
  { id: 'zig', name: '부스터 켜고 좌우 드리프트', zone: 'zig', k: '직선 드리프트', steps: ['곧은 길에서 부스터를 켜요.', '부스터가 켜져 있는 동안만 드리프트를 0.1~0.3초씩 짧게, 왼쪽과 오른쪽으로 번갈아 눌러요.', '게이지가 다 차면 드리프트를 풀고, 지금 부스터가 끝나자마자 다음 부스터를 켜요.'], why: `부스터가 켜진 동안에는 그냥 달리면 게이지가 안 차서, 이렇게 모아요. 봇은 부스터 하나에 게이지를 대개 절반 넘게, 많으면 거의 다 채워요. 부스터가 꺼졌으면 흔들지 말고 똑바로 달려요. 그냥 달려도 게이지가 1초에 ${Math.round(P.RUN_GAUGE * 100)}%쯤 차요.` },
  { id: 'brake', name: '브레이크 드리프트', zone: 'brake', k: '브레이크', steps: ['급한 굽이에 드리프트로 들어가요.', '바깥으로 밀릴 것 같으면 드리프트를 누른 채 브레이크를 0.2~0.5초 같이 눌러요.', '차 머리가 나갈 길을 보면 바로 떼요.'], why: '조금 더 돌고, 도는 자리도 작아져요. 0.5초 누르면 드리프트만 할 때보다 15~20km/h 더 느려져서, 벽에 닿을 것 같을 때만 쓰는 게 좋아요. ' + WALL, demo: [600, 3.6], hard: ['쉬움', '드리프트하는 동안 브레이크만 잠깐 더 누르면 돼요.'] },
  { id: 'cut', name: '지름길', zone: 'cut', k: '지름길', steps: ['갈림길 앞에서 미리 지름길 쪽으로 붙어요.', '입구에서는 드리프트를 짧게 써서 똑바로 들어가요.', '좁은 길에서는 속도보다 벽에 안 닿는 게 먼저예요.'], why: '코스마다 달라요. 본길이 더 빠른 곳도 있어서 코스 공략에서 확인하세요.' },
];
// 영상 없이 글로만 적는 요령: [이름, 글, 이 기술의 카드가 있으면 뺌]. 숫자는 넓은 평지에서 기본 카트로 200km/h로 달리며 버튼을 넣어 잰 것
const TIPS = [
  ['오래 누르지 않기', '드리프트는 이어서 누르고 있는 시간만큼 느려져요. 200km/h에서 놓는 순간 0.4초면 190, 0.6초면 175, 0.8초면 160km/h쯤이에요. 그대로 끌면 1초 동안 15~30km/h 더 느려져요. 떼면 처음부터 다시 세니 필요한 만큼만 누르고, 덜 돌았으면 끌기보다 0.2초쯤 한 번 더 톡 누르는 게 10km/h쯤 덜 느려져요.'],
  ['순간 부스터', `굽이에서 방향키와 드리프트를 0.6초쯤 누르고 두 손을 떼어 0.3초쯤 끈 뒤, 반대쪽 방향키와 드리프트를 같이 0.5초쯤 눌렀다가 놓아요. 작은 불꽃 버튼(키보드 ↑)이 켜지면 ${P.IB_WIN}초 안에 눌러요. 모아 둔 부스터는 줄지 않아요.`, 'ib'],
  ['끌기', '방향키와 드리프트를 0.4초쯤 눌러 차를 깊게 눕히고 두 손을 다 떼요. 누운 채로 1초쯤 미끄러지며 130도쯤 돌고, 저절로 펴져요. 누르고 있을 때보다 덜 느려지고, 게이지도 계속 차요. 덜 돌고 싶으면 그 전에 반대쪽 방향키만 눌러 펴요.', 'drag'],
  ['순간 부스터 두 번', '깊게 누운 드리프트를 끊을 때 차가 거의 똑바로 설 때까지 0.5초 남짓 누르고 놓으면, 짧은 순간 부스터가 하나 저절로 나가요. 이어서 불꽃 버튼을 누르면 하나 더 받아요. 부스터가 켜져 있을 때는 저절로 안 나가요.'],
  ['역방향 게이지', `부스터나 발판으로 빠를 때 0.4~0.5초 드리프트하고, 반대쪽 방향키와 드리프트를 같이 0.8초쯤 눌러 차가 반대로 넘어갈 때까지 버텨요. 게이지가 한 번에 ${Math.round(P.REV_G * 100)}% 차요. 부스터가 1.5초쯤은 남아 있어야 하고, 발판만 밟았으면 밟자마자 시작해요. 대신 60km/h쯤 느려지니 부스터가 모자랄 때 써요. 아이템전에서는 안 돼요.`],
  ['얇게 끌기', '완만한 굽이에서 방향키를 먼저 0.2초쯤 누르고, 방향키를 누른 채로 드리프트를 0.12초쯤만 톡 누른 뒤 둘 다 같이 떼요. 70도쯤 돌면서도 175km/h 아래로는 안 느려져요. 둘을 같이 톡만 누르면 25도쯤만 돌아요.'],
  ['꾹톡', '반대쪽 굽이가 바로 이어질 때 써요. 첫 드리프트를 반대쪽 방향키와 드리프트로 0.5초 넘게 꾹 눌러 끊고, 놓자마자 방금 누르던 쪽(다음 굽이 쪽)으로 0.1~0.2초 톡 눌러요. 톡만 쳐도 120도 넘게 깊게 도니, 차 앞이 나갈 길을 보면 반대쪽 방향키로 펴요.'],
  ['유턴은 톡톡', '방향키와 드리프트를 같이 0.4초쯤 누르고 둘 다 떼요. 그다음 0.4초마다 둘을 같이 0.15초씩 서너 번 톡톡 눌러요. 165~185도쯤 돌아요. 한 번에 길게 눌러 도는 것보다 15km/h쯤 덜 느려져요. 방향키를 계속 누르고 있으면 240도 넘게 돌아 버려요.'],
  ['브레이크 드리프트', '벽에 닿을 것 같을 때만 써요. 드리프트를 누른 채 브레이크를 0.2~0.5초 같이 누르면 조금 더 돌고, 도는 자리도 작아져요. 0.5초면 15~20km/h 더 느려져요. 차 머리가 나갈 길을 보면 바로 떼요.', 'brake'],
];

// ---------- 재기 ----------
function* run(id, mask, o, seed) { // 봇 혼자 달림. 편도는 한 번, 도는 코스는 두 바퀴 (앞 바퀴는 달리던 속도로 들어가려고)
  const T = Track.build(id); T.t0 = 0; T.banGone.fill(0); T.item = 0; T.drops = null; const g = Track.grid(T, 0), c = Kart.create(g.x, g.z, g.yaw, 0), A = Brain.agent(Object.assign({ mask, rnd: rng(seed) }, o)), I = Kart.newInput(), ps = Track.newProgress(), back = []; I.go = true; Kart.startBoost(c, 2);
  for (let i = 0; i * H < 400; i++) {
    const t = i * H; T.now = t * 1000; while (back.length && back[0][0] <= t) T.banGone[back.shift()[1]] = 0; if (i % 2 === 0) Kart.wake(c, [], 2 * H); Brain.drive(A, c, I, T, []); Kart.step(c, I, T); const ev = c.ev; c.ev = 0; if (ev & 64) { T.banGone[c.ban] = 1; back.push([t + 6, c.ban]); }
    const s = Track.progress(T, c.x, c.z, c.y, c.s, c.d), lap = ps.lap; if (!Track.linkPass(T, ps, c.x, c.z, c.ly, c.s, c.d)) Track.advance(T, ps, s); const over = Track.finished(T, ps, T.p2p ? 1 : 2); yield { T, c, A, I, t, s, ev, lap, next: ps.lap, over }; if (over) return;
  }
}
function lap(id, mask, o, seed) {
  let rec = [], t1 = 0, T = null, done = 0, end = 0;
  for (const q of run(id, mask, o, seed)) { const c = q.c, p = q.A.P; T = q.T; if (!T.p2p && q.lap === 0 && q.next === 1) { t1 = q.t; rec = []; } rec.push({ t: q.t, u: p.cs[q.A.i] + q.A.a, v: Math.hypot(c.vx, c.vz) * KMH, dr: c.drift || c.dd, sl: c.slip, pa: Math.atan2(c.vx, c.vz), up: c.dd ? 1 : 0, st: q.I.steer, br: q.I.brake && (c.drift || c.dd) ? 1 : 0, b: c.boostT > 0 ? 1 : 0, pad: c.padT > 0 ? 1 : 0, ex: c.exOn ? 1 : 0, ib: q.ev & 4096 ? 1 : 0 }); if (q.over) { done = 1; end = q.t; } }
  return done ? { T, time: end - t1, first: T.p2p ? end : t1, rec } : null;
}
const runs = (id, mask, o, n) => { const a = []; for (let k = 1; k <= n; k++) { const r = lap(id, mask, o, k); if (r) a.push(r); } return a.length > n / 2 ? a.sort((x, y) => x.time - y.time) : null; }; // 빠른 바퀴부터
const tight = (a) => { const b = a.slice().sort((x, y) => x - y), n = b.length; return b[Math.floor(n * 0.75)] - b[Math.floor(n * 0.25)] < 15; }; // 가운데 절반이 15m 안에 모였는지 (바퀴마다 제각각인 자리를 '몇 m 앞'이라고 적으면 틀린 말이 됨)
const med = (a) => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : 0; };
function corners(p) { // 길의 굽이들: 30도 넘게 꺾이는 곳
  const N = p.N, y = Array.from({ length: N }, (_, i) => { const a = mod(i - 2, N), b = mod(i + 2, N); return Math.atan2(p.x[b] - p.x[a], p.z[b] - p.z[a]); }), out = []; let c = null;
  for (let i = 0; i < N + 30; i++) { const k = wrap(y[mod(i + 2, N)] - y[mod(i - 2, N)]) / 12, on = Math.abs(k) > 0.0125 ? Math.sign(k) : 0; if (!on) continue; if (c && c.g === on && i - c.b <= 4) c.b = i; else { if (c) out.push(c); c = { a: i, b: i, g: on }; } } if (c) out.push(c);
  return out.filter((c) => c.a < N).map((c) => { let s = 0; for (let i = c.a - 2; i < c.b + 2; i++) s += wrap(y[mod(i + 1, N)] - y[mod(i, N)]); return { a: p.cs[mod(c.a, N)], b: p.cs[mod(c.b, N)], deg: Math.abs(s) * 57.3, left: s > 0 }; }).filter((c) => c.deg > 32).sort((a, b) => a.a - b.a);
}
const near = (x, L) => (x < -L / 2 ? x + L : x > L / 2 ? x - L : x);
const when = (rec, L, u, t0) => { for (let i = 1; i < rec.length; i++) { if (rec[i].t <= t0) continue; const a = near(rec[i - 1].u - u, L), b = near(rec[i].u - u, L); if (a <= 0 && b > 0 && b - a < 30) return rec[i - 1].t + (rec[i].t - rec[i - 1].t) * (-a / (b - a)); } return null; }; // 길의 거리 u를 (t0 뒤에) 지난 때
const ring = (T, X) => (T.p2p ? X.rec : X.rec.concat(X.rec.map((r) => Object.assign({}, r, { t: r.t + X.time })))); // 같은 바퀴를 한 번 더 이어 붙인 것 (출발선을 지나는 구간도 재려고)
function zoneOf(z, C, X, L) { // 한 바퀴(X: ring)가 구간 z를 어떻게 지났는지. at: 무엇을 언제(구간에 들어선 뒤 몇 초) 했는지 (요령을 하는 차례대로 적으려고)
  const a = when(X, L, z.s, -1), b = a === null ? null : when(X, L, z.e, a); if (b === null) return null;
  const q = X.filter((r) => r.t >= a && r.t <= b), sec = (f) => q.filter(f).length * H, since = (f) => { const r = q.find(f); return r ? r.t - a : null; }, at = { br: since((r) => r.br), stack: since((r) => r.pad && r.b), boost: since((r) => r.b), ex: since((r, i) => i && r.ex && !q[i - 1].ex), on: null, cut: null, flip: null }; let on = null, flip = 0, half = 0, opp = 0, held = 0;
  if (z.c) { // on: 이 굽이를 정말 도는 드리프트(잠깐 놓았다가 0.5초 안에 다시 이은 것까지 한 묶음. 굽이에 들어선 뒤에도 이어지고 굽은 각의 20%는 도는 첫 묶음)에서, 가는 방향이 길에서 12도 돌아가기 전에 이어진 미끄러짐이 시작된 자리(미끄러지는 중에 다시 누른 것은 이어지는 같은 드리프트. 곧은 길에서 좌우로 흔든 것은 안 침). opp: 그 묶음이 끝날 때까지 이어서 반대쪽 방향키로 끊은 시간(held: 드리프트도 같이 누름), flip: 굽이를 반 넘게 돈 뒤 0.5초 안에 반대쪽으로 넘어가 누웠는지
    const dir = z.c.left ? -1 : 1, w = mod(z.c.b - z.c.a, L), nx = C[(C.indexOf(z.c) + 1) % C.length], mine = (r) => r.dr === dir || (r.dr && r.sl * dir > 0.1), G = []; half = z.c.a + w / 2; // (반대쪽 키로 잠깐 푸는 동안에도 아직 이쪽으로 누워 있으면 같은 드리프트)
    let k = X.findIndex((r) => r.t >= a); while (k > 0 && mine(X[k]) && mine(X[k - 1])) k--;
    for (; k < X.length && X[k].t <= b; k++) { if (!mine(X[k])) continue; let e = k, turn = 0; while (e + 1 < X.length && mine(X[e + 1])) { e++; turn -= wrap(X[e].pa - X[e - 1].pa) * dir * 57.3; } let g = G[G.length - 1]; if (!g || X[k].t - X[g.e].t > 0.5) G.push(g = { a: k, turn: 0, at: -1 }); if (g.at < 0 && turn >= 8) g.at = k; g.turn += turn; g.e = e; k = e; }
    const g = G.find((g) => g.at >= 0 && g.turn > z.c.deg * 0.2 && near(X[g.e].u - z.c.a, L) > 0 && near(X[g.at].u - z.c.a, L) < w && near(X[g.at].u - z.c.a, L) > -120);
    if (g) {
      const bent = (r) => -wrap(r.pa - z.c.h) * dir * 57.3, far = Math.min(45, z.c.deg / 2); let i = g.a; while (i < g.e && !(bent(X[i]) >= far && near(X[i].u - z.c.a, L) > -60)) i++; while (i > g.a && bent(X[i]) > 12) i--;
      if (mine(X[i])) while (i > 0 && mine(X[i - 1])) i--; else while (i < g.e && !mine(X[i])) i++;
      on = -near(X[i].u - z.c.a, L); at.on = X[i].t - a; for (let i = g.e; i > g.at && X[i].st * dir < -0.5; i--) { opp += H; if (!X[i].up) held += H; } at.cut = X[g.e].t - a - opp;
    }
    if (nx.left !== z.c.left && mod(nx.a - z.c.b, L) < 120) { let t = -9; for (const r of X) { if (r.t < a || r.t > b + 1) continue; if (r.sl * dir > 0.3 && near(r.u - half, L) > 0) t = r.t; else if (!flip && r.sl * dir < -0.3 && r.dr === -dir && r.t - t < 0.5) { flip = 1; at.flip = r.t - a; } } }
  }
  const out = (r) => r.ib && (!z.c || near(r.u - half, L) > 0); at.ib = since(out);
  return { t: b - a, at, flip, on, opp, held: held > opp / 2, stop: sec((r) => r.v < 40), br: sec((r) => r.br), stack: sec((r) => r.pad && r.b), boost: sec((r) => r.b) / Math.max(H, b - a), ib: q.some(out), ex: at.ex !== null, low: Math.min(...q.map((r) => r.v)) };
}
function early(T, p, c, N, v) { // 요령대로 굽이 N(m) 앞에서 드리프트를 누르면 너무 이른지: 드리프트 한 번으로 도는 사람 흉내로 놓는 때를 바꿔 가며 달려 봄. 그렇게는 벽에 닿는데 더 늦게 누르면 안 닿으면 이른 것
  const L = p.len, dir = c.left ? -1 : 1, idx = (u) => { const q = mod(u, L); let lo = 0, hi = p.N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.cs[m] <= q) lo = m; else hi = m; } return lo; }, yaw = (i) => { const a = mod(i - 2, p.N), b = mod(i + 2, p.N); return Math.atan2(p.x[b] - p.x[a], p.z[b] - p.z[a]); };
  const clean = (N) => { for (let lead = -0.2; lead < 1.25; lead += 0.1) {
    let i = idx(c.a - N - 20), u = -N - 20, ph = 0, t = 0, turned = 0, bad = false; const k = Kart.create(p.x[i], p.z[i], yaw(i), 0), I = Kart.newInput(); k.vx = Math.sin(k.yaw) * v; k.vz = Math.cos(k.yaw) * v; if (p.y) k.y = k.ly = p.y[i]; I.go = true;
    for (let n = 0; n < 6 / H && u < mod(c.b - c.a, L) + 30; n++) {
      let bd = 1e9, bi = i; for (let j = -4; j < 12; j++) { const m = mod(i + j, p.N), d = (p.x[m] - k.x) ** 2 + (p.z[m] - k.z) ** 2; if (d < bd) { bd = d; bi = m; } } i = bi; u = near(p.cs[i] - c.a, L); const y0 = k.yaw, sp = Math.hypot(k.vx, k.vz);
      if (ph === 0 && u >= -N) { ph = 1; t = 0; } if (ph === 1 && t > 0.2 && c.deg / 57.3 - turned <= lead) { ph = 2; t = 0; } if (ph === 2 && (t > 0.5 || (t > 0.1 && k.slip * dir < 0.1))) ph = 3;
      I.drift = ph === 1 || ph === 2; if (ph === 1) I.steer = dir; else if (ph === 2) I.steer = -dir; else { const m = idx(p.cs[i] + 8 + sp * 0.45), q = Kart.leadOf(k, sp); I.steer = Math.max(-1, Math.min(1, -wrap(Math.atan2(p.x[m] - q.x, p.z[m] - q.z) - q.yaw) * 3)); }
      Kart.step(k, I, T); k.ev = 0; t += H; if (ph === 1) turned -= wrap(k.yaw - y0) * dir; if (k.hit > 1.5 || k.fallT > 0) { bad = true; break; }
    }
    if (!bad && u >= mod(c.b - c.a, L)) return true;
  } return false; };
  return !clean(N) && [0, 5, 10, 15, 20, 25].some((n) => n < N - 4 && clean(n));
}
function course(id) {
  const [m, link, fast] = linkOf(id), A = runs(id, m, BEST, 40), Q = runs(id, m, Kart.BOT.LEVELS[BASE].ai, 12), own = Brain.pathOf(Track.build(id), cutOf(id, BASE), 0).mask, Q2 = own === m ? null : runs(id, own, Kart.BOT.LEVELS[BASE].ai, 12); if (!A || !Q) return { id, bad: 1 }; // Q2: 보통 봇이 게임에서 가는 길이 다르면 그 길로도 달려 보고 빠른 쪽을 기록으로
  const [B, R] = [A[0], Q[0]], T = B.T, p = Brain.pathOf(T, m, 0), L = p.len, RB = A.map((X) => ring(T, X)), RR = Q.map((X) => ring(T, X)), C = corners(p), Z = [], head = (u) => { const i = p.cs.findIndex((v, k) => k < p.N && v >= mod(u, L)), k = i < 0 ? 0 : i, a = mod(k - 2, p.N), b = mod(k + 2, p.N); return Math.atan2(p.x[b] - p.x[a], p.z[b] - p.z[a]); }; for (const c of C) c.h = head(c.a - 10); // h: 굽이에 들어서기 전의 길 방향
  C.forEach((c, i) => { const pv = C[mod(i - 1, C.length)], nx = C[(i + 1) % C.length], one = C.length === 1 ? L - mod(c.b - c.a, L) : 0, ga = one || mod(c.a - pv.b, L), gb = one || mod(nx.a - c.b, L); Z.push({ c, s: mod(c.a - Math.min(45, ga / 2), L), e: mod(c.b + Math.min(45, gb / 2), L) }); if (gb > 200) Z.push({ len: gb - 90, s: mod(c.b + 45, L), e: mod(nx.a - 45, L) }); });
  for (const z of Z) { // 요령은 종말 봇의 40바퀴 가운데 60% 넘게 한 것만(절반에 걸친 것은 잴 때마다 들락날락함), 숫자는 가운데 값으로 (가장 빠른 한 바퀴에서만 우연히 한 것을 안 적으려고)
    if (!z.c) { z.turn = 0; let h = head(z.s); for (let d = 6; d <= z.len; d += 6) { const g = head(mod(z.s + d, L)); z.turn += wrap(g - h) * 57.3; h = g; } }
    const gate = p.lk.some((k, i) => k >= 0 && T.links[k].gate && mod(p.cs[i] - z.s, L) < mod(z.e - z.s, L)), of = (R) => { const a = R.map((X) => zoneOf(z, C, X, L)).filter(Boolean), go = gate ? a.filter((q) => q.stop < 0.3) : a; return go.length > 3 ? go : a; }, a = of(RB), b = of(RR), g0 = p.lk.findIndex((k) => k >= 0 && T.links[k].gate), gu = gate ? p.cs[g0] + T.links[p.lk[g0]].gate.at : 0; z.gate = gate && near(gu - z.s, L) > -25 && near(gu - (z.c ? z.c.b : z.e), L) < 15; /* (셔터가 굽이를 다 돈 뒤에 있으면 다음 곧은 길의 요령으로) */ if (a.length < (gate ? 4 : A.length / 2) || b.length < (gate ? 4 : Q.length / 2)) { z.gain = 0; continue; }
    const on = a.filter((q) => q.on !== null).map((q) => q.on), most = (f, l = a) => l.filter(f).length >= l.length * 0.6, low = a.map((q) => q.low).sort((x, y) => x - y), end = a.filter((q) => q.opp > 0.15); z.gain = med(b.map((q) => q.t)) - med(a.map((q) => q.t));
    Object.assign(z, { at: {}, on: on.length > a.length / 2 && tight(on) ? med(on) : null, slide: on.length > a.length / 2, flip: most((q) => q.flip), ib: most((q) => q.ib), opp: most((q) => q.opp > 0.15), held: most((q) => q.held, end) ? 1 : most((q) => !q.held, end) ? -1 : 0, low: low[low.length >> 1], lowA: low[Math.floor(low.length * 0.25)], lowB: low[Math.floor(low.length * 0.75)], ex: most((q) => q.ex) }); for (const k of ['br', 'stack', 'boost']) z[k] = med(a.map((q) => q[k])); for (const k in a[0].at) z.at[k] = med(a.map((q) => q.at[k]).filter((x) => x !== null));
  }
  const line = []; const step = Math.max(1, Math.round(p.N / 260)); for (let i = 0; i < p.N; i += step) line.push([r1(-p.x[i]), r1(p.z[i])]); if (!T.p2p && p.brk < 0) line.push(line[0]);
  const part = (s, e) => { const a = []; for (let u = 0; u <= mod(e - s, L); u += 6) { const c = mod(s + u, L); let lo = 0, hi = p.N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.cs[m] <= c) lo = m; else hi = m; } a.push([r1(-p.x[lo]), r1(p.z[lo])]); } return a; };
  const twice = (z, i, a) => { const m = (z) => z.p[z.p.length >> 1], n = a.filter((o) => o.name === z.name && Math.hypot(m(o)[0] - m(z)[0], m(o)[1] - m(z)[1]) < 40); return n.length > 1 ? `${z.name} (${ORD2[n.indexOf(z)]} 번째 지날 때)` : z.name; };
  const z = Z.filter((z) => z.gain >= 0.1).sort((a, b) => b.gain - a.gain).slice(0, 3).sort((a, b) => a.s - b.s).map((z) => { if (z.c && z.on > 3) { const v = med(RR.map((X) => { const t = when(X, L, mod(z.c.a - z.on, L), -1), q = t === null ? null : X.find((r) => r.t >= t); return q ? q.v / KMH : null; }).filter(Boolean)); if (z.on > 30 || early(T, p, z.c, z.on, v)) { console.log(`${id}: ${nameOf(z)} ${Math.round(z.on)}m 앞은 이름 (속도 ${kmh(v)})`); z.on = null; } } return z; }).map((z) => ({ name: nameOf(z), tip: tipOf(z), gain: +z.gain.toFixed(2), p: part(z.s, z.e) })).map((z, i, a) => Object.assign({}, z, { name: twice(z, i, a) })), one = T.laps === 1 && !T.p2p, low = (X) => (one ? Math.min(...X.map((q) => q.first)) : X[0].time); // (기본이 한 바퀴인 코스는 멈춘 채 출발하니 기록도 출발부터)
  return { id, name: T.name, best: low(A), base: Q2 ? Math.min(low(Q), low(Q2)) : low(Q), mask: m, fast, p: line, z, link, slides: mean(A.map((X) => slides(X.rec))) };
}
const slides = (rec) => { let n = 0, t = 0; for (const r of rec) { if (r.up && Math.abs(r.st) < 0.1 && Math.abs(r.sl) > 0.35) { t += H; if (t >= 0.3 && t < 0.3 + H) n++; } else t = 0; } return n; }; // 두 손을 다 떼고 깊게 누운 채 0.3초 넘게 미끄러진 횟수 (끌기)
function linkOf(id) { // → [가장 빠른 길, 지름길 한 줄]. 지름길마다 넣고 빼며 달려 보고 정말 빠른지 · 비슷한지 · 느린지 · 봇이 입구를 놓치거나 안 가는 길이라 못 재는지 나눠 적음 (못 잰 것을 '본길이 빨라요'로 적으면 틀린 말이 됨)
  const T = Track.build(id), us = T.links.map((l, k) => (Brain.usable(l) ? k : -1)).filter((k) => k >= 0), all = us.length, laps = T.p2p ? 1 : T.laps, real = (m) => Brain.pathOf(T, m, 0).mask; let m = real(cutOf(id)); if (!all) return [m, '', 0];
  for (let s = 0; s < 1 << all; s++) real(us.reduce((a, k, i) => a | (s >> i & 1 ? 1 << k : 0), 0)); // 길을 미리 다 만들어 둠 (달리는 중에 급히 만든 길은 덜 다듬어져서 느림)
  const rank = (opt, memo = new Map()) => { const go = (mask, N) => { let e = memo.get(mask); if (!e) memo.set(mask, e = { t: [], n: {} }); while (e.t.length < N) { const q = race(id, [{ t: 'x', name: 'net', opt: { ...opt, mask, start: 2 } }], 70 + e.t.length, laps, [0])[0]; e.t.push(q.t); for (const k of us) e.n[k] = (e.n[k] || 0) + Math.min(laps, q.took[k] || 0) / laps; } const L = e.t.slice(0, N), a = mean(L); return { t: a, v: mean(L.map((x) => (x - a) ** 2)) / (N - 1), took: (k) => e.n[k] / e.t.length }; };
  return (k) => { // 차이가 뚜렷해지거나, 차이가 있어도 0.4%가 안 된다는 것이 뚜렷해질 때까지 두 길을 같은 판 수로 늘림 (36판부터 96판까지. 적은 판에서 판정하면 우연히 넘기 쉬움)
    const w = real(m | (1 << k)), o = real(m & ~(1 << k)); if (!((w >>> k) & 1) || ((o >>> k) & 1)) return 'none';
    for (let n = 36; ; n += 12) { const a = go(w, n), b = go(o, n), d = b.t - a.t, e = 3 * Math.sqrt(a.v + b.v), lim = b.t * 0.004; if (a.took(k) < 0.9) return 'miss'; if (Math.abs(d) > Math.max(lim, e)) return d > 0 ? 'fast' : 'slow'; if (e < lim || n >= 96) return 'same'; }
  }; };
  const cls = rank(BEST), low = rank(Kart.BOT.LEVELS[BASE].ai);
  for (let i = 0; i < 2; i++) for (const k of us) { const c = cls(k), has = (m >>> k) & 1, to = c === 'fast' && !has ? m | (1 << k) : (c === 'slow' || c === 'miss') && has ? m & ~(1 << k) : m; if (to !== m && real(to) !== m) { console.log(`${id}: 갈 길을 ${m.toString(2)}에서 ${real(to).toString(2)}로 바꿈 (${k}번 지름길 ${c}. links-level.js를 다시 돌려 볼 것)`); m = real(to); } }
  const R = us.map(cls), n = (x) => R.filter((r) => r === x).length, W = us.map((k) => ways(T, k)), won = (i) => W[i][R[i] === 'fast' ? 0 : 1], fast = us.reduce((q, k, i) => (R[i] === 'fast' ? q | (1 << k) : q), 0) & m, shut = us.some((k) => T.links[k].gate && (m >>> k) & 1) ? ' 셔터가 닫혀 있으면 부딪히니 열려 있을 때 지나가요.' : '';
  const flip = us.map((k, i) => i).filter((i) => (R[i] === 'slow' && low(us[i]) === 'fast') || (R[i] === 'fast' && low(us[i]) === 'slow')), plain = us.every((k) => /지름길/.test(T.links[k].label) && !T.links[k].mainLabel); // flip: 보통 봇에게는 반대쪽이 빠른 곳
  const raced = NET.cutLevel && NET.cutLevel[id] && NET.cutLevel[id][7], packed = us.map((k, i) => i).filter((i) => raced !== undefined && raced !== null && (R[i] === 'slow' ? (raced >>> us[i]) & 1 : R[i] === 'fast' && !((raced >>> us[i]) & 1))); // packed: 혼자 잰 것과 달리 일곱 대가 섞여 달리면 반대쪽이 빠른 곳 (links-level.js가 경기로 재서 고른 길. 이 책은 혼자 달려서 잼)
  const say = (L, f) => { const by = new Map(); for (const i of L) { const w = f(i); by.set(w, (by.get(w) || []).concat(ORD[T.links.map((l, k) => k).sort((a, b) => T.links[a].sA - T.links[b].sA).indexOf(us[i])])); } return [...by]; }; // [길 이름, 몇째 갈림길들]
  if (all === 1 && packed.length) { const q = plain ? ['지름길', '본길'] : W[0], a = R[0] === 'fast' ? 0 : 1; return [m, `혼자 달리면 ${ga(q[a])} 빨라요. 여럿이 섞여 달리면 ${ga(q[1 - a])} 더 빨라요.` + (flip.length ? ` ${names.b}은 혼자서도 ${ga(q[1 - a])} 더 빨랐어요.` : '') + shut, fast]; }
  if (all === 1) { const but = flip.length ? ` 그런데 ${names.b}은 ${ga(W[0][R[0] === 'fast' ? 1 : 0])} 더 빨랐어요.` : ''; return [m, (plain ? { fast: '지름길을 타는 게 빨라요.', slow: '지름길보다 본길이 빨라요.', same: '지름길과 본길이 거의 똑같이 빨라요.' }[R[0]] : { fast: `${ga(won(0))} 빨라요.`, slow: `${ga(won(0))} 빨라요.`, same: '어느 길로 가도 거의 똑같이 빨라요.' }[R[0]]) || `${W[0][0]}은 ${{ miss: '봇도 입구를 자주 놓쳐서', none: '봇이 안 가는 길이라' }[R[0]]} 못 쟀어요. 지도와 기록은 본길이에요.`, fast].map((x, i) => (i === 1 ? x + but + shut : x)); }
  const mixed = packed.length ? ` 여럿이 섞여 달리면 ${say(packed, () => '').map(([, o]) => o.join(' · '))[0]} 갈림길은 반대쪽이 더 빨라요.` : '';
  if (T.links.length > 3 || (plain && new Set(R).size === 1 && !flip.length)) return [m, (n('fast') === all ? `지름길 ${all}곳을 다 타는 게 빨라요.` : n('slow') === all ? '지름길보다 본길이 빨라요.' : `지름길 ${all}곳 가운데 ` + [n('fast') && `${n('fast')}곳은 지름길이 빨라요.`, n('slow') && `${n('slow')}곳은 본길이 빨라요.`, n('same') && `${n('same')}곳은 어느 쪽으로 가도 비슷해요.`, n('miss') && `${n('miss')}곳은 봇도 입구를 자주 놓쳐서 못 쟀어요.`, n('none') && `${n('none')}곳은 봇이 안 가는 길이라 못 쟀어요.`].filter(Boolean).join(' ')) + (flip.length ? ` 그런데 ${names.b}은 ${flip.length}곳에서 반대였어요.` : '') + mixed + shut, fast];
  const at = (x) => R.map((r, i) => (r === x ? i : -1)).filter((i) => i >= 0), dec = say(us.map((k, i) => i).filter((i) => R[i] === 'fast' || R[i] === 'slow'), won).map(([w, o]) => `${o.join(' · ')} 갈림길은 ${w}`), rev = say(flip, (i) => W[i][R[i] === 'fast' ? 1 : 0]).map(([w, o]) => `${o.join(' · ')} 갈림길에서 ${w}`);
  return [m, [dec.length && `${ga(dec.join(', '))} 빨라요.`, ...say(at('same'), () => '').map(([, o]) => `${o.join(' · ')} 갈림길은 어느 쪽으로 가도 비슷해요.`), ...say(at('miss'), (i) => W[i][0]).map(([w, o]) => `${o.join(' · ')} 갈림길의 ${w}은 봇도 입구를 자주 놓쳐서 못 쟀어요.`), ...say(at('none'), (i) => W[i][0]).map(([w, o]) => `${o.join(' · ')} 갈림길의 ${w}은 봇이 안 가는 길이라 못 쟀어요.`), rev.length && `그런데 ${names.b}은 ${ga(rev.join(', '))} 더 빨랐어요.`].filter(Boolean).join(' ') + mixed + shut, fast];
}
const ORD = ['첫', '둘째', '셋째'], ORD2 = ['첫', '두', '세'], ga = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? '이' : '가'); };
function ways(T, k) { // 갈림길의 [옆길, 본길] 이름: 표지판에 적힌 대로. 이름이 없으면 왼쪽 · 오른쪽과 길이로
  const L = T.links[k]; if (L.label) return [L.label, L.mainLabel || '본길']; const g = Math.min(40, L.len / 2), i = Math.round(g / L.ds), p = Track.posAt(T, L.sA + g, 0), q = Track.posAt(T, L.sA + g, 1), left = (L.xs[i] - p.x) * (q.x - p.x) + (L.zs[i] - p.z) * (q.z - p.z) > 0, r = L.len / mod(L.sB - L.sA, T.len), w = (left, r) => `${left ? '왼쪽' : '오른쪽'} ${r < 0.85 ? '짧은 ' : r > 1.18 ? '긴 ' : ''}길`; return [w(left, r), w(!left, 1 / r)];
}
function nameOf(z) { if (!z.c) return `${Math.abs(z.turn) > 30 ? (z.turn > 0 ? '왼쪽' : '오른쪽') + '으로 크게 휘는 길' : '곧은 길'} ${Math.round(z.len / 10) * 10}m`; const d = z.c.deg; return (z.c.left ? '왼쪽 ' : '오른쪽 ') + (d > 225 ? '고리 길' : d > 150 ? 'U턴' : d > 110 ? '급한 굽이' : d > 65 ? 'ㄱ자 굽이' : '완만한 굽이'); }
function tipOf(z) { // 중요한 것 셋까지를 하는 차례대로
  const t = [], add = (k, s) => t.push([z.at[k] === undefined ? 0 : z.at[k], s]); if (z.gate) t.push([-2, '셔터가 열렸을 때 지나가기']);
  if (z.c && z.slide && z.on === null) add('on', '드리프트로 돌기'); if (z.c && z.on !== null) add('on', z.on >= 8 ? `${Math.round(z.on / 5) * 5}m쯤 앞에서 드리프트 시작` : z.on > -8 ? '굽이에 들어서면서 드리프트' : `굽이에 들어서고 ${Math.round(-z.on / 5) * 5}m쯤 뒤에 드리프트`); if (z.flip) add('flip', '다음 굽이로 드리프트 뒤집기'); if (z.br > 0.3) add('br', `브레이크를 ${f1(z.br)}초쯤 같이 누르기`);
  if (z.stack > 0.3) add('stack', '발판 위에서 부스터 겹치기'); else if (z.boost > 0.75) { if (z.at.boost < 0.2) t.push([-1, z.c ? '부스터를 켠 채로 들어가기' : '부스터를 켠 채로 달리기']); else add('boost', '부스터 켜기'); } const opp = z.c && !z.flip && z.opp; if (opp && z.ib) add('cut', `반대쪽 방향키${z.held > 0 ? ' + 드리프트' : ''}로 끊고 순간 부스터`); else if (opp) add('cut', z.held > 0 ? '반대쪽 방향키 + 드리프트로 끊기' : z.held < 0 ? '드리프트를 놓고 반대쪽 방향키로 풀기' : '반대쪽 방향키로 펴기'); else if (z.ib) add('ib', z.c ? '나오면서 순간 부스터' : '순간 부스터 쓰기'); if (z.ex) add('ex', '익시드 켜기'); if (!t.length && z.boost > 0.35) t.push([0, '부스터를 켜고 달리기']);
  const five = (v) => Math.round(v / 5) * 5, w = z.lowB - z.lowA; // 가장 느릴 때: 바퀴마다 25km/h 넘게 다르면 가운데 절반을 범위로, 아주 제각각이면 안 적음
  return [t.slice(0, 3).sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(', '), w > 80 ? '' : `가장 느릴 때 ${w > 25 ? `${five(z.lowA)}~${five(z.lowB)}` : Math.round(z.low)}km/h`].filter(Boolean).join('. ');
}
// ---------- 기술이 잘 보이는 자리 ----------
// 장면(1초에 30개)마다 차의 모습. 시뮬레이션(spots)과 찍은 영상(film.js)이 같은 식을 써서, 영상에 그 기술이 정말 나오는지도 이걸로 봄
const FPS = 30, W = (s) => Math.round(s * FPS), sec = (q, f) => q.filter(f).length / FPS, longest = (q, f) => { let n = 0, m = 0; for (const r of q) { n = f(r) ? n + 1 : 0; if (n > m) m = n; } return m / FPS; };
const look = (c, I) => ({ x: c.x, y: c.y, z: c.z, s: c.s, yaw: c.yaw, v: Math.hypot(c.vx, c.vz) * KMH, dr: c.drift || c.dd, sl: c.slip, held: !!I.drift, st: I.steer, br: !!I.brake && !!(c.drift || c.dd), b: c.boostT > 0, bT: c.boostT, bo: c.boosters, ibs: c.ibs, ex: !!c.exOn, pad: c.padT > 0, padT: c.padT, ice: c.icy > 0, air: !!c.air, off: c.fallT > 0 || c.flatT > 0 || c.spinT > 0, hit: c.hit }); // (film.js가 화면 안에서도 부르므로 바깥 것은 KMH만 씀)
const marks = (R) => { R.forEach((r, i) => { const p = R[i - 1] || r; r.ib = r.ibs > p.ibs + 0.3; /* (0.2초짜리 저절로 나가는 것은 뺌) */ r.got = r.bo > p.bo; r.use = r.bT > p.bT + 0.5; r.free = r.dr && !r.held && Math.abs(r.st) < 0.1 && Math.abs(r.sl) > 0.35; }); return R; };
const turn = (q) => { let s = 0, a = 0; for (let i = 1; i < q.length; i++) { const d = wrap(q[i].yaw - q[i - 1].yaw); s += d; a += Math.abs(d); } return [Math.abs(s), a]; }, first = (q, f, a, b) => { const h = q.findIndex(f); return h < W(a - slack) || h > W(b + slack) ? -1 : h; }; let slack = 0; // (slack: 영상은 0.1초쯤 늦게 시작하므로 찍은 뒤에 볼 때는 조금 봐줌)
const cross = (q, th) => { let n = 0, last = 0, at = 0; q.forEach((r, i) => { if (!r.dr || Math.abs(r.sl) < th) return; const g = Math.sign(r.sl); if (last && g !== last && i - at < W(0.5)) n++; last = g; at = i; }); return n; }; // 0.5초 안에 반대쪽으로 넘어가 누운 횟수
const flips = (q) => { let b = 0; for (let i = W(0.8 - slack); i < q.length - W(1); i++) { const d = q[i].dr; if (!d || !q[i - 1] || q[i - 1].dr !== -d) continue; let h = i, e = i, x = 0, y = 0; while (h && q[h - 1].held && q[h - 1].dr === -d) x = Math.max(x, -q[--h].sl * d); while (e < q.length && q[e].held && q[e].dr === d) y = Math.max(y, q[e++].sl * d); if (i - h >= W(0.25) && e - i >= W(0.35) && x > 0.35 && y > 0.4) b = Math.max(b, Math.min(e - h, W(2.5)) / FPS + Math.min(x, y)); } return b; }; // 드리프트 버튼을 누른 채 방향키만 바꿔 반대쪽으로 넘어간 자리: 누르고 있던 시간 + 누운 깊이 (없으면 0)
const SHOW = { // 기술 → [영상 길이(초), 그 장면들이 기술을 얼마나 잘 보여 주는지 (안 보이면 null)]
  flip: [5, (q) => { const [n, a] = turn(q), k = flips(q); return !k || a < 1.2 || sec(q, (r) => r.br) > 0.2 ? null : k * 2 + Math.min(1.5, a - n); }],
  stack: [5, (q) => { let b = null; for (let i = W(1 - slack); i < W(2 + slack); i++) { if (!(q[i].padT > 1.1 && q[i - 1].padT <= 1.1) || !q.slice(Math.max(1, i - W(0.6)), i + W(0.4)).some((r) => r.use)) continue; const v = (Math.min(360, Math.max(...q.slice(i, i + W(1.5)).map((r) => r.v))) - 250) / 30; if (b === null || v > b) b = v; } return b; }], // 바닥의 발판(가속 지대 말고)을 밟는 순간 앞뒤로 부스터를 켠 곳. 발사 장치는 360까지만 쳐 줌
  ex: [5, (q) => { const h = first(q, (r) => r.ex, 0.7, 1.4); return h < 0 || q[h].v < Math.max(...q.slice(0, h + 1).map((r) => r.v)) - 25 || !q.slice(Math.max(0, h - 3), h + W(0.5)).some((r) => r.b || r.pad) ? null : (q[q.length - 30].v - q[h].v) / 30 + sec(q, (r) => r.ex && r.b); }], // (글대로 빠를 때 부스터나 발판과 겹쳐 쓴 곳. 기차를 기다리며 느려진 자리 같은 데는 뺌)
  use: [6, (q) => { let n = 0; q.forEach((r, i) => { if (r.got && q.slice(i, i + 15).some((x) => x.use)) n++; }); return n ? n + sec(q, (r) => r.b && r.dr) / 3 : null; }],
  ib: [4, (q) => { const h = first(q, (r) => r.ib, 1.6, 2.6); return h < 0 ? null : turn(q.slice(0, h))[0] - sec(q.slice(0, h + 20), (r) => r.b || r.pad) * 4; }], // (다른 부스터가 안 켜진 자리)
  drag: [5, (q) => { let b = null; for (let i = Math.max(1, W(0.8 - slack)); i < W(2.2 + slack); i++) { if (!q[i].free || q[i - 1].free) continue; let e = i, h = i, m = 0; while (e < q.length && q[e].free) m = Math.max(m, Math.abs(q[e++].sl)); while (h && q[h - 1].held && q[h - 1].dr) h--; const v = (e - i) / FPS * m * 5; if (e - i >= W(0.4) - 1 && i - h >= W(0.25) && i - h <= W(0.75) && (b === null || v > b)) b = v; } return b; }], // 0.25초 넘게 눌러 누인 뒤 손을 다 떼고 0.4초 넘게, 많이 누운 채 미끄러지는 곳
  zig: [6, (q) => { const k = cross(q, 0.2), on = sec(q, (r) => (r.b || r.pad) && r.dr), no = sec(q, (r) => !(r.b || r.pad) && r.dr); return k < 3 || on < (on + no) * (0.8 - slack / 2) || sec(q, (r) => Math.abs(wrap(r.road - q[0].road)) > 0.3) > 0.2 ? null : on - no * 2 - Math.abs(k - 6) * 0.2; }], // (따라 할 수 있는 빠르기인 곳으로. 길 방향은 이음매에서 한두 장면 튈 수 있어 0.2초까지는 봐줌)
  brake: [5, (q) => { const [n] = turn(q), t = longest(q, (r) => r.br); return n < 1.2 || t < 0.3 || t > 0.9 || q.slice(-W(1 - slack)).some((r) => r.br) ? null : Math.min(0.6, t) * 2 + n * 0.3 - Math.max(0, sec(q, (r) => r.br) - t) * 2; }],
  cut: [7, (q) => (first(q, (r) => r.link, 1.2, 2.2) < 0 ? null : Math.min(4, sec(q, (r) => r.link)) + (q[q.length - 1].link ? 0 : 1))], // (들어갔다가 나오는 것까지 보이는 곳으로)
  hero: [9, (q) => sec(q, (r) => r.b) / 3 + turn(q)[1] / 3 + sec(q, (r) => r.ex) / 2 + cross(q, 0.3) / 4 + q.filter((r) => r.ib).length / 2],
};
const fine = (n, q) => !(q.some((r, i) => r.off || (i && Math.hypot(r.x - q[i - 1].x, r.z - q[i - 1].z) > 8)) || q.some((r) => r.hit > 6) || (n !== 'stack' && n !== 'hero' && q.some((r) => (r.air && n !== 'cut') || r.ice))); // (문으로 순간 이동하는 자리도 뺌)
function spots(id, mask, fast) { // 기술마다 이 코스에서 가장 잘 보이는 자리
  const R = [], out = []; if (id === 'tunnel' || id === 'sketch') return out; // (어두워서 잘 안 보임)
  for (const q of run(id, mask, {}, 3)) { if (Math.floor(q.t * FPS) < R.length) continue; const p = q.A.P, i = q.A.i, j = (i + 1) % p.N; R.push(Object.assign(look(q.c, q.I), { s: q.s, lap: q.lap, road: Math.atan2(p.x[j] - p.x[i], p.z[j] - p.z[i]), link: p.lk[i] >= 0 && !!((q.A.mask >>> p.lk[i]) & 1) })); } // (영상 속의 봇처럼 temp 0)
  marks(R); for (const n in SHOW) { if (n === 'cut' && !fast) continue; const [len, f] = SHOW[n], w = W(len); let b = null; for (let i = 0; i + w < R.length; i += 5) { const q = R.slice(i, i + w); if (!fine(n, q)) continue; const v = f(q); if (v !== null && (!b || v > b.score)) b = { n, id, s: Math.round(q[0].s), lap: q[0].lap, sec: len, mask, score: +v.toFixed(2) }; } if (b) out.push(b); }
  out.push({ n: 'start', id, s: null, lap: 0, sec: 6, mask, score: +(R[Math.min(R.length - 1, W(3))].v / 100).toFixed(2) }); return out;
}
function shown(J, R) { // 찍은 영상에 그 기술이 정말 나오는지 (화면 속 장애물은 시계가 달라서 시뮬레이션과 다르게 달릴 수 있음)
  if (!SHOW[J.n] || J.drill) return true; const T = Track.build(J.id), p = Brain.pathOf(T, J.mask || 0, 0);
  for (const r of R) { let b = 1e9, i = 0; for (let k = 0; k < p.N; k++) { const d = (p.x[k] - r.x) ** 2 + (p.z[k] - r.z) ** 2 + ((p.y[k] - r.y) * 3) ** 2; if (d < b) { b = d; i = k; } } const j = (i + 1) % p.N; r.road = Math.atan2(p.x[j] - p.x[i], p.z[j] - p.z[i]); r.link = p.lk[i] >= 0; }
  slack = 0.3; const v = fine(J.n, marks(R)) ? SHOW[J.n][1](R) : null; slack = 0; return v !== null && v >= Math.min(J.score * 0.5, J.score - 0.5);
}
if (!isMainThread) { if (workerData === 'book') { parentPort.on('message', (id) => { if (!id) process.exit(0); const c = course(id); parentPort.postMessage({ c, s: c.bad ? [] : spots(id, c.mask, c.fast) }); }); } return; }
const [, , DIR, only] = process.argv; if (!DIR) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter((l, i, a) => i < 9 && a[i].startsWith('//')).join('\n')); process.exit(1); }
const at = (f) => path.join(DIR, f), put = (f, d) => fs.writeFileSync(at(f), JSON.stringify(d)), get = (f) => JSON.parse(fs.readFileSync(at(f), 'utf8')); fs.mkdirSync(DIR, { recursive: true });
function skillsNow() {
  const N = Number(process.env.RUNS) || 8, all = []; let txt = ''; // 손이 느린 봇은 판마다 많이 달라서 두 배로 달림
  for (const [lv, n] of [['0', N], ['2', N * 2]]) { const r = spawnSync(process.execPath, [path.join(__dirname, 'balance.js'), 'skills'], { env: Object.assign({}, process.env, { LV: lv, LAPS: '1', RUNS: String(n), OUT: at('skills.json') }), stdio: ['ignore', 'pipe', 'inherit'] }); if (r.status) throw new Error('balance.js가 멈춤'); txt += r.stdout; all.push(...get('skills.json')); }
  put('skills.json', all); fs.writeFileSync(at('skills.txt'), txt);
}
async function coursesNow() {
  const todo = IDS.slice().sort((a, b) => Track.build(b).len - Track.build(a).len), C = [], S = [];
  await Promise.all(Array.from({ length: Math.min(os.cpus().length, todo.length) }, () => new Promise((res, rej) => { const w = new Worker(__filename, { workerData: 'book', env: process.env }), next = () => w.postMessage(todo.shift() || null); w.on('message', (m) => { C.push(m.c); S.push(...m.s); next(); }); w.on('error', rej); w.on('exit', res); next(); })));
  const bad = C.filter((c) => c.bad); if (bad.length) throw new Error('못 달린 코스: ' + bad.map((c) => c.id)); C.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id)); put('courses.json', C); put('spots.json', S.sort((a, b) => b.score - a.score));
  const used = new Set(), jobs = []; for (const n of ['cut', 'drag', 'flip', 'brake', 'ib', 'use', 'zig', 'stack', 'ex', 'start', 'hero']) { const t = TECH.find((t) => t.id === n); if (t && t.demo) { jobs.push({ n, drill: t.zone, id: 'drill', s: t.demo[0], sec: t.demo[1] }); continue; } const L = S.filter((q) => q.n === n), q = L.find((q) => !used.has(q.id)) || L[0]; if (q) { used.add(q.id); jobs.push(n === 'start' ? q : Object.assign({}, q, { alts: L.filter((z) => z !== q).slice(0, 4) })); } } fs.writeFileSync(at('jobs.json'), '[\n' + jobs.map((j) => JSON.stringify(j)).join(',\n') + '\n]\n'); // (되도록 서로 다른 코스에서. alts: 찍고 보니 그 기술이 안 나올 때 다음으로 찍을 자리)
  for (const j of jobs) console.log(j.n.padEnd(6), S.filter((q) => q.n === j.n).slice(0, 5).map((q) => `${q.id} ${q.lap}:${q.s} ${q.score}`).join(' | '));
}
function gains() { // 기술마다 이득(초). 코스마다 가운데 기록(어쩌다 벽에 크게 박은 판에 안 흔들리게)으로 견준 27개 코스 평균, se = 코스마다 다른 정도로 어림한 오차
  const R = get('skills.json'), ids = [...new Set(R.map((r) => r.id))], mid = (a) => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n < 5 ? mean(b) : n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2; }, avg = (lv, id, k) => mid(R.filter((r) => r.lv === lv && r.id === id && r.k === k).map((r) => r.t)), all = '다 씀';
  const of = (lv, k) => { const d = ids.map((id) => avg(lv, id, k) - avg(lv, id, all)), m = mean(d), top = d.slice().sort((x, y) => y - x); return { sec: m, se: Math.sqrt(mean(d.map((x) => (x - m) ** 2)) / (d.length - 1)), two: (top[0] + top[1]) / (m * d.length) }; }, slide = (C) => C.reduce((s, c) => s + c.slides, 0) / C.reduce((s, c) => s + c.best, 0) * 60;
  return { ids, avg, all, of, slide, bot: (t, C) => { if (!t.k) return slide(C) > 2; const a = of(0, t.k); return a.sec > 0.05 && a.sec > 2 * a.se && !(t.demo && t.hard && a.two > 0.5); } }; // bot: 봇이 정말 이득을 보는(끌기는 정말 쓰는) 기술인지. 두 코스가 이득의 절반을 넘으면(two) 평균이 다른 코스에서는 틀린 말이 되니 초 대신 그 코스 이름을 적음
}
function skills() { // 기술 카드: 봇이 이득을 보는 기술은 초와 함께, 나머지는 연습장 시범으로
  const { ids, avg, all, of, slide, bot } = gains(), C = get('courses.json'), sec = (g) => (g < 0.995 ? g.toFixed(2) : f1(g)), out = [], last = [];
  const press = (n) => { const K = get(`clips/${n}.json`); let c = 0; for (let i = 1; i < K.length; i++) for (const b of [0, 1, 2, 3, 4, 5, 8]) if (K[i][b] && !K[i - 1][b]) c++; return c / (K.length / 30); }; // 영상에서 1초에 버튼을 새로 누른 횟수
  const show = (t) => (t.demo ? ' 영상은 연습장 시범이에요.' : '');
  const few = (t) => { const D = ids.map((id) => [avg(0, id, t.k) / avg(0, id, all) - 1, Track.build(id).name]).sort((x, y) => y[0] - x[0]), big = D.filter((d) => d[0] > 0.03), same = D.filter((d) => Math.abs(d[0]) < 0.01).length; return big.length > 3 || same < ids.length / 2 ? '봇으로 재 보니 코스마다 많이 달라서, 평균 초는 안 적었어요.' : big.length ? `봇으로 재 보니 ${big.map((d) => d[1]).join(' · ')}에서는 크게 빨라지고, 나머지 코스는 거의 그대로라서 평균 초는 안 적었어요.` : '봇으로 재 보니 이 기술을 빼고 달려도 한 바퀴가 거의 그대로였어요.' + (t.idle ? ' ' + t.idle : ''); }; // 봇이 평균으로는 이득을 못 보는 기술: 크게 빨라진(3% 넘게) 코스가 있으면 그 이름을 적음
  for (const t of TECH) {
    const a = t.k ? of(0, t.k) : null, h = t.k ? of(2, t.k) : null, ok = bot(t, C), clip = fs.existsSync(at(`clips/${t.id}.mp4`)), card = Object.assign({ id: t.id, name: t.name, zone: t.zone, gain: null, steps: t.steps, why: t.why }, t.demo ? { demo: 1 } : null); console.log(`${ok ? '○' : '×'} ${t.name.padEnd(14)} ` + (a ? `잘하는 봇 ${a.sec.toFixed(2)}±${a.se.toFixed(2)}초 | 손이 느린 봇 ${h.sec.toFixed(2)}±${h.se.toFixed(2)}초` : `1분에 ${f1(slide(C))}번`));
    if ((ok || t.demo) && !clip) throw new Error(`${t.name}: 영상이 없음. jobs.json에 자리를 직접 적고 ONLY=${t.id}로 찍을 것`);
    if (!ok && t.demo && t.hard) { last.push(Object.assign(card, { big: '연습장 시범', meas: a ? few(t) : '봇은 두 손을 떼고 미끄러지지 않고 바로 반대쪽으로 끊을 때가 많아서, 몇 초 빨라지는지는 못 쟀어요.', hard: t.hard[0], hardWhy: t.hard[1] })); continue; }
    if (!ok) continue; if (!a) { last.push(Object.assign(card, { big: `봇이 1분에 ${Math.round(slide(C))}번 써요`, meas: '깊은 드리프트마다 이어지는 기술이라 몇 초 빨라지는지는 따로 못 쟀어요.' + show(t), hard: t.hard[0], hardWhy: t.hard[1] })); continue; }
    const p = press(t.id), some = h.sec > Math.max(0.05, h.se), k = some ? h.sec / a.sec : 0, late = t.late ? of(0, t.late).sec : 0, hard = t.hard || (t.late ? (late < 0.1 ? ['쉬움', '1초쯤 늦게 눌러도 거의 손해가 없어요.'] : late < 0.7 ? ['쉬움', `조금 늦게 눌러도 괜찮아요. 1초 늦으면 한 바퀴에 ${sec(late)}초쯤 손해예요.`] : ['보통', `1초만 늦어도 한 바퀴에 ${sec(late)}초쯤 손해예요.`]) : p >= 5 && k < 0.7 ? ['어려움', `버튼을 1초에 ${f1(p)}번쯤 바꿔 눌러요. 손이 빨라야 해요.`] : k >= 0.7 ? ['쉬움', '손이 조금 늦어도 이득이 대부분 남아요.'] : k >= 0.45 ? ['보통', '반응이 느린 봇은 이득이 꽤 줄었어요.'] : ['어려움', '반응이 느린 봇은 이득이 많이 줄었어요.']);
    out.push(Object.assign(card, { gain: +a.sec.toFixed(3), big: `${t.id === 'start' ? '한 판에' : '한 바퀴에'} ${sec(a.sec)}초 빨라져요`, meas: (t.meas || (some ? `사람처럼 반응이 0.2초 늦은 봇으로 재면 ${sec(h.sec)}초 빨라요.` : '반응이 0.2초 늦은 봇에게는 이득이 거의 없었어요. 손에 익은 뒤에 써 보세요.')) + show(t), hard: hard[0], hardWhy: hard[1] }));
  }
  if (!out.concat(last).some((t) => t.why.includes(WALL))) { const u = out.find((t) => t.id === 'use') || out[0]; u.why += ' ' + WALL; } // 브레이크 드리프트 카드가 빠지면 벽 요령은 부스터 카드로
  const lap = mean(ids.map((id) => avg(0, id, all))); return { how: `${ids.length}개 코스에서 그 기술만 빼고 달렸을 때 한 바퀴에 늦어진 시간의 평균이에요. 한 바퀴는 평균 ${f1(lap)}초예요. 출발 부스터는 판마다 한 번만 이득이에요.`, none: '', tech: out.sort((a, b) => b.gain - a.gain).concat(last), tips: TIPS.filter((t) => !t[2] || !out.concat(last).some((q) => q.id === t[2])).map((t) => t.slice(0, 2)) };
}
function write() {
  const D = skills(), C = get('courses.json'), pub = path.join(__dirname, '../../public/book'), sh = (a) => { const r = spawnSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' }); if (r.status) throw new Error('ffmpeg가 멈춤'); };
  const keys = (n) => get(`clips/${n}.json`).map((k) => String.fromCharCode(48 + k.slice(0, 6).reduce((s, b, i) => s + (b ? 1 << i : 0), k[8] ? 256 : 0))).join(''), whole = (a) => a.map((q) => q.map(Math.round));
  const note = `${names.a}과 ${names.b}이 기본 카트로 혼자 달린 한 바퀴 가운데 가장 빠른 기록이에요. 달리던 속도 그대로 시작하는 둘째 바퀴로 쟀고, 한 방향 코스와 한 바퀴만 도는 코스는 출발부터 쟀어요. 번호 옆 시간은 그 구간에서 ${names.a}이 ${names.b}보다 빨랐던 시간이고, 요령은 ${names.a}이 여러 바퀴에서 자주 한 운전이에요.`;
  for (const f of fs.readdirSync(pub)) if (/\.(mp4|jpg)$/.test(f) && !D.tech.some((t) => f.startsWith(t.id + '.'))) fs.unlinkSync(path.join(pub, f)); // 이제 없는 기술의 영상
  for (const t of D.tech) { sh(['-i', at(`clips/${t.id}.mp4`), '-vf', 'scale=854:480:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(pub, t.id + '.mp4')]); sh(['-i', at(`clips/${t.id}.jpg`), '-vf', 'scale=640:-2:flags=lanczos', '-q:v', '6', path.join(pub, t.id + '.jpg')]); }
  fs.writeFileSync(path.join(pub, 'book.json'), JSON.stringify({ how: D.how, none: D.none, tips: D.tips, tech: D.tech.map((t) => Object.assign({}, t, { keys: keys(t.id) })), a: names.a, b: names.b, note, courses: C.map((c) => ({ id: c.id, best: +c.best.toFixed(2), base: +c.base.toFixed(2), p: whole(c.p), z: c.z.map((z) => ({ name: z.name, tip: z.tip, gain: z.gain, p: whole(z.p) })), link: c.link || undefined })) }));
  console.log(D.tech.length + '가지 기술,', C.length + '개 코스,', (fs.readdirSync(pub).reduce((s, f) => s + fs.statSync(path.join(pub, f)).size, 0) / 1e6).toFixed(1) + 'MB →', pub);
  const web = process.env.WEB; if (!web) return; fs.mkdirSync(path.join(web, 'clips'), { recursive: true });
  for (const n of ['hero', ...D.tech.map((t) => t.id)]) for (const e of ['mp4', 'jpg', 'json']) fs.copyFileSync(at(`clips/${n}.${e}`), path.join(web, 'clips', `${n}.${e}`));
  fs.writeFileSync(path.join(web, 'tech.json'), JSON.stringify({ hero: 'hero', heroName: '가장 빠른 봇의 달리기', how: D.how, none: D.none, tips: D.tips, tech: D.tech.map((t) => Object.assign({}, t, { clip: t.id, gainText: t.gain ? '−' + /([\d.]+초)/.exec(t.big)[1] : '', hard: '난이도 ' + t.hard })) })); fs.writeFileSync(path.join(web, 'courses.json'), JSON.stringify({ a: names.a, b: names.b, note, list: C }));
}
(async () => {
  if (!only || only === 'measure') skillsNow(); if (!only || only === 'measure' || only === 'courses') await coursesNow();
  if (!only || only === 'film') { const pick = process.env.ONLY && process.env.ONLY.split(','); await require('./film.js').run(get('jobs.json').filter((j) => !pick || pick.includes(j.n)), at('clips'), { look: `(c, I) => { const KMH = ${KMH}; return (${look})(c, I); }`, shown }); }
  if (!only || only === 'write') write();
  process.exit();
})().catch((e) => { console.error(e); process.exit(1); });
