#!/usr/bin/env python3
"""TASK-015F-3 最终 H5 送审片：八方向固定镜头(带2D脚掌接触锚点+特写) + 八向连续切换 + 180°反向 + 起步/停止 + 贴墙 + 正常跟随镜头。
绿=左脚 L 锚点；橙=右脚 R 锚点；实心=可见靴像素实测；空心=遮挡/边缘/离地过渡估计。"""
import json,os,shutil,bisect,math
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); OUT=f'/tmp/gaitvid/015f3-review-v1/final/review'
M8=json.load(open(os.path.join(HERE,'015f3-8dir-final-manifest.json'),encoding='utf-8')); MC=json.load(open(os.path.join(HERE,'015f3-controls-final-manifest.json'),encoding='utf-8'))
T8={t['id']:t for t in M8['takes']}; TC={t['id']:t for t in MC['takes']}
RAW8='/tmp/gaitvid/015f3-8dir-final/frames'; RAWC='/tmp/gaitvid/015f3-controls-final/frames'
W,H,HB=1280,720,48; GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACC=(96,176,214); GREEN=(96,235,150); ORANGE=(255,155,112)
FT='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def font(p,s): return ImageFont.truetype(p,s)
def page(raw,take,t):
 fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
 while lo<hi:
  m=(lo+hi+1)//2
  if fr[m]['ts']<=target+1e-6: lo=m
  else: hi=m-1
 return Image.open(os.path.join(raw,take['id'],fr[lo]['file'])).convert('RGB')
def sample(take,t):
 tr=take['trace']; ts=[s['ts'] for s in tr]; i=bisect.bisect_left(ts,take['firstFrameTs']+t); c=[tr[j] for j in (i-1,i) if 0<=j<len(tr)]; return min(c,key=lambda s:abs(s['ts']-t)) if c else tr[-1]
def header(dst,t,el,total,title,sub):
 d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HB-1),fill=(12,21,31)); d.text((18,4),title,font=font(FT,19),fill=WHITE); d.text((18,27),sub,font=font(FB,11),fill=MUTED)
 TAG='TASK-015F-3 v1 · 待架构师最终审核 · 用户验收关闭'; tf=font(FT,12); tw=d.textlength(TAG,font=tf); d.rectangle((W-32-tw-14,6,W-24,30),fill=(24,38,50)); d.text((W-32-tw-7,9),TAG,font=tf,fill=GOLD)
 ts=f'{int(el//60):02d}:{el%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'; d.text((W-16-d.textlength(ts,font=font(FB,12)),29),ts,font=font(FB,12),fill=(151,169,187)); d.rectangle((0,HB-3,W,HB),fill=(31,45,59)); d.rectangle((0,HB-3,int(W*max(0,min(1,el/total))),HB),fill=ACC)
def contact_screen(s,cam):
 out=[]; fc=s.get('footContact')
 if not fc: return out
 for side,wk,ek in [('L','leftWorld','leftEstimated'),('R','rightWorld','rightEstimated')]:
  w=fc.get(wk)
  if not w: continue
  sx=640+(w['x']-cam['x'])*0.8; sy=360-(w['y']-cam['y'])*0.8
  out.append((side,sx,sy,bool(fc.get(ek))))
 return out
def marker(d,x,y,color,est,r,label=None,fontsize=12):
 if not est:
  d.ellipse((x-r,y-r,x+r,y+r),fill=color,outline=(18,26,34),width=2)
 else:
  d.ellipse((x-r-1,y-r-1,x+r+1,y+r+1),outline=color,width=3)
  for a in range(0,360,60): d.ellipse((x+math.cos(math.radians(a))*(r+4)-2,y+math.sin(math.radians(a))*(r+4)-2,x+math.cos(math.radians(a))*(r+4)+2,y+math.sin(math.radians(a))*(r+4)+2),fill=color)
 if label:
  fs=font(FT,fontsize); tw=d.textlength(label,font=fs); d.rectangle((x+r+2,y-r-4,x+r+6+tw,y-r+fontsize+4),fill=(12,21,31)); d.text((x+r+4,y-r-3),label,font=fs,fill=color)
