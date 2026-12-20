/**
 * One coordinate abstraction for the whole raid scene.
 *
 * The simulation works in map meters (Vec2: x = east / room +x, y = north / room +y).
 * Outdoors ('yard') those are tied to AR space by the GPS anchor; indoors ('house') by the
 * Home Base card's room frame. Everything in the AR scene and the effects layer goes through
 * `place()` so both map kinds render identically.
 *
 * No Viro imports here, so it can be unit-tested.
 */
import { Vec2, arToEnu, enuToAr } from '../game/geo';
import { RoomFrame, arDirToRoom, arToRoom, roomToAr } from '../house/frame';
import { Anchor, GROUND_OFFSET, Vec3, toAr } from './anchor';

export type Placement = {
  kind: 'yard' | 'house';
  /** Map point (meters) + height above the floor → AR world position. */
  place(p: Vec2, height?: number): Vec3;
  /** Map direction → AR direction on the floor plane (y = 0, same length). */
  dir(v: Vec2): Vec3;
  /** AR world position → map point (floor plane). */
  toMap(p: Vec3): Vec2;
  /** AR world direction → map direction (not normalized). */
  dirToMap(d: Vec3): Vec2;
  /** How far (map meters) entities are drawn. */
  drawDistance: number;
  /** Positions are approximate (GPS): draw markers broad. */
  approximate: boolean;
  /** Changes whenever the anchor/frame changes (React keys, memo deps). */
  version: number;
};

export const YARD_DRAW_DISTANCE = 45;
export const HOUSE_DRAW_DISTANCE = 20;

export function yardPlacement(anchor: Anchor): Placement {
  return {
    kind: 'yard',
    place: (p, height = 0) => toAr(anchor, p, height),
    dir: (v) => {
      const r = enuToAr(v.x, v.y, anchor.yawOffset);
      return [r.x, 0, r.z];
    },
    toMap: (p) => {
      const e = arToEnu(p[0] - anchor.cam0[0], p[2] - anchor.cam0[2], anchor.yawOffset);
      return { x: anchor.enu0.x + e.x, y: anchor.enu0.y + e.y };
    },
    dirToMap: (d) => arToEnu(d[0], d[2], anchor.yawOffset),
    drawDistance: YARD_DRAW_DISTANCE,
    approximate: true,
    version: anchor.at,
  };
}

export function housePlacement(frame: RoomFrame): Placement {
  return {
    kind: 'house',
    place: (p, height = 0) => roomToAr(frame, p, height),
    dir: (v) => {
      const o = roomToAr(frame, { x: 0, y: 0 }, 0);
      const t = roomToAr(frame, v, 0);
      return [t[0] - o[0], 0, t[2] - o[2]];
    },
    toMap: (p) => {
      const r = arToRoom(frame, p);
      return { x: r.x, y: r.y };
    },
    dirToMap: (d) => arDirToRoom(frame, d),
    drawDistance: HOUSE_DRAW_DISTANCE,
    approximate: false,
    version: frame.at,
  };
}

/** Viro Y rotation (degrees) that turns a node's local +Z toward AR direction d. */
export function yawToward(d: Vec3): number {
  return (Math.atan2(d[0], d[2]) * 180) / Math.PI;
}

/** Viro Y rotation that turns a node's +Z along a map direction. */
export function yawAlongMap(pl: Placement, v: Vec2): number {
  return yawToward(pl.dir(v));
}

/** Map direction for a compass bearing (0 = +y/north, 90 = +x/east). */
export function bearingVec(deg: number): Vec2 {
  const a = (deg * Math.PI) / 180;
  return { x: Math.sin(a), y: Math.cos(a) };
}

/**
 * The placement currently used by the scene (for code that runs outside React, like the
 * fire button's tracer). null until the anchor / room frame exists.
 */
let current: Placement | null = null;
export const setCurrentPlacement = (p: Placement | null) => {
  current = p;
};
export const currentPlacement = () => current;

/** Height of the phone above the floor when we have no better idea. */
export const EYE_HEIGHT = GROUND_OFFSET;
