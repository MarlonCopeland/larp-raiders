import { walkable } from './layout';
/**
 * Game modes (spec §7) as hooks over the one shared simulation.
 *   setup   — once, at startRaid (after the map is built);
 *   onTick  — every tick;
 *   isOver  — should the raid end now?
 *   winner  — winning crew id, 'team' for a co-op win, or null;
 *   won / banks — per-player outcome for raidResults.
 */
import { spawnBoss } from './bosses';
import { activeIn, crewOf, damagePlayer, emit } from './combat';
import { emergeEnemy, scheduleEmergence } from './emergence';
import { Vec2, dist, pointInRing } from './geo';
import { Rng } from './rng';
import { BotKind, GameMode, PlayerState, RaidState, ZoneCircle } from './types';

export type ModeHooks = {
  label: string;
  /** Uses the Lift Beacon for extraction. */
  beacon: boolean;
  /** Downed players can reboot by walking to camp. */
  campReboot: boolean;
  /** Bots respawn and the vanguard wanders in on its own. */
  ambient: boolean;
  setup(s: RaidState, now: number, rng: Rng): void;
  onTick(s: RaidState, now: number, dt: number, rng: Rng): void;
  isOver(s: RaidState, now: number): boolean;
  winner(s: RaidState): string | null;
  won(s: RaidState, p: PlayerState): boolean;
  /** Does this player's backpack get transmitted to their stash? */
  banks(s: RaidState, p: PlayerState): boolean;
};

/** A time far in the future, JSON-safe (Infinity doesn't survive snapshots). */
export const NEVER = 8.64e15;
export const ROYALE_OUT_MS = 30_000;
export const PVP_WEAPON_MULT = 0.35;
export const HEIST_CORES = 5;
export const HEIST_SCORE_RANGE = 6;
export const CORE_PICKUP_RANGE = 1.5;
export const RELAY_HP = 500;
export const WAVE_MS = 45_000;
export const WAVES = 5;
export const BOSS_HUNT_SCAVENGE_MS = 5 * 60_000;

const everyoneDone = (s: RaidState) => {
  const ps = Object.values(s.players);
  return ps.length > 0 && ps.every((p) => p.extracted || p.out);
};

// ---- Signal Run (extraction) ----
const extraction: ModeHooks = {
  label: 'Signal Run',
  beacon: true,
  campReboot: true,
  ambient: true,
  setup() {},
  onTick() {},
  isOver: (s, now) => now >= s.endsAt || everyoneDone(s),
  winner: () => null,
  won: (_s, p) => p.extracted,
  banks: (_s, p) => p.extracted,
};

// ---- Last Signal (Battle Royale) ----
/** Stage table (spec §7.2): hold seconds, close-to fraction of R, close seconds, storm DPS. */
export const ZONE_STAGES = [
  { hold: 60, frac: 0.7, close: 45, dps: 2 },
  { hold: 45, frac: 0.45, close: 40, dps: 4 },
  { hold: 40, frac: 0.25, close: 35, dps: 6 },
  { hold: 30, frac: 0.1, close: 30, dps: 8 },
];
export const FINAL_ZONE_DPS = 10;

function nextCircle(cur: ZoneCircle, radius: number, rng: Rng, s?: RaidState): ZoneCircle {
  const grid = s?.layout?.grid;
  for (let i = 0; i < (grid ? 30 : 1); i++) {
    const off = pointInRing(rng.next, 0, Math.max(0, cur.radius - radius));
    const center = { x: cur.center.x + off.x, y: cur.center.y + off.y };
    // House maps: the safe zone must end on real, open floor.
    if (walkable(grid, center)) return { center, radius };
  }
  const fallback = s?.arena?.center ?? cur.center;
  return { center: { ...fallback }, radius };
}

/** Crews that still have someone in the fight. */
export function crewsAlive(s: RaidState): string[] {
  return [...new Set(Object.values(s.players).filter((p) => !p.out && !p.extracted).map(crewOf))];
}

