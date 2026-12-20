import type { LatLon, Vec2 } from './geo';
import type { ItemStack, Rarity, TrapKind } from './items';
import type { ChestKind, RolledItem } from './loot';
import type { ExternalLayout } from './layout';
import type { Perks } from './perks';

export type Team = 'ember' | 'tide';
export const TEAM_INFO: Record<Team, { label: string; color: string; emoji: string }> = {
  ember: { label: 'Team Ember', color: '#FF7A2F', emoji: '🔥' },
  tide: { label: 'Team Tide', color: '#20C7C7', emoji: '🌊' },
};

export type Difficulty = 'chill' | 'normal' | 'spicy';
export const DIFFICULTY_MULT: Record<Difficulty, number> = { chill: 0.6, normal: 1, spicy: 1.4 };

export type GameMode = 'extraction' | 'royale' | 'bossHunt' | 'defense' | 'heist';
export type MapKind = 'yard' | 'house';
export type BossId = 'hollow_king' | 'maw' | 'dead_signal';
/** Where something emerges from. */
export type Surface = 'ground' | 'wall' | 'sky';

export type RaidSettings = {
  radius: number; // meters, 10–150
  durationSec: number;
  pvp: boolean;
  difficulty: Difficulty;
  mode: GameMode;
  mapKind: MapKind;
  /** Battle Royale: every player is their own crew. */
  ffa?: boolean;
  /** Boss Hunt / Hold the Line boss wave. */
  bossId?: BossId;
};

export const DEFAULT_SETTINGS: RaidSettings = {
  radius: 25,
  durationSec: 15 * 60,
  pvp: false,
  difficulty: 'normal',
  mode: 'extraction',
  mapKind: 'yard',
};
export const RADIUS_OPTIONS = [15, 25, 40, 60, 100, 150];
export const DURATION_OPTIONS = [10 * 60, 15 * 60, 20 * 60];

/** What a player brings into the raid. Items are copies of stash stacks. */
export type Loadout = {
  weapon: ItemStack | null;
  attachments: ItemStack[];
  shield: ItemStack | null;
  quick: ItemStack[]; // up to 4
  /** Skill bonuses (progression.ts perksFor). Missing = NO_PERKS. */
  perks?: Perks;
};

/** Power-ups: used on pickup, never stored. */
export type PowerUpKind = 'overcharge' | 'rapid' | 'aegis' | 'ghost' | 'ping' | 'medkit';
/** Timed effects on a player. 'slowed' comes from enemy traps, sinkholes and spore clouds. */
export type BuffKind = PowerUpKind | 'slowed';
export type Buff = { kind: BuffKind; until: number };

export type PlayerState = {
  id: string;
  name: string;
  team: Team;
  pos: Vec2;
  heading: number; // compass degrees
  hp: number;
  shield: number;
  maxShield: number;
  downed: boolean;
  extracted: boolean;
  extractProgress: number; // seconds standing at the beacon
  loadout: Loadout;
  backpack: ItemStack[];
  ammo: number;
  reloadUntil: number;
  lastShotAt: number;
  smokeUntil: number;
  score: number;
  takedowns: number;
  lastSeenAt: number;
  /** uids of the gear this player brought from their stash (never dropped, never re-banked). */
  brought: string[];
  /** Brought gear swapped out mid-raid. Safe from drops; it never left the stash. */
  stowed: ItemStack[];
  // ---- v2 ----
  level: number;
  /** Campaign cosmetics shown to others: 'banner' (Ch3), 'signalbearer' (Ch5). */
  badges?: string[];
  perks: Perks;
  buffs: Buff[];
  /** Battle Royale: eliminated (downed and not revived in time). */
  out: boolean;
  /** Host time the player went down (0 = not downed). */
  downedAt: number;
  /** Seconds of teammate revive accumulated while downed. */
  reviveProgress: number;
  lastStandUsed: boolean;
  /** Who you win with: team name, or your own id in free-for-all. */
  crew: string;
  /** Signal (XP) earned live; raidResults adds banked points and multipliers. */
  xpEarned: number;
  chestsOpened: number;
  takedownsByKind: Partial<Record<BotKind, number>>;
  trapKills: number;
  trapsPlaced: number;
  /** Heist: the Signal Core this player is carrying. */
  carryingCore?: string;
};

export type Chest = {
  id: string;
  kind: ChestKind;
  pos: Vec2;
  zone: number; // 0 outskirts, 1 midlands, 2 core
  items: RolledItem[];
  rarity: Rarity;
  opened: boolean;
  openedBy?: string;
  locked?: boolean;
  expiresAt?: number;
};

export type BotKind =
  | 'gnat'
  | 'skitter'
  | 'hopper'
  | 'bulwark'
  | 'warden'
  // World Eater vanguard
  | 'burrower'
  | 'wallcrawler'
  | 'spore'
  | 'leech'
  | 'shade'
  | 'pylon';
