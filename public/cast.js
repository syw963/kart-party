// Kart Party — 3D 중계와 명장면 다시 보기 (메인 화면 host.html과, 폰의 주행 화면 game.js가 씀)
//
// 하는 일
//  1) 적어 두기: 서버가 보내는 차들의 자리를 그 판이 끝날 때까지 모두 적어 둠 (rec)
//  2) 보여 주기: 적어 둔 것에서 '보고 있는 시각'의 자리를 꺼내 3D로 그림. 경기 중에는 0.17초 전(LAG)을 봄 → 소식 두 개 사이를 이어 그리니 미끄러지듯 부드러움
//     그림은 폰과 똑같은 것(game.js의 stage). 서버는 하는 일도 보내는 양도 그대로임
//  3) 감독(director): 무엇을 어느 카메라로 볼지 고름. 1등 다툼 · 붙어 달리는 차 · 추락 · 로켓 · 결승, 사람이 모는 차를 봇보다 먼저, 오래 안 나온 사람도 한 번씩
//  4) 다시 보기(reel): 경기가 끝나면 적어 둔 것에서 명장면을 골라 느린 화면으로 다시 보여 줌. 그 위에 순위 · 기록이 투명하게 나옴 (가려지는 만큼 카메라를 옆으로 돌려 차가 안 가린 쪽에 오게 함)
// 메인 화면에서는 스스로 매 화면을 그리고(loop), 폰(phone)에서는 game.js가 '내가 들어온 뒤'와 '모두 끝난 뒤'에만 frame을 부름.
// 폰도 원래 받던 소식(폰이 많으면 0.05초마다)을 적어 두었다가 스스로 골라 보여 주므로 와이파이로 오는 것은 그대로임
//
// 카메라가 벽 · 집 · 나무에 가리지 않는지는 Sight(코스의 세모를 8m 칸으로 나눠 담은 것)로 바로바로 확인하고, 가리면 다른 카메라로 바꿈
import * as THREE from './vendor/three.module.min.js';

const Track = window.Track, Kart = window.Kart, F = Kart.F, { clamp, wrap } = Kart;
let stage = null, phone = false; // stage: game.js의 stage (game.js를 여기서 직접 부르지 않음: 혼자 연습은 주소 뒤에 ?v=…가 붙어서 다른 것이 하나 더 생김)

// ---------- 숫자 (맛을 바꾸려면 여기) ----------
const LAG = 170;             // 경기 중에 보여 주는 시각 = 지금 - 이만큼(ms). 폰이 많으면 소식이 0.05초마다 오므로 그보다 넉넉히
const PIXELS = 2.1e6;        // 그리는 점의 수 상한 (1920×1080). 컴퓨터가 느리면 저절로 낮춤
const MIN_MS = 1700;         // 한 장면을 적어도 이만큼은 보여 줌
const LEN = { chase: 5200, front: 4600, heli: 4800, spot: 7000, finish: 60000 }; // 장면마다 가장 길게 보여 주는 시간
const LIKE = { chase: 0.9, front: 1.1, heli: 0.75, spot: 1.05 }; // 카메라를 고를 때의 좋아하는 정도
const AGAIN = 0.45;          // 방금 쓴 카메라를 또 고를 때 깎는 배율
const FIGHT = 26;            // 두 차의 거리(m)가 이보다 가까우면 '다툼'
const CLIPS = 3;             // 다시 보기 장면 수
const LOOPS = 5;             // 다시 보기를 되풀이하는 횟수 (그 뒤에는 이긴 차에서 멈춰 컴퓨터와 폰을 쉬게 함)
const MINE = 16;             // 폰: 내가 나온 장면에 더 주는 점수
const SLOW_RATE = 0.4;       // 다시 보기에서 결정적인 순간의 빠르기
const TOO_SLOW = 60, SLOW_FOR = 9; // 한 장에 60ms보다 오래 걸리는 것이 9초쯤 이어지면 → 가벼운 그래픽 → 그래도 느리면 지도 (폰: 다시 보기를 그 자리에서 멈춤)

let api = null, ui = null, on = true, light = false, shown = false, rec = null, director = null, reel = null, sight = null, items = null;
let lastT = 0, viewT = -Infinity, prepKey = '', prepAt = 0, slowSec = 0, eye = null, lost = '', cover = 0, drawn = ''; // cover: 화면 오른쪽에서 결과에 가려지는 비율, drawn: 마지막으로 그린 화면의 크기
const T_ = () => stage.T, mix = (a, b, k) => a + (b - a) * k, ease = (dt, k) => 1 - Math.exp(-dt * k);
const loc = {}, tmp = {}, v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

// ========== 1. 적어 두기 ==========
const KEEP = 1500; // 기술 연습장: 차마다 이만큼(30초 남짓)은 늘 남겨 둠
const W = 10; // 한 칸: [시각(출발부터 ms), x, y, z, 방향, 속도x, 속도y, 속도z, 깃발, 달린 거리]
function newRec(snap) {
  return { go: snap.goAt, track: snap.track, laps: snap.laps, item: !!snap.settings.item && !snap.drill, ban: !!snap.settings.ban, cars: new Map(), fin: new Map(), boxes: [], drops: [], hits: [], rockets: [], shots: [], bans: [], end: 0 };
}
function push(c, t, a, T) {
  const n = c.n, o = (n - 1) * W; let d = c.d;
  if (n) {
    const gap = t - d[o]; if (gap < 22) return; // (초당 45번이면 충분)
    // 서버는 시각을 1ms로 끊어서 알려 줌 → 빠른 차는 5cm쯤 앞뒤로 떨려 보임. 간 거리 ÷ 속도로 구한 시각 쪽으로 당겨서 떨림을 없앰
    const vx = (d[o + 5] + a[4]) / 2, vz = (d[o + 7] + a[5]) / 2, v = Math.hypot(vx, vz);
    if (v > 8) { const tp = d[o] + ((a[1] - d[o + 1]) * vx + (a[2] - d[o + 3]) * vz) / (v * v) * 1000; if (Math.abs(tp - t) < 4) t = tp + (t - tp) * 0.15; }
  }
  if (T.drill && n >= KEEP * 2) { d.copyWithin(0, KEEP * W, n * W); c.n = n - KEEP; c.at = Math.max(0, c.at - KEEP); return push(c, t, a, T); } // 기술 연습장은 한 시간도 달리고 다시 보기가 없으니 가까운 것만 남김
  if ((n + 1) * W > d.length) { const e = new Float32Array(d.length * 2); e.set(d); c.d = d = e; }
  const q = n * W; d[q] = t; d[q + 1] = a[1]; d[q + 2] = a[12] || 0; d[q + 3] = a[2]; d[q + 4] = a[3]; d[q + 5] = a[4]; d[q + 6] = a[13] || 0; d[q + 7] = a[5]; d[q + 8] = a[7]; d[q + 9] = Track.total(T, { lap: a[9], next: a[10] }, a[11]);
  c.n = n + 1;
}
function onWorld(m) {
  const T = Track.build(rec.track), t = m.tm - rec.go; rec.end = Math.max(rec.end, t);
  for (const a of m.c) { let c = rec.cars.get(a[0]); if (!c) rec.cars.set(a[0], c = { n: 0, d: new Float32Array(W * 512), at: 0 }); push(c, t - a[8], a, T); }
  if (m.r && m.r.length) rec.rockets.push([t, m.r]);
}
function onItems(list, t) {
  for (const e of list) {
    if (e[0] === 'box') rec.boxes.push([t, e[1], t + window.Items.BOX_BACK]);
    else if (e[0] === 'drop') rec.drops.push({ id: e[1], x: e[2], y: e[3], z: e[4], from: t, to: Infinity });
    else if (e[0] === 'und') cutDrop(e[1], t);
    else if (e[0] === 'rk') rec.shots.push({ t, id: e[1], by: e[2], to: e[3] });
    else if (e[0] === 'hit' || e[0] === 'blk') { if (e[3] === 'ban') cutDrop(e[4], t); rec.hits.push({ t, who: e[1], by: e[2], kind: e[3], blocked: e[0] === 'blk' }); }
    else if (e[0] === 'all') { for (const [i, ms] of e[1]) rec.boxes.push([t, i, t + ms]); for (const q of e[2]) if (!rec.drops.some((d) => d.id === q[0])) rec.drops.push({ id: q[0], x: q[1], y: q[2], z: q[3], from: t, to: Infinity }); }
  }
}
const cutDrop = (id, t) => { const q = rec.drops.find((d) => d.id === id); if (q) q.to = Math.min(q.to, t); };

