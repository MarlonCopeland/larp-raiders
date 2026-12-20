/**
 * Scene understanding for House Raid (pure, deterministic, unit-tested):
 *   planes + detections (room frame) → HouseMap
 *
 *   mergePlanes   floor raster/polygons, raised surfaces, walls with inward normals
 *   fuseObjects   cluster detector hits over time into furniture with footprints
 *   inferRooms    split the floor into rooms (walls / gaps / object groups) and label them
 *   buildGrid     0.25 m walkable occupancy (floor − furniture − walls)
 *   defaultNoGo   stove / fireplace / stairs buffers
 */
import type { Vec2 } from '../game/geo';
import type { WalkGrid } from '../game/layout';
import { uid } from '../game/rng';
import {
  CELL,
  Raster,
  cellCenter,
  cellIndex,
  closeRaster,
  closestOnSegment,
  cloneRaster,
  convexHull,
  fillPolygon,
  gridToBits,
  inRect,
  makeRaster,
  polygonArea,
  polygonCentroid,
  rasterSegment,
  rectCorners,
} from './geom';
import {
  HouseMap,
  HouseObject,
  HouseRoom,
  HouseSurface,
  HouseWall,
  NoGoZone,
  ObjectDetection,
  ObjectKind,
  PlaneObservation,
  ROOM_LABEL,
  RoomKind,
  SurfaceKind,
  roomIndexChar,
} from './types';
import { MARKER_TARGET_ID, MARKER_WIDTH } from './constants';

/** Planes this close to the card's height count as floor. */
export const FLOOR_TOL = 0.15;
/** Ignore anything further than this from the card (meters). */
export const MAX_EXTENT = 20;

// ---------------------------------------------------------------------------
// Labels & default footprints
// ---------------------------------------------------------------------------

/** Categories for ViroObjectDetector "text" mode. */
export const DETECT_CATEGORIES = [
  'bed',
  'dresser',
  'couch',
  'sofa',
  'dining table',
  'table',
  'chair',
  'desk',
  'tv',
  'refrigerator',
  'stove',
  'oven',
  'toilet',
  'bathtub',
  'bookshelf',
  'fireplace',
  'stairs',
];

const SYNONYMS: Record<string, { kind: ObjectKind; label: string }> = {
  bed: { kind: 'bed', label: 'bed' },
  dresser: { kind: 'dresser', label: 'dresser' },
  'chest of drawers': { kind: 'dresser', label: 'dresser' },
  cabinet: { kind: 'dresser', label: 'cabinet' },
  nightstand: { kind: 'dresser', label: 'nightstand' },
  couch: { kind: 'sofa', label: 'couch' },
  sofa: { kind: 'sofa', label: 'sofa' },
  'dining table': { kind: 'table', label: 'dining table' },
  table: { kind: 'table', label: 'table' },
  'coffee table': { kind: 'table', label: 'coffee table' },
  chair: { kind: 'chair', label: 'chair' },
  armchair: { kind: 'chair', label: 'armchair' },
  desk: { kind: 'desk', label: 'desk' },
  tv: { kind: 'tv', label: 'TV' },
  television: { kind: 'tv', label: 'TV' },
  tvmonitor: { kind: 'tv', label: 'TV' },
  refrigerator: { kind: 'fridge', label: 'fridge' },
  fridge: { kind: 'fridge', label: 'fridge' },
  stove: { kind: 'stove', label: 'stove' },
  oven: { kind: 'stove', label: 'oven' },
  toilet: { kind: 'toilet', label: 'toilet' },
  bathtub: { kind: 'tub', label: 'bathtub' },
  tub: { kind: 'tub', label: 'bathtub' },
  bookshelf: { kind: 'bookshelf', label: 'bookshelf' },
  bookcase: { kind: 'bookshelf', label: 'bookshelf' },
  fireplace: { kind: 'fireplace', label: 'fireplace' },
  stairs: { kind: 'stairs', label: 'stairs' },
  staircase: { kind: 'stairs', label: 'stairs' },
};

export function normalizeLabel(raw: string): { kind: ObjectKind; label: string } {
  const k = raw.trim().toLowerCase();
  return SYNONYMS[k] ?? { kind: 'other', label: k || 'thing' };
}

