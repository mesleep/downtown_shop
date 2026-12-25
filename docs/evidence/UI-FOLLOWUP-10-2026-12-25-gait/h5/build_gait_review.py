#!/usr/bin/env python3
"""TASK-015I 步态审核：H5 原始抓帧 → 带步态特写 PiP 的审核视频 + 对照联系表。"""
import json, os, shutil, sys
from PIL import Image, ImageDraw, ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..'))
TAG=os.environ.get('TAG','015i-base-step-v1'); RAW=f'/tmp/gaitvid/{TAG}/frames'; FINAL=f'/tmp/gaitvid/{TAG}/final'
MAN=json.load(open(os.path.join(HERE,f'{TAG}-manifest.json'),encoding='utf-8'))
W,H,HBAR=1280,720,48; DARK=(14,22,32); GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACCENT=(96,176,214)
F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'; F_BODY='/System/Library/Fonts/Hiragino Sans GB.ttc'
def font(p,s): return ImageFont.truetype(p,s)
def fit(path,size,text,maxw):
    while size>9:
        f=font(path,size)
        if f.getlength(text)<=maxw: return f
        size-=1
    return font(path,9)
def drawfit(d,xy,text,path,size,fill,maxw):
    d.text(xy,text,font=fit(path,size,text,maxw),fill=fill)
def page_at(take,t):
    fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
    while lo<hi:
        mid=(lo+hi+1)//2
        if fr[mid]['ts']<=target+1e-6: lo=mid
        else: hi=mid-1
    return Image.open(os.path.join(RAW,take['id'],fr[lo]['file'])).convert('RGB')
def trace_at(take,t):
    target=take['firstFrameTs']+t; tr=take.get('trace',[])
    if not tr: return None
    # nearest sample by time (trace ts is epoch seconds)
    import bisect
    ts=[s['ts'] for s in tr]; i=bisect.bisect_left(ts,target); cand=[]
    for j in (i-1,i): 
        if 0<=j<len(tr): cand.append(tr[j])
    return min(cand,key=lambda s:abs(s['ts']-target)) if cand else None
def screen_of(s):
    if s is None: return None
    return (640 + s['renderPosition']['x'] - s['cameraCenter']['x'], 47 + 336 - (s['renderPosition']['y'] - s['cameraCenter']['y']))
def header(dst,title,subtitle,elapsed,total,tag='TASK-015I · 待架构师审核'):
    d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HBAR-1),fill=(12,21,31))
    drawfit(d,(18,4),title,F_TITLE,20,WHITE,W-320); drawfit(d,(18,27),subtitle,F_BODY,13,MUTED,W-310)
    tf=font(F_TITLE,13); tw=d.textlength(tag,font=tf); d.rectangle((W-260-tw-14,6,W-244,30),fill=(24,38,50)); d.text((W-260-tw-7,9),tag,font=tf,fill=GOLD)
    ts=f'{int(elapsed//60):02d}:{elapsed%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'; tf2=font(F_BODY,12); d.text((W-16-d.textlength(ts,font=tf2),29),ts,font=tf2,fill=(151,169,187))
    d.rectangle((0,HBAR-3,W,HBAR),fill=(31,45,59)); d.rectangle((0,HBAR-3,int(W*max(0,min(1,elapsed/total))),HBAR),fill=ACCENT)
def pip(dst, take, t, box=(18,62,300,384)):
    s=trace_at(take,t); p=screen_of(s)
    if p is None: return
    x0,y0,ww,hh=box; cx,cy=int(round(p[0])),int(round(p[1]))
    cw,ch=112,134; left=int(cx-cw/2); top=int(cy-ch/2-14); left=max(4,min(1280-cw-4,left)); top=max(50,min(720-ch-4,top))
    # page_at already raw 1280x720
    crop=page_at(take,t).crop((left,top,left+cw,top+ch)).resize((ww,hh),Image.NEAREST)
    d=ImageDraw.Draw(dst); d.rectangle((x0-3,y0-3,x0+ww+3,y0+hh+3),fill=(12,21,31)); dst.paste(crop,(x0,y0)); d.rectangle((x0-1,y0-1,x0+ww+1,y0+hh+1),outline=(96,176,214),width=2)
    f=font(F_TITLE,13); lab='步态特写 ×2.7 · 实际 H5 帧'; tw=d.textlength(lab,font=f); d.rectangle((x0,y0,x0+tw+12,y0+22),fill=(12,21,31)); d.text((x0+6,y0+3),lab,font=f,fill=GOLD)
