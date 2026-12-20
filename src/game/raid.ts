import { craft } from './crafting';
/**
 * The raid simulation. Runs only on the host device; clients send Intents and
 * render the snapshots the host broadcasts. Everything here is pure: (state, input) → state.
 *
 * v2 systems live in their own modules and are driven from tick():
 *   traps.ts · powerups.ts · hazards.ts · emergence.ts · bosses.ts · modes.ts
 * Shared state helpers (emit, damageBot, damagePlayer, …) live in combat.ts.
 */
import { BOT_INFO, makeBot, stepBot } from './bots';
import { BOSS_RADIUS, bossAttackable, damageBoss, tickBoss } from './bosses';
import {
  PLAYER_MAX_HP,
  activeIn,
  addXp,
  backpackSlots,
  crewOf,
  damageAt,
  damageBot,
  damagePlayer,
  emit,
  hasBuff,
  perksOf,
  playerDamageMult,
  playerWeaponStats,
  scrapPile,
} from './combat';
import { processEmergences, tickAmbientEmergence } from './emergence';
import { LatLon, Vec2, angleDiffDeg, bearingDeg, dist, pointInRing } from './geo';
import { damageHazard, tickHazards } from './hazards';
import { ItemStack, RARITIES, getItem, isAttachment, isWeapon, itemLabel } from './items';
import { LUCK_PER_RANK } from './progression';
import { addItems, removeItem, totalPoints } from './inventory';
import { ExternalLayout } from './layout';
import { CHEST_INFO, SCRAP_LABEL, bonusMaterial } from './loot';
import { JOIN_SLACK, generateMap, pickBotKind } from './map';
import { MODES, PVP_WEAPON_MULT, modeOf } from './modes';
import { NO_PERKS, Perks } from './perks';
import { autoPickup, pickUp, tickPowerUps } from './powerups';
import { XP, xpForRaid } from './progression';
import { createRng } from './rng';
import { damageTrap, placeGadget, placeTrap, shootBarrel, tickTraps, trapDecoys, trapSlowZones, trapStructures, buyFieldTurret } from './traps';
import {
  DEFAULT_SETTINGS,
  HitInfo,
  Intent,
  Loadout,
  PlayerState,
  RaidResult,
  RaidSettings,
  RaidState,
  TargetKind,
  Team,
} from './types';

export const OPEN_RANGE = 6; // meters (GPS is fuzzy)
export const CAMP_RANGE = 6;
export const BEACON_RANGE = 6;
export const EXTRACT_SECONDS = 10;
export const BEACON_LEAD_MS = 3 * 60 * 1000;
export const ZAP_RANGE = 8;
export const ZAP_CONE_DEG = 30;
export const ZAP_DAMAGE = 10;
export const BOT_RESPAWN_MS = 45_000;
export const HANDOFF_RANGE = 3;
export const REVIVE_RANGE = 3;
export const REVIVE_SECONDS = 5;
export const REVIVE_HP = 40;
/** Shades are visible only this close (or with Radar Ping). */
export const SHADE_REVEAL = 6;
export { SCRAP_LIFETIME_MS } from './combat';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export function createLobby(opts: {
  code: string;
  hostId: string;
  seed: number;
  center: LatLon;
  settings: RaidSettings;
  now: number;
  /** House Raid: the planned layout (room-frame meters). */
  layout?: ExternalLayout;
}): RaidState {
  const settings: RaidSettings = { ...DEFAULT_SETTINGS, ...opts.settings };
  if (opts.layout) settings.mapKind = 'house';
  return {
    code: opts.code,
    hostId: opts.hostId,
    seed: opts.seed,
    rngState: opts.seed,
    center: opts.center,
    settings,
    phase: 'lobby',
    clock: opts.now,
    lastTickAt: opts.now,
    threat: 1,
    mapName: '',
    startedAt: 0,
    endsAt: 0,
    beaconRevealAt: 0,
    beacon: { x: 0, y: 0 },
    camps: { ember: { x: 0, y: 0 }, tide: { x: 0, y: 0 } },
    chests: [],
    bots: [],
    targetBotCount: 0,
    nextBotSpawnAt: 0,
    decoys: [],
    players: {},
    events: [],
    eventSeq: 0,
    mode: settings.mode,
    traps: [],
    powerUps: [],
    hazards: [],
    emergences: [],
    boss: null,
    zone: null,
    crewScores: {},
    layout: opts.layout,
    wallSpawns: [],
    groundSpawns: [],
    arena: { center: { x: 0, y: 0 }, radius: settings.radius * 0.35 },
    nextPowerUpAt: 0,
    nextHazardAt: 0,
    nextEmergeAt: 0,
  };
}

function newPlayer(id: string, name: string, team: Team, loadout: Loadout, pos: Vec2, now: number, level = 1): PlayerState {
  const perks = loadout.perks ?? NO_PERKS;
  const shieldDef = loadout.shield ? getItem(loadout.shield.defId) : null;
  const maxShield = (shieldDef && shieldDef.category === 'shield' ? shieldDef.shield : 0) + perks.extraShield;
  const p: PlayerState = {
    id,
    name: name.slice(0, 16) || 'Raider',
    team,
    pos,
    heading: 0,
    hp: PLAYER_MAX_HP,
    shield: maxShield,
    maxShield,
    downed: false,
    extracted: false,
    extractProgress: 0,
    loadout,
    backpack: [],
    ammo: 0,
    reloadUntil: 0,
    lastShotAt: 0,
    smokeUntil: 0,
    score: 0,
    takedowns: 0,
    lastSeenAt: now,
    brought: [loadout.weapon?.uid, loadout.shield?.uid, ...loadout.attachments.map((a) => a.uid)].filter((u): u is string => !!u),
    stowed: [],
    level: Math.max(1, Math.floor(level)),
    perks,
    buffs: [],
    out: false,
    downedAt: 0,
    reviveProgress: 0,
    lastStandUsed: false,
    crew: team,
    xpEarned: 0,
    chestsOpened: 0,
    takedownsByKind: {},
    trapKills: 0,
    trapsPlaced: 0,
  };
  p.ammo = playerWeaponStats(p, now).magSize;
  return p;
}

