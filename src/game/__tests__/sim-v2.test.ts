import { makeBot } from '../bots';
import { playerWeaponStats } from '../combat';
import { emergePoint } from '../emergence';
import { dist } from '../geo';
import { ExternalLayout, walkable } from '../layout';
import { generateMap } from '../map';
import { NEVER } from '../modes';
import { NO_PERKS, Perks } from '../perks';
import { createRng } from '../rng';
import { applyIntent, createLobby, raidResults, startRaid, tick } from '../raid';
import { BossId, DEFAULT_SETTINGS, Loadout, RaidSettings, RaidState, Team } from '../types';

const center = { lat: 39.7392, lon: -104.9903 };
const t0 = 5_000_000;

const loadoutWith = (perks: Perks = NO_PERKS, weapon = 'teapot'): Loadout => ({
  weapon: { uid: 'w1', defId: weapon, rarity: 'common', tier: 1, qty: 1 },
  attachments: [],
  shield: { uid: 's1', defId: 'cardboard_plate', rarity: 'common', tier: 1, qty: 1 },
  quick: [],
  perks,
});

type Who = { id: string; team: Team; pos?: { x: number; y: number }; perks?: Perks; weapon?: string };

/** A live raid with ambient spawns switched off so each test controls what happens. */
function raid(settings: Partial<RaidSettings>, who: Who[] = [{ id: 'p1', team: 'ember' }], layout?: ExternalLayout, quiet = true): RaidState {
  let s = createLobby({ code: 'TEST', hostId: who[0].id, seed: 4242, center, settings: { ...DEFAULT_SETTINGS, ...settings }, now: t0, layout });
  for (const w of who) {
    s = applyIntent(s, w.id, { type: 'join', name: w.id, team: w.team, loadout: loadoutWith(w.perks, w.weapon), pos: w.pos ?? { x: 0, y: 0 }, level: 3 }, t0);
  }
  s = startRaid(s, t0);
  if (quiet) {
    s.nextHazardAt = NEVER;
    s.nextEmergeAt = NEVER;
    s.nextPowerUpAt = NEVER;
    s.nextBotSpawnAt = NEVER;
  }
  return s;
}

const godMode = (s: RaidState, id: string) => {
  const p = s.players[id];
  p.hp = 100;
  p.downed = false;
  p.downedAt = 0;
};

