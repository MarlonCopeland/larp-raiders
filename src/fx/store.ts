/**
 * Short-lived visual effects shared by the AR scene and the HUD overlay.
 * Positions are map meters (ENU outdoors, room frame indoors) or 'me' (the camera / the player).
 */
import { create } from 'zustand';
import { Vec2 } from '../game/geo';
import { BossId, Surface } from '../game/types';

/** 'me' = the camera, 'muzzle' = the tip of your weapon, 'ahead' = 20 m straight out from the camera. */
export type FxPoint = { at: Vec2; height: number } | 'me' | 'muzzle' | 'ahead';

export type TracerKind = 'bullet' | 'pellets' | 'grenade' | 'laser' | 'heavy' | 'arc' | 'throw' | 'acid' | 'beam';
export type Tracer = { id: number; kind: TracerKind; from: FxPoint; to: FxPoint; color: string; born: number; dur: number };

export type BurstKind =
  | 'spark'
  | 'explosion'
  | 'shield'
  | 'smoke'
  | 'heal'
  | 'snare'
  | 'decoy'
  | 'loot'
  | 'debris'
  // v2
  | 'dust'
  | 'spore'
  | 'rift'
  | 'shock'
  | 'slam'
  | 'beam';
export type Burst = { id: number; kind: BurstKind; at: FxPoint; color: string; born: number; dur: number };

export type FloatText = { id: number; at: FxPoint; text: string; color: string; born: number; big?: boolean };

/** How a freshly spawned enemy arrives (drives the rise / push-out / descend animation). */
export type SpawnFx = { surface: Surface; normal?: Vec2; at: number };

/** A big centered announcement for the HUD ("WAVE 3", "PHASE 2", "STORM CLOSING"). */
export type Banner = { text: string; sub?: string; color: string; at: number; ms: number };

/** Boss name card trigger for the HUD (BOSS_INTRO[bossId] has the name, title and line). */
export type BossIntroCard = { bossId: BossId; at: number; untilAt: number };

export type ScreenFlash = { color: string; at: number; peak: number; ms: number };

type FxState = {
  tracers: Tracer[];
  bursts: Burst[];
  texts: FloatText[];
  /** botId → seq; bumps make that bot flash white. */
  botFlash: Record<string, number>;
  /** botId → time it spotted someone (shows a "!" over it). */
  botAlert: Record<string, number>;
  /** botId → how it arrived (Date.now()). */
  spawnFx: Record<string, SpawnFx>;
  /** trapId → Date.now() of its last shot / pulse (turret recoil, shock flash). */
  trapPulse: Record<string, number>;
  /** Bumps make the boss flash. */
  bossFlash: number;
  /** Date.now() of the last weak-point hit on the boss (reactor/mouth/core flare). */
  bossWeakAt: number;

  // HUD signals (Date.now() times).
  muzzleAt: number;
  hitAt: number;
  /** Your last hit was a weak point / crit. */
  critAt: number;
  killAt: number;
  hurtAt: number;
  hurtAmount: number;
  /** Compass bearing from the player to whatever hurt them, or null. */
  hurtBearing: number | null;
  shieldHitAt: number;
  /** Ion Storm / Dead Signal ring damage (purple tint). */
  zoneHurtAt: number;
  /** Danger incoming at you (boss telegraph on you, emergence next to you): pulsing screen edges. */
  warnAt: number;
  warnUntil: number;
  warnColor: string;
  /** A full-screen color flash (power-ups, revive, boss down). */
  flash: ScreenFlash | null;
  /** Screen shake (slams, knock-ups). */
  shakeAt: number;
  shakeMag: number;
  /** Big centered announcement for the HUD. */
  banner: Banner | null;
  /** Boss intro name card for the HUD. */
  bossIntro: BossIntroCard | null;
  /** Local estimate of when our reload finishes (for the weapon model). */
  reloadUntil: number;
  lastLocalShot: number;

  addTracer(t: Omit<Tracer, 'id' | 'born'>, delayMs?: number): void;
  addBurst(b: Omit<Burst, 'id' | 'born'>, delayMs?: number): void;
  addText(t: Omit<FloatText, 'id' | 'born'>, delayMs?: number): void;
  flashBot(botId: string): void;
  alertBot(botId: string): void;
  markSpawn(botId: string, s: Omit<SpawnFx, 'at'>): void;
  pulseTrap(trapId: string): void;
  showBanner(text: string, color: string, opts?: { sub?: string; ms?: number }): void;
  screenFlash(color: string, peak?: number, ms?: number): void;
  warn(color: string, ms?: number): void;
  shake(mag?: number): void;
  set(p: Partial<FxState>): void;
  prune(now: number): void;
};

let nextId = 1;
const TEXT_MS = 1000;
const SPAWN_KEEP_MS = 4000;
/** botFlash / botAlert / trapPulse entries untouched this long are dropped (well past any flash/alert animation). */
const MAP_KEEP_MS = 10000;
/** botId → Date.now() of its last flash (botFlash holds a sequence number, not a time). */
const flashTouched = new Map<string, number>();

/** Pending delayed effects, cleared by resetFx so nothing from the last raid fires into the next. */
const pending = new Set<ReturnType<typeof setTimeout>>();
const later = (delayMs: number | undefined, fn: () => void) => {
  if (!(delayMs && delayMs > 0)) return fn();
  const id = setTimeout(() => {
    pending.delete(id);
    fn();
  }, delayMs);
  pending.add(id);
};