/** A point `range` meters ahead of `pos` along a compass heading. */
function ahead(pos: Vec2, heading: number, range: number): Vec2 {
  const h = (heading * Math.PI) / 180;
  return { x: pos.x + Math.sin(h) * range, y: pos.y + Math.cos(h) * range };
}

/** Put an item a player takes off somewhere sensible: brought gear is stowed (safe), found gear goes in the backpack. */
function putAway(s: RaidState, p: PlayerState, item: ItemStack, now: number) {
  if (p.brought.includes(item.uid)) {
    p.stowed.push(item);
    return;
  }
  const { list, overflow } = addItems(p.backpack, [item], backpackSlots(p));
  p.backpack = list;
  if (overflow.length) s.chests.push(scrapPile(s, p.pos, overflow, now));
}

export function startRaid(prev: RaidState, now: number): RaidState {
  const s = clone(prev);
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  s.mode = s.settings.mode;
  const players = Object.values(s.players);
  const map = generateMap(s.seed, s.settings, players.length, s.layout);
  s.settings.radius = map.radius;
  if (s.layout) s.settings.mapKind = 'house';
  s.phase = 'live';
  s.clock = now;
  s.lastTickAt = now;
  s.threat = map.threat;
  s.mapName = map.mapName;
  s.chests = map.chests;
  s.bots = map.bots;
  s.camps = map.camps;
  s.beacon = map.beacon;
  s.targetBotCount = map.targetBotCount;
  s.wallSpawns = map.wallSpawns;
  s.groundSpawns = map.groundSpawns;
  s.arena = map.arena;
  s.startedAt = now;
  s.endsAt = now + s.settings.durationSec * 1000;
  s.beaconRevealAt = Math.max(now, s.endsAt - BEACON_LEAD_MS);
  s.nextBotSpawnAt = now + BOT_RESPAWN_MS;
  s.nextPowerUpAt = now + 15_000;
  s.nextHazardAt = now + 60_000;
  s.nextEmergeAt = now + 45_000;
  s.traps = [];
  s.powerUps = [];
  s.hazards = [];
  s.emergences = [];
  s.boss = null;
  s.zone = null;
  s.crewScores = {};
  s.winner = undefined;
  s.bossDefeated = undefined;
  const ffa = s.settings.mode === 'royale' && !!s.settings.ffa;
  for (const p of players) {
    const fresh = newPlayer(p.id, p.name, p.team, p.loadout, p.pos, now, p.level);
    fresh.crew = ffa ? p.id : p.team;
    s.players[p.id] = { ...fresh, heading: p.heading };
  }
  for (const p of Object.values(s.players)) s.crewScores[p.crew] = 0;
  const rng = createRng(map.rngState);
  modeOf(s).setup(s, now, rng);
  s.rngState = rng.state();
  emit(s, 'start', `${s.mapName} — ${modeOf(s).label} — Threat ${s.threat}. Go!`, { stage: s.mode });
  return s;
}

/** Can `me` shoot `other` (PvP)? */
const pvpTarget = (s: RaidState, me: PlayerState, other: PlayerState | undefined) =>
  !!other && (s.settings.pvp || s.mode === 'royale') && other.id !== me.id && crewOf(other) !== crewOf(me) && !other.downed && !other.out && !other.extracted;

type FireTarget = { kind: TargetKind; id: string; pos: Vec2 };

/** Work out what a fire intent hits: the tapped thing if valid, else the closest bot (then boss) in front. */
function resolveTarget(s: RaidState, me: PlayerState, intent: Extract<Intent, { type: 'fire' }>, now: number): FireTarget | null {
  const visible = (b: RaidState['bots'][number]) => (b.burrowedUntil ?? 0) <= now && !b.hidden;
  const id = intent.targetId;
  switch (intent.targetKind) {
    case 'boss':
      if (s.boss && s.boss.hp > 0) return { kind: 'boss', id: 'boss', pos: { ...s.boss.pos } };
      break;
    case 'hazard': {
      const h = s.hazards.find((x) => x.id === id && x.hp !== undefined);
      if (h) return { kind: 'hazard', id: h.id, pos: { ...h.pos } };
      break;
    }
    case 'trap': {
      const t = s.traps.find((x) => x.id === id && x.kind === 'barrel');
      if (t) return { kind: 'trap', id: t.id, pos: { ...t.pos } };
      break;
    }
    case 'player': {
      const other = id ? s.players[id] : undefined;
      if (pvpTarget(s, me, other)) return { kind: 'player', id: other!.id, pos: { ...other!.pos } };
      return null;
    }
  }
  const botId = intent.botId ?? (intent.targetKind === 'bot' ? id : undefined);
  const tapped = botId ? s.bots.find((b) => b.id === botId && visible(b)) : undefined;
  if (tapped) return { kind: 'bot', id: tapped.id, pos: { ...tapped.pos } };
  const inCone = (p: Vec2) => Math.abs(angleDiffDeg(bearingDeg(me.pos, p), me.heading)) <= 25;
  const bot = s.bots.filter((b) => visible(b) && inCone(b.pos)).sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos))[0];
  if (bot) return { kind: 'bot', id: bot.id, pos: { ...bot.pos } };
  if (s.boss && s.boss.hp > 0 && s.boss.state !== 'down' && inCone(s.boss.pos)) return { kind: 'boss', id: 'boss', pos: { ...s.boss.pos } };
  return null;
}