/** w = along the wall / local x, d = depth / local y, h = top height (meters). */
export type Footprint = { w: number; d: number; h: number };
const FOOTPRINT_BY_LABEL: Record<string, Footprint> = {
  bed: { w: 1.5, d: 2.0, h: 0.55 },
  dresser: { w: 1.0, d: 0.5, h: 0.9 },
  cabinet: { w: 1.0, d: 0.5, h: 0.9 },
  nightstand: { w: 0.5, d: 0.4, h: 0.6 },
  sofa: { w: 2.0, d: 0.9, h: 0.45 },
  couch: { w: 2.0, d: 0.9, h: 0.45 },
  'dining table': { w: 1.6, d: 0.9, h: 0.75 },
  'coffee table': { w: 1.0, d: 0.6, h: 0.45 },
  table: { w: 1.2, d: 0.8, h: 0.75 },
  chair: { w: 0.5, d: 0.5, h: 0.45 },
  armchair: { w: 0.8, d: 0.8, h: 0.45 },
  desk: { w: 1.2, d: 0.6, h: 0.75 },
  TV: { w: 1.2, d: 0.2, h: 1.0 },
  fridge: { w: 0.8, d: 0.7, h: 1.8 },
  stove: { w: 0.8, d: 0.7, h: 0.9 },
  oven: { w: 0.8, d: 0.7, h: 0.9 },
  toilet: { w: 0.5, d: 0.7, h: 0.75 },
  bathtub: { w: 1.7, d: 0.8, h: 0.55 },
  bookshelf: { w: 0.9, d: 0.35, h: 1.8 },
  fireplace: { w: 1.2, d: 0.5, h: 1.0 },
  stairs: { w: 1.0, d: 2.5, h: 2.5 },
};
export function footprintFor(label: string): Footprint {
  return FOOTPRINT_BY_LABEL[label] ?? { w: 0.6, d: 0.6, h: 0.6 };
}

/** Furniture that normally stands with its back against a wall. */
const WALL_HUGGERS = new Set<ObjectKind>(['bed', 'dresser', 'sofa', 'tv', 'fridge', 'stove', 'bookshelf', 'desk', 'fireplace', 'tub', 'toilet']);

// ---------------------------------------------------------------------------
// mergePlanes
// ---------------------------------------------------------------------------

export type MergedPlanes = {
  /** Union of floor planes (closed), 0.25 m cells, 1 = floor. */
  floor: Raster;
  /** Convex outline of each connected floor region. */
  floors: Vec2[][];
  floorArea: number;
  surfaces: HouseSurface[];
  walls: HouseWall[];
};

const near = (p: { x: number; y: number }) => Math.abs(p.x) <= MAX_EXTENT && Math.abs(p.y) <= MAX_EXTENT;

function surfaceKind(p: PlaneObservation, area: number): SurfaceKind | null {
  const h = p.center.h;
  const c = p.classification?.toLowerCase();
  if (c === 'ceiling' || h > 2.0) return null;
  if (c === 'table') return 'table';
  if (c === 'seat') return area > 1.6 ? 'bed' : 'seat';
  if (h < 0.62) return area > 1.6 ? 'bed' : 'seat';
  if (h <= 1.05) return 'table';
  return 'shelf';
}

export function isFloorPlane(p: PlaneObservation): boolean {
  if (p.alignment !== 'horizontal') return false;
  const c = p.classification?.toLowerCase();
  if (c === 'floor') return true;
  if (c === 'ceiling' || c === 'table' || c === 'seat') return false;
  return Math.abs(p.center.h) <= FLOOR_TOL;
}