export type BotMode =
  | 'wander'
  | 'seekChest'
  | 'chase'
  | 'attack'
  | 'stunned'
  | 'decoyed'
  | 'burrowed'
  | 'latched'
  | 'flee'
  | 'siege';

export type Bot = {
  id: string;
  kind: BotKind;
  pos: Vec2;
  home: Vec2;
  hp: number;
  maxHp: number;
  mode: BotMode;
  targetId?: string;
  goal?: Vec2;
  carried: RolledItem[];
  stunnedUntil: number;
  /** Host time of this bot's next shot (bots fire in discrete volleys). */
  nextAttackAt: number;
  // ---- v2 (all optional so old snapshots still parse) ----
  /** Burrower: hits taken since it last surfaced. */
  hitsTaken?: number;
  /** Burrower: underground (untargetable) until this time. */
  burrowedUntil?: number;
  /** Leech: drains the chest it's latched to at this time. */
  latchUntil?: number;
  /** Shade: running away until this time. */
  fleeUntil?: number;
  /** Shade: invisible to players (none within 6 m and no Radar Ping). */
  hidden?: boolean;
  /** Spawned by a boss (pylons, rally gnats, pods). */
  bossAdd?: boolean;
  /** Hold the Line: part of a wave. */
  wave?: number;
};

/** A decoy pulls bots within `range` (default 20 m). Lures and Holo Twins are decoys too. */
export type Decoy = { id: string; pos: Vec2; until: number; range?: number };

// ---- v2 world objects ----

export type { TrapKind };
/** Placed things: traps plus the Grapple Mine and Holo Twin gadgets. */
export type PlacedKind = TrapKind | 'mine' | 'holo';
export type Trap = {
  id: string;
  kind: PlacedKind;
  defId: string;
  owner: string;
  team: Team;
  crew: string;
  pos: Vec2;
  placedAt: number;
  until: number;
  hp?: number;
  maxHp?: number;
  armed: boolean;
  /** Turret / holo: current target and next shot time. */
  targetId?: string;
  nextShotAt?: number;
  /** Shock mat: next damage pulse. */
  nextPulseAt?: number;
  /** Bought from the team scrap pool in Hold the Line; doesn't count toward anyone's trap limit. */
  field?: boolean;
  /** Gadgets (mine/holo): damage after Overclocker, and blast radius. */
  power?: number;
  radius?: number;
};

export type PowerUp = { id: string; kind: PowerUpKind; pos: Vec2; until: number };

export type HazardKind = 'static' | 'rift' | 'sinkhole';
export type Hazard = {
  id: string;
  kind: HazardKind;
  pos: Vec2;
  radius: number;
  until: number;
  surface: Surface;
  /** Rift: shootable. */
  hp?: number;
  maxHp?: number;
  /** Wall rift: points into the room. */
  normal?: Vec2;
  /** Static: drift velocity m/s. */
  vel?: Vec2;
  /** Sinkhole: telegraph until this time, then it opens. */
  activeAt?: number;
  /** Rift: next enemy spawn. */
  nextSpawnAt?: number;
  /** Damage/slow pulse timer. */
  nextPulseAt?: number;
};

/** Two-step spawn: `emerge` telegraph now, `spawn` at spawnAt. 'cache' = a Choir supply drop. */
export type EmergeKind = BotKind | BossId | 'cache';
export type Emergence = {
  id: string;
  at: number;
  spawnAt: number;
  pos: Vec2;
  surface: Surface;
  kind: EmergeKind;
  normal?: Vec2;
  /** Re-surfacing burrower: the existing bot id. */
  botId?: string;
  bossAdd?: boolean;
  wave?: number;
};

export type TelegraphKind = 'ring' | 'line' | 'target';
export type Telegraph = {
  kind: TelegraphKind;
  /** Ring/target center, or line origin. */
  pos: Vec2;
  radius?: number;
  /** Line: compass degrees, length and width in meters. */
  angle?: number;
  length?: number;
  width?: number;
  /** Line: the beam sweeps this many degrees, centered on `angle` (Dead Signal phase 2+). */
  sweep?: number;
  /** Extra targets (Junk Volley). */
  targets?: Vec2[];
  /** Host time the attack lands. */
  at: number;
};

