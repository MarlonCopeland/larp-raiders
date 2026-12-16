/**
 * Geo helpers. Play areas are small (<= 150 m), so we use a flat local
 * East-North (ENU) tangent plane around the map center. All game simulation
 * runs in meters on that plane; lat/lon only appears at the edges (GPS in, nothing out).
 */
export type LatLon = { lat: number; lon: number };
/** Meters east / north of the map center. */
export type Vec2 = { x: number; y: number };

const EARTH_RADIUS = 6_371_000;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Convert a lat/lon to meters east (x) / north (y) of `origin`. */
export function toLocal(origin: LatLon, p: LatLon): Vec2 {
  const x = toRad(p.lon - origin.lon) * EARTH_RADIUS * Math.cos(toRad(origin.lat));
  const y = toRad(p.lat - origin.lat) * EARTH_RADIUS;
  return { x, y };
}

export function fromLocal(origin: LatLon, v: Vec2): LatLon {
  const lat = origin.lat + toDeg(v.y / EARTH_RADIUS);
  const lon = origin.lon + toDeg(v.x / (EARTH_RADIUS * Math.cos(toRad(origin.lat))));
  return { lat, lon };
}

export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
export const len = (v: Vec2) => Math.hypot(v.x, v.y);
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const scale = (v: Vec2, k: number): Vec2 => ({ x: v.x * k, y: v.y * k });

/** Step from `from` toward `to` by at most `maxStep` meters. */
export function moveToward(from: Vec2, to: Vec2, maxStep: number): Vec2 {
  const d = dist(from, to);
  if (d <= maxStep || d === 0) return { ...to };
  const k = maxStep / d;
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}

/** Compass bearing (degrees, 0 = north, 90 = east) from a to b on the ENU plane. */
export function bearingDeg(a: Vec2, b: Vec2): number {
  const deg = toDeg(Math.atan2(b.x - a.x, b.y - a.y));
  return (deg + 360) % 360;
}

/** Smallest signed difference between two angles in degrees, in (-180, 180]. */
export function angleDiffDeg(a: number, b: number): number {
  let d = ((a - b) % 360 + 540) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/** Uniform random point in a ring [rMin, rMax) around the origin. */
export function pointInRing(rand: () => number, rMin: number, rMax: number): Vec2 {
  const r = Math.sqrt(rand() * (rMax * rMax - rMin * rMin) + rMin * rMin);
  const theta = rand() * Math.PI * 2;
  return { x: r * Math.cos(theta), y: r * Math.sin(theta) };
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Map an ENU offset (meters east/north) into AR world coordinates.
 * AR convention: +X right, +Y up, -Z forward. With iOS GravityAndHeading, -Z is true north,
 * so yawOffsetDeg = 0. Otherwise yawOffsetDeg = compassHeading - arYaw (captured together).
 */
export function enuToAr(east: number, north: number, yawOffsetDeg: number): { x: number; z: number } {
  const d = Math.hypot(east, north);
  if (d === 0) return { x: 0, z: 0 };
  const compassBearing = Math.atan2(east, north); // radians from north toward east
  const arBearing = compassBearing - toRad(yawOffsetDeg);
  return { x: d * Math.sin(arBearing), z: -d * Math.cos(arBearing) };
}

/** Inverse of enuToAr. */
export function arToEnu(x: number, z: number, yawOffsetDeg: number): Vec2 {
  const d = Math.hypot(x, z);
  if (d === 0) return { x: 0, y: 0 };
  const arBearing = Math.atan2(x, -z);
  const compassBearing = arBearing + toRad(yawOffsetDeg);
  return { x: d * Math.sin(compassBearing), y: d * Math.cos(compassBearing) };
}

/** Yaw (degrees, compass-style: 0 = -Z, 90 = +X) of an AR camera forward vector. */
export function arYawDeg(forward: [number, number, number]): number {
  return (toDeg(Math.atan2(forward[0], -forward[2])) + 360) % 360;
}
