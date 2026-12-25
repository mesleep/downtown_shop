#!/usr/bin/env python3
"""TASK-015F-1 v3 验收片：①旧A对照 ②修正版连续右移 ③起步/停止/镜像反向 ④无调试标记正常游戏画面。
输出 attachments/015f1-v3-review.mp4（12.8s）与 015f1-v3-normal-gameplay-A.mp4（纯原始4.4s）+ 漂移对照图表。"""
import json,os,shutil,bisect,math
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..'))
NEW=json.load(open(os.path.join(HERE,'015f1-v3-manifest.json'),encoding='utf-8')); OLD=json.load(open(os.path.join(HERE,'015f1-cal-v1-manifest.json'),encoding='utf-8'))
SUM=json.load(open(os.path.join(HERE,'015f1-v3-summary.json'),encoding='utf-8'))
OLDT=[t for t in OLD['takes'] if t['id']=='01-cal-v64-C32'][0]; NEWT={t['id']:t for t in NEW['takes']}
OLDRAW='/tmp/gaitvid/015f1-cal-v1/frames'; NEWRAW='/tmp/gaitvid/015f1-v3/frames'
OUTDIR='/tmp/gaitvid/015f1-v3/final/review'; NORMALDIR='/tmp/gaitvid/015f1-v3/final/normal'; TAG='015F-1 v3 · 局部修正 · 待架构师验收'
W,H,HBAR=1280,720,48; GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACCENT=(96,176,214); GREEN=(110,235,160); RED=(255,150,130)
F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'; F_BODY='/System/Library/Fonts/Hiragino Sans GB.ttc'
def font(p,s): return ImageFont.truetype(p,s)
def drawfit(d,xy,text,path,size,fill,maxw):
    while size>9:
        f=font(path,size)
        if f.getlength(text)<=maxw: d.text(xy,text,font=f,fill=fill); return
        size-=1
    d.text(xy,text,font=font(path,9),fill=fill)
def page_at(take,raw,t):
    fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
    while lo<hi:
        mid=(lo+hi+1)//2
        if fr[mid]['ts']<=target+1e-6: lo=mid
        else: hi=mid-1
    return Image.open(os.path.join(raw,take['id'],fr[lo]['file'])).convert('RGB')
def sample_at(take,t):
    tr=take['trace']; ts=[s['ts'] for s in tr]; i=bisect.bisect_left(ts,take['firstFrameTs']+t)
    cand=[tr[j] for j in (i-1,i) if 0<=j<len(tr)]; return min(cand,key=lambda s:abs(s['ts']-t))
def header(dst,take,t,elapsed,total,title,sub,kind):
    d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HBAR-1),fill=(12,21,31))
    drawfit(d,(18,4),title,F_TITLE,20,WHITE,W-340); drawfit(d,(18,27),sub,F_BODY,12,MUTED,W-350)
    tf=font(F_TITLE,13); tw=d.textlength(TAG,font=tf); d.rectangle((W-260-tw-14,6,W-244,30),fill=(24,38,50)); d.text((W-260-tw-7,9),TAG,font=tf,fill=GOLD)
    ts=f'{int(elapsed//60):02d}:{elapsed%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'; tf2=font(F_BODY,12); d.text((W-16-d.textlength(ts,font=tf2),29),ts,font=tf2,fill=(151,169,187))
    d.rectangle((0,HBAR-3,W,HBAR),fill=(31,45,59)); d.rectangle((0,HBAR-3,int(W*max(0,min(1,elapsed/total))),HBAR),fill=ACCENT if kind=='new' else ((160,160,170) if kind=='old' else ACCENT))
