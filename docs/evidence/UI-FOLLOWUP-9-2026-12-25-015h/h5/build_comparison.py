#!/usr/bin/env python3
"""TASK-015H：合成修复前/后 H5 对照视频（1280x720）与并排对照（1280x408）。只读原始抓帧。"""
import json, os, shutil, sys
from PIL import Image, ImageDraw, ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE)
BASE='/tmp/motionvid-015h'; FINAL='/tmp/motionvid-015h/final'
F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'; F_BODY='/System/Library/Fonts/Hiragino Sans GB.ttc'
W,H,HBAR,GY,GH=1280,720,48,47,672
DARK=(14,22,32); GOLD=(246,205,122); WHITE=(245,247,250); MUTED=(174,188,203); ACCENT=(96,176,214)
BEFORE_COL=(240,150,110); AFTER_COL=(120,220,165)
def font(p,s): return ImageFont.truetype(p,s)
def fit(path,size,text,maxw):
    while size>9:
        f=font(path,size)
        if f.getlength(text)<=maxw: return f,size
        size-=1
    return font(path,9),9
def drawfit(d,xy,text,path,size,fill,maxw):
    f,_=fit(path,size,text,maxw); d.text(xy,text,font=f,fill=fill)
def load_man(phase): return json.load(open(os.path.join(HERE,f'{phase}-manifest.json'),encoding='utf-8'))
def take_frame(take, t):
    fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
    while lo<hi:
        mid=(lo+hi+1)//2
        if fr[mid]['ts']<=target+1e-6: lo=mid
        else: hi=mid-1
    return os.path.join(BASE,MAN_PHASE[0],'frames',take['id'],fr[lo]['file'])
MAN={}; MAN_PHASE=[None]
def game_page(phase,take,t):
    im=Image.open(os.path.join(BASE,phase,'frames',take['id'],take['frames'][min(len(take['frames'])-1, max(0, next((i for i,f in enumerate(take['frames']) if f['ts']>=take['firstFrameTs']+t), len(take['frames'])-1)))]['file'])).convert('RGB')
    return im
def page_at(phase,take,t):
    fr=take['frames']; target=take['firstFrameTs']+t; lo=0; hi=len(fr)-1
    while lo<hi:
        mid=(lo+hi+1)//2
        if fr[mid]['ts']<=target+1e-6: lo=mid
        else: hi=mid-1
    return Image.open(os.path.join(BASE,phase,'frames',take['id'],fr[lo]['file'])).convert('RGB')
def header(dst, title, subtitle, phase, progress, elapsed, total):
    d=ImageDraw.Draw(dst); d.rectangle((0,0,W,HBAR-1),fill=(12,21,31))
    drawfit(d,(18,4),title,F_TITLE,20,WHITE,W-280)
    drawfit(d,(18,27),subtitle,F_BODY,13,MUTED,W-260)
    col=BEFORE_COL if phase=='before' else AFTER_COL
    tag=('BEFORE · 修复前' if phase=='before' else 'AFTER · TASK-015H 修复后')
    tf=font(F_TITLE,13); tw=d.textlength(tag,font=tf)
    d.rectangle((W-240-tw-14,6,W-244,30),fill=(24,38,50)); d.text((W-240-tw-7,9),tag,font=tf,fill=col)
    ts=f'{int(elapsed//60):02d}:{elapsed%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'
    tf2=font(F_BODY,12); d.text((W-16-d.textlength(ts,font=tf2),29),ts,font=tf2,fill=(151,169,187))
    d.rectangle((0,HBAR-3,W,HBAR),fill=(31,45,59)); d.rectangle((0,HBAR-3,int(W*max(0,min(1,progress))),HBAR),fill=ACCENT)
def full_frames(phase):
    man=load_man(phase); takes=sorted(man['takes'],key=lambda t:(t['section'],t['id'])); total=sum(t['durationSeconds'] for t in takes)
    outdir=os.path.join(FINAL,phase); shutil.rmtree(outdir,ignore_errors=True); os.makedirs(outdir,exist_ok=True)
    i=0; acc=0.0
    for take in takes:
        n=round(take['durationSeconds']*60)
        for k in range(n):
            t=k/60.0
            page=page_at(phase,take,t)
            dst=Image.new('RGB',(W,H),DARK); dst.paste(page.crop((0,GY,W,GY+GH)),(0,HBAR))
            prefix=('BEFORE · ' if phase=='before' else 'AFTER · ')
            header(dst,prefix+take['title'],take['subtitle'],phase,(acc+t)/total,acc+t,total)
            dst.save(os.path.join(outdir,f'f-{i:05d}.jpg'),quality=90,subsampling=1); i+=1
        acc+=take['durationSeconds']; print(phase,take['id'],n,flush=True)
    print(phase,'total frames',i,'seconds',round(i/60,2)); return i
