/**
 * Enemies: Rogue Scrap bots and the World Eater vanguard.
 * Each bot glides between host snapshots, faces you, flashes when hit, shows "!" when it spots
 * someone, and animates in the way it arrived (rise from the ground, push out of a wall,
 * descend from the sky). Burrowed burrowers sink and leave a dirt mound.
 */
import { ViroBox, ViroGameLoopUtils, ViroNode, ViroQuad, ViroSphere, ViroText } from '@reactvision/react-viro';
import { ReactNode, memo, useEffect, useRef, useState } from 'react';
import { fireWeapon } from '../../fx/director';
import { botLift, botScale } from '../../fx/shapes';
import { useFx } from '../../fx/store';
import { BOT_INFO } from '../../game/bots';
import { Vec2 } from '../../game/geo';
import { BotKind, BotMode } from '../../game/types';
import { Vec3 } from '../anchor';
import { Placement } from '../placement';
import { decal, glow, paint, ring, shadow, skin } from '../materials';
import { Bars, GroundRing, LightColumn, Octo, Diamond, easeOut, faceCam, useFaceCam, useGlide, useTimeline } from './common';

const ALERT_MS = 1600;
const FLASH_MS = 110;
const SPAWN_MS = 650;
const DIVE_MS = 500;

/** Bar height above the model base per kind (meters, before scale). */
const TOP: Partial<Record<BotKind, number>> = { pylon: 2.5, shade: 1.6, wallcrawler: 0.9, spore: 1.0, leech: 0.6, burrower: 1.2 };

export type BotView = {
  id: string;
  kind: BotKind;
  pos: Vec2;
  hp: number;
  maxHp: number;
  mode: BotMode;
  burrowed: boolean;
  hidden: boolean;
  latched: boolean;
};

type Mats = { body: string; eye: string; accent: string; flashing: boolean; angry: boolean; color: string };

