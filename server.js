// Kart Party — 서버
// 실행: node server.js  (또는 start.command 더블클릭)
//
// 하는 일
//  - 폰(play.html)과 메인 화면(host.html)에 파일을 보내 줌
//  - 대기실: 참가 · 코스/바퀴 수 설정 · 준비(모두 준비하면 저절로 시작) · 맵 밴(후보 10개에서 하나씩 빼고 남은 맵에서 추첨)
//  - 경기: 각 폰이 보낸 자기 차 위치를 모아서 모두에게 다시 보냄 (초당 30번)
//  - 판정: 바퀴 수 · 순위 · 결승 시각은 서버가 정함 (폰이 보낸 위치를 코스 위에서 따라가며 셈)
//  - 충돌 전달: 한쪽 폰만 감지한 충돌을 상대 폰에 알려 줌 (거리 · 세기 · 횟수 검사)
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');
const { performance } = require('perf_hooks');
const crypto = require('crypto');
const zlib = require('zlib');
const { WebSocketServer } = require('ws');
const qrcode = require('qrcode-generator');
const Track = require('./public/track.js');
const Kart = require('./public/kart.js'); // 봇은 서버가 폰과 같은 계산으로 직접 몰아요
const Items = require('./public/items.js'); // 아이템전 규칙
const Team = require('./public/team.js'); // 팀전 규칙 (순위 점수 · 팀 부스터 · 팀 색)
const Brain = require('./public/botbrain.js'); // 봇의 운전 (학습한 신경망. 불러 두면 Kart.autoDrive가 이걸로 봇을 몲)
const MapView = require('./public/mapview.js'); // 코스 모양 그림 (맵 밴 후보에 씀)

// ---------- 설정 (환경 변수로 바꿀 수 있음) ----------
let port = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_PLAYERS = 8;
const NAME_MAX = 10;
const TICK_MS = Number(process.env.TICK_MS) || 16;                   // 위치를 모아 보내는 간격 (초당 60번)
const COUNT_MS = Number(process.env.COUNT_MS) || 4500;           // 시작을 누른 뒤 출발까지 (3 · 2 · 1 · 출발)
const FINISH_GRACE_MS = (Number(process.env.GRACE_SEC) || 10) * 1000; // 1등이 들어온 뒤 나머지를 기다리는 시간
const DRILL_MAX_MS = 60 * 60 * 1000;                            // 기술 연습장은 결승이 없음: 메인 화면의 '대기실로'나 이 시간이 되면 끝냄
const RACE_MAX_MS = 10 * 60 * 1000;                              // 경기가 이보다 길어지면 끝냄
const RESULT_HOLD_MS = 1500;                                     // 모두 들어온 뒤 결과 화면으로 넘어가기까지
// 맵 밴: 후보 PICK_N개(마지막 하나는 '기타 랜덤')를 보여 주고, PICK_MS 동안 한 사람이 하나씩 뺌 → DRAW_MS 동안 남은 맵에서 뽑는 모습을 보여 준 뒤 출발
const PICK_N = 10, PICK_MS = Number(process.env.PICK_MS) || 5000, DRAW_MS = Number(process.env.DRAW_MS) || 3600; // (뽑는 모습의 앞 2.1초는 돌아가는 불빛: pickview.js ROLL_MS)
const PICK_SKIP = 3;                                             // 최근에 한 코스 이만큼은 후보에 안 넣음
const AUTO_MS = Number(process.env.AUTO_MS) || 3000;             // 모두 준비한 뒤 저절로 시작하기까지 (맵 밴일 때는 고르는 5초가 있어서 바로 넘어감)
const DROP_AFTER_MS = 20000;                                     // 대기실에서 연결이 끊긴 사람을 지우기까지
const WORLD_BACKLOG = 4096;                                      // 폰으로 보낼 것이 이만큼 밀려 있으면 위치 소식은 건너뜀 (빠른 길 없이 켰을 때만. 빠른 길은 폰이 어디까지 받았는지 보고 스스로 건너뜀)
const STATE_GAP_MS = 100, LAP_GAP_MS = 1000;                     // 경기 중 전체 상태를 보내는 최소 간격 · 누가 출발선을 지난 것만 알릴 때의 간격 (broadcast)
// 와이파이 부담 줄이기: 폰이 많을수록 위치를 덜 자주 주고받음. 폰 수 ≤ 앞 숫자면 뒤 간격(ms)으로 (폰 → 서버, 서버 → 폰 모두)
// 와이파이는 보내는 '개수'가 많을 때 막힘: 폰 8대가 초당 60번씩 주고받으면 공유기를 지나는 소식이 초당 1000개가 넘음 → 20번이면 약 360개.
// 다른 차는 받은 위치 · 속도로 이어 계산해서 그리므로(kart.js Proxy) 간격이 길어져도 부드럽게 보임. 메인 화면은 같은 컴퓨터라 언제나 매 틱
// NET_MS=33처럼 켜면 폰 수와 상관없이 그 간격으로 (견줘 볼 때)
const NET_STEPS = [[3, 16], [5, 33], [Infinity, 50]], NET_MS = Math.min(200, Number(process.env.NET_MS) || 0);
const SPEED_LIMIT = 70;                                          // 마지막으로 인정한 위치에서 이 속도(m/s)로 갈 수 있는 거리보다 멀면 진행으로 치지 않음 (부스터 + 발판 최고 54)
const SECTOR_MIN_MS = 2000;                                      // 한 구간을 이보다 빨리 지날 수는 없음
const BUMP_MAX = 80;                                             // 전달하는 충격의 최대 세기 (m/s). 무거운 몸싸움 카트가 가벼운 차를 정면으로 받으면 같은 무게일 때의 1.5배까지 감
const BUMP_DIST = 8;                                             // 두 차가 이보다 멀면 충돌 전달을 거절 (m)
const BAN_BACK_MS = Number(process.env.BAN_BACK_MS) || 6000;      // 밟힌 바나나가 다시 생기기까지
const BUMP_GAP_MS = 120;                                         // 같은 두 차 사이 전달 최소 간격
// 기본 카트만: 1이면 모든 판을 '기본' 카트로 고정 (폰의 카트 종류 고르기가 잠기고, 메인 화면에서도 못 끔). 판마다 켜고 끄는 것은 메인 화면 설정
const BASIC_LOCK = process.env.BASIC_KART === '1';
const COLORS = ['#ff3d8b', '#2f8bff', '#3ddc5b', '#ffc21a', '#9b5cff', '#ff7a1a', '#19d3c5', '#f2f2f2'];
const F_GHOST = 16, F_DONE = 32;

// ---------- 주소 ----------
// 안드로이드 폰(Termux)에서는 os.networkInterfaces()가 권한 문제로 실패할 수 있어서, 그럴 때는 다른 방법으로 내 주소를 알아냄:
//  1) 바깥으로 나가는 길을 물어봄 (UDP 소켓을 '연결'만 해 보고 내 쪽 주소를 읽음. 실제로 보내는 것은 없음)
//  2) 누가 접속해 오면 그 연결의 '내 쪽 주소'를 기억
// 허브(party-hub)로 켜졌을 때: 허브가 HUB_URL을 넘겨줌. 로그인은 허브에서 하고, 여기는 폰이 가져온 표(token)를 허브에 물어 누구인지 앎
const HUB_URL = process.env.HUB_URL || null, HUB_PORT = Number(process.env.HUB_PORT) || 0, HUB_DIR = process.env.HUB_DIR || null;
// 빠른 길 (허브의 link/server.js, 여섯 게임이 같이 씀): 위치처럼 새것이 오면 옛것은 쓸모없는 소식만 이 길로. 웹소켓은 와이파이가 0.2초만 끊겨도 빠진 것이 다시 올 때까지 뒤의 것이 모두 기다려서 그 폰만 툭툭 끊겨 보임.
// 이 길로 간 것은 사라질 수 있고, 웹소켓으로 간 것보다 먼저 닿을 수도 늦게 닿을 수도 있음 → 빠지면 안 되는 것(바퀴 · 아이템 · 충돌 · 상태)은 언제나 send. 허브 없이 켰으면 예전처럼 모두 웹소켓으로
const LINK = (() => { try { return require(path.join(HUB_DIR, 'link', 'server.js')); } catch { return null; } })();
function fast(ws, text) {
  if (LINK) LINK.fast(ws, text);
  else if (ws && ws.readyState === 1 && ws.bufferedAmount < WORLD_BACKLOG) ws.send(text);
}
function hubWho(token, cb) { // 허브에 '이 표는 누구 거예요?' → cb(아이디 | null)
  if (!HUB_URL || typeof token !== 'string' || token.length < 10 || token.length > 100) return cb(null);
  let done = false; const fin = (v) => { if (!done) { done = true; cb(v); } };
  const req = http.get(HUB_URL + '/api/who?t=' + encodeURIComponent(token), (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => { try { const j = JSON.parse(b); fin(typeof j.id === 'string' ? j.id : null); } catch { fin(null); } }); });
  req.on('error', () => fin(null)); req.setTimeout(3000, () => { req.destroy(); fin(null); });
}
const HOST_ANYWHERE = process.env.HOST_ANYWHERE === '1'; // 1이면 메인 화면(/host)을 다른 기기에서도 열 수 있음 (폰을 서버로 쓰고 패드 · TV에 메인 화면을 띄울 때)
const isV4 = (a) => a.family === 'IPv4' || a.family === 4;
const seenLocal = new Set(); // 다른 방법으로 알아낸 내 주소
function netIfs() { try { return os.networkInterfaces() || {}; } catch { return {}; } }
function probeAddress() {
  for (const target of ['8.8.8.8', '192.168.0.1', '10.0.0.1']) {
    try {
      const sock = require('dgram').createSocket('udp4');
      sock.on('error', () => { try { sock.close(); } catch { /* 무시 */ } });
      sock.connect(9, target, () => { try { const a = sock.address().address; if (a && a !== '0.0.0.0' && !a.startsWith('127.')) seenLocal.add(a); } catch { /* 무시 */ } try { sock.close(); } catch { /* 무시 */ } });
    } catch { /* 무시 */ }
  }
}
function noteLocal(sock) { // 접속해 온 연결에서 '내 쪽 주소'를 배움
  const a = (sock.localAddress || '').replace(/^::ffff:/, '');
  if (a && /^\d+\.\d+\.\d+\.\d+$/.test(a) && !a.startsWith('127.') && !a.startsWith('169.254.')) seenLocal.add(a);
}
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(netIfs())) {
    for (const a of list || []) if (isV4(a) && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
  }
  // 맥이 인터넷 공유로 와이파이를 직접 만들면 폰들은 bridge100(보통 192.168.2.1) 쪽에 있음 → 맨 앞. (192.168.64부터는 가상 컴퓨터가 쓰는 자리라 뺌)
  // 아이폰을 USB로 꽂은 쪽(172.20.10.x)은 다른 폰이 닿을 수 없으니 뒤로. 단, en0이면 맥이 아이폰 핫스팟에 붙은 것이라 그대로
  const rank = ({ name: n, address: a }) => (/^bridge1\d\d$/.test(n) && /^192\.168\.([2-9]|[1-5]\d|6[0-3])\./.test(a) ? 0 : n === 'en0' ? 1 : a.startsWith('172.20.10.') ? 4 : /^en\d+$/.test(n) ? 2 : /^(eth|wl)/.test(n) ? 3 : 5);
  out.sort((a, b) => rank(a) - rank(b));
  for (const a of seenLocal) if (!out.some((o) => o.address === a)) out.push({ name: '?', address: a });
  return out;
}
function joinUrl() {
  const lan = lanAddresses();
  return `http://${process.env.HOST_IP || (lan[0] && lan[0].address) || 'localhost'}:${HUB_PORT || port}/`; // (허브로 켰으면 QR은 허브 주소: 거기서 로그인하고 이 게임으로 넘어옴)
}
// 이 컴퓨터에서 온 연결인지 (메인 화면은 이 컴퓨터에서만 열 수 있음). 상대 주소와 내 쪽 주소가 같으면 내가 나에게 접속한 것
function isLocal(sock) {
  const a = (sock.remoteAddress || '').replace(/^::ffff:/, ''), mine = (sock.localAddress || '').replace(/^::ffff:/, '');
  if (!a) return false;
  if (a === '127.0.0.1' || a === '::1' || a === mine) return true;
  for (const list of Object.values(netIfs())) for (const i of list || []) if (i.address === a) return true;
  return false;
}

