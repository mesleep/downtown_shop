#!/usr/bin/env python3
"""TASK-015F-1 v3：对称支撑阶段统计（姿态切换点漂移 + 完整承重阶段渲染漂移），并与旧 A(v2) 对照。
- 左承重：row1(接触)→row5(离地)，含 row1..5 的 leftWorld；右承重：row5(接触)→row8(上升)→下一周期 row1(离地)，含 rightWorld。
- 姿态切换点漂移：每个动画帧首次采样点（root 渲染位置 + 接触点）的世界X max-min。
- 完整承重阶段渲染漂移：真实 trace 每个采样（~7ms 均值）的接触世界X max-min（含每帧显示期间根节点仍移动的 4px）。
- trace 里的 footContact 由录制时的 PlayerFootContact 表+renderPosition 生成；旧 A 使用 v2 录制时已固化的旧表值。
"""
import json,os,math,sys
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); TAG=os.environ.get('TAG','015f1-v3')

def first_samples(take):
 tr=take['trace']; out=[]; last=None
 for s in tr:
  if s['animationMoving'] and s['animationRow']!=last:
   if s.get('footContact'): out.append(s)
   last=s['animationRow']
  elif not s['animationMoving']: last=None
 return out

def split_cycles(fs):
 cycles=[]; cur=[]
 for s in fs:
  r=s['animationRow']
  if r==1:
   if cur: cycles.append(cur)
   cur=[s]
  elif cur and r==len(cur)+1: cur.append(s)
  elif cur: cycles.append(cur); cur=[]
 if cur: cycles.append(cur)
 return [c for c in cycles if [x['animationRow'] for x in c]==[1,2,3,4,5,6,7,8]]

def boundary_stats(take):
 fs=first_samples(take); cyc=split_cycles(fs); L=[]; R=[]
 for i,c in enumerate(cyc):
  lx=[c[r-1]['footContact']['leftWorld']['x'] for r in range(1,6)]
  L.append({'worldX':[round(x,2) for x in lx],'driftPx':round(max(lx)-min(lx),2)})
  if i+1<len(cyc):
   rc=[c[r-1]['footContact'] for r in range(5,9)]+[cyc[i+1][0]['footContact']]
   if all(x.get('rightWorld') for x in rc):
    rx=[x['rightWorld']['x'] for x in rc]
    R.append({'worldX':[round(x,2) for x in rx],'driftPx':round(max(rx)-min(rx),2)})
 return {'cycles':len(cyc),'leftPhases':L,'rightPhases':R,'maxLeftDriftPx':max([x['driftPx'] for x in L],default=None),'maxRightDriftPx':max([x['driftPx'] for x in R],default=None)}

def moving_spans(take):
 """按 row 转换切出完整 left/right 承重阶段（真实 trace 采样；含完整渲染过程）。
 left: row1 起点 → row6 前；right: row5 起点 → 下一周期 row2 前（含 row5..8 + next row1）。"""
 if take['id']=='02-v3-start-stop-reverse': return [],[]
 tr=[s for s in take['trace'] if s['animationMoving'] and s.get('footContact')]
 outL=[];outR=[]; startL=None; startR=None
 for i,s in enumerate(tr):
  r=s['animationRow']; prev=tr[i-1]['animationRow'] if i>0 else None
  if prev is not None and r!=prev:
   if r==1: startL=i
   if r==6 and startL is not None:
    vals=[x['footContact']['leftWorld']['x'] for x in tr[startL:i] if x['footContact'].get('leftWorld')]
    rows=[x['animationRow'] for x in tr[startL:i]]
    if set(rows)=={1,2,3,4,5} and len(vals)>=5: outL.append({'rows':'1..5','samples':len(vals),'driftPx':round(max(vals)-min(vals),2),'min':round(min(vals),2),'max':round(max(vals),2)})
    startL=None
   if r==5: startR=i
   if r==2 and startR is not None:
    vals=[x['footContact']['rightWorld']['x'] for x in tr[startR:i] if x['footContact'].get('rightWorld')]
    rows=[x['animationRow'] for x in tr[startR:i]]
    if set(rows)=={1,5,6,7,8} and len(vals)>=5: outR.append({'rows':'5..8→next1','samples':len(vals),'driftPx':round(max(vals)-min(vals),2),'min':round(min(vals),2),'max':round(max(vals),2)})
    startR=None
  if not s['animationMoving']: startL=startR=None
 return outL,outR

