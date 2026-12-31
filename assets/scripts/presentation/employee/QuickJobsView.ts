import {BlockInputEvents, Graphics, Label, Node, UITransform} from "cc";
import {addShopBox,addShopButton,addShopLabel,shopColor} from "../shop/ShopUiPrimitives";
import type {PolicyRole} from "../../application/work/WorkScheduler";

const captions={cashier:"收银",restock:"补货",consultation:"答疑",idle:"待命",cook:"制作",order:"采购"};
type Key=Exclude<PolicyRole,"cook">|"order";
function icon(node:Node,key:Key){
  const g=node.getComponent(Graphics)!;
  g.strokeColor=shopColor("mintStroke");g.lineWidth=3;
  const box=(x:number,y:number,w:number,h:number)=>{g.rect(x,y,w,h);g.stroke();};
  const line=(x:number,y:number,a:number,b:number)=>{g.moveTo(x,y);g.lineTo(a,b);g.stroke();};
  if(key==="cashier"){box(-16,3,32,12);box(-10,15,20,11);line(-6,9,6,9);}
  if(key==="restock"){box(-15,2,30,24);line(-15,17,15,17);box(-4,10,8,7);}
  if(key==="consultation"){g.roundRect(-17,7,34,21,5);g.stroke();line(-10,7,-10,0);line(-10,0,0,7);for(const x of [-8,0,8])box(x,17,1,1);}
  if(key==="idle"){box(-11,3,6,23);box(5,3,6,23);}
  if(key==="order"){box(-12,8,26,14);line(-18,29,-12,22);for(const x of [-7,10]){g.circle(x,1,3);g.stroke();}}
}

/** The first pick stays local. Only a complete pair or explicit standby changes policy. */
export function quickJobs(parent:Node,v:{width:number;height:number},x:number,y:number,name:string,status:string,
  roles:readonly PolicyRole[],blocked:boolean,save:(roles:PolicyRole[])=>boolean,cancel:()=>void,order:()=>void){
  const root=new Node("QuickJobs");root.layer=parent.layer;root.parent=parent;
  root.addComponent(UITransform).setContentSize(v.width,v.height);
  root.addComponent(BlockInputEvents);
  root.on(Node.EventType.TOUCH_END,cancel);
  const card=addShopBox(root,"JobsCard",{x:Math.max(250-v.width/2,Math.min(v.width/2-250,x)),
    y:y+339<v.height/2?y+187:y-115,width:486,height:208},{fill:shopColor("inkPanel"),stroke:shopColor("mintStroke"),radius:16});
  card.addComponent(BlockInputEvents);
  const text=(id:string,s:string,x:number,y:number,w:number,h:number)=>addShopLabel(card,id,s,h,{x,y,width:w,height:h+10},shopColor("mintStroke"),Label.HorizontalAlign.CENTER);
  const current=roles.map((k,i)=>(i?"②":"①")+captions[k]).join(" ");
  const title=text("JobsTitle",name+"   "+current+"   ·   "+status,-29,70,406,20);
  const hint=text("JobsHint",blocked?"暂不可换岗":"选 ① 主岗     ·     ② 副岗在主岗空闲时接手",0,-75,468,19);
  addShopButton(card,{name:"JobClose",box:{x:207,y:70,width:62,height:56},text:"×",fontSize:29,onClick:cancel});
  let first:PolicyRole|undefined;
  const badges:Label[]=[];
  const keys:Key[]=["cashier","restock","consultation","idle","order"];
  keys.forEach((key,i)=>{
    const x=(i-2)*93;
    const btn=addShopButton(card,{name:"Job_"+key,box:{x,y:-5,width:85,height:81},text:captions[key],fontSize:21,tone:"wood",onClick:()=>{
      if(key==="order"){order();return;}
      if(blocked){hint.string=status+" · 返岗后再安排";return;}
      if(key==="idle"&&first){first=undefined;title.string=name+"   "+current;hint.string="已清除暂选，重新选主岗";badges.forEach(b=>b.string="");return;}
      if(!first&&key!=="idle"){
        first=key;badges.forEach((b,j)=>b.string=j===i?"①":"");
        title.string=name+"   ① "+captions[key]+"    ② ？";
        hint.string="选 ② 副岗   ·   再点主岗可重选";return;
      }
      if(first===key){first=undefined;badges.forEach(b=>b.string="");title.string=name+"   "+current;hint.string="不能重复 · 请重新选主岗";return;}
      if(!save(first?[first,key]:[key]))hint.string="未更改 · 没有可用工作位";
    }});
    btn.getChildByName("Label")!.setPosition(0,-20,0);icon(btn,key);
    const n=key==="order"?-1:roles.indexOf(key);
    badges.push(text("JobBadge"+i,n===0?"①":n===1?"②":"",x+28,20,29,23));
  });
  return root;
}
