import { walkable } from '../../game/layout';
import {
  RoomFrame,
  Vec3,
  addSighting,
  arToRoom,
  frameFromPose,
  frameFromSightings,
  localToWorld,
  markerYawDeg,
  roomHeadingDeg,
  roomToAr,
} from '../frame';
import { cellIndex, gridBlocked, pointInPolygon, rle, unrle } from '../geom';
import { planeToRoom } from '../observe';
import { planHouseRaid, roomAt } from '../planner';
import { ObjectDetection, PlaneObservation } from '../types';
import { fuseObjects, mergePlanes, understandHouse } from '../understand';

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function floorPlane(id: string, x0: number, y0: number, x1: number, y1: number, h = 0): PlaneObservation {
  return {
    id,
    alignment: 'horizontal',
    center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, h },
    corners: [
      { x: x0, y: y0, h },
      { x: x1, y: y0, h },
      { x: x1, y: y1, h },
      { x: x0, y: y1, h },
    ],
    area: (x1 - x0) * (y1 - y0),
  };
}

function wallPlane(id: string, ax: number, ay: number, bx: number, by: number): PlaneObservation {
  return {
    id,
    alignment: 'vertical',
    center: { x: (ax + bx) / 2, y: (ay + by) / 2, h: 1.2 },
    corners: [
      { x: ax, y: ay, h: 0 },
      { x: bx, y: by, h: 0 },
      { x: bx, y: by, h: 2.4 },
      { x: ax, y: ay, h: 2.4 },
    ],
    area: Math.hypot(bx - ax, by - ay) * 2.4,
  };
}

function seen(label: string, x: number, y: number, n = 3, conf = 0.7, h = 0.5): ObjectDetection[] {
  const jitter = [
    [0.05, -0.04],
    [-0.06, 0.03],
    [0.02, 0.07],
    [-0.03, -0.05],
  ];
  return Array.from({ length: n }, (_, i) => ({
    label,
    confidence: conf,
    pos: { x: x + jitter[i % 4][0], y: y + jitter[i % 4][1], h },
    at: 1000 + i * 100,
  }));
}

/**
 * Bedroom  x∈[-1,4]   y∈[-1,4]  (bed, dresser)
 * Dining   x∈[4,10]   y∈[-1,4]  (dining table + 3 chairs, stove) — doorway gap in the x=4 wall
 * Bathroom x∈[10,12.5] y∈[-1,2] (toilet) — fully walled off
 */
function housePlanes(): PlaneObservation[] {
  return [
    floorPlane('f1', -1, -1, 4, 4),
    floorPlane('f2', 4, -1, 10, 4),
    floorPlane('f3', 10, -1, 12.5, 2),
    floorPlane('table', 6.3, 1.1, 7.7, 1.9, 0.75),
    floorPlane('ceiling', -1, -1, 4, 4, 2.4),
    wallPlane('wW', -1, -1, -1, 4),
    wallPlane('wN', -1, 4, 10, 4),
    wallPlane('wS', -1, -1, 12.5, -1),
    wallPlane('wMid', 4, -1, 4, 2.5),
    wallPlane('wBath', 10, -1, 10, 4),
    wallPlane('wE', 12.5, -1, 12.5, 2),
  ];
}

function houseDetections(): ObjectDetection[] {
  return [
    ...seen('bed', 1.0, 2.8),
    ...seen('dresser', 3.3, 0.2),
    ...seen('dining table', 7.0, 1.5, 4, 0.8, 0.75),
    ...seen('chair', 6.1, 1.5),
    ...seen('chair', 7.9, 1.5),
    ...seen('chair', 7.0, 0.5),
    ...seen('stove', 8.8, 3.4),
    ...seen('toilet', 11.5, 1.2),
  ];
}

const house = () => understandHouse(housePlanes(), houseDetections(), { id: 'h1', name: 'Test House', platform: 'test', now: 1 });

// ---------------------------------------------------------------------------
// Frame math
// ---------------------------------------------------------------------------

