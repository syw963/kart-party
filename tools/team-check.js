// 스피드 팀전 검사: (1) 규칙(team.js: 점수 · 인원 맞추기 · 색 · 팀 부스터) (2) 진짜 서버를 띄워 팀 나누기 → 한 판 → 결과까지
//   node tools/team-check.js [코스id=blue]     (rules: 서버 없이 규칙만)
//   폰 셋은 출발 자리에 서 있기만 하고(부스터를 만들었다고 알리는 소식만 보냄), 봇이 끝까지 달림
const { spawn } = require('child_process'), path = require('path'), os = require('os'), WebSocket = require('ws');
const Kart = require('../public/kart.js'), Track = require('../public/track.js'), Team = require('../public/team.js');
let bad = 0; const ok = (v, what, more) => { if (!v) bad++; console.log((v ? '✓ ' : '✗ ') + what + (v || more === undefined ? '' : '  → ' + JSON.stringify(more))); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), wait = (ms) => new Promise((r) => setTimeout(r, ms));

function rules() {
  ok(Team.POINTS.reduce((a, b) => a + b) === 39, '점수표의 합은 39점 (4대4는 비길 수 없음)');
  ok(same(Team.score([0, 0, 1, 1, 1, 1, 0, 0]), { sum: [21, 18], win: 0, tie: false }), '1 · 2등이 한 팀이면 나머지가 7 · 8등이어도 21 : 18로 이김');
  ok(same(Team.score([0, 1, 1, 1, 1, 0, 0, 0]), { sum: [16, 23], win: 1, tie: false }), '1등을 해도 나머지가 6 · 7 · 8등이면 짐');
  { const s = Team.score([1, 0, 0, 1, 0, 1]); ok(s.tie && s.win === 1 && s.sum[0] === s.sum[1], '3대3에서 점수가 같으면 1등이 있는 팀이 이김', s); }
  ok([[[1, 0], 0, 1], [[1, 0], 3, 2], [[2, 0], 0, 2], [[2, 1], 0, 2], [[3, 2], 1, 3], [[4, 4], 0, 4], [[0, 0], 5, 3], [[4, 1], 7, 4], [[0, 0], 0, 0]].every(([h, b, n]) => Team.side(h, b) === n), '사람 · 봇 수로 한 팀의 인원 정하기');
  { const l = [0, 0, 0, 0, 1, 1, 1, 1].map((team, k) => ({ team, shade: k % 3 })); Team.paint(l); ok(new Set(l.map((p) => Team.shade(p.team, p.shade))).size === 8, '여덟 명의 색이 모두 다름'); }
  { const G = Team.open(); G.n = [3, 1]; const n = []; for (const t of [0, 1]) { let k = 0; while (!Team.gain(G, t)) k++; n.push(k + 1); } ok(same(n, [6, 2]) && same(G.c, [0, 0]), '팀 게이지: 셋이면 부스터 6개, 혼자면 2개에 가득 참', n); }
  { const L = (s) => Team.line([...s].map((t, k) => ({ t: +t, k })), (p) => p.t), f = (s) => L(s).map((p) => p.t).join(''); ok(f('00001111') === '01100110' && f('110') === '101' && f('1') === '1' && L('00110').every((p, i, l) => !l.slice(0, i).some((q) => q.t === p.t && q.k > p.k)), '출발 자리에 두 팀이 섞여 서고, 팀 안의 차례는 그대로', f('00001111')); }
  const T = Track.build('blue'), run = (setup) => { // 곧은 길에서 부스터를 켜고 꺼질 때까지의 시간
    const g = Track.grid(T, 0), c = Kart.create(g.x, g.z, g.yaw), inp = Kart.newInput(); inp.go = true; c.boosters = 2; const got = setup(c); let t = 0, on = 0, lit = 0; inp.boost = true;
    for (let k = 0; k < 6 / Kart.P.H; k++) { Team.step(c, inp, T); t += Kart.P.H; if (c.boostT > 0) on = t; if (Team.flags(c)) lit = t; if (setup.again && Math.abs(t - 1) < Kart.P.H / 2) inp.boost = true; } return { on, lit, left: c.boosters, tb: c.tb | 0, got };
  };
  const near = (a, b) => Math.abs(a - b) < 0.05;
  { const r = run(() => {}); ok(near(r.on, 3) && r.lit === 0 && r.left === 1, '보통 부스터는 3초', r); }
  { const r = run((c) => Team.up(c)); ok(r.got && near(r.on, 4.5) && near(r.lit, 4.5) && r.left === 1 && r.tb === 0, '팀 부스터는 4.5초이고 먼저 쓰임', r); }
  { const f = (c) => { Team.up(c); }; f.again = true; const r = run(f); ok(near(r.on, 4.5) && r.left === 0, '팀 부스터를 쓰는 중에 보통 부스터를 또 눌러도 짧아지지 않음', r); }
  for (const [at, want] of [[0.2, 4.5], [0.5, 3]]) { // 마지막 부스터를 켠 뒤 at초에 게이지가 찼을 때
    const g = Track.grid(T, 0), c = Kart.create(g.x, g.z, g.yaw), inp = Kart.newInput(); inp.go = true; c.boosters = 1; inp.boost = true; let t = 0, on = 0, got = null;
    for (let k = 0; k < 6 / Kart.P.H; k++) { Team.step(c, inp, T); t += Kart.P.H; if (got == null && t >= at) got = Team.up(c); if (c.boostT > 0) on = t; }
    ok(near(on, want) && got === (want > 3), '부스터를 켠 지 ' + at + '초 뒤에 게이지가 차면 ' + (want > 3 ? '켜 둔 부스터가 4.5초로 늘어남' : '못 받음'), [on, got]);
  }
  { const c = Kart.create(0, 0, 0); ok(!Team.up(c), '들고 있던 부스터가 없으면 못 받음'); c.boosters = 1; ok(Team.up(c) && !Team.up(c) && c.tb === 1, '들고 있던 만큼만 바뀜'); ok(Team.keep(Kart.keepGauge(Kart.create(0, 0, 0), c), c).tb === 1, '복귀해도 팀 부스터가 그대로'); }
  { let bits = 0; for (const k in Kart.F) bits |= Kart.F[k]; ok(!(bits & Team.FLAG), '팀 부스터 깃발이 다른 깃발과 안 겹침'); }
}

