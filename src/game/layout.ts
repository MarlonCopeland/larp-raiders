/**
 * A map layout supplied from outside the GPS generator — used by House Raid,
 * where src/house/ scans a home and plans where everything goes. Positions are
 * room-frame meters (x = right, y = "z" on the floor), the same Vec2 the
 * simulation already uses, so raid.ts needs no other coordinate changes.
 */
import type { Vec2 } from './geo';

export type LayoutChestSpot = {
  pos: Vec2;
  /** 0 outskirts … 2 core; drives loot quality like GPS zones. */
  zone: number;
  /** 0–1: how hidden the spot is (under/behind furniture = higher). */
  hidden: number;
  /** Human-readable: "beside the dresser in Max's room". */
  reason: string;
  /** Height of the surface the cache sits on (0 = floor). */
  height: number;
};

/** Walkable occupancy grid; bits[i] === '1' means blocked. Row-major from origin. */
export type WalkGrid = { cell: number; origin: Vec2; w: number; h: number; bits: string };

export type ExternalLayout = {
  kind: 'house';
  name: string;
  /** Radius of a circle (around 0,0) that contains the whole play space. */
  radius: number;
  chestSpots: LayoutChestSpot[];
  camps: { ember: Vec2; tide: Vec2 };
  beacon: Vec2;
  botSpawns: Vec2[];
  /** Points on walls where enemies can emerge; normal points into the room. */
  wallSpawns: { pos: Vec2; normal: Vec2 }[];
  /** Open floor where things can burst out of the ground. */
  groundSpawns: Vec2[];
  /** Where a boss arena can go (largest open area). */
  arena: { center: Vec2; radius: number };
  grid?: WalkGrid;
};

/** Is a point walkable on the grid? (Outside the grid = not walkable.) */
export function walkable(grid: WalkGrid | undefined, p: Vec2): boolean {
  if (!grid) return true;
  const gx = Math.floor((p.x - grid.origin.x) / grid.cell);
  const gy = Math.floor((p.y - grid.origin.y) / grid.cell);
  if (gx < 0 || gy < 0 || gx >= grid.w || gy >= grid.h) return false;
  return grid.bits[gy * grid.w + gx] !== '1';
}