def side_by_side():
    mb=load_man('before'); ma=load_man('after')
    tb=sorted(mb['takes'],key=lambda t:(t['section'],t['id'])); ta=sorted(ma['takes'],key=lambda t:(t['section'],t['id']))
    outdir=os.path.join(FINAL,'side'); shutil.rmtree(outdir,ignore_errors=True); os.makedirs(outdir,exist_ok=True)
    total=sum(max(b['durationSeconds'],a['durationSeconds']) for b,a in zip(tb,ta))
    i=0; acc=0.0; SW,SH=1280,408; PH=336
    for b,a in zip(tb,ta):
        dur=max(b['durationSeconds'],a['durationSeconds']); n=round(dur*60)
        for k in range(n):
            t=min(k/60.0,dur-1e-4)
            pib=page_at('before',b,t); pia=page_at('after',a,t)
            dst=Image.new('RGB',(SW,SH),DARK)
            dst.paste(pib.crop((0,GY,W,GY+GH)).resize((640,PH),Image.LANCZOS),(0,60))
            dst.paste(pia.crop((0,GY,W,GY+GH)).resize((640,PH),Image.LANCZOS),(640,60))
            d=ImageDraw.Draw(dst)
            # header
            title='TASK-015H · 修复前后对照（同图集 / 同地图 / 同速度 / 同输入）'
            d.rectangle((0,0,SW,47),fill=(12,21,31)); drawfit(d,(16,4),title,F_TITLE,20,WHITE,SW-240)
            drawfit(d,(16,27),a['title']+' · '+a['subtitle'],F_BODY,13,MUTED,SW-250)
            ts=f'{int((acc+t)//60):02d}:{(acc+t)%60:04.1f} / {int(total//60):02d}:{total%60:04.1f}'
            tf2=font(F_BODY,12); d.text((SW-16-d.textlength(ts,font=tf2),27),ts,font=tf2,fill=(151,169,187))
            # badges
            for x,label,col in [(0,'BEFORE · 修复前',BEFORE_COL),(640,'AFTER · TASK-015H',AFTER_COL)]:
                f=font(F_TITLE,17); tw=d.textlength(label,font=f)
                d.rectangle((x+8,66,x+8+tw+16,96),fill=(12,21,31)); d.text((x+16,69),label,font=f,fill=col)
            d.line((639,60,639,396),fill=(90,110,130),width=2)
            d.rectangle((0,SH-4,SW,SH),fill=(31,45,59)); d.rectangle((0,SH-4,int(SW*min(1,(acc+t)/total)),SH),fill=ACCENT)
            dst.save(os.path.join(outdir,f'f-{i:05d}.jpg'),quality=90,subsampling=1); i+=1
        acc+=dur
    print('side total frames',i,'seconds',round(i/60,2)); return i
def contact_sheet():
    # paired frames: (takeIndex, t) from before/after; 2 rows x 6? choose 10 pairs
    mb=load_man('before'); ma=load_man('after'); tb=sorted(mb['takes'],key=lambda t:(t['section'],t['id'])); ta=sorted(ma['takes'],key=lambda t:(t['section'],t['id']))
    picks=[(0,1.0,'① 固定镜头右移 1.0s'),(0,2.9,'① 固定镜头右移 2.9s'),(1,0.5,'② 八方向·右'),(4,0.5,'② 八方向·左'),(9,1.0,'③ 反向中'),(9,3.2,'③ 连续转弯'),(10,1.6,'④ 长距离跟随'),(11,1.2,'⑤ 主角 vs 顾客')]
    cw,ch=640,336; cap=28; pad=10; rows=len(picks)
    sheet=Image.new('RGB',(2*(cw+pad)+pad, rows*(ch+cap+pad)+pad),(12,20,30)); d=ImageDraw.Draw(sheet); f=font(F_BODY,16)
    for r,(ti,t,lab) in enumerate(picks):
        for c,(phase,takes,ttl) in enumerate([('before',tb,'BEFORE'),('after',ta,'AFTER')]):
            page=page_at(phase,takes[ti],min(t,takes[ti]['durationSeconds']-1e-4)); im=page.crop((0,GY,W,GY+GH)).resize((cw,ch))
            x=pad+c*(cw+pad); y=pad+r*(ch+cap+pad); sheet.paste(im,(x,y))
            d.text((pad+c*(cw+pad)+4,y+ch+4),f'{ttl} · {lab}',font=f,fill=(BEFORE_COL if phase=='before' else AFTER_COL))
    sheet.save(os.path.join(EVID,'attachments','015h-before-after-contact-sheet.jpg'),quality=88,subsampling=1); print('contact sheet',sheet.size)
if __name__=='__main__':
    if '--contact' in sys.argv:
        contact_sheet(); sys.exit(0)
    full_frames('before'); full_frames('after'); side_by_side(); contact_sheet()
