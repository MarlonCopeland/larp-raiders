import { CHAPTERS, EMPTY_CAMPAIGN, campaignBenchTier, campaignUnlocks, newlyCompleted, progress, recordEvent } from '../campaign';
import { RECIPES, canCraft, costFor, craft, getRecipe } from '../crafting';
import { countOf } from '../inventory';
import { ITEMS, ItemStack, STACKABLE, TRAP_INFO, getItem, itemPoints } from '../items';
import { bonusMaterial, bossLoot, rollChest } from '../loot';
import { NO_PERKS } from '../perks';
import {
  MAX_LEVEL,
  SKILLS,
  benchTierForLevel,
  canLearn,
  learn,
  levelForXp,
  levelsGained,
  perksFor,
  prerequisiteOf,
  xpForLevel,
  xpForRaid,
  xpToNext,
} from '../progression';
import { createRng } from '../rng';
import { BUNDLES, PERMANENT_STOCK, buy, buyPrice, dailyDeals, sell, sellValue, unitSellValue } from '../shop';
import { MAX_TRADE_ITEMS, TradeOffer, applyTrade, applyTradeAction, createTradeSession, validateOffer } from '../trading';

let n = 0;
const makeId = () => `t${++n}`;
const st = (defId: string, qty = 1, extra: Partial<ItemStack> = {}): ItemStack => ({
  uid: makeId(),
  defId,
  rarity: getItem(defId).rarity,
  tier: 1,
  qty,
  ...extra,
});

describe('items v2', () => {
  it('adds materials, traps and new gadgets with icons and blurbs', () => {
    for (const id of ['scrap_plate', 'copper_coil', 'servo', 'glow_shard', 'circuit_board', 'signal_crystal', 'eater_chitin', 'choir_core']) {
      expect(getItem(id).category).toBe('material');
    }
    for (const id of ['snap_trap', 'shock_mat', 'tar_pit', 'boom_barrel', 'sentry_turret', 'signal_lure']) {
      const def = getItem(id);
      expect(def.category).toBe('trap');
      if (def.category === 'trap') expect(TRAP_INFO[def.trap]).toBeDefined();
    }
    expect(getItem('emp_pulse')).toMatchObject({ category: 'gadget', effect: 'emp' });
    expect(getItem('grapple_mine')).toMatchObject({ category: 'gadget', effect: 'mine' });
    expect(getItem('holo_twin')).toMatchObject({ category: 'gadget', effect: 'holo' });
    for (const d of ITEMS) {
      expect(d.icon.length).toBeGreaterThan(0);
      expect(d.blurb.length).toBeGreaterThan(0);
    }
    expect(STACKABLE).toEqual(expect.arrayContaining(['material', 'trap']));
    expect(itemPoints({ defId: 'copper_coil', rarity: 'uncommon', qty: 2 })).toBe(50);
    expect(TRAP_INFO.turret.hp).toBe(150);
  });

  it('never rolls boss-only materials or the turret from chests; supply crates drop materials', () => {
    const rng = createRng(5);
    let materials = 0;
    for (let i = 0; i < 300; i++) {
      for (const it of [...rollChest(rng, 'supply', 1), ...rollChest(rng, 'vault', 3)]) {
        expect(['eater_chitin', 'choir_core', 'sentry_turret']).not.toContain(it.defId);
        if (getItem(it.defId).category === 'material') materials++;
      }
    }
    expect(materials).toBeGreaterThan(50);
  });

  it('bonus materials follow the chance and draw nothing at 0', () => {
    const a = createRng(9);
    expect(bonusMaterial(a, 0)).toBeNull();
    expect(a.state()).toBe(createRng(9).state());
    const b = createRng(9);
    const it = bonusMaterial(b, 1)!;
    expect(getItem(it.defId).category).toBe('material');
    // rollChest without the perk is unchanged by the new optional argument.
    expect(rollChest(createRng(3), 'tool', 1)).toEqual(rollChest(createRng(3), 'tool', 1, 0));
    expect(rollChest(createRng(3), 'tool', 1, 1).length).toBe(rollChest(createRng(3), 'tool', 1).length + 1);
  });

  it('bosses drop their signature materials', () => {
    expect(bossLoot(createRng(1), 'maw').some((i) => i.defId === 'eater_chitin')).toBe(true);
    expect(bossLoot(createRng(1), 'dead_signal').some((i) => i.defId === 'choir_core')).toBe(true);
  });
});

