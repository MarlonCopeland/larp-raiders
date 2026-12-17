/** Persistent player profile: name, stash, loadout. Stored only on this device. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { addItems, consumeDef, removeItem } from '../game/inventory';
import { AttachmentSlot, ItemStack, UPGRADE_COSTS, getItem, isAttachment, isWeapon } from '../game/items';
import { RolledItem } from '../game/loot';
import { uid } from '../game/rng';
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
};
export const DEFAULT_PREFS: Settings = { sound: true, volume: 0.9, haptics: true, showWeapon: true };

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
  prefs: Settings;
  setPrefs(p: Partial<Settings>): void;
  setName(name: string): void;
  setTeam(team: Team): void;
  setPracticeMode(on: boolean): void;
  setPracticePos(pos: LatLon | null): void;
  markSafetySeen(): void;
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
    prefs: DEFAULT_PREFS,
  };
};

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

      equip: (itemUid) => {
        const { stash, equipped } = get();
        const item = stash.find((s) => s.uid === itemUid);
        if (!item) return;
        const def = getItem(item.defId);
        if (def.category === 'weapon') set({ equipped: { ...equipped, weapon: itemUid } });
        else if (def.category === 'shield') set({ equipped: { ...equipped, shield: itemUid } });
        else if ((def.category === 'med' || def.category === 'gadget') && !equipped.quick.includes(itemUid)) {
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
        return { weapon, attachments, shield: find(equipped.shield), quick };
      },

      commitQuick: (items) => {
        const { stash, equipped } = get();
        let rest = stash;
        for (const q of items) rest = removeItem(rest, q.uid, q.qty);
        set({ stash: rest, equipped: { ...equipped, quick: [] } });
      },

      bankResult: (result) => {
        const { stash, stats, equipped } = get();
        // Never bank something twice (e.g. a stash item that was in the raid).
        const owned = new Set(stash.map((x) => x.uid));
        const fresh = result.banked.filter((b) => !owned.has(b.uid));
        const merged = addItems(stash, [...result.returnedQuick, ...fresh]).list;
        // Put returned quick items back in their slots (they may have merged into an existing stack).
        const quick = result.returnedQuick
          .map((q) => merged.find((s) => s.uid === q.uid || (s.defId === q.defId && s.rarity === q.rarity))?.uid)
          .filter((u): u is string => !!u)
          .slice(0, QUICK_SLOTS);
        set({
          stash: merged,
          equipped: { ...equipped, quick: Array.from(new Set(quick)) },
          stats: {
            raids: stats.raids + 1,
            extractions: stats.extractions + (result.extracted ? 1 : 0),
            takedowns: stats.takedowns + result.takedowns,
            bestScore: Math.max(stats.bestScore, result.score),
          },
        });
      },

      reset: () => set({ ...initial(), prefs: get().prefs }),
    }),
    {
      name: 'larp-raiders-profile',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
    },
  ),
);