describe('traps', () => {
  it('enforces the trap limit and range, and snap kills credit the owner', () => {
    let s = raid({});
    s.bots = [];
    s.players.p1.backpack = [{ uid: 'snap', defId: 'snap_trap', rarity: 'common', tier: 1, qty: 3 }];
    s = applyIntent(s, 'p1', { type: 'move', pos: { x: 0, y: 0 }, heading: 0 }, t0);
    // Too far away.
    expect(applyIntent(s, 'p1', { type: 'placeTrap', uid: 'snap', pos: { x: 5, y: 0 } }, t0 + 10)).toBe(s);
    s = applyIntent(s, 'p1', { type: 'placeTrap', uid: 'snap', pos: { x: 2, y: 0 } }, t0 + 20);
    s = applyIntent(s, 'p1', { type: 'placeTrap', uid: 'snap', pos: { x: -2, y: 0 } }, t0 + 30);
    s = applyIntent(s, 'p1', { type: 'placeTrap', uid: 'snap', pos: { x: 0, y: 2 } }, t0 + 40);
    expect(s.traps).toHaveLength(2);
    expect(s.events.some((e) => e.kind === 'info' && e.stage === 'trapLimit')).toBe(true);
    expect(s.players.p1.backpack[0].qty).toBe(1);
    expect(s.players.p1.trapsPlaced).toBe(2);

    // A gnat walks onto the first trap.
    s.bots = [makeBot('g1', 'gnat', { x: 2.3, y: 0 }, 'normal')];
    s = tick(s, t0 + 300);
    expect(s.bots).toHaveLength(0);
    expect(s.players.p1.trapKills).toBe(1);
    expect(s.players.p1.takedowns).toBe(1);
    expect(s.traps).toHaveLength(1);
    const trig = s.events.find((e) => e.kind === 'trapTriggered')!;
    expect(trig).toMatchObject({ trapKind: 'snap', playerId: 'p1', targetId: 'g1' });
  });

  it('barrels explode when shot and turrets shoot bots', () => {
    let s = raid({});
    s.bots = [makeBot('b1', 'skitter', { x: 3, y: 4 }, 'normal'), makeBot('b2', 'bulwark', { x: 0, y: 9 }, 'normal')];
    s.bots[0].stunnedUntil = NEVER;
    s.players.p1.backpack = [
      { uid: 'bar', defId: 'boom_barrel', rarity: 'uncommon', tier: 1, qty: 1 },
      { uid: 'tur', defId: 'sentry_turret', rarity: 'epic', tier: 1, qty: 1 },
    ];
    s = applyIntent(s, 'p1', { type: 'placeTrap', uid: 'bar', pos: { x: 2, y: 2 } }, t0);
    s = applyIntent(s, 'p1', { type: 'placeTrap', uid: 'tur', pos: { x: 0, y: 1 } }, t0);
    const barrel = s.traps.find((t) => t.kind === 'barrel')!;
    s = applyIntent(s, 'p1', { type: 'fire', targetKind: 'trap', targetId: barrel.id }, t0 + 600);
    expect(s.bots.some((b) => b.id === 'b1')).toBe(false); // 90 splash beats a skitter
    expect(s.events.some((e) => e.kind === 'trapTriggered' && e.stage === 'explode')).toBe(true);
    for (let t = 1; t <= 10; t++) s = tick(s, t0 + 600 + t * 400);
    expect(s.events.some((e) => e.kind === 'trapTriggered' && e.trapKind === 'turret' && e.stage === 'shot')).toBe(true);
  });
});

describe('power-ups & perks', () => {
  it('picks up a power-up within 1.5 m and applies the buff', () => {
    let s = raid({});
    s.bots = [makeBot('tank', 'warden', { x: 0, y: 4 }, 'normal')];
    s.bots[0].stunnedUntil = NEVER;
    s.powerUps = [{ id: 'pu1', kind: 'overcharge', pos: { x: 0, y: 1 }, until: NEVER }];
    s = applyIntent(s, 'p1', { type: 'move', pos: { x: 0, y: 0.2 }, heading: 0 }, t0 + 10);
    expect(s.powerUps).toHaveLength(0);
    expect(s.players.p1.buffs.some((b) => b.kind === 'overcharge')).toBe(true);
    expect(s.events.some((e) => e.kind === 'powerUp' && e.powerUpKind === 'overcharge')).toBe(true);
    s = applyIntent(s, 'p1', { type: 'fire', botId: 'tank' }, t0 + 700);
    const hit = s.events.filter((e) => e.kind === 'shot').pop()!.hits![0];
    expect(hit.amount).toBe(18); // teapot 12 × 1.5
  });

  it('perks increase damage, magazine and shield', () => {
    const shoot = (perks: Perks) => {
      let s = raid({}, [{ id: 'p1', team: 'ember', perks }]);
      s.bots = [makeBot('tank', 'warden', { x: 0, y: 4 }, 'normal')];
      s.bots[0].stunnedUntil = NEVER;
      s = applyIntent(s, 'p1', { type: 'fire', botId: 'tank' }, t0 + 700);
      return { amount: s.events.filter((e) => e.kind === 'shot').pop()!.hits![0].amount, p: s.players.p1, now: t0 + 700 };
    };
    const base = shoot(NO_PERKS);
    const buffed = shoot({ ...NO_PERKS, damageMult: 1.5, magMult: 1.5, extraShield: 20 });
    expect(buffed.amount).toBeGreaterThan(base.amount);
    expect(playerWeaponStats(buffed.p, buffed.now).magSize).toBeGreaterThan(playerWeaponStats(base.p, base.now).magSize);
    expect(buffed.p.maxShield).toBe(base.p.maxShield + 20);
  });
});