export function mergePlanes(planes: PlaneObservation[]): MergedPlanes {
  const sorted = [...planes].filter((p) => near(p.center)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const floorPlanes = sorted.filter(isFloorPlane);
  const floorPolys = floorPlanes.map((p) => convexHull(p.corners.map((c) => ({ x: c.x, y: c.y }))));

  // Raster bounds: every floor corner (+ the card itself), padded.
  let min = { x: -1, y: -1 };
  let max = { x: 1, y: 1 };
  for (const poly of floorPolys)
    for (const c of poly) {
      min = { x: Math.min(min.x, c.x), y: Math.min(min.y, c.y) };
      max = { x: Math.max(max.x, c.x), y: Math.max(max.y, c.y) };
    }
  const pad = 2 * CELL;
  let floor = makeRaster({ x: min.x - pad, y: min.y - pad }, { x: max.x + pad, y: max.y + pad });
  for (const poly of floorPolys) fillPolygon(floor, poly, 1);
  if (floorPolys.length > 1) floor = closeRaster(floor);

  // Walls: each vertical plane → a floor segment between its two farthest corners.
  const rawWalls: { a: Vec2; b: Vec2 }[] = [];
  for (const p of sorted) {
    if (p.alignment !== 'vertical') continue;
    const pts = p.corners.map((c) => ({ x: c.x, y: c.y }));
    let best = { a: pts[0], b: pts[0], d: 0 };
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        if (d > best.d) best = { a: pts[i], b: pts[j], d };
      }
    if (best.d >= 0.3) rawWalls.push({ a: best.a, b: best.b });
  }
  const walls = mergeWalls(rawWalls).map((w, i) => orientWall(w, floor, `w${i}`));

  // Raised surfaces.
  const surfaces: HouseSurface[] = [];
  for (const p of sorted) {
    if (p.alignment !== 'horizontal' || isFloorPlane(p)) continue;
    if (p.center.h < 0.2) continue;
    const kind = surfaceKind(p, p.area);
    if (!kind) continue;
    surfaces.push({
      id: `s_${p.id}`,
      roomId: null,
      kind,
      outline: convexHull(p.corners.map((c) => ({ x: c.x, y: c.y }))),
      height: Math.round(p.center.h * 100) / 100,
    });
  }

  const comps = components(floor, null);
  const floors = comps.list.map((cells) => hullOfCells(floor, cells));
  let n = 0;
  for (let i = 0; i < floor.data.length; i++) if (floor.data[i]) n++;
  return { floor, floors, floorArea: n * CELL * CELL, surfaces, walls };
}

/** Merge near-collinear overlapping wall segments (the same wall seen as several planes). */
export function mergeWalls(walls: { a: Vec2; b: Vec2 }[]): { a: Vec2; b: Vec2 }[] {
  const out = walls.map((w) => ({ a: { ...w.a }, b: { ...w.b } }));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const m = tryMerge(out[i], out[j]);
        if (m) {
          out[i] = m;
          out.splice(j, 1);
          merged = true;
          break outer;
        }
      }
  }
  return out;
}

function tryMerge(p: { a: Vec2; b: Vec2 }, q: { a: Vec2; b: Vec2 }): { a: Vec2; b: Vec2 } | null {
  const dx = p.b.x - p.a.x;
  const dy = p.b.y - p.a.y;
  const L = Math.hypot(dx, dy);
  if (L === 0) return null;
  const u = { x: dx / L, y: dy / L };
  const qx = q.b.x - q.a.x;
  const qy = q.b.y - q.a.y;
  const qL = Math.hypot(qx, qy) || 1;
  const cos = Math.abs((u.x * qx + u.y * qy) / qL);
  if (cos < Math.cos((12 * Math.PI) / 180)) return null;
  // Perpendicular distance of q's endpoints from p's line.
  const perp = (pt: Vec2) => Math.abs((pt.x - p.a.x) * -u.y + (pt.y - p.a.y) * u.x);
  if (perp(q.a) > 0.25 || perp(q.b) > 0.25) return null;
  const t = (pt: Vec2) => (pt.x - p.a.x) * u.x + (pt.y - p.a.y) * u.y;
  const ts = [0, L, t(q.a), t(q.b)];
  const qMin = Math.min(ts[2], ts[3]);
  const qMax = Math.max(ts[2], ts[3]);
  if (qMin > L + 0.4 || qMax < -0.4) return null; // gap too big: two different walls
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  return { a: { x: p.a.x + u.x * t0, y: p.a.y + u.y * t0 }, b: { x: p.a.x + u.x * t1, y: p.a.y + u.y * t1 } };
}

/** Pick the wall normal that points toward more floor (i.e. into the room). */
function orientWall(w: { a: Vec2; b: Vec2 }, floor: Raster, id: string): HouseWall {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
  let n = { x: -(w.b.y - w.a.y) / L, y: (w.b.x - w.a.x) / L };
  const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
  let plus = 0;
  let minus = 0;
  for (const t of [0.2, 0.5, 0.8])
    for (const s of [0.3, 0.6, 1.0]) {
      const base = { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t };
      const ip = cellIndex(floor, { x: base.x + n.x * s, y: base.y + n.y * s });
      const im = cellIndex(floor, { x: base.x - n.x * s, y: base.y - n.y * s });
      if (ip >= 0 && floor.data[ip]) plus++;
      if (im >= 0 && floor.data[im]) minus++;
    }
  if (minus > plus || (minus === plus && n.x * -mid.x + n.y * -mid.y < 0)) n = { x: -n.x, y: -n.y };
  // (+ 0 turns -0 into 0 so maps survive a JSON round trip unchanged)
  return { id, a: w.a, b: w.b, normal: { x: n.x + 0, y: n.y + 0 } };
}