describe('room frame', () => {
  const frames: RoomFrame[] = [
    { origin: [0, 0, 0], yawDeg: 0, samples: 1, at: 0 },
    { origin: [1.2, -1.4, -3.3], yawDeg: 37, samples: 1, at: 0 },
    { origin: [-5, -1.1, 2], yawDeg: 251.5, samples: 1, at: 0 },
  ];

  it('round-trips room ↔ AR', () => {
    for (const f of frames) {
      for (const p of [
        { x: 0, y: 0 },
        { x: 3.2, y: -1.5 },
        { x: -7, y: 4.4 },
      ]) {
        const ar = roomToAr(f, p, 0.75);
        const back = arToRoom(f, ar);
        close(back.x, p.x);
        close(back.y, p.y);
        close(back.h, 0.75);
      }
      const back = roomToAr(f, arToRoom(f, [2, 0.3, -9]), arToRoom(f, [2, 0.3, -9]).h);
      close(back[0], 2);
      close(back[1], 0.3);
      close(back[2], -9);
    }
  });

  it('room axes follow the card: +x = card right edge, +y = card local +Z', () => {
    const pos: Vec3 = [0.5, -1.3, -2];
    for (const yaw of [0, 30, 135, 290]) {
      const rot: Vec3 = [0, yaw, 0];
      const f = frameFromPose(pos, rot, 0)!;
      expect(f).not.toBeNull();
      close(f.yawDeg, yaw % 360, 1e-6);
      const right = localToWorld(pos, rot, [1, 0, 0]);
      const down = localToWorld(pos, rot, [0, 0, 1]);
      const rx = roomToAr(f, { x: 1, y: 0 });
      const ry = roomToAr(f, { x: 0, y: 1 });
      for (let k = 0; k < 3; k++) {
        close(rx[k], right[k]);
        close(ry[k], down[k]);
      }
    }
  });

  it('rejects a tilted card and keeps yaw-only for small tilts', () => {
    expect(markerYawDeg([60, 0, 0])).toBeNull();
    expect(markerYawDeg([0, 0, 70])).toBeNull();
    const y = markerYawDeg([4, 45, -3]);
    expect(y).not.toBeNull();
    expect(Math.abs(y! - 45)).toBeLessThan(5);
  });

  it('heading is compass-style in the room (0 = +y, 90 = +x)', () => {
    const f = frames[1];
    const fwdToX: Vec3 = (() => {
      const a = roomToAr(f, { x: 1, y: 0 });
      return [a[0] - f.origin[0], 0, a[2] - f.origin[2]];
    })();
    const fwdToY: Vec3 = (() => {
      const a = roomToAr(f, { x: 0, y: 1 });
      return [a[0] - f.origin[0], -0.3, a[2] - f.origin[2]];
    })();
    close(roomHeadingDeg(f, fwdToX), 90, 1e-6);
    close(roomHeadingDeg(f, fwdToY) % 360, 0, 1e-6);
  });

  it('averages sightings (circular yaw) and resets when the card moves', () => {
    let w = addSighting([], { position: [0, 0, 0], yawDeg: 359, at: 0 });
    w = addSighting(w, { position: [0.02, 0, 0], yawDeg: 1, at: 100 });
    w = addSighting(w, { position: [0.01, 0, 0], yawDeg: 0, at: 200 });
    const f = frameFromSightings(w)!;
    expect(f.samples).toBe(3);
    expect(Math.min(f.yawDeg, 360 - f.yawDeg)).toBeLessThan(1e-6 + 0.01);
    close(f.origin[0], 0.01);
    // Moved 2 m: old sightings dropped.
    w = addSighting(w, { position: [2, 0, 0], yawDeg: 90, at: 300 });
    const g = frameFromSightings(w)!;
    expect(g.samples).toBe(1);
    close(g.yawDeg, 90);
  });

  it('converts a Viro plane anchor into the room frame', () => {
    const f: RoomFrame = { origin: [1, -1, -2], yawDeg: 90, samples: 1, at: 0 };
    // A 2 × 1 m floor plane whose anchor sits 1 m along room +x.
    const anchorPos = roomToAr(f, { x: 1, y: 0 }, 0);
    const obs = planeToRoom(f, { anchorId: 'p1', type: 'plane', position: anchorPos, rotation: [0, 90, 0], center: [0, 0, 0], width: 2, height: 1, alignment: 'Horizontal' })!;
    expect(obs.alignment).toBe('horizontal');
    close(obs.center.x, 1);
    close(obs.center.y, 0);
    close(obs.center.h, 0);
    close(obs.area, 2);
    const xs = obs.corners.map((c) => c.x);
    close(Math.max(...xs) - Math.min(...xs), 2); // same yaw as the frame → extents line up
  });
});

// ---------------------------------------------------------------------------
// Understanding
// ---------------------------------------------------------------------------

