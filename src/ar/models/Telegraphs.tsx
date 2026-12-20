/**
 * Warnings drawn on the world before something happens:
 *  - boss attack telegraphs (rings, beam lines, volley targets) that fill up until they land;
 *  - emergences: a growing crack + dust (ground), a rift tearing open + sparks (wall),
 *    or a beam of light (sky), for the 1.5 s before an enemy arrives.
 */
import { ViroBox, ViroGameLoopUtils, ViroNode, ViroParticleEmitter, ViroQuad } from '@reactvision/react-viro';
import { memo, useRef } from 'react';
import { RIFT_WALL_H } from '../../fx/shapes';
import { Vec2 } from '../../game/geo';
import { EmergeKind, Surface, Telegraph } from '../../game/types';
import { Placement, bearingVec, yawToward } from '../placement';
import { decal, glow } from '../materials';
import { GroundRing, LightColumn, easeOut, useTimeline } from './common';

const SPARK = require('../../../assets/fx/spark.png');
const PUFF = require('../../../assets/fx/particle.png');

/** One boss telegraph. `landsAtLocal` is Date.now() time it lands. */
export const TelegraphModel = memo(
  function TelegraphModel({ t, landsAtLocal, pl, color }: { t: Telegraph; landsAtLocal: number; pl: Placement; color: string }) {
    const start = useRef(Date.now()).current;
    if (t.kind === 'line') return <LineTelegraph t={t} start={start} end={landsAtLocal} pl={pl} color={color} />;
    const spots = t.kind === 'target' && t.targets?.length ? t.targets : [t.pos];
    return (
      <>
        {spots.map((p, i) => (
          <DiscTelegraph key={i} pos={p} radius={t.radius ?? 2} start={start} end={landsAtLocal} pl={pl} cross={t.kind === 'target'} color={color} />
        ))}
      </>
    );
  },
  (a, b) => a.pl === b.pl && a.landsAtLocal === b.landsAtLocal && a.t.pos.x === b.t.pos.x && a.t.pos.y === b.t.pos.y,
);

function DiscTelegraph({ pos, radius, start, end, pl, cross, color }: { pos: Vec2; radius: number; start: number; end: number; pl: Placement; cross: boolean; color: string }) {
  const fill = useRef<any>(null);
  useTimeline(start, end, (k) => ViroGameLoopUtils.setScale(fill, [Math.max(0.02, k), 1, Math.max(0.02, k)]), [end]);
  const d = radius * 2;
  return (
    <ViroNode position={pl.place(pos, 0.03)}>
      <ViroQuad rotation={[-90, 0, 0]} width={d} height={d} materials={['m_telegraph']} animation={{ name: 'throb', run: true, loop: true }} />
      <ViroNode ref={fill} scale={[0.02, 1, 0.02]}>
        <ViroQuad position={[0, 0.01, 0]} rotation={[-90, 0, 0]} width={d} height={d} materials={['m_telegraphFill']} />
      </ViroNode>
      <GroundRing size={d * 1.05} color={color} alpha={0.95} y={0.015} />
      {cross && (
        <>
          <ViroBox position={[0, 0.02, 0]} width={d * 0.9} height={0.01} length={0.06} materials={[glow(color)]} />
          <ViroBox position={[0, 0.02, 0]} width={0.06} height={0.01} length={d * 0.9} materials={[glow(color)]} />
          <ViroBox position={[0, 2.5, 0]} width={0.05} height={5} length={0.05} materials={[glow(color, 0.4)]} />
        </>
      )}
    </ViroNode>
  );
}

