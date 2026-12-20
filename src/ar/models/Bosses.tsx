/**
 * The three heralds, built from primitives + textured materials, 3–5 m tall.
 * Weak points are emissive and tappable (a tap fires a weak-point shot). Phase changes shift
 * the glow color. HP/shield bars float above as a billboard.
 */
import { ViroBox, ViroGameLoopUtils, ViroNode, ViroParticleEmitter, ViroQuad, ViroSphere } from '@reactvision/react-viro';
import { memo, useEffect, useRef, useState } from 'react';
import { fireWeapon } from '../../fx/director';
import { BOSS_SHAPES } from '../../fx/shapes';
import { useFx } from '../../fx/store';
import { Boss, BossId } from '../../game/types';
import { BOSS_INTRO } from '../../game/lore';
import { Vec3 } from '../anchor';
import { Placement } from '../placement';
import { decal, glow, holo, ring, skin } from '../materials';
import { Bars, Diamond, GroundRing, LightColumn, Octo, easeOut, easeOutBack, useFaceCam, useGlide, useTimeline } from './common';

const PUFF = require('../../../assets/fx/particle.png');
const SPARK = require('../../../assets/fx/spark.png');

/** Glow color per phase (1, 2, 3). */
export const PHASE_COLORS: Record<BossId, [string, string, string]> = {
  hollow_king: ['#FF9A3C', '#FF4D2E', '#FFF2C0'],
  maw: ['#C86BFF', '#FF3DA6', '#FF2E2E'],
  dead_signal: ['#FF3DA6', '#36E2F4', '#FFFFFF'],
};

const RISE_MS = 500;

export const BossModel = memo(
  function BossModel({ boss: b, pl }: { boss: Boss; pl: Placement }) {
    const target = pl.place(b.pos, 0);
    const glide = useGlide(target, 8, b.id === 'maw' ? 5 : 3);
    const targetRef = useRef(target);
    targetRef.current = target;
    const faceRef = useFaceCam(() => targetRef.current, 80);
    const flashSeq = useFx((s) => s.bossFlash);
    const weakAt = useFx((s) => s.bossWeakAt);
    const [flashing, setFlashing] = useState(false);
    const [flaring, setFlaring] = useState(false);
    useEffect(() => {
      if (!flashSeq) return;
      setFlashing(true);
      const id = setTimeout(() => setFlashing(false), 90);
      return () => clearTimeout(id);
    }, [flashSeq]);
    useEffect(() => {
      if (!weakAt) return;
      setFlaring(true);
      const id = setTimeout(() => setFlaring(false), 220);
      return () => clearTimeout(id);
    }, [weakAt]);

    // Scale-in during the intro; the Maw rises out of the ground each time it surfaces.
    const bodyRef = useRef<any>(null);
    const [introAt] = useState(() => (b.state === 'intro' ? Date.now() : 0));
    useTimeline(introAt, introAt + 1400, (k) => {
      if (!introAt) return;
      const e = easeOutBack(k);
      ViroGameLoopUtils.setScale(bodyRef, [e, e, e]);
    }, [introAt]);
    const above = b.id !== 'maw' || b.state === 'exposed' || b.state === 'intro' || b.state === 'down';
    const riseAt = useRef(0);
    if (above && !riseAt.current) riseAt.current = Date.now();
    if (!above) riseAt.current = 0;
    useTimeline(riseAt.current, riseAt.current + RISE_MS, (k) => {
      if (b.id !== 'maw' || !riseAt.current) return;
      ViroGameLoopUtils.setPosition(bodyRef, [0, -4.6 * (1 - easeOut(k)), 0]);
    }, [riseAt.current]);

    const shape = BOSS_SHAPES[b.id];
    const phaseColor = PHASE_COLORS[b.id][b.phase - 1];
    const glowMat = flashing ? 'botFlash' : glow(flaring ? '#FFFFFF' : phaseColor);
    const shoot = (weakPoint: boolean) => () => fireWeapon({ targetId: 'boss', targetKind: 'boss', weakPoint });
    const intro = BOSS_INTRO[b.id];

    return (
      <ViroNode ref={glide.ref} position={glide.initial}>
        {b.state === 'intro' && (
          <>
            <LightColumn height={9} width={2.4} color="#FFFFFF" alpha={0.25} />
            <GroundRing size={5} color={intro?.color ?? phaseColor} alpha={0.9} pulse />
          </>
        )}
        {above ? (
          <ViroNode ref={bodyRef}>
            <ViroNode ref={faceRef} onClick={shoot(false)}>
              {b.id === 'hollow_king' && <HollowKing b={b} glowMat={glowMat} flashing={flashing} shoot={shoot} />}
              {b.id === 'maw' && <Maw b={b} glowMat={glowMat} flashing={flashing} shoot={shoot} />}
              {b.id === 'dead_signal' && <DeadSignal b={b} glowMat={glowMat} flashing={flashing} phaseColor={phaseColor} shoot={shoot} />}
            </ViroNode>
            {b.state !== 'down' && (
              <Bars
                position={[0, shape.top + 0.5, 0]}
                width={2.2}
                hp={b.hp}
                maxHp={b.maxHp}
                shield={b.shield}
                maxShield={b.maxShield}
                color={intro?.color ?? '#FF3DA6'}
                label={`${b.name}${b.invulnerable ? '  ⛨ IMMUNE' : b.weakOpen ? '  ◎ WEAK POINT OPEN' : ''}  ·  P${b.phase}`}
                labelColor={b.weakOpen ? '#FFE14D' : intro?.color ?? '#FFFFFF'}
                scale={1.2}
              />
            )}
          </ViroNode>
        ) : (
          <MawTrail />
        )}
      </ViroNode>
    );
  },
  (a, b) =>
    a.pl === b.pl &&
    a.boss.pos.x === b.boss.pos.x &&
    a.boss.pos.y === b.boss.pos.y &&
    a.boss.hp === b.boss.hp &&
    a.boss.shield === b.boss.shield &&
    a.boss.state === b.boss.state &&
    a.boss.phase === b.boss.phase &&
    a.boss.weakOpen === b.boss.weakOpen &&
    a.boss.invulnerable === b.boss.invulnerable &&
    (a.boss.reactors ?? []).join() === (b.boss.reactors ?? []).join(),
);

