/* Standalone prototype domain. No Cocos, browser, clock, or persistence dependency. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.IsoGrid=api;})(typeof globalThis==='object'?globalThis:this,function(){
  const catalog=/*__CATALOG__*/;
  const types=Object.fromEntries(catalog.map(d=>[d.id,d]));
  const clone=x=>JSON.parse(JSON.stringify(x));
  const key=(x,y)=>x+','+y;
  const equal=(a,b)=>a.x===b.x&&a.y===b.y;
  const size=o=>{const t=types[o.type];return o.rot%2?{w:t.h,h:t.w}:{w:t.w,h:t.h};};
  function initial(){return {cols:8,rows:7,entry:{x:3,y:6},doorCells:[{x:3,y:6},{x:4,y:6},{x:3,y:5},{x:4,y:5}],objects:[
    {id:'store',type:'storage',x:0,y:5,rot:0},
    {id:'large',type:'large',x:1,y:3,rot:0},
    {id:'small1',type:'small',x:5,y:2,rot:0},
    {id:'small2',type:'special',x:2,y:1,rot:0},
    {id:'cash',type:'cashier',x:6,y:4,rot:0},
    {id:'plant',type:'plant',x:0,y:0,rot:0}
  ]};}
  const inside=(s,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<s.cols&&y<s.rows;
  function cells(o){const {w,h}=size(o);const a=[];for(let y=o.y;y<o.y+h;y++)for(let x=o.x;x<o.x+w;x++)a.push({x,y});return a;}
  function objectAt(s,x,y){return s.objects.find(o=>cells(o).some(p=>p.x===x&&p.y===y));}
  function blocked(s,x,y){return !inside(s,x,y)||!!objectAt(s,x,y);}
  function neighbors(s,p){return [{x:p.x+1,y:p.y},{x:p.x-1,y:p.y},{x:p.x,y:p.y+1},{x:p.x,y:p.y-1}].filter(q=>!blocked(s,q.x,q.y));}
  function path(s,from,to){if(blocked(s,from.x,from.y)||blocked(s,to.x,to.y))return null;const q=[from], seen=new Map([[key(from.x,from.y),null]]);for(let i=0;i<q.length;i++){let p=q[i];if(equal(p,to)){const a=[];for(let u=p;u;u=seen.get(key(u.x,u.y)))a.push(u);return a.reverse();}for(const n of neighbors(s,p)){const k=key(n.x,n.y);if(!seen.has(k)){seen.set(k,p);q.push(n)}}}return null;}
  function reachable(s,from=s.entry){if(blocked(s,from.x,from.y))return new Set();const q=[from],seen=new Set([key(from.x,from.y)]);for(let i=0;i<q.length;i++)for(const n of neighbors(s,q[i]))if(!seen.has(key(n.x,n.y))){q.push(n);seen.add(key(n.x,n.y))}return seen;}
  function portCells(o){const d=types[o.type];return d.servicePorts.map(p=>{
    let x=p.x,y=p.y,w=d.w,h=d.h;
    for(let n=0;n<o.rot;n++){[x,y]=[h-1-y,x];[w,h]=[h,w];}
    return {x:o.x+x,y:o.y+y,purpose:p.purpose};
  });}
  function ports(s,o){return portCells(o).filter(c=>!blocked(s,c.x,c.y));}
  function service(s,from,o){let best=null;for(const p of ports(s,o)){const a=path(s,from,p);if(a&&(!best||a.length<best.length))best=a;}return best;}
  function validate(s){const occupied=new Set();for(const o of s.objects){if(!types[o.type]||!Number.isInteger(o.rot)||!types[o.type].rotations.includes(o.rot*90))return {ok:false,reason:'规格或方向无效'};for(const c of cells(o)){if(!inside(s,c.x,c.y))return {ok:false,reason:'超出店铺范围'};const k=key(c.x,c.y);if(s.doorCells.some(p=>equal(c,p)))return {ok:false,reason:'门口必须留空'};if(occupied.has(k))return {ok:false,reason:'与其他家具重叠'};occupied.add(k);}}
    const reach=reachable(s);for(const o of s.objects){if(types[o.type].service&&!ports(s,o).some(p=>reach.has(key(p.x,p.y))))return {ok:false,reason:types[o.type].name+'没有可达服务位'};}
    return {ok:true,free:s.cols*s.rows-occupied.size,reachable:reach.size};
  }
  function candidate(s,o){const next=clone(s);next.objects=next.objects.filter(a=>a.id!==o.id);next.objects.push(clone(o));const result=validate(next);return {...result,next:result.ok?next:null};}
  function expanded(s){if(s.rows>=8)return null;const n=clone(s);n.rows++;n.entry.y++;n.doorCells.forEach(p=>p.y++);n.objects.forEach(o=>o.y++);return n;}
  function project(x,y,ox=400,oy=100,tw=80,th=40){return {x:ox+(x-y)*tw/2,y:oy+(x+y)*th/2};}
  function unproject(px,py,ox=400,oy=100,tw=80,th=40){const a=(px-ox)/(tw/2),b=(py-oy)/(th/2);return {x:(a+b)/2,y:(b-a)/2};}
  function workRoute(s,from=s.entry){const wanted=['storage','display','checkout'],r=[];for(const type of wanted){const choices=s.objects.filter(o=>types[o.type].category===type);let best=null,which=null;for(const o of choices){const v=service(s,from,o);if(v&&(!best||v.length<best.length)){best=v;which=o;}}if(!best)continue;r.push({name:types[which.type].name,id:which.id,path:best,steps:Math.max(0,best.length-1)});from=best.at(-1);}return r;}
  // Ground footprints, not visual sprite centers or a single obstacle corner.
  function furnitureBounds(o){const {w,h}=size(o);return {id:o.id,minX:o.x,maxX:o.x+w,minY:o.y,maxY:o.y+h};}
  function actorBounds(id,p,r=.16){const x=p.x+.5,y=p.y+.5;return {id,minX:x-r,maxX:x+r,minY:y-r,maxY:y+r};}
  // Projected horizontal extent in tile-half-width units (x-y). If disjoint,
  // the objects cannot hide each other; avoid conflicting diagonal dependencies.
  function depthRelation(a,b){
    const eps=1e-7;
    const ax0=a.minX-a.maxY,ax1=a.maxX-a.minY,bx0=b.minX-b.maxY,bx1=b.maxX-b.minY;
    if(ax1<=bx0+eps||bx1<=ax0+eps)return 0;
    const ab=a.maxX<=b.minX+eps||a.maxY<=b.minY+eps;
    const ba=b.maxX<=a.minX+eps||b.maxY<=a.minY+eps;
    return ab&&!ba?-1:ba&&!ab?1:0;
  }
  function depthOrder(bounds){
    const n=bounds.length,adj=Array.from({length:n},()=>[]),degree=Array(n).fill(0),done=new Set(),order=[],cycles=[];
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      const rel=depthRelation(bounds[i],bounds[j]);if(!rel)continue;
      const [a,b]=rel<0?[i,j]:[j,i];adj[a].push(b);degree[b]++;
    }
    const center=a=>(a.minX+a.maxX+a.minY+a.maxY)/2;
    const sorted=Array.from({length:n},(_,i)=>i).sort((i,j)=>center(bounds[i])-center(bounds[j])||String(bounds[i].id).localeCompare(String(bounds[j].id)));
    for(let k=0;k<n;k++){
      let i=sorted.find(v=>!done.has(v)&&degree[v]===0);
      if(i===undefined){i=sorted.find(v=>!done.has(v));cycles.push(bounds[i].id);}
      done.add(i);order.push(bounds[i].id);for(const j of adj[i])degree[j]--;
    }
    return {order,cycles};
  }
  return {catalog,types,portCells,initial,clone,key,equal,size,inside,cells,objectAt,blocked,neighbors,path,reachable,ports,service,validate,candidate,expanded,project,unproject,workRoute,furnitureBounds,actorBounds,depthRelation,depthOrder};
});
