#!/usr/bin/env python3
"""015F-2 v2B 送审片：四方向固定镜头（带2D脚掌滚动接触锚点）+转向保相位+正常镜头。
绿=左脚锚点 橙=右脚锚点；实心=实测在靴像素上；空心=遮挡/边缘估计。"""
import json,os,shutil,bisect
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); TAGNAME='015f2-review-v2b'
M=json.load(open(os.path.join(HERE,f'{TAGNAME}-manifest.json'),encoding='utf-8')); T={t['id']:t for t in M['takes']}; RAW=f'/tmp/gaitvid/{TAGNAME}/frames'; OUT=f'/tmp/gaitvid/{TAGNAME}/final/review'
TAG='015F-2 REVIEW v2B · 待架构师审核 · 非用户验收'; W,H,HB=1280,720,48; GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACC=(96,176,214); GREEN=(96,235,150); ORANGE=(255,155,112)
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
 tr=take['trace']; ts=[s['ts'] for s in tr]; i=bisect.bisect_left(ts,take['firstFrameTs']+t); c=[tr[j] for j in (i-1,i) if 0<=j<len(tr)]; return min(c,key=lambda s:abs(s['ts']-t)) if c else tr[-1]
def header(dst,t,el,total,title,sub):
 d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HB-1),fill=(12,21,31)); d.text((18,4),title,font=font(FT,19),fill=WHITE); d.text((18,27),sub,font=font(FB,11),fill=MUTED)
 tf=font(FT,12); tw=d.textlength(TAG,font=tf); d.rectangle((W-32-tw-14,6,W-24,30),fill=(24,38,50)); d.text((W-32-tw-7,9),TAG,font=tf,fill=GOLD)
 ts=f'{int(el//60):02d}:{el%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'; d.text((W-16-d.textlength(ts,font=font(FB,12)),29),ts,font=font(FB,12),fill=(151,169,187)); d.rectangle((0,HB-3,W,HB),fill=(31,45,59)); d.rectangle((0,HB-3,int(W*max(0,min(1,el/total))),HB),fill=ACC)
EST={'down':{0:('left','right'),1:('right',),4:('left',),5:('left',)},'up':{0:('left','right'),1:('left',),5:('right',)},'down_right':{0:('left','right'),5:('left',),8:('right',)},'right':{}}
DIRL={6:'→ 右',0:'↓ 下',4:'↑ 上',7:'↘ 右下'}
def contact_screen(s,cam):
 out=[]
 fc=s.get('footContact')
 if not fc: return out
 col=s.get('animationColumn'); d={6:'right',0:'down',4:'up',7:'down_right'}.get(col)
 for side,key,worldkey in [('L','leftContact','leftWorld'),('R','rightContact','rightWorld')]:
  w=fc.get(worldkey)
  if not w: continue
  sx=640+(w['x']-cam['x'])*0.8; sy=360-(w['y']-cam['y'])*0.8; est=side in EST.get(d,{}).get(s['animationRow'],())
  out.append((side,sx,sy,est))
 return out
def draw_marker(d,x,y,color,est,r,label=True,fontsize=11):
 if not est:
  d.ellipse((x-r,y-r,x+r,y+r),fill=color,outline=(18,26,34),width=2)
 else:
  d.ellipse((x-r,y-r,x+r,y+r),outline=color,width=3)
  for a in range(0,360,60):
   import math; d.ellipse((x+math.cos(math.radians(a))*(r+3)-2,y+math.sin(math.radians(a))*(r+3)-2,x+math.cos(math.radians(a))*(r+3)+2,y+math.sin(math.radians(a))*(r+3)+2),fill=color)
 if label:
  f=font(FT,fontsize); d.rectangle((x+r+1,y-r-4,x+r+1+fontsize+5,y-r+4+fontsize-4),fill=(12,21,31)); d.text((x+r+4,y-r-4),label,font=f,fill=color)