function tickZone(s: RaidState, now: number, rng: Rng) {
  const z = s.zone;
  if (!z) return;
  if (z.status === 'hold' && now >= z.stageUntil && z.next) {
    const st = ZONE_STAGES[z.stage - 1];
    z.status = 'closing';
    z.closingFrom = { center: { ...z.center }, radius: z.radius, at: now, until: now + st.close * 1000 };
    z.stageUntil = z.closingFrom.until;
    emit(s, 'zoneStage', 'The zone is closing!', { stage: 'closing', to: { ...z.next.center }, radius: z.next.radius, untilAt: z.stageUntil });
  }
  if (z.status === 'closing' && z.closingFrom && z.next) {
    const from = z.closingFrom;
    const f = Math.min(1, (now - from.at) / Math.max(1, from.until - from.at));
    z.center = { x: from.center.x + (z.next.center.x - from.center.x) * f, y: from.center.y + (z.next.center.y - from.center.y) * f };
    z.radius = from.radius + (z.next.radius - from.radius) * f;
    if (f >= 1) {
      z.center = { ...z.next.center };
      z.radius = z.next.radius;
      z.closingFrom = undefined;
      z.stage += 1;
      if (z.stage > ZONE_STAGES.length) {
        z.status = 'final';
        z.next = undefined;
        z.dps = FINAL_ZONE_DPS;
        z.stageUntil = NEVER;
        emit(s, 'zoneStage', 'Final zone! Last crew standing wins!', { stage: 'final', to: { ...z.center }, radius: z.radius });
      } else {
        const st = ZONE_STAGES[z.stage - 1];
        z.status = 'hold';
        z.dps = st.dps;
        z.stageUntil = now + st.hold * 1000;
        z.next = nextCircle(z, s.settings.radius * st.frac, rng, s);
        emit(s, 'zoneStage', `Zone ${z.stage}: the next circle is marked.`, { stage: z.stage, to: { ...z.next.center }, radius: z.next.radius, untilAt: z.stageUntil });
        // A Choir Cache falls at the next zone's center.
        scheduleEmergence(s, 'cache', z.next.center, 'sky', now, { delayMs: 5000 });
      }
    }
  }
  // Ion Storm: shields don't help outside the zone.
  if (now >= z.nextPulseAt) {
    z.nextPulseAt = now + 1000;
    const outside = activeIn(s).filter((p) => !p.downed && dist(p.pos, z.center) > z.radius);
    for (const p of outside) damagePlayer(s, p, z.dps, now, { ignoreShield: true });
    if (outside.length) emit(s, 'zoneDamage', '', { amount: z.dps, playerIds: outside.map((p) => p.id), to: { ...z.center }, radius: z.radius });
  }
}

const royale: ModeHooks = {
  label: 'Last Signal',
  beacon: false,
  campReboot: false,
  ambient: true,
  setup(s, now, rng) {
    s.settings.pvp = true;
    s.beaconRevealAt = NEVER;
    s.targetBotCount = Math.ceil(s.targetBotCount / 2);
    s.bots = s.bots.slice(0, s.targetBotCount);
    const R = s.settings.radius;
    const first = { center: { x: 0, y: 0 }, radius: R };
    const next = nextCircle(first, R * ZONE_STAGES[0].frac, rng, s);
    s.zone = { ...first, next, stage: 1, status: 'hold', stageUntil: now + ZONE_STAGES[0].hold * 1000, dps: ZONE_STAGES[0].dps, nextPulseAt: now + 1000 };
    emit(s, 'zoneStage', 'The Ion Storm is coming. Stay inside the zone!', { stage: 1, to: { ...next.center }, radius: next.radius, untilAt: s.zone.stageUntil });
    scheduleEmergence(s, 'cache', next.center, 'sky', now, { delayMs: 5000 });
  },
  onTick(s, now, _dt, rng) {
    tickZone(s, now, rng);
    // Downed too long → out.
    for (const p of Object.values(s.players)) {
      if (p.downed && !p.out && now - p.downedAt >= ROYALE_OUT_MS) {
        p.out = true;
        emit(s, 'out', `${p.name} is out!`, { playerId: p.id, crew: crewOf(p), to: { ...p.pos } });
      }
    }
  },
  isOver(s, now) {
    if (now >= s.endsAt) return true;
    const crews = new Set(Object.values(s.players).map(crewOf));
    const alive = crewsAlive(s);
    return crews.size >= 2 ? alive.length <= 1 : alive.length === 0;
  },
  winner(s) {
    const alive = crewsAlive(s);
    if (alive.length <= 1) return alive[0] ?? null;
    // Time ran out: most players still standing, then score.
    const rank = (crew: string) => {
      const ps = Object.values(s.players).filter((p) => crewOf(p) === crew);
      return ps.filter((p) => !p.out && !p.downed).length * 1e6 + ps.reduce((n, p) => n + p.score, 0);
    };
    return [...alive].sort((a, b) => rank(b) - rank(a))[0];
  },
  won: (s, p) => !!s.winner && crewOf(p) === s.winner,
  banks: (s, p) => !!s.winner && crewOf(p) === s.winner && !p.out,
};

