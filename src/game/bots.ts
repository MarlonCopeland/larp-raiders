import { Vec2, dist, moveToward, pointInRing } from './geo';
import { WalkGrid, walkable } from './layout';
import { Rng } from './rng';
import { Bot, BotKind, Chest, DIFFICULTY_MULT, Decoy, Difficulty, PlayerState, Surface } from './types';

export type BotInfo = {
  label: string;
  hp: number;
  speed: number;
  dps: number;
  /** Seconds between shots. Damage per shot = dps × interval. */
  interval: number;
  reach: number;
  aggro: number;
  color: string;
  points: number;
  blurb: string;
  /** World Eater vanguard (emerges instead of walking in). */
  vanguard?: boolean;
  /** Where a vanguard enemy emerges from. */
  surface?: Surface;
};

export const BOT_INFO: Record<BotKind, BotInfo> = {
  gnat: { label: 'Gnat', interval: 0.8, hp: 30, speed: 1.4, dps: 4, reach: 3, aggro: 12, color: '#E8E84A', points: 25, blurb: 'Tiny, fast, annoying.' },
  skitter: { label: 'Skitter', interval: 1.0, hp: 45, speed: 1.2, dps: 3, reach: 3, aggro: 6, color: '#58D68D', points: 25, blurb: 'Loot goblin. Steals from chests.' },
  hopper: { label: 'Hopper', interval: 1.4, hp: 60, speed: 1.0, dps: 8, reach: 4, aggro: 10, color: '#F5A623', points: 25, blurb: 'Pounces when you get close.' },
  bulwark: { label: 'Bulwark', interval: 1.6, hp: 140, speed: 0.6, dps: 10, reach: 5, aggro: 10, color: '#C0392B', points: 25, blurb: 'Guards the Core. Very tanky.' },
  warden: { label: 'Warden', interval: 1.1, hp: 300, speed: 0.7, dps: 14, reach: 6, aggro: 15, color: '#8E44AD', points: 200, blurb: 'The big one. Run!' },
  // World Eater vanguard
  burrower: { label: 'Burrower', interval: 1.2, hp: 70, speed: 1.3, dps: 7, reach: 2.5, aggro: 14, color: '#B5651D', points: 40, vanguard: true, surface: 'ground', blurb: 'Bursts out of the ground. Dives after 3 hits.' },
  wallcrawler: { label: 'Wallcrawler', interval: 1.6, hp: 55, speed: 0.3, dps: 6, reach: 6, aggro: 12, color: '#FF3DA6', points: 40, vanguard: true, surface: 'wall', blurb: 'Clings to walls and spits acid.' },
  spore: { label: 'Spore Pod', interval: 1.0, hp: 50, speed: 0, dps: 3, reach: 3, aggro: 3, color: '#9BE15D', points: 30, vanguard: true, surface: 'ground', blurb: 'Pulses a slowing cloud. Pops into materials.' },
  leech: { label: 'Leech Drone', interval: 1, hp: 35, speed: 1.6, dps: 0, reach: 0, aggro: 0, color: '#7FE7FF', points: 35, vanguard: true, surface: 'sky', blurb: 'Drains chests. Shoot it off!' },
  shade: { label: 'Shade', interval: 1.5, hp: 60, speed: 1.8, dps: 15, reach: 2, aggro: 14, color: '#5B2A86', points: 50, vanguard: true, surface: 'wall', blurb: 'Invisible until close. Hits hard, then flees.' },
  pylon: { label: 'Relay Pylon', interval: 1, hp: 150, speed: 0, dps: 0, reach: 0, aggro: 0, color: '#FF3DA6', points: 30, vanguard: true, surface: 'ground', blurb: 'Shields the Dead Signal. Take them all down.' },
};

export const VANGUARD_KINDS: BotKind[] = ['burrower', 'wallcrawler', 'spore', 'leech', 'shade'];

export function makeBot(id: string, kind: BotKind, pos: Vec2, difficulty: Difficulty): Bot {
  const hp = Math.round(BOT_INFO[kind].hp * DIFFICULTY_MULT[difficulty]);
  return { id, kind, pos, home: { ...pos }, hp, maxHp: hp, mode: 'wander', carried: [], stunnedUntil: 0, nextAttackAt: 0 };
}

/** Something that isn't a player that bots will shoot: turrets, holo twins, the relay. */
export type BotStructure = { id: string; kind: 'trap' | 'relay'; pos: Vec2 };

export type BotWorld = {
  radius: number;
  difficulty: Difficulty;
  players: PlayerState[];
  chests: Chest[];
  decoys: Decoy[];
  /** House Raid: bots never step into blocked cells. */
  grid?: WalkGrid;
  structures?: BotStructure[];
  /** Hold the Line: bots siege this unless a player is close. */
  relay?: Vec2;
  /** Tar pits etc.: speed × factor inside. */
  slowZones?: { pos: Vec2; radius: number; factor: number }[];
};