/** Apply one player intent. Invalid intents are ignored (state returned unchanged). */
export function applyIntent(prev: RaidState, playerId: string, intent: Intent, now: number): RaidState {
  const s = clone(prev);
  s.clock = now;
  const me = s.players[playerId];
  const live = s.phase === 'live' && !!me && !me.downed && !me.extracted && !me.out;

  switch (intent.type) {
    case 'join': {
      if (s.phase !== 'lobby') return prev;
      if (Math.hypot(intent.pos.x, intent.pos.y) > s.settings.radius + JOIN_SLACK) return prev;
      // Yards fit up to 8 Tinkerers; a house fits 6 (spec §7).
      if (!me && Object.keys(s.players).length >= (s.settings.mapKind === 'house' ? 6 : 8)) return prev;
      // Don't trust client-supplied numbers blindly: clamp level and perks to what the skill tree can give.
      const level = Number.isFinite(intent.level) ? Math.max(1, Math.min(30, Math.round(intent.level!))) : 1;
      const loadout = { ...intent.loadout, perks: sanitizePerks(intent.loadout.perks) };
      s.players[playerId] = newPlayer(playerId, intent.name, intent.team, loadout, intent.pos, now, level);
      const badges = (intent.badges ?? []).filter((b) => b === 'banner' || b === 'signalbearer');
      if (badges.length) s.players[playerId].badges = [...new Set(badges)];
      emit(s, 'info', `${s.players[playerId].name} joined ${intent.team === 'ember' ? 'Ember' : 'Tide'}`);
      return s;
    }
    case 'leave': {
      if (!me) return prev;
      // A Signal Core they were carrying drops where they stood, so the match can still finish.
      const core = me.carryingCore ? s.cores?.find((c) => c.id === me.carryingCore) : undefined;
      if (core) {
        core.carrier = undefined;
        core.pos = { ...me.pos };
        emit(s, 'coreDropped', `${me.name} dropped a Signal Core!`, { playerId, id: core.id, to: { ...me.pos } });
      }
      delete s.players[playerId];
      return s;
    }
    case 'setTeam': {
      if (!me || s.phase !== 'lobby') return prev;
      me.team = intent.team;
      me.crew = intent.team;
      return s;
    }
    case 'move': {
      if (!me) return prev;
      me.pos = intent.pos;
      me.heading = intent.heading;
      me.lastSeenAt = now;
      if (s.phase !== 'live') return s;
      // Reboot at camp (not in Battle Royale).
      if (me.downed && !me.out && modeOf(s).campReboot && dist(me.pos, s.camps[me.team]) <= CAMP_RANGE) {
        me.downed = false;
        me.downedAt = 0;
        me.reviveProgress = 0;
        me.hp = PLAYER_MAX_HP;
        me.shield = 0;
        emit(s, 'reboot', `${me.name} rebooted at camp`, { playerId });
      }
      autoPickup(s, me, now);
      return s;
    }
    case 'openChest': {
      if (!live) return prev;
      const chest = s.chests.find((c) => c.id === intent.chestId);
      if (!chest || chest.opened || dist(chest.pos, me.pos) > OPEN_RANGE) return prev;
      if (chest.locked) {
        const key = me.backpack.find((b) => b.defId === 'vault_key');
        if (!key) {
          emit(s, 'locked', 'Locked! Find the Vault Key.', { playerId });
          return s;
        }
        me.backpack = removeItem(me.backpack, key.uid);
        chest.locked = false;
      }
      // Scrap Sense: maybe a bonus material (chests are pre-rolled, so it's rolled on open).
      const rng = createRng(s.rngState);
      const bonus = chest.kind === 'scrap' ? null : bonusMaterial(rng, perksOf(me).bonusMaterialChance);
      // Lucky Find: each item may come out one rarity higher (5% per rank).
      const luckyChance = (perksOf(me).luckBonus / LUCK_PER_RANK) * 0.05;
      const rolled = chest.items.map((it) => {
        const r = RARITIES.indexOf(it.rarity);
        if (luckyChance <= 0 || r < 0 || r >= RARITIES.length - 1 || rng.next() >= luckyChance) return it;
        return { ...it, rarity: RARITIES[r + 1] };
      });
      s.rngState = rng.state();
      const loot = bonus ? [...rolled, bonus] : rolled;
      const { list, overflow } = addItems(me.backpack, loot, backpackSlots(me));
      me.backpack = list;
      chest.opened = true;
      chest.openedBy = playerId;
      if (chest.kind !== 'scrap') {
        me.chestsOpened = (me.chestsOpened ?? 0) + 1;
        addXp(me, XP.chest);
      }
      const label = chest.kind === 'scrap' ? SCRAP_LABEL : CHEST_INFO[chest.kind].label;
      emit(s, 'loot', `${me.name} opened a ${label}`, { playerId, id: chest.id, items: loot, to: { ...chest.pos } });
      if (overflow.length) {
        // Backpack full: leave the rest behind as a scrap pile.
        s.chests.push(scrapPile(s, me.pos, overflow, now));
        emit(s, 'info', 'Backpack full! Some loot was left behind.', { playerId });
      }
      return s;
    }
    case 'reload': {
      if (!me || me.downed) return prev;
      const stats = playerWeaponStats(me, now);
      if (now < me.reloadUntil || me.ammo >= stats.magSize) return prev;
      me.reloadUntil = now + stats.reload * 1000;
      me.ammo = stats.magSize;
      emit(s, 'reload', '', { playerId, defId: me.loadout.weapon?.defId ?? 'fists' });
      return s;
    }
    case 'fire':
      return fire(prev, s, me, live, intent, now);
    case 'zap': {
      if (!live || !(s.settings.pvp || s.mode === 'royale')) return prev;
      if (now - me.lastShotAt < 1000) return prev;
      me.lastShotAt = now;
      const victim = Object.values(s.players)
        .filter((p) => pvpTarget(s, me, p))
        .filter((p) => dist(p.pos, me.pos) <= ZAP_RANGE)
        .filter((p) => Math.abs(angleDiffDeg(bearingDeg(me.pos, p.pos), me.heading)) <= ZAP_CONE_DEG)
        .sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos))[0];
      if (!victim) return s;
      const res = damagePlayer(s, victim, ZAP_DAMAGE, now);
      emit(s, 'zap', `${me.name} zapped ${victim.name}!`, { playerId, targetId: victim.id, from: { ...me.pos }, to: { ...victim.pos }, amount: ZAP_DAMAGE, shieldHit: Math.round(res.absorbed) });
      if (res.downed) {
        me.score += 50;
        me.takedowns += 1;
      }
      return s;
    }
    case 'useItem':
      return useItem(prev, s, me, live, intent.uid, now);
    case 'drop': {
      if (!live) return prev;
      const stack = me.backpack.find((b) => b.uid === intent.uid);
      if (!stack) return prev;
      me.backpack = removeItem(me.backpack, stack.uid, stack.qty);
      const { uid: _u, ...rolled } = stack;
      s.chests.push(scrapPile(s, me.pos, [rolled], now));
      emit(s, 'drop', `Dropped ${itemLabel(stack)}`, { playerId, defId: stack.defId });
      return s;
    }
    case 'equip':
      return equip(prev, s, me, live, intent.uid, now);
    case 'placeTrap': {
      if (!live) return prev;
      const res = placeTrap(s, me, intent.uid, intent.pos, now);
      if (res === 'ok') return s;
      if (res === 'limit') {
        emit(s, 'info', `Trap limit reached (${perksOf(me).trapLimit} at once).`, { playerId, stage: 'trapLimit' });
        return s;
      }
      return prev;
    }
    case 'handoff': {
      if (!live) return prev;
      const mate = s.players[intent.toPlayerId];
      if (!mate || mate.id === me.id || crewOf(mate) !== crewOf(me) || mate.downed || mate.out || mate.extracted) return prev;
      if (dist(mate.pos, me.pos) > HANDOFF_RANGE) return prev;
      const stack = me.backpack.find((b) => b.uid === intent.uid);
      if (!stack || me.brought.includes(stack.uid)) return prev;
      const { list, overflow } = addItems(mate.backpack, [stack], backpackSlots(mate));
      if (overflow.length) {
        emit(s, 'info', `${mate.name}'s backpack is full.`, { playerId });
        return s;
      }
      mate.backpack = list;
      me.backpack = removeItem(me.backpack, stack.uid, stack.qty);
      emit(s, 'handoff', `${me.name} gave ${mate.name} ${itemLabel(stack)}`, { playerId, targetId: mate.id, defId: stack.defId, from: { ...me.pos }, to: { ...mate.pos } });
      return s;
    }
    case 'revive': {
      if (!live) return prev;
      const mate = s.players[intent.playerId];
      if (!mate || !mate.downed || mate.out || crewOf(mate) !== crewOf(me) || dist(mate.pos, me.pos) > REVIVE_RANGE) return prev;
      // Reviving itself happens in tick() while you stay close; this just announces it.
      emit(s, 'revive', `${me.name} is reviving ${mate.name}…`, { playerId: mate.id, targetId: me.id, stage: 'start', to: { ...mate.pos } });
      return s;
    }
    case 'buyTurret': {
      if (!live) return prev;
      return buyFieldTurret(s, me, now) ? s : prev;
    }
    case 'craftField': {
      if (!live) return prev;
      const made = craft(me.backpack, intent.recipeId, { level: me.level ?? 1, perks: me.perks, inField: true });
      if ('error' in made) return prev;
      if (made.stash.length > backpackSlots(me)) {
        emit(s, 'info', 'Backpack full: make room to craft that.', { playerId });
        return s;
      }
      me.backpack = made.stash;
      emit(s, 'crafted', `Crafted ${itemLabel(made.crafted)}`, { playerId, defId: made.crafted.defId, to: { ...me.pos } });
      return s;
    }
    case 'pickup': {
      if (!live) return prev;
      return pickUp(s, me, intent.powerUpId, now) ? s : prev;
    }
  }
}

