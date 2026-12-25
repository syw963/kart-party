// Kart Party — 소리 (폰 화면과 메인 화면이 같은 파일을 씀)
//
// 소리 파일 없이 브라우저가 직접 만들어 내요 (WebAudio).
//  - 폰: 내 차 엔진 · 드리프트 · 부스터 · 충돌 · 점프 · 출발 신호 · 바퀴/완주 알림
//  - 메인 화면: 출발 신호 · 완주 알림 · 배경 음악 (폰마다 음악이 나오면 서로 어긋나서 메인 화면에서만 틂)
// 브라우저는 화면을 한 번 누르기 전에는 소리를 못 내게 막아 둬서, 버튼을 누를 때 unlock()을 불러요.
(function (root) {
  'use strict';
  var AC = root.AudioContext || root.webkitAudioContext;
  var ctx = null, master = null, fxBus = null, muted = false, musicWanted = true, noiseBufs = [];
  try { muted = localStorage.getItem('kp_mute') === '1'; musicWanted = localStorage.getItem('kp_music') !== '0'; } catch (e) { /* 저장소를 못 쓰는 브라우저 */ }

  function ensure() {
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
      var comp = ctx.createDynamicsCompressor(); // 여러 소리가 겹쳐도 찢어지지 않게
      master.connect(comp); comp.connect(ctx.destination);
      // 효과음은 약한 울림(공간감)을 섞어서 냄 — 울림이 전혀 없으면 전자음처럼 메마르게 들림
      fxBus = ctx.createGain(); fxBus.connect(master);
      try { var rev = ctx.createConvolver(), wet = ctx.createGain(); rev.buffer = roomIR(ctx); wet.gain.value = 0.16; fxBus.connect(rev); rev.connect(wet); wet.connect(master); } catch (e) { /* 울림 없이 */ }
    }
    return ctx;
  }
  // ---- 소리 풀기 (특히 아이폰 · 아이패드) ----
  // 애플 기기에서 소리가 안 나는 경우 셋을 막음:
  //  1) 옆의 무음 스위치(무음 모드)가 켜져 있으면 웹 소리가 통째로 꺼짐 → 소리 종류를 'playback'으로 바꿔서 무음 모드에서도 나게 함
  //     (iOS 17부터는 navigator.audioSession, 그 전 버전은 소리 없는 <audio>를 틀어 두는 방법)
  //  2) 화면을 잠갔다 풀거나 다른 앱 · 전화에 다녀오면 소리가 'interrupted'라는 (애플에만 있는) 상태로 멈춤 → 다음에 화면을 누를 때 다시 켬
  //  3) 돌아왔을 때 겉으로는 켜져 있는데 소리만 안 나는 일이 있음 → 돌아오면 한 번 껐다 켬
  var navigator = root.navigator || {};
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent || '') || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
  var hush = null, primed = false, kick = false, busyUntil = 0;
  function session() {
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* 지원 안 함 */ }
    if (!IOS || navigator.audioSession || muted) return;
    try { // 예전 iOS: 소리 없는 <audio>가 재생 중이면 무음 스위치를 따르지 않음
      if (!hush) {
        var n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = function (o, t) { for (var i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
        w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
        for (var i = 44; i < b.length; i++) b[i] = 128; // 8비트 무음
        hush = document.createElement('audio'); hush.loop = true; hush.preload = 'auto'; hush.setAttribute('playsinline', ''); hush.setAttribute('x-webkit-airplay', 'deny');
        hush.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
      }
      if (hush.paused) { var pr = hush.play(); if (pr && pr.catch) pr.catch(function () { /* 다음에 누를 때 다시 */ }); }
    } catch (e) { /* 무시 */ }
  }
  // 화면을 누를 때마다 부름 (누르는 순간에만 브라우저가 소리를 허락함)
  function unlock() {
    var c = ensure(); if (!c) return;
    session();
    if (Date.now() < busyUntil) return; // 껐다 켜는 중 (한 번 누르면 touchend · pointerup · click이 잇달아 옴)
    var go = function () { try { var pr = c.resume(); if (pr && pr.catch) pr.catch(function () { /* 다음에 누를 때 다시 */ }); } catch (e) { /* 무시 */ } };
    if (kick && c.state === 'running') { kick = false; busyUntil = Date.now() + 500; try { c.suspend().then(go, go); } catch (e) { go(); } } // 돌아온 뒤 첫 터치: 껐다 켬
    else if (c.state !== 'running' && c.state !== 'closed') { kick = false; go(); } // 'suspended'뿐 아니라 'interrupted'도
    if (!primed || c.state !== 'running') { // 아주 짧은 무음을 한 번 틀어야 풀리는 기기가 있음
      try { var src = c.createBufferSource(); src.buffer = c.createBuffer(1, 1, c.sampleRate); src.connect(c.destination); src.start(0); primed = true; } catch (e) { /* 무시 */ }
    }
  }
  if (AC && typeof document !== 'undefined' && document.addEventListener) {
    ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (ev) { document.addEventListener(ev, unlock, true); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (hush && !hush.paused) { try { hush.pause(); } catch (e) { /* 무시 */ } } return; }
      if (!ctx) return;
      if (IOS) kick = true; // 다음 터치에서 껐다 켬
      if (ctx.state !== 'running' && ctx.state !== 'closed') { try { var pr = ctx.resume(); if (pr && pr.catch) pr.catch(function () { /* 터치가 있어야 함 */ }); } catch (e) { /* 무시 */ } }
    });
  }
  function ready() { return !!ctx && ctx.state === 'running' && !muted; }

  function noise(c) { // 1초짜리 잡음 (바람 · 타이어 · 충돌 소리의 재료)
    for (var i = 0; i < noiseBufs.length; i++) if (noiseBufs[i].c === c) return noiseBufs[i].b;
    var b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0), seed = 1234567;
    for (var k = 0; k < d.length; k++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[k] = seed / 0x3fffffff - 1; }
    noiseBufs.push({ c: c, b: b }); if (noiseBufs.length > 4) noiseBufs.shift();
    return b;
  }
  function roomIR(c) { // 0.6초짜리 울림: 점점 작아지는 잡음
    var n = Math.floor(c.sampleRate * 0.6), b = c.createBuffer(2, n, c.sampleRate), seed = 99;
    for (var ch = 0; ch < 2; ch++) { var d = b.getChannelData(ch); for (var i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = (seed / 0x3fffffff - 1) * Math.pow(1 - i / n, 2.6); } }
    return b;
  }
  function env(g, t, attack, dur, peak) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
  }
  // 음: o = { f 높이, f2 끝날 때 높이, dur 길이, type 파형, vol 크기, attack }
  function tone(c, out, t, o) {
    var osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    env(g, t, o.attack || 0.006, o.dur, o.vol || 0.2);
    osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + o.dur + 0.06);
  }
  // 잡음: o = { f 필터 중심, f2, q, dur, vol, type 필터 종류 }
  function burst(c, out, t, o) {
    var src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noise(c); src.loop = true;
    flt.type = o.type || 'bandpass'; flt.frequency.setValueAtTime(o.f, t); flt.Q.value = o.q || 1;
    if (o.f2) flt.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    env(g, t, o.attack || 0.006, o.dur, o.vol || 0.2);
    src.connect(flt); flt.connect(g); g.connect(out); src.start(t); src.stop(t + o.dur + 0.06);
  }

  // ---------- 한 번 울리는 소리 ----------
  var FX = {
    count: function (c, o, t) { tone(c, o, t, { f: 520, dur: 0.16, type: 'square', vol: 0.16 }); },
    go: function (c, o, t) { tone(c, o, t, { f: 1040, dur: 0.55, type: 'square', vol: 0.17 }); tone(c, o, t, { f: 1560, dur: 0.5, type: 'triangle', vol: 0.1 }); },
    boost: function (c, o, t) { burst(c, o, t, { f: 500, f2: 3200, q: 0.8, dur: 0.7, vol: 0.3, attack: 0.02 }); tone(c, o, t, { f: 170, f2: 560, dur: 0.5, type: 'sawtooth', vol: 0.13, attack: 0.02 }); },
    mini: function (c, o, t) { tone(c, o, t, { f: 480, f2: 920, dur: 0.18, type: 'triangle', vol: 0.15 }); burst(c, o, t, { f: 1500, f2: 3200, dur: 0.2, vol: 0.1 }); },
    gain: function (c, o, t) { tone(c, o, t, { f: 880, dur: 0.12, vol: 0.2 }); tone(c, o, t + 0.09, { f: 1320, dur: 0.22, vol: 0.2 }); },
    pad: function (c, o, t) { tone(c, o, t, { f: 300, f2: 1250, dur: 0.26, type: 'sawtooth', vol: 0.13 }); burst(c, o, t, { f: 2000, f2: 5200, dur: 0.26, vol: 0.12 }); },
    hit: function (c, o, t) { tone(c, o, t, { f: 150, f2: 52, dur: 0.18, vol: 0.38 }); burst(c, o, t, { f: 800, type: 'lowpass', dur: 0.12, vol: 0.26 }); burst(c, o, t, { f: 2100, q: 2, dur: 0.035, vol: 0.14 }); }, // 쿵 + 딱
    wall: function (c, o, t) { tone(c, o, t, { f: 115, f2: 45, dur: 0.2, vol: 0.34 }); burst(c, o, t, { f: 420, q: 0.7, dur: 0.16, vol: 0.22 }); },
    jump: function (c, o, t) { tone(c, o, t, { f: 250, f2: 640, dur: 0.24, vol: 0.14, attack: 0.02 }); burst(c, o, t, { f: 700, f2: 1800, dur: 0.3, vol: 0.08, attack: 0.05 }); },
    land: function (c, o, t) { tone(c, o, t, { f: 125, f2: 40, dur: 0.2, vol: 0.42 }); burst(c, o, t, { f: 520, type: 'lowpass', dur: 0.13, vol: 0.24 }); },
    lap: function (c, o, t) { tone(c, o, t, { f: 784, dur: 0.1, type: 'triangle', vol: 0.2 }); tone(c, o, t + 0.1, { f: 1047, dur: 0.2, type: 'triangle', vol: 0.2 }); },
    last: function (c, o, t) { for (var i = 0; i < 3; i++) { tone(c, o, t + i * 0.16, { f: 1047, dur: 0.08, type: 'square', vol: 0.14 }); tone(c, o, t + i * 0.16 + 0.08, { f: 1319, dur: 0.07, type: 'square', vol: 0.14 }); } },
    finish: function (c, o, t) { var n = [523, 659, 784, 1047, 784, 1047]; for (var i = 0; i < n.length; i++) tone(c, o, t + i * 0.12, { f: n[i], dur: i === n.length - 1 ? 0.6 : 0.12, type: 'triangle', vol: 0.22 }); },
    spin: function (c, o, t) { tone(c, o, t, { f: 980, f2: 240, dur: 0.5, type: 'triangle', vol: 0.2 }); tone(c, o, t + 0.05, { f: 1240, f2: 300, dur: 0.5, type: 'sine', vol: 0.1 }); burst(c, o, t, { f: 1800, f2: 600, q: 1.2, dur: 0.6, vol: 0.14 }); }, // 미끄덩
    click: function (c, o, t) { tone(c, o, t, { f: 660, dur: 0.05, type: 'triangle', vol: 0.12 }); },
    squash: function (c, o, t) { tone(c, o, t, { f: 210, f2: 38, dur: 0.26, vol: 0.44 }); burst(c, o, t, { f: 620, type: 'lowpass', dur: 0.16, vol: 0.3 }); tone(c, o, t + 0.14, { f: 260, f2: 880, dur: 0.28, type: 'triangle', vol: 0.16 }); }, // 쿵 + 뿅 (기차 · 셔터에 깔림)
    fall: function (c, o, t) { tone(c, o, t, { f: 820, f2: 110, dur: 1.0, type: 'triangle', vol: 0.2 }); tone(c, o, t + 0.04, { f: 1100, f2: 160, dur: 0.9, type: 'sine', vol: 0.08 }); }, // 휘이잉 (낭떠러지에서 떨어짐)
    scrape: function (c, o, t) { burst(c, o, t, { f: 2300, f2: 1700, q: 5, dur: 0.1, vol: 0.13 }); burst(c, o, t, { f: 340, q: 1.2, dur: 0.09, vol: 0.12 }); }, // 드드득 (길 끝에 걸쳐 밑바닥이 긁힘. 걸쳐 있는 동안 되풀이)
    exceed: function (c, o, t) { tone(c, o, t, { f: 260, f2: 1040, dur: 0.42, type: 'sawtooth', vol: 0.1, attack: 0.03 }); tone(c, o, t + 0.05, { f: 390, f2: 1560, dur: 0.4, type: 'triangle', vol: 0.12, attack: 0.03 }); burst(c, o, t, { f: 900, f2: 5200, q: 1.1, dur: 0.5, vol: 0.16, attack: 0.03 }); }, // 익시드: 위로 쭉 올라가는 소리
    exready: function (c, o, t) { tone(c, o, t, { f: 1180, dur: 0.1, type: 'triangle', vol: 0.1 }); tone(c, o, t + 0.07, { f: 1770, dur: 0.16, type: 'triangle', vol: 0.1 }); },
    ib: function (c, o, t) { tone(c, o, t, { f: 520, f2: 1400, dur: 0.2, type: 'sawtooth', vol: 0.12 }); burst(c, o, t, { f: 1300, f2: 4400, q: 0.9, dur: 0.32, vol: 0.2, attack: 0.008 }); }, // 순간 부스터: 짧고 날카로운 슉
    drag: function (c, o, t) { burst(c, o, t, { f: 1500, f2: 620, q: 2.2, dur: 0.3, vol: 0.17, attack: 0.012 }); tone(c, o, t, { f: 700, f2: 340, dur: 0.16, type: 'triangle', vol: 0.09 }); }, // 스윽 (끌기가 걸림: 차가 눕는 소리)
    ibcue: function (c, o, t) { tone(c, o, t, { f: 1760, dur: 0.05, type: 'triangle', vol: 0.09 }); }, // 틱 (순간 부스터를 누를 때)
    box: function (c, o, t) { tone(c, o, t, { f: 620, f2: 1240, dur: 0.12, type: 'triangle', vol: 0.2 }); tone(c, o, t + 0.07, { f: 930, f2: 1860, dur: 0.14, type: 'triangle', vol: 0.14 }); }, // 뽁 (선물 상자)
    drop: function (c, o, t) { tone(c, o, t, { f: 420, f2: 190, dur: 0.18, type: 'triangle', vol: 0.2 }); }, // 툭 (바나나를 떨어뜨림)
    rocket: function (c, o, t) { burst(c, o, t, { f: 700, f2: 3600, q: 0.9, dur: 0.6, vol: 0.26, attack: 0.02 }); tone(c, o, t, { f: 260, f2: 1300, dur: 0.45, type: 'sawtooth', vol: 0.1, attack: 0.02 }); }, // 슈웅
    alarm: function (c, o, t) { tone(c, o, t, { f: 1480, dur: 0.07, type: 'square', vol: 0.13 }); }, // 삐 (로켓이 오는 중. 가까울수록 자주)
    boom: function (c, o, t) { tone(c, o, t, { f: 170, f2: 34, dur: 0.42, vol: 0.46 }); burst(c, o, t, { f: 900, f2: 180, type: 'lowpass', dur: 0.4, vol: 0.36 }); tone(c, o, t + 0.1, { f: 980, f2: 260, dur: 0.45, type: 'triangle', vol: 0.14 }); }, // 펑 (로켓에 맞음)
    shield: function (c, o, t) { tone(c, o, t, { f: 440, f2: 990, dur: 0.3, type: 'sine', vol: 0.2, attack: 0.02 }); tone(c, o, t + 0.05, { f: 660, f2: 1480, dur: 0.32, type: 'sine', vol: 0.12, attack: 0.02 }); }, // 위잉 (방패를 켬)
    block: function (c, o, t) { tone(c, o, t, { f: 1320, dur: 0.35, type: 'triangle', vol: 0.22 }); tone(c, o, t, { f: 1980, dur: 0.25, type: 'triangle', vol: 0.12 }); burst(c, o, t, { f: 3200, q: 3, dur: 0.06, vol: 0.16 }); }, // 팅 (막음)
    bell: function (c, o, t) { tone(c, o, t, { f: 1568, dur: 0.2, type: 'triangle', vol: 0.1 }); tone(c, o, t, { f: 2349, dur: 0.12, type: 'sine', vol: 0.05 }); }, // 땡 (건널목 종)
  };
  var GAP = { hit: 120, wall: 220, land: 150, jump: 200, count: 300, gain: 200, pad: 150, mini: 150, boost: 150, click: 40, bell: 300, squash: 300, fall: 600, scrape: 85, ib: 150, ibcue: 150, drag: 150, exceed: 300, exready: 500, box: 250, alarm: 60, boom: 200, block: 200, rocket: 150 }, lastAt = {};
  function play(name) {
    if (!ready() || !FX[name]) return;
    var now = ctx.currentTime * 1000;
    if (now - (lastAt[name] || -1e9) < (GAP[name] || 0)) return; // 같은 소리가 한꺼번에 몰리지 않게
    lastAt[name] = now;
    FX[name](ctx, fxBus || master, ctx.currentTime + 0.005);
  }

  // ---------- 계속 나는 소리: 엔진 · 배기 · 바람 · 타이어 · 부스터 분사 ----------
  // 엔진: 배음이 뒤로 갈수록 작아지는 파형 두 개를 살짝 어긋나게 겹치고(울렁임), 한 옥타브 아래 음을 깔고,
  // 회전수에 맞춰 소리 크기가 잘게 떨리게 해서(털털거림) 전자음 느낌을 줄임. 속도가 오르면 기어가 바뀌며 음이 뚝 떨어졌다 다시 올라감.
  var GEARS = [0, 0.3, 0.56, 0.8, 1.06, 1.4, 2.2];
  function engineHz(speedK, boosting, air) {
    var g = 0; while (g < GEARS.length - 2 && speedK > GEARS[g + 1]) g++;
    var frac = Math.min(1, (speedK - GEARS[g]) / (GEARS[g + 1] - GEARS[g]));
    return 76 + frac * 58 + g * 20 + (boosting ? 16 : 0) + (air ? 24 : 0);
  }
  function buildEngine(c, out) {
    var n = 22, re = new Float32Array(n), im = new Float32Array(n);
    for (var k = 1; k < n; k++) im[k] = (k % 2 ? 1 : 0.6) / Math.pow(k, 1.2);
    var wave = c.createPeriodicWave(re, im);
    var o1 = c.createOscillator(), o2 = c.createOscillator(), sub = c.createOscillator(), lp = c.createBiquadFilter(), trem = c.createGain(), lfo = c.createOscillator(), lfoG = c.createGain(), g = c.createGain();
    o1.setPeriodicWave(wave); o2.setPeriodicWave(wave); sub.type = 'sine'; o1.frequency.value = 74; o2.frequency.value = 74.6; sub.frequency.value = 37;
    lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 0.7; g.gain.value = 0; trem.gain.value = 0.8;
    lfo.type = 'sine'; lfo.frequency.value = 18; lfoG.gain.value = 0.2; lfo.connect(lfoG); lfoG.connect(trem.gain); // 털털거림
    var subG = c.createGain(); subG.gain.value = 0.5;
    o1.connect(lp); o2.connect(lp); sub.connect(subG); subG.connect(lp); lp.connect(trem); trem.connect(g); g.connect(out);
    var mk = function (type, f, q) { var src = c.createBufferSource(), flt = c.createBiquadFilter(), gg = c.createGain(); src.buffer = noise(c); src.loop = true; flt.type = type; flt.frequency.value = f; flt.Q.value = q; gg.gain.value = 0; src.connect(flt); flt.connect(gg); gg.connect(out); return { src: src, flt: flt, g: gg }; };
    var ex = mk('lowpass', 420, 0.7), wind = mk('bandpass', 750, 0.5), jet = mk('lowpass', 1100, 0.7);
    // 타이어: 좁은 대역 두 개(끼익 소리의 음높이)를 겹치고 음높이를 살짝 흔듦
    var t1 = mk('bandpass', 1080, 9), t2 = mk('bandpass', 1680, 7), wob = c.createOscillator(), wobG = c.createGain();
    wob.frequency.value = 7; wobG.gain.value = 70; wob.connect(wobG); wobG.connect(t1.flt.frequency); wobG.connect(t2.flt.frequency);
    var src = [o1, o2, sub, lfo, wob, ex.src, wind.src, jet.src, t1.src, t2.src];
    for (var i = 0; i < src.length; i++) src[i].start();
    return { o1: o1, o2: o2, sub: sub, lp: lp, lfo: lfo, g: g, ex: ex, wind: wind, jet: jet, t1: t1, t2: t2, src: src, outs: [g, ex.g, wind.g, jet.g, t1.g, t2.g] };
  }
  // speedK: 속도 ÷ 평소 최고 속도, slip: 미끄러지는 정도 0~1, boosting: 부스터 중, air: 공중
  function setEngine(e, t, speedK, slip, boosting, air) {
    var f = engineHz(speedK, boosting, air), load = Math.min(1.3, speedK);
    e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f * 1.008, t, 0.05); e.sub.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    e.lfo.frequency.setTargetAtTime(f * 0.25, t, 0.08);
    e.lp.frequency.setTargetAtTime(480 + load * 1500 + (boosting ? 500 : 0), t, 0.1);
    e.g.gain.setTargetAtTime(0.05 + load * 0.05, t, 0.08);
    e.ex.g.gain.setTargetAtTime(0.02 + load * 0.035, t, 0.1); e.ex.flt.frequency.setTargetAtTime(300 + load * 500, t, 0.1);
    e.wind.g.gain.setTargetAtTime(Math.max(0, speedK - 0.45) * 0.07, t, 0.2); e.wind.flt.frequency.setTargetAtTime(500 + speedK * 700, t, 0.2);
    e.jet.g.gain.setTargetAtTime(boosting ? 0.16 : 0, t, 0.1); e.jet.flt.frequency.setTargetAtTime(boosting ? 2600 : 900, t, 0.15);
    var sq = air ? 0 : Math.min(1, slip * 1.4);
    e.t1.g.gain.setTargetAtTime(sq * 0.11, t, 0.04); e.t2.g.gain.setTargetAtTime(sq * 0.07, t, 0.04);
  }
  var eng = null;
  function engineStart() { var c = ensure(); if (!c || eng) return; eng = buildEngine(c, master); }
  function engineSet(speedK, slip, boosting, air) { if (eng && ctx) setEngine(eng, ctx.currentTime, speedK, slip, boosting, air); }
  function engineStop() {
    if (!eng) return;
    for (var i = 0; i < eng.src.length; i++) { try { eng.src[i].stop(); } catch (e) { /* 이미 멈춤 */ } }
    for (var k = 0; k < eng.outs.length; k++) { try { eng.outs[k].disconnect(); } catch (e) { /* 무시 */ } }
    eng = null;
  }

  // ---------- 배경 음악 (메인 화면): 4마디를 되풀이 ----------
  var BPM = 148, STEP = 60 / BPM / 4; // 16분음표 한 칸의 길이(초)
  var CH = [ // 화음: [베이스, 아르페지오 음 4개] (Hz) — C · G · Am · F
    [65.41, [261.63, 329.63, 392.0, 523.25]],
    [49.0, [246.94, 293.66, 392.0, 493.88]],
    [55.0, [220.0, 261.63, 329.63, 440.0]],
    [43.65, [220.0, 261.63, 349.23, 440.0]],
  ];
  var ARP = [0, 2, 1, 2, 3, 2, 1, 2], BASS = [1, 0, 0, 1, 0, 1, 1, 0], LEAD = [3, -1, 2, 3, -1, 1, 2, -1, 3, -1, 2, 1, 2, -1, 3, -1];
  // step번째 칸(0~63)의 소리를 t 시각에 예약
  function musicStep(c, out, t, step) {
    var bar = Math.floor(step / 16) % 4, k = step % 16, ch = CH[bar];
    if (k % 2 === 0) {
      var e = k / 2;
      tone(c, out, t, { f: ch[1][ARP[e]], dur: STEP * 1.9, type: 'triangle', vol: 0.085, attack: 0.012 });
      if (BASS[e]) tone(c, out, t, { f: ch[0] * 2, dur: STEP * 1.8, type: 'triangle', vol: 0.12, attack: 0.01 });
    }
    if (LEAD[k] >= 0 && bar % 2 === 1) tone(c, out, t, { f: ch[1][LEAD[k]] * 2, dur: STEP * 1.1, type: 'sine', vol: 0.05, attack: 0.012 });
    if (k % 8 === 0) tone(c, out, t, { f: 130, f2: 45, dur: 0.14, vol: 0.3 });                       // 큰북
    if (k % 8 === 4) burst(c, out, t, { f: 1800, q: 0.6, dur: 0.11, vol: 0.13 });                     // 작은북
    if (k % 4 === 2) burst(c, out, t, { f: 7000, type: 'highpass', dur: 0.04, vol: 0.05 });           // 심벌
  }
  var mus = null;
  function musicStart() {
    var c = ensure(); if (!c || mus || !musicWanted) return;
    var g = c.createGain(), soft = c.createBiquadFilter(); g.gain.value = 0.8; soft.type = 'lowpass'; soft.frequency.value = 3400; g.connect(soft); soft.connect(fxBus || master); // 높은 소리를 깎아 부드럽게
    mus = { g: g, step: 0, next: c.currentTime + 0.08, timer: 0 };
    mus.timer = setInterval(function () {
      if (!mus || ctx.state !== 'running') return;
      if (mus.next < ctx.currentTime) mus.next = ctx.currentTime + 0.05; // 탭이 잠깐 멈췄다 돌아온 경우
      while (mus.next < ctx.currentTime + 0.3) { musicStep(ctx, mus.g, mus.next, mus.step); mus.step = (mus.step + 1) % 64; mus.next += STEP; }
    }, 70);
  }
  function musicStop() {
    if (!mus) return;
    clearInterval(mus.timer);
    try { mus.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15); } catch (e) { /* 무시 */ }
    var g = mus.g; setTimeout(function () { try { g.disconnect(); } catch (e) { /* 무시 */ } }, 900);
    mus = null;
  }

  function setMuted(m) { muted = !!m; try { localStorage.setItem('kp_mute', muted ? '1' : '0'); } catch (e) { /* 무시 */ } if (master) master.gain.value = muted ? 0 : 0.9; if (muted && hush && !hush.paused) { try { hush.pause(); } catch (e) { /* 무시 */ } } }
  function setMusic(on) { musicWanted = !!on; try { localStorage.setItem('kp_music', on ? '1' : '0'); } catch (e) { /* 무시 */ } if (!on) musicStop(); }

  root.Sfx = {
    supported: !!AC, unlock: unlock, play: play, engineStart: engineStart, engineSet: engineSet, engineStop: engineStop,
    musicStart: musicStart, musicStop: musicStop, setMusic: setMusic, musicOn: function () { return musicWanted; },
    setMuted: setMuted, muted: function () { return muted; }, state: function () { return ctx ? ctx.state : 'none'; },
    FX: FX, musicStep: musicStep, STEP: STEP, buildEngine: buildEngine, setEngine: setEngine, engineHz: engineHz, // 시험용
  };
})(typeof self !== 'undefined' ? self : this);