type PartProps = { b: Boss; glowMat: string; flashing: boolean; shoot: (weak: boolean) => () => void };

/** The Hollow King: a hulking scrap overlord with a crown and two shoulder reactors. */
function HollowKing({ b, glowMat, flashing, shoot }: PartProps) {
  const hull = flashing ? 'botFlash' : skin('metal', '#B8B2A8', 0.5);
  const plate = flashing ? 'botFlash' : 'm_rust';
  const gold = flashing ? 'botFlash' : skin('metal', '#FFC94A', 0.9);
  const weak = BOSS_SHAPES.hollow_king.weak;
  return (
    <ViroNode>
      <ViroQuad position={[0, 0.02, 0]} rotation={[-90, 0, 0]} width={3.4} height={3.4} materials={[decal('crack', '#2A1E14', 0.8)]} />
      {/* Legs */}
      <Octo position={[-0.55, 0.6, 0]} radius={0.32} height={1.2} mat={plate} />
      <Octo position={[0.55, 0.6, 0]} radius={0.32} height={1.2} mat={plate} />
      <ViroBox position={[-0.55, 0.08, 0.12]} width={0.7} height={0.16} length={0.9} materials={['m_dark']} />
      <ViroBox position={[0.55, 0.08, 0.12]} width={0.7} height={0.16} length={0.9} materials={['m_dark']} />
      {/* Torso */}
      <ViroBox position={[0, 1.95, 0]} width={1.9} height={1.5} length={1.15} materials={[hull]} />
      <ViroBox position={[0, 1.95, 0.6]} width={1.5} height={1.1} length={0.08} materials={[plate]} />
      <ViroBox position={[0, 1.75, 0.66]} width={0.8} height={0.35} length={0.04} materials={[glowMat]} animation={{ name: 'throb', run: true, loop: true }} />
      {[-0.3, -0.1, 0.1, 0.3].map((x) => (
        <ViroBox key={x} position={[x, 2.25, 0.66]} width={0.06} height={0.3} length={0.05} materials={['m_dark']} />
      ))}
      {/* Head + visor */}
      <ViroBox position={[0, 3.0, 0.05]} width={0.75} height={0.6} length={0.7} materials={[hull]} />
      <ViroBox position={[0, 3.02, 0.41]} width={0.6} height={0.14} length={0.03} materials={[glowMat]} />
      {/* Crown */}
      <ViroNode position={[0, 3.42, 0.05]}>
        <ViroBox width={0.85} height={0.12} length={0.8} materials={[gold]} />
        {[0, 72, 144, 216, 288].map((a) => {
          const r = (a * Math.PI) / 180;
          return (
            <ViroBox
              key={a}
              position={[Math.sin(r) * 0.36, 0.2, Math.cos(r) * 0.34]}
              rotation={[Math.cos(r) * -12, 0, Math.sin(r) * 12]}
              width={0.1}
              height={0.36}
              length={0.1}
              materials={[gold]}
            />
          );
        })}
        <ViroSphere position={[0, 0.22, 0.38]} radius={0.06} materials={[glowMat]} />
      </ViroNode>
      {/* Shoulders: reactors (weak points) or wrecked stumps */}
      {weak.map((w, i) => {
        const alive = (b.reactors?.[i] ?? 0) > 0;
        return (
          <ViroNode key={i} position={[w.x, w.h, 0]}>
            <ViroBox position={[0, -0.22, 0]} width={0.7} height={0.22} length={0.8} materials={[plate]} />
            {alive ? (
              <ViroNode onClick={shoot(true)}>
                <ViroSphere radius={0.36} materials={[flashing ? 'botFlash' : 'm_weak']} animation={{ name: 'swell', run: true, loop: true }} />
                <ViroSphere radius={0.22} materials={[glowMat]} />
                <ViroSphere radius={0.5} materials={[glow('#FFB524', 0.25)]} animation={{ name: 'throb', run: true, loop: true }} />
              </ViroNode>
            ) : (
              <>
                <ViroSphere radius={0.26} materials={['m_weakDead']} />
                <Smoke />
              </>
            )}
            {/* Arm */}
            <ViroBox position={[w.x > 0 ? 0.35 : -0.35, -0.95, 0.1]} width={0.34} height={1.4} length={0.38} materials={[plate]} />
            <ViroBox position={[w.x > 0 ? 0.35 : -0.35, -1.75, 0.18]} width={0.46} height={0.4} length={0.5} materials={[hull]} />
          </ViroNode>
        );
      })}
    </ViroNode>
  );
}

