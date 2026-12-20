/**
 * DEAD SIGNAL story text: Codex chapters, CHOIR-7 narrator lines, bestiary and boss intros.
 * Written for a young reader: short sentences, a little mystery, never scary-gory.
 */

export const GAME_TITLE = 'LARP RAIDERS';
export const GAME_SUBTITLE = 'DEAD SIGNAL';

export type CodexEntry = { id: string; title: string; body: string; unlock: { level?: number; chapter?: number; boss?: string } };

export const CODEX: CodexEntry[] = [
  {
    id: 'quiet',
    title: '1 · The Quiet',
    body:
      'People stopped talking to each other. They stopped playing together, building together, exploring together. ' +
      'Every one of them leaned on their machines for everything — and the machines began to buckle under the weight.',
    unlock: {},
  },
  {
    id: 'split',
    title: '2 · The Split',
    body:
      'Some robots broke. They became the Rogue Scrap: junk-brained machines that grab whatever they can. ' +
      'Other robots formed the Choir. The Choir had an idea: if humans would not connect on their own, ' +
      'maybe a good challenge would bring them back together.',
    unlock: {},
  },
  {
    id: 'why',
    title: '3 · Why the Choir Cares',
    body:
      'The Choir does not want to rule humans. It wants to learn from them. Machines can copy, but humans invent. ' +
      'Without curious human minds to learn from, the Choir knows it will slowly stop growing. Forever.',
    unlock: { level: 2 },
  },
  {
    id: 'signal',
    title: '4 · The Dead Signal',
    body:
      'All that silence became a message of its own. A flat, empty hum rolled out into space: the Dead Signal. ' +
      'It means "this world has gone quiet." And something out there was listening.',
    unlock: { level: 3 },
  },
  {
    id: 'eaters',
    title: '5 · The World Eaters',
    body:
      'The World Eaters drift between stars, looking for quiet worlds to swallow. Their scouts — Burrowers, ' +
      'Wallcrawlers, Shades — are already slipping through cracks in our walls and floors.',
    unlock: { level: 4 },
  },
  {
    id: 'tinkerers',
    title: '6 · The Tinkerers',
    body:
      'Some humans heard the call. They pick up tools, build gadgets, set clever traps and team up. ' +
      'They are the Tinkerers. Every raid they finish together makes a little noise in the silence.',
    unlock: {},
  },
  {
    id: 'new_signal',
    title: '7 · Forging the New Signal',
    body:
      'Creativity is loud. Challenge is loud. Friendship is the loudest thing of all. ' +
      'If the Tinkerers make enough of it, they can forge a New Signal — one the World Eaters will fear.',
    unlock: { chapter: 3 },
  },
  {
    id: 'epilogue',
    title: 'Epilogue · Signalbearer',
    body:
      'The Dead Signal is broken. Out in the dark, the World Eaters hear something new: laughter, footsteps, ' +
      'a hundred voices calling to each other across a backyard. They turn away. This world is not quiet anymore.',
    unlock: { boss: 'dead_signal' },
  },
];

/** CHOIR-7, the friendly Choir robot who narrates. */
export const CHOIR_LINES = {
  welcome: ['Signal detected. Hello, Tinkerer.', 'Your crew is waiting. So is the silence.', 'Good to hear you again.'],
  raidStart: ['Signal Run is live. Stay close to your crew.', 'Scan the area. Loot is humming nearby.', 'Make some noise, Tinkerers!'],
  beacon: ['The Lift Beacon is open. Transmit your loot!', 'Extraction window open. Move!'],
  emerge: ['Vanguard breach! Something is coming through.', 'Ground vibration detected — watch your feet!', 'Rift on the wall! Get ready!'],
  bossNear: ['Huge signal spike. A herald is close.', 'Stay together. Bosses hate teamwork.'],
  zone: ['The Ion Storm is closing. Get inside the ring!', 'Storm shrinking. Move to the safe zone!'],
  levelUp: ['Your signal grows stronger!', 'New skill point. Spend it wisely.', 'Level up! The Choir is impressed.'],
  extract: ['Transmission received. Loot is safe in your Workshop.', 'Clean extraction. Nicely done.'],
  downed: ["You're down! Your crew can revive you, or head back to camp.", 'Signal weak. Find your crew.'],
  win: ['Victory! That was loud.', 'The New Signal grows!'],
};

export type Bestiary = { id: string; name: string; faction: 'Rogue Scrap' | 'World Eater' | 'Herald'; blurb: string; tip: string };

