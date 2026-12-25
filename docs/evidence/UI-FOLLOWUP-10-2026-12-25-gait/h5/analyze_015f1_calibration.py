#!/usr/bin/env python3
"""TASK-015F-1 v2：从真实 H5 trace 计算支撑脚接触世界X漂移（取每帧首次采样；renderPosition + footContact）。
支撑相定义（与 PlayerFootContact.ts 一致）：左脚承重 row1..5（row1 接触→row5 离地/双接触）；右脚承重 row5..8。
"""
import json, math, os, sys
HERE=os.path.dirname(os.path.abspath(__file__)); TAG=os.environ.get('TAG','015f1-cal-v1')
man=json.load(open(os.path.join(HERE,f'{TAG}-manifest.json'),encoding='utf-8'))
out={'tag':TAG,'method':'真实 H5 trace（~16ms 采样；每帧取首次采样；世界X 取 footContact.leftWorld/rightWorld.x；renderPosition 插值位置）；支撑相：左 row1..5 / 右 row5..8；理论值按每帧位移 d=C/8。','takes':[]}
for take in man['takes']:
 tr=take['trace']; rowchanges=[]; last=None
 for s in tr:
  if s['animationMoving'] and s['animationRow']!=last:
   rowchanges.append(s); last=s['animationRow']
  elif not s['animationMoving']: last=None
 cycles=[]; cur=[]
 for s in rowchanges:
  r=s['animationRow']
  if r==1:
   if cur: cycles.append(cur)
   cur=[s]
  elif cur and r==len(cur)+1:
   cur.append(s)
  elif cur:
   # 非顺序（被采样漏帧等）：结束当前不完整 cycle
   cycles.append(cur); cur=[]
 if cur: cycles.append(cur)
 complete=[c for c in cycles if [x['animationRow'] for x in c]==[1,2,3,4,5,6,7,8]]
 records=[]
 for c in complete:
  byrow={x['animationRow']:x for x in c}
  left=[byrow[r]['footContact']['leftWorld']['x'] for r in range(1,6) if byrow[r].get('footContact') and byrow[r]['footContact'].get('leftWorld')]
  right=[byrow[r]['footContact']['rightWorld']['x'] for r in range(5,9) if byrow[r].get('footContact') and byrow[r]['footContact'].get('rightWorld')]
  if len(left)==5 and len(right)==4:
   records.append({'leftWorldX':[round(x,2) for x in left],'rightWorldX':[round(x,2) for x in right],'leftDriftPx':round(max(left)-min(left),2),'rightDriftPx':round(max(right)-min(right),2)})
 maxleft=max([r['leftDriftPx'] for r in records],default=None); maxright=max([r['rightDriftPx'] for r in records],default=None)
 t=complete[0] if complete else []
 d=float(take['trace'][0].get('cycle',64))/8.0
 theo={'frameStepPx':d,'leftDriftPx':round(max([(r-1)*d+29.5, (r-1)*d+24.5, (r-1)*d+22.5, (r-1)*d+16.5, (r-1)*d+14.5])-min([(r-1)*d+29.5, (r-1)*d+24.5, (r-1)*d+22.5, (r-1)*d+16.5, (r-1)*d+14.5]),2) if False else None}
 # simple exact theoretical
 lx=[29.5,24.5,22.5,16.5,14.5]; rx=[29.5,26.5,20.5,14.5]
 lw=[i*d+lx[i] for i in range(5)]; rw=[(i+4)*d+rx[i] for i in range(4)]
 theo={'frameStepPx':d,'leftWorldX':[round(x,2) for x in lw],'rightWorldX':[round(x,2) for x in rw],'leftDriftPx':round(max(lw)-min(lw),2),'rightDriftPx':round(max(rw)-min(rw),2)}
 vmax=max(math.hypot(s['velocity']['x'],s['velocity']['y']) for s in tr)
 rec={'id':take['id'],'fps':take['avgFps'],'durationSeconds':take['durationSeconds'],'speed':take['trace'][-1]['speed'],'cyclePx':take['trace'][-1]['cycle'],'cadenceStepsPerSec':round(take['trace'][-1]['speed']/(take['trace'][-1]['cycle']/2),2),'animFps':round(8*take['trace'][-1]['speed']/take['trace'][-1]['cycle'],2),'vmax':round(vmax,2),'startX':round(tr[0]['position']['x'],2),'endX':round(tr[-1]['position']['x'],2),'completeCycles':len(complete),'partialCyclesSkipped':len(cycles)-len(complete),'perCycle':records,'h5MaxLeftDriftPx':maxleft,'h5MaxRightDriftPx':maxright,'h5MaxDriftPx':max([x for x in (maxleft,maxright) if x is not None],default=None),'theoretical':theo,'footContactPresent':sum(1 for s in tr if s.get('footContact'))}
 out['takes'].append(rec)
 print(take['id'],json.dumps({k:rec[k] for k in ['speed','cyclePx','cadenceStepsPerSec','animFps','completeCycles','h5MaxDriftPx','h5MaxLeftDriftPx','h5MaxRightDriftPx','theoretical']},ensure_ascii=False))
 if records:
  print('  first cycle left',records[0]['leftWorldX'],'right',records[0]['rightWorldX'])
json.dump(out,open(os.path.join(HERE,f'{TAG}-summary.json'),'w'),ensure_ascii=False,indent=1); print('saved',f'{TAG}-summary.json')