// ---------- 상태 ----------
const players = new Map(); // key → player
const hosts = new Set();
let nextId = 1;
let phase = 'lobby';       // lobby → (맵 밴이면 pick) → race → result → (모두 준비하면) pick · race …
let trackId = Track.list()[0].id;
let laps = Track.build(trackId).laps;
const settings = { bump: true, inf: false, ban: true, tow: true, ex: true, veto: true, random: false, basic: BASIC_LOCK, lite: false, item: false, team: false, bots: 0, botLevel: 1 }; // item: 아이템전 (끄면 스피드전). team: 팀전 (빨강 · 파랑, 스피드전에서만. 규칙은 team.js). tow: 견인 (1등과 벌어지면 조금씩 빨라짐, 펫이 더 키워 줌. 끄면 펫도 안 나옴). ex: 익시드 (끄면 모두 게이지가 안 참: 폰은 버튼을 숨기고 봇도 못 씀. 연습장은 익시드 구역이 있어서 늘 켜 둠). ban: 바나나 껍질 (끄면 바나나 코스에서도 바나나가 없음)
// basic: 기본 카트만 (켜면 모두 '기본' 카트로 달림. 폰에서 고른 카트 종류는 그대로 기억해 두었다가 끄면 다시 씀)
// lite: 가벼운 그래픽 (모든 폰의 먼 배경 · 자잘한 장식을 줄임. 주행은 똑같음. 폰마다 따로 켤 수도 있음: play.html)
// veto: 맵 밴 (후보 10개에서 하나씩 빼고 남은 맵에서 추첨) · random: 코스 랜덤 (시작할 때 서버가 고름). 둘 다 끄면 메인 화면에서 고른 코스 · bump: 차끼리 충돌, inf: 무한 부스터, bots: 봇 수, botLevel: 봇 실력 0 쉬움 · 1 보통 · 2 어려움 · 3 최강 · 4 지옥 · 5 신 · 6 초월 · 7 종말 (이름은 kart.js의 BOT.LEVELS)
let T = Track.build(trackId);
let goAt = 0;              // 출발 시각 (서버 시계, ms)
let endAt = 0;             // 경기를 끝낼 시각 (1등이 들어오면 정해짐)
let results = [];
let teamRes = null;        // 팀전 결과 { sum: [빨강, 파랑], win, tie } (개인전이면 null)
let lastOrder = [];        // 지난 경기 순위 (다음 출발 순서를 뒤집는 데 씀)
const now = () => performance.now();
const loc = { i: 0, s: 0, d: 0, nx: 0, nz: 0 }, loc2 = { i: 0, s: 0, d: 0, nx: 0, nz: 0 };

function cleanName(raw) {
  const s = String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, NAME_MAX).join('').trim();
}
function uniqueName(name, selfKey) {
  const taken = new Set();
  for (const p of players.values()) if (p.key !== selfKey) taken.add(p.name);
  if (!taken.has(name)) return name;
  for (let n = 2; n < 100; n++) {
    const base = Array.from(name).slice(0, NAME_MAX - String(n).length).join('');
    if (!taken.has(base + n)) return base + n;
  }
  return name;
}
function freeColor() {
  const used = new Set([...players.values()].map((p) => p.color));
  return COLORS.find((c) => !used.has(c)) || COLORS[players.size % COLORS.length];
}
const findPlayer = (id) => { for (const p of players.values()) if (p.id === id) return p; return null; };
const racers = () => [...players.values()].filter((p) => p.racing);

function publicPlayer(p) {
  const a = p.bot ? null : getAcc(p.acct), t = a ? tierOf(a.rp) : null;
  return { id: p.id, name: p.name, color: colorOf(p), team: teamOf(p), nt: phase === 'result' && teamOn() ? p.team : undefined, skin: p.skin | 0, pet: petIdOf(p), m: massOf(p), bot: !!p.bot, ready: p.bot ? undefined : !!p.ready, veto: phase === 'pick' && p.veto != null ? p.veto : undefined, tier: t ? t.name : null, tierC: t ? t.color : null, tierS: t ? t.short : null, tierFx: t ? t.fx : null, rp: a ? a.rp : null, connected: p.connected, racing: !!p.racing, lap: p.ps ? p.ps.lap : -1, best: p.best || null, pb: a && a.best && a.best[trackId] > 0 ? a.best[trackId] : null, fin: p.finishT == null ? null : Math.round(p.finishT), place: p.place || null };
}
// 지금 보여 줄 팀: 달리는 중(결과 화면 포함)에는 그 판의 팀, 대기실 · 맵 밴에서는 다음 판의 팀 (nt: 결과 화면에서 바꾼 다음 판의 팀). 개인전이면 없음
function teamOf(p) { return p.racing ? (TG ? p.rteam : undefined) : teamOn() ? p.team : undefined; }
// 화면에 보이는 색: 팀전이면 팀 색(같은 팀 안에서는 밝기로 구별), 아니면 자기 색
function colorOf(p) { const t = teamOf(p); return t == null ? p.color : Team.shade(t, p.racing ? p.rshade : p.shade); }
// 상대 카트 종류는 숨김: 다른 사람(봇 포함)이 어떤 카트인지는 메인 화면에도, 다른 폰에도 보내지 않음.
// 폰은 자기 카트 종류만 받음 (아래 mine). 차끼리 부딪힐 때 계산에 필요한 무게(m)만 경기 중 · 충돌 켬일 때 보냄 (화면에는 안 나옴)
// 이 사람이 탈 카트 종류: 경기 중(결과 화면 포함)에는 그 판에 정해진 것, 대기실에서는 다음 판에 탈 것 (봇은 시작할 때 무작위로 정해서 대기실에서는 null)
function ktOf(p) {
  if (phase !== 'lobby' && p.racing && p.rkt != null) return p.rkt;
  if (p.bot) return null;
  return settings.basic ? 0 : p.kt | 0;
}
// 플라잉펫: 차 옆에서 날아서 누구에게나 보임 (카트 종류와 달리 안 숨김). 경기 중에는 그 판에 데리고 나온 것. 견인을 끄면 아무도 안 데리고 나옴 (고른 것은 기억해 두었다가 켜면 다시 나옴)
const petIdOf = (p) => (!settings.tow ? undefined : phase !== 'lobby' && p.racing && p.rpet != null ? p.rpet : p.bot ? undefined : p.pet | 0);
function massOf(p) { return phase === 'race' && p.racing && settings.bump && p.rkt != null ? Kart.typeOf(p.rkt).mass : undefined; }
// 그 폰에게만 가는 내 정보: 내 카트 종류(kt)와 이 코스 내 최고 기록을 낸 카트(pbK)
function mine(p) {
  const a = p.bot ? null : getAcc(p.acct);
  return { kt: ktOf(p), pbK: a && a.bestK && a.best && a.best[trackId] > 0 && Number.isInteger(a.bestK[trackId]) ? a.bestK[trackId] : null };
}
const nextCourse = () => (phase === 'race' ? null : settings.veto ? (cand ? candTrack(leader()) : null) : settings.random ? nextTrack : null); // 다음에 달릴 차례인 코스 (정해진 것이 없으면 null: 지금 고른 코스)
function snapshot() {
  // 다음 코스를 대기실에서 미리 정해 둠: 폰이 그 코스를 미리 지어 놓음 (화면에는 안 보여 줌). 맵 밴은 지금까지 안 빠진 맵 가운데 뽑힐 차례인 것 (빠지면 바뀜)
  const waiting = phase !== 'race';
  if (waiting && settings.random && !nextTrack) nextTrack = nextRandomTrack();
  if (waiting && settings.veto && !cand) cand = makeCand();
  return {
    t: 'state', phase, track: trackId, trackName: T.name, p2p: T.p2p, drill: T.drill, hasBan: T.bananas.length > 0, tracks: Track.list(), next: nextCourse(), autoAt: Math.round(autoAt),
    cand: waiting && settings.veto ? cand.list : undefined, pick: phase === 'pick' ? { at: Math.round(pick.at), endAt: Math.round(pick.endAt), win: pick.win, real: pick.win == null ? null : candTrack(pick.win), out: vetoed() } : undefined, // 맵 밴: 후보 · 고르는 중(out: 빠진 것) · 뽑힌 것(win: 몇째, real: 진짜 코스)
    laps, settings, basicLock: BASIC_LOCK, max: MAX_PLAYERS,
    goAt: Math.round(goAt), endAt: endAt ? Math.round(endAt) : 0, now: Math.round(now()),
    teamOn: teamOn(), teamRace: phase === 'race' || phase === 'result' ? !!TG : undefined, teamRes: phase === 'result' ? teamRes : undefined, // 팀전: 켜 두었는지(대기실의 팀 나누기) · 이번 판이 팀전인지 · 결과
    players: [...players.values()].map(publicPlayer), results, rank: ranking(), records: trackTop(trackId, 3), // records: 지금 코스의 기록 1~3등
    net: netMs(), // 폰이 내 차 상태를 보내는 간격(ms)
  };
}
function send(ws, msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function sendAll(msg) {
  const data = JSON.stringify(msg);
  for (const ws of hosts) if (ws.readyState === 1) ws.send(data);
  for (const p of players.values()) if (p.ws && p.ws.readyState === 1) p.ws.send(data);
}
// 전체 상태: 메인 화면과 폰에 같은 내용 + 폰마다 끝에 자기 정보(mine)만 붙임 (한 번만 JSON으로 만들고 꼬리만 바꿈)
function sendState() {
  const data = JSON.stringify(snapshot()), head = data.slice(0, -1);
  for (const ws of hosts) if (ws.readyState === 1) ws.send(data);
  for (const p of players.values()) if (p.ws && p.ws.readyState === 1) p.ws.send(head + ',"mine":' + JSON.stringify(mine(p)) + '}');
}
// 전체 상태 보내기: 같은 순간에 여러 번 불려도 한 번만. 경기 중에는 gap(ms)에 최대 한 번 (빼면 0.1초).
// 출발선을 지난 것만 알릴 때는 LAP_GAP_MS: 5KB가 넘는 소식이라 8대가 줄지어 선을 지날 때마다 보내면 폰이 멈칫함. 바퀴 · 순위는 위치 소식('w')에, 바퀴 시간은 'lap' · 'pb' · 'rec'에 따로 있어서 늦어도 보이는 것은 그대로
let stateDue = 0, stateTimer = null, stateSentAt = 0; // stateDue: 보내기로 한 시각 (0 = 없음)
function broadcast(gap) {
  const t = now(), due = phase === 'race' ? Math.max(t, stateSentAt + (gap || STATE_GAP_MS)) : t;
  if (stateDue && stateDue <= due) return; // 이미 그 전에 보내기로 함
  clearTimeout(stateTimer); stateDue = due; // (나중에 보내기로 했던 것이 있으면 앞당김: 완주 · 나감 · 경기 끝은 기다리지 않게)
  const flush = () => { stateDue = 0; stateSentAt = now(); sendState(); };
  if (due > t) stateTimer = setTimeout(flush, due - t); else setImmediate(flush);
}

// 지금 연결된 폰 수에 맞는 주고받기 간격
function netMs() {
  if (NET_MS > 0) return NET_MS;
  let n = 0; for (const p of players.values()) if (!p.bot && p.ws && p.ws.readyState === 1) n++;
  for (const [max, ms] of NET_STEPS) if (n <= max) return ms;
  return 50;
}

function removePlayer(p, reason) {
  clearTimeout(p.dropTimer);
  players.delete(p.key); if (IG) IG.cars.delete(p.id);
  if (p.ws) { send(p.ws, { t: 'you', id: null, reason: reason || null }); p.ws.player = null; }
  syncBots();
}

// ---------- 계정 · 티어 ----------
// 아이디/비밀번호로 가입하면 전적과 랭크 점수(RP)가 이 컴퓨터의 data/accounts.json에 남아요. 닉네임과는 별개.
// 집에서 하는 게임이라 간단하게만: 비밀번호는 소금을 쳐서 해시로 저장하지만, 와이파이로는 그대로 오가요.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data'), ACC_FILE = path.join(DATA_DIR, 'accounts.json');
let accounts = {};
try { const v = JSON.parse(fs.readFileSync(ACC_FILE, 'utf8')); if (v && typeof v === 'object') accounts = v; }
catch (e) {
  // 파일이 없으면 처음 실행. 파일은 있는데 못 읽으면(깨짐): 그대로 시작하면 다음 저장 때 빈 내용으로 덮여서 전적 · 코스 기록이 모두 사라지므로, 옆에 따로 옮겨 둠
  if (e.code !== 'ENOENT') { const keep = ACC_FILE + '.broken-' + Date.now(); try { fs.renameSync(ACC_FILE, keep); console.log('계정 파일을 읽지 못해서 ' + keep + ' 로 옮겨 두고 새로 시작해요: ' + e.message); } catch { /* 옮기지도 못함 */ } }
}
let saveTimer = null;
function writeAccounts() {
  saveTimer = null;
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(ACC_FILE + '.tmp', JSON.stringify(accounts)); fs.renameSync(ACC_FILE + '.tmp', ACC_FILE); }
  catch (e) { console.log('계정 저장 실패: ' + e.message); }
}
function saveAccounts() { clearTimeout(saveTimer); saveTimer = setTimeout(writeAccounts, 200); } // (잇달아 바뀌면 0.2초 뒤에 한 번만 씀)
// 끌 때(Ctrl + C, 허브가 끌 때): 아직 파일에 못 쓴 것(방금 세운 기록 · 점수)이 있으면 쓰고 꺼짐
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { if (saveTimer) { clearTimeout(saveTimer); writeAccounts(); } if (layTimer) { clearTimeout(layTimer); writeLay(); } process.exit(0); });
// [시작 점수, 이름, 색, 배지에 쓰는 줄임말, 꾸미기]. 티어 사이 간격이 300점씩 넓어져요 (300 · 600 · 900 … 2400). 티어를 더 넣으려면 아래에 한 줄만 더하면 돼요.
// (2026-12-21에 올라가기 어렵게 바꿈. 예전 간격은 100 · 150 … 450, 레전드 2200. 점수는 그대로 두고 티어만 새 기준으로 다시 매김)
// 색은 화면의 티어 이름과 그 사람 카트의 부스터 · 드리프트 불꽃 색으로 써요. 꾸미기는 겉모습만 바꾸고 주행에는 영향이 없어요:
//  'aura' = 차 밑 빛 고리 + 출발선 빛기둥, 'bolt' = 거기에 번개, 'rainbow' = 거기에 무지개색
const TIERS = [[0, '브론즈', '#d08a52', '브', ''], [300, '실버', '#c9d1dc', '실', ''], [900, '골드', '#ffd23a', '골', ''], [1800, '플래티넘', '#4fe3c1', '플', ''], [3000, '다이아', '#62b8ff', '다', ''], [4500, '마스터', '#c583ff', '마', ''],
  [6300, '그랜드마스터', '#ff5d6c', '그마', 'aura'], [8400, '챌린저', '#ff9a3d', '챌', 'bolt'], [10800, '레전드', '#fff1a8', '레', 'rainbow']];