// ---------- 적어 둔 것에서 시각 t의 자리 꺼내기 ----------
function seek(c, t) { // t 바로 앞의 칸
  let i = Math.min(c.at, c.n - 1); const d = c.d;
  if (d[i * W] > t || (i + 8 < c.n && d[(i + 8) * W] < t)) { let lo = 0, hi = c.n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (d[m * W] <= t) lo = m; else hi = m - 1; } i = lo; }
  while (i + 1 < c.n && d[(i + 1) * W] <= t) i++;
  return (c.at = i);
}
// 차 c의 시각 t의 자리를 p(game.js의 Proxy 모양)에 담음. live: 생중계일 때만 (지난 화면부터 지난 초)
const ahead = Kart.proxyNew(); // 소식이 끊긴 차를 이어 달리게 해 보는 데 씀
function pose(c, t, p, live) {
  if (!c || !c.n) { p.t = -1; return; }
  const T = T_(), d = c.d, i = seek(c, t), a = i * W, b = a + W, t0 = d[a]; p.t = 1; p.flags = d[a + 8]; let y, ran = false;
  const dt = i + 1 < c.n ? (d[b] - t0) / 1000 : 0, far = dt ? Math.hypot(d[b + 1] - d[a + 1], d[b + 3] - d[a + 3]) : 0, sp = Math.max(Math.hypot(d[a + 5], d[a + 7]), dt ? Math.hypot(d[b + 5], d[b + 7]) : 0);
  if (dt && t > t0 && far < 4 + sp * dt * 1.6 && !(p.flags & F.FALL && !(d[b + 8] & F.FALL))) { // 두 칸 사이를 속도까지 맞춰 부드럽게 이음 (에르미트 곡선). 순간이동(복귀 · 웜홀)은 잇지 않음
    const u = Math.min(1, (t - t0) / 1000 / dt), u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = (u3 - 2 * u2 + u) * dt, h2 = 3 * u2 - 2 * u3, h3 = (u3 - u2) * dt;
    p.dx = h0 * d[a + 1] + h1 * d[a + 5] + h2 * d[b + 1] + h3 * d[b + 5]; p.dz = h0 * d[a + 3] + h1 * d[a + 7] + h2 * d[b + 3] + h3 * d[b + 7];
    y = p.flags & (F.AIR | F.FALL) ? h0 * d[a + 2] + h1 * d[a + 6] + h2 * d[b + 2] + h3 * d[b + 6] : mix(d[a + 2], d[b + 2], u);
    p.dyaw = d[a + 4] + wrap(d[b + 4] - d[a + 4]) * u; p.vx = mix(d[a + 5], d[b + 5], u); p.vz = mix(d[a + 7], d[b + 7], u); p.total = mix(d[a + 9], d[b + 9], u);
  } else if (live != null && i + 1 >= c.n && !(p.flags & (F.DONE | F.FALL | F.FLAT))) { // 생중계인데 다음 칸이 아직 안 옴(그 폰의 와이파이가 잠깐 끊김): 주행 화면과 똑같이 길을 따라 이어 달리다가 천천히 멈춤 (kart.js runOn)
    const w = i && t0 - d[a - W] < 250 ? wrap(d[a + 4] - d[a - W + 4]) / Math.max(0.01, (t0 - d[a - W]) / 1000) : 0; ahead.t = -1; ahead.sT = -1; ahead.hi = -1; ahead.bumpT = -1; ahead.gz = T.grav || 1;
    Kart.proxySample(ahead, { x: d[a + 1], z: d[a + 3], yaw: d[a + 4], vx: d[a + 5], vz: d[a + 7], w: clamp(w, -4, 4), flags: p.flags, t: t0 + 1e4, y: d[a + 2], vy: d[a + 6] }, t + 1e4, T); // (1e4: 출발 신호 전의 시각은 음수라, '처음'을 뜻하는 음수와 헷갈리지 않게)
    p.dx = ahead.x; p.dz = ahead.z; y = ahead.y; p.dyaw = ahead.yaw; p.vx = ahead.vx; p.vz = ahead.vz; p.total = d[a + 9] + sp * Math.min(1.2, (t - t0) / 1000); ran = true;
  } else { // 순간이동했거나, 적어 둔 것이 여기까지임 (다시 보기에서는 0.3초까지만 가던 대로 이어 감)
    const e = i + 1 < c.n || p.flags & F.DONE ? 0 : clamp((t - t0) / 1000, 0, 0.3);
    p.dx = d[a + 1] + d[a + 5] * e; p.dz = d[a + 3] + d[a + 7] * e; y = d[a + 2] + (p.flags & (F.AIR | F.FALL) ? d[a + 6] * e : 0); p.dyaw = d[a + 4]; p.vx = d[a + 5]; p.vz = d[a + 7]; p.total = d[a + 9] + sp * e;
  }
  if (live != null) { // 이어 달리게 하던 차의 진짜 자리가 왔으면 휙 옮기지 않고 미끄러져 돌아옴 (kart.js proxyStep처럼)
    if (p.ran && (!ran || p.ri !== i)) { p.rx = p.px + p.vx * live - p.dx; p.rz = p.pz + p.vz * live - p.dz; if (Math.hypot(p.rx, p.rz) > Kart.GAP.FAR) p.rx = p.rz = 0; } // (px는 지난 화면의 자리: 그사이 간 만큼을 더해야 이어지는 순간에 한 장 멈칫하지 않음)
    p.ran = ran; p.ri = i; if (p.rx || p.rz) { const k = Math.exp(-Kart.P.BLEND * live), e = Math.hypot(p.rx, p.rz) < 0.01 ? 0 : k; p.rx *= e; p.rz *= e; p.dx += p.rx; p.dz += p.rz; }
  } else p.ran = false;
  if (p.px != null && Math.hypot(p.dx - p.px, p.dz - p.pz) > 14) p.hi = -1; p.px = p.dx; p.pz = p.dz; // (멀리 건너뛰었으면 코스 위 자리를 처음부터 다시 찾음)
  p.gy = Track.rideY(T, p.dx, p.dz, y, Track.groundAt(T, p.dx, p.dz, p.hi, loc, y), loc); p.hi = loc.i; p.rs = loc.s; p.rd = loc.d;
  p.y = p.flags & F.FALL ? y : p.flags & F.AIR ? Math.max(y, p.gy) : p.gy; p.sp = Math.hypot(p.vx, p.vz);
}
// 시각 t의 상자 · 바나나 · 로켓
const itemState = { gone: [], drops: [], rockets: new Map() };
function itemsAt(t) {
  const s = itemState; s.gone.length = 0;
  for (let i = rec.boxes.length - 1; i >= 0; i--) { const b = rec.boxes[i]; if (b[0] < t - 1500) break; if (b[0] <= t && !(s.gone[b[1]] > b[2] + rec.go)) s.gone[b[1]] = b[2] + rec.go; }
  s.drops.length = 0; for (const q of rec.drops) if (q.from <= t && t < q.to) { q.a = performance.now() - (t - q.from); s.drops.push(q); } // (매 화면 새로 만들지 않고 적어 둔 것을 그대로 넘김. a: 떨어뜨린 화면 시각)
  s.rockets.clear(); const R = rec.rockets; if (!R.length) return s;
  let lo = 0, hi = R.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (R[m][0] <= t) lo = m; else hi = m - 1; }
  const A = R[lo], B = R[lo + 1]; if (A[0] > t || t - A[0] > 90) return s;
  for (const q of A[1]) { const n = B && B[0] - A[0] < 120 ? B[1].find((x) => x[0] === q[0]) : null, u = n ? clamp((t - A[0]) / (B[0] - A[0]), 0, 1) : 0, g = n || q, x = mix(q[1], g[1], u), y = mix(q[2], g[2], u), z = mix(q[3], g[3], u);
    s.rockets.set(q[0], { x, y, z, dx: x, dy: y, dz: z, vx: 0, vy: 0, vz: 0, t: rec.go + t, yaw: q[4] + wrap(g[4] - q[4]) * u }); }
  return s;
}

// ========== 시야: 카메라와 차 사이가 막혔는지 ==========
// 코스의 세모(길 · 벽 · 집 · 나무 …)를 위에서 본 8m 칸에 나눠 담아 두고, 선이 지나는 칸의 세모만 봄.
// 원본 캠퍼스는 한 칸에 여러 층이 쌓여 세모가 천 개를 넘기도 하므로, 칸마다 낮은 것부터 늘어놓고 세모의 높이 범위(256단)를 옆에 적어 두어 선이 그 칸을 지나는 높이의 것만 계산함 (층층이 쌓인 곳에서 7분의 1)
const SEE_THROUGH = /^(ground|river|sky|shafts|skid|cliffs|cliffMask|bananas|xfence|train|xarm|shutter|press|obstacles|mover)$/; // 가리는 것으로 안 치는 것 (땅 · 물 · 하늘 · 움직이는 것)
class Sight {
  constructor(key) { this.key = key; this.done = false; this.n = 0; this.it = this.build(); }
  *build() {
    const T = T_(), C = this.C = 8, M = new THREE.Matrix4(), I = new THREE.Matrix4(), v = new THREE.Vector3(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9, most = 0, n = 0, work = 0;
    for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.xs[i]); x1 = Math.max(x1, T.xs[i]); z0 = Math.min(z0, T.zs[i]); z1 = Math.max(z1, T.zs[i]); y0 = Math.min(y0, T.ys[i]); y1 = Math.max(y1, T.ys[i]); }
    x0 -= 70; z0 -= 70; const nx = this.nx = Math.ceil((x1 + 70 - x0) / C), nz = this.nz = Math.ceil((z1 + 70 - z0) / C); this.x0 = x0; this.z0 = z0; this.y0 = y0 - 10; this.L = 256 / (y1 - y0 + 50); // (L: 1m가 몇 단인지. 아래 끝 · 위 끝 바깥은 첫 단 · 끝 단에)
    const list = [], own = new Map(); stage.world.traverse((o) => { if (o.isMesh && !SEE_THROUGH.test(o.name) && !(o.material.transparent && o.material.opacity < 0.7)) list.push(o); });
    // 세모 수부터 세서 담을 곳을 한 번에 잡음 (따로 모았다가 옮기면 잠깐 두 배로 들어서, 메모리가 적은 폰은 화면이 다시 열리기도 함)
    for (const o of list) {
      if (o.userData.sight !== undefined) { const q = o.userData.sight && o.userData.sight(); if (q) { own.set(o, q); most += q.length / 9; } yield; continue; } // 셰이더가 자리를 정하는 것(원본 캠퍼스의 나무 · 하늘)은 스스로 알려 준 모양으로
      const g = o.geometry; most += Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.instanceMatrix.count : 1);
    }
    const all = this.tri = new Float32Array(most * 9), lo = new Uint8Array(most), hi = new Uint8Array(most), start = this.start = new Uint32Array(nx * nz + 1), rank = new Uint32Array(257); let i0 = 0, i1 = 0, j0 = 0, j1 = 0;
    const cells = (o) => { // 세모가 걸치는 칸 (i0..i1, j0..j1). 하나도 없으면 거짓
      const ax = Math.min(all[o], all[o + 3], all[o + 6]), bx = Math.max(all[o], all[o + 3], all[o + 6]), az = Math.min(all[o + 2], all[o + 5], all[o + 8]), bz = Math.max(all[o + 2], all[o + 5], all[o + 8]);
      i0 = Math.max(0, Math.floor((ax - x0) / C)); i1 = Math.min(nx - 1, Math.floor((bx - x0) / C)); j0 = Math.max(0, Math.floor((az - z0) / C)); j1 = Math.min(nz - 1, Math.floor((bz - z0) / C)); return i0 <= i1 && j0 <= j1;
    };
    const keep = () => { // 방금 n번째 자리에 적은 세모를 셈. 칸 바깥의 것(먼 산 · 먼 땅)은 볼 일이 없으므로 그 자리에 다음 것을 덮어씀
      const o = n * 9; if (!cells(o)) return; const a = lo[n] = this.level(Math.min(all[o + 1], all[o + 4], all[o + 7])); hi[n] = this.level(Math.max(all[o + 1], all[o + 4], all[o + 7])); rank[a + 1]++; n++;
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) start[j * nx + k + 1]++;
    };
    for (const o of list) {
      if (o.userData.sight !== undefined) { const q = own.get(o); if (q) for (let i = 0; i < q.length; i += 9) { for (let k = 0; k < 9; k++) all[n * 9 + k] = q[i + k]; keep(); if (++work % 2000 === 0) yield; } own.delete(o); yield; continue; }
      const pos = o.geometry.attributes.position, idx = o.geometry.index, cnt = Math.floor((idx ? idx.count : pos.count) / 3) * 3, copies = o.isInstancedMesh ? o.instanceMatrix.count : 1; o.updateWorldMatrix(true, false);
      for (let c = 0; c < copies; c++) {
        if (o.isInstancedMesh) { o.getMatrixAt(c, I); M.multiplyMatrices(o.matrixWorld, I); } else M.copy(o.matrixWorld);
        for (let i = 0; i < cnt; i += 3) {
          for (let k = 0, q = n * 9; k < 3; k++) { v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(M); all[q++] = v.x; all[q++] = v.y; all[q++] = v.z; }
          keep(); if (++work % 2000 === 0) yield;
        }
      }
      yield;
    }
    // 낮은 것부터 차례로 칸에 넣음 → 칸마다 저절로 낮은 순서가 됨 (선보다 높은 것이 나오면 거기서 그만 봄)
    this.n = n; for (let k = 0; k < 256; k++) rank[k + 1] += rank[k]; const order = new Uint32Array(n); for (let i = 0; i < n; i++) { order[rank[lo[i]]++] = i; if (i % 40000 === 39999) yield; }
    for (let c = 0; c < nx * nz; c++) start[c + 1] += start[c]; const m = start[nx * nz], fill = start.slice(), ids = this.ids = new Uint32Array(m), A = this.lo = new Uint8Array(m), B = this.hi = new Uint8Array(m); yield;
    for (let q = 0; q < n; q++) { const i = order[q]; cells(i * 9); for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const e = fill[j * nx + k]++; ids[e] = i; A[e] = lo[i]; B[e] = hi[i]; } if (q % 4000 === 3999) yield; }
    this.done = true; this.it = null; // (짓는 동안만 쓰던 것도 같이 버림)
  }
  level(y) { const q = Math.floor((y - this.y0) * this.L); return q < 0 ? 0 : q > 255 ? 255 : q; }
  step(ms) { if (this.done) return; const until = performance.now() + ms; while (!this.done && performance.now() < until) this.it.next(); }
  // 점 a와 점 b 사이에 무엇이 끼었는지 (아직 다 못 지었으면 안 막힌 것으로)
  blocked(ax, ay, az, bx, by, bz) {
    if (!this.done) return false;
    const { C, nx, nz, start, ids, lo, hi } = this, vx = bx - ax, vy = by - ay, vz = bz - az, ux = (ax - this.x0) / C, uz = (az - this.z0) / C, dx = vx / C, dz = vz / C; let i = Math.floor(ux), j = Math.floor(uz); const ei = Math.floor(ux + dx), ej = Math.floor(uz + dz);
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, ti = dx ? Math.abs(1 / dx) : Infinity, tj = dz ? Math.abs(1 / dz) : Infinity; let mi = dx ? (dx > 0 ? i + 1 - ux : ux - i) * ti : Infinity, mj = dz ? (dz > 0 ? j + 1 - uz : uz - j) * tj : Infinity;
    const inside = i >= 0 && j >= 0 && i < nx && j < nz && ei >= 0 && ej >= 0 && ei < nx && ej < nz; let y0 = inside ? ay : Math.min(ay, by), y1 = Math.max(ay, by); // 이 칸을 지나는 동안의 높이 (선이 코스 바깥까지 나가면 칸을 나누지 않고 선 전체의 높이로)
    for (let g = 0; g < 400; g++) {
      if (inside) y1 = ay + vy * Math.min(1, mi, mj);
      if (i >= 0 && j >= 0 && i < nx && j < nz) { const c = j * nx + i, l = this.level(Math.min(y0, y1) - 0.05), h = this.level(Math.max(y0, y1) + 0.05); for (let k = start[c], e = start[c + 1]; k < e && lo[k] <= h; k++) if (hi[k] >= l && this.hit(ids[k] * 9, ax, ay, az, vx, vy, vz)) return true; } // (0.05m: 칸 경계에 딱 맞는 면을 셈 오차로 놓치지 않게)
      if (i === ei && j === ej) return false; if (inside) y0 = y1; if (mi < mj) { i += si; mi += ti; } else { j += sj; mj += tj; } if (mi > 1 + ti && mj > 1 + tj) return false;
    }
    return false;
  }
  hit(o, x, y, z, dx, dy, dz) { // 선분과 세모 (양쪽 면 모두)
    const t = this.tri, a = t[o], b = t[o + 1], c = t[o + 2], e1x = t[o + 3] - a, e1y = t[o + 4] - b, e1z = t[o + 5] - c, e2x = t[o + 6] - a, e2y = t[o + 7] - b, e2z = t[o + 8] - c, px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-9 && det < 1e-9) return false; const q = 1 / det, sx = x - a, sy = y - b, sz = z - c, u = (sx * px + sy * py + sz * pz) * q; if (u < 0 || u > 1) return false;
    const rx = sy * e1z - sz * e1y, ry = sz * e1x - sx * e1z, rz = sx * e1y - sy * e1x, v = (dx * rx + dy * ry + dz * rz) * q; if (v < 0 || u + v > 1) return false; const w = (e2x * rx + e2y * ry + e2z * rz) * q; return w > 0.002 && w < 0.998;
  }
  tight(x, y, z, r) { return this.blocked(x - r, y, z, x + r, y, z) || this.blocked(x, y, z - r, x, y, z + r) || this.blocked(x, y - r, z, x, y + r, z); } // 바로 옆에 뭔가 있는지 (카메라가 벽 속에 묻힘)
}
const see = (p, x, y, z) => !sight || !sight.blocked(p.x, p.y, p.z, x, y, z);

