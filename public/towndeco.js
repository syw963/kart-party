// Kart Party — 도시 꾸미기 (track.js에서 theme.town이 있는 코스만. 여기 있는 것은 사막 도시, 노을 운하 도시는 quaydeco.js가 더함). 모두 그림만 있고 부딪히지 않음: 주행 계산은 track.js · kart.js에만 있음
//  - FLOORS: 구역마다 다른 바닥 그림 (theme.skins의 floor 이름). 512px 그림 한 장이 길 폭 w(m) × 앞으로 l(m). 그림의 위쪽이 달리는 앞쪽
//  - shades: 바닥에 지는 그늘 (차양 아래 · 문 아래 · 지하 저수지). 길 위의 한 자리마다 밝기 0~1
//  - build: 집 · 문 · 차양 · 기둥 · 모래 언덕 · 하늘. 80m 칸마다 한 덩어리로 합쳐서, 화면에 안 들어오는 칸은 아예 안 그림 (느린 폰을 위해)
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const seeded = (sd) => () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };

  // ---------- 바닥 그림 ----------
  // 돌 · 벽돌 줄쌓기 (옆으로 이어 붙여도 맞물리게 rows는 짝수). gap = 줄눈 굵기(px)
  function blocks(c, n, rnd, cols, rows, tones, grout, gap = 2, off = 0.5) {
    const w = n / cols, h = n / rows; c.fillStyle = grout; c.fillRect(0, 0, n, n);
    for (let r = 0; r < rows; r++) {
      const tone = []; for (let k = 0; k < cols; k++) tone.push(tones[(rnd() * tones.length) | 0]);
      for (let k = -1; k < cols; k++) {
        const x = (k + (r % 2) * off) * w, y = r * h; c.fillStyle = tone[(k + cols) % cols]; c.fillRect(x + gap / 2, y + gap / 2, w - gap, h - gap);
        c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(x + gap / 2, y + gap / 2, w - gap, Math.max(1, h * 0.1)); c.fillStyle = 'rgba(0,0,0,.13)'; c.fillRect(x + gap / 2, y + h - gap / 2 - Math.max(1, h * 0.1), w - gap, Math.max(1, h * 0.1));
      }
    }
  }
  function specks(c, n, rnd, count, size, dark = 0.1, light = 0.16) { for (let i = 0; i < count; i++) { c.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${dark})` : `rgba(255,255,255,${light})`; const q = size * (0.5 + rnd()); c.fillRect(rnd() * (n - q), rnd() * (n - q), q, q); } }
  function poly(c, pts, color) { c.fillStyle = color; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill(); }
  const diamond = (c, x, y, rx, ry, color) => poly(c, [[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]], color);
  function star(c, x, y, r0, r1, n, color, turn = 0) { const p = []; for (let k = 0; k < n * 2; k++) { const a = turn + k * Math.PI / n, r = k % 2 ? r1 : r0; p.push([x + Math.sin(a) * r, y - Math.cos(a) * r]); } poly(c, p, color); }
  const bandV = (c, n, x, w, color) => { c.fillStyle = color; c.fillRect(x - w / 2, 0, w, n); };
  // 물결 무늬 한 줄 (위아래 · 좌우로 이어짐)
  function wave(c, n, y, amp, k, ph, width, color) { c.strokeStyle = color; c.lineWidth = width; for (const o of [-n, 0, n]) { c.beginPath(); for (let x = -8; x <= n + 8; x += 8) { const yy = y + o + Math.sin(x / n * TAU * k + ph) * amp; if (x < 0) c.moveTo(x, yy); else c.lineTo(x, yy); } c.stroke(); } }

  const FLOORS = {
    market: { w: 24, l: 24, draw(c, n) { // 시장 대로: 자갈돌 위에 길게 깔린 붉은 양탄자 무늬
      const rnd = seeded(11), m = n / 24; blocks(c, n, rnd, 20, 28, ['#c79a6b', '#bd8d5e', '#d0a678', '#b58457', '#c99566'], '#8d6440', 2);
      for (const sg of [-1, 1]) { bandV(c, n, n / 2 + sg * 8.4 * m, 0.7 * m, '#1b8f92'); bandV(c, n, n / 2 + sg * 8.4 * m, 0.2 * m, '#f3dfb4'); }
      c.globalAlpha = 0.9; bandV(c, n, n / 2, 7 * m, '#f0d9a8'); bandV(c, n, n / 2, 6.4 * m, '#a83a2c'); bandV(c, n, n / 2, 5.0 * m, '#c24a35'); c.globalAlpha = 1;
      for (let k = 0; k < 6; k++) { const y = (k + 0.5) * n / 6; diamond(c, n / 2, y, 2.1 * m, 1.8 * m, '#f0d9a8'); diamond(c, n / 2, y, 1.6 * m, 1.35 * m, '#1b6f7a'); diamond(c, n / 2, y, 0.8 * m, 0.65 * m, '#f2b33d'); }
      for (let k = 0; k < 24; k++) for (const sg of [-1, 1]) diamond(c, n / 2 + sg * 2.85 * m, (k + 0.5) * m, 0.24 * m, 0.4 * m, k % 2 ? '#f2b33d' : '#f0d9a8');
      specks(c, n, rnd, 900, 3);
    } },
    sand: { w: 24, l: 24, draw(c, n) { // 모래 언덕: 바람 물결 + 바퀴 자국
      const rnd = seeded(23), m = n / 24; c.fillStyle = '#dfb673'; c.fillRect(0, 0, n, n);
      for (let k = 0; k < 24; k++) { const y = k * n / 24, a = 5 + (k % 5), ph = Math.sin(k / 24 * TAU) * 1.2; wave(c, n, y, a, 2, ph, 5, 'rgba(174,122,62,.42)'); wave(c, n, y - 5, a, 2, ph, 3, 'rgba(255,236,190,.55)'); }
      for (const x of [-4.4, -2.6, 2.6, 4.4]) { c.fillStyle = 'rgba(140,92,48,.5)'; c.fillRect(n / 2 + (x - 0.42) * m, 0, 0.84 * m, n); c.fillStyle = 'rgba(96,60,30,.35)'; for (let y = 0; y < n; y += n / 48) c.fillRect(n / 2 + (x - 0.42) * m, y, 0.84 * m, n / 110); }
      for (let i = 0; i < 60; i++) { const sg = rnd() < 0.5 ? -1 : 1, x = n / 2 + sg * (8.5 + rnd() * 3) * m, y = 8 + rnd() * (n - 16), r = 2 + rnd() * 5; c.fillStyle = ['#b98a55', '#a5764a', '#f3ddb0'][(rnd() * 3) | 0]; c.beginPath(); c.ellipse(x, y, r * 1.3, r, 0, 0, TAU); c.fill(); }
      specks(c, n, rnd, 1400, 3, 0.08, 0.2);
    } },
    star: { w: 12, l: 12, world: true, draw(c, n) { // 오아시스 광장: 여덟모 별 타일
      const q = n / 4, rnd = seeded(5); c.fillStyle = '#f3ead2'; c.fillRect(0, 0, n, n);
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const x = (a + 0.5) * q, y = (b + 0.5) * q, odd = (a + b) % 2; c.strokeStyle = '#c9b98e'; c.lineWidth = 2; c.strokeRect(a * q, b * q, q, q);
        star(c, x, y, q * 0.47, q * 0.35, 8, odd ? '#157f8c' : '#1f5fa0'); star(c, x, y, q * 0.4, q * 0.29, 8, '#f6efdb'); star(c, x, y, q * 0.33, q * 0.2, 8, odd ? '#37b9b4' : '#3f8fd0'); star(c, x, y, q * 0.13, q * 0.08, 8, '#f2b33d'); }
      for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { diamond(c, a * q, b * q, q * 0.2, q * 0.2, '#d2603f'); diamond(c, a * q, b * q, q * 0.1, q * 0.1, '#f6efdb'); }
      specks(c, n, rnd, 260, 3, 0.06, 0.12);
    } },
    canal: { w: 24, l: 24, draw(c, n) { // 수로 거리: 벽돌 바구니 무늬 + 양옆의 푸른 물길 타일
      const rnd = seeded(31), m = n / 24, tones = ['#b4654a', '#a85a41', '#c07355', '#b86d52'], K = 24, q = n / K; c.fillStyle = '#7f4030'; c.fillRect(0, 0, n, n);
      for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) for (let e = 0; e < 2; e++) { c.fillStyle = tones[(rnd() * 4) | 0]; if ((a + b) % 2) c.fillRect(a * q + 1, b * q + e * q / 2 + 1, q - 2, q / 2 - 2); else c.fillRect(a * q + e * q / 2 + 1, b * q + 1, q / 2 - 2, q - 2); }
      for (const sg of [-1, 1]) { const x = n / 2 + sg * 6.5 * m; bandV(c, n, x, 1.7 * m, '#f1e6c8'); bandV(c, n, x, 1.15 * m, '#1f86b4'); for (let k = 0; k < 12; k++) { c.fillStyle = k % 2 ? '#48b8d8' : '#8fdcea'; c.fillRect(x - 0.4 * m, (k + 0.2) * n / 12, 0.8 * m, n / 60); } }
      for (let k = 0; k < 4; k++) { const y = (k + 0.5) * n / 4; star(c, n / 2, y, 1.7 * m, 1.1 * m, 8, '#f1e6c8'); star(c, n / 2, y, 1.25 * m, 0.7 * m, 8, '#1f86b4'); star(c, n / 2, y, 0.5 * m, 0.3 * m, 8, '#f2b33d'); }
      specks(c, n, rnd, 700, 3);
    } },
    cistern: { w: 24, l: 24, draw(c, n) { // 지하 저수지: 젖은 돌바닥에 비친 물빛과 등불
      const rnd = seeded(43), m = n / 24; blocks(c, n, rnd, 10, 12, ['#23606a', '#1d545f', '#286b74', '#1a4c57'], '#0f3039', 3);
      for (let i = 0; i < 34; i++) { const y = rnd() * n; wave(c, n, y, 4 + rnd() * 7, 1 + ((rnd() * 3) | 0), rnd() * TAU, 1.5 + rnd() * 2, `rgba(120,238,226,${0.1 + rnd() * 0.2})`); }
      for (const [y, col] of [[n * 0.25, 'rgba(255,205,110,'], [n * 0.75, 'rgba(255,205,110,']]) for (const sg of [-1, 1]) { const x = n / 2 + sg * 5.4 * m, g = c.createRadialGradient(x, y, 2, x, y, 3.6 * m); g.addColorStop(0, col + '.75)'); g.addColorStop(1, col + '0)'); c.fillStyle = g; c.fillRect(x - 4 * m, y - 4 * m, 8 * m, 8 * m); }
      bandV(c, n, n / 2, 0.5 * m, 'rgba(110,235,220,.55)');
    } },
    palace: { w: 24, l: 24, draw(c, n) { // 궁전 길: 크림색 대리석 + 큰 해 모양 무늬 + 자주 · 금색 띠
      const rnd = seeded(53), m = n / 24; blocks(c, n, rnd, 12, 12, ['#efe0bd', '#e7d5ac', '#f4e8cb', '#e3cfa4'], '#c3a873', 2, 0);
      for (const sg of [-1, 1]) { const x = n / 2 + sg * 8.6 * m; bandV(c, n, x, 2 * m, '#f0c04a'); bandV(c, n, x, 1.6 * m, '#7d2440'); for (let k = 0; k < 12; k++) diamond(c, x, (k + 0.5) * n / 12, 0.55 * m, 0.8 * m, '#f0c04a'); }
      const x = n / 2, y = n / 2; star(c, x, y, 5.6 * m, 4.0 * m, 16, '#7d2440'); star(c, x, y, 5.0 * m, 3.2 * m, 16, '#f0c04a'); star(c, x, y, 3.9 * m, 2.6 * m, 16, '#f7eed6', 0.2); star(c, x, y, 3.2 * m, 1.7 * m, 8, '#17808a'); star(c, x, y, 1.4 * m, 0.8 * m, 8, '#f0c04a');
      for (const yy of [0, n]) { diamond(c, x, yy, 2.4 * m, 2.4 * m, '#7d2440'); diamond(c, x, yy, 1.7 * m, 1.7 * m, '#f0c04a'); diamond(c, x, yy, 0.9 * m, 0.9 * m, '#f7eed6'); }
      specks(c, n, rnd, 500, 3, 0.06, 0.12);
    } },
    terrace: { w: 24, l: 24, draw(c, n) { // 난간 길: 흰색 · 하늘색 마름모 타일
      const rnd = seeded(61), m = n / 24, q = n / 8; c.fillStyle = '#eef0e6'; c.fillRect(0, 0, n, n);
      for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) { diamond(c, a * q, b * q, q / 2, q / 2, (a + b) % 2 ? '#8cc4d4' : '#a9d5de'); diamond(c, (a + 0.5) * q, (b + 0.5) * q, q * 0.16, q * 0.16, '#e3a93a'); }
      for (const sg of [-1, 1]) { bandV(c, n, n / 2 + sg * 9 * m, 1.1 * m, '#1f6f9a'); bandV(c, n, n / 2 + sg * 9 * m, 0.35 * m, '#f0d48a'); }
      specks(c, n, rnd, 500, 3, 0.05, 0.12);
    } },
    bridge: { w: 24, l: 16, draw(c, n) { // 끊어진 다리로 달려가는 길: 앞을 가리키는 큰 화살 무늬
      const rnd = seeded(71), m = n / 24; blocks(c, n, rnd, 14, 12, ['#b9a58a', '#ad987c', '#c4b195', '#a48f74'], '#7a674f', 3);
      c.globalAlpha = 0.88; for (const [y0, col] of [[0, '#d2503a'], [n / 2, '#f3dfb4']]) for (const o of [-n, 0, n]) { const y = y0 + o, w = 8 * m, h = n * 0.26, t = n * 0.24; poly(c, [[n / 2 - w, y + h + t], [n / 2, y + t - h * 0.2], [n / 2 + w, y + h + t], [n / 2 + w, y + h], [n / 2, y - h * 0.2], [n / 2 - w, y + h]], col); } c.globalAlpha = 1;
      specks(c, n, rnd, 900, 3, 0.12);
    } },
    rampart: { w: 24, l: 24, draw(c, n) { // 성벽 위: 큰 돌판 + 쇠 띠
      const rnd = seeded(83), m = n / 24; blocks(c, n, rnd, 9, 14, ['#c29a68', '#b58c5b', '#cda676', '#aa8050'], '#76532f', 4);
      for (const sg of [-1, 1]) bandV(c, n, n / 2 + sg * 3.4 * m, 0.5 * m, 'rgba(90,56,28,.5)');
      for (let k = 0; k < 3; k++) { const y = (k + 0.5) * n / 3; c.fillStyle = '#4b3a30'; c.fillRect(0, y - 0.45 * m, n, 0.9 * m); for (let e = 0; e < 16; e++) { c.fillStyle = '#d8b06a'; c.beginPath(); c.arc((e + 0.5) * n / 16, y, 0.18 * m, 0, TAU); c.fill(); } }
      for (const sg of [-1, 1]) { const x = n / 2 + sg * 9.2 * m; bandV(c, n, x, 1.5 * m, '#e2b684'); for (let k = 0; k < 12; k++) diamond(c, x, (k + 0.5) * n / 12, 0.6 * m, 0.8 * m, k % 2 ? '#b23a2c' : '#4b3a30'); }
      star(c, n / 2, n / 3, 3.1 * m, 2.5 * m, 12, '#4b3a30'); star(c, n / 2, n / 3, 2.6 * m, 1.2 * m, 6, '#d8483a'); star(c, n / 2, n / 3, 1.2 * m, 0.6 * m, 6, '#f2c14a');
      specks(c, n, rnd, 900, 3, 0.12);
    } },
    ruin: { w: 24, l: 24, draw(c, n) { // 유적: 금 간 옛 돌판에 모래가 덮임
      const rnd = seeded(97), m = n / 24; blocks(c, n, rnd, 6, 8, ['#cbbf9f', '#bfb18e', '#d6cbad', '#b5a682'], '#8d7c58', 5);
      star(c, n / 2, n / 2, 5.2 * m, 4.6 * m, 24, 'rgba(120,104,70,.5)'); star(c, n / 2, n / 2, 4.4 * m, 3.9 * m, 24, 'rgba(222,212,182,.9)'); star(c, n / 2, n / 2, 3.4 * m, 1.6 * m, 12, 'rgba(60,128,120,.55)'); star(c, n / 2, n / 2, 1.2 * m, 0.9 * m, 12, 'rgba(210,160,70,.8)');
      c.strokeStyle = 'rgba(84,70,44,.75)'; c.lineWidth = 2; for (let i = 0; i < 16; i++) { let x = 30 + rnd() * (n - 60), y = 30 + rnd() * (n - 60); c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 5; k++) { x = Math.max(6, Math.min(n - 6, x + (rnd() - 0.5) * 46)); y = Math.max(6, Math.min(n - 6, y + (rnd() - 0.3) * 40)); c.lineTo(x, y); } c.stroke(); }
      for (let i = 0; i < 15; i++) { const x = rnd() * n, y = 40 + rnd() * (n - 80), r = 18 + rnd() * 34; for (const o of [-n, 0, n]) { c.fillStyle = 'rgba(226,188,120,.62)'; c.beginPath(); c.ellipse(x + o, y, r * 1.5, r * 0.7, 0, 0, TAU); c.fill(); } }
      specks(c, n, rnd, 1000, 3);
    } },
    roofs: { w: 12, l: 24, draw(c, n) { // 지붕 길: 널빤지 + 군데군데 깐 양탄자
      const rnd = seeded(101), t = ['#b98350', '#ad7845', '#c48f5b', '#a26d3d'], rows = 32, h = n / rows; for (let r = 0; r < rows; r++) { c.fillStyle = t[(rnd() * 4) | 0]; c.fillRect(0, r * h, n, h); c.fillStyle = 'rgba(60,34,14,.55)'; c.fillRect(0, r * h, n, 2); const x = rnd() * n; c.fillRect(x, r * h, 3, h); }
      for (const [y, a, b] of [[n * 0.25, '#b23a3a', '#f0d9a8'], [n * 0.75, '#1b7f8a', '#f2b33d']]) { const w = n * 0.3, hh = n * 0.13; c.fillStyle = b; c.fillRect(n / 2 - w, y - hh, 2 * w, 2 * hh); c.fillStyle = a; c.fillRect(n / 2 - w * 0.93, y - hh * 0.86, w * 1.86, hh * 1.72); for (let k = -2; k <= 2; k++) { diamond(c, n / 2 + k * w * 0.36, y, w * 0.16, hh * 0.6, b); diamond(c, n / 2 + k * w * 0.36, y, w * 0.08, hh * 0.3, a); } }
      specks(c, n, rnd, 500, 3);
    } },
    aqua: { w: 12, l: 24, draw(c, n) { // 수도교: 흰 돌 사이로 물길 한 줄
      const rnd = seeded(113), m = n / 12; blocks(c, n, rnd, 8, 24, ['#e6dcc2', '#dccfb0', '#efe6cf', '#d3c5a4'], '#a8976f', 3);
      bandV(c, n, n / 2, 2.5 * m, '#a8976f'); bandV(c, n, n / 2, 2.1 * m, '#2aa3b8'); for (let k = 0; k < 24; k++) { c.fillStyle = k % 3 ? 'rgba(190,244,244,.55)' : 'rgba(20,110,136,.55)'; c.fillRect(n / 2 - (0.4 + rnd() * 0.5) * m, k * n / 24 + rnd() * 8, (0.8 + rnd() * 0.6) * m, 4); }
      specks(c, n, rnd, 500, 3);
    } },
  };

  // ---------- 길 위에 걸친 것 · 그늘 ----------
  // tw.over = [[길 번호(-1 = 본 코스, 0~ = 갈림길), s0, s1, 간격(m), 차례로 거는 것들]] : 'cloth' 줄무늬 차양 · 'flags' 깃발 줄 · 'lamps' 등불 줄 · 'sail' 세모 그늘막
  const overs = (tw) => { const out = []; for (const [k, s0, s1, step, kinds] of tw.over || []) for (let s = s0, n = 0; s <= s1; s += step, n++) out.push({ k, s, kind: kinds[n % kinds.length], n }); return out; };
  function shades(T, tw) {
    const L = []; for (const o of overs(tw)) if (o.kind === 'cloth' || o.kind === 'sail') L.push([o.k, o.s - 3.4, o.s + 3.4, o.kind === 'cloth' ? 0.7 : 0.8]);
    for (const g of tw.gates || []) L.push([g[0], g[1] - 2.2, g[1] + 2.2, 0.66]);
    const c = tw.cistern; if (c) L.push([-1, c[0] - 1, c[1] + 1, 0.74]);
    for (const q of tw.shade || []) L.push(q); // 따로 적은 그늘 [길 번호, s0, s1, 밝기]
    return (k, s) => { let v = 1; for (const q of L) if (q[0] === k && s >= q[1] && s <= q[2]) v = Math.min(v, q[3]); return v; };
  }

  // 먼 도시의 그림자 세 겹 (tw.skyline = 'city'): 네모 집 위의 꺾인 지붕 · 굴뚝 · 첨탑 · 둥근 지붕. 뒤쪽 겹일수록 하늘빛에 묻힘
  function cityLine(tri, S, mix, C, hz) {
    for (const [seed, color, t, base, amp, step] of [[31, '#8d6a86', 0.62, 24, 22, 0.05], [47, '#7c5a70', 0.44, 15, 17, 0.042], [59, '#6a4c58', 0.3, 7, 11, 0.036]]) {
      const r = seeded(seed), q = mix(C(color), hz, t), lo = mix(C(color), hz, Math.min(1, t + 0.3)), four = (a, b, c, d) => { tri(a, b, c, lo, lo, q); tri(a, c, d, lo, q, q); };
      for (let a = 0; a < TAU;) {
        const w = step * (0.6 + r() * 0.8), h = base + r() * amp, a1 = a + w, e = w * 0.16, kind = r(); four(S(a, -14), S(a1, -14), S(a1, h), S(a, h));
        const flat = (x0, x1, y0, x2, x3, y1) => { tri(S(x0, y0), S(x1, y0), S(x3, y1), q, q, q); tri(S(x0, y0), S(x3, y1), S(x2, y1), q, q, q); };
        if (kind < 0.72) { flat(a, a1, h, a + e, a1 - e, h + 6); flat(a + w * 0.7, a + w * 0.8, h, a + w * 0.7, a + w * 0.8, h + 10); }              // 꺾인 지붕 + 굴뚝
        else if (kind < 0.86) { flat(a + w * 0.3, a + w * 0.7, h, a + w * 0.3, a + w * 0.7, h + 14); flat(a + w * 0.26, a + w * 0.74, h + 14, a + w * 0.49, a + w * 0.51, h + 36); } // 첨탑
        else for (let g = 0; g < 8; g++) { const u = (k) => { const b = k / 8 * Math.PI; return S(a + w / 2 - Math.cos(b) * w * 0.46, h + Math.sin(b) * 17); }; tri(S(a + w / 2, h), u(g), u(g + 1), q, q, q); }                                   // 둥근 지붕
        a = a1;
      }
    }
  }

  // ---------- 짓기 ----------
  const PARTS = []; // 다른 파일이 더하는 꾸미기 (function*, quaydeco.js): 아래의 도구 상자(kit)를 받아 같은 통에 그려 넣음
  function* build(ctx) { // (yield: 여기서 쉬었다 가도 됨 — game.js의 worldSteps 참고)
    const { THREE, T, th, world, spinners, vcMat, canvasTex, built, free, hwAt, addCut, lite, land } = ctx, tw = th.town, Track = window.Track, rnd = seeded(4321);
    const memo = {}, C = (h) => { if (Array.isArray(h)) return h; if (!memo[h]) { const c = new THREE.Color(h); memo[h] = [c.r, c.g, c.b]; } return memo[h]; }, dim = (c, f) => { c = C(c); return [c[0] * f, c[1] * f, c[2] * f]; };
    const pick = (a) => a[(rnd() * a.length) | 0];

    // 종류마다 모으는 통 (lit: 햇빛을 받는 큰 것, fine: 사람 · 창문처럼 가까이서만 보이는 것, glow: 등불 · 물처럼 스스로 밝은 것)
    const tub = () => ({ p: [], n: [], c: [] }), FAR = lite ? 60 : 140, bins = { lit: tub(), fine: tub(), glow: tub() };
    // 놓는 자리의 틀: 자기 기준 [왼쪽 a, 위 h, 앞 f]로 그리면 (x, y, z)에 ry로 돌려 세움
    const frame = (x, y, z, ry, kind = 'lit') => {
      const cs = Math.cos(ry), sn = Math.sin(ry), b = bins[kind];
      const pt = (p) => [x + cs * p[0] + sn * p[2], y + p[1], z - sn * p[0] + cs * p[2]];
      const put = (p, n, c) => { b.p.push(x + cs * p[0] + sn * p[2], y + p[1], z - sn * p[0] + cs * p[2]); b.n.push(cs * n[0] + sn * n[2], n[1], -sn * n[0] + cs * n[2]); b.c.push(c[0], c[1], c[2]); };
      const F = {
        x, y, z, ry, pt,
        sub: (a, h, f, turn = 0) => { const q = pt([a, h, f]); return frame(q[0], q[1], q[2], ry + turn, kind); },
        glow: () => frame(x, y, z, ry, 'glow'), fine: () => (kind === 'lit' ? frame(x, y, z, ry, 'fine') : F),
        tri(p, q, r, cp, cq, cr) { const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l]; put(p, n, cp); put(q, n, cq || cp); put(r, n, cr || cp); },
        // 네모 한 장: 바깥에서 봐서 왼아래 · 오른아래 · 오른위 · 왼위 (아래 색 c0, 위 색 c1)
        face(p, q, r, t, c0, c1) { c0 = C(c0); c1 = c1 ? C(c1) : c0; F.tri(p, q, r, c0, c0, c1); F.tri(p, r, t, c0, c1, c1); },
        two(p, q, r, t, c0, c1) { F.face(p, q, r, t, c0, c1); F.face(q, p, t, r, dim(c0, 0.8), c1 && dim(c1, 0.8)); }, // 천 (양면)
        // 상자: 가운데 (a, f), 밑 h0부터 높이 h. 아래쪽을 조금 어둡게 해서 땅에 붙어 보이게 함. o.g 아래 밝기, o.top 윗면 색, o.under 밑면도 그림
        box(a, h0, f, w, h, d, color, o = {}) {
          const c1 = C(color), c0 = dim(color, o.g || 0.76), x0 = a - w / 2, x1 = a + w / 2, z0 = f - d / 2, z1 = f + d / 2, y1 = h0 + h;
          F.face([x0, h0, z1], [x1, h0, z1], [x1, y1, z1], [x0, y1, z1], c0, c1); F.face([x1, h0, z0], [x0, h0, z0], [x0, y1, z0], [x1, y1, z0], c0, c1);
          F.face([x1, h0, z1], [x1, h0, z0], [x1, y1, z0], [x1, y1, z1], c0, c1); F.face([x0, h0, z0], [x0, h0, z1], [x0, y1, z1], [x0, y1, z0], c0, c1);
          F.face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], o.top || color); if (o.under) F.face([x0, h0, z0], [x1, h0, z0], [x1, h0, z1], [x0, h0, z1], dim(color, 0.55));
        },
        // 돌려 만든 것 (기둥 · 둥근 지붕 · 항아리): prof = [[반지름, 높이, 색?], ...] 아래에서 위로
        lathe(a, f, prof, n, color, turn = 0) {
          for (let k = 0; k + 1 < prof.length; k++) {
            const [r0, y0, q0] = prof[k], [r1, y1, q1] = prof[k + 1], c0 = C(q0 || color), c1 = C(q1 || q0 || color), sl = Math.hypot(r1 - r0, y1 - y0) || 1, ny = (r0 - r1) / sl, nr = (y1 - y0) / sl;
            for (let j = 0; j < n; j++) {
              const a0 = turn + j / n * TAU, a1 = turn + (j + 1) / n * TAU, s0 = Math.sin(a0), k0 = Math.cos(a0), s1 = Math.sin(a1), k1 = Math.cos(a1);
              const n0 = [s0 * nr, ny, k0 * nr], n1 = [s1 * nr, ny, k1 * nr], p00 = [a + s0 * r0, y0, f + k0 * r0], p10 = [a + s1 * r0, y0, f + k1 * r0], p01 = [a + s0 * r1, y1, f + k0 * r1], p11 = [a + s1 * r1, y1, f + k1 * r1];
              if (r0 > 0.001) { put(p00, n0, c0); put(p10, n1, c0); if (r1 > 0.001) put(p11, n1, c1); else put(p01, n0, c1); }
              if (r1 > 0.001) { put(p00, n0, c0); put(p11, n1, c1); put(p01, n0, c1); }
            }
          }
        },
        dome(a, h, f, r, tall, n, color, tip = '#f2c14a') { // 끝이 뾰족한 둥근 지붕 + 금색 꼭지
          F.lathe(a, f, [[r, h], [r * 1.06, h + tall * 0.22], [r * 0.96, h + tall * 0.45], [r * 0.62, h + tall * 0.7], [r * 0.2, h + tall * 0.9], [0, h + tall]], n, color);
          if (tip) F.lathe(a, f, [[0.1, h + tall - 0.1], [0.1, h + tall + 0.7], [0.3, h + tall + 0.95], [0, h + tall + 1.6]], 5, tip);
        },
        // 벽에 붙인 뾰족 아치 모양 한 장 (문 · 창 · 벽감). 바닥 가운데 (a, h), 앞을 봄
        arch(a, h, f, w, tall, c0, c1) {
          const x = w / 2, sp = h + tall * 0.6; c0 = C(c0); c1 = c1 ? C(c1) : c0; F.face([a - x, h, f], [a + x, h, f], [a + x, sp, f], [a - x, sp, f], c0, c1);
          const up = [[a + x, sp, f], [a + x * 0.78, h + tall * 0.84, f], [a, h + tall, f], [a - x * 0.78, h + tall * 0.84, f], [a - x, sp, f]]; for (let k = 1; k < 4; k++) F.tri(up[0], up[k], up[k + 1], c1);
        },
        // 가운데가 뾰족 아치로 뚫린 담 (문 · 회랑): 너비 w, 밑 h0 ~ 위 h1, 두께 d, 뚫린 너비 ow · 곧은 높이 sp · 꼭대기 ap. miss: 이 비율(0~1)보다 왼쪽은 무너짐
        gate(h0, h1, w, d, ow, sp, ap, color, o = {}) {
          const M = o.seg || 10, x = ow / 2, z = d / 2, c1 = C(color), c0 = dim(color, 0.76), cs = dim(color, 0.6), Y = (u) => sp + (ap - sp) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 1.7)), 0.62), miss = o.miss || 0, top = (a) => (miss ? h1 - Math.max(0, Math.sin(a * 1.3 + 1) * 0.5 + 0.5) * 1.6 : h1);
          const x0 = -w / 2, x1 = w / 2, slab = (a0, a1, y00, y01) => { if (miss && (a0 + w / 2) / w < miss && (a0 + w / 2) / w > 0.12) return false; const t0 = top(a0), t1 = top(a1); F.face([a0, y00, z], [a1, y01, z], [a1, t1, z], [a0, t0, z], c0, c1); F.face([a1, y01, -z], [a0, y00, -z], [a0, t0, -z], [a1, t1, -z], c0, c1); F.face([a0, t0, z], [a1, t1, z], [a1, t1, -z], [a0, t0, -z], o.top || color); return true; };
          for (const [a, b, sg] of [[x0, -x, 1], [x, x1, -1]]) { slab(a, b, h0, h0); if (sg < 0) F.face([x1, h0, z], [x1, h0, -z], [x1, h1, -z], [x1, h1, z], c0, c1); else F.face([x0, h0, -z], [x0, h0, z], [x0, h1, z], [x0, h1, -z], c0, c1); const e = sg > 0 ? b : a; if (sg > 0) F.face([e, h0, z], [e, h0, -z], [e, sp, -z], [e, sp, z], cs); else F.face([e, h0, -z], [e, h0, z], [e, sp, z], [e, sp, -z], cs); }
          for (let k = 0; k < M; k++) { const u0 = -1 + 2 * k / M, u1 = -1 + 2 * (k + 1) / M, a0 = u0 * x, a1 = u1 * x, y0 = Y(u0), y1 = Y(u1); if (slab(a0, a1, y0, y1)) { F.face([a0, y0, -z], [a1, y1, -z], [a1, y1, z], [a0, y0, z], cs); if (miss) { F.face([a0, y0, -z], [a0, y0, z], [a0, top(a0), z], [a0, top(a0), -z], c0); } } }
        },
      };
      return F;
    };
    const road = (k) => (k < 0 ? T : T.links[k]), o = {};
    const half = (k, s, sg) => { const R = road(k), i = k < 0 ? ((Math.round(s / R.ds) % R.N) + R.N) % R.N : Math.max(0, Math.min(R.N - 1, Math.round(s / R.ds))); return (sg > 0 ? R.hl : R.hr)[i]; };
    const at = (k, s, d) => { const R = road(k); if (k < 0) return Track.posAt(T, s, d); const i = Math.max(0, Math.min(R.N - 1, Math.round(s / R.ds))); return { x: R.xs[i] + R.nx[i] * d, z: R.zs[i] + R.nz[i] * d, y: R.ys[i], yaw: Math.atan2(R.tx[i], R.tz[i]) }; };
    const beside = (k, s, sg, off) => at(k, s, sg * (half(k, s, sg) + off));     // 길 가장자리에서 off만큼 밖
    const look = (yaw, sg) => yaw + (sg > 0 ? -Math.PI / 2 : Math.PI / 2);        // 길 옆에서 길을 바라보는 방향

    // 앞길이 가려지지 않는 높이: 길 위의 눈높이에서 90m 앞까지의 길바닥으로 그은 선에 걸리는 자리는 그 선보다 낮게만 지음 (나무 자리를 정하는 game.js와 같은 생각)
    const rays = [];
    for (const R of [T, ...T.links]) for (let s = 0; s < R.len; s += 8) for (const ahead of [14, 28, 42, 58, 74, 90]) {
      if (ahead === 14) yield;
      if (R !== T && s + ahead > R.len - 1) continue; const h0 = Math.min(10, (R === T ? hwAt(s) : R.half) - 1.5), h1 = Math.max(0, (R === T ? hwAt(s + ahead) : R.half) - 1.5), k = R === T ? -1 : T.links.indexOf(R);
      for (const d0 of [-h0, 0, h0]) { const p = at(k, s, d0); for (const d1 of [-h1, h1]) { const q = at(k, s + ahead, d1); if (Math.abs(q.y - p.y) < 12) rays.push([p.x, p.z, q.x - p.x, q.z - p.z, p.y + 2.6, q.y + 0.4, 1 / ((q.x - p.x) ** 2 + (q.z - p.z) ** 2)]); } }
    }
    const clear = (x, z, r) => { let cap = 1e9; for (const q of rays) { const ax = x - q[0], az = z - q[1], t = Math.max(0, Math.min(1, (ax * q[2] + az * q[3]) * q[6])), ex = ax - q[2] * t, ez = az - q[3] * t; if (ex * ex + ez * ez < r * r) cap = Math.min(cap, q[4] + (q[5] - q[4]) * t); } return cap; };
    const onRoad = (x, z, gap, y = null) => { for (const R of [T, ...T.links]) { Track.locate(R, x, z, null, 0, o, y === null ? undefined : y); if (!o.end && Math.abs(o.d) < Math.max(R.hl[o.i] || R.half, R.hr[o.i] || R.half) + gap && (y === null || Math.abs(Track.yAt(R, o.s) - y) < 5)) return true; } return T.areas.some((A) => !A.C && Track.polyDist(A, x, z, {}) < gap); };

    // 지하 저수지와 궁전 자리는 먼저 비워 둠
    const cis = tw.cistern && (() => { const [s0, s1] = tw.cistern, m = at(-1, (s0 + s1) / 2, 0); for (let s = s0 + 8; s < s1; s += 12) { const p = at(-1, s, 0); built.push([p.x, p.z, 23]); } return { x: m.x, z: m.z, tx: Math.sin(m.yaw), tz: Math.cos(m.yaw), L: (s1 - s0) / 2 }; })();
    const inCis = (x, z) => cis && Math.abs((x - cis.x) * cis.tx + (z - cis.z) * cis.tz) < cis.L + 4 && Math.abs((x - cis.x) * cis.tz - (z - cis.z) * cis.tx) < 24;
    if (tw.castle) built.push([tw.castle[0], tw.castle[1], 26 * tw.castle[3]]);

    yield;
    // ----- 작은 것들 -----
    const wood = '#7a5233', dark = '#3b2a22', gold = '#f2c14a', teal = '#18a0a0', cloth = ['#d8483a', '#f6e6c4', '#18a0a0', '#f2b33d', '#7d3f8c', '#2f6fb8'];
    const jar = (F, a, f, r, c) => F.fine().lathe(a, f, [[r * 0.45, 0], [r, r * 0.95], [r * 0.5, r * 1.95], [r * 0.62, r * 2.3], [0, r * 2.2, dark]], 7, c);
    const person = (F, a, f, turn, n) => { const P = F.fine().sub(a, 0, f, turn), c = cloth[n % 6], s = 0.92 + (n % 5) * 0.05; P.lathe(0, 0, [[0.5 * s, 0, dim(c, 0.7)], [0.38 * s, 0.95 * s], [0.14, 1.4 * s]], 6, c); const k = n % 3 ? '#b9794f' : '#8d5636', t = cloth[(n + 1) % 6]; P.lathe(0, 0, [[0.12, 1.36 * s, k], [0.26, 1.6 * s, k], [0.27, 1.74 * s, k], [0.31, 1.76 * s, t], [0.24, 1.98 * s, t], [0, 2.08 * s, t]], 5, k); if (n % 2) P.box(0, 1.0 * s, 0.05, 1.1 * s, 0.17, 0.17, c); else for (const g of [-1, 1]) P.box(g * 0.4 * s, 1.05 * s, 0.1, 0.16, 0.75 * s, 0.16, c); };
    const palm = (x, y, z, sc, n) => { // 야자수: 휜 줄기 + 늘어진 잎
      const F = frame(x, y, z, n * 1.7), H = 7.2 * sc, tc = ['#a87a4c', '#94683f'], cx = (u) => 0.9 * sc * u * u; for (let k = 0; k < 3; k++) { const u0 = k / 3, u1 = (k + 1) / 3, r0 = (0.42 - 0.18 * u0) * sc, r1 = (0.42 - 0.18 * u1) * sc; for (let j = 0; j < 5; j++) { const a0 = j * TAU / 5, a1 = (j + 1) * TAU / 5, p = (a, u, r) => [cx(u) + Math.sin(a) * r, H * u, Math.cos(a) * r]; F.face(p(a0, u0, r0), p(a1, u0, r0), p(a1, u1, r1), p(a0, u1, r1), tc[(k + j) % 2]); } }
      for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.2, dx = Math.sin(a), dz = Math.cos(a), R = (2.9 + (k % 3) * 0.35) * sc, g = [k % 2 ? '#4f9f4e' : '#3d8a45', k % 2 ? '#79bf58' : '#5fae50'], p = (d, h, s) => [cx(1) + dx * d + dz * s, H + h, dz * d - dx * s], m = [p(R * 0.5, 0.95 * sc, 0.5 * sc), p(R * 0.5, 0.95 * sc, -0.5 * sc)], b = p(0, 0, 0), e = p(R, -(0.5 + (k % 2) * 0.9) * sc, 0); for (const [q0, q1, q2] of [[b, m[0], m[1]], [m[0], e, m[1]]]) { F.tri(q0, q1, q2, C(g[1])); F.tri(q0, q2, q1, C(g[0])); } }
      for (let k = 0; k < 3; k++) F.box(cx(1) + Math.sin(k * 2.1) * 0.35 * sc, H - 0.55 * sc, Math.cos(k * 2.1) * 0.35 * sc, 0.32 * sc, 0.4 * sc, 0.32 * sc, '#b5651d');
    };
    const flag = (F, a, h0, f, tall, c, n = 0) => { F.lathe(a, f, [[0.12, h0], [0.09, h0 + tall]], 5, wood); const y = h0 + tall, w = 2.6, k = Math.sin(n * 2.3) * 0.5; F.two([a, y - 1.3, f], [a + w * 0.55, y - 1.4, f + 0.35 + k], [a + w * 0.55, y - 0.2, f + 0.35 + k], [a, y - 0.1, f], c); F.two([a + w * 0.55, y - 1.4, f + 0.35 + k], [a + w, y - 0.95, f - 0.1 + k], [a + w, y - 0.75, f - 0.1 + k], [a + w * 0.55, y - 0.2, f + 0.35 + k], c); F.lathe(a, f, [[0.2, y], [0, y + 0.45]], 5, gold); };
    const lampPost = (F, a, f, h = 3.4) => { const G = F.glow(); F = F.fine(); F.box(a, 0, f, 0.2, h, 0.2, wood); F.box(a, h, f, 0.7, 0.14, 0.7, wood); G.box(a, h - 0.75, f, 0.42, 0.6, 0.42, '#ffd98a', { g: 1, under: true }); };
    const clutter = (F, a, f, n) => { // 항아리 · 자루 · 상자 · 양탄자 두루마리 더미
      F = F.fine(); const k = n % 5; if (k === 0) { jar(F, a, f, 0.62, '#c8693c'); jar(F, a + 1.2, f + 0.3, 0.45, '#b5562f'); jar(F, a + 0.4, f + 1, 0.36, teal); }
      else if (k === 1) { for (const [x, z, c] of [[0, 0, '#d9b98a'], [0.9, 0.2, '#cfa973'], [0.4, 0.8, '#e3c79c']]) F.lathe(a + x, f + z, [[0.42, 0], [0.5, 0.4], [0.32, 0.85], [0.18, 0.95], [0.26, 1.08]], 6, c); }
      else if (k === 2) { F.box(a, 0, f, 1.1, 1, 1.1, '#a87443', { top: '#c08a55' }); F.box(a + 1.15, 0, f + 0.1, 0.9, 0.8, 0.9, '#96683c', { top: '#b07c4a' }); F.box(a + 0.3, 1, f, 0.8, 0.7, 0.8, '#b98350', { top: '#cc9862' }); }
      else if (k === 3) for (let q = 0; q < 4; q++) F.box(a + (q % 3) * 0.55, q > 2 ? 0.5 : 0, f, 0.5, 0.5, 2.2, cloth[(n + q) % 6]);
      else { F.box(a, 0, f, 2.2, 0.55, 1.1, '#96683c'); for (let q = 0; q < 3; q++) F.lathe(a - 0.7 + q * 0.7, f, [[0.36, 0.5], [0.3, 0.8], [0, 0.98]], 6, ['#e98a2c', '#c93a3a', '#6fa83f', '#efc64a'][(n + q) % 4]); }
    };

    yield;
    // ----- 집 -----
    // 벽 색 · 지붕 색 · 띠 색 (동네마다)
    const PAL = {
      market: { wall: ['#e9bf86', '#dda873', '#f2d3a0', '#d6966a', '#eecfa8', '#cf8a60'], trim: ['#18a0a0', '#d8483a', '#2f6fb8', '#f6e6c4'], roof: ['#18a0a0', '#e9b23c', '#d8604a', '#f6ead0'] },
      canal: { wall: ['#f4ead2', '#e9dcc0', '#cfe3e6', '#f3dcc4', '#dfeaf0'], trim: ['#1f86b4', '#2f6fb8', '#d8603f'], roof: ['#1f86b4', '#3aa6c4', '#f2e2bd'] },
      oasis: { wall: ['#f6ecd6', '#efe0c0', '#f7e2c8', '#e4d2ac'], trim: ['#18a0a0', '#2aa06a', '#e9b23c'], roof: ['#22a7a2', '#f2c14a', '#2f86c0'] },
      palace: { wall: ['#f2e0ba', '#ead2a2', '#f5e8cc'], trim: ['#7d2440', '#e0a93a', '#18a0a0'], roof: ['#7d2440', '#18a0a0', '#e9b23c'] },
      ruin: { wall: ['#cdbf9b', '#c0b08a', '#d8cbaa'], trim: ['#a8966e', '#b9a67c'], roof: ['#a8966e'] },
    };
    const house = (F, w, d, h, n, pal, simple) => { // f+ 쪽이 길을 봄
      const p = PAL[pal], c = p.wall[n % p.wall.length], c2 = p.wall[(n * 3 + 1) % p.wall.length], tr = p.trim[n % p.trim.length], z = d / 2, fl = 3.4;
      F.box(0, -0.2, 0, w, h + 0.2, d, c); F.box(0, h, 0, w + 0.5, 0.55, d + 0.5, c2, { top: dim(c2, 0.92) }); F.box(0, h - 0.75, 0, w + 0.14, 0.4, d + 0.14, tr);
      if (!simple) {
        const S = F.fine(), da = (n % 2 ? 1 : -1) * w * 0.24; S.arch(da, 0, z + 0.05, 1.9, 3.0, dim(tr, 0.7), tr); S.arch(da, 0, z + 0.09, 1.4, 2.6, dark, '#5a3c2a'); // 문
        if (h > 5.4) F.box(0, fl + 0.3, 0, w + 0.1, 0.22, d + 0.1, dim(c, 0.86));
        for (let y = 1.2; y + 1.9 < h - 0.8; y += fl) for (const a of w > 8 ? [-w * 0.32, 0, w * 0.32] : [-w * 0.25, w * 0.25]) { if (y < 2 && Math.abs(a - da) < 1.8) continue; S.arch(a, y - 0.12, z + 0.04, 1.36, 1.95, c2); S.arch(a, y, z + 0.08, 0.96, 1.6, '#39302e', '#6a4a35'); }
        if (n % 3 === 0 && h > 6.4) { const y = fl + 0.9, a = -da; S.box(a, y, z + 0.55, 2.3, 2.3, 1.1, wood, { under: true, top: tr }); for (let k = -1; k <= 1; k++) S.box(a + k * 0.68, y + 0.45, z + 1.12, 0.46, 1.4, 0.06, '#c99a5c'); S.box(a, y + 2.3, z + 0.6, 2.7, 0.18, 1.4, tr, { under: true }); } // 나무 창살 발코니
        if (n % 4 !== 1) { const a = n % 2 ? -w * 0.2 : w * 0.2, q = cloth[(n * 5) % 6], W = Math.min(4.2, w * 0.55), y = 3.35; for (let k = 0; k < 4; k++) { const a0 = a - W / 2 + k * W / 4, a1 = a0 + W / 4; S.two([a0, y - 0.8, z + 1.9], [a1, y - 0.8, z + 1.9], [a1, y, z + 0.05], [a0, y, z + 0.05], k % 2 ? '#f6e6c4' : q); } } // 가게 차양
        for (let k = -1; k <= 1; k++) S.box(k * w * 0.3, h - 1.25, z + 0.3, 0.22, 0.22, 0.7, wood, { under: true });
      }
      const top = h + 0.55, k = n % 7; // 지붕 위
      if (k === 0 || k === 4) { const r = Math.min(w, d) * 0.34; F.lathe(0, 0, [[r * 1.12, top - 0.1], [r * 1.12, top + 0.7]], simple ? 8 : 10, c2); F.dome(0, top + 0.6, 0, r, r * 1.5, simple ? 8 : 10, p.roof[n % p.roof.length], simple ? null : gold); }
      else if (k === 1) { F.box(w * 0.18, top, -d * 0.12, w * 0.56, 2.7, d * 0.6, c2); F.box(w * 0.18, top + 2.7, -d * 0.12, w * 0.56 + 0.4, 0.4, d * 0.6 + 0.4, c); F.arch(w * 0.18, top + 0.7, d * 0.18 + 0.06, 0.9, 1.5, '#39302e'); }
      else if (k === 2) { for (const a of [-1, 1]) for (const f of [-1, 1]) F.box(a * w * 0.36, top, f * d * 0.3, 0.14, 2.1 + (f > 0 ? 0 : 0.5), 0.14, wood); for (let q = 0; q < 4; q++) { const a0 = -w * 0.4 + q * w * 0.2, a1 = a0 + w * 0.2; F.two([a0, top + 2.0, d * 0.36], [a1, top + 2.0, d * 0.36], [a1, top + 2.6, -d * 0.36], [a0, top + 2.6, -d * 0.36], q % 2 ? '#f6e6c4' : cloth[n % 6]); } } // 옥상 그늘막
      else if (k === 3) { const W = 2.2, H = 4.4 + (n % 3); F.box(-w * 0.2, top, -d * 0.1, W, H, W, c); F.box(-w * 0.2, top + H, -d * 0.1, W + 0.5, 0.4, W + 0.5, tr); if (!simple) for (const a of [-0.55, 0.55]) { F.box(-w * 0.2 + a, top + H - 2.4, -d * 0.1, 0.5, 2, W + 0.08, dark); F.box(-w * 0.2, top + H - 2.4, -d * 0.1 + a, W + 0.08, 2, 0.5, dark); } } // 작은 바람탑
      else if (k === 5) { for (const a of [-1, 1]) F.box(a * w * 0.4, top, 0, 0.12, 1.9, 0.12, wood); for (let q = 0; q < 4; q++) F.two([-w * 0.36 + q * w * 0.18, top + 0.5 + (q % 2) * 0.3, 0], [-w * 0.24 + q * w * 0.18, top + 0.5 + (q % 2) * 0.3, 0], [-w * 0.24 + q * w * 0.18, top + 1.75, 0], [-w * 0.36 + q * w * 0.18, top + 1.75, 0], cloth[(n + q) % 6]); } // 빨래
      else { jar(F, -w * 0.25, d * 0.2, 0.5, '#c8693c'); F.box(w * 0.22, top, 0, 1.6, 0.9, 1.2, wood); }
    };
    let hn = 0;
    // tw.houses = [[길 번호, s0, s1, 쪽, 동네, { gap: 길에서 더 떨어뜨림, h: [낮은, 높은] 집 높이, back: 뒷줄 수, up: 길 높이만큼 올려 지음 }]]
    for (const [k, s0, s1, sg, pal, q = {}] of tw.houses || []) for (let row = 0; row <= (lite ? 0 : q.back || 0); row++) for (let s = s0 + row * 3; s < s1;) { // (가벼운 그래픽: 뒷줄 집 없음)
      yield;
      const w = 7.2 + rnd() * 3, d = 6.8 + rnd() * 1.6, [h0, h1] = q.h || [5, 9], off = 2.6 + (q.gap || 0) + d / 2 + rnd() * 1.2 + row * 10.5, p = beside(k, s + w / 2, sg, off); s += w + (row ? 2.5 + rnd() * 3 : 0.5 + rnd() * 1.1);
      let h = h0 + rnd() * (h1 - h0) + row * 3.2 + (q.up ? p.y : 0); const r = Math.hypot(w, d) * 0.5, cap = clear(p.x, p.z, r); if (cap < h + 3) h = cap - 3; if (h < 3.6 || !free(p.x, p.z, d / 2 + 1.2)) { rnd(); continue; }
      house(frame(p.x, 0, p.z, look(p.yaw, sg)), w, d, h, hn++, pal, row > 0); built.push([p.x, p.z, r]);
    }

    // 길에서 떨어진 동네: tw.blocks = [[x0, x1, z0, z1, 동네, 낮은 높이, 높은 높이]] 빈 곳을 바둑판으로 채움 (멀리 보이는 것이라 간단하게)
    for (const [x0, x1, z0, z1, pal, h0, h1] of tw.blocks || []) for (let x = x0; x < x1; x += 12.5) for (let z = z0; z < z1; z += 12.5) {
      yield;
      const px = x + rnd() * 3, pz = z + rnd() * 3, w = 7.5 + rnd() * 3, d = 7.5 + rnd() * 2.5, r = Math.hypot(w, d) * 0.5, cap = clear(px, pz, r); let h = h0 + rnd() * (h1 - h0); if (cap < h + 3) h = cap - 3; if (h < 3.4 || !free(px, pz, r + 0.4)) continue; house(frame(px, 0, pz, ((rnd() * 4) | 0) * Math.PI / 2), w, d, h, hn++, pal, true); built.push([px, pz, r]);
    }

    yield;
    // ----- 길 위에 걸친 것 -----
    for (const { k, s, kind, n } of overs(tw)) {
      const hl = half(k, s, 1) + 1.3, hr = half(k, s, -1) + 1.3, c = at(k, s, 0), F = frame(c.x, c.y, c.z, c.yaw), mid = (hl - hr) / 2, G = (hl + hr) / 2, H = k < 0 ? 8.6 : 7.4, legsOn = [-1, 1].some((u) => { const q = F.pt([mid + u * (G + 0.4), 0, 0]); return onRoad(q[0], q[2], 0.4, c.y); }), dip = k < 0 ? 1.7 : 0.9, y = (u) => H - dip * (1 - u * u), A = (u) => mid + u * G; if (legsOn) continue;
      if (kind === 'cloth') { const c0 = cloth[[0, 2, 3, 4][n % 4]], M = Math.max(6, Math.round(G / 2) * 2), L = 3.2; for (const f of [-L, L]) for (const u of [-1, 1]) F.box(A(u), 0, f, 0.34, H + 0.2, 0.34, wood); for (let g = 0; g < M; g++) { const u0 = -1 + 2 * g / M, u1 = u0 + 2 / M; F.two([A(u0), y(u0), -L], [A(u1), y(u1), -L], [A(u1), y(u1), L], [A(u0), y(u0), L], g % 2 ? '#f6e6c4' : c0); for (const f of [-L, L]) F.two([A(u0), y(u0) - 0.7, f], [A(u1), y(u1) - 0.7, f], [A(u1), y(u1), f], [A(u0), y(u0), f], g % 2 ? c0 : '#f6e6c4'); } }
      else if (kind === 'sail') { const L = 4, c0 = cloth[[3, 2, 0][n % 3]]; for (const [u, f] of [[-1, -L], [-1, L], [1, 0]].map(([u, f]) => (n % 2 ? [-u, f] : [u, f]))) F.box(A(u), 0, f, 0.4, H + 0.6, 0.4, wood); const e = n % 2 ? 1 : -1, M = 6; for (let g = 0; g < M; g++) { const t0 = g / M, t1 = (g + 1) / M, q = (t, f) => [A(e * (1 - 2 * t)), H + 0.4 - Math.sin(t * Math.PI) * 1.6, f * L * (1 - t)]; F.two(q(t0, -e), q(t1, -e), q(t1, e), q(t0, e), g % 2 ? '#f6e6c4' : c0); } }
      else { for (const u of [-1, 1]) F.box(A(u), 0, 0, 0.34, H + 0.3, 0.34, wood); const M = Math.max(8, Math.round(G * 0.9)), Q = kind === 'lamps' ? F.glow() : null;
        for (let g = 0; g < M; g++) { const u0 = -1 + 2 * g / M, u1 = u0 + 2 / M, um = (u0 + u1) / 2; F.two([A(u0), y(u0) - 0.07, 0], [A(u1), y(u1) - 0.07, 0], [A(u1), y(u1), 0], [A(u0), y(u0), 0], dark); if (Q) Q.lathe(A(um), 0, [[0, y(um) - 1.05], [0.34, y(um) - 0.8], [0.34, y(um) - 0.45], [0, y(um) - 0.15]], 6, ['#ffd27a', '#ff9f5a', '#8fe8dc'][g % 3]); else { const q0 = [A(u0), y(u0), 0], q1 = [A(u1), y(u1), 0], q2 = [A(um), y(um) - 1.4, 0.15], c0 = C(cloth[(g + n) % 6]); F.tri(q0, q2, q1, c0); F.tri(q0, q1, q2, dim(c0, 0.8)); } } }
    }
    // 문: tw.gates = [[길 번호, s, 모양, 이름판]] : 'city' 성문 · 'palace' 궁전 문 · 'ruin' 무너진 아치 · 'rock' 바위 아치
    const signs = {}, sign = (text, bg, fg) => signs[text] || (signs[text] = canvasTex(512, 128, (c) => { c.fillStyle = bg; c.fillRect(0, 0, 512, 128); c.strokeStyle = '#f2c14a'; c.lineWidth = 10; c.strokeRect(8, 8, 496, 112); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; let px = 84; do { c.font = '900 ' + px + 'px sans-serif'; px -= 3; } while (c.measureText(text).width > 440 && px > 24); c.fillText(text, 256, 68); }));
    const plate = (F, a, h, f, text, bg, turn, w = 11) => { const q = F.pt([a, h, f]), m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: sign(text, bg, '#fff6df') })); m.position.set(q[0], q[1], q[2]); m.rotation.y = F.ry + turn; m.name = 'props'; world.add(m); };
    for (const [k, s, style, text] of tw.gates || []) {
      const hl = half(k, s, 1), hr = half(k, s, -1), c = at(k, s, (hl - hr) / 2), F = frame(c.x, c.y, c.z, c.yaw), ow = hl + hr + 4.4, dn = -Math.max(0.2, c.y); let sy = 11.4, sz = 2.3; if ([-1, 1].some((a) => { const q = F.pt([a * (ow / 2 + 2.4), 0, 0]); return onRoad(q[0], q[2], 1.6); })) continue; // (다리가 다른 길 위에 서게 되면 안 세움)
      if (style === 'city') { F.gate(dn, 13.2, ow + 9, 4.4, ow, 7.2, 10.4, '#dca873', { top: '#efcf9c' }); for (const a of [-1, 1]) { const x = a * (ow / 2 + 4.6); F.lathe(x, 0, [[3.3, dn, '#b98253'], [3.0, 8, '#dca873'], [3.0, 15.4], [3.5, 15.8, '#efcf9c'], [3.5, 17]], 12, '#dca873'); F.lathe(x, 0, [[3.05, 11.2], [3.05, 12.2]], 12, teal); F.dome(x, 17, 0, 2.7, 4.4, 12, a > 0 ? teal : '#d8604a'); for (const t of [0.4, -0.4, 2.74, 3.54]) { const g = F.sub(x, 0, 0, t); g.arch(0, 6, 3.02, 0.9, 2.2, dark); g.arch(0, 12.6, 3.02, 0.9, 2, dark); } }
        for (let g = 0; g < 9; g++) F.box(-(ow / 2) + (g + 0.5) * ow / 9, 13.2, 0, ow / 16, 1.1, 4.4, '#efcf9c'); for (const z of [2.24, -2.24]) F.box(0, 12.2, z, ow + 2, 0.5, 0.1, teal); }
      else if (style === 'palace') { F.gate(dn, 12.6, ow + 6, 3.2, ow, 6.8, 10.2, '#f2e0ba', { top: '#e0a93a' }); for (const a of [-1, 1]) { const x = a * (ow / 2 + 2.4); F.box(x, dn, 0, 4, 15.4 - dn, 4, '#ead2a2', { top: '#e0a93a' }); F.box(x, 14.2, 0, 4.4, 0.6, 4.4, '#7d2440'); F.dome(x, 15.4, 0, 1.9, 3.4, 10, '#7d2440'); for (const z of [2.03, -2.03]) { const g = F.sub(x, 0, z, z > 0 ? 0 : Math.PI); g.arch(0, 2, 0, 1.8, 4.6, '#7d2440'); g.arch(0, 8, 0, 1.8, 4.2, teal); } for (const z of [1, -1]) { const g = F.sub(x + z * 2.03, 0, 0, z * Math.PI / 2); g.arch(0, 2, 0, 1.8, 4.6, '#7d2440'); g.arch(0, 8, 0, 1.8, 4.2, teal); } } F.dome(0, 12.6, 0, 2.6, 4.2, 12, gold); for (const z of [1.64, -1.64]) F.box(0, 11.1, z, ow + 1, 0.4, 0.1, '#7d2440'); }
      else if (style === 'ruin') { F.gate(dn, 11.4, ow + 7, 3, ow, 6.6, 9.6, '#cdbf9b', { top: '#e0d4b4', miss: 0.62, seg: 14 }); for (const a of [-1, 1]) F.box(a * (ow / 2 + 1.8), dn, 0, 4.2, 5.4 - dn, 3.8, '#c0b08a', { top: '#e2c48c' }); sy = 0; }
      else if (style === 'rock') { const M = 12, st = ['#b5613a', '#c97a4a', '#dc9a63', '#c06a40']; for (let g = 0; g < M; g++) { const a0 = Math.PI * g / M, a1 = Math.PI * (g + 1) / M, w0 = 3.6 + Math.sin(g * 2.1) * 0.9, w1 = 3.6 + Math.sin((g + 1) * 2.1) * 0.9, R = ow / 2 + 1.4, q = (a, r, f) => [-Math.cos(a) * r, dn + Math.sin(a) * r * 0.86 + (a > 0 && a < Math.PI ? 1.6 : 0), f], c0 = st[g % 4], c1 = st[(g + 1) % 4];
        F.face(q(a0, R, w0), q(a1, R, w1), q(a1, R + w1, w1 * 0.7), q(a0, R + w0, w0 * 0.7), c0, c1); F.face(q(a1, R, -w1), q(a0, R, -w0), q(a0, R + w0, -w0 * 0.7), q(a1, R + w1, -w1 * 0.7), c0, c1); F.face(q(a0, R + w0, w0 * 0.7), q(a1, R + w1, w1 * 0.7), q(a1, R + w1, -w1 * 0.7), q(a0, R + w0, -w0 * 0.7), '#e2a970'); F.face(q(a0, R, -w0), q(a1, R, -w1), q(a1, R, w1), q(a0, R, w0), '#8f4a2c'); } sy = 0; }
      if (text && sy) for (const z of [-1, 1]) plate(F, 0, sy - (style === 'city' ? 0.2 : 0.8), z * sz, text, style === 'city' ? '#157f8c' : '#7d2440', z < 0 ? Math.PI : 0);
    }

    yield;
    // ----- 길가 -----
    // 좌판: tw.stalls = [[s0, s1, 쪽]] 천막 아래 탁자와 색색의 물건, 사이사이 손님
    for (const [s0, s1, sg] of tw.stalls || []) for (let s = s0, n = 0; s < s1; s += 6.6, n++) {
      const p = beside(-1, s, sg, 2.5); if (onRoad(p.x, p.z, 1.2)) continue; const F = frame(p.x, p.y, p.z, look(p.yaw, sg), 'fine'), c = cloth[(n * 5) % 6];
      F.box(0, 0, 0, 4.2, 1, 1.5, wood, { top: '#96683c' }); for (let g = 0; g < 5; g++) F.lathe(-1.6 + g * 0.8, 0.1, [[0.38, 0.98], [0.3, 1.28], [0, 1.45]], 5, ['#f28c28', '#c93a3a', '#6fa83f', '#efc64a', '#8e4a9e'][(g + n) % 5]);
      for (const a of [-2.2, 2.2]) { F.box(a, 0, -0.9, 0.15, 3.5, 0.15, wood); F.box(a, 0, 0.9, 0.15, 2.9, 0.15, wood); } for (let g = 0; g < 5; g++) { const a0 = -2.4 + g * 0.96, a1 = a0 + 0.96, q = g % 2 ? '#f6e6c4' : c; F.two([a0, 2.85, 1.2], [a1, 2.85, 1.2], [a1, 3.55, -1.1], [a0, 3.55, -1.1], q); F.two([a0, 2.5, 1.2], [a1, 2.5, 1.2], [a1, 2.85, 1.2], [a0, 2.85, 1.2], g % 2 ? c : '#f6e6c4'); }
      person(F, 0.4, -0.9, 0, n * 7 + 3); if (n % 2) clutter(F, 3.3, -0.2, n);
    }
    // tw.crowd = [[길 번호, s0, s1, 쪽, 간격]] 구경하는 사람들 + 짐 더미 + 등불 기둥
    for (const [k, s0, s1, sg, step] of lite ? [] : tw.crowd || []) for (let s = s0, n = 0; s < s1; s += step * (0.7 + rnd() * 0.6), n++) {
      const p = beside(k, s, sg, 1.8 + rnd() * 0.9); if (onRoad(p.x, p.z, 0.9, p.y) || p.y > 1.2) continue; const F = frame(p.x, p.y, p.z, look(p.yaw, sg));
      if (n % 4 === 3) lampPost(F, 0, 0.1); else if (n % 4 === 1) clutter(F, -0.6, -0.6, (n * 3) | 0); else for (let g = 0; g < 1 + (n % 3); g++) person(F, g * 0.95 - 0.5, -0.3 * (g % 2), (rnd() - 0.5) * 1.2, n * 3 + g);
    }
    // 깃대: tw.flags = [[길 번호, s0, s1, 쪽, 간격, 길 끝에서 거리]]
    for (const [k, s0, s1, sg, step, off = 1.4] of tw.flags || []) for (let s = s0, n = 0; s < s1; s += step, n++) { const p = beside(k, s, sg, off); if (onRoad(p.x, p.z, 0.4, p.y)) continue; const F = frame(p.x, 0, p.z, p.yaw + Math.PI / 2); if (p.y > 0.3) F.box(0, 0, 0, 0.5, p.y + 0.9, 0.5, '#c9a070'); flag(F, 0, p.y, 0, 6.4, cloth[(n * 2 + (sg > 0 ? 0 : 3)) % 6], n); }

    // 바람탑: 네모난 흙탑 꼭대기의 세로 바람구멍 + 타일 띠 + 도는 바람개비. tw.towers = [[s, 길 끝에서 거리(+ 왼쪽), 크기]]
    const vanes = new Map(), vane = (big) => { if (!vanes.has(big)) { const F = frame(0, 0, 0, 0), b0 = bins.lit, { p, n, c } = bins.lit = tub(), G = frame(0, 0, 0, 0), R = big; for (let k = 0; k < 8; k++) { const a = k * TAU / 8, dx = Math.cos(a), dy = Math.sin(a), q = (r, w, z) => [dx * r - dy * w, dy * r + dx * w, z]; G.two(q(R * 0.12, -R * 0.03, 0), q(R, -R * 0.06, 0.12 * R), q(R, R * 0.24, -0.1 * R), q(R * 0.12, R * 0.1, 0), cloth[(k * 5) % 6]); } G.lathe(0, 0, [[0, -0.01]], 6, gold); G.box(0, -R * 0.09, 0, R * 0.18, R * 0.18, R * 0.24, gold, { under: true }); bins.lit = b0; void F; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); vanes.set(big, g); } return vanes.get(big); };
    const spin = (F, a, h, f, R, w) => { const q = F.pt([a, h, f]), m = new THREE.Mesh(vane(R), vcMat); m.position.set(q[0], q[1], q[2]); m.rotation.order = 'YXZ'; m.rotation.y = F.ry; m.userData.w = w; m.name = 'vane'; world.add(m); spinners.push(m); };
    const windTower = (F, y0, W, H, c, tr) => { F.box(0, -0.2, 0, W + 1, y0 + 3, W + 1, dim(c, 0.92), { top: c }); F.box(0, 0, 0, W, H, W, c); for (const [h, t] of [[H - 6.2, 0.6], [H - 0.6, 0.9]]) F.box(0, h, 0, W + 0.4, t, W + 0.4, tr); F.box(0, H + 0.3, 0, W * 0.8, 0.7, W * 0.8, gold); for (const g of [-0.3, 0, 0.3]) { F.box(g * W, H - 5.2, 0, W * 0.16, 4.2, W + 0.1, dark); F.box(0, H - 5.2, g * W, W + 0.1, 4.2, W * 0.16, dark); } for (const h of [H - 7.4, H - 10]) for (const g of [-0.28, 0.28]) { F.box(g * W, h, 0, 0.24, 0.24, W + 1.8, wood, { under: true }); F.box(0, h, g * W, W + 1.8, 0.24, 0.24, wood, { under: true }); } for (let k = 0; k < 4; k++) { const S = F.sub(0, 0, 0, k * TAU / 4); S.arch(0, y0 + 4, W / 2 + 0.05, 1.3, 2.6, '#39302e'); } };
    for (const [s, off, k = 1] of tw.towers || []) { const sg = off > 0 ? 1 : -1, p = beside(-1, s, sg, Math.abs(off)); if (onRoad(p.x, p.z, 2.6)) continue; const F = frame(p.x, 0, p.z, p.yaw), W = 4.4 * k, H = p.y + 15 * k + (Math.round(s) % 3) * 1.4; windTower(F, Math.max(0, p.y - 1), W, H, PAL.market.wall[Math.round(s) % 6], [teal, '#d8483a', '#2f6fb8'][Math.round(s) % 3]); spin(F, 0, H - 8, -W / 2 - 1.1, 3 * k, Math.round(s) % 2 ? 2.4 : -2); built.push([p.x, p.z, 3.4 * k]); }

    // 높은 길의 옆벽: 뾰족 아치 벽감을 줄지어 붙임 (땅에서 봤을 때 밋밋한 벽이 아니라 아케이드로 보임). tw.arcade = [[길 번호, s0, s1, 쪽, 아치 색, 테두리 색]]
    for (const [k, s0, s1, sg, c0, c1] of tw.arcade || []) for (let s = s0; s < s1; s += 6.4) {
      const p = beside(k, s, sg, 0.66), g = beside(k, s, sg, 2.2); if (p.y < 3.2 || onRoad(g.x, g.z, -0.4, 0.5) || inCis(p.x, p.z)) continue; const F = frame(p.x, 0, p.z, look(p.yaw, sg) + Math.PI), H = p.y - 0.9;
      F.arch(0, 0, 0.05, 5, H, c1); F.arch(0, 0, 0.1, 4.1, H - 0.6, c0, dim(c0, 1.5)); F.box(3.2, 0, 0.2, 0.9, p.y + 1.15, 0.6, c1);
    }
    // 성벽 톱니: tw.merlons = [[길 번호, s0, s1, 쪽]]
    for (const [k, s0, s1, sg] of tw.merlons || []) for (let s = s0; s < s1; s += 2.6) { const R = road(k), i = Math.round(s / R.ds); if (R.cl && (R.cl[((i % R.N) + R.N) % R.N] & (sg > 0 ? 1 : 2))) continue; const p = beside(k, s, sg, 1.2); if (onRoad(p.x, p.z, 0.2, p.y)) continue; const F = frame(p.x, p.y, p.z, p.yaw); F.box(0, -0.4, 0, 1.2, 1.2, 2.62, '#c08e5c', { top: '#e2b684' }); F.box(0, 0.8, 0, 1.0, 1.35, 1.4, '#d3a06c', { top: '#efcf9c' }); }
    // 성벽 망루: tw.forts = [[s, 길 끝에서 거리(+ 왼쪽)]]
    for (const [s, off] of tw.forts || []) { const sg = off > 0 ? 1 : -1, p = beside(-1, s, sg, Math.abs(off)), F = frame(p.x, 0, p.z, p.yaw), y = p.y; if (onRoad(p.x, p.z, 3.4)) continue; F.lathe(0, 0, [[5, 0, '#a87849'], [4.2, y, '#cf9c66'], [4.2, y + 7.4], [5, y + 8.2, '#e2b684'], [5, y + 9.4], [4.4, y + 9.4, '#8f6238'], [0, y + 9.5, '#8f6238']], 12, '#cf9c66'); for (let g = 0; g < 8; g++) { const S = F.sub(0, y, 0, g * TAU / 8); S.box(0, 9.4, 4.6, 1.6, 1.2, 0.7, '#e2b684'); if (g % 2) S.arch(0, 3, 4.26, 0.8, 2.2, dark); } F.lathe(0, 0, [[4.24, y + 5.9], [4.24, y + 6.6]], 12, '#d8483a'); for (let g = 0; g < 4; g++) F.box(Math.sin(g * TAU / 4 + 0.78) * 2.6, y + 9.4, Math.cos(g * TAU / 4 + 0.78) * 2.6, 0.3, 2.8, 0.3, wood); F.lathe(0, 0, [[4.4, y + 12, '#9c3427'], [0, y + 15.4]], 10, '#d8483a'); flag(F, 0, y + 15, 0, 4, gold, s); built.push([p.x, p.z, 5.4]); }

    yield;
    // ----- 사막 -----
    const strata = ['#a9532f', '#c46d40', '#dd9660', '#b9613a', '#e2a974', '#c97747'];
    // 바위산: tw.mesas = [[x, z, 반지름, 높이]] 층층이 색이 다른 납작한 바위산 (멀리서도 보이는 배경)
    for (const [x, z, r, h] of tw.mesas || []) { const F = frame(x, -0.5, z, x * 0.31 + z), n = 11, L = 6, R = []; for (let k = 0; k <= L; k++) { const q = []; for (let j = 0; j < n; j++) q.push(r * (1.18 - 0.42 * (k / L)) * (k % 2 ? 1 : 0.93) * (0.82 + 0.3 * Math.abs(Math.sin(j * 1.9 + x)) + 0.05 * Math.sin(j * 5 + k))); R.push(q); }
      const P = (k, j) => { const a = (j % n) / n * TAU, q = R[k][j % n]; return [Math.sin(a) * q, h * Math.pow(k / L, 0.9), Math.cos(a) * q]; }; for (let k = 0; k < L; k++) for (let j = 0; j < n; j++) F.face(P(k, j), P(k, j + 1), P(k + 1, j + 1), P(k + 1, j), dim(strata[k % 6], 0.86 + 0.1 * (j % 3)), strata[(k + 1) % 6]); for (let j = 0; j < n; j++) F.tri([0, h * 1.03, 0], P(L, j), P(L, j + 1), C('#ecc08a')); built.push([x, z, r * 1.1]); }
    // 모래 언덕: tw.dunes = [[x, z, 반지름, 높이]] 한쪽은 완만하고 한쪽은 가파른 초승달 등줄기
    for (const [x, z, r, h] of tw.dunes || []) { const F = frame(x, -0.1, z, x * 0.13 + 0.6), N = 14, M = 6, H = (u, v) => { const e = u * u + v * v; if (e >= 1) return 0; const w = v + 0.28 * (1 - u * u) - 0.2; return h * Math.pow(1 - e, 0.9) * (w > 0 ? 1 - w * 0.75 : 1 + w * 0.35); }, P = (i, j) => { const a = i / N * TAU, q = j / M, u = Math.sin(a) * q, v = Math.cos(a) * q; return [u * r, H(u, v), v * r * 0.72]; }, K = (p) => { const t = Math.min(1, p[1] / h); return [0.72 + 0.16 * t, 0.46 + 0.17 * t, 0.17 + 0.13 * t]; };
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); F.tri(d, c, b, K(d), K(c), K(b)); if (j) F.tri(d, b, a, K(d), K(b), K(a)); } built.push([x, z, r * 0.8]); }
    // 천막 마을: tw.camps = [[x, z, 방향]] 줄무늬 천막 · 모닥불 · 낙타
    const camel = (F, a, f, turn, n) => { const c = n % 2 ? '#c08a50' : '#d3a066', K = F.sub(a, 0, f, turn); for (const x of [-0.32, 0.32]) for (const z of [-0.8, 0.8]) K.box(x, 0, z, 0.2, 1.5, 0.22, c); K.box(0, 1.35, 0, 0.95, 0.9, 2.3, c, { under: true }); K.lathe(0, -0.1, [[0.55, 2.1], [0.4, 2.7], [0, 2.95]], 6, dim(c, 0.92)); K.box(0, 1.9, 1.35, 0.36, 1.5, 0.4, c); K.box(0, 3.1, 1.65, 0.42, 0.45, 0.95, c, { under: true }); K.box(0, 2.05, -0.1, 1.05, 0.5, 1.1, cloth[n % 6]); };
    for (const [x, z, ry] of tw.camps || []) { const F = frame(x, 0, z, ry); [[0, 0, 5], [-9, 3, 3.8], [8.5, 2.5, 4.2]].forEach(([a, f, r], n) => { const c = cloth[[0, 2, 3][n]], M = 12; for (let k = 0; k < M; k++) { const a0 = k / M * TAU, a1 = (k + 1) / M * TAU, q = (t, h, e) => [a + Math.sin(t) * e, h, f + Math.cos(t) * e], q0 = k % 2 ? '#f6e6c4' : c; if (k) F.two(q(a0, 0, r), q(a1, 0, r), q(a1, 2.3, r), q(a0, 2.3, r), dim(q0, 0.85), q0); F.two(q(a0, 2.2, r * 1.12), q(a1, 2.2, r * 1.12), q(a1, r * 1.15, 0.12), q(a0, r * 1.15, 0.12), q0); } flag(F, a, r * 1.1, f, 2, c, n); });
      F.lathe(1, 8, [[0.9, 0, '#6b5a4a'], [0.7, 0.3, '#6b5a4a'], [0, 0.32, dark]], 7, '#6b5a4a'); F.glow().lathe(1, 8, [[0.5, 0.25, '#ff7a2a'], [0.3, 0.9, '#ffb53a'], [0, 1.5, '#ffe9a0']], 6, '#ffb53a'); for (let k = 0; k < 4; k++) person(F, 1 + Math.sin(k * 1.4) * 2.4, 8 + Math.cos(k * 1.4) * 2.4, k * 1.4 + Math.PI, k * 5 + 1); camel(F, -5, 9, 0.6, 0); camel(F, 6.5, 9.5, -0.9, 1); camel(F, 9, 11, -1.4, 2); clutter(F, 4, 4.8, 2); clutter(F, -4.5, 5, 1); built.push([x, z, 14]); }
    // 바람 돛대: tw.masts = [[길 번호, s0, s1, 쪽, 간격]] 높은 장대 끝에 길게 날리는 천
    for (const [k, s0, s1, sg, step] of tw.masts || []) for (let s = s0, n = 0; s < s1; s += step, n++) { const p = beside(k, s, sg, 2.6), F = frame(p.x, 0, p.z, p.yaw), y = p.y, c = cloth[[0, 3, 2, 4][n % 4]]; if (onRoad(p.x, p.z, 1, p.y)) continue; F.lathe(0, 0, [[0.34, 0], [0.16, y + 11]], 6, wood); F.lathe(0, 0, [[0.4, y + 11], [0, y + 12]], 6, gold); for (let g = 0; g < 6; g++) { const q = (t, h) => [sg * (0.2 + t * 6.6), y + 10.6 - h - t * 1.3 + Math.sin(t * 7 + n) * 0.45, Math.sin(t * 8 + n) * 0.9], t0 = g / 6, t1 = (g + 1) / 6; F.two(q(t0, 2.4 * (1 - t0 * 0.7)), q(t1, 2.4 * (1 - t1 * 0.7)), q(t1, 0), q(t0, 0), g % 2 ? '#f6e6c4' : c); } }
    // 선인장 · 마른 바위: tw.scrub = [[길 번호, s0, s1, 간격]] 양쪽 길가
    for (const [k, s0, s1, step] of tw.scrub || []) for (let s = s0, n = 0; s < s1; s += step, n++) { const sg = n % 2 ? 1 : -1, p = beside(k, s + rnd() * 3, sg, 2.4 + rnd() * 5); if (!free(p.x, p.z, 1.4)) continue; const F = frame(p.x, 0, p.z, rnd() * 6), t = 0.8 + rnd() * 0.7; if (n % 3) { F.lathe(0, 0, [[1.3 * t, -0.1, strata[n % 6]], [1.1 * t, 0.8 * t], [0.6 * t, 1.5 * t], [0, 1.7 * t]], 6, strata[(n + 2) % 6]); F.lathe(1.4 * t, 0.5, [[0.7 * t, -0.1], [0.4 * t, 0.6 * t], [0, 0.8 * t]], 5, strata[(n + 1) % 6]); } else { const g = '#4d8f52', g2 = '#6aa95f'; F.lathe(0, 0, [[0.42, 0], [0.46, 2 * t], [0.3, 3.2 * t], [0, 3.5 * t]], 7, g); for (const e of [-1, 1]) { F.box(e * 0.75, (1.1 + (e > 0) * 0.4) * t, 0, 0.9, 0.36, 0.36, g, { under: true }); F.lathe(e * 1.1, 0, [[0.26, (1.1 + (e > 0) * 0.4) * t], [0.26, (2.2 + (e > 0) * 0.5) * t], [0, (2.5 + (e > 0) * 0.5) * t]], 6, g2); } F.lathe(0, 0, [[0.2, 3.4 * t], [0, 3.8 * t]], 5, '#e8527a'); } built.push([p.x, p.z, 1.4]); }

    yield;
    // ----- 유적 -----
    // tw.columns = [[길 번호, s0, s1, 쪽, 간격, 길 끝에서 거리]] 부러진 기둥 줄. 가끔 이웃 기둥과 들보로 이어짐
    const column = (F, h, broken, c = '#d6c9a4') => { F.box(0, 0, 0, 2.5, 0.7, 2.5, dim(c, 0.9), { top: c }); F.lathe(0, 0, [[0.98, 0.7], [0.86, h]], 10, c); for (const y of [2.6, 5.2, 7.8]) if (y < h - 0.6) F.lathe(0, 0, [[0.97, y], [0.97, y + 0.14]], 10, dim(c, 0.72)); if (broken) F.lathe(0, 0, [[0.86, h], [0.5, h + 0.5], [0, h + 0.2]], 7, dim(c, 0.85)); else { F.lathe(0, 0, [[0.86, h], [1.35, h + 0.8]], 10, c); F.box(0, h + 0.8, 0, 2.7, 0.6, 2.7, c); } };
    for (const [k, s0, s1, sg, step, off = 3] of tw.columns || []) { let last = null; for (let s = s0, n = 0; s < s1; s += step, n++) { const p = beside(k, s, sg, off); if (onRoad(p.x, p.z, 1.2)) { last = null; continue; } const F = frame(p.x, 0, p.z, p.yaw), whole = n % 4 < 2, h = whole ? 8.4 : 2.4 + rnd() * 4; column(F, h, !whole); if (whole && last && n % 4 === 1) { const m = beside(k, s - step / 2, sg, off); frame(m.x, 0, m.z, m.yaw).box(0, h + 1.4, 0, 2.4, 1.3, step + 2.4, '#cdbf9b', { under: true, top: '#e2c48c' }); } if (!whole) { const g = F.sub(-sg * 0 + 1.6 * sg, 0.7, 1.6, rnd() * 3); for (let e = 0; e < 8; e++) { const a0 = e * TAU / 8, a1 = (e + 1) * TAU / 8, q = (a, z) => [Math.cos(a) * 0.86, Math.sin(a) * 0.86, z]; g.face(q(a0, 1.5), q(a1, 1.5), q(a1, -1.5), q(a0, -1.5), '#cdbf9b'); g.tri([0, 0, 1.5], q(a0, 1.5), q(a1, 1.5), C('#e0d4b4')); g.tri([0, 0, -1.5], q(a1, -1.5), q(a0, -1.5), C('#b9a67c')); } } last = p; built.push([p.x, p.z, 1.8]); } }
    // 오벨리스크: tw.obelisks = [[x, z, 높이]]
    for (const [x, z, h] of tw.obelisks || []) { const F = frame(x, 0, z, 0.4), c = '#d9c79c'; F.box(0, 0, 0, 5, 1.4, 5, dim(c, 0.86), { top: c }); F.box(0, 1.4, 0, 3.8, 1, 3.8, c); const q = (e, y, w) => [[-w, y, w], [w, y, w], [w, y, -w], [-w, y, -w]][e % 4]; for (let e = 0; e < 4; e++) { F.face(q(e, 2.4, 1.4), q(e + 1, 2.4, 1.4), q(e + 1, h, 0.85), q(e, h, 0.85), dim(c, 0.86), c); F.tri(q(e, h, 0.85), q(e + 1, h, 0.85), [0, h + 1.9, 0], C(gold)); const S = F.sub(0, 0, 0, e * TAU / 4); for (let y = 4; y < h - 2; y += 1.9) S.box(0, y, 1.36 - 0.55 * (y - 2.4) / (h - 2.4), 0.9 - (Math.round(y) % 2) * 0.3, 0.8, 0.1, '#8d7c58'); } built.push([x, z, 3.6]); }
    // 무너진 신전: tw.temples = [[x, z, 방향, 크기]] 넓은 계단 위의 기둥 여섯과 깨진 박공. 앞(f+)이 길을 봄
    for (const [x, z, ry, k] of tw.temples || []) {
      const F = frame(x, 0, z, ry), c = '#d6c9a4', c2 = '#c0b08a'; for (let e = 0; e < 5; e++) F.box(0, e * 0.8, 2 - e * 0.7 * k, (38 - e * 2) * k, 0.8, (26 - e * 1.4) * k, e % 2 ? c2 : c, { top: '#e2c48c' });
      for (let e = 0; e < 6; e++) for (const f of [8.4, -5]) { const whole = !(e === 4 && f > 0) && !(e === 1 && f < 0), P = F.sub((-13.5 + e * 5.4) * k, 4, f * k); column(P, whole ? 12.5 * k : 5 * k, !whole); }
      F.box(0, 4, -7.4 * k, 26 * k, 13 * k, 1.6, c2); F.arch(0, 4, -6.5 * k, 7 * k, 10.5 * k, '#a8966e'); F.arch(0, 4, -6.4 * k, 5.6 * k, 9.4 * k, '#3a4a48', '#3c8078');
      const y = 4 + 13.9 * k; F.box(-5.5 * k, y, 1.6 * k, 19 * k, 2 * k, 17 * k, c, { under: true }); F.box(9.5 * k, y, -2 * k, 8 * k, 1.6 * k, 9 * k, c2, { under: true }); F.box(-5.5 * k, y + 0.5 * k, 10.2 * k, 18.6 * k, 0.8 * k, 0.3, '#3c8078');
      const q = (a, h, f) => [a * k, y + h * k, f * k]; for (const [f, s] of [[10, 1], [-6.6, -1]]) { const t = [q(-15, 2, f), q(4, 2, f), q(1.5, 5.8, f), q(-1, 6.6, f)]; if (s > 0) F.face(t[0], t[1], t[2], t[3], c2, c); else F.face(t[1], t[0], t[3], t[2], c2, c); } F.face(q(-15, 2, -6.6), q(-15, 2, 10), q(-1, 6.6, 10), q(-1, 6.6, -6.6), c); F.face(q(4, 2, 10), q(4, 2, -6.6), q(1.5, 5.8, -6.6), q(1.5, 5.8, 10), c2);
      for (const [a, f, w] of [[15, 13.5, 2.4], [-17, 15, 1.8], [11, 17, 1.4]]) F.sub(a * k, -0.3, f * k, a).box(0, 0, 0, w * 1.6, w, w, c2, { top: c }); built.push([x, z, 21 * k]);
    }
    // 떠 있는 열기구: tw.balloons = [[x, 높이, z, 반지름, 색 번호]]
    for (const [x, y, z, r, n] of tw.balloons || []) {
      const F = frame(x, y, z, n), M = 12, prof = [[0.16, -1.25], [0.5, -0.85], [0.88, -0.3], [1, 0.2], [0.86, 0.66], [0.5, 0.95], [0, 1.05]], c0 = cloth[n % 6], c1 = cloth[(n + 1) % 6 === 1 ? 3 : (n + 1) % 6];
      for (let k = 0; k + 1 < prof.length; k++) for (let j = 0; j < M; j++) { const a0 = j / M * TAU, a1 = (j + 1) / M * TAU, q = (a, e) => [Math.sin(a) * e[0] * r, e[1] * r, Math.cos(a) * e[0] * r], c = k === 3 ? '#f2c14a' : j % 2 ? c0 : '#f6e6c4'; if (k === prof.length - 2) F.tri(q(a0, prof[k]), q(a1, prof[k]), [0, prof[k + 1][1] * r, 0], C(c1)); else F.face(q(a0, prof[k]), q(a1, prof[k]), q(a1, prof[k + 1]), q(a0, prof[k + 1]), c); }
      const b = -1.85 * r; F.box(0, b - 0.24 * r, 0, 0.42 * r, 0.26 * r, 0.42 * r, '#96683c', { under: true }); for (const a of [-1, 1]) for (const f of [-1, 1]) F.two([a * 0.2 * r - 0.06, b, f * 0.2 * r], [a * 0.2 * r + 0.06, b, f * 0.2 * r], [a * 0.12 * r + 0.06, -1.2 * r, f * 0.12 * r], [a * 0.12 * r - 0.06, -1.2 * r, f * 0.12 * r], wood);
    }
    // 가마터: tw.kilns = [[s, 쪽]] 항아리를 굽는 둥근 가마와 산처럼 쌓은 항아리 (구르는 항아리가 여기서 나옴)
    for (const [s, sg] of tw.kilns || []) { const p = beside(-1, s, sg, 7.4); if (!free(p.x, p.z, 3)) continue; const F = frame(p.x, 0, p.z, look(p.yaw, sg)); F.lathe(0, 0, [[4, 0, '#a3603c'], [4.1, 1.6], [3.4, 3.4], [2, 4.7], [0.9, 5.3], [0.9, 7, '#7d452b'], [0.6, 7, dark], [0, 6.8, dark]], 12, '#c47a50'); F.arch(0, 0, 4.12, 2.4, 2.6, '#7d452b'); F.glow().arch(0, 0, 4.2, 1.7, 2, '#ff7a2a', '#ffc24a'); for (const e of [-1, 1]) { [[0, 0, 0.8], [1.5, 0.2, 0.7], [0.7, 1.4, 0.75], [2.7, 0.8, 0.6]].forEach(([a, f, r], n) => jar(F, e * (4.6 + a), f - 0.5, r, [teal, '#c8693c', '#e0a050', '#b5562f'][(n + (e > 0)) % 4])); jar(F.sub(e * 5.4, 1.5, 0.4), 0, 0, 0.6, '#c8693c'); } person(F, 2.6, 4.6, 0.5, Math.round(s)); built.push([p.x, p.z, 6]); }

    yield;
    // ----- 오아시스 광장의 섬: 못 · 야자수 · 분수 (tw.oasis) -----
    if (tw.oasis) T.islands.forEach((A, n) => {
      const y = A.y + A.h, cx = A.pts.reduce((v, q) => v + q[0], 0) / A.n, cz = A.pts.reduce((v, q) => v + q[1], 0) / A.n, inn = Track.polyOffset(A, -1.1).map((q) => [q[0], q[1]]), W = frame(cx, y, cz, 0, 'glow'), L = frame(cx, y, cz, 0), at2 = (q, h, f = 1) => [(q[0] - cx) * f, h, (q[1] - cz) * f], cw = A.sg > 0;
      for (let e = 0; e < inn.length; e++) { const a = inn[e], b = inn[(e + 1) % inn.length], p = [0, 0.05, 0], q0 = at2(a, 0.05), q1 = at2(b, 0.05); const c0 = C('#7be0d8'), c1 = C('#1d93ab'); if (cw) { W.tri(p, q1, q0, c1, c0, c0); W.tri(p, q0, q1, c1, c0, c0); } else { W.tri(p, q0, q1, c1, c0, c0); W.tri(p, q1, q0, c1, c0, c0); } }
      const long = A.n > 3; if (long) { const R = Math.atan2(A.pts[1][0] - A.pts[0][0], A.pts[1][1] - A.pts[0][1]), F = frame(cx, y, cz, R); F.lathe(0, 0, [[2.1, 0, '#e4d2ac'], [2.3, 0.9, '#f6ecd6'], [1.9, 0.9, '#2aa3b8'], [0.5, 1, '#2aa3b8'], [0.4, 2.6, '#f6ecd6'], [1.3, 3, '#f6ecd6'], [1.4, 3.3, '#f6ecd6'], [0.3, 3.3, '#2aa3b8'], [0.25, 4.4, '#f6ecd6'], [0, 5, gold]], 12, '#f6ecd6'); for (let k = 0; k < 8; k++) { const a = k * TAU / 8, g = F.glow(), q = (r, h, w) => [Math.sin(a) * r + Math.cos(a) * w, h, Math.cos(a) * r - Math.sin(a) * w]; g.two(q(1.9, 1, -0.12), q(1.9, 1, 0.12), q(1.35, 3.1, 0.1), q(1.35, 3.1, -0.1), '#c9f5f2'); } for (const f of [-11.5, -7, 7, 11.5]) { palm(...F.pt([0, 0, f]), 0.78, Math.round(f * 3) & 7); } }
      else { palm(cx, y, cz, 0.95, n * 3 + 1); A.pts.forEach((q, e) => { const f = 0.5; if (e % 2 === n % 2) palm(cx + (q[0] - cx) * f, y, cz + (q[1] - cz) * f, 0.62, n + e * 5); else { L.lathe((q[0] - cx) * f, (q[1] - cz) * f, [[0.7, 0], [0.9, 0.5], [0, 0.9]], 7, '#3d8a45'); L.lathe((q[0] - cx) * f, (q[1] - cz) * f, [[0.24, 0.7], [0.3, 1], [0, 1.15]], 5, ['#ff7fa8', '#ffd15a', '#ff9a4a'][n % 3]); } }); }
      for (let e = 0; e < inn.length; e++) for (let k = 1; k < 4; k++) { const a = inn[e], b = inn[(e + 1) % inn.length], q = at2([a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * k / 4], 0, 0.8); L.lathe(q[0], q[2], [[0.55, 0.08], [0.5, 0.12], [0, 0.13]], 6, '#4aa35a'); }
    });
    // 광장 둘레의 회랑: 아치 한 칸씩 이어 붙임 + 뒤에 둥근 지붕 집. 길이 드나드는 자리는 비움
    if (tw.oasis) for (const A of T.areas) if (!A.C) { const P = Track.polyOffset(A, 3.6); for (let e = 0; e < P.length; e++) { const a = P[e], b = P[(e + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(l / 5.6); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (onRoad(x, z, 2.2) || l < 12) continue; const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) + (A.sg > 0 ? 1 : -1) * Math.PI / 2, F0 = frame(x, 0, z, yaw), c0 = F0.pt([0, 0, 3]), F = Track.polyDist(A, c0[0], c0[2], {}) < Track.polyDist(A, x, z, {}) ? F0 : frame(x, 0, z, yaw + Math.PI); if (clear(x, z, 3) < 6.4) { clutter(F, 0, 0.6, k); person(F, 1.4, 1, 0, k * 3 + e); continue; }
      F.gate(0, 5.6, l / n, 1.2, 4, 2.9, 4.5, '#f6ecd6', { seg: 6, top: '#e4d2ac' }); F.box(0, 4.75, 0.62, l / n, 0.36, 0.08, teal); F.box(0, 5.6, 0, l / n, 0.5, 1.5, '#efe0c0'); F.face([-l / n / 2, 0, -2.6], [l / n / 2, 0, -2.6], [l / n / 2, 5.4, -2.6], [-l / n / 2, 5.4, -2.6], '#b98f64', '#7d5a3c'); if (k % 3 === 1) { F.dome(0, 6.1, 0, 1.7, 2.6, 10, k % 2 ? teal : gold); person(F, 0.6, 0.9, 0.2, k + e); } else if (k % 3 === 2) lampPost(F, 0, 1.1, 3); else clutter(F, 0, 0.8, k + e); built.push([x, z, 3.4]); } } }

    yield;
    // ----- 지하 저수지 (tw.cistern = [s0, s1]): 물에 잠긴 기둥 숲. 양옆의 물이 스스로 빛나고, 천장 구멍으로 빛줄기가 떨어짐 -----
    if (tw.cistern) {
      const [s0, s1] = tw.cistern, R = 8.2, W0 = 12.7, W1 = 21, stone = ['#2c5b62', '#346a70', '#27525a'], c = (s, d, h) => { const p = at(-1, s, d); return [p.x, h, p.z]; }, m = at(-1, (s0 + s1) / 2, 0), F = frame(m.x, 0, m.z, m.yaw), G = F.glow(), len = s1 - s0, z0 = -len / 2, z1 = len / 2; void c;
      for (const sg of [-1, 1]) { const x0 = sg * W0, x1 = sg * W1; for (let k = 0; k < 10; k++) { const f0 = z0 + len * k / 10, f1 = z0 + len * (k + 1) / 10, a = k % 2 ? '#1fb7b0' : '#23a3a8', b = k % 2 ? '#0d5a68' : '#0f6672'; if (sg > 0) G.face([x0, 0.5, f0], [x0, 0.5, f1], [x1, 0.5, f1], [x1, 0.5, f0], a, b); else G.face([x0, 0.5, f1], [x0, 0.5, f0], [x1, 0.5, f0], [x1, 0.5, f1], a, b); }
        const wall = (f0, f1, a, b) => { if (sg > 0) F.face([x1, 0, f0], [x1, 0, f1], [x1, R, f1], [x1, R, f0], a, b); else F.face([x1, 0, f1], [x1, 0, f0], [x1, R, f0], [x1, R, f1], a, b); if (sg > 0) F.face([x1 + 0.8, 0, f1], [x1 + 0.8, 0, f0], [x1 + 0.8, R + 1, f0], [x1 + 0.8, R + 1, f1], '#c9a070', '#e2bd8a'); else F.face([x1 - 0.8, 0, f0], [x1 - 0.8, 0, f1], [x1 - 0.8, R + 1, f1], [x1 - 0.8, R + 1, f0], '#c9a070', '#e2bd8a'); };
        for (let k = 0; k < 10; k++) wall(z0 + len * k / 10, z0 + len * (k + 1) / 10, k % 2 ? '#1f5a62' : '#1a4d56', '#12353d');
        for (let k = 0; k < 9; k++) { const f = z0 + 4 + k * (len - 8) / 8, x = sg * (W0 + 2.4), S = F.sub(x, 0, f); S.box(0, 0.3, 0, 1.9, 0.7, 1.9, stone[1]); S.lathe(0, 0, [[0.72, 1, '#1d4a52'], [0.62, 5, '#3c7a7e'], [1.15, 6, '#4a8c8e']], 8, stone[1]); S.box(0, 6, 0, 2.4, 0.5, 2.4, '#3c7a7e'); // 기둥 + 옆으로 이어지는 아치
          if (k < 8) { const g = F.sub(x, 0, f + (len - 8) / 16, Math.PI / 2); g.gate(4.6, R, (len - 8) / 8 - 1.2, 1, (len - 8) / 8 - 1.5, 5.2, 7.5, '#2f646a', { seg: 6 }); }
          G.box(x - sg * 1.05, 3.9, f, 0.4, 0.62, 0.4, '#ffcf78', { g: 1, under: true }); S.box(-sg * 0.8, 4.55, 0, 0.7, 0.12, 0.12, wood); } }
      for (let k = 0; k < 9; k++) { const f = z0 + 4 + k * (len - 8) / 8; F.box(0, 7.3, f, 2 * W1, 0.9, 1.1, '#2c5b62', { under: true }); } // 천장을 가로지르는 들보
      for (let k = 0; k < 8; k++) { const f0 = z0 + 4 + k * (len - 8) / 8, f1 = f0 + (len - 8) / 8, hole = k % 3 === 1, x = hole ? 3 : 0; for (const sg of [-1, 1]) F.face(sg > 0 ? [x, R, f0] : [-W1, R, f0], sg > 0 ? [W1, R, f0] : [-x, R, f0], sg > 0 ? [W1, R, f1] : [-x, R, f1], sg > 0 ? [x, R, f1] : [-W1, R, f1], '#2b5f68'); if (hole) G.face([-x, R, f0], [x, R, f0], [x, R, f1], [-x, R, f1], '#fff3c8'); }
      F.face([-W1 - 0.8, R + 0.25, z1], [W1 + 0.8, R + 0.25, z1], [W1 + 0.8, R + 0.25, z0], [-W1 - 0.8, R + 0.25, z0], '#dcb582', '#e9c896'); // 바깥에서 보이는 지붕
      for (const [f, sg] of [[z0, -1], [z1, 1]]) { const g = F.sub(0, 0, f, sg < 0 ? Math.PI : 0); g.gate(0, 13.4, 2 * W1 + 4, 1.6, 2 * W0 + 1.2, 6.4, sg < 0 ? 11 : 8, '#dcb07a', { top: '#f0d2a0' }); g.box(0, 12.1, 0.85, 2 * W1 + 3, 0.6, 0.12, teal); for (const a of [-1, 1]) { g.arch(a * 17.8, 1, 0.86, 3.4, 6.6, '#c08e5c'); g.arch(a * 17.8, 1.4, 0.9, 2.5, 5.6, '#1d6a70', '#2aa3a0'); g.dome(a * 17.8, 13.4, 0, 2.6, 4, 12, teal); } } // 드나드는 문
      const ray = new THREE.BufferGeometry(), rp = []; for (let k = 0; k < 8; k++) if (k % 3 === 1) { const f0 = z0 + 4 + k * (len - 8) / 8 + 1, f1 = f0 + (len - 8) / 8 - 2; for (const [a, b, e, g] of [[[-2.6, f0], [2.6, f0], [-4, f0 - 1.6], [4, f0 - 1.6]], [[-2.6, f1], [2.6, f1], [-4, f1 + 1.6], [4, f1 + 1.6]], [[-2.6, f0], [-2.6, f1], [-4, f0 - 1.6], [-4, f1 + 1.6]], [[2.6, f0], [2.6, f1], [4, f0 - 1.6], [4, f1 + 1.6]]]) for (const q of [[a, R], [e, 0.1], [b, R], [b, R], [e, 0.1], [g, 0.1]]) rp.push(...F.pt([q[0][0], q[1], q[0][1]])); }
      ray.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); const rm = new THREE.Mesh(ray, new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending })); rm.name = 'shafts'; if (!lite) world.add(rm); // 빛줄기
      F.face([W1, R - 0.4, z0 + 0.9], [-W1, R - 0.4, z0 + 0.9], [-W1, 12.8, z0 + 0.9], [W1, 12.8, z0 + 0.9], '#1b444c', '#17505a'); // 들어가는 문 위쪽의 안벽 (천장보다 높은 아치 너머가 비지 않게)
      plate(F, 0, 12.4, z0 - 1.1, '지하 저수지', '#17505a', Math.PI);
    }

    yield;
    // ----- 궁전 (tw.castle = [x, z, 방향, 크기]): 빙 둘러 오르는 길 한가운데의 큰 볼거리 -----
    if (tw.castle) {
      const [x, z, ry, k] = tw.castle, F = frame(x, 0, z, ry), w1 = '#f2e0ba', w2 = '#e6cc98', red = '#7d2440', b1 = 19 * k, b2 = 13 * k, b3 = 5.6 * k;
      F.box(0, -0.2, 0, 2 * b1, 10.2, 2 * b1, w2, { top: '#dcc08a' }); F.box(0, 8.6, 0, 2 * b1 + 0.5, 0.7, 2 * b1 + 0.5, teal); F.box(0, 10, 0, 2 * b1 + 0.9, 0.9, 2 * b1 + 0.9, w1, { top: '#dcc08a' });
      F.box(0, 10, 0, 2 * b2, 11, 2 * b2, w1, { top: '#dcc08a' }); F.box(0, 19.2, 0, 2 * b2 + 0.5, 0.7, 2 * b2 + 0.5, red); F.box(0, 21, 0, 2 * b2 + 0.9, 0.8, 2 * b2 + 0.9, w1);
      for (let e = 0; e < 4; e++) { const S = F.sub(0, 0, 0, e * TAU / 4); for (let g = -2; g <= 2; g++) { const a = g * b1 * 0.38; S.arch(a, 0, b1 + 0.05, 5.4 * k, 7.8, w1); S.arch(a, 0, b1 + 0.1, 4.2 * k, 7, g ? red : '#0f5560', g ? '#a83a55' : teal); S.arch(g * b2 * 0.38, 11, b2 + 0.05, 3.6 * k, 7, w2); S.arch(g * b2 * 0.38, 11.4, b2 + 0.1, 2.6 * k, 6, '#1d4f66', '#3a86a0'); } for (let g = 0; g < 11; g++) S.box(-b1 + (g + 0.5) * 2 * b1 / 11, 10.9, b1, 1.6, 1.1, 0.7, w1); }
      for (const a of [-1, 1]) for (const f of [-1, 1]) { const px = a * b1, pz = f * b1; F.lathe(px, pz, [[3.7 * k, -0.2, w2], [3.3 * k, 20, w1], [3.9 * k, 20.6], [3.9 * k, 21.8], [3.2 * k, 21.8, w2], [3.2 * k, 23.4, w2]], 12, w1); F.lathe(px, pz, [[3.52 * k, 13, gold], [3.46 * k, 14, gold]], 12, gold); F.dome(px, 23.4, pz, 3.3 * k, 6.4 * k, 12, teal); const qx = a * b2 * 0.72, qz = f * b2 * 0.72; F.lathe(qx, qz, [[2 * k, 21, w2], [2 * k, 24, w1]], 10, w1); F.dome(qx, 24, qz, 2.1 * k, 3.6 * k, 10, gold); }
      F.lathe(0, 0, [[b2 * 0.66, 21.5, w2], [b2 * 0.66, 24.6, w1]], 16, w1); for (let e = 0; e < 8; e++) F.sub(0, 0, 0, e * TAU / 8).arch(0, 22, b2 * 0.66 + 0.06, 1.6, 2.2, dark);
      const T2 = F.sub(0, 24, 0); windTower(T2, 1, 2 * b3 * 0.8, 21 * k, w1, teal); T2.dome(0, 21.9 * k, 0, b3 * 0.62, 5.4 * k, 12, gold); for (let e = 0; e < 4; e++) spin(F.sub(0, 0, 0, e * TAU / 4), 0, 24 + 9.6 * k, -b3 * 0.8 - 1.4, 5.4 * k, e % 2 ? 1.5 : -1.5);
    }

    yield;
    // ----- 도시 땅: 모래 대신 다져진 흙바닥 · 정원 (tw.paves = [[색 이름, [[x, z], ...]]]) -----
    { const pp = [], pc = []; for (const [kind, pts] of tw.paves || []) { const c = { earth: ['#cfa268', '#c5975d'], garden: ['#8fae5a', '#84a452'], stone: ['#d9c08e', '#cfb481'], water: ['#235f92', '#275f8e'], lawn: ['#8d9450', '#969c57'], paved: ['#a99a80', '#a1927a'], clay: ['#cf8446', '#c87d40'], yard: ['#c9bfa4', '#c1b79c'] }[kind].map(C), v = pts.map((q) => new THREE.Vector2(q[0], q[1])), A = Track.poly(pts); const q = 9; for (let x = Math.floor(A.x0 / q); x * q < A.x1; x++) for (let z = Math.floor(A.z0 / q); z * q < A.z1; z++) { const ok = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => [Math.max(A.x0, Math.min(A.x1, (x + a) * q)), Math.max(A.z0, Math.min(A.z1, (z + b) * q))]); if (Track.polyDist(A, (x + 0.5) * q, (z + 0.5) * q, {}) > 0) continue; const g = c[(x + z) & 1]; for (const e of [0, 2, 1, 1, 2, 3]) { pp.push(ok[e][0], 0.004, ok[e][1]); pc.push(...g); } } void v; }
      if (pp.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false })); m.renderOrder = -9.5; m.name = 'river'; world.add(m); } } // (강처럼 땅에 붙은 것: 깊이를 남기지 않아 길을 덮지 않음)

    yield;
    // ----- 하늘: 위는 짙은 파랑, 지평선은 모랫빛. 해 · 엷은 구름 · 먼 바위산과 먼 도시의 그림자. 카메라를 따라다녀서 아무리 달려도 멀어지거나 가까워지지 않음 -----
    if (tw.sky) {
      const p = [], c = [], R = 600, tri = (a, b, d, ca, cb, cd) => { p.push(...a, ...b, ...d); c.push(...ca, ...cb, ...cd); }, S = (a, h) => [Math.sin(a) * R, h, Math.cos(a) * R], rows = [[-120, tw.sky[0]], [0, tw.sky[0]], [70, tw.sky[1]], [210, tw.sky[2]], [520, tw.sky[3]]].map(([h, q]) => [h, C(q)]), N = 28; // (지평선 아래 첫 띠는 바탕색과 같은 코스에서는 안 그림: 어차피 땅이 덮을 자리)
      for (let k = tw.sky[0] === th.sky ? 1 : 0; k + 1 < rows.length; k++) for (let j = 0; j < N; j++) { const a0 = j / N * TAU, a1 = (j + 1) / N * TAU, [h0, c0] = rows[k], [h1, c1] = rows[k + 1]; tri(S(a0, h0), S(a1, h0), S(a1, h1), c0, c0, c1); tri(S(a0, h0), S(a1, h1), S(a0, h1), c0, c1, c1); }
      for (let j = 0; j < N; j++) tri(S(j / N * TAU, 520), S((j + 1) / N * TAU, 520), [0, 700, 0], rows[4][1], rows[4][1], C(tw.sky[4]));
      const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), hz = C(tw.sky[0]), disc = (a, h, r, q, t) => { const e = C(q); for (let k = 0; k < 20; k++) { const g = (n) => S(a + Math.cos(n / 20 * TAU) * r / R, h + Math.sin(n / 20 * TAU) * r); const bg = (y) => { let i = 0; while (i < 3 && y > rows[i + 1][0]) i++; return mix(rows[i][1], rows[i + 1][1], Math.max(0, Math.min(1, (y - rows[i][0]) / (rows[i + 1][0] - rows[i][0])))); }, p0 = g(k), p1 = g(k + 1); tri(S(a, h), p0, p1, mix(bg(h), e, t), t < 1 ? bg(p0[1]) : e, t < 1 ? bg(p1[1]) : e); } };
      const [sa, sh] = tw.sun || [0.9, 170], [cl0, cl1] = tw.clouds || ['#fffaf0', '#fffaf0']; // 해 [방향, 높이] · 구름 [밝은 쪽, 어두운 쪽]
      disc(sa, sh, 150, '#fff3c4', 0.55); disc(sa, sh, 34, '#fffbe6', 1);
      const cr = seeded(77); for (let k = 0, M = tw.clouds ? 34 : 16; k < M; k++) { const a = k / M * TAU + cr() * 0.3, h = 130 + cr() * 210, w = 0.1 + cr() * 0.16, t = 6 + cr() * 9, q = mix(C(tw.sky[1]), C(cl0), 0.8), e = mix(C(tw.sky[2]), C(cl1), tw.clouds ? 0.7 : 0.25); for (let g = 0; g < 3; g++) { const a0 = a + (g - 1) * w * 0.7, W = w * (g === 1 ? 1 : 0.6), H = h + (g === 1 ? 0 : -t * 0.5); tri(S(a0 - W, H), S(a0, H - t * 0.5), S(a0, H + t), e, q, q); tri(S(a0, H - t * 0.5), S(a0 + W, H), S(a0, H + t), q, e, q); } }
      const ridge = (seed, col, t, base, amp, step, flat) => { const r = seeded(seed), q = mix(C(col), hz, t), lo = mix(C(col), hz, Math.min(1, t + 0.25)); let a = 0, h = base; while (a < TAU - 0.001) { const w = step * (0.5 + r()), a1 = Math.min(TAU, a + w), h1 = a1 >= TAU ? base : base + r() * amp; if (flat) { const e = Math.min(0.02, w * 0.2); tri(S(a, -10), S(a1, -10), S(a1 - e, h1), lo, lo, q); tri(S(a, -10), S(a1 - e, h1), S(a + e, h1), lo, q, q); } else { tri(S(a, -10), S(a1, -10), S(a1, h1), lo, lo, q); tri(S(a, -10), S(a1, h1), S(a, h), lo, q, q); } a = a1; h = h1; } };
      if (tw.skyline === 'city') cityLine(tri, S, mix, C, hz); // 먼 도시의 지붕 · 첨탑
      else if (tw.skyline === 'hills') { ridge(5, '#5f8fae', 0.62, 34, 46, 0.2, false); ridge(9, '#4f8f7a', 0.42, 20, 34, 0.15, false); ridge(13, '#5c9a4c', 0.2, 8, 17, 0.12, false); } // 푸른 산 세 겹
      else if (tw.skyline === 'snow') { ridge(5, '#8ea6dc', 0.5, 30, 62, 0.16, false); ridge(9, '#a9bfe8', 0.34, 16, 40, 0.12, false); ridge(13, '#dfeafc', 0.2, 4, 22, 0.1, false); } // 눈 덮인 산 세 겹
      else {
      ridge(5, '#b98aa0', 0.62, 22, 40, 0.26, true); ridge(9, '#c07a5c', 0.5, 14, 34, 0.17, true); // 먼 바위산 두 겹
      for (const [a0, n] of [[3.6, 13], [5.4, 9], [2.2, 8]]) { const q = mix(C('#a5705a'), hz, 0.42), r = seeded(n * 7); for (let k = 0; k < n; k++) { const a = a0 + k * 0.03, w = 0.008 + r() * 0.014, h = 18 + r() * 26, B = (x0, x1, y0, y1) => { tri(S(x0, y0), S(x1, y0), S(x1, y1), q, q, q); tri(S(x0, y0), S(x1, y1), S(x0, y1), q, q, q); }; B(a - w, a + w, -10, h); if (k % 3 === 0) for (let g = 0; g < 8; g++) { const t0 = g / 8 * Math.PI, t1 = (g + 1) / 8 * Math.PI; tri(S(a, h), S(a - Math.cos(t0) * w, h + Math.sin(t0) * w * R * 1.1), S(a - Math.cos(t1) * w, h + Math.sin(t1) * w * R * 1.1), q, q, q); } else if (k % 3 === 1) B(a - w * 0.3, a + w * 0.3, h, h + 16 + r() * 14); } } // 먼 도시
      ridge(13, '#dba566', 0.34, 7, 12, 0.3, false);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false, fog: false })); m.renderOrder = -11; m.frustumCulled = false; m.name = 'sky';
      // 땅 모양이 있는 코스: 산과 집이 하늘을 거의 다 가리므로 맨 나중에, 아무것도 안 그려진 점에만 칠함 (가장 먼 깊이 z = w로 밀어 두고 깊이를 견줌). 평평한 코스는 잔디가 깊이를 안 남겨서 이렇게 하면 하늘이 잔디를 덮음
      if (th.terrain && land) { m.renderOrder = 2; m.material.depthTest = true; m.material.onBeforeCompile = (q) => { q.vertexShader = q.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.z = gl_Position.w;'); }; }
      m.onBeforeRender = (r, sc, cam) => { const k = (cam.far - 5) / 930; m.scale.setScalar(k); m.position.set(cam.position.x, cam.position.y * (1 - 0.4 * k), cam.position.z); m.updateMatrixWorld(); }; world.add(m); // (k: 카메라가 보는 거리 안에 다 들어오게 줄임. 카메라를 따라다녀서 크기는 똑같이 보임)
    }


    // 모은 것을 가까운 것끼리 한 덩어리로 (game.js의 addCut)
    //  햇빛은 여기서 색에 미리 구워 넣음 (해 쪽은 노르스름하게, 그늘은 불그스름하게): 폰은 빛 계산 없이 색만 칠하면 됨
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true }), sun = [0.431, 0.862, 0.287];
    const near = [], swaps = [], views = [], before = []; // swaps: { near: 가까이서 볼 자세한 것, close: 지금 가까운지 } (dragondeco.js의 숲. 멀 때의 단순한 것은 거기서 한 덩어리로 그림). before: 한 장 그리기 직전마다 부르는 함수들 (그 화면의 카메라. 뒤를 비추는 작은 화면도). views: 매 화면 부르는 함수들 (카메라, 보는 차의 자리). bins: 색 세모 통
    const bake = (n, c) => { for (let i = 0; i < c.length; i += 3) { const u = 0.5 + 0.5 * n[i + 1], l = Math.max(0, n[i] * sun[0] + n[i + 1] * sun[1] + n[i + 2] * sun[2]); c[i] *= 0.52 + 0.04 * u + 0.6 * l; c[i + 1] *= 0.42 + 0.13 * u + 0.52 * l; c[i + 2] *= 0.4 + 0.2 * u + 0.4 * l; } };
    yield; for (const f of PARTS) yield* f({ ...ctx, tw, Track, rnd, seeded, C, dim, frame, at, half, beside, look, clear, plate, person, bake, swaps, near, bins, views, before }); if (before.length) world.userData.before = (cam) => { for (const f of before) f(cam); };
    for (const [kind, max] of [['lit', 3000], ['fine', 1200], ['glow', 6000]]) { // (max: 한 덩어리의 세모 수. 자잘한 것은 가까운 것만 그리니 더 잘게)
      const { p, n, c } = bins[kind]; if (!p.length) continue; yield;
      if (kind !== 'glow') bake(n, c);
      yield; const ms = yield* addCut('props', mat, { position: [p, 3], color: [c, 3] }, max); for (const m of ms) m.userData.kind = kind; if (kind === 'fine') near.push(...ms);
    }
    return (cam, who) => { for (const m of near) { const q = m.geometry.boundingSphere; m.visible = Math.hypot(cam.position.x - q.center.x, cam.position.z - q.center.z) < q.radius + FAR; } for (const c of swaps) { const q = c.near.boundingSphere; c.near.visible = c.close = Math.hypot(cam.position.x - q.center.x, cam.position.z - q.center.z) < q.radius + FAR * 0.2; } for (const f of views) f(cam, who); }; // 매 화면: 먼 칸의 자잘한 것은 안 그림
  }

  window.TownDeco = { FLOORS, shades, build, parts: PARTS, art: { seeded, blocks, specks, poly, diamond, star, bandV, wave } };
})();
