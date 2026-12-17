/**
 * The raid simulation. Runs only on the host device; clients send Intents and
 * render the snapshots the host broadcasts. Everything here is pure: (state, input) → state.
 */
import { BOT_INFO, makeBot, stepBot } from './bots';
import { PLAYER_MAX_HP, applyDamage, damageAt, weaponStats } from './combat';
import { LatLon, Vec2, angleDiffDeg, bearingDeg, dist, pointInRing } from './geo';
import { ItemStack, getItem, isAttachment, isWeapon, itemLabel } from './items';
import { BACKPACK_SLOTS, addItems, removeItem, splitForDowned, totalPoints } from './inventory';
import { CHEST_INFO, SCRAP_LABEL, bestRarity } from './loot';
import { JOIN_SLACK, generateMap, pickBotKind } from './map';
import { createRng } from './rng';
import {
  Chest,
  GameEvent,
  GameEventKind,
  HitInfo,
  Intent,
  Loadout,
  PlayerState,
  RaidResult,
  RaidSettings,
  RaidState,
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
export const SCRAP_LIFETIME_MS = 4 * 60 * 1000;
const MAX_EVENTS = 80;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export function createLobby(opts: {
  code: string;
  hostId: string;
  seed: number;
  center: LatLon;
  settings: RaidSettings;
  now: number;
}): RaidState {
  return {
    code: opts.code,
    hostId: opts.hostId,
    seed: opts.seed,
    rngState: opts.seed,
    center: opts.center,
    settings: opts.settings,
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
  };
}

function emit(s: RaidState, kind: GameEventKind, text: string, extra: Partial<GameEvent> = {}): GameEvent {
  s.eventSeq += 1;
  const ev: GameEvent = { seq: s.eventSeq, at: s.clock, kind, text, ...extra };
  s.events.push(ev);
  if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
  return ev;
}

function newPlayer(id: string, name: string, team: Team, loadout: Loadout, pos: Vec2, now: number): PlayerState {
  const shieldDef = loadout.shield ? getItem(loadout.shield.defId) : null;
  const maxShield = shieldDef && shieldDef.category === 'shield' ? shieldDef.shield : 0;
  return {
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
    ammo: weaponStats(loadout.weapon, loadout.attachments).magSize,
    reloadUntil: 0,
    lastShotAt: 0,
    smokeUntil: 0,
    score: 0,
    takedowns: 0,
    lastSeenAt: now,
    brought: [loadout.weapon?.uid, loadout.shield?.uid, ...loadout.attachments.map((a) => a.uid)].filter((u): u is string => !!u),
    stowed: [],
  };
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
  const { list, overflow } = addItems(p.backpack, [item], BACKPACK_SLOTS);
  p.backpack = list;
  if (overflow.length) s.chests.push(scrapPile(s, p.pos, overflow, now));
}

export function startRaid(prev: RaidState, now: number): RaidState {
  const s = clone(prev);
  const players = Object.values(s.players);
  const map = generateMap(s.seed, s.settings, players.length);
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
  s.rngState = map.rngState;
  s.startedAt = now;
  s.endsAt = now + s.settings.durationSec * 1000;
  s.beaconRevealAt = Math.max(now, s.endsAt - BEACON_LEAD_MS);
  s.nextBotSpawnAt = now + BOT_RESPAWN_MS;
  for (const p of players) {
    const fresh = newPlayer(p.id, p.name, p.team, p.loadout, p.pos, now);
    s.players[p.id] = { ...fresh, heading: p.heading };
  }
  emit(s, 'start', `${s.mapName} — Threat ${s.threat}. Go loot!`);
  return s;
}

/** Apply one player intent. Invalid intents are ignored (state returned unchanged). */
export function applyIntent(prev: RaidState, playerId: string, intent: Intent, now: number): RaidState {
  const s = clone(prev);
  s.clock = now;
  const me = s.players[playerId];

  switch (intent.type) {
    case 'join': {
      if (s.phase !== 'lobby') return prev;
      if (Math.hypot(intent.pos.x, intent.pos.y) > s.settings.radius + JOIN_SLACK) return prev;
      if (!me && Object.keys(s.players).length >= 8) return prev;
      s.players[playerId] = newPlayer(playerId, intent.name, intent.team, intent.loadout, intent.pos, now);
      emit(s, 'info', `${s.players[playerId].name} joined ${intent.team === 'ember' ? 'Ember' : 'Tide'}`);
      return s;
    }
    case 'leave': {
      if (!me) return prev;
      delete s.players[playerId];
      return s;
    }
    case 'setTeam': {
      if (!me || s.phase !== 'lobby') return prev;
      me.team = intent.team;
      return s;
    }
    case 'move': {
      if (!me) return prev;
      me.pos = intent.pos;
      me.heading = intent.heading;
      me.lastSeenAt = now;
      // Reboot at camp.
      if (s.phase === 'live' && me.downed && dist(me.pos, s.camps[me.team]) <= CAMP_RANGE) {
        me.downed = false;
        me.hp = PLAYER_MAX_HP;
        me.shield = 0;
        emit(s, 'reboot', `${me.name} rebooted at camp`, { playerId });
      }
      return s;
    }
    case 'openChest': {
      if (!me || s.phase !== 'live' || me.downed || me.extracted) return prev;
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
      const { list, overflow } = addItems(me.backpack, chest.items, BACKPACK_SLOTS);
      me.backpack = list;
      chest.opened = true;
      chest.openedBy = playerId;
      const label = chest.kind === 'scrap' ? SCRAP_LABEL : CHEST_INFO[chest.kind].label;
      emit(s, 'loot', `${me.name} opened a ${label}`, { playerId, items: chest.items, to: { ...chest.pos } });
      if (overflow.length) {
        // Backpack full: leave the rest behind as a scrap pile.
        s.chests.push(scrapPile(s, me.pos, overflow, now));
        emit(s, 'info', 'Backpack full! Some loot was left behind.', { playerId });
      }
      return s;
    }
    case 'reload': {
      if (!me || me.downed) return prev;
      const stats = weaponStats(me.loadout.weapon, me.loadout.attachments);
      if (now < me.reloadUntil || me.ammo >= stats.magSize) return prev;
      me.reloadUntil = now + stats.reload * 1000;
      me.ammo = stats.magSize;
      emit(s, 'reload', '', { playerId, defId: me.loadout.weapon?.defId ?? 'fists' });
      return s;
    }
    case 'fire': {
      if (!me || s.phase !== 'live' || me.downed || me.extracted) return prev;
      const stats = weaponStats(me.loadout.weapon, me.loadout.attachments);
      if (now < me.reloadUntil) return prev;
      if (now - me.lastShotAt < 1000 / stats.fireRate - 30) return prev;
      // Target: the bot that was tapped, or the closest one in front of the player.
      const target =
        (intent.botId ? s.bots.find((b) => b.id === intent.botId) : undefined) ??
        s.bots
          .filter((b) => Math.abs(angleDiffDeg(bearingDeg(me.pos, b.pos), me.heading)) <= 25)
          .sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos))[0];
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
      const dmg = target ? damageAt(stats, dist(target.pos, me.pos)) : 0;
      if (!target || dmg <= 0) {
        // A miss still makes noise and a tracer.
        emit(s, 'shot', '', { ...shot, to: target ? { ...target.pos } : ahead(me.pos, me.heading, stats.range), hits: [] });
        reloadAfter();
        return s;
      }
      const victims = [target];
      if (stats.splash) victims.push(...s.bots.filter((b) => b !== target && dist(b.pos, target.pos) <= stats.splash!));
      if (stats.chain) {
        victims.push(
          ...s.bots
            .filter((b) => !victims.includes(b) && dist(b.pos, target.pos) <= 6)
            .sort((a, b) => dist(a.pos, target.pos) - dist(b.pos, target.pos))
            .slice(0, stats.chain),
        );
      }
      // Emit the shot first so the takedown toast and explosion follow it.
      const ev = emit(s, 'shot', '', { ...shot, botId: target.id, to: { ...target.pos }, hits: [] });
      for (const v of victims) {
        const hit = damageBot(s, v.id, v === target ? dmg : dmg * 0.6, playerId, now);
        if (hit) ev.hits!.push(hit);
      }
      reloadAfter();
      return s;
    }
    case 'zap': {
      if (!me || s.phase !== 'live' || !s.settings.pvp || me.downed || me.extracted) return prev;
      if (now - me.lastShotAt < 1000) return prev;
      me.lastShotAt = now;
      const victim = Object.values(s.players)
        .filter((p) => p.team !== me.team && !p.downed && !p.extracted)
        .filter((p) => dist(p.pos, me.pos) <= ZAP_RANGE)
        .filter((p) => Math.abs(angleDiffDeg(bearingDeg(me.pos, p.pos), me.heading)) <= ZAP_CONE_DEG)
        .sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos))[0];
      if (!victim) return s;
      Object.assign(victim, applyDamage(victim, ZAP_DAMAGE));
      emit(s, 'zap', `${me.name} zapped ${victim.name}!`, { playerId, from: { ...me.pos }, to: { ...victim.pos }, amount: ZAP_DAMAGE });
      if (victim.hp <= 0) {
        me.score += 50;
        me.takedowns += 1;
        downPlayer(s, victim, now);
      }
      return s;
    }
    case 'useItem': {
      if (!me || s.phase !== 'live' || me.downed || me.extracted) return prev;
      const inQuick = me.loadout.quick.find((q) => q.uid === intent.uid);
      const inPack = me.backpack.find((q) => q.uid === intent.uid);
      const stack = inQuick ?? inPack;
      if (!stack) return prev;
      const def = getItem(stack.defId);
      const hits: HitInfo[] = [];
      if (def.category === 'med') {
        if (def.heal) me.hp = Math.min(PLAYER_MAX_HP, me.hp + def.heal);
        if (def.shield) me.shield = Math.min(Math.max(me.maxShield, 40), me.shield + def.shield);
      } else if (def.category === 'gadget') {
        const near = s.bots
          .filter((b) => dist(b.pos, me.pos) <= (def.radius ?? 15))
          .sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos));
        if (def.effect === 'blast')
          near.forEach((b) => {
            const hit = damageBot(s, b.id, def.power, playerId, now);
            if (hit) hits.push(hit);
          });
        if (def.effect === 'snare' && near[0]) {
          const bot = s.bots.find((b) => b.id === near[0].id);
          if (bot) bot.stunnedUntil = now + def.power * 1000;
        }
        if (def.effect === 'decoy') s.decoys.push({ id: `d${s.eventSeq}`, pos: { ...me.pos }, until: now + def.power * 1000 });
        if (def.effect === 'smoke') me.smokeUntil = now + def.power * 1000;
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
        to: hits[0]?.pos ?? ahead(me.pos, me.heading, 4),
        hits,
      });
      return s;
    }
    case 'drop': {
      if (!me || s.phase !== 'live' || me.downed || me.extracted) return prev;
      const stack = me.backpack.find((b) => b.uid === intent.uid);
      if (!stack) return prev;
      me.backpack = removeItem(me.backpack, stack.uid, stack.qty);
      const { uid: _u, ...rolled } = stack;
      s.chests.push(scrapPile(s, me.pos, [rolled], now));
      emit(s, 'drop', `Dropped ${itemLabel(stack)}`, { playerId, defId: stack.defId });
      return s;
    }
    case 'equip': {
      if (!me || s.phase !== 'live' || me.downed || me.extracted) return prev;
      const fromPack = me.backpack.find((b) => b.uid === intent.uid);
      const fromStow = me.stowed.find((b) => b.uid === intent.uid);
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
        const stats = weaponStats(next, me.loadout.attachments);
        me.ammo = stats.magSize;
        me.reloadUntil = now + stats.reload * 1000;
      } else if (def.category === 'shield') {
        take();
        if (me.loadout.shield) putAway(s, me, me.loadout.shield, now);
        me.loadout.shield = item;
        me.maxShield = def.shield;
        me.shield = Math.min(me.shield, def.shield);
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
        me.ammo = Math.min(me.ammo, weaponStats(weapon, me.loadout.attachments).magSize);
      } else {
        return prev;
      }
      emit(s, 'equip', `Equipped ${itemLabel(item)}`, { playerId, defId: item.defId });
      return s;
    }
  }
}

