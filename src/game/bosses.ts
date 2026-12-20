/**
 * The three World Eater heralds (spec §6). Each boss is a small state machine:
 *   intro → idle → telegraph → (attack lands) → recover → idle …
 * Every telegraph is published on boss.telegraph and in a `bossAttack` event
 * (stage 'telegraph', then 'hit') so clients can draw rings/lines before damage lands.
 */
import { activeIn, addXp, backpackSlots, damagePlayer, emit, perksOf, scrapPile } from './combat';
import { emergePoint, scheduleEmergence } from './emergence';
import { Vec2, bearingDeg, dist, moveToward } from './geo';
import { spawnHazard } from './hazards';
import { addItems } from './inventory';
import { RolledItem, bossLoot } from './loot';
import { XP } from './progression';
import { Rng, createRng } from './rng';
import { Boss, BossAttack, BossId, DIFFICULTY_MULT, HitInfo, PlayerState, RaidState, Telegraph } from './types';

export const BOSS_INFO: Record<
  BossId,
  { name: string; hp: number; shield: number; color: string; intro: string; down: string; phases: number[]; unlockLevel: number }
> = {
  hollow_king: {
    name: 'The Hollow King',
    hp: 1200,
    shield: 300,
    color: '#FF7A2F',
    intro: 'CHOIR-7: The Hollow King rules the scrap heaps. Hit the glowing shoulder reactors!',
    down: 'CHOIR-7: The Hollow King falls. The scrap goes quiet.',
    phases: [0.6, 0.25],
    unlockLevel: 5,
  },
  maw: {
    name: 'Maw of the Deep',
    hp: 1600,
    shield: 0,
    color: '#B5651D',
    intro: 'CHOIR-7: The ground is hungry. When the Maw comes up, shoot its open mouth!',
    down: 'CHOIR-7: The Maw sinks for good. The ground is still again.',
    phases: [0.5],
    unlockLevel: 12,
  },
  dead_signal: {
    name: 'The Dead Signal',
    hp: 2500,
    shield: 0,
    color: '#FF3DA6',
    intro: "CHOIR-7: That's the Dead Signal itself. Drown it out with something new!",
    down: 'CHOIR-7: The New Signal rings out! The World Eaters heard it.',
    phases: [0.66, 0.33],
    unlockLevel: 20,
  },
};

export const BOSS_XP = XP.boss;
export const BOSS_POINTS = 300;
/** How "big" a boss is when checking blasts and melee (meters). */
export const BOSS_RADIUS = 1.5;
const INTRO_MS = 4000;
const REACTOR_HP = 150;
const SHIELD_REGEN_DELAY = 8000;
const SHIELD_REGEN_PER_S = 30;

const exposedPlayers = (s: RaidState) => activeIn(s).filter((p) => !p.downed);
const nearest = (s: RaidState, pos: Vec2) => exposedPlayers(s).sort((a, b) => dist(a.pos, pos) - dist(b.pos, pos))[0];

/** Bring a boss in. Health scales with difficulty and player count. */
export function spawnBoss(s: RaidState, id: BossId, pos: Vec2, now: number): Boss {
  const info = BOSS_INFO[id];
  const players = Math.max(1, Object.keys(s.players).length);
  const scale = Math.max(0.6, DIFFICULTY_MULT[s.settings.difficulty] * (0.75 + 0.25 * players));
  const hp = Math.round(info.hp * scale);
  const shield = Math.round(info.shield * scale);
  const boss: Boss = {
    id,
    name: info.name,
    pos: { ...pos },
    hp,
    maxHp: hp,
    shield,
    maxShield: shield,
    phase: 1,
    state: 'intro',
    stateUntil: now + INTRO_MS,
    weakOpen: false,
    invulnerable: true,
    lastWeakHitAt: now,
    reactors: id === 'hollow_king' ? [REACTOR_HP, REACTOR_HP] : undefined,
    damageBy: {},
  };
  s.boss = boss;
  emit(s, 'bossIntro', info.intro, { bossId: id, to: { ...pos }, untilAt: boss.stateUntil, phase: 1 });
  return boss;
}

