// 카메라 흔들림 검사: 진짜 브라우저에서 봇이 내 차를 몰게 하고, 매 화면의 카메라 방향 · 내 차가 화면에 찍히는 자리를 기록해서
// '의도한 흔들림(부스터 · 착지 · 충돌)'을 뺀 나머지 떨림을 잼.
const B = require('./browser.js'), Track = require('../public/track.js');
const DEG = 180 / Math.PI, H_PX = 390;
function analyze(r) {
  const n = r.n, c = (k) => B.col(r, k), t = c('t'), fx = c('fx'), fy = c('fy'), fz = c('fz'), ny = c('ny'), nx = c('nx'), shake = c('shake'), s = c('s'), d = c('d'), air = c('air'), v = c('v'), pitchK = c('pitch'), roll = c('roll'), cy = c('cy'), ky = c('ky');
  const yaw = new Float64Array(n), pit = new Float64Array(n);
  for (let i = 0; i < n; i++) { yaw[i] = Math.atan2(fx[i], fz[i]) * DEG; pit[i] = Math.asin(Math.max(-1, Math.min(1, fy[i]))) * DEG; }
  for (let i = 1; i < n; i++) { let dd = yaw[i] - yaw[i - 1]; while (dd > 180) { yaw[i] -= 360; dd -= 360; } while (dd < -180) { yaw[i] += 360; dd += 360; } }
  const quiet = new Uint8Array(n); // 의도한 흔들림이 없는 화면
  for (let i = 0; i < n; i++) quiet[i] = shake[i] < 0.004 ? 1 : 0;
  const W = Math.max(2, Math.round(0.12 / ((t[n - 1] - t[0]) / 1000 / n))); // ±0.12초
  const resid = (a) => { const o = new Float64Array(n); for (let i = W; i < n - W; i++) { let m = 0; for (let k = -W; k <= W; k++) m += a[i + k]; o[i] = a[i] - m / (2 * W + 1); } return o; };
  // 떨림 = 2차 차분(가속)의 부호가 화면마다 뒤집히는 성분. 매끄러운 움직임(굽이 · 언덕)은 여기 안 잡힘
  const snap = (a) => { const o = new Float64Array(n); for (let i = 1; i < n - 1; i++) o[i] = Math.abs(a[i + 1] - 2 * a[i] + a[i - 1]); return o; };
  const ok = (i) => { for (let k = -W; k <= W; k++) if (!quiet[Math.max(0, Math.min(n - 1, i + k))]) return false; return true; };
  const stat = (a, name, unit, thr) => {
    const vals = [], worst = []; for (let i = W; i < n - W; i++) if (ok(i)) { vals.push(a[i]); if (a[i] > thr) worst.push(i); }
    vals.sort((x, y) => x - y); const p = (q) => vals[Math.min(vals.length - 1, Math.floor(vals.length * q))] || 0;
    return { name, unit, p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1), over: worst.length, worst };
  };
  const res = {
    pitSnap: stat(snap(pit), '카메라 위아래 튐', '°/화면²', 0.25), yawSnap: stat(snap(yaw), '카메라 좌우 튐', '°/화면²', 0.5),
    nySnap: stat(snap(ny).map((x) => x * H_PX / 2), '내 차 화면 위아래 튐', 'px', 2.5), nxSnap: stat(snap(nx).map((x) => x * 844 / 2), '내 차 화면 좌우 튐', 'px', 4),
    rollSnap: stat(snap(roll).map((x) => x * DEG), '화면 기울기 튐', '°', 0.15),
    dirSnap: stat((() => { const o = new Float64Array(n); for (let i = 1; i < n - 1; i++) o[i] = Math.hypot(fx[i + 1] - 2 * fx[i] + fx[i - 1], fy[i + 1] - 2 * fy[i] + fy[i - 1], fz[i + 1] - 2 * fz[i] + fz[i - 1]) * DEG; return o; })(), '카메라 방향 튐(말린 길 포함)', '°', 0.5),
  };
  let sh = 0; for (let i = 0; i < n; i++) if (!quiet[i]) sh++;
  res.shakeFrac = sh / n; res.n = n;
  res.where = (i) => 's=' + s[i].toFixed(0) + ' d=' + d[i].toFixed(1) + ' v=' + v[i].toFixed(0) + (air[i] ? ' 공중' : '') + ' t=' + ((t[i] - t[0]) / 1000).toFixed(1);
  return res;
}
module.exports = { analyze };
if (require.main === module) (async () => {
  const ids = (process.env.TRACKS ? process.env.TRACKS.split(',') : Track.list().filter((x) => !x.drill).map((x) => x.id)), hz = +(process.env.HZ || 60), level = +(process.env.LEVEL || 1), V = !!process.env.VERBOSE;
  console.log('주사율 ' + hz + 'Hz, 봇 실력 ' + level + ' — 값은 p99 / 최대 (넘은 화면 수)');
  console.log(['코스', '위아래튐°', '좌우튐°', '차 위아래px', '차 좌우px', '기울기°', '방향튐°', '흔들림효과%'].join('\t'));
  const tot = {};
  for (const id of ids) {
    const r = await B.run({ track: id, bots: 0, laps: 1, level, pat: { kind: 'fixed', ms: 1000 / hz }, maxSec: 420 }), a = analyze(r);
    const f = (x) => x.p99.toFixed(2) + ' / ' + x.max.toFixed(2) + ' (' + x.over + ')';
    console.log([id, f(a.pitSnap), f(a.yawSnap), f(a.nySnap), f(a.nxSnap), f(a.rollSnap), f(a.dirSnap), (a.shakeFrac * 100).toFixed(1)].join('\t'));
    for (const k of ['pitSnap', 'yawSnap', 'nySnap', 'nxSnap', 'rollSnap', 'dirSnap']) { tot[k] = (tot[k] || 0) + a[k].over; if (V) { const w = a[k].worst; let last = -99; for (const i of w) { if (i - last > 20) console.log('    ' + a[k].name + ': ' + a.where(i)); last = i; } } }
  }
  console.log('넘은 화면 수 합계', JSON.stringify(tot));
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
