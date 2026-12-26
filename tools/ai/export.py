# 학습한 신경망(.npz) → 게임이 읽는 파일(public/botnet.js). 운전에 쓰는 부분만, 숫자 하나를 1바이트로 줄여서 담음
#   python3 tools/ai/export.py 저장폴더/last.npz [public/botnet.js] [가치.json]      (가치.json: '이 자리가 얼마나 좋은지' 어림하는 신경망. search.js가 씀)
import base64, json, os, sys
import numpy as np
z = np.load(sys.argv[1]); out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/botnet.js')
L = []; i = 0
while f'pi{i}w' in z:
    w, b = z[f'pi{i}w'], z[f'pi{i}b']; s = np.maximum(np.abs(w).max(1), 1e-9) / 127 # 들어오는 숫자마다 눈금 하나
    L.append(dict(n=int(w.shape[0]), m=int(w.shape[1]), w=base64.b64encode(np.round(w / s[:, None]).astype(np.int8).tobytes()).decode(), s=[float(f'{v:.5g}') for v in s], b=[float(f'{v:.5g}') for v in b])); i += 1
r = lambda a: [float(f'{v:.5g}') for v in a]
f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'links.json'); cut = json.load(open(f)) if os.path.exists(f) else print('links.json이 없어서 봇이 재 보지 않은 지름길로도 달려요 (node tools/ai/links.js를 먼저)') or {} # 코스마다 빠른 갈림길 (links.js가 잼)
g = f.replace('links.json', 'links-level.json'); cl = json.load(open(g)) if os.path.exists(g) else {} # 실력마다 빠른 길이 다른 코스 (links-level.js가 잼)
d = dict(steps=int(z['steps']), cut=cut, cutLevel=cl, mean=r(z['n_mean']), inv=r(1 / np.sqrt(np.maximum(z['n_var'], 0.01))), L=L)
open(out, 'w').write('// 봇의 신경망 (tools/ai/train.py로 학습해서 tools/ai/export.py가 만든 파일. 손으로 고치지 않음)\n(function (root, d) { if (typeof module === \'object\' && module.exports) module.exports = d; else root.BotNet = d; })(typeof self !== \'undefined\' ? self : this, ' + json.dumps(d, separators=(',', ':')) + ');\n')
print(out, f'{os.path.getsize(out) / 1024:.0f}KB', f"{d['steps'] / 1e6:.0f}M걸음")
if len(sys.argv) > 3:
    b64 = lambda a: base64.b64encode(a.astype('<f4').tobytes()).decode(); V = [dict(n=int(z[f'v{k}w'].shape[0]), m=int(z[f'v{k}w'].shape[1]), w=b64(z[f'v{k}w']), b=r(z[f'v{k}b'])) for k in range(9) if f'v{k}w' in z]
    json.dump(dict(mean=d['mean'], inv=d['inv'], rs=float(z['n_rs']), rm=float(z['n_rm']), L=V), open(sys.argv[3], 'w'))
