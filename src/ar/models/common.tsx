/**
 * Building blocks for the AR models: animations, smoothing, billboard bars,
 * ground rings, light columns, and primitive composites (octagonal prisms, diamonds).
 * Per-frame motion goes through onFrame (ViroGameLoop) + ViroGameLoopUtils, never React state.
 */
import { ViroAnimations, ViroBox, ViroGameLoopUtils, ViroNode, ViroQuad, ViroText } from '@reactvision/react-viro';
import { ReactNode, memo, useEffect, useRef } from 'react';
import { useSession } from '../../state/session';
import { Vec3 } from '../anchor';
import { cam, onFrame } from '../camera';
import { glow, ring } from '../materials';

ViroAnimations.registerAnimations({
  spin: { properties: { rotateY: '+=90' }, duration: 1500 },
  spinFast: { properties: { rotateY: '+=90' }, duration: 450 },
  spinSlow: { properties: { rotateY: '+=90' }, duration: 4000 },
  spinRev: { properties: { rotateY: '-=90' }, duration: 2200 },
  spinX: { properties: { rotateX: '+=90' }, duration: 2600 },
  spinZ: { properties: { rotateZ: '+=90' }, duration: 3200 },
  bobUp: { properties: { positionY: '+=0.12' }, duration: 700, easing: 'EaseInEaseOut' },
  bobDown: { properties: { positionY: '-=0.12' }, duration: 700, easing: 'EaseInEaseOut' },
  bob: [['bobUp', 'bobDown']],
  hoverUp: { properties: { positionY: '+=0.25' }, duration: 1400, easing: 'EaseInEaseOut' },
  hoverDown: { properties: { positionY: '-=0.25' }, duration: 1400, easing: 'EaseInEaseOut' },
  hover: [['hoverUp', 'hoverDown']],
  swellUp: { properties: { scaleX: 1.12, scaleY: 1.12, scaleZ: 1.12 }, duration: 600, easing: 'EaseInEaseOut' },
  swellDown: { properties: { scaleX: 1, scaleY: 1, scaleZ: 1 }, duration: 600, easing: 'EaseInEaseOut' },
  swell: [['swellUp', 'swellDown']],
  ringGrow: { properties: { scaleX: 1.6, scaleY: 1.6, scaleZ: 1.6, opacity: 0 }, duration: 1300, easing: 'EaseOut' },
  ringReset: { properties: { scaleX: 0.7, scaleY: 0.7, scaleZ: 0.7, opacity: 1 }, duration: 1 },
  ringPulse: [['ringReset', 'ringGrow']],
  fadeLo: { properties: { opacity: 0.35 }, duration: 500, easing: 'EaseInEaseOut' },
  fadeHi: { properties: { opacity: 1 }, duration: 500, easing: 'EaseInEaseOut' },
  throb: [['fadeLo', 'fadeHi']],
  flickLo: { properties: { opacity: 0.15 }, duration: 90 },
  flickHi: { properties: { opacity: 0.9 }, duration: 140 },
  flicker: [['flickLo', 'flickHi', 'flickLo', 'flickHi', 'fadeHi']],
  alertPop: { properties: { scaleX: 1.4, scaleY: 1.4, scaleZ: 1.4 }, duration: 180, easing: 'Bounce' },
  jawOpen: { properties: { rotateX: -35 }, duration: 260, easing: 'EaseOut' },
  jawClose: { properties: { rotateX: 0 }, duration: 160, easing: 'EaseIn' },
  chomp: [['jawOpen', 'jawClose']],
});

/** Host clock now (ms). */
export const hostNow = () => Date.now() - useSession.getState().clockOffset;

/** Yaw (degrees) that turns a node at `pos` so its +Z faces the camera. */
export function faceCam(pos: Vec3): number {
  if (!cam.ready) return 0;
  return (Math.atan2(cam.pos[0] - pos[0], cam.pos[2] - pos[2]) * 180) / Math.PI;
}