function tierOf(rp) { let k = 0; for (let i = 0; i < TIERS.length; i++) if (rp >= TIERS[i][0]) k = i; return { k, name: TIERS[k][1], color: TIERS[k][2], short: TIERS[k][3], fx: TIERS[k][4], next: TIERS[k + 1] ? TIERS[k + 1][0] : null }; }
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 24).toString('hex');
function getAcc(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(accounts, id) ? accounts[id] : null; }
function accInfo(id) { const a = getAcc(id); if (!a) return null; const t = tierOf(a.rp); return { id, rp: a.rp, tier: t.name, tierK: t.k, tierC: t.color, next: t.next, races: a.races, wins: a.wins }; }
function ranking() { return Object.keys(accounts).filter((id) => accounts[id].races > 0).sort((a, b) => accounts[b].rp - accounts[a].rp || accounts[b].wins - accounts[a].wins).slice(0, 8).map(accInfo); }
// ---------- 코스별 최고 기록 ----------
// 로그인한 사람의 코스별 최고 기록을 계정에 남김. 무한 부스터 모드에서는 안 남김.
// 기록 = 출발선을 넘은 순간부터 다음에 넘는 순간까지의 한 바퀴 시간 (첫 바퀴도 같음). 편도 코스는 출발선을 넘은 순간부터 결승선까지.
// (경기 순위에 쓰는 완주 시간은 출발 신호부터라서, 1바퀴 경기 · 편도 코스에서는 기록이 완주 시간보다 조금 짧음)
// 기록에는 그 기록을 세운 카트 종류도 같이 남김 (a.bestK[코스] = 번호. 카트 종류가 생기기 전 기록은 없음). 순위는 카트와 상관없이 같이 매김. 종류는 본인 폰에만 보여 줌
function trackTop(id, n) { // 그 코스의 기록 순위
  const out = [];
  for (const k of Object.keys(accounts)) { const b = accounts[k].best; if (b && typeof b === 'object' && b[id] > 0) out.push({ id: k, ms: b[id] }); } // (기록을 낸 카트 종류는 숨김: 그 사람 폰에만 mine.pbK로 감)
  return out.sort((x, y) => x.ms - y.ms).slice(0, n);
}
function onRecord(p, ms) {
  const a = p.bot ? null : getAcc(p.acct);
  ms = Math.round(ms);
  if (!a || IG || TG || settings.inf || (!settings.ban && T.bananas.length) || !(ms > 3000)) return; // (바나나를 끈 바나나 코스는 더 쉬워서 기록으로 안 침. 아이템전도 운이 섞여서, 팀전은 팀 부스터가 더 오래가서 안 침)
  if (!a.best || typeof a.best !== 'object') a.best = {};
  const prev = a.best[trackId] > 0 ? a.best[trackId] : null, top = trackTop(trackId, 1)[0];
  if (prev != null && ms >= prev) return;
  a.best[trackId] = ms;
  if (!a.bestK || typeof a.bestK !== 'object') a.bestK = {};
  a.bestK[trackId] = p.rkt | 0; saveAccounts();
  const rec = !top || ms < top.ms; // 코스 신기록 (모든 계정 중 1등)
  p.newPb = true; p.pbMs = ms; if (rec) p.newRec = true;
  console.log(`  ${rec ? '코스 신기록' : '개인 최고'}: ${p.acct} ${T.name} ${(ms / 1000).toFixed(2)}초 (${Kart.typeOf(p.rkt).name} 카트)`);
  send(p.ws, { t: 'pb', track: trackId, ms, prev, rec, kt: p.rkt | 0 });
  if (rec) sendAll({ t: 'rec', track: trackId, id: p.acct, name: p.name, ms });
}

// 버튼 크기 · 위치: 계정마다, 기기(폰 종류 + 화면 크기로 만든 이름)마다 따로 기억해 둠. { v: 배치, at: 저장한 때, ct: 바꾼 때(그 폰의 시계) }
// 로그인 안 하고 들어와도 돌아오게 '기기 + 닉네임'으로도 data/layouts.json에 기억함 (이 컴퓨터의 주소가 바뀌면 폰 브라우저에 저장한 것도 로그인도 안 보이므로). by: 바꾼 계정
const LAYOUT_KEYS = ['bL', 'bR', 'bDrift', 'bBoost', 'bBrake', 'bReset', 'bFull', 'bExceed', 'bInst'], LAYOUT_DEVICES = 8;
const devOk = (d) => typeof d === 'string' && /^[a-z0-9]{4,24}$/.test(d);
function cleanLayout(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {}, r = (n) => Math.round(n * 10000) / 10000;
  for (const k of LAYOUT_KEYS) {
    const c = v[k]; if (!c || typeof c !== 'object') continue;
    const x = c.x, y = c.y, sc = c.s;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    out[k] = { x: r(Math.max(0, Math.min(1, x))), y: r(Math.max(0, Math.min(1, y))), s: typeof sc === 'number' && Number.isFinite(sc) ? r(Math.max(0.5, Math.min(2.2, sc))) : 1 };
  }
  return out;
}
const LAY_FILE = path.join(DATA_DIR, 'layouts.json'), LAY_MAX = 200;
let guestLay = {}, layTimer = null;
try { const v = JSON.parse(fs.readFileSync(LAY_FILE, 'utf8')); if (v && typeof v === 'object') guestLay = v; } catch { /* 처음 실행했거나 깨짐: 새로 시작 (폰에도 있으니 다시 들어오면 채워짐) */ }
function writeLay() {
  layTimer = null;
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(LAY_FILE + '.tmp', JSON.stringify(guestLay)); fs.renameSync(LAY_FILE + '.tmp', LAY_FILE); }
  catch (e) { console.log('버튼 배치 저장 실패: ' + e.message); }
}
const hasLay = (box, k) => !!box && Object.prototype.hasOwnProperty.call(box, k);
function putLay(box, k, v, ct, by, max) { // 바뀌었으면 true. 기본 배치(빈 값)도 남겨 둠: '처음으로'를 누른 것을 다른 주소에 남아 있던 예전 배치가 되살리지 않게
  ct = Number.isFinite(ct) && ct > 0 ? ct : 0;
  const old = hasLay(box, k) ? box[k] : null; if (old && (ct < (old.ct || 0) || (ct === (old.ct || 0) && JSON.stringify(old.v) === JSON.stringify(v)))) return false; // 더 나중에 바꾼 것이 이미 있거나 똑같음
  box[k] = { v, at: Date.now(), ct }; if (by) box[k].by = by;
  const ks = Object.keys(box); if (ks.length > max) delete box[ks.sort((p, q) => box[p].at - box[q].at)[0]]; // 너무 많으면 가장 오래된 것부터 지움
  return true;
}
function layoutOf(id, m) { // 로그인 답에 붙이는 이 기기의 배치
  const b = getAcc(id).layouts; if (!b || !devOk(m.dev)) return null;
  if (!hasLay(b, m.dev) && devOk(m.dev0) && hasLay(b, m.dev0)) { b[m.dev] = b[m.dev0]; delete b[m.dev0]; saveAccounts(); } // 기기 이름에서 브라우저 버전을 빼기 전에 저장한 것
  return hasLay(b, m.dev) ? { layout: b[m.dev].v, layoutAt: b[m.dev].ct || 0 } : null;
}
const guestKey = (m) => { const n = cleanName(m.name); return devOk(m.dev) && n ? m.dev + '|' + n : ''; };
function onLayout(ws, m) { // 폰이 버튼을 옮기면 저장
  const a = getAcc(ws.acct), v = cleanLayout(m.v); if (!v || !devOk(m.dev)) return;
  if (a) { if (!a.layouts || typeof a.layouts !== 'object') a.layouts = {}; if (putLay(a.layouts, m.dev, v, m.at, '', LAYOUT_DEVICES)) saveAccounts(); }
  const k = guestKey(m), by = a ? ws.acct : getAcc(m.by) ? m.by : '';
  if (k && putLay(guestLay, k, v, m.at, by, LAY_MAX)) { clearTimeout(layTimer); layTimer = setTimeout(writeLay, 200); }
}
function onGetLayout(ws, m) { // 로그인 안 한 폰이 물어봄
  const k = guestKey(m), q = k && hasLay(guestLay, k) ? guestLay[k] : null;
  send(ws, { t: 'layout', v: q ? q.v : null, at: q ? q.ct : 0, by: q ? q.by : '' });
}
function onAccountMessage(ws, m) {
  const reply = (o) => send(ws, Object.assign({ t: 'acct' }, o, o.ok && !o.out ? layoutOf(o.id, m) : null));
  const bind = (id) => { ws.acct = id; if (ws.player) ws.player.acct = id; };
  if (m.t === 'logout') { bind(null); reply({ ok: true, out: true }); return broadcast(); }
  if (m.t === 'auth' && HUB_URL && typeof m.hub === 'string') { // 허브 계정으로 로그인 (허브에서 받은 표)
    return hubWho(m.hub, (id) => {
      if (ws.readyState !== 1) return;
      if (!id || !/^[A-Za-z0-9_가-힣]{2,16}$/.test(id) || id === '__proto__' || id === 'constructor') return reply({ ok: false, code: 'expired', quiet: true });
      if (!getAcc(id)) { accounts[id] = { rp: 0, races: 0, wins: 0, made: Date.now(), hub: true }; saveAccounts(); } // 허브에서 새로 만든 계정: 카트 기록 칸을 새로 만듦
      for (const q of players.values()) if (q.acct === id && q.ws && q.ws !== ws && q.connected) return reply({ ok: false, code: 'in_use' });
      bind(id); reply(Object.assign({ ok: true, hub: true }, accInfo(id))); broadcast();
    });
  }
  if (HUB_URL && (m.t === 'signup' || m.t === 'login')) return reply({ ok: false, code: 'hub' }); // 허브로 켰을 때는 로그인 · 가입을 허브에서만
  if (m.t === 'auth') { // 저장해 둔 표(token)로 자동 로그인
    const id = typeof m.token === 'string' && m.token.length > 10 ? Object.keys(accounts).find((k) => accounts[k].token === m.token) : null;
    if (!id) return reply({ ok: false, code: 'expired', quiet: true });
    bind(id); reply(Object.assign({ ok: true, token: accounts[id].token }, accInfo(id))); return broadcast();
  }
  const id = typeof m.id === 'string' ? m.id.trim() : '', pw = typeof m.pw === 'string' ? m.pw : '';
  if (!/^[A-Za-z0-9_가-힣]{2,16}$/.test(id) || id === '__proto__' || id === 'constructor') return reply({ ok: false, code: 'bad_id' });
  if (pw.length < 1 || pw.length > 64) return reply({ ok: false, code: 'bad_pw' });
  let a = getAcc(id);
  if (m.t === 'signup') {
    if (a) return reply({ ok: false, code: 'taken' });
    if (Object.keys(accounts).length >= 500) return reply({ ok: false, code: 'full' });
    const salt = crypto.randomBytes(8).toString('hex');
    a = accounts[id] = { salt, pw: hashPw(pw, salt), token: crypto.randomBytes(16).toString('hex'), rp: 0, races: 0, wins: 0, made: Date.now() };
    saveAccounts();
  } else if (!a || a.pw !== hashPw(pw, a.salt)) return reply({ ok: false, code: 'wrong' });
  for (const q of players.values()) if (q.acct === id && q.ws && q.ws !== ws && q.connected) return reply({ ok: false, code: 'in_use' }); // 같은 계정으로 두 폰이 동시에 못 들어옴
  bind(id); reply(Object.assign({ ok: true, token: a.token }, accInfo(id))); broadcast();
}
// 경기가 끝나면 로그인한 사람의 점수를 바꿈: 1등 +25 … 꼴찌 -15 (완주 못 하면 적어도 -10).
// 상대가 봇뿐이면 봇 실력에 따라 덜 오르고(쉬움 30% · 보통 60% · 어려움 100% · 최강 130% · 지옥 160% · 신 200% · 초월 250% · 종말 300%), 내려갈 때는 절반만 내려감.
const BOT_RP = [0.3, 0.6, 1, 1.3, 1.6, 2, 2.5, 3];
function rateRace(order) {
  const n = order.length, people = order.filter((p) => !p.bot).length, out = new Map();
  if (n < 2 || IG || TG) return out; // (아이템전은 운이 섞여서, 팀전은 팀을 돕느라 자기 순위를 내준 사람이 손해 보지 않게 티어 점수가 안 바뀜)
  order.forEach((p, k) => {
    const a = p.bot ? null : getAcc(p.acct); if (!a) return;
    let d = 25 - 40 * k / (n - 1);
    if (p.finishT == null) d = Math.min(d, -10);
    if (people < 2) d *= d > 0 ? (BOT_RP[settings.botLevel] || 1) : 0.5;
    d = Math.round(d);
    const before = tierOf(a.rp).k;
    a.rp = Math.max(0, a.rp + d); a.races++; if (k === 0) a.wins++;
    const t = tierOf(a.rp);
    out.set(p.id, { rp: a.rp, d, tier: t.name, tierC: t.color, up: t.k > before, down: t.k < before });
  });
  if (out.size) saveAccounts();
  return out;
}

