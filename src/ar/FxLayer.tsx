/**
 * Projectiles, particle bursts, and floating damage numbers in AR.
 * Projectiles move every frame via ViroGameLoopUtils (no React re-render per frame).
 */
import {
  ViroAnimations,
  ViroBox,
  ViroGameLoopUtils,
  ViroNode,
  ViroParticleEmitter,
  ViroPolyline,
  ViroSphere,
  ViroText,
} from '@reactvision/react-viro';
import { memo, useEffect, useMemo, useRef } from 'react';
import { Burst, FloatText, FxPoint, Tracer, useFx } from '../fx/store';
import { Vec3 } from './anchor';
import { addScaled, cam, lerp3, lookRotation, muzzleWorld, onFrame } from './camera';
import { glow } from './materials';
import { MIN_SCALE } from './nativeSync';
import { Placement } from './placement';

/** Minimum ms between native position writes for a flying projectile (~30 Hz). */
const PROJECTILE_SEND_MS = 33;

const SPARK = require('../../assets/fx/spark.png');
const PUFF = require('../../assets/fx/particle.png');

ViroAnimations.registerAnimations({
  fxFloatUp: { properties: { positionY: '+=0.7', opacity: 0 }, duration: 950, easing: 'EaseOut' },
  fxBoom: { properties: { scaleX: 3.2, scaleY: 3.2, scaleZ: 3.2, opacity: 0 }, duration: 450, easing: 'EaseOut' },
  fxPop: { properties: { scaleX: 1.8, scaleY: 1.8, scaleZ: 1.8, opacity: 0 }, duration: 300, easing: 'EaseOut' },
  fxBeamFade: { properties: { scaleX: 0.1, scaleY: 0.1, opacity: 0 }, duration: 700, easing: 'EaseIn' },
  fxFloatUpBig: { properties: { positionY: '+=1.0', opacity: 0 }, duration: 1100, easing: 'EaseOut' },
});

/** Same placement as the rest of the scene (GPS anchor outdoors, room frame indoors). */
export function resolve(pl: Placement, p: FxPoint): Vec3 {
  if (p === 'muzzle') return muzzleWorld();
  if (p === 'ahead') return addScaled(cam.pos, cam.fwd, 20);
  // Shots at you end just in front of and below the camera, so you see them arrive.
  if (p === 'me') return addScaled(addScaled(cam.pos, cam.fwd, 0.35), cam.up, -0.18);
  return pl.place(p.at, p.height);
}

export function FxLayer({ pl }: { pl: Placement }) {
  const tracers = useFx((s) => s.tracers);
  const bursts = useFx((s) => s.bursts);
  const texts = useFx((s) => s.texts);
  return (
    <>
      {tracers.map((t) =>
        t.kind === 'arc' ? <Arc key={t.id} pl={pl} t={t} /> : t.kind === 'beam' ? <Beam key={t.id} pl={pl} t={t} /> : <Projectile key={t.id} pl={pl} t={t} />,
      )}
      {bursts.map((b) => (
        <BurstFx key={b.id} pl={pl} b={b} />
      ))}
      {texts.map((t) => (
        <DamageText key={t.id} pl={pl} t={t} />
      ))}
    </>
  );
}