export type BossAttack = 'slam' | 'volley' | 'rally' | 'burrow' | 'surface' | 'beam' | 'static' | 'pylons' | 'shades' | 'spores';
export type Boss = {
  id: BossId;
  name: string;
  pos: Vec2;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  phase: 1 | 2 | 3;
  /** State machine: intro → idle → telegraph → recover …; Maw: burrowed / telegraph / exposed. */
  state: string;
  stateUntil: number;
  attack?: BossAttack;
  weakOpen: boolean;
  weakUntil?: number;
  telegraph?: Telegraph;
  /** Can't be damaged (intro, burrowed, pylons up). */
  invulnerable: boolean;
  /** Hollow King: shoulder reactor HP (0 = destroyed). */
  reactors?: number[];
  lastWeakHitAt: number;
  /** Maw: surfacings left in this burst. */
  surfacesLeft?: number;
  /** Dead Signal phase 3: the collapsing ring around it. */
  ring?: { center: Vec2; radius: number; minRadius: number; nextPulseAt: number };
  nextAddsAt?: number;
  /** Total damage taken per player (for MVP). */
  damageBy: Record<string, number>;
};

export type ZoneCircle = { center: Vec2; radius: number };
export type Zone = {
  center: Vec2;
  radius: number;
  next?: ZoneCircle;
  /** 1–4 while stages run; 5 = final. */
  stage: number;
  /** 'hold' waits until stageUntil, 'closing' moves toward next until stageUntil. */
  status: 'hold' | 'closing' | 'final';
  stageUntil: number;
  closingFrom?: ZoneCircle & { at: number; until: number };
  /** Ion Storm damage per second outside the zone (ignores shield). */
  dps: number;
  nextPulseAt: number;
};

export type Relay = { pos: Vec2; hp: number; maxHp: number };
export type SignalCore = { id: string; pos: Vec2; carrier?: string; scoredBy?: string };

export type GameEventKind =
  | 'loot'
  | 'takedown'
  | 'downed'
  | 'reboot'
  | 'extract'
  | 'beacon'
  | 'zap'
  | 'botLoot'
  | 'info'
  | 'item'
  | 'locked'
  | 'drop'
  | 'equip'
  // Effect-only events (no toast): drive sounds, tracers, and hit effects.
  | 'start'
  | 'shot'
  | 'reload'
  | 'botShot'
  | 'botAlert'
  // ---- v2 ----
  | 'trapPlaced'
  | 'trapTriggered'
  | 'powerSpawn'
  | 'powerUp'
  | 'hazard'
  | 'emerge'
  | 'spawn'
  | 'bossIntro'
  | 'bossPhase'
  | 'bossAttack'
  | 'bossHit'
  | 'bossDown'
  | 'zoneStage'
  | 'zoneDamage'
  | 'revive'
  | 'handoff'
  | 'out'
  | 'wave'
  | 'coreTaken'
  | 'coreScored'
  | 'coreDropped'
  | 'relayHit'
  | 'playerHit'
  | 'win'
  | 'crafted';

export type TargetKind = 'bot' | 'boss' | 'hazard' | 'trap' | 'player' | 'relay';

/**
 * One thing hit by a shot or blast. `botId` is the id of whatever was hit
 * (bot id, 'boss', hazard/trap id or player id); `targetKind` says which.
 */
export type HitInfo = {
  botId: string;
  pos: Vec2;
  amount: number;
  killed: boolean;
  targetKind?: TargetKind;
  /** Boss weak point / reactor hit. */
  weak?: boolean;
  /** Amount a boss or player shield soaked. */
  shield?: number;
  /** Boss was immune (burrowed, pylons up, intro). */
  immune?: boolean;
};

export type GameEvent = {
  seq: number;
  at: number;
  kind: GameEventKind;
  /** Toast text. Empty for effect-only events. */
  text: string;
  playerId?: string;
  items?: RolledItem[];
  /** Weapon/item def id ('fists' for bare hands). */
  defId?: string;
  botId?: string;
  botKind?: BotKind;
  from?: Vec2;
  to?: Vec2;
  hits?: HitInfo[];
  amount?: number;
  /** For botShot: how much the shield soaked, and whether it broke. */
  shieldHit?: number;
  shieldBroke?: boolean;
  /** For gadgets: which effect fired. */
  effect?: string;
  suppressed?: boolean;
  // ---- v2 payloads ----
  /** Id of the trap / power-up / hazard / emergence / core this is about. */
  id?: string;
  targetId?: string;
  targetKind?: TargetKind;
  trapKind?: PlacedKind;
  powerUpKind?: PowerUpKind;
  hazardKind?: HazardKind;
  /** emerge/spawn: what is coming out, from where, and when. */
  emergeKind?: EmergeKind;
  surface?: Surface;
  normal?: Vec2;
  /** Host time something lands/opens/expires (emerge → spawnAt, telegraphs → hit time). */
  untilAt?: number;
  radius?: number;
  bossId?: BossId;
  phase?: number;
  attack?: BossAttack;
  telegraph?: Telegraph;
  weak?: boolean;
  /** Free-form sub-stage: 'start' | 'done' | 'open' | 'pop' | 'shot' | 'lastStand' | 'immune' … */
  stage?: string | number;
  wave?: number;
  team?: Team;
  crew?: string;
  /** Event applies to several players (medkit burst, boss slam). */
  playerIds?: string[];
};

