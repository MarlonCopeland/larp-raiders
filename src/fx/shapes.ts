/** Sizes shared by the AR models, the crosshair aim, and the effects that aim at them. */
import { BossId, BotKind } from '../game/types';

type BotShape = { scale: number; lift: number; center: number; radius: number };

/** scale = model scale, lift = height of the model's base, center = where shots land, radius = hit size (m). */
const BOT_SHAPES: Record<BotKind, BotShape> = {
  gnat: { scale: 0.7, lift: 0.9, center: 0.9 + 0.45 * 0.7, radius: 0.25 },
  skitter: { scale: 1, lift: 0, center: 0.45, radius: 0.35 },
  hopper: { scale: 1, lift: 0, center: 0.45, radius: 0.35 },
  bulwark: { scale: 1.4, lift: 0, center: 0.45 * 1.4, radius: 0.5 },
  warden: { scale: 1.8, lift: 0, center: 0.45 * 1.8, radius: 0.65 },
  burrower: { scale: 1, lift: 0, center: 0.55, radius: 0.4 },
  wallcrawler: { scale: 0.9, lift: 0.8, center: 1.05, radius: 0.4 },
  spore: { scale: 1, lift: 0, center: 0.4, radius: 0.45 },
  leech: { scale: 0.8, lift: 1.1, center: 1.15, radius: 0.3 },
  shade: { scale: 1.1, lift: 0.15, center: 0.95, radius: 0.4 },
  pylon: { scale: 1, lift: 0, center: 1.1, radius: 0.35 },
};

const shape = (kind: BotKind | undefined): BotShape => (kind && BOT_SHAPES[kind]) || BOT_SHAPES.skitter;

export function botScale(kind: BotKind): number {
  return shape(kind).scale;
}

/** Height above the ground the bot's model floats at. */
export function botLift(kind: BotKind): number {
  return shape(kind).lift;
}

/** Height of a bot's body center (where shots land and its blaster fires from). */
export function botCenter(kind: BotKind | undefined): number {
  if (!kind) return 0.5;
  return shape(kind).center;
}

/** Rough hit radius of a bot (meters), for crosshair picking. */
export function botRadius(kind: BotKind | undefined): number {
  return shape(kind).radius;
}

/**
 * Bosses face the camera. Weak points are given in the boss's local frame:
 * x = meters to the boss's right (as you look at it: your left), h = height above the floor.
 */
export type WeakSpot = { x: number; h: number; r: number };
export type BossShape = { center: number; radius: number; top: number; weak: WeakSpot[] };

export const BOSS_SHAPES: Record<BossId, BossShape> = {
  hollow_king: {
    center: 1.9,
    radius: 1.3,
    top: 4.2,
    weak: [
      { x: -1.15, h: 2.85, r: 0.45 },
      { x: 1.15, h: 2.85, r: 0.45 },
    ],
  },
  maw: { center: 2.0, radius: 1.1, top: 4.4, weak: [{ x: 0, h: 3.9, r: 0.7 }] },
  dead_signal: { center: 2.8, radius: 1.2, top: 5.2, weak: [{ x: 0, h: 2.8, r: 0.5 }] },
};

export function bossCenter(id: BossId | undefined): number {
  return id ? BOSS_SHAPES[id].center : 2;
}

/** Where other players' shots come from (a phone held at chest height). */
export const PLAYER_CHEST = 1.1;
/** Wall rifts hang at this height; ground things at RIFT_GROUND. */
export const RIFT_WALL_H = 1.2;
export const RIFT_GROUND_H = 0.25;
export const BARREL_H = 0.45;
export const TRAP_H = 0.4;

/** Projectile speeds in m/s. */
export const SPEED = { bullet: 70, pellets: 55, grenade: 14, laser: 22, heavy: 14, arc: 200, throw: 12, acid: 10, beam: 400 } as const;
