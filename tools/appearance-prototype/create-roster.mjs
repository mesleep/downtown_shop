/** Node24: run after Web Mobile build; no network, assets, or new dependencies. */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { CUSTOMER_APPEARANCES, buildCharacterGeometry } from "../../assets/scripts/presentation/animation/CharacterAppearance.ts";
const output = resolve(process.argv[2] ?? "build/web-mobile/appearance-roster.html");
const body = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>小城有间店 · 角色外观原型</title>
<style>
*{box-sizing:border-box}body{font:16px system-ui,sans-serif;margin:0;background:#f5f0e7;color:#353b3a}main{max-width:1160px;margin:auto;padding:22px}h1{font-size:25px;margin:0 0 5px}p{margin:4px 0 15px;color:#666}header{display:flex;gap:12px;align-items:center;flex-wrap:wrap;border-bottom:1px solid #d8cbb8;padding-bottom:14px}button,select{font:inherit;padding:7px 11px;border:1px solid #c2b9a6;border-radius:6px;background:white;color:inherit}section{display:grid;grid-template-columns:132px repeat(3,minmax(0,1fr));gap:8px;align-items:center;margin:8px 0}.label{font-size:17px;font-weight:700}.sub{font-size:12px;font-weight:normal;color:#76736c}.card{background:#fffdf8;border:1px solid #d9d1c3;display:grid;grid-template-columns:100px 1fr;align-items:center;border-radius:8px;padding:6px;min-width:0}.card svg{width:100px;height:120px;display:block}.id{font:12px monospace;color:#727b78}.name{font-size:14px;font-weight:650}.dimensions{font-size:12px;color:#686761}.foot{stroke:#c2b9aa;stroke-dasharray:2 2;stroke-width:.6}footer{font-size:13px;color:#6a675f;margin-top:12px}@media(max-width:800px){main{padding:12px}section{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.label{grid-column:1/-1}.card{display:flex;flex-direction:column;align-items:center;text-align:center}.card svg{height:105px;width:100%}}
</style><main><h1>小城有间店 · 15 款几何角色原型</h1><p>只验证身高、体型、八向朝向、脚底轴心与步态。并非最终美术。</p><header><label>朝向 <select id="direction"></select></label><button id="walk">开始走路预览</button><label>步相 <input type="range" id="phase" min="0" max="1000" value="0"></label><span id="phaseLabel">0.00</span></header><div id="roster"></div><footer>尺寸均为原始 48×72 逻辑角色单元；虚线为统一脚底轴心。游戏与本页共用同一个纯几何生成器。</footer></main>
<script>
const profiles=${JSON.stringify(CUSTOMER_APPEARANCES)};
const buildCharacterGeometry=${buildCharacterGeometry.toString()};
const groups=[["office","普通上班族","成人 · 通勤"],["sporty","运动青年","青年 · 轻快"],["middle","微胖中年人","成人 · 宽体型"],["student","学生","儿童 / 少年 / 青少年"],["elder","老年人","较矮 · 成熟"]];
const roster=document.querySelector("#roster"), direction=document.querySelector("#direction"), phase=document.querySelector("#phase"), phaseLabel=document.querySelector("#phaseLabel"), walk=document.querySelector("#walk");
for(const [column,name] of ["下","左下","左","左上","上","右上","右","右下"].entries()){const item=document.createElement("option");item.value=column;item.textContent=name;direction.append(item)}
const nodes=[];
for(const [family,title,sub] of groups){
 const section=document.createElement("section");section.innerHTML="<div class=label>"+title+"<div class=sub>"+sub+"</div></div>";
 for(const p of profiles.filter(p=>p.family===family)){
  const card=document.createElement("article");card.className="card";
  card.innerHTML='<svg viewBox="-28 -74 56 84" aria-label="'+p.displayName+'"><path class="foot" d="M -24 0 H 24"/><g class="body" transform="scale(1,-1)"></g></svg><div><div class="name">'+p.displayName+'</div><div class="id">'+p.id+'</div><div class="dimensions">'+p.age+' · 身高 '+p.height+' / 躯宽 '+p.bodyWidth+'</div></div>';
  nodes.push([card.querySelector(".body"),p]);section.append(card);
 }roster.append(section);
}
let active=false,manual=false,start=0;
function draw(value,moving){
 const column=Number(direction.value);
 phaseLabel.textContent=value.toFixed(2);
 for(const [node,p] of nodes){
  const g=buildCharacterGeometry(p,{column,moving,phaseCycles:value});
  node.innerHTML=g.shapes.map(s=>s.type==="ellipse"?'<ellipse cx="'+s.x+'" cy="'+s.y+'" rx="'+s.rx+'" ry="'+s.ry+'" fill="'+s.color+'"/>':'<polygon points="'+s.points.map(v=>v.join(",")).join(" ")+'" fill="'+s.color+'"/>').join("");
 }
}
function tick(t){if(!active)return;const value=((t-start)/900)%1;phase.value=Math.floor(value*1000);draw(value,true);requestAnimationFrame(tick)}
walk.onclick=()=>{active=!active;manual=false;walk.textContent=active?"停止走路预览":"开始走路预览";if(active){start=performance.now();requestAnimationFrame(tick)}else{phase.value=0;draw(0,false)}};
phase.oninput=()=>{active=false;manual=true;walk.textContent="开始走路预览";draw(Number(phase.value)/1000,true)};
direction.onchange=()=>draw(Number(phase.value)/1000,active||manual);
draw(0,false);
</script>`;
mkdirSync(dirname(output),{recursive:true});
writeFileSync(output,body);
console.log("Generated geometry roster:",output);
