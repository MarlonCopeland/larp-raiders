import { AttachmentSlot, ItemStack, StatMods, WeaponStats, getItem, isAttachment, isWeapon } from './items';

export const PLAYER_MAX_HP = 100;
export const FISTS: WeaponStats = { damage: 6, range: 3, fireRate: 1.5, magSize: 99, reload: 0.1 };

/** Final stats of a weapon after its Mk tier and attachments. */
export function weaponStats(weapon: ItemStack | null, attachments: ItemStack[] = []): WeaponStats {
  if (!weapon) return FISTS;
  const def = getItem(weapon.defId);
  if (!isWeapon(def)) return FISTS;
  const mk = weapon.tier - 1;
  const totals: Required<StatMods> = { damage: 0.15 * mk, range: 0, fireRate: 0, magSize: 0.1 * mk, reload: 0 };

  const used = new Set<AttachmentSlot>();
  for (const [slot, uid] of Object.entries(weapon.attachments ?? {}) as [AttachmentSlot, string][]) {
    const att = attachments.find((a) => a.uid === uid);
    if (!att || used.has(slot) || !def.slots.includes(slot)) continue;
    const ad = getItem(att.defId);
    if (!isAttachment(ad) || ad.slot !== slot) continue;
    used.add(slot);
    for (const [k, v] of Object.entries(ad.perTier) as [keyof StatMods, number][]) totals[k] += v * att.tier;
  }

  const s = def.stats;
  return {
    damage: round1(s.damage * (1 + totals.damage)),
    range: round1(s.range * (1 + totals.range)),
    fireRate: round1(s.fireRate * Math.max(0.2, 1 + totals.fireRate)),
    magSize: Math.max(1, Math.round(s.magSize * (1 + totals.magSize))),
    reload: round1(s.reload * Math.max(0.3, 1 + totals.reload)),
    splash: s.splash,
    chain: s.chain,
  };
}

/** Damage at a distance: full inside 70% of range, 70% out to max range, 0 beyond. */
export function damageAt(stats: WeaponStats, distance: number): number {
  if (distance > stats.range) return 0;
  return distance <= stats.range * 0.7 ? stats.damage : stats.damage * 0.7;
}

/** Apply damage to shield first, then HP. */
export function applyDamage<T extends { hp: number; shield?: number }>(target: T, amount: number): T {
  let remaining = amount;
  let shield = target.shield ?? 0;
  if (shield > 0) {
    const absorbed = Math.min(shield, remaining);
    shield -= absorbed;
    remaining -= absorbed;
  }
  const next = { ...target, hp: Math.max(0, target.hp - remaining) };
  if (target.shield !== undefined) next.shield = shield;
  return next;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
