import { Category, ITEMS, ItemDef, ItemStack, MAX_TIER, RARITIES, RARITY_INFO, Rarity, rarityIndex } from './items';
import { Rng } from './rng';

export type ChestKind = 'supply' | 'tool' | 'med' | 'armored' | 'vault' | 'scrap';

export const CHEST_INFO: Record<
  Exclude<ChestKind, 'scrap'>,
  { label: string; rolls: number; floor: Rarity; categories: Partial<Record<Category, number>> }
> = {
  supply: { label: 'Supply Crate', rolls: 2, floor: 'common', categories: { valuable: 4, med: 2, gadget: 2, attachment: 1, weapon: 1, shield: 1 } },
  tool: { label: 'Tool Locker', rolls: 2, floor: 'common', categories: { attachment: 5, valuable: 2, gadget: 2, weapon: 1 } },
  med: { label: 'Med Cooler', rolls: 2, floor: 'common', categories: { med: 5, shield: 3, gadget: 1 } },
  armored: { label: 'Armored Cache', rolls: 3, floor: 'uncommon', categories: { weapon: 4, shield: 2, attachment: 2, valuable: 2 } },
  vault: { label: 'Relic Vault', rolls: 4, floor: 'rare', categories: { weapon: 3, valuable: 3, shield: 2, attachment: 2 } },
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

function candidates(category: Category, rarity: Rarity): { def: ItemDef; tier: number }[] {
  const ri = rarityIndex(rarity);
  const maxTier = MAX_TIER[category];
  return ITEMS.filter((d) => d.category === category).flatMap((def) => {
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
    const qty = def.category === 'valuable' && r === 'common' ? rng.int(1, 3) : 1;
    return { defId: def.id, rarity: r, tier, qty };
  }
  return { defId: 'rusty_gear', rarity: 'common', tier: 1, qty: 1 };
}

export function rollChest(rng: Rng, kind: Exclude<ChestKind, 'scrap'>, luck: number): RolledItem[] {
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
  return items;
}

/** The best rarity in a list, used for the chest's beam color. */
export function bestRarity(items: { rarity: Rarity }[]): Rarity {
  return items.reduce<Rarity>((best, it) => (rarityIndex(it.rarity) > rarityIndex(best) ? it.rarity : best), 'common');
}
