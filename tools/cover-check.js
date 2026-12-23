// 길 덮임 검사: 진짜 브라우저에서 봇이 내 차를 몰게 하고 실제로 화면을 그려서, 길바닥이어야 할 자리에 잔디(땅바닥)나 강이 찍히는지 봄.
//  땅과 강을 잠깐 형광 분홍으로 칠하고, 0.2초마다 앞길(4~60m, 길 폭을 가로질러 7줄)의 점들이 화면에 찍힌 자리의 색을 읽음.
//  분홍(255, 0, 255)이면 '길 위에 잔디가 덮였다'는 뜻. 네온 시티의 연석도 분홍(255, 61, 242)이라 초록 값을 좁게 봄. (벽 · 지형지물 · 다른 차에 가린 점은 분홍이 아니라서 안 셈)
//   node tools/cover-check.js [코스 ...]     (VERBOSE=1: 덮인 자리 목록, KART_ROOT=다른 판의 public 폴더)
const B = require('./browser.js'), Track = require('../public/track.js');
async function check(id) {
  const page = await B.open({});
  const out = await page.evaluate(async (id) => {
    const THREE = await import('/vendor/three.module.min.js'), g = window.__game, S = window.__practice.S, Tr = window.Track;
    S.track = id; S.bots = 0; S.level = 1; S.laps = 1; window.__practice.watch(true); window.__practice.start(); await window.__settle();
    let d = g.debug(); const real = d.renderer.render.bind(d.renderer); d.renderer.render = () => {};
    const world = d.scene.children.find((o) => o.children.some((c) => c.name === 'walls')), T = d.T, gl = d.renderer.getContext();
    // 땅 · 강: 그리는 순서와 깊이 설정은 그대로 두고 색만 형광 분홍으로 (이름이 없는 옛 판은 생김새로 찾음)
    for (const o of world.children) { const isGround = o.name === 'ground' || (o.geometry && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width > 1000);
      const isRiver = o.name === 'river'; if (!isGround && !isRiver) continue;
      const m = o.material; m.map = null; m.vertexColors = false; m.color.set(0); if (m.emissive) m.emissive.set(0xff00ff); else m.color.set(0xff00ff); m.fog = false; m.needsUpdate = true; } // (재료를 바꿔 끼우면 그리는 순서가 달라지므로 같은 재료의 색만 바꿈)
    { const c = world.children.find((o) => o.name === 'campus'), pink = new THREE.MeshBasicMaterial({ color: 0xff00ff, fog: false }); if (c) for (const o of c.children) if (o.name === 'campus-ground') o.material = pink; } // 원본 캠퍼스의 땅
    d.scene.fog = null;
    const v = new THREE.Vector3(), px = new Uint8Array(4), rows = [], AHEAD = [4, 8, 12, 16, 22, 28, 36, 46, 60]; let n = 0, pts = 0, bad = 0;
    for (let k = 0; k < 60 * 400; k++) {
      window.__adv(1000 / 60); d = g.debug(); if (!d.running || !d.me || d.finished || d.phase !== 'race') break;
      if (k < 240 || k % 12) continue;
      const me = d.me, cam = d.camera; if (me.hi < 0 || (T.wp && T.wp[me.hi]) || Math.abs(me.d) > T.hw[me.hi] + 1) continue;
      real(d.scene, cam); n++; const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight; let here = 0;
      for (const a of AHEAD) { const i2 = ((Math.round((me.s + a) / T.ds) % T.N) + T.N) % T.N, hw = T.hw[i2] - 0.6;
        if ((T.p2p && me.s + a > T.len) || Tr.hidden(T, me.s + a) || (T.wp && T.wp[i2]) || (T.gap && T.gap[i2])) continue; // (끊긴 자리에는 길이 없음)
        { const b = Tr.bareAt && Tr.bareAt(T, T, me.s + a); if (b && b.kind !== 'in') continue; } // 트랙을 걷어내고 진짜 땅 · 도로를 달리는 구간은 땅이 곧 길
        for (let q = -3; q <= 3; q++) { const dd = hw * q / 3, p = Tr.posAt(T, me.s + a, dd); if (Math.abs(p.y - me.y) > 12) continue;
          v.set(p.x, p.y + dd * (T.bk ? Tr.bankAt(T, me.s + a) : 0) + 0.02, p.z).project(cam); if (v.z > 1 || Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98) continue;
          gl.readPixels(Math.round((v.x * 0.5 + 0.5) * (W - 1)), Math.round((v.y * 0.5 + 0.5) * (H - 1)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); pts++;
          if (px[0] > 235 && px[1] < 25 && px[2] > 235) { bad++; here++; } } }
      if (here) rows.push({ t: k / 60, s: me.s, d: me.d, n: here });
    }
    return { n, pts, bad, rows };
  }, id);
  const errors = page.errors.filter((e) => !/GPU stall/.test(e)); await page.context().close();
  return Object.assign(out, { errors });
}
module.exports = { check };
if (require.main === module) (async () => {
  const ids = process.argv.length > 2 ? process.argv.slice(2) : Track.list().map((x) => x.id), V = !!process.env.VERBOSE; let tot = 0;
  console.log(['코스', '그린 화면', '본 점', '잔디가 덮은 점', '덮인 화면'].join('\t'));
  for (const id of ids) { const r = await check(id); tot += r.bad;
    console.log([id, r.n, r.pts, r.bad + ' (' + (100 * r.bad / Math.max(1, r.pts)).toFixed(2) + '%)', r.rows.length].join('\t'));
    if (r.errors.length) console.log('  오류:', r.errors.slice(0, 3));
    if (V) { const seg = []; for (const q of r.rows) { const l = seg[seg.length - 1]; if (l && q.s - l.s1 < 25 && q.s >= l.s1) { l.s1 = q.s; l.n += q.n; } else seg.push({ s0: q.s, s1: q.s, n: q.n }); } console.log('  ' + seg.map((q) => 's ' + q.s0.toFixed(0) + '~' + q.s1.toFixed(0) + ' (' + q.n + ')').join(', ')); } }
  console.log(tot ? '잔디가 길을 덮은 점 ' + tot + '곳' : '잔디가 길을 덮은 곳 없음');
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