function scrapPile(s: RaidState, pos: Vec2, items: Chest['items'], now: number): Chest {
  return {
    id: `s${s.eventSeq}_${s.chests.length}`,
    kind: 'scrap',
    pos: { ...pos },
    zone: 0,
    items,
    rarity: bestRarity(items),
    opened: false,
    expiresAt: now + SCRAP_LIFETIME_MS,
  };
}

function damageBot(s: RaidState, botId: string, amount: number, byPlayerId: string, now: number): HitInfo | null {
  const bot = s.bots.find((b) => b.id === botId);
  if (!bot) return null;
  bot.hp = Math.max(0, bot.hp - amount);
  const hit: HitInfo = { botId, pos: { ...bot.pos }, amount: Math.round(amount), killed: bot.hp <= 0 };
  if (bot.hp > 0) return hit;
  s.bots = s.bots.filter((b) => b.id !== botId);
  const p = s.players[byPlayerId];
  const info = BOT_INFO[bot.kind];
  if (p) {
    p.score += info.points;
    p.takedowns += 1;
  }
  emit(s, 'takedown', `${p?.name ?? 'Someone'} took down a ${info.label}!`, {
    playerId: byPlayerId,
    botId,
    botKind: bot.kind,
    to: { ...bot.pos },
  });
  if (bot.carried.length) s.chests.push(scrapPile(s, bot.pos, bot.carried, now));
  return hit;
}

