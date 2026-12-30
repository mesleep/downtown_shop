/** TASK-030: presentation only, dimensions in original 48×72 visual cell units. */
export type AppearanceFamily = "office" | "sporty" | "middle" | "student" | "elder";
export type AppearanceProfile = {
  readonly id: string;
  readonly family: AppearanceFamily | "player" | "employee";
  readonly displayName: string;
  readonly age: string;
  readonly height: number;
  readonly bodyWidth: number;
  readonly headHeight: number;
  readonly headWidth: number;
  readonly shirt: string;
  readonly trousers: string;
  readonly hair: string;
  readonly skin: string;
  readonly accent: string;
  readonly accessory: "tie" | "stripe" | "bag" | "collar" | "glasses" | "apron" | "none";
  readonly footAnchor: { readonly x: 0; readonly y: 0 };
  /** Future sprite set substitution; no resource is loaded by the prototype. */
  readonly spriteAssetKey?: string;
};

function profile(id: string, family: AppearanceProfile["family"], displayName: string, age: string, height: number, bodyWidth: number, headHeight: number, shirt: string, trousers: string, hair: string, accent: string, accessory: AppearanceProfile["accessory"], skin = "#e7b591"): AppearanceProfile {
  return { id, family, displayName, age, height, bodyWidth, headHeight, headWidth: Math.round(headHeight * 0.96), shirt, trousers, hair, accent, accessory, skin, footAnchor: { x: 0, y: 0 }, spriteAssetKey: `appearance/${id}` };
}

/** Stable v1 lookup slots. Future catalog extensions must not reorder these slots. */
export const CUSTOMER_APPEARANCES: readonly AppearanceProfile[] = [
  profile("office_01","office","白衬衫","成年",60,18,16,"#e5e8df","#334968","#44362e","#607e9e","tie"),
  profile("office_02","office","通勤西装","成年",64,19,17,"#66748f","#3c4d63","#322f32","#d7c6a4","collar"),
  profile("office_03","office","针织通勤","成年",57,18,16,"#b38a79","#51465d","#554037","#eee3d6","bag"),
  profile("sporty_01","sporty","运动青年·蓝","青年",62,17,16,"#4789aa","#36485c","#3a3535","#d3eef0","stripe"),
  profile("sporty_02","sporty","运动青年·橙","青年",58,17,16,"#d98c4f","#485065","#553e2d","#fff1bc","stripe"),
  profile("sporty_03","sporty","运动青年·绿","青年",65,20,17,"#779b71","#42595a","#3b3531","#ebdfaf","stripe"),
  profile("middle_01","middle","针织衫中年","中年",58,24,16,"#b58a59","#5b5150","#6a5142","#e5bc82","collar"),
  profile("middle_02","middle","格衫中年","中年",61,26,17,"#8b9c7c","#555d60","#474047","#d2d2af","collar","#dca483"),
  profile("middle_03","middle","宽松衫中年","中年",55,23,15,"#ac7778","#5b4d64","#655048","#e4ccbc","none"),
  profile("student_01","student","小学生","儿童",44,15,14,"#e9c15c","#31567d","#4a342a","#e27952","bag"),
  profile("student_02","student","初中生","少年",50,16,15,"#71a1c0","#405771","#3d3031","#e7b45c","bag"),
  profile("student_03","student","高中生","青少年",55,17,16,"#e5e2d5","#3b566d","#413b37","#69859e","collar"),
  profile("elder_01","elder","老年人·长衫","老年",52,20,14,"#99756b","#5c5251","#bab7b0","#e7c19b","glasses"),
  profile("elder_02","elder","老年人·夹克","老年",55,20,15,"#788c88","#4f6064","#9e9c93","#dce1d2","collar"),
  profile("elder_03","elder","老年人·针织","老年",49,18,14,"#ad9b84","#675b64","#d4d0c5","#d9cab2","glasses"),
];
export const PLAYER_APPEARANCE = profile("player_prototype","player","主角","成年",60,19,16,"#648c86","#374c61","#5f493b","#e9dcb1","collar");
export const EMPLOYEE_APPEARANCE = profile("employee_prototype","employee","店员","成年",58,19,16,"#d9b377","#48515b","#4c3b32","#9a6656","apron");