// ---------- 봇 ----------
// 봇은 참가자 목록에 사람과 똑같이 들어가요 (연결만 없음). 사람이 들어와 자리가 모자라면 봇이 빠져요.
function humans() { let n = 0; for (const p of players.values()) if (!p.bot) n++; return n; }
// 팀전이면 두 팀의 인원이 똑같아지게 봇을 더 넣고(혼자면 1대1), 적은 팀에 세움. 사람은 고른 팀에 그대로 있음
function botPlan(start) { // 몇 대가 있어야 하는지 { want, h: 팀마다 사람 수, half: 팀전에서 한 팀의 인원 }
  if (!teamOn()) return { want: Math.max(0, Math.min(settings.bots, MAX_PLAYERS - humans())) };
  const h = teamHumans(start), seats = MAX_PLAYERS - h[0] - h[1], half = Team.side(h, Math.max(0, Math.min(settings.bots, seats))); return { want: Math.min(half * 2 - h[0] - h[1], seats), h, half };
}
function stepBots(d) { // 메인 화면의 − · +: 팀전이면 두 팀을 맞추느라 설정과 실제 수가 다르므로, 봇이 진짜로 늘거나 줄 때까지 (더 못 바꾸면 그대로)
  const n0 = settings.bots, had = botPlan().want; let n = n0 + d;
  for (; n >= 0 && n < MAX_PLAYERS; n += d) { settings.bots = n; if (!teamOn() || botPlan().want !== had) return; } settings.bots = n0;
}
const late = (p) => (p.bot ? 1 : p.connected ? 0 : 2); // 팀 색을 고르는 차례: 사람, 봇, 끊긴 사람
function syncBots(start) { // start: 막 출발하려는 참 (잠깐 끊긴 사람은 이번 판에 못 달리므로 빼고 셈)
  if (phase === 'race') return;
  const bots = [...players.values()].filter((p) => p.bot).sort((a, b) => a.slot - b.slot), on = teamOn(), { want, h, half } = botPlan(start);
  const extra = phase === 'result' && !start ? bots.splice(want) : []; for (const b of extra) b.team = null; // (결과 화면에서는 남는 봇도 안 지움: 방금 달린 차가 다시 보기에 나오는 중. 다음 판이 시작할 때 빠짐)
  while (bots.length > want) players.delete(bots.pop().key);
  for (let k = 0; bots.length < want && k < MAX_PLAYERS; k++) {
    const key = 'bot:' + k;
    if (players.has(key)) continue;
    const b = { id: nextId++, key, name: uniqueName('봇' + (k + 1), key), color: freeColor(), ws: null, connected: true, racing: false, st: null, ps: null, bot: true, slot: k, skin: (k * 5 + 1) % 7 };
    players.set(key, b); bots.push(b);
  }
  if (!on) return;
  const left = [half - h[0], half - h[1]], move = []; // 팀마다 봇이 채울 자리: 이미 그 팀에 있던 봇은 그대로, 남는 봇만 옮김
  for (const b of bots) if (b.team != null && left[b.team] > 0) left[b.team]--; else move.push(b);
  for (const b of move) { b.team = left[1] > left[0] ? 1 : 0; left[b.team]--; }
  Team.paint([...players.values()].filter((p) => p.team != null).sort((a, b) => late(a) - late(b)));
}

// ---------- 팀전 ----------
// 규칙(점수 · 팀 게이지 · 팀 부스터)은 team.js. 여기서는 누가 어느 팀인지와, 팀 게이지에 부스터를 세는 것만.
// p.team · p.shade: 고른 팀과 그 안에서의 색 (대기실에서 바뀜), p.rteam · p.rshade: 이번 판의 것
// TG: 이번 판이 팀전이면 팀 게이지, 아니면 null (결과 화면까지 그대로 둠)
let TG = null;
const teamOn = () => settings.team && !settings.item && !(T.drill && !settings.veto && !settings.random); // (아이템전 · 기술 연습장에서는 안 함)
function teamHumans(start) { // 팀마다 사람 수. 아직 팀이 없는 사람은 적은 쪽에 넣음
  const h = [0, 0], list = [...players.values()].filter((p) => !p.bot), live = [0, 0], put = (p) => { h[p.team]++; if (p.connected) live[p.team]++; };
  for (const p of list) if (p.team != null && h[p.team] < Team.SIZE) put(p); else p.team = null;
  for (const p of list) if (p.team == null) { p.team = h[0] >= Team.SIZE ? 1 : h[1] >= Team.SIZE ? 0 : Team.smaller(live[0] === live[1] ? h : live); put(p); } // (끊긴 채 남아 있는 사람은 되도록 안 셈)
  if (start) for (const p of list) if (!p.connected) h[p.team]--;
  return h;
}
function moveTeam(p) { // 반대 팀으로 (결과 화면에서 바꾸면 다음 판부터). 그 팀에 사람이 넷이면 못 감
  if (phase === 'race' || !teamOn() || p.bot || p.team == null) return;
  const h = teamHumans(); if (h[1 - p.team] >= Team.SIZE) return;
  p.team = 1 - p.team; p.shade = null; syncBots(); broadcast();
}
function shuffleTeams() { // 사람을 마구 섞어 반씩 (홀수면 한 명 많은 팀도 그때그때)
  if (phase === 'race' || !teamOn()) return;
  const first = Math.random() < 0.5 ? 0 : 1; shuffle([...players.values()].filter((p) => !p.bot)).sort((a, b) => b.connected - a.connected).forEach((p, k) => { p.team = (k + first) & 1; p.shade = null; });
  syncBots(); broadcast();
}
function countTeam() { // 지금 달리는 팀원 수 (팀 게이지가 가득 차는 데 드는 부스터 수를 정함)
  TG.n = [0, 0]; for (const p of players.values()) if (p.racing && p.connected && p.finishT == null) TG.n[p.rteam]++;
}
function teamGain(p) { countTeam(); if (Team.gain(TG, p.rteam)) teamGo(p.rteam); } // p가 부스터를 하나 만듦
function teamGo(team) { // 팀 게이지가 가득 참: 팀원마다 들고 있던 부스터 하나가 팀 부스터로 (사람은 폰이 스스로 바꿈)
  for (const p of players.values()) if (p.bot && p.racing && p.rteam === team && p.finishT == null) Team.up(p.car);
  sendAll({ t: 'tgo', team });
}
function onMade(p) { // 폰: 부스터를 하나 만들었음. 만들 수 있는 것보다 많이 알려 오면 안 셈
  const t = now(); if (phase !== 'race' || !TG || settings.inf || !p.racing || p.finishT != null || t < goAt) return;
  if (p.made >= 1 + (t - goAt) / Team.MAKE_MS) return;
  p.made++; teamGain(p);
}
// 봇 실력 · 줄 · 설정은 kart.js의 Kart.BOT (혼자 연습 · 검사 도구와 같이 씀)
const BOT_LEVELS = Kart.BOT.LEVELS, botConfig = Kart.BOT.config;
// 견인: 1등과 벌어진 차는 조금씩 빨라짐 (kart.js의 tow). 사람 차는 폰이 스스로 계산하고(위치 소식에 모두의 진행이 들어 있어서 따로 보낼 것이 없음), 서버는 봇에게 걸어 주고
// 사람이 이번 바퀴에 견인으로 얼마나 더 갔는지(towM, m)만 셈: 견인을 받은 바퀴는 혼자 달린 바퀴보다 빨라서 코스 기록으로 안 침
const TOW_REC = 3; // 이만큼(m, 약 0.1초)까지는 봐줌
let towAt = 0;
function towAll(t) {
  const dt = Math.min(0.1, Math.max(0, (t - towAt) / 1000)); towAt = t;
  if (t < goAt) return;
  let lead = -Infinity;
  for (const p of players.values()) if (p.racing && p.ps.lap >= 0) lead = Math.max(lead, Track.run(T, p.ps, p.s));
  for (const p of players.values()) {
    if (!p.racing || p.finishT != null) continue;
    const gap = settings.tow && !T.drill ? Track.behind(T, laps, lead, p.ps, p.s) : 0;
    if (p.bot) Kart.tow(p.car, gap, dt); else if (gap > 0) p.towM += Kart.towV(p.rpet, gap) * dt;
  }
}
const wakeAll = [], traffic = [], botList = [], hitRes = {};
function runBots(t) {
  const P = Kart.P;
  wakeAll.length = 0; traffic.length = 0; botList.length = 0;
  for (const q of players.values()) {
    if (!q.racing) continue;
    if (q.finishT == null) wakeAll.push(q.bot ? q.car : q.st); // 슬립스트림: 달리는 차들의 지금 위치 · 속도 (사람은 마지막으로 받은 것)
    if (q.bot) { botList.push(q); traffic.push(q.car); } else if (q.finishT == null && q.connected) traffic.push(q.st); // 봇이 비켜 갈 차들 (사람 차는 onCarState가 길 위 자리 s · d를 붙여 둠)
  }
  for (const p of botList) {
    const c = p.car, cfg = p.cfg, go = t >= goAt && p.finishT == null;
    const dtb = Math.min(0.1, (t - p.botT) / 1000);
    if (go) Kart.wake(c, wakeAll, dtb);
    p.acc += dtb; p.botT = t; cfg.drive.cars = traffic;
    while (p.acc >= P.H) {
      p.acc -= P.H;
      p.inp.go = go; c.inf = settings.inf && !IG ? 1 : 0;
      if (go && !p.started) { p.started = true; if (cfg.start) Kart.startBoost(c, cfg.start); }
      Kart.autoDrive(c, p.inp, T, cfg.drive); // 봇도 사람이 누르는 버튼만 누름. 차는 사람과 똑같음 (botbrain.js)
      T.now = t; // 빙빙 도는 지형지물의 자리
      if (TG) { Team.step(c, p.inp, T); if (c.ev & 4 && go && !c.inf) teamGain(p); } else Kart.step(c, p.inp, T);
      if (c.ev & 64) banHit(c.ban, t);                       // 봇이 바나나를 밟음
      c.ev = 0;
    }
  }
  // 봇끼리 부딪힘 ('차끼리 충돌'을 켰을 때. 사람과 봇은 사람 폰이 계산해서 'bump'로 알려 줌)
  if (settings.bump && t >= goAt) for (let i = 0; i < botList.length; i++) for (let j = i + 1; j < botList.length; j++) {
    const a = botList[i], b = botList[j];
    if (a.finishT == null && b.finishT == null) Kart.collideCars(a.car, b.car, hitRes);
  }
  for (const p of botList) {
    const c = p.car;
    if (t >= goAt && p.finishT == null) { // 어딘가에 끼어서 4초 동안 못 나아가면 길 가운데로 복귀 (사람의 '복귀' 버튼과 같음)
      if (Math.hypot(c.x - p.stuckX, c.z - p.stuckZ) > 5 || p.inp.hold || c.flatT > 0 || c.fallT > 0) { p.stuckX = c.x; p.stuckZ = c.z; p.stuckAt = t; } // (건널목 · 셔터 앞에서 기다리는 중이거나 납작해진 동안은 끼인 게 아님) // (갈림길 위에서는 본 코스 기준 s가 한동안 안 변해서, 실제 움직인 거리로 봄)
      else if (t - p.stuckAt > 4000) {
        const g = Track.backAt(T, c.x, c.z, c.ly, c.s, c.d), n = Kart.create(g.x, g.z, g.yaw, c.kt, c.pet);
        n.hi = c.hi; Team.keep(Kart.keepGauge(n, c), c); n.ghostT = 1.5; p.car = n; p.stuckAt = t; // (hi: 겹친 길에서 달리던 층을 그대로)
      }
    }
    const k = p.car;
    onCarState(p, { p: [k.x, k.z, k.yaw, k.vx, k.vz, k.w, k.y, k.vy], f: Kart.flagsOf(k, Team.flags(k)), ts: t - p.acc * 1000 }); // ts: 이 상태가 계산된 시각 (남은 acc만큼 뒤)
  }
}

// ---------- 바나나 ----------
// 누가 밟으면 모두의 화면에서 사라졌다가 BAN_BACK_MS 뒤에 다시 생김
let banBack = [];
function banHit(i, t) {
  if (!Number.isInteger(i) || i < 0 || i >= T.bananas.length || T.banGone[i]) return false;
  T.banGone[i] = 1; banBack[i] = t + BAN_BACK_MS;
  sendAll({ t: 'ban', i, on: 0 });
  return true;
}
function banTick(t) {
  if (!settings.ban) return; // 바나나 끔: 모두 사라진 채로 둠
  for (let i = 0; i < T.banGone.length; i++) if (T.banGone[i] && t >= banBack[i]) { T.banGone[i] = 0; sendAll({ t: 'ban', i, on: 1 }); }
}
function onBanana(p, m) {
  if (phase !== 'race' || !p.racing || p.finishT != null || !Number.isInteger(m.i)) return;
  const b = T.bananas[m.i];
  if (!b || Math.hypot(p.st.x - b.x, p.st.z - b.z) > 15) return; // 근처에 있는 사람만 밟을 수 있음
  banHit(m.i, now());
}

