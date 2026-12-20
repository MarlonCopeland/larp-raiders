/**
 * Traps (spec §3.2) and the placed gadgets (Grapple Mine, Holo Twin).
 * Traps only ever hurt enemies. In Battle Royale, an enemy crew's snap/shock/tar
 * traps *slow* players instead. Trap kills credit the trap's owner.
 */
import { BOSS_RADIUS, bossAttackable, damageBoss } from './bosses';
import { BotStructure } from './bots';
import { activeIn, addBuff, crewOf, damageBot, emit, perksOf } from './combat';
import { Vec2, dist } from './geo';
import { GadgetDef, TRAP_INFO, TRAP_PLACE_RANGE, trapKindOf } from './items';
import { removeItem } from './inventory';
import { walkable } from './layout';
import { NO_PERKS } from './perks';
import { Decoy, HitInfo, PlacedKind, PlayerState, RaidState, Trap } from './types';

export const MINE_FUSE_MS = 2000;
export const HOLO_HP = 40;
export const HOLO_RANGE = 8;
export const HOLO_DAMAGE = 4;
export const HOLO_PULL = 15;

/** Where a trap goes when the client didn't say: 1.5 m in front of you. */
function inFront(p: PlayerState, m: number): Vec2 {
  const h = (p.heading * Math.PI) / 180;
  return { x: p.pos.x + Math.sin(h) * m, y: p.pos.y + Math.cos(h) * m };
}

const isGadgetKind = (k: PlacedKind) => k === 'mine' || k === 'holo';

/** Active (non-gadget) traps a player has out. */
export const activeTrapsOf = (s: RaidState, playerId: string) => s.traps.filter((t) => t.owner === playerId && !t.field && !isGadgetKind(t.kind));

/** Team scrap a field turret costs in Hold the Line. */
export const FIELD_TURRET_COST = 40;

/** Hold the Line: buy a Sentry Turret from the team scrap pool and drop it in front of `me`. */
export function buyFieldTurret(s: RaidState, me: PlayerState, now: number): boolean {
  if (s.mode !== 'defense' || (s.teamScrap ?? 0) < FIELD_TURRET_COST) return false;
  const at = inFront(me, 1.5);
  if (!walkable(s.layout?.grid, at)) return false;
  const info = TRAP_INFO.turret;
  const hp = Math.round((info.hp ?? 150) * perksOf(me).turretMult);
  const trap: Trap = {
    id: `t${s.eventSeq}_${s.traps.length}`,
    kind: 'turret',
    defId: 'sentry_turret',
    owner: me.id,
    team: me.team,
    crew: crewOf(me),
    pos: { ...at },
    placedAt: now,
    until: now + info.durationMs,
    hp,
    maxHp: hp,
    armed: true,
    field: true,
    nextShotAt: now + 500,
    nextPulseAt: now + (info.tickMs ?? 1000),
  };
  s.traps.push(trap);
  s.teamScrap = (s.teamScrap ?? 0) - FIELD_TURRET_COST;
  emit(s, 'trapPlaced', `${me.name} deployed a Field Turret`, { id: trap.id, playerId: me.id, trapKind: 'turret', defId: 'sentry_turret', to: { ...at }, radius: info.radius, untilAt: trap.until, team: me.team, crew: trap.crew });
  return true;
}

export type PlaceResult = 'ok' | 'notTrap' | 'missing' | 'tooFar' | 'blocked' | 'limit';

