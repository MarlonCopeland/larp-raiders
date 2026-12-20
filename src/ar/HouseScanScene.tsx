/**
 * AR scene used while scanning a house (and, with `alignOnly`, while joining players
 * look at the card). Collects plane anchors in AR space into `useHouseScan`, keeps the
 * room frame fresh via <MarkerAlign/>, and visualises what has been understood so far.
 */
import {
  ViroAmbientLight,
  ViroARScene,
  ViroAnchor,
  ViroCameraTransform,
  ViroNode,
  ViroQuad,
  ViroText,
} from '@reactvision/react-viro';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { RoomFrame, Vec3, arToRoom, localToWorld, roomToAr } from '../house/frame';
import { RawPlaneAnchor, detectionToRoom } from '../house/observe';
import { setHitTester, useHouseScan, useRoomFrame } from '../house/store';
import { fuseObjects, FLOOR_TOL } from '../house/understand';
import { setCamera } from './camera';
import { glow } from './materials';
import { MarkerAlign } from './MarkerAlign';

const MAX_DRAWN_PLANES = 80;

function toRaw(a: ViroAnchor): RawPlaneAnchor | null {
  if (a.type !== 'plane' || !a.position || !a.rotation) return null;
  return {
    anchorId: a.anchorId,
    type: a.type,
    position: a.position,
    rotation: a.rotation,
    center: a.center,
    width: a.width,
    height: a.height,
    alignment: a.alignment,
    classification: a.classification,
  };
}

function planeMaterial(frame: RoomFrame | null, a: RawPlaneAnchor): string {
  if (a.alignment === 'Vertical') return glow('#4C8DFF', 0.28);
  if (!frame) return glow('#98A2B8', 0.22);
  const c = a.center ?? [0, 0, 0];
  const h = arToRoom(frame, localToWorld(a.position, a.rotation, c)).h;
  if (Math.abs(h) <= FLOOR_TOL) return glow('#4CC26A', 0.25);
  if (h > 2) return glow('#98A2B8', 0.12);
  return glow('#FFB524', 0.32);
}

/** Scan scene: planes + marker. Pass to ViroARSceneNavigator as `initialScene={{ scene: HouseScanScene }}`. */
export function HouseScanScene() {
  return <ScanSceneInner collect />;
}

/** Align-only scene for joining players: just the card (no plane collection). */
export function HouseAlignScene() {
  return <ScanSceneInner collect={false} />;
}

function ScanSceneInner({ collect }: { collect: boolean }) {
  const sceneRef = useRef<ViroARScene>(null);
  const frame = useRoomFrame((s) => s.frame);
  const version = useHouseScan((s) => s.version);

  // Let the detector (outside the navigator) raycast screen points through this scene.
  useEffect(() => {
    if (!collect) return;
    setHitTester(async (x, y) => {
      try {
        const res: any = await sceneRef.current?.performARHitTestWithPoint(x, y);
        const list: any[] = Array.isArray(res) ? res : res?.results ?? [];
        const order = ['DepthPoint', 'ExistingPlaneUsingExtent', 'ExistingPlane', 'FeaturePoint', 'EstimatedHorizontalPlane'];
        const best = [...list].sort((a, b) => order.indexOf(a?.type) - order.indexOf(b?.type))[0];
        const p = best?.transform?.position;
        return Array.isArray(p) && p.length === 3 ? (p as Vec3) : null;
      } catch {
        return null;
      }
    });
    return () => setHitTester(null);
  }, [collect]);

  const onAnchor = useCallback(
    (a: ViroAnchor) => {
      if (!collect || !a) return;
      const raw = toRaw(a);
      if (raw) useHouseScan.getState().upsertPlane(raw);
    },
    [collect],
  );
  const onAnchorRemoved = useCallback(
    (a?: ViroAnchor) => {
      if (collect && a?.anchorId) useHouseScan.getState().removePlane(a.anchorId);
    },
    [collect],
  );
  const onCamera = useCallback((t: ViroCameraTransform) => {
    setCamera(t.position as Vec3, t.forward as Vec3, t.up as Vec3);
  }, []);

  // What we've understood so far (planes drawn as translucent quads, objects as labels).
  const planes = useMemo(() => {
    const all = Object.values(useHouseScan.getState().planes);
    return all.sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0)).slice(0, MAX_DRAWN_PLANES);
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const objects = useMemo(() => {
    if (!frame || !collect) return [];
    const dets = useHouseScan.getState().detections.map((d) => detectionToRoom(frame, d));
    return fuseObjects(dets);
  }, [frame, version, collect]);

  return (
    <ViroARScene
      ref={sceneRef}
      anchorDetectionTypes={collect ? ['PlanesHorizontal', 'PlanesVertical'] : []}
      onAnchorFound={onAnchor}
      onAnchorUpdated={onAnchor}
      onAnchorRemoved={onAnchorRemoved}
      onCameraTransformUpdate={onCamera}
    >
      <ViroAmbientLight color="#ffffff" intensity={600} />
      <MarkerAlign />
      {collect &&
        planes.map((a) => (
          <ViroNode key={a.anchorId} position={a.position} rotation={a.rotation}>
            <ViroQuad
              position={a.center ?? [0, 0, 0]}
              rotation={[-90, 0, 0]}
              width={a.width ?? 0.1}
              height={a.height ?? 0.1}
              materials={[planeMaterial(frame, a)]}
            />
          </ViroNode>
        ))}
      {frame &&
        objects.map((o) => (
          <ViroText
            key={o.id}
            text={`${o.label} ×${o.sightings}`}
            position={roomToAr(frame, o.center, o.size.h + 0.25)}
            width={2}
            height={0.4}
            scale={[0.35, 0.35, 0.35]}
            transformBehaviors={['billboard']}
            style={{ fontSize: 22, color: '#FFB524', textAlign: 'center', fontWeight: '700' }}
          />
        ))}
    </ViroARScene>
  );
}
