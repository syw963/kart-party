# 설계 지도: node gen.js 다음에 python3 map.py 그림.png 서,동,남,북 (실제 m). 빨강 = 트랙, 노랑 = 건물 바닥, 초록 = 땅, 회색 = 도로, 파란 선 = 5m 등고선
import json,sys,math,os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
F=os.environ.get('FONT','/mnt/project-files/kart-kmla/wip/font/Pretendard-Bold.woff2')
x0,x1,z0,z1=-729,513,-481,310
g=Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../public/campus/dive/ground.webp')).convert('RGB'); K=2
# 칸: E0,E1,N0,N1 (실제 m)
A=[float(v) for v in sys.argv[2].split(',')] if len(sys.argv)>2 else [-256,364,-240,155]
W=1900; sc=W/((A[1]-A[0])*2); H=int((A[3]-A[2])*2*sc); gs=g.size[0]/(x1-x0)
# 그림 왼쪽 = 서(E 작음) → x 큼
X1=-A[0]*2; Z1=A[3]*2; g=g.crop((int((x1-X1)*gs),int((z1-Z1)*gs),int((x1-X1)*gs+W/sc*gs),int((z1-Z1)*gs+H/sc*gs))).resize((W,H),Image.LANCZOS)
def P(x,z): return ((X1-x)*sc,(Z1-z)*sc)
h=np.fromfile('/tmp/campus-h.f32',dtype=np.float32).reshape(396,621) if False else None
b=np.fromfile('/tmp/campus-h.f32',dtype=np.float32); hw=round((x1-x0)/2); h=b.reshape(-1,hw)
hi=Image.fromarray(h).crop(((x1-X1)/2,(z1-Z1)/2,(x1-X1)/2+W/sc/2,(z1-Z1)/2+H/sc/2)).resize((W,H),Image.BICUBIC); hh=np.array(hi); st=5
c=np.floor(hh/st); e=np.zeros_like(c,bool); e[:,1:]|=c[:,1:]!=c[:,:-1]; e[1:]|=c[1:]!=c[:-1]; a=np.array(g); a[e]=(a[e]*.45+np.array([20,60,160])*.55).astype(np.uint8); g=Image.fromarray(a); d=ImageDraw.Draw(g,'RGBA'); f=ImageFont.truetype(F,17); f2=ImageFont.truetype(F,22)
for b in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'rects.json'))):
    c,s=math.cos(b['a']),math.sin(b['a']); d.polygon([P(-2*(b['x']+u*b['hx']*c-v*b['hy']*s),2*(b['y']+u*b['hx']*s+v*b['hy']*c)) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))],outline=(255,0,255,255),fill=(255,0,255,40))
for E in range(int(A[0]//20*20),int(A[1])+1,20):
    q=P(-2*E,0)[0]; d.line((q,0,q,H),fill=(0,0,0,40)); d.text((q+2,2),str(E),font=f,fill=(0,0,0,255),stroke_width=2,stroke_fill=(255,255,255,255))
for N in range(int(A[2]//20*20),int(A[3])+1,20):
    q=P(0,2*N)[1]; d.line((0,q,W,q),fill=(0,0,0,40)); d.text((2,q+2),str(N),font=f,fill=(0,0,0,255),stroke_width=2,stroke_fill=(255,255,255,255))
for yy in range(60,H-40,130):
    for xx in range(100,W-40,170): d.text((xx,yy),f"{hh[yy,xx]:.0f}",font=f,fill=(10,50,150,255),stroke_width=2,stroke_fill=(255,255,255,200),anchor='mm')
CO={'':(255,60,0,255),'in':(255,220,0,255),'gr':(40,200,60,255),'road':(120,120,130,255),'glass':(0,200,255,255)}
try: T=json.load(open(sys.argv[3] if len(sys.argv)>3 else '/tmp/new.json'))
except Exception: T=None
if T:
    for pts in T['a']: d.polygon([P(*p[:2]) for p in pts],outline=(0,160,255,255),fill=(0,160,255,40))
    for C in [T['m']]+T['l']:
        for i in range(0,C['N']):
            p=C['p'][i]; q=C['p'][(i+1)%C['N']]
            if C is not T['m'] and i==C['N']-1: break
            col=CO[p[8]]; col=(0,0,0,90) if p[7] else col
            for o in (3,4):
                k=1 if o==3 else -1; d.line([P(p[0]+k*p[5]*p[o],p[1]+k*p[6]*p[o]),P(q[0]+k*q[5]*q[o],q[1]+k*q[6]*q[o])],fill=col,width=4)
        if C is T['m']:
            for s in range(0,int(C['len']),25):
                p=C['p'][min(C['N']-1,round(s/C['ds']))]; q=P(p[0],p[1]); d.ellipse((q[0]-3,q[1]-3,q[0]+3,q[1]+3),fill=(0,0,255,255))
                if s%50==0: d.text((q[0]+6,q[1]-10),f"{s}·{p[2]:.0f}",font=f,fill=(0,0,160,255),stroke_width=3,stroke_fill=(255,255,255,255))
g.save(sys.argv[1])
