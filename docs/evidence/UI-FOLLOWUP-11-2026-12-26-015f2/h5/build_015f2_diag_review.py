#!/usr/bin/env python3
"""015F-2 诊断片：四方向初版（当前 v1 切帧）+ 转向保相位 + 正常镜头；仅诊断，非美术验收。"""
import json,os,shutil,bisect
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); M=json.load(open(os.path.join(HERE,'015f2-diag-v1-manifest.json'),encoding='utf-8')); T={t['id']:t for t in M['takes']}; RAW='/tmp/gaitvid/015f2-diag-v1/frames'; OUT='/tmp/gaitvid/015f2-diag-v1/final/review'; TAG='015F-2 诊断 v1 · 初切帧 · 非美术验收'
W,H,HB=1280,720,48; GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACC=(96,176,214)
FT='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def font(p,s): return ImageFont.truetype(p,s)
def page(take,t):
 fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
 while lo<hi:
  m=(lo+hi+1)//2
  if fr[m]['ts']<=target+1e-6: lo=m
  else: hi=m-1
 return Image.open(os.path.join(RAW,take['id'],fr[lo]['file'])).convert('RGB')
def sample(take,t):
 tr=take['trace']; ts=[s['ts'] for s in tr]; i=bisect.bisect_left(ts,take['firstFrameTs']+t); c=[tr[j] for j in (i-1,i) if 0<=j<len(tr)]; return min(c,key=lambda s:abs(s['ts']-t))
def header(dst,take,t,el,total,title,sub):
 d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HB-1),fill=(12,21,31)); d.text((18,4),title,font=font(FT,20),fill=WHITE); d.text((18,27),sub,font=font(FB,12),fill=MUTED)
 tf=font(FT,13); tw=d.textlength(TAG,font=tf); d.rectangle((W-260-tw-14,6,W-244,30),fill=(24,38,50)); d.text((W-260-tw-7,9),TAG,font=tf,fill=GOLD)
 ts=f'{int(el//60):02d}:{el%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'; d.text((W-16-d.textlength(ts,font=font(FB,12)),29),ts,font=font(FB,12),fill=(151,169,187)); d.rectangle((0,HB-3,W,HB),fill=(31,45,59)); d.rectangle((0,HB-3,int(W*max(0,min(1,el/total))),HB),fill=ACC)
def pip(dst,take,t,label='步态特写 ×2.7 · 实际 H5 帧 · 诊断初版'):
 s=sample(take,t); x0,y0,ww,hh=18,62,300,384; cw,ch=112,134
 cx,cy=640+s['renderPosition']['x']-s['cameraCenter']['x'], 47+336-(s['renderPosition']['y']-s['cameraCenter']['y'])
 left=max(4,min(1276-cw,int(round(cx-cw/2)))); top=max(50,min(716-ch,int(round(cy-ch/2-14))))
 crop=page(take,t).crop((left,top,left+cw,top+ch)).resize((ww,hh),Image.NEAREST); d=ImageDraw.Draw(dst); d.rectangle((x0-3,y0-3,x0+ww+3,y0+hh+3),fill=(12,21,31)); dst.paste(crop,(x0,y0)); d.rectangle((x0-1,y0-1,x0+ww+1,y0+hh+1),outline=ACC,width=2)
 f=font(FT,13); tw=d.textlength(label,font=f); d.rectangle((x0,y0,x0+tw+12,y0+22),fill=(12,21,31)); d.text((x0+6,y0+3),label,font=f,fill=GOLD)
 row=s['animationRow']; st='walking' if s['animationMoving'] else ('idle' if s['locomotion']=='idle' else s['locomotion']); txt=f"row {row} · {st} · {s['speed']:g}px/s"
 f2=font(FB,14); tw2=d.textlength(txt,font=f2); d.rectangle((x0,y0+hh-26,x0+tw2+14,y0+hh),fill=(12,21,31)); d.text((x0+6,y0+hh-23),txt,font=f2,fill=WHITE)
def main():
 shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT,exist_ok=True); i=0; total=11.9
 segs=[('01-right',1.7,1,'① 右向 →（v3 已通过，冻结）','固定镜头 · 64px/s · C=32px · 仅诊断方向映射/相位；右向未改'),('02-down',1.8,2,'② 正面 ↓（south v1 初切帧，待 2D 校准）','固定镜头 · 64px/s · C=32px · 支持脚/基线待按你的目标表局部重绘'),('03-up',1.8,3,'③ 背面 ↑（north v1 初切帧，待 2D 校准）','固定镜头 · 64px/s · C=32px · 解剖学左脚=屏幕左；相位与支撑待重绘'),('04-downright',1.8,4,'④ 右下斜向 ↘（southeast v1 初切帧，待 2D 校准）','固定镜头 · 64px/s · C=32px · 对角归一化；Row4/8 跨步/3/7摆腿待修')]
 acc=0.0
 for tid,dur,sec,title,sub in segs:
  take=T[tid]; n=round(dur*60)
  for k in range(n):
   t=k/60.0; dst=page(take,t); header(dst,take,t,acc+t,total,title,sub); pip(dst,take,t); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
  acc+=dur
 take=T['05-turns']; n=round(take['durationSeconds']*60); raw=[]
 for k in range(n):
  t=k/60.0; dst=page(take,t); header(dst,take,t,acc+t,total,'⑤ 方向切换保相位诊断：右→下→右下→上→右→下','固定镜头 · 64px/s · C=32px · 每次切换只换列；相位连续推进、不重置、无 idle 闪烁'); pip(dst,take,t); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
 acc+=take['durationSeconds']
 # normal camera 2.0s
 take=T['06-normal-camera']; n=120
 for k in range(n):
  t=k/60.0; dst=page(take,t); header(dst,take,t,acc+t,total,'⑥ 正常跟随镜头（右→下）— 方向/镜头诊断','不冻结相机 · 无调试叠加 · 64px/s · C=32px'); pip(dst,take,t,'步态特写 ×2.7 · 实际帧（正常镜头）'); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
 print('frames',i,round(i/60,2))
if __name__=='__main__': main()
