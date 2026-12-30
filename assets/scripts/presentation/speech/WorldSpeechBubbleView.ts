import {Color,Graphics,Label,Node,UITransform,EventTouch} from "cc";
import {WorldSpeechBubblePolicy,type SpeechCandidate,type SpeechAnchor,type SpeechViewport,type SpeechBubble} from "./WorldSpeechBubblePolicy";
const CREAM=new Color(255,246,224,242),EDGE=new Color(95,72,46,255),INK=new Color(46,40,33,255);
/** Generic world speech overlay: any actor ID/actual screen anchor may use this same controller. */
export class WorldSpeechBubbleView{
  private readonly root:Node;
  private readonly policy=new WorldSpeechBubblePolicy();
  private readonly rendered=new Map<string,{node:Node;graphic:Graphics;label:Label}>();
  private bubbles:readonly SpeechBubble[]=[];
  public constructor(private readonly worldRoot:Node,private readonly onConsultationTap?:(actorId:string,requestId:string)=>void){
    this.root=new Node("WorldSpeechBubbleLayer");this.root.layer=worldRoot.layer;this.root.parent=worldRoot;
  }
  public getDebugState():readonly SpeechBubble[]{return this.bubbles.map(b=>({...b,anchor:{...b.anchor}}));}
  public sync(candidates:readonly SpeechCandidate[],anchor:(id:string)=>SpeechAnchor|null,viewport:SpeechViewport,dt:number,visible:boolean):void{
    this.bubbles=this.policy.sync(candidates,anchor,viewport,dt,visible);
    const seen=new Set(this.bubbles.map(b=>b.key));
    this.rendered.forEach((v,key)=>{if(!seen.has(key)){v.node.destroy();this.rendered.delete(key);}});
    for(const b of this.bubbles){
      let r=this.rendered.get(b.key);
      if(!r){const node=new Node("WorldSpeech_"+b.actorId);node.layer=this.root.layer;node.parent=this.root;node.addComponent(UITransform);
        const graphic=node.addComponent(Graphics),textNode=new Node("SpeechText");textNode.layer=node.layer;textNode.parent=node;textNode.addComponent(UITransform);
        const label=textNode.addComponent(Label);label.color=INK;label.horizontalAlign=Label.HorizontalAlign.CENTER;label.verticalAlign=Label.VerticalAlign.CENTER;label.overflow=Label.Overflow.CLAMP;label.enableWrapText=true;label.useSystemFont=true;
        if(b.key.startsWith("consult:")&&this.onConsultationTap){
          node.on(Node.EventType.TOUCH_START,(e:EventTouch)=>{e.propagationStopped=true;});
          node.on(Node.EventType.TOUCH_END,(e:EventTouch)=>{e.propagationStopped=true;this.onConsultationTap?.(b.actorId,b.key.slice("consult:".length));});
        }
        r={node,graphic,label};this.rendered.set(b.key,r);}
      const rx=this.worldRoot.position.x,ry=this.worldRoot.position.y;
      r.node.setPosition(b.x-viewport.width/2-rx,b.y-viewport.height/2-ry,0);
      r.node.getComponent(UITransform)?.setContentSize(b.width,b.height);
      const halfW=b.width/2,halfH=b.height/2,tip=Math.max(-halfW+12,Math.min(halfW-12,b.anchor.x-b.x)),g=r.graphic;
      g.clear();g.fillColor=CREAM;g.strokeColor=EDGE;g.lineWidth=1.5;
      g.roundRect(-halfW,-halfH,b.width,b.height,9);g.fill();g.stroke();
      g.moveTo(tip-7,-halfH+1);g.lineTo(tip,-halfH-7);g.lineTo(tip+7,-halfH+1);g.close();g.fill();g.stroke();
      r.label.string=b.text;r.label.fontSize=b.fontSize;r.label.lineHeight=b.fontSize+4;r.label.node.getComponent(UITransform)?.setContentSize(b.width-14,b.height-8);
    }
    this.root.setSiblingIndex(this.worldRoot.children.length-1);
  }
  public destroy():void{this.policy.clear();this.rendered.clear();this.bubbles=[];if(this.root.isValid)this.root.destroy();}
}