/** Validate and place a trap from the player's quick slots or backpack. */
export function placeTrap(s: RaidState, me: PlayerState, uid: string, pos: Vec2 | undefined, now: number): PlaceResult {
  const inQuick = me.loadout.quick.find((q) => q.uid === uid);
  const stack = inQuick ?? me.backpack.find((q) => q.uid === uid);
  if (!stack) return 'missing';
  const kind = trapKindOf(stack.defId);
  if (!kind) return 'notTrap';
  const at = pos ?? inFront(me, 1.5);
  if (dist(at, me.pos) > TRAP_PLACE_RANGE + 0.01) return 'tooFar';
  if (!walkable(s.layout?.grid, at)) return 'blocked';
  const perks = perksOf(me);
  if (activeTrapsOf(s, me.id).length >= perks.trapLimit) return 'limit';
  const info = TRAP_INFO[kind];
  const hp = info.hp ? Math.round(info.hp * (kind === 'turret' ? perks.turretMult : 1)) : undefined;
  const trap: Trap = {
    id: `t${s.eventSeq}_${s.traps.length}`,
    kind,
    defId: stack.defId,
    owner: me.id,
    team: me.team,
    crew: crewOf(me),
    pos: { ...at },
    placedAt: now,
    until: now + info.durationMs,
    hp,
    maxHp: hp,
    armed: true,
    nextShotAt: now + 500,
    nextPulseAt: now + (info.tickMs ?? 1000),
  };
  s.traps.push(trap);
  if (inQuick) me.loadout.quick = removeItem(me.loadout.quick, uid);
  else me.backpack = removeItem(me.backpack, uid);
  me.trapsPlaced = (me.trapsPlaced ?? 0) + 1;
  emit(s, 'trapPlaced', `${me.name} set a ${info.label}`, { id: trap.id, playerId: me.id, trapKind: kind, defId: stack.defId, to: { ...at }, radius: info.radius, untilAt: trap.until, team: me.team, crew: trap.crew });
  return 'ok';
}

/** Grapple Mine / Holo Twin: placed like traps, but don't count toward the trap limit. */
export function placeGadget(s: RaidState, me: PlayerState, def: GadgetDef, now: number): Trap {
  const mult = perksOf(me).gadgetMult;
  const kind: PlacedKind = def.effect === 'mine' ? 'mine' : 'holo';
  const trap: Trap = {
    id: `t${s.eventSeq}_${s.traps.length}`,
    kind,
    defId: def.id,
    owner: me.id,
    team: me.team,
    crew: crewOf(me),
    pos: inFront(me, kind === 'mine' ? 2 : 1),
    placedAt: now,
    until: kind === 'mine' ? now + MINE_FUSE_MS : now + def.power * 1000 * mult,
    armed: true,
    power: kind === 'mine' ? def.power * mult : HOLO_DAMAGE * mult,
    radius: def.radius ?? (kind === 'mine' ? 2.5 : HOLO_RANGE),
    hp: kind === 'holo' ? HOLO_HP : undefined,
    maxHp: kind === 'holo' ? HOLO_HP : undefined,
    nextShotAt: now + 500,
  };
  s.traps.push(trap);
  emit(s, 'trapPlaced', '', { id: trap.id, playerId: me.id, trapKind: kind, defId: def.id, to: { ...trap.pos }, radius: trap.radius, untilAt: trap.until, team: me.team, crew: trap.crew });
  return trap;
}

/** Lures and Holo Twins pull bots like decoys. */
export function trapDecoys(s: RaidState, now: number): Decoy[] {
  return s.traps
    .filter((t) => t.until > now && (t.kind === 'lure' || t.kind === 'holo'))
    .map((t) => ({ id: t.id, pos: { ...t.pos }, until: t.until, range: t.kind === 'lure' ? TRAP_INFO.lure.pullRadius ?? 25 : HOLO_PULL }));
}

/** Tar pits slow enemies. */
export function trapSlowZones(s: RaidState) {
  return s.traps.filter((t) => t.kind === 'tar').map((t) => ({ pos: t.pos, radius: TRAP_INFO.tar.radius, factor: 1 - (TRAP_INFO.tar.slow ?? 0.6) }));
}

/** Things bots shoot back at. */
export function trapStructures(s: RaidState): BotStructure[] {
  return s.traps.filter((t) => t.hp !== undefined && (t.kind === 'turret' || t.kind === 'holo')).map((t) => ({ id: t.id, kind: 'trap' as const, pos: { ...t.pos } }));
}

/** A bot (or holo/turret target) shot a trap. */
export function damageTrap(s: RaidState, trapId: string, amount: number) {
  const t = s.traps.find((x) => x.id === trapId);
  if (!t || t.hp === undefined) return;
  t.hp = Math.max(0, t.hp - amount);
  emit(s, 'trapTriggered', '', { id: t.id, trapKind: t.kind, to: { ...t.pos }, amount: Math.round(amount), stage: t.hp <= 0 ? 'destroyed' : 'damaged', playerId: t.owner });
  if (t.hp <= 0) s.traps = s.traps.filter((x) => x.id !== t.id);
}

