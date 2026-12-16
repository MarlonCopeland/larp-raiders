/** The Larp Raiders item catalog. All names are original to this game. */

export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

export const RARITY_INFO: Record<Rarity, { label: string; color: string; weight: number; points: number }> = {
  common: { label: 'Common', color: '#9AA4AE', weight: 60, points: 5 },
  uncommon: { label: 'Uncommon', color: '#4CC26A', weight: 25, points: 10 },
  rare: { label: 'Rare', color: '#3D8BFF', weight: 10, points: 20 },
  epic: { label: 'Epic', color: '#A35BFF', weight: 4, points: 40 },
  legendary: { label: 'Legendary', color: '#FFB524', weight: 1, points: 80 },
};

export const rarityIndex = (r: Rarity) => RARITIES.indexOf(r);

export type Category = 'weapon' | 'attachment' | 'shield' | 'med' | 'gadget' | 'valuable' | 'key';
export type AttachmentSlot = 'muzzle' | 'optic' | 'mag' | 'grip';
export const ATTACHMENT_SLOTS: AttachmentSlot[] = ['muzzle', 'optic', 'mag', 'grip'];

export type WeaponStats = {
  damage: number;
  range: number; // meters
  fireRate: number; // shots per second
  magSize: number;
  reload: number; // seconds
  splash?: number; // meters
  chain?: number; // extra targets
};

/** Multiplicative modifiers; 0.1 = +10%. */
export type StatMods = Partial<Record<'damage' | 'range' | 'fireRate' | 'magSize' | 'reload', number>>;

type Base = { id: string; name: string; rarity: Rarity; blurb: string; icon: string };

export type WeaponDef = Base & { category: 'weapon'; class: string; stats: WeaponStats; slots: AttachmentSlot[] };
export type AttachmentDef = Base & { category: 'attachment'; slot: AttachmentSlot; perTier: StatMods };
export type ShieldDef = Base & { category: 'shield'; shield: number };
export type MedDef = Base & { category: 'med'; heal?: number; shield?: number };
export type GadgetDef = Base & {
  category: 'gadget';
  effect: 'blast' | 'snare' | 'decoy' | 'smoke';
  power: number; // damage, or seconds of effect
  radius?: number;
};
export type ValuableDef = Base & { category: 'valuable'; points: number };
export type KeyDef = Base & { category: 'key'; opens: 'relicVault' };

export type ItemDef = WeaponDef | AttachmentDef | ShieldDef | MedDef | GadgetDef | ValuableDef | KeyDef;

const weapons: WeaponDef[] = [
  { id: 'teapot', name: 'Teapot', class: 'Pistol', rarity: 'common', icon: '🫖', blurb: 'Short, stout, reliable.',
    stats: { damage: 12, range: 12, fireRate: 2, magSize: 8, reload: 1.2 }, slots: ['mag'], category: 'weapon' },
  { id: 'hatpin', name: 'Hatpin', class: 'Precision Pistol', rarity: 'uncommon', icon: '📌', blurb: 'One careful poke at a time.',
    stats: { damage: 22, range: 18, fireRate: 1, magSize: 6, reload: 1.5 }, slots: ['optic', 'mag'], category: 'weapon' },
  { id: 'rumbler', name: 'Rumbler', class: 'SMG', rarity: 'uncommon', icon: '🌀', blurb: 'Sprays like a garden hose.',
    stats: { damage: 7, range: 10, fireRate: 5, magSize: 24, reload: 1.8 }, slots: ['muzzle', 'mag', 'grip'], category: 'weapon' },
  { id: 'stapler', name: 'Stapler', class: 'Burst Rifle', rarity: 'rare', icon: '📎', blurb: 'Clack-clack-clack. Paperwork done.',
    stats: { damage: 10, range: 16, fireRate: 3, magSize: 18, reload: 2 }, slots: ['muzzle', 'optic', 'mag', 'grip'], category: 'weapon' },
  { id: 'squall', name: 'Squall', class: 'Assault Rifle', rarity: 'rare', icon: '🌧️', blurb: 'A steady storm of bolts.',
    stats: { damage: 11, range: 20, fireRate: 4, magSize: 30, reload: 2.2 }, slots: ['muzzle', 'optic', 'mag', 'grip'], category: 'weapon' },
  { id: 'hammerhead', name: 'Hammerhead', class: 'Shotgun', rarity: 'rare', icon: '🔨', blurb: 'Up close and very personal.',
    stats: { damage: 40, range: 7, fireRate: 0.8, magSize: 5, reload: 2.5 }, slots: ['muzzle', 'mag', 'grip'], category: 'weapon' },
  { id: 'longwick', name: 'Longwick', class: 'Marksman Rifle', rarity: 'epic', icon: '🕯️', blurb: 'Lights up targets from across the yard.',
    stats: { damage: 45, range: 35, fireRate: 0.6, magSize: 5, reload: 2.6 }, slots: ['muzzle', 'optic', 'mag'], category: 'weapon' },
  { id: 'thunderjug', name: 'Thunderjug', class: 'Launcher', rarity: 'legendary', icon: '🏺', blurb: 'Ka-BLOOP. Everything nearby goes flying.',
    stats: { damage: 70, range: 22, fireRate: 0.4, magSize: 2, reload: 3.2, splash: 4 }, slots: ['optic', 'grip'], category: 'weapon' },
  { id: 'zapstaff', name: 'Zapstaff', class: 'Arc Projector', rarity: 'legendary', icon: '⚡', blurb: 'Lightning that jumps bot to bot.',
    stats: { damage: 9, range: 14, fireRate: 6, magSize: 40, reload: 2, chain: 2 }, slots: ['optic', 'grip'], category: 'weapon' },
];