describe('understand', () => {
  it('merges overlapping floor planes into one floor with the union area', () => {
    const m = mergePlanes([floorPlane('a', 0, 0, 3, 3), floorPlane('b', 1, 0, 4, 3)]);
    expect(m.floors).toHaveLength(1);
    close(m.floorArea, 12, 0.01);
  });

  it('finds raised surfaces, ignores the ceiling, and orients walls into the room', () => {
    const m = mergePlanes([floorPlane('f', 0, 0, 4, 4), floorPlane('t', 1, 1, 2, 2, 0.74), floorPlane('c', 0, 0, 4, 4, 2.4), wallPlane('w', 0, 0, 0, 4)]);
    expect(m.surfaces).toHaveLength(1);
    expect(m.surfaces[0].kind).toBe('table');
    expect(m.walls).toHaveLength(1);
    close(m.walls[0].normal.x, 1); // floor is on +x of the x=0 wall
    close(m.walls[0].normal.y, 0);
  });

  it('merges collinear pieces of the same wall', () => {
    const m = mergePlanes([floorPlane('f', 0, 0, 6, 4), wallPlane('w1', 0, 4, 2.5, 4), wallPlane('w2', 2.3, 4.05, 6, 4.02)]);
    expect(m.walls).toHaveLength(1);
    expect(Math.hypot(m.walls[0].b.x - m.walls[0].a.x, m.walls[0].b.y - m.walls[0].a.y)).toBeGreaterThan(5.9);
    expect(m.walls[0].normal.y).toBeLessThan(-0.99);
  });

  it('fuses detections into objects by label and distance', () => {
    const dets = [
      ...seen('dresser', 2, 2, 3),
      ...seen('chair', 5, 5, 2),
      { label: 'bed', confidence: 0.3, pos: { x: 9, y: 9, h: 0.4 }, at: 5 }, // lone weak hit: noise
      ...seen('couch', 0, 6, 2, 0.8),
      { label: 'bed', confidence: 0.5, pos: { x: 0.1, y: 6.1, h: 0.4 }, at: 9 }, // label confusion
    ];
    const objs = fuseObjects(dets);
    expect(objs.map((o) => o.kind).sort()).toEqual(['chair', 'dresser', 'sofa']);
    const dresser = objs.find((o) => o.kind === 'dresser')!;
    expect(Math.hypot(dresser.center.x - 2, dresser.center.y - 2)).toBeLessThan(0.1);
    expect(dresser.size).toMatchObject({ w: 1.0, d: 0.5 });
    expect(dresser.sightings).toBe(3);
    const sofa = objs.find((o) => o.kind === 'sofa')!;
    expect(sofa.sightings).toBe(3);
  });

  it('infers and labels rooms; bathrooms are excluded by default', () => {
    const map = house();
    const kinds = map.rooms.map((r) => r.kind).sort();
    expect(kinds).toEqual(['bathroom', 'bedroom', 'dining']);
    expect(map.rooms.find((r) => r.kind === 'bathroom')!.excluded).toBe(true);
    expect(map.rooms.find((r) => r.kind === 'bedroom')!.excluded).toBe(false);
    const bed = map.objects.find((o) => o.kind === 'bed')!;
    expect(map.rooms.find((r) => r.id === bed.roomId)!.kind).toBe('bedroom');
    // A stove buffer is a default no-go zone.
    expect(map.noGo.some((z) => z.reason === 'stove')).toBe(true);
    expect(map.roomCells.length).toBe(map.grid.w * map.grid.h);
    expect(JSON.stringify(map).length).toBeLessThan(20_000);
  });

  it('splits an open-plan floor (no walls) by far-apart object groups', () => {
    const map = understandHouse([floorPlane('f', 0, 0, 12, 4)], [...seen('bed', 1, 2), ...seen('sofa', 10.5, 2)], { id: 'x', now: 1 });
    expect(map.rooms.map((r) => r.kind).sort()).toEqual(['bedroom', 'living']);
  });

  it('grid blocks furniture and keeps open floor walkable', () => {
    const map = house();
    const bed = map.objects.find((o) => o.kind === 'bed')!;
    expect(walkable(map.grid, bed.center)).toBe(false);
    expect(walkable(map.grid, { x: 2.0, y: 1.5 })).toBe(true);
    expect(walkable(map.grid, { x: 30, y: 30 })).toBe(false);
    const i = cellIndex(map.grid, { x: 7, y: 1.5 });
    expect(gridBlocked(map.grid, i)).toBe(true); // dining table
  });

  it('run-length encodes grids losslessly', () => {
    const map = house();
    expect(unrle(rle(map.grid.bits))).toBe(map.grid.bits);
    expect(unrle(rle(map.roomCells))).toBe(map.roomCells);
    expect(rle(map.grid.bits).length).toBeLessThan(map.grid.bits.length);
  });
});

// ---------------------------------------------------------------------------
// Planner
// ---------------------------------------------------------------------------

