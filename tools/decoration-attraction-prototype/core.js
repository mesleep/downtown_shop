/* Spatial decoration adapter layered onto TASK-032. No production state or persistence. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./shopping-core.cjs"));else root.Decoration=factory(root.Shopping)})(typeof globalThis==="object"?globalThis:this,function(S){
 const G=S.G,MAX_BONUS=10;
 const floorCatalog={
   plant:{id:"plant",mount:"floor",name:"绿植",footprint:{w:1,h:1},radius:3,strength:8,unlockLevel:1,visualKey:"plant",tags:["green"]},
   lamp:{id:"lamp",mount:"floor",name:"暖灯",footprint:{w:1,h:1},radius:2,strength:7,unlockLevel:1,visualKey:"lamp",tags:["warm"]},
   flowers:{id:"flowers",mount:"floor",name:"花架",footprint:{w:1,h:1},radius:3,strength:6,unlockLevel:1,visualKey:"flowers",tags:["green","color"]}
 };
 const mountCatalog={
   sign:{id:"sign",mount:"shelf",name:"陈列招牌",footprint:{w:0,h:0},radius:0,strength:2,unlockLevel:2,slot:"signage",visualKey:"sign",tags:["signage"]},
   light:{id:"light",mount:"shelf",name:"陈列灯",footprint:{w:0,h:0},radius:0,strength:3,unlockLevel:3,slot:"lighting",visualKey:"light",tags:["warm"]}
 };
 const walls={
   frame:{id:"frame",mount:"wall",name:"墙面挂画",radius:3,strength:2,unlockLevel:1,visualKey:"frame",footprint:{w:0,h:0}},
   lantern:{id:"lantern",mount:"wall",name:"墙面暖灯",radius:2,strength:3,unlockLevel:1,visualKey:"lantern",footprint:{w:0,h:0}}
 };
 const wallpaper={plain:{name:"原墙面",bonus:0,colors:["#d0c4a8","#b9b096"]},warm:{name:"暖米色墙纸",bonus:2,colors:["#e1b99a","#cb987b"]},fresh:{name:"清新绿墙纸",bonus:2,colors:["#b6cda7","#95b78c"]}};
 const floorMaterial={plain:{name:"原地面",bonus:0,colors:["#d3b889","#c7a878","#d9bc91"]},wood:{name:"浅木纹",bonus:2,colors:["#c69765","#d3ab7a","#dfbd8e"]},stone:{name:"灰白石砖",bonus:2,colors:["#d9d8ce","#c6c8c1","#ebebe2"]}};
 const speakerTiers={basic:{name:"基础音响",radius:2,bonus:1},quality:{name:"优质音响",radius:3,bonus:2},premium:{name:"高级音响",radius:4,bonus:3}};
 const tracks=[
   {id:"soft-jazz",displayName:"轻爵士",genre:"爵士",vibe:"松弛",assetRef:null,isAvailable:false},
   {id:"light-instrumental",displayName:"轻音乐",genre:"器乐",vibe:"温和",assetRef:null,isAvailable:false},
   {id:"fresh-pop",displayName:"清新流行",genre:"流行",vibe:"明快",assetRef:null,isAvailable:false},
   {id:"quiet-ambient",displayName:"安静氛围",genre:"氛围",vibe:"安静",assetRef:null,isAvailable:false}
 ];
 const wallPoint=(layout,a)=>a.wall==="N"?{x:a.offset,y:0}:a.wall==="S"?{x:a.offset,y:layout.rows-1}:a.wall==="W"?{x:0,y:a.offset}:{x:layout.cols-1,y:a.offset};
 const wallLimit=(layout,side)=>side==="N"||side==="S"?layout.cols:layout.rows;
 const wallValid=(layout,a)=>["N","E","S","W"].includes(a.wall)&&Number.isInteger(a.offset)&&a.offset>=0&&a.offset<wallLimit(layout,a.wall)&&!G.equal(wallPoint(layout,a),layout.entry);
 const contribution=(d,dist)=>dist<=d.radius?d.strength*(d.radius+1-Math.max(1,dist))/d.radius:0;
 const wallDistance=(layout,a,host)=>{const p=wallPoint(layout,a);return Math.min(...G.cells(host).map(q=>Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+1))};
 const comfort=layout=>(wallpaper[layout.wallpaper]?.bonus??0)+(floorMaterial[layout.floorMaterial]?.bonus??0);
 const isShelf=o=>Boolean(S.faces[o.type]);
 const fixture=(layout,id)=>layout.objects.find(o=>o.id===id);
 function distance(a,b){let d=Infinity;for(const p of G.cells(a))for(const q of G.cells(b))d=Math.min(d,Math.abs(p.x-q.x)+Math.abs(p.y-q.y));return d}
 function floorEffect(layout,floor,host){const d=floorCatalog[floor.type],dist=distance(floor,host);return !d||dist>d.radius?0:d.strength*(d.radius+1-dist)/d.radius}
 function attraction(layout,hostId){
   const host=fixture(layout,hostId);if(!host||!isShelf(host))return {floor:0,mounted:0,wall:0,total:0};
   const floor=layout.objects.filter(o=>floorCatalog[o.type]).reduce((sum,o)=>sum+floorEffect(layout,o,host),0);
   const mounted=(layout.attachments??[]).filter(a=>a.hostId===hostId&&mountCatalog[a.type]&&layout.level>=mountCatalog[a.type].unlockLevel).reduce((sum,a)=>sum+mountCatalog[a.type].strength,0);
   const wall=(layout.wallDecor??[]).reduce((sum,a)=>sum+contribution(walls[a.type],wallDistance(layout,a,host)),0);
   return {floor:Math.round(floor*10)/10,mounted,wall:Math.round(wall*10)/10,total:Math.min(MAX_BONUS,Math.round((floor+mounted+wall)*10)/10)};
 }
 function coverage(layout){
   const floors=layout.objects.filter(o=>floorCatalog[o.type]),heat=[];
   for(let y=0;y<layout.rows;y++)for(let x=0;x<layout.cols;x++){
     let intensity=0;for(const o of floors){const d=floorCatalog[o.type],dist=Math.abs(o.x-x)+Math.abs(o.y-y);if(dist>0&&dist<=d.radius)intensity+=d.strength*(d.radius+1-dist)/d.radius}
     for(const a of layout.wallDecor??[]){const p=wallPoint(layout,a);intensity+=contribution(walls[a.type],Math.abs(p.x-x)+Math.abs(p.y-y)+1)}
     if(intensity>0)heat.push({x,y,value:Math.min(MAX_BONUS,intensity)});
   }return heat;
 }
 function ensure(layout){
   const base=S.validateLayout(layout);if(!base.ok)return base;
   if(!Number.isInteger(layout.level)||layout.level<1||layout.level>3)return {ok:false,reason:"升级等级无效"};
   const slots=new Set(),ids=new Set(layout.objects.map(o=>o.id));
   for(const a of layout.attachments??[]){
     const d=mountCatalog[a.type],host=fixture(layout,a.hostId);
     if(ids.has(a.id)||!d||!host||!isShelf(host))return {ok:false,reason:"挂件必须有合法货架宿主及唯一ID"};
     if(layout.level<d.unlockLevel)return {ok:false,reason:"需达到 Lv"+d.unlockLevel+" 方可解锁"};
     const key=a.hostId+":"+d.slot;if(slots.has(key))return {ok:false,reason:"该货架同槽位已有挂件"};
     slots.add(key);ids.add(a.id);
   }
   if(!wallpaper[layout.wallpaper]||!floorMaterial[layout.floorMaterial])return {ok:false,reason:"无效材质"};
   const wallSlots=new Set();for(const a of layout.wallDecor??[]){
     if(ids.has(a.id)||!walls[a.type]||!wallValid(layout,a))return {ok:false,reason:"墙挂需要合法外围墙宿主，不可占入口"};
     const key=a.wall+":"+a.offset;if(wallSlots.has(key))return {ok:false,reason:"该墙段已有装饰"};
     wallSlots.add(key);ids.add(a.id);
   }
   const a=layout.speaker;if(a){
     if(!speakerTiers[a.tier]||!tracks.some(t=>t.id===a.trackId)||!wallValid(layout,a)||typeof a.enabled!=="boolean"||!Number.isInteger(a.volume)||a.volume<0||a.volume>100||wallSlots.has(a.wall+":"+a.offset))return {ok:false,reason:"音响需合法外墙且不与墙挂重叠，品质、曲目和音量有效"};
   }
   return base;
 }
 function placement(layout,object){
   const next=G.clone(layout);next.objects=next.objects.filter(o=>o.id!==object.id);next.objects.push(G.clone(object));
   const validation=ensure(next);if(!validation.ok)return validation;
   const before=new Set(S.serviceSlots(layout).map(s=>s.fixtureId)),after=new Set(S.serviceSlots(next).map(s=>s.fixtureId));
   for(const id of before)if(!after.has(id))return {ok:false,reason:"不可让已有货架失去全部可达选购位"};
   return {ok:true,layout:next};
 }
 function removeObject(layout,id){
   const next=G.clone(layout);next.objects=next.objects.filter(o=>o.id!==id);next.attachments=next.attachments.filter(a=>a.hostId!==id);return {ok:true,layout:next};
 }
 function setLevel(layout,level){
   const next=G.clone(layout);next.level=level;
   next.attachments=next.attachments.filter(a=>mountCatalog[a.type].unlockLevel<=level);
   const v=ensure(next);return v.ok?{ok:true,layout:next}:v;
 }
 function mount(layout,hostId,type,id){
   const d=mountCatalog[type];if(!d)return {ok:false,reason:"未知挂件"};
   const next=G.clone(layout);next.attachments.push({hostId,type,id});const v=ensure(next);return v.ok?{ok:true,layout:next}:v;
 }
 function unmount(layout,id){const next=G.clone(layout);next.attachments=next.attachments.filter(a=>a.id!==id);return {ok:true,layout:next}}
 function setSurface(layout,kind,id){
   const catalog=kind==="wallpaper"?wallpaper:kind==="floorMaterial"?floorMaterial:null;
   if(!catalog||!catalog[id])return {ok:false,reason:"无效材质"};
   const next={...G.clone(layout),[kind]:id};return {ok:true,layout:next};
 }
 function hang(layout,type,wall,offset,id){
   const next=G.clone(layout);next.wallDecor.push({type,wall,offset,id});const v=ensure(next);return v.ok?{ok:true,layout:next}:v;
 }
 function unhang(layout,id){const next=G.clone(layout);next.wallDecor=next.wallDecor.filter(a=>a.id!==id);return {ok:true,layout:next}}
 function configureSpeaker(layout,config){
   const next=G.clone(layout);next.speaker=config===null?null:{...config,id:"speaker-1",mount:"wall",footprint:{w:0,h:0}};const v=ensure(next);return v.ok?{ok:true,layout:next}:v;
 }
 function audioRadius(layout){const a=layout.speaker;return a?.enabled&&a.volume>0?Math.max(1,Math.floor(speakerTiers[a.tier].radius*Math.min(1,a.volume/50))):0}
 function audioCoverage(layout){
   const a=layout.speaker,radius=audioRadius(layout);if(!a||!radius)return [];
   const p=wallPoint(layout,a),heat=[];for(let y=0;y<layout.rows;y++)for(let x=0;x<layout.cols;x++)if(Math.abs(p.x-x)+Math.abs(p.y-y)<radius)heat.push({x,y});return heat;
 }
 function audioExposure(layout,c){
   const a=layout.speaker;if(!a||!a.enabled||a.volume<25||a.volume>75||!c.pos)return 0;
   return audioCoverage(layout).some(p=>G.equal(p,c.pos))?speakerTiers[a.tier].bonus:0;
 }
 function preset(name){
   let base={...S.preset("open"),level:1,attachments:[],wallDecor:[],wallpaper:"plain",floorMaterial:"plain",speaker:null};
   if(name==="floor"){const v=placement(base,{id:"deco-plant",type:"plant",x:7,y:4,rot:0});if(!v.ok)throw Error(v.reason);return v.layout}
   if(name==="mounted"){const upgraded=setLevel(base,2).layout;const v=mount(upgraded,"small","sign","reward-sign");if(!v.ok)throw Error(v.reason);return v.layout}
   if(name==="materials"){base=setSurface(base,"wallpaper","warm").layout;base=setSurface(base,"floorMaterial","wood").layout;return base}
   return base;
 }
 function policy(layout,customer,slot,distance){return distance-attraction(layout,slot.fixtureId).total}
 function create(layout,options={}){const v=ensure(layout);if(!v.ok)throw Error(v.reason);return S.create(layout,{...options,targetPolicy:policy,visitPolicy:audioExposure,experiencePolicy:(layout,c,score)=>score+(c.result==="complete"?comfort(layout)+(c.experienceExposure??0):0)})}
 function simulate(layout,options={}){const s=create(layout,options);while(s.tick<s.tuning.horizon)S.tick(s);return s}
 function distribution(s){
   const selected=s.fixtureSelections??[],completed=s.fixtureCompletions??[];
   return s.layout.objects.filter(isShelf).map(o=>({id:o.id,name:S.types[o.type].name,bonus:attraction(s.layout,o.id).total,selected:selected.filter(e=>e.fixtureId===o.id).length,completed:completed.filter(e=>e.fixtureId===o.id).length,demand:demandOf(o)}));
 }
 const demandOf=o=>o.type==="fridge"||o.type==="freezer"?(o.coldMode??(o.type==="fridge"?"chilled":"frozen")):"general";
 function geometry(layout){
   const used=layout.objects.flatMap(G.cells).map(p=>G.key(p.x,p.y)).sort(),walk=[...G.reachable(layout)].sort(),slots=S.serviceSlots(layout).map(s=>s.fixtureId+":"+s.key+":"+s.face).sort();
   const capacities=layout.objects.filter(isShelf).map(o=>({id:o.id,capacity:S.types[o.type].capability.capacity??null})).sort((a,b)=>a.id.localeCompare(b.id));
   return {used,walk,slots,capacities};
 }
 function metrics(s){return {...S.metrics(s),occupied:geometry(s.layout).used.length,decorationCells:s.layout.objects.filter(o=>floorCatalog[o.type]).flatMap(G.cells).length,mounted:(s.layout.attachments??[]).length,wallDecor:(s.layout.wallDecor??[]).length,comfort:comfort(s.layout),audioReach:s.customers.filter(c=>(c.experienceExposure??0)>0).length,audioRadius:audioRadius(s.layout),distribution:distribution(s)}}
 return {S,G,MAX_BONUS,floorCatalog,mountCatalog,walls,wallpaper,floorMaterial,speakerTiers,tracks,audioRadius,audioCoverage,audioExposure,configureSpeaker,wallPoint,wallValid,comfort,setSurface,hang,unhang,isShelf,fixture,distance,attraction,coverage,ensure,placement,removeObject,setLevel,mount,unmount,preset,policy,create,simulate,distribution,geometry,metrics};
});
