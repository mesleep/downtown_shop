#!/usr/bin/env python3
"""TASK-015F-1 v2 步幅校准片：同频4步/秒 三组（64/32、80/40、96/48）；PiP 步态特写 + 支撑脚接触点标记。
另生成漂移图表。"""
import json,os,shutil,bisect,math
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..'))
MAN=json.load(open(os.path.join(HERE,'015f1-cal-v1-manifest.json'),encoding='utf-8')); SUMMARY=json.load(open(os.path.join(HERE,'015f1-cal-v1-summary.json'),encoding='utf-8'))
RAW='/tmp/gaitvid/015f1-cal-v1/frames'; OUTDIR='/tmp/gaitvid/015f1-cal-v1/final/review'; TAG='015F-1 v2 · 步幅校准 · 待架构师审核'
W,H,HBAR=1280,720,48; DARK=(14,22,32); GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACCENT=(96,176,214); GREEN=(100,240,160)
F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'; F_BODY='/System/Library/Fonts/Hiragino Sans GB.ttc'
def font(p,s): return ImageFont.truetype(p,s)
def drawfit(d,xy,text,path,size,fill,maxw):
    while size>9:
        f=font(path,size)
        if f.getlength(text)<=maxw: d.text(xy,text,font=f,fill=fill); return
        size-=1
    d.text(xy,text,font=font(path,9),fill=fill)
def page_at(take,t):
    fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
    while lo<hi:
        mid=(lo+hi+1)//2
        if fr[mid]['ts']<=target+1e-6: lo=mid
        else: hi=mid-1
    return Image.open(os.path.join(RAW,take['id'],fr[lo]['file'])).convert('RGB')
def sample_at(take,t):
    tr=take['trace']; ts=[s['ts'] for s in tr]; i=bisect.bisect_left(ts,take['firstFrameTs']+t)
    cand=[tr[j] for j in (i-1,i) if 0<=j<len(tr)]; return min(cand,key=lambda s:abs(s['ts']-t))
def header(dst,take,t,elapsed,total,stats):
    d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HBAR-1),fill=(12,21,31))
    drawfit(d,(18,4),take['title'],F_TITLE,20,WHITE,W-340); drawfit(d,(18,27),take['subtitle'],F_BODY,12,MUTED,W-350)
    tf=font(F_TITLE,13); tw=d.textlength(TAG,font=tf); d.rectangle((W-260-tw-14,6,W-244,30),fill=(24,38,50)); d.text((W-260-tw-7,9),TAG,font=tf,fill=GOLD)
    ts=f'{int(elapsed//60):02d}:{elapsed%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'; tf2=font(F_BODY,12); d.text((W-16-d.textlength(ts,font=tf2),29),ts,font=tf2,fill=(151,169,187))
    d.rectangle((0,HBAR-3,W,HBAR),fill=(31,45,59)); d.rectangle((0,HBAR-3,int(W*max(0,min(1,elapsed/total))),HBAR),fill=ACCENT)
