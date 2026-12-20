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

export type Category =
  | 'weapon'
  | 'attachment'
  | 'shield'
  | 'med'
  | 'gadget'
  | 'valuable'
  | 'key'
  | 'material'
  | 'trap';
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
  /**
   * blast = splash damage · snare = freeze nearest bot · decoy = bots chase a decoy ·
   * smoke = bots lose you · emp = stun everything nearby (bosses lose shield) ·
   * mine = sticky bomb that pops after a fuse · holo = a decoy that shoots back.
   */
  effect: 'blast' | 'snare' | 'decoy' | 'smoke' | 'emp' | 'mine' | 'holo';
  power: number; // damage, or seconds of effect (see each item's blurb)
  radius?: number;
};
export type ValuableDef = Base & { category: 'valuable'; points: number };
export type KeyDef = Base & { category: 'key'; opens: 'relicVault' };
/** Crafting materials. Stackable and sellable. `bossOnly` ones never roll from chests. */
export type MaterialDef = Base & { category: 'material'; points: number; bossOnly?: boolean };

export type TrapKind = 'snap' | 'shock' | 'tar' | 'barrel' | 'turret' | 'lure';
/** Placeable traps (stackable in the backpack). `noLoot` ones are crafted only. */
export type TrapDef = Base & { category: 'trap'; trap: TrapKind; noLoot?: boolean };

export type ItemDef =
  | WeaponDef
  | AttachmentDef
  | ShieldDef
  | MedDef
  | GadgetDef
  | ValuableDef
  | KeyDef
  | MaterialDef
  | TrapDef;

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
  { id: 'grapple_mine', name: 'Grapple Mine', effect: 'mine', power: 60, radius: 2.5, rarity: 'uncommon', icon: '🧷', blurb: 'Sticks, ticks for 2 s, then goes BOOM.', category: 'gadget' },
  { id: 'emp_pulse', name: 'EMP Pulse', effect: 'emp', power: 4, radius: 8, rarity: 'rare', icon: '📡', blurb: 'Stuns every bot within 8 m for 4 s.', category: 'gadget' },
  { id: 'holo_twin', name: 'Holo Twin', effect: 'holo', power: 15, radius: 10, rarity: 'epic', icon: '👯', blurb: 'A light-copy of you that fights for 15 s.', category: 'gadget' },
];

const valuables: ValuableDef[] = [
  { id: 'rusty_gear', name: 'Rusty Gear', points: 10, rarity: 'common', icon: '⚙️', blurb: 'Crafting scrap.', category: 'valuable' },
  { id: 'ancient_battery', name: 'Ancient Battery', points: 150, rarity: 'epic', icon: '🔋', blurb: 'Still has a charge. Somehow.', category: 'valuable' },
  { id: 'golden_spork', name: 'Golden Spork', points: 400, rarity: 'legendary', icon: '🥄', blurb: 'Fork? Spoon? Treasure.', category: 'valuable' },
  { id: 'star_core', name: 'Star Core', points: 500, rarity: 'legendary', icon: '🌟', blurb: 'The rarest thing in the yard.', category: 'valuable' },
];

/** Materials. Copper Coil and Glow Shard were v1 valuables; their ids are unchanged. */
const materials: MaterialDef[] = [
  { id: 'scrap_plate', name: 'Scrap Plate', points: 8, rarity: 'common', icon: '🔩', blurb: 'Bent metal. Tinkerers love it.', category: 'material' },
  { id: 'copper_coil', name: 'Copper Coil', points: 25, rarity: 'uncommon', icon: '🧲', blurb: 'Springy wire for sparky builds.', category: 'material' },
  { id: 'servo', name: 'Servo', points: 30, rarity: 'uncommon', icon: '🦾', blurb: 'A tiny robot muscle.', category: 'material' },
  { id: 'glow_shard', name: 'Glow Shard', points: 60, rarity: 'rare', icon: '💎', blurb: 'Hums softly. Powers fancy gadgets.', category: 'material' },
  { id: 'circuit_board', name: 'Circuit Board', points: 70, rarity: 'rare', icon: '💾', blurb: 'A robot brain-slice.', category: 'material' },
  { id: 'signal_crystal', name: 'Signal Crystal', points: 160, rarity: 'epic', icon: '🔮', blurb: 'It sings when Tinkerers are near.', category: 'material' },
  { id: 'eater_chitin', name: 'World Eater Chitin', points: 220, rarity: 'epic', icon: '🐚', blurb: 'Alien shell. Only bosses drop it.', category: 'material', bossOnly: true },
  { id: 'choir_core', name: 'Choir Core', points: 450, rarity: 'legendary', icon: '🎶', blurb: 'A heart of pure signal. Boss drop.', category: 'material', bossOnly: true },
];

const traps: TrapDef[] = [
  { id: 'snap_trap', name: 'Snap Trap', trap: 'snap', rarity: 'common', icon: '🪤', blurb: 'Chomps the first bot that steps in.', category: 'trap' },
  { id: 'shock_mat', name: 'Shock Mat', trap: 'shock', rarity: 'uncommon', icon: '🔌', blurb: 'A zappy rug. Bots hate it.', category: 'trap' },
  { id: 'tar_pit', name: 'Tar Pit', trap: 'tar', rarity: 'uncommon', icon: '🫗', blurb: 'Sticky goo slows bots way down.', category: 'trap' },
  { id: 'boom_barrel', name: 'Boom Barrel', trap: 'barrel', rarity: 'uncommon', icon: '🛢️', blurb: 'Shoot it when bots get close!', category: 'trap' },
  { id: 'signal_lure', name: 'Signal Lure', trap: 'lure', rarity: 'rare', icon: '📣', blurb: 'Calls every bot over, then pops.', category: 'trap' },
  { id: 'sentry_turret', name: 'Sentry Turret', trap: 'turret', rarity: 'epic', icon: '🗼', blurb: 'A little buddy that shoots bots.', category: 'trap', noLoot: true },
];

