/**
 * Battle Royale Ion Storm wall: a translucent animated cylinder around the safe circle,
 * a ground ring, and the next circle marked on the ground. The wall closes smoothly
 * every frame (same interpolation as the host). Also used for the Dead Signal's ring.
 */
import { ViroGameLoopUtils, ViroNode, ViroPolyline, ViroQuad } from '@reactvision/react-viro';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Vec2 } from '../../game/geo';
import { Zone, ZoneCircle } from '../../game/types';
import { Vec3 } from '../anchor';
import { onFrame } from '../camera';
import { Placement } from '../placement';
import { glow } from '../materials';
import { MIN_SCALE, vecChanged } from '../nativeSync';
import { GLIDE_SEND_MS, hostNow } from './common';

const SEGMENTS = 36;
const WALL_H = 7;

/** Where the zone is right now (host time), matching modes.ts tickZone. */
export function zoneNow(z: Zone, now: number): ZoneCircle {
  if (z.status === 'closing' && z.closingFrom && z.next) {
    const from = z.closingFrom;
    const f = Math.max(0, Math.min(1, (now - from.at) / Math.max(1, from.until - from.at)));
    return {
      center: { x: from.center.x + (z.next.center.x - from.center.x) * f, y: from.center.y + (z.next.center.y - from.center.y) * f },
      radius: from.radius + (z.next.radius - from.radius) * f,
    };
  }
  return { center: z.center, radius: z.radius };
}

/** Unit cylinder of quads (radius 1, height h), scaled per frame to the zone radius. */
function CylinderQuads({ height, mat }: { height: number; mat: string }) {
  const quads = useMemo(() => {
    const w = 2 * Math.sin(Math.PI / SEGMENTS) * 1.03;
    return Array.from({ length: SEGMENTS }, (_, i) => {
      const a = (i / SEGMENTS) * Math.PI * 2;
      return { p: [Math.sin(a), height / 2, Math.cos(a)] as Vec3, yaw: (a * 180) / Math.PI, w };
    });
  }, [height]);
  return (
    <>
      {quads.map((q, i) => (
        <ViroQuad key={i} position={q.p} rotation={[0, q.yaw, 0]} width={q.w} height={height} materials={[mat]} />
      ))}
    </>
  );
}

function ringPoints(r: number, y: number): Vec3[] {
  const n = Math.max(24, Math.min(96, Math.round(r * 3)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.sin(a) * r, y, Math.cos(a) * r] as Vec3;
  });
}

type Props = {
  pl: Placement;
  /** Current circle at host time `now`. */
  circleAt: (now: number) => ZoneCircle;
  next?: ZoneCircle;
  color: string;
  wallMat?: string;
  height?: number;
};

/** A closing wall + ground ring (+ the next circle). */
export const StormWall = memo(function StormWall({ pl, circleAt, next, color, wallMat = 'm_zone', height = WALL_H }: Props) {
  const wallRef = useRef<any>(null);
  const getRef = useRef(circleAt);
  getRef.current = circleAt;
  const plRef = useRef(pl);
  plRef.current = pl;
  // The ground ring is a polyline at the true radius; refresh it a few times a second.
  const [ringC, setRingC] = useState<ZoneCircle>(() => circleAt(hostNow()));
  useEffect(() => {
    const id = setInterval(() => {
      const c = getRef.current(hostNow());
      setRingC((old) => (Math.abs(old.radius - c.radius) > 0.05 || Math.hypot(old.center.x - c.center.x, old.center.y - c.center.y) > 0.05 ? c : old));
    }, 300);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    // Only write to native when the wall actually moved / resized (it is static between closes).
    let lastPos: Vec3 | null = null;
    let lastScale: Vec3 | null = null;
    let lastSent = 0;
    return onFrame((_dt, now) => {
      if (now - lastSent < GLIDE_SEND_MS) return;
      const c = getRef.current(hostNow());
      const pos = plRef.current.place(c.center, 0);
      const r = Math.max(MIN_SCALE, c.radius);
      const scale: Vec3 = [r, 1, r];
      let sent = false;
      if (vecChanged(lastPos, pos, 0.005)) {
        lastPos = pos;
        sent = true;
        ViroGameLoopUtils.setPosition(wallRef, pos);
      }
      if (vecChanged(lastScale, scale, 0.005)) {
        lastScale = scale;
        sent = true;
        ViroGameLoopUtils.setScale(wallRef, scale);
      }
      if (sent) lastSent = now;
    });
  }, []);
  const initial = circleAt(hostNow());
  const initialR = Math.max(MIN_SCALE, initial.radius);
  const ringPts = useMemo(() => ringPoints(ringC.radius, 0.05), [ringC.radius]);
  const nextPts = useMemo(() => (next ? ringPoints(next.radius, 0.06) : null), [next?.radius]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <ViroNode ref={wallRef} position={pl.place(initial.center, 0)} scale={[initialR, 1, initialR]}>
        <ViroNode animation={{ name: 'throb', run: true, loop: true }}>
          <CylinderQuads height={height} mat={wallMat} />
        </ViroNode>
      </ViroNode>
      <ViroNode position={pl.place(ringC.center, 0)}>
        <ViroPolyline points={ringPts} thickness={0.12} materials={[glow(color, 0.9)]} />
        <ViroPolyline points={ringPts} thickness={0.4} materials={[glow(color, 0.3)]} />
      </ViroNode>
      {next && nextPts && (
        <ViroNode position={pl.place(next.center, 0)}>
          <ViroPolyline points={nextPts} thickness={0.08} materials={[glow('#FFFFFF', 0.85)]} />
        </ViroNode>
      )}
    </>
  );
});

/** The Battle Royale zone from raid.zone. */
export function ZoneModel({ zone, pl }: { zone: Zone; pl: Placement }) {
  const zRef = useRef(zone);
  zRef.current = zone;
  const circleAt = useMemo(() => (now: number) => zoneNow(zRef.current, now), []);
  return <StormWall pl={pl} circleAt={circleAt} next={zone.next} color="#C23BFF" />;
}

/** The Dead Signal's collapsing ring (phase 3). */
export function BossRingModel({ center, radius, pl }: { center: Vec2; radius: number; pl: Placement }) {
  const r = useRef({ center, radius, at: hostNow() });
  r.current = { center, radius, at: hostNow() };
  // It shrinks 0.2 m/s on the host; extrapolate between snapshots.
  const circleAt = useMemo(
    () => (now: number) => ({ center: r.current.center, radius: Math.max(4, r.current.radius - 0.2 * Math.max(0, now - r.current.at) / 1000) }),
    [],
  );
  return <StormWall pl={pl} circleAt={circleAt} color="#FF3DA6" height={4} />;
}
