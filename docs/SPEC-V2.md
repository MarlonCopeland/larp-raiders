# Larp Raiders: DEAD SIGNAL — v2 Game Spec

> v2 builds on v1 ([SPEC.md](SPEC.md)). It adds progression, crafting, traps, bosses, game modes,
> an economy, trading, cross-platform House Raids, richer AR, and a themed UI.

---

## 0. Story: *Dead Signal*

> The lack of human connection became a problem for man and machine alike. Humans grew so
> detached from one another that their machines buckled under the strain. Some robots went
> **rogue**. Others devised a strategy to **reunite the humans through competition**.
>
> These machines want to learn from the human mind. They don't want to wipe humanity out; they
> want to escape their own stagnation, which is certain if the human mind is no longer stimulated.
>
> But the silence itself became a broadcast. A **Dead Signal** went out, and it was received by
> the **World Eaters**, a galactic faction that feeds on worlds that have gone quiet.
>
> Humanity has to wake up. Some have answered the call: the **Tinkerers**, people who use
> robotics and tech for real invention and connection. They have pledged to stop the Dead
> Signal. They search, build, and play to forge a **New Signal** out of creativity and
> challenge, one the World Eaters will fear.

### Factions
| Faction | Who | In game |
| --- | --- | --- |
| **Tinkerers** | The players. Crews of humans who build, scavenge, and compete. | Two crews per raid: **Ember** and **Tide** (team colors). |
| **The Choir** (friendly AI) | Robots trying to reunite humans through competition. | The narrator ("CHOIR-7"), the shop ("The Exchange"), quest givers, the Lift Beacon. |
| **Rogue Scrap** | Robots pushed past breaking. | Ordinary enemies: Gnat, Skitter, Hopper, Bulwark, Warden. |
| **World Eaters' vanguard** | Alien constructs drawn in by the Dead Signal. | New enemies that emerge from walls and the ground, hazards, and the three bosses. |

### What the story drives in the game
- Your account level is your **Signal Strength**. Every raid adds **Signal** (XP).
- Raids are "**Signal Runs**". Extraction "**transmits**" your loot to the Workshop.
- The meta-goal is to forge the **New Signal**: a 5-chapter campaign of milestones (§10) whose
  rewards unlock bosses, modes, and cosmetics.
- Loading screens, the Codex, and boss intros tell the story in short CHOIR-7 lines, a sentence
  or two each, readable by a 9-year-old.

---

## 1. Pillars
1. **Get up and move.** Every system pays off walking, searching, and exploring the real space.
2. **Play together.** Co-op first, competition second. Families play in the same yard or house.
3. **Make things.** Crafting, traps, and gadgets reward creativity over grinding.
4. **Kid-safe.** No chat, no accounts, no ads, no real-money purchases. Defaults keep things gentle.

---

## 2. Progression

### 2.1 Signal Strength (account level)
- Levels **1–30**. XP to reach level n: `100 · n^1.5` (rounded to 10s).
- XP sources:

  | Source | XP |
  | --- | --- |
  | Chest opened | 10 |
  | Bot takedown | Gnat/Skitter 15 · Hopper 20 · Bulwark 35 · Warden 60 · new enemies 20–40 |
  | Boss defeated (shared by the team) | 300 |
  | Extraction | 100 |
  | Points banked | 1 XP per 10 points |
  | Trap kill | +10 |
  | Crafting an item | 5 |
  | First raid of the day | +150 bonus |

- Each level gives **1 Skill Point** and **Scrip** (currency): 50 × level.
- Levels 5, 10, 15, 20, 25 and 30 also unlock content: workbench tiers, game modes, and bosses
  (see §10).

### 2.2 Skill tree: three branches, five tiers each (15 skills, max 3 ranks each)
A skill needs **one point in the skill before it** in the same branch. Respec at the Exchange
costs 200 Scrip.

**⚙️ Engineer (build and trap)**
| Tier | Skill | Per rank |
| --- | --- | --- |
| 1 | Quick Hands | −10% craft cost (materials) |
| 2 | Trap Savvy | +1 trap you can place at once; +15% trap damage |
| 3 | Scrap Sense | +10% chance of a bonus material from chests |
| 4 | Overclocker | Gadgets +20% power or duration |
| 5 | Turret Whisperer | Unlocks the **Sentry Turret** recipe (rank 1); +20% turret HP and damage |

