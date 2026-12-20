/**
 * Signal Strength (account level), the skill tree, and raid XP (spec §2).
 * Pure functions only; the profile store persists the numbers.
 */
import { NO_PERKS, Perks } from './perks';
import type { BossId } from './types';

export type { BossId };
export type ModeId = 'extraction' | 'royale' | 'bossHunt' | 'defense' | 'heist';

// ---------------------------------------------------------------------------
// Levels
// ---------------------------------------------------------------------------

export const MAX_LEVEL = 30;

/** XP needed to go from level n to n + 1: 100 · n^1.5, rounded to 10s. */
export function xpToNext(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  return Math.round((100 * Math.pow(level, 1.5)) / 10) * 10;
}

/** Total XP needed to reach `level` from zero (level 1 = 0 XP). */
export function xpForLevel(level: number): number {
  let total = 0;
  for (let n = 1; n < Math.min(level, MAX_LEVEL); n++) total += xpToNext(n);
  return total;
}

/** Level for a lifetime XP total, plus progress into the next level (`need` = 0 at max). */
export function levelForXp(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL && rest >= xpToNext(level)) {
    rest -= xpToNext(level);
    level++;
  }
  return { level, into: level >= MAX_LEVEL ? 0 : rest, need: xpToNext(level) };
}

/** Levels gained going from `oldXp` to `newXp` (e.g. [4, 5]). */
export function levelsGained(oldXp: number, newXp: number): number[] {
  const from = levelForXp(oldXp).level;
  const to = levelForXp(newXp).level;
  const out: number[] = [];
  for (let l = from + 1; l <= to; l++) out.push(l);
  return out;
}

/** Reward for reaching a level: 1 Skill Point and 50 × level Scrip. */
export function levelReward(level: number): { skillPoints: number; scrip: number } {
  return { skillPoints: 1, scrip: 50 * level };
}

/**
 * Skill points earned by a level. Players start with 1 at level 1 so the tree
 * is usable from the first visit, then get 1 per level.
 */
export function skillPointsForLevel(level: number): number {
  return Math.max(1, Math.min(level, MAX_LEVEL));
}

export type Unlock =
  | { level: number; kind: 'bench'; tier: number; label: string }
  | { level: number; kind: 'mode'; mode: ModeId; label: string }
  | { level: number; kind: 'boss'; boss: BossId; label: string }
  | { level: number; kind: 'cosmetic'; id: string; label: string };

/** Content unlocked by level (spec §2.1, §6, §7). */
export const LEVEL_UNLOCKS: Unlock[] = [
  { level: 1, kind: 'bench', tier: 1, label: 'Workbench W1' },
  { level: 1, kind: 'mode', mode: 'extraction', label: 'Signal Run' },
  { level: 3, kind: 'mode', mode: 'royale', label: 'Last Signal' },
  { level: 5, kind: 'bench', tier: 2, label: 'Workbench W2' },
  { level: 5, kind: 'mode', mode: 'bossHunt', label: 'Boss Hunt' },
  { level: 5, kind: 'boss', boss: 'hollow_king', label: 'The Hollow King' },
  { level: 8, kind: 'mode', mode: 'defense', label: 'Hold the Line' },
  { level: 10, kind: 'mode', mode: 'heist', label: 'Signal Heist' },
  { level: 12, kind: 'boss', boss: 'maw', label: 'Maw of the Deep' },
  { level: 15, kind: 'bench', tier: 3, label: 'Workbench W3' },
  { level: 20, kind: 'boss', boss: 'dead_signal', label: 'The Dead Signal' },
  { level: 25, kind: 'bench', tier: 4, label: 'Workbench W4' },
  { level: 30, kind: 'cosmetic', id: 'frame_max', label: 'Full Signal frame' },
];

/** Unlocks that arrive exactly at `level` (for the level-up card). */
export const unlocksAt = (level: number) => LEVEL_UNLOCKS.filter((u) => u.level === level);

/** Highest workbench tier a level grants (the campaign can grant more; see campaign.ts). */
export function benchTierForLevel(level: number): number {
  return LEVEL_UNLOCKS.reduce((t, u) => (u.kind === 'bench' && u.level <= level ? Math.max(t, u.tier) : t), 1);
}

