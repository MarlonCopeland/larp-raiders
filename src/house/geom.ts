/** Small 2D geometry helpers for House Raid (room-frame meters). Pure. */
import type { Vec2 } from '../game/geo';
import type { WalkGrid } from '../game/layout';

export const v2 = (x: number, y: number): Vec2 => ({ x, y });

/** Andrew's monotone chain. Returns the hull counter-clockwise (in x/y math axes), no repeated end point. */
export function convexHull(points: Vec2[]): Vec2[] {
  const pts = points
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .filter((p, i, arr) => i === 0 || p.x !== arr[i - 1].x || p.y !== arr[i - 1].y);
  if (pts.length <= 2) return pts;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

export function polygonArea(poly: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  if (poly.length === 0) return { x: 0, y: 0 };
  let x = 0, y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

/** Even-odd point in polygon (any simple polygon). */
export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Corners of a rotated rectangle (w along local x, d along local y, yaw in degrees). */
export function rectCorners(center: Vec2, w: number, d: number, yawDeg: number, pad = 0): Vec2[] {
  const a = (yawDeg * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  const hw = w / 2 + pad;
  const hd = d / 2 + pad;
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([lx, ly]) => ({ x: center.x + ux.x * lx + uy.x * ly, y: center.y + ux.y * lx + uy.y * ly }));
}

/** Is p inside the rotated rectangle? */
export function inRect(p: Vec2, center: Vec2, w: number, d: number, yawDeg: number, pad = 0): boolean {
  const a = (yawDeg * Math.PI) / 180;
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  const lx = dx * Math.cos(a) + dy * Math.sin(a);
  const ly = -dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= d / 2 + pad;
}

/** Local → room for a rotated frame (yaw degrees). */
export function fromLocal(center: Vec2, yawDeg: number, lx: number, ly: number): Vec2 {
  const a = (yawDeg * Math.PI) / 180;
  return { x: center.x + Math.cos(a) * lx - Math.sin(a) * ly, y: center.y + Math.sin(a) * lx + Math.cos(a) * ly };
}

export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; dist: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2));
  const point = { x: a.x + abx * t, y: a.y + aby * t };
  return { point, t, dist: Math.hypot(p.x - point.x, p.y - point.y) };
}

// ---------------------------------------------------------------------------
// Rasters (0.25 m cells)
// ---------------------------------------------------------------------------

export const CELL = 0.25;

export type Raster = { cell: number; origin: Vec2; w: number; h: number; data: Uint8Array };

export function makeRaster(min: Vec2, max: Vec2, cell = CELL): Raster {
  const ox = Math.floor(min.x / cell) * cell;
  const oy = Math.floor(min.y / cell) * cell;
  const w = Math.max(1, Math.ceil((max.x - ox) / cell));
  const h = Math.max(1, Math.ceil((max.y - oy) / cell));
  return { cell, origin: { x: ox, y: oy }, w, h, data: new Uint8Array(w * h) };
}

export const cloneRaster = (r: Raster): Raster => ({ ...r, origin: { ...r.origin }, data: new Uint8Array(r.data) });

export function cellCenter(r: { cell: number; origin: Vec2; w: number }, i: number): Vec2 {
  const gx = i % r.w;
  const gy = Math.floor(i / r.w);
  return { x: r.origin.x + (gx + 0.5) * r.cell, y: r.origin.y + (gy + 0.5) * r.cell };
}

export function cellIndex(r: { cell: number; origin: Vec2; w: number; h: number }, p: Vec2): number {
  const gx = Math.floor((p.x - r.origin.x) / r.cell);
  const gy = Math.floor((p.y - r.origin.y) / r.cell);
  if (gx < 0 || gy < 0 || gx >= r.w || gy >= r.h) return -1;
  return gy * r.w + gx;
}

/** Set every cell whose centre is inside the polygon. */
export function fillPolygon(r: Raster, poly: Vec2[], value = 1) {
  if (poly.length < 3) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const gx0 = Math.max(0, Math.floor((minX - r.origin.x) / r.cell));
  const gy0 = Math.max(0, Math.floor((minY - r.origin.y) / r.cell));
  const gx1 = Math.min(r.w - 1, Math.ceil((maxX - r.origin.x) / r.cell));
  const gy1 = Math.min(r.h - 1, Math.ceil((maxY - r.origin.y) / r.cell));
  for (let gy = gy0; gy <= gy1; gy++)
    for (let gx = gx0; gx <= gx1; gx++) {
      const c = { x: r.origin.x + (gx + 0.5) * r.cell, y: r.origin.y + (gy + 0.5) * r.cell };
      if (pointInPolygon(c, poly)) r.data[gy * r.w + gx] = value;
    }
}

/** Mark every cell a segment passes through. */
export function rasterSegment(r: Raster, a: Vec2, b: Vec2, value = 1) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(len / (r.cell * 0.4)));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const i = cellIndex(r, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (i >= 0) r.data[i] = value;
  }
}

function morph(r: Raster, dilate: boolean): Raster {
  const out = cloneRaster(r);
  for (let gy = 0; gy < r.h; gy++)
    for (let gx = 0; gx < r.w; gx++) {
      let any = false;
      let all = true;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = gx + dx;
          const y = gy + dy;
          const v = x >= 0 && y >= 0 && x < r.w && y < r.h ? r.data[y * r.w + x] : 0;
          if (v) any = true;
          else all = false;
        }
      out.data[gy * r.w + gx] = dilate ? (any ? 1 : 0) : all ? 1 : 0;
    }
  return out;
}

/** Morphological closing (fills gaps up to ~2 cells between floor planes). */
export const closeRaster = (r: Raster): Raster => morph(morph(r, true), false);

/**
 * Approximate Euclidean distance (meters) from each cell centre to the nearest
 * "blocked" cell (two-pass chamfer 3-4). Cells outside the grid count as blocked.
 */
export function distanceField(w: number, h: number, cell: number, blocked: (i: number) => boolean): Float32Array {
  const INF = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = blocked(i) ? 0 : INF;
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i], get(x - 1, y) + 3, get(x, y - 1) + 3, get(x - 1, y - 1) + 4, get(x + 1, y - 1) + 4);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i], get(x + 1, y) + 3, get(x, y + 1) + 3, get(x + 1, y + 1) + 4, get(x - 1, y + 1) + 4);
    }
  // Units of 3 = one cell step; the blocked cell's centre is half a cell from its edge.
  for (let i = 0; i < w * h; i++) d[i] = d[i] === 0 ? 0 : Math.max(0, (d[i] / 3) * cell - cell / 2);
  return d;
}

export function gridToBits(r: Raster): string {
  let s = '';
  for (let i = 0; i < r.data.length; i++) s += r.data[i] ? '1' : '0';
  return s;
}

export const gridBlocked = (g: WalkGrid, i: number) => g.bits.charCodeAt(i) === 49; // '1'

/** Run-length encode a grid/room string for the network ("1x12,0x40,…"). */
export function rle(s: string): string {
  if (!s) return '';
  const out: string[] = [];
  let run = 1;
  for (let i = 1; i <= s.length; i++) {
    if (i < s.length && s[i] === s[i - 1]) run++;
    else {
      out.push(run === 1 ? s[i - 1] : `${s[i - 1]}${run}`);
      run = 1;
    }
  }
  return out.join(',');
}

export function unrle(s: string): string {
  if (!s) return '';
  return s
    .split(',')
    .map((tok) => tok[0].repeat(tok.length > 1 ? parseInt(tok.slice(1), 10) : 1))
    .join('');
}