function LineTelegraph({ t, start, end, pl, color }: { t: Telegraph; start: number; end: number; pl: Placement; color: string }) {
  const fill = useRef<any>(null);
  const L = t.length ?? 14;
  const W = t.width ?? 1.6;
  const sweep = t.sweep ?? 0;
  const yaw = yawToward(pl.dir(bearingVec(t.angle ?? 0)));
  // Sweeping beam: the line swings from one edge of the arc to the other while it charges.
  const yawA = yawToward(pl.dir(bearingVec((t.angle ?? 0) - sweep / 2)));
  const yawB = yawToward(pl.dir(bearingVec((t.angle ?? 0) + sweep / 2)));
  const span = ((yawB - yawA + 540) % 360) - 180;
  const turn = useRef<any>(null);
  useTimeline(
    start,
    end,
    (k) => {
      ViroGameLoopUtils.setScale(fill, [1, 1, Math.max(0.02, k)]);
      if (sweep) ViroGameLoopUtils.setRotation(turn, [0, yawA + span * k, 0]);
    },
    [end, sweep, yawA, span],
  );
  return (
    <ViroNode position={pl.place(t.pos, 0.03)}>
      {sweep ? (
        <>
          <EdgeRay yaw={yawA} L={L} color={color} />
          <EdgeRay yaw={yawB} L={L} color={color} />
        </>
      ) : null}
      <ViroNode ref={turn} rotation={[0, sweep ? yawA : yaw, 0]}>
      <ViroQuad position={[0, 0, L / 2]} rotation={[-90, 0, 0]} width={W} height={L} materials={[decal('telegraph', '#FFFFFF', 0.55, true)]} animation={{ name: 'throb', run: true, loop: true }} />
      <ViroNode ref={fill} scale={[1, 1, 0.02]}>
        <ViroQuad position={[0, 0.01, L / 2]} rotation={[-90, 0, 0]} width={W * 0.9} height={L} materials={['m_telegraphFill']} />
      </ViroNode>
      <ViroBox position={[-W / 2, 0.02, L / 2]} width={0.05} height={0.01} length={L} materials={[glow(color)]} />
      <ViroBox position={[W / 2, 0.02, L / 2]} width={0.05} height={0.01} length={L} materials={[glow(color)]} />
      </ViroNode>
    </ViroNode>
  );
}

/** Faint edge of a sweeping beam's arc. */
function EdgeRay({ yaw, L, color }: { yaw: number; L: number; color: string }) {
  return (
    <ViroNode rotation={[0, yaw, 0]}>
      <ViroBox position={[0, 0.02, L / 2]} width={0.04} height={0.01} length={L} materials={[glow(color, 0.4)]} />
    </ViroNode>
  );
}

export type EmergenceView = {
  id: string;
  kind: EmergeKind;
  pos: Vec2;
  surface: Surface;
  normal?: Vec2;
  /** Date.now() times. */
  startLocal: number;
  spawnLocal: number;
};

export const EMERGE_COLOR = (kind: EmergeKind) => (kind === 'cache' ? '#FFD45C' : kind === 'leech' ? '#7FE7FF' : kind === 'pylon' || kind === 'shade' || kind === 'wallcrawler' ? '#FF3DA6' : '#FF8A3C');

