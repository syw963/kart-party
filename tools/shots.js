// 코스의 특정 자리를 진짜 게임 화면(3D)으로 찍어 보는 도구: node tools/shots.js <저장 폴더> <코스:s:d[:높이[:뒤로]]> ...  (s 자리에 'x,z,방향(도),높이'를 써도 됨)
// (비스듬히 위에서 내려다본 모습. 벽 · 연석 · 길 바닥이 실제 계산과 맞게 그려졌는지 눈으로 확인하는 용도)
const B = require('./browser.js'), path = require('path');
(async () => {
  const [dir, ...specs] = process.argv.slice(2); let page = null, cur = null;
  for (const sp of specs) {
    const [id, s, d, h, back] = sp.split(':');
    if (id !== cur) { if (page) await page.context().close(); page = await B.open({ w: 1100, h: 700 }); cur = id;
      await page.evaluate((id) => { const S = window.__practice.S; S.track = id; S.bots = 0; S.laps = 1; window.__practice.watch(true); window.__practice.start(); }, id); await B.settle(page); await page.evaluate(() => { for (let k = 0; k < 20; k++) window.__adv(16.7); }); }
    await page.evaluate(([s, d, h, back, xz]) => {
      const g = window.__game.debug(), T = g.T, Track = window.Track, cam = g.camera; let p, tx, tz, y;
      if (xz) { p = { x: xz[0], z: xz[1] }; tx = Math.sin(xz[2] * Math.PI / 180); tz = Math.cos(xz[2] * Math.PI / 180); y = xz[3] || 0; } // (x, z, 보는 방향(도), 높이)를 직접 준 경우
      else { p = Track.posAt(T, s, d); const i = Math.round(s / T.ds) % T.N; tx = T.tx[i]; tz = T.tz[i]; y = Track.yAt(T, s); }
      for (const el of document.querySelectorAll('body > *')) if (!el.querySelector('canvas') && el.tagName !== 'CANVAS' && el.tagName !== 'SCRIPT') el.style.visibility = 'hidden';
      cam.up.set(0, 1, 0); cam.position.set(p.x - tx * back, y + h, p.z - tz * back); cam.lookAt(p.x + tx * 4, y, p.z + tz * 4); cam.fov = 60; cam.updateProjectionMatrix();
      g.scene.traverse((m) => { if (m.name === 'props') m.visible = true; }); // (멀어서 꺼 둔 자잘한 장식도 켬: 카메라만 옮겨 찍으므로)
      g.renderer.render(g.scene, cam);
    }, [+s, +d || 0, +(h || 30), +(back || 22), /,/.test(s) ? s.split(',').map(Number) : null]);
    const file = path.join(dir, id + '-' + s.replace(/,/g, '_') + '.png'); await page.screenshot({ path: file }); console.log(file, page.errors.filter((e) => !/GPU stall/.test(e)).slice(0, 2));
  }
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
