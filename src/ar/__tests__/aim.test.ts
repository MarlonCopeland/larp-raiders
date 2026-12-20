import { Bot, Boss, RaidState } from '../../game/types';
import { RoomFrame } from '../../house/frame';
import { aimCandidates, bossWeakSpots, pickAim } from '../aim';
import { Vec3 } from '../anchor';
import { bearingVec, housePlacement, yardPlacement, yawToward } from '../placement';

const frame: RoomFrame = { origin: [1, 0, -2], yawDeg: 30, samples: 5, at: 1 };
const anchor = { enu0: { x: 10, y: 5 }, cam0: [0, 1.2, 0] as Vec3, yawOffset: 20, at: 1 };

describe('placement', () => {
  it('house: place and toMap round-trip, floor at the card', () => {
    const pl = housePlacement(frame);
    const p = pl.place({ x: 2, y: -3 }, 0.5);
    expect(p[1]).toBeCloseTo(0.5);
    const back = pl.toMap(p);
    expect(back.x).toBeCloseTo(2);
    expect(back.y).toBeCloseTo(-3);
    expect(pl.drawDistance).toBe(20);
  });

  it('yard: place and toMap round-trip; dir matches place deltas', () => {
    const pl = yardPlacement(anchor);
    const a = pl.place({ x: 12, y: 9 });
    const back = pl.toMap(a);
    expect(back.x).toBeCloseTo(12);
    expect(back.y).toBeCloseTo(9);
    const o = pl.place({ x: 10, y: 5 });
    const d = pl.dir({ x: 2, y: 4 });
    expect(a[0] - o[0]).toBeCloseTo(d[0]);
    expect(a[2] - o[2]).toBeCloseTo(d[2]);
    const m = pl.dirToMap(d);
    expect(m.x).toBeCloseTo(2);
    expect(m.y).toBeCloseTo(4);
  });

  it('yawToward turns +Z onto the direction', () => {
    const pl = housePlacement(frame);
    const d = pl.dir(bearingVec(90));
    const yaw = (yawToward(d) * Math.PI) / 180;
    const l = Math.hypot(d[0], d[2]);
    expect(Math.sin(yaw)).toBeCloseTo(d[0] / l);
    expect(Math.cos(yaw)).toBeCloseTo(d[2] / l);
  });
});

function raidWith(bots: Bot[], boss: Boss | null = null): RaidState {
  return {
    settings: { radius: 25, durationSec: 600, pvp: false, difficulty: 'normal', mode: 'bossHunt', mapKind: 'house' },
    mode: 'bossHunt',
    players: { me: { id: 'me', pos: { x: 0, y: 0 }, team: 'ember', crew: 'ember' } as any },
    bots,
    boss,
    hazards: [],
    traps: [],
  } as unknown as RaidState;
}

const bot = (id: string, x: number, y: number, extra: Partial<Bot> = {}): Bot =>
  ({ id, kind: 'skitter', pos: { x, y }, home: { x, y }, hp: 40, maxHp: 45, mode: 'wander', carried: [], stunnedUntil: 0, nextAttackAt: 0, ...extra }) as Bot;

describe('crosshair aim', () => {
  const pl = housePlacement({ origin: [0, 0, 0], yawDeg: 0, samples: 1, at: 1 });
  const camPos: Vec3 = [0, 1.2, 0];

  it('picks the bot in front, ignores hidden and burrowed ones', () => {
    const ahead = pl.place({ x: 0, y: 5 }, 0.45);
    const fwd: Vec3 = [ahead[0] - camPos[0], ahead[1] - camPos[1], ahead[2] - camPos[2]];
    const raid = raidWith([bot('a', 0, 5), bot('b', 5, 0), bot('c', 0, 4, { hidden: true }), bot('d', 0, 3, { burrowedUntil: 99_999 })]);
    const aim = pickAim(aimCandidates(raid, 'me', 1000, pl, camPos), camPos, fwd);
    expect(aim).toEqual({ targetId: 'a', targetKind: 'bot', weakPoint: false });
  });

  it('returns null when nothing is near the crosshair', () => {
    const raid = raidWith([bot('a', 5, 0)]);
    const p = pl.place({ x: 0, y: 5 }, 1.2);
    const aim = pickAim(aimCandidates(raid, 'me', 0, pl, camPos), camPos, [p[0], 0, p[2]]);
    expect(aim).toBeNull();
  });

  it('flags a Hollow King reactor as a weak-point shot only while it is alive', () => {
    const boss = {
      id: 'hollow_king',
      pos: { x: 0, y: 8 },
      hp: 1000,
      maxHp: 1200,
      shield: 0,
      maxShield: 300,
      phase: 1,
      state: 'idle',
      weakOpen: false,
      invulnerable: false,
      reactors: [150, 0],
      damageBy: {},
    } as unknown as Boss;
    const spots = bossWeakSpots(boss, pl, camPos);
    expect(spots).toHaveLength(1);
    const s = spots[0].pos;
    const fwd: Vec3 = [s[0] - camPos[0], s[1] - camPos[1], s[2] - camPos[2]];
    const aim = pickAim(aimCandidates(raidWith([], boss), 'me', 0, pl, camPos), camPos, fwd);
    expect(aim).toEqual({ targetId: 'boss', targetKind: 'boss', weakPoint: true });
    // Body center is not a weak point.
    const c = pl.place(boss.pos, 1.0);
    const aim2 = pickAim(aimCandidates(raidWith([], boss), 'me', 0, pl, camPos), camPos, [c[0] - camPos[0], c[1] - camPos[1], c[2] - camPos[2]]);
    expect(aim2).toEqual({ targetId: 'boss', targetKind: 'boss', weakPoint: false });
  });

  it('does not target a burrowed Maw', () => {
    const boss = { id: 'maw', pos: { x: 0, y: 5 }, hp: 100, maxHp: 1600, state: 'burrowed', weakOpen: false } as unknown as Boss;
    const raid = raidWith([], boss);
    expect(aimCandidates(raid, 'me', 0, pl, camPos).some((c) => c.targetKind === 'boss')).toBe(false);
  });
});
