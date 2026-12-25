#!/bin/sh
# 타임어택 기록을 사파리(아이폰) 엔진에서 다시 달려도 똑같은지. jsc는 데비안 · 우분투의 libjavascriptcoregtk-bin 꾸러미에 있음
#   DUMP=/tmp/runs.json node tools/attack-check.js blue snow && sh tools/attack-jsc.sh /tmp/runs.json
cd "$(dirname "$0")/.." || exit 1
JS=$(mktemp); trap 'rm -f "$JS"' EXIT
cat > "$JS" <<J
var self = this; load('public/track.js'); load('public/kart.js'); load('public/attack.js');
var runs = JSON.parse(readFile('$1')), bad = 0, max = 0;
runs.forEach(function (r) { var v = Attack.verify(Track.build(r.trk), r, true); if (v.ok) max = Math.max(max, v.bad); else { bad++; print('✗ ' + r.trk + ' ' + JSON.stringify(v)); } });
print(runs.length + '개 중 ' + (runs.length - bad) + '개가 똑같이 달림 (가장 크게 어긋난 곳 ' + (max * 100).toFixed(1) + 'cm, 적어 둔 자리가 2cm 단위라 1cm까지는 같은 것)');
J
"${JSC:-jsc}" "$JS"
