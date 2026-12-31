import { Color,Graphics,Label,Node,Sprite,UITransform } from "cc";
import { PixelArtLibrary } from "../art/PixelArtLibrary";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { type EmploymentCandidate, type EmploymentRole, EmploymentService } from "../../application/employee/EmploymentService";
import type { EnduranceView,EnduranceProfile } from "../../domain/employee/EmployeeEndurance";
import type { PolicyRole,WorkActorPolicy } from "../../application/work/WorkScheduler";
import { ModalController } from "../ui/ModalController";
const ROLE_TEXT:Readonly<Record<EmploymentRole,string>>={idle:"待命",cashier:"收银",restock:"补货",consultation:"咨询",cook:"制作",service:"服务"};
const restLabel=(e:EnduranceView,restFacilityMode=false):string=>{
  if(e.phase==="draining")return (e.forcedRest?"体力不足":"主动休息")+(restFacilityMode?" · 完成本次工作后安排休息":" · 完成本次工作后原地休息");
  if(e.phase==="resting_here")return (e.forcedRest?"强制":"主动")+"原地休息 · "+e.restMinutes+"/至少15分 · 达70%自动回岗";
  if(e.phase==="to_rest")return "前往休息椅 · 在途不恢复";
  if(e.phase==="resting_facility")return "休息椅恢复 · "+e.restMinutes+"分 · 达70%自动回岗";
  return e.warning?"体力偏低 · 注意安排休息":"在岗待命不恢复体力";
};
const money=(c:number|null)=>c===null?"未发薪":`¥${(c/100).toFixed(2)}`;
/** Dispatch operations are supplied by the real runtime; absent capacity/actions are visibly disabled. */
export interface EmployeeManagementActions {
  readonly soloStart?:boolean;
  readonly scheduled?:boolean;
  readonly quickJobs?:boolean;
  readonly endurance?:boolean;
  readonly restFacilityMode?:boolean;
  /** Opt-in graphical staff cards for daily-operations only. */
  readonly visualCards?:boolean;
  /** Optional real continuation action for a later integrated staff workflow. */
  extraStaffAction?(id:string):{readonly label:string;readonly enabled:boolean;readonly invoke:()=>void}|null;
  getEndurance?(id:string):EnduranceView|null;
  getEnduranceProfile?(id:string):EnduranceProfile|null;
  getPolicy?(id:string):WorkActorPolicy|null;
  setPolicy?(id:string,roles:readonly PolicyRole[]):boolean;
  isDraining?(id:string):boolean;
  getWork(id:string): {readonly role:EmploymentRole;readonly actualStatus:string}|null;
  canRecruit?(candidate:EmploymentCandidate):boolean;
  recruit?(candidate:EmploymentCandidate,amountCents:number):boolean;
  canSetResting?(id:string,resting:boolean):boolean;
  setResting?(id:string,resting:boolean):boolean;
  canAssign?(id:string,role:EmploymentRole):boolean;
  assign?(id:string,role:EmploymentRole):boolean;
  canConfirmDeparture?(id:string):boolean;
  confirmDeparture?(id:string):boolean;
}
const ACCENT=new Color(151,218,160),WARN=new Color(255,190,116),DIM=new Color(190,185,174),BG=new Color(71,66,64);
export class EmployeeManagementView {
  private readonly modal:ModalController;
  private selected=0;
  private salaryDraft:number|null=null;
  private message="";
  private mode:"staff"|"candidates"|"policy"="staff";
  private policyDraft:PolicyRole[]|null=null;
  private visualDetails=false;
  public constructor(parent:Node,viewport:CameraViewport,private readonly service:EmploymentService,private readonly actions:EmployeeManagementActions,onClose:()=>void,openPolicy=false){
    this.modal=new ModalController(parent,viewport,"员工管理",()=>{this.destroy();onClose();},undefined,this.actions.visualCards?{width:Math.min(980,viewport.width-24),height:Math.min(590,viewport.height-16)}:undefined);
    if(this.actions.soloStart&&this.service.getContracts().length===0)this.mode="candidates";
    else if(this.actions.scheduled&&!this.actions.quickJobs&&openPolicy)this.mode="policy";
    this.render();
  }
  private select(mode:"staff"|"candidates"|"policy",index=0){this.mode=mode;this.selected=index;this.salaryDraft=null;this.policyDraft=null;this.visualDetails=false;this.message="";this.render();}
  /** Existing portrait is only used for its original identity; others use an honest identity placeholder. */
  private visualPortrait(id:string,x:number,y:number,size:number):void{
    const m=this.modal,n=m.addRect("VisualPortrait_"+id,x,y,size,size,new Color(32,64,68),new Color(137,191,164));
    const frame=id==="employee_young_clerk"?PixelArtLibrary.getCurrent()?.get("art/characters/portraits/employee")??null:null;
    if(frame){const child=new Node("ActualPortrait");child.layer=n.layer;child.parent=n;child.addComponent(UITransform).setContentSize(size-10,size-10);const sprite=child.addComponent(Sprite);sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.spriteFrame=frame;return;}
    const g=n.getComponent(Graphics)!;g.fillColor=new Color(232,185,125);g.circle(0,size*.15,size*.18);g.fill();g.fillColor=new Color(104,170,162);g.roundRect(-size*.29,-size*.36,size*.58,size*.34,size*.12);g.fill();
    g.fillColor=new Color(59,62,57);g.roundRect(-size*.19,size*.24,size*.38,size*.10,size*.04);g.fill();
  }
  private visualRoleIcon(role:string,x:number,y:number):void{
    const n=this.modal.addRect("VisualRoleIcon_"+role,x,y,34,34,new Color(37,64,65),new Color(97,146,135));const g=n.getComponent(Graphics)!,color=new Color(234,207,149);
    g.strokeColor=color;g.fillColor=color;g.lineWidth=2;
    if(role==="cashier"){g.roundRect(-11,-7,22,14,2);g.stroke();g.circle(0,0,4);g.stroke();g.moveTo(-7,0);g.lineTo(-4,0);g.stroke();}
    else if(role==="restock"){g.rect(-9,-9,18,18);g.stroke();g.moveTo(-9,2);g.lineTo(9,2);g.stroke();g.moveTo(0,2);g.lineTo(0,9);g.stroke();}
    else if(role==="cook"){g.roundRect(-10,-7,20,13,2);g.stroke();g.moveTo(-12,7);g.lineTo(12,7);g.stroke();g.moveTo(-3,11);g.lineTo(3,11);g.stroke();}
    else if(role==="consultation"||role==="service"){g.roundRect(-10,-4,20,13,3);g.stroke();g.moveTo(-4,-4);g.lineTo(-7,-10);g.lineTo(1,-4);g.stroke();g.circle(-4,2,1);g.fill();g.circle(0,2,1);g.fill();g.circle(4,2,1);g.fill();}
    else{g.circle(0,0,8);g.stroke();g.moveTo(-3,0);g.lineTo(3,0);g.stroke();}
  }
  /** v19-only graphical layout, using the same actual commands as the legacy form. */
  private renderVisual():void{
    const m=this.modal,w=m.width,h=m.height,top=h/2-92,bottom=-h/2+44;
    const contracts=this.service.getContracts(),active=contracts.filter(c=>c.status!=="resigned"),candidates=this.service.getCandidates();
    const entries=this.mode==="staff"?contracts.map(c=>c.employeeId):candidates.filter(c=>!contracts.some(x=>x.employeeId===c.definition.id)).map(c=>c.definition.id);
    const moneyText=`资金 ${money(this.service.getWalletCents())}    日薪合计 ${money(active.reduce((n,c)=>n+c.wageCents,0))}`;
    const panel=new Color(41,69,70),ink=new Color(30,51,53),muted=new Color(183,206,196),cream=new Color(252,239,212),gold=new Color(243,199,116),green=new Color(118,204,169);
    const text=(name:string,value:string,x:number,y:number,width:number,size=18,color=cream,align=Label.HorizontalAlign.CENTER)=>m.addLabel(name,value,size,x,y,width,30,color,align);
    const button=(label:string,x:number,y:number,width:number,action:()=>void,disabled=false,primary=false)=>m.addButton({text:label,x,y,width,height:42,fontSize:18,onClick:action,disabled,fill:primary?new Color(40,137,109):panel,stroke:primary?green:new Color(129,166,153)});
    const bar=(id:string,value:number,max:number,x:number,y:number,width:number,color=green)=>{const f=Math.max(0,Math.min(1,value/Math.max(1,max)));m.addRect(id+"Bg",x,y,width,10,ink);if(f>0)m.addRect(id+"Fill",x-width/2+width*f/2,y,width*f,10,color);};
    text("VisualPayroll",moneyText,w*.26,top,w*.43,17,gold);
    button("在职",-w*.40,top,w*.15,()=>this.select("staff"),this.mode==="staff");
    button("招聘",-w*.23,top,w*.15,()=>this.select("candidates"),this.mode==="candidates",this.mode==="candidates");
    if(!this.actions.quickJobs)button("岗位策略",-w*.06,top,w*.15,()=>this.select("policy"),!this.actions.scheduled||active.length===0);
    if(!entries.length){text("VisualEmpty",this.mode==="staff"?"当前没有员工，先去招聘。":"没有新的招聘候选。",0,0,w*.85,22,muted);if(this.mode==="staff")button("查看候选",0,-55,w*.26,()=>this.select("candidates"),false,true);return;}
    this.selected=Math.max(0,Math.min(this.selected,entries.length-1));const id=entries[this.selected]!,c=candidates.find(x=>x.definition.id===id)!;const contract=this.service.getContract(id);
    const selector=top-58;if(entries.length<=4){const unit=Math.min(w*.22,(w-60)/entries.length);entries.forEach((entry,i)=>button(candidates.find(x=>x.definition.id===entry)?.definition.displayName??entry,(i-(entries.length-1)/2)*unit,selector,unit-9,()=>this.select(this.mode,i),i===this.selected,i===this.selected));}
    else{button("‹",-w*.32,selector,w*.1,()=>this.select(this.mode,this.selected-1),this.selected===0);text("VisualPage",c.definition.displayName+`  ${this.selected+1}/${entries.length}`,0,selector,w*.50,20);button("›",w*.32,selector,w*.1,()=>this.select(this.mode,this.selected+1),this.selected===entries.length-1);}
    const cardTop=selector-30,cardBottom=bottom+66,cardH=Math.max(140,cardTop-cardBottom),cy=(cardTop+cardBottom)/2;
    const left=-w*.255,right=w*.245,bw=w*.455,portraitSize=Math.min(92,cardH*.34),identityY=cardTop-portraitSize/2-12;
    m.addRect("VisualIdentityCard",left,cy,bw,cardH,panel,new Color(109,147,137));m.addRect("VisualSkillCard",right,cy,bw,cardH,panel,new Color(109,147,137));
    this.visualPortrait(id,left-bw*.30,identityY,portraitSize);
    text("VisualName",c.definition.displayName,left+bw*.12,identityY+18,bw*.60,27);
    text("VisualIdentity",contract?(contract.status==="resigned"?"已离职":"在职员工"):"招聘候选",left+bw*.12,identityY-14,bw*.60,17,muted);
    const profile=this.actions.getEnduranceProfile?.(id),e=this.actions.getEndurance?.(id);
    if(!contract){
      text("VisualStaminaCapacity","体力容量 "+(profile?.capacityUnits??"—"),left,identityY-portraitSize/2-25,bw-30,19,gold);
      if(profile){bar("VisualCapacity",profile.capacityUnits,Math.max(profile.capacityUnits,12000),left,identityY-portraitSize/2-45,bw*.72,gold);text("VisualRecovery","恢复倍率 "+Math.round(profile.restRecoveryMultiplierBps/100)+"%",left,identityY-portraitSize/2-65,bw-30,16,muted);}
      text("VisualAbilities","能力",right,cardTop-23,bw-24,21);
      const skills:[string,string,number][]=[["cashier","收银",c.skills.cashier],["restock","补货",c.skills.restock],["cook","制作",c.skills.cook],["service","服务",c.skills.service]];
      const yStart=cardTop-62,step=Math.min(47,Math.max(29,(cardH-79)/4));
      skills.forEach(([role,name,value],i)=>{const y=yStart-i*step;this.visualRoleIcon(role,right-bw*.40,y);text("VisualSkill_"+role,name,right-bw*.28,y,bw*.20,16,cream);bar("VisualSkillBar_"+role,value,15000,right+bw*.065,y,bw*.40);text("VisualSkillValue_"+role,Math.round(value/100)+"%",right+bw*.39,y,bw*.20,17,gold);});
      const draft=this.salaryDraft??c.expectedWageCents;const allowed=!!this.actions.canRecruit?.(c)&&!!this.actions.recruit;
      text("VisualWages",`期望 ${money(c.expectedWageCents)} / 日    拟付 ${money(draft)} / 日`,left,cardBottom+23,bw-20,18,gold);
      button("− ¥1",-w*.42,bottom+9,w*.13,()=>{this.salaryDraft=Math.max(1,draft-100);this.render();});button("+ ¥1",-w*.27,bottom+9,w*.13,()=>{this.salaryDraft=Math.min(1000000,draft+100);this.render();});
      button("− ¥5",-w*.12,bottom+9,w*.13,()=>{this.salaryDraft=Math.max(1,draft-500);this.render();});button("+ ¥5",w*.03,bottom+9,w*.13,()=>{this.salaryDraft=Math.min(1000000,draft+500);this.render();});
      button(allowed?"确认招聘":"暂无招聘容量",w*.33,bottom+9,w*.28,()=>{if(this.actions.recruit?.(c,draft))this.select("staff",contracts.length);else{this.message="招聘未成功 · 请检查容量/条件";this.render();}},!allowed,true);
      if(this.message)text("VisualFeedback",this.message,0,bottom-23,w*.85,15,gold);
    }else{
      const real=this.actions.getWork(id),policy=this.actions.getPolicy?.(id),status=real?(real.actualStatus===ROLE_TEXT[real.role]?real.actualStatus:ROLE_TEXT[real.role]+" · "+real.actualStatus):"暂无岗位";
      text("VisualContractWage",`日薪 ${money(contract.wageCents)}`,left+bw*.12,identityY-42,bw*.60,17,gold);
      const stats:[string,number,number,string][]=[["体力",e?.staminaUnits??contract.staminaBps,e?.capacityUnits??10000,e?`${e.staminaUnits}/${e.capacityUnits}`:`${Math.round(contract.staminaBps/100)}%`],["积极性",contract.motivation,100,`${contract.motivation}%`],["信任",contract.trust+100,200,String(contract.trust)]];
      const step=Math.min(42,Math.max(29,(cardH-91)/3));stats.forEach(([name,value,max,display],i)=>{const y=cardTop-46-i*step;text("VisualStat_"+name,name,right-bw*.36,y,bw*.24,17);bar("VisualStatBar_"+name,value,max,right+bw*.04,y,bw*.43,value/max<.35?WARN:green);text("VisualStatValue_"+name,display,right+bw*.37,y,bw*.28,16,gold);});
      const policyY=cardBottom+35;
      text("VisualActualState",e&&e.phase!=="available"?restLabel(e,this.actions.restFacilityMode):status,left,identityY-portraitSize/2-25,bw-22,17,muted);
      if(policy){const roles=policy.orderedRoles;const unit=Math.min(105,(bw-20)/roles.length);roles.forEach((role,i)=>{const x=left+(i-(roles.length-1)/2)*unit;this.visualRoleIcon(role,x,policyY+19);text("VisualPolicyRole"+i,(i===0?"主 ":"备 ")+ROLE_TEXT[role],x,policyY-8,unit-3,14,gold);});}
      if(this.visualDetails){
        const paid=contract.lastActualWageCents,base=contract.scheduledWage?.amountCents??contract.wageCents,draft=this.salaryDraft??base,arrears=this.service.getBills().find(b=>b.employeeId===id&&b.status!=="paid");
        text("VisualContractDetails",`期望 ${money(c.expectedWageCents)} · 最近实发 ${money(paid)} · 拟调 ${money(draft)}`,right,cardBottom+48,bw-16,16,gold);
        button("− ¥1",right-bw*.33,cardBottom+10,bw*.25,()=>{this.salaryDraft=Math.max(1,draft-100);this.render();});button("+ ¥1",right-bw*.05,cardBottom+10,bw*.25,()=>{this.salaryDraft=Math.min(1000000,draft+100);this.render();});button("确认次日工资",right+bw*.27,cardBottom+10,bw*.34,()=>{this.message=this.service.scheduleWage(id,draft)?"次日工资已确认":"无法调薪";this.salaryDraft=null;this.render();},contract.status==="resigned"||draft===base);
        button(arrears?`补发 ${money(arrears.amountCents)}`:"无欠薪",-w*.32,bottom+9,w*.23,()=>{this.message=arrears&&this.service.payArrears(arrears.billId)?"补发成功":"补发失败";this.render();},!arrears);
        button("确认离职",0,bottom+9,w*.23,()=>{this.message=this.actions.confirmDeparture?.(id)?"已完成交接":"尚未安全释放";this.render();},contract.status!=="resignation_pending"||!this.actions.canConfirmDeparture?.(id));
        button("返回概览",w*.31,bottom+9,w*.23,()=>{this.visualDetails=false;this.render();},false,true);
      }else{
        text("VisualWorkMinutes",e?`今日工作 ${e.workload.activeMinutes}分 · 休息 ${e.workload.restMinutes}分`:"",right,cardBottom+28,bw-20,16,muted);
        const requesting=e?e.phase==="available":!contract.resting,canRest=this.actions.canSetResting?.(id,requesting)===true;
        const extra=this.actions.extraStaffAction?.(id)??null;
        const pos=extra?[-.36,-.12,.12,.36]:[-.32,0,.31];const actionWidth=extra?w*.21:w*.24;
        button(requesting?"安排休息":e?.phase==="draining"?"安全交接":e?.canResume?"恢复工作":"休息中",w*pos[0]!,bottom+9,actionWidth,()=>{this.message=this.actions.setResting?.(id,requesting)?"已调整":"当前不可调整";this.render();},!canRest);
        if(!this.actions.quickJobs)button("编辑岗位",w*pos[1]!,bottom+9,actionWidth,()=>this.select("policy",Math.max(0,active.findIndex(x=>x.employeeId===id))),!this.actions.scheduled||contract.status==="resigned",true);
        button("合同详情",w*pos[2]!,bottom+9,actionWidth,()=>{this.visualDetails=true;this.render();});
        if(extra)button(extra.label,w*pos[3]!,bottom+9,actionWidth,extra.invoke,!extra.enabled);
      }
      if(this.message)text("VisualFeedback",this.message,0,bottom-23,w*.85,15,gold);
    }
    const head=m.panel.getChildByName("Button_关闭");if(head)head.setSiblingIndex(m.panel.children.length-1);
  }
  public render():void{
    const m=this.modal;m.clearBody();
    if(this.actions.visualCards&&this.mode!=="policy"){this.renderVisual();return;}
    const w=m.width,h=m.height,left=-w/2+24,top=h/2-90,row=Math.max(30,Math.min(44,(h-145)/12));
    const text=(name:string,s:string,y:number,x=0,width=w-55,color?:Color,size=19)=>m.addLabel(name,s,size,x,y,width,row,color,Label.HorizontalAlign.CENTER);
    const button=(label:string,x:number,y:number,width:number,action:()=>void,disabled=false)=>m.addButton({x,y,width,height:row-4,text:label,onClick:action,disabled,fontSize:18});
    const contracts=this.service.getContracts();
    const active=contracts.filter(c=>c.status!=="resigned");
    const wages=active.reduce((sum,c)=>sum+c.wageCents,0),arrears=this.service.getBills().filter(b=>b.status!=="paid").reduce((sum,b)=>sum+b.amountCents,0);
    text("PayrollSummary",`资金 ${money(this.service.getWalletCents())}    日薪 ${money(wages)}    欠薪 ${money(arrears)}`,top);
    if(this.actions.scheduled){
      button("在职／历史",-w*.32,top-row,w*.29,()=>this.select("staff"),this.mode==="staff");
      button("招聘候选",0,top-row,w*.29,()=>this.select("candidates"),this.mode==="candidates");
      if(!this.actions.quickJobs)button("岗位策略",w*.32,top-row,w*.29,()=>this.select("policy"),this.mode==="policy");
    }else{
      button("在职／历史",-w*.24,top-row,w*.42,()=>this.select("staff"),this.mode==="staff");
      button("招聘候选",w*.24,top-row,w*.42,()=>this.select("candidates"),this.mode==="candidates");
    }
    const candidates=this.service.getCandidates();
    const entries=this.mode==="policy"?active.map(c=>c.employeeId):this.mode==="staff"?contracts.map(c=>c.employeeId):candidates.filter(c=>!contracts.some(x=>x.employeeId===c.definition.id)).map(c=>c.definition.id);
    if(!entries.length){text("EmptyEmployment",this.mode==="policy"?"暂无可配置员工 · 请先招聘":this.actions.soloStart&&this.mode==="staff"?"当前独自经营 · 可打开招聘候选":"暂无"+(this.mode==="staff"?"员工":"候选人"),top-row*3);return;}
    this.selected=Math.max(0,Math.min(entries.length-1,this.selected));
    const id=entries[this.selected]!,candidate=candidates.find(c=>c.definition.id===id)!;
    const c=this.service.getContract(id);
    const nameY=top-row*2;
    button("‹",left+26,nameY,48,()=>this.select(this.mode,this.selected-1),this.selected===0);
    text("EmployeeName",candidate.definition.displayName+`  (${this.selected+1}/${entries.length})`,nameY,0,w-180,undefined,23);
    button("›",-left-26,nameY,48,()=>this.select(this.mode,this.selected+1),this.selected===entries.length-1);
    if(this.mode==="policy"){
      const policy=this.actions.getPolicy?.(id);
      if(!policy){text("NoActualPolicy","没有实际策略",top-row*3);return;}
      const real=this.actions.getWork(id),draining=this.actions.isDraining?.(id)===true,e=this.actions.getEndurance?.(id);
      const display=(roles:readonly PolicyRole[])=>roles.map((role,i)=>(i===0?"主岗 ":"备"+i+" ")+ROLE_TEXT[role]).join(" → ");
      text("PolicyApplied","已应用："+display(policy.orderedRoles),top-row*3,0,w-55,ACCENT,17);
      text("PolicyActual",real?"实际："+ROLE_TEXT[real.role]+" · "+real.actualStatus:"尚无实际工作",top-row*4,0,w-55,DIM,18);
      text("PolicyTransition",e&&e.phase!=="available"?restLabel(e,this.actions.restFacilityMode):policy.returnPendingRole?"正安全完成当前工作 → "+ROLE_TEXT[policy.returnPendingRole]:draining?"正在安全交接当前工作":"主岗无任务满3游戏分钟后再尝试备用",top-row*5,0,w-55,draining||policy.returnPendingRole||e&&e.phase!=="available"?WARN:DIM,15);
      const roles=this.policyDraft??[...policy.orderedRoles];this.policyDraft=roles;
      const edit=(next:PolicyRole[])=>{this.policyDraft=next;this.message="";this.render();};
      text("PolicyDraft","编辑顺序（先主岗，再依次备用）",top-row*6,0,w-55,undefined,17);
      roles.forEach((role,i)=>{
        const x=(i-(roles.length-1)/2)*w*.29,y=top-row*7,bw=w*.27;
        m.addRect("PolicySlot"+i,x,y,bw,row-4,i===0?new Color(34,116,107):BG);
        text("PolicySlotLabel"+i,(i===0?"主岗":"备"+i)+" · "+ROLE_TEXT[role],y,x,bw,undefined,18);
        const cy=y-row;
        button("←"+ROLE_TEXT[role],x-bw*.31,cy,bw*.32,()=>{const next=roles.slice();[next[i-1],next[i]]=[next[i]!,next[i-1]!];edit(next);},i===0);
        button(ROLE_TEXT[role]+"→",x,cy,bw*.32,()=>{const next=roles.slice();[next[i+1],next[i]]=[next[i]!,next[i+1]!];edit(next);},i===roles.length-1);
        button("×"+ROLE_TEXT[role],x+bw*.31,cy,bw*.32,()=>edit(roles.filter((_,j)=>j!==i)),roles.length===1);
      });
      const addRoles:PolicyRole[]=["cashier","restock","consultation","idle","cook"];
      addRoles.forEach((role,i)=>button("+"+ROLE_TEXT[role],w*(i-2)*.187,top-row*9,w*.174,()=>edit(role==="idle"?["idle"]:roles[0]==="idle"?[role]:[...roles,role]),role==="cook"||roles.includes(role)||roles.length>=4));
      text("PolicyLimit",this.message||"待命单独设置 · 制作暂未接入调度",top-row*10,0,w-60,this.message?(this.message.startsWith("未")?WARN:ACCENT):DIM,15);
      const different=roles.join(",")!==policy.orderedRoles.join(",");
      button("应用策略",-w*.22,top-row*11,w*.39,()=>{const ok=this.actions.setPolicy?.(id,roles)===true;this.message=ok?"策略已应用 · 按实际工作交接":"未应用 · 当前岗位或设施不可用";if(ok)this.policyDraft=null;this.render();},!different);
      button("还原已应用",w*.22,top-row*11,w*.39,()=>{this.policyDraft=null;this.message="";this.render();},!different);
      return;
    }
    const expected=candidate.expectedWageCents,base=c?.scheduledWage?.amountCents??c?.wageCents??expected;
    const draft=this.salaryDraft??base;
    text("WageComparison",c?`期望 ${money(expected)} / 合同 ${money(c.wageCents)} / 最近实发 ${money(c.lastActualWageCents)}`:`期望日薪 ${money(expected)}`,top-row*3);
    const adjustY=top-row*4;
    button("- ¥5",-w*.34,adjustY,w*.15,()=>{this.salaryDraft=Math.max(1,draft-500);this.render();});
    button("- ¥1",-w*.17,adjustY,w*.15,()=>{this.salaryDraft=Math.max(1,draft-100);this.render();});
    text("SalaryDraft",money(draft),adjustY,0,w*.18,ACCENT);
    button("+ ¥1",w*.17,adjustY,w*.15,()=>{this.salaryDraft=Math.min(1000000,draft+100);this.render();});
    button("+ ¥5",w*.34,adjustY,w*.15,()=>{this.salaryDraft=Math.min(1000000,draft+500);this.render();});
    if(!c){
      const allowed=!!this.actions.recruit&&!!this.actions.canRecruit?.(candidate);
      text("CandidateSkills",`收银 ${candidate.skills.cashier/100}%  补货 ${candidate.skills.restock/100}%  制作 ${candidate.skills.cook/100}%  服务 ${candidate.skills.service/100}%`,top-row*5);
      const profile=this.actions.getEnduranceProfile?.(id),candidateOffset=profile?1:0;
      if(profile)text("CandidateEndurance","体力容量 "+profile.capacityUnits+" · 原地恢复 "+Math.round(profile.restRecoveryMultiplierBps/100)+"%",top-row*6,0,w-55,ACCENT,18);
      text("RecruitmentInfo",allowed?(this.actions.soloStart?"招聘后安排可用岗位，可在员工管理调整":"确认工资后招聘；实际岗位需另分配"):"暂无已接通的工作容量／招聘入口",top-row*(6+candidateOffset),0,w-45,allowed?ACCENT:WARN);
      button("确认招聘",0,top-row*(7+candidateOffset),w*.4,()=>{if(this.actions.recruit?.(candidate,draft))this.select("staff",contracts.length);else{this.message="招聘失败·无可用工作容量";this.render();}},!allowed);
    }else{
      const y=top-row*5;
      button(c.scheduledWage?"更新次日工资":"确认次日工资",0,y,w*.46,()=>{this.message=this.service.scheduleWage(id,draft)?"已确认，次日生效":"无法修改工资";this.salaryDraft=null;this.render();},c.status==="resigned"||draft===base);
      const bar=(name:string,v:number,max:number,x:number,ty:number,display?:string)=>{
        const bw=w*.25;const r=Math.max(0,Math.min(1,v/max));
        text(name,name+" "+(display??Math.round(v/max*100)+"%"),ty,x,bw);
        m.addRect("BarBg"+name,x,ty-row*.44,bw,8,BG);if(r>0)m.addRect("Bar"+name,x-bw/2+bw*r/2,ty-row*.44,bw*r,8,r<.35?WARN:ACCENT);
      };
      bar("积极性",c.motivation,100,-w*.30,top-row*6);
      const e=this.actions.getEndurance?.(id);
      if(e)bar("体力",e.staminaUnits,e.capacityUnits,0,top-row*6,e.staminaUnits+"/"+e.capacityUnits);
      else bar("体力",c.staminaBps,10000,0,top-row*6);
      bar("信任",c.trust+100,200,w*.30,top-row*6,String(c.trust));
      const real=this.actions.getWork(id);
      text("ActualJob",e&&e.phase!=="available"?restLabel(e,this.actions.restFacilityMode):real?`${ROLE_TEXT[real.role]} · ${real.actualStatus} · 效率 ${Math.round(this.service.speedBps(id,real.role)/100)}%`:"尚未分配真实工作",top-row*7,0,w-55,DIM);
      const warning=this.service.warning(id);
      text("EmployeeWarning",e?(warning?warning+" · ":"")+(!warning&&e.warning&&e.phase==="available"?"体力偏低 · ":"")+"今日实际工作 "+e.workload.activeMinutes+"分 · 休息 "+e.workload.restMinutes+"分":warning??`低薪连续 ${c.lowWageDays} 日 · 信任 ${c.trust}`,top-row*8,0,w-55,warning||e?.warning?WARN:DIM,17);
      const available=this.service.getBills().find(b=>b.employeeId===id&&b.status!=="paid");
      button(available?`补发 ${money(available.amountCents)}`:"无欠薪",-w*.31,top-row*9,w*.29,()=>{this.message=available&&this.service.payArrears(available.billId)?"补发成功":"资金不足";this.render();},!available);
      if(e){
        const requesting=e.phase==="available",resuming=e.canResume;
        const caption=requesting?(this.actions.restFacilityMode?"安排休息":"安排原地休息"):e.phase==="draining"?"交接后休息":resuming?"恢复工作":e.phase==="to_rest"?"前往休息椅":e.phase==="resting_facility"?"椅位休息 · 自动回岗":"原地休息 · 自动回岗";
        button(caption,0,top-row*9,w*.29,()=>{const ok=this.actions.setResting?.(id,requesting);this.message=ok?(requesting?"已安排 · 安全交接后休息":"已恢复工作"):"尚未满足恢复条件";this.render();},(!requesting&&!resuming)||!this.actions.canSetResting?.(id,requesting));
      }else button(c.resting?"恢复工作":"安排休息",0,top-row*9,w*.29,()=>{this.message=this.actions.setResting?.(id,!c.resting)?"已调整":"正在服务，暂不能调整";this.render();},!this.actions.canSetResting?.(id,!c.resting));
      button("确认离职",w*.31,top-row*9,w*.29,()=>{this.message=this.actions.confirmDeparture?.(id)?"已完成交接":"尚未安全释放工作";this.render();},c.status!=="resignation_pending"||!this.actions.canConfirmDeparture?.(id));
      if(this.actions.scheduled){
        const main=this.actions.getPolicy?.(id)?.orderedRoles[0];
        if(!this.actions.quickJobs)button(main?"主岗："+ROLE_TEXT[main]+" · 编辑岗位策略":"编辑岗位策略",0,top-row*10,w*.65,()=>this.select("policy",Math.max(0,active.findIndex(x=>x.employeeId===id))),c.status==="resigned");
      }else{
        const roles:EmploymentRole[]=["idle","cashier","restock","consultation","cook","service"];
        roles.forEach((role,i)=>button(ROLE_TEXT[role],w*(i-2.5)*.148,top-row*10,w*.14,()=>{this.message=this.actions.assign?.(id,role)?"岗位已调整":"岗位不可用";this.render();},!this.actions.canAssign?.(id,role)));
      }
    }
    if(this.message)text("EmploymentResult",this.message,top-row*11,0,w-55,ACCENT);
  }
  public destroy():void{this.modal.destroy();}
}