export const BotModel = memo(
  function BotModel({ bot: b, pl }: { bot: BotView; pl: Placement }) {
    const lift = b.kind === 'leech' && b.latched ? 0.75 : botLift(b.kind);
    const target = pl.place(b.pos, lift);
    const glide = useGlide(target);
    const targetRef = useRef(target);
    targetRef.current = target;
    const faceRef = useFaceCam(() => targetRef.current);
    const flashSeq = useFx((s) => s.botFlash[b.id] ?? 0);
    const alertAt = useFx((s) => s.botAlert[b.id] ?? 0);
    const spawn = useFx((s) => s.spawnFx[b.id]);
    const [flashing, setFlashing] = useState(false);
    const [alerting, setAlerting] = useState(false);
    const emergeRef = useRef<any>(null);

    useEffect(() => {
      if (!flashSeq) return;
      setFlashing(true);
      const id = setTimeout(() => setFlashing(false), FLASH_MS);
      return () => clearTimeout(id);
    }, [flashSeq]);
    useEffect(() => {
      if (!alertAt) return;
      setAlerting(true);
      const id = setTimeout(() => setAlerting(false), ALERT_MS);
      return () => clearTimeout(id);
    }, [alertAt]);

    // Arrival: offset from where it came from → 0.
    useTimeline(
      spawn?.at ?? 0,
      (spawn?.at ?? 0) + SPAWN_MS,
      (k) => {
        if (!spawn) return;
        const e = 1 - easeOut(k);
        let off: Vec3 = [0, 0, 0];
        if (spawn.surface === 'ground') off = [0, -1.1 * e, 0];
        else if (spawn.surface === 'sky') off = [0, 4 * e, 0];
        else if (spawn.normal) {
          const n = pl.dir(spawn.normal);
          const l = Math.hypot(n[0], n[2]) || 1;
          off = [(-n[0] / l) * 0.9 * e, 0, (-n[2] / l) * 0.9 * e];
        }
        ViroGameLoopUtils.setPosition(emergeRef, off);
        ViroGameLoopUtils.setScale(emergeRef, spawn.surface === 'wall' ? [1, 1, 0.3 + 0.7 * (1 - e)] : [1, 1, 1]);
      },
      [spawn?.at],
    );

    // Burrowing: sink, then only the mound shows.
    const [sunk, setSunk] = useState(b.burrowed);
    const diveAt = useRef(0);
    useEffect(() => {
      if (b.burrowed) {
        diveAt.current = Date.now();
        const id = setTimeout(() => setSunk(true), DIVE_MS);
        return () => clearTimeout(id);
      }
      setSunk(false);
      // Surfaced again (possibly mid-dive): undo the sink offset the dive timeline wrote.
      if (diveAt.current) {
        diveAt.current = 0;
        ViroGameLoopUtils.setPosition(emergeRef, [0, 0, 0]);
      }
    }, [b.burrowed]);
    useTimeline(
      b.burrowed ? diveAt.current || Date.now() : 0,
      b.burrowed ? (diveAt.current || Date.now()) + DIVE_MS : 0,
      (k) => {
        if (b.burrowed) ViroGameLoopUtils.setPosition(emergeRef, [0, -1.2 * easeOut(k), 0]);
      },
      [b.burrowed],
    );

    if (b.hidden) return null;
    const s = botScale(b.kind);
    const color = BOT_INFO[b.kind].color;
    const angry = b.mode === 'attack' || b.mode === 'chase';
    const m: Mats = {
      flashing,
      angry,
      color,
      body: flashing ? 'botFlash' : bodyMat(b.kind, color),
      eye: flashing ? 'botFlash' : glow(angry ? '#FF2E2E' : eyeColor(b.kind)),
      accent: flashing ? 'botFlash' : accentMat(b.kind, color),
    };
    const yaw = faceCam(target);
    const shoot = () => fireWeapon({ targetId: b.id, targetKind: 'bot', weakPoint: false });
    const top = (TOP[b.kind] ?? 1.15) * s;

    return (
      <ViroNode ref={glide.ref} position={glide.initial}>
        {b.burrowed && (
          <ViroNode position={[0, -lift + 0.02, 0]}>
            <ViroQuad rotation={[-90, 0, 0]} width={1.4} height={1.4} materials={[decal('crack', '#6B4A2E', 0.9)]} />
            <ViroSphere position={[0, -0.05, 0]} scale={[1, 0.25, 1]} radius={0.45} materials={['m_rust']} />
          </ViroNode>
        )}
        {!sunk && (
          <ViroNode ref={emergeRef} onClick={shoot}>
            <ViroNode ref={faceRef} rotation={[0, yaw, 0]} scale={[s, s, s]}>
              {body(b.kind, m, b.latched)}
            </ViroNode>
            {alerting && (
              <ViroText
                text="!"
                position={[0, top + 0.35, 0]}
                width={0.6}
                height={0.6}
                scale={[0.9, 0.9, 0.9]}
                transformBehaviors={['billboard']}
                style={{ fontSize: 40, color: '#FF3B3B', textAlign: 'center', fontWeight: '900' }}
                animation={{ name: 'alertPop', run: true, loop: false }}
              />
            )}
            <Bars
              position={[0, top + 0.12, 0]}
              width={0.55}
              hp={b.hp}
              maxHp={b.maxHp}
              color={BOT_INFO[b.kind].vanguard ? '#FF3DA6' : '#FF4D5E'}
              label={BOT_INFO[b.kind].label}
              labelColor={color}
            />
          </ViroNode>
        )}
      </ViroNode>
    );
  },
  (a, b) =>
    a.pl === b.pl &&
    a.bot.pos.x === b.bot.pos.x &&
    a.bot.pos.y === b.bot.pos.y &&
    a.bot.hp === b.bot.hp &&
    a.bot.mode === b.bot.mode &&
    a.bot.burrowed === b.bot.burrowed &&
    a.bot.hidden === b.bot.hidden &&
    a.bot.latched === b.bot.latched,
);

const VANGUARD = new Set<BotKind>(['burrower', 'wallcrawler', 'spore', 'leech', 'shade', 'pylon']);

export function bodyMat(kind: BotKind, color: string): string {
  if (kind === 'shade') return shadow('#1A0B2E', 0.65);
  if (kind === 'leech') return skin('metal', color, 0.7);
  if (VANGUARD.has(kind)) return skin('chitin', color, 0.6);
  return skin(kind === 'bulwark' || kind === 'warden' ? 'rust' : 'metal', color, 0.5);
}
export function accentMat(kind: BotKind, color: string): string {
  if (VANGUARD.has(kind)) return glow(color, 0.9);
  return kind === 'bulwark' ? 'm_hazard' : 'm_metal';
}
export function eyeColor(kind: BotKind): string {
  if (kind === 'spore') return '#C8FF6A';
  if (kind === 'leech') return '#7FE7FF';
  if (kind === 'shade' || kind === 'wallcrawler' || kind === 'pylon') return '#FF3DA6';
  return '#FF6A3D';
}

