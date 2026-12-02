import sys; sys.path.insert(0,'/Users/jeong-gil/Desktop/Projects/Girgir/ddatgeSurvival/docs/environment')
import numpy as np
from PIL import Image
from extract import bg_mask, components
def transitions(a,m,axis):
    A=a.astype(int)
    d=np.abs(np.diff(A,axis=axis)).sum(-1)>45
    mm=(m[:, :-1]|m[:,1:]) if axis==1 else (m[:-1]|m[1:])
    pos=np.nonzero(d&mm)
    return (pos[1] if axis==1 else pos[0])+1.0
def fit(t,lo=8,hi=34):
    best=[]
    for p in np.arange(lo,hi,0.1):
        ph=np.angle(np.exp(2j*np.pi*t/p).mean())*p/(2*np.pi)
        r=((t-ph)%p); r=np.minimum(r,p-r)
        score=(r<=max(1.5,p*0.08)).mean()
        best.append((score,p,ph%p))
    top=max(b[0] for b in best)
    cand=[b for b in best if b[0]>=top-0.02]
    return max(cand,key=lambda b:b[1])
def grid_sample(a,m,px,ox,py,oy):
    h,w=m.shape
    xs=np.arange(ox-px*np.ceil(ox/px),w+px,px); ys=np.arange(oy-py*np.ceil(oy/py),h+py,py)
    out=np.zeros((len(ys)-1,len(xs)-1,4),np.uint8)
    for j in range(len(ys)-1):
        for i in range(len(xs)-1):
            x0,x1=xs[i],xs[i+1]; y0,y1=ys[j],ys[j+1]
            cx0,cx1=int(max(0,x0+0.3*px)),int(min(w,x1-0.3*px)); cy0,cy1=int(max(0,y0+0.3*py)),int(min(h,y1-0.3*py))
            if cx1<=cx0 or cy1<=cy0: continue
            cm=m[cy0:cy1,cx0:cx1]
            if cm.mean()<0.5: continue
            out[j,i,:3]=np.median(a[cy0:cy1,cx0:cx1][cm],0); out[j,i,3]=255
    ys_,xs_=np.nonzero(out[...,3]); return out[ys_.min():ys_.max()+1,xs_.min():xs_.max()+1]
