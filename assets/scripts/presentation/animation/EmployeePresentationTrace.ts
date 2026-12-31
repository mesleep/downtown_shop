import type {ProcurementPresentation} from "../../application/procurement/EmployeeProcurementService";
import type {EnduranceView} from "../../domain/employee/EmployeeEndurance";
import type {EmployeeTask} from "../../domain/employee/Employee";

/** Read-only authoritative employee work presentation contract; never mutates work or inventory. */
export interface EmployeeTracePoint { readonly x: number; readonly y: number }
export interface EmployeeWorkPresentation {
  readonly phase: string;
  readonly position: EmployeeTracePoint;
  readonly motionRevision: number;
  readonly walkTrace: readonly EmployeeTracePoint[];
  readonly walkSpeedPxPerMinute: number;
  readonly targetShelfId: string | null;
  readonly targetName: string | null;
  readonly statusLabel: string;
}
/** Existing staff state plus a read-only journey; no separate NPC, clock or inventory. */
export interface EmployeeWorldPresentation {
  readonly task:EmployeeTask;readonly onDuty:boolean;readonly stationedAtCheckout:boolean;
  readonly work?:EmployeeWorkPresentation;readonly endurance?:EnduranceView;readonly procurement?:ProcurementPresentation;
}
/** Pending requests do not displace a worker; only an actual journey makes its actor visible outside. */
export function employeeWorldStateForRegion(display:EmployeeWorldPresentation,regionId:string,shopRegionId:string):EmployeeWorldPresentation|null{
  const p=display.procurement;
  if(!p||p.phase==="pending_dispatch"||p.motion===null)return regionId===shopRegionId?display:null;
  if(p.regionId!==regionId)return null;
  const m=p.motion;
  return {...display,onDuty:true,stationedAtCheckout:false,work:{phase:p.phase,position:p.position,motionRevision:m.motionRevision,
    walkTrace:m.walkTrace,walkSpeedPxPerMinute:m.walkSpeedPxPerMinute,targetShelfId:null,targetName:null,statusLabel:p.statusLabel}};
}

const close = (a: EmployeeTracePoint, b: EmployeeTracePoint): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y) < 0.001;
const finite = (p: EmployeeTracePoint): boolean => Number.isFinite(p.x) && Number.isFinite(p.y);

/** Consume only actual core traversals, including all corners. A discontinuity is a reset, not a walk. */
export class EmployeePresentationTrace {
  private revision: number | null = null;
  private position: EmployeeTracePoint | null = null;
  private pending: EmployeeTracePoint[] = [];
  public sync(work: EmployeeWorkPresentation, onDuty: boolean, dt: number, minuteMs: number) {
    let reset = false;
    if (this.position === null || !onDuty || this.revision === null || work.motionRevision < this.revision) {
      this.position = {...work.position}; this.pending = []; reset = true;
    } else if (work.motionRevision !== this.revision) {
      const trace = work.walkTrace;
      const endpoint = this.pending[this.pending.length - 1] ?? this.position;
      const contiguous = trace.length >= 2 && trace.every(finite) &&
        close(trace[0]!,endpoint) && close(trace[trace.length-1]!,work.position);
      if (contiguous) this.pending.push(...trace.slice(1).map(p=>({...p})));
      else { this.position = {...work.position}; this.pending = []; reset = true; }
    }
    this.revision = work.motionRevision;
    let travel = 0, headingX = 0, headingY = 0;
    let budget = onDuty && Number.isFinite(dt) && dt > 0 && minuteMs > 0
      ? dt * 1000 * work.walkSpeedPxPerMinute / minuteMs : 0;
    while (budget > 0 && this.pending.length) {
      const next = this.pending[0]!;
      const dx: number = next.x-this.position.x, dy: number = next.y-this.position.y, distance = Math.hypot(dx,dy);
      if (distance < 1e-7) { this.position=next; this.pending.shift(); continue; }
      const step = Math.min(distance,budget);
      headingX=dx; headingY=dy;
      this.position={x:this.position.x+dx*step/distance,y:this.position.y+dy*step/distance};
      travel+=step; budget-=step;
      if(step>=distance-1e-7){this.position=next;this.pending.shift();}
    }
    return { ...this.position, headingX, headingY, travel, reset, pending: this.pending.length > 0 };
  }
}
