// 타임어택 모드 (혼자 연습 전용): 출발 · 반투명 상대 · 1위 영상 · 결과 · 트랙 레코드 창 · 이름 정하기
//  달린 것을 적고 다시 달리는 계산은 attack.js, 기록 저장소와 주고받기는 records.js, 그림은 원래 주행 화면(game.js의 attack)
//  규칙: 이름을 정해야 달릴 수 있음, 혼자 달림, 같은 출발 자리, 코스의 기본 바퀴 수, 아이템 · 견인 · 충돌 없음. 기록 = 출발 신호부터 다 돌 때까지. 카트 종류는 자유(순위는 같이)
const CSS = `
#lobby.ta .nota { display: none !important; }
#ta .line { display: flex; align-items: center; gap: 8px; min-height: 40px; font-size: 14px; }
#ta .line + .line { border-top: 1px solid #2c2f3c; }
#ta .line .k { width: 76px; flex: none; color: #a9adbd; }
#ta .line .v { flex: 1; min-width: 0; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#ta .line .v small { margin-left: 6px; font-size: 12px; font-weight: 700; color: #a9adbd; }
#ta .chips { display: flex; flex-wrap: wrap; gap: 6px; flex: 1 1 260px; }
#ta .row { margin-top: 12px; }
#ta .tip { margin: 8px 0 0; font-size: 12px; line-height: 1.45; color: #8b90a3; word-break: keep-all; }
.tab { height: 36px; padding: 0 13px; border-radius: 999px; background: #282b38; font-size: 13px; font-weight: 800; white-space: nowrap; flex: none; }
.tab.big { flex: 1 1 150px; height: 46px; font-size: 15px; border-radius: 13px; }
.tab.hot { background: #ff3d8b; }
.tab:disabled { opacity: .4; }
.tabox { position: fixed; z-index: 70; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 13, .74); padding: calc(12px + env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); }
.tabox .box { display: flex; flex-direction: column; width: min(480px, 100%); max-height: 100%; background: #1d1f29; border-radius: 18px; box-shadow: 0 16px 60px rgba(0, 0, 0, .6); overflow: hidden; border-top: 4px solid #ff3d8b; }
.tabox.all .box { border-top-color: #ffc21a; }
.tabox .hd { flex: none; display: flex; align-items: flex-start; gap: 8px; padding: 13px 10px 0 18px; }
.tabox h2 { flex: 1; margin: 0; font-size: 18px; font-weight: 900; line-height: 1.3; }
.tabox h2 small { display: block; font-size: 12px; font-weight: 700; color: #a9adbd; }
.tabox .x { flex: none; width: 36px; height: 36px; border-radius: 50%; background: transparent; color: #a9adbd; font-size: 22px; line-height: 36px; }
.tabox .pick { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 18px; }
.tabox .pick b { flex: 1; text-align: center; font-size: 15px; } .tabox .pick b small { font-weight: 700; color: #a9adbd; margin-left: 5px; }
.tabox .pick button { width: 44px; height: 36px; border-radius: 12px; background: #282b38; font-weight: 900; }
.tabox .list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 0 12px 8px; }
.tabox .r { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 6px; font-size: 15px; font-weight: 700; border-top: 1px solid #2c2f3c; }
.tabox .r:first-child { border-top: 0; }
.tabox .r.me { background: rgba(255, 61, 139, .2); border-radius: 9px; }
.tabox .r b { width: 24px; flex: none; text-align: center; } .tabox .r.first b { color: #ffd23a; }
.tabox .r .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tabox .r .n small { display: block; font-size: 11px; font-weight: 700; color: #8b90a3; overflow: hidden; text-overflow: ellipsis; }
.tabox .r u { text-decoration: none; margin-left: 6px; font-size: 11px; font-weight: 900; }
.tabox .r em { flex: none; font-style: normal; font-variant-numeric: tabular-nums; }
.tabox .r .del { flex: none; height: 28px; padding: 0 9px; border-radius: 8px; background: #4a2230; font-size: 12px; font-weight: 800; }
.tabox .msg { padding: 22px 8px; text-align: center; font-size: 14px; line-height: 1.5; color: #a9adbd; word-break: keep-all; }
.tabox .ft { flex: none; display: flex; flex-wrap: wrap; gap: 8px; padding: 8px 18px 16px; }
.tabox form { display: flex; flex-direction: column; gap: 9px; padding: 8px 18px 16px; overflow-y: auto; }
.tabox input { width: 100%; height: 46px; padding: 0 14px; border: 0; border-radius: 12px; background: #282b38; color: #f4f5fa; font: inherit; font-size: 16px; font-weight: 700; user-select: text; -webkit-user-select: text; }
.tabox form .tab.big { flex: none; }
.tabox form p { margin: 0; font-size: 12px; line-height: 1.5; color: #a9adbd; word-break: keep-all; } .tabox form p.bad { color: #ff9c9c; font-size: 13px; font-weight: 700; }
@media (max-height: 430px) { .tabox .r { min-height: 32px; padding: 2px 6px; font-size: 14px; } .tabox .hd { padding-top: 8px; } .tabox .pick { padding: 4px 18px; } .tabox .ft, .tabox form { padding-bottom: 10px; } }
`;

