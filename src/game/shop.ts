/**
 * The Exchange (spec §4.1). Scrip is earned by playing only. Prices derive from
 * one sell value per item; buying and selling are pure, validated functions.
 */
import { addItems, removeItem } from './inventory';
import { Category, ITEMS, ItemStack, RARITIES, Rarity, getItem, rarityIndex } from './items';
import type { RolledItem } from './loot';
import { createRng, hashSeed, uid } from './rng';

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

/** Base points for items that don't carry their own `points` (valuables/materials do). */
const CATEGORY_BASE: Record<Category, number> = {
  weapon: 20,
  attachment: 10,
  shield: 12,
  med: 6,
  gadget: 8,
  valuable: 0,
  key: 15,
  material: 0,
  trap: 8,
};

export const RARITY_MULT: Record<Rarity, number> = { common: 1, uncommon: 1.5, rare: 2.5, epic: 4, legendary: 6 };
/** Weapon Mk / attachment tier: +50% per step. */
export const tierMult = (tier: number) => 1 + 0.5 * (Math.max(1, tier) - 1);

/** Sell value of ONE unit: ceil(basePoints × rarityMult × tierMult × 0.5). */
export function unitSellValue(defId: string, rarity: Rarity, tier = 1): number {
  const def = getItem(defId);
  if (def.category === 'valuable' || def.category === 'material') {
    // `points` already reflects rarity.
    return Math.ceil(def.points * tierMult(tier) * 0.5);
  }
  return Math.ceil(CATEGORY_BASE[def.category] * RARITY_MULT[rarity] * tierMult(tier) * 0.5);
}

/** Sell value of a whole stack (or `qty` of it). */
export function sellValue(stack: Pick<ItemStack, 'defId' | 'rarity' | 'tier' | 'qty'>, qty = stack.qty): number {
  return unitSellValue(stack.defId, stack.rarity, stack.tier) * qty;
}

export const PERMANENT_MARKUP = 4;
export const DEAL_MARKUP = 3;

