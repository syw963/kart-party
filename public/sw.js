// 혼자 연습을 '홈 화면 앱'으로 쓸 때 파일을 이 기기에 저장해 두는 일꾼(서비스 워커).
//  - 인터넷이 되면 늘 새 파일을 받아 씀(고친 게임이 바로 보이게). 받은 것은 저장해 둠.
//  - 인터넷이 안 되거나 너무 느리면(화면을 4초 안에 못 받으면) 저장해 둔 파일로 켬 → 비행기 모드에서도 혼자 연습 가능.
//  - 화면과 게임 파일은 늘 같은 판으로: 화면을 저장본으로 켰으면 그 화면이 부르는 게임 파일도 저장본으로 주고,
//    새 화면을 받았으면 게임 파일도 (끊기지 않는 한) 새것을 기다림. (예전 화면 + 새 kart.js가 섞이면 봇이 멈추는 등 고장남)
//  - 웹(GitHub Pages)에 올렸을 때만 practice.html이 이 파일을 등록함. node server.js로 여는 게임에는 안 걸림.
//  - 게임 파일을 새로 만들면 아래 FILES에 이름을 더해 주세요(안 더해도 인터넷이 될 때는 그냥 받아 씀).
const CACHE = 'kart-practice-5'; // (바꾸면 설치할 때 모든 파일을 한 번에 새로 받아 둠)
const FILES = [
  'practice.html', 'gate.html', 'gate.js', 'gate-config.js',
  'game.js', 'cast.js', 'kart.js', 'items.js', 'itemview.js', 'track.js', 'sfx.js', 'mapview.js', 'towndeco.js', 'quaydeco.js', 'claydeco.js', 'belldeco.js', 'icedeco.js', 'dragondeco.js', 'campus.js', 'cabledeco.js', 'vendor/three.module.min.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-64.png',
];
const WAIT_MS = 4000;
const scope = self.registration.scope; // 예: https://syw963.github.io/kart-party/public/
const KEYS = new Set(FILES.map((f) => new URL(f, scope).href));
const CAMPUS = new URL('campus/', scope).href; // 원본 캠퍼스 묶음(민사고 코스, 코스마다 약 11MB): 처음부터 다 받지 않고, 그 코스를 연 적이 있으면 저장해 둠
const keyOf = (url) => { const u = new URL(url); return u.origin + u.pathname; }; // ?v=…, ?t=…, ?next=… 는 떼고 저장

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => {
    const url = new URL(f, scope).href;
    return fetch(url, { cache: 'reload' }).then((r) => { if (r.ok) return c.put(url, r); }).catch(() => { /* 다음에 받을 때 저장 */ });
  }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('kart-practice-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
const stale = new Set(); // 저장본 화면을 받은 페이지(client id): 그 페이지가 부르는 게임 파일도 저장본으로 줌
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const key = keyOf(req.url);
  if (!KEYS.has(key) && !key.startsWith(CAMPUS)) return; // 목록에 없는 것은 손대지 않음
  const nav = req.mode === 'navigate';
  if (!nav && e.clientId && stale.has(e.clientId)) { e.respondWith(caches.match(key).then((s) => s || fetch(req))); return; } // 저장본 화면: 같은 판의 저장본으로
  const net = fetch(req).then((r) => {
    if (r.ok && r.status === 200 && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
    return r;
  });
  e.waitUntil(net.catch(() => {})); // 늦게 와도 저장은 마저 함
  e.respondWith((async () => {
    const saved = await caches.match(key);
    if (!saved) return net; // 아직 저장한 게 없음: 인터넷으로만
    if (!nav) return net.catch(() => saved); // 새 화면이 부르는 게임 파일: 늦어도 새것을 기다림 (인터넷이 끊겼을 때만 저장본)
    let timer, r;
    const late = new Promise((res) => { timer = setTimeout(() => res(saved), WAIT_MS); });
    try { r = await Promise.race([net, late]); }
    catch (err) { r = saved; } // 인터넷 안 됨
    finally { clearTimeout(timer); }
    if (r === saved && e.resultingClientId) stale.add(e.resultingClientId);
    return r;
  })());
});
