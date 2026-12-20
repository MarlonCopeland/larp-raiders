/** Hazards: Signal Static (drifting crackling dome), Rifts (shootable tears), Sinkholes. */
import { ViroGameLoopUtils, ViroNode, ViroParticleEmitter, ViroQuad, ViroSphere } from '@reactvision/react-viro';
import { memo, useEffect, useRef, useState } from 'react';
import { fireWeapon } from '../../fx/director';
import { RIFT_GROUND_H, RIFT_WALL_H } from '../../fx/shapes';
import { Vec2 } from '../../game/geo';
import { HazardKind, Surface } from '../../game/types';
import { Placement, yawToward } from '../placement';
import { decal, glow, holo } from '../materials';
import { Bars, GroundRing, easeOut, useGlide, useTimeline } from './common';

const SPARK = require('../../../assets/fx/spark.png');
const PUFF = require('../../../assets/fx/particle.png');

export type HazardView = {
  id: string;
  kind: HazardKind;
  pos: Vec2;
  radius: number;
  surface: Surface;
  normal?: Vec2;
  hp?: number;
  maxHp?: number;
  /** Sinkhole: Date.now() (local) it opens; 0 = already open. */
  opensAtLocal: number;
};

export const HazardModel = memo(
  function HazardModel({ h, pl }: { h: HazardView; pl: Placement }) {
    if (h.kind === 'static') return <StaticField h={h} pl={pl} />;
    if (h.kind === 'rift') return <Rift h={h} pl={pl} />;
    return <Sinkhole h={h} pl={pl} />;
  },
  (a, b) => a.pl === b.pl && a.h.pos.x === b.h.pos.x && a.h.pos.y === b.h.pos.y && a.h.hp === b.h.hp && a.h.opensAtLocal === b.h.opensAtLocal,
);

function StaticField({ h, pl }: { h: HazardView; pl: Placement }) {
  const g = useGlide(pl.place(h.pos, 0), 6, 3);
  return (
    <ViroNode ref={g.ref} position={g.initial}>
      <ViroSphere radius={h.radius} materials={[holo('#36E2F4', 0.22)]} animation={{ name: 'flicker', run: true, loop: true }} />
      <ViroSphere radius={h.radius * 0.96} materials={[glow('#B98CFF', 0.12)]} />
      <GroundRing size={h.radius * 2} color="#36E2F4" alpha={0.8} />
      <ViroParticleEmitter
        position={[0, h.radius * 0.4, 0]}
        duration={1000}
        run
        loop
        fixedToEmitter
        image={{ source: SPARK, width: 0.12, height: 0.12, bloomThreshold: 0 }}
        spawnBehavior={{ particleLifetime: [120, 300], emissionRatePerSecond: [40, 60], maxParticles: 50, spawnVolume: { shape: 'sphere', params: [h.radius * 0.8], spawnOnSurface: true } } as any}
        particleAppearance={{
          opacity: { initialRange: [1, 1], factor: 'Time', interpolation: [{ endValue: 0, interval: [80, 300] }] },
          color: { initialRange: ['#BFF8FF', '#B98CFF'] },
        } as any}
        particlePhysics={{ velocity: { initialRange: [[-1.5, -1.5, -1.5], [1.5, 1.5, 1.5]] } } as any}
      />
    </ViroNode>
  );
}

