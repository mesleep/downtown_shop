(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FoodDemo=api})(globalThis,function(){
'use strict';
// All values below are trial tuning, not production economy. Money is integer cents; ticks = game minutes.
const MENU=[
 {id:'oden',name:'关东煮',price:750,duration:4,recipe:{broth:1,fishcake:2},visual:'锅'},
 {id:'hotdog',name:'热狗',price:650,duration:3,recipe:{sausage:1,bun:1},visual:'烤炉'},
 {id:'rice',name:'加热饭团',price:550,duration:2,recipe:{rice:1},visual:'微波炉'},
 {id:'noodles',name:'热拌面',kind:'meal',price:1250,duration:5,recipe:{noodles:1,topping:1},visual:'面锅'},
 {id:'bowl',name:'热拌饭',kind:'meal',price:1350,duration:5,recipe:{ricebase:1,topping:1},visual:'饭锅'},
];
const MATERIALS={broth:{name:'高汤份',cost:70,initial:8},fishcake:{name:'鱼豆腐等',cost:105,initial:16},sausage:{name:'香肠',cost:150,initial:8},bun:{name:'面包',cost:70,initial:8},rice:{name:'饭团',cost:220,initial:8},noodles:{name:'面条份',cost:250,initial:10},ricebase:{name:'米饭份',cost:280,initial:10},topping:{name:'正餐配料份',cost:160,initial:20}};
const ADDONS={drink:{name:"饮料",price:350,cost:150,initial:16,chance:.65},tissue:{name:"纸巾",price:200,cost:75,initial:16,chance:.38}};
const FACILITIES={
 counter:{id:'prepared_food_counter',category:'prepared_food',footprint:{cols:3,rows:2},workerPorts:[{x:0,y:-1},{x:1,y:-1},{x:2,y:-1}],orderPorts:[{x:0,y:2}],pickupPorts:[{x:2,y:2}],maxStations:3,cost:35000,menu:MENU.map(m=>m.id)},
 table:{id:'dining_table',category:'dining',footprint:{cols:2,rows:1},seatPorts:[{x:0,y:-1},{x:1,y:-1},{x:0,y:1},{x:1,y:1}],cost:12000},
 bar:{id:'window_bar',category:'dining',footprint:{cols:3,rows:1},seatPorts:[{x:0,y:1},{x:1,y:1},{x:2,y:1}],cost:9000}
};
const DEFAULT={workers:3,speed:100,seats:5,wage:14,seatPatience:4,eatDuration:6,patience:12,initialStock:100,addonStock:100};
// Preallocated deterministic intent rolls, independent of worker/seat/stock decisions.
const roll=(i,salt)=>{let n=Math.imul(i+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967296};
const DEMAND=Array.from({length:24},(_,i)=>({id:'G'+String(i+1).padStart(2,'0'),at:1+Math.floor(i/3)*4+i%3,menu:MENU[i%3].id,dine:i%4!==1,intentRoll:roll(i,1),mealRoll:roll(i,2),drinkRoll:roll(i,3),tissueRoll:roll(i,4)}));
const HORIZON=64, RECENT=20;
const reasonNames={smooth:'顺利取餐',slow:'等待较久',timeout:'等餐超时',stockout:'缺少原料',noSeat:'无座改带走',cancelled:'主动取消'};
const score={smooth:95,slow:75,timeout:30,stockout:40,noSeat:60,cancelled:35};
const clone=o=>JSON.parse(JSON.stringify(o));
const sum=a=>a.reduce((n,x)=>n+x,0);
const recipeCost=m=>sum(Object.entries(m.recipe).map(([id,q])=>MATERIALS[id].cost*q));
function config(input={}){
 const p={...DEFAULT,...input};
 for(const [k,min,max] of [['workers',0,3],['speed',50,150],['seats',0,8],['wage',0,100],['seatPatience',1,20],['eatDuration',1,20],['patience',1,30],['initialStock',0,200],['addonStock',0,200]]){
  if(!Number.isSafeInteger(p[k])||p[k]<min||p[k]>max)throw Error('invalid tuning '+k);
 }return p;
}
function create(input={}){
 const p=config(input),stock=Object.fromEntries(Object.entries(MATERIALS).map(([id,m])=>[id,Math.floor(m.initial*p.initialStock/100)]));
 const addons=Object.fromEntries(Object.entries(ADDONS).map(([id,m])=>[id,Math.floor(m.initial*p.addonStock/100)]));
 return {tuning:p,tick:0,addons,initialAddons:{...addons},demandIndex:0,stock,initialStock:{...stock},orders:[],workers:Array.from({length:p.workers},(_,i)=>({id:'员工'+(i+1),enabled:true,orderId:null})),seats:Array.from({length:p.seats},(_,i)=>({id:'座'+(i+1),orderId:null,until:null})),ratings:[],ledger:[],events:[],seatMinutes:0,staffBusyMinutes:0,staffActiveMinutes:0,paused:false,complete:false};
}
const find=(s,id)=>s.orders.find(o=>o.id===id);
function log(s,text){s.events.unshift({tick:s.tick,text});s.events=s.events.slice(0,24)}
function ledger(s,kind,amount,orderId=null,materials=null){s.ledger.push({kind,amount,orderId,materials,tick:s.tick})}
function chooseIntent(s,request){
 const free=s.seats.filter(v=>v.orderId===null).length,waiters=s.orders.filter(o=>o.phase==="seat_wait").length;
 const soon=s.seats.some(v=>v.until!==null&&v.until-s.tick<=2);
 const chance=s.seats.length===0?.10:free>waiters?.62:soon&&waiters===0?.36:.14;
 const meal=request.intentRoll<chance;
 return {...request,menu:meal?(request.mealRoll<.5?"noodles":"bowl"):request.menu,dine:request.dine||meal,intentChance:chance};
}
function placeOrder(s,request){
 if(find(s,request.id))return false;
 const m=MENU.find(x=>x.id===request.menu);
 if(!m||typeof request.id!=='string'||typeof request.dine!=='boolean')return false;
 const o={id:request.id,menuId:m.id,dine:request.dine,phase:'queued',at:s.tick,patience:s.tuning.patience,workerId:null,startedAt:null,readyAt:null,servedAt:null,paid:false,ingredientCost:0,spent:false,seatId:null,seatDeadline:null,rating:null,finishedAt:null,reason:null,crossChecked:false,addonMissing:0,addons:[],seatStartedAt:null,drinkRoll:request.drinkRoll??1,tissueRoll:request.tissueRoll??1,intentChance:request.intentChance??null};
 s.orders.push(o);log(s,o.id+' 点单 '+m.name+(o.dine?'（堂食）':'（带走）'));return true;
}
function terminate(s,o,reason){
 if(o.rating!==null)return false;
 o.phase='done';o.reason=reason;o.finishedAt=s.tick;const modifiers=[];
 if(o.seatStartedAt!==null&&o.paid&&o.phase==='done'&&reason!=="noSeat"){modifiers.push({reason:"完成堂食",delta:8});const delay=o.seatStartedAt-o.servedAt;if(delay>0)modifiers.push({reason:"等位",delta:-Math.min(12,delay*3)});}
 if(o.addonMissing>0)modifiers.push({reason:"连带商品缺货",delta:-Math.min(10,o.addonMissing*5)});
 o.rating=Math.max(0,Math.min(100,score[reason]+sum(modifiers.map(m=>m.delta))));
 const worker=s.workers.find(w=>w.orderId===o.id);if(worker)worker.orderId=null;
 const seat=s.seats.find(v=>v.orderId===o.id);if(seat){seat.orderId=null;seat.until=null;}
 s.ratings.push({orderId:o.id,score:o.rating,reason,modifiers,tick:s.tick});
 log(s,o.id+' 离店 · '+reasonNames[reason]+' · '+o.rating+'分');return true;
}
function cancel(s,id,reason='cancelled'){
 const o=find(s,id);if(!o||o.phase==='done'||o.paid||!['cancelled','timeout','stockout'].includes(reason))return false;
 if(o.spent)ledger(s,'waste',o.ingredientCost,o.id);
 return terminate(s,o,reason);
}
function collect(s,id){
 const o=find(s,id);if(!o||o.paid||o.phase!=='ready')return false;
 const m=MENU.find(m=>m.id===o.menuId);o.paid=true;o.servedAt=s.tick;ledger(s,'revenue',m.price,o.id);ledger(s,'soldCost',o.ingredientCost,o.id);
 log(s,o.id+' 外带/取餐付款 +¥'+(m.price/100).toFixed(2));
 if(o.dine){o.phase='seat_wait';o.seatDeadline=s.tick+s.tuning.seatPatience;}
 else terminate(s,o,s.tick-o.at>Math.floor(o.patience*.65)?'slow':'smooth');
 return true;
}
function setWorker(s,index,enabled){
 const w=s.workers[index];if(!w||typeof enabled!=='boolean'||w.enabled===enabled)return false;
 w.enabled=enabled;if(!enabled&&w.orderId){
   const o=find(s,w.orderId);if(o?.phase==='cooking'){// Interrupted food is discarded, not charged to customer, and no duplicate raw material.
      cancel(s,o.id,'cancelled');log(s,w.id+' 离岗，中断制作，食材计损耗');
   }w.orderId=null;
 }return true;
}
function seatAddons(s,o){
 if(o.crossChecked||o.phase!=="eating"||o.seatStartedAt===null||!o.paid)return false;
 o.crossChecked=true;
 for(const [id,a] of Object.entries(ADDONS)){
   if(o[id+"Roll"]>=a.chance)continue;
   if(s.addons[id]<=0){o.addonMissing++;log(s,o.id+" 想买"+a.name+"但缺货");continue;}
   s.addons[id]--;o.addons.push(id);ledger(s,"addonRevenue",a.price,o.id,{[id]:1});ledger(s,"addonCost",a.cost,o.id,{[id]:1});log(s,o.id+" 入座连带购买 "+a.name+" +¥"+(a.price/100).toFixed(2));
 }return true;
}
function assign(s,o,w){
 const m=MENU.find(x=>x.id===o.menuId);
 if(Object.entries(m.recipe).some(([id,q])=>s.stock[id]<q)){cancel(s,o.id,'stockout');return false}
 for(const [id,q] of Object.entries(m.recipe))s.stock[id]-=q;
 o.spent=true;o.ingredientCost=recipeCost(m);ledger(s,'material',o.ingredientCost,o.id,{...m.recipe});
 o.phase='cooking';o.workerId=w.id;o.startedAt=s.tick;o.readyAt=s.tick+Math.max(1,Math.ceil(m.duration*100/s.tuning.speed));w.orderId=o.id;
 log(s,w.id+' 开始 '+o.id+'，耗时 '+(o.readyAt-s.tick)+'分钟');return true;
}
function step(s){
 if(s.complete)return s;
 s.tick++;
 while(s.demandIndex<DEMAND.length&&DEMAND[s.demandIndex].at<=s.tick){placeOrder(s,chooseIntent(s,DEMAND[s.demandIndex]));s.demandIndex++}
 // Shift wage charged per active worker-minute inside trial window, independent of occupancy.
 for(const w of s.workers)if(w.enabled&&s.tick<=HORIZON)ledger(s,'labor',s.tuning.wage);
 // A wait is measured from order placement through pickup; at deadline cancellation has priority over work/pickup.
 for(const o of s.orders)if(!o.paid&&o.phase!=='done'&&s.tick-o.at>=o.patience)cancel(s,o.id,'timeout');
 for(const w of s.workers){
   if(!w.enabled||!w.orderId)continue;
   const o=find(s,w.orderId);
   if(o.phase==='cooking'&&o.readyAt<=s.tick){o.phase='ready';o.pickupAt=s.tick+1;w.orderId=null;log(s,o.id+' 出餐，下一分钟取餐')}
 }
 for(const o of s.orders)if(o.phase==='ready'&&o.pickupAt<=s.tick)collect(s,o.id);
 for(const v of s.seats)if(v.orderId!==null&&v.until<=s.tick){
   const o=find(s,v.orderId);terminate(s,o,o.servedAt-o.at>Math.floor(o.patience*.65)?'slow':'smooth');
 }
 for(const o of s.orders.filter(o=>o.phase==='seat_wait').sort((a,b)=>a.servedAt-b.servedAt||a.id.localeCompare(b.id))){
   const v=s.seats.find(v=>v.orderId===null);
   if(v){v.orderId=o.id;v.until=s.tick+s.tuning.eatDuration;o.seatId=v.id;o.seatStartedAt=s.tick;o.phase='eating';seatAddons(s,o);log(s,o.id+' 入座 '+v.id+' 至 '+v.until);}
   else if(s.tick>=o.seatDeadline)terminate(s,o,'noSeat');
 }
 for(const w of s.workers.filter(w=>w.enabled&&w.orderId===null)){
   // Failed stock candidates don't occupy station and subsequent customers can still order FIFO.
   let o=s.orders.find(o=>o.phase==='queued');
   while(o){if(assign(s,o,w))break;o=s.orders.find(o=>o.phase==='queued')}
 }
 if(s.tick<=HORIZON){s.seatMinutes+=s.seats.filter(v=>v.orderId!==null).length;s.staffBusyMinutes+=s.workers.filter(w=>w.enabled&&w.orderId!==null).length;s.staffActiveMinutes+=s.workers.filter(w=>w.enabled).length;}
 if(s.tick>=HORIZON&&s.demandIndex===DEMAND.length&&s.orders.every(o=>o.phase==='done'))s.complete=true;
 return s;
}
function metrics(s){
 const byKind=k=>sum(s.ledger.filter(l=>l.kind===k).map(l=>l.amount));
 const reasons=Object.fromEntries(Object.keys(reasonNames).map(r=>[r,s.ratings.filter(x=>x.reason===r).length]));
 const recent=s.ratings.slice(-RECENT),served=s.orders.filter(o=>o.paid);
 const addonRevenue=byKind('addonRevenue'),addonCost=byKind('addonCost'),revenue=byKind('revenue')+addonRevenue,soldCost=byKind('soldCost')+addonCost,loss=byKind('waste'),labor=byKind('labor');
 const meals=s.orders.filter(o=>MENU.find(m=>m.id===o.menuId).kind==='meal');
 return {arrivals:s.orders.length,mealOrders:meals.length,mealServed:meals.filter(o=>o.paid).length,addonUnits:sum(s.orders.map(o=>o.addons.length)),addonRevenue,addonCost,addonMissing:sum(s.orders.map(o=>o.addonMissing)),averageTicket:served.length?revenue/served.length:null,served:served.length,dropped:s.orders.filter(o=>o.phase==='done'&&!o.paid).length,revenue,soldCost,material:byKind('material'),loss,labor,gross:revenue-soldCost,net:revenue-soldCost-loss-labor,waiting:served.length?sum(served.map(o=>o.servedAt-o.at))/served.length:null,rating:recent.length?sum(recent.map(r=>r.score))/recent.length:null,samples:recent.length,allRatings:s.ratings.length,reasons,occupied:s.seats.filter(v=>v.orderId!==null).length,seatMinutes:s.seatMinutes,seatUtilization:s.seats.length&&s.tick?100*s.seatMinutes/(s.seats.length*Math.min(s.tick,HORIZON)):null,staffBusyMinutes:s.staffBusyMinutes,staffUtilization:s.staffActiveMinutes?100*s.staffBusyMinutes/s.staffActiveMinutes:null,stockValue:sum(Object.entries(s.stock).map(([id,q])=>q*MATERIALS[id].cost))+sum(Object.entries(s.addons).map(([id,q])=>q*ADDONS[id].cost)),eaten:s.orders.filter(o=>o.phase==='done'&&o.paid&&o.dine&&o.seatId).length};
}
function run(params={}){const s=create(params);while(!s.complete&&s.tick<200)step(s);return metrics(s)}
return {MENU,MATERIALS,ADDONS,FACILITIES,DEFAULT,DEMAND,HORIZON,RECENT,reasonNames,score,config,create,chooseIntent,placeOrder,step,collect,cancel,setWorker,metrics,run,clone,recipeCost};
});