const attachments: AttachmentDef[] = [
  { id: 'hush_cap', name: 'Hush Cap', slot: 'muzzle', perTier: { range: 0.08 }, rarity: 'uncommon', icon: '🔇', blurb: 'Quiet shots fly farther.', category: 'attachment' },
  { id: 'flare_brake', name: 'Flare Brake', slot: 'muzzle', perTier: { damage: 0.06 }, rarity: 'uncommon', icon: '🔥', blurb: 'More oomph per shot.', category: 'attachment' },
  { id: 'pinhole_sight', name: 'Pinhole Sight', slot: 'optic', perTier: { range: 0.1 }, rarity: 'uncommon', icon: '🎯', blurb: 'Squint less, hit more.', category: 'attachment' },
  { id: 'hawk_glass', name: 'Hawk Glass', slot: 'optic', perTier: { range: 0.18, fireRate: -0.05 }, rarity: 'rare', icon: '🦅', blurb: 'See the whole yard.', category: 'attachment' },
  { id: 'fat_mag', name: 'Fat Mag', slot: 'mag', perTier: { magSize: 0.25 }, rarity: 'uncommon', icon: '🥫', blurb: 'More shots before reloading.', category: 'attachment' },
  { id: 'drum_mag', name: 'Drum Mag', slot: 'mag', perTier: { magSize: 0.5, reload: 0.1 }, rarity: 'rare', icon: '🥁', blurb: 'Huge capacity, slow reload.', category: 'attachment' },
  { id: 'grippy_tape', name: 'Grippy Tape', slot: 'grip', perTier: { fireRate: 0.06 }, rarity: 'uncommon', icon: '🩹', blurb: 'Faster trigger finger.', category: 'attachment' },
  { id: 'steady_stock', name: 'Steady Stock', slot: 'grip', perTier: { reload: -0.12 }, rarity: 'rare', icon: '🪵', blurb: 'Snappy reloads.', category: 'attachment' },
];

const shields: ShieldDef[] = [
  { id: 'cardboard_plate', name: 'Cardboard Plate', shield: 25, rarity: 'common', icon: '📦', blurb: 'Better than nothing!', category: 'shield' },
  { id: 'trash_lid', name: 'Trash-Can Lid', shield: 40, rarity: 'uncommon', icon: '🗑️', blurb: 'Classic knight energy.', category: 'shield' },
  { id: 'riot_lid', name: 'Riot Lid', shield: 60, rarity: 'rare', icon: '🛡️', blurb: 'Serious protection.', category: 'shield' },
  { id: 'aegis_weave', name: 'Aegis Weave', shield: 80, rarity: 'epic', icon: '🧥', blurb: 'Woven light. Very fancy.', category: 'shield' },
  { id: 'halo_shell', name: 'Halo Shell', shield: 100, rarity: 'legendary', icon: '😇', blurb: 'A glowing bubble of nope.', category: 'shield' },
];

const meds: MedDef[] = [
  { id: 'juice_box', name: 'Juice Box', heal: 15, rarity: 'common', icon: '🧃', blurb: '+15 HP. Stay hydrated.', category: 'med' },
  { id: 'bandage_roll', name: 'Bandage Roll', heal: 35, rarity: 'uncommon', icon: '🩹', blurb: '+35 HP.', category: 'med' },
  { id: 'patch_kit', name: 'Patch Kit', heal: 70, rarity: 'rare', icon: '🧰', blurb: '+70 HP.', category: 'med' },
  { id: 'cell_charger', name: 'Cell Charger', shield: 40, rarity: 'uncommon', icon: '🔋', blurb: '+40 shield.', category: 'med' },
];