describe('progression', () => {
  it('has a monotonic XP curve rounded to 10s', () => {
    expect(xpToNext(1)).toBe(100);
    expect(xpToNext(2)).toBe(280);
    for (let l = 1; l < MAX_LEVEL; l++) {
      expect(xpToNext(l) % 10).toBe(0);
      expect(xpForLevel(l + 1)).toBeGreaterThan(xpForLevel(l));
      if (l > 1) expect(xpToNext(l)).toBeGreaterThan(xpToNext(l - 1));
    }
    expect(xpToNext(MAX_LEVEL)).toBe(0);
  });

  it('maps XP to level and progress', () => {
    expect(levelForXp(0)).toEqual({ level: 1, into: 0, need: 100 });
    expect(levelForXp(99).level).toBe(1);
    expect(levelForXp(100)).toEqual({ level: 2, into: 0, need: 280 });
    expect(levelForXp(150)).toEqual({ level: 2, into: 50, need: 280 });
    for (let l = 1; l <= MAX_LEVEL; l++) expect(levelForXp(xpForLevel(l)).level).toBe(l);
    expect(levelForXp(1e9)).toEqual({ level: MAX_LEVEL, into: 0, need: 0 });
    expect(levelsGained(0, xpForLevel(4))).toEqual([2, 3, 4]);
  });

  it('unlocks workbench tiers by level', () => {
    expect(benchTierForLevel(1)).toBe(1);
    expect(benchTierForLevel(5)).toBe(2);
    expect(benchTierForLevel(30)).toBe(4);
  });

  it('has 15 skills, 5 tiers per branch, and enforces prerequisites', () => {
    expect(SKILLS).toHaveLength(15);
    expect(prerequisiteOf('quick_hands')).toBeNull();
    expect(prerequisiteOf('trap_savvy')).toBe('quick_hands');
    expect(canLearn({}, 'quick_hands', 1)).toBe(true);
    expect(canLearn({}, 'trap_savvy', 5)).toBe(false);
    expect(canLearn({ quick_hands: 1 }, 'trap_savvy', 1)).toBe(true);
    expect(canLearn({}, 'quick_hands', 0)).toBe(false);
    expect(canLearn({ quick_hands: 3 }, 'quick_hands', 5)).toBe(false);
    const out = learn({}, 'steady_aim', 1);
    expect(out).toEqual({ ranks: { steady_aim: 1 } });
    expect(learn({}, 'last_stand', 9)).toHaveProperty('error');
  });

  it('folds ranks into perks', () => {
    expect(perksFor({})).toEqual(NO_PERKS);
    const p = perksFor({ quick_hands: 3, trap_savvy: 2, turret_whisperer: 1, steady_aim: 3, fast_fingers: 3, last_stand: 2, signal_booster: 1, pack_mule: 2 });
    expect(p.craftDiscount).toBe(0.3);
    expect(p.trapLimit).toBe(4);
    expect(p.trapDamageMult).toBe(1.3);
    expect(p.turret).toBe(true);
    expect(p.turretMult).toBe(1.2);
    expect(p.damageMult).toBe(1.15);
    expect(p.reloadMult).toBe(0.7);
    expect(p.lastStand).toBe(true);
    expect(p.extraShield).toBe(20);
    expect(p.xpMult).toBe(1.1);
    expect(p.extractFaster).toBe(2);
    expect(p.backpackBonus).toBe(4);
  });

  it('computes raid XP with readable lines', () => {
    const r = xpForRaid({
      chests: 3,
      takedowns: { gnat: 2, warden: 1 },
      bossDefeated: true,
      extracted: true,
      pointsBanked: 255,
      trapKills: 2,
      firstRaidToday: true,
    });
    // 30 + (30 + 60) + 300 + 100 + 25 + 20 + 150
    expect(r.total).toBe(715);
    expect(r.lines.map((l) => l.xp).reduce((a, b) => a + b, 0)).toBe(r.total);
    const boosted = xpForRaid({ chests: 10, takedowns: {}, extracted: false, pointsBanked: 0, trapKills: 0, xpMult: 1.2 });
    expect(boosted.total).toBe(120);
  });
});