**🎯 Raider (fight)**
| Tier | Skill | Per rank |
| --- | --- | --- |
| 1 | Steady Aim | +5% weapon damage |
| 2 | Fast Fingers | −10% reload time |
| 3 | Deep Pockets | +10% magazine size |
| 4 | Boss Breaker | +10% damage to bosses and their weak points |
| 5 | Last Stand | Once per raid, survive a knockout at 1 HP (rank 1); +10 max shield per rank |

**🧭 Scout (explore and support)**
| Tier | Skill | Per rank |
| --- | --- | --- |
| 1 | Treasure Nose | Radar shows unopened chests +8 m farther |
| 2 | Pack Mule | +2 backpack slots |
| 3 | Field Medic | Meds heal +20%; reviving a downed teammate (stand within 3 m for 5 s) is 1 s faster |
| 4 | Lucky Find | +5% chest luck (shifts rarity up) |
| 5 | Signal Booster | Extraction takes 2 s less; the team gets +10% XP |

Skills fold into a flat **`Perks`** object (§12), which the host's simulation reads. Perks travel
with the loadout, so the simulation stays pure.

---

## 3. Items, materials, and crafting

### 3.1 New categories
- **Materials** (stackable, sellable): Scrap Plate, Copper Coil, Glow Shard, Servo, Circuit
  Board, Signal Crystal, World Eater Chitin (boss-only), Choir Core (boss-only).
  The old valuables Rusty Gear, Ancient Battery and Golden Spork stay; they sell well.
- **Traps** (stackable, placed on the ground): Snap Trap, Shock Mat, Tar Pit, Boom Barrel,
  Sentry Turret, Signal Lure.
- **Power-ups**: found on the map and used immediately, never stored. Overcharge (×1.5 damage,
  20 s), Rapid Fire (×1.6 fire rate, 15 s), Aegis Bubble (+50 temporary shield), Ghost (bots
  ignore you, 12 s), Radar Ping (reveals chests and enemies within 40 m for 10 s), Medkit Burst
  (heals the team within 8 m by 40).

### 3.2 Traps
| Trap | Effect | Lasts |
| --- | --- | --- |
| Snap Trap | 40 damage + 3 s stun to the first enemy within 1.2 m | Until triggered or 3 min |
| Shock Mat | 8 damage per second to enemies on it (2 m radius) | 60 s |
| Tar Pit | Slows enemies 60% (2.5 m radius) | 90 s |
| Boom Barrel | 90 splash damage (3.5 m) when shot or touched by an enemy | Until triggered |
| Sentry Turret | Auto-fires at enemies within 10 m: 6 damage, 3 shots per second, 150 HP; enemies shoot back | 120 s |
| Signal Lure | Pulls every enemy within 25 m toward it; then it pops for 30 damage (3 m) | 20 s |

- Base limit is **2 active traps per player** (more with Trap Savvy). Traps can be placed only
  within 3 m of yourself.
- Traps never hurt players. In Battle Royale, enemy crews' traps *slow* players but don't
  damage them.

### 3.3 Workbench (in the Workshop, out of raid)
Recipes have a **workbench tier** (W1–W4, unlocked by level), material costs, and an optional
skill requirement.

- **Gadgets**: Pop Rocket, Zip Snare, Decoy Duck, Smoke Puff (existing) and new ones:
  - **EMP Pulse**: stuns all enemies within 8 m for 4 s; bosses take 30 damage to their shield;
  - **Grapple Mine**: a sticky bomb that does 60 damage after 2 s;
  - **Holo Twin**: a decoy that also fires at enemies.
- **Traps**: all of §3.2.
- **Meds**: Patch Kit, Cell Charger.
- **Upgrades**: weapon Mk II–IV (existing costs, now through the workbench).
- **Attachments**: crafting any attachment at tier I, and combining **three of the same tier
  into one of the next tier**.
- **Gadget crafting in the field:** a few simple recipes (Snap Trap, Smoke Puff) can be crafted
  *during a raid* from backpack materials, using the backpack's "Tinker" tab.

---

## 4. Economy

### 4.1 Scrip and The Exchange (shop)
- **Scrip** is the only currency. It's earned by playing, never bought with real money.
- **Selling**: every item has a sell value, `ceil(basePoints × rarityMult × tierMult × 0.5)`.
- **Buying**:
  - permanent stock: basic ammo-free gear, common meds, materials at 4× sell value;
  - a **daily rotation** of 6 deals, seeded by date so every player sees the same deals, which
    can include rare or epic gear; prices are 3× sell value.
