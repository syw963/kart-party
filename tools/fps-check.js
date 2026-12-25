// 화면 주사율이 달라도 같은 주행이 나오는지: 진짜 브라우저에서 게임 루프를 주사율별로 돌려 완주 시간을 비교
const B = require('./browser.js'), Track = require('../public/track.js');
const PATS = { '60Hz': { kind: 'fixed', ms: 1000 / 60 }, '30Hz': { kind: 'fixed', ms: 1000 / 30 }, '20Hz': { kind: 'fixed', ms: 50 }, '10Hz': { kind: 'fixed', ms: 100 }, '90Hz': { kind: 'fixed', ms: 1000 / 90 }, '120Hz': { kind: 'fixed', ms: 1000 / 120 }, '144Hz': { kind: 'fixed', ms: 1000 / 144 }, '240Hz': { kind: 'fixed', ms: 1000 / 240 },
  '들쭉날쭉(8~40ms)': { kind: 'jitter', lo: 8, hi: 40 }, '멈칫(2%가 150ms)': { kind: 'spiky', ms: 1000 / 60, p: 0.02, spike: 150 } };
(async () => {
  const ids = (process.env.TRACKS ? process.env.TRACKS.split(',') : Track.list().filter((x) => !x.drill).map((x) => x.id)), names = Object.keys(PATS), out = {};
  console.log(['코스'].concat(names).join('\t'));
  for (const id of ids) {
    const row = [id]; out[id] = {};
    for (const nm of names) {
      const r = await B.run({ track: id, bots: 0, laps: 1, pat: PATS[nm], maxSec: 420 });
      const fin = r.state.players[0].fin, hit = B.col(r, 'hit'); let walls = 0; for (let i = 1; i < r.n; i++) if (hit[i] > 5 && !(hit[i - 1] > 5)) walls++;
      out[id][nm] = { fin, walls, err: r.errors.filter((e) => !/GPU stall/.test(e)).length };
      row.push(fin == null ? '미완주' : (fin / 1000).toFixed(2) + (walls ? ' (벽' + walls + ')' : ''));
    }
    console.log(row.join('\t'));
  }
  if (process.env.JSON) require('fs').writeFileSync(process.env.JSON, JSON.stringify(out));
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
