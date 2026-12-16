import {
  ViroAmbientLight,
  ViroARScene,
  ViroAnimations,
  ViroBox,
  ViroCameraTransform,
  ViroDirectionalLight,
  ViroMaterials,
  ViroNode,
  ViroSphere,
  ViroText,
  ViroTrackingStateConstants,
} from '@reactvision/react-viro';
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { BOT_INFO } from '../game/bots';
import { dist } from '../game/geo';
import { RARITIES, RARITY_INFO } from '../game/items';
import { CHEST_INFO, SCRAP_LABEL } from '../game/loot';
import { OPEN_RANGE } from '../game/raid';
import { BotKind, TEAM_INFO } from '../game/types';
import { useLive } from '../state/live';
import { useSession } from '../state/session';
import { Anchor, Vec3, makeAnchor, shouldReanchor, toAr } from './anchor';

const DRAW_DISTANCE = 45;
const AIM_CONE_DEG = 12;

// ---- Materials & animations (registered once) ----
const mats: Record<string, object> = {
  chestBody: { diffuseColor: '#5B4632', lightingModel: 'Lambert' },
  chestTrim: { diffuseColor: '#2B2B2B', lightingModel: 'Lambert' },
  scrap: { diffuseColor: '#7A6A58', lightingModel: 'Lambert' },
  botEye: { diffuseColor: '#FF2E2E', lightingModel: 'Constant' },
  botMetal: { diffuseColor: '#4A5260', lightingModel: 'Blinn' },
  beacon: { diffuseColor: 'rgba(255,255,255,0.55)', lightingModel: 'Constant' },
  camp_ember: { diffuseColor: TEAM_INFO.ember.color, lightingModel: 'Constant' },
  camp_tide: { diffuseColor: TEAM_INFO.tide.color, lightingModel: 'Constant' },
};
for (const r of RARITIES) {
  const hex = RARITY_INFO[r].color;
  mats[`lid_${r}`] = { diffuseColor: hex, lightingModel: 'Lambert' };
  mats[`beam_${r}`] = { diffuseColor: hexToRgba(hex, 0.35), lightingModel: 'Constant' };
}
for (const k of Object.keys(BOT_INFO) as BotKind[]) {
  mats[`bot_${k}`] = { diffuseColor: BOT_INFO[k].color, lightingModel: 'Blinn' };
}
ViroMaterials.createMaterials(mats as any);
ViroAnimations.registerAnimations({
  spin: { properties: { rotateY: '+=90' }, duration: 1500 },
  bobUp: { properties: { positionY: '+=0.12' }, duration: 700, easing: 'EaseInEaseOut' },
  bobDown: { properties: { positionY: '-=0.12' }, duration: 700, easing: 'EaseInEaseOut' },
  bob: [['bobUp', 'bobDown']],
});

function hexToRgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** iOS can align AR space to true north; Android needs a compass offset. */
export const HEADING_ALIGNED = Platform.OS === 'ios';