describe('crafting', () => {
  const ctx = { level: 1 };

  it('crafts a recipe and consumes materials', () => {
    const stash = [st('scrap_plate', 5), st('rusty_gear', 2)];
    const out = craft(stash, 'craft_snap_trap', ctx, makeId);
    if ('error' in out) throw new Error(out.error);
    expect(out.crafted.defId).toBe('snap_trap');
    expect(countOf(out.stash, 'scrap_plate')).toBe(3);
    expect(countOf(out.stash, 'rusty_gear')).toBe(1);
    expect(countOf(out.stash, 'snap_trap')).toBe(1);
  });

  it('fails without materials, bench tier, skill, or campaign unlock', () => {
    expect(craft([st('scrap_plate', 1)], 'craft_snap_trap', ctx)).toHaveProperty('error');
    const rich = [st('servo', 9), st('circuit_board', 9), st('scrap_plate', 9), st('glow_shard', 9), st('copper_coil', 9)];
    expect(canCraft(rich, getRecipe('craft_emp_pulse')!, ctx)).toMatchObject({ ok: false, reason: 'Needs Workbench W2.' });
    expect(canCraft(rich, getRecipe('craft_emp_pulse')!, { level: 1, benchTier: 2 }).ok).toBe(true);
    expect(canCraft(rich, getRecipe('craft_sentry_turret')!, { level: 30 }).ok).toBe(false);
    expect(canCraft(rich, getRecipe('craft_sentry_turret')!, { level: 30, ranks: { turret_whisperer: 1 } }).ok).toBe(true);
    expect(canCraft(rich, getRecipe('craft_halo_shell')!, { level: 30 }).ok).toBe(false);
    expect(canCraft(rich, getRecipe('craft_holo_twin')!, { level: 1, inField: true }).ok).toBe(false);
    expect(canCraft(rich.concat(st('rusty_gear', 2)), getRecipe('craft_snap_trap')!, { level: 1, inField: true }).ok).toBe(true);
    expect(RECIPES.filter((r) => r.field).map((r) => r.id).sort()).toEqual(['craft_smoke_puff', 'craft_snap_trap']);
  });

  it('applies the Quick Hands discount (ceil, min 1)', () => {
    const recipe = getRecipe('craft_pop_rocket')!; // 3 scrap, 1 coil
    expect(costFor(recipe, perksFor({ quick_hands: 3 }))).toEqual([
      { defId: 'scrap_plate', qty: 3 },
      { defId: 'copper_coil', qty: 1 },
    ]);
    const turret = getRecipe('craft_sentry_turret')!; // 3 servo, 2 boards, 4 scrap
    expect(costFor(turret, perksFor({ quick_hands: 3 })).map((c) => c.qty)).toEqual([3, 2, 3]);
    expect(costFor(turret, { ...NO_PERKS, craftDiscount: 0.9 }).map((c) => c.qty)).toEqual([1, 1, 1]);
  });

  it('upgrades a weapon in place', () => {
    const gun = st('teapot');
    const stash = [gun, st('rusty_gear', 4), st('copper_coil', 1)];
    const out = craft(stash, 'upgrade_mk2', { level: 1, targetUid: gun.uid });
    if ('error' in out) throw new Error(out.error);
    expect(out.crafted).toMatchObject({ uid: gun.uid, tier: 2 });
    expect(countOf(out.stash, 'rusty_gear')).toBe(0);
    expect(craft(out.stash, 'upgrade_mk2', { level: 1, targetUid: gun.uid })).toHaveProperty('error');
  });

  it('fuses three attachments into the next tier, skipping attached ones', () => {
    const a = st('fat_mag');
    const b = st('fat_mag');
    const c = st('fat_mag');
    const gun = st('rumbler', 1, { attachments: { mag: c.uid } });
    const stash = [gun, a, b, c];
    // c is attached, so only a + b are free partners for a: not enough.
    expect(craft(stash, 'fuse_t2', { level: 5, targetUid: a.uid })).toHaveProperty('error');
    // Targeting the attached one is fine: it keeps its uid (and its place on the gun).
    const out = craft(stash, 'fuse_t2', { level: 5, targetUid: c.uid });
    if ('error' in out) throw new Error(out.error);
    expect(out.crafted).toMatchObject({ uid: c.uid, tier: 2 });
    expect(out.stash.filter((s) => s.defId === 'fat_mag')).toHaveLength(1);
  });
});

