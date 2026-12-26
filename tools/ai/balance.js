// 봇(학습한 신경망)으로 카트 종류 · 기능의 균형 재기. 사람처럼 버튼만 누르는 봇이 모두 같은 솜씨로 달리므로, 시간 차이는 카트나 기능에서만 나옴
//   node tools/ai/balance.js karts [코스id...]    카트 5종을 같은 솜씨로 몰 때 '기본' 대비 완주 시간 차(%), 코스마다 가장 빠른 카트
//   node tools/ai/balance.js skills [코스id...]   기능 하나를 못 쓰게 했을 때 늦어지는 정도(%) = 그 기능의 이득
//   node tools/ai/balance.js pack [코스id...]     종류를 섞은 8대가 부딪히며 달린 평균 등수
//   LV=0,1,2  솜씨(잘하는 봇 · 기술을 거의 안 쓰는 봇 · 기술은 다 쓰지만 손이 느린 봇)   OUT=파일  skills · karts의 결과를 JSON으로도 적음     RUNS=4 판 수   LAPS=바퀴 수(기본 코스대로)   SET='P.MINI_T=0.5;STEP.v=0.012'  숫자를 잠깐 바꿔 봄   TYPES='[{},{"gauge":1.2},...]'   NET=신경망 파일   LINKS=links.json(갈 지름길을 신경망 파일 대신 여기서)   JOBS=동시에   ONLY='순간 부스터,끌기'  그 기능만
'use strict';
const os = require('os'), path = require('path'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { Track, Kart, Brain, rng } = require('./env.js'), { race } = require('./eval.js'), P = Kart.P;
if (process.env.NET || process.env.LINKS) { const net = require(process.env.NET ? path.resolve(process.env.NET) : '../../public/botnet.js'); if (process.env.LINKS) { net.cut = JSON.parse(require('fs').readFileSync(process.env.LINKS, 'utf8')); net.cutLevel = null; } Brain.setNet(net); }
for (const q of (process.env.SET || '').split(';')) { const m = /^\s*(P|STEP)\.(\w+)\s*=\s*(-?[\d.]+)\s*$/.exec(q); if (m) (m[1] === 'P' ? P : Kart.STEP)[m[2]] = Number(m[3]); else if (q.trim()) throw new Error('SET을 못 읽음: ' + q); }
if (process.env.BARS) JSON.parse(process.env.BARS).forEach((b, k) => { Kart.TYPES[k].bars = b; });
Kart.TYPES.forEach(Kart.applyBars); if (process.env.TYPES) JSON.parse(process.env.TYPES).forEach((o, k) => Object.assign(Kart.TYPES[k], o));
const RUNS = Number(process.env.RUNS) || 4, LAPS = Number(process.env.LAPS) || 0, NT = Kart.TYPES.length;
const TOP = { temp: 0.3, level: 7 }, MID = { temp: 0.3, lag: 2, hold: 1, sloppy: 0.5, noDrag: 1, noIb: 1, noSnake: 1, rest: 2, save: 2 }, HAND = { temp: 0.3, lag: 3, hold: 2, sloppy: 0.5 }, LVS = [TOP, MID, HAND], D = (o) => ({ t: 'x', name: 'net', opt: Object.assign({ mask: 'best', start: 2 }, o) });
// 못 쓰게 하는 것: toBend = 다음 굽이로 미리 거는 드리프트는 됨(곧은 길에서 좌우로 흔드는 것만 막음), ban = 그 버튼을 아예 안 누름, set = 그 효과만 0으로
const SKILLS = [
  ['다 씀', {}], ['직선 드리프트', { noSnake: 1, toBend: 1 }], ['끌기', { noDrag: 1 }], ['순간 부스터', { noIb: 1 }], ['익시드', { ban: 'exceed' }], ['브레이크', { ban: 'brake' }], ['부스터', { ban: 'boost' }], ['드리프트 뒤집기', { ban: 'flip' }],
  ['지름길', { mask: 'none' }], ['출발 부스터', { start: 0 }], ['부스터 바로 쓰기(3초 더 묵힘)', { add: { save: 3 } }], ['부스터 1초 늦게', { add: { save: 1 } }], ['빠른 반응(0.13초 더 늦음)', { add: { lag: 2 } }],
  ['겹치기(효과만)', { set: { VSTACK: P.VBOOST } }],
];
function job(m) {
  const T = Track.build(m.id), L = LAPS || (T.p2p ? 1 : T.laps), old = {};
  if (m.mode === 'pack') { const lv = LVS[m.lv], k0 = m.run, kts = Array.from({ length: 8 }, (_, k) => (k * 2 + k0 + (k >= 5 ? k0 : 0)) % NT), r = race(m.id, kts.map(() => D(lv)), 900 + m.run * 37, L, kts); const o = r.map((q, k) => [q.t, kts[k]]).sort((a, b) => a[0] - b[0]); return o.map((q, k) => [q[1], k + 1, q[0] / o[0][0]]); }
  const S = m.sk === undefined ? null : SKILLS[m.sk][1]; if (S && S.set) for (const k in S.set) { old[k] = P[k]; P[k] = S.set[k]; }
  const o = Object.assign({}, LVS[m.lv], S || {}); delete o.set; if (o.add) { for (const k in o.add) o[k] = (o[k] || 0) + o.add[k]; delete o.add; } const r = race(m.id, [D(o)], 300 + m.run * 53, L, [m.kt || 0])[0]; for (const k in old) P[k] = old[k]; return r;
}
if (!isMainThread) { if (workerData === 'balance') parentPort.on('message', (m) => { if (!m) process.exit(0); parentPort.postMessage({ m, r: job(m) }); }); return; }
const ONLY = process.env.ONLY && process.env.ONLY.split(','), args = process.argv.slice(2), mode = args.shift() || 'karts', IDS = args.length ? args : Track.list().filter((x) => !x.drill).map((x) => x.id), LV = (process.env.LV || (mode === 'pack' ? '1' : '0,1')).split(',').map(Number), todo = [], got = [], t0 = Date.now();
for (const id of IDS) for (const lv of LV) for (let run = 0; run < RUNS; run++) { if (mode === 'karts') for (let kt = 0; kt < NT; kt++) todo.push({ mode, id, lv, run, kt }); else if (mode === 'skills') SKILLS.forEach((q, sk) => { if ((!ONLY || !sk || ONLY.includes(q[0].split('(')[0])) && !(lv === 1 && (sk === 1 || sk === 2 || sk === 3))) todo.push({ mode, id, lv, run, sk }); }); else todo.push({ mode, id, lv, run }); }
todo.sort((a, b) => Track.build(a.id).len * (Track.build(a.id).laps || 1) - Track.build(b.id).len * (Track.build(b.id).laps || 1)); // 긴 것부터 (pop)
const n = Math.min(Number(process.env.JOBS) || os.cpus().length, todo.length); let live = n;
for (let j = 0; j < n; j++) { const w = new Worker(__filename, { workerData: 'balance', env: process.env }), next = () => w.postMessage(todo.pop() || null); w.on('message', (q) => { got.push(q); next(); }); w.on('error', (e) => { console.error(e); process.exit(1); }); w.on('exit', () => { if (--live === 0) end(); }); next(); }
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), se = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1) / a.length); }, pct = (x) => (x > 0 ? '+' : '') + x.toFixed(2) + '%';
function end() {
  const names = Kart.TYPES.map((t) => t.name), lvn = ['잘하는 봇', '보통 솜씨', '사람 손(0.2초 늦게, 1초에 7번까지)'];
  if (mode === 'pack') { for (const lv of LV) { const R = names.map(() => []), G = names.map(() => []); for (const q of got) if (q.m.lv === lv) for (const [kt, place, k] of q.r) { R[kt].push(place); G[kt].push(k); } console.log(lvn[lv] + ' 8대: ' + names.map((nm, k) => `${nm} ${mean(R[k]).toFixed(2)}등(±${se(R[k]).toFixed(2)})`).join('  ')); } }
  else { const key = mode === 'karts' ? 'kt' : 'sk', lab = mode === 'karts' ? names : SKILLS.map((s) => s[0]);
    for (const lv of LV) { const T = (id, k) => got.filter((q) => q.m.lv === lv && q.m.id === id && q.m[key] === k).map((q) => q.r), avg = (id, k) => mean(T(id, k).map((r) => r.t)); console.log(`\n[${lvn[lv]}]`);
      const rows = IDS.map((id) => lab.map((_, k) => (avg(id, k) / avg(id, 0) - 1) * 100)); if (process.env.EACH || mode === 'karts') IDS.forEach((id, i) => console.log(id.padEnd(11) + avg(id, 0).toFixed(1).padStart(7) + '초 ' + rows[i].slice(1).map((x) => pct(x).padStart(8)).join(' ') + (mode === 'karts' ? '  ← ' + names[rows[i].indexOf(Math.min(...rows[i]))] : '')));
      lab.forEach((nm, k) => { const all = IDS.flatMap((id) => T(id, k)); if (!all.length) return; const mins = all.reduce((x, r) => x + r.t, 0) / 60, per = (f) => (all.reduce((x, r) => x + r[f], 0) / mins).toFixed(1); const v = rows.map((r) => r[k]); console.log(`${nm.padEnd(12)} ${pct(mean(v))} (±${se(v).toFixed(2)})  코스마다 ${pct(Math.min(...v))} ~ ${pct(Math.max(...v))} | 1분에 벽 ${per('wall')} 게이지 ${per('gain')} 순부 ${per('ib')} 끌기 ${per('drag')} 익시드 ${per('ex')} 추락 ${per('fall')} 끼임 ${per('stuck')}`); }); } }
  if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, JSON.stringify(got.map((q) => ({ id: q.m.id, lv: q.m.lv, run: q.m.run, k: mode === 'skills' ? SKILLS[q.m.sk][0] : names[q.m.kt], t: q.r.t }))));
  console.log(((Date.now() - t0) / 1000).toFixed(0) + '초 걸림');
}
