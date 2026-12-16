/**
 * Ties GPS (meters on the map plane) to the AR session's coordinate space.
 *
 * At anchor time we remember where the player was on the map (enu0), where the AR camera
 * was (cam0), and how AR "forward" relates to compass north (yawOffset). Then any map
 * point can be placed in AR, and AR odometry tells us where the player *should* be on the
 * map. If that drifts too far from GPS, we re-anchor.
 */
import { Vec2, add, arToEnu, arYawDeg, dist, enuToAr } from '../game/geo';

export type Vec3 = [number, number, number];
export type Anchor = { enu0: Vec2; cam0: Vec3; yawOffset: number; at: number };

/** Chests sit this far below the phone (a kid holding a phone at chest height). */
export const GROUND_OFFSET = 1.2;
export const REANCHOR_DRIFT = 5; // meters
export const REANCHOR_MIN_ACCURACY = 10; // only trust GPS this good for re-anchoring

export function makeAnchor(enu: Vec2, cam: Vec3, camForward: Vec3, compassHeading: number, headingAligned: boolean, now: number): Anchor {
  // iOS GravityAndHeading: AR -Z is already true north.
  const yawOffset = headingAligned ? 0 : compassHeading - arYawDeg(camForward);
  return { enu0: { ...enu }, cam0: [...cam] as Vec3, yawOffset, at: now };
}

export function toAr(anchor: Anchor, enu: Vec2, height = 0): Vec3 {
  const rel = enuToAr(enu.x - anchor.enu0.x, enu.y - anchor.enu0.y, anchor.yawOffset);
  return [anchor.cam0[0] + rel.x, anchor.cam0[1] - GROUND_OFFSET + height, anchor.cam0[2] + rel.z];
}

export function predictedEnu(anchor: Anchor, cam: Vec3): Vec2 {
  return add(anchor.enu0, arToEnu(cam[0] - anchor.cam0[0], cam[2] - anchor.cam0[2], anchor.yawOffset));
}

export function shouldReanchor(anchor: Anchor, cam: Vec3, gpsEnu: Vec2, accuracy: number | null): boolean {
  if (accuracy == null || accuracy > REANCHOR_MIN_ACCURACY) return false;
  return dist(predictedEnu(anchor, cam), gpsEnu) > REANCHOR_DRIFT;
}