/** The warning before something comes out of the ground, a wall, or the sky. */
export const EmergenceModel = memo(
  function EmergenceModel({ e, pl }: { e: EmergenceView; pl: Placement }) {
    const grow = useRef<any>(null);
    const color = EMERGE_COLOR(e.kind);
    useTimeline(
      e.startLocal,
      e.spawnLocal,
      (k) => {
        const g = easeOut(k);
        if (e.surface === 'ground') ViroGameLoopUtils.setScale(grow, [0.25 + g, 1, 0.25 + g]);
        else if (e.surface === 'wall') ViroGameLoopUtils.setScale(grow, [0.4 + 0.6 * g, 0.1 + 0.9 * g, 1]);
        else ViroGameLoopUtils.setScale(grow, [0.3 + 0.7 * g, 1, 0.3 + 0.7 * g]);
      },
      [e.spawnLocal],
    );
    if (e.surface === 'wall') {
      const yaw = e.normal ? yawToward(pl.dir(e.normal)) : 0;
      return (
        <ViroNode position={pl.place(e.pos, RIFT_WALL_H)} rotation={[0, yaw, 0]}>
          <ViroNode ref={grow} scale={[0.4, 0.1, 1]}>
            <ViroQuad width={1.3} height={2} materials={[decal('rift', color, 1, true)]} animation={{ name: 'flicker', run: true, loop: true }} />
            <ViroQuad position={[0, 0, 0.01]} width={2.2} height={2.6} materials={[glow(color, 0.12)]} />
          </ViroNode>
          <Sparks color={color} />
        </ViroNode>
      );
    }
    if (e.surface === 'sky') {
      return (
        <ViroNode position={pl.place(e.pos, 0)}>
          <ViroNode ref={grow} scale={[0.3, 1, 0.3]}>
            <LightColumn height={14} width={1.2} color={color} alpha={0.45} />
          </ViroNode>
          <GroundRing size={2.2} color={color} alpha={0.95} pulse />
        </ViroNode>
      );
    }
    const big = e.kind === 'maw' || e.kind === 'hollow_king' || e.kind === 'dead_signal';
    return (
      <ViroNode position={pl.place(e.pos, 0)}>
        <ViroNode ref={grow} scale={[0.25, 1, 0.25]}>
          <ViroQuad position={[0, 0.03, 0]} rotation={[-90, 0, 0]} width={big ? 4 : 1.6} height={big ? 4 : 1.6} materials={[decal('crack', '#2A1A10', 0.95)]} />
          <ViroQuad position={[0, 0.035, 0]} rotation={[-90, 0, 0]} width={big ? 3 : 1.2} height={big ? 3 : 1.2} materials={[decal('crack', color, 0.6, true)]} />
        </ViroNode>
        <GroundRing size={big ? 4.5 : 1.8} color={color} alpha={0.8} pulse />
        <Dust />
      </ViroNode>
    );
  },
  (a, b) => a.pl === b.pl && a.e.id === b.e.id && a.e.spawnLocal === b.e.spawnLocal,
);

function Dust() {
  return (
    <ViroParticleEmitter
      position={[0, 0.05, 0]}
      duration={1600}
      run
      loop={false}
      fixedToEmitter
      image={{ source: PUFF, width: 0.35, height: 0.35, bloomThreshold: 1 }}
      spawnBehavior={{ particleLifetime: [600, 1100], emissionRatePerSecond: [26, 32], maxParticles: 40, spawnVolume: { shape: 'sphere', params: [0.5], spawnOnSurface: true } } as any}
      particleAppearance={{
        opacity: { initialRange: [0.7, 0.9], factor: 'Time', interpolation: [{ endValue: 0, interval: [300, 1100] }] },
        color: { initialRange: ['#8A7258', '#6B5A48'] },
        scale: { initialRange: [[1, 1, 1], [1.3, 1.3, 1.3]], factor: 'Time', interpolation: [{ endValue: [2.5, 2.5, 2.5], interval: [0, 1100] }] },
      } as any}
      particlePhysics={{ velocity: { initialRange: [[-0.3, 0.3, -0.3], [0.3, 1.0, 0.3]] }, acceleration: { initialRange: [[0, -0.8, 0], [0, -0.8, 0]] } } as any}
    />
  );
}

function Sparks({ color }: { color: string }) {
  return (
    <ViroParticleEmitter
      position={[0, 0, 0.05]}
      duration={1600}
      run
      loop={false}
      fixedToEmitter
      image={{ source: SPARK, width: 0.07, height: 0.07, bloomThreshold: 0 }}
      spawnBehavior={{ particleLifetime: [250, 600], emissionRatePerSecond: [40, 50], maxParticles: 50, spawnVolume: { shape: 'box', params: [0.2, 1.2, 0.05], spawnOnSurface: false } } as any}
      particleAppearance={{
        opacity: { initialRange: [1, 1], factor: 'Time', interpolation: [{ endValue: 0, interval: [150, 600] }] },
        color: { initialRange: [color, '#FFFFFF'] },
      } as any}
      particlePhysics={{ velocity: { initialRange: [[-0.8, -0.3, 0.4], [0.8, 0.8, 1.6]] }, acceleration: { initialRange: [[0, -3, 0], [0, -3, 0]] } } as any}
    />
  );
}
