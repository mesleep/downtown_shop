#!/usr/bin/env python3
"""TASK-015F-2 诊断 H5：方向列映射、位移、rows、zeroIdle、转向保相位、镜头。"""
import json,os,math
HERE=os.path.dirname(os.path.abspath(__file__)); TAG=os.environ.get('TAG','015f2-diag-v1'); M=json.load(open(os.path.join(HERE,f'{TAG}-manifest.json'),encoding='utf-8'))
out={'tag':TAG,'note':'初版三新方向切帧（v1）诊断；不构成美术/2D接触验收；速度64/C32运行时覆盖；生产默认192未改','takes':[]}
for t in M['takes']:
 tr=t['trace']; moving=[s for s in tr if s['animationMoving']]; rows=sorted(set(s['animationRow'] for s in moving)); cols=sorted(set(s.get('animationColumn') for s in tr if s.get('animationColumn') is not None)); facings=sorted(set(s.get('facing') for s in tr if s.get('facing') is not None))
 vmax=max(math.hypot(s['velocity']['x'],s['velocity']['y']) for s in tr); zeroIdle=sum(1 for s in tr if s['substeps']==0 and math.hypot(s['velocity']['x'],s['velocity']['y'])>1 and not s['animationMoving'])
 dx=tr[-1]['position']['x']-tr[0]['position']['x']; dy=tr[-1]['position']['y']-tr[0]['position']['y']
 modes=sorted(set(s.get('cameraMode','') for s in tr if s.get('cameraMode') is not None))
 rec={'id':t['id'],'fps':t['avgFps'],'durationSeconds':t['durationSeconds'],'start':[round(tr[0]['position']['x'],1),round(tr[0]['position']['y'],1)],'end':[round(tr[-1]['position']['x'],1),round(tr[-1]['position']['y'],1)],'delta':[round(dx,2),round(dy,2)],'dist':round(math.hypot(dx,dy),2),'vmax':round(vmax,2),'rowsMoving':rows,'animationColumns':cols,'cameraModes':modes,'zeroIdle':zeroIdle,'traceSamples':len(tr),'events':t['events']}
 out['takes'].append(rec)
 print(t['id'],json.dumps({k:rec[k] for k in ['dist','vmax','rowsMoving','animationColumns','cameraModes','zeroIdle','start','end']},ensure_ascii=False))
# turns: phase continuity around direction switches
t=[x for x in M['takes'] if x['id']=='05-turns'][0]; tr=t['trace']; t0=t['firstFrameTs']; ev=t['events']
print('\nTURN events:',[(e['label'],e['tTake']) for e in ev])
# print unique row changes around turn moments
last=None; segs=[]
for s in tr:
 if not s['animationMoving']: last=None; continue
 if s['animationRow']!=last:
  last=s['animationRow']; segs.append((round(s['ts']-t0,2),s['animationRow'],round(s['animationPhaseCycles'] or 0,2),round(s['position']['x'],1),round(s['position']['y'],1)))
print('row changes (first 40):',segs[:40])
# analyze phases at event times (sample just before/after each 'to' event)
checks=[]
for e in ev:
 if not e['label'].startswith('to '): continue
 tt=e['tTake']; before=[s for s in tr if s['ts']-t0 < tt][-6:]; after=[s for s in tr if s['ts']-t0 >= tt][:8]
 bmoving=any(s['animationMoving'] for s in before); amoving=any(s['animationMoving'] for s in after)
 p0=next((s['animationPhaseCycles'] for s in reversed(before) if s['animationMoving'] and s['animationPhaseCycles'] is not None),None); p1=next((s['animationPhaseCycles'] for s in after if s['animationMoving'] and s['animationPhaseCycles'] is not None),None)
 checks.append({'event':e['label'],'t':tt,'beforeMoving':bmoving,'afterMoving':amoving,'phaseBefore':round(p0,3) if p0 is not None else None,'phaseAfter':round(p1,3) if p1 is not None else None,'rowBefore':before[-1]['animationRow'] if before else None,'rowAfter':after[0]['animationRow'] if after else None})
print('turn checks:',json.dumps(checks,ensure_ascii=False,indent=1))
out['turnChecks']=checks
# phase backward jumps >0.5 excluding normal wrap
ps=[s['animationPhaseCycles'] for s in tr if s['animationMoving'] and s['animationPhaseCycles'] is not None]; bad=0
for a,b in zip(ps,ps[1:]):
 d=b-a
 if d<-0.5: d+=1
 if d<-0.05: bad+=1
out['phaseBackwardJumps']=bad; print('phase backward jumps:',bad)
json.dump(out,open(os.path.join(HERE,f'{TAG}-summary.json'),'w'),ensure_ascii=False,indent=1); print('saved')
