#!/usr/bin/env python3
"""TASK-015F-3 最终效率 + NPC同屏摘要：读 015f3-npc-eff-final-manifest.json，输出 efficiency / npc。"""
import json,os,math
HERE=os.path.dirname(os.path.abspath(__file__)); TAG=os.environ.get('TAG','015f3-npc-eff-final'); m=json.load(open(os.path.join(HERE,f'{TAG}-manifest.json'),encoding='utf-8'))
out={'tag':TAG,'setup':m.get('setup',{}),'efficiency':[],'npc':None}
for t in m['takes']:
 tr=t['trace']; mv=[s for s in tr if s['animationMoving']]; first=mv[0]; last=mv[-1]
 if t['id'].startswith('eff-'):
  sp=first.get('speed'); cy=first.get('cycle'); x0=first['position']['x']; x1=last['position']['x']; ts0=t['firstFrameTs']
  tm1400=None
  for i,s in enumerate(tr):
   if s['position']['x']>=1400:
    if i==0: tm1400=s['ts']-ts0
    else:
     p=tr[i-1]; dx=s['position']['x']-p['position']['x']; frac=(1400-p['position']['x'])/dx if dx>0 else 0; tm1400=(p['ts']+frac*(s['ts']-p['ts']))-ts0
    break
  dm=last['ts']-first['ts']; ph=0.0
  for a,b in zip(mv,mv[1:]):
   d=b['animationPhaseCycles']-a['animationPhaseCycles']
   if d < -0.5: d+=1.0
   elif d > 0.5: d-=1.0
   ph+=d
  ep=(x1-x0)/dm if dm>0 else None
  out['efficiency'].append({'id':t['id'],'commandSpeed':sp,'cycle':cy,'startX':round(x0,2),'endX':round(x1,2),'y':first['position']['y'],'durationMoving':round(dm,3),'endpointSpeed':round(ep,2) if ep else None,'timeToX1400':round(tm1400,2) if tm1400 is not None else None,'avgSpeedToX1400':round(500/tm1400,2) if tm1400 else None,'phaseAdvance':round(ph,3),'cyclesPerSec':round(ph/dm,3),'stepsPerSec':round(2*ph/dm,2),'zeroIdle':sum(1 for s in mv if s['animationRow']==0),'rows':sorted(set(s['animationRow'] for s in mv)),'frames':t['frameCount'],'fps':t['avgFps']})
 else:
  before=m.get('setup',{}).get('customersBefore'); after=m.get('setup',{}).get('customersAfter') or t.get('npcAfter')
  out['npc']={'id':t['id'],'frames':t['frameCount'],'fps':t['avgFps'],'durationSeconds':t['durationSeconds'],'cols':sorted(set(s['animationColumn'] for s in mv)),'rows':sorted(set(s['animationRow'] for s in mv)),'movingSamples':len(mv),'zeroIdle':sum(1 for s in mv if s['animationRow']==0),'facingSwitches':sum(1 for i in range(1,len(tr)) if tr[i]['facing']!=tr[i-1]['facing']),'cameraModes':{k:sum(1 for s in tr if s.get('cameraMode')==k) for k in set(s.get('cameraMode') for s in tr)},'customerBefore':before,'customerAfter':after,'waitedMs':m.get('setup',{}).get('waitedMs'),'sameCustomer':bool(before and after and before['cs'] and after['cs'] and before['cs'][0]['id']==after['cs'][0]['id']),'statusBefore':before['cs'][0]['status'] if before and before['cs'] else None,'statusAfter':after['cs'][0]['status'] if after and after['cs'] else None}
print(json.dumps(out,ensure_ascii=False,indent=1)); json.dump(out,open(os.path.join(HERE,f'{TAG}-summary.json'),'w'),ensure_ascii=False,indent=1); print('saved')