describe('emergence', () => {
  it('telegraphs with an emerge event, then spawns 1.5 s later', () => {
    let s = raid({ radius: 40 });
    s.bots = [];
    s.threat = 3;
    s.nextEmergeAt = t0;
    s = tick(s, t0 + 100);
    const em = s.events.find((e) => e.kind === 'emerge')!;
    expect(em).toBeDefined();
    expect(em.surface).toBeDefined();
    expect(em.untilAt).toBe(t0 + 100 + 1500);
    expect(s.emergences).toHaveLength(1);
    expect(s.bots).toHaveLength(0);
    s = tick(s, t0 + 1000);
    expect(s.bots).toHaveLength(0);
    s = tick(s, t0 + 1700);
    const spawn = s.events.find((e) => e.kind === 'spawn')!;
    expect(spawn.botKind).toBe(em.emergeKind);
    expect(s.bots).toHaveLength(1);
    expect(spawn.to).toEqual(em.to);
    expect(dist(s.bots[0].pos, em.to!)).toBeLessThan(1);
  });

  it('puts outdoor wall emergences on a rift at the edge facing the center', () => {
    const s = raid({ radius: 30 });
    const spot = emergePoint(s, createRng(1), 'wall', { x: 5, y: 5 });
    expect(Math.hypot(spot.pos.x, spot.pos.y)).toBeCloseTo(30 * 0.92, 1);
    expect(spot.normal!.x * spot.pos.x + spot.normal!.y * spot.pos.y).toBeLessThan(0);
  });
});

describe('bosses', () => {
  const fight = (bossId: BossId) => {
    let s = raid({ mode: 'bossHunt', bossId, radius: 30 }, [{ id: 'p1', team: 'ember', weapon: 'longwick', perks: { ...NO_PERKS, damageMult: 2 } }]);
    s.bots = [];
    s.bossSpawnAt = t0;
    let now = t0;
    s = tick(s, (now += 100));
    expect(s.boss?.id).toBe(bossId);
    expect(s.events.some((e) => e.kind === 'bossIntro' && e.bossId === bossId)).toBe(true);
    let maxPhase = 1;
    let telegraphs = 0;
    // Snapshots only keep recent events, so collect everything the fight emits.
    const seen = new Map<number, (typeof s.events)[number]>();
    const collect = () => s.events.forEach((e) => seen.set(e.seq, e));
    for (let i = 0; i < 6000 && !s.bossDefeated; i++) {
      now += 300;
      godMode(s, 'p1');
      const pylon = s.bots.find((b) => b.kind === 'pylon');
      const target = pylon ? pylon.pos : s.boss!.pos;
      s = applyIntent(s, 'p1', { type: 'move', pos: { x: target.x, y: target.y - 3 }, heading: 0 }, now);
      s = pylon
        ? applyIntent(s, 'p1', { type: 'fire', botId: pylon.id }, now)
        : applyIntent(s, 'p1', { type: 'fire', targetKind: 'boss', weakPoint: true }, now);
      collect();
      s = tick(s, now);
      collect();
      maxPhase = Math.max(maxPhase, s.boss?.phase ?? 1);
      if (s.boss?.telegraph) telegraphs++;
    }
    expect(maxPhase).toBeGreaterThanOrEqual(2);
    expect(telegraphs).toBeGreaterThan(0);
    expect(s.bossDefeated).toBe(bossId);
    expect(s.events.some((e) => e.kind === 'bossDown')).toBe(true);
    expect(s.players.p1.xpEarned).toBeGreaterThanOrEqual(300);
    expect(s.beaconRevealAt).toBeLessThanOrEqual(now);
    return { ...s, events: [...seen.values()] };
  };

  it('the Hollow King loses shield to its reactors and can be beaten', () => {
    const s = fight('hollow_king');
    expect(s.events.some((e) => e.kind === 'bossHit' && e.stage === 'reactor')).toBe(true);
  });
  it('the Maw is only hittable while surfaced and can be beaten', () => {
    const s = fight('maw');
    expect(s.events.some((e) => e.kind === 'bossHit' && e.stage === 'immune')).toBe(true);
  });
  it('the Dead Signal hides behind pylons, then collapses its ring, and can be beaten', () => {
    const s = fight('dead_signal');
    expect(s.events.some((e) => e.kind === 'spawn' && e.botKind === 'pylon')).toBe(true);
    expect(s.events.some((e) => e.kind === 'bossPhase' && e.phase === 3) || s.events.some((e) => e.kind === 'bossDown')).toBe(true);
  });
});

