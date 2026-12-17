/**
 * The latest AR camera pose, updated every frame without React state, plus a
 * tiny per-frame callback registry driven by the scene's ViroGameLoop.
 */
import { Vec3 } from './anchor';

export const cam = {
  pos: [0, 0, 0] as Vec3,
  fwd: [0, 0, -1] as Vec3,
  up: [0, 1, 0] as Vec3,
  ready: false,
};

export function setCamera(pos: Vec3, fwd: Vec3, up: Vec3) {
  cam.pos = pos;
  cam.fwd = norm(fwd);
  cam.up = norm(up);
  cam.ready = true;
}

export const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const addScaled = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Where the weapon's muzzle is in world space (lower right of the view). */
export function muzzleWorld(): Vec3 {
  const right = norm(cross(cam.fwd, cam.up));
  let p = addScaled(cam.pos, cam.fwd, 0.45);
  p = addScaled(p, right, 0.1);
  return addScaled(p, cam.up, -0.1);
}

/** Euler rotation (degrees) that points a node's -Z axis along `dir`. */
export function lookRotation(dir: Vec3): Vec3 {
  const [x, y, z] = norm(dir);
  const yaw = (Math.atan2(-x, -z) * 180) / Math.PI;
  const pitch = (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
  return [pitch, yaw, 0];
}

type FrameFn = (dt: number, now: number) => void;
const frameFns = new Set<FrameFn>();
export function onFrame(fn: FrameFn): () => void {
  frameFns.add(fn);
  return () => frameFns.delete(fn);
}
export function runFrame(dt: number) {
  const now = Date.now();
  for (const fn of frameFns) {
    try {
      fn(dt, now);
    } catch {
      // An effect failing must never stop the scene.
    }
  }
}
