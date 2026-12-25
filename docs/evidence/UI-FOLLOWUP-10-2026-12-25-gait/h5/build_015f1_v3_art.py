#!/usr/bin/env python3
"""TASK-015F-1 v3 — 局部九帧美术修正（在 v1 架构师候选 detailed 基础上做像素级局部改动）。
输入：v1 detailed 384×648（col6 右向）；输出：v3 detailed/coarse 单方向 9 帧 & 全图集，以及放大预览。
编辑只动指定区域的像素（脚/腿/上身），不重画角色、不改锚点比例。"""
import os,sys,json,shutil
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..'))
BASE=os.path.join(ROOT,'art-source/pixel-v2/015f1/player-015f1-prototype-384x648-detailed.png')
OUTDIR=os.path.join(ROOT,'art-source/pixel-v2/015f1'); ATT=os.path.join(EVID,'attachments')

def load_cells(path=BASE):
 im=Image.open(path).convert('RGBA'); return [np.array(im.crop((6*48,r*72,7*48,(r+1)*72))).copy() for r in range(9)]
def shift_all(c,dx):
 out=np.zeros_like(c)
 if dx>0: out[:,dx:]=c[:,:48-dx]
 elif dx<0: out[:,:48+dx]=c[:,-dx:]
 else: out[:]=c
 return out
def move_region(c,x0,x1,y0,y1,dx,dy=0,clear=True):
 """把 [x0,x1)×[y0,y1) 的非透明像素移动 (dx,dy)。先整体取出再清空源区，然后按原 alpha 覆盖目标。"""
 out=c.copy(); sub=c[y0:y1,x0:x1].copy()
 if clear: out[y0:y1,x0:x1]=0
 ys,xs=np.where(sub[:,:,3]>0)
 for y,x in zip(ys,xs):
  yy=y+y0+dy; xx=x+x0+dx
  if 0<=yy<out.shape[0] and 0<=xx<out.shape[1]: out[yy,xx]=sub[y,x]
 return out
def paste_region(c,src,x0,x1,y0,y1,dx,dy=0):
 """把 src 矩形内非透明像素复制到 c 的目标位置（不清理目标；目标已有则覆盖）。"""
 out=c.copy(); sub=src[y0:y1,x0:x1]
 ys,xs=np.where(sub[:,:,3]>0)
 for y,x in zip(ys,xs):
  yy=y+y0+dy; xx=x+x0+dx
  if 0<=yy<out.shape[0] and 0<=xx<out.shape[1]: out[yy,xx]=sub[y,x]
 return out
def clear_rect(c,x0,x1,y0,y1): out=c.copy(); out[y0:y1,x0:x1]=0; return out