// ---------- 코스 랜덤 ----------
// 주머니에 모든 코스를 섞어 넣고 하나씩 꺼냄. 다 꺼내면 다시 채움 (방금 한 코스가 바로 또 나오지 않게)
let trackBag = [], nextTrack = null; // nextTrack: 대기실에서 미리 뽑아 둔 다음 코스
// ---------- 아이템전 ----------
// IG: 이번 판이 아이템전이면 그 판의 아이템 상태(items.js), 아니면 null. 일어난 일은 폰마다 · 메인 화면마다 모아 두었다가 그 틱 끝에 한 번에 보냄(sendItems)
// (위치 소식('w')에 얹지 않음: 위치 소식은 빠른 길로 가서 사라질 수 있음)
let IG = null, hostEv = [];
function itemEvent(e, id) {
  if (id == null) hostEv.push(e);
  for (const p of players.values()) if (p.ws && p.racing && (id == null || p.id === id)) p.itemEv.push(e);
}
function startItems(list) {
  hostEv = []; for (const p of list) p.itemEv = [];
  if (!itemRace()) { IG = null; Items.off(T); return; }
  IG = Items.create(T, laps, itemEvent);
  for (const p of list) Items.join(IG, p.id, p.bot ? settings.botLevel : null);
}
function sendItems(tm) { // tm: 일어난 때 (이보다 먼저 만들어진 위치 소식이 뒤늦게 오면 폰이 옛 로켓을 되살리지 않게)
  if (hostEv.length) { const s = JSON.stringify({ t: 'items', tm, e: hostEv }); hostEv = []; for (const ws of hosts) if (ws.readyState === 1) ws.send(s); }
  for (const p of players.values()) if (p.itemEv && p.itemEv.length) { send(p.ws, { t: 'items', tm, e: p.itemEv }); p.itemEv = []; }
}
function itemTick(t) {
  for (const p of players.values()) if (p.racing) Items.move(IG, p.id, p.st, p.s, p.finishT != null ? laps * T.len : Track.total(T, p.ps, p.s), t >= goAt && p.finishT == null && p.connected, p.bot ? p.car : null);
  if (t >= goAt) Items.tick(IG, t);
}

const RACE_IDS = Track.list().filter((x) => !x.drill).map((x) => x.id); // 랜덤 · 맵 밴에 나오는 코스 (연습장은 뺌)
function nextRandomTrack() {
  if (!trackBag.length) {
    trackBag = RACE_IDS.slice();
    for (let i = trackBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = trackBag[i]; trackBag[i] = trackBag[j]; trackBag[j] = t; }
    if (trackBag.length > 1 && trackBag[trackBag.length - 1] === trackId) { const t = trackBag[0]; trackBag[0] = trackBag[trackBag.length - 1]; trackBag[trackBag.length - 1] = t; }
  }
  return trackBag.pop();
}

// ---------- 준비 · 맵 밴 ----------
// 모두(지금 들어와 있는 사람 전부) 준비를 누르면 저절로 시작. 봇은 안 셈. 방금 끊긴 사람(화면이 잠깐 꺼진 폰)은 20초까지는 기다려 줌
let autoAt = 0; // 저절로 시작할 시각 (0 = 아직 다 준비 안 함)
function everyoneReady() {
  let n = 0;
  for (const p of players.values()) {
    if (p.bot || (!p.connected && Date.now() - (p.lostAt || 0) > DROP_AFTER_MS)) continue;
    if (!p.ready) return false;
    if (p.connected) n++;
  }
  return n > 0;
}
function readyTick(t) {
  if (!everyoneReady()) { if (autoAt) { autoAt = 0; broadcast(); } return; } // 누가 취소했거나 새로 들어옴
  if (!autoAt) { autoAt = t + (settings.veto ? 0 : AUTO_MS); if (!settings.veto) broadcast(); }
  if (t >= autoAt) begin();
}
function begin() { autoAt = 0; if (settings.veto) startPick(); else startRace(); }

// 맵 밴의 후보: 최근에 한 코스를 빼고 무작위로 9개 + '기타 랜덤'('*': 후보에 없는 맵 가운데 하나). 신맵과 기타 랜덤은 못 뺌 → 다 빠지는 일이 없음
// order: 뽑힐 차례. 미리 섞어 두고, 고르는 시간이 끝나면 안 빠진 것 가운데 맨 앞이 뽑힘 (남은 맵이 뽑힐 확률은 모두 같음)
let cand = null, pick = null, recent = []; // cand: { list, other, order }, pick: 고르는 중 { at, endAt, win, people(사람이 있었는지) }, recent: 최근에 한 코스
const FRESH = new Set(Track.list().filter((x) => x.fresh).map((x) => x.id));
const canVeto = (id) => id !== '*' && !FRESH.has(id);
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function makeCand() {
  const ids = RACE_IDS, skip = recent.slice(-Math.max(1, Math.min(PICK_SKIP, ids.length - PICK_N)));
  const pool = shuffle(ids.filter((id) => !skip.includes(id))), list = pool.slice(0, PICK_N - 1), other = pool[PICK_N - 1] || null;
  list.sort((a, b) => canVeto(b) - canVeto(a)); // 뺄 수 있는 맵이 앞, 신맵이 뒤
  if (other) list.push('*');
  return { list, other, order: shuffle(list.map((_, i) => i)) };
}
const candTrack = (i) => (cand.list[i] === '*' ? cand.other : cand.list[i]);
function vetoed() { const out = new Set(); if (phase === 'pick') for (const p of players.values()) if (p.veto != null) out.add(p.veto); return [...out].sort((a, b) => a - b); }
function leader() { const out = vetoed(); return cand.order.find((i) => !out.includes(i)); }
function startPick() {
  for (const p of [...players.values()]) { p.racing = false; p.veto = null; if (!p.connected && Date.now() - (p.lostAt || 0) > DROP_AFTER_MS) removePlayer(p); }
  if (!cand) cand = makeCand();
  const t = now(), people = [...players.values()].some((p) => !p.bot && p.connected);
  phase = 'pick'; goAt = 0; endAt = 0; pick = { at: t, endAt: t + (people ? PICK_MS : 0), win: null, people }; // (봇만 있으면 뺄 사람이 없으니 바로 뽑음)
  syncBots(); broadcast();
}
function pickTick(t) {
  if (pick.win == null && t >= pick.endAt) {
    const out = vetoed(); pick.win = leader();
    console.log('맵 밴: ' + (out.map((i) => T_NAME(cand.list[i])).join(', ') || '없음') + ' 빼고 추첨 → ' + (cand.list[pick.win] === '*' ? '기타 랜덤 → ' : '') + T_NAME(candTrack(pick.win)));
    broadcast();
  }
  if (pick.win == null || t < pick.endAt + DRAW_MS) return;
  if (pick.people && ![...players.values()].some((p) => !p.bot && p.connected)) return toLobby(); // 고르는 사이에 모두 나감
  startRace(candTrack(pick.win));
}
const T_NAME = (id) => (Track.DEFS[id] ? Track.DEFS[id].name : id);
function onVeto(p, m) { // 폰: 이 맵을 뺌 (-1이면 취소). 시간이 끝날 때까지 바꿀 수 있고, 여럿이 같은 맵을 빼도 됨
  if (phase !== 'pick' || pick.win != null || now() >= pick.endAt || !Number.isInteger(m.i)) return;
  const v = m.i >= 0 && m.i < cand.list.length && canVeto(cand.list[m.i]) ? m.i : m.i === -1 ? null : undefined;
  if (v === undefined || v === p.veto) return;
  p.veto = v; broadcast();
}
function toLobby() {
  phase = 'lobby'; goAt = 0; endAt = 0; autoAt = 0; pick = null;
  for (const p of [...players.values()]) { p.racing = false; p.ready = false; p.veto = null; if (!p.connected) removePlayer(p); }
  syncBots();
  broadcast();
}

// ---------- 경기 ----------
const itemRace = () => !!settings.item && !T.drill; // (연습장에는 아이템이 없음: 드리프트로 모은 부스터로 연습)
function startRace(id) { // id: 맵 밴에서 뽑힌 코스 (없으면 랜덤 또는 메인 화면에서 고른 코스)
  // 한참 전에 끊긴 사람은 데려가지 않음
  for (const p of [...players.values()]) if (!p.connected && Date.now() - (p.lostAt || 0) > DROP_AFTER_MS) removePlayer(p);
  if (!id && settings.random) { id = nextTrack || nextRandomTrack(); nextTrack = null; console.log('코스 랜덤 → ' + T_NAME(id)); } // 코스 랜덤: 모든 코스가 한 번씩 나올 때까지 겹치지 않게 뽑음
  if (id) { // 바퀴 수는 그 코스의 기본값
    trackId = id; T = Track.build(trackId); laps = T.laps;
    sendState(); // 출발 자리를 알리기 전에 어느 코스인지 먼저 알림 (broadcast()는 모아서 나중에 보내므로 바로 보냄)
  }
  T = Track.build(trackId);
  recent = recent.filter((x) => x !== trackId).concat(trackId).slice(-PICK_SKIP); cand = null; pick = null; autoAt = 0; // 다음 판 후보는 새로 뽑음
  TG = teamOn() && !T.drill ? Team.open() : null; syncBots(true); // 결과 화면에 남아 있던 봇을 빼고, 팀전이면 두 팀의 인원을 맞춤
  // 출발 순서: 지난 경기 꼴찌가 맨 앞 (처음이면 들어온 순서)
  const list = [...players.values()].filter((p) => p.connected && !(T.drill && p.bot)); // (연습장에는 봇이 안 나옴: 배우는 사람 앞을 막지 않게)
  list.sort((a, b) => { const ia = lastOrder.indexOf(a.id), ib = lastOrder.indexOf(b.id); return (ib < 0 ? -1 : ib) - (ia < 0 ? -1 : ia) || a.id - b.id; });
  if (!list.length) return toLobby(); // (시작하는 사이에 모두 끊김)
  for (const p of players.values()) { p.racing = false; p.ready = false; p.veto = null; } // 준비는 판마다 다시 누름
  // 처음 쓸 때 계산하는 것들을 출발 시각을 정하기 전에 해 둠 (안 하면 카운트다운이나 경기 중에 서버가 멈칫해서 모두의 차가 끊겨 보임): 섬 사이 길 · 봇이 달릴 길 · 아이템 상자 자리
  const slots = list.filter((p) => p.bot).map((p) => p.slot); for (const f of Brain.prepare(T, slots, settings.botLevel)) f();
  if (itemRace()) Items.boxes(T);
  goAt = now() + COUNT_MS; endAt = 0; results = []; teamRes = null;
  T.t0 = goAt; // 경기 시계의 0초 = 출발 신호 (기차 · 셔터 · 화물차가 경기마다 같은 박자로 시작함)
  T.banGone.fill(settings.ban ? 0 : 1); banBack = [];
  T.noEx = !settings.ex && !T.drill; // 익시드 끔: 봇의 게이지가 안 참 (사람 차는 폰이 이 설정을 보고 스스로. kart.js)
  sendAll({ t: 'banreset', off: settings.ban ? 0 : 1 });
  (TG ? Team.line(list, (p) => p.team) : list).forEach(putOn);
  startItems(list);
  phase = 'race';
  const more = Brain.prepare(T, slots, settings.botLevel, true), at = goAt, step = () => { const f = more.shift(); if (!f || goAt !== at || phase !== 'race') return; f(); setTimeout(step, 30); }; step(); // 봇이 옆 길로 밀렸을 때 갈아탈 길은 카운트다운 동안 하나씩
  console.log(`경기 시작: ${T.name} ${laps}바퀴, ${list.length}명` + (IG ? ' (아이템전)' : TG ? ' (팀전 ' + [0, 1].map((t) => Team.TEAMS[t].name + ' ' + list.filter((p) => p.rteam === t).length).join(' : ') + ')' : '') + (settings.tow ? '' : ' (견인 펫 끔)') + (settings.ex ? '' : ' (익시드 끔)') + (settings.basic ? ' (기본 카트만)' : ' · ' + list.map((p) => p.name + ' ' + Kart.typeOf(p.rkt).name).join(', ')));
  broadcast();
}

// 폰이 고른 카트 종류 · 펫 · 모양을 적어 둠 (이상한 값은 무시). 바뀐 것이 있으면 true
function pickKart(p, m) {
  let ch = false;
  for (const [k, n] of [['kt', Kart.TYPES.length], ['pet', Kart.PETS.length], ['skin', 32]]) { const v = m[k]; if (Number.isInteger(v) && v >= 0 && v < n && p[k] !== v) { p[k] = v; ch = true; } }
  return ch;
}
// 연습장은 언제 끝날지 정해져 있지 않아서, 달리는 중에도 바로 끼어들 수 있음 (새로 들어온 사람 · 시작할 때 잠깐 끊겨 있던 사람). 비어 있는 출발 자리에 세움
function dropIn(p) {
  if (phase !== 'race' || !T.drill || p.racing) return;
  const used = new Set(racers().map((q) => q.grid)); let k = 0; while (used.has(k)) k++;
  putOn(p, k);
}
// 차 한 대를 출발 자리(k번째)에 세움
function putOn(p, k) {
  const g = Track.grid(T, k);
  p.racing = true; p.grid = k;
  p.rkt = settings.basic ? 0 : p.bot ? Math.floor(Math.random() * Kart.TYPES.length) : p.kt | 0; // 이번 판에 탈 카트 종류 (봇은 판마다 무작위, '기본 카트만'이면 모두 기본)
  p.rteam = TG ? p.team : null; p.rshade = TG ? p.shade : null; p.made = 0; // 이번 판의 팀, 만들었다고 알려 온 부스터 수
  p.rpet = p.bot ? Math.floor(Math.random() * Kart.PETS.length) : p.pet | 0; p.towM = 0; // 이번 판에 데리고 나올 펫
  p.st = { x: g.x, z: g.z, yaw: g.yaw, vx: 0, vz: 0, w: 0, y: 0, vy: 0, f: 0, T: now() }; // (T: 이 자리가 만들어진 때. 이보다 먼저 만들어진 소식은 안 받으므로, 지난 판에서 늦게 온 것이 출발 자리를 못 건드림)
  p.hi = -1; p.ps = Track.newProgress(); p.s = 0; p.prev = null; p.cut = null; p.secAt = 0; p.ok = { x: g.x, z: g.z, t: goAt };
  p.lapStart = goAt; p.lapTimes = []; p.best = null; p.finishT = null; p.place = null; p.bumpAt = new Map(); p.newPb = false; p.newRec = false; p.pbMs = null; p.lapExact = true; // lapExact: 이번 바퀴가 시작된 시각(lapStart)을 정확히 앎. 둘 다 출발선을 처음 넘을 때 다시 정해짐
  Track.locate(T, g.x, g.z, null, 0, loc); p.hi = loc.i; p.s = loc.s;
  if (p.bot) { p.car = Kart.create(g.x, g.z, g.yaw, p.rkt, p.rpet); p.inp = Kart.newInput(); p.acc = 0; p.botT = now(); p.cfg = botConfig(p.slot, settings.botLevel); p.started = false; p.stuckX = g.x; p.stuckZ = g.z; p.stuckAt = goAt; }
  send(p.ws, { t: 'grid', tm: Math.round(p.st.T), x: g.x, z: g.z, yaw: g.yaw, lap: -1, next: 0, nb: settings.ban ? 0 : 1, kt: p.rkt, pet: settings.tow ? p.rpet : null, item: itemRace() ? 1 : 0 });
}