def pilot(dst,take,t,zoom_label='步态特写 ×2.7 · 实际 H5 帧',show_contact=True):
 s=sample(take,t); cam=s['cameraCenter']; x0,y0,ww,hh=18,54,300,384; cw,ch=112,134
 cx=640+(s['renderPosition']['x']-cam['x'])*0.8; feet_y=360-(s['renderPosition']['y']-cam['y'])*0.8
 left=max(4,min(1276-cw,int(round(cx-cw/2)))); top=max(50,min(716-ch,int(round(feet_y-72))))
 crop=page(take,t).crop((left,top,left+cw,top+ch)).resize((ww,hh),Image.NEAREST); d=ImageDraw.Draw(dst); d.rectangle((x0-3,y0-3,x0+ww+3,y0+hh+3),fill=(12,21,31)); dst.paste(crop,(x0,y0)); d.rectangle((x0-1,y0-1,x0+ww+1,y0+hh+1),outline=ACC,width=2)
 col=s.get('animationColumn'); row=s['animationRow']; st='walking' if s['animationMoving'] else ('idle' if s['locomotion']=='idle' else s['locomotion']); txt=f"步态特写×2.7 · {DIRL.get(col,'?')} · row {row} · {st} · {s['speed']:g}px/s"
 f2=font(FB,13); tw2=d.textlength(txt,font=f2); d.rectangle((x0,y0+hh-24,x0+tw2+14,y0+hh),fill=(12,21,31)); d.text((x0+6,y0+hh-22),txt,font=f2,fill=WHITE)
 if show_contact and s.get('footContact'):
  for side,sx,sy,est in contact_screen(s,cam):
   colr=GREEN if side=='L' else ORANGE
   # main screen marker at actual contact point
   draw_marker(d, max(2,min(W-2,sx)), max(HB+2,min(H-2,sy)), colr, est, 6, label=False)
   # PiP marker mapped
   px=x0+(sx-left)*(ww/cw); py=y0+(sy-top)*(hh/ch)
   if x0+8<px<x0+ww-8 and y0+10<py<y0+hh-26: draw_marker(d, px, py, colr, est, 9, label=side, fontsize=13)
 # legend on main screen for fixed takes
 if show_contact:
  lf=font(FB,11); leg='2D 接触锚点：● 左脚 L（绿）  ● 右脚 R（橙）  ○ 空心=遮挡/边缘估计'
  twl=d.textlength(leg,font=lf); d.rectangle((18,H-30,18+twl+12,H-12),fill=(12,21,31)); d.text((24,H-28),leg,font=lf,fill=WHITE)
def intro_frames():
 im=Image.new('RGB',(W,H),(12,21,31)); d=ImageDraw.Draw(im)
 d.rectangle((0,0,W,6),fill=ACC)
 d.text((70,74),'TASK-015F-2 · 四代表方向行走 H5 复核（v2B）',font=font(FT,38),fill=WHITE)
 d.text((70,134),'正面 ↓ v2（局部重绘）   ·   背面 ↑ v2B（独立重绘）   ·   右下 ↘ v2B（独立重绘）   ·   右向 → v3（已通过，冻结）',font=font(FB,19),fill=GOLD)
 d.line((70,178,1210,178),fill=(45,62,78),width=1)
 lines=[('方案','A 方案：64px/s × C=32px × 16fps（4步/秒）；生产默认 192 未改；015H 全保留；右向 v3 未改'),
        ('录像','固定镜头 4 方向（右1.5s / 下1.5s / 上1.1s / 右下1.5s）→ 转向保相位 3.0s（右→下→右下→上→右→下）→ 正常跟随镜头 2.0s'),
        ('2D 锚点','绿=左脚 L · 橙=右脚 R；实心=落在靴像素的实测锚点，空心=遮挡/边缘估计（表见 PlayerFootContact.ts）'),
        ('漂移实测','切换点（沿/2D）: 右0.81 / 下2.31 / 上2.00 / 右下2.01 px；全渲染: 右3.74 / 下5.22 / 上5.19 / 右下5.20 px；横向 max0.71px'),
        ('状态','正面v2：架构师保留；背/右下：架构师指示优先使用本轮v2B；本片为015F-2送审证据——尚未获正式通过，不交用户验收')]
 y=210
 for k,v in lines:
  d.rectangle((70,y,70+84,y+30),fill=(24,38,50)); d.text((80,y+5),k,font=font(FT,16),fill=GOLD); d.text((170,y+3),v,font=font(FB,16),fill=WHITE); y+=48
 d.text((70,560),'证据：015f2-review-v2b-manifest.json / 015f2-review-v2b-summary.json / 015f2-review-v2b-2d-summary.json',font=font(FB,14),fill=MUTED)
 d.text((70,592),'局限（候选素材已知）：v2B 背面围裙系带稍长；v2B 背/右下接触锚点为脚掌沿靴前缘→蹬离缘的滚动点；Row4/8部分为遮挡估计。',font=font(FB,14),fill=MUTED)
 d.text((70,624),'本片保留正常游戏镜头（无标记）与固定镜头（带2D接触调试标记）两种画面；未改变镜头/速度/生产默认。',font=font(FB,14),fill=MUTED)
 d.text((W-460,680),'生成 2026-12-26 · DeepSeek Harness · 015F-2',font=font(FB,12),fill=(104,122,142))
 return im
