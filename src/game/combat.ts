import { BOT_INFO } from './bots';
import { Vec2 } from './geo';
import { BACKPACK_SLOTS, splitForDowned } from './inventory';
import { AttachmentSlot, ITEMS, ItemStack, StatMods, WeaponStats, getItem, isAttachment, isWeapon } from './items';
import { walkable } from './layout';
import { bestRarity } from './loot';
import { NO_PERKS, Perks } from './perks';
import { DEFAULT_TAKEDOWN_XP, TAKEDOWN_XP, XP } from './progression';
import { Bot, BuffKind, Chest, GameEvent, GameEventKind, HitInfo, PlayerState, RaidState } from './types';

export const PLAYER_MAX_HP = 100;
export const FISTS: WeaponStats = { damage: 6, range: 3, fireRate: 1.5, magSize: 99, reload: 0.1 };

/** Final stats of a weapon after its Mk tier and attachments. */
export function weaponStats(weapon: ItemStack | null, attachments: ItemStack[] = []): WeaponStats {
  if (!weapon) return FISTS;
  const def = getItem(weapon.defId);
  if (!isWeapon(def)) return FISTS;
  const mk = weapon.tier - 1;
  const totals: Required<StatMods> = { damage: 0.15 * mk, range: 0, fireRate: 0, magSize: 0.1 * mk, reload: 0 };

  const used = new Set<AttachmentSlot>();
  for (const [slot, uid] of Object.entries(weapon.attachments ?? {}) as [AttachmentSlot, string][]) {
    const att = attachments.find((a) => a.uid === uid);
    if (!att || used.has(slot) || !def.slots.includes(slot)) continue;
    const ad = getItem(att.defId);
    if (!isAttachment(ad) || ad.slot !== slot) continue;
    used.add(slot);
    for (const [k, v] of Object.entries(ad.perTier) as [keyof StatMods, number][]) totals[k] += v * att.tier;
  }

  const s = def.stats;
  return {
    damage: round1(s.damage * (1 + totals.damage)),
    range: round1(s.range * (1 + totals.range)),
    fireRate: round1(s.fireRate * Math.max(0.2, 1 + totals.fireRate)),
    magSize: Math.max(1, Math.round(s.magSize * (1 + totals.magSize))),
    reload: round1(s.reload * Math.max(0.3, 1 + totals.reload)),
    splash: s.splash,
    chain: s.chain,
  };
}

/** Damage at a distance: full inside 70% of range, 70% out to max range, 0 beyond. */
export function damageAt(stats: WeaponStats, distance: number): number {
  if (distance > stats.range) return 0;
  return distance <= stats.range * 0.7 ? stats.damage : stats.damage * 0.7;
}

