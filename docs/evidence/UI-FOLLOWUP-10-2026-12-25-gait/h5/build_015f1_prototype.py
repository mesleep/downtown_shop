#!/usr/bin/env python3
"""TASK-015F-1：把架构师生图 1024×1536（3×3 九帧）切成 48×72 粗像素原型。
- 候选：architect-art/015f1-right-9frame-candidate-v1.png（原图不动）
- 行列顺序按架构师回复：row-major = Idle, 左脚接触, 左脚承重, 右脚经过, 右脚向前, 右脚接触, 右脚承重, 左脚经过, 左脚向前
- 统一缩放（idle 高 66px，脚底 y=69，idle bbox 中心 x=24）；所有帧用同一变换，保留自然抬脚/起伏，不逐帧强贴底。
- 输出：48×72 九格横排 prototype；8×9 粗像素 full sheet（col6=新右向；col2=水平镜像 prototype-mirror；其余列暂用同帧占位，待 015F-3 补全）；预览与 3 周期 GIF。
"""
import os, math
from PIL import Image
import numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..'))
ATT=os.path.join(EVID,'attachments'); ART=os.path.join(EVID,'architect-art'); OUT=os.path.join(ROOT,'art-source/pixel-v2/015f1'); os.makedirs(OUT,exist_ok=True)
CAND=os.path.join(ART,'015f1-right-9frame-candidate-v1.png')
im=Image.open(CAND).convert('RGBA'); print('candidate',im.size)
CUTX=[0,341,682,1024]; CUTY=[0,512,1024,1536]
NAMES=['idle','L-contact','L-down','R-pass','R-forward','R-contact','R-down','L-pass','L-forward']
# 1) cut + alpha cleanup (remove specks below threshold area) ; keep original resolution
cells=[]
for i in range(9):
 r,c=divmod(i,3); cell=im.crop((CUTX[c],CUTY[r],CUTX[c+1],CUTY[r+1]))
 a=np.array(cell); alpha=a[:,:,3]
 # zero alpha<8; keep (do not binarize yet)
 alpha[alpha<8]=0; a[:,:,3]=alpha; cell=Image.fromarray(a,'RGBA'); cells.append(cell)
# 2) common transform from idle bbox
def bbox(cell,th=32):
 a=np.array(cell)[:,:,3]; ys,xs=np.where(a>th); return xs.min(),ys.min(),xs.max(),ys.max()
b0=bbox(cells[0]); iw=b0[2]-b0[0]+1; ih=b0[3]-b0[1]+1
s=66.0/ih; cx0=(b0[0]+b0[2]+1)/2.0; by0=b0[3]+1.0
print('idle bbox',b0,'scale',round(s,6),'center',cx0,'bottom',by0)
def to48(cell):
 a=np.array(cell).astype(np.float32); alpha=a[:,:,3:4]/255.0
 # premultiplied high-quality resize
 pm=np.concatenate([a[:,:,:3]*alpha, a[:,:,3:4]],axis=2)
 outw=round(cell.width*s); outh=round(cell.height*s)
 pm_img=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((outw,outh),Image.Resampling.LANCZOS)
 arr=np.array(pm_img).astype(np.float32); al=arr[:,:,3:4]/255.0
 rgb=np.where(al>1e-6, arr[:,:,:3]/np.maximum(al,1e-6), 0)
 full=np.concatenate([np.clip(rgb,0,255),arr[:,:,3:4]],axis=2).astype(np.uint8)
 canvas=Image.new('RGBA',(48,72),(0,0,0,0))
 ox=round(24 - cx0*s); oy=round(69 - by0*s)
 canvas.alpha_composite(Image.fromarray(full,'RGBA'),(ox,oy))
 return canvas
def coarsen(img):
 # 2px block: premultiplied 4x4? here 2x2 area average -> 24x36 -> 2x NEAREST
 a=np.array(img).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2)
 small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((24,36),Image.Resampling.BOX)
 sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0)
 sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8)
 return Image.fromarray(sm,'RGBA').resize((48,72),Image.Resampling.NEAREST)
detail_raw=[to48(c) for c in cells]
# 旧 detailed 契约是二值 alpha（TASK-009E）；对原型 48×72 做阈值二值化，再 2px 粗化。
def binarize(img, th=96):
 a=np.array(img); al=a[:,:,3]; keep=al>=th; out=np.zeros_like(a); out[keep]=a[keep]; out[keep,3]=255; return Image.fromarray(out,'RGBA')
