// 모든 코스를 여러 운전 방식으로 주행하고 이상한 순간을 표로 보여 줌
// node tools/drive-sim.js [코스id...]   LAPS=2 VERBOSE=1 DRV=center,hugL JSON=out.json KT=카트 종류(0~4)
'use strict';
const { Track, DRIVERS, simulate, group } = require('./sim.js');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Track.list().filter((t) => !t.drill).map((t) => t.id);
const LAPS = Number(process.env.LAPS) || 2, VERB = !!process.env.VERBOSE;
const keys = process.env.DRV ? process.env.DRV.split(',') : Object.keys(DRIVERS);
const KINDS = [['stuck', '끼임'], ['off', '벽뚫음'], ['nan', 'NaN'], ['sjump', '순간이동'], ['level', '층튐'], ['pop', '툭밀림'], ['kink', '턱'], ['micro', '살짝뜸'], ['yaw', '확돎'], ['wall', '벽'], ['dip', '급감속'], ['air', '점프'], ['flat', '납작'], ['fall', '추락']];
const all = [], tot = {};
for (const id of ids) {
  const T = Track.build(id);
  console.log(`\n=== [${id}] ${T.name} (${T.len.toFixed(0)}m, ${T.p2p ? '편도' : LAPS + '바퀴'}) ===`);
  for (const k of keys) {
    const drv = DRIVERS[k];
    if (drv.o && drv.o.easy && !T.links.some((L) => L.long)) continue;
    const st = simulate(id, k, { laps: LAPS, kt: Number(process.env.KT) || 0 }); // KT: 카트 종류 (0 기본 … 4 몸싸움)
    const e = st.ev, cnt = {}; for (const [f] of KINDS) { cnt[f] = e[f].length; tot[f] = (tot[f] || 0) + cnt[f]; }
    all.push({ id, drv: k, done: st.finished, t: +st.t.toFixed(1), avg: +st.avgSp.toFixed(1), max: +st.maxSp.toFixed(1), cnt, ev: e });
    console.log(`${drv.name.padEnd(12)} ${drv.kind === 'chaos' ? '      ' : st.finished ? '완주  ' : '못끝냄'} ${st.t.toFixed(1).padStart(6)}s 평균 ${st.avgSp.toFixed(1)} 최고 ${st.maxSp.toFixed(1)} | ` + KINDS.map(([f, nm]) => `${nm} ${cnt[f]}`).join(' '));
    if (VERB) for (const [f, nm] of KINDS) { if (f === 'air' || !e[f].length) continue; const gs = group(e[f]); console.log('     ', nm, gs.slice(0, 10).map((q) => `s${q.s0}${q.s1 > q.s0 ? '~' + q.s1 : ''}×${q.n} ${JSON.stringify(Object.assign({}, q.items[0], { s: undefined, t: undefined }))}`).join(' | ')); }
  }
}
console.log('\n합계: ' + KINDS.map(([f, nm]) => `${nm} ${tot[f]}`).join(' '));
if (process.env.JSON) require('fs').writeFileSync(process.env.JSON, JSON.stringify(all));