/** Can shots hurt the boss right now? */
export function bossAttackable(b: Boss | null): boolean {
  return !!b && b.hp > 0 && !b.invulnerable && b.state !== 'intro' && (b.id !== 'maw' || b.state === 'exposed');
}

/**
 * Damage the boss. `weakPoint` is the client's claim that it aimed at a weak spot;
 * the host only honors it when a weak point is actually open (Hollow King: a live reactor).
 */
export function damageBoss(
  s: RaidState,
  amount: number,
  byPlayerId: string,
  now: number,
  opts: { weakPoint?: boolean; trap?: boolean } = {},
): HitInfo | null {
  const b = s.boss;
  if (!b || b.hp <= 0) return null;
  if (!bossAttackable(b)) {
    const immune: HitInfo = { botId: 'boss', pos: { ...b.pos }, amount: 0, killed: false, targetKind: 'boss', immune: true };
    emit(s, 'bossHit', '', { bossId: b.id, playerId: byPlayerId, to: { ...b.pos }, amount: 0, stage: 'immune' });
    return immune;
  }
  const p = s.players[byPlayerId];
  let dmg = amount * (p && !opts.trap ? perksOf(p).bossDamageMult : 1);
  let weak = false;
  if (opts.weakPoint) {
    if (b.id === 'hollow_king' && b.reactors) {
      const i = b.reactors.findIndex((r) => r > 0);
      if (i >= 0) {
        weak = true;
        dmg *= 2;
        b.reactors[i] = Math.max(0, b.reactors[i] - dmg);
        b.lastWeakHitAt = now;
        if (b.reactors[i] === 0) {
          // A destroyed reactor strips half the original shield for good.
          const strip = Math.round((BOSS_INFO.hollow_king.shield * (b.maxHp / BOSS_INFO.hollow_king.hp)) * 0.5);
          b.maxShield = Math.max(0, b.maxShield - strip);
          b.shield = Math.min(b.shield, b.maxShield);
          emit(s, 'bossHit', 'A reactor blew! Its shield is weaker!', { bossId: b.id, playerId: byPlayerId, to: { ...b.pos }, stage: 'reactor', id: `reactor${i}` });
        }
      }
    } else if (b.weakOpen) {
      weak = true;
      dmg *= b.id === 'maw' ? 2.5 : 2;
    }
  }
  const absorbed = Math.min(b.shield, dmg);
  b.shield -= absorbed;
  b.hp = Math.max(0, b.hp - (dmg - absorbed));
  b.damageBy[byPlayerId] = (b.damageBy[byPlayerId] ?? 0) + dmg;
  const killed = b.hp <= 0;
  emit(s, 'bossHit', '', { bossId: b.id, playerId: byPlayerId, to: { ...b.pos }, amount: Math.round(dmg), weak, phase: b.phase, effect: opts.trap ? 'trap' : undefined });
  if (killed) bossDown(s, now);
  return { botId: 'boss', pos: { ...b.pos }, amount: Math.round(dmg), killed, targetKind: 'boss', weak, shield: Math.round(absorbed) };
}

