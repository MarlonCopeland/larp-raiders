import { angleDiffDeg, arToEnu, bearingDeg, dist, enuToAr, fromLocal, haversine, toLocal } from '../geo';
import { ITEMS, getItem } from '../items';
import { addItems, consumeDef, splitForDowned } from '../inventory';
import { rarityWeights, rollChest } from '../loot';
import { chestCountFor, generateMap, threatFor } from '../map';
import { weaponStats, damageAt, applyDamage } from '../combat';
import { createRng } from '../rng';
import { OPEN_RANGE, applyIntent, createLobby, raidResults, startRaid, tick } from '../raid';
import { DEFAULT_SETTINGS, Loadout } from '../types';

const center = { lat: 39.7392, lon: -104.9903 };
const loadout: Loadout = {
  weapon: { uid: 'w1', defId: 'teapot', rarity: 'common', tier: 1, qty: 1 },
  attachments: [],
  shield: { uid: 's1', defId: 'cardboard_plate', rarity: 'common', tier: 1, qty: 1 },
  quick: [{ uid: 'q1', defId: 'juice_box', rarity: 'common', tier: 1, qty: 2 }],
};

describe('geo', () => {
  it('round-trips lat/lon through the local plane', () => {
    const p = fromLocal(center, { x: 30, y: -12 });
    const back = toLocal(center, p);
    expect(back.x).toBeCloseTo(30, 3);
    expect(back.y).toBeCloseTo(-12, 3);
    expect(haversine(center, p)).toBeCloseTo(Math.hypot(30, 12), 1);
  });

  it('computes compass bearings', () => {
    expect(bearingDeg({ x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(0);
    expect(bearingDeg({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(90);
    expect(angleDiffDeg(350, 10)).toBeCloseTo(-20);
  });

  it('maps ENU to AR space (north = -Z with no yaw offset)', () => {
    const north = enuToAr(0, 10, 0);
    expect(north.x).toBeCloseTo(0);
    expect(north.z).toBeCloseTo(-10);
    const east = enuToAr(10, 0, 0);
    expect(east.x).toBeCloseTo(10);
    // Phone facing east at AR yaw 0 → yawOffset 90: something east appears straight ahead.
    const ahead = enuToAr(10, 0, 90);
    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.z).toBeCloseTo(-10);
    const back = arToEnu(ahead.x, ahead.z, 90);
    expect(back.x).toBeCloseTo(10);
    expect(back.y).toBeCloseTo(0);
  });
});

describe('items & loot', () => {
  it('has unique ids and valid lookups', () => {
    const ids = ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(getItem('squall').name).toBe('Squall');
  });

  it('shifts rarity weights upward with luck', () => {
    const share = (luck: number) => {
      const w = rarityWeights(luck);
      const total = w.reduce((n, [, x]) => n + x, 0);
      return w.find(([r]) => r === 'legendary')![1] / total;
    };
    expect(share(3)).toBeGreaterThan(share(0) * 3);
  });

  it('respects chest rarity floors and vault guarantees', () => {
    const rng = createRng(42);
    for (let i = 0; i < 50; i++) {
      for (const item of rollChest(rng, 'armored', 0)) expect(item.rarity).not.toBe('common');
      const vault = rollChest(rng, 'vault', 2);
      expect(vault.some((it) => it.rarity === 'epic' || it.rarity === 'legendary')).toBe(true);
    }
  });
});

describe('map generation', () => {
  it('is deterministic for a seed', () => {
    const a = generateMap(1234, DEFAULT_SETTINGS, 2);
    const b = generateMap(1234, DEFAULT_SETTINGS, 2);
    expect(a).toEqual(b);
  });

  it('places chests inside the circle and scales with players', () => {
    for (const radius of [15, 25, 60, 150]) {
      const map = generateMap(7, { ...DEFAULT_SETTINGS, radius }, 3);
      expect(map.chests.length).toBe(chestCountFor(radius, 3) + (map.threat >= 3 ? 0 : 0));
      for (const c of map.chests) expect(Math.hypot(c.pos.x, c.pos.y)).toBeLessThanOrEqual(radius);
    }
    expect(threatFor(25, 1)).toBe(2);
    expect(threatFor(25, 5)).toBe(4);
  });

  it('hides exactly one vault key when there is a vault', () => {
    const map = generateMap(99, { ...DEFAULT_SETTINGS, radius: 100 }, 2);
    expect(map.chests.filter((c) => c.kind === 'vault')).toHaveLength(1);
    const keys = map.chests.flatMap((c) => c.items).filter((i) => i.defId === 'vault_key');
    expect(keys).toHaveLength(1);
    expect(map.bots.some((b) => b.kind === 'warden')).toBe(true);
  });
});

describe('combat & inventory', () => {
  it('applies Mk tier and attachments', () => {
    const base = weaponStats({ uid: 'a', defId: 'squall', rarity: 'rare', tier: 1, qty: 1 });
    const modded = weaponStats(
      { uid: 'a', defId: 'squall', rarity: 'epic', tier: 2, qty: 1, attachments: { optic: 'o', mag: 'm' } },
      [
        { uid: 'o', defId: 'pinhole_sight', rarity: 'rare', tier: 2, qty: 1 },
        { uid: 'm', defId: 'fat_mag', rarity: 'uncommon', tier: 1, qty: 1 },
      ],
    );
    expect(modded.damage).toBeGreaterThan(base.damage);
    expect(modded.range).toBeCloseTo(base.range * 1.2);
    expect(modded.magSize).toBeGreaterThan(base.magSize);
    expect(damageAt(base, base.range + 1)).toBe(0);
  });

  it('shield absorbs before hp', () => {
    expect(applyDamage({ hp: 100, shield: 10 }, 25)).toEqual({ hp: 85, shield: 0 });
  });

  it('stacks, caps, consumes and splits', () => {
    const { list, overflow } = addItems([], [
      { defId: 'rusty_gear', rarity: 'common', tier: 1, qty: 2 },
      { defId: 'rusty_gear', rarity: 'common', tier: 1, qty: 3 },
      { defId: 'teapot', rarity: 'common', tier: 1, qty: 1 },
      { defId: 'hatpin', rarity: 'uncommon', tier: 1, qty: 1 },
    ], 2);
    expect(list).toHaveLength(2);
    expect(list[0].qty).toBe(5);
    expect(overflow).toHaveLength(1);
    expect(consumeDef(list, 'rusty_gear', 6)).toBeNull();
    expect(consumeDef(list, 'rusty_gear', 4)![0].qty).toBe(1);
    const { kept, dropped } = splitForDowned(list);
    expect(kept.reduce((n, s) => n + s.qty, 0)).toBe(3);
    expect(dropped.reduce((n, s) => n + s.qty, 0)).toBe(3);
  });
});

describe('raid flow', () => {
  const t0 = 1_000_000;
  const lobby = () => {
    let s = createLobby({ code: 'ABCD', hostId: 'p1', seed: 555, center, settings: DEFAULT_SETTINGS, now: t0 });
    s = applyIntent(s, 'p1', { type: 'join', name: 'Dad', team: 'ember', loadout, pos: { x: 0, y: 0 } }, t0);
    s = applyIntent(s, 'p2', { type: 'join', name: 'Kiddo', team: 'tide', loadout, pos: { x: 3, y: 0 } }, t0);
    return s;
  };

  it('rejects joins from outside the area', () => {
    const s = applyIntent(lobby(), 'p3', { type: 'join', name: 'Far', team: 'tide', loadout, pos: { x: 500, y: 0 } }, t0);
    expect(Object.keys(s.players)).toHaveLength(2);
  });

  it('opens chests only within range and puts loot in the backpack', () => {
    let s = startRaid(lobby(), t0);
    const chest = s.chests.find((c) => !c.locked)!;
    const far = { x: chest.pos.x + OPEN_RANGE + 5, y: chest.pos.y };
    s = applyIntent(s, 'p1', { type: 'move', pos: far, heading: 0 }, t0 + 100);
    expect(applyIntent(s, 'p1', { type: 'openChest', chestId: chest.id }, t0 + 200)).toBe(s);
    s = applyIntent(s, 'p1', { type: 'move', pos: chest.pos, heading: 0 }, t0 + 300);
    s = applyIntent(s, 'p1', { type: 'openChest', chestId: chest.id }, t0 + 400);
    expect(s.chests.find((c) => c.id === chest.id)!.opened).toBe(true);
    expect(s.players.p1.backpack.length).toBeGreaterThan(0);
  });

  it('lets players shoot bots and score takedowns', () => {
    let s = startRaid(lobby(), t0);
    const bot = s.bots[0];
    s = applyIntent(s, 'p1', { type: 'move', pos: { x: bot.pos.x, y: bot.pos.y - 3 }, heading: 0 }, t0);
    let now = t0;
    for (let i = 0; i < 40 && s.bots.some((b) => b.id === bot.id); i++) {
      now += 600;
      s = applyIntent(s, 'p1', { type: 'fire', botId: bot.id }, now);
    }
    expect(s.bots.some((b) => b.id === bot.id)).toBe(false);
    expect(s.players.p1.takedowns).toBe(1);
  });

  it('runs to the end, extracting players at the beacon', () => {
    let s = startRaid(lobby(), t0);
    let now = t0;
    while (s.phase === 'live' && now < t0 + 30 * 60 * 1000) {
      now += 500;
      // Wait at camp (reboot there if a bot gets you), then run to the beacon once it's live.
      const me = s.players.p1;
      const goal = me.downed || now < s.beaconRevealAt ? s.camps.ember : s.beacon;
      s = applyIntent(s, 'p1', { type: 'move', pos: goal, heading: 0 }, now);
      s = tick(s, now);
    }
    expect(s.phase).toBe('ended');
    const results = raidResults(s);
    expect(results.find((r) => r.playerId === 'p1')!.extracted).toBe(true);
    expect(results.find((r) => r.playerId === 'p2')!.extracted).toBe(false);
  });
});

describe('combat events & in-raid inventory', () => {
  const t0 = 2_000_000;
  const raid = () => {
    let s = createLobby({ code: 'WXYZ', hostId: 'p1', seed: 99, center, settings: DEFAULT_SETTINGS, now: t0 });
    s = applyIntent(s, 'p1', { type: 'join', name: 'Dad', team: 'ember', loadout, pos: { x: 0, y: 0 } }, t0);
    return startRaid(s, t0);
  };

  it('emits a shot event with hits, then a takedown with its position', () => {
    let s = raid();
    const bot = s.bots[0];
    s = applyIntent(s, 'p1', { type: 'move', pos: { x: bot.pos.x, y: bot.pos.y - 3 }, heading: 0 }, t0);
    s = applyIntent(s, 'p1', { type: 'fire', botId: bot.id }, t0 + 600);
    const shot = s.events.find((e) => e.kind === 'shot')!;
    expect(shot.defId).toBe('teapot');
    expect(shot.hits![0]).toMatchObject({ botId: bot.id, killed: false });
    let now = t0 + 600;
    while (s.bots.some((b) => b.id === bot.id)) {
      now += 600;
      s = applyIntent(s, 'p1', { type: 'fire', botId: bot.id }, now);
    }
    const down = s.events.find((e) => e.kind === 'takedown')!;
    expect(down.botKind).toBe(bot.kind);
    expect(down.to).toEqual(expect.objectContaining({ x: expect.any(Number) }));
    // Emptying the mag triggers a reload event.
    s.players.p1.ammo = 1;
    s = applyIntent(s, 'p1', { type: 'fire' }, now + 2000);
    expect(s.events.some((e) => e.kind === 'reload')).toBe(true);
    expect(s.players.p1.reloadUntil).toBeGreaterThan(now + 2000);
  });

  it('bots spot you, wind up, then fire discrete shots', () => {
    let s = raid();
    s.bots = [s.bots.find((b) => b.kind !== 'bulwark' && b.kind !== 'warden') ?? s.bots[0]];
    const bot = s.bots[0];
    s = applyIntent(s, 'p1', { type: 'move', pos: { x: bot.pos.x, y: bot.pos.y + 1 }, heading: 180 }, t0);
    let now = t0;
    for (let i = 0; i < 12; i++) {
      now += 250;
      s = applyIntent(s, 'p1', { type: 'move', pos: { x: s.bots[0].pos.x, y: s.bots[0].pos.y + 1 }, heading: 180 }, now);
      s = tick(s, now);
    }
    expect(s.events.some((e) => e.kind === 'botAlert' && e.playerId === 'p1')).toBe(true);
    const shots = s.events.filter((e) => e.kind === 'botShot');
    expect(shots.length).toBeGreaterThan(0);
    expect(shots[0].amount).toBeGreaterThan(0);
    expect(shots[0].from).toBeDefined();
  });

  it('swaps in found weapons, keeps brought gear safe, and banks only found gear', () => {
    let s = raid();
    s.players.p1.backpack = [
      { uid: 'found1', defId: 'squall', rarity: 'rare', tier: 2, qty: 1 },
      { uid: 'found2', defId: 'riot_lid', rarity: 'rare', tier: 1, qty: 1 },
      { uid: 'found3', defId: 'golden_spork', rarity: 'epic', tier: 1, qty: 1 },
    ];
    s = applyIntent(s, 'p1', { type: 'equip', uid: 'found1' }, t0 + 10);
    expect(s.players.p1.loadout.weapon!.uid).toBe('found1');
    expect(s.players.p1.stowed.map((x) => x.uid)).toContain('w1');
    s = applyIntent(s, 'p1', { type: 'equip', uid: 'found2' }, t0 + 20);
    expect(s.players.p1.maxShield).toBe(60);
    s = applyIntent(s, 'p1', { type: 'drop', uid: 'found3' }, t0 + 30);
    expect(s.players.p1.backpack).toHaveLength(0);
    expect(s.chests.some((c) => c.kind === 'scrap' && c.items[0].defId === 'golden_spork')).toBe(true);
    // Brought gear can't be dropped.
    expect(applyIntent(s, 'p1', { type: 'drop', uid: 'w1' }, t0 + 40)).toBe(s);

    s.players.p1.extracted = true;
    const banked = raidResults(s)[0].banked.map((b) => b.uid);
    expect(banked).toEqual(expect.arrayContaining(['found1', 'found2']));
    expect(banked).not.toContain('w1');
    expect(banked).not.toContain('s1');
  });
});

import { makeAnchor, predictedEnu, shouldReanchor, toAr } from '../../ar/anchor';

describe('AR anchoring', () => {
  it('places map points relative to the camera and predicts position from odometry', () => {
    const a = makeAnchor({ x: 10, y: 10 }, [0, 0, 0], [0, 0, -1], 0, true, 0);
    // A chest 5 m north of the player is 5 m along -Z, on the ground.
    const p = toAr(a, { x: 10, y: 15 });
    expect(p[0]).toBeCloseTo(0);
    expect(p[2]).toBeCloseTo(-5);
    expect(p[1]).toBeLessThan(0);
    // Walk 3 m east in AR → predicted map position moves 3 m east.
    const pred = predictedEnu(a, [3, 0, 0]);
    expect(pred.x).toBeCloseTo(13);
    expect(pred.y).toBeCloseTo(10);
    expect(shouldReanchor(a, [3, 0, 0], { x: 13, y: 10 }, 4)).toBe(false);
    expect(shouldReanchor(a, [3, 0, 0], { x: 25, y: 10 }, 4)).toBe(true);
    expect(shouldReanchor(a, [3, 0, 0], { x: 25, y: 10 }, 30)).toBe(false);
  });

  it('uses the compass offset when AR space is not north-aligned', () => {
    // Phone faces east (heading 90) while AR forward is -Z (yaw 0).
    const a = makeAnchor({ x: 0, y: 0 }, [0, 0, 0], [0, 0, -1], 90, false, 0);
    const east = toAr(a, { x: 4, y: 0 });
    expect(east[0]).toBeCloseTo(0);
    expect(east[2]).toBeCloseTo(-4);
  });
});