function fire(prev: RaidState, s: RaidState, me: PlayerState, live: boolean, intent: Extract<Intent, { type: 'fire' }>, now: number): RaidState {
  if (!live) return prev;
  const playerId = me.id;
  const stats = playerWeaponStats(me, now);
  if (now < me.reloadUntil) return prev;
  if (now - me.lastShotAt < 1000 / stats.fireRate - 30) return prev;
  const target = resolveTarget(s, me, intent, now);
  me.lastShotAt = now;
  me.ammo -= 1;
  const defId = me.loadout.weapon?.defId ?? 'fists';
  const suppressed = me.loadout.attachments.some((a) => a.defId === 'hush_cap' && Object.values(me.loadout.weapon?.attachments ?? {}).includes(a.uid));
  const shot = { playerId, defId, suppressed, from: { ...me.pos } };
  const reloadAfter = () => {
    if (me.ammo > 0) return;
    me.ammo = stats.magSize;
    me.reloadUntil = now + stats.reload * 1000;
    emit(s, 'reload', '', { playerId, defId });
  };
  // Bosses are big: range counts to their edge.
  const reachDist = target ? Math.max(0, dist(target.pos, me.pos) - (target.kind === 'boss' ? BOSS_RADIUS : 0)) : 0;
  const dmg = target ? damageAt(stats, reachDist) * playerDamageMult(me, now) : 0;
  if (!target || dmg <= 0) {
    // A miss still makes noise and a tracer.
    emit(s, 'shot', '', { ...shot, to: target ? { ...target.pos } : ahead(me.pos, me.heading, stats.range), hits: [] });
    reloadAfter();
    return s;
  }
  // Emit the shot first so the takedown toast and explosion follow it.
  const ev = emit(s, 'shot', '', {
    ...shot,
    botId: target.kind === 'bot' ? target.id : undefined,
    targetId: target.id,
    targetKind: target.kind,
    to: { ...target.pos },
    hits: [],
    weak: intent.weakPoint,
  });
  const hits: HitInfo[] = ev.hits!;
  if (target.kind === 'bot') {
    const victims = [s.bots.find((b) => b.id === target.id)!];
    const t = victims[0];
    if (stats.splash) victims.push(...s.bots.filter((b) => b !== t && (b.burrowedUntil ?? 0) <= now && dist(b.pos, t.pos) <= stats.splash!));
    if (stats.chain) {
      victims.push(
        ...s.bots
          .filter((b) => !victims.includes(b) && (b.burrowedUntil ?? 0) <= now && dist(b.pos, t.pos) <= 6)
          .sort((a, b) => dist(a.pos, t.pos) - dist(b.pos, t.pos))
          .slice(0, stats.chain),
      );
    }
    for (const v of victims) {
      const hit = damageBot(s, v.id, v === t ? dmg : dmg * 0.6, playerId, now);
      if (hit) hits.push(hit);
    }
    // Splash also catches the boss.
    if (stats.splash && s.boss && bossAttackable(s.boss) && dist(s.boss.pos, t.pos) <= stats.splash + BOSS_RADIUS) {
      const hit = damageBoss(s, dmg * 0.6, playerId, now);
      if (hit) hits.push(hit);
    }
  } else if (target.kind === 'boss') {
    const hit = damageBoss(s, dmg, playerId, now, { weakPoint: intent.weakPoint });
    if (hit) hits.push(hit);
  } else if (target.kind === 'hazard') {
    const hit = damageHazard(s, target.id, dmg, playerId);
    if (hit) hits.push(hit);
  } else if (target.kind === 'trap') {
    hits.push(...(shootBarrel(s, target.id, now) ?? []));
  } else if (target.kind === 'player') {
    const victim = s.players[target.id];
    const amount = dmg * PVP_WEAPON_MULT;
    const res = damagePlayer(s, victim, amount, now);
    hits.push({ botId: victim.id, pos: { ...victim.pos }, amount: Math.round(amount), killed: res.downed, targetKind: 'player', shield: Math.round(res.absorbed) });
    emit(s, 'playerHit', '', { playerId: victim.id, targetId: playerId, from: { ...me.pos }, to: { ...victim.pos }, amount: Math.round(amount), shieldHit: Math.round(res.absorbed), shieldBroke: res.broke, defId });
    if (res.downed) {
      me.score += 50;
      me.takedowns += 1;
    }
  }
  reloadAfter();
  return s;
}

