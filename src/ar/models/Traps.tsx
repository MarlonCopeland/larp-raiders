/**
 * Placed traps and gadgets: Snap Jaw, Shock Mat, Tar Pit, Boom Barrel, Sentry Turret,
 * Signal Lure, Grapple Mine and Holo Twin. Each sits on a team-colored ring.
 */
import { ViroBox, ViroNode, ViroQuad, ViroSphere } from '@reactvision/react-viro';
import { memo, useEffect, useState } from 'react';
import { fireWeapon } from '../../fx/director';
import { useFx } from '../../fx/store';
import { Vec2 } from '../../game/geo';
import { TRAP_INFO } from '../../game/items';
import { PlacedKind } from '../../game/types';
import { Placement, yawToward } from '../placement';
import { glow, holo, paint, ring, skin } from '../materials';
import { Bars, GroundRing, Octo } from './common';

export type TrapView = {
  id: string;
  kind: PlacedKind;
  pos: Vec2;
  color: string;
  hp?: number;
  maxHp?: number;
  /** Turret: where its current target is. */
  aimAt?: Vec2;
  radius?: number;
  mine: boolean;
};

export const TrapModel = memo(
  function TrapModel({ t, pl }: { t: TrapView; pl: Placement }) {
    const pulse = useFx((s) => s.trapPulse[t.id] ?? 0);
    const [firing, setFiring] = useState(false);
    useEffect(() => {
      if (!pulse) return;
      setFiring(true);
      const id = setTimeout(() => setFiring(false), 120);
      return () => clearTimeout(id);
    }, [pulse]);
    const pos = pl.place(t.pos, 0);
    const radius = t.radius ?? (t.kind in TRAP_INFO ? TRAP_INFO[t.kind as keyof typeof TRAP_INFO].radius : 1);
    const ringSize = t.kind === 'tar' || t.kind === 'shock' ? radius * 2 : t.kind === 'turret' ? 1.2 : 0.9;
    const onClick = t.kind === 'barrel' ? () => fireWeapon({ targetId: t.id, targetKind: 'trap', weakPoint: false }) : undefined;
    let yaw = 0;
    if (t.aimAt) yaw = yawToward(pl.dir({ x: t.aimAt.x - t.pos.x, y: t.aimAt.y - t.pos.y }));
    return (
      <ViroNode position={pos} onClick={onClick}>
        <GroundRing size={ringSize} color={t.color} alpha={t.mine ? 0.85 : 0.55} y={0.015} />
        {t.kind === 'snap' && <SnapJaw />}
        {t.kind === 'shock' && <ShockMat size={radius * 1.6} firing={firing} />}
        {t.kind === 'tar' && <TarPit radius={radius} />}
        {t.kind === 'barrel' && <Barrel />}
        {t.kind === 'turret' && <Turret yaw={yaw} firing={firing} color={t.color} />}
        {t.kind === 'lure' && <Lure />}
        {t.kind === 'mine' && <Mine />}
        {t.kind === 'holo' && <HoloTwin color={t.color} />}
        {t.maxHp && t.hp !== undefined && t.hp < t.maxHp ? <Bars position={[0, 1.2, 0]} width={0.5} hp={t.hp} maxHp={t.maxHp} color={t.color} /> : null}
      </ViroNode>
    );
  },
  (a, b) =>
    a.pl === b.pl &&
    a.t.pos.x === b.t.pos.x &&
    a.t.pos.y === b.t.pos.y &&
    a.t.hp === b.t.hp &&
    a.t.aimAt?.x === b.t.aimAt?.x &&
    a.t.aimAt?.y === b.t.aimAt?.y,
);

function SnapJaw() {
  const teeth = [-0.15, -0.05, 0.05, 0.15];
  return (
    <ViroNode>
      <Octo position={[0, 0.03, 0]} radius={0.22} height={0.05} mat="m_metal" />
      {[-1, 1].map((side) => (
        <ViroNode key={side} position={[0, 0.06, side * 0.02]} rotation={[side * 35, 0, 0]}>
          <ViroBox position={[0, 0, side * 0.14]} width={0.42} height={0.03} length={0.26} materials={['m_rust']} />
          {teeth.map((x) => (
            <ViroBox key={x} position={[x, 0.04, side * 0.26]} width={0.03} height={0.07} length={0.03} materials={['m_metal']} />
          ))}
        </ViroNode>
      ))}
      <ViroSphere position={[0, 0.07, 0]} radius={0.03} materials={[glow('#FF4D5E')]} animation={{ name: 'throb', run: true, loop: true }} />
    </ViroNode>
  );
}

function ShockMat({ size, firing }: { size: number; firing: boolean }) {
  return (
    <ViroNode>
      <ViroBox position={[0, 0.02, 0]} width={size} height={0.03} length={size} materials={['m_hazard']} />
      <ViroQuad position={[0, 0.04, 0]} rotation={[-90, 0, 0]} width={size * 0.85} height={size * 0.85} materials={[holo('#7FE7FF', firing ? 1 : 0.5)]} />
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <ViroSphere key={`${sx}${sz}`} position={[(sx * size) / 2.4, 0.06, (sz * size) / 2.4]} radius={0.035} materials={[glow('#7FE7FF')]} animation={{ name: 'flicker', run: true, loop: true }} />
        )),
      )}
    </ViroNode>
  );
}