function bossDown(s: RaidState, now: number) {
  const b = s.boss!;
  b.state = 'down';
  b.telegraph = undefined;
  b.weakOpen = false;
  b.ring = undefined;
  s.bossDefeated = b.id;
  // The whole team shares the win.
  for (const p of Object.values(s.players)) {
    if (p.out) continue;
    addXp(p, BOSS_XP);
    p.score += BOSS_POINTS;
  }
  // Adds collapse with their master.
  s.bots = s.bots.filter((x) => !x.bossAdd);
  s.emergences = s.emergences.filter((e) => !e.bossAdd);
  // Loot: every raider still in gets their own boss drop (overflow lands as a scrap pile).
  const rng = createRng((s.rngState ^ Math.imul(s.eventSeq, 2654435761)) >>> 0);
  const spill: RolledItem[] = [];
  for (const p of Object.values(s.players)) {
    if (p.out || p.extracted) continue;
    const { list, overflow } = addItems(p.backpack, bossLoot(rng, b.id), backpackSlots(p));
    p.backpack = list;
    spill.push(...overflow);
  }
  if (spill.length) s.chests.push(scrapPile(s, b.pos, spill, now));
  emit(s, 'bossDown', BOSS_INFO[b.id].down, { bossId: b.id, to: { ...b.pos } });
}

function phaseFor(b: Boss): 1 | 2 | 3 {
  const f = b.hp / b.maxHp;
  const [p2, p3] = BOSS_INFO[b.id].phases;
  if (p3 !== undefined && f <= p3) return 3;
  if (f <= p2) return 2;
  return 1;
}

function telegraph(s: RaidState, b: Boss, attack: BossAttack, t: Telegraph, now: number) {
  b.attack = attack;
  b.telegraph = t;
  b.state = 'telegraph';
  b.stateUntil = t.at;
  emit(s, 'bossAttack', '', { bossId: b.id, attack, telegraph: t, to: { ...t.pos }, untilAt: t.at, stage: 'telegraph', phase: b.phase });
}

function landed(s: RaidState, b: Boss, hit: PlayerState[], amount: number, now: number, extra: { effect?: string } = {}) {
  for (const p of hit) damagePlayer(s, p, amount, now);
  emit(s, 'bossAttack', '', {
    bossId: b.id,
    attack: b.attack,
    to: b.telegraph ? { ...b.telegraph.pos } : { ...b.pos },
    stage: 'hit',
    amount,
    playerIds: hit.map((p) => p.id),
    effect: extra.effect,
  });
}