def pip(dst,take,raw,t):
    s=sample_at(take,t); x0,y0,ww,hh=18,62,300,384; cw,ch=112,134
    cx,cy=640+s['renderPosition']['x']-s['cameraCenter']['x'], 47+336-(s['renderPosition']['y']-s['cameraCenter']['y'])
    left=max(4,min(1280-cw-4,int(round(cx-cw/2)))); top=max(50,min(720-ch-4,int(round(cy-ch/2-14))))
    crop=page_at(take,raw,t).crop((left,top,left+cw,top+ch)).resize((ww,hh),Image.NEAREST)
    d=ImageDraw.Draw(dst); d.rectangle((x0-3,y0-3,x0+ww+3,y0+hh+3),fill=(12,21,31)); dst.paste(crop,(x0,y0)); d.rectangle((x0-1,y0-1,x0+ww+1,y0+hh+1),outline=(96,176,214),width=2)
    f=font(F_TITLE,13); lab='步态特写 ×2.7 · 实际 H5 帧 · 无接触点叠加'; tw=d.textlength(lab,font=f); d.rectangle((x0,y0,x0+tw+12,y0+22),fill=(12,21,31)); d.text((x0+6,y0+3),lab,font=f,fill=GOLD)
    row=s['animationRow']; st='walking' if s['animationMoving'] else ('idle' if s['locomotion']=='idle' else ('braking' if s['locomotion']=='braking' else s['locomotion']))
    txt=f"row {row} · {st} · {s['speed']:g}px/s"
    f2=font(F_BODY,14); tw2=d.textlength(txt,font=f2); d.rectangle((x0,y0+hh-26,x0+tw2+14,y0+hh),fill=(12,21,31)); d.text((x0+6,y0+hh-23),txt,font=f2,fill=WHITE)
def title_card(text,sub,frames):
    im=Image.new('RGB',(W,H),(10,17,26)); d=ImageDraw.Draw(im); f=font(F_TITLE,44); tw=d.textlength(text,font=f); d.text(((W-tw)/2,270),text,font=f,fill=GOLD); f2=font(F_BODY,20); tw2=d.textlength(sub,font=f2); d.text(((W-tw2)/2,348),sub,font=f2,fill=WHITE)
    f3=font(F_BODY,15); d.text((W/2-260,640),'015F-1 v3 · 单方向原型局部修正 · 未交用户验收',font=f3,fill=MUTED)
    return [im.copy() for _ in range(frames)]