// ---------------------------------------------------------------------------
// Connected components
// ---------------------------------------------------------------------------

/** 4-connected components of set cells (optionally excluding `cut` cells). */
function components(r: Raster, cut: Raster | null): { label: Int32Array; list: number[][] } {
  const label = new Int32Array(r.w * r.h).fill(-1);
  const list: number[][] = [];
  for (let i = 0; i < r.data.length; i++) {
    if (!r.data[i] || label[i] >= 0 || (cut && cut.data[i])) continue;
    const id = list.length;
    const cells: number[] = [];
    const stack = [i];
    label[i] = id;
    while (stack.length) {
      const c = stack.pop()!;
      cells.push(c);
      const x = c % r.w;
      const y = Math.floor(c / r.w);
      const nb = [x > 0 ? c - 1 : -1, x < r.w - 1 ? c + 1 : -1, y > 0 ? c - r.w : -1, y < r.h - 1 ? c + r.w : -1];
      for (const k of nb) {
        if (k < 0 || !r.data[k] || label[k] >= 0 || (cut && cut.data[k])) continue;
        label[k] = id;
        stack.push(k);
      }
    }
    cells.sort((a, b) => a - b);
    list.push(cells);
  }
  return { label, list };
}

function hullOfCells(r: Raster, cells: number[]): Vec2[] {
  const pts: Vec2[] = [];
  const h = r.cell / 2;
  for (const i of cells) {
    const c = cellCenter(r, i);
    pts.push({ x: c.x - h, y: c.y - h }, { x: c.x + h, y: c.y - h }, { x: c.x + h, y: c.y + h }, { x: c.x - h, y: c.y + h });
  }
  return convexHull(pts).map((p) => ({ x: round2(p.x), y: round2(p.y) }));
}

const round2 = (v: number) => Math.round(v * 100) / 100 + 0; // + 0: no -0 (JSON-stable)

// ---------------------------------------------------------------------------
// fuseObjects
// ---------------------------------------------------------------------------

type Cluster = { sw: number; sx: number; sy: number; sh: number; n: number; votes: Map<string, number> };

const topLabel = (votes: Map<string, number>) => {
  let best = '';
  let bw = -1;
  for (const [l, w] of votes) if (w > bw || (w === bw && l < best)) (best = l), (bw = w);
  return best;
};

/** Minimum evidence to believe an object exists. */
export const MIN_SIGHTINGS = 2;
export const MIN_CONFIDENCE_SUM = 0.75;

/**
 * Cluster detections (room frame) into objects: same-kind hits within about half the
 * object's footprint merge; different labels only merge when almost on top of each other
 * (the label is then decided by confidence-weighted vote). Footprints come from a per-label
 * default table; with walls known, wall-hugging furniture is rotated parallel to (and pushed
 * against) the nearest wall.
 */