describe('shop', () => {
  it('derives sell values and markups', () => {
    expect(unitSellValue('copper_coil', 'uncommon')).toBe(13); // ceil(25 × 0.5)
    expect(sellValue(st('copper_coil', 3))).toBe(39);
    expect(unitSellValue('squall', 'rare', 1)).toBe(25); // ceil(20 × 2.5 × 1 × 0.5)
    expect(unitSellValue('squall', 'epic', 2)).toBe(60); // ceil(20 × 4 × 1.5 × 0.5)
    expect(buyPrice('copper_coil')).toBe(52);
    expect(buyPrice('copper_coil', 'uncommon', 1, true)).toBe(39);
    expect(PERMANENT_STOCK.length).toBeGreaterThan(5);
    expect(BUNDLES.find((b) => b.id === 'bundle:trap_starter')!.price).toBe(300);
  });

  it('validates buying', () => {
    const wallet = { stash: [] as ItemStack[], scrip: 100 };
    const ok = buy(wallet, 'copper_coil', 1, { makeId });
    if ('error' in ok) throw new Error(ok.error);
    expect(ok.scrip).toBe(48);
    expect(countOf(ok.stash, 'copper_coil')).toBe(1);
    expect(buy(wallet, 'copper_coil', 2)).toEqual({ error: 'Not enough Scrip.' });
    expect(buy(wallet, 'copper_coil', 0)).toHaveProperty('error');
    expect(buy(wallet, 'copper_coil', 1.5)).toHaveProperty('error');
    expect(buy(wallet, 'nope')).toHaveProperty('error');
    expect(buy({ stash: [], scrip: 9999 }, 'bundle:boss_breaker', 1, { level: 3 })).toHaveProperty('error');
    const bundle = buy({ stash: [], scrip: 300 }, 'bundle:trap_starter', 1, { level: 2 });
    if ('error' in bundle) throw new Error(bundle.error);
    expect(countOf(bundle.stash, 'snap_trap')).toBe(3);
    expect(countOf(bundle.stash, 'shock_mat')).toBe(2);
  });

  it('has deterministic daily deals that sell once per day', () => {
    const a = dailyDeals('2026-12-20');
    expect(a).toHaveLength(6);
    expect(dailyDeals('2026-12-20')).toEqual(a);
    expect(dailyDeals('2026-12-21')).not.toEqual(a);
    expect(new Set(a.map((d) => d.items[0].defId)).size).toBe(6);
    for (const d of a) expect(d.price).toBe(buyPrice(d.items[0].defId, d.items[0].rarity, d.items[0].tier, true));
    const deal = a[0];
    const ok = buy({ stash: [], scrip: 1e6 }, deal.id, 1, { day: '2026-12-20' });
    expect(ok).not.toHaveProperty('error');
    expect(buy({ stash: [], scrip: 1e6 }, deal.id, 1, { day: '2026-12-20', bought: { [deal.id]: 1 } })).toEqual({ error: 'Sold out.' });
    expect(buy({ stash: [], scrip: 1e6 }, deal.id, 1, { day: '2026-12-21' })).toEqual({ error: 'That deal has ended.' });
  });

  it('validates selling', () => {
    const coil = st('copper_coil', 3);
    const gun = st('squall', 1, { rarity: 'rare' });
    const mag = st('fat_mag');
    const armed = st('rumbler', 1, { attachments: { mag: mag.uid } });
    const wallet = { stash: [coil, gun, mag, armed], scrip: 0 };
    const out = sell(wallet, coil.uid, 2);
    if ('error' in out) throw new Error(out.error);
    expect(out.scrip).toBe(26);
    expect(countOf(out.stash, 'copper_coil')).toBe(1);
    expect(sell(wallet, coil.uid, 4)).toHaveProperty('error');
    expect(sell(wallet, coil.uid, 0)).toHaveProperty('error');
    expect(sell(wallet, gun.uid, 1, [gun.uid])).toEqual({ error: 'Unequip it first.' });
    expect(sell(wallet, mag.uid, 1)).toEqual({ error: 'Detach it first.' });
    expect(sell(wallet, 'missing', 1)).toHaveProperty('error');
  });
});