/** Copy of `m` without the keys whose time (from `at`) is older than `keepMs`, or null if none are. */
function dropOld<V>(m: Record<string, V>, at: (k: string, v: V) => number | undefined, now: number, keepMs: number): Record<string, V> | null {
  let out: Record<string, V> | null = null;
  for (const k in m) {
    const t = at(k, m[k]);
    if (t === undefined || now - t > keepMs) {
      out ??= { ...m };
      delete out[k];
    }
  }
  return out;
}

export const useFx = create<FxState>()((set, get) => ({
  tracers: [],
  bursts: [],
  texts: [],
  botFlash: {},
  botAlert: {},
  spawnFx: {},
  trapPulse: {},
  bossFlash: 0,
  bossWeakAt: 0,
  muzzleAt: 0,
  hitAt: 0,
  critAt: 0,
  killAt: 0,
  hurtAt: 0,
  hurtAmount: 0,
  hurtBearing: null,
  shieldHitAt: 0,
  zoneHurtAt: 0,
  warnAt: 0,
  warnUntil: 0,
  warnColor: '#FF3DA6',
  flash: null,
  shakeAt: 0,
  shakeMag: 0,
  banner: null,
  bossIntro: null,
  reloadUntil: 0,
  lastLocalShot: 0,

  addTracer: (t, delayMs) =>
    later(delayMs, () => set((s) => ({ tracers: [...s.tracers.slice(-24), { ...t, id: nextId++, born: Date.now() }] }))),
  addBurst: (b, delayMs) =>
    later(delayMs, () => set((s) => ({ bursts: [...s.bursts.slice(-16), { ...b, id: nextId++, born: Date.now() }] }))),
  addText: (t, delayMs) =>
    later(delayMs, () => set((s) => ({ texts: [...s.texts.slice(-12), { ...t, id: nextId++, born: Date.now() }] }))),
  flashBot: (botId) => {
    flashTouched.set(botId, Date.now());
    set((s) => ({ botFlash: { ...s.botFlash, [botId]: (s.botFlash[botId] ?? 0) + 1 } }));
  },
  alertBot: (botId) => set((s) => ({ botAlert: { ...s.botAlert, [botId]: Date.now() } })),
  markSpawn: (botId, sp) => set((s) => ({ spawnFx: { ...s.spawnFx, [botId]: { ...sp, at: Date.now() } } })),
  pulseTrap: (trapId) => set((s) => ({ trapPulse: { ...s.trapPulse, [trapId]: Date.now() } })),
  showBanner: (text, color, opts) => set({ banner: { text, color, sub: opts?.sub, at: Date.now(), ms: opts?.ms ?? 2600 } }),
  screenFlash: (color, peak = 0.35, ms = 500) => set({ flash: { color, peak, ms, at: Date.now() } }),
  warn: (color, ms = 1500) => {
    const now = Date.now();
    set({ warnAt: now, warnUntil: now + ms, warnColor: color });
  },
  shake: (mag = 8) => set({ shakeAt: Date.now(), shakeMag: mag }),
  set: (p) => set(p),
  prune: (now) => {
    const s = get();
    const tracers = s.tracers.filter((t) => now - t.born < t.dur + 80);
    const bursts = s.bursts.filter((b) => now - b.born < b.dur);
    const texts = s.texts.filter((t) => now - t.born < TEXT_MS);
    const patch: Partial<FxState> = {};
    // Only replace the arrays that changed, so unchanged lists keep their identity (no re-render).
    if (tracers.length !== s.tracers.length) patch.tracers = tracers;
    if (bursts.length !== s.bursts.length) patch.bursts = bursts;
    if (texts.length !== s.texts.length) patch.texts = texts;
    const spawnFx = dropOld(s.spawnFx, (_k, v) => v.at, now, SPAWN_KEEP_MS);
    if (spawnFx) patch.spawnFx = spawnFx;
    const botFlash = dropOld(s.botFlash, (k) => flashTouched.get(k), now, MAP_KEEP_MS);
    if (botFlash) {
      patch.botFlash = botFlash;
      for (const k of flashTouched.keys()) if (!(k in botFlash)) flashTouched.delete(k);
    }
    const botAlert = dropOld(s.botAlert, (_k, v) => v, now, MAP_KEEP_MS);
    if (botAlert) patch.botAlert = botAlert;
    const trapPulse = dropOld(s.trapPulse, (_k, v) => v, now, MAP_KEEP_MS);
    if (trapPulse) patch.trapPulse = trapPulse;
    if (s.banner && now - s.banner.at > s.banner.ms + 500) patch.banner = null;
    if (Object.keys(patch).length) set(patch);
  },
}));

export const resetFx = () => {
  for (const id of pending) clearTimeout(id);
  pending.clear();
  flashTouched.clear();
  useFx.setState({
    tracers: [],
    bursts: [],
    texts: [],
    botFlash: {},
    botAlert: {},
    spawnFx: {},
    trapPulse: {},
    hurtBearing: null,
    reloadUntil: 0,
    banner: null,
    bossIntro: null,
    flash: null,
    warnUntil: 0,
  });
};