def pip_and_markers(dst,take,t):
    s=sample_at(take,t); x0,y0,ww,hh=18,62,300,384; cw,ch=112,134
    cx,cy=640+s['renderPosition']['x']-s['cameraCenter']['x'], 47+336-(s['renderPosition']['y']-s['cameraCenter']['y'])
    left=max(4,min(1280-cw-4,int(round(cx-cw/2)))); top=max(50,min(720-ch-4,int(round(cy-ch/2-14))))
    crop=page_at(take,t).crop((left,top,left+cw,top+ch)).resize((ww,hh),Image.NEAREST)
    d=ImageDraw.Draw(dst); d.rectangle((x0-3,y0-3,x0+ww+3,y0+hh+3),fill=(12,21,31)); dst.paste(crop,(x0,y0)); d.rectangle((x0-1,y0-1,x0+ww+1,y0+hh+1),outline=(96,176,214),width=2)
    f=font(F_TITLE,13); lab='步态特写 ×2.7 · 实际 H5 帧 · 绿圈=支撑脚接触点'; tw=d.textlength(lab,font=f); d.rectangle((x0,y0,x0+tw+12,y0+22),fill=(12,21,31)); d.text((x0+6,y0+3),lab,font=f,fill=GOLD)
    fc=s.get('footContact'); markers=[]
    if fc:
        if fc['supportFoot'] in ('left','both') and fc.get('leftWorld'):
            markers.append(('L',fc['leftWorld'],GREEN))
        if fc['supportFoot'] in ('right','both') and fc.get('rightWorld'):
            markers.append(('R',fc['rightWorld'],GREEN if fc['supportFoot']=='right' else (255,210,110)))
        for name,w,_col in markers:
            sx=640+ w['x']-s['cameraCenter']['x']; sy=47+336-(w['y']-s['cameraCenter']['y']); px=x0+(sx-left)*ww/cw; py=y0+(sy-top)*hh/ch
            if x0-10<=px<=x0+ww+10 and y0-10<=py<=y0+hh+10:
                d.ellipse((px-10,py-10,px+10,py+10),outline=GREEN,width=3); d.line((px-13,py,px+13,py),fill=GREEN,width=2); d.line((px,py-13,px,py+13),fill=GREEN,width=2)
                ff=font(F_TITLE,14); d.text((px+12,py-18),name,font=ff,fill=GREEN,stroke_width=2,stroke_fill=(10,18,26))
    # PiP bottom label
    if fc:
        side={'left':'L（左）','right':'R（右）','both':'双脚过渡'}[fc['supportFoot']]
        if fc['supportFoot']=='left' and fc.get('leftWorld'): xw=fc['leftWorld']['x']; txt=f"row {s['animationRow']} · 支撑脚 {side} · 接触世界X = {xw:.1f}"
        elif fc['supportFoot']=='right' and fc.get('rightWorld'): xw=fc['rightWorld']['x']; txt=f"row {s['animationRow']} · 支撑脚 {side} · 接触世界X = {xw:.1f}"
        else: txt=f"row {s['animationRow']} · 双脚过渡 · 支撑脚待转移"
        f2=font(F_BODY,14); tw2=d.textlength(txt,font=f2); d.rectangle((x0,y0+hh-26,x0+tw2+14,y0+hh),fill=(12,21,31)); d.text((x0+6,y0+hh-23),txt,font=f2,fill=WHITE)
    # speed/cycle badge bottom-right of PiP
    sp=s.get('speed'); cyc=s.get('cycle'); txt2=f'{sp:g}px/s · C={cyc:g}px · 16.0fps'
    f3=font(F_BODY,13); tw3=d.textlength(txt2,font=f3); d.rectangle((x0+ww-tw3-12,y0+22,x0+ww,y0+42),fill=(12,21,31)); d.text((x0+ww-tw3-6,y0+25),txt2,font=f3,fill=GOLD)
