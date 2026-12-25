// 코스 모양 미리 보기: 위에서 본 지도를 캔버스에 그림 (대기 화면 · 메인 화면 · 혼자 연습에서 씀)
// MapView.draw(canvas, T): T는 Track.build(코스)
(function (root) {
  var TR = root.Track || (typeof require === 'function' ? require('./track.js') : null); // (서버에서도 씀: svg)
  function draw(cv, T) {
    var dpr = Math.min(2, root.devicePixelRatio || 1), w = cv.clientWidth || cv.width, h = cv.clientHeight || cv.height;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    var N = T.N, i, k, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    var vis = function (i) { return !(T.hide && i * T.ds > T.hide[0] && i * T.ds < T.hide[1]); };
    var ext = function (x, z, r) { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); };
    for (i = 0; i < N; i++) if (vis(i)) ext(T.xs[i], T.zs[i], T.half);
    T.links.forEach(function (L) { for (var j = 0; j < L.N; j++) ext(L.xs[j], L.zs[j], L.half); });
    T.plazas.forEach(function (p) { ext(p.x, p.z, p.r); });
    (T.areas || []).forEach(function (A) { ext(A.x0, A.z0, 0); ext(A.x1, A.z1, 0); });
    var pad = w < 200 ? 5 : 10, sc = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (z1 - z0));
    var X = function (x) { return w / 2 - (x - (x0 + x1) / 2) * sc; }, Y = function (z) { return h / 2 - (z - (z0 + z1) / 2) * sc; }; // 주행 화면의 미니맵과 같은 방향
    c.lineJoin = 'round'; c.lineCap = 'round';
    // 본 코스를 '같은 종류가 이어진 구간'으로 나눠 그림: 0 = 보통 길, 1 = 좁은 길, 2 = 레일
    var kind = function (i) { return T.rail && T.rail[i] ? 2 : Math.abs(T.hw[i] - T.half) > 0.6 ? 10 + Math.round(T.hw[i]) : 0; };
    var runs = [], cur = null;
    for (i = 0; i < N; i++) { if (!vis(i)) { cur = null; continue; } k = kind(i); if (!cur || cur.k !== k) { cur = { k: k, a: i, b: i, w: T.hw[i] }; runs.push(cur); } else { cur.b = i; cur.w = Math.min(cur.w, T.hw[i]); } }
    var seg = function (r) { c.beginPath(); for (var j = r.a; j <= r.b + 1; j++) { var q = j % N; if (!vis(q) && j > r.a) break; if (j === r.a) c.moveTo(X(T.xs[q]), Y(T.zs[q])); else c.lineTo(X(T.xs[q]), Y(T.zs[q])); } };
    var linkPath = function (L) { c.beginPath(); for (var j = 0; j < L.N; j++) { if (j) c.lineTo(X(L.xs[j]), Y(L.zs[j])); else c.moveTo(X(L.xs[j]), Y(L.zs[j])); } };
    var EDGE = '#f4f5fa', ROAD = '#565b68';
    // 1) 흰 테두리
    c.strokeStyle = EDGE;
    T.links.forEach(function (L) { if (L.rail) return; linkPath(L); c.lineWidth = Math.max(3, L.width * sc + 3); c.stroke(); });
    runs.forEach(function (r) { if (r.k === 2) return; seg(r); c.lineWidth = Math.max(4, 2 * r.w * sc + 3); c.stroke(); });
    c.fillStyle = EDGE; T.plazas.forEach(function (p) { c.beginPath(); c.arc(X(p.x), Y(p.z), p.r * sc + 1.5, 0, 6.2832); c.fill(); });
    // 2) 길
    T.links.forEach(function (L) { linkPath(L); c.strokeStyle = L.rail ? '#ffd23a' : L.road ? ROAD : '#b08d5c'; c.lineWidth = L.rail ? 2 : Math.max(1.5, L.width * sc); c.stroke(); });
    runs.forEach(function (r) { seg(r); if (r.k === 2) { c.strokeStyle = '#ffd23a'; c.lineWidth = 2.4; } else { c.strokeStyle = ROAD; c.lineWidth = Math.max(2.2, 2 * r.w * sc); } c.stroke(); });
    c.fillStyle = ROAD; T.plazas.forEach(function (p) { c.beginPath(); c.arc(X(p.x), Y(p.z), Math.max(2, p.r * sc), 0, 6.2832); c.fill(); });
    if (TR && TR.mapShapes) TR.mapShapes(T, c, X, Y, sc, { edge: EDGE, road: ROAD, grass: (T.theme.ground && T.theme.ground[1]) || '#5fae58', bd: 3 }); // 좌우 폭이 다른 길 · 다각형 광장 · 섬
    // 3) 위로 지나가는 길(고가)을 맨 위에 다시
    T.bridges.forEach(function (b) {
      if (b[2] < 0 || kind(b[0]) === 2) return;
      var s2 = function () { c.beginPath(); for (var j = b[0] - 6; j <= b[1] + 6; j++) { var q = ((j % N) + N) % N; if (j === b[0] - 6) c.moveTo(X(T.xs[q]), Y(T.zs[q])); else c.lineTo(X(T.xs[q]), Y(T.zs[q])); } };
      var hw = T.hw[b[0]]; c.lineCap = 'butt'; s2(); c.strokeStyle = EDGE; c.lineWidth = Math.max(4, 2 * hw * sc + 3); c.stroke(); c.lineCap = 'round'; s2(); c.strokeStyle = ROAD; c.lineWidth = Math.max(2.2, 2 * hw * sc); c.stroke();
    });
    if (T.warp) [[T.warp.x0, T.warp.z0], [T.warp.x1, T.warp.z1]].forEach(function (q) { c.strokeStyle = '#c59bff'; c.lineWidth = 2.5; c.beginPath(); c.arc(X(q[0]), Y(q[1]), 5, 0, 6.2832); c.stroke(); }); // 웜홀
    // 4) 발판 · 지형지물 · 바나나
    T.pads.forEach(function (q) { var px = q.link ? q.x : T.xs[Math.round(q.s / T.ds) % N] + T.nx[Math.round(q.s / T.ds) % N] * q.d, pz = q.link ? q.z : T.zs[Math.round(q.s / T.ds) % N] + T.nz[Math.round(q.s / T.ds) % N] * q.d; c.fillStyle = '#35d6ff'; c.beginPath(); c.arc(X(px), Y(pz), Math.max(1.6, sc * 2.6), 0, 6.2832); c.fill(); });
    (T.trains || []).forEach(function (R) { // 철길: 검정/흰색 점선. 건널목은 빨간 점
      var bx = R.x0 + R.tx * R.len, bz = R.z0 + R.tz * R.len; // (코스 밖으로 뻗은 부분은 그림 가장자리에서 잘림)
      c.lineCap = 'butt'; c.beginPath(); c.moveTo(X(R.x0), Y(R.z0)); c.lineTo(X(bx), Y(bz)); c.strokeStyle = '#1d1f27'; c.lineWidth = Math.max(3, sc * 3.4); c.stroke();
      c.setLineDash([4, 4]); c.strokeStyle = '#f4f5fa'; c.lineWidth = Math.max(1.5, sc * 1.6); c.stroke(); c.setLineDash([]); c.lineCap = 'round';
      R.xs.forEach(function (K) { c.fillStyle = '#ff4d5e'; c.beginPath(); c.arc(X(K.x), Y(K.z), Math.max(2.4, sc * 3.2), 0, 6.2832); c.fill(); });
    });
    (T.xings || []).forEach(function (q) { var h = T.hw[q.i] * sc; c.strokeStyle = '#f2c230'; c.lineWidth = 1.5; c.strokeRect(X(q.x) - h, Y(q.z) - h, 2 * h, 2 * h); }); // 네거리
    (T.gates || []).forEach(function (L) { var G = L.gate, w = L.half + 2.5; c.lineCap = 'butt'; c.beginPath(); c.moveTo(X(G.x + G.tz * w), Y(G.z - G.tx * w)); c.lineTo(X(G.x - G.tz * w), Y(G.z + G.tx * w)); c.strokeStyle = '#ff4d5e'; c.lineWidth = Math.max(2.5, sc * 2.4); c.stroke(); c.lineCap = 'round'; }); // 셔터
    T.obs.forEach(function (o) { if (o.mv && o.mv.lap) return; /* (길을 따라 도는 화물차는 자리가 정해져 있지 않음) */ var mx = o.mv ? o.mv.cx : o.x, mz = o.mv ? o.mv.cz : o.z; c.fillStyle = o.mv ? '#ff4d5e' : o.kind === 'tower' || o.kind === 'fountain' ? '#f4f5fa' : '#20222b'; c.beginPath(); c.arc(X(mx), Y(mz), Math.max(1.4, sc * (o.mv ? o.mv.R + o.r : o.r)), 0, 6.2832); if (o.mv) { c.strokeStyle = '#ff4d5e'; c.lineWidth = 1.5; c.stroke(); } else c.fill(); });
    T.bananas.forEach(function (b) { c.fillStyle = '#ffe14a'; c.beginPath(); c.arc(X(b.x), Y(b.z), Math.max(1.3, sc * 1.3), 0, 6.2832); c.fill(); });
    // 낭떠러지(벽 없는 가장자리): 빨간 점선
    [T].concat(T.links).forEach(function (C) { (TR && TR.cliffEdges ? TR.cliffEdges(C, 0.8) : []).forEach(function (run) { c.beginPath(); run.forEach(function (q, k) { if (k) c.lineTo(X(q[0]), Y(q[1])); else c.moveTo(X(q[0]), Y(q[1])); }); c.lineCap = 'butt'; c.strokeStyle = '#ff4d5e'; c.lineWidth = Math.max(1.6, sc * 1.4); c.setLineDash([4, 3]); c.stroke(); c.setLineDash([]); c.lineCap = 'round'; }); });
    // 5) 출발선(흰 막대) · 진행 방향 화살표 · 편도 코스의 결승점(노란 점)
    var bar = function (i, col) { var hx = T.nx[i] * (T.half + 2), hz = T.nz[i] * (T.half + 2); c.strokeStyle = col; c.lineWidth = 3; c.lineCap = 'butt'; c.beginPath(); c.moveTo(X(T.xs[i] + hx), Y(T.zs[i] + hz)); c.lineTo(X(T.xs[i] - hx), Y(T.zs[i] - hz)); c.stroke(); c.lineCap = 'round'; };
    bar(0, '#ffffff');
    var ai = Math.min(N - 1, Math.round(22 / T.ds)), ax = X(T.xs[ai]), ay = Y(T.zs[ai]), ang = Math.atan2(-T.tz[ai], -T.tx[ai]); // 화면에서의 진행 방향
    c.fillStyle = '#ff3d8b'; c.beginPath(); c.moveTo(ax + Math.cos(ang) * 9, ay + Math.sin(ang) * 9); c.lineTo(ax + Math.cos(ang + 2.5) * 7, ay + Math.sin(ang + 2.5) * 7); c.lineTo(ax + Math.cos(ang - 2.5) * 7, ay + Math.sin(ang - 2.5) * 7); c.closePath(); c.fill();
    if (T.p2p) { var f = Math.round(T.fin / T.ds) % N; c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(X(T.xs[f]), Y(T.zs[f]), 5, 0, 6.2832); c.fill(); c.strokeStyle = '#20222b'; c.lineWidth = 1.5; c.stroke(); }
  }
  // 코스 한 줄 설명: 길이 · 높낮이 · 특징
  function info(T) {
    var lo = 1e9, hi = -1e9, i; for (i = 0; i < T.N; i++) { if (T.hide && i * T.ds > T.hide[0] && i * T.ds < T.hide[1]) continue; lo = Math.min(lo, T.ys[i]); hi = Math.max(hi, T.ys[i]); }
    var a = [(T.p2p ? Math.round(T.fin) + 'm 편도' : Math.round(T.len) + 'm')];
    if (T.drill) return a.concat('기술 구역 ' + (window.Drill ? window.Drill.LIST.filter(function (q) { return !q.free; }).length : 13) + '개', '자유 연습 마당').join(' · ');
    if (hi - lo > 1.5) a.push('높낮이 ' + Math.round(hi - lo) + 'm');
    var cut = T.links.filter(function (L) { return !L.dead && !L.rail && !L.long && !L.gate; }).length; if (cut) a.push('지름길 ' + cut);
    if (T.rails.length || T.links.some(function (L) { return L.rail; })) a.push('자동 이동 레일'); if (T.belts && T.belts.length) a.push('자동 이동 다리'); if (T.bridges.length) a.push('고가'); if (T.narrow.length) a.push('좁은 길'); if (T.plazas.length) a.push('둥근 광장'); if (T.areas && T.areas.some(function (A) { return !A.C; })) a.push('각진 광장'); if (T.islands && T.islands.length) a.push('섬 갈래'); if (T.hasCliff) a.push('낭떠러지');
    if (T.jumps.length || T.links.some(function (L) { return L.jumps.length; })) a.push('점프'); if (T.bananas.length) a.push('바나나');
    if (T.hasGap) a.push('끊긴 길'); if (T.launch && T.launch.length) a.push('점프존'); if (T.steps && T.steps.length) a.push('단차');
    if (T.hasZone) { var zk = {}; [T].concat(T.links).forEach(function (C) { (C.zones || []).forEach(function (z) { zk[z.kind] = 1; }); }); if (zk.boost) a.push('가속 지대'); if (zk.slow) a.push('감속 지대'); if (zk.ice) a.push('빙판'); if (zk.grass) a.push('풀밭 지름길'); }
    if (T.presses && T.presses.length) a.push('프레스'); if (T.obs.some(function (o) { return o.kind === 'hole'; })) a.push('구멍 난 바닥');
    if (T.trains && T.trains.length) a.push('기차 건널목'); if (T.gates && T.gates.length) a.push('셔터 지름길'); if (T.xings && T.xings.length) a.push('네거리');
    var trucks = T.obs.filter(function (o) { return o.mv && o.mv.lap && o.kind !== 'tail'; }).length, rest = T.obs.filter(function (o) { return !(o.mv && o.mv.lap) && o.kind !== 'hole'; });
    if (trucks) a.push('화물차'); if (rest.length) a.push(rest.some(function (o) { return o.mv; }) ? '지형지물(움직이는 것 포함)' : '지형지물');
    return a.join(' · ');
  }
  // 같은 그림을 SVG 글로 만듦 (맵 밴 후보: 서버가 그려서 /shape/코스.svg 로 줌). 캔버스 대신 '그리라는 말을 받아 적는 것'을 넘겨서 draw를 그대로 씀
  function svg(T, w, h) {
    var out = [], d = '', at = null, skip = null, saved = [], dash = [], r = function (v) { return String(Math.round(v * 10) / 10); };
    var put = function (k, p) { d += k + r(p[0]) + ' ' + r(p[1]); at = p; skip = null; }, last = function () { if (skip) put('L', skip); }; // (1px도 안 떨어진 점은 건너뛰고, 줄의 끝점만 남김)
    var line = function () { return ' stroke="' + c.strokeStyle + '" stroke-width="' + r(c.lineWidth) + '" stroke-linejoin="' + c.lineJoin + '" stroke-linecap="' + c.lineCap + '"' + (dash.length ? ' stroke-dasharray="' + dash.join(' ') + '"' : ''); };
    var c = { lineJoin: 'miter', lineCap: 'butt', lineWidth: 1, strokeStyle: '#000', fillStyle: '#000',
      setTransform: function () {}, clearRect: function () {}, setLineDash: function (a) { dash = a; },
      save: function () { saved.push([c.lineJoin, c.lineCap, c.lineWidth, c.strokeStyle, c.fillStyle, dash]); },
      restore: function () { var s = saved.pop(); c.lineJoin = s[0]; c.lineCap = s[1]; c.lineWidth = s[2]; c.strokeStyle = s[3]; c.fillStyle = s[4]; dash = s[5]; },
      beginPath: function () { d = ''; at = skip = null; }, moveTo: function (x, y) { last(); put('M', [x, y]); },
      lineTo: function (x, y) { if (at && Math.hypot(x - at[0], y - at[1]) < 1) skip = [x, y]; else put('L', [x, y]); }, closePath: function () { last(); d += 'Z'; },
      arc: function (x, y, q) { last(); d += 'M' + r(x - q) + ' ' + r(y) + 'a' + r(q) + ' ' + r(q) + ' 0 1 0 ' + r(2 * q) + ' 0a' + r(q) + ' ' + r(q) + ' 0 1 0 ' + r(-2 * q) + ' 0'; }, // (언제나 온 동그라미)
      stroke: function () { last(); var f = '<path d="' + d + '" fill="' + c.fillStyle + '"/>'; if (out[out.length - 1] === f) out[out.length - 1] = f.slice(0, -2) + line() + '/>'; else out.push('<path d="' + d + '" fill="none"' + line() + '/>'); }, fill: function () { last(); out.push('<path d="' + d + '" fill="' + c.fillStyle + '"/>'); },
      strokeRect: function (x, y, a, b) { out.push('<rect x="' + r(x) + '" y="' + r(y) + '" width="' + r(a) + '" height="' + r(b) + '" fill="none"' + line() + '/>'); } };
    draw({ width: w, height: h, clientWidth: w, clientHeight: h, getContext: function () { return c; } }, T);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '">' + out.join('') + '</svg>';
  }
  root.MapView = { draw: draw, info: info, svg: svg };
  if (typeof module === 'object' && module.exports) module.exports = root.MapView;
})(typeof window !== 'undefined' ? window : globalThis);