function endRace() {
  if (phase !== 'race') return;
  const rs = racers();
  const done = rs.filter((p) => p.finishT != null).sort((a, b) => a.finishT - b.finishT);
  const rest = rs.filter((p) => p.finishT == null).sort((a, b) => Track.total(T, b.ps, b.s) - Track.total(T, a.ps, a.s));
  const order = done.concat(rest);
  const holder = trackTop(trackId, 1)[0]; // (같은 경기에서 뒤에 더 빠른 사람이 나왔으면 앞사람은 '코스 신기록'이 아니라 '개인 최고')
  teamRes = TG ? Team.score(order.map((p) => p.rteam)) : null;
  results = order.map((p, k) => ({ id: p.id, name: p.name, color: colorOf(p), team: TG ? p.rteam : undefined, pt: TG ? Team.points(k + 1) : undefined, place: k + 1, time: p.finishT == null ? null : Math.round(p.finishT), best: p.best ? Math.round(p.best) : null, laps: Math.max(0, p.ps.lap), connected: p.connected, pb: !!p.newPb, rec: !!p.newRec && !!holder && holder.id === p.acct, pbMs: p.newPb ? p.pbMs : null }));
  const rated = rateRace(order); // 로그인한 사람의 랭크 점수
  for (const r of results) { const x = rated.get(r.id); if (x) Object.assign(r, { rp: x.rp, rpd: x.d, tier: x.tier, tierC: x.tierC, tierUp: x.up, tierDown: x.down }); }
  lastOrder = order.map((p) => p.id);
  phase = 'result';
  console.log('경기 끝: ' + results.map((r) => `${r.place}등 ${r.name}${r.time ? ' ' + (r.time / 1000).toFixed(2) + '초' : ' (리타이어)'}`).join(', ') + (teamRes ? ` → ${Team.TEAMS[teamRes.win].name} 팀 승리 (빨강 ${teamRes.sum[0]} : 파랑 ${teamRes.sum[1]})` : ''));
  broadcast();
}

const speedLimit = () => T.belts.reduce((v, B) => Math.max(v, (B.pad || B.v) * 1.15), SPEED_LIMIT); // 아주 빠른 자동 이동 구간(글라이더 활공)이 있는 코스는 그만큼 더
// 폰이 보낸 차 상태를 받아서 코스 위 진행(구간 · 바퀴 · 결승)을 따라감
function onCarState(p, m) {
  if (phase !== 'race' || !p.racing) return;
  const a = m.p;
  if (!Array.isArray(a) || a.length < 6 || !a.every(Number.isFinite)) return;
  const t = now();
  // 그 위치가 만들어진 시각: 폰이 서버 시계로 어림해서 알려 줌. 판정(바퀴 · 기록)에는 너무 과거나 미래는 믿지 않음.
  const raw = Number.isFinite(m.ts) ? m.ts : t, ts = Math.max(t - 400, Math.min(t + 60, raw));
  const hazy = ts !== raw; // 시각을 잘라 냄 = 통신이 0.4초 넘게 밀렸다가 온 소식. 이 위치가 정확히 언제 것인지 모름
  const st = p.st, at = Math.min(t + 60, raw);
  if (!p.bot && at <= st.T) return; // 이미 더 새것을 받았거나(빠른 길은 순서가 바뀔 수 있음) 이번 판을 시작하기 전에 만들어진 것
  st.x = Math.max(-2000, Math.min(2000, a[0])); st.z = Math.max(-2000, Math.min(2000, a[1]));
  st.yaw = a[2]; st.vx = Math.max(-200, Math.min(200, a[3])); st.vz = Math.max(-200, Math.min(200, a[4])); st.w = Math.max(-12, Math.min(12, a[5]));
  st.y = a.length > 7 ? Math.max(-10, Math.min(300, a[6])) : 0; st.vy = a.length > 7 ? Math.max(-90, Math.min(90, a[7])) : 0; // 높이 · 위아래 속도 (점프)
  st.f = (Number(m.f) | 0) & 106463; st.T = at; // T: 다른 폰에는 자르지 않은 진짜 시각을 알림 (자르면 끊긴 차의 옛 자리가 늘 0.4초 전 것처럼 보여서, 그 차가 모두의 화면에서 제자리에 떨다가 순간이동함). (106463: 깃발(끌기 4096까지 · 익시드 32768 · 팀 부스터 65536) 가운데 서버가 붙이는 '완주'(32)만 뺀 것)
  if (t < goAt || p.finishT != null) return;

  const prev = p.prev, near = !!prev && ts - prev.t <= 400; // near: 지난 소식에서 바로 이어짐. (사이가 비었으면 선을 넘은 순간을 어림할 수밖에 없어서 기록으로는 안 침)
  Track.locate(T, st.x, st.z, near ? p.hi : null, 30, loc, st.y); // (비었으면 앞뒤 30m보다 멀리 갔을 수 있으니 전체에서 찾음)
  if (Math.abs(loc.d) > T.half + 1) { Track.locate(T, st.x, st.z, null, 0, loc, st.y); } // 근처에서 못 찾으면 전체에서 다시 (지름길로 건너가면 여기서 새 자리를 찾음)
  p.hi = loc.i; st.hi = loc.i; st.s = loc.s; st.d = loc.d; // (st.s · st.d: 봇이 이 차를 비켜 갈 때 보는 길 위 자리)
  const s = Track.progress(T, st.x, st.z, st.y, loc.s, loc.d); // (위아래로 겹친 코스: 갈림길 위에서는 본 코스로 친 거리)
  p.prev = { s, t: ts, x: st.x, z: st.z, hazy };
  if (prev && ts - prev.t > 1000) p.cut = { s: prev.s, t: prev.t, until: ts + 500 }; // 소식이 1초 넘게 비었다가 이어짐
  p.s = s;
  if (T.drill) return; // 연습장: 바퀴 · 기록 · 결승이 없음
  if (Track.strayed(T, st.x, st.z, loc, loc2)) return; // 코스 밖(지름길도 아님) → 진행으로 치지 않음
  // 순간이동 막기: 마지막으로 인정한 위치에서 그동안 갈 수 있는 거리 안에 있어야 진행으로 침.
  // 넘으면 인정한 위치를 그대로 둠 → 결국 평균 속도가 한계를 못 넘음 (통신이 잠깐 밀린 정상적인 경우는 곧 다시 인정됨)
  const ok = p.ok, okDt = Math.max(0, ts - ok.t) / 1000;
  const warped = T.warp && Math.hypot(ok.x - T.warp.x0, ok.z - T.warp.z0) < 70 && Math.hypot(st.x - T.warp.x1, st.z - T.warp.z1) < 70; // 웜홀을 지나 옮겨진 것은 순간이동으로 안 봄
  if (!warped && Math.hypot(st.x - ok.x, st.z - ok.z) > speedLimit() * okDt + 3) return;
  ok.x = st.x; ok.z = st.z; ok.t = ts;
  if (Track.linkPass(T, p.ps, st.x, st.z, st.y, loc.s, loc.d)) return; // 멀리 건너뛰는 갈림길 위: 길을 지나온 만큼 구간을 셈
  const sector = Track.sectorOf(T, s), cut = p.cut && ts < p.cut.until ? p.cut : null, n = T.sectors;
  // 빠른 길에서 사라진 소식은 다시 안 옴 → 몇 초 끊긴 사이에 한 구간을 통째로 지나왔으면 그 구간에 있었다는 소식이 하나도 없음. 그대로 두면 다음 구간을 끝없이 기다려서 한 바퀴를 잃으므로,
  // 끊긴 동안 길을 따라 달려올 수 있는 거리면 지나온 것으로 침 (두 구간까지)
  if (sector !== p.ps.next) {
    if (!cut || (sector - p.ps.next + n) % n > Math.min(2, n - 2)) return; // (n - 2: 아직 같은 구간에 있는 것이 한 바퀴를 돈 것으로 보이지 않게. 구간이 셋뿐인 코스가 있음)
    if ((p.ps.next - Track.sectorOf(T, cut.s) + n) % n > 1) return; // 끊기기 바로 전에 그 앞 구간까지는 와 있었어야 함 (거꾸로 가서 몇 구간 뒤에 있던 차가 잠깐 끊긴 것만으로 한 바퀴를 얻지 않게)
    const far = ((s - cut.s) % T.len + T.len) % T.len; if (far > T.len / 2 || far > speedLimit() * (ts - cut.t) / 1000) return; // (절반: 뒤로 간 것과 헷갈리지 않게)
  }
  if (ts - p.secAt < SECTOR_MIN_MS && p.secAt) return; // 구간을 너무 빨리 지남 → 무시
  p.secAt = near || !prev ? ts : (cut || prev).t; p.cut = null; // (소식이 빈 사이에 들어섰으면 들어선 때를 모름: 이어진 때부터 재면 바로 다음 구간이 '너무 빨리 지남'에 걸려서 바퀴가 늦게 세짐)
  let line = false; while (p.ps.next !== sector) { if (p.ps.next === 0) { p.ps.lap++; line = true; } p.ps.next = (p.ps.next + 1) % n; }
  line = Track.advance(T, p.ps, s) || line;
  // 출발선을 지남(line): 지난 두 위치 사이에서 선을 넘은 순간을 계산 (위치 소식 간격보다 정밀하게)
  // exact: 선을 넘은 순간을 정확히 앎. 통신이 밀렸다가 몰려온 소식(hazy)이거나, 선을 넘은 소식이 그때 바로 인정되지 않았으면(순간이동 검사 · 구간 최소 시간에 걸림)
  // 넘은 시각이 실제보다 늦게 잡힘 → 이번 바퀴는 그만큼 길게, 다음 바퀴는 그만큼 '짧게' 재짐. 그런 바퀴는 경기에는 그대로 쓰고 기록으로는 안 침
  let cross = ts, exact = false;
  if (line && prev && prev.s > T.len / 2 && s < T.len / 2) { const before = T.len - prev.s; cross = prev.t + (ts - prev.t) * (before / Math.max(1e-6, before + s)); exact = near && !hazy && !prev.hazy && before + s < 60; }
  if (T.p2p) { // 편도 코스: 출발선을 지난 뒤 결승선(마지막 구간)에 들어서면 끝. 결승선을 넘은 순간도 지난 두 위치 사이에서 계산
    if (line) { p.lapStart = cross; p.lapExact = exact; p.towM = 0; } // 기록은 출발선을 넘은 순간부터 잼
    if (!Track.finished(T, p.ps, laps)) { if (line) broadcast(LAP_GAP_MS); return; }
    let at = ts, ok = false;
    if (prev && prev.s < T.fin && s >= T.fin && s - prev.s < 60) { at = prev.t + (ts - prev.t) * ((T.fin - prev.s) / Math.max(1e-6, s - prev.s)); ok = near && !hazy && !prev.hazy; }
    finish(p, at, t, ok && p.lapExact && !(p.towM > TOW_REC));
    return;
  }
  if (!line) return;

  const lap = p.ps.lap; // 0 = 첫 통과(1바퀴째 시작)
  if (lap >= 1) {
    const lapMs = cross - p.lapStart, sure = p.lapExact && exact, towed = p.towM > TOW_REC; // sure: 이 바퀴의 시작과 끝 시각을 둘 다 정확히 앎. towed: 견인을 받은 바퀴
    p.lapTimes.push(lapMs); if (sure) p.best = p.best == null ? lapMs : Math.min(p.best, lapMs);
    send(p.ws, { t: 'lap', lap, ms: Math.round(lapMs), best: p.best == null ? null : Math.round(p.best), nr: sure ? 0 : 1, tow: towed ? 1 : undefined }); // nr: 통신이 밀려서 기록으로 안 치는 바퀴
    if (sure) { if (!towed) onRecord(p, lapMs); } else if (!p.bot) console.log(`  ${p.name} ${lap}바퀴 ${(lapMs / 1000).toFixed(2)}초: 통신이 밀려 선을 넘은 순간이 불확실 → 기록으로 안 침`);
  }
  // 바퀴 시간은 언제나 선을 넘은 순간부터 다음에 넘는 순간까지. 첫 바퀴도 같음: 출발 신호부터 재면 출발 자리가 뒤일수록(선까지 9 ~ 33m) 길게 나와서 기록이 자리에 따라 달라짐
  p.lapStart = cross; p.lapExact = exact; p.towM = 0;
  if (lap >= laps) return finish(p, cross, t);
  broadcast(LAP_GAP_MS);
}
function finish(p, cross, t, exact) {
  p.finishT = cross - goAt; // 완주 시간(순위에 씀)은 출발 신호부터
  if (T.p2p && exact) onRecord(p, cross - p.lapStart); // 편도 코스의 기록: 출발선을 넘은 순간부터 결승선까지 (두 순간을 모두 정확히 알 때만)
  p.place = racers().filter((q) => q.finishT != null).length;
  console.log(`  ${p.place}등 ${p.name} ${(p.finishT / 1000).toFixed(2)}초`);
  sendAll({ t: 'fin', id: p.id, place: p.place, ms: Math.round(p.finishT), tow: T.p2p && p.towM > TOW_REC ? 1 : undefined }); // tow: 편도 코스에서 견인을 받아 기록으로 안 침 (다른 코스는 lap 소식이 알림)
  if (!endAt) endAt = t + FINISH_GRACE_MS; // 이 안에 못 들어오면 리타이어 (편도 코스도 같음)
  broadcast();
}