/** The model for each kind, in a frame where +Z faces the camera. */
function body(kind: BotKind, m: Mats, latched: boolean): ReactNode {
  switch (kind) {
    case 'burrower':
      return <Burrower m={m} />;
    case 'wallcrawler':
      return <Wallcrawler m={m} />;
    case 'spore':
      return <Spore m={m} />;
    case 'leech':
      return <Leech m={m} latched={latched} />;
    case 'shade':
      return <Shade m={m} />;
    case 'pylon':
      return <Pylon m={m} />;
    default:
      return <ScrapBot kind={kind} m={m} />;
  }
}

/** Rogue Scrap: a round metal body with a big eye, antenna and blaster; extras per kind. */
function ScrapBot({ kind, m }: { kind: BotKind; m: Mats }) {
  return (
    <ViroNode animation={{ name: 'bob', run: true, loop: true }}>
      <ViroSphere position={[0, 0.45, 0]} radius={0.3} materials={[m.body]} />
      {/* Panel belt and visor */}
      <ViroBox position={[0, 0.42, 0]} width={0.62} height={0.08} length={0.62} materials={['m_rust']} />
      <ViroBox position={[0, 0.56, 0.2]} width={0.3} height={0.14} length={0.14} materials={['m_dark']} />
      <ViroSphere position={[0, 0.56, 0.28]} radius={m.angry ? 0.085 : 0.07} materials={[m.eye]} />
      {/* Antenna */}
      <ViroBox position={[0, 0.85, 0]} width={0.025} height={0.25} length={0.025} materials={['m_metal']} />
      <ViroSphere position={[0, 0.98, 0]} radius={0.045} materials={[m.eye]} animation={{ name: 'throb', run: true, loop: true }} />
      {/* Arms + blaster */}
      <ViroBox position={[-0.33, 0.4, 0]} width={0.12} height={0.08} length={0.1} materials={['m_metal']} />
      <ViroBox position={[0.33, 0.4, 0]} width={0.12} height={0.08} length={0.1} materials={['m_metal']} />
      <ViroBox position={[0.33, 0.4, 0.14]} width={0.06} height={0.06} length={0.2} materials={['m_dark']} />
      <ViroSphere position={[0.33, 0.4, 0.25]} radius={0.025} materials={[glow('#FF3B3B')]} />
      {kind === 'gnat' && (
        <ViroNode position={[0, 0.62, -0.05]} animation={{ name: 'spinFast', run: true, loop: true }}>
          <ViroQuad rotation={[-90, 0, 0]} width={0.9} height={0.12} materials={[glow('#E8E84A', 0.35)]} />
          <ViroQuad rotation={[-90, 90, 0]} width={0.9} height={0.12} materials={[glow('#E8E84A', 0.35)]} />
        </ViroNode>
      )}
      {(kind === 'skitter' || kind === 'hopper') &&
        [-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <ViroBox
              key={`${sx}${sz}`}
              position={[sx * 0.24, 0.12, sz * 0.16]}
              rotation={[0, 0, sx * (kind === 'hopper' ? 20 : 35)]}
              width={0.04}
              height={kind === 'hopper' ? 0.34 : 0.26}
              length={0.04}
              materials={['m_metal']}
            />
          )),
        )}
      {kind === 'bulwark' && <ViroBox position={[0, 0.42, 0.36]} width={0.7} height={0.55} length={0.05} materials={[m.accent]} />}
      {kind === 'warden' && (
        <>
          <ViroBox position={[-0.32, 0.66, 0]} rotation={[0, 0, 25]} width={0.22} height={0.08} length={0.3} materials={['m_rust']} />
          <ViroBox position={[0.32, 0.66, 0]} rotation={[0, 0, -25]} width={0.22} height={0.08} length={0.3} materials={['m_rust']} />
          {[-0.12, 0, 0.12].map((x) => (
            <ViroBox key={x} position={[x, 0.8, 0]} width={0.05} height={0.16} length={0.05} materials={[glow('#B04BFF')]} />
          ))}
        </>
      )}
    </ViroNode>
  );
}