export function fuseObjects(detections: ObjectDetection[], walls: HouseWall[] = []): HouseObject[] {
  const dets = [...detections]
    .filter((d) => d.confidence > 0 && near(d.pos))
    .sort((a, b) => b.confidence - a.confidence || a.at - b.at || a.label.localeCompare(b.label));
  const clusters: Cluster[] = [];
  for (const d of dets) {
    const n = normalizeLabel(d.label);
    const fp = footprintFor(n.label);
    let best: { c: Cluster; dist: number } | null = null;
    for (const c of clusters) {
      const cx = c.sx / c.sw;
      const cy = c.sy / c.sw;
      const dist = Math.hypot(d.pos.x - cx, d.pos.y - cy);
      const cn = normalizeLabel(topLabel(c.votes));
      const cfp = footprintFor(cn.label);
      const radius = cn.kind === n.kind ? Math.max(0.45, 0.5 * Math.max(fp.w, fp.d, cfp.w, cfp.d)) + 0.15 : 0.3;
      if (dist <= radius && (!best || dist < best.dist)) best = { c, dist };
    }
    const c = best?.c ?? { sw: 0, sx: 0, sy: 0, sh: 0, n: 0, votes: new Map<string, number>() };
    if (!best) clusters.push(c);
    c.sw += d.confidence;
    c.sx += d.pos.x * d.confidence;
    c.sy += d.pos.y * d.confidence;
    c.sh += d.pos.h * d.confidence;
    c.n += 1;
    c.votes.set(n.label, (c.votes.get(n.label) ?? 0) + d.confidence);
  }

  const out: HouseObject[] = [];
  clusters.forEach((c, i) => {
    if (c.n < MIN_SIGHTINGS && c.sw < MIN_CONFIDENCE_SUM) return;
    const label = topLabel(c.votes);
    const { kind } = normalizeLabel(label);
    const fp = footprintFor(label);
    let center = { x: c.sx / c.sw, y: c.sy / c.sw };
    let yaw = 0;
    // Align to the nearest wall; push wall-huggers against it.
    let bestWall: { w: HouseWall; dist: number; point: Vec2 } | null = null;
    for (const w of walls) {
      const r = closestOnSegment(center, w.a, w.b);
      if (!bestWall || r.dist < bestWall.dist) bestWall = { w, dist: r.dist, point: r.point };
    }
    if (bestWall && bestWall.dist <= Math.max(fp.w, fp.d) / 2 + 0.7) {
      const w = bestWall.w;
      // Local +y (depth) = wall normal (pointing into the room); local +x along the wall.
      yaw = (Math.atan2(w.normal.y, w.normal.x) * 180) / Math.PI - 90;
      if (WALL_HUGGERS.has(kind)) center = { x: bestWall.point.x + w.normal.x * (fp.d / 2 + 0.03), y: bestWall.point.y + w.normal.y * (fp.d / 2 + 0.03) };
    }
    out.push({
      id: `o${i}`,
      roomId: null,
      kind,
      label,
      center: { x: round2(center.x), y: round2(center.y) },
      size: { ...fp },
      yaw: Math.round(((yaw % 360) + 360) % 360),
      confidence: Math.round((c.sw / c.n) * 100) / 100,
      sightings: c.n,
    });
  });
  return out;
}

// ---------------------------------------------------------------------------
// inferRooms
// ---------------------------------------------------------------------------

/** Which room kind an object suggests, and how strongly. */
const ROOM_VOTES: Partial<Record<ObjectKind, [RoomKind, number][]>> = {
  bed: [['bedroom', 3]],
  dresser: [['bedroom', 1.2]],
  stove: [['kitchen', 3]],
  fridge: [['kitchen', 3]],
  toilet: [['bathroom', 4]],
  tub: [['bathroom', 4]],
  sofa: [['living', 2]],
  tv: [['living', 1.5]],
  desk: [['office', 1.5], ['bedroom', 0.3]],
  bookshelf: [['living', 0.4], ['office', 0.5]],
  fireplace: [['living', 1.5]],
  chair: [['dining', 0.4], ['office', 0.2]],
};

function votesFor(o: HouseObject): [RoomKind, number][] {
  if (o.kind === 'table') return o.label === 'dining table' ? [['dining', 2.5]] : o.label === 'coffee table' ? [['living', 1]] : [['dining', 1.5], ['kitchen', 0.3]];
  return ROOM_VOTES[o.kind] ?? [];
}

/** Object kinds that "anchor" a separate room when far from other kinds. */
function anchorKind(o: HouseObject): RoomKind | null {
  switch (o.kind) {
    case 'bed':
      return 'bedroom';
    case 'stove':
    case 'fridge':
      return 'kitchen';
    case 'toilet':
    case 'tub':
      return 'bathroom';
    case 'sofa':
    case 'tv':
      return 'living';
    case 'table':
      return o.label === 'dining table' ? 'dining' : null;
    case 'desk':
      return 'office';
    default:
      return null;
  }
}

export function labelRoom(objects: HouseObject[]): RoomKind {
  const score = new Map<RoomKind, number>();
  const tables = objects.filter((o) => o.kind === 'table').length;
  const chairs = objects.filter((o) => o.kind === 'chair').length;
  for (const o of objects) for (const [k, w] of votesFor(o)) score.set(k, (score.get(k) ?? 0) + w);
  // Table + several chairs is a strong dining signal.
  if (tables > 0 && chairs >= 2) score.set('dining', (score.get('dining') ?? 0) + 1.5);
  const order: RoomKind[] = ['bathroom', 'kitchen', 'bedroom', 'dining', 'living', 'office', 'hall', 'unknown'];
  let best: RoomKind = 'unknown';
  let bw = 0;
  for (const k of order) {
    const w = score.get(k) ?? 0;
    if (w > bw) (best = k), (bw = w);
  }
  return best;
}