// ---- Boss Hunt ----
const bossHunt: ModeHooks = {
  label: 'Boss Hunt',
  beacon: true,
  campReboot: true,
  ambient: true,
  setup(s, now) {
    s.bossSpawnAt = now + Math.min(BOSS_HUNT_SCAVENGE_MS, (s.settings.durationSec * 1000) / 3);
    s.beaconRevealAt = NEVER; // the Lift opens once the boss is down
  },
  onTick(s, now) {
    if (!s.boss && !s.bossDefeated && now >= (s.bossSpawnAt ?? NEVER)) spawnBoss(s, s.settings.bossId ?? 'hollow_king', s.arena.center, now);
    if (s.bossDefeated && s.beaconRevealAt === NEVER) {
      s.beaconRevealAt = now;
      s.endsAt = Math.min(s.endsAt, now + 3 * 60_000);
      emit(s, 'beacon', 'Boss down! The Lift Beacon is live — extract!', { to: { ...s.beacon } });
    }
  },
  isOver: (s, now) => now >= s.endsAt || everyoneDone(s),
  winner: (s) => (s.bossDefeated ? 'team' : null),
  won: (s) => !!s.bossDefeated,
  banks: (_s, p) => p.extracted,
};

// ---- Hold the Line (defense) ----
const WAVE_KINDS: [BotKind, number][][] = [
  [['gnat', 4], ['skitter', 2]],
  [['gnat', 3], ['hopper', 3], ['burrower', 1]],
  [['hopper', 3], ['burrower', 2], ['wallcrawler', 2]],
  [['hopper', 2], ['bulwark', 1], ['burrower', 2], ['wallcrawler', 2], ['shade', 1]],
  [['bulwark', 2], ['burrower', 2], ['wallcrawler', 2], ['shade', 2], ['warden', 1]],
];

function spawnWave(s: RaidState, now: number, rng: Rng) {
  s.wave = (s.wave ?? 0) + 1;
  const wave = s.wave;
  if (wave > WAVES) {
    const a = rng.range(0, Math.PI * 2);
    const r = s.settings.radius * 0.3;
    const pos: Vec2 = { x: s.arena.center.x + Math.cos(a) * r, y: s.arena.center.y + Math.sin(a) * r };
    emit(s, 'wave', 'BOSS WAVE! Protect the Relay!', { wave, stage: 'boss' });
    spawnBoss(s, s.settings.bossId ?? 'hollow_king', pos, now);
    s.nextWaveAt = NEVER;
    return;
  }
  const players = Math.max(1, Object.keys(s.players).length);
  const count = 2 + wave * 2 + (players - 1);
  emit(s, 'wave', `Wave ${wave} of ${WAVES}!`, { wave, amount: count, untilAt: now + WAVE_MS });
  for (let i = 0; i < count; i++) {
    const kind = rng.weighted(WAVE_KINDS[wave - 1]);
    // Waves come in from the edges.
    const a = rng.range(0, Math.PI * 2);
    const edge = { x: Math.cos(a) * s.settings.radius * 0.85, y: Math.sin(a) * s.settings.radius * 0.85 };
    emergeEnemy(s, rng, kind, now, edge, { wave, delayMs: 1500 + i * 200 });
  }
  s.nextWaveAt = now + WAVE_MS;
}

