// 주행 중 화면(미니맵 등 화면 위 표시 포함)을 그대로 찍는 도구: node tools/hud-shot.js <저장 폴더> <코스:초[:봇 수]> ...
// (봇이 내 차를 몰고 그 시간만큼 달린 뒤의 폰 화면 한 장. 화면 위 표시를 고친 뒤 눈으로 확인하는 용도)
const B = require('./browser.js'), path = require('path');
(async () => {
  const [dir, ...specs] = process.argv.slice(2), dsf = +(process.env.DSF || 2);
  for (const sp of specs) {
    const [id, sec, bots] = sp.split(':');
    const page = await B.open({ w: +(process.env.W || 844), h: +(process.env.H || 390), dsf });
    await page.evaluate(([id, bots]) => { const S = window.__practice.S; S.track = id; S.bots = bots; S.laps = 1; window.__practice.watch(true); window.__practice.start(); }, [id, +(bots || 3)]); await B.settle(page);
    const n = Math.round((+sec + 4) * 60); // (출발 신호 약 4초 포함)
    await page.evaluate(() => { const r = window.__game.debug().renderer; window.__render = r.render; r.render = () => {}; }); // 가는 동안은 3D를 안 그림 (빨리 감기)
    for (let k = 0; k < n; k += 600) await page.evaluate((m) => { for (let i = 0; i < m; i++) window.__adv(1000 / 60); }, Math.min(600, n - k));
    await page.evaluate(() => { window.__game.debug().renderer.render = window.__render; window.__adv(1000 / 60); window.__adv(1000 / 60); });
    const file = path.join(dir, 'hud-' + id + '-' + sec + '.png'); await page.screenshot({ path: file });
    console.log(file, page.errors.filter((e) => !/GPU stall/.test(e)).slice(0, 2)); await page.context().close();
  }
  await B.close();
})().catch((e) => { console.error(e); process.exit(1); });