export function isModeUnlocked(mode: ModeId, level: number): boolean {
  const u = LEVEL_UNLOCKS.find((x) => x.kind === 'mode' && x.mode === mode);
  return !u || level >= u.level;
}

export function isBossUnlocked(boss: BossId, level: number): boolean {
  const u = LEVEL_UNLOCKS.find((x) => x.kind === 'boss' && x.boss === boss);
  return !u || level >= u.level;
}

// ---------------------------------------------------------------------------
// Skill tree
// ---------------------------------------------------------------------------

export type SkillId =
  | 'quick_hands'
  | 'trap_savvy'
  | 'scrap_sense'
  | 'overclocker'
  | 'turret_whisperer'
  | 'steady_aim'
  | 'fast_fingers'
  | 'deep_pockets'
  | 'boss_breaker'
  | 'last_stand'
  | 'treasure_nose'
  | 'pack_mule'
  | 'field_medic'
  | 'lucky_find'
  | 'signal_booster';
export type SkillRanks = Partial<Record<SkillId, number>>;
export type SkillBranch = 'engineer' | 'raider' | 'scout';

export type SkillDef = {
  id: SkillId;
  branch: SkillBranch;
  tier: 1 | 2 | 3 | 4 | 5;
  name: string;
  icon: string;
  maxRank: number;
  /** What the skill does at rank 1, 2, 3 (cumulative totals). */
  ranks: [string, string, string];
};

export const BRANCH_INFO: Record<SkillBranch, { label: string; icon: string; blurb: string }> = {
  engineer: { label: 'Engineer', icon: '⚙️', blurb: 'Build and trap.' },
  raider: { label: 'Raider', icon: '🎯', blurb: 'Fight.' },
  scout: { label: 'Scout', icon: '🧭', blurb: 'Explore and support.' },
};

export const SKILLS: SkillDef[] = [
  // ⚙️ Engineer
  { id: 'quick_hands', branch: 'engineer', tier: 1, name: 'Quick Hands', icon: '🛠️', maxRank: 3,
    ranks: ['Crafting uses 10% fewer materials.', 'Crafting uses 20% fewer materials.', 'Crafting uses 30% fewer materials.'] },
  { id: 'trap_savvy', branch: 'engineer', tier: 2, name: 'Trap Savvy', icon: '🪤', maxRank: 3,
    ranks: ['3 traps at once, +15% trap damage.', '4 traps at once, +30% trap damage.', '5 traps at once, +45% trap damage.'] },
  { id: 'scrap_sense', branch: 'engineer', tier: 3, name: 'Scrap Sense', icon: '🔩', maxRank: 3,
    ranks: ['10% chance of a bonus material from chests.', '20% chance of a bonus material.', '30% chance of a bonus material.'] },
  { id: 'overclocker', branch: 'engineer', tier: 4, name: 'Overclocker', icon: '🔋', maxRank: 3,
    ranks: ['Gadgets +20% power or time.', 'Gadgets +40% power or time.', 'Gadgets +60% power or time.'] },
  { id: 'turret_whisperer', branch: 'engineer', tier: 5, name: 'Turret Whisperer', icon: '🗼', maxRank: 3,
    ranks: ['Unlocks the Sentry Turret recipe. Turrets +20% HP and damage.', 'Turrets +40% HP and damage.', 'Turrets +60% HP and damage.'] },
  // 🎯 Raider
  { id: 'steady_aim', branch: 'raider', tier: 1, name: 'Steady Aim', icon: '🎯', maxRank: 3,
    ranks: ['+5% weapon damage.', '+10% weapon damage.', '+15% weapon damage.'] },
  { id: 'fast_fingers', branch: 'raider', tier: 2, name: 'Fast Fingers', icon: '✋', maxRank: 3,
    ranks: ['Reload 10% faster.', 'Reload 20% faster.', 'Reload 30% faster.'] },
  { id: 'deep_pockets', branch: 'raider', tier: 3, name: 'Deep Pockets', icon: '🥫', maxRank: 3,
    ranks: ['+10% magazine size.', '+20% magazine size.', '+30% magazine size.'] },
  { id: 'boss_breaker', branch: 'raider', tier: 4, name: 'Boss Breaker', icon: '💥', maxRank: 3,
    ranks: ['+10% damage to bosses.', '+20% damage to bosses.', '+30% damage to bosses.'] },
  { id: 'last_stand', branch: 'raider', tier: 5, name: 'Last Stand', icon: '🫀', maxRank: 3,
    ranks: ['Once a raid, shrug off a knockout at 1 HP. +10 max shield.', '+20 max shield.', '+30 max shield.'] },
  // 🧭 Scout
  { id: 'treasure_nose', branch: 'scout', tier: 1, name: 'Treasure Nose', icon: '👃', maxRank: 3,
    ranks: ['Radar spots chests 8 m farther.', 'Radar spots chests 16 m farther.', 'Radar spots chests 24 m farther.'] },
  { id: 'pack_mule', branch: 'scout', tier: 2, name: 'Pack Mule', icon: '🎒', maxRank: 3,
    ranks: ['+2 backpack slots.', '+4 backpack slots.', '+6 backpack slots.'] },
  { id: 'field_medic', branch: 'scout', tier: 3, name: 'Field Medic', icon: '⛑️', maxRank: 3,
    ranks: ['Meds heal 20% more. Revive 1 s faster.', 'Meds heal 40% more. Revive 2 s faster.', 'Meds heal 60% more. Revive 3 s faster.'] },
  { id: 'lucky_find', branch: 'scout', tier: 4, name: 'Lucky Find', icon: '🍀', maxRank: 3,
    ranks: ['A bit more chest luck.', 'More chest luck.', 'Lots more chest luck.'] },
  { id: 'signal_booster', branch: 'scout', tier: 5, name: 'Signal Booster', icon: '📶', maxRank: 3,
    ranks: ['Extract 2 s faster. Team +10% XP.', 'Extract 4 s faster. Team +20% XP.', 'Extract 6 s faster. Team +30% XP.'] },
];

