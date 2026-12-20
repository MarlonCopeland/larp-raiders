/**
 * Sound effects. Clips are synthesized by scripts/gen-sfx.py into assets/sfx.
 *
 * Each clip gets a small pool of players so rapid fire can overlap. Players
 * are created lazily the first time a clip plays (or up front by preloadSounds).
 */
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useProfile } from '../state/profile';

const SOURCES = {
  shot_pistol: require('../../assets/sfx/shot_pistol.wav'),
  shot_smg: require('../../assets/sfx/shot_smg.wav'),
  shot_rifle: require('../../assets/sfx/shot_rifle.wav'),
  shot_shotgun: require('../../assets/sfx/shot_shotgun.wav'),
  shot_marksman: require('../../assets/sfx/shot_marksman.wav'),
  shot_suppressed: require('../../assets/sfx/shot_suppressed.wav'),
  shot_launcher: require('../../assets/sfx/shot_launcher.wav'),
  shot_zap: require('../../assets/sfx/shot_zap.wav'),
  shot_fists: require('../../assets/sfx/shot_fists.wav'),
  dry_fire: require('../../assets/sfx/dry_fire.wav'),
  reload: require('../../assets/sfx/reload.wav'),
  hit_bot: require('../../assets/sfx/hit_bot.wav'),
  hitmarker: require('../../assets/sfx/hitmarker.wav'),
  bot_destroyed: require('../../assets/sfx/bot_destroyed.wav'),
  explosion: require('../../assets/sfx/explosion.wav'),
  bot_shot: require('../../assets/sfx/bot_shot.wav'),
  bot_heavy_shot: require('../../assets/sfx/bot_heavy_shot.wav'),
  bot_melee: require('../../assets/sfx/bot_melee.wav'),
  bot_alert: require('../../assets/sfx/bot_alert.wav'),
  boss_alert: require('../../assets/sfx/boss_alert.wav'),
  hurt: require('../../assets/sfx/hurt.wav'),
  shield_hit: require('../../assets/sfx/shield_hit.wav'),
  shield_break: require('../../assets/sfx/shield_break.wav'),
  downed: require('../../assets/sfx/downed.wav'),
  reboot: require('../../assets/sfx/reboot.wav'),
  heal: require('../../assets/sfx/heal.wav'),
  low_hp: require('../../assets/sfx/low_hp.wav'),
  chest_open: require('../../assets/sfx/chest_open.wav'),
  loot_common: require('../../assets/sfx/loot_common.wav'),
  loot_rare: require('../../assets/sfx/loot_rare.wav'),
  loot_legendary: require('../../assets/sfx/loot_legendary.wav'),
  vault_locked: require('../../assets/sfx/vault_locked.wav'),
  pickup: require('../../assets/sfx/pickup.wav'),
  throw: require('../../assets/sfx/throw.wav'),
  smoke: require('../../assets/sfx/smoke.wav'),
  snare: require('../../assets/sfx/snare.wav'),
  decoy: require('../../assets/sfx/decoy.wav'),
  beacon: require('../../assets/sfx/beacon.wav'),
  extract: require('../../assets/sfx/extract.wav'),
  raid_start: require('../../assets/sfx/raid_start.wav'),
  raid_end: require('../../assets/sfx/raid_end.wav'),
  tap: require('../../assets/sfx/tap.wav'),
  tick: require('../../assets/sfx/tick.wav'),
  // v2: Dead Signal
  boss_king: require('../../assets/sfx/boss_king.wav'),
  boss_maw: require('../../assets/sfx/boss_maw.wav'),
  boss_signal: require('../../assets/sfx/boss_signal.wav'),
  boss_slam: require('../../assets/sfx/boss_slam.wav'),
  boss_beam: require('../../assets/sfx/boss_beam.wav'),
  boss_down: require('../../assets/sfx/boss_down.wav'),
  telegraph: require('../../assets/sfx/telegraph.wav'),
  emerge_ground: require('../../assets/sfx/emerge_ground.wav'),
  emerge_wall: require('../../assets/sfx/emerge_wall.wav'),
  emerge_sky: require('../../assets/sfx/emerge_sky.wav'),
  trap_place: require('../../assets/sfx/trap_place.wav'),
  trap_snap: require('../../assets/sfx/trap_snap.wav'),
  turret_fire: require('../../assets/sfx/turret_fire.wav'),
  powerup_spawn: require('../../assets/sfx/powerup_spawn.wav'),
  powerup_get: require('../../assets/sfx/powerup_get.wav'),
  zone_warning: require('../../assets/sfx/zone_warning.wav'),
  storm_tick: require('../../assets/sfx/storm_tick.wav'),
  revive: require('../../assets/sfx/revive.wav'),
  level_up: require('../../assets/sfx/level_up.wav'),
  coin: require('../../assets/sfx/coin.wav'),
  craft: require('../../assets/sfx/craft.wav'),
  ui_open: require('../../assets/sfx/ui_open.wav'),
  ui_back: require('../../assets/sfx/ui_back.wav'),
  wave_horn: require('../../assets/sfx/wave_horn.wav'),
  core_pickup: require('../../assets/sfx/core_pickup.wav'),
  win: require('../../assets/sfx/win.wav'),
  lose: require('../../assets/sfx/lose.wav'),
  ping: require('../../assets/sfx/ping.wav'),
} as const;