const Projectile = memo(function Projectile({ pl, t }: { pl: Placement; t: Tracer }) {
  const ref = useRef<any>(null);
  const path = useMemo(() => {
    const from = resolve(pl, t.from);
    const to = resolve(pl, t.to);
    const dir: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const lob = t.kind === 'grenade' || t.kind === 'throw' || t.kind === 'acid' ? 0.25 * Math.hypot(dir[0], dir[2]) + 0.5 : 0;
    return { from, to, rot: lookRotation(dir), lob };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // ~30 Hz native writes; hide once on arrival instead of every frame after.
    let lastSent = 0;
    let hidden = false;
    return onFrame((_dt, now) => {
      if (!ref.current || hidden) return;
      const k = (now - t.born) / t.dur;
      if (k >= 1) {
        hidden = true;
        ViroGameLoopUtils.setScale(ref, [MIN_SCALE, MIN_SCALE, MIN_SCALE]);
        return;
      }
      if (now - lastSent < PROJECTILE_SEND_MS || k <= 0) return;
      lastSent = now;
      const p = lerp3(path.from, path.to, k);
      p[1] += path.lob * 4 * k * (1 - k);
      ViroGameLoopUtils.setPosition(ref, p);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const mat = glow(t.color);
  const soft = glow(t.color, 0.45);
  return (
    <ViroNode ref={ref} position={path.from} rotation={path.rot}>
      {t.kind === 'bullet' && <ViroBox width={0.018} height={0.018} length={0.55} materials={[mat]} />}
      {t.kind === 'pellets' &&
        [
          [0, 0],
          [0.07, 0.03],
          [-0.06, 0.04],
          [0.04, -0.05],
          [-0.05, -0.04],
        ].map(([x, y], i) => <ViroBox key={i} position={[x, y, 0]} width={0.014} height={0.014} length={0.3} materials={[mat]} />)}
      {t.kind === 'laser' && (
        <>
          <ViroBox width={0.03} height={0.03} length={0.7} materials={[mat]} />
          <ViroBox width={0.08} height={0.08} length={0.8} materials={[soft]} />
        </>
      )}
      {t.kind === 'heavy' && (
        <>
          <ViroSphere radius={0.09} materials={[mat]} />
          <ViroSphere radius={0.17} materials={[soft]} />
        </>
      )}
      {t.kind === 'acid' && (
        <>
          <ViroSphere radius={0.07} materials={[mat]} />
          <ViroSphere position={[0, 0, 0.12]} radius={0.05} materials={[soft]} />
          <ViroSphere position={[0, 0, 0.22]} radius={0.03} materials={[soft]} />
        </>
      )}
      {(t.kind === 'grenade' || t.kind === 'throw') && (
        <>
          <ViroSphere radius={t.kind === 'grenade' ? 0.08 : 0.06} materials={[mat]} />
          <ViroSphere radius={0.13} materials={[soft]} />
        </>
      )}
    </ViroNode>
  );
});

/** A jagged lightning bolt between two points, shown briefly. */
const Arc = memo(function Arc({ pl, t }: { pl: Placement; t: Tracer }) {
  const points = useMemo(() => {
    const from = resolve(pl, t.from);
    const to = resolve(pl, t.to);
    const pts: Vec3[] = [from];
    const n = 7;
    for (let i = 1; i < n; i++) {
      const p = lerp3(from, to, i / n);
      const j = 0.12;
      pts.push([p[0] + (Math.random() - 0.5) * j, p[1] + (Math.random() - 0.5) * j, p[2] + (Math.random() - 0.5) * j]);
    }
    pts.push(to);
    return pts;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <ViroPolyline position={[0, 0, 0]} points={points} thickness={0.025} materials={[glow(t.color)]} />
      <ViroPolyline position={[0, 0, 0]} points={points} thickness={0.07} materials={[glow(t.color, 0.35)]} />
    </>
  );
});

/** A boss beam: a thick bar of light from → to that flashes and fades. */
const Beam = memo(function Beam({ pl, t }: { pl: Placement; t: Tracer }) {
  const geo = useMemo(() => {
    const from = resolve(pl, t.from);
    const to = resolve(pl, t.to);
    const dir: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 0.1;
    return { mid: lerp3(from, to, 0.5), rot: lookRotation(dir), len };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ViroNode position={geo.mid} rotation={geo.rot} animation={{ name: 'fxBeamFade', run: true, loop: false }}>
      <ViroBox width={0.12} height={0.12} length={geo.len} materials={[glow('#FFFFFF', 0.95)]} />
      <ViroBox width={0.45} height={0.45} length={geo.len} materials={[glow(t.color, 0.5)]} />
      <ViroBox width={1.1} height={1.1} length={geo.len} materials={[glow(t.color, 0.18)]} />
    </ViroNode>
  );
});

type BurstSpec = {
  image: any;
  size: number;
  count: number;
  life: [number, number];
  impulse: number;
  gravity: number;
  rise?: number;
  /** Emit continuously for this long instead of one burst. */
  streamMs?: number;
  endColor?: string;
  grow?: number;
  flash?: number;
  /** Spawn sphere radius (default 0.08). */
  spread?: number;
};

const SPECS: Record<Burst['kind'], BurstSpec> = {
  spark: { image: SPARK, size: 0.05, count: 16, life: [200, 420], impulse: 1.4, gravity: -4, flash: 0.12 },
  shield: { image: SPARK, size: 0.06, count: 18, life: [250, 450], impulse: 1.2, gravity: 0 },
  explosion: { image: PUFF, size: 0.35, count: 40, life: [500, 1000], impulse: 3, gravity: 0.6, endColor: '#3A3A3A', grow: 2.2, flash: 0.45 },
  debris: { image: SPARK, size: 0.08, count: 14, life: [700, 1100], impulse: 3.5, gravity: -9 },
  smoke: { image: PUFF, size: 0.6, count: 60, life: [1800, 2600], impulse: 0.3, gravity: 0.15, streamMs: 1500, grow: 3 },
  heal: { image: SPARK, size: 0.06, count: 30, life: [700, 1100], impulse: 0.3, gravity: 0, rise: 0.8, streamMs: 600 },
  snare: { image: SPARK, size: 0.06, count: 28, life: [300, 600], impulse: 2, gravity: -2, flash: 0.25 },
  decoy: { image: PUFF, size: 0.25, count: 20, life: [400, 800], impulse: 1, gravity: 0.3 },
  loot: { image: SPARK, size: 0.07, count: 40, life: [700, 1300], impulse: 0.6, gravity: -1.5, rise: 2.2, streamMs: 400 },
  dust: { image: PUFF, size: 0.45, count: 36, life: [900, 1600], impulse: 1.2, gravity: 0.2, endColor: '#5E4C3A', grow: 2.6, spread: 0.5 },
  spore: { image: PUFF, size: 0.5, count: 30, life: [900, 1500], impulse: 0.8, gravity: 0.1, endColor: '#3E6B1E', grow: 3, flash: 0.3 },
  rift: { image: SPARK, size: 0.08, count: 40, life: [400, 900], impulse: 2.6, gravity: -1, flash: 0.5, endColor: '#5B2A86' },
  shock: { image: SPARK, size: 0.06, count: 30, life: [150, 350], impulse: 2.2, gravity: 0, flash: 0.3, spread: 0.8 },
  slam: { image: PUFF, size: 0.6, count: 60, life: [600, 1200], impulse: 4, gravity: -0.5, endColor: '#4A3A2A', grow: 2.4, flash: 0.9, spread: 1.2 },
  beam: { image: SPARK, size: 0.12, count: 50, life: [600, 1200], impulse: 0.4, gravity: 0, rise: 3, streamMs: 500, flash: 0.4 },
};

const BurstFx = memo(function BurstFx({ pl, b }: { pl: Placement; b: Burst }) {
  const pos = useMemo(
    () => (b.at === 'me' ? addScaled(addScaled(cam.pos, cam.fwd, 0.6), cam.up, -0.1) : resolve(pl, b.at)),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const s = SPECS[b.kind];
  const end = s.endColor ?? b.color;
  // Build the native props without undefined keys.
  const rate = s.streamMs ? s.count / (s.streamMs / 1000) : 0;
  const spawn: Record<string, unknown> = {
    particleLifetime: s.life,
    emissionRatePerSecond: [rate, rate],
    maxParticles: s.count + 10,
    spawnVolume: { shape: 'sphere', params: [b.kind === 'smoke' ? 0.6 : s.spread ?? 0.08], spawnOnSurface: false },
  };
  if (!s.streamMs) spawn.emissionBurst = [{ time: 0, min: s.count, max: s.count, cycles: 1 }];
  const physics: Record<string, unknown> = {
    velocity: {
      initialRange: [
        [-0.2, s.rise ?? 0, -0.2],
        [0.2, (s.rise ?? 0) * 1.3 + 0.1, 0.2],
      ],
    },
    acceleration: {
      initialRange: [
        [0, s.gravity, 0],
        [0, s.gravity, 0],
      ],
    },
  };
  if (s.impulse > 0.5) physics.explosiveImpulse = { impulse: s.impulse, position: [0, -0.05, 0], decelerationPeriod: 0.35 };
  return (
    <ViroNode position={pos}>
      {s.flash ? (
        <ViroSphere radius={s.flash} materials={[glow(b.color, 0.8)]} animation={{ name: s.flash > 0.2 ? 'fxBoom' : 'fxPop', run: true, loop: false }} />
      ) : null}
      <ViroParticleEmitter
        duration={s.streamMs ?? 100}
        run
        loop={false}
        fixedToEmitter={false}
        image={{ source: s.image, width: s.size, height: s.size, bloomThreshold: 0 }}
        spawnBehavior={spawn as any}
        particleAppearance={{
          opacity: { initialRange: [1, 1], factor: 'Time', interpolation: [{ endValue: 0, interval: [s.life[0] * 0.4, s.life[1]] }] },
          scale: {
            initialRange: [
              [1, 1, 1],
              [1.3, 1.3, 1.3],
            ],
            factor: 'Time',
            interpolation: [{ endValue: [s.grow ?? 0.4, s.grow ?? 0.4, s.grow ?? 0.4], interval: [0, s.life[1]] }],
          },
          color: { initialRange: [b.color, b.color], factor: 'Time', interpolation: [{ endValue: end, interval: [s.life[0] * 0.3, s.life[1]] }] },
        }}
        particlePhysics={physics as any}
      />
    </ViroNode>
  );
});

const DamageText = memo(function DamageText({ pl, t }: { pl: Placement; t: FloatText }) {
  const pos = useMemo(() => resolve(pl, t.at), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ViroText
      text={t.text}
      position={pos}
      width={1}
      height={0.4}
      scale={t.big ? [0.8, 0.8, 0.8] : [0.5, 0.5, 0.5]}
      transformBehaviors={['billboard']}
      style={{ fontSize: 30, color: t.color, textAlign: 'center', fontWeight: '900' }}
      animation={{ name: t.big ? 'fxFloatUpBig' : 'fxFloatUp', run: true, loop: false }}
    />
  );
});