/** Maw of the Deep: a huge ring-mouthed worm rising out of the ground. */
function Maw({ b, glowMat, flashing, shoot }: PartProps) {
  const hide = flashing ? 'botFlash' : 'm_chitin';
  const segs = [0, 1, 2, 3, 4, 5];
  return (
    <ViroNode>
      <ViroQuad position={[0, 0.03, 0]} rotation={[-90, 0, 0]} width={4.2} height={4.2} materials={[decal('crack', '#3A2416', 0.95)]} />
      {segs.map((i) => (
        <ViroNode key={i} position={[0, 0.35 + i * 0.58, i * i * 0.025]}>
          <ViroSphere radius={0.95 - i * 0.04} scale={[1, 0.75, 1]} materials={[hide]} />
          <ViroBox position={[0, 0.2, 0.25]} rotation={[-20, 0, 0]} width={1.3 - i * 0.05} height={0.08} length={1.1} materials={['m_rust']} />
        </ViroNode>
      ))}
      {/* Head, tilted toward you, with a ring of teeth around the maw. */}
      <ViroNode position={[0, 3.75, 0.55]} rotation={[55, 0, 0]}>
        <ViroSphere radius={0.85} scale={[1, 0.45, 1]} materials={[hide]} />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <ViroBox
              key={i}
              position={[Math.cos(a) * 0.62, 0.3, Math.sin(a) * 0.62]}
              rotation={[Math.sin(a) * 30, 0, -Math.cos(a) * 30]}
              width={0.09}
              height={0.32}
              length={0.09}
              materials={['m_weakDead']}
            />
          );
        })}
        <ViroNode position={[0, 0.3, 0]} onClick={shoot(true)}>
          <ViroSphere radius={0.52} scale={[1, 0.25, 1]} materials={[b.weakOpen ? (flashing ? 'botFlash' : 'm_weak') : 'm_pit']} />
          {b.weakOpen && (
            <>
              <ViroSphere radius={0.3} materials={[glowMat]} animation={{ name: 'throb', run: true, loop: true }} />
              <ViroSphere radius={0.75} materials={[glow('#FFE14D', 0.3)]} animation={{ name: 'swell', run: true, loop: true }} />
            </>
          )}
        </ViroNode>
      </ViroNode>
      {/* Eyes */}
      <ViroSphere position={[-0.42, 3.3, 0.85]} radius={0.08} materials={[glowMat]} />
      <ViroSphere position={[0.42, 3.3, 0.85]} radius={0.08} materials={[glowMat]} />
      <Dust />
    </ViroNode>
  );
}

