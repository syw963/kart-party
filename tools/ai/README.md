# 봇 학습하는 법

봇은 **사람과 똑같은 차**를 타고 **사람이 누르는 버튼**(왼쪽 · 오른쪽 · 드리프트 · 브레이크 · 부스터 · 익시드)만 눌러요. 언제 무엇을 누를지는 신경망이 1초에 15번 정하고, 그 신경망은 게임과 똑같은 물리(`public/kart.js` · `public/track.js`)로 버튼을 수억 번 골라 보며 스스로 배운 거예요(강화 학습, PPO).

| 파일 | 하는 일 |
| --- | --- |
| `public/botbrain.js` | 봇의 눈(앞길 모양 · 둘레의 차 · 지형지물 · 내 차 상태를 숫자로) · 손(버튼) · 신경망 계산. 서버 · 혼자 연습 · 학습장이 같이 씀 |
| `public/botnet.js` | 배운 신경망의 숫자. 손으로 고치지 않고 `export.py`가 만듦 |
| `env.js` · `worker.js` | 학습장: 경기 수백 판을 한꺼번에 돌리며 상과 벌(`REW`)을 줌: 나아간 거리가 상, 벽 · 추락 · 부딪힘 · 지름길 놓침이 벌. `focus`만큼의 판은 벌을 많이 받는 자리와 지름길 입구의 앞(30~320m)에서 출발함 |
| `train.py` | 학습 (CPU 4개로 1초에 약 3만 번) |
| `night.sh` | 오래 학습하기: 멈추면 멈춘 곳부터 다시 시작하고, 저장본을 5분마다 다른 폴더에도 남김 |
| `export.py` | 학습한 것 → `public/botnet.js` |
| `links.js` | 코스마다 어느 지름길이 빠른지 달려 보고 `links.json`에 적음 |
| `audit.js` | 갈림길마다 들어간 비율과, 제대로 들어간 바퀴가 그 구간에서 본길보다 몇 초 빠른지 (못 들어가거나 들어가도 손해인 곳 찾기) |
| `search.js` | 한 코스를 차 수백 대로 조금씩 다르게 달려 보며 앞선 차만 이어 가서, 지금 봇보다 얼마나 더 빨리 달릴 수 있는지 봄 (이것이 봇보다 1~3%만 빠르면 봇이 거의 다 배운 것) |
| `eval.js` | 완주 시간 · 벽 · 추락을 재서 견줌 |
| `laps.js` | 가장 센 봇의 완주 기록이 1분 30초가 넘으려면 코스마다 몇 바퀴여야 하는지 잼(기본 바퀴 수를 정할 때) |
| `balance.js` | 배운 봇으로 카트 5종(`karts` · `pack`)과 기술(`skills`)의 균형을 잼. `SET`으로 숫자를 잠깐 바꿔 볼 수 있음 |
| `book.js` · `film.js` | 카트 기술집(`public/book/`)을 지금 봇으로 다시 만듦: 기술마다 몇 초 빨라지는지 · 코스 공략 · 영상 |

## 다시 학습하기

주행 물리(속도 · 드리프트 · 부스터 숫자)를 바꾸거나 새 기능 · 새 코스를 넣었으면, 지금 신경망에서 이어서 조금 더 배우게 하면 돼요. 새 코스는 배우지 않아도 달리지만(코스 이름이 아니라 앞길 모양을 보고 달림) 더 배우면 빨라져요.

```
pip install jax optax numpy
python3 tools/ai/train.py /tmp/run1 --init tools/ai/model.npz --steps 20e6 --lr 1.5e-4   # 이어서 약 10분
python3 tools/ai/export.py /tmp/run1/last.npz                                            # public/botnet.js로
node tools/ai/links.js && python3 tools/ai/export.py /tmp/run1/last.npz                  # 지름길 다시 재서 같이 담기
DRV=lv1,lv4,lv7 EACH=1 node tools/ai/eval.js                                             # 난이도마다 완주 시간
node tools/ai/laps.js                                                                    # 기본 바퀴 수가 모자란 코스(▲) 찾기
node tools/ai/book.js /tmp/book                                                          # 기술집의 초 · 공략 · 영상을 새 봇으로 (15분쯤, ffmpeg 필요)
cp /tmp/run1/last.npz tools/ai/model.npz                                                 # 다음에 이어서 배울 수 있게 남겨 둠
```

