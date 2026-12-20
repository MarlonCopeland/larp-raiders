/**
 * End-to-end soak: every mode, with ambient spawns ON and simple "players" that wander,
 * shoot whatever is close and grab what they can. Each raid must end on its own within its
 * time budget, never produce NaN, and give every player a sane result.
 */
import { dist } from '../geo';
import { createRng } from '../rng';
import { applyIntent, createLobby, raidResults, startRaid, tick } from '../raid';
import { DEFAULT_SETTINGS, GameMode, Loadout, RaidState } from '../types';

const center = { lat: 39.7392, lon: -104.9903 };
const t0 = 9_000_000;
const loadout = (): Loadout => ({
  weapon: { uid: 'w', defId: 'teapot', rarity: 'common', tier: 1, qty: 1 },
  attachments: [],
  shield: { uid: 's', defId: 'cardboard_plate', rarity: 'common', tier: 1, qty: 1 },
  quick: [],
});

function finite(v: unknown, path: string, bad: string[]) {
  if (typeof v === 'number' && !Number.isFinite(v) && v !== Infinity) bad.push(path);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (bad.length < 5) finite(x, `${path}.${k}`, bad);
}

function soak(mode: GameMode, seed: number, extra: Partial<typeof DEFAULT_SETTINGS> = {}) {
  let s: RaidState = createLobby({ code: 'SOAK', hostId: 'a', seed, center, settings: { ...DEFAULT_SETTINGS, mode, ...extra }, now: t0 });
  const ids = ['a', 'b', 'c', 'd'];
  ids.forEach((id, i) => {
    s = applyIntent(s, id, { type: 'join', name: id, team: i % 2 ? 'tide' : 'ember', loadout: loadout(), pos: { x: i, y: -i }, level: 12 }, t0);
  });
  s = startRaid(s, t0);
  const rng = createRng(seed);
  let now = t0;
  const budget = 75 * 60_000; // longest mode plus slack
  while (s.phase === 'live' && now - t0 < budget) {
    now += 500;
    for (const id of ids) {
      const p = s.players[id];
      if (!p || p.downed || p.extracted || p.out) continue;
      // Revive a downed crewmate first, then head for the zone / relay / beacon, else wander.
      const downedMate = Object.values(s.players).find((m) => m.id !== id && m.downed && !m.out && m.team === p.team);
      const goal = downedMate
        ? downedMate.pos
        :
        s.zone && dist(p.pos, (s.zone.next ?? s.zone).center) > (s.zone.next ?? s.zone).radius * 0.6
          ? (s.zone.next ?? s.zone).center
          : s.relay && dist(p.pos, s.relay.pos) > 4
            ? s.relay.pos
          : s.beacon && s.beaconRevealAt !== undefined && now >= s.beaconRevealAt
            ? s.beacon
            : { x: p.pos.x + (rng.next() - 0.5) * 6, y: p.pos.y + (rng.next() - 0.5) * 6 };
      const d = dist(p.pos, goal) || 1;
      const step = Math.min(2, d);
      const pos = { x: p.pos.x + ((goal.x - p.pos.x) / d) * step, y: p.pos.y + ((goal.y - p.pos.y) / d) * step };
      s = applyIntent(s, id, { type: 'move', pos, heading: 0 }, now);
      if (downedMate && dist(downedMate.pos, pos) < 1.5) s = applyIntent(s, id, { type: 'revive', playerId: downedMate.id }, now);
      const near = s.bots.filter((b) => dist(b.pos, pos) < 12).sort((x, y) => dist(x.pos, pos) - dist(y.pos, pos))[0];
      const target = s.boss && !s.bossDefeated && dist(s.boss.pos, pos) < 14 ? 'boss' : near?.id;
      if (target === 'boss') s = applyIntent(s, id, { type: 'fire', targetKind: 'boss', targetId: 'boss', weakPoint: true }, now);
      else if (target) s = applyIntent(s, id, { type: 'fire', botId: target }, now);
      const chest = s.chests.find((c) => !c.opened && dist(c.pos, pos) < 2);
      if (chest) s = applyIntent(s, id, { type: 'openChest', chestId: chest.id }, now);
    }
    s = tick(s, now);
  }
  return { s, now };
}

const MODES: [GameMode, Partial<typeof DEFAULT_SETTINGS>][] = [
  ['extraction', {}],
  ['royale', { pvp: true }],
  ['bossHunt', { bossId: 'hollow_king' }],
  ['defense', {}],
  ['heist', {}],
];

describe('every mode ends on its own', () => {
  it.each(MODES)('%s', (mode, extra) => {
    for (const seed of [11, 29]) {
      const { s, now } = soak(mode, seed, extra);
      if (process.env.SOAK_LOG) {
        const res = raidResults(s);
        // eslint-disable-next-line no-console
        console.log(`${mode} seed ${seed}: ${Math.round((now - t0) / 60000)} min, extracted ${res.filter((r) => r.extracted).length}/4, won ${res.filter((r) => r.won).length}, boss ${s.bossDefeated ?? '-'}, xp ${res.map((r) => r.xpEarned).join('/')}, scrip ${res.map((r) => r.scripEarned).join('/')}, takedowns ${res.map((r) => r.takedowns).join('/')}`);
        if (s.relay) console.log(`  relay ${Math.round(s.relay.hp)} wave ${s.wave} downed ${Object.values(s.players).filter((p) => p.downed).length}`);
      }
      expect(s.phase).toBe('ended');
      const bad: string[] = [];
      finite(s, 's', bad);
      expect(bad).toEqual([]);
      const res = raidResults(s);
      expect(res).toHaveLength(4);
      for (const r of res) {
        expect(Number.isFinite(r.score)).toBe(true);
        expect(r.xpEarned).toBeGreaterThanOrEqual(0);
        expect(r.scripEarned).toBeGreaterThanOrEqual(0);
      }
      expect(s.events.length).toBeLessThanOrEqual(40);
    }
  });
});