/** Price for one unit. Permanent stock is 4× sell value; daily deals are 3×. */
export function buyPrice(defId: string, rarity: Rarity = getItem(defId).rarity, tier = 1, deal = false): number {
  return unitSellValue(defId, rarity, tier) * (deal ? DEAL_MARKUP : PERMANENT_MARKUP);
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

export type OfferKind = 'permanent' | 'deal' | 'bundle';
export type ShopOffer = {
  id: string;
  kind: OfferKind;
  label: string;
  icon: string;
  /** Everything one purchase gives. */
  items: RolledItem[];
  /** Scrip per purchase. */
  price: number;
  minLevel: number;
  /** Max purchases (per day for deals). Undefined = unlimited. */
  limit?: number;
};

const single = (defId: string, kind: OfferKind, rarity?: Rarity, tier = 1, id = `${kind}:${defId}`): ShopOffer => {
  const def = getItem(defId);
  const r = rarity ?? def.rarity;
  return {
    id,
    kind,
    label: def.name,
    icon: def.icon,
    items: [{ defId, rarity: r, tier, qty: 1 }],
    price: buyPrice(defId, r, tier, kind === 'deal'),
    minLevel: 1,
  };
};

/** Always for sale: basic gear, common meds and gadgets, and materials. */
export const PERMANENT_STOCK: ShopOffer[] = [
  'teapot',
  'cardboard_plate',
  'juice_box',
  'bandage_roll',
  'cell_charger',
  'smoke_puff',
  'snap_trap',
  'scrap_plate',
  'rusty_gear',
  'copper_coil',
  'servo',
].map((id) => single(id, 'permanent'));

const bundle = (id: string, label: string, icon: string, minLevel: number, price: number, items: RolledItem[]): ShopOffer => ({
  id: `bundle:${id}`,
  kind: 'bundle',
  label,
  icon,
  items,
  price,
  minLevel,
});

const item = (defId: string, qty: number, tier = 1): RolledItem => ({ defId, rarity: getItem(defId).rarity, tier, qty });

/** An offer is open at its level, or earlier if the campaign unlocked it ('bundle:<id>'). */
export function offerUnlocked(offer: ShopOffer, level: number, unlocks: readonly string[] = []): boolean {
  return level >= offer.minLevel || (offer.kind === 'bundle' && unlocks.includes(`bundle:${offer.id.replace(/^bundle:/, '')}`));
}

/** Quartermaster offers, unlocked by level. */
export const BUNDLES: ShopOffer[] = [
  bundle('trap_starter', 'Trap Starter', '🪤', 2, 300, [item('snap_trap', 3), item('shock_mat', 2)]),
  bundle('medic_pack', 'Medic Pack', '⛑️', 3, 260, [item('bandage_roll', 3), item('cell_charger', 2)]),
  bundle('tinker_crate', 'Tinker Crate', '🧰', 5, 420, [item('scrap_plate', 8), item('copper_coil', 4), item('servo', 2)]),
  bundle('gadgeteer', 'Gadgeteer Kit', '📡', 8, 650, [item('emp_pulse', 1), item('grapple_mine', 2), item('pop_rocket', 2)]),
  bundle('boss_breaker', 'Boss Breaker Box', '💥', 12, 1200, [item('patch_kit', 3), item('boom_barrel', 2), item('circuit_board', 3)]),
];

/** Local-date key 'YYYY-MM-DD' used to seed the daily deals. */
export function dateKey(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const DEAL_CATEGORIES: Category[] = ['weapon', 'shield', 'attachment', 'gadget', 'trap', 'med'];
const DEAL_RARITY: [Rarity, number][] = [
  ['uncommon', 50],
  ['rare', 35],
  ['epic', 15],
];
export const DAILY_DEAL_COUNT = 6;

/**
 * Six deals for a date. Seeded by the date only, so every player sees the same
 * list. May include rare or epic gear (tiered gear rolls as a higher Mk/tier).
 */
export function dailyDeals(day: string): ShopOffer[] {
  const rng = createRng(hashSeed(`deals:${day}`));
  const pool = ITEMS.filter(
    (d) => DEAL_CATEGORIES.includes(d.category) && !(d.category === 'trap' && d.noLoot) && rarityIndex(d.rarity) <= 3,
  );
  const deals: ShopOffer[] = [];
  const used = new Set<string>();
  for (let guard = 0; deals.length < DAILY_DEAL_COUNT && guard < 200; guard++) {
    const def = rng.pick(pool);
    if (used.has(def.id)) continue;
    const target = rng.weighted(DEAL_RARITY);
    // Tiered gear below the rolled rarity comes as a higher Mk/tier; others keep their own rarity.
    const tiered = def.category === 'weapon' || def.category === 'attachment';
    const maxTier = def.category === 'weapon' ? 4 : 3;
    const rarity = tiered ? RARITIES[Math.max(rarityIndex(def.rarity), Math.min(rarityIndex(target), 4))] : def.rarity;
    const tier = tiered ? Math.min(maxTier, rarityIndex(rarity) - rarityIndex(def.rarity) + 1) : 1;
    used.add(def.id);
    deals.push({ ...single(def.id, 'deal', rarity, tier, `deal:${day}:${deals.length}`), limit: 1 });
  }
  return deals;
}

/** Find an offer by id (deal ids carry their date), or the permanent offer for a defId. */
export function findOffer(idOrDefId: string, day: string = dateKey()): ShopOffer | null {
  if (idOrDefId.startsWith('deal:')) return dailyDeals(idOrDefId.split(':')[1]).find((o) => o.id === idOrDefId) ?? null;
  return (
    PERMANENT_STOCK.find((o) => o.id === idOrDefId || o.items[0].defId === idOrDefId) ??
    BUNDLES.find((o) => o.id === idOrDefId) ??
    dailyDeals(day).find((o) => o.id === idOrDefId) ??
    null
  );
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export type Wallet = { stash: ItemStack[]; scrip: number };
export type BuyContext = {
  level?: number;
  /** Today's date key; deals from another day can't be bought. */
  day?: string;
  /** How many times each offer id was bought (today, for deals). */
  bought?: Record<string, number>;
  /** Campaign unlock keys (e.g. 'bundle:trap_starter' opens that bundle before its level). */
  unlocks?: readonly string[];
  makeId?: () => string;
};

export const isQty = (q: number) => Number.isInteger(q) && q >= 1;

export function buy(
  state: Wallet,
  offerIdOrDefId: string,
  qty = 1,
  ctx: BuyContext = {},
): (Wallet & { offer: ShopOffer; spent: number }) | { error: string } {
  if (!isQty(qty)) return { error: 'Quantity must be a whole number of 1 or more.' };
  const day = ctx.day ?? dateKey();
  const offer = findOffer(offerIdOrDefId, day);
  if (!offer) return { error: 'That isn’t for sale.' };
  if (offer.kind === 'deal' && !offer.id.startsWith(`deal:${day}:`)) return { error: 'That deal has ended.' };
  if (!offerUnlocked(offer, ctx.level ?? 1, ctx.unlocks)) return { error: `Unlocks at level ${offer.minLevel}.` };
  if (offer.limit !== undefined && (ctx.bought?.[offer.id] ?? 0) + qty > offer.limit) return { error: 'Sold out.' };
  const spent = offer.price * qty;
  if (!Number.isInteger(state.scrip) || state.scrip < spent) return { error: 'Not enough Scrip.' };
  const makeId = ctx.makeId ?? (() => uid('it'));
  const goods = Array.from({ length: qty }, () => offer.items.map((i) => ({ ...i, uid: makeId() }))).flat();
  return { stash: addItems(state.stash, goods).list, scrip: state.scrip - spent, offer, spent };
}

export function sell(
  state: Wallet,
  itemUid: string,
  qty: number,
  equippedUids: string[] = [],
): (Wallet & { earned: number }) | { error: string } {
  if (!isQty(qty)) return { error: 'Quantity must be a whole number of 1 or more.' };
  const stack = state.stash.find((s) => s.uid === itemUid);
  if (!stack) return { error: 'You don’t have that.' };
  if (equippedUids.includes(itemUid)) return { error: 'Unequip it first.' };
  if (state.stash.some((s) => Object.values(s.attachments ?? {}).includes(itemUid))) return { error: 'Detach it first.' };
  if (qty > stack.qty) return { error: 'You don’t have that many.' };
  const earned = sellValue(stack, qty);
  return { stash: removeItem(state.stash, itemUid, qty), scrip: state.scrip + earned, earned };
}