describe('trading', () => {
  const coil = st('copper_coil', 4);
  const gun = st('squall', 1, { rarity: 'rare' });

  it('runs lock → confirm, and any edit unlocks both', () => {
    let s = createTradeSession('tr1', 'A', 'B');
    const act = (who: string, a: Parameters<typeof applyTradeAction>[2]) => {
      const r = applyTradeAction(s, who, a);
      if (r.error) throw new Error(r.error);
      s = r.session;
    };
    act('A', { type: 'add', item: { ...coil, qty: 2 } });
    act('B', { type: 'setScrip', scrip: 50 });
    expect(applyTradeAction(s, 'A', { type: 'confirm' }).error).toBeDefined();
    act('A', { type: 'lock' });
    act('B', { type: 'lock' });
    act('A', { type: 'confirm' });
    expect(s.status).toBe('open');
    // B edits: both unlock, A's confirmation is cleared.
    act('B', { type: 'setScrip', scrip: 40 });
    expect(s.locked).toEqual({ A: false, B: false });
    expect(s.confirmed).toEqual({ A: false, B: false });
    act('A', { type: 'lock' });
    act('B', { type: 'lock' });
    act('A', { type: 'confirm' });
    act('B', { type: 'confirm' });
    expect(s.status).toBe('done');
    expect(applyTradeAction(s, 'A', { type: 'cancel' }).error).toBeDefined();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('cancels, rejects outsiders, and caps items', () => {
    let s = createTradeSession('tr2', 'A', 'B');
    expect(applyTradeAction(s, 'C', { type: 'lock' }).error).toBeDefined();
    for (let i = 0; i < MAX_TRADE_ITEMS; i++) s = applyTradeAction(s, 'A', { type: 'add', item: st('rusty_gear') }).session;
    expect(applyTradeAction(s, 'A', { type: 'add', item: st('rusty_gear') }).error).toBeDefined();
    s = applyTradeAction(s, 'B', { type: 'cancel' }).session;
    expect(s.status).toBe('cancelled');
    expect(s.cancelledBy).toBe('B');
  });

  it('validates offers against the stash', () => {
    const stash = [coil, gun];
    const offer = (items: ItemStack[], scrip = 0): TradeOffer => ({ fromPlayerId: 'A', items, scrip });
    expect(validateOffer(stash, 100, offer([{ ...coil, qty: 2 }], 50))).toBeNull();
    expect(validateOffer(stash, 10, offer([], 50))).toBe('Not enough Scrip.');
    expect(validateOffer(stash, 0, offer([{ ...coil, qty: 9 }]))).toBe('You don’t have that many.');
    expect(validateOffer(stash, 0, offer([gun]), [gun.uid])).toBe('Unequip it first.');
    expect(validateOffer(stash, 0, offer([st('zapstaff')]))).toBe('You don’t have that item anymore.');
  });

  it('applies a trade: removes mine, adds theirs, dedupes uids', () => {
    const mine = [coil, gun];
    // Their squall shares my gun's uid by coincidence; it must get a fresh one.
    const theirGun: ItemStack = { ...st('squall', 1, { rarity: 'epic', tier: 2, attachments: { mag: 'x' } }), uid: gun.uid };
    const out = applyTrade(
      mine,
      100,
      { fromPlayerId: 'A', items: [{ ...coil, qty: 3 }], scrip: 30 },
      { fromPlayerId: 'B', items: [theirGun, st('copper_coil', 2)], scrip: 5 },
      makeId,
    );
    if ('error' in out) throw new Error(out.error);
    expect(out.scrip).toBe(75);
    expect(countOf(out.stash, 'copper_coil')).toBe(3);
    const guns = out.stash.filter((s) => s.defId === 'squall');
    expect(guns).toHaveLength(2);
    expect(new Set(out.stash.map((s) => s.uid)).size).toBe(out.stash.length);
    expect(guns.find((g) => g.tier === 2)!.attachments).toBeUndefined();
    expect(applyTrade(mine, 0, { fromPlayerId: 'A', items: [], scrip: 10 }, { fromPlayerId: 'B', items: [], scrip: 0 })).toHaveProperty('error');
  });
});

describe('campaign', () => {
  it('tracks chapters in order with lifetime counters', () => {
    let stats = EMPTY_CAMPAIGN;
    expect(progress(stats)[0]).toMatchObject({ done: false, available: true, fraction: 0 });
    expect(progress(stats)[1].available).toBe(false);
    stats = recordEvent(stats, { type: 'raid', extracted: true });
    stats = recordEvent(stats, { type: 'raid', extracted: false });
    expect(progress(stats)[0].fraction).toBeCloseTo((2 / 3 + 1) / 2);
    stats = recordEvent(stats, { type: 'raid', extracted: false });
    expect(progress(stats)[0].done).toBe(true);
    expect(campaignBenchTier(stats)).toBe(2);
    expect(newlyCompleted(stats, []).map((c) => c.n)).toEqual([1]);
    expect(newlyCompleted(stats, [1])).toEqual([]);

    // Bosses beaten early don't skip chapter 2/3.
    stats = recordEvent(stats, { type: 'raid', extracted: true, bossDefeated: 'hollow_king' });
    stats = recordEvent(stats, { type: 'raid', extracted: true, bossDefeated: 'maw' });
    expect(progress(stats)[3].done).toBe(false);
    stats = recordEvent(stats, { type: 'craft', qty: 5 });
    stats = recordEvent(stats, { type: 'trapPlaced', qty: 5 });
    stats = recordEvent(stats, { type: 'raid', extracted: true, royaleWin: true });
    stats = recordEvent(stats, { type: 'trade' });
    const p = progress(stats);
    expect(p.slice(0, 4).every((c) => c.done)).toBe(true);
    expect(p[4].done).toBe(false);
    expect(campaignUnlocks(stats)).toEqual(expect.arrayContaining(['bench:4', 'recipes:signal_crystal', 'boss:hollow_king']));
    expect(campaignBenchTier(stats)).toBe(4);
    stats = recordEvent(stats, { type: 'raid', extracted: false, bossDefeated: 'dead_signal' });
    expect(progress(stats).every((c) => c.done)).toBe(true);
    expect(CHAPTERS).toHaveLength(5);
  });
});

describe('trade: confirming is final', () => {
  it('blocks unlock, cancel and edits after you confirm', () => {
    let s = createTradeSession('T2', 'A', 'B');
    s = applyTradeAction(s, 'A', { type: 'lock' }).session;
    s = applyTradeAction(s, 'B', { type: 'lock' }).session;
    s = applyTradeAction(s, 'A', { type: 'confirm' }).session;
    expect(applyTradeAction(s, 'A', { type: 'unlock' }).error).toBeTruthy();
    expect(applyTradeAction(s, 'A', { type: 'cancel' }).error).toBeTruthy();
    expect(applyTradeAction(s, 'A', { type: 'setScrip', scrip: 5 }).error).toBeTruthy();
    // The partner can still back out before confirming.
    expect(applyTradeAction(s, 'B', { type: 'cancel' }).session.status).toBe('cancelled');
    expect(applyTradeAction(s, 'B', { type: 'confirm' }).session.status).toBe('done');
  });
});
