/**
 * Perks: the flat bonuses a player's skills give them. Computed out of raid by
 * progression.ts (perksFor) and carried into the raid on the Loadout so the
 * host simulation stays pure. NO_PERKS = a player with no skills.
 */
export type Perks = {
  damageMult: number; // 1 = normal
  reloadMult: number; // <1 = faster
  magMult: number;
  bossDamageMult: number;
  extraShield: number; // flat max shield
  lastStand: boolean; // survive one knockout per raid at 1 HP
  radarBonus: number; // meters
  backpackBonus: number; // slots
  medMult: number;
  reviveFaster: number; // seconds off the 5 s revive
  luckBonus: number; // added to chest luck
  extractFaster: number; // seconds off extraction
  xpMult: number;
  trapLimit: number; // active traps allowed
  trapDamageMult: number;
  gadgetMult: number; // gadget power/duration
  craftDiscount: number; // 0.1 = 10% fewer materials
  bonusMaterialChance: number; // 0–1
  turret: boolean; // may build/place Sentry Turrets
  turretMult: number;
};

export const NO_PERKS: Perks = {
  damageMult: 1,
  reloadMult: 1,
  magMult: 1,
  bossDamageMult: 1,
  extraShield: 0,
  lastStand: false,
  radarBonus: 0,
  backpackBonus: 0,
  medMult: 1,
  reviveFaster: 0,
  luckBonus: 0,
  extractFaster: 0,
  xpMult: 1,
  trapLimit: 2,
  trapDamageMult: 1,
  gadgetMult: 1,
  craftDiscount: 0,
  bonusMaterialChance: 0,
  turret: false,
  turretMult: 1,
};