describe('battle royale', () => {
  it('shrinks the zone, burns players outside, and the last crew wins', () => {
    let s = raid({ mode: 'royale', radius: 25 }, [
      { id: 'p1', team: 'ember' },
      { id: 'p2', team: 'tide', pos: { x: 3, y: 0 } },
    ]);
    s.bots = [];
    s.targetBotCount = 0;
    expect(s.zone!.radius).toBe(25);
    expect(s.settings.pvp).toBe(true);
    // PvP shots do reduced damage.
    s = applyIntent(s, 'p1', { type: 'move', pos: { x: 0, y: 0 }, heading: 90 }, t0);
    s = applyIntent(s, 'p2', { type: 'move', pos: { x: 3, y: 0 }, heading: 270 }, t0);
    s = applyIntent(s, 'p1', { type: 'fire', targetKind: 'player', targetId: 'p2' }, t0 + 600);
    expect(s.events.find((e) => e.kind === 'playerHit')!.amount).toBe(4); // 12 × 0.35

    let now = t0 + 600;
    let shrunk = false;
    while (s.phase === 'live' && now < t0 + 10 * 60_000) {
      now += 500;
      godMode(s, 'p1');
      const z = s.zone!;
      s = applyIntent(s, 'p1', { type: 'move', pos: z.center, heading: 0 }, now);
      // p2 plays along until the zone has shrunk once, then gets caught outside the storm.
      const away = z.stage < 2 ? z.center : { x: z.center.x + (z.radius + 4), y: z.center.y };
      s = applyIntent(s, 'p2', { type: 'move', pos: away, heading: 0 }, now);
      s = tick(s, now);
      if (s.zone!.radius < 25 * 0.75) shrunk = true;
    }
    expect(shrunk).toBe(true);
    expect(s.events.some((e) => e.kind === 'zoneDamage' && e.playerIds!.includes('p2'))).toBe(true);
    expect(s.players.p2.out).toBe(true);
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('ember');
    expect(s.events.some((e) => e.kind === 'win')).toBe(true);
    const res = raidResults(s);
    expect(res.find((r) => r.playerId === 'p1')!.won).toBe(true);
    expect(res.find((r) => r.playerId === 'p2')!.won).toBe(false);
  });
});

describe('hold the line', () => {
  it('spawns waves that siege the relay until it falls', () => {
    let s = raid({ mode: 'defense', radius: 20 });
    expect(s.relay!.hp).toBe(500);
    expect(s.bots).toHaveLength(0);
    s.relay!.hp = 30;
    let now = t0;
    while (s.phase === 'live' && now < t0 + 5 * 60_000) {
      now += 500;
      godMode(s, 'p1');
      s = applyIntent(s, 'p1', { type: 'move', pos: s.camps.ember, heading: 0 }, now);
      s = tick(s, now);
    }
    expect(s.events.some((e) => e.kind === 'wave' && e.wave === 1)).toBe(true);
    expect(s.events.some((e) => e.kind === 'relayHit')).toBe(true);
    expect(s.relay!.hp).toBe(0);
    expect(s.phase).toBe('ended');
    expect(s.winner).toBeNull();
  });
});

