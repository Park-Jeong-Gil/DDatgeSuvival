"""원본 스프라이트(source/, 1 아트 픽셀 = 1px) -> 게임 에셋(final/, 아트 픽셀 1칸 = 4px).
사용: python build.py [source_dir] [out_dir]"""
import numpy as np, glob, random, os, sys, colorsys, json
from PIL import Image
random.seed(7); np.random.seed(7)
SRC=(sys.argv[1] if len(sys.argv)>1 else 'source').rstrip('/')+'/'
OUT=(sys.argv[2] if len(sys.argv)>2 else 'final').rstrip('/')+'/'
os.makedirs(OUT,exist_ok=True)
nat={os.path.basename(f)[:-4]:np.array(Image.open(f).convert('RGBA')) for f in sorted(glob.glob(SRC+'*.png'))}
def L(c): return 0.30*c[0]+0.59*c[1]+0.11*c[2]
def up(a,k=4): return Image.fromarray(a).resize((a.shape[1]*k,a.shape[0]*k),Image.NEAREST)
def hsv_map(a,fn,mask=None):
    op=(a[...,3]>0) if mask is None else mask
    for y,x in zip(*np.nonzero(op)):
        h,s,v=colorsys.rgb_to_hsv(*(a[y,x,:3]/255)); a[y,x,:3]=[int(c*255+0.5) for c in colorsys.hsv_to_rgb(*fn(h,s,v))]

# 1) 마젠타 배경이 번진 가장자리 픽셀 제거 (분홍 꽃은 제외)
for k,a in nat.items():
    if k=='flower_p': continue
    r,g,b=[a[...,i].astype(int) for i in range(3)]
    fringe=(a[...,3]>0)&(g<0.62*r)&(b>0.6*r)&(r>90)
    a[fringe]=0

# 2) 장애물·장식(나무·바위·땅 장식)은 처음부터 같은 선 규칙·팔레트로 생성했으므로 색을 보정하지 않는다.
#    선 규칙: 실루엣 둘레에 캐릭터만큼 진한 1칸 외곽선 + 재질당 3톤. 확대 추출 과정에서 2칸이 된 외곽선만 1칸으로 정리한다
DESIGNED=('tree_','rock_','tuft_','plant_','flower_','pebble_','clover_')
def thin_outline(a):
    op=a[...,3]>0; h,w=op.shape
    lum=(a[...,:3].astype(int)@[30,59,11])//100
    dark=op&(lum<70)
    pp=np.pad(op,1); edge=op&~(pp[:-2,1:-1]&pp[2:,1:-1]&pp[1:-1,:-2]&pp[1:-1,2:])
    out=a.copy()
    for y,x in zip(*np.nonzero(dark&~edge)):
        # 바깥 테두리 외곽선 바로 안쪽에 붙은 두 번째 외곽선 칸이면 안쪽 색으로 바꾼다
        nb=[(y+dy,x+dx) for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)) if 0<=y+dy<h and 0<=x+dx<w]
        if not any(edge[p] and dark[p] for p in nb): continue
        inner=[p for p in nb if op[p] and not dark[p]]
        if inner: out[y,x,:3]=a[inner[0]][:3]
    return out
for k in list(nat):
    if k.startswith(DESIGNED): nat[k]=thin_outline(nat[k])

# 3) 공용 녹색 램프: 둥근 나무의 녹색을 명도순 6단계로 뽑는다 (노란 연두 → 청록)
tr=nat['tree_big']; gm=(tr[...,3]>0)&(tr[...,1].astype(int)>tr[...,0].astype(int)+10)
gp=tr[gm][:,:3]
order=np.argsort([L(c) for c in gp]); q=np.array_split(gp[order],6)
RAMP=[tuple(int(v) for v in np.median(c,0)) for c in q]   # 어두움 -> 밝음
print('green ramp',RAMP)
# 풀숲 전용 램프: 땅과 같은 노란 녹색 계열에서 한 단계 짙게 (청록으로 튀지 않게)
TUFT_RAMP=[(63,106,69),(102,148,79),(139,176,88),(159,192,96),(177,206,105),(199,222,123)]   # TallGrass.ts 풀숲 색과 같은 계열 (채도 낮춤)
def to_ramp(a,lift=0,ramp=None):
    RAMP_=ramp or RAMP
    op=a[...,3]>0; ls=np.array([L(p) for p in a[op][:,:3]])
    if len(ls)==0: return
    ranks=np.searchsorted(np.sort(ls),ls)/max(1,len(ls)-1)
    idx=np.clip((ranks*len(RAMP_)).astype(int)+lift,0,len(RAMP_)-1)
    a[op,:3]=np.array([RAMP_[i] for i in idx])

