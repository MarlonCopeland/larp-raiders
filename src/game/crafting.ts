/**
 * The Workbench (spec §3.3). Pure functions over ItemStack[]: recipes turn
 * materials into gadgets, traps, meds and attachments, upgrade a weapon's Mk,
 * or fuse three attachments into one of the next tier.
 */
import { addItems, consumeDef, countOf } from './inventory';
import { ITEMS, ItemStack, MAX_TIER, Rarity, UPGRADE_COSTS, getItem } from './items';
import { NO_PERKS, Perks } from './perks';
import { SkillId, SkillRanks, benchTierForLevel, getSkill, rankOf } from './progression';
import { uid } from './rng';

export type RecipeKind = 'gadget' | 'trap' | 'med' | 'upgrade' | 'attachment' | 'fusion' | 'gear';
export type Ingredient = { defId: string; qty: number };

export type Recipe = {
  id: string;
  kind: RecipeKind;
  /** For make-a-new-item recipes. Upgrades/fusions change a target item instead. */
  output?: { defId: string; qty: number; rarity?: Rarity; tier?: number };
  inputs: Ingredient[];
  /** Workbench tier W1–W4. */
  bench: 1 | 2 | 3 | 4;
  requiresSkill?: { id: SkillId; rank: number };
  /** A campaign unlock key needed, e.g. 'recipes:signal_crystal'. */
  requiresUnlock?: string;
  /** Craftable during a raid from backpack materials (the "Tinker" tab). */
  field?: boolean;
  /** Upgrade: raises a weapon to this Mk. */
  upgradeTo?: number;
  /** Fusion: three attachments of tier (fuseTo − 1) become one of this tier. */
  fuseTo?: number;
};

/** Attachments of one def and tier that fuse into one of the next tier. */
export const FUSION_COUNT = 3;

const mk = (defId: string, inputs: Ingredient[], bench: Recipe['bench'], extra: Partial<Recipe> = {}): Recipe => {
  const def = getItem(defId);
  const kind: RecipeKind =
    def.category === 'gadget' ? 'gadget'
    : def.category === 'trap' ? 'trap'
    : def.category === 'med' ? 'med'
    : def.category === 'attachment' ? 'attachment'
    : 'gear';
  return { id: `craft_${defId}`, kind, output: { defId, qty: 1 }, inputs, bench, ...extra };
};

const ATTACHMENT_RECIPES: Recipe[] = ITEMS.filter((d) => d.category === 'attachment').map((d) =>
  d.rarity === 'uncommon'
    ? mk(d.id, [{ defId: 'scrap_plate', qty: 2 }, { defId: 'copper_coil', qty: 1 }], 1, { output: { defId: d.id, qty: 1, tier: 1 } })
    : mk(d.id, [{ defId: 'servo', qty: 1 }, { defId: 'copper_coil', qty: 2 }, { defId: 'circuit_board', qty: 1 }], 2, {
        output: { defId: d.id, qty: 1, tier: 1 },
      }),
);

