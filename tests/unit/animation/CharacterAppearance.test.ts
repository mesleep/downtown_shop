import { describe, expect, it } from "vitest";
import { buildCharacterGeometry, CUSTOMER_APPEARANCES, EMPLOYEE_APPEARANCE, isPrototypeAppearance, PLAYER_APPEARANCE, resolveCustomerAppearance } from "../../../assets/scripts/presentation/animation/CharacterAppearance";
import { CharacterAnimationController } from "../../../assets/scripts/presentation/animation/CharacterAnimationController";
import { resolveWalkCycle } from "../../../assets/scripts/presentation/animation/WalkCycle";

describe("TASK-030 geometry appearance catalog",()=>{
  it("has fifteen distinct stable IDs and exact family dimensions",()=>{
    expect(new Set(CUSTOMER_APPEARANCES.map(p=>p.id)).size).toBe(15);
    expect(CUSTOMER_APPEARANCES.map(p=>[p.height,p.bodyWidth])).toEqual([[60,18],[64,19],[57,18],[62,17],[58,17],[65,20],[58,24],[61,26],[55,23],[44,15],[50,16],[55,17],[52,20],[55,20],[49,18]]);
    for(const family of ["office","sporty","middle","student","elder"]){
      expect(CUSTOMER_APPEARANCES.filter(p=>p.family===family)).toHaveLength(3);
    }
    for(const p of CUSTOMER_APPEARANCES) {
      const ratio=p.headHeight/p.height;
      expect(ratio).toBeGreaterThanOrEqual(p.family==="student"?.29:.25);
      expect(ratio).toBeLessThanOrEqual(p.family==="student"?.32:.29);
      expect(p.footAnchor).toEqual({x:0,y:0});
      expect(p.spriteAssetKey).toContain(p.id);
    }
  });
  it("resolves v1 slots deterministically, respects optional family hints and supports explicit/fallback ids",()=>{
    const reached=new Set<string>();
    for(let n=0;n<1000;n++){
      const id="customer_"+n;
      for(const hint of [undefined,"customer_student","customer_office_worker","customer_resident","customer_frugal_resident"]){
        const current=resolveCustomerAppearance(id,hint);
        expect(resolveCustomerAppearance(id,hint,"unknown")).toBe(current);
        if(hint==="customer_student")expect(current.family).toBe("student");
        if(hint==="customer_office_worker")expect(current.family).toBe("office");
        reached.add(current.id);
      }
    }
    expect(reached.size).toBe(15);
    for(const profile of CUSTOMER_APPEARANCES)expect(resolveCustomerAppearance("other","customer_student",profile.id)).toBe(profile);
  });
  it("uses explicit opt-in only; no query defaults to unchanged pixel mode",()=>{
    for(const q of ["","?appearance=pixel","?appearance=Prototype","?notappearance=prototype"])expect(isPrototypeAppearance(q)).toBe(false);
    expect(isPrototypeAppearance("?appearance=prototype")).toBe(true);
    expect(isPrototypeAppearance("?debug=1&appearance=prototype")).toBe(true);
  });
  it("keeps geometric feet grounded, finite and contained in the 48×72 cell with all directions and phases",()=>{
    for(const p of [...CUSTOMER_APPEARANCES,PLAYER_APPEARANCE,EMPLOYEE_APPEARANCE]){
      for(let column=0;column<8;column++)for(let frame=0;frame<16;frame++){
        const g=buildCharacterGeometry(p,{column,moving:true,phaseCycles:frame/16});
        expect(g.anchor).toEqual([0,0]);
        expect(Math.min(g.feet[0][1],g.feet[1][1])).toBe(0);
        expect(g.headTop).toBeLessThanOrEqual(p.height);
        expect(g.headTop).toBeGreaterThanOrEqual(p.height-1);
        for(const shape of g.shapes){
          const coordinates=shape.type==="ellipse"
            ? [[shape.x-shape.rx,shape.y-shape.ry],[shape.x+shape.rx,shape.y+shape.ry]]
            : shape.points;
          for(const point of coordinates){
            expect(Number.isFinite(point[0])).toBe(true);
            expect(Number.isFinite(point[1])).toBe(true);
            expect(Math.abs(point[0]!)).toBeLessThanOrEqual(24);
            expect(point[1]).toBeGreaterThanOrEqual(-1);
            expect(point[1]).toBeLessThanOrEqual(72);
          }
        }
      }
    }
  });
  it("makes phase-opposed strides while idle is stable; turn and stop use real animator phase",()=>{
    const p=PLAYER_APPEARANCE;
    const animator=new CharacterAnimationController(resolveWalkCycle(9));
    const first=animator.update(6,true,.1,16);
    const second=animator.update(5,true,.1,16);
    expect(first.phaseCycles).toBe(.25);
    expect(second.phaseCycles).toBe(.5);
    const forward=buildCharacterGeometry(p,first);
    const backwards=buildCharacterGeometry(p,{...first,phaseCycles:.75});
    expect(forward.feet[0][0]).toBeGreaterThan(backwards.feet[0][0]);
    const still=animator.update(5,false,.1,0);
    const idle=buildCharacterGeometry(p,still);
    expect(still.column).toBe(5);
    expect(idle.feet[0][1]).toBe(0);
    expect(idle.feet[1][1]).toBe(0);
    expect(idle).toEqual(buildCharacterGeometry(p,{...still,phaseCycles:.3}));
    expect(buildCharacterGeometry(p,{...still,column:4}).shapes.map(s=>s.part)).toContain("back-hair");
    expect(buildCharacterGeometry(p,{...still,column:0}).shapes.map(s=>s.part)).toContain("eye0");
  });
});
