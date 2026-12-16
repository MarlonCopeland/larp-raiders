import { Vec2, clamp, dist, pointInRing } from './geo';
import { CHEST_INFO, ChestKind, bestRarity, luckFor, rollChest } from './loot';
import { Rng, createRng } from './rng';
import { Bot, BotKind, Chest, RaidSettings, Team } from './types';
import { BOT_INFO, makeBot } from './bots';

export const MAP_TIERS = [
  { maxRadius: 20, name: 'Backyard Skirmish', tier: 1 },
  { maxRadius: 40, name: 'Block Party', tier: 2 },
  { maxRadius: 70, name: 'Park Expedition', tier: 3 },
  { maxRadius: 110, name: 'Neighborhood Siege', tier: 4 },
  { maxRadius: Infinity, name: 'Wasteland Run', tier: 5 },
];
export const MAX_RADIUS = 150;
export const MIN_RADIUS = 10;
/** Players may join from this far outside the circle. */
export const JOIN_SLACK = 20;

export function mapTierFor(radius: number) {
  return MAP_TIERS.find((t) => radius <= t.maxRadius)!;
}

export function threatFor(radius: number, players: number): number {
  return clamp(mapTierFor(radius).tier + Math.floor(Math.max(0, players - 1) / 2), 1, 5);
}

export function chestCountFor(radius: number, players: number): number {
  return Math.round(clamp(6 + 3 * players + radius / 10, 8, 40));
}

export function botCountFor(threat: number, players: number): number {
  return clamp(threat + players, 2, 12);
}

/** Zone index from distance to center: 2 core, 1 midlands, 0 outskirts. */
export function zoneOf(pos: Vec2, radius: number): number {
  const f = Math.hypot(pos.x, pos.y) / radius;
  return f < 0.35 ? 2 : f < 0.7 ? 1 : 0;
}
export const ZONE_NAMES = ['Outskirts', 'Midlands', 'Core'];
const ZONE_RINGS: [number, number][] = [
  [0.7, 0.97],
  [0.35, 0.7],
  [0.05, 0.35],
];

const KIND_WEIGHTS: Record<number, [Exclude<ChestKind, 'scrap' | 'vault'>, number][]> = {
  0: [['supply', 60], ['med', 25], ['tool', 15]],
  1: [['supply', 40], ['tool', 30], ['med', 20], ['armored', 10]],
  2: [['armored', 40], ['supply', 30], ['tool', 20], ['med', 10]],
};

export type GeneratedMap = {
  threat: number;
  mapName: string;
  chests: Chest[];
  bots: Bot[];
  camps: Record<Team, Vec2>;
  beacon: Vec2;
  targetBotCount: number;
  rngState: number;
};

function placePoint(rng: Rng, ring: [number, number], radius: number, taken: Vec2[], spacing: number): Vec2 {
  let space = spacing;
  for (let attempt = 0; attempt < 400; attempt++) {
    if (attempt > 0 && attempt % 40 === 0) space *= 0.85;
    const p = pointInRing(rng.next, ring[0] * radius, ring[1] * radius);
    if (taken.every((t) => dist(t, p) >= space)) return p;
  }
  return pointInRing(rng.next, ring[0] * radius, ring[1] * radius);
}

export function generateMap(seed: number, settings: RaidSettings, playerCount: number): GeneratedMap {
  const rng = createRng(seed);
  const radius = clamp(settings.radius, MIN_RADIUS, MAX_RADIUS);
  const players = Math.max(1, playerCount);
  const threat = threatFor(radius, players);
  const spacing = Math.min(6, radius / 3);

  // Team camps on opposite sides; the beacon roughly between them on the rim, so it's fair.
  const campAngle = rng.range(0, Math.PI * 2);
  const polar = (a: number, f: number): Vec2 => ({ x: Math.cos(a) * radius * f, y: Math.sin(a) * radius * f });
  const camps: Record<Team, Vec2> = { ember: polar(campAngle, 0.85), tide: polar(campAngle + Math.PI, 0.85) };
  const beaconAngle = campAngle + (rng.chance(0.5) ? 1 : -1) * (Math.PI / 2 + rng.range(-0.4, 0.4));
  const beacon = polar(beaconAngle, 0.8);

  const taken: Vec2[] = [camps.ember, camps.tide];
  const chests: Chest[] = [];
  const addChest = (kind: Exclude<ChestKind, 'scrap'>, zone: number) => {
    const pos = placePoint(rng, ZONE_RINGS[zone], radius, taken, spacing);
    taken.push(pos);
    const items = rollChest(rng, kind, luckFor(zone, threat));
    chests.push({
      id: `c${chests.length}`,
      kind,
      pos,
      zone,
      items,
      rarity: bestRarity(items),
      opened: false,
      locked: kind === 'vault' || undefined,
    });
  };

  if (threat >= 3) addChest('vault', 2);
  const count = chestCountFor(radius, players);
  // Zone share roughly by area, nudged toward the middle so the core is worth the trip.
  const zoneWeights: [number, number][] = [
    [0, 0.45],
    [1, 0.35],
    [2, 0.2],
  ];
  while (chests.length < count) {
    const zone = rng.weighted(zoneWeights);
    addChest(rng.weighted(KIND_WEIGHTS[zone]), zone);
  }

  // Hide the Vault Key in a random normal chest.
  if (chests.some((c) => c.kind === 'vault')) {
    const holder = rng.pick(chests.filter((c) => c.kind !== 'vault'));
    holder.items.push({ defId: 'vault_key', rarity: 'rare', tier: 1, qty: 1 });
    holder.rarity = bestRarity(holder.items);
  }

  const targetBotCount = botCountFor(threat, players);
  const bots: Bot[] = [];
  if (threat >= 4) bots.push(makeBot(`b0`, 'warden', placePoint(rng, ZONE_RINGS[2], radius, [], 0), settings.difficulty));
  if (threat >= 3) bots.push(makeBot(`b${bots.length}`, 'bulwark', placePoint(rng, ZONE_RINGS[2], radius, [], 0), settings.difficulty));
  while (bots.length < targetBotCount) {
    bots.push(makeBot(`b${bots.length}`, pickBotKind(rng, threat), placePoint(rng, ZONE_RINGS[1], radius, [], 0), settings.difficulty));
  }

  return {
    threat,
    mapName: mapTierFor(radius).name,
    chests,
    bots,
    camps,
    beacon,
    targetBotCount,
    rngState: rng.state(),
  };
}

export function pickBotKind(rng: Rng, threat: number): BotKind {
  const options: [BotKind, number][] = [
    ['gnat', 4],
    ['skitter', 3],
    ['hopper', threat >= 2 ? 2 : 0],
    ['bulwark', threat >= 3 ? 1 : 0],
  ];
  return rng.weighted(options);
}

export { BOT_INFO, CHEST_INFO };