/** Minimum ms between per-frame native position writes for gliding nodes (~30 Hz). */
export const GLIDE_SEND_MS = 33;

/**
 * Smoothly glide a node toward `target` every frame (host snapshots arrive ~2×/s).
 * Returns the ref to put on the node and the initial position to pass as its `position`
 * prop (constant, so React never fights the per-frame updates). Big jumps snap.
 */
export function useGlide(target: Vec3, snap = 5, rate = 7) {
  const ref = useRef<any>(null);
  const initial = useRef<Vec3>(target).current;
  const cur = useRef<Vec3>([...target] as Vec3);
  const tgt = useRef<Vec3>(target);
  tgt.current = target;
  useEffect(() => {
    // The smoothing runs every frame in JS; the native write is capped at ~30 Hz
    // (each write is a bridge command), with a final flush when the glide settles.
    let sent: Vec3 = cur.current;
    let lastSent = 0;
    return onFrame((dt, now) => {
      const c = cur.current;
      const t = tgt.current;
      const dx = t[0] - c[0];
      const dy = t[1] - c[1];
      const dz = t[2] - c[2];
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.003) {
        if (sent !== c) {
          sent = c;
          lastSent = now;
          ViroGameLoopUtils.setPosition(ref, c);
        }
        return;
      }
      const k = d > snap ? 1 : 1 - Math.exp(-Math.min(0.1, dt) * rate);
      cur.current = [c[0] + dx * k, c[1] + dy * k, c[2] + dz * k];
      if (k === 1 || now - lastSent >= GLIDE_SEND_MS) {
        sent = cur.current;
        lastSent = now;
        ViroGameLoopUtils.setPosition(ref, cur.current);
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { ref, initial };
}

/** A node that glides to `position`. */
export function Glide({ position, children, onClick }: { position: Vec3; children: ReactNode; onClick?: () => void }) {
  const g = useGlide(position);
  return (
    <ViroNode ref={g.ref} position={g.initial} onClick={onClick}>
      {children}
    </ViroNode>
  );
}

/** Keeps a node facing the camera around Y only (models that should look at you but stay upright). */
export function useFaceCam(getPos: () => Vec3, everyMs = 100) {
  const ref = useRef<any>(null);
  useEffect(() => {
    let last = 0;
    return onFrame((_dt, now) => {
      if (now - last < everyMs || !cam.ready) return;
      last = now;
      ViroGameLoopUtils.setRotation(ref, [0, faceCam(getPos()), 0]);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** One horizontal bar (fills from the left). */
function BarRow({ y, w, h, frac, mat }: { y: number; w: number; h: number; frac: number; mat: string }) {
  const f = clamp01(frac);
  return (
    <>
      <ViroBox position={[0, y, -0.002]} width={w + 0.02} height={h + 0.02} length={0.002} materials={['m_barFrame']} />
      {f > 0.001 && <ViroBox position={[-(w * (1 - f)) / 2, y, 0]} width={w * f} height={h} length={0.004} materials={[mat]} />}
    </>
  );
}

/** HP (and optional shield) bars, always facing you, with an optional label above. */
export const Bars = memo(function Bars({
  position,
  width = 0.7,
  hp,
  maxHp,
  shield = 0,
  maxShield = 0,
  color = '#FF4D5E',
  label,
  labelColor = '#FFFFFF',
  scale = 1,
}: {
  position: Vec3;
  width?: number;
  hp: number;
  maxHp: number;
  shield?: number;
  maxShield?: number;
  color?: string;
  label?: string;
  labelColor?: string;
  scale?: number;
}) {
  const h = 0.05;
  return (
    <ViroNode position={position} scale={[scale, scale, scale]} transformBehaviors={['billboard']}>
      <BarRow y={0} w={width} h={h} frac={maxHp > 0 ? hp / maxHp : 0} mat={glow(color)} />
      {maxShield > 0 && <BarRow y={h + 0.03} w={width} h={h * 0.6} frac={shield / maxShield} mat={glow('#3D8BFF')} />}
      {label ? (
        <ViroText
          text={label}
          position={[0, maxShield > 0 ? 0.2 : 0.15, 0]}
          width={3}
          height={0.3}
          scale={[0.4, 0.4, 0.4]}
          style={{ fontSize: 18, color: labelColor, textAlign: 'center', fontWeight: '700' }}
        />
      ) : null}
    </ViroNode>
  );
});

/** A flat glowing ring on the ground (diameter `size`), optionally pulsing outward. */
export function GroundRing({ size, color, alpha = 0.9, pulse = false, y = 0.02 }: { size: number; color: string; alpha?: number; pulse?: boolean; y?: number }) {
  return (
    <ViroNode position={[0, y, 0]}>
      <ViroQuad rotation={[-90, 0, 0]} width={size} height={size} materials={[ring(color, alpha)]} />
      {pulse && (
        <ViroQuad
          rotation={[-90, 0, 0]}
          width={size}
          height={size}
          materials={[ring(color, alpha * 0.7)]}
          animation={{ name: 'ringPulse', run: true, loop: true }}
        />
      )}
    </ViroNode>
  );
}

/** A soft vertical column of light (two crossed quads plus a thin core). */
export function LightColumn({ height, width, color, alpha = 0.35 }: { height: number; width: number; color: string; alpha?: number }) {
  return (
    <ViroNode position={[0, height / 2, 0]}>
      <ViroQuad width={width} height={height} materials={[glow(color, alpha * 0.5)]} />
      <ViroQuad rotation={[0, 90, 0]} width={width} height={height} materials={[glow(color, alpha * 0.5)]} />
      <ViroBox width={width * 0.12} height={height} length={width * 0.12} materials={[glow(color, Math.min(1, alpha * 1.6))]} />
    </ViroNode>
  );
}

/** An octagonal prism (two boxes, one turned 45°): a cheap cylinder. */
export function Octo({ position = [0, 0, 0], radius, height, mat }: { position?: Vec3; radius: number; height: number; mat: string }) {
  const s = radius * 1.64; // box width for an octagon of this circumradius-ish
  return (
    <ViroNode position={position}>
      <ViroBox width={s} height={height} length={s} materials={[mat]} />
      <ViroBox rotation={[0, 45, 0]} width={s} height={height} length={s} materials={[mat]} />
    </ViroNode>
  );
}

/** A diamond / crystal (a box stood on its corner). */
export function Diamond({ position = [0, 0, 0], size, mat, stretch = 1.4 }: { position?: Vec3; size: number; mat: string; stretch?: number }) {
  return (
    <ViroNode position={position} scale={[1, stretch, 1]}>
      <ViroBox rotation={[45, 0, 35.26]} width={size} height={size} length={size} materials={[mat]} />
    </ViroNode>
  );
}

/** A billboard label. */
export function Label({ text, position, color = '#FFFFFF', size = 0.5, width = 3 }: { text: string; position: Vec3; color?: string; size?: number; width?: number }) {
  return (
    <ViroText
      text={text}
      position={position}
      width={width}
      height={0.5}
      scale={[size, size, size]}
      transformBehaviors={['billboard']}
      style={{ fontSize: 22, color, textAlign: 'center', fontWeight: '700' }}
    />
  );
}

/**
 * Runs `fn(k)` every frame with k going 0 → 1 between `from` and `to` (Date.now() ms),
 * then once more with k = 1. Used for spawn rises, telegraph fills, sinking.
 */
export function useTimeline(from: number, to: number, fn: (k: number) => void, deps: unknown[]) {
  useEffect(() => {
    if (!(to > from)) {
      fn(1);
      return;
    }
    let done = false;
    const off = onFrame((_dt, now) => {
      if (done) return;
      const k = clamp01((now - from) / (to - from));
      fn(k);
      if (k >= 1) done = true;
    });
    return off;
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

export const easeOut = (k: number) => 1 - (1 - k) * (1 - k);
export const easeOutBack = (k: number) => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
};