// ========== 카메라 ==========
const Z = Kart.P.SIZE; // 차 크기 (kart.js): 차 가까이에서 찍는 카메라의 거리 · 높이에 곱함
// 장면 s = { type, a: 보는 차, b: 같이 보는 차 | null, at: 시작한 시각, ... }. aim은 매 화면 카메라를 놓고, ok가 거짓이면 다른 장면으로 바꿈
const car = (id) => stage.others.get(id), P = (id) => { const o = car(id); return o && o.kart.group.position; };
const alive = (id) => { const o = car(id); return !!o && o.p.t >= 0; };
const onMain = (p) => Math.abs(p.rd) <= T_().hw[p.hi] + 0.8 && Math.abs(p.gy - Track.yAt(T_(), p.rs)) < 4; // 본 코스 위 (지름길 · 광장 바깥이 아님)
const zoom = (cam, deg, dt, first, k = 4) => { cam.fov = first ? deg : cam.fov + (deg - cam.fov) * ease(dt, k); cam.updateProjectionMatrix(); };
const pack = (s) => { const A = P(s.a), B = s.b != null && alive(s.b) ? P(s.b) : null; return B && A.distanceTo(B) < 45 ? B : null; }; // 같이 보는 차가 아직 가까이 있으면 그 자리

// 두 차를 같이 보는 방향: a를 보되 b 쪽으로 share만큼(많아야 lim 라디안) 돌림. 너무 벌어져 있으면 a만 봄. 돌려주는 것: b까지 담는 데 필요한 화면의 반쪽 각도 (b를 못 담으면 0)
function pairAim(out, cx, cz, a, b, share, lim) {
  out.set(a.x, a.y + 0.85 * Z, a.z); if (!b) return 0; const x = a.x - cx, z = a.z - cz, d = wrap(Math.atan2(b.x - cx, b.z - cz) - Math.atan2(x, z)), w = clamp((44 - a.distanceTo(b)) / 14, 0, 1) * clamp((1.3 - Math.abs(d)) / 0.4, 0, 1), k = clamp(d * share, -lim, lim) * w;
  out.set(cx + x * Math.cos(k) + z * Math.sin(k), mix(out.y, b.y + 0.85 * Z, share * w), cz + z * Math.cos(k) - x * Math.sin(k)); return Math.abs(d - k) * w;
}
// 케이블카(theme.town.cable) 객실 안인지: 지붕에 가리므로 하늘에서 보는 카메라는 안 씀 (객실은 움직여서 시야 검사에 안 들어감)
const inCabin = (T, s) => { const q = T.theme.town && T.theme.town.cable, B = q && T.belts && T.belts[0]; return !!B && s > B.s0 - 15 && s < q.wall + 5; };
const roadOk = (T, s) => { // 앞에서 돌아보는 카메라가 달릴 수 있는 길인지 (터널 속 숨은 길 · 말린 길 · 끊긴 길 · 편도의 끝은 안 됨)
  if (T.p2p && (s > T.len - 4 || s < 0)) return false; const k = ((Math.round(s / T.ds) % T.N) + T.N) % T.N; return !Track.hidden(T, ((s % T.len) + T.len) % T.len) && !(T.wp && T.wp[k]) && !(T.gap && T.gap[k]);
};

