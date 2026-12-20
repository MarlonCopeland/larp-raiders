/**
 * The ROOM FRAME: the shared coordinate system of a House Raid, defined by the
 * printed Home Base card lying flat on the floor.
 *
 *   origin  = centre of the card (so the floor is at height 0)
 *   room +X = the card's right edge direction
 *   room +Z = the card's "down" edge direction (toward the "THIS SIDE UP" text)
 *   room +Y = up (gravity; both ARKit and ARCore keep world +Y up)
 *
 * The 2D game map (Vec2) uses x = room X and y = room Z, so `raid.ts` keeps
 * working unchanged. Heights above the floor are called `h`.
 *
 * Only the card's YAW is used: tilt from a slightly-off detection would make
 * the whole house tip, and the card lies on the floor anyway.
 *
 * In AR world space (Viro: +X right, +Y up, -Z forward at session start) the frame is
 *   roomToAr(p, h) = origin + p.x * X̂ + p.y * Ẑ + h * Ŷ
 * where X̂ = (cos ψ, 0, -sin ψ), Ẑ = (sin ψ, 0, cos ψ) and ψ = yawDeg
 * (i.e. the same rotation Viro applies for `rotation={[0, ψ, 0]}`).
 */
import type { Vec2 } from '../game/geo';

export type Vec3 = [number, number, number];

export type RoomFrame = {
  /** AR-world position of the card's centre. */
  origin: Vec3;
  /** Rotation about AR +Y (degrees) that takes AR axes to room axes. */
  yawDeg: number;
  /** How many card sightings were averaged. */
  samples: number;
  /** When the card was last seen (ms). */
  at: number;
};