def main():
 shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT,exist_ok=True); i=0
 segs=[('01-right',1.5,'① 右向 →（v3 已通过，冻结）','固定镜头 · 64px/s · C=32px · 2D接触锚点：右向表（015F-1 v3 不变）'),('02-down',1.5,'② 正面 ↓（v2 局部重绘，架构师保留）','固定镜头 · 64px/s · C=32px · 接触锚点沿鞋底由前缘→后缘滚动；遮挡点为空心估计'),('03-up',1.1,'③ 背面 ↑（v2B 独立重绘，网格X修正 + row1/6 微抬）','固定镜头 · 64px/s · C=32px · 解剖左脚=屏幕左；接触锚点为脚掌滚动点'),('04-downright',1.5,'④ 右下斜向 ↘（v2B 独立重绘，X/Y 网格修正）','固定镜头 · 64px/s · C=32px · 对角归一化：dx≈+68.6,dy≈−68.0 / 2.33s · 45°方向'),]
 acc=1.8; intro=round(1.8*60)
 im=intro_frames()
 for k in range(intro): im.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=92,subsampling=1); i+=1
 total=acc+sum(x[1] for x in segs)+T['05-turns']['durationSeconds']+2.0
 for tid,dur,title,sub in segs:
  take=T[tid]; n=round(dur*60)
  for k in range(n):
   t=k/60.0; dst=page(take,t); header(dst,t,acc+t,total,title,sub); pilot(dst,take,t); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
  acc+=dur
 take=T['05-turns']; n=round(take['durationSeconds']*60)
 for k in range(n):
  t=k/60.0; dst=page(take,t); header(dst,t,acc+t,total,'⑤ 方向切换保相位：右→下→右下→上→右→下','固定镜头 · 64px/s · C=32px · 每次切换只换列、相位连续推进；无重置、无 idle 闪烁；不显示接触标记'); pilot(dst,take,t,'步态特写 ×2.7 · 转向保相位',show_contact=False); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
 acc+=take['durationSeconds']; take=T['06-normal-camera']; n=120
 for k in range(n):
  t=k/60.0; dst=page(take,t); header(dst,t,acc+t,total,'⑥ 正常跟随镜头（右1.4s → 下1.4s）— 无调试标记','不冻结相机 · 64px/s · C=32px · 正常游戏镜头（无接触标记/无覆盖层）'); pilot(dst,take,t,'步态特写 ×2.7 · 正常镜头',show_contact=False); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
 print('frames',i,'seconds',round(i/60,2))
if __name__=='__main__': main()
