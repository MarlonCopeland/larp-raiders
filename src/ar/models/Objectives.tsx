/** Mode objectives: team camps, the Lift Beacon, the Choir Relay (Hold the Line) and Signal Cores (Heist). */
import { ViroNode, ViroSphere } from '@reactvision/react-viro';
import { memo } from 'react';
import { Vec3 } from '../anchor';
import { glow, holo, skin } from '../materials';
import { Bars, Diamond, GroundRing, Label, LightColumn, Octo, useGlide } from './common';

export const CampModel = memo(function CampModel({ position, color, label }: { position: Vec3; color: string; label: string }) {
  return (
    <ViroNode position={position}>
      <Octo position={[0, 0.1, 0]} radius={0.35} height={0.2} mat={skin('metal', color, 0.5)} />
      <LightColumn height={3} width={0.3} color={color} alpha={0.4} />
      <GroundRing size={3} color={color} alpha={0.6} pulse />
      <Label text={label} position={[0, 3.3, 0]} color={color} size={0.6} />
    </ViroNode>
  );
});

export const BeaconModel = memo(function BeaconModel({ position, approximate }: { position: Vec3; approximate: boolean }) {
  return (
    <ViroNode position={position}>
      <LightColumn height={approximate ? 12 : 3} width={approximate ? 0.9 : 0.4} color="#FFFFFF" alpha={0.35} />
      <GroundRing size={3} color="#FFB524" alpha={0.9} pulse />
      <Label text="🚁 LIFT BEACON — stand here to extract" position={[0, 2.2, 0]} size={0.7} />
    </ViroNode>
  );
});

function hpColor(f: number) {
  return f > 0.6 ? '#3EE08F' : f > 0.3 ? '#FFB524' : '#FF4D5E';
}

/** The Choir Relay: a tower of choir plates with a crystal on top and an HP ring. */
export const RelayModel = memo(function RelayModel({ position, hp, maxHp }: { position: Vec3; hp: number; maxHp: number }) {
  const f = maxHp > 0 ? hp / maxHp : 0;
  return (
    <ViroNode position={position}>
      <Octo position={[0, 0.2, 0]} radius={0.6} height={0.4} mat="m_metal" />
      <Octo position={[0, 0.9, 0]} radius={0.38} height={1.0} mat="m_choir" />
      <Octo position={[0, 1.6, 0]} radius={0.28} height={0.4} mat="m_choir" />
      <ViroNode position={[0, 2.35, 0]} animation={{ name: 'spin', run: true, loop: true }}>
        <ViroNode animation={{ name: 'hover', run: true, loop: true }}>
          <Diamond size={0.35} mat={holo('#36E2F4', 0.95)} stretch={1.8} />
          <Diamond size={0.2} mat={glow('#BFF8FF')} stretch={1.8} />
        </ViroNode>
      </ViroNode>
      <GroundRing size={4} color={hpColor(f)} alpha={0.9} pulse={f < 0.3} />
      <Bars position={[0, 3.1, 0]} width={1.4} hp={hp} maxHp={maxHp} color={hpColor(f)} label="CHOIR RELAY" labelColor="#36E2F4" scale={1.1} />
    </ViroNode>
  );
});

/** A Signal Core: a floating crystal. Carried cores float above the carrier's head. */
export const CoreModel = memo(function CoreModel({ position, carried }: { position: Vec3; carried: boolean }) {
  const g = useGlide(position, 6, 9);
  return (
    <ViroNode ref={g.ref} position={g.initial}>
      <ViroNode animation={{ name: 'hover', run: !carried, loop: true }}>
        <ViroNode animation={{ name: 'spinFast', run: true, loop: true }}>
          <Diamond size={0.3} mat={holo('#3EE08F', 0.95)} stretch={1.6} />
          <Diamond size={0.18} mat={glow('#C8FFE4')} stretch={1.6} />
        </ViroNode>
        <ViroSphere radius={0.4} materials={[glow('#3EE08F', 0.2)]} animation={{ name: 'throb', run: true, loop: true }} />
      </ViroNode>
      {!carried && (
        <>
          <ViroNode position={[0, -1.0, 0]}>
            <GroundRing size={1.4} color="#3EE08F" alpha={0.8} pulse />
          </ViroNode>
          <Label text="SIGNAL CORE" position={[0, 0.6, 0]} color="#3EE08F" size={0.45} />
        </>
      )}
    </ViroNode>
  );
});
