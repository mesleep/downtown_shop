import { describe, expect, it } from "vitest";
import { EmployeePresentationTrace, type EmployeeWorkPresentation } from "../../../assets/scripts/presentation/animation/EmployeePresentationTrace";
const work=(revision:number,position:{x:number;y:number},walkTrace:readonly {x:number;y:number}[]=[]):EmployeeWorkPresentation=>({
  phase:"to_shelf",position,motionRevision:revision,walkTrace,walkSpeedPxPerMinute:80,targetShelfId:"shelf",targetName:"货架", statusLabel:"搬货"
});
describe("physical employee presentation",()=>{
  it("consumes actual corners at configured speed, not a direct diagonal",()=>{
    const trace=new EmployeePresentationTrace();
    trace.sync(work(0,{x:0,y:0}),true,0,625);
    const next=work(1,{x:40,y:40},[{x:0,y:0},{x:40,y:0},{x:40,y:40}]);
    expect(trace.sync(next,true,.3125,625)).toMatchObject({x:40,y:0,headingX:40,headingY:0,travel:40,pending:true});
    expect(trace.sync(next,true,.15625,625)).toMatchObject({x:40,y:20,headingX:0,headingY:40,travel:20,pending:true});
    expect(trace.sync(next,true,.3125,625)).toMatchObject({x:40,y:40,travel:20,pending:false});
    expect(trace.sync(next,true,.3125,625)).toMatchObject({x:40,y:40,travel:0,pending:false});
  });
  it("queues unique contiguous revisions and freezes when dt=0",()=>{
    const trace=new EmployeePresentationTrace();
    trace.sync(work(0,{x:0,y:0}),true,0,1000);
    trace.sync(work(1,{x:80,y:0},[{x:0,y:0},{x:80,y:0}]),true,.25,1000);
    const next=work(2,{x:80,y:80},[{x:80,y:0},{x:80,y:80}]);
    expect(trace.sync(next,true,0,1000)).toMatchObject({x:20,y:0,travel:0,pending:true});
    expect(trace.sync(next,true,.75,1000)).toMatchObject({x:80,y:0,travel:60,pending:true});
    expect(trace.sync(next,true,1,1000)).toMatchObject({x:80,y:80,travel:80,pending:false});
  });
  it("resets first sync, discontinuities, relocation and off-duty without fake walking",()=>{
    const trace=new EmployeePresentationTrace();
    expect(trace.sync(work(4,{x:40,y:0},[{x:0,y:0},{x:40,y:0}]),true,1,625)).toMatchObject({x:40,y:0,travel:0,reset:true});
    expect(trace.sync(work(5,{x:120,y:120},[{x:80,y:80},{x:120,y:120}]),true,1,625)).toMatchObject({x:120,y:120,travel:0,reset:true});
    const next=work(6,{x:200,y:120},[{x:120,y:120},{x:200,y:120}]);
    trace.sync(next,true,.1,625);
    expect(trace.sync(next,false,.1,625)).toMatchObject({x:200,y:120,travel:0,reset:true,pending:false});
    expect(trace.sync(next,true,.1,625)).toMatchObject({x:200,y:120,travel:0,pending:false});
  });
});