def clean(img):
 a=np.array(img); a[a[:,:,3]<10,3]=0; return Image.fromarray(a,'RGBA')
detail=[binarize(clean(c)) for c in detail_raw]
coarse=[]
for c in detail:
 # 2×2 block average on binary detail; premultiplied color; alpha averaged; uniform 2×2 output
 a=np.array(c).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2)
 small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((24,36),Image.Resampling.BOX)
 sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0)
 sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8)
 coarse.append(clean(Image.fromarray(sm,'RGBA').resize((48,72),Image.Resampling.NEAREST)))
# 3) nine-frame horizontal prototype (48x72 cells) + preview
for tag,arr in [('coarse',coarse),('detailed',detail)]:
 proto=Image.new('RGBA',(48*9,72),(0,0,0,0))
 for i,c in enumerate(arr): proto.alpha_composite(c,(i*48,0))
 proto.save(os.path.join(ATT,f'015f1-right-9frame-prototype-{tag}.png'))
 # x4 preview on dark background with labels
 prev=Image.new('RGBA',(48*9*4,72*4+28),(22,26,34,255)); prev.alpha_composite(proto.resize((48*9*4,72*4),Image.Resampling.NEAREST),(0,28))
 from PIL import ImageDraw,ImageFont
 d=ImageDraw.Draw(prev); f=ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',14)
 for i,n in enumerate(NAMES): d.text((i*48*4+8,6),f'{i}:{n}',font=f,fill=(255,220,120))
 prev.convert('RGB').save(os.path.join(ATT,f'015f1-right-9frame-preview-x4-{tag}.jpg'),quality=92)
# 4) full 8x9 sheet for game: col6 right=coarse; col2 mirror; others placeholder=right (prototype only)
def full_sheet(arr):
 sh=Image.new('RGBA',(384,648),(0,0,0,0))
 for col in range(8):
  for row in range(9):
   src=arr[row]
   if col==2: src=src.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
   sh.alpha_composite(src,(col*48,row*72))
 return sh
sheet=full_sheet(coarse); sheet_detail=full_sheet(detail)
sheet.save(os.path.join(OUT,'player-015f1-prototype-384x648-coarse.png')); sheet_detail.save(os.path.join(OUT,'player-015f1-prototype-384x648-detailed.png'))
# also write directly to active player sheet (temporary prototype; original is in git; backup for reference)
if '--install' in os.sys.argv:
 import shutil
 for target,sh,tag in [(os.path.join(ROOT,'assets/resources/art/coarse/characters/player/sheet.png'),sheet,'coarse'),(os.path.join(ROOT,'assets/resources/art/characters/player/sheet.png'),sheet_detail,'detailed')]:
  if not os.path.exists(os.path.join(OUT,f'player-pre-015f1-{tag}-sheet.png')): shutil.copyfile(target,os.path.join(OUT,f'player-pre-015f1-{tag}-sheet.png'))
  sh.save(target); print('installed',target)
 # staging coarse copy (TASK-009I contract) — keep pair & staging in sync for prototype
 stg=os.path.join(ROOT,'art-source/pixel-v2/coarse/characters/player/sheet.png')
 if os.path.exists(stg): shutil.copyfile(target if False else os.path.join(ROOT,'assets/resources/art/coarse/characters/player/sheet.png'),stg); print('staged',stg)
# 5) GIF: 3+ cycles (8 frames x16 fps, 3 cycles)
frames=[coarse[i] for i in range(1,9)]
for tag,arr in [('coarse',coarse),('detailed',detail)]:
 fr=[arr[i] for i in range(1,9)]; bgc=(44,58,64,255); gif=[]; gd=[]
 for rep in range(3):
  for f in fr:
   b=Image.new('RGBA',(48,72),bgc); b.alpha_composite(f); gif.append(b.convert('RGB').resize((48*4,72*4),Image.Resampling.NEAREST)); gd.append(60) # 24 frames x60ms =1.44s（GIF 10ms 粒度；4×=192×288）
 out=os.path.join(ATT,f'015f1-right-walk-loop-x3-{tag}.gif'); gif[0].save(out,save_all=True,append_images=gif[1:],duration=gd,loop=0,disposal=2,optimize=False); print('gif',out)
print('done')
