// 타임어택 기록 저장소(records.js + firestore.rules) 시험: 진짜 Firebase 대신 이 컴퓨터의 흉내 저장소(에뮬레이터)로
//  준비: npm i firebase-tools@13 을 다른 폴더에 하고, firestore.rules를 그 폴더에 복사한 뒤
//        firebase.json = { "firestore": { "rules": "firestore.rules" }, "emulators": { "auth": { "port": 9099 }, "firestore": { "port": 8080 } } }
//        npx firebase emulators:start --project demo-kart --only auth,firestore
//  시험: node tools/record-store-check.js
'use strict';
const make = require('../public/records.js'), Attack = require('../public/attack.js');
const P = 'demo-kart', cfg = { project: P, key: 'fake', admin: '관리자', auth: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1', token: 'http://127.0.0.1:9099/securetoken.googleapis.com/v1', db: 'http://127.0.0.1:8080/v1' };
const box = () => { const m = {}; return { get: (k) => (m[k] === undefined ? null : JSON.parse(m[k])), set: (k, v) => { m[k] = JSON.stringify(v); }, m }; };
let bad = 0; const ok = (name, v, more) => { if (!v) bad++; console.log((v ? '✓ ' : '✗ ') + name + (v || more === undefined ? '' : ' → ' + JSON.stringify(more))); };
const no = async (name, f, code) => { try { const v = await f(); ok(name, false, v === undefined ? '됨' : v); } catch (e) { ok(name, !code || e.code === code || new RegExp(code).test(e.message), e.code + ' ' + e.message.slice(0, 200)); } };
(async () => {
  for (const u of [`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, `http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`]) await fetch(u, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  const A = make(cfg, box()), Bs = box(), B = make(cfg, Bs), C = make(cfg, box()), wk = Attack.weekOf(Date.now()), trk = 'blue-3';
  const run = (ms, o) => Object.assign({ ms, lost: 0, lap: 30000, kt: 1, skin: 2, ver: '1.60', phys: 'abc123', d: 'x'.repeat(8000) }, o);
  // 이름표
  const a1 = await A.login(' 가나다 ', '1234'); ok('새 이름 만들기', a1.fresh && a1.name === '가나다', a1);
  await no('남의 이름을 다른 비밀번호로', () => B.login('가나다', '9999'), 'pass');
  const a2 = await C.login('가나다', '1234'); ok('다른 폰에서 같은 이름으로 들어가기', !a2.fresh && C.user().uid === A.user().uid, a2);
  await B.login('Speedy7', 'abcd'); await no('대소문자만 다른 이름', () => make(cfg, box()).login('speedy7', 'zzzz'), 'pass');
  await no('이름에 못 쓰는 글자', () => B.login('a b!', '1234'), 'name'); await no('짧은 비밀번호', () => B.login('abc', '12'), 'pass');
  // 올리기
  ok('첫 기록 올리기(이번 주)', await A.put(wk, trk, run(95000))); ok('첫 기록 올리기(역대)', await A.put(null, trk, run(95000)));
  ok('느린 기록은 안 올림', (await A.put(wk, trk, run(96000))) === false); ok('더 빠른 기록으로 바꿈', await A.put(wk, trk, run(94000)));
  ok('둘째 사람', await B.put(wk, trk, run(93000)) && await B.put(null, trk, run(93500)));
  const t = await C.top(wk, trk); ok('빠른 순서로', t.length === 2 && t[0].name === 'Speedy7' && t[0].ms === 93000 && t[1].ms === 94000 && t[0].run === undefined && Math.abs(t[0].at - Date.now()) < 60000, t);
  const g = await C.get(wk, trk, t[0].uid); ok('달린 데이터까지', g.run.length === 8000, g && Object.keys(g)); ok('없는 기록은 null', (await C.get(wk, trk, 'nobody')) === null);
  ok('순위 세기', (await C.rank(wk, trk, 94000)) === 2 && (await C.rank(wk, trk, 92000)) === 1);
  ok('빈 코스', (await C.top(wk, 'snow-3')).length === 0 && (await C.rank(wk, 'snow-3', 90000)) === 1);
  // 막기 (올리는 코드를 고쳐서 직접 보내는 경우)
  const raw = async (who, path, fields, del, at = true) => { const s = who && who.m && JSON.parse(who.m.user); let tok = ''; if (s) { const r = await (await fetch(cfg.token + '/token?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + s.refresh })).json(); tok = r.id_token; }
    const name = `projects/${P}/databases/(default)/documents${path.replace('ME', s ? s.uid : 'x')}`, w = del ? { delete: name } : { update: { name, fields }, updateTransforms: at ? [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] : [] };
    const r = await fetch(cfg.db + `/projects/${P}/databases/(default)/documents:commit`, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: JSON.stringify({ writes: [w] }) }); return r.status; };
  const S = (v) => ({ stringValue: v }), N = (v) => ({ integerValue: String(v) }), F = (o) => Object.assign({ name: S('Speedy7'), ms: N(80000), lost: N(0), lap: N(30000), kt: N(1), skin: N(2), ver: S('1.60'), phys: S('abc'), run: S('x'.repeat(5000)) }, o), au = t[1].uid;
  const deny = async (name, ...x) => { const s = await raw(...x); ok('막음: ' + name, s === 403, s); };
  await deny('안 들어온 사람', null, `/week/${wk}/${trk}/ME`, F()); await deny('남의 자리에', Bs, `/week/${wk}/${trk}/${au}`, F()); await deny('남의 이름으로', Bs, `/week/${wk}/snow-3/ME`, F({ name: S('가나다') }));
  await deny('지난주에', Bs, `/week/${wk - 1}/${trk}/ME`, F()); await deny('다음 주에', Bs, `/week/${wk + 1}/${trk}/ME`, F()); await deny('더 느린 것으로', Bs, `/week/${wk}/${trk}/ME`, F({ ms: N(99000) }));
  await deny('말이 안 되게 빠른 것', Bs, `/week/${wk}/snow-3/ME`, F({ ms: N(1000) })); await deny('이상한 코스 이름', Bs, `/week/${wk}/BLUE/ME`, F()); await deny('모르는 칸', Bs, `/week/${wk}/snow-3/ME`, F({ x: S('1') }));
  await deny('시각을 꾸며서', Bs, `/week/${wk}/snow-3/ME`, F({ at: { timestampValue: '2020-01-01T00:00:00Z' } }), false, false); await deny('너무 큰 데이터', Bs, `/week/${wk}/snow-3/ME`, F({ run: S('x'.repeat(200000)) }));
  for (const [w, n] of [['안 보이는 글자', 'Speedy7\u200b'], ['빈칸', '   '], ['줄바꿈', 'a\nb'], ['뒤에 빈칸', '관리자 ']]) { // 이메일까지 그 이름으로 직접 만들어서
    const r = await (await fetch(cfg.auth + '/accounts:signUp?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'k' + Buffer.from(n.toLowerCase()).toString('hex') + '@kart.invalid', password: 'kart:zzzz', returnSecureToken: true }) })).json(); await deny('이름에 ' + w, { m: { user: JSON.stringify({ uid: r.localId, refresh: r.refreshToken }) } }, `/week/${wk}/snow-3/ME`, F({ name: S(n) })); }
  await deny('달린 데이터가 시간보다 너무 긺', Bs, `/week/${wk}/snow-3/ME`, F({ run: S('x'.repeat(40000)) })); await deny('달린 데이터에 이상한 글자', Bs, `/week/${wk}/snow-3/ME`, F({ run: S('가'.repeat(5000)) }));
  await deny('남의 기록 지우기', Bs, `/week/${wk}/${trk}/${au}`, null, true); await deny('엉뚱한 곳에 쓰기', Bs, '/etc/ME', F());
  ok('제대로 된 것은 됨', (await raw(Bs, `/all/records/snow-3/ME`, F())) === 200);
  const all = await fetch(cfg.db + `/projects/${P}/databases/(default)/documents/week/${wk}:runQuery`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: trk }] } }) }); ok('막음: 개수를 안 정하고 통째로 읽기', all.status === 403, all.status);
  // 관리자
  const M = make(cfg, box()); await M.login('관리자', '0000'); ok('관리자 이름', M.admin() && !A.admin()); await M.remove(wk, trk, t[0].uid); ok('관리자가 지움', (await M.top(wk, trk)).length === 1);
  await no('관리자가 아니면 못 지움', () => A.remove(null, trk, t[0].uid), 'denied');
  // 다시 켰을 때
  const B2 = make(cfg, Bs); ok('껐다 켜도 이름이 남아 있음', B2.user() && B2.user().name === 'Speedy7'); ok('껐다 켜고 올리기', await B2.put(wk, trk, run(92000)));
  console.log(bad ? `✗ ${bad}개 틀림` : '모두 맞음'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