/** Apply damage to shield first, then HP. */
export function applyDamage<T extends { hp: number; shield?: number }>(target: T, amount: number): T {
  let remaining = amount;
  let shield = target.shield ?? 0;
  if (shield > 0) {
    const absorbed = Math.min(shield, remaining);
    shield -= absorbed;
    remaining -= absorbed;
  }
  const next = { ...target, hp: Math.max(0, target.hp - remaining) };
  if (target.shield !== undefined) next.shield = shield;
  return next;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------------------
// Shared simulation helpers. These mutate a RaidState that raid.ts has already
// cloned for this step (so the public API stays pure).
// ---------------------------------------------------------------------------

export const MAX_EVENTS = 100;
export const SCRAP_LIFETIME_MS = 4 * 60 * 1000;
/** Material dropped by popped Spore Pods (falls back if the catalog lacks it). */
const SPORE_DROP = ITEMS.some((i) => i.id === 'scrap_plate') ? 'scrap_plate' : 'rusty_gear';

export function emit(s: RaidState, kind: GameEventKind, text: string, extra: Partial<GameEvent> = {}): GameEvent {
  s.eventSeq += 1;
  const ev: GameEvent = { seq: s.eventSeq, at: s.clock, kind, text, ...extra };
  s.events.push(ev);
  if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
  return ev;
}

export const perksOf = (p: PlayerState): Perks => p.perks ?? NO_PERKS;
export const crewOf = (p: PlayerState): string => p.crew ?? p.team;
export const hasBuff = (p: PlayerState, kind: BuffKind, now: number): boolean =>
  (p.buffs ?? []).some((b) => b.kind === kind && b.until > now);

export function addBuff(p: PlayerState, kind: BuffKind, until: number) {
  p.buffs = [...(p.buffs ?? []).filter((b) => b.kind !== kind), { kind, until }];
}

/** Players still in play (not extracted, not eliminated). */
export const activeIn = (s: RaidState) => Object.values(s.players).filter((p) => !p.extracted && !p.out);

export function backpackSlots(p: PlayerState): number {
  return BACKPACK_SLOTS + perksOf(p).backpackBonus;
}

/** Weapon stats with the player's perks and buffs folded in. */
export function playerWeaponStats(p: PlayerState, now: number): WeaponStats {
  const base = weaponStats(p.loadout.weapon, p.loadout.attachments);
  const perks = perksOf(p);
  let fireRate = base.fireRate;
  if (hasBuff(p, 'rapid', now)) fireRate *= 1.6;
  if (p.carryingCore) fireRate *= 0.5;
  return {
    ...base,
    fireRate: round1(fireRate),
    magSize: Math.max(1, Math.round(base.magSize * perks.magMult)),
    reload: round1(base.reload * perks.reloadMult),
  };
}

/** Outgoing damage multiplier from perks and Overcharge. */
export function playerDamageMult(p: PlayerState, now: number): number {
  return perksOf(p).damageMult * (hasBuff(p, 'overcharge', now) ? 1.5 : 1);
}

export function addXp(p: PlayerState | undefined, amount: number) {
  if (p) p.xpEarned = (p.xpEarned ?? 0) + amount;
}

export function scrapPile(s: RaidState, pos: Vec2, items: Chest['items'], now: number): Chest {
  return {
    id: `s${s.eventSeq}_${s.chests.length}`,
    kind: 'scrap',
    pos: { ...pos },
    zone: 0,
    items,
    rarity: bestRarity(items),
    opened: false,
    expiresAt: now + SCRAP_LIFETIME_MS,
  };
}

/**
 * Damage a bot. Credits the player on a takedown (trap kills credit the trap's owner).
 * Burrowers dive after 3 hits and resurface nearby (an emerge → spawn pair).
 */
export function damageBot(
  s: RaidState,
  botId: string,
  amount: number,
  byPlayerId: string,
  now: number,
  opts: { trap?: boolean } = {},
): HitInfo | null {
  const bot = s.bots.find((b) => b.id === botId);
  if (!bot || (bot.burrowedUntil ?? 0) > now) return null;
  bot.hp = Math.max(0, bot.hp - amount);
  const hit: HitInfo = { botId, pos: { ...bot.pos }, amount: Math.round(amount), killed: bot.hp <= 0, targetKind: 'bot' };
  if (bot.hp > 0) {
    if (bot.kind === 'burrower') {
      bot.hitsTaken = (bot.hitsTaken ?? 0) + 1;
      if (bot.hitsTaken >= 3) diveBurrower(s, bot, byPlayerId, now);
    }
    return hit;
  }
  s.bots = s.bots.filter((b) => b.id !== botId);
  const p = s.players[byPlayerId];
  const info = BOT_INFO[bot.kind];
  if (p) {
    p.score += info.points;
    p.takedowns += 1;
    // Hold the Line: every takedown feeds the crew's scrap pool for field turrets.
    if (s.mode === 'defense') s.teamScrap = (s.teamScrap ?? 0) + Math.max(4, Math.round(info.points / 4));
    p.takedownsByKind = { ...(p.takedownsByKind ?? {}), [bot.kind]: (p.takedownsByKind?.[bot.kind] ?? 0) + 1 };
    addXp(p, TAKEDOWN_XP[bot.kind] ?? DEFAULT_TAKEDOWN_XP);
    if (opts.trap) {
      p.trapKills = (p.trapKills ?? 0) + 1;
      addXp(p, XP.trapKill);
    }
  }
  emit(s, 'takedown', `${p?.name ?? 'Someone'} took down a ${info.label}!`, {
    playerId: byPlayerId,
    botId,
    botKind: bot.kind,
    to: { ...bot.pos },
    effect: opts.trap ? 'trap' : undefined,
  });
  const drops = [...bot.carried];
  if (bot.kind === 'spore') drops.push({ defId: SPORE_DROP, rarity: 'common', tier: 1, qty: 2 });
  if (drops.length) s.chests.push(scrapPile(s, bot.pos, drops, now));
  return hit;
}

const BURROW_MS = 2000;
function diveBurrower(s: RaidState, bot: Bot, nearPlayerId: string, now: number) {
  bot.hitsTaken = 0;
  bot.burrowedUntil = now + BURROW_MS;
  bot.mode = 'burrowed';
  // Resurface ~3 m from the player who hit it (deterministic offset, no RNG needed).
  const anchor = s.players[nearPlayerId]?.pos ?? bot.pos;
  const a = (s.eventSeq * 2.399) % (Math.PI * 2);
  const raw = { x: anchor.x + Math.cos(a) * 3, y: anchor.y + Math.sin(a) * 3 };
  const pos = walkable(s.layout?.grid, raw) ? raw : { ...bot.pos };
  const id = `e${s.eventSeq}_${bot.id}`;
  s.emergences.push({ id, at: now, spawnAt: bot.burrowedUntil, pos, surface: 'ground', kind: 'burrower', botId: bot.id });
  emit(s, 'emerge', '', { id, botId: bot.id, emergeKind: 'burrower', surface: 'ground', to: pos, from: { ...bot.pos }, untilAt: bot.burrowedUntil, stage: 'dive' });
}

/** Knock a player out. They keep their best half; the rest (and any Signal Core) drops. */
export function downPlayer(s: RaidState, p: PlayerState, now: number) {
  p.downed = true;
  p.downedAt = now;
  p.reviveProgress = 0;
  p.hp = 0;
  p.shield = 0;
  p.extractProgress = 0;
  const { kept, dropped } = splitForDowned(p.backpack);
  p.backpack = kept;
  if (dropped.length) s.chests.push(scrapPile(s, p.pos, dropped.map(({ uid: _u, ...r }) => r), now));
  if (p.carryingCore) {
    const core = s.cores?.find((c) => c.id === p.carryingCore);
    if (core) {
      core.carrier = undefined;
      core.pos = { ...p.pos };
      emit(s, 'coreDropped', `${p.name} dropped a Signal Core!`, { playerId: p.id, id: core.id, to: { ...p.pos } });
    }
    p.carryingCore = undefined;
  }
  const text = s.mode === 'royale' ? `${p.name} is down! Revive them within 30 s!` : `${p.name} is down! Get revived or walk back to camp.`;
  emit(s, 'downed', text, { playerId: p.id, to: { ...p.pos } });
}

export type PlayerDamage = { absorbed: number; broke: boolean; downed: boolean; lastStand: boolean };

/**
 * Hurt a player. Shield soaks first unless `ignoreShield` (Ion Storm).
 * Last Stand saves them once per raid at 1 HP.
 */
export function damagePlayer(s: RaidState, p: PlayerState, amount: number, now: number, opts: { ignoreShield?: boolean } = {}): PlayerDamage {
  const before = p.shield;
  if (opts.ignoreShield) p.hp = Math.max(0, p.hp - amount);
  else Object.assign(p, applyDamage(p, amount));
  const res: PlayerDamage = { absorbed: before - p.shield, broke: before > 0 && p.shield <= 0, downed: false, lastStand: false };
  if (p.hp <= 0) {
    if (perksOf(p).lastStand && !p.lastStandUsed) {
      p.lastStandUsed = true;
      p.hp = 1;
      res.lastStand = true;
      emit(s, 'revive', `${p.name}'s Last Stand kicked in!`, { playerId: p.id, stage: 'lastStand', to: { ...p.pos } });
    } else {
      downPlayer(s, p, now);
      res.downed = true;
    }
  }
  return res;
}
