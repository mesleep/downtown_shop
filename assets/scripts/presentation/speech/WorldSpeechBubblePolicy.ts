/** Pure rendering policy. No game-time, RNG, engine, storage, or input dependencies. */
export interface SpeechCandidate {readonly actorId:string;readonly key:string;readonly text:string;readonly priority:number;readonly repeat?:boolean}
export interface SpeechAnchor {readonly x:number;readonly y:number}
export interface SpeechViewport {readonly width:number;readonly height:number}
export interface SpeechBubble extends SpeechCandidate {readonly anchor:SpeechAnchor;readonly x:number;readonly y:number;readonly width:number;readonly height:number;readonly fontSize:number}
interface BubbleClock {age:number;remaining:number;shown:boolean}
export const SPEECH_MAX_VISIBLE=2,SPEECH_SHOW_SECONDS=3.5,SPEECH_COOLDOWN_SECONDS=8;
const intersects=(a:SpeechBubble,b:SpeechBubble)=>Math.abs(a.x-b.x)<(a.width+b.width)/2+8&&Math.abs(a.y-b.y)<(a.height+b.height)/2+8;
function place(candidate:SpeechCandidate,anchor:SpeechAnchor,viewport:SpeechViewport,prior:readonly SpeechBubble[]):SpeechBubble|null{
  const compact=viewport.width<900||viewport.height<500,fontSize=compact?18:20;
  const count=Array.from(candidate.text).length;
  const width=Math.min(276,Math.max(112,Math.min(viewport.width-24,count*fontSize+26)));
  const lines=Math.max(1,Math.ceil(count*fontSize/Math.max(1,width-20)));
  const height=lines*(fontSize+4)+14,top=viewport.height-55,bottom=100;
  if(anchor.x<0||anchor.x>viewport.width||anchor.y<bottom||anchor.y>top)return null;
  const x=Math.max(width/2+12,Math.min(viewport.width-width/2-12,anchor.x));
  // Keep above real head. If no space above, suppress instead of covering the actor or top HUD.
  const y=anchor.y+height/2+8;
  if(y+height/2>top)return null;
  const bubble={...candidate,anchor,x,y,width,height,fontSize};
  return prior.some(p=>intersects(p,bubble))?null:bubble;
}
export class WorldSpeechBubblePolicy {
  private readonly clocks=new Map<string,BubbleClock>();
  public clear():void{this.clocks.clear();}
  public sync(candidates:readonly SpeechCandidate[],anchorFor:(actorId:string)=>SpeechAnchor|null,viewport:SpeechViewport,deltaSeconds:number,visible=true):readonly SpeechBubble[]{
    const elapsed=Number.isFinite(deltaSeconds)?Math.max(0,deltaSeconds):0;
    const available=new Map(candidates.map(c=>[c.key,c]));
    this.clocks.forEach((clock,key)=>{clock.age+=elapsed;clock.remaining=Math.max(0,clock.remaining-elapsed);if(!available.has(key)){clock.remaining=0;if(clock.age>=SPEECH_SHOW_SECONDS+SPEECH_COOLDOWN_SECONDS)this.clocks.delete(key);}});
    if(!visible)return [];
    const bubbles:SpeechBubble[]=[];
    // stable order with priority; newly appearing higher-priority consult displaces ordinary feedback.
    for(const c of candidates.slice().sort((a,b)=>b.priority-a.priority||a.key.localeCompare(b.key))){
      if(bubbles.length>=SPEECH_MAX_VISIBLE||bubbles.some(x=>x.actorId===c.actorId))continue;
      let clock=this.clocks.get(c.key);
      if(clock?.shown&&clock.remaining<=0&&(c.repeat!==true||clock.age<SPEECH_SHOW_SECONDS+SPEECH_COOLDOWN_SECONDS))continue;
      const anchor=anchorFor(c.actorId);if(!anchor)continue;
      const placed=place(c,anchor,viewport,bubbles);if(!placed)continue;
      if(!clock||clock.remaining<=0){clock={age:0,remaining:SPEECH_SHOW_SECONDS,shown:true};this.clocks.set(c.key,clock);}
      bubbles.push(placed);
    }
    return bubbles;
  }
}
