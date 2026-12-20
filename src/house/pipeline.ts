/**
 * Glue for screens and the lobby (pure):
 *   buildFromScan  raw AR observations + frame → HouseMap
 *   planForRaid    HouseMap + raid seed/players → ExternalLayout
 *   packHouse / unpackHouse  compact JSON for the lobby `house` message (RLE grids)
 */
import type { ExternalLayout } from '../game/layout';
import { hashSeed } from '../game/rng';
import { RoomFrame } from './frame';
import { rle, unrle } from './geom';
import { RawDetection, RawPlaneAnchor, detectionToRoom, planeToRoom } from './observe';
import { planHouseRaid } from './planner';
import type { HouseMap, PlaneObservation } from './types';
import { understandHouse } from './understand';

export function observationsFromScan(frame: RoomFrame, planes: RawPlaneAnchor[], detections: RawDetection[]) {
  const obs = planes.map((p) => planeToRoom(frame, p)).filter((p): p is PlaneObservation => !!p);
  const dets = detections.map((d) => detectionToRoom(frame, d));
  return { planes: obs, detections: dets };
}

export function buildFromScan(
  frame: RoomFrame,
  planes: RawPlaneAnchor[],
  detections: RawDetection[],
  opts: { name?: string; platform?: string; now?: number; id?: string } = {},
): HouseMap {
  const o = observationsFromScan(frame, planes, detections);
  return understandHouse(o.planes, o.detections, opts);
}

/** Seed for a house raid: the raid's seed if it has one, else stable per house. */
export function houseSeed(map: HouseMap, raidSeed?: number): number {
  return raidSeed != null ? raidSeed >>> 0 : hashSeed(map.id);
}

export function planForRaid(map: HouseMap, opts: { seed?: number; players: number; chests?: number }): ExternalLayout {
  return planHouseRaid(map, { seed: houseSeed(map, opts.seed), players: opts.players, chests: opts.chests });
}

// ---------------------------------------------------------------------------
// Network packing
// ---------------------------------------------------------------------------

export type PackedHouse = Omit<HouseMap, 'grid' | 'roomCells'> & {
  grid: Omit<HouseMap['grid'], 'bits'> & { rle: string };
  roomCellsRle: string;
};

export function packHouse(map: HouseMap): PackedHouse {
  const { grid, roomCells, ...rest } = map;
  const { bits, ...g } = grid;
  return { ...rest, grid: { ...g, rle: rle(bits) }, roomCellsRle: rle(roomCells) };
}

export function unpackHouse(p: PackedHouse): HouseMap {
  const { grid, roomCellsRle, ...rest } = p;
  const { rle: r, ...g } = grid;
  return { ...rest, grid: { ...g, bits: unrle(r) }, roomCells: unrle(roomCellsRle) };
}

/** Layouts carry a grid too; pack it the same way for the wire. */
export function packLayout(l: ExternalLayout): Omit<ExternalLayout, 'grid'> & { gridRle?: Omit<NonNullable<ExternalLayout['grid']>, 'bits'> & { rle: string } } {
  const { grid, ...rest } = l;
  if (!grid) return rest;
  const { bits, ...g } = grid;
  return { ...rest, gridRle: { ...g, rle: rle(bits) } };
}

export function unpackLayout(p: ReturnType<typeof packLayout>): ExternalLayout {
  const { gridRle, ...rest } = p;
  if (!gridRle) return rest as ExternalLayout;
  const { rle: r, ...g } = gridRle;
  return { ...(rest as ExternalLayout), grid: { ...g, bits: unrle(r) } };
}