def build_video():
    shutil.rmtree(OUTDIR,ignore_errors=True); os.makedirs(OUTDIR,exist_ok=True); i=0
    # ① old A 2.5s
    for k in range(150):
        t=k/60.0; dst=page_at(OLDT,OLDRAW,t); header(dst,OLDT,t,t,12.8,'① 旧版 A 方案（v2 素材）— 对照','固定镜头 · 64px/s · C=32px · 2.5s 同场景对照；旧接触点：左脚 29.5→24.5→22.5→16.5→14.5；右 29.5→26.5→20.5→14.5','old'); pip(dst,OLDT,OLDRAW,t); dst.save(os.path.join(OUTDIR,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
    # ② new 2.5s
    T=NEWT['01-v3-right-A']
    for k in range(150):
        t=k/60.0; dst=page_at(T,NEWRAW,t); header(dst,T,t,2.5+t,12.8,'② 修正版 A 方案（v3 局部修正）— 连续右移','固定镜头 · 64px/s · C=32px · v3 局部修正：row1/5 蹬离、row3/7 摆腿、row4 降低抬脚、row6 承重下降/摆臂、row8 支撑脚/落地过渡','new'); pip(dst,T,NEWRAW,t); dst.save(os.path.join(OUTDIR,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
    # ③ start/stop/reverse 3.5s
    T=NEWT['02-v3-start-stop-reverse']
    for k in range(210):
        t=k/60.0; dst=page_at(T,NEWRAW,t); header(dst,T,t,5.0+t,12.8,'③ 修正版 A 方案 — 起步 / 停止 / 镜像反向（左向=prototype-mirror）','固定镜头 · 右0.7s→停0.35s→右0.45s→反向左1.1s→停0.4s · 64px/s · C=32px','new'); pip(dst,T,NEWRAW,t); dst.save(os.path.join(OUTDIR,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
    # ④ title card + pure normal camera 3.5s
    for im in title_card('④ 无调试标记的正常游戏画面','正常游戏镜头（不冻结）· 修正版 A · 64px/s · C=32px · 无 PiP / 无接触点标记 / 无文字叠加',48):
        im.save(os.path.join(OUTDIR,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
    T=NEWT['03-v3-normal-camera']; acc=8.8+0.8
    for k in range(210):
        t=k/60.0; dst=page_at(T,NEWRAW,t); dst.save(os.path.join(OUTDIR,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
    print('review frames',i,round(i/60,2)); return i
def build_normal():
    shutil.rmtree(NORMALDIR,ignore_errors=True); os.makedirs(NORMALDIR,exist_ok=True); T=NEWT['03-v3-normal-camera']; i=0
    for k in range(round(T['durationSeconds']*60)):
        t=k/60.0; page_at(T,NEWRAW,t).save(os.path.join(NORMALDIR,f'f-{i:05d}.jpg'),quality=93,subsampling=1); i+=1
    print('normal frames',i,round(i/60,2)); return i
def build_chart():
    Wc,Hc=1400,880; im=Image.new('RGB',(Wc,Hc),(16,24,34)); d=ImageDraw.Draw(im); ft=font(F_TITLE,24); fbig=font(F_TITLE,19); fb=font(F_BODY,14); fs=font(F_BODY,13)
    d.text((28,16),'TASK-015F-1 v3 · 对称支撑阶段：旧 A（v2素材） vs 修正版 A（v3素材）',font=ft,fill=WHITE)
    d.text((28,50),'A 方案 = 64px/s · C=32px · 每帧 4px · 4步/秒 · 16fps；左脚 row1..5（接触→离地），右脚 row5..8+下一周期 row1（接触→离地，对称）',font=fs,fill=MUTED)
    old=SUM['oldA']; new=SUM['takes'][0]
    ob=old['boundary']; of=old['fullRender']; nb=new['boundary']; nf=new['fullRender']
    vals=[('旧 A 边界',ob['maxLeftDriftPx'],ob['maxRightDriftPx']),('旧 A 全渲染',of['maxLeftDriftPx'],of['maxRightDriftPx']),('v3 边界',nb['maxLeftDriftPx'],nb['maxRightDriftPx']),('v3 全渲染',nf['maxLeftDriftPx'],nf['maxRightDriftPx'])]
    x0,y0,x1,y1=70,120,900,520; d.rectangle((x0,y0,x1,y1),fill=(12,21,31),outline=(60,82,104)); ymax=8.0
    def yy(v): return y1-(v/ymax)*(y1-y0)
    for v in range(0,9):
        d.line((x0,yy(v),x1,yy(v)),fill=(36,52,68)); d.text((x0-26,yy(v)-7),str(v),font=fs,fill=(150,170,190))
    d.line((x0,yy(4),x1,yy(4)),fill=(255,180,80),width=2); d.text((x1-118,yy(4)-20),'参考 4px',font=fs,fill=(255,180,80))
    gw=(x1-x0)/4
    for gi,(name,lv,rv) in enumerate(vals):
        gx=x0+gi*gw+22; bw=46; gap=16
        for bi,(v,col) in enumerate([(lv,(125,170,215)),(rv,(140,215,160))]):
            bx=gx+bi*(bw+gap); d.rectangle((bx,yy(v),bx+bw,y1),fill=col); d.text((bx+3,yy(v)-18),f'{v:.2f}',font=fs,fill=WHITE)
        d.text((gx-10,y1+10),name,font=fbig,fill=GOLD if gi>=2 else MUTED)
    lx=930; d.text((lx,118),'图例',font=fbig,fill=GOLD)
    for i,(l,c) in enumerate([('左脚',(125,170,215)),('右脚',(140,215,160))]): d.rectangle((lx,154+i*26,lx+16,170+i*26),fill=c); d.text((lx+24,152+i*26),l,font=fb,fill=WHITE)
    d.text((lx,218),'读法',font=fbig,fill=GOLD)
    n3=SUM["takes"][2]; n3b=n3["boundary"]; n3f=n3['fullRender']
    lines=['边界 = 姿态切换点（每帧首采样）世界X净差；v3 理论 0.0px。','全渲染 = trace 全部采样（~7ms）接触世界X极差；','     = 一帧内根节点前移 ~4px（必然项）+ 边界差。',f"v3：边界 左{nb['maxLeftDriftPx']:.2f}/右{nb['maxRightDriftPx']:.2f}；全渲染 左{nf['maxLeftDriftPx']:.2f}/右{nf['maxRightDriftPx']:.2f}px。",'旧 A：边界 左2.33/右4.26；全渲染 左5.51/右7.46px。','旧 A 右对称理论 5.0px（含下周期 row1 15.5）——同架构师。','v3 正常镜头(03)：边界 左%.2f/右%.2f；全渲染 左%.2f/右%.2fpx。'%(n3b['maxLeftDriftPx'],n3b['maxRightDriftPx'],n3f['maxLeftDriftPx'],n3f['maxRightDriftPx']),'新局部X：29.5→25.5→21.5→17.5→13.5（左右对称，实测全中）。','注：鞋底中心为近似接触点；H5 采样含 <1px 时刻抖动。']
    for i,line in enumerate(lines): d.text((lx,254+i*29),('• ' if i<7 else '  ')+line,font=fs,fill=WHITE if i<8 else MUTED)
    d.text((28,560),'v3 鞋底接触点（coarse 右向图集 y=68 行 alpha≥128 轮廓中心；实测）',font=fbig,fill=GOLD)
    cols=['阶段  ','接触  ','承重  ','经过  ','上升  ','离地  ']
    rows=[('左脚 row',['1','2','3','4','5'],['29.5','25.5','21.5','17.5','13.5']),('右脚 row',['5','6','7','8','1(下周期)'],['29.5','25.5','21.5','17.5','13.5'])]
    for ri,(nm,rs,xs) in enumerate(rows):
        yy0=604+ri*68; d.text((34,yy0),nm,font=fb,fill=WHITE)
        for ci in range(5): d.text((170+ci*125,yy0-16),cols[ci].strip(),font=fs,fill=MUTED); d.text((170+ci*125,yy0+12),f'{rs[ci]} → {xs[ci]}',font=fb,fill=GOLD)
    d.text((28,750),'改动摘要（v3 局部美术，逐像素编辑 v1 生图，不重画角色）：row1 后腿 -2px；row2 全帧 +1px；row3 -1px + 从 row2 复制抬起摆腿 + 收鞋底右缘；',font=fs,fill=MUTED)
    d.text((28,774),'row4 +1px + 摆腿下移2px；row5 后腿 -1px + 收鞋底；row6 上身下移2px（与row2对称承重下降）+ 收鞋底；row7 +1px + 从 row6 复制抬起摆腿；row8 支撑脚 +3px。',font=fs,fill=MUTED)
    d.text((28,812),'接触点重测：9 帧全部符合目标 29.5 / 25.5 / 21.5 / 17.5 / 13.5（见上方表与 summary JSON）；保持锚点/画幅/人物比例不变。',font=fs,fill=GREEN)
    d.text((28,844),'旧 A 数据取 015f1-cal-v1 01-cal-v64-C32 trace 的固化 footContact 值；v3 数据取 015f1-v3 01-v3-right-A trace（固定镜头）。',font=fs,fill=(130,150,170))
    im.save(os.path.join(EVID,'attachments','015f1-v3-contact-drift-chart.png')); print('chart saved',im.size)
if __name__=='__main__':
    if '--chart' in os.sys.argv: build_chart()
    elif '--normal' in os.sys.argv: build_normal()
    else: build_video(); build_normal(); build_chart()
