#!/usr/bin/env python3
"""TASK-015F-3 左上(col3)/右上(col5) 背面3/4候选切帧。
网格修正（原图像素）：up_left col1 −4, col2 +2, col3 0；up_right col1 −2, col2 +1, col3 0；Y 0。
沿用统一归一化：idle bbox高→66、idle中心x→24、全9帧max底→69、共同上移2px、α112 二值、2px粗化。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); AS=os.path.join(ROOT,'art-source/pixel-v2/015f3'); CAND=os.path.join(EVID,'architect-art'); ATT=os.path.join(EVID,'attachments'); os.makedirs(AS,exist_ok=True)
CUTX=[0,341,683,1024]; CUTY=[0,512,1024,1536]
CFG={'up_left':{'file':'015f2-up-left-candidate-v1.png','col':3,'dx':[-4,2,0]},'up_right':{'file':'015f2-up-right-candidate-v1.png','col':5,'dx':[-2,1,0]}}
def load(name):
 c=CFG[name]; im=Image.open(os.path.join(CAND,c['file'])).convert('RGBA'); out=[]
 for r in range(3):
  for col in range(3):
   base=im.crop((CUTX[col],CUTY[r],CUTX[col+1],CUTY[r+1])); canvas=Image.new('RGBA',base.size,(0,0,0,0)); canvas.alpha_composite(base,(c['dx'][col],0)); out.append(canvas)
 return out
def bbox(cell,th=128):
 a=np.array(cell); m=a[:,:,3]>th; ys,xs=np.where(m); return int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())
def transform(name,th=112):
 cells=load(name); idle=cells[0]; ix0,iy0,ix1,iy1=bbox(idle); iw=ix1-ix0+1; ih=iy1-iy0+1; icx=(ix0+ix1+1)/2.0; mb=max(bbox(c)[3] for c in cells); s=66.0/ih; hw=24.0/s; fh=72.0/s
 x0=icx-hw; x1=icx+hw; y1=mb+1.0; y0=y1-fh; y0+=2.0/s; y1+=2.0/s
 out=[]
 for c in cells:
  a=np.array(c).astype(np.float32); al=a[:,:,3:4]/255.0; a[:,:,:3]*=al; pm=Image.fromarray(np.clip(a+0.5,0,255).astype(np.uint8),'RGBA').resize((48,72),Image.Resampling.LANCZOS,box=(x0,y0,x1,y1)); q=np.array(pm); keep=q[:,:,3]>=th; res=np.zeros_like(q); res[keep]=q[keep]; res[keep,3]=255; out.append(Image.fromarray(res,'RGBA'))
 meta={'name':name,'file':CFG[name]['file'],'col':CFG[name]['col'],'dx':CFG[name]['dx'],'idle_bbox_src':[ix0,iy0,ix1,iy1],'idle_h':ih,'idle_cx':round(icx,2),'max_bottom':mb,'scale':round(s,6),'crop_src':[round(x0,2),round(y0,2),round(x1,2),round(y1,2)],'cells':[]}
 for i,c in enumerate(out):
  a=np.array(c); m=a[:,:,3]>0; ys,xs=np.where(m); meta['cells'].append({'row':i,'bbox':[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())],'bottom':int(ys.max()),'top':int(ys.min()),'center_x':round((xs.min()+xs.max()+1)/2,1),'h':int(ys.max()-ys.min()+1)})
 return out,meta
def save_strip(name,cells):
 sh=Image.new('RGBA',(432,72),(0,0,0,0))
 for i,c in enumerate(cells): sh.alpha_composite(c,(i*48,0))
 sh.save(os.path.join(ATT,f'015f3-{name}-9frame-detailed.png'))
 big=Image.new('RGBA',(432*4,72*4+28),(20,26,34,255)); big.alpha_composite(sh.resize((432*4,72*4),Image.Resampling.NEAREST),(0,28)); big.convert('RGB').save(os.path.join(ATT,f'015f3-{name}-preview-x4.jpg'),quality=94)
if __name__=='__main__':
 metas={}
 for name in CFG:
  cells,meta=transform(name); metas[name]=meta; save_strip(name,cells)
  print(name,'idle',meta['idle_bbox_src'],'h',meta['idle_h'],'mb',meta['max_bottom'],'scale',meta['scale'])
  print(' tops',[c['top'] for c in meta['cells']],'bottoms',[c['bottom'] for c in meta['cells']],'cx',[c['center_x'] for c in meta['cells']])
 json.dump(metas,open(os.path.join(HERE,'015f3-updiag-transform.json'),'w'),ensure_ascii=False,indent=1)