DIRL={6:'→ 右',0:'↓ 正面',4:'↑ 背面',7:'↘ 右下',1:'↙ 左下',2:'← 左',3:'↖ 左上',5:'↗ 右上'}
def pilot(dst,s,take,t,zoom_label='步态特写 ×2.7 · 实际 H5 帧',show_contact=True):
 cam=s['cameraCenter']; x0,y0,ww,hh=18,54,300,384; cw,ch=112,134
 cx=640+(s['renderPosition']['x']-cam['x'])*0.8; feet_y=360-(s['renderPosition']['y']-cam['y'])*0.8
 left=max(4,min(1276-cw,int(round(cx-cw/2)))); top=max(50,min(716-ch,int(round(feet_y-72))))
 crop=page(RAW8 if take in M8['takes'] else RAWC,take,t).crop((left,top,left+cw,top+ch)).resize((ww,hh),Image.NEAREST); d=ImageDraw.Draw(dst); d.rectangle((x0-3,y0-3,x0+ww+3,y0+hh+3),fill=(12,21,31)); dst.paste(crop,(x0,y0)); d.rectangle((x0-1,y0-1,x0+ww+1,y0+hh+1),outline=ACC,width=2)
 col=s.get('animationColumn'); row=s['animationRow']; st='walking' if s['animationMoving'] else 'idle'; txt=f"{zoom_label} · {DIRL.get(col,'?')} · row {row} · {st} · {s['speed']:g}px/s"
 f2=font(FB,12); tw2=d.textlength(txt,font=f2); d.rectangle((x0,y0+hh-23,x0+tw2+12,y0+hh),fill=(12,21,31)); d.text((x0+5,y0+hh-21),txt,font=f2,fill=WHITE)
 if show_contact and s.get('footContact'):
  for side,sx,sy,est in contact_screen(s,cam):
   colr=GREEN if side=='L' else ORANGE
   marker(d,max(2,min(W-2,sx)),max(HB+2,min(H-2,sy)),colr,est,6)
   px=x0+(sx-left)*(ww/cw); py=y0+(sy-top)*(hh/ch)
   if x0+9<px<x0+ww-9 and y0+10<py<y0+hh-24: marker(d,px,py,colr,est,8,side,13)
 if show_contact:
  lf=font(FB,11); leg='2D 接触锚点：● 左脚 L（绿）  ● 右脚 R（橙）  ○ 空心=遮挡/边缘/离地过渡估计'
  twl=d.textlength(leg,font=lf); d.rectangle((18,H-30,18+twl+12,H-12),fill=(12,21,31)); d.text((24,H-28),leg,font=lf,fill=WHITE)
def info_page(lines,title,sub):
 im=Image.new('RGB',(W,H),(12,21,31)); d=ImageDraw.Draw(im); d.rectangle((0,0,W,6),fill=ACC)
 d.text((64,54),title,font=font(FT,36),fill=WHITE); d.text((64,108),sub,font=font(FB,18),fill=GOLD); d.line((64,146,1216,146),fill=(45,62,78),width=1)
 y=172
 for k,v in lines:
  d.rectangle((64,y,64+92,y+30),fill=(24,38,50)); d.text((74,y+5),k,font=font(FT,15),fill=GOLD); d.text((172,y+3),v,font=font(FB,15),fill=WHITE); y+=46
 d.text((64,H-60),'证据：015f3-8dir-final-manifest/2d-summary · 015f3-controls-final-* · 015f3-v1-pure-gameplay.mp4',font=font(FB,13),fill=MUTED)
 d.text((64,H-36),'生成 2026-12-26 · DeepSeek Harness · TASK-015F-3 v1 · 不 push · 其余六向冻结 · 生产默认速度 192 未改 · 015H 保留',font=font(FB,13),fill=MUTED)
 return im