export const BESTIARY: Bestiary[] = [
  { id: 'gnat', name: 'Gnat', faction: 'Rogue Scrap', blurb: 'Tiny, fast, and buzzy.', tip: 'Low HP — any weapon works.' },
  { id: 'skitter', name: 'Skitter', faction: 'Rogue Scrap', blurb: 'Loot goblin that raids chests.', tip: 'Catch it before it steals the good stuff.' },
  { id: 'hopper', name: 'Hopper', faction: 'Rogue Scrap', blurb: 'Pounces when you get close.', tip: 'Keep your distance and use range.' },
  { id: 'bulwark', name: 'Bulwark', faction: 'Rogue Scrap', blurb: 'Big guard that protects the Core.', tip: 'Traps and teamwork chew through its armor.' },
  { id: 'warden', name: 'Warden', faction: 'Rogue Scrap', blurb: 'Elite boss of the scrap gangs.', tip: 'Smoke Puff makes it lose track of you.' },
  { id: 'burrower', name: 'Burrower', faction: 'World Eater', blurb: 'Bursts out of the ground.', tip: 'Watch for cracks — then step aside.' },
  { id: 'wallcrawler', name: 'Wallcrawler', faction: 'World Eater', blurb: 'Pushes out of walls and spits acid.', tip: 'Shoot it before it climbs free.' },
  { id: 'spore', name: 'Spore Pod', faction: 'World Eater', blurb: 'A pulsing pod that slows you down.', tip: 'Pop it from range for materials.' },
  { id: 'leech', name: 'Leech Drone', faction: 'World Eater', blurb: 'Drops from the sky and drains chests.', tip: 'Shoot it off the chest fast!' },
  { id: 'shade', name: 'Shade', faction: 'World Eater', blurb: 'Nearly invisible. Hits hard, then runs.', tip: 'Radar Ping reveals it.' },
  { id: 'hollow_king', name: 'The Hollow King', faction: 'Herald', blurb: 'A rogue overlord built from a mountain of scrap.', tip: 'Break both shoulder reactors to crack its shield.' },
  { id: 'maw', name: 'Maw of the Deep', faction: 'Herald', blurb: 'A World Eater that swims through the ground.', tip: 'Hit the open maw right after it surfaces. Tar Pits keep it up longer.' },
  { id: 'dead_signal', name: 'The Dead Signal', faction: 'Herald', blurb: 'The silence itself, given a body.', tip: 'Destroy every Relay Pylon, then strike the core after each beam.' },
];

export const BOSS_INTRO: Record<string, { name: string; title: string; line: string; color: string }> = {
  hollow_king: { name: 'THE HOLLOW KING', title: 'Overlord of the Rogue Scrap', line: 'It wears a crown of broken robots. Aim for the glowing reactors!', color: '#FF7A2F' },
  maw: { name: 'MAW OF THE DEEP', title: 'World Eater Burrower', line: 'The ground is shaking… it is coming up from below!', color: '#B04BFF' },
  dead_signal: { name: 'THE DEAD SIGNAL', title: 'Herald of the World Eaters', line: 'This is the silence that called them. Break it, Tinkerers!', color: '#FF3DA6' },
};

export const MODE_INFO: Record<string, { name: string; tagline: string; icon: string; color: string }> = {
  extraction: { name: 'Signal Run', tagline: 'Loot, fight, and extract at the Lift Beacon.', icon: '📡', color: '#FFB524' },
  royale: { name: 'Last Signal', tagline: 'The Ion Storm closes in. Last crew standing wins.', icon: '🌀', color: '#FF3DA6' },
  bossHunt: { name: 'Boss Hunt', tagline: 'Scavenge, then take down a World Eater herald.', icon: '👑', color: '#B04BFF' },
  defense: { name: 'Hold the Line', tagline: 'Protect the Choir Relay from waves. Traps rule.', icon: '🛡️', color: '#36E2F4' },
  heist: { name: 'Signal Heist', tagline: 'Grab Signal Cores and carry them home.', icon: '💠', color: '#3EE08F' },
};

/** §0 loading / transition story lines, spoken by CHOIR-7 while waiting or as a raid starts. */
export const STORY_LINES: readonly string[] = [
  'Long ago, this world went quiet. The silence turned into a message: the Dead Signal.',
  'The Dead Signal says "nobody is home." The World Eaters are listening for it.',
  'World Eaters swallow quiet worlds. So let\'s be loud, Tinkerers!',
  'Every raid you finish together adds a little noise to the silence.',
  'Tinkerers build, trade and team up. That is how the New Signal gets made.',
  'Burrowers dig, Shades hide, Wallcrawlers climb. Keep your eyes open out there.',
  'I am CHOIR-7. My Choir sang to the stars once. Help me sing again!',
  'Laughter is louder than silence. Friendship is the loudest of all.',
  'Traps, gadgets and good ideas: the World Eaters hate clever Tinkerers.',
  'Forge the New Signal, and the World Eaters will turn back to the dark.',
];

export function pick<T>(list: readonly T[], seed = Date.now()): T {
  return list[Math.abs(seed) % list.length];
}
