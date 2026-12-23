// kmla2.js → public/track.js 의 kmla2 칸. s 자리에 적은 'c16a-24' 같은 글자는 테마 안에서도 풀어 줌
const fs = require('fs'), path = require('path'), { toDef, REPO } = require('./gen.js'), F = REPO + 'public/track.js', D = require(path.resolve(process.argv[2] || __dirname + '/kmla2.js')); const { def, g } = toDef(D); def.laps = D.laps; if (D.islands) def.islands = D.islands;
const S = (v) => { if (typeof v === 'string') { const m = /^c(\d+)([ab]?)([+-][\d.]+)?$/.exec(v); return m ? +((m[2] === 'a' ? g.s0 : m[2] === 'b' ? g.s1 : g.sm)[+m[1]] + (m[3] ? +m[3] : 0)).toFixed(1) : v; } if (Array.isArray(v)) return v.map(S); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, S(x)])); return v; };
def.theme = S(def.theme); for (const q of def.theme.campus.bare) if (q[0] < 0 && q[2] > g.len) q[2] = +g.len.toFixed(1); (def.links || []).forEach((l, k) => { l.mainLabel = D.links[k].mainLabel; });
const n = (v) => String(Math.round(v * 100) / 100 + 0), J = (v) => Array.isArray(v) ? '[' + v.map(J).join(', ') + ']' : v && typeof v === 'object' ? '{ ' + Object.keys(v).filter((k) => v[k] !== undefined).map((k) => k + ': ' + J(v[k])).join(', ') + ' }' : typeof v === 'string' ? "'" + v + "'" : typeof v === 'number' ? n(v) : String(v);
const rows = (a, ind, w = 190) => { const o = []; let l = ''; for (const q of a) { const s = J(q) + ','; if ((l + ' ' + s).length > w) { o.push(l); l = ''; } l += (l ? ' ' : '') + s; } if (l) o.push(l); return '[\n' + o.map((x) => ind + '  ' + x).join('\n') + '\n' + ind + ']'; };
const I = '      ', d = def, { campus, skins, skinAt, town, ...th } = d.theme, { bare, ...cam } = campus, OF = __dirname + '/kmla2.open.json', OPEN = fs.existsSync(OF) ? JSON.parse(fs.readFileSync(OF, 'utf8')) : [];
let t = `    // 민사고 케이블카 — 민사고 캠퍼스(kmla와 같은 지도)의 두 번째 길. 주차장 → 충무관 · 다산관을 1층 · 2층 · 3층으로 누빔(구름다리 · 창문 점프 · 큰 점프) → 케이블카를 타고 저절로 덕고관 12층
    //  → 식당 → 남쪽 창문으로 다이브 → 뒷산 길(솔숲 샛길) → 나무 구름다리 → 기숙사를 4층에서 1층까지 세 번 뛰어내림 → 앞마당 → 진짜 차도 꼬불길(벼랑 지름길) → 주차장. 2바퀴. 설계: tools/campus/design/kmla2.js
    kmla2: {
      name: '${d.name}', width: ${d.width}, laps: ${d.laps}, sectors: ${d.sectors}, ledge: true, smooth: 3,
      theme: { // 건물 바닥 · 마당 · 진짜 도로를 그대로 달림 (campus.js, 묶음은 tools/campus가 구움). 높이 = (해발 - 545) × 2
        ${J(th).slice(2, -2)},
        campus: { ${J(cam).slice(2, -2)},
          bare: ${rows(bare, '          ', 180)}, // 트랙을 걷어낸 구간 (Track.bareAt)
          open: ${rows(OPEN, '          ', 180)}, // '-'(진짜 벽)인데 문 · 복도라 비어 있는 칸: 안내 줄 (tools/campus/open.js)
        },
        skins: ${J(skins)}, skinAt: ${J(skinAt)},
        town: ${J(town)},
      },
      corners: ${rows(d.corners, I)}, // [x, z, 굽이 반지름]
      hills: ${rows(d.hills, I)},
`;
for (const k of ['widths', 'narrow', 'wide', 'jumps', 'gaps', 'belts', 'zones', 'pads']) if (d[k]) t += `      ${k}: ${J(d[k]).length < 180 ? J(d[k]) : rows(d[k], I)},\n`;
for (const k of ['areas', 'islands', 'links']) if (d[k]) t += `      ${k}: [\n` + d[k].map((a) => '        ' + J(a) + ',').join('\n') + '\n      ],\n';
t += '    },'; let s = fs.readFileSync(F, 'utf8'); const a = s.indexOf('\n    // 민사고 케이블카 —') + 1, b = s.indexOf('\n    },', s.indexOf('\n    kmla2: {', a)) + 7; if (a < 1) throw new Error('kmla2 칸을 못 찾음'); fs.writeFileSync(F, s.slice(0, a) + t + s.slice(b)); delete require.cache[require.resolve(F)]; const T = require(F).build('kmla2'); console.log('kmla2', t.length, '글자, 길이', T.len.toFixed(0), '갈림길', T.links.map((l) => l.sA.toFixed(0) + '→' + l.sB.toFixed(0) + ' (' + l.len.toFixed(0) + ')').join(', '));