const gadgets: GadgetDef[] = [
  { id: 'pop_rocket', name: 'Pop Rocket', effect: 'blast', power: 45, radius: 5, rarity: 'uncommon', icon: '🎆', blurb: 'Blasts bots within 5 m.', category: 'gadget' },
  { id: 'zip_snare', name: 'Zip Snare', effect: 'snare', power: 8, rarity: 'uncommon', icon: '🕸️', blurb: 'Freezes the nearest bot for 8 s.', category: 'gadget' },
  { id: 'decoy_duck', name: 'Decoy Duck', effect: 'decoy', power: 15, rarity: 'rare', icon: '🦆', blurb: 'Bots chase the duck for 15 s.', category: 'gadget' },
  { id: 'smoke_puff', name: 'Smoke Puff', effect: 'smoke', power: 6, rarity: 'common', icon: '💨', blurb: 'Bots lose you for 6 s.', category: 'gadget' },
];

const valuables: ValuableDef[] = [
  { id: 'rusty_gear', name: 'Rusty Gear', points: 10, rarity: 'common', icon: '⚙️', blurb: 'Crafting scrap.', category: 'valuable' },
  { id: 'copper_coil', name: 'Copper Coil', points: 25, rarity: 'uncommon', icon: '🧲', blurb: 'Crafting scrap.', category: 'valuable' },
  { id: 'glow_shard', name: 'Glow Shard', points: 60, rarity: 'rare', icon: '💎', blurb: 'Hums softly.', category: 'valuable' },
  { id: 'ancient_battery', name: 'Ancient Battery', points: 150, rarity: 'epic', icon: '🔋', blurb: 'Still has a charge. Somehow.', category: 'valuable' },
  { id: 'golden_spork', name: 'Golden Spork', points: 400, rarity: 'legendary', icon: '🥄', blurb: 'Fork? Spoon? Treasure.', category: 'valuable' },
  { id: 'star_core', name: 'Star Core', points: 500, rarity: 'legendary', icon: '🌟', blurb: 'The rarest thing in the yard.', category: 'valuable' },
];

const keys: KeyDef[] = [
  { id: 'vault_key', name: 'Vault Key', opens: 'relicVault', rarity: 'rare', icon: '🗝️', blurb: 'Opens the Relic Vault.', category: 'key' },
];

export const ITEMS: ItemDef[] = [...weapons, ...attachments, ...shields, ...meds, ...gadgets, ...valuables, ...keys];
const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

export function getItem(id: string): ItemDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown item ${id}`);
  return def;
}
export const isWeapon = (d: ItemDef): d is WeaponDef => d.category === 'weapon';
export const isAttachment = (d: ItemDef): d is AttachmentDef => d.category === 'attachment';

/** An owned item instance. `tier` is the weapon Mk (1–4) or attachment tier (1–3); 1 otherwise. */
export type ItemStack = {
  uid: string;
  defId: string;
  rarity: Rarity;
  tier: number;
  qty: number;
  /** Weapons only: slot → attachment uid (attachment must be in the same inventory). */
  attachments?: Partial<Record<AttachmentSlot, string>>;
};

export const STACKABLE: Category[] = ['med', 'gadget', 'valuable', 'key'];
export const MAX_TIER: Partial<Record<Category, number>> = { weapon: 4, attachment: 3 };

export function itemLabel(stack: Pick<ItemStack, 'defId' | 'tier'>): string {
  const def = getItem(stack.defId);
  if (def.category === 'weapon') return `${def.name} Mk ${['I', 'II', 'III', 'IV'][stack.tier - 1] ?? stack.tier}`;
  if (def.category === 'attachment') return `${def.name} ${['I', 'II', 'III'][stack.tier - 1] ?? stack.tier}`;
  return def.name;
}

export function itemPoints(stack: Pick<ItemStack, 'defId' | 'rarity' | 'qty'>): number {
  const def = getItem(stack.defId);
  const each = def.category === 'valuable' ? def.points : RARITY_INFO[stack.rarity].points;
  return each * stack.qty;
}

/** Weapon upgrade recipes: target Mk → required valuables. */
export const UPGRADE_COSTS: Record<number, { defId: string; qty: number }[]> = {
  2: [{ defId: 'rusty_gear', qty: 4 }, { defId: 'copper_coil', qty: 1 }],
  3: [{ defId: 'copper_coil', qty: 3 }, { defId: 'glow_shard', qty: 2 }],
  4: [{ defId: 'glow_shard', qty: 2 }, { defId: 'ancient_battery', qty: 1 }],
};