function downPlayer(s: RaidState, p: PlayerState, now: number) {
  p.downed = true;
  p.hp = 0;
  p.shield = 0;
  p.extractProgress = 0;
  const { kept, dropped } = splitForDowned(p.backpack);
  p.backpack = kept;
  if (dropped.length) s.chests.push(scrapPile(s, p.pos, dropped.map(({ uid: _u, ...r }) => r), now));
  emit(s, 'downed', `${p.name} is down! Walk back to camp to reboot.`, { playerId: p.id, to: { ...p.pos } });
}

/** Advance the simulation by real time. Call ~4–10×/s on the host. */
export function tick(prev: RaidState, now: number): RaidState {
  if (prev.phase !== 'live') return prev;
  const s = clone(prev);
  const dt = Math.min(1, Math.max(0, (now - prev.lastTickAt) / 1000));
  s.clock = now;
  s.lastTickAt = now;
  const rng = createRng(s.rngState);

  // Beacon reveal.
  if (prev.lastTickAt < s.beaconRevealAt && now >= s.beaconRevealAt) {
    emit(s, 'beacon', 'The Lift Beacon is live! Get there to extract!');
  }

  // Bots.
  const activePlayers = Object.values(s.players);
  const world = {
    radius: s.settings.radius,
    difficulty: s.settings.difficulty,
    players: activePlayers,
    chests: s.chests,
    decoys: s.decoys,
  };
  s.bots = s.bots.map((b) => {
    const r = stepBot(b, world, dt, now, rng);
    if (r.bot.targetId && r.bot.targetId !== b.targetId) {
      emit(s, 'botAlert', '', { botId: b.id, botKind: b.kind, playerId: r.bot.targetId, from: { ...r.bot.pos } });
    }
    for (const hit of r.hits) {
      const p = s.players[hit.playerId];
      if (!p || p.downed) continue;
      const before = p.shield;
      Object.assign(p, applyDamage(p, hit.amount));
      emit(s, 'botShot', '', {
        botId: b.id,
        botKind: b.kind,
        playerId: p.id,
        from: { ...r.bot.pos },
        to: { ...p.pos },
        amount: Math.round(hit.amount),
        shieldHit: Math.round(before - p.shield),
        shieldBroke: before > 0 && p.shield <= 0,
      });
      if (p.hp <= 0) downPlayer(s, p, now);
    }
    if (r.lootedChestId) {
      const c = s.chests.find((x) => x.id === r.lootedChestId);
      if (c && !c.opened) {
        c.opened = true;
        c.openedBy = b.id;
        emit(s, 'botLoot', `A ${BOT_INFO[b.kind].label} looted a ${c.kind === 'scrap' ? SCRAP_LABEL : CHEST_INFO[c.kind].label}!`);
      }
    }
    return r.bot;
  });

  // Respawn bots so the map doesn't go quiet.
  if (s.bots.length < s.targetBotCount && now >= s.nextBotSpawnAt) {
    const pos = pointInRing(rng.next, s.settings.radius * 0.35, s.settings.radius * 0.7);
    s.bots.push(makeBot(`b${s.eventSeq}_${s.bots.length}_${now % 100000}`, pickBotKind(rng, s.threat), pos, s.settings.difficulty));
    s.nextBotSpawnAt = now + BOT_RESPAWN_MS;
  }

  // Extraction.
  const beaconLive = now >= s.beaconRevealAt;
  for (const p of Object.values(s.players)) {
    if (p.downed || p.extracted) continue;
    if (beaconLive && dist(p.pos, s.beacon) <= BEACON_RANGE) {
      p.extractProgress += dt;
      if (p.extractProgress >= EXTRACT_SECONDS) {
        p.extracted = true;
        p.score += totalPoints(p.backpack);
        emit(s, 'extract', `${p.name} extracted with ${p.backpack.length} items!`, { playerId: p.id });
      }
    } else {
      p.extractProgress = 0;
    }
  }

  // Cleanup.
  s.decoys = s.decoys.filter((d) => d.until > now);
  s.chests = s.chests.filter((c) => !(c.kind === 'scrap' && (c.opened || (c.expiresAt ?? Infinity) < now)));

  const everyoneDone = activePlayers.length > 0 && activePlayers.every((p) => p.extracted);
  if (now >= s.endsAt || everyoneDone) {
    s.phase = 'ended';
    emit(s, 'info', 'Raid over!');
  }
  s.rngState = rng.state();
  return s;
}

export function raidResults(s: RaidState): RaidResult[] {
  return Object.values(s.players)
    .map((p) => ({
      playerId: p.id,
      name: p.name,
      team: p.team,
      extracted: p.extracted,
      banked: p.extracted ? [...p.backpack, ...foundGear(p)] : [],
      returnedQuick: p.loadout.quick,
      score: p.score,
      takedowns: p.takedowns,
    }))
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
