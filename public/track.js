// Kart Party — 코스 (서버와 폰, 메인 화면이 모두 같은 파일을 씀)
//
// 코스는 '중심선'(닫힌 길) + 폭으로 정의해요. 양쪽 끝은 벽.
// 차의 위치는 (s, d)로 바꿔서 다뤄요: s = 출발선에서 중심선을 따라 온 거리, d = 중심선에서 옆으로 벗어난 거리.
// 이렇게 하면 벽 충돌, 바퀴 수, 순위, 복귀 위치를 모두 같은 계산으로 구할 수 있어요.
//
// 중심선은 직선과 원호로만 만들어요: 꼭짓점을 차례로 잇고, 꼭짓점마다 정해 준 반지름으로 둥글게 깎아요.
//  → 직각 꼭짓점 하나 = ㄱ자 코너, 직각 꼭짓점 둘을 붙이면 = U턴, 45도 둘 = 시케인
// 높이(오르막 · 내리막 · 점프대)는 s에 따라 정해요. 지름길(links)은 본 코스의 두 곳을 잇는 별도의 좁은 길이에요.
//
// 좌표: x, z가 땅, y가 높이. 방향(yaw)이 0이면 +z를 보고, 앞 방향은 (sin yaw, cos yaw).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Track = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 코스 목록.
  //  corners: [x, z, 반지름] — 순서대로 달려요. 첫 점은 출발선(직선 위의 점이라 반지름 0)
  //  hills:   [s, 높이] — 그 사이는 완만하게 이어 줌 (처음과 끝은 높이 0)
  //  jumps:   [시작 s, 끝 s, 높이] — 점프대: 끝에서 뚝 떨어져서 차가 날아감
  //  links:   지름길. pts는 본 코스 위에서 시작해 본 코스 위에서 끝나야 함 (끝은 다른 지름길 위여도 됨: 손그림 서킷의 둥근 길)
  const DEFS = {
    blue: {
      name: '블루 서킷', width: 24, laps: 3,
      corners: [
        [0, 0, 0],
        [160, 0, 18],                                             // ㄱ자
        [160, 150, 16], [128, 150, 16],                           // U턴 (언덕 위)
        [128, 44, 16], [96, 44, 16],                              // U턴
        [96, 110, 16], [56, 110, 16], [56, 150, 16], [96, 150, 16], // ㄷ자로 돌아가는 길 (지름길이 가로지름)
        [96, 220, 20],                                            // ㄱ자
        [20, 220, 30], [-20, 180, 30],                            // 시케인
        [-160, 180, 60],                                          // 크게 도는 내리막 굽이
        [-160, 72, 16],                                           // ㄱ자
        [-40, 72, 16], [-40, 40, 16],                             // U턴
        [-160, 40, 16],                                           // ㄱ자
        [-160, 0, 18],                                            // ㄱ자 → 출발 직선
      ],
      hills: [[176, 0], [262, 8], [356, 8], [420, 0], [760, 0], [850, 6], [930, 6], [1040, 0]],
      jumps: [[34, 50, 2.8]],
      pads: [[700, 5], [1060, -5]],
      links: [{ pts: [[102, 64, 0], [102, 190, 0]], width: 7.5, jumps: [[55, 65, 2.0]] }], // 좁고(7.5m) 길 바깥쪽에 붙어 있어서 미리 줄을 맞춰야 함
    },
    // 선셋 캐니언: 짧고 빠른 코스. 346m 직선에 점프대 2개 + 부스터 발판, 도로를 뛰어넘는 지름길
    canyon: {
      name: '선셋 캐니언', width: 24, laps: 4, sectors: 5,
      theme: { sky: '#ffc891', ground: ['#e0aa62', '#d79f57'], road: ['#5b5560', '#655e69'], kerb: ['#ff8a2a', '#fff1d6'], wall: ['#d9532b', '#fff1d6'], wallTop: ['#b23f1e', '#e6d6b8'], bank: ['#b98a55', '#c79862'], dirt: ['#8f6a45', '#9b7550'],
        tree: { leaf: '#c46a34', trunk: null, r: 2.8, h: 4.2, seg: 5 } },
      corners: [
        [0, 0, 0],
        [220, 0, 50],                       // 크게 도는 굽이
        [220, 120, 40],
        [100, 120, 30], [40, 180, 30],      // 시케인 (오르막)
        [-120, 180, 45],                    // 내리막 굽이
        [-120, 60, 20], [-200, 60, 20],     // ㄱ자 둘 (지름길이 대각선으로 가로지름)
        [-200, 0, 24],
      ],
      hills: [[330, 0], [440, 7], [545, 7], [650, 0]],
      jumps: [[40, 56, 2.8], [100, 116, 2.8], [524, 540, 2.6]], // 세 번째는 언덕 끝에서 뛰는 절벽 점프
      pads: [[14, -5], [90, 0], [262, 0], [915, 0]],
      links: [{ pts: [[-120, 125, 0], [-120, 100, 30], [-200, 20, 30], [-200, 4, 0]], width: 7.5, jumps: [[47, 60, 2.2]] }], // 점프해서 본 코스(가로지르는 길)를 뛰어넘음
    },
    // 눈꽃 고개: 미끄러운 눈길. 지그재그로 산을 올라갔다가 긴 내리막으로 내려옴. 급경사 지름길
    snow: {
      name: '눈꽃 고개', width: 24, laps: 3, sectors: 4, grip: 0.6,
      theme: { sky: '#cfe3f7', ground: ['#f2f6fb', '#e6edf6'], road: ['#8fa3b8', '#9aadc1'], kerb: ['#3aa0e8', '#ffffff'], wall: ['#2d7fd6', '#ffffff'], wallTop: ['#2565ad', '#dfe7f1'], bank: ['#b9c6d6', '#c6d2e0'], dirt: ['#b89a6a', '#c4a676'],
        tree: { leaf: '#5f9d8c', trunk: '#6b513c', r: 2.2, h: 5.5, seg: 6 } },
      corners: [
        [0, 0, 0],
        [140, 0, 20], [140, 40, 20],        // U턴
        [-80, 40, 20], [-80, 80, 20],       // U턴
        [100, 80, 20], [100, 120, 20],      // U턴 → 산꼭대기 직선
        [-190, 120, 60],                    // 긴 내리막 굽이
        [-190, 0, 50],
      ],
      hills: [[190, 0], [355, 4.5], [430, 4.5], [560, 9], [632, 9], [700, 13], [852, 13], [985, 0]],
      jumps: [[30, 46, 2.6], [740, 756, 2.6]],
      pads: [[250, 0], [470, 0], [716, 0], [875, 0], [955, 0]], // 716은 산꼭대기 점프대 바로 앞, 뒤의 둘은 긴 내리막 (지름길로 안 가는 쪽의 보상)
      // 지름길: 꼭대기 직선 끝에서 오른쪽으로 ㄱ자로 꺾어 들어가, 잠깐 평평하다가 급경사로 곧장 내려감
      links: [{ pts: [[-85, 120, 0], [-125, 120, 18], [-125, 0, 18], [-95, 0, 0]], width: 8, hills: [[0, 13], [60, 13], [131, 0], [200, 0]], smooth: 4 }],
    },
    // 숲속 꼬불길: 좌우로 다섯 번 연달아 꺾이는 S자 구간(드리프트를 이어 가는 곳) + U턴 두 번
    forest: {
      name: '숲속 꼬불길', width: 24, laps: 3,
      theme: { sky: '#a9dcf2', ground: ['#3f8f4a', '#398543'], road: ['#6b6259', '#746a60'], kerb: ['#f2e6c9', '#8a5a33'], wall: ['#8a5a33', '#e8d8b0'], wallTop: ['#6e4525', '#cdbb92'], bank: ['#7c6a52', '#8a775d'], dirt: ['#a98557', '#b59162'],
        tree: { leaf: '#2b7a3a', trunk: '#6b4a2f', r: 2.9, h: 7.5, seg: 6 } },
      corners: [
        [95, 0, 0],
        [150, 0, 22],
        [150, 40, 25], [110, 80, 25], [150, 120, 25], [110, 160, 25], [150, 200, 25], [110, 240, 30], // 꼬불꼬불 S자
        [-60, 240, 40],
        [-60, 60, 20], [-20, 60, 20],     // U턴
        [-20, 180, 20], [20, 180, 20],    // U턴
        [20, 0, 20],
      ],
      hills: [[80, 0], [330, 8], [460, 8], [600, 0]],  // S자 구간이 오르막, 그 뒤 긴 내리막
      jumps: [[352, 368, 2.6], [880, 896, 2.6]],
      pads: [[343, 0], [560, 0], [740, 0], [860, 0], [1030, -4]],
    },
    // 도심 질주: 고가도로를 크게 돌고, 시내 블록의 ㄱ자 네 번(또는 블록을 가로지르는 골목 지름길), 다리 점프
    city: {
      name: '도심 질주', width: 24, laps: 3, sectors: 4,
      theme: { sky: '#a6c8ea', ground: ['#8d96a2', '#959eaa'], road: ['#3b3f4a', '#444855'], kerb: ['#ffd23a', '#22242c'], wall: ['#e3e6ec', '#ff5a3c'], wallTop: ['#c3c8d2', '#d0452b'], bank: ['#6f7682', '#7a818d'], dirt: ['#5a6070', '#646b7c'],
        tree: { shape: 'box', leaf: '#6a7b93', trunk: null, r: 2.6, h: 15, seg: 4 } },
      corners: [
        [0, 0, 0],
        [260, 0, 70], [260, 160, 70],                               // 고가도로 큰 굽이
        [60, 160, 18], [60, 100, 18], [-40, 100, 18], [-40, 200, 18], // 시내 블록 (ㄱ자 넷)
        [-200, 200, 60], [-200, 0, 50],
      ],
      hills: [[150, 0], [300, 10], [430, 10], [510, 0], [800, 0], [836, 4], [850, 4], [890, 0]], // 고가도로(10m)와 다리
      jumps: [[40, 56, 2.8], [836, 850, 2.2]],
      pads: [[14, 0], [130, 5], [160, -5], [650, 0], [745, 0], [1010, 0], [1040, 0], [1200, -5]],
      links: [{ pts: [[104, 160, 0], [-40, 160, 16], [-40, 190, 0]], width: 7.5, jumps: [[70, 82, 2.2]] }], // 블록을 곧장 가로지르는 골목
    },
    // 네온 시티: 길고 복잡한 밤 코스. 계단처럼 꺾이는 ㄱ자 5연속, 시케인 2개, U턴 2개, 점프대 4개, 지름길 2개
    neon: {
      name: '네온 시티', width: 24, laps: 2, sectors: 6,
      theme: { sky: '#151b3f', ground: ['#1f2749', '#242d55'], road: ['#2e3243', '#363b4e'], kerb: ['#ff3df2', '#35f0ff'], wall: ['#7a3cff', '#18e0ff'], wallTop: ['#5a2bd0', '#10b0d0'], bank: ['#2c3466', '#343d76'], dirt: ['#3f4f86', '#4a5b96'],
        tree: { leaf: '#8a5cff', trunk: null, r: 1.9, h: 9, seg: 4 } },
      corners: [
        [0, 0, 0],
        [200, 0, 20],
        [200, 60, 18], [140, 60, 18], [140, 140, 18], [200, 140, 18], // ㄷ자로 꺾이는 계단 (지름길 1이 곧장 가로지름)
        [200, 240, 24],
        [120, 240, 30], [80, 200, 30],                                // 시케인
        [-80, 200, 20],
        [-80, 50, 20], [-120, 50, 20],                                // U턴
        [-120, 240, 20], [-160, 240, 20],                             // U턴
        [-160, 90, 20], [-240, 90, 20],                               // ㄱ자 둘 (지름길 2가 대각선으로 뛰어넘음)
        [-240, -40, 24],
        [-150, -40, 30], [-110, 0, 30],                               // 시케인 → 출발 직선
      ],
      hills: [[262, 0], [410, 6], [500, 6], [540, 9], [660, 9], [790, 4], [915, 0], [990, 0], [1038, 4], [1056, 4], [1105, 0]],
      jumps: [[30, 46, 2.8], [690, 706, 2.6], [1040, 1054, 2.2]], // 출발 직선 · 내리막 · 언덕 꼭대기
      pads: [[110, 5], [470, 0], [830, 0], [1225, 0], [1560, 0], [1705, -5]],
      links: [
        { pts: [[205, 30, 0], [205, 170, 0]], width: 7.5, hills: [[0, 0], [42, 0], [102, 6], [140, 6]], smooth: 3, jumps: [[44, 56, 2.2]] }, // 계단을 곧장 가로지르는 오르막 골목 + 점프
        { pts: [[-160, 150, 0], [-160, 125, 20], [-240, 45, 20], [-240, 25, 0]], width: 8, jumps: [[45.5, 54, 1.8]] },                       // 본 코스를 뛰어넘는 대각선
      ],
    },
    // 바나나 정글: 길 곳곳에 바나나 껍질. 밟으면 뱅글 돌면서 느려짐 (밟힌 바나나는 잠깐 사라졌다가 다시 생김)
    banana: {
      name: '바나나 정글', width: 24, laps: 3, sectors: 4,
      theme: { sky: '#9fe3ff', ground: ['#58b24a', '#4fa843'], road: ['#7b6c58', '#857560'], kerb: ['#ffd23a', '#2f8a3a'], wall: ['#3f9a3a', '#ffe27a'], wallTop: ['#2f7a2c', '#e0c45a'], bank: ['#6f8a4c', '#7b9656'], dirt: ['#a98557', '#b59162'],
        tree: { leaf: '#2f9a4a', trunk: '#8a6a3c', r: 3.2, h: 5, seg: 7 } },
      corners: [
        [0, 0, 0],
        [180, 0, 45],
        [180, 130, 35],
        [70, 130, 25], [70, 70, 25], [-30, 70, 25], [-30, 190, 25], // 계단처럼 꺾이는 ㄱ자 넷
        [-180, 190, 50],
        [-180, 0, 45],
      ],
      hills: [[640, 0], [720, 5], [800, 5], [890, 0]],
      jumps: [[560, 574, 2.4]],                       // 점프대 바로 뒤의 바나나는 뛰어서 넘음
      pads: [[225, 4], [670, -5], [990, 0]],
      bananas: [
        [70, -5], [70, 5], [100, 0],                  // 출발 직선: 좌우 · 가운데
        [170, -6], [190, 5],                          // 큰 굽이 안쪽 · 바깥쪽
        [250, 4],                                     // 부스터 발판 바로 뒤
        [335, -7], [335, -1], [335, 5],               // 한 줄로 셋 (사이로 빠져나감)
        [380, -5], [430, 5], [475, 0], [520, 6],      // 꼬불꼬불한 곳의 안쪽 줄
        [580, -4], [582, 0], [580, 4],                // 점프대 착지 전 (뛰면 넘어감)
        [630, -5], [695, -5], [705, 3],
        [750, -7], [775, 0],
        [820, -4], [838, 4], [856, -4], [874, 4],     // 지그재그
        [930, -6], [1040, -6], [1040, 6],
      ],
    },
    // 두 갈래 해변: 길이 둘로 갈라졌다가 다시 만나는 곳이 두 군데. 두 길의 길이는 같고 성격이 다름
    fork: {
      name: '두 갈래 해변', width: 24, laps: 3, sectors: 4,
      theme: { sky: '#8fd6ff', ground: ['#f0dca0', '#e8d294'], road: ['#5a6170', '#646b7a'], kerb: ['#ff6f61', '#ffffff'], wall: ['#19b5c9', '#ffffff'], wallTop: ['#1493a4', '#dfeef0'], bank: ['#cdb980', '#d8c48b'], dirt: ['#b89a6a', '#c4a676'],
        tree: { leaf: '#3fae5a', trunk: '#9a7a4c', r: 2.8, h: 3.6, seg: 6 } },
      corners: [
        [0, 0, 0],
        [60, 0, 40], [95, 35, 40], [195, 35, 40], [230, 0, 40],       // 첫 갈림길의 왼쪽 길
        [300, 0, 40], [300, 170, 40],
        [230, 170, 40], [195, 205, 40], [95, 205, 40], [60, 170, 40], // 둘째 갈림길의 바깥 길
        [-100, 170, 25],
        [-100, 90, 20], [-40, 90, 20], [-40, 50, 20], [-100, 50, 20], // ㄷ자 (U턴)
        [-100, 0, 25],
      ],
      hills: [[556, 0], [596, 6], [650, 6], [692, 0]],   // 둘째 갈림길의 바깥 길은 언덕
      jumps: [[640, 654, 2.2], [770, 784, 2.6]],         // 언덕 끝 절벽 점프 · 뒤쪽 직선
      pads: [[128, 0], [172, 0], [390, 0]],                // 첫 갈림길 왼쪽 길에 발판 둘
      bananas: [[146, -2.2], [158, 2.4], [900, 0], [1028, -5]],
      links: [
        // 첫 갈림길 오른쪽: 발판을 밟고 크게 점프 (좁음)
        { pts: [[40, 0, 0], [60, 0, 40], [95, -35, 40], [195, -35, 40], [230, 0, 40], [250, 0, 0]], width: 14, road: true, split: true, label: '점프 길', mainLabel: '부스터 길', pads: [[88, 0]], jumps: [[94, 104, 1.4]] },
        // 둘째 갈림길 안쪽: 평평하지만 바나나가 엇갈려 놓임
        { pts: [[250, 170, 0], [230, 170, 40], [195, 135, 40], [95, 135, 40], [60, 170, 40], [40, 170, 0]], width: 14, road: true, split: true, label: '바나나 길', mainLabel: '언덕 길', bananas: [[92, -2.5], [112, 2.5], [132, -2.5]] },
      ],
    },
    // 화산 갈림길: 넓고 편하지만 멀리 돌아가는 길과, 짧지만 좁고 꼬불꼬불하고 바나나가 깔린 길 중에 골라 달림
    volcano: {
      name: '화산 갈림길', width: 24, laps: 3, sectors: 3,
      theme: { sky: '#5b2b2a', ground: ['#3b3036', '#43363c'], road: ['#2b2b31', '#34343b'], kerb: ['#ff6a1a', '#ffd23a'], wall: ['#ff4a1a', '#2a2024'], wallTop: ['#c8380f', '#1d1719'], bank: ['#4a3a3e', '#55444a'], dirt: ['#5a2f22', '#663626'],
        tree: { leaf: '#6a4a44', trunk: null, r: 2.4, h: 4.5, seg: 5 } },
      corners: [
        [0, 0, 0],
        [200, 0, 30],
        [200, 200, 35], [40, 200, 35],   // 멀리 돌아가는 쉬운 길
        [40, 60, 20], [-60, 60, 20],
        [-60, 170, 30], [-180, 170, 40], [-180, 0, 40],
      ],
      hills: [[296, 0], [360, 7], [510, 7], [573, 0], [880, 0], [940, 5], [1010, 5], [1080, 0]],
      jumps: [[40, 56, 2.8], [1030, 1044, 2.4]],
      pads: [[110, 0], [300, 0], [450, 0], [570, 0], [790, 0]], // 쉬운 길에는 발판이 셋
      links: [
        // 어려운 지름길: 직각으로 꺾어 들어가서(입구 9m) 꼬불꼬불한 길을 지나, 바나나가 엇갈려 놓인 좁은 직선
        { pts: [[200, 45, 0], [200, 80, 14], [165, 80, 12], [140, 120, 12], [40, 120, 14], [40, 92, 0]], width: 8.5, road: true, label: '어려운 지름길', mainLabel: '쉬운 길',
          bananas: [[86, 1.5], [135, -1.5], [155, 1.5], [175, -1.5], [192, 1.5]] },
      ],
    },
    // 대륙 횡단 랠리: 출발점과 도착점이 다른 편도 코스 (약 2분). 들판 → 산길 굽이굽이 → 꼭대기 절벽 점프 → 긴 내리막 → 갈림길 둘 → 결승 직선
    // (코스 정의는 닫힌 길이라서, 도착점에서 출발점으로 돌아오는 길이 있지만 그리지 않고 경기에도 안 씀)
    rally: {
      name: '대륙 횡단 랠리', width: 24, laps: 1, sectors: 6, finishAt: [960, 20],
      theme: { sky: '#bfe3ff', ground: ['#86c25e', '#7cb856'], road: ['#5c5f6b', '#666975'], kerb: ['#ff9d2e', '#ffffff'], wall: ['#ffb02e', '#ffffff'], wallTop: ['#d98e1c', '#dcdfe6'], bank: ['#8f9a7a', '#9aa585'], dirt: ['#a98557', '#b59162'],
        tree: { leaf: '#3f9b4b', trunk: '#7a5a3c', r: 2.4, h: 6, seg: 6 } },
      corners: [
        [0, 0, 0],
        [260, 0, 60], [260, 200, 40], [60, 200, 40],                    // 들판: 큰 굽이 셋
        [60, 420, 35],
        [300, 420, 25], [300, 470, 25], [140, 470, 25], [140, 520, 25], // 산길: U턴 넷
        [300, 520, 25], [300, 570, 25], [140, 570, 25], [140, 620, 25],
        [420, 620, 50], [560, 480, 50],                                 // 꼭대기 → 내리막
        [560, 120, 40], [760, 120, 40],
        [760, 250, 40], [795, 285, 40], [795, 385, 40], [760, 420, 40], // 갈림길 1 (길이가 같은 두 길)
        [760, 560, 40], [960, 560, 40],
        [960, 400, 30], [1080, 400, 35], [1080, 220, 35], [960, 220, 30], // 갈림길 2: 멀리 돌아가는 쉬운 길
        [960, -110, 40], [-120, -110, 40], [-120, 0, 40],               // 결승선을 지나 출발점으로 돌아오는 길 (안 보임)
      ],
      hills: [[650, 0], [1000, 7], [1250, 12], [1500, 17], [1650, 20], [1812, 20], [2100, 10], [2420, 0]], // 산꼭대기 20m
      jumps: [[110, 126, 2.8], [1798, 1812, 2.4], [2540, 2554, 2.4]],   // 둘째가 꼭대기 끝의 절벽 점프
      pads: [[60, 0], [500, 0], [900, 0], [1330, 0], [1720, 0], [1990, 0], [2180, 0], [2836, 0], [2880, 0], [3470, 0], [3600, 0], [3745, 0], [3860, 0]],
      bananas: [
        [330, -4], [350, 4], [980, -3], [1150, 3], [1530, 0],
        [2260, -4], [2285, 4], [2310, -4], [2335, 4],                   // 긴 내리막의 지그재그
        [2855, -2.2], [2867, 2.4],                                      // 갈림길 1 부스터 길
        [3180, -6], [3180, 0], [3180, 6],
        [3940, 0],                                                      // 결승선 바로 앞
      ],
      links: [
        { pts: [[760, 230, 0], [760, 250, 40], [725, 285, 40], [725, 385, 40], [760, 420, 40], [760, 440, 0]], width: 14, road: true, split: true, label: '점프 길', mainLabel: '부스터 길', pads: [[88, 0]], jumps: [[94, 104, 1.4]] },
        { pts: [[960, 440, 0], [960, 380, 12], [940, 360, 12], [940, 310, 12], [975, 275, 12], [975, 245, 12], [960, 230, 12], [960, 180, 0]], width: 8.5, road: true, label: '어려운 지름길', mainLabel: '쉬운 길',
          bananas: [[108, 1.5], [155, -1.2], [240, -1.5], [258, 1.5]] },
      ],
    },
    // 손그림 서킷: 직접 그린 그림대로 만든 코스. 길이 위아래로 겹치는 곳(고가도로)이 둘 있음.
    //  출발 → 큰 C자 굽이 → 다리(아래로 '돌아가는 길'이 지나감) → 갈림길
    //   ├ 본 코스 = 바나나 지름길: 아래로 꺾어 좁고 꼬불꼬불한 오르막 → 다리(아래로 '돌아가는 길') → 맨 아래 U턴
    //   └ 돌아가는 길(links[0]): 섬을 한 바퀴 돌아 첫 다리 밑 → 왼쪽 아래 U턴 → 둘째 다리 밑 → 다시 만남
    //  → 불룩한 오른쪽 길 → 위쪽 지그재그 → 출발선
    sketch: {
      name: '손그림 서킷', width: 16, laps: 3, sectors: 3,
      theme: { sky: '#101418', ground: ['#1c2422', '#202927'], road: ['#30333b', '#373a43'], kerb: ['#f4f4f4', '#ffd23a'], wall: ['#f4f4f4', '#3a3f4c'], wallTop: ['#cfd3da', '#2b2e38'], bank: ['#5b6472', '#68717f'], dirt: ['#4a4438', '#544d40'],
        tree: { leaf: '#3f6f5a', trunk: '#5a4a3c', r: 2.4, h: 5, seg: 6 } },
      corners: [
        [0, 0, 0],
        [128, 0, 70], [128, -166, 60],                     // 큰 C자 굽이 (끝에서 첫 다리로 올라감)
        [-31, -166, 14],                                   // 갈림길: 본 코스는 아래로 꺾음 (바나나 길)
        [-31, -215, 14], [8, -231, 13], [8, -257, 13], [-58, -257, 13], [-58, -283, 13], [-31, -283, 13], // 꼬불꼬불: U턴 둘 (둘째 다리로 올라감)
        [-31, -395, 30], [-99, -395, 30],                  // 맨 아래 U턴
        [-99, -237, 22], [-143, -178, 22], [-105, -124, 18], [-105, -81, 20], // 오른쪽 길 (바깥으로 불룩)
        [-5, -81, 18.5], [-5, -43, 18.5],                  // 위쪽 지그재그
        [-137, -43, 21], [-137, 0, 21],
      ],
      hills: [[212, 0], [282, 6], [336, 6], [386, 0], [428, 0], [616, 6], [668, 6], [748, 0]], // 다리 둘 (높이 6m)
      jumps: [],
      pads: [[840, 0], [1265, 0]],
      bananas: [[418, -1], [459, 1.5], [641, 0.5]],          // 그림에 그려진 자리: 바나나 길 · 꼬불꼬불 · 둘째 다리 위
      links: [
        // 돌아가는 길: 넓고 쉽지만 멂. 본 코스의 다리 밑을 두 번 지남
        { pts: [[-17, -166, 0], [-62, -166, 22], [-62, -110, 20], [58, -110, 20], [58, -285, 29], [125, -318, 15], [122, -350, 15], [22, -325, 32], [-99, -325, 20], [-99, -275, 0]],
          width: 22, road: true, long: true, label: '돌아가는 길', mainLabel: '바나나 지름길', pads: [[115, 0], [160, 0], [225, 0], [290, 0], [340, 0], [395, 0], [470, 0], [515, 0], [585, 0], [655, 0]] }, // 멀지만 발판이 줄지어 있는 '부스터 길' (그림에는 없던 것: 두 길의 시간을 맞추려고 넣음)
      ],
    },
  };

  const STEP = 1;     // 중심선을 이 간격(m)의 점들로 바꿔서 씀
  const SECTORS = 8;  // 한 바퀴를 이만큼의 구간으로 나눔 — 구간을 순서대로 지나야 한 바퀴로 인정 (코스마다 sectors로 바꿀 수 있음)

  // 꼭짓점 목록 → 같은 간격의 점들. closed면 닫힌 길(본 코스), 아니면 열린 길(지름길)
  function path(V, closed) {
    const n = V.length, fil = [], pieces = [], corners = [];
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) { fil.push({ t: 0, th: 0, r: 0 }); continue; }
      const P = V[i], A = V[(i - 1 + n) % n], B = V[(i + 1) % n];
      let ix = P[0] - A[0], iz = P[1] - A[1], ox = B[0] - P[0], oz = B[1] - P[1];
      const il = Math.hypot(ix, iz), ol = Math.hypot(ox, oz); ix /= il; iz /= il; ox /= ol; oz /= ol;
      const th = Math.atan2(ix * oz - iz * ox, ix * ox + iz * oz), r = P[2] || 0;
      const t = Math.abs(th) < 1e-6 || !r ? 0 : r * Math.tan(Math.abs(th) / 2);
      fil.push({ t, th: t ? th : 0, r });
    }
    let s = 0;
    for (let e = 0; e < (closed ? n : n - 1); e++) {
      const j = (e + 1) % n, P = V[e], Q = V[j];
      let dx = Q[0] - P[0], dz = Q[1] - P[1]; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
      const l = L - fil[e].t - fil[j].t;
      if (l < -1e-6) throw new Error('코스 꼭짓점 ' + e + '-' + j + ' 사이가 너무 짧아요');
      if (l > 1e-9) { pieces.push({ arc: false, x: P[0] + dx * fil[e].t, z: P[1] + dz * fil[e].t, dx, dz, len: l, s0: s }); s += l; }
      const f = fil[j];
      if (f.t) { // 원호: 진행 방향의 옆(sg 쪽)에 중심
        const sg = f.th > 0 ? 1 : -1, ax = Q[0] - dx * f.t, az = Q[1] - dz * f.t;
        const cx = ax - dz * sg * f.r, cz = az + dx * sg * f.r, len = f.r * Math.abs(f.th);
        pieces.push({ arc: true, cx, cz, r: f.r, a0: Math.atan2(az - cz, ax - cx), sg, len, s0: s });
        corners.push({ s0: s, s1: s + len, turn: f.th, r: f.r }); // turn > 0 이면 화면에서 오른쪽으로 도는 굽이
        s += len;
      }
    }
    const len = s, N = closed ? Math.round(len / STEP) : Math.round(len / STEP) + 1, ds = closed ? len / N : len / (N - 1);
    const xs = new Float64Array(N), zs = new Float64Array(N), tx = new Float64Array(N), tz = new Float64Array(N), nx = new Float64Array(N), nz = new Float64Array(N);
    for (let i = 0, p = 0; i < N; i++) {
      const u = Math.min(i * ds, len - 1e-9);
      while (p < pieces.length - 1 && u >= pieces[p].s0 + pieces[p].len) p++;
      const q = pieces[p], w = u - q.s0;
      if (!q.arc) { xs[i] = q.x + q.dx * w; zs[i] = q.z + q.dz * w; tx[i] = q.dx; tz[i] = q.dz; }
      else { const a = q.a0 + q.sg * w / q.r; xs[i] = q.cx + q.r * Math.cos(a); zs[i] = q.cz + q.r * Math.sin(a); tx[i] = -q.sg * Math.sin(a); tz[i] = q.sg * Math.cos(a); }
      nx[i] = tz[i]; nz[i] = -tx[i]; // 옆 방향: 화면에서 왼쪽이 +
    }
    return { open: !closed, len, N, ds, xs, zs, tx, tz, nx, nz, corners };
  }

  // 높이: 언덕(완만) + 점프대(끝이 뚝 끊김)
  function heights(C, def) {
    const N = C.N, ys = new Float32Array(N), cp = def.hills || [];
    if (cp.length > 1) {
      for (let i = 0; i < N; i++) {
        const s = i * C.ds;
        if (s <= cp[0][0]) ys[i] = cp[0][1]; else if (s >= cp[cp.length - 1][0]) ys[i] = cp[cp.length - 1][1];
        else for (let k = 0; k < cp.length - 1; k++) if (s >= cp[k][0] && s <= cp[k + 1][0]) { ys[i] = cp[k][1] + (cp[k + 1][1] - cp[k][1]) * (s - cp[k][0]) / (cp[k + 1][0] - cp[k][0]); break; }
      }
      const R = def.smooth || 9, tmp = new Float32Array(N);
      for (let pass = 0; pass < 2; pass++) { // 꺾이는 곳을 둥글게
        for (let i = 0; i < N; i++) { let a = 0; for (let k = -R; k <= R; k++) { const j = C.open ? Math.max(0, Math.min(N - 1, i + k)) : ((i + k) % N + N) % N; a += ys[j]; } tmp[i] = a / (2 * R + 1); }
        ys.set(tmp);
      }
    }
    for (const [s0, s1, h] of def.jumps || []) {
      for (let i = 0; i < N; i++) {
        const s = i * C.ds;
        if (s >= s0 && s <= s1) { const t = (s - s0) / (s1 - s0); ys[i] += h * t * (0.4 + 0.6 * t); } // 갈수록 가팔라지는 발판
        else if (s > s1 && s < s1 + 2.5) ys[i] += h * (1 - (s - s1) / 2.5);
      }
    }
    return ys;
  }

  const cache = {};
  function build(id) {
    if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(DEFS, id)) return null; // '__proto__' 같은 이름 거절
    if (Object.prototype.hasOwnProperty.call(cache, id)) return cache[id];
    const def = DEFS[id], T = path(def.corners, true);
    T.id = id; T.name = def.name; T.laps = def.laps; T.width = def.width; T.half = def.width / 2; T.sectors = def.sectors || SECTORS;
    T.grip = def.grip || 1; // 1보다 작으면 미끄러운 길
    // 편도 코스: 결승선이 출발선과 다른 곳(s = T.fin)에 있음. 구간은 출발선~결승선을 sectors개로 나누고, 결승선 뒤가 마지막 구간 하나
    T.p2p = !!def.finishAt; T.fin = 0; T.hide = null;
    if (T.p2p) {
      const o = {}; locate(T, def.finishAt[0], def.finishAt[1], null, 0, o);
      T.fin = Math.round(o.s); T.sectors = (def.sectors || SECTORS) + 1;
      T.hide = [T.fin + 130, T.len - 130]; // 이 사이(돌아오는 길)는 그리지 않음
    }
    T.theme = def.theme || {};
    T.pads = (def.pads || []).map((q) => ({ s: q[0], d: q[1], len: 9, w: 7 })); // 부스터 발판: 밟으면 잠깐 부스터 (갈림길 위의 발판은 아래에서 덧붙임)
    T.ys = heights(T, def);
    T.jumps = (def.jumps || []).map((j) => j.slice());
    T.links = (def.links || []).map((ld) => {
      const L = path(ld.pts, false);
      L.width = ld.width; L.half = ld.width / 2; L.ys = heights(L, ld); L.jumps = (ld.jumps || []).map((j) => j.slice());
      for (const q of ld.pads || []) { // 갈림길 위의 발판: 위치 · 방향으로 기억 (link가 있으면 본 코스의 s, d 대신 이걸로 밟았는지 봄)
        const k = Math.max(0, Math.min(L.N - 1, Math.round(q[0] / L.ds)));
        T.pads.push({ link: L, s: q[0], d: q[1], len: 9, w: 7, x: L.xs[k] + L.nx[k] * q[1], z: L.zs[k] + L.nz[k] * q[1], tx: L.tx[k], tz: L.tz[k] });
      }
      L.long = !!ld.long; // long: 지름길이 아니라 멀리 돌아가는 쉬운 길 (잘하는 봇은 안 감)
      L.road = !!ld.road; L.split = !!ld.split; L.label = ld.label || '지름길'; L.mainLabel = ld.mainLabel || ''; // road: 흙길이 아니라 본 코스와 같은 포장길(갈림길). split: 두 길이 비슷해서 봇이 반씩 나뉘어 감
      return L;
    });
    // 바나나 껍질: 본 코스는 [s, d], 갈림길 · 지름길은 그 길 기준 [s, d]. 밟히면 banGone[i]가 1이 됐다가 잠시 뒤 0으로 돌아옴 (서버가 알려 줌)
    T.bananas = [];
    const putBan = (C, q) => {
      const k = Math.max(0, Math.min(C.N - 1, Math.round(q[0] / C.ds))) % C.N, x = C.xs[k] + C.nx[k] * q[1], z = C.zs[k] + C.nz[k] * q[1];
      // fly: 점프대 바로 뒤라서 제 속도로 달리면 뛰어서 넘어가는 바나나 (자동 운전은 이걸 피하려고 꺾지 않음)
      T.bananas.push({ x, z, y: groundAt(T, x, z, null, {}), fly: C.jumps.some((j) => q[0] > j[1] && q[0] < j[1] + 26) });
    };
    for (const q of def.bananas || []) putBan(T, q);
    (def.links || []).forEach((ld, k) => { for (const q of ld.bananas || []) putBan(T.links[k], q); });
    T.banGone = new Uint8Array(T.bananas.length);
    // 위아래로 겹친 곳(고가도로): 본 코스와 지름길이 같은 자리에서 높이가 LAYER보다 많이 다르면, 둘은 만나는 게 아니라 위아래로 지나감.
    // T.layered: 그런 곳이 있는 코스. T.bridges: 본 코스에서 그런 구간 [시작 번호, 끝 번호, 본 코스가 위면 1 아래면 -1]
    T.bridges = [];
    { const o = {}; let run = null;
      for (let i = 0; i <= T.N; i++) {
        let side = 0;
        if (i < T.N) for (const d of [0, T.half, -T.half]) {
          const x = T.xs[i] + T.nx[i] * d, z = T.zs[i] + T.nz[i] * d, k = linkAt(T, x, z, o);
          if (k >= 0 && Math.abs(yAt(T.links[k], o.s) - T.ys[i]) > LAYER) { side = T.ys[i] > yAt(T.links[k], o.s) ? 1 : -1; break; }
        }
        if (side && !run) run = [i, i, side]; else if (side) run[1] = i; else if (run) { T.bridges.push(run); run = null; }
      }
    }
    T.layered = T.bridges.length > 0;
    { const o = {}; for (const L of T.links) { locate(T, L.xs[0], L.zs[0], null, 0, o); L.sA = o.s; locate(T, L.xs[L.N - 1], L.zs[L.N - 1], null, 0, o); L.sB = o.s; } } // 갈림길이 본 코스를 떠나는 곳 · 다시 만나는 곳
    cache[id] = T;
    return T;
  }

  // (x, z)에서 가장 가까운 중심선 위치. hint(이전에 찾은 점 번호) 근처만 찾아서 빠름. hint가 없으면 전체를 찾음.
  // out: { i, s, d, nx, nz, end } — nx,nz는 그 자리의 옆 방향(d가 커지는 쪽). end는 열린 길의 양 끝을 벗어났다는 뜻
  function locate(T, x, z, hint, win, out) {
    const N = T.N, xs = T.xs, zs = T.zs, open = !!T.open, M = open ? N - 1 : N;
    let from = 0, count = M;
    if (!open && hint != null && hint >= 0) { const w = win || 10; from = hint - w; count = 2 * w + 1; }
    let best = Infinity, bi = 0, bt = 0, braw = 0;
    for (let k = 0; k < count; k++) {
      const i = open ? k : ((from + k) % N + N) % N, j = i + 1 === N ? 0 : i + 1;
      const ax = xs[i], az = zs[i], bx = xs[j] - ax, bz = zs[j] - az;
      const l2 = bx * bx + bz * bz, raw = l2 > 0 ? ((x - ax) * bx + (z - az) * bz) / l2 : 0;
      const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const dx = x - (ax + bx * t), dz = z - (az + bz * t), d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; bi = i; bt = t; braw = raw; }
    }
    const j = bi + 1 === N ? 0 : bi + 1;
    let ax = T.nx[bi] + (T.nx[j] - T.nx[bi]) * bt, az = T.nz[bi] + (T.nz[j] - T.nz[bi]) * bt;
    const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
    out.i = bi; out.s = (bi + bt) * T.ds;
    out.d = (x - (xs[bi] + (xs[j] - xs[bi]) * bt)) * ax + (z - (zs[bi] + (zs[j] - zs[bi]) * bt)) * az;
    out.nx = ax; out.nz = az;
    out.end = open && ((bi === 0 && braw < 0) || (bi === M - 1 && braw > 1));
    return out;
  }

  // locate와 같지만, 근처에서 찾은 자리가 코스 밖이면 전체에서 다시 찾음 (지름길로 건너가면 s가 훌쩍 바뀌기 때문)
  function where(T, x, z, hint, out) {
    locate(T, x, z, hint, 12, out);
    if (hint == null || hint < 0 || Math.abs(out.d) <= T.half + 1) return out;
    const i = out.i, s = out.s, d = out.d, nx = out.nx, nz = out.nz;
    locate(T, x, z, null, 0, out);
    if (Math.abs(out.d) > Math.abs(d) - 0.01) { out.i = i; out.s = s; out.d = d; out.nx = nx; out.nz = nz; }
    return out;
  }

  // 길의 s 위치 높이
  function yAt(C, s) {
    const N = C.N; let u = s / C.ds;
    if (C.open) { if (u <= 0) return C.ys[0]; if (u >= N - 1) return C.ys[N - 1]; }
    else { u %= N; if (u < 0) u += N; }
    const i = Math.floor(u), j = C.open ? i + 1 : (i + 1) % N;
    return C.ys[i] + (C.ys[j] - C.ys[i]) * (u - i);
  }

  // (x, z)가 들어 있는 지름길 번호 (없으면 -1). out에는 그 지름길에서의 s, d
  function linkAt(T, x, z, out) {
    for (let k = 0; k < T.links.length; k++) {
      const L = T.links[k]; locate(L, x, z, null, 0, out);
      if (!out.end && Math.abs(out.d) <= L.half) return k;
    }
    return -1;
  }

  // (x, z) 자리의 땅 높이. out에는 본 코스 기준 { i, s, d }와 y.
  // 본 코스 안에서는 본 코스 높이, 지름길 안에서는 지름길 높이. 둘이 만나는 경계에서 높이가 뚝 끊기지 않도록
  // 본 코스 가장자리에서 3m에 걸쳐 서서히 지름길 높이로 넘어감 (끊기면 그 턱에서 차가 튀어 오름)
  const tmpL = {};
  const LAYER = 3, tmpP = {}; // 같은 자리의 두 길 높이가 이보다 많이 다르면 위아래로 겹친 것 (고가도로)
  // yRef: 위아래로 겹친 곳에서 어느 쪽 길인지 고르는 기준 높이 (차의 지금 높이). 없으면 본 코스를 우선
  function groundAt(T, x, z, hint, out, yRef) {
    where(T, x, z, hint, out);
    let y = yAt(T, out.s);
    const over = Math.abs(out.d) - T.half;
    if (T.layered) {
      const k = linkAt(T, x, z, tmpL);
      if (k >= 0) {
        const yL = yAt(T.links[k], tmpL.s);
        if (Math.abs(yL - y) > LAYER) { // 위아래로 겹친 곳: 섞지 않고, 내 높이에 가까운 쪽 길
          if (over > 0 || (yRef != null && Math.abs(yRef - yL) < Math.abs(yRef - y))) y = yL;
          out.y = y; return y;
        }
        if (over > 0) y += (yL - y) * Math.min(1, over / 3);
      }
      out.y = y; return y;
    }
    if (T.links.length && over > 0) { const k = linkAt(T, x, z, tmpL); if (k >= 0) y += (yAt(T.links[k], tmpL.s) - y) * Math.min(1, over / 3); }
    out.y = y;
    return y;
  }
  // (x, z)가 길 C 안이고 그 길의 높이가 y와 같은 층인지 (C는 본 코스 T 또는 지름길). 벽 · 그리기에서 '다른 길과 이어져 있나'를 볼 때 씀
  function sameLevel(C, s, y) { return Math.abs(yAt(C, s) - y) <= LAYER; }
  // 위아래로 겹친 코스에서의 진행 거리. (x, z, 높이 y)가 본 코스 위면 s 그대로, 갈림길 위면 '본 코스로 쳤을 때 어디쯤인지'
  // (갈림길이 떠난 곳 ~ 다시 만나는 곳 사이를 비례로). 갈림길에서는 가장 가까운 본 코스 자리가 엉뚱한 곳(다리 위 · 옆 구간)이라
  // 그대로 쓰면 순위 · 바퀴 수 · 복귀 자리가 틀어짐. out이 있으면 갈림길 번호 k와 그 위의 자리 ls를 담음 (본 코스 위면 k = -1)
  function progress(T, x, z, y, s, d, out) {
    if (out) out.k = -1;
    if (!T.layered || (Math.abs(d) <= T.half + 1 && sameLevel(T, s, y))) return s;
    const k = linkAt(T, x, z, tmpP); if (k < 0) return s;
    const L = T.links[k]; if (!sameLevel(L, tmpP.s, y)) return s;
    if (out) { out.k = k; out.ls = tmpP.s; }
    return (L.sA + (((L.sB - L.sA) % T.len + T.len) % T.len) * tmpP.s / L.len) % T.len;
  }

  // (s, d) → 실제 위치와 진행 방향
  function posAt(T, s, d) {
    const N = T.N; let u = (s / T.ds) % N; if (u < 0) u += N;
    const i = Math.floor(u) % N, j = (i + 1) % N, t = u - Math.floor(u);
    let ax = T.nx[i] + (T.nx[j] - T.nx[i]) * t, az = T.nz[i] + (T.nz[j] - T.nz[i]) * t;
    const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
    return { x: T.xs[i] + (T.xs[j] - T.xs[i]) * t + ax * d, z: T.zs[i] + (T.zs[j] - T.zs[i]) * t + az * d, y: T.ys[i] + (T.ys[j] - T.ys[i]) * t, yaw: Math.atan2(-az, ax), nx: ax, nz: az };
  }

  // 출발 위치: 출발선 뒤에 두 줄로 섬 (k번째)
  function grid(T, k) {
    return posAt(T, T.len - 9 - Math.floor(k / 2) * 7 - (k % 2) * 3.5, (k % 2 ? -1 : 1) * 3.6);
  }

  // 바퀴 수 세기. ps = { lap, next }: lap은 출발선을 지난 횟수 - 1 (출발 전 -1), next는 다음에 들어가야 할 구간.
  // 구간을 순서대로 지나야만 진행으로 쳐서, 출발선 앞뒤로 왔다 갔다 해도 바퀴 수가 오르지 않음. 출발선을 새로 지났으면 true.
  // (지름길은 한 구간보다 짧게 만들어서, 지름길로 가도 구간을 건너뛰지 않음)
  function newProgress() { return { lap: -1, next: 0 }; }
  function sectorOf(T, s) {
    if (T.p2p) return s >= T.fin ? T.sectors - 1 : Math.min(T.sectors - 2, Math.max(0, Math.floor(s / T.fin * (T.sectors - 1))));
    return Math.min(T.sectors - 1, Math.max(0, Math.floor(s / T.len * T.sectors)));
  }
  // 완주했는지: 보통 코스는 정해진 바퀴 수만큼 출발선을 지나면, 편도 코스는 출발선을 지난 뒤 결승선(마지막 구간)에 들어서면
  function finished(T, ps, laps) { return T.p2p ? ps.lap >= 0 && ps.next === 0 : ps.lap >= laps; }
  function hidden(T, s) { return !!T.hide && s > T.hide[0] && s < T.hide[1]; }
  function advance(T, ps, s) {
    if (sectorOf(T, s) !== ps.next) return false;
    const was = ps.next;
    ps.next = (ps.next + 1) % T.sectors;
    if (was === 0) { ps.lap++; return true; }
    return false;
  }
  // 순위 비교용: 지금까지 달린 총 거리 (바퀴 수 + 이번 바퀴에서 온 거리)
  function total(T, ps, s) {
    const sec = sectorOf(T, s);
    // 출발선 바로 앞(마지막 구간)에 있는데 아직 선을 못 넘은 경우와, 막 넘은 경우를 구분
    const lap = ps.next === 0 && sec === T.sectors - 1 ? ps.lap : (ps.next === 1 && sec === T.sectors - 1 ? ps.lap - 1 : ps.lap);
    return lap * T.len + s;
  }

  function list() { return Object.keys(DEFS).map((id) => ({ id, name: DEFS[id].name, laps: DEFS[id].laps, p2p: !!DEFS[id].finishAt })); }

  return { DEFS, SECTORS, LAYER, build, locate, where, yAt, linkAt, groundAt, sameLevel, progress, posAt, grid, newProgress, sectorOf, advance, finished, hidden, total, list };
});