const dmgMult = (s: RaidState, t: Trap) => (s.players[t.owner] ? perksOf(s.players[t.owner]) : NO_PERKS).trapDamageMult;
const targetable = (s: RaidState, now: number) => s.bots.filter((b) => (b.burrowedUntil ?? 0) <= now);

/** Blow a trap up: barrels, mines, lures popping. */
export function explodeTrap(s: RaidState, t: Trap, damage: number, radius: number, now: number): HitInfo[] {
  s.traps = s.traps.filter((x) => x.id !== t.id);
  const hits: HitInfo[] = [];
  for (const b of targetable(s, now).filter((b) => dist(b.pos, t.pos) <= radius)) {
    const h = damageBot(s, b.id, damage, t.owner, now, { trap: true });
    if (h) hits.push(h);
  }
  if (s.boss && bossAttackable(s.boss) && dist(s.boss.pos, t.pos) <= radius + BOSS_RADIUS) {
    const h = damageBoss(s, damage, t.owner, now, { trap: true });
    if (h) hits.push(h);
  }
  emit(s, 'trapTriggered', '', { id: t.id, trapKind: t.kind, playerId: t.owner, to: { ...t.pos }, radius, amount: Math.round(damage), stage: 'explode', hits });
  return hits;
}

/** Someone shot a Boom Barrel. */
export function shootBarrel(s: RaidState, trapId: string, now: number): HitInfo[] | null {
  const t = s.traps.find((x) => x.id === trapId && x.kind === 'barrel');
  if (!t) return null;
  return explodeTrap(s, t, TRAP_INFO.barrel.damage * dmgMult(s, t), TRAP_INFO.barrel.radius, now);
}

/** Slow enemy-crew players standing on a trap (royale/PvP only). */
function slowEnemies(s: RaidState, t: Trap, radius: number, now: number, ms: number): PlayerState[] {
  if (s.mode !== 'royale' && !s.settings.pvp) return [];
  const victims = activeIn(s).filter((p) => !p.downed && crewOf(p) !== t.crew && dist(p.pos, t.pos) <= radius);
  for (const p of victims) addBuff(p, 'slowed', now + ms);
  return victims;
}