describe('planHouseRaid', () => {
  const map = house();
  const plan = planHouseRaid(map, { seed: 1234, players: 3 });

  it('is deterministic for a seed', () => {
    expect(JSON.stringify(planHouseRaid(map, { seed: 1234, players: 3 }))).toBe(JSON.stringify(plan));
    expect(JSON.stringify(planHouseRaid(map, { seed: 99, players: 3 }).chestSpots)).not.toBe(JSON.stringify(plan.chestSpots));
    expect(plan.kind).toBe('house');
    expect(plan.name).toBe('Test House');
  });

  it('places caches with reasons, zones and heights', () => {
    expect(plan.chestSpots.length).toBeGreaterThanOrEqual(4);
    for (const s of plan.chestSpots) {
      expect(s.reason.length).toBeGreaterThan(5);
      expect([0, 1, 2]).toContain(s.zone);
      expect(s.height).toBeLessThanOrEqual(1.2);
    }
    expect(plan.chestSpots.some((s) => s.zone === 2)).toBe(true);
    expect(plan.chestSpots.some((s) => /dresser|bed|dining table|chair/.test(s.reason))).toBe(true);
    // Spread across both playable rooms.
    const rooms = new Set(plan.chestSpots.map((s) => roomAt(map, s.pos)?.kind));
    expect(rooms.has('bedroom')).toBe(true);
    expect(rooms.has('dining')).toBe(true);
  });

  it('respects excluded rooms and no-go zones', () => {
    for (const s of plan.chestSpots) {
      expect(roomAt(map, s.pos)?.excluded).toBe(false);
      for (const z of map.noGo) expect(pointInPolygon(s.pos, z.outline)).toBe(false);
    }
    for (const p of [...plan.botSpawns, ...plan.groundSpawns, plan.beacon, plan.camps.ember, plan.camps.tide]) {
      expect(roomAt(map, p)?.excluded).toBe(false);
    }
    // Un-excluding the bathroom lets it hold things again.
    const open = { ...map, rooms: map.rooms.map((r) => ({ ...r, excluded: false })) };
    const plan2 = planHouseRaid(open, { seed: 1234, players: 3, chests: 20 });
    expect(plan2.grid!.bits).not.toBe(plan.grid!.bits);
  });

  it('keeps caches at least 1.5 m apart', () => {
    const s = plan.chestSpots;
    for (let i = 0; i < s.length; i++)
      for (let j = i + 1; j < s.length; j++) expect(Math.hypot(s[i].pos.x - s[j].pos.x, s[i].pos.y - s[j].pos.y)).toBeGreaterThanOrEqual(1.5 - 1e-9);
  });

  it('puts the two camps in different rooms, far apart', () => {
    const a = roomAt(map, plan.camps.ember);
    const b = roomAt(map, plan.camps.tide);
    expect(a && b && a.id !== b.id).toBe(true);
    expect(Math.hypot(plan.camps.ember.x - plan.camps.tide.x, plan.camps.ember.y - plan.camps.tide.y)).toBeGreaterThan(4);
  });

  it('wall spawns sit on walls with unit inward normals', () => {
    expect(plan.wallSpawns.length).toBeGreaterThan(2);
    for (const w of plan.wallSpawns) {
      close(Math.hypot(w.normal.x, w.normal.y), 1, 0.01);
      const inside = { x: w.pos.x + w.normal.x * 0.5, y: w.pos.y + w.normal.y * 0.5 };
      expect(roomAt(map, inside)).not.toBeNull();
    }
    for (let i = 0; i < plan.wallSpawns.length; i++)
      for (let j = i + 1; j < plan.wallSpawns.length; j++) {
        const a = plan.wallSpawns[i].pos;
        const b = plan.wallSpawns[j].pos;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 - 1e-9);
      }
  });

  it('has an arena, beacon, spawns and a bounding radius', () => {
    expect(plan.arena.radius).toBeGreaterThan(0.5);
    expect(walkable(plan.grid, plan.arena.center)).toBe(true);
    expect(walkable(plan.grid, plan.beacon)).toBe(true);
    expect(plan.botSpawns.length).toBeGreaterThanOrEqual(3);
    expect(plan.groundSpawns.length).toBeGreaterThan(0);
    for (const p of plan.groundSpawns) expect(walkable(plan.grid, p)).toBe(true);
    for (const r of map.rooms) for (const v of r.floor) expect(Math.hypot(v.x, v.y)).toBeLessThanOrEqual(plan.radius + 1e-9);
  });

  it('works with only a floor and no objects', () => {
    const bare = understandHouse([floorPlane('f', -2, -2, 4, 3)], [], { id: 'b', now: 1 });
    expect(bare.objects).toHaveLength(0);
    const p = planHouseRaid(bare, { seed: 7, players: 2 });
    expect(p.chestSpots.length).toBeGreaterThanOrEqual(3);
    expect(p.chestSpots.every((s) => /corner|open/.test(s.reason))).toBe(true);
    expect(p.chestSpots.some((s) => /corner/.test(s.reason))).toBe(true);
    expect(Math.hypot(p.camps.ember.x - p.camps.tide.x, p.camps.ember.y - p.camps.tide.y)).toBeGreaterThan(3);
    expect(p.wallSpawns.length).toBeGreaterThan(0);
  });

  it('falls back to a 4 × 4 m play area when no floor was scanned', () => {
    const none = understandHouse([], [], { id: 'n', now: 1 });
    expect(none.capture).toBe('manual');
    expect(none.floorArea).toBeGreaterThan(10);
    expect(planHouseRaid(none, { seed: 1, players: 1 }).chestSpots.length).toBeGreaterThan(0);
  });
});