export type RaidPhase = 'lobby' | 'live' | 'ended';

export type RaidState = {
  code: string;
  hostId: string;
  seed: number;
  rngState: number;
  center: LatLon;
  settings: RaidSettings;
  phase: RaidPhase;
  clock: number; // host time of the last update (ms)
  lastTickAt: number; // host time of the last simulation tick (ms)
  threat: number;
  mapName: string;
  startedAt: number;
  endsAt: number;
  beaconRevealAt: number;
  beacon: Vec2;
  camps: Record<Team, Vec2>;
  chests: Chest[];
  bots: Bot[];
  targetBotCount: number;
  nextBotSpawnAt: number;
  decoys: Decoy[];
  players: Record<string, PlayerState>;
  events: GameEvent[];
  eventSeq: number;
  // ---- v2 ----
  mode: GameMode;
  traps: Trap[];
  powerUps: PowerUp[];
  hazards: Hazard[];
  emergences: Emergence[];
  boss: Boss | null;
  /** Battle Royale ion-storm zone. */
  zone: Zone | null;
  /** Hold the Line: the Choir Relay. */
  relay?: Relay;
  /** Hold the Line: scrap the crew earned from takedowns, spent on field turrets. */
  teamScrap?: number;
  /** Hold the Line: current wave (0 = none yet) and when the next starts. */
  wave?: number;
  nextWaveAt?: number;
  /** Signal Heist cores. */
  cores?: SignalCore[];
  /** Per-crew mode score (heist cores, etc.). */
  crewScores: Record<string, number>;
  /** House Raid layout (room-frame meters). */
  layout?: ExternalLayout;
  wallSpawns: { pos: Vec2; normal: Vec2 }[];
  groundSpawns: Vec2[];
  arena: ZoneCircle;
  nextPowerUpAt: number;
  nextHazardAt: number;
  nextEmergeAt: number;
  /** Boss Hunt: when the boss arrives. */
  bossSpawnAt?: number;
  bossDefeated?: BossId;
  /** Winning crew (team or player id); 'team' for co-op wins; null = nobody / not over. */
  winner?: string | null;
};

export type Intent =
  | { type: 'join'; name: string; team: Team; loadout: Loadout; pos: Vec2; level?: number; badges?: string[] }
  | { type: 'leave' }
  | { type: 'setTeam'; team: Team }
  | { type: 'move'; pos: Vec2; heading: number }
  | { type: 'openChest'; chestId: string }
  /**
   * Fire your weapon. With no target the host picks the closest bot in front.
   * targetKind picks a boss / rift / barrel / player (PvP); weakPoint = the client aimed at a weak spot.
   */
  | { type: 'fire'; botId?: string; targetId?: string; targetKind?: TargetKind; weakPoint?: boolean }
  | { type: 'zap' }
  | { type: 'useItem'; uid: string }
  | { type: 'reload' }
  /** Drop a backpack item on the ground as a scrap pile. */
  | { type: 'drop'; uid: string }
  /** Equip a weapon, shield, or attachment from the backpack (or stowed gear). */
  | { type: 'equip'; uid: string }
  /** Place a trap from the backpack/quick slots, at `pos` (≤ 3 m away) or just in front of you. */
  | { type: 'placeTrap'; uid: string; pos?: Vec2 }
  /** Give a found backpack item to a teammate within 3 m. */
  | { type: 'handoff'; uid: string; toPlayerId: string }
  /** Start reviving a downed teammate (reviving also happens just by standing close). */
  | { type: 'revive'; playerId: string }
  /** Grab a power-up within 1.5 m (also automatic on move/tick). */
  | { type: 'pickup'; powerUpId: string }
  /** Craft a simple field recipe (Snap Trap, Smoke Puff…) from backpack materials. */
  | { type: 'craftField'; recipeId: string }
  /** Hold the Line: spend team scrap on a Sentry Turret in front of you. */
  | { type: 'buyTurret' };

export type RaidResult = {
  playerId: string;
  name: string;
  team: Team;
  extracted: boolean;
  banked: ItemStack[];
  returnedQuick: ItemStack[];
  score: number;
  takedowns: number;
  // ---- v2 ----
  /** Final Signal (XP) after multipliers. */
  xpEarned: number;
  /** Raw counters the debrief can show line by line. */
  xp: {
    chests: number;
    takedowns: number;
    takedownXp: number;
    trapKills: number;
    bossDefeated: boolean;
    extracted: boolean;
    won: boolean;
    bankedPoints: number;
    mult: number;
  };
  scripEarned: number;
  /** Traps this player placed (campaign chapter 2). */
  trapsPlaced?: number;
  bossDefeated?: BossId;
  won?: boolean;
  mode: GameMode;
};
