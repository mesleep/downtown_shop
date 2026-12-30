import { Color,Label,Node } from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { type EmploymentCandidate, type EmploymentRole, EmploymentService } from "../../application/employee/EmploymentService";
import { ModalController } from "../ui/ModalController";
const ROLE_TEXT:Readonly<Record<EmploymentRole,string>>={idle:"待命",cashier:"收银",restock:"补货",consultation:"咨询",cook:"制作",service:"服务"};
const money=(c:number|null)=>c===null?"未发薪":`¥${(c/100).toFixed(2)}`;
/** Dispatch operations are supplied by the real runtime; absent capacity/actions are visibly disabled. */
export interface EmployeeManagementActions {
  readonly soloStart?:boolean;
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
  private mode:"staff"|"candidates"="staff";
  public constructor(parent:Node,viewport:CameraViewport,private readonly service:EmploymentService,private readonly actions:EmployeeManagementActions,onClose:()=>void){
    this.modal=new ModalController(parent,viewport,"员工管理",()=>{this.destroy();onClose();});
    if(this.actions.soloStart&&this.service.getContracts().length===0)this.mode="candidates";
    this.render();
  }
  private select(mode:"staff"|"candidates",index=0){this.mode=mode;this.selected=index;this.salaryDraft=null;this.message="";this.render();}
  public render():void{
    const m=this.modal;m.clearBody();
    const w=m.width,h=m.height,left=-w/2+24,top=h/2-90,row=Math.max(30,Math.min(44,(h-145)/12));
    const text=(name:string,s:string,y:number,x=0,width=w-55,color?:Color,size=19)=>m.addLabel(name,s,size,x,y,width,row,color,Label.HorizontalAlign.CENTER);
    const button=(label:string,x:number,y:number,width:number,action:()=>void,disabled=false)=>m.addButton({x,y,width,height:row-4,text:label,onClick:action,disabled,fontSize:18});
    const contracts=this.service.getContracts();
    const active=contracts.filter(c=>c.status!=="resigned");
    const wages=active.reduce((sum,c)=>sum+c.wageCents,0),arrears=this.service.getBills().filter(b=>b.status!=="paid").reduce((sum,b)=>sum+b.amountCents,0);
    text("PayrollSummary",`资金 ${money(this.service.getWalletCents())}    日薪 ${money(wages)}    欠薪 ${money(arrears)}`,top);
    button("在职／历史",-w*.24,top-row,w*.42,()=>this.select("staff"),this.mode==="staff");
    button("招聘候选",w*.24,top-row,w*.42,()=>this.select("candidates"),this.mode==="candidates");
    const candidates=this.service.getCandidates();
    const entries=this.mode==="staff"?contracts.map(c=>c.employeeId):candidates.filter(c=>!contracts.some(x=>x.employeeId===c.definition.id)).map(c=>c.definition.id);
    if(!entries.length){text("EmptyEmployment",this.actions.soloStart&&this.mode==="staff"?"当前独自经营 · 可打开招聘候选":"暂无"+(this.mode==="staff"?"员工":"候选人"),top-row*3);return;}
    this.selected=Math.max(0,Math.min(entries.length-1,this.selected));
    const id=entries[this.selected]!,candidate=candidates.find(c=>c.definition.id===id)!;
    const c=this.service.getContract(id);
    const nameY=top-row*2;
    button("‹",left+26,nameY,48,()=>this.select(this.mode,this.selected-1),this.selected===0);
    text("EmployeeName",candidate.definition.displayName+`  (${this.selected+1}/${entries.length})`,nameY,0,w-180,undefined,23);
    button("›",-left-26,nameY,48,()=>this.select(this.mode,this.selected+1),this.selected===entries.length-1);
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
      text("RecruitmentInfo",allowed?(this.actions.soloStart?"招聘后安排可用岗位，可在员工管理调整":"确认工资后招聘；实际岗位需另分配"):"暂无已接通的工作容量／招聘入口",top-row*6,0,w-45,allowed?ACCENT:WARN);
      button("确认招聘",0,top-row*7,w*.4,()=>{if(this.actions.recruit?.(candidate,draft))this.select("staff",contracts.length);else{this.message="招聘失败·无可用工作容量";this.render();}},!allowed);
    }else{
      const y=top-row*5;
      button(c.scheduledWage?"更新次日工资":"确认次日工资",0,y,w*.46,()=>{this.message=this.service.scheduleWage(id,draft)?"已确认，次日生效":"无法修改工资";this.salaryDraft=null;this.render();},c.status==="resigned"||draft===base);
      const bar=(name:string,v:number,max:number,x:number,ty:number,display?:string)=>{
        const bw=w*.25;const r=Math.max(0,Math.min(1,v/max));
        text(name,name+" "+(display??Math.round(v/max*100)+"%"),ty,x,bw);
        m.addRect("BarBg"+name,x,ty-row*.44,bw,8,BG);if(r>0)m.addRect("Bar"+name,x-bw/2+bw*r/2,ty-row*.44,bw*r,8,r<.35?WARN:ACCENT);
      };
      bar("积极性",c.motivation,100,-w*.30,top-row*6);
      bar("体力",c.staminaBps,10000,0,top-row*6);
      bar("信任",c.trust+100,200,w*.30,top-row*6,String(c.trust));
      const real=this.actions.getWork(id);
      text("ActualJob",real?`${ROLE_TEXT[real.role]} · ${real.actualStatus} · 效率 ${Math.round(this.service.speedBps(id,real.role)/100)}%`:"尚未分配真实工作",top-row*7,0,w-55,DIM);
      const warning=this.service.warning(id);
      text("EmployeeWarning",warning??`低薪连续 ${c.lowWageDays} 日 · 信任 ${c.trust}`,top-row*8,0,w-55,warning?WARN:DIM);
      const available=this.service.getBills().find(b=>b.employeeId===id&&b.status!=="paid");
      button(available?`补发 ${money(available.amountCents)}`:"无欠薪",-w*.31,top-row*9,w*.29,()=>{this.message=available&&this.service.payArrears(available.billId)?"补发成功":"资金不足";this.render();},!available);
      button(c.resting?"恢复工作":"安排休息",0,top-row*9,w*.29,()=>{this.message=this.actions.setResting?.(id,!c.resting)?"已调整":"正在服务，暂不能调整";this.render();},!this.actions.canSetResting?.(id,!c.resting));
      button("确认离职",w*.31,top-row*9,w*.29,()=>{this.message=this.actions.confirmDeparture?.(id)?"已完成交接":"尚未安全释放工作";this.render();},c.status!=="resignation_pending"||!this.actions.canConfirmDeparture?.(id));
      const roles:EmploymentRole[]=["idle","cashier","restock","consultation","cook","service"];
      roles.forEach((role,i)=>button(ROLE_TEXT[role],w*(i-2.5)*.148,top-row*10,w*.14,()=>{this.message=this.actions.assign?.(id,role)?"岗位已调整":"岗位不可用";this.render();},!this.actions.canAssign?.(id,role)));
    }
    if(this.message)text("EmploymentResult",this.message,top-row*11,0,w-55,ACCENT);
  }
  public destroy():void{this.modal.destroy();}
}
