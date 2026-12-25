#!/usr/bin/env python3
"""TASK-015F-2 — 三新方向候选切帧：south(正面↓→col0), north(背面↑→col4), southeast(右下↘→col7)。
沿用 v3 的统一变换：每方向以 idle bbox 高→66px、idle bbox 中心 x→24、全9帧最大底边→69；
统一 crop/resize（不逐帧移动角色）；premultiplied LANCZOS 48×72 → 二值 alpha → 2×2粗化。"""
import os,sys,json,shutil
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); ATT=os.path.join(EVID,'attachments'); AS=os.path.join(ROOT,'art-source/pixel-v2/015f2'); os.makedirs(AS,exist_ok=True)
CAND=os.path.join(EVID,'architect-art'); RIGHT_DETAIL=os.path.join(ROOT,'art-source/pixel-v2/015f1/player-015f1-v3-384x648-detailed.png')
CUTX=[0,341,683,1024]; CUTY=[0,512,1024,1536]
DIRS={'south':{'file':'015f2-south-candidate-v1.png','col':0,'label':'正面 ↓ (col0)'},'north':{'file':'015f2-north-candidate-v1.png','col':4,'label':'背面 ↑ (col4)'},'southeast':{'file':'015f2-southeast-candidate-v1.png','col':7,'label':'右下斜向 ↘ (col7)'}}
FONT='/System/Library/Fonts/Hiragino Sans GB.ttc'; F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'

def load_raw_cells(file):
 im=Image.open(os.path.join(CAND,file)).convert('RGBA'); out=[]
 for r in range(3):
  for c in range(3):
   out.append(im.crop((CUTX[c],CUTY[r],CUTX[c+1],CUTY[r+1])))
 return out

def bbox_alpha(im,th=128):
 a=np.array(im); m=a[:,:,3]>th; ys,xs=np.where(m); return xs.min(),ys.min(),xs.max(),ys.max()

def premult(im):
 a=np.array(im).astype(np.float32); al=a[:,:,3:4]/255.0; a[:,:,:3]*=al; a[:,:,3:4]=np.clip(a[:,:,3:4],0,255); return Image.fromarray(np.clip(a+0.5,0,255).astype(np.uint8),'RGBA')

def transform_dir(name,th=112,scale_mode='idle66'):
 cells=load_raw_cells(DIRS[name]['file']); idle=cells[0]; ix0,iy0,ix1,iy1=bbox_alpha(idle); iw=ix1-ix0+1; ih=iy1-iy0+1; icx=(ix0+ix1+1)/2.0
 # 全9帧最大底边（alpha>128）
 mb=max(bbox_alpha(c)[3] for c in cells)
 s=66.0/ih
 # source crop→target: x=24 at icx; y=69 at mb+1 (pixel bottom)
 half_w=24.0/s; full_h=72.0/s
 x0=icx-half_w; x1=icx+half_w; y1=mb+1.0; y0=y1-full_h
 # 统一向上校正 2px 目标（全方向同一常量，不逐帧）：使全9帧最大鞋底底边落在 y=69（24h v1/v3 基准）；idle 高度仍66
 y0 += 2.0/s; y1 += 2.0/s
 out=[]
 for c in cells:
  pm=premult(c).resize((48,72),Image.Resampling.LANCZOS,box=(x0,y0,x1,y1))
  a=np.array(pm); al=a[:,:,3]; keep=al>=th; res=np.zeros_like(a); res[keep]=a[keep]; res[keep,3]=255
  # clean very low alpha if not kept
  out.append(Image.fromarray(res,'RGBA'))
 meta={'name':name,'file':DIRS[name]['file'],'col':DIRS[name]['col'],'idle_bbox':[int(ix0),int(iy0),int(ix1),int(iy1)],'idle_w':int(iw),'idle_h':int(ih),'idle_cx':round(icx,2),'max_bottom':int(mb),'scale':round(s,6),'crop_src':[round(x0,2),round(y0,2),round(x1,2),round(y1,2)],'alpha_th':th,'cells':[]}
 for i,c in enumerate(out):
  a=np.array(c); m=a[:,:,3]>0; ys,xs=np.where(m); meta['cells'].append({'row':i,'bbox':[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())],'bottom':int(ys.max()),'center_x':round((xs.min()+xs.max()+1)/2,1)})
 return out,meta

