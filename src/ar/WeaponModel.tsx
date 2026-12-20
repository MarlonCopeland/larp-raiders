/**
 * The player's weapon, held in the lower right of the view (mount inside ViroARCamera).
 * Built from simple shapes per weapon class, tinted by rarity. Kicks on each shot,
 * shows a muzzle flash, dips while reloading, and sways a little while idle.
 */
import { ViroBox, ViroGameLoopUtils, ViroImage, ViroNode, ViroSphere } from '@reactvision/react-viro';
import { useEffect, useRef } from 'react';
import { RARITY_INFO, Rarity } from '../game/items';
import { useFx } from '../fx/store';
import { Vec3 } from './anchor';
import { onFrame } from './camera';
import { glow } from './materials';
import { MIN_SCALE, vecChanged } from './nativeSync';

type Part = { p: Vec3; s: Vec3; m: 'metal' | 'dark' | 'wood' | 'accent' | 'skin' | 'ceramic' | 'glow'; sphere?: boolean };
type Shape = { parts: Part[]; muzzle: Vec3; flash: number };

const pistol: Shape = {
  parts: [
    { p: [0, 0, -0.07], s: [0.03, 0.04, 0.15], m: 'metal' },
    { p: [0, 0.024, -0.07], s: [0.032, 0.008, 0.12], m: 'accent' },
    { p: [0, -0.045, 0], s: [0.026, 0.07, 0.035], m: 'dark' },
  ],
  muzzle: [0, 0.005, -0.16],
  flash: 0.09,
};
const smg: Shape = {
  parts: [
    { p: [0, 0, -0.09], s: [0.034, 0.05, 0.2], m: 'metal' },
    { p: [0, 0.03, -0.09], s: [0.036, 0.01, 0.16], m: 'accent' },
    { p: [0, -0.065, -0.1], s: [0.02, 0.08, 0.025], m: 'dark' },
    { p: [0, -0.045, 0], s: [0.026, 0.065, 0.032], m: 'dark' },
    { p: [0, 0.006, -0.21], s: [0.016, 0.016, 0.06], m: 'dark' },
  ],
  muzzle: [0, 0.006, -0.25],
  flash: 0.11,
};
const rifle: Shape = {
  parts: [
    { p: [0, 0, -0.11], s: [0.034, 0.055, 0.3], m: 'metal' },
    { p: [0, 0.032, -0.12], s: [0.036, 0.01, 0.22], m: 'accent' },
    { p: [0, -0.01, 0.09], s: [0.03, 0.05, 0.1], m: 'dark' },
    { p: [0, -0.07, -0.12], s: [0.02, 0.08, 0.03], m: 'dark' },
    { p: [0, -0.045, -0.02], s: [0.026, 0.06, 0.03], m: 'dark' },
    { p: [0, 0.006, -0.3], s: [0.014, 0.014, 0.1], m: 'dark' },
    { p: [0, 0.05, -0.09], s: [0.02, 0.025, 0.08], m: 'dark' },
  ],
  muzzle: [0, 0.006, -0.36],
  flash: 0.13,
};
const shotgun: Shape = {
  parts: [
    { p: [0, 0, -0.1], s: [0.042, 0.055, 0.26], m: 'wood' },
    { p: [0.011, 0.02, -0.24], s: [0.02, 0.02, 0.18], m: 'metal' },
    { p: [-0.011, 0.02, -0.24], s: [0.02, 0.02, 0.18], m: 'metal' },
    { p: [0, -0.012, -0.2], s: [0.045, 0.03, 0.09], m: 'accent' },
    { p: [0, -0.05, 0.02], s: [0.03, 0.07, 0.04], m: 'wood' },
  ],
  muzzle: [0, 0.02, -0.34],
  flash: 0.18,
};
const marksman: Shape = {
  parts: [
    { p: [0, 0, -0.13], s: [0.032, 0.05, 0.34], m: 'wood' },
    { p: [0, 0.006, -0.38], s: [0.014, 0.014, 0.18], m: 'metal' },
    { p: [0, 0.05, -0.12], s: [0.026, 0.03, 0.15], m: 'dark' },
    { p: [0, 0.05, -0.12], s: [0.03, 0.006, 0.1], m: 'accent' },
    { p: [0, -0.02, 0.09], s: [0.03, 0.06, 0.12], m: 'wood' },
  ],
  muzzle: [0, 0.006, -0.48],
  flash: 0.14,
};
const launcher: Shape = {
  parts: [
    { p: [0, 0.01, -0.12], s: [0.07, 0.07, 0.28], m: 'ceramic' },
    { p: [0, 0.01, -0.04], s: [0.075, 0.075, 0.03], m: 'accent' },
    { p: [0, 0.01, -0.2], s: [0.075, 0.075, 0.03], m: 'accent' },
    { p: [0, 0.01, -0.01], s: [0.06, 0, 0], m: 'ceramic', sphere: true },
    { p: [0, -0.06, -0.06], s: [0.03, 0.07, 0.035], m: 'dark' },
  ],
  muzzle: [0, 0.01, -0.28],
  flash: 0.2,
};
const staff: Shape = {
  parts: [
    { p: [0, 0, -0.15], s: [0.016, 0.016, 0.42], m: 'wood' },
    { p: [0, 0, -0.33], s: [0.03, 0.03, 0.03], m: 'accent' },
    { p: [0, 0, -0.38], s: [0.035, 0, 0], m: 'glow', sphere: true },
  ],
  muzzle: [0, 0, -0.4],
  flash: 0.1,
};
const fists: Shape = {
  parts: [
    { p: [0, -0.01, -0.06], s: [0.06, 0.06, 0.07], m: 'skin' },
    { p: [-0.2, -0.01, -0.06], s: [0.06, 0.06, 0.07], m: 'skin' },
  ],
  muzzle: [0, 0, -0.12],
  flash: 0,
};