처음부터 다시 배우려면 `--init`을 빼고 `--steps 100e6`(약 1시간). 봇이 보는 것(`observe`)의 순서나 뜻을 바꾸면 처음부터 다시 배워야 해요. 새로 볼 것은 맨 끝에 더하고(`NOBS`를 늘려도 됨) `--init`으로 이어서 배우면 돼요. 저장본보다 입력이나 층(`--hidden`)이 크면 지금 실력은 그대로 둔 채 넓혀서 시작해요.

## 난이도

차는 모두 같고 `public/kart.js`의 `BOT.LEVELS`에서 '손과 기술'만 다르게 해요: 반응이 늦음(`lag`) · 손이 느림(`hold`) · 어림이 어긋남(`sloppy`) · 못 쓰는 기술(`noDrag` 끌기를 방향키로 더 늘리기 · `noIb` 순간 부스터 · `noSnake` 곧은 길 드리프트) · 드리프트 사이에 쉬는 초(`rest`) · 다 모은 부스터를 묵히는 초(`save`) · 굽이 앞에서 미리 줄이는 정도(`care`) · 건널목에서 무리하는 비율(`risk`). 벽 없는 직각 굽이가 앞에 있으면(`botbrain.js` `tight`) `lag` · `hold` · `rest`를 잠깐 풀어 줘요. 안 그러면 쉬운 봇이 같은 굽이에서 떨어지기만 되풀이해요. 학습할 때 이런 봇들도 섞어서 배우게 해서, 숫자만 바꾸면 다시 학습하지 않아도 돼요.

## 밤새 학습하기 · 안 배우는 곳 고치기

```
tools/ai/night.sh /root/run1 /남길/폴더 --init tools/ai/model.npz --steps 5e9 --minutes 375 --lr 3.5e-4 --lr1 2e-5 --ent .004 --ent1 .0005 \
  --gamma .996 --gamma1 .998 --lam .97 --hidden 256,160 --vhidden 256,192 --layout '8*24,4*24,2*48,1*128' --opt '{"focus":0.45}'
```

- 물리나 학습 코드를 고쳤으면 `touch /root/run1/stop`으로 멈추고, `stop`을 지운 뒤 같은 명령을 다시 하면 새 코드로 이어서 배워요.
- 배울 때 타는 길은 `links.json`이에요. 아직 못 들어가서 거기 없는 지름길도 배우게 하려면 `--opt`의 `table`에 적어요(예: `{"focus":0.45,"table":{"snow":[1,1,1,0]}}`).
- **오래 돌려도 안 배우는 곳**이 있으면 먼저 볼 것: (1) 그 결정을 할 자리에서 앞일이 보이는지(`FAR`), (2) 실패했을 때 정말 벌을 받는지, 성공했을 때의 상이 더 큰지 직접 세어 보기, (3) 성공을 겪어 볼 수 있는지. 눈꽃 고개 지름길은 셋 다 문제였어요(140m까지만 보임, 벽에 박고 튕겨 나온 것은 벌이 없었음, 부스터가 있으면 바로 쓰는 버릇이 굳어서 아낀 적이 없음 → `env.js`의 `no`가 가끔 억지로 아끼게 함). (4) 그 자리에서 출발해 볼 일이 있는지: 떨어졌다가 선 채로 다시 출발하는 것은 드물어서, 벽 없는 지름길에서는 다시 출발하자마자 또 떨어졌어요(→ `spawn`이 가끔 선 채로 출발시킴).
- 지금보다 더 빨라질 수 있는지는 `python3 tools/ai/export.py last.npz n.js v.json` 뒤 `NET=n.js V=v.json N=200 M=8 STICK=0.015 node tools/ai/search.js forest 0`으로 봐요.
