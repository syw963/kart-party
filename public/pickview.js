// 맵 밴 화면 (메인 화면과 폰이 같이 씀): 후보 맵 10개를 모양과 함께 보여 줌
//  PickView.grid(box, { tap })     후보 칸 묶음. 대기실에서는 미리 보기로 이것만 씀. tap(몇째): 칸을 눌렀을 때 (메인 화면은 없음)
//  PickView.screen(el, { ... })    한 화면을 꽉 채운 맵 밴: 남은 시간 → 추첨(불빛이 돌다 멈춤) → 뽑힌 맵
// 규칙 · 추첨은 모두 서버가 정하고(server.js '준비 · 맵 밴'), 여기는 snap.cand · snap.pick · 사람마다의 veto를 그리기만 함
(function (root) {
  'use strict';
  var STAR = '*', ROLL_MS = 2100, SPINS = 16; // ROLL_MS: 불빛이 도는 시간 (서버의 DRAW_MS보다 짧아야 함. 나머지 시간은 뽑힌 맵을 보여 줌), SPINS: 적어도 이만큼 옮겨 감
  var CSS = [
    '.pv-g { display: grid; gap: calc(.5 * var(--f)); min-height: 0; }',
    '.pv-t { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; border-radius: calc(.6 * var(--f)); background: #262936; border: calc(.16 * var(--f)) solid transparent; overflow: hidden; color: #fff; text-align: center; transition: opacity .15s; }',
    '.pv-m { position: relative; flex: 1 1 0; min-height: 0; margin: calc(.25 * var(--f)) calc(.25 * var(--f)) 0; }',
    '.pv-m img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }',
    '.pv-m b { position: absolute; inset: 0; display: grid; place-items: center; font-size: calc(2.6 * var(--f)); font-style: italic; font-weight: 900; color: #ffd23a; line-height: 1; }',
    '.pv-n { flex: none; padding: calc(.1 * var(--f)) calc(.2 * var(--f)) calc(.3 * var(--f)); font-size: calc(.86 * var(--f)); font-weight: 800; line-height: 1.2; word-break: keep-all; letter-spacing: -.02em; }',
    '.pv-new { position: absolute; z-index: 2; left: calc(.35 * var(--f)); top: calc(.35 * var(--f)); padding: calc(.05 * var(--f)) calc(.4 * var(--f)); border-radius: 99px; background: #ffd23a; color: #20222b; font-size: calc(.62 * var(--f)); font-weight: 900; }',
    '.pv-who { position: absolute; z-index: 3; left: calc(.3 * var(--f)); right: calc(.3 * var(--f)); top: calc(.3 * var(--f)); display: flex; flex-wrap: wrap; gap: calc(.2 * var(--f)); justify-content: center; }',
    '.pv-who i { padding: calc(.08 * var(--f)) calc(.45 * var(--f)); border-radius: 99px; font-style: normal; font-size: calc(.68 * var(--f)); font-weight: 900; color: #14161e; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '.pv-t.out .pv-m, .pv-t.out .pv-n { opacity: .32; }',
    '.pv-t.out::after { content: ""; position: absolute; z-index: 1; left: 50%; top: 50%; width: calc(3.4 * var(--f)); height: calc(3.4 * var(--f)); transform: translate(-50%, -50%); background: url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 4L20 20M20 4L4 20" stroke="#14151c" stroke-width="7" stroke-linecap="round"/><path d="M4 4L20 20M20 4L4 20" stroke="#ff4d5e" stroke-width="4.4" stroke-linecap="round"/></svg>') + '") center / contain no-repeat; }', // 빨간 ✕ (글자로 쓰면 폰마다 모양이 달라서 그림으로)
    '.pv-t.mine { border-color: #ff4d5e; }',
    '.pv-tap .pv-t.can { cursor: pointer; -webkit-tap-highlight-color: transparent; }',
    '.pv-tap .pv-t.can:active { background: #3a3e4d; }',
    '.pv-t.hot { border-color: #ffd23a; background: #4a4430; }',
    // 꽉 찬 화면
    '.pv { position: relative; width: 100%; height: 100%; display: flex; flex-direction: column; gap: calc(.6 * var(--f)); padding: calc(.7 * var(--f) + var(--pt, 0px)) calc(.9 * var(--f) + var(--pr, 0px)) calc(.7 * var(--f) + var(--pb, 0px)) calc(.9 * var(--f) + var(--pl, 0px)); background: #14151c; color: #fff; box-sizing: border-box; overflow: hidden; user-select: none; -webkit-user-select: none; text-align: left; }',
    '.pv * { box-sizing: border-box; }',
    '.pv-h { flex: none; display: flex; align-items: center; gap: var(--f); }',
    '.pv-h div { flex: 1; min-width: 0; }',
    '.pv-h b { display: block; font-size: calc(1.35 * var(--f)); font-weight: 900; line-height: 1.2; word-break: keep-all; }',
    '.pv-h small { display: block; min-height: 1.3em; line-height: 1.3; margin-top: calc(.15 * var(--f)); font-size: calc(.82 * var(--f)); font-weight: 700; color: #a9adbd; word-break: keep-all; }',
    '.pv-h em { flex: none; min-width: calc(2 * var(--f)); text-align: center; font-size: calc(2.6 * var(--f)); line-height: 1; font-weight: 900; font-variant-numeric: tabular-nums; }',
    '.pv-h em.low { color: #ff4d5e; }',
    '.pv-b { flex: none; height: calc(.4 * var(--f)); border-radius: 99px; background: #262936; overflow: hidden; }',
    '.pv-b i { display: block; height: 100%; border-radius: 99px; background: #ff3d8b; transform-origin: left center; }',
    '.pv .pv-g { flex: 1 1 0; }',
    '.pv.done .pv-g { opacity: .25; }',
    '.pv-w { position: absolute; left: 50%; top: 53%; transform: translate(-50%, -50%); display: none; flex-direction: column; align-items: center; gap: calc(.3 * var(--f)); width: min(calc(26 * var(--f)), 88%); height: min(calc(19 * var(--f)), 74%); padding: calc(1 * var(--f)); border-radius: calc(1.2 * var(--f)); background: #20222b; border: calc(.22 * var(--f)) solid #ffd23a; box-shadow: 0 calc(.6 * var(--f)) calc(3 * var(--f)) rgba(0,0,0,.6); text-align: center; }',
    '.pv.done .pv-w { display: flex; animation: pvpop .3s ease-out; }',
    '.pv-w span { flex: none; font-size: var(--f); font-weight: 800; color: #ffd23a; }',
    '.pv-w div { flex: 1 1 0; position: relative; width: 100%; min-height: 0; }',
    '.pv-w img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }',
    '.pv-w b { flex: none; font-size: calc(1.9 * var(--f)); font-weight: 900; font-style: italic; line-height: 1.15; word-break: keep-all; }',
    '.pv-w small { flex: none; font-size: calc(.9 * var(--f)); font-weight: 700; color: #a9adbd; }',
    '@keyframes pvpop { from { transform: translate(-50%, -50%) scale(.6); opacity: 0; } }',
  ].join('\n');
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  var mk = function (tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; };
  var sound = function (k) { if (root.Sfx) root.Sfx.play(k); };
  function info(snap, id) { return (snap.tracks || []).filter(function (t) { return t.id === id; })[0] || { id: id, name: id === STAR ? '기타 랜덤' : id }; }
  var canVeto = function (t) { return t.id !== STAR && !t.fresh; }; // (서버와 같은 규칙: 기타 랜덤 · 신맵은 못 뺌)
  function picture(id, parent) { if (id === STAR) { mk('b', '', parent).textContent = '?'; return; } var im = mk('img', '', parent); im.alt = ''; im.src = '/shape/' + id + '.svg'; }

  function grid(box, opt) {
    opt = opt || {}; var key = '', tiles = [];
    box.classList.add('pv-g'); if (opt.tap) box.classList.add('pv-tap');
    return {
      update: function (snap, myId, hot) { // hot: 추첨 불빛이 있는 칸 (없으면 -1)
        var list = snap.cand || [], k = list.join();
        if (k !== key) {
          key = k; box.textContent = '';
          tiles = list.map(function (id, i) {
            var t = info(snap, id), e = mk('div', 'pv-t' + (canVeto(t) ? ' can' : ''), box);
            picture(id, mk('div', 'pv-m', e)); mk('div', 'pv-n', e).textContent = t.name; if (t.fresh) mk('div', 'pv-new', e).textContent = 'NEW';
            if (opt.tap && canVeto(t)) { e.setAttribute('role', 'button'); e.onclick = function () { opt.tap(i); }; }
            return { el: e, who: mk('div', 'pv-who', e), whoKey: '' };
          });
        }
        var out = snap.pick ? snap.pick.out : [], by = {};
        if (snap.pick) snap.players.forEach(function (p) { if (p.veto != null) (by[p.veto] = by[p.veto] || []).push(p); });
        tiles.forEach(function (t, i) {
          var ps = by[i] || [], wk = ps.map(function (p) { return p.id + p.name + p.color; }).join();
          t.el.classList.toggle('out', out.indexOf(i) >= 0); t.el.classList.toggle('mine', ps.some(function (p) { return p.id === myId; })); t.el.classList.toggle('hot', hot === i);
          if (wk !== t.whoKey) { t.whoKey = wk; t.who.textContent = ''; ps.forEach(function (p) { var n = mk('i', '', t.who); n.textContent = p.name; n.style.background = p.color; }); }
        });
      },
    };
  }

  // opt: { tap(몇째), me() → 내 번호, turned() → 세로로 쥔 폰에서 화면을 90도 돌려 그릴지, ticks: 불빛 · 초읽기 소리 (메인 화면) }
  function screen(el, opt) {
    opt = opt || {};
    var pv = mk('div', 'pv', el), h = mk('div', 'pv-h', pv), tx = mk('div', '', h), title = mk('b', '', tx), sub = mk('small', '', tx), sec = mk('em', '', h), bar = mk('i', '', mk('div', 'pv-b', pv));
    var g = grid(mk('div', '', pv), { tap: opt.tap }), gbox = pv.lastChild, w = mk('div', 'pv-w', pv), wTop = mk('span', '', w), wPic = mk('div', '', w), wName = mk('b', '', w), wSub = mk('small', '', w);
    var snap = null, off = Infinity, at = -1, timer = 0, lastSec = -1, lastHot = -1, landed = false;
    var text = function (e, v) { if (e.textContent !== v) e.textContent = v; };
    function layout() {
      var turn = !!(opt.turned && opt.turned() && root.innerHeight > root.innerWidth), W = turn ? root.innerHeight : el.clientWidth, H = turn ? root.innerWidth : el.clientHeight, tall = H > W * 1.1;
      if (!W || !H) return;
      pv.style.width = turn ? W + 'px' : ''; pv.style.height = turn ? H + 'px' : ''; pv.style.position = turn ? 'absolute' : ''; pv.style.left = pv.style.top = turn ? '0' : '';
      pv.style.transformOrigin = '0 0'; pv.style.transform = turn ? 'rotate(90deg) translateY(-100%)' : ''; // (주행 화면 game.js와 같은 방향으로 돌림)
      var env = turn ? ['right', 'bottom', 'left', 'top'] : ['top', 'right', 'bottom', 'left']; // 화면 가장자리(노치) 여백: 위 · 오른쪽 · 아래 · 왼쪽
      ['--pt', '--pr', '--pb', '--pl'].forEach(function (k, i) { pv.style.setProperty(k, 'env(safe-area-inset-' + env[i] + ', 0px)'); });
      pv.style.setProperty('--f', Math.min(W / (tall ? 24 : 46), H / (tall ? 42 : 26)).toFixed(2) + 'px');
      gbox.style.gridTemplateColumns = 'repeat(' + (tall ? 2 : 5) + ', minmax(0, 1fr))'; gbox.style.gridTemplateRows = 'repeat(' + (tall ? 5 : 2) + ', minmax(0, 1fr))';
    }
    function draw() {
      if (!snap) return;
      var P = snap.pick, t = performance.now() - off, me = opt.me ? opt.me() : null, hot = -1;
      if (P.win == null) {
        var left = Math.max(0, P.endAt - t), s = Math.ceil(left / 1000), mine = snap.players.filter(function (p) { return p.id === me; })[0];
        text(title, opt.tap ? '달리기 싫은 맵을 하나 빼세요' : '달리기 싫은 맵을 폰에서 하나씩 빼세요');
        text(sub, mine && mine.veto != null ? '‘' + info(snap, snap.cand[mine.veto]).name + '’ 뺐어요 · 바꾸려면 다른 맵을 누르세요' : '남은 맵 중에서 뽑아요 · 신맵(NEW)과 기타 랜덤은 못 빼요');
        text(sec, String(s)); sec.className = s <= 2 ? 'low' : ''; bar.style.transform = 'scaleX(' + Math.min(1, left / Math.max(1, P.endAt - P.at)).toFixed(3) + ')';
        if (s !== lastSec) { if (opt.ticks && lastSec > 0 && s > 0) sound('click'); lastSec = s; }
      } else {
        // 추첨: 남은 칸을 차례로 비추다가 점점 느려지며 뽑힌 칸에서 멈춤 (메인 화면과 모든 폰이 같은 시각으로 같은 칸을 비춤)
        var rem = snap.cand.map(function (_, i) { return i; }).filter(function (i) { return P.out.indexOf(i) < 0; }), n = rem.length, end = Math.max(0, rem.indexOf(P.win)); while (end < SPINS && n > 1) end += n;
        var x = Math.max(0, Math.min(1, (t - P.endAt) / ROLL_MS)); hot = rem[Math.floor(end * (1 - Math.pow(1 - x, 2.2)) + 1e-6) % n];
        text(title, x < 1 ? '남은 맵 ' + n + '개 중에서 뽑는 중…' : '이번 맵이 정해졌어요'); text(sub, x < 1 ? '' : '곧 출발해요'); text(sec, ''); bar.style.transform = 'scaleX(0)';
        if (hot !== lastHot) { if (opt.ticks && lastHot >= 0) sound('click'); lastHot = hot; }
        if (x >= 1 && !landed) {
          landed = true; var T = info(snap, P.real), star = snap.cand[P.win] === STAR; if (opt.ticks) sound('gain');
          wTop.textContent = star ? '기타 랜덤!' : T.fresh ? '신맵!' : '이번 맵'; wPic.textContent = ''; picture(P.real, wPic); wName.textContent = T.name; wSub.textContent = T.p2p ? '편도' : T.laps + '바퀴'; pv.classList.add('done');
        }
      }
      g.update(snap, me, hot);
    }
    root.addEventListener('resize', function () { if (snap) layout(); });
    return {
      update: function (s) { // 서버 소식마다 부름. 맵을 고르는 중이 아니면 멈춤
        if (!s || !s.pick) { if (snap) { snap = null; clearInterval(timer); } return; }
        var first = !snap; snap = s;
        if (at !== s.pick.at) { at = s.pick.at; off = Infinity; lastSec = lastHot = -1; landed = false; pv.classList.remove('done'); }
        off = Math.min(off, performance.now() - s.now); // 서버 시계와의 차이 (가장 빨리 온 소식 기준)
        if (first) { clearInterval(timer); timer = setInterval(draw, 50); layout(); }
        draw();
      },
      layout: layout,
    };
  }
  root.PickView = { grid: grid, screen: screen };
})(window);