export function open({ game, S, store, fmt, LEVELS, COLORS, toLobby, redraw }) {
  const { Track, Kart, Attack, Records: Rec } = window, { GO, MS, B } = Attack, $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b; };
  document.head.appendChild(el('style', '', CSS));
  S.gh = Object.assign({ week: true, all: false, mine: false, bot: false }, S.gh);
  const lapsOf = (id) => { const m = Track.meta(id); return m.p2p ? 1 : m.laps; }, keyOf = Attack.board; // 순위판 이름 (attack.js)
  const list = Track.list().filter((t) => !t.drill), nameOf = (id) => (list.find((t) => t.id === id) || {}).name || id, lapText = (id) => (Track.meta(id).p2p ? '편도' : lapsOf(id) + '바퀴');
  const weekNow = () => Attack.weekOf(Rec.now()), sec = (ms) => (ms < 0 ? '−' : '+') + (Math.abs(ms) / 1000).toFixed(2), kst = (ms) => new Date(ms + 324e5), day = (ms) => { const d = kst(ms); return d.getUTCMonth() + 1 + '월 ' + d.getUTCDate() + '일'; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ver = () => (window.KartVer && Array.isArray(window.KartUpdates) ? window.KartVer(window.KartUpdates.length) : ''), verOf = (v) => (window.KartVer && /^1\.\d+$/.test(v) ? window.KartVer(+v.slice(2)) : v); // (번호 매기는 법이 바뀌기 전에 1.83으로 저장된 기록은 2.0.0으로 보여 줌)

  // 여러 화면에 나눠서 계산 (한 번에 6ms)
  async function slow(it) { for (;;) { const busy = on && phase === 'race', until = performance.now() + (busy ? 2 : 6); do { const r = it.next(); if (r.done) return r.value; } while (performance.now() < until); await wait(busy ? 30 : 0); } } // (달리는 중에는 아주 조금씩)

  // ---------- 내 기록 (이 기기에, 이름마다 따로) ----------
  let owner = ''; // 지금 달리는 판을 시작한 이름 (달리는 중에 로그인이 풀려도 그 이름의 기록으로)
  const mineKey = (k, wk) => 'ta/' + (Rec.user() ? Rec.user().name : on ? owner : '') + (wk == null ? '/a/' : '/w/') + k;
  const mem = new Map(), load = (q) => mem.get(q) || store.get(q, null); // mem: 이 기기에 저장하지 못한 것 (저장 공간이 없거나 막힌 브라우저: 화면을 닫을 때까지만)
  const keep = (q, r) => { store.set(q, r); const w = store.get(q, null); if (w && w.ms === r.ms && w.up === r.up && w.phys === r.phys) mem.delete(q); else mem.set(q, r); };
  const mine = (k, wk) => { const r = load(mineKey(k, wk)); return r && r.d && (wk == null || r.wk === wk) ? r : null; }; // wk를 주면 그 주의 것만
  function keepMine(k, run, wk) { const was = mine(k, wk); if (was && was.ms <= run.ms) return false; keep(mineKey(k, wk), Object.assign({}, run, wk == null ? {} : { wk })); quick.clear(); return true; }
  const quick = new Map(), best = (tid) => { const k = keyOf(tid); if (!quick.has(k)) { const r = mine(k); quick.set(k, r ? r.ms : 0); } return quick.get(k); }; // 코스 단추에 보여 줄 내 최고 (매번 저장본을 다 읽지 않게)

  // ---------- 순위판에서 받은 것 ----------
  const bad = new Set(store.get('ta-bad', [])), tagOf = (e, k) => Attack.phys(Attack.boardId(k)) + '/' + e.uid + '/' + e.ms; // 다시 달려 보니 가짜였던 기록: 이 기기에서 안 보여 줌 (주행 계산이 바뀌면 다시 봄)
  const good = (L, k) => L.filter((e) => !bad.has(tagOf(e, k)) && e.ms > 0 && Kart.TYPES[e.kt]);
  const badIn = (k) => { const h = tagOf({ uid: '', ms: '' }, k).slice(0, -1); return [...bad].filter((b) => b.startsWith(h)).length; }, raw = (wk, k) => Rec.top(wk, k, 15 + Math.min(85, badIn(k))); // raw: 거른 것까지 그대로 (거른 만큼 더 받아서, 가짜가 많아도 진짜가 안 밀려나게)
  const top = async (wk, k) => good(await raw(wk, k), k).slice(0, 10);
  const rankOf = async (wk, k, ms) => { const [n, L] = await Promise.all([Rec.rank(wk, k, ms), badIn(k) ? raw(wk, k) : []]); return Math.max(1, n - L.filter((e) => e.ms < ms && bad.has(tagOf(e, k))).length); }; // (걸러 낸 가짜는 빼고 셈)
  // 그 순위판의 1위를 달린 데이터까지. 진짜로 달린 것인지 다시 달려 보고, 아니면 그다음 사람
  const champs = new Map();
  function champ(wk, id) {
    const k = keyOf(id), ck = (wk == null ? 'a' : wk) + '/' + k, h = champs.get(ck); if (h && performance.now() - h.t < 600000) return h.p; // (10분 동안은 다시 안 받음: 무료 저장소의 하루 한도를 아끼게)
    const p = (async () => {
      for (const e of await top(wk, k)) {
        const r = await Rec.get(wk, k, e.uid); if (!r) continue; // (그새 더 빠른 것으로 바뀌었으면 r이 새것)
        const run = { ms: r.ms, lost: r.lost, lap: r.lap, laps: lapsOf(id), kt: r.kt, d: r.run }, same = r.phys === Attack.phys(id), T = await slow(Track.buildSteps(id)), v = await slow(Attack.check(T, run, same));
        if (v.ok) return { uid: r.uid, name: r.name, skin: r.skin, at: r.at, ver: r.ver, ms: r.ms, run, same, sp: v.sp };
        console.warn('기록을 거름', k, r.name, r.ms, v); bad.add(tagOf(r, k)); store.set('ta-bad', [...bad].slice(-200));
      }
      return null;
    })();
    const drop = () => { const c = champs.get(ck); if (c && c.p === p) champs.delete(ck); }; champs.set(ck, { t: performance.now(), p }); p.then((v) => { if (!v) drop(); }, drop); return p; // ('아직 없음'은 안 담아 둠: 곧 누가 첫 기록을 낼 수 있음)
  }
  const orNull = (p, ms) => Promise.race([p.catch(() => null), wait(ms).then(() => null)]);

  // ---------- 기록 올리기 ----------
  // 이름을 정했고 저장소가 있으면 이번 주 · 역대 순위판에 올림. 못 올린 것은 이 기기에 남아 있다가 다음에 다시
  //  같은 코스는 한 번에 하나씩 (대기실과 '모두 올리기'가 같이 올리면 늦은 쪽이 막힘)
  const turns = new Map(), send = (id) => { const p = (turns.get(id) || Promise.resolve()).catch(() => { /* 앞의 것이 안 됐어도 */ }).then(() => sendNow(id)); turns.set(id, p); return p; };
  async function sendNow(id) {
    const k = keyOf(id), wk = weekNow(), out = { week: false, all: false }, ph = Attack.phys(id), me = Rec.user(), gone = () => !me || !Rec.user() || Rec.user().uid !== me.uid; // gone: 그새 이름을 바꿨음
    for (const w of [wk, null]) {
      const q = mineKey(k, w), r = gone() ? null : mine(k, w); if (!r || r.up) continue;
      const v = await slow(Attack.check(await slow(Track.buildSteps(id)), r, r.phys === ph)); if (!v.ok) { console.warn('내 기록을 확인하지 못함', v); keep(q, Object.assign(r, { up: 2 })); out.why = v.why; continue; }
      if (gone()) break; const did = await Rec.put(w, k, r), now = load(q); if (now && now.ms === r.ms) keep(q, Object.assign(now, { up: 1 })); if (did) out[w == null ? 'all' : 'week'] = true;
    }
    if (out.week || out.all) champs.clear(); return out;
  }
  let sending = Promise.resolve(); const sendAll = () => (sending = sending.catch(() => { /* 다음에 다시 */ }).then(every)); // 아직 못 올린 것을 모두 (하나씩 차례로)
  async function every() { if (Rec.ready && Rec.user()) for (const t of list) { const k = keyOf(t.id); if ([weekNow(), null].some((w) => { const r = mine(k, w); return r && !r.up; })) try { await send(t.id); } catch (e) { if (e.code !== 'denied') throw e; } } } // (한 코스가 막혀도 나머지는 올림. 인터넷이 끊겼으면 그만)
  // 다른 기기에서 낸 내 기록이 더 빠르면 받아 둠
  async function pull(id) {
    const u = Rec.user(), k = keyOf(id), wk = weekNow(); if (!u) return;
    for (const w of [null, wk]) { const r = await Rec.get(w, k, u.uid); if (!Rec.user() || Rec.user().uid !== u.uid) return; if (r) keepMine(k, { ms: r.ms, lost: r.lost, lap: r.lap, laps: lapsOf(id), kt: r.kt, skin: r.skin, d: r.run, phys: r.phys, ver: r.ver, at: r.at, up: 1 }, w); }
  }

  // ---------- 달리기 ----------
  let on = false, phase = '', T = null, id = '', laps = 1, epoch = 0, lost = 0, R = null, rec = null, G = null, fin = null, film = null, ghosts = [], ref = null, met = 0, want = 0, level = 0, held = Attack.NONE, pulse = 0, timer = 0, before = null, state = null;
  const idle = Kart.newInput(), tell = (m) => { if (on) game.onMessage(m); };
  const A = {
    now: () => performance.now() - epoch, going: () => !!R, ps: () => R && R.ps, gap: null, place: 0, ban: null, ghosts: new Map(), watch: null, // place: 완주했을 때 반투명 상대들 사이에서 몇 번째였는지
    get keys() { const k = held | pulse; pulse = 0; return k; },
    lost(ms) { epoch += ms; if (R && !fin) lost += ms; }, reset() { want |= B.RESET; }, boost(l) { level = l; },
    time: () => (fin ? fin.ms : R ? R.n * MS + (film ? 0 : lost) : 0),
    step(c, inp) {
      if (!inp.go && !R) { Kart.step(c, inp, T); return; } // (완주하면 go가 꺼지지만 반투명 상대는 마저 달림)
      if (!R) { if (film) { G = Attack.follow(T, film.run, film.same, S.pet | 0, c); R = G.R; } else { rec = Attack.recorder(T, c.kt, laps, S.pet | 0, c); R = rec.R; } A.ban = R.ban; }
      for (const g of ghosts) g.step();
      if (fin) { idle.go = false; Kart.step(c, idle, T); return; }
      const line = R.lap.length;
      if (G) {
        if (!G.step()) { ended({ ms: film.run.ms }); return; } held = G.b & ~(B.BOOST | B.EXCEED | B.STOCK); pulse |= G.b & B.EXCEED | (G.b & B.BOOST ? (G.inst ? B.INST : B.BOOST) : 0);
        Attack.judge(R, c.x, c.z, c.y);
      } else {
        let b = Math.sign(inp.steer) + 1 | (inp.drift ? B.DRIFT : 0) | (inp.brake ? B.BRAKE : 0) | (inp.boost ? B.BOOST | (inp.stock ? B.STOCK : 0) : 0) | (inp.exceed ? B.EXCEED : 0); inp.boost = inp.stock = inp.exceed = false;
        if (want & B.RESET && Attack.canReset(R)) b |= B.RESET; want = 0; if (level > 0) { b |= B.LEVEL * Math.min(2, level); level = 0; }
        rec.step(b);
      }
      const m = ref ? Math.min(R.sp.length, ref.sp.length) : 0; if (m > met) { met = m; const d = R.sp[m - 1] - ref.sp[m - 1]; A.gap = { ms: d, text: ref.name + ' ' + sec(d) }; } // 둘 다 지난 마지막 구간에서 견줌 (봇은 같이 달리는 중이라, 내가 앞서면 봇이 그 자리를 지날 때 바뀜)
      if (R.lap.length > line) tell({ t: 'lap', lap: R.lap.length, ms: Math.round(R.lap[line]), best: Math.round(Math.min(...R.lap)) });
      if (rec && R.fin != null) ended(rec.done(lost)); else if (R.n * MS > 20 * 60 * 1000) setTimeout(toLobby, 0);
    },
    result: (o) => (film ? filmEnd(o) : showEnd(o)),
  };
  // 반투명 상대: 적어 둔 기록을 다시 달림
  function ghostRun(name, color, h, tag) { // tag: 차 위의 짧은 이름표
    const g = { name, tag, color, skin: h.skin | 0, on: true, done: false, over: () => F.R.n >= F.D.n }, F = Attack.follow(T, h.run, h.same, 0); g.car = F.R.c; g.ps = F.R.ps; g.s = 0; g.sp = F.D.sp;
    g.step = () => { if (!g.done && !F.step()) g.done = true; if (g.done) { rest(g.car); return; } g.car.ev = 0; Attack.judge(F.R, g.car.x, g.car.z, g.car.y); g.s = F.R.s; };
    return g;
  }
  function rest(c) { idle.go = false; const ev = c.ev; Kart.step(c, idle, T); c.ev = ev; }
  // 반투명 상대: 고른 실력의 봇 (나와 같은 카트로, 혼자 달림)
  function ghostBot(lv, kt) {
    const Q = Attack.open(T, kt, laps, S.pet | 0), cfg = Kart.BOT.config(0, lv), g = { name: '봇 · ' + LEVELS[lv], color: COLORS[1], skin: 1, on: true, done: false, over: () => g.done, car: Q.c, ps: Q.ps, s: 0, sp: Q.sp }; let at = [Q.c.x, Q.c.z, 0];
    if (cfg.start) Kart.startBoost(Q.c, cfg.start); cfg.drive.cars = [];
    const drive = (c, inp) => { inp.go = true; inp.boost = false; Kart.autoDrive(c, inp, T, cfg.drive); };
    g.step = () => {
      if (g.done) { rest(Q.c); return; } Attack.live(Q, drive); if (Kart.botPace) Kart.botPace(Q.c, Q.inp, cfg, true); Q.c.ev = 0;
      if (Math.hypot(Q.c.x - at[0], Q.c.z - at[1]) > 5 || Q.inp.hold || Q.c.flatT > 0 || Q.c.fallT > 0) at = [Q.c.x, Q.c.z, Q.n]; else if (Q.n - at[2] > 480) { Object.assign(Q.c, Kart.comeback(Q.c, T)); at[2] = Q.n; } // 4초 동안 못 나아가면 복귀
      Attack.judge(Q, Q.c.x, Q.c.z, Q.c.y); g.s = Q.s; if (Q.fin != null) g.done = true;
    };
    return g;
  }
  const pub = (g, i) => ({ id: i + 2, name: g.tag || g.name, color: g.color, skin: g.skin, pet: null, bot: true, ghost: true, connected: true, racing: true, lap: 0, best: null, fin: null, place: null });
  const meOf = () => (film ? { id: 1, name: film.name, color: COLORS[3], skin: film.skin | 0 } : { id: 1, name: '나', color: COLORS[0], skin: S.skin | 0 });
  const petNow = () => (S.tow === false ? null : S.pet | 0); // 내 차 옆의 펫 (타임어택에는 견인이 없어서 모습만. 견인 펫을 꺼 두었으면 안 나옴)
  const snap = () => ({ t: 'state', phase, track: id, trackName: T.name, p2p: T.p2p, drill: false, laps, settings: { bump: false, inf: false, ban: true, tow: false, ex: true, basic: false, item: false }, goAt: GO, endAt: 0, now: Math.round(A.now()), players: [Object.assign({ pet: petNow(), bot: false, connected: true, racing: true, lap: -1, best: null, fin: null, place: null }, meOf())].concat(ghosts.map(pub)), results: [], mine: { kt: film ? film.run.kt : S.kt | 0 } });
  const api = { snap, me: meOf, grid: () => { const g = Track.grid(T, 0); return { t: 'grid', x: g.x, z: g.z, yaw: g.yaw, lap: -1, next: 0, nb: 0, kt: film ? film.run.kt : S.kt | 0, pet: petNow(), item: 0 }; }, send() {}, lite: () => !!S.lite, attack: A };

  // 출발. o.film: 1위 영상으로 볼 기록, o.quick: 바로 다시 달리기(짧게 셈)
  let busy = 0, pend = ''; // pend: 상대 기록이나 영상을 받느라 기다리는 코스
  function cancel() { if (!pend) return; busy++; pend = ''; $('go').textContent = '출발!'; } // 기다리는 동안 다른 것을 누름
  async function start(o = {}) {
    const my = ++busy, tid = o.id || S.track; if (Track.meta(tid).drill) return;
    closeBox(); if (!(o.quick && on)) clearTimeout(timer);
    if (!o.film && Rec.ready && !Rec.user()) { if (on) toLobby(); nameBox(() => start({ id: tid }), '정하면 바로 출발해요'); return; } // 이름 없이는 못 달림
    pend = tid;
    // 고른 상대의 기록을 기다림 (대기실에서 이미 받아 뒀으면 바로. 인터넷이 느리면 3초까지만)
    let W = null, V = null; const need = !o.film && Rec.ready;
    if (need) { const say = setTimeout(() => { if (busy === my && !on) $('go').textContent = '상대 기록 받는 중…'; }, 250); const was = o.quick && before && before.id === tid ? before : null, late = (b) => (was ? 300 : b ? 3000 : 400); [W, V] = await Promise.all([orNull(champ(weekNow(), tid), late(S.gh.week)), orNull(champ(null, tid), late(S.gh.all))]); clearTimeout(say); if (busy !== my) return; $('go').textContent = '출발!'; if (was) { W = W || (was.wk === weekNow() ? was.week : null); V = V || was.all; } } // (바로 다시 달릴 때는 기다리지 않고 아까 받은 것으로)
    pend = ''; clearTimeout(timer); closeBox();
    if (on) { on = false; game.stop(); }
    id = tid; T = Track.build(id); T.routes; laps = lapsOf(id); film = o.film || null; phase = 'race'; R = rec = G = fin = null; lost = 0; want = level = pulse = 0; held = Attack.NONE; A.gap = null; A.place = 0; A.ban = null; A.watch = film; state = null;
    ghosts = []; ref = null; met = 0; A.ghosts.clear(); const k = keyOf(id), pb = mine(k), PB = pb && { run: pb, same: pb.phys === Attack.phys(id), skin: S.skin }; before = { id, wk: weekNow(), week: W, all: V, mine: pb };
    if (!film) {
      if (S.gh.bot) { for (const f of window.Brain ? window.Brain.prepare(T, [0], S.level) : Kart.BOT.LEVELS[S.level].line ? [() => Kart.raceLine(T, T)] : []) f(); }
      const add = (g) => { ghosts.push(g); return g; }, same = (a, b) => a && b && a.uid === b.uid && a.ms === b.ms; let gw = null, ga = null, gm = null, gb = null; const me = Rec.user();
      try {
        if (S.gh.week && W) gw = add(ghostRun('이번 주 1등 ' + W.name, COLORS[3], W, '1등 ' + W.name));
        if (S.gh.all && V && !(gw && same(W, V))) ga = add(ghostRun('역대 1등 ' + V.name, COLORS[4], V, '역대 ' + V.name));
        if (S.gh.mine && PB && !((gw && me && W.uid === me.uid && W.ms === pb.ms) || (ga && me && V.uid === me.uid && V.ms === pb.ms))) gm = add(ghostRun('내 최고', COLORS[6], PB));
        if (S.gh.bot) gb = add(ghostBot(S.level, S.kt | 0));
      } catch (e) { console.warn('반투명 상대를 못 세움', e); }
      // 위쪽 '몇 초 차이'의 기준: 화면에 띄운 상대. 여럿이면 이번 주 1등 → 역대 1등 → 내 최고 → 봇 가운데 앞의 것, 아무도 안 띄웠으면 받아 둔 기록 가운데 앞의 것
      const spOf = (h) => { if (h.sp) return h.sp; try { return Attack.decode(h.run.d).sp; } catch (e) { return []; } };
      const vs = [[W, '1등보다', gw], [V, '역대 1등보다', ga], [PB, '내 최고보다', gm], [gb, '봇보다', gb]].filter((q) => q[0]), q = vs.find((q) => q[2]) || vs[0]; ref = q ? { name: q[1], sp: spOf(q[0]) } : null;
    }
    ghosts.forEach((g, i) => A.ghosts.set(i + 2, g));
    epoch = performance.now() - (o.quick ? GO - 3300 : 0); on = true; owner = Rec.user() ? Rec.user().name : '';
    $('lobby').hidden = true; $('tabar').hidden = true; $('bar').hidden = true; $('quit').hidden = false; $('quit').classList.remove('drill'); $('quit').textContent = film ? '그만 보기' : '나가기'; $('redo').hidden = !!film;
    game.start(api);
  }
  function ended(f) { // 완주 (영상이면 끝까지 봄)
    fin = f; held = Attack.NONE; A.place = 1 + ghosts.filter((g) => g.over()).length; tell({ t: 'fin', id: 1, place: 0, ms: f.ms }); $('quit').hidden = $('redo').hidden = true;
    if (rec) save(f);
    const my = busy; timer = setTimeout(() => { if (busy !== my || !on) return; phase = 'result'; tell(snap()); bar(); }, 1600);
  }
  async function save(f) { // 이 기기에 남기고, 될 때 저장소에 올림
    const k = keyOf(id), tid = id, wk = weekNow(), my = busy, was = before.mine, s = state = { pb: !was || f.ms < was.ms, was, text: '' };
    const run = Object.assign({}, f, { ver: ver(), at: Rec.now(), skin: S.skin | 0, phys: Attack.phys(tid) }), a = keepMine(k, run), w = keepMine(k, run, wk), lose = (a && mem.has(mineKey(k))) || (w && mem.has(mineKey(k, wk)));
    if (!Rec.ready) s.text = lose ? '이 기기에 저장할 수 없어서, 화면을 닫으면 기록이 사라져요' : '기록은 이 기기에 저장돼요. 모두의 순위는 준비 중이에요';
    else if (!Rec.user()) { s.text = w ? '이름과 비밀번호를 다시 넣으면 순위에 올려요' : ''; s.ask = w; } // (달리는 중에 로그인이 풀렸음)
    else await upload(tid, my, s, w);
    again(my);
  }
  const again = (my) => { if (busy === my && on && phase === 'result') { tell(snap()); bar(); } }; // 결과 상자를 새로 그림
  async function upload(tid, my, s, fresh) { // fresh: 이번 주 내 기록을 고침
    const k = keyOf(tid), wk = weekNow(); s.ask = false; if (fresh) { s.text = '순위에 올리는 중…'; again(my); }
    try { if (fresh) { const r = await send(tid); s.text = r.why ? '기록을 확인하지 못해서 순위에는 안 올렸어요' : ''; } const m = await Rec.mine(wk, k); if (m) s.rank = await rankOf(wk, k, m.ms); } // (순위판에 있는 내 것으로: 다른 폰에서 더 빨리 달렸을 수 있음)
    catch (e) { s.ask = e.code === 'who'; if (fresh) s.text = s.ask ? '이름과 비밀번호를 다시 넣으면 순위에 올려요' : '지금은 못 올렸어요 (' + e.message + '). 다음에 저절로 다시 올려요'; }
  }
  // 결과 상자 (game.js의 오른쪽 상자)
  function rowOf(rows, color, name, ms, diff, cls) {
    const r = el('div', 'row' + (cls || '')), i = el('i'); i.style.background = color; const q = el('small', diff == null ? '' : diff <= 0 ? 'd pb' : 'd', diff == null ? '' : sec(diff)); r.append(i, el('span', '', name), q, el('em', '', fmt(ms))); rows.appendChild(r);
  }
  function showEnd({ title, sub, rows }) {
    const f = fin, s = state || {}, d = (h) => f.ms - h.ms; title.textContent = s.pb ? '개인 최고!' : '완주!'; title.append(el('small', '', fmt(f.ms)));
    sub.textContent = [s.rank ? '이번 주 ' + s.rank + '위' : '', s.pb && s.was ? '지난 최고보다 ' + sec(f.ms - s.was.ms) + '초' : '', s.text].filter(Boolean).join(' · ') || nameOf(id) + ' · ' + lapText(id);
    rows.textContent = ''; if (before.week) rowOf(rows, COLORS[3], '이번 주 1등 ' + before.week.name, before.week.ms, d(before.week)); if (before.all) rowOf(rows, COLORS[4], '역대 1등 ' + before.all.name, before.all.ms, d(before.all)); if (s.was) rowOf(rows, COLORS[6], '내 지난 최고', s.was.ms, d(s.was));
    if (laps > 1) rowOf(rows, COLORS[7], '가장 빠른 한 바퀴', f.lap); if (f.lost > 100) rowOf(rows, '#ff8a8a', '화면이 멈춘 시간 (기록에 더함)', f.lost);
  }
  function filmEnd({ title, sub, rows }) { title.textContent = film.name; title.append(el('small', '', fmt(film.run.ms))); sub.textContent = film.title + ' · ' + nameOf(id) + ' · ' + Kart.typeOf(film.run.kt).name + ' 카트' + (film.at ? ' · ' + day(film.at) : ''); rows.textContent = ''; if (laps > 1) rowOf(rows, COLORS[7], '가장 빠른 한 바퀴', film.run.lap); }
  function bar() {
    const b = $('tabar'); b.textContent = ''; b.hidden = false;
    if (film) { const f = film; b.append(btn('', '이 기록과 겨루기', () => { S.gh[f.wk == null ? 'all' : 'week'] = true; redraw(true); start({ id }); }), btn('alt', '다시 보기', () => start({ id, film: f })), btn('alt', '닫기', toLobby)); return; }
    b.append(btn('', '다시 달리기', () => start({ id, quick: true })), state && state.ask ? btn('alt', '이름 넣기', () => { const my = busy, tid = id, s = state, up = () => upload(tid, my, s, true).then(() => again(my)); if (Rec.user()) up(); else nameBox(up); }) : btn('alt', '트랙 레코드', () => boardBox(true, id)), btn('alt', '코스 고르기', toLobby));
  }
  function stop() { busy++; pend = ''; clearTimeout(timer); closeBox(); if (on) { on = false; game.stop(); } phase = ''; R = rec = G = fin = film = null; ghosts = []; A.ghosts.clear(); A.watch = null; $('tabar').hidden = $('redo').hidden = true; $('go').textContent = '출발!'; }

  // ---------- 창 (순위 · 이름) ----------
  let box = null;
  function closeBox() { if (!box) return; box.remove(); box = null; $('lobby').inert = false; document.body.style.overflow = ''; }
  const shut = () => { cancel(); closeBox(); }; // 사람이 창을 닫음 (받던 영상도 그만)
  function openBox(cls, title, small) {
    cancel(); closeBox(); box = el('div', 'tabox' + (cls ? ' ' + cls : '')); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.tabIndex = -1; const b = el('div', 'box'), hd = el('div', 'hd'), h = el('h2', '', title), s = el('small', '', small || ''); h.append(s); hd.append(h, Object.assign(btn('x', '×', shut), { ariaLabel: '닫기' })); b.append(hd); box.append(b);
    const me = box; box.onclick = (e) => { if (e.target === me) shut(); }; document.body.appendChild(box); $('lobby').inert = true; document.body.style.overflow = 'hidden'; box.focus({ preventScroll: true }); return { b, h, s };
  }
  window.addEventListener('keydown', (e) => { if (!box) return; e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); shut(); } }, true); // (창이 떠 있을 때 누른 키가 뒤의 출발 · 나가기로 안 가게)

  // 이번 주(week) · 역대 트랙 레코드 창
  function boardBox(week, first) {
    let at = Math.max(0, list.findIndex((t) => t.id === first)), turn = 0;
    const o = openBox(week ? '' : 'all', week ? '이번 주 트랙 레코드' : '역대 트랙 레코드'), pick = el('div', 'pick'), nm = el('b'), L = el('div', 'list'), ft = el('div', 'ft');
    pick.append(btn('', '‹', () => move(-1)), nm, btn('', '›', () => move(1))); o.b.append(pick, L, ft); const mineBox = box;
    const move = (d) => { cancel(); at = (at + d + list.length) % list.length; draw(); };
    async function draw() {
      const my = ++turn, tid = list[at].id, k = keyOf(tid), wk = week ? weekNow() : null, ok = () => box === mineBox && my === turn;
      nm.textContent = nameOf(tid); nm.append(el('small', '', lapText(tid)));
      if (week) { const a = Attack.weekStart(wk), left = Attack.weekStart(wk + 1) - Rec.now(), h = Math.floor(left / 36e5); o.s.textContent = day(a) + ' ~ ' + day(a + 6 * 864e5) + ' · 월요일 0시에 새로 시작 (' + (h >= 24 ? Math.floor(h / 24) + '일 ' + (h % 24) + '시간' : h >= 1 ? h + '시간' : '1시간도 안') + ' 남음)'; } else o.s.textContent = '지금까지의 모든 기록 · 게임이 바뀌면 옛 기록이 더 빠를 수 있어서 날짜와 ver를 같이 적어요';
      ft.textContent = ''; ft.append(btn('tab big', week ? '역대 트랙 레코드' : '이번 주 트랙 레코드', () => boardBox(!week, tid)));
      const film = btn('tab big hot', '▶ 1위 영상', () => { film.textContent = '받는 중…'; watch(week, tid); }); film.disabled = true; ft.prepend(film);
      const msg = (t) => { L.textContent = ''; L.append(el('div', 'msg', t)); };
      if (!Rec.ready) { const m = mine(k, wk); msg('모두의 기록을 모으는 저장소가 아직 준비 중이에요.' + (m ? ' 지금 내 기록은 ' + fmt(m.ms) + '이에요.' : '')); return; }
      msg('불러오는 중…');
      try {
        const n0 = bad.size, E = await (Rec.admin() ? raw(wk, k) : top(wk, k)); if (!ok()) return; L.textContent = ''; const u = Rec.user(), own = el('div'), old = el('div'); // (관리자에게는 걸러 낸 것도 보여 줌: 지울 수 있게)
        E.forEach((e, i) => L.append(line(e, i + 1, u && e.uid === u.uid, wk, k, draw))); if (!E.length) msg(week ? '이번 주에는 아직 아무도 안 달렸어요. 첫 1위가 되어 보세요!' : '아직 기록이 없어요. 첫 기록을 남겨 보세요!'); film.disabled = !E.length; L.append(own, old);
        if (week) champ(wk - 1, tid).then((last) => { if (!last || !ok()) return; const p = el('div', 'r'); p.append(el('span', 'n', '지난주 1위 ' + last.name), el('em', '', fmt(last.ms))); if (Rec.admin()) p.append(wipe(last, wk - 1, k, draw)); old.append(p); }, () => { /* 못 받음 */ });
        champ(wk, tid).then(() => { if (bad.size !== n0 && ok()) draw(); }, () => { /* 못 받음 */ }); // (1위가 진짜로 달린 것인지 뒤에서 확인하고, 가짜면 빼고 다시 그림)
        if (u && !E.some((e) => e.uid === u.uid)) { const m = await Rec.get(wk, k, u.uid); if (m) { const n = await rankOf(wk, k, m.ms); if (ok()) own.append(line(m, n, true, wk, k, draw)); } }
      } catch (e) { if (ok()) msg(e.message); }
    }
    draw();
  }
  function line(e, n, me, wk, k, again) {
    const r = el('div', 'r' + (me ? ' me' : '') + (n === 1 ? ' first' : '')), K = Kart.typeOf(e.kt), nm = el('span', 'n', e.name + (bad.has(tagOf(e, k)) ? ' (가짜로 걸러짐)' : '')); if (e.kt) { const u = el('u', '', K.short); u.style.color = K.color; nm.append(u); }
    nm.append(el('small', '', [/-1$/.test(k) ? '' : '최고 바퀴 ' + fmt(e.lap), wk == null && e.at ? day(e.at) : '', wk == null && e.ver ? 'ver ' + verOf(e.ver) : ''].filter(Boolean).join(' · '))); r.append(el('b', '', n), nm, el('em', '', fmt(e.ms)));
    if (Rec.admin()) r.append(wipe(e, wk, k, again));
    return r;
  }
  function wipe(e, wk, k, again) { const d = btn('del', '지우기', async () => { if (d.textContent !== '정말?') { d.textContent = '정말?'; return; } d.disabled = true; try { await Rec.remove(wk, k, e.uid); champs.clear(); again(); } catch (x) { d.textContent = '안 됨'; } }); return d; } // (관리자 이름으로 들어왔을 때만)
  async function watch(week, tid) {
    if (window.Sfx) window.Sfx.unlock(); const wk = week ? weekNow() : null, my = ++busy; pend = tid; let h = null, why = '';
    try { h = await champ(wk, tid); } catch (e) { why = e.message; } if (busy !== my) return; pend = '';
    if (!h) { note(why || '볼 수 있는 1위 기록이 아직 없어요'); return; }
    start({ id: tid, film: Object.assign({ wk, title: week ? '이번 주 1위' : '역대 1위' }, h) });
  }
  function note(t) { const o = openBox('', '트랙 레코드'); o.b.append(el('div', 'msg', t)); }

  // 이름 정하기 · 들어가기
  function nameBox(then, why) { // then: 들어온 뒤 바로 할 일 (출발 · 방금 달린 기록 올리기), why: 제목 아래의 한 줄
    const u = Rec.user(), o = openBox('', u ? u.name : '이름 정하기', u ? '이 이름으로 순위에 올라가요' : '순위에 나올 이름이에요' + (why ? '. ' + why : '')), f = el('form');
    if (!Rec.ready) { o.b.append(el('div', 'msg', '모두의 기록을 모으는 저장소가 아직 준비 중이에요. 그동안 낸 기록은 이 기기에만 남아요.')); return; }
    if (u) { f.append(el('p', '', '다른 이름으로 바꿔 들어갈 수 있어요. 지금 이름의 기록은 그대로 남아요.'), btn('tab big', '이 기기에서 나가기', () => { Rec.logout(); champs.clear(); quick.clear(); closeBox(); redraw(); })); f.onsubmit = (e) => e.preventDefault(); o.b.append(f); return; }
    const a = Object.assign(el('input'), { placeholder: '이름 (2~10자)', maxLength: 10, autocomplete: 'username', autocapitalize: 'off', spellcheck: false }), p = Object.assign(el('input'), { placeholder: '비밀번호 (4자 이상)', type: 'password', maxLength: 30, autocomplete: 'current-password' }), m = el('p', 'bad'), go = Object.assign(el('button', 'tab big hot', '시작'), { type: 'submit' });
    f.append(a, p, m, go, el('p', '', '처음 쓰는 이름이면 새로 만들고, 전에 만든 이름이면 비밀번호로 이어서 써요. 다른 폰에서도 같은 이름을 쓸 수 있어요.'), el('p', '', '모두에게 보이니 본명 말고 별명으로, 비밀번호는 다른 곳에서 안 쓰는 것으로 정해 주세요. 잊어버리면 찾을 수 없어요.'));
    f.onsubmit = async (e) => {
      e.preventDefault(); if (go.disabled) return; m.textContent = ''; go.disabled = true; go.textContent = '확인하는 중…'; if (document.activeElement) document.activeElement.blur(); const mineBox = box; // (폰 자판을 접고 출발하게)
      let r; try { r = await Rec.login(a.value, p.value); } catch (x) { m.textContent = x.message; go.disabled = false; go.textContent = '시작'; return; }
      const same = box === mineBox; champs.clear(); quick.clear(); if (same) closeBox(); redraw(); // (확인하는 동안 창을 닫았으면 이름만 정해 두고, 출발은 안 함)
      Promise.resolve(same && then && then()).then(sendAll).then(() => redraw(), () => { /* 다음에 다시 */ });
    };
    o.b.append(f); a.focus();
  }

  // ---------- 대기실 ----------
  let drawn = '', swept = false;
  function lobby(show) {
    const c = $('ta'); $('lobby').classList.toggle('ta', show); c.hidden = !show; if (pend && !box && (!show || pend !== S.track)) cancel(); if (!show) return;
    if (!swept && Rec.ready && Rec.user()) { swept = true; sendAll().catch(() => { /* 다음에 다시 */ }); } // (지난번에 못 올린 기록)
    const tid = S.track, k = keyOf(tid), wk = weekNow(), my = tid + '/' + Date.now(); drawn = my; c.textContent = '';
    c.append(el('h2', '', '타임어택 · ' + nameOf(tid) + ' ' + lapText(tid)));
    const row = (label, value, small, b) => { const r = el('div', 'line'), v = el('span', 'v', value); if (small) v.append(el('small', '', small)); r.append(el('span', 'k', label), v); if (b) r.append(b); return r; };
    const put = (h, label, week) => (h === undefined ? row(label, '…') : h ? row(label, fmt(h.ms), h.name, btn('tab', '▶ 영상', () => watch(week, tid))) : row(label, Rec.ready ? '아직 없음' : '준비 중'));
    const w = el('div'), a = el('div'), m = el('div'), set = (to, r) => { to.textContent = ''; to.append(r); };
    const drawMine = () => { const r = mine(k), q = mine(k, wk); set(m, row('내 최고', r ? fmt(r.ms) : '아직 없음', r && q && q.ms !== r.ms ? '이번 주 ' + fmt(q.ms) : '')); };
    set(w, put(Rec.ready ? undefined : null, '이번 주 1위', true)); set(a, put(Rec.ready ? undefined : null, '역대 1위', false)); drawMine(); for (const d of [w, a, m]) d.style.borderTop = d === w ? '' : '1px solid #2c2f3c'; c.append(w, a, m);
    const bs = el('div', 'row'); bs.append(btn('tab big', '이번 주 트랙 레코드', () => boardBox(true, tid)), btn('tab big', '역대 트랙 레코드', () => boardBox(false, tid))); c.append(bs);
    const gh = el('div', 'row'), chips = el('div', 'chips'), chip = (q, text) => { const b = btn('opt' + (S.gh[q] ? ' sel' : ''), text, () => { S.gh[q] = !S.gh[q]; redraw(true); }); b.setAttribute('aria-pressed', String(!!S.gh[q])); chips.append(b); };
    chip('week', '이번 주 1등'); chip('all', '역대 1등'); chip('mine', '내 최고'); chip('bot', '봇'); if (S.gh.bot) chips.append(btn('opt', '봇 실력: ' + LEVELS[S.level], () => { S.level = (S.level + 1) % LEVELS.length; redraw(true); })); gh.append(el('label', '', '반투명 상대'), chips); c.append(gh);
    const u = Rec.user(), who = el('div', 'row'), nm = el('span', '', u ? u.name : Rec.ready ? '정해야 달릴 수 있어요' : '아직 없음'); nm.style.cssText = 'font-weight:800;flex:1;white-space:nowrap'; who.append(el('label', '', '내 이름'), nm, btn('opt', u ? '바꾸기' : '이름 정하기', () => nameBox())); c.append(who);
    c.append(el('p', 'tip', '출발 신호부터 ' + (Track.meta(tid).p2p ? '결승선까지' : lapsOf(tid) + '바퀴를 다 돌 때까지') + '의 시간이에요. 혼자 달리고, 모두 같은 자리에서 출발해요. 아이템 · 견인은 없고, 반투명 상대와는 부딪히지 않아요. 이번 주 순위는 월요일 0시에 새로 시작해요.'));
    if (!Rec.ready) return;
    const still = () => drawn === my && !on && !c.hidden;
    setTimeout(() => { if (!still()) return; // (코스를 이리저리 눌러 보는 동안은 안 받음)
      champ(wk, tid).then((h) => { if (still() && weekNow() !== wk) { redraw(); return; } /* (이 기기의 시계가 틀려서 다른 주를 봤음) */ if (still()) set(w, put(h, '이번 주 1위', true)); }, (e) => { if (still()) set(w, row('이번 주 1위', e.message)); });
      champ(null, tid).then((h) => { if (still()) set(a, put(h, '역대 1위', false)); }, () => { if (still()) set(a, row('역대 1위', '못 받음')); });
      if (u) pull(tid).then(() => send(tid)).then(() => { if (still()) drawMine(); }, () => { /* 다음에 다시 */ });
    }, 350);
  }

  return { start, stop, lobby, best, board: boardBox, active: () => on, phase: () => (on ? phase : ''), again: () => start({ id, quick: true }), watch, film: () => on && !!film, state: () => ({ on, phase, R, rec, G, fin, film, ghosts, T, lost, state, before, A }), champ, name: nameBox, cancel };
}
