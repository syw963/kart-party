// Kart Party — 주행 계산 (폰 화면과 테스트용 가짜 플레이어가 같은 파일을 씀)
//
// 원칙
//  - 계산은 언제나 1/120초 고정 간격(H)으로만 함 → 폰 화면이 초당 30장이든 120장이든 차 속도가 같음
//  - 각 폰은 '자기 차'만 직접 계산하고, 다른 차는 받은 위치·속도로 '지금 위치'를 이어 계산(Proxy)
//  - 방향(yaw)이 0이면 +z를 봄. 앞 = (sin yaw, cos yaw). 조향 steer는 화면 기준 오른쪽이 +
(function (root, factory) {
  const node = typeof module === 'object' && module.exports, K = factory(node ? require('./track.js') : root.Track); K.text = () => String(factory); // (text: track.js와 같음)
  if (node) module.exports = K; else root.Kart = K;
})(typeof self !== 'undefined' ? self : this, function (Track) {
  'use strict';
  const Math = Track.Math; // 어느 폰에서나 끝자리까지 똑같은 수학 (설명은 track.js)

  // ---------- 조정 값 (주행감은 여기 숫자로 바꿈) ----------
  const P = {
    H: 1 / 120,          // 계산 간격(초)
    VMAX: 31.25,         // 평소 최고 속도 (m/s, 화면의 200km/h)
    VBOOST: 42.5,        // 부스터 최고 속도 (화면의 272km/h)
    VSTACK: 54,          // 부스터와 부스터 발판이 겹쳤을 때 최고 속도
    VREV: 8,             // 후진 최고 속도
    // 엔진 (2026-12-26 정우가 녹화한 카러플의 속도계에서 잼): 느릴 때는 세게 밀고, 14 → 21 m/s(화면의 90 → 134km/h) 사이에서 약해져서, 최고 속도까지 천천히 붙음. 벽에 박거나 드리프트로 느려지면 되찾는 데 1~2초 걸림
    ACC: 15, ACC_HI: 4.2, ACC_V0: 14, ACC_V1: 21, // 느릴 때의 가속, 빠를 때의 가속 (m/s²), 그 사이 속도 (m/s)
    ACC_K: 0.8,          // 최고 속도에 가까워지면 '남은 속도 × 이만큼'으로 줄어듦 (1/초)
    BOOST_ACC: 23.5, BOOST_HI: 17.5, BOOST_K: 1.27, // 부스터의 가속 (위와 같은 모양). 누르는 순간 확 붙지 않고 1.5초쯤에 걸쳐 최고 속도까지 올라감
    ACC_PAD: 50,         // 부스터 발판의 가속 (발판은 순식간에 붙음)
    OVER_DEC: 10.5, OVER_W: 7, // 부스터가 끝나 최고 속도를 넘어 있을 때 줄어드는 빠르기 (m/s²), 넘은 것이 이보다 작으면 덜 줄어듦 (m/s): 245km/h까지는 곧게 줄고 그 뒤로 부드럽게 200에 닿음. 감속 지대 · 풀밭은 2
    BRAKE: 30,           // 브레이크 감속
    STEER_IN: 18,        // 조향이 버튼을 따라가는 빠르기 (1/초): 처음에 확 붙고 끝은 부드럽게, 0.1초 남짓에 다 따라감. 드리프트 숫자를 녹화에 맞춘 식과 같은 모양 (똑바른 줄로 0.055초에 다 붙이면 톡 친 드리프트가 녹화보다 크게 돎)
    TURN: 0.97,          // 평소 회전 속도 (rad/s, 화면의 200km/h에서. 1초에 56도) — 넓게 돌아서, ㄱ자 · U턴은 드리프트를 써야 함
    TURN_V: 31.25, TURN_VP: 0.6, // 빠를수록 덜 돌고 느릴수록 더 돎 (200km/h에서 1배, 280km/h면 0.8배, 100km/h면 1.5배)
    TURN_IN: 4.7,        // 차 머리가 그 빠르기까지 붙는 정도 (1/초): 방향키를 눌러도 0.2초쯤 걸려 돌기 시작하고, 떼도 0.2초쯤 더 돎
    TURN_LOW_V: 8,       // 이 속도보다 느리면 회전도 느려짐 (제자리 회전 방지)
    GRIP: 7,             // 접지력: 차가 미끄러지지 않고 머리 방향으로 가려는 힘. 가는 방향이 차 머리를 0.14초쯤 늦게 따라감 (3.02 → 7: 2026-12-27 정우 "일반도로"에서 "너무 잘미끄러지는 느낌". 녹화의 차가 옆으로 밀린 각을 재서 맞춤: 방향키만으로 꺾을 때 8~14도 밀리던 것이 3~8도로)
    GRIP_BACK: 3.1,      // 미끄러짐이 끝난 뒤 접지력이 보통으로 돌아오는 빠르기 (1/초)
    DRIFT_MIN_V: 10,     // 드리프트를 시작할 수 있는 최저 속도
    // 드리프트 = 미끄러짐 하나 (2026-12-26 정우가 녹화한 카러플 화면 넷에 맞춤. 같은 버튼을 넣으면 누운 각이 대부분 3~7도 차이로 따라감)
    //   누운 각 = 차 머리와 가는 방향이 벌어진 각 (rad). 차 머리에는 '방향키가 돌리는 힘 - 도는 것을 말리는 힘 - 제자리로 서려는 힘(누운 각에 비례)'이 걸리고, 가는 방향은 누운 만큼 돎.
    //   그래서 누르고 있으면 조금씩 더 눕다가 60도 남짓에서 버티고, 손을 떼면 많이 누웠을수록 오래 미끄러지다(끌기) SLIDE_END까지 서는 순간 끝남. 반대 방향키는 더 빨리 끝냄. 드리프트를 누른 채 반대로 누르면 그쪽으로 넘어감
    LEAN_SAME: 9.04, LEAN_OPP: 5.81, // 드리프트 + 방향키가 차 머리를 돌리는 힘 (rad/s²): 누운 쪽으로, 반대쪽으로
    LEAN_DAMP: 0.86, LEAN_UP: 5.21, LEAN_UP3: 1.87, // 도는 것을 말리는 힘 (1/s) · 제자리로 서려는 힘: 누운 각 × LEAN_UP + 누운 각³ × LEAN_UP3 (1/s². 깊이 누울수록 확 세져서 65도쯤에서 멈춤)
    LEAN_ZERO: 0.112,    // 이보다 얇게 누워 있으면(약 6도) 어느 쪽 방향키든 누운 쪽으로 침 (rad)
    TAP_T: 0.12,         // 드리프트 버튼을 톡 쳐도 이만큼은 누른 것으로 침 (초)
    FREE_SAME: 1.55, FREE_OPP: 6.99,  // 드리프트 버튼을 놓은 뒤 방향키가 돌리는 힘: 누운 쪽으로(더 오래 이어짐), 반대쪽으로(바로 펴짐)
    FREE_VP: 0.5,        // 놓은 뒤에 차를 세우는 힘은 200km/h 아래에서 느릴수록 셈: 많이 누웠을 때(SLIDE_ON 넘게)는 (200 ÷ 속도)배, 덜 누웠을 때와 반대 방향키는 (200 ÷ 속도)^이만큼배. 200 위는 그대로
    FREE_FADE: 2.5,      // 누운 쪽 방향키를 계속 누르고 있어도 버튼을 놓은 지 1.5초부터 힘이 빠져서 이때 0이 됨 (초. 안 그러면 빙빙 돌며 끝나지 않음)
    WALL_HOLD: 0.3,      // 벽에 앞을 박으면 미끄러짐이 끝나고, 0.2초 뒤에(c.ct가 0.5에서 이만큼으로 줄면) 다시 걸림. 버튼은 누르고 있어도 됨
    FREE_UP0: 1.54, FREE_UP1: 2.67,   // 놓은 뒤 제자리로 서려는 힘: SLIDE_ON보다 많이 누웠을 때, 덜 누웠을 때
    SLIDE_ON: 0.878, SLIDE_W: 0.05,     // 놓은 뒤 이보다 많이 누워 있으면(약 50도) 잘 안 서고 오래 미끄러짐 (rad)
    SLIDE_END: 0.78,     // 버튼을 놓은 뒤(또는 방향키 없이) 차가 서기 시작해 이 각(약 45도) 아래이면 그 자리에서 드리프트가 끝남 (rad). 차가 다 설 때까지 기다리지 않음. 녹화 다섯에 맞춤
    SLIDE_END_OPP: 0.797, // 반대 방향키를 누르고 있으면 이 각(약 46도) 아래이면 끝남: 누른 지 0.2초쯤 (rad)
    END_T: 0.3, END_GRIP: 0.79, END_BACK: 1.65, // 끝난 뒤 이만큼(초)은 가는 방향이 차 머리를 부드럽게 따라붙음: 접지력이 END_GRIP에서 END_BACK의 빠르기로 돌아옴
    END_IN: 7.85, END_IN_OPP: 2.83, // 끝난 뒤 차 머리가 돌던 것이 멈추는 빠르기 (1/초): 손을 떼고 있으면 바로 멈추고 가는 방향만 따라옴. 반대 방향키를 누르고 있으면 천천히 그쪽으로 돎
    SLIDE_MIN_T: 0.38,   // 미끄러짐은 적어도 이만큼 이어짐 (초)
    SHORT_T: 0.497, SHORT_ON: 0.523, // 짧은 드리프트: 버튼을 누른 지 이만큼(초) 지났을 때 버튼은 놓았고 아직 이만큼도(rad, 약 30도) 못 누웠으면, 더 눕지 않고 그 자리에서 끝남
    SHORT_EXTRA: 0.3, SHORT_GRIP: 0.446, SHORT_BACK: 3.5, SHORT_IN: 5, // 그렇게 끝나면 END_T보다 이만큼(초) 더 길게, 그리고 더 부드럽게 따라붙음 (END_GRIP · END_BACK · END_IN 대신). 그래서 누른 시간만큼 매끄럽게 더 돎: 0.1초 톡 치면 22도쯤, 0.2초면 41도쯤, 0.3초부터는 끌기로 이어져 100도 남짓
    SLIDE_T: 0.4, SLIDE_PK: 0.35,     // 이만큼 이어졌고(초) 이만큼 누웠으면(rad, 약 20도) 제대로 된 드리프트 (기술 연습장의 판정)
    LEAN_MAX: 1.5,
    PATH_1: 1.01, PATH_2: 1.51,       // 누르고 있을 때 가는 방향이 도는 빠르기 = 누운 각 × PATH_1 × (1 + PATH_2 × 누운 각²)
    PATH_V: 24.2,           // 이 속도(m/s)보다 느리면 느린 만큼 덜 돎: 오래 누르고 있어 느려지면 같은 크기의 원을 그림
    PATH_OPP: 0.45,       // 드리프트 버튼을 누른 채 반대로 넘기는 동안은 가는 방향이 이만큼만 돎
    PATH_F: 0.795, PATH_FO: 0.657,     // 놓은 뒤에는 PATH_1 대신 PATH_F. 놓은 뒤에 반대 방향키를 한 번이라도 누르면 거기서 이만큼만 (드리프트를 끊는 신호: 차 머리가 멈추고 더 안 감김)
    DRIFT_DEEP_T: 0.8,   // 이만큼 누르고 있으면 가장 깊어짐 (초. 봇과 화면이 봄)
    LEAN_DIAL: 1.3,      // 게이지는 누운 각의 1.3배로 셈 (녹화에서 화면의 각도계로 잰 숫자라서)
    // 미끄러지는 동안의 속도: 1초에 K배씩 V를 향해 줄어들고, 엔진 힘은 ACC배만 실림. (이름 끝의 B는 부스터 · 발판이 켜져 있을 때)
    // 누르고 있을 때: 누운 각이 아니라 '이어서 누른 지 얼마나 됐는지'(c.ht)로 느려짐. HOLD_T0초까지는 거의 안 잃고, HOLD_T1초부터 다 잃음 (카러플 녹화와 경기 영상의 드리프트 75번에서 속도 손실을 누른 시간과 누운 각으로 나눠 보니 거의 다 누른 시간 몫). 방향키를 반대로 넘기면 새 드리프트라 처음부터 다시 셈
    HOLD_K: 0.85, HOLD_V: 6.25, HOLD_KB: 1.1, HOLD_VB: 11.1, HOLD_0: 0.18, HOLD_T0: 0.33, HOLD_T1: 0.55, HOLD_ACC: 1, HOLD_ACCB: 0.61,
    SLIDE_KF: 1.54, SLIDE_VF: 20.3,  // 놓은 뒤 (누운 만큼 sin²)
    SLIDE_KB: 0.25, SLIDE_VB: 21.4, SLIDE_QB: 0.75, FREE_ACCB: 0.48,  // 놓은 뒤, 부스터가 켜져 있을 때
    AFTER_K: 0.3, AFTER_KB: 0.15, AFTER_ACC: 0.41, // 미끄러짐이 끝나고 가는 방향이 따라붙는 동안 (c.al)
    SLIDE_ENG: 1.24,     // 누울수록 엔진 힘이 덜 실림
    DRIFT_ACC: 0.39, DRIFT_ACCB: 0.2, DRIFT_ACCL: 0.6, // 놓은 뒤의 엔진. B · L은 발판
    // 부스터 게이지: 미끄러지는 동안 1초에 (GAUGE_0 + GAUGE_RATE × sin(누운 각의 1.3배)) × (속도 ÷ 200km/h)^GAUGE_VP 만큼 참. 얇게 눕고 짧게 쳐도 바로 차기 시작해서, 짧은 드리프트든 끌기든 한 번에 25%쯤
    // (카러플 경기 영상 넷과 녹화 다섯의 드리프트 475번에서 잼. 경기 끝 화면의 '드리프트 94번 · 부스터 28개'와도 맞음. 전에는 누운 각에만 비례해서 짧은 드리프트가 덜 찼음)
    GAUGE_V: 31.25, GAUGE_VP: 1.5, GAUGE_0: 0.19, GAUGE_RATE: 0.28,
    RUN_GAUGE: 0.083, RUN_V0: 21.9, RUN_V1: 28.1, // 드리프트하지 않고 달려도 게이지가 조금씩 참 (1초에 8%쯤. 화면의 140km/h부터 차기 시작해 180km/h면 다 참). 부스터 · 발판이 켜져 있는 동안은 안 참 (2026-12-26 정우 "그냥 달려도 게이지 차게 해줘 카러플 느낌": 녹화 · 경기 영상 열 토막에서 잼)
    BOOSTERS_MAX: 2,     // 부스터 최대 보관 수
    BOOST_T: 3,          // 부스터 지속 시간(초)
    PAD_T: 1.3,          // 부스터 발판을 밟으면 이만큼 부스터 (부스터 개수는 줄지 않음). 부스터를 쓰는 중에 밟으면 더 빨라짐
    PAD_KICK: 6,         // 발판을 밟는 순간 붙는 속도
    // 드리프트의 보상(게이지 · 순간 부스터)은 굽이에서 하거나, 굽이가 아니면 '차가 실제로 방향을 바꾼 만큼' 붙음 (몫 c.pay 0~1). 곧은 길에서 좌우로 흔들기만 하면 게이지는 GAUGE_Z만큼, 반대 방향키로 끊은 순간 부스터는 약하게
    PAY0: 0.8,           // 한 번의 드리프트로 가는 방향이 이만큼(rad, 약 46도) 돌 때까지는 0,
    PAY1: 1.25,          // 이만큼(약 72도) 돌면 다 붙음. 게이지는 그동안 덜 준 몫까지 한꺼번에 채워 줌
    PAY_BACK: 1,         // 바로 앞에 반대쪽으로 돈 각은 이만큼(rad, 약 57도)까지 빼고 셈: 넓은 길에서 크게 왔다 갔다 해도 보상이 없게
    PAY_T: 1,            // 드리프트가 아닐 때 앞서 돈 각을 잊는 시간 (초)
    // 곧은 길에서 좌우로 왔다 갔다 하는 드리프트: 게이지가 굽이에서의 GAUGE_Z만큼 참 (부스터 · 발판이 켜져 있으면 GAUGE_ZB: 다 참). 카러플 경기 다섯에서 곧은 길은 굽이의 84%였음. 대신 미끄러지는 동안 속도를 잃어서, 가장 좋은 박자로 흔들어도 그냥 달리는 것보다 4%쯤만 빠르고, 보통 박자(0.25초 누르고 0.4초 쉼)로는 느림 (tools/drill-check · README)
    // TK: 이어서 흔들면 게이지가 줄어드는 통 (0 = 안 씀)
    TK_MAX: 0, TK_IN: 0.03, GAUGE_Z: 0.65, GAUGE_ZB: 1,
    // 역방향 게이지: 부스터 · 발판을 켠 채 반대쪽 드리프트를 REV_T초 넘게 누르고 있어서, REV_PK(rad, 약 25도) 넘게 누웠던 차가 일자를 넘어가면 게이지가 한꺼번에 REV_G만큼 참. 속도는 많이 잃음
    // (카러플의 'S-Charge'. 정우가 보낸 가이드 영상의 자막에서 알고, 경기 영상 다섯에서 켜진 15번을 재서 맞춤: 한 번에 23%쯤, 누른 지 0.4~0.55초에)
    REV_PK: 0.44, REV_T: 0.38, REV_G: 0.23,
    BEND_BACK: 20, BEND_AHEAD: 45, // 굽이 앞 45m부터 뒤 20m까지는 굽이로 침 (m)
    BEND0: 0.978, BEND1: 0.899,    // 길이 12도 넘게 휘면 조금씩, 26도 넘으면 다 (cos)
    MINI_MIN: 0.35,      // (배운 봇의 눈이 보는 값: 이만큼 이상 드리프트했는지)
    // 드리프트를 놓은 뒤의 기술: 끌기 · 순간 부스터. 그리고 브레이크 드리프트
    IB_PK: 1.09,         // 순간 부스터: 이만큼(rad, 약 63도) 깊이 누웠던 끌기는 반대 방향키만으로 끊어도 켜짐 (카러플의 'Short Drift'에는 없고, 반대 키 없이 저절로 풀린 끌기에도 안 켜짐)
    IB_WIN: 1.8,         // 미끄러짐이 끝난 때부터 이 시간 안에 누르면 순간 부스터 (부스터 개수는 그대로). 카러플 녹화에서 작은 불꽃 버튼이 켜져 있던 시간. 그 사이에 새 드리프트를 하면 그 드리프트가 끝날 때까지 켜져 있음 (초)
    IB_T: 0.6,           // 순간 부스터 지속 시간
    IB_V: 41,            // 순간 부스터 최고 속도. 가속은 부스터와 같음 (짧은 부스터): 카러플 경기 영상에서 0.5초에 177 → 218, 197 → 229km/h
    // 가장 흔한 끊기는 '반대 방향키 + 드리프트를 짧게': 이만큼(rad, 약 57도) 누웠던 차를 반대쪽 드리프트로 이만큼(초) 넘게 넘기고 버튼을 놓으면 순간 부스터가 IB_D초 뒤에 켜짐. 놓을 때 새 쪽으로 CUT_NEW보다 많이 누워 있으면 끊은 것이 아니라 새 드리프트로 봄 (경기 영상 다섯에서 불꽃 버튼이 켜진 54번을 셈)
    CUT_PK: 1, CUT_T: 0.25, CUT_NEW: 0.45, IB_D: 0.3,
    // 자동 순간 부스터: 이만큼(AQ_PK rad, 약 45도) 누웠던 차를 더 길게(AQ_T초) 넘겨서 차가 거의 똑바로 섰을 때(남은 각 AQ_B 아래) 버튼을 놓으면, 아무것도 안 눌러도 짧게(AQ_S초) 툭 밀어 줌. 부스터가 끝난 지 AQ_OFF초가 안 됐으면 안 나감 (경기 영상에서 0.2초에 +12~20km/h)
    AQ_PK: 0.79, AQ_T: 0.38, AQ_B: 0.47, AQ_N: 0.1, AQ_S: 0.2, AQ_P: 0.6, AQ_OFF: 0.35,
    IB_KICK: 0,          // 순간 부스터가 터지는 순간 툭 붙는 속도 (카러플은 툭 붙지 않고 세게 가속함)
    BRAKE_DRIFT: 1.6,    // 드리프트 중 브레이크: 이만큼 더 크게 돎 (급한 굽이 · U턴). 대신 속도를 잃음
    BRAKE_DRIFT_DEC: 5,  // 드리프트 중 브레이크의 감속 (m/s², 평소 브레이크 BRAKE보다 약함: 오래 누르고 있으면 드리프트만으로도 느려지므로 HOLD_*)
    G: 28,               // 중력 (실제보다 세게 해서 점프가 짧고 묵직함)
    VY_UP: 80,           // 땅을 따라 위로 솟는 속도가 붙는 한계 (m/s²). 작을수록 짧은 턱에서 덜 튐
    SLOPE: 14,           // 비탈에서 속도가 바뀌는 정도 (오르막은 느려지고 내리막은 빨라짐)
    TOSS_W: 1.5,         // 발사대(jumps의 '착지') 위에서 내려앉을 자리 쪽으로 돌려 주는 빠르기 (라디안/초)
    AIR_MAX: 1.2,        // 공중에서 차 머리가 가는 방향과 벌어질 수 있는 각 (rad, 약 69도)
    AIR_TURN: 0.35,      // 공중에서 차 머리를 돌릴 수 있는 정도
    SPIN_T: 0.9,         // 바나나를 밟으면 이만큼 뱅글 돌면서 아무것도 못 함 (초)
    SPIN_KEEP: 0.7,      // 밟는 순간 남는 속도 비율 (그 뒤 도는 동안 계속 느려짐)
    BAN_R: 1.5,          // 바나나에 이만큼 가까이 가면 밟은 것 (m)
    BAN_SAFE: 0.6,       // 돌고 난 뒤 이 시간 동안은 다시 밟지 않음
    SLIP_NEAR: 2.5,      // 슬립스트림: 앞차 뒤 이 거리부터 (SIZE가 1일 때. 두 차가 닿는 거리보다 조금 짧아서, 앞차에 바짝 붙어도 끊기지 않음)
    SLIP_FAR: 16,        // 이 거리까지, 앞차가 지나간 자리(바람이 갈라진 곳)에 붙어 달리면 걸림
    SLIP_W: 1.5,         // 바람길의 반폭 (멀수록 조금 넓어짐)
    SLIP_CHARGE: 0.7,    // 이만큼 붙어 달려야 걸리기 시작
    SLIP_KEEP: 0.9,      // 바람길에서 벗어난 뒤에도 이만큼 이어짐
    SLIP_V: 5,           // 걸려 있는 동안 최고 속도가 이만큼 올라감 (부스터와도 겹침)
    SLIP_ACC: 1.7,       // 걸려 있는 동안 가속 배수 (부스터 중이 아닐 때)
    // 견인: 1등과 멀어질수록 조금씩 빨라짐 (슬립스트림과 달리 앞차 뒤에 붙지 않아도 됨). 가까워지면 저절로 풀리므로 견인만으로는 1등을 못 앞지름. 펫(PETS)이 이 효과를 더 키움
    TOW_NEAR: 30,        // 1등과 이만큼(m) 벌어지면 걸리기 시작
    TOW_FAR: 250,        // 이만큼 벌어지면 가장 셈
    TOW_V: 2,            // 가장 셀 때 최고 속도가 이만큼(m/s) 올라감 (부스터와도 겹침)
    TOW_ACC: 0.12,       // 가장 셀 때 가속이 이 비율만큼 더 붙음 (부스터 중이 아닐 때)
    TOW_EASE: 1.2,       // 세지고 약해지는 빠르기 (1초에 남은 차이의 약 70%)
    // 익시드: 달리는 동안 저절로 차는 게이지(c.ex, 0~EX_MAX. 1이 한 개). 버튼을 누르면 한 개만큼(덜 찼으면 있는 만큼) 쓰면서 조금 더 빨라짐. 부스터와 따로라서 겹쳐 써도 되고, 1등도 쓸 수 있음
    EX_MAX: 2,           // 이만큼까지 모아 둠 (개)
    EX_FILL: 16,         // 제 속도로 달리면 이만큼 걸려 한 개가 참 (초). 느리면 천천히
    EX_SLOW: 0.4,        // 드리프트 · 끌기 · 부스터 · 발판 중에는 이 비율로만 참
    EX_HIT: 0.12,        // 벽에 세게 부딪히면 이만큼 참 (EX_HIT_T초에 한 번)
    EX_HIT_T: 3,
    EX_MIN: 0.3,         // 이만큼은 남아 있어야 쓸 수 있음 (쓰는 중에 누르면 지금 쓰는 몫을 뺀 나머지가)
    EX_T: 2.5,           // 한 개로 이만큼 감 (초). 적게 차 있으면 그만큼 짧음
    EX_V: 5,             // 쓰는 동안 최고 속도가 이만큼(m/s) 올라감 (부스터와도 겹침)
    EX_ACC: 1.6,         // 쓰는 동안 가속 배수 (부스터 중이 아닐 때)
    EX_KICK: 2,          // 누르는 순간 붙는 속도
    BLEND: 14,           // 다른 차: 새 소식과 내 화면의 위치가 어긋났을 때 따라잡는 빠르기 (1/초). 크면 빨리 맞지만 툭툭 튐
    R: 0.8,              // 차 충돌 원 반지름 (앞뒤로 원 2개)
    L: 0.55,             // 원 중심이 차 중심에서 앞뒤로 떨어진 거리
    WALL_E: 0.15,        // 벽 튕김
    WALL_LOSE: 1.5,      // 미끄러지는 중에 이보다 세게(m/s) 벽 · 지형지물에 부딪히면, 이번 드리프트로 모은 게이지를 모두 잃음 (켜 둔 부스터와 그 앞에 모아 둔 게이지는 그대로)
    CAR_E: 0.3,          // 차끼리 튕김: 다가가던 빠르기의 이 비율로 도로 떨어짐
    // 옆으로 부딪히면 여기에 '통' 하고 더 튕김 (2026-12-26 정우 "서로 부딪칠 때 살짝만 과하게 튕기게").
    // 위의 튕김만으로는 접지력이 곧바로 붙잡아서 틈이 2cm만 벌어지고 두 차가 붙은 채 비비기만 했음
    BUMP_W: 0.09,        // 부딪힌 자리에 따라 차가 도는 세기 (도는 빠르기가 TURN_IN으로 천천히 잦아들어서, 이보다 크면 살짝 닿아도 가는 쪽이 확 바뀜)
    CAR_POP: 3.5,          // 옆으로 부딪혔을 때 더 벌어지는 빠르기 (두 차 합쳐서, m/s. 무게에 따라 나뉨. 차를 줄이면서 6에서 내림). 0이면 예전처럼 거의 안 튕김
    CAR_POP_V: 2,        // 이보다 빠르게 다가가다 부딪히면 다 튕기고, 살살 닿으면 조금만 (m/s)
    CAR_SLIDE: 0.4,      // 튕긴 순간 접지력이 이 비율만큼 빠져서 옆으로 미끄러져 나감 (GRIP_BACK의 빠르기로 돌아옴). 0.4보다 크면 미끄러지는 동안 드리프트 게이지가 참
    OBS_E: 0.25,         // 지형지물 튕김
    TOP_BUMP: 6,         // 팽이에 닿으면 팽이에서 이 속도로 튕겨 나감 (m/s)
    RAIL_V: 40,          // 자동 이동 구간(레일)에서의 속도
    RAIL_ACC: 30,        // 레일에 올라타서 그 속도가 될 때까지의 가속
    BELT_PAD: 54,        // 컨베이어(코스의 belts) 위에서 발판을 밟은 동안의 속도 (평소에는 코스에 적힌 속도)
    BELT_SIDE: 9,        // 컨베이어 위에서 방향키로 옆으로 옮겨 가는 빠르기 (m/s)
    BELT_EDGE: 1.2,      // 컨베이어 가장자리에서 이만큼 안쪽까지만 갈 수 있음 (떨어지지 않음)
    HOLE_NEXT: 4,        // 바닥 구멍에 빠진 뒤 다시 출발하는 자리: 구멍 끝에서 이만큼 지난 곳 (m). 같은 구멍에 두 번 빠지지 않음
    FLAT_T: 1.2,         // 기차 · 셔터에 깔리면 이만큼 납작해진 채 멈춰 있음 (초). 그 뒤 조금 뒤쪽에서 다시 출발
    FLAT_BACK: 16,       // 기차에 치인 뒤 다시 출발하는 자리: 건널목에서 이만큼 앞 (m)
    FLAT_GHOST: 1.5,     // 다시 출발한 뒤 이 시간 동안은 다른 차와 부딪히지 않음
    FALL_T: 1.0,         // 낭떠러지(벽 없는 가장자리, 코스의 cliffs)에서 떨어지면 이만큼 떨어지다가 다시 출발 (초)
    FALL_BACK: 8,        // 다시 출발하는 자리: 마지막으로 달리던 자리에서 이만큼 뒤쪽의 길 가운데 (m)
    // 길 가장자리 (벽 없는 쪽): 바퀴 네 개와 무게중심으로 실제 물리처럼 정함 (edgeStep)
    //  바깥 바퀴만 나감 → 밑바닥이 길 끝에 걸쳐 조금 기운 채 그대로 달림. 무게중심(차 가운데)까지 나감 → 길 끝을 축으로 서서히 넘어감: 그 전에 돌아오면 다시 바로 섬.
    //  바퀴가 하나도 안 닿음 → 던져진 물체처럼 날아감: 조금만 내려간 동안 길 위로 돌아오면 다시 올라탐 (빠르게 모서리를 스치는 것)
    WHEEL_X: 0.69,       // 차 가운데에서 바퀴까지 옆으로 (m, 그림의 바퀴 자리와 같음)
    WHEEL_Z: 0.73,       // 앞뒤로
    TIP_SAG: 0.14,       // 바깥 바퀴가 나가면 밑바닥이 길 끝에 닿을 때까지 내려앉는 높이 (m)
    TIP_G: 5,            // 넘어갈 때의 중력: 점프(G)보다 훨씬 약하게 (실제 값 9.8의 절반). 작을수록 천천히 넘어가서 기우는 것이 보이고 돌아올 틈이 많음
    TIP_H: 0.35,         // 밑바닥에서 무게중심까지의 높이 (m). 기울수록 무게중심이 바깥으로 쏠려서 점점 빨리 넘어감
    TIP_I: 0.23,         // 차가 도는 데 버티는 정도 (회전 관성 ÷ 무게, m²): 폭 1.4m · 높이 0.9m 상자
    TIP_MAX: 0.95,       // 이만큼 기울면 미끄러져 떨어짐 (라디안, 약 54도)
    TIP_BACK: 12,        // 무게중심이 길 위로 돌아온 뒤 다시 바로 서는 빠르기 (1/초)
    TRIP: 20,            // 바깥 바퀴가 다 빠지면 밑바닥이 길 끝에 걸려서, 바깥으로 나가던 빠르기가 줄며 그 힘으로 차가 넘어감: 줄어드는 빠르기 (1/초).
                         //  (이것이 없으면 빠르게 나간 차는 0.1초 만에 바퀴가 다 빠져서, 기울 새 없이 똑바로 선 채 떨어짐)
    TRIP_U: 0.8,         // 이보다 느리게 나가면 안 걸림 (m/s)
    TRIP_MAX: 22,        // 끊긴 길의 앞 끝에서는 이보다 빠르면 걸리지 않고 그대로 날아감 (m/s. 달려서 건너는 차). 14부터 차츰 덜 걸림. 길 옆은 언제나 걸림
    TRIP_ROLL: 0.13,     // 줄어든 빠르기 가운데 차를 넘어뜨리는 데 쓰이는 몫
    TIP_W: 5,            // 걸려서 넘어가는 빠르기의 한계 (라디안/초)
    TIP_OFF: 3.5,        // 바퀴가 다 빠져 날아갈 때 적어도 이 빠르기로는 바깥으로 넘어감 (라디안/초): 모서리에서 한꺼번에 뛰쳐나가도 기울며 떨어짐
    TIP_DIVE: 1.5,       // 끊긴 길의 앞 끝에서는 이만큼 (코부터 조금 숙임. 건너편에 닿을 수도 있어서 작게)
    TIP_DROP: 24,        // 바깥 바퀴가 길 끝에서 빠질 때 내려앉는 빠르기 (1/초)
    TIP_GRIP: 0.75,      // 무게중심이 나가 있는 동안의 접지력 · 엔진 힘 배율 (안쪽 바퀴만 닿아 있음)
    TIP_SCRAPE: 3,       // 밑바닥이 길 끝에 긁히며 잃는 속도 (m/s²). 바퀴만 나갔을 때는 절반까지
    EDGE_LIP: 0.35,      // 바퀴가 하나도 안 닿은 채 이보다 더 내려가면 떨어진 것 (바퀴 반지름쯤: 그보다 높은 턱은 못 올라탐) (m)
    EDGE_PUSH: 7,        // 가장자리에 걸친 채 벽이 다시 시작되는 자리에 오면 벽이 이 빠르기로 밀어 넣음 (한 번에 옮기지 않음) (m/s)
    HOLE_RIM: 0.45,      // 바닥 구멍: 차 가운데가 구멍 가장자리에서 이만큼 안으로 들어가야 빠짐 (그 전에는 바퀴가 걸쳐서 지나감) (m)
    FALL_DRAG: 1.2,      // 떨어지는 동안 앞으로 가던 속도가 줄어드는 빠르기 (1/초)
    FALL_G: 1.6,         // 떨어지는 동안의 중력 배율 (보이는 모습만: 1초에 약 22m 떨어져 어둠 속으로 사라짐)
    WALL_CLEAR: 1.25,    // 점프 중 차가 그 자리 길 높이보다 이만큼 넘게 떠 있으면 벽(높이 1.1m)이 안 막음 → 벽을 넘어 코스 밖에 떨어지면 복귀 (m)
    SLOW_V: 0.55,        // 감속 지대(zones 'slow')의 최고 속도 배율
    SLOW_DEC: 22,        // 감속 지대에서 그보다 빠르면 줄어드는 빠르기 (m/s²)
    GRASS_V: 0.82,       // 풀밭(zones 'grass')의 최고 속도 배율: 짧지만 느림 (쌍룡 사원 대나무 숲은 안쪽으로 깊이 질러야 흙길보다 조금 빠름)
    GRASS_DEC: 14,       // 풀밭에서 그보다 빠르면 줄어드는 빠르기 (m/s²)
    ICE_GRIP: 0.17,      // 빙판 지대(zones 'ice')의 접지력 배율 (0.3 → 0.12: 2026-12-22 정우 "얼음 있는 맵들 미끄러움 훨씬 심하게" → 0.17: 12-26 정우 "조금은 덜미끄러지게". 가던 쪽으로 밀리는 시간이 보통 길보다 0.5초 길던 것이 0.34초로). 작을수록 가던 쪽으로 오래 밀려 감
    // 미끄러운 길(빙판 · 눈길: 접지력 배율이 1보다 작은 곳)에서 함께 약해지는 것들. 접지력이 0일 때 남는 비율이고, 배율이 1이면 그대로
    ICE_BASE: 3.02, ICE_BACK: 2.5, // 미끄러운 곳의 접지력은 보통 길(GRIP)이 아니라 이 값에서 셈 · 드리프트가 끝난 뒤 돌아오는 빠르기는 보통 길의 이만큼 배 (2026-12-27에 보통 길만 덜 미끄럽게 바꾸면서 미끄러운 곳은 느낌을 그대로 두려고 나눔)
    ICE_LAG: 0.07,       // 미끄러운 곳에서는 가는 방향이 차 머리를 따라잡는 데 이 시간 × (1/접지력 배율 - 1)만큼 더 걸림 (초)
    ICE_IN: 12,          // 미끄러운 곳에 올라선 뒤 접지력이 빠지는 빠르기 (1/초). 예전에는 GRIP_BACK을 같이 써서 0.5초쯤은 보통 길처럼 잡혔고, 짧은 빙판은 다 지나갈 때까지 안 미끄러웠음
    ICE_DRIFT: 0.65,     // 드리프트 · 끌기 중 접지력 (얼음에서는 드리프트로도 확 꺾이지 않고 크게 밀리며 돎)
    ICE_LOSS: 0.35,       // 옆으로 미끄러질 때 잃는 속도 (얼음에서는 속도가 안 죽고 주르륵 밀림)
    ICE_BRAKE: 0.35,      // 브레이크 힘 (얼음에서는 멈추는 거리가 긺)
    // 차의 크기 (1 = 폭 1.45m). 2026-12-26 정우 "실제 속도는 비슷한데 왜 속도감이 떨어지게 느껴지지", "모두 바꾸는거 어때": 카러플 녹화를 재 보니 같은 200km/h에 1초 동안 차 폭의 48~54배를 달리는데 우리는 21.5배였음.
    //  속도와 코스를 똑같은 배수로 키우는 것과 차 · 카메라만 줄이는 것은 똑같은 게임이 됨 → 코스 · 주행 숫자 · 한 바퀴 시간은 그대로 두고 차를 줄임 (200km/h로 길 폭만큼 가는 시간은 전부터 카러플과 같은 0.7~0.8초).
    //  차 그림 · 카메라(game.js) · 중계(cast.js)도 이 값을 곱함
    SIZE: 0.45,
  };
  // 위 표에서 차의 몸에 달린 길이는 SIZE가 1일 때의 값: 여기서 한꺼번에 줄임. 기우는 시간(초)은 차 크기와 상관없이 같게 (길이가 k배면 중력도 k배, 회전 관성은 k²배)
  for (const k of ['R', 'L', 'WHEEL_X', 'WHEEL_Z', 'TIP_SAG', 'TIP_H', 'TIP_G', 'TRIP_ROLL', 'HOLE_RIM', 'SLIP_NEAR']) P[k] *= P.SIZE;
  P.TIP_I *= P.SIZE * P.SIZE; P.TRIP /= P.SIZE;
  // ---------- 카트 종류 (성능) ----------
  // 차마다 하나를 골라 탐 (c.kt = 번호, c.K = 아래 표의 한 줄).
  // 능력치는 막대 네 개 [최고 속도, 가속, 코너링, 무게] (1~5칸, 다섯 카트 모두 합이 12)로 정하고, 막대 한 칸이 주행 계산의 배율을 STEP만큼 바꿈.
  // 3칸이 '기본'(배율 1 = 카트 종류가 생기기 전의 차). 메인 화면의 '기본 카트만'을 켜면 모두 0번(기본)으로 달림.
  //  v 최고 속도(부스터 · 발판 · 순간 부스터의 최고 속도도 같은 배율)
  //  acc 가속(평소 엔진 힘). 3칸보다 적으면 한 칸에 accDown만큼만 줄어듦 (많으면 acc만큼 늚)
  //  코너링 막대 하나가 다섯 가지를 같이 바꿈: turn 평소 회전, drift 드리프트 회전, drag 미끄러질 때 잃는 속도(−면 덜 잃음),
  //    grip 접지력(드리프트를 놓은 뒤 빨리 바로잡힘), gauge 미끄러지는 동안 게이지가 차는 빠르기
  //  mass 무게: 차끼리 부딪히면 무거울수록 덜 밀리고 상대를 더 세게 밂 (같은 무게면 예전처럼 반씩).
  //    sturdy: 벽 · 지형지물에 박거나 바나나를 밟을 때 잃는 속도의 배율 = 무게^(−STEP.sturdy), sturdyMin ~ sturdyMax 안 (무거우면 덜 잃고, 가벼우면 더 잃음)
  // 손에 느껴지는 차이(출발 · 도는 크기 · 미끄러짐 · 밀림)는 크게, 한 바퀴 시간은 평균이 비슷하게: 시간에 가장 크게 먹는 최고 속도(v)는 칸이 작음
  // 숫자는 tools/ai/balance.js로 스스로 배운 봇이 모든 코스를 달려서 맞춤 (잘하는 운전 · 서툰 운전 · 여럿이 부딪히며 달리기 모두 비슷해지게). 체감 숫자는 tools/kart-balance.js feel
  const STEP = { v: 0.007, accV: 0.006, massV: 0.001, acc: 0.25, accDown: 0.1, turn: 0.08, drift: 0.03, drag: -0.1, grip: 0.1, gauge: 0.03, mass: 0.5, sturdy: 0.7, sturdyMin: 0.6, sturdyMax: 1.2 };
  const TYPES = [
    { name: '기본', short: '기본', color: '#c9ccd8', bars: [3, 3, 3, 3], desc: '모든 능력이 고른 차' },
    { name: '코너링', short: '코너', color: '#4fe3c1', bars: [2, 3, 5, 2], desc: '작게 돌고 덜 미끄러지며, 드리프트로 게이지가 빨리 참' },
    { name: '가속', short: '가속', color: '#ffd23a', bars: [3, 5, 2, 2], desc: '출발이 빠르고, 느려져도 금방 다시 빨라짐' },
    { name: '최고속도', short: '속도', color: '#ff5d6c', bars: [5, 2, 2, 3], desc: '직선에서 가장 빠르지만 크게 돌고 잘 미끄러짐' },
    { name: '몸싸움', short: '몸싸움', color: '#c583ff', bars: [4, 2, 2, 4], desc: '무거워서 잘 안 밀리고 상대를 밀어냄, 벽에 박아도 덜 느려짐' },
  ];
  function applyBars(t) { // 막대 → 배율
    const [b0, b1, b2, b3] = t.bars.map((b) => b - 3);
    return Object.assign(t, { v: (1 + b0 * STEP.v) * (1 + Math.max(0, b1) * STEP.accV + Math.max(0, b3) * STEP.massV), acc: 1 + b1 * (b1 < 0 ? STEP.accDown : STEP.acc), turn: 1 + b2 * STEP.turn, drift: 1 + b2 * STEP.drift, drag: 1 + b2 * STEP.drag, grip: 1 + b2 * STEP.grip, gauge: 1 + b2 * STEP.gauge, mass: Math.max(0.2, 1 + b3 * STEP.mass), sturdy: Math.min(STEP.sturdyMax, Math.max(STEP.sturdyMin, Math.pow(1 + b3 * STEP.mass, -STEP.sturdy))) });
  }
  TYPES.forEach(applyBars);
  const typeOf = (kt) => TYPES[kt | 0] || TYPES[0];
  // 차의 카트 종류를 바꿈 (없는 번호면 기본)
  function setType(c, kt) { c.kt = TYPES[kt | 0] ? kt | 0 : 0; c.K = TYPES[c.kt]; return c; }
  // 플라잉펫: 견인을 받는 동안에만 힘을 더해 줌 (1등으로 달릴 때는 아무 효과 없음). 겉모습은 petview.js
  //  near · far: 1등과 이만큼(m) 벌어지면 펫의 힘이 걸리기 시작 · 가장 셈. v: 더해 주는 최고 속도(m/s), acc: 더해 주는 가속(비율)
  //  sub: 이름 뒤에 붙는 '이/가'. 넷을 섞어 봇 경기를 많이 돌렸을 때 평균 시간이 비슷하게 맞춘 숫자 (tools/tow-check.js)
  const PETS = [
    { name: '부엉이', sub: '가', icon: '🦉', color: '#c9a27a', near: 30, far: 250, v: 1.1, acc: 0.1, desc: '1등과 벌어진 만큼 고르게 끌어 줌' },
    { name: '꿀벌', sub: '이', icon: '🐝', color: '#ffd23a', near: 20, far: 90, v: 0.8, acc: 0.1, desc: '조금만 뒤처져도 바로 끌어 줌. 2 · 3등 다툼에 좋음' },
    { name: '고래', sub: '가', icon: '🐳', color: '#6cc4ff', near: 110, far: 420, v: 1.8, acc: 0.1, desc: '많이 뒤처졌을 때 가장 세게 끌어 줌' },
    { name: '아기 용', sub: '이', icon: '🐲', color: '#7ee08a', near: 30, far: 250, v: 0.8, acc: 0.35, desc: '견인 중에 느려져도 금방 다시 빨라짐' },
  ];
  const petOf = (n) => PETS[n | 0] || PETS[0];
  // 1등과 gap(m)만큼 벌어졌을 때 펫 n과 함께 받는 견인: 최고 속도에 더할 m/s. (0 이하 = 1등이거나 견인을 끔)
  function towV(n, gap) { const q = petOf(n); return clamp((gap - P.TOW_NEAR) / (P.TOW_FAR - P.TOW_NEAR), 0, 1) * P.TOW_V + clamp((gap - q.near) / (q.far - q.near), 0, 1) * q.v; }
  function towAcc(n, gap) { const q = petOf(n); return clamp((gap - P.TOW_NEAR) / (P.TOW_FAR - P.TOW_NEAR), 0, 1) * P.TOW_ACC + clamp((gap - q.near) / (q.far - q.near), 0, 1) * q.acc; }
  // 차 c의 견인을 dt초만큼 바꿈 (화면마다 · 틱마다 한 번). 갑자기 바뀌지 않게 서서히. gap: 1등이 달린 거리 - 내가 달린 거리 (Track.total)
  function tow(c, gap, dt) {
    const k = 1 - Math.exp(-dt * P.TOW_EASE), v = towV(c.pet, gap);
    if (v <= 0 && c.tow < 0.02) { c.tow = 0; c.towA = 0; return; }
    c.tow += (v - c.tow) * k; c.towA += (towAcc(c.pet, gap) - c.towA) * k;
  }
  // 지금 상태(부스터 · 발판 · 순간 부스터)에서의 최고 속도 (슬립스트림 · 견인은 뺌). 검사 도구가 씀
  function topSpeed(c) { const K = c.K || TYPES[0]; return (c.boostT > 0 && c.padT > 0 ? P.VSTACK : c.boostT > 0 || c.padT > 0 ? P.VBOOST : miniV(c)) * K.v; }
  // 부스터 없이 달릴 때의 최고 속도 (순간 부스터가 켜져 있으면 실제로 돈 만큼 c.is 올라감)
  function miniV(c) {
    if (c.nov) return c.ibs > 0 ? NOV.MINI_V : NOV.V; // @초보
    return P.VMAX + (c.ibs > 0 ? (P.IB_V - P.VMAX) * c.is : 0);
  }

  // ---------- 초보모드 @초보< ----------
  // 사람마다 고르는 쉬운 드리프트 (c.nov = 1. 2026-12-29 정우 "그냥 완전히 처음으로 돌린다고 생각하면 될듯"). 드리프트만 맨 처음 것(2026-11-29 ~ 12-22)으로 되돌림:
  // 누르고 있으면 정해진 빠르기로 돌고, 놓으면 차가 저절로 펴지면서 잠깐 빨라짐. 끌기 · 순간 부스터 · 역방향 게이지 같은 기술은 없음.
  // 평소 최고 속도만 조금 낮고(V), 부스터 · 방향키로만 도는 것 · 벽 · 길은 보통 모드와 똑같음. 봇 · 타임어택 · 기술 연습장은 언제나 보통 드리프트.
  // 이 토막(여는 표시 < 부터 닫는 표시 > 까지)과 아래에서 줄 끝에 '@초보'가 붙은 줄은 c.nov가 없으면 아무 일도 안 함 → 타임어택이 주행 계산의 판을 가릴 때(attack.js의 phys) 빼고 셈: 초보모드만 고치면 순위의 기록이 그대로 남음. (tools/novice-check.js가 확인)
  const NOV = {
    W0: 1.75, W1: 1.75, TURN_IN: 14, // 누르고 있을 때 차 머리가 도는 빠르기 (rad/s): 처음, DRIFT_DEEP_T초 뒤까지 더해지는 것 · 그 빠르기로 붙는 정도 (1/초)
    FREE: 0.3,           // 드리프트 버튼만 누르고 방향키를 떼면 이만큼만 돎
    KICK: 0.7,           // 누르는 순간 차 머리가 톡 꺾이는 빠르기 (rad/s)
    MAX_T: 1.15,         // 이보다 오래 누르면 저절로 풀림 (초). 버튼을 뗐다가 다시 눌러야 함
    GRIP0: 3.4, GRIP1: 2.2, GRIP_IN: 12, SLIP_MAX: 1.2, // 누르고 있을 때의 접지력 (처음 → 깊어졌을 때) · 그 값으로 가는 빠르기 (1/초) · 가장 많이 눕는 각 (rad)
    GRIP: 10, BACK: 4, TURN: 1, // 놓은 뒤: 접지력이 이 값으로 이 빠르기(1/초)로 돌아와서 차가 펴짐 · 펴지는 동안 방향키로 도는 빠르기 (rad/s)
    END: 0.25, END_T: 1.6, // 누운 각이 이보다 작아지면(약 14도), 또는 이만큼(초) 지나면 다 펴진 것
    LOSS: 0.85,          // 미끄러지는 동안 잃는 속도 (1초에 이 비율 × sin(누운 각))
    ACC: 15, ENG: 0.5,   // 미끄러지는 동안의 엔진 (m/s²) · 누르고 있을 때는 이만큼만
    GAUGE: 0.8,          // 미끄러지는 동안 게이지가 차는 빠르기 (1초에)
    V: 28.9,             // 평소 최고 속도 (m/s, 화면의 185km/h. 보통은 200): 쉬운 만큼 조금 느리게 해서, 잘하는 사람은 보통 드리프트가 더 빠름. 부스터 · 순간 가속 중의 최고 속도는 안 줄어듦
    MINI_MIN: 0.35, MINI_T: 0.8, MINI_V: 37.5, MINI_ACC: 35, // 순간 가속: 이만큼(초) 넘게 누르고 놓으면, 이만큼(초) 동안 최고 속도가 이만큼(m/s)이 되고 이 가속으로 확 붙음
  };
  function novPop(c, t) { c.ibs = c.miniT = Math.max(c.ibs, t); c.is = c.mk = (NOV.MINI_V - P.VMAX) / (P.IB_V - P.VMAX); c.ev |= 2; } // t초 동안 순간 가속 (약한 순간 부스터로 셈: miniV)
  // 드리프트의 시작과 끝. st: 방향키, vf: 앞으로 가는 속도
  function novSlide(c, inp, st, vf, go, air) {
    const h = P.H, want = go && inp.drift && !air && !c.driftLock;
    if (c.drift) {
      const long = (c.driftT += h) >= NOV.MINI_MIN && !air;
      if (want && c.steer * c.drift < -0.5 && st * c.drift < 0) { // 누른 채 반대로 꺾음: 그쪽 드리프트로 바뀜 (S자)
        if (long) novPop(c, NOV.MINI_T * 0.6);
        c.drift = -c.drift; c.driftT = 0; c.w -= c.drift * NOV.KICK;
      } else {
        if (c.driftT > NOV.MAX_T) c.driftLock = 1;
        if (!want || c.driftLock || vf < P.DRIFT_MIN_V * 0.6) { if (long) novPop(c, NOV.MINI_T); c.dd = c.drift; c.ddT = 0; c.drift = c.driftT = 0; }
      }
    } else if (want && Math.abs(c.steer) > 0.25 && vf > P.DRIFT_MIN_V) { if (!c.dd) c.grip *= NOV.GRIP / P.GRIP; afterDriftOff(c); c.drift = c.steer > 0 ? 1 : -1; c.driftT = 0; c.w -= c.drift * NOV.KICK; }
    if (c.dd && (air || !go || Math.abs(c.slip) < NOV.END || (c.ddT += h) > NOV.END_T)) afterDriftOff(c); // 다 펴짐
    if (c.gauge >= 1 && c.boosters < P.BOOSTERS_MAX) { c.gauge = 0; c.boosters++; c.ev |= 4; }
  }
  // 미끄러지는 동안 차 머리가 도는 빠르기
  function novTurn(c, inp, K, speed) {
    const q = clamp(speed / P.TURN_LOW_V, 0, 1);
    const w = c.drift ? -c.drift * (NOV.W0 + NOV.W1 * c.deep) * K.drift * (NOV.FREE + (1 - NOV.FREE) * Math.max(0, c.steer * c.drift))
      : -c.steer * NOV.TURN * (c.ct > 0 && !inp.brake ? Math.max(1, K.turn) * Math.max(0.75, q) : K.turn * q); // (방금 벽에 앞을 박았으면 느려도 돎)
    return c.w + (w - c.w) * (1 - Math.exp(-NOV.TURN_IN * P.H));
  }
  // 미끄러지는 동안의 접지력. k: 이 길의 접지력 배율 (얼음은 1보다 작음), slide: 누르고 있을 때의 배율
  function novGrip(c, k, slide) { c.grip += c.drift ? ((NOV.GRIP0 + (NOV.GRIP1 - NOV.GRIP0) * c.deep) * slide - c.grip) * (1 - Math.exp(-NOV.GRIP_IN * P.H)) : (NOV.GRIP * k - c.grip) * (1 - Math.exp(-NOV.BACK * (0.4 + 0.6 * Math.min(1, k)) * P.H)); }
  // 게이지 (놓은 뒤에는 접지력이 돌아올 때까지)
  function novGauge(c, sl, sp, k, K) { if (c.drift || c.grip < 0.6 * NOV.GRIP * k) c.gauge = Math.min(1, c.gauge + NOV.GAUGE * K.gauge * Math.min(1, Math.abs(Math.sin(sl)) / 0.3) * Math.min(1, sp / (0.7 * P.VMAX)) * P.H); }
  // ---------- @초보> ----------

  // 깃발 (다른 폰에 알려 주는 상태)
  const F = { DRIFT_L: 1, DRIFT_R: 2, BOOST: 4, BRAKE: 8, GHOST: 16, DONE: 32, MINI: 64, AIR: 128, SPIN: 256, RAIL: 512, FLAT: 1024, FALL: 2048, DRAG: 4096, SHIELD: 8192, SAFE: 16384, EX: 32768 }; // DRAG: 드리프트 버튼을 놓고 미끄러지는 중. SHIELD · SAFE: 아이템전에서 방패를 켠 동안 · 맞은 뒤 한동안 안 맞는 동안 (서버가 붙임). EX: 익시드 중

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const loc = { i: 0, s: 0, d: 0, nx: 0, nz: 0, y: 0 }, lk = { i: 0, s: 0, d: 0, nx: 0, nz: 0 }, gs = { open: true, left: 0, since: 0 }, ps = { h: 1, slam: false, solid: false, next: 0 }, ps2 = { h: 1 };

  // ev: 이번 스텝들에서 일어난 일 (화면 효과 · 소리용, 읽은 쪽이 0으로 지움) — 1 부스터 사용, 4 부스터 획득, 8 착지, 16 점프, 32 부스터 발판, 64 바나나 밟음(c.ban = 몇 번째 바나나), 128 슬립스트림 걸림,
  //     256 웜홀로 옮겨짐, 512 납작해짐(기차 · 셔터), 1024 납작해졌다가(떨어졌다가) 다시 출발하는 자리로 옮겨짐, 2048 낭떠러지에서 떨어지기 시작함,
  //     4096 순간 부스터, 8192 순간 부스터를 누를 때가 열림(반대 방향키로 끊음), 16384 끌기 시작, 32768 순간 부스터를 너무 일찍 누름(놓치지는 않음), 65536 익시드 사용, 131072 익시드를 쓸 수 있을 만큼 참, 262144 익시드 한 개가 다 참 (한 개째 · 두 개째), 524288 드리프트하다 벽에 부딪혀 이번에 모은 게이지를 잃음, 1048576 반대로 끊는 순간의 불꽃(자동 순간 부스터가 붙을 때도), 2097152 역방향 게이지
  function create(x, z, yaw, kt, pet) {
    return setType({ x, z, yaw, pet: PETS[pet | 0] ? pet | 0 : 0, tow: 0, towA: 0, vx: 0, vz: 0, w: 0, steer: 0, grip: P.GRIP, drift: 0, driftT: 0, deep: 0, gauge: 0, boosters: 0, boostT: 0, miniT: 0,
      y: 0, vy: 0, air: 0, airT: 0, snap: 1, pad: 0, padT: 0, inf: 0, driftLock: 0, spinT: 0, banT: 0, ban: -1, slipC: 0, slipT: 0, ly: 0, hi: -1, s: 0, d: 0, slip: 0, hit: 0, ct: 0, ghostT: 0, rail: 0, rs: 0, rd: 0, ev: 0,
      nov: 0, // 초보모드 (1 = 켬) @초보
      flatT: 0, fx: 0, fz: 0, fyaw: 0, fy: 0, fl: -1, fallT: 0, ffl: -1e9, zk: 0, lift: 0, toss: 0, gd: 0, dd: 0, ddT: 0, drag: 0, dragT: 0, dragL: 0,  dh: 0, ht: 0, lb: 0, al: 0, sh: 0, op: 0, mt: 0, pk: 0, sq: 0, pw: 0, sT: 0, turn: 0, owe: 0, pay: 0, raw: 0, low: 0, got: 0, tk: P.TK_MAX, g0: 0, mk: 0, is: 0, flipped: 0, pst: 0, ibArm: 0, ibT: 0, ibW: 0, ibD: 0, qk: 0, cp: 0, rv: 0, aqW: 0, nb: 9, ibP: 0, ibs: 0, ibk: 0, dk: 0, guardT: 0, icy: 0, gk: 1, ex: 0, exOn: 0, exU: 0, exW: 0, hang: 0, edge: -9, edX: 0, edZ: 0, tip: 0, tipX: 0, tipZ: 0, tvX: 0, tvZ: 0, off: 0, offY: 0, lipT: 0, wk: -1, ws: -1 }, kt); // kt: 카트 종류 (없으면 기본). pet: 펫 (없으면 부엉이). tow · towA: 지금 받는 견인 (위의 tow()가 정함. 0이면 견인이 없던 때와 똑같이 달림). flatT: 납작해진 채 남은 시간. (fx, fz, fyaw): 그 뒤 다시 출발할 자리. fallT: 낭떠러지에서 떨어지는 중 남은 시간 (fy, fl: 다시 출발할 자리의 높이 · 갈림길 번호(-1 = 본 코스)). gd: (자동 운전) 셔터 지름길로 갈지 정한 것 (1 감, -1 안 감)
    // dd: 드리프트를 놓은 뒤 미끄러지는 중이면 그 드리프트의 방향(1 오른쪽, -1 왼쪽), ddT: 놓은 지. drag: 지금 끌기 중, dragT: 이번 끌기를 한 시간,
    // dh: 드리프트 버튼을 누르고 있음(0 · 1), mt: 버튼을 누른 뒤 지난 시간, sT: 이번 미끄러짐이 이어진 시간, pk: 이번에 가장 많이 누운 각(rad), sq: 누운 만큼(sin². 속도 손실과 엔진 힘에 씀), pw: 가는 방향이 도는 빠르기 (차 머리의 빠르기는 -w). slip: 누운 각(오른쪽 드리프트가 +)
    // pst: 지난 스텝의 방향키(누른 순간을 찾음).
    // turn: 이번 드리프트로 가는 방향이 돈 각, owe: 그중 보상에서 빼는 각(바로 앞에 반대쪽으로 돈 만큼), pay: 그래서 받는 보상의 몫(0~1), raw · low · got: 이번 드리프트로 모은 게이지(다 받을 때 · 가장 적게 받을 때 · 지금까지 준 것), tk: 곧은 길에서도 다 받을 수 있는 남은 몫, g0: 이번 미끄러짐을 시작할 때의 게이지(벽에 부딪히면 여기로 돌아감), mk · is: 지금 순간 부스터의 세기(0~1. 받은 때의 pay). flipped: 이번 드리프트가 누른 채 방향을 바꾼 것인지.
    // op: 버튼을 놓은 뒤 반대 방향키를 눌렀음(0 · 1). ibArm: 이번 드리프트로 순간 부스터를 받을 수 있음 (길고 깊게 누웠음. 반대 방향키로 끊어야 켜짐), ibW: 부스터가 꺼지면 켜질 것이 있음, ibD: 켜지기까지 남은 시간, qk: 지금 누운 쪽으로 가장 많이 누웠던 각, cp: 반대로 넘기기 바로 앞의 qk(깊이 누웠던 것을 끊는 중), rv: 반대로 넘기는 중이라 일자를 지나면 역방향 게이지를 받을 수 있음(0 · 1), aqW: 발판이 끝나면 자동 순간 부스터가 나감(0 · 1), nb: 부스터가 꺼진 지, ibP: 그 드리프트가 받은 보상의 몫, ibT: 순간 부스터를 누를 때가 열려 있는 남은 시간, ibs: 순간 부스터가 남은 시간.
    // ex: 익시드 게이지(0~EX_MAX, 1이 한 개), exOn: 익시드를 쓰는 중, exU: 이번에 쓸 몫에서 남은 양, exW: 벽에 부딪혀 다시 찰 수 있을 때까지 남은 시간. (복귀로 차를 새로 만들 때는 keepGauge로 옮김)
    // 길 가장자리(벽 없는 쪽. edgeStep): hang 0 = 네 바퀴 다 길 위, 1 = 바깥 바퀴가 나감(안 떨어짐), 2 = 무게중심까지 나가서 넘어가는 중, 3 = 바퀴가 하나도 안 닿음. edge: 무게중심이 길 끝에서 나간 거리(m, 안이면 -. 1m 넘게 안이거나 그쪽이 벽이면 -9),
    // (edX, edZ): 그 자리의 길 바깥 방향. tip: 바깥으로 기운 각(라디안, TIP_MAX가 되면 떨어짐), (tipX, tipZ): 기운 쪽과 각을 함께 담은 화살표, (tvX, tvZ): 그 빠르기.
    // off: 가장자리에서 (점프가 아니라) 굴러 나가 날고 있음, offY: 그때 길 끝의 높이. lipT: 방금까지 걸쳐 있었음 (남은 시간).
    // (wk, ws): 마지막으로 그 위에 있던 길(-1 = 본 코스, 아니면 갈림길 번호)과 그 길 위의 자리 → 떨어지면 거기서 조금 뒤에서 다시 출발 (wayMark). ws -1 = 아직 없음
    // ibk, dk: (자동 운전) 이번에 순간 부스터 · 끌기를 할지 정한 것 (1 함, -1 안 함)
  }
  // 복귀: 새로 만든 차 n에 앞의 차 c의 부스터 · 게이지를 옮김
  function keepGauge(n, c) { n.gauge = c.gauge; n.boosters = c.boosters; n.ex = c.ex; return n; }
  // 복귀한 차: c가 있던 자리에서 가장 가까운 길 가운데 쪽에, 정면을 보고 멈춘 새 차 (버튼 '복귀'. 주행 화면과 타임어택의 다시 달리기가 같이 씀)
  const cb = {};
  // m(markRoad가 적어 둔 자리)을 주면 거기로: 지금 자리에서 가장 가까운 본 코스로 보내면, 지름길 안이나 벽을 넘는 중에 눌러서 앞쪽 길로 건너뛸 수 있음 (타임어택)
  function comeback(c, T, m) {
    let p, onLink, hi = c.hi;
    if (m) {
      const L = m.k >= 0 ? T.links[m.k] : null; hi = m.hi;
      if (L) { const at = Track.gapBack(L, m.s); for (let b = 0; b <= 40; b += 2) { const k = Math.max(0, Math.min(L.N - 1, Math.round((at - b) / L.ds))); p = { x: L.xs[k], z: L.zs[k], yaw: Math.atan2(L.tx[k], L.tz[k]), y: L.ys[k] }; if (!T.islands.length || Track.islandDist(T, p.x, p.z, p.y) >= 2.2) break; } onLink = true; }
      else { const rh = Math.max(0, T.hw[hi] - 2.5); p = Track.freeAt(T, Track.gapBack(T, m.s), clamp(m.d, -rh, rh) * 0.5); onLink = !!T.ledge; }
    } else {
      const rh = Math.max(0, T.hw[c.hi >= 0 ? c.hi : 0] - 2.5);
      p = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d, clamp(c.d, -rh, rh) * 0.5); onLink = (!!p.link && T.layered) || !!T.ledge;
      Track.progress(T, c.x, c.z, c.ly, c.s, c.d, cb);
      if (cb.k >= 0) { // 위아래로 겹친 코스의 갈림길 위: 그 갈림길 가운데로 (가장 가까운 본 코스 자리는 다리 위 같은 엉뚱한 곳)
        const L = T.links[cb.k], k = Math.min(L.N - 1, Math.round(cb.ls / L.ds));
        p = { x: L.xs[k], z: L.zs[k], yaw: Math.atan2(L.tx[k], L.tz[k]), y: L.ys[k] }; onLink = true;
      }
    }
    const n = keepGauge(create(p.x, p.z, p.yaw, c.kt, c.pet), c); n.hi = hi; n.ghostT = 1.5; n.y = p.y;
    if (onLink) { n.snap = 0; n.ly = p.y; } // (층을 그대로 둠: 다리 밑에서 복귀해도 다리 위로 안 올라감)
    if (m) { Track.locate(T, p.x, p.z, null, 0, cb, p.y); n.hi = cb.i; n.s = cb.s; n.d = cb.d; } // (적어 둔 자리에서 더 뒤로 옮겼을 수 있음: 다음 스텝이 발판 · 컨베이어를 새 자리에서 찾게)
    return n;
  }
  // 바퀴가 길에 닿아 달리는 중이면 그 자리를 m에 적음 { k: 갈림길 번호(본 코스는 -1), s, d, hi }. 떠 있거나 · 떨어지거나 · 실려 가거나 · 길 밖 · 막다른 길이면 적어 둔 것을 그대로 둠
  function markRoad(c, T, m) {
    if (c.hi < 0 || c.air || c.rail || c.fallT > 0 || c.flatT > 0) return;
    if (Math.abs(c.d) <= (c.d > 0 ? T.hl : T.hr)[c.hi] + 0.5 && Track.sameLevel(T, c.s, c.ly)) { if (!(T.belt && T.belt[c.hi]) && !(T.rail && T.rail[c.hi])) { m.k = -1; m.s = c.s; m.d = c.d; m.hi = c.hi; } return; }
    const k = T.links.length ? Track.linkAt(T, c.x, c.z, cb, 0, c.ly) : -1; if (k >= 0) { if (!T.links[k].dead) { m.k = k; m.s = cb.s; m.d = 0; m.hi = c.hi; } return; }
    const room = Track.roomAt(T, c.x, c.z, c.ly); if (room <= 0 && T.links.length && Track.linkAt(T, c.x, c.z, cb, 0.5, c.ly) >= 0) return; // (지름길 끝을 막 넘어 기우는 중: 달리던 지름길 그대로)
    if (room > -0.5 && Track.sameLevel(T, c.s, c.ly)) { // 길 옆의 넓은 마당 (그 끝에 걸쳐 있어도): 가장 가까운 본 코스 자리로 (마당을 가로질러 앞쪽이나 엉뚱한 길에 가까워졌으면 안 적음)
      const go = c.s - mainS(T, m.k, m.s), a = go - T.len * Math.round(go / T.len); if (m.s < 0 || (a < 30 && a > -60)) { m.k = -1; m.s = c.s; m.d = c.d; m.hi = c.hi; }
    }
  }
  // 갈림길 k의 s가 본 코스로 치면 어디쯤인지 (갈라진 곳 ~ 다시 만나는 곳을 비례로). k가 -1이면 그대로
  function mainS(T, k, s) { const L = k < 0 ? null : T.links[k]; return L ? L.sA + (((L.sB - L.sA) % T.len + T.len) % T.len) * s / L.len : s; }
  // hold: 그 자리에 섬 (브레이크와 달리, 서고 나서 뒤로 가지 않음). 봇이 건널목 · 닫힌 셔터 앞에서 기다릴 때 씀
  function newInput() { return { steer: 0, drift: false, boost: false, brake: false, go: false, hold: false, exceed: false, stock: false }; } // boost · exceed: 누른 순간 한 번 (step이 읽고 끔). stock: 그 boost가 큰 부스터 버튼에서 온 것 (모아 둔 부스터부터 씀. 안 적으면 예전처럼 순간 부스터부터: 봇 · 예전 기록 · 작은 순간 부스터 버튼)

  // 한 스텝(1/120초) 진행. inp.boost는 '눌렀음' 신호라서 여기서 꺼 줌.
  // 자동 이동 구간(레일): 차를 그 길(C: 본 코스 또는 레일 지름길)의 중심선에 붙여서 정해진 속도로 실어 나름. 조작 · 벽 · 충돌 없음.
  // c.rail: 0 = 아님, 1 = 본 코스의 레일, 2 + k = k번 지름길(레일). c.rs: 그 길 위의 거리, c.rd: 가운데에서 벗어난 거리(곧 0이 됨)
  function railStep(c, inp, T, C) {
    const h = P.H, N = C.N, main = C === T;
    c.drift = 0; c.driftT = 0; c.deep = 0; c.steer = 0; c.slip = 0; c.spinT = 0; c.grip = P.GRIP; c.pad = 0; c.air = 0; c.vy = 0; c.hit *= 0.9; inp.boost = false; afterDriftOff(c); if (c.hang || c.tip) edgeOff(c);
    if (c.ibs > 0) c.ibs -= h;
    if (c.banT > 0) c.banT -= h; if (c.slipT > 0) c.slipT -= h;
    if (c.boostT > 0) c.boostT -= h; if (c.padT > 0) c.padT -= h; if (c.miniT > 0) c.miniT -= h; if (c.ghostT > 0) c.ghostT -= h;
    let v = Math.hypot(c.vx, c.vz);
    v += clamp((inp.go ? P.RAIL_V : 0) - v, -P.RAIL_ACC * h, P.RAIL_ACC * h);
    let s = c.rs + v * h;
    if (main) { if (s >= T.len) s -= T.len; } else if (s >= C.len - 0.01) { s = C.len - 0.01; c.rail = 0; } // 레일 지름길의 끝: 내려서 다시 직접 운전
    const u = s / C.ds, i = Math.min(Math.floor(u), main ? N - 1 : N - 2), j = main ? (i + 1) % N : i + 1, t = u - i;
    c.rd *= Math.exp(-5 * h); // 가운데로 끌려감
    let tx = C.tx[i] + (C.tx[j] - C.tx[i]) * t, tz = C.tz[i] + (C.tz[j] - C.tz[i]) * t; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    c.x = C.xs[i] + (C.xs[j] - C.xs[i]) * t + (C.nx[i] + (C.nx[j] - C.nx[i]) * t) * c.rd;
    c.z = C.zs[i] + (C.zs[j] - C.zs[i]) * t + (C.nz[i] + (C.nz[j] - C.nz[i]) * t) * c.rd;
    const turn = wrap(Math.atan2(tx, tz) - c.yaw) * (1 - Math.exp(-14 * h));
    c.yaw += turn; c.w = turn / h;
    c.vx = tx * v; c.vz = tz * v;
    c.y = C.ys[i] + (C.ys[j] - C.ys[i]) * t; c.ly = c.y; c.rs = s;
    if (main) { c.hi = i; c.s = s; c.d = c.rd; }
    else { Track.where(T, c.x, c.z, c.hi, loc, c.y); c.hi = loc.i; c.s = loc.s; c.d = loc.d; }
  }

  // 컨베이어(자동 이동 구간): 가만히 있어도 정해진 속도로 실려 감. 레일과 달리 방향키로 좌우 자리를 옮겨서 발판을 골라 밟을 수 있음.
  // 브레이크 · 드리프트 · 부스터 버튼은 안 먹고(부스터는 그대로 남음), 가장자리에서 떨어지지 않고, 차끼리도 지나감
  function beltStep(c, inp, T, B) {
    const h = P.H, N = T.N;
    c.drift = 0; c.driftT = 0; c.deep = 0; c.slip = 0; c.spinT = 0; c.grip = P.GRIP; c.air = 0; c.vy = 0; c.hit *= 0.9; inp.boost = false; afterDriftOff(c); if (c.hang || c.tip) edgeOff(c);
    if (c.ibs > 0) c.ibs -= h;
    if (c.banT > 0) c.banT -= h; if (c.slipT > 0) c.slipT -= h;
    if (c.boostT > 0) c.boostT -= h; if (c.padT > 0) c.padT -= h; if (c.miniT > 0) c.miniT -= h; if (c.ghostT > 0) c.ghostT -= h;
    const st = inp.go ? clamp(inp.steer, -1, 1) : 0; c.steer += clamp(st - c.steer, -P.STEER_IN * h, P.STEER_IN * h);
    let v = Math.max(0, c.vx * T.tx[c.hi] + c.vz * T.tz[c.hi]);
    const fast = B.pad || Math.max(P.BELT_PAD, B.v), acc = B.acc || P.RAIL_ACC, top = inp.go ? (c.padT > 0 || c.boostT > 0 ? fast : B.v) : 0;
    v += clamp(top - v, -(B.acc || acc * (v > B.v ? 0.5 : 1)) * h, acc * h);
    let s = c.rs + v * h; if (s >= T.len) s -= T.len;
    const u = s / T.ds, i = Math.min(Math.floor(u), N - 1), j = (i + 1) % N, t = u - i, side = -c.steer * (B.side || P.BELT_SIDE) * Math.min(1, v / 10); // (화면 오른쪽 = d가 작아지는 쪽)
    const hl = T.hl[i] + (T.hl[j] - T.hl[i]) * t - P.BELT_EDGE, hr = T.hr[i] + (T.hr[j] - T.hr[i]) * t - P.BELT_EDGE, d1 = c.rd + side * h, d2 = clamp(d1, -Math.max(0, hr), Math.max(0, hl)), was = c.rd, sm = Math.max(12, (B.side || 0) * 1.2) * h;
    c.rd = Math.abs(d2 - was) > sm ? was + Math.sign(d2 - was) * sm : d2; // (넓은 길에서 비스듬히 올라섰을 때: 순간이동 없이 안쪽으로 모임)
    const vd = (c.rd - was) / h;
    let tx = T.tx[i] + (T.tx[j] - T.tx[i]) * t, tz = T.tz[i] + (T.tz[j] - T.tz[i]) * t; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    c.x = T.xs[i] + (T.xs[j] - T.xs[i]) * t + (T.nx[i] + (T.nx[j] - T.nx[i]) * t) * c.rd;
    c.z = T.zs[i] + (T.zs[j] - T.zs[i]) * t + (T.nz[i] + (T.nz[j] - T.nz[i]) * t) * c.rd;
    c.vx = tx * v + tz * vd; c.vz = tz * v - tx * vd; // (옆 = (tz, -tx))
    const turn = wrap(Math.atan2(c.vx, c.vz) - c.yaw) * (1 - Math.exp(-12 * h)); c.yaw += turn; c.w = turn / h;
    c.y = T.ys[i] + (T.ys[j] - T.ys[i]) * t; c.ly = c.y; c.rs = s; c.hi = i; c.s = s; c.d = c.rd;
    let on = 0; for (let k = 0; k < T.pads.length; k++) { const q = T.pads[k]; if (!q.link && Math.abs(s - q.s) < q.len * 0.5 && Math.abs(c.rd - q.d) < q.w * 0.5) { on = 1; break; } }
    if (on && !c.pad && inp.go) { const k = Math.max(1, Math.min(fast, v + P.PAD_KICK) / Math.max(1, v)); c.vx *= k; c.vz *= k; c.padT = P.PAD_T; c.ev |= 32; }
    c.pad = on;
  }

  // 벽 후보: 원이 그 길 밖으로 나간 거리 o와 벽의 바깥쪽 방향 (x, z). 가장 가까운 것 둘만 남김
  const W = { o1: 1e9, x1: 0, z1: 0, a1: null, o2: 1e9, x2: 0, z2: 0, op: 1e9 }; // op: 벽이 없는 가장자리(낭떠러지) 가운데 가장 가까운 것까지 나간 거리
  let guard = false; // 지금 계산하는 차가 아이템에 맞아 도는 중 (spinOut의 guard)
  function addWall(o, x, z, A) { // A: 다각형 광장의 벽이면 그 광장 (W.a1 = 가장 가까운 벽의 것)
    if (o < W.o1) { W.o2 = W.o1; W.x2 = W.x1; W.z2 = W.z1; W.o1 = o; W.x1 = x; W.z1 = z; W.a1 = A || null; }
    else if (o < W.o2) { W.o2 = o; W.x2 = x; W.z2 = z; }
  }
  // 길 C(본 코스 또는 지름길)의 옆 벽. o = Track.locate가 찾은 자리.
  // 폭이 바뀌는 구간에서는 두 점 사이를 이어서 그 자리의 폭을 구하고, 벽이 비스듬한 만큼 벽의 방향도 기울임
  // (점마다의 폭을 그대로 쓰면 벽이 1m마다 계단처럼 끊겨서, 벽을 따라 달리는 차를 옆으로 툭툭 옮김)
  function edgeWall(C, o) {
    const A = o.d > 0 ? C.hl : C.hr, i = o.i, j = i + 1 < C.N ? i + 1 : (C.open ? i : 0);
    const t = clamp(o.s / C.ds - i, 0, 1), half = A[i] + (A[j] - A[i]) * t, sl = (A[j] - A[i]) / C.ds, sg = o.d > 0 ? 1 : -1;
    let ov = Math.abs(o.d) - (half - P.R), nx = o.nx * sg, nz = o.nz * sg;
    if (sl) { const kk = 1 / Math.hypot(1, sl); nx = (nx + sl * o.nz) * kk; nz = (nz - sl * o.nx) * kk; ov *= kk; } // (길의 진행 방향 = (-o.nz, o.nx))
    if (!guard && C.cl && (C.cl[i] & (sg > 0 ? 1 : 2))) { ov -= Track.RIM; if (ov < W.op) W.op = ov; return; } // 낭떠러지: 그쪽에는 벽이 없음 (guard: 아이템에 맞아 도는 동안은 벽이 있는 셈)
    addWall(ov, nx, nz);
  }

  // 웜홀: 들어서면 나오는 곳으로 바로 옮겨짐 (빠르기 · 길에서의 좌우 자리는 그대로, 방향은 나오는 길에 맞춰 돌림)
  function warpGo(c, T) {
    const w = T.warp, s = w.s1 + 4, i = ((Math.round(s / T.ds) % T.N) + T.N) % T.N, lim = Math.max(0, T.hw[i] - 1.4);
    const p = Track.posAt(T, s, clamp(c.d, -lim, lim)), dy = wrap(p.yaw - Math.atan2(T.tx[c.hi], T.tz[c.hi]));
    const sp = Math.hypot(c.vx, c.vz), h = Math.atan2(c.vx, c.vz) + dy;
    c.x = p.x; c.z = p.z; c.yaw += dy; c.vx = Math.sin(h) * sp; c.vz = Math.cos(h) * sp;
    c.y = p.y; c.ly = p.y; c.vy = 0; c.air = 0; c.hi = i; c.s = s; c.d = clamp(c.d, -lim, lim); c.ev |= 256;
  }
  // 납작해짐: 그 자리에 멈춰 있다가(FLAT_T), (x, z)에서 yaw를 보고 다시 출발. 그동안은 다른 차와 부딪히지 않음
  function squash(c, x, z, yaw) {
    c.flatT = P.FLAT_T; c.fx = x; c.fz = z; c.fyaw = yaw; c.ghostT = P.FLAT_GHOST; c.ev |= 512;
    c.vx = 0; c.vz = 0; c.w = 0; c.vy = 0; c.air = 0; c.drift = 0; c.driftT = 0; c.deep = 0; c.slip = 0; c.steer = 0; c.boostT = 0; c.padT = 0; c.miniT = 0; c.spinT = 0; c.rail = 0; c.ibs = 0; afterDriftOff(c); edgeOff(c);
  }
  // 굽이인가 (0 곧은 길 ~ 1 굽이): 20m 뒤 ~ 45m 앞의 길이 지금 자리의 길과 얼마나 벌어지는지 (12도까지 0, 26도면 1). 갈림길은 그 길의 모양으로. 길 밖(마당 · 광장)은 0. 길마다 한 번만 셈
  function bends(C, open) {
    const N = C.N, b = Math.ceil(P.BEND_BACK / C.ds), f = Math.ceil(P.BEND_AHEAD / C.ds), B = C.bend = new Float32Array(N);
    for (let i = 0; i < N; i++) { let m = 1; for (let k = -b; k <= f; k++) { const j = open ? clamp(i + k, 0, N - 1) : ((i + k) % N + N) % N; m = Math.min(m, C.tx[i] * C.tx[j] + C.tz[i] * C.tz[j]); } B[i] = clamp((P.BEND0 - m) / (P.BEND0 - P.BEND1), 0, 1); }
    return B;
  }
  function bend(T, c) {
    if (c.hi >= 0 && c.d > -T.hr[c.hi] - 2 && c.d < T.hl[c.hi] + 2 && !(T.layered && !Track.sameLevel(T, c.s, c.ly))) return (T.bend || bends(T, T.p2p))[c.hi];
    const k = T.links.length ? Track.linkAt(T, c.x, c.z, lk, 2, c.ly) : -1; if (k < 0) return T.drill ? 1 : 0; // (기술 연습장의 넓은 마당에서는 어디서 돌아도 굽이로 침)
    const L = T.links[k]; return (L.bend || bends(L, true))[lk.i];
  }
  // 드리프트를 새로 시작함: 돈 각을 처음부터 셈. 방금 반대쪽으로 돌았으면 그만큼(owe) 더 돌아야 함: 왔다 갔다 하기만 하면 0
  function payNew(c) { c.owe = clamp(-c.turn * c.drift, 0, P.PAY_BACK); c.turn = 0; c.pay = 0; c.raw = 0; c.low = 0; c.got = 0; }
  // 드리프트를 놓은 뒤의 상태(끌기 · 순간 부스터 때)를 지움
  // 벽 · 지형지물에 vn(m/s)의 빠르기로 부딪힘. 미끄러지는 중이었으면 게이지가 이번 드리프트를 시작한 때(c.g0)로 돌아감
  function bump(c, vn) {
    if (vn > c.hit) c.hit = vn;
    if (c.nov) return; // (벽에 박아도 게이지를 안 잃음) @초보
    if ((c.drift || c.dd) && vn > P.WALL_LOSE && c.gauge > c.g0) { c.gauge = c.g0; c.raw = c.low = c.got = 0; c.ev |= 524288; }
  }
  // 반대쪽 드리프트로 끊었는지: 드리프트 버튼을 놓는 순간(또는 그 전에 차가 다 섰을 때) 봄. q: 새 쪽으로 누운 각 (-면 아직 앞 드리프트 쪽)
  function cutOff(c, q) {
    if (c.cp >= P.AQ_PK && c.mt >= P.CUT_T && q < P.CUT_NEW) {
      if (c.cp >= P.CUT_PK) { c.ibW = 1; c.ibT = 0; c.ibD = P.IB_D; c.ibP = 1; if (!(c.boostT > 0)) c.ev |= 1048576; }
      if (c.mt >= P.AQ_T && q > -P.AQ_B && q < P.AQ_N && c.nb > P.AQ_OFF && !(c.ibs > 0)) { if (c.padT > 0) c.aqW = 1; else autoIb(c); } // (발판 위에서 끊었으면 발판이 끝난 뒤에: 가이드 영상의 '커팅하면서 부스터존을 타면 순부가 두 개')
    }
    c.cp = 0;
  }
  function autoIb(c) { c.aqW = 0; c.ibs = c.miniT = P.AQ_S; c.is = c.mk = P.AQ_P; c.ev |= 1048576; } // 자동 순간 부스터
  function afterDriftOff(c) { c.dh = 0; c.pw = 0; c.dd = 0; c.ddT = 0; c.drag = 0; c.dragT = 0; c.dragL = 0; c.ibArm = 0; c.ibT = c.ibW = c.ibD = c.qk = c.cp = c.rv = 0; }
  function edgeOff(c) { c.hang = 0; c.edge = -9; c.tip = c.tipX = c.tipZ = c.tvX = c.tvZ = 0; c.off = 0; c.lipT = 0; } // 길 가장자리에 걸친 상태를 지움
  function flatStep(c, inp, T) {
    inp.boost = false; c.hit *= 0.9; c.vx = 0; c.vz = 0; c.w = 0;
    c.flatT -= P.H; if (c.flatT > 0) return;
    c.flatT = 0; c.x = c.fx; c.z = c.fz; c.yaw = c.fyaw; c.grip = P.GRIP; c.ghostT = P.FLAT_GHOST; c.snap = 1; c.ev |= 1024;
    if (c.hi >= 0) { Track.locate(T, c.x, c.z, c.hi, 40, loc); c.hi = loc.i; c.s = loc.s; c.d = loc.d; } // (네거리가 있는 코스: 달리던 구간을 그대로 이어 감)
  }
  // ---- 낭떠러지 (코스의 cliffs: 벽이 없는 가장자리) ----
  // (x, z)에서 내 층의 길(본 코스 · 갈림길 · 광장) 가장자리까지의 거리를 ed.e에 담음 (안이면 -, 밖이면 +. 여러 길 안이면 가장 넉넉한 쪽), ed.nx · nz: 그 자리의 길 바깥 방향, ed.open: 그쪽이 벽 없는 쪽인지.
  // 길 밖이고 가장 가까운 가장자리가 벽 없는 쪽이면 true: 그때 fo에 그 길(k: -1 = 본 코스, 아니면 갈림길 번호)과 그 길 위의 자리 s, 그 자리의 길 높이 y. (벽이 있는 쪽으로 나간 것은 벽이 밀어 넣으므로 아님)
  // far: 안쪽으로 이만큼 들어와 있으면 더 안 봄 (거의 모든 스텝이 여기서 끝남)
  const pn = { nx: 0, nz: 0, e: 0 };
  const fo = { k: -1, s: 0, y: 0 }, lc = { i: 0, s: 0, d: 0, nx: 0, nz: 0 }, ed = { e: -9, nx: 0, nz: 0, open: false };
  let eKey = 0, eIn = 0, inX = 0, inZ = 0, inOpen = false, eOff = null; // eKey: 밖에서 가장 가까운 길까지, eIn: 안에서 가장 넉넉한 길의 가장자리까지
  const offLevel = (y) => eOff !== null && Math.abs(y - eOff) > 2 * P.EDGE_LIP; // eOff: 가장자리에서 굴러 나가 날고 있으면 그때 길 끝의 높이. 그보다 뚜렷이 높거나 낮은 다른 길은 없는 셈 침 (높은 길 옆면에 박거나 아래 길로 뛰어내려 질러가지 않게: 그대로 떨어짐)
  function edgeSee(C, o, k) {
    if (eOff !== null && offLevel(Track.yAt(C, o.s))) return;
    const gp = Track.inGap(C, o.i, o.s), sg = o.d > 0 ? 1 : -1, rim = Track.rimAt(C, o), open = rim > 0; let ov = Math.abs(o.d) - Track.halfAt(C, o) - rim, ex = o.nx * sg, ez = o.nz * sg; // (벽 없는 쪽의 끝 = 눈에 보이는 연석의 바깥 끝)
    if (open && !gp && ov > -WHEEL) { // 폭이 변하는 자리: 길 끝이 비스듬함 → 그 선까지의 거리와, 그 선에 곧은 방향 (가운데 선의 옆 방향으로 치면 비스듬히 나가는 차가 천천히 나가는 것으로 보임)
      const A = sg > 0 ? C.hl : C.hr, j = o.i + 1 < C.N ? o.i + 1 : (C.open ? o.i : 0), m = (A[j] - A[o.i]) / C.ds;
      if (Math.abs(m) > 0.1) { const q = 1 / Math.sqrt(1 + m * m); ov *= q; ex = (o.nx * sg + o.nz * m) * q; ez = (o.nz * sg - o.nx * m) * q; }
    }
    if (ov <= 0 && !gp) { if (-ov > eIn) { eIn = -ov; inX = ex; inZ = ez; inOpen = open; } return; } // (끊긴 길 위는 길 밖)
    const key = gp && ov <= 0 ? Math.min(ov, -1) : ov; if (key >= eKey) return; // (끊긴 자리의 옆 멀리는 그냥 길 밖: 그 거리로 견줌)
    eKey = key; ed.open = gp || open; ed.gap = gp; fo.k = k; fo.s = o.s; fo.y = Track.yAt(C, o.s); ed.e = ov; ed.nx = ex; ed.nz = ez;
    if (gp) { // 끊긴 곳: 가까운 쪽 길 끝까지 (길의 진행 방향 = (-nz, nx))
      let a = 1e9, dir = 1; for (const g of C.gaps) for (let w = C.open ? 0 : -1; w <= (C.open ? 0 : 1); w++) { const u = o.s + w * C.len, p = u - g.a, q = g.b - u; if (p < -1 || q < -1) continue; if (p <= q) { a = Math.max(p, 0); dir = 1; } else { a = Math.max(q, 0); dir = -1; } }
      const side = Math.max(0, ov), e = Math.hypot(a, side); ed.e = e;
      if (e > 1e-6) { ed.nx = (-o.nz * dir * a + o.nx * sg * side) / e; ed.nz = (o.nx * dir * a + o.nz * sg * side) / e; } else { ed.nx = -o.nz * dir; ed.nz = o.nx * dir; }
    }
  }
  const edgeIn = () => { ed.gap = false; ed.e = -eIn; ed.nx = inX; ed.nz = inZ; ed.open = inOpen; return false; };
  function edgeAt(T, x, z, hint, ly, far) {
    const lay = T.layered; eKey = 1e9; eIn = -1; ed.e = 1e9; ed.open = false;
    Track.locate(T, x, z, hint, 12, lc);
    if (!(lay && !Track.sameLevel(T, lc.s, ly))) { edgeSee(T, lc, -1); if (eIn >= far) return edgeIn(); }
    for (let k = 0; k < T.links.length; k++) {
      const L = T.links[k]; if (L.rail) continue;
      Track.locate(L, x, z, null, 0, lk);
      if (lk.end || (lay && !Track.sameLevel(L, lk.s, ly))) continue;
      edgeSee(L, lk, k); if (eIn >= far) return edgeIn();
    }
    for (let k = 0; k < T.plazas.length; k++) { const pl = T.plazas[k]; if ((lay && Math.abs(pl.y - ly) > Track.LAYER) || offLevel(pl.y)) continue; const r = pl.r - Math.hypot(x - pl.x, z - pl.z); if (r >= 0 && r > eIn) { eIn = r; inOpen = false; } }
    for (let k = 0; k < T.areas.length; k++) { const A = T.areas[k]; if (Track.nearPoly(A, x, z, 0) && !(lay && Math.abs((A.C ? Track.stripY(A, x, z) : A.y) - ly) > Track.LAYER) && !(eOff !== null && offLevel(A.C ? Track.stripY(A, x, z) : A.y))) { const r = -Track.polyDist(A, x, z, pn); if (r >= 0 && r > eIn) { eIn = r; inOpen = false; } } }
    return eIn >= 0 ? edgeIn() : ed.open;
  }
  // 길 가장자리에 걸친 차 (벽 없는 쪽). q: 상태를 담는 것(내 차 c, 또는 화면에서 다른 차의 기울기만 볼 때는 아무 객체), (x, z, sy, cy): 자리와 앞 방향, fly: 공중, h: 지난 시간(초), u: 길 바깥으로 나가는 빠르기 (m/s). 돌려주는 값 = q.hang (create의 설명)
  //  무게중심이 나가 있는 동안은 길 끝을 축으로 넘어가는 물체의 식 그대로: 각가속도 = 중력 × 무게중심이 축에서 나간 거리 ÷ (회전 관성 ÷ 무게 + 축까지의 거리²)
  //  밑바닥이 길 끝에 걸려 줄어드는 바깥쪽 빠르기(q.trip, m/s)만큼 더 빨리 넘어감
  const WHEEL = Math.hypot(P.WHEEL_X, P.WHEEL_Z);
  function edgeStep(q, T, x, z, sy, cy, hint, ly, fly, h, u) {
    q.trip = 0; let hang = 0, sag = 0, near = false; eOff = q.off ? q.offY : null; if (guard) ed.e = -9; else edgeAt(T, x, z, hint, ly, WHEEL + Track.RIM);
    const e = ed.e, nx = ed.nx, nz = ed.nz, out = e > 0; q.edge = -9;
    if (e > -WHEEL && e < 1e8 && (ed.open || (out && q.lipT > 0))) { // (lipT: 걸친 채 벽이 다시 시작되는 자리에 옴. 벽이 밀어 넣는 동안에도 아직 길 밖이면 그대로 걸쳐 있는 것)
      const a = nx * cy - nz * sy, b = nx * sy + nz * cy, reach = Math.abs(a) * P.WHEEL_X + Math.abs(b) * P.WHEEL_Z; // 길 바깥 방향으로 가장 멀리 나간 바퀴까지 (차의 옆 = (cy, -sy))
      q.edge = e; q.edX = nx; q.edZ = nz; near = true;
      if (out) hang = e < reach ? 2 : 3;
      else if (e > -reach) { // 바깥 바퀴 자리에 정말 길이 없는지 (다른 길이 이어져 있을 수 있음)
        const wx = (a > 0 ? 1 : -1) * P.WHEEL_X, wz = (b > 0 ? 1 : -1) * P.WHEEL_Z;
        if (edgeAt(T, x + cy * wx + sy * wz, z - sy * wx + cy * wz, hint, ly, 0)) { hang = 1; sag = P.TIP_SAG / (reach - e) * Math.min(1, (e + reach) / (0.25 * P.SIZE)); }
      }
    }
    if (near || (ed.open && !out && e > -WHEEL - Track.RIM)) q.lipT = 0.3; else if (q.lipT > 0) q.lipT -= h; // (연석 위부터: 벽이 다시 시작되거나 보호 시간이 켜지면 차 옆이 이미 벽 자리에 닿아 있음)
    q.hang = hang; if (!near && !q.tip && !(q.lipT > 0)) { eOff = null; return 0; } // (거의 모든 스텝이 여기서 끝남)
    if (fly ? q.off : hang === 3) { if (q.tip) { q.tipX += q.tvX * h; q.tipZ += q.tvZ * h; } } // 굴러 나가 떠 있음: 돌던 대로 계속 돎
    else if (hang === 2 && !fly) {
      const t = q.tipX * nx + q.tipZ * nz, v = q.tvX * nx + q.tvZ * nz, H = P.TIP_H, k = Math.exp(-P.TIP_BACK * h); // t: 바깥으로 기운 각. 길 끝을 따라가는 쪽으로 기운 것(k)은 바로 섬
      if (u > P.TRIP_U) q.trip = (u - P.TRIP_U) * (1 - Math.exp(-P.TRIP * (ed.gap ? clamp((P.TRIP_MAX - u) / 8, 0, 1) : 1) * h));
      const w = Math.min(Math.max(v, P.TIP_W), v + q.trip * P.TRIP_ROLL * H / (P.TIP_I + H * H + e * e)) + P.TIP_G * (T.grav || 1) * (e * Math.cos(t) + H * Math.sin(t)) / (P.TIP_I + H * H + e * e) * h, n = t + w * h;
      q.tipX = nx * n + (q.tipX - nx * t) * k; q.tipZ = nz * n + (q.tipZ - nz * t) * k; q.tvX = nx * w + (q.tvX - nx * v) * k; q.tvZ = nz * w + (q.tvZ - nz * v) * k;
    } else if (q.tip || sag) { // 무게중심이 길 위: 걸친 만큼만 기운 자리로 돌아감. 점프해서 뜬 동안은 바로 섬 (기운 채 점프대를 떠나도 뒤집혀 내려앉지 않게)
      if (fly) sag = 0; const B = sag > q.tip ? P.TIP_DROP : P.TIP_BACK; const k = Math.exp(-B * h), X = nx * sag, Z = nz * sag, a = q.tipX - X, b = q.tipZ - Z, ca = (q.tvX + B * a) * h, cb = (q.tvZ + B * b) * h; // (용수철을 식 그대로 풂: 화면이 느린 폰에서 한 칸이 길어도 안 떨림)
      q.tipX = X + (a + ca) * k; q.tipZ = Z + (b + cb) * k; q.tvX = (q.tvX - B * ca) * k; q.tvZ = (q.tvZ - B * cb) * k;
      if (!sag && Math.abs(q.tipX) + Math.abs(q.tipZ) + Math.abs(q.tvX) + Math.abs(q.tvZ) < 0.004) q.tipX = q.tipZ = q.tvX = q.tvZ = 0;
    }
    q.tip = Math.hypot(q.tipX, q.tipZ); eOff = null;
    return hang;
  }
  // 바퀴가 다 빠져 날아가기 시작함: 넘어가던 빠르기가 TIP_OFF(끊긴 길은 TIP_DIVE)보다 느리면 그만큼으로
  function tipOff(q) { const w = (ed.gap ? P.TIP_DIVE : P.TIP_OFF) - (q.tvX * q.edX + q.tvZ * q.edZ); if (w > 0) { q.tvX += q.edX * w; q.tvZ += q.edZ * w; } }
  // 자리만 받는 차(다른 폰의 차 · 봇 · 중계 · 이은 영상)의 기운 모습. 내 차의 보호 시간(guard)은 안 보고, 떨어졌다는 소식이 늦어도 떨어지기 직전 각(TIP_MAX)에서 멈춤
  function edgeLook(q, T, x, z, sy, cy, hint, ly, fly, h) {
    const g = guard, e0 = q.edge; guard = false; if (!fly) q.off = 0; edgeStep(q, T, x, z, sy, cy, hint, ly, fly, h, q.u || 0); guard = g;
    q.u = q.edge > -9 && e0 > -9 && h > 0 ? clamp((q.edge - e0) / h, 0, 30) : 0; // (바깥으로 나가는 빠르기: 자리가 바뀐 만큼으로)
    if (fly && !q.fly && q.hang === 3 && q.tip > 0) { q.off = 1; q.offY = ly; tipOff(q); } q.fly = fly; // (막 떴는데 바퀴가 다 길 밖: 점프가 아니라 굴러 나간 것)
    if (q.tip > P.TIP_MAX) { const k = P.TIP_MAX / q.tip; q.tipX *= k; q.tipZ *= k; q.tip = P.TIP_MAX; q.tvX = q.tvZ = 0; }
    return q.hang;
  }
  // 점프 중 벽을 넘어 코스 밖으로 나갔는지: 내 층의 어느 길 · 광장 안에도 없고, 가장 가까운 길에서 벽 바깥면(+ 차 반지름)보다 더 나감. 맞으면 fo에 그 길 · 자리 · 높이
  function overWall(T, x, z, hint, ly) {
    const lay = T.layered, m = 0.6 + P.R;
    let best = 1e9;
    Track.locate(T, x, z, hint, 12, lc);
    if (!(lay && !Track.sameLevel(T, lc.s, ly))) { const ov = Math.abs(lc.d) - Track.halfAt(T, lc); if (ov <= m) return false; best = ov; fo.k = -1; fo.s = lc.s; fo.y = Track.yAt(T, lc.s); }
    for (let k = 0; k < T.links.length; k++) {
      const L = T.links[k]; if (L.rail) continue;
      Track.locate(L, x, z, null, 0, lk);
      if (lk.end || (lay && !Track.sameLevel(L, lk.s, ly))) continue;
      const ov = Math.abs(lk.d) - Track.halfAt(L, lk); if (ov <= m) return false;
      if (ov < best) { best = ov; fo.k = k; fo.s = lk.s; fo.y = Track.yAt(L, lk.s); }
    }
    for (let k = 0; k < T.plazas.length; k++) { const pl = T.plazas[k]; if (lay && Math.abs(pl.y - ly) > Track.LAYER) continue; if (Math.hypot(x - pl.x, z - pl.z) <= pl.r + m) return false; }
    for (let k = 0; k < T.areas.length; k++) { const A = T.areas[k]; if (Track.nearPoly(A, x, z, m) && !(lay && Math.abs((A.C ? Track.stripY(A, x, z) : A.y) - ly) > Track.LAYER) && Track.polyDist(A, x, z, pn) <= m) return false; }
    return best < 1e8;
  }
  // 떨어지면 돌아갈 길을 적어 둠 (c.wk, c.ws). 바퀴가 길에 닿아 있으면 그 자리(markRoad), 떠 있으면 달리던 길 위를 그대로 이어서 지나는 동안만.
  // (떨어지는 순간 가장 가까운 길로 하면: 벽을 넘거나 골짜기를 건너다 떨어졌을 때 옆을 지나는 다른 길로 가서 수백 m 앞이나 뒤에서 다시 출발하게 됨)
  const wm = { k: -1, s: 0, d: 0, hi: 0 };
  function wayMark(c, T) {
    if (!c.air) { wm.k = c.wk; wm.s = c.ws; markRoad(c, T, wm); c.wk = wm.k; c.ws = wm.s; return; }
    if (c.ws < 0 || c.hi < 0) return;
    let k = -1, s = c.s;
    if (Math.abs(c.d) > (c.d > 0 ? T.hl : T.hr)[c.hi] || (T.gap && T.gap[c.hi]) || !Track.sameLevel(T, s, c.ly)) {
      k = T.links.length ? Track.linkAt(T, c.x, c.z, cb, 0, c.ly) : -1; if (k < 0 || T.links[k].dead || (T.links[k].gap && T.links[k].gap[cb.i])) return; s = cb.s;
    }
    let go = s - c.ws; if (k !== c.wk) go = mainS(T, k, s) - mainS(T, c.wk, c.ws); if (k < 0 || k !== c.wk) go -= T.len * Math.round(go / T.len);
    let far = 12; if (k === c.wk) { const C = k < 0 ? T : T.links[k], i = clamp(Math.round(c.ws / C.ds), 0, C.N - 1); far = 3 + 1.25 * Math.hypot(c.x - C.xs[i], c.z - C.zs[i]); } // (같은 길: 끊긴 곳을 뛰어넘어 건너편 위로 왔으면 이어서. 휘돌아 온 먼 구간이면 길로는 훨씬 머니 안 침)
    if (go > -1 && go < far) { c.wk = k; c.ws = s; }
  }
  // 길 C에서 s0에 있던 차를 s(그보다 뒤)에 다시 놓으려 할 때, 거기서 바로 또 떨어지거나 깔릴 자리면 더 뒤로 옮긴 s
  function clearBack(C, T, s0, s) {
    const near = (a) => (C.open ? a : a - C.len * Math.round((a - s0) / C.len)); // (한 바퀴 도는 길: s0와 가까운 쪽 숫자로)
    for (let n = 0; n < 4; n++) {
      const was = s;
      if (C.gaps) for (const g of C.gaps) { // 끊긴 길의 앞: 달려와서 다시 뛸 수 있는 자리(back)로. 이미 건너와서 떨어졌으면 건너온 쪽에, 끝에서 조금 떨어져서 (바로 끝에 세우면 뒤로 가다가 또 떨어짐)
        const a = near(g.a), b = a + g.b - g.a, back = a - g.a + g.back; if (s <= back || s >= b + 5) continue;
        if (s0 >= b) return b + 5;
        const j = s0 < a - 3 && C.jumps.find((q) => q[3] > 0 && near(q[0]) > back && near(q[0]) < a); s = j ? Math.min(s, near(j[0]) - 3) : back; // (점프대 옆으로 떨어졌고 점프대가 속도를 붙여 주면: 그 바로 앞이면 됨)
        if (j) break;
      }
      for (const j of C.jumps) { const a = near(j[0]); if (s > a - 3 && s < a + j[1] - j[0] + 1) s = a - 3; } // 점프대 위: 점프대 앞으로
      for (const R of T.presses) if (R.C === C && Math.abs(s - near(R.s)) < R.len / 2 + 3) s = near(R.s) - 10; // 프레스 · 셔터 밑, 건널목 위
      if (C.gate && Math.abs(s - C.gate.s) < 4) s = C.gate.s - 10;
      if (C === T) for (const R of T.trains) for (const X of R.xs) if (Math.abs(s - near(X.s)) < 8) s = near(X.s) - P.FLAT_BACK;
      if (s === was) break;
    }
    return s;
  }
  // 길 C의 s에서 차를 세울 자리: 길 가운데(d 0. 한쪽 끝까지 5m가 안 되면 그만큼 안쪽)에서, 섬 · 지형지물에 걸리면 옆으로, 그래도 안 되면 뒤로. { x, z, y, yaw }
  function standAt(C, T, s) {
    let p = null;
    for (let b = 0; b <= 40; b += 2) {
      const u = Math.round((s - b) / C.ds), k = C.open ? clamp(u, 0, C.N - 1) : ((u % C.N) + C.N) % C.N, hl = C.hl[k], hr = C.hr[k], m = Math.min(5, (hl + hr) / 2), mid = clamp(0, m - hr, hl - m);
      if (b && C.gap && C.gap[k]) break;
      for (let e = 0; e <= 12; e++) for (let sg = 1; sg >= (e ? -1 : 1); sg -= 2) {
        const d = mid + sg * e; if (e && (d > hl - 2 || d < 2 - hr)) continue;
        const x = C.xs[k] + C.nx[k] * d, z = C.zs[k] + C.nz[k] * d, y = C.ys[k], q = { x, z, y, yaw: Math.atan2(C.tx[k], C.tz[k]) }; if (!p) p = q;
        if (T.islands.length && Track.islandDist(T, x, z, y) < 2.2) continue;
        if (T.obs.some((o) => !(o.mv && o.mv.lap) && Math.abs(o.y - y) < 3 && Math.hypot((o.mv ? o.mv.cx : o.x) - x, (o.mv ? o.mv.cz : o.z) - z) < o.r + (o.mv ? o.mv.R : 0) + 1.8)) continue;
        return q;
      }
    }
    return p;
  }
  // 떨어지기 시작함: 조작이 안 되고 그대로 떨어지다가(FALL_T초) 다시 출발할 자리(마지막으로 달리던 길에서 FALL_BACK m 뒤)로 옮겨짐.
  // 부스터 개수 · 게이지는 그대로, 부스터 · 드리프트는 꺼짐. 떨어지는 동안과 다시 출발한 뒤 FLAT_GHOST초는 다른 차와 부딪히지 않음
  // floor: 떨어지다가 멈추는 바닥 높이 (낭떠러지 · 끊긴 길은 바닥 없음, 벽을 넘어 나간 것은 땅 0m)
  function fallStart(c, T, floor) {
    let k = c.wk, s = c.ws; if (s < 0) { k = fo.k; s = fo.s; } // (아직 길을 밟은 적이 없음: 가장 가까운 길)
    let L = k >= 0 ? T.links[k] : null; s = clearBack(L || T, T, s, s - P.FALL_BACK);
    if (L && s < 1 && L.parent >= 0) { k = L.parent; const at = L.pA; L = T.links[k]; s = Math.max(1, clearBack(L, T, at, at + s)); } // (갈림길에서 갈라진 길의 어귀: 원래 갈림길로)
    if (L && s < 1) { const at = L.sA; s = clearBack(T, T, at, at + s); L = null; k = -1; } // (갈림길 어귀에서 떨어짐: 갈라지기 전의 본 코스)
    if (!L && T.warp && s > T.warp.s0 - 4 && s < T.warp.s1) s = T.warp.s1 + 2; // (웜홀 사이의 가짜 길에는 안 세움)
    const g = standAt(L || T, T, s); c.fx = g.x; c.fz = g.z; c.fy = g.y; c.fyaw = g.yaw; c.fl = k;
    c.fallT = P.FALL_T; c.ghostT = P.FALL_T + P.FLAT_GHOST; c.ev |= 2048; c.ffl = floor == null ? -1e9 : floor; c.lift = 0; c.toss = 0;
    c.air = 1; c.airT = 0; c.vy = Math.max(-6, Math.min(c.vy, 0)); c.rail = 0; // (vy: 땅을 따라가던 위아래 속도가 턱에서 튀었어도 천천히 떨어지기 시작)
    c.drift = 0; c.driftT = 0; c.deep = 0; c.steer = 0; c.padT = 0; c.miniT = 0; c.spinT = 0; c.slipT = 0; c.slipC = 0; c.ibs = 0; afterDriftOff(c);
  }
  // 바닥 구멍(지형지물 'hole')에 빠짐: 낭떠러지처럼 떨어졌다가, 그 구멍을 막 지난 곳에서 다시 출발 (같은 구멍에 또 빠지지 않게. 멈췄다 다시 달리는 것이 벌).
  // 서는 줄은 그대로 똑바로 가도 다음 구멍들(되도록 멀리까지)에 안 빠지는 줄 가운데 내가 달리던 줄에 가장 가까운 것
  function holeStart(c, T, ob) {
    const lk = ob.off && ob.lk != null ? ob.lk : -1, C = lk >= 0 ? T.links[lk] : T, sOf = (o) => (lk >= 0 ? o.ls : o.s), dOf = (o) => (lk >= 0 ? o.ld : o.d), s = sOf(ob) + ob.r + P.HOLE_NEXT, was = lk >= 0 ? ob.ld : c.d;
    fallStart(c, T, ob.y - 9); c.fl = lk;
    const u = Math.round(s / C.ds), k = C.open ? clamp(u, 0, C.N - 1) : ((u % C.N) + C.N) % C.N;
    let lane = 0, best = 1e9;
    for (let far = 50; far > 0 && best > 1e8; far -= 15) for (let d = -C.hr[k] + 1.8; d <= C.hl[k] - 1.8; d += 0.4) {
      if (Math.abs(d - was) >= best || T.obs.some((o) => o.hole && (o.off && o.lk != null ? o.lk : -1) === lk && sOf(o) > s && sOf(o) < s + far && Math.abs(dOf(o) - d) < o.r + 0.9)) continue;
      best = Math.abs(d - was); lane = d;
    }
    c.fx = C.xs[k] + C.nx[k] * lane; c.fz = C.zs[k] + C.nz[k] * lane; c.fy = C.ys[k]; c.fyaw = Math.atan2(C.tx[k], C.tz[k]);
  }
  function fallStep(c, inp, T) {
    const h = P.H, k = Math.exp(-P.FALL_DRAG * h);
    inp.boost = false; c.hit *= 0.9;
    c.vy -= P.G * P.FALL_G * (T.grav || 1) * h; c.y += c.vy * h;
    c.vx *= k; c.vz *= k; c.x += c.vx * h; c.z += c.vz * h;
    if (c.y < c.ffl) { c.y = c.ffl; c.vy = 0; c.vx *= 0.9; c.vz *= 0.9; } // (벽을 넘어 땅에 떨어짐: 땅에 멈춤)
    c.w *= Math.exp(-2 * h); c.yaw += c.w * h;
    if (c.ghostT > 0) c.ghostT -= h;
    if (c.boostT > 0) c.boostT -= h;
    c.fallT -= h; if (c.fallT > 0) return;
    c.fallT = 0; c.x = c.fx; c.z = c.fz; c.yaw = c.fyaw; c.y = c.fy; c.vx = 0; c.vz = 0; c.vy = 0; c.w = 0; c.air = 0; c.slip = 0; edgeOff(c);
    c.grip = P.GRIP; c.ghostT = P.FLAT_GHOST; c.ev |= 1024;
    Track.locate(T, c.x, c.z, null, 0, loc, c.fy); c.hi = loc.i; c.s = loc.s; c.d = loc.d;
    if (T.selfX || (c.fl >= 0 && T.layered)) { c.snap = 0; c.ly = c.fy; } else c.snap = 1; // (위아래로 겹친 코스: 그 층에서 다시 출발)
  }
  // 기다리는 자리인지: 기차가 오고 있는 건널목의 앞(30m 안)이거나, 닫힌(곧 닫힐) 셔터의 앞. 여기서는 브레이크를 누르고 있어도 뒤로 가지 않고 서 있음
  function waitZone(c, T) {
    const rt = Track.raceT(T);
    for (let m = 0; m < T.trains.length; m++) {
      const R = T.trains[m];
      for (let q = 0; q < R.xs.length; q++) {
        const X = R.xs[q]; let ds = X.s - c.s; if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len;
        if (ds > 2 && ds < 30 && Track.xingBusy(T, R, X, rt, Track.WARN + 0.5)) return true;
      }
    }
    for (let m = 0; m < T.gates.length; m++) {
      const L = T.gates[m], G = L.gate;
      Track.locate(L, c.x, c.z, null, 0, lk);
      if (lk.end || Math.abs(lk.d) > L.half + 0.5 || lk.s > G.s || lk.s < G.s - 25) continue;
      Track.gateState(G, rt, gs); if (!gs.open || gs.left < 1) return true;
    }
    return false;
  }
  const sideW = (c, T) => (c.d > 0 ? T.hl : T.hr)[c.hi]; // 본 코스에서 내가 있는 쪽 가장자리까지의 거리
  // 지금 밟고 있는 지대 번호 (0 없음, 1 가속, 2 감속, 3 빙판): 본 코스는 c.s · c.d로, 갈림길은 그 길 위의 자리로
  function zoneOf(c, T) {
    if (T.zones.length && c.hi >= 0 && Math.abs(c.d) <= sideW(c, T) + 0.5 && !(T.layered && !Track.sameLevel(T, c.s, c.ly))) { const z = Track.zoneAt(T, c.s, c.d); if (z) return z; }
    for (let k = 0; k < T.links.length; k++) {
      const L = T.links[k]; if (!L.zones.length || L.rail) continue;
      Track.locate(L, c.x, c.z, null, 0, lk);
      if (lk.end || Math.abs(lk.d) > Track.halfAt(L, lk) + 0.5 || Math.abs(Track.yAt(L, lk.s) - c.ly) > 2) continue;
      const z = Track.zoneAt(L, lk.s, lk.d); if (z) return z;
    }
    return 0;
  }
  // 점프존: 발판(s0 ~ s1) 위에서 앞으로 가는 속도를 적어도 v로 (발판 부스터 불꽃도 잠깐). 발판 끝에서 뜨는 순간 lift만큼 위로 더 (height 부분)
  function launchStep(c, T, go, sy, cy) {
    let on = null;
    for (let m = 0; m < T.launch.length && !on; m++) {
      const J = T.launch[m];
      if (J.k < 0) { if (c.hi >= 0 && c.s >= J.s0 - 0.5 && c.s <= J.s1 + 0.6 && Math.abs(c.d) <= sideW(c, T) + 0.5 && Math.abs(Track.yAt(T, c.s) - c.ly) < 2.5) on = J; continue; }
      const L = J.C; Track.locate(L, c.x, c.z, null, 0, lk);
      if (!lk.end && lk.s >= J.s0 - 0.5 && lk.s <= J.s1 + 0.6 && Math.abs(lk.d) <= Track.halfAt(L, lk) + 0.5 && Math.abs(Track.yAt(L, lk.s) - c.ly) < 2.5) on = J;
    }
    if (!on) { c.lift = 0; c.toss = 0; return; }
    const vf = c.vx * sy + c.vz * cy;
    const v0 = Math.hypot(c.vx, c.vz); // 누운 채 밟아도 '전체 속도'가 발판의 속도까지만 (앞으로 가는 몫만 채우면 옆으로 미끄러지는 속도가 그 위에 얹혀 너무 빨리 · 멀리 날아감)
    if (go && vf > -1 && v0 < on.v) { c.vx += sy * (on.v - v0); c.vz += cy * (on.v - v0); if (!(c.padT > 0)) c.ev |= 32; c.padT = Math.max(c.padT, 0.5); }
    c.lift = vf > 3 ? on.lift : 0;
    c.toss = 0;
    if (on.land && c.vy < 0) c.vy = 0; // 높은 데서 막 내려앉아 떨어지던 속도가 남아 있어도 발사대에서는 뜨게
    if (on.land && vf > 3) { // 발사대: 지금 빠르기로 land m 앞, drop m 아래에 내려앉으려면 떠야 하는 속도. 발판 위에서 차 머리와 가는 방향을 내려앉을 자리 쪽으로 돌려 줌
      const L = on.C, d = J0(on, c), q = Math.round((on.s1 + on.land) / L.ds), i = L.open ? Math.min(L.N - 1, q) : q % L.N, e = clamp(d * 0.6, -Math.max(0, L.hr[i] - 3), Math.max(0, L.hl[i] - 3));
      const ax = L.xs[i] + L.nx[i] * e - c.x, az = L.zs[i] + L.nz[i] * e - c.z, far = Math.hypot(ax, az), t = clamp(wrap(Math.atan2(ax, az) - Math.atan2(c.vx, c.vz)), -P.TOSS_W * P.H, P.TOSS_W * P.H), cs = Math.cos(t), sn = Math.sin(t), vx = c.vx;
      if (go) { c.vx = vx * cs + c.vz * sn; c.vz = c.vz * cs - vx * sn; c.yaw += t; }
      const v = Math.max(vf, v0); c.toss = Math.max(0.1, P.G * (T.grav || 1) * far / v / 2 - on.drop * v / far); // (떠서 날아가는 동안은 -1)
    }
  }
  const J0 = (J, c) => (J.k < 0 ? c.d : lk.d); // 발사대가 있는 길에서의 옆 자리
  // 놓은 뒤 미끄러지는 차를 세우는 힘이 속도에 따라 몇 배인지, 그리고 제자리로 서려는 힘 (누운 각 1rad당)
  const slowUp = (v) => Math.pow(Math.max(1, P.VMAX / Math.max(v, 14)), P.FREE_VP);
  function freeUp(ab, v) { const u1 = P.FREE_UP1 * slowUp(v), u0 = P.FREE_UP0 * P.VMAX / clamp(v, 14, P.VMAX); return u1 + (u0 - u1) / (1 + Math.exp((ab - P.SLIDE_ON) / P.SLIDE_W)); }
  function step(c, inp, T) {
    const exTap = inp.exceed, stock = !!inp.stock; inp.exceed = inp.stock = false; // (레일 · 떨어지는 중에 누른 것은 버림)
    if (!inp.drift) c.driftLock = c.dh = 0; // (레일 · 자동 이동 · 떨어지는 중에 버튼을 뗀 것도 알아야, 다시 길에 섰을 때 드리프트가 바로 걸림)
    if (!inp.go || c.rail || c.spinT > 0 || c.flatT > 0 || c.fallT > 0) c.exOn = c.exU = 0; // 완주 · 자동 이동 · 미끄러짐 · 떨어짐: 그 자리에서 꺼지고 남은 게이지는 그대로
    if (c.flatT > 0) { flatStep(c, inp, T); return; }
    if (c.fallT > 0) { fallStep(c, inp, T); return; }
    if (T.warp && !c.snap && !c.rail && c.hi >= 0 && c.s >= T.warp.s0 && c.s < T.warp.s1 - 2 && Math.abs(c.d) <= T.hw[c.hi] + 2) warpGo(c, T);
    if (T.hasRail && !c.snap) {
      if (c.rail > 1) { railStep(c, inp, T, T.links[c.rail - 2]); return; }
      if (T.rail && c.hi >= 0 && T.rail[c.hi] && !c.air && Math.abs(c.d) <= T.half + 1 && Track.sameLevel(T, c.s, c.ly)) { // 본 코스의 레일 구간에 들어섬
        if (c.rail !== 1) { c.rail = 1; c.rs = c.s; c.rd = c.d; c.ev |= 32; }
        railStep(c, inp, T, T); return;
      }
      if (T.belt && c.hi >= 0 && T.belt[c.hi] && !c.air && Math.abs(c.d) <= Math.max(T.hl[c.hi], T.hr[c.hi]) + 1 && Track.sameLevel(T, c.s, c.ly)) { // 컨베이어 위
        if (c.rail !== 1) { c.rail = 1; c.rs = c.s; c.rd = c.d; c.ev |= 32; }
        beltStep(c, inp, T, T.belts[T.belt[c.hi] - 1]); return;
      }
      c.rail = 0;
      if (!c.air) for (let k = 0; k < T.links.length; k++) { // 레일 지름길: 입구(첫 5m, 코스가 board로 정했으면 그 거리)에 그 방향으로 들어서면 올라탐
        const L = T.links[k]; if (!L.rail) continue;
        Track.locate(L, c.x, c.z, null, 0, lk);
        if (lk.end || lk.s > (L.board || 5) || Math.abs(lk.d) > L.half + 0.6 || Math.abs(L.ys[lk.i] - c.ly) > 2) continue;
        const sp = Math.hypot(c.vx, c.vz); if (sp < 3 || (c.vx * L.tx[lk.i] + c.vz * L.tz[lk.i]) / sp < 0.72) continue;
        c.rail = 2 + k; c.rs = lk.s; c.rd = lk.d; c.ev |= 32;
        railStep(c, inp, T, L); return;
      }
    } else c.rail = 0;
    const G = P.G * (T.grav || 1); // (중력은 코스마다 배율이 있음)
    const h = P.H, go = !!inp.go && !(c.spinT > 0), air = !!c.air; // 바나나를 밟고 도는 동안은 출발 전처럼 아무것도 못 하고 느려짐
    if (c.spinT > 0) c.spinT -= h;
    if (c.banT > 0) c.banT -= h;
    guard = c.guardT > 0; if (guard) c.guardT -= h;
    if (c.slipT > 0) c.slipT -= h;
    const K = c.K || TYPES[0]; // 카트 종류의 배율
    const zk = T.hasZone && !c.air ? zoneOf(c, T) : 0; // 지대 (가속 · 감속 · 빙판 · 풀밭)
    if (zk === 1 && go) { if (c.zk !== 1) c.ev |= 32; c.padT = Math.max(c.padT, 0.25); } // 가속 지대: 밟고 있는 동안 발판 부스터
    c.zk = zk;
    const ice = (T.grip || 1) * (T.gp && c.hi >= 0 ? T.gp[c.hi] : 1) * (zk === 3 ? T.iceGrip || P.ICE_GRIP : 1), gripN = K.grip * (ice < 1 ? 1 / (1 / P.ICE_BASE + (1 / ice - 1) * P.ICE_LAG) : P.GRIP * ice), icy = (k) => ice < 1 ? k + (1 - k) * ice : 1, slide = ice < 1 ? icy(P.ICE_DRIFT) : 0.5 + 0.5 * ice; c.icy = ice < 1 ? ice : 0; c.gk = Math.max(1, ice); // (기울어진 굽이 · 통 구간은 접지력이 더 좋음) // 미끄러운 코스(눈길)는 접지력이 낮음
    // --- 조향: 버튼(-1/0/1)을 부드럽게 따라감
    const st = go ? clamp(inp.steer, -1, 1) : 0;
    c.steer += (st - c.steer) * (1 - Math.exp(-P.STEER_IN * h));
    let sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    let vf = c.vx * sy + c.vz * cy;

    // --- 부스터 버튼: 누르면 최고 속도까지 이어서 세게 가속.
    // 반대 방향키로 끊은 드리프트가 끝난 뒤(c.ibT) 누르면 그 한 번은 부스터 대신 순간 부스터 (부스터 개수는 그대로. 부스터를 쓰려면 한 번 더 누름). 부스터를 새로 켜면 열려 있던 순간 부스터는 꺼짐 (카러플과 같음)
    // stock(큰 부스터 버튼): 모아 둔 부스터가 있으면 순간 부스터 대신 그것부터 씀
    if (inp.boost) {
      inp.boost = false;
      if (go && c.ibT > 0 && !air && !(stock && (c.boosters > 0 || c.inf))) {
        c.ibT = 0; c.ibs = c.miniT = P.IB_T; c.is = c.mk = c.ibP; c.ev |= 4096;
        const kick = clamp(miniV(c) * K.v - vf, 0, P.IB_KICK * c.is); if (vf > -1) { c.vx += sy * kick; c.vz += cy * kick; vf += kick; }
      } else {
        if (go && (c.boosters > 0 || c.inf)) { if (!c.inf) c.boosters--; c.boostT = P.BOOST_T; c.ibT = c.ibW = c.ibD = 0; c.ev |= 1; }
        else if (go && !stock && c.dd && c.ibArm && !(c.boostT > 0.2)) c.ev |= 32768; // 조금 일찍 누름 (놓치지는 않음: 풀린 뒤 다시 누르면 됨)
      }
    }

    // --- 미끄러짐(드리프트 · 끌기). c.drift: 드리프트 버튼으로 눕히는 쪽(1 오른쪽), c.dd: 버튼을 놓고 미끄러지는 중에 누운 쪽, b: 누운 각(오른쪽이 +). c.mt: 버튼을 누른 뒤 지난 시간, c.pk: 가장 많이 누웠던 각
    const sv = Math.hypot(c.vx, c.vz), was = c.drift || c.dd, wall = c.ct > P.WALL_HOLD, wantDrift = go && inp.drift && !air && !c.driftLock && vf >= 0 && (was || !wall); // wall: 방금 벽에 앞을 박음
    const b = sv > 0.3 ? wrap(Math.atan2(c.vx, c.vz) - c.yaw) : 0, ab = Math.abs(b), wr = -c.w; // wr: 차 머리가 도는 빠르기 (오른쪽이 +)
    if (c.nov) novSlide(c, inp, st, vf, go, air); else { // @초보
    if (!wantDrift) c.dh = 0;
    else if (!c.dh ? Math.abs(c.steer) > 0.25 && st * c.steer > 0 && sv > P.DRIFT_MIN_V : c.steer * c.drift < -0.5 && st * c.drift < 0) { // 새 드리프트. 미끄러지는 중에 반대로 누르면 차가 펴지며 그쪽으로 이어서 누움 (S자)
      const sd = c.steer > 0 ? 1 : -1; if (c.dh) c.ht = 0; c.dh = 1; c.mt = 0; c.op = 0;
      if (!was) { c.sT = 0; c.pk = 0; c.qk = 0; c.g0 = c.gauge; }
      if (sd !== was) { c.ibArm = 0; c.cp = was ? c.qk : 0; c.rv = c.cp >= P.REV_PK ? 1 : 0; c.qk = 0; c.drift = sd; payNew(c); }
      c.drift = sd; c.driftT = 0; c.dd = 0; c.drag = 0; c.dragT = 0;
    }
    c.ht = c.dh ? c.ht + h : Math.max(0, c.ht - 10 * h); // 버튼을 이어서 누르고 있는 시간. 떼면 바로 잊지 않고 뗀 시간의 열 배씩 줄어듦 (한두 스텝만 뗐다 눌러 속도를 지키는 꼼수를 막음)
    if (c.drift || c.dd) {
      if (c.ibT > 0) c.ibT = Math.max(h, c.ibT - h); // (켜져 있던 순간 부스터는 이 드리프트가 끝날 때까지)
      c.sT += h; c.mt += h; if (ab > c.pk) c.pk = ab; if (b * (c.drift || c.dd) > c.qk) c.qk = ab;
      if (c.drift && !c.dh && c.mt >= P.TAP_T) {
        cutOff(c, b * c.drift);
        c.dd = c.drift; c.ddT = 0; c.dragT = 0; c.drift = 0; } // 드리프트 버튼을 놓음
      if (c.rv && b * c.drift >= 0) { // 넘기던 차가 일자를 지남
        c.rv = 0; if (c.drift && c.mt >= P.REV_T && (c.boostT > 0 || c.padT > 0) && !T.item) { c.gauge = Math.min(1, c.gauge + P.REV_G * K.gauge); c.ev |= 2097152; }
      }
      if (c.drift) c.driftT += h; else { c.ddT += h; if (c.drag) c.dragT += h; if (b * c.dd < -P.LEAN_ZERO) { c.op = 0; c.drift = -c.dd; payNew(c); c.dd = c.drift; c.drift = 0; } } // (버튼 없이 반대쪽으로 넘어감)
      let end = !go || air || vf < 0 || wall || sv < P.DRIFT_MIN_V * 0.6 || (ab > P.LEAN_MAX && !c.drift), slack = 0;
      const free = !(c.drift && (st !== 0 || c.mt < P.TAP_T)), back = c.lb * b > 0 && ab < Math.abs(c.lb); c.lb = b;
      if (free && !end) {
        if (ab > P.SLIDE_END && !c.drag) { c.drag = 1; c.ev |= 16384; }
        const opp = c.steer * b < -0.5 * ab; if (opp && c.dd) c.op = 1;
        if (back && ab < (opp ? P.SLIDE_END_OPP : P.SLIDE_END) && c.mt >= P.SLIDE_MIN_T) { end = true; slack = 1; }
        else if (c.dd && c.mt >= P.SHORT_T && ab < P.SHORT_ON) { end = true; slack = 2; }
      }
      c.dragL = c.dd ? ab : 0; c.ibArm = c.sT >= P.SLIDE_T && c.pk >= P.IB_PK ? 1 : 0;
      if (end) {
        if (c.drift && !air && go && !wall) cutOff(c, b * c.drift); // (방향키를 먼저 떼서 버튼을 놓기 전에 차가 다 선 때)
        const long = c.ibArm && !air && go, cut = c.op, iw = !air && go ? c.ibW : 0, id = c.ibD, ip = c.ibP, it = go ? c.ibT : 0; c.driftLock = c.dh && !air && !wall && vf >= 0 && sv >= P.DRIFT_MIN_V * 0.6 ? 1 : 0; c.drift = 0; c.driftT = 0; afterDriftOff(c); c.ibT = it; if (slack) { c.sh = slack - 1; c.grip = gripN * (c.sh ? P.SHORT_GRIP : P.END_GRIP) / (ice < 1 ? P.ICE_BASE : P.GRIP); c.al = P.END_T + (c.sh ? P.SHORT_EXTRA : 0); }
        if (iw) { c.ibW = 1; c.ibD = id; c.ibP = ip; } else if (long && c.pay && cut) { c.ibP = c.pay; c.ibW = 1; if (!(c.boostT > 0)) c.ev |= 1048576; }
      }
    } else if (c.ibT > 0) c.ibT -= h;
    if (c.boostT > 0) { c.nb = 0; if (c.ibW) c.ibD = P.IB_D; } else { c.nb += h; if (c.ibD > 0) c.ibD -= h; }
    if (c.ibW && !(c.ibD > 0) && !(c.boostT > 0)) { c.ibW = 0; c.ibT = P.IB_WIN; c.ev |= 8192; } // 순간 부스터가 켜짐. 부스터를 켠 채 끊었으면 그 부스터가 끝날 때 켜짐
    if (c.aqW && !(c.padT > 0)) { if (go && !air && !c.drift && !c.dd && !(c.boostT > 0) && !(c.ibs > 0)) autoIb(c); else c.aqW = 0; }
    if (c.gauge >= 1 && c.boosters < P.BOOSTERS_MAX && !c.drift && !c.dd) { c.gauge = 0; c.boosters++; c.ev |= 4; } // 가득 찬 게이지는 차가 펴지는 순간 부스터가 됨 (미끄러지는 동안은 100%에서 기다림. 부스터가 두 개 다 있을 때도 게이지는 계속 차고, 가득 찬 채로 기다리다가 하나를 쓰면 바로 채워짐: 카러플 녹화에서 확인)
    } // @초보
    c.pst = st;
    const side = c.drift || c.dd, deep = c.drift ? clamp(c.driftT / P.DRIFT_DEEP_T, 0, 1) : 0;
    c.deep = deep;

    // --- 회전 (화면 오른쪽으로 꺾으면 yaw는 줄어듦)
    const speed = Math.hypot(c.vx, c.vz);
    let wT, fast = 1;
    if (c.nov && side) wT = novTurn(c, inp, K, speed); else // @초보
    if (side) {
      const same = c.steer * b >= 0 || ab < P.LEAN_ZERO, bow = b * (1 + P.PATH_2 * b * b) * Math.min(1, speed / P.PATH_V) * K.drift * slide * (inp.brake ? P.BRAKE_DRIFT : 1);
      let tq;
      if (c.drift && (st !== 0 || c.mt < P.TAP_T)) { tq = c.steer * (same ? P.LEAN_SAME : P.LEAN_OPP) * K.drift - P.LEAN_DAMP * wr - (P.LEAN_UP + P.LEAN_UP3 * b * b) * b; c.pw = bow * P.PATH_1 * (same ? 1 : P.PATH_OPP); }
      else { tq = c.steer * (same ? P.FREE_SAME * clamp(P.FREE_FADE - c.ddT, 0, 1) : P.FREE_OPP * slowUp(speed)) - freeUp(ab, speed) * b; c.pw = bow * P.PATH_F * (c.op ? P.PATH_FO : 1); }
      wT = c.w - tq * h;
    }
    else if (c.ct > 0 && !inp.brake) wT = -c.steer * P.TURN * Math.max(1, K.turn) * Math.max(0.75, clamp(speed / P.TURN_LOW_V, 0, 1)); // 방금 벽 · 지형지물에 앞을 박음: 거의 멈춰 있어도(튕겨서 잠깐 뒤로 밀리는 중에도) 방향키를 누른 쪽으로 차가 돌아서 빠져나올 수 있음 (잘 안 도는 카트도 여기서는 기본만큼 돎: 끼지 않게)
    else { wT = -c.steer * P.TURN * K.turn * clamp(speed / P.TURN_LOW_V, 0, 1) * (vf < -0.5 ? -1 : 1) * Math.pow(P.TURN_V / Math.max(speed, 14), P.TURN_VP); fast = 0; }
    if (side) c.al = 0; else if (c.al > 0) c.al -= h;
    if (c.ct > 0) c.ct -= h;
    if (air) wT *= P.AIR_TURN;
    if (side) c.w = wT; else c.w += (wT - c.w) * (1 - Math.exp(-(fast || vf < 3 ? 14 : c.al > 0 ? (c.sh ? P.SHORT_IN : c.steer * b < 0 ? P.END_IN_OPP : P.END_IN) : P.TURN_IN) * h));
    if (air && ab > P.AIR_MAX && c.w * b < 0) c.w = 0; // 공중에서 차 머리가 가는 방향과 너무 벌어지면 더 안 돎 (거꾸로 내려앉아 뒤로 구르지 않게)
    c.yaw += c.w * h;
    sy = Math.sin(c.yaw); cy = Math.cos(c.yaw);

    // --- 접지: 속도의 '방향'을 차 머리 방향으로 돌려 줌 (크기는 거의 유지).
    // 드리프트 중에는 접지력이 낮아서 미끄러지고, 놓은 뒤에도 접지력이 천천히 돌아와서 잠깐 더 미끄러짐
    if (c.nov && side) novGrip(c, gripN / (P.GRIP * K.grip), slide); else // @초보
    if (side) c.grip = gripN;
    else c.grip += (gripN - c.grip) * (1 - Math.exp(-(ice < 1 && c.grip > gripN ? P.ICE_IN : (c.al > 0 ? (c.sh ? P.SHORT_BACK : P.END_BACK) : P.GRIP_BACK) * (ice < 1 ? P.ICE_BACK * (0.4 + 0.6 * ice) : 0.4 + 0.6 * ice)) * h));
    let sp = speed;
    if (sp > 0.3 && !air) {
      const fwd = c.vx * sy + c.vz * cy >= 0;
      const angH = fwd ? c.yaw : c.yaw + Math.PI;
      const slip = wrap(Math.atan2(c.vx, c.vz) - angH);
      let sl = side ? slip - c.pw * h : slip * Math.exp(-c.grip * (c.hang === 2 ? P.TIP_GRIP : 1) * h);
      if (c.nov && side) sl = clamp(slip * Math.exp(-c.grip * (c.hang === 2 ? P.TIP_GRIP : 1) * h), -NOV.SLIP_MAX, NOV.SLIP_MAX); // @초보
      const fuel = c.boostT > 0 || c.padT > 0;
      if (c.nov && side) sp *= 1 - NOV.LOSS * icy(P.ICE_LOSS) * K.drag * Math.abs(Math.sin(sl)) * h; else // @초보
      if (side || (c.al > 0 && !(c.ibs > 0))) {
        const q = Math.sin(sl) * Math.sin(sl), hold = side && c.drift, u = clamp((c.ht - P.HOLD_T0) / (P.HOLD_T1 - P.HOLD_T0), 0, 1); if (side) c.sq = q;
        const vs = (hold ? (fuel ? P.HOLD_VB : P.HOLD_V) : fuel ? P.SLIDE_VB : P.SLIDE_VF) * K.v, k = hold ? (fuel ? P.HOLD_KB : P.HOLD_K) * (P.HOLD_0 + (1 - P.HOLD_0) * u * u * (3 - 2 * u)) : side ? (fuel ? P.SLIDE_KB * (P.SLIDE_QB + (1 - P.SLIDE_QB) * q) : P.SLIDE_KF * q) : fuel ? P.AFTER_KB : P.AFTER_K;
        if (sp > vs) sp -= (sp - vs) * Math.min(1, k * icy(P.ICE_LOSS) * K.drag * h);
      }
      if (c.hang) sp = Math.max(0, sp - P.TIP_SCRAPE * (c.hang === 1 ? 0.5 * Math.min(1, c.tip / 0.2) : 1) * h); // 밑바닥이 길 끝에 긁힘
      c.vx = Math.sin(angH + sl) * sp; c.vz = Math.cos(angH + sl) * sp;
      c.slip = sl;
      // 이번 드리프트로 가는 방향이 돈 각 → 보상의 몫 (놓은 뒤 미끄러지며 도는 동안에도 늘어남)
      const pd = c.drift || c.dd; c.turn += slip - sl; c.tk = Math.min(P.TK_MAX, c.tk + P.TK_IN * h);
      if (pd) { const q = c.pay < 1 ? Math.max(bend(T, c), clamp((c.turn * pd - c.owe - P.PAY0) / (P.PAY1 - P.PAY0), 0, 1)) : 1; if (q > c.pay) c.pay = q; }
      else c.turn *= 1 - h / P.PAY_T;
      // 미끄러지는 동안 게이지가 참 (드리프트를 놓은 뒤 미끄러지는 동안 · 끌기 포함)
      if (c.nov && side) { if (!T.item) novGauge(c, sl, sp, gripN / (P.GRIP * K.grip), K); } else // @초보
      if (side && !T.item) { // (아이템전: 부스터는 선물 상자에서만 나옴)
        const g = (P.GAUGE_0 + P.GAUGE_RATE * Math.sin(Math.min(Math.abs(sl) * P.LEAN_DIAL, 1.5))) * K.gauge * h * Math.pow(sp / P.GAUGE_V, P.GAUGE_VP);
        const z = g * (c.boostT > 0 || c.padT > 0 ? P.GAUGE_ZB : P.GAUGE_Z), t = c.pay < 1 ? Math.min(c.tk, g - z) : 0; c.tk -= t;
        c.raw += g; c.low += z + t; const add = c.low + (c.raw - c.low) * c.pay - c.got; // (덜 준 몫은 충분히 돌면 채워 줌)
        if (add > 0) { c.gauge += add; c.got += add; }
        if (c.gauge > 1) c.gauge = 1;
      } else if (!side && go && !(c.boostT > 0 || c.padT > 0 || c.ibs > 0) && !T.item) c.gauge = Math.min(1, c.gauge + P.RUN_GAUGE * clamp((sp - P.RUN_V0) / (P.RUN_V1 - P.RUN_V0), 0, 1) * h);
    } else if (!air) c.slip = 0;

    // --- 익시드: 달리면 차고, 누르면 한 개만큼 쓰는 동안 최고 속도 · 가속이 올라감. 쓰는 중에 또 누르면 다음 것이 이어짐(더 세지지는 않고 길어짐)
    if (go && !T.noEx) { // (T.noEx: 익시드 없이 달려 견주는 도구용)
      const was = c.ex;
      if (c.exW > 0) c.exW -= h; else if (c.hit > 8 && !c.exOn) { c.exW = P.EX_HIT_T; c.ex = Math.min(P.EX_MAX, c.ex + P.EX_HIT); } // 벽에 세게 부딪힘 (c.hit: 지난 스텝의 충돌)
      if (exTap && !air && c.ex - c.exU >= P.EX_MIN) {
        c.exU += Math.min(1, c.ex - c.exU); c.ev |= 65536; vf = c.vx * sy + c.vz * cy;
        const kick = c.exOn ? 0 : clamp(topSpeed(c) + P.EX_V - vf, 0, P.EX_KICK); c.exOn = 1; if (vf > -1) { c.vx += sy * kick; c.vz += cy * kick; }
      }
      if (c.exOn) { const u = Math.min(c.exU, h / P.EX_T); c.exU -= u; c.ex = Math.max(0, c.ex - u); if (c.exU <= 1e-9) { c.exU = c.exOn = 0; const n = Math.round(c.ex); if (Math.abs(c.ex - n) < 1e-6) c.ex = n; } } // (남은 것이 0.9999…개로 보이지 않게)
      else {
        if (c.ex < P.EX_MAX) c.ex = Math.min(P.EX_MAX, c.ex + h / P.EX_FILL * Math.min(1, sp / (0.8 * P.VMAX)) * (c.drift || c.drag || c.boostT > 0 || c.padT > 0 ? P.EX_SLOW : 1));
        if (was < P.EX_MIN && c.ex >= P.EX_MIN) c.ev |= 131072; // (벽에 부딪혀 찬 것도 같이 봄)
        else if (Math.floor(c.ex) > Math.floor(was)) c.ev |= 262144;
      }
    }

    // --- 엔진 / 브레이크 (공중에서는 아무것도 못 함)
    vf = c.vx * sy + c.vz * cy;
    const stacked = c.boostT > 0 && c.padT > 0, boosting = c.boostT > 0 || c.padT > 0, ib = c.ibs > 0; // 부스터와 발판이 겹치면 더 빠름. ib: 순간 부스터
    const helpA = K.acc * (c.slipT > 0 ? P.SLIP_ACC : 1) * (1 + c.towA) * (c.exOn ? P.EX_ACC : 1); // 부스터 없이 붙는 가속을 키우는 것들 (카트 종류 · 슬립스트림 · 견인 · 익시드)
    const slip = c.slipT > 0, vmax = ((stacked ? P.VSTACK : boosting ? P.VBOOST : miniV(c)) * K.v + (slip ? P.SLIP_V : 0) + c.tow + (c.exOn ? P.EX_V : 0)) * (zk === 2 ? P.SLOW_V : zk === 4 ? P.GRASS_V : 1); // 슬립스트림 · 견인 · 익시드: 최고 속도가 올라감. 감속 지대 · 풀밭은 낮아짐
    const vref = vf > 0 ? Math.max(vf, sp) : vf; // 미끄러지는 중에도 '전체 속도'가 한계를 넘지 않게
    let a, stop = false, eng = P.DRIFT_ACC; // stop: 네 바퀴로 서는 중 (드리프트 버튼을 뗀 브레이크는 가는 쪽 속도를 통째로 줄임. 차 머리 쪽만 줄이면 옆으로 누운 차가 옆으로 계속 미끄러짐)
    if (!go) { // 출발 전 · 결승 후: 서서히 멈춤
      const k = sp > 0.01 && !air ? Math.max(0, sp - 16 * h) / sp : 1;
      c.vx *= k; c.vz *= k; a = 0;
    } else if (air) a = 0;
    else if (inp.hold || (inp.brake && vf <= 0.5 && T.timed && waitZone(c, T))) { // 그 자리에 섬: 브레이크로 서고, 선 뒤에는 뒤로 가지 않음 (사람도 건널목 · 닫힌 셔터 앞에서는 브레이크를 누르고 있으면 섬)
      if (vf > 0.5) a = -P.BRAKE; else { a = 0; const k = Math.exp(-8 * h); c.vx *= k; c.vz *= k; }
    } else if (inp.brake) {
      stop = !c.drift && sp > 1 && (vf > 0.5 || (vf > -0.5 && sp > 2));
      a = vf > 0.5 || stop ? -(c.drift ? P.BRAKE_DRIFT_DEC : P.BRAKE) * icy(P.ICE_BRAKE) : (vf > -P.VREV ? -P.ACC * 0.6 : 0); // (드리프트 중 브레이크는 약하게: 브레이크 드리프트)
    } else if (vref < vmax) {
      const u = clamp((vref - P.ACC_V0) / (P.ACC_V1 - P.ACC_V0), 0, 1), left = vmax - vref, burn = Math.min(lerp(P.BOOST_ACC, P.BOOST_HI, u), P.BOOST_K * left); if (boosting) eng = c.padT > 0 ? lerp(P.DRIFT_ACCL, P.DRIFT_ACCB, u) : c.drift ? P.HOLD_ACCB : P.FREE_ACCB; else if (c.drift) eng = P.HOLD_ACC;
      a = c.padT > 0 ? P.ACC_PAD * clamp(left / (0.2 * vmax), 0, 1) : boosting ? burn : Math.min(lerp(P.ACC, P.ACC_HI, u), P.ACC_K * left) * helpA; // 발판 · 부스터 · 평소
      if (ib && !boosting) a = lerp(a, Math.max(a, burn), c.is);
      if (c.nov && !boosting && (ib || side)) a = ib ? NOV.MINI_ACC * K.acc * clamp(left / (0.2 * vmax), 0, 1) : NOV.ACC * helpA * (c.drift ? NOV.ENG : 1) * clamp(left / (0.35 * vmax), 0, 1); // @초보
    } else a = -(zk === 2 ? P.SLOW_DEC : zk === 4 ? P.GRASS_DEC : P.OVER_DEC) * clamp((vref - vmax) / (zk === 2 || zk === 4 ? 2 : P.OVER_W), 0, 1); // 부스터가 끝나면 서서히 평소 속도로 (감속 지대는 빨리 줄어듦)
    if (c.nov && c.drift && inp.brake && a < 0) a = -P.BRAKE * icy(P.ICE_BRAKE); // @초보
    if (c.hang === 2 && a > 0) a *= P.TIP_GRIP;
    if (!(c.nov && side)) // @초보
    if (side && a > 0) a *= eng * (c.drift || (boosting && !(c.padT > 0)) ? 1 : clamp(1 - c.sq / P.SLIDE_ENG, 0, 1)); else if (c.al > 0 && a > 0 && !boosting && !ib) a *= P.AFTER_ACC; // 미끄러지는 동안, 그리고 많이 누울수록 엔진 힘이 바퀴에 덜 실림
    if (c.nov && side && !stop) { c.vx += sy * a * h; c.vz += cy * a * h; } else // @초보
    if ((stop || (side && a > 0)) && sp > 1) { const q = Math.max(0, 1 + a * h / Math.hypot(c.vx, c.vz)); c.vx *= q; c.vz *= q; } else { c.vx += sy * a * h; c.vz += cy * a * h; } // 미끄러지는 동안 엔진은 가는 쪽으로 밂 (길이 도는 빠르기는 위에서 정한 대로)
    if (c.boostT > 0) c.boostT -= h;
    if (c.padT > 0) c.padT -= h;
    if (c.miniT > 0) c.miniT -= h;
    if (c.ibs > 0) c.ibs -= h;
    if (c.ghostT > 0) c.ghostT -= h;

    // --- 점프존: 발판 위에서 앞으로 가는 속도를 정해진 만큼까지 올림 (발판 끝에서 뜰 때 c.lift만큼 위로 더 띄움)
    if (T.launch.length && !c.air) launchStep(c, T, go, sy, cy);

    // --- 이동
    c.x += c.vx * h; c.z += c.vz * h;

    // --- 벽: 차 앞뒤 원이 길 밖으로 나가면 밀어 넣고, 벽으로 향하던 속도를 없앰.
    // '길 안'은 본 코스 또는 지름길 중 어느 하나의 안이면 됨 → 지름길 입구는 저절로 뚫려 있음
    c.hit *= 0.9;
    // 위아래로 겹친 곳(고가도로)이 있는 코스: 내 층(높이)에 있는 길만 '길 안'으로 침 → 다리 밑에서는 다리 위 길의 폭으로 빠져나갈 수 없음
    const nL = T.links.length, lay = T.layered && !c.snap, ly = c.ly;
    const flying = c.air && c.y > c.ly + P.WALL_CLEAR && !(T.indoor && c.hi >= 0 && T.indoor[c.hi]); // 점프 중 벽보다 높이 떠 있음: 벽이 안 막음 (벽을 넘어감). 건물 안(T.indoor)은 천장까지 벽이라 막음
    for (let q = 0; q < 2 && !flying; q++) {
      const k = q ? -P.L : P.L, rx = sy * k, rz = cy * k, px = c.x + rx, pz = c.z + rz;
      // 이 원이 들어 있을 수 있는 길(본 코스 · 지름길 · 광장)마다 '그 길 밖으로 나간 거리'와 그 벽의 방향을 구해서, 가까운 것 둘(W)을 남김.
      // 어느 한 길 안이면(나간 거리 ≤ 0) 벽에 닿지 않은 것
      Track.locate(T, px, pz, c.hi, 12, loc);
      W.o1 = 1e9; W.o2 = 1e9; W.op = 1e9;
      if (!(lay && !Track.sameLevel(T, loc.s, ly))) edgeWall(T, loc); // (본 코스가 내 층에 없으면 뺌)
      if (W.o1 <= 0 || W.op <= 0) continue;
      for (let m = 0; m < nL; m++) {
        const L = T.links[m];
        if (L.rail) continue; // (레일 지름길은 달릴 수 있는 길이 아님)
        Track.locate(L, px, pz, null, 0, lk);
        if ((lk.end && !(L.dead && lk.i > 0)) || (lay && !Track.sameLevel(L, lk.s, ly))) continue;
        if (L.dead) { // 막다른 길: 끝에도 벽이 있음 (옆 벽과 끝 벽 중 더 많이 나간 쪽)
          const e = L.N - 1, pe = (px - L.xs[e]) * L.tx[e] + (pz - L.zs[e]) * L.tz[e] + P.R;
          if (pe > Math.abs(lk.d) - (Track.halfAt(L, lk) - P.R)) { addWall(pe, L.tx[e], L.tz[e]); continue; }
        }
        edgeWall(L, lk);
      }
      for (let m = 0; m < T.plazas.length; m++) { // 둥근 광장: 그 안이면 길 안
        const pl = T.plazas[m]; if (lay && Math.abs(pl.y - ly) > Track.LAYER) continue;
        const ax = px - pl.x, az = pz - pl.z, dd = Math.hypot(ax, az);
        if (dd > 1e-6) addWall(dd - (pl.r - P.R), ax / dd, az / dd); else addWall(-pl.r, 1, 0);
      }
      for (let m = 0; m < T.areas.length && W.o1 > 0; m++) { // 다각형 광장 · 폭이 뚝 바뀌는 자리: 그 안이면 길 안
        const A = T.areas[m]; if (!Track.nearPoly(A, px, pz, 3) || (lay && Math.abs((A.C ? Track.stripY(A, px, pz) : A.y) - ly) > Track.LAYER)) continue;
        const dd = Track.polyDist(A, px, pz, pn); addWall(dd + P.R, pn.nx, pn.nz, A);
      }
      if (W.o1 <= 0 || W.op <= 0 || W.o1 > 1e8) continue; // (내 층에 길이 하나도 없으면 건드리지 않음)
      if (c.air && W.o1 > 0.6 + 2 * P.R) continue; // (점프해서 이미 벽 바깥으로 넘어간 차: 벽이 다시 끌어들이지 않음)
      if (W.op < W.o1) continue; // 가장 가까운 가장자리가 벽 없는 쪽(낭떠러지): 밀어 넣지 않음 → 더 나가면 떨어짐
      let over = W.o1, nx = W.x1, nz = W.z1; // 벽 바깥쪽 방향
      // 두 길의 벽이 만나는 모서리(지름길이 본 코스에서 갈라지는 자리): 차는 둥글어서 뾰족한 모서리를 돌아 나가야 함.
      // 가까운 벽 하나만 보면 모서리 끝의 좁은 틈에 차가 코를 박고 그대로 서 버림 → 모서리를 차 반지름만큼 둥글게 봄
      if (W.o2 < P.R) {
        const cc = W.x1 * W.x2 + W.z1 * W.z2, den = 1 - cc * cc;
        if (den > 0.05) {
          const a = W.o1 - P.R, b = W.o2 - P.R, u = (a - b * cc) / den, v = (b - a * cc) / den;
          if (u <= 0 && v <= 0) { // 모서리 구역: 둥근 모서리의 중심에서 잰 거리로 판정
            const ex = u * W.x1 + v * W.x2, ez = u * W.z1 + v * W.z2, len = Math.hypot(ex, ez);
            if (len >= P.R) continue; // 둥글린 모서리 밖 → 안 닿음
            if (len > 1e-6) { over = P.R - len; nx = -ex / len; nz = -ez / len; }
          }
        }
      }
      if (c.lipT > 0) { c.lipT = 0.3; over = Math.min(over, P.EDGE_PUSH * h); } // 가장자리에 걸쳐 가다가 벽이 다시 시작되는 자리: 한 번에 옮기지 않고 스르륵 밀어 넣음
      c.x -= nx * over; c.z -= nz * over;
      const vn = c.vx * nx + c.vz * nz;
      if (vn > 0) {
        c.vx -= (1 + P.WALL_E) * vn * nx; c.vz -= (1 + P.WALL_E) * vn * nz;
        const loss = Math.min(0.5, vn * 0.008) * K.sturdy; // 세게 박을수록 속도를 많이 잃음 (무거운 차는 덜 잃음)
        c.vx *= 1 - loss; c.vz *= 1 - loss;
        bump(c, vn);
      }
      // 벽이 민 쪽으로 차 머리를 돌려서 벽과 나란해지게 함 (코 박고 멈추는 것 방지)
      let tq = rz * -nx - rx * -nz;
      if (W.a1 && q === 0) { // 광장의 벽 · 폭이 뚝 바뀌는 자리의 벽이 길을 가로막고 서 있으면: 방향키를 누른 쪽으로, 안 누르면 길 가운데 쪽으로 돌려 줌 (닿은 자리만 보고 돌리면 네모난 구석으로 들어가서 못 나옴)
        const C = W.a1.C && W.a1.C !== T ? W.a1.C : T; let i = c.hi >= 0 ? c.hi : 0, d = c.d; if (C !== T) { Track.locate(C, c.x, c.z, null, 0, lk); i = lk.i; d = lk.d; }
        if (Math.abs(nx * C.tx[i] + nz * C.tz[i]) > 0.4) { const m = d - (C.hl[i] - C.hr[i]) / 2, turn = Math.abs(c.steer) > 0.3 ? -c.steer : (m > 0 ? -1 : 1) * (C.nx[i] * cy - C.nz[i] * sy); if (turn * tq < 0) tq = -tq; }
      }
      c.yaw += clamp(0.5 * tq * over, -0.05, 0.05) + (q === 0 ? (tq > 0 ? 1 : -1) * 1.5 * h : 0); // 앞이 닿아 있으면 느려도 계속 돌려 줌
      c.w *= 0.9;
      if (q === 0) c.ct = 0.5;
    }

    // --- 섬: 길 · 광장 안의 다각형 벽. 벽과 똑같이 막지만 안쪽이 아니라 바깥쪽으로 밀어냄. 섬보다 높이 떠 있으면 넘어감
    for (let m = 0; m < T.islands.length; m++) {
      const A = T.islands[m]; if (!Track.nearPoly(A, c.x, c.z, P.R + P.L) || (T.layered && Math.abs(A.y - ly) > Track.LAYER) || (c.air && c.y > A.y + A.h + 0.15)) continue;
      if (c.air && !c.snap && Track.polyDist(A, c.x, c.z, pn) < -P.R) { fallStart(c, T, A.y + A.h); return; } // 뛰어서 섬 위에 내려앉음: 코스 밖에 떨어진 것과 같음
      for (let q = 0; q < 2; q++) {
        const k = q ? -P.L : P.L, rx = sy * k, rz = cy * k, dd = Track.polyDist(A, c.x + rx, c.z + rz, pn), pen = P.R - dd; if (pen <= 0) continue;
        const nx = pn.nx, nz = pn.nz; // 섬 바깥쪽 방향
        c.x += nx * pen; c.z += nz * pen;
        const vn = -(c.vx * nx + c.vz * nz);
        if (vn > 0) {
          c.vx += (1 + P.WALL_E) * vn * nx; c.vz += (1 + P.WALL_E) * vn * nz;
          const loss = Math.min(0.5, vn * 0.008) * K.sturdy; c.vx *= 1 - loss; c.vz *= 1 - loss;
          bump(c, vn);
        }
        const tq = rz * nx - rx * nz, mine = go && Math.abs(c.steer) > 0.3 && tq * c.steer > 0; // (방향키를 반대쪽으로 누르고 있으면 저절로 돌리지 않음: 어느 쪽으로 돌아 나갈지는 사람이 정함)
        c.yaw += clamp(0.5 * tq * pen, -0.05, 0.05) + (q === 0 && !mine ? (tq > 0 ? 1 : -1) * 1.5 * h : 0); c.w *= 0.9;
        if (q === 0) c.ct = 0.5;
      }
    }

    // --- 지형지물: 둥근 장애물. 부딪히면 밀려나고, 부딪힌 쪽 속도를 잃음
    if (T.obs.length) {
      const O = T.obs;
      if (T.movers) Track.moveObs(T, T.now);
      for (let m = 0; m < O.length; m++) {
        const ob = O[m], fx = c.x - ob.x, fz = c.z - ob.z, far = ob.r + P.R + P.L;
        if (fx * fx + fz * fz > far * far || Math.abs(ob.y - c.y) > 2) continue;
        if (ob.hole) { if (!c.air && !c.snap && !guard && fx * fx + fz * fz < (ob.r - P.HOLE_RIM) * (ob.r - P.HOLE_RIM)) { holeStart(c, T, ob); return; } continue; } // 바닥 구멍: 부딪히지 않고 빠짐 (뛰어넘을 수 있음)
        for (let q = 0; q < 2; q++) {
          const k = q ? -P.L : P.L, rx = sy * k, rz = cy * k, dx = c.x + rx - ob.x, dz = c.z + rz - ob.z, d2 = dx * dx + dz * dz, D = ob.r + P.R;
          if (d2 >= D * D || d2 < 1e-8) continue;
          const dd = Math.sqrt(d2), nx = dx / dd, nz = dz / dd, pen = D - dd;
          c.x += nx * pen; c.z += nz * pen;
          const vn = -((c.vx - ob.vx) * nx + (c.vz - ob.vz) * nz); // (움직이는 지형지물은 그 속도만큼 더 세게 밀어냄)
          if (vn > 0) {
            c.vx += (1 + P.OBS_E) * vn * nx; c.vz += (1 + P.OBS_E) * vn * nz;
            const loss = Math.min(0.6, vn * 0.035) * K.sturdy;
            c.vx *= 1 - loss; c.vz *= 1 - loss;
            bump(c, vn);
            if (vn > 8) { c.boostT = 0; c.padT = 0; c.miniT = 0; c.ibs = 0; } // 세게 박으면 부스터가 꺼짐
          }
          // 팽이: 닿으면 팽이에서 멀어지는 쪽으로 튕겨 냄 (안 그러면 도망가는 팽이 뒤에 코를 댄 채 원을 따라 끝없이 따라 도는 수가 있음)
          if (ob.bump) { const rel = (c.vx - ob.vx) * nx + (c.vz - ob.vz) * nz; if (rel < P.TOP_BUMP) { c.vx += (P.TOP_BUMP - rel) * nx; c.vz += (P.TOP_BUMP - rel) * nz; } }
          let tq = rz * nx - rx * nz;
          // 다른 지형지물이나 벽에 붙어 있어서 한쪽으로만 지나갈 수 있는 것: 차 머리를 '지나갈 수 있는 쪽'으로 돌려 줌.
          // (닿은 자리만 보고 가까운 쪽으로 돌리면 상자 둘 사이의 홈이나 벽과의 틈으로 코가 들어가서 못 나옴)
          if (q === 0 && (ob.open || ob.cn > 1)) { const side = ob.open || (c.d >= ob.cd ? 1 : -1), turn = side * (ob.lx * cy - ob.lz * sy); if (turn * tq < 0) tq = -tq; else if (tq === 0) tq = turn; }
          const mine = go && !ob.open && ob.cn < 2 && Math.abs(c.steer) > 0.3 && tq * c.steer > 0; // 양쪽이 다 뚫린 지형지물: 방향키를 반대쪽으로 누르고 있으면 저절로 돌리지 않고 누른 쪽으로 돌게 둠 (c.ct)
          c.yaw += clamp(0.5 * tq * pen, -0.05, 0.05) + (q === 0 && !mine ? (tq > 0 ? 1 : -1) * 1.5 * h : 0); // 옆으로 비켜 나가게 차 머리를 돌려 줌
          if (q === 0) c.ct = (ob.open || ob.cn > 1) && tq * c.steer > 0 ? 0 : 0.5; // (한쪽으로만 지나갈 수 있는 것: 막힌 쪽으로 꺾고 있으면 방향키를 안 따름)
        }
      }
    }

    // --- 셔터: 닫혀 있으면 벽. 닫히는 순간 그 밑에 있으면 납작해짐 (셔터 앞에서 다시 출발)
    if (T.timed) {
      const rt = Track.raceT(T);
      for (let m = 0; m < T.gates.length; m++) {
        const L = T.gates[m], G = L.gate;
        if (Track.gateState(G, rt, gs)) continue;
        Track.locate(L, c.x, c.z, null, 0, lk);
        if (lk.end || Math.abs(lk.d) > L.half + 0.5) continue;
        const ds = lk.s - G.s, ext = P.L + P.R; // ext: 차 가운데에서 앞 끝까지
        if (ds <= -ext || ds >= ext) continue;
        if (gs.since < 0.25) { // 막 닫힘: 밑에 깔림
          const k = Math.max(0, Math.round((G.s - 14) / L.ds)), d = clamp(lk.d, -(L.half - 1.5), L.half - 1.5);
          squash(c, L.xs[k] + L.nx[k] * d, L.zs[k] + L.nz[k] * d, Math.atan2(L.tx[k], L.tz[k])); return;
        }
        if (ds < 0) { // 닫힌 셔터에 닿음: 벽처럼 막음
          const tx = L.tx[lk.i], tz = L.tz[lk.i], pen = ds + ext, vn = c.vx * tx + c.vz * tz;
          c.x -= tx * pen; c.z -= tz * pen;
          if (vn > 0) { c.vx -= (1 + P.WALL_E) * vn * tx; c.vz -= (1 + P.WALL_E) * vn * tz; const loss = Math.min(0.5, vn * 0.008) * K.sturdy; c.vx *= 1 - loss; c.vz *= 1 - loss; bump(c, vn); if (vn > 8) { c.boostT = 0; c.padT = 0; c.miniT = 0; c.ibs = 0; } }
        }
      }
      // --- 프레스: 내려오는 순간 밑에 있으면 납작해짐(프레스 14m 앞에서 다시 출발), 내려와 있는 동안은 벽처럼 막음
      for (let m = 0; m < T.presses.length; m++) {
        const Pr = T.presses[m], ax = c.x - Pr.x, az = c.z - Pr.z, u = ax * Pr.tx + az * Pr.tz, v = ax * Pr.nx + az * Pr.nz, hu = Pr.len / 2, hv = Pr.w / 2, ext = P.L + P.R;
        if (Math.abs(u) > hu + ext || Math.abs(v) > hv + P.R || Math.abs(c.y - Pr.y) > 3) continue;
        Track.pressState(Pr, rt, ps);
        if (ps.slam && Math.abs(u) < hu + 0.6 && Math.abs(v) < hv + 0.3) {
          if (Pr.C !== T) { const L = Pr.C, k = Math.max(0, Math.round((Pr.s - 14) / L.ds)), e = clamp(v + Pr.d, -Math.max(0, L.hr[k] - 2), Math.max(0, L.hl[k] - 2)); squash(c, L.xs[k] + L.nx[k] * e, L.zs[k] + L.nz[k] * e, Math.atan2(L.tx[k], L.tz[k])); return; }
          const lim = Math.max(0, T.hw[Pr.i] - 2.5), g = Track.freeAt(T, Pr.s - 14, clamp(c.d, -lim, lim));
          squash(c, g.x, g.z, g.yaw); return;
        }
        if (!ps.solid) continue;
        const pu = hu + ext - Math.abs(u), pv = hv + P.R - Math.abs(v); // 앞뒤 · 옆으로 파고든 깊이: 덜 파고든 쪽으로 밀어냄
        const nx = pu < pv ? Pr.tx * Math.sign(u || 1) : Pr.nx * Math.sign(v || 1), nz = pu < pv ? Pr.tz * Math.sign(u || 1) : Pr.nz * Math.sign(v || 1), pen = Math.min(pu, pv);
        c.x += nx * pen; c.z += nz * pen;
        const vn = -(c.vx * nx + c.vz * nz);
        if (vn > 0) { c.vx += (1 + P.WALL_E) * vn * nx; c.vz += (1 + P.WALL_E) * vn * nz; const loss = Math.min(0.5, vn * 0.008) * K.sturdy; c.vx *= 1 - loss; c.vz *= 1 - loss; bump(c, vn); if (vn > 8) { c.boostT = 0; c.padT = 0; c.miniT = 0; } }
      }
      // --- 기차: 닿으면 납작해짐 (건널목 조금 앞에서 다시 출발)
      for (let m = 0; m < T.trains.length; m++) {
        const R = T.trains[m], ax = c.x - R.x0, az = c.z - R.z0, u = ax * R.tx + az * R.tz;
        if (u < 0 || u > R.len || Math.abs(ax * R.tz - az * R.tx) > R.hw + 0.74 * (P.L + P.R) || !Track.trainOn(R, u - 1, u + 1, rt)) continue;
        let sk = c.s; // 다시 출발할 자리: 내가 지나던 건널목의 앞
        for (let q = 0; q < R.xs.length; q++) { let dk = R.xs[q].s - c.s; if (dk < -T.len / 2) dk += T.len; else if (dk > T.len / 2) dk -= T.len; if (Math.abs(dk) < 30) sk = R.xs[q].s; }
        const lim = Math.max(0, T.hw[c.hi >= 0 ? c.hi : 0] - 2.5), g = Track.freeAt(T, sk - P.FLAT_BACK, clamp(c.d, -lim, lim));
        squash(c, g.x, g.z, g.yaw); return;
      }
    }

    // --- 길 가장자리(낭떠러지 · 끊긴 길): 바퀴가 걸쳐 있으면 달리고, 무게중심이 나가면 넘어가고, 바퀴가 하나도 안 닿으면 날아감 (edgeStep).
    // 점프해서 나간 것은 길 높이보다 0.6m, 굴러 나간 것은 EDGE_LIP보다 낮아질 때까지는 그대로 날아감 (그 전에 길 위로 돌아오면 그냥 착지)
    const hang = T.hasCliff && !c.snap ? edgeStep(c, T, c.x, c.z, sy, cy, c.hi, c.ly, c.air, h, c.edge > -9 ? c.vx * c.edX + c.vz * c.edZ : 0) : 0, over = hang > 1, ex = c.x - c.edX * (c.edge + 0.05), ez = c.z - c.edZ * (c.edge + 0.05); // (ex, ez): 가장 가까운 길 끝
    if (c.trip) { c.vx -= c.edX * c.trip; c.vz -= c.edZ * c.trip; c.trip = 0; } // 밑바닥이 길 끝에 걸림
    if (over) {
      if (hang === 3 && !c.air) { c.air = 1; c.airT = 0; c.off = 1; c.offY = fo.y; c.vy = clamp(c.vy, -6, 2); tipOff(c); }
      if (c.off && Math.abs(fo.y - c.offY) < 1) c.offY = fo.y; // (비탈길: 나란히 가는 길 끝의 높이를 따라감. 훌쩍 다르면 아래로 지나가는 다른 길이므로 그대로)
      if (c.air ? c.y < (c.off ? c.offY - P.EDGE_LIP : fo.y - 0.6) || (c.off && c.tip > P.TIP_MAX) : c.tip > P.TIP_MAX) { // (굴러 나가 떠 있는 동안에도 다 넘어갔으면 떨어진 것: 옆으로 누운 채 길에 다시 내려앉지 않게)
        // (fo.y: 떨어진 길의 높이. 끊어진 다리처럼 밑으로 다른 길이 지나가면 그 길을 뚫고 내려가지 않게 땅 0m에 멈춤)
        const vn = 2 - (c.vx * c.edX + c.vz * c.edZ); if (vn > 0) { c.vx += c.edX * vn; c.vz += c.edZ * vn; } // (절벽 면에 끼어 떨어지지 않게 바깥으로 조금)
        fallStart(c, T, T.ledge || (T.lv && c.hi >= 0 && (T.lv[c.hi] & 1)) ? 0 : undefined); return;
      }
    }
    // 점프해서 벽을 넘어 코스 밖으로 나감: 벽 꼭대기 높이 밑으로 내려오면 떨어진 것 (땅에 떨어졌다가 복귀)
    if (c.air && !over && !c.snap && overWall(T, c.x, c.z, c.hi, c.ly) && c.y < fo.y + 1.15) { fallStart(c, T, 0); return; }

    // --- 높이: 땅을 따라가다가, 땅이 발밑에서 꺼지면(점프대 끝) 떠올라서 포물선으로 날아감
    const edgy = hang === 2 || (over && c.off); // 걸쳐 있거나 굴러 나간 동안은 차 밑이 아니라 가장 가까운 길 끝의 높이 (갈림길 끝에서 옆 본 코스의 높이로 튀지 않게)
    let gy = Track.groundAt(T, edgy ? ex : c.x, edgy ? ez : c.z, c.hi, loc, c.snap ? null : c.ly); // c.ly: 내가 달리던 길의 높이 (위아래로 겹친 곳에서 층을 고르는 기준)
    const odd = edgy && Math.abs(gy - c.ly) > 0.6; if (odd) gy = c.ly; // (그 끝이 다른 높이의 길이면 내 높이 그대로. 날고 있었으면 거기 내려앉지도 않음)
    c.hi = loc.i; c.s = loc.s; c.d = loc.d; c.ly = gy;
    if (c.snap) { c.snap = 0; c.y = gy; c.vy = 0; c.air = 0; }
    if (c.air) {
      c.vy -= G * h; c.y += c.vy * h; c.airT += h;
      if (c.y <= gy && hang < 3 && !(odd && c.off)) { if (c.vy < -6) c.ev |= 8; c.y = gy; c.air = 0; c.off = 0; } // 착지 (vy는 그대로 둬서 바로 다시 뜨지 않게). 바퀴가 하나도 길에 안 닿으면 착지하지 않음
    } else {
      const vg = (gy - c.y) / h; // 땅을 따라갈 때의 위아래 속도
      if (c.vy - G * h > vg + 3 && speed > 5) { c.air = 1; c.airT = 0; if (c.lift) { c.vy += c.lift; c.lift = 0; } if (c.toss > 0) { c.vy = c.toss; c.toss = -1; } c.vy -= G * h; c.y += c.vy * h; if (c.vy > 3) c.ev |= 16; }
      else {
        const s2 = Math.hypot(c.vx, c.vz);
        if (s2 > 1 && go) { const k = 1 - P.SLOPE * (T.grav || 1) * clamp(vg / s2, -0.4, 0.4) * h / s2; c.vx *= k; c.vz *= k; }
        // 차는 땅에 붙어 가지만, '위로 솟는 속도'는 천천히만 붙음: 긴 점프대에서는 다 붙고,
        // 짧은 턱(높이가 끊긴 곳 · 점프대 뒷면을 비스듬히 넘을 때)에서는 거의 안 붙어서 하늘로 튀지 않음
        c.vy = vg > c.vy ? Math.min(vg, c.vy + P.VY_UP * h) : vg;
        c.y = gy;
      }
    }
    if (!over) wayMark(c, T);

    // --- 부스터 발판: 밟는 순간 속도가 붙고 잠깐 부스터
    if (T.pads.length) {
      let on = 0;
      if (!c.air) for (let i = 0; i < T.pads.length; i++) {
        const q = T.pads[i];
        if (q.link) { const ax = c.x - q.x, az = c.z - q.z; if (Math.abs(ax * q.tx + az * q.tz) < q.len * 0.5 && Math.abs(ax * q.tz - az * q.tx) < q.w * 0.5) { on = 1; break; } }
        else if (Math.abs(c.s - q.s) < q.len * 0.5 && Math.abs(c.d - q.d) < q.w * 0.5) { on = 1; break; }
      }
      if (on && !c.pad && go) {
        const v = Math.hypot(c.vx, c.vz);
        if (v > 3 && c.vx * sy + c.vz * cy > 0) { const k = Math.max(1, Math.min((c.boostT > 0 ? P.VSTACK : P.VBOOST) * K.v, v + P.PAD_KICK) / v); c.vx *= k; c.vz *= k; }
        c.padT = P.PAD_T; c.ev |= 32;
      }
      c.pad = on;
    }

    // --- 바나나 껍질: 밟으면 뱅글 돌면서 느려짐. 점프 중에는 넘어감. (바나나를 치우는 건 부른 쪽이 함: c.ev & 64, c.ban)
    if (T.bananas.length && inp.go && !c.air && c.banT <= 0 && c.ghostT <= 0) {
      const B = T.bananas, gone = T.banGone, r2 = P.BAN_R * P.BAN_R;
      for (let i = 0; i < B.length; i++) {
        if (gone[i]) continue;
        const b = B[i], dx = b.x - c.x, dz = b.z - c.z;
        if (dx * dx + dz * dz > r2 || Math.abs(b.y - c.y) > 1) continue;
        c.ban = i; c.ev |= 64; spinOut(c);
        break;
      }
    }
  }

  // 뱅글 돌면서 느려짐 (바나나를 밟음 · 아이템전에서 로켓에 맞음: items.js). guard: 도는 동안과 그 뒤 이만큼(초)은 낭떠러지 쪽에도 벽이 있는 셈 쳐서, 맞았다고 떨어지는 일은 없게 함
  function spinOut(c, guard) {
    const K = c.K || TYPES[0];
    c.spinT = P.SPIN_T; c.banT = P.SPIN_T + P.BAN_SAFE; if (guard) c.guardT = P.SPIN_T + guard;
    const keep = K.sturdy === 1 ? P.SPIN_KEEP : 1 - (1 - P.SPIN_KEEP) * K.sturdy; c.vx *= keep; c.vz *= keep; c.boostT = 0; c.padT = 0; c.miniT = 0; c.ibs = 0; c.drift = 0; c.driftT = 0; afterDriftOff(c);
  }

  // 슬립스트림: 앞차 바로 뒤(바람이 갈라진 자리)에 붙어 달리면 잠시 뒤 최고 속도 · 가속이 올라감. 프레임마다(또는 서버 틱마다) 부름.
  // list: 다른 차들 [{x, z, vx, vz, y}], dt: 지난 시간(초). 지금 바람길 안에 있으면 true
  function wake(c, list, dt) {
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), sp = Math.hypot(c.vx, c.vz);
    let inside = false;
    if (sp > 15 && !c.air && c.spinT <= 0) for (let i = 0; i < list.length; i++) {
      const o = list[i]; if (!o || o === c) continue;
      const dx = o.x - c.x, dz = o.z - c.z, f = dx * sy + dz * cy; // 앞으로 떨어진 거리
      if (f < P.SLIP_NEAR || f > P.SLIP_FAR || Math.abs(dz * sy - dx * cy) > P.SLIP_W + f * 0.06 || Math.abs((o.y || 0) - c.y) > 1.5) continue;
      const ov = Math.hypot(o.vx, o.vz);
      if (ov < 12 || (o.vx * sy + o.vz * cy) / ov < 0.85) continue; // 앞차도 같은 방향으로 달리고 있어야 함
      inside = true; break;
    }
    c.slipC = inside ? Math.min(P.SLIP_CHARGE, c.slipC + dt) : Math.max(0, c.slipC - dt * 2);
    if (inside && c.slipC >= P.SLIP_CHARGE) { if (c.slipT <= 0) c.ev |= 128; c.slipT = P.SLIP_KEEP; }
    return inside;
  }

  // 출발 부스터: 출발 신호에 맞춰 부스터 버튼을 누르면 받음. level 2 = 딱 맞춤, 1 = 조금 어긋남. 확 튀어 나가지 않고 0에서부터 부스터의 힘으로 붙음 (카러플과 같음: 1.3초쯤에 200km/h)
  function startBoost(c, level) {
    c.boostT = Math.max(c.boostT, level >= 2 ? 1.35 : 0.6);
    c.ev |= 1;
  }

  function flagsOf(c, extra) {
    return (c.drift < 0 ? F.DRIFT_L : 0) | (c.drift > 0 ? F.DRIFT_R : 0) | (c.boostT > 0 || c.padT > 0 ? F.BOOST : 0) | (c.miniT > 0 && (c.mk || c.ibs > 0) ? F.MINI : 0) | (c.ghostT > 0 ? F.GHOST : 0) | (c.air ? F.AIR : 0) | (c.spinT > 0 ? F.SPIN : 0) | (c.rail ? F.RAIL : 0) | (c.flatT > 0 ? F.FLAT : 0) | (c.fallT > 0 ? F.FALL : 0) | (c.dd ? F.DRAG : 0) | (c.exOn ? F.EX : 0) | (extra || 0);
  }

  // ---------- 다른 차 (Proxy) ----------
  // 받은 소식은 조금 과거의 것이라서, 속도와 회전 속도로 '지금 위치'를 이어 계산해요.
  // 새 소식이 와서 위치가 달라지면 한 번에 옮기지 않고, 어긋난 만큼(ex, ez, eyaw)을 짧은 시간에 걸쳐 줄여요.
  // 그 차의 소식이 끊기면(폰의 와이파이가 잠깐 끊김) 세워 두지 않고 길을 따라 계속 달리게 하다가(GAP.RUN까지) 천천히 멈춰요: 돌아왔을 때 실제 자리와 거의 맞아서 티가 안 남.
  const GAP = {
    ROAD: 0.2, FULL: 0.5, // 마지막 소식이 이보다 오래되면(초) '돌던 대로'에서 '길을 따라'로 옮겨 가기 시작 · 다 옮겨 감 (그보다 오래 돌던 대로 두면 굽이 끝에서 길 밖으로 나감)
    RUN: 1, STOP: 0.35,   // 여기까지는 달리던 빠르기 그대로, 그 뒤에는 이 시간마다 약 1/3로 느려짐
    SLIDE: 8,             // 이보다 많이 어긋난 동안은 이만큼 어긋났을 때의 빠르기(SLIDE × BLEND m/s)로만 따라잡음
    MAX: 2,               // 늦게 온 소식을 이어 계산해 주는 한도
    JUMP: 12, FAR: 45,    // 어긋난 거리(m)가 JUMP를 넘는데 달려서 갈 수 없는 거리면 순간이동(복귀 · 웜홀)으로 보고 바로 옮김. FAR를 넘으면 언제나 바로
  };

  // dt초 동안 이동: 속도 방향도 회전 속도 w만큼 같이 돈다고 봄
  function coast(o, dt) {
    const a = (o.wv != null ? o.wv : o.w) * dt; // 드리프트 중에는 차 머리(w)와 가는 방향(wv)이 도는 빠르기가 다름
    o.yaw += o.w * dt;
    if (Math.abs(a) < 1e-5) { o.x += o.vx * dt; o.z += o.vz * dt; return; }
    const sh = Math.sin(a * 0.5), ch = Math.cos(a * 0.5);
    o.x += (o.vx * ch + o.vz * sh) * dt; o.z += (o.vz * ch - o.vx * sh) * dt;
    const s = Math.sin(a), c = Math.cos(a), vx = o.vx * c + o.vz * s, vz = o.vz * c - o.vx * s;
    o.vx = vx; o.vz = vz;
  }

  // 소식이 끊긴 차가 갈 방향: 지금 달리는 길(지름길 위면 그 길)의 조금 앞을 봄. 길 가운데에서 떨어진 줄은 그대로 지킴
  const gp = { i: 0, s: 0, d: 0, nx: 0, nz: 0 };
  function roadAhead(p, T, sp) {
    let R = T, i = p.hi >= 0 ? p.hi : 0, d = (p.x - T.xs[i]) * T.nx[i] + (p.z - T.zs[i]) * T.nz[i];
    if (p.flags & F.RAIL || Math.abs(d) > (d > 0 ? T.hl : T.hr)[i] + 1) { // 본 코스 밖: 지름길 · 레일 위인지
      let k = p.flags & F.RAIL ? -1 : Track.linkAt(T, p.x, p.z, gp);
      if (k < 0) for (let j = 0; j < T.links.length && k < 0; j++) if (T.links[j].rail) { Track.locate(T.links[j], p.x, p.z, null, 0, gp); if (!gp.end && Math.abs(gp.d) < 3) k = j; }
      if (k >= 0) { R = T.links[k]; i = gp.i; d = gp.d; } else if (!(p.flags & F.RAIL)) return null; // (길이 아닌 곳: 가던 대로)
    }
    const j = i + Math.round(clamp(sp * 0.3, 6, 40) / R.ds), n = R === T ? j % T.N : Math.min(R.N - 1, j);
    if (p.vx * R.tx[i] + p.vz * R.tz[i] < sp * 0.3) return null; // 거꾸로 가거나 옆으로 미끄러지는 중
    const l = Math.max(0, R.hl[n] - 1.5), r = Math.max(0, R.hr[n] - 1.5), e = clamp(d, -r, l);
    return Math.atan2(R.xs[n] + R.nx[n] * e - p.x, R.zs[n] + R.nz[n] * e - p.z);
  }
  // dt초 진행. old: 이 차의 소식이 만들어진 지 얼마나 됐는지(초)
  function runOn(p, dt, old, T) {
    if (old > GAP.ROAD) {
      const sp = Math.hypot(p.vx, p.vz), k = clamp((old - GAP.ROAD) / (GAP.FULL - GAP.ROAD), 0, 1);
      if (T && sp > 5 && !(p.flags & (F.FALL | F.FLAT)) && !(p.flags & F.AIR && p.y > p.gy + 0.3)) {
        const to = roadAhead(p, T, sp);
        if (to != null) {
          const dir = Math.atan2(p.vx, p.vz), turn = clamp(wrap(to - dir) / 0.2, -4, 4);
          p.wv += (turn - p.wv) * k; p.w += (turn + clamp(wrap(dir - p.yaw) / 0.25, -4, 4) - p.w) * k; // (차 머리도 가는 쪽으로 천천히 폄: 드리프트하던 채로 미끄러져 가지 않게)
        }
      }
      if (old > GAP.RUN) { const q = Math.exp(-dt / GAP.STOP); p.vx *= q; p.vz *= q; p.w *= q; p.wv *= q; }
    }
    coast(p, dt);
  }

  function proxyNew() {
    return { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0, y: 0, vy: 0, gy: 0, gz: 1, hi: -1, wv: 0, sd: 0, sT: -1, flags: 0, ex: 0, ez: 0, eyaw: 0, t: -1,
      sx: 0, sz: 0, sv: 0, // 마지막 소식에 적힌 자리 · 빠르기 (순간이동인지 볼 때 씀)
      dx: 0, dz: 0, dyaw: 0, // 화면에 그리고 충돌에 쓰는 위치 (= 계산 위치 + 어긋난 만큼)
      bumpT: -1, bvx: 0, bvz: 0,
      m: 1 }; // m: 그 차의 무게 (카트 종류의 mass. 부르는 쪽이 넣어 둠)
  }
  // 새 소식 적용. s = { x, z, yaw, vx, vz, w, flags, t, y, vy }: t는 그 위치가 만들어진 서버 시각(ms), now는 지금 서버 시각(ms). T(코스)를 주면 오래된 소식은 길을 따라 이어 계산
  function proxySample(p, s, now, T) {
    if (s.t <= p.t) { if (s.t === p.t) p.flags = s.flags; return; } // 이미 받은 자리 (그 차의 폰이 잠깐 조용함): 서버가 붙이는 표시(완주 · 끊김 · 방패)만 새로 함
    const first = p.t < 0, off = F.FALL | F.FLAT;
    const oldX = p.x + p.ex, oldZ = p.z + p.ez, oldYaw = p.yaw + p.eyaw, landed = (p.flags & off) && !(s.flags & off); // landed: 떨어졌거나 깔렸다가 다시 출발하는 자리로 옮겨짐
    const sv = Math.hypot(s.vx, s.vz), warped = Math.hypot(s.x - p.sx, s.z - p.sz) > Math.max(75, sv * 1.3, p.sv * 1.3) * (s.t - p.t) / 1000 + 3; // 지난 소식의 자리에서 달려서 올 수 없는 거리
    p.x = p.sx = s.x; p.z = p.sz = s.z; p.sv = sv; p.yaw = s.yaw; p.vx = s.vx; p.vz = s.vz; p.w = s.w; p.flags = s.flags; p.t = s.t;
    // 가는 방향이 도는 빠르기: 지난 소식과 이번 소식의 속도 방향을 비교해서 구함
    if (s.vx * s.vx + s.vz * s.vz > 16) {
      const dir = Math.atan2(s.vx, s.vz), gap = s.t - p.sT;
      p.wv = p.sT >= 0 && gap > 5 && gap < 250 ? clamp(wrap(dir - p.sd) / (gap / 1000), -7, 7) : s.w;
      const q = wrap(s.yaw - dir); // 가는 방향에서 차 머리까지의 각: 미끄러짐이 끝나며 차 머리 쪽으로 도는 것은 그대로 이어 계산
      if (Math.abs(p.wv) > Math.abs(s.w) + 2.5 && !(p.wv * q > 0 && Math.abs(p.wv) < P.GRIP * Math.abs(q) + 1)) p.wv = s.w; // 차 머리는 그만큼 안 도는데 가는 방향만 확 꺾임 = 부딪혀서 튕긴 것. 계속 도는 것으로 보면 다른 폰에서 그 차가 1~2m 휙 날아가 보이고, 안 닿은 차까지 침
      p.sd = dir; p.sT = s.t;
    } else { p.wv = s.w; p.sT = -1; }
    // 소식이 만들어진 때부터 지금(내 계산 시각)까지를 이어서 계산. 지연이 거의 없으면(같은 기기의 연습 · 좋은 와이파이) 소식이 내 계산 시각보다
    // 조금 '미래'일 수 있어서 그만큼은 거꾸로 당김 (0에서 자르면 다른 차가 늘 30cm쯤 앞서 그려짐)
    const age = clamp((now - s.t) / 1000, -0.05, GAP.MAX);
    if (s.y != null) { p.y = s.y; p.vy = s.vy || 0; if (s.flags & (F.AIR | F.FALL)) { const G = P.G * p.gz; p.y += p.vy * age - 0.5 * G * age * age; p.vy -= G * age; } } // (p.gz: 코스의 중력 배율, proxyStep이 넣어 둠)
    // 방금 내 화면에서 부딪혔는데 이 소식이 그 전 것이면, 부딪혀서 바뀐 속도를 여기에도 반영
    if (p.bumpT >= 0) {
      if (s.t < p.bumpT + 40) { p.vx += p.bvx; p.vz += p.bvz; const pre = clamp((s.t - p.bumpT) / 1000, -0.25, 0); p.x += p.bvx * pre; p.z += p.bvz * pre; } // (밀린 것은 부딪힌 때부터만: 바로 아래에서 소식이 만들어진 때부터 이어 계산하므로 그 전 몫을 뺌)
      else p.bumpT = -1;
    }
    coast(p, Math.min(age, GAP.ROAD));
    for (let a = GAP.ROAD; a < age; a += 1 / 60) { if (T) { Track.locate(T, p.x, p.z, p.hi, 30, gp, p.y); p.hi = gp.i; } runOn(p, Math.min(1 / 60, age - a), a + 1 / 120, T); }
    const jump = Math.hypot(oldX - p.x, oldZ - p.z);
    if (first || landed || jump > GAP.FAR || (jump > GAP.JUMP && warped)) { p.ex = p.ez = p.eyaw = 0; } // 처음이거나 순간이동(복귀)이면 바로 옮김
    else { p.ex = oldX - p.x; p.ez = oldZ - p.z; p.eyaw = wrap(oldYaw - p.yaw); }
    p.dx = p.x + p.ex; p.dz = p.z + p.ez; p.dyaw = p.yaw + p.eyaw;
  }
  // h초 진행. T를 주면 높이도 계산: 땅에 붙어 있거나, 날고 있으면 포물선
  function proxyStep(p, h, now, T) {
    if (p.t < 0) return;
    runOn(p, h, (now - p.t) / 1000, T);
    const e = Math.hypot(p.ex, p.ez), k = Math.exp(-P.BLEND * h * (e > GAP.SLIDE ? GAP.SLIDE / e : 1)); // (많이 어긋났으면 한 번에 휙 옮기지 않고 0.2 ~ 0.3초에 걸쳐 미끄러져 돌아옴)
    p.ex *= k; p.ez *= k; p.eyaw *= Math.exp(-P.BLEND * h);
    p.dx = p.x + p.ex; p.dz = p.z + p.ez; p.dyaw = p.yaw + p.eyaw;
    if (T) {
      const gy = Track.rideY(T, p.dx, p.dz, p.y, Track.groundAt(T, p.dx, p.dz, p.hi, loc, p.y), loc); p.hi = loc.i; // (다른 차도 자기 높이에 가까운 층의 길을 따라감)
      p.gz = T.grav || 1;
      if (p.flags & (F.AIR | F.FALL)) { p.vy -= P.G * p.gz * h; p.y += p.vy * h; if (p.y < gy && !(p.flags & F.FALL)) p.y = gy; } else p.y = gy; // (낭떠러지에서 떨어지는 차는 길 높이에서 멈추지 않음)
      p.gy = gy;
    }
  }

  // ---------- 차끼리 충돌 ----------
  // 부딪힌 두 차가 주고받는 충격 → jv (둘 사이의 속도가 이만큼 바뀜. 무게에 따라 나눠 받음). v: 다가가던 빠르기, (nx, nz): 상대에게서 나를 보는 방향, (as, ac) · (bs, bc): 두 차 머리의 sin · cos
  // 더 튕기는 것(CAR_POP)은 옆으로 부딪힌 만큼만, 옆으로만: 앞뒤 속도는 안 건드려서 앞차가 공짜로 빨라지거나 뒤차가 더 느려지지 않음. k: 그 정도 (공중 0, 미끄러운 길은 그 접지력만큼: 멀리 밀려나므로)
  const jv = { x: 0, z: 0 };
  function clash(v, nx, nz, as, ac, bs, bc, k) {
    const hx = as + bs, hz = ac + bc, m = Math.hypot(hx, hz) || 1, side = (nx * hz - nz * hx) / m, q = Math.min(1, v / P.CAR_POP_V), pop = P.CAR_POP * k * q * q * side / m, J = (1 + P.CAR_E) * v;
    jv.x = J * nx + pop * hz; jv.z = J * nz - pop * hx;
  }
  // 차 c가 충격 (jx, jz)를 받음 (속도 변화). 옆으로 받은 만큼 접지력이 그 길의 평소 접지력(c.gk: 기울어진 굽이는 더 셈)에서 잠깐 빠져서 미끄러져 나감. 상대 폰이 알려 준 충격('bump')도 이것으로 받음
  function shove(c, jx, jz) {
    c.vx += jx; c.vz += jz;
    const g = P.GRIP * (c.gk || 1) * (c.K || TYPES[0]).grip * (1 - P.CAR_SLIDE * Math.min(1, Math.abs(jx * Math.cos(c.yaw) - jz * Math.sin(c.yaw)) / (0.5 * P.CAR_POP + 1e-6)));
    if (!c.air && c.grip > g) c.grip = g;
  }
  // a = 내 차, b = 다른 차(Proxy). 겹치면 서로 물러나고 튕기는데, 무게(카트 종류의 mass, Proxy는 b.m)에 따라 나눔:
  // 가벼운 쪽이 더 많이 물러나고 더 세게 튕김 (같은 무게면 반씩).
  // 내 차는 여기서 바로 바뀌고, 상대 Proxy도 상대가 받을 만큼 바꿔 둠(상대 폰도 같은 계산을 하므로 곧 실제 소식과 맞아떨어짐).
  // res = { hit, jx, jz, ox, oz }: 이번에 내 차가 받은 충격(속도 변화)과 상대가 받은 충격 (상대 폰에 알릴 때 씀)
  function collide(a, b, res, now) {
    res.hit = false; res.jx = 0; res.jz = 0; res.ox = 0; res.oz = 0;
    if (a.rail || (b.flags & F.RAIL)) return res; // 레일을 타는 차는 서로 지나감
    if (Math.abs(a.y - b.y) > 1.2) return res; // 한쪽이 점프 중이면 지나감
    const dx0 = a.x - b.dx, dz0 = a.z - b.dz, far = 2 * (P.R + P.L);
    if (dx0 * dx0 + dz0 * dz0 > far * far || b.ex * b.ex + b.ez * b.ez > 9) return res; // (뒤쪽: 소식이 끊겼다 이어져서 제자리로 미끄러져 가는 중. 지나가며 치지 않게)
    const asy = Math.sin(a.yaw), acy = Math.cos(a.yaw), bsy = Math.sin(b.dyaw), bcy = Math.cos(b.dyaw), D = 2 * P.R;
    const ma = (a.K || TYPES[0]).mass, mb = b.m || 1, wa = mb / (ma + mb), wb = ma / (ma + mb); // 내 몫 · 상대 몫 (같은 무게면 둘 다 0.5)
    const pop = a.air || (b.flags & F.AIR) ? 0 : a.icy || 1;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const ka = i ? -P.L : P.L, kb = j ? -P.L : P.L;
      const dx = a.x + asy * ka - (b.dx + bsy * kb), dz = a.z + acy * ka - (b.dz + bcy * kb), d2 = dx * dx + dz * dz;
      if (d2 >= D * D || d2 < 1e-8) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = D - d;
      a.x += nx * pen * wa; a.z += nz * pen * wa;
      b.ex -= nx * pen * wb; b.ez -= nz * pen * wb; b.dx -= nx * pen * wb; b.dz -= nz * pen * wb;
      const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (vn < 0) {
        clash(-vn, nx, nz, asy, acy, bsy, bcy, pop); const jx = jv.x * wa, jz = jv.z * wa, ox = -jv.x * wb, oz = -jv.z * wb;
        shove(a, jx, jz);
        b.vx += ox; b.vz += oz;
        if (b.bumpT < 0 || now - b.bumpT > 60) { b.bumpT = now; b.bvx = ox; b.bvz = oz; } else { b.bvx += ox; b.bvz += oz; }
        // 맞은 자리가 차 앞쪽인지 뒤쪽인지에 따라 차가 살짝 돎
        a.w += clamp(P.BUMP_W / P.SIZE * (acy * ka * jx - asy * ka * jz), -4 * P.BUMP_W, 4 * P.BUMP_W);
        res.hit = true; res.jx += jx; res.jz += jz; res.ox += ox; res.oz += oz;
      }
    }
    return res;
  }

  // ---------- 자동 운전 (봇 · 테스트) ----------
  // 봇이 익시드를 쓸 때: 반 개 넘게 찼고, 거의 곧은 길에서 차가 길을 따라 똑바로 갈 때 (굽이에서 쓰면 바깥으로 밀림)
  const EX_AT = 0.55;
  function exceedNow(c, inp, bend, err) { return c.ex >= EX_AT && !c.exOn && !c.drift && !inp.brake && !inp.hold && bend < 0.35 && Math.abs(err) < 0.12; }
  // opt.ai가 있으면 학습한 신경망이 운전함 (봇: BOT.config가 넣어 줌). 없으면 규칙으로 운전함 (검사 도구 · 신경망을 못 불렀을 때)
  function autoDrive(c, inp, T, opt) {
    if (opt && opt.ai && BOT.brain) return BOT.brain.drive(opt.ai, c, inp, T, opt.cars);
    c.cap = 0; script(c, inp, T, opt);
    if (c.cap > 0 && inp.go && !c.rail && !(c.air && c.toss < 0)) { const sp = Math.hypot(c.vx, c.vz); if (sp > c.cap) { const k = Math.max(c.cap / sp, 1 - (c.boostT > 0 || c.padT > 0 ? 2 : 0.8) * P.H); c.vx *= k; c.vz *= k; } } // 바로 앞차에 막혀 있음: 들이받지 않게 발을 뗌 (부스터 · 발판으로 빨라지는 중이면 브레이크까지)
  }
  // 지금 두 손을 떼면 잠시 뒤 차가 어디에(ld.x, ld.z) 어느 쪽을 보고(ld.yaw) 있을지, 그때까지 가는 거리(ld.len). 미끄러지는 중이면 그 미끄러짐이 끝날 때, 아니면 0.35초 뒤 (step의 식을 큼직하게 이어 봄)
  const ld = { x: 0, z: 0, yaw: 0, len: 0 };
  function leadOf(c, sp) {
    const H = 1 / 40, side = c.drift || c.dd; let b = c.slip, w = -c.w, y = c.yaw, x = c.x, z = c.z, L = 0, v = sp, sl = !!side, end = side ? 1.8 : 0.35, k = c.grip, wd = c.al > 0 && c.sh ? P.SHORT_IN : P.TURN_IN; const g = P.GRIP * (c.K || TYPES[0]).grip;
    if (c.air) end = 0;
    for (let t = 0; t < end; t += H) {
      let path; const ab = Math.abs(b);
      if (sl) {
        const up = freeUp(ab, v); path = b * (1 + P.PATH_2 * b * b) * Math.min(1, v / P.PATH_V) * P.PATH_F * (c.op ? P.PATH_FO : 1) * (c.icy ? P.ICE_DRIFT : 1);
        w -= up * b * H; v += (Math.min(v, P.SLIDE_VF) - v) * P.SLIDE_KF * Math.sin(b) * Math.sin(b) * H;
        const short = c.mt + t > P.SHORT_T && ab < P.SHORT_ON;
        if (short || (ab < P.SLIDE_END && (w - path) * b < 0 && c.mt + t > P.SLIDE_MIN_T)) { sl = false; k = g * (short ? P.SHORT_GRIP : P.END_GRIP) / P.GRIP; end = t + (short ? 0.6 : 0.35); wd = short ? P.SHORT_IN : P.END_IN; }
      } else { path = k * b; k += (g - k) * (side ? P.END_BACK : P.GRIP_BACK) * H; w -= w * wd * H; }
      b += (w - path) * H; y -= w * H; const d = y + b; x += Math.sin(d) * v * H; z += Math.cos(d) * v * H; L += v * H;
    }
    ld.x = x; ld.z = z; ld.yaw = y; ld.len = L; return ld;
  }
  // 조금 앞의 중심선을 보고 조향. 굽이에서는 방향이 맞을 때까지 드리프트를 누르고, 곧은 길에서는 부스터.
  function script(c, inp, T, opt) {
    const o = opt || {}, sp = Math.hypot(c.vx, c.vz), K = o.k || AUTO, gain = K.gain / (c.K || TYPES[0]).turn; // (잘 도는 카트는 방향키를 덜 꺾음: 사람이 그 차에 맞춰 꺾는 것처럼. 기본 카트는 그대로)
    inp.hold = false;
    const i0 = c.hi >= 0 ? c.hi : 0, skew = T.hl !== T.hr; // skew: 좌우 폭이 다른 코스 (widths)
    if (T.routes.length && Math.abs(c.d) < 120 && islandDrive(c, inp, T, o, K, gain, sp, -1)) return; // 섬 사이로 난 길
    const offMain = T.links.length && Math.abs(c.d) > (c.d > 0 ? T.hl : T.hr)[i0] + 1; // 본 코스 밖 (부딪혀 밀리거나 거기서 떨어졌다 다시 출발해서, 안 고른 지름길 위에 있을 수 있음)
    if ((o.cut || o.easy || offMain) && T.links.length) { // 지름길로 가는 봇: 지름길 위에 있으면 그 길의 중심선을 따라감
      for (let m = 0; m < T.links.length; m++) {
        const k = T.lorder[m], L = T.links[k];
        if (L.dead || (L.rail && !L.door)) continue; // 막힌 길 · 레일은 따라가지 않음 (문이 있는 레일은 지름길처럼 줄을 맞춰 들어감)
        const mine = !L.nobot && (L.parent >= 0 ? rnd01(k * 7 + Math.round((o.lane || 0) * 10)) > 0.5 : (L.long ? o.easy : o.cut) && (!L.split || o.fork)); // (갈림길에서 또 갈라지는 길은 봇마다 정해진 대로 절반쯤) 뛰어넘어야 하는 길은 안 감. 멀리 돌아가는 쉬운 길은 쉬운 길로 가는 봇(o.easy)만, 길이가 같은 갈림길은 봇의 절반만
        if (!mine && !offMain) continue;
        Track.locate(L, c.x, c.z, null, 0, lk);
        if (!mine && (lk.end || Math.abs(lk.d) > L.half + 0.5 || lk.s > L.len - 8)) continue; // 안 고른 길은 이미 그 위에 올라와 있을 때만 끝까지 따라감 (본 코스 쪽으로 꺾으면 난간 없는 다리에서 떨어지기를 되풀이함)
        if (lk.end && lk.i === 0) { // 입구에 닿기 조금 전부터 그 길 쪽으로 줄을 맞춤 (빠르게 달려오면 갈라지는 곳에서 꺾기엔 늦음)
          const ax = c.x - L.xs[0], az = c.z - L.zs[0], along = ax * L.tx[0] + az * L.tz[0];
          if (along < -(20 + sp * 0.8)) { if (L.gate) c.gd = 0; continue; }
          lk.end = false; lk.s = along; lk.d = ax * L.nx[0] + az * L.nz[0];
        }
        if (lk.end || Math.abs(lk.d) > L.half + 6 || lk.s > L.len - 8) { if (L.gate) c.gd = 0; continue; }
        if (Math.abs(wrap(c.yaw - Math.atan2(L.tx[lk.i], L.tz[lk.i]))) > 1.3) { if (L.gate) c.gd = 0; continue; }
        let wait = false;
        if (L.gate && lk.s < L.gate.s) { // 셔터 지름길: 닿을 때 열려 있을 것 같을 때만 들어감. 들어갈지는 다가올 때 한 번만 정하고(c.gd), 들어섰는데 닫혀 있으면 그 앞에 서서 기다림
          const G = L.gate, dist = G.s - lk.s, rt = Track.raceT(T), eta = dist / Math.max(sp, 15);
          const rash = (o.risk || 0) > rnd01(Math.floor((rt + eta) / G.period) * 17 + Math.round((o.lane || 0) * 10)); // 무리하는 봇: 닫히기 직전에도 들어감 (깔릴 수 있음)
          if (!c.gd) c.gd = Track.gateState(G, rt + eta - (rash ? 0.2 : 0.4)) && Track.gateState(G, rt + eta + (rash ? 0 : 0.8)) ? 1 : -1;
          if (c.gd < 0) continue;
          if (!(Track.gateState(G, rt + eta - 0.15) && Track.gateState(G, rt + eta + (rash ? 0 : 0.3)))) wait = dist - 3 <= sp * sp / (2 * P.BRAKE) + 1 + sp * 0.06;
        }
        const nearJ = L.jumps.length && L.jumps.some((q) => lk.s > q[0] - 70 && lk.s < q[1] + 5); // 점프대 앞 (너무 빠르면 공중에서 굽이 밖 벽을 넘어 떨어짐)
        const j = Math.max(0, Math.min(L.N - 1, Math.round((lk.s + 9 + sp * 0.45) / L.ds)));
        let ln = 0; // 지름길에서도 둘레의 차를 비켜 감 (지름길은 짧고 곧아서 내 차 기준 앞 · 옆 거리로 봄)
        nBlk = 0; prStop = null;
        const own = L.uneven, room = Math.min(L.hl[j], L.hl[lk.i]) - 1.9, roomR = Math.min(L.hr[j], L.hr[lk.i]) - 1.9; // own: 폭이 바뀌는 갈림길
        if (own && L.cl === null && !nearJ && room + roomR > 0) ln = (room - roomR) / 2; // (좌우 폭이 다르면 실제 길 한가운데로)
        if (T.presses.length) ln = pressLane(T, L, lk.s, lk.d, ln, sp);
        for (let i = 0; i < T.obs.length; i++) { // 갈림길 위에서 움직이는 지형지물: 움직이는 자리 전체를 비켜 감 (본 코스와 같은 방법)
          const ob = T.obs[i]; if (!ob.mv || ob.lk !== k) continue;
          const ds = ob.ls - lk.s, need = ob.r + 2.1 + ob.mv.R, oi = Math.max(0, Math.min(L.N - 1, Math.round(ob.ls / L.ds))); if (ds < -3 || ds > 16 + sp * 1.2) continue;
          if (nBlk < 16) { blk[nBlk++] = ob.ld - need; blk[nBlk++] = ob.ld + need; }
          if (Math.abs(ob.ld - ln) >= need) continue;
          const l = ob.ld + need, r = ob.ld - need, okL = l <= L.hl[oi] - 1.7, okR = -r <= L.hr[oi] - 1.7; if (okL || okR) ln = okL && (!okR || Math.abs(l - lk.d) < Math.abs(r - lk.d)) ? l : r;
        }
        if (T.routes.length && islandDrive(c, inp, T, o, K, gain, sp, k, lk.s)) return; // 갈림길 위의 섬들
        c.lk = 1; c.ln = NaN; c.cap = 0; // (lk: 지금 지름길 위. 이때 ln은 본 코스 기준이 아니라서 남에게 안 알림)
        if (o.cars) { const lim = L.cl || L.gap || L.half < 5 ? 0 : Math.max(0, (own ? Math.min(room, roomR) : L.half - 1.9)); nTr = 0; // (난간 없는 · 끊긴 · 좁은 지름길에서는 줄을 안 바꾸고 한 줄로: 앞차에 막히면 발만 뗌)
           trafficLocal(c, o.cars, sp, lk.d); if (nTr) { ln = pickLane(c, sp, clamp(ln, -lim, lim), -lim, lim, lk.d); c.cap = capV; } else c.tl = NaN; }
        const ax = L.xs[j] + L.nx[j] * ln, az = L.zs[j] + L.nz[j] * ln;
        const e = iceErr(c, Math.atan2(ax - c.x, az - c.z), sp, o);
        inp.steer = clamp(-e * gain, -1, 1); inp.brake = false;
        if (c.air) inp.drift = false; else if (!c.drift) inp.drift = sp > 14 && Math.abs(e) > K.on; else inp.drift = (c.driftT < K.hold || Math.abs(e) > K.off) && sp > 10;
        if (inp.drift) inp.steer = e > 0 ? -1 : 1; // 드리프트 중에는 방향키를 끝까지
        afterDrift(c, inp, e, o, K);
        if (T.icy) icePace(c, inp, T, L, lk.s, sp);
        if (nearJ) { inp.boost = false; if (sp > P.VBOOST * 1.02 && !c.air) { inp.brake = true; inp.drift = false; } } // 점프대 앞에서는 부스터를 안 쓰고 부스터 속도 넘게는 안 달림 (너무 멀리 날아가 굽이 밖으로 떨어지지 않게)
        dodge(c, inp, T, sp, o.dodge, lk.d, L.half);
        if (wait) { inp.brake = true; inp.hold = true; inp.drift = false; inp.boost = false; }
        else if (prStop !== null) stopAt(prStop, sp, inp);
        return;
      }
    }
    let lane = o.lane || 0, hold = false, pStop = null;
    const mid = skew ? (T.hl[i0] - T.hr[i0]) / 2 : 0, hfw = skew ? (T.hl[i0] + T.hr[i0]) / 2 : T.hw[i0]; // 지금 자리에서 길 한가운데의 d · 실제 반폭
    if (skew) { const k = ((Math.round((c.s + K.look0 + sp * K.look1) / T.ds) % T.N) + T.N) % T.N; lane += (T.hl[k] - T.hr[k]) / 2; } // 줄은 '실제 길 한가운데' 기준
    nBlk = 0;
    if (T.belt && c.rail === 1 && T.belt[i0]) { // 컨베이어 위: 다음 발판 쪽으로 옮겨 감 (잘 못하는 봇은 가던 줄 그대로)
      let to = lane, best = Math.max(60, sp * 1.3); if (o.cut) for (const q of T.pads) if (!q.link && q.s - c.s > -q.len * 0.4 && q.s - c.s < best) { best = q.s - c.s; to = q.d; }
      inp.steer = clamp((c.d - to) * 0.9, -1, 1); inp.drift = false; inp.brake = false; inp.boost = false; return;
    }
    if (T.zones.length) { // 지대: 감속 지대가 가려는 줄에 걸리면 옆으로 비킴(빈 줄이 있으면), 폭 일부만 덮은 가속 지대는 그 위로
      const lim = T.hl[i0] - 1.9, limR = T.hr[i0] - 1.9;
      for (const z of T.zones) {
        if (z.k === 3) continue;
        let ds = z.s0 - c.s; if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len;
        if (ds > 16 + sp * 1.2 || ds < -(z.s1 - z.s0)) continue;
        const mud = z.k === 2 || z.k === 4; if (mud && nBlk < 16) { blk[nBlk++] = z.d0 - 2; blk[nBlk++] = z.d1 + 2; } // (둘레의 차를 비킬 때 감속 지대 · 풀밭으로는 안 감)
        if (mud && lane > z.d0 - 2 && lane < z.d1 + 2) { const l = z.d1 + 2, r = z.d0 - 2; if (l <= lim || r >= -limR) { lane = l <= lim && r >= -limR ? (Math.abs(l - c.d) < Math.abs(r - c.d) ? l : r) : l <= lim ? l : r; hold = true; } }
        else if (z.k === 1 && z.d1 - z.d0 < lim + limR && z.d1 - z.d0 > 3) lane = clamp(lane, Math.max(-limR, z.d0 + 1.5), Math.min(lim, z.d1 - 1.5));
      }
    }
    if (T.presses.length) { lane = pressLane(T, T, c.s, c.d, lane, sp); if (prHold) hold = true; pStop = prStop; }
    if (T.obs.length) { // 앞에 놓인 지형지물: 지금 가려는 줄에 걸리면 옆줄로 (가까운 쪽, 길 안에서)
      const far = 16 + sp * 1.2, lim = T.hl[i0] - 1.7, limR = T.hr[i0] - 1.7;
      for (let i = 0; i < T.obs.length; i++) {
        const ob = T.obs[i]; if (ob.off) continue; // (곁길 위의 것은 가까이 가서 피함)
        let ds = ob.s - c.s; if (ds < -T.len / 2) ds += T.len;
        if (ds < -3 || ds > far || Math.abs(ob.y - c.y) > 2.5) continue;
        const need = ob.r + 2.1 + (ob.mv ? ob.mv.R : 0); // 빙빙 도는 것은 도는 원 전체를 비켜 감 (한쪽에 늘 빈 줄이 있게 놓음)
        if (nBlk < 16) { blk[nBlk++] = ob.d - need; blk[nBlk++] = ob.d + need; } // (둘레의 차를 비킬 때 이 줄로는 안 감)
        if (ob.mv) hold = true; if (Math.abs(ob.d - lane) >= need) continue;
        const l = ob.d + need, r = ob.d - need;
        lane = l <= lim && r >= -limR ? (Math.abs(l - c.d) < Math.abs(r - c.d) ? l : r) : l <= lim ? l : r;
      }
    }
    let boxed = false;
    { // 좁아지는 구간: 가려는 줄이 길 밖이 되지 않게
      const N = T.N, ti = ((Math.round((c.s + K.look0 + sp * K.look1) / T.ds) % N) + N) % N, ni = c.hi >= 0 ? c.hi : ti, wOf = (A) => Math.max(0, (hold ? A[ni] : Math.min(A[ti], A[ni])) - 1.9), hl = wOf(T.hl), hr = skew ? wOf(T.hr) : hl; // (도는 지형지물을 비키는 동안은 지금 자리의 폭만 봄)
      // 점프대 앞 · 뒤(공중에서 벽을 넘어 코스 밖으로 나가지 않게)는 양쪽 벽에서 K.jump만큼 더 떨어져서 달림
      let jm = 0;
      if (T.jumps.length) for (let k = 0; k < T.jumps.length; k++) { let ds = T.jumps[k][0] - c.s; if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len; if (ds < 30 + sp * 0.8 && ds > -(T.jumps[k][1] - T.jumps[k][0]) - 35) { jm = K.jump || AUTO.jump; break; } }
      if (c.air) jm = K.jump || AUTO.jump;
      let mL = jm, mR = jm; // 왼쪽 · 오른쪽 가장자리에서 더 떨어질 거리
      if (T.cl) { // 낭떠러지(벽 없는 쪽): 그쪽 가장자리에서 K.cliff만큼 더 떨어져서 달림 (지금 자리 · 보는 자리 · 그 사이 중 하나라도 열려 있으면)
        const ci = c.hi >= 0 ? c.hi : ti, mi = ((Math.round((c.s + (K.look0 + sp * K.look1) / 2) / T.ds) % N) + N) % N, a = T.cl[ci] | T.cl[ti] | T.cl[mi];
        if (a & 2) mL = Math.max(mL, K.cliff); if (a & 1) mR = Math.max(mR, K.cliff);
      }
      if (o.cars) for (let k = 0; k < T.links.length; k++) { // 안 가는 낭떠러지 · 끊긴 지름길의 입구 옆: 그쪽 가장자리에서 TR.mouth만큼 떨어져 달림 (다른 차에 밀려 그 길로 들어가 떨어지지 않게)
        const L = T.links[k]; if (!(L.cl || L.gap) || L.dead || (!L.nobot && (L.long ? o.easy : o.cut) && (!L.split || o.fork))) continue;
        let ds = L.sA - c.s; if (!T.open) { if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len; }
        if (ds < -TR.mouthS || ds > TR.mouthS) continue;
        if (L.bside === undefined) { const j = Math.min(L.N - 1, Math.round(20 / L.ds)); Track.locate(T, L.xs[j], L.zs[j], null, 0, lk); L.bside = Math.sign(lk.d); }
        if (L.bside > 0) mL = Math.max(mL, TR.mouth); else mR = Math.max(mR, TR.mouth);
      }
      let lo = -hr + mL, hi = hl - mR;
      if (skew && !hold) { // 좌우 폭이 따로 바뀌는 코스: 앞에서 좁아지는 쪽을 미리 비켜 둠 (뚝 좁아지는 벽에 박지 않게)
        let a = -1e9, b = 1e9; for (let e = 0; e < 12 + sp * 1.3; e += 2) { const k = ((c.hi >= 0 ? c.hi : ti) + Math.round(e / T.ds)) % N, na = Math.max(a, 1.9 - T.hr[k]), nb = Math.min(b, T.hl[k] - 1.9); if (na > nb) break; a = na; b = nb; }
        if (a + mL <= b - mR) { lo = a + mL; hi = b - mR; }
      }
      lane = lo <= hi ? clamp(lane, lo, hi) : (lo + hi) / 2;
      // 둘레의 차: 앞차에 곧 닿겠으면 옆줄로 비켜서 앞지르고, 바로 옆 차 쪽으로는 줄을 안 바꿈 (o.cars가 없으면 예전 그대로)
      c.lk = 0; c.cap = 0;
      if (o.cars && lo < hi && !c.air) {
        nTr = 0; trafficTrack(c, T, o.cars, sp);
        if (nTr) {
          if (jm && Number.isFinite(c.ln)) { const keep = clamp(c.ln, lo, hi); lane = pickLane(c, sp, keep, keep, keep, c.d); } // 점프대 앞뒤: 줄을 바꾸지 않고 곧게 (비스듬히 뛰면 벽을 넘어 코스 밖으로 떨어짐). 막히면 발만 뗌
          else lane = pickLane(c, sp, lane, lo, hi, c.d);
          boxed = boxedIn; c.cap = capV;
        } else c.tl = NaN;
      }
      c.ln = lane; // 지금 가려는 줄 (다른 봇이 비킬 때 봄)
    }
    leadOf(c, sp); const tgt = Track.posAt(T, c.s + ld.len + K.look0 + sp * K.look1, lane);
    const err = c.icy && !(c.drift || c.dd) ? iceErr(c, Math.atan2(tgt.x - c.x, tgt.z - c.z), sp, o) : wrap(Math.atan2(tgt.x - ld.x, tgt.z - ld.z) - ld.yaw); // +면 yaw를 늘려야 함 = 화면 왼쪽으로
    inp.steer = clamp(-err * gain, -1, 1);
    const bend = Math.abs(wrap(Track.posAt(T, c.s + 14 + sp * 1.0, 0).yaw - c.yaw)); // 조금 더 앞의 길이 지금 방향에서 얼마나 꺾이는지
    inp.brake = false;
    if (c.air) { inp.drift = false; return; }
    if (!c.drift) inp.drift = o.drift !== false && sp > 14 && Math.abs(err) > K.on;
    else {
      inp.drift = (c.driftT < K.hold || Math.abs(err) > K.off) && sp > 10; // 방향이 맞으면 풂
    }
    if (inp.drift && Math.abs(err) > K.off) inp.steer = err > 0 ? -1 : 1; // 드리프트 중에는 방향키를 끝까지 (누른 만큼만 돌기 때문)
    if (o.drift === false) inp.brake = sp > 16 && bend > 0.9;
    else if (!c.drift && sp > K.vBrake && bend > K.bBrake) inp.brake = true; // U턴 앞에서는 살짝 줄이고 들어감
    // 아주 급한 굽이(반지름 12.5m 미만) 앞에서는 미리 속도를 줄임
    for (let i = 0; i < T.corners.length; i++) {
      const k = T.corners[i]; if (k.r >= 12.5 || Math.abs(k.turn) < 1.2) continue;
      let ds = k.s0 - c.s; if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len;
      if (ds > -(k.s1 - k.s0) * 0.5 && ds < 4 + sp * 0.8 && sp > 13 + k.r * 0.9) { inp.brake = true; break; }
    }
    if ((c.boosters > 0 || c.inf) && bend < 0.25 && Math.abs(err) < 0.1 && c.boostT <= 0 && !c.drift && !boxed && !(T.cl && bareAhead(T, c.s)) && c.grip > 0.8 * P.GRIP * (c.K || TYPES[0]).grip * (T.grip || 1)) inp.boost = true; // (앞이 막혀 있으면 부스터를 아껴 둠)
    if (exceedNow(c, inp, bend, err) && !boxed) inp.exceed = true;
    if (T.icy) icePace(c, inp, T, T, c.s, sp);
    afterDrift(c, inp, err, o, K);
    dodge(c, inp, T, sp, o.dodge, c.d - mid, hfw);
    if (pStop !== null) stopAt(pStop, sp, inp);
    if (T.trains.length) trainWait(c, inp, T, sp, o);
  }
  // ---- 미끄러운 길에서의 봇 운전 (빙판 · 눈길. 그 밖의 길에서는 예전과 똑같음) ----
  // tau: 가는 방향을 이 시간 안에 겨눈 쪽으로 돌리려 함 (초), slip: 그러려고 차 머리를 가는 방향에서 이만큼까지 더 꺾음 (rad), turn: 돌 수 있는 빠르기 (rad/s, 접지력이 떨어진 만큼 줄임), dec: 미리 줄일 때의 감속 (m/s²)
  const ICE = { tau: 0.25, slip: 1.2, turn: 4.5, dec: 9 };
  const slick = (ice) => ice < 1 ? P.ICE_DRIFT + (1 - P.ICE_DRIFT) * ice : 1; // 드리프트로 돌 때 접지력이 남는 비율 (step과 같은 식)
  // (o.ice === false: 차 머리만 봄. 검사 도구의 '사람 흉내'는 늦게 꺾어서 이 되돌림을 하면 오히려 좌우로 흔들림)
  // 겨눈 쪽(ang)으로 가려면 차 머리를 얼마나 더 돌려야 하는지. 얼음에서는 머리를 돌려도 차가 바로 안 따라오므로 '가는 방향'을 보고 더 꺾거나 미리 되돌림
  function iceErr(c, ang, sp, o) {
    if (!c.icy || o.ice === false || sp < 8 || c.air) return wrap(ang - c.yaw);
    const dir = Math.atan2(c.vx, c.vz); return wrap(dir + clamp(wrap(ang - dir) / (ICE.tau * Math.max(c.grip, 1)), -ICE.slip, ICE.slip) - c.yaw);
  }
  // 그 자리(길 C의 s)의 접지력 배율
  function iceAt(T, C, s) {
    let g = T.grip || 1; const Z = C.zones; if (Z) for (let i = 0; i < Z.length; i++) if (Z[i].k === 3 && s >= Z[i].s0 && s <= Z[i].s1) { g *= T.iceGrip || P.ICE_GRIP; break; }
    return g;
  }
  // 미끄러운 굽이 앞에서 미리 줄임 굽이마다 낼 수 있는 빠르기를 한 번만 계산해 둠
  function icePace(c, inp, T, C, s, sp) {
    if (!C.icev) C.icev = (C.corners || []).filter((k) => Math.abs(k.turn) > 0.5).map((k) => { const g = Math.min(iceAt(T, C, k.s0 + 1), iceAt(T, C, (k.s0 + k.s1) / 2)); return g < 1 ? [k.s0, k.s1, Math.max(14, ICE.turn * slick(g) * k.r)] : null; }).filter(Boolean);
    const open = C !== T || T.open;
    for (let i = 0; i < C.icev.length; i++) {
      const k = C.icev[i]; let ds = k[0] - s, de = k[1] - s; if (!open && de < 0) { ds += C.len; de += C.len; }
      if (de < 0 || ds > 90) continue;
      if (sp * sp > k[2] * k[2] * 1.1 + 2 * ICE.dec * Math.max(0, ds)) { inp.brake = true; return; }
      if (ds < sp * 1.5 && sp > k[2] - 6) inp.boost = false;
    }
  }
  // 본 코스의 벽 없는 급한 굽이가 BARE m 안에 있는지: 부스터를 켠 채 들어가면 바깥으로 밀려 떨어지므로 봇은 그 앞에서 아껴 둠
  const BARE = 90;
  function bareAhead(T, s) {
    if (!T.bare) T.bare = T.corners.filter((k) => k.r <= 20 && Math.abs(k.turn) > 1.2 && T.cl[Math.round((k.s0 + k.s1) / 2 / T.ds) % T.N]);
    return T.bare.some((k) => { let ds = k.s1 - s; if (ds < 0 && !T.open) ds += T.len; return ds > 0 && ds < BARE; });
  }
  // 길 C(본 코스 · 갈림길) 위의 (s, d)에서 다음 프레스를 보고 갈 줄을 고름: 가려는 줄에 걸리면 옆의 빈 줄로(prHold), 빈 줄이 없고 내가 지나갈 때 내려와 있을 것 같으면 그 앞에 섬(prStop = 멈출 자리까지 남은 거리, 아니면 null)
  let prHold = false, prStop = null;
  function stopAt(d, sp, inp) { const stop = sp * sp / (2 * P.BRAKE); if (d > stop * 0.5 && d <= stop + 1 + sp * 0.06) { inp.brake = true; inp.hold = true; inp.drift = false; inp.boost = false; } } // 프레스 앞에 섬 (이미 못 서면 그대로 지나감)
  function pressLane(T, C, s, d, lane, sp) {
    prHold = false; prStop = null;
    const rt = Track.raceT(T); let Pr = null, ds = 1e9; // 가장 가까운(아직 다 안 지나간) 프레스 하나만 봄 (여럿을 한꺼번에 보면 번갈아 놓인 것끼리 줄이 엇갈림)
    for (const q of T.presses) { if (q.C !== C) continue; let e = q.s - s; if (!C.open) { if (e < -T.len / 2) e += T.len; else if (e > T.len / 2) e -= T.len; } if (e >= -q.len / 2 - 3 && e <= 90 && e < ds) { ds = e; Pr = q; } }
    if (!Pr) return lane;
    const lim = C.hl[Pr.i] - 1.9, limR = C.hr[Pr.i] - 1.9, lo = Pr.d - Pr.w / 2 - 2.4, hi = Pr.d + Pr.w / 2 + 2.4, fl = hi <= lim ? hi : null, fr = lo >= -limR ? lo : null;
    if ((fl !== null || fr !== null) && nBlk < 16) { blk[nBlk++] = lo; blk[nBlk++] = hi; } // (둘레의 차를 비킬 때 프레스 밑으로는 안 감)
    if (lane < lo || lane > hi) return lane; // 내 줄은 비어 있음
    if (fl !== null || fr !== null) { prHold = true; return fl === null ? fr : fr === null ? fl : Math.abs(fl - d) < Math.abs(fr - d) ? fl : fr; } // 옆에 빈 줄이 있으면 늘 그쪽으로 (지그재그)
    // 길 전체를 막는 프레스: 지나갈 때 내려와 있을 것 같으면 그 앞에 섬
    const v = Math.max(sp, 12), tin = Math.max(0, (ds - Pr.len / 2 - 3) / v - 0.3), tout = Math.max(0, (ds + Pr.len / 2 + 3) / v + 0.3);
    let bad = false; for (let t = tin; t <= tout + 0.05 && !bad; t += 0.05) { Track.pressState(Pr, rt + t, ps2); bad = ps2.h < 0.6; }
    if (bad && ds > Pr.len / 2) prStop = ds - Pr.len / 2 - 3.5;
    return lane;
  }
  // 섬이 있는 자리: 섬 사이로 난 길(Track.build의 T.routes) 하나를 골라 그 가운데 선을 따라감. 봇마다 · 지날 때마다 다른 길을 고름.
  // k: 지금 달리는 길(-1 = 본 코스, 아니면 갈림길 번호), s: 그 길 위의 자리(본 코스는 c.s). 섬이 있는 자리가 아니면 false (평소처럼 운전)
  const rt0 = { i: 0, s: 0, d: 0, nx: 0, nz: 0 };
  function islandDrive(c, inp, T, o, K, gain, sp, k, s) {
    let g = -1; if (k < 0) s = c.s;
    for (let i = 0; i < T.routes.length && g < 0; i++) { const G = T.routes[i]; if (G.k !== k) continue; let u = s; if (k < 0) { if (u < G.sA - T.len / 2) u += T.len; else if (u > G.sB + T.len / 2) u -= T.len; } if (u >= G.sA - 8 - sp * 0.4 && u <= G.sB) g = i; }
    if (g < 0) { c.rg = -1; return false; }
    const L = T.routes[g].list;
    if (c.rg !== g) { // 들어설 때 한 번 고름. 짧은 길일수록 조금 더 자주
      c.rg = g; let sum = 0; for (const R of L) sum += (L[0].len / R.len) ** 3;
      let u = rnd01(Math.round((o.lane || 0) * 10) * 7 + Math.round(c.x * 3.1 + c.z * 7.3) + g * 13) * sum; c.rr = 0; while (c.rr < L.length - 1 && (u -= (L[0].len / L[c.rr].len) ** 3) > 0) c.rr++;
    }
    if (c.rr < 0) return false; // (이미 다 지나감)
    let R = L[c.rr]; Track.locate(R, c.x, c.z, null, 0, lk);
    if (Math.abs(lk.d) > 3.5) { // 밀려나서 다른 길에 더 가까워졌으면 그 길로
      let best = Math.abs(lk.d) - 1.5, to = -1; for (let i = 0; i < L.length; i++) if (i !== c.rr) { Track.locate(L[i], c.x, c.z, null, 0, rt0); if (!rt0.end && Math.abs(rt0.d) < best) { best = Math.abs(rt0.d); to = i; } }
      if (to >= 0) { c.rr = to; R = L[to]; Track.locate(R, c.x, c.z, null, 0, lk); }
    }
    if (lk.s > R.len - 5 || (lk.end && lk.i > 0)) { c.rr = -1; return false; }
    if (lk.end) { const ax = c.x - R.xs[0], az = c.z - R.zs[0]; lk.s = ax * R.tx[0] + az * R.tz[0]; lk.d = ax * R.nx[0] + az * R.nz[0]; } // (들어서기 전: 미리 줄을 맞춤)
    const j = clamp(Math.round(lk.s + 7 + sp * 0.36), 0, R.N - 1); let ln = 0;
    c.lk = 1; c.ln = NaN; c.cap = 0; nTr = 0; nBlk = 0;
    if (o.cars) { const lim = Math.max(0, Math.min(R.room[j], R.room[lk.i]) - 1.8); trafficLocal(c, o.cars, sp, lk.d); if (nTr) { ln = pickLane(c, sp, 0, -lim, lim, lk.d); c.cap = capV; } else c.tl = NaN; }
    const e = wrap(Math.atan2(R.xs[j] + R.nx[j] * ln - c.x, R.zs[j] + R.nz[j] * ln - c.z) - c.yaw);
    inp.steer = clamp(-e * gain, -1, 1); inp.brake = false; inp.boost = false;
    if (c.air) { inp.drift = false; return true; }
    for (let i = lk.i; i < R.N && i - lk.s < 4 + sp * sp / 40; i++) { const v = R.v[i], ds = Math.max(0, i - lk.s); if (sp * sp > v * v + 2 * 20 * ds) { inp.brake = true; break; } } // 앞의 굽이를 돌 수 있는 빠르기까지 줄임
    if (!c.drift) inp.drift = !inp.brake && o.drift !== false && sp > 14 && Math.abs(e) > K.on; else inp.drift = (c.driftT < K.hold || Math.abs(e) > K.off) && sp > 10;
    if (inp.drift) inp.steer = e > 0 ? -1 : 1;
    afterDrift(c, inp, e, o, K);
    dodge(c, inp, T, sp, o.dodge, lk.d, R.room[lk.i]);
    return true;
  }
  // 드리프트를 놓은 뒤: 끌기 · 순간 부스터. o.drag · o.ib: 드리프트마다 그것을 할 확률 (0 = 안 함, 1 = 늘). o.ibLag: 차가 펴진 뒤 누르기까지 걸리는 시간
  // 끌기: 앞의 굽이를 도는 데 알맞은 깊이가 되게 방향키를 누름 (모자라면 드리프트 쪽, 넘치면 반대쪽. 곧은 길이면 반대쪽을 눌러 폄).  e: 가려는 쪽 (+면 왼쪽)
  function afterDrift(c, inp, e, o, K) {
    const side = c.drift || c.dd;
    if (side) { // 미끄러지는 중: 두 손을 떼면 어디를 보게 될지(e는 그때의 어긋남) 보고, 모자라면 계속 누르고, 맞으면 떼고, 넘치면 반대 방향키로 폄
      const need = -e * side;
      inp.drift = need > K.more; inp.steer = need > K.more ? side : need > -K.out ? 0 : -side;
      if (need < -K.flip && o.drift !== false) inp.drift = true; // 바로 반대로 굽음: 이어서 반대쪽 드리프트
      if (c.dd && (o.ib || 0) >= 0.5 && !(c.boosters >= P.BOOSTERS_MAX)) inp.boost = false;
    }
    if (c.drift || c.dd || inp.drift) { c.ibk = 0; return; }
    if (c.ibT > 0) {
      if (!c.ibk) c.ibk = (o.ib || 0) > rnd01(Math.round(c.x * 5.7 + c.z * 2.9) + 11) ? 1 : -1;
      if (c.ibk > 0) inp.boost = c.ibT < P.IB_WIN - (o.ibLag != null ? o.ibLag : 0.12); // (안 하기로 했으면 부스터는 평소대로: 그때 누르면 그 한 번은 순간 부스터가 됨)
    } else c.ibk = 0;
  }
  // 건널목: 내가 지나갈 때 기차가 걸리겠으면 정지선 앞에 서서 기다림. o.risk: 기차보다 먼저 지나가려고 무리하는 정도 (0 = 늘 안전하게, 무리하다가 치일 수 있음)
  const rnd01 = (n) => { const x = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
  function trainWait(c, inp, T, sp, o) {
    const rt = Track.raceT(T);
    for (let m = 0; m < T.trains.length; m++) {
      const R = T.trains[m];
      for (let q = 0; q < R.xs.length; q++) {
        const X = R.xs[q]; let ds = X.s - c.s; if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len;
        if (ds < -4 || ds > 100) continue;
        const v = Math.max(sp, 12), tin = Math.max(0, (ds - 4.5) / v), tout = (ds + 4.5) / v;   // 내가 철길 위에 있는 동안 (지금부터 몇 초 뒤)
        const hw = T.hw[X.i], u = clamp((c.x - R.x0) * R.tx + (c.z - R.z0) * R.tz, X.u - hw, X.u + hw); // 내가 철길을 건널 자리 (철길 위의 거리)
        const due = Track.trainDue(R, u - 2, rt), body = (R.L + 4) / R.v, since = R.period - due; // 다음 기차가 거기 닿기까지 · 한 대가 다 지나가는 시간 · 앞 기차가 닿은 지
        const rash = (o.risk || 0) > rnd01(Math.floor((rt + due) / R.period) * 31 + X.i + Math.round((o.lane || 0) * 10)); // (기차 한 대마다 한 번 정함)
        const hit = (since < body + 0.2 && tin < body + 0.2 - since) || (due - (rash ? -0.8 : 0.35) < tout && due + body > tin);
        if (!hit) continue;
        const stop = sp * sp / (2 * P.BRAKE);
        if (ds - 4.5 < stop + 0.3) return; // 이미 철길 앞에서 설 수 없음: 그대로 지나감
        inp.boost = false;
        if (ds - 7 <= stop + 1 + sp * 0.06) { inp.brake = true; inp.hold = true; inp.drift = false; } // 정지선(철길 7m 앞)에 서도록
        return;
      }
    }
  }
  // 앞에 있는 바나나를 피함: 지금 가는 줄에서 옆으로 얼마나 비키면(0, ±1.6, ±3.2 ...) 앞의 바나나가 모두 w(m) 밖에 놓이는지 보고,
  // 가장 조금 비키는 쪽으로 꺾음. w가 클수록 넉넉하게 피함 (0이면 안 피함). d, half: 지금 달리는 길에서 내 옆 위치와 길의 반폭
  const SHIFT = [0, 1.6, -1.6, 3.2, -3.2, 4.8, -4.8, 6.4, -6.4];
  function dodge(c, inp, T, sp, w, d, half) {
    const D = T.drops || NONE, nD = w === 0 ? 0 : D.length, nB = w === 0 ? 0 : T.bananas.length, O = T.obs, nO = O.length + nD; // 지형지물은 바나나를 안 피하는 봇도 피함. D: 아이템전에서 차들이 떨어뜨린 바나나
    if ((!nB && !nO) || c.air) return;
    const W = w || 2.2, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), look = 9 + sp * 0.75, B = T.bananas, gone = T.banGone;
    let n = 0, first = look; // 가장 가까운 줄(앞뒤 6m 안에 나란히 놓인 것들)만 봄 — 엇갈려 놓인 바나나는 하나씩 차례로 피함
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < nB + nO && n < 8; i++) {
      const b = i < nB ? B[i] : i < nB + nD ? D[i - nB] : O[i - nB - nD];
      if (i < nB && (gone[i] || (b.fly && sp > 20))) continue;
      const dx = b.x - c.x, dz = b.z - c.z, f = dx * sy + dz * cy;
      if (f < 0.5 || f > look || Math.abs(b.y - c.y) > 2) continue;
      const side = dz * sy - dx * cy; // + 면 바나나가 화면 오른쪽
      if (Math.abs(side) > 11) continue;
      if (!pass) { if (f < first) first = f; } else if (f < first + 6) { nearW[n] = i < nB + nD ? W : b.r + 1.7; near[n++] = side; }
    }
    if (!n) return;
    for (let k = 0; k < SHIFT.length; k++) {
      const sh = SHIFT[k]; // + 면 오른쪽으로 비킴 (d는 왼쪽이 +)
      if (k && Math.abs(d - sh) > half - 1.4) continue;
      let ok = true;
      for (let i = 0; i < n; i++) if (Math.abs(near[i] - sh) < nearW[i]) { ok = false; break; }
      if (!ok) continue;
      if (k) { inp.steer = clamp(inp.steer + sh * 0.9, -1, 1); if (!c.drift) inp.drift = false; }
      return;
    }
  }
  const near = new Float64Array(8), nearW = new Float64Array(8), NONE = [];

  // ---------- 둘레의 차 비켜 가기 (봇) ----------
  // 둘레의 차마다 '그 차가 있는 옆 자리 범위(trA~trB, 길 가운데에서 왼쪽 +) · 얼마나 신경 쓸지(trW, 0~1) · 어디 있는지(trK)'를 모은 뒤 pickLane이 갈 줄을 고름.
  //  - 나란히(앞뒤로 겹침): 늘 신경 씀 → 그 차를 가로지르는 줄로는 안 가고, 옆으로 TR.side m보다 가까우면 벌어짐
  //  - 앞차: 내가 더 빨라서 TR.ttc초 안에 닿겠을 때만, 가까울수록 더 → 옆줄로 비켜서 앞지름 (같은 빠르기로 앞서 가는 차는 그냥 따라감: 슬립스트림)
  //  - 바로 뒤 옆(앞지른 차): 그 차 앞을 가로지르지만 않음 (끼어들지 않게). 그 밖의 뒤차는 신경 안 씀 (따라오는 차가 비킴)
  // 그 차가 봇이면 그 차가 가려는 줄(q.ln)도 봐서, 거기까지를 그 차가 차지할 자리로 침 (둘이 같은 빈 줄로 몰리지 않게)
  // cars: 같은 경기의 차들 (봇의 차 그대로, 또는 사람 차의 마지막 상태 { x, z, y, vx, vz, s, d, f }). 나 자신은 건너뜀
  const TR = { len: 2.7, back: 5, need: 2.4, side: 2.8, ttc: 3.5, near: 1.5, look0: 12, look1: 1.3, tau: 0.35, yield: 2, yield1: 5, hit: 1.7, mouth: 4, mouthS: 35 }; // hit: 앞차와 가운데끼리 옆으로 이만큼보다 가까우면 지금 겹쳐 있는 것 (폭 1.6) // yield: 좁은 곳에서 조금 앞선 옆 차 뒤로 들어갈 때 그 차보다 이만큼 느리게 (m/s), yield1: 줄이 하나뿐인 곳에서 // len: 차 길이, need · side: 앞차 · 옆 차와 가운데끼리 옆으로 이만큼 떨어지면 안 닿음(폭 1.6 + 틈)
  const TR_MAX = 12, trA = new Float64Array(TR_MAX), trB = new Float64Array(TR_MAX), trW = new Float64Array(TR_MAX), trV = new Float64Array(TR_MAX), trG = new Float64Array(TR_MAX), trQ = new Float64Array(TR_MAX), trK = new Uint8Array(TR_MAX), blk = new Float64Array(16);
  let nTr = 0, nBlk = 0, boxedIn = false, capV = 0;
  // 비켜야 할 차인지 (떨어지는 중 · 레일 위는 안 비킴. 사람 차는 깃발로)
  function solid(q) { return q.f !== undefined ? !(q.f & (F.FALL | F.RAIL)) : !(q.fallT > 0 || q.rail); }
  // ds: 그 차가 나보다 앞선 거리, qd: 그 차의 옆 자리, ql: 그 차가 가려는 줄(모르면 NaN), vl: 그 차가 나에 비해 옆으로 움직이는 빠르기 (왼쪽 +)
  function addCar(ds, qd, ql, vl, q, sp, d) {
    if (ds < -TR.back || ds > TR.look0 + sp * TR.look1 || nTr >= TR_MAX) return;
    const qv = Math.hypot(q.vx, q.vz);
    let w = 1, k = 1, to = 0.5, tau = TR.tau; // k: 0 = 바로 뒤 옆, 1 = 나란히, 2 = 앞. to: 그 차가 가려는 줄 쪽으로 얼마나 옮겨 갔다고 볼지, tau: 옆으로 미끄러지는 것을 몇 초 앞까지 볼지
    if (ds < -TR.len) { if (Math.abs(qd - d) < 1.2) return; k = 0; } // (바로 뒤에 붙은 차는 신경 안 씀)
    else if (ds > TR.len) {
      const gap = ds - TR.len, rel = sp - qv; // rel: 내가 얼마나 빨리 다가가는지
      if (gap >= TR.near) w = rel > 0.05 ? clamp(1.4 * (1 - gap / rel / TR.ttc), 0, 1) : 0;
      if (w <= 0) return;
      k = 2; to = Math.min(1, gap / Math.max(rel, 0.5) / 0.8); tau = Math.min(0.8, gap / Math.max(rel, 0.5));
    }
    const ln = Number.isFinite(ql) ? qd + (ql - qd) * to : qd, sw = qd + clamp(vl * tau, -4, 4); // sw: 굽이에서 옆으로 쓸려 가는 차가 곧 닿을 자리
    trA[nTr] = Math.min(qd, ln, sw); trB[nTr] = Math.max(qd, ln, sw); trW[nTr] = w; trK[nTr] = k; trV[nTr] = qv; trG[nTr] = ds - TR.len; trQ[nTr] = qd; nTr++;
  }
  // 본 코스 위: 길 기준 거리(s) · 옆 자리(d)로 봄 (굽이에서도 정확)
  function trafficTrack(c, T, cars, sp) {
    const ci = c.hi >= 0 ? c.hi : 0, half = Math.max(T.hl[ci], T.hr[ci]) + 1.5, myVl = c.vx * T.nx[ci] + c.vz * T.nz[ci];
    for (let i = 0; i < cars.length; i++) {
      const q = cars[i]; if (!q || q === c || !solid(q) || Math.abs((q.y || 0) - c.y) > 2.5 || !(Math.abs(q.d) <= half)) continue; // (지름길 위의 차는 본 코스에서 멀어서 빠짐)
      let ds = q.s - c.s; if (!T.open) { if (ds < -T.len / 2) ds += T.len; else if (ds > T.len / 2) ds -= T.len; }
      const qi = q.hi >= 0 ? q.hi : ci;
      addCar(ds, q.d, q.lk ? NaN : q.ln, q.vx * T.nx[qi] + q.vz * T.nz[qi] - myVl, q, sp, c.d);
    }
  }
  // 지름길 위: 내 차 기준 앞 · 왼쪽 거리로 봄 (지름길은 짧고 곧음). d: 지름길 가운데에서 내 자리
  function trafficLocal(c, cars, sp, d) {
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    for (let i = 0; i < cars.length; i++) {
      const q = cars[i]; if (!q || q === c || !solid(q) || Math.abs((q.y || 0) - c.y) > 2.5) continue;
      const dx = q.x - c.x, dz = q.z - c.z, left = dx * cy - dz * sy;
      if (Math.abs(left) < 12) addCar(dx * sy + dz * cy, d + left, NaN, (q.vx - c.vx) * cy - (q.vz - c.vz) * sy, q, sp, d);
    }
  }
  // 갈 줄 고르기: lo~hi를 0.4m 간격으로 훑어서 비용이 가장 작은 줄.
  // 비용 = 원래 가려던 줄(want)에서 먼 정도 + 지금 자리(d)에서 먼 정도 + 방금 고른 줄(c.tl)에서 먼 정도(줄이 왔다 갔다 하지 않게) + 둘레의 차 · 지형지물에 막힌 정도
  // 어느 줄로 가도 앞차에 막혀 있으면 boxedIn (부스터를 아낌), 곧 닿겠으면 capV (그 차보다 조금만 빠르게: 들이받지 않게 발을 뗌)
  function pickLane(c, sp, want, lo, hi, d) {
    const prev = c.tl, hasPrev = Number.isFinite(prev), n = Math.max(1, Math.round((hi - lo) / 0.4));
    let best = want, bc = Infinity, bb = 0;
    for (let k = 0; k <= n + 1; k++) {
      const L = k <= n ? lo + (hi - lo) * k / n : want; // (원래 줄도 후보로)
      let cost = 0.3 * Math.abs(L - want) + 0.15 * Math.abs(L - d) + (hasPrev ? 0.5 * Math.abs(L - prev) : 0), block = 0;
      for (let i = 0; i < nTr; i++) {
        const A = trA[i], B = trB[i], K = trK[i];
        let ov = 0;
        if ((d < A && L > A - 0.3) || (d > B && L < B + 0.3)) { if (K < 2) ov = 1; } // 옆 차를 가로질러야 가는 줄
        if (K > 0 && ov < 1) { const gap = L < A ? A - L : L > B ? L - B : 0, need = K === 1 ? TR.side : TR.need; ov = Math.max(ov, 1 - gap / need); }
        if (ov > 0) block += trW[i] * ov;
      }
      for (let i = 0; i < nBlk; i += 2) if (L > blk[i] && L < blk[i + 1]) cost += 3; // 지형지물에 걸리는 줄
      cost += 4 * block;
      if (cost < bc) { bc = cost; best = L; bb = block; }
    }
    c.tl = best; boxedIn = bb > 0.5;
    capV = 0;
    for (let i = 0; i < nTr; i++) { // 고른 줄에서도 바로 앞차에 닿겠으면: 그 차 빠르기 + 틈만큼만
      if (trK[i] === 0 || trG[i] > 6) continue;
      const gap = best < trA[i] ? trA[i] - best : best > trB[i] ? best - trB[i] : 0, dd = Math.abs(d - (trA[i] + trB[i]) / 2);
      if (trK[i] === 2 && gap < TR.need * 0.7 && dd < TR.need) { const v = trV[i] + Math.max(0, trG[i] - 0.5) * 0.8; if (!capV || v < capV) capV = v; }
      if (trG[i] + TR.len > 0.3 && trG[i] < 3 && Math.abs(d - trQ[i]) < TR.hit) { const v = trV[i] + (trG[i] - 0.5) * 0.8; if (!capV || v < capV) capV = Math.max(1, v); } // 지금 바로 앞에 겹쳐 있음 (줄을 바꾸는 중이라도): 떨어질 때까지 그 차보다 느리게
    }
    const one = hi - lo < 0.01; // 줄이 하나뿐 (한 줄로 지나가는 다리 · 점프대 앞뒤): 나란히 가다 조금이라도 뒤진 차가 확실히 물러나서 뒤로 들어감 (안 그러면 둘이 같은 줄로 모이다가 부딪혀 낭떠러지로 떨어짐)
    if (boxedIn || one) for (let i = 0; i < nTr; i++) { // 어느 줄도 막혔는데 조금 앞서 나란히 가는 차가 내 줄에 걸치면 (좁아지는 곳 · 한 줄 다리 입구): 그 뒤로 들어가게 살짝 늦춤
      if (trK[i] !== 1 || trG[i] + TR.len < (one ? 0 : 0.5)) continue;
      const gap = best < trA[i] ? trA[i] - best : best > trB[i] ? best - trB[i] : 0;
      if (gap < TR.side * (one ? 1 : 0.6)) { const v = trV[i] - (one ? TR.yield1 : TR.yield); if (!capV || v < capV) capV = v; }
    }
    return best;
  }
  const AUTO = { look0: 16, look1: 0.57, gain: 4, on: 0.5, off: 0.22, hold: 0.2, vBrake: 99, bBrake: 2.2, cliff: 2.2, jump: 2.6, more: 0.024, out: 0.03, flip: 0.95 }; // jump: 점프대 앞뒤에서 벽에서 더 떨어지는 거리 (m) // cliff: 낭떠러지 쪽 가장자리에서 더 떨어지는 거리 (m). dragErr: 끌기의 깊이가 알맞은 깊이에서 이만큼(rad) 넘게 어긋나면 방향키를 누름
  // ---------- 봇 (서버 · 혼자 연습 · 검사 도구가 같이 씀) ----------
  // 봇의 차는 어느 실력이든 사람과 똑같음 (최고 속도 · 가속 · 게이지에 이득 없음). 운전은 학습한 신경망이 하고(botbrain.js), 실력은 '손과 기술'의 차이로만 나눔:
  //  lag: 본 것에 늦게 반응함 (1 = 1/15초)   hold: 이만큼에 한 번만 새로 정함 (1 = 1초에 15번)   sloppy: 어림이 어긋나는 정도 (m)
  //  rest: 드리프트를 하고 나서 다음 드리프트까지 쉬는 시간 (초)   save: 부스터를 묵혔다 쓰는 시간 (초)   care: 굽이 앞에서 미리 브레이크를 밟는 정도 (m/s)
  //  risk: 건널목에서 기차가 걸리겠는데도 무리해서 지나가려는 비율 (1 = 기다리지 않고 스스로 어림해서 지나감. 가장 센 봇)
  //  noDrag: 끌기를 못 함   noIb: 순간 부스터를 못 함   noSnake: 곧은 길에서는 드리프트를 안 함   cut: 빠른 지름길로 가는 봇의 비율   start: 출발 부스터 (2 딱 맞춤, 1 조금 어긋남, 0 못 함)
  const BOT = {
    LEVELS: [
      { name: '쉬움', start: 0, cut: 0, ai: { risk: 0.3, lag: 3, hold: 2, sloppy: 0.6, rest: 20, save: 99, care: 9, noDrag: 1, noIb: 1, noSnake: 1 } },
      { name: '보통', start: 0, cut: 0.4, ai: { risk: 0.3, lag: 3, hold: 2, sloppy: 0.6, rest: 12, save: 30, care: 4, noDrag: 1, noIb: 1, noSnake: 1 } },
      { name: '어려움', start: 1, cut: 0.7, ai: { risk: 0.3, lag: 2, hold: 2, sloppy: 0.6, rest: 7, save: 14, care: 1, noDrag: 1, noSnake: 1 } },
      { name: '최강', start: 1, cut: 1, ai: { risk: 0.3, lag: 2, hold: 1, sloppy: 0.5, rest: 4, save: 7, noSnake: 1 } },
      { name: '지옥', start: 2, cut: 1, ai: { risk: 0.3, lag: 2, hold: 1, sloppy: 0.5, rest: 1, save: 4.5, noSnake: 1 } },
      { name: '신', start: 2, cut: 1, ai: { risk: 0.3, lag: 2, hold: 1, sloppy: 0.5, save: 4, noSnake: 1 } },
      { name: '초월', start: 2, cut: 1, ai: { risk: 0.3, lag: 1, hold: 1, sloppy: 0.4, save: 1.8 } },
      { name: '종말', start: 2, cut: 1, ai: { } },
    ],
    brain: null, // botbrain.js가 불리면 { agent, drive }를 넣음. 없으면 규칙으로 짠 옛 운전(script)으로 달림
    // slot: 봇 번호 (0부터). 같은 실력이라도 봇마다 가는 길(갈림길 · 섬 사이)이 조금씩 다름
    cutOf(slot, level) { return (slot * 0.618 + 0.3) % 1 < (BOT.LEVELS[level] || BOT.LEVELS[1]).cut; }, // 지름길로 가는 봇인지
    config(slot, level, rnd) { // rnd: 봇의 어림이 어긋나는 난수 (시험 도구가 같은 판을 다시 달리게 할 때)
      const b = BOT.LEVELS[level] || BOT.LEVELS[1], cut = BOT.cutOf(slot, level);
      return { start: b.start, drive: { cut, fork: slot % 2, ai: BOT.brain ? BOT.brain.agent(Object.assign({ slot, cut, level }, rnd ? { rnd } : null, b.ai)) : null } };
    },
  };

  // 예전 화면을 위한 빈 함수: 연타 부스터(PR #21에서 없앰)를 부르던 혼자 연습 · 게임 화면이 폰에 저장된 채로 열려 새 kart.js와 섞여도 오류로 봇이 멈추지 않게 (늘 '안 됨')
  function tapBoost() { return false; }
  function botPace() {} // (마찬가지: 봇의 차를 실력만큼 빠르게 하던 것. 이제 봇의 차는 사람과 똑같음)

  // 한 기계가 둘 다 계산하는 두 차의 충돌 (서버 · 혼자 연습의 봇끼리). collide와 같은 식이지만 두 차를 모두 바로 옮기고 둘 다 살짝 돎.
  // 레일 위 · 떨어지는 중 · 복귀 직후(깜빡임)인 차는 지나감 (폰 화면의 collide와 같음)
  function collideCars(a, b, res) {
    res.hit = false; res.jx = 0; res.jz = 0; res.ox = 0; res.oz = 0;
    if (a.rail || b.rail || a.fallT > 0 || b.fallT > 0 || a.ghostT > 0 || b.ghostT > 0 || Math.abs(a.y - b.y) > 1.2) return res;
    const dx0 = a.x - b.x, dz0 = a.z - b.z, far = 2 * (P.R + P.L);
    if (dx0 * dx0 + dz0 * dz0 > far * far) return res;
    const asy = Math.sin(a.yaw), acy = Math.cos(a.yaw), bsy = Math.sin(b.yaw), bcy = Math.cos(b.yaw), D = 2 * P.R;
    const ma = (a.K || TYPES[0]).mass, mb = (b.K || TYPES[0]).mass, wa = mb / (ma + mb), wb = ma / (ma + mb), pop = a.air || b.air ? 0 : a.icy || 1;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const ka = i ? -P.L : P.L, kb = j ? -P.L : P.L;
      const dx = a.x + asy * ka - (b.x + bsy * kb), dz = a.z + acy * ka - (b.z + bcy * kb), d2 = dx * dx + dz * dz;
      if (d2 >= D * D || d2 < 1e-8) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = D - d;
      a.x += nx * pen * wa; a.z += nz * pen * wa; b.x -= nx * pen * wb; b.z -= nz * pen * wb;
      const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (vn < 0) {
        clash(-vn, nx, nz, asy, acy, bsy, bcy, pop); const jx = jv.x * wa, jz = jv.z * wa, ox = -jv.x * wb, oz = -jv.z * wb;
        shove(a, jx, jz); shove(b, ox, oz);
        a.w += clamp(P.BUMP_W / P.SIZE * (acy * ka * jx - asy * ka * jz), -4 * P.BUMP_W, 4 * P.BUMP_W);
        b.w += clamp(P.BUMP_W / P.SIZE * (bcy * kb * ox - bsy * kb * oz), -4 * P.BUMP_W, 4 * P.BUMP_W);
        res.hit = true; res.jx += jx; res.jz += jz; res.ox += ox; res.oz += oz;
      }
    }
    return res;
  }

  return { P, F, leadOf, PETS, petOf, tow, towV, GAP, AUTO, ICE, BOT, TYPES, STEP, applyBars, typeOf, setType, topSpeed, create, keepGauge, comeback, markRoad, mainS, newInput, step, startBoost, wake, spinOut, flagsOf, coast, edgeStep, edgeLook, edgeOff, proxyNew, proxySample, proxyStep, collide, collideCars, shove, autoDrive, trainWait, botPace, tapBoost, wrap, clamp };
});