const SKILL_BY_ID = new Map(SKILLS.map((s) => [s.id, s]));
export const getSkill = (id: SkillId): SkillDef => {
  const s = SKILL_BY_ID.get(id);
  if (!s) throw new Error(`Unknown skill ${id}`);
  return s;
};

/** Respec at the Exchange costs this much Scrip. */
export const RESPEC_COST = 200;

export const rankOf = (ranks: SkillRanks, id: SkillId) => Math.max(0, Math.min(getSkill(id).maxRank, ranks[id] ?? 0));

/** Total points spent across the tree. */
export const pointsSpent = (ranks: SkillRanks) => SKILLS.reduce((n, s) => n + rankOf(ranks, s.id), 0);

/** The skill one tier down in the same branch (the prerequisite), or null for tier 1. */
export function prerequisiteOf(id: SkillId): SkillId | null {
  const s = getSkill(id);
  return SKILLS.find((x) => x.branch === s.branch && x.tier === s.tier - 1)?.id ?? null;
}

/** Why a skill can't be learned right now, or null if it can. */
export function learnBlocker(ranks: SkillRanks, id: SkillId, pointsAvailable: number): string | null {
  const s = SKILL_BY_ID.get(id);
  if (!s) return 'Unknown skill.';
  if (rankOf(ranks, id) >= s.maxRank) return 'Already maxed.';
  if (pointsAvailable < 1) return 'No skill points left.';
  const pre = prerequisiteOf(id);
  if (pre && rankOf(ranks, pre) < 1) return `Needs ${getSkill(pre).name} first.`;
  return null;
}

export const canLearn = (ranks: SkillRanks, id: SkillId, pointsAvailable: number) =>
  learnBlocker(ranks, id, pointsAvailable) === null;

/** Add a rank. Returns the new ranks, or an error. */
export function learn(
  ranks: SkillRanks,
  id: SkillId,
  pointsAvailable: number,
): { ranks: SkillRanks } | { error: string } {
  const error = learnBlocker(ranks, id, pointsAvailable);
  if (error) return { error };
  return { ranks: { ...ranks, [id]: rankOf(ranks, id) + 1 } };
}

