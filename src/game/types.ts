import type { LatLon, Vec2 } from './geo';
import type { ItemStack, Rarity } from './items';
import type { ChestKind, RolledItem } from './loot';

export type Team = 'ember' | 'tide';
export const TEAM_INFO: Record<Team, { label: string; color: string; emoji: string }> = {
  ember: { label: 'Team Ember', color: '#FF7A2F', emoji: '🔥' },
  tide: { label: 'Team Tide', color: '#20C7C7', emoji: '🌊' },
};

export type Difficulty = 'chill' | 'normal' | 'spicy';
export const DIFFICULTY_MULT: Record<Difficulty, number> = { chill: 0.6, normal: 1, spicy: 1.4 };

export type RaidSettings = {
  radius: number; // meters, 10–150
  durationSec: number;
  pvp: boolean;
  difficulty: Difficulty;
};

export const DEFAULT_SETTINGS: RaidSettings = { radius: 25, durationSec: 15 * 60, pvp: false, difficulty: 'normal' };
export const RADIUS_OPTIONS = [15, 25, 40, 60, 100, 150];
export const DURATION_OPTIONS = [10 * 60, 15 * 60, 20 * 60];

/** What a player brings into the raid. Items are copies of stash stacks. */
export type Loadout = {
  weapon: ItemStack | null;
  attachments: ItemStack[];
  shield: ItemStack | null;
  quick: ItemStack[]; // up to 4
};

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

export type BotKind = 'gnat' | 'skitter' | 'hopper' | 'bulwark' | 'warden';
export type BotMode = 'wander' | 'seekChest' | 'chase' | 'attack' | 'stunned' | 'decoyed';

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
};

export type Decoy = { id: string; pos: Vec2; until: number };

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
  | 'botAlert';

/** One bot hit by a shot or blast. */
export type HitInfo = { botId: string; pos: Vec2; amount: number; killed: boolean };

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
};

export type Intent =
  | { type: 'join'; name: string; team: Team; loadout: Loadout; pos: Vec2 }
  | { type: 'leave' }
  | { type: 'setTeam'; team: Team }
  | { type: 'move'; pos: Vec2; heading: number }
  | { type: 'openChest'; chestId: string }
  | { type: 'fire'; botId?: string }
  | { type: 'zap' }
  | { type: 'useItem'; uid: string }
  | { type: 'reload' }
  /** Drop a backpack item on the ground as a scrap pile. */
  | { type: 'drop'; uid: string }
  /** Equip a weapon, shield, or attachment from the backpack (or stowed gear). */
  | { type: 'equip'; uid: string };

export type RaidResult = {
  playerId: string;
  name: string;
  team: Team;
  extracted: boolean;
  banked: ItemStack[];
  returnedQuick: ItemStack[];
  score: number;
  takedowns: number;
};
