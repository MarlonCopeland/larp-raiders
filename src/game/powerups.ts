/**
 * Power-ups (spec §3.1): spinning holo icons on the map. Walking within 1.5 m
 * uses them on the spot; they're never stored.
 */
import { PLAYER_MAX_HP, activeIn, addBuff, emit, perksOf } from './combat';
import { randomOpenPoint } from './emergence';
import { dist } from './geo';
import { Rng } from './rng';
import { PlayerState, PowerUp, PowerUpKind, RaidState } from './types';

export const PICKUP_RANGE = 1.5;
export const POWERUP_LIFETIME_MS = 90_000;

export const POWERUP_INFO: Record<PowerUpKind, { label: string; durationMs: number; blurb: string }> = {
  overcharge: { label: 'Overcharge', durationMs: 20_000, blurb: '×1.5 damage for 20 s' },
  rapid: { label: 'Rapid Fire', durationMs: 15_000, blurb: '×1.6 fire rate for 15 s' },
  aegis: { label: 'Aegis Bubble', durationMs: 0, blurb: '+50 temporary shield' },
  ghost: { label: 'Ghost', durationMs: 12_000, blurb: 'Bots ignore you for 12 s' },
  ping: { label: 'Radar Ping', durationMs: 10_000, blurb: 'Reveals chests and enemies within 40 m' },
  medkit: { label: 'Medkit Burst', durationMs: 0, blurb: 'Heals your team within 8 m by 40' },
};
export const AEGIS_SHIELD = 50;
export const PING_RADIUS = 40;
export const MEDKIT_RADIUS = 8;
export const MEDKIT_HEAL = 40;

const KIND_WEIGHTS: [PowerUpKind, number][] = [
  ['overcharge', 3],
  ['rapid', 3],
  ['aegis', 3],
  ['ghost', 2],
  ['ping', 2],
  ['medkit', 2],
];

/** Drop a new power-up every so often (twice as often, and more of them, in Battle Royale). */
export function tickPowerUps(s: RaidState, now: number, rng: Rng) {
  const royale = s.mode === 'royale';
  s.powerUps = s.powerUps.filter((p) => p.until > now);
  if (now >= s.nextPowerUpAt) {
    s.nextPowerUpAt = now + (royale ? 20_000 : 40_000);
    if (s.powerUps.length < (royale ? 6 : 3)) {
      // In royale, keep them inside the safe zone.
      const center = s.zone?.next?.center ?? s.zone?.center ?? { x: 0, y: 0 };
      const r = s.zone ? Math.max(2, (s.zone.next?.radius ?? s.zone.radius) * 0.9) : s.settings.radius * 0.85;
      const pu: PowerUp = { id: `pu${s.eventSeq}`, kind: rng.weighted(KIND_WEIGHTS), pos: randomOpenPoint(s, rng, 0, r, center), until: now + POWERUP_LIFETIME_MS };
      s.powerUps.push(pu);
      emit(s, 'powerSpawn', '', { id: pu.id, powerUpKind: pu.kind, to: { ...pu.pos }, untilAt: pu.until });
    }
  }
  for (const p of activeIn(s)) autoPickup(s, p, now);
}

/** Pick up anything within reach (called on move and every tick). */
export function autoPickup(s: RaidState, p: PlayerState, now: number) {
  if (p.downed || p.extracted || p.out) return;
  for (const pu of s.powerUps.filter((x) => dist(x.pos, p.pos) <= PICKUP_RANGE)) pickUp(s, p, pu.id, now);
}

/** Use a power-up. Returns false if it's gone or out of reach. */
export function pickUp(s: RaidState, p: PlayerState, powerUpId: string, now: number): boolean {
  const pu = s.powerUps.find((x) => x.id === powerUpId);
  if (!pu || p.downed || p.extracted || p.out || dist(pu.pos, p.pos) > PICKUP_RANGE) return false;
  s.powerUps = s.powerUps.filter((x) => x.id !== pu.id);
  const info = POWERUP_INFO[pu.kind];
  let playerIds: string[] | undefined;
  switch (pu.kind) {
    case 'overcharge':
    case 'rapid':
    case 'ghost':
    case 'ping':
      addBuff(p, pu.kind, now + info.durationMs);
      break;
    case 'aegis':
      // Temporary: may go above the normal max; it simply doesn't regenerate.
      p.shield = Math.min(p.maxShield + AEGIS_SHIELD, p.shield + AEGIS_SHIELD);
      break;
    case 'medkit': {
      const heal = MEDKIT_HEAL * perksOf(p).medMult;
      const mates = Object.values(s.players).filter(
        (m) => (m.crew ?? m.team) === (p.crew ?? p.team) && !m.downed && !m.extracted && !m.out && dist(m.pos, p.pos) <= MEDKIT_RADIUS,
      );
      for (const m of mates) m.hp = Math.min(PLAYER_MAX_HP, m.hp + heal);
      playerIds = mates.map((m) => m.id);
      break;
    }
  }
  emit(s, 'powerUp', `${p.name} grabbed ${info.label}!`, {
    id: pu.id,
    playerId: p.id,
    powerUpKind: pu.kind,
    to: { ...pu.pos },
    untilAt: info.durationMs ? now + info.durationMs : undefined,
    radius: pu.kind === 'ping' ? PING_RADIUS : pu.kind === 'medkit' ? MEDKIT_RADIUS : undefined,
    playerIds,
  });
  return true;
}
