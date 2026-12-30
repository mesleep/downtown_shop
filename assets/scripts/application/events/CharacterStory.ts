// Shared by the game and Event Studio. Data only: no expression evaluator.
export interface Reply { id:string; label:string; trust:number; leave:number }
export type EmploymentNumericField="motivation"|"wageTrust"|"lowWageDays"|"actualWageCents"|"contractWageCents"|"expectedWageCents"|"staminaBps";
export type EmploymentStoryStatus="employed"|"resignation_pending"|"resigned";
export type EmploymentCondition={field:EmploymentNumericField;op:"gte"|"lte"|"eq";value:number}|{field:"status";op:"eq";value:EmploymentStoryStatus};
export interface EmploymentStoryFacts {
  readonly employeeId:string;readonly motivation:number;readonly trust:number;readonly lowWageDays:number;
  readonly actualWageCents:number|null;readonly contractWageCents:number;readonly expectedWageCents:number;readonly staminaBps:number;
  readonly status:EmploymentStoryStatus;
}
export const EMPLOYMENT_CONDITION_BOUNDS:Readonly<Record<EmploymentNumericField,readonly [number,number]>>={
  motivation:[0,100],wageTrust:[-100,100],lowWageDays:[0,1000000],actualWageCents:[0,1000000],contractWageCents:[1,1000000],expectedWageCents:[1,1000000],staminaBps:[0,10000],
};
export interface Scene {
  id:string; actor:string; place:string; minute:number; minTrust:number; maxTrust:number;
  after:string; delay:number; text:string; options:Reply[]; employmentConditions?:EmploymentCondition[];
}
export interface Stories { version:1; scenes:Scene[] }
export interface Memory { scene:string; reply:string; at:number; trust:number; leave:number }
export const trustOf = (history:readonly Memory[]) => history.reduce((n,m)=>n+m.trust,0);
export const returnAt = (history:readonly Memory[]) => history.reduce((n,m)=>Math.max(n,m.at+m.leave),0);
function check(ok:unknown,message:string):asserts ok { if(!ok) throw Error(message); }
function exact(x:unknown,keys:string) {
  check(x && typeof x==="object" && !Array.isArray(x) &&
    Object.keys(x).sort().join(" ")===keys.split(" ").sort().join(" "),"字段缺失或存在未知字段："+keys);
}
function num(n:number,a:number,b:number){check(Number.isSafeInteger(n)&&n>=a&&n<=b,"需要整数 "+a+" 至 "+b);}
function id(s:string){check(typeof s==="string"&&/^[a-z][a-z0-9_]{0,31}$/.test(s),"标识须为小写英文开头的英文、数字或下划线");}
function words(s:string,len:number){check(typeof s==="string"&&s.trim()&&s.length<=len&&!/[<>\x00-\x1f]/.test(s),"请填写纯文本，最多 "+len+" 字");}
function effect(o:Reply|Memory){num(o.trust,-10,10);num(o.leave,0,480);}
export function validateStories(raw:unknown):Stories {
  exact(raw,"version scenes");const pack=raw as Stories;
  check(pack.version===1&&Array.isArray(pack.scenes)&&pack.scenes.length>0&&pack.scenes.length<=24,"版本须为 1，支持 1–24 幕");
  const ids=new Set<string>(), paths=new Set<string>(), actorsByPath=new Map<string,string>();
  for(const s of pack.scenes){
    exact(s,"id actor place minute minTrust maxTrust after delay text options"+(s?.employmentConditions!==undefined?" employmentConditions":""));
    if(s.employmentConditions!==undefined){
      check(Array.isArray(s.employmentConditions)&&s.employmentConditions.length>=1&&s.employmentConditions.length<=8,"就业条件支持1–8条");
      for(const c of s.employmentConditions){
        exact(c,"field op value");
        if(c.field==="status"){check(c.op==="eq"&&["employed","resignation_pending","resigned"].includes(c.value),"非法就业状态");}
        else {
          check(Object.prototype.hasOwnProperty.call(EMPLOYMENT_CONDITION_BOUNDS,c.field)&&["gte","lte","eq"].includes(c.op),"非法就业事实字段或比较");
          const [min,max]=EMPLOYMENT_CONDITION_BOUNDS[c.field];num(c.value,min,max);
        }
      }
    }
    id(s.id);check(!ids.has(s.id),"重复幕 ID");ids.add(s.id);
    check(typeof s.actor==="string"&&/^employee_[a-z0-9_]{1,23}$/.test(s.actor)&&s.place==="scene_shop","只支持稳定员工ID、杂货店当班出场");
    num(s.minute,480,1199);num(s.minTrust,-240,240);num(s.maxTrust,s.minTrust,240);num(s.delay,0,10080);
    check(typeof s.after==="string"&&(s.after===""||(paths.has(s.after)&&actorsByPath.get(s.after)===s.actor)),"前置必须引用前面某幕的选择");
    words(s.text,58);check(Array.isArray(s.options)&&s.options.length>=1&&s.options.length<=3,"每幕 1–3 个选项");
    for(const o of s.options){
      exact(o,"id label trust leave");id(o.id);words(o.label,10);effect(o);
      const path=s.id+"."+o.id;check(!paths.has(path),"选项重复");paths.add(path);actorsByPath.set(path,s.actor);
    }
  }
  return pack;
}
export function restoreHistory(raw:unknown,now:number):Memory[]{
  if(raw===undefined)return [];
  check(Array.isArray(raw)&&raw.length<=256,"人物历史无效");
  const ids=new Set<string>();let first=0;
  return raw.map((m:Memory)=>{
    exact(m,"scene reply at trust leave");id(m.scene);id(m.reply);effect(m);num(m.at,first,now);
    check(!ids.has(m.scene),"重复剧情记录");ids.add(m.scene);first=m.at+m.leave;
    return {...m};
  });
}
export function employmentConditionsMatch(scene:Scene,facts?:EmploymentStoryFacts|null):boolean{
  if(!scene.employmentConditions?.length)return true;
  if(!facts||facts.employeeId!==scene.actor)return false;
  return scene.employmentConditions.every(c=>{
    if(c.field==="status")return facts.status===c.value;
    const value=c.field==="wageTrust"?facts.trust:facts[c.field];
    return typeof value==="number"&&Number.isSafeInteger(value)&&(c.op==="gte"?value>=c.value:c.op==="lte"?value<=c.value:value===c.value);
  });
}
export function eligible(pack:Stories,h:readonly Memory[],now:number,place:string,actor:string,duty:boolean,meeting:number,facts?:EmploymentStoryFacts|null){
  if(!duty||now<returnAt(h)||h.length>=256)return;
  const trust=trustOf(h);
  return pack.scenes.find(s=>{
    if(s.place!==place||s.actor!==actor||now%1440<s.minute||trust<s.minTrust||trust>s.maxTrust||h.some(m=>m.scene===s.id)||!employmentConditionsMatch(s,facts))return false;
    if(!s.after)return true;
    const m=h.find(x=>x.scene+"."+x.reply===s.after);
    return m && now>=m.at+s.delay && (meeting>m.at||Math.floor(now/1440)>Math.floor(m.at/1440));
  });
}
export function respond(h:readonly Memory[],s:Scene,o:Reply,now:number):Memory[]{
  check(s.options.includes(o)&&!h.some(m=>m.scene===s.id)&&now>=returnAt(h)&&h.length<256,"对话已处理或选项无效");
  return h.concat({scene:s.id,reply:o.id,at:now,trust:o.trust,leave:o.leave});
}