export type RoomInference = { rooms: HouseRoom[]; cellRoom: Int32Array; objects: HouseObject[] };

/** Minimum separation between differently-anchored object groups before splitting a floor region. */
export const SPLIT_DIST = 3;

export function inferRooms(floor: Raster, walls: HouseWall[], objects: HouseObject[]): RoomInference {
  // 1. Floor regions, with walls cutting connectivity.
  const cut: Raster = { cell: floor.cell, origin: { ...floor.origin }, w: floor.w, h: floor.h, data: new Uint8Array(floor.w * floor.h) };
  for (const w of walls) rasterSegment(cut, w.a, w.b, 1);
  const comp = components(floor, cut);
  const regionOf = new Int32Array(floor.w * floor.h).fill(-1);
  comp.list.forEach((cells, id) => cells.forEach((c) => (regionOf[c] = id)));
  // Wall cells that are floor: give them to a neighbouring region.
  assignOrphans(floor, regionOf);

  // Small fragments (< 1 m²) join the nearest region.
  const minCells = Math.round(1 / (floor.cell * floor.cell));
  const sizes = new Map<number, number>();
  for (let i = 0; i < regionOf.length; i++) if (regionOf[i] >= 0) sizes.set(regionOf[i], (sizes.get(regionOf[i]) ?? 0) + 1);
  const big = [...sizes.entries()].filter(([, n]) => n >= minCells).map(([id]) => id);
  if (big.length > 0) {
    for (let i = 0; i < regionOf.length; i++) {
      const r = regionOf[i];
      if (r < 0 || (sizes.get(r) ?? 0) >= minCells) continue;
      regionOf[i] = -2; // re-assign below
    }
    for (let i = 0; i < regionOf.length; i++) if (regionOf[i] === -2) regionOf[i] = nearestRegion(floor, regionOf, i);
  }

  // 2. Split regions whose object groups are far apart (open-plan homes, no walls seen).
  const cellRoom = new Int32Array(floor.w * floor.h).fill(-1);
  let nextRoom = 0;
  const regionIds = [...new Set(Array.from(regionOf).filter((r) => r >= 0))].sort((a, b) => a - b);
  const objRegion = (o: HouseObject) => {
    const i = cellIndex(floor, o.center);
    return i >= 0 && regionOf[i] >= 0 ? regionOf[i] : nearestRegionAt(floor, regionOf, o.center);
  };
  for (const rid of regionIds) {
    const cells: number[] = [];
    for (let i = 0; i < regionOf.length; i++) if (regionOf[i] === rid) cells.push(i);
    const inRegion = objects.filter((o) => objRegion(o) === rid);
    const groups = new Map<RoomKind, Vec2[]>();
    for (const o of inRegion) {
      const k = anchorKind(o);
      if (k) groups.set(k, [...(groups.get(k) ?? []), o.center]);
    }
    let seeds = [...groups.entries()].map(([kind, pts]) => ({ kind, at: polygonCentroid(pts) }));
    // Merge seeds that are too close to be separate rooms.
    let merged = true;
    while (merged && seeds.length > 1) {
      merged = false;
      for (let i = 0; i < seeds.length && !merged; i++)
        for (let j = i + 1; j < seeds.length && !merged; j++)
          if (Math.hypot(seeds[i].at.x - seeds[j].at.x, seeds[i].at.y - seeds[j].at.y) < SPLIT_DIST) {
            seeds[i] = { kind: seeds[i].kind, at: { x: (seeds[i].at.x + seeds[j].at.x) / 2, y: (seeds[i].at.y + seeds[j].at.y) / 2 } };
            seeds.splice(j, 1);
            merged = true;
          }
    }
    if (seeds.length <= 1) {
      for (const c of cells) cellRoom[c] = nextRoom;
      nextRoom++;
    } else {
      // Voronoi split around the seeds.
      seeds = seeds.sort((a, b) => a.at.x - b.at.x || a.at.y - b.at.y);
      for (const c of cells) {
        const p = cellCenter(floor, c);
        let bi = 0;
        let bd = Infinity;
        seeds.forEach((s, i) => {
          const d = Math.hypot(p.x - s.at.x, p.y - s.at.y);
          if (d < bd) (bd = d), (bi = i);
        });
        cellRoom[c] = nextRoom + bi;
      }
      nextRoom += seeds.length;
    }
  }

  // 3. Build rooms, assign objects, label.
  const roomCells: number[][] = Array.from({ length: nextRoom }, () => []);
  for (let i = 0; i < cellRoom.length; i++) if (cellRoom[i] >= 0) roomCells[cellRoom[i]].push(i);
  const assigned = objects.map((o) => {
    const i = cellIndex(floor, o.center);
    let r = i >= 0 ? cellRoom[i] : -1;
    if (r < 0) r = nearestRegionAt(floor, cellRoom, o.center);
    return { ...o, roomId: r >= 0 ? `r${r}` : null };
  });
  const counts = new Map<RoomKind, number>();
  const rooms: HouseRoom[] = [];
  roomCells.forEach((cells, idx) => {
    if (cells.length === 0) return;
    const objs = assigned.filter((o) => o.roomId === `r${idx}`);
    let kind = labelRoom(objs);
    const outline = hullOfCells(floor, cells);
    const area = cells.length * floor.cell * floor.cell;
    if (kind === 'unknown' && objs.length === 0 && isCorridor(floor, cells)) kind = 'hall';
    const n = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, n);
    const centroid = cellsCentroid(floor, cells);
    rooms.push({
      id: `r${idx}`,
      kind,
      label: n > 1 ? `${ROOM_LABEL[kind]} ${n}` : ROOM_LABEL[kind],
      floor: outline,
      area: Math.round(area * 100) / 100,
      centroid: { x: round2(centroid.x), y: round2(centroid.y) },
      excluded: kind === 'bathroom',
    });
  });
  return { rooms, cellRoom, objects: assigned };
}

