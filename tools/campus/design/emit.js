// d.js → public/track.js 의 kmla 칸
const fs = require('fs'), { toDef, REPO } = require('./gen.js'), F = REPO + 'public/track.js'; const { def } = toDef(require(require('path').resolve(process.argv[2] || __dirname + '/kmla.js')));
const n = (v) => (typeof v === 'number' ? String(Math.round(v * 100) / 100 + 0) : v), J = (v) => Array.isArray(v) ? '[' + v.map(J).join(', ') + ']' : v && typeof v === 'object' ? '{ ' + Object.keys(v).map((k) => k + ': ' + J(v[k])).join(', ') + ' }' : typeof v === 'string' ? "'" + v + "'" : n(v);
const rows = (a, ind, w = 190) => { const o = []; let l = ''; for (const q of a) { const s = J(q) + ','; if ((l + ' ' + s).length > w) { o.push(l); l = ''; } l += (l ? ' ' : '') + s; } if (l) o.push(l); return '[\n' + o.map((x) => ind + '  ' + x).join('\n') + '\n' + ind + ']'; };
const I = '      ', d = def, OF = __dirname + '/kmla.open.json', OPEN = fs.existsSync(OF) ? JSON.parse(fs.readFileSync(OF, 'utf8')) : [];
let t = `    kmla: {
      name: '${d.name}', width: ${d.width}, laps: 1, sectors: ${d.sectors}, ledge: true, smooth: 3,
      theme: { // 정우가 준 민사고 3D 파일을 그대로 띄우고, 건물 바닥 · 마당 · 진짜 도로를 그대로 달림 (campus.js, 묶음은 tools/campus가 구움). 높이 = (해발 - 545) × 2
        sky: '#dbe9f3', road: ['#5f6064', '#686a6f'], kerb: ['#d8483a', '#f4f4f4'], wall: ['#f3f1ea', '#27496b'], wallTop: ['#27496b', '#f3f1ea'], bank: ['#d9d6cc', '#c9c6bc'], stand: false, gate: '#27496b', line: ['#ffffff', '#27496b', 2.6, 3], tree: { max: 0 },
        campus: { set: 'dive',
          bare: ${rows(d.theme.campus.bare, '          ', 180)}, // 트랙을 걷어낸 구간 [길(-1 = 본 길), 처음 s, 끝 s, 종류, 왼쪽 끝, 오른쪽 끝, 색 · 바닥 채우기] (Track.bareAt)
          open: ${rows(OPEN, '          ', 180)}, // '-'(진짜 벽)인데 문 · 복도라 비어 있는 칸: 안내 줄을 세움 (tools/campus/open.js)
        },
      },
      corners: ${rows(d.corners, I)}, // [x, z, 굽이 반지름]
      hills: ${rows(d.hills, I)},
`;
for (const k of ['widths', 'narrow', 'wide', 'jumps', 'gaps', 'belts', 'zones', 'pads']) if (d[k]) t += `      ${k}: ${J(d[k]).length < 180 ? J(d[k]) : rows(d[k], I)},\n`;
if (d.areas) t += '      areas: [\n' + d.areas.map((a) => '        ' + J(a) + ',').join('\n') + '\n      ],\n'; if (d.islands) t += '      islands: [\n' + d.islands.map((a) => '        ' + J(a) + ',').join('\n') + '\n      ],\n';
if (d.links) t += '      links: [\n' + d.links.map((a) => '        ' + J(a) + ',').join('\n') + '\n      ],\n';
t += '    },'; let s = fs.readFileSync(F, 'utf8'); const a = s.indexOf('\n    kmla: {') + 1, b = s.indexOf('\n    },', a) + 7; if (a < 1) throw 1; s = s.slice(0, a) + t + s.slice(b); fs.writeFileSync(F, s); console.log('kmla', t.length);