describe('signal heist', () => {
  it('carries a core (slower fire) to camp and scores it', () => {
    let s = raid({ mode: 'heist' });
    s.bots = [];
    const core = s.cores![0];
    const normalRate = playerWeaponStats(s.players.p1, t0).fireRate;
    s = applyIntent(s, 'p1', { type: 'move', pos: core.pos, heading: 0 }, t0 + 100);
    s = tick(s, t0 + 200);
    expect(s.players.p1.carryingCore).toBe(core.id);
    expect(s.events.some((e) => e.kind === 'coreTaken')).toBe(true);
    expect(playerWeaponStats(s.players.p1, t0 + 200).fireRate).toBeCloseTo(normalRate * 0.5);
    s = applyIntent(s, 'p1', { type: 'move', pos: s.camps.ember, heading: 0 }, t0 + 300);
    s = tick(s, t0 + 400);
    expect(s.crewScores.ember).toBe(1);
    expect(s.cores!.find((c) => c.id === core.id)!.scoredBy).toBe('ember');
    expect(s.events.some((e) => e.kind === 'coreScored')).toBe(true);
  });
});

describe('revive', () => {
  it('a teammate standing close for 5 s revives a downed player', () => {
    let s = raid({}, [
      { id: 'p1', team: 'ember' },
      { id: 'p2', team: 'ember', pos: { x: 10, y: 0 } },
    ]);
    s.bots = [];
    s = applyIntent(s, 'p2', { type: 'move', pos: { x: 10, y: 0 }, heading: 0 }, t0);
    s.players.p2.downed = true;
    s.players.p2.hp = 0;
    s.players.p2.downedAt = t0;
    s = applyIntent(s, 'p1', { type: 'move', pos: { x: 8, y: 0 }, heading: 0 }, t0 + 100);
    let now = t0 + 100;
    for (let i = 0; i < 8; i++) s = tick(s, (now += 500));
    expect(s.players.p2.downed).toBe(true); // not yet: 4 s
    for (let i = 0; i < 4; i++) s = tick(s, (now += 500));
    expect(s.players.p2.downed).toBe(false);
    expect(s.players.p2.hp).toBeGreaterThan(0);
    expect(s.events.filter((e) => e.kind === 'revive').map((e) => e.stage)).toEqual(expect.arrayContaining(['start', 'done']));
  });
});

describe('house layout', () => {
  // A 12 × 12 m room with a wall down the middle (gap at the north end).
  const cell = 0.25;
  const w = 48;
  const h = 48;
  const origin = { x: -6, y: -6 };
  let bits = '';
  for (let gy = 0; gy < h; gy++)
    for (let gx = 0; gx < w; gx++) {
      const x = origin.x + (gx + 0.5) * cell;
      const y = origin.y + (gy + 0.5) * cell;
      bits += x >= 0 && x < 0.5 && y < 3 ? '1' : '0';
    }
  const layout: ExternalLayout = {
    kind: 'house',
    name: 'Our House',
    radius: 6,
    chestSpots: [
      { pos: { x: -4, y: -4 }, zone: 0, hidden: 0.2, reason: 'by the sofa', height: 0 },
      { pos: { x: 4, y: -4 }, zone: 1, hidden: 0.8, reason: 'under the bed', height: 0 },
      { pos: { x: -3, y: 4 }, zone: 2, hidden: 0.5, reason: 'next to the dresser', height: 0.4 },
      { pos: { x: 3, y: 2 }, zone: 1, hidden: 0.1, reason: 'dining room floor', height: 0 },
    ],
    camps: { ember: { x: -5, y: 0 }, tide: { x: 5, y: 0 } },
    beacon: { x: 0, y: 5 },
    botSpawns: [{ x: -3, y: -3 }],
    wallSpawns: [{ pos: { x: 0, y: -2 }, normal: { x: -1, y: 0 } }],
    groundSpawns: [{ x: -2, y: 1 }],
    arena: { center: { x: -3, y: 0 }, radius: 2 },
    grid: { cell, origin, w, h, bits },
  };

  it('generateMap uses the house plan', () => {
    const map = generateMap(77, DEFAULT_SETTINGS, 2, layout);
    expect(map.mapName).toBe('Our House');
    expect(map.radius).toBe(6);
    for (const c of map.chests) expect(layout.chestSpots.some((sp) => dist(sp.pos, c.pos) < 1e-9)).toBe(true);
    expect(map.camps).toEqual(layout.camps);
    expect(map.wallSpawns).toEqual(layout.wallSpawns);
    expect(map.arena).toEqual(layout.arena);
    expect(generateMap(77, DEFAULT_SETTINGS, 2, layout)).toEqual(map);
  });

  it('bots never step into blocked cells', () => {
    let s = raid({}, [{ id: 'p1', team: 'ember', pos: { x: 3, y: -3 } }], layout, false);
    expect(s.settings.radius).toBe(6);
    expect(s.settings.mapKind).toBe('house');
    s.bots = [makeBot('x1', 'gnat', { x: -1, y: -3 }, 'normal'), makeBot('x2', 'hopper', { x: -3, y: -4 }, 'normal')];
    let now = t0;
    for (let i = 0; i < 240; i++) {
      now += 250;
      godMode(s, 'p1');
      s = applyIntent(s, 'p1', { type: 'move', pos: { x: 3, y: -3 }, heading: 270 }, now);
      s = tick(s, now);
      for (const b of s.bots) if (b.kind !== 'leech') expect(walkable(layout.grid, b.pos)).toBe(true);
    }
  });
});

