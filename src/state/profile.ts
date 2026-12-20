/**
 * Persistent player profile: name, stash, loadout, and v2 progression
 * (Signal XP, Scrip, skills, campaign). Stored only on this device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { CampaignEvent, CampaignStats, EMPTY_CAMPAIGN, campaignBenchTier, campaignUnlocks, newlyCompleted, recordEvent } from '../game/campaign';
import { craft as craftRecipe } from '../game/crafting';
import { addItems, consumeDef, removeItem } from '../game/inventory';
import { AttachmentSlot, ItemStack, UPGRADE_COSTS, getItem, isAttachment, isWeapon } from '../game/items';
import { RolledItem } from '../game/loot';
import {
  BossId,
  RESPEC_COST,
  SkillId,
  SkillRanks,
  XP,
  learn,
  levelForXp,
  levelReward,
  levelsGained,
  perksFor,
  pointsSpent,
  skillPointsForLevel,
} from '../game/progression';
import { uid } from '../game/rng';
import { buy as shopBuy, dateKey, sell as shopSell } from '../game/shop';
import { TradeOffer, applyTrade as applyTradeOffers, validateOffer } from '../game/trading';
import { LatLon } from '../game/geo';
import { Loadout, RaidResult, Team } from '../game/types';
import { QUICK_SLOTS } from '../game/inventory';

export type LoadoutRefs = { weapon?: string; shield?: string; quick: string[] };

type Stats = { raids: number; extractions: number; takedowns: number; bestScore: number };

export type Settings = {
  sound: boolean;
  /** 0–1 master volume for sound effects. */
  volume: number;
  haptics: boolean;
  /** Show the 3D weapon model in AR. */
  showWeapon: boolean;
  /** Realistic hiding: real walls/furniture hide AR objects (depth-capable phones only). */
  occlusion: boolean;
};
export const DEFAULT_PREFS: Settings = { sound: true, volume: 0.9, haptics: true, showWeapon: true, occlusion: false };

/** Scrip a brand-new Tinkerer starts with. */
export const STARTING_SCRIP = 250;

/** v2 fields a RaidResult may carry (added to types.ts by the simulation). */
type RaidResultV2 = Partial<{ xpEarned: number; scripEarned: number; bossDefeated: BossId; won: boolean; mode: string }>;

export type ActionResult = { ok: true } | { ok: false; error: string };

