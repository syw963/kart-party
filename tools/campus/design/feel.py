# 가운데 선에서 왼 · 오른쪽 진짜 벽까지: python3 feel.py plan.json 처음 끝 간격 [plan 높이 번호들]
import json,sys,math
P=json.load(open(sys.argv[1])); a,b,st=map(float,sys.argv[2:5]); T=json.load(open('/tmp/new.json'))['m']; ks=[int(k) for k in sys.argv[5].split(',')] if len(sys.argv)>5 else range(len(P['res']))
S=[s[:4] for k in ks for s in P['res'][k] if math.hypot(s[2]-s[0],s[3]-s[1])>.25]
s=a
while s<=b:
    p=T['p'][round(s/T['ds'])%T['N']]; out=[]
    for sg in (1,-1):
        dx,dz=p[5]*sg,p[6]*sg; ds=[]
        for x0,z0,x1,z1 in S:
            ex,ez=x1-x0,z1-z0; D=dx*ez-dz*ex
            if abs(D)<1e-6: continue
            t=((x0-p[0])*ez-(z0-p[1])*ex)/D; u=((x0-p[0])*dz-(z0-p[1])*dx)/D
            if 0<=u<=1 and .2<t<28: ds.append(round(t,1))
        ds=sorted(set(ds)); out.append(ds[:7])
    print(f"{s:6.0f} ({p[0]:.0f},{p[1]:.0f}) y{p[2]:.1f} 폭 {p[3]:.1f}/{p[4]:.1f}  왼 {out[0]}  오 {out[1]}"); s+=st