const NEAR = 0.8, HELI = 11; // NEAR: 앞에서 돌아보는 카메라가 차의 옆 자리를 따라가는 비율 (차에 가까이 붙어서, 길 가운데로 많이 당기면 비스듬히 보임), HELI: 하늘에서 보는 거리 (m)
const heliBack = (A, B) => HELI + (B ? Math.min(30, A.distanceTo(B)) * 0.6 : 0); // 두 차를 같이 찍을 때는 벌어진 만큼 더 물러남
const CAM = {
  // 뒤따라가기: 차 뒤에서 낮게. b(앞차)가 있으면 그쪽도 조금 봄. 떨어지면 그 자리에 멈춰 골짜기를 내려다봄
  chase: {
    aim(s, cam, dt, first) {
      const o = car(s.a), g = o.kart.group.position, p = o.p, B = pack(s), side = wrap(Math.atan2(p.vx, p.vz) - p.dyaw), want = p.dyaw + (p.sp > 6 && Math.abs(side) < 1.6 ? side * 0.6 : 0);
      if (first || g.distanceTo(s.last) > 14) { s.yaw = want; s.y = g.y; s.fall = null; s.last = new THREE.Vector3(); s.tilt = 0; }
      s.last.copy(g); s.yaw += wrap(want - s.yaw) * ease(dt, 6); s.y += (g.y - s.y) * ease(dt, p.flags & F.AIR ? 10 : 24); cam.up.set(0, 1, 0);
      if (p.flags & F.FALL) {
        if (!s.fall) s.fall = { from: cam.position.clone(), to: new THREE.Vector3(g.x - Math.sin(s.yaw) * 2.5, g.y + 5, g.z - Math.cos(s.yaw) * 2.5), u: 0 };
        s.fall.u = Math.min(1, s.fall.u + dt / 0.45); cam.position.lerpVectors(s.fall.from, s.fall.to, s.fall.u * (2 - s.fall.u)); cam.lookAt(g); return;
      }
      s.fall = null; const D = (6.4 + p.sp * 0.02) * Z, H = 2.7 * Z, L = 9 * Z, cs = Math.sin(s.yaw), cc = Math.cos(s.yaw);
      v1.set(g.x - cs * D, s.y + H, g.z - cc * D); v2.set(g.x + cs * L, s.y + 1.1 * Z, g.z + cc * L); if (B) v2.lerp(v3.copy(B).setY(B.y + 0.8 * Z), 0.35 * clamp(((B.x - g.x) * cs + (B.z - g.z) * cc) / 6, 0, 1));
      if (o.rolled) { // 말린 길: 카메라도 그 면을 따라 돌아감 (game.js의 주행 카메라와 같은 식)
        const w = o.rolled, a = s.yaw - w.ta, ca = Math.cos(a), sa = Math.sin(a), e = Math.min(1, w.ed / 16), k = e * e * (3 - 2 * e), fx = w.tx * ca + w.lx * sa, fy = w.ty * ca + w.ly * sa, fz = w.tz * ca + w.lz * sa;
        cam.up.set(w.ux * k, w.uy * k + 1 - k, w.uz * k).normalize(); v1.lerp(v3.set(w.x - fx * D + w.ux * H, w.y - fy * D + w.uy * H, w.z - fz * D + w.uz * H), k); v2.lerp(v3.set(w.x + fx * L + w.ux * 1.2 * Z, w.y + fy * L + w.uy * 1.2 * Z, w.z + fz * L + w.uz * 1.2 * Z), k);
      }
      cam.position.copy(v1); cam.lookAt(v2); zoom(cam, 62 + Math.min(1, p.sp / 44) * 6, dt, first);
    },
    ok: () => true,
  },
  // 앞에서 돌아보기: 앞차 바로 앞을 같이 달리며 뒤를 봄 (쫓아오는 차가 다 보임)
  front: {
    aim(s, cam, dt, first) {
      const T = T_(), A = car(s.a).p, B = s.b != null && alive(s.b) ? car(s.b).p : null, lead = B && B.total > A.total && B.total - A.total < 30 && onMain(B) ? B : A, g = P(s.a), G = pack(s), at = lead.rs + (9.5 + lead.sp * 0.035) * 0.8;
      const i = clamp(lead.hi, 0, T.N - 1), along = lead.vx * T.tx[i] + lead.vz * T.tz[i]; if (first) { s.s = at; s.d = lead.rd * NEAR + (lead.rd > 0 ? -1.4 : 1.4) * Z; }
      let e = at - s.s; if (!T.p2p) { if (e > T.len / 2) e -= T.len; else if (e < -T.len / 2) e += T.len; } s.s += along * dt + e * ease(dt, 4);
      const k = ((Math.round(s.s / T.ds) % T.N) + T.N) % T.N; s.d += (clamp(lead.rd * NEAR + (s.d > lead.rd ? 1.4 : -1.4) * Z, -(T.hr[k] - 1.8), T.hl[k] - 1.8) - s.d) * ease(dt, 2.2);
      const q = Track.posAt(T, s.s, s.d), y = q.y + (T.bk ? Track.bankAt(T, s.s) * s.d : 0); s.y = first ? y : s.y + (y - s.y) * ease(dt, 9);
      cam.up.set(0, 1, 0); cam.position.set(q.x, s.y + 2.1 * Z, q.z); pairAim(v2, q.x, q.z, g, G, 0.4, 0.24); if (first) s.look = v2.clone(); else { s.look.x += A.vx * dt; s.look.z += A.vz * dt; s.look.lerp(v2, ease(dt, 9)); } cam.lookAt(s.look); zoom(cam, 34, dt, first); // (차 크기만큼 다가가면 뒤차가 금방 카메라를 지나쳐 장면이 끊기므로, 8m쯤 떨어져서 당겨 찍음)
    },
    ok(s) {
      const T = T_(), A = car(s.a), p = A.p, at = s.s != null ? s.s : p.rs + 8;
      if (A.rolled || !onMain(p) || p.flags & (F.FALL | F.RAIL) || !roadOk(T, at) || inCabin(T, p.rs)) return false;
      const q = Track.posAt(T, at, s.d || p.rd * NEAR); if (T.islands.length && Track.islandDist(T, q.x, q.z, q.y) < 1.6) return false;
      for (const [id, o] of stage.others) if (id !== s.a && o.p.t >= 0 && Math.hypot(o.p.dx - q.x, o.p.dz - q.z) < 3.4 * Z && Math.abs(o.p.y - q.y) < 3) return false; // (다른 차가 카메라를 들이받음)
      return Math.hypot(p.dx - q.x, p.dz - q.z) > 3.6 * Z;
    },
    ahead(s, memo = {}) { // 앞으로 2.4초 동안 쓸 수 있는지: 길이 이어지고, 점프대 · 언덕 너머로 넘어가 차가 안 보이게 되지 않는지 (고를 때 한 번. memo: 같은 차를 혼자로도, 다툼으로도 볼 때 두 번 안 세게 적어 두는 곳)
      if (memo.front !== undefined) return memo.front;
      const T = T_(), p = car(s.a).p; return memo.front = [0.4, 0.8, 1.2, 1.6, 2, 2.4].every((k) => { const at = p.rs + p.sp * k; if (!roadOk(T, at + 8)) return false; const c = Track.posAt(T, at + 8, p.rd * NEAR), q = Track.posAt(T, at, p.rd * NEAR); return see({ x: q.x, y: q.y + 0.9 * Z, z: q.z }, c.x, c.y + 2.1 * Z, c.z); });
    },
  },
  // 하늘에서: 뒤쪽 위에서 여러 대를 한꺼번에
  heli: {
    aim(s, cam, dt, first) {
      const T = T_(), p = car(s.a).p, A = P(s.a), B = pack(s), M = v1.copy(A); if (B) M.lerp(B, 0.5); const i = clamp(p.hi, 0, T.N - 1), dir = p.sp > 5 ? Math.atan2(p.vx, p.vz) : Math.atan2(T.tx[i], T.tz[i]);
      if (first) { s.M = M.clone(); s.yaw = dir + s.side * 0.5; s.back = heliBack(A, B); s.fwd = B ? 0.5 : 2.5; }
      s.M.x += p.vx * dt; s.M.z += p.vz * dt; s.M.lerp(M, ease(dt, 3)); s.yaw += wrap(dir + s.side * 0.5 - s.yaw) * ease(dt, 1.1); s.back += (heliBack(A, B) - s.back) * ease(dt, 1.4); s.fwd += ((B ? 0.5 : 2.5) - s.fwd) * ease(dt, 1.4);
      cam.up.set(0, 1, 0); cam.position.set(s.M.x - Math.sin(s.yaw) * s.back, s.M.y + s.back * 0.62, s.M.z - Math.cos(s.yaw) * s.back); v2.copy(s.M); v2.x += Math.sin(s.yaw) * s.fwd; v2.z += Math.cos(s.yaw) * s.fwd; cam.lookAt(v2); zoom(cam, 46, dt, first);
    },
    ok: (s) => !car(s.a).rolled && !(car(s.a).p.flags & F.FALL) && !inCabin(T_(), car(s.a).p.rs),
    ahead(s, memo = {}) { // 앞으로 2.4초 동안 다리 · 지붕 · 언덕에 안 가리는지. 한쪽이 막히면 반대쪽에서
      const T = T_(), p = car(s.a).p, D = heliBack(P(s.a), pack(s)), key = (side) => 'heli' + side + (D > HELI + 1 ? s.b : ''), clear = (side) => (memo[key(side)] !== undefined ? memo[key(side)] : memo[key(side)] = [0, 0.8, 1.6, 2.4].every((k) => { let at = p.rs + p.sp * k; if (T.p2p) at = Math.min(at, T.len - 2); if (inCabin(T, at)) return false; const q = Track.posAt(T, at, 0), a = q.yaw + side * 0.5; return see({ x: q.x, y: q.y + 0.9 * Z, z: q.z }, q.x - Math.sin(a) * D, q.y + D * 0.62, q.z - Math.cos(a) * D); }));
      const side = s.side || (Math.random() < 0.5 ? -1 : 1); s.side = clear(side) ? side : clear(-side) ? -side : 0; return s.side !== 0;
    },
  },
  // 길가 카메라: 한자리에 서서 지나가는 차를 따라 돌아봄. 멀면 당겨 찍음
  spot: {
    aim(s, cam, dt, first) {
      const A = P(s.a), B = pack(s), p = car(s.a).p, half = pairAim(v2, s.pos.x, s.pos.z, A, B, 0.4, 0.3); cam.up.set(0, 1, 0);
      if (!first && s.who !== s.a) { s.q0 = cam.quaternion.clone(); s.u = 0; s.look = null; } s.who = s.a; // (결승선: 다음 차로 눈을 돌림)
      if (first || !s.look) s.look = v2.clone(); else { s.look.x += p.vx * dt; s.look.z += p.vz * dt; s.look.lerp(v2, ease(dt, 10)); }
      cam.position.copy(s.pos); cam.lookAt(s.look); if (s.q0) { if (!s.u) s.pan = clamp(s.q0.angleTo(cam.quaternion) / 3.4, 0.35, 0.85); s.u = Math.min(1, s.u + dt / s.pan); cam.quaternion.slerpQuaternions(s.q0, cam.quaternion.clone(), s.u * s.u * (3 - 2 * s.u)); if (s.u >= 1) s.q0 = null; }
      const D = s.pos.distanceTo(s.look), tall = Math.atan((4 * Z + D * 0.03) / Math.max(4, D)), wide = half ? Math.atan(Math.tan(Math.min(1, half + 2.5 * Z / Math.max(6, D))) / (cam.aspect * (1 - cover))) : 0; zoom(cam, clamp(2 * Math.max(tall, wide) * 57.3, 9, 66), dt, first, 6); s.near = Math.min(s.near == null ? D : s.near, D); s.D = D;
    },
    ok: (s, t) => !(car(s.a).p.flags & F.FALL) && !car(s.a).rolled && !(s.D > s.near + 34) && !(s.D > 170) && !(t - s.at > 1500 && s.near > 120),
  },
  // 출발 줄을 훑기
  grid: {
    aim(s, cam, dt, first, t) {
      const T = T_(), u = clamp((t + 4500) / 3300, 0, 1), e = u * u * (3 - 2 * u), q = Track.posAt(T, mix(-3, -29, e), s.side * Math.min(T.half - 1.4, 4.5)), l = Track.posAt(T, mix(-13, -15, e), 0); cam.up.set(0, 1, 0);
      cam.position.set(q.x, q.y + mix(0.8, 3, e), q.z); cam.lookAt(l.x, l.y + 0.3, l.z); zoom(cam, mix(48, 56, e), dt, first);
    },
    ok: () => true,
  },
  // 출발: 줄 앞에 낮게 서서 달려 나오는 차들을 봄
  launch: {
    aim(s, cam, dt, first, t) {
      const T = T_(), q = Track.posAt(T, 3, s.side * Math.min(T.half - 1.2, 6)), l = Track.posAt(T, -11, 0), A = P(s.a); cam.up.set(0, 1, 0); cam.position.set(q.x, q.y + 1, q.z); v2.set(l.x, l.y + 0.5, l.z); if (t > 0 && A) v2.lerp(v3.copy(A).setY(A.y + 0.8 * Z), clamp(t / 900, 0, 1));
      if (first) s.look = v2.clone(); else s.look.lerp(v2, ease(dt, 7)); cam.lookAt(s.look); zoom(cam, 42 + clamp(t / 1200, 0, 1) * 20, dt, first);
    },
    ok: () => true,
  },
  // 결승선 너머에서 들어오는 차를 봄
  finish: { aim(s, cam, dt, first) { CAM.spot.aim(s, cam, dt, first); }, ok: (s) => !car(s.a).rolled },
  // 이긴 차 둘레를 천천히 돎
  orbit: {
    aim(s, cam, dt, first) {
      const A = P(s.a), R = 5.6 * Z, H = 2.4 * Z;
      if (first) { // 앞모습부터. 벽 · 집 · 다른 차에 안 가리는 쪽에서 시작
        const w0 = car(s.a).p.dyaw - 0.9, others = [...stage.others].filter(([id, o]) => id !== s.a && o.p.t >= 0).map(([, o]) => o.kart.group.position); let best = -1;
        const open = (a) => { const x = A.x + Math.sin(a) * R, z = A.z + Math.cos(a) * R; if (!see({ x: A.x, y: A.y + 0.9 * Z, z: A.z }, x, A.y + H, z)) return 0; for (const q of others) { const u = clamp(((q.x - A.x) * (x - A.x) + (q.z - A.z) * (z - A.z)) / (R * R), 0.25, 1.3); if (Math.hypot(A.x + (x - A.x) * u - q.x, A.z + (z - A.z) * u - q.z) < 1.9 * Z) return 0; } return 1; };
        for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) { const a = w0 + k * 0.785; let n = 0; for (let j = 0; j < 5; j++) n += open(a + j * 0.25); if (n > best) { best = n; s.w = a; } }
      }
      s.w += dt * 0.42; cam.up.set(0, 1, 0); cam.position.set(A.x + Math.sin(s.w) * R, A.y + H, A.z + Math.cos(s.w) * R); cam.lookAt(A.x, A.y + 0.75 * Z, A.z); zoom(cam, 46, dt, first);
    },
    ok: () => true,
  },
};
// 길가 카메라 자리 고르기: 본 코스 s0 옆의 몇 자리 가운데, 앞뒤 길이 잘 보이는 곳. need: 보여야 하는 곳들(없으면 앞뒤 길), 돌려주는 것은 { pos, f: 보이는 비율 } 또는 null
// 한 곳에 선을 백 개까지 그어 보므로 장면을 바꾸는 순간에 하면 폰이 멈칫함 → 코스를 따라 SPOT_GAP마다 미리 골라 두고(spotJob: 대기실에서, 못 끝냈으면 중계를 보는 동안 조금씩), 장면을 고를 때는 골라 둔 것만 씀
const SPOT_GAP = 12, spots = new Map(); let spotAt = 0, spotJob = null, goal; // spotAt: 어디까지 훑었는지(m), goal: 결승선 너머 자리
function* findSpot(s0, need) { // (yield = 쉬는 자리: 후보 하나마다)
  const T = T_(), key = Math.round(s0); if (!need && spots.has(key)) return spots.get(key);
  const i = ((key % T.N) + T.N) % T.N, pts = need || []; let best = null;
  if (!need) for (let s = s0 - 62; s <= s0 + 26; s += 8) { if ((T.p2p && (s < 0 || s > T.len - 2)) || Track.hidden(T, ((s % T.len) + T.len) % T.len)) continue; const q = Track.posAt(T, s, 0); pts.push([q.x, q.y + 0.8, q.z]); }
  if (pts.length > 4 && !(T.wp && T.wp[i])) for (const [out, h, w] of [[2.4, 3.6, 1], [7, 6.5, 0.95], [-1.1, 2.6, 0.9], [14, 11, 0.8]]) for (const sg of [1, -1]) {
    if (best && w <= best.v) continue; yield; // (다 보여도 지금 것보다 나을 수 없음)
    const d = sg * ((sg > 0 ? T.hl : T.hr)[i] + out), q = Track.posAt(T, s0, d), pos = new THREE.Vector3(q.x, q.y + h + (T.bk ? Math.max(0, T.bk[i] * d) : 0), q.z); if (sight.tight(pos.x, pos.y, pos.z, 0.9)) continue;
    let n = pts.length, f = 1; for (const p of pts) if (sight.blocked(p[0], p[1], p[2], pos.x, pos.y, pos.z)) { f = --n / pts.length; if (f < 0.8 || (best && f * w <= best.v)) break; } // (남은 곳이 다 보여도 못 쓰면 그만 셈)
    if (f >= 0.8 && (!best || f * w > best.v)) best = { pos, f, v: f * w };
  }
  if (!need) spots.set(key, best); return best;
}
const spotKey = (p) => Math.round((p.rs + p.sp * 1.75) / SPOT_GAP) * SPOT_GAP, spotEnd = (T) => (T.p2p ? T.fin - 6 : T.len + 120); // 달리는 차가 1.75초 뒤에 지날 곳
function wantSpot() { // 다음에 고를 곳: 달리는 차들의 바로 앞부터, 그다음은 코스를 차례로. 다 했으면 null
  const end = spotEnd(T_()); for (const o of stage.others.values()) if (o.p.t >= 0 && o.p.sp > 10) for (let s = spotKey(o.p), k = 0; k < 3; k++, s += SPOT_GAP) if (s <= end && !spots.has(s)) return s;
  for (; spotAt <= end; spotAt += SPOT_GAP) if (!spots.has(spotAt)) return spotAt; return null;
}
function* findSpots() { for (let s; (s = wantSpot()) !== null;) yield* findSpot(s); finishSpot(); }
function spotStep(ms) { if (spotAt > spotEnd(T_()) && !spotJob) return; const until = performance.now() + ms; do { if (!spotJob) spotJob = findSpots(); if (spotJob.next().done) { spotJob = null; return; } } while (performance.now() < until); }
function finishSpot() { // 결승선 너머 (코스마다 한 번만 고름)
  if (goal !== undefined) return goal; const T = T_(), fin = T.p2p ? T.fin : 0, pts = []; for (let s = fin - 80; s <= fin + 6; s += 8) { const q = Track.posAt(T, s, 0); pts.push([q.x, q.y + 0.8, q.z]); }
  let best = null; for (const [ahead, side, h] of [[17, 0.72, 2.8], [23, 0.78, 3.4], [13, 0.7, 2.4], [28, 0.2, 6]]) for (const sg of [1, -1]) { const s = fin + ahead; if (T.p2p && s > T.len - 1) continue; const i = Math.round(s / T.ds) % T.N, q = Track.posAt(T, s, sg * side * T.hw[i]), pos = new THREE.Vector3(q.x, q.y + h, q.z); if (sight && sight.done && sight.tight(pos.x, pos.y, pos.z, 0.7)) continue;
    let n = 0; for (const p of pts) if (see({ x: p[0], y: p[1], z: p[2] }, pos.x, pos.y, pos.z)) n++; if (!best || n > best.n) best = { pos, n }; }
  const pos = best ? best.pos : null; if (sight && sight.done) goal = pos; return pos;
}

