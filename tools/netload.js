// 와이파이 부담 재기: 서버를 켜고 가짜 폰 N대를 붙여 경기를 돌리면서, 폰 한 대가 1초에 주고받는 메시지 수와 바이트를 잼
//  node tools/netload.js [폰 수=8] [잴 초=6]   (ITEM=1: 아이템전으로)
// 메인 화면은 서버와 같은 컴퓨터라 와이파이를 안 타므로 따로 적음. '와이파이 합계'는 폰들이 주고받는 것을 모두 더한 것
// (메시지 하나가 대개 와이파이 패킷 하나. 사람이 많을 때 끊기는 건 바이트보다 패킷 수가 많아서인 경우가 많음)
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const N = Number(process.argv[2]) || 8, SECS = Number(process.argv[3]) || 6;
const PORT = 3900 + Math.floor(Math.random() * 90);
const SEND_MS = Number(process.env.SEND_MS) || 0; // 0이면 서버가 알려 주는 간격(없으면 16)을 따름
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: Object.assign({}, process.env, { PORT: String(PORT), COUNT_MS: '600', NO_OPEN: '1', DATA_DIR: path.join(require('os').tmpdir(), 'kart-netload-' + PORT) }),
  stdio: ['ignore', 'pipe', 'inherit'],
});
srv.stdout.on('data', () => {});

// 서버 프로세스가 쓴 CPU 시간 (리눅스 /proc, 없으면 0)
function cpuMs() { try { const f = require('fs').readFileSync(`/proc/${srv.pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) * 10; } catch { return 0; } }
function counter() { return { inN: 0, inB: 0, outN: 0, outB: 0, kinds: {}, gaps: [] }; }
function open(onMsg) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  ws.c = counter(); ws.counting = false;
  const send0 = ws.send.bind(ws);
  ws.sendJ = (m) => { const s = JSON.stringify(m); if (ws.counting) { ws.c.outN++; ws.c.outB += Buffer.byteLength(s); } if (ws.readyState === 1) send0(s); };
  ws.on('message', (raw) => {
    const s = raw.toString(); let m; try { m = JSON.parse(s); } catch { return; }
    if (ws.counting) {
      ws.c.inN++; ws.c.inB += raw.length; ws.c.kinds[m.t] = (ws.c.kinds[m.t] || 0) + 1;
      if (m.t === 'w') { const t = Date.now(); if (ws.lastW) ws.c.gaps.push(t - ws.lastW); ws.lastW = t; }
    }
    onMsg(ws, m);
  });
  return new Promise((res, rej) => { ws.on('open', () => res(ws)); ws.on('error', rej); });
}

(async () => {
  let host = null;
  for (let i = 0; i < 50 && !host; i++) { await sleep(100); host = await open(() => {}).catch(() => null); }
  if (!host) { console.log('서버에 붙지 못함'); srv.kill(); process.exit(1); }
  host.sendJ({ t: 'host' });
  const phones = [];
  for (let i = 0; i < N; i++) {
    const ws = await open((w, m) => {
      if (m.t === 'grid') { w.car = { x: m.x, z: m.z, yaw: m.yaw }; }
      if (m.t === 'state') { w.off = m.now - Date.now(); if (m.net) w.upMs = m.net; } // off: 서버 시계 - 내 시계
    });
    ws.sendJ({ t: 'join', key: 'netload-' + PORT + '-' + i, name: '폰' + (i + 1) });
    phones.push(ws);
  }
  await sleep(400);
  if (process.env.ITEM === '1') host.sendJ({ t: 'set', k: 'item', v: true });
  host.sendJ({ t: 'set', k: 'veto', v: false }); // 맵 밴 없이 바로 시작
  host.sendJ({ t: 'start' });
  await sleep(1200); // 출발 신호까지
  // 폰처럼: 내 차 상태를 정해진 간격으로, 지연 재기를 0.17~0.29초마다
  for (const w of phones) {
    const drive = () => {
      if (w.car) {
        const dt = ((w.upMs || SEND_MS || 16)) / 1000, v = 22;
        w.car.x += Math.sin(w.car.yaw) * v * dt; w.car.z += Math.cos(w.car.yaw) * v * dt; w.car.yaw += 0.002;
        const r = (n) => Math.round(n * 100) / 100;
        w.sendJ({ t: 's', p: [r(w.car.x), r(w.car.z), r(w.car.yaw), r(Math.sin(w.car.yaw) * v), r(Math.cos(w.car.yaw) * v), 0.01, 0, 0], f: 1, ts: Date.now() + w.off });
      }
      w.dt = setTimeout(drive, w.upMs || SEND_MS || 16);
    };
    const ping = () => { w.sendJ({ t: 'ping', c: Date.now() % 100000 }); w.pt = setTimeout(ping, (w.upMs || 16) > 16 ? 450 + Math.random() * 200 : 170 + Math.random() * 120); };
    drive(); ping();
  }
  await sleep(500);
  for (const w of [host, ...phones]) { w.counting = true; w.c = counter(); w.lastW = 0; }
  const cpu0 = cpuMs();
  await sleep(SECS * 1000);
  const cpu = (cpuMs() - cpu0) / (SECS * 10);
  for (const w of [host, ...phones]) w.counting = false;

  const per = (v) => v / SECS;
  const ph = phones.map((w) => w.c);
  const avg = (k) => per(ph.reduce((a, c) => a + c[k], 0) / ph.length);
  const kinds = {}; for (const c of ph) for (const k in c.kinds) kinds[k] = (kinds[k] || 0) + c.kinds[k];
  const kindStr = Object.keys(kinds).map((k) => `${k} ${(kinds[k] / ph.length / SECS).toFixed(0)}`).join(', ');
  const totN = ph.reduce((a, c) => a + c.inN + c.outN, 0) / SECS, totB = ph.reduce((a, c) => a + c.inB + c.outB, 0) / SECS;
  console.log(`카트${process.env.ITEM === '1' ? ' 아이템전' : ''} · 폰 ${N}대 · ${SECS}초`);
  console.log(`  폰 한 대가 받음  : ${avg('inN').toFixed(0)}개/초, ${(avg('inB') / 1024).toFixed(1)} KB/초  (${kindStr})`);
  console.log(`  폰 한 대가 보냄  : ${avg('outN').toFixed(0)}개/초, ${(avg('outB') / 1024).toFixed(1)} KB/초`);
  console.log(`  메인 화면이 받음 : ${per(host.c.inN).toFixed(0)}개/초, ${(per(host.c.inB) / 1024).toFixed(1)} KB/초 (같은 컴퓨터, 와이파이 아님)`);
  const gaps = ph.flatMap((c) => c.gaps).sort((a, b) => a - b), q = (f) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * f))] || 0;
  console.log(`  위치 소식 간격   : 보통 ${q(0.5)}ms, 100번 중 99번은 ${q(0.99)}ms 안, 가장 길게 ${q(1)}ms · 서버 CPU ${cpu.toFixed(0)}%`);
  console.log(`  와이파이 합계    : ${totN.toFixed(0)}개/초, ${(totB / 1024).toFixed(0)} KB/초 (${(totB * 8 / 1e6).toFixed(2)} Mbps)`);
  for (const w of phones) { clearTimeout(w.dt); clearTimeout(w.pt); w.close(); }
  host.close(); srv.kill(); process.exit(0);
})();