export type SoundName = keyof typeof SOURCES;

/** How many copies of a clip can play at once. */
const POOL_SIZE: Partial<Record<SoundName, number>> = {
  shot_pistol: 3,
  shot_smg: 5,
  shot_rifle: 4,
  shot_zap: 5,
  shot_suppressed: 4,
  hit_bot: 4,
  hitmarker: 3,
  bot_shot: 4,
  bot_melee: 3,
  bot_destroyed: 2,
  explosion: 2,
  turret_fire: 4,
  trap_snap: 2,
  storm_tick: 2,
  coin: 2,
};

/** Per-clip loudness trim so nothing drowns out the rest. */
const TRIM: Partial<Record<SoundName, number>> = {
  shot_smg: 0.75,
  shot_zap: 0.7,
  hitmarker: 0.6,
  tick: 0.5,
  tap: 0.5,
  bot_alert: 0.8,
  low_hp: 0.8,
};

type Slot = { player: AudioPlayer; busyUntil: number };
const pools = new Map<SoundName, Slot[]>();
const lastPlayed = new Map<SoundName, number>();
let modeSet = false;

async function ensureMode() {
  if (modeSet) return;
  modeSet = true;
  try {
    // Play even with the ring/silent switch on, and mix with the AR session and music.
    await setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
      allowsRecording: false,
      shouldPlayInBackground: false,
    });
  } catch {
    modeSet = false;
  }
}

const newSlot = (name: SoundName): Slot => ({ player: createAudioPlayer(SOURCES[name]), busyUntil: 0 });

/** Starts with one player per clip; grows up to POOL_SIZE when sounds overlap. */
function pool(name: SoundName): Slot[] {
  let slots = pools.get(name);
  if (!slots) {
    slots = [newSlot(name)];
    pools.set(name, slots);
  }
  return slots;
}

/**
 * The clips almost every raid plays in its first seconds. Everything else is created
 * lazily on first play (creating ~70 native players at raid start is slow and heavy).
 */
const CORE_SOUNDS: SoundName[] = [
  'shot_pistol',
  'shot_smg',
  'shot_rifle',
  'shot_shotgun',
  'shot_fists',
  'hit_bot',
  'hitmarker',
  'hurt',
  'bot_shot',
  'explosion',
  'chest_open',
  'loot_common',
  'low_hp',
  'reload',
  'pickup',
];

/** Create players for the core raid clips so the first shot isn't delayed. */
export function preloadSounds(names: SoundName[] = CORE_SOUNDS) {
  void ensureMode();
  for (const n of names) {
    try {
      pool(n);
    } catch {
      // Missing native module (e.g. tests) – stay silent.
    }
  }
}

/**
 * Play a clip. `volume` is 0–1 before the user's master volume.
 * `minGapMs` drops repeats that come too close together (e.g. many hits in one frame).
 */
export function playSound(name: SoundName, volume = 1, minGapMs = 30) {
  const { prefs } = useProfile.getState();
  if (!prefs.sound || volume <= 0.01) return;
  const now = Date.now();
  if (now - (lastPlayed.get(name) ?? 0) < minGapMs) return;
  lastPlayed.set(name, now);
  void ensureMode();
  try {
    const slots = pool(name);
    // A free slot, a new one if the pool can grow, or else the one that's been playing longest.
    let slot = slots.find((s) => s.busyUntil <= now);
    if (!slot && slots.length < (POOL_SIZE[name] ?? 2)) {
      slot = newSlot(name);
      slots.push(slot);
    }
    slot ??= slots.reduce((a, b) => (a.busyUntil < b.busyUntil ? a : b));
    const p = slot.player;
    p.volume = Math.max(0, Math.min(1, volume * prefs.volume * (TRIM[name] ?? 1)));
    const durMs = (p.duration || 1) * 1000;
    slot.busyUntil = now + durMs;
    if (p.playing || p.currentTime > 0) {
      p.seekTo(0)
        .then(() => p.play())
        .catch(() => {});
    } else {
      p.play();
    }
  } catch {
    // Audio is best-effort; never let it break the game.
  }
}

/** Volume for a sound `d` meters away (full within 3 m, fading to `floor` by `far`). */
export function volumeAt(d: number, far = 35, floor = 0.12) {
  if (d <= 3) return 1;
  return Math.max(floor, 1 - (d - 3) / (far - 3));
}

/** Which gunshot a weapon makes. */
export function shotSound(defId: string, suppressed?: boolean): SoundName {
  if (suppressed) return 'shot_suppressed';
  switch (defId) {
    case 'fists':
      return 'shot_fists';
    case 'rumbler':
      return 'shot_smg';
    case 'stapler':
    case 'squall':
      return 'shot_rifle';
    case 'hammerhead':
      return 'shot_shotgun';
    case 'longwick':
      return 'shot_marksman';
    case 'thunderjug':
      return 'shot_launcher';
    case 'zapstaff':
      return 'shot_zap';
    default:
      return 'shot_pistol';
  }
}
