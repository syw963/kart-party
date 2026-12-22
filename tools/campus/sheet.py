import sys
from PIL import Image
out=sys.argv[1]; cols=int(sys.argv[2]); f=sys.argv[3:]; ims=[Image.open(q).convert('RGB') for q in f]; w,h=ims[0].size; k=min(1,1900/cols/w); w2,h2=int(w*k),int(h*k)
im=Image.new('RGB',(w2*cols,h2*((len(f)+cols-1)//cols)))
for i,q in enumerate(ims): im.paste(q.resize((w2,h2)),((i%cols)*w2,(i//cols)*h2))
im.save(out,quality=85)
