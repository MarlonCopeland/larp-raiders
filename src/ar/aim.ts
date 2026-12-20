/**
 * Crosshair picking: which target is the center of the screen on?
 * Pure (no Viro), so it is unit-tested. Used by the AR scene ~5×/s and by tap-to-fire.
 */
import { Vec2, dist } from '../game/geo';
import { Bot, Boss, RaidState, TargetKind } from '../game/types';
import { AimTarget } from '../state/live';
import { BARREL_H, BOSS_SHAPES, PLAYER_CHEST, RIFT_GROUND_H, RIFT_WALL_H, botCenter, botRadius } from '../fx/shapes';
import { Vec3 } from './anchor';
import { Placement } from './placement';

export const AIM_CONE_DEG = 12;
const DEG = 180 / Math.PI;

type Candidate = { targetId: string; targetKind: TargetKind; weakPoint: boolean; pos: Vec3; radius: number };

/** Bots you can see and shoot (shades in hiding and burrowed burrowers can't be targeted). */
export function botTargetable(b: Bot, hostNow: number): boolean {
  return !b.hidden && (b.burrowedUntil ?? 0) <= hostNow && b.hp > 0;
}

/** Is the boss above ground and alive (it may still be immune)? */
export function bossVisible(b: Boss | null | undefined): b is Boss {
  return !!b && b.hp > 0 && b.state !== 'down' && !(b.id === 'maw' && (b.state === 'burrowed' || b.state === 'telegraph'));
}

/** Local frame of a boss that faces the camera: +X right (in AR). */
export function bossRight(bossPos: Vec3, camPos: Vec3): Vec3 {
  const dx = camPos[0] - bossPos[0];
  const dz = camPos[2] - bossPos[2];
  const l = Math.hypot(dx, dz) || 1;
  // Facing +Z toward the camera, local +X is (cos θ, 0, −sin θ) with θ = atan2(dx, dz).
  return [dz / l, 0, -dx / l];
}

/** Weak spots of the boss that are currently worth aiming at (world positions). */
export function bossWeakSpots(b: Boss, pl: Placement, camPos: Vec3): { pos: Vec3; r: number; index: number }[] {
  const shape = BOSS_SHAPES[b.id];
  const base = pl.place(b.pos, 0);
  const right = bossRight(base, camPos);
  return shape.weak
    .map((w, index) => ({ pos: [base[0] + right[0] * w.x, base[1] + w.h, base[2] + right[2] * w.x] as Vec3, r: w.r, index }))
    .filter((w) => (b.id === 'hollow_king' ? (b.reactors?.[w.index] ?? 0) > 0 : b.weakOpen));
}

const crewOf = (p: { crew?: string; team: string }) => p.crew || p.team;

export function aimCandidates(raid: RaidState, myId: string, hostNow: number, pl: Placement, camPos: Vec3): Candidate[] {
  const out: Candidate[] = [];
  const me = raid.players[myId];
  const myPos: Vec2 = me ? me.pos : pl.toMap(camPos);
  const range = pl.drawDistance;
  for (const b of raid.bots) {
    if (!botTargetable(b, hostNow) || dist(b.pos, myPos) > range) continue;
    out.push({ targetId: b.id, targetKind: 'bot', weakPoint: false, pos: pl.place(b.pos, botCenter(b.kind)), radius: botRadius(b.kind) });
  }
  const boss = raid.boss;
  if (bossVisible(boss)) {
    const shape = BOSS_SHAPES[boss.id];
    out.push({ targetId: 'boss', targetKind: 'boss', weakPoint: false, pos: pl.place(boss.pos, shape.center), radius: shape.radius });
    for (const w of bossWeakSpots(boss, pl, camPos)) out.push({ targetId: 'boss', targetKind: 'boss', weakPoint: true, pos: w.pos, radius: w.r });
  }
  for (const h of raid.hazards ?? []) {
    if (h.kind !== 'rift' || (h.hp ?? 0) <= 0 || dist(h.pos, myPos) > range) continue;
    out.push({ targetId: h.id, targetKind: 'hazard', weakPoint: false, pos: pl.place(h.pos, h.surface === 'wall' ? RIFT_WALL_H : RIFT_GROUND_H), radius: 0.8 });
  }
  for (const t of raid.traps ?? []) {
    if (t.kind !== 'barrel' || dist(t.pos, myPos) > range) continue;
    out.push({ targetId: t.id, targetKind: 'trap', weakPoint: false, pos: pl.place(t.pos, BARREL_H), radius: 0.4 });
  }
  const pvp = !!raid.settings?.pvp || raid.mode === 'royale';
  if (pvp && me) {
    for (const p of Object.values(raid.players)) {
      if (p.id === myId || p.downed || p.out || p.extracted || crewOf(p) === crewOf(me)) continue;
      if (dist(p.pos, myPos) > range) continue;
      out.push({ targetId: p.id, targetKind: 'player', weakPoint: false, pos: pl.place(p.pos, PLAYER_CHEST), radius: pl.approximate ? 0.9 : 0.45 });
    }
  }
  return out;
}

/**
 * Best target under the crosshair: smallest angle from the view ray to the target's edge.
 * Weak points win ties so a crosshair on a reactor counts as a weak-point shot.
 */
export function pickAim(cands: Candidate[], camPos: Vec3, camFwd: Vec3, coneDeg = AIM_CONE_DEG): AimTarget | null {
  const fl = Math.hypot(camFwd[0], camFwd[1], camFwd[2]) || 1;
  let best: { c: Candidate; score: number } | null = null;
  for (const c of cands) {
    const v: Vec3 = [c.pos[0] - camPos[0], c.pos[1] - camPos[1], c.pos[2] - camPos[2]];
    const len = Math.hypot(v[0], v[1], v[2]) || 1e-3;
    const cos = (v[0] * camFwd[0] + v[1] * camFwd[1] + v[2] * camFwd[2]) / len / fl;
    if (cos <= 0) continue;
    const angle = Math.acos(Math.min(1, cos)) * DEG;
    const size = Math.atan2(c.radius, len) * DEG;
    if (c.weakPoint && angle > size * 1.15) continue; // weak points need the crosshair on them
    let score = Math.max(0, angle - size);
    if (c.weakPoint) score -= 1;
    if (angle - size > coneDeg) continue;
    if (!best || score < best.score) best = { c, score };
  }
  return best ? { targetId: best.c.targetId, targetKind: best.c.targetKind, weakPoint: best.c.weakPoint } : null;
}
