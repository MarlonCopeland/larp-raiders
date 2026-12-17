/**
 * Short-lived visual effects shared by the AR scene and the HUD overlay.
 * Positions are map meters (ENU) or 'me' (the camera / the player).
 */
import { create } from 'zustand';
import { Vec2 } from '../game/geo';

/** 'me' = the camera, 'muzzle' = the tip of your weapon, 'ahead' = 20 m straight out from the camera. */
export type FxPoint = { at: Vec2; height: number } | 'me' | 'muzzle' | 'ahead';

export type TracerKind = 'bullet' | 'pellets' | 'grenade' | 'laser' | 'heavy' | 'arc' | 'throw';
export type Tracer = { id: number; kind: TracerKind; from: FxPoint; to: FxPoint; color: string; born: number; dur: number };

export type BurstKind = 'spark' | 'explosion' | 'shield' | 'smoke' | 'heal' | 'snare' | 'decoy' | 'loot' | 'debris';
export type Burst = { id: number; kind: BurstKind; at: FxPoint; color: string; born: number; dur: number };

export type FloatText = { id: number; at: FxPoint; text: string; color: string; born: number };

type FxState = {
  tracers: Tracer[];
  bursts: Burst[];
  texts: FloatText[];
  /** botId → seq; bumps make that bot flash white. */
  botFlash: Record<string, number>;
  /** botId → time it spotted someone (shows a "!" over it). */
  botAlert: Record<string, number>;

  // HUD signals (Date.now() times).
  muzzleAt: number;
  hitAt: number;
  killAt: number;
  hurtAt: number;
  hurtAmount: number;
  /** Compass bearing from the player to whatever hurt them, or null. */
  hurtBearing: number | null;
  shieldHitAt: number;
  /** Local estimate of when our reload finishes (for the weapon model). */
  reloadUntil: number;
  lastLocalShot: number;

  addTracer(t: Omit<Tracer, 'id' | 'born'>, delayMs?: number): void;
  addBurst(b: Omit<Burst, 'id' | 'born'>, delayMs?: number): void;
  addText(t: Omit<FloatText, 'id' | 'born'>, delayMs?: number): void;
  flashBot(botId: string): void;
  alertBot(botId: string): void;
  set(p: Partial<FxState>): void;
  prune(now: number): void;
};

let nextId = 1;
const TEXT_MS = 1000;

const later = (delayMs: number | undefined, fn: () => void) => (delayMs && delayMs > 0 ? setTimeout(fn, delayMs) : fn());

export const useFx = create<FxState>()((set, get) => ({
  tracers: [],
  bursts: [],
  texts: [],
  botFlash: {},
  botAlert: {},
  muzzleAt: 0,
  hitAt: 0,
  killAt: 0,
  hurtAt: 0,
  hurtAmount: 0,
  hurtBearing: null,
  shieldHitAt: 0,
  reloadUntil: 0,
  lastLocalShot: 0,

  addTracer: (t, delayMs) =>
    later(delayMs, () => set((s) => ({ tracers: [...s.tracers.slice(-24), { ...t, id: nextId++, born: Date.now() }] }))),
  addBurst: (b, delayMs) =>
    later(delayMs, () => set((s) => ({ bursts: [...s.bursts.slice(-16), { ...b, id: nextId++, born: Date.now() }] }))),
  addText: (t, delayMs) =>
    later(delayMs, () => set((s) => ({ texts: [...s.texts.slice(-12), { ...t, id: nextId++, born: Date.now() }] }))),
  flashBot: (botId) => set((s) => ({ botFlash: { ...s.botFlash, [botId]: (s.botFlash[botId] ?? 0) + 1 } })),
  alertBot: (botId) => set((s) => ({ botAlert: { ...s.botAlert, [botId]: Date.now() } })),
  set: (p) => set(p),
  prune: (now) => {
    const s = get();
    const tracers = s.tracers.filter((t) => now - t.born < t.dur + 80);
    const bursts = s.bursts.filter((b) => now - b.born < b.dur);
    const texts = s.texts.filter((t) => now - t.born < TEXT_MS);
    if (tracers.length !== s.tracers.length || bursts.length !== s.bursts.length || texts.length !== s.texts.length) {
      set({ tracers, bursts, texts });
    }
  },
}));

export const resetFx = () =>
  useFx.setState({ tracers: [], bursts: [], texts: [], botFlash: {}, botAlert: {}, hurtBearing: null, reloadUntil: 0 });
