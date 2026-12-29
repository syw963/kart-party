// Kart Party — 폰 화면 (3D 주행)
//
// 구조
//  - 내 차: 이 폰이 직접 계산 (kart.js, 1/120초 고정 간격). 결과를 서버에 알림 (폰 3대까지 초당 60번, 4~5대 30번, 6대 이상 20번: 와이파이 부담).
//  - 다른 차: 서버가 모아 준 위치·속도로 '지금 위치'를 이어 계산해서 그림 (kart.js의 Proxy)
//  - 차끼리 충돌: 각 폰이 자기 차의 충돌을 계산. 한쪽만 감지한 경우를 위해 서버에 알려 상대에게 전달.
//  - 바퀴 수 · 순위 · 결승은 서버가 판정. 이 화면은 같은 계산으로 미리 보여 줄 뿐.
//
// 느린 폰을 위한 원칙 (페인트볼에서 배운 것)
//  - 주행 계산은 화면 속도와 무관한 고정 간격
//  - 화면 위 글자·막대는 값이 바뀔 때만 다시 씀, 화면 전체를 덮는 HTML 효과는 쓰지 않음
//  - 그리는 해상도는 폰 성능에 맞춰 자동 조절
import * as THREE from './vendor/three.module.min.js';

const Track = window.Track, Kart = window.Kart, P = Kart.P, F = Kart.F, Sfx = window.Sfx || null;
const CAR = P.SIZE; // 차 크기 (kart.js). 차 그림 · 바퀴 자국 · 카메라가 모두 이만큼 작아짐
const sfx = (name) => { if (Sfx) Sfx.play(name); };
const SEND_MS = 16;          // 내 차 상태를 서버에 알리는 가장 짧은 간격 (초당 60번까지). 폰이 많으면 서버가 더 긴 간격을 알려 줌(net)
let sendMs = SEND_MS;
// 화면 선명도 자동 조절 (tuneQuality): 그리는 점의 수를 제한하고, 초당 60장을 못 지키면 더 낮춤. 여유가 생기면 다시 올려 봄
const MAX_PIXELS = 1.4e6, LITE_PIXELS = 0.8e6; // 그리는 점의 수 상한 (보통 · 가벼운 그래픽)
const QUALITY_MIN = 0.3;     // 가장 낮은 선명도 배율
const Q_SLOW_MS = 19.4;      // 최근 1초의 평균 간격이 이보다 길면(약 52fps 미만) '느림' → 2초 이어지면 낮춤
const Q_OK_MS = 17.6;        // 이보다 짧으면(약 57fps 이상) '여유 있음' → 한동안 이어지면 한 칸 올려 봄
const Q_DROP_MS = 25, Q_DROPS = 5; // 평균은 괜찮아도 이보다 긴 장면이 1초에 다섯 번 넘게 섞이면 '거칠음' → 3초 이어지면 한 칸 낮춤 (단, 0.64까지만. 두 칸을 낮춰도 그대로면 선명도 탓이 아니니 되돌림)
const Q_DOWN = 0.12, Q_UP = 0.1; // 한 번에 낮추는 폭(많이 느리면 두 배) · 올려 보는 폭
const Q_UP_WAIT = 6, Q_UP_WAIT_MAX = 96, Q_CAP = 150; // 올려 보기 전에 여유가 이어져야 하는 시간(초). 올렸다가 느려져서 되돌릴 때마다 두 배로 길어지고, 못 버틴 선명도는 이 시간(초) 동안 다시 안 해 봄
const Q_HOLD = 120, Q_HOLD_MAX = 600;    // 낮춰도 소용없던 폰(계산이 느리거나 절전 모드)은 이 시간(초) 동안 다시 낮추지 않음. 되풀이되면 두 배씩
// 멀리 보이는 거리(m): [안개 시작, 안개 끝(여기부터는 하늘색)]. rear = 뒤를 비추는 작은 화면 (손톱만 해서 멀리는 안 보임)
const SEE = { full: { fog: [170, 640], rear: [90, 220] }, lite: { fog: [90, 330], rear: [60, 130] } };
const MAP_W = 264, MAP_H = 312, MAP_SC = 1.7, MAP_Y = 0.76; // 주행 중 미니맵: 캔버스 크기(px, 화면에는 절반 크기), 확대(px/m), 내 차가 놓이는 높이(위에서부터의 비율) → 앞 약 140m · 좌우 ±78m · 뒤 약 44m가 보임
const KMH = 6.4;             // 화면에 보여 주는 속도 = m/s × 이 값 (실제보다 빠르게 느껴지도록)
const SKY = '#a9dcff', GRASS = '#74c365';
const PIT_W = 24;            // 낭떠러지 밖 골짜기의 폭 (m). 다른 길 · 광장 가까이에서는 좁아짐
const PIT_D = 160;           // 골짜기 깊이 (m): 바닥이 안 보이게 아래로 갈수록 검어짐

let api = null, root = null, renderer = null, scene = null, camera = null, built = false, running = false, raf = 0;
let T = null, world = null, worldKey = ''; // worldKey: 다 지어 둔 코스 (keyOf)
let lite = false;            // 가벼운 그래픽: 메인 화면 설정(settings.lite)이나 이 폰의 설정(api.lite)이 켜져 있으면. 먼 배경 · 자잘한 장식을 빼고 점을 덜 그림 (주행 계산은 똑같음)
const keyOf = (id, light) => id + (light ? '|lite' : '');
let me = null, inp = Kart.newInput(), ps = Track.newProgress(), myKart = null;
let myKt = 0, basicOn = false; // 이번 판에 내가 탄 카트 종류 (서버가 grid 소식으로 알려 줌), 메인 화면의 '기본 카트만'
let movers = [];             // 움직이는 지형지물 [{ ob, mesh }]
let campus = null, rushing = false, late = null; // 원본 캠퍼스 (theme.campus, campus.js) · 이미 출발하려는 중이라 캠퍼스를 기다리지 않는지 · 달리는 동안 마저 붙이는 중인 캠퍼스 { it, at }
let townView = null;         // 사막 도시: 카메라에서 먼 자잘한 장식을 끄는 함수
let spinners = [];           // 제자리에서 도는 장식 (바람개비)
let flows = [];              // 흐르는 바닥 그림 (물길)
let devs = null;             // 경기 시계로 움직이는 장치의 그림 (기차 · 건널목 차단기 · 셔터 · 네거리 울타리). buildWorld가 만들고 moveDevices가 매 화면 움직임
const gSt = { open: true, left: 0, since: 0 }, pSt = { h: 1, slam: false, solid: false, next: 0 };
const others = new Map();    // 번호 → { p: Proxy, kart, lap, next, s }
const wS0 = {}, wS = {}, wLoc = {}, wM = new THREE.Matrix4(), wA = new THREE.Vector3(), wB = new THREE.Vector3(), wC = new THREE.Vector3(); let warpedNow = false; // 말린 길 그리기용
const hitRes = { hit: false, jx: 0, jz: 0 }, lastHit = new Map(), gTmp = {}, held = new Map(); // held: 손가락 번호 → 누르고 있는 버튼
let clockOff = Infinity, lateRun = 0, goAt = 0, lapsTotal = 3, phase = 'lobby', bumpOn = true, infOn = false, startTap = 0, startLevel = 0, finished = false, myPlace = 0, endLeft = -1;
let lastTm = -Infinity, sendAt = 0; // lastTm: 마지막으로 받은 위치 소식의 서버 시각, sendAt: 내 위치를 다음에 보낼 때
// 달리는 화면의 카메라: 서 있을 때(0)와 최고 속도일 때 더해지는 만큼(1), 부스터일 때 더해지는 만큼(B). FOV: 위아래로 보이는 각(도), D: 차 뒤 거리(m), H: 높이(m), P: 내려다보는 기울기
// TURN: 화면이 차를 따라 도는 빠르기(1/초), SLIP: 가는 방향 쪽으로 옮겨 보는 몫. WIDE: 부스터를 켤 때 · 끝날 때 시야가 바뀌는 빠르기(1/초), GO: 속도가 바뀔 때 카메라가 물러나는 빠르기(1/초), VTOP: 최고 속도의 몇 배까지 물러나는지
const CAM = { TURN: 9.45, SLIP: 0.34, FOV0: 53, FOV1: 10, FOVB: 13, WIDE: 12, WIDE_OFF: 1, D0: 6.3 * CAR, D1: 2.7 * CAR, GO: 1.2, VTOP: 1.4, TILT: 14, TILT_AIR: 2.8, H0: 3 * CAR, H1: 0.35 * CAR, P0: 0.25, P1: 0 };
let acc = 0, lastT = 0, px = 0, py = 0, pz = 0, pyaw = 0, camYaw = 0, camFov = 72, camY = 0, camBoost = 0, camWide = 0, camV = 0, camTilt = 0, camTiltV = 0, lyWas = 0, yWas = 0, camAir = 0, camHill = 0, camRoll = 0, rearA = 0, fxT = 0, shake = 0, wrongT = 0, resetAt = 0, fallCam = null, fallFrom = null, fallAt = 0; // fallCam: 낭떠러지에서 떨어지는 동안 멈춰 둔 카메라 자리
let gw = 0, gh = 0, rotated = false, quality = 1, bufW = 0, bufH = 0;
// 선명도 자동 조절의 상태. n · sum: 재는 중인 1초, skip: 이때까지는 재지 않음, slow · ok: 느림 / 여유가 이어진 횟수(초), wait: 올려 보기까지 기다릴 초,
// probe: 올려 보는 중(back = 되돌아갈 값), from: 낮추기 시작했을 때의 값과 속도, hold: 이때까지는 낮추지 않음
// drop · fast: 그 1초에 길었던 장면 · 아주 짧았던 장면의 수, rough: 거칠음이 이어진 횟수, cap · capT: 못 버틴 선명도와 그것을 잊을 때, key: 어느 코스의 것인지
const qt = { n: 0, sum: 0, skip: 0, slow: 0, ok: 0, wait: Q_UP_WAIT, probe: null, from: null, hold: 0, holdSec: Q_HOLD, drop: 0, fast: 0, rough: 0, mix: 0, beat: 0, cap: 9, capT: 0, key: '' };
let half = 0, lastV = -1e9; // 120Hz 화면을 다 못 채우는 폰: 두 번에 한 번만 그려서 고르게 60장 (8ms와 16ms가 섞이면 떨려 보임). half: 지난 그림에서 이만큼(ms) 안 지났으면 건너뜀 (0 = 끔)
// 코스마다 알맞았던 선명도를 이 기기에 적어 두고, 다음에 그 코스를 달릴 때는 처음부터 그 값으로 (출발할 때마다 몇 초씩 느린 채로 찾지 않게)
const qmem = (() => { try { return JSON.parse(localStorage.getItem('kart-quality')) || {}; } catch (e) { return {}; } })();
const qkeep = () => { const q = Math.round(quality * 100) / 100; if (!worldKey || qmem[worldKey] === q) return; qmem[worldKey] = q; try { localStorage.setItem('kart-quality', JSON.stringify(qmem)); } catch (e) { /* 못 적어도 됨 */ } };
let fpsShown = 0, frames = 0, fpsAt = 0, pingMs = null, pingBuf = [], pingTimer = 0, gapMax = 0;
let keyL = false, keyR = false, btnL = false, btnR = false;
let bananas = null, simT = NaN, lagMs = 0, rttMin = Infinity;
const wakeList = [];
let gSeen = 0, gLostAt = -1e9, gUpAt = -1e9; // 게이지: 마지막에 그린 양, 부딪혀서 잃은 때, 역방향 게이지로 확 찬 때
let lapToastUntil = 0, raceStart = 0, lastHud = 0, mapAt = 0, engineAt = 0, ibShown = 0, instWant = false, stockWait = false, exShown = 0, exAt = 0, tapShown = 0, mapBg = null, mapFit = null, bestLap = null;
const els = {};
let items = null; // 아이템전 화면 (itemview.js)
let attack = null; // 타임어택 (attackmode.js): 시계 · 한 스텝의 계산 · 반투명 상대 · 결과 화면을 그쪽이 맡음. 혼자 연습에만 있음
let drill = null, drillGo = 0; // 기술 연습장의 연습 카드 · 시범 · 판정 (drill.js). drillGo: 출발 부스터를 연습할 때 내 화면에서만 다시 세는 출발 신호 (srvNow 기준 ms, 0 = 없음)
const goNow = () => Math.max(goAt, drillGo), drillCount = (ms) => { drillGo = ms > 0 ? srvNow() + ms : 0; startTap = startLevel = 0; };
let teamOn = false, myTeam = 0, teamPct = [0, 0], tgShown = -1; // 스피드 팀전(team.js): 이번 판이 팀전인지, 내 팀, 팀 게이지가 찬 정도(%, 위치 소식의 tg), 화면에 그려 둔 정도
let exOff = false; // 익시드를 끈 판: 게이지가 안 차고(T.noEx) 버튼도 안 보임. 메인 화면 · 혼자 연습의 설정 (연습장과 타임어택은 늘 켬)
let towOn = false, towMax = 0, towGone = 0, towTold = false; // 견인: 메인 화면 설정, 결승까지의 거리, 풀린 지(ms 시각), 이번 판에 알려 줬는지
let castEl = null, castAt = NaN, castEye = null, maxPixels = 0; // 중계 화면(메인 화면, 아래 stage): 그림을 넣을 칸 · 보고 있는 시각 · 보고 있는 차 · 점의 수 상한
let cast = null, watching = false, castOn = false, finAt = 0, myMs = 0; // 폰의 중계 · 다시 보기(cast.js): 지금 그 화면인지 · 중계 그림을 그리는 중인지 · 내가 결승선을 넘은 때(화면 시계) · 내 기록
const WATCH_MS = 1700; // 내가 들어온 뒤 이만큼은 '2등!'을 보여 주고, 그다음 아직 달리는 사람들의 중계로 넘어감
const setText = (el, s) => el.textContent !== s && ((el.textContent = s), true); // (바뀌었으면 true)
const PC = !('ontouchstart' in window) && matchMedia('(pointer: fine)').matches;

// ---------- 화면 틀 ----------
const CSS = `
#game { position: fixed; top: 0; left: 0; transform-origin: top left; overflow: hidden; background: ${SKY}; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif; user-select: none; -webkit-user-select: none; touch-action: none; z-index: 10; }
#game[hidden] { display: none; }
/* 노치 · 홈바 · 둥근 모서리를 피하는 여백 (게임 화면 기준 왼쪽 · 오른쪽 · 위 · 아래).
   세로로 든 폰은 화면을 90도 돌려 쓰므로, 게임 화면의 왼쪽 = 폰의 위(노치), 오른쪽 = 폰의 아래(홈바), 위 = 폰의 오른쪽, 아래 = 폰의 왼쪽 */
#game { --sl: env(safe-area-inset-left, 0px); --sr: env(safe-area-inset-right, 0px); --st: env(safe-area-inset-top, 0px); --sb: env(safe-area-inset-bottom, 0px); }
#game.rot { --sl: env(safe-area-inset-top, 0px); --sr: env(safe-area-inset-bottom, 0px); --st: env(safe-area-inset-right, 0px); --sb: env(safe-area-inset-left, 0px); }
#game .safe { position: absolute; inset: 0; padding: var(--st) var(--sr) var(--sb) var(--sl); visibility: hidden; pointer-events: none; }
#game canvas.view { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
#game .ui { position: absolute; pointer-events: none; text-shadow: 0 1px 3px rgba(0,0,0,.55); }
#game .place { left: calc(14px + var(--sl)); top: calc(10px + var(--st)); font-weight: 900; font-size: 44px; line-height: 1; font-style: italic; }
#game .place small { font-size: 18px; opacity: .85; font-style: normal; margin-left: 2px; }
#game .lap { left: calc(16px + var(--sl)); top: calc(60px + var(--st)); font-weight: 800; font-size: 15px; background: rgba(20,22,30,.45); padding: 3px 10px; border-radius: 999px; }
#game .time { left: calc(74px + var(--sl)); top: calc(11px + var(--st)); font-weight: 900; font-size: 18px; background: rgba(20,22,30,.45); padding: 5px 12px; border-radius: 999px; font-variant-numeric: tabular-nums; } /* (순위 옆. 화면 위 가운데는 뒷거울 자리) */
#game.mid .time { left: 50%; top: calc(10px + var(--st)); transform: translateX(-50%); font-size: 20px; padding: 4px 14px; } /* 타임어택(뒷거울이 없음) · 기술 연습장(왼쪽 위에 연습 카드): 가운데 */
#game .toast { left: 50%; top: calc(max(48px, var(--rh) + 8px) + var(--st)); transform: translateX(-50%); font-weight: 800; font-size: 14px; background: rgba(255,194,26,.92); color: #20222b; text-shadow: none; padding: 3px 12px; border-radius: 999px; opacity: 0; transition: opacity .25s; white-space: nowrap; }
#game .toast.on { opacity: 1; }
#game .map { right: calc(12px + var(--sr)); top: calc(10px + var(--st)); width: 132px; height: 156px; background: rgba(20,22,30,.4); border-radius: 16px; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.28); }
#game .perf { right: calc(14px + var(--sr)); top: calc(169px + var(--st)); font-size: 10px; font-weight: 700; opacity: .6; }
#game .speed { left: 50%; bottom: calc(12px + var(--sb)); transform: translateX(-50%); text-align: center; }
#game .speed b { font-size: 30px; font-weight: 900; font-style: italic; font-variant-numeric: tabular-nums; }
#game .speed small { font-size: 11px; font-weight: 700; opacity: .8; margin-left: 3px; }
#game .speed .ktag { margin-left: 6px; opacity: 1; font-weight: 900; text-shadow: 0 1px 3px rgba(0,0,0,.6); } /* 내 카트 종류 (기본이면 안 보임) */
#game .gauge { width: 150px; height: 9px; border-radius: 6px; background: rgba(20,22,30,.5); overflow: hidden; margin: 2px auto 0; }
#game .gauge.drag { box-shadow: 0 0 9px 2px rgba(255,194,26,.9); } /* 끌기 중: 게이지가 참 */
#game .gauge.lost { background: rgba(255,58,58,.95); box-shadow: 0 0 10px 3px rgba(255,58,58,.85); } /* 드리프트하다 벽에 부딪혀 모으던 게이지를 잃음 */
#game .gauge.up { box-shadow: 0 0 12px 4px rgba(255,236,120,.95); } /* 역방향 게이지: 한꺼번에 참 */
#game .gauge i { display: block; height: 100%; width: 100%; background: linear-gradient(90deg, #ffc21a, #ff7a1a); transform-origin: left center; transform: scaleX(0); }
#game .speed .tow { position: absolute; left: 50%; bottom: calc(100% - 3px); transform: translateX(-50%); font-size: 14px; font-weight: 900; color: #a8ffb4; white-space: nowrap; text-shadow: 0 1px 3px rgba(0,0,0,.7); } /* 견인: 펫과 올라간 최고 속도 */
#game .pips { display: flex; gap: 5px; justify-content: center; margin-top: 4px; }
#game .pips span { width: 22px; height: 9px; border-radius: 5px; background: rgba(20,22,30,.5); }
#game .pips span.on { background: #3fd0ff; box-shadow: 0 0 8px #3fd0ff; }
/* 스피드 팀전: 내 게이지 위의 팀 게이지, 바퀴 수 밑의 두 팀 점수. --tc 우리 팀 색(--tl 밝게 · --td 어둡게 · --ta 비치게), --od 상대 팀의 어두운 색 (applyState가 넣음) */
#game .tgauge { display: none; position: relative; width: 150px; height: 13px; margin: 1px auto 4px; border-radius: 8px; background: rgba(20,22,30,.6); box-shadow: 0 0 0 1.5px rgba(255,255,255,.55); overflow: hidden; }
#game.team .tgauge.on { display: block; }
#game .tgauge i { position: absolute; inset: 0; background: linear-gradient(90deg, var(--tc), var(--tl)); transform-origin: left center; transform: scaleX(0); transition: transform .18s; }
#game .tgauge b { position: absolute; inset: 0; font-size: 10px; line-height: 13px; font-weight: 900; font-style: normal; text-shadow: 0 1px 2px rgba(0,0,0,.8); }
#game .tgauge.near { box-shadow: 0 0 0 1.5px #fff, 0 0 12px 3px var(--tc); }
#game .tscore { display: none; left: calc(16px + var(--sl)); top: calc(90px + var(--st)); font-weight: 900; font-size: 15px; font-variant-numeric: tabular-nums; border-radius: 999px; overflow: hidden; box-shadow: 0 0 0 1.5px rgba(255,255,255,.5); }
#game.team .tscore { display: flex; }
#game .tscore span { padding: 3px 9px; background: var(--od); } #game .tscore span:first-child { background: var(--td); }
#game .tscore span.win::before { content: '▲'; font-size: 10px; margin-right: 3px; }
#game .pips span.tm { background: var(--tc); box-shadow: 0 0 0 1.5px #fff, 0 0 10px 2px var(--tc); }
#game .bBoost .lb { white-space: pre-line; text-align: center; line-height: 1.15; }
#game .bBoost.ready.tm { background: var(--ta); border-color: #fff; box-shadow: 0 0 16px 4px var(--tc); }
#game.edit .tscore { display: none !important; }
#game .big { left: 50%; top: 38%; transform: translate(-50%, -50%); font-weight: 900; font-size: 92px; font-style: italic; line-height: 1; white-space: nowrap; }
#game .big.small { font-size: 40px; padding: 6px 22px 8px; border-radius: 999px; background: var(--td); box-shadow: 0 0 0 2px rgba(255,255,255,.85); }
#game .warn { left: 50%; top: 24%; transform: translateX(-50%); font-weight: 900; font-size: 22px; background: rgba(255,61,60,.9); padding: 6px 18px; border-radius: 999px; display: none; }
#game .warn.on { display: block; }
/* 타임어택: 시간 밑에 기준 기록과의 차이, 그 아래로 알림 줄을 내림 */
#game .gap { left: 50%; top: calc(46px + var(--st)); transform: translateX(-50%); padding: 2px 11px; border-radius: 999px; background: rgba(20,22,30,.55); font-size: 14px; font-weight: 900; font-variant-numeric: tabular-nums; white-space: nowrap; }
#game .gap:empty { display: none; }
#game .gap.fast { color: #7dff9b; } #game .gap.slow { color: #ff9c9c; }
#game.atk .toast { top: calc(76px + var(--st)); }
#game.slim.atk.atk .result .row small.d { display: inline; }
#game.atk .place.word { font-size: 24px; top: calc(16px + var(--st)); }
#game.atk.replay .bReset, #game.atk.replay .keys { display: none; }
#game .btn { position: absolute; display: grid; place-items: center; font-weight: 900; border: 3px solid rgba(255,255,255,.65); background: rgba(20,22,30,.3); border-radius: 24px; text-shadow: 0 1px 2px rgba(0,0,0,.5); pointer-events: auto; touch-action: none; }
#game .btn.on { background: rgba(255,255,255,.4); border-color: #fff; }
#game { --rh: 50px; } /* 뒷거울의 높이 (layout이 화면 높이에 맞춰 넣음) */
#game .rear { display: none; box-sizing: border-box; top: var(--st); height: var(--rh); border: 2px solid rgba(255,255,255,.9); border-top: 0; border-radius: 0 0 6px 6px; box-shadow: 0 1px 6px rgba(0,0,0,.35); } /* (자리와 너비는 rearBox) */
#game .rear.on { display: block; }
#game .rear span { position: absolute; left: 5px; top: 2px; font-size: 10px; font-weight: 900; text-shadow: 0 1px 2px #000; }
#game.edit .rear { display: none !important; }
/* (왼쪽 위: 오른쪽에 있는 전체 · 복귀 · 익시드 버튼을 가리지 않게) */
#game .editbar { display: none; position: absolute; top: calc(8px + var(--st)); left: calc(12px + var(--sl)); width: max-content; max-width: min(440px, calc(100% - 300px - var(--sl) - var(--sr))); flex-wrap: wrap; justify-content: center; gap: 8px; align-items: center; padding: 8px 12px; border-radius: 14px; background: rgba(15,17,25,.88); font-size: 12px; white-space: nowrap; pointer-events: auto; z-index: 9; }
#game .editbar span { flex-basis: 100%; text-align: center; }
#game .editbar b { padding: 9px 13px; border-radius: 10px; background: #2c3144; font-size: 13px; touch-action: none; }
#game .editbar b[data-e="done"] { background: #ff3d8b; }
#game.edit { background: linear-gradient(#8fd3ff 0 46%, #747b8a 46% 100%); }
#game.edit .editbar { display: flex; }
#game.edit canvas.view, #game.edit .big, #game.edit .warn, #game.edit .toast, #game.edit .result, #game.edit .gap, #game.edit .keys, #game.edit .perf, #game.edit .time, #game.edit .lap, #game.edit .place { display: none !important; }
#game.edit .btn { display: grid !important; }
#game.edit .bItem2 { display: none !important; } /* (아이템전의 둘째 칸은 부스터 버튼 안에 붙어 있음) */
#game.edit .btn.sel { outline: 3px dashed #ffd23a; outline-offset: 5px; }
#game { --dir: min(136px, 17vmax); } /* 방향키 크기: 화면 긴 쪽의 17% (최대 136px) */
#game .bL, #game .bR { width: var(--dir); height: var(--dir); bottom: calc(16px + var(--sb)); font-size: 52px; border-radius: 28px; }
#game .bL { left: calc(18px + var(--sl)); }
#game .bR { left: calc(30px + var(--dir) + var(--sl)); }
#game .bDrift { width: 118px; height: 118px; right: calc(22px + var(--sr)); bottom: calc(20px + var(--sb)); font-size: 19px; border-radius: 50%; }
/* 누른 순간: 방향키는 작아졌다가 톡 튀며 파란 화살표로, 드리프트는 하얗게 번쩍하고 파란 글자로 (카러플 녹화를 한 장씩 보고 맞춤) */
#game .bL.on, #game .bR.on { background: rgba(170,212,238,.85); border-color: #e6f8ff; color: #2a9fe0; text-shadow: none; box-shadow: 0 0 16px 5px rgba(120,215,255,.75); animation: kpPop .25s linear; }
#game .bDrift.on { background: rgba(242,248,252,.92); border-color: #fff; color: #2f8fd8; text-shadow: none; box-shadow: 0 0 20px 8px rgba(70,180,255,.8); }
#game .bDrift.on::before { content: ''; position: absolute; inset: -14%; border-radius: 50%; background: #fff; pointer-events: none; animation: kpHit .2s linear both; }
#game.replay .bL.on, #game.replay .bR.on, #game.edit .btn { animation: none; } #game.replay .bDrift.on::before, #game.edit .bDrift.on::before { content: none; }
@keyframes kpPop { 0% { transform: scale(.75); } 10% { transform: scale(1); } 35% { transform: scale(1.08); } 100% { transform: none; } }
@keyframes kpHit { 0%, 35% { opacity: 1; } 100% { opacity: 0; } }
#game .bBoost { width: 84px; height: 84px; right: calc(152px + var(--sr)); bottom: calc(62px + var(--sb)); font-size: 15px; border-radius: 50%; border-color: #3fd0ff; }
#game .bBoost.ready { background: rgba(63,208,255,.45); }
#game .bBoost.ib { background: rgba(255,255,255,.8); border-color: #fff; color: #10222b; text-shadow: none; box-shadow: 0 0 0 4px rgba(63,208,255,.75), 0 0 26px 8px rgba(63,208,255,.85); } /* 아이템전에서 순간 부스터를 누를 때 (스피드전은 아래의 작은 불꽃 버튼이 켜짐) */
#game .bBoost.ib::after { content: '순간!'; position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); font-size: 16px; font-weight: 900; color: #fff; text-shadow: 0 0 6px #3fd0ff, 0 1px 2px #000; white-space: nowrap; }
#game.edit .bBoost.ib::after { content: none; }
/* 순간 부스터: 드리프트 버튼 왼쪽 위의 작은 불꽃. 늘 흐리게 떠 있다가 누를 수 있는 동안만 파랗게 켜짐 (카러플에서 잰 차례: 드리프트를 끊자마자 파란 원이 시계 방향으로 차오름(.arm) → 0.27초에 번쩍 → 켜진 채로(.lit) → 쓰거나 때가 지나면 바로 잿빛이 됐다가 흐려짐).
   원이 차는 동안 누른 것은 들고 있다가 켜지는 순간 나감 (instStep). 아이템전에서는 안 보임 (크기는 잴 수 있어야 해서 display: none을 안 씀) */
#game .bInst { width: 52px; height: 52px; right: calc(108px + var(--sr)); bottom: calc(132px + var(--sb)); font-size: 11px; border-radius: 50%; border-width: 2px; border-color: rgba(255,255,255,.26); background: rgba(14,18,30,.36); }
#game .bInst svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; border-radius: 50%; overflow: hidden; pointer-events: none; }
#game .bInst .pie { fill: none; stroke: #1c62c8; stroke-width: 50; stroke-dasharray: 100 100; stroke-dashoffset: 100; visibility: hidden; }
#game .bInst .fo { fill: rgba(214,220,232,.5); } #game .bInst .fi { fill: rgba(14,18,30,.5); } #game .bInst .fl { fill: #d8f6ff; opacity: 0; }
#game .bInst.lit { border-color: #7fe6ff; background: rgba(12,34,84,.92); box-shadow: 0 0 0 2px rgba(20,60,140,.55), 0 0 12px 3px rgba(63,190,255,.6); }
#game .bInst.arm .pie { visibility: visible; animation: kpPie .17s linear .05s both; } #game .bInst.lit .pie { visibility: visible; stroke-dashoffset: 0; }
#game .bInst.lit .fo { fill: #8fe6fb; } #game .bInst.lit .fi { fill: #f2fdff; }
#game .bInst.arm .fl { animation: kpFlash .09s linear .22s both; }
#game .bInst.out { animation: kpOut .12s linear; }
#game .bInst.on { background: rgba(255,255,255,.4); }
#game.pc .bInst.lit { opacity: 1; }
#game .btn.bInst.show .pie, #game.replay .bInst.on .pie { visibility: hidden; } #game .bInst.show .fo, #game.replay .bInst.on .fo { fill: #fff; } /* (분홍으로 켜질 때 파란 원이 덮지 않게) */
#game.item:not(.edit) .bInst { visibility: hidden; pointer-events: none; }
#game.edit .bInst { border-color: #7fe6ff; background: #14499c; } #game.edit .bInst .fo { fill: #8fe6fb; } #game.edit .bInst .fi { fill: none; } #game.edit .bInst::after { content: '순간'; position: relative; top: .55em; color: #06224f; text-shadow: none; letter-spacing: -.04em; }
@keyframes kpPie { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
@keyframes kpFlash { 0%, 100% { opacity: 0; } 35% { opacity: .85; } }
@keyframes kpOut { from { background: rgba(196,202,214,.85); border-color: rgba(236,240,248,.95); } to { background: rgba(14,18,30,.36); border-color: rgba(255,255,255,.26); } }
#game.low .map { transform: scale(.85); transform-origin: 100% 0; } #game.low2 .map { transform: scale(.7); } /* (아주 낮은 화면: 지도 모서리가 불꽃 버튼에 안 닿게) */
#game .bL.tap, #game .bR.tap { border-color: #ffc21a; } /* 끌기 중 다 돌았음: 반대쪽 방향키를 눌러 차를 폄 */
#game .bL.tap::before, #game .bR.tap::before { content: ''; position: absolute; inset: -3px; border-radius: inherit; box-shadow: 0 0 0 4px rgba(255,194,26,.9), 0 0 22px 6px rgba(255,194,26,.75); animation: kpTap .16s linear infinite alternate; pointer-events: none; } /* (그림자를 매 화면 새로 그리지 않게, 다 그려 둔 빛의 진하기만 바꿈) */
#game .bL.tap::after, #game .bR.tap::after { content: '펴기'; position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); font-size: 16px; font-weight: 900; color: #fff; text-shadow: 0 0 6px #ffc21a, 0 1px 2px #000; white-space: nowrap; }
#game.edit .bL.tap::after, #game.edit .bR.tap::after { content: none; }
@keyframes kpTap { from { opacity: .4; } to { opacity: 1; } }
/* 익시드: 버튼이 곧 게이지 (아래에서부터 차오름. 한 개가 다 차면 그 위로 둘째 것이 노랗게 차오르고, 아래 점 두 개가 모인 개수). 부스터 버튼 위. 아이템전의 '순간!' 글자와 둘째 칸을 피한 자리 */
#game .bExceed { width: 68px; height: 68px; right: calc(158px + var(--sr)); bottom: calc(174px + var(--sb)); font-size: 14px; border-radius: 50%; overflow: hidden; }
#game .bExceed i { position: absolute; inset: 0; background: linear-gradient(0deg, #8a3dff, #ff5edb); opacity: .55; transform-origin: center bottom; transform: scaleY(0); }
#game .bExceed i.n2 { background: linear-gradient(0deg, #ff8a1f, #ffe14d); }
#game .bExceed span { position: relative; }
#game .bExceed u { position: absolute; left: 0; right: 0; bottom: .64em; display: flex; gap: .28em; justify-content: center; text-decoration: none; } /* (em: 버튼 크기를 바꾸면 같이 커지고 작아짐) */
#game .bExceed u b { width: .64em; height: .64em; box-sizing: border-box; border-radius: 50%; background: rgba(20,22,30,.55); border: .1em solid rgba(255,255,255,.75); }
#game .bExceed u b.on { background: #fff; border-color: #fff; box-shadow: 0 0 6px 1px #ff5edb; }
#game .bExceed.ready { border-color: #ff8bea; }
#game .bExceed.ready i { opacity: .85; }
#game .bExceed.full { box-shadow: 0 0 12px 3px rgba(255,94,219,.8); }
#game .bExceed.max { border-color: #ffe14d; box-shadow: 0 0 16px 5px rgba(255,200,60,.9); }
#game .bExceed.use { border-color: #fff; box-shadow: 0 0 0 4px rgba(255,94,219,.7), 0 0 22px 7px rgba(190,80,255,.8); }
#game.nov:not(.edit) .bInst { visibility: hidden !important; } /* 초보모드: 순간 부스터가 없음 */
#game.noex:not(.edit) .bExceed { visibility: hidden !important; } /* 익시드를 끈 판. (display: none이 아닌 까닭은 아래 중계 쪽 설명) */
#game .bBrake { width: 64px; height: 64px; right: calc(246px + var(--sr)); bottom: calc(20px + var(--sb)); font-size: 12px; border-radius: 50%; }
#game .bFull { width: 58px; height: 34px; right: calc(218px + var(--sr)); top: calc(12px + var(--st)); font-size: 12px; border-width: 2px; border-radius: 12px; }
#game .bReset { width: 58px; height: 34px; right: calc(152px + var(--sr)); top: calc(12px + var(--st)); font-size: 12px; border-width: 2px; border-radius: 12px; }
#game.pc .btn { opacity: .5; }
/* 1위 영상 · 봇 주행 구경: 버튼은 그 사람 · 봇이 누른 대로 분홍색으로 켜지기만 함 (연습장의 시범과 같은 색) */
#game.replay .btn { pointer-events: none; opacity: 1; } #game.replay .bFull { pointer-events: auto; }
#game.replay .btn.on { background: rgba(255,61,139,.75) !important; border-color: #fff !important; box-shadow: 0 0 0 4px rgba(255,61,139,.5) !important; color: #fff; }
#game.replay .bExceed:not(.on) { border-color: rgba(255,255,255,.65); box-shadow: none; } #game.replay .bExceed i { opacity: .45; } #game.replay .bExceed.on i { opacity: 0; } /* (익시드는 다 찼을 때 · 쓰는 동안의 빛도 분홍이라 누른 것처럼 보임 → 게이지만 옅게) */
#game.replay .bItem2.on { opacity: 1 !important; } /* (방금 쓴 칸은 비어서 옅어짐) */
#game .keys { left: 50%; bottom: calc(86px + var(--sb)); transform: translateX(-50%); font-size: 12px; font-weight: 700; background: rgba(20,22,30,.5); padding: 5px 12px; border-radius: 999px; white-space: nowrap; display: none; }
#game.pc .keys { display: block; } #game:not(.replay) .keys { box-sizing: border-box; width: max-content; max-width: calc(100% - 620px); white-space: normal; text-align: center; text-wrap: balance; border-radius: 14px; } /* (좁은 창: ▶ 버튼을 덮지 않게 두세 줄로) */ @media (max-width: 900px) { #game:not(.replay) .keys { display: none; } } #game.pc.team .keys { bottom: calc(104px + var(--sb)); } /* (팀 게이지만큼 위로) */
#game .keys kbd { display: inline-block; min-width: 1em; margin: 0 2px; padding: 1px 6px; border-radius: 6px; background: rgba(255,255,255,.18); font: inherit; text-align: center; }
#game .keys kbd.on { background: #ff3d8b; box-shadow: 0 0 0 2px rgba(255,255,255,.85); }
@media (max-width: 1260px) { #game.replay .keys { font-size: 0; } #game.replay .keys kbd { font-size: 12px; } } /* (좁은 창: 글자를 빼고 키만. 안 그러면 줄이 ▶ 버튼 밑으로 들어감) */
@media (max-width: 900px) { #game.replay .keys { display: none; } }
#game .time.hurry { left: 50%; top: calc(max(48px, var(--rh) + 6px) + var(--st)); transform: translateX(-50%); font-size: 23px; background: rgba(255,61,60,.92); } /* 1등이 들어온 뒤: 이 안에 못 들어오면 리타이어 (뒷거울 바로 밑 가운데에 크게, 알림 줄은 그 아래로) */
#game .time.hurry ~ .toast { top: calc(max(48px, var(--rh) + 6px) + 42px + var(--st)); } #game .time.hurry ~ .warn { top: max(24%, calc(max(48px, var(--rh) + 6px) + 74px + var(--st))); }
/* 중계 · 다시 보기 · 결과가 나오는 동안에는 주행 화면의 버튼과 계기를 치움 */
#game.watch .ui:not(.result), #game.res .ui:not(.result) { display: none !important; }
#game.watch .btn, #game.res .btn { visibility: hidden !important; } /* (display: none으로 치우면 크기가 0으로 재져서, 그동안 applyLayout이 불릴 때 옮겨 둔 버튼이 기본 자리로 돌아감) */
/* 결과: 뒤의 다시 보기가 비치게 투명하게, 오른쪽에. 순위가 길면 순위만 굴리고 준비 버튼은 늘 보임 */
#game .result { inset: 0; display: none; align-items: center; justify-content: flex-end; padding: calc(8px + var(--st)) calc(12px + var(--sr)) calc(8px + var(--sb)) 0; background: linear-gradient(90deg, rgba(10,12,18,0) 38%, rgba(10,12,18,.42)); pointer-events: auto; text-shadow: 0 1px 3px rgba(0,0,0,.7); }
#game .result.on { display: flex; }
#game .result .box { box-sizing: border-box; display: flex; flex-direction: column; width: clamp(290px, 46%, 470px); max-height: 100%; background: rgba(20,22,30,.5); border: 1px solid rgba(255,255,255,.16); border-radius: 20px; padding: 14px 16px; }
#game .result h3 { margin: 0 0 2px; font-size: 28px; line-height: 1.1; font-style: italic; }
#game .result h3 small { margin-left: 8px; font-size: 17px; font-style: normal; font-variant-numeric: tabular-nums; }
#game .result h3 small.out { color: #ff8a8a; }
#game .result p { margin: 0 0 8px; font-size: 13px; color: #e6e8f0; }
#game .result .rows { flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-x pan-y; } /* (pan-x도 허락: 세로로 든 폰은 화면이 돌아가 있어 손가락이 옆으로 움직임) */
#game .result .row { display: flex; align-items: center; gap: 9px; padding: 5px 6px; border-top: 1px solid rgba(255,255,255,.12); font-weight: 700; font-size: 15px; }
#game .result .row.me { background: rgba(255,255,255,.2); border-radius: 8px; }
#game .result .row i { width: 12px; height: 12px; border-radius: 50%; flex: none; }
#game .result .row b { width: 18px; }
#game .result .row span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#game .result .row small { flex: none; font-size: 11px; opacity: .85; font-variant-numeric: tabular-nums; }
#game .result .row small.tp { font-size: 13px; font-weight: 900; opacity: 1; } /* 팀전: 이 사람이 팀에 보탠 점수 */
#game.slim .result .row small:not(.pb):not(.rec):not(.tp) { display: none; } /* (좁은 폰: 이름이 잘리지 않게) */
#game .result .row small.pb { color: #6fe3ff; opacity: 1; font-weight: 900; }
#game .result .row small.rec { color: #ffd23a; opacity: 1; font-weight: 900; }
#game .result .rline { flex: none; display: flex; gap: 8px; } #game .result .rline [hidden] { display: none; }
#game .result .rteam { flex: none; margin-top: 9px; padding: 11px 12px; border-radius: 12px; border: 2px solid #fff; box-sizing: border-box; text-align: center; font-size: 14px; font-weight: 900; }
#game .result .rteam.off { opacity: .55; }
#game .result .rdy { flex: 1; margin-top: 9px; padding: 11px 8px; border-radius: 12px; background: rgba(255,61,139,.9); text-align: center; font-size: 17px; font-weight: 900; }
#game .result .rdy.on { background: rgba(47,174,76,.9); }
#game .result .rinfo { flex: none; margin-top: 5px; text-align: center; font-size: 12px; font-weight: 700; opacity: .9; }
#game .result .row u.ok { text-decoration: none; margin-left: 6px; font-size: 12px; font-weight: 900; color: #5be37d; }
#game .result .row em { flex: none; font-style: normal; font-variant-numeric: tabular-nums; }
#game .result .row em.out { color: #ff8a8a; font-size: 13px; }
@media (max-height: 440px), (max-width: 440px) { /* 폰(가로로 쓰면 높이가 낮음): 여덟 명이 한 화면에 들어오게 촘촘하게 */
  #game .result .box { padding: 9px 13px; border-radius: 16px; }
  #game .result h3 { font-size: 23px; }
  #game .result p { margin-bottom: 4px; font-size: 12px; }
  #game .result .row { padding: 3px 5px; font-size: 14px; }
  #game .result .rdy { margin-top: 6px; padding: 8px; font-size: 16px; } #game .result .rteam { margin-top: 6px; padding: 6px 10px; font-size: 13px; }
  #game .result .rinfo { margin-top: 3px; font-size: 11px; }
}
`;

const keyLine = (s) => s.replace(/ (?!·)/g, '\u00a0').replace(/·\u00a0/g, '· '); // 키보드 안내 줄: 줄이 바뀌어도 '· ' 뒤에서만
function buildDom() {
  const st = document.createElement('style'); st.textContent = CSS + (window.ItemView ? window.ItemView.CSS : ''); document.head.appendChild(st);
  root = document.createElement('div'); root.id = 'game'; root.hidden = true;
  if (PC) root.classList.add('pc');
  root.innerHTML =
    '<div class="ui place"><span class="pn">-</span><small class="pt"></small></div>' +
    '<div class="ui lap">1 / 3 바퀴</div><div class="ui tscore"><span></span><span></span></div><div class="ui time">0:00.0</div><div class="ui gap"></div><div class="ui toast"></div>' +
    '<canvas class="ui map" width="' + MAP_W + '" height="' + MAP_H + '"></canvas><div class="ui perf"></div>' +
    '<div class="ui speed"><b class="kmh">0</b><small>km/h</small><small class="ktag"></small><span class="tow"></span><div class="tgauge"><i></i><b>팀 부스터</b></div><div class="gauge"><i></i></div><div class="pips"><span></span><span></span></div></div>' +
    '<div class="ui big"></div><div class="ui warn">반대 방향이에요!</div>' +
    '<div class="ui keys">' + keyLine('← → 조향 · Shift 드리프트 · Space 부스터 · ↑ 순간 부스터 · V 익시드 · ↓ 브레이크 · R 복귀') + '</div>' +
    '<div class="btn bL" data-k="L">◀</div><div class="btn bR" data-k="R">▶</div>' +
    '<div class="btn bDrift" data-k="drift">드리프트</div><div class="btn bBoost" data-k="boost"><span class="lb">부스터</span><div class="ic"></div><b class="cnt"></b><small class="sub"></small><div class="btn bItem2" data-k="item2"></div></div>' +
    // 순간 부스터: 작은 불꽃 버튼 (직접 그린 그림: 불꽃 안에 위로 솟는 화살표). .pie: 켜질 때 시계 방향으로 차오르는 파란 원, .fl: 번쩍
    '<div class="btn bInst" data-k="inst"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pie" cx="50" cy="50" r="25" pathLength="100" transform="rotate(-90 50 50)"/><path class="fo" d="M57 15C58 31 75 38 75 58C75 74 64 85 50 85C36 85 25 74 25 59C25 47 32 41 35 30C40 34 43 38 44 44C51 37 56 27 57 15Z"/><path class="fi" d="M50 47L63 62H56V74H44V62H37Z"/><circle class="fl" cx="50" cy="50" r="50"/></svg></div>' +
    '<div class="btn bExceed" data-k="exceed"><i></i><i class="n2"></i><span>익시드</span><u><b></b><b></b></u></div>' +
    '<div class="btn bBrake" data-k="brake">브레이크</div><div class="btn bReset" data-k="reset">복귀</div><div class="btn bFull">전체</div>' +
    '<div class="ui result"><div class="box"><h3></h3><p></p><div class="rows"></div><div class="rline"><div class="rteam" hidden></div><div class="rdy" hidden></div></div><div class="rinfo" hidden></div></div></div>' +
    '<div class="ui rear"><span>뒤</span></div><div class="safe"></div>' +
    '<div class="editbar"><span>버튼을 끌어서 옮기고, 누른 버튼은 크기를 바꿀 수 있어요</span><b data-e="minus">작게</b><b data-e="plus">크게</b><b data-e="flip">좌우 바꾸기</b><b data-e="krr">카러플 배치</b><b data-e="reset">처음으로</b><b data-e="done">완료</b></div>';
  document.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  Object.assign(els, { pn: q('.pn'), pt: q('.pt'), lap: q('.lap'), time: q('.time'), gap: q('.gap'), toast: q('.toast'), map: q('.map'), perf: q('.perf'), kmh: q('.kmh'), tow: q('.tow'), ktag: q('.ktag'),
    rear: q('.rear'), gauge: q('.gauge i'), pips: root.querySelectorAll('.pips span'), big: q('.big'), warn: q('.warn'), boost: q('.bBoost'), ex: q('.bExceed'), exFill: root.querySelectorAll('.bExceed i'), exPips: root.querySelectorAll('.bExceed u b'), keys: q('.keys'), bL: q('.bL'), bR: q('.bR'), drift: q('.bDrift'), brake: q('.bBrake'), item2: q('.bItem2'), reset: q('.bReset'), inst: q('.bInst'),
    result: q('.result'), rTitle: q('.result h3'), rSub: q('.result p'), rRows: q('.result .rows'), rReady: q('.result .rdy'), rTeam: q('.result .rteam'), tgauge: q('.tgauge'), tfill: q('.tgauge i'), tscore: root.querySelectorAll('.tscore span'), boostLb: q('.bBoost .lb'), rInfo: q('.result .rinfo'), safe: q('.safe') });
  els.rReady.onclick = () => { const s = api && api.snap && api.snap(), my = s && api.me(), p = my && s.players.find((q2) => q2.id === my.id); if (p) api.send({ t: 'ready', v: !p.ready }); }; // 다음 판 준비 (모두 누르면 서버가 저절로 시작)
  els.rTeam.onclick = () => { if (api && api.send) api.send({ t: 'team' }); }; // 팀전: 다음 판은 반대 팀으로
  els.inst.addEventListener('animationend', (e) => { if (e.animationName === 'kpOut') els.inst.classList.remove('out'); });
  if (!castEl) bindInput(); // (중계 화면에는 조작이 없음)
}

function layout() {
  if (!root || castEl) return;
  const vw = window.innerWidth, vh = window.innerHeight;
  rotated = vh > vw; // 세로로 들고 있으면 화면을 돌려서 가로로 씀
  gw = rotated ? vh : vw; gh = rotated ? vw : vh;
  root.style.width = gw + 'px'; root.style.height = gh + 'px';
  root.style.transform = rotated ? 'rotate(90deg) translateY(-100%)' : ''; root.classList.toggle('rot', rotated); root.classList.toggle('slim', gw < 760); root.style.setProperty('--rh', rearH() + 'px');
  if (renderer) { applyQuality(); camera.aspect = gw / gh; camera.updateProjectionMatrix(); }
  applyLayout(); if (cast) cast.resize(gw);
}
function applyQuality() {
  const dpr = window.devicePixelRatio || 1, cap = Math.sqrt((lite ? LITE_PIXELS : maxPixels || MAX_PIXELS) / Math.max(1, gw * gh)), ratio = Math.max(0.35, Math.min(dpr, 2, cap) * quality);
  if (bufW === gw && bufH === gh && Math.abs(renderer.getPixelRatio() - ratio) <= 0.01) return;
  bufW = gw; bufH = gh; renderer.setDrawingBufferSize(gw, gh, ratio); // 크기와 배율을 한 번에 바꿈 (따로 바꾸면 그리는 판을 두 번 다시 만듦)
}
// 코스가 바뀌거나 새 판이 시작될 때: 그 코스에서 알맞았던 값부터
function tuneFrom(key) {
  if (qt.from) quality = qt.from.q; // (낮춰 보다가 만 값은 버림)
  Object.assign(qt, { key, n: 0, sum: 0, slow: 0, ok: 0, probe: null, from: null, drop: 0, fast: 0, rough: 0, mix: 0, beat: 0, cap: 9 }); half = 0;
  const q = qmem[key]; if (q >= QUALITY_MIN && q <= 1) quality = q; qt.wait = quality < 1 ? Q_UP_WAIT * 3 : Q_UP_WAIT; applyQuality();
}
// 매 화면 불림. 최근 약 1초의 평균 간격으로 판단함 (페인트볼과 같은 방식)
function tuneQuality(ms1, t, beat = 99) { // beat: 화면이 알려 준 시각끼리의 간격 (ms1은 우리 차례가 온 시각이라 조금씩 흔들림 → 화면이 몇 Hz인지는 이것으로 봄)
  if (qt.key !== worldKey) tuneFrom(worldKey);
  // 한 장이 크게 멈춘 것(코스 만들기 · 다른 앱에 갔다 옴)은 선명도와 상관없으니 세지 않고, 그 직후 잠깐도 건너뜀
  if (ms1 > 250) { qt.n = qt.sum = qt.drop = qt.fast = qt.beat = 0; qt.skip = t + 500; return; }
  if (t < qt.skip) return;
  qt.n++; qt.sum += ms1; if (ms1 > Q_DROP_MS) qt.drop++; if (beat < 9.6) { qt.fast++; qt.beat += beat; } // (105Hz보다 빠른 화면에서 안 놓친 장면. 90 · 100Hz 화면은 여기 안 걸림)
  if (qt.sum < 1000) return;
  const ms = qt.sum / qt.n, drop = qt.drop, mix = qt.fast / qt.n, step = qt.beat / qt.fast; qt.n = qt.sum = qt.drop = qt.fast = qt.beat = 0;
  if (!half && !castEl) { qt.mix = mix > 0.08 && mix < 0.8 ? qt.mix + 1 : 0; if (qt.mix >= 3) { half = (Math.ceil(11 / step) - 0.5) * step; qt.skip = t + 400; return; } }
  const slow = ms > Q_SLOW_MS, rough = !slow && drop >= Q_DROPS, ok = ms < Q_OK_MS && drop <= 2;
  const set = (q) => { quality = q; applyQuality(); qt.skip = t + 400; qt.slow = 0; qt.ok = 0; qt.rough = 0; if (!qt.probe && !qt.from) qkeep(); }; // 바꾼 직후 잠깐은 재지 않음. (낮춰 보는 중의 값은 효과가 있을 때만 적음)
  if (qt.probe) { // 한 칸 올려 보는 중: 3초 안에 느려지면 이 폰은 못 버티는 것 → 되돌리고 다음엔 더 오래 기다렸다가 해 봄
    if (slow || rough) { const back = qt.probe.back; qt.probe = null; qt.wait = Math.min(Q_UP_WAIT_MAX, qt.wait * 2); qt.cap = quality; qt.capT = t + Q_CAP * 1000; set(back); }
    else if (--qt.probe.left <= 0) { qt.probe = null; qt.wait = Q_UP_WAIT; qkeep(); }
    return;
  }
  if (slow || rough) {
    qt.ok = 0; if (slow) qt.rough = 0; else qt.slow = 0;
    if ((slow ? ++qt.slow < 2 : ++qt.rough < 3) || t < qt.hold) return;
    const floor = slow ? QUALITY_MIN : 0.64, from = qt.from, back = () => { qt.from = null; qt.hold = t + qt.holdSec * 1000; qt.holdSec = Math.min(Q_HOLD_MAX, qt.holdSec * 2); set(from.q); };
    if (rough && from && from.drop && from.q - quality > Q_DOWN * 1.5 && drop > from.drop * 0.6) return back(); // 두 칸을 낮춰도 여전히 거칠면 선명도 탓이 아님
    if (quality > floor) {
      if (!from) qt.from = { q: quality, ms, drop: rough ? drop : 0 }; // 낮추기 시작한 자리 (나중에 효과가 있었는지 견줌)
      set(Math.max(floor, quality - (ms > 25 ? Q_DOWN * 2 : Q_DOWN))); // 초당 40장도 안 되면 두 칸씩
    } else if (from && slow) { // 바닥까지 낮췄는데도 빨라지지 않았으면 선명도 탓이 아님(계산이 느리거나 절전 모드) → 처음 선명도로 되돌리고 한동안 그대로 둠
      if (ms > from.ms * 0.92) back(); else { qt.from = null; qkeep(); }
    } else if (from) qkeep(); // (거친 것이 줄기는 했음)
    return;
  }
  qt.slow = 0; qt.rough = 0; if (qt.from) qkeep(); if (!ok) { qt.ok = 0; if (ms < Q_OK_MS) qt.from = null; return; }
  qt.from = null;
  if (t > qt.capT) qt.cap = 9;
  const up = Math.min(1, quality + Q_UP); if (++qt.ok >= qt.wait && quality < 1 && up < qt.cap - 0.005) { qt.probe = { back: quality, left: 3 }; set(up); }
}

// ---------- 3D 재료 ----------
const col = (hex) => new THREE.Color(hex);
// 여러 도형을 한 덩어리로 합침 (그리는 횟수를 줄이기 위해). parts: [{ geo, color, m(행렬) }]
function merge(parts) {
  const pos = [], nor = [], cols = [];
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (p.m) g.applyMatrix4(p.m);
    const a = g.attributes.position.array, n = g.attributes.normal.array, c = col(p.color);
    for (let i = 0; i < a.length; i += 3) { pos.push(a[i], a[i + 1], a[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]); cols.push(c.r, c.g, c.b); }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return out;
}
// ---------- 큰 덩어리 나눠 담기 ----------
// 가까운 것끼리 max개쯤씩 묶음 (가로 · 세로 중 긴 쪽을 반으로 가르기를 되풀이). x · z: 자리, w: 하나의 무게
function* cluster(ids, x, z, w, max) {
  const out = [], go = function* (list, n) {
    if (n <= max || list.length < 2) { out.push(list.sort((a, b) => a - b)); return; } // (묶음 안에서는 처음 순서 그대로)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const i of list) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i]); }
    const v = x1 - x0 > z1 - z0 ? x : z; list.sort((a, b) => v[a] - v[b]);
    let k = 0, m = 0; while (k < list.length - 1 && m < n / 2) m += w[list[k++]];
    yield; yield* go(list.slice(0, k), m); yield* go(list.slice(k), n - m);
  };
  let n = 0; for (const i of ids) n += w[i]; if (ids.length) yield* go(ids, n); return out;
}
// 세모를 죽 늘어놓은 점 목록(at: { position: [값들, 3], color: [값들, 3], ... })을 가까운 것끼리 여러 덩어리로 나눠 world에 넣음
//  → 화면 밖의 덩어리는 three가 통째로 안 그림. 네모(세모 둘, 점 여섯)는 점 넷과 순서표로 바꿔 담아서 폰이 옮길 점도 줄어듦. 모양과 색은 그대로. max: 한 덩어리의 세모 수
const CUT = 6000; // 한 덩어리의 세모 수 (아주 큰 코스는 덩어리가 너무 많아지지 않게 전체의 1/8까지)
function* addCut(name, mat, at, max = CUT) {
  const made = [], keys = Object.entries(at), pos = at.position[0], nT = pos.length / 9, first = [], kind = [], cx = [], cz = [], wt = [];
  const same = (a, b) => { for (const [, [v, n]] of keys) for (let k = 0; k < n; k++) if (v[a * n + k] !== v[b * n + k]) return false; return true; };
  for (let t = 0, stop = 4000; t < nT;) {
    if (t > stop) { stop += 4000; yield; }
    const q = t * 3, two = t + 1 < nT, k = two && same(q + 1, q + 3) && same(q + 2, q + 5) ? 1 : two && same(q, q + 3) && same(q + 2, q + 4) ? 2 : 0, e = k ? 6 : 3; // 1: [a b c b d c], 2: [a b c a c d], 0: 짝 없는 세모
    let x = 0, z = 0; for (let j = 0; j < e; j++) { x += pos[(q + j) * 3]; z += pos[(q + j) * 3 + 2]; }
    first.push(q); kind.push(k); cx.push(x / e); cz.push(z / e); wt.push(k ? 2 : 1); t += k ? 2 : 1;
  }
  for (const ids of yield* cluster(first.map((_, i) => i), cx, cz, wt, max === CUT ? Math.max(CUT, nT / 8) : max)) {
    yield;
    let nv = 0, ni = 0; for (const i of ids) { nv += kind[i] ? 4 : 3; ni += kind[i] ? 6 : 3; }
    const idx = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni), geo = new THREE.BufferGeometry(), src = new Uint32Array(nv); let v = 0, c = 0;
    for (const i of ids) { const q = first[i];
      if (!kind[i]) { for (let j = 0; j < 3; j++) { src[v + j] = q + j; idx[c++] = v + j; } v += 3; continue; }
      src[v] = q; src[v + 1] = q + 1; src[v + 2] = q + 2; src[v + 3] = kind[i] === 1 ? q + 4 : q + 5;
      for (const j of kind[i] === 1 ? [0, 1, 2, 1, 3, 2] : [0, 1, 2, 0, 2, 3]) idx[c++] = v + j; v += 4; }
    for (const [key, [val, n]] of keys) { const a = new Float32Array(nv * n); for (let j = 0; j < nv; j++) for (let k = 0; k < n; k++) a[j * n + k] = val[src[j] * n + k]; geo.setAttribute(key, new THREE.BufferAttribute(a, n)); }
    geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat); m.name = name; world.add(m); made.push(m);
  }
  return made;
}
function* addMerged(name, parts) { const g = merge(parts), a = g.attributes; yield; yield* addCut(name, vcMat, { position: [a.position.array, 3], normal: [a.normal.array, 3], color: [a.color.array, 3] }); for (const q of parts) q.geo.dispose(); }
const mat4 = (x, y, z, ry, sx, sy, sz, rx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, 0)), new THREE.Vector3(sx || 1, sy || 1, sz || 1));
let vcMat = null, instMat = null, wheelGeo = null, wheelMat = null, flameGeo = null, flameMat = null, sparkGeo = null, sparkMat = null, shadowGeo = null, shadowMat = null, ghostDeep = null;
function sharedMats() {
  if (vcMat) return;
  ghostDeep = new THREE.MeshBasicMaterial({ colorWrite: false }); // (반투명 차: 깊이만)
  vcMat = new THREE.MeshLambertMaterial({ vertexColors: true }); vcMat.userData.keep = true; // (keep: 여러 코스가 같이 쓰므로 코스를 지울 때 안 지움)
  instMat = new THREE.MeshLambertMaterial({ vertexColors: true }); instMat.userData.keep = true; // 같은 모양을 여럿 찍는 것(InstancedMesh: 나무 · 바나나)용. 한 재질을 둘이 같이 쓰면 매 화면 셰이더를 다시 고르느라 느려짐
  wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.3, 12); wheelGeo.rotateZ(Math.PI / 2);
  wheelMat = new THREE.MeshLambertMaterial({ color: 0x23252d });
  flameGeo = new THREE.ConeGeometry(0.22, 1.1, 8); flameGeo.rotateX(-Math.PI / 2); flameGeo.translate(0, 0, -0.55);
  flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); // (불꽃 색은 차마다: k.fm · k.sm)
  sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.5);
  sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  shadowGeo = new THREE.CircleGeometry(1.25, 16); shadowGeo.rotateX(-Math.PI / 2);
  shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
  ringGeo = new THREE.RingGeometry(1.25, 1.6, 28); ringGeo.rotateX(-Math.PI / 2);
  pillarGeo = new THREE.CylinderGeometry(0.95, 0.95, 14, 18, 1, true); pillarGeo.translate(0, 7, 0);
  pillarTex = canvasTex(4, 64, (c, w, h) => { const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }); // 위로 갈수록 옅어짐
  for (let v = 0; v < 4; v++) boltGeos.push(boltGeo(v));
}
// ---------- 티어 꾸미기 ----------
// 로그인한 사람은 티어 색(서버가 알려 줌)으로 부스터 불꽃 · 드리프트 불꽃이 나와요. 겉모습만 다르고 주행은 똑같아요.
// 상위 티어(서버의 TIERS에 꾸미기가 적힌 티어)는 차 밑 빛 고리 + 출발선 빛기둥, 'bolt'는 번개, 'rainbow'는 무지개색. 봇 · 비로그인은 기본색.
let ringGeo = null, pillarGeo = null, pillarTex = null, fxLeft = NaN; // fxLeft: 출발 신호까지 남은 시간(ms). 빛기둥을 언제 보일지에 씀
const boltGeos = [];
function boltGeo(seed) { // 지그재그 번개 한 가닥 (서로 직각인 띠 두 장이라 어느 쪽에서 봐도 보임)
  const pos = [], idx = [], rnd = (i) => { const x = Math.sin(seed * 91.7 + i * 47.3) * 43758.5453; return x - Math.floor(x) - 0.5; };
  const pts = []; for (let i = 0; i <= 5; i++) pts.push([i === 0 || i === 5 ? 0 : rnd(i) * 0.7, i * 0.34, i === 0 || i === 5 ? 0 : rnd(i + 9) * 0.7]);
  for (const [ax, az] of [[1, 0], [0, 1]]) {
    const base = pos.length / 3;
    for (const [x, y, z] of pts) pos.push(x - ax * 0.05, y, z - az * 0.05, x + ax * 0.05, y, z + az * 0.05);
    for (let i = 0; i < 5; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
const tierKey = (pl) => (pl && pl.tierC ? pl.tierC + '|' + (pl.tierFx || '') : '') + (pl && pl.team != null ? '|t' + pl.team : ''); // 티어가 바뀌면(승급 · 강등) · 팀이 바뀌면 카트를 다시 만들 때 견줌

// 카트 한 대 (앞이 +z). 몸통은 한 덩어리, 바퀴 4개, 부스터 불꽃, 드리프트 불꽃
// ---------- 카트 스킨 ----------
// 모양만 다르고 성능은 같아요. 색은 참가할 때 받은 내 색을 그대로 씀.
const SKIN_NAMES = ['기본', '레이서', '버기', '로켓', '박스카', '오리', '원숭이'];
function skinParts(skin, color) {
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), S = (r) => new THREE.SphereGeometry(r, 12, 9), C = (r0, r1, h, n) => new THREE.CylinderGeometry(r0, r1, h, n || 10);
  const dark = '#2b2e38', white = '#f2f2f2', glass = '#20222b';
  const driver = (y, z) => [ // (rd: 드리프트 · 부스터 때 따로 움직이는 부분. 아래 riderPose)
    { rd: 0.6 + y, geo: B(0.5, 0.5, 0.42), color: '#3a3f4c', m: mat4(0, 0.82 + y, -0.3 + z) },
    { rd: 1, geo: S(0.27), color: '#ffffff', m: mat4(0, 1.26 + y, -0.28 + z) },
    { rd: 1, geo: B(0.44, 0.12, 0.2), color: glass, m: mat4(0, 1.27 + y, -0.07 + z) },
  ];
  if (skin === 1) return { wheel: 1, parts: [ // 레이서: 낮고 긴 앞코, 큰 뒷날개
    { geo: B(1.0, 0.22, 2.3), color, m: mat4(0, 0.32, 0) },
    { geo: B(0.42, 0.2, 1.3), color, m: mat4(0, 0.36, 1.05) },
    { geo: B(1.7, 0.07, 0.34), color: white, m: mat4(0, 0.26, 1.6) },
    { geo: B(0.3, 0.3, 1.1), color: white, m: mat4(-0.62, 0.45, -0.25) }, { geo: B(0.3, 0.3, 1.1), color: white, m: mat4(0.62, 0.45, -0.25) },
    { geo: B(1.6, 0.08, 0.45), color, m: mat4(0, 1.12, -1.05) },
    { geo: B(0.08, 0.56, 0.3), color: dark, m: mat4(-0.62, 0.84, -1.05) }, { geo: B(0.08, 0.56, 0.3), color: dark, m: mat4(0.62, 0.84, -1.05) },
    { geo: B(0.5, 0.36, 0.5), color: dark, m: mat4(0, 0.62, -0.75) },
    ...driver(-0.06, 0),
  ] };
  if (skin === 2) return { wheel: 1.3, parts: [ // 버기: 큰 바퀴, 높은 차체, 안전 틀
    { geo: B(1.1, 0.34, 1.9), color, m: mat4(0, 0.62, 0) },
    { geo: B(0.9, 0.24, 0.5), color, m: mat4(0, 0.78, 0.8) },
    { geo: B(1.3, 0.14, 0.2), color: dark, m: mat4(0, 0.5, 1.05) },
    { geo: B(0.09, 0.9, 0.09), color: dark, m: mat4(-0.5, 1.2, 0.2) }, { geo: B(0.09, 0.9, 0.09), color: dark, m: mat4(0.5, 1.2, 0.2) },
    { geo: B(0.09, 0.9, 0.09), color: dark, m: mat4(-0.5, 1.2, -0.75) }, { geo: B(0.09, 0.9, 0.09), color: dark, m: mat4(0.5, 1.2, -0.75) },
    { geo: B(1.1, 0.09, 1.05), color: dark, m: mat4(0, 1.66, -0.28) },
    { geo: B(0.5, 0.2, 0.12), color: '#ffd23a', m: mat4(0, 1.78, 0.18) },
    ...driver(0.22, 0),
  ] };
  if (skin === 3) return { wheel: 0.95, parts: [ // 로켓: 둥근 몸통, 뾰족한 코, 꼬리날개
    { geo: C(0.5, 0.5, 2.0, 12), color, m: mat4(0, 0.6, -0.05, 0, 1, 1, 1, Math.PI / 2) },
    { geo: new THREE.ConeGeometry(0.5, 0.9, 12), color: white, m: mat4(0, 0.6, 1.4, 0, 1, 1, 1, Math.PI / 2) },
    { geo: C(0.34, 0.46, 0.3, 12), color: dark, m: mat4(0, 0.6, -1.2, 0, 1, 1, 1, Math.PI / 2) },
    { geo: B(0.08, 0.7, 0.6), color: white, m: mat4(0, 1.2, -0.85) },
    { geo: B(1.7, 0.08, 0.6), color: white, m: mat4(0, 0.55, -0.85) },
    { geo: B(1.2, 0.1, 0.25), color: dark, m: mat4(0, 0.3, 0.72) }, { geo: B(1.2, 0.1, 0.25), color: dark, m: mat4(0, 0.3, -0.74) },
    { geo: S(0.3), color: '#9be0ff', m: mat4(0, 1.02, 0.1) },
    ...driver(0.02, -0.25),
  ] };
  if (skin === 4) return { wheel: 1.05, parts: [ // 박스카: 네모난 지붕 달린 차
    { geo: B(1.3, 0.5, 2.2), color, m: mat4(0, 0.55, 0) },
    { geo: B(1.2, 0.55, 1.3), color, m: mat4(0, 1.05, -0.2) },
    { geo: B(1.22, 0.3, 0.06), color: glass, m: mat4(0, 1.08, 0.46) }, { geo: B(1.22, 0.3, 0.06), color: glass, m: mat4(0, 1.08, -0.86) },
    { geo: B(0.06, 0.3, 0.9), color: glass, m: mat4(-0.61, 1.08, -0.2) }, { geo: B(0.06, 0.3, 0.9), color: glass, m: mat4(0.61, 1.08, -0.2) },
    { geo: B(1.34, 0.1, 0.12), color: white, m: mat4(0, 0.38, 1.12) }, { geo: B(1.34, 0.1, 0.12), color: white, m: mat4(0, 0.38, -1.12) },
    { geo: B(0.24, 0.14, 0.06), color: '#fff2a8', m: mat4(-0.42, 0.62, 1.11) }, { geo: B(0.24, 0.14, 0.06), color: '#fff2a8', m: mat4(0.42, 0.62, 1.11) },
    { geo: B(0.24, 0.12, 0.06), color: '#ff5a3c', m: mat4(-0.42, 0.62, -1.11) }, { geo: B(0.24, 0.12, 0.06), color: '#ff5a3c', m: mat4(0.42, 0.62, -1.11) },
  ] };
  if (skin === 5) return { wheel: 0.9, parts: [ // 오리: 둥근 몸, 머리, 부리
    { geo: S(0.78), color, m: mat4(0, 0.78, -0.1, 0, 1, 0.78, 1.35) },
    { rd: 1.1, geo: S(0.42), color, m: mat4(0, 1.5, 0.55) },
    { rd: 1, geo: B(0.34, 0.12, 0.4), color: '#ff9d2e', m: mat4(0, 1.44, 0.98) },
    { rd: 1, geo: S(0.07), color: glass, m: mat4(-0.2, 1.62, 0.86) }, { rd: 1, geo: S(0.07), color: glass, m: mat4(0.2, 1.62, 0.86) },
    { geo: B(0.16, 0.5, 0.7), color, m: mat4(-0.74, 0.86, -0.2, 0, 1, 1, 1, -0.25) }, { geo: B(0.16, 0.5, 0.7), color, m: mat4(0.74, 0.86, -0.2, 0, 1, 1, 1, -0.25) },
    { geo: new THREE.ConeGeometry(0.3, 0.6, 8), color, m: mat4(0, 1.05, -1.1, 0, 1, 1, 1, -Math.PI / 2.6) },
  ] };
  if (skin === 6) { // 원숭이: 둥근 몸과 머리, 얼굴 · 귀 · 팔, 동그랗게 말린 꼬리 (털 색 = 내 색)
    const skinC = '#f3d3a4', ear = (sg) => [
      { rd: 1, geo: S(0.2), color, m: mat4(sg * 0.5, 1.6, 0.34, 0, 0.5, 1, 1) },
      { rd: 1, geo: S(0.12), color: skinC, m: mat4(sg * 0.57, 1.6, 0.37, 0, 0.4, 1, 1) },
    ], arm = (sg) => [
      { geo: B(0.2, 0.2, 0.8), color, m: mat4(sg * 0.6, 0.98, 0.32, 0, 1, 1, 1, 0.32) },
      { geo: S(0.15), color: skinC, m: mat4(sg * 0.6, 0.84, 0.74) },
    ];
    return { wheel: 0.9, parts: [
      { geo: S(0.74), color, m: mat4(0, 0.78, -0.15, 0, 1, 0.8, 1.25) },                      // 몸
      { geo: S(0.46), color: skinC, m: mat4(0, 0.74, 0.42, 0, 0.8, 0.72, 0.62) },             // 배
      { rd: 1.1, geo: S(0.46), color, m: mat4(0, 1.52, 0.4) },                                         // 머리
      { rd: 1, geo: S(0.27), color: skinC, m: mat4(0, 1.6, 0.7, 0, 1.25, 0.8, 0.5) },                // 눈가
      { rd: 1, geo: S(0.3), color: skinC, m: mat4(0, 1.4, 0.74, 0, 1.1, 0.8, 0.7) },                 // 주둥이
      { rd: 1, geo: S(0.065), color: glass, m: mat4(-0.15, 1.63, 0.84) }, { rd: 1, geo: S(0.065), color: glass, m: mat4(0.15, 1.63, 0.84) },
      { rd: 1, geo: S(0.05), color: '#6b4a3a', m: mat4(0, 1.47, 0.95) },                             // 코
      { rd: 1, geo: B(0.2, 0.03, 0.04), color: '#6b4a3a', m: mat4(0, 1.34, 0.94) },                  // 입
      ...ear(1), ...ear(-1), ...arm(1), ...arm(-1),
      { geo: C(0.07, 0.07, 0.55, 8), color, m: mat4(0, 1.0, -1.08, 0, 1, 1, 1, -0.6) },        // 꼬리 (몸에서 위로)
      { geo: new THREE.TorusGeometry(0.26, 0.075, 6, 14, Math.PI * 1.6), color, m: mat4(0.26, 1.3, -1.24) },  // 말린 끝 (뒤에서 보면 동그랗게)
    ] };
  }
  return { wheel: 1, parts: [ // 기본
    { geo: B(1.15, 0.28, 2.1), color, m: mat4(0, 0.36, 0) },                 // 바닥판
    { geo: B(0.7, 0.3, 0.9), color, m: mat4(0, 0.5, 0.75) },                 // 앞코
    { geo: B(1.45, 0.12, 0.3), color: white, m: mat4(0, 0.34, 1.12) },       // 앞 범퍼
    { geo: B(0.34, 0.26, 1.0), color, m: mat4(-0.55, 0.5, -0.2) },           // 옆구리
    { geo: B(0.34, 0.26, 1.0), color, m: mat4(0.55, 0.5, -0.2) },
    { geo: B(0.62, 0.62, 0.22), color: dark, m: mat4(0, 0.78, -0.62) },      // 등받이
    { geo: B(1.3, 0.08, 0.36), color: dark, m: mat4(0, 1.02, -1.0) },        // 뒷날개
    { geo: B(0.08, 0.4, 0.1), color: dark, m: mat4(-0.5, 0.82, -1.0) },
    { geo: B(0.08, 0.4, 0.1), color: dark, m: mat4(0.5, 0.82, -1.0) },
    ...driver(0, 0),
    { geo: B(0.06, 0.3, 0.06), color: glass, m: mat4(0, 0.74, 0.26, 0, 1, 1, 1, -0.5) }, // 핸들 기둥
  ] };
}
function makeKart(color, name, skin, tier) { // tier: 참가자 정보(tierC · tierFx). 없으면 기본 불꽃색. (다른 사람의 카트 종류는 숨김: 이름표에 안 나옴)
  sharedMats();
  const sk = skinParts((skin | 0) % SKIN_NAMES.length, color), ghost = !!(tier && tier.ghost);
  if (ghost) for (const [x, z] of [[-0.68, 0.72], [0.68, 0.72], [-0.7, -0.74], [0.7, -0.74]]) sk.parts.push({ geo: wheelGeo.clone(), color: '#23252e', m: mat4(x, 0.3 * sk.wheel, z, 0, sk.wheel, sk.wheel, sk.wheel) }); // (반투명 차는 바퀴까지 한 덩어리로)
  const top = !name && !ghost ? sk.parts.filter((q) => q.rd) : []; if (top.length) sk.parts = sk.parts.filter((q) => !q.rd); // (운전자를 따로 떼는 것은 내 차만: 그리는 횟수를 아낌)
  const body = new THREE.Mesh(merge(sk.parts), ghost ? new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false }) : vcMat);
  const g = new THREE.Group(); g.scale.setScalar(CAR); // (차 모양의 숫자는 모두 CAR가 1일 때의 m. 바퀴 · 그림자 · 불꽃 · 펫 · 날개도 이 묶음의 자리 · 크기를 따라감)
  if (ghost) { const deep = new THREE.Mesh(body.geometry, ghostDeep); deep.renderOrder = 3; body.renderOrder = 4; body.add(deep); } // 깊이만 먼저 그려서 차 속이 겹쳐 비치지 않게
  g.add(body); let rider = null;
  if (top.length) { const h = top.find((q) => q.rd !== 1).rd, z = -0.3; rider = new THREE.Mesh(merge(top), vcMat); rider.geometry.translate(0, -h, -z); rider.position.set(0, h, z); body.add(rider); } // (허리 높이 h에서 꺾임)
  // 바퀴 · 그림자 · 불꽃은 자리만 들고 있고, 그리는 것은 drawFleet이 모든 차의 것을 한꺼번에 함 (차마다 따로 그리면 한 대에 그리기 명령이 여덟 번)
  const spot = (x, y, z, sx, sy, sz) => { const q = new THREE.Object3D(); q.position.set(x, y, z); q.scale.set(sx, sy, sz); return q; };
  const wheels = [[-0.68, 0.72], [0.68, 0.72], [-0.7, -0.74], [0.7, -0.74]].map(([x, z]) => spot(x * (sk.wheel > 1.1 ? 1.08 : 1), 0.3 * sk.wheel, z, sk.wheel, sk.wheel, sk.wheel));
  const tc = tier && tier.tierC ? tier.tierC : null, fx = (tc && tier.tierFx) || ''; // 티어 색과 꾸미기
  const tm = tier && tier.team != null && window.Team ? window.Team.TEAMS[tier.team] : null; // 팀전: 팀 부스터의 불꽃과 이름표 바탕이 팀 색
  const fm = new THREE.Color(tc || 0xff9a2a), sm = tc ? new THREE.Color(tc).lerp(new THREE.Color(0xffffff), 0.45) : new THREE.Color(0xf6fbff); // 부스터 불꽃 · 드리프트 불꽃 색
  const flame = spot(0, 0.5, -1.15, 1, 1, 1), sparks = [-0.7, 0.7].map((x) => spot(x, 0.12, -1.15, 1, 1, 1)); flame.visible = sparks[0].visible = sparks[1].visible = false;
  let ring = null, pillar = null, bolts = null;
  if (fx && (!lite || tier.all)) { // 상위 티어: 차 밑 빛 고리 + 출발선 빛기둥 (가벼운 그래픽에서는 불꽃 색만)
    const glow = (map) => new THREE.MeshBasicMaterial({ color: tc, map, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); // (forceSinglePass: 안 하면 앞 · 뒷면을 따로 두 번 그리고, 그때마다 셰이더를 다시 고름)
    ring = new THREE.Mesh(ringGeo, glow(null)); ring.position.y = 0.05; g.add(ring);
    pillar = new THREE.Mesh(pillarGeo, glow(pillarTex)); pillar.visible = false; g.add(pillar);
    if (fx === 'bolt') { // 번개 두 가닥: 가끔 번쩍이고, 부스터 · 드리프트 중에는 계속 튐
      const bm = new THREE.MeshBasicMaterial({ color: 0xfff7b0, side: THREE.DoubleSide }); bolts = [];
      for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(boltGeos[i], bm); b.visible = false; g.add(b); bolts.push(b); }
    }
  }
  const shadow = spot(0, 0.03 / CAR, 0, 0.75, 1, 1.1);
  let label = null;
  if (name) { // 다른 사람 차 위에 이름표
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const c = cv.getContext('2d'); c.font = '800 34px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const tw = c.measureText(name).width, badge = tc && tw + 30 <= 250, nx = badge ? 128 + 15 : 128; // 티어가 있으면 이름 앞에 티어 색 마름모
    if (tm) { const w = Math.min(250, tw + (badge ? 56 : 28)), x = 128 - w / 2; c.beginPath(); c.moveTo(x + 24, 9); c.arcTo(x + w, 9, x + w, 57, 24); c.arcTo(x + w, 57, x, 57, 24); c.arcTo(x, 57, x, 9, 24); c.arcTo(x, 9, x + w, 9, 24); c.closePath(); c.fillStyle = tm.color; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke(); } // 팀전: 이름표 바탕이 팀 색
    c.lineWidth = 7; c.strokeStyle = 'rgba(20,22,30,.85)'; const fit = tw > 246 ? 246 : undefined; c.strokeText(name, nx, 34, fit); c.fillStyle = '#fff'; c.fillText(name, nx, 34, fit); // (긴 이름은 좁혀서 다 보이게)
    if (badge) { const bx = nx - tw / 2 - 17; c.beginPath(); c.moveTo(bx, 21); c.lineTo(bx + 11, 34); c.lineTo(bx, 47); c.lineTo(bx - 11, 34); c.closePath(); c.lineWidth = 5; c.stroke(); c.fillStyle = tc; c.fill(); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, sizeAttenuation: false })); label.scale.set(0.34 / CAR, 0.085 / CAR, 1); label.position.y = 2.2; label.renderOrder = 5; /* (라인 연습의 화살표보다 위에) */ g.add(label);
  }
  if (ghost) { const f = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: fm, transparent: true, opacity: 0.4, depthWrite: false })); f.renderOrder = 4; flame.add(f); g.add(flame); }
  return { ghost, group: g, body, rider, wheels, flame, sparks, label, shadow, fx, fm, sm, tmC: tm ? new THREE.Color(window.Team.shade(tier.team, 3)) : null, tmF: 0, ring, pillar, bolts, boltSeq: -1, lx: 0, ly: 0, lz: 0, pitch: 0 };
}
function disposeKart(k) {
  scene.remove(k.group);
  k.body.geometry.dispose(); if (k.rider) k.rider.geometry.dispose(); if (k.ghost) { k.body.material.dispose(); k.flame.children[0].material.dispose(); }
  if (k.label) { k.label.material.map.dispose(); k.label.material.dispose(); }
  if (k.ring) k.ring.material.dispose(); if (k.pillar) k.pillar.material.dispose(); if (k.bolts) k.bolts[0].material.dispose();
}
// 글라이더로 나는 동안에는 도는 쪽으로 몸을 기울임 (보이는 모습만)
function bankOf(k, yaw, dt) {
  const w = k.wing > 0.3 && dt > 0.001 ? Kart.clamp(Kart.wrap(yaw - k.yawWas) / dt, -1.6, 1.6) : 0; k.yawWas = yaw;
  k.bank = (k.bank || 0) + (-w * 0.55 - (k.bank || 0)) * (1 - Math.exp(-dt * 5)); return Math.abs(k.bank) < 0.002 ? 0 : k.bank;
}
// 내 차의 운전자: 드리프트를 누르고 있는 동안 안쪽으로 몸을 기울임(0.3초에 20도, 0.5초에 25도 남짓). 놓으면 0.1초 머물다 0.7초쯤에 바로 섬. 부스터 동안에는 머리를 뒤로 젖힘 (카러플에서 잰 모양. 보이는 모습만)
function riderPose(k, side, boost, dt) {
  if (side !== k.rS) { k.rS = side; k.rT = 0; } k.rT += dt; const r = k.rider.rotation;
  if (side || k.rT > 0.1) r.z += (side * (boost ? 0.06 : 0.48) - r.z) * (1 - Math.exp(-dt * (side ? 4.5 : 5))); r.x += ((boost ? -0.7 : 0) - r.x) * (1 - Math.exp(-dt * (boost ? 20 : 8)));
}
function showKart(k, x, y, z, yaw, flags, steer, t, alt, dt) {
  // 비탈 · 점프에서 앞머리가 들리거나 숙여짐: 지난 화면에서 움직인 만큼으로 기울기를 구함
  const mx = x - k.lx, mz = z - k.lz, mh = Math.hypot(mx, mz);
  const want = mh > 0.02 && mh < 6 ? Kart.clamp(Math.atan2(y - k.ly, mh), -0.6, 0.6) * (mx * Math.sin(yaw) + mz * Math.cos(yaw) >= 0 ? 1 : -1) : 0;
  k.pitch += (want - k.pitch) * Math.min(1, (dt || 0.016) * 14);
  k.lx = x; k.ly = y; k.lz = z;
  // 바나나를 밟으면 두 바퀴 뱅글 (보이는 모습만 돌고, 실제 차 방향은 그대로)
  if (flags & F.SPIN) k.spin = Math.min(1, (k.spin || 0) + (dt || 0.016) / P.SPIN_T); else k.spin = 0;
  const sa = k.spin ? (1 - (1 - k.spin) * (1 - k.spin)) * Math.PI * 4 : 0;
  k.turn = sa;
  k.fallA = flags & F.FALL ? (k.fallA || 0) + (dt || 0.016) : 0; // 떨어지는 동안 앞으로 고꾸라지며 굴러감 (보이는 모습만)
  const fa = k.fallA ? Math.min(1, k.fallA / 1.2) * (k.rollOn ? 0.3 : 1) : 0; // (rollOn: 길 끝에서 기울어 넘어간 것이면 그쪽으로 굴러가므로(leanKart) 앞으로는 조금만)
  if (k.fallA && T && T.theme.pit) y = Math.max(y, 0.5 - T.theme.pit.deep); // 얕은 구덩이(발굴장): 바닥에 내려앉아 있다가 다시 출발
  const lift = flags & F.FALL || alt > 0.4 ? 0 : liftAt(x, y, z); k.lift = mh > 6 ? lift : (k.lift || 0) + (lift - (k.lift || 0)) * Math.min(1, (dt || 0.016) * (lift > (k.lift || 0) ? 30 : 10)); y += k.lift;
  k.group.position.set(x, y, z); k.group.rotation.set(k.spin ? 0 : -k.pitch + fa * 1.3, yaw + sa, fa * 0.8 + bankOf(k, yaw, dt || 0.016), 'YXZ');
  // 기차 · 셔터에 깔리면 납작해짐 (다시 출발할 때 뿅 하고 부풂)
  const fl = flags & F.FLAT ? 1 : 0; k.flat = (k.flat || 0) + (fl - (k.flat || 0)) * Math.min(1, (dt || 0.016) * (fl ? 30 : 9));
  if (k.flat > 0.004) k.group.scale.set(CAR * (1 + 0.4 * k.flat), CAR * (1 - 0.87 * k.flat), CAR * (1 + 0.4 * k.flat)); else if (k.flat) { k.flat = 0; k.group.scale.setScalar(CAR); }
  k.shadow.position.y = (0.03 - Math.max(0, alt || 0)) / CAR; // 그림자는 땅에 남음
  const drift = flags & (F.DRIFT_L | F.DRIFT_R), drag = flags & F.DRAG, boost = flags & (F.BOOST | F.MINI | F.EX); k.exF = flags & F.EX; k.tmF = k.tmC ? flags & TEAM_F : 0; // drag: 끌기, tmF: 팀 부스터
  k.wheelA = (k.wheelA || 0) + (-steer * 0.45 - (k.wheelA || 0)) * (1 - Math.exp(-(dt || 0.016) * 16)); k.wheels[0].rotation.y = k.wheels[1].rotation.y = k.wheelA;
  { const to = drift ? (flags & F.DRIFT_R ? -0.02 : 0.02) : drag && mh > 0.02 && mh < 6 ? -0.03 * Kart.clamp(Kart.wrap(Math.atan2(mx, mz) - yaw) / 0.35, -1, 1) : drag ? k.lean || 0 : -steer * 0.03; // 끌기: 방향키를 안 눌러도 미끄러지는 만큼 드리프트 쪽으로
    k.lean = (k.lean || 0) + (to - (k.lean || 0)) * (1 - Math.exp(-(dt || 0.016) * 14)); } // (눕고 서는 것이 한 순간에 튀지 않게)
  k.body.rotation.z = k.lean; if (k.rider) riderPose(k, flags & F.DRIFT_R ? 1 : flags & F.DRIFT_L ? -1 : 0, boost, dt || 0.016);
  k.out = boost ? (flags & F.BOOST ? 0.35 : 0) : Math.max(0, (k.out || 0) - (dt || 0.016)); // 부스터가 끝날 때: 한 번 더 길게 뿜고(0.15초) 가는 줄로 남았다가 꺼짐
  k.flame.visible = !!boost || k.out > 0;
  k.burn = boost ? (k.burn || 0) + (dt || 0.016) : 0; // 켜는 순간 길게 뿜었다가(0.3초) 짧은 두 줄로 줄어듦
  if (boost) { const s = (k.tmF ? 1.3 : flags & F.BOOST ? 1 : k.exF ? 0.85 : 0.6) * (0.85 + 0.3 * Math.sin(t * 0.06)) * (k.fx ? 1.3 : 1), long = 1 + (flags & F.BOOST ? 3.4 : 1.6) * Kart.clamp((0.5 - k.burn) / 0.2, k.tmF ? 0.35 : 0, 1); k.flame.scale.set(s * 0.85, s * 0.85, s * long); } // (팀 부스터: 끝까지 더 굵고 길게, 같은 색 차에 묻히지 않게 밝은 팀 색)
  else if (k.out > 0) { const w = (k.out > 0.2 ? 1 : 0.15) * (k.fx ? 1.3 : 1); k.flame.scale.set(w, w, 4.2 * Math.min(1, k.out / 0.12)); }
  k.sparks[0].visible = k.sparks[1].visible = !!(drift || drag);
  if (drift) { const s = 0.7 + 0.6 * Math.abs(Math.sin(t * 0.045)); k.sparks[0].scale.z = s; k.sparks[1].scale.z = 1.3 - s * 0.5; }
  else if (drag) { const s = 1 + 0.5 * Math.abs(Math.sin(t * 0.07)); k.sparks[0].scale.z = s; k.sparks[1].scale.z = 1.9 - s * 0.6; }
  if (k.fx === 'rainbow') { const h = (t * 0.0004) % 1; k.fm.setHSL(h, 1, 0.6); k.sm.setHSL((h + 0.33) % 1, 1, 0.7); }
  if (k.ring) { // 상위 티어 꾸미기 (겉모습만)
    if (k.fx === 'rainbow') { const h = (t * 0.0004) % 1; k.ring.material.color.setHSL((h + 0.5) % 1, 1, 0.6); k.pillar.material.color.setHSL((h + 0.5) % 1, 1, 0.7); }
    k.ring.position.y = (0.04 - Math.max(0, alt || 0)) / CAR; k.ring.rotation.y = t * 0.0012; k.ring.material.opacity = 0.7 + 0.2 * Math.sin(t * 0.005); // 고리는 그림자처럼 땅에 남음
    // 출발선 빛기둥: 출발을 기다리는 동안 서 있다가 '1' 전에 가늘어지며 사라짐 (출발 부스터 맞추는 데 방해 안 되게)
    const pa = fxLeft > 1300 ? Math.min(1, (fxLeft - 1300) / 900) : 0;
    k.pillar.visible = pa > 0;
    if (pa > 0) { k.pillar.material.opacity = (k.label ? 0.7 : 0.4) * pa * (0.85 + 0.15 * Math.sin(t * 0.012)); /* 내 차(이름표 없음)의 빛기둥은 앞이 가리지 않게 더 옅게 */ const w = 0.35 + 0.65 * pa; k.pillar.scale.set(w, 1, w); }
    if (k.bolts) {
      const seq = Math.floor(t / 100), on = boost || drift ? seq % 2 === 0 : seq % 6 === 0;
      if (on && seq !== k.boltSeq) { k.boltSeq = seq; for (let i = 0; i < 2; i++) { const b = k.bolts[i]; b.geometry = boltGeos[(seq + i * 2 + (Math.random() * 4 | 0)) % 4]; b.position.set((i ? 1 : -1) * (0.55 + Math.random() * 0.5), 0.1, -0.9 + Math.random() * 1.6); b.rotation.y = Math.random() * 6.28; } }
      k.bolts[0].visible = k.bolts[1].visible = on;
    }
  }
  k.group.visible = !(flags & F.GHOST) || !!(flags & (F.FLAT | F.FALL)) || Math.floor(t / 110) % 2 === 0; // 복귀 직후 · 연결 끊김은 깜빡임 (납작해진 · 떨어지는 동안은 그대로 보임)
}

// ---------- 길 가장자리에 걸친 차 (벽 없는 쪽): 기운 모습 · 땅에 남는 그림자 · 긁히는 불꽃 ----------
// 규칙은 kart.js의 edgeStep. 내 차는 계산한 상태(real = me)를 그대로 쓰고, 자리만 받는 차(다른 폰 · 봇 · 반투명 상대 · 중계 · 다시 보기)는 여기서 같은 식으로 셈.
// showKart가 차를 놓은 뒤(기울어진 굽이의 기울기까지 넣은 뒤)에 부름
const SCRAPE = new THREE.Color(0xffb53a), LEAN_BODY = 0.2 * CAR, LEAN_MID = 0.45 * CAR; // LEAN_BODY: 밑바닥의 높이, LEAN_MID: 굴러 떨어질 때 도는 가운데의 높이 (m)
const leanV = new THREE.Vector3(), leanQ = new THREE.Quaternion(), leanI = new THREE.Quaternion(), leanE = new THREE.Euler();
const leanNew = () => ({ hang: 0, edge: -9, edX: 0, edZ: 0, tip: 0, tipX: 0, tipZ: 0, tvX: 0, tvZ: 0, off: 0, offY: 0, lipT: 0, fly: false });
function leanOff(k) { k.eg = k.at = null; k.drop = 0; k.reach = 0; k.roll = 0; k.rollOn = false; k.scr = null; if (k.leaned) { k.leaned = false; k.shadow.visible = true; k.shadow.position.set(0, 0.03 / CAR, 0); k.shadow.quaternion.identity(); } }
function leanKart(k, real, x, y, z, gy, yaw, flags, hi, t, dt) { // gy: 땅 높이 (떠 있는 동안 그림자가 남는 곳)
  const fall = !!(flags & F.FALL), air = !!(flags & F.AIR); dt = Math.min(0.05, dt || 0.016);
  if (!T || !T.hasCliff || flags & (F.FLAT | F.RAIL) || (k.fell && !fall)) { k.fell = fall; if (k.eg || k.leaned || k.drop) leanOff(k); return; }
  k.fell = fall;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), q = real || k.eg || (k.eg = leanNew());
  if (!real && !fall) Kart.edgeLook(q, T, x, z, sy, cy, hi, y, air, dt);
  k.at = q; // (skidCar: 길 밖으로 나간 바퀴는 자국을 안 남김)
  let a = q.tip; const hang = fall ? 3 : q.hang, dir = a > 1e-4 ? 1 / a : 0, dx = q.tipX * dir, dz = q.tipZ * dir;
  if (fall) {
    const pit = T.theme.pit, down = pit ? y < 0.5 - pit.deep : !!real && real.ffl > -1e8 && y <= real.ffl + 0.01; // 바닥(얕은 구덩이 · 아래 땅)에 닿음
    if (down) { const e = 1 - Math.exp(-dt * 9), r = k.roll || 0; k.roll = r + (Math.round((a + r) / Math.PI) * Math.PI - a - r) * e; k.drop = (k.drop || 0) * (1 - e); } // 가까운 쪽으로 납작하게 누움
    else if (a > 0.15) { k.rollOn = true; k.roll = (k.roll || 0) + Kart.clamp(Math.hypot(q.tvX, q.tvZ), 1.2, 2.6) * dt; } // 넘어가던 쪽으로 계속 구르며 떨어짐
  }
  else {
    if (q.hang) k.reach = Math.abs(q.edX * cy - q.edZ * sy) * P.WHEEL_X + Math.abs(q.edX * sy + q.edZ * cy) * P.WHEEL_Z;
    if (!air) { const want = Math.min((k.reach || 0) * Math.sin(a), LEAN_BODY / Math.cos(a) + Math.max(0, q.edge) * Math.tan(a)); k.drop = (k.drop || 0) + (want - (k.drop || 0)) * (1 - Math.exp(-dt * 30)); } // 안쪽 바퀴가 닿은 채 내려앉다가, 밑바닥이 길 끝에 닿으면 그 점을 축으로 돎
  }
  if (a < 0.004 && !(k.drop > 0.004) && hang < 2) { if (k.leaned) { const eg = k.eg; leanOff(k); k.eg = eg; k.at = q; } k.scr = null; return; }
  k.leaned = true; const g = k.group, a0 = a; a += k.roll || 0; g.position.y -= k.drop || 0;
  if (a > 0.001) { // 세계 기준으로 (dx, dz) 쪽으로 a만큼 기울임. 구르는 것(roll)은 차 가운데를 축으로
    g.quaternion.premultiply(leanQ.setFromAxisAngle(leanV.set(dz, 0, -dx), a));
    if (k.roll) { const h = LEAN_MID * (Math.sin(a0) - Math.sin(a)); g.position.x += h * dx; g.position.z += h * dz; g.position.y += LEAN_MID * (Math.cos(a0) - Math.cos(a)); }
  }
  leanI.copy(g.quaternion).invert();
  const put = (o, wx, wy, wz) => o.position.set(wx - g.position.x, wy - g.position.y, wz - g.position.z).applyQuaternion(leanI).divideScalar(CAR), n = Kart.clamp(q.edge + 0.7 * CAR, 0, CAR); // 땅(세계)의 자리를 기운 차 기준으로
  k.shadow.visible = hang < 3; if (k.shadow.visible) { put(k.shadow, x - q.edX * n, (air ? Math.min(y, gy) : y) + 0.03, z - q.edZ * n); k.shadow.quaternion.copy(leanI).multiply(leanQ.setFromEuler(leanE.set(0, yaw, 0))); } // 그림자는 길 위에 평평하게, 길 끝 안쪽으로 당겨서
  const mv = Math.hypot(k.vx || 0, k.vz || 0);
  if (hang && hang < 3 && !air && mv > 5 && a > 0.07) { // 밑바닥이 길 끝에 긁히는 불꽃: 닿은 자리에서 뒤로 튐
    if (!k.scr) k.scr = [new THREE.Object3D(), new THREE.Object3D()];
    for (const s of k.scr) { const b = (0.5 + Math.random() * 1.1) * CAR, r = Math.random() * 0.3 * CAR, e = q.edge + r * 0.6 - 0.1 * CAR; put(s, x - q.edX * e - k.vx / mv * b, y + 0.05 * CAR + r, z - q.edZ * e - k.vz / mv * b); s.quaternion.copy(leanI).multiply(leanQ.setFromEuler(leanE.set(0.2 + Math.random() * 0.7, Math.atan2(k.vx, k.vz) + (Math.random() - 0.5) * 0.7, 0, 'YXZ'))); s.scale.set(0.45, 0.45, 0.4 + Math.random() * 0.9); }
  } else k.scr = null;
}

// ---------- 모든 차의 바퀴 · 그림자 · 불꽃을 한꺼번에 그림 ----------
const TEAM_F = 65536; // 깃발: 팀 부스터를 쓰는 중 (team.js의 FLAG)
const EX_FIRE = new THREE.Color(0xff4fe0); // 익시드 불꽃: 분홍 보라 (다른 사람이 써도 보임)
const FLEET = 16; // 한 번에 그릴 수 있는 차의 수
let fleet = null; const flM = new THREE.Matrix4();
function makeFleet() {
  const im = (geo, mat, n, tint) => { const m = new THREE.InstancedMesh(geo, mat, n); if (tint) m.setColorAt(0, mat.color); m.count = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
  fleet = { list: [im(wheelGeo, wheelMat, FLEET * 4), im(shadowGeo, shadowMat, FLEET), im(flameGeo, flameMat, FLEET * 2, true), im(sparkGeo, sparkMat, FLEET * 4, true)], n: [0, 0, 0, 0], back: [0, 0, 0, 0] };
  fleet.list.push(im(wingGeo(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), FLEET)); // 글라이더 날개
  if (window.PetView) { // 플라잉펫 (petview.js): 줄, 날개, 그리고 펫 종류마다 몸 하나씩. 아무도 안 데리고 나온 펫은 안 그림
    const G = window.PetView.shapes({ THREE, merge, mat4 });
    fleet.list.push(im(G.rope, new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), FLEET), im(G.wing, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), FLEET * 2, true)); for (const g of G.body) fleet.list.push(im(g, instMat, FLEET));
    petW = window.PetView.WING.map((w) => new THREE.Color(w.color));
  }
  fleet.n = fleet.list.map(() => 0); fleet.back = fleet.list.map(() => 0);
}
// ---------- 플라잉펫 ----------
// 차마다 k.pet(종류), k.pull(0 = 옆에서 나는 중 ~ 1 = 앞에서 끄는 중), k.tug(그쪽으로 가는 목표). 자리는 petview.js의 place
const petO = {}, petQ = [new THREE.Object3D(), new THREE.Object3D()], petUp = new THREE.Vector3(0, 1, 0), petHook = new THREE.Vector3(0, 0.55, 1.15), petM = new THREE.Matrix4(), petM2 = new THREE.Matrix4(), petM3 = new THREE.Vector3(); let petW = [], petAt = 0;
function petPut(k) {
  if (!petW.length || k.pet == null || k.flat > 0.3) return; const id = k.pet, V = window.PetView, q = V.place(petO, id, k.pull || 0, petAt, k.seed || (k.seed = 1 + Math.random() * 9)), [a, b] = petQ;
  a.position.set(q.x, q.y, q.z); a.rotation.set(q.pitch, q.yaw, q.roll, 'YXZ'); a.scale.setScalar(V.SIZE);
  if (k.turn) { a.position.applyAxisAngle(petUp, -k.turn); a.rotation.y -= k.turn; } // 바나나로 차가 뱅글 도는 동안 펫은 같이 안 돎
  a.updateMatrix(); petAdd(7 + id, k, a.matrix);
  const w = V.WING[id]; for (const s of [-1, 1]) { b.position.set(s * w.x, w.y, w.z); b.rotation.set(0, 0, s * q.flap); b.scale.set(s * w.s, w.s, w.s); b.updateMatrix(); petAdd(6, k, petM2.multiplyMatrices(a.matrix, b.matrix), petW[id]); }
  if (q.rope > 0 && !k.turn) { b.position.copy(petHook); b.rotation.set(0, 0, 0); b.lookAt(q.x, q.y - 0.12, q.z - 0.1); b.scale.set(1, 1, petHook.distanceTo(petM3.set(q.x, q.y - 0.12, q.z - 0.1)) * q.rope); b.updateMatrix(); petAdd(5, k, b.matrix); }
}
function petAdd(j, k, m, color) { const L = fleet.list[j], i = fleet.n[j]; if (i >= L.instanceMatrix.count) return; L.setMatrixAt(i, petM.multiplyMatrices(k.group.matrix, m)); if (color) L.setColorAt(i, color); fleet.n[j]++; }
// 견인: 누가 얼마나 끌리고 있는지. 다른 차의 것은 이미 받은 진행(바퀴 · 거리)으로 여기서 스스로 셈 (따로 오는 소식이 없음). far(o): 그 차가 달린 거리 (모르면 음수), mine: 내 차가 달린 거리
// 중계 · 다시 보기의 차: 지름길에서 거리가 잠깐 뒤로 튀어도 앞의 값을 씀 (3초까지. 장면이 바뀌거나 되감기면 새로)
function castRun(o) { const v = o.p.total > 0 ? o.p.total : -1, d = castAt - o.runT; if (!(d >= 0 && d < 3000) || !(v < o.run)) { o.run = v; o.runT = castAt; } return o.run; }
function towPets(dt, far, mine) {
  let lead = mine; for (const o of others.values()) { o.far = o.p.t < 0 ? -1 : far(o); if (o.far > lead) lead = o.far; }
  lead = Math.min(lead, towMax);
  const e = 1 - Math.exp(-dt * 3.5), pull = (k, v) => { k.tug = v > 0.4 ? 1 : v < 0.15 ? 0 : k.tug || 0; k.pull = (k.pull || 0) + (k.tug - (k.pull || 0)) * e; };
  for (const o of others.values()) pull(o.kart, towOn && o.far > 0 && !(o.p.flags & (F.DONE | F.FALL | F.FLAT | F.SPIN)) ? Kart.towV(o.kart.pet, lead - o.far) : 0);
  if (myKart) pull(myKart, me && !finished && !(me.fallT > 0 || me.flatT > 0 || me.spinT > 0) ? me.tow : 0);
  return lead;
}
let glide = null; // 글라이더 (theme.glide = 내려앉는 자리 s): belts[0]의 처음부터 거기까지 나는 차 위에 날개를 폄. 코스가 바뀌면 다시 잼
const glideOf = () => { if (glide && glide.T === T) return glide.P ? glide : null; const B = T && T.theme.glide && T.belts[0]; glide = { T, P: null }; if (!B) return null;
  const P = []; for (let s = B.s0; s < T.theme.glide; s += 6) { const i = Math.round(s / T.ds) % T.N; P.push([T.xs[i], T.ys[i], T.zs[i], T.tx[i], T.tz[i]]); } glide = { T, P, part: new THREE.Object3D(), y0: Math.min(...P.map((p) => p[1])) - 6 }; return glide; };
// 글라이더 날개: 앞이 뾰족한 세모 날개(흰색 · 남색 · 빨간 줄) + 차에 매단 줄. 차 자리 기준 (앞 = +z)
function wingGeo() {
  const p = [], c = [], N = 8, tri = (a, b, d, q) => { p.push(...a, ...b, ...d); const k = col(q); for (let i = 0; i < 3; i++) c.push(k.r, k.g, k.b); }, W = 4.3, edge = (u) => [u * W, 3.05 + 0.5 * Math.abs(u) * (1.6 - Math.abs(u)), 1.9 - 2.5 * Math.abs(u)], tail = (u) => [u * W * 0.98, 2.95 + 0.5 * Math.abs(u) * (1.6 - Math.abs(u)), -0.75 - 0.75 * Math.abs(u)], Q = ['#d8483a', '#f7f6f1', '#27496b', '#f7f6f1', '#f7f6f1', '#27496b', '#f7f6f1', '#d8483a'];
  for (let i = 0; i < N; i++) { const u = -1 + 2 * i / N, v = u + 2 / N, a = edge(u), b = edge(v), d = tail(u), e = tail(v); tri(a, b, d, Q[i]); tri(b, e, d, Q[i]); }
  const bar = (a, b, r, q) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), n = Math.abs(d[2]) > l * 0.8 ? [r, 0, 0] : [0, 0, r], m = Math.abs(d[0]) > l * 0.8 ? [0, r, 0] : [r, 0, 0]; for (const o of [n, m]) { const A = a.map((x, i) => x - o[i]), B = a.map((x, i) => x + o[i]), C = b.map((x, i) => x + o[i]), D = b.map((x, i) => x - o[i]); tri(A, B, C, q); tri(A, C, D, q); } };
  for (const s of [-1, 1]) { bar([s * 0.55, 0.7, 0.2], [s * 1.5, 3.2, 0.3], 0.045, '#2b3038'); bar([s * 0.55, 0.7, -0.5], [0, 2.98, -0.6], 0.035, '#2b3038'); } bar([0, 3.08, 1.9], [0, 2.95, -1.1], 0.06, '#2b3038');
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
function wingPut(k) { // 활공 구간 위에 떠 있는 차만. 펴고 접는 데 0.35초
  const p = k.group.position; let on = false; if (p.y > glide.y0) for (const q of glide.P) { const x = p.x - q[0], z = p.z - q[2]; if (Math.abs(p.y - q[1]) < 5 && Math.abs(x * q[3] + z * q[4]) < 4 && Math.abs(x * q[4] - z * q[3]) < 24) { on = true; break; } }
  const t = performance.now(), dt = Math.min(0.1, (t - (k.wingAt || t)) / 1000); k.wingAt = t; k.wing = Math.max(0, Math.min(1, (k.wing || 0) + (on ? dt : -dt) / 0.35)); if (window.__wingNow) k.wing = on ? 1 : 0; if (k.wing < 0.02) return;
  glide.part.scale.set(0.15 + 0.85 * k.wing, 0.6 + 0.4 * k.wing, k.wing); fleetPut(4, k, glide.part);
}
function fleetPut(j, k, part, color) { const m = fleet.list[j], i = fleet.n[j]; if (i >= m.instanceMatrix.count) return; part.updateMatrix(); m.setMatrixAt(i, flM.multiplyMatrices(k.group.matrix, part.matrix)); if (color) m.setColorAt(i, color); fleet.n[j]++; }
function fleetAdd(k) {
  if (!k.group.visible || k.ghost) return; k.group.updateMatrix(); // (반투명 상대: 그림자 · 펫 없이 자기 묶음만)
  for (const w of k.wheels) fleetPut(0, k, w); if (k.shadow.visible) fleetPut(1, k, k.shadow); if (k.flame.visible) for (const sx of [-0.27, 0.27]) { k.flame.position.x = sx; fleetPut(2, k, k.flame, k.tmF ? k.tmC : k.exF ? EX_FIRE : k.fm); } if (k.sparks[0].visible) for (const s of k.sparks) fleetPut(3, k, s, k.sm); if (k.scr) for (const s of k.scr) fleetPut(3, k, s, SCRAPE); if (glideOf()) wingPut(k); petPut(k);
}
function drawFleet() { // 내 차는 맨 뒤에 담음 → 뒤를 비추는 화면에서는 그 앞(back)까지만 그림
  petAt = performance.now(); fleet.n.fill(0); for (const o of others.values()) fleetAdd(o.kart);
  for (let j = 0; j < fleet.n.length; j++) fleet.back[j] = fleet.n[j]; if (myKart) fleetAdd(myKart);
  fleet.list.forEach((m, j) => { m.count = fleet.n[j]; m.visible = m.count > 0; if (m.visible) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } });
}
const fleetCount = (n) => fleet.list.forEach((m, j) => { m.count = n[j]; m.visible = n[j] > 0; });

// ---------- 내 차의 번쩍임 · 연기 · 조각 ----------
// 부스터를 켜는 순간 차 둘레가 0.2초 하얗게 번쩍하고, 켜져 있는 동안 푸른 빛과 뒤로 뻗는 흰 빛살이 있음. 드리프트를 누르면 뒷바퀴에서 흰 연기가 피고, 바퀴 자국을 따라 하얀 뾰족한 조각이 튐 (카러플 녹화를 보고 맞춤).
// 둥근 빛 그림 하나를 여럿 찍고(더하는 빛이라 색을 어둡게 하면 옅어짐), 조각은 세모 하나를 여럿 찍음: 그리기 두 번. '가벼운 그래픽'에서는 번쩍임만
const PUFF_N = 40, SHARD_N = 36, RAYS = [-2.75, -2.35, -2.02, -1.12, -0.79, -0.39]; let puff = null; // RAYS: 빛살이 뻗는 쪽 (화면에서 오른쪽이 0, 위가 +)
const pfM = new THREE.Matrix4(), pfV = new THREE.Vector3(), pfS = new THREE.Vector3(), pfC = new THREE.Color(), pfQ = new THREE.Quaternion(), pfZ = new THREE.Vector3(0, 0, 1), pfT = new THREE.Quaternion(), pfE = new THREE.Euler();
function makePuff() {
  const map = canvasTex(64, 64, (c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,.62)'); g.addColorStop(0.7, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.clearRect(0, 0, w, w); c.fillStyle = g; c.fillRect(0, 0, w, w); });
  const im = (geo, mat, n) => { const o = new THREE.InstancedMesh(geo, mat, n); o.count = 0; o.visible = false; o.frustumCulled = false; o.matrixAutoUpdate = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o; };
  const obj = im(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }), PUFF_N); obj.setColorAt(0, pfC); obj.renderOrder = 6;
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.12, 0.5, -1], 3)); // 바닥에서 뒤로 비스듬히 솟은 세모
  puff = { obj, shard: im(tri, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, forceSinglePass: true }), SHARD_N), list: [], bits: [], next: 0, bit: 0, glow: 0 };
}
const puffHide = () => { if (puff) { puff.obj.visible = puff.shard.visible = false; puff.list.length = puff.bits.length = 0; } };
const flash = (k) => { if (puff) puff.list.push({ x: 0, y: 0.55 * CAR, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0.2, s0: 4.2 * CAR, s1: 7 * CAR, r: 0.62 * k, g: 0.8 * k, b: 0.95 * k, on: true }); }; // on: 차에 붙어 다님 (차에서 잰 자리)
function puffDraw(x, y, z, yaw, sp, dt, boost) {
  const o = puff.obj, L = puff.list, B = puff.bits, sliding = me.drift || me.dd, S = Math.sin(yaw), C = Math.cos(yaw), rnd = (a) => (Math.random() - 0.5) * a;
  if (!lite && sliding && sp > 6 && !me.air && !me.rail && inp.go) {
    const at = (sx, sz) => [x + (C * sx + S * sz) * CAR, z + (-S * sx + C * sz) * CAR], fresh = me.drift && me.mt < 0.35;
    puff.next -= dt; puff.bit -= dt;
    if (puff.next <= 0) { puff.next = fresh ? 0.03 : 0.07; const q = fresh ? 0.34 : 0.16; for (const sx of [-0.7, 0.7]) { const p = at(sx + rnd(0.3), -0.8); if (L.length < PUFF_N - 8) L.push({ x: p[0], y: y + 0.2 * CAR, z: p[1], vx: me.vx * 0.72 + rnd(1), vy: 0.5 + rnd(0.6), vz: me.vz * 0.72 + rnd(1), age: 0, life: 0.2, s0: 0.45 * CAR, s1: 1.3 * CAR, r: q, g: q, b: q, on: false }); } } // 뒷바퀴 연기: 누른 직후에 짙고, 그 뒤로는 옅게
    if (puff.bit <= 0 && me.mt > 0.25 && sp > 20) { puff.bit = 0.035 + Math.random() * 0.05; const sx = Math.random() < 0.7 ? Math.sign(sliding) * 0.7 : -Math.sign(sliding) * 0.7, p = at(sx, -0.8); if (B.length < SHARD_N) B.push({ x: p[0], y: y + 0.02, z: p[1], a: Math.atan2(me.vx, me.vz) + rnd(0.5), s: (0.35 + Math.random() * 0.6) * CAR, age: 0 }); } // 자국 위의 하얀 조각: 그 자리에 남아 작아지며 사라짐
  } else puff.next = puff.bit = 0;
  puff.glow += ((boost ? 1 : 0) - puff.glow) * (1 - Math.exp(-dt * 8));
  let n = 0; const put = (px, py, pz, q, w, h, r, g, b) => { if (n >= PUFF_N) return; o.setMatrixAt(n, pfM.compose(pfV.set(px, py, pz), q, pfS.set(w, h, 1))); o.setColorAt(n, pfC.setRGB(r, g, b)); n++; };
  for (let i = L.length - 1; i >= 0; i--) { const q = L[i]; q.age += dt; if (q.age >= q.life) { L.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const u = q.age / q.life, f = (1 - u) * (1 - u * 0.3), w = q.s0 + (q.s1 - q.s0) * u; put(q.on ? x + q.x : q.x, q.on ? y + q.y : q.y, q.on ? z + q.z : q.z, camera.quaternion, w, w, q.r * f, q.g * f, q.b * f); }
  if (puff.glow > 0.03) {
    const k = puff.glow; put(x, y + 0.5 * CAR, z, camera.quaternion, 4 * CAR, 4 * CAR, 0.02 * k, 0.07 * k, 0.15 * k);
    if (!lite) for (const a0 of RAYS) { const a = a0 + rnd(0.16), l = (2.2 + Math.random() * 1.6) * CAR, m = (0.75 + l / CAR * 0.42) * CAR, v = (boost && myKart.burn < 0.35 ? 0.45 : 0.26) * k; pfV.set(Math.cos(a) * m, Math.sin(a) * m, 0).applyQuaternion(camera.quaternion); pfT.setFromAxisAngle(pfZ, a); pfQ.copy(camera.quaternion).multiply(pfT); put(x + pfV.x, y + 0.4 * CAR + pfV.y, z + pfV.z, pfQ, l, 0.13 * CAR, v * 0.85, v * 0.95, v); }
  }
  o.count = n; o.visible = n > 0; if (n) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; }
  const H = puff.shard; let m = 0; for (let i = B.length - 1; i >= 0; i--) { const q = B[i]; q.age += dt; if (q.age > 0.55) { B.splice(i, 1); continue; } const w = q.s * Math.min(1, (0.55 - q.age) / 0.3); H.setMatrixAt(m++, pfM.compose(pfV.set(q.x, q.y, q.z), pfQ.setFromEuler(pfE.set(0, q.a, 0)), pfS.set(w * 0.55, w * 0.7, w * 1.5))); }
  H.count = m; H.visible = m > 0; if (m) H.instanceMatrix.needsUpdate = true;
}

// ---------- 타이어 자국: 드리프트 · 끌기 · 바나나로 미끄러지는 동안 뒷바퀴가 길에 남기는 검은 줄 ----------
// 찍힌 뒤 SKID_KEEP초는 그대로 있다가 SKID_FADE초 동안 옅어지며 사라짐. 새 판이 시작되거나 중계가 다른 때로 건너뛰면 모두 지움(skidClear).
// 띠 조각 SKID_N개를 한 덩어리로 돌려 씀(그리기는 한 번). head · tail · sent = 지금까지 찍은 · 사라진 · 그래픽 카드로 보낸 조각 수(자리는 % SKID_N). 옅어지는 것은 조각마다 찍힌 때(born)를 두고 셰이더가 셈
// 바퀴마다 지난 끝 모서리를 기억해 두고 SKID_STEP m마다 이어 붙임. 바퀴 자리는 차 그림(group)에서 구해서, 기울어진 굽이 · 말린 길에서도 길 면에 붙음
const SKID_KEEP = 4, SKID_FADE = 2; // (초)
const SKID_N = 9000, SKID_HW = 0.12 * CAR, SKID_STEP = 0.8, skP = new THREE.Vector3(); // SKID_N: 가장 센 봇 8대가 6초 동안 남기는 것(5300쯤)보다 넉넉히 (모자라면 옅어지기 전에 덮어써서 뚝 끊김. 16383까지)
let skid = null;
function skidInit() {
  skid = null; if (lite) return; // (가벼운 그래픽: 자국 없음)
  const idx = new Uint16Array(SKID_N * 12); // (같은 차례를 두 번 이어 둠: 살아 있는 조각이 끝을 돌아 처음으로 이어져도 한 번에 그림)
  for (let i = 0; i < SKID_N * 2; i++) { const v = i % SKID_N * 4, o = i * 6; idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2; idx[o + 3] = v + 1; idx[o + 4] = v + 3; idx[o + 5] = v + 2; }
  const g = new THREE.BufferGeometry(), at = (n) => { const a = new THREE.BufferAttribute(new Float32Array(SKID_N * 4 * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; }, pos = at(3), born = at(1), now = { value: 0 };
  g.setAttribute('position', pos); g.setAttribute('born', born); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshBasicMaterial({ color: 0x15161a, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (q) => {
    q.uniforms.skNow = now; q.uniforms.skLife = { value: new THREE.Vector2(SKID_KEEP + SKID_FADE, SKID_FADE) };
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute float born; uniform float skNow; uniform vec2 skLife; varying float vSk;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSk = clamp((skLife.x - skNow + born) / skLife.y, 0.0, 1.0);');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSk;').replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vSk;');
  };
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 1; m.name = 'skid'; m.visible = false; g.setDrawRange(0, 0); world.add(m);
  skid = { pos, born, m, now, t0: 0, head: 0, tail: 0, sent: 0 }; // t0: born의 0초 (화면 시계 ms)
}
function skidClear() {
  if (!skid) return; skid.head = skid.tail = skid.sent = 0; skid.m.visible = false;
  if (myKart) myKart.sk = null; for (const o of others.values()) o.kart.sk = null;
}
// 차 k가 지금 미끄러지는 중(on)이면 뒷바퀴 자국을 이어 붙임. 아니면 끊음 (다음에 미끄러질 때 새로 시작)
function skidCar(k, on) {
  if (!skid || !on || !k.group.visible) { k.sk = null; return; }
  k.group.updateMatrixWorld(true);
  const e = k.group.matrixWorld.elements, ul = Math.hypot(e[4], e[5], e[6]) || 1, ux = e[4] / ul, uy = e[5] / ul, uz = e[6] / ul; // 차의 '위'
  if (!k.sk) k.sk = [null, null]; const t = performance.now(); if (skid.head === 0) skid.t0 = t; // (남은 자국이 없을 때 시계를 새로 잡음: 셰이더의 작은 숫자로도 정확하게)
  for (let i = 0; i < 2; i++) {
    skP.set(i ? 0.7 : -0.7, 0.03 / CAR, -0.74).applyMatrix4(k.group.matrixWorld);
    if (k.at && k.at.hang && (k.at.hang > 1 || k.at.edge + (skP.x - e[12]) * k.at.edX + (skP.z - e[14]) * k.at.edZ > -SKID_HW)) { k.sk[i] = null; continue; } // 길 끝 밖으로 나간 바퀴 · 들린 바퀴
    const q = k.sk[i];
    if (!q) { k.sk[i] = { x: skP.x, y: skP.y, z: skP.z, t, e: null }; continue; } // t: 여기를 지난 때 (화면 시계 ms)
    const dx = skP.x - q.x, dy = skP.y - q.y, dz = skP.z - q.z, L = Math.hypot(dx, dy, dz);
    if (L < SKID_STEP) continue;
    if (L > 4) { q.x = skP.x; q.y = skP.y; q.z = skP.z; q.t = t; q.e = null; continue; } // 순간이동 (복귀 · 웜홀): 잇지 않음
    let sx = uy * dz - uz * dy, sy = uz * dx - ux * dz, sz = ux * dy - uy * dx; const sl = Math.hypot(sx, sy, sz) || 1; sx *= SKID_HW / sl; sy *= SKID_HW / sl; sz *= SKID_HW / sl; // 옆 = 위 × 가는 쪽
    const A = skid.pos.array, B = skid.born.array, n = skid.head++ % SKID_N, o = n * 12, b = q.e || [q.x - sx, q.y - sy, q.z - sz, q.x + sx, q.y + sy, q.z + sz];
    A[o] = b[0]; A[o + 1] = b[1]; A[o + 2] = b[2]; A[o + 3] = b[3]; A[o + 4] = b[4]; A[o + 5] = b[5];
    A[o + 6] = skP.x - sx; A[o + 7] = skP.y - sy; A[o + 8] = skP.z - sz; A[o + 9] = skP.x + sx; A[o + 10] = skP.y + sy; A[o + 11] = skP.z + sz;
    B[n * 4] = B[n * 4 + 1] = (q.t - skid.t0) / 1000; B[n * 4 + 2] = B[n * 4 + 3] = (t - skid.t0) / 1000;
    q.e = [A[o + 6], A[o + 7], A[o + 8], A[o + 9], A[o + 10], A[o + 11]]; q.x = skP.x; q.y = skP.y; q.z = skP.z; q.t = t;
  }
}
function skidFlush(t) { // 매 화면: 다 사라진 조각을 빼고, 새로 붙인 조각만 그래픽 카드로 보냄 (t: 화면 시계 ms)
  if (!skid || !skid.head) return;
  const now = skid.now.value = (t - skid.t0) / 1000, B = skid.born.array, end = now - SKID_KEEP - SKID_FADE; skid.tail = Math.max(skid.tail, skid.head - SKID_N);
  while (skid.tail < skid.head && B[skid.tail % SKID_N * 4 + 2] < end) skid.tail++;
  if (skid.tail === skid.head) { skid.head = skid.tail = skid.sent = 0; skid.m.visible = false; return; } // 모두 사라짐: 처음 칸부터 다시
  skid.m.visible = true; skid.m.geometry.setDrawRange(skid.tail % SKID_N * 6, (skid.head - skid.tail) * 6);
  if (skid.sent < skid.head) {
    const c = Math.max(skid.sent, skid.head - SKID_N) % SKID_N, b = skid.head % SKID_N, send = (q, w) => { if (c < b) q.addUpdateRange(c * w, (b - c) * w); else { q.addUpdateRange(c * w, (SKID_N - c) * w); if (b) q.addUpdateRange(0, b * w); } q.needsUpdate = true; }; // (보낸 범위는 three가 보내고 나서 비움)
    send(skid.pos, 12); send(skid.born, 4); skid.sent = skid.head;
  }
}
const skidOn = (f) => !!(f & (F.DRIFT_L | F.DRIFT_R | F.DRAG | F.SPIN)) && !(f & (F.AIR | F.RAIL | F.FALL | F.FLAT));

// ---------- 낭떠러지 (코스의 cliffs) ----------
// (x, z)가 낭떠러지 밖 구덩이(+ gap) 안인지: 나무 · 집을 거기 안 세움
const sideOf = (C, o) => (o.d > 0 ? C.hl : C.hr)[o.i]; // locate가 찾은 자리 o에서, 그쪽 가장자리까지의 거리
const pdO = { nx: 0, nz: 0, e: 0 };
const inArea = (T, x, z, m, y) => T.areas.some((A) => Track.nearPoly(A, x, z, 0) && Track.polyDist(A, x, z, pdO) < -m && (y == null || Math.abs((A.C ? Track.stripY(A, x, z) : A.y) - y) < 3)); // 다각형 광장(폭이 뚝 바뀌는 자리 포함) 안쪽으로 m 넘게 들어온 곳인지 (y를 주면 그 높이의 층에 있는 광장만)
function inPit(T, x, z, gap) {
  if (!T.hasCliff || T.ledge || T.theme.terrain) return false; // (떠 있는 길 · 땅 모양이 따로 있는 코스: 골짜기를 안 팜)
  for (const [x0, x1, z0, z1] of (T.theme.pit && T.theme.pit.rects) || []) if (x > x0 - gap && x < x1 + gap && z > z0 - gap && z < z1 + gap) return true; // (발굴장: 길에서 떨어진 네모 구덩이)
  const o = {};
  for (const C of [T, ...T.links]) {
    if (!C.cl || C.rail) continue;
    Track.locate(C, x, z, null, 0, o); if (o.end) continue;
    if ((C.cl[o.i] & (o.d > 0 ? 1 : 2)) && Math.abs(o.d) < Track.halfAt(C, o) + PIT_W + gap) return true;
  }
  return false;
}
// 절벽 면 + 골짜기: 벽이 없는 가장자리마다 길 끝에서 아래로 끝없이 내려가는 바위 면, 그 밖으로 땅이 갈라진 깊은 골짜기.
// 면은 두 단: 위쪽 MID m는 바위색 → 어두운 바위, 그 아래 바닥까지는 → 검정. 그래서 바닥이 안 보이고 떨어지는 차가 어둠 속으로 사라짐.
// 잔디는 깊이를 남기지 않고 맨 먼저 그려서(sunk) 땅속 구덩이가 그대로 보임. 구덩이를 바깥에서(땅 너머로) 볼 때는 둘레의 가림 면(mask)이 안쪽을 가림:
//  색 없이 깊이만 남겨서 이미 그려 둔 잔디가 그대로 보임
// 말린 길이 있는 코스(잔디가 깊이를 남김)는 구덩이를 땅 위에 판처럼 덮어 그림
// 코스 테마의 pit: { deep, floor, side } = 바닥이 보이는 얕은 구덩이 (흙 발굴장): 깊이 deep(m), 바닥 색, 벽 색. 맞닿은 구덩이끼리는 사이의 벽을 빼서 하나로 이어지고, 파인 자리(1m 칸)를 pit.cells에 적어 장식이 그 안에 섬
//  pit.rects: [[x0, x1, z0, z1]] = 길 벽 너머에 그림으로만 파 두는 네모 구덩이 (낭떠러지가 아님)
function* buildCliffs(T, th, sunk, P3, land) {
  const pit = (sunk && th.pit) || null; if (pit) pit.cells = new Set();
  const pp = [], pc = [], mp = [], o = {};
  const rock = col((th.bank && th.bank[0]) || '#8d94a3'), rock2 = col((th.bank && th.bank[1]) || '#9aa1b0');
  const DEEP = pit ? pit.deep : PIT_D, MID = pit ? pit.deep : 9, dark = pit ? col(pit.side).multiplyScalar(0.62) : rock.clone().multiplyScalar(0.22), black = col(pit ? pit.floor : '#030304'), B = { top: pit ? [col(pit.side), col(pit.side).multiplyScalar(0.94)] : [rock, rock2] };
  // 면 하나 (네 점 a b c d, 색은 위 · 아래 두 가지): want 쪽을 보는 면만 그려짐(뒷면은 안 그림)
  const quad = (a, b, c, d, want) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, flip = nx * want[0] + ny * want[1] + nz * want[2] < 0;
    return flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c];
  };
  const face = (a, b, c, d, ct, cb, want) => { for (const q of quad(a, b, c, d, want)) { pp.push(q[0], q[1], q[2]); const k = q === a || q === b ? ct : cb; pc.push(k.r, k.g, k.b); } };
  const mask = (a, b, c, d, want) => { // 옆으로 0.15m씩 넓히고 바깥으로 0.08m 띄워서 이웃한 면과 겹침 (모서리 틈으로 구덩이가 실금처럼 새어 보이지 않게)
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, x = (b[0] - a[0]) / l * 0.15, z = (b[2] - a[2]) / l * 0.15, mv = (p, k) => [p[0] + x * k + want[0] * 0.08, p[1], p[2] + z * k + want[2] * 0.08];
    for (const q of quad(mv(a, -1), mv(b, 1), mv(c, -1), mv(d, 1), want)) mp.push(q[0], q[1], q[2]);
  };
  const joined = (a, b, out) => !!pit && inPit(T, (a[0] + b[0]) / 2 + out[0] * 0.8, (a[2] + b[2]) / 2 + out[2] * 0.8, -0.1); // 얕은 구덩이: 벽 너머(out 쪽)도 다른 구덩이인지
  const far = (C, a, b) => { let d = Math.abs(a - b); if (!C.open) d = Math.min(d, C.N - d); return d > 3; };
  const blocked = (C, k, x, z) => { // 다른 길 · 광장 가까이 (구덩이를 거기까지 파면 안 됨). 내 길은 다른 구간(가장 가까운 점이 k 근처가 아닌 곳)일 때만
    for (const pl of T.plazas) if (Math.hypot(x - pl.x, z - pl.z) < pl.r + 2) return true;
    if (pit) for (const A of T.areas) if (!A.C && Track.nearPoly(A, x, z, 2) && Track.polyDist(A, x, z, pdO) < 1) return true; // (얕은 구덩이: 각진 광장 밑도 안 팜)
    Track.locate(T, x, z, null, 0, o); if (Math.abs(o.d) < sideOf(T, o) + 2 && (C !== T || far(T, o.i, k))) return true;
    for (const L of T.links) { if (L.rail) continue; Track.locate(L, x, z, null, 0, o); if (!o.end && Math.abs(o.d) < Track.halfAt(L, o) + 2 && (C !== L || far(L, o.i, k))) return true; }
    return false;
  };
  if (T.ledge || land) for (const C of [T, ...T.links]) for (const q of C.cliffs || []) for (const sg of [1, -1]) { // 떠 있는 길 · 땅 모양이 따로 있는 코스: 골짜기 없이 길판의 옆면만 (땅 모양이 있으면 그 땅까지)
    if (C.rail || !(q.side & (sg > 0 ? 1 : 2))) continue;
    for (let i = Math.ceil(q.s0 / C.ds); i <= Math.floor(q.s1 / C.ds) && i < C.N - 1; i++) {
      if (!(i & 31)) yield;
      if ((C.gap && C.gap[i]) || (C.shown && !C.shown[i])) continue;
      const h = (k) => sg * ((sg > 0 ? C.hl : C.hr)[k] + Track.RIM), a = P3(C, i, h(i), 0), b = P3(C, i + 1, h(i + 1), 0), up = [C.nx[i] * sg, 0, C.nz[i] * sg], tc = B.top[(i >> 2) & 1];
      if (land) { const sk = land.bank(C, i * C.ds), thin = land.thin(C, i * C.ds); face(a, b, [a[0], thin ? a[1] - 0.9 : Math.min(a[1] - 0.9, land.foot(a)), a[2]], [b[0], thin ? b[1] - 0.9 : Math.min(b[1] - 0.9, land.foot(b)), b[2]], sk[0], sk[1], up); continue; }
      face(a, b, [a[0], a[1] - 0.9, a[2]], [b[0], b[1] - 0.9, b[2]], tc, dark, up);
    }
  }
  if (!T.ledge && !land) for (const C of [T, ...T.links]) {
    if (!C.cl || C.rail) continue;
    const n = C.open ? C.N - 1 : C.N, main = C === T;
    for (const q of C.cliffs) for (const sg of [1, -1]) {
      if (!(q.side & (sg > 0 ? 1 : 2))) continue;
      const fy = sunk ? -DEEP : 0.02, my = sunk ? -MID : 0.02;
      const i0 = Math.ceil(q.s0 / C.ds), i1 = Math.floor(q.s1 / C.ds) + 1, idx = (i) => (C.open ? Math.max(0, Math.min(C.N - 1, i)) : ((i % C.N) + C.N) % C.N);
      if (C.open && i0 >= n) continue;
      const hOf = (i) => ((sg > 0 ? C.hl : C.hr)[idx(i)]) + Track.RIM; // 길 끝(연석 바깥)
      const W = [];
      for (let i = i0; i <= i1; i++) { // 그 자리의 구덩이 폭: 1m씩 넓혀 보다가 다른 길에 닿기 1.5m 전까지 (오래 걸림: 진흙 요새는 통째로 하면 0.1초 가까이 멈춤)
        if (!(i & 3)) yield;
        const k = idx(i), h = hOf(i); let w = PIT_W;
        for (let a = 1; a <= PIT_W + 1.5; a++) { const x = C.xs[k] + C.nx[k] * sg * (h + a), z = C.zs[k] + C.nz[k] * sg * (h + a); if (blocked(C, k, x, z)) { w = Math.max(0.5, a - 1.5); break; } }
        W.push(w);
      }
      const ws = W.map((_, j) => { let m = W[j]; for (let k = Math.max(0, j - 3); k <= Math.min(W.length - 1, j + 3); k++) m = Math.min(m, W[k]); return m; });
      for (let i = i0; i < i1; i++) {
        if (!(i & 15)) yield;
        if (C.open && i >= n) break;
        if (main && Track.hidden(T, i * T.ds)) continue;
        const j = i - i0, k0 = idx(i), k1 = idx(i + 1), up = [C.nx[k0] * sg, 0, C.nz[k0] * sg], down = [-up[0], 0, -up[2]], tc = B.top[(i >> 2) & 1];
        const e0 = P3(C, i, sg * hOf(i), 0), e1 = P3(C, i + 1, sg * hOf(i + 1), 0); // 길 끝 (위)
        const at = (k, i2, w, y) => { const p = P3(C, i2, sg * (hOf(i2) + w), 0); return [p[0], y, p[2]]; };
        const m0 = [e0[0], Math.min(my, e0[1] - MID), e0[2]], m1 = [e1[0], Math.min(my, e1[1] - MID), e1[2]], lo0 = [e0[0], fy, e0[2]], lo1 = [e1[0], fy, e1[2]];
        if (sunk) { face(e0, e1, m0, m1, tc, dark, up); face(m0, m1, lo0, lo1, dark, black, up); } else face(e0, e1, lo0, lo1, tc, dark, up); // 절벽 면 (길 끝에서 아래로)
        const g0 = at(k0, i, ws[j], -0.03), g1 = at(k1, i + 1, ws[j + 1], -0.03), h0 = [g0[0], my, g0[2]], h1 = [g1[0], my, g1[2]], b0 = [g0[0], fy, g0[2]], b1 = [g1[0], fy, g1[2]];
        if (pit) for (let a = 0; a <= ws[j]; a += 0.7) { const p = at(k0, i, a, 0); pit.cells.add(Math.round(p[0]) + ',' + Math.round(p[2])); }
        if (sunk) { // 골짜기 건너편 면 (안쪽은 바위 → 어둠, 바깥쪽은 가림 면)
          if (!joined(g0, g1, up)) { face(g0, g1, h0, h1, tc, dark, down); face(h0, h1, b0, b1, dark, black, down);
          mask(g0, g1, b0, b1, up); }
          if (!(C.gap && C.gap[k0])) mask([e0[0], Math.min(e0[1], 0), e0[2]], [e1[0], Math.min(e1[1], 0), e1[2]], lo0, lo1, down); // 길 건너편에서 볼 때
        }
        face(lo0, lo1, b0, b1, black, black, [0, 1, 0]); // 바닥 (깊어서 안 보임)
        for (const [end, ii, w, dir] of [[i === i0, i, ws[j], 1], [i === i1 - 1, i + 1, ws[j + 1], -1]]) { // 구덩이 앞뒤 끝 막음
          if (!end || !sunk) continue;
          const k = idx(ii), t = [C.tx[k] * dir, 0, C.tz[k] * dir], e = P3(C, ii, sg * hOf(ii), 0), g = at(k, ii, w, -0.03);
          if (pit) { // 얕은 구덩이: 2m씩 나눠, 옆 구덩이와 이어지는 자리는 비움
            const n = Math.max(1, Math.round(w / 2)), mix = (f) => [e[0] + (g[0] - e[0]) * f, 0, e[2] + (g[2] - e[2]) * f];
            for (let q = 0; q < n; q++) { const a = mix(q / n), b = mix((q + 1) / n), a1 = [a[0], fy, a[2]], b1 = [b[0], fy, b[2]]; if (joined(a, b, [-t[0], 0, -t[2]])) continue; face(a, b, a1, b1, tc, dark, t); mask(a, b, a1, b1, [-t[0], 0, -t[2]]); }
            continue;
          }
          face([e[0], Math.min(e[1], 0), e[2]], g, [e[0], my, e[2]], [g[0], my, g[2]], tc, dark, t);
          face([e[0], my, e[2]], [g[0], my, g[2]], [e[0], fy, e[2]], [g[0], fy, g[2]], dark, black, t);
          mask([e[0], Math.min(e[1], 0), e[2]], g, [e[0], fy, e[2]], [g[0], fy, g[2]], [-t[0], 0, -t[2]]);
        }
      }
    }
  }
  for (const [x0, x1, z0, z1] of (pit && pit.rects) || []) {
    const y = -DEEP; face([x0, y, z0], [x1, y, z0], [x0, y, z1], [x1, y, z1], black, black, [0, 1, 0]); for (let x = Math.ceil(x0); x <= x1; x++) for (let z = Math.ceil(z0); z <= z1; z++) pit.cells.add(x + ',' + z);
    for (const [ax, az, bx, bz, nx, nz] of [[x0, z0, x1, z0, 0, 1], [x0, z1, x1, z1, 0, -1], [x0, z0, x0, z1, 1, 0], [x1, z0, x1, z1, -1, 0]]) { const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2)); for (let q = 0; q < n; q++) { const p = (f, h) => [ax + (bx - ax) * f, h, az + (bz - az) * f], a = p(q / n, 0), b = p((q + 1) / n, 0), a1 = p(q / n, y), b1 = p((q + 1) / n, y); if (joined(a, b, [-nx, 0, -nz])) continue; face(a, b, a1, b1, B.top[(q >> 1) & 1], dark, [nx, 0, nz]); mask(a, b, a1, b1, [-nx, 0, -nz]); } }
  }
  // 끊긴 길(gaps): 길 폭(+ 벽 자리)만큼 땅이 갈라진 골짜기. 앞뒤 끝은 길이 끊긴 면(길 높이에서 아래로), 양옆은 골짜기 벽(안쪽 바위, 바깥쪽 가림 면)
  for (const C of [T, ...T.links]) for (const gp of C.gaps || []) {
    if (C.rail) continue;
    const a = Math.ceil(gp.s0 / C.ds), b = Math.ceil(gp.s1 / C.ds), main = C === T, fy = sunk ? -DEEP : 0.02, my = sunk ? -MID : 0.02;
    const k = (i) => (C.open ? Math.max(0, Math.min(C.N - 1, i)) : ((i % C.N) + C.N) % C.N), e = (i, sg) => (sg > 0 ? C.hl : C.hr)[k(i)] + 0.7;
    if (land) { // 땅 모양이 따로 있는 코스: 골짜기는 땅이 이미 파여 있음 → 길판이 끊긴 면만
      for (const [i, dir] of [[a, 1], [b, -1]]) { const L0 = P3(C, i, e(i, 1), 0), R0 = P3(C, i, -e(i, -1), 0), y = land.thin(C, i * C.ds) ? 1e9 : Math.max(land.foot(L0), land.foot(R0)), sk = land.bank(C, i * C.ds); face(L0, R0, [L0[0], Math.min(L0[1] - 1, y), L0[2]], [R0[0], Math.min(R0[1] - 1, y), R0[2]], sk[0], sk[1], [C.tx[k(i)] * dir, 0, C.tz[k(i)] * dir]); }
      continue;
    }
    const tA = [C.tx[k(a)], 0, C.tz[k(a)]], tB = [-C.tx[k(b)], 0, -C.tz[k(b)]];
    const above = (i) => T.ledge || (main && T.lv && (T.lv[k(i)] & 1)); // 밑으로 본 코스의 다른 구간이 지나감 = 끊어진 다리: 골짜기를 파지 않고 다리 두께만큼의 면만 그림
    for (const [i, want] of [[a, tA], [b, tB]]) { // 길이 끊긴 면 (앞 끝은 골짜기 쪽, 뒤 끝은 다가오는 차 쪽을 봄)
      const L0 = P3(C, i, e(i, 1), 0), R0 = P3(C, i, -e(i, -1), 0), tc = rock.clone().multiplyScalar(0.75);
      if (above(i)) { face(L0, R0, [L0[0], L0[1] - 0.8, L0[2]], [R0[0], R0[1] - 0.8, R0[2]], tc, tc, want); continue; }
      if (!sunk) { face(L0, R0, [L0[0], fy, L0[2]], [R0[0], fy, R0[2]], tc, dark, want); continue; }
      const Lm = [L0[0], Math.min(my, L0[1] - MID), L0[2]], Rm = [R0[0], Math.min(my, R0[1] - MID), R0[2]];
      face(L0, R0, Lm, Rm, tc, dark, want); face(Lm, Rm, [L0[0], fy, L0[2]], [R0[0], fy, R0[2]], dark, black, want);
      mask([L0[0], Math.min(L0[1], 0), L0[2]], [R0[0], Math.min(R0[1], 0), R0[2]], [L0[0], fy, L0[2]], [R0[0], fy, R0[2]], [-want[0], 0, -want[2]]);
    }
    for (const [i0, i1] of [[a - 2, a], [b, b + 2]]) { // 길 끝 2m: 노랑/검정 줄무늬 (끊긴 곳이 멀리서도 보이게)
      const hz = [col('#ffd23a'), col('#20222b')], W0 = main ? T.hw[k(i0)] : Math.min(C.hl[k(i0)], C.hr[k(i0)]), n = 8;
      for (let q = 0; q < n; q++) { const d0 = -W0 + (2 * W0) * q / n, d1 = -W0 + (2 * W0) * (q + 1) / n; face(P3(C, i0, d1, 0.06), P3(C, i0, d0, 0.06), P3(C, i1, d1, 0.06), P3(C, i1, d0, 0.06), hz[q % 2], hz[q % 2], [0, 1, 0]); }
    }
    for (let i = a; i < b; i++) for (const sg of [1, -1]) { // 양옆 골짜기 벽 + 바닥
      if (above(i)) continue;
      const n0 = [-C.nx[k(i)] * sg, 0, -C.nz[k(i)] * sg], p0 = P3(C, i, sg * e(i, sg), 0), p1 = P3(C, i + 1, sg * e(i + 1, sg), 0), tc = B.top[(i >> 2) & 1];
      if (sunk) {
        const t0 = [p0[0], 0, p0[2]], t1 = [p1[0], 0, p1[2]], h0 = [p0[0], my, p0[2]], h1 = [p1[0], my, p1[2]], b0 = [p0[0], fy, p0[2]], b1 = [p1[0], fy, p1[2]];
        face(t0, t1, h0, h1, tc, dark, n0); face(h0, h1, b0, b1, dark, black, n0); mask(t0, t1, b0, b1, [-n0[0], 0, -n0[2]]);
      }
      if (sg > 0) { const q0 = P3(C, i, -e(i, -1), 0), q1 = P3(C, i + 1, -e(i + 1, -1), 0); face([p0[0], fy, p0[2]], [p1[0], fy, p1[2]], [q0[0], fy, q0[2]], [q1[0], fy, q1[2]], black, black, [0, 1, 0]); }
    }
  }
  yield* addCut('cliffs', new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide }), { position: [pp, 3], color: [pc, 3] }, 4000); // (낭떠러지는 코스 곳곳에 흩어져 있음: 화면 밖의 것은 안 그리게 나눠 담음. 더 잘게 나누면 줄어드는 세모보다 늘어나는 그리기 횟수가 더 비쌈)
  for (const m of yield* addCut('cliffMask', new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.FrontSide }), { position: [mp, 3] }, 4000)) m.renderOrder = -9; // 잔디(-10) 다음, 나머지보다 먼저
}

// ---------- 야자수 · 구르는 항아리 (사막 도시. 집과 장식은 towndeco.js) ----------
// 야자수 한 그루: 살짝 휜 줄기 + 두 번 꺾여 늘어지는 잎 일곱 장 (가운데가 높이의 절반: 나무 자리 계산이 원뿔 나무와 같게). 삼각형 48개
function palmGeo(tr) {
  const pos = [], nor = [], cols = [], tc = [col('#a87a4c'), col('#94683f')], lc = [col(tr.leaf), col(tr.leaf).multiplyScalar(0.82)], H = tr.h, R = tr.r;
  const tri = (a, b, c, k) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    for (const q of [a, b, c]) { pos.push(q[0], q[1] - H / 2, q[2]); nor.push(nx / l, ny / l, nz / l); cols.push(k.r, k.g, k.b); } };
  const bend = (u) => 0.55 * u * u, top = H * 0.8, ring = (u, r) => [0, 1, 2, 3, 4].map((k) => { const a = k * 1.2566; return [bend(u) + Math.cos(a) * r, top * u, Math.sin(a) * r]; });
  const rs = [ring(0, 0.4), ring(0.5, 0.28), ring(1, 0.24)];
  for (let j = 0; j < 2; j++) for (let k = 0; k < 5; k++) { const a = rs[j][k], b = rs[j][(k + 1) % 5], c = rs[j + 1][k], d = rs[j + 1][(k + 1) % 5]; tri(a, c, b, tc[k % 2]); tri(b, c, d, tc[k % 2]); }
  const cx = bend(1);
  for (let k = 0; k < 7; k++) { // 잎: 위로 솟았다가 끝이 아래로 늘어짐
    const a = k * 0.8976 + 0.3, dx = Math.cos(a), dz = Math.sin(a), w = 0.55, at = (d, y, s) => [cx + dx * d - dz * s, y, dz * d + dx * s], lift = k % 2 ? 0.16 : 0.1;
    const b0 = at(0.1, top, 0.12), b1 = at(0.1, top, -0.12), m0 = at(R * 0.55, top + H * lift, w), m1 = at(R * 0.55, top + H * lift, -w), e = at(R, top - H * (k % 2 ? 0.06 : 0.16), 0);
    tri(b0, m0, b1, lc[k % 2]); tri(b1, m0, m1, lc[k % 2]); tri(m0, e, m1, lc[k % 2]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); return g;
}
// 눈 덮인 전나무 한 그루: 줄기 + 세 겹 고깔. 겹마다 위쪽은 눈, 아래쪽은 잎. 삼각형 64개
function pineGeo(tr) {
  const pos = [], nor = [], cols = [], H = tr.h, R = tr.r, n = tr.seg || 6, leaf = col(tr.leaf), low = leaf.clone().multiplyScalar(0.82), snow = col(tr.snow || '#f6fbff'), wood = col(tr.trunk || '#6b4a30');
  const ring = (r0, y0, r1, y1, k) => { const sl = Math.hypot(r0 - r1, y1 - y0) || 1, up = (r0 - r1) / sl, out = (y1 - y0) / sl;
    for (let j = 0; j < n; j++) { const p = (e, r, y) => { const a = (j + e) / n * 6.2832; return [Math.cos(a) * r, y - H / 2, Math.sin(a) * r, Math.cos(a) * out, up, Math.sin(a) * out]; }, put = (...v) => { for (const q of v) { pos.push(q[0], q[1], q[2]); nor.push(q[3], q[4], q[5]); cols.push(k.r, k.g, k.b); } };
      put(p(0, r0, y0), p(0, r1, y1), p(1, r0, y0)); if (r1 > 0.01) put(p(1, r0, y0), p(0, r1, y1), p(1, r1, y1)); } };
  ring(R * 0.16, 0, R * 0.13, H * 0.2, wood);
  for (const [y, r, h] of [[0.12, 1, 0.42], [0.36, 0.78, 0.38], [0.6, 0.54, 0.4]]) { ring(R * r, H * y, R * r * 0.52, H * (y + h * 0.48), y < 0.2 ? low : leaf); ring(R * r * 0.52, H * (y + h * 0.48), 0, H * (y + h), snow); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); return g;
}
// 둥근 나무(가로수) 한 그루: 줄기 + 크고 작은 잎 뭉치 셋. 잎은 흰색에 가깝게 그려서 그루마다 다른 색(tree.leaves)을 입힘. 삼각형 92개
function roundGeo(tr) {
  const pos = [], nor = [], cols = [], H = tr.h, R = tr.r, bark = col('#6a4632');
  const ring = (cx, cy, cz, r0, y0, r1, y1, n, k0, k1) => { for (let j = 0; j < n; j++) {
    const a = j / n * 6.2832, b = (j + 1) / n * 6.2832, p = (t, r, y) => [cx + Math.cos(t) * r, cy + y, cz + Math.sin(t) * r], A = p(a, r0, y0), B = p(b, r0, y0), C = p(a, r1, y1), D = p(b, r1, y1), sl = Math.hypot(r1 - r0, y1 - y0) || 1;
    const put = (q, t, k) => { pos.push(q[0], q[1] - H / 2, q[2]); nor.push(Math.cos(t) * (y1 - y0) / sl, (r0 - r1) / sl, Math.sin(t) * (y1 - y0) / sl); cols.push(k.r, k.g, k.b); };
    if (r0 > 0.01) { put(A, a, k0); put(D, b, k1); put(B, b, k0); } if (r1 > 0.01) { put(A, a, k0); put(C, a, k1); put(D, b, k1); } } };
  ring(0, 0, 0, 0.34, 0, tr.pads ? 0.12 : 0.2, H * (tr.pads ? 0.84 : 0.5), 5, bark, bark);
  const lo = col('#a8a090'), hi = col('#fffaf0');
  for (const [x, y, z, r] of (tr.pads ? [[0, H * 0.86, 0, R * 0.78], [R * 0.6, H * 0.64, R * 0.2, R * 0.8], [-R * 0.62, H * 0.5, -R * 0.2, R * 0.86]] : [[0, H * 0.62, 0, R], [R * 0.55, H * 0.5, R * 0.3, R * 0.66], [-R * 0.5, H * 0.54, -R * 0.35, R * 0.6]]).slice(0, lite ? 1 : 3)) { // (가벼운 그래픽: 잎 뭉치 하나만. tree.pads: 잎이 구름처럼 층층이 납작한 소나무)
    const v = tr.pads ? r * 0.3 : H * 0.38 * r / R; ring(x, y, z, 0, -v, r * 0.85, -v * 0.4, 6, lo, lo); ring(x, y, z, r * 0.85, -v * 0.4, r * 0.8, v * 0.45, 6, lo, hi); ring(x, y, z, r * 0.8, v * 0.45, 0, v, 6, hi, hi); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); return g;
}
// 갈림길 어귀 · 광장처럼 바닥 두 장이 겹친 자리: 보이는 바닥이 계산의 길보다 높으면(+) 차가 파묻히고 낮으면(−) 떠 보이므로, 그 자리에서 차 그림만 그만큼 옮김 (달리는 계산은 그대로)
// 한 조각 = [x0, z0, x1, z1, 길 높이, 처음 차이, 끝 차이, 옆으로 닿는 거리]. node tools/lift.js가 재서 뽑음 (코스의 길 높이 · 광장 · 갈림길을 고쳤으면 다시 뽑을 것)
const LIFT = {
  amberquay: [[474.96,-102.79,473.99,-104.53,10.73,-0.17,-0.15,2.32]],
  bazaar: [[53.94,297,47.93,297,2.72,0.1,0.19,1.95],[53.94,300,49.93,300,2.6,0.2,0.31,1.95],[53.94,303.18,51.93,303.36,2.56,0.27,0.19,1.95]],
  canyon: [[-145.54,74.46,-146.95,73.05,1.38,-0.3,-0.24,1.5]],
  clayfort: [[109.73,85.7,122.84,87.21,0,0.21,0.21,2.27],[122.84,87.21,131.6,91.6,0.02,0.21,0.17,2.92],[131.6,91.6,133.96,93.74,0.07,0.17,0.1,3.53],[138.77,98.74,140.1,100.24,0.5,-0.23,-0.36,3.73],[166.54,130.23,172.18,136.46,4.58,0.56,0.11,3.73],[109.6,82.01,125.55,82.71,0,0.21,0.21,2.27],[125.55,82.71,136.44,87.55,0.03,0.21,0.14,3.02],[136.44,87.55,138.03,88.76,0.08,0.14,0.1,3.63],[143.6,94.48,144.92,95.98,0.5,-0.23,-0.36,3.73],[172.69,127.48,176.7,131.93,4.65,0.41,0.11,3.73],[111.6,78.22,124.32,77.48,0,0.21,0.21,2.32],[124.32,77.48,135.76,80.27,0.01,0.21,0.19,2.92],[135.76,80.27,142.09,83.78,0.06,0.19,0.1,3.43],[148.43,90.23,149.75,91.73,0.5,-0.23,-0.36,3.73],[177.52,123.22,181.23,127.41,4.65,0.41,0.11,3.73]],
  icesea: [[-517.2,-167.72,-515.28,-169.23,89.35,0.11,0.18,3.74],[-395.64,-0.82,-396.66,-2.56,168.66,0.34,0.61,3.35],[-393.76,-2.88,-395.74,-2.59,168.66,0.53,0.58,2.71],[-401.66,-1.7,-405.4,-1.25,167.9,-0.16,-0.32,2.77],[-405.4,-1.25,-409.16,-1,167.46,-0.32,-0.35,2.77],[-457.59,-15.64,-459.71,-16.68,144.4,0.41,0.44,2.82],[-459.71,-16.68,-468.8,-19.12,143.73,0.44,0.15,2.82],[-400.98,2.67,-402.96,2.95,168.66,-0.39,-0.69,2.77],[-402.96,2.95,-404.94,3.18,168.44,-0.69,-0.66,2.77],[-404.94,3.18,-406.94,3.36,167.97,-0.66,-0.32,2.77],[-406.94,3.36,-408.93,3.49,167.42,-0.32,-0.19,2.77],[-459.81,-11.52,-463.47,-13.14,144.16,0.12,0.7,2.82],[-463.47,-13.14,-471.3,-14.63,143.08,0.7,0.12,2.82],[-400.23,7.45,-402.34,7.73,169.02,-0.55,-0.46,2.77],[-465.06,-8.63,-468.21,-9.47,143.32,0.13,0.59,2.82],[-468.21,-9.47,-469.82,-9.71,142.63,0.59,0.47,2.82],[-469.82,-9.71,-471.57,-9.96,142.42,0.47,0.17,2.82],[-460.91,-158.32,-459.32,-159.3,86.1,0.13,0.23,2.86],[-459.32,-159.3,-457.72,-160.25,85.99,0.23,0.16,2.85],[-467.12,-160.68,-463.76,-162.87,86.27,0.16,0.23,2.87],[-463.76,-162.87,-460.3,-164.9,86.15,0.23,0.15,2.86],[-518.45,-171.25,-514.34,-166.84,89.35,0.15,0.15,2.68],[-469.44,-164.22,-462.35,-168.61,86.33,0.18,0.11,2.87],[-62.05,-402.77,-60.2,-402.02,9.04,0.4,0.55,2.45],[-60.2,-402.02,-58.35,-401.26,9.38,0.55,0.12,2.45],[-60.52,-406.51,-58.67,-405.75,8.96,0.26,0.45,2.45],[-58.67,-405.75,-53.12,-403.49,9.18,0.45,0.14,2.45],[-53.12,-403.49,-47.57,-401.23,9.25,0.14,0.11,2.45],[-59,-410.25,-57.15,-409.49,8.96,0.13,0.2,2.45],[-57.15,-409.49,-53.45,-407.98,9.14,0.2,0.12,2.45],[-47.9,-405.71,-46.12,-405,9.17,0.14,0.1,2.45]],
  kmla: [[279.6,-194.2,281.3,-195.9,74.9,-0.38,-0.15,3.7],[281.3,-195.9,283.2,-197.3,76.3,-0.15,-0.15,3.7],[-171.7,-158.6,-179.2,-165,88,0.14,0.11,2.8],[-179.2,-165,-189.1,-167.4,88,0.11,0.1,3.2],[-189.1,-167.4,-198.2,-166.3,88,0.1,0.13,3.2],[-198.2,-166.3,-208,-164.3,87.8,0.13,0.37,3.2],[-282.5,-188.1,-291.2,-193.1,88,-0.2,-0.2,3.2],[-291.2,-193.1,-301.2,-194.4,88,-0.2,-0.2,3.2],[-301.2,-194.4,-311,-191.6,88,-0.2,-0.2,3.2],[-311,-191.6,-328.5,-181.6,88,-0.2,-0.2,3.2],[-342.4,-173.6,-344.1,-172.6,87,-0.75,-0.7,3.2],[-175.1,-155.5,-183.4,-160.9,88,0.14,0.11,2.8],[-183.4,-160.9,-193.2,-161.8,88,0.11,0.1,3.2],[-193.2,-161.8,-206.9,-159,87.8,0.1,0.29,3.2],[-287.6,-185.3,-296.9,-188.9,88,-0.2,-0.2,3.2],[-296.9,-188.9,-306.7,-187.6,88,-0.2,-0.2,3.2],[-306.7,-187.6,-325.8,-176.9,88,-0.2,-0.2,3.2],[-339.7,-168.9,-341.5,-167.9,87,-0.75,-0.7,3.2],[-493.3,-152.1,-493.4,-156.1,87.9,-0.74,-0.75,2.8],[121.5,-368.4,120,-367.1,102,0.12,0.14,2.9],[-179.7,-153.3,-188,-156.5,88,0.12,0.1,2.9],[-188,-156.5,-194.1,-156.1,88,0.1,0.11,3.2],[-194.1,-156.1,-205.9,-153.7,87.8,0.11,0.23,3.2],[-292,-181.7,-299,-183.6,88,-0.2,-0.2,3.2],[-299,-183.6,-306,-182,88,-0.2,-0.2,3.2],[-306,-182,-323.2,-172.2,88,-0.2,-0.2,3.2],[-337,-164.2,-338.8,-163.2,87,-0.34,-0.73,3.2],[128.1,-368.3,126.1,-368.4,102.6,0.3,0.55,2.4],[126.1,-368.4,124.1,-368.5,102.3,0.55,0.2,2.4],[124.1,-368.5,122.1,-368.6,102.1,0.2,0.12,2.4],[129.9,-364.3,126,-364.5,102.7,0.12,0.44,2.4],[126,-364.5,120,-364.8,102,0.44,0.24,2.4],[127.8,-360.5,125.8,-360.6,102.6,0.14,0.12,2.4],[121.8,-360.8,119.8,-360.9,101.7,0.18,0.36,2.4],[119.8,-360.9,117.8,-361,101.5,0.36,0.14,2.4],[-272.6,-210.7,-297.2,-197.3,88,-0.2,-0.2,2.5],[-15,-250.1,-16.5,-251.4,86.9,0.1,0.18,2.5],[-270.6,-207,-295.2,-193.6,88,-0.2,-0.2,2.5],[-268.6,-203.3,-293.2,-189.9,88,-0.2,-0.2,2.5]],
  kmla2: [[-234,230.8,-235,226.9,26.8,-0.2,-0.36,3],[-237.7,235.8,-239.1,230,26.6,-0.14,-0.28,3],[-242.9,237.2,-244.3,231.3,26.6,-0.14,-0.28,3],[-566.9,-338.1,-566.8,-340.1,131.1,0.16,0.25,3.7],[-566.8,-340.1,-566.7,-342.1,131.6,0.25,0.21,3.7],[-625.3,-344.9,-625.4,-342.9,130.5,0.11,0.13,3.5],[-566.3,-341.6,-570.1,-344.3,132.1,0.16,0.28,2.2],[-570.1,-344.3,-572.2,-345.4,132.3,0.28,0.62,2.2],[-618.2,-347.4,-620.4,-346.6,130.9,0.19,0.47,2.2],[-620.4,-346.6,-622.5,-345.6,131.1,0.47,0.28,2.2],[-622.5,-345.6,-626.5,-343,130.6,0.28,0.1,2.2],[-567.2,-337.6,-570.2,-340.1,131,0.1,0.63,2.2],[-570.2,-340.1,-571.9,-341.2,131.5,0.63,0.72,2.2],[-571.9,-341.2,-573.7,-342.1,131.7,0.72,0.57,2.2],[-617.2,-343.9,-619,-343.3,130.5,0.13,0.73,2.2],[-619,-343.3,-622.6,-341.4,130.2,0.73,0.57,2.2],[-622.6,-341.4,-624.1,-340.2,129.7,0.57,0.25,2.2],[-569.8,-335.1,-571,-336.2,130.2,0.16,0.59,2.2],[-571,-336.2,-572.3,-337.2,130.6,0.59,0.59,2.2],[-572.3,-337.2,-573.6,-338.1,131.2,0.59,0.32,2.2],[-573.6,-338.1,-575.1,-338.8,131.6,0.32,0.24,2.2],[-617.7,-340,-619.1,-339.3,130.2,0.3,0.38,2.2],[-619.1,-339.3,-620.5,-338.4,129.7,0.38,0.72,2.2],[-620.5,-338.4,-621.9,-337.4,129.1,0.72,0.39,2.2],[-402.6,-79.5,-402.4,-77.9,71.4,-0.41,-0.17,2.2],[-402.4,-77.9,-401.9,-76.2,71.2,-0.17,-0.14,2.2]],
  kmla3: [[317.7,-212.8,318.2,-214.8,79.1,-0.45,-0.18,3.2],[318.2,-214.8,319.5,-220.6,79.1,-0.18,-0.2,3.2],[-332.8,-166.2,-329.4,-168.2,88,-0.16,-0.2,3.1],[-322.5,-172.3,-305.8,-182,88,-0.2,-0.2,3.1],[-305.8,-182,-298.6,-183.1,88,-0.2,-0.2,3.1],[-298.6,-183.1,-293,-181.4,88,-0.2,-0.2,3.1],[-201.2,-152.3,-192.3,-155,87.9,0.25,0.11,3],[-192.3,-155,-184.9,-154.4,88,0.11,0.14,3],[-184.9,-154.4,-180.9,-152.4,87.9,0.14,0.16,3],[312.5,-214,312.9,-216,79.1,-0.45,-0.18,3.2],[312.9,-216,314.3,-221.8,79.1,-0.18,-0.2,3.2],[-335.5,-170.8,-333.8,-171.8,88,-0.16,-0.19,3.1],[-325.2,-176.8,-306,-187.5,88,-0.2,-0.2,3.1],[-306,-187.5,-296.1,-188,88,-0.2,-0.2,3.1],[-296.1,-188,-287.2,-183.7,88,-0.2,-0.2,3.1],[-202.7,-157.1,-193.1,-160,87.9,0.28,0.11,3],[-193.1,-160,-183.2,-159.2,88,0.11,0.14,3],[-183.2,-159.2,-179.6,-157.5,87.9,0.14,0.15,3],[174.3,254,156.3,254,17.6,0.1,0.12,3.5],[156.3,254,144.6,251.8,17.6,0.12,0.1,3.5],[307.2,-215.2,307.6,-217.2,79.1,-0.75,-0.18,3.2],[307.6,-217.2,309,-223,79.1,-0.18,-0.2,3.2],[-338.2,-175.3,-334.8,-177.4,88,-0.16,-0.2,3.1],[-327.9,-181.4,-309.9,-191.7,88,-0.2,-0.2,3.1],[-309.9,-191.7,-300.1,-193.7,88,-0.2,-0.2,3.1],[-300.1,-193.7,-290.2,-191.7,88,-0.2,-0.2,3.1],[-290.2,-191.7,-283.8,-187.7,88,-0.2,-0.2,3.1],[-204.2,-161.9,-193.9,-164.9,87.9,0.29,0.11,3],[-193.9,-164.9,-184,-164.6,88,0.11,0.13,3],[-184,-164.6,-177.1,-161.8,87.9,0.13,0.15,3],[181.3,259.1,162.1,260.4,17.6,0.11,0.17,3.5],[162.1,260.4,143,257.6,17.6,0.17,0.15,3.5],[143,257.6,119.8,251.5,17.6,0.15,0.1,3.5]],
  skybell: [[-355.9,-257.99,-353.9,-258.06,33.35,0.19,0.27,1.82],[-356.07,-260.84,-354.07,-260.96,33.3,0.13,0.24,1.82],[-354.07,-260.96,-350.08,-261.2,33.31,0.24,0.21,1.85],[-354.25,-263.86,-346.26,-264.44,33.3,0.12,0.11,1.85],[-228.94,-263.96,-234.92,-264.38,21.4,0.12,0.1,1.87],[-227.12,-260.91,-231.11,-261.15,21.4,0.19,0.23,1.84],[-231.11,-261.15,-233.11,-261.27,21.44,0.23,0.13,1.89],[-227.3,-258.02,-229.29,-258.09,21.51,0.26,0.16,1.84]],
  tunnel: [[-339.47,52.14,-337.32,50.4,8.41,0.14,0.24,2.72],[-339.28,55.69,-337.29,55.69,8.41,0.23,0.36,3.12],[-337.29,55.69,-335.3,55.69,8.41,0.36,-0.28,3.12],[-335.3,55.69,-333.3,55.69,8.35,-0.28,-0.17,3.12],[-329.32,55.69,-327.33,55.69,8,0.11,0.11,3.12],[-301.42,55.69,-299.43,55.69,8.3,-0.2,-0.15,3.12],[-339.28,50.4,-337.29,50.4,8.41,0.16,0.23,3.12],[-327.33,50.4,-325.33,50.4,8.02,0.19,0.12,3.12],[-412.85,36.24,-411.47,37.69,8.06,0.3,0.35,2.09],[-411.47,37.69,-410.09,39.14,8.17,0.35,0.1,2.09],[-414.53,29.57,-413.16,31.02,8.33,-0.2,0.11,2.09],[-413.16,31.02,-411.78,32.47,8.09,0.11,0.28,2.09],[-411.78,32.47,-407.65,36.83,8,0.28,0.27,2.09],[-407.65,36.83,-406.28,38.28,8.06,0.27,0.16,2.09],[-406.28,38.28,-404.9,39.74,8.27,0.16,-0.15,2.09],[-412.09,27.26,-402.46,37.42,8,0.13,0.13,2.09]],
};
function liftAt(x, y, z) {
  const L = T && LIFT[T.id]; if (!L) return 0; let best = 0;
  for (const q of L) {
    const dx = q[2] - q[0], dz = q[3] - q[1], l = Math.hypot(dx, dz), a = ((x - q[0]) * dx + (z - q[1]) * dz) / l, side = Math.abs((x - q[0]) * dz - (z - q[1]) * dx) / l - q[7]; // a: 조각을 따라간 거리, side: 옆으로 벗어난 거리
    const u = Math.max(0, Math.min(1, a / l)), e = Math.max(-a, a - l, side * 2.5); if (e > (q[5] + q[6] < 0 ? 0 : 5) || Math.abs(y - q[4]) > 1.6) continue; // (파묻히는 것은 5m 앞뒤로 서서히 이어 주고, 떠 보이는 것은 딱 그 자리에서만)
    const v = (q[5] + (q[6] - q[5]) * u) * (e > 0 ? 1 - e / 5 : 1); if (v > 0 ? v > best : best <= 0 && v < best) best = v;
  }
  return best;
}
const BANANA = 1.5; // 바나나를 그리는 크기: 차 옆구리가 껍질 끝에 닿을 때가 딱 밟히는 거리(Kart.P.BAN_R)
function bananaGeo() { // 바나나 껍질 (코스의 것 · 아이템전에서 떨어뜨린 것)
  const flap = () => { const g = new THREE.BoxGeometry(0.26, 0.07, 0.62); g.translate(0, 0, 0.4); g.rotateX(0.36); return g; };
  const bparts = [
    { geo: new THREE.SphereGeometry(0.27, 8, 6), color: '#ffe65a', m: mat4(0, 0.3, 0, 0, 1, 0.85, 1) },
    { geo: new THREE.CylinderGeometry(0.05, 0.09, 0.24, 6), color: '#6b4a1f', m: mat4(0, 0.6, 0) },
  ];
  for (let k = 0; k < 4; k++) bparts.push({ geo: flap(), color: k % 2 ? '#ffd21a' : '#ffdc3c', m: mat4(0, 0.3, 0, k * Math.PI / 2) });
  const g = merge(bparts); for (const q of bparts) q.geo.dispose(); return g;
}
// 밟혀서 사라진 바나나는 빼고 남은 것만 앞에서부터 담음 (바뀌었을 때만)
function drawBananas() {
  const { im, at, gone } = bananas; let ch = false; for (let i = 0; i < gone.length; i++) { const q = T.banGone[i] ? 1 : 0; if (gone[i] !== q) { gone[i] = q; ch = true; } }
  if (!ch) return; let n = 0; for (let i = 0; i < at.length; i++) if (!gone[i]) im.setMatrixAt(n++, at[i]);
  im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true;
}
// 누워서 구르는 항아리: 길을 가로질러 오간 거리만큼 굴러감
function rollJar(q) {
  const o = q.ob, m = o.mv; q.mesh.position.set(o.x, o.y + o.r, o.z);
  q.mesh.rotation.set(((o.x - m.cx) * m.nx + (o.z - m.cz) * m.nz) / o.r, Math.atan2(m.nx, m.nz), 0, 'YXZ');
}

// 이 자리의 머리 위로 지나가는 길까지의 높이 (m). 없으면 Infinity. 층층이 겹친 코스에서 카메라가 위층 길을 뚫고 올라가지 않게
function roadAbove(x, y, z) {
  let best = Infinity; if (!T.ledge) return best;
  for (const C of [T, ...T.links]) for (let i = 0; i < C.N; i += 2) { const up = C.ys[i] - y; if (up > 3 && up < best && Math.hypot(C.xs[i] - x, C.zs[i] - z) < Math.max(C.hl[i], C.hr[i]) + 2) best = up; }
  return best;
}

// 매달린 종: 지금 자리(옆으로 오간 거리)만큼 줄이 기울어짐. 매단 자리는 길에서 BELL_L m 위
const BELL_L = 9.2;
function swingBell(q) {
  const o = q.ob, m = o.mv, off = (o.x - m.cx) * m.nx + (o.z - m.cz) * m.nz;
  q.mesh.position.set(m.cx, o.y + BELL_L, m.cz); q.mesh.rotation.set(0, Math.atan2(-m.nz, m.nx), Math.asin(Math.max(-0.9, Math.min(0.9, off / BELL_L))), 'YXZ');
}

// ---------- 코스 그리기 ----------
function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
// 무늬 없는 길바닥(색만 칠한 아스팔트 · 흙길 · 눈길)에 얹는 자잘한 결: 바닥이 뒤로 흐르는 것이 보여야 빠르게 느껴짐. 길 모양과 상관없이 땅 자리(x, z)로 붙이므로 점마다 더 드는 것이 없고, 그림 한 장(GRAIN m짜리 타일)을 모든 코스가 같이 씀
const GRAIN = 14; let grain = null;
function grainTex() {
  if (grain) return grain;
  let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647; // (늘 같은 무늬)
  grain = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, w, h);
    const wrap = (x, y, r, f) => { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) if (x + dx > -r && x + dx < w + r && y + dy > -r && y + dy < h + r) f(x + dx, y + dy); }; // (가장자리가 이어지게)
    const tone = (v, a) => { c.fillStyle = v > 0 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + a + ')'; };
    for (let k = 0; k < 26; k++) { const x = rnd() * w, y = rnd() * h, R = 22 + rnd() * 46, sq = 0.5 + rnd() * 0.5, an = rnd() * 3; tone(rnd() - 0.5, 0.075); wrap(x, y, R, (X, Y) => { c.beginPath(); c.ellipse(X, Y, R, R * sq, an, 0, 7); c.fill(); }); } // 얼룩
    for (let k = 0; k < 620; k++) { const x = rnd() * w, y = rnd() * h, R = 1.6 + rnd() * rnd() * 7.5, n = 4 + Math.floor(rnd() * 3), an = rnd() * 6; tone(rnd() - 0.45, 0.14 + rnd() * 0.24); wrap(x, y, R, (X, Y) => { c.beginPath(); for (let i = 0; i < n; i++) c.lineTo(X + Math.cos(an + i * 6.283 / n) * R, Y + Math.sin(an + i * 6.283 / n) * R); c.fill(); }); } // 알갱이
    c.lineCap = 'round'; for (let k = 0; k < 7; k++) { let x = rnd() * w, y = rnd() * h, an = rnd() * 6.3; const seg = []; for (let i = 0; i < 6; i++) { seg.push([x, y]); an += (rnd() - 0.5) * 1.3; x += Math.cos(an) * 16; y += Math.sin(an) * 16; } c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 2.2; wrap(seg[0][0], seg[0][1], 110, (X, Y) => { c.beginPath(); for (const [a, b] of seg) c.lineTo(X + a - seg[0][0], Y + b - seg[0][1]); c.stroke(); }); } // 금
  });
  grain.colorSpace = THREE.NoColorSpace; grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return grain;
}
function roadMat() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); if (lite) return m; // ('가벼운 그래픽'에서는 색만)
  m.userData.grain = { map: grainTex(), size: GRAIN }; // (민사고 맵은 재질을 campus.js 것으로 바꾸므로 거기서도 쓰게)
  m.onBeforeCompile = (q) => {
    q.uniforms.grain = { value: grainTex() };
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGr = position.xz / ' + GRAIN.toFixed(1) + ';');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGr;\nuniform sampler2D grain;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat gr = texture2D(grain, vGr).r - 0.5; diffuseColor.rgb = max(diffuseColor.rgb * (1.0 + 1.7 * gr) + 0.03 * gr, 0.0);');
  };
  return m;
}
// 코스 하나를 짓는 일. 큰 코스는 느린 폰에서 몇 초가 걸리므로 'yield'마다 쉬었다 갈 수 있게 나눔: 대기실에서는 prepare가 7ms씩 조금씩 돌리고,
// 다 못 지은 채로 경기가 시작되면 start가 남은 것을 한 번에 끝냄. (새 그림을 더할 때: 오래 걸리는 반복문 안에 yield를 하나 넣으면 됨)
function* worldSteps(id) {
  worldKey = ''; if (campus) { campus.dispose(); campus = null; }
  if (world) { world.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && !o.material.userData.keep) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); scene.remove(world); }
  T = yield* Track.buildSteps(id); yield;
  world = new THREE.Group();
  const N = T.N, H = T.half, o = {}, th = T.theme || {}; // 코스마다 색(하늘 · 땅 · 길 · 벽 · 나무)이 다름
  const pair = (v, a, b) => (v || [a, b]).map(col);
  scene.background = col(th.sky || SKY); scene.fog.color = col(th.sky || SKY); scene.onBeforeRender = () => {}; // (앞 코스가 걸어 둔 것은 떼기: 아래 before)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < N; i++) { if (Track.hidden(T, i * T.ds)) continue; x0 = Math.min(x0, T.xs[i]); x1 = Math.max(x1, T.xs[i]); z0 = Math.min(z0, T.zs[i]); z1 = Math.max(z1, T.zs[i]); }
  for (const pl of T.plazas) { x0 = Math.min(x0, pl.x - pl.r); x1 = Math.max(x1, pl.x + pl.r); z0 = Math.min(z0, pl.z - pl.r); z1 = Math.max(z1, pl.z + pl.r); } for (const A of T.areas) { x0 = Math.min(x0, A.x0); x1 = Math.max(x1, A.x1); z0 = Math.min(z0, A.z0); z1 = Math.max(z1, A.z1); } // (둥근 방이 미니맵에서 잘리지 않게)

  // 잔디: 줄무늬가 있어야 달릴 때 땅이 지나가는 게 보임
  const grass = canvasTex(64, 64, (c) => {
    const gc = th.ground || [GRASS, '#6ab85c'];
    c.fillStyle = gc[0]; c.fillRect(0, 0, 64, 64); c.fillStyle = gc[1]; c.fillRect(0, 0, 32, 64);
    let sd = 7; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
    for (let i = 0; i < 46; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.16)'; c.fillRect(rnd() * 62, rnd() * 62, 2, 2); }
  });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(1800 / 16, 1800 / 16);
  grass.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  // 잔디(와 강)는 맨 먼저, 깊이를 남기지 않고 그림 → 잔디는 언제나 모든 것의 '뒤'에 깔리고, 길을 덮는 일이 없음.
  //  - 기울어진 굽이의 안쪽은 길이 땅(0m)보다 최대 2.4m 낮아짐(쌍고리 마을 · 지하 터널). 깊이를 남기면 잔디가 길 안쪽 절반을 덮어 버림
  //  - 평평한 길도 잔디와 3cm밖에 안 떨어져 있어서, 기기에 따라(큰 삼각형의 깊이 계산이 거친 폰) 잔디가 길 위로 얼룩덜룩 올라올 수 있음
  //  말린 길이 있는 코스(신들의 탑)만 예외: 통의 아랫부분이 땅속에 묻혀 있어서 잔디가 가려 줘야 함 (그 코스의 길은 땅에서 3m 넘게 떠 있음)
  const sunk = !T.hasRoll;
  // 땅 모양이 따로 있는 코스 (theme.terrain, icedeco.js): 평평한 잔디 대신 길 높이를 따라 솟은 땅과 바다. land.h(x, z) = 땅 높이, land.foot([x, y, z]) = 그 자리 길 옆면이 내려갈 높이
  // 원본 캠퍼스를 얹는 코스 (theme.campus, campus.js): 땅 · 건물 · 나무는 다 지은 뒤 joinCampus가 붙임
  const land = th.campus && window.Campus ? window.Campus.land(T) : th.terrain && window.TownDeco && window.TownDeco.land ? yield* window.TownDeco.land({ THREE, T, th, world, addCut, canvasTex, lite, box: [x0, x1, z0, z1] }) : null;
  // 땅은 어디나 위를 봐서 빛 계산의 답이 늘 같음 → 점마다 계산하지 않고, 화면의 빛(initRenderer)으로 한 번만 구해 색에 곱해 둠
  const flatLit = scene.children.reduce((c, l) => (l.isHemisphereLight ? c.add(l.color.clone().multiplyScalar(l.intensity / Math.PI)) : l.isDirectionalLight ? c.add(l.color.clone().multiplyScalar(l.intensity / Math.PI * Math.max(0, l.position.clone().sub(l.target.position).normalize().y))) : c), new THREE.Color(0, 0, 0));
  const ground = land ? null : new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshBasicMaterial({ map: grass, color: flatLit, depthWrite: !sunk })); if (sunk && ground) ground.renderOrder = -10;
  if (ground) { ground.rotation.x = -Math.PI / 2; ground.position.set((x0 + x1) / 2, -0.03, (z0 + z1) / 2); ground.name = 'ground'; world.add(ground); } // (이름들: tools/view-check.js가 '무엇이 시야를 가렸나'를 가릴 때 씀)

  // 길 · 연석 · 선 · 출발선: 색을 정점에 넣어 한 덩어리로. C는 본 코스 또는 지름길
  const pos = [], cols = [];
  const P3 = (C, i, d, up) => { const k = C.open ? Math.min(C.N - 1, Math.max(0, i)) : ((i % C.N) + C.N) % C.N; if (C === T && T.hasRoll && T.wp[k]) { Track.surfI(T, k, d, up, wS0); return [wS0.x, wS0.y, wS0.z]; } // 말린 길
    return [C.xs[k] + C.nx[k] * d, C.ys[k] + up + (C === T && T.bk ? d * T.bk[k] : 0), C.zs[k] + C.nz[k] * d]; }; // (기울어진 굽이: 옆으로 간 만큼 높이가 달라짐)
  const quad = (a, b, c, d, color, P = pos, K = cols) => { for (const q of [a, b, c, b, d, c]) { P.push(q[0], q[1], q[2]); K.push(color.r, color.g, color.b); } };
  const inPl = (x, z, m, y) => T.plazas.some((pl) => Math.hypot(x - pl.x, z - pl.z) < pl.r - m) || inArea(T, x, z, m, y); // 둥근 마당 · 다각형 광장 안인지
  const atY = (y) => (T.ledge ? y : undefined); // 떠 있는 길(ledge)로 여러 층이 겹친 코스: 자리를 찾을 때 그 높이의 층에서만 찾음
  const openA = T.areas.filter((A) => !A.C), covered = (i) => openA.length > 0 && [1, -1].every((sg) => { const k = ((i % N) + N) % N, h = (sg > 0 ? T.hl : T.hr)[k]; return openA.some((A) => A.y - T.ys[k] < 3 && T.ys[k] - A.y < 0.15 && Track.polyDist(A, T.xs[k] + T.nx[k] * sg * h, T.zs[k] + T.nz[k] * sg * h, pdO) < 0); }); // 길이 통째로 광장 안: 광장 바닥만 그림 (길이 광장보다 높이 올라간 비탈은 그대로 그림)
  // 곧은 곳은 1m마다 끊지 않고 길게 한 장으로 그림: 길의 점 가운데, 앞뒤 점을 곧은 선으로 이어도 본래 자리에서 옆으로 1.5cm · 위아래로 4mm 안에 드는 점은 건너뜀 (길과 벽의 세모가 절반쯤으로 줄어듦. 주행 계산은 이 그림을 안 봄)
  //  길바닥 · 연석 · 선 · 벽이 모두 같은 '꺾는 점'을 쓰고, 그 사이에서 색이 바뀌는 자리도 그 곧은 선 위에 놓음(along) → 이웃한 조각에 틈이 안 생기고, 층층이 겹친 것(연석은 길바닥보다 1cm 위)의 높이 차도 그대로
  const LONG = th.campus ? 1 : 12, folds = new Map(), nth = (C, i) => (C.open ? Math.min(C.N - 1, Math.max(0, i)) : ((i % C.N) + C.N) % C.N); // LONG: 가장 긴 한 장 (m). 원본 캠퍼스는 세모마다 '실내인지 바깥인지'를 골라 빛을 받으므로(campus.js VS_ROAD) 1m 그대로. folds: 길 → { from, to } = 점마다 바로 앞 · 뒤의 꺾는 점 (꺾는 점 자신은 둘 다 자기)
  // lines: 지켜볼 줄 (점 번호 → [x, y, z]). [가운데, 왼 끝, 오른 끝, ...] 차례, 왼 끝과 오른 끝은 비틀림도 봄(네모가 비틀리면 세모로 가른 자리가 떠서 위에 겹친 선과 섞임). hard(i): 꼭 꺾는 점
  const fold = function* (C, lines, hard) {
    const n = C.open ? C.N - 1 : C.N, W = lines.length * 3, p = new Float64Array((n + 1) * W), cost = new Float64Array(n + 1).fill(Infinity), last = new Int32Array(n + 1), from = new Int32Array(n + 1), to = new Int32Array(n + 1);
    for (let i = 0; i <= n; i++) { if (!(i & 31)) yield; for (let e = 0; e < lines.length; e++) p.set(lines[e](i), i * W + e * 3); }
    const fits = (i, j) => {
      const a = i * W, b = j * W; for (let e = 3; e + 5 < W; e += 9) if (Math.abs(p[b + e + 1] - p[b + e + 4] - p[a + e + 1] + p[a + e + 4]) > 0.016) return false;
      for (let k = i + 1; k < j; k++) { const t = (k - i) / (j - i), m = k * W; for (let e = 0; e < W; e++) if (Math.abs(p[a + e] + (p[b + e] - p[a + e]) * t - p[m + e]) > (e % 3 === 1 ? 0.004 : 0.015)) return false; }
      return true; };
    const same = (i, m) => Math.floor(i * C.ds / m) === Math.floor((i - 1) * C.ds / m), fee = (i) => 2 + same(i, 6) + 2 * same(i, 3) + 0.5 * same(i, 5) + 6 * same(i, 4); // i에서 꺾을 때 더 드는 네모 수: 색이 어차피 바뀌는 자리(길 6m · 연석 3m · 가운데 선 5m · 벽 4m)에서 꺾으면 덜 듦
    cost[0] = 0; for (let i = 0; i < n; i++) { if (!(i & 63)) yield; for (let j = i + 1; j <= n && j - i <= LONG && (j === i + 1 || (!hard(j - 1) && fits(i, j))); j++) { const v = cost[i] + fee(j); if (v < cost[j]) { cost[j] = v; last[j] = i; } } }
    for (let j = n; j > 0; j = last[j]) { for (let k = last[j] + 1; k < j; k++) { from[k] = last[j]; to[k] = j; } from[j] = to[j] = j; }
    folds.set(C, { from, to });
  };
  const creased = (C, i) => { const B = folds.get(C), k = nth(C, i); return !B || B.from[k] === k; }; // 꺾는 점인지 (아직 안 고른 길은 점마다 꺾음)
  const along = (C, i, f) => { const k = nth(C, i); if (creased(C, i)) return f(k); const { from, to } = folds.get(C), a = from[k], b = to[k], p = f(a), q = f(b), t = (k - a) / (b - a); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; }; // 점마다의 자리 f(점 번호)를 꺾는 점 사이의 곧은 선 위로 옮긴 것
  const S3 = (C, i, d, up) => along(C, i, (k) => P3(C, k, d, up)), E3 = (C, i, sg, e, up) => along(C, i, (k) => P3(C, k, sg * ((sg > 0 ? C.hl : C.hr)[nth(C, k)] - e), up)); // 길 가운데에서 d만큼 옆 · 길 가장자리에서 e만큼 안쪽(좁아지는 구간은 그 자리의 폭을 따름)
  // 1m씩 훑으면서 이웃한 칸을 모아 그림: 같은 줄(k)에 같은 색(key)이 이어지고 꺾는 점이 아니면 한 장으로 늘리고, 끊기면 draw(첫 점, 끝 점). 다 훑으면 end()
  const lanes = (C) => { const open = {}; return { put(k, i, key, draw) { const r = open[k]; if (r && r.j === i && r.key === key && !creased(C, i)) { r.j = i + 1; return; } if (r) r.draw(r.i, r.j); open[k] = { i, j: i + 1, key, draw }; }, end() { for (const k in open) open[k].draw(open[k].i, open[k].j); } }; };
  yield* fold(T, [(i) => P3(T, i, 0, 0), (i) => P3(T, i, T.hl[i % N] + 0.6, 0), (i) => P3(T, i, -T.hr[i % N] - 0.6, 0)], (i) => !!((T.rail && (T.rail[i % N] || T.rail[(i + N - 1) % N])) || (T.hasRoll && [N - 1, 0, 1].some((k) => T.wp[(i + k) % N] || T.cu[(i + k) % N])))); // (레일 · 말린 길은 1m 그대로)
  const strip = (C, i, d0, d1, up, color, j = i + 1) => quad(S3(C, i, d0, up), S3(C, i, d1, up), S3(C, j, d0, up), S3(C, j, d1, up), color);
  const road = pair(th.road, '#565b68', '#5f6472'), kerb = pair(th.kerb, '#e23d3d', '#f4f4f4'), white = col('#e4e6ec'), dash = col('#d9dbe2');
  // 구역마다 다른 옷 (theme.skins · skinAt · skinArea, 그림은 towndeco.js): 바닥 그림과 연석 · 벽 색. 없는 코스 · 없는 자리는 위의 색 그대로
  const town = th.town && window.TownDeco ? window.TownDeco : null, skins = {}, floors = {};
  if (town) for (const k in th.skins) { const q = th.skins[k]; skins[k] = { floor: q.floor, kerb: pair(q.kerb), wall: pair(q.wall), top: pair(q.top), bank: pair(q.bank), grass: q.grass ? pair(q.grass) : null, zone: q.zone, thin: !!q.thin, ramp: q.ramp ? [...pair(q.ramp.slice(0, 2)), q.ramp[2] || 2] : null }; } // (thin: 땅 모양이 있는 코스의 떠 있는 길에서 땅까지 옹벽을 안 세우고 얇은 길판만. ramp: [색, 색, 줄무늬 한 칸 m] = 이 옷을 입은 점프대의 줄무늬)
  const skinRows = new Map(), skinRow = (C) => { let r = skinRows.get(C); if (!r) { const k = C === T ? -1 : T.links.indexOf(C); r = town ? (th.skinAt || []).filter((q) => q[0] === k) : []; skinRows.set(C, r); } return r; };
  const skinOf = (C, s) => { for (const q of skinRow(C)) if (s >= q[1] && s < q[2]) return skins[q[3]]; return null; }, skinA = town && skins[th.skinArea], skinFor = (A) => (town && skins[A.skin]) || skinA; // skinFor: 광장 · 섬 하나하나의 옷 (areas · islands의 skin, 없으면 skinArea)
  const shade = town ? town.shades(T, th.town) : null;
  // 바닥 그림 한 칸: 네 점 + 그 점들의 (왼쪽으로 간 거리, 앞으로 간 거리). 그림은 floor마다 한 덩어리
  const tile4 = (style, a, b, c, d, da, db, dc, dd, s0, s1, v = 1) => {
    if (!town.FLOORS[style]) return quad(a, b, c, d, road[Math.floor(s0 / 6) & 1]); // 그 그림이 든 장식 파일(…deco.js)을 못 받았을 때: 보통 길바닥
    const f = floors[style] || (floors[style] = { p: [], u: [], c: [], def: town.FLOORS[style] }), w = f.def.w, l = f.def.l;
    for (const [q, e, t] of [[a, da, s0], [b, db, s0], [c, dc, s1], [b, db, s0], [d, dd, s1], [c, dc, s1]]) { f.p.push(q[0], q[1], q[2]); if (f.def.world) f.u.push(0.5 - q[0] / w, q[2] / l); else f.u.push(0.5 - e / w, t / l); f.c.push(v, v, v); } // (world: 길이 아니라 땅에 맞춘 무늬 → 광장과 길의 무늬가 이어짐)
  };
  // 그림 있는 길바닥 한 줄(p~q번 점): 굽은 곳에서는 왼쪽과 오른쪽 길이가 달라 무늬가 휘므로, 그 차이가 12cm를 넘지 않게 나눠 그림. L · R: 왼 · 오른 끝의 자리, w: 그 점의 (왼쪽으로 간 거리 둘)
  const tileRow = (style, C, p, q, L, R, w, v) => { const l = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), c0 = L(q), d0 = R(q); let a = L(p), b = R(p); const n = Math.min(q - p, Math.max(1, Math.ceil(Math.abs(l(a, c0) - l(b, d0)) / 0.12)));
    for (let k = 1, i = p; k <= n; k++) { const j = p + Math.round((q - p) * k / n), c = k < n ? L(j) : c0, d = k < n ? R(j) : d0; tile4(style, a, b, c, d, ...w(i), ...w(j), i * C.ds, j * C.ds, v); a = c; b = d; i = j; } };
  // 트랙을 걷어낸 구간 (Track.bareAt): 원본 바닥 · 땅이 그대로 길. 'road'만 원본 도로 색으로 포장을 새로 깖 (campus.js의 PAVE 그림)
  const BE = th.campus && window.Campus ? window.Campus.edges : null, bare = (C, s) => (BE ? Track.bareAt(T, C, s) : null), pave = { p: [], u: [], c: [] }, plank = { p: [], u: [], c: [] }, trim = { p: [], c: [] }, fills = {}, toneC = {}, guides = []; // guides: 걷어낸 구간의 가장자리 [x0, z0, x1, z1, y, 진짜 벽인지, 길번호 + 쪽 · 'a'광장번호, 몇 번째 칸] (tools/wall-check.js · tools/campus/open.js가 봄)
  const paveQ = (a, b, c, d, w, s0, s1, tone) => { const k = toneC[tone] || (toneC[tone] = col(BE.TONE[tone] || BE.TONE[''])), v = 16, F = tone === 'w' ? plank : pave; for (const [q, u, t] of [[a, 0, s0], [b, 1, s0], [c, 0, s1], [b, 1, s0], [d, 1, s1], [c, 0, s1]]) { F.p.push(q[0], q[1], q[2]); F.u.push(u, t / v); F.c.push(k.r, k.g, k.b); } };
  const fillQ = (a, b, c, d, k) => { const F = fills[k] || (fills[k] = { p: [], u: [] }), v = BE.FLOOR[k].size; for (const q of [a, b, c, b, d, c]) { F.p.push(q[0], q[1], q[2]); F.u.push(q[0] / v, q[2] / v); } }; // 원본에 바닥이 없는 층('in'에 색을 적으면): 원본 바닥 바로 밑에 같은 느낌의 바닥을 깖
  const railC = [col('#ffd23a'), col('#2a2c35')];
  const rampC = [col('#ff9d2e'), col('#2a2c35')], dirt = pair(th.dirt, '#a98557', '#b59162'), yellow = col('#ffd23a'), padC = [col('#35d6ff'), col('#f4fbff')];
  const onRamp = (C, s) => C.jumps.some((j) => s >= j[0] - 0.5 && s < j[1] + 0.5);
  const launchAt = (C, s) => C.jumps.some((j) => (j[3] > 0 || j[4] > 0) && s >= j[0] - 0.5 && s < j[1] + 0.5); // 점프존(속도를 정해 날려 보내는 발판): 빨강/흰 줄무늬
  const launchC = [col('#ff3b3b'), col('#fff4f0')];
  const bumpC = [col('#f0b91c'), col('#3b3e44')]; // 걷어낸 구간의 작은 턱은 진짜 과속방지턱처럼 노랑 · 검정
  const rampAt = (C, s) => { const r = skinOf(C, s); if (BE && !launchAt(C, s) && bare(C, s)) return bumpC[Math.floor(s / 1.2) % 2]; return r && r.ramp ? r.ramp[Math.floor(s / r.ramp[2]) % 2] : (launchAt(C, s) ? launchC : rampC)[Math.floor(s / 2) % 2]; }; // 점프대 줄무늬 색
  const zoneC = { boost: [col('#ff8a1f'), col('#ffc93a')], slow: [col('#6b4a2b'), col('#7d5a36')], ice: [col('#d8f3ff'), col('#aee0f7')], grass: [col('#7cc45f'), col('#8bd06c')] }; for (const k in th.zoneC) zoneC[k] = pair(th.zoneC[k]); // 지대 색: 가속(주황 · 노랑) · 감속(진흙) · 빙판 · 풀밭 (theme.zoneC로 바꿀 수 있음)
  // 네거리(평면 교차): 본 코스의 i번 자리 근처의 점 (x, z)가 가로지르는 다른 구간의 길 안(m만큼 안쪽)인지. 그런 자리에는 벽 · 연석 · 선을 안 그림
  const xo = {}, hasX = T.xings.length > 0;
  const inCross = (i, x, z, m) => {
    for (const q of T.xings) for (const [a, b] of [[q.i, q.j], [q.j, q.i]]) {
      let di = Math.abs(((i % N) + N) % N - a); di = Math.min(di, N - di); if (di > T.width + 8) continue;
      Track.locate(T, x, z, b, 40, xo); if (Math.abs(xo.d) < T.hw[xo.i] - m) return true;
    }
    return false;
  };
  const midX = (i) => { const k = ((i % N) + N) % N; return inCross(k, T.xs[k], T.zs[k], 0.3); }, main = lanes(T);
  for (let i = 0; i < N; i++) {
    if (!(i & 31)) yield;
    const s = i * T.ds;
    if (Track.hidden(T, s)) continue; // 편도 코스: 결승선에서 출발점으로 돌아오는 길은 안 그림
    if (T.gap && T.gap[i]) continue; // 끊긴 길: 바닥이 없음 (아래 골짜기는 buildCliffs)
    if (T.rail && T.rail[i]) { // 자동 이동 구간: 길 대신 좁은 레일 (노랑/검정 바닥 + 양쪽 흰 레일)
      strip(T, i, 1.25, -1.25, 0.05, railC[Math.floor(s / 2) % 2]);
      strip(T, i, 1.7, 1.25, 0.32, white); strip(T, i, -1.25, -1.7, 0.32, white);
      quad(P3(T, i, 1.7, 0.32), P3(T, i + 1, 1.7, 0.32), P3(T, i, 1.7, -0.5), P3(T, i + 1, 1.7, -0.5), railC[1]); quad(P3(T, i, -1.7, 0.32), P3(T, i + 1, -1.7, 0.32), P3(T, i, -1.7, -0.5), P3(T, i + 1, -1.7, -0.5), railC[1]);
      if (i % 12 === 0 && T.ys[i] > 1.2) { const a = P3(T, i, 0.5, -0.5), b = P3(T, i, -0.5, -0.5); quad(a, b, [a[0], 0, a[2]], [b[0], 0, b[2]], railC[1]); } // 높은 레일의 받침 기둥
      continue;
    }
    const bq = bare(T, s); if (bq && !onRamp(T, s)) { if (bq.kind === 'in' && bq.tone) main.put('fill', i, bq, (p, q) => fillQ(E3(T, p, 1, -0.12, -0.03), E3(T, p, -1, -0.12, -0.03), E3(T, q, 1, -0.12, -0.03), E3(T, q, -1, -0.12, -0.03), bq.tone)); if (bq.kind === 'road' && !(covered(i) && covered(i + 1))) main.put('pave', i, bq, (p, q) => paveQ(E3(T, p, 1, -0.02, 0.012), E3(T, p, -1, -0.02, 0.012), E3(T, q, 1, -0.02, 0.012), E3(T, q, -1, -0.02, 0.012), 0, p * T.ds, q * T.ds, bq.tone)); continue; }
    const skin = skinOf(T, s);
    // 길 가장자리에서 e0 ~ e1만큼 안쪽인 띠 (여기부터는 앞뒤로 같은 칸을 모아서 한 장으로: lanes)
    const band = (k, sg, e0, e1, up, color) => main.put(k + sg, i, color, (p, q) => quad(E3(T, p, sg, e0, up), E3(T, p, sg, e1, up), E3(T, q, sg, e0, up), E3(T, q, sg, e1, up), color));
    if (T.hasRoll && (T.cu[i] || T.cu[(i + 1) % N])) { // 통처럼 말린 구간: 단면이 둥글게 보이도록 길 바닥을 옆으로 여덟 조각으로 나눠 그림
      const hI = T.hw[i] - 1.2, hJ = T.hw[(i + 1) % N] - 1.2, rc = road[Math.floor(s / 6) % 2];
      for (let q = 0; q < 8; q++) { const a0 = 1 - q / 4, a1 = 1 - (q + 1) / 4; quad(P3(T, i, hI * a0, 0.01), P3(T, i, hI * a1, 0.01), P3(T, i + 1, hJ * a0, 0.01), P3(T, i + 1, hJ * a1, 0.01), rc); }
    } else if (skin && !onRamp(T, s)) { if (!(covered(i) && covered(i + 1))) { const v = shade(-1, s); main.put('floor', i, skin.floor + v, (p, q) => tileRow(skin.floor, T, p, q, (j) => E3(T, j, 1, 1.2, 0.01), (j) => E3(T, j, -1, 1.2, 0.01), (j) => [T.hl[j % N] - 1.2, 1.2 - T.hr[j % N]], v)); }
    } else if (!(hasX && midX(i) && midX(i + 1)) && !(!onRamp(T, s) && covered(i) && covered(i + 1))) { const c = onRamp(T, s) ? rampAt(T, s) : road[Math.floor(s / 6) % 2]; main.put('floor', i, c, (p, q) => quad(E3(T, p, 1, 1.2, 0.01), E3(T, p, -1, 1.2, 0.01), E3(T, q, 1, 1.2, 0.01), E3(T, q, -1, 1.2, 0.01), c)); } // (네거리 안은 아래에서 네모 한 장으로 그림)
    if (covered(i) && covered(i + 1)) continue;
    const kc = (skin ? skin.kerb : kerb)[Math.floor(s / 3) % 2];
    for (const sg of [1, -1]) { const q = P3(T, i, sg * (sg > 0 ? T.hl : T.hr)[i], 0); if (inPl(q[0], q[2], 0.5, q[1]) || (hasX && inCross(i, q[0], q[2], 0.05))) continue; band('kerb', sg, -Track.RIM, 1.2, 0.02, kc); band('line', sg, 1.8, 2.05, 0.03, white); } // (둥근 마당 안 · 네거리 안에서는 길 테두리를 안 그림)
    if (!skin && Math.floor(s / 5) % 2 === 0 && !(hasX && inCross(i, T.xs[i], T.zs[i], -1.5))) main.put('dash', i, dash, (p, q) => strip(T, p, 0.18, -0.18, 0.03, dash, q));
  }
  main.end();
  for (const q of T.xings) { // 네거리 바닥: 길바닥 한 장 + 노란 빗금 (멈추지 말고 곧장 지나가는 자리)
    const h = T.hw[q.i], tx = T.tx[q.i], tz = T.tz[q.i], nx = T.nx[q.i], nz = T.nz[q.i], y = T.ys[q.i], hatch = col('#f2c230');
    const at = (a, b, up) => [q.x + tx * a + nx * b, y + up, q.z + tz * a + nz * b];
    quad(at(-h, h, 0.016), at(-h, -h, 0.016), at(h, h, 0.016), at(h, -h, 0.016), road[0]);
    for (const [a, b] of [[h + 1, h], [h, h + 1]]) for (const sg of [1, -1]) { const a0 = a > h ? Math.min(sg * h, sg * a) : -h, a1 = a > h ? Math.max(sg * h, sg * a) : h, b0 = b > h ? Math.min(sg * h, sg * b) : -h, b1 = b > h ? Math.max(sg * h, sg * b) : h; // 네 변 밖으로 1m씩 덧댐: 연석 · 길바닥 조각이 네모 가장자리에서 끊기는 틈을 메움 (모서리 바깥은 길이 아니라서 안 덮음)
      quad(at(a0, b1, 0.014), at(a0, b0, 0.014), at(a1, b1, 0.014), at(a1, b0, 0.014), road[0]); }
    for (const dir of [1, -1]) for (let c0 = -2 * h + 4; c0 < 2 * h; c0 += 4) { // 빗금 한 줄: a + dir × b = c0
      const a0 = Math.max(-h, c0 - h), a1 = Math.min(h, c0 + h), w = 0.16;
      quad(at(a0 - w, dir * (c0 - a0) - dir * w, 0.03), at(a0 + w, dir * (c0 - a0) + dir * w, 0.03), at(a1 - w, dir * (c0 - a1) - dir * w, 0.03), at(a1 + w, dir * (c0 - a1) + dir * w, 0.03), hatch);
    }
  }
  for (const R of T.trains) { // 철길: 자갈 바닥 + 침목 + 레일 두 줄. 길과 만나는 곳(건널목)은 나무 발판
    const at = (u, w, up) => [R.x0 + R.tx * u + R.tz * w, up, R.z0 + R.tz * u - R.tx * w];
    const gravel = [col('#8f8a80'), col('#99948a')], tie = col('#5a3f2a'), steel = col('#d3d8df'), deck = [col('#8a6238'), col('#7a5530')];
    for (let u = 0; u < R.len; u++) {
      const c0 = at(u + 0.5, 0, 0); Track.locate(T, c0[0], c0[2], null, 0, o);
      if (Math.abs(o.d) < sideOf(T, o) + 0.3) quad(at(u, 2.6, 0.036), at(u, -2.6, 0.036), at(u + 1, 2.6, 0.036), at(u + 1, -2.6, 0.036), deck[u % 2]);
      else { quad(at(u, 2.7, 0.004), at(u, -2.7, 0.004), at(u + 1, 2.7, 0.004), at(u + 1, -2.7, 0.004), gravel[(u >> 1) % 2]); if (u % 2 === 0) quad(at(u + 0.3, 1.7, 0.02), at(u + 0.3, -1.7, 0.02), at(u + 0.8, 1.7, 0.02), at(u + 0.8, -1.7, 0.02), tie); }
      for (const w of [0.95, -0.95]) quad(at(u, w + 0.11, 0.055), at(u, w - 0.11, 0.055), at(u + 1, w + 0.11, 0.055), at(u + 1, w - 0.11, 0.055), steel);
    }
  }
  if (T.hasRoll) { // 통 구간: 길 양옆에서 위로 이어지는 둥근 통 껍데기 (파란 판과 금색 테를 번갈아 → 틈으로 바깥이 보임)
    const blue = [col('#3f8fe0'), col('#2f78c8')], gold = col('#e9b93a'), M = 9;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, cu = Math.min(T.cu[i], T.cu[j]); if (cu < 0.03) continue; // (통 반지름 33m보다 작게 말린 곳만)
      const rib = i % 6 === 0;
      for (const sg of [1, -1]) {
        const e0 = T.hw[i] + 0.6, e1 = T.hw[j] + 0.6, t0 = Math.PI / T.cu[i], t1 = Math.PI / T.cu[j];
        for (let q = 0; q < M; q++) {
          if (!rib && q % 2 === 1) continue; // 한 칸씩 건너뛰어 틈을 냄 (테가 있는 줄은 빙 둘러 다 그림)
          const a0 = q / M, a1 = (q + 1) / M, A = P3(T, i, sg * (e0 + (t0 - e0) * a0), 0), B = P3(T, j, sg * (e1 + (t1 - e1) * a0), 0), C2 = P3(T, i, sg * (e0 + (t0 - e0) * a1), 0), D = P3(T, j, sg * (e1 + (t1 - e1) * a1), 0), k = rib ? gold : blue[(q >> 1) % 2];
          quad(A, B, C2, D, k);
        }
      }
    }
  }
  if (!(town && (th.town.cistern || th.town.quay))) for (const C of [T, ...T.links]) for (const [r0, r1] of C.roof || []) { // 천장이 덮인 구간(터널): 양옆 벽을 천장까지 올리고, 천장에 조명 줄
    const RH = 7.5, dark = col('#2b2d36'), dark2 = col('#353842'), lamp = col('#ffe9a3'), row = lanes(C), e = (j, sg, up) => E3(C, j, sg, -0.6, up);
    for (let i = Math.ceil(r0 / C.ds); i * C.ds < r1; i++) {
      if (C.open && (i < 0 || i >= C.N - 1)) continue;
      const s = i * C.ds;
      for (const sg of [1, -1]) { const w = P3(C, i, sg * ((sg > 0 ? C.hl : C.hr)[nth(C, i)] + 0.6), 0); if (inPl(w[0], w[2], 0.3, w[1])) continue; /* 광장 안: 차가 지나다니는 자리라 천장 벽도 안 세움 */ const k = Math.floor(s / 8) % 2 ? dark : dark2; row.put('side' + sg, i, k, (p, q) => quad(e(p, sg, 1.1), e(q, sg, 1.1), e(p, sg, RH), e(q, sg, RH), k)); }
      row.put('top', i, dark, (p, q) => quad(e(q, 1, RH), e(p, 1, RH), e(q, -1, RH), e(p, -1, RH), dark)); // 천장 (아래에서 보이는 면)
      if (s % 18 < 3) row.put('lamp', i, lamp, (p, q) => strip(C, q, 0.7, -0.7, RH - 0.06, lamp, p)); // 18m마다 작은 조명
    }
    row.end();
  }
  if (th.line) { // 출발선 바둑판을 크게: theme.line = [색, 색, 칸 크기 m, 줄 수]
    const [c0, c1, w, rows] = th.line, W = T.hl[0] + T.hr[0] - 2.4, n = Math.round(W / w), k = Math.round(w / T.ds), cc = [col(c0), col(c1)];
    for (let r = 0; r < rows * k; r++) for (let c = 0; c < n; c++) strip(T, r, 1.2 - T.hr[0] + (c + 1) * W / n, 1.2 - T.hr[0] + c * W / n, 0.04, cc[(Math.floor(r / k) + c) % 2]);
  } else for (const base of T.p2p ? [0, Math.round(T.fin / T.ds)] : [0]) for (let r = 0; r < 2; r++) for (let c = 0; c < 22; c++) { // 출발선(편도 코스는 결승선도) 바둑판
    if (base && th.finish) continue; // (테마가 결승선 색을 정한 코스는 아래에서 따로)
    const Hr = T.hr[base % N], Hw = Hr + T.hl[base % N] - 2.4, d0 = -Hr + 1.2 + c * (Hw / 22), d1 = d0 + Hw / 22; // (그 자리의 폭만큼)
    strip(T, base + r, d1, d0, 0.04, (r + c) % 2 ? col('#f4f4f4') : col('#1d1f27'));
  }
  if (T.p2p && th.finish) { // 결승선 바둑판을 크게: theme.finish = [색, 색, ...] (3m 칸으로 다섯 줄, 색을 차례로)
    const b = Math.round(T.fin / T.ds), Hr = T.hr[b % N], Hw = Hr + T.hl[b % N] - 1.6, n = Math.round(Hw / 3), k = Math.round(3 / T.ds);
    for (let r = 0; r < 5 * k; r++) for (let c = 0; c < n; c++) { const d0 = -Hr + 0.8 + c * Hw / n; strip(T, b + r, d0 + Hw / n, d0, 0.04, col(th.finish[(Math.floor(r / k) + c) % th.finish.length])); }
  }
  for (const q of T.pads) { // 부스터 발판: 하늘색 줄무늬
    if (q.link) continue; if (th.glide && T.belts.length && q.s > T.belts[0].s0 && q.s < th.glide) { // 활공 구간의 발판은 하늘에 뜬 고리 (지나가면 부스터)
      const k = Math.round(q.s / T.ds) % N, g = new THREE.TorusGeometry(5.2, 0.42, 8, lite ? 20 : 36), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffc82e })), h = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.16, 6, lite ? 20 : 36), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      for (const x of [m, h]) { x.position.set(T.xs[k] + T.nx[k] * q.d, T.ys[k] + 2.2, T.zs[k] + T.nz[k] * q.d); x.rotation.y = Math.atan2(T.tx[k], T.tz[k]); x.name = 'ring'; world.add(x); } continue; }
    for (let i = Math.round((q.s - q.len / 2) / T.ds); i < Math.round((q.s + q.len / 2) / T.ds); i++) strip(T, i, q.d + q.w / 2, q.d - q.w / 2, 0.045, padC[((i % 2) + 2) % 2]);
  }
  for (const z of T.zones) { const row = lanes(T); for (let i = Math.ceil(z.s0 / T.ds); i * T.ds < z.s1; i++) { // 지대: 가속(줄무늬 + 화살표) · 감속(진흙) · 빙판
    const k = ((i % N) + N) % N; if (T.gap && T.gap[k]) continue;
    const d1 = Math.min(T.hl[k] - 1.2, z.d1), d0 = Math.max(1.2 - T.hr[k], z.d0), u = i * T.ds; if (d1 <= d0) continue;
    const zs = skinOf(T, u); if (!(zs && zs.zone === false)) { const n = Math.floor(u / (z.kind === 'boost' ? 2 : 5)) % 2; row.put('zone', i, n + '|' + d0 + '|' + d1, (p, q) => strip(T, p, d1, d0, 0.042, zoneC[z.kind][n], q)); } // (옷의 zone: false = 줄무늬 없이 화살표만. 물길처럼 바닥 그림이 대신 알려 줌)
    if (z.kind === 'boost' && Math.floor(u) % 6 === 0) { const m = (d0 + d1) / 2, w = Math.min(2.2, (d1 - d0) / 2 - 0.4), a = S3(T, i, m + w, 0.05), b = S3(T, i + 2, m, 0.05), c2 = S3(T, i, m - w, 0.05), wh = col('#fffbe8'); // 앞을 가리키는 흰 화살표 (ㅅ자)
      quad(a, S3(T, i, m + w - 0.6, 0.05), b, S3(T, i + 1, m, 0.05), wh); quad(S3(T, i, m - w + 0.6, 0.05), c2, S3(T, i + 1, m, 0.05), b, wh); }
  } row.end(); }
  // 지름길: 흙색 길. 본 코스와 겹치는 부분은 그리지 않음 (입구 쪽 조금만 겹쳐서 어디로 들어가는지 보이게)
  const mouths = []; // 지름길이 본 코스를 벗어나는 자리들 (입구 표지판을 세움)
  for (const L of T.links) {
    yield;
    // (본 코스와 위아래로 겹친 곳 — 다리 밑 · 다리 위 — 은 '본 코스 밖'으로 침: 만나는 게 아니라 따로 지나가는 길)
    const out = []; for (let i = 0; i < L.N; i++) { Track.locate(T, L.xs[i], L.zs[i], null, 0, o, atY(L.ys[i])); out.push(Math.abs(o.d) > sideOf(T, o) - 1 || !Track.sameLevel(T, o.s, L.ys[i])); } // (본 코스가 좁아진 곳에서는 그 좁은 폭 기준으로 이어 붙임)
    if (!L.rail && !L.dead && L.label) for (let i = 1; i < L.N; i++) if (out[i] && !out[i - 1]) { mouths.push([L, i]); if (L.mainLabel) break; } // (레일 · 막다른 길에는 이름표를 안 세움. 갈림길이 본 코스를 가로질러 다시 나오는 곳은 어귀가 아님)
    L.shown = out.map((v, i) => { for (let k = 0; k <= 22; k++) if (out[Math.min(L.N - 1, i + k)]) return true; for (let k = 1; k <= 8; k++) if (out[Math.max(0, i - k)]) return true; return v; }); // 입구 22m 앞부터 흙길을 겹쳐 그려서 어디로 들어가는지 보이게
    if (L.road) L.shown = out.map((v, i) => { // 갈림길(포장길): 길 가장자리가 본 코스 밖으로 나온 곳만 그림
      for (const sg of [1, -1]) { const hs = (sg > 0 ? L.hl : L.hr)[i]; Track.locate(T, L.xs[i] + L.nx[i] * sg * hs, L.zs[i] + L.nz[i] * sg * hs, null, 0, o, atY(L.ys[i])); if (Math.abs(o.d) > sideOf(T, o) - 1.2 || !Track.sameLevel(T, o.s, L.ys[i])) return true; }
      return v;
    });
  }
  for (const L of T.links) {
    if (L.rail) for (let i = 0; i < L.N - 1; i++) { // 레일 지름길: 노랑/검정 바닥 + 양쪽 흰 레일
      if (!(i & 15)) yield;
      const R3 = (j, d, up) => [L.xs[j] + L.nx[j] * d, L.ys[j] + up, L.zs[j] + L.nz[j] * d], rq = (d0, d1, u0, u1, color) => quad(R3(i, d0, u0), R3(i, d1, u1), R3(i + 1, d0, u0), R3(i + 1, d1, u1), color);
      rq(1.25, -1.25, 0.07, 0.07, railC[Math.floor(i * L.ds / 2) % 2]); rq(1.7, 1.25, 0.34, 0.34, white); rq(-1.25, -1.7, 0.34, 0.34, white); rq(1.7, 1.7, 0.34, 0, railC[1]); rq(-1.7, -1.7, 0.34, 0, railC[1]);
    }
    if (L.rail) continue;
    // 높이는 차가 실제로 달리는 땅 높이(본 코스와 만나는 곳은 서서히 이어짐)를 그대로 씀. 길 안쪽 점에서 잼 (연석처럼 길 바로 밖에 그리는 것도 길 높이를 따르게)
    const drawn = (i) => i >= 0 && L.shown[i] && !(L.gap && L.gap[i]), hS = (j, sg) => (sg > 0 ? L.hl : L.hr)[Math.min(L.N - 1, j)], found = new Map(); // drawn: i ~ i + 1번 점 사이에 바닥을 그리는지 (끊긴 곳은 바닥 없음). found: 한 번 잰 자리 (땅 높이 재기가 오래 걸림)
    const G3 = (k, d, up) => { const id = k + ':' + d; let q = found.get(id); if (!q) { const di = Math.max(-(L.hr[k] - 0.05), Math.min(L.hl[k] - 0.05, d)); found.set(id, q = [L.xs[k] + L.nx[k] * d, Track.groundAt(T, L.xs[k] + L.nx[k] * di, L.zs[k] + L.nz[k] * di, null, o, L.ys[k]), L.zs[k] + L.nz[k] * d]); } return [q[0], q[1] + up, q[2]]; };
    const none = [NaN, NaN, NaN], seen = (f) => (i) => (drawn(i) || drawn(i - 1) ? G3(i, f(i), 0) : none); // (바닥을 안 그리는 곳은 벽 자리만 봄)
    yield* fold(L, [(i) => P3(L, i, 0, 0), (i) => P3(L, i, L.hl[i] + 0.6, 0), (i) => P3(L, i, -L.hr[i] - 0.6, 0), seen(() => 0), seen((i) => L.hl[i]), seen((i) => -L.hr[i]), seen((i) => L.hl[i] - 1.65), seen((i) => 1.65 - L.hr[i])], (i) => drawn(i) !== drawn(i - 1));
    const lane = lanes(L), Gd = (j, d, up) => along(L, j, (k) => G3(k, d, up)), Ge = (j, sg, e, up) => along(L, j, (k) => G3(k, sg * (hS(k, sg) - e), up)); // 가운데에서 d만큼 옆 · 가장자리에서 e만큼 안쪽 (길 끝이 본 코스에 붙으며 좁아지는 곳: 실제 벽과 같은 폭으로 그림)
    for (let i = 0; i < L.N - 1; i++) {
    if (!(i & 15)) yield;
    if (!drawn(i)) continue;
    const s = i * L.ds, lstrip = (p, q, d0, d1, up, color) => quad(Gd(p, d0, up), Gd(p, d1, up), Gd(q, d0, up), Gd(q, d1, up), color), edge = (k, sg, e0, e1, up, color) => lane.put(k + sg, i, color, (p, q) => quad(Ge(p, sg, e0, up), Ge(p, sg, e1, up), Ge(q, sg, e0, up), Ge(q, sg, e1, up), color)); // edge: 가장자리에서 e만큼 안쪽인 띠
    const f0 = L.parent >= 0 ? 0.026 : 0.035; // (갈림길에서 또 갈라지는 길은 살짝 낮게: 두 길이 겹친 바닥이 지글거리지 않게)
    const bq = bare(L, s); for (const q of bq ? T.pads : []) if (q.link === L && Math.abs(s - q.s) < q.len / 2) lstrip(i, i + 1, q.d + q.w / 2, q.d - q.w / 2, 0.055, padC[i % 2]);
    if (bq && !onRamp(L, s)) { if (bq.kind === 'in' && bq.tone) lane.put('fill', i, bq, (p, q) => fillQ(Ge(p, 1, -0.12, -0.035), Ge(p, -1, -0.12, -0.035), Ge(q, 1, -0.12, -0.035), Ge(q, -1, -0.12, -0.035), bq.tone)); if (bq.kind === 'road') lane.put('pave', i, bq, (p, q) => paveQ(Ge(p, 1, 0, 0.02), Ge(p, -1, 0, 0.02), Ge(q, 1, 0, 0.02), Ge(q, -1, 0, 0.02), 0, p * L.ds, q * L.ds, bq.tone));
      for (const z of L.zones) if (z.kind !== 'grass' && s >= z.s0 && s < z.s1) { const d1 = Math.min(hS(i, 1) - 0.2, z.d1), d0 = Math.max(0.2 - hS(i, -1), z.d0), c = zoneC[z.kind][z.kind === 'boost' ? Math.floor(s / 2) % 2 : 0]; if (d1 > d0) lane.put('zone' + L.zones.indexOf(z), i, c, (p, q) => lstrip(p, q, d1, d0, 0.05, c)); } continue; } // (풀밭 · 흙은 진짜 땅이 보여 주고, 진흙 · 얼음 · 가속만 덧그림)
    const skin = skinOf(L, s);
    if (skin && !onRamp(L, s)) { const v = shade(T.links.indexOf(L), s); lane.put('floor', i, skin.floor + v, (p, q) => tileRow(skin.floor, L, p, q, (j) => Ge(j, 1, 0, f0), (j) => Ge(j, -1, 0, f0), (j) => [hS(j, 1), -hS(j, -1)], v)); }
    else { const c = onRamp(L, s) ? rampAt(L, s) : (L.road ? road : dirt)[Math.floor(s / (L.road ? 6 : 4)) % 2]; lane.put('floor', i, c, (p, q) => quad(Ge(p, 1, 0, f0), Ge(p, -1, 0, f0), Ge(q, 1, 0, f0), Ge(q, -1, 0, f0), c)); }
    for (const q of T.pads) if (q.link === L && Math.abs(s - q.s) < q.len / 2) lstrip(i, i + 1, q.d + q.w / 2, q.d - q.w / 2, 0.055, padC[i % 2]); // 갈림길 · 흙길 지름길 위의 부스터 발판
    for (const z of L.zones) if (s >= z.s0 && s < z.s1 && !(land && skin && skin.zone === false)) { const d1 = Math.min(hS(i, 1) - 0.6, z.d1), d0 = Math.max(-(hS(i, -1) - 0.6), z.d0), n = Math.floor(s / (z.kind === 'boost' ? 2 : 5)) % 2; if (d1 > d0) lane.put('zone' + L.zones.indexOf(z), i, n + '|' + d0 + '|' + d1, (p, q) => lstrip(p, q, d1, d0, 0.05, zoneC[z.kind][n])); }
    if (!L.road) { edge('side', 1, 0.3, 0.6, 0.045, yellow); edge('side', -1, 0.6, 0.3, 0.045, yellow); continue; }
    for (const sg of [1, -1]) { // 갈림길의 연석: 본 코스 밖에 있는 쪽만
      const kx = L.xs[i] + L.nx[i] * sg * hS(i, sg), kz = L.zs[i] + L.nz[i] * sg * hS(i, sg);
      Track.locate(T, kx, kz, null, 0, o, atY(L.ys[i]));
      if (Math.abs(o.d) < sideOf(T, o) - 0.3 && Track.sameLevel(T, o.s, L.ys[i])) continue;
      let other = false; // 다른 갈림길 안에 들어가는 곳에도 연석을 안 그림 (길이 합쳐지는 곳)
      for (const M of T.links) if (M !== L) { Track.locate(M, kx, kz, null, 0, o); if (!o.end && Math.abs(o.d) < Track.halfAt(M, o) - 0.3) { other = true; break; } }
      if (other) continue;
      edge('kerb', sg, -Track.RIM, 1.0, 0.045, (skin ? skin.kerb : kerb)[Math.floor(s / 3) % 2]);
      edge('line', sg, 1.45, 1.65, 0.05, white);
    }
    }
    yield; lane.end();
  }
  for (const pl of T.plazas) { // 둥근 광장: 바닥(가운데로 모이는 무늬) + 가장자리 연석
    const SEG = 48, at = (k, rr, up) => [pl.x + Math.cos(k / SEG * 6.2832) * rr, pl.y + up, pl.z + Math.sin(k / SEG * 6.2832) * rr];
    for (let k = 0; k < SEG; k++) {
      for (let ring = 0; ring < 4; ring++) { const r0 = pl.r * ring / 4, r1 = pl.r * (ring + 1) / 4 - (ring === 3 ? 1.2 : 0); quad(at(k, r0, 0.004), at(k + 1, r0, 0.004), at(k, r1, 0.004), at(k + 1, r1, 0.004), road[(ring + (k >> 2)) % 2]); }
      quad(at(k, pl.r - 1.2, 0.006), at(k + 1, pl.r - 1.2, 0.006), at(k, pl.r + 0.3, 0.006), at(k + 1, pl.r + 0.3, 0.006), kerb[(k >> 1) % 2]);
    }
  }
  // 다각형 광장: 바닥(6m 바둑판: 달릴 때 땅이 지나가는 게 보이게) · 폭이 뚝 바뀌는 자리의 바닥 · 둘레 연석 · 섬 둘레 연석 · 섬 사이 갈래의 화살표
  const gy = (x, z, y) => Track.groundAt(T, x, z, null, o, y);
  const ay = (A, x, z) => { if (!A.C) return A.y; const y = gy(x, z), v = Track.stripY(A, x, z); return Math.abs(v - y) > 2 ? v : y; }; // 광장 · 홈의 바닥 높이 (홈 끝이 옆을 지나는 다른 구간에 더 가까워도 그 길의 높이)
  // 다각형 둘레를 0.5m씩 나눠서, 다른 길 · 광장과 겹쳐 뚫려 있는 자리를 뺀 조각마다 f(변 번호, 시작 비율, 끝 비율, 둘레를 따라 잰 거리). 한 변에서 색(m미터마다 바뀜)이 같은 이웃 조각은 하나로 모아서 줌
  const rim = (A, m, f) => {
    let u = 0;
    for (let e = 0; e < A.n; e++) {
      const p = A.pts[e], q = A.pts[(e + 1) % A.n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), u0 = u; u += l;
      if (A.skip && A.skip[e]) continue;
      const n = Math.max(1, Math.round(l / 0.5)); let k0 = -1, c0 = 0; const flush = (k) => { if (k0 >= 0) f(e, k0 / n, k / n, u0 + l * (k0 + 0.5) / n); k0 = -1; };
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; if (openAt(A, x, z)) { flush(k); continue; }
        const c = Math.floor((u0 + l * t) / m); if (A.C || c !== c0) flush(k); if (k0 < 0) { k0 = k; c0 = c; } } // (A.C = 길 높이를 따르는 홈: 0.5m 그대로)
      flush(n);
    }
  };
  const openAt = (A, x, z) => {
    const y = ay(A, x, z);
    Track.locate(T, x, z, null, 0, o, y); if (Math.abs(o.d) < Track.halfAt(T, o) - 0.1 && Track.sameLevel(T, o.s, y)) return true;
    for (const L of T.links) if (!L.rail) { Track.locate(L, x, z, null, 0, o); if (!o.end && Math.abs(o.d) < Track.halfAt(L, o) - 0.1 && Track.sameLevel(L, o.s, y)) return true; }
    for (const pl of T.plazas) if (Math.abs(pl.y - y) <= Track.LAYER && Math.hypot(x - pl.x, z - pl.z) < pl.r - 0.1) return true;
    return T.areas.some((B) => B !== A && (B.C || A.C || Math.abs(B.y - y) <= Track.LAYER) && Track.nearPoly(B, x, z, 0) && Track.polyDist(B, x, z, pdO) < -0.05);
  };
  const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const tiles = (pts, y, up, colors, P = pos, K = cols) => { // 다각형을 6m 바둑판 칸으로 잘라 그림
    if (typeof colors === 'string' && !town.FLOORS[colors]) colors = road; // (그림이 없으면 보통 길바닥)
    const v = pts.map((p) => new THREE.Vector2(p[0], p[1]));
    for (const f of THREE.ShapeUtils.triangulateShape(v, [])) {
      const t = f.map((k) => pts[k]), a0 = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / 6), a1 = Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / 6), b0 = Math.floor(Math.min(t[0][1], t[1][1], t[2][1]) / 6), b1 = Math.floor(Math.max(t[0][1], t[1][1], t[2][1]) / 6);
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
        let g = t; for (const [ax, lim, sg] of [[0, a * 6, 1], [0, a * 6 + 6, -1], [1, b * 6, 1], [1, b * 6 + 6, -1]]) { const n = []; for (let i = 0; i < g.length; i++) { const p = g[i], q = g[(i + 1) % g.length], dp = (p[ax] - lim) * sg, dq = (q[ax] - lim) * sg; if (dp >= 0) n.push(p); if (dp >= 0 !== dq >= 0) n.push(lerp2(p, q, dp / (dp - dq))); } g = n; if (g.length < 3) break; }
        const c0 = colors[((a + b) % 2 + 2) % 2]; if (typeof colors === 'string') { for (let i = 1; i + 1 < g.length; i++) { const v = [g[0], g[i], g[i + 1]].map((q) => [q[0], y + up, q[1]]), f = floors[colors] || (floors[colors] = { p: [], u: [], c: [], def: town.FLOORS[colors] }); for (const q of v) { f.p.push(...q); f.u.push(0.5 - q[0] / f.def.w, q[2] / f.def.l); f.c.push(1, 1, 1); } } continue; }
        for (let i = 1; i + 1 < g.length; i++) for (const q of [g[0], g[i], g[i + 1]]) { P.push(q[0], y + up, q[1]); K.push(c0.r, c0.g, c0.b); }
      }
    }
  };
  for (const A of T.areas) {
    yield; if (A.bare && BE) continue; // (걷어낸 광장: 원본 바닥 그대로)
    if (A.C && bare(A.C, A.strip[0][0] + 0.1)) continue;
    if (!A.C) tiles(A.pts, A.y, 0.004, skinFor(A) ? skinFor(A).floor : road);
    else { // 폭이 뚝 바뀌는 자리: 적은 폭 그대로의 바닥
      const C = A.C, at = (s, d) => { const u = s / C.ds, i = Math.floor(u + 1e-9), t = u - i, a = S3(C, i, d, 0), b = S3(C, i + 1, d, 0); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + (C === T ? 0.006 : 0.03), a[2] + (b[2] - a[2]) * t]; };
      for (let k = 0; k + 1 < A.strip.length; k++) { const a = A.strip[k], b = A.strip[k + 1], sk = skinOf(C, a[0] + 0.1); if (b[0] - a[0] > 0.01 && sk) { tile4(sk.floor, at(a[0], a[1]), at(a[0], -a[2]), at(b[0], b[1]), at(b[0], -b[2]), a[1], -a[2], b[1], -b[2], a[0], b[0]); continue; }
        if (b[0] - a[0] > 0.01) quad(at(a[0], a[1]), at(a[0], -a[2]), at(b[0], b[1]), at(b[0], -b[2]), C === T || C.road ? road[Math.floor(a[0] / 6) & 1] : dirt[Math.floor(a[0] / 4) & 1]); }
    }
    const sk = A.C ? skinOf(A.C, A.strip[0][0] + 0.1) : skinFor(A), kerbA = sk ? sk.kerb : kerb, inn = Track.polyOffset(A, -1.2), out = Track.polyOffset(A, 0.3);
    rim(A, 3, (e, f0, f1, u) => { const n = (e + 1) % A.n, a = lerp2(out[e], out[n], f0), b = lerp2(out[e], out[n], f1), c = lerp2(inn[e], inn[n], f0), d = lerp2(inn[e], inn[n], f1), y = ay(A, (c[0] + d[0]) / 2, (c[1] + d[1]) / 2);
      quad([a[0], y + 0.045, a[1]], [b[0], y + 0.045, b[1]], [c[0], y + 0.045, c[1]], [d[0], y + 0.045, d[1]], kerbA[Math.floor(u / 3) % 2]); });
  }
  for (const A of T.islands) { const a = Track.polyOffset(A, 0), b = Track.polyOffset(A, 0.9);
    for (let e = 0; e < A.n; e++) { const n = (e + 1) % A.n, l = Math.hypot(a[n][0] - a[e][0], a[n][1] - a[e][1]), m = Math.max(1, Math.round(l / 1.5)); for (let k = 0; k < m; k++) { const p = [lerp2(b[e], b[n], k / m), lerp2(b[e], b[n], (k + 1) / m), lerp2(a[e], a[n], k / m), lerp2(a[e], a[n], (k + 1) / m)]; quad(...p.map((q) => [q[0], A.y + 0.05, q[1]]), (skinFor(A) ? skinFor(A).kerb : kerb)[k % 2]); } } }
  yield* Track.routeSteps(T); // (T.routes는 처음 읽을 때 계산함: 오래 걸려서 여기서 나눠서 해 둠)
  { const put = [], ar = col('#ffe9a3'); // 섬 사이로 난 갈래마다 노란 화살표 (어디로 갈 수 있는지 보이게)
    for (const G of T.routes) for (const R of G.list) for (let i = 16; i < R.N - 12; i += 11) {
      const C = G.k < 0 ? T : T.links[G.k], x = R.xs[i], z = R.zs[i]; if (put.some((q) => Math.hypot(q[0] - x, q[1] - z) < 8)) continue; put.push([x, z]);
      Track.locate(C, x, z, C.open ? null : ((Math.round((G.sA + (G.sB - G.sA) * i / R.N) / C.ds) % N) + N) % N, 40, o); // 이 갈래가 놓인 층의 높이 (층층이 겹친 코스에서 아래층 길에 그려지지 않게)
      const y0 = Track.yAt(C, o.s), y = gy(x, z, y0) + 0.05, at = (f, d) => { const X = x + R.tx[i] * f + R.nx[i] * d, Z = z + R.tz[i] * f + R.nz[i] * d; return [X, T.ledge ? gy(X, Z, y0) + 0.05 : y, Z]; };
      for (const sg of [1, -1]) quad(at(1.6, 0), at(0.5, 0), at(0, sg * 1.5), at(-1.1, sg * 1.5), ar);
    } }
  yield; yield* addCut('road', roadMat(), { position: [pos, 3], color: [cols, 3] });
  if (pave.p.length) { const tex = canvasTex(512, 512, BE.PAVE); tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); yield* addCut('road', new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide }), { position: [pave.p, 3], uv: [pave.u, 2], color: [pave.c, 3] }); }
  if (plank.p.length) { const tex = canvasTex(512, 512, BE.PLANK); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); yield* addCut('road', new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide }), { position: [plank.p, 3], uv: [plank.u, 2], color: [plank.c, 3] }); }
  for (const k in fills) { const tex = canvasTex(512, 512, BE.FLOOR[k].draw); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); yield* addCut('road', new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }), { position: [fills[k].p, 3], uv: [fills[k].u, 2] }); }
  flows = [];
  for (const k in floors) { // 구역마다 다른 바닥 그림
    yield;
    const f = floors[k], fp = (lite && th.liteFloor) || 512, tex = canvasTex(fp, fp, (c) => { if (fp !== 512) c.scale(fp / 512, fp / 512); f.def.draw(c, 512, 512); }); // (theme.liteFloor: 바닥 그림이 많은 코스는 가벼운 그래픽에서 작게 그림)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = Math.min(2, renderer.capabilities.getMaxAnisotropy()); // (길바닥이 화면의 절반이라 폰에는 2면 충분)
    if (f.def.flow) flows.push({ tex, k: f.def.flow / f.def.l }); // 흐르는 바닥(물길): 1초에 flow m씩 앞으로
    yield* addCut('road', new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide }), { position: [f.p, 3], uv: [f.u, 2], color: [f.c, 3] });
  }

  const DECK = 0.9, L_shown = (L, i) => L.shown[i] && !(L.gap && L.gap[i]); // 떠 있는 길(ledge)의 길판 두께
  // 벽: 파랑/흰색 판이 번갈아. 다른 길(지름길 입구)과 겹치는 자리는 비워 둠. 높은 곳은 바깥에 옹벽을 세워 길 아래를 가림
  const wp = [], wc = [], WH = 1.1, wall = pair(th.wall, '#2f6fe0', '#f4f4f4'), top = pair(th.wallTop, '#2658b5', '#cfd3dc'), bank = pair(th.bank, '#8d94a3', '#9aa1b0');
  // (x, z)가 같은 층의 다른 길 안인지. y: 그 자리의 내 길 높이 (위아래로 겹친 길은 '다른 길 안'이 아님 → 다리 위 · 다리 밑 모두 벽이 그대로 있음)
  const inOther = (C, x, z, y) => {
    if (C === T) { for (const L of T.links) { if (L.rail && L.door) continue; /* 문이 있는 레일: 벽이 그대로 서 있음(줄무늬 문턱) */ Track.locate(L, x, z, null, 0, o); if (!o.end && Math.abs(o.d) < Track.halfAt(L, o) - 0.3 && Track.sameLevel(L, o.s, y)) return true; } return false; }
    Track.locate(T, x, z, null, 0, o, atY(y)); if (Math.abs(o.d) < Track.halfAt(T, o) - 0.3 && Track.sameLevel(T, o.s, y)) return true;
    // 갈림길에서 또 갈라지는 길(막다른 방 등): 두 갈림길이 겹치는 자리에도 벽을 안 세움. (안 그러면 어귀를 가로질러 벽이 그려지는데 차는 그냥 지나감)
    for (const L of T.links) if (L !== C && !L.rail) { Track.locate(L, x, z, null, 0, o); if (!o.end && Math.abs(o.d) < Track.halfAt(L, o) - 0.3 && Track.sameLevel(L, o.s, y)) return true; }
    return false;
  };
  // (x, z) 아래로 다른 길이 지나가는지 (다리): 그런 곳은 옹벽 대신 얇은 다리 옆판만 그려서 밑이 뚫려 보이게 함
  const overRoad = (C, x, z, y) => {
    for (const M of [T, ...T.links]) { if (M === C) continue; Track.locate(M, x, z, null, 0, o); if (!o.end && Math.abs(o.d) < M.half + 0.7 && Track.yAt(M, o.s) < y - Track.LAYER) return true; }
    return false;
  };
  const selfOver = (i) => { if (!T.lv) return false; for (let k = -3; k <= 3; k++) if (T.lv[((i + k) % N + N) % N] & 1) return true; return false; }; // 본 코스의 이 자리 밑으로 본 코스의 다른 구간이 지나감
  // 레일의 문: 문이 있는 레일(door)이 본 코스의 벽을 지나는 자리. 벽은 그대로 막고(레일을 탄 차만 지나감) 노랑/검정 줄무늬로 칠해 문턱임을 알림. 문틀은 아래에서 세움
  const doorC = [col('#ffd23a'), col('#20222b')], doorHits = [], od = {};
  const doorOf = (x, z, y) => {
    for (const L of T.links) if (L.rail && L.door) { Track.locate(L, x, z, null, 0, od); if (!od.end && Math.abs(od.d) < L.half + 0.7 && Math.abs(L.ys[od.i] - y) < 2) { doorHits.push({ L, s: od.s }); return true; } }
    return false;
  };
  const nearRail = (x, z, gap) => { for (const L of T.links) if (L.rail && L.door) { Track.locate(L, x, z, null, 0, od); if (!od.end && Math.abs(od.d) < L.half + gap) return true; } return false; };
  const bars = new Map([T, ...T.links].map((C) => [C, new Uint8Array(C.N)])); // 벽이 그려진 자리 (1 = 왼쪽, 2 = 오른쪽): 벽 위에 붙이는 화살표 판이 씀
  const up = (q, h) => [q[0], q[1] + h, q[2]];
  // 벽 바깥의 옹벽: A = 길 높이의 바깥 점들(곧게 늘어섬), 위는 벽 윗면까지 · 아래는 땅까지. 땅 모양이 있는 코스는 점마다 땅에 맞춘 높이를 재서, 곧게 이어도 40cm 안에 드는 데까지만 한 장으로 (땅속으로 1.2m 묻혀 있어서 그만큼은 안 드러남)
  const skirt = (A, color) => {
    if (!land) A = [A[0], A[A.length - 1]];
    const F = A.map((q) => (land ? land.foot(q) : -0.1)), off = (i, j) => { for (let k = i + 1; k < j; k++) if (Math.abs(F[i] + (F[j] - F[i]) * (k - i) / (j - i) - F[k]) > 0.4) return true; return false; };
    for (let i = 0, j; i < A.length - 1; i = j) { j = A.length - 1; while (off(i, j)) j--; quad([A[i][0], F[i], A[i][2]], [A[j][0], F[j], A[j][2]], up(A[i], WH), up(A[j], WH), color, wp, wc); }
  };
  // 걷어낸 구간의 끝: 진짜 벽('-')이면 아무것도 안 세우고, 아니면 연석 · 가드레일 같은 실제 물건 (campus.js EDGE). P(m, e, h) = 가장자리를 따라 m칸째, 밖으로 e m, 위로 h m
  const eb = {}, ebOf = (k) => eb[k] || (eb[k] = { p: [], u: [], c: [] }), eC = {}, eQ = (tx, a, b, c, d, color, uv) => { const k = eC[color] || (eC[color] = col(color)); if (!tx) return quad(a, b, c, d, k, wp, wc); const B = ebOf(tx); [a, b, c, b, d, c].forEach((q, n) => { B.p.push(q[0], q[1], q[2]); B.u.push(...uv[[0, 1, 2, 1, 3, 2][n]]); B.c.push(k.r, k.g, k.b); }); };
  const hollow = (th.campus && th.campus.open) || []; // '-'라고 적었지만 실제로는 문 · 복도라 비어 있는 칸 [길번호 + 쪽 · 'a'광장번호, 처음, 끝]: 안 보이는 벽이 되지 않게 안내 줄을 세움 (tools/campus/open.js가 찾아 줌)
  const edgeAt = (kind, a, b, id, u) => { if (kind === '-' && hollow.some((q) => q[0] === id && u >= q[1] && u <= q[2])) kind = 'rope'; guides.push([a[0], a[2], b[0], b[2], Math.max(a[1], b[1]), kind === '-', id, u]); return kind; }; // 이 칸에 세울 것 (안내선도 한 칸 적어 둠)
  const edgeUp = (kind, P, i, L) => { if (kind !== '-') (BE.EDGE[kind] || BE.EDGE.curb)(P, i, eQ, L); };
  const walls = function* (C) {
    const n = C.open ? C.N - 1 : C.N, bar = bars.get(C), lane = lanes(C), runs = {};
    const edgeRun = (r) => { if (r) edgeUp(r.kind, (m, e, h) => { const a = r.E(r.i, e, h), b = r.E(r.j, e, h), f = m / (r.j - r.i); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }, r.i, r.j - r.i); };
    for (let i = 0; i < n; i++) for (const sg of [1, -1]) {
      if (!(i & 15) && sg > 0) yield;
      if (C === T && (Track.hidden(T, i * T.ds) || (T.rail && T.rail[i]) || (T.belt && T.belt[i]))) continue; // (레일 · 컨베이어 구간에는 벽이 없음)
      if (C.gap && C.gap[i] && T.ledge) continue; // (떠 있는 길이 끊긴 곳: 벽도 없음)
      if (C.cl && (C.cl[i] & (sg > 0 ? 1 : 2))) continue; // 낭떠러지: 벽 대신 절벽 면 (아래 cliffMesh)
      const HW = sg > 0 ? C.hl : C.hr, hA = HW[i], hB = HW[C === T ? (i + 1) % N : Math.min(C.N - 1, i + 1)]; // (갈림길 끝의 좁아지는 폭도 그대로 따라감)
      const a = P3(C, i, sg * (hA + 0.05), 0), b = P3(C, i + 1, sg * (hB + 0.05), 0);
      if (inOther(C, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2)) continue;
      if (inPl((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, T.areas.length ? 0.03 : 0.4, (a[1] + b[1]) / 2)) continue; // 둥근 마당 · 다각형 광장 안에는 길 벽이 없음
      if (C === T && hasX && inCross(i, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 0.3)) continue; // 네거리 안: 가로지르는 길 위에는 벽을 안 세움 (내가 달리는 쪽에만 빛 울타리를 보여 줌)
      bar[i] |= sg > 0 ? 1 : 2;
      const bq = bare(C, i * C.ds); if (bq) { const E = (k, e, h) => E3(C, k, sg, -e, h), p = E(i, 0, 0), q = E(i + 1, 0, 0), kind = edgeAt(sg > 0 ? bq.l : bq.r, p, q, (C === T ? -1 : T.links.indexOf(C)) + (sg > 0 ? 'L' : 'R'), i), r = runs[sg];
        if (r && r.kind === kind && r.bq === bq && r.j === i && i - r.i < 12 && r.pts.every((u, n) => { const f = n / r.pts.length; return n === 0 || Math.max(...[0, 1, 2].map((e) => Math.abs(r.pts[0][e] + (q[e] - r.pts[0][e]) * f - u[e]))) < 0.03; })) { r.j = i + 1; r.pts.push(q); } else { edgeRun(r); runs[sg] = { i, j: i + 1, kind, bq, E, pts: [p, q] }; } continue; } // 곧은 데는(3cm 안) 12칸까지 한 장으로
      const a2 = P3(C, i, sg * (hA + 0.6), 0), b2 = P3(C, i + 1, sg * (hB + 0.6), 0), k = Math.floor(i * C.ds / 4) % 2, sk = skinOf(C, i * C.ds), wallC = sk ? sk.wall : wall, topC = sk ? sk.top : top, bankC = sk ? sk.bank : bank;
      if (C === T && T.hasRoll && (T.wp[i] || T.wp[(i + 1) % N])) { // 말린 길의 벽: 면에 수직으로 세움
        const aT = P3(C, i, sg * (hA + 0.05), WH), bT = P3(C, i + 1, sg * (hB + 0.05), WH), a2T = P3(C, i, sg * (hA + 0.6), WH), b2T = P3(C, i + 1, sg * (hB + 0.6), WH);
        quad(a, b, aT, bT, wall[k], wp, wc); quad(aT, bT, a2T, b2T, top[k], wp, wc); quad(a2, b2, a2T, b2T, bank[k], wp, wc);
        continue;
      }
      const dr = C === T && doorOf((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2);
      // (같은 색이 이어지는 칸은 한 장으로: lanes. 안쪽 면은 가장자리에서 5cm, 바깥 면은 60cm 밖)
      const row = (id, color, e0, h0, e1) => lane.put(id + sg, i, color, (p, q) => quad(E3(C, p, sg, e0, h0), E3(C, q, sg, e0, h0), E3(C, p, sg, e1, WH), E3(C, q, sg, e1, WH), color, wp, wc)), bc = bankC[k];
      row('in', dr ? doorC[i % 2] : wallC[k], -0.05, 0, -0.05); row('top', dr ? doorC[(i + 1) % 2] : topC[k], -0.05, WH, -0.6);
      if (T.ledge && Math.min(a[1], b[1]) > 2.5 && (!land || land.slim || (sk && sk.thin))) row('deck', bc, -0.6, -DECK, -0.6); // 떠 있는 길: 길판 두께만큼만
      else if (T.layered && ((C === T && selfOver(i)) || overRoad(C, (a2[0] + b2[0]) / 2, (a2[2] + b2[2]) / 2, (a[1] + b[1]) / 2))) row('bridge', bc, -0.6, -0.8, -0.6); // 다리 옆판
      else if (a[1] > 0.06 || b[1] > 0.06) lane.put('bank' + sg, i, bc, (p, q) => skirt(Array.from({ length: q - p + 1 }, (_, k) => E3(C, p + k, sg, -0.6, 0)), bc));
    }
    lane.end(); edgeRun(runs[1]); edgeRun(runs[-1]);
  };
  yield* walls(T); for (const L of T.links) if (!L.rail) yield* walls(L);
  if (T.ledge) for (const C of [T, ...T.links]) { // 떠 있는 길의 밑면 (아래층에서 올려다보면 천장). 4m마다 색이 번갈아 바뀌는 들보 무늬
    const n = C.open ? C.N - 1 : C.N, on = (i) => i < n && !bare(C, i * C.ds) && !(C === T ? Track.hidden(T, i * T.ds) || (T.gap && T.gap[i]) : !L_shown(C, i)); // 길바닥이 그려진 1m 칸
    const e = (k, d) => { const q = S3(C, k, d, 0); return [q[0], S3(C, k, 0, 0)[1] - DECK, q[2]]; }, W = (k, sg) => sg * ((sg > 0 ? C.hl : C.hr)[k % C.N] + 0.6);
    const free = (k, d) => { const q = e(k, d); Track.locate(T, q[0], q[2], null, 0, o, q[1]); return Math.abs(o.d) >= sideOf(T, o) || Math.abs(Track.yAt(T, o.s) - q[1]) >= 1.6; }, memo = [];
    const span = (k) => memo[k] || (memo[k] = (() => { const l = W(k, 1), r = W(k, -1); if (C === T) return [l, r, 1]; const fl = free(k, l), fr = free(k, r); if (fl && fr) return [l, r, 1]; if (!fl && !fr) return [0, 0, 0]; // 본 길과 만나는 자리: 갈림길의 밑면이 본 길 위로 올라오지 않게, 본 길 밖으로 나온 쪽만 [왼 끝, 오른 끝, 1이면 통째]
      let p = fl ? l : r, q = fl ? r : l; for (let n = 0; n < 5; n++) { const m = (p + q) / 2; if (free(k, m)) p = m; else q = m; } return fl ? [l, p, 0] : [p, r, 0]; })());
    const bent = (i) => [1, -1].some((sg) => { const a = e(i, W(i, sg)), b = e(i + 1, W(i + 1, sg)), c = e(i + 2, W(i + 2, sg)); return Math.hypot(b[0] - (a[0] + c[0]) / 2, b[1] - (a[1] + c[1]) / 2, b[2] - (a[2] + c[2]) / 2) > 0.06; }); // 2m 안에서 꺾임 (점프대 끝처럼)
    for (let i = 0, j; i < n; i = j) {
      if (!(i & 15)) yield;
      j = i + 1; if (!on(i) || C.ys[i] < 2.5) continue;
      if (span(i)[2]) { while ((j & 3) && on(j) && !creased(C, j) && span(j + 1)[2]) j++; if (j === i + 1 && !(i & 1) && on(j) && !bent(i) && span(i + 2)[2]) j = i + 2; } // (곧은 곳은 색이 바뀌는 4m까지 한 장. 끊긴 곳의 끝 · 꺾인 곳 · 본 길과 만나는 곳만 길바닥처럼 1m로 나눔)
      const A = span(i), Z = span(j); if (A[0] === A[1] || Z[0] === Z[1]) continue;
      const sk = skinOf(C, i * C.ds), bc = (sk ? sk.bank : bank)[(i >> 2) & 1]; quad(e(i, A[0]), e(i, A[1]), e(j, Z[0]), e(j, Z[1]), bc.clone().multiplyScalar(0.72), wp, wc);
    }
  }
  for (const pl of T.plazas) { // 광장 둘레의 벽: 길이 드나드는 자리는 비워 둠
    const SEG = 72, at = (k, rr) => [pl.x + Math.cos(k / SEG * 6.2832) * rr, pl.y, pl.z + Math.sin(k / SEG * 6.2832) * rr];
    for (let k = 0; k < SEG; k++) {
      const a = at(k, pl.r + 0.05), b = at(k + 1, pl.r + 0.05), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
      Track.locate(T, mx, mz, null, 0, o); let open = Math.abs(o.d) < sideOf(T, o) - 0.2 && Math.abs(Track.yAt(T, o.s) - pl.y) < Track.LAYER;
      for (const L of T.links) if (!open && !L.rail) { Track.locate(L, mx, mz, null, 0, o); if (!o.end && Math.abs(o.d) < Track.halfAt(L, o) - 0.2) open = true; }
      if (open) continue;
      const a2 = at(k, pl.r + 0.6), b2 = at(k + 1, pl.r + 0.6);
      quad(a, b, up(a, WH), up(b, WH), wall[(k >> 1) % 2], wp, wc); quad(up(a, WH), up(b, WH), up(a2, WH), up(b2, WH), top[(k >> 1) % 2], wp, wc);
      if (pl.y > 0.06) quad([a2[0], land ? land.foot(a2) : -0.1, a2[2]], [b2[0], land ? land.foot(b2) : -0.1, b2[2]], up(a2, WH), up(b2, WH), bank[(k >> 1) % 2], wp, wc);
    }
  }
  for (const A of T.areas) { // 다각형 광장 둘레의 벽 (길이 드나드는 자리는 비워 둠)
    yield;
    const bA = A.C ? bare(A.C, A.strip[0][0] + 0.1) : A.bare && BE ? { l: A.edge || (A.bare === 'in' ? '-' : 'curb') } : null; if (bA) { let n0 = 0; rim(A, 1, (e, f0, f1) => { const n = (e + 1) % A.n; const P = (m, d, h) => { const O = Track.polyOffset(A, d), q = lerp2(O[e], O[n], f0 + (f1 - f0) * m); return [q[0], ay(A, q[0], q[1]) + h, q[1]]; }; edgeUp(edgeAt(bA.l, P(0, 0, 0), P(1, 0, 0), 'a' + T.areas.indexOf(A), n0), P, n0++, 1); }); continue; }
    const p0 = Track.polyOffset(A, 0.05), p1 = Track.polyOffset(A, 0.6), sk = A.C ? skinOf(A.C, A.strip[0][0] + 0.1) : skinFor(A), wallA = sk ? sk.wall : wall, topA = sk ? sk.top : top, bankA = sk ? sk.bank : bank;
    rim(A, 4, (e, f0, f1, u) => {
      const n = (e + 1) % A.n, a = lerp2(p0[e], p0[n], f0), b = lerp2(p0[e], p0[n], f1), a2 = lerp2(p1[e], p1[n], f0), b2 = lerp2(p1[e], p1[n], f1), k = Math.floor(u / 4) % 2;
      const ya = ay(A, a[0], a[1]), yb = ay(A, b[0], b[1]), v = (p, y) => [p[0], y, p[1]];
      quad(v(a, ya), v(b, yb), v(a, ya + WH), v(b, yb + WH), wallA[k], wp, wc); quad(v(a, ya + WH), v(b, yb + WH), v(a2, ya + WH), v(b2, yb + WH), topA[k], wp, wc);
      if (ya > 0.06 || yb > 0.06) { const m = Math.max(1, Math.round(Math.hypot(b2[0] - a2[0], b2[1] - a2[1]) / 0.6)); skirt(Array.from({ length: m + 1 }, (_, q) => v(lerp2(a2, b2, q / m), ya + (yb - ya) * q / m)), bankA[k]); }
    });
  }
  // 광장과 길이 나란히 살짝만 겹친 자리(차 폭보다 좁게): 차 한 대가 걸쳐 설 수 없어 넘어가지 못하는데 둘 다 '열린 곳'이라 벽이 안 그려짐 → 겹친 띠 한가운데에 얇은 칸막이를 그림 (안 보이는 벽이 되지 않게)
  { const w1 = Kart.P.R, into = (A, x, z) => { const y = A.y; let m = -1e9; for (let k = T.areas.indexOf(A) + 1; k < T.areas.length; k++) { const B = T.areas[k]; if (!B.C && Math.abs(B.y - y) <= Track.LAYER && Track.nearPoly(B, x, z, 0)) m = Math.max(m, -Track.polyDist(B, x, z, pdO)); } for (const C of [T, ...T.links]) { if (C.rail) continue; Track.locate(C, x, z, null, 0, o); if (!o.end && Track.sameLevel(C, o.s, y)) m = Math.max(m, Track.halfAt(C, o) - Math.abs(o.d)); } return m; }; // 다른 길 · 광장 안으로 들어온 깊이
    for (const A of T.areas) { if (A.C) continue; yield; const sk = skinFor(A), wallA = sk ? sk.wall : wall, topA = sk ? sk.top : top; let u = 0;
      for (let e = 0; e < A.n; e++) { const p = A.pts[e], q = A.pts[(e + 1) % A.n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(l / 1)); let nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l; if (Track.polyDist(A, (p[0] + q[0]) / 2 + nx * 0.2, (p[1] + q[1]) / 2 + nz * 0.2, pdO) > 0) { nx = -nx; nz = -nz; }
        const see = []; for (let k = 0; k <= n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, z = p[1] + (q[1] - p[1]) * k / n, m = into(A, x, z), m2 = m > 0 ? into(A, x + nx * w1, z + nz * w1) : 0; see.push(m > 0 && m2 < w1 * 0.8 && m - m2 > w1 * 0.38 && !T.areas.some((B) => B !== A && Track.nearPoly(B, x, z, 0) && Track.polyDist(B, x, z, pdO) < -w1) ? m / 2 : null); }
        for (let k = 0; k < n; k++) { if (see[k] === null || see[k + 1] === null) continue; const P = (j, d, h) => [p[0] + (q[0] - p[0]) * j / n + nx * (see[j] + d), A.y + h, p[1] + (q[1] - p[1]) * j / n + nz * (see[j] + d)], c = Math.floor((u + l * k / n) / 4) % 2;
          for (const d of [0.15, -0.15]) quad(P(k, d, 0), P(k + 1, d, 0), P(k, d, WH), P(k + 1, d, WH), wallA[c], wp, wc); quad(P(k, 0.15, WH), P(k + 1, 0.15, WH), P(k, -0.15, WH), P(k + 1, -0.15, WH), topA[c], wp, wc); }
        u += l; } } }
  if (T.islands.length) { // 섬: 벽으로 두른 덩어리. 낮은 섬은 윗면이 잔디, 높은 섬(2m 넘게)은 돌. 따로 한 덩어리(안쪽 면은 안 그림: 카메라가 섬 안에 들어가도 앞이 보이게)
    const ip = [], ic = [];
    for (const A of T.islands) {
      const sk = skinFor(A), grassC = (sk && sk.grass) || (skinA && th.islandTop ? pair(th.islandTop) : pair(th.ground, GRASS, '#6ab85c')), wall = sk ? sk.wall : pair(th.wall, '#2f6fe0', '#f4f4f4'), top = sk ? sk.top : pair(th.wallTop, '#2658b5', '#cfd3dc'), rock = sk && A.skin ? sk.bank : bank;
      const P = A.sg > 0 ? A.pts : A.pts.slice().reverse(), y0 = A.y - 0.1, y1 = A.y + A.look, tall = A.look > 2, B2 = Track.poly(P), inn = Track.polyOffset(B2, -0.55);
      for (let e = 0; e < B2.n; e++) {
        const p = B2.pts[e], q = B2.pts[(e + 1) % B2.n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(l / 4));
        for (let k = 0; k < m; k++) { const a = lerp2(p, q, k / m), b = lerp2(p, q, (k + 1) / m), c = lerp2(inn[e], inn[(e + 1) % B2.n], k / m), d = lerp2(inn[e], inn[(e + 1) % B2.n], (k + 1) / m), v = (r, y) => [r[0], y, r[1]];
          const f = (r0, r1, r2, r3, color) => quad(r0, r1, r2, r3, color, ip, ic);
          if (tall) { f(v(a, y0), v(a, A.y + WH), v(b, y0), v(b, A.y + WH), wall[k % 2]); f(v(a, A.y + WH), v(a, y1), v(b, A.y + WH), v(b, y1), rock[k % 2]); } else f(v(a, y0), v(a, y1), v(b, y0), v(b, y1), wall[k % 2]);
          f(v(a, y1), v(c, y1), v(b, y1), v(d, y1), top[k % 2]); }
      }
      const g0 = ip.length; tiles(P, y1, 0.012, tall ? rock : grassC, ip, ic);
      for (let q = g0; q < ip.length; q += 9) { const ux = ip[q + 3] - ip[q], uz = ip[q + 5] - ip[q + 2], vx = ip[q + 6] - ip[q], vz = ip[q + 8] - ip[q + 2]; if (uz * vx - ux * vz < 0) for (const k of [0, 1, 2]) { const t = ip[q + 3 + k]; ip[q + 3 + k] = ip[q + 6 + k]; ip[q + 6 + k] = t; } } // (윗면은 위를 보게)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ip, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(ic, 3));
    const im = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true })); im.name = 'islands'; world.add(im);
  }
  for (const L of T.links) if (L.dead) { // 막다른 길의 끝: 가로막는 벽
    const k = L.N - 1, a = P3(L, k, L.half + 0.6, 0), b = P3(L, k, -(L.half + 0.6), 0);
    for (let q = 0; q < 6; q++) { const f0 = q / 6, f1 = (q + 1) / 6, p0 = [a[0] + (b[0] - a[0]) * f0, a[1], a[2] + (b[2] - a[2]) * f0], p1 = [a[0] + (b[0] - a[0]) * f1, a[1], a[2] + (b[2] - a[2]) * f1]; quad(p0, p1, [p0[0], p0[1] + WH, p0[2]], [p1[0], p1[1] + WH, p1[2]], wall[q % 2], wp, wc); }
  }
  if (BE) { // 마감: 뚫은 자리의 문틀 · 천장 상자(theme.campus.trim)와, 트랙을 걷어낸 고가 길의 밑면(theme.campus.deck: [처음 s, 끝 s, 색]. 두께 0.75m + 8m마다 가로 보)
    const Q = (a, b, c, d, k) => { for (const q of [a, b, c, b, d, c]) { trim.p.push(q[0], q[1], q[2]); trim.c.push(k.r, k.g, k.b); } }, tone = (k) => { const v = BE.TRIM[k] ?? k; return typeof v === 'number' ? new THREE.Color(v, v, v * 0.97) : col(v); };
    for (const [k, y0, y1, ...v] of th.campus.trim || []) { const c = tone(k), P = [0, 1, 2, 3].map((i) => [v[i * 2], v[i * 2 + 1]]), at = (i, y) => [P[i & 3][0], y, P[i & 3][1]]; for (let i = 0; i < 4; i++) Q(at(i, y0), at(i + 1, y0), at(i, y1), at(i + 1, y1), c); Q(at(0, y1), at(1, y1), at(3, y1), at(2, y1), c); Q(at(0, y0), at(1, y0), at(3, y0), at(2, y0), c); }
    for (const [s0, s1, k = 'conc'] of th.campus.deck || []) { const c = tone(k), c2 = c.clone().multiplyScalar(0.86), D = -0.75, e = (i, sg, h, m = 0) => { const q = E3(T, i, sg, -0.5, h); if (!m) return q; const r = E3(T, i + 1, sg, -0.5, h); return [0, 1, 2].map((n) => q[n] + (r[n] - q[n]) * m); }; let j; const n1 = Math.floor(s1 / T.ds);
      for (let i = Math.ceil(s0 / T.ds); i < n1; i = j) { if (!(i & 31)) yield; j = Math.min(n1, i + 1); if (T.gap && T.gap[i]) continue; while (j < n1 && j - i < 8 && (j & 7) && !(T.gap && T.gap[j])) j++; if (T.gap && T.gap[j]) j = Math.max(i + 1, j);
        Q(e(i, 1, D), e(j, 1, D), e(i, -1, D), e(j, -1, D), c); for (const sg of [1, -1]) Q(e(i, sg, 0), e(j, sg, 0), e(i, sg, D), e(j, sg, D), c); for (const [m, on] of [[i, i === Math.ceil(s0 / T.ds) || (T.gap && T.gap[i - 1])], [j, j >= n1 || (T.gap && T.gap[j])]]) if (on) Q(e(m, 1, 0), e(m, -1, 0), e(m, 1, D), e(m, -1, D), c);
        if (!(i & 7)) { Q(e(i, 1, D - 0.5), e(i, 1, D - 0.5, 0.6), e(i, -1, D - 0.5), e(i, -1, D - 0.5, 0.6), c2); for (const m of [0, 0.6]) Q(e(i, 1, D, m), e(i, -1, D, m), e(i, 1, D - 0.5, m), e(i, -1, D - 0.5, m), c2); for (const sg of [1, -1]) Q(e(i, sg, D), e(i, sg, D, 0.6), e(i, sg, D - 0.5), e(i, sg, D - 0.5, 0.6), c2); } } }
    if (trim.p.length) yield* addCut('campus-trim', new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), { position: [trim.p, 3], color: [trim.c, 3] });
  }
  world.userData.guides = guides; for (const k in eb) { const B = eb[k], tex = canvasTex(256, 256, BE.TEX[k]); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; yield* addCut('walls', new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide }), { position: [B.p, 3], uv: [B.u, 2], color: [B.c, 3] }); }
  yield; yield* addCut('walls', new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), { position: [wp, 3], color: [wc, 3] }); // (이름: tools/wall-check.js가 그려진 벽을 찾을 때 씀)
  yield;
  if (land) land.bank = (C, s) => { const sk = skinOf(C, Math.min(Math.max(s, 0), C.len - 0.1)); return sk ? sk.bank : bank; }; // (thin: 얇은 길판 옷을 입은 자리는 끊긴 끝 · 벽 없는 쪽의 옆면도 땅까지 안 내려감 → 아래층 길을 안 막음)
  if (land && !land.slim) land.thin = (C, s) => { const sk = skinOf(C, Math.min(Math.max(s, 0), C.len - 0.1)); return !!(sk && sk.thin); };
  if (T.hasCliff) yield* buildCliffs(T, th, sunk, S3, land);
  yield;

  // 굽이 표지판: ㄱ자 · U턴 바깥쪽 벽 위에 화살표
  const arrow = () => canvasTex(128, 64, (c) => {
    c.fillStyle = '#e8343f'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#fff';
    for (let k = 0; k < 3; k++) { const x = 10 + k * 38; c.beginPath(); c.moveTo(x, 8); c.lineTo(x + 16, 8); c.lineTo(x + 34, 32); c.lineTo(x + 16, 56); c.lineTo(x, 56); c.lineTo(x + 18, 32); c.closePath(); c.fill(); }
  });
  // (표지판은 카메라 눈높이(차 위 2.3m)보다 위에 둠: 눈높이에 있으면 바깥쪽으로 붙어 돌 때 화면의 1/4을 가림 → 기둥 위로 올려서 길을 안 가리게)
  const noSign = th.sign === 'none', turn = th.sign === 'turn', turnTex = () => canvasTex(128, 128, (c) => { // theme.sign: 'turn' = 꺾인 화살표를 그린 네모 판 (기본은 붉은 갈매기 판. 'none' = 장식이 굽이 화살표를 직접 세우는 코스)
    c.fillStyle = '#2f86b4'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#16181d'; c.fillRect(9, 26, 110, 93); for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#16181d' : '#f5c81e'; c.beginPath(); c.moveTo(k * 24 - 8, 22); c.lineTo(k * 24 + 4, 4); c.lineTo(k * 24 + 28, 4); c.lineTo(k * 24 + 16, 22); c.fill(); }
    c.fillStyle = '#f5c81e'; c.beginPath(); for (const [x, y] of [[34, 110], [34, 52], [74, 52], [74, 34], [108, 63], [74, 92], [74, 74], [56, 74], [56, 110]]) c.lineTo(x, y); c.fill();
  });
  const boards = [], SIGN_Y = 3.9, posts = []; // [x, y, z, 보는 방향, 좌우(1 그대로, -1 뒤집음)]
  const taken = (list, x, y, z, sg, w) => list.some((b) => b[4] === sg && Math.abs(b[1] - y) < 2 && Math.hypot(b[0] - x, b[2] - z) < w), BW = turn ? 2.3 : 3.4; // 잇단 굽이의 판이 겹치는 자리: 같은 쪽에 판 하나 길이보다 가까이 이미 서 있으면 안 세움
  // 원본 캠퍼스 코스: 건물이 길벽 바로 밖 0.75m까지만 치워져 있음 → 기둥으로 세우지 않고, 길벽 위에 벽을 따라 붙임. 벽이 끊긴 자리 · 다른 길이 지나는 자리에는 안 붙임
  const rails = [], RY = WH + 0.12, railAt = (C, s, sg) => { // [x, y, z, , 좌우, 뒤 끝, 앞 끝]
    const HW = sg > 0 ? C.hl : C.hr, ix = (i) => (C.open ? Math.max(0, Math.min(C.N - 2, i)) : ((i % C.N) + C.N) % C.N), hw = (u) => { const i = Math.floor(u / C.ds), t = u / C.ds - i; return HW[ix(i)] * (1 - t) + HW[ix(i + 1)] * t; };
    const i0 = Math.round(s / C.ds), at = (u, e) => Track.posAt(C, u, sg * (hw(u) + e)), a = at(s - 1, 0.21), b = at(s + 1, 0.21), l = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / l, tz = (b.z - a.z) / l, p = at(s, 0.21), ox = p.nx * sg, oz = p.nz * sg; if (taken(rails, p.x, p.y, p.z, sg, 4.4)) return;
    const out = (x, z) => { let m = 1e9; for (let k = -4; k < 4; k++) { const A = at(s + k, 0), B = at(s + k + 1, 0), dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - A.x) * dx + (z - A.z) * dz) / L2)), qx = x - A.x - dx * t, qz = z - A.z - dz * t, d = Math.hypot(qx, qz); if (d < Math.abs(m)) m = d * (qx * ox + qz * oz < 0 ? -1 : 1); } return m; }; // 길 가장자리 선에서 밖으로 나간 거리
    for (const w of [3.4, 2.6, 1.8]) for (const th of [0.07, 0.04, 0]) { // 달려오는 쪽으로 조금 돌림: 판 전체가 가장자리에서 0.36m 안에 드는 만큼만 (건물 안에서 본 창문은 벽보다 0.32m 안쪽으로 당겨 그려져서, 더 나가면 판을 덮음)
      const c = Math.cos(th), q = Math.sin(th), ux = tx * c - ox * q, uz = tz * c - oz * q, P = (f, e) => [p.x + ux * w * f + ox * e, 0, p.z + uz * w * f + oz * e], es = [-0.5, -0.25, 0, 0.25, 0.5].map((f) => out(P(f, 0)[0], P(f, 0)[2])), lo = Math.min(...es), hi = Math.max(...es); if (hi - lo > 0.3) continue;
      const e = 0.21 - (lo + hi) / 2, A = P(-0.5, e), B = P(0.5, e), du = w / l, bar = bars.get(C); A[1] = Track.yAt(C, s - du); B[1] = Track.yAt(C, s + du);
      for (let i = Math.floor((s - du) / C.ds); i <= (s + du) / C.ds; i++) if ((C.open && (i < 0 || i > C.N - 2)) || !(bar[ix(i)] & (sg > 0 ? 1 : 2))) return;
      for (const M of [T, ...T.links]) for (let k = 0; k < M.N; k += 2) { const up = M.ys[k] - p.y; if (up < -3.2 || up > 4) continue; if (M === C) { const g = Math.abs(k - i0); if (Math.min(g, C.open ? g : C.N - g) < 24) continue; } const r = Math.max(M.hl[k], M.hr[k]) + 0.7; if ([A, B].some((v) => Math.hypot(M.xs[k] - v[0], M.zs[k] - v[2]) < r)) return; }
      rails.push([p.x, p.y, p.z, 0, sg, A, B, !!bare(C, s)]); return;
    }
  };
  for (const L of T.links) if (L.signs) for (const c of L.corners) { // 갈림길도 links[k].signs: true 면 굽이마다 (벽 없는 길은 기둥이 구덩이 바닥에서 올라옴)
    if (c.r > 32 || Math.abs(c.turn) < 1.2) continue; const sg = c.turn > 0 ? 1 : -1;
    for (let s = c.s0 + 3; s < c.s1 + 5; s += 9) { const i = Math.max(0, Math.min(L.N - 1, Math.round(s / L.ds))), p = Track.posAt(L, s, sg * ((sg > 0 ? L.hl : L.hr)[i] + 1.8)), q = Track.posAt(L, Math.max(0, s - 16), 0); if (th.campus) { railAt(L, s, sg); yield; continue; } if (inOther(L, p.x, p.z, L.ys[i]) || taken(boards, p.x, L.ys[i] + SIGN_Y, p.z, sg, BW)) continue; boards.push([p.x, L.ys[i] + SIGN_Y, p.z, Math.atan2(q.x - p.x, q.z - p.z), sg, L.cl && L.cl[i] && th.pit ? L.ys[i] + th.pit.deep : 0]); }
  }
  for (const c of T.corners) {
    if (noSign || c.r > 32 || Math.abs(c.turn) < 1.2 || Track.hidden(T, c.s0)) continue;
    const sg = c.turn > 0 ? 1 : -1; // 오른쪽으로 도는 굽이의 바깥은 왼쪽(d > 0)
    for (let s = c.s0 + 2; s < c.s1 + 5; s += turn ? 21 : 6.5) {
      if (th.campus) { railAt(T, s, sg); yield; continue; }
      const p = Track.posAt(T, s, sg * ((sg > 0 ? T.hl : T.hr)[((Math.round(s / T.ds) % N) + N) % N] + (turn ? 0.35 : 1.4))), q = Track.posAt(T, s - 16, 0);
      if ([0, -1.5, 1.5].some((e) => inOther(T, p.x + p.nz * e, p.z - p.nx * e, p.y)) || inPl(p.x, p.z, -2, p.y) || nearRail(p.x, p.z, 3.4) || taken(boards, p.x, p.y + SIGN_Y, p.z, sg, BW)) continue; // (레일이 지나가는 문 앞에는 안 세움)
      boards.push([p.x, p.y + SIGN_Y, p.z, Math.atan2(q.x - p.x, q.z - p.z), sg]); if (th.pit && T.cl && T.cl[((Math.round(s / T.ds) % N) + N) % N] & (sg > 0 ? 1 : 2)) boards[boards.length - 1].push(p.y + th.pit.deep); // (벽 없는 굽이: 기둥이 구덩이 바닥에서 올라옴)
    }
  }
  const m = new THREE.Matrix4(), qt = new THREE.Quaternion(), ev = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  if (boards.length) {
    const im = new THREE.InstancedMesh(turn ? new THREE.PlaneGeometry(2.3, 2.3) : new THREE.PlaneGeometry(3.4, 1.6), new THREE.MeshBasicMaterial({ map: turn ? turnTex() : arrow(), side: THREE.DoubleSide }), boards.length);
    boards.forEach(([x, y, z, ry, sg], i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), qt.setFromEuler(ev.set(0, ry, 0)), new THREE.Vector3(sg, 1, 1))));
    im.name = 'signs'; world.add(im);
    const backs = boards.filter((b) => b.length > 5); // 갈림길 표지판은 뒷면을 막음: 굽이가 이어진 곳에서 다른 굽이의 화살표가 거꾸로 비쳐 보이지 않게
    if (backs.length) { const bm = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 1.6), new THREE.MeshBasicMaterial({ color: '#4a5563' }), backs.length); backs.forEach(([x, y, z, ry], i) => bm.setMatrixAt(i, m.compose(new THREE.Vector3(x - Math.sin(ry) * 0.05, y, z - Math.cos(ry) * 0.05), qt.setFromEuler(ev.set(0, ry + Math.PI, 0)), one))); bm.name = 'signs'; world.add(bm); }
    for (const [x, y, z, ry, , down] of boards) for (const e of turn ? [-0.95, 0.95] : [-1.45, 1.45]) posts.push([x + Math.cos(ry) * e, y - SIGN_Y, z - Math.sin(ry) * e, down || 0]);
  }
  if (rails.length) { // 길벽 위의 화살표 판: 앞면(그림) + 뒷면과 받침(짙은 색)
    const nearFade = (s) => { s.fragmentShader = s.fragmentShader.replace('void main() {', 'void main() {\n  float nz = 1. / gl_FragCoord.w; if (nz < 6. && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584)))) > (nz - 4.) * .5) discard;'); }; // 벽을 긁으며 돌 때 카메라 바로 옆을 스치는 판은 6m부터 옅어져 4m에서 사라짐 (화면을 덮지 않게)
    const fps = [[], []], fus = [[], []], bp = [];
    for (const [, , , , sg, A, B, real] of rails) { const fp = fps[+real], fu = fus[+real];
      const [l, r] = sg > 0 ? [A, B] : [B, A], w = Math.hypot(r[0] - l[0], r[2] - l[2]), ox = (r[2] - l[2]) / w, oz = (l[0] - r[0]) / w; // 길에서 볼 때의 왼 끝 · 오른 끝, 길 밖 방향
      const put = (P, f0, f1, y0, y1, e, back) => { const v = (f, y) => [l[0] + (r[0] - l[0]) * f + ox * e, l[1] + (r[1] - l[1]) * f + y, l[2] + (r[2] - l[2]) * f + oz * e], a = v(f0, y0), b = v(f1, y0), c = v(f1, y1), d = v(f0, y1); for (const q of back ? [b, a, d, b, d, c] : [a, b, c, a, c, d]) P.push(...q); };
      put(fp, 0, 1, RY, RY + 1.6, 0); const u0 = sg > 0 ? 0 : 1, u1 = 1 - u0; fu.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
      put(bp, 0, 1, RY, RY + 1.6, 0.04, true); for (const f of [0.14, 0.86]) for (const back of [false, true]) put(bp, f - 0.03, f + 0.03, WH - 0.05, RY, 0.02, back);
    }
    for (const [p, mt, fu] of [[fps[0], { map: arrow() }, fus[0]], [fps[1], BE ? { map: canvasTex(128, 64, BE.CHEVRON) } : {}, fus[1]], [bp, { color: '#4a5563' }]]) { if (!p.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (mt.map) g.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2)); const M = new THREE.MeshBasicMaterial(mt); M.onBeforeCompile = nearFade; const rm = new THREE.Mesh(g, M); rm.name = 'signs'; world.add(rm); }
  }
  if (posts.length) { // 표지판 기둥
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, SIGN_Y - 0.6, 0.16), new THREE.MeshBasicMaterial({ color: 0x3a3d48 }), posts.length);
    posts.forEach(([x, y, z, down], i) => pm.setMatrixAt(i, m.compose(new THREE.Vector3(x, y + (SIGN_Y - 0.6 - down) / 2, z), qt.identity(), down ? new THREE.Vector3(1, 1 + down / (SIGN_Y - 0.6), 1) : one)));
    pm.name = 'signs'; world.add(pm);
  }

  // 갈림길 · 지름길 입구 표지판: 노란 판에 그 길의 이름. 갈림길은 본 코스 쪽에도 이름표를 세움
  if (mouths.length) {
    const texs = {}, signTex = (text) => texs[text] || (texs[text] = canvasTex(256, 96, (c) => {
      c.fillStyle = '#ffd23a'; c.fillRect(0, 0, 256, 96); c.strokeStyle = '#20222b'; c.lineWidth = 8; c.strokeRect(4, 4, 248, 88);
      c.fillStyle = '#20222b'; c.textAlign = 'center'; c.textBaseline = 'middle';
      let px = 56; do { c.font = '900 ' + px + 'px sans-serif'; px -= 2; } while (c.measureText(text).width > 226 && px > 20);
      c.fillText(text, 128, 52);
    }));
    const names = []; // 이름판 [판, 크기, 그 자리의 길 높이, 길 밖 방향 x · z, 길 가장자리에서 판 가운데까지]
    const board = (text, x, y, z, ry, k, ox, oz, c) => { const b = new THREE.Mesh(new THREE.PlaneGeometry(4.6 * k, 1.75 * k), new THREE.MeshBasicMaterial({ map: signTex(text) })); b.position.set(x, y + 1.2 + 0.9 * k, z); b.rotation.y = ry; world.add(b); names.push([b, k, y, ox, oz, c]); };
    for (const [L, i] of mouths) {
      const j = Math.min(L.N - 1, i + 3), back = Math.atan2(-L.tx[j], -L.tz[j]), k = L.road ? 1.7 : 1; // 달려오는 쪽을 보게. 갈림길 이름표는 크게
      const overMain = (x, y, z) => { Track.locate(T, x, z, null, 0, o, atY(y)); return Math.abs(o.d) < Track.halfAt(T, o) + 0.3 && (Track.sameLevel(T, o.s, y) || Math.abs(y - Track.yAt(T, o.s)) < 5); }; // (본 코스를 뛰어넘는 지름길: 그 아래를 지나는 길 위에 판이 떠 있지 않게)
      for (const sg of [1, -1]) { // 이름판이 본 코스 위에 걸치면(비스듬히 갈라지는 어귀) 두 길이 벌어지는 데까지 안쪽으로 물림
        const off = sg * (L.half + 1.6 + 1.2 * k), w = 2.3 * k * sg, at = (q, f) => [L.xs[q] + L.nx[q] * f, L.ys[q], L.zs[q] + L.nz[q] * f];
        let q = j; while (q < Math.min(L.N - 1, j + 40) && [off - w, off, off + w].some((f) => overMain(...at(q, f)))) q++;
        if (!th.campus && [off - w, off, off + w].some((f) => overMain(...at(q, f)))) continue; // (끝까지 본 코스 위면 이쪽 판은 안 세움)
        if (th.campus && L.mainLabel && q !== j) continue; // 비스듬히 갈라져서 어귀를 지난 자리로 밀린 판은 안 세움 (바깥쪽 판이 이미 어귀에 있음)
        const [x, y, z] = at(q, off); board(L.label, x, y, z, q === j ? back : Math.atan2(-L.tx[q], -L.tz[q]), k, L.nx[q] * sg, L.nz[q] * sg, Math.abs(off) - (sg > 0 ? L.hl : L.hr)[q]);
      }
      if (!L.mainLabel) continue;
      Track.locate(T, L.xs[i], L.zs[i], null, 0, o, atY(L.ys[i])); // 본 코스 쪽 이름표: 갈림길 반대편 벽 위
      const side = o.d > 0 ? 1 : -1, qi = Math.round((o.s + 6) / T.ds) % N, hq = (side > 0 ? T.hr : T.hl)[qi], off = Math.max(H, hq) + 1.6 + 1.2 * k, q = Track.posAt(T, o.s + 6, -side * off); // (넓어진 곳에서는 그 폭만큼 밖으로)
      board(L.mainLabel, q.x, q.y, q.z, q.yaw + Math.PI, k, -side * q.nx, -side * q.nz, off - hq);
      // 두 길 사이(섬의 앞머리)에 양쪽 화살표 판
      const jj = Math.min(L.N - 1, i + 16); Track.locate(T, L.xs[jj], L.zs[jj], null, 0, o, atY(L.ys[jj]));
      const mp = Track.posAt(T, o.s, 0), f = (L.half + 1.5) / Math.max(1, Math.hypot(mp.x - L.xs[jj], mp.z - L.zs[jj]));
      const at = [L.xs[jj] + (mp.x - L.xs[jj]) * f, L.ys[jj], L.zs[jj] + (mp.z - L.zs[jj]) * f];
      const onRoad = ([x, y, z]) => [-2.6, 0, 2.6].some((e) => { const px = x + Math.cos(back) * e, pz = z - Math.sin(back) * e; if (overMain(px, y, pz)) return true; Track.locate(L, px, pz, null, 0, o, atY(y)); return Math.abs(o.d) < Track.halfAt(L, o) + 0.3; });
      if (onRoad(at)) continue; // 비스듬히 갈라져서 그 자리가 아직 길 위: 안 세움 (두 길 사이에는 이름판이 이미 서 있음)
      const tip = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.9), new THREE.MeshBasicMaterial({ map: signTex('◀    ▶'), side: THREE.DoubleSide }));
      tip.position.set(at[0], at[1] + 1.6, at[2]); tip.rotation.y = back; world.add(tip);
    }
    const box = (geo, color, n) => { const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color }), n); im.name = 'signs'; world.add(im); return im; }, sc = new THREE.Vector3(), at = new THREE.Vector3(), done = (im) => { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.visible = true; };
    const bm = box(new THREE.PlaneGeometry(1, 1), '#4a5563', names.length), backs = () => { names.forEach(([b, k], i) => bm.setMatrixAt(i, m.compose(at.set(-Math.sin(b.rotation.y), 0, -Math.cos(b.rotation.y)).multiplyScalar(0.05).add(b.position), qt.setFromEuler(ev.set(0, b.rotation.y + Math.PI, 0)), sc.set(4.6 * k, 1.75 * k, 1)))); done(bm); }; backs(); // 뒷면을 막음: 뒤에서 글자가 거꾸로 비쳐 보이지 않게
    // 원본 캠퍼스 코스: 땅을 다 받은 뒤 이름판을 벽과 비탈 위로 올리고 기둥을 세움. gnd(x, z) = 원본 땅 높이
    if (th.campus) world.userData.fit = function* (gnd) {
      const pm = box(new THREE.BoxGeometry(1, 1, 1), '#3a3d48', names.length * 2), rm = box(new THREE.PlaneGeometry(1, 1), '#2b2e38', names.length * 4); pm.visible = rm.visible = false; // 기둥, 뒷면에 덧댄 살대 (뒤에서만 보임). 자리를 다 정한 뒤에 켬
      for (let n = 0; n < names.length; n++) {
        yield; let [b, k, y0, ox, oz, c] = names[n]; const W = 4.6 * k, HT = 1.75 * k, cx = b.position.x - ox * c, cz = b.position.z - oz * c, g = (e) => gnd(cx + ox * e, cz + oz * e), prof = []; Track.locate(T, b.position.x, b.position.z, null, 0, o, y0); if (Track.sameLevel(T, o.s, y0)) y0 = Math.max(y0, Track.yAt(T, o.s)); // (cx, cz: 길 가장자리)
        for (let e = 0.8; e < c + W / 2 + 0.9; e += 1) { prof.push([e, g(e)]); yield; }
        let best = null; for (let u = 0; u <= 4; u += 0.5) { const low = Math.max(y0 + (c - u - W / 2 < -0.4 ? 4.6 : 1.7), ...prof.map(([e, h]) => (e < c - u + W / 2 + 0.9 ? h + 0.4 : -1e9))); if (!best || low < best[0] - 0.2) best = [low, u]; } // 비탈이 높으면 길 위로 조금 물려서(차 위 4.6m 넘게) 덜 올려도 되게
        const [low, u] = best, C = c - u; b.position.set(cx + ox * C, low + HT / 2, cz + oz * C); b.updateMatrix(); b.updateMatrixWorld(true); const ry = b.rotation.y, bar = (i, e, y, w, h) => { rm.setMatrixAt(n * 4 + i, m.compose(at.set(cx + ox * e - Math.sin(ry) * 0.07, y, cz + oz * e - Math.cos(ry) * 0.07), qt.setFromEuler(ev.set(0, ry + Math.PI, 0)), sc.set(w, h, 1))); };
        [Math.max(0.33, C - W / 2 + 0.3), C + W / 2 - 0.5].forEach((e, i) => { const h = g(e), far = !(h > y0 - 12), foot = far ? y0 - DECK : Math.min(h, low) - 0.3, off = far && i ? 0 : 1; // 땅이 까마득히 아래면(하늘 길) 안쪽 기둥 하나만 길판에 세움
          pm.setMatrixAt(n * 2 + i, m.compose(at.set(cx + ox * e, (low + foot) / 2, cz + oz * e), qt.setFromEuler(ev.set(0, ry, 0)), sc.set(0.26, low - foot, 0.18).multiplyScalar(off))); bar(i, e, low + HT * 0.46, 0.26 * off, HT * 0.92); });
        for (const i of [2, 3]) bar(i, C, low + HT * (i - 2 ? 0.8 : 0.2), W - 0.5, 0.14);
      }
      done(pm); done(rm); backs();
    };
  }

  yield;
  // 바나나 껍질
  bananas = null;
  if (T.bananas.length) {
    const bgeo = bananaGeo();
    const im = new THREE.InstancedMesh(bgeo, instMat, T.bananas.length), at = T.bananas.map((b, i) => mat4(b.x, b.y + 0.03, b.z, i * 1.3, BANANA, BANANA, BANANA));
    at.forEach((q, i) => im.setMatrixAt(i, q)); im.computeBoundingSphere(); im.name = 'bananas'; world.add(im); bananas = { im, at, gone: new Uint8Array(at.length) };
  }

  // 출발선 위 구조물 + 관중석
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const parts = [];
  // 지형지물: 나무 상자 · 고깔 · 기둥 · 서 있는 차 · 드럼통
  const obParts = (ob, x, y, z, out) => {
    const r = ob.r, ry = ob.yaw;
    if (ob.kind === 'sweeper') { // 빙빙 도는 빨간 차
      out.push({ geo: B(r * 1.5, 0.9, r * 2.1), color: '#e0263a', m: mat4(x, y + 0.75, z, ry) }, { geo: B(r * 1.7, 0.35, r * 2.4), color: '#20222b', m: mat4(x, y + 0.2, z, ry) }, { geo: new THREE.SphereGeometry(r * 0.55, 10, 8), color: '#ffe14a', m: mat4(x, y + 1.5, z) }, { geo: new THREE.CylinderGeometry(0.12, 0.12, 2.6, 6), color: '#f4f4f4', m: mat4(x, y + 2.4, z) }, { geo: B(1.3, 0.8, 0.08), color: '#ff3b30', m: mat4(x, y + 3.3, z, ry) });
      return;
    }
    if (ob.kind === 'robot') { // 정해진 원을 빙빙 도는 로봇 카트 (앞을 보고 돎)
      const wx = r * 0.95, wz = r * 0.85;
      out.push({ geo: B(r * 1.7, 0.55, r * 2.5), color: '#3a4150', m: mat4(x, y + 0.5, z) }, { geo: B(r * 1.35, 0.6, r * 1.5), color: '#f2b632', m: mat4(x, y + 1.0, z - r * 0.2) },
        { geo: new THREE.SphereGeometry(r * 0.62, 12, 10), color: '#e9edf5', m: mat4(x, y + 1.85, z - r * 0.2) }, { geo: B(r * 0.8, 0.22, 0.2), color: '#e0263a', m: mat4(x, y + 1.9, z + r * 0.36) },
        { geo: B(0.1, 0.9, 0.1), color: '#20222b', m: mat4(x, y + 2.7, z - r * 0.2) }, { geo: new THREE.SphereGeometry(0.22, 8, 6), color: '#e0263a', m: mat4(x, y + 3.2, z - r * 0.2) });
      for (const sx of [1, -1]) for (const sz of [1, -1]) out.push({ geo: B(0.55, 0.95, 0.95), color: '#15161c', m: mat4(x + sx * wx, y + 0.48, z + sz * wz) });
      return;
    }
    if (ob.kind === 'top') { // 팽이: 뾰족한 끝으로 서서 도는 장난감 (도는 지형지물)
      out.push({ geo: new THREE.CylinderGeometry(r, 0.14, 1.5, 16), color: '#e0263a', m: mat4(x, y + 0.75, z) }, { geo: new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.5, 16), color: '#ffd23a', m: mat4(x, y + 1.75, z) },
        { geo: new THREE.CylinderGeometry(r * 0.5, r, 0.7, 16), color: '#3fa7ff', m: mat4(x, y + 2.35, z) }, { geo: new THREE.CylinderGeometry(0.2, 0.2, 1.1, 8), color: '#f4f4f4', m: mat4(x, y + 3.25, z) }, { geo: new THREE.SphereGeometry(0.36, 10, 8), color: '#e0263a', m: mat4(x, y + 3.9, z) });
      for (let k = 0; k < 4; k++) out.push({ geo: B(0.5, 0.52, 0.12), color: '#20222b', m: mat4(x + Math.sin(k * Math.PI / 2) * r * 1.04, y + 1.75, z + Math.cos(k * Math.PI / 2) * r * 1.04, k * Math.PI / 2) }); // 띠의 검은 무늬 (도는 것이 보이게)
      return;
    }
    if (ob.kind === 'jar') { // 커다란 흙 항아리: 놓인 것은 서 있고, 움직이는 것은 옆으로 누워서 굴러감 (누운 것은 가운데가 원점, 축이 x)
      const lie = !!ob.mv, q = new THREE.Matrix4(), base = lie ? new THREE.Matrix4().makeRotationZ(-Math.PI / 2) : mat4(x, y + r * 0.95, z, ry), C = (r0, r1, h, n) => new THREE.CylinderGeometry(r0, r1, h, n);
      const put = (geo, color, m) => out.push({ geo, color, m: q.clone().multiplyMatrices(base, m) });
      put(new THREE.SphereGeometry(r, 14, 10), '#c8693c', mat4(0, 0, 0)); put(C(r * 0.5, r * 0.62, r * 0.55, 12), '#b85c33', mat4(0, r * 1.05, 0)); put(C(r * 0.68, r * 0.56, r * 0.2, 12), '#e9c08a', mat4(0, r * 1.38, 0));
      put(C(r * 0.44, r * 0.44, r * 0.04, 12), '#3a2218', mat4(0, r * 1.49, 0)); put(C(r * 0.66, r * 0.6, r * 0.22, 12), '#b85c33', mat4(0, -r * 0.88, 0)); put(C(r * 0.93, r * 0.98, r * 0.14, 14), '#18a8a0', mat4(0, r * 0.42, 0)); put(C(r * 0.98, r * 0.93, r * 0.14, 14), '#18a8a0', mat4(0, -r * 0.42, 0));
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; put(B(r * 0.42, r * 0.36, 0.1), k % 2 ? '#fff1d6' : '#f2b33d', mat4(Math.sin(a) * r * 0.985, 0, Math.cos(a) * r * 0.985, a)); } // 둘레의 무늬 (구르는 것이 보이게)
      return;
    }
    if (ob.kind === 'truck') { // 화물차: 길을 따라 느리게 달림 (머리 원이 가운데, 짐칸은 뒤쪽 -z로 이어짐)
      const cc = ['#f2b632', '#3f7fd6', '#e9edf5', '#d8433a'][Math.round(ob.mv.s0 / 7) % 4];
      out.push({ geo: B(2.9, 0.5, 6.6), color: '#22252e', m: mat4(x, y + 0.65, z - 1.65) }, { geo: B(2.7, 2.0, 2.0), color: '#e9edf5', m: mat4(x, y + 1.9, z + 0.6) }, { geo: B(2.74, 0.8, 1.2), color: '#2b3442', m: mat4(x, y + 2.25, z + 1.02) },
        { geo: B(3.0, 2.9, 4.5), color: cc, m: mat4(x, y + 2.35, z - 2.75) }, { geo: B(3.04, 0.3, 4.54), color: '#f4f4f4', m: mat4(x, y + 1.3, z - 2.75) },
        { geo: B(2.9, 0.5, 0.3), color: '#c9ccd6', m: mat4(x, y + 0.7, z + 1.7) }, { geo: B(0.7, 0.3, 0.1), color: '#fff3b0', m: mat4(x - 0.85, y + 1.2, z + 1.62) }, { geo: B(0.7, 0.3, 0.1), color: '#fff3b0', m: mat4(x + 0.85, y + 1.2, z + 1.62) },
        { geo: B(0.8, 0.4, 0.1), color: '#ff3b30', m: mat4(x - 0.95, y + 1.15, z - 5.02) }, { geo: B(0.8, 0.4, 0.1), color: '#ff3b30', m: mat4(x + 0.95, y + 1.15, z - 5.02) },
        { geo: B(2.2, 1.0, 0.1), color: '#ffd23a', m: mat4(x, y + 2.3, z - 5.02) }, { geo: B(1.6, 0.16, 0.12), color: '#22252e', m: mat4(x, y + 2.3, z - 5.03) });
      for (const sx of [1, -1]) for (const wz of [0.7, -2.6, -3.9]) out.push({ geo: B(0.5, 1.0, 1.0), color: '#15161c', m: mat4(x + sx * 1.3, y + 0.5, z + wz) });
      return;
    }
    if (ob.kind === 'hole') { // 무너진 바닥: 들쭉날쭉한 검은 구멍 + 깨진 돌 테두리 + 둘레로 뻗은 금 + 튀어나온 돌조각 몇 개 (빠지는 자리는 반지름 r의 원)
      let sd = Math.round(ob.s * 7) + 3; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
      const n = 14, R = Array.from({ length: n }, () => r * (0.94 + rnd() * 0.24)), P = (k, f, up) => { const a = k / n * 6.2832; return [Math.cos(a) * R[(k + n) % n] * f, up, Math.sin(a) * R[(k + n) % n] * f]; };
      const ring = (f0, f1, u0, u1) => { const g = new THREE.BufferGeometry(), v = []; for (let k = 0; k < n; k++) { const a = P(k, f0, u0), b = P(k + 1, f0, u0), c = P(k, f1, u1), d = P(k + 1, f1, u1); v.push(...a, ...c, ...b, ...b, ...c, ...d); } g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; };
      out.push({ geo: ring(1.0, 0.001, 0.07, 0.07), color: '#07070b', m: mat4(x, y, z) }, { geo: ring(1.24, 1.0, 0.065, 0.075), color: th.rubble || '#8f8a80', m: mat4(x, y, z) }, { geo: ring(1.0, 0.8, 0.075, 0.076), color: '#2a2730', m: mat4(x, y, z) });
      for (let k = 0; k < 7; k++) { const a = k / 7 * 6.2832 + rnd() * 0.6, q = r * (1.22 + rnd() * 0.2), w = 0.35 + rnd() * 0.5; out.push({ geo: B(w, 0.16 + rnd() * 0.12, w * 0.8), color: k % 2 ? '#b9b2a4' : (th.rubble || '#8f8a80'), m: mat4(x + Math.cos(a) * q, y + 0.12, z + Math.sin(a) * q, a * 3) }, { geo: B(0.09, 0.02, r * (0.5 + rnd() * 0.5)), color: '#22202a', m: mat4(x + Math.cos(a + 0.4) * r * 1.6, y + 0.066, z + Math.sin(a + 0.4) * r * 1.6, Math.PI / 2 - a - 0.4 + rnd() * 0.5) }); }
      return;
    }
    if (ob.kind === 'bell') { // 흔들리는 큰 종 (매단 자리가 원점, 종은 그 아래 BELL_L m. 옆으로 오간 만큼 기울어짐: swingBell)
      const L = BELL_L, put = (geo, color, yy) => out.push({ geo, color, m: mat4(0, yy, 0) }), C = (r0, r1, h, n = 20) => new THREE.CylinderGeometry(r0, r1, h, n, 1, false);
      put(C(0.16, 0.16, L - r * 2.3, 8), '#4a3b2e', -(L - r * 2.3) / 2); put(new THREE.TorusGeometry(0.5, 0.16, 8, 16), '#b98a2c', -L + r * 2.55);
      put(C(r * 0.5, r * 0.66, r * 0.4), '#e8b83e', -L + r * 2.1); put(C(r * 0.66, r * 0.82, r * 1.0), '#dba630', -L + r * 1.4); put(C(r * 0.82, r * 1.12, r * 0.55), '#e8b83e', -L + r * 0.62); put(C(r * 1.16, r * 1.16, r * 0.16), '#a87820', -L + r * 0.28); put(C(r * 0.86, r * 0.86, r * 0.12), '#fff0b8', -L + r * 1.02);
      put(new THREE.SphereGeometry(r * 0.3, 12, 8), '#6b4a1c', -L + r * 0.16);
      return;
    }
    if (ob.kind === 'fountain') { // 분수대
      out.push({ geo: new THREE.CylinderGeometry(r, r * 1.05, 0.9, 20), color: '#cfd3dc', m: mat4(x, y + 0.45, z) }, { geo: new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.2, 20), color: '#49b6ff', m: mat4(x, y + 0.92, z) }, { geo: new THREE.CylinderGeometry(r * 0.22, r * 0.3, 2.6, 10), color: '#e4e6ec', m: mat4(x, y + 1.6, z) }, { geo: new THREE.SphereGeometry(r * 0.34, 10, 8), color: '#8fd6ff', m: mat4(x, y + 3.1, z) });
      return;
    }
    if (ob.kind === 'tower') { // 광장 한가운데의 큰 기둥
      out.push({ geo: new THREE.CylinderGeometry(r * 0.9, r, 14, 18), color: th.pillar || '#d9dbe6', m: mat4(x, y + 7, z) }, { geo: new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.8, 18), color: th.pillarTop || '#e9c45a', m: mat4(x, y + 0.4, z) }, { geo: new THREE.CylinderGeometry(r * 1.15, r * 0.95, 1, 18), color: th.pillarTop || '#e9c45a', m: mat4(x, y + 14.5, z) });
      return;
    }

    if (ob.kind === 'cone') out.push({ geo: new THREE.CylinderGeometry(0.12, r, 1.5, 10), color: '#ff7a1a', m: mat4(x, y + 0.75, z) }, { geo: new THREE.CylinderGeometry(r * 0.56, r * 0.72, 0.3, 10), color: '#f4f4f4', m: mat4(x, y + 0.6, z) }, { geo: B(r * 2.3, 0.1, r * 2.3), color: '#20222b', m: mat4(x, y + 0.05, z, ry) });
    else if (ob.kind === 'pillar') out.push({ geo: new THREE.CylinderGeometry(r * 0.86, r, 7, 12), color: th.pillar || '#d9dbe6', m: mat4(x, y + 3.5, z) }, { geo: new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.5, 12), color: th.pillarTop || '#e9c45a', m: mat4(x, y + 0.25, z) }, { geo: new THREE.CylinderGeometry(r * 1.1, r * 0.9, 0.5, 12), color: th.pillarTop || '#e9c45a', m: mat4(x, y + 7.2, z) });
    else if (ob.kind === 'barrel') out.push({ geo: new THREE.CylinderGeometry(r, r, 1.7, 12), color: '#d13b3b', m: mat4(x, y + 0.85, z) }, { geo: new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.22, 12), color: '#f4f4f4', m: mat4(x, y + 1.15, z) }, { geo: new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.22, 12), color: '#f4f4f4', m: mat4(x, y + 0.5, z) });
    else if (ob.kind === 'car') { // 서 있는 차: 길 방향으로 놓임 (충돌은 둥글게 봄)
      const cc = ['#e8b23a', '#3f7fd6', '#c9ccd6', '#d2473f'][Math.abs(Math.round(ob.s)) % 4], fx = Math.sin(ry), fz = Math.cos(ry);
      out.push({ geo: B(r * 1.25, 0.75, r * 2.2), color: cc, m: mat4(x, y + 0.72, z, ry) }, { geo: B(r * 1.1, 0.6, r * 1.1), color: '#22262f', m: mat4(x - fx * r * 0.15, y + 1.36, z - fz * r * 0.15, ry) }, { geo: B(r * 1.3, 0.3, r * 2.3), color: '#20222b', m: mat4(x, y + 0.2, z, ry) },
        { geo: B(r * 1.0, 0.16, 0.1), color: '#ffe9a8', m: mat4(x + fx * r * 1.1, y + 0.8, z + fz * r * 1.1, ry) }, { geo: B(r * 1.0, 0.16, 0.1), color: '#ff3b30', m: mat4(x - fx * r * 1.1, y + 0.8, z - fz * r * 1.1, ry) });
    } else out.push({ geo: B(r * 1.5, r * 1.5, r * 1.5), color: '#b9854a', m: mat4(x, y + r * 0.75, z, ry + 0.4) }, { geo: B(r * 1.56, 0.22, r * 1.56), color: '#7a5326', m: mat4(x, y + r * 1.42, z, ry + 0.4) }, { geo: B(r * 1.56, 0.22, r * 1.56), color: '#7a5326', m: mat4(x, y + 0.14, z, ry + 0.4) });
  };
  movers = []; spinners = [];
  const obst = [];
  for (const ob of T.obs) {
    if (!ob.mv) { obParts(ob, ob.x, ob.y, ob.z, obst); continue; }
    if (ob.kind === 'tail') continue; // (화물차의 짐칸 쪽 원: 그림은 머리 원에 같이 붙어 있음)
    const mp = []; obParts(ob, 0, 0, 0, mp);
    const mesh = new THREE.Mesh(merge(mp), vcMat); for (const q of mp) q.geo.dispose();
    mesh.position.set(ob.x, ob.y, ob.z); mesh.name = 'mover'; world.add(mesh); movers.push({ ob, mesh });
  }
  const hwAt = (s) => { const k = ((Math.round(s / T.ds) % N) + N) % N; return Math.max(T.hl[k], T.hr[k]); };
  const gate = (sAt, color) => { // 길 위에 걸친 문 (그 자리의 폭만큼)
    const G = hwAt(sAt), c = Track.posAt(T, sAt, 0), l = Track.posAt(T, sAt, G + 1), r = Track.posAt(T, sAt, -(G + 1));
    parts.push({ geo: B(0.7, 7, 0.7), color: '#2b2e38', m: mat4(l.x, c.y + 3.5, l.z, c.yaw) }, { geo: B(0.7, 7, 0.7), color: '#2b2e38', m: mat4(r.x, c.y + 3.5, r.z, c.yaw) },
      { geo: B(2 * G + 2.8, 1.5, 0.6), color, m: mat4(c.x, c.y + 7.2, c.z, c.yaw) }, { geo: B(2 * G + 2.8, 0.3, 0.66), color: '#f4f4f4', m: mat4(c.x, c.y + 6.35, c.z, c.yaw) });
  };
  if (th.gate !== 'none') gate(0, th.gate || '#ff3d8b'); // ('none' = 장식이 출발문을 직접 세우는 코스)
  if (doorHits.length) { // 레일의 문틀: 벽을 지나는 자리의 바깥쪽(길 밖)에 기둥 둘 + 가로대. 들어가는 문에는 이름판
    doorHits.sort((p, q) => (p.L === q.L ? p.s - q.s : T.links.indexOf(p.L) - T.links.indexOf(q.L)));
    const groups = []; for (const h of doorHits) { const g = groups[groups.length - 1]; if (g && g.L === h.L && h.s - g.s1 < 6) g.s1 = h.s; else groups.push({ L: h.L, s0: h.s, s1: h.s }); }
    const lo = {}, outside = (L, sAt) => { const j = Math.max(0, Math.min(L.N - 1, Math.round(sAt / L.ds))); Track.locate(T, L.xs[j], L.zs[j], null, 0, lo); return Math.abs(lo.d) > sideOf(T, lo) + L.half + 1.2; };
    const tex = canvasTex(256, 96, (c) => { c.fillStyle = '#ffd23a'; c.fillRect(0, 0, 256, 96); c.strokeStyle = '#20222b'; c.lineWidth = 8; c.strokeRect(4, 4, 248, 88); c.fillStyle = '#20222b'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 50px sans-serif'; c.fillText('컨베이어', 128, 52); });
    for (const g of groups) {
      const L = g.L, entry = g.s1 < L.len / 2; let sAt = entry ? g.s1 + 1.5 : g.s0 - 1.5;
      for (let k = 0; k < 8 && !outside(L, sAt); k++) sAt += entry ? 1 : -1; // 기둥이 길 안에 서지 않게 길 밖으로 물림
      const j = Math.max(0, Math.min(L.N - 1, Math.round(sAt / L.ds))), x = L.xs[j], z = L.zs[j], y = L.ys[j], ry = Math.atan2(L.tx[j], L.tz[j]), w = L.half + 1.1;
      for (const sg of [1, -1]) parts.push({ geo: B(0.7, 4.6, 0.7), color: '#2b2e38', m: mat4(x + L.nx[j] * sg * w, y + 2.3, z + L.nz[j] * sg * w, ry) });
      parts.push({ geo: B(2 * w + 0.7, 0.9, 0.8), color: '#ffd23a', m: mat4(x, y + 4.6, z, ry) }, { geo: B(2 * w + 0.7, 0.25, 0.86), color: '#20222b', m: mat4(x, y + 4.0, z, ry) });
      if (entry) { const b = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.1), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); b.position.set(x - L.tx[j] * 0.45, y + 6.2, z - L.tz[j] * 0.45); b.rotation.y = ry + Math.PI; b.name = 'railSign'; world.add(b); }
    }
  }
  if (T.warp) { // 웜홀: 들어가는 문 · 나오는 문 (보라색) + 문 안을 채운 빛
    for (const sAt of [T.warp.s0 + 1, T.warp.s1 - 1]) { gate(sAt, '#9b5cff'); const G = hwAt(sAt), c = Track.posAt(T, sAt, 0); parts.push({ geo: B(2 * G + 1.4, 6.2, 0.12), color: '#d9c2ff', m: mat4(c.x, c.y + 3.1, c.z, c.yaw) }); }
  }
  if (T.p2p) { // 편도 코스의 결승문: 바둑판 무늬 + 양쪽 깃발 기둥
    gate(T.fin, '#1d1f27');
    const c = Track.posAt(T, T.fin, 0);
    for (let k = 0; k < 13; k++) parts.push({ geo: B((2 * H + 2.8) / 13, 0.75, 0.64), color: k % 2 ? '#f4f4f4' : '#1d1f27', m: mat4(c.x + c.nx * (k - 6) * (2 * H + 2.8) / 13, c.y + 7.55, c.z + c.nz * (k - 6) * (2 * H + 2.8) / 13, c.yaw) },
      { geo: B((2 * H + 2.8) / 13, 0.75, 0.64), color: k % 2 ? '#1d1f27' : '#f4f4f4', m: mat4(c.x + c.nx * (k - 6) * (2 * H + 2.8) / 13, c.y + 6.85, c.z + c.nz * (k - 6) * (2 * H + 2.8) / 13, c.yaw) });
  }
  const seat = ['#3fd0ff', '#ffd23a', '#ff3d8b', '#7be36b'];
  const stand = th.stand !== false; // (코스 테마의 stand: false = 관중석 없음. 그 자리에 집이나 광장이 있는 코스)
  if (stand) for (let k = 0; k < 4; k++) { // 계단식 관중석 (출발선 앞 왼쪽)
    const c = Track.posAt(T, T.len - 60, Math.max(H, hwAt(T.len - 60)) + 7 + k * 2.2);
    parts.push({ geo: B(2.2, 1.2 + k * 1.1, 70), color: seat[k], m: mat4(c.x, c.y + (1.2 + k * 1.1) / 2, c.z, c.yaw) });
  }
  const roof = Track.posAt(T, T.len - 60, Math.max(H, hwAt(T.len - 60)) + 11.5);
  if (stand) parts.push({ geo: B(11, 0.4, 72), color: '#eef1f6', m: mat4(roof.x, roof.y + 8.2, roof.z, roof.yaw) });
  // ----- 경기 시계로 움직이는 장치: 기차 · 건널목 차단기 · 셔터 · 네거리 빛 울타리 (움직이는 것은 moveDevices가 매 화면 옮김) -----
  devs = { trains: [], xings: [], gates: [], fences: [], presses: [], bellAt: 0 };
  const rotM = (x, y, z, ry, rz) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, ry, rz, 'YZX')).setPosition(x, y, z); // (ry로 돌린 뒤 그 앞뒤 축으로 rz만큼 기울임)
  for (const R of T.trains) {
    const ry = Math.atan2(R.tx, R.tz), tp = [], wg = new THREE.CylinderGeometry(0.55, 0.55, 0.32, 12); wg.rotateZ(Math.PI / 2);
    // 기관차 (머리 끝이 z = 0, 몸은 -z 쪽으로 이어짐) + 짐칸들
    tp.push({ geo: B(2.9, 0.5, 6), color: '#2a2d36', m: mat4(0, 0.85, -3) }, { geo: B(2.5, 1.7, 3.7), color: '#d8433a', m: mat4(0, 1.95, -1.95) }, { geo: B(2.54, 0.3, 3.74), color: '#fff1d6', m: mat4(0, 1.45, -1.95) },
      { geo: B(2.9, 2.7, 2.1), color: '#b8322b', m: mat4(0, 2.45, -4.9) }, { geo: B(2.94, 0.9, 1.1), color: '#bfe6ff', m: mat4(0, 3.0, -4.9) }, { geo: B(3.2, 0.25, 2.5), color: '#fff1d6', m: mat4(0, 3.92, -4.9) },
      { geo: new THREE.CylinderGeometry(0.5, 0.36, 1.2, 10), color: '#2a2d36', m: mat4(0, 3.4, -0.9) }, { geo: new THREE.SphereGeometry(0.55, 10, 8), color: '#e9b93a', m: mat4(0, 2.9, -2.5) },
      { geo: new THREE.SphereGeometry(0.36, 10, 8), color: '#fff3b0', m: mat4(0, 2.2, -0.05) }, { geo: B(2.7, 0.8, 0.9), color: '#ffd23a', m: mat4(0, 0.6, 0.15, 0, 1, 1, 1, -0.55) });
    for (const sx of [1, -1]) for (const wz of [-1.0, -2.6, -4.6]) tp.push({ geo: wg, color: '#15161c', m: mat4(sx * 1.35, 0.55, wz) });
    const wc2 = ['#3f7fd6', '#f2b632', '#4fae5a', '#8e6bd6', '#e8843a'];
    for (let k = 1; k < R.n; k++) {
      const z0 = -k * (R.carLen + R.gap), zc = z0 - R.carLen / 2;
      tp.push({ geo: B(2.9, 0.45, R.carLen), color: '#2a2d36', m: mat4(0, 0.85, zc) }, { geo: B(2.6, 2.3, R.carLen - 0.4), color: wc2[(k - 1) % 5], m: mat4(0, 2.2, zc) }, { geo: B(2.8, 0.22, R.carLen - 0.2), color: '#e9edf5', m: mat4(0, 3.45, zc) },
        { geo: B(2.66, 1.7, 1.5), color: '#fff1d6', m: mat4(0, 2.05, zc) }, { geo: B(0.3, 0.3, R.gap + 0.4), color: '#15161c', m: mat4(0, 0.85, z0 + R.gap / 2) });
      for (const sx of [1, -1]) for (const wz of [-1.2, -R.carLen + 1.2]) tp.push({ geo: wg, color: '#15161c', m: mat4(sx * 1.35, 0.55, z0 + wz) });
    }
    const tgeo = merge(tp); for (const q of tp) q.geo.dispose();
    const cnt = Math.ceil((R.len + R.L) / (R.period * R.v)) + 1, meshes = [];
    for (let k = 0; k < cnt; k++) { const mesh = new THREE.Mesh(tgeo, vcMat); mesh.rotation.y = ry; mesh.visible = false; mesh.name = 'train'; world.add(mesh); meshes.push(mesh); }
    devs.trains.push({ R, meshes });
    // 철길 양 끝의 굴(기차가 나오고 들어가는 곳): 기차 한 대가 다 들어가는 길이의 상자 + 줄무늬 문틀
    for (const [u0, dir] of [[0, -1], [R.len, 1]]) {
      const TL = R.L + 8, cu = u0 + dir * TL / 2, cx = R.x0 + R.tx * cu, cz = R.z0 + R.tz * cu;
      for (const sg of [1, -1]) parts.push({ geo: B(0.8, 5.6, TL), color: '#a8a096', m: mat4(cx + R.tz * sg * 2.9, 2.8, cz - R.tx * sg * 2.9, ry) });
      parts.push({ geo: B(6.6, 0.8, TL), color: '#6f8f55', m: mat4(cx, 5.9, cz, ry) }, { geo: B(6.6, 6.2, 0.8), color: '#a8a096', m: mat4(R.x0 + R.tx * (u0 + dir * TL), 3.1, R.z0 + R.tz * (u0 + dir * TL), ry) });
      const fx = R.x0 + R.tx * (u0 - dir * 0.2), fz = R.z0 + R.tz * (u0 - dir * 0.2);
      parts.push({ geo: B(7.0, 1.3, 0.9), color: '#ffd23a', m: mat4(fx, 5.65, fz, ry) }, { geo: B(7.0, 0.3, 0.94), color: '#22252e', m: mat4(fx, 5.1, fz, ry) });
      for (const sg of [1, -1]) parts.push({ geo: B(0.9, 5.0, 0.9), color: '#ffd23a', m: mat4(fx + R.tz * sg * 3.05, 2.5, fz - R.tx * sg * 3.05, ry) });
    }
    // 건널목: 길 양쪽에 기둥 + X자 표지 + 번갈아 깜빡이는 빨간 등 + 차단기 (차단기는 그림만: 내려와 있어도 지나갈 수는 있음 — 기차에 닿으면 납작해짐)
    for (const X of R.xs) {
      const i = X.i, tx = T.tx[i], tz = T.tz[i], nx = T.nx[i], nz = T.nz[i], h = T.hw[i], yaw = Math.atan2(tx, tz), y = T.ys[i];
      const lampM = [new THREE.MeshBasicMaterial({ color: 0x4a1512 }), new THREE.MeshBasicMaterial({ color: 0x4a1512 })], arms = [];
      const ap = []; // 차단기 막대: 기둥 쪽 끝(x = 0)에서 길 가운데 쪽(+x)으로
      for (let k = 0; k * 1.5 < h + 0.4; k++) ap.push({ geo: B(1.5, 0.24, 0.24), color: k % 2 ? '#f4f4f4' : '#e0263a', m: mat4(0.75 + k * 1.5, 0, 0) });
      ap.push({ geo: B(0.9, 0.7, 0.5), color: '#3a3d48', m: mat4(-0.5, 0, 0) });
      const ageo = merge(ap); for (const q of ap) q.geo.dispose();
      for (const sg of [1, -1]) {
        const qx = X.x - tx * 5.5 + nx * sg * (h + 1.1), qz = X.z - tz * 5.5 + nz * sg * (h + 1.1);
        parts.push({ geo: B(0.4, 4.6, 0.4), color: '#3a3d48', m: mat4(qx, y + 2.3, qz, yaw) }, { geo: B(1.1, 0.6, 1.1), color: '#ffd23a', m: mat4(qx, y + 0.3, qz, yaw) },
          { geo: B(2.6, 0.36, 0.1), color: '#f4f4f4', m: rotM(qx - tx * 0.26, y + 4.0, qz - tz * 0.26, yaw, 0.7) }, { geo: B(2.6, 0.36, 0.1), color: '#f4f4f4', m: rotM(qx - tx * 0.27, y + 4.0, qz - tz * 0.27, yaw, -0.7) },
          { geo: B(1.9, 0.7, 0.2), color: '#22252e', m: mat4(qx - tx * 0.25, y + 2.75, qz - tz * 0.25, yaw) });
        for (const e of [0, 1]) { const lm = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), lampM[e]); lm.position.set(qx - tx * 0.4 + nx * (e ? 0.55 : -0.55), y + 2.75, qz - tz * 0.4 + nz * (e ? 0.55 : -0.55)); lm.name = 'xlamp'; world.add(lm); }
        const arm = new THREE.Mesh(ageo, vcMat); arm.rotation.order = 'YZX'; arm.rotation.y = Math.atan2(sg * nz, -sg * nx); arm.rotation.z = 1.35;
        arm.position.set(qx - nx * sg * 0.5, y + 1.25, qz - nz * sg * 0.5); arm.name = 'xarm'; world.add(arm); arms.push(arm);
      }
      devs.xings.push({ R, X, arms, lampM, k: 1 });
    }
  }
  for (const L of T.gates) { // 셔터 지름길: 기관차 차고처럼 생긴 건물을 지나감. 들어가는 쪽에 셔터와 남은 시간을 알리는 등 다섯 개
    const G = L.gate, ry = Math.atan2(G.tx, G.tz), w = L.half + 1.0, LEN = 44, nx = G.tz, nz = -G.tx; // (nx, nz): 옆 방향
    const cx = G.x + G.tx * LEN / 2, cz = G.z + G.tz * LEN / 2;
    for (const sg of [1, -1]) parts.push({ geo: B(0.8, 6.4, LEN), color: '#b5523a', m: mat4(cx + nx * sg * w, G.y + 3.2, cz + nz * sg * w, ry) }, { geo: B(1.0, 7.4, 1.0), color: '#ffd23a', m: mat4(G.x + nx * sg * w, G.y + 3.7, G.z + nz * sg * w, ry) },
      { geo: B(0.84, 0.5, LEN), color: '#fff1d6', m: mat4(cx + nx * sg * w, G.y + 4.6, cz + nz * sg * w, ry) });
    parts.push({ geo: B(2 * w + 1.6, 0.5, LEN + 1), color: '#4a4750', m: mat4(cx, G.y + 6.65, cz, ry) }, { geo: B(2 * w + 0.2, 3.6, 0.9), color: '#fff1d6', m: mat4(G.x, G.y + 6.6, G.z, ry) }, { geo: B(2 * w + 0.2, 0.3, 0.94), color: '#22252e', m: mat4(G.x, G.y + 4.95, G.z, ry) });
    const dp = [{ geo: B(2 * L.half + 0.6, 4.3, 0.3), color: '#9aa3b0', m: mat4(0, 2.65, 0) }];
    for (let k = 0; k < 8; k++) dp.push({ geo: B((2 * L.half + 0.6) / 8, 0.5, 0.36), color: k % 2 ? '#22252e' : '#ffd23a', m: mat4((k - 3.5) * (2 * L.half + 0.6) / 8, 0.25, 0) });
    for (let k = 1; k < 6; k++) dp.push({ geo: B(2 * L.half + 0.62, 0.08, 0.34), color: '#7f8896', m: mat4(0, 0.5 + k * 0.7, 0) });
    const door = new THREE.Mesh(merge(dp), vcMat); for (const q of dp) q.geo.dispose();
    door.position.set(G.x, G.y, G.z); door.rotation.y = ry; door.name = 'shutter'; world.add(door);
    const lamps = [];
    for (let k = 0; k < 5; k++) { // 등 다섯 개: 열려 있는 동안 하나씩 꺼지고, 다 꺼지면 닫힘 (닫혀 있는 동안은 모두 빨강)
      const lm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 0.3), new THREE.MeshBasicMaterial({ color: 0x1c2a1f }));
      lm.position.set(G.x - G.tx * 0.55 + nx * (k - 2) * 1.9, G.y + 6.75, G.z - G.tz * 0.55 + nz * (k - 2) * 1.9); lm.rotation.y = ry; lm.name = 'glamp'; world.add(lm); lamps.push(lm);
    }
    devs.gates.push({ G, door, lamps, y: G.y });
  }
  for (const Pr of T.presses) { // 프레스: 길 양옆 기둥 + 위 들보, 그 아래로 쿵 내려오는 무거운 판 (밑바닥은 노랑/검정 줄무늬). 길에는 노랑/검정 빗금
    const ry = Math.atan2(Pr.tx, Pr.tz), hw = Pr.w / 2, at = (a, b, y) => [Pr.x + Pr.tx * a + Pr.nx * b, Pr.y + y, Pr.z + Pr.tz * a + Pr.nz * b];
    for (const sg of [1, -1]) { const q = at(0, sg * (hw + 0.9), 0); parts.push({ geo: B(0.9, 9.6, 1.1), color: '#3b3f4a', m: mat4(q[0], Pr.y + 4.8, q[2], ry) }); }
    parts.push({ geo: B(Pr.w + 2.7, 1.1, 1.6), color: '#ffd23a', m: mat4(Pr.x, Pr.y + 9.8, Pr.z, ry) });
    for (let k = 0; k < 6; k++) { const f = (k - 2.5) / 6 * Pr.len, q = at(f, 0, 0.05); parts.push({ geo: B(Pr.w, 0.04, Pr.len / 12), color: k % 2 ? '#22252e' : '#ffd23a', m: mat4(q[0], Pr.y + 0.05, q[2], ry) }); }
    const bp = [{ geo: B(Pr.w, 1.5, Pr.len), color: '#6c7280', m: mat4(0, 0.95, 0) }, { geo: B(Pr.w + 0.1, 0.2, Pr.len + 0.1), color: '#22252e', m: mat4(0, 0.1, 0) }];
    for (let k = 0; k < 8; k++) bp.push({ geo: B(Pr.w / 8, 0.22, Pr.len + 0.14), color: k % 2 ? '#22252e' : '#ffd23a', m: mat4((k - 3.5) * Pr.w / 8, 0.32, 0) });
    bp.push({ geo: B(0.5, 7, 0.5), color: '#9aa3b0', m: mat4(0, 5, 0) }); // (판을 매단 막대)
    const block = new THREE.Mesh(merge(bp), vcMat); for (const q of bp) q.geo.dispose();
    block.position.set(Pr.x, Pr.y + 6.5, Pr.z); block.rotation.y = ry; block.name = 'press'; world.add(block);
    devs.presses.push({ Pr, block, y: Pr.y, was: false });
  }
  if (hasX) { // 네거리의 빛 울타리: 내가 달리는 구간의 양옆(가로지르는 길 위)에만 보이는 화살표 띠. 차는 이 띠 밖으로 못 나감 (가로지르는 차는 띠를 지나서 건너감)
    const ftex = () => { const tex = canvasTex(256, 64, (c) => {
      c.clearRect(0, 0, 256, 64); c.fillStyle = 'rgba(40,220,255,.28)'; c.fillRect(0, 0, 256, 64); c.fillStyle = 'rgba(255,255,255,.95)';
      for (let k = 0; k < 4; k++) { const x = 6 + k * 64; c.beginPath(); c.moveTo(x, 8); c.lineTo(x + 20, 8); c.lineTo(x + 44, 32); c.lineTo(x + 20, 56); c.lineTo(x, 56); c.lineTo(x + 24, 32); c.closePath(); c.fill(); }
      c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(0, 0, 256, 4); c.fillRect(0, 60, 256, 4);
    }); tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(3, 1); return tex; };
    for (const q of T.xings) for (const a of [q.i, q.j]) {
      const h = T.hw[a], tex = ftex(), meshes = [];
      for (const sg of [1, -1]) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * h, 1.3), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.75, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }));
        mesh.position.set(T.xs[a] + T.nx[a] * sg * h, T.ys[a] + 0.75, T.zs[a] + T.nz[a] * sg * h); mesh.rotation.y = Math.atan2(-T.tz[a], T.tx[a]); mesh.visible = false; mesh.name = 'xfence'; mesh.renderOrder = 5; world.add(mesh); meshes.push(mesh);
      }
      devs.fences.push({ i: a, meshes, tex });
    }
  }
  yield;
  if (obst.length) { const om = new THREE.Mesh(merge(obst), vcMat); om.name = 'obstacles'; world.add(om); for (const q of obst) q.geo.dispose(); }

  // 나무: 길가에 줄지어 + 떨어진 곳에 흩뿌림 (같은 코스는 언제나 같은 자리). 길가 나무가 빨리 지나가야 속도가 느껴짐
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const spots = [], built = [], free = (x, z, gap) => { for (const pl of T.plazas) if (Math.hypot(x - pl.x, z - pl.z) < pl.r + gap) return false; for (const A of T.areas) if (Track.nearPoly(A, x, z, gap) && Track.polyDist(A, x, z, pdO) < gap) return false; if (inPit(T, x, z, gap)) return false; Track.locate(T, x, z, null, 0, o); if (Math.abs(o.d) < sideOf(T, o) + gap) return false; for (const L of T.links) { Track.locate(L, x, z, null, 0, o); if (!o.end && Math.abs(o.d) < (L.uneven ? Track.halfAt(L, o) : L.half) + (L.rail && L.door ? 6 : L.gate ? 7 : 2)) return false; }
    for (const R of T.trains) { const ax = x - R.x0, az = z - R.z0, u = ax * R.tx + az * R.tz; if (u > -R.L - 14 && u < R.len + R.L + 14 && Math.abs(ax * R.tz - az * R.tx) < 7 + gap * 0.5) return false; } // (철길 · 굴 옆)
    for (const q of built) if (Math.hypot(x - q[0], z - q[1]) < q[2] + gap * 0.5) return false; // (장터 건물 자리)
    if (built.ground && built.ground(x, z) === null) return false; // (장식이 땅 높이를 정한 코스: 물 · 옹벽 자리)
    return true; }; // (레일 옆은 넉넉히 비움: 레일을 타고 가는 화면을 나무가 덮지 않게)
  townView = town ? yield* town.build({ THREE, T, th, world, spinners, flows, vcMat, canvasTex, built, spots, free, hwAt, addCut, lite, land }) : null; // 사막 도시 (towndeco.js)
  { const f = world.userData.before; if (f) scene.onBeforeRender = (r, s, cam) => f(cam); } // 앞 화면 · 뒤 화면 · 중계마다 그리기 직전에 그 카메라로 부름 (먼 나무 고르기: dragondeco.js)
  yield;
  yield* addMerged('props', parts);
  if (!th.campus) for (let s = 8; s < T.len; s += 15) for (const sg of [1, -1]) {
    if (sg > 0) yield;
    if (Track.hidden(T, s)) continue;
    if (sg > 0 && (s > T.len - 110 || s < 14)) continue; // 관중석 자리
    const off = 4.5 + rnd() * 4, p = Track.posAt(T, s + rnd() * 5, sg * (hwAt(s) + off));
    if (free(p.x, p.z, 3.6)) spots.push([p.x, p.z, 0.75 + rnd() * 0.6, off]);
  }
  for (let k = 0; k < 900 && spots.length < (th.tree && th.tree.max != null ? th.tree.max : 300) * (lite ? 0.55 : 1); k++) {
    if (!(k & 15)) yield;
    const x = x0 - 70 + rnd() * (x1 - x0 + 140), z = z0 - 70 + rnd() * (z1 - z0 + 140);
    if (free(x, z, 8)) spots.push([x, z, 0.9 + rnd() * 1.1]);
  }
  const tr = th.tree || { leaf: '#3f9b4b', trunk: '#7a5a3c', r: 2.2, h: 5.5, seg: 6 }, lift = tr.trunk ? 1.4 : 0; // 사막 코스는 줄기 없는 바위
  // 시야: 굽이 안쪽 나무 · 집이 앞길을 가리지 않게 함. 길 위의 눈높이(2.3m)에서 90m 앞까지의 길바닥으로 그은 선(세 줄 × 세 줄)에 걸리는 나무는
  //  그 선 아래로 들어가게 줄이고(작은 나무), 그런 자리에는 집을 짓지 않음. 고가 아래의 나무처럼 선보다 낮은 것은 그대로. (건물 숲인 도심 코스는 빼고)
  const gh = (x, z) => (built.ground ? built.ground(x, z) || 0 : 0), topOf = (lift + tr.h), cap = new Float32Array(spots.length).fill(1e9), capH = new Float32Array(spots.length).fill(1e9);
  if (tr.shape !== 'box') {
    const rT = spots.map((q) => tr.r * q[2] + 0.8), R_H = 4.1 + 0.8; let bx0 = 0, bx1 = 0, bz0 = 0, bz1 = 0;
    const all = spots.map((_, i) => i), NEAR = 130; // 자리마다 둘레 NEAR m 안의 나무만 추려서 봄 (선의 끝이 그보다 멀면 모두 봄)
    for (const C of [T].concat(T.links)) for (let s = 0; s < C.len; s += 6) { // (본 코스 + 지름길 · 갈림길)
      const main = C === T; if (main && Track.hidden(T, s)) continue;
      yield;
      const h0 = Math.max(0, (main ? hwAt(s) : C.half) - 2), PP = [-h0, 0, h0].map((d0) => Track.posAt(C, s, d0)), c0 = PP[1];
      const near = all.filter((i) => Math.abs(spots[i][0] - c0.x) < NEAR && Math.abs(spots[i][1] - c0.z) < NEAR);
      for (const a of [12, 24, 36, 48, 60, 75, 90]) {
        if (main ? (T.p2p && s + a > T.len) || Track.hidden(T, s + a) : s + a > C.len - 1) continue;
        const h1 = Math.max(0, (main ? hwAt(s + a) : C.half) - 2);
        const QQ = [-h1, 0, h1].map((d1) => Track.posAt(C, s + a, d1));
        for (const p of PP) {
          for (const q of QQ) { const ex = q.x - p.x, ez = q.z - p.z, L2 = ex * ex + ez * ez;
            if (Math.abs(q.y - p.y) > 12 || L2 < 1) continue; // (층이 다른 곳)
            bx0 = Math.min(p.x, q.x) - 5; bx1 = Math.max(p.x, q.x) + 5; bz0 = Math.min(p.z, q.z) - 5; bz1 = Math.max(p.z, q.z) + 5;
            for (const i of bx0 > c0.x - NEAR && bx1 < c0.x + NEAR && bz0 > c0.z - NEAR && bz1 < c0.z + NEAR ? near : all) { const sx = spots[i][0], sz = spots[i][1]; if (sx < bx0 || sx > bx1 || sz < bz0 || sz > bz1) continue;
              const t = Math.max(0, Math.min(1, ((sx - p.x) * ex + (sz - p.z) * ez) / L2)), dd = Math.hypot(sx - p.x - ex * t, sz - p.z - ez * t), yL = (p.y + 2.3) * (1 - t) + (q.y + 0.3) * t;
              if (dd < rT[i] && yL < cap[i]) cap[i] = yL; if (dd < R_H && yL < capH[i]) capH[i] = yL; }
          }
        }
      }
    }
    for (let i = 0; i < spots.length; i++) { const sc = spots[i][2], y = gh(spots[i][0], spots[i][1]); if (y + topOf * sc > cap[i] - 0.3) spots[i][2] = Math.max(0.22, Math.min(sc, (cap[i] - 0.3 - y) / topOf)); }
    // 굽이 바깥쪽: 드리프트로 바깥 벽에 붙어 돌면 카메라가 벽 가까이 가므로, 벽에 붙은 나무는 잎이 벽에서 3m는 떨어지게 줄임
    const nearCorner = (x, z) => { Track.locate(T, x, z, null, 0, o); return T.corners.some((c) => c.r < 60 && o.s > c.s0 - 15 && o.s < c.s1 + 15); };
    yield;
    for (const q of spots) if (q[3] && tr.r * q[2] > q[3] - 3 && nearCorner(q[0], q[1])) q[2] = Math.max(0.5, (q[3] - 3) / tr.r);
  }
  const pine = tr.shape === 'pine', round = tr.shape === 'round', palm = tr.shape === 'palm' || round || pine; // 야자수 · 둥근 나무: 줄기와 잎을 한 덩어리로 (색은 정점에)
  const gone = new Set(); // 집을 지을 자리 (나무를 안 심음)
  if (th.river) { // 강: 코스를 가로지르는 물길 (길은 그 위를 다리처럼 건넘)
    const rp = [], rc = [], blue = col(th.river.color || '#3aa7e8'), x = th.river.x, hw2 = th.river.w / 2;
    quad([x + hw2, 0.004, z0 - 200], [x - hw2, 0.004, z0 - 200], [x + hw2, 0.004, z1 + 200], [x - hw2, 0.004, z1 + 200], blue, rp, rc);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); const rm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, color: flatLit, depthWrite: !sunk })); if (sunk) rm.renderOrder = -9; rm.name = 'river'; world.add(rm); // (강도 잔디와 같은 땅바닥)
  }
  if (th.houses) { // 길가의 집들 (나무 몇 그루 자리에)
    const hp = [], wallsC = ['#f3e2c0', '#f6d6c8', '#dfe9f2', '#f1efe6'], roofs = ['#d9534a', '#3f7fd6', '#e8963a', '#6aa84f'];
    spots.forEach(([x, z, sc], i) => { if (i % 3 || i >= 240) return; const k = i / 3 | 0, y = 0; if (th.river && Math.abs(x - th.river.x) < th.river.w / 2 + 4) return;
      if (capH[i] < 6.3 || !free(x, z, 7)) return; // 앞길을 가리는 자리 · 길에 너무 붙은 자리(집 모서리가 벽에 닿음)는 나무로 둠
      hp.push({ geo: B(5, 4.2, 5), color: wallsC[k % 4], m: mat4(x, y + 2.1, z, k * 0.7) }, { geo: B(5.8, 0.9, 5.8), color: roofs[(k * 3) % 4], m: mat4(x, y + 4.65, z, k * 0.7) }, { geo: B(3.6, 0.9, 3.6), color: roofs[(k * 3) % 4], m: mat4(x, y + 5.5, z, k * 0.7) }, { geo: B(1.0, 1.9, 0.2), color: '#7a5326', m: mat4(x + Math.sin(k * 0.7) * 2.5, y + 0.95, z + Math.cos(k * 0.7) * 2.5, k * 0.7) });
      gone.add(i); });
    if (hp.length) yield* addMerged('houses', hp);
  }
  yield;
  { // 줄기와 잎을 한 덩어리로 만들어 찍고, 가까운 것끼리 묶어서 화면 밖의 묶음은 안 그림. box = 건물
    const mid = lift + tr.h / 2, leaf = tr.shape === 'box' ? new THREE.BoxGeometry(tr.r * 2, tr.h, tr.r * 2) : new THREE.ConeGeometry(tr.r, tr.h, tr.seg);
    const geo = pine ? pineGeo(tr) : round ? roundGeo(tr) : palm ? palmGeo(tr) : merge([{ geo: leaf, color: tr.leaf }].concat(tr.trunk ? [{ geo: new THREE.CylinderGeometry(0.35, 0.45, 1.6, 5, 1, true), color: tr.trunk, m: mat4(0, 0.8 - mid, 0) }] : []));
    const mat = palm ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) : instMat, ids = spots.map((_, i) => i).filter((i) => !gone.has(i));
    const each = Kart.clamp(Math.round(2400 / ((geo.index ? geo.index.count : geo.attributes.position.count) / 3)), 20, 70); // 한 묶음의 그루 수 (잎이 많은 나무는 더 잘게)
    for (const list of yield* cluster(ids, spots.map((q) => q[0]), spots.map((q) => q[1]), spots.map(() => 1), each)) {
      const im = new THREE.InstancedMesh(geo, mat, list.length); im.name = 'trees';
      list.forEach((i, k) => { const [x, z, sc] = spots[i]; im.setMatrixAt(k, m.compose(new THREE.Vector3(x, gh(x, z) + mid * sc, z), qt.identity(), new THREE.Vector3(sc, sc, sc))); if (round && tr.leaves) im.setColorAt(k, col(tr.leaves[i % tr.leaves.length])); }); // (그루마다 다른 단풍색)
      im.computeBoundingSphere(); world.add(im);
    }
  }
  yield;
  skidInit(); // 타이어 자국 (코스가 바뀌면 새로)
  // 안 움직이는 것은 자리를 한 번만 계산해 둠 (three는 원래 매 화면 모든 것의 자리를 다시 계산함)
  { const live = new Set([...movers.map((q) => q.mesh), ...spinners, ...devs.trains.flatMap((d) => d.meshes), ...devs.xings.flatMap((d) => d.arms), ...devs.gates.map((d) => d.door), ...devs.presses.map((d) => d.block)]);
    world.traverse((q) => { if (live.has(q) || q.name === 'sky') return; q.updateMatrix(); q.matrixAutoUpdate = false; });
    world.updateMatrixWorld(true); yield;
    // 뒤 화면이 안 보이는 덩어리를 거를 때 쓰는 상자 (drawRear): 안 움직이는 덩어리마다 [가운데 x, y, z, 반 크기 x, y, z]
    if (!th.campus) { const list = [], b3 = new THREE.Box3(), at = new THREE.Vector3(), sz = new THREE.Vector3(), box = []; world.traverse((q) => { if (q.isMesh && q.frustumCulled && !live.has(q) && !(bananas && q === bananas.im)) list.push(q); });
      for (let i = 0; i < list.length; i++) { if (!(i & 7)) yield; const q = list[i], g = q.isInstancedMesh ? q : q.geometry; if (!g.boundingBox) g.computeBoundingBox(); b3.copy(g.boundingBox).applyMatrix4(q.matrixWorld); b3.getCenter(at); b3.getSize(sz); box.push(at.x, at.y, at.z, sz.x / 2, sz.y / 2, sz.z / 2); }
      world.userData.still = { list, box: new Float32Array(box) }; } }
  scene.add(world);
  [scene.fog.near, scene.fog.far] = (lite ? SEE.lite : SEE.full).fog;
  camera.far = scene.fog.far + 5; camera.updateProjectionMatrix(); // 안개가 끝나는 곳부터는 모두 하늘색이라 그 너머는 안 그림 (하늘 그림은 towndeco.js가 이 거리 안에 맞춰 놓음)

  // 미니맵 바탕: 코스 전체를 주행 중 확대 배율로 한 번만 크게 그려 두고, 달릴 때는 내 차 둘레만 잘라서 돌려 보여 줌 (drawMap)
  for (const L of T.links) for (let i = 0; i < L.N; i++) { x0 = Math.min(x0, L.xs[i]); x1 = Math.max(x1, L.xs[i]); z0 = Math.min(z0, L.zs[i]); z1 = Math.max(z1, L.zs[i]); }
  const pad = T.width / 2 + 6, sc = Math.min(MAP_SC, 2048 / (x1 - x0 + 2 * pad), 2048 / (z1 - z0 + 2 * pad)), bd = 5.5; // (아주 큰 코스는 그림이 2048px을 넘지 않게 덜 촘촘히 그리고, 보여 줄 때 늘림) bd: 길 테두리 굵기(양쪽 합)
  mapFit = { sc, ox: (x1 + pad) * sc, oz: (z1 + pad) * sc }; // 위에서 본 모습: 그림 x = -x, 그림 y = -z
  mapBg = document.createElement('canvas'); mapBg.width = Math.ceil((x1 - x0 + 2 * pad) * sc); mapBg.height = Math.ceil((z1 - z0 + 2 * pad) * sc);
  const c = mapBg.getContext('2d');
  c.lineJoin = 'round'; c.lineCap = 'round';
  const path = (C) => {
    c.beginPath();
    if (C === T && T.p2p) { // 편도 코스: 출발선 조금 뒤부터 결승선 조금 뒤까지만
      for (let i = -40, first = true; i * T.ds <= T.fin + 30; i += 2, first = false) { const k = ((i % T.N) + T.N) % T.N, X = mapFit.ox - T.xs[k] * sc, Y = mapFit.oz - T.zs[k] * sc; if (first) c.moveTo(X, Y); else c.lineTo(X, Y); }
      return;
    }
    if (C === T && T.warp) { // 웜홀 코스: 웜홀 사이의 가짜 길은 안 그림
      const wa = Math.round(T.warp.s1 / T.ds) - T.N, wb = Math.round(T.warp.s0 / T.ds);
      for (let w = wa; w <= wb; w++) { const k = ((w % T.N) + T.N) % T.N, X = mapFit.ox - T.xs[k] * sc, Y = mapFit.oz - T.zs[k] * sc; if (w === wa) c.moveTo(X, Y); else c.lineTo(X, Y); }
      return;
    }
    for (let i = 0; i <= C.N; i += 2) { const k = C.open ? Math.min(i, C.N - 1) : i % C.N, X = mapFit.ox - C.xs[k] * sc, Y = mapFit.oz - C.zs[k] * sc; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); } if (!C.open) c.closePath();
  };
  path(T); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = (T.width * sc + bd); c.stroke();
  for (const pl of T.plazas) { c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(mapFit.ox - pl.x * sc, mapFit.oz - pl.z * sc, pl.r * sc + bd / 2, 0, 6.2832); c.fill(); } // 둥근 광장
  for (const L of T.links) if (L.road) { path(L); c.lineWidth = L.width * sc + bd; c.stroke(); } // 갈림길은 본 코스처럼
  path(T); c.strokeStyle = '#4b505c'; c.lineWidth = T.width * sc; c.stroke();
  for (const pl of T.plazas) { c.fillStyle = '#4b505c'; c.beginPath(); c.arc(mapFit.ox - pl.x * sc, mapFit.oz - pl.z * sc, pl.r * sc, 0, 6.2832); c.fill(); }
  if (T.warp) for (const q of [[T.warp.x0, T.warp.z0], [T.warp.x1, T.warp.z1]]) { c.strokeStyle = '#c59bff'; c.lineWidth = 4; c.beginPath(); c.arc(mapFit.ox - q[0] * sc, mapFit.oz - q[1] * sc, 9, 0, 6.2832); c.stroke(); } // 웜홀
  for (const ob of T.obs) if (ob.kind === 'tower' || ob.kind === 'fountain') { c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(mapFit.ox - ob.x * sc, mapFit.oz - ob.z * sc, Math.max(3, ob.r * sc), 0, 6.2832); c.fill(); } // 한가운데의 큰 기둥 · 분수
  for (const L of T.links) { path(L); c.strokeStyle = L.rail ? '#ffd23a' : L.road ? '#4b505c' : '#d9b169'; c.lineWidth = L.rail ? 4 : L.road ? L.width * sc : L.width * sc * 0.8; c.stroke(); }
  for (const R of T.trains) { // 철길: 검정/흰색 점선 (기차는 달릴 때 drawMap이 그 위에 그림)
    const X0 = mapFit.ox - R.x0 * sc, Y0 = mapFit.oz - R.z0 * sc, X1 = mapFit.ox - (R.x0 + R.tx * R.len) * sc, Y1 = mapFit.oz - (R.z0 + R.tz * R.len) * sc;
    c.lineCap = 'butt'; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X1, Y1); c.strokeStyle = '#1d1f27'; c.lineWidth = 6; c.stroke();
    c.setLineDash([7, 7]); c.strokeStyle = '#f4f4f5'; c.lineWidth = 3; c.stroke(); c.setLineDash([]); c.lineCap = 'round';
  }
  // 좁아지는 구간은 가늘게, 자동 이동 구간(레일)은 가는 노란 줄로: 그 구간의 길을 지우고 다시 그림
  const thin = (i) => (Track.hidden(T, i * T.ds) ? 0 : T.rail && T.rail[i] ? 2 : Math.abs(T.hw[i] - T.half) > 0.6 ? 10 : 0);
  for (let i = 0; i < N; i++) {
    const kind = thin(i); if (!kind || thin((i + N - 1) % N) === kind) continue;
    let j = i; while (thin((j + 1) % N) === kind && j - i < N) j++;
    const seg = () => { c.beginPath(); for (let k = i; k <= j + 1; k++) { const q = k % N, X = mapFit.ox - T.xs[q] * sc, Y = mapFit.oz - T.zs[q] * sc; if (k === i) c.moveTo(X, Y); else c.lineTo(X, Y); } };
    c.lineCap = 'butt'; c.globalCompositeOperation = 'destination-out'; seg(); c.lineWidth = (T.width * sc + bd) + 1; c.stroke(); c.globalCompositeOperation = 'source-over';
    if (kind === 2) { seg(); c.strokeStyle = '#ffd23a'; c.lineWidth = 5; c.stroke(); }
    else for (const [color, add] of [['#f4f4f5', bd], ['#4b505c', 0]]) { // 좁은 길: 그 자리의 실제 폭대로 짧게 끊어 그려서, 좁아지고 넓어지는 모양이 그대로 보임
      c.lineCap = 'butt'; c.strokeStyle = color;
      for (let k = i; k <= j; k++) { // (앞뒤 한 칸씩 겹쳐 그려서 굽은 곳에 틈이 안 생김)
        c.lineWidth = 2 * T.hw[k % N] * sc + add; c.beginPath();
        for (let m = Math.max(i, k - 1); m <= Math.min(j + 1, k + 1); m++) { const q = m % N, X = mapFit.ox - T.xs[q] * sc, Y = mapFit.oz - T.zs[q] * sc; if (m === Math.max(i, k - 1)) c.moveTo(X, Y); else c.lineTo(X, Y); }
        c.stroke();
      }
    }
    c.lineCap = 'round';
  }
  Track.mapShapes(T, c, (x) => mapFit.ox - x * sc, (z) => mapFit.oz - z * sc, sc, { edge: '#f4f4f5', road: '#4b505c', grass: (th.ground && th.ground[1]) || '#6ab85c', bd });
  for (const [i0, i1, side] of T.bridges) { // 다리: 위로 지나가는 길을 맨 위에 다시 그림
    if (side < 0 || thin(i0) || thin(i1 % N)) continue;
    const seg = () => { c.beginPath(); for (let i = i0 - 7; i <= i1 + 7; i++) { const k = ((i % T.N) + T.N) % T.N, X = mapFit.ox - T.xs[k] * sc, Y = mapFit.oz - T.zs[k] * sc; if (i === i0 - 7) c.moveTo(X, Y); else c.lineTo(X, Y); } };
    c.lineCap = 'butt'; seg(); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = (T.width * sc + bd); c.stroke();
    c.lineCap = 'round'; seg(); c.strokeStyle = '#4b505c'; c.lineWidth = T.width * sc; c.stroke();
  }
  for (const C of [T, ...T.links]) for (const run of Track.cliffEdges(C, 0.6)) { // 낭떠러지(벽 없는 가장자리): 빨간 점선
    c.beginPath(); run.forEach((q, k) => { const X = mapFit.ox - q[0] * sc, Y = mapFit.oz - q[1] * sc; if (k) c.lineTo(X, Y); else c.moveTo(X, Y); });
    c.lineCap = 'butt'; c.strokeStyle = '#ff4d5e'; c.lineWidth = Math.max(3, bd * 0.8); c.setLineDash([7, 5]); c.stroke(); c.setLineDash([]); c.lineCap = 'round';
  }
  { const X = mapFit.ox - T.xs[0] * sc, Y = mapFit.oz - T.zs[0] * sc, nx = T.tz[0] * T.hw[0] * sc, ny = -T.tx[0] * T.hw[0] * sc; c.lineCap = 'butt'; c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.moveTo(X - nx, Y - ny); c.lineTo(X + nx, Y + ny); c.stroke(); c.lineCap = 'round'; } // 출발선: 길을 가로지르는 흰 줄
  if (T.p2p) { const k = Math.round(T.fin / T.ds); c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(mapFit.ox - T.xs[k] * sc, mapFit.oz - T.zs[k] * sc, 11, 0, 6.283); c.fill(); c.lineWidth = 3; c.strokeStyle = '#20222b'; c.stroke(); } // 결승점
  if (th.campus && window.Campus) yield* joinCampus(th.campus);
  worldKey = keyOf(id, lite);
}
// 원본 캠퍼스 붙이기: 묶음(몇 MB)을 받는 동안 기다렸다가 붙임. 다 못 붙이고 경기가 시작되면(rushing) 길부터 보여 주고, 나머지는 달리는 동안 조금씩 해서(late, chores) 다 되면 한 화면에 바꿈
function* joinCampus(q) {
  const it = campusSteps(q.set, world, lite);
  try { for (;;) { if (rushing) { late = { it, at: 0 }; return; } const r = it.next(); if (r.done) return; yield r.value; } } finally { if (!late || late.it !== it) it.return(); }
}
function* campusSteps(set, mine, light) {
  let pack = null, bad = null, v = null, open = true, done = false;
  try {
    for (let n = 0; !pack; n++) { // 못 받으면 조금 뒤에 다시 (다섯 번까지)
      bad = null; window.Campus.open(set).then((p) => { if (open) pack = p; else p.close(); }, (e) => { bad = e || true; });
      while (!pack && !bad) yield 40;
      if (bad) { console.warn('캠퍼스를 못 받음', bad); if (n >= 4) return; yield 1500 * (n + 1); }
    }
    v = yield* window.Campus.steps({ THREE, renderer, T, pack, lite: light });
    const G = v.group; G.name = 'campus-wait'; G.visible = false; G.traverse((o) => o.updateMatrix()); mine.add(G); G.updateMatrixWorld(true); yield;
    yield* v.shade();
    // 셰이더와 그래픽 카드로 보내기까지 미리 끝내 놓고, 다 되면 한 화면에 바꿈
    const coat = v.paint(mine), all = []; G.traverse((o) => { if (o.isMesh) all.push(o); }); yield* warm(all, G); yield* warm(coat.list.map((q) => q[0]), null, new Map(coat.list));
    coat.put(); G.name = 'campus'; G.visible = true; campus = v; done = true;
    scene.background = new THREE.Color().setRGB(...v.fogC, THREE.SRGBColorSpace); scene.fog.color.copy(scene.background); [scene.fog.near, scene.fog.far] = [420, light ? 1400 : 2600]; camera.far = v.far; camera.updateProjectionMatrix();
    if (mine.userData.fit) { yield; const gs = v.list.filter((q) => q && q.name === 'campus-ground'), ray = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0), p = new THREE.Vector3(); yield* mine.userData.fit((x, z) => { ray.set(p.set(x, 1e3, z), dn); const h = ray.intersectObjects(gs, false); return h.length ? h[0].point.y : -1e9; }); } // 갈림길 이름판을 땅 높이에 맞춤
  } catch (e) { if (done) throw e; console.warn('캠퍼스를 못 붙임', e); }
  finally { open = false; if (!done) { if (v) { mine.remove(v.group); v.dispose(); } else if (pack) pack.close(); } }
}
const dropLate = () => { if (late) { late.it.return(); late = null; } };

// 속도선: 화면 아래쪽 가장자리(길 쪽)에서 뒤로 흐르는 흰 줄. 빠를수록 · 부스터 중일수록 진해짐
let speedFx = null;
function makeSpeedFx() {
  const n = 44, pos = new Float32Array(n * 18), seeds = [];
  for (let i = 0; i < n; i++) seeds.push([Math.PI * (0.96 + 1.08 * Math.random()), 2.4 + Math.random() * 3.2, Math.random(), 3 + Math.random() * 6]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
  const obj = new THREE.Mesh(geo, mat); obj.frustumCulled = false; obj.renderOrder = 10; obj.visible = false;
  camera.add(obj); scene.add(camera);
  speedFx = { obj, pos, n, seeds };
}
function updateSpeedFx(sp, boostK, dt) {
  const slipK = me.slipT > 0 ? 1 : me.slipC / P.SLIP_CHARGE * 0.5; // 슬립스트림: 걸리는 중에는 옅게, 걸리면 진한 하늘색 줄
  const towK = Math.min(1, me.tow / 3) * (1 - slipK); // 견인: 옅은 연두색 줄
  const k = Kart.clamp((sp - P.VMAX * 0.8) / (P.VBOOST - P.VMAX * 0.8), 0, 1) * 0.08 + boostK * 0.03 + slipK * 0.3 + towK * 0.18, f = speedFx;
  if (me.exOn) f.obj.material.color.setRGB(1, 0.62, 1); else f.obj.material.color.setRGB(1 - 0.55 * slipK - 0.35 * towK, 1 - 0.12 * slipK, 1 - 0.35 * towK); // 익시드: 분홍
  f.obj.visible = k > 0.03;
  if (!f.obj.visible) return;
  f.obj.material.opacity = k;
  fxT += dt * sp * 0.045;
  const P_ = f.pos;
  for (let i = 0; i < f.n; i++) {
    const [a, r, ph, len] = f.seeds[i], z = -(2.5 + ((ph + fxT) % 1) * 36), ca = Math.cos(a), sa = Math.sin(a), w = 0.022 * (1 + boostK);
    const x = ca * r, y = sa * r, tx = -sa * w, ty = ca * w, z2 = z - len * (0.6 + boostK * 0.8), o = i * 18;
    P_[o] = x - tx; P_[o + 1] = y - ty; P_[o + 2] = z; P_[o + 3] = x + tx; P_[o + 4] = y + ty; P_[o + 5] = z; P_[o + 6] = x - tx; P_[o + 7] = y - ty; P_[o + 8] = z2;
    P_[o + 9] = x + tx; P_[o + 10] = y + ty; P_[o + 11] = z; P_[o + 12] = x + tx; P_[o + 13] = y + ty; P_[o + 14] = z2; P_[o + 15] = x - tx; P_[o + 16] = y - ty; P_[o + 17] = z2;
  }
  f.obj.geometry.attributes.position.needsUpdate = true;
}

// ---------- 후방 카메라 ----------
// 다른 차가 바로 뒤에 붙으면 화면 위쪽에 뒤를 비추는 작은 화면이 뜸 (길을 막을 때 봄). 거울처럼 좌우가 뒤집혀서,
// 화면에서 왼쪽에 보이는 차는 실제로도 내 왼쪽 뒤에 있음.
// 따로 그려 두었다가 옮기지 않고 본 화면 위에 바로 그림 (그리는 판을 바꾸면 폰이 느려지고, three가 재료마다 셰이더를 매번 다시 고름).
// 좌우는 카메라의 투영을 뒤집어서 바꿈. 그러면 세모의 앞뒤도 뒤집히므로, 그리는 동안만 '앞면'의 방향을 반대로 알려 줌 (mirror)
let rear = null, rearOn = false, rearUntil = 0, rearAt = null, rearTilt = 0, rearT = 0; // rearAt: 뒷거울의 자리 { x, y, w, h } (null이면 다음에 켜질 때 다시 잼), rearTilt: 위아래로 기울인 정도 (뒤차 쪽 비탈)
const rearH = () => Math.round(Kart.clamp(gh * 0.13, 44, 84)), REAR_WIDE = 1.1; // 높이는 화면의 13%. REAR_WIDE: 옆으로 보이는 폭 (띠 끝의 tan, 1.1 = 좌우 48°씩)
// 화면 맨 위에 붙는 얇은 띠: 순위 · 시간 · 버튼 · 지도를 가리지 않는 빈자리 가운데 가장 넓은 곳에, 되도록 화면 한가운데로 (버튼을 옮겨 둔 폰도)
function rearBox() {
  const c = getComputedStyle(els.safe), px = (k) => parseFloat(c[k]) || 0, y = px('paddingTop'), h = rearH(), want = Math.round(Math.min(gw * 0.36, h * 6)), cut = [[-1e4, px('paddingLeft')], [gw - px('paddingRight'), 1e4]];
  for (const e of [document.getElementById('quit'), ...root.querySelectorAll('.place, .time, .map, .drill, .btn')]) { // (quit: 혼자 연습의 '나가기')
    const r = e && e.getBoundingClientRect(); if (!r || !r.width) continue;
    const [a, b, t] = rotated ? [r.top, r.bottom, window.innerWidth - r.right] : [r.left, r.right, r.top]; if (t < y + h) cut.push([a - 6, b + 6]);
  }
  cut.sort((p, q) => p[0] - q[0]); let end = -1e4, best = null;
  for (const [a, b] of cut) {
    if (a > end) { const w = Math.min(want, a - end), x = Kart.clamp((gw - w) / 2, end, a - w), v = w - Math.abs(x + w / 2 - gw / 2) * 0.5; if (!best || v > best.v) best = { x, w, v }; }
    end = Math.max(end, b);
  }
  const w = Math.round(Math.max(best ? best.w : 0, 72)), x = best ? best.x + best.w / 2 : gw / 2, wide = Math.min(REAR_WIDE, w / 170); // (자리가 좁으면 72까지만 줄이고, 뒤차가 너무 작아지지 않게 옆을 덜 비춤)
  rearAt = { x: Math.round(x - w / 2), y, w, h }; Object.assign(els.rear.style, { left: rearAt.x + 'px', width: w + 'px' });
  rear.cam.aspect = w / h; rear.cam.fov = 2 * Math.atan(wide * h / w) * 180 / Math.PI;
}
function makeRear() {
  const cam = new THREE.PerspectiveCamera(56, 384 / 168, 0.3, 220), gl = renderer.getContext(), set = gl.frontFace.bind(gl), flip = (m) => (m === gl.CW ? gl.CCW : gl.CW); let last = gl.CCW, on = false;
  renderer.state.setFlipSided(false); // three가 아는 '앞면'을 처음 값(CCW)으로 맞춤 (그래픽 카드에 물어보면 답이 올 때까지 멈칫함)
  gl.frontFace = (m) => { last = m; set(on ? flip(m) : m); };
  // 손톱만 한 화면에 코스를 통째로 다시 그리지 않게, 안 보이는 덩어리를 그리는 동안만 끔 (trim → 그리기 → back이 끈 것을 그대로 켬)
  //  평소 코스: 상자(worldSteps의 still)가 화면 밖이거나 안개 너머인 것(three는 둥근 공으로 어림해서 많이 놓침)과, 50m보다 먼 자잘한 장식
  //  원본 캠퍼스: 60m보다 먼 유리와 실내. 땅 · 운동장 그림 · 언덕 · 나무 · 하늘 · 건물 겉은 그대로
  const off = [], pl = new Float64Array(24); let n = 0; const hide = (m) => { m.visible = false; off[n++] = m; }, plane = (k, x, y, z, w) => { pl[k] = x; pl[k + 1] = y; pl[k + 2] = z; pl[k + 3] = w; };
  const beyond = (dx, dy, dz, hx, hy, hz, r) => { const x = Math.max(0, Math.abs(dx) - hx), y = Math.max(0, Math.abs(dy) - hy), z = Math.max(0, Math.abs(dz) - hz); return x * x + y * y + z * z > r * r; }; // 상자의 가장 가까운 점이 r보다 먼지
  rear = { cam, mirror: (v) => { on = v; set(v ? flip(last) : last); }, back: () => { while (n) off[--n].visible = true; },
    trim() {
      const p = cam.position;
      if (campus) { for (const m of campus.list) { if (!m || !m.visible || !m.userData.c) continue; const { cat, c, h } = m.userData.c; if ((cat === 'glass' || cat === 'int' || cat === 'glassi') && beyond(c[0] - p.x, c[1] - p.y, c[2] - p.z, h[0], h[1], h[2], 60)) hide(m); } return; }
      const S = world.userData.still; if (!S) return;
      cam.updateMatrixWorld(); const e = cam.matrixWorld.elements, ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect, B = S.box; // 화면의 면 여섯: 먼 쪽 · 카메라 뒤 · 좌우 · 위아래 (안쪽을 보는 방향, 그보다 작으면 바깥)
      plane(0, e[8], e[9], e[10], -cam.far); plane(4, -e[8], -e[9], -e[10], 0); for (let k = 0; k < 8; k += 4) { const g = k ? 1 : -1; plane(8 + k, g * e[0] - tx * e[8], g * e[1] - tx * e[9], g * e[2] - tx * e[10], 0); plane(16 + k, g * e[4] - ty * e[8], g * e[5] - ty * e[9], g * e[6] - ty * e[10], 0); }
      for (let i = 0, o = 0; i < S.list.length; i++, o += 6) { const m = S.list[i]; if (!m.visible) continue;
        const dx = B[o] - p.x, dy = B[o + 1] - p.y, dz = B[o + 2] - p.z, hx = B[o + 3], hy = B[o + 4], hz = B[o + 5]; let out = m.userData.kind === 'fine' && beyond(dx, dy, dz, hx, hy, hz, 50);
        for (let k = 0; k < 24 && !out; k += 4) out = dx * pl[k] + dy * pl[k + 1] + dz * pl[k + 2] + Math.abs(pl[k]) * hx + Math.abs(pl[k + 1]) * hy + Math.abs(pl[k + 2]) * hz < pl[k + 3]; // 상자가 통째로 그 면의 바깥쪽인지
        if (out) hide(m); }
    } };
}
function drawRear(x, y, z, yaw, t) {
  // 뒤 2~24m, 옆 13m 안에 달리는 차가 있는지
  let near = false, best = 1e9, tilt = 0;
  if (inp.go && !finished) {
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    for (const o of others.values()) {
      if (o.p.t < 0 || (o.p.flags & F.DONE)) continue;
      const rx = o.p.dx - x, rz = o.p.dz - z, back = -(rx * sy + rz * cy), side = rx * cy - rz * sy;
      if (back > 2 * CAR && back < 24 && Math.abs(side) < 13 && Math.abs(o.p.y - y) < 6) { near = true; const v = back + 2 * Math.abs(o.p.y - y); if (v < best) { best = v; tilt = Kart.clamp((o.p.y - y) / Math.max(back, 2.5), -0.6, 0.6); } } // (가장 가까운 차. 위아래로 겹친 다른 층의 차는 뒤로 미룸)
    }
  }
  if (itemOn() && items.threat) near = true; // 뒤에서 로켓이 옴
  if (near) rearUntil = t + 900; // 잠깐 떨어져도 0.9초는 유지 (깜빡임 방지)
  const on = t < rearUntil && !!me && !attack; // (타임어택: 반투명 상대는 안 부딪히니 뒤를 볼 까닭이 없음)
  if (on && !rearOn) rearTilt = tilt; else if (best < 1e9) rearTilt += (tilt - rearTilt) * (1 - Math.exp(-Math.min(0.1, (t - rearT) / 1000) * 9)); rearT = t; // 띠가 얇아서 오르막 · 내리막에서는 뒤차가 위아래로 벗어남 → 그쪽으로 부드럽게 기울임
  if (on !== rearOn) { rearOn = on; els.rear.classList.toggle('on', on); }
  if (!on) return;
  if (!rear) makeRear();
  if (!rearAt) rearBox();
  const { x: vx, y: vy, w, h } = rearAt, fog = scene.fog, n0 = fog.near, n1 = fog.far, cam = rear.cam;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  cam.position.set(x - sy * 0.6 * CAR, y + 1.7 * CAR, z - cy * 0.6 * CAR); cam.lookAt(x - sy * 12 * CAR, y + (0.9 + 12 * rearTilt) * CAR, z - cy * 12 * CAR);
  [fog.near, fog.far] = (lite ? SEE.lite : SEE.full).rear; cam.far = fog.far + 5; if (campus) { [fog.near, fog.far] = [n0, n1]; cam.far = lite ? 260 : 520; } cam.updateProjectionMatrix();
  cam.projectionMatrix.elements[0] *= -1; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); // 거울처럼
  const kv = myKart.group.visible, sf = speedFx.obj.visible, pv = puff.obj.visible, ph = puff.shard.visible; myKart.group.visible = false; speedFx.obj.visible = puff.obj.visible = puff.shard.visible = false; fleetCount(fleet.back); // (내 차는 빼고)
  scene.matrixWorldAutoUpdate = false; // 자리는 방금 본 화면을 그리며 다 계산했음
  renderer.setViewport(vx, gh - vy - h, w, h); renderer.setScissor(vx, gh - vy - h, w, h); renderer.setScissorTest(true);
  rear.trim(); rear.mirror(true); renderer.render(scene, cam); rear.mirror(false); rear.back();
  renderer.setScissorTest(false); renderer.setViewport(0, 0, gw, gh);
  scene.matrixWorldAutoUpdate = true; fog.near = n0; fog.far = n1; myKart.group.visible = kv; speedFx.obj.visible = sf; puff.obj.visible = pv; puff.shard.visible = ph; fleetCount(fleet.n);
}

function initRenderer() {
  renderer = new THREE.WebGLRenderer({ antialias: PC || (window.devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance' });
  renderer.domElement.className = castEl ? 'cast' : 'view';
  (castEl || root).insertBefore(renderer.domElement, (castEl || root).firstChild);
  // 그래픽 카드가 한 번 끊겼다 돌아옴(다른 앱에 갔다 온 폰): three가 거의 다 다시 보내지만, 캠퍼스 그림은 보낸 뒤 버렸으므로 그 코스는 다시 지음
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (!T) return; const id = running || !job ? T.id : job.key.split('|')[0], th = (Track.DEFS[id] || {}).theme;
    if (!campus && !late && !(job && th && th.campus)) return; // (대기실에서 짓던 중이어도 이미 보낸 그림은 사라졌음)
    dropJob(); dropLate(); worldKey = warmed = ''; if (running) need(id, lite); else prepare(id, lite); });
  renderer.debug.checkShaderErrors = !!window.__real; // 셰이더마다 오류를 물어보면 그래픽 카드가 다 할 때까지 멈춰 기다림 → 시험 도구(tools/browser.js)에서만
  if (!castEl) makeRear();
  scene = new THREE.Scene();
  scene.background = col(SKY);
  scene.fog = new THREE.Fog(col(SKY), SEE.full.fog[0], SEE.full.fog[1]);
  camera = new THREE.PerspectiveCamera(72, 2, 0.3, SEE.full.fog[1] + 5);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8fa28a, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(30, 60, 20); scene.add(sun);
  scene.traverse((o) => { if (o.isLight) o.layers.enable(WARM); }); // (미리 그려 볼 때도 같은 빛이라야 같은 셰이더가 만들어짐)
  sharedMats();
  makeSpeedFx(); makeFleet(); if (!castEl) makePuff();
  if (window.Items && window.ItemView) items = window.ItemView.make({ THREE, merge, mat4, bananaGeo, BANANA, scene, root, els, others, inp, sfx, now: srvNow, me: () => me, T: () => T, watch: () => watching, myId: () => { const q = api && api.me(); return q ? q.id : null; }, myTotal: () => Track.total(T, ps, myS()), finished: () => finished,
    send: (m) => api.send(m), shake: (v) => { shake = Math.max(shake, v); }, toast: (s, ms) => { setText(els.toast, s); lapToastUntil = performance.now() + ms; }, auto: () => !!api.auto, lit: (n, k) => { keyAt[n ? 2 : 0] = performance.now(); byItem2 = !!n && k === 'boost'; } });
  if (window.LineView && !castEl) line = window.LineView.make({ THREE, Track, scene, camera, root, layer: LINE, liftAt });
}
const itemOn = () => !!(items && items.on);
const LINE = 1; let line = null; // 라인 연습 (lineview.js, 혼자 연습에만 있음): 가장 빠른 봇이 달린 길을 바닥 화살표로. LINE: 앞 화면 카메라만 보는 층(layers) 번호 (뒷거울에는 안 나오게)

// ---------- 조작 ----------
// ---------- 버튼 배치 바꾸기 (폰마다 저장) ----------
// 버튼마다 { x, y, s }: 가운데 위치(게임 화면 가로 · 세로에 대한 비율)와 크기 배율. 없는 버튼은 기본 자리.
const LAYOUT_KEY = 'kp_layout', EDITABLE = ['bL', 'bR', 'bDrift', 'bBoost', 'bBrake', 'bReset', 'bFull', 'bExceed', 'bInst'], FLIP = ['bL', 'bR', 'bDrift', 'bBoost', 'bBrake', 'bExceed', 'bInst']; // (버튼을 더하면 server.js의 LAYOUT_KEYS에도)
const KRR = { bL: { x: .126, y: .665, s: .78 }, bR: { x: .259, y: .746, s: .78 }, bDrift: { x: .851, y: .775, s: .93 }, bBoost: { x: .73, y: .178, s: .86 }, bInst: { x: .75, y: .661, s: .81 }, bReset: { x: .074, y: .44, s: 1 }, bFull: { x: .62, y: .081, s: 1 } }; // '카러플 배치': 카러플 녹화에서 잰 버튼 자리와 크기 (익시드는 빈자리를 저절로 찾아감)
let custom = {}, savedAs = '{}', savedAt = 0, editing = false, editSel = null, editDrag = null, editDone = null; // savedAs · savedAt: 마지막으로 저장한 내용과 바꾼 때
try { const v = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}'); if (v && typeof v === 'object') { custom = v; savedAs = JSON.stringify(v); } savedAt = Number(localStorage.getItem(LAYOUT_KEY + '_at')) || 0; } catch (e) { /* 저장소를 못 쓰는 브라우저 */ }
function saveCustom() { // 버튼을 옮기거나 크기를 바꿨을 때. 바꾼 때도 같이 적어 둠 (서버에 있는 것과 어느 쪽이 나중 것인지 견줄 때 씀)
  const s = JSON.stringify(custom); if (s === savedAs) return; // (편집 화면을 열었다가 그대로 닫은 것은 바꾼 것이 아님)
  savedAs = s; savedAt = Math.max(Date.now(), savedAt + 1); // (폰의 시계를 앞으로 돌려 놓고 바꾼 적이 있어도, 새로 바꾼 것이 언제나 더 나중)
  try { localStorage.setItem(LAYOUT_KEY, s); localStorage.setItem(LAYOUT_KEY + '_at', String(savedAt)); localStorage.removeItem(LAYOUT_KEY + '_by'); } catch (e) { /* 무시 */ }
  window.dispatchEvent(new CustomEvent('kp-layout', { detail: { v: custom, at: savedAt } })); // play.html이 누가 바꿨는지 적고 서버(계정 · 닉네임)에도 저장
}
// 서버에 저장돼 있던 버튼 배치를 받아서 씀 (이 폰의 저장소에는 play.html이 이미 적어 둠)
export function setLayout(v, at) {
  savedAt = at || 0; if (!v || typeof v !== 'object' || JSON.stringify(v) === JSON.stringify(custom)) return;
  custom = v; savedAs = JSON.stringify(v);
  if (root && !root.hidden) layout();
}
function applyLayout() {
  rearAt = null; if (!root || root.hidden) return;
  const sc = getComputedStyle(els.safe), sl = parseFloat(sc.paddingLeft) || 0, sr = parseFloat(sc.paddingRight) || 0, st = parseFloat(sc.paddingTop) || 0, sb = parseFloat(sc.paddingBottom) || 0; // 노치 · 홈바 여백(px)
  for (const cls of EDITABLE) {
    const el = root.querySelector('.' + cls); if (!el) continue;
    for (const k of ['left', 'top', 'right', 'bottom', 'width', 'height', 'fontSize']) el.style[k] = ''; // 기본 자리 · 크기로 되돌린 뒤 재서 기준으로 삼음
    const c = custom[cls]; if (!c || !Number.isFinite(+c.x) || !Number.isFinite(+c.y)) continue;
    const bw = el.offsetWidth, bh = el.offsetHeight, fs = parseFloat(getComputedStyle(el).fontSize) || 14;
    if (!bw) continue;
    const k = Kart.clamp(+c.s || 1, 0.5, 2.2), w = bw * k, h = bh * k;
    const x = Kart.clamp(c.x * gw, sl + w / 2, Math.max(sl + w / 2, gw - sr - w / 2)), y = Kart.clamp(c.y * gh, st + h / 2, Math.max(st + h / 2, gh - sb - h / 2)); // 화면 밖 · 노치 · 홈바 자리로 나가지 않게
    Object.assign(el.style, { width: w + 'px', height: h + 'px', left: (x - w / 2) + 'px', top: (y - h / 2) + 'px', right: 'auto', bottom: 'auto', fontSize: (fs * k) + 'px' });
  }
  root.classList.toggle('low', gh - st - sb < 353); root.classList.toggle('low2', gh - st - sb < 320); // (지도를 조금 줄여야 불꽃 버튼과 안 닿는 높이)
  if (!Object.keys(custom).length) return;
  if (!custom.bExceed) placeExceed(sl, sr, st, sb); if (!custom.bInst) placeInst(sl, sr, st, sb);
}
// 익시드가 생기기 전에 버튼을 옮겨 둔 폰: 부스터를 옮겼거나(왼손 배치 등) 기본 자리가 다른 버튼과 겹치면 부스터 버튼 둘레의 빈자리로 (위쪽부터 돌아가며 찾음)
function placeExceed(sl, sr, st, sb) {
  const el = els.ex, w = el.offsetWidth, h = el.offsetHeight; if (!w) return;
  const box = (e, m) => ({ x: e.offsetLeft - m, y: e.offsetTop - m, r: e.offsetLeft + e.offsetWidth + m, b: e.offsetTop + e.offsetHeight + m });
  const I = els.inst, ir = I.offsetWidth / 2, ix = I.offsetLeft + ir, iy = I.offsetTop + ir, hitI = (x, y) => custom.bInst && Math.hypot(x + w / 2 - ix, y + h / 2 - iy) < w / 2 + ir + 1; // (옮겨 둔 불꽃 버튼과는 둥근 모양 그대로 재서, 진짜로 겹칠 때만 비킴)
  const busy = EDITABLE.filter((c) => c !== 'bExceed' && c !== 'bInst').map((c) => box(root.querySelector('.' + c), 5)); busy.push({ x: gw - sr - 146, y: 0, r: gw, b: st + 168 }, { x: gw / 2 - 80, y: gh - sb - 92, r: gw / 2 + 80, b: gh }); // 지도 · 속도계 자리도
  const free = (x, y) => x >= sl && y >= st && x + w <= gw - sr && y + h <= gh - sb && !hitI(x, y) && !busy.some((q) => x < q.r && x + w > q.x && y < q.b && y + h > q.y);
  if (!custom.bBoost && free(el.offsetLeft, el.offsetTop)) return;
  { const Q = els.boost, w2 = Q.offsetWidth, h2 = Q.offsetHeight; busy.push({ x: Q.offsetLeft - 0.4 * w2 - 5, y: Q.offsetTop - 0.28 * h2 - 5, r: Q.offsetLeft + 0.2 * w2 + 5, b: Q.offsetTop + 0.32 * h2 + 5 }); } // 아이템전의 둘째 칸 (부스터 버튼 왼쪽 위, itemview.js의 .bItem2)
  const B = els.boost, cx = B.offsetLeft + B.offsetWidth / 2, cy = B.offsetTop + B.offsetHeight / 2, side = cx > gw / 2 ? -1 : 1;
  for (let d = (B.offsetWidth + w) / 2 + 28; d < gw * 0.6; d += 24) for (const a of [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.2, -2.2, 3.14]) {
    const x = cx + side * Math.sin(a) * d - w / 2, y = cy - Math.cos(a) * d - h / 2;
    if (free(x, y)) { Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' }); return; }
  }
}
// 순간 부스터 버튼이 생기기 전에 버튼을 옮겨 둔 폰: 부스터 버튼에서 본 자리가 기본 배치와 같은 곳(왼손 배치면 좌우를 뒤집은 곳)에, 거기가 막혔으면 부스터 버튼 둘레의 빈자리에. 둥근 버튼끼리는 원으로 재서 사이사이에도 들어감
function placeInst(sl, sr, st, sb) {
  const el = els.inst, w = el.offsetWidth, r = w / 2; if (!w) return;
  const shape = (e) => { const x = e.offsetLeft, y = e.offsetTop, W = e.offsetWidth, H = e.offsetHeight; return getComputedStyle(e).borderRadius === '50%' ? { x: x + W / 2, y: y + H / 2, r: W / 2 } : { x0: x, y0: y, x1: x + W, y1: y + H }; };
  const busy = EDITABLE.filter((c) => c !== 'bInst').map((c) => root.querySelector('.' + c)).filter((e) => e.offsetWidth).map(shape); busy.push({ x0: gw - sr - 144, y0: 0, x1: gw, y1: st + 166 }, { x0: gw / 2 - 80, y0: gh - sb - 92, x1: gw / 2 + 80, y1: gh }); // 지도 · 속도계 자리도
  const gap = (q, x, y) => (q.r ? Math.hypot(x - q.x, y - q.y) - q.r : Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.y0 - y, 0, y - q.y1))) - r;
  const free = (x, y) => x - r >= sl && x + r <= gw - sr && y - r >= st && y + r <= gh - sb && busy.every((q) => gap(q, x, y) >= 4), put = (x, y) => Object.assign(el.style, { left: (x - r) + 'px', top: (y - r) + 'px', right: 'auto', bottom: 'auto' });
  if (!custom.bBoost && !custom.bDrift && !custom.bExceed && free(el.offsetLeft + r, el.offsetTop + r)) return;
  const B = shape(els.boost), k = els.boost.offsetWidth / 84, side = B.x > gw / 2 ? 1 : -1; if (free(B.x + side * 60 * k, B.y - 54 * k)) { put(B.x + side * 60 * k, B.y - 54 * k); return; }
  for (let d = B.r + r + 6; d < gw * 0.6; d += 8) for (const a of [0.84, 0.5, 1.2, 0.2, 1.57, -0.2, -0.6, -1, -1.57, 2.1, -2.1, 2.7, 3.14]) { const x = B.x + side * Math.sin(a) * d, y = B.y - Math.cos(a) * d; if (free(x, y)) { put(x, y); return; } }
}
// 편집 줄(작게 · 크게 …)이 버튼을 덮으면 그 버튼을 못 잡으므로, 가장 덜 덮는 자리로 옮김 (지금 자리가 괜찮으면 그대로)
function placeBar() {
  const el = root.querySelector('.editbar'), w = el.offsetWidth, h = el.offsetHeight, B = EDITABLE.map((c) => root.querySelector('.' + c)); if (!w) return;
  const cover = (x, y) => B.reduce((a, b) => a + Math.max(0, Math.min(x + w, b.offsetLeft + b.offsetWidth) - Math.max(x, b.offsetLeft)) * Math.max(0, Math.min(y + h, b.offsetTop + b.offsetHeight) - Math.max(y, b.offsetTop)), 0);
  const x0 = el.offsetLeft, y0 = el.offsetTop, L = 12, R = gw - w - 12, C = (gw - w) / 2; let best = cover(x0, y0), at = null;
  for (const y of [8, 54, (gh - h) / 2, gh - h - 8]) for (const x of [x0, C, L, R, (L + C) / 2, (C + R) / 2]) { const v = cover(x, y); if (v < best - 1) { best = v; at = [x, y]; } }
  if (at) { el.style.left = at[0] + 'px'; el.style.top = at[1] + 'px'; }
}
const toLocal = (e) => (rotated ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY }); // 세로로 든 폰은 화면이 돌아가 있음
function centerOf(cls) { const el = root.querySelector('.' + cls); return { x: (el.offsetLeft + el.offsetWidth / 2) / gw, y: (el.offsetTop + el.offsetHeight / 2) / gh, s: (custom[cls] && +custom[cls].s) || 1 }; }
function selectBtn(cls) { editSel = cls; for (const c of EDITABLE) root.querySelector('.' + c).classList.toggle('sel', c === cls); }
function bindEdit() {
  for (const cls of EDITABLE) root.querySelector('.' + cls).addEventListener('pointerdown', (e) => {
    if (!editing) return;
    e.preventDefault(); e.stopImmediatePropagation();
    selectBtn(cls);
    const p = toLocal(e), c = centerOf(cls);
    editDrag = { id: e.pointerId, cls, dx: p.x - c.x * gw, dy: p.y - c.y * gh, s: c.s };
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!editing || !editDrag || e.pointerId !== editDrag.id) return;
    const p = toLocal(e);
    custom[editDrag.cls] = { x: (p.x - editDrag.dx) / gw, y: (p.y - editDrag.dy) / gh, s: editDrag.s };
    applyLayout(); custom[editDrag.cls] = centerOf(editDrag.cls); // 화면 끝에 닿으면 그 자리로 고정
  }, true);
  for (const b of root.querySelectorAll('.editbar b')) b.addEventListener('pointerup', (e) => {
    e.preventDefault(); e.stopPropagation();
    const what = b.dataset.e;
    if (what === 'done') return endEdit();
    if (what === 'reset') { custom = {}; selectBtn(null); }
    else if (what === 'krr') { custom = JSON.parse(JSON.stringify(KRR)); selectBtn(null); }
    else if (what === 'flip') { // 왼손 · 오른손 바꾸기: 아래쪽 조작 버튼을 좌우로 뒤집음 (위쪽의 복귀 · 전체는 그대로). ◀ ▶ 는 서로 자리를 바꿔 순서를 지킴
      const c = {}; for (const cls of FLIP) { c[cls] = centerOf(cls); c[cls].x = 1 - c[cls].x; }
      const l = c.bL, r = c.bR; c.bL = { x: r.x, y: r.y, s: l.s }; c.bR = { x: l.x, y: l.y, s: r.s };
      Object.assign(custom, c);
    }
    else if (editSel) { const c = centerOf(editSel); c.s = Kart.clamp(Math.round((c.s + (what === 'plus' ? 0.1 : -0.1)) * 10) / 10, 0.5, 2.2); custom[editSel] = c; }
    applyLayout(); placeBar(); saveCustom();
  });
}
function editUp(e) { if (editDrag && e.pointerId === editDrag.id) { editDrag = null; placeBar(); saveCustom(); } }
function endEdit() {
  editing = false; editDrag = null; saveCustom();
  if (root) { selectBtn(null); root.classList.remove('edit'); if (!running) root.hidden = true; }
  const cb = editDone; editDone = null; if (cb) cb();
}
// 대기 화면에서 부름: 게임 화면의 버튼만 띄워 놓고 옮기거나 크기를 바꿈
export function editLayout(done) {
  if (running) return false;
  if (!root) buildDom();
  editing = true; editDone = done || null; root.hidden = false; root.classList.add('edit'); selectBtn(null); layout(); placeBar();
  return true;
}
export function layoutInfo() { return { custom, editing, sel: editSel }; }

// 부스터 버튼. 출발 신호 앞뒤로 누른 '첫 번째' 누름은 출발 부스터 판정에 씀:
//  신호에 딱 맞추면(-0.1초 ~ +0.3초) 출발 부스터, 조금 어긋나면(±0.55초 안) 약한 출발 가속, 너무 일찍 누르면 없음
function boostPress() {
  const now = srvNow(), dt = now - goNow();
  if (drill && !drill.starts()) { if (!inp.go) return; } // (다른 구역을 고르고 들어온 기술 연습장: 신호를 기다리는 동안 누른 것은 안 침)
  else if (phase === 'race' && me && Number.isFinite(dt) && !finished && dt < 550 && (ps.lap < 1 || drillGo)) {
    if (startTap) return; // 첫 누름만 인정 (연타 방지)
    startTap = 1;
    startLevel = dt < -350 ? -1 : dt < -100 ? 1 : dt <= 300 ? 2 : 1;
    if (drill) drill.launch(startLevel, dt);
    if (startLevel < 0) { setText(els.toast, '너무 빨리 눌렀어요'); lapToastUntil = performance.now() + 1400; }
    return;
  }
  if (itemOn()) { items.press(0); return; }
  inp.boost = inp.stock = true; // stock: 모아 둔 부스터부터 (열려 있던 순간 부스터는 꺼짐). 모아 둔 것이 없으면 순간 부스터로 (kart.js)
}
// 순간 부스터 버튼 (작은 불꽃): 파랗게 켜져 있을 때만 먹음. 모아 둔 부스터는 절대 안 씀. 꺼져 있을 때 눌러도 잃는 것은 없음
const INST_EARLY = '조금 일러요! 반대쪽 방향키로 끊고 누르세요';
function instPress() {
  if (!me || !inp.go || itemOn()) return;
  if (me.ibT > 0 || me.ibW && !(me.boostT > 0)) { instWant = true; return; }
  if ((me.drift || me.dd) && me.ibArm && !(me.boostT > 0.2)) { setText(els.toast, INST_EARLY); lapToastUntil = performance.now() + 1200; if (drill) drill.early(); }
}
// 계산 한 스텝 앞: 불꽃 버튼을 누른 것을 넣음. 공중에서는 안 나가므로 땅에 닿을 때까지 들고 있음 (그 사이에 때가 지나거나 다시 드리프트하면 없던 일로)
// 큰 버튼과 불꽃 버튼을 거의 같이 누르면 (화면 한 장 안): 순간 부스터가 먼저, 모아 둔 부스터는 바로 다음 스텝에
function instStep() {
  if (stockWait) { stockWait = false; if (inp.go) inp.boost = inp.stock = true; }
  if (!instWant) return; if (!(me.ibT > 0) && me.ibW && !(me.boostT > 0) && inp.go) return; if (!(me.ibT > 0) || !inp.go) instWant = false; else if (!me.air) { instWant = false; stockWait = inp.boost && inp.stock; inp.boost = true; inp.stock = false; }
}
function exceedPress() {
  if (!me || !inp.go) return;
  if (exOff) { setText(els.toast, '이번 판은 익시드를 꺼 뒀어요'); lapToastUntil = performance.now() + 1200; return; } // (키보드로 눌렀을 때)
  const now = performance.now(); if (me.exOn && (now - exAt < 400 || me.ex - me.exU < P.EX_MIN)) return; // 쓰는 중에 누르면 다음 것이 이어짐 (한 번 누르려다 두 번 눌린 것은 빼고)
  if (me.ex < P.EX_MIN) { setText(els.toast, '익시드가 아직 덜 찼어요'); lapToastUntil = now + 900; return; }
  inp.exceed = true;
}
function press(k, down) {
  if (hands()) return; // (1위 영상 · 봇 주행 구경: 내가 누르는 것은 먹지 않음)
  if (drill && down && k !== 'reset') drill.user(); // (시범을 보던 중에 버튼을 누르면 그때부터 내가 운전)
  if (k === 'L') btnL = down; else if (k === 'R') btnR = down;
  else if (k === 'drift') inp.drift = down;
  else if (k === 'brake') inp.brake = down;
  else if (k === 'boost') { if (down) boostPress(); }
  else if (k === 'inst') { if (down) instPress(); }
  else if (k === 'exceed') { if (down) exceedPress(); }
  else if (k === 'item2') { if (down && itemOn()) items.press(1); }
  else if (k === 'reset') { if (down) doReset(); }
  inp.steer = ((btnR || keyR) ? 1 : 0) - ((btnL || keyL) ? 1 : 0);
}
function bindInput() {
  // 버튼: 어느 손가락(pointerId)이 어느 버튼을 누르고 있는지 기억해 두고, 그 손가락이 떨어지면 버튼을 풂.
  // 손가락이 떨어졌다는 소식이 버튼에 안 오는 경우(전체화면 전환 · 화면 회전 · 알림 등)에도 풀리도록 창 전체에서도 지켜봄.
  const release = (id) => {
    const el = held.get(id); if (!el) return;
    held.delete(id);
    for (const other of held.values()) if (other === el) return; // 같은 버튼을 다른 손가락이 아직 누르고 있음
    if (el.classList.contains('on')) { el.classList.remove('on'); press(el.dataset.k, false); }
  };
  for (const el of root.querySelectorAll('.btn[data-k]')) {
    el.addEventListener('pointerdown', (e) => { if (editing) return; e.preventDefault(); if (el.dataset.k === 'item2') e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (err) { /* 일부 브라우저 */ } held.set(e.pointerId, el); el.classList.add('on'); press(el.dataset.k, true); });
    el.addEventListener('lostpointercapture', (e) => release(e.pointerId));
  }
  const lift = (e) => {
    if (editing) { editUp(e); return; }
    release(e.pointerId);
    if (e.type === 'pointerup') { if (Sfx) Sfx.unlock(); if (running && held.size === 0 && e.target && e.target.closest && e.target.closest('#game .btn[data-k]')) tryFullscreen(); } // 전체화면은 손가락을 '뗄 때'만 허락됨. 다른 버튼을 누르고 있는 동안에는 바꾸지 않음 (전환 중에 누름이 끊기기 때문)
  };
  window.addEventListener('pointerup', lift, true); window.addEventListener('pointercancel', lift, true);
  const noFingers = (e) => { if (e.touches.length === 0 && held.size) releaseTouch(); }; // 화면에 손가락이 하나도 없으면 눌린 버튼도 없어야 함
  window.addEventListener('touchend', noFingers, true); window.addEventListener('touchcancel', noFingers, true);
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange', 'orientationchange', 'pagehide']) window.addEventListener(ev, releaseTouch);
  document.addEventListener('fullscreenchange', releaseTouch); document.addEventListener('webkitfullscreenchange', releaseTouch);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  const inBox = (e) => e.target && e.target.closest && e.target.closest('.result .box'); // 결과 상자는 손가락으로 굴리고 누를 수 있게 (나머지 게임 화면은 스크롤 · 확대를 막음)
  root.addEventListener('touchstart', (e) => { if (!inBox(e)) e.preventDefault(); }, { passive: false });
  root.addEventListener('touchmove', (e) => { if (!inBox(e)) e.preventDefault(); }, { passive: false });
  const key = (e, down) => {
    if (!running) return;
    const c = e.code;
    if (hands() && /^(Arrow(Left|Right|Down|Up)|Key[ADSZXVECRW]|Shift(Left|Right)|Space|ControlLeft)$/.test(c)) { e.preventDefault(); return; }
    if (drill && down && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { if (drill.key(c)) { e.preventDefault(); return; } if (/^(Arrow(Left|Right|Down|Up)|Key[ADSZXVEW]|Shift(Left|Right)|Space|ControlLeft)$/.test(c)) drill.user(); }
    if (c === 'ArrowLeft' || c === 'KeyA') keyL = down;
    else if (c === 'ArrowRight' || c === 'KeyD') keyR = down;
    else if (c === 'ShiftLeft' || c === 'ShiftRight' || c === 'KeyZ') inp.drift = down;
    else if (c === 'ArrowDown' || c === 'KeyS') inp.brake = down;
    else if (c === 'Space' || c === 'KeyX' || c === 'ControlLeft') { if (down && !e.repeat) boostPress(); }
    else if (c === 'ArrowUp' || c === 'KeyW') { if (down && !e.repeat) instPress(); } // (가속은 자동이라 비어 있던 키)
    else if (c === 'KeyV' || c === 'KeyE') { if (down && !e.repeat) exceedPress(); }
    else if (c === 'KeyC') { if (down && !e.repeat && itemOn()) items.press(1); }
    else if (c === 'KeyL') { if (down && !e.repeat && line) line.toggle(); }
    else if (c === 'KeyR') { if (down && !e.repeat) doReset(); }
    else if (c === 'KeyF') { if (down && !e.repeat && window.__fs) window.__fs.toggle(); }
    else if (c === 'KeyM') { if (down && !e.repeat && Sfx) Sfx.setMuted(!Sfx.muted()); }
    else return;
    e.preventDefault();
    inp.steer = ((btnR || keyR) ? 1 : 0) - ((btnL || keyL) ? 1 : 0);
  };
  window.addEventListener('keydown', (e) => key(e, true));
  window.addEventListener('keyup', (e) => key(e, false));
  window.addEventListener('blur', releaseAll);
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  // 전체화면 버튼 (지원하지 않는 브라우저에서는 숨김) · PC는 F 키
  els.full = root.querySelector('.bFull');
  if (!window.__fs || !window.__fs.supported) els.full.style.display = 'none';
  els.full.addEventListener('pointerup', (e) => { if (editing) return; e.preventDefault(); fsTried = true; window.__fs.toggle(); });
  bindEdit();
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { syncFullBtn(); setTimeout(layout, 150); });
}
function releaseAll() {
  held.clear();
  keyL = keyR = btnL = btnR = false; inp.steer = 0; inp.drift = false; inp.brake = false; inp.boost = false; instWant = stockWait = false;
  if (root) for (const el of root.querySelectorAll('.btn.on')) el.classList.remove('on');
}
// 손가락으로 누른 버튼만 모두 풂 (키보드로 누르고 있는 것은 그대로)
function releaseTouch() {
  held.clear();
  if (root) for (const el of root.querySelectorAll('.btn.on')) { el.classList.remove('on'); press(el.dataset.k, false); }
}
let fsTried = false;
function tryFullscreen() { // 폰: 처음 버튼을 누를 때 저절로 전체화면 (한 경기에 한 번만 시도). 그 뒤로는 화면의 '전체' 버튼으로 켜고 끔
  if (fsTried || PC || inp.go) return; fsTried = true; // (달리는 중에는 안 바꿈: 화면이 바뀌는 순간 누르고 있던 버튼이 풀림. 출발 전에 아무 버튼이나 누르면 켜짐)
  if (window.__fs) window.__fs.enter();
}
function syncFullBtn() { if (els.full) setText(els.full, window.__fs && window.__fs.now() ? '창' : '전체'); }
// 내 진행 거리 (위아래로 겹친 코스의 갈림길 위에서는 본 코스로 친 거리)
// 내가 달리는 길(본 코스나 갈림길)이 m미터 앞에서 가는 방향
const roadYaw = (m) => { const k = T.links.length ? Track.linkAt(T, me.x, me.z, gTmp, 0, me.ly) : -1, C = k >= 0 ? T.links[k] : T, n = Math.round(((k >= 0 ? gTmp.s : me.s) + m) / C.ds), i = C.open ? Math.max(0, Math.min(C.N - 1, n)) : ((n % C.N) + C.N) % C.N; return Math.atan2(C.tx[i], C.tz[i]); };
const myS = () => Track.progress(T, me.x, me.z, me.ly, me.s, me.d);

// 복귀: 코스 가운데 쪽으로 돌아가 정면을 보고 다시 출발 (벽에 끼었을 때). 1.5초 동안은 다른 차와 부딪히지 않음.
function doReset() {
  if (drill) drill.user();
  if (attack) { if (me && inp.go && !attack.watch) attack.reset(); return; } // (다음 스텝에서 옮기고 적어 둠)
  const now = performance.now();
  if (!me || !inp.go || now - resetAt < 3000 || me.fallT > 0) return; // (떨어지는 중에는 곧 저절로 다시 출발함)
  resetAt = keyAt[3] = now;
  if (drill && drill.yard()) { drill.key('Minus'); return; } // (자유 연습 마당: 담 너머 길이 아니라 마당 처음 자리로)
  { const c = me; me = Kart.comeback(c, T); me.nov = c.nov; if (teamOn) window.Team.keep(me, c); }
  px = me.x; py = me.y; pz = me.z; pyaw = me.yaw;
  if (drill) drill.lost();
}
// 연습장: 내 차를 c로 바꿔서 그 자리로 옮김 (카메라도 바로 따라감)
function putCar(c) {
  c.inf = me.inf; me = c; me.y = Track.groundAt(T, c.x, c.z, null, gTmp, null); px = me.x; py = me.y; pz = me.z; pyaw = camYaw = me.yaw; camY = me.y; camBoost = 0; camRoll = 0; wrongT = 0;
}

// ---------- 시계 ----------
// 지금의 서버 시각(추정). 출발 신호와 다른 차 위치 계산에 씀. lagMs = 서버에서 나까지 오는 데 걸리는 시간(핑의 절반):
// clockOff는 '가장 빨리 도착한 소식' 기준이라 그만큼 늦게 잡히므로 더해 줌 (폰마다 통신 지연이 달라도 같은 시계를 보게)
const srvNow = () => (castEl || castOn ? castAt : attack ? attack.now() : performance.now() - clockOff + lagMs); // (중계 화면: 보고 있는 장면의 시각. 다시 보기에서는 지난 시각)
// 지금 내 화면의 계산(물리)이 가리키는 시각. 계산은 1/120초 단위로 나아가서 실제 시각보다 조금 뒤에 있음.
// 다른 차의 위치를 이 시각에 맞추고, 내 위치를 알릴 때도 이 시각을 붙여야 서로의 화면에서 차 사이 거리가 같게 보임
const simNow = () => (Number.isFinite(simT) ? simT : srvNow());

// 경기 시계로 움직이는 장치의 그림을 지금 시각에 맞춤: 기차 자리, 건널목 차단기 · 경보등 · 종소리, 셔터와 등, 네거리 빛 울타리
function moveDevices(dt, t) {
  if (!devs || !T.timed && !devs.fences.length) return;
  const rt = (srvNow() - (goAt || 0)) / 1000; if (!Number.isFinite(rt)) return;
  for (const d of devs.trains) {
    const R = d.R, base = (((rt - R.ph) % R.period) + R.period) % R.period;
    for (let k = 0; k < d.meshes.length; k++) { const u = (base + k * R.period) * R.v, m = d.meshes[k]; m.visible = u - R.L < R.len; if (m.visible) m.position.set(R.x0 + R.tx * u, 0, R.z0 + R.tz * u); }
  }
  for (const d of devs.xings) {
    const busy = Track.xingBusy(T, d.R, d.X, rt, Track.WARN), want = busy ? 0 : 1;
    d.k += Kart.clamp(want - d.k, -dt / 0.7, dt / 0.9); // 차단기: 0.7초에 내려오고 0.9초에 올라감
    for (const a of d.arms) a.rotation.z = d.k * 1.35;
    const bl = busy ? Math.floor(t / 240) % 2 : -1;
    d.lampM[0].color.setHex(bl === 0 ? 0xff2a1f : 0x4a1512); d.lampM[1].color.setHex(bl === 1 ? 0xff2a1f : 0x4a1512);
    if (busy && me && !castOn && t - devs.bellAt > 480 && Math.hypot(me.x - d.X.x, me.z - d.X.z) < 130) { devs.bellAt = t; sfx('bell'); } // 가까운 건널목의 종소리
  }
  for (const d of devs.gates) {
    const G = d.G; Track.gateState(G, rt, gSt);
    d.door.position.y = d.y + (gSt.open ? Math.min(1, gSt.since / 0.3, gSt.left / 0.4) : 0) * 4.45; // 닫히기 0.4초 전부터 내려옴
    const lit = gSt.open ? Math.ceil(gSt.left / (G.open / 5)) : 0, blink = !gSt.open && gSt.left < 0.6 && Math.floor(t / 120) % 2; // (닫혀 있다가 곧 열릴 때는 깜빡임)
    for (let k = 0; k < 5; k++) d.lamps[k].material.color.setHex(gSt.open ? (k < lit ? 0x3bf07a : 0x1c2a1f) : blink ? 0x4a1512 : 0xff2a1f);
  }
  for (const d of devs.presses) { // 프레스: 경기 시계로 오르내림. 내 가까이에서 쿵 내려오면 소리
    Track.pressState(d.Pr, rt, pSt); d.block.position.y = d.y + pSt.h * 6.5;
    const hit = pSt.h === 0; if (hit && !d.was && me && !castOn && Math.hypot(me.x - d.Pr.x, me.z - d.Pr.z) < 70) sfx('wall'); d.was = hit;
  }
  const eye = castEl || castOn ? castEye : me; // (중계 화면: 보고 있는 차)
  for (const f of devs.fences) { // 내가 그 구간으로 네거리에 다가가는 동안(150m 앞 ~ 지나서 30m)만 보임
    let di = f.i - (eye && eye.hi >= 0 ? eye.hi : 0); if (di > T.N / 2) di -= T.N; else if (di < -T.N / 2) di += T.N;
    const on = !!eye && di > -30 && di < 150;
    for (const m of f.meshes) m.visible = on;
    if (on) f.tex.offset.x = -((t * 0.0011) % 1);
  }
}

// 스스로 움직이는 장식과 지형지물
function moveScenery(t) {
  for (const q of spinners) q.rotation.z = (t / 1000 * q.userData.w) % 6.2832; // 바람탑의 바람개비
  for (const q of flows) q.tex.offset.y = 1 - (t / 1000 * q.k) % 1;
  if (movers.length) { T.t0 = goAt || 0; Track.moveObs(T, srvNow()); for (const q of movers) { if (q.ob.kind === 'jar') { rollJar(q); continue; } if (q.ob.kind === 'bell') { swingBell(q); continue; } q.mesh.position.set(q.ob.x, q.ob.y, q.ob.z); q.mesh.rotation.y = q.ob.kind === 'top' ? (srvNow() / 1000 * 9) % 6.2832 : Math.atan2(q.ob.vx, q.ob.vz); } } // 빙빙 도는 지형지물 (팽이는 제자리에서도 빠르게 돎)
}
// 타임어택의 반투명 상대: 내 차와 같은 스텝까지 달린 차(g.car)를 그대로 놓음. 내 차에 가까울수록 더 옅게 (앞을 안 가리게)
function ghostPose(o, g, dt) {
  const p = o.p, k = o.kart; if (!g || !g.on) { p.t = -1; return; }
  const c = g.car; p.t = 0; p.x = p.dx = c.x; p.z = p.dz = c.z; p.yaw = p.dyaw = c.yaw; p.vx = c.vx; p.vz = c.vz; p.y = c.y; p.gy = c.air || c.fallT > 0 ? c.ly : c.y; p.hi = c.hi; p.flags = Kart.flagsOf(c) & ~F.GHOST;
  o.lap = g.ps.lap; o.next = g.ps.next; o.s = g.s; if (g.done) p.flags |= F.DONE;
  const far = Math.hypot(c.x - me.x, c.z - me.z, c.y - me.y), v = Kart.clamp((far - 1.2) / 6, 0, 1) * 0.42; k.op = (k.op || 0) + (v - (k.op || 0)) * Math.min(1, dt * 8);
  k.body.material.opacity = k.op; k.flame.children[0].material.opacity = k.op; if (k.op < 0.03) p.t = -1;
}
// 1위 영상 · 봇 주행 구경: 그 사람 · 봇이 누른 버튼을 켜서 보여 줌 (b: attack.js의 버튼 숫자). 잠깐 누르는 버튼은 keyAt(누른 때: 부스터 · 익시드 · 둘째 아이템 · 복귀 · 순간 부스터)부터 잠깐 켜 둠
const hands = () => !!(attack && attack.watch || api && api.auto); // 다른 손이 모는 중
const keyAt = [-1e9, -1e9, -1e9, -1e9, -1e9], CAPS = { '←': 'bL', '→': 'bR', Shift: 'drift', '↓': 'brake', Space: 'boost', '↑': 'inst', V: 'ex', C: 'item2', R: 'reset' }; let caps = {}, byItem2 = false; // caps: 컴퓨터의 키보드 안내 줄에서 그 버튼의 키, byItem2: 다음에 나갈 부스터는 봇이 둘째 칸으로 쓴 것
function lightKeys(b) {
  const on = (k, v) => { els[k].classList.toggle('on', v); if (caps[k]) caps[k].classList.toggle('on', v); }; on('bL', (b & 3) === 0); on('bR', (b & 3) === 2); on('drift', !!(b & 4)); on('brake', !!(b & 8));
  const t = performance.now(); if (b & 16) keyAt[0] = t; if (b & 32) keyAt[1] = t; if (b & 1024) keyAt[itemOn() ? 0 : 4] = t; on('inst', t - keyAt[4] < 180); on('boost', t - keyAt[0] < 180); on('ex', t - keyAt[1] < 180); on('item2', t - keyAt[2] < 180); on('reset', t - keyAt[3] < 400);
}
// 봇이 지금 누르고 있는 버튼. 부스터 · 익시드는 눌러서 나간 때만 (봇은 익시드가 덜 찬 동안에도 자꾸 눌러 봄). 둘째 칸의 부스터가 나간 것이면 큰 버튼은 안 켬. 1024: 순간 부스터 (attack.js의 B.INST. 아이템전은 큰 버튼이 대신함)
function botKeys() {
  if (!inp.go) return 1; let e = me.ev; if (byItem2 && e & 1) { byItem2 = false; e &= ~(1 | 32768); }
  return (inp.steer < -0.3 ? 0 : inp.steer > 0.3 ? 2 : 1) | (inp.drift ? 4 : 0) | (inp.brake ? 8 : 0) | (e & (1 | 32768) ? 16 : 0) | (e & 65536 ? 32 : 0) | (e & 4096 ? 1024 : 0);
}
// 컴퓨터: 키보드 안내 줄의 키마다 불이 들어오게 나눔 (구경이 아니면 도로 한 줄로)
function capKeys() {
  caps = {}; const s = els.keys.textContent; els.keys.textContent = s; if (!PC || !api.auto) return;
  els.keys.innerHTML = s.replace(/[←→↓↑]|[A-Za-z]+/g, '<kbd>$&</kbd>'); for (const k of els.keys.children) caps[CAPS[k.textContent]] = k;
}
// 다른 차 하나를 그 자리에 놓음 (back: 이만큼(초) 뒤로 당겨 그림). 말린 길 위면 true (wS0에 그 면의 축)
function showOther(o, back, t, dt) {
  const p = o.p, x = p.dx - p.vx * back, z = p.dz - p.vz * back, air = p.y - p.gy;
  showKart(o.kart, x, p.y, z, p.dyaw, p.flags, 0, t, air, dt);
  const rolled = warpKart(o.kart.group, x, z, p.hi, p.dyaw, air, wS0);
  if (!o.kart.ghost) skidCar(o.kart, skidOn(p.flags) && air < 0.3 && Math.hypot(p.vx, p.vz) > 4);
  o.kart.vx = p.vx; o.kart.vz = p.vz; o.kart.wx = x; o.kart.wz = z;
  return rolled;
}

const leanOther = (o, t, dt) => leanKart(o.kart, null, o.kart.wx, o.p.y, o.kart.wz, o.p.gy, o.p.dyaw, o.p.flags, o.p.hi, t, dt); // 길 끝에 걸쳐 기운 모습 (showOther 다음에)

// ---------- 매 화면 ----------
function frame(v) {
  if (!running) return;
  raf = requestAnimationFrame(frame);
  const beat = v - lastV; if (beat < half) return; lastV = v;
  const t = performance.now(), ft = Math.abs(t - v) < 100 ? v : t; // ft: 이 장의 시각. 브라우저가 알려 준 화면 박자(v)를 씀. (우리 차례가 온 시각 t로 재면, 폰이 조금만 바빠도 차가 한 장씩 덜 가고 더 가서 떨려 보임)
  const ms = ft - lastT; lastT = ft;
  let dt = ms / 1000; if (!(dt > 0)) dt = 0; if (dt > 0.25) dt = 0.25;
  if (attack && ms > 250) attack.lost(ms - 250); // (화면이 멈춘 동안은 경기 시계도 멈추고, 그만큼은 기록에 더함)
  if (job || late) { if (!laying(t)) chores(inp.go ? 3 : brewing ? 16 : 8); qt.n = qt.sum = qt.drop = qt.fast = qt.beat = 0; qt.skip = t + 400; } // 대기실에서 못 끝낸 준비를 조금씩 (그동안은 느려도 선명도 탓이 아님)
  if (ms > 0) tuneQuality(ms, t, beat);
  if (ms > gapMax && ms < 3000) gapMax = ms;
  frames++;
  if (t - fpsAt >= 1000) {
    fpsShown = Math.round(frames * 1000 / (t - fpsAt)); frames = 0; fpsAt = t;
    const stall = gapMax >= 70 ? Math.round(gapMax) : 0;
    setText(els.perf, fpsShown + 'fps' + (pingMs == null ? '' : ' · ' + pingMs + 'ms') + (stall ? ' · 멈춤 ' + stall + 'ms' : ''));
    const bad = fpsShown < 30 || (pingMs != null && pingMs > 80) || stall >= 120;
    els.perf.style.color = bad ? '#ff8a8a' : ''; els.perf.style.opacity = bad ? '1' : '';
    gapMax = 0;
  }
  if (!me || !T) { renderer.render(scene, camera); return; }

  const now = srvNow() - (castEl || castOn ? 0 : t - ft), synced = Number.isFinite(now);
  clockOff += dt * 0.3;
  if (job && worldKey !== job.key) { hud(t, now, 0); return; } // 아직 짓는 중: 출발 숫자만
  inp.go = phase === 'race' && synced && now >= goNow() && !finished;
  if (watching && phase === 'result') { if (cast.frame(t, ms)) return; setWatch(false); } // 다시 보기: 주행 계산은 쉼
  if (inp.go && startLevel > 0) { // 출발 부스터 적용
    if (attack) attack.boost(startLevel); else Kart.startBoost(me, startLevel);
    setText(els.toast, startLevel >= 2 ? '출발 부스터!' : '출발 가속 (조금 어긋남)'); lapToastUntil = t + 1500;
    startLevel = 0;
  }
  { const inf = infOn && !itemOn(); me.inf = inf ? 1 : 0; if (inf) me.boosters = P.BOOSTERS_MAX; } // 무한 부스터 모드 (아이템전에서는 안 씀)
  // 슬립스트림: 앞차 바로 뒤에 붙어 달리고 있는지
  wakeList.length = 0;
  if (inp.go && !attack) for (const o of others.values()) { if (o.p.t < 0 || (o.p.flags & F.DONE)) continue; const q = o.wake || (o.wake = { x: 0, z: 0, vx: 0, vz: 0, y: 0 }); q.x = o.p.dx; q.z = o.p.dz; q.vx = o.p.vx; q.vz = o.p.vz; q.y = o.p.y; wakeList.push(q); }
  Kart.wake(me, wakeList, dt);
  if (!watching && !attack) { // 견인: 1등과 벌어진 만큼 (중계를 보는 동안은 stage.draw가)
    const lead = towPets(dt, (o) => Track.run(T, o, o.s), inp.go ? Track.run(T, ps, myS()) : -1), was = me.tow > 0.4;
    Kart.tow(me, inp.go && towOn ? Track.behind(T, lapsTotal, lead, ps, myS()) : 0, dt);
    if (me.tow > 0.4) { if (!was && (!towTold || t - towGone > 20000)) { towTold = true; const q = Kart.petOf(me.pet); setText(els.toast, '견인! ' + q.name + q.sub + ' 끌어 줘요'); lapToastUntil = t + 1600; sfx('mini'); } towGone = t; }
  }
  if (attack && inp.go && !attack.going()) acc = (now - goAt) / 1000; else acc += dt; // (타임어택: 0번째 스텝이 꼭 출발 신호에서 시작하게)
  let steps = 0;
  while (acc >= P.H && steps < 30) {
    acc -= P.H; steps++;
    px = me.x; py = me.y; pz = me.z; pyaw = me.yaw;
    T.now = srvNow(); T.t0 = goAt || 0; // (빙빙 도는 지형지물의 자리를 모든 폰이 같은 시각으로 계산. t0: 경기 시계의 0초 = 출발 신호 → 기차 · 셔터 · 화물차)
    instStep();
    T.noEx = exOff;
    if (attack) { attack.step(me, inp); ps = attack.ps() || ps; continue; } // (타임어택: 적으면서 달리기 · 다시 달리기 · 반투명 상대까지 한 스텝)
    if (api.auto) api.auto.before(me, inp, T); // (연습 화면의 '봇 주행 구경': 내 차를 봇이 운전)
    if (drill) { drill.before(me, inp); const ev = me.ev; me.ev = 0; Kart.step(me, inp, T); const all = ev | me.ev; drill.after(me, inp); me.ev = all; } // (연습장: 이번 스텝에 생긴 일만 판정에 넘김)
    else if (teamOn) window.Team.step(me, inp, T);
    else Kart.step(me, inp, T);
    if (api.auto) api.auto.after(me, inp, T);
    if (watching) continue; // (중계를 보는 동안 다른 차의 자리는 cast.js가 정함)
    if (itemOn()) items.step();
    for (const [id, o] of others) {
      Kart.proxyStep(o.p, P.H, now, T);
      if (!bumpOn || !inp.go || me.ghostT > 0 || o.p.t < 0 || (o.p.flags & (F.GHOST | F.DONE))) continue;
      Kart.collide(me, o.p, hitRes, now);
      if (hitRes.hit) {
        sfx('hit');
        const j = Math.hypot(hitRes.jx, hitRes.jz); if (j * 0.03 > shake) shake = Math.min(0.5, j * 0.03);
        // 상대 폰이 못 느꼈을 수도 있으니 서버에 알림 (같은 상대는 0.2초에 한 번)
        if (now - (lastHit.get(id) || -1e9) > 200) api.send({ t: 'bump', to: id, j: [hitRes.ox, hitRes.oz] }); // (상대가 받은 충격: 무게에 따라 나뉨)
        lastHit.set(id, now);
      }
    }
    if (inp.go && !Track.linkPass(T, ps, me.x, me.z, me.ly, me.s, me.d) && Track.advance(T, ps, myS())) { /* 출발선 통과: 표시는 서버의 lap 소식으로 */ }
  }
  T.noEx = false; // (T는 혼자 연습의 기록 확인도 같이 쓰는 것이라, 주행 계산이 끝나면 되돌림)
  if (attack) { if (acc > P.H) attack.lost(acc * 1000); if (attack.ban) T.banGone.set(attack.ban); for (const [id, o] of others) ghostPose(o, attack.ghosts.get(id), dt); if (attack.watch) lightKeys(attack.keys); }
  if (api.auto) lightKeys(botKeys());
  if (acc > P.H) acc = 0; // 너무 밀렸으면 버림 (아주 느린 순간)
  if (watching) { me.hit = 0; me.ev = 0; }
  if (me.hit > 6 && me.hit * 0.02 > shake) shake = Math.min(0.4, me.hit * 0.02);
  if (me.hit > 5) sfx('wall');
  if (me.ev) { // 부스터 · 점프 · 착지 · 발판: 소리가 나고 화면이 한 번 흔들림
    if (me.ev & 256) { px = me.x; py = me.y; pz = me.z; pyaw = me.yaw; camYaw = me.yaw; camY = me.y; shake = Math.max(shake, 0.25); sfx('pad'); setText(els.toast, '웜홀!'); lapToastUntil = t + 1100; } // 웜홀: 화면도 바로 옮김
    if (me.ev & 512) { shake = Math.max(shake, 0.5); sfx('squash'); setText(els.toast, '납작!'); lapToastUntil = t + 1300; } // 기차 · 셔터에 깔림
    if (me.ev & 2048) { // 낭떠러지에서 떨어짐: 카메라가 떨어진 자리 바로 위로 올라가 골짜기로 떨어지는 차를 내려다봄
      const sp = Math.hypot(me.vx, me.vz), dx = sp > 2 ? me.vx / sp : Math.sin(me.yaw), dz = sp > 2 ? me.vz / sp : Math.cos(me.yaw);
      fallFrom = camera.position.clone(); const fx = me.x - dx * 2, fz = me.z - dz * 2; fallCam = new THREE.Vector3(fx, me.y + Math.min(5, roadAbove(fx, me.y, fz) - 1), fz); fallAt = t;
      shake = Math.max(shake, 0.2); sfx('fall'); setText(els.toast, me.ffl > -1e8 && !T.ledge && !(T.gap && me.hi >= 0 && T.gap[me.hi]) ? '코스 밖!' : '추락!'); lapToastUntil = t + 1500;
    }
    if (me.ev & 1024) { px = me.x; py = me.y; pz = me.z; pyaw = me.yaw; camYaw = me.yaw; camY = me.y; fallCam = null; sfx('mini'); } // 조금 뒤쪽에서 다시 출발: 화면도 바로 옮김
    if (me.ev & 1) { shake = Math.max(shake, me.tt ? 0.2 : 0.12); sfx('boost'); if (me.tt) sfx('exceed'); flash(1); if (myKart) myKart.burn = 0; }
    if (me.ev & 65536) { exAt = performance.now(); shake = Math.max(shake, 0.16); sfx('exceed'); }
    if (me.ev & (131072 | 262144)) sfx('exready'); // 이제 쓸 수 있음 · 한 개가 다 참
    if (me.ev & 4) { sfx('gain'); if (teamOn && !infOn && inp.go) api.send({ t: 'tb' }); } // (팀전: 부스터를 하나 만들 때마다 팀 게이지가 참. 세는 것은 서버)
    if (me.ev & 8) { shake = Math.max(shake, 0.3); sfx('land'); }
    if (me.ev & 16) sfx('jump');
    if (me.ev & 32) { shake = Math.max(shake, 0.18); sfx('pad'); if (me.rail && me.railOn !== me.rail) { setText(els.toast, '자동 이동!'); lapToastUntil = t + 1100; } }
    me.railOn = me.rail; // (컨베이어 위의 발판을 밟을 때는 다시 안 알림)
    if (me.ev & 128) { sfx('mini'); setText(els.toast, '슬립스트림!'); lapToastUntil = t + 1100; } // 앞차 뒤에 붙어서 가속이 걸림
    if (me.ev & 2) sfx('mini'); // 초보모드의 순간 가속 (드리프트를 놓음). 그리고 적어 둔 기록을 다시 볼 때 (순간 부스터 · 예전 주행의 순간 가속)
    if (me.ev & 16384) sfx('drag'); // 끌기가 걸림
    if (me.ev & 8192) sfx('ibcue'); // 차가 펴짐: 지금 불꽃 버튼을 누르면 순간 부스터 (버튼이 파랗게 켜짐)
    if (me.ev & 4096) { shake = Math.max(shake, 0.2); sfx('ib'); flash(0.6); setText(els.toast, '순간 부스터!'); lapToastUntil = t + 900; }
    if (me.ev & 1048576) { sfx('mini'); flash(0.45); if (myKart) myKart.burn = 0; } // 반대쪽 드리프트로 짧게 끊음: 차가 저절로 툭 밀림
    if (me.ev & 2097152) { gUpAt = t; sfx('exready'); setText(els.toast, '역방향 게이지!'); lapToastUntil = t + 900; } // 부스터를 켠 채 반대쪽 드리프트로 일자를 넘김: 게이지가 한꺼번에 참
    if (me.ev & 32768) { setText(els.toast, INST_EARLY); lapToastUntil = t + 1200; } // 아직 미끄러지는 중에 누름
    if (me.ev & 524288) { gLostAt = t; if (gSeen - me.gauge > 0.12) { setText(els.toast, '쿵! 모으던 게이지를 잃었어요'); lapToastUntil = t + 1200; } } // 드리프트하다 벽에 부딪힘 (kart.js의 bump)
    if (me.ev & 64) { // 바나나를 밟음: 내 화면에서 바로 치우고 서버에 알림 (서버가 모두에게 알리고, 잠시 뒤 다시 생김)
      shake = Math.max(shake, 0.3); sfx('spin');
      if (me.ban >= 0 && me.ban < T.banGone.length) { T.banGone[me.ban] = 1; api.send({ t: 'ban', i: me.ban }); }
      setText(els.toast, '바나나! 미끄덩~'); lapToastUntil = t + 1300;
    }
    me.ev = 0;
  }
  simT = now - acc * 1000; // 방금 계산한 상태가 가리키는 시각 (남은 acc만큼 실제 시각보다 뒤)
  if (Sfx && !watching && t - engineAt >= 45) { engineAt = t; const v = Math.hypot(me.vx, me.vz); Sfx.engineSet(inp.go ? v / P.VMAX : 0.08, v > 6 ? (me.drift || me.dd ? Math.abs(Math.sin(me.slip)) : Math.max(0, Math.min(1, (Math.abs(me.slip) - 0.35) * 2.5))) : 0, me.boostT > 0 || me.padT > 0 || !!me.exOn, !!me.air); } // (엔진 소리는 초당 20번이면 충분: 소리 쪽이 부드럽게 이음. 끼익 소리: 방향키만으로 돌 때도 차가 17도쯤 어긋나므로, 드리프트가 아니면 20도 넘게 미끄러질 때만)

  // 보낼 때를 미리 정해 둠: '지난번에 보낸 뒤 얼마'로 재면 초당 45 · 90장을 그리는 폰은 그림 박자에 밀려서 정한 것보다 덜 보냄 (밀렸어도 몰아서 보내지는 않음)
  if (t >= sendAt - 2 && synced && phase === 'race' && !attack) {
    sendAt = Math.max(sendAt + sendMs, t + sendMs / 2);
    const r = (v) => Math.round(v * 1000) / 1000;
    sendFast({ t: 's', p: [r(me.x), r(me.z), r(me.yaw), r(me.vx), r(me.vz), r(me.w), r(me.y), r(me.vy)], f: Kart.flagsOf(me, (inp.brake ? F.BRAKE : 0) | (teamOn ? window.Team.flags(me) : 0)), ts: Math.round(simT * 10) / 10 }); // ts: 이 위치가 계산된 시각
  }

  // 내가 들어왔으면 남은 사람들의 중계를, 모두 끝났으면 명장면을 보여 줌
  if (watching || (cast && !attack && cast.ready() && (phase === 'result' || (phase === 'race' && finished && t - finAt > WATCH_MS)))) { setWatch(true); if (cast.frame(t, ms)) return; setWatch(false); }

  // --- 그리기: 계산 스텝 사이를 이어서 부드럽게
  const al = acc / P.H, x = px + (me.x - px) * al, y = py + (me.y - py) * al, z = pz + (me.z - pz) * al, yaw = pyaw + Kart.wrap(me.yaw - pyaw) * al;
  const sp = Math.hypot(me.vx, me.vz), velAng = sp > 4 ? Math.atan2(me.vx, me.vz) : yaw, sliding = me.drift || me.dd;
  let slipV = Kart.wrap(velAng - yaw); if (Math.abs(slipV) > 1.6) slipV = 0;
  fxLeft = phase === 'race' ? goAt - srvNow() : NaN;
  const myF = Kart.flagsOf(me, teamOn ? window.Team.flags(me) : 0); showKart(myKart, x, y, z, yaw, myF & (drill && !inp.go ? ~F.GHOST : -1), me.steer, t, me.air ? y - me.ly : 0, dt); // (me.ly: 내가 달리던 층의 땅 높이)
  warpedNow = warpKart(myKart.group, x, z, me.hi, yaw, me.air ? y - me.ly : 0, wS);
  if (bananas) drawBananas();
  moveDevices(dt, t);
  camera.userData.rear = rearOn; if (townView) townView(camera, myKart.group.position); // (rear: 뒷거울을 켜 두었는지. cabledeco.js가 뒤쪽 객실도 놓을지 볼 때 씀)
  moveScenery(t);
  for (const o of others.values()) {
    if (o.p.t < 0) { o.kart.group.visible = false; continue; }
    const back = (1 - al) * P.H; // 내 차는 지난 스텝과 이번 스텝 사이로 그리므로, 다른 차도 같은 만큼 뒤로 당겨 그림 (차 사이 거리가 계산과 똑같이 보이게)
    if (!showOther(o, back, t, dt)) leanOther(o, t, dt);
  }

  // --- 카메라: 차 뒤에서 조금 높이 떠서 길을 넓게 내려다봄. 차 머리 방향을 따라 돌고, 드리프트 중에는 미끄러지는 쪽을 조금 더 봄
  //     (카러플 녹화를 재서 맞춤: 달릴 때 지평선은 화면 위에서 30%, 차 바퀴는 66% 자리, 차의 폭은 화면 높이의 16%. 서 있으면 가까이, 부스터면 시야가 넓어져 차가 작아짐. 차에 견준 거리라서 차 크기(CAR)를 곱함: 카메라가 낮고 가까울수록 바닥이 빨리 흘러 빨라 보임)
  // 화면이 차를 따라 도는 식은 이것 하나뿐: 차 머리에서 가는 방향 쪽으로 1/3쯤 옮긴 곳을 0.1초쯤 늦게 따라감. 누를 때 · 놓을 때 · 반대 방향키 · 풀릴 때 모두 같음
  // (카러플 녹화 둘에서 차 머리 · 누운 각 · 화면이 도는 각을 따로 재 보니 이 식 하나로 0.985까지 맞았음. 전에는 때마다 다른 식이라 카러플보다 0.12 ~ 0.17초 늦게 돌았고, 그래서 차가 더 눕고 더 도는 것처럼 보였음)
  camYaw += Kart.wrap(yaw + slipV * CAM.SLIP - camYaw) * (1 - Math.exp(-dt * CAM.TURN));
  const boostK = me.boostT > 0 && me.padT > 0 ? 1.35 : me.boostT > 0 || me.padT > 0 ? 1 : me.ibs > 0 ? (me.nov ? 0.45 : 0.75) : Math.max(me.miniT > 0 ? 0.45 * me.mk : 0, me.exOn ? 0.6 : 0), vk = Math.min(1, sp / P.VMAX); // 부스터 + 발판이 겹치면 더 세게
  camBoost += (boostK - camBoost) * (1 - Math.exp(-dt * (boostK > camBoost ? 10 : 2.5))); // 부스터: 시야가 확 넓어지고 차가 앞으로 튀어 나감
  const fly = myKart.wing > 0.3 ? 1 : 0; // 글라이더: 빠를수록 더 넓게 보이고, 도는 쪽으로 화면이 기움
  camWide += (boostK - camWide) * (1 - Math.exp(-dt * (boostK > camWide ? CAM.WIDE : CAM.WIDE_OFF)));
  camFov += (CAM.FOV0 + vk * CAM.FOV1 + camWide * CAM.FOVB + fly * Kart.clamp((sp - 50) / 80, 0, 1) * 9 - camFov) * (1 - Math.exp(-dt * 8));
  if (Math.abs(camera.fov - camFov) > 0.05) { camera.fov = camFov; camera.updateProjectionMatrix(); }
  // 비탈 · 점프대: 카메라가 차 둘레로 길 기울기만큼 통째로 돌아서(0.13초쯤 늦게), 오르막 · 내리막에서도 차와 길이 평지와 같은 자리에 보임. 떠 있는 동안에는 바로 아래 땅의 기울기 쪽으로 천천히만 돌아옴
  // (카러플 녹화 셋에서 화면의 숙임과 땅의 기울기를 따로 재서 맞춤: 따라가는 몫 1.0, 늦음 0.07 ~ 0.16초. 전에는 0.3만 따라가서, 내리막에서는 카메라가 땅에 붙고 오르막에서는 내려다봤음)
  const rise0 = me.air ? me.ly - lyWas : camAir ? NaN : y - yWas, hill = sp > 2 && dt > 0 ? rise0 / (sp * dt) * Math.cos(velAng - camYaw) : 0; lyWas = me.ly; yWas = y; camAir = me.air; // hill: 땅의 기울기 (점프대 끝처럼 뚝 끊긴 곳과 막 내려앉은 화면은 뺌)
  const hillOk = Math.abs(hill) < 0.8 ? Kart.clamp(hill, -0.35, 0.35) * (1 - 0.7 * Math.min(1, myKart.wing || 0)) : me.air || !(sp > 2) ? 0 : camHill;
  if (Number.isFinite(hillOk)) camHill = hillOk; // 다가갈 기울기
  const tw = me.air ? CAM.TILT_AIR : CAM.TILT, td = camTilt - camHill, tq = (camTiltV + tw * td) * dt, te = Math.exp(-dt * tw); camTilt = camHill + (td + tq) * te; camTiltV = (camTiltV - tw * tq) * te; // 빠르기까지 이어지는 따라가기(뜰 때 · 내려앉을 때 화면이 튀지 않음)
  if (!me.air && Math.abs(camHill) > 0.01) camY += sp * Math.sin(camTilt) * dt; // (비탈을 따라 오르내리는 만큼은 늦지 않게)
  camY += (y + Math.max(0, myKart.lift || 0) - camY) * (1 - Math.exp(-dt * (me.air && y > camY ? 10 : 24))); // 점프하면 차가 화면 위로 떠오름
  const bankA = !warpedNow && T.bk && me.hi >= 0 ? Math.atan(Track.bankAt(T, me.s)) : 0; // 기울어진 굽이: 화면과 차도 길을 따라 기울어짐
  camRoll += (-bankA + fly * Kart.clamp(me.w * 0.24, -0.28, 0.28) + (me.fallT > 0 ? 0 : 0.22 * (me.tipX * Math.cos(yaw) - me.tipZ * Math.sin(yaw))) - camRoll) * (1 - Math.exp(-dt * 6));
  if (!warpedNow) myKart.group.rotation.z = bankA;
  myKart.vx = me.vx; myKart.vz = me.vz; if (!warpedNow) leanKart(myKart, me, x, y, z, me.ly, yaw, myF, me.hi, t, dt);
  if (me.hang && me.hang < 3 && !me.air && sp > 5 && me.tip > 0.07) { sfx('scrape'); shake = Math.max(shake, 0.05); } // 길 끝에 걸쳐 밑바닥이 긁힘
  skidCar(myKart, inp.go && sp > 4 && !me.air && !me.rail && !(me.fallT > 0) && !(me.flatT > 0) && (me.drift || me.dd || me.spinT > 0 || Math.abs(me.slip) > 0.4)); // 내 차: 드리프트를 놓은 뒤 미끄러지는 동안도. 얼음 · 부딪힘으로 크게 미끄러질 때도 (방향키만으로 도는 17도쯤은 뺌)
  skidFlush(t);
  shake *= Math.exp(-dt * 9);
  const sx = shake ? (Math.random() - 0.5) * shake * CAR : 0, sy = shake ? (Math.random() - 0.5) * shake * CAR : 0;
  camV += (Math.min(CAM.VTOP, sp / P.VMAX) - camV) * (1 - Math.exp(-dt * CAM.GO)); // 빨라지면 천천히 물러남: 부스터를 켜면 차가 1초쯤 앞으로 달아나 보임
  const dist = CAM.D0 + camV * CAM.D1, up = CAM.H0 + camV * CAM.H1, look = up - (CAM.P0 + camV * CAM.P1) * (dist + 9), cs = Math.sin(camYaw), cc = Math.cos(camYaw), tc = Math.cos(camTilt), ts = Math.sin(camTilt), back = dist * tc + up * ts, rise = Math.max(up * tc - dist * ts, up * 0.15), fwd = 9 * tc - look * ts, aim = look * tc + 9 * ts; // up: 카메라 높이, look: 9m 앞에서 바라보는 높이
  if (warpedNow) { // 말린 길: 카메라도 그 면을 따라 돌아감 (면의 '위'가 화면의 위)
    const a = camYaw - wS.ta, ca = Math.cos(a), sa = Math.sin(a), fx = wS.tx * ca + wS.lx * sa, fy = wS.ty * ca + wS.ly * sa, fz = wS.tz * ca + wS.lz * sa;
    // 어귀 16m는 평평한 길의 카메라(아래 else와 같은 식)와 섞음: 0 = 평평한 길, 1 = 말린 면
    const e = Math.min(1, wS.ed / 16), k = e * e * (3 - 2 * e), k0 = 1 - k;
    camera.up.set(wS.ux * k, wS.uy * k + k0, wS.uz * k).normalize();
    camera.position.set((wS.x - fx * dist + wS.ux * up) * k + (x - cs * back) * k0 + sx, (wS.y - fy * dist + wS.uy * up) * k + (camY + rise) * k0 + sy, (wS.z - fz * dist + wS.uz * up) * k + (z - cc * back) * k0);
    camera.lookAt((wS.x + fx * 9 + wS.ux * look) * k + (x + cs * fwd) * k0, (wS.y + fy * 9 + wS.uy * look) * k + (camY * 0.5 + y * 0.5 + aim) * k0, (wS.z + fz * 9 + wS.uz * look) * k + (z + cc * fwd) * k0);
  } else if (fallCam && me.fallT > 0) { // 떨어지는 중: 카메라는 그 자리에 남아 차가 넘어가는 것을 보다가, 0.6초까지 떨어진 자리 위로 올라가서 내려다봄
    const u = Kart.clamp((t - fallAt - 120) / 480, 0, 1); camera.up.set(0, 1, 0); camera.position.copy(fallFrom).lerp(fallCam, u * u * (3 - 2 * u)); camera.lookAt(x, y + 0.6 * CAR, z);
  } else {
    camera.up.set(0, 1, 0);
    camera.position.set(x - cs * back + sx, camY + rise + sy, z - cc * back);
    camera.lookAt(x + cs * fwd, camY * 0.5 + y * 0.5 + aim, z + cc * fwd);
  }
  camera.rotateZ(camRoll);
  updateSpeedFx(sp, camBoost, dt); puffDraw(x, y + (myKart.lift || 0), z, yaw, sp, dt, me.boostT > 0 || me.padT > 0 || me.ibs > 0);
  for (const o of others.values()) { // 이름표: 카메라 바로 앞이나 아주 먼 차는 숨김
    const ex = o.p.dx - camera.position.x, ez = o.p.dz - camera.position.z, dd = ex * ex + ez * ez;
    o.kart.label.visible = dd > 64 * CAR * CAR && dd < 90 * 90;
  }

  hud(t, now, sp);
  if (itemOn()) items.frame(t, dt, camera);
  if (line) line.frame(me, t, now - goAt, ps, lapsTotal);
  if (t - mapAt >= (lite ? 45 : 30)) { mapAt = t; drawMap(x, z, yaw); } // 미니맵은 초당 30번 (가벼운 그래픽 20번)
  if (brewing && goAt - now > 1200) return; // 막 짓고 출발한 코스: 미리 그려 보기가 끝날 때까지 하늘색 바탕에 숫자만 셈 (지금 그리면 셰이더 · 그림을 한 번에 다 보내느라 화면이 멈춤)
  drawFleet(); if (campus) campus.tick(camera);
  renderer.render(scene, camera);
  rearA += (slipV - rearA) * (1 - Math.exp(-dt * 12)); drawRear(x, y, z, yaw + rearA, t); // (드리프트 중에는 차 머리가 아니라 달려온 길 쪽을 비춤: 깊게 누우면 거울에 벽만 보였음)
}

// 주행 화면 ↔ 중계 · 다시 보기 (그림은 아래 stage, 무엇을 볼지는 cast.js). 보는 동안에는 내 차도 다른 차들과 똑같이 받은 소식으로 그림
function setWatch(v) {
  if (watching === v) return; watching = v; root.classList.toggle('watch', v);
  if (line) line.cover(v);
  if (v) { releaseAll(); rearOn = false; rearUntil = 0; els.rear.classList.remove('on'); speedFx.obj.visible = false; puffHide(); if (Sfx) Sfx.engineStop(); }
  else {
    cast.leave(); camera.clearViewOffset(); camera.near = 0.3; camera.up.set(0, 1, 0); camera.fov = camFov; camera.updateProjectionMatrix();
    for (const o of others.values()) o.p = newProxy(o.m); if (Sfx && running) Sfx.engineStart();
  }
  if (myKart) myKart.group.visible = !v;
  if (running) syncOthers(api.snap()); // (내 차를 넣거나 뺌)
}
export function useCast(c) { // 폰: cast.js를 넘겨받음 (없으면 예전처럼 내 차 뒤에서만 봄)
  if (!root) buildDom(); cast = c;
  c.open({ stage, prepare, phone: true, el: root, snap: () => api.snap(), me: () => (api ? api.me() : null), now: srvNow, changed() {}, cover: () => els.result.lastChild.offsetWidth / Math.max(1, gw),
    waiting: () => (myPlace ? myPlace + '등 ' + fmt(myMs) : '완주!') + (endLeft >= 0 ? ' · 결과까지 ' + endLeft + '초' : '') });
}

// ---------- 화면 위 표시 ----------
function fmt(ms) { const cs = Math.floor(Math.max(0, ms) / 10), m = Math.floor(cs / 6000); return m + ':' + ((cs % 6000) / 100).toFixed(2).padStart(5, '0'); } // 0.01초 단위 (반올림하지 않고 버림)
function myRank() {
  if (finished && myPlace) return myPlace; if (finished && attack && attack.place) return attack.place; // (타임어택: 완주한 뒤에 들어온 반투명 상대는 안 셈)
  const mine = Track.total(T, ps, myS()); let place = 1;
  for (const o of others.values()) { if (o.p.t < 0) continue; if ((o.p.flags & F.DONE) || Track.total(T, o, o.s) > mine) place++; }
  return place;
}
// 팀전: 지금 순위대로 끝나면 두 팀이 몇 점인지 [빨강, 파랑]. 들어온 차는 등수대로, 달리는 차는 간 거리대로
function teamSum() {
  const list = [{ team: myTeam, done: finished ? myPlace || 1 : 0, at: finished ? 0 : Track.total(T, ps, myS()) }];
  for (const o of others.values()) if (o.p.t >= 0 && o.team != null) { const done = o.p.flags & F.DONE ? o.place || 1 : 0; list.push({ team: o.team, done, at: done ? 0 : Track.total(T, o, o.s) }); }
  list.sort((a, b) => (a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.at - a.at)); return window.Team.score(list.map((q) => q.team));
}
function teamHud() {
  const c = teamSum(), on = !infOn, pct = teamPct[myTeam] | 0;
  [myTeam, 1 - myTeam].forEach((k, i) => { setText(els.tscore[i], (i ? '' : '우리 ') + c.sum[k] + (i ? ' 상대' : '')); els.tscore[i].classList.toggle('win', c.win === k); });
  els.tgauge.classList.toggle('on', on); els.tgauge.classList.toggle('near', pct >= 75);
  if (pct !== tgShown) { tgShown = pct; els.tfill.style.transform = 'scaleX(' + pct / 100 + ')'; }
}
function hud(t, now, sp) {
  // 출발 신호
  const left = goNow() - now;
  let big = '';
  if (phase === 'race' && Number.isFinite(left)) { if (left > 0) big = left > 3000 ? (teamOn ? window.Team.TEAMS[myTeam].name + ' 팀' : '') : String(Math.ceil(left / 1000)); else if (left > -900) big = 'GO!'; }
  if (finished && !big) big = myPlace ? myPlace + '등!' : '완주!';
  if (els.big.textContent !== big) { els.big.textContent = big; els.big.classList.toggle('small', / 팀$/.test(big)); if (big === 'GO!') sfx('go'); else if (/^[123]$/.test(big)) sfx('count'); }
  const mine = inp.go && !api.auto; // (구경 중에는 '지금 누르세요' 표시를 안 함: 봇이 누른 것처럼 보임)
  const it = itemOn(), ibOn = mine && (it ? items.instOn() : me.ibT > 0) ? (it ? 2 : 1) : mine && !it && me.ibW && !(me.boostT > 0) ? 3 : 0; // 순간 부스터를 누를 때 (잠깐뿐이라 화면마다 봄). 스피드전은 작은 불꽃 버튼이, 아이템전은 예전처럼 큰 버튼이 켜짐
  if (ibOn !== ibShown) { const l = els.inst.classList; l.toggle('lit', ibOn === 1); l.toggle('arm', ibOn === 3); l.toggle('out', !ibOn && ibShown === 1); els.boost.classList.toggle('ib', ibOn === 2); ibShown = ibOn; }
  // 손을 떼고 미끄러지는 동안(끌기) 반대쪽 방향키가 반짝임: 누르면 차가 펴짐 (오른쪽 드리프트면 ◀)
  const tapOn = mine && me.drag && Math.abs(me.steer) < 0.2 && (tapShown === -me.dd || (drill && drill.yard() ? me.dragT > 1 : me.dd * Kart.wrap(me.yaw - roadYaw(45)) <= 0)) ? -me.dd : 0; // 차 머리가 45m 앞의 길 쪽까지 다 돌았으면 (그보다 일찍 펴면 바깥 벽, 늦으면 안쪽 벽)
  if (tapOn !== tapShown) { tapShown = tapOn; els.bL.classList.toggle('tap', tapOn < 0); els.bR.classList.toggle('tap', tapOn > 0); }
  const exNow = me.exOn ? 4 : me.ex >= P.EX_MAX ? 3 : me.ex >= 1 ? 2 : me.ex >= P.EX_MIN ? 1 : 0; if (exNow !== exShown) { exShown = exNow; const l = els.ex.classList; l.toggle('ready', exNow > 0); l.toggle('full', exNow === 2); l.toggle('max', exNow === 3); l.toggle('use', exNow === 4); }
  if (t - lastHud < 80) return; // 나머지는 초당 12번이면 충분
  lastHud = t;
  setText(els.kmh, String(Math.round(sp * KMH)));
  setText(els.tow, me.tow > 0.3 ? Kart.petOf(me.pet).icon + ' +' + Math.round(me.tow * KMH) : ''); // 견인으로 올라간 최고 속도
  gSeen = me.gauge; els.gauge.parentNode.classList.toggle('lost', t - gLostAt < 450); els.gauge.parentNode.classList.toggle('up', t - gUpAt < 500);
  const gs = 'scaleX(' + Math.round(me.gauge * 50) / 50 + ')';
  if (els.gauge.style.transform !== gs) els.gauge.style.transform = gs;
  for (let i = 0; i < els.exFill.length; i++) { const xs = 'scaleY(' + Math.round(Kart.clamp(me.ex - i, 0, 1) * 50) / 50 + ')'; if (els.exFill[i].style.transform !== xs) els.exFill[i].style.transform = xs; els.exPips[i].classList.toggle('on', me.ex >= i + 1); }
  const tb = teamOn ? me.tb | 0 : 0; for (let i = 0; i < els.pips.length; i++) { els.pips[i].classList.toggle('on', me.boosters > i); els.pips[i].classList.toggle('tm', me.boosters > i && i >= me.boosters - tb); } // (tm: 팀 부스터. 먼저 쓰이므로 끝 칸)
  els.boost.classList.toggle('tm', tb > 0); setText(els.boostLb, tb > 0 ? '팀\n부스터' : '부스터'); if (teamOn) teamHud();
  els.boost.classList.toggle('ready', me.boosters > 0 && !itemOn());
  els.gauge.parentNode.classList.toggle('drag', !!me.drag);
  const n = 1 + [...others.values()].filter((o) => o.p.t >= 0).length;
  if (T.drill) { setText(els.pn, '연습장'); setText(els.pt, ''); } else if (attack && (n < 2 || attack.watch)) { els.pn.parentNode.classList.add('word'); setText(els.pn, attack.watch ? '1위 영상' : '타임어택'); setText(els.pt, ''); } else { if (attack) els.pn.parentNode.classList.remove('word'); setText(els.pn, String(myRank())); setText(els.pt, '/' + n); }
  if (drill) drill.frame();
  if (T.drill) setText(els.lap, '연습 중');
  else if (T.p2p) setText(els.lap, '결승까지 ' + (finished ? 0 : ps.lap < 0 ? Math.round(T.fin) : Math.max(0, Math.round(T.fin - me.s))) + 'm'); // 편도 코스: 남은 거리
  else setText(els.lap, Math.min(lapsTotal, Math.max(1, ps.lap + 1)) + ' / ' + lapsTotal + ' 바퀴');
  if (attack) {
    const g = attack.gap; if (setText(els.gap, g ? g.text : '')) { els.gap.classList.toggle('fast', !!g && g.ms < 0); els.gap.classList.toggle('slow', !!g && g.ms > 0); }
    if (!finished) setText(els.time, fmt(attack.time()));
  } else if (!finished) {
    const hurry = endLeft >= 0 && phase === 'race'; els.time.classList.toggle('hurry', hurry);
    if (setText(els.time, hurry ? '리타이어까지 ' + endLeft + '초' : fmt(Math.max(0, now - goAt))) && hurry && endLeft <= 5) sfx('count');
  } else els.time.classList.remove('hurry');
  if (attack && attack.watch) els.toast.classList.toggle('on', t < lapToastUntil);
  else if (left >= 2600 && !startTap && t >= lapToastUntil) { setText(els.toast, (basicOn ? '기본 카트만 켜져 있어요 · ' : '') + Kart.typeOf(myKt).name + ' 카트로 달려요' + (me.nov ? ' · 초보모드' : '')); els.toast.classList.add('on'); } // 출발 전: 이번 판에 탄 카트 종류
  else if (left > 0 && left < 2600 && !startTap && t >= lapToastUntil && (!drill || drill.starts())) { setText(els.toast, api.auto ? '분홍색으로 켜지는 버튼이 봇이 누르는 버튼이에요' : 'GO에 맞춰 ' + (itemOn() ? '아이템 버튼을' : '부스터를') + ' 누르면 출발 부스터!'); els.toast.classList.add('on'); }
  else els.toast.classList.toggle('on', t < lapToastUntil);
  // 반대 방향 경고
  const lk = T.links.length ? Track.linkAt(T, me.x, me.z, gTmp, 0, me.ly) : -1, W = lk >= 0 ? T.links[lk] : T, k = lk >= 0 ? gTmp.i : me.hi >= 0 ? me.hi : 0, along = me.vx * W.tx[k] + me.vz * W.tz[k]; // (갈림길 위에서는 그 길이 가는 방향으로)
  wrongT = along < -4 && inp.go && !(drill && drill.free()) ? wrongT + 0.08 : 0;
  els.warn.classList.toggle('on', wrongT > 1.2);
}
// 미니맵: 코스 전체가 아니라 내 차 둘레만 크게. 내 차는 아래쪽 가운데에 두고, 보는 방향(카메라)이 늘 위쪽이 되게 지도를 돌려서 바로 앞길이 넓게 보임
function drawMap(x, z, yaw) {
  const c = els.map.getContext('2d'), W = MAP_W, H = MAP_H, cx = W / 2, cy = H * MAP_Y, cs = Math.cos(camYaw), sn = Math.sin(camYaw), k = MAP_SC / mapFit.sc;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
  c.setTransform(cs * k, sn * k, -sn * k, cs * k, cx, cy); c.drawImage(mapBg, x * mapFit.sc - mapFit.ox, z * mapFit.sc - mapFit.oz); // (그림 위 내 차 자리를 (cx, cy)에 맞추고 카메라 방향만큼 돌림)
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (T.timed) { // 기차(빨간 막대) · 화물차(주황 점) · 셔터(열림 초록 / 닫힘 빨강)
    const at = (wx, wz) => { const X = (x - wx) * MAP_SC, Y = (z - wz) * MAP_SC; return [cx + X * cs - Y * sn, cy + X * sn + Y * cs]; }, rt = (srvNow() - (goAt || 0)) / 1000;
    c.lineCap = 'round';
    for (const R of T.trains) { const base = (((rt - R.ph) % R.period) + R.period) % R.period;
      for (let u = base * R.v; u - R.L < R.len; u += R.period * R.v) { const a = at(R.x0 + R.tx * Math.min(R.len, u), R.z0 + R.tz * Math.min(R.len, u)), b = at(R.x0 + R.tx * Math.max(0, u - R.L), R.z0 + R.tz * Math.max(0, u - R.L)); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.strokeStyle = '#fff'; c.lineWidth = 11; c.stroke(); c.strokeStyle = '#e0263a'; c.lineWidth = 7; c.stroke(); } }
    for (const ob of T.obs) if (ob.kind === 'truck') { const a = at(ob.x - ob.vx * 0.14, ob.z - ob.vz * 0.14); c.beginPath(); c.arc(a[0], a[1], 5.5, 0, 6.283); c.fillStyle = '#ff9d2e'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#20222b'; c.stroke(); }
    for (const L of T.gates) { const G = L.gate, a = at(G.x + G.tz * L.half, G.z - G.tx * L.half), b = at(G.x - G.tz * L.half, G.z + G.tx * L.half); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.strokeStyle = Track.gateState(G, rt) ? '#3bf07a' : '#ff2a1f'; c.lineWidth = 5; c.stroke(); }
  }
  if (itemOn()) items.map(c, (wx, wz) => { const X = (x - wx) * MAP_SC, Y = (z - wz) * MAP_SC; return [cx + X * cs - Y * sn, cy + X * sn + Y * cs]; }, W, H);
  for (const o of others.values()) {
    if (o.p.t < 0) continue;
    const X = (x - o.p.dx) * MAP_SC, Y = (z - o.p.dz) * MAP_SC, ox = cx + X * cs - Y * sn, oy = cy + X * sn + Y * cs;
    const qx = Kart.clamp(ox, 9, W - 9), qy = Kart.clamp(oy, 9, H - 9), out = qx !== ox || qy !== oy; // 지도 밖에 있는 차는 가장자리에 작게 (어느 쪽에 있는지만)
    c.beginPath(); c.arc(qx, qy, out ? 5.5 : 9, 0, 6.283); c.globalAlpha = out ? 0.75 : 1; c.fillStyle = o.color; c.fill(); c.lineWidth = out ? 1.5 : 2.5; c.strokeStyle = '#fff'; c.stroke(); c.globalAlpha = 1;
  }
  const a = camYaw - yaw, ca = Math.cos(a), sa = Math.sin(a); // 내 차: 머리 방향을 가리키는 화살촉 (드리프트하면 비스듬히 돎)
  c.setTransform(ca, sa, -sa, ca, cx, cy);
  c.beginPath(); c.moveTo(0, -15); c.lineTo(11, 11); c.lineTo(0, 5); c.lineTo(-11, 11); c.closePath();
  c.lineJoin = 'round'; c.lineWidth = 3; c.fillStyle = api.me().color; c.fill(); c.strokeStyle = '#fff'; c.stroke();
  c.setTransform(1, 0, 0, 1, 0, 0);
}
function resultOn(v) { els.result.classList.toggle('on', v); root.classList.toggle('res', v); }
function showResult(snap) {
  if (attack) { els.rReady.hidden = els.rInfo.hidden = els.rTeam.hidden = true; attack.result({ title: els.rTitle, sub: els.rSub, rows: els.rRows }); resultOn(true); return; }
  const my = api.me(), rs = snap.results || [], mine = rs.find((r) => my && r.id === my.id), mineKt = snap.mine && snap.mine.kt != null ? snap.mine.kt | 0 : myKt; // mine.kt: 서버가 이 폰에만 알려 주는 내 카트 종류
  const R = snap.teamRes, TM = window.Team && window.Team.TEAMS; // 팀전 결과
  els.rTitle.textContent = R ? (mine && mine.team != null ? (mine.team === R.win ? '승리!' : '패배') : TM[R.win].name + ' 팀 승리') : mine ? mine.place + '등' : '경기 끝'; els.rTitle.style.color = '';
  if (R) { const k = mine && mine.team != null ? mine.team : R.win, sum = [k, 1 - k].map((q) => { const s = document.createElement('small'); s.textContent = R.sum[q]; s.style.color = window.Team.shade(q, 1); return s; }), u = document.createElement('small'); u.textContent = ':'; els.rTitle.append(sum[0], u, sum[1]); }
  else if (mine) { const u = document.createElement('small'); u.textContent = mine.time ? fmt(mine.time) : '리타이어'; u.classList.toggle('out', !mine.time); els.rTitle.append(u); }
  if (R) els.rSub.textContent = (mine ? `나는 ${mine.place}등 (+${mine.pt}점)` : `${TM[R.win].name} 팀이 이겼어요`) + (R.tie ? ' · 점수가 같아서 1등 팀이 이겼어요' : '');
  else if (!snap.note && mine && mine.rpd != null) { // 티어 이름은 그 티어 색으로
    const t = document.createElement('b'); t.textContent = mine.tier; if (mine.tierC) t.style.color = mine.tierC;
    els.rSub.textContent = ''; els.rSub.append(`랭크 점수 ${mine.rpd >= 0 ? '+' : ''}${mine.rpd} → `, t, ` ${mine.rp}점` + (mine.tierUp ? ' · 승급!' : mine.tierDown ? ' · 강등' : ''));
  } else els.rSub.textContent = snap.note ? snap.note : snap.settings.item ? '아이템전 · 티어 점수와 코스 기록은 안 바뀌어요' : '수고했어요!';
  els.rRows.textContent = '';
  for (const r of rs) {
    const row = document.createElement('div'); row.className = 'row' + (my && r.id === my.id ? ' me' : '');
    const b = document.createElement('b'); b.textContent = r.place;
    const i = document.createElement('i'); i.style.background = r.color;
    const s = document.createElement('span'); s.textContent = r.name;
    if (r === mine && mineKt) { const k = Kart.typeOf(mineKt), u = document.createElement('u'); u.className = 'kt'; u.textContent = k.short; u.style.color = k.color; s.append(' ', u); } // 내가 탄 카트 종류만 (기본은 안 붙임. 다른 사람 것은 숨김)
    const e = document.createElement('em'); e.textContent = r.time ? fmt(r.time) : '리타이어'; e.classList.toggle('out', !r.time);
    const q = document.createElement('small'), tag = r.rec ? '신기록 ' : r.pb ? '개인 최고 ' : '최고 '; q.textContent = r.rec || r.pb ? tag + fmt(r.pbMs || r.best || r.time) : r.best && lapsTotal > 1 ? tag + fmt(r.best) : ''; q.className = r.rec ? 'rec' : r.pb ? 'pb' : ''; // 가장 빠른 한 바퀴 (한 바퀴짜리 경기는 기록과 같아서 안 씀)
    if (snap.players.some((p) => p.id === r.id && p.ready)) { const u = document.createElement('u'); u.className = 'ok'; u.textContent = '준비'; s.append(u); }
    if (r.pt != null) { q.textContent = '+' + r.pt; q.className = 'tp'; q.style.color = window.Team.shade(r.team, 1); } // 팀전: 팀에 보탠 점수
    row.append(b, i, s, q, e); els.rRows.appendChild(row);
  }
  // 다음 판 준비 (서버로 하는 게임에서만: 혼자 연습은 ready가 없음)
  const mp = snap.players.find((p) => my && p.id === my.id), can = !!mp && typeof mp.ready === 'boolean', hs = snap.players.filter((p) => !p.bot && p.connected);
  els.rReady.hidden = els.rInfo.hidden = !can; els.rTeam.hidden = !(can && mp.nt != null);
  if (!els.rTeam.hidden) { const full = snap.players.filter((p) => !p.bot && p.nt === 1 - mp.nt).length >= window.Team.SIZE; els.rTeam.textContent = '다음 판 ' + TM[mp.nt].name + ' 팀' + (full ? '' : ' ⇄'); els.rTeam.style.background = TM[mp.nt].color; els.rTeam.classList.toggle('off', full); }
  if (can) {
    els.rReady.classList.toggle('on', mp.ready); els.rReady.textContent = mp.ready ? '준비 완료 ✓' : '다음 판 준비';
    els.rInfo.textContent = snap.autoAt ? '모두 준비했어요. 곧 시작해요!' : `준비 ${hs.filter((p) => p.ready).length}/${hs.length} · ` + (mp.ready ? '다른 사람을 기다려요 (누르면 취소)' : '모두 누르면 다음 판이 저절로 시작돼요');
  }
  resultOn(true);
}

// ---------- 서버 소식 ----------
// 새것이 오면 옛것은 쓸모없는 소식(내 위치 · 지연 재기)은 빠른 길로 (사라질 수 있음. play.html). 혼자 연습에는 길이 하나뿐
const sendFast = (m) => (api.fast || api.send)(m);
// 다른 차 (받은 위치로 이어 그리는 Proxy). m: 그 차의 무게 (부딪힐 때 씀). 서버는 다른 사람의 카트 종류는 안 보내고, 경기 중 · 충돌 켬일 때 무게만 보냄
const massOf = (pl) => (Number.isFinite(pl.m) && pl.m > 0 ? pl.m : 1);
function newProxy(m) { const p = Kart.proxyNew(); p.m = m || 1; return p; }
function syncOthers(snap) {
  const my = api.me(), keep = new Set(); towOn = !!snap.settings.tow && !snap.drill; towMax = T ? (T.p2p ? T.fin : snap.laps * T.len) : 0;
  for (const pl of snap.players) {
    if (!pl.racing || (my && pl.id === my.id && !watching)) continue; // (중계 · 다시 보기에는 내 차도 나옴)
    keep.add(pl.id);
    const old = others.get(pl.id);
    const m = massOf(pl);
    if (old && (old.skin !== (pl.skin | 0) || old.tier !== tierKey(pl) || old.color !== pl.color)) { disposeKart(old.kart); old.kart = makeKart(pl.color, pl.name, pl.skin, pl); old.kart.group.visible = false; scene.add(old.kart.group); old.skin = pl.skin | 0; old.tier = tierKey(pl); old.color = pl.color; } // 스킨 · 티어가 바뀌었으면 다시 만듦
    if (old) { old.m = m; old.p.m = m; old.kart.pet = pl.pet; old.team = pl.team; old.place = pl.place; } // (출발 자리 소식이 이번 판 상태보다 먼저 와도, 상태가 오면 무게를 맞춤)
    else { const kart = makeKart(pl.color, pl.name, pl.skin, pl); kart.group.visible = false; scene.add(kart.group); kart.pet = pl.pet; if (pl.ghost && renderer.compile) renderer.compile(kart.group, camera, scene); /* (반투명 재질은 여기서 처음 씀: 달리다 멈칫하지 않게) */ others.set(pl.id, { p: newProxy(m), kart, lap: -1, next: 0, s: 0, name: pl.name, color: pl.color, team: pl.team, place: pl.place, skin: pl.skin | 0, tier: tierKey(pl), m }); }
  }
  for (const [id, o] of others) if (!keep.has(id)) { disposeKart(o.kart); others.delete(id); }
}
// 내 차의 모습: 색(팀전이면 팀 색) · 모양 · 티어가 바뀌었으면 다시 만듦 (판이 저절로 이어지면 주행 화면을 닫지 않고 다음 판으로 넘어가므로, 시작할 때만 보면 안 됨)
function syncMine(mine) {
  const skin = mine ? mine.skin | 0 : 0, color = api.me().color, tier = tierKey(mine), old = myKart;
  if (old && old.color === color && old.skin === skin && old.tier === tier && old.lite === lite) return;
  if (old) disposeKart(old);
  myKart = makeKart(color, '', skin, mine); scene.add(myKart.group); Object.assign(myKart, { color, skin, tier, lite }); if (old) { myKart.pet = old.pet; myKart.group.visible = old.group.visible; }
}
function applyGrid(m) {
  setWatch(false); skidClear(); teamPct = [0, 0];
  me = Kart.create(m.x, m.z, m.yaw, m.kt, m.pet); if (myKart) { myKart.pet = m.pet == null ? null : me.pet; /* (null: 견인을 꺼서 펫이 안 나오는 판) */ myKart.pull = myKart.tug = 0; } towTold = false; ps = { lap: m.lap, next: m.next }; for (const o of others.values()) o.run = null; myKt = me.kt; // 이번 판의 내 카트 종류 (create가 범위를 확인)
  me.nov = api.nov && api.nov() && !attack && !api.auto && !T.drill ? 1 : 0; root.classList.toggle('nov', !!me.nov); // 초보모드: 이 폰의 내 차만 쉬운 드리프트로 (kart.js NOV). 타임어택 · 봇 구경 · 기술 연습장은 언제나 보통 드리프트
  me.y = Track.groundAt(T, m.x, m.z, null, gTmp, m.resume && Number.isFinite(m.y) ? m.y : null);
  if (m.tm > lastTm) lastTm = m.tm; // (지난 판의 위치 소식이 이제야 와도 버림)
  if (m.resume && T.selfX && Number.isFinite(m.y)) { me.hi = gTmp.i; me.ly = me.y; me.snap = 0; } // 겹친 길: 다시 들어와도 달리던 층 그대로
  px = me.x; py = me.y; pz = me.z; pyaw = me.yaw; camYaw = m.yaw; camY = me.y; camBoost = 0; camRoll = 0; acc = 0; finished = false; myPlace = 0; endLeft = -1; wrongT = 0; lastHit.clear();
  { const K = Kart.typeOf(myKt); setText(els.ktag, (myKt ? K.name : '') + (me.nov ? (myKt ? ' · ' : '') + '초보모드' : '')); els.ktag.style.color = K.color; }
  if (!m.resume) { for (const o of others.values()) o.p = newProxy(o.m); startTap = 0; startLevel = 0; bestLap = null; }
  T.banGone.fill(m.nb ? 1 : 0); // nb: 바나나 끔
  if (Array.isArray(m.gone)) for (const i of m.gone) if (Number.isInteger(i) && i >= 0 && i < T.banGone.length) T.banGone[i] = 1; // 다시 들어왔을 때: 지금 사라져 있는 바나나
  if (drill) { drill.close(); drill = null; } drillGo = 0; if (T.drill && window.Drill && !castEl && !api.auto) drill = window.Drill.open({ T, root, inp, me: () => me, put: putCar, release: releaseAll, sfx, first: api.drillAt && api.drillAt(), count: drillCount, counting: () => drillGo > srvNow(), late: () => srvNow() - goNow() > 1000 }); // (구경 중에는 봇이 몰아서 카드가 없음)
  root.classList.toggle('mid', !!attack || !!T.drill); els.time.classList.remove('hurry'); rearAt = null; // (hurry: 앞 판에서 '리타이어까지'가 나온 채 나갔으면 남아 있음)
  T.item = m.item ? 1 : 0; if (items) items.start(m.item); if (exOff) setText(els.keys, els.keys.textContent.replace(/ · V\s익시드/, '')); if (m.item) api.send({ t: 'items' }); // (T.item: 드리프트로 부스터가 안 모임. items: 지금 상자 · 바나나 · 내 칸을 달라고 함. 경기 중에 다시 들어왔을 때 필요)
  if (line) line.start(T, !!(api.line && api.line()) && !m.item && !T.drill, lite, exOff);
  resultOn(false);
}
export function onMessage(m) {
  if (!built) return;
  if (m.t === 'w') { if (m.tm <= lastTm && m.tm > lastTm - 1e4) return; lastTm = m.tm; } // 더 새것을 이미 받았음 (10초 넘게 되돌아갔으면 서버를 다시 켠 것)
  if (cast && running && !attack) cast.message(m); // (적어 두기)
  if (m.t === 'grid') { if (running) applyGrid(m); return; }
  if (!running) return;
  const my = api.me();
  if (m.t === 'w') {
    const tw = performance.now(), off = tw - m.tm;
    // 가장 빨리 도착한 소식을 기준으로 서버 시계와 내 시계의 차이를 잡음
    if (off < clockOff) { clockOff = off; lateRun = 0; } else if (off - clockOff > 1500) { if (++lateRun > 20) { clockOff = off; lateRun = 0; } } else lateRun = 0;
    const now = simNow(); // 다른 차를 내 계산 시각에 맞춤 (실제 시각에 맞추면 내 차보다 조금 앞서 보임)
    endLeft = m.left; if (items) items.world(m); if (m.tg) teamPct = m.tg;
    if (!watching) for (const a of m.c) {
      if (my && a[0] === my.id) continue;
      const o = others.get(a[0]); if (!o) continue;
      o.lap = a[9]; o.next = a[10]; o.s = a[11];
      Kart.proxySample(o.p, { x: a[1], z: a[2], yaw: a[3], vx: a[4], vz: a[5], w: a[6], flags: a[7], t: m.tm - a[8], y: a[12], vy: a[13] }, now, T);
    }
  } else if (m.t === 'items') {
    if (items) items.events(m.e, m.tm);
  } else if (m.t === 'bump') {
    // 상대 폰만 느낀 충돌: 내가 방금 같은 상대와의 충돌을 처리하지 않았을 때만 적용
    const now = srvNow();
    if (me && inp.go && now - (lastHit.get(m.from) || -1e9) > 250) { Kart.shove(me, m.j[0], m.j[1]); sfx('hit'); lastHit.set(m.from, now); shake = Math.min(0.5, Math.hypot(m.j[0], m.j[1]) * 0.03); }
  } else if (m.t === 'tgo') { // 어느 팀의 게이지가 가득 참: 우리 팀이면 들고 있던 부스터 하나가 팀 부스터로
    if (teamOn && me && inp.go) {
      const now = performance.now(); teamPct = teamPct.slice(); teamPct[m.team] = 0;
      if (m.team === myTeam) { const ok = window.Team.up(me); setText(els.toast, ok ? '팀 부스터를 받았어요!' : '팀 부스터를 놓쳤어요 (들고 있던 부스터가 없음)'); lapToastUntil = now + (ok ? 1800 : 2400); sfx(ok ? 'exready' : 'mini'); }
      else if (now > lapToastUntil) { setText(els.toast, '상대 팀이 팀 부스터를 받았어요'); lapToastUntil = now + 1500; }
    }
  } else if (m.t === 'ban') {
    if (T && Number.isInteger(m.i) && m.i >= 0 && m.i < T.banGone.length) T.banGone[m.i] = m.on ? 0 : 1;
  } else if (m.t === 'banreset') {
    if (T) T.banGone.fill(m.off ? 1 : 0);
  } else if (m.t === 'lap') {
    const was = bestLap; bestLap = m.best; sfx(m.lap === lapsTotal - 1 ? 'last' : 'lap'); // 마지막 바퀴에 들어가면 다른 소리
    // 이번 경기의 앞선 바퀴보다 빨랐을 때만 표시 (첫 바퀴는 비교할 바퀴가 없음. 코스 기록을 고쳤으면 바로 뒤에 pb 소식이 따로 옴)
    // nr: 통신이 밀려서 선을 넘은 순간을 서버가 정확히 못 잰 바퀴 → 시간이 실제와 다를 수 있어서 기록으로 안 침
    setText(els.toast, m.lap + '바퀴 ' + fmt(m.ms) + (m.nr ? ' · 통신 지연(기록 제외)' : m.tow ? ' · 견인 받음(기록 제외)' : was != null && m.ms < was ? ' · 이번 경기 최고!' : ''));
    lapToastUntil = performance.now() + 2600;
  } else if (m.t === 'pb') { // 이 코스의 내 최고 기록을 고침 (로그인했을 때만 옴). rec면 코스 신기록
    setText(els.toast, (m.rec ? '코스 신기록! ' : '개인 최고 기록! ') + fmt(m.ms) + (m.prev ? ' (' + ((m.ms - m.prev) / 1000).toFixed(2) + '초)' : ''));
    lapToastUntil = performance.now() + 3400; sfx('gain');
  } else if (m.t === 'fin') {
    const o = others.get(m.id); if (o) o.place = m.place;
    if (my && m.id === my.id) { finish(m.place, m.ms); sfx('finish'); if (m.tow) { setText(els.toast, '견인 받음(기록 제외)'); lapToastUntil = performance.now() + 2600; } }
  } else if (m.t === 'state') {
    applyState(m);
  } else if (m.t === 'pong') {
    pingBuf.push(Math.max(0, performance.now() - m.c)); if (pingBuf.length > 5) pingBuf.shift();
    pingMs = Math.round(Math.min.apply(null, pingBuf));
    // 시계 보정에는 '지금까지 가장 빨랐던 왕복 시간'을 씀: 화면 그리느라 늦게 받은 것(실제 통신보다 길게 재짐)을 걸러내려고.
    // 통신 상태가 바뀌면 따라가도록 아주 조금씩 올려 둠
    rttMin = Math.min(rttMin + 0.02, pingBuf[pingBuf.length - 1]);
    lagMs += (Math.min(150, rttMin / 2) - lagMs) * 0.25;
  }
}
function applyState(snap) {
  sendMs = Math.max(SEND_MS, Math.min(100, Number(snap.net) || SEND_MS));
  phase = snap.phase; goAt = snap.goAt; lapsTotal = snap.laps; bumpOn = !!snap.settings.bump; infOn = !!snap.settings.inf; basicOn = !!snap.settings.basic;
  exOff = snap.settings.ex === false && !snap.drill; root.classList.toggle('noex', exOff);
  const mine = api.me() && snap.players.find((p) => p.id === api.me().id); teamOn = !!(snap.teamRace && window.Team && mine && mine.racing && mine.team != null);
  if (teamOn) { myTeam = mine.team; const A = window.Team.TEAMS[myTeam], B = window.Team.TEAMS[1 - myTeam], v = { '--tc': A.color, '--tl': window.Team.shade(myTeam, 1), '--td': A.dark, '--ta': A.color + 'b8', '--od': B.dark }; for (const k in v) root.style.setProperty(k, v[k]); }
  root.classList.toggle('team', teamOn); if (running) syncMine(mine);
  syncOthers(snap);
  finishedBefore(snap);
  if (phase === 'race' && !finished) setWatch(false); // (출발 자리 소식과 이 소식 사이에 화면이 한 장 그려지면, 아직 결과인 줄 알고 다시 보기로 돌아가 있음 → 그대로 두면 다음 판 내내 버튼 없이 중계만 보임)
  if (phase === 'result') showResult(snap); else resultOn(false);
}
function finishedBefore(snap) { // 들어온 뒤에 새로 고침했거나 다시 접속했을 때
  const my = api.me(), mine = my && snap.players.find((p) => p.id === my.id); if (phase === 'race' && me && !finished && mine && mine.fin != null) { finish(mine.place, mine.fin); finAt = -1e9; }
}
function finish(place, ms) { finished = true; myPlace = place; myMs = ms; finAt = performance.now(); setText(els.time, fmt(ms)); }
function sendPing() {
  if (!running) return;
  if (api) sendFast({ t: 'ping', c: Math.round(performance.now() * 10) / 10 });
  pingTimer = setTimeout(sendPing, sendMs > SEND_MS ? 450 + Math.random() * 200 : 170 + Math.random() * 120); // 폰이 많을 때는 덜 자주 (와이파이 부담)
}

// ---------- 대기실에서 미리 준비 ----------
// 다음에 달릴 코스를 대기실에 있는 동안 조금씩(한 번에 7ms) 지어 둠 → 출발할 때 화면이 안 멈춤.
// play.html · practice.html이 코스가 정해지거나 바뀔 때마다 부름. 같은 코스를 이미 지었거나 짓는 중이면 아무것도 안 함
const SLICE_MS = 7;
let job = null, jobTimer = 0, warmed = '';
export function prepare(track, light) {
  const key = keyOf(track, light);
  if (running || editing || !Track.list().some((x) => x.id === track)) return;
  if (job ? job.key === key : warmed === key) return;
  dropJob();
  if (!root) buildDom();
  if (!built) { initRenderer(); built = true; }
  rushing = false; job = { key, it: jobSteps(track, !!light), at: 0 }; jobTimer = setTimeout(pump, 0);
}
function* jobSteps(track, light) {
  const key = keyOf(track, light), th = (Track.DEFS[track] || {}).theme; lite = light;
  if (th && th.campus && window.Campus && (worldKey !== key || !campus)) window.Campus.prefetch(th.campus.set).catch(() => {}); // 캠퍼스 묶음은 길을 짓는 동안 미리 받기 시작
  if (worldKey !== key) { dropLate(); yield* worldSteps(track); }
  yield* warmSteps(); warmed = key; if (window.Items && T.id === track) yield* window.Items.boxSteps(T); // (아이템 상자 자리도 미리 셈: 안 하면 출발하는 순간에 한 번에 셈)
  while (late) yield 60; if (cast) yield* cast.prepare();
}
function pump() {
  if ((!job && !late) || running) return;
  const wait = chores(SLICE_MS); if (job || late) jobTimer = setTimeout(pump, wait || 4); // (yield 숫자 = 그만큼(ms) 쉬었다가)
}
// 남은 준비를 ms만큼만 함: 대기실에서는 pump가, 달리는 동안은 frame이 부름. 다음에 할 때까지 쉬어도 되는 시간(ms)을 돌려줌
function chores(ms) {
  const until = performance.now() + ms; let wait = Infinity;
  for (const q of [late, job]) { // (캠퍼스가 먼저)
    if (!q) continue; let r = null, t = performance.now();
    try { while (t >= q.at && t < until) { r = q.it.next(); t = performance.now(); if (r.done) break; if (r.value) q.at = t + r.value; } }
    catch (e) { console.warn('미리 준비하다 멈춤 (시작할 때 다시 지음)', e); if (q === late) late = null; else dropJob(); continue; }
    if (r && r.done) { if (q === late) late = null; else job = null; } else wait = Math.min(wait, Math.max(0, q.at - t));
  }
  return wait === Infinity ? 0 : wait;
}
function dropJob() { clearTimeout(jobTimer); if (job) { job.it.return(); job = null; } }
export function preparing() { return job ? job.key : ''; } // (시험용)
export function hurry() { for (let n = 0; late && n < 1e5; n++) { const r = late.it.next(); if (r.done) late = null; else if (r.value) break; } return !late; } // (시험용: 늦게 붙는 캠퍼스를 쉬지 않고 지음. 받거나 그림을 푸는 중이면 false)
// 지어 둔 코스를 아주 작게(2×2점) 한 번씩 그려 봄: 셰이더 만들기 · 그래픽 카드로 보내기를 미리 끝냄 (안 하면 첫 화면에서 멈칫함).
// 경기 중에 처음 나타나는 것(불꽃 · 이름표 · 빛기둥 등)은 samples에 견본을 두고 같이 그림. 견본을 계속 들고 있어서 그 셰이더는 지워지지 않음
const WARM = 31; // 미리 그릴 것만 고르는 층(layers) 번호
let samples = null, brewing = false; // brewing: 미리 그려 보는 중 (출발 전이면 frame이 그동안 진짜 그리기를 미룸)
function* warmSteps() {
  if (!samples) samples = makeSamples();
  const list = [], done = campus && campus.group; scene.traverse((o) => { if (o.isMesh || o.isSprite) list.push(o); });
  brewing = true; try { yield* warm(done ? list.filter((o) => o.parent !== done) : list); } finally { brewing = false; } // (캠퍼스는 붙이면서 이미 해 봄)
}
// list의 것만 그려 봄. home: 지금 숨겨 둔 묶음이면 그리는 동안만 켬, coat: 아직 안 입힌 새 재질(Map)이면 그리는 동안만 입힘
function* warm(list, home = null, coat = null) {
  const cam = new THREE.PerspectiveCamera(60, 2, 0.3, 2000), seen = new Set(), par = renderer.extensions.has('KHR_parallel_shader_compile'); cam.layers.set(WARM);
  const wear = (o, f) => { if (!coat) return f(); const m = o.material; o.material = coat.get(o); try { f(); } finally { o.material = m; } };
  for (const o of list) { // 셰이더 만들기를 걸어 둠 (그래픽 카드가 따로 만드니 기다렸다가 씀)
    const m = coat ? coat.get(o) : o.material, k = [].concat(m).map((q) => q.uuid).join() + !!o.isInstancedMesh + !!o.instanceColor + !!o.isSprite; if (seen.has(k)) continue; seen.add(k);
    wear(o, () => renderer.compile(o, cam, scene)); yield;
  }
  if (par) for (let k = 0; k < 120 && !renderer.info.programs.every((p) => p.isReady()); k++) yield 33; else yield 150;
  for (let i = 0; i < list.length; i += 4) {
    const some = list.slice(i, i + 4).map((o) => [o, o.visible, o.frustumCulled, o.count, o.geometry && o.geometry.instanceCount, o.material]), on = home && home.visible;
    if (home) home.visible = true;
    for (const [o, , , , n] of some) { o.visible = true; o.frustumCulled = false; o.layers.enable(WARM); if (o.isInstancedMesh && !o.count) o.count = 1; if (n === 0) o.geometry.instanceCount = 1; if (coat) o.material = coat.get(o); }
    renderer.setViewport(0, 0, 2, 2); renderer.render(scene, cam); renderer.setViewport(0, 0, gw || 300, gh || 150);
    for (const [o, v, f, c, n, m] of some) { o.visible = v; o.frustumCulled = f; o.layers.disable(WARM); if (o.isInstancedMesh) o.count = c; if (n === 0) o.geometry.instanceCount = 0; if (coat) o.material = m; }
    if (home) home.visible = on;
    yield;
  }
}
function makeSamples() {
  const g = new THREE.Group(), k = makeKart('#ffffff', '견본', 0, { tierC: '#ffffff', tierFx: 'bolt', all: true }); g.add(k.group); g.name = 'samples'; g.visible = true;
  g.traverse((o) => { if (o.isMesh || o.isSprite) o.visible = false; });
  scene.add(g); return g;
}

// 지금 달려야 하는 코스를 대기실에서 다 못 지었을 때: 주행 계산에 쓰는 코스 모양(T)까지만 바로 하고, 나머지는 출발 숫자를 세는 동안 laying이 이어서 지음
//  미리 그려 보기 · 캠퍼스 붙이기는 달리는 동안에도 조금씩 마저 함 (frame의 chores)
let layAt = 0;
function need(id, light) {
  const key = keyOf(id, light); clearTimeout(jobTimer); layAt = performance.now(); rushing = true;
  if (!job && (worldKey !== key || warmed !== key)) job = { key, it: jobSteps(id, light), at: 0 };
  lite = light; if (job) job.at = 0; if (worldKey === key) return;
  do if (job.it.next().done) break; while (!T || T.id !== id);
  if (window.__real) finishWorld(); else if (renderer) { renderer.setClearColor((worldKey !== key && scene.background) || SKY); renderer.clear(); } // (__real: 시험 도구의 가짜 시계에서는 예전처럼 한 번에)
}
function finishWorld() { while (job && worldKey !== job.key && !job.it.next().done); }
// 짓는 중이면 참: 한 장에 50ms씩 짓고, 출발 1초 전까지 못 끝냈으면(또는 이미 달리는 경기에 들어왔으면) 남은 것을 한 번에
function laying(t) {
  if (!job || worldKey === job.key) return false;
  const left = goAt - srvNow(), key = job.key, id = T.id;
  if (phase === 'race' && (left > 1000 || (!Number.isFinite(left) && t - layAt < 800))) chores(50); else finishWorld();
  if (worldKey !== key && !job) { need(id, lite); finishWorld(); } // (짓다가 오류가 났으면 처음부터 한 번 더)
  return true;
}

// ---------- 시작 / 끝 ----------
export function start(a) {
  api = a; attack = a.attack || null;
  if (editing) endEdit();
  if (!root) buildDom();
  root.classList.toggle('atk', !!attack); root.classList.toggle('replay', hands()); keyAt.fill(-1e9); byItem2 = false; setText(els.gap, '');
  if (!built) { initRenderer(); built = true; }
  const snap = api.snap();
  const light = !!snap.settings.lite || !!(api.lite && api.lite()), key = keyOf(snap.track, light); // 가벼운 그래픽: 메인 화면에서 모두에게 켰거나 이 폰에서 켰으면
  if (job && job.key !== key) dropJob(); // (미리 짓던 것이 다른 코스면 버림)
  need(snap.track, light); qt.key = '';
  root.hidden = false; layout();
  syncMine(snap.players.find((p) => p.id === api.me().id));
  running = true; clockOff = Infinity; lateRun = 0; lastTm = -Infinity; sendAt = 0; pingBuf = []; gapMax = 0; simT = NaN; lagMs = 0; rttMin = Infinity; releaseAll();
  applyState(snap);
  const g = api.grid();
  if (g) applyGrid(g); else { const p = Track.grid(T, 0); applyGrid({ x: p.x, z: p.z, yaw: p.yaw, lap: -1, next: 0 }); }
  capKeys(); finishedBefore(snap); if (phase === 'result') showResult(snap);
  clearTimeout(pingTimer); pingTimer = setTimeout(sendPing, 300);
  lastT = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  if (Sfx) { Sfx.unlock(); Sfx.engineStart(); }
}
export function stop() {
  running = false; setWatch(false); if (drill) { drill.close(); drill = null; } if (Sfx) Sfx.engineStop();
  clearTimeout(pingTimer); cancelAnimationFrame(raf); releaseAll(); fsTried = false; if (line) line.stop();
  if (job || late) { clearTimeout(jobTimer); jobTimer = setTimeout(pump, 0); } else if (T && T.theme && T.theme.campus && window.Campus && !campus) worldKey = warmed = ''; // 남은 준비는 대기실에서 마저. 캠퍼스를 끝내 못 받았으면 다음에 다시
  for (const [id, o] of others) { disposeKart(o.kart); others.delete(id); }
  me = null; attack = null;
  if (root) { root.classList.remove('atk', 'replay'); root.hidden = true; resultOn(false); } // (결과를 켜 둔 채 닫으면 대기실에서 여는 버튼 편집 화면에 버튼이 안 보임)
}
// ---------- 중계 화면 (cast.js가 씀. 메인 화면은 늘, 폰은 watching일 때) ----------
// 메인 화면에는 '내 차'가 없음. 코스 · 차 · 장치 · 아이템 그림은 폰과 똑같은 것을 쓰고, 어느 시각을 어디서 볼지는 cast.js가 정함.
// 코스는 폰처럼 prepare로 대기실에서 조금씩 지어 둠. stage.ready가 참일 때만 draw를 부를 것
export const stage = {
  open(el, pixels) { castEl = el; maxPixels = pixels; api = { me: () => null, send() {} }; }, // prepare보다 먼저 한 번
  ready: (track, light) => built && !job && worldKey === keyOf(track, light) && warmed === worldKey,
  get at() { return castAt; }, get T() { return T; }, get world() { return world; }, get camera() { return camera; }, get renderer() { return renderer; }, get quality() { return quality; }, get key() { return worldKey + (campus ? '+campus' : ''); }, get size() { return gw + 'x' + gh + 'x' + quality + (job || late ? '|' + lastT : ''); }, get itemview() { return items; }, others,
  sync(snap) { phase = snap.phase; syncOthers(snap); }, // 이번 판에 달리는 차들
  items(on) { T.item = on ? 1 : 0; items.start(on); return items; },
  resize(w, h) { if (gw === w && gh === h) return; gw = w; gh = h; applyQuality(); camera.aspect = w / h; camera.updateProjectionMatrix(); },
  slow: tuneQuality, // (지난 장면부터 걸린 ms, 지금): 느리면 선명도를 낮춤
  // 한 장 그리기. now: 보는 시각(서버 시계), go: 그 판의 출발 시각, dt: 지난 장면부터 흐른 '경기' 시간(초), t: 화면 시계, eye: 보고 있는 차({ hi }), aim(camera): 차를 다 놓은 뒤 카메라를 놓고, 지금 보는 차의 자리를 돌려줌, cut: 다시 보기의 새 장면 (자국을 지움. 다음 판이거나 시각이 건너뛰었으면 저절로)
  draw({ now, go, dt, t, eye, aim, cut }) {
    castOn = true; if (cut || go !== goAt || !(now > castAt - 200 && now < castAt + 1500)) skidClear(); castAt = now; camera.userData.rear = false; goAt = go; castEye = eye; fxLeft = go - now;
    if (bananas) drawBananas();
    moveDevices(dt, t); moveScenery(t);
    for (const o of others.values()) {
      if (o.p.t < 0) { o.kart.group.visible = false; continue; }
      o.rolled = showOther(o, 0, t, dt) ? Object.assign(o.rolled || {}, wS0) : null;
      if (!o.rolled && T.bk && o.p.hi >= 0 && o.p.y - o.p.gy < 0.3) o.kart.group.rotation.z += Math.atan(Track.bankAt(T, o.p.hi * T.ds)); // 기울어진 굽이: 차도 길을 따라 기울어짐
      if (!o.rolled) leanOther(o, t, dt);
    }
    towPets(dt, castRun, -1);
    const who = aim(camera); camera.updateMatrixWorld();
    if (townView) townView(camera, who);
    skidFlush(t); if (itemOn()) items.frame(t, dt, camera);
    drawFleet(); if (campus) campus.tick(camera, true); renderer.render(scene, camera); castOn = false;
  },
};
// 테스트용
export function lineState() { return line && line.state(); }
// 말린 길 어귀에서 얼마나 들어와 있는지(m). 카메라를 어귀에서 평평한 길의 것과 섞어서, 드나들 때 화면이 툭 꺾이지 않게 함
function warpDepth(o) {
  let E = T.wpIn;
  if (!E) { // 칸마다: 앞쪽 어귀까지 / 뒤쪽 어귀까지 몇 칸인지
    const N = T.N, a = new Float32Array(N), b = new Float32Array(N);
    for (let k = 0; k < 2 * N; k++) { const i = k % N, j = (2 * N - 1 - k) % N; a[i] = T.wp[i] ? Math.min(N, a[(i + N - 1) % N] + 1) : 0; b[j] = T.wp[j] ? Math.min(N, b[(j + 1) % N] + 1) : 0; }
    E = T.wpIn = [a, b];
  }
  const f = Kart.clamp(o.s / T.ds - o.i, 0, 1);
  return Math.max(0, Math.min(E[0][o.i] - 1 + f, E[1][o.i] - f)) * T.ds;
}
// 말린 길 위의 차: 펼친 길에서의 자리를 말린 면 위로 옮기고, 그 면에 맞춰 세움. 옮겼으면 true (out에 그 자리와 면의 축)
function warpKart(group, x, z, hi, yaw, airH, out) {
  if (!T || !T.hasRoll || hi == null || hi < 0 || !T.wp[hi]) return false;
  Track.locate(T, x, z, hi, 8, wLoc); if (!T.wp[wLoc.i] || Math.abs(wLoc.d) > T.hw[wLoc.i] + 1.5) return false;
  Track.surf(T, wLoc.s, wLoc.d, Math.max(0, airH || 0), out);
  // 길이 가는 방향은 면의 '앞'(두 점 사이를 이은 것)에서 구함. 칸의 방향(T.tx)을 그대로 쓰면 굽은 말린 길에서 차와 카메라가 1m마다 떨리고, 어귀에서 반 칸만큼 툭 돎
  out.ta = Math.atan2(out.tx, out.tz); out.ed = warpDepth(wLoc);
  const a = yaw - out.ta, ca = Math.cos(a), sa = Math.sin(a);
  wC.set(out.tx * ca + out.lx * sa, out.ty * ca + out.ly * sa, out.tz * ca + out.lz * sa).normalize(); // 앞
  wB.set(out.ux, out.uy, out.uz).normalize(); wA.crossVectors(wB, wC).normalize(); wB.crossVectors(wC, wA); // 왼쪽 = 위 × 앞
  group.quaternion.setFromRotationMatrix(wM.makeBasis(wA, wB, wC)); group.position.set(out.x, out.y, out.z);
  return true;
}
export function reset() { doReset(); } // 길 가운데로 복귀 (복귀 버튼과 같음)
export function debug() { return { items: items && items.state(), rearOn, me, inp, ps, T, attack, drill, others, renderer, scene, camera, running, finished, phase, gw, gh, rotated, quality, srvNow, goAt, api, simT, lagMs, myKart, shake, camYaw, camY, camTilt, camRoll, CAM, acc, lite, skid }; }