function onBump(p, m) {
  if (phase !== 'race' || !settings.bump || !p.racing || p.finishT != null || now() < goAt) return;
  const to = findPlayer(m.to), j = m.j;
  if (!to || to === p || !to.racing || !to.connected || to.finishT != null) return;
  if (!Array.isArray(j) || j.length !== 2 || !j.every(Number.isFinite)) return;
  if (Math.hypot(j[0], j[1]) > BUMP_MAX) return;
  if (Math.hypot(p.st.x - to.st.x, p.st.z - to.st.z) > BUMP_DIST) return;
  const t = now(), last = p.bumpAt.get(to.id) || 0;
  if (t - last < BUMP_GAP_MS) return;
  p.bumpAt.set(to.id, t);
  if (to.bot) { Kart.shove(to.car, j[0], j[1]); return; } // 봇은 서버가 직접 밀림을 적용
  send(to.ws, { t: 'bump', from: p.id, j: [Math.round(j[0] * 100) / 100, Math.round(j[1] * 100) / 100] });
}

// ---------- 메시지 ----------
function attach(ws, p) {
  const old = p.ws;
  p.ws = ws; ws.player = p; p.connected = true;
  if (ws.acct !== undefined) p.acct = ws.acct; // 이 연결에서 로그인/로그아웃을 했으면 그 상태를 따름
  clearTimeout(p.dropTimer);
  if (old && old !== ws) { send(old, { t: 'error', code: 'replaced' }); old.player = null; try { old.close(); } catch {} }
  send(ws, { t: 'you', id: p.id, name: p.name, color: p.color });
  // 경기 도중 다시 들어온 경우: 마지막으로 알던 자리에서 이어서
  if (phase === 'race' && p.racing) { send(ws, { t: 'grid', tm: Math.round(now()), item: IG ? 1 : 0, x: p.st.x, z: p.st.z, yaw: p.st.yaw, y: p.st.y, lap: p.ps.lap, next: p.ps.next, kt: p.rkt | 0, pet: settings.tow ? p.rpet | 0 : null, resume: true, gone: [...T.banGone].map((v, i) => (v ? i : -1)).filter((i) => i >= 0) }); p.itemEv = []; }
}

function onPlayerMessage(ws, m) {
  const p = ws.player;
  if (m.t === 's') return onCarState(p || {}, m);
  if (m.t === 'ping') return fast(ws, JSON.stringify({ t: 'pong', c: Number(m.c) || 0 }));
  if (m.t === 'bump') { if (p) onBump(p, m); return; }
  if (m.t === 'tb') { if (p) onMade(p); return; } // 팀전: 부스터를 하나 만듦
  if (m.t === 'team') { if (p) moveTeam(p); return; } // 팀전: 반대 팀으로
  if (m.t === 'ban') { if (p) onBanana(p, m); return; }
  if (m.t === 'use') { if (p && IG && phase === 'race' && p.racing && p.finishT == null && now() >= goAt) Items.use(IG, p.id, m.i, m.k, m.u, now(), m.to); return; } // 아이템 쓰기
  if (m.t === 'items') { if (p && IG && phase === 'race' && p.racing) p.itemEv = Items.full(IG, p.id, now()); return; } // 주행 화면을 막 열었음: 지금 상자 · 바나나 · 내 칸을 통째로
  if (m.t === 'touch') { if (p && IG && phase === 'race' && p.racing && p.finishT == null) Items.touch(IG, p.id, m.id, m.b, now()); return; } // 떨어뜨린 바나나를 밟음
  if (m.t === 'ready') { if (p && phase !== 'race' && phase !== 'pick' && typeof m.v === 'boolean' && !!p.ready !== m.v) { p.ready = m.v; broadcast(); } return; } // 준비 (대기실 · 결과 화면)
  if (m.t === 'veto') { if (p) onVeto(p, m); return; } // 맵 밴
  if (m.t === 'pet') { if (p && pickKart(p, { pet: m.v })) broadcast(); return; } // 플라잉펫 (경기 중에 바꾸면 다음 판부터)
  if (m.t === 'kt') { if (p && pickKart(p, { kt: m.v })) broadcast(); return; } // 카트 종류 (경기 중에 바꾸면 다음 판부터)
  if (m.t === 'skin') { if (p && pickKart(p, { skin: m.v })) broadcast(); return; } // 카트 모양 (경기 중에 바꾸면 다음 판부터 보임)
  if (m.t === 'signup' || m.t === 'login' || m.t === 'auth' || m.t === 'logout') return onAccountMessage(ws, m);
  if (m.t === 'layout') return onLayout(ws, m);
  if (m.t === 'getlayout') return onGetLayout(ws, m);
  if (m.t === 'hello') {
    const q = typeof m.key === 'string' ? players.get(m.key) : null;
    if (q) { attach(ws, q); dropIn(q); broadcast(); } else { send(ws, { t: 'you', id: null }); send(ws, snapshot()); }
    return;
  }
  if (m.t === 'join') {
    if (typeof m.key !== 'string' || m.key.length < 8 || m.key.length > 64 || m.key.startsWith('bot:')) return send(ws, { t: 'error', code: 'bad_key' });
    const name = cleanName(m.name);
    if (!name) return send(ws, { t: 'error', code: 'bad_name' });
    let q = players.get(m.key);
    if (!q) {
      if (phase === 'race' && !T.drill) return send(ws, { t: 'error', code: 'in_game' }); // (맵을 고르는 중 · 결과 화면에서는 들어올 수 있음: 판이 저절로 이어져서, 안 그러면 들어올 틈이 없음)
      if (phase === 'race' && players.size >= MAX_PLAYERS) { // 연습 중에 자리가 없으면 봇이나 한참 전에 끊긴 사람이 비켜 줌
        const all = [...players.values()], out = all.filter((x) => x.bot).pop() || all.find((x) => !x.connected && Date.now() - (x.lostAt || 0) > DROP_AFTER_MS); if (out) removePlayer(out);
      }
      if ((phase === 'race' ? players.size : humans()) >= MAX_PLAYERS) return send(ws, { t: 'error', code: 'full' });
      q = { id: nextId++, key: m.key, name: uniqueName(name, m.key), color: freeColor(), ws: null, connected: true, racing: false, st: null, ps: null };
      pickKart(q, m); // (연습 중에 들어오면 바로 차를 세우므로 카트 종류 · 펫을 미리 받아 둠)
      players.set(m.key, q);
      if (phase !== 'race') syncBots(); // 자리가 모자라면 봇이 빠짐
      console.log(`+ ${q.name} 참가 (${players.size}/${MAX_PLAYERS})`);
    } else if (phase !== 'race') q.name = uniqueName(name, m.key);
    attach(ws, q);
    dropIn(q);
    return broadcast();
  }
  if (m.t === 'leave') { if (p) { removePlayer(p); console.log(`- ${p.name} 나감`); broadcast(); } return; }
}

function onHostMessage(m) {
  if (m.t === 'start') {
    if ((phase === 'lobby' || phase === 'result') && [...players.values()].some((p) => p.connected && !(p.bot && (!settings.bots || T.drill && !settings.veto && !settings.random)))) begin(); // (연습장이거나 팀을 맞추는 봇뿐이면 시작 안 함) 준비를 안 누른 사람이 있어도 바로 시작
  } else if (m.t === 'lobby') {
    toLobby();
  } else if (m.t === 'track') {
    if (phase === 'lobby' && typeof m.id === 'string' && Track.build(m.id)) { trackId = m.id; T = Track.build(trackId); laps = T.laps; settings.random = settings.veto = false; syncBots(); broadcast(); } // 코스를 직접 고르면 맵 밴 · 랜덤은 꺼짐
  } else if (m.t === 'laps') {
    if (phase === 'lobby' && Number.isInteger(m.n) && m.n >= 1 && m.n <= 9 && !T.p2p && !settings.random && !settings.veto) { laps = m.n; broadcast(); } // 편도 코스는 언제나 한 번, 맵 밴 · 랜덤일 때는 코스 기본값
  } else if (m.t === 'set') {
    if (m.k === 'basic' && BASIC_LOCK) return; // 서버 설정(BASIC_KART=1)으로 고정됨
    if (phase === 'lobby' && typeof m.k === 'string' && Object.prototype.hasOwnProperty.call(settings, m.k) && typeof settings[m.k] === 'boolean' && typeof m.v === 'boolean') {
      settings[m.k] = m.v; if (m.v && m.k === 'veto') settings.random = false; if (m.v && m.k === 'random') settings.veto = false; // 코스 정하는 방법은 하나만
      syncBots(); // (팀전을 켜고 끄면 두 팀을 맞추는 봇이 들어오고 나감)
      broadcast();
    }
  } else if (m.t === 'bots') {
    if (phase === 'lobby' && Number.isInteger(m.n) && m.n >= 0 && m.n < MAX_PLAYERS) { settings.bots = m.n; syncBots(); broadcast(); } // n: 몇 대로
    else if (phase === 'lobby' && (m.d === 1 || m.d === -1)) { stepBots(m.d); syncBots(); broadcast(); } // d: 하나 늘리기 · 줄이기
  } else if (m.t === 'botlevel') {
    if (phase === 'lobby' && Number.isInteger(m.v) && m.v >= 0 && m.v < BOT_LEVELS.length) { settings.botLevel = m.v; broadcast(); }
  } else if (m.t === 'shuffle') { shuffleTeams(); // 팀 섞기 (대기실 · 결과 화면)
  } else if (m.t === 'move') { const p = findPlayer(m.id); if (p) moveTeam(p); // 메인 화면에서 이름을 눌러 팀을 옮김
  } else if (m.t === 'kick') {
    const p = findPlayer(m.id);
    if (p && p.bot) { if (phase === 'lobby') { stepBots(-1); players.delete(p.key); syncBots(); broadcast(); } }
    else if (p) { removePlayer(p, 'kicked'); broadcast(); }
  }
}

// ---------- 위치 모아 보내기 ----------
let phoneAt = 0; // 폰에 다음 위치 소식을 보낼 시각
function tick() {
  if (phase === 'pick') return pickTick(now());
  if (phase !== 'race') return readyTick(now());
  const t = now(), tm = Math.round(t), list = [];
  towAll(t); runBots(t);
  if (T.bananas.length) banTick(t);
  if (IG) itemTick(t);
  const r = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
  let allDone = true, any = false;
  for (const p of players.values()) {
    if (!p.racing) continue;
    any = true;
    const st = p.st, done = p.finishT != null;
    if (!done && p.connected) allDone = false; // 봇까지 모두 들어오거나 리타이어할 때까지 (길어야 1등 뒤 FINISH_GRACE_MS. 먼저 들어온 사람은 그동안 폰으로 중계를 봄)
    // [번호, x, z, 방향, 속도x, 속도z, 회전 속도, 깃발, 묵은 시간(ms: 이 소식의 tm에서 빼면 그 자리가 만들어진 때. 그 차의 폰이 조용하면 계속 커짐), 바퀴, 구간 진행 next, 코스 위 거리, 높이, 위아래 속도]
    list.push([p.id, r(st.x), r(st.z), r3(st.yaw), r(st.vx), r(st.vz), r3(st.w),
      st.f | (done ? F_DONE : 0) | (p.connected ? 0 : F_GHOST) | (IG ? Items.flags(IG, p.id, t) : 0), tm - Math.round(st.T), p.ps.lap, p.ps.next, Math.round(p.s), r(st.y || 0), r(st.vy || 0)]);
  }
  if (TG && t >= goAt) { countTeam(); for (let k = 0; k < 2; k++) if (Team.fire(TG, k)) teamGo(k); } // (누가 들어오거나 나가서 필요한 수가 줄었을 때)
  const data = JSON.stringify({ t: 'w', tm, c: list, left: endAt ? Math.max(0, Math.ceil((endAt - t) / 1000)) : -1, r: IG ? Items.wire(IG) : undefined, tg: TG && !settings.inf ? Team.wire(TG) : undefined }); // r: 날아가는 로켓, tg: 팀 게이지가 찬 정도(%)
  for (const ws of hosts) if (ws.readyState === 1) ws.send(data);
  if (IG) sendItems(tm);
  // 폰에는 폰 수에 맞는 간격으로만 (틱은 그대로 초당 60번: 봇 · 바나나 · 끝 판정). 보낼 때를 미리 정해 두고 거기서 가장 가까운 틱에 보냄 → 틱이 조금 늦어도 1초에 보내는 수가 안 줄어듦
  const net = netMs();
  if (t >= phoneAt - TICK_MS / 2) { phoneAt = Math.max(phoneAt + net, t + net / 2); for (const p of players.values()) if (p.ws) fast(p.ws, data); }

  if (t < goAt) return;
  if (T.drill) { // 연습장: 결과 · 점수 없이 대기실로. 메인 화면의 '대기실로'로 끝내고, 달리던 사람이 모두 나갔으면(30초 넘게 끊김) 저절로 끝남
    const people = racers().filter((p) => !p.bot);
    if (!any || t - goAt > DRILL_MAX_MS || (people.length && people.every((p) => !p.connected && Date.now() - (p.lostAt || 0) > 30000))) toLobby();
    return;
  }
  if (!any || (endAt && t >= endAt) || t - goAt > RACE_MAX_MS) return endRace();
  if (allDone) { if (!endAt || endAt > t + RESULT_HOLD_MS) endAt = t + RESULT_HOLD_MS; } // 모두 들어옴(또는 남은 사람이 모두 끊김) → 곧 결과
}
setInterval(tick, TICK_MS);

