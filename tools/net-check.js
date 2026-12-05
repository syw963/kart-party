// 네트워크 보간 검사: 진짜 브라우저에서 봇들을 '멀리 있는 폰'처럼 취급해서, 그 소식에 지연 · 흔들림 · 몰림을 넣고
// 내 화면에 그려진 다른 차의 자리가 (1) 실제 자리와 얼마나 어긋나는지 (2) 화면마다 매끄럽게 움직이는지(끊김 · 순간이동 · 뒤로 감)를 잼.
const B = require('./browser.js'), Track = require('../public/track.js');
const NETS = {
  '지연 없음': null,
  '좋은 와이파이(3±3ms)': { up: 2, upJ: 4, down: 2, downJ: 4 },
  '보통 와이파이(10±10ms, 가끔 60ms 몰림)': { up: 5, upJ: 15, down: 5, downJ: 15, spikeP: 0.01, spikeMs: 60 },
  '상대 폰이 30fps(소식 간격 33ms)': { up: 5, upJ: 15, down: 5, downJ: 15, spikeP: 0.01, spikeMs: 60, sendMs: 33 },
  '가끔 크게 끊김(10±10ms, 5초에 한 번쯤 150~450ms 몰림)': { up: 5, upJ: 15, down: 5, downJ: 15, spikeP: 0.003, spikeMs: 300 },
  '나쁜 와이파이(30±30ms, 3%는 100~300ms 몰림)': { up: 15, upJ: 45, down: 15, downJ: 45, spikeP: 0.03, spikeMs: 200 },
  '쓸 수 없는 수준(80±60ms, 5%는 400ms 몰림)': { up: 50, upJ: 90, down: 50, downJ: 90, spikeP: 0.05, spikeMs: 400 },
};
function analyze(r) {
  const W = B.COLS.length, t = B.col(r, 't'), now = B.col(r, 'now');
  const truth = new Map(r.truth.map(([id, h]) => [id, h])), cur = new Map();
  const at = (id, tt) => { // 실제 자리 (시각 tt)
    const h = truth.get(id); if (!h) return null; let c = cur.get(id) || 0;
    while (c + 4 < h.length && h[c + 4] <= tt) c += 4; while (c > 0 && h[c] > tt) c -= 4; cur.set(id, c);
    if (c + 4 >= h.length || h[c] > tt) return null;
    const f = (tt - h[c]) / Math.max(1e-6, h[c + 4] - h[c]); return [h[c + 1] + (h[c + 5] - h[c + 1]) * f, h[c + 2] + (h[c + 6] - h[c + 2]) * f];
  };
  const err = [], jerk = [], prev = new Map(); let hitch = 0, tele = 0, back = 0, frames = 0, worst = null;
  for (let q = 0; q < r.oth.length; q += 8) {
    const k = r.oth[q], id = r.oth[q + 1], x = r.oth[q + 2], z = r.oth[q + 4], seen = r.oth[q + 6];
    if (!seen) { prev.delete(id); continue; }
    const tr = at(id, t[k] - 1000 / 120); if (!tr) { prev.delete(id); continue; }
    const p = prev.get(id); prev.set(id, { k, x, z, tx: tr[0], tz: tr[1] });
    if (t[k] - t[0] < 6000) continue; // 출발 전 · 직후는 뺌
    err.push(Math.hypot(x - tr[0], z - tr[1]));
    if (!p || p.k !== k - 1) continue;
    const mx = x - p.x, mz = z - p.z, ux = tr[0] - p.tx, uz = tr[1] - p.tz, um = Math.hypot(ux, uz);
    if (um > 3) continue; // 실제로 순간이동(복귀)한 것
    const j = Math.hypot(mx - ux, mz - uz); jerk.push(j); frames++;
    if (j > 0.3) hitch++; if (j > 1) tele++;
    if (um > 0.1 && (mx * ux + mz * uz) / um < -0.03) back++;
    if (!worst || j > worst.j) worst = { j, t: (t[k] - t[0]) / 1000, id };
  }
  const pc = (a, q) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
  let ce = []; for (let i = 0; i < r.n; i++) if (t[i] - t[0] > 6000) ce.push(Math.abs(now[i] - t[i]));
  return { err50: pc(err, 0.5), err95: pc(err, 0.95), err99: pc(err, 0.99), errMax: pc(err, 1), j50: pc(jerk, 0.5), j95: pc(jerk, 0.95), j99: pc(jerk, 0.99), jMax: pc(jerk, 1), hitch, tele, back, frames, clock: pc(ce, 0.5), clockMax: pc(ce, 1), worst };
}
module.exports = { analyze, NETS };
if (require.main === module) (async () => {
  const ids = (process.env.TRACKS || 'blue,twin').split(','), hz = +(process.env.HZ || 60), names = Object.keys(NETS).filter((n) => !process.env.NET || n.includes(process.env.NET));
  console.log('다른 차 5대(봇 실력 2), 화면 ' + hz + 'Hz. 어긋남 = 그려진 자리와 실제 자리의 거리(m), 끊김 = 한 화면 사이에 실제 움직임과 다르게 움직인 거리(m)');
  console.log(['코스', '통신', '어긋남 중간/95%/최대', '끊김 95%/99%/최대', '0.3m↑ 끊김', '1m↑ 순간이동', '뒤로 감', '시계 오차 ms', '(화면 수)'].join('\t'));
  for (const id of ids) for (const nm of names) {
    const r = await B.run({ track: id, bots: 5, level: 2, laps: 1, pat: { kind: 'fixed', ms: 1000 / hz }, net: NETS[nm], others: true, maxSec: 200 }), a = analyze(r);
    console.log([id, nm, a.err50.toFixed(2) + ' / ' + a.err95.toFixed(2) + ' / ' + a.errMax.toFixed(2), a.j95.toFixed(3) + ' / ' + a.j99.toFixed(3) + ' / ' + a.jMax.toFixed(2), a.hitch, a.tele, a.back, a.clock.toFixed(1) + ' (최대 ' + a.clockMax.toFixed(0) + ')', a.frames].join('\t') + (process.env.VERBOSE && a.worst ? '\t가장 큰 끊김 t=' + a.worst.t.toFixed(1) + ' 차' + a.worst.id : ''));
  }
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