describe('planHouseRaid: host edits', () => {
  const map = house();
  const base = planHouseRaid(map, { seed: 1234, players: 3 });
  const inRect = (p: { x: number; y: number }, x0: number, y0: number, x1: number, y1: number) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;

  it('always includes manual caches on playable floor and drops ones off it', () => {
    const spot = { x: 1.5, y: 3.2 }; // bedroom floor
    const bath = map.rooms.find((r) => r.excluded)!.centroid; // switched-off room
    const edited = { ...map, manualCaches: [spot, bath, { x: 50, y: 50 }] };
    const p = planHouseRaid(edited, { seed: 1234, players: 3 });
    const hit = p.chestSpots.find((s) => Math.hypot(s.pos.x - spot.x, s.pos.y - spot.y) < 0.01);
    expect(hit?.reason).toMatch(/placed by the host/);
    expect(p.chestSpots.some((s) => Math.hypot(s.pos.x - bath.x, s.pos.y - bath.y) < 0.01)).toBe(false);
    expect(p.chestSpots.some((s) => s.pos.x > 40)).toBe(false);
    // Even when they exceed the requested count.
    const many = { ...map, manualCaches: [spot, { x: 7, y: 3.3 }, { x: 0, y: 0.5 }] };
    expect(planHouseRaid(many, { seed: 1, players: 1, chests: 1 }).chestSpots.length).toBe(3);
  });

  it('keeps caches and spawns out of host no-go rectangles', () => {
    const [x0, y0, x1, y1] = [-1, -1, 4, 1.5];
    const rect = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const edited = { ...map, noGo: [...map.noGo, { outline: rect, reason: 'user' as const }], manualCaches: [{ x: 1, y: 0 }] };
    const p = planHouseRaid(edited, { seed: 1234, players: 3 });
    expect(p.chestSpots.length).toBeGreaterThan(0);
    for (const s of p.chestSpots) expect(inRect(s.pos, x0, y0, x1, y1)).toBe(false);
    for (const s of [...p.botSpawns, ...p.groundSpawns, ...p.wallSpawns.map((w) => w.pos), p.beacon, p.camps.ember, p.camps.tide])
      expect(inRect(s, x0 + 0.01, y0 + 0.01, x1 - 0.01, y1 - 0.01)).toBe(false);
  });

  it('never re-places a removed cache spot, and round-trips edits through packing', () => {
    const gone = base.chestSpots.slice(0, 2).map((s) => s.pos);
    const edited = { ...map, removedCaches: gone, manualCaches: [{ x: 1.5, y: 3.2 }] };
    const p = planHouseRaid(edited, { seed: 1234, players: 3 });
    for (const g of gone) for (const s of p.chestSpots) expect(Math.hypot(s.pos.x - g.x, s.pos.y - g.y)).toBeGreaterThanOrEqual(0.6);
    const { packHouse, unpackHouse } = require('../pipeline');
    expect(unpackHouse(JSON.parse(JSON.stringify(packHouse(edited))))).toEqual(edited);
  });
});

describe('lobby packing', () => {
  it('packs a HouseMap and layout for the wire and restores them exactly', () => {
    const { packHouse, unpackHouse, packLayout, unpackLayout, planForRaid } = require('../pipeline');
    const map = house();
    const packed = packHouse(map);
    expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(map).length);
    expect(unpackHouse(JSON.parse(JSON.stringify(packed)))).toEqual(map);
    const layout = planForRaid(map, { seed: 5, players: 2 });
    expect(unpackLayout(JSON.parse(JSON.stringify(packLayout(layout))))).toEqual(layout);
  });
});