type ProfileState = {
  playerId: string;
  name: string;
  team: Team;
  stash: ItemStack[];
  equipped: LoadoutRefs;
  stats: Stats;
  practiceMode: boolean;
  practicePos: LatLon | null;
  seenSafety: boolean;
  /** Watched the opening story transmission. */
  seenIntro: boolean;
  prefs: Settings;
  // --- v2 progression ---
  /** Lifetime Signal (XP). Level comes from levelForXp(xp). */
  xp: number;
  scrip: number;
  skills: SkillRanks;
  skillPointsSpent: number;
  campaign: CampaignStats;
  /** Campaign chapters whose rewards were granted. */
  campaignClaimed: number[];
  /** 'YYYY-MM-DD' of the last banked raid (first-raid-of-the-day bonus). */
  lastRaidDay: string;
  /** Daily-deal purchases, reset when the day changes. */
  dailyDealsBought: { day: string; counts: Record<string, number> };
  /** For the debrief: levels reached by the last XP gain, chapters just finished, raid XP breakdown. */
  lastLevelUps: number[];
  lastChapters: number[];
  lastRaidXp: { earned: number; firstRaidBonus: number; scrip: number } | null;

  learnSkill(id: SkillId): ActionResult;
  /** Reset all skills for RESPEC_COST Scrip. */
  respecSkills(): ActionResult;
  /** Craft at the Workbench. `targetUid` = weapon (upgrade) or attachment (fusion). */
  craft(recipeId: string, targetUid?: string): ActionResult & { crafted?: ItemStack };
  /** Buy a shop offer (offer id or permanent-stock defId). */
  buy(offerId: string, qty?: number): ActionResult;
  sell(uid: string, qty?: number): ActionResult & { earned?: number };
  /** Apply a confirmed Trade Post swap to this device's stash. */
  applyTrade(myOffer: TradeOffer, theirOffer: TradeOffer): ActionResult;
  /**
   * Trade escrow: when you Lock, your offered items and Scrip leave the stash and wait here,
   * so they can't be equipped, sold or traded twice. Unlock/cancel puts them back;
   * a finished trade swaps in the partner's offer. Survives app restarts (released on launch).
   */
  tradeEscrow: { id: string; offer: TradeOffer } | null;
  escrowOffer(tradeId: string, offer: TradeOffer): ActionResult;
  releaseEscrow(): void;
  settleEscrow(tradeId: string, theirOffer: TradeOffer): ActionResult;
  recordCampaign(event: CampaignEvent): void;
  /** Clear the debrief's level-up / chapter flags after showing them. */
  clearDebriefFlags(): void;
  setPrefs(p: Partial<Settings>): void;
  setName(name: string): void;
  setTeam(team: Team): void;
  setPracticeMode(on: boolean): void;
  setPracticePos(pos: LatLon | null): void;
  markSafetySeen(): void;
  markIntroSeen(): void;
  equip(uid: string): void;
  unequip(uid: string): void;
  attach(weaponUid: string, attachmentUid: string): void;
  detach(weaponUid: string, slot: AttachmentSlot): void;
  upgradeWeapon(weaponUid: string): boolean;
  /** Build the loadout to bring into a raid (copies; nothing leaves the stash yet). */
  buildLoadout(): Loadout;
  /** When the raid starts, quick-slot items leave the stash (unused ones come back at the end). */
  commitQuick(items: ItemStack[]): void;
  /** Bank raid results into the stash. */
  bankResult(result: RaidResult): void;
  reset(): void;
};

const starter = (): ItemStack[] => {
  const mk = (r: RolledItem): ItemStack => ({ ...r, uid: uid('it') });
  return [
    mk({ defId: 'teapot', rarity: 'common', tier: 1, qty: 1 }),
    mk({ defId: 'cardboard_plate', rarity: 'common', tier: 1, qty: 1 }),
    mk({ defId: 'juice_box', rarity: 'common', tier: 1, qty: 3 }),
    mk({ defId: 'smoke_puff', rarity: 'common', tier: 1, qty: 1 }),
    mk({ defId: 'fat_mag', rarity: 'uncommon', tier: 1, qty: 1 }),
  ];
};

const initial = () => {
  const stash = starter();
  return {
    playerId: uid('p'),
    name: '',
    team: 'ember' as Team,
    stash,
    equipped: { weapon: stash[0].uid, shield: stash[1].uid, quick: [stash[2].uid, stash[3].uid] },
    stats: { raids: 0, extractions: 0, takedowns: 0, bestScore: 0 },
    practiceMode: false,
    practicePos: null,
    seenSafety: false,
    seenIntro: false,
    prefs: DEFAULT_PREFS,
    ...progressionDefaults(),
  };
};

/** Defaults for the v2 fields (also used to migrate v1 saves). */
const progressionDefaults = () => ({
  xp: 0,
  scrip: STARTING_SCRIP,
  skills: {} as SkillRanks,
  skillPointsSpent: 0,
  campaign: EMPTY_CAMPAIGN,
  campaignClaimed: [] as number[],
  lastRaidDay: '',
  dailyDealsBought: { day: '', counts: {} as Record<string, number> },
  lastLevelUps: [] as number[],
  lastChapters: [] as number[],
  lastRaidXp: null as ProfileState['lastRaidXp'],
  tradeEscrow: null as ProfileState['tradeEscrow'],
});

// ---------------------------------------------------------------------------
// Selectors (pure; use with useProfile(selector) or getState())
// ---------------------------------------------------------------------------

type ProgressSlice = Pick<ProfileState, 'xp' | 'skills' | 'equipped' | 'stash' | 'campaign'>;
export const selectLevel = (s: Pick<ProfileState, 'xp'>) => levelForXp(s.xp).level;
export const selectSkillPoints = (s: Pick<ProfileState, 'xp' | 'skills'>) =>
  Math.max(0, skillPointsForLevel(selectLevel(s)) - pointsSpent(s.skills));