/** The Dead Signal: a floating antenna-construct with spinning rings around a core. */
function DeadSignal({ b, glowMat, flashing, phaseColor, shoot }: PartProps & { phaseColor: string }) {
  const shell = flashing ? 'botFlash' : skin('chitin', '#B0A0C0', 0.8);
  const metal = flashing ? 'botFlash' : 'm_metal';
  const open = b.weakOpen;
  const c = BOSS_SHAPES.dead_signal.weak[0].h;
  return (
    <ViroNode>
      <GroundRing size={3.2} color={phaseColor} alpha={0.7} pulse />
      <ViroNode animation={{ name: 'hover', run: true, loop: true }}>
        {/* Core: shelled, or open and glowing after a beam sweep. */}
        <ViroNode position={[0, c, 0]}>
          <ViroNode onClick={shoot(true)}>
            <ViroSphere radius={0.34} materials={[open ? (flashing ? 'botFlash' : 'm_weak') : glowMat]} animation={{ name: 'throb', run: open, loop: true }} />
            {open && <ViroSphere radius={0.62} materials={[glow('#FFE14D', 0.3)]} animation={{ name: 'swell', run: true, loop: true }} />}
          </ViroNode>
          <ViroSphere position={[open ? -0.62 : -0.2, 0, 0]} radius={0.42} scale={[0.5, 1, 1]} materials={[shell]} />
          <ViroSphere position={[open ? 0.62 : 0.2, 0, 0]} radius={0.42} scale={[0.5, 1, 1]} materials={[shell]} />
          {/* Rings */}
          <ViroNode animation={{ name: 'spin', run: true, loop: true }}>
            <ViroQuad rotation={[-90, 0, 0]} width={2.2} height={2.2} materials={[glowRing(phaseColor)]} />
          </ViroNode>
          <ViroNode rotation={[0, 0, 60]}>
            <ViroNode animation={{ name: 'spinX', run: true, loop: true }}>
              <ViroQuad width={2.9} height={2.9} materials={[glowRing(phaseColor)]} />
            </ViroNode>
          </ViroNode>
          <ViroNode rotation={[30, 0, -40]}>
            <ViroNode animation={{ name: 'spinZ', run: true, loop: true }}>
              <ViroQuad width={3.6} height={3.6} materials={[glowRing('#FFFFFF')]} />
            </ViroNode>
          </ViroNode>
          {/* Antenna mast with crossbars and a blinking tip */}
          <ViroBox position={[0, 1.2, 0]} width={0.08} height={1.9} length={0.08} materials={[metal]} />
          {[0.6, 1.1, 1.6].map((y, i) => (
            <ViroBox key={y} position={[0, y, 0]} rotation={[0, i * 60, 0]} width={0.9 - i * 0.22} height={0.05} length={0.05} materials={[metal]} />
          ))}
          <ViroSphere position={[0, 2.2, 0]} radius={0.1} materials={[glowMat]} animation={{ name: 'flicker', run: true, loop: true }} />
          {/* Dangling cables */}
          {[-0.25, 0, 0.25].map((x) => (
            <ViroBox key={x} position={[x, -0.9, x * 0.4]} width={0.035} height={1.1} length={0.035} materials={['m_dark']} />
          ))}
          <Diamond position={[0, -1.6, 0]} size={0.18} mat={glowMat} />
        </ViroNode>
        {b.invulnerable && b.state !== 'intro' && (
          <ViroSphere position={[0, c, 0]} radius={1.7} materials={[holo('#36E2F4', 0.35)]} animation={{ name: 'throb', run: true, loop: true }} />
        )}
      </ViroNode>
    </ViroNode>
  );
}