const families: readonly AppearanceFamily[] = ["office","sporty","middle","student","elder"];
/** Exact v1 slots; adding a model does not redistribute already existing customer IDs. */
const slots: Readonly<Record<AppearanceFamily, readonly string[]>> = {
  office: ["office_01","office_02","office_03"], sporty: ["sporty_01","sporty_02","sporty_03"],
  middle: ["middle_01","middle_02","middle_03"], student: ["student_01","student_02","student_03"],
  elder: ["elder_01","elder_02","elder_03"],
};
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193) >>> 0;
  }
  return value;
}
export function resolveCustomerAppearance(customerId: string, archetypeHint?: string, appearanceId?: string): AppearanceProfile {
  const explicit = CUSTOMER_APPEARANCES.find(item => item.id === appearanceId);
  if (explicit) return explicit;
  const family = archetypeHint === "customer_student" ? "student" : archetypeHint === "customer_office_worker" ? "office"
    : archetypeHint === "customer_resident" || archetypeHint === "customer_frugal_resident"
      ? (["sporty","middle","elder"] as const)[hash("family:" + customerId) % 3]!
      : families[hash("family:" + customerId) % families.length]!;
  const variants = slots[family];
  const id = variants[hash("variant:" + customerId) % variants.length];
  return CUSTOMER_APPEARANCES.find(item => item.id === id) ?? CUSTOMER_APPEARANCES[0]!;
}

/** Explicit opt-in query; caller may pass "" if runtime has no web search. */
export function isPrototypeAppearance(search: string): boolean {
  return search.replace(/^\?/, "").split("&").some(pair => pair === "appearance=prototype");
}

export type Point = readonly [number, number];
export type Shape = {
  readonly part: string;
  readonly color: string;
} & (
  { readonly type: "ellipse"; readonly x: number; readonly y: number; readonly rx: number; readonly ry: number }
  | { readonly type: "polygon"; readonly points: readonly Point[] }
);
export interface GeometryPose {
  readonly column: number;
  readonly moving: boolean;
  readonly phaseCycles: number;
  readonly carrying?: boolean;
}
export interface CharacterGeometry {
  readonly shapes: readonly Shape[];
  readonly feet: readonly [Point, Point];
  readonly headTop: number;
  readonly anchor: Point;
}

/** Same pure shape geometry renders in Cocos Graphics and in the gallery SVG.
 * World foot never moves here; the lowest shoe remains exactly on the baseline.
 * Screen columns down, down_left, left, up_left, up, up_right, right, down_right.
 */
