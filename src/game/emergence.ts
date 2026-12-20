/**
 * Emergence: World Eater things never just pop in. Every arrival is two steps —
 * an `emerge` telegraph (crack in the ground, rift on a wall, beam from the sky)
 * and then a `spawn` EMERGE_MS later — so players always get a warning.
 */
import { BOT_INFO, VANGUARD_KINDS, makeBot } from './bots';
import { activeIn, emit } from './combat';
import { Vec2, dist, pointInRing } from './geo';
import { walkable } from './layout';
import { bestRarity, rollChest } from './loot';
import { Rng } from './rng';
import { BotKind, EmergeKind, Emergence, RaidState, Surface } from './types';

export const EMERGE_MS = 1500;

export type EmergeOpts = { normal?: Vec2; delayMs?: number; bossAdd?: boolean; wave?: number };

/** Queue something to come out at `pos` and tell clients where and when. */
export function scheduleEmergence(s: RaidState, kind: EmergeKind, pos: Vec2, surface: Surface, now: number, opts: EmergeOpts = {}): Emergence {
  const id = `e${s.eventSeq}_${s.emergences.length}`;
  const em: Emergence = {
    id,
    at: now,
    spawnAt: now + (opts.delayMs ?? EMERGE_MS),
    pos: { ...pos },
    surface,
    kind,
    normal: opts.normal,
    bossAdd: opts.bossAdd,
    wave: opts.wave,
  };
  s.emergences.push(em);
  emit(s, 'emerge', '', { id, emergeKind: kind, surface, to: { ...pos }, normal: opts.normal, untilAt: em.spawnAt, wave: opts.wave });
  return em;
}

/** Spawn everything whose telegraph has run out. */
export function processEmergences(s: RaidState, now: number, rng: Rng) {
  const due = s.emergences.filter((e) => e.spawnAt <= now);
  if (!due.length) return;
  s.emergences = s.emergences.filter((e) => e.spawnAt > now);
  for (const em of due) {
    if (em.botId) {
      // A burrower coming back up.
      const bot = s.bots.find((b) => b.id === em.botId);
      if (!bot) continue;
      bot.pos = { ...em.pos };
      bot.burrowedUntil = undefined;
      bot.nextAttackAt = 0;
      emit(s, 'spawn', '', { id: em.id, botId: bot.id, botKind: bot.kind, emergeKind: bot.kind, surface: em.surface, to: { ...em.pos }, stage: 'resurface' });
      continue;
    }
    if (em.kind === 'cache') {
      const items = rollChest(rng, 'armored', 2.5);
      const chest = { id: `drop${s.eventSeq}`, kind: 'armored' as const, pos: { ...em.pos }, zone: 2, items, rarity: bestRarity(items), opened: false };
      s.chests.push(chest);
      emit(s, 'spawn', 'A Choir Cache dropped!', { id: chest.id, emergeKind: 'cache', surface: em.surface, to: { ...em.pos } });
      continue;
    }
    if (!(em.kind in BOT_INFO)) continue; // bosses arrive through bosses.ts
    const kind = em.kind as BotKind;
    const bot = makeBot(`v${s.eventSeq}_${em.id}`, kind, { ...em.pos }, s.settings.difficulty);
    if (em.bossAdd) bot.bossAdd = true;
    if (em.wave !== undefined) bot.wave = em.wave;
    s.bots.push(bot);
    emit(s, 'spawn', '', { id: em.id, botId: bot.id, botKind: kind, emergeKind: kind, surface: em.surface, to: { ...em.pos }, normal: em.normal, wave: em.wave });
  }
}

/** A random walkable point in a ring around `around` (default the map center), kept inside the play circle. */
export function randomOpenPoint(s: RaidState, rng: Rng, rMin: number, rMax: number, around: Vec2 = { x: 0, y: 0 }): Vec2 {
  const R = s.settings.radius * 0.95;
  let last: Vec2 = { ...around };
  for (let i = 0; i < 20; i++) {
    const off = pointInRing(rng.next, rMin, rMax);
    let p = { x: around.x + off.x, y: around.y + off.y };
    const d = Math.hypot(p.x, p.y);
    if (d > R) p = { x: (p.x / d) * R, y: (p.y / d) * R };
    last = p;
    if (walkable(s.layout?.grid, p)) return p;
  }
  if (s.groundSpawns.length) return { ...rng.pick(s.groundSpawns) };
  return last;
}

/**
 * Pick where something emerges from a surface.
 * - wall: a scanned wall point (House Raid), else an outdoor "rift" on the play-area edge facing the center;
 * - ground: open floor a few meters from `near` (or a planned ground spawn);
 * - sky: anywhere open near `near`.
 */
export function emergePoint(s: RaidState, rng: Rng, surface: Surface, near?: Vec2): { pos: Vec2; normal?: Vec2 } {
  if (surface === 'wall') {
    if (s.wallSpawns.length) {
      const sorted = near ? [...s.wallSpawns].sort((a, b) => dist(a.pos, near) - dist(b.pos, near)) : s.wallSpawns;
      const w = rng.pick(sorted.slice(0, Math.max(1, Math.min(3, sorted.length))));
      return { pos: { x: w.pos.x + w.normal.x * 0.3, y: w.pos.y + w.normal.y * 0.3 }, normal: { ...w.normal } };
    }
    const base = near ? Math.atan2(near.y, near.x) : rng.range(0, Math.PI * 2);
    const a = base + rng.range(-0.6, 0.6);
    const R = s.settings.radius * 0.92;
    return { pos: { x: Math.cos(a) * R, y: Math.sin(a) * R }, normal: { x: -Math.cos(a), y: -Math.sin(a) } };
  }
  if (surface === 'ground' && !near && s.groundSpawns.length) return { pos: { ...rng.pick(s.groundSpawns) } };
  return { pos: randomOpenPoint(s, rng, near ? 3 : 0, near ? 7 : s.settings.radius * 0.8, near) };
}

/** Schedule one enemy of `kind` emerging from its natural surface near `near`. */
export function emergeEnemy(s: RaidState, rng: Rng, kind: BotKind, now: number, near?: Vec2, opts: EmergeOpts = {}): Emergence {
  const surface: Surface = kind === 'shade' ? (rng.chance(0.5) ? 'wall' : 'ground') : BOT_INFO[kind].surface ?? 'ground';
  const spot = emergePoint(s, rng, surface, near);
  return scheduleEmergence(s, kind, spot.pos, surface, now, { ...opts, normal: spot.normal ?? opts.normal });
}

const AMBIENT_WEIGHTS: [BotKind, number][] = [
  ['burrower', 4],
  ['wallcrawler', 3],
  ['leech', 2],
  ['spore', 2],
  ['shade', 1],
];

/** Every so often the vanguard pushes through near a random raider. */
export function tickAmbientEmergence(s: RaidState, now: number, rng: Rng) {
  if (now < s.nextEmergeAt) return;
  const interval = Math.max(30_000, 75_000 - s.threat * 9_000);
  s.nextEmergeAt = now + interval;
  if (s.threat < 2 && s.mode === 'extraction') return; // tiny backyard raids stay classic
  const vanguard = s.bots.filter((b) => VANGUARD_KINDS.includes(b.kind) && !b.bossAdd).length;
  if (vanguard >= 2 + s.threat) return;
  const players = activeIn(s).filter((p) => !p.downed);
  if (!players.length) return;
  const near = rng.pick(players).pos;
  emergeEnemy(s, rng, rng.weighted(AMBIENT_WEIGHTS), now, near);
}
