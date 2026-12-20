/**
 * Holo-tags: every other raider is marked in AR with a light column, a ground ring and a
 * floating name plate (HP/shield bars, downed/out/core/buff status, "REVIVE" when you're close).
 * Teammates get a calm cyan-edged plate with ▲; enemies a red ◆ plate.
 */
import { ViroBox, ViroNode, ViroText } from '@reactvision/react-viro';
import { memo } from 'react';
import { fireWeapon } from '../../fx/director';
import { Vec2 } from '../../game/geo';
import { BuffKind } from '../../game/types';
import { Placement } from '../placement';
import { glow } from '../materials';
import { Bars, GroundRing, LightColumn, useGlide } from './common';
import { POWERUP_STYLE } from './PowerUps';

export type TagView = {
  id: string;
  name: string;
  pos: Vec2;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  downed: boolean;
  out: boolean;
  core: boolean;
  buffs: BuffKind[];
  teammate: boolean;
  color: string;
  /** I'm close enough to revive them. */
  canRevive: boolean;
  /** PvP is on and they're an enemy: tapping them fires at them. */
  shootable: boolean;
  /** Campaign cosmetics (§10), when known for this player: Ch3 crew banner and Ch5 title. */
  banner?: boolean;
  title?: string;
};

const ENEMY = '#FF4D5E';

export const HoloTag = memo(
  function HoloTag({ v, pl }: { v: TagView; pl: Placement }) {
    const g = useGlide(pl.place(v.pos, 0), 8, 4);
    const broad = pl.approximate;
    const plateH = broad ? 2.5 : 1.9;
    const accent = v.teammate ? v.color : ENEMY;
    const status = v.out
      ? '✖ OUT'
      : v.downed
        ? v.canRevive
          ? '💤 DOWNED — REVIVING… stay close!'
          : v.teammate
            ? '💤 DOWNED — get within 3 m to REVIVE'
            : '💤 DOWNED'
        : [v.core ? '💠 CORE' : '', ...v.buffs.map((b) => (b === 'slowed' ? '🐌' : POWERUP_STYLE[b]?.icon ?? ''))].filter(Boolean).join('  ');
    const dim = v.out ? 0.4 : 1;
    return (
      <ViroNode
        ref={g.ref}
        position={g.initial}
        onClick={v.shootable && !v.downed && !v.out ? () => fireWeapon({ targetId: v.id, targetKind: 'player', weakPoint: false }) : undefined}
      >
        <GroundRing size={broad ? 2.4 : 1.1} color={v.downed ? '#FFB524' : accent} alpha={0.85 * dim} pulse={v.downed && !v.out} />
        {!v.out && <LightColumn height={broad ? 5 : 2.4} width={broad ? 0.9 : 0.22} color={accent} alpha={v.teammate ? 0.28 : 0.2} />}
        <ViroNode position={[0, plateH, 0]} transformBehaviors={['billboard']}>
          {/* Plate */}
          <ViroBox position={[0, 0.07, -0.01]} width={1.25} height={0.42} length={0.01} materials={['m_barFrame']} />
          <ViroBox position={[0, 0.285, -0.005]} width={1.25} height={0.012} length={0.012} materials={[glow(accent)]} />
          <ViroBox position={[-0.625, 0.07, -0.005]} width={0.012} height={0.42} length={0.012} materials={[glow(accent)]} />
          <ViroText
            text={`${v.banner ? '⚑ ' : ''}${v.teammate ? '▲' : '◆'} ${v.name}`}
            position={[0, 0.17, 0]}
            width={2.4}
            height={0.3}
            scale={[0.5, 0.5, 0.5]}
            style={{ fontSize: 22, color: v.out ? '#8DA2BD' : v.color, textAlign: 'center', fontWeight: '800' }}
          />
          {v.banner && !v.out && <ViroBox position={[0, 0.3, -0.005]} width={1.25} height={0.03} length={0.012} materials={[glow(v.color)]} />}
          {v.title && !v.out ? (
            <ViroText text={`✦ ${v.title.toUpperCase()}`} position={[0, 0.36, 0.001]} width={2} height={0.2} scale={[0.25, 0.25, 0.25]} style={{ fontSize: 16, color: '#FFB524', textAlign: 'center', fontWeight: '900' }} />
          ) : null}
          {!v.teammate && !v.out && (
            <ViroText text="ENEMY" position={[0.48, 0.255, 0.001]} width={0.8} height={0.2} scale={[0.25, 0.25, 0.25]} style={{ fontSize: 16, color: ENEMY, textAlign: 'center', fontWeight: '900' }} />
          )}
          {!v.out && <Bars position={[0, 0.02, 0]} width={1.05} hp={v.hp} maxHp={v.maxHp} shield={v.shield} maxShield={v.maxShield} color={v.downed ? '#FFB524' : v.teammate ? '#3EE08F' : ENEMY} />}
          {status ? (
            <ViroText
              text={status}
              position={[0, -0.24, 0]}
              width={3}
              height={0.3}
              scale={[0.38, 0.38, 0.38]}
              style={{ fontSize: 20, color: v.downed ? '#FFB524' : '#EAF4FF', textAlign: 'center', fontWeight: '700' }}
              animation={{ name: 'throb', run: v.downed && v.canRevive, loop: true }}
            />
          ) : null}
        </ViroNode>
      </ViroNode>
    );
  },
  (a, b) =>
    a.pl === b.pl &&
    a.v.pos.x === b.v.pos.x &&
    a.v.pos.y === b.v.pos.y &&
    a.v.hp === b.v.hp &&
    a.v.shield === b.v.shield &&
    a.v.downed === b.v.downed &&
    a.v.out === b.v.out &&
    a.v.core === b.v.core &&
    a.v.canRevive === b.v.canRevive &&
    a.v.buffs.join() === b.v.buffs.join() &&
    a.v.color === b.v.color &&
    a.v.shootable === b.v.shootable &&
    a.v.banner === b.v.banner &&
    a.v.title === b.v.title,
);