function useItem(prev: RaidState, s: RaidState, me: PlayerState, live: boolean, uid: string, now: number): RaidState {
  if (!live) return prev;
  const playerId = me.id;
  const inQuick = me.loadout.quick.find((q) => q.uid === uid);
  const inPack = me.backpack.find((q) => q.uid === uid);
  const stack = inQuick ?? inPack;
  if (!stack) return prev;
  const def = getItem(stack.defId);
  // Using a trap item places it.
  if (def.category === 'trap') return applyIntent(prev, playerId, { type: 'placeTrap', uid }, now);
  const perks = perksOf(me);
  const hits: HitInfo[] = [];
  let to: Vec2 | undefined;
  if (def.category === 'med') {
    if (def.heal) me.hp = Math.min(PLAYER_MAX_HP, me.hp + def.heal * perks.medMult);
    if (def.shield) me.shield = Math.min(Math.max(me.maxShield, 40), me.shield + def.shield * perks.medMult);
  } else if (def.category === 'gadget') {
    const g = perks.gadgetMult;
    const near = s.bots
      .filter((b) => (b.burrowedUntil ?? 0) <= now && dist(b.pos, me.pos) <= (def.radius ?? 15))
      .sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos));
    switch (def.effect) {
      case 'blast':
        near.forEach((b) => {
          const hit = damageBot(s, b.id, def.power * g, playerId, now);
          if (hit) hits.push(hit);
        });
        break;
      case 'snare':
        if (near[0]) {
          const bot = s.bots.find((b) => b.id === near[0].id);
          if (bot) bot.stunnedUntil = now + def.power * 1000 * g;
        }
        break;
      case 'decoy':
        s.decoys.push({ id: `d${s.eventSeq}`, pos: { ...me.pos }, until: now + def.power * 1000 * g });
        break;
      case 'smoke':
        me.smokeUntil = now + def.power * 1000 * g;
        break;
      case 'emp': {
        // Stuns everything nearby; bosses lose 30 shield.
        for (const b of near) {
          const bot = s.bots.find((x) => x.id === b.id);
          if (bot) bot.stunnedUntil = Math.max(bot.stunnedUntil, now + def.power * 1000 * g);
          hits.push({ botId: b.id, pos: { ...b.pos }, amount: 0, killed: false, targetKind: 'bot' });
        }
        if (s.boss && s.boss.hp > 0 && dist(s.boss.pos, me.pos) <= (def.radius ?? 8) + BOSS_RADIUS) {
          const drained = Math.min(s.boss.shield, 30 * g);
          s.boss.shield -= drained;
          hits.push({ botId: 'boss', pos: { ...s.boss.pos }, amount: Math.round(drained), killed: false, targetKind: 'boss', shield: Math.round(drained) });
        }
        break;
      }
      case 'mine':
      case 'holo':
        to = { ...placeGadget(s, me, def, now).pos };
        break;
    }
  } else {
    return prev;
  }
  if (inQuick) me.loadout.quick = removeItem(me.loadout.quick, stack.uid);
  else me.backpack = removeItem(me.backpack, stack.uid);
  emit(s, 'item', `${me.name} used ${def.name}`, {
    playerId,
    defId: def.id,
    effect: def.category === 'gadget' ? def.effect : 'heal',
    from: { ...me.pos },
    to: to ?? hits[0]?.pos ?? ahead(me.pos, me.heading, 4),
    radius: def.category === 'gadget' ? def.radius : undefined,
    hits,
  });
  return s;
}