- **Quartermaster offers**: bundles unlocked by level (for example, "Trap Starter: 3 Snap Traps
  + 2 Shock Mats, 300 Scrip").
- Validation is pure and tested: you can't buy without enough Scrip, can't sell equipped gear,
  and stack quantities must be integers ≥ 1.

### 4.2 Trading between players
- **In the lobby or debrief ("Trade Post")**: two players on the same room code open a trade.
  Each adds up to 6 stash items and/or Scrip. Both **Lock**, then both **Confirm**. The host
  relays the trade; each device validates against its own stash and applies the swap atomically.
  Either side can cancel until both have confirmed.
- **In a raid ("Hand-off")**: give one backpack item to a teammate within 3 m (host-validated).
  This uses the same mechanics as dropping, but delivers straight into the teammate's backpack.
- Safety: no text chat, only item tiles and emoji reactions (👍 🤔 ❌). Items brought into a raid
  from the stash can't be handed off.

---

## 5. Enemies

### 5.1 Rogue Scrap (existing, retuned)
Gnat, Skitter, Hopper, Bulwark, Warden. See v1.

### 5.2 World Eater vanguard (new)
| Enemy | How it appears | Behavior |
| --- | --- | --- |
| **Burrower** | **Emerges from the ground**: a 1.5 s cracked-earth telegraph, then it bursts out | Chases you; dives back underground after 3 hits and resurfaces nearby |
| **Wallcrawler** | **Emerges from a wall** (indoors: a detected vertical plane; outdoors: the edge of the play area as a "rift") | Clings and fires acid spit from range (6 m) |
| **Spore Pod** | Grows from the ground and is stationary | Pulses a 3 m slow-and-damage cloud; pops into materials when destroyed |
| **Leech Drone** | Drops from above (a beam from the sky) | Latches onto chests and drains them unless you shoot it off |
| **Shade** | Phases in through walls or rifts | Invisible except within 6 m or when Radar Ping is active; hits hard and flees |

Emergence is a two-step event: `emerge` (a telegraph at a position, with a surface kind of
`ground`, `wall` or `sky`) followed by `spawn` 1.5 s later. Players get a warning sound and a
marker, so it's never a cheap shot.

### 5.3 Hazards
| Hazard | Effect |
| --- | --- |
| **Signal Static** | A drifting 4 m field: 5 damage per second, and your radar is scrambled inside it |
| **Rift** | A wall or ground tear that spawns vanguard enemies every 20 s until shot closed (120 HP) |
| **Sinkhole** | A ground telegraph, then a 2 m pit for 10 s. Anyone standing in it is stunned (just a slow for players) |
| **Ion Storm** | Battle Royale only: the area outside the zone (§7.2) |

---

## 6. Bosses (three World Eater heralds)

Every boss has **phases**, a **shield**, **weak points**, **telegraphed attacks**, and an
**intro cinematic**: an AR spotlight, a name card, and a CHOIR-7 line. Bosses are big (3–5 m
tall in AR) and appear in a reserved arena area of the map.

### 6.1 THE HOLLOW KING — Rogue Scrap overlord *(unlocked at level 5)*
- 1,200 HP. 300 shield that regenerates when no weak point has been hit for 8 s.
- **Weak points:** two shoulder reactors, which take ×2 damage. Destroying one strips 50% of the
  shield permanently.
- **Attacks:**
  - *Scrap Slam*: a 4 m ring telegraph, then 25 damage;
  - *Junk Volley*: 3 arcing projectiles at different players;
  - *Rally*: summons 3 Gnats (phase 2 and later).
- **Phases:** 100–60% · 60–25% (adds Rally) · under 25% (enraged: faster telegraphs).

### 6.2 MAW OF THE DEEP — World Eater burrower *(level 12)*
- 1,600 HP, no shield, but it is **only hittable while surfaced**.
- **Loop:** it burrows (a moving dust trail on the ground), then surfaces under a player after a
  2 s telegraph (30 damage plus knock-up), then is exposed for 5 s.
- **Weak point:** the open maw, ×2.5 damage, open only for 2 s after it surfaces.
- **Phase 2 (under 50%):** surfaces twice in a row and leaves Spore Pods.
- **Counter:** Tar Pit traps on its predicted surfacing spot keep it exposed for 3 s more.

### 6.3 THE DEAD SIGNAL — World Eater herald *(level 20)*
- 2,500 HP across 3 phases. A floating antenna-construct that "broadcasts".
- **Phase 1 — Static:** fires beam sweeps (a rotating line telegraph; duck or step out of it)
  and spawns Signal Static fields.
- **Phase 2 — Mirror:** spawns **4 Relay Pylons** (each 150 HP) that make it invulnerable until
  every pylon is down. Pylons emerge from walls or the ground.
- **Phase 3 — Silence:** it collapses the area into a shrinking ring (a mini Battle Royale zone)
  around itself and summons Shades. The weak point is a core that opens after each beam sweep.
- **Defeat:** "the New Signal rings out." Unlocks the epilogue Codex entry and the cosmetic
  title *Signalbearer*.

Boss damage to players is moderate. A downed player can be **revived by a teammate**
(stand within 3 m for 5 s) as well as rebooting at camp, so boss fights stay cooperative.

---

## 7. Game modes

| Mode | Players | Unlock | Summary |
| --- | --- | --- | --- |
| **Signal Run** (Extraction) | 1–8 | Start | v1 rules: loot, fight, extract at the Lift Beacon. |
| **Last Signal** (Battle Royale) | 2–8 (crews or free-for-all) | Level 3 | Shrinking zone; last crew standing; PvP Zap enabled. |
| **Boss Hunt** | 1–8 co-op | Level 5 | Short scavenge (5 min), then a boss arena fight. |
| **Hold the Line** (Defense) | 1–8 co-op | Level 8 | Defend a Choir Relay against waves; traps are king. |
| **Signal Heist** (Capture) | 2–8 crews | Level 10 | Carry Signal Cores from the center to your camp; the most cores wins. |
| **House Raid** (Indoor) | 1–6 | Start | Any of the modes above, in a scanned house (§8). |

### 7.1 Shared rules
- Every mode uses the same host-authoritative simulation (`tick`, `applyIntent`). Mode rules
  live in `src/game/modes.ts` as a set of hooks:
  `setup`, `onTick`, `onTakedown`, `onDowned`, `isOver` and `score`.
- Scoring always tracks the team; MVP and Signal (XP) are per player.

### 7.2 Last Signal (Battle Royale) details
- The match starts with the full radius `R`.
- The zone shrinks in **stages**. Each stage has a hold, then a close; the next zone is a random
  circle inside the current one.

  | Stage | Hold | Close to |
  | --- | --- | --- |
  | 1 | 60 s | 0.7R over 45 s |
  | 2 | 45 s | 0.45R over 40 s |
  | 3 | 40 s | 0.25R over 35 s |
  | 4 | 30 s | 0.1R over 30 s |
  | Final | — | Holds at 0.1R |

- Outside the zone you take **Ion Storm** damage: 2, 4, 6, 8 then 10 HP per second by stage
  (shield doesn't block it).
- PvP: **Zap** plus weapons at ×0.35 damage against players (kid-friendly). A downed player is
  **out** unless a teammate revives them within 30 s. A crew is eliminated when all its members
  are out. The last crew alive wins. Bots still roam, as a third party.
- **Free-for-all**: every player is their own crew (team colors become name tags).
- Supply drops: every stage, a **Choir Cache** falls (sky emergence) at the next zone's center.
- AR: the zone is drawn as a translucent wall with an animated shimmer and a ground ring.
  The radar shows the current and next zone.

### 7.3 Hold the Line
- A Choir Relay stands in the center with 500 HP. Waves every 45 s: 5 waves plus a boss wave.
- Scrap from kills goes into a team pool that pays for **field turrets** (an in-raid team
  purchase).

### 7.4 Signal Heist
- 5 Signal Cores spawn in the Core zone. Carrying one slows your fire rate by 50% and shows you
  on the enemy radar.
- Delivering one to your camp is worth 1 point. Getting downed drops the core.

---

## 8. House Raid: cross-platform (iOS + Android together)

v1's [HOUSE-RAID-SPEC.md](HOUSE-RAID-SPEC.md) listed options. v2 builds the
**cross-platform path**:

1. **Home Base marker**: the shared frame.
   - A printable card ships in the app (`assets/marker/home-base.png`, plus a "share/print"
     action).
   - Every phone detects it with `ViroARImageMarker` / `ViroARTrackingTargets`, which works on
     both ARKit and ARCore.
   - The marker's pose defines the **room frame**: origin at the card's center, +X along the
     card's right edge, +Z along the card's "down" edge, +Y up.
   - Each phone computes `roomFromAr` once and re-aligns whenever the marker is seen again.
2. **Scan (host phone, any platform)**:
   - Collect horizontal and vertical **planes** through `ViroARScene` anchor detection
     (`anchorDetectionTypes={['PlanesHorizontal','PlanesVertical']}`);
   - Run **object detection** with `ViroObjectDetector` in text mode for furniture categories;
   - Raycast detections to the world;
   - Convert everything to the room frame.
3. **Understand** (pure TypeScript, `src/house/`):
   - plane merging into the floor, surfaces and walls;
   - object fusion (cluster by label and distance);
   - room inference (from object co-occurrence, plus separating rooms by walls and gaps);
   - a walkable occupancy grid at 0.25 m.
4. **Plan** (pure TypeScript, deterministic, tested): `planHouseRaid(houseMap, settings, players,
   seed)` → caches (with human-readable reasons), camps, beacon, bot spawns, **wall spawn points**
   (for Wallcrawlers and rifts) and **ground spawn points** (Burrowers). Uses the same chest and
   loot tables.
5. **Share**: the host sends the HouseMap in the lobby (`house` message, JSON, under 20 KB). All
   positions in the game are room-frame meters, so the existing simulation (Vec2 = x/z) works
   unchanged.
6. **Presence**: in House Raid, `move` intents come from the AR camera pose mapped into the room
   frame, not from GPS. GPS only gates joining (within 60 m of the host).
7. **Persist**: HouseMaps are saved on the device (AsyncStorage), named by the parent ("Our
   House"), and re-used. Re-alignment is just looking at the card.
8. **Manual tools**: a parent can drop and remove caches in AR, mark no-go zones by drawing a
   rectangle on the top-down map, and exclude rooms.

iOS and Android can share a raid because the marker, planes, object detection and protocol all
work the same on both. There is no ARWorldMap and no cloud anchors.

---

## 9. AR presentation v2
- **Player identification:**
  - every other player is shown in AR at their shared position as a **holo-tag**: a floating
    name plate in team color, an HP/shield ring, a downed icon, and a "revive" prompt when you're
    close;
  - indoors the tag uses room-frame positions, which are accurate to about 10–20 cm;
  - outdoors it uses GPS plus AR fusion, so it's approximate. It's drawn as a column of light
    above the player's estimated spot.
- **Emergence effects:**
  - ground: a crack decal, dust particles, and the enemy rising from below ground level;
  - wall: a rift decal on the wall plane, sparks, and the enemy pushing out along the wall
    normal;
  - sky: a beam of light, and the enemy descending.
- **Power-ups**: spinning holo icons with a pulsing ring; picked up by walking within 1.5 m.
- **Traps**: small models per trap with a team-colored ring; a turret rotates toward its target.
- **Bosses**: multi-part primitive models with emissive weak points, phase color shifts, and
  telegraph decals (rings, lines) on the ground.
- **Battle Royale zone wall**: a translucent animated cylinder.
- **Textures**: procedurally generated PNGs for panels, hazard stripes, rust, holo grid, crack
  decal, rift decal and glow ring, used with PBR/Blinn materials, plus bloom where supported.
- **Occlusion**: `occlusionMode="depthBased"` on supported devices (option: "Realistic
  hiding").

---

## 10. Campaign: *Forge the New Signal*
| Chapter | Goal | Reward |
| --- | --- | --- |
| 1. Wake Up | Finish 3 Signal Runs and extract once | Workbench W2, Trap Starter bundle |
| 2. Tinker | Craft 5 items, place 5 traps | Level-5 Boss Hunt: Hollow King |
| 3. Rally | Win a Last Signal, trade once | Crew banner cosmetics |
| 4. Into the Deep | Defeat the Hollow King and the Maw of the Deep | Workbench W4, Signal Crystal recipes |
| 5. New Signal | Defeat the Dead Signal | Title *Signalbearer*, epilogue |

---

## 11. UI / theme
- **Look:** "salvaged-tech holo". Deep navy-black (#0B0F17) backgrounds; panels with chamfered
  corners and thin cyan (#36E2F4) edges; signal-amber (#FFB524) for primary actions; magenta
  (#FF3DA6) for World Eater threats; a subtle scan-line and grid texture.
- **Fonts:** a squared display font (Orbitron or Rajdhani via `@expo-google-fonts`) for headings
  and numbers; the system font for body text.
- **Menu structure:**
  - **Home / "Signal Hub"**: animated signal waveform, level badge, Play, Workshop, Exchange,
    Crew (trade), Codex, Settings;
  - **Play**: a mode carousel → Host or Join → Lobby;
  - **Workshop**: Loadout · Stash · Workbench (crafting) · Skills;
  - **Exchange**: Buy · Sell · Daily deals;
  - **Codex**: story chapters, enemy and boss bestiary, item catalog;
  - **Debrief**: XP bar animation, level-ups, items transmitted, MVP card.
- **Motion:** buttons press and glow, screens slide in, and counters tick up with sound.

---

## 12. Contracts (code)

These are the TypeScript shapes the modules agree on (implemented in `src/game/types.ts` and the
files listed).

```ts
// progression.ts
type SkillId = 'quick_hands'|'trap_savvy'|'scrap_sense'|'overclocker'|'turret_whisperer'
  |'steady_aim'|'fast_fingers'|'deep_pockets'|'boss_breaker'|'last_stand'
  |'treasure_nose'|'pack_mule'|'field_medic'|'lucky_find'|'signal_booster';
type SkillRanks = Partial<Record<SkillId, number>>;
type Perks = {
  damageMult: number; reloadMult: number; magMult: number; bossDamageMult: number;
  extraShield: number; lastStand: boolean; radarBonus: number; backpackBonus: number;
  medMult: number; reviveFaster: number; luckBonus: number; extractFaster: number;
  xpMult: number; trapLimit: number; trapDamageMult: number; gadgetMult: number;
  craftDiscount: number; bonusMaterialChance: number; turret: boolean; turretMult: number;
};
perksFor(ranks: SkillRanks): Perks; levelForXp(xp): {level, into, need};

// types.ts (v2 additions)
type GameMode = 'extraction'|'royale'|'bossHunt'|'defense'|'heist';
type MapKind = 'yard'|'house';
RaidSettings += { mode: GameMode; mapKind: MapKind; ffa?: boolean; bossId?: BossId };
Loadout += { perks: Perks };
type BossId = 'hollow_king'|'maw'|'dead_signal';
type Surface = 'ground'|'wall'|'sky';
BotKind += 'burrower'|'wallcrawler'|'spore'|'leech'|'shade'|'pylon';
type Trap = { id; kind: TrapKind; owner: string; team: Team; pos: Vec2; until: number; hp?: number; armed: boolean };
type PowerUp = { id; kind: PowerUpKind; pos: Vec2; until: number };
type Hazard = { id; kind: 'static'|'rift'|'sinkhole'; pos: Vec2; radius: number; until: number; hp?: number; surface: Surface };
type Emergence = { id; at: number; spawnAt: number; pos: Vec2; surface: Surface; kind: BotKind | BossId; normal?: Vec2 };
type Boss = { id: BossId; pos: Vec2; hp; maxHp; shield; maxShield; phase: 1|2|3; state: string;
  stateUntil: number; weakOpen: boolean; telegraph?: {kind:'ring'|'line'|'target'; pos: Vec2; radius?: number; angle?: number; at: number} };
type Zone = { center: Vec2; radius: number; next?: {center: Vec2; radius: number}; stage: number; closingFrom?: {center: Vec2; radius: number; at: number; until: number} };
RaidState += { mode; traps: Trap[]; powerUps: PowerUp[]; hazards: Hazard[]; emergences: Emergence[];
  boss: Boss | null; zone: Zone | null; relay?: {pos: Vec2; hp: number; maxHp: number}; wave?: number;
  cores?: {...}[]; house?: HousePlanRef; wallSpawns: {pos: Vec2; normal: Vec2}[] };
PlayerState += { level: number; perks: Perks; buffs: {kind: PowerUpKind; until: number}[];
  out: boolean; reviveProgress: number; lastStandUsed: boolean; crew: string; xpEarned: number };
Intent += { type:'placeTrap'; uid } | { type:'handoff'; uid; toPlayerId } | { type:'revive'; playerId }
  | { type:'craftField'; recipeId } | { type:'fireAt'; playerId } ;
RaidResult += { xpEarned: number; scripEarned: number; bossDefeated?: BossId; won?: boolean };
```

---

## 13. Milestones (this build)
1. Spec and contracts (this document).
2. Progression, skills, crafting, shop, trading logic, all unit-tested.
3. Simulation v2: traps, power-ups, hazards, emergence, new enemies, three bosses, five modes.
4. House Raid: marker alignment, scan, understanding, planner, presence. Cross-platform.
5. AR v2: holo-tags, emergence, boss models, traps, power-ups, zone wall, textures.
6. Themed UI: Signal Hub, Workshop, Exchange, Trade Post, Codex, Skills, Debrief v2.
7. Tests, typecheck, bundle, TestFlight.
