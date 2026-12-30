import {describe,it,expect} from "vitest";
import {projectShopPoint,unprojectShopPoint,projectShopRect,shopGroundIntent,shopScreenDirection,screenDirectionForGroundVector,isoRectBounds,isoActorBounds,isoDepthRelation,isoDepthOrder,flagShopIsoRoot,viewPoint,setIsoActorFoot,setIsoFootprint,getIsoBounds} from "../../../assets/scripts/presentation/world/ShopIsoProjection";
describe("027A shop isometric projection",()=>{
  it("round trips signed logical world coordinates",()=>{
    for(const p of [{x:0,y:0},{x:480,y:352},{x:960,y:704},{x:-24,y:704}]){
      const q=projectShopPoint(p.x,p.y),v=unprojectShopPoint(q.x,q.y);
      expect(v.x).toBeCloseTo(p.x);expect(v.y).toBeCloseTo(p.y);
    }
  });
  it("square physical tile projects to a 2:1 diamond",()=>{
    const p=projectShopRect({x:0,y:0,width:16,height:16});
    const w=Math.max(...p.map(q=>q.x))-Math.min(...p.map(q=>q.x));
    const h=Math.max(...p.map(q=>q.y))-Math.min(...p.map(q=>q.y));
    expect(w/h).toBeCloseTo(2);
  });
  it("screen intent preserves analog length and intended direction",()=>{
    for(const p of [{x:1,y:0},{x:0,y:.5},{x:-1,y:-1},{x:1,y:-1},{x:0,y:0}]){
      const ground=shopGroundIntent(p),screen=projectShopPoint(ground.x,ground.y);
      expect(Math.hypot(ground.x,ground.y)).toBeCloseTo(Math.hypot(p.x,p.y));
      expect(screen.x*p.y-screen.y*p.x).toBeCloseTo(0);
      expect(screen.x*p.x+screen.y*p.y).toBeGreaterThanOrEqual(0);
    }
    expect(shopScreenDirection("up_left")).toBe("up");
    expect(shopScreenDirection("down_left")).toBe("left");
    expect(shopScreenDirection("right")).toBe("down_right");
    for(const [x,y,face] of [[1,1,"up_right"],[-1,1,"up_left"],[1,-1,"down_right"],[-1,-1,"down_left"]] as const){
      const v=shopGroundIntent({x,y});
      expect(screenDirectionForGroundVector(v.x,v.y)).toBe(face);
    }
  });
  it("sorts a player between two real footprints without forcing actor on top",()=>{
    const back=isoRectBounds({x:64,y:352,width:200,height:48});
    const front=isoRectBounds({x:64,y:192,width:200,height:48});
    const actor=isoActorBounds(160,296);
    expect(isoDepthRelation(back,actor)).toBe(-1);
    expect(isoDepthRelation(actor,front)).toBe(-1);
    const items=[{id:"front",b:front},{id:"actor",b:actor},{id:"back",b:back}];
    const result=isoDepthOrder(items,m=>m.b,m=>m.id);
    expect(result.order.map(m=>m.id)).toEqual(["back","actor","front"]);
    expect(result.cycles).toEqual([]);
  });
  it("uses rotated footprint and isolated projection metadata",()=>{
    const rotated=isoRectBounds({x:96,y:96,width:48,height:200});
    expect(isoDepthRelation(rotated,isoActorBounds(160,140))).toBe(-1);
    const shop={},street={},actor={},shelf={};flagShopIsoRoot(shop);
    expect(viewPoint(street,100,60)).toEqual({x:100,y:60});
    expect(viewPoint(shop,100,60)).toEqual(projectShopPoint(100,60));
    setIsoActorFoot(actor,160,140);setIsoFootprint(shelf,{x:96,y:96,width:48,height:200});
    expect(getIsoBounds(shelf)).toEqual(rotated);expect(getIsoBounds(actor)).toEqual(isoActorBounds(160,140));
  });
});