def build_review():
    takes=sorted(MAN['takes'], key=lambda t:(t['section'],t['id'])); total=sum(t['durationSeconds'] for t in takes)
    out=os.path.join(FINAL,'review'); shutil.rmtree(out,ignore_errors=True); os.makedirs(out,exist_ok=True); i=0; acc=0.0
    for take in takes:
        n=round(take['durationSeconds']*60)
        for k in range(n):
            t=k/60.0; page=page_at(take,t); dst=page.copy()
            header(dst,take['title'],take['subtitle'],acc+t,total); pip(dst,take,t)
            dst.save(os.path.join(out,f'f-{i:05d}.jpg'),quality=91,subsampling=1); i+=1
        acc+=take['durationSeconds']; print('review',take['id'],n,flush=True)
    print('review frames',i,'seconds',round(i/60,2)); return i
def build_cycle_sheet():
    sheet=Image.open(os.path.join(ROOT,'assets/resources/art/coarse/characters/player/sheet.png')).convert('RGBA')
    dirs=['下','左下','左','左上','上','右上','右','右下']; seq=[1,0,3,0]; beats=['A 迈步','站姿','B 迈步','站姿']
    S=3; cw,ch=48*S,72*S; pad=8; cols=4; rows=8; lab=28
    out=Image.new('RGB',(cols*(cw+pad)+pad+130, rows*(ch+lab+pad)+pad+70),(16,24,34)); d=ImageDraw.Draw(out)
    f=font(F_BODY,18); ft=font(F_TITLE,22); fs=font(F_BODY,14)
    d.text((14,10),'TASK-015I · 八方向“步 → 站 → 步 → 站”四拍（200ms/拍，整周期 800ms = 192px/s 下 153.6px）',font=ft,fill=WHITE)
    d.text((14,40),'来源：现有 coarse 图集（row0 站姿 + row1 左脚接触/row3 右脚接触）；参考 Stardew Valley Wiki Walking: R1F1,R1F2,R1F1,R1F3（每帧 200ms）',font=fs,fill=MUTED)
    for c,b in enumerate(beats): d.text((14+130+c*(cw+pad)+cw//2-40,72),b,font=f,fill=GOLD)
    for r,dn in enumerate(dirs):
        y=70+lab+r*(ch+lab+pad)
        d.text((14,y+ch//2-12),dn,font=ft,fill=GOLD)
        for c,row in enumerate(seq):
            cell=sheet.crop((r*48,row*72,(r+1)*48,(row+1)*72)).resize((cw,ch),Image.NEAREST)
            out.paste(cell,(130+pad+c*(cw+pad),y),cell)
            d.text((130+pad+c*(cw+pad)+4,y+ch+3),f'row{row}'+('（base，moving 仍为 true）' if row==0 else ''),font=fs,fill=(160,180,198) if row==0 else MUTED)
    out.save(os.path.join(EVID,'attachments',f'{TAG}-8dir-4beat-strip.jpg'),quality=90,subsampling=1); print('cycle sheet',out.size)
def build_before_after_strip():
    sheet=Image.open(os.path.join(ROOT,'assets/resources/art/coarse/characters/player/sheet.png')).convert('RGBA'); import math
    old=[1,2,3,4]; new=[1,0,3,0]; t=0.8; step=0.05; n=int(t/step)
    S=3; cw,ch=48*S,72*S; rows=2
    out=Image.new('RGB',(n*cw, rows*(ch+40)+60),(16,24,34)); d=ImageDraw.Draw(out); ft=font(F_TITLE,22); fs=font(F_BODY,14); f=font(F_BODY,16)
    d.text((12,8),'旧：4 张跨步连播 @ 12fps（64px/周期 → 6 步/秒）   vs   TASK-015I：步→站→步→站 @ 200ms/拍（153.6px/周期 → 2.5 步/秒）',font=ft,fill=WHITE)
    d.text((12,36),'同一张 coarse 图集，仅改变相位映射/步频；实机效果见审核视频（离线合成仅作时序对照）。',font=fs,fill=MUTED)
    for r,(name,seq,cyc) in enumerate([('旧 4 帧连播 12fps',old,64),('新 4 拍 200ms/拍',new,153.6)]):
        y0=64+r*(ch+40)
        for i in range(n):
            tt=i*step; phase=(192*tt/cyc)%1.0; row=seq[min(len(seq)-1,int(phase*len(seq)))]
            im=sheet.crop((6*48,row*72,7*48,(row+1)*72)).resize((cw,ch),Image.NEAREST); out.paste(im,(i*cw,y0+22),im)
            d.text((i*cw+4,y0+4),f'{tt:.2f}s r{row}',font=fs,fill=(180,196,210))
        d.text((12,y0+24+ch//2-12),name,font=ft,fill=GOLD)
    out.save(os.path.join(EVID,'attachments',f'{TAG}-old-vs-new-cycle-strip.jpg'),quality=90,subsampling=1); print('before-after strip',out.size)
if __name__=='__main__':
    if '--sheets' in sys.argv: build_cycle_sheet(); build_before_after_strip()
    else: build_review(); build_cycle_sheet(); build_before_after_strip()