function TarPit({ radius }: { radius: number }) {
  return (
    <ViroNode>
      <ViroSphere position={[0, 0.0, 0]} scale={[1, 0.04, 1]} radius={radius * 0.85} materials={['m_tar']} />
      {[
        [0.3, 0.2],
        [-0.5, -0.3],
        [0.1, -0.6],
      ].map(([x, z], i) => (
        <ViroSphere key={i} position={[x * radius * 0.6, 0.03, z * radius * 0.6]} radius={0.06} materials={['m_tar']} animation={{ name: 'swell', run: true, loop: true }} />
      ))}
    </ViroNode>
  );
}

function Barrel() {
  return (
    <ViroNode>
      <Octo position={[0, 0.42, 0]} radius={0.28} height={0.84} mat="m_hazard" />
      <Octo position={[0, 0.2, 0]} radius={0.3} height={0.05} mat="m_metal" />
      <Octo position={[0, 0.64, 0]} radius={0.3} height={0.05} mat="m_metal" />
      <Octo position={[0, 0.86, 0]} radius={0.24} height={0.04} mat={paint('#2A2E36')} />
      <ViroSphere position={[0.12, 0.9, 0]} radius={0.04} materials={[glow('#FF7A2F')]} animation={{ name: 'flicker', run: true, loop: true }} />
    </ViroNode>
  );
}

function Turret({ yaw, firing, color }: { yaw: number; firing: boolean; color: string }) {
  return (
    <ViroNode>
      {/* Tripod */}
      {[0, 120, 240].map((a) => (
        <ViroNode key={a} rotation={[0, a, 0]}>
          <ViroBox position={[0, 0.22, 0.14]} rotation={[30, 0, 0]} width={0.04} height={0.5} length={0.04} materials={['m_metal']} />
        </ViroNode>
      ))}
      <Octo position={[0, 0.48, 0]} radius={0.12} height={0.12} mat="m_dark" />
      {/* Head turns toward its target */}
      <ViroNode position={[0, 0.62, 0]} rotation={[0, yaw, 0]}>
        <ViroBox width={0.3} height={0.2} length={0.34} materials={[skin('metal', color, 0.6)]} />
        <ViroBox position={[0.06, 0.02, firing ? 0.2 : 0.26]} width={0.04} height={0.04} length={0.28} materials={['m_dark']} />
        <ViroBox position={[-0.06, 0.02, firing ? 0.2 : 0.26]} width={0.04} height={0.04} length={0.28} materials={['m_dark']} />
        <ViroSphere position={[0, 0.06, 0.17]} radius={0.03} materials={[glow('#FF3B3B')]} />
        {firing && <ViroQuad position={[0, 0.02, 0.44]} width={0.25} height={0.25} materials={['muzzleFlash']} transformBehaviors={['billboard']} />}
      </ViroNode>
    </ViroNode>
  );
}

function Lure() {
  return (
    <ViroNode>
      <ViroBox position={[0, 0.4, 0]} width={0.04} height={0.8} length={0.04} materials={['m_metal']} />
      <ViroSphere position={[0, 0.85, 0]} radius={0.1} materials={[glow('#FFE14D')]} animation={{ name: 'throb', run: true, loop: true }} />
      <ViroNode position={[0, 0.85, 0]} animation={{ name: 'spinFast', run: true, loop: true }}>
        <ViroQuad width={0.6} height={0.6} materials={[ring('#FFE14D', 0.9)]} />
      </ViroNode>
      <GroundRing size={2.2} color="#FFE14D" alpha={0.5} pulse />
    </ViroNode>
  );
}

function Mine() {
  return (
    <ViroNode>
      <ViroSphere position={[0, 0.03, 0]} scale={[1, 0.3, 1]} radius={0.16} materials={['m_metal']} />
      <ViroSphere position={[0, 0.08, 0]} radius={0.03} materials={[glow('#FF2E2E')]} animation={{ name: 'flicker', run: true, loop: true }} />
    </ViroNode>
  );
}

function HoloTwin({ color }: { color: string }) {
  const m = holo(color, 0.6);
  return (
    <ViroNode animation={{ name: 'flicker', run: true, loop: true }}>
      <ViroSphere position={[0, 1.55, 0]} radius={0.13} materials={[m]} />
      <ViroBox position={[0, 1.15, 0]} width={0.36} height={0.55} length={0.2} materials={[m]} />
      <ViroBox position={[-0.1, 0.45, 0]} width={0.12} height={0.85} length={0.12} materials={[m]} />
      <ViroBox position={[0.1, 0.45, 0]} width={0.12} height={0.85} length={0.12} materials={[m]} />
    </ViroNode>
  );
}
