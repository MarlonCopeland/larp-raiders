/**
 * Hazards (spec §5.3): drifting Signal Static, Rifts that keep spitting out
 * vanguard enemies until shot closed, and Sinkholes. The Ion Storm lives in modes.ts.
 */
import { VANGUARD_KINDS } from './bots';
import { activeIn, addBuff, damagePlayer, emit } from './combat';
import { emergePoint, randomOpenPoint, scheduleEmergence } from './emergence';
import { dist } from './geo';
import { Rng } from './rng';
import { Hazard, HazardKind, HitInfo, RaidState } from './types';

export const STATIC_RADIUS = 4;
export const STATIC_DPS = 5;
export const STATIC_MS = 45_000;
export const RIFT_HP = 120;
export const RIFT_SPAWN_MS = 20_000;
export const RIFT_MS = 3 * 60_000;
export const SINKHOLE_RADIUS = 2;
export const SINKHOLE_WARN_MS = 1500;
export const SINKHOLE_MS = 10_000;

const exposed = (s: RaidState) => activeIn(s).filter((p) => !p.downed);

function announce(s: RaidState, h: Hazard, stage: string, text = '') {
  emit(s, 'hazard', text, {
    id: h.id,
    hazardKind: h.kind,
    to: { ...h.pos },
    radius: h.radius,
    surface: h.surface,
    normal: h.normal,
    untilAt: h.kind === 'sinkhole' && stage === 'spawn' ? h.activeAt : h.until,
    stage,
  });
}

/** Create a hazard right now (also used by the Dead Signal boss for its static fields). */
export function spawnHazard(s: RaidState, kind: HazardKind, now: number, rng: Rng, near?: { x: number; y: number }): Hazard {
  const id = `h${s.eventSeq}_${s.hazards.length}`;
  let h: Hazard;
  if (kind === 'static') {
    const a = rng.range(0, Math.PI * 2);
    h = {
      id,
      kind,
      pos: randomOpenPoint(s, rng, near ? 4 : 0, near ? 9 : s.settings.radius * 0.7, near),
      radius: STATIC_RADIUS,
      until: now + STATIC_MS,
      surface: 'ground',
      vel: { x: Math.cos(a) * 0.4, y: Math.sin(a) * 0.4 },
      nextPulseAt: now + 1000,
    };
  } else if (kind === 'sinkhole') {
    const activeAt = now + SINKHOLE_WARN_MS;
    h = {
      id,
      kind,
      pos: randomOpenPoint(s, rng, near ? 1 : 0, near ? 4 : s.settings.radius * 0.7, near),
      radius: SINKHOLE_RADIUS,
      activeAt,
      until: activeAt + SINKHOLE_MS,
      surface: 'ground',
      nextPulseAt: activeAt,
    };
  } else {
    const spot = emergePoint(s, rng, 'wall', near);
    h = { id, kind, pos: spot.pos, normal: spot.normal, radius: 1.5, until: now + RIFT_MS, surface: 'wall', hp: RIFT_HP, maxHp: RIFT_HP, nextSpawnAt: now + 3000 };
  }
  s.hazards.push(h);
  const text = kind === 'rift' ? 'A Rift tore open! Shoot it closed!' : kind === 'static' ? 'Signal Static is drifting in!' : '';
  announce(s, h, 'spawn', text);
  return h;
}