export const RECIPES: Recipe[] = [
  // Gadgets
  mk('smoke_puff', [{ defId: 'scrap_plate', qty: 2 }, { defId: 'rusty_gear', qty: 1 }], 1, { field: true }),
  mk('pop_rocket', [{ defId: 'scrap_plate', qty: 3 }, { defId: 'copper_coil', qty: 1 }], 1),
  mk('zip_snare', [{ defId: 'copper_coil', qty: 2 }, { defId: 'scrap_plate', qty: 1 }], 1),
  mk('grapple_mine', [{ defId: 'scrap_plate', qty: 3 }, { defId: 'servo', qty: 1 }, { defId: 'copper_coil', qty: 1 }], 2),
  mk('decoy_duck', [{ defId: 'servo', qty: 1 }, { defId: 'circuit_board', qty: 1 }, { defId: 'scrap_plate', qty: 2 }], 2),
  mk('emp_pulse', [{ defId: 'copper_coil', qty: 3 }, { defId: 'circuit_board', qty: 1 }, { defId: 'glow_shard', qty: 1 }], 2),
  mk('holo_twin', [{ defId: 'circuit_board', qty: 2 }, { defId: 'glow_shard', qty: 2 }, { defId: 'servo', qty: 1 }], 3),
  // Traps
  mk('snap_trap', [{ defId: 'scrap_plate', qty: 2 }, { defId: 'rusty_gear', qty: 1 }], 1, { field: true }),
  mk('shock_mat', [{ defId: 'copper_coil', qty: 2 }, { defId: 'scrap_plate', qty: 1 }], 1),
  mk('tar_pit', [{ defId: 'scrap_plate', qty: 2 }, { defId: 'glow_shard', qty: 1 }], 2),
  mk('boom_barrel', [{ defId: 'scrap_plate', qty: 3 }, { defId: 'copper_coil', qty: 1 }, { defId: 'rusty_gear', qty: 2 }], 2),
  mk('signal_lure', [{ defId: 'circuit_board', qty: 1 }, { defId: 'glow_shard', qty: 1 }, { defId: 'servo', qty: 1 }], 3),
  mk('sentry_turret', [{ defId: 'servo', qty: 3 }, { defId: 'circuit_board', qty: 2 }, { defId: 'scrap_plate', qty: 4 }], 3, {
    requiresSkill: { id: 'turret_whisperer', rank: 1 },
  }),
  // Meds
  mk('bandage_roll', [{ defId: 'scrap_plate', qty: 1 }, { defId: 'rusty_gear', qty: 1 }], 1),
  mk('cell_charger', [{ defId: 'copper_coil', qty: 2 }, { defId: 'rusty_gear', qty: 1 }], 1),
  mk('patch_kit', [{ defId: 'copper_coil', qty: 1 }, { defId: 'glow_shard', qty: 1 }, { defId: 'scrap_plate', qty: 1 }], 2),
  // Weapon upgrades (same costs as v1's UPGRADE_COSTS)
  ...[2, 3, 4].map(
    (to): Recipe => ({ id: `upgrade_mk${to}`, kind: 'upgrade', inputs: UPGRADE_COSTS[to], bench: (to - 1) as 1 | 2 | 3, upgradeTo: to }),
  ),
  // Attachments: craft at tier I, or fuse 3 → 1 of the next tier
  ...ATTACHMENT_RECIPES,
  { id: 'fuse_t2', kind: 'fusion', inputs: [], bench: 2, fuseTo: 2 },
  { id: 'fuse_t3', kind: 'fusion', inputs: [], bench: 3, fuseTo: 3 },
  // Signal Crystal recipes (campaign chapter 4)
  mk('halo_shell', [{ defId: 'signal_crystal', qty: 2 }, { defId: 'eater_chitin', qty: 1 }, { defId: 'circuit_board', qty: 2 }], 4, {
    requiresUnlock: 'recipes:signal_crystal',
  }),
  mk('zapstaff', [{ defId: 'signal_crystal', qty: 3 }, { defId: 'eater_chitin', qty: 2 }, { defId: 'glow_shard', qty: 3 }], 4, {
    requiresUnlock: 'recipes:signal_crystal',
  }),
];

const BY_ID = new Map(RECIPES.map((r) => [r.id, r]));
export const getRecipe = (id: string) => BY_ID.get(id) ?? null;
export const FIELD_RECIPES = RECIPES.filter((r) => r.field);

export type CraftContext = {
  level: number;
  ranks?: SkillRanks;
  perks?: Perks;
  /** Extra bench tier from the campaign (campaignBenchTier). */
  benchTier?: number;
  /** Campaign unlock keys (campaignUnlocks). */
  unlocks?: string[];
  /** Weapon (upgrade) or attachment (fusion) to work on. */
  targetUid?: string;
  /** In a raid: only field recipes, any bench tier. */
  inField?: boolean;
  /** Stash uids that must not be consumed (e.g. attachments on weapons). Fusion checks this. */
  lockedUids?: string[];
};

/** Material cost after Quick Hands: ceil(qty × (1 − discount)), at least 1. */
export function costFor(recipe: Recipe, perks: Perks = NO_PERKS): Ingredient[] {
  const d = Math.max(0, Math.min(0.9, perks.craftDiscount));
  return recipe.inputs.map((i) => ({ defId: i.defId, qty: Math.max(1, Math.ceil(i.qty * (1 - d) - 1e-9)) }));
}

export const benchTierFor = (ctx: CraftContext) => Math.max(benchTierForLevel(ctx.level), ctx.benchTier ?? 1);

export type Missing = { defId: string; have: number; need: number };
export type CraftCheck = { ok: true; cost: Ingredient[] } | { ok: false; reason: string; missing?: Missing[] };

/** Attachments that can be fused with `target` (same def and tier, not attached anywhere). */
function fusionPartners(stash: ItemStack[], target: ItemStack, locked: Set<string>): ItemStack[] {
  return stash.filter((s) => s.uid !== target.uid && s.defId === target.defId && s.tier === target.tier && !locked.has(s.uid));
}

/** Uids of attachments currently attached to any weapon in a list. */
export function attachedUids(list: ItemStack[]): string[] {
  return list.flatMap((s) => Object.values(s.attachments ?? {}).filter((u): u is string => !!u));
}