def build_video():
    takes=MAN['takes']; total=sum(t['durationSeconds'] for t in takes); shutil.rmtree(OUTDIR,ignore_errors=True); os.makedirs(OUTDIR,exist_ok=True); i=0; acc=0.0
    for idx,take in enumerate(takes):
        rec=SUMMARY['takes'][idx]; n=round(take['durationSeconds']*60); stats=rec
        for k in range(n):
            t=k/60.0; dst=page_at(take,t); header(dst,take,t,acc+t,total,stats); pip_and_markers(dst,take,t)
            dst.save(os.path.join(OUTDIR,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
        acc+=take['durationSeconds']; print(take['id'],n,round(acc,2),flush=True)
    print('TOTAL',i,round(i/60,2)); return i
def build_chart():
    Wc,Hc=1400,820; im=Image.new('RGB',(Wc,Hc),(16,24,34)); d=ImageDraw.Draw(im); ft=font(F_TITLE,24); fb=font(F_BODY,15); fs=font(F_BODY,13); fbig=font(F_TITLE,20)
    d.text((28,18),'TASK-015F-1 v2 · 支撑脚接触世界 X 净漂移（同频 4 步/秒；周期 32/40/48px）',font=ft,fill=WHITE)
    d.text((28,52),'接触点：coarse 右向图集 y=68 行 alpha≥128 鞋底轮廓中心；支撑相：左 row1..5 / 右 row5..8；参考阈值 ≤约4px（架构师建议）。',font=fs,fill=MUTED)
    x0,y0,x1,y1=80,120,880,560; d.rectangle((x0,y0,x1,y1),fill=(12,21,31),outline=(60,82,104),width=1)
    ymax=12.0
    def yy(v): return y1-(v/ymax)*(y1-y0)
    for v in range(0,13,2):
        d.line((x0,yy(v),x1,yy(v)),fill=(36,52,68),width=1); d.text((x0-34,yy(v)-8),f'{v}',font=fs,fill=(150,170,190))
    d.line((x0,yy(4),x1,yy(4)),fill=(255,180,80),width=2); d.text((x1-150,yy(4)-20),'阈值 ~4px',font=fs,fill=(255,180,80))
    groups=[('A  64/32  PASS ≤4px',[2.0,4.0,3.51]),('B  80/40  FAIL >4px',[5.0,2.0,6.11]),('C  96/48  FAIL >4px',[9.0,3.0,9.6])]
    cols=[(120,170,220),(120,220,165),(245,170,120)]; labels=['理论 左','理论 右','H5 实测最大']; gw=(x1-x0)/3
    for gi,(name,vals) in enumerate(groups):
        gx=x0+gi*gw+42; bw=48; gap=18
        for bi,v in enumerate(vals):
            bx=gx+bi*(bw+gap); by=yy(v); col=cols[bi] if not (gi==0 and bi==2) else (255,225,120)
            d.rectangle((bx,by,bx+bw,y1),fill=col); d.text((bx+4,by-20),f'{v:.2f}',font=fs,fill=WHITE)
        d.text((gx, y1+12),name,font=fbig,fill=(110,235,160) if gi==0 else (255,150,130))
    d.text((x0, y0-26),'净漂移 px（越小越好；柱= 单步/支撑相内 max-min）',font=fb,fill=WHITE)
    lx=930; d.text((lx,122),'图例',font=fbig,fill=GOLD)
    for i,l in enumerate(labels): d.rectangle((lx,158+i*28,lx+18,174+i*28),fill=cols[i]); d.text((lx+28,156+i*28),l,font=fb,fill=WHITE)
    d.text((lx,252),'结论',font=fbig,fill=GOLD)
    lines=['A（64/32）：理论 max 4.0px；H5 实测 3.51px → 达标','B（80/40）：理论 max 5.0px；H5 实测 6.11px → 超标','C（96/48）：理论 max 9.0px；H5 实测 9.60px → 明显滑步','H5 实测：真实 trace 首采样（~8ms，renderPosition），含少量采样误差。','三档均 4 步/秒、步态 16fps；生产默认仍 192px/s，本轮未改。']
    for i,sline in enumerate(lines): d.text((lx,288+i*34),'• '+sline,font=fs,fill=WHITE if i==0 else MUTED)
    d.text((28,612),'H5 代表周期接触世界 X（首周期；renderPosition 插值位置）',font=fbig,fill=GOLD)
    specs=[('A',SUMMARY['takes'][0]['perCycle'][0] if SUMMARY['takes'][0]['perCycle'] else None),('B',SUMMARY['takes'][1]['perCycle'][0] if SUMMARY['takes'][1]['perCycle'] else None),('C',SUMMARY['takes'][2]['perCycle'][0] if SUMMARY['takes'][2]['perCycle'] else None)]
    for i,(nm,cyc) in enumerate(specs):
        if not cyc: continue
        d.text((28+i*452,648),f'{nm} · 左 row1..5 X = {cyc["leftWorldX"]}',font=fs,fill=MUTED)
        d.text((28+i*452,674),f'     右 row5..8 X = {cyc["rightWorldX"]}',font=fs,fill=MUTED)
    d.text((28,730),'注：H5 逐帧首采样漂移分别 3.51 / 6.11 / 9.60 px；理论（表 + C/8 每帧位移）为 4.0 / 5.0 / 9.0 px。两种口径均显示仅 A 进入 ≤约4px。',font=fs,fill=(140,160,180))
    im.save(os.path.join(EVID,'attachments','015f1-cal-v1-drift-chart.png'))
    print('chart saved',im.size)
if __name__=='__main__':
    if '--chart' in os.sys.argv: build_chart()
    else: build_video(); build_chart()
