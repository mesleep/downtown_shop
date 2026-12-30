import { Color, Label, Node } from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { StoreEnvironmentService } from "../../application/environment/StoreEnvironmentService";
import {
  WALLPAPERS,FLOOR_MATERIALS,SHELF_REWARDS,WALL_DECORATIONS,SPEAKER_TIERS,STORE_TRACKS,
  type StoreEnvironmentCommand,type StoreSpeaker,type WallpaperId,type FloorMaterialId,type ShelfRewardKind,type WallDecorationKind,type SpeakerQuality,type StoreTrackId,
} from "../../domain/environment/StoreEnvironment";
import { ModalController } from "../ui/ModalController";

type Page="surfaces"|"shelf"|"wall"|"speaker";
const ACTIVE=new Color(49,107,89),CREAM=new Color(246,231,197),MUTED=new Color(206,191,159),WARM=new Color(239,196,117);
const reasonText:Readonly<Record<string,string>>={
  ENV_REWARD_LOCKED:"门店实际等级不足，尚未解锁",ENV_INVALID_SHELF_HOST:"请选择有效货架",ENV_DUPLICATE_SHELF_SLOT:"此类挂件已安装",
  ENV_INVALID_WALL_SLOT:"无效墙位或入口",ENV_DUPLICATE_WALL_SLOT:"该墙位已被其他设施使用",ENV_INVALID_SPEAKER:"音响设置不合法",
  ENV_INVALID_COMMAND:"未执行，配置不合法",
};
const keys=<T extends Record<string,unknown>>(value:T):Array<keyof T & string>=>Object.keys(value) as Array<keyof T & string>;

