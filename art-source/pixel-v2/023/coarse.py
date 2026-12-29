import sys,shutil,json
sys.path.insert(0,'art-source/pixel-v2/coarse')
import build_coarse_art as b
specs=b.build_specs()[:1]
for sp in specs:
 sp['grid']=dict(sp['grid'],rows=9)
 sp['note']='TASK-023 8 directions, idle + 8 walk poses'
checks=[]
entries,_=b.build_assets(specs,checks)
assert all(c['ok'] for c in checks)
for sp in specs:shutil.copyfile(sp['variant'],'assets/resources/art/coarse/characters/'+sp['key']+'/sheet.png')
m=json.loads(b.MANIFEST_PATH.read_text());q=json.loads(b.QA_PATH.read_text())
for e in entries:
 m['assets'][next(i for i,x in enumerate(m['assets']) if x['id']==e['id'])]=e
 for k in ['source','variant']:
  a=e[k]
  for f in m['files']:
   if f['path']==a['path']:f.update(bytes=a['bytes'],sha256=a['sha256'])
  if k=='source':q['sources'][a['path']]=a['sha256']
for c in checks:
 for f in q['checks']:
  if f['check']==c['check']:f.update(c)
for p,d in [(b.MANIFEST_PATH,m),(b.QA_PATH,q)]:p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
