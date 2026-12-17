import { Vec2, dist, moveToward, pointInRing } from './geo';
import { Rng } from './rng';
import { Bot, BotKind, Chest, DIFFICULTY_MULT, Decoy, Difficulty, PlayerState } from './types';

export const BOT_INFO: Record<
  BotKind,
  {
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
  }
> = {
  gnat: { label: 'Gnat', interval: 0.8, hp: 30, speed: 1.4, dps: 4, reach: 3, aggro: 12, color: '#E8E84A', points: 25, blurb: 'Tiny, fast, annoying.' },
  skitter: { label: 'Skitter', interval: 1.0, hp: 45, speed: 1.2, dps: 3, reach: 3, aggro: 6, color: '#58D68D', points: 25, blurb: 'Loot goblin. Steals from chests.' },
  hopper: { label: 'Hopper', interval: 1.4, hp: 60, speed: 1.0, dps: 8, reach: 4, aggro: 10, color: '#F5A623', points: 25, blurb: 'Pounces when you get close.' },
  bulwark: { label: 'Bulwark', interval: 1.6, hp: 140, speed: 0.6, dps: 10, reach: 5, aggro: 10, color: '#C0392B', points: 25, blurb: 'Guards the Core. Very tanky.' },
  warden: { label: 'Warden', interval: 1.1, hp: 300, speed: 0.7, dps: 14, reach: 6, aggro: 15, color: '#8E44AD', points: 200, blurb: 'The boss. Run!' },
};

export function makeBot(id: string, kind: BotKind, pos: Vec2, difficulty: Difficulty): Bot {
  const hp = Math.round(BOT_INFO[kind].hp * DIFFICULTY_MULT[difficulty]);
  return { id, kind, pos, home: { ...pos }, hp, maxHp: hp, mode: 'wander', carried: [], stunnedUntil: 0, nextAttackAt: 0 };
}

export type BotWorld = {
  radius: number;
  difficulty: Difficulty;
  players: PlayerState[];
  chests: Chest[];
  decoys: Decoy[];
};

export type BotStepResult = {
  bot: Bot;
  /** Damage dealt to players this step. */
  hits: { playerId: string; amount: number }[];
  /** Chest the bot looted this step. */
  lootedChestId?: string;
};

const CHEST_REACH = 1.5;

/** Advance one bot by dt seconds. Pure apart from the RNG. */
export function stepBot(input: Bot, world: BotWorld, dt: number, now: number, rng: Rng): BotStepResult {
  const info = BOT_INFO[input.kind];
  const bot: Bot = { ...input, pos: { ...input.pos } };
  const hits: BotStepResult['hits'] = [];

  if (bot.stunnedUntil > now) {
    bot.mode = 'stunned';
    return { bot, hits };
  }

  const step = info.speed * dt;
  const keepInside = (p: Vec2): Vec2 => {
    const d = Math.hypot(p.x, p.y);
    const max = world.radius * 0.98;
    return d > max ? { x: (p.x / d) * max, y: (p.y / d) * max } : p;
  };

  // 1) Decoys beat everything.
  const decoy = world.decoys.find((d) => d.until > now && dist(d.pos, bot.pos) < 20);
  if (decoy) {
    bot.mode = 'decoyed';
    bot.pos = keepInside(moveToward(bot.pos, decoy.pos, step));
    return { bot, hits };
  }

  // 2) Players in aggro range (Bulwarks only care about players near their post).
  const targets = world.players
    .filter((p) => !p.downed && !p.extracted && p.smokeUntil <= now)
    .filter((p) => dist(p.pos, bot.pos) <= info.aggro)
    .filter((p) => bot.kind !== 'bulwark' || dist(p.pos, bot.home) <= info.aggro * 1.5)
    .sort((a, b) => dist(a.pos, bot.pos) - dist(b.pos, bot.pos));
  const target = targets[0];
  if (target) {
    bot.targetId = target.id;
    const d = dist(target.pos, bot.pos);
    if (d <= info.reach) {
      bot.mode = 'attack';
      const gapMs = info.interval * 1000;
      if (!bot.nextAttackAt || bot.nextAttackAt < now - gapMs) {
        // Just came into range: wind up first so the player hears the alert and can react.
        bot.nextAttackAt = now + 500;
      } else if (now >= bot.nextAttackAt) {
        hits.push({ playerId: target.id, amount: info.dps * info.interval * DIFFICULTY_MULT[world.difficulty] });
        bot.nextAttackAt = now + gapMs;
      }
      // Hoppers pounce: small lunge toward the player.
      if (bot.kind === 'hopper') bot.pos = keepInside(moveToward(bot.pos, target.pos, step * 0.5));
    } else {
      bot.mode = 'chase';
      // Stop just short of the player so they don't "stand inside" you.
      const reachPoint = moveToward(bot.pos, target.pos, Math.max(0, d - info.reach * 0.6));
      bot.pos = keepInside(moveToward(bot.pos, reachPoint, step));
    }
    return { bot, hits };
  }
  bot.targetId = undefined;

  // 3) Loot chests (Skitters anywhere, others only nearby ones).
  const lootRange = bot.kind === 'skitter' ? Infinity : bot.kind === 'gnat' || bot.kind === 'hopper' ? 10 : 0;
  const chest = world.chests
    .filter((c) => !c.opened && !c.locked && dist(c.pos, bot.pos) <= lootRange)
    .sort((a, b) => dist(a.pos, bot.pos) - dist(b.pos, bot.pos))[0];
  if (chest) {
    bot.mode = 'seekChest';
    bot.pos = keepInside(moveToward(bot.pos, chest.pos, step));
    if (dist(bot.pos, chest.pos) <= CHEST_REACH) {
      bot.carried = [...bot.carried, ...chest.items];
      return { bot, hits, lootedChestId: chest.id };
    }
    return { bot, hits };
  }

  // 4) Wander (Bulwarks patrol near home).
  bot.mode = 'wander';
  if (!bot.goal || dist(bot.goal, bot.pos) < 1) {
    if (bot.kind === 'bulwark' || bot.kind === 'warden') {
      const off = pointInRing(rng.next, 0, 5);
      bot.goal = keepInside({ x: bot.home.x + off.x, y: bot.home.y + off.y });
    } else {
      bot.goal = pointInRing(rng.next, world.radius * 0.1, world.radius * 0.95);
    }
  }
  bot.pos = keepInside(moveToward(bot.pos, bot.goal, step * 0.7));
  return { bot, hits };
}
