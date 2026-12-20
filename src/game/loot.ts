import { Category, ITEMS, ItemDef, ItemStack, MAX_TIER, RARITIES, RARITY_INFO, Rarity, getItem, rarityIndex } from './items';
import { Rng } from './rng';

export type ChestKind = 'supply' | 'tool' | 'med' | 'armored' | 'vault' | 'scrap';

export const CHEST_INFO: Record<
  Exclude<ChestKind, 'scrap'>,
  { label: string; rolls: number; floor: Rarity; categories: Partial<Record<Category, number>> }
> = {
  // Supply crates and tool lockers are the best places to find materials (spec §3.1).
  supply: { label: 'Supply Crate', rolls: 2, floor: 'common', categories: { valuable: 3, material: 4, med: 2, gadget: 2, trap: 1, attachment: 1, weapon: 1, shield: 1 } },
  tool: { label: 'Tool Locker', rolls: 2, floor: 'common', categories: { attachment: 5, material: 4, valuable: 1, gadget: 2, trap: 1, weapon: 1 } },
  med: { label: 'Med Cooler', rolls: 2, floor: 'common', categories: { med: 5, shield: 3, gadget: 1, material: 1 } },
  armored: { label: 'Armored Cache', rolls: 3, floor: 'uncommon', categories: { weapon: 4, shield: 2, attachment: 2, valuable: 2, material: 1, trap: 1 } },
  vault: { label: 'Relic Vault', rolls: 4, floor: 'rare', categories: { weapon: 3, valuable: 3, shield: 2, attachment: 2, material: 2 } },
};

export const SCRAP_LABEL = 'Scrap Pile';

/**
 * Rarity weights after applying a "luck" bias. Each point of luck moves weight
 * up the rarity table: rarer tiers get multiplied, common gets divided.
 */
export function rarityWeights(luck: number, floor: Rarity = 'common'): [Rarity, number][] {
  const floorIdx = rarityIndex(floor);
  return RARITIES.map((r, i) => {
    if (i < floorIdx) return [r, 0] as [Rarity, number];
    const base = RARITY_INFO[r].weight;
    const factor = Math.pow(1 + 0.45 * luck, i) / (1 + 0.25 * luck);
    return [r, base * factor] as [Rarity, number];
  });
}

/** Zone (0 = outskirts, 1 = midlands, 2 = core) + threat (1–5) → luck. */
export function luckFor(zone: number, threat: number): number {
  return zone + (threat - 1) * 0.5;
}

/** Boss-only materials and craft-only traps never roll from chests. */
function lootable(def: ItemDef): boolean {
  if (def.category === 'material') return !def.bossOnly;
  if (def.category === 'trap') return !def.noLoot;
  return true;
}

function candidates(category: Category, rarity: Rarity): { def: ItemDef; tier: number }[] {
  const ri = rarityIndex(rarity);
  const maxTier = MAX_TIER[category];
  return ITEMS.filter((d) => d.category === category && lootable(d)).flatMap((def) => {
    const di = rarityIndex(def.rarity);
    if (maxTier) {
      // Tiered items roll at higher rarity as a higher Mk / tier.
      const tier = ri - di + 1;
      return tier >= 1 && tier <= maxTier ? [{ def, tier }] : [];
    }
    return di === ri ? [{ def, tier: 1 }] : [];
  });
}

export type RolledItem = Omit<ItemStack, 'uid'>;

export function rollItem(rng: Rng, rarity: Rarity, categoryWeights: Partial<Record<Category, number>>): RolledItem {
  // Walk rarity down until something matches this chest's categories.
  for (let ri = rarityIndex(rarity); ri >= 0; ri--) {
    const r = RARITIES[ri];
    const cats = (Object.entries(categoryWeights) as [Category, number][]).filter(([c]) => candidates(c, r).length > 0);
    if (cats.length === 0) continue;
    const category = rng.weighted(cats);
    const { def, tier } = rng.pick(candidates(category, r));
    const qty =
      (def.category === 'valuable' || def.category === 'material') && r === 'common'
        ? rng.int(1, 3)
        : def.category === 'material' && r === 'uncommon'
          ? rng.int(1, 2)
          : 1;
    return { defId: def.id, rarity: r, tier, qty };
  }
  return { defId: 'rusty_gear', rarity: 'common', tier: 1, qty: 1 };
}

/**
 * `bonusMaterialChance` (Scrap Sense perk, 0–1) may add one extra material.
 * At 0 no extra random numbers are drawn, so v1 seeds roll exactly as before.
 */
export function rollChest(
  rng: Rng,
  kind: Exclude<ChestKind, 'scrap'>,
  luck: number,
  bonusMaterialChance = 0,
): RolledItem[] {
  const info = CHEST_INFO[kind];
  const weights = rarityWeights(luck, info.floor);
  const items: RolledItem[] = [];
  for (let i = 0; i < info.rolls; i++) {
    items.push(rollItem(rng, rng.weighted(weights), info.categories));
  }
  // Vaults always include at least one legendary-or-epic.
  if (kind === 'vault' && !items.some((it) => rarityIndex(it.rarity) >= 3)) {
    items[0] = rollItem(rng, rng.chance(0.35) ? 'legendary' : 'epic', info.categories);
  }
  const bonus = bonusMaterial(rng, bonusMaterialChance);
  if (bonus) items.push(bonus);
  return items;
}

/** Chest materials by rarity, mostly common. */
const BONUS_MATERIAL_WEIGHTS: [Rarity, number][] = [
  ['common', 60],
  ['uncommon', 30],
  ['rare', 9],
  ['epic', 1],
];

/**
 * With probability `chance`, one bonus material (Scrap Sense). Returns null otherwise.
 * Draws no random numbers when `chance` <= 0.
 */
export function bonusMaterial(rng: Rng, chance: number): RolledItem | null {
  if (chance <= 0 || !rng.chance(Math.min(1, chance))) return null;
  return rollItem(rng, rng.weighted(BONUS_MATERIAL_WEIGHTS), { material: 1 });
}

export type BossLootId = 'hollow_king' | 'maw' | 'dead_signal';

/** Boss drops per defeated boss: guaranteed boss-only materials plus a few rolls. */
export const BOSS_DROPS: Record<BossLootId, { defId: string; qty: number }[]> = {
  hollow_king: [{ defId: 'servo', qty: 3 }, { defId: 'circuit_board', qty: 2 }, { defId: 'signal_crystal', qty: 1 }],
  maw: [{ defId: 'eater_chitin', qty: 2 }, { defId: 'glow_shard', qty: 2 }, { defId: 'signal_crystal', qty: 1 }],
  dead_signal: [{ defId: 'choir_core', qty: 1 }, { defId: 'eater_chitin', qty: 2 }, { defId: 'signal_crystal', qty: 2 }],
};

/** What a defeated boss drops for each player (fixed materials + 2 rolls at rare or better). */
export function bossLoot(rng: Rng, boss: BossLootId): RolledItem[] {
  const fixed = BOSS_DROPS[boss].map((d) => ({ defId: d.defId, rarity: getItem(d.defId).rarity, tier: 1, qty: d.qty }));
  const weights = rarityWeights(2, 'rare');
  const extra = [0, 1].map(() => rollItem(rng, rng.weighted(weights), { weapon: 2, shield: 1, attachment: 2 }));
  return [...fixed, ...extra];
}

/** The best rarity in a list, used for the chest's beam color. */
export function bestRarity(items: { rarity: Rarity }[]): Rarity {
  return items.reduce<Rarity>((best, it) => (rarityIndex(it.rarity) > rarityIndex(best) ? it.rarity : best), 'common');
}