// ---------- HTTP ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};
// 파일 보내기: 폰이 전에 받은 것이 그대로면(ETag: 크기 + 고친 때) '그대로'(304)라고만 답함. no-cache라 열 때마다 물어보므로 파일을 고치면 다음에 열 때 바로 새것이 감.
// 글로 된 파일(코드 약 2MB)은 압축해서 보냄(약 0.6MB): 처음 달라고 할 때 한 번 압축해 두고, 파일이 바뀌면 다시 함
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest']);
const zips = new Map(); // 파일 → { tag, p }: 압축해 둔 것
function zipOf(file, tag) {
  const old = zips.get(file); if (old && old.tag === tag) return old.p;
  const p = fs.promises.readFile(file).then((buf) => new Promise((ok, no) => { zlib.gzip(buf, (e, z) => (e ? no(e) : ok(z))); })); // (다른 스레드에서 압축함: 경기 중이어도 안 멈칫함)
  if (zips.size > 200) zips.clear(); // (대소문자를 안 가리는 디스크에서는 같은 파일을 여러 이름으로 부를 수 있음: 끝없이 쌓이지 않게)
  zips.set(file, { tag, p }); p.catch(() => { if (zips.get(file) && zips.get(file).p === p) zips.delete(file); });
  return p;
}
function sendFile(res, file, req) {
  const ext = path.extname(file), text = TEXT.has(ext), zip = text && /\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/i.test(req.headers['accept-encoding'] || '');
  const miss = () => { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); };
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return miss();
    const ver = `${st.size}-${Math.round(st.mtimeMs)}`, head = { ETag: `"${ver}${zip ? '-gz' : ''}"`, 'Cache-Control': 'no-cache' }; if (text) head.Vary = 'Accept-Encoding';
    if (req.headers['if-none-match'] === head.ETag) { res.writeHead(304, head); return res.end(); }
    (zip ? zipOf(file, ver) : fs.promises.readFile(file)).then((buf) => {
      head['Content-Type'] = TYPES[ext] || 'application/octet-stream'; if (zip) head['Content-Encoding'] = 'gzip';
      if (ext === '.mp4') { // 아이폰은 영상을 조각으로 나눠 달라고 함 (bytes=앞-뒤, 뒤가 없으면 끝까지, 앞이 없으면 맨 뒤 몇 바이트)
        const n = buf.length, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); head['Accept-Ranges'] = 'bytes'; head['Content-Length'] = n;
        if (m && (m[1] || m[2])) {
          const a = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
          if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${n}` }); return res.end(); }
          head['Content-Range'] = `bytes ${a}-${b}/${n}`; head['Content-Length'] = b - a + 1; res.writeHead(206, head); return res.end(buf.subarray(a, b + 1));
        }
      }
      const slow = file.startsWith(CAMPUS_DIR) && !isLocal(req.socket); if (slow) head['Content-Length'] = buf.length;
      res.writeHead(200, head); if (slow) sendPaced(res, buf, file, req.socket.remoteAddress); else res.end(buf); // (이 컴퓨터의 메인 화면은 와이파이를 안 씀)
    }, miss).catch(() => res.destroy());
  });
}
// 캠퍼스 묶음(코스마다 약 11MB)은 언제나 나눠 보냄: 통째로 보내면 와이파이가 그것으로 꽉 차서(맥도 와이파이면 한 번 보낼 때 전파를 두 번 씀) 다른 소식이 모두 밀림.
// 폰을 모두 합쳐 1초에 달리는 동안과 출발을 셀 때는 PACE_RACE, 그 밖(대기실 · 맵 밴 · 결과)에는 PACE_LOBBY까지. 다 못 받은 채 출발해도 기다리지 않음: 길부터 보이고, 캠퍼스는 다 받는 대로 나타남 (game.js joinCampus)
// 모두에게 조금씩 나누지 않고 한 폰씩 차례로 보냄: 나누면 여덟 대가 모두 맨 끝에야 다 받지만, 차례로 주면 앞의 폰은 훨씬 일찍 받고 맨 끝 폰도 더 늦지 않음. 곧 달릴 코스 것이 언제나 먼저
const CAMPUS_DIR = path.join(PUBLIC_DIR, 'campus') + path.sep, PACE_RACE = Number(process.env.PACE_RACE) || 1e6, PACE_LOBBY = Number(process.env.PACE_LOBBY) || 3e6, PACE_CUT = 16384;
const paceQ = [], paceTurn = new Map(); let paceAt = 0, paceT = null; // paceQ: 보내는 중인 파일, paceTurn: 폰(주소) → 몇째로 왔는지, paceAt: 다음 조각을 보내도 되는 시각
function sendPaced(res, buf, file, who) {
  if (res.destroyed) return; // (파일을 읽는 사이에 폰이 끊음)
  if (!paceTurn.has(who)) paceTurn.set(who, paceTurn.size);
  const q = { res, buf, k: 0, at: -1e9, set: file.slice(CAMPUS_DIR.length).split(path.sep)[0], turn: paceTurn.get(who) };
  res.on('drain', pacePump); res.on('close', () => { const i = paceQ.indexOf(q); if (i >= 0) paceQ.splice(i, 1); }); // (close: 다 보냈거나 폰이 끊음)
  paceQ.push(q); pacePump();
}
function pacePump() {
  if (paceT || !paceQ.length) return;
  const t = now(); if (t < paceAt) { paceT = setTimeout(() => { paceT = null; pacePump(); }, paceAt - t); return; }
  const D = Track.DEFS[nextCourse() || trackId], set = D && D.theme && D.theme.campus && D.theme.campus.set, rank = (q) => (t - q.at > 20000 ? -1 : (q.set === set || q.set === 'common' ? 0 : 1000) + q.turn); // (차례가 아직 먼 폰에도 20초에 한 조각씩: 아무것도 안 오면 아이폰은 1분쯤 뒤 포기함)
  let q = null; for (const o of paceQ) if (!o.res.destroyed && !o.res.writableNeedDrain && (!q || rank(o) < rank(q))) q = o; // (받아 가지 못하고 있는 폰에는 쌓아 두지 않고 다음 폰 차례: 쌓인 것이 나중에 한꺼번에 나가면 나눠 보내는 뜻이 없음)
  if (!q) return; // (누가 받아 가면 'drain'이 다시 부름)
  paceAt = Math.max(t - 20, paceAt) + PACE_CUT / (phase === 'race' ? PACE_RACE : PACE_LOBBY) * 1000; // (t - 20: 타이머가 조금 늦어도 빠르기가 안 줄게)
  q.at = t; q.res.write(q.buf.subarray(q.k, q.k += PACE_CUT)); if (q.k >= q.buf.length) { paceQ.splice(paceQ.indexOf(q), 1); q.res.end(); }
  pacePump();
}
const shapes = {}; // 한 번 그린 코스 모양은 기억해 둠
function shapeOf(id) { return shapes[id] || (shapes[id] = zlib.gzipSync(MapView.svg(Track.build(id), 160, 90))); }
// 서버를 켠 뒤 코스를 하나씩 미리 계산해 둠: 맵 밴 후보가 처음 나올 때 코스 아홉 개를 한꺼번에 계산하면 그동안 준비 · 맵 밴을 눌러도 답이 없음.
// 한 번에 8ms씩 하고 쉬며, 경기 중에는 멈췄다가 끝나면 이어서 함. 그림을 먼저 다 그리고, 오래 걸리는 섬 사이 길(봇이 씀)은 그 뒤에
function* warmSteps() {
  for (const { id } of Track.list()) { yield* Track.buildSteps(id); shapeOf(id); yield; }
  for (const { id } of Track.list()) yield* Track.routeSteps(Track.build(id));
}
function warmUp(it) {
  setTimeout(() => {
    try { if (phase !== 'race') for (const until = now() + 8; now() < until;) if (it.next().done) return; }
    catch (e) { console.error('코스 미리 계산 오류:', e && e.message); return; } // (쓸 때 다시 계산하므로 게임은 됨)
    warmUp(it);
  }, phase === 'race' ? 1000 : 16);
}
const server = http.createServer((req, res) => {
  noteLocal(req.socket);
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { res.writeHead(400); return res.end(); }
  if (pathname.includes('\0')) { res.writeHead(400); return res.end(); }
  if (pathname === '/') return sendFile(res, path.join(PUBLIC_DIR, 'play.html'), req);
  if (pathname === '/host') {
    if (!HOST_ANYWHERE && !isLocal(req.socket)) { res.writeHead(302, { Location: '/' }); return res.end(); }
    return sendFile(res, path.join(PUBLIC_DIR, 'host.html'), req);
  }
  if (pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (pathname === '/hub.js') { // 허브 연결 스크립트 (허브 없이 켰으면 window.HUB = null)
    res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
    if (!HUB_URL) return res.end('window.HUB = null;');
    let boot = ''; try { boot = fs.readFileSync(path.join(HUB_DIR || '', 'public', 'hubboot.js'), 'utf8'); } catch { /* 허브 파일을 못 찾음 */ }
    return res.end('window.HUB_CFG = ' + JSON.stringify({ port: HUB_PORT, game: process.env.HUB_GAME || 'kart' }) + ';\n' + (boot || 'window.HUB = null;'));
  }
  if (pathname === '/api/info') {
    res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ url: joinUrl(), addresses: lanAddresses() }));
  }
  if (pathname === '/qr.svg') {
    const qr = qrcode(0, 'M'); qr.addData(joinUrl()); qr.make();
    res.writeHead(200, { 'Content-Type': TYPES['.svg'], 'Cache-Control': 'no-store' });
    return res.end(qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true }));
  }
  const shape = /^\/shape\/([a-z0-9]+)\.svg$/.exec(pathname); // 코스 모양 그림 (맵 밴 후보). 폰이 코스 10개를 직접 계산하면 오래 걸려서 서버가 그려 줌
  if (shape && Object.prototype.hasOwnProperty.call(Track.DEFS, shape[1])) {
    const zip = shapeOf(shape[1]);
    res.writeHead(200, { 'Content-Type': TYPES['.svg'], 'Content-Encoding': 'gzip', 'Cache-Control': 'max-age=600' });
    return res.end(zip);
  }
  const file = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  sendFile(res, file, req);
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
wss.on('error', () => {}); // 포트 충돌 등은 아래 server.on('error')에서 처리

wss.on('connection', (ws, req) => {
  if (LINK) LINK.attach(ws, req); // (폰이 빠른 길로 보낸 것도 아래 'message'로 똑같이 들어옴)
  ws.isAlive = true; ws.player = null; ws.isHost = false;
  ws.local = HOST_ANYWHERE || isLocal(req.socket);
  noteLocal(req.socket);
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    try {
      if (m.t === 'host') {
        if (!ws.local) return send(ws, { t: 'error', code: 'host_local_only' });
        ws.isHost = true; hosts.add(ws); send(ws, snapshot());
        if (IG && phase === 'race') send(ws, { t: 'items', e: Items.full(IG, null, now()) }); // 경기 중에 메인 화면을 새로 고침
        return;
      }
      if (ws.isHost) onHostMessage(m); else onPlayerMessage(ws, m);
    } catch (e) { console.error('메시지 처리 오류:', e && e.message); } // 메시지 하나가 잘못돼도 서버는 계속
  });
  ws.on('close', () => {
    hosts.delete(ws);
    const p = ws.player;
    if (p && p.ws === ws) {
      p.ws = null; p.connected = false; p.lostAt = Date.now();
      if (phase === 'lobby') p.dropTimer = setTimeout(() => { if (!p.connected && phase === 'lobby' && players.get(p.key) === p) { removePlayer(p); broadcast(); } }, DROP_AFTER_MS);
      broadcast();
    }
  });
  ws.on('error', () => {});
});

// 응답 없는 연결 정리
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, 5000).unref();

// ---------- 시작 ----------
let tries = 0;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && tries < 10) { tries++; port++; server.listen(port, '0.0.0.0'); }
  else { console.error('서버를 켤 수 없어요:', err.message); process.exit(1); }
});
server.on('listening', () => {
  const hostUrl = `http://localhost:${port}/host`;
  console.log('');
  console.log('  KART PARTY 서버가 켜졌어요');
  console.log('');
  console.log(`  메인 화면 (이 컴퓨터) : ${hostUrl}`);
  console.log(`  폰 접속 주소          : ${joinUrl()}`);
  if (!lanAddresses().length) {
    probeAddress(); // 주소 목록을 못 읽는 기기(안드로이드 폰 등): 다른 방법으로 찾아 봄
    setTimeout(() => console.log(lanAddresses().length ? `  폰 접속 주소 (찾음)   : ${joinUrl()}` : '  ! 와이파이 주소를 찾지 못했어요. 와이파이(또는 핫스팟)에 연결돼 있는지 확인하고, 주소를 알면 HOST_IP=주소 로 알려 주세요.'), 400);
  }
  console.log('');
  console.log('  끄려면 Ctrl + C');
  console.log('');
  if (process.platform === 'darwin' && !process.env.NO_OPEN) exec(`open "${hostUrl}"`);
  warmUp(warmSteps());
});
server.listen(port, '0.0.0.0');
