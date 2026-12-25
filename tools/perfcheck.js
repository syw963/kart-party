// 버벅임 재기: 폰 화면이 한 장을 그리는 데 드는 일을 코스마다 재서 표로.
//  혼자 연습 화면(practice.html)을 가짜 시계로 돌림(tools/browser.js) → 언제 돌려도 똑같은 경기라서, 고치기 전과 후를 그대로 견줄 수 있음
//
//  node tools/perfcheck.js                    모든 코스
//  node tools/perfcheck.js bazaar blue        고른 코스만
//  KART_ROOT=다른 폴더/public                  그 판을 잼 (예전 판과 비교)
//  LITE=1       '가벼운 그래픽'을 켜고 잼
//  ITEM=1       아이템전으로 잼
//  LINE=1       라인 연습(바닥 화살표)을 켜고 잼
//  BOTS=7  LVL=3  SECS=60(경기를 이만큼만)  EVERY=15(몇 장마다 진짜로 그려 볼지)
//  SLOW=4       폰처럼 느린 CPU 흉내 (배수)
//  PROF=1       계산 시간을 많이 쓴 함수까지
//  OUT=파일.json 결과를 파일로도
//
//  표 읽는 법 (값은 이 컴퓨터의 것. 폰과 숫자는 다르고, 앞뒤 비교용)
//   명령 · 삼각형 : 한 장을 그릴 때 그리기 명령 수 · 삼각형 수의 평균 / 95% / 최대 (뒤를 비추는 작은 화면 포함)
//   화면 계산     : 한 장마다 주행 화면(game.js)이 쓰는 계산 시간(ms), 그리기 명령을 만드는 시간은 '명령 만들기'로 따로
//   봇 계산       : 한 장마다 봇 운전에 쓰는 시간 (혼자 연습에서만 폰이 함. 여럿이 할 때는 서버가 함)
//   그리기        : 그리기가 다 끝날 때까지 기다린 시간(ms). '점 없이'는 화면을 아주 작게 해서 잰 것 = 모양(삼각형)에 드는 몫
//   코스 만들기   : 경기를 시작할 때 코스를 짓는 시간 · 첫 장에 걸린 시간 (시작할 때 멈칫하는 길이)
'use strict';
const fs = require('fs'), B = require('./browser.js'), Track = require('../public/track.js');
const E = process.env, BOTS = +(E.BOTS || 7), LVL = +(E.LVL || 3), SECS = +(E.SECS || 60), EVERY = +(E.EVERY || 15), SLOW = +(E.SLOW || 1);

// 페이지 안의 계측기
function probe(o) {
  const real = window.__real, P = window.__pf = { bots: 0, frame: 0, sub: 0, build: 0, rows: [], main: [0, 0], rear: [0, 0], draw: false };
  const si = window.setInterval; window.setInterval = (cb, ms, ...a) => si((...b) => { const t = real(); cb(...b); P.bots += real() - t; }, ms, ...a);
  const ra = window.requestAnimationFrame; window.requestAnimationFrame = (cb) => ra((v) => { const t = real(); cb(v); P.frame += real() - t; });
  const S = window.__practice.S; Object.assign(S, { track: o.track, bots: o.bots, level: o.level, laps: 9, bump: true, ban: true });
  if (o.lite != null) S.lite = !!o.lite;
  if (o.item) S.item = true;
  S.line = !!o.line;
  const t0 = real(); window.__practice.watch(true); window.__practice.start(); P.build = real() - t0;
  const d = window.__game.debug(), r = d.renderer, gl = r.getContext(), px = new Uint8Array(4), orig = r.render.bind(r);
  const fin = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // 한 점을 읽어 오면 그리기가 다 끝날 때까지 기다림
  P.orig = orig; P.fin = fin;
  r.render = (s, c) => {
    if (!P.draw) return;
    const a = real(); orig(s, c); P.sub += real() - a;
    const k = c === d.camera ? P.main : P.rear; k[0] += r.info.render.calls; k[1] += r.info.render.triangles;
  };
  // n장 돌리면서 every장마다 진짜로 그려 봄
  P.go = (n, every) => {
    for (let k = 0; k < n; k++) {
      P.bots = P.frame = P.sub = 0; P.main = [0, 0]; P.rear = [0, 0]; P.draw = P.rows.length % every === 0;
      window.__adv(1000 / 60);
      const g = window.__game.debug(); if (!g.running || g.phase !== 'race') return false;
      const row = [P.bots, P.frame - P.sub, P.draw ? P.sub : -1, P.main[0], P.main[1], P.rear[0], P.rear[1], -1, -1];
      if (P.draw) {
        fin(); let a = real(); orig(g.scene, g.camera); fin(); row[7] = real() - a;
        r.setViewport(0, 0, 4, 2); a = real(); orig(g.scene, g.camera); fin(); row[8] = real() - a; r.setViewport(0, 0, g.gw, g.gh);
      }
      P.rows.push(row);
    }
    return true;
  };
  P.first = (() => { const a = real(); P.draw = true; window.__adv(16); fin(); return real() - a; })();
}
const stat = (a) => { const s = a.slice().sort((x, y) => x - y), n = s.length || 1; return { avg: a.reduce((x, y) => x + y, 0) / n, p95: s[Math.min(n - 1, Math.floor(n * 0.95))] || 0, max: s[n - 1] || 0 }; };

