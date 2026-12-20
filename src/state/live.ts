import { create } from 'zustand';
import { Vec2 } from '../game/geo';
import { TargetKind } from '../game/types';

/** What the AR crosshair is on: a bot, the boss (maybe its weak point), a rift, a barrel or an enemy player. */
export type AimTarget = { targetId: string; targetKind: TargetKind; weakPoint: boolean };

/** Fast-changing local values shared between the raid HUD and the AR scene. */
type LiveState = {
  myEnu: Vec2 | null;
  heading: number;
  accuracy: number | null;
  /** Bot the crosshair is on (from the AR scene), used by the Fire button. */
  aimedBotId: string | null;
  /** Anything the crosshair is on (from the AR scene). aimedBotId mirrors it for bots. */
  aim: AimTarget | null;
  /** Date.now() of the AR scene's last aim check (aim is stale when the AR view isn't running). */
  aimAt: number;
  set(p: Partial<Omit<LiveState, 'set'>>): void;
};

const LIVE_DEFAULTS = { myEnu: null, heading: 0, accuracy: null, aimedBotId: null, aim: null, aimAt: 0 } as const;

export const useLive = create<LiveState>()((set) => ({
  ...LIVE_DEFAULTS,
  set: (p) => set(p),
}));

/** Forget the last raid's position and aim (called whenever a raid starts or ends). */
export const resetLive = () => useLive.getState().set({ ...LIVE_DEFAULTS });
