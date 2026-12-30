import {validateStories,eligible,respond,trustOf,returnAt,EMPLOYMENT_CONDITION_BOUNDS,employmentConditionsMatch} from './rules.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function action(text,fn,cls){const b=el('button',text,cls);b.type='button';b.onclick=()=>{try{fn()}catch(e){status.textContent=e.message}};return b}
const shell=document.querySelector('.app-shell'),tabs=el('nav',null,'story-tabs'),panel=el('div',null,'story-panel');
const status=el('div','','st-status');status.setAttribute('role','status');
function show(open){shell.hidden=open;panel.hidden=!open;tabs.children[0].classList.toggle('on',!open);tabs.children[1].classList.toggle('on',open)}
tabs.append(action('经营事件',()=>show(false)),action('人物剧情',()=>show(true)),el('span','小城有间店   /   Event Studio'));
document.body.prepend(tabs,panel);show(location.hash==='#story');
document.addEventListener('wheel',e=>{if(e.target===document.activeElement&&e.target.type==='number')e.preventDefault()},{passive:false});
const sample=validateStories(await (await fetch('story-example.json')).json());
let pack=structuredClone(sample),index=0;
const employmentFields=[['motivation','积极性'],['wageTrust','薪资信任'],['lowWageDays','连续低薪日'],['actualWageCents','实际工资（分）'],['contractWageCents','合同工资（分）'],['expectedWageCents','期望工资（分）'],['staminaBps','体力（万分比）'],['status','就业状态']];
const employmentStatuses=[['employed','在职'],['resignation_pending','待离职'],['resigned','已离职']];
let fixture={motivation:70,trust:0,lowWageDays:0,actualWageCents:null,contractWageCents:1000,expectedWageCents:1000,staminaBps:10000,status:'employed'};
const fixtureFor=actor=>({...fixture,employeeId:actor});
const bar=el('header'),layout=el('div',null,'st-layout'),tree=el('aside'),edit=el('section'),sim=el('aside');
panel.append(bar,status,layout);layout.append(tree,edit,sim);
function unique(prefix){let i=1;while(pack.scenes.some(s=>s.id===prefix+i))i++;return prefix+i}
function duplicate(){
 validateStories(pack);
 const next=structuredClone(pack),map=new Map();
 next.scenes.forEach((s,i)=>{const name='copy_'+(i+1)+'_'+Date.now().toString(36);map.set(s.id,name);s.id=name});
 for(const s of next.scenes)if(s.after){const [id,c]=s.after.split('.');s.after=map.get(id)+'.'+c}
 pack=validateStories(next);index=0;render();status.textContent='已复制整条剧情并更新连线。当前包只含副本，原示例未启用。';
}
const file=el('input');file.type='file';file.accept='.json';file.hidden=true;
file.onchange=async()=>{try{const f=file.files[0];if(!f||f.size>120000)throw Error('只接受 120 KB 以内的 JSON');
const data=validateStories(JSON.parse(await f.text()));pack=data;index=0;render();status.textContent='校验通过，已导入 '+data.scenes.length+' 幕。当前仅启用这个包。'}catch(e){status.textContent='导入失败，保留原草稿 · '+e.message}finally{file.value=''}};
bar.append(el('h1','人物剧情'),action('复制整条剧情',duplicate),action('导入 JSON',()=>file.click()),file,action('导出 JSON',()=>{
 const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(validateStories(pack),null,2)],{type:'application/json'}));a.download=pack.scenes[0].id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}),action('只试玩当前包 ↗',()=>{
 const hash=encodeURIComponent(JSON.stringify(validateStories(pack)));if(hash.length>119990)throw Error('试玩链接过长，请减少文字');
 const hasEmployment=pack.scenes.some(s=>s.employmentConditions?.length||s.actor!=='employee_young_clerk');
 const previewUrl=new URLSearchParams(location.search).get('storyGame');
 if(hasEmployment&&!previewUrl)throw Error('新就业条件需要新版独立游戏试玩入口；可先导出 JSON 或使用右侧隔离试跑。');
 const target=new URL(previewUrl||'http://127.0.0.1:18025/town-shop-024/');
 if(target.protocol!=='http:'||target.hostname!=='127.0.0.1'||!target.port||target.username||target.password)throw Error('仅允许显式本地独立试玩入口');
 target.hash='story='+hash;window.open(target.href,'_blank','noopener');
},'on'));
function field(box,target,k,label,choices){
 const wrap=el('label',label),n=el(choices?'select':k==='text'?'textarea':'input');n.dataset.key=k;
 if(choices)for(const [v,l] of choices)n.add(new Option(l,v));
 if(typeof target[k]==='number')n.type='number';
 n.value=target[k];n.oninput=()=>{const old=target[k];target[k]=n.type==='number'?n.valueAsNumber:n.value;
 if(k==='id')for(const s of pack.scenes){const current=pack.scenes[index];if(target===current&&s.after.startsWith(old+'.'))s.after=target.id+s.after.slice(old.length);
 else if(target!==current&&s.after===current.id+'.'+old)s.after=current.id+'.'+target.id}
 preview();outline()};wrap.append(n);box.append(wrap)
}
function outline(){
 tree.replaceChildren(el('h2','剧情顺序'));
 pack.scenes.forEach((s,i)=>tree.append(action((i+1)+'   '+s.id+'\n'+(s.after?'↳ '+s.after:'当班时触发'),()=>{index=i;render()},i===index?'on':'')));
 tree.append(action('＋ 添加一幕',()=>{const s=structuredClone(sample.scenes[0]);s.id=unique('scene_');s.text='请填写对白';s.options=[{id:'listen',label:'听到了',trust:0,leave:0}];pack.scenes.push(s);index=pack.scenes.length-1;render()}),
 action('删除当前幕',()=>{if(pack.scenes.length<2)throw Error('至少保留一幕');pack.scenes.splice(index,1);index=0;render()}),
 el('p','从上往下检查，第一幕满足条件就出场。每幕只执行一次。改 ID 会同步更新后续引用。'),
 el('p','导入会替换当前草稿。刷新前请先导出。试玩使用独立端口 18025，保留打开的链接以继续同一包。'))
}
function render(){
 outline();edit.replaceChildren();const s=pack.scenes[index];
 edit.append(el('h2','出场条件'));const grid=el('div',null,'st-fields');edit.append(grid)
 field(grid,s,'id','幕 ID');field(grid,s,'actor','出场员工稳定 ID');
 field(grid,s,'place','地点',[['scene_shop','杂货店']]);field(grid,s,'minute','最早时刻（从零点算分钟）');
 field(grid,s,'minTrust','剧情关系信任下限');field(grid,s,'maxTrust','剧情关系信任上限');
 field(grid,s,'after','前置选择',[['','无前置'],...pack.scenes.slice(0,index).filter(a=>a.actor===s.actor).flatMap(a=>a.options.map(o=>[a.id+'.'+o.id,a.id+' · '+o.label]))]);
 field(grid,s,'delay','前置后至少等待（分钟）');
 edit.append(el('h2','就业事实条件（同时满足）'),el('p','薪资信任与剧情关系信任独立。没有真实合同或尚未发薪时，不会满足相应实际工资条件。'));
 for(const [i,c] of (s.employmentConditions||[]).entries()){
   const line=el('div',null,'st-employment');edit.append(line);
   const wrap=el('label','事实字段'),select=el('select');for(const [v,l] of employmentFields)select.add(new Option(l,v));
   select.value=c.field;select.onchange=()=>{c.field=select.value;if(c.field==='status'){c.op='eq';c.value='employed'}else{c.op='gte';c.value=EMPLOYMENT_CONDITION_BOUNDS[c.field][0]}render()};wrap.append(select);line.append(wrap);
   field(line,c,'op','比较',c.field==='status'?[['eq','等于']]:[['gte','≥'],['lte','≤'],['eq','=']]);
   field(line,c,'value','阈值',c.field==='status'?employmentStatuses:undefined);
   line.append(action('删除',()=>{s.employmentConditions.splice(i,1);if(!s.employmentConditions.length)delete s.employmentConditions;render()}));
 }
 if((s.employmentConditions?.length||0)<8)edit.append(action('＋ 添加就业条件',()=>{(s.employmentConditions??=[]).push({field:'motivation',op:'gte',value:80});render()}));
 field(edit,s,'text','对白 · 最多 58 字');
 edit.append(el('h2','选项与结果'));
 s.options.forEach(o=>{const line=el('div',null,'st-options');edit.append(line);for(const [k,l] of [['id','选项 ID'],['label','玩家回答'],['trust','剧情关系信任 ±'],['leave','请假分钟']])field(line,o,k,l);
 line.append(action('删',()=>{if(s.options.length===1)throw Error('至少一个选项');s.options.splice(s.options.indexOf(o),1);render()}))});
 if(s.options.length<3)edit.append(action('＋ 添加选项',()=>{let i=1;while(s.options.some(o=>o.id==='reply'+i))i++;s.options.push({id:'reply'+i,label:'回答',trust:0,leave:0});render()}));
 preview()
}
const clock=t=>'第 '+(Math.floor(t/1440)+1)+' 天 '+String(Math.floor(t%1440/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
function preview(){
 sim.replaceChildren(el('h2','分支试跑'),el('p','隔离输入 · 剧情关系信任从 0 开始，按前置路径累积；下列就业事实仅用于试跑，不读取或修改正式存档。'));
 const inputs=el('div',null,'st-fields');sim.append(inputs);
 for(const [field,label] of employmentFields){
   const key=field==='wageTrust'?'trust':field,wrap=el('label',label+'（模拟）'),input=el(field==='status'?'select':'input');
   if(field==='status'){for(const [v,l] of employmentStatuses)input.add(new Option(l,v));input.value=fixture[key]}
   else {input.type='number';const [min,max]=EMPLOYMENT_CONDITION_BOUNDS[field];input.min=min;input.max=max;input.value=fixture[key]??'';if(field==='actualWageCents')input.placeholder='未发薪'}
   input.dataset.fact=field;input.onchange=()=>{const value=field==='status'?input.value:field==='actualWageCents'&&input.value===''?null:input.valueAsNumber;
     if(field!=='status'&&value!==null){const [min,max]=EMPLOYMENT_CONDITION_BOUNDS[field];if(!Number.isSafeInteger(value)||value<min||value>max){status.textContent='模拟事实超出范围';return}}
     fixture[key]=value;preview();};wrap.append(input);inputs.append(wrap);
 }
 try{
 validateStories(pack);const cur=pack.scenes[index];status.textContent='✓ 校验通过 · 就业事实与剧情关系条件分别判断 · 回访需要再次见面或跨日';
 let h=[],now=0;
 function path(s){
   if(s.after){const [id,r]=s.after.split('.'),a=pack.scenes.find(v=>v.id===id);path(a);h=respond(h,a,a.options.find(o=>o.id===r),now);now+=Math.max(1,s.delay)}
   now=Math.max(now,returnAt(h));if(now%1440>=1200)now+=1440-now%1440;
   now=Math.max(now,Math.floor(now/1440)*1440+s.minute);
   if(!employmentConditionsMatch(s,fixtureFor(s.actor)))throw Error('当前模拟就业事实未满足本幕条件');
   if(!eligible({scenes:[s]},h,now,s.place,s.actor,true,now,fixtureFor(s.actor)))throw Error('前置路径的剧情关系条件不满足');
 }
 path(cur);sim.append(el('b',clock(now)+' · 剧情关系信任 '+trustOf(h)),el('blockquote',cur.text));
 for(const o of cur.options){
  const next=respond(h,cur,o,now),card=el('article');sim.append(card);card.append(el('strong',o.label),el('p','信任 '+trustOf(h)+' → '+trustOf(next)+'　'+(o.leave?'离岗至 '+clock(now+o.leave):'留岗')),el('small','记忆　'+cur.id+'.'+o.id));
  let hit;for(let t=now+1;t<=now+11520;t++){
    hit=eligible(pack,next,t,cur.place,cur.actor,t%1440>=480&&t%1440<1200,t,fixtureFor(cur.actor));
    if(hit){card.append(action('↳ '+clock(t)+' · '+hit.id,()=>{index=pack.scenes.indexOf(hit);render()}),el('p',hit.text));break}
  }
  if(!hit)card.append(el('p','未来八天暂无后续'))
 }
 }catch(e){status.textContent=e.message.includes('模拟就业事实')?'✓ 规则有效 · '+e.message:'请检查 · '+e.message}
}
render()