/** Burrower: a segmented worm rearing out of the ground with snapping mandibles. */
function Burrower({ m }: { m: Mats }) {
  const segs: [number, number, number][] = [
    [0, 0.12, -0.25],
    [0, 0.3, -0.1],
    [0, 0.52, 0.02],
    [0, 0.75, 0.08],
  ];
  return (
    <ViroNode>
      <ViroQuad position={[0, 0.02, -0.1]} rotation={[-90, 0, 0]} width={1.2} height={1.2} materials={[decal('crack', '#6B4A2E', 0.9)]} />
      {segs.map((p, i) => (
        <ViroSphere key={i} position={p} radius={0.24 - i * 0.025} materials={[m.body]} />
      ))}
      {segs.slice(0, 3).map((p, i) => (
        <ViroBox key={`r${i}`} position={[p[0], p[1] + 0.02, p[2] - 0.02]} width={0.44 - i * 0.05} height={0.035} length={0.36 - i * 0.04} materials={['m_rust']} />
      ))}
      {/* Head */}
      <ViroNode position={[0, 0.82, 0.16]}>
        <ViroSphere radius={0.13} materials={[m.body]} />
        <ViroSphere position={[-0.07, 0.06, 0.1]} radius={0.03} materials={[m.eye]} />
        <ViroSphere position={[0.07, 0.06, 0.1]} radius={0.03} materials={[m.eye]} />
        <ViroNode position={[-0.07, -0.04, 0.1]} animation={{ name: 'chomp', run: true, loop: true }}>
          <ViroBox position={[0, 0, 0.08]} rotation={[0, 25, 0]} width={0.035} height={0.035} length={0.18} materials={['m_dark']} />
        </ViroNode>
        <ViroNode position={[0.07, -0.04, 0.1]} animation={{ name: 'chomp', run: true, loop: true }}>
          <ViroBox position={[0, 0, 0.08]} rotation={[0, -25, 0]} width={0.035} height={0.035} length={0.18} materials={['m_dark']} />
        </ViroNode>
      </ViroNode>
    </ViroNode>
  );
}

/** Wallcrawler: a flat, many-legged crab stuck to the wall facing you, with a glowing acid sac. */
function Wallcrawler({ m }: { m: Mats }) {
  return (
    <ViroNode rotation={[90, 0, 0]}>
      <ViroQuad position={[0, -0.06, 0]} rotation={[-90, 0, 0]} width={1.3} height={1.3} materials={[decal('rift', '#FF3DA6', 0.8, true)]} />
      <ViroSphere scale={[1, 0.32, 0.8]} radius={0.32} materials={[m.body]} />
      <ViroSphere position={[0, 0.06, -0.12]} scale={[1, 0.6, 1]} radius={0.12} materials={[glow('#9BE15D', 0.9)]} animation={{ name: 'throb', run: true, loop: true }} />
      <ViroSphere position={[-0.08, 0.1, 0.18]} radius={0.035} materials={[m.eye]} />
      <ViroSphere position={[0.08, 0.1, 0.18]} radius={0.035} materials={[m.eye]} />
      {[-1, 1].flatMap((sx) =>
        [-0.16, 0, 0.16].map((z) => (
          <ViroNode key={`${sx}${z}`} position={[sx * 0.26, 0, z]} rotation={[0, sx * (z * 120), sx * -15]}>
            <ViroBox position={[sx * 0.14, 0, 0]} width={0.3} height={0.035} length={0.035} materials={[m.body]} />
            <ViroBox position={[sx * 0.3, -0.05, 0]} rotation={[0, 0, sx * 40]} width={0.14} height={0.03} length={0.03} materials={['m_dark']} />
          </ViroNode>
        )),
      )}
    </ViroNode>
  );
}

/** Spore Pod: a pulsing cluster of pods with a faint slowing cloud around it. */
function Spore({ m }: { m: Mats }) {
  const pods: [number, number, number, number][] = [
    [0, 0.32, 0, 0.3],
    [0.24, 0.2, 0.08, 0.18],
    [-0.22, 0.18, 0.1, 0.16],
    [0.05, 0.18, -0.24, 0.17],
    [0.02, 0.62, 0.02, 0.13],
  ];
  return (
    <ViroNode>
      <ViroNode animation={{ name: 'swell', run: true, loop: true }}>
        {pods.map(([x, y, z, r], i) => (
          <ViroSphere key={i} position={[x, y, z]} radius={r} materials={[m.body]} />
        ))}
        {pods.map(([x, y, z, r], i) => (
          <ViroSphere key={`g${i}`} position={[x, y + r * 0.55, z + r * 0.55]} radius={r * 0.3} materials={[m.eye]} />
        ))}
      </ViroNode>
      <GroundRing size={6} color="#9BE15D" alpha={0.35} pulse />
    </ViroNode>
  );
}