// ========== 2. 감독: 경기 중에 무엇을 볼지 ==========
const total = (id) => car(id).p.total, finishAt = () => (T_().drill ? Infinity : T_().p2p ? T_().fin : rec.laps * T_().len);
const person = (id) => { const q = api.snap().players.find((p) => p.id === id); return !!q && !q.bot; };
// 그 장면의 첫 화면에서 차가 안 가리는지 (그리지는 않고 카메라만 놓아 봄)
const probe = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 700);
function inView(s, t) { const q = { ...s, at: t, side: s.side || 1 }, A = P(s.a); probe.aspect = stage.camera.aspect; aimShot(q, probe, 0, true, t); return see(probe.position, A.x, A.y + 0.9 * Z, A.z); }
class Director {
  constructor() { this.shot = null; this.order = []; this.swap = new Map(); this.was = new Map(); this.seen = new Map(); this.news = null; this.lastType = ''; this.hidden = 0; this.capAt = 0; this.hitAt = 0; this.shotAt = 0; this.moved = new Map(); this.said = new Map(); this.saidAt = -1e9; }
  done(id, t) { const f = rec.fin.get(id); return !!f && f.ms <= t; }
  // 순위 (엎치락뒤치락할 때 깜빡이지 않게, 1.2m 넘게 0.25초 앞서야 바뀐 것으로 침)
  rank(t) {
    const live = [...stage.others.keys()].filter(alive), f = (id) => (this.done(id, t) ? rec.fin.get(id).ms : Infinity); this.order = this.order.filter((id) => live.includes(id));
    if (this.order.length !== live.length) { this.order = live.sort((a, b) => f(a) - f(b) || total(b) - total(a)); return; }
    for (let i = 0; i + 1 < this.order.length; i++) {
      const a = this.order[i], b = this.order[i + 1], k = b + '>' + a, fa = f(a), fb = f(b), ahead = fa !== fb ? fb < fa : !Number.isFinite(fa) && total(b) > total(a) + 1.2;
      if (!ahead) { this.swap.delete(k); continue; } const since = this.swap.get(k); if (since == null && fa === fb) this.swap.set(k, t); else if (t - since > 250 || fa !== fb) { this.swap.delete(k); this.order[i] = b; this.order[i + 1] = a; if (t > 3000 && fa === fb) this.tell(t, 'pass', b, a, i + 1); }
    }
  }
  tell(t, kind, a, b, place) { // 방금 일어난 일
    if (T_().drill) return; // (기술 연습장: 순위도 추월도 없음)
    const s = this.shot, here = s && (s.a === a || s.b === a || s.a === b), text = car(a).name + ' ' + { pass: place + '등!', fall: '추락!', flat: '납작!', spin: '미끄덩!', rocket: '로켓 맞음!', block: '막음!', fin: this.order.indexOf(a) + 1 + '등 골인!' }[kind];
    // 추월은 자주 일어나니 1등이 바뀔 때와 사람이 3등 안에 들 때만, 같은 두 차가 엎치락뒤치락할 때는 6초에 한 번만 큰 글자로
    if (kind === 'pass') { const pair = Math.min(a, b) + ',' + Math.max(a, b), ago = t - (this.said.has(pair) ? this.said.get(pair) : -1e9); if (ago < 6000) return; if (here && (place === 1 || (place <= 3 && person(a))) && t - this.saidAt > 3000) { this.said.set(pair, this.saidAt = t); flash(text); } }
    else if (here) flash(text);
    const big = (person(a) ? 1.4 : 0.6) * (this.order.indexOf(a) < 3 ? 1.3 : 1) * ({ fall: 1.2, flat: 1.4, rocket: 1.2, spin: 0.7, pass: place === 1 ? 1.5 : 0.7 }[kind] || 0); if (!here && big >= 1 && (!this.news || big > this.news.big)) this.news = { t, kind, a, b, big, text };
  }
  watch(t) { // 깃발이 바뀌는 순간 · 아이템 소식
    for (const [id, o] of stage.others) { if (!alive(id)) continue; if (o.p.sp > 3 || o.p.flags & (F.FALL | F.FLAT)) this.moved.set(id, t); const w = this.was.get(id) || 0, up = (q) => o.p.flags & q && !(w & q); if (t > 0) { if (up(F.FALL)) this.tell(t, 'fall', id); if (up(F.FLAT)) this.tell(t, 'flat', id); if (up(F.SPIN) && !rec.item) this.tell(t, 'spin', id); if (this.done(id, t) && !this.done(id, this.prevT)) this.tell(t, 'fin', id); } this.was.set(id, o.p.flags); }
    for (; this.hitAt < rec.hits.length && rec.hits[this.hitAt].t <= t; this.hitAt++) { const h = rec.hits[this.hitAt]; if (t - h.t > 500) continue; if (!h.blocked && h.kind === 'rocket') items.boom(h.who); this.tell(t, h.blocked ? 'block' : h.kind === 'rocket' ? 'rocket' : 'spin', h.who, h.by); }
    for (; this.shotAt < rec.shots.length && rec.shots[this.shotAt].t <= t; this.shotAt++) { const h = rec.shots[this.shotAt]; if (t - h.t < 500 && (person(h.to) || this.order.indexOf(h.to) < 2)) this.rocket = h; } // 로켓이 날아가는 중: 맞기 전에 노린 차를 앞에서 비춤
    this.prevT = t;
  }
  cut(t, s) { // 장면 바꾸기
    s.at = t; if (s.side == null) s.side = Math.random() < 0.5 ? -1 : 1; this.shot = s; this.lastType = s.type; this.hidden = 0; this.fresh = true; this.capAt = 0;
  }
  // 고를 만한 장면을 모두 늘어놓고 점수가 가장 높은 것
  pick(t) {
    const run = this.order.filter((id) => !this.done(id, t) && alive(id)), all = run.length ? run : this.order, opts = []; if (!all.length) return;
    const folk = all.some(person), idle = (id) => t - (this.moved.get(id) || 0) > 4000, secs = [...this.seen.values()], mean = secs.length ? secs.reduce((a, b) => a + b, 0) / Math.max(1, all.length) : 0;
    const fair = (id) => (idle(id) ? -0.2 : person(id) || !folk ? clamp((mean - (this.seen.get(id) || 0)) / 14000, -0.25, 0.7) : -0.1), worth = (id) => (folk && !person(id) ? 0.55 : 1) * (idle(id) ? 0.15 : 1);
    const last = this.shot, memos = new Map(), add = (a, b, v) => {
      const p = car(a).p; let memo = memos.get(a); if (!memo) memos.set(a, memo = {}); if (last && last.a === a && last.b === b) v *= 0.8;
      for (const type of ['chase', 'front', 'heli', 'spot']) {
        const s = { type, a, b }; if (type === 'chase' && b != null) { s.a = b; s.b = a; } // (뒤따라가기는 쫓는 차 뒤에서)
        if (type === 'spot') { if (!sight || !sight.done || !onMain(p) || p.sp < 14 || car(a).rolled) continue; const T = T_(), s0 = spotKey(p); if (T.p2p && s0 > spotEnd(T)) continue; const q = spots.get(s0); if (!q || !see(q.pos, p.dx, p.y + 0.8 * Z, p.dz)) continue; s.pos = q.pos; } // (아직 안 골라 둔 곳이면 이번에는 다른 카메라로)
        if (type === 'heli' && T_().roof.some((r) => p.rs > r[0] - 30 && p.rs < r[1] + 5)) continue;
        if (!CAM[type].ok(s, t) || (CAM[type].ahead && !CAM[type].ahead(s, memo))) continue; opts.push([v * LIKE[type] * (type === this.lastType ? AGAIN : 1) * (0.8 + Math.random() * 0.4) * (b == null && type === 'front' ? 0.6 : 1), s]);
      }
    };
    all.forEach((id, i) => {
      add(id, null, (i === 0 ? 0.5 : 0.34) * worth(id) + fair(id) * 0.8); // 혼자 달리는 차
      const n = all[i + 1]; if (n == null) return; const gap = total(id) - total(n); if (gap < FIGHT && P(id).distanceTo(P(n)) < FIGHT + 12) add(id, n, (0.55 + (1 - gap / FIGHT) * 0.5) * (i === 0 ? 1.45 : 1 - i * 0.04) * Math.max(worth(id), worth(n)) * (person(id) && person(n) ? 1.2 : 1) + Math.max(fair(id), fair(n)) * 0.6);
    });
    opts.sort((a, b) => b[0] - a[0]); const best = opts.find((o) => inView(o[1], t)); this.cut(t, best ? best[1] : { type: 'chase', a: all[0], b: null });
  }
  update(t, dt, cam) {
    this.rank(t); this.watch(t); const T = T_(), s0 = this.shot, age = s0 ? t - s0.at : Infinity;
    if (s0 && !alive(s0.a)) this.shot = null;
    if (t < 2300 && this.order.length && !(t > 900 && s0 && s0.type === 'launch' && alive(s0.a) && total(s0.a) > 16)) { // (앞차가 카메라를 지나 멀어지면 끝)
        // 출발 줄 → 출발
      const want = t < -1150 ? 'grid' : 'launch'; if (!this.shot || (this.shot.type !== want && ['grid', 'launch'].includes(this.shot.type)) || (t < 0 && this.shot.type !== want)) this.cut(t, { type: want, a: this.order[0], b: null, side: this.shot ? -this.shot.side : 1 });
    } else {
      const next = this.order.find((id) => !this.done(id, t)), left = next != null ? finishAt() - total(next) : Infinity, sp = next != null ? car(next).p.sp : 0, close = left < Math.max(70, sp * 2.3), soon = left < Math.max(110, sp * 4.4), S = this.shot; // 곧 들어올 차
      if (S && S.type === 'finish') { if (close && this.done(S.a, t) && next !== S.a && t - rec.fin.get(S.a).ms > 350) { S.a = next; } else if (!close && this.done(S.a, t) && t - rec.fin.get(S.a).ms > 1500) this.pick(t); }
      else if (close && next != null && !car(next).rolled && (this.order.indexOf(next) < 3 || person(next))) { if (!this.goal) this.goal = finishSpot(); const g = P(next); if (this.goal && (left < 25 || see(this.goal, g.x, g.y + 0.9 * Z, g.z))) this.cut(t, { type: 'finish', a: next, b: null, pos: this.goal }); }
      else if (!S || (age > LEN[S.type] && !soon) || !S.type || (S.type !== 'chase' && !CAM[S.type].ok(S, t) && age > 300) || (S.type === 'launch') || (this.done(S.a, t) && next != null && t - rec.fin.get(S.a).ms > 900) || this.hidden > 0.4) this.pick(t);
      else if (this.rocket) { const h = this.rocket; this.rocket = null; if (age > MIN_MS && alive(h.to) && alive(h.by) && S.a !== h.to) { const q = { type: 'front', a: h.to, b: h.by }; this.cut(t, CAM.front.ok(q, t) && inView(q, t) ? q : { type: 'chase', a: h.to, b: null }); } }
      else if (this.news && t - this.news.t > 500) this.news = null;
      else if (this.news && age > MIN_MS && alive(this.news.a)) { const n = this.news; this.news = null; const q = { type: 'heli', a: n.a, b: n.b }; this.cut(t, n.kind === 'pass' && CAM.heli.ok(q) && CAM.heli.ahead(q) && inView(q, t) ? q : { type: 'chase', a: n.a, b: n.kind === 'pass' ? n.b : null }); flash(n.text); if (n.kind === 'pass') this.said.set(Math.min(n.a, n.b) + ',' + Math.max(n.a, n.b), this.saidAt = t); }
      else if (S.b != null && total(S.a) !== undefined && alive(S.b) && Math.abs(total(S.a) - total(S.b)) > FIGHT * 1.8 && age > MIN_MS) this.pick(t); // 다툼이 끝남
    }
    const s = this.shot; if (!s) return; aimShot(s, cam, dt, this.fresh, t); this.fresh = false; eye = car(s.a).p; if (s.type !== 'grid' && s.type !== 'launch') this.seen.set(s.a, (this.seen.get(s.a) || 0) + dt * 1000);
    const A = P(s.a); this.hidden = see(cam.position, A.x, A.y + 0.9 * Z, A.z) ? Math.max(0, this.hidden - dt * 2) : this.hidden + dt;
    if (t - this.capAt > 250) { this.capAt = t; this.caption(t, s); }
  }
  caption(t, s) {
    const lead = this.order[0], T = T_(); ui.last.classList.toggle('on', !T.p2p && rec.laps > 1 && lead != null && !this.done(lead, t) && total(lead) >= (rec.laps - 1) * T.len);
    if (s.type === 'grid' || s.type === 'launch') return caption(null); if (T.drill) return caption('연습 중', s.a); const i = this.order.indexOf(s.a), place = (k) => (k === 0 ? '선두' : k + 1 + '등');
    if (this.done(s.a, t)) return caption(i + 1 + '등 골인', s.a);
    const j = s.b == null ? -1 : this.order.indexOf(s.b); if (j < 0 || Math.abs(i - j) > 1 || !pack(s)) return caption(s.type === 'finish' ? '결승선 앞' : place(i), s.a);
    const up = Math.min(i, j), g = Math.abs(total(s.a) - total(s.b)), v = Math.max(12, car(s.a).p.sp); caption(up + 1 + '등 다툼', i < j ? s.a : s.b, i < j ? s.b : s.a, g / v < 0.1 ? '나란히' : (g / v).toFixed(1) + '초 차');
  }
}
function aimShot(s, cam, dt, first, t) { cam.near = 0.3; CAM[s.type].aim(s, cam, dt, first, t); }