async function one(track) {
  const page = await B.open({ dsf: 2 }), cdp = await page.context().newCDPSession(page);
  if (SLOW > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
  await page.evaluate(probe, { track, bots: BOTS, level: LVL, lite: E.LITE ? 1 : null, item: E.ITEM === '1', line: E.LINE === '1' }); await B.settle(page);
  if (E.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 300 }); await cdp.send('Profiler.start'); }
  const total = Math.round((4.5 + SECS) * 60); let n = 0;
  while (n < total && await page.evaluate(([n, e]) => window.__pf.go(n, e), [60, EVERY])) n += 60;
  const prof = E.PROF ? (await cdp.send('Profiler.stop')).profile : null;
  const r = await page.evaluate(() => { const P = window.__pf, d = window.__game.debug(), i = d.renderer.info; return { rows: P.rows, build: P.build, first: P.first, progs: i.programs.length, geos: i.memory.geometries, tex: i.memory.textures, px: d.renderer.domElement.width * d.renderer.domElement.height }; });
  const err = page.errors.filter((e) => !/GPU stall|swiftshader|fallback/i.test(e)); await page.context().close();
  const run = r.rows.slice(270), dr = run.filter((q) => q[2] >= 0), rear = dr.filter((q) => q[5] > 0);
  return { track, frames: run.length, calls: stat(dr.map((q) => q[3] + q[5])), tris: stat(dr.map((q) => q[4] + q[6])), mainCalls: stat(dr.map((q) => q[3])).avg, mainTris: stat(dr.map((q) => q[4])).avg, rearPct: rear.length / (dr.length || 1) * 100,
    bots: stat(run.map((q) => q[0])), js: stat(run.map((q) => q[1])), sub: stat(dr.map((q) => q[2])), draw: stat(dr.map((q) => q[7])), geo: stat(dr.map((q) => q[8])), build: r.build, first: r.first, progs: r.progs, geos: r.geos, tex: r.tex, px: r.px, err, top: prof && topFns(prof) };
}
// 계산 시간을 많이 쓴 함수 (자기 몫만)
function topFns(prof) {
  const self = new Map(), by = new Map(prof.nodes.map((n) => [n.id, n])); let busy = 0;
  prof.samples.forEach((id, i) => { const dt = prof.timeDeltas[i] || 0, f = by.get(id).callFrame; if (/^\((idle|program|root)\)$/.test(f.functionName) || f.functionName === 'readPixels') return; busy += dt; const k = (f.functionName || '(이름 없음)') + ' ' + (f.url || '').split('/').pop().split('?')[0] + ':' + (f.lineNumber + 1); self.set(k, (self.get(k) || 0) + dt); });
  return [...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => [k, +(v / busy * 100).toFixed(1)]);
}
const f0 = (v) => Math.round(v), f2 = (v) => v.toFixed(2);
(async () => {
  const ids = process.argv.slice(2), out = [];
  console.log('코스 | 명령 평균/95%/최대 | 삼각형(천) 평균/95%/최대 | 뒤 화면 % | 화면 계산 평균/95%/최대 | 명령 만들기 | 봇 계산 | 그리기 평균/최대 | 점 없이 | 코스 만들기 | 첫 장 | 셰이더/모양/무늬');
  for (const id of ids.length ? ids : Track.list().map((t) => t.id)) {
    const r = await one(id); out.push(r);
    console.log([id, `${f0(r.calls.avg)}/${f0(r.calls.p95)}/${f0(r.calls.max)}`, `${f0(r.tris.avg / 1e3)}/${f0(r.tris.p95 / 1e3)}/${f0(r.tris.max / 1e3)}`, f0(r.rearPct), `${f2(r.js.avg)}/${f2(r.js.p95)}/${f2(r.js.max)}`, f2(r.sub.avg), f2(r.bots.avg), `${f0(r.draw.avg)}/${f0(r.draw.max)}`, f2(r.geo.avg), f0(r.build), f0(r.first), `${r.progs}/${r.geos}/${r.tex}`].join(' | '));
    if (r.top) for (const [k, v] of r.top) console.log('    ' + v + '% ' + k);
    if (r.err.length) console.log('  오류:', r.err.slice(0, 5));
    if (E.OUT) fs.writeFileSync(E.OUT, JSON.stringify(out, null, 1));
  }
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
