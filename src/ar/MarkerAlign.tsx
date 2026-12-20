/**
 * Watches for the printed Home Base card and keeps `useRoomFrame` up to date.
 * Render it as a child of any ViroARScene (scan, align, or the raid scene in House mode).
 * Works on ARKit and ARCore alike (ViroARImageMarker + ViroARTrackingTargets).
 */
import { ViroARImageMarker, ViroAnchor, ViroNode, ViroPolyline, ViroText } from '@reactvision/react-viro';
import { memo, useCallback, useRef } from 'react';
import { MARKER_TARGET, MARKER_WIDTH_M, registerHomeBaseTarget } from '../house/marker';
import { useRoomFrame } from '../house/store';
import { Vec3 } from '../house/frame';
import { glow } from './materials';

registerHomeBaseTarget();

/** Feed at most this often (anchor updates can arrive every frame). */
const FEED_MS = 150;

const ring = (r: number, n = 40): Vec3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * r, 0.003, Math.sin(a) * r] as Vec3;
  });
const RING_IN = ring(MARKER_WIDTH_M * 0.75);
const RING_OUT = ring(MARKER_WIDTH_M * 1.05);
// An arrow along the card's +Z ("down" edge) = room +y, so you can see the frame's orientation.
const ARROW: Vec3[] = [
  [0, 0.004, 0],
  [0, 0.004, MARKER_WIDTH_M * 1.4],
  [-0.03, 0.004, MARKER_WIDTH_M * 1.25],
  [0, 0.004, MARKER_WIDTH_M * 1.4],
  [0.03, 0.004, MARKER_WIDTH_M * 1.25],
];

type Props = {
  /** Show the holo ring/label on the card (default true). */
  showHolo?: boolean;
  /** Called on every accepted sighting. */
  onAligned?: () => void;
};

export const MarkerAlign = memo(function MarkerAlign({ showHolo = true, onAligned }: Props) {
  const last = useRef(0);
  const aligned = useRoomFrame((s) => s.frame != null);

  const feed = useCallback(
    (a: ViroAnchor | undefined) => {
      if (!a || !a.position || !a.rotation) return;
      const now = Date.now();
      if (now - last.current < FEED_MS) return;
      last.current = now;
      if (useRoomFrame.getState().addPose(a.position as Vec3, a.rotation as Vec3, now)) onAligned?.();
    },
    [onAligned],
  );

  return (
    <ViroARImageMarker target={MARKER_TARGET} onAnchorFound={feed} onAnchorUpdated={feed}>
      {showHolo ? (
        <ViroNode>
          <ViroPolyline points={RING_IN} thickness={0.008} materials={[glow('#38E1FF', 0.9)]} />
          <ViroPolyline points={RING_OUT} thickness={0.004} materials={[glow('#FFB524', 0.8)]} />
          <ViroPolyline points={ARROW} thickness={0.006} materials={[glow('#38E1FF', 0.9)]} />
          <ViroText
            text={aligned ? 'HOME BASE ✓' : 'HOME BASE'}
            position={[0, 0.08, -MARKER_WIDTH_M * 0.9]}
            width={1}
            height={0.2}
            scale={[0.25, 0.25, 0.25]}
            transformBehaviors={['billboard']}
            style={{ fontSize: 24, color: aligned ? '#4CC26A' : '#38E1FF', textAlign: 'center', fontWeight: '700' }}
          />
        </ViroNode>
      ) : null}
    </ViroARImageMarker>
  );
});