// ========== 3. 다시 보기 ==========
// 적어 둔 것을 0.1초마다 훑어서 추월 · 추락 · 명중 · 결승을 찾고 점수를 매김
const NAME = (id) => { const q = (api.snap().results || []).find((r) => r.id === id) || api.snap().players.find((p) => p.id === id); return q ? q.name : '?'; };
function* highlights() { // (yield = 쉬는 자리: 결과가 뜨는 순간 폰이 멈칫하지 않게 조금씩)
  const T = T_(), ids = [...rec.cars.keys()].filter((id) => rec.cars.get(id).n > 10 && stage.others.has(id)), out = [], end = finishAt(), STEP = 100, n = Math.floor(rec.end / STEP), tot = new Map(), pt = {};
  const fin = [...rec.fin].filter(([id]) => ids.includes(id)).sort((a, b) => a[1].ms - b[1].ms), finMs = (id) => (rec.fin.get(id) ? rec.fin.get(id).ms : Infinity), won = fin.length ? fin[0][1].ms : rec.end, man = (id) => (person(id) ? 1 : 0);
  const at = (id, t) => { const c = rec.cars.get(id), i = seek(c, t) * W, j = Math.min(i + W, (c.n - 1) * W), u = j > i ? clamp((t - c.d[i]) / (c.d[j] - c.d[i]), 0, 1) : 0; pt.x = mix(c.d[i + 1], c.d[j + 1], u); pt.z = mix(c.d[i + 3], c.d[j + 3], u); pt.f = c.d[i + 8]; pt.total = mix(c.d[i + 9], c.d[j + 9], u); return pt; };
  for (const id of ids) { const a = new Float32Array(n + 1), c = rec.cars.get(id); for (let k = 0; k <= n; k++) a[k] = at(id, k * STEP).total; tot.set(id, a); // 깃발: 추락 · 납작 · 미끄러짐
    for (let i = 1; i < c.n; i++) { const f = c.d[i * W + 8], g = c.d[(i - 1) * W + 8], t = c.d[i * W], up = (q) => f & q && !(g & q); if (i % 400 === 0) yield; if (f === g || t < 500 || t > finMs(id)) continue; const lead = () => ids.every((o) => o === id || finMs(o) > t && tot.has(o) ? !(tot.get(o) && tot.get(o)[Math.floor(t / STEP)] > c.d[i * W + 9]) : true);
      if (up(F.FALL)) out.push({ kind: 'fall', key: t + 250, a: id, b: null, score: 36 + 16 * man(id) + (lead() ? 10 : 0), title: '추락!' }); if (up(F.FLAT)) out.push({ kind: 'flat', key: t, a: id, b: null, score: 46 + 14 * man(id), title: '납작!' }); if (up(F.SPIN) && !rec.item) out.push({ kind: 'spin', key: t, a: id, b: null, score: 22 + 12 * man(id), title: '미끄덩!' }); } yield; }
  for (const h of rec.hits) if (!h.blocked && ids.includes(h.who)) { const pass = ids.includes(h.by) && h.by !== h.who; out.push({ kind: 'hit', key: h.t, a: h.who, b: pass ? h.by : null, score: (h.kind === 'rocket' ? 38 : 24) + 14 * man(h.who) + (pass ? 6 * man(h.by) : 0), title: h.kind === 'rocket' ? '로켓 명중!' : '바나나!' }); }
  const placeOf = (id, k) => { let r = 1; for (const o of ids) if (o !== id && (finMs(o) <= k * STEP || tot.get(o)[k] > tot.get(id)[k])) r++; return r; };
  for (const a of ids) for (const b of ids) { // a가 b를 앞지른 순간 (1.2초 앞뒤로 확실한 것만)
    if (a === b) continue; yield; const A = tot.get(a), B = tot.get(b);
    for (let k = 40; k < n; k++) { if (!(A[k] > B[k] && A[k - 1] <= B[k - 1])) continue; const t = k * STEP; if (t >= finMs(a) || t >= finMs(b)) break; const k0 = Math.max(0, k - 12), k1 = Math.min(n, k + 10); if (!(A[k0] < B[k0]) || !(A[k1] > B[k1])) continue;
      const p = at(a, t), x = p.x, z = p.z, q = at(b, t), gap = Math.hypot(q.x - x, q.z - z); if (gap > 14) continue; const late = clamp(A[k] / end, 0, 1), place = placeOf(a, Math.min(n, k + 3)), bad = at(b, t - 400).f & (F.FALL | F.FLAT | F.SPIN);
      let again = 0; for (let m = Math.max(1, k - 60); m < Math.min(n, k + 40); m++) if ((A[m] > B[m]) !== (A[m - 1] > B[m - 1])) again++;
      out.push({ kind: 'pass', key: t, a, b, place, score: 24 + (place === 1 ? 34 : place <= 3 ? 12 : 4) + late * late * 26 + Math.min(4, again) * 5 + 12 * man(a) + 8 * man(b) + (gap < 6 ? 6 : 0) - (bad ? 14 : 0), title: place === 1 ? (late > 0.8 ? '막판 역전!' : '1등을 빼앗다!') : place + '등으로 추월!' }); } }
  fin.forEach(([id, f], i) => { const n2 = fin[i + 1], d = n2 ? n2[1].ms - f.ms : Infinity; if (i === 0) out.push({ kind: 'finish', key: f.ms, a: id, b: d < 1500 ? n2[0] : null, score: 200, title: d < 400 ? '간발의 차!' : '1등 골인!', gap: d }); else if (d < 450) out.push({ kind: 'finish', key: f.ms, a: id, b: n2[0], score: 44 - i * 2 + (450 - d) / 18 + 14 * (man(id) + man(n2[0])), title: i + 1 + '등을 가린 결승!', gap: d }); });
  const my = phone && api.me(); if (my) for (const q of out) if (q.kind !== 'finish' || q.score < 200) q.score += q.a === my.id ? MINE : q.b === my.id ? MINE * 0.6 : 0; // 폰: 내가 나온 장면을 조금 더 좋아함
  // 겹치는 것은 하나만, 같은 종류가 이어지면 조금 깎음
  const got = []; while (got.length < CLIPS && out.length) { let bi = -1, bv = 20; out.forEach((q, i) => { if (got.some((g) => Math.abs(g.key - q.key) < 4200)) return; const v = q.score - 11 * got.filter((g) => g.kind === q.kind).length - 6 * got.filter((g) => g.a === q.a).length; if (v > bv) { bv = v; bi = i; } }); if (bi < 0) break; got.push(out.splice(bi, 1)[0]); }
  for (const q of got) { const pre = q.kind === 'finish' ? 2600 : q.kind === 'pass' ? 2700 : 2000, post = q.kind === 'finish' ? (q.b != null ? Math.min(1500, q.gap) + 700 : 900) : q.kind === 'fall' ? 1300 : 1500; q.t0 = Math.max(0, q.key - pre); q.t1 = Math.min(rec.end, q.key + post); }
  return got.sort((a, b) => a.key - b.key).map((q) => Object.assign(q, { won: q.key >= won - 1 }));
}
const here = (id) => id == null || stage.others.has(id);
class Reel {
  constructor() { this.list = null; this.find = highlights(); this.i = -1; this.t = rec.end; this.loop = 0; this.left = 2600; this.shot = null; this.stop = false; this.pick(); this.cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 700); this.lastType = ''; }
  pick() { this.win = ((api.snap().results || []).find((q) => stage.others.has(q.id)) || {}).id; } // 아직 있는 차 가운데 가장 앞 등수
  // 다시 보기 도중에 나간 사람의 차는 없어짐: 그 차가 나오는 장면을 빼고, 보고 있던 장면이면 처음(이긴 차)부터
  lost() {
    const ok = (q) => here(q.a) && here(q.b), list = this.list || []; if (here(this.win) && list.every(ok)) return;
    this.pick(); this.i = -1; this.t = rec.end; this.left = 1500; this.shot = null; if (this.list) { this.list = list.filter(ok); this.it = null; this.job = this.list.filter((q) => q.shot).length; } // (카메라를 정해 둔 장면은 그대로 씀)
  }
  // 고른 장면을 어느 카메라로 볼지: 후보마다 그 장면을 미리 한 번 돌려 보고(그리지는 않음) 차가 잘 보이는 비율로 고름
  *plan(q) {
    const T = T_(), pa = car(q.a).p, tries = [], at = (t, id) => { const o = car(id); pose(rec.cars.get(id), t, o.p); if (!T.hasRoll || !T.wp[o.p.hi]) { o.rolled = null; o.kart.group.position.set(o.p.dx, o.p.y, o.p.dz); } };
    const set = (t) => { at(t, q.a); if (q.b != null) at(t, q.b); }; set(q.key);
    if (q.kind === 'finish') { const pos = finishSpot(); if (pos) tries.push([1.4, { type: 'finish', a: q.a, b: q.b, pos }]); }
    else {
      const pts = [], base = pa.rs; if (sight && sight.done && onMain(pa)) { for (let t = q.key - 1900; t <= q.key + 900; t += 250) { set(t); const g = P(q.a); pts.push([g.x, g.y + 0.8, g.z]); } } const cabin = inCabin(T, pa.rs); // (쉬는 사이에 화면이 차들을 보고 있는 시각으로 되돌려 놓으므로, 차 자리에서 볼 것은 쉬기 전에)
      if (pts.length) for (const o of [10, 24, 0, 38]) { const sp = yield* findSpot(T.p2p ? clamp(base + o, 0, T.len - 2) : (base + o + T.len) % T.len, pts); if (sp) { tries.push([1.1, { type: 'spot', a: q.a, b: q.b, pos: sp.pos }]); break; } }
      if (q.kind !== 'fall') tries.push([q.kind === 'pass' ? 1.15 : 1, { type: 'front', a: q.b != null && q.kind === 'pass' ? q.b : q.a, b: q.kind === 'pass' ? q.a : q.b }]);
      if (!cabin) tries.push([0.8, { type: 'heli', a: q.a, b: q.b, side: 1 }]); tries.push([q.kind === 'fall' ? 1 : 0.75, { type: 'chase', a: q.a, b: q.b }]);
    }
    let best = null;
    for (const [w, s] of tries) {
      s.side = s.side || 1; s.at = q.t0; let n = 0, good = 0, bad = 0, first = true, vis = Infinity; const cam = this.cam; cam.aspect = stage.camera.aspect;
      for (let t = q.t0, k = 1; t <= q.t1; t += 100, k++) {
        if (k % 6 === 0) yield; set(t); if (car(q.a).rolled !== null && T.hasRoll && T.wp[car(q.a).p.hi]) { if (s.type !== 'chase') bad++; n++; good += s.type === 'chase' ? 1 : 0; continue; }
        if (!first && s.type !== 'chase' && s.type !== 'finish' && s.type !== 'spot' && !CAM[s.type].ok(s, t)) { bad++; n++; continue; }
        aimShot(s, cam, first ? 0 : 0.1, first, t); first = false; cam.updateMatrixWorld(); n++;
        const near = Math.abs(t - q.key) < 700 ? 2 : 1, A = P(q.a); v1.copy(A).setY(A.y + 0.6 * Z).project(cam); let v = see(cam.position, A.x, A.y + 0.9 * Z, A.z) && Math.abs(v1.x) < 0.95 * (1 - cover) && Math.abs(v1.y) < 0.95 && v1.z < 1 ? 1 : 0;
        if (v && t < vis) vis = t; if (q.b != null) { const B = P(q.b); v2.copy(B).setY(B.y + 0.6 * Z).project(cam); v = v * 0.7 + (Math.abs(v2.x) < 0.95 * (1 - cover) && Math.abs(v2.y) < 0.95 && v2.z < 1 && see(cam.position, B.x, B.y + 0.9 * Z, B.z) ? 0.3 : 0); } good += v * near; n += near - 1;
      }
      const v = w * Math.pow(Math.max(0, good) / Math.max(1, n), 2) * (bad ? 0.35 : 1) * (s.type === this.lastType && s.type !== 'finish' ? 0.75 : 1); if (!best || v > best.v) best = { v, vis, s: { type: s.type, a: s.a, b: s.b, pos: s.pos, side: s.side } };
      yield;
    }
    q.shot = best.s; if (best.vis > q.t0 && best.vis < Infinity) q.t0 = Math.min(best.vis, q.key - 1200); // (차가 보이기 시작할 때부터)
    this.lastType = best.s.type;
  }
  update(ms) { // 이번 화면에 보여 줄 시각을 정함. 돌려주는 것: 흐른 경기 시간(초)
    this.lost();
    if (!this.list) { const until = performance.now() + 4; let r; do r = this.find.next(); while (!r.done && performance.now() < until); if (r.done) { this.list = r.value; this.job = 0; } return ms / 1000; }
    for (const until = performance.now() + 3; this.job < this.list.length;) { if (!this.it) this.it = this.plan(this.list[this.job]); if (this.it.next().done) { this.it = null; this.job++; } if (performance.now() >= until) break; } // (한 화면에 3ms씩)
    this.left -= ms; let rate = 1; const q = this.list[this.i];
    if (this.i >= 0) { const e = this.t - q.key; rate = e > -450 && e < (q.kind === 'finish' && q.b != null ? Math.min(1500, q.gap) + 200 : 550) ? SLOW_RATE : 1; if (this.t < q.t1) this.t = Math.min(q.t1, this.t + ms * rate); else if (this.left > 350) this.left = 350; }
    if (this.left > 0 || (this.job < Math.min(this.list.length, this.i + 2))) return this.i < 0 ? ms / 1000 : this.t < q.t1 ? ms / 1000 * rate : 0;
    if (this.i < 0 && (this.loop >= LOOPS || !this.list.length)) { this.stop = true; return 0; } // 다 되풀이했으면 이긴 차를 한 번 더 보여 주고 쉼
    this.i++; if (this.i >= this.list.length) { this.i = -1; this.loop++; }
    this.shot = null; wipe(); if (this.i < 0) { this.t = rec.end; this.left = 2600; } else { const c = this.list[this.i]; this.t = c.t0; this.left = 1e9; } return 0;
  }
  aim(cam, dt, t) {
    this.lost(); const q = this.list && this.list[this.i], first = !this.shot;
    if (first) { this.shot = q ? { ...q.shot, at: q.t0 } : { type: this.win != null ? 'orbit' : 'grid', a: this.win, b: null, side: 1, at: t }; ui.rep.textContent = q ? '다시 보기 ' + (this.i + 1) + ' / ' + this.list.length : ''; ui.last.classList.remove('on'); if (q) caption(q.title, q.kind === 'pass' || q.b == null ? q.a : q.a, q.b, q.kind === 'finish' && q.gap < 1500 ? (q.gap / 1000).toFixed(2) + '초 차' : ''); else if (this.win != null) caption('우승', this.win); }
    if (q && !first && this.shot.type !== 'chase' && !CAM[this.shot.type].ok(this.shot, t) && this.shot.type !== 'spot' && this.shot.type !== 'finish') { this.shot = { type: 'chase', a: q.a, b: q.b, at: t }; aimShot(this.shot, cam, dt, true, t); return; }
    if (q && q.kind === 'finish' && q.b != null && this.shot.a === q.a && t > q.key + 200) { this.shot.a = q.b; this.shot.b = null; } // 먼저 들어온 차가 지나가면 다음 차로
    aimShot(this.shot, cam, dt, first, t); eye = this.shot.a != null ? car(this.shot.a).p : null;
  }
}

