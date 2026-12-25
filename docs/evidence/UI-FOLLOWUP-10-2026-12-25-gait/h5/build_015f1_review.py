#!/usr/bin/env python3
"""TASK-015F-1 第二轮审核片：0–4s 015I v1 旧步态；4–8s 新八帧@192；8–12s @128；12–16s @102.4；16–20s 起步/停止/反向（左=prototype-mirror）。
每段：正常 1280×720 实机 + 左上 ×2.7 步态特写 PiP（实际 H5 帧，按 trace 位置裁剪，带当前步态帧号）。"""
import json, os, shutil, sys, bisect
from PIL import Image, ImageDraw, ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..'))
OLD_MAN=os.path.join(EVID,'h5','015i-base-step-v1-manifest.json'); OLD_RAW='/tmp/gaitvid/015i-base-step-v1/frames'
NEW_MAN=os.path.join(HERE,'015f1-v1-manifest.json'); NEW_RAW='/tmp/gaitvid/015f1-v1/frames'
OUTDIR='/tmp/gaitvid/015f1-v1/final/review'; TAG='015F-1 · 待架构师二审'
W,H,HBAR=1280,720,48; DARK=(14,22,32); GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACCENT=(96,176,214)
F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'; F_BODY='/System/Library/Fonts/Hiragino Sans GB.ttc'
def font(p,s): return ImageFont.truetype(p,s)
def drawfit(d,xy,text,path,size,fill,maxw):
    while size>9:
        f=font(path,size)
        if f.getlength(text)<=maxw: d.text(xy,text,font=f,fill=fill); return
        size-=1
    d.text(xy,text,font=font(path,9),fill=fill)
def load(manp,raw):
    m=json.load(open(manp,encoding='utf-8')); return {t['id']:t for t in m['takes']},raw
def page_at(take,raw,t):
    fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
    while lo<hi:
        mid=(lo+hi+1)//2
        if fr[mid]['ts']<=target+1e-6: lo=mid
        else: hi=mid-1
    return Image.open(os.path.join(raw,take['id'],fr[lo]['file'])).convert('RGB')
def trace_at(take,t):
    tr=take.get('trace',[])
    if not tr: return None
    ts=[s['ts'] for s in tr]; i=bisect.bisect_left(ts,take['firstFrameTs']+t); cand=[]
    for j in (i-1,i):
        if 0<=j<len(tr): cand.append(tr[j])
    return min(cand,key=lambda s:abs(s['ts']-t)) if cand else None
SEGMENTS=[]
def add(tag,title,subtitle,take,raw=None,pre=''):
    SEGMENTS.append({'label':tag,'title':title,'subtitle':subtitle,'take':take,'raw':raw or NEW_RAW,'pre':pre})
old,_=load(OLD_MAN,OLD_RAW); new,_=load(NEW_MAN,NEW_RAW)
add('① 旧 v1 对照','① 015I v1 旧步态（4 帧 + 站姿拍间；仅作对照，不通过）','015I v1：步→站→步→站 @200ms/拍；本段 3.85s（仅用于与下方新八帧比较；不是 015F 候选）',old['01-fixed-right-3s'],OLD_RAW)
add('② 新八帧 @192px/s','② 015F-1 新八帧 @192px/s（默认生产速度；24fps；L=32 C=64）','新主角向右 9 帧原型（idle+8 步态）；固定镜头（诊断冻结）；右 3.0s → 松开 0.35s',new['01-new-right-192'])
add('③ 新八帧 @128px/s','③ 015F-1 新八帧 @128px/s（运行时覆盖；16fps；L=32 C=64）','同地图/同输入；生产默认仍 192px/s；仅录制时覆盖 motionTuning.maxSpeedPxPerSecond',new['02-new-right-128'])
add('④ 新八帧 @102.4px/s','④ 015F-1 新八帧 @102.4px/s（运行时覆盖；12.8fps；L=32 C=64）','同地图/同输入；生产默认仍 192px/s；仅录制时覆盖 motionTuning.maxSpeedPxPerSecond',new['03-new-right-1024'])
add('⑤ 起步/停止/反向','⑤ 新八帧：起步 / 停止 / 反向（左向 = prototype-mirror 临时水平镜像）','右 0.7s → 停 0.35s → 右 0.45s → 立即反向左 1.1s → 停 0.4s；镜像是 015F-1 临时测试，不代表正式左向美术',new['04-new-start-stop-reverse'])
total=sum(s['take']['durationSeconds'] for s in SEGMENTS)
def screen_pos(s):
    return (640+s['renderPosition']['x']-s['cameraCenter']['x'], 47+336-(s['renderPosition']['y']-s['cameraCenter']['y']))
