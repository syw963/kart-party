# 봇 학습 (PPO). 차들이 게임과 똑같은 물리(public/kart.js)로 달리면서, 많이 나아간 운전을 더 자주 하게 신경망을 고침
#   python3 tools/ai/train.py 저장폴더 [--from 이어서.npz] [--steps 100e6] [--course blue] ...
# 필요한 것: node, pip install jax optax numpy   (그래픽 카드 없이 CPU 4개로 1초에 2만 번쯤 배움)
import argparse, json, os, shutil, signal, subprocess, sys, time
import numpy as np
ap = argparse.ArgumentParser()
ap.add_argument('out'); ap.add_argument('--init', '--from', dest='init'); ap.add_argument('--steps', type=float, default=100e6); ap.add_argument('--minutes', type=float, default=1e9)
ap.add_argument('--workers', type=int, default=4); ap.add_argument('--layout', default='8*36,4*28,2*32,1*48'); ap.add_argument('--T', type=int, default=64)
ap.add_argument('--lr', type=float, default=4e-4); ap.add_argument('--lr1', type=float, default=4e-5); ap.add_argument('--ent', type=float, default=0.006); ap.add_argument('--ent1', type=float, default=0.0008)
ap.add_argument('--gamma', type=float, default=0.996); ap.add_argument('--gamma1', type=float, default=0); ap.add_argument('--kl', type=float, default=0, help='0보다 크면 한 번에 이만큼 바뀌게 lr을 저절로 맞춤'); ap.add_argument('--resume', action='store_true', help='저장폴더의 last.npz에서 멈춘 곳부터 그대로'); ap.add_argument('--lam', type=float, default=0.95); ap.add_argument('--epochs', type=int, default=3); ap.add_argument('--mb', type=int, default=16384); ap.add_argument('--clip', type=float, default=0.2)
ap.add_argument('--hidden', default='192,128'); ap.add_argument('--vhidden', default='256,192'); ap.add_argument('--course', default=''); ap.add_argument('--opt', default='{}'); ap.add_argument('--seed', type=int, default=1); ap.add_argument('--early', type=int, default=0); ap.add_argument('--soft', type=float, default=1, help='시작할 때 부스터 · 익시드의 치우침을 이만큼으로 줄임 (0.2: 굳은 버릇을 풀되 가장 좋은 것은 그대로)'); ap.add_argument('--freeze-norm', type=float, default=30e6); ap.add_argument('--renew', default='', help='뜻이 바뀐 입력 번호들: 이어서 배울 때 안 쓰는 것(0)에서 다시 시작')
a = ap.parse_args()
import jax, jax.numpy as jnp, optax
here = os.path.dirname(os.path.abspath(__file__)); os.makedirs(a.out, exist_ok=True)
NOBS, NACT = json.loads(subprocess.check_output(['node', '-e', "const {Brain}=require('" + here + "/env.js');console.log(JSON.stringify([Brain.NOBS,Brain.NACT]))"]))
layout = [int(k) for q in a.layout.split(',') for k in [q.split('*')[0]] * int(q.split('*')[1])]; n = sum(layout); W = a.workers; N = n * W; T = a.T
opt = json.loads(a.opt);
if a.course: opt['course'] = a.course
turn = int(np.load(a.out + '/last.npz')['done']) // (N * T) * 7 if a.resume and os.path.exists(a.out + '/last.npz') else 0 # (이어서 배울 때 처음과 똑같은 판을 되풀이하지 않게)
shm = f'/dev/shm/kartai{os.getpid()}'; os.makedirs(shm); procs = []; mo, mr, ma = [], [], []
for i in range(W):
    for nm, b in (('obs', n * NOBS * 4), ('rew', n * 6), ('act', n)): open(f'{shm}/{nm}{i}', 'wb').write(bytes(b))
    mo.append(np.memmap(f'{shm}/obs{i}', np.float32, 'r', shape=(n, NOBS))); mr.append(np.memmap(f'{shm}/rew{i}', np.uint8, 'r')); ma.append(np.memmap(f'{shm}/act{i}', np.uint8, 'r+'))
    procs.append(subprocess.Popen(['node', here + '/worker.js', shm, str(i), str((a.seed + turn) * 100 + i), json.dumps(layout), json.dumps(opt)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0))
def sync():
    for p in procs:
        if p.stdout.read(1) != b'k': raise SystemExit('일꾼이 멈춤')
def mlp_init(key, sizes, last):
    out = []
    for i, (x, y) in enumerate(zip(sizes[:-1], sizes[1:])):
        key, k = jax.random.split(key); g = last if i == len(sizes) - 2 else 2 ** 0.5
        out.append({'w': jax.nn.initializers.orthogonal(g)(k, (x, y), jnp.float32), 'b': jnp.zeros(y, jnp.float32)})
    return out
def mlp(p, x):
    for i, l in enumerate(p):
        x = x @ l['w'] + l['b']
        if i < len(p) - 1: x = jax.nn.relu(x)
    return x
hid = [int(q) for q in a.hidden.split(',')]; vh = [int(q) for q in a.vhidden.split(',')]; k1, k2 = jax.random.split(jax.random.PRNGKey(a.seed))
params = {'pi': mlp_init(k1, [NOBS, *hid, NACT + 4], 0.01), 'v': mlp_init(k2, [NOBS, *vh, 1], 1.0)}
norm = {'mean': np.zeros(NOBS), 'var': np.ones(NOBS), 'n': 1e-3, 'rm': 0.0, 'rs': 1.0}; done0 = 0
res = a.out + '/last.npz' if a.resume and os.path.exists(a.out + '/last.npz') else None
if res: a.init = res
base = int(np.load(a.init)['base' if res else 'steps']) if a.init else 0 # 이어서 배울 때: 지금까지 배운 걸음에 더해서 적음
def save(path, steps):
    d = {f'{k}{i}{q}': np.asarray(l[q]) for k in ('pi', 'v') for i, l in enumerate(params[k]) for q in 'wb'}
    if path.endswith('last.npz'): d.update({f'o{i}': np.asarray(l) for i, l in enumerate(jax.tree_util.tree_leaves(ost))}, done=steps, mins=(time.time() - t0) / 60, kf=kf) # (멈춘 곳부터 이어 갈 수 있게 최적화 상태도)
    np.savez(path + '.tmp.npz', base=base, steps=steps + base, **{'n_' + k: v for k, v in norm.items()}, **d); os.replace(path + '.tmp.npz', path)
    if avg is not None and path.endswith('last.npz'): # 최근 100번쯤(10분)의 운전 신경망을 평균 낸 것. 배우는 중의 흔들림이 빠져서 드문 자리의 실수가 들쭉날쭉하지 않음
        e = path.replace('last.npz', 'avg.npz'); d = {**d, **{f'pi{i}{q}': np.asarray(l[q]) for i, l in enumerate(avg) for q in 'wb'}}; np.savez(e + '.tmp.npz', base=base, steps=steps + base, **{'n_' + k: v for k, v in norm.items()}, **{k: v for k, v in d.items() if not (k[0] == 'o' and k[1:].isdigit())}); os.replace(e + '.tmp.npz', e)
fresh = np.arange(0); avg = None
if a.init:
    z = np.load(a.init)
    # 저장본보다 입력이나 층이 크면: 지금 실력은 그대로 두고 넓힘 (새 입력 → 안 쓰는 것(0)에서, 새 칸 → 아무 데도 안 이어진 채로 시작)
    for k in ('pi', 'v'):
        old = [(z[f'{k}{i}w'], z[f'{k}{i}b']) for i in range(len(params[k]))]
        for i, l in enumerate(params[k]):
            w, b = np.array(l['w']), np.array(l['b']); n0, m0 = old[i][0].shape; w[:, :m0] = 0
            w[:n0, :m0], b[:m0] = old[i]; params[k][i] = {'w': jnp.asarray(w), 'b': jnp.asarray(b)}
    norm = {k: (z['n_' + k] if k in ('mean', 'var') else float(z['n_' + k])) for k in norm}; n0 = len(norm['mean']); fresh = np.r_[np.arange(n0, NOBS), [int(q) for q in a.renew.split(',') if q]].astype(int); norm['mean'] = np.r_[norm['mean'], np.zeros(NOBS - n0)]; norm['var'] = np.r_[norm['var'], np.ones(NOBS - n0)] # fresh: 새로 생긴 입력. 첫 판에서 본 것으로 평균 · 퍼짐을 정함
if a.renew and not res:
    for k in ('pi', 'v'): params[k][0]['w'] = params[k][0]['w'].at[fresh].set(0)
if a.init and not res and a.soft != 1: l = params['pi'][-1]; params['pi'][-1] = {q: l[q].at[..., NACT:].multiply(a.soft) for q in 'wb'}
def nz(x, m, s): return jnp.clip((x - m) * s, -6, 6)
def stats(): return jnp.asarray(norm['mean'], jnp.float32), jnp.asarray(1 / np.sqrt(np.maximum(norm['var'], 0.01)), jnp.float32)
def gap(y): return jax.nn.relu(jnp.abs(y[:, NACT + 1] - y[:, NACT]) - 6) ** 2 + jax.nn.relu(jnp.abs(y[:, NACT + 3] - y[:, NACT + 2]) - 6) ** 2 # 부스터 · 익시드를 '언제나 누름'으로 굳지 않게 (굳으면 다른 때 누르는 법을 다시는 못 배움)
def split(y): return jax.nn.log_softmax(y[:, :NACT]), jax.nn.log_softmax(y[:, NACT:NACT + 2]), jax.nn.log_softmax(y[:, NACT + 2:]) # 방향 · 드리프트 · 브레이크 / 부스터 / 익시드
@jax.jit
def policy(p, m, s, o, key):
    x = nz(o, m, s); y = mlp(p['pi'], x); la, lb, le = split(y); k1, k2, k3 = jax.random.split(key, 3)
    A = jax.random.categorical(k1, la); B = jax.random.categorical(k2, lb); E = jax.random.categorical(k3, le)
    return (A + (B + 2 * E) * NACT).astype(jnp.uint8)
@jax.jit
def judge(p, x, act, eb, ee): # 정말 한 행동(학습장이 고쳤을 수도 있음)의 확률과 그 자리의 가치
    la, lb, le = split(mlp(p['pi'], x)); ix = jnp.arange(x.shape[0]); A, b = la[ix, act % NACT], lb[ix, act // NACT % 2]; return A + eb * b + ee * le[ix, act // NACT // 2], A, b, mlp(p['v'], x)[:, 0]
@jax.jit
def value(p, m, s, o): return mlp(p['v'], nz(o, m, s))[:, 0]
nzj = jax.jit(nz)
def loss(p, o, act, lp0, la0, lb0, adv, ret, use, own, eb, ee, ent): # own: 신경망이 스스로 고른 행동 (0 = 학습장이 부스터를 빼서 고친 것). eb · ee: 부스터 · 익시드를 누르면 정말 나가는 때 (아닐 때의 누름은 아무 뜻이 없으니 안 배움)
    y = mlp(p['pi'], o); la, lb, le = split(y); ix = jnp.arange(o.shape[0]); A, B, E = act % NACT, act // NACT % 2, act // NACT // 2
    lp = la[ix, A] + eb * lb[ix, B] + ee * le[ix, E]; dead = (1 - own) * (adv < 0) * (lb0 < -4); deaA = (1 - own) * (adv < 0) * (la0 < -4) # (거의 안 하던 '안 누름'을 시켜 봤더니 나빴던 것: 더 줄일 필요가 없음. 자꾸 줄이면 확률이 0으로 굳음)
    lr = lp - lp0 - dead * eb * (lb[ix, B] - lb0) - deaA * (la[ix, A] - la0); r = jnp.exp(jnp.minimum(lr, 1.1)); r = r + r * jnp.maximum(lr - 1.1, 0); w = use / jnp.maximum(1, use.sum()); H = -(jnp.exp(la) * la).sum(1) - eb * (jnp.exp(lb) * lb).sum(1) - ee * (jnp.exp(le) * le).sum(1)
    pg = -(w * jnp.minimum(r * adv, jnp.clip(r, 1 - a.clip, 1 + a.clip) * adv)).sum(); v = mlp(p['v'], o)[:, 0]; vl = optax.huber_loss(v, ret, delta=2.0).mean()
    return pg + vl * 0.5 - ent * (w * H).sum() + 1e-3 * gap(y).mean(), (vl, (w * H).sum(), (use * own * ((r - 1) - lr)).sum() / jnp.maximum(1, (use * own).sum()))
tx = optax.chain(optax.multi_transform({'pi': optax.clip_by_global_norm(1.0), 'v': optax.clip_by_global_norm(1.0)}, {'pi': 'pi', 'v': 'v'}), optax.inject_hyperparams(optax.adam)(learning_rate=a.lr, eps=1e-5)); ost = tx.init(params)
@jax.jit
def epoch(p, ost, data, perm, ent):
    def one(c, ix):
        p, ost = c; g, aux = jax.grad(loss, has_aux=True)(p, *[d[ix] for d in data], ent); u, ost = tx.update(g, ost, p); return (optax.apply_updates(p, u), ost), jnp.stack(aux)
    (p, ost), aux = jax.lax.scan(one, (p, ost), perm); return p, ost, aux.mean(0)
mix = jax.jit(lambda e, p: jax.tree_util.tree_map(lambda x, y: x * 0.99 + y * 0.01, e, p))
@jax.jit
def gae(rew, val, cut, last, gamma): # cut: 이 걸음 뒤에 다른 판으로 넘어감 → 그 걸음은 배우지 않고 앞 걸음은 여기까지의 어림으로 이어 줌
    def f(c, x):
        nv, na = c; r, v, d = x; delta = r + gamma * nv - v; ad = jnp.where(d, 0.0, delta + gamma * a.lam * na); return (v, ad), ad
    _, adv = jax.lax.scan(f, (last, jnp.zeros_like(last)), (rew, val, cut), reverse=True); return adv, adv + val
O = np.zeros((T, N, NOBS), np.float32); A = np.zeros((T, N), np.uint8); LP = np.zeros((T, N), np.float32); LA = np.zeros((T, N), np.float32); LB = np.zeros((T, N), np.float32); V = np.zeros((T, N), np.float32); R = np.zeros((T, N), np.float32); C = np.zeros((T, N), bool); U = np.zeros((T, N), np.uint8)
rs = np.random.default_rng(a.seed + turn); key = jax.random.PRNGKey(a.seed + turn + 7); sync(); steps = 0; it = 0; t0 = time.time(); total = int(a.steps); kf = 1.0; log = open(a.out + '/log.jsonl', 'a'); print(f'차 {N}대, 한 번에 {N * T}걸음, 입력 {NOBS}', flush=True)
def knob(now): # 도는 중에 자유도 올리기: 저장폴더/knob.json = {"at": 몇 분에, "len": 몇 분 동안, "ent": 배, "lr": 배}. 그때 크게 올렸다가 len분에 걸쳐 제자리로
    try: k = json.load(open(a.out + '/knob.json'))
    except (OSError, ValueError): return 1.0, 1.0
    x = (now - k.get('at', 0)) / k.get('len', 60); return (k.get('ent', 1) ** (1 - x), k.get('lr', 1) ** (1 - x)) if 0 <= x < 1 else (1.0, 1.0)
def look(t):
    for i in range(W): O[t, i * n:(i + 1) * n] = mo[i]
cur = np.zeros((N, NOBS), np.float32); tr = tl = 0.0
if res: # 멈춘 곳부터
    ost = jax.tree_util.tree_unflatten(jax.tree_util.tree_structure(ost), [jnp.asarray(z[f'o{i}']) for i in range(len(jax.tree_util.tree_leaves(ost)))]); steps = int(z['done']); it = steps // (N * T); t0 -= float(z['mins']) * 60; kf = float(z['kf']); fresh = fresh[:0]; print('이어서', steps, flush=True)
if res and os.path.exists(a.out + '/avg.npz'): e = np.load(a.out + '/avg.npz'); avg = [{q: jnp.asarray(e[f'pi{i}{q}']) for q in 'wb'} for i in range(len(params['pi']))]
signal.signal(signal.SIGTERM, lambda *q: sys.exit(1)) # 멈추라고 하면 저장하고 멈춤
try:
    while steps < total and time.time() - t0 < a.minutes * 60:
        f = max(steps / total, (time.time() - t0) / (a.minutes * 60)); lr = a.lr * (a.lr1 / a.lr) ** f * kf; gm = 1 - 1 / (1 / (1 - a.gamma) * (1 - f) + 1 / (1 - (a.gamma1 or a.gamma)) * f); ent = a.ent * (a.ent1 / a.ent) ** f; me, ml = knob((time.time() - t0) / 60); ent *= me; lr *= ml; t1 = time.time(); m, s = stats(); rm, rsd = norm['rm'], norm['rs']
        for t in range(T):
            look(t); key, k = jax.random.split(key); x = np.asarray(policy(params, m, s, O[t], k))
            for i in range(W): ma[i][:] = x[i * n:(i + 1) * n]; procs[i].stdin.write(b's')
            sync()
            for i in range(W): b = mr[i]; q = slice(i * n, (i + 1) * n); A[t, q] = ma[i]; R[t, q] = np.frombuffer(b[:n * 4].tobytes(), np.float32); C[t, q] = b[n * 4:n * 5]; U[t, q] = b[n * 5:]
        for i in range(W): cur[i * n:(i + 1) * n] = mo[i]
        t2 = time.time(); last = value(params, m, s, cur); o = O.reshape(-1, NOBS)
        if len(fresh): q = o[:, fresh]; norm['mean'][fresh] = q.mean(0, dtype=np.float64); v = q.var(0, dtype=np.float64); norm['var'][fresh] = np.where(v < 1e-4, 1, v); fresh = fresh[:0]; m, s = stats()
        X = nzj(o, m, s); act = jnp.asarray(A.reshape(-1).astype(np.int32)); eb, ee = [jnp.asarray((U.reshape(-1) & q) > 0, jnp.float32) for q in (4, 8)]
        for t in range(0, T, 8): q = slice(t * N, (t + 8) * N); LP[t:t + 8], LA[t:t + 8], LB[t:t + 8], V[t:t + 8] = [np.asarray(v).reshape(8, N) for v in judge(params, X[q], act[q], eb[q], ee[q])]
        adv, ret = gae(R, V * rsd + rm, C, np.asarray(last) * rsd + rm, gm); adv, ret = np.asarray(adv).reshape(-1), np.asarray(ret).reshape(-1); own = (U.reshape(-1) & 2) == 0; u = (U.reshape(-1) > 0) * (1.0 - C.reshape(-1)); w = u > 0
        adv = (adv - adv[w].mean()) / (adv[w].std() + 1e-6)
        data = [X, act, jnp.asarray(LP.reshape(-1)), jnp.asarray(LA.reshape(-1)), jnp.asarray(LB.reshape(-1)), jnp.asarray(np.clip(adv, -6, 6)), jnp.asarray((ret - rm) / rsd), jnp.asarray(u, jnp.float32), jnp.asarray(own, jnp.float32), eb, ee]
        ost[1].hyperparams['learning_rate'] = jnp.asarray(lr, jnp.float32); M = N * T // a.mb
        for e in range(a.epochs):
            params, ost, aux = epoch(params, ost, data, jnp.asarray(rs.permutation(N * T)[:M * a.mb].reshape(M, a.mb)), ent); aux = np.asarray(aux)
            if aux[2] > 0.03: break
        avg = params['pi'] if avg is None else mix(avg, params['pi'])
        if a.kl: kf = min(1.0, max(0.25, kf * (1.05 if aux[2] < a.kl * 0.7 else 0.95 if aux[2] > a.kl * 1.4 else 1)))
        steps += N * T; it += 1; r0 = 0.05 if it > 5 else 0.5; norm['rm'] += r0 * (float(ret.mean()) - norm['rm']); norm['rs'] += r0 * (float(ret.std()) + 1e-3 - norm['rs'])
        l = params['v'][-1]; params['v'][-1] = {'w': l['w'] * (rsd / norm['rs']), 'b': (l['b'] * rsd + rm - norm['rm']) / norm['rs']} # (눈금을 바꾼 만큼 가치 신경망의 끝도 고쳐서 어림이 그대로이게)
        if steps < a.freeze_norm and not a.init: # 본 것의 평균 · 퍼짐
            bm, bv, bn = o.mean(0, dtype=np.float64), o.var(0, dtype=np.float64), min(o.shape[0], 1e9); d = bm - norm['mean']; tot = norm['n'] + bn; norm['var'] = (norm['var'] * norm['n'] + bv * bn + d * d * norm['n'] * bn / tot) / tot; norm['mean'] = norm['mean'] + d * bn / tot; norm['n'] = min(tot, 40 * bn)
        t3 = time.time(); tr += t2 - t1; tl += t3 - t2
        if it % 10 == 0:
            S = {}
            for p in procs:
                p.stdin.write(b't'); l = b''
                while not l.endswith(b'\n'): l += p.stdout.read(4096)
                for k, v in json.loads(l).items(): S[k] = S.get(k, 0) + v
            h = S['n'] / 15 / 60; rec = dict(steps=steps, min=round((time.time() - t0) / 60, 1), spd=round(S['dist'] / S['n'] * 15, 2), **{k: round(S[k] / h, 2) for k in ('wall', 'fall', 'stuck', 'miss', 'flat', 'ban', 'bump', 'gain', 'ib', 'drag', 'rev', 'ex')}, r=round(float(R.mean()), 4), vl=round(float(aux[0]), 3), H=round(float(aux[1]), 3), kl=round(float(aux[2]), 4), lr=round(lr, 6), ent=round(ent, 5), sps=int(steps / (time.time() - t0)), roll=round(tr / 10, 2), learn=round(tl / 10, 2), gm=round(gm, 5)); tr = tl = 0.0
            log.write(json.dumps(rec) + '\n'); log.flush(); print(json.dumps(rec), flush=True)
        if a.early and it <= a.early: save(f'{a.out}/e{steps}.npz', steps) # 배우는 모습을 보여 줄 때: 처음 몇 번을 다 남김
        if it % 50 == 0: save(a.out + '/last.npz', steps)
        if it % 800 == 0: save(f'{a.out}/s{steps // 1000000}.npz', steps)
finally:
    save(a.out + '/last.npz', steps)
    for p in procs:
        try: p.stdin.write(b'q')
        except Exception: pass
    shutil.rmtree(shm, ignore_errors=True)
