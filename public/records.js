// Kart Party — 타임어택 기록 저장소 (구글 Firebase). SDK 없이 웹 주소(REST)로만 주고받음: 받을 파일이 늘지 않고, 저장소가 없어도 게임은 그대로 됨
//
//  week/{몇 번째 주}/{코스-바퀴수}/{사람}   이번 주 기록 (한국 시간 월요일 0시마다 새 주. 지난주 것은 그대로 남음)
//  all/records/{코스-바퀴수}/{사람}         역대 기록
//  한 사람이 한 코스에 하나씩, 더 빠를 때만 바뀜. 누가 무엇을 쓸 수 있는지는 firestore.rules (저장소 쪽에서 막음)
//  이름표는 닉네임 + 짧은 비밀번호: 닉네임을 메일 주소 모양으로 바꿔서(k + 16진수) Firebase의 이메일 로그인을 씀. 진짜 메일이 아니고 메일도 안 감
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.Records = factory(root.KartRecordConfig || {}, { get: (k) => { try { return JSON.parse(localStorage.getItem('kp-practice-' + k)); } catch (e) { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem('kp-practice-' + k); else localStorage.setItem('kp-practice-' + k, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 진행 */ } } });
})(typeof self !== 'undefined' ? self : this, function (cfg, store) {
  'use strict';
  const ID = cfg.auth || 'https://identitytoolkit.googleapis.com/v1', TOK = cfg.token || 'https://securetoken.googleapis.com/v1', DB = (cfg.db || 'https://firestore.googleapis.com/v1') + '/projects/' + cfg.project + '/databases/(default)/documents', NAME = 'projects/' + cfg.project + '/databases/(default)/documents';
  const ready = !!(cfg.project && cfg.key), DOMAIN = '@kart.invalid', WAIT = 12000, HEAD = ['name', 'ms', 'lost', 'lap', 'kt', 'skin', 'ver', 'phys', 'at'];
  let user = ready ? store.get('user') : null, skew = 0; // user: { name, uid, refresh }, skew: 저장소 시계 - 이 기기 시계 (ms)
  let token = '', tokenAt = 0;

  const err = (code, text) => Object.assign(new Error(text), { code });
  async function ask(url, body, auth, form) {
    if (!ready) throw err('off', '기록 저장소가 아직 준비 중이에요');
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT), h = {}; if (body) h['Content-Type'] = form ? 'application/x-www-form-urlencoded' : 'application/json'; if (auth) h.Authorization = 'Bearer ' + auth;
    let r, j; try { r = await fetch(url + (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(cfg.key), { method: body ? 'POST' : 'GET', headers: h, body: body ? (form ? body : JSON.stringify(body)) : undefined, signal: stop.signal, cache: 'no-store' }); j = await r.json().catch(() => null); }
    catch (e) { throw err('net', '인터넷 연결을 확인해 주세요'); } finally { clearTimeout(timer); }
    if (r.ok) return j;
    const e = (Array.isArray(j) ? j[0] : j) || {}, m = String((e.error && (e.error.message || e.error.status)) || r.status);
    if (r.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(m)) throw err('quota', '지금은 순위를 쓰는 사람이 많아서 잠깐 쉬어요. 나중에 다시 해 주세요');
    if (r.status === 403) throw err('denied', '저장소가 받아 주지 않았어요'); if (r.status === 404) throw err('none', '저장소에서 찾지 못했어요');
    throw err(m, '저장소에 문제가 있어요 (' + m.slice(0, 40) + ')');
  }

  // ---------- 이름표 ----------
  const cleanName = (s) => String(s || '').normalize('NFC').trim(), okName = (s) => /^[가-힣a-zA-Z0-9]{2,10}$/.test(s);
  const mailOf = (name) => 'k' + [...new TextEncoder().encode(name.toLowerCase())].map((b) => b.toString(16).padStart(2, '0')).join('') + DOMAIN;
  // 닉네임 + 비밀번호로 들어가기. 처음 쓰는 이름이면 새로 만듦. { name, fresh }
  async function login(name, pass) {
    name = cleanName(name); pass = String(pass || '');
    if (!okName(name)) throw err('name', '이름은 한글 · 영어 · 숫자로 2~10자예요'); if (pass.length < 4 || pass.length > 30) throw err('pass', '비밀번호는 4자 이상이에요');
    const body = { email: mailOf(name), password: 'kart:' + pass, returnSecureToken: true }; let r, fresh = true;
    try { r = await ask(ID + '/accounts:signUp', body); }
    catch (e) { // 이미 있는 이름이면 그 비밀번호로 들어감 (저장소 설정에 따라 '이미 있음'이라고 안 알려 줄 수도 있어서, 못 만들었으면 일단 들어가 봄)
      if (/^(net|quota|off|denied)$/.test(e.code) || /OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND/.test(e.code)) throw friendly(e); fresh = false;
      try { r = await ask(ID + '/accounts:signInWithPassword', body); } catch (e2) { throw friendly(/TOO_MANY/.test(e.code) && !/TOO_MANY/.test(e2.code) ? e : e2); }
    }
    user = { name, uid: r.localId, refresh: r.refreshToken }; token = r.idToken; tokenAt = Date.now() + (Number(r.expiresIn) || 3600) * 1000 - 120000; store.set('user', user);
    return { name, fresh };
  }
  function friendly(e) {
    if (/INVALID_LOGIN|INVALID_PASSWORD|INVALID_CREDENTIAL|EMAIL_NOT_FOUND/.test(e.code)) return err('pass', '이미 있는 이름인데 비밀번호가 달라요. 처음이면 다른 이름으로 해 주세요');
    if (/TOO_MANY/.test(e.code)) return err('many', '너무 여러 번 틀렸어요. 잠시 뒤에 다시 해 주세요');
    if (/USER_DISABLED/.test(e.code)) return err('off', '쓸 수 없는 이름이에요');
    if (/OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND/.test(e.code)) return err('off', '기록 저장소의 로그인이 아직 안 켜져 있어요');
    return e;
  }
  function logout() { user = null; token = ''; store.set('user', null); }
  async function key() { // 쓸 때 내는 표 (한 시간짜리라 다 되면 다시 받음)
    const me = user; if (!me) throw err('who', '이름을 먼저 정해 주세요');
    if (token && Date.now() < tokenAt) return token;
    let r; try { r = await ask(TOK + '/token', 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(user.refresh), '', true); }
    catch (e) { if (/TOKEN_EXPIRED|REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND|INVALID_GRANT/i.test(e.code)) { logout(); throw err('who', '이름과 비밀번호를 다시 넣어 주세요'); } throw e; } // (저장소가 잠깐 아픈 것이면 이름표를 그대로 두고 다음에 다시)
    if (!r || !r.id_token) throw err('net', '인터넷 연결을 확인해 주세요');
    if (user !== me) throw err('who', '이름을 다시 정해 주세요'); token = r.id_token; tokenAt = Date.now() + (Number(r.expires_in) || 3600) * 1000 - 120000; user.refresh = r.refresh_token || user.refresh; store.set('user', user); return token;
  }

  // ---------- 읽기 · 쓰기 ----------
  const pack = (v) => (typeof v === 'number' ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) });
  const plain = (d) => { const o = { uid: d.name.split('/').pop() }; for (const k in d.fields) { const v = d.fields[k]; o[k] = v.integerValue != null ? Number(v.integerValue) : v.timestampValue != null ? Date.parse(v.timestampValue) : v.stringValue; } return o; };
  const parent = (wk) => (wk == null ? '/all/records' : '/week/' + wk); // wk: 몇 번째 주 (없으면 역대)
  const seen = new Map(); // 방금 받은 것은 1분 동안 다시 안 받음
  const keep = async (k, f, ms = 60000) => { const h = seen.get(k), t = Date.now(); if (h && t - h.t < ms) return h.v; const v = f(); seen.set(k, { t, v }); try { return await v; } catch (e) { seen.delete(k); throw e; } };
  const query = (trk, more) => Object.assign({ from: [{ collectionId: trk }] }, more);
  const clock = (iso) => { const t = Date.parse(iso); if (t) skew = Math.abs(t - Date.now()) > 5000 ? t - Date.now() : 0; };
  // 빠른 순서로 n명 (달린 데이터는 빼고)
  const top = (wk, trk, n = 10) => keep('top/' + parent(wk) + trk + n, async () => {
    const r = await ask(DB + parent(wk) + ':runQuery', { structuredQuery: query(trk, { select: { fields: HEAD.map((f) => ({ fieldPath: f })) }, orderBy: [{ field: { fieldPath: 'ms' }, direction: 'ASCENDING' }], limit: n }) });
    if (r[0] && r[0].readTime) clock(r[0].readTime); return r.filter((x) => x.document).map((x) => plain(x.document));
  });
  // 한 사람의 기록 하나 (달린 데이터까지). 없으면 null
  const get = (wk, trk, uid) => keep('get/' + parent(wk) + trk + uid, async () => { try { return plain(await ask(DB + parent(wk) + '/' + trk + '/' + uid)); } catch (e) { if (e.code === 'none') return null; throw e; } });
  // ms보다 빠른 사람 수 + 1
  const rank = (wk, trk, ms) => keep('rank/' + parent(wk) + trk + ms, async () => {
    const r = await ask(DB + parent(wk) + ':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: query(trk, { where: { fieldFilter: { field: { fieldPath: 'ms' }, op: 'LESS_THAN', value: pack(ms) } }, limit: 1000 }), aggregations: [{ alias: 'n', count: {} }] } });
    return 1 + Number(((r[0].result || {}).aggregateFields || {}).n.integerValue);
  });
  // 기록 올리기: 지금 있는 내 것보다 빠를 때만. 올렸으면 true
  async function put(wk, trk, run) {
    const me = user, k = await key(), was = await mine(wk, trk); if (user !== me) throw err('who', '이름을 다시 정해 주세요'); if (was && was.ms <= run.ms) return false;
    const f = { name: user.name, ms: run.ms, lost: run.lost, lap: run.lap, kt: run.kt, skin: run.skin | 0, ver: run.ver || '', phys: run.phys || '', run: run.d }, fields = {}; for (const q in f) fields[q] = pack(f[q]);
    await ask(DB + ':commit', { writes: [{ update: { name: NAME + parent(wk) + '/' + trk + '/' + user.uid, fields }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }, k);
    seen.clear(); return true;
  }
  async function mine(wk, trk) { if (!user) return null; seen.delete('get/' + parent(wk) + trk + user.uid); return get(wk, trk, user.uid); }
  async function remove(wk, trk, uid) { await ask(DB + ':commit', { writes: [{ delete: NAME + parent(wk) + '/' + trk + '/' + uid }] }, await key()); seen.clear(); } // (cfg.admin 이름으로 들어온 사람만 됨: firestore.rules)

  return { ready, login, logout, user: () => user && { name: user.name, uid: user.uid }, admin: () => !!user && !!cfg.admin && user.name === cfg.admin, top, get, rank, put, mine, remove, now: () => Date.now() + skew, okName, cleanName, forget: () => seen.clear() };
});
