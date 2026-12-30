# 같은 저장본에서 따로 배운 신경망 여럿을 평균 냄: python3 tools/ai/soup.py 나올파일.npz 하나.npz 둘.npz ... (크기가 같아야 함. 눈금처럼 고정된 것은 첫 파일 것)
import sys,numpy as np
o,fs=sys.argv[1],sys.argv[2:]; L=[dict(np.load(f)) for f in fs]; c=L[0]
W=[k for k in c if c[k].ndim>0 and c[k].dtype.kind=='f' and not k.startswith('n_') and k!='kf' and not (k[0]=='o' and k[1:].isdigit())]
r={k:v for k,v in c.items() if not (k[0]=='o' and k[1:].isdigit())}
for k in W: r[k]=(sum(x[k].astype('f8') for x in L)/len(L)).astype(c[k].dtype)
np.savez(o,**r)
d=lambda x,y:sum(float(((x[k]-y[k])**2).sum()) for k in W)**.5
print(len(W),'서로 거리',[round(d(L[i],L[j]),1) for i in range(len(L)) for j in range(i)])
