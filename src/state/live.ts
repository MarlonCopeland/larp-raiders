import { create } from 'zustand';
import { Vec2 } from '../game/geo';

/** Fast-changing local values shared between the raid HUD and the AR scene. */
type LiveState = {
  myEnu: Vec2 | null;
  heading: number;
  accuracy: number | null;
  /** Bot the crosshair is on (from the AR scene), used by the Fire button. */
  aimedBotId: string | null;
  set(p: Partial<Omit<LiveState, 'set'>>): void;
};

export const useLive = create<LiveState>()((set) => ({
  myEnu: null,
  heading: 0,
  accuracy: null,
  aimedBotId: null,
  set: (p) => set(p),
}));