/** Distance from p to the segment starting at o going `length` m along compass `angle`. */
function distToLine(p: Vec2, o: Vec2, angle: number, length: number): number {
  const a = (angle * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = Math.cos(a);
  const t = Math.max(0, Math.min(length, (p.x - o.x) * dx + (p.y - o.y) * dy));
  return Math.hypot(p.x - (o.x + dx * t), p.y - (o.y + dy * t));
}

/** Degrees the Dead Signal's beam sweeps in phases 2–3. */
export const BEAM_SWEEP_DEG = 70;

/** Is `p` hit by a beam telegraph (straight line, or the arc a sweeping beam covers)? */
export function inBeam(p: Vec2, t: Telegraph): boolean {
  const L = t.length ?? 14;
  const half = (t.width ?? 1.6) / 2;
  if (!t.sweep) return distToLine(p, t.pos, t.angle ?? 0, L) <= half;
  const d = Math.hypot(p.x - t.pos.x, p.y - t.pos.y);
  if (d > L + half) return false;
  if (d <= half) return true;
  const off = Math.abs(((bearingDeg(t.pos, p) - (t.angle ?? 0) + 540) % 360) - 180);
  return off <= t.sweep / 2 + (Math.atan(half / d) * 180) / Math.PI;
}

/** Advance the boss. Called every tick by raid.ts. */
export function tickBoss(s: RaidState, now: number, dt: number, rng: Rng) {
  const b = s.boss;
  if (!b || b.hp <= 0 || b.state === 'down') return;

  if (b.state === 'intro') {
    if (now < b.stateUntil) return;
    b.invulnerable = false;
    if (b.id === 'maw') {
      b.state = 'burrowed';
      b.invulnerable = true;
      b.stateUntil = now + 2000;
    } else {
      b.state = 'idle';
      b.stateUntil = now + 1000;
    }
  }

  if (b.weakOpen && (b.weakUntil ?? 0) <= now) b.weakOpen = false;

  // Hollow King shield regenerates when nobody is hitting its reactors.
  if (b.maxShield > 0 && b.shield < b.maxShield && now - b.lastWeakHitAt > SHIELD_REGEN_DELAY) {
    b.shield = Math.min(b.maxShield, b.shield + SHIELD_REGEN_PER_S * dt);
  }

  // Phase changes.
  const phase = phaseFor(b);
  if (phase > b.phase) {
    b.phase = phase;
    emit(s, 'bossPhase', `${b.name} — phase ${phase}!`, { bossId: b.id, phase, to: { ...b.pos } });
    onPhase(s, b, now, rng);
  }

  // Dead Signal: invulnerable while any pylon stands (or is still emerging).
  if (b.id === 'dead_signal' && b.phase === 2) {
    const pylons = s.bots.some((x) => x.kind === 'pylon') || s.emergences.some((e) => e.kind === 'pylon');
    if (b.invulnerable && !pylons) emit(s, 'bossPhase', 'The pylons are down! Hit it now!', { bossId: b.id, phase: 2, stage: 'exposed', to: { ...b.pos } });
    b.invulnerable = pylons;
  }
  tickRing(s, b, now, dt);
  tickAdds(s, b, now, rng);

  if (b.id === 'maw') return tickMaw(s, b, now, dt, rng);

  // Walkers drift: the King stomps toward the nearest raider, the Signal hovers to the arena.
  const target = nearest(s, b.pos);
  if (b.state === 'idle' || b.state === 'recover') {
    if (b.id === 'hollow_king' && target && dist(target.pos, b.pos) > 3) b.pos = moveToward(b.pos, target.pos, 0.4 * dt);
    if (b.id === 'dead_signal') b.pos = moveToward(b.pos, s.arena.center, 0.3 * dt);
  }

  if (now < b.stateUntil) return;
  if (b.state === 'telegraph') {
    resolveAttack(s, b, now, rng);
    b.telegraph = undefined;
    b.state = 'recover';
    b.stateUntil = now + (b.phase === 3 && b.id === 'hollow_king' ? 600 : 1200);
    return;
  }
  if (b.state === 'recover') {
    b.state = 'idle';
    b.stateUntil = now + 600;
    return;
  }
  if (b.state === 'idle' && target) startAttack(s, b, now, rng);
}

function onPhase(s: RaidState, b: Boss, now: number, rng: Rng) {
  if (b.id === 'dead_signal' && b.phase === 2) {
    // Mirror: four Relay Pylons push out of the walls and floor.
    b.invulnerable = true;
    b.telegraph = undefined;
    b.state = 'recover';
    b.stateUntil = now + 2000;
    for (let i = 0; i < 4; i++) {
      const surface = i % 2 === 0 ? 'wall' : 'ground';
      const spot = emergePoint(s, rng, surface, b.pos);
      scheduleEmergence(s, 'pylon', spot.pos, surface, now, { normal: spot.normal, bossAdd: true });
    }
    emit(s, 'bossAttack', 'Relay Pylons are shielding it! Destroy all four!', { bossId: b.id, attack: 'pylons', to: { ...b.pos }, stage: 'start' });
  }
  if (b.id === 'dead_signal' && b.phase === 3) {
    b.invulnerable = false;
    const r = Math.max(8, Math.min(18, s.settings.radius * 0.6));
    b.ring = { center: { ...b.pos }, radius: r, minRadius: 4, nextPulseAt: now + 1000 };
    b.nextAddsAt = now + 3000;
    emit(s, 'bossAttack', 'Silence! The ring is closing — stay close to it!', { bossId: b.id, attack: 'shades', to: { ...b.pos }, radius: r, stage: 'ring' });
  }
  if (b.id === 'hollow_king' && b.phase === 3) emit(s, 'info', 'The Hollow King is enraged!', { bossId: b.id });
}

/** Dead Signal phase 3: a collapsing ring; outside it you take damage (shield ignored). */
function tickRing(s: RaidState, b: Boss, now: number, dt: number) {
  if (!b.ring) return;
  b.ring.center = { ...b.pos };
  b.ring.radius = Math.max(b.ring.minRadius, b.ring.radius - 0.2 * dt);
  if (now < b.ring.nextPulseAt) return;
  b.ring.nextPulseAt = now + 1000;
  const outside = exposedPlayers(s).filter((p) => dist(p.pos, b.ring!.center) > b.ring!.radius);
  for (const p of outside) damagePlayer(s, p, 4, now, { ignoreShield: true });
  if (outside.length) emit(s, 'zoneDamage', '', { bossId: b.id, amount: 4, playerIds: outside.map((p) => p.id), radius: b.ring.radius, to: { ...b.ring.center } });
}

function tickAdds(s: RaidState, b: Boss, now: number, rng: Rng) {
  if (b.id !== 'dead_signal' || b.phase !== 3 || now < (b.nextAddsAt ?? Infinity)) return;
  b.nextAddsAt = now + 15_000;
  if (s.bots.filter((x) => x.kind === 'shade' && x.bossAdd).length >= 4) return;
  for (let i = 0; i < 2; i++) {
    const surface = rng.chance(0.5) ? 'wall' : 'ground';
    const spot = emergePoint(s, rng, surface, b.pos);
    scheduleEmergence(s, 'shade', spot.pos, surface, now, { normal: spot.normal, bossAdd: true });
  }
}

function startAttack(s: RaidState, b: Boss, now: number, rng: Rng) {
  const players = exposedPlayers(s);
  if (!players.length) return;
  const fast = b.id === 'hollow_king' && b.phase === 3 ? 0.6 : 1;
  if (b.id === 'hollow_king') {
    const options: BossAttack[] = b.phase >= 2 ? ['slam', 'volley', 'rally'] : ['slam', 'volley'];
    const attack = rng.pick(options);
    if (attack === 'slam') return telegraph(s, b, 'slam', { kind: 'ring', pos: { ...b.pos }, radius: 4, at: now + 2000 * fast }, now);
    if (attack === 'volley') {
      const targets = [0, 1, 2].map((i) => ({ ...players[i % players.length].pos }));
      return telegraph(s, b, 'volley', { kind: 'target', pos: targets[0], radius: 1.5, targets, at: now + 1800 * fast }, now);
    }
    // Rally: three Gnats.
    b.attack = 'rally';
    for (let i = 0; i < 3; i++) {
      const spot = emergePoint(s, rng, 'ground', b.pos);
      scheduleEmergence(s, 'gnat', spot.pos, 'ground', now, { bossAdd: true, delayMs: 1200 });
    }
    emit(s, 'bossAttack', 'The Hollow King calls for help!', { bossId: b.id, attack: 'rally', to: { ...b.pos }, stage: 'hit' });
    b.state = 'recover';
    b.stateUntil = now + 2500;
    return;
  }
  // Dead Signal: beam sweeps, plus static fields in phase 1.
  if (b.phase === 1 && rng.chance(0.3) && s.hazards.filter((h) => h.kind === 'static').length < 3) {
    b.attack = 'static';
    spawnHazard(s, 'static', now, rng, b.pos);
    emit(s, 'bossAttack', '', { bossId: b.id, attack: 'static', to: { ...b.pos }, stage: 'hit' });
    b.state = 'recover';
    b.stateUntil = now + 1500;
    return;
  }
  const victim = rng.pick(players);
  const angle = bearingDeg(b.pos, victim.pos);
  // Phase 1 fires straight at someone; later phases sweep the beam across an arc.
  const sweep = b.phase >= 2 ? BEAM_SWEEP_DEG : 0;
  telegraph(s, b, 'beam', { kind: 'line', pos: { ...b.pos }, angle, length: 14, width: 1.6, sweep, at: now + 1800 + (sweep ? 400 : 0) }, now);
}

function resolveAttack(s: RaidState, b: Boss, now: number, _rng: Rng) {
  const t = b.telegraph;
  if (!t) return;
  const players = exposedPlayers(s);
  if (b.attack === 'slam') {
    landed(s, b, players.filter((p) => dist(p.pos, t.pos) <= (t.radius ?? 4)), 25, now);
  } else if (b.attack === 'volley') {
    const hit = new Map<string, PlayerState>();
    for (const target of t.targets ?? [t.pos]) for (const p of players) if (dist(p.pos, target) <= (t.radius ?? 1.5)) hit.set(p.id, p);
    landed(s, b, [...hit.values()], 12, now);
  } else if (b.attack === 'beam') {
    landed(s, b, players.filter((p) => inBeam(p.pos, t)), 20, now);
    if (b.phase === 3) {
      // The core opens after every sweep.
      b.weakOpen = true;
      b.weakUntil = now + 3000;
      emit(s, 'bossAttack', '', { bossId: b.id, attack: 'beam', to: { ...b.pos }, stage: 'weakOpen', untilAt: b.weakUntil });
    }
  }
}

/** Maw of the Deep: burrow (dust trail) → surface telegraph under a player → burst up → exposed. */
function tickMaw(s: RaidState, b: Boss, now: number, dt: number, rng: Rng) {
  const target = nearest(s, b.pos);
  if (b.state === 'burrowed') {
    b.invulnerable = true;
    b.weakOpen = false;
    if (target) b.pos = moveToward(b.pos, target.pos, 2 * dt);
    if (now < b.stateUntil || !target) return;
    return telegraph(s, b, 'surface', { kind: 'target', pos: { ...target.pos }, radius: 2, at: now + 2000 }, now);
  }
  if (b.state === 'telegraph') {
    if (now < b.stateUntil) return;
    const t = b.telegraph!;
    b.pos = { ...t.pos };
    landed(s, b, exposedPlayers(s).filter((p) => dist(p.pos, t.pos) <= (t.radius ?? 2)), 30, now, { effect: 'knockup' });
    b.telegraph = undefined;
    b.state = 'exposed';
    b.invulnerable = false;
    b.weakOpen = true;
    b.weakUntil = now + 2000;
    // Tar on the surfacing spot keeps it stuck for 3 s more.
    const tarred = s.traps.some((tr) => tr.kind === 'tar' && dist(tr.pos, b.pos) <= 2.5);
    b.stateUntil = now + 5000 + (tarred ? 3000 : 0);
    emit(s, 'bossAttack', '', { bossId: b.id, attack: 'surface', to: { ...b.pos }, stage: 'weakOpen', untilAt: b.weakUntil, effect: tarred ? 'tarred' : undefined });
    if (b.phase >= 2 && s.bots.filter((x) => x.kind === 'spore').length < 6) {
      for (let i = 0; i < 2; i++) {
        const spot = emergePoint(s, rng, 'ground', b.pos);
        scheduleEmergence(s, 'spore', spot.pos, 'ground', now, { bossAdd: true, delayMs: 800 });
      }
    }
    return;
  }
  if (b.state === 'exposed' && now >= b.stateUntil) {
    b.state = 'burrowed';
    b.invulnerable = true;
    b.weakOpen = false;
    if ((b.surfacesLeft ?? 0) > 0) {
      b.surfacesLeft = (b.surfacesLeft ?? 1) - 1;
      b.stateUntil = now + 1000;
    } else {
      b.surfacesLeft = b.phase >= 2 ? 1 : 0;
      b.stateUntil = now + 3000;
    }
    emit(s, 'bossAttack', '', { bossId: b.id, attack: 'burrow', to: { ...b.pos }, stage: 'start' });
  }
}