# 3-1) 단순화: 캐릭터처럼 재질마다 2~3톤 + 진한 외곽선. 작은 얼룩은 다수결 필터로 큰 덩어리로 합친다
SIMPLE={
  'leaf':[(67,122,86),(118,170,92),(180,212,114)],    # 어두움 / 중간 / 밝음. 채도는 캐릭터보다 낮게
  'bark':[(110,66,40),(160,104,56)],
  'stone':[(108,122,148),(156,170,190),(204,214,224)],
  'fruit':[(196,44,48),(236,96,80)],
}
OUTLINE={'leaf':(52,94,71),'bark':(86,52,34),'stone':(84,96,122),'fruit':(150,34,40)}   # 재질의 가장 어두운 톤보다 한 단계만 어둡게 (검정에 가까운 외곽선은 튐)
def material(p, allowed):
    r,g,b=[int(v) for v in p[:3]]
    h,s_,v=colorsys.rgb_to_hsv(r/255,g/255,b/255)
    if 'fruit' in allowed and (h<0.025 or h>0.94) and s_>0.5: return 'fruit'
    if 'stone' in allowed and (s_<0.2 or 0.5<=h<0.8): return 'stone'
    if 'bark' in allowed and (h<0.12 or h>0.9): return 'bark'
    if 'leaf' in allowed: return 'leaf'
    return allowed[0]
def simplify(a, allowed, passes=3):
    h,w=a.shape[:2]; op=a[...,3]>0
    mat=np.full((h,w),'',dtype=object)
    for y,x in zip(*np.nonzero(op)): mat[y,x]=material(a[y,x],allowed)
    tone=np.full((h,w),-1)
    for m,ramp in SIMPLE.items():
        mm=(mat==m)
        if not mm.any(): continue
        ls=np.array([L(p) for p in a[mm][:,:3]])
        n=len(ramp)
        qs=np.quantile(ls,[0.3,0.72][:n-1] if n==3 else [0.5])
        tone[mm]=np.searchsorted(qs,ls)
    # 다수결 필터: 같은 재질 안에서 3x3 최빈 톤
    for _ in range(passes):
        nt=tone.copy()
        for y,x in zip(*np.nonzero(op)):
            m=mat[y,x]; votes={}
            for dy in (-1,0,1):
                for dx in (-1,0,1):
                    yy,xx=y+dy,x+dx
                    if 0<=yy<h and 0<=xx<w and mat[yy,xx]==m: votes[tone[yy,xx]]=votes.get(tone[yy,xx],0)+1
            nt[y,x]=max(votes,key=lambda k:(votes[k],k==tone[y,x]))
        tone=nt
    out=a.copy()
    for y,x in zip(*np.nonzero(op)): out[y,x,:3]=SIMPLE[mat[y,x]][tone[y,x]]
    # 외곽선: 실루엣 가장자리 1칸
    p=np.pad(op,1)
    edge=op&~(p[:-2,1:-1]&p[2:,1:-1]&p[1:-1,:-2]&p[1:-1,2:])
    # 선택적 외곽선: 빛을 받는 위쪽 가장자리는 재질의 어두운 톤으로만, 옆·아래쪽만 외곽선 색
    for y,x in zip(*np.nonzero(edge)):
        m=mat[y,x]
        lit_top = (y==0 or not op[y-1,x])
        out[y,x,:3]=SIMPLE[m][0] if lit_top else OUTLINE[m]
    return out
# 나무(tree_big·tree_fruit)와 바위는 레퍼런스 그림체(GBA 시대 RPG 필드)로 처음부터 생성했으므로
# 필터로 단순화하지 않는다 (필터 단순화는 위장 무늬 같은 얼룩을 만든다)
# 바위·땅 장식도 같은 이유로 필터 단순화를 쓰지 않는다 (simplify는 참고용으로 남겨 둔다)

# 4) 풀숲 풀포기·풀잎 띠: 이전 원본을 새 녹색 램프로 다시 칠한다 (한 단계 어둡게 = 땅보다 짙은 풀)
for k in ['front']:
    a=nat[k]; op=a[...,3]>0
    to_ramp(a,ramp=TUFT_RAMP)
