"""AI pixel-art sheet -> native-resolution sprites (1 art pixel = 1 px).
usage: extract.py sheet.png outdir prefix [minArea]"""
import sys, os, json, numpy as np
from PIL import Image
from collections import Counter

def bg_mask(a):
    r,g,b=[a[...,i].astype(int) for i in range(3)]
    return (r-g>90)&(b-g>90)

def components(mask):
    h,w=mask.shape; lab=np.zeros((h,w),int); n=0; boxes=[]
    for y0 in range(h):
        for x0 in np.nonzero(mask[y0] & (lab[y0]==0))[0]:
            n+=1; stack=[(y0,x0)]; lab[y0,x0]=n; ys=[];xs=[]
            while stack:
                y,x=stack.pop(); ys.append(y); xs.append(x)
                for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
                    yy,xx=y+dy,x+dx
                    if 0<=yy<h and 0<=xx<w and mask[yy,xx] and lab[yy,xx]==0:
                        lab[yy,xx]=n; stack.append((yy,xx))
            boxes.append((len(ys),min(xs),min(ys),max(xs)+1,max(ys)+1))
    return boxes

def outline_pitch(a,m):
    lum=a[...,:3].astype(int)@[30,59,11]//100
    dark=(lum<75)&m
    runs=[]
    for arr,mm in ((dark,m),(dark.T,m.T)):
        for row,mr in zip(arr,mm):
            x=0;n=len(row)
            while x<n:
                if row[x]:
                    s=x
                    while x<n and row[x]: x+=1
                    if s>0 and x<n and mr[s-1] and mr[x]: runs.append(x-s)  # interior thin lines
                    elif (s==0 or not mr[s-1]) and x<n and mr[x]: runs.append(x-s)  # outer outline
                else: x+=1
    runs=[r for r in runs if r>=5]
    c=Counter(runs)
    # mode-ish: smallest frequent run
    return float(np.median(runs)) if runs else 16.0, c.most_common(5)

def phase(prof,p):
    pos=np.arange(len(prof))+0.5
    z=(prof*np.exp(2j*np.pi*pos/p)).sum()
    return (np.angle(z)/(2*np.pi)*p)%p

def refine_pitch(a,p0,axis):
    d=np.abs(np.diff(a[...,:3].astype(int),axis=axis)).sum(-1)
    prof=((d>60).sum(0) if axis==1 else (d>60).sum(1)).astype(float)
    pos=np.arange(len(prof))+0.5
    best=(0,p0)
    for p in np.arange(p0*0.85,p0*1.15,0.05):
        s=abs((prof*np.exp(2j*np.pi*pos/p)).sum())
        if s>best[0]: best=(s,p)
    p=best[1]
    # boundary at phase: edges occur at pos where pos*2pi/p == angle -> boundary offset
    return p, phase(prof,p)

def sample(a,m,px,ox,py,oy):
    h,w=m.shape
    xs=np.arange(ox-px,w,px); ys=np.arange(oy-py,h,py)
    out=np.zeros((len(ys)-1,len(xs)-1,4),np.uint8)
    for j in range(len(ys)-1):
        for i in range(len(xs)-1):
            x0,x1=xs[i],xs[i+1]; y0,y1=ys[j],ys[j+1]
            cx0=int(max(0,x0+0.25*px)); cx1=int(min(w,x1-0.25*px)); cy0=int(max(0,y0+0.25*py)); cy1=int(min(h,y1-0.25*py))
            if cx1<=cx0 or cy1<=cy0: continue
            cm=m[cy0:cy1,cx0:cx1]
            if cm.mean()<0.5: continue
            cols=a[cy0:cy1,cx0:cx1,:3][cm]
            out[j,i,:3]=np.median(cols,0).astype(np.uint8); out[j,i,3]=255
    # trim
    al=out[...,3]>0
    ys_,xs_=np.nonzero(al)
    return out[ys_.min():ys_.max()+1, xs_.min():xs_.max()+1]

def quantize(img,ncol):
    rgb=Image.fromarray(img[...,:3]); al=img[...,3]
    q=rgb.quantize(colors=ncol,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).convert('RGB')
    out=np.dstack([np.array(q),al]); out[al==0]=0
    return out

if __name__=='__main__':
    sheet,outdir,prefix=sys.argv[1:4]; minArea=int(sys.argv[4]) if len(sys.argv)>4 else 3000
    os.makedirs(outdir,exist_ok=True)
    a=np.array(Image.open(sheet).convert('RGB'))
    m=~bg_mask(a)
    # close small gaps: dilate mask for component labeling via downsample
    boxes=[b for b in components(m[::4,::4]) if b[0]*16>=minArea]
    boxes.sort(key=lambda b:(round(b[2]/60),b[1]))
    info=[]
    for k,(area,x0,y0,x1,y1) in enumerate(boxes):
        X0,Y0,X1,Y1=max(0,x0*4-8),max(0,y0*4-8),min(a.shape[1],x1*4+8),min(a.shape[0],y1*4+8)
        sa=a[Y0:Y1,X0:X1]; sm=m[Y0:Y1,X0:X1]
        p0,hist=outline_pitch(sa,sm)
        px,ox=refine_pitch(sa,p0,1); py,oy=refine_pitch(sa,p0,0)
        nat=sample(sa,sm,px,ox,py,oy)
        name=f'{prefix}_{k}'
        Image.fromarray(nat).save(f'{outdir}/{name}.png')
        info.append((name,round(p0,1),round(px,2),round(py,2),nat.shape[1],nat.shape[0]))
        print(name,'outline~%.1f'%p0,hist,'pitch %.2f/%.2f'%(px,py),'native %dx%d'%(nat.shape[1],nat.shape[0]))