def coarse_from_detail(img):
 a=np.array(img).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2)
 small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((192,324),Image.Resampling.BOX)
 sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0)
 sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8)
 return Image.fromarray(sm,'RGBA').resize((384,648),Image.Resampling.NEAREST)

def build_sheets(allcells):
 # right detailed v3 sheet as base for placeholders/right; overwrite 3 dirs
 base=Image.open(RIGHT_DETAIL).convert('RGBA'); full=base.copy()
 for name,info in DIRS.items():
  for r in range(9): full.paste(allcells[name][r],(DIRS[name]['col']*48,r*72))
 full.save(os.path.join(AS,'player-015f2-4dir-384x648-detailed.png'))
 coarse=coarse_from_detail(full); coarse.save(os.path.join(AS,'player-015f2-4dir-384x648-coarse.png'))
 return full,coarse

def previews(allcells,full,coarse):
 f=ImageFont.truetype(F_TITLE,20)
 # per direction 9-frame strip ×4
 for name in ['south','north','southeast']:
  for nm,cells in [('detailed',allcells[name])]:
   sh=Image.new('RGBA',(432,72),(0,0,0,0))
   for i,c in enumerate(cells): sh.alpha_composite(c,(i*48,0))
   sh.save(os.path.join(ATT,f'015f2-{name}-right-9frame-{nm}.png'))
   big=Image.new('RGBA',(432*4,72*4+30),(20,26,34,255)); big.alpha_composite(sh.resize((432*4,72*4),Image.Resampling.NEAREST),(0,30)); dr=ImageDraw.Draw(big); ff=ImageFont.truetype(FONT,18)
   for i,nm2 in enumerate(['0 Idle','1 左脚接触','2 左脚承重','3 右脚经过','4 右脚向前','5 右脚接触','6 右脚承重','7 左脚经过','8 左脚向前']): dr.text((i*48*4+4,4),nm2,font=ff,fill=(255,220,120))
   big.convert('RGB').save(os.path.join(ATT,f'015f2-{name}-preview-x4.jpg'),quality=94)
 # right v3 preview copy? (existing in followup10)
 # full 4-dir contact sheet: 4 cols ×9 rows zoom x5 with column labels
 cols=[('south',0,'正面 ↓'),('north',4,'背面 ↑'),('right',6,'右向 → (v3 已通过)'),('southeast',7,'右下斜向 ↘')]
 Z=5; CW,CH=48*Z,72*Z; out=Image.new('RGBA',(4*CW+40,9*CH+50),(20,26,34,255)); dr=ImageDraw.Draw(out); ff=ImageFont.truetype(F_TITLE,18)
 for ci,(name,col,label) in enumerate(cols):
  for r in range(9):
   cell=full.crop((col*48,r*72,(col+1)*48,(r+1)*72)).resize((CW,CH),Image.Resampling.NEAREST); out.alpha_composite(cell,(ci*(CW+10)+10,44+r*CH))
  dr.text((ci*(CW+10)+12,12),label,font=ff,fill=(255,220,120))
 out.convert('RGB').save(os.path.join(ATT,'015f2-4dir-contact-sheet-x5.jpg'),quality=93)
 # coarse 4dir GIF 3 cycles×8 frames×60ms each dir
 for ci,(name,col,label) in enumerate(cols):
  gif=[]; gd=[]; bg=(20,26,34)
  for _ in range(3):
   for r in range(1,9):
    b=Image.new('RGBA',(48,72),bg); b.alpha_composite(coarse.crop((col*48,r*72,(col+1)*48,(r+1)*72))); gif.append(b.convert('RGB').resize((192,288),Image.Resampling.NEAREST)); gd.append(60)
  gif[0].save(os.path.join(ATT,f'015f2-{name}-walk-loop-x3-coarse.gif'),save_all=True,append_images=gif[1:],duration=gd,loop=0,optimize=False)

if __name__=='__main__':
 allcells={}; metas={}
 for name in DIRS: allcells[name],metas[name]=transform_dir(name)
 full,coarse=build_sheets(allcells); previews(allcells,full,coarse)
 json.dump(metas,open(os.path.join(EVID,'h5','015f2-art-transform.json'),'w'),ensure_ascii=False,indent=1)
 print(json.dumps({k:{x:v[x] for x in ['idle_bbox','idle_cx','max_bottom','scale','crop_src']} for k,v in metas.items()},ensure_ascii=False,indent=1))
 for name in DIRS: print(name,[c['bottom'] for c in metas[name]['cells']],[c['center_x'] for c in metas[name]['cells']])
