/**
 * House Raid placement planner (HOUSE-RAID-SPEC §6). Pure and deterministic:
 * the same HouseMap + seed always gives the same ExternalLayout on every phone.
 *
 *   planHouseRaid(map, { seed, players, chests? }) → ExternalLayout (kind 'house')
 */
import type { Vec2 } from '../game/geo';
import type { ExternalLayout, LayoutChestSpot, WalkGrid } from '../game/layout';
import { createRng, Rng } from '../game/rng';
import { cellCenter, cellIndex, distanceField, fromLocal, gridBlocked, pointInPolygon } from './geom';
import { HouseMap, HouseObject, HouseRoom, ObjectKind, ROOM_LABEL, roomIndexFromChar } from './types';
import { usableArea } from './understand';

export type PlanOptions = {
  seed: number;
  players: number;
  /** Override the number of caches (default: from floor area and players). */
  chests?: number;
};

export const MIN_SPACING = 1.5;
export const MAX_SURFACE_HEIGHT = 1.2;
export const WALL_CLEARANCE = 0.3;
export const DOOR_CLEARANCE = 0.6;
export const CAMP_KEEPOUT = 1.2;
export const SPAWN_KEEPOUT = 2.0;
/** A removed cache spot blocks auto caches within this distance (m). */
export const REMOVED_RADIUS = 0.6;

/** Caches for a house: about one per 8 m² of playable floor plus one per two players, 4–20. */
export function houseChestCount(area: number, players: number): number {
  return Math.max(4, Math.min(20, Math.round(2 + area / 8 + players / 2)));
}

type Candidate = {
  pos: Vec2;
  hidden: number;
  reason: string;
  height: number;
  room: number;
  /** Object it belongs to (one cache per object). */
  objectId?: string;
  /** Under furniture: the cell is blocked by the footprint on purpose. */
  under?: boolean;
};

/** Context: per-cell lookups precomputed once. */
type Ctx = {
  map: HouseMap;
  grid: WalkGrid;
  n: number;
  roomOf: Int16Array; // -1 = not floor
  allowed: Uint8Array; // floor, room not excluded, not no-go
  walkable: Uint8Array; // allowed && not blocked
  clearance: Float32Array; // m to nearest blocked cell (furniture/wall/off-floor)
  wallClear: Float32Array; // m to nearest off-floor/wall cell (ignores furniture)
  doorClear: Float32Array; // m to nearest room-boundary cell
};

function roomRef(room: HouseRoom | undefined): string {
  if (!room) return 'the house';
  const isDefault = room.label === ROOM_LABEL[room.kind] || room.label.startsWith(`${ROOM_LABEL[room.kind]} `);
  return isDefault ? `the ${room.label.toLowerCase()}` : room.label;
}

function buildCtx(map: HouseMap): Ctx {
  const g = map.grid;
  const n = g.w * g.h;
  const roomOf = new Int16Array(n);
  const allowed = new Uint8Array(n);
  const walkable = new Uint8Array(n);
  const offFloor = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = roomIndexFromChar(map.roomCells[i] ?? '.');
    roomOf[i] = r;
    if (r < 0) {
      offFloor[i] = 1;
      continue;
    }
    const room = map.rooms[r];
    if (!room || room.excluded) continue;
    const c = cellCenter(g, i);
    if (map.noGo.some((z) => pointInPolygon(c, z.outline))) continue;
    allowed[i] = 1;
    if (!gridBlocked(g, i)) walkable[i] = 1;
  }
  // Wall cells: blocked cells that are floor but not inside any furniture footprint are walls.
  for (const w of map.walls) {
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const steps = Math.max(1, Math.ceil(len / (g.cell * 0.4)));
    for (let s = 0; s <= steps; s++) {
      const i = cellIndex(g, { x: w.a.x + ((w.b.x - w.a.x) * s) / steps, y: w.a.y + ((w.b.y - w.a.y) * s) / steps });
      if (i >= 0) offFloor[i] = 1;
    }
  }
  const boundary = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (roomOf[i] < 0) continue;
    const x = i % g.w;
    const y = Math.floor(i / g.w);
    for (const k of [x > 0 ? i - 1 : -1, x < g.w - 1 ? i + 1 : -1, y > 0 ? i - g.w : -1, y < g.h - 1 ? i + g.w : -1])
      if (k >= 0 && roomOf[k] >= 0 && roomOf[k] !== roomOf[i]) boundary[i] = 1;
  }
  const clearance = distanceField(g.w, g.h, g.cell, (i) => !walkable[i]);
  const wallClear = distanceField(g.w, g.h, g.cell, (i) => offFloor[i] === 1);
  const hasBoundary = boundary.some((b) => b === 1);
  const doorClear = hasBoundary ? distanceField(g.w, g.h, g.cell, (i) => boundary[i] === 1) : new Float32Array(n).fill(99);
  return { map, grid: g, n, roomOf, allowed, walkable, clearance, wallClear, doorClear };
}