def main():
 shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT,exist_ok=True); i=0; acc=0.0
 intro=1.8; intro_img=info_page([
  ('美术','右上↗ = up-right-redraw-v2（架构师 03:38 通过，冻结）；左上↖ = 右上水平镜像 + 偏移4行 + 交换L/R；其余六向冻结'),
  ('方案','A 方案 64px/s × C=32px；逻辑16fps（4步/秒）；生产默认 192 未改；015H 保留；本次只用键盘真实输入'),
  ('2D 漂移','八方向实测：边界 along≤3.95 / perp≤3.54 / 2D≤3.95 px；全渲染 along≤5.21 / perp≤3.54 / 2D≤5.25 px（阈值 边界≤4、全渲染≤6）'),
  ('本片内容','① 八方向固定镜头×每向1.45s（锚点+特写） ② 八向连续切换 ③ 180°反向 ④ 起步/停止 ⑤ 贴墙碰撞 ⑥ 正常跟随镜头'),
  ('锚点','绿 L / 橙 R；实心=该支撑靴可见像素（art 测试 alpha=255）；空心=估计（仅 idle、up 离地/遮挡过渡；up_right/up_left 各 1 处）'),
  ('结论口径','up_left/up_right 使用真实脚掌接触位置（前靴上缘→落低→后拖），不以 bbox 底边 y68 当前脚 Y；八向 2D 全部达标'),
 ],'TASK-015F-3 · 八方向行走 H5 最终复核（v1）','up-right-redraw-v2 + 相位修正镜像 up-left · 完整 384×648 八向图集 · 证据待架构师最终审核')
 for k in range(round(intro*60)): intro_img.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=92,subsampling=1); i+=1
 acc+=intro
 # 8 fixed directions
 segs=[('01-right',1.45,'① 右 →（v3 冻结）','固定镜头 · 64px/s · C=32px · 右向 v3 表（未改）'),('02-down_right',1.45,'② 右下 ↘（v2B 冻结）','固定镜头 · 64px/s · C=32px · 右下 v2B 表（未改）'),('03-down',1.45,'③ 正面 ↓（v2 冻结）','固定镜头 · 64px/s · C=32px · 正面 v2 表（未改）'),('04-down_left',1.45,'④ 左下 ↙（右下镜像+偏移4）','固定镜头 · 64px/s · C=32px · 镜像+偏移4+换脚；接触表同步镜像'),('05-left',1.45,'⑤ 左 ←（右向镜像+偏移4）','固定镜头 · 64px/s · C=32px · 镜像+偏移4+换脚；接触表同步镜像'),('06-up_left',1.45,'⑥ 左上 ↖（右上v2镜像+偏移4）','固定镜头 · 64px/s · C=32px · 右上v2水平镜像+偏移4行+换脚；表由同一规则派生'),('07-up',1.45,'⑦ 背面 ↑（v2B 冻结）','固定镜头 · 64px/s · C=32px · 背面 v2B 表（未改）'),('08-up_right',1.45,'⑧ 右上 ↗（up-right-redraw-v2 新美术）','固定镜头 · 64px/s · C=32px · 真实脚掌滚动：前靴上缘→落低→后拖；row5 左脚离地过渡 estimated')]
 total=acc+sum(x[1] for x in segs)+TC['01-eight-turns']['durationSeconds']+TC['02-reverse180']['durationSeconds']+TC['03-start-stop']['durationSeconds']+TC['08-wall']['durationSeconds']+TC['09-normal-follow']['durationSeconds']
 for tid,dur,title,sub in segs:
  take=T8[tid]; n=round(dur*60)
  for k in range(n):
   t=0.20+k/60.0; s=sample(take,t); dst=page(RAW8,take,t); header(dst,t,acc+t,total,title,sub); pilot(dst,s,take,t); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
  acc+=dur
 # controls: full takes
 ctrls=[('01-eight-turns','② 八向连续切换：右→右上→上→左上→左→左下→下→右下','真实键盘 · 64px/s · C=32px · 每向0.55s · 只换列/不重置相位 · 无idle闪回 · 不显示接触标记',True),
        ('02-reverse180','③ 180°反向：右→左→上→下','真实键盘 · 64px/s · C=32px · 反向只换列保相位 · 无idle闪回',True),
        ('03-start-stop','④ 起步/停止 ×4（右、右、下、下）','真实键盘 · 64px/s · C=32px · 停步=idle(row0,相位清零,015H H08设计)；再起步从row1/phase≈0',True),
        ('08-wall','⑤ 贴墙碰撞（老街北侧边界，持续上推）','真实键盘 · 64px/s · C=32px · 碰撞被阻挡，不穿墙、不滑步、无idle闪回',False),
        ('09-normal-follow','⑥ 正常跟随镜头（老街八方向绕行，正常HUD/相机）','真实键盘 · 64px/s · C=32px · 相机正常 follow（局部 free 段为游戏既有行为）· 不显示接触标记',False)]
 for tid,title,sub,showc in ctrls:
  take=TC[tid]; n=round(take['durationSeconds']*60)
  for k in range(n):
   t=k/60.0; s=sample(take,t); dst=page(RAWC,take,t); header(dst,t,acc+t,total,title,sub); pilot(dst,s,take,t,'步态特写 ×2.7',showc); dst.save(os.path.join(OUT,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
  acc+=take['durationSeconds']
 print('review frames',i,'seconds',round(i/60,2),'total',round(total,2))
if __name__=='__main__': main()