const SHAPES: Record<string, Shape> = {
  teapot: pistol,
  hatpin: pistol,
  rumbler: smg,
  stapler: rifle,
  squall: rifle,
  hammerhead: shotgun,
  longwick: marksman,
  thunderjug: launcher,
  zapstaff: staff,
};

/** Rest pose of the weapon relative to the camera (lower right, pointing forward). */
const REST: Vec3 = [0.12, -0.15, -0.3];

export function WeaponModel({ defId, rarity }: { defId: string | null; rarity: Rarity }) {
  const root = useRef<any>(null);
  const flash = useRef<any>(null);
  const shape = (defId && SHAPES[defId]) || fists;

  useEffect(() => {
    // Last values sent to native; only resend on a meaningful change.
    let lastPos: Vec3 | null = null;
    let lastRot: Vec3 | null = null;
    let lastFlash = -1;
    return onFrame((_dt, now) => {
      if (!root.current) return;
      const fx = useFx.getState();
      const since = now - fx.muzzleAt;
      const kick = since < 250 ? Math.exp(-since / 60) : 0;
      const reloading = now < fx.reloadUntil;
      const sway = Math.sin(now / 650) * 0.004;
      const pos: Vec3 = [REST[0] + sway * 0.5, REST[1] + sway - (reloading ? 0.06 : 0), REST[2] + kick * 0.05];
      const rot: Vec3 = [kick * 9 + (reloading ? -35 : 0), reloading ? 15 : 0, reloading ? 20 : 0];
      if (vecChanged(lastPos, pos, 0.0003)) {
        lastPos = pos;
        ViroGameLoopUtils.setPosition(root, pos);
      }
      if (vecChanged(lastRot, rot, 0.05)) {
        lastRot = rot;
        ViroGameLoopUtils.setRotation(root, rot);
      }
      if (flash.current) {
        const on = shape.flash > 0 && since < 55;
        const s = on ? 1 + Math.random() * 0.4 : MIN_SCALE;
        // While lit it flickers every frame; at rest send the hidden scale once.
        if (on || lastFlash !== MIN_SCALE) {
          lastFlash = s;
          ViroGameLoopUtils.setScale(flash, [s, s, s]);
        }
      }
    });
  }, [shape]);

  const accent = glow(RARITY_INFO[rarity].color);
  const matFor = (m: Part['m']) =>
    m === 'accent'
      ? accent
      : m === 'glow'
        ? glow('#7FE7FF')
        : m === 'metal'
          ? 'gunMetal'
          : m === 'dark'
            ? 'gunDark'
            : m === 'wood'
              ? 'gunWood'
              : m === 'skin'
                ? 'gunSkin'
                : 'gunCeramic';

  return (
    <ViroNode ref={root} position={REST}>
      {shape.parts.map((part, i) =>
        part.sphere ? (
          <ViroSphere key={i} position={part.p} radius={part.s[0]} materials={[matFor(part.m)]} />
        ) : (
          <ViroBox key={i} position={part.p} width={part.s[0]} height={part.s[1]} length={part.s[2]} materials={[matFor(part.m)]} />
        ),
      )}
      {shape.flash > 0 && (
        <ViroNode ref={flash} position={shape.muzzle} scale={[MIN_SCALE, MIN_SCALE, MIN_SCALE]}>
          <ViroImage source={require('../../assets/fx/muzzle.png')} width={shape.flash * 2} height={shape.flash * 2} materials={['muzzleFlash']} />
        </ViroNode>
      )}
    </ViroNode>
  );
}
