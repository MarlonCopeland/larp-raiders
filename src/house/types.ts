/**
 * House Raid data model (HOUSE-RAID-SPEC §4, simplified). Everything is in
 * ROOM-FRAME meters (see frame.ts): x/y on the floor (y = room Z), h = height.
 */
import type { Vec2 } from '../game/geo';
import type { WalkGrid } from '../game/layout';
import type { RoomPoint } from './frame';

export type RoomKind = 'bedroom' | 'living' | 'dining' | 'kitchen' | 'bathroom' | 'hall' | 'office' | 'unknown';
export type ObjectKind =
  | 'bed'
  | 'dresser'
  | 'sofa'
  | 'table'
  | 'chair'
  | 'desk'
  | 'tv'
  | 'stove'
  | 'fridge'
  | 'toilet'
  | 'tub'
  | 'bookshelf'
  | 'fireplace'
  | 'stairs'
  | 'other';
export type SurfaceKind = 'floor' | 'table' | 'seat' | 'shelf' | 'bed';
export type NoGoReason = 'stairs' | 'stove' | 'fireplace' | 'bathroom' | 'parent' | 'user';

// ---------------------------------------------------------------------------
// Raw observations (what the scan collects, already converted to the room frame)
// ---------------------------------------------------------------------------

export type PlaneObservation = {
  id: string;
  alignment: 'horizontal' | 'vertical';
  /** ARKit classification if the platform reported one. */
  classification?: string;
  /** Plane centre. */
  center: RoomPoint;
  /** Corners of the plane rectangle (room frame, with height). */
  corners: RoomPoint[];
  /** Area in m² (width × height of the extent). */
  area: number;
};

export type ObjectDetection = {
  /** Raw detector label, e.g. "dining table". */
  label: string;
  confidence: number;
  /** Where the bbox-centre ray hit the world, room frame. */
  pos: RoomPoint;
  at: number;
};

// ---------------------------------------------------------------------------
// The HouseMap
// ---------------------------------------------------------------------------

export type HouseRoom = {
  id: string;
  kind: RoomKind;
  /** Editable: "Max's room". */
  label: string;
  /** Convex outline of the room's floor (approximate). */
  floor: Vec2[];
  /** m² of floor cells in the room. */
  area: number;
  centroid: Vec2;
  /** Parent toggled "no raiding in here" (bathrooms default to excluded). */
  excluded: boolean;
};

export type HouseSurface = { id: string; roomId: string | null; kind: SurfaceKind; outline: Vec2[]; height: number };

/** A wall as a floor segment; `normal` is a unit vector pointing into the room. */
export type HouseWall = { id: string; a: Vec2; b: Vec2; normal: Vec2 };

export type HouseObject = {
  id: string;
  roomId: string | null;
  kind: ObjectKind;
  /** Human label ("dining table", "dresser"). */
  label: string;
  /** Footprint centre on the floor. */
  center: Vec2;
  /** Footprint: w along the object's local x, d along its local y; h = top height. */
  size: { w: number; d: number; h: number };
  /** Footprint rotation in the room (degrees, counter-clockwise from +x). */
  yaw: number;
  confidence: number;
  sightings: number;
};

export type NoGoZone = { outline: Vec2[]; reason: NoGoReason };

export type HouseMap = {
  id: string;
  version: 1;
  name: string;
  createdAt: number;
  /** Platform the scan was captured on (any platform can play it). */
  platform: string;
  capture: 'standard' | 'manual';
  frame: { kind: 'marker'; markerId: string; widthM: number };
  /** Merged floor polygons (convex), room frame. */
  floors: Vec2[][];
  floorArea: number;
  rooms: HouseRoom[];
  surfaces: HouseSurface[];
  walls: HouseWall[];
  objects: HouseObject[];
  /** Default zones from the scan plus host-drawn rectangles (reason 'user'). */
  noGo: NoGoZone[];
  /** Host-placed caches (review screen): always used by the planner when on playable floor. */
  manualCaches?: Vec2[];
  /** Planner spots the host removed: no auto cache within REMOVED_RADIUS of these. */
  removedCaches?: Vec2[];
  /** 0.25 m occupancy: '1' = blocked (off-floor, wall or furniture). */
  grid: WalkGrid;
  /**
   * Same dimensions as `grid`: one char per cell, '.' = not floor, otherwise the
   * index of the room in `rooms` as a base-36 digit ('0'…'9','a'…'z').
   */
  roomCells: string;
};

export const ROOM_LABEL: Record<RoomKind, string> = {
  bedroom: 'Bedroom',
  living: 'Living room',
  dining: 'Dining room',
  kitchen: 'Kitchen',
  bathroom: 'Bathroom',
  hall: 'Hallway',
  office: 'Office',
  unknown: 'Room',
};

export const roomIndexChar = (i: number) => i.toString(36);
export const roomIndexFromChar = (c: string) => (c === '.' ? -1 : parseInt(c, 36));