def make_v3():
 cs=load_cells(); n=[c.copy() for c in cs]; log={}
 # row2: 整个 +1px right → 左脚支撑中心 24.5→25.5（保留承重参考动作）
 n[2]=shift_all(cs[2],1); log['row2']='whole +1px right (left support 24.5→25.5)'
 # row3: 整个 -1px → 左脚支撑 22.5→21.5；再从 row2 后腿复制一个抬起的摆动脚(后侧)，提高辨识度
 r3=shift_all(cs[3],-1)
 r3=paste_region(r3,n[2],10,19,57,67,-2,1)  # source row2 (shifted) left-side back leg/boot → behind support boot
 # 鞋底右缘收1个 detailed 列（coarse 鞋底轮廓中心 22.5→21.5；只收鞋底，不改比例/其它轮廓）
 r3[68:70,28,3]=0; r3[68:70,28,:3]=0
 n[3]=r3; log['row3']='whole -1px; paste raised swing boot from row2 left cluster dx=-2,dy=+1; trim sole right edge detail x28 (contact 22.5→21.5)'
 # row4: 整个 +1px → 左脚支撑 16.5→17.5；右摆腿整体下移2px，降低抬脚幅度
 r4=shift_all(cs[4],1); old=r4.copy()
 # 右摆腿 cluster: x>=25, y>=56；向下2px；清空后把 row55 的右段补到 y56..57（保持髋部连接）
 r4=move_region(r4,25,48,56,72,0,2)
 for yy in (56,57):
  for x in range(25,48):
   if old[55,x,3]>0: r4[yy,x]=old[55,x]
 n[4]=r4; log['row4']='whole +1px; swing leg (x>=25,y>=56) down 2px, fill hip rows56-57 from row55'
 # row6: 整个 -1px → 右脚支撑 26.5→25.5；上身（含头/双臂）整体下移2px形成承重下降；手臂随之下摆更连续
 r6=cs[6].copy(); old=r6.copy()
 up=old[:57].copy(); out=r6.copy(); out[:59]=0; out[2:59]=up; out[59:]=old[59:]
 # 鞋底右缘收1个 detailed 列（coarse 鞋底轮廓中心 26.5→25.5；只收鞋底）
 out[68:70,32,3]=0; out[68:70,32,:3]=0
 n[6]=out; log['row6']='upper body rows0..56 down 2px (top 4 = row2; head/arms drop); no horizontal shift; trim sole right edge detail x32 (contact 26.5→25.5)'
 # row7: 整个 +1px → 右脚支撑 20.5→21.5；从 row6 后腿复制抬起摆动脚，与 row3 对称
 r7=shift_all(cs[7],1)
 r7=paste_region(r7,shift_all(cs[6],-1),10,19,57,66,-2,1)  # source row6 (shifted, before body drop): back leg → behind
 n[7]=r7; log['row7']='whole +1px; paste raised swing boot from row6 left cluster at dx=-2,dy=+1'
 # row8: 重点 — 支撑脚(后/左脚 cluster x<=20,y>=61)右移3px → 14.5→17.5；前摆左脚整体下移1px做落地前过渡
 r8=cs[8].copy(); r8=move_region(r8,0,20,61,72,3,0)
 n[8]=r8; log['row8']='support boot (x<=19,y>=61) +3px right (14.5→17.5); swing leg stays just above ground (no y68 contact); landing pre-transition via wider support + row1 contact'
 # row1: 后脚(右) cluster x<=21,y>=58 左移2px → 离地 15.5→13.5；前脚接触保持 29.5
 r1=move_region(cs[1].copy(),0,22,58,72,-2,0); n[1]=r1; log['row1']='back leg cluster x<=21,y>=58 left 2px (toe-off 15.5→13.5); front contact unchanged'
 # row5: 后脚(左) cluster x<=21,y>=57 左移1px → 离地 14.5→13.5；前右脚接触保持 29.5
 r5=move_region(cs[5].copy(),0,22,57,72,-1,0)
 # 后脚鞋底右缘收1列（coarse 轮廓中心 14.5→13.5）
 r5[68:70,16,3]=0; r5[68:70,16,:3]=0
 n[5]=r5; log['row5']='back leg cluster x<=21,y>=57 left 1px + trim sole right detail x16 (toe-off 14.5→13.5); front contact unchanged'
 log['row0']='unchanged'; log['row2_note']='row2 whole +1; used as reference'
 return n,log

def full_sheet(arr):
 sh=Image.new('RGBA',(384,648),(0,0,0,0))
 for col in range(8):
  for row in range(9):
   src=Image.fromarray(arr[row],'RGBA')
   if col==2: src=src.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
   sh.alpha_composite(src,(col*48,row*72))
 return sh

def coarse_from_detail(img):
 a=np.array(img).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2)
 small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((192,324),Image.Resampling.BOX)
 sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0)
 sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8)
 return Image.fromarray(sm,'RGBA').resize((384,648),Image.Resampling.NEAREST)