def header(dst,seg,elapsed,progress):
    d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HBAR-1),fill=(12,21,31))
    drawfit(d,(18,4),seg['title'],F_TITLE,20,WHITE,W-300); drawfit(d,(18,27),seg['subtitle'],F_BODY,13,MUTED,W-310)
    tf=font(F_TITLE,13); tw=d.textlength(TAG,font=tf); d.rectangle((W-240-tw-14,6,W-244,30),fill=(24,38,50)); d.text((W-240-tw-7,9),TAG,font=tf,fill=GOLD)
    ts=f'{int(elapsed//60):02d}:{elapsed%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'; tf2=font(F_BODY,12); d.text((W-16-d.textlength(ts,font=tf2),29),ts,font=tf2,fill=(151,169,187))
    d.rectangle((0,HBAR-3,W,HBAR),fill=(31,45,59)); d.rectangle((0,HBAR-3,int(W*max(0,min(1,progress))),HBAR),fill=ACCENT)
def pip(dst,seg,t):
    tk=seg['take']; s=trace_at(tk,t); p=screen_pos(s) if s else (640,383)
    x0,y0,ww,hh=18,62,300,384; cx,cy=int(round(p[0])),int(round(p[1])); cw,ch=112,134
    left=max(4,min(1280-cw-4,int(cx-cw/2))); top=max(50,min(720-ch-4,int(cy-ch/2-14)))
    crop=page_at(tk,seg['raw'],t).crop((left,top,left+cw,top+ch)).resize((ww,hh),Image.NEAREST)
    d=ImageDraw.Draw(dst); d.rectangle((x0-3,y0-3,x0+ww+3,y0+hh+3),fill=(12,21,31)); dst.paste(crop,(x0,y0)); d.rectangle((x0-1,y0-1,x0+ww+1,y0+hh+1),outline=(96,176,214),width=2)
    f=font(F_TITLE,13); lab='步态特写 ×2.7 · 实际 H5 帧'; tw=d.textlength(lab,font=f); d.rectangle((x0,y0,x0+tw+12,y0+22),fill=(12,21,31)); d.text((x0+6,y0+3),lab,font=f,fill=GOLD)
    if s:
        if s['animationMoving']: fl=f"帧 row {s['animationRow']} / {s['animationFrame']}  ·  {s['animationState']}"
        else: fl='idle row 0'
        sp=s.get('speed'); txt=f'{fl}' + (f'  ·  {sp:g}px/s' if isinstance(sp,(int,float)) else '')
        f2=font(F_BODY,14); tw2=d.textlength(txt,font=f2); d.rectangle((x0,y0+hh-26,x0+tw2+14,y0+hh),fill=(12,21,31)); d.text((x0+6,y0+hh-23),txt,font=f2,fill=WHITE)
    # prototype mirror badge on reverse take
    if 'prototype-mirror' in seg['title'] and t>=0:
        pass
def build():
    shutil.rmtree(OUTDIR,ignore_errors=True); os.makedirs(OUTDIR,exist_ok=True); i=0; acc=0.0
    for seg in SEGMENTS:
        tk=seg['take']; n=round(tk['durationSeconds']*60)
        for k in range(n):
            t=k/60.0; dst=page_at(tk,seg['raw'],t); header(dst,seg,acc+t,(acc+t)/total); pip(dst,seg,t)
            dst.save(os.path.join(OUTDIR,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
        acc+=tk['durationSeconds']; print(seg['label'],n,round(acc,2),flush=True)
    print('TOTAL',i,'frames',round(i/60,2),'s'); return i
if __name__=='__main__': build()