/** Can this recipe be crafted now? Returns the discounted cost, or why not. */
export function canCraft(stash: ItemStack[], recipe: Recipe, ctx: CraftContext): CraftCheck {
  const perks = ctx.perks ?? NO_PERKS;
  if (ctx.inField) {
    if (!recipe.field) return { ok: false, reason: 'Only simple recipes can be made in the field.' };
  } else if (recipe.bench > benchTierFor(ctx)) {
    return { ok: false, reason: `Needs Workbench W${recipe.bench}.` };
  }
  if (recipe.requiresSkill) {
    const { id, rank } = recipe.requiresSkill;
    // Perks.turret also counts (it can only come from Turret Whisperer).
    const viaPerk = id === 'turret_whisperer' && rank <= 1 && perks.turret;
    if (rankOf(ctx.ranks ?? {}, id) < rank && !viaPerk) return { ok: false, reason: `Needs the ${getSkill(id).name} skill.` };
  }
  if (recipe.requiresUnlock && !(ctx.unlocks ?? []).includes(recipe.requiresUnlock)) {
    return { ok: false, reason: 'Unlocked by the campaign.' };
  }

  if (recipe.upgradeTo || recipe.fuseTo) {
    const target = stash.find((s) => s.uid === ctx.targetUid);
    if (!target) return { ok: false, reason: 'Pick an item to work on.' };
    const def = getItem(target.defId);
    if (recipe.upgradeTo) {
      if (def.category !== 'weapon') return { ok: false, reason: 'Only weapons can be upgraded.' };
      if (target.tier !== recipe.upgradeTo - 1) return { ok: false, reason: `Needs a Mk ${recipe.upgradeTo - 1} weapon.` };
    } else if (recipe.fuseTo) {
      if (def.category !== 'attachment') return { ok: false, reason: 'Only attachments can be fused.' };
      if (target.tier !== recipe.fuseTo - 1 || recipe.fuseTo > (MAX_TIER.attachment ?? 3)) {
        return { ok: false, reason: `Needs tier ${recipe.fuseTo - 1} attachments.` };
      }
      const locked = new Set([...(ctx.lockedUids ?? []), ...attachedUids(stash)]);
      const partners = fusionPartners(stash, target, locked);
      if (partners.length < FUSION_COUNT - 1) {
        return {
          ok: false,
          reason: `Needs ${FUSION_COUNT} of the same attachment (unattached).`,
          missing: [{ defId: target.defId, have: partners.length + 1, need: FUSION_COUNT }],
        };
      }
    }
  }

  const cost = costFor(recipe, perks);
  const missing = cost
    .map((c) => ({ defId: c.defId, have: countOf(stash, c.defId), need: c.qty }))
    .filter((m) => m.have < m.need);
  if (missing.length) return { ok: false, reason: 'Not enough materials.', missing };
  return { ok: true, cost };
}

export type CraftResult = { stash: ItemStack[]; crafted: ItemStack } | { error: string };

/**
 * Craft a recipe. New items get a fresh uid; upgrades and fusions keep the
 * target's uid (so loadout and attachment links stay valid).
 */
export function craft(
  stash: ItemStack[],
  recipeId: string,
  ctx: CraftContext,
  makeId: () => string = () => uid('it'),
): CraftResult {
  const recipe = getRecipe(recipeId);
  if (!recipe) return { error: 'Unknown recipe.' };
  const check = canCraft(stash, recipe, ctx);
  if (!check.ok) return { error: check.reason };

  let next: ItemStack[] | null = stash;
  for (const c of check.cost) next = next && consumeDef(next, c.defId, c.qty);
  if (!next) return { error: 'Not enough materials.' };

  if (recipe.upgradeTo) {
    const upgraded = next.map((s) => (s.uid === ctx.targetUid ? { ...s, tier: recipe.upgradeTo! } : s));
    return { stash: upgraded, crafted: upgraded.find((s) => s.uid === ctx.targetUid)! };
  }

  if (recipe.fuseTo) {
    const target = next.find((s) => s.uid === ctx.targetUid)!;
    const locked = new Set([...(ctx.lockedUids ?? []), ...attachedUids(next)]);
    const used = new Set(fusionPartners(next, target, locked).slice(0, FUSION_COUNT - 1).map((s) => s.uid));
    const fused = next.filter((s) => !used.has(s.uid)).map((s) => (s.uid === target.uid ? { ...s, tier: recipe.fuseTo! } : s));
    return { stash: fused, crafted: fused.find((s) => s.uid === target.uid)! };
  }

  const out = recipe.output!;
  const def = getItem(out.defId);
  const crafted: ItemStack = { uid: makeId(), defId: out.defId, rarity: out.rarity ?? def.rarity, tier: out.tier ?? 1, qty: out.qty };
  const merged = addItems(next, [crafted]).list;
  return { stash: merged, crafted };
}

/** Recipes visible on the Workbench for a context, with their check result. */
export function workbench(stash: ItemStack[], ctx: CraftContext): { recipe: Recipe; check: CraftCheck }[] {
  return RECIPES.filter((r) => !r.upgradeTo && !r.fuseTo).map((recipe) => ({ recipe, check: canCraft(stash, recipe, ctx) }));
}