/** Leech Drone: a hovering disc with dangling tendrils; latched ones drain the chest below. */
function Leech({ m, latched }: { m: Mats; latched: boolean }) {
  return (
    <ViroNode animation={{ name: 'hover', run: !latched, loop: true }}>
      <ViroNode animation={{ name: 'spin', run: true, loop: true }}>
        <ViroSphere scale={[1, 0.28, 1]} radius={0.32} materials={[m.body]} />
        <ViroQuad position={[0, -0.1, 0]} rotation={[90, 0, 0]} width={0.7} height={0.7} materials={[ring('#7FE7FF', 0.9)]} />
        <ViroSphere position={[0, 0.06, 0]} radius={0.09} materials={[m.eye]} />
      </ViroNode>
      {[0, 72, 144, 216, 288].map((a) => {
        const r = (a * Math.PI) / 180;
        const len = latched ? 0.7 : 0.45;
        return (
          <ViroBox
            key={a}
            position={[Math.sin(r) * 0.2, -0.08 - len / 2, Math.cos(r) * 0.2]}
            rotation={[Math.cos(r) * 10, 0, -Math.sin(r) * 10]}
            width={0.025}
            height={len}
            length={0.025}
            materials={[latched ? glow('#7FE7FF', 0.8) : paint('#2A3440')]}
          />
        );
      })}
      {latched && (
        <ViroNode position={[0, -0.75, 0]}>
          <LightColumn height={0.7} width={0.18} color="#7FE7FF" alpha={0.5} />
        </ViroNode>
      )}
    </ViroNode>
  );
}

/** Shade: a dark see-through wisp with burning eyes. */
function Shade({ m }: { m: Mats }) {
  return (
    <ViroNode animation={{ name: 'hover', run: true, loop: true }}>
      <ViroNode animation={{ name: 'flicker', run: true, loop: true }}>
        <ViroSphere position={[0, 0.95, 0]} radius={0.24} materials={[m.body]} />
        <ViroSphere position={[0, 0.62, 0]} scale={[1, 1.4, 1]} radius={0.22} materials={[m.body]} />
        <ViroSphere position={[0, 0.28, 0]} scale={[1, 1.3, 1]} radius={0.15} materials={[shadow('#1A0B2E', 0.4)]} />
        <ViroSphere position={[0, 0.05, 0]} radius={0.08} materials={[shadow('#1A0B2E', 0.25)]} />
      </ViroNode>
      <ViroSphere position={[-0.08, 1.0, 0.2]} radius={0.04} materials={[m.eye]} />
      <ViroSphere position={[0.08, 1.0, 0.2]} radius={0.04} materials={[m.eye]} />
      <ViroSphere position={[0, 0.85, 0]} radius={0.36} materials={[glow('#5B2A86', 0.25)]} />
    </ViroNode>
  );
}

/** Relay Pylon: a crystal spire on a metal base that shields the Dead Signal. */
function Pylon({ m }: { m: Mats }) {
  return (
    <ViroNode>
      <Octo position={[0, 0.15, 0]} radius={0.35} height={0.3} mat="m_metal" />
      <Octo position={[0, 0.33, 0]} radius={0.25} height={0.08} mat={m.accent} />
      <ViroNode position={[0, 1.2, 0]} animation={{ name: 'spinSlow', run: true, loop: true }}>
        <Diamond size={0.42} mat={m.body} stretch={3.2} />
        <Diamond size={0.48} mat={glow('#FF3DA6', 0.3)} stretch={3.3} />
      </ViroNode>
      <ViroSphere position={[0, 2.35, 0]} radius={0.08} materials={[m.eye]} animation={{ name: 'throb', run: true, loop: true }} />
      <GroundRing size={1.4} color="#FF3DA6" alpha={0.8} pulse />
    </ViroNode>
  );
}