const defense: ModeHooks = {
  label: 'Hold the Line',
  beacon: false,
  campReboot: true,
  ambient: false,
  setup(s, now) {
    s.relay = { pos: { ...s.arena.center }, hp: RELAY_HP, maxHp: RELAY_HP };
    s.wave = 0;
    s.nextWaveAt = now + 20_000;
    s.bots = [];
    s.targetBotCount = 0;
    s.beaconRevealAt = NEVER;
    emit(s, 'info', 'Defend the Choir Relay! First wave in 20 s — set your traps!', { to: { ...s.relay.pos } });
  },
  onTick(s, now, _dt, rng) {
    // The next wave waits for the crew to (mostly) clear this one, up to half a wave longer,
    // so waves don't pile on top of each other.
    const due = s.nextWaveAt ?? NEVER;
    const left = s.bots.filter((b) => b.wave !== undefined).length + s.emergences.length;
    if (s.relay && s.relay.hp > 0 && now >= due && (left <= 2 || now >= due + WAVE_MS / 2)) spawnWave(s, now, rng);
  },
  isOver(s, now) {
    if (now >= s.endsAt || !s.relay || s.relay.hp <= 0) return true;
    return (s.wave ?? 0) > WAVES && !!s.bossDefeated && !s.bots.some((b) => b.wave !== undefined) && !s.emergences.length;
  },
  winner: (s) => (s.relay && s.relay.hp > 0 && ((s.wave ?? 0) > WAVES ? !!s.bossDefeated : true) ? 'team' : null),
  won: (s) => s.winner === 'team',
  banks: (s, p) => s.winner === 'team' && !p.out,
};

// ---- Signal Heist (capture) ----
const heist: ModeHooks = {
  label: 'Signal Heist',
  beacon: false,
  campReboot: true,
  ambient: true,
  setup(s, _now, rng) {
    s.beaconRevealAt = NEVER;
    s.crewScores = {};
    for (const p of Object.values(s.players)) s.crewScores[crewOf(p)] = 0;
    const r = Math.max(1.5, s.settings.radius * 0.2);
    s.cores = Array.from({ length: HEIST_CORES }, (_, i) => {
      const off = pointInRing(rng.next, 0, r);
      return { id: `core${i}`, pos: { x: s.arena.center.x + off.x, y: s.arena.center.y + off.y } };
    });
  },
  onTick(s) {
    for (const p of activeIn(s)) {
      if (p.downed) continue;
      if (!p.carryingCore) {
        const core = s.cores?.find((c) => !c.carrier && !c.scoredBy && dist(c.pos, p.pos) <= CORE_PICKUP_RANGE);
        if (core) {
          core.carrier = p.id;
          p.carryingCore = core.id;
          emit(s, 'coreTaken', `${p.name} grabbed a Signal Core!`, { playerId: p.id, id: core.id, to: { ...core.pos }, team: p.team, crew: crewOf(p) });
        }
        continue;
      }
      const core = s.cores?.find((c) => c.id === p.carryingCore);
      if (!core) {
        p.carryingCore = undefined;
        continue;
      }
      core.pos = { ...p.pos };
      if (dist(p.pos, s.camps[p.team]) <= HEIST_SCORE_RANGE) {
        const crew = crewOf(p);
        core.carrier = undefined;
        core.scoredBy = crew;
        p.carryingCore = undefined;
        s.crewScores[crew] = (s.crewScores[crew] ?? 0) + 1;
        p.score += 100;
        emit(s, 'coreScored', `${p.name} delivered a Signal Core!`, { playerId: p.id, id: core.id, to: { ...p.pos }, team: p.team, crew, amount: s.crewScores[crew] });
      }
    }
  },
  isOver: (s, now) => now >= s.endsAt || (s.cores ?? []).every((c) => !!c.scoredBy),
  winner(s) {
    const ranked = Object.entries(s.crewScores).sort((a, b) => b[1] - a[1]);
    if (!ranked.length || ranked[0][1] === 0 || (ranked[1] && ranked[1][1] === ranked[0][1])) return null;
    return ranked[0][0];
  },
  won: (s, p) => !!s.winner && crewOf(p) === s.winner,
  banks: (_s, p) => !p.downed && !p.out,
};

export const MODES: Record<GameMode, ModeHooks> = { extraction, royale, bossHunt, defense, heist };
export const modeOf = (s: RaidState): ModeHooks => MODES[s.mode ?? 'extraction'] ?? extraction;