/** Spawn new hazards on a timer and run the live ones. */
export function tickHazards(s: RaidState, now: number, dt: number, rng: Rng) {
  if (now >= s.nextHazardAt) {
    s.nextHazardAt = now + Math.max(35_000, 85_000 - s.threat * 9_000);
    const allowed = s.mode !== 'extraction' || s.threat >= 2;
    const players = exposed(s);
    if (allowed && players.length) {
      const options: [HazardKind, number][] = [
        ['static', s.hazards.filter((h) => h.kind === 'static').length < 2 ? 3 : 0],
        ['sinkhole', 3],
        ['rift', s.hazards.some((h) => h.kind === 'rift') || s.threat < 3 ? 0 : 1],
      ];
      spawnHazard(s, rng.weighted(options), now, rng, rng.pick(players).pos);
    }
  }

  const R = s.settings.radius * 0.9;
  for (const h of s.hazards) {
    if (h.kind === 'static') {
      if (h.vel) {
        h.pos = { x: h.pos.x + h.vel.x * dt, y: h.pos.y + h.vel.y * dt };
        const d = Math.hypot(h.pos.x, h.pos.y);
        // Bounce off the edge only when heading outward (otherwise a field spawned near the edge jitters).
        if (d > R && h.pos.x * h.vel.x + h.pos.y * h.vel.y > 0) h.vel = { x: -h.vel.x, y: -h.vel.y };
      }
      if (now >= (h.nextPulseAt ?? 0)) {
        h.nextPulseAt = now + 1000;
        const inside = exposed(s).filter((p) => dist(p.pos, h.pos) <= h.radius);
        for (const p of inside) damagePlayer(s, p, STATIC_DPS, now);
        if (inside.length)
          emit(s, 'hazard', '', { id: h.id, hazardKind: h.kind, to: { ...h.pos }, stage: 'damage', amount: STATIC_DPS, playerIds: inside.map((p) => p.id) });
      }
    } else if (h.kind === 'sinkhole') {
      if (now < (h.activeAt ?? 0)) continue;
      if (now >= (h.nextPulseAt ?? 0)) {
        if ((h.nextPulseAt ?? 0) <= (h.activeAt ?? 0)) announce(s, h, 'open');
        h.nextPulseAt = now + 1000;
        // Players are only slowed; bots get stuck.
        for (const p of exposed(s).filter((p) => dist(p.pos, h.pos) <= h.radius)) addBuff(p, 'slowed', now + 1500);
        for (const b of s.bots.filter((b) => dist(b.pos, h.pos) <= h.radius && b.kind !== 'leech')) b.stunnedUntil = Math.max(b.stunnedUntil, now + 1200);
      }
    } else if (h.kind === 'rift') {
      if (now >= (h.nextSpawnAt ?? 0)) {
        h.nextSpawnAt = now + RIFT_SPAWN_MS;
        const vanguard = s.bots.filter((b) => VANGUARD_KINDS.includes(b.kind)).length;
        if (vanguard < 6) {
          const kind = rng.weighted<(typeof VANGUARD_KINDS)[number]>([
            ['wallcrawler', 3],
            ['burrower', 2],
            ['shade', 1],
          ]);
          const pos = { x: h.pos.x + (h.normal?.x ?? 0) * 0.8, y: h.pos.y + (h.normal?.y ?? 0) * 0.8 };
          scheduleEmergence(s, kind, pos, 'wall', now, { normal: h.normal });
        }
      }
    }
  }
  for (const h of s.hazards.filter((h) => h.until <= now)) announce(s, h, 'end');
  s.hazards = s.hazards.filter((h) => h.until > now);
}

/** Shoot a rift. Closing one scores and gives Signal. */
export function damageHazard(s: RaidState, hazardId: string, amount: number, byPlayerId: string): HitInfo | null {
  const h = s.hazards.find((x) => x.id === hazardId);
  if (!h || h.hp === undefined) return null;
  h.hp = Math.max(0, h.hp - amount);
  const hit: HitInfo = { botId: h.id, pos: { ...h.pos }, amount: Math.round(amount), killed: h.hp <= 0, targetKind: 'hazard' };
  if (h.hp <= 0) {
    s.hazards = s.hazards.filter((x) => x.id !== h.id);
    const p = s.players[byPlayerId];
    if (p) p.score += 50;
    announce(s, h, 'closed', `${p?.name ?? 'Someone'} closed a Rift!`);
  }
  return hit;
}
