#!/usr/bin/env python3
"""TASK-015F-3 八方向控制/相位分析：列↔facing、moving/idle、相位推进、转向/180°/起步停止、斜向归一化、贴墙。"""
import json,os,math,sys
from collections import Counter
HERE=os.path.dirname(os.path.abspath(__file__)); TAG=os.environ.get('TAG','015f3-controls-temp'); M=json.load(open(os.path.join(HERE,f'{TAG}-manifest.json'),encoding='utf-8'))
COL={'down':0,'down_left':1,'left':2,'up_left':3,'up':4,'up_right':5,'right':6,'down_right':7}
def unwrap(ps):
 out=[ps[0]] if ps else []
 for a,b in zip(ps,ps[1:]):
  d=b-a
  if d<-0.5: d+=1
  if d>0.5: d-=1
  out.append(out[-1]+d)
 return out
def phase_summary(tr):
 mv=[s for s in tr if s['animationMoving'] and s['animationPhaseCycles'] is not None]
 ps=[s['animationPhaseCycles'] for s in mv]; uw=unwrap(ps)
 # 只在连续 moving 段内计相位倒退；真正 idle 停步后相位清零是 015H H08 设计（起步从 row1/phase0 开始）。
 back=0; prev=None
 for s in tr:
  if not s['animationMoving']:
   prev=None; continue
  if s['animationPhaseCycles'] is None: continue
  cur=s['animationPhaseCycles']
  if prev is not None and ((cur-prev+0.5)%1)-0.5 < -0.05: back+=1
  prev=cur
 idleStops=sum(1 for s in tr if not s['animationMoving'])
 restarts=sum(1 for a,b in zip(tr,tr[1:]) if (not a['animationMoving']) and b['animationMoving'] and b['animationPhaseCycles'] is not None and b['animationPhaseCycles']<0.05)
 # row consistency: row == 1+floor(phase*8) for moving
 badrow=sum(1 for s in mv if s['animationRow'] not in (1,2,3,4,5,6,7,8))
 mismatch=sum(1 for s in mv if s['animationRow']!=1+min(7,int(s['animationPhaseCycles']*8)))
 restarts=sum(1 for a,b in zip(tr,tr[1:]) if (not a['animationMoving']) and b['animationMoving'] and b['animationPhaseCycles'] is not None and b['animationPhaseCycles']<0.05)
 return {'movingSamples':len(mv),'restartsFromPhase0':restarts,'phaseStart':round(ps[0],3) if ps else None,'phaseEnd':round(ps[-1],3) if ps else None,'phaseAdvanceCycles':round(uw[-1]-uw[0],3) if uw else 0,'phaseBackwardJumps':back,'badMovingRows':badrow,'rowPhaseMismatch':mismatch}
def colfacing(tr):
 mv=[s for s in tr if s['animationMoving']]
 mis=[s for s in mv if s.get('facing') in COL and COL[s['facing']]!=s['animationColumn']]
 # count mismatch only where facing stable? collect sample count/times
 return {'movingSamples':len(mv),'columns':dict(Counter(s['animationColumn'] for s in mv)),'facing':dict(Counter(s.get('facing') for s in mv)),'mismatchSamples':len(mis),'mismatchFirst':[(round(mis[i]['ts'],2),mis[i].get('facing'),mis[i]['animationColumn']) for i in range(min(5,len(mis)))]}
