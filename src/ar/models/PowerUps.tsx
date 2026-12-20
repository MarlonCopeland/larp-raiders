/** Power-ups: spinning holo icons over a pulsing ring, one color per kind. */
import { ViroNode, ViroText } from '@reactvision/react-viro';
import { memo } from 'react';
import { POWERUP_INFO } from '../../game/powerups';
import { PowerUpKind } from '../../game/types';
import { Vec3 } from '../anchor';
import { glow, holo } from '../materials';
import { Diamond, GroundRing, Label, LightColumn } from './common';

export const POWERUP_STYLE: Record<PowerUpKind, { color: string; icon: string }> = {
  overcharge: { color: '#FF5A3C', icon: '⚡' },
  rapid: { color: '#FFD45C', icon: '»' },
  aegis: { color: '#3D8BFF', icon: '⛨' },
  ghost: { color: '#B98CFF', icon: '👻' },
  ping: { color: '#36E2F4', icon: '📡' },
  medkit: { color: '#3EE08F', icon: '✚' },
};

export const PowerUpModel = memo(function PowerUpModel({ kind, position, near }: { kind: PowerUpKind; position: Vec3; near: boolean }) {
  const st = POWERUP_STYLE[kind];
  return (
    <ViroNode position={position}>
      <GroundRing size={1.6} color={st.color} alpha={0.9} pulse />
      <LightColumn height={2.2} width={0.25} color={st.color} alpha={0.22} />
      <ViroNode position={[0, 0.9, 0]} animation={{ name: 'hover', run: true, loop: true }}>
        <ViroNode animation={{ name: 'spin', run: true, loop: true }}>
          <Diamond size={0.32} mat={holo(st.color, 0.95)} stretch={1.5} />
          <Diamond size={0.18} mat={glow(st.color)} stretch={1.5} />
        </ViroNode>
        <ViroText
          text={st.icon}
          position={[0, 0.5, 0]}
          width={0.6}
          height={0.6}
          scale={[0.6, 0.6, 0.6]}
          transformBehaviors={['billboard']}
          style={{ fontSize: 34, color: st.color, textAlign: 'center', fontWeight: '900' }}
        />
      </ViroNode>
      {near ? <Label text={`${POWERUP_INFO[kind].label} — walk in!`} position={[0, 1.9, 0]} color={st.color} size={0.45} /> : null}
    </ViroNode>
  );
});
