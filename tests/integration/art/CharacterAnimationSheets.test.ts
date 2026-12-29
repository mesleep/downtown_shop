import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  ANIMATED_CHARACTER_KEYS,
  CHARACTER_SHEET_DESCRIPTOR,
} from "../../../assets/scripts/presentation/animation/CharacterSpriteRegistry";
import { projectedContact } from "../../../assets/scripts/presentation/animation/PlayerFootContact";

const ROOT = resolve(__dirname, "../../..");
const CELL_W = 48; const CELL_H = 72; const COLS = 8; const ROWS = 9;
interface RgbaImage { width: number; height: number; rows: Buffer[]; }
function decodePng(file: string): RgbaImage {
  const buf = readFileSync(file);
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  const width = buf.readUInt32BE(16); const height = buf.readUInt32BE(20);
  expect(buf[24]).toBe(8); // bit depth
  expect(buf[25]).toBe(6); // RGBA
  const idat: Buffer[] = []; let pos = 8;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IDAT") idat.push(data);
    pos += 12 + len;
    if (type === "IEND") break;
  }
  const raw = inflateSync(Buffer.concat(idat)); const bpp = 4; const stride = width * bpp;
  const rows: Buffer[] = []; let prev = Buffer.alloc(stride); let rp = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[rp] ?? 0; rp += 1;
    const row = Buffer.from(raw.subarray(rp, rp + stride)); rp += stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? (row[x - bpp] ?? 0) : 0;
      const b = prev[x] ?? 0;
      const c = x >= bpp ? (prev[x - bpp] ?? 0) : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}`);
      row[x] = ((row[x] ?? 0) + add) & 0xff;
    }
    rows.push(row); prev = row;
  }
  return { width, height, rows };
}
function alphaAt(img: RgbaImage, x: number, y: number): number { return img.rows[y]?.[x * 4 + 3] ?? 0; }
function cellPixels(img: RgbaImage, col: number, row: number): Buffer {
  const out = Buffer.alloc(CELL_W * CELL_H * 4); let p = 0;
  for (let y = row * CELL_H; y < (row + 1) * CELL_H; y += 1) {
    const srcRow = img.rows[y];
    if (srcRow === undefined) throw new Error(`Missing PNG row ${y}`);
    for (let x = col * CELL_W; x < (col + 1) * CELL_W; x += 1) {
      const off = x * 4; srcRow.copy(out, p, off, off + 4); p += 4;
    }
  }
  return out;
}

describe("TASK-021 全员 9 行八帧", () => {
  it("六角色 sheet 均存在；全员 384×648；48×72/格", () => {
    for (const key of ANIMATED_CHARACTER_KEYS) {
      const d = CHARACTER_SHEET_DESCRIPTOR[key];
      const file = resolve(ROOT, "assets/resources/art/characters", key, "sheet.png");
      expect(existsSync(file), `${key} sheet 缺失`).toBe(true);
      const img = decodePng(file);
      expect(img.width, key).toBe(d.sheetWidth); expect(img.height, key).toBe(d.sheetHeight);
      expect(d.sheetWidth).toBe(COLS * CELL_W); expect(d.sheetHeight).toBe(ROWS * CELL_H);
    }
  });

  it("全部格均非空、透明底/二值 alpha、脚底投影 y=61..70、无贴边像素（防邻格串入）", () => {
    for (const key of ANIMATED_CHARACTER_KEYS) {
      const img = decodePng(resolve(ROOT, "assets/resources/art/characters", key, "sheet.png"));
      const rows = ROWS;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          let opaque = 0; let minX = CELL_W; let maxX = -1; let minY = CELL_H; let maxY = -1;
          for (let y = 0; y < CELL_H; y += 1) {
            for (let x = 0; x < CELL_W; x += 1) {
              const a = alphaAt(img, c * CELL_W + x, r * CELL_H + y);
              if (a !== 0 && a !== 255) throw new Error(`${key} r${r}c${c} 非二值 alpha=${a} @${x},${y}`);
              if (a === 255) {
                opaque += 1; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
              }
            }
          }
          expect(opaque, `${key} r${r}c${c} 空帧`).toBeGreaterThan(250);
          expect(minY, `${key} r${r}c${c} 顶部贴边`).toBeGreaterThan(0);
          expect(minX, `${key} r${r}c${c} 左贴边`).toBeGreaterThan(0);
          expect(maxX, `${key} r${r}c${c} 右贴边`).toBeLessThan(CELL_W - 1);
          expect(maxY).toBeGreaterThanOrEqual(61);
          expect(maxY).toBeLessThanOrEqual(70);
          // 四角透明（透明底，不是黑底/纯色遮罩）
          expect(alphaAt(img, c * CELL_W, r * CELL_H)).toBe(0);
          expect(alphaAt(img, c * CELL_W + CELL_W - 1, r * CELL_H + CELL_H - 1)).toBe(0);
        }
      }
    }
  });

  it("每方向 idle+walk 帧互不相同（全员 9 帧/方向；含脚/臂/重心变化）", () => {
    for (const key of ANIMATED_CHARACTER_KEYS) {
      const img = decodePng(resolve(ROOT, "assets/resources/art/characters", key, "sheet.png"));
      const rows = ROWS;
      for (let c = 0; c < COLS; c += 1) {
        const frames = Array.from({ length: rows }, (_, r) => cellPixels(img, c, r).toString("hex"));
        expect(new Set(frames).size, `${key} 方向列 ${c} 有重复帧`).toBe(rows);
        // 行走帧两两差异像素须足够（不是只改 1-2 像素伪装）；期望至少 25 个像素不同
        for (let r1 = 1; r1 < rows; r1 += 1) {
          for (let r2 = r1 + 1; r2 < rows; r2 += 1) {
            const a = cellPixels(img, c, r1); const b = cellPixels(img, c, r2);
            let diff = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) diff += 1;
            expect(diff, `${key} 方向列 ${c} walk r${r1}/r${r2} 差异过小`).toBeGreaterThanOrEqual(25);
          }
          // 每个 walk 帧与 idle 也应可区分
          const idle = cellPixels(img, c, 0); const walk = cellPixels(img, c, r1);
          let d = 0; for (let i = 0; i < idle.length; i += 4) if (idle[i] !== walk[i] || idle[i + 1] !== walk[i + 1] || idle[i + 2] !== walk[i + 2] || idle[i + 3] !== walk[i + 3]) d += 1;
          expect(d, `${key} c${c} walk r${r1} 与 idle 相同`).toBeGreaterThanOrEqual(25);
        }
      }
    }
  });

  it("TASK-021 全员支撑靴与投影锚点一致，发顶至腰部无断层", () => {
    const directions = ["down","down_left","left","up_left","up","up_right","right","down_right"] as const;
    for (const key of ANIMATED_CHARACTER_KEYS) {
      const img = decodePng(resolve(ROOT, "assets/resources/art/characters", key, "sheet.png"));
      directions.forEach((dir,c) => {
        for (let r=0;r<9;r++) {
          const pose = projectedContact(dir,r,{x:0,y:0},key === "player");
          for (const p of [pose.leftContact,pose.rightContact]) {
            if (p) expect(alphaAt(img,48*c+p.x,72*r+p.y), key+dir+r).toBe(255);
          }
          let connected = [22,23,24,25];
          for (let y=14;y<=50;y++) {
            connected = Array.from(new Set(connected.flatMap(x => [x-1,x,x+1])))
              .filter(x => alphaAt(img,48*c+x,72*r+y) === 255);
          }
          expect(connected.length, key+dir+r).toBeGreaterThan(0);
        }
      });
    }
  });
});

it("TASK-022 仅玩家两列改变，两种像素规格逐格核对", () => {
  for (const coarse of [false, true]) {
    const a = decodePng(resolve(ROOT, "art-source/pixel-v2/022", coarse ? "021-coarse.png" : "021.png"));
    const b = decodePng(resolve(ROOT, "assets/resources/art", coarse ? "coarse" : "", "characters/player/sheet.png"));
    for (let c=0;c<8;c++) {
      const frames = new Set<string>();
      for (let r=0;r<9;r++) {
        const frame = cellPixels(b,c,r);
        expect(frame.equals(cellPixels(a,c,r))).toBe(c!==3 && c!==5);
        frames.add(frame.toString("hex"));
      }
      expect(frames.size).toBe(9);
    }
  }
});

it("TASK-023 两斜上发型轮廓固定，原六向和肩下、鞋底不变", () => {
  for (const coarse of [false,true]) {
    const a = decodePng(resolve(ROOT, "art-source/pixel-v2/023", coarse ? "022-coarse.png" : "022.png"));
    const b = decodePng(resolve(ROOT, "assets/resources/art", coarse ? "coarse" : "", "characters/player/sheet.png"));
    for(let c=0;c<8;c++) for(let r=0;r<9;r++) {
      const original = cellPixels(a,c,r), current = cellPixels(b,c,r);
      if(c!==3 && c!==5) { expect(current.equals(original)).toBe(true); continue; }
      expect(original.subarray(32*48*4).equals(current.subarray(32*48*4))).toBe(true);
      if(coarse) continue;
      const bob=r===0?0:[0,1,0,-1][(r-1)%4]!;
      const idle=cellPixels(b,c,0);
      expect(current.subarray(48*4*(1+bob),48*4*(27+bob)).equals(idle.subarray(48*4,27*48*4))).toBe(true);
      const occupied=Array.from({length:48},(_,x)=>x).filter(x=>Array.from({length:25},(_,y)=>alphaAt(b,48*c+x,72*r+y)).some(Boolean));
      expect([occupied[0],occupied[occupied.length-1]]).toEqual([9,38]);
    }
  }
});