async function live(id) {
  const port = 3700 + Math.floor(Math.random() * 90), dir = path.join(os.tmpdir(), 'kart-team-' + port);
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), COUNT_MS: '1500', GRACE_SEC: '4', HUB_URL: '', DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', (b) => { log += b; }); srv.stderr.on('data', (b) => { log += b; });
  const open = () => new Promise((res, rej) => { const w = new WebSocket('ws://127.0.0.1:' + port + '/ws'); w.got = []; w.say = (m) => w.send(JSON.stringify(m)); w.on('error', rej); w.on('open', () => res(w)); w.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.t === 'state') w.st = m; else if (m.t === 'w') w.w = m; else if (m.t === 'you') w.id = m.id; else w.got.push(m); }); });
  try {
    await wait(900); const host = await open(), ph = []; host.say({ t: 'host' });
    for (let k = 0; k < 3; k++) { const w = await open(); w.say({ t: 'signup', id: 'team' + k, pw: 'x' }); await wait(120); w.say({ t: 'join', key: 'team-check-000' + k, name: '폰' + (k + 1) }); ph.push(w); await wait(60); }
    const S = () => host.st, sizes = () => [0, 1].map((t) => S().players.filter((p) => p.team === t).length), hum = () => [0, 1].map((t) => S().players.filter((p) => p.team === t && !p.bot).length), P = (w) => S().players.find((p) => p.id === w.id);
    const say = async (w, m) => { w.say(m); await wait(90); };
    for (const m of [{ t: 'track', id }, { t: 'laps', n: 1 }, { t: 'botlevel', v: 5 }]) await say(host, m);
    ok(!S().teamOn && S().players.length === 3 && P(ph[0]).team === undefined, '끈 동안에는 팀이 없고 봇도 안 들어옴');
    const own = S().players.map((p) => p.color);
    await say(host, { t: 'set', k: 'team', v: true });
    ok(S().teamOn && same(sizes(), [2, 2]) && same(hum().sort(), [1, 2]), '셋이면 봇 하나가 들어와 2대2', sizes());
    ok(S().players.every((p) => p.color === Team.shade(p.team, [0, 1, 2, 3].find((k) => Team.shade(p.team, k) === p.color))) && new Set(S().players.map((p) => p.color)).size === 4, '모두 팀 색이고 서로 다름');
    { const a = P(ph[0]).team; await say(ph[0], { t: 'team' }); ok(P(ph[0]).team === 1 - a && sizes()[0] === sizes()[1], '폰에서 팀을 바꾸면 봇이 다시 맞춤', [sizes(), hum()]); }
    while (hum()[0] !== 3) await say(host, { t: 'move', id: ph.find((w) => P(w).team === 1).id });
    ok(same(sizes(), [3, 3]) && same(hum(), [3, 0]), '셋이 한 팀이면 봇 셋과 3대3', sizes());
    await say(host, { t: 'shuffle' }); ok(same(hum().sort(), [1, 2]) && sizes()[0] === sizes()[1], '섞으면 사람이 반씩 나뉨', hum());
    await say(host, { t: 'bots', n: 4 }); ok(same(sizes(), [4, 4]), '봇을 넷으로 하면 4대4 (봇이 하나 더 들어옴)', sizes());
    await say(host, { t: 'set', k: 'item', v: true }); ok(!S().teamOn && S().players.length === 7 && same(S().players.slice(0, 3).map((p) => p.color), own), '아이템전으로 바꾸면 팀이 없어지고 자기 색으로');
    await say(host, { t: 'set', k: 'item', v: false }); ok(S().teamOn && same(sizes(), [4, 4]), '스피드전으로 돌아오면 다시 4대4');
    await say(host, { t: 'track', id: 'drill' }); ok(!S().teamOn, '기술 연습장에서는 안 함'); await say(host, { t: 'track', id }); await say(host, { t: 'laps', n: 1 });
    const h = hum(), team = ph.map((w) => P(w).team), solo = team.findIndex((t) => h[t] === 1) >= 0 ? team.findIndex((t) => h[t] === 1) : 0;
    host.say({ t: 'start' }); await wait(700); ok(S().phase === 'race' && S().teamRace, '출발');
    ph[solo].say({ t: 'tb' }); await wait(80); ok(same(host.w.tg, [0, 0]), '출발 신호 전에 보낸 것은 안 셈', host.w.tg);
    await wait(1300); for (let k = 0; k < 40; k++) ph[solo].say({ t: 'tb' }); await wait(120);
    { const g = host.w.tg[team[solo]], n = host.got.filter((m) => m.t === 'tgo').length; ok(n === 0 && g > 0 && g < 50, '한 폰이 한꺼번에 많이 보내도 만들 수 있는 만큼만 셈', [g, n]); }
    const t0 = Date.now(); let max = [0, 0]; while (S().phase === 'race' && Date.now() - t0 < 200000) { await wait(100); if (host.w.tg) max = max.map((v, i) => Math.max(v, host.w.tg[i])); }
    const R = S().results, go = host.got.filter((m) => m.t === 'tgo'), want = Team.score(R.map((r) => r.team));
    ok(S().phase === 'result' && R.length === 8, '경기가 끝남 (' + Math.round((Date.now() - t0) / 1000) + '초)');
    ok(same(S().teamRes, want) && want.sum[0] + want.sum[1] === 39 && R.every((r, k) => r.pt === Team.POINTS[k]), '결과: 순위 점수 합이 맞음 ' + JSON.stringify(S().teamRes), S().teamRes);
    ok(R.some((r) => r.time == null && r.pt > 0), '못 들어온 사람도 순위대로 점수를 받음');
    ok(go.length >= 2, '달리는 동안 팀 게이지가 찬 횟수: 빨강 ' + go.filter((m) => !m.team).length + ' · 파랑 ' + go.filter((m) => m.team).length, max); ok(ph.every((w) => w.got.filter((m) => m.t === 'tgo').length === go.length), '폰에도 똑같이 옴');
    ok(R.every((r) => r.rpd == null) && S().players.filter((p) => !p.bot).every((p) => p.rp === 0) && !S().rank.length && !S().records.length, '티어 점수 · 전적 · 코스 기록은 그대로');
    { const a = P(ph[0]), c = a.color; await say(ph[0], { t: 'team' }); const b = P(ph[0]); ok(b.nt === 1 - a.nt && b.team === a.team && b.color === c, '결과 화면에서 바꾸면 이번 판의 색은 그대로, 다음 판의 팀만 바뀜', [a.nt, b.nt]); }
    { const n = S().players.filter((p) => p.bot).length, ran = R.map((r) => r.id), late = await open(); late.say({ t: 'join', key: 'team-late-0001', name: '늦게' }); await wait(150); await say(host, { t: 'shuffle' }); await say(ph[1], { t: 'team' }); await say(ph[1], { t: 'team' });
      ok(ran.every((x) => S().players.some((p) => p.id === x)) && S().players.filter((p) => p.bot).length >= n, '결과 화면에서 섞거나 바꿔도 방금 달린 봇이 안 없어짐 (다시 보기에 나오는 중)');
      const nx = S().players.filter((p) => p.nt != null), c = [0, 1].map((t) => nx.filter((p) => p.nt === t).length); ok(c[0] === 4 && c[1] === 4, '다음 판에 달릴 사람 · 봇은 똑같이 나뉘어 보임 (한 명 더 들어오고 봇 하나가 빠질 차례)', c); }
    { const nt = P(ph[0]).nt; host.say({ t: 'start' }); await wait(500); const run = S().players.filter((p) => p.racing); ok(S().phase === 'race' && P(ph[0]).team === nt && same(sizes(), [4, 4]) && S().players.length === run.length, '다음 판은 바뀐 팀으로, 남는 봇은 빠지고 여전히 4대4', sizes()); }
    for (const p of S().players.filter((q) => q.name.startsWith('늦게'))) await say(host, { t: 'kick', id: p.id });
    const split = () => { const run = S().players.filter((p) => p.racing), n = [0, 1].map((t) => run.filter((p) => p.team === t).length); return [n[0] === n[1], n]; };
    await say(host, { t: 'lobby' }); ph[2].close(); await wait(200); host.say({ t: 'start' }); await wait(500);
    { const [v, n] = split(); ok(v, '막 끊긴 사람이 있어도 달리는 사람은 똑같이 나뉨', n); }
    // 자리가 꽉 찬 방에서 출발 직전에 한 명이 끊김: 그 자리를 봇이 채움
    for (const [people, bots] of [[8, 0], [3, 7]]) { await say(host, { t: 'lobby' }); const add = []; while (S().players.filter((p) => !p.bot).length < people) { const w = await open(); w.say({ t: 'join', key: 'team-more-' + people + '-' + add.length, name: '더' + add.length }); add.push(w); await wait(80); }
      await say(host, { t: 'bots', n: bots }); await say(host, { t: 'shuffle' }); add[0].close(); await wait(150); host.say({ t: 'start' }); await wait(500); { const [v, n] = split(); ok(v && n[0] === 4, '사람 ' + people + '명(한 명 끊김) · 봇 ' + bots + ': 4대4로 출발', n); }
      await say(host, { t: 'lobby' }); for (const w of add.slice(1)) { w.say({ t: 'leave' }); await wait(40); } }
    // 봇 − · +: 누를 때마다 진짜 봇 수가 바뀜
    { await say(host, { t: 'lobby' }); await say(host, { t: 'bots', n: 0 }); const nb = () => S().players.filter((p) => p.bot).length, up = [nb()], down = []; for (let k = 0; k < 4; k++) { await say(host, { t: 'bots', d: 1 }); up.push(nb()); } for (let k = 0; k < 4; k++) { await say(host, { t: 'bots', d: -1 }); down.push(nb()); }
      ok(same(up, [0, 2, 4, 6, 6].map((v) => up[0] + v).map((v) => Math.min(v, 8 - hum()[0] - hum()[1]))) && down[3] === up[0], '봇 − · +를 누르면 두 팀을 맞춘 채로 늘고 줆', [up, down]); }
    await say(host, { t: 'set', k: 'team', v: false }); await say(host, { t: 'bots', n: 0 }); ok(S().players.filter((p) => p.bot).length === 0, '팀전을 끄면 맞추느라 들어온 봇이 나감');
    // 사람이 모두 끊기고 팀을 맞추는 봇만 남으면 시작 안 함
    await say(host, { t: 'set', k: 'team', v: true }); for (const w of ph) w.close(); await wait(200); host.say({ t: 'start' }); await wait(300); ok(S().phase === 'lobby', '달릴 사람이 없으면 시작 안 함', S().phase);
  } finally { srv.kill(); }
  const err = log.split('\n').filter((l) => /Error|오류|at .*js:/.test(l)); ok(!err.length, '서버 오류 없음', err.slice(0, 4)); console.log(log.split('\n').filter((l) => /팀전|승리/.test(l)).join('\n'));
}
(async () => { rules(); if (process.argv[2] !== 'rules') await live(process.argv[2] || 'blue'); console.log(bad ? '틀린 것 ' + bad + '개' : '모두 통과'); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