export type BotHit = { targetKind: 'player' | 'trap' | 'relay'; targetId: string; amount: number };

export type BotStepResult = {
  bot: Bot;
  /** Damage dealt this step. */
  hits: BotHit[];
  /** Chest the bot looted this step. */
  lootedChestId?: string;
};

const CHEST_REACH = 1.5;
const LEECH_DRAIN_MS = 8000;
const SHADE_FLEE_MS = 2500;

const hasBuff = (p: PlayerState, kind: string, now: number) => (p.buffs ?? []).some((b) => b.kind === kind && b.until > now);

/** Advance one bot by dt seconds. Pure apart from the RNG. */
export function stepBot(input: Bot, world: BotWorld, dt: number, now: number, rng: Rng): BotStepResult {
  const info = BOT_INFO[input.kind];
  const bot: Bot = { ...input, pos: { ...input.pos } };
  const hits: BotHit[] = [];

  if ((bot.burrowedUntil ?? 0) > now) {
    bot.mode = 'burrowed';
    return { bot, hits };
  }
  if (bot.stunnedUntil > now) {
    bot.mode = 'stunned';
    return { bot, hits };
  }
  if (info.speed === 0 && info.reach === 0) return { bot, hits }; // pylons just stand there

  const slow = (world.slowZones ?? []).filter((z) => dist(z.pos, bot.pos) <= z.radius).reduce((f, z) => Math.min(f, z.factor), 1);
  const step = info.speed * dt * slow;

  /** Clamp to the play circle and, indoors, refuse blocked cells (slide along one axis if possible). */
  const moveTo = (next: Vec2): boolean => {
    const d = Math.hypot(next.x, next.y);
    const max = world.radius * 0.98;
    const p = d > max ? { x: (next.x / d) * max, y: (next.y / d) * max } : next;
    for (const c of [p, { x: p.x, y: bot.pos.y }, { x: bot.pos.x, y: p.y }]) {
      if (walkable(world.grid, c)) {
        bot.pos = c;
        return c === p;
      }
    }
    return false;
  };

  // Shades hit and run.
  if (bot.kind === 'shade' && (bot.fleeUntil ?? 0) > now) {
    bot.mode = 'flee';
    const near = world.players.filter((p) => !p.downed && !p.extracted).sort((a, b) => dist(a.pos, bot.pos) - dist(b.pos, bot.pos))[0];
    if (near) {
      const d = dist(near.pos, bot.pos) || 1;
      moveTo({ x: bot.pos.x + ((bot.pos.x - near.pos.x) / d) * step, y: bot.pos.y + ((bot.pos.y - near.pos.y) / d) * step });
    }
    return { bot, hits };
  }

  // Leeches go for chests and nothing else.
  if (bot.kind === 'leech') return stepLeech(bot, world, step, now, rng, moveTo);

  // 1) Decoys (and lures, holo twins) beat everything.
  const decoy = world.decoys.find((d) => d.until > now && dist(d.pos, bot.pos) < (d.range ?? 20));
  if (decoy && info.speed > 0) {
    bot.mode = 'decoyed';
    moveTo(moveToward(bot.pos, decoy.pos, step));
    return { bot, hits };
  }

  const attackTarget = (kind: BotHit['targetKind'], id: string, pos: Vec2) => {
    const d = dist(pos, bot.pos);
    if (d <= info.reach) {
      bot.mode = 'attack';
      const gapMs = info.interval * 1000;
      if (!bot.nextAttackAt || bot.nextAttackAt < now - gapMs) {
        // Just came into range: wind up first so the player hears the alert and can react.
        bot.nextAttackAt = now + 500;
      } else if (now >= bot.nextAttackAt) {
        hits.push({ targetKind: kind, targetId: id, amount: info.dps * info.interval * DIFFICULTY_MULT[world.difficulty] });
        bot.nextAttackAt = now + gapMs;
        if (bot.kind === 'shade' && kind === 'player') bot.fleeUntil = now + SHADE_FLEE_MS;
      }
      // Hoppers pounce: small lunge toward the player.
      if (bot.kind === 'hopper') moveTo(moveToward(bot.pos, pos, step * 0.5));
    } else {
      bot.mode = kind === 'relay' ? 'siege' : 'chase';
      // Stop just short of the target so they don't "stand inside" you.
      const reachPoint = moveToward(bot.pos, pos, Math.max(0, d - info.reach * 0.6));
      moveTo(moveToward(bot.pos, reachPoint, step));
    }
  };

  // 2) Players in aggro range (Bulwarks only care about players near their post; Ghosts are ignored).
  const targets = world.players
    .filter((p) => !p.downed && !p.extracted && !p.out && p.smokeUntil <= now && !hasBuff(p, 'ghost', now))
    .filter((p) => dist(p.pos, bot.pos) <= info.aggro)
    .filter((p) => bot.kind !== 'bulwark' || bot.wave !== undefined || dist(p.pos, bot.home) <= info.aggro * 1.5)
    .sort((a, b) => dist(a.pos, bot.pos) - dist(b.pos, bot.pos));
  const target = targets[0];
  // Hold the Line: siege the relay unless someone is right in your face.
  if (world.relay && (!target || dist(target.pos, bot.pos) > Math.max(5, info.reach + 1))) {
    bot.targetId = undefined;
    attackTarget('relay', 'relay', world.relay);
    return { bot, hits };
  }
  if (target) {
    bot.targetId = target.id;
    attackTarget('player', target.id, target.pos);
    return { bot, hits };
  }
  bot.targetId = undefined;

  // 3) Shoot back at turrets and holo twins.
  const structure = (world.structures ?? [])
    .filter((st) => dist(st.pos, bot.pos) <= info.aggro)
    .sort((a, b) => dist(a.pos, bot.pos) - dist(b.pos, bot.pos))[0];
  if (structure && info.dps > 0) {
    attackTarget(structure.kind, structure.id, structure.pos);
    return { bot, hits };
  }
  if (info.speed === 0) {
    bot.mode = 'wander';
    return { bot, hits };
  }

  // 4) Loot chests (Skitters anywhere, others only nearby ones; vanguard doesn't loot).
  const lootRange = bot.kind === 'skitter' ? Infinity : bot.kind === 'gnat' || bot.kind === 'hopper' ? 10 : 0;
  const chest = world.chests
    .filter((c) => !c.opened && !c.locked && dist(c.pos, bot.pos) <= lootRange)
    .sort((a, b) => dist(a.pos, bot.pos) - dist(b.pos, bot.pos))[0];
  if (chest) {
    bot.mode = 'seekChest';
    if (!moveTo(moveToward(bot.pos, chest.pos, step)) && dist(bot.pos, chest.pos) > CHEST_REACH) bot.goal = undefined;
    if (dist(bot.pos, chest.pos) <= CHEST_REACH) {
      bot.carried = [...bot.carried, ...chest.items];
      return { bot, hits, lootedChestId: chest.id };
    }
    return { bot, hits };
  }

  // 5) Wander (Bulwarks patrol near home; wallcrawlers stay on their wall).
  bot.mode = 'wander';
  if (bot.kind === 'wallcrawler') return { bot, hits };
  wander(bot, world, step, rng, moveTo);
  return { bot, hits };
}