const keys: KeyDef[] = [
  { id: 'vault_key', name: 'Vault Key', opens: 'relicVault', rarity: 'rare', icon: '🗝️', blurb: 'Opens the Relic Vault.', category: 'key' },
];

export const ITEMS: ItemDef[] = [
  ...weapons,
  ...attachments,
  ...shields,
  ...meds,
  ...gadgets,
  ...valuables,
  ...keys,
  ...materials,
  ...traps,
];
const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

export function getItem(id: string): ItemDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown item ${id}`);
  return def;
}
export const isWeapon = (d: ItemDef): d is WeaponDef => d.category === 'weapon';
export const isAttachment = (d: ItemDef): d is AttachmentDef => d.category === 'attachment';
export const isMaterial = (d: ItemDef): d is MaterialDef => d.category === 'material';
export const isTrap = (d: ItemDef): d is TrapDef => d.category === 'trap';

/** Old valuables that recipes also use (they still sell well). */
const LEGACY_SCRAP = new Set(['rusty_gear', 'ancient_battery']);
/** True for anything the Workbench treats as a material. */
export function isCraftingMaterial(defId: string): boolean {
  return getItem(defId).category === 'material' || LEGACY_SCRAP.has(defId);
}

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

export const STACKABLE: Category[] = ['med', 'gadget', 'valuable', 'key', 'material', 'trap'];
export const MAX_TIER: Partial<Record<Category, number>> = { weapon: 4, attachment: 3 };

export function itemLabel(stack: Pick<ItemStack, 'defId' | 'tier'>): string {
  const def = getItem(stack.defId);
  if (def.category === 'weapon') return `${def.name} Mk ${['I', 'II', 'III', 'IV'][stack.tier - 1] ?? stack.tier}`;
  if (def.category === 'attachment') return `${def.name} ${['I', 'II', 'III'][stack.tier - 1] ?? stack.tier}`;
  return def.name;
}

export function itemPoints(stack: Pick<ItemStack, 'defId' | 'rarity' | 'qty'>): number {
  const def = getItem(stack.defId);
  const each = def.category === 'valuable' || def.category === 'material' ? def.points : RARITY_INFO[stack.rarity].points;
  return each * stack.qty;
}

/** The trap a trap item places, or null. */
export function trapKindOf(defId: string): TrapKind | null {
  const def = getItem(defId);
  return def.category === 'trap' ? def.trap : null;
}

/** Traps can only be placed this close to yourself (meters). */
export const TRAP_PLACE_RANGE = 3;
/** Active traps per player before Trap Savvy (see Perks.trapLimit). */
export const BASE_TRAP_LIMIT = 2;

/**
 * Trap tuning, read by the simulation. Traps never hurt players (spec §3.2).
 * `damage` is per hit (per second for the Shock Mat, per shot for the Turret).
 */
export type TrapInfo = {
  label: string;
  /** Damage per trigger / per tick / per shot. */
  damage: number;
  /** Area the trap affects (meters). */
  radius: number;
  /** How long it stays out once placed (ms). Barrels effectively last the whole raid. */
  durationMs: number;
  /** An enemy this close sets it off (meters). Area traps use `radius`. */
  triggerRadius?: number;
  /** True if it's used up when triggered. */
  once: boolean;
  /** Stun on trigger (ms). */
  stunMs?: number;
  /** Fraction of speed removed from enemies inside (0.6 = 60% slower). */
  slow?: number;
  /** Damage tick interval (ms). */
  tickMs?: number;
  /** Turret: hit points (enemies shoot back), range, and shots per second. */
  hp?: number;
  range?: number;
  fireRate?: number;
  /** Lure: enemies this far away walk toward it (meters). */
  pullRadius?: number;
};

export const TRAP_INFO: Record<TrapKind, TrapInfo> = {
  snap: { label: 'Snap Trap', damage: 40, radius: 1.2, triggerRadius: 1.2, durationMs: 180_000, once: true, stunMs: 3000 },
  shock: { label: 'Shock Mat', damage: 8, radius: 2, durationMs: 60_000, once: false, tickMs: 1000 },
  tar: { label: 'Tar Pit', damage: 0, radius: 2.5, durationMs: 90_000, once: false, slow: 0.6 },
  barrel: { label: 'Boom Barrel', damage: 90, radius: 3.5, triggerRadius: 1, durationMs: 30 * 60_000, once: true },
  turret: { label: 'Sentry Turret', damage: 6, radius: 10, range: 10, fireRate: 3, hp: 150, durationMs: 120_000, once: false },
  lure: { label: 'Signal Lure', damage: 30, radius: 3, pullRadius: 25, durationMs: 20_000, once: true },
};

/** Weapon upgrade recipes: target Mk → required valuables. */
export const UPGRADE_COSTS: Record<number, { defId: string; qty: number }[]> = {
  2: [{ defId: 'rusty_gear', qty: 4 }, { defId: 'copper_coil', qty: 1 }],
  3: [{ defId: 'copper_coil', qty: 3 }, { defId: 'glow_shard', qty: 2 }],
  4: [{ defId: 'glow_shard', qty: 2 }, { defId: 'ancient_battery', qty: 1 }],
};
