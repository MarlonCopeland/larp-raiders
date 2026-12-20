/**
 * Campaign: "Forge the New Signal" (spec §10). Five chapters of milestone
 * counters. Chapters complete in order; rewards are unlock keys (plus items for
 * chapter 1) that the profile grants once.
 */
import type { RolledItem } from './loot';
import type { BossId } from './progression';

export type CampaignStats = {
  raids: number;
  extractions: number;
  crafts: number;
  trapsPlaced: number;
  royaleWins: number;
  trades: number;
  bossesDefeated: Partial<Record<BossId, number>>;
};

export const EMPTY_CAMPAIGN: CampaignStats = {
  raids: 0,
  extractions: 0,
  crafts: 0,
  trapsPlaced: 0,
  royaleWins: 0,
  trades: 0,
  bossesDefeated: {},
};

type CounterKey = Exclude<keyof CampaignStats, 'bossesDefeated'>;
export type Goal =
  | { kind: 'count'; key: CounterKey; target: number; label: string }
  | { kind: 'boss'; boss: BossId; target: number; label: string };

/**
 * Unlock keys granted by chapters:
 *  bench:<tier> · bundle:<id> · boss:<id> · cosmetic:<id> · recipes:<id> · title:<id> · story:<id>
 */
export type CampaignUnlock = string;

export type Chapter = {
  n: number;
  title: string;
  /** One CHOIR-7 line, kid-readable. */
  intro: string;
  goals: Goal[];
  reward: { label: string; unlocks: CampaignUnlock[]; items?: RolledItem[] };
};

export const CHAPTERS: Chapter[] = [
  {
    n: 1,
    title: 'Wake Up',
    intro: 'CHOIR-7: The world went quiet. Go out there and make some noise, Tinkerer!',
    goals: [
      { kind: 'count', key: 'raids', target: 3, label: 'Finish 3 Signal Runs' },
      { kind: 'count', key: 'extractions', target: 1, label: 'Extract once' },
    ],
    reward: {
      label: 'Workbench W2 + Trap Starter bundle',
      unlocks: ['bench:2', 'bundle:trap_starter'],
      items: [
        { defId: 'snap_trap', rarity: 'common', tier: 1, qty: 3 },
        { defId: 'shock_mat', rarity: 'uncommon', tier: 1, qty: 2 },
      ],
    },
  },
  {
    n: 2,
    title: 'Tinker',
    intro: 'CHOIR-7: Humans build amazing things when they play. Show me!',
    goals: [
      { kind: 'count', key: 'crafts', target: 5, label: 'Craft 5 items' },
      { kind: 'count', key: 'trapsPlaced', target: 5, label: 'Place 5 traps' },
    ],
    reward: { label: 'Boss Hunt: The Hollow King', unlocks: ['boss:hollow_king', 'mode:bossHunt'] },
  },
  {
    n: 3,
    title: 'Rally',
    intro: 'CHOIR-7: A signal is stronger with friends. Compete, then share!',
    goals: [
      { kind: 'count', key: 'royaleWins', target: 1, label: 'Win a Last Signal' },
      { kind: 'count', key: 'trades', target: 1, label: 'Trade once' },
    ],
    reward: { label: 'Crew banner cosmetics', unlocks: ['cosmetic:crew_banner'] },
  },
  {
    n: 4,
    title: 'Into the Deep',
    intro: 'CHOIR-7: The World Eaters sent heralds. Time to send them home.',
    goals: [
      { kind: 'boss', boss: 'hollow_king', target: 1, label: 'Defeat the Hollow King' },
      { kind: 'boss', boss: 'maw', target: 1, label: 'Defeat the Maw of the Deep' },
    ],
    reward: { label: 'Workbench W4 + Signal Crystal recipes', unlocks: ['bench:4', 'recipes:signal_crystal'] },
  },
  {
    n: 5,
    title: 'New Signal',
    intro: 'CHOIR-7: One voice is left in the dark. Drown it out with yours.',
    goals: [{ kind: 'boss', boss: 'dead_signal', target: 1, label: 'Defeat the Dead Signal' }],
    reward: { label: 'Title: Signalbearer + epilogue', unlocks: ['title:signalbearer', 'story:epilogue'] },
  },
];

export type GoalProgress = { label: string; have: number; target: number; done: boolean };
export type ChapterProgress = {
  chapter: Chapter;
  goals: GoalProgress[];
  /** All goals met AND every earlier chapter done. */
  done: boolean;
  /** Earlier chapters are done, so this one is in play (or done). */
  available: boolean;
  /** 0–1 across all goals. */
  fraction: number;
};

const goalValue = (stats: CampaignStats, g: Goal) =>
  g.kind === 'count' ? stats[g.key] ?? 0 : stats.bossesDefeated[g.boss] ?? 0;

/** Per-chapter progress. Counters are lifetime totals; chapters still complete in order. */
export function progress(stats: CampaignStats): ChapterProgress[] {
  let prevDone = true;
  return CHAPTERS.map((chapter) => {
    const goals = chapter.goals.map((g) => {
      const have = goalValue(stats, g);
      return { label: g.label, have: Math.min(have, g.target), target: g.target, done: have >= g.target };
    });
    const available = prevDone;
    const done = available && goals.every((g) => g.done);
    prevDone = done;
    const fraction = goals.reduce((n, g) => n + g.have / g.target, 0) / goals.length;
    return { chapter, goals, done, available, fraction };
  });
}

/** Chapter numbers completed. */
export const completedChapters = (stats: CampaignStats) => progress(stats).filter((p) => p.done).map((p) => p.chapter.n);

/** Every unlock key earned so far. */
export function campaignUnlocks(stats: CampaignStats): CampaignUnlock[] {
  return progress(stats).flatMap((p) => (p.done ? p.chapter.reward.unlocks : []));
}

/** Workbench tier granted by the campaign (1 if none). */
export function campaignBenchTier(stats: CampaignStats): number {
  return campaignUnlocks(stats).reduce((t, u) => (u.startsWith('bench:') ? Math.max(t, Number(u.slice(6))) : t), 1);
}

export type CampaignEvent =
  | { type: 'raid'; extracted: boolean; royaleWin?: boolean; bossDefeated?: BossId }
  | { type: 'craft'; qty?: number }
  | { type: 'trapPlaced'; qty?: number }
  | { type: 'trade' };

/** Apply one event to the counters (pure). */
export function recordEvent(stats: CampaignStats, event: CampaignEvent): CampaignStats {
  const next: CampaignStats = { ...stats, bossesDefeated: { ...stats.bossesDefeated } };
  switch (event.type) {
    case 'raid':
      next.raids += 1;
      if (event.extracted) next.extractions += 1;
      if (event.royaleWin) next.royaleWins += 1;
      if (event.bossDefeated) next.bossesDefeated[event.bossDefeated] = (next.bossesDefeated[event.bossDefeated] ?? 0) + 1;
      break;
    case 'craft':
      next.crafts += Math.max(1, Math.floor(event.qty ?? 1));
      break;
    case 'trapPlaced':
      next.trapsPlaced += Math.max(1, Math.floor(event.qty ?? 1));
      break;
    case 'trade':
      next.trades += 1;
      break;
  }
  return next;
}

/** Chapters done but not yet claimed (their item rewards still need granting). */
export function newlyCompleted(stats: CampaignStats, claimed: number[]): Chapter[] {
  const done = new Set(completedChapters(stats));
  return CHAPTERS.filter((c) => done.has(c.n) && !claimed.includes(c.n));
}