/** Avoid 0.30000000000000004 in UI numbers. */
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Lucky Find: each rank adds 0.25 chest luck (about one zone's worth per 4 ranks),
 * which noticeably shifts rolls toward rarer items (see loot.rarityWeights).
 */
export const LUCK_PER_RANK = 0.25;

/** Fold skill ranks into the flat Perks the simulation reads. */
export function perksFor(ranks: SkillRanks): Perks {
  const r = (id: SkillId) => rankOf(ranks, id);
  return {
    ...NO_PERKS,
    craftDiscount: r3(0.1 * r('quick_hands')),
    trapLimit: NO_PERKS.trapLimit + r('trap_savvy'),
    trapDamageMult: r3(1 + 0.15 * r('trap_savvy')),
    bonusMaterialChance: r3(0.1 * r('scrap_sense')),
    gadgetMult: r3(1 + 0.2 * r('overclocker')),
    turret: r('turret_whisperer') >= 1,
    turretMult: r3(1 + 0.2 * r('turret_whisperer')),
    damageMult: r3(1 + 0.05 * r('steady_aim')),
    reloadMult: r3(1 - 0.1 * r('fast_fingers')),
    magMult: r3(1 + 0.1 * r('deep_pockets')),
    bossDamageMult: r3(1 + 0.1 * r('boss_breaker')),
    lastStand: r('last_stand') >= 1,
    extraShield: 10 * r('last_stand'),
    radarBonus: 8 * r('treasure_nose'),
    backpackBonus: 2 * r('pack_mule'),
    medMult: r3(1 + 0.2 * r('field_medic')),
    reviveFaster: r('field_medic'),
    luckBonus: r3(LUCK_PER_RANK * r('lucky_find')),
    extractFaster: 2 * r('signal_booster'),
    xpMult: r3(1 + 0.1 * r('signal_booster')),
  };
}

// ---------------------------------------------------------------------------
// Raid XP (spec §2.1)
// ---------------------------------------------------------------------------

/** XP per takedown by enemy kind. Unknown kinds get DEFAULT_TAKEDOWN_XP. */
export const TAKEDOWN_XP: Record<string, number> = {
  gnat: 15,
  skitter: 15,
  hopper: 20,
  bulwark: 35,
  warden: 60,
  burrower: 30,
  wallcrawler: 25,
  spore: 20,
  leech: 20,
  shade: 40,
  pylon: 35,
};
export const DEFAULT_TAKEDOWN_XP = 20;

export const XP = {
  chest: 10,
  boss: 300,
  extraction: 100,
  pointsPerXp: 10,
  trapKill: 10,
  craft: 5,
  firstRaidToday: 150,
} as const;

export type RaidXpInput = {
  chests: number;
  /** Takedowns by enemy kind, e.g. { gnat: 3, warden: 1 }. */
  takedowns: Partial<Record<string, number>>;
  bossDefeated?: boolean;
  extracted: boolean;
  pointsBanked: number;
  trapKills: number;
  firstRaidToday?: boolean;
  /** Signal Booster (Perks.xpMult; the best on the team). Applied to the whole total. */
  xpMult?: number;
};

export type XpLine = { label: string; xp: number };

/** XP for one raid, with readable lines for the debrief. */
export function xpForRaid(input: RaidXpInput): { total: number; lines: XpLine[] } {
  const lines: XpLine[] = [];
  const add = (label: string, xp: number) => {
    if (xp > 0) lines.push({ label, xp: Math.round(xp) });
  };
  add(`Chests opened ×${input.chests}`, input.chests * XP.chest);
  const kills = Object.entries(input.takedowns) as [string, number | undefined][];
  const takedownXp = kills.reduce((n, [kind, count]) => n + (count ?? 0) * (TAKEDOWN_XP[kind] ?? DEFAULT_TAKEDOWN_XP), 0);
  const takedownCount = kills.reduce((n, [, c]) => n + (c ?? 0), 0);
  add(`Takedowns ×${takedownCount}`, takedownXp);
  if (input.bossDefeated) add('Boss defeated', XP.boss);
  if (input.extracted) add('Extraction', XP.extraction);
  add('Points transmitted', Math.floor(Math.max(0, input.pointsBanked) / XP.pointsPerXp));
  add(`Trap takedowns ×${input.trapKills}`, input.trapKills * XP.trapKill);
  if (input.firstRaidToday) add('First raid of the day', XP.firstRaidToday);
  const base = lines.reduce((n, l) => n + l.xp, 0);
  const mult = input.xpMult ?? 1;
  if (mult !== 1 && base > 0) add('Signal Booster', base * mult - base);
  return { total: lines.reduce((n, l) => n + l.xp, 0), lines };
}