export const selectPerks = (s: Pick<ProfileState, 'skills'>) => perksFor(s.skills);
/** Gear that can't be sold or traded: equipped weapon/shield/quick slots. */
export const selectEquippedUids = (s: Pick<ProfileState, 'equipped'>) =>
  [s.equipped.weapon, s.equipped.shield, ...s.equipped.quick].filter((u): u is string => !!u);
export const selectCraftContext = (s: ProgressSlice) => ({
  level: selectLevel(s),
  ranks: s.skills,
  perks: perksFor(s.skills),
  benchTier: campaignBenchTier(s.campaign),
  unlocks: campaignUnlocks(s.campaign),
});

/** Campaign cosmetics (§10): Ch3 crew banner, Ch5 "Signalbearer" title. */
export const selectHasCrewBanner = (s: Pick<ProfileState, 'campaign'>) => campaignUnlocks(s.campaign).includes('cosmetic:crew_banner');
export const selectTitle = (s: Pick<ProfileState, 'campaign'>): string | null =>
  campaignUnlocks(s.campaign).includes('title:signalbearer') ? 'Signalbearer' : null;

/** XP gain → new xp, Scrip from level-ups, and the levels reached. */
function gainXp(xp: number, scrip: number, amount: number) {
  const next = xp + Math.max(0, Math.round(amount));
  const ups = levelsGained(xp, next);
  return { xp: next, scrip: scrip + ups.reduce((n, l) => n + levelReward(l).scrip, 0), levelUps: ups };
}

/** Apply a campaign event; grant newly completed chapters' items. */
function withCampaign(state: Pick<ProfileState, 'campaign' | 'campaignClaimed' | 'stash'>, event: CampaignEvent) {
  const campaign = recordEvent(state.campaign, event);
  const fresh = newlyCompleted(campaign, state.campaignClaimed);
  const stash = addItems(state.stash, fresh.flatMap((c) => c.reward.items ?? [])).list;
  return {
    campaign,
    stash,
    campaignClaimed: [...state.campaignClaimed, ...fresh.map((c) => c.n)],
    chapters: fresh.map((c) => c.n),
  };
}