def basic(take):
 tr=take['trace']; vmax=max(math.hypot(s['velocity']['x'],s['velocity']['y']) for s in tr)
 rows=sorted(set(s['animationRow'] for s in tr if s['animationMoving'])); zero_idle=sum(1 for s in tr if s['substeps']==0 and math.hypot(s['velocity']['x'],s['velocity']['y'])>1 and not s['animationMoving'])
 speeds=sorted(set(round(s.get('speed',0),1) for s in tr)); cycles=sorted(set(s.get('cycle',0) for s in tr))
 return {'id':take['id'],'fps':take['avgFps'],'durationSeconds':take['durationSeconds'],'vmax':round(vmax,2),'startX':round(tr[0]['position']['x'],2),'endX':round(tr[-1]['position']['x'],2),'rowsMoving':rows,'zeroIdle':zero_idle,'speeds':speeds,'cycles':cycles,'footContactCount':sum(1 for s in tr if s.get('footContact')),'traceSamples':len(tr),'cameraModes':sorted(set(s.get('cameraMode','') for s in tr))}

def compact(take):
 b=basic(take)
 skip=None
 if take['id']=='02-v3-start-stop-reverse':
  skip='反向/加减速测试不是稳态右向；按支撑周期完整性规则跳过不完整周期（只统计 basic 与反向连续性），不再计算边界/全渲染漂移'
 if skip:
  return {'basic':b,'boundary':{'skipped':skip,'cycles':0,'maxLeftDriftPx':None,'maxRightDriftPx':None,'leftPhases':[],'rightPhases':[]},'fullRender':{'skipped':skip,'left':[],'right':[],'maxLeftDriftPx':None,'maxRightDriftPx':None,'countLeft':0,'countRight':0}}
 bs=boundary_stats(take); L,R=moving_spans(take)
 return {'basic':b,'boundary':bs,'fullRender':{'left':L,'right':R,'maxLeftDriftPx':max([x['driftPx'] for x in L],default=None),'maxRightDriftPx':max([x['driftPx'] for x in R],default=None),'countLeft':len(L),'countRight':len(R)}}

man=json.load(open(os.path.join(HERE,f'{TAG}-manifest.json'),encoding='utf-8')); out={'tag':TAG,'definitions':{'boundary':'每动画帧首次采样（姿态切换点）世界X max-min；左脚 row1..5，右脚 row5..8+下一周期 row1（对称）','fullRender':'真实 trace 全部采样（~7ms）的接触世界X max-min；包含一帧显示期间根节点仍前移4px + 姿态切换点漂移；仅连续性完整的承重阶段','oldA':'v2 素材在 015f1-cal-v1 01-cal-v64-C32 的 trace（旧接触点表：左29.5/24.5/22.5/16.5/14.5；右29.5/26.5/20.5/14.5；row1右15.5）'},'takes':[]}
# old A
oldman=json.load(open(os.path.join(HERE,'015f1-cal-v1-manifest.json'),encoding='utf-8')); oldt=[t for t in oldman['takes'] if t['id']=='01-cal-v64-C32'][0]
out['oldA']=compact(oldt)
print('OLD A',json.dumps({'basic':out['oldA']['basic'],'boundary':{'maxL':out['oldA']['boundary']['maxLeftDriftPx'],'maxR':out['oldA']['boundary']['maxRightDriftPx'],'n':out['oldA']['boundary']['cycles']},'fullRender':{'maxL':out['oldA']['fullRender']['maxLeftDriftPx'],'maxR':out['oldA']['fullRender']['maxRightDriftPx']}},ensure_ascii=False))
for take in man['takes']:
 rec=compact(take); out['takes'].append(rec)
 print(take['id'],json.dumps({'basic':{k:rec['basic'][k] for k in ['fps','durationSeconds','vmax','rowsMoving','zeroIdle','speeds','cycles','startX','endX','traceSamples','cameraModes']},'boundary':{'maxL':rec['boundary']['maxLeftDriftPx'],'maxR':rec['boundary']['maxRightDriftPx']},'fullRender':{'maxL':rec['fullRender']['maxLeftDriftPx'],'maxR':rec['fullRender']['maxRightDriftPx'],'nL':rec['fullRender']['countLeft'],'nR':rec['fullRender']['countRight']}},ensure_ascii=False))
json.dump(out,open(os.path.join(HERE,f'{TAG}-summary.json'),'w'),ensure_ascii=False,indent=1); print('saved',f'{TAG}-summary.json')
