/** Sizes shared by the AR models and the effects that aim at them. */
import { BotKind } from '../game/types';

export function botScale(kind: BotKind): number {
  return kind === 'warden' ? 1.8 : kind === 'bulwark' ? 1.4 : kind === 'gnat' ? 0.7 : 1;
}

/** Height above the ground the bot's model floats at. */
export function botLift(kind: BotKind): number {
  return kind === 'gnat' ? 0.9 : 0;
}

/** Height of a bot's body center (where shots land and its blaster fires from). */
export function botCenter(kind: BotKind | undefined): number {
  if (!kind) return 0.5;
  return botLift(kind) + 0.45 * botScale(kind);
}

/** Where other players' shots come from (a phone held at chest height). */
export const PLAYER_CHEST = 1.1;

/** Projectile speeds in m/s. */
export const SPEED = { bullet: 70, pellets: 55, grenade: 14, laser: 22, heavy: 14, arc: 200, throw: 12 } as const;