def previews(coarse9, detailed9, tag='015f1-v3'):
 # 9 帧横排 432×72 + ×4 预览
 for nm,arr in [('coarse',coarse9),('detailed',detailed9)]:
  sh=Image.new('RGBA',(432,72),(0,0,0,0))
  for i in range(9): sh.alpha_composite(Image.fromarray(arr[i],'RGBA'),(i*48,0))
  sh.save(os.path.join(ATT,f'{tag}-right-9frame-prototype-{nm}.png'))
  big=Image.new('RGBA',(432*4,72*4+30),(20,26,34,255)); big.alpha_composite(sh.resize((432*4,72*4),Image.Resampling.NEAREST),(0,30)); dr=ImageDraw.Draw(big); f=ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',18)
  names=['0 Idle','1 L-contact','2 L-down','3 R-pass','4 R-forward','5 R-contact','6 R-down','7 L-pass','8 L-forward']
  for i,nm2 in enumerate(names): dr.text((i*48*4+4,4),nm2,font=f,fill=(255,220,120))
  big.convert('RGB').save(os.path.join(ATT,f'{tag}-right-9frame-preview-x4-{nm}.jpg'),quality=94)
 # GIF 24 frames ×60ms =1.44s (coarse)
 bgc=tuple(Image.open(os.path.join(ATT,'015f1-right-9frame-preview-x4-coarse.jpg')).getpixel((2,2))[:3]) if False else (20,26,34)
 for nm,arr in [('coarse',coarse9),('detailed',detailed9)]:
  gif=[]; gd=[]
  for _ in range(3):
   for r in range(1,9):
    b=Image.new('RGBA',(48,72),bgc); b.alpha_composite(Image.fromarray(arr[r],'RGBA')); gif.append(b.convert('RGB').resize((192,288),Image.Resampling.NEAREST)); gd.append(60)
  gif[0].save(os.path.join(ATT,f'{tag}-right-walk-loop-x3-{nm}.gif'),save_all=True,append_images=gif[1:],duration=gd,loop=0,optimize=False)

def measure(coarse9):
 out=[]
 for i,arr in enumerate(coarse9):
  im=Image.fromarray(arr,'RGBA'); a=np.array(im); al=a[:,:,3]
  cols=[x for x in range(48) if al[68,x]>=128]; runs=[]
  if cols:
   st=pr=cols[0]
   for x in cols[1:]:
    if x>pr+1: runs.append((st,pr)); st=x
    pr=x
   runs.append((st,pr))
  out.append({'row':i,'runsY68':runs,'centers':[round((s+e)/2,1) for s,e in runs]})
 return out

if __name__=='__main__':
 n,log=make_v3(); det=full_sheet(n); det.save(os.path.join(OUTDIR,'player-015f1-v3-384x648-detailed.png'))
 coarse=coarse_from_detail(det); coarse.save(os.path.join(OUTDIR,'player-015f1-v3-384x648-coarse.png'))
 c9=[np.array(coarse.crop((6*48,r*72,7*48,(r+1)*72))) for r in range(9)]; d9=[n[r] for r in range(9)]
 previews(c9,d9,'015f1-v3')
 m=measure(c9); print(json.dumps({'log':log,'contactY68':m},ensure_ascii=False,indent=1))
 # 放大行 1..8 对比预览
 im=Image.open(os.path.join(ATT,'015f1-v3-right-9frame-prototype-detailed.png')).convert('RGBA')
 out=Image.new('RGBA',(8*48*8,72*8+24),(30,36,44,255)); f=ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',16); dr=ImageDraw.Draw(out)
 for i,row in enumerate(range(1,9)):
  cell=im.crop((row*48,0,(row+1)*48,72)).resize((48*8,72*8),Image.NEAREST); out.alpha_composite(cell,(i*48*8,24)); dr.text((i*48*8+4,4),f'v3 row{row}',font=f,fill=(255,220,120))
 out.convert('RGB').save('/tmp/015f1-v3-rows1-8.jpg',quality=95)