export function buildCharacterGeometry(p: AppearanceProfile, pose: GeometryPose): CharacterGeometry {
  const angle = -Math.PI / 2 - (Math.round(pose.column) % 8) * Math.PI / 4;
  const fx = Math.cos(angle), fy = Math.sin(angle);
  const front = -fy;
  const side = Math.abs(fx);
  const phase = pose.moving ? Math.sin(pose.phaseCycles * Math.PI * 2) : 0;
  const swing = phase * p.height * 0.105;
  const bodyWidth = p.bodyWidth * (1 - 0.23 * side);
  const headWidth = p.headWidth * (1 - 0.10 * side);
  const headTop = p.height - (pose.moving ? 0.55 * Math.abs(phase) : 0);
  const head = headTop - p.headHeight / 2;
  const shoulders = headTop - p.headHeight - 1.8;
  const waist = p.height * 0.43;
  const hip = waist + 1.4;
  const outline = "#393b42", shoe = "#383c45";
  const shapes: Shape[] = [];
  const ellipse = (part: string, color: string, x: number, y: number, rx: number, ry: number) => {
    shapes.push({ type:"ellipse", part, color, x, y, rx, ry });
  };
  const poly = (part: string, color: string, points: readonly Point[]) => shapes.push({ type:"polygon", part, color, points });
  const segment = (part: string, color: string, a: Point, b: Point, width: number) => {
    const [dx, dy] = [b[0]-a[0], b[1]-a[1]];
    const length = Math.hypot(dx,dy) || 1;
    const ox = -dy/length*width/2, oy = dx/length*width/2;
    poly(part,color,[[a[0]+ox,a[1]+oy],[b[0]+ox,b[1]+oy],[b[0]-ox,b[1]-oy],[a[0]-ox,a[1]-oy]]);
  };
  // Front/back depth projection separates steps even head-on. One shoe supports the ground at every phase.
  const rawY = [fy*swing*.52 + Math.max(0,-phase)*2.2, -fy*swing*.52 + Math.max(0,phase)*2.2] as const;
  const ground = Math.min(...rawY);
  const shoeWidth = p.bodyWidth * .30;
  const legGap = p.bodyWidth * (1 - side*.52) * .22;
  const feet: [Point,Point] = [
    [-legGap + fx*swing, rawY[0]-ground],
    [legGap - fx*swing, rawY[1]-ground],
  ];
  const leg = (legIndex: 0|1) => {
    const s = legIndex===0?-1:1;
    const foot = feet[legIndex];
    const ankle: Point = [foot[0], foot[1]+2.5];
    segment("leg"+legIndex, p.trousers, [s*legGap,hip], ankle, p.bodyWidth*.36);
    ellipse("shoe"+legIndex, shoe, foot[0]+fx*.9, foot[1]+1.6, shoeWidth*.63,1.6);
  };
  const arm = (armIndex: 0|1) => {
    const s = armIndex===0?-1:1;
    const sx = s*bodyWidth*.49;
    const sy = shoulders-3;
    const hand: Point = pose.carrying
      ? [sx*.62+fx*5, waist+5]
      : [sx+s*1.3 +fx*s*phase*p.height*.045,waist+1+fy*s*phase*2.6];
    const elbow: Point = [(sx+hand[0])/2+s*.7,(sy+hand[1])/2];
    const width = p.bodyWidth*.23;
    segment("sleeve"+armIndex,p.shirt,[sx,sy],elbow,width+1);
    segment("arm"+armIndex,p.skin,elbow,hand,width*.8);
    ellipse("hand"+armIndex,p.skin,hand[0],hand[1],width*.45,width*.52);
  };
  // The visible side switches with facing; feet compare projected position before drawing.
  const nearArm: 0|1 = fx < 0 ? 1 : 0;
  const farArm: 0|1 = nearArm===0?1:0;
  const farLeg: 0|1 = feet[0][1] >= feet[1][1] ? 0 : 1;
  ellipse("shadow","#77756b",0,1,p.bodyWidth*.61,1.5);
  leg(farLeg); leg(farLeg===0?1:0);
  arm(farArm);
  poly("torso",p.shirt,[[-bodyWidth/2,waist],[-bodyWidth*.46,shoulders-4],[-bodyWidth*.29,shoulders],[bodyWidth*.29,shoulders],[bodyWidth*.46,shoulders-4],[bodyWidth/2,waist]]);
  if (p.accessory==="bag" && front<.65) {
    ellipse("bag",p.accent,-fx*3,(waist+shoulders)/2,bodyWidth*.36,(shoulders-waist)*.40);
  } else if (p.accessory==="apron" && front>-.3) {
    poly("apron",p.accent,[[-bodyWidth*.32,waist],[bodyWidth*.32,waist],[bodyWidth*.23,shoulders-4],[-bodyWidth*.23,shoulders-4]]);
  } else if (p.accessory==="tie" && front>.25) {
    poly("tie",p.accent,[[fx*2-1,shoulders-2],[fx*2+1,shoulders-2],[fx*2+2,waist+4],[fx*2,waist+2],[fx*2-2,waist+4]]);
  } else if (p.accessory==="stripe") {
    segment("stripe",p.accent,[-bodyWidth*.38,shoulders-4],[bodyWidth*.38,waist+3],2);
  } else if (p.accessory==="collar" && front>.1) {
    poly("collar",p.accent,[[-bodyWidth*.24,shoulders],[0,shoulders-5],[bodyWidth*.24,shoulders]]);
  } else if (p.accessory==="bag" && front>=.65) {
    segment("bag-strap",p.accent,[-bodyWidth*.31,shoulders],[bodyWidth*.31,waist],2);
  }
  arm(nearArm);
  ellipse("neck",p.skin,fx*.75,shoulders+1,headWidth*.23,2.6);
  ellipse("head",p.skin,fx*.9,head,headWidth/2,p.headHeight/2);
  if(front<-.5){
    ellipse("back-hair",p.hair,fx*.9,head+.7,headWidth*.49,p.headHeight*.46);
  } else {
    ellipse("hair",p.hair,fx*.4,head+p.headHeight*.30,headWidth*.49,p.headHeight*.20);
    const eyeX = fx*headWidth*.32;
    if(side<.8){
      ellipse("eye0",outline,eyeX-headWidth*.19,head+.15,.85,.95);
      ellipse("eye1",outline,eyeX+headWidth*.19,head+.15,.85,.95);
      if(p.accessory==="glasses")segment("glasses",outline,[eyeX-headWidth*.27,head+.15],[eyeX+headWidth*.27,head+.15],1.5);
    }else ellipse("eye",outline,eyeX,head+.15,.90,.95);
  }
  return {shapes,feet,headTop,anchor:[0,0]};
}
