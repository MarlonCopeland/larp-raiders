/** Derived view of the profile's progression fields for menus (level, XP into level, Scrip, skill points). */
import { useShallow } from 'zustand/react/shallow';
import { LEVEL_UNLOCKS, levelForXp } from '../../game/progression';
import type { BossId, ModeId, SkillRanks } from '../../game/progression';
import { selectSkillPoints, useProfile } from '../../state/profile';

export type ProfileView = {
  xp: number;
  scrip: number;
  level: number;
  into: number;
  need: number;
  skills: SkillRanks;
  /** Unspent skill points. */
  skillPoints: number;
};

export function readProfileView(s: { xp: number; scrip: number; skills: SkillRanks }): ProfileView {
  const xp = s.xp ?? 0;
  const { level, into, need } = levelForXp(xp);
  const skills = s.skills ?? {};
  return { xp, scrip: s.scrip ?? 0, level, into, need, skills, skillPoints: selectSkillPoints({ xp, skills }) };
}

/** Subscribes to the profile fields the menus show. */
export function useProfileView(): ProfileView {
  const raw = useProfile(useShallow((s) => ({ xp: s.xp, scrip: s.scrip, skills: s.skills })));
  return readProfileView(raw);
}

const DEFAULT_MODE_LEVEL: Record<ModeId, number> = { extraction: 1, royale: 3, bossHunt: 5, defense: 8, heist: 10 };
const DEFAULT_BOSS_LEVEL: Record<BossId, number> = { hollow_king: 5, maw: 12, dead_signal: 20 };

/** Level that unlocks a mode (from LEVEL_UNLOCKS, falling back to the spec defaults). */
export function modeUnlockLevel(mode: string): number {
  const u = LEVEL_UNLOCKS.find((x) => x.kind === 'mode' && x.mode === mode);
  return u?.level ?? DEFAULT_MODE_LEVEL[mode as ModeId] ?? 1;
}

export function bossUnlockLevel(boss: string): number {
  const u = LEVEL_UNLOCKS.find((x) => x.kind === 'boss' && x.boss === boss);
  return u?.level ?? DEFAULT_BOSS_LEVEL[boss as BossId] ?? 1;
}