function wander(bot: Bot, world: BotWorld, step: number, rng: Rng, moveTo: (p: Vec2) => boolean) {
  if (!bot.goal || dist(bot.goal, bot.pos) < 1) bot.goal = pickGoal(bot, world, rng);
  if (!moveTo(moveToward(bot.pos, bot.goal, step * 0.7))) bot.goal = undefined; // blocked: pick a new goal next step
}

function pickGoal(bot: Bot, world: BotWorld, rng: Rng): Vec2 {
  for (let i = 0; i < 8; i++) {
    let g: Vec2;
    if (bot.kind === 'bulwark' || bot.kind === 'warden') {
      const off = pointInRing(rng.next, 0, 5);
      g = { x: bot.home.x + off.x, y: bot.home.y + off.y };
    } else {
      g = pointInRing(rng.next, world.radius * 0.1, world.radius * 0.95);
    }
    if (walkable(world.grid, g)) return g;
  }
  return { ...bot.home };
}

function stepLeech(bot: Bot, world: BotWorld, step: number, now: number, rng: Rng, moveTo: (p: Vec2) => boolean): BotStepResult {
  const chest = world.chests
    .filter((c) => !c.opened && !c.locked && c.kind !== 'scrap')
    .sort((a, b) => dist(a.pos, bot.pos) - dist(b.pos, bot.pos))[0];
  if (!chest) {
    bot.mode = 'wander';
    bot.latchUntil = undefined;
    wander(bot, world, step, rng, moveTo);
    return { bot, hits: [] };
  }
  if (dist(bot.pos, chest.pos) > CHEST_REACH) {
    bot.mode = 'seekChest';
    bot.latchUntil = undefined;
    // Leeches fly: they ignore the walk grid.
    bot.pos = moveToward(bot.pos, chest.pos, step);
    return { bot, hits: [] };
  }
  bot.mode = 'latched';
  bot.targetId = chest.id;
  if (!bot.latchUntil) bot.latchUntil = now + LEECH_DRAIN_MS;
  if (now >= bot.latchUntil) {
    bot.latchUntil = undefined;
    bot.carried = [...bot.carried, ...chest.items];
    return { bot, hits: [], lootedChestId: chest.id };
  }
  return { bot, hits: [] };
}