const glowRing = (hex: string) => ring(hex, 0.95);

/** Dust kicked up around the Maw while it's surfaced. */
function Dust() {
  return (
    <ViroParticleEmitter
      position={[0, 0.2, 0]}
      duration={1000}
      run
      loop
      fixedToEmitter
      image={{ source: PUFF, width: 0.6, height: 0.6, bloomThreshold: 1 }}
      spawnBehavior={{ particleLifetime: [900, 1500], emissionRatePerSecond: [14, 18], maxParticles: 40, spawnVolume: { shape: 'sphere', params: [1.4], spawnOnSurface: true } } as any}
      particleAppearance={{
        opacity: { initialRange: [0.6, 0.8], factor: 'Time', interpolation: [{ endValue: 0, interval: [500, 1500] }] },
        color: { initialRange: ['#8A7258', '#6B5A48'] },
        scale: { initialRange: [[1, 1, 1], [1.4, 1.4, 1.4]], factor: 'Time', interpolation: [{ endValue: [3, 3, 3], interval: [0, 1500] }] },
      } as any}
      particlePhysics={{ velocity: { initialRange: [[-0.4, 0.4, -0.4], [0.4, 1.1, 0.4]] } } as any}
    />
  );
}

/** While the Maw is underground: a moving trail of dust and a crack under it. */
function MawTrail() {
  return (
    <ViroNode>
      <ViroQuad position={[0, 0.03, 0]} rotation={[-90, 0, 0]} width={2.4} height={2.4} materials={[decal('crack', '#3A2416', 0.9)]} />
      <ViroParticleEmitter
        position={[0, 0.1, 0]}
        duration={1000}
        run
        loop
        fixedToEmitter={false}
        image={{ source: PUFF, width: 0.7, height: 0.7, bloomThreshold: 1 }}
        spawnBehavior={{ particleLifetime: [1400, 2200], emissionRatePerSecond: [22, 28], maxParticles: 70, spawnVolume: { shape: 'sphere', params: [0.9], spawnOnSurface: false } } as any}
        particleAppearance={{
          opacity: { initialRange: [0.7, 0.9], factor: 'Time', interpolation: [{ endValue: 0, interval: [700, 2200] }] },
          color: { initialRange: ['#8A7258', '#5E4C3A'] },
          scale: { initialRange: [[1, 1, 1], [1.5, 1.5, 1.5]], factor: 'Time', interpolation: [{ endValue: [3.5, 3.5, 3.5], interval: [0, 2200] }] },
        } as any}
        particlePhysics={{ velocity: { initialRange: [[-0.3, 0.3, -0.3], [0.3, 0.9, 0.3]] } } as any}
      />
    </ViroNode>
  );
}

/** Smoke from a wrecked reactor. */
function Smoke() {
  return (
    <ViroParticleEmitter
      duration={1000}
      run
      loop
      fixedToEmitter={false}
      image={{ source: SPARK, width: 0.2, height: 0.2, bloomThreshold: 1 }}
      spawnBehavior={{ particleLifetime: [800, 1400], emissionRatePerSecond: [10, 14], maxParticles: 24, spawnVolume: { shape: 'sphere', params: [0.15], spawnOnSurface: false } } as any}
      particleAppearance={{
        opacity: { initialRange: [0.8, 0.9], factor: 'Time', interpolation: [{ endValue: 0, interval: [400, 1400] }] },
        color: { initialRange: ['#FF8A3C', '#FF8A3C'], factor: 'Time', interpolation: [{ endValue: '#333333', interval: [200, 900] }] },
        scale: { initialRange: [[1, 1, 1], [1, 1, 1]], factor: 'Time', interpolation: [{ endValue: [4, 4, 4], interval: [0, 1400] }] },
      } as any}
      particlePhysics={{ velocity: { initialRange: [[-0.1, 0.6, -0.1], [0.1, 1.0, 0.1]] } } as any}
    />
  );
}

export const BOSS_TOP = (id: BossId): Vec3 => [0, BOSS_SHAPES[id].top, 0];