fr=nat['front'][:-1,2:-2]; fr=np.concatenate([fr,fr[:,::-1]],1)
solid=next(y for y in range(fr.shape[0]) if (fr[y,:,3]>0).all()); FRH=fr.shape[0]
variants=[]
for rows in range(5,FRH+1):
    if rows>solid+1: v=np.concatenate([fr[:solid+1], fr[FRH-(rows-solid-1):]],0)
    else:
        a_=(rows+1)//2; b_=rows-a_; v=np.concatenate([fr[:a_], fr[solid+1-b_:solid+1]],0)
    f=np.zeros((FRH,fr.shape[1],4),np.uint8); f[FRH-rows:]=v; variants.append(f)
up(np.concatenate(variants,0)).save(OUT+'tallgrass_front.png')
TW,TH=16,14
def framed(t,W=TW,H=TH):
    f=np.zeros((H,W,4),np.uint8); h,w=t.shape[:2]; x=(W-w)//2; f[H-h:,x:x+w]=t; return f

# 5) 나무·바위
for k in ['tree_big','tree_fruit','rock_pile','rock_wide','rock_tall','rock_pair']:
    up(nat[k]).save(OUT+k+'.png')

# 6) 땅 타일: 이음새 없는 노이즈 얼룩(가로로 긴 붓자국) + 풀결 + 빛 반점. 256×256 아트 픽셀
T=256
GROUND=[(151,195,116),(157,200,119),(162,205,123),(174,212,131)]   # 채도를 캐릭터보다 낮춘 부드러운 연두 (밝기는 유지)
def tile_noise(nx,ny,seed):
    rng=np.random.default_rng(seed); g=rng.random((ny,nx))
    ys=np.arange(T)/T*ny; xs=np.arange(T)/T*nx
    y0=np.floor(ys).astype(int); x0=np.floor(xs).astype(int); fy=ys-y0; fx=xs-x0
    fy=fy*fy*(3-2*fy); fx=fx*fx*(3-2*fx)
    a=g[y0%ny][:,x0%nx]; b=g[y0%ny][:,(x0+1)%nx]; c=g[(y0+1)%ny][:,x0%nx]; d=g[(y0+1)%ny][:,(x0+1)%nx]
    top=a+(b-a)*fx[None]; bot=c+(d-c)*fx[None]
    return top+(bot-top)*fy[:,None]
n=0.55*tile_noise(6,12,1)+0.25*tile_noise(12,24,2)+0.08*tile_noise(32,64,3)+0.12*tile_noise(128,64,4)  # 마지막 항: 경계를 풀결처럼 거칠게 (세로로 긴 결)
n=(n-n.min())/(n.max()-n.min())
g=np.zeros((T,T,4),np.uint8); g[...,3]=255
tone=np.where(n<0.30,0,np.where(n<0.66,1,2))
for i in range(3): g[tone==i,:3]=GROUND[i]
# 풀결: 작은 풀잎 스프라이트를 어두운 톤으로 흩뿌림 (wrap)
blades=[nat[f'blade_{i}'] for i in range(6)]
def stamp(d,x,y,col=None):
    h,w=d.shape[:2]
    for j in range(h):
        for i in range(w):
            if d[j,i,3]:
                c=col if col is not None else d[j,i,:3]
                g[(y+j)%T,(x+i)%T,:3]=c
rng=random.Random(11)
for _ in range(36):
    d=blades[rng.randrange(6)]; x,y=rng.randrange(T),rng.randrange(T)
    col=(139,182,109)
    m=d.copy(); stamp(m,x,y,col)
for _ in range(0):     # 빛 반점 (단순화로 사용 안 함) (2px 가로 점)
    x,y=rng.randrange(T),rng.randrange(T); g[y,x,:3]=GROUND[3]; g[y,(x+1)%T,:3]=GROUND[3]
up(g).save(OUT+'ground.png')

# 7) 땅 장식(풀포기·꽃·조약돌 등)은 화면을 어지럽혀서 쓰지 않는다

# 8) 나무·바위 그림자 메타 (크기만; 그림은 게임에서 아트 픽셀 타원으로 그린다)
print('front',fr.shape[1],FRH,'tips',solid+1,'variants',len(variants))