export const useProfile = create<ProfileState>()(
  persist(
    (set, get) => ({
      ...initial(),
      setPrefs: (p) => set({ prefs: { ...DEFAULT_PREFS, ...get().prefs, ...p } }),
      setName: (name) => set({ name: name.slice(0, 16) }),
      setTeam: (team) => set({ team }),
      setPracticeMode: (practiceMode) => set({ practiceMode }),
      setPracticePos: (practicePos) => set({ practicePos }),
      markSafetySeen: () => set({ seenSafety: true }),
      markIntroSeen: () => set({ seenIntro: true }),

      equip: (itemUid) => {
        const { stash, equipped } = get();
        const item = stash.find((s) => s.uid === itemUid);
        if (!item) return;
        const def = getItem(item.defId);
        if (def.category === 'weapon') set({ equipped: { ...equipped, weapon: itemUid } });
        else if (def.category === 'shield') set({ equipped: { ...equipped, shield: itemUid } });
        else if ((def.category === 'med' || def.category === 'gadget' || def.category === 'trap') && !equipped.quick.includes(itemUid)) {
          if (equipped.quick.length >= QUICK_SLOTS) return;
          set({ equipped: { ...equipped, quick: [...equipped.quick, itemUid] } });
        }
      },
      unequip: (itemUid) => {
        const { equipped } = get();
        set({
          equipped: {
            weapon: equipped.weapon === itemUid ? undefined : equipped.weapon,
            shield: equipped.shield === itemUid ? undefined : equipped.shield,
            quick: equipped.quick.filter((q) => q !== itemUid),
          },
        });
      },
      attach: (weaponUid, attachmentUid) => {
        const stash = get().stash;
        const weapon = stash.find((s) => s.uid === weaponUid);
        const att = stash.find((s) => s.uid === attachmentUid);
        if (!weapon || !att) return;
        const wd = getItem(weapon.defId);
        const ad = getItem(att.defId);
        if (!isWeapon(wd) || !isAttachment(ad) || !wd.slots.includes(ad.slot)) return;
        // An attachment can only sit on one weapon.
        const cleaned = stash.map((s) => {
          if (!s.attachments) return s;
          const a = { ...s.attachments };
          for (const k of Object.keys(a) as AttachmentSlot[]) if (a[k] === attachmentUid) delete a[k];
          return { ...s, attachments: a };
        });
        set({
          stash: cleaned.map((s) => (s.uid === weaponUid ? { ...s, attachments: { ...s.attachments, [ad.slot]: attachmentUid } } : s)),
        });
      },
      detach: (weaponUid, slot) => {
        set({
          stash: get().stash.map((s) => {
            if (s.uid !== weaponUid || !s.attachments) return s;
            const a = { ...s.attachments };
            delete a[slot];
            return { ...s, attachments: a };
          }),
        });
      },
      upgradeWeapon: (weaponUid) => {
        const { stash } = get();
        const weapon = stash.find((s) => s.uid === weaponUid);
        if (!weapon || weapon.tier >= 4) return false;
        const cost = UPGRADE_COSTS[weapon.tier + 1];
        let next: ItemStack[] | null = stash;
        for (const c of cost) {
          next = next && consumeDef(next, c.defId, c.qty);
        }
        if (!next) return false;
        set({ stash: next.map((s) => (s.uid === weaponUid ? { ...s, tier: s.tier + 1 } : s)) });
        return true;
      },

      buildLoadout: () => {
        const { stash, equipped } = get();
        const find = (u?: string) => (u ? stash.find((s) => s.uid === u) ?? null : null);
        const weapon = find(equipped.weapon);
        const attachments = Object.values(weapon?.attachments ?? {})
          .map((u) => find(u))
          .filter((x): x is ItemStack => !!x);
        const quick = equipped.quick.map((u) => find(u)).filter((x): x is ItemStack => !!x);
        // NOTE: `perks` is part of the v2 Loadout (types.ts).
        return { weapon, attachments, shield: find(equipped.shield), quick, perks: perksFor(get().skills) };
      },

      commitQuick: (items) => {
        const { stash, equipped } = get();
        let rest = stash;
        for (const q of items) rest = removeItem(rest, q.uid, q.qty);
        set({ stash: rest, equipped: { ...equipped, quick: [] } });
      },

      bankResult: (result) => {
        const { stash, stats, equipped, xp, scrip } = get();
        const v2 = result as RaidResult & RaidResultV2;
        // Never bank something twice (e.g. a stash item that was in the raid).
        const owned = new Set(stash.map((x) => x.uid));
        const fresh = result.banked.filter((b) => !owned.has(b.uid));
        const merged = addItems(stash, [...result.returnedQuick, ...fresh]).list;
        // Put returned quick items back in their slots (they may have merged into an existing stack).
        const quick = result.returnedQuick
          .map((q) => merged.find((s) => s.uid === q.uid || (s.defId === q.defId && s.rarity === q.rarity))?.uid)
          .filter((u): u is string => !!u)
          .slice(0, QUICK_SLOTS);
        // Signal (XP): the host's per-player total, plus the first-raid-of-the-day bonus
        // (only this device knows when it last raided).
        const today = dateKey();
        const firstRaidBonus = get().lastRaidDay !== today ? XP.firstRaidToday : 0;
        const earned = Math.max(0, Math.round(v2.xpEarned ?? 0));
        const raidScrip = Math.max(0, Math.round(v2.scripEarned ?? 0));
        const gained = gainXp(xp, scrip + raidScrip, earned + firstRaidBonus);
        // Traps placed count toward Chapter 2 ("Tinker") before the raid itself is recorded.
        const trapsPlaced = Math.max(0, Math.round((result as RaidResult & { trapsPlaced?: number }).trapsPlaced ?? 0));
        const pre = trapsPlaced
          ? withCampaign({ campaign: get().campaign, campaignClaimed: get().campaignClaimed, stash: merged }, { type: 'trapPlaced', qty: trapsPlaced })
          : { campaign: get().campaign, campaignClaimed: get().campaignClaimed, stash: merged, chapters: [] as number[] };
        const camp0 = withCampaign(
          { campaign: pre.campaign, campaignClaimed: pre.campaignClaimed, stash: pre.stash },
          {
            type: 'raid',
            extracted: result.extracted,
            royaleWin: !!v2.won && (v2.mode === undefined || v2.mode === 'royale'),
            bossDefeated: v2.bossDefeated,
          },
        );
        const camp = { ...camp0, chapters: [...pre.chapters, ...camp0.chapters] };
        set({
          stash: camp.stash,
          equipped: { ...equipped, quick: Array.from(new Set(quick)) },
          stats: {
            raids: stats.raids + 1,
            extractions: stats.extractions + (result.extracted ? 1 : 0),
            takedowns: stats.takedowns + result.takedowns,
            bestScore: Math.max(stats.bestScore, result.score),
          },
          xp: gained.xp,
          scrip: gained.scrip,
          lastLevelUps: gained.levelUps,
          lastRaidDay: today,
          lastRaidXp: { earned, firstRaidBonus, scrip: raidScrip },
          campaign: camp.campaign,
          campaignClaimed: camp.campaignClaimed,
          lastChapters: camp.chapters,
        });
      },

      learnSkill: (id) => {
        const s = get();
        const out = learn(s.skills, id, selectSkillPoints(s));
        if ('error' in out) return { ok: false, error: out.error };
        set({ skills: out.ranks, skillPointsSpent: pointsSpent(out.ranks) });
        return { ok: true };
      },

      respecSkills: () => {
        const { skills, scrip } = get();
        if (pointsSpent(skills) === 0) return { ok: false, error: 'No skills to reset.' };
        if (scrip < RESPEC_COST) return { ok: false, error: `Respec costs ${RESPEC_COST} Scrip.` };
        set({ skills: {}, skillPointsSpent: 0, scrip: scrip - RESPEC_COST });
        return { ok: true };
      },

      craft: (recipeId, targetUid) => {
        const s = get();
        const out = craftRecipe(s.stash, recipeId, { ...selectCraftContext(s), targetUid });
        if ('error' in out) return { ok: false, error: out.error };
        const gained = gainXp(s.xp, s.scrip, XP.craft);
        const camp = withCampaign({ ...s, stash: out.stash }, { type: 'craft' });
        set({
          stash: camp.stash,
          campaign: camp.campaign,
          campaignClaimed: camp.campaignClaimed,
          lastChapters: camp.chapters.length ? camp.chapters : s.lastChapters,
          xp: gained.xp,
          scrip: gained.scrip,
          lastLevelUps: gained.levelUps.length ? gained.levelUps : s.lastLevelUps,
        });
        return { ok: true, crafted: out.crafted };
      },

      buy: (offerId, qty = 1) => {
        const s = get();
        const day = dateKey();
        const counts = s.dailyDealsBought.day === day ? s.dailyDealsBought.counts : {};
        const out = shopBuy({ stash: s.stash, scrip: s.scrip }, offerId, qty, { level: selectLevel(s), day, bought: counts, unlocks: campaignUnlocks(s.campaign) });
        if ('error' in out) return { ok: false, error: out.error };
        const tracked = out.offer.limit !== undefined;
        set({
          stash: out.stash,
          scrip: out.scrip,
          dailyDealsBought: tracked ? { day, counts: { ...counts, [out.offer.id]: (counts[out.offer.id] ?? 0) + qty } } : s.dailyDealsBought,
        });
        return { ok: true };
      },

      sell: (itemUid, qty = 1) => {
        const s = get();
        const out = shopSell({ stash: s.stash, scrip: s.scrip }, itemUid, qty, selectEquippedUids(s));
        if ('error' in out) return { ok: false, error: out.error };
        set({ stash: out.stash, scrip: out.scrip });
        return { ok: true, earned: out.earned };
      },

      applyTrade: (myOffer, theirOffer) => {
        const s = get();
        const problem = validateOffer(s.stash, s.scrip, myOffer, selectEquippedUids(s));
        if (problem) return { ok: false, error: problem };
        const out = applyTradeOffers(s.stash, s.scrip, myOffer, theirOffer);
        if ('error' in out) return { ok: false, error: out.error };
        const camp = withCampaign({ ...s, stash: out.stash }, { type: 'trade' });
        set({
          stash: camp.stash,
          scrip: out.scrip,
          campaign: camp.campaign,
          campaignClaimed: camp.campaignClaimed,
          lastChapters: camp.chapters.length ? camp.chapters : s.lastChapters,
        });
        return { ok: true };
      },

      escrowOffer: (tradeId, offer) => {
        const s = get();
        if (s.tradeEscrow) return { ok: false, error: 'Another trade is still holding items.' };
        const problem = validateOffer(s.stash, s.scrip, offer, selectEquippedUids(s));
        if (problem) return { ok: false, error: problem };
        const out = applyTradeOffers(s.stash, s.scrip, offer, { fromPlayerId: '', items: [], scrip: 0 });
        if ('error' in out) return { ok: false, error: out.error };
        set({ stash: out.stash, scrip: out.scrip, tradeEscrow: { id: tradeId, offer } });
        return { ok: true };
      },
      releaseEscrow: () => {
        const s = get();
        if (!s.tradeEscrow) return;
        const { offer } = s.tradeEscrow;
        set({ stash: addItems(s.stash, offer.items).list, scrip: s.scrip + offer.scrip, tradeEscrow: null });
      },
      settleEscrow: (tradeId, theirOffer) => {
        const s = get();
        if (!s.tradeEscrow || s.tradeEscrow.id !== tradeId) return { ok: false, error: 'Nothing held for this trade.' };
        const empty = { fromPlayerId: '', items: [], scrip: 0 };
        const out = applyTradeOffers(s.stash, s.scrip, empty, theirOffer);
        if ('error' in out) {
          get().releaseEscrow();
          return { ok: false, error: out.error };
        }
        const camp = withCampaign({ ...s, stash: out.stash }, { type: 'trade' });
        set({
          stash: camp.stash,
          scrip: out.scrip,
          tradeEscrow: null,
          campaign: camp.campaign,
          campaignClaimed: camp.campaignClaimed,
          lastChapters: camp.chapters.length ? camp.chapters : s.lastChapters,
        });
        return { ok: true };
      },

      recordCampaign: (event) => {
        const camp = withCampaign(get(), event);
        set({
          stash: camp.stash,
          campaign: camp.campaign,
          campaignClaimed: camp.campaignClaimed,
          lastChapters: camp.chapters.length ? camp.chapters : get().lastChapters,
        });
      },

      clearDebriefFlags: () => set({ lastLevelUps: [], lastChapters: [], lastRaidXp: null }),

      reset: () => set({ ...initial(), prefs: get().prefs }),
    }),
    {
      name: 'larp-raiders-profile',
      storage: createJSONStorage(() => AsyncStorage),
      version: 2,
      // v1 → v2: keep stash/equipped/stats/prefs; add progression defaults.
      migrate: (persisted, version) => {
        const old = (persisted ?? {}) as Partial<ProfileState>;
        if (version < 2) return { ...progressionDefaults(), ...old, prefs: { ...DEFAULT_PREFS, ...(old.prefs ?? {}) } };
        return old;
      },
      // Fill any field a save is missing (e.g. added after this version).
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<ProfileState>;
        // A trade can't survive an app restart: give back anything that was held in escrow.
        if (p.tradeEscrow && p.stash) {
          p.stash = addItems(p.stash, p.tradeEscrow.offer.items).list;
          p.scrip = (p.scrip ?? 0) + p.tradeEscrow.offer.scrip;
          p.tradeEscrow = null;
        }
        return {
          ...current,
          ...p,
          prefs: { ...DEFAULT_PREFS, ...(p.prefs ?? {}) },
          campaign: { ...EMPTY_CAMPAIGN, ...(p.campaign ?? {}) },
        };
      },
    },
  ),
);