const at = (ctx: Ctx, p: Vec2) => cellIndex(ctx.grid, p);

const inNoGo = (map: HouseMap, p: Vec2) => map.noGo.some((z) => pointInPolygon(p, z.outline));

function okOpen(ctx: Ctx, p: Vec2): boolean {
  const i = at(ctx, p);
  return i >= 0 && ctx.walkable[i] === 1 && ctx.wallClear[i] >= WALL_CLEARANCE - 1e-6 && ctx.doorClear[i] >= DOOR_CLEARANCE - 1e-6;
}

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------

const NO_CACHE_NEAR = new Set<ObjectKind>(['stove', 'fireplace', 'stairs', 'toilet', 'tub']);
const UNDER_KINDS = new Set<ObjectKind>(['table', 'desk', 'bed']);
const ON_KINDS = new Set<ObjectKind>(['table', 'desk', 'dresser', 'bed', 'sofa', 'chair']);
const BEHIND_KINDS = new Set<ObjectKind>(['sofa', 'chair', 'bed', 'desk']);

function generateCandidates(ctx: Ctx, rng: Rng): Candidate[] {
  const { map } = ctx;
  const out: Candidate[] = [];
  const roomOfPoint = (p: Vec2) => {
    const i = at(ctx, p);
    return i >= 0 ? ctx.roomOf[i] : -1;
  };

  for (const o of map.objects) {
    if (NO_CACHE_NEAR.has(o.kind)) continue;
    const rIdx = map.rooms.findIndex((r) => r.id === o.roomId);
    const room = map.rooms[rIdx];
    if (!room || room.excluded) continue;
    const where = roomRef(room);
    const label = o.label;

    // Beside: 0.3–0.6 m outside each side (0.45 m), and along long sides.
    const sides: { lx: number; ly: number; away: Vec2 }[] = [];
    const off = 0.45;
    for (const s of [-1, 1]) {
      sides.push({ lx: s * (o.size.w / 2 + off), ly: 0, away: { x: s, y: 0 } });
      sides.push({ lx: 0, ly: s * (o.size.d / 2 + off), away: { x: 0, y: s } });
      if (o.size.w >= 1.4)
        for (const t of [-0.3, 0.3]) sides.push({ lx: t * o.size.w, ly: s * (o.size.d / 2 + off), away: { x: 0, y: s } });
    }
    for (const s of sides) {
      const p = fromLocal(o.center, o.yaw, s.lx, s.ly);
      if (roomOfPoint(p) < 0) continue;
      // "Behind": the side facing away from the room centre.
      const dirWorld = fromLocal({ x: 0, y: 0 }, o.yaw, s.away.x, s.away.y);
      const toCenter = { x: room.centroid.x - o.center.x, y: room.centroid.y - o.center.y };
      const behind = BEHIND_KINDS.has(o.kind) && dirWorld.x * toCenter.x + dirWorld.y * toCenter.y < 0;
      out.push({
        pos: p,
        hidden: behind ? 0.6 : 0.35,
        reason: behind ? `behind the ${label} in ${where}` : `beside the ${label} in ${where}`,
        height: 0,
        room: rIdx,
        objectId: o.id,
      });
    }

    // Under: big tables / desks / beds.
    if (UNDER_KINDS.has(o.kind) && o.size.w * o.size.d >= 0.7) {
      out.push({ pos: { ...o.center }, hidden: 0.9, reason: `under the ${label} in ${where}`, height: 0, room: rIdx, objectId: o.id, under: true });
    }
    // On: low surfaces only (≤ 1.2 m).
    if (ON_KINDS.has(o.kind) && o.size.h <= MAX_SURFACE_HEIGHT) {
      const p = fromLocal(o.center, o.yaw, (rng.next() - 0.5) * o.size.w * 0.4, 0);
      out.push({ pos: p, hidden: 0.15, reason: `on the ${label} in ${where}`, height: o.size.h, room: rIdx, objectId: o.id, under: true });
    }
  }

  // Raised surfaces seen as planes but not matched to a detected object.
  for (const s of map.surfaces) {
    if (s.height > MAX_SURFACE_HEIGHT || s.kind === 'shelf') continue;
    const c = s.outline.reduce((a, p) => ({ x: a.x + p.x / s.outline.length, y: a.y + p.y / s.outline.length }), { x: 0, y: 0 });
    if (map.objects.some((o) => Math.hypot(o.center.x - c.x, o.center.y - c.y) < 0.8)) continue;
    const r = roomOfPoint(c);
    if (r < 0) continue;
    const name = s.kind === 'seat' ? 'seat' : s.kind === 'bed' ? 'bed' : 'table top';
    out.push({ pos: c, hidden: 0.15, reason: `on the ${name} in ${roomRef(map.rooms[r])}`, height: s.height, room: r, under: true });
  }

  // Room corners: outline vertices pulled ~0.75 m toward the centroid (≈0.5 m off each wall).
  map.rooms.forEach((room, rIdx) => {
    if (room.excluded) return;
    for (const v of room.floor) {
      const dx = room.centroid.x - v.x;
      const dy = room.centroid.y - v.y;
      const d = Math.hypot(dx, dy) || 1;
      for (const k of [0.75, 1.0]) {
        const p = { x: v.x + (dx / d) * k, y: v.y + (dy / d) * k };
        if (roomOfPoint(p) !== rIdx) continue;
        out.push({ pos: p, hidden: 0.45, reason: `in a corner of ${roomRef(room)}`, height: 0, room: rIdx });
        break;
      }
    }
  });

  // Open floor (fallback / filler).
  const open: number[] = [];
  for (let i = 0; i < ctx.n; i++) if (ctx.walkable[i] && ctx.clearance[i] >= 0.5) open.push(i);
  shuffle(open, rng);
  for (const i of open.slice(0, 60)) {
    const r = ctx.roomOf[i];
    out.push({ pos: cellCenter(ctx.grid, i), hidden: 0.1, reason: `out in the open in ${roomRef(map.rooms[r])}`, height: 0, room: r });
  }

  // Filter.
  return out.filter((c) => {
    const i = at(ctx, c.pos);
    if (i < 0 || !ctx.allowed[i]) return false;
    if (ctx.roomOf[i] !== c.room && !c.under) c.room = ctx.roomOf[i];
    if (c.under) return ctx.wallClear[i] >= 0 && ctx.doorClear[i] >= DOOR_CLEARANCE - 1e-6;
    return okOpen(ctx, c.pos);
  });
}

