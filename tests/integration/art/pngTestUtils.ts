import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

/** 最小 PNG 解码器（8-bit RGBA、非隔行；本仓库像素素材均满足），供图集契约测试复用。 */
export interface DecodedRgbaPng {
  readonly width: number;
  readonly height: number;
  readonly rows: readonly Buffer[];
}

export function decodeRgbaPng(file: string): DecodedRgbaPng {
  const buffer = readFileSync(file);
  if (buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error(`${file} 不是 PNG`);
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (buffer[24] !== 8) throw new Error(`${file} bit depth 非 8`);
  if (buffer[25] !== 6) throw new Error(`${file} colour type 非 RGBA(6)`);
  if (buffer[28] !== 0) throw new Error(`${file} 不支持隔行 PNG`);
  const idat: Buffer[] = [];
  let position = 8;
  while (position + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(position);
    const type = buffer.subarray(position + 4, position + 8).toString("ascii");
    const data = buffer.subarray(position + 8, position + 8 + length);
    if (type === "IDAT") idat.push(data);
    position += 12 + length;
    if (type === "IEND") break;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bytesPerPixel = 4;
  const stride = width * bytesPerPixel;
  const rows: Buffer[] = [];
  let previous = Buffer.alloc(stride);
  let readPosition = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[readPosition] ?? 0;
    readPosition += 1;
    const row = Buffer.from(raw.subarray(readPosition, readPosition + stride));
    readPosition += stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= bytesPerPixel ? (row[x - bytesPerPixel] ?? 0) : 0;
      const above = previous[x] ?? 0;
      const upperLeft = x >= bytesPerPixel ? (previous[x - bytesPerPixel] ?? 0) : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = above;
      else if (filter === 3) add = (left + above) >> 1;
      else if (filter === 4) {
        const p = left + above - upperLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - above);
        const pc = Math.abs(p - upperLeft);
        add = pa <= pb && pa <= pc ? left : pb <= pc ? above : upperLeft;
      } else if (filter !== 0) {
        throw new Error(`${file} 不支持的 PNG filter ${filter}`);
      }
      row[x] = ((row[x] ?? 0) + add) & 0xff;
    }
    rows.push(row);
    previous = row;
  }
  return { width, height, rows };
}

export function alphaAt(image: DecodedRgbaPng, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return 0;
  return image.rows[y]?.[x * 4 + 3] ?? 0;
}

export function rgbKeyAt(image: DecodedRgbaPng, x: number, y: number): string {
  const row = image.rows[y];
  if (row === undefined) return "0,0,0,0";
  const offset = x * 4;
  return `${row[offset] ?? 0},${row[offset + 1] ?? 0},${row[offset + 2] ?? 0},${row[offset + 3] ?? 0}`;
}

export function cellPixelKey(image: DecodedRgbaPng, x: number, y: number, width: number, height: number): string {
  const parts: string[] = [];
  for (let row = y; row < y + height; row += 1) {
    for (let column = x; column < x + width; column += 1) {
      parts.push(rgbKeyAt(image, column, row));
    }
  }
  return parts.join("|");
}