function equip(prev: RaidState, s: RaidState, me: PlayerState, live: boolean, uid: string, now: number): RaidState {
  if (!live) return prev;
  const fromPack = me.backpack.find((b) => b.uid === uid);
  const fromStow = me.stowed.find((b) => b.uid === uid);
  const item = fromPack ?? fromStow;
  if (!item) return prev;
  const def = getItem(item.defId);
  const take = () => {
    if (fromPack) me.backpack = me.backpack.filter((b) => b.uid !== item.uid);
    else me.stowed = me.stowed.filter((b) => b.uid !== item.uid);
  };
  if (isWeapon(def)) {
    take();
    const old = me.loadout.weapon;
    // Attachments that fit move over to the new weapon.
    const carried: NonNullable<ItemStack['attachments']> = {};
    for (const [slot, attUid] of Object.entries(old?.attachments ?? {}) as [keyof typeof carried, string][]) {
      if (def.slots.includes(slot)) carried[slot] = attUid;
    }
    const next: ItemStack = { ...item, attachments: { ...carried, ...(item.attachments ?? {}) } };
    if (old) putAway(s, me, { ...old, attachments: {} }, now);
    me.loadout.weapon = next;
    const stats = playerWeaponStats(me, now);
    me.ammo = stats.magSize;
    me.reloadUntil = now + stats.reload * 1000;
  } else if (def.category === 'shield') {
    take();
    if (me.loadout.shield) putAway(s, me, me.loadout.shield, now);
    me.loadout.shield = item;
    me.maxShield = def.shield + perksOf(me).extraShield;
    me.shield = Math.min(me.shield, me.maxShield);
  } else if (isAttachment(def)) {
    const weapon = me.loadout.weapon;
    if (!weapon) return prev;
    const wdef = getItem(weapon.defId);
    if (!isWeapon(wdef) || !wdef.slots.includes(def.slot)) return prev;
    take();
    const oldUid = weapon.attachments?.[def.slot];
    const oldAtt = me.loadout.attachments.find((a) => a.uid === oldUid);
    if (oldAtt) {
      me.loadout.attachments = me.loadout.attachments.filter((a) => a.uid !== oldAtt.uid);
      putAway(s, me, oldAtt, now);
    }
    me.loadout.attachments.push(item);
    weapon.attachments = { ...(weapon.attachments ?? {}), [def.slot]: item.uid };
    me.ammo = Math.min(me.ammo, playerWeaponStats(me, now).magSize);
  } else {
    return prev;
  }
  emit(s, 'equip', `Equipped ${itemLabel(item)}`, { playerId: me.id, defId: item.defId });
  return s;
}