function shuffle<T>(a: T[], rng: Rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

const d2 = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------------------------------------------------------------------------
// Camps / beacon / arena
// ---------------------------------------------------------------------------

function bestCellPerRoom(ctx: Ctx): Map<number, number> {
  const best = new Map<number, number>();
  for (let i = 0; i < ctx.n; i++) {
    if (!ctx.walkable[i]) continue;
    const r = ctx.roomOf[i];
    const b = best.get(r);
    if (b == null || ctx.clearance[i] > ctx.clearance[b] + 1e-6) best.set(r, i);
  }
  return best;
}

function pickCamps(ctx: Ctx): { ember: Vec2; tide: Vec2 } {
  const per = bestCellPerRoom(ctx);
  const rooms = [...per.keys()].sort((a, b) => a - b);
  let pair: [number, number] | null = null;
  if (rooms.length >= 2) {
    let bd = -1;
    for (let i = 0; i < rooms.length; i++)
      for (let j = i + 1; j < rooms.length; j++) {
        const a = per.get(rooms[i])!;
        const b = per.get(rooms[j])!;
        // Prefer far apart, but a camp needs room to stand (clearance).
        const score = d2(cellCenter(ctx.grid, a), cellCenter(ctx.grid, b)) + 2 * Math.min(ctx.clearance[a], ctx.clearance[b], 0.6);
        if (score > bd) (bd = score), (pair = [a, b]);
      }
  } else {
    // One room: the two roomiest cells as far apart as possible.
    const cells: number[] = [];
    for (let i = 0; i < ctx.n; i++) if (ctx.walkable[i]) cells.push(i);
    const maxC = cells.reduce((m, i) => Math.max(m, ctx.clearance[i]), 0);
    let roomy = cells.filter((i) => ctx.clearance[i] >= Math.min(0.5, maxC * 0.6));
    if (roomy.length < 2) roomy = cells;
    const stride = Math.max(1, Math.floor(roomy.length / 300));
    const sample = roomy.filter((_, k) => k % stride === 0);
    let bd = -1;
    for (let i = 0; i < sample.length; i++)
      for (let j = i + 1; j < sample.length; j++) {
        const d = d2(cellCenter(ctx.grid, sample[i]), cellCenter(ctx.grid, sample[j]));
        if (d > bd) (bd = d), (pair = [sample[i], sample[j]]);
      }
  }
  if (!pair) return { ember: { x: -1, y: 0 }, tide: { x: 1, y: 0 } };
  return { ember: cellCenter(ctx.grid, pair[0]), tide: cellCenter(ctx.grid, pair[1]) };
}

function pickBeacon(ctx: Ctx, camps: { ember: Vec2; tide: Vec2 }): Vec2 {
  let best = -1;
  let bs = -Infinity;
  for (let i = 0; i < ctx.n; i++) {
    if (!ctx.walkable[i]) continue;
    const p = cellCenter(ctx.grid, i);
    const de = d2(p, camps.ember);
    const dt = d2(p, camps.tide);
    const s = ctx.clearance[i] - 0.25 * Math.abs(de - dt) - (Math.min(de, dt) < SPAWN_KEEPOUT ? 5 : 0);
    if (s > bs) (bs = s), (best = i);
  }
  return best >= 0 ? cellCenter(ctx.grid, best) : { x: 0, y: 0 };
}

function pickArena(ctx: Ctx): { center: Vec2; radius: number } {
  let best = -1;
  for (let i = 0; i < ctx.n; i++) if (ctx.walkable[i] && (best < 0 || ctx.clearance[i] > ctx.clearance[best] + 1e-6)) best = i;
  if (best < 0) return { center: { x: 0, y: 0 }, radius: 1 };
  return { center: cellCenter(ctx.grid, best), radius: Math.max(0.5, Math.round((ctx.clearance[best] + ctx.grid.cell / 2) * 100) / 100) };
}

// ---------------------------------------------------------------------------
// Spawns
// ---------------------------------------------------------------------------

function spacedPick(cands: Vec2[], count: number, spacing: number, avoid: Vec2[], keepout: number): Vec2[] {
  const out: Vec2[] = [];
  for (const p of cands) {
    if (out.length >= count) break;
    if (avoid.some((a) => d2(a, p) < keepout)) continue;
    if (out.some((q) => d2(q, p) < spacing)) continue;
    out.push(p);
  }
  return out;
}

function wallSpawns(ctx: Ctx, rng: Rng, avoid: Vec2[]): { pos: Vec2; normal: Vec2 }[] {
  // Real walls from the scan first…
  const scanned: { pos: Vec2; normal: Vec2 }[] = [];
  for (const w of ctx.map.walls) {
    const len = d2(w.a, w.b);
    for (let t = 0.25; t < len; t += 0.5) {
      const pos = { x: w.a.x + ((w.b.x - w.a.x) * t) / len, y: w.a.y + ((w.b.y - w.a.y) * t) / len };
      const i = at(ctx, { x: pos.x + w.normal.x * 0.4, y: pos.y + w.normal.y * 0.4 });
      if (i >= 0 && ctx.walkable[i]) scanned.push({ pos, normal: { ...w.normal } });
    }
  }
  // …then the edge of the scanned floor (usually a wall or furniture line).
  const edge: { pos: Vec2; normal: Vec2 }[] = [];
  const g = ctx.grid;
  const offAt = (gx: number, gy: number) => gx < 0 || gy < 0 || gx >= g.w || gy >= g.h || ctx.roomOf[gy * g.w + gx] < 0;
  for (let i = 0; i < ctx.n; i++) {
    if (!ctx.walkable[i]) continue;
    const x = i % g.w;
    const y = Math.floor(i / g.w);
    let nx = 0;
    let ny = 0;
    if (offAt(x - 1, y)) nx += 1;
    if (offAt(x + 1, y)) nx -= 1;
    if (offAt(x, y - 1)) ny += 1;
    if (offAt(x, y + 1)) ny -= 1;
    const l = Math.hypot(nx, ny);
    if (l === 0) continue;
    const c = cellCenter(g, i);
    const normal = { x: nx / l, y: ny / l };
    edge.push({ pos: { x: c.x - normal.x * (g.cell / 2), y: c.y - normal.y * (g.cell / 2) }, normal });
  }
  shuffle(scanned, rng);
  shuffle(edge, rng);
  const out: { pos: Vec2; normal: Vec2 }[] = [];
  for (const c of [...scanned, ...edge]) {
    if (out.length >= 12) break;
    if (avoid.some((a) => d2(a, c.pos) < SPAWN_KEEPOUT)) continue;
    if (inNoGo(ctx.map, c.pos)) continue;
    if (out.some((q) => d2(q.pos, c.pos) < 2)) continue;
    out.push({ pos: round(c.pos), normal: { x: round3(c.normal.x), y: round3(c.normal.y) } });
  }
  return out;
}

const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const round = (p: Vec2): Vec2 => ({ x: Math.round(p.x * 100) / 100 + 0, y: Math.round(p.y * 100) / 100 + 0 });

// ---------------------------------------------------------------------------
// planHouseRaid
// ---------------------------------------------------------------------------

export function planHouseRaid(map: HouseMap, opts: PlanOptions): ExternalLayout {
  const rng = createRng(opts.seed ^ 0x5eed_4a11);
  const ctx = buildCtx(map);
  const camps = pickCamps(ctx);
  const beacon = pickBeacon(ctx, camps);
  const arena = pickArena(ctx);
  const campList = [camps.ember, camps.tide];

  // ---- Caches ----
  // Host-placed caches come first and always count (if they're on playable floor).
  const manual: Candidate[] = [];
  for (const p of map.manualCaches ?? []) {
    const i = at(ctx, p);
    if (i < 0 || !ctx.allowed[i] || inNoGo(map, p) || manual.some((m) => d2(m.pos, p) < 0.25)) continue;
    const r = ctx.roomOf[i];
    manual.push({ pos: { ...p }, hidden: 0.5, reason: `placed by the host in ${roomRef(map.rooms[r])}`, height: 0, room: r });
  }
  const removed = map.removedCaches ?? [];
  const want = Math.max(manual.length, opts.chests ?? houseChestCount(usableArea(map), opts.players));
  const cands = generateCandidates(ctx, rng)
    .filter((c) => !campList.some((p) => d2(p, c.pos) < CAMP_KEEPOUT) && d2(beacon, c.pos) >= 1)
    .filter((c) => !removed.some((p) => d2(p, c.pos) < REMOVED_RADIUS) && !inNoGo(map, c.pos))
    .map((c) => ({ c, score: c.hidden * 0.6 + rng.next() * 0.4 }));
  cands.sort((a, b) => b.score - a.score);

  const picked: Candidate[] = [...manual];
  const usedObjects = new Set<string>();
  const tryPick = (c: Candidate, spacing: number) => {
    if (c.objectId && usedObjects.has(c.objectId)) return false;
    if (picked.some((p) => d2(p.pos, c.pos) < spacing)) return false;
    picked.push(c);
    if (c.objectId) usedObjects.add(c.objectId);
    return true;
  };

  // Round-robin over rooms, weighted by area (quota), so every room gets something.
  const roomIdx = [...new Set(cands.map((x) => x.c.room))].sort((a, b) => a - b);
  const totalArea = roomIdx.reduce((s, r) => s + (map.rooms[r]?.area ?? 0), 0) || 1;
  const quota = new Map<number, number>();
  for (const r of roomIdx) quota.set(r, Math.max(1, Math.floor((want * (map.rooms[r]?.area ?? 0)) / totalArea)));
  for (const r of roomIdx) {
    let q = quota.get(r)!;
    for (const { c } of cands) {
      if (q <= 0 || picked.length >= want) break;
      if (c.room === r && tryPick(c, MIN_SPACING)) q--;
    }
  }
  for (const spacing of [MIN_SPACING, 1.0]) {
    // Only squeeze closer than 1.5 m when a tiny space can't fit a playable minimum.
    if (spacing < MIN_SPACING && picked.length >= Math.min(want, 4)) break;
    for (const { c } of cands) {
      if (picked.length >= want) break;
      tryPick(c, spacing);
    }
  }

  const chestSpots: LayoutChestSpot[] = picked.map((c) => ({
    pos: round(c.pos),
    zone: c.hidden >= 0.7 ? 2 : c.hidden >= 0.35 ? 1 : 0,
    hidden: Math.round(c.hidden * 100) / 100,
    reason: c.reason,
    height: Math.round(c.height * 100) / 100,
  }));
  // The best-hidden spot is always a core (zone 2) spot so there's a prize to hunt.
  if (chestSpots.length && !chestSpots.some((s) => s.zone === 2)) {
    let bi = 0;
    chestSpots.forEach((s, i) => {
      if (s.hidden > chestSpots[bi].hidden) bi = i;
    });
    chestSpots[bi] = { ...chestSpots[bi], zone: 2 };
  }

  // ---- Spawns ----
  const openCells: Vec2[] = [];
  const roomyCells: Vec2[] = [];
  for (let i = 0; i < ctx.n; i++) {
    if (!ctx.walkable[i]) continue;
    if (ctx.clearance[i] >= 0.35) openCells.push(cellCenter(ctx.grid, i));
    if (ctx.clearance[i] >= 0.5) roomyCells.push(cellCenter(ctx.grid, i));
  }
  shuffle(openCells, rng);
  shuffle(roomyCells, rng);
  const playableRooms = map.rooms.filter((r) => !r.excluded).length;
  const botSpawns = spacedPick(openCells, Math.max(3, Math.min(10, playableRooms * 2)), 2, campList, 2.5).map(round);
  const groundSpawns = spacedPick(roomyCells.length ? roomyCells : openCells, 10, 1.5, campList, SPAWN_KEEPOUT).map(round);
  const walls = wallSpawns(ctx, rng, campList);

  // ---- Bounds & grid ----
  let radius = 1;
  for (let i = 0; i < ctx.n; i++) {
    if (ctx.roomOf[i] < 0) continue;
    const c = cellCenter(ctx.grid, i);
    radius = Math.max(radius, Math.hypot(Math.abs(c.x) + ctx.grid.cell / 2, Math.abs(c.y) + ctx.grid.cell / 2));
  }
  let bits = '';
  for (let i = 0; i < ctx.n; i++) bits += ctx.walkable[i] ? '0' : '1';

  return {
    kind: 'house',
    name: map.name,
    radius: Math.ceil((radius + 0.5) * 10) / 10,
    chestSpots,
    camps: { ember: round(camps.ember), tide: round(camps.tide) },
    beacon: round(beacon),
    botSpawns,
    wallSpawns: walls,
    groundSpawns,
    arena: { center: round(arena.center), radius: arena.radius },
    grid: { cell: ctx.grid.cell, origin: { ...ctx.grid.origin }, w: ctx.grid.w, h: ctx.grid.h, bits },
  };
}

/** For the review screen: which room a layout point is in. */
export function roomAt(map: HouseMap, p: Vec2): HouseRoom | null {
  const i = cellIndex(map.grid, p);
  if (i < 0) return null;
  const r = roomIndexFromChar(map.roomCells[i] ?? '.');
  return r >= 0 ? map.rooms[r] ?? null : null;
}

/** Nearest object to a point (for review tooltips). */
export function nearestObject(map: HouseMap, p: Vec2): HouseObject | null {
  let best: HouseObject | null = null;
  let bd = Infinity;
  for (const o of map.objects) {
    const d = d2(o.center, p);
    if (d < bd) (bd = d), (best = o);
  }
  return best;
}