function cellsCentroid(r: Raster, cells: number[]): Vec2 {
  let x = 0, y = 0;
  for (const c of cells) {
    const p = cellCenter(r, c);
    x += p.x;
    y += p.y;
  }
  return { x: x / Math.max(1, cells.length), y: y / Math.max(1, cells.length) };
}

/** Long and narrow (principal-axis width < 1.6 m and aspect ≥ 2.5). */
function isCorridor(r: Raster, cells: number[]): boolean {
  if (cells.length < 8) return false;
  const c = cellsCentroid(r, cells);
  let sxx = 0, syy = 0, sxy = 0;
  for (const i of cells) {
    const p = cellCenter(r, i);
    sxx += (p.x - c.x) ** 2;
    syy += (p.y - c.y) ** 2;
    sxy += (p.x - c.x) * (p.y - c.y);
  }
  const n = cells.length;
  sxx /= n;
  syy /= n;
  sxy /= n;
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(1e-6, tr / 2 - disc);
  // For a uniform rectangle variance = L²/12.
  const L = Math.sqrt(12 * l1);
  const W = Math.sqrt(12 * l2);
  return W < 1.6 && L / W >= 2.5;
}

function assignOrphans(floor: Raster, regionOf: Int32Array) {
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 0; i < regionOf.length; i++) {
      if (!floor.data[i] || regionOf[i] >= 0) continue;
      const x = i % floor.w;
      const y = Math.floor(i / floor.w);
      for (const k of [x > 0 ? i - 1 : -1, x < floor.w - 1 ? i + 1 : -1, y > 0 ? i - floor.w : -1, y < floor.h - 1 ? i + floor.w : -1]) {
        if (k >= 0 && regionOf[k] >= 0) {
          regionOf[i] = regionOf[k];
          changed = true;
          break;
        }
      }
    }
    if (!changed) break;
  }
}

function nearestRegion(floor: Raster, regionOf: Int32Array, i: number): number {
  return nearestRegionAt(floor, regionOf, cellCenter(floor, i));
}

function nearestRegionAt(floor: Raster, regionOf: Int32Array, p: Vec2): number {
  let best = -1;
  let bd = Infinity;
  for (let k = 0; k < regionOf.length; k++) {
    if (regionOf[k] < 0) continue;
    const c = cellCenter(floor, k);
    const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
    if (d < bd) (bd = d), (best = regionOf[k]);
  }
  return best;
}

// ---------------------------------------------------------------------------
// buildGrid & no-go
// ---------------------------------------------------------------------------

