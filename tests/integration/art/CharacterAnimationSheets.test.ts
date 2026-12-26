import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  ANIMATED_CHARACTER_KEYS,
  CHARACTER_SHEET_DESCRIPTOR,
} from "../../../assets/scripts/presentation/animation/CharacterSpriteRegistry";
import { FOOT_CONTACT_BY_DIRECTION, RIGHT_FOOT_CONTACT_FRAMES } from "../../../assets/scripts/presentation/animation/PlayerFootContact";

const ROOT = resolve(__dirname, "../../..");
const CELL_W = 48; const CELL_H = 72; const COLS = 8; const ROWS = 5;
// TASK-015F-1：主角升级为 9 行（row0 idle + row1..8 八帧真实步态）；其余角色仍 5 行 4 帧。
const rowsFor = (key: string): number => (key === "player" ? 9 : ROWS);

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

describe("TASK-009E / 015F-1 动画图集产物契约（主角 9 行八帧；其余 5 行四帧）", () => {
  it("六角色 sheet 均存在；主角 384×648（8列×9行），其余 384×360（8列×5行）；48×72/格", () => {
    for (const key of ANIMATED_CHARACTER_KEYS) {
      const d = CHARACTER_SHEET_DESCRIPTOR[key];
      const file = resolve(ROOT, "assets/resources/art/characters", key, "sheet.png");
      expect(existsSync(file), `${key} sheet 缺失`).toBe(true);
      const img = decodePng(file);
      expect(img.width, key).toBe(d.sheetWidth); expect(img.height, key).toBe(d.sheetHeight);
      expect(d.sheetWidth).toBe(COLS * CELL_W); expect(d.sheetHeight).toBe(rowsFor(key) * CELL_H);
    }
  });

  it("全部格均非空、透明底/二值 alpha、脚底基线 y=69、无贴边像素（防邻格串入）", () => {
    for (const key of ANIMATED_CHARACTER_KEYS) {
      const img = decodePng(resolve(ROOT, "assets/resources/art/characters", key, "sheet.png"));
      const rows = rowsFor(key);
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
          if (key === "player") {
            // TASK-015F-3 八方向：支撑脚按2D目标可在更高位置（透视/抬脚/遮挡）；镜像方向随源方向保持同一起伏；不再强制所有脚贴 y69。
            expect(maxY, `${key} r${r}c${c} 底边/脚底锚点范围`).toBeGreaterThanOrEqual(56);
            expect(maxY, `${key} r${r}c${c} 底边/脚底锚点范围`).toBeLessThanOrEqual(69);
          } else {
            expect(maxY, `${key} r${r}c${c} 底边/脚底锚点`).toBe(69);
          }
          // 四角透明（透明底，不是黑底/纯色遮罩）
          expect(alphaAt(img, c * CELL_W, r * CELL_H)).toBe(0);
          expect(alphaAt(img, c * CELL_W + CELL_W - 1, r * CELL_H + CELL_H - 1)).toBe(0);
        }
      }
    }
  });

  it("每方向 idle+walk 帧互不相同（主角 9 帧/方向；其余 5 帧/方向；含脚/臂/重心变化）", () => {
    for (const key of ANIMATED_CHARACTER_KEYS) {
      const img = decodePng(resolve(ROOT, "assets/resources/art/characters", key, "sheet.png"));
      const rows = rowsFor(key);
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

  it("TASK-015F-1 v3：主角右向粗像素鞋底接触轮廓与 PlayerFootContact 接触表逐帧一致（防改 JSON 不改美术）", () => {
    const img = decodePng(resolve(ROOT, "assets/resources/art/coarse/characters/player/sheet.png"));
    const measured: Array<number[]> = [];
    for (let r = 0; r < 9; r += 1) {
      const cols: number[] = [];
      for (let x = 0; x < CELL_W; x += 1) if (alphaAt(img, 6 * CELL_W + x, r * CELL_H + 68) >= 128) cols.push(x);
      const runs: Array<[number, number]> = [];
      for (const x of cols) { const last = runs.at(-1); if (last && x === last[1] + 1) last[1] = x; else runs.push([x, x]); }
      measured.push(runs.map(([a, b]) => (a + b) / 2));
    }
    for (let r = 1; r <= 8; r += 1) {
      const expected = [RIGHT_FOOT_CONTACT_FRAMES[r]!.leftContact?.x, RIGHT_FOOT_CONTACT_FRAMES[r]!.rightContact?.x]
        .filter((v): v is number => v !== undefined).sort((a, b) => a - b);
      expect(measured[r], `row${r} 鞋底 y=68 alpha>=128 轮廓中心与接触表不一致`).toEqual(expected);
    }
    // 对称目标：接触/承重/经过/上升/离地 = 29.5/25.5/21.5/17.5/13.5（左右脚）
    expect([1, 2, 3, 4, 5].map((r) => RIGHT_FOOT_CONTACT_FRAMES[r]!.leftContact?.x)).toEqual([29.5, 25.5, 21.5, 17.5, 13.5]);
    expect([5, 6, 7, 8, 1].map((r) => RIGHT_FOOT_CONTACT_FRAMES[r]!.rightContact?.x)).toEqual([29.5, 25.5, 21.5, 17.5, 13.5]);
  });
});

describe("TASK-015F-2/3 八方向 2D 接触锚点与靴像素一致性", () => {
  const img = decodePng(resolve(ROOT, "assets/resources/art/characters/player/sheet.png"));
  const columns = { down: 0, down_left: 1, left: 2, up_left: 3, up: 4, up_right: 5, right: 6, down_right: 7 } as const;
  for (const direction of ["right", "down", "up", "down_right", "left", "down_left", "up_left", "up_right"] as const) {
    it(`${direction}: 非估计接触点均落在该支撑靴的可见像素上（alpha=255）；估计点明示`, () => {
      const table = FOOT_CONTACT_BY_DIRECTION[direction];
      let checked = 0;
      for (const f of table) {
        for (const [side, point, estimated] of [
          ["left", f.leftContact, f.leftEstimated === true],
          ["right", f.rightContact, f.rightEstimated === true],
        ] as const) {
          if (point === null || estimated) continue;
          const x = Math.round(point.x); const y = Math.round(point.y);
          expect(alphaAt(img, columns[direction] * CELL_W + x, f.frame * CELL_H + y), `${direction} ${side} row${f.frame} (${point.x},${point.y})`).toBe(255);
          checked += 1;
        }
      }
      expect(checked).toBeGreaterThanOrEqual(4);
    });
  }

  it("TASK-015F-8 斜向四向走帧头部横向摆动（不再只有身体动；与上下左右一样有自然摆动）", () => {
    const img = decodePng(resolve(ROOT, "assets/resources/art/characters/player/sheet.png"));
    for (const [direction, c] of [["down_left", 1], ["up_left", 3], ["up_right", 5], ["down_right", 7]] as const) {
      const xs: number[] = [];
      let changed = 0;
      for (let r = 1; r <= 8; r += 1) {
        let sx = 0; let n = 0;
        const cur = cellPixels(img, c, r); const idle = cellPixels(img, c, 0);
        for (let y = 0; y < 32; y += 1) {
          for (let x = 0; x < CELL_W; x += 1) {
            const a = alphaAt(img, c * CELL_W + x, r * CELL_H + y);
            if (a >= 128) { sx += x; n += 1; }
            const off = (y * CELL_W + x) * 4;
            if (cur[off] !== idle[off] || cur[off + 1] !== idle[off + 1] || cur[off + 2] !== idle[off + 2] || cur[off + 3] !== idle[off + 3]) changed += 1;
          }
        }
        expect(n, `${direction} row${r} head nonempty`).toBeGreaterThan(100);
        xs.push(sx / n);
      }
      const sway = Math.max(...xs) - Math.min(...xs);
      expect(sway, `${direction} 头部横向摆幅`).toBeGreaterThanOrEqual(2.5); // 修复前 down 斜向约0.4px、up 斜向约1px
      expect(changed / 8, `${direction} 头部轮廓随行走变化`).toBeGreaterThanOrEqual(250);
    }
  });

});