/** A point in room-frame meters: x/y on the floor plane (y = room Z), h = height above the floor. */
export type RoomPoint = { x: number; y: number; h: number };

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
export const wrapDeg = (d: number) => ((d % 360) + 360) % 360;
/** Signed smallest difference a - b in (-180, 180]. */
export function yawDiff(a: number, b: number): number {
  let d = ((a - b) % 360 + 540) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * 3×3 rotation matrix (row-major) for Viro Euler angles in degrees.
 * Viro (ViroCore's VROQuaternion::fromAngles, from jMonkeyEngine) applies X, then Z, then Y:
 * R = Ry · Rz · Rx. For the yaw-only poses we rely on, every Euler order gives the same answer.
 */
export function eulerToMatrix(rotDeg: Vec3): number[] {
  const [ax, ay, az] = rotDeg.map((d) => d * RAD);
  const cx = Math.cos(ax), sx = Math.sin(ax);
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const cz = Math.cos(az), sz = Math.sin(az);
  const Rx = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const Rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return mul3(Ry, mul3(Rz, Rx));
}

function mul3(a: number[], b: number[]): number[] {
  const r = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}

export function rotate(m: number[], v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

/** Transform a point from an anchor's local space to AR world space. */
export function localToWorld(position: Vec3, rotationDeg: Vec3, local: Vec3): Vec3 {
  const r = rotate(eulerToMatrix(rotationDeg), local);
  return [position[0] + r[0], position[1] + r[1], position[2] + r[2]];
}

/**
 * Yaw of a marker anchor lying on the floor, from its Euler rotation. Uses the card's
 * local +X (its right edge), which stays horizontal whichever local axis the platform
 * uses as the image normal. Returns null if the card isn't lying flat (> ~25° tilt).
 */
export function markerYawDeg(rotationDeg: Vec3): number | null {
  const m = eulerToMatrix(rotationDeg);
  const xw = rotate(m, [1, 0, 0]);
  const yw = rotate(m, [0, 1, 0]);
  const zw = rotate(m, [0, 0, 1]);
  if (Math.abs(xw[1]) > 0.42) return null; // right edge tilted: not flat on the floor
  // The image normal (whichever local axis) must be close to vertical.
  if (Math.max(Math.abs(yw[1]), Math.abs(zw[1])) < 0.9) return null;
  return wrapDeg(Math.atan2(-xw[2], xw[0]) * DEG);
}

export function frameFromPose(position: Vec3, rotationDeg: Vec3, at = Date.now()): RoomFrame | null {
  const yaw = markerYawDeg(rotationDeg);
  if (yaw == null) return null;
  return { origin: [...position] as Vec3, yawDeg: yaw, samples: 1, at };
}

export function roomAxes(frame: RoomFrame): { x: Vec3; z: Vec3 } {
  const c = Math.cos(frame.yawDeg * RAD);
  const s = Math.sin(frame.yawDeg * RAD);
  return { x: [c, 0, -s], z: [s, 0, c] };
}

export function arToRoom(frame: RoomFrame, p: Vec3): RoomPoint {
  const { x, z } = roomAxes(frame);
  const d: Vec3 = [p[0] - frame.origin[0], p[1] - frame.origin[1], p[2] - frame.origin[2]];
  return { x: d[0] * x[0] + d[2] * x[2], y: d[0] * z[0] + d[2] * z[2], h: d[1] };
}

export function roomToAr(frame: RoomFrame, p: Vec2, height = 0): Vec3 {
  const { x, z } = roomAxes(frame);
  return [
    frame.origin[0] + p.x * x[0] + p.y * z[0],
    frame.origin[1] + height,
    frame.origin[2] + p.x * x[2] + p.y * z[2],
  ];
}

/** An AR-world direction projected onto the room floor plane (not normalized). */
export function arDirToRoom(frame: RoomFrame, dir: Vec3): Vec2 {
  const { x, z } = roomAxes(frame);
  return { x: dir[0] * x[0] + dir[2] * x[2], y: dir[0] * z[0] + dir[2] * z[2] };
}

/**
 * Compass-style heading in the room (degrees): 0 = room +y (card "down"), 90 = room +x.
 * Same convention as geo.bearingDeg, so the radar and aim code work unchanged.
 */
export function roomHeadingDeg(frame: RoomFrame, forward: Vec3): number {
  const v = arDirToRoom(frame, forward);
  if (Math.hypot(v.x, v.y) < 1e-6) return 0;
  return wrapDeg(Math.atan2(v.x, v.y) * DEG);
}

/** Viro Y rotation (degrees) for a node whose yaw *in the room* is `roomYawDeg`. */
export function roomYawToAr(frame: RoomFrame, roomYawDeg: number): number {
  return wrapDeg(frame.yawDeg + roomYawDeg);
}

// ---------------------------------------------------------------------------
// Smoothing multiple card sightings
// ---------------------------------------------------------------------------

export type Sighting = { position: Vec3; yawDeg: number; at: number };

/** Sightings this far apart mean the card was moved (or tracking drifted): start over. */
export const RESET_DIST = 0.25;
export const RESET_YAW = 12;
export const MAX_SIGHTINGS = 15;
export const MAX_SIGHTING_AGE_MS = 60_000;

/**
 * Add a sighting to the window. The newest sighting always wins: older ones that
 * disagree with it (card moved, drift corrected) or are stale are dropped.
 */
export function addSighting(window: Sighting[], s: Sighting): Sighting[] {
  const kept = window.filter((o) => {
    if (s.at - o.at > MAX_SIGHTING_AGE_MS) return false;
    const d = Math.hypot(o.position[0] - s.position[0], o.position[1] - s.position[1], o.position[2] - s.position[2]);
    return d <= RESET_DIST && Math.abs(yawDiff(o.yawDeg, s.yawDeg)) <= RESET_YAW;
  });
  kept.push(s);
  return kept.slice(-MAX_SIGHTINGS);
}

/** Average a window of sightings (position mean, circular yaw mean). */
export function frameFromSightings(window: Sighting[]): RoomFrame | null {
  if (window.length === 0) return null;
  let px = 0, py = 0, pz = 0, sx = 0, cx = 0;
  for (const s of window) {
    px += s.position[0];
    py += s.position[1];
    pz += s.position[2];
    sx += Math.sin(s.yawDeg * RAD);
    cx += Math.cos(s.yawDeg * RAD);
  }
  const n = window.length;
  return {
    origin: [px / n, py / n, pz / n],
    yawDeg: wrapDeg(Math.atan2(sx, cx) * DEG),
    samples: n,
    at: window[n - 1].at,
  };
}
