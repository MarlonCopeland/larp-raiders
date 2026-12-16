import { ItemStack, STACKABLE, getItem, itemPoints } from './items';
import { RolledItem } from './loot';
import { uid } from './rng';

export const BACKPACK_SLOTS = 12;
export const QUICK_SLOTS = 4;

export function toStack(item: RolledItem, makeId: () => string = () => uid('it')): ItemStack {
  return { ...item, uid: makeId() };
}

const sameStack = (a: Pick<ItemStack, 'defId' | 'rarity' | 'tier'>, b: Pick<ItemStack, 'defId' | 'rarity' | 'tier'>) =>
  a.defId === b.defId && a.rarity === b.rarity && a.tier === b.tier;

/**
 * Add items to a container, merging stackables. Returns the new list and anything that didn't fit.
 * `slots` = Infinity for the stash.
 */
export function addItems(
  list: ItemStack[],
  items: (ItemStack | RolledItem)[],
  slots = Infinity,
): { list: ItemStack[]; overflow: RolledItem[] } {
  const out = list.map((s) => ({ ...s }));
  const overflow: RolledItem[] = [];
  for (const item of items) {
    const def = getItem(item.defId);
    const existing = STACKABLE.includes(def.category) ? out.find((s) => sameStack(s, item)) : undefined;
    if (existing) {
      existing.qty += item.qty;
    } else if (out.length < slots) {
      out.push('uid' in item ? { ...item } : toStack(item));
    } else {
      const { uid: _ignored, ...rolled } = item as ItemStack;
      overflow.push(rolled);
    }
  }
  return { list: out, overflow };
}

/** Remove `qty` of an item stack by uid. */
export function removeItem(list: ItemStack[], itemUid: string, qty = 1): ItemStack[] {
  return list.flatMap((s) => {
    if (s.uid !== itemUid) return [s];
    return s.qty > qty ? [{ ...s, qty: s.qty - qty }] : [];
  });
}

/** Count of a def across a list. */
export function countOf(list: ItemStack[], defId: string): number {
  return list.filter((s) => s.defId === defId).reduce((n, s) => n + s.qty, 0);
}

/** Remove `qty` of a def (any rarity/tier), oldest stacks first. Returns null if not enough. */
export function consumeDef(list: ItemStack[], defId: string, qty: number): ItemStack[] | null {
  if (countOf(list, defId) < qty) return null;
  let left = qty;
  return list.flatMap((s) => {
    if (s.defId !== defId || left === 0) return [s];
    const take = Math.min(left, s.qty);
    left -= take;
    return s.qty > take ? [{ ...s, qty: s.qty - take }] : [];
  });
}

export function totalPoints(list: ItemStack[]): number {
  return list.reduce((n, s) => n + itemPoints(s), 0);
}

/**
 * Split a backpack in half for a downed player: keeps the more valuable half, drops the rest.
 * (Kid-friendly: you keep your best stuff.)
 */
export function splitForDowned(backpack: ItemStack[]): { kept: ItemStack[]; dropped: ItemStack[] } {
  const units: ItemStack[] = backpack.flatMap((s) => Array.from({ length: s.qty }, () => ({ ...s, qty: 1 })));
  units.sort((a, b) => itemPoints(b) - itemPoints(a));
  const keepCount = Math.ceil(units.length / 2);
  const merge = (arr: ItemStack[]) => addItems([], arr.map(({ uid: _u, ...r }) => r)).list;
  return { kept: merge(units.slice(0, keepCount)), dropped: merge(units.slice(keepCount)) };
}