export function RaidARScene() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const dispatch = useSession((s) => s.dispatch);
  const myEnu = useLive((s) => s.myEnu);

  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const tracking = useRef(false);
  const lastCheck = useRef(0);
  const anchorRef = useRef<Anchor | null>(null);

  const onCamera = useCallback((t: ViroCameraTransform) => {
    const now = Date.now();
    if (now - lastCheck.current < 200) return;
    lastCheck.current = now;
    const live = useLive.getState();
    const cam = t.position as Vec3;
    const fwd = t.forward as Vec3;
    if (!live.myEnu || !tracking.current) return;

    const current = anchorRef.current;
    if (!current || (now - current.at > 3000 && shouldReanchor(current, cam, live.myEnu, live.accuracy))) {
      const next = makeAnchor(live.myEnu, cam, fwd, live.heading, HEADING_ALIGNED, now);
      anchorRef.current = next;
      setAnchor(next);
      return;
    }

    // Which bot is under the crosshair?
    const bots = useSession.getState().raid?.bots ?? [];
    let best: { id: string; angle: number } | null = null;
    for (const b of bots) {
      const p = toAr(current, b.pos, 0.5);
      const v: Vec3 = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];
      const len = Math.hypot(...v) || 1;
      const cos = (v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2]) / len / (Math.hypot(...fwd) || 1);
      const angle = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
      if (angle < AIM_CONE_DEG && (!best || angle < best.angle)) best = { id: b.id, angle };
    }
    if (live.aimedBotId !== (best?.id ?? null)) live.set({ aimedBotId: best?.id ?? null });
  }, []);

  const onTracking = useCallback((state: number) => {
    tracking.current = state === ViroTrackingStateConstants.TRACKING_NORMAL;
  }, []);

  if (!raid) return <ViroARScene />;
  const me = raid.players[myId];
  const near = (p: { x: number; y: number }) => !myEnu || dist(myEnu, p) <= DRAW_DISTANCE;
  const beaconLive = raid.clock >= raid.beaconRevealAt;

  return (
    <ViroARScene onCameraTransformUpdate={onCamera} onTrackingUpdated={onTracking}>
      <ViroAmbientLight color="#ffffff" intensity={600} />
      <ViroDirectionalLight color="#ffffff" direction={[0.3, -1, -0.4]} intensity={500} />
      {anchor && (
        <>
          {raid.chests
            .filter((c) => !c.opened && near(c.pos))
            .map((c) => {
              const inRange = !!myEnu && dist(myEnu, c.pos) <= OPEN_RANGE;
              const label = c.kind === 'scrap' ? SCRAP_LABEL : CHEST_INFO[c.kind].label;
              const big = c.kind === 'vault' || c.kind === 'armored' ? 1.4 : 1;
              return (
                <ViroNode key={c.id} position={toAr(anchor, c.pos)} onClick={() => dispatch({ type: 'openChest', chestId: c.id })}>
                  {c.kind === 'scrap' ? (
                    <ViroBox position={[0, 0.15, 0]} width={0.5} height={0.3} length={0.5} materials={['scrap']} />
                  ) : (
                    <ViroNode scale={[big, big, big]} animation={{ name: 'spin', run: inRange, loop: true }}>
                      <ViroBox position={[0, 0.2, 0]} width={0.7} height={0.4} length={0.45} materials={['chestBody']} />
                      <ViroBox position={[0, 0.47, 0]} width={0.74} height={0.14} length={0.49} materials={[`lid_${c.rarity}`]} />
                      <ViroBox position={[0, 0.3, 0.235]} width={0.12} height={0.14} length={0.02} materials={['chestTrim']} />
                    </ViroNode>
                  )}
                  {/* A tall beam so you can spot chests across the yard. */}
                  <ViroBox position={[0, 3, 0]} width={0.08} height={6} length={0.08} materials={[`beam_${c.rarity}`]} />
                  <ViroText
                    text={c.locked ? `🔒 ${label}` : inRange ? `Tap to open!` : label}
                    position={[0, 1.1, 0]}
                    width={2}
                    height={0.5}
                    scale={[0.6, 0.6, 0.6]}
                    transformBehaviors={['billboard']}
                    style={{ fontSize: 22, color: inRange ? '#FFFFFF' : RARITY_INFO[c.rarity].color, textAlign: 'center', fontWeight: '700' }}
                  />
                </ViroNode>
              );
            })}

          {raid.bots
            .filter((b) => near(b.pos))
            .map((b) => {
              const s = b.kind === 'warden' ? 1.8 : b.kind === 'bulwark' ? 1.4 : b.kind === 'gnat' ? 0.7 : 1;
              return (
                <ViroNode
                  key={b.id}
                  position={toAr(anchor, b.pos, b.kind === 'gnat' ? 0.9 : 0)}
                  scale={[s, s, s]}
                  onClick={() => dispatch({ type: 'fire', botId: b.id })}
                >
                  <ViroNode animation={{ name: 'bob', run: true, loop: true }}>
                    <ViroSphere position={[0, 0.45, 0]} radius={0.3} materials={[`bot_${b.kind}`]} />
                    <ViroSphere position={[0, 0.55, 0.26]} radius={0.08} materials={['botEye']} />
                    <ViroBox position={[0, 0.85, 0]} width={0.03} height={0.25} length={0.03} materials={['botMetal']} />
                    <ViroSphere position={[0, 0.98, 0]} radius={0.05} materials={['botEye']} />
                    <ViroBox position={[-0.32, 0.4, 0]} width={0.12} height={0.08} length={0.08} materials={['botMetal']} />
                    <ViroBox position={[0.32, 0.4, 0]} width={0.12} height={0.08} length={0.08} materials={['botMetal']} />
                  </ViroNode>
                  <ViroText
                    text={`${BOT_INFO[b.kind].label} ${Math.ceil(b.hp)}/${b.maxHp}`}
                    position={[0, 1.25, 0]}
                    width={2}
                    height={0.4}
                    scale={[0.5, 0.5, 0.5]}
                    transformBehaviors={['billboard']}
                    style={{ fontSize: 20, color: '#FFFFFF', textAlign: 'center' }}
                  />
                </ViroNode>
              );
            })}

          {raid.phase === 'live' &&
            (['ember', 'tide'] as const)
              .filter((t) => near(raid.camps[t]))
              .map((t) => (
                <ViroNode key={t} position={toAr(anchor, raid.camps[t])}>
                  <ViroBox position={[0, 1, 0]} width={0.12} height={2} length={0.12} materials={[`camp_${t}`]} />
                  <ViroText
                    text={`${TEAM_INFO[t].emoji} ${TEAM_INFO[t].label} camp${me?.downed && me.team === t ? ' — reboot here!' : ''}`}
                    position={[0, 2.3, 0]}
                    width={3}
                    height={0.5}
                    scale={[0.6, 0.6, 0.6]}
                    transformBehaviors={['billboard']}
                    style={{ fontSize: 22, color: TEAM_INFO[t].color, textAlign: 'center', fontWeight: '700' }}
                  />
                </ViroNode>
              ))}

          {raid.phase === 'live' && beaconLive && (
            <ViroNode position={toAr(anchor, raid.beacon)}>
              <ViroBox position={[0, 5, 0]} width={0.6} height={10} length={0.6} materials={['beacon']} animation={{ name: 'spin', run: true, loop: true }} />
              <ViroText
                text="🚁 LIFT BEACON — stand here to extract"
                position={[0, 2.2, 0]}
                width={4}
                height={0.5}
                scale={[0.7, 0.7, 0.7]}
                transformBehaviors={['billboard']}
                style={{ fontSize: 22, color: '#FFFFFF', textAlign: 'center', fontWeight: '700' }}
              />
            </ViroNode>
          )}
        </>
      )}
    </ViroARScene>
  );
}
