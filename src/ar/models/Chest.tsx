/** Loot caches: wood chest with metal bands, glowing rarity lid seam and a beam; scrap piles. */
import { ViroBox, ViroNode, ViroSphere } from '@reactvision/react-viro';
import { memo } from 'react';
import { RARITY_INFO, Rarity } from '../../game/items';
import { ChestKind } from '../../game/loot';
import { Vec3 } from '../anchor';
import { glow, skin } from '../materials';
import { GroundRing, Label, LightColumn } from './common';

type Props = {
  kind: ChestKind;
  rarity: Rarity;
  locked: boolean;
  position: Vec3;
  yaw: number;
  inRange: boolean;
  label: string;
  approximate: boolean;
  onOpen(): void;
};

export const ChestModel = memo(function ChestModel({ kind, rarity, locked, position, yaw, inRange, label, approximate, onOpen }: Props) {
  const color = RARITY_INFO[rarity].color;
  if (kind === 'scrap') {
    return (
      <ViroNode position={position} rotation={[0, yaw, 0]} onClick={onOpen}>
        <ViroBox position={[0, 0.08, 0]} rotation={[0, 20, 8]} width={0.45} height={0.16} length={0.35} materials={['m_rust']} />
        <ViroBox position={[0.12, 0.2, 0.05]} rotation={[15, 40, 0]} width={0.22} height={0.12} length={0.2} materials={['m_metal']} />
        <ViroBox position={[-0.14, 0.18, -0.06]} rotation={[0, -25, 20]} width={0.18} height={0.1} length={0.26} materials={['m_rust']} />
        <ViroSphere position={[0.02, 0.3, 0]} radius={0.04} materials={[glow(color)]} />
        <GroundRing size={0.9} color={color} alpha={0.6} pulse={inRange} />
        <Label text={inRange ? 'Tap to grab!' : label} position={[0, 0.8, 0]} color={inRange ? '#FFFFFF' : color} size={0.5} />
      </ViroNode>
    );
  }
  const big = kind === 'vault' || kind === 'armored' ? 1.35 : 1;
  const armored = kind === 'armored' || kind === 'vault';
  const body = armored ? 'm_metal' : 'm_wood';
  return (
    <ViroNode position={position} onClick={onOpen}>
      <ViroNode rotation={[0, yaw, 0]} scale={[big, big, big]} animation={{ name: 'spinSlow', run: inRange, loop: true }}>
        {/* Body */}
        <ViroBox position={[0, 0.2, 0]} width={0.7} height={0.4} length={0.45} materials={[body]} />
        {/* Metal bands and feet */}
        <ViroBox position={[-0.24, 0.2, 0]} width={0.05} height={0.42} length={0.47} materials={['m_metal']} />
        <ViroBox position={[0.24, 0.2, 0]} width={0.05} height={0.42} length={0.47} materials={['m_metal']} />
        <ViroBox position={[0, 0.02, 0]} width={0.74} height={0.04} length={0.49} materials={['m_dark']} />
        {/* Glowing seam under the lid */}
        <ViroBox position={[0, 0.405, 0]} width={0.72} height={0.02} length={0.47} materials={[glow(color)]} />
        {/* Lid (tinted by rarity) with bands */}
        <ViroBox position={[0, 0.47, 0]} width={0.72} height={0.12} length={0.47} materials={[skin(armored ? 'metal' : 'wood', color, 0.5)]} />
        <ViroBox position={[0, 0.54, 0]} width={0.6} height={0.03} length={0.36} materials={[skin('wood', color, 0.5)]} />
        <ViroBox position={[-0.24, 0.47, 0]} width={0.055} height={0.13} length={0.48} materials={['m_metal']} />
        <ViroBox position={[0.24, 0.47, 0]} width={0.055} height={0.13} length={0.48} materials={['m_metal']} />
        {/* Lock plate */}
        <ViroBox position={[0, 0.33, 0.235]} width={0.13} height={0.15} length={0.025} materials={['m_metal']} />
        <ViroSphere position={[0, 0.33, 0.25]} radius={0.025} materials={[glow(locked ? '#FF4D5E' : color)]} />
      </ViroNode>
      {/* Beam so you can spot it across the yard (broad outdoors, slim indoors). */}
      <LightColumn height={approximate ? 6 : 2.6} width={approximate ? 0.35 : 0.14} color={color} alpha={0.3} />
      <GroundRing size={1.3 * big} color={color} alpha={0.7} pulse={inRange} />
      <Label
        text={locked ? `🔒 ${label}` : inRange ? 'Tap to open!' : label}
        position={[0, 1.15 * big, 0]}
        color={inRange ? '#FFFFFF' : color}
        size={0.6}
      />
    </ViroNode>
  );
});