out={'tag':TAG,'takes':{}}; print('TAG',TAG)
for t in M['takes']:
 tr=t['trace']; mv=[s for s in tr if s['animationMoving']]; st=[s for s in tr if not s['animationMoving']]
 row0moving=sum(1 for s in mv if s['animationRow']==0); zeroIdle=sum(1 for s in mv if s['animationFrame'] in (None,-1) or s['animationRow']==0)
 img=[s for s in mv if s['locomotion'] in ('idle',)]
 o={'fps':t['avgFps'],'frames':t['frameCount'],'durationSeconds':t['durationSeconds'],'rowsMoving':sorted(set(s['animationRow'] for s in mv)),'zeroIdle':zeroIdle,'row0Moving':row0moving,'stops':len(st),'colFacing':colfacing(tr),**phase_summary(tr)}
 # distance / delta from moving or all trace
 first=tr[0]; last=tr[-1]; dx=last['position']['x']-first['position']['x']; dy=last['position']['y']-first['position']['y']; o['delta']=[round(dx,2),round(dy,2)]; o['netDist']=round(math.hypot(dx,dy),2)
 v=[s.get('velocity') for s in mv if isinstance(s.get('velocity'),dict)]; o['vmax']=max([math.hypot(s['velocity']['x'],s['velocity']['y']) for s in mv if isinstance(s.get('velocity'),dict)] or [0])
 o['totalStep']=round(sum(s['stepDistance'] for s in tr),2)
 if t['id']=='08-wall':
  o['wall']={'maxY':round(max(s['position']['y'] for s in tr),2),'end':[round(last['position']['x'],2),round(last['position']['y'],2)],'blockedSamples':sum(1 for s in mv if s.get('blocked')),'collisionNormals':dict(Counter(str(s.get('collisionNormal')) for s in mv if s.get('blocked'))),'zeroIdle':zeroIdle,'rowsMoving':o['rowsMoving'],'durationWhileBlocked':round(sum(1 for s in mv if s.get('blocked'))*0 if False else 0,2)}
  # blocked segment duration from timestamps
  bl=[s['ts'] for s in mv if s.get('blocked')]; o['wall']['blockedSeconds']=round((max(bl)-min(bl)) if bl else 0,2)
 if t['id']=='09-normal-follow': o['cameraModes']=dict(Counter(s.get('cameraMode') for s in tr))
 out['takes'][t['id']]=o
 print('\n==',t['id'],'fps',o['fps'],'dur',o['durationSeconds'],'rows',o['rowsMoving'],'zeroIdle',o['zeroIdle'],'colFacing',o['colFacing']['mismatchSamples'],'cols',o['colFacing']['columns'],'facing',o['colFacing']['facing'],'backjumps',o['phaseBackwardJumps'],'phaseAdv',o['phaseAdvanceCycles'],'delta',o['delta'],'vmax',round(o['vmax'],2),'step',o['totalStep'])
 if t['id']=='08-wall': print('   WALL',o['wall'])
 if t['id']=='09-normal-follow': print('   camera',o['cameraModes'])
 # event checks
 ev=t.get('events',[]); t0=t['firstFrameTs']; checks=[]
 for e in ev:
  if not (e['label'].startswith('to ') or e['label'].endswith(' down') or e['label'].endswith(' up') or e['label']=='release'): continue
  tt=t0+e.get('tTake',0); before=[s for s in tr if s['ts']<tt][-7:]; after=[s for s in tr if s['ts']>=tt][:9]
  p0=next((s['animationPhaseCycles'] for s in reversed(before) if s['animationMoving']),None); p1=next((s['animationPhaseCycles'] for s in after if s['animationMoving']),None)
  checks.append({'event':e['label'],'t':e.get('tTake'),'beforeMoving':any(s['animationMoving'] for s in before),'afterMoving':any(s['animationMoving'] for s in after),'phaseBefore':None if p0 is None else round(p0,3),'phaseAfter':None if p1 is None else round(p1,3),'rowBefore':before[-1]['animationRow'] if before else None,'rowAfter':after[0]['animationRow'] if after else None,'colBefore':before[-1]['animationColumn'] if before else None,'colAfter':after[0]['animationColumn'] if after else None})
 if checks: o['events']=checks; print('   events:',[(c['event'],c['beforeMoving'],c['afterMoving'],c['phaseBefore'],c['phaseAfter'],c['rowBefore'],c['rowAfter'],c['colBefore'],c['colAfter']) for c in checks])
json.dump(out,open(os.path.join(HERE,f'{TAG}-controls-summary.json'),'w'),ensure_ascii=False,indent=1); print('\nsaved')