/** Kinds whose footprint blocks walking (everything real does). */
export function buildGrid(floor: Raster, objects: HouseObject[], walls: HouseWall[]): WalkGrid {
  const blocked = cloneRaster(floor);
  for (let i = 0; i < blocked.data.length; i++) blocked.data[i] = floor.data[i] ? 0 : 1;
  for (const o of objects) {
    for (let i = 0; i < blocked.data.length; i++) {
      if (blocked.data[i]) continue;
      if (inRect(cellCenter(floor, i), o.center, o.size.w, o.size.d, o.yaw, 0.05)) blocked.data[i] = 1;
    }
  }
  for (const w of walls) rasterSegment(blocked, w.a, w.b, 1);
  return { cell: floor.cell, origin: { ...floor.origin }, w: floor.w, h: floor.h, bits: gridToBits(blocked) };
}

const NO_GO_BUFFER: Partial<Record<ObjectKind, number>> = { stove: 1.0, fireplace: 1.0, stairs: 0.5 };

export function defaultNoGo(objects: HouseObject[]): NoGoZone[] {
  const out: NoGoZone[] = [];
  for (const o of objects) {
    const pad = NO_GO_BUFFER[o.kind];
    if (pad == null) continue;
    out.push({
      outline: rectCorners(o.center, o.size.w, o.size.d, o.yaw, pad).map((p) => ({ x: round2(p.x), y: round2(p.y) })),
      reason: o.kind === 'stairs' ? 'stairs' : o.kind === 'fireplace' ? 'fireplace' : 'stove',
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The whole pipeline
// ---------------------------------------------------------------------------

export type UnderstandOptions = { id?: string; name?: string; platform?: string; now?: number };

/**
 * Planes + detections (room frame) → HouseMap. If no floor was found at all, a 4 × 4 m
 * square around the card is assumed so the raid can still be played (manual capture).
 */
export function understandHouse(planes: PlaneObservation[], detections: ObjectDetection[], opts: UnderstandOptions = {}): HouseMap {
  let merged = mergePlanes(planes);
  let capture: HouseMap['capture'] = 'standard';
  if (merged.floorArea < 1) {
    const sq = [
      { x: -2, y: -2, h: 0 },
      { x: 2, y: -2, h: 0 },
      { x: 2, y: 2, h: 0 },
      { x: -2, y: 2, h: 0 },
    ];
    merged = mergePlanes([...planes, { id: '__fallback_floor', alignment: 'horizontal', center: { x: 0, y: 0, h: 0 }, corners: sq, area: 16 }]);
    capture = 'manual';
  }
  const fused = fuseObjects(detections, merged.walls);
  const inf = inferRooms(merged.floor, merged.walls, fused);
  // Surfaces get the room they're over.
  const surfaces = merged.surfaces.map((s) => {
    const i = cellIndex(merged.floor, polygonCentroid(s.outline));
    const r = i >= 0 ? inf.cellRoom[i] : -1;
    return { ...s, roomId: r >= 0 ? `r${r}` : null };
  });
  const grid = buildGrid(merged.floor, inf.objects, merged.walls);
  const roomIndex = new Map(inf.rooms.map((r, i) => [r.id, i]));
  let roomCells = '';
  for (let i = 0; i < inf.cellRoom.length; i++) {
    const r = inf.cellRoom[i];
    const idx = r >= 0 ? roomIndex.get(`r${r}`) : undefined;
    roomCells += idx == null ? '.' : roomIndexChar(idx);
  }
  return {
    id: opts.id ?? uid('house'),
    version: 1,
    name: opts.name ?? 'Our House',
    createdAt: opts.now ?? Date.now(),
    platform: opts.platform ?? 'unknown',
    capture,
    frame: { kind: 'marker', markerId: MARKER_TARGET_ID, widthM: MARKER_WIDTH },
    floors: merged.floors,
    floorArea: Math.round(merged.floorArea * 100) / 100,
    rooms: inf.rooms,
    surfaces,
    walls: merged.walls.map((w) => ({ ...w, a: { x: round2(w.a.x), y: round2(w.a.y) }, b: { x: round2(w.b.x), y: round2(w.b.y) } })),
    objects: inf.objects,
    noGo: defaultNoGo(inf.objects),
    grid,
    roomCells,
  };
}

/** Total floor area (m²) of rooms not excluded. */
export function usableArea(map: HouseMap): number {
  return map.rooms.filter((r) => !r.excluded).reduce((s, r) => s + r.area, 0);
}

export { polygonArea };