function Rift({ h, pl }: { h: HazardView; pl: Placement }) {
  const wall = h.surface === 'wall';
  const pos = pl.place(h.pos, wall ? RIFT_WALL_H : RIFT_GROUND_H);
  const yaw = h.normal ? yawToward(pl.dir(h.normal)) : 0;
  const shoot = () => fireWeapon({ targetId: h.id, targetKind: 'hazard', weakPoint: false });
  return (
    <ViroNode position={pos} rotation={[0, yaw, 0]} onClick={shoot}>
      <ViroNode rotation={wall ? [0, 0, 0] : [-90, 0, 0]}>
        <ViroQuad width={1.6} height={2.2} materials={[decal('rift', '#FF3DA6', 1, true)]} animation={{ name: 'throb', run: true, loop: true }} />
        <ViroQuad position={[0, 0, -0.01]} width={1.1} height={1.8} materials={[decal('crack', '#2A0E22', 0.9)]} />
        <ViroQuad position={[0, 0, 0.02]} width={2.6} height={3} materials={[glow('#FF3DA6', 0.12)]} />
      </ViroNode>
      <ViroParticleEmitter
        position={[0, 0, 0.1]}
        duration={1000}
        run
        loop
        fixedToEmitter
        image={{ source: SPARK, width: 0.07, height: 0.07, bloomThreshold: 0 }}
        spawnBehavior={{ particleLifetime: [300, 700], emissionRatePerSecond: [18, 26], maxParticles: 30, spawnVolume: { shape: 'box', params: [0.3, 1.2, 0.05], spawnOnSurface: false } } as any}
        particleAppearance={{
          opacity: { initialRange: [1, 1], factor: 'Time', interpolation: [{ endValue: 0, interval: [200, 700] }] },
          color: { initialRange: ['#FF3DA6', '#FFC2F0'] },
        } as any}
        particlePhysics={{ velocity: { initialRange: [[-0.4, -0.2, 0.3], [0.4, 0.6, 1.2]] }, acceleration: { initialRange: [[0, -2, 0], [0, -2, 0]] } } as any}
      />
      {h.maxHp ? <Bars position={[0, wall ? 1.45 : 1.2, 0]} width={0.8} hp={h.hp ?? 0} maxHp={h.maxHp} color="#FF3DA6" label="RIFT — shoot it closed!" labelColor="#FF8AD0" /> : null}
    </ViroNode>
  );
}

function Sinkhole({ h, pl }: { h: HazardView; pl: Placement }) {
  const pos = pl.place(h.pos, 0);
  const crackRef = useRef<any>(null);
  const [open, setOpen] = useState(() => h.opensAtLocal <= Date.now());
  useEffect(() => {
    if (open) return;
    const id = setTimeout(() => setOpen(true), Math.max(0, h.opensAtLocal - Date.now()));
    return () => clearTimeout(id);
  }, [h.opensAtLocal, open]);
  const start = useRef(Date.now()).current;
  useTimeline(start, h.opensAtLocal, (k) => ViroGameLoopUtils.setScale(crackRef, [0.3 + 0.7 * easeOut(k), 1, 0.3 + 0.7 * easeOut(k)]), [h.opensAtLocal]);
  const d = h.radius * 2;
  return (
    <ViroNode position={pos}>
      {!open ? (
        <ViroNode ref={crackRef}>
          <ViroQuad position={[0, 0.02, 0]} rotation={[-90, 0, 0]} width={d * 1.2} height={d * 1.2} materials={[decal('crack', '#3A2416', 0.95)]} />
          <ViroQuad position={[0, 0.025, 0]} rotation={[-90, 0, 0]} width={d} height={d} materials={['m_telegraph']} animation={{ name: 'throb', run: true, loop: true }} />
        </ViroNode>
      ) : (
        <>
          <ViroSphere scale={[1, 0.03, 1]} radius={h.radius} materials={['m_pit']} />
          <ViroQuad position={[0, 0.02, 0]} rotation={[-90, 0, 0]} width={d * 1.35} height={d * 1.35} materials={[decal('crack', '#3A2416', 0.95)]} />
          <GroundRing size={d * 1.1} color="#8A5A2E" alpha={0.6} />
          <ViroParticleEmitter
            position={[0, 0.1, 0]}
            duration={1000}
            run
            loop
            fixedToEmitter
            image={{ source: PUFF, width: 0.4, height: 0.4, bloomThreshold: 1 }}
            spawnBehavior={{ particleLifetime: [800, 1400], emissionRatePerSecond: [8, 12], maxParticles: 20, spawnVolume: { shape: 'sphere', params: [h.radius], spawnOnSurface: true } } as any}
            particleAppearance={{
              opacity: { initialRange: [0.5, 0.7], factor: 'Time', interpolation: [{ endValue: 0, interval: [400, 1400] }] },
              color: { initialRange: ['#7A6248', '#5E4C3A'] },
            } as any}
            particlePhysics={{ velocity: { initialRange: [[-0.1, 0.2, -0.1], [0.1, 0.5, 0.1]] } } as any}
          />
        </>
      )}
    </ViroNode>
  );
}