// ========== 화면 위 글자 ==========
// --u: 글자 크기의 기준 (화면 너비의 1%. 폰은 조금 크게)
const CSS = `
#cast { --u: 1vw; position: absolute; inset: 0; overflow: hidden; display: none; background: #14151c; }
.on3d #cast { display: block; }
#game #cast { background: none; pointer-events: none; color: #fff; }
#game.watch #cast { display: block; }
#cast canvas.cast { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
#cast .cap { position: absolute; left: calc(1.2 * var(--u) + var(--sl, 0px)); top: calc(1 * var(--u) + var(--st, 0px)); display: flex; align-items: center; gap: calc(.8 * var(--u)); height: calc(3 * var(--u)); padding: 0 calc(1.2 * var(--u)) 0 0; border-radius: calc(.7 * var(--u)); overflow: hidden; background: rgba(20,22,30,.82); font-weight: 900; font-size: calc(1.5 * var(--u)); white-space: nowrap; opacity: 0; transition: opacity .2s; }
#cast .cap.on { opacity: 1; }
#cast .cap b { align-self: stretch; display: flex; align-items: center; padding: 0 calc(1 * var(--u)); background: #ff3d8b; font-style: italic; }
#cast .cap span { display: flex; align-items: center; gap: calc(.5 * var(--u)); }
#cast .cap span i { width: calc(1.1 * var(--u)); height: calc(1.1 * var(--u)); border-radius: 50%; }
#cast .cap small { font-size: calc(1.2 * var(--u)); color: #c9ccd8; font-variant-numeric: tabular-nums; min-width: calc(4.4 * var(--u)); }
#cast .cap [hidden] { display: none; }
#cast .last, #cast .rep { position: absolute; left: calc(1.2 * var(--u) + var(--sl, 0px)); top: calc(4.8 * var(--u) + var(--st, 0px)); padding: calc(.4 * var(--u)) calc(1 * var(--u)); border-radius: calc(.6 * var(--u)); font-weight: 900; font-size: calc(1.15 * var(--u)); }
#cast .last { background: #ffd23a; color: #20222b; display: none; }
#cast .last.on { display: block; }
#cast .rep { background: rgba(20,22,30,.82); color: #ffd23a; }
#cast .rep:empty, #cast .wait:empty { display: none; }
#cast .wait { position: absolute; right: calc(1.2 * var(--u) + var(--sr, 0px)); top: calc(1 * var(--u) + var(--st, 0px)); padding: calc(.55 * var(--u)) calc(1.2 * var(--u)); border-radius: 999px; background: rgba(20,22,30,.82); font-weight: 900; font-size: calc(1.4 * var(--u)); font-variant-numeric: tabular-nums; }
#cast .flash { position: absolute; left: 50%; bottom: calc(7 * var(--u)); transform: translateX(-50%); padding: calc(.5 * var(--u)) calc(2 * var(--u)); font-size: calc(3 * var(--u)); font-weight: 900; font-style: italic; white-space: nowrap; text-shadow: 0 .08em .3em rgba(0,0,0,.65), 0 0 .1em rgba(0,0,0,.8); opacity: 0; transition: opacity .25s; }
#cast .flash.on { opacity: 1; transition: none; }
#cast .wipe { position: absolute; top: -10%; bottom: -10%; left: -60%; width: 45%; transform: skewX(-14deg); background: linear-gradient(90deg, #ff3d8b, #ffd23a); display: none; }
#cast .wipe.go { display: block; animation: castWipe .5s linear forwards; }
@keyframes castWipe { to { left: 125%; } }
`;
function makeUi(el) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  if (phone) { const box = document.createElement('div'); box.id = 'cast'; el.insertBefore(box, el.querySelector('.result')); el = box; } // (폰: 주행 화면 안, 결과 상자 뒤에)
  el.innerHTML = '<div class="cap"><b></b><span class="a"><i></i><em></em></span><span class="b"><i></i><em></em></span><small></small></div><div class="last">마지막 바퀴</div><div class="rep"></div><div class="wait"></div><div class="flash"></div><div class="wipe"></div>';
  const q = (s) => el.querySelector(s); ui = { el, wait: q('.wait'), cap: q('.cap'), kind: q('.cap b'), a: q('.cap .a'), b: q('.cap .b'), gap: q('.cap small'), last: q('.last'), rep: q('.rep'), flash: q('.flash'), wipe: q('.wipe') };
  for (const e of [ui.a, ui.b]) e.lastChild.style.fontStyle = 'normal';
}
const set = (el, s) => { if (el.textContent !== s) el.textContent = s; };
function caption(kind, a, b, gap) {
  ui.cap.classList.toggle('on', !!kind); if (!kind) return; set(ui.kind, kind); const put = (el, id) => { const o = id != null && car(id); el.hidden = !o; if (o) { el.firstChild.style.background = o.color; set(el.lastChild, o.name); } };
  put(ui.a, a); put(ui.b, b); ui.gap.hidden = !gap; set(ui.gap, gap || '');
}
let flashTimer = 0;
function flash(text) { set(ui.flash, text); ui.flash.classList.add('on'); clearTimeout(flashTimer); flashTimer = setTimeout(() => ui.flash.classList.remove('on'), 1300); }
function wipe() { ui.wipe.classList.remove('go'); void ui.wipe.offsetWidth; ui.wipe.classList.add('go'); }

