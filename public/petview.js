// Kart Party — 플라잉펫의 모습 (game.js가 씀. window.PetView = { shapes, place }): 차 옆에서 날다가, 견인을 받는 동안에는 차 앞으로 나가 줄로 끌어 줌
//
// 효과(견인 때 얼마나 더 빨라지는지)는 kart.js의 PETS. 여기는 겉모습만이라 바꿔도 주행은 그대로.
//  - 펫을 더 만들려면: kart.js의 PETS에 한 줄, 아래 BODY에 모양 하나, WING에 날개 색 하나를 같은 순서로
//  - 앞이 +z, 크기는 약 0.7m. 내 펫은 거의 늘 뒤에서 보이므로 뒷모습(꼬리 · 등 무늬)에 신경 쓸 것
(function () {
'use strict';
function shapes({ THREE, merge, mat4 }) {
  const S = (r) => (r < 0.1 ? new THREE.SphereGeometry(r, 6, 4) : r < 0.25 ? new THREE.SphereGeometry(r, 8, 6) : new THREE.SphereGeometry(r, 10, 7)), C = (r, h, n) => new THREE.ConeGeometry(r, h, n || 6), // (손톱만 해서 거칠게)
    B = (w, h, d) => new THREE.BoxGeometry(w, h, d), T = (r, w) => new THREE.TorusGeometry(r, w, 4, 10);
  const UP = Math.PI / 2, eyes = (x, y, z, r, white) => [-1, 1].flatMap((s) => (white ? [{ geo: S(r * 1.75), color: '#ffffff', m: mat4(s * x, y, z - r * 0.7) }] : []).concat([{ geo: S(r), color: '#1c1e26', m: mat4(s * x, y, z + (white ? r * 0.7 : 0)) }]));
  const BODY = [
    [ // 부엉이: 둥근 갈색 몸, 귀깃, 큰 눈, 빨간 목도리
      { geo: S(0.3), color: '#8a5f3c', m: mat4(0, 0, 0, 0, 1, 1.12, 1) }, { geo: S(0.24), color: '#f0dcb8', m: mat4(0, -0.05, 0.1, 0, 0.9, 1.05, 0.95) },
      { geo: S(0.26), color: '#9c6e47', m: mat4(0, 0.33, 0.03, 0, 1.08, 0.86, 0.95) },
      { geo: C(0.09, 0.2, 5), color: '#6e4a2d', m: mat4(-0.18, 0.56, 0.02) }, { geo: C(0.09, 0.2, 5), color: '#6e4a2d', m: mat4(0.18, 0.56, 0.02) },
      ...eyes(0.11, 0.36, 0.24, 0.05, true), { geo: C(0.05, 0.12, 5), color: '#ffb02e', m: mat4(0, 0.28, 0.32, 0, 1, 1, 1, UP) },
      { geo: T(0.24, 0.055), color: '#ff4d5e', m: mat4(0, 0.17, 0.02, 0, 1, 1, 1, UP) }, { geo: B(0.12, 0.28, 0.05), color: '#ff4d5e', m: mat4(0.1, 0.04, -0.27, 0, 1, 1, 1, 0.35) },
      { geo: B(0.26, 0.05, 0.3), color: '#6e4a2d', m: mat4(0, -0.2, -0.34, 0, 1, 1, 1, 0.35) },
    ],
    [ // 꿀벌: 노랑 · 까망 줄무늬, 더듬이, 침
      { geo: S(0.29), color: '#ffcf2e', m: mat4(0, 0, 0, 0, 1, 0.98, 1.25) },
      { geo: T(0.262, 0.05), color: '#2a2622', m: mat4(0, 0, -0.1) }, { geo: T(0.2, 0.05), color: '#2a2622', m: mat4(0, 0, -0.25) }, { geo: T(0.272, 0.05), color: '#2a2622', m: mat4(0, 0, 0.06) },
      { geo: S(0.23), color: '#ffe07a', m: mat4(0, 0.1, 0.34) }, ...eyes(0.1, 0.15, 0.53, 0.05),
      { geo: B(0.03, 0.22, 0.03), color: '#2a2622', m: mat4(-0.1, 0.38, 0.4, 0, 1, 1, 1, 0.3) }, { geo: B(0.03, 0.22, 0.03), color: '#2a2622', m: mat4(0.1, 0.38, 0.4, 0, 1, 1, 1, 0.3) },
      { geo: S(0.055), color: '#ff7a1a', m: mat4(-0.1, 0.49, 0.44) }, { geo: S(0.055), color: '#ff7a1a', m: mat4(0.1, 0.49, 0.44) },
      { geo: C(0.06, 0.18, 6), color: '#2a2622', m: mat4(0, 0, -0.44, 0, 1, 1, 1, -UP) },
    ],
    [ // 고래: 통통한 파란 몸, 하얀 배, 갈라진 꼬리, 물줄기
      { geo: S(0.34), color: '#3f9be8', m: mat4(0, 0, 0.05, 0, 1, 0.86, 1.25) }, { geo: S(0.3), color: '#eef7ff', m: mat4(0, -0.09, 0.12, 0, 0.98, 0.78, 1.18) },
      { geo: C(0.2, 0.5, 8), color: '#3f9be8', m: mat4(0, 0.04, -0.44, 0, 1, 1, 0.8, -UP) },
      { geo: B(0.27, 0.06, 0.18), color: '#2c7fc8', m: mat4(-0.15, 0.1, -0.68, 0.5) }, { geo: B(0.27, 0.06, 0.18), color: '#2c7fc8', m: mat4(0.15, 0.1, -0.68, -0.5) },
      ...eyes(0.24, 0.05, 0.34, 0.045), { geo: B(0.05, 0.2, 0.05), color: '#bfe6ff', m: mat4(0, 0.38, 0.06) },
      { geo: S(0.085), color: '#dff3ff', m: mat4(-0.09, 0.5, 0.06) }, { geo: S(0.085), color: '#dff3ff', m: mat4(0.09, 0.5, 0.06) }, { geo: S(0.07), color: '#ffffff', m: mat4(0, 0.56, 0.06) },
    ],
    [ // 아기 용: 초록 몸, 크림색 배, 뿔, 등지느러미, 끝이 뾰족한 꼬리
      { geo: S(0.27), color: '#4fbf6a', m: mat4(0, -0.02, -0.02, 0, 1, 1.05, 1.1) }, { geo: S(0.21), color: '#fff0b8', m: mat4(0, -0.07, 0.1, 0, 0.9, 1, 0.95) },
      { geo: S(0.23), color: '#5fd07a', m: mat4(0, 0.34, 0.16, 0, 1.05, 0.92, 1) }, { geo: S(0.14), color: '#8ce39f', m: mat4(0, 0.28, 0.36, 0, 1.15, 0.8, 0.9) },
      { geo: C(0.05, 0.2, 6), color: '#fff3d0', m: mat4(-0.12, 0.6, 0.08, 0, 1, 1, 1, -0.35) }, { geo: C(0.05, 0.2, 6), color: '#fff3d0', m: mat4(0.12, 0.6, 0.08, 0, 1, 1, 1, -0.35) },
      ...eyes(0.13, 0.42, 0.34, 0.045), ...[[0.44, -0.08, 0.1], [0.22, -0.26, 0.11], [0.02, -0.33, 0.1]].map(([y, z, r]) => ({ geo: C(r, 0.16, 4), color: '#ff9d2e', m: mat4(0, y, z, 0, 0.45, 1, 1, -0.8) })),
      { geo: C(0.13, 0.5, 7), color: '#4fbf6a', m: mat4(0, -0.12, -0.46, 0, 1, 1, 1, -UP - 0.25) }, { geo: C(0.11, 0.16, 4), color: '#ff9d2e', m: mat4(0, -0.05, -0.74, 0, 1, 1, 0.5, -UP - 0.25) },
    ],
  ];
  const w = new THREE.BufferGeometry(); // 날개 한 짝 (오른쪽 = +x, 왼쪽은 뒤집어 씀): 앞이 둥글고 뒤로 갈수록 좁아지는 판
  const P = [[0, 0, 0.12], [0.26, 0.02, 0.17], [0.5, 0, 0.04], [0.42, 0, -0.14], [0.2, 0, -0.18], [0, 0, -0.1]], v = []; for (let i = 1; i < P.length - 1; i++) v.push(...P[0], ...P[i], ...P[i + 1]);
  w.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); w.computeVertexNormals();
  const rope = B(0.045, 0.045, 1); rope.translate(0, 0, 0.5); // 끄는 줄: 길이 1m, 뒤 끝이 원점
  return { body: BODY.map((p) => merge(p)), wing: w, rope };
}
// 펫마다 날개: 색, 크기, 붙은 높이 · 앞뒤, 퍼덕이는 빠르기(1초에)와 폭
const WING = [
  { color: '#7a5232', s: 1.05, y: 0.08, z: -0.05, x: 0.24, hz: 2.6, a: 0.75 },
  { color: '#e8f6ff', s: 0.85, y: 0.22, z: 0, x: 0.1, hz: 9, a: 0.7 },
  { color: '#2c7fc8', s: 0.8, y: -0.04, z: 0.12, x: 0.28, hz: 1.4, a: 0.5 },
  { color: '#2f9c54', s: 1.15, y: 0.14, z: -0.12, x: 0.18, hz: 3.4, a: 0.8 },
];
// 펫의 자리 (차 기준, o에 담음). u: 0 = 차 옆에서 나는 중, 1 = 앞에서 끄는 중. t: 화면 시계(ms), seed: 차마다 다른 박자
const mix = (a, b, k) => a + (b - a) * k;
function place(o, id, u, t, seed) {
  const s = t / 1000 + seed, k = u * u * (3 - 2 * u), W = WING[id], arc = Math.sin(k * Math.PI);
  o.x = mix(1.3, 0.85, k) + arc * 0.5; o.y = mix(1.5, 0.98, k) + Math.sin(s * 2.4) * mix(0.09, 0.05, k); o.z = mix(-0.35, 2.75, k) + Math.sin(s * 1.7) * 0.06;
  const look = Math.max(0, Math.sin(s * 0.9) - 0.55) / 0.45; // 옆에서 날 때는 가끔 나를 돌아봄
  o.yaw = mix(-0.25 + look * -2.2, -0.16, k); o.pitch = mix(0.04, 0.3, k); o.roll = Math.sin(s * 1.3) * 0.12 * (1 - k);
  o.flap = Math.sin(s * Math.PI * 2 * W.hz * mix(1, 1.6, k)) * W.a + 0.15; o.rope = k > 0.75 ? (k - 0.75) * 4 : 0;
  return o;
}
window.PetView = { shapes, place, WING, SIZE: 0.95 };
})();