describe('field crafting', () => {
  it('crafts a Snap Trap from backpack materials and rejects when short', () => {
    let s = raid({ mode: 'extraction' });
    const t = s.clock;
    s.players.p1.backpack = [
      { uid: 'm1', defId: 'scrap_plate', rarity: 'common', tier: 1, qty: 3 },
      { uid: 'm2', defId: 'rusty_gear', rarity: 'common', tier: 1, qty: 1 },
    ];
    const recipe = 'craft_snap_trap';
    s = applyIntent(s, 'p1', { type: 'craftField', recipeId: recipe }, t + 10);
    const bag = s.players.p1.backpack;
    expect(bag.find((b) => b.defId === 'snap_trap')?.qty).toBe(1);
    expect(bag.find((b) => b.defId === 'scrap_plate')?.qty).toBe(1);
    expect(bag.some((b) => b.defId === 'rusty_gear')).toBe(false);
    expect(s.events.some((e) => e.kind === 'crafted')).toBe(true);
    // Not enough left for another one.
    expect(applyIntent(s, 'p1', { type: 'craftField', recipeId: recipe }, t + 20)).toBe(s);
  });
});

describe('hold the line: field turrets', () => {
  it('takedowns fill the team scrap pool, which buys a turret outside the trap limit', () => {
    let s = raid({ mode: 'defense' });
    const t = s.clock;
    expect(applyIntent(s, 'p1', { type: 'buyTurret' }, t + 5)).toBe(s); // pool empty
    s.teamScrap = 45;
    s = applyIntent(s, 'p1', { type: 'buyTurret' }, t + 10);
    const turret = s.traps.find((x) => x.field);
    expect(turret?.kind).toBe('turret');
    expect(s.teamScrap).toBe(5);
    expect(s.events.some((e) => e.kind === 'trapPlaced' && e.trapKind === 'turret')).toBe(true);
  });
});

describe('dead signal beam sweep', () => {
  it('a sweeping beam hits anyone inside its arc but not outside it', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { inBeam } = require('../bosses');
    const t = { kind: 'line' as const, pos: { x: 0, y: 0 }, angle: 0, length: 14, width: 1.6, sweep: 70, at: 0 };
    expect(inBeam({ x: 0, y: 8 }, t)).toBe(true); // dead ahead (north)
    expect(inBeam({ x: 4, y: 8 }, t)).toBe(true); // ~27° off, inside the 35° half-arc
    expect(inBeam({ x: 8, y: 2 }, t)).toBe(false); // ~76° off
    expect(inBeam({ x: 0, y: 16 }, t)).toBe(false); // beyond its length
    expect(inBeam({ x: 4, y: 8 }, { ...t, sweep: 0 })).toBe(false); // a straight beam misses
  });
});
