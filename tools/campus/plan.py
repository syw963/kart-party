# plan.js의 JSON을 그림으로 (위가 북쪽, 오른쪽이 동쪽 = -x). python3 plan.py plan.json 나갈.png [코스.json(길을 겹침)] [글꼴]
import sys, json, math
from PIL import Image, ImageDraw, ImageFont
p=json.load(open(sys.argv[1])); x0,x1,z0,z1=p['B']; sc=min(1700/(x1-x0),1400/(z1-z0)); W,H=int((x1-x0)*sc),int((z1-z0)*sc)
im=Image.new('RGB',(W,H),(250,250,250)); d=ImageDraw.Draw(im,'RGBA'); P=lambda x,z:((x1-x)*sc,(z1-z)*sc)
F=sys.argv[4] if len(sys.argv)>4 else '/mnt/project-files/kart-kmla/wip/font/Pretendard-Bold.woff2'; f=ImageFont.truetype(F,15)
for t in p['fl']: d.polygon([P(t[0],t[1]),P(t[2],t[3]),P(t[4],t[5])],fill=(*t[7],150))
for k,(L,c,w) in enumerate(zip(p['res'],[(60,150,60),(20,20,20),(200,60,200)],[1,2,1])):
    for l in L: d.line([P(l[0],l[1]),P(l[2],l[3])],fill=c if l[4]!='ext' or k!=1 else (20,60,200),width=w)
g=10
for x in range(math.ceil(x0/g)*g,int(x1)+1,g): d.line([P(x,z0),P(x,z1)],fill=(0,0,0,40 if x%50 else 110)); d.text((P(x,0)[0]+2,2),str(x),font=f,fill=(200,0,0))
for z in range(math.ceil(z0/g)*g,int(z1)+1,g): d.line([P(x0,z),P(x1,z)],fill=(0,0,0,40 if z%50 else 110)); d.text((2,P(0,z)[1]-16),str(z),font=f,fill=(200,0,0))
if len(sys.argv)>3 and sys.argv[3]!='-':
    T=json.load(open(sys.argv[3]))
    for C in [T['m']]+T['l']:
        q=C['p']; n=len(q)
        for i in range(n-1):
            a,b=q[i],q[i+1]
            if abs(a[2]-p['y'])>6: continue
            for sg,k in ((1,3),(-1,4)): d.line([P(a[0]+sg*a[5]*a[k],a[1]+sg*a[6]*a[k]),P(b[0]+sg*b[5]*b[k],b[1]+sg*b[6]*b[k])],fill=(255,60,0,255),width=3)
            s=i*C['ds']
            if C is T['m'] and int(s/10)!=int((s-C['ds'])/10): x,y=P(a[0],a[1]); d.ellipse((x-3,y-3,x+3,y+3),fill=(0,0,255)); d.text((x+4,y-8),f"{int(s/10)*10}·{a[2]:.1f}",font=f,fill=(0,0,200))
im.save(sys.argv[2]); print(W,H)