/** Real Cocos panel. UI local selection is disposable; every confirmed action calls public environment command. */
export class StoreEnvironmentPanel {
  private readonly modal:ModalController;
  private page:Page="surfaces";
  private hostIndex=0;
  private wallIndex=0;
  private notice="";
  private draftSpeaker:StoreSpeaker|null=null;
  public constructor(parent:Node, viewport:CameraViewport, private readonly service:StoreEnvironmentService, onClose:()=>void,private readonly onChanged:()=>void){
    this.modal=new ModalController(parent,viewport,"店内装修",onClose,undefined,{width:1030,height:650});
    this.render();
  }
  public get root():Node{return this.modal.root;}
  public destroy():void{this.modal.destroy();}
  public refresh():void{this.render();}
  private issue(command:StoreEnvironmentCommand):void {
    const r=this.service.execute(command);
    this.notice=r.ok?"已应用 · 真实配置已更新":(reasonText[r.reason]??r.reason);
    if(r.ok){this.draftSpeaker=null;this.onChanged();}
    this.render();
  }
  private render():void{
    const view=this.service.getView(),s=view.snapshot;
    this.modal.clearBody();
    const w=this.modal.width,h=this.modal.height,inner=w-44, unit=Math.max(35,(h-166)/6),top=h/2-106;
    const y=(row:number):number=>top-row*unit;
    const button=(text:string,x:number,row:number,width:number,click:()=>void,active=false,disabled=false,fill?:Color)=>this.modal.addButton({x,y:y(row),width,height:Math.min(42,unit-4),text,onClick:click,fontSize:Math.min(19,Math.max(13,width/10)),disabled,...(fill?{fill}:active?{fill:ACTIVE}:{} )});
    const label=(id:string,text:string,row:number,color=CREAM,size=19)=>this.modal.addLabel(id,text,size,0,y(row),inner,Math.max(30,unit),color,Label.HorizontalAlign.CENTER,true);
    const choices=(values:readonly {text:string;active:boolean;disabled?:boolean;action:()=>void;fill?:Color}[],row:number):void=>{
      const width=(inner-(values.length-1)*8)/values.length;
      values.forEach((v,i)=>button(v.text,-inner/2+width/2+i*(width+8),row,width,v.action,v.active,v.disabled??false,v.fill));
    };
    const tabs:readonly {id:Page;name:string}[]=[{id:"surfaces",name:"墙纸地砖"},{id:"shelf",name:"货架挂件"},{id:"wall",name:"墙面挂饰"},{id:"speaker",name:"音响"}];
    choices(tabs.map(t=>({text:t.name,active:this.page===t.id,action:()=>{this.page=t.id;this.draftSpeaker=null;if(t.id==="speaker"&&s.speaker!==null){const existing=view.wallSlots.findIndex(p=>p.wallId===s.speaker?.wallId&&p.slot===s.speaker?.slot);if(existing>=0)this.wallIndex=existing;}this.render();}})),0);
    if(this.page==="surfaces"){
      label("SurfaceInfo",`舒适 +${view.surfaceComfort} · 无额外占格`,1,WARM);
      choices(keys(WALLPAPERS).map(id=>({text:WALLPAPERS[id].name+(s.wallpaperId===id?" ✓":""),active:s.wallpaperId===id,action:()=>this.issue({kind:"wallpaper",id:id as WallpaperId})})),2);
      choices(keys(FLOOR_MATERIALS).map(id=>({text:FLOOR_MATERIALS[id].name+(s.floorMaterialId===id?" ✓":""),active:s.floorMaterialId===id,action:()=>this.issue({kind:"floor",id:id as FloorMaterialId})})),3);
      label("SurfaceRule","实地体验后的成功顾客评价增加，每类最多 +2。",4,MUTED,16);
      label("SurfaceFee","装修费用待定 · 本轮不结费，不直接增加销售额",5,MUTED,16);
    }else if(this.page==="shelf"){
      this.hostIndex=Math.min(this.hostIndex,Math.max(0,view.hosts.length-1));const host=view.hosts[this.hostIndex];
      choices([{text:"‹ 上一架",active:false,disabled:view.hosts.length<2,action:()=>{this.hostIndex=(this.hostIndex+view.hosts.length-1)%view.hosts.length;this.render();}},{text:host?.name??"无货架",active:true,disabled:true,action:()=>{}},{text:"下一架 ›",active:false,disabled:view.hosts.length<2,action:()=>{this.hostIndex=(this.hostIndex+1)%view.hosts.length;this.render();}}],1);
      label("ShelfCapacity",host?`容量 ${host.capacity} · 真实门店 Lv${view.level} · 不占格`:"没有可用宿主",2,WARM);
      choices(keys(SHELF_REWARDS).map(k=>{
        const kind=k as ShelfRewardKind,def=SHELF_REWARDS[kind],installed=host!==undefined&&s.shelfAttachments.some(a=>a.hostId===host.id&&a.kind===kind);
        return {text:installed?`${def.name} · 卸下`:`${view.level<def.unlockLevel?"🔒 ":""}Lv${def.unlockLevel} ${def.name} +${def.bonusBps/100}%`,active:installed,disabled:!host||(!installed&&view.level<def.unlockLevel),action:()=>{if(host)this.issue(installed?{kind:"unmountShelf",hostId:host.id,reward:kind}:{kind:"mountShelf",hostId:host.id,reward:kind});}};
      }),3);
      label("ShelfRule","真实升级解锁 · 不额外收费、不减少容量与取货位置",4,MUTED,16);
      label("ShelfAttraction","仅影响兼容且有货的附近货架选择，拥堵仍会产生代价。",5,MUTED,16);
    }else{
      this.wallIndex=Math.min(this.wallIndex,Math.max(0,view.wallSlots.length-1));
      const wall=view.wallSlots[this.wallIndex];
      choices([{text:"‹ 上一墙位",active:false,disabled:view.wallSlots.length<2,action:()=>{this.wallIndex=(this.wallIndex+view.wallSlots.length-1)%view.wallSlots.length;this.draftSpeaker=null;this.render();}},{text:wall?.displayName??"无可用墙位",active:true,disabled:true,action:()=>{}},{text:"下一墙位 ›",active:false,disabled:view.wallSlots.length<2,action:()=>{this.wallIndex=(this.wallIndex+1)%view.wallSlots.length;this.draftSpeaker=null;this.render();}}],1);
      const occupied=wall===undefined?undefined:s.wallDecorations.find(a=>a.wallId===wall.wallId&&a.slot===wall.slot);
      const speakerHere=wall!==undefined&&s.speaker?.wallId===wall.wallId&&s.speaker.slot===wall.slot;
      if(this.page==="wall"){
        label("WallInfo",occupied?WALL_DECORATIONS[occupied.kind].name+" · 当前已挂":speakerHere?"音响占用此墙位":"空墙位 · 不占用地格",2,WARM);
        choices(keys(WALL_DECORATIONS).map(k=>({text:WALL_DECORATIONS[k].name,active:occupied?.kind===k,disabled:!wall||!!occupied||speakerHere,action:()=>{if(wall)this.issue({kind:"mountWall",position:{wallId:wall.wallId,slot:wall.slot},decoration:k as WallDecorationKind});}})),3);
        button("撤下当前墙挂",0,4,inner*.6,()=>{if(wall)this.issue({kind:"unmountWall",position:{wallId:wall.wallId,slot:wall.slot}});},false,!occupied);
        label("WallRule","挂画/暖灯提高附近陈列吸引力，不堵通道。费用待定。",5,MUTED,16);
      } else {
        if(!this.draftSpeaker&&wall)this.draftSpeaker=s.speaker?{...s.speaker,wallId:wall.wallId,slot:wall.slot}:{wallId:wall.wallId,slot:wall.slot,quality:"basic",trackId:"town_shop",volume:50,enabled:true};
        const draft=this.draftSpeaker;
        if(!draft){label("NoSpeakerWall","没有合法墙位",2);return;}
        const patch=(v:Partial<StoreSpeaker>):void=>{this.draftSpeaker={...draft,...v};this.render();};
        choices(keys(SPEAKER_TIERS).map(k=>({text:SPEAKER_TIERS[k].name+` · ${SPEAKER_TIERS[k].radiusCells}格`,active:draft.quality===k,action:()=>patch({quality:k as SpeakerQuality})})),2);
        const tracks=keys(STORE_TRACKS),ti=tracks.indexOf(draft.trackId),track=STORE_TRACKS[draft.trackId];
        choices([{text:"‹ 曲目",active:false,action:()=>patch({trackId:tracks[(ti+tracks.length-1)%tracks.length] as StoreTrackId})},{text:track.name+(track.isAvailable?" · 可播":" · 缺音源"),active:true,disabled:true,action:()=>{}},{text:"曲目 ›",active:false,action:()=>patch({trackId:tracks[(ti+1)%tracks.length] as StoreTrackId})}],3);
        choices([{text:"音量 −",active:false,action:()=>patch({volume:Math.max(0,draft.volume-10)})},{text:`${draft.volume}%`,active:true,disabled:true,action:()=>{}},{text:"音量 +",active:false,action:()=>patch({volume:Math.min(100,draft.volume+10)})},{text:draft.enabled?"开启 ✓":"关闭",active:draft.enabled,action:()=>patch({enabled:!draft.enabled})}],4);
        choices([{text:s.speaker?"应用设置 / 移动":"安装音响",active:true,disabled:!!occupied,action:()=>this.issue({kind:"configureSpeaker",speaker:draft})},{text:"移除音响",active:false,disabled:s.speaker===null,action:()=>this.issue({kind:"configureSpeaker",speaker:null})}],5);
      }
    }
    const bottom=-h/2+26;
    this.modal.addLabel("StoreEnvironmentNotice",this.notice||"调整配置不写交易账本 · 已提交配置才生效",15,0,bottom,inner,36,MUTED,Label.HorizontalAlign.CENTER,true);
  }
}