/** Advance the simulation by real time. Call ~4–10×/s on the host. */
export function tick(prev: RaidState, now: number): RaidState {
  if (prev.phase !== 'live') return prev;
  const s = clone(prev);
  const dt = Math.min(1, Math.max(0, (now - prev.lastTickAt) / 1000));
  s.clock = now;
  s.lastTickAt = now;
  const rng = createRng(s.rngState);
  const mode = modeOf(s);

  // Beacon reveal.
  if (mode.beacon && prev.lastTickAt < s.beaconRevealAt && now >= s.beaconRevealAt) {
    emit(s, 'beacon', 'The Lift Beacon is live! Get there to extract!', { to: { ...s.beacon } });
  }

  processEmergences(s, now, rng);

  // Shades are invisible unless someone is close or has Radar Ping.
  const watchers = activeIn(s).filter((p) => !p.downed);
  for (const b of s.bots) {
    if (b.kind !== 'shade') continue;
    b.hidden = !watchers.some((p) => dist(p.pos, b.pos) <= SHADE_REVEAL || (hasBuff(p, 'ping', now) && dist(p.pos, b.pos) <= 40));
  }

  // Bots.
  const world = {
    radius: s.settings.radius,
    difficulty: s.settings.difficulty,
    players: activeIn(s),
    chests: s.chests,
    decoys: [...s.decoys, ...trapDecoys(s, now)],
    grid: s.layout?.grid,
    structures: trapStructures(s),
    relay: s.relay && s.relay.hp > 0 ? s.relay.pos : undefined,
    slowZones: trapSlowZones(s),
  };
  const stepped = s.bots.map((b) => ({ before: b, r: stepBot(b, world, dt, now, rng) }));
  s.bots = stepped.map((x) => x.r.bot);
  for (const { before: b, r } of stepped) {
    if (r.bot.targetId && r.bot.targetId !== b.targetId && r.bot.mode !== 'latched') {
      emit(s, 'botAlert', '', { botId: b.id, botKind: b.kind, playerId: r.bot.targetId, from: { ...r.bot.pos } });
    }
    for (const hit of r.hits) {
      if (hit.targetKind === 'player') {
        const p = s.players[hit.targetId];
        if (!p || p.downed) continue;
        // The shot event goes out before any downed event it causes.
        const ev = emit(s, 'botShot', '', { botId: b.id, botKind: b.kind, playerId: p.id, from: { ...r.bot.pos }, to: { ...p.pos }, amount: Math.round(hit.amount), targetKind: 'player' });
        const res = damagePlayer(s, p, hit.amount, now);
        ev.shieldHit = Math.round(res.absorbed);
        ev.shieldBroke = res.broke;
        if (b.kind === 'spore' && !p.downed) {
          p.buffs = [...(p.buffs ?? []).filter((x) => x.kind !== 'slowed'), { kind: 'slowed', until: now + 1500 }];
        }
      } else if (hit.targetKind === 'trap') {
        emit(s, 'botShot', '', { botId: b.id, botKind: b.kind, targetId: hit.targetId, targetKind: 'trap', from: { ...r.bot.pos }, to: { ...(s.traps.find((t) => t.id === hit.targetId)?.pos ?? r.bot.pos) }, amount: Math.round(hit.amount) });
        damageTrap(s, hit.targetId, hit.amount);
      } else if (hit.targetKind === 'relay' && s.relay) {
        // The Relay is armored: bots chip at it, so a crew has time to respond.
        s.relay.hp = Math.max(0, s.relay.hp - hit.amount * RELAY_ARMOR);
        emit(s, 'relayHit', s.relay.hp <= 0 ? 'The Relay has fallen!' : '', {
          botId: b.id,
          botKind: b.kind,
          from: { ...r.bot.pos },
          to: { ...s.relay.pos },
          amount: Math.round(hit.amount),
          stage: Math.round(s.relay.hp),
        });
      }
    }
    if (r.lootedChestId) {
      const c = s.chests.find((x) => x.id === r.lootedChestId);
      if (!c || c.opened) {
        // Another bot got there first this tick: don't let this one keep a copy of the loot.
        r.bot.carried = b.carried;
      } else {
        c.opened = true;
        c.openedBy = b.id;
        emit(s, 'botLoot', `A ${BOT_INFO[b.kind].label} ${b.kind === 'leech' ? 'drained' : 'looted'} a ${c.kind === 'scrap' ? SCRAP_LABEL : CHEST_INFO[c.kind].label}!`, {
          botId: b.id,
          botKind: b.kind,
          id: c.id,
          to: { ...c.pos },
        });
      }
    }
  }

  // Respawn bots so the map doesn't go quiet.
  if (mode.ambient && s.bots.length < s.targetBotCount && now >= s.nextBotSpawnAt) {
    const pos = pointInRing(rng.next, s.settings.radius * 0.35, s.settings.radius * 0.7);
    const spot = s.layout ? (s.groundSpawns.length ? rng.pick(s.groundSpawns) : s.arena.center) : pos;
    s.bots.push(makeBot(`b${s.eventSeq}_${s.bots.length}_${now % 100000}`, pickBotKind(rng, s.threat), { ...spot }, s.settings.difficulty));
    s.nextBotSpawnAt = now + BOT_RESPAWN_MS;
  }

  // v2 systems.
  tickTraps(s, now);
  tickPowerUps(s, now, rng);
  tickHazards(s, now, dt, rng);
  if (mode.ambient) tickAmbientEmergence(s, now, rng);
  tickBoss(s, now, dt, rng);
  tickRevives(s, now, dt);
  mode.onTick(s, now, dt, rng);

  // Extraction.
  const beaconLive = mode.beacon && now >= s.beaconRevealAt;
  for (const p of Object.values(s.players)) {
    if (p.downed || p.extracted || p.out) continue;
    if (beaconLive && dist(p.pos, s.beacon) <= BEACON_RANGE) {
      p.extractProgress += dt;
      if (p.extractProgress >= Math.max(2, EXTRACT_SECONDS - perksOf(p).extractFaster)) {
        p.extracted = true;
        p.score += totalPoints(p.backpack);
        addXp(p, XP.extraction);
        emit(s, 'extract', `${p.name} extracted with ${p.backpack.length} items!`, { playerId: p.id });
      }
    } else {
      p.extractProgress = 0;
    }
  }

  // Cleanup.
  s.decoys = s.decoys.filter((d) => d.until > now);
  s.chests = s.chests.filter((c) => !(c.kind === 'scrap' && (c.opened || (c.expiresAt ?? Infinity) < now)));
  for (const p of Object.values(s.players)) p.buffs = (p.buffs ?? []).filter((b) => b.until > now);

  if (mode.isOver(s, now)) {
    s.phase = 'ended';
    s.winner = mode.winner(s);
    if (s.winner) {
      const text =
        s.winner === 'team'
          ? 'Victory! The New Signal grows stronger.'
          : `${s.players[s.winner]?.name ?? (s.winner === 'ember' ? 'Team Ember' : s.winner === 'tide' ? 'Team Tide' : s.winner)} wins!`;
      emit(s, 'win', text, { crew: s.winner, stage: s.mode });
    }
    emit(s, 'info', 'Raid over!');
  }
  s.rngState = rng.state();
  return s;
}

