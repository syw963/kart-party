#!/bin/bash
# 오래 학습하기: 멈추면(컴퓨터가 바뀌어도) 멈춘 곳부터 다시 시작하고, 5분마다 저장본을 다른 폴더에도 남김
#   tools/ai/night.sh 저장폴더 남길폴더 [train.py에 줄 것...]      그만하기: touch 저장폴더/stop
cd "$(dirname "$0")/../.."; out=$1; keep=$2; shift 2; mkdir -p "$out" "$keep"
[ -f "$out/last.npz" ] || { [ -f "$keep/last.npz" ] && cp "$keep"/last.npz "$keep"/log.jsonl "$out"/; [ -f "$keep/avg.npz" ] && cp "$keep/avg.npz" "$out"/; }
save() { [ -f "$out/last.npz" ] && cp "$out/last.npz" "$keep/last.tmp" && mv "$keep/last.tmp" "$keep/last.npz"; [ -f "$out/avg.npz" ] && cp "$out/avg.npz" "$keep/"; cp "$out/log.jsonl" "$keep/" 2>/dev/null; for f in "$out"/s*.npz; do [ -f "$f" ] && [ ! -f "$keep/$(basename "$f")" ] && cp "$f" "$keep/"; done; }
while [ ! -f "$out/stop" ] && [ ! -f "$out/done" ]; do
  python3 tools/ai/train.py "$out" --resume "$@" >> "$out/out.txt" 2>&1 & p=$!; told=
  while kill -0 $p 2>/dev/null; do for i in $(seq 60); do kill -0 $p 2>/dev/null || break; [ -f "$out/stop" ] && [ -z "$told" ] && { kill $p; told=1; }; sleep 5; done; save; done
  wait $p && touch "$out/done"; sleep 3
done; save