// ========== 매 화면 ==========
function show(v) { if (shown === v) return; shown = v; if (!phone) document.body.classList.toggle('on3d', v); if (!v && ui) { caption(null); ui.last.classList.remove('on'); ui.rep.textContent = ui.wait.textContent = ''; ui.flash.classList.remove('on'); } api.changed(); }
function loop() {
  requestAnimationFrame(loop); const t = performance.now(), ms = t - lastT; lastT = t; frame(t, ms);
}
export const ready = () => { const snap = api && api.snap(); return !!(snap && on && rec && rec.cars.size && rec.go === snap.goAt); }; // 이번 판을 적어 둔 것이 있는지
function useSight() { if (!sight || sight.key !== stage.key) { sight = new Sight(stage.key); spots.clear(); spotAt = 0; spotJob = null; goal = undefined; } return sight; }
export function frame(t, ms) { // 한 장 그리기. 보여 줄 것이 없으면 false
  const snap = api.snap(); if (!snap || !on) { show(false); return false; }
  if (!phone) {
    if (snap.phase === 'lobby' || snap.phase === 'pick') { show(false); // 대기실 · 맵 밴: 다음 코스를 조금씩 지어 둠 (맵 밴은 맵이 빠질 때마다 바뀌므로 0.7초 그대로일 때)
      rec = null; reel = null; director = null; const key = snap.next || snap.track; if (key !== prepKey) { prepKey = key; prepAt = t + 700; } else if (t > prepAt) { build(key); if (stage.ready(key, light)) { if (useSight().done) spotStep(4); else sight.step(4); } } return false; } // (시야와 길가 자리까지 여기서 끝내 두면 출발할 때 할 일이 없음)
    if (!stage.ready(snap.track, light)) { show(false); build(snap.track); prepKey = snap.track; return false; } // 아직 못 지었으면 그동안은 지도
  }
  if (!ready()) { show(false); return false; }
  const T = T_(); useSight(); if (!sight.done) sight.step(shown && !phone ? 3 : phone ? 5 : 8); else spotStep(phone ? 1 : 2);
  if (!shown) { if (!phone) stage.sync(snap); show(true); slowSec = 0; drawn = ''; }
  if (!phone && snap !== frame.snap) { frame.snap = snap; stage.sync(snap); }
  if (rec.itemsOn !== true) { rec.itemsOn = true; items = phone ? stage.itemview : stage.items(rec.item); }
  if (!phone) { const w = api.el.clientWidth, h = api.el.clientHeight; if (!w || !h) return true; stage.resize(w, h); if (ms > 0 && !window.__castForce) stage.slow(ms, t); } // (__castForce: 시험용)
  if (ms > 0 && !window.__castForce) tooSlow(ms);
  let now, dt = clamp(ms / 1000, 0, 0.1);
  if (snap.phase === 'result') {
    if (!cover || (reel && !reel.shot)) cover = clamp(api.cover(), 0, 0.6); // (장면이 바뀔 때마다)
    if (!reel) { reel = new Reel(); wipe(); ui.flash.classList.remove('on'); ui.wait.textContent = ''; }
    if (reel.stop) { if (drawn === stage.size) return true; cover = clamp(api.cover(), 0, 0.6); dt = 0; } else dt = reel.update(Math.min(ms, 100)); // (다 보여 준 뒤에는 그림을 그대로 두고 쉼. 화면 크기가 바뀌면 지워지므로 한 번 더 그림)
    now = reel.t; T.banGone.fill(rec.ban ? 0 : 1); for (const b of rec.bans) if (b[0] <= now) T.banGone[b[1]] = b[2];
    for (const h of rec.hits) if (!h.blocked && h.kind === 'rocket' && h.t <= now && h.t > now - dt * 1000 && reel.i >= 0) items.boom(h.who);
  } else { cover = 0; const s = api.now() - LAG - rec.go; if (!Number.isFinite(s)) return true; now = viewT = Math.max(viewT, s); if (!director) director = new Director(); if (phone) set(ui.wait, api.waiting()); }
  for (const [id, o] of stage.others) pose(rec.cars.get(id), now, o.p, reel ? null : dt);
  if (rec.item) items.set(itemsAt(now)); drawn = stage.size;
  stage.draw({ now: now + rec.go, go: rec.go, dt, t, eye, cut: !!reel && !reel.shot, aim(cam) { shift(cam); if (reel) reel.aim(cam, dt, now); else director.update(now, dt, cam); labels(cam); const s = (reel || director).shot; return s && s.a != null ? P(s.a) : null; } });
  return true;
}
// 결과가 오른쪽을 가리는 동안: 그림의 가운데를 왼쪽으로 옮김 (화면은 가득 채운 채로)
function shift(cam) { const V = cam.view, x = cover / 2; if (!x) { if (V && V.enabled) cam.clearViewOffset(); } else if (!V || !V.enabled || V.offsetX !== x) { const a = cam.aspect; cam.setViewOffset(1, 1, x, 0, 1, 1); cam.aspect = a; cam.updateProjectionMatrix(); } }
// 이름표: 멀리서 당겨 찍어도(좁은 화각) 글자 크기가 같게, 멀면 차 위로 더 띄움. 카메라 코앞의 차와 이긴 차 혼자 나올 때는 숨김
function labels(cam) {
  const k = Math.tan(cam.fov * Math.PI / 360), only = reel && reel.i < 0;
  for (const o of stage.others.values()) { const L = o.kart.label, d = o.kart.group.position.distanceTo(cam.position); L.visible = !only && d > 5 * Z && d < 120; const s = (phone ? 0.5 : 0.3) * k; L.scale.set(s / Z, s / 4 / Z, 1); L.position.y = 1.75 + d * s * 0.13 / Z; }
}
// 선명도를 낮춰도(stage.slow, 앞의 몇 초) 계속 느린 컴퓨터: 가벼운 그래픽으로 다시 짓고, 그래도 느리면 지도로
function tooSlow(ms) {
  if (ms > 1000) return; slowSec = ms > TOO_SLOW ? slowSec + ms / 1000 : Math.max(0, slowSec - ms / 500); if (slowSec < SLOW_FOR) return; slowSec = 0; if (phone) { if (reel) reel.stop = true; return; } // (1초 넘게 멈춘 것은 다른 창에 갔다 온 것)
  if (!light) light = true; else { lost = 'slow'; setOn(false, true); }
}
function build(track) { api.game.prepare(track, light); }

// ========== 밖에서 부르는 것 ==========
// a = { el: 그림을 넣을 칸, snap(): 서버의 마지막 상태, now(): 지금 서버 시각, changed(): 켜짐 · 꺼짐이 바뀜, cover(): 결과가 오른쪽을 가리는 비율,
//       메인 화면: game(game.js), 폰: phone: true, stage, me(), waiting(): 기다리는 동안 오른쪽 위에 쓸 글 }
export function open(a) {
  api = a; phone = !!a.phone; stage = a.stage || a.game.stage;
  document.addEventListener('visibilitychange', () => { drawn = ''; }); // (다른 앱에 갔다 오면 멈춰 둔 그림이 지워져 있을 수 있음)
  if (phone) { makeUi(a.el); return; }
  try { on = localStorage.getItem('kp_cast') !== '0'; } catch (e) { /* 저장 공간을 못 쓰는 브라우저 */ }
  makeUi(a.el); stage.open(a.el, PIXELS); lastT = performance.now(); requestAnimationFrame(loop); api.changed();
}
export function* prepare() { const s = useSight(); while (!s.done) { s.it.next(); yield; } yield* findSpots(); } // 폰: 대기실에서 코스를 다 지은 뒤 이어서 시야와 길가 카메라 자리도 조금씩 준비 (못 끝냈으면 중계를 보는 동안 마저)
export function leave() { show(false); director = null; reel = null; cover = 0; } // 폰: 주행 화면으로 돌아감
export function resize(w) { ui.el.style.setProperty('--u', Math.max(8, w * 0.0118) + 'px'); } // 폰: 게임 화면의 너비 (세로로 들어도 가로로 눕혀 그린 너비)
export function message(m) { // 서버 소식
  const snap = api.snap(); if (!snap || snap.phase !== 'race' || !(snap.goAt > 0)) return;
  if (!rec || rec.go !== snap.goAt) { rec = newRec(snap); director = null; reel = null; viewT = -Infinity; } // 새 판
  if (m.t === 'w') onWorld(m);
  else if (m.t === 'items') onItems(m.e, m.tm ? m.tm - rec.go : rec.end); else if (m.t === 'ban') rec.bans.push([rec.end, m.i, m.on ? 0 : 1]);
  else if (m.t === 'fin') rec.fin.set(m.id, { place: m.place, ms: m.ms });
  else if (m.t === 'state') for (const p of m.players) if (p.fin != null && !rec.fin.has(p.id)) rec.fin.set(p.id, { place: p.place, ms: p.fin }); // (경기 중에 새로 고침해서 놓친 것)
}
export function setOn(v, quiet) { on = !!v; if (on) lost = ''; if (!quiet) try { localStorage.setItem('kp_cast', on ? '1' : '0'); } catch (e) { /* */ } if (!on) show(false); api.changed(); }
export const state = () => ({ on, shown, lost, eye: shown && director && director.shot ? director.shot.a : null, order: shown && director ? director.order : null }); // eye: 보고 있는 차, order: 중계에서 말하는 순위
export function debug() { return { rec, director, reel, sight, stage, light, get game() { return api.game; }, spots, cover, highlights, Reel, Sight, frame, get viewT() { return viewT; } }; } // 시험용