/** A downed player is revived by a crewmate standing within 3 m for 5 s (Field Medic is faster). */
function tickRevives(s: RaidState, now: number, dt: number) {
  for (const p of Object.values(s.players)) {
    if (!p.downed || p.out) continue;
    const helper = Object.values(s.players)
      .filter((m) => m.id !== p.id && crewOf(m) === crewOf(p) && !m.downed && !m.out && !m.extracted && dist(m.pos, p.pos) <= REVIVE_RANGE)
      .sort((a, b) => perksOf(b).reviveFaster - perksOf(a).reviveFaster)[0];
    if (!helper) {
      p.reviveProgress = 0;
      continue;
    }
    if (p.reviveProgress === 0) emit(s, 'revive', '', { playerId: p.id, targetId: helper.id, stage: 'start', to: { ...p.pos } });
    p.reviveProgress += dt;
    const need = Math.max(1, REVIVE_SECONDS - perksOf(helper).reviveFaster);
    if (p.reviveProgress >= need) {
      p.downed = false;
      p.downedAt = 0;
      p.reviveProgress = 0;
      p.hp = REVIVE_HP;
      p.shield = 0;
      emit(s, 'revive', `${helper.name} revived ${p.name}!`, { playerId: p.id, targetId: helper.id, stage: 'done', to: { ...p.pos } });
    }
  }
}

/** Fraction of bot damage the Choir Relay takes (Hold the Line tuning). */
export const RELAY_ARMOR = 0.5;

export function raidResults(s: RaidState): RaidResult[] {
  const mode = MODES[s.mode ?? 'extraction'];
  // Signal Booster: the best multiplier on your crew applies to everyone in it.
  const crewMult: Record<string, number> = {};
  for (const p of Object.values(s.players)) crewMult[crewOf(p)] = Math.max(crewMult[crewOf(p)] ?? 1, perksOf(p).xpMult);
  return Object.values(s.players)
    .map((p): RaidResult => {
      const won = mode.won(s, p);
      const banks = mode.banks(s, p);
      const banked = banks ? [...p.backpack, ...foundGear(p)] : [];
      const bankedPoints = totalPoints(banked);
      const bossDefeated = !!s.bossDefeated && !p.out;
      const mult = crewMult[crewOf(p)] ?? 1;
      const takedowns = p.takedownsByKind ?? {};
      const xp = xpForRaid({
        chests: p.chestsOpened ?? 0,
        takedowns,
        bossDefeated,
        extracted: p.extracted,
        pointsBanked: bankedPoints,
        trapKills: p.trapKills ?? 0,
        xpMult: mult,
      });
      const takedownXp = xp.lines.find((l) => l.label.startsWith('Takedowns'))?.xp ?? 0;
      const scrip = Math.floor(bankedPoints / 5) + (p.extracted ? 25 : 0) + (bossDefeated ? 100 : 0) + (won && s.mode !== 'extraction' ? 50 : 0);
      return {
        playerId: p.id,
        name: p.name,
        team: p.team,
        extracted: p.extracted,
        banked,
        returnedQuick: p.loadout.quick,
        score: p.score,
        takedowns: p.takedowns,
        xpEarned: xp.total,
        xp: {
          chests: p.chestsOpened ?? 0,
          takedowns: Object.values(takedowns).reduce((n, c) => n + (c ?? 0), 0),
          takedownXp,
          trapKills: p.trapKills ?? 0,
          bossDefeated,
          extracted: p.extracted,
          won,
          bankedPoints,
          mult,
        },
        scripEarned: scrip,
        trapsPlaced: p.trapsPlaced ?? 0,
        bossDefeated: bossDefeated ? s.bossDefeated : undefined,
        won,
        mode: s.mode ?? 'extraction',
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** Gear found and equipped during the raid (brought gear never left the stash, so it isn't banked again). */
function foundGear(p: PlayerState): ItemStack[] {
  const gear = [p.loadout.weapon, p.loadout.shield, ...p.loadout.attachments].filter(
    (x): x is ItemStack => !!x && !p.brought.includes(x.uid),
  );
  return gear.map((g) => {
    if (!g.attachments) return g;
    const kept = Object.fromEntries(Object.entries(g.attachments).filter(([, u]) => !p.brought.includes(u!)));
    return { ...g, attachments: kept };
  });
}

export function teamScores(s: RaidState): Record<Team, number> {
  const scores: Record<Team, number> = { ember: 0, tide: 0 };
  for (const p of Object.values(s.players)) scores[p.team] += p.score;
  return scores;
}

export function describeLoot(items: { defId: string; tier: number; qty: number }[]): string {
  return items.map((i) => `${i.qty > 1 ? `${i.qty}× ` : ''}${itemLabel(i)}`).join(', ');
}

/** Clamp a client's perks to the ranges the skill tree can actually produce (3 ranks max per skill). */
export function sanitizePerks(p: Perks | undefined): Perks {
  if (!p) return { ...NO_PERKS };
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  return {
    damageMult: num(p.damageMult, 1, 1.15, 1),
    reloadMult: num(p.reloadMult, 0.7, 1, 1),
    magMult: num(p.magMult, 1, 1.3, 1),
    bossDamageMult: num(p.bossDamageMult, 1, 1.3, 1),
    extraShield: num(p.extraShield, 0, 30, 0),
    lastStand: !!p.lastStand,
    radarBonus: num(p.radarBonus, 0, 24, 0),
    backpackBonus: Math.round(num(p.backpackBonus, 0, 6, 0)),
    medMult: num(p.medMult, 1, 1.6, 1),
    reviveFaster: num(p.reviveFaster, 0, 3, 0),
    luckBonus: num(p.luckBonus, 0, 1, 0),
    extractFaster: num(p.extractFaster, 0, 6, 0),
    xpMult: num(p.xpMult, 1, 1.3, 1),
    trapLimit: Math.round(num(p.trapLimit, 2, 5, 2)),
    trapDamageMult: num(p.trapDamageMult, 1, 1.45, 1),
    gadgetMult: num(p.gadgetMult, 1, 1.6, 1),
    craftDiscount: num(p.craftDiscount, 0, 0.3, 0),
    bonusMaterialChance: num(p.bonusMaterialChance, 0, 0.3, 0),
    turret: !!p.turret,
    turretMult: num(p.turretMult, 1, 1.6, 1),
  };
}
