#!/usr/bin/env python3
"""015F-2 2D 接触漂移：沿移动方向 / 垂直移动方向 / 完整二维点偏差（边界=姿态切换点首采样；全渲染=全部 trace 采样）。
移动向量（世界坐标；S 向下 => world y -1）：right(1,0) down(0,-1) up(0,1) down_right(1/√2,-1/√2) left(-1,0)。
支撑相：左 row1..5；右 row5..8 + 下一周期 row1。"""
import json,os,math,sys
HERE=os.path.dirname(os.path.abspath(__file__))
MOVE={'right':(1.0,0.0),'down':(0.0,-1.0),'up':(0.0,1.0),'down_right':(math.sqrt(0.5),-math.sqrt(0.5)),'left':(-1.0,0.0),'down_left':(-math.sqrt(0.5),-math.sqrt(0.5)),'up_left':(-math.sqrt(0.5),math.sqrt(0.5)),'up_right':(math.sqrt(0.5),math.sqrt(0.5))}
COL={'right':6,'down':0,'up':4,'down_right':7}
def motion_of(s):
 col=s.get('animationColumn'); fac=s.get('facing')
 if fac in MOVE: return fac,(1,0) if False else MOVE[fac]
 if col==6: return 'right',MOVE['right']
 if col==2: return 'left',MOVE['left']
 if col==0: return 'down',MOVE['down']
 if col==4: return 'up',MOVE['up']
 if col==7: return 'down_right',MOVE['down_right']
 return None,None
def metrics(points,m):
 mx,my=m; px,py=-my,mx
 al=[p['x']*mx+p['y']*my for p in points]; pe=[p['x']*px+p['y']*py for p in points]
 md=0.0
 for i in range(len(points)):
  for j in range(i+1,len(points)):
   md=max(md,math.hypot(points[i]['x']-points[j]['x'],points[i]['y']-points[j]['y']))
 return {'alongDriftPx':round(max(al)-min(al),2),'perpDriftPx':round(max(pe)-min(pe),2),'full2dMaxPairPx':round(md,2)}
def first_frames(take):
 tr=take['trace']; out=[]; last=None
 for s in tr:
  if s['animationMoving'] and s['animationRow']!=last:
   if s.get('footContact'): out.append(s)
   last=s['animationRow']
  elif not s['animationMoving']: last=None
 return out
def cycles(fs):
 out=[]; cur=[]
 for s in fs:
  r=s['animationRow']
  if r==1:
   if cur: out.append(cur)
   cur=[s]
  elif cur and r==len(cur)+1: cur.append(s)
  elif cur: out.append(cur); cur=[]
 if cur: out.append(cur)
 return [c for c in out if [x['animationRow'] for x in c]==[1,2,3,4,5,6,7,8]]
def boundary(take,name,m):
 cyc=cycles(first_frames(take)); L=[];R=[]
 for i,c in enumerate(cyc):
  lpts=[c[r-1]['footContact']['leftWorld'] for r in range(1,6) if c[r-1]['footContact'].get('leftWorld')]
  if len(lpts)==5: L.append(metrics(lpts,m))
  if i+1<len(cyc):
   rpts=[c[r-1]['footContact']['rightWorld'] for r in range(5,9) if c[r-1]['footContact'].get('rightWorld')]
   nxt=cyc[i+1][0]['footContact'].get('rightWorld')
   if len(rpts)==4 and nxt: R.append(metrics(rpts+[nxt],m))
 return {'cycles':len(cyc),'left':L,'right':R}
def full_render(take,m):
 tr=[s for s in take['trace'] if s['animationMoving'] and s.get('footContact')]; L=[];R=[]; startL=None;startR=None
 for i,s in enumerate(tr):
  r=s['animationRow']; prev=tr[i-1]['animationRow'] if i>0 else None
  if prev is not None and r!=prev:
   if r==1: startL=i
   if r==6 and startL is not None:
    pts=[x['footContact']['leftWorld'] for x in tr[startL:i] if x['footContact'].get('leftWorld')]; rows=[x['animationRow'] for x in tr[startL:i]]
    if set(rows)=={1,2,3,4,5} and len(pts)>=5: L.append(metrics(pts,m))
    startL=None
   if r==5: startR=i
   if r==2 and startR is not None:
    pts=[x['footContact']['rightWorld'] for x in tr[startR:i] if x['footContact'].get('rightWorld')]; rows=[x['animationRow'] for x in tr[startR:i]]
    if set(rows)=={1,5,6,7,8} and len(pts)>=5: R.append(metrics(pts,m))
    startR=None
 return {'left':L,'right':R}
def summarize(lst,key):
 vals=[x[key] for x in lst]; return {'n':len(vals),'max':max(vals) if vals else None,'mean':round(sum(vals)/len(vals),2) if vals else None}
def analyze_take(take):
 # 只对“稳定单方向”片段算漂移：先按 moving trace 的主列；其他方向列样本>3则视为混向片段跳过（转向/正常镜头）
 from collections import Counter
 mv=[s for s in take['trace'] if s['animationMoving'] and s.get('animationColumn') is not None]
 if not mv: return None
 cnt=Counter(s['animationColumn'] for s in mv); main_col,cnt0=cnt.most_common(1)[0]; other=sum(v for k,v in cnt.items() if k!=main_col)
 if other>3: return None
 dir_of={6:'right',0:'down',4:'up',7:'down_right',1:'down_left',2:'left',3:'up_left',5:'up_right'}; name=dir_of.get(main_col); m=MOVE.get(name)
 if m is None: return None
 t2=dict(take); t2['trace']=[s for s in take['trace'] if (not s['animationMoving']) or s.get('animationColumn')==main_col]
 b=boundary(t2,name,m); f=full_render(t2,m)
 def sm(ph,mode):
  return {'left':summarize(ph['left'],mode),'right':summarize(ph['right'],mode)}
 out={'id':take['id'],'direction':name,'move':m,'boundary':{**sm(b,'alongDriftPx'),'perp':{**sm(b,'perpDriftPx')},'full2d':sm(b,'full2dMaxPairPx'),'examples':(b['left'][:1]+b['right'][:1])},'fullRender':{**sm(f,'alongDriftPx'),'perp':{**sm(f,'perpDriftPx')},'full2d':sm(f,'full2dMaxPairPx'),'examples':(f['left'][:1]+f['right'][:1])}}
 return out
if __name__=='__main__':
 tag=os.environ.get('TAG','015f2-front-v2'); MDIR=os.environ.get('MANIFEST_DIR',HERE); man=json.load(open(os.path.join(MDIR,f'{tag}-manifest.json'),encoding='utf-8')); out={'tag':tag,'takes':[]}
 for t in man['takes']:
  r=analyze_take(t)
  if r: out['takes'].append(r); print(json.dumps(r,ensure_ascii=False)[:1200])
  else: print('skip mixed-direction take',t['id'])
 json.dump(out,open(os.path.join(MDIR,f'{tag}-2d-summary.json'),'w'),ensure_ascii=False,indent=1); print('saved')
