import {describe,it,expect} from "vitest";
import {controlToGround,groundToControl,controlPathLength,type PlayerControlSpace} from "../../../assets/scripts/application/world/PlayerControlSpace";
import {sweepPlayerMovement} from "../../../assets/scripts/application/world/PlayerCollision";
import {DEFAULT_PLAYER_MOTION_TUNING,resolveAnalogMagnitude} from "../../../assets/scripts/application/world/PlayerMotionTuning";
import {projectShopPoint,SHOP_ISO_SCALE} from "../../../assets/scripts/presentation/world/ShopIsoProjection";
import {createTestNavigation,createTestSession} from "../../fixtures/config/ProductionConfigFixture";
import type {WorldNavigation} from "../../../assets/scripts/application/world/WorldNavigation";
import type {WorldPosition} from "../../../assets/scripts/domain/world/WorldPosition";

const hz=60;
function emptyNav() {
  const nav=createTestNavigation(createTestSession(),{initialLocation:{regionId:"scene_shop",position:{x:480,y:352},facing:"down"},moveSpeedUnitsPerSecond:160});
  nav.setRegionOverride("scene_shop",{...nav.getCurrentRegion(),obstacles:[]});
  return nav;
}
function drive(nav:WorldNavigation,intent:WorldPosition,frames:number,space:PlayerControlSpace="shop-iso"){
  let last=nav.movePlayer(intent,1/hz,space);
  for(let i=1;i<frames;i++)last=nav.movePlayer(intent,1/hz,space);
  return last;
}
describe("TASK-028 isometric control metric",()=>{
  it("ground and control roundtrip and presentation share exact linear transform",()=>{
    for(const p of [{x:0,y:0},{x:480,y:352},{x:-123,y:71},{x:13.5,y:-0.2}]){
      expect(controlToGround("ground",groundToControl("ground",p))).toEqual(p);
      const c=groundToControl("shop-iso",p),g=controlToGround("shop-iso",c),screen=projectShopPoint(p.x,p.y);
      expect(g.x).toBeCloseTo(p.x);expect(g.y).toBeCloseTo(p.y);
      expect(screen.x).toBeCloseTo(c.x*SHOP_ISO_SCALE);expect(screen.y).toBeCloseTo(c.y*SHOP_ISO_SCALE);
    }
  });
  it("keyboard eight directions all reach 86.4 screen design px/s, direction and step distance correct",()=>{
    for(const v of [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]] as const){
      const n=emptyNav(),r=drive(n,{x:v[0],y:v[1]},24);
      const display=projectShopPoint(r.velocity.x,r.velocity.y),m=Math.hypot(display.x,display.y);
      expect(m).toBeCloseTo(86.4,5);
      expect((display.x*v[0]+display.y*v[1])/(m*Math.hypot(...v))).toBeCloseTo(1,9);
      expect(r.stepDistance*hz).toBeCloseTo(160,7);expect(r.lastSubstepDistance*hz).toBeCloseTo(160,7);
      expect(n.getPlayerMotionState().velocity).toEqual(r.velocity);
      expect(n.getPlayerControlMotionState().space).toBe("shop-iso");
      const groundMove=Math.hypot(r.movedX,r.movedY);
      expect(r.movedDistance).toBeCloseTo(groundMove);
      expect(controlPathLength("shop-iso",r.movedX,r.movedY)).toBeCloseTo(r.stepDistance,8);
      expect(r.blocked).toBe(false);
    }
  });
  it("full and half analog across 360 degrees preserve radial amplitude and exact continuous angles",()=>{
    const half=resolveAnalogMagnitude(.5,false,DEFAULT_PLAYER_MOTION_TUNING).magnitude;
    for(const mag of [.5,1])for(let angle=0;angle<360;angle+=5){
      const t=angle*Math.PI/180,v={x:Math.cos(t)*mag,y:Math.sin(t)*mag};
      const n=emptyNav(),r=drive(n,v,18),p=groundToControl("shop-iso",r.velocity);
      expect(Math.hypot(p.x,p.y)).toBeCloseTo(160*(mag===1?1:half),6);
      expect(p.x*v.y-p.y*v.x).toBeCloseTo(0,7);
      expect(p.x*v.x+p.y*v.y).toBeGreaterThan(0);
    }
  });
  it("direction turn and opposite release use original finite acceleration; stop and metric-switch no inertia",()=>{
    const n=emptyNav();drive(n,{x:1,y:0},20);
    const turn=drive(n,{x:0,y:1},1);
    const c=groundToControl("shop-iso",turn.velocity);
    expect(c.x).toBeGreaterThan(0);expect(c.y).toBeGreaterThan(0);
    expect(Math.hypot(c.x-160,c.y)).toBeLessThanOrEqual(DEFAULT_PLAYER_MOTION_TUNING.turnAccelerationPxPerSecond2/hz+1e-8);
    drive(n,{x:0,y:1},20);expect(groundToControl("shop-iso",n.getPlayerMotionState().velocity).y).toBeCloseTo(160);
    const reverse=drive(n,{x:0,y:-1},1);expect(groundToControl("shop-iso",reverse.velocity).y).toBeGreaterThan(0);
    const idle=drive(n,{x:0,y:0},15);expect(idle.locomotion).toBe("idle");expect(idle.velocity).toEqual({x:0,y:0});expect(idle.stepDistance).toBe(0);
    drive(n,{x:1,y:0},20);
    const before=n.getLocationSnapshot();const switched=n.movePlayer({x:0,y:0},1/hz,"ground");
    expect(switched.position).toEqual(before.position);expect(switched.velocity).toEqual({x:0,y:0});
    const direct=drive(n,{x:1,y:0},24,"ground");
    expect(direct.velocity).toEqual({x:160,y:0});expect(direct.stepDistance*hz).toBeCloseTo(160);
  });
  it("physical collision remains in ground, actual slide path has control length and capped speed",()=>{
    const n=emptyNav(),region={...n.getCurrentRegion(),obstacles:[{id:"rack",kind:"shelf",x:420,y:100,width:100,height:600}]};
    const swept=sweepPlayerMovement(region,{x:400,y:300},{x:160,y:-160},.1,{pathMetric:(dx,dy)=>controlPathLength("shop-iso",dx,dy)});
    expect(swept.position.x).toBeCloseTo(406);expect(swept.position.y).toBeLessThan(294);
    expect(swept.collisionNormal).toEqual({x:-1,y:0});expect(swept.blocked).toBe(true);
    expect(controlPathLength("shop-iso",swept.velocity.x,swept.velocity.y)).toBeCloseTo(160,6);
    expect(swept.pathLength).toBeCloseTo(16,6);
    expect(swept.pathLength).toBeGreaterThan(controlPathLength("shop-iso",swept.movedX,swept.movedY));
    const normal=sweepPlayerMovement(region,{x:400,y:300},{x:160,y:-160},.1);
    expect(normal.velocity).toEqual({x:0,y:-160});expect(normal.pathLength).toBeGreaterThan(16);
  });
  it("fixed-substep and interpolation distance is invariant by frame subdivision; pause clears motion",()=>{
    const a=emptyNav(),b=emptyNav();const intent={x:.7,y:.7};
    let sumA=0,sumB=0;
    for(let i=0;i<30;i++){
      const r=a.movePlayer(intent,1/30,"shop-iso");sumA+=r.stepDistance;
      for(let j=0;j<2;j++)sumB+=b.movePlayer(intent,1/60,"shop-iso").stepDistance;
    }
    expect(sumA).toBeCloseTo(sumB,9);
    expect(a.getLocationSnapshot().position.x).toBeCloseTo(b.getLocationSnapshot().position.x,8);
    expect(a.getLocationSnapshot().position.y).toBeCloseTo(b.getLocationSnapshot().position.y,8);
    const token=a.getSession().acquirePause("test");const p=a.getLocationSnapshot().position;
    const r=a.movePlayer({x:1,y:0},1/60,"shop-iso");expect(r.position).toEqual(p);expect(r.velocity).toEqual({x:0,y:0});expect(r.stepDistance).toBe(0);a.getSession().releasePause(token);
  });
});