/** Run every trap for one tick. */
export function tickTraps(s: RaidState, now: number) {
  for (const t of [...s.traps]) {
    if (!s.traps.includes(t)) continue; // removed by an earlier explosion
    const mult = dmgMult(s, t);
    switch (t.kind) {
      case 'snap': {
        const info = TRAP_INFO.snap;
        const bot = targetable(s, now)
          .filter((b) => b.kind !== 'leech' && dist(b.pos, t.pos) <= (info.triggerRadius ?? 1.2))
          .sort((a, b) => dist(a.pos, t.pos) - dist(b.pos, t.pos))[0];
        const bossIn = s.boss && bossAttackable(s.boss) && dist(s.boss.pos, t.pos) <= (info.triggerRadius ?? 1.2) + BOSS_RADIUS;
        if (bot || bossIn) {
          s.traps = s.traps.filter((x) => x.id !== t.id);
          const hit = bot ? damageBot(s, bot.id, info.damage * mult, t.owner, now, { trap: true }) : damageBoss(s, info.damage * mult, t.owner, now, { trap: true });
          if (bot && hit && !hit.killed) {
            const live = s.bots.find((b) => b.id === bot.id);
            if (live) live.stunnedUntil = now + (info.stunMs ?? 3000);
          }
          emit(s, 'trapTriggered', '', { id: t.id, trapKind: t.kind, playerId: t.owner, to: { ...t.pos }, targetId: bot?.id ?? 'boss', targetKind: bot ? 'bot' : 'boss', hits: hit ? [hit] : [], stage: 'snap' });
          break;
        }
        const slowed = slowEnemies(s, t, info.triggerRadius ?? 1.2, now, 3000);
        if (slowed.length) {
          s.traps = s.traps.filter((x) => x.id !== t.id);
          emit(s, 'trapTriggered', `${slowed[0].name} got snared!`, { id: t.id, trapKind: t.kind, playerId: t.owner, to: { ...t.pos }, targetId: slowed[0].id, targetKind: 'player', stage: 'slow' });
        }
        break;
      }
      case 'shock': {
        const info = TRAP_INFO.shock;
        if (now < (t.nextPulseAt ?? 0)) break;
        t.nextPulseAt = now + (info.tickMs ?? 1000);
        const hits: HitInfo[] = [];
        for (const b of targetable(s, now).filter((b) => dist(b.pos, t.pos) <= info.radius)) {
          const h = damageBot(s, b.id, info.damage * mult, t.owner, now, { trap: true });
          if (h) hits.push(h);
        }
        if (s.boss && bossAttackable(s.boss) && dist(s.boss.pos, t.pos) <= info.radius + BOSS_RADIUS) {
          const h = damageBoss(s, info.damage * mult, t.owner, now, { trap: true });
          if (h) hits.push(h);
        }
        const slowed = slowEnemies(s, t, info.radius, now, 1200);
        if (hits.length || slowed.length) emit(s, 'trapTriggered', '', { id: t.id, trapKind: t.kind, playerId: t.owner, to: { ...t.pos }, hits, stage: 'pulse', playerIds: slowed.map((p) => p.id) });
        break;
      }
      case 'tar':
        slowEnemies(s, t, TRAP_INFO.tar.radius, now, 800);
        break;
      case 'barrel': {
        const info = TRAP_INFO.barrel;
        if (targetable(s, now).some((b) => b.kind !== 'leech' && dist(b.pos, t.pos) <= (info.triggerRadius ?? 1))) explodeTrap(s, t, info.damage * mult, info.radius, now);
        break;
      }
      case 'turret':
      case 'holo': {
        if (now < (t.nextShotAt ?? 0)) break;
        const turret = t.kind === 'turret';
        const owner = s.players[t.owner];
        const range = turret ? TRAP_INFO.turret.range ?? 10 : t.radius ?? HOLO_RANGE;
        const damage = turret ? TRAP_INFO.turret.damage * mult * (owner ? perksOf(owner).turretMult : 1) : t.power ?? HOLO_DAMAGE;
        t.nextShotAt = now + (turret ? 1000 / (TRAP_INFO.turret.fireRate ?? 3) : 1000);
        const bot = targetable(s, now)
          .filter((b) => !b.hidden && dist(b.pos, t.pos) <= range)
          .sort((a, b) => dist(a.pos, t.pos) - dist(b.pos, t.pos))[0];
        const useBoss = !bot && s.boss && bossAttackable(s.boss) && dist(s.boss.pos, t.pos) <= range + BOSS_RADIUS;
        if (!bot && !useBoss) {
          t.targetId = undefined;
          break;
        }
        t.targetId = bot?.id ?? 'boss';
        const to = bot ? { ...bot.pos } : { ...s.boss!.pos };
        const hit = bot ? damageBot(s, bot.id, damage, t.owner, now, { trap: true }) : damageBoss(s, damage, t.owner, now, { trap: true });
        emit(s, 'trapTriggered', '', { id: t.id, trapKind: t.kind, playerId: t.owner, from: { ...t.pos }, to, targetId: t.targetId, targetKind: bot ? 'bot' : 'boss', hits: hit ? [hit] : [], stage: 'shot' });
        break;
      }
    }
  }
  // Expiry: lures pop, mines blow, everything else fizzles.
  for (const t of s.traps.filter((x) => x.until <= now)) {
    if (!s.traps.includes(t)) continue;
    if (t.kind === 'lure') explodeTrap(s, t, TRAP_INFO.lure.damage * dmgMult(s, t), TRAP_INFO.lure.radius, now);
    else if (t.kind === 'mine') explodeTrap(s, t, t.power ?? 60, t.radius ?? 2.5, now);
    else {
      s.traps = s.traps.filter((x) => x.id !== t.id);
      emit(s, 'trapTriggered', '', { id: t.id, trapKind: t.kind, playerId: t.owner, to: { ...t.pos }, stage: 'expired' });
    }
  }
}
