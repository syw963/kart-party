# 봇 학습하는 법

봇은 **사람과 똑같은 차**를 타고 **사람이 누르는 버튼**(왼쪽 · 오른쪽 · 드리프트 · 브레이크 · 부스터 · 익시드)만 눌러요. 언제 무엇을 누를지는 신경망이 1초에 15번 정하고, 그 신경망은 게임과 똑같은 물리(`public/kart.js` · `public/track.js`)로 버튼을 수억 번 골라 보며 스스로 배운 거예요(강화 학습, PPO).

| 파일 | 하는 일 |
| --- | --- |
| `public/botbrain.js` | 봇의 눈(앞길 모양 · 둘레의 차 · 지형지물 · 내 차 상태를 숫자로) · 손(버튼) · 신경망 계산. 서버 · 혼자 연습 · 학습장이 같이 씀 |
| `public/botnet.js` | 배운 신경망의 숫자. 손으로 고치지 않고 `export.py`가 만듦 |
| `env.js` · `worker.js` | 학습장: 경기 수백 판을 한꺼번에 돌리며 상과 벌(`REW`)을 줌: 나아간 거리가 상, 벽 · 추락 · 부딪힘 · 지름길 입구 놓침이 벌 |
| `train.py` | 학습 (CPU 4개로 1초에 약 3만 번) |
| `export.py` | 학습한 것 → `public/botnet.js` |
| `links.js` | 코스마다 어느 지름길이 빠른지 달려 보고 `links.json`에 적음 |
| `eval.js` | 완주 시간 · 벽 · 추락을 재서 견줌 |
| `laps.js` | 가장 센 봇의 완주 기록이 1분 30초가 넘으려면 코스마다 몇 바퀴여야 하는지 잼(기본 바퀴 수를 정할 때) |
| `balance.js` | 배운 봇으로 카트 5종(`karts` · `pack`)과 기술(`skills`)의 균형을 잼. `SET`으로 숫자를 잠깐 바꿔 볼 수 있음 |

## 다시 학습하기

주행 물리(속도 · 드리프트 · 부스터 숫자)를 바꾸거나 새 기능 · 새 코스를 넣었으면, 지금 신경망에서 이어서 조금 더 배우게 하면 돼요. 새 코스는 배우지 않아도 달리지만(코스 이름이 아니라 앞길 모양을 보고 달림) 더 배우면 빨라져요.

```
pip install jax optax numpy
python3 tools/ai/train.py /tmp/run1 --init tools/ai/model.npz --steps 20e6 --lr 1.5e-4   # 이어서 약 10분
python3 tools/ai/export.py /tmp/run1/last.npz                                            # public/botnet.js로
node tools/ai/links.js && python3 tools/ai/export.py /tmp/run1/last.npz                  # 지름길 다시 재서 같이 담기
DRV=lv1,lv4,lv7 EACH=1 node tools/ai/eval.js                                             # 난이도마다 완주 시간
node tools/ai/laps.js                                                                    # 기본 바퀴 수가 모자란 코스(▲) 찾기
cp /tmp/run1/last.npz tools/ai/model.npz                                                 # 다음에 이어서 배울 수 있게 남겨 둠
```

처음부터 다시 배우려면 `--init`을 빼고 `--steps 100e6`(약 1시간). 봇이 보는 것(`observe`)의 순서나 뜻을 바꾸면 처음부터 다시 배워야 해요. 새로 볼 것은 끝의 빈칸에 더하면 이어서 배울 수 있어요.

## 난이도

차는 모두 같고 `public/kart.js`의 `BOT.LEVELS`에서 '손과 기술'만 다르게 해요: 반응이 늦음(`lag`) · 손이 느림(`hold`) · 어림이 어긋남(`sloppy`) · 못 쓰는 기술(`noDrag` · `noIb` · `noSnake`) · 드리프트 사이에 쉬는 초(`rest`) · 다 모은 부스터를 묵히는 초(`save`) · 굽이 앞에서 미리 줄이는 정도(`care`) · 건널목에서 무리하는 비율(`risk`). 벽 없는 직각 굽이가 앞에 있으면(`botbrain.js` `tight`) `lag` · `hold` · `rest`를 잠깐 풀어 줘요. 안 그러면 쉬운 봇이 같은 굽이에서 떨어지기만 되풀이해요. 학습할 때 이런 봇들도 섞어서 배우게 해서, 숫자만 바꾸면 다시 학습하지 않아도 돼요.
